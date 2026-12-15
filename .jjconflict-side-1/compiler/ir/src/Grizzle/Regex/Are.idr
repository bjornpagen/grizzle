||| A pattern's language as PostgreSQL 19's advanced regular expression (ARE): the text a CHECK writes as
||| `VALUE ~ '<ARE>'`, printed from the IR (Grizzle.Regex.Ir), never forwarded from the author's source.
|||
||| Every construct is one whose ARE meaning PostgreSQL's source fixes as the IR's (src/backend/regex):
|||
||| - A code point is written as a character-entry escape, `\uXXXX` up to U+FFFF and `\UXXXXXXXX` past it
|||   (regc_lex.c lexescape: exactly 4 and exactly 8 hex digits, a PLAIN chr). So no character of the text is an ARE
|||   metacharacter, no text depends on the session's encoding of its own literal, and none is U+0000.
||| - A set of code points is a bracket expression of those escapes, each interval `lo-hi` (regc_lex.c: an escape inside
|||   brackets is a PLAIN chr, and `-` between two is RANGE; regcomp.c brackpart). A case-sensitive range is every code
|||   point from lo to hi by value (regc_locale.c range: `addrange`, no collation), as the IR's interval is.
||| - `^` and `$` are the whole text's start and end: `~` compiles without REG_NEWLINE, so `^` and `$` anchor only at the
|||   string's ends (no embedded option is ever written: `(?:` is no option prefix, regc_lex.c prefixes).
||| - A group is non-capturing `(?:...)`; `|` alternates; the empty string is the empty group `(?:)`.
||| - A count is at most DUPMAX, 255 (regguts.h, _POSIX2_RE_DUP_MAX; regcomp.c scannum refuses more as REG_BADBR), so a
|||   larger count is written as nested repetitions of counts within it with the same language: X{k} is
|||   (?:X{255}){k div 255} X{k mod 255}, and X{0,j} is (?:X{0,255}){j div 255} X{0,j mod 255} (each sum of counts
|||   within those bounds reaches every count from 0 to j, and no other).
||| - Greediness is not written: `~` asks only whether some range of the text matches, which no preference changes.
||| - The empty language (`Never`) is a bracket of every code point outside a text's universe (U+0000 and the
|||   surrogates), which no PostgreSQL text holds, so it matches no text.
module Grizzle.Regex.Are

import Data.List
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Base.Ascii
import Grizzle.Refusal
import Grizzle.Sql.Ast
import Grizzle.PgAxiom
import Grizzle.Regex.Ir
import Grizzle.Regex.Automata
import Grizzle.Desc.Ast

%default total

--------------------------------------------------------------------------------
-- The ARE as a tree: what PostgreSQL's parser reads, each bound within DUPMAX by its type
--------------------------------------------------------------------------------

||| A quantifier as written after an atom. A bound is a `Bits8`, so it is at most DUPMAX (255) by its type: a bound
||| regcomp.c refuses (REG_BADBR) is unwritable.
public export
data AreQuant : Type where
  ||| `*`
  QStar : AreQuant
  ||| `+`
  QPlus : AreQuant
  ||| `?`
  QOptional : AreQuant
  ||| `{k}`
  QExactly : Bits8 -> AreQuant
  ||| `{m,}`
  QAtLeast : Bits8 -> AreQuant
  ||| `{m,n}`
  QBetween : Bits8 -> Bits8 -> AreQuant

mutual
  ||| What a quantifier may follow: an escape, a bracket expression or a group.
  public export
  data AreAtom : Type where
    ||| One code point, as its character-entry escape.
    AEscape : CodePoint -> AreAtom
    ||| A bracket expression of intervals (never empty), `[...]`, or its complement, `[^...]`.
    ABracket : (negated : Bool) -> NonEmpty Interval -> AreAtom
    ||| The empty group `(?:)`: the empty string.
    AEmpty : AreAtom
    ||| A non-capturing group of alternatives, `(?:a|b)`.
    AGroup : List AreBranch -> AreAtom

  ||| One item of a branch: an anchor, an atom, or a quantified atom.
  public export
  data ArePiece : Type where
    PBol : ArePiece
    PEol : ArePiece
    PAtom : AreAtom -> ArePiece
    PQuantified : AreAtom -> AreQuant -> ArePiece

  ||| A concatenation of pieces.
  public export
  AreBranch : Type
  AreBranch = List ArePiece

||| A node of the IR as the ARE writes it: an atom, a branch, or an alternation (only an `Alt` is one).
data AreNode : Type where
  NodeAtom : AreAtom -> AreNode
  NodeBranch : AreBranch -> AreNode
  NodeAlt : List AreBranch -> AreNode

-- A node as a quantifier's operand: itself when it is an atom, else grouped.
operand : AreNode -> AreAtom
operand (NodeAtom a) = a
operand (NodeBranch b) = AGroup [b]
operand (NodeAlt bs) = AGroup bs

-- A node as an item of a concatenation: an alternation grouped, anything else itself.
item : AreNode -> AreBranch
item (NodeAtom a) = [PAtom a]
item (NodeBranch b) = b
item (NodeAlt bs) = [PAtom (AGroup bs)]

-- A node as arms of an alternation: an alternation's own arms, anything else one arm.
armsOf : AreNode -> List AreBranch
armsOf (NodeAtom a) = [[PAtom a]]
armsOf (NodeBranch b) = [b]
armsOf (NodeAlt bs) = bs

-- A count within DUPMAX, as the bound it is, or past it.
data Dup = WithinDup Bits8 | PastDup

dupOf : Count -> Dup
dupOf k = if k <= 255 then WithinDup (cast k) else PastDup

-- `x{k}` and `x{0,j}` within DUPMAX.
exactly : AreAtom -> Bits8 -> AreBranch
exactly _ 0 = []
exactly x 1 = [PAtom x]
exactly x k = [PQuantified x (QExactly k)]

atMostWithin : AreAtom -> Bits8 -> AreBranch
atMostWithin _ 0 = []
atMostWithin x 1 = [PQuantified x QOptional]
atMostWithin x j = [PQuantified x (QBetween 0 j)]

-- An operand repeated exactly k times, any count: k div 255 repetitions of `(?:x{255})` (nested the same way while
-- past DUPMAX), then k mod 255. Each level divides k by 255, and 255^8 exceeds 2^64 / 2, so the 8 levels a Count has
-- leave at most 1 at the last.
repeatExactly : (levels : Nat) -> AreAtom -> Count -> AreBranch
repeatExactly levels x k = case dupOf k of
  WithinDup b => exactly x b
  PastDup => case levels of
    Z => exactly x (cast k)
    S l => repeatExactly l (AGroup [[PQuantified x (QExactly 255)]]) (k `div` 255) ++ exactly x (cast (k `mod` 255))

-- An operand repeated 0 to j times: j div 255 repetitions of `(?:x{0,255})`, then up to j mod 255.
repeatAtMost : AreAtom -> Count -> AreBranch
repeatAtMost x j = case dupOf j of
  WithinDup b => atMostWithin x b
  PastDup => repeatExactly 8 (AGroup [[PQuantified x (QBetween 0 255)]]) (j `div` 255) ++ atMostWithin x (cast (j `mod` 255))

-- An operand repeated m to max times.
quantified : AreAtom -> Count -> RepeatMax -> AreBranch
quantified x 0 NoLimit = [PQuantified x QStar]
quantified x 1 NoLimit = [PQuantified x QPlus]
quantified x m NoLimit = case dupOf m of
  WithinDup b => [PQuantified x (QAtLeast b)]
  PastDup => repeatExactly 8 x m ++ [PQuantified x QStar]
quantified x m (UpTo n) = case (dupOf m, dupOf n) of
  (WithinDup a, WithinDup b) => if a == b then exactly x a else [PQuantified x (QBetween a b)]
  _ => repeatExactly 8 x m ++ repeatAtMost x (n - m)

-- The empty language: the bracket of every code point outside a text's universe (U+0000 and the surrogates).
neverAtom : AreAtom
neverAtom = ABracket True (MkNonEmpty (MkInterval 0x1 0xD7FF) [MkInterval 0xE000 0x10FFFF])

-- neverAtom's intervals are textUniverse's.
0 neverIsUniverse : intervalsOf Grizzle.Regex.Ir.textUniverse = [MkInterval 0x1 0xD7FF, MkInterval 0xE000 0x10FFFF]
neverIsUniverse = Refl

-- A set of code points: one escape, or a bracket expression of its intervals. The empty set, which matches no text,
-- is the empty language's bracket (the IR holds none: its parser makes an empty set `Never`).
charsAtom : CharSet -> AreAtom
charsAtom cs = case intervalsOf cs of
  [MkInterval lo hi] => if lo == hi then AEscape lo else ABracket False (MkNonEmpty (MkInterval lo hi) [])
  (i :: is) => ABracket False (MkNonEmpty i is)
  [] => neverAtom

-- The ARE of a node.
mutual
  areNode : Regex -> AreNode
  areNode Never = NodeAtom neverAtom
  areNode Eps = NodeAtom AEmpty
  areNode (Chars cs) = NodeAtom (charsAtom cs)
  areNode Bol = NodeBranch [PBol]
  areNode Eol = NodeBranch [PEol]
  areNode (Seq xs) = NodeBranch (items xs)
  areNode (Alt xs) = NodeAlt (arms xs)
  areNode (Repeat b m mx) = NodeBranch (quantified (operand (areNode b)) m mx)

  items : List Regex -> AreBranch
  items [] = []
  items (x :: xs) = item (areNode x) ++ items xs

  arms : List Regex -> List AreBranch
  arms [] = []
  arms (x :: xs) = armsOf (areNode x) ++ arms xs

||| A pattern's ARE as alternatives.
export
areOf : Regex -> List AreBranch
areOf r = armsOf (areNode r)

--------------------------------------------------------------------------------
-- Printing the tree: printable ASCII alone, so no U+0000 by its type
--------------------------------------------------------------------------------

||| A code point as a character-entry escape: `\uXXXX`, or `\UXXXXXXXX` past U+FFFF.
export
escapeOf : CodePoint -> AsciiText
escapeOf c = if c <= 0xFFFF then ascii '\\' :: ascii 'u' :: hexWidth 4 c else ascii '\\' :: ascii 'U' :: hexWidth 8 c

intervalText : Interval -> AsciiText
intervalText (MkInterval lo hi) = if lo == hi then escapeOf lo else escapeOf lo ++ ascii '-' :: escapeOf hi

quantText : AreQuant -> AsciiText
quantText QStar = [ascii '*']
quantText QPlus = [ascii '+']
quantText QOptional = [ascii '?']
quantText (QExactly k) = ascii '{' :: decimalBits8 k ++ [ascii '}']
quantText (QAtLeast m) = ascii '{' :: decimalBits8 m ++ [ascii ',', ascii '}']
quantText (QBetween m n) = ascii '{' :: decimalBits8 m ++ ascii ',' :: decimalBits8 n ++ [ascii '}']

mutual
  atomText : AreAtom -> AsciiText
  atomText (AEscape c) = escapeOf c
  atomText (ABracket negated (MkNonEmpty i is)) =
    ascii '[' :: (if negated then [ascii '^'] else []) ++ intervalText i ++ concatMap intervalText is ++ [ascii ']']
  atomText AEmpty = [ascii '(', ascii '?', ascii ':', ascii ')']
  atomText (AGroup bs) = ascii '(' :: ascii '?' :: ascii ':' :: altText bs ++ [ascii ')']

  pieceText : ArePiece -> AsciiText
  pieceText PBol = [ascii '^']
  pieceText PEol = [ascii '$']
  pieceText (PAtom a) = atomText a
  pieceText (PQuantified a q) = atomText a ++ quantText q

  branchText : AreBranch -> AsciiText
  branchText [] = []
  branchText (p :: ps) = pieceText p ++ branchText ps

  altText : List AreBranch -> AsciiText
  altText [] = []
  altText [b] = branchText b
  altText (b :: bs) = branchText b ++ ascii '|' :: altText bs

||| A pattern's ARE: the text `VALUE ~ '<ARE>'` searches by, printable ASCII alone (every code point is an escape).
export
printAre : Regex -> AsciiText
printAre r = altText (areOf r)

--------------------------------------------------------------------------------
-- What compiling the printed ARE costs PostgreSQL
--------------------------------------------------------------------------------

||| The shape of a printed ARE that PostgreSQL's compile pays for (regcomp.c repeat copies a repetition's body once per
||| counted occurrence): its consuming copies that every match passes (`mandatory`) and those it may skip
||| (`optional`), the longest path of consuming copies (`depth`: regc_nfa.c's traversals recurse along it, so its stack
||| reaches STACK_TOO_DEEP), and the longest run of copies that match the empty string (`emptyRun`: fixempties copies
||| arcs along a chain of empty arcs, quadratic in its length).
public export
record AreCost where
  constructor MkAreCost
  mandatory : Integer
  optional : Integer
  depth : Integer
  emptyRun : Integer

-- Whether a node can match without consuming a code point (an anchor is a constraint, no consumption).
skips : Regex -> Bool
skips = nullableAt True True

-- How many copies of a repetition's body PostgreSQL builds, and how many of them a match may skip.
repeatCopies : Count -> RepeatMax -> (Integer, Integer)
repeatCopies m (UpTo n) = (cast n, cast n - cast m)
repeatCopies m NoLimit = (cast m + 1, 1)

mutual
  -- The consuming copies of a node, under `skippable` (a copy a match may skip), as (mandatory, optional).
  copiesOf : (skippable : Bool) -> Regex -> (Integer, Integer)
  copiesOf s (Chars _) = if s then (0, 1) else (1, 0)
  copiesOf s (Seq xs) = copiesAll s xs
  copiesOf s (Alt xs) = copiesAll (orB s (anySkips xs)) xs
  copiesOf s (Repeat b m mx) =
    let (n, k) = repeatCopies m mx
        (bm, bo) = copiesOf s b
        (km, ko) = copiesOf True b
    in ((n - k) * bm + k * km, (n - k) * bo + k * ko)
  copiesOf _ _ = (0, 0)

  copiesAll : Bool -> List Regex -> (Integer, Integer)
  copiesAll _ [] = (0, 0)
  copiesAll s (x :: xs) = let (a, b) = copiesOf s x; (c, d) = copiesAll s xs in (a + c, b + d)

  anySkips : List Regex -> Bool
  anySkips [] = False
  anySkips (x :: xs) = orB (skips x) (anySkips xs)

mutual
  -- The longest path of consuming copies.
  depthOf : Regex -> Integer
  depthOf (Chars _) = 1
  depthOf (Seq xs) = depthSum xs
  depthOf (Alt xs) = depthMax xs
  depthOf (Repeat b m mx) = fst (repeatCopies m mx) * depthOf b
  depthOf _ = 0

  depthSum : List Regex -> Integer
  depthSum [] = 0
  depthSum (x :: xs) = depthOf x + depthSum xs

  depthMax : List Regex -> Integer
  depthMax [] = 0
  depthMax (x :: xs) = max (depthOf x) (depthMax xs)

mutual
  -- The longest run of copies matching the empty string: within an item, or across consecutive items that can.
  runOf : Regex -> Integer
  runOf Eps = 1
  runOf Bol = 1
  runOf Eol = 1
  runOf (Seq xs) = seqRun 0 0 xs
  runOf (Alt xs) = max (if anySkips xs then 1 else 0) (runMax xs)
  runOf (Repeat b m mx) =
    if skips b then fst (repeatCopies m mx) * max 1 (runOf b)
    else if m == 0 then max 1 (runOf b) else runOf b
  runOf _ = 0

  -- best so far, the current run of skippable items, the rest.
  seqRun : Integer -> Integer -> List Regex -> Integer
  seqRun best cur [] = max best cur
  seqRun best cur (x :: xs) =
    if skips x then seqRun (max best (runOf x)) (cur + max 1 (runOf x)) xs
    else seqRun (max best (max cur (runOf x))) 0 xs

  runMax : List Regex -> Integer
  runMax [] = 0
  runMax (x :: xs) = max (runOf x) (runMax xs)

||| What compiling a pattern's printed ARE costs PostgreSQL.
export
areCost : Regex -> AreCost
areCost r = let (m, o) = copiesOf False r in MkAreCost m o (depthOf r) (runOf r)

||| The nanoseconds a write may pay PostgreSQL 19.0 to compile a pattern's printed ARE, bounded from above by the
||| measured costs (Grizzle.PgAxiom: pgAreMandatoryCopyNs, pgAreOptionalCopyNs, pgAreEmptyRunNs).
export
areCompileNs : AreCost -> Integer
areCompileNs c =
  c.mandatory * pgAreMandatoryCopyNs + c.optional * pgAreOptionalCopyNs + c.emptyRun * c.emptyRun * pgAreEmptyRunNs

||| Whether a write can compile a pattern's printed ARE: within the stack's floor (a longest path past pgAreMaxDepth's
||| bound fails with 2201B at max_stack_depth = 100kB under the preloads it was measured with, AxAreCompileLimits) and
||| within a write's budget for one pattern (pgAreCompileBudgetNs), or the measure it passes.
public export
data AreFit : Type where
  AreFits : AreFit
  AreTooDeep : (depth : Integer) -> (0 past : (depth > Grizzle.PgAxiom.pgAreMaxDepth.bound) = True) -> AreFit
  AreTooCostly : (compileNs : Integer) -> (0 past : (compileNs > Grizzle.PgAxiom.pgAreCompileBudgetNs) = True) -> AreFit

export
areFit : (0 _ : Holds AxAreCompileLimits) -> Regex -> AreFit
areFit _ r = deep (areCost r)
  where
    budget : Integer -> AreFit
    budget ns with (ns > pgAreCompileBudgetNs) proof past
      _ | True = AreTooCostly ns past
      _ | False = AreFits
    deep : AreCost -> AreFit
    deep c with (c.depth > pgAreMaxDepth.bound) proof past
      _ | True = AreTooDeep c.depth past
      _ | False = budget (areCompileNs c)

--------------------------------------------------------------------------------
-- Proved at compile time: the printed ARE and the measure at their edges
--------------------------------------------------------------------------------

-- `x`, as the IR holds it.
ex : Regex
ex = Chars (csSingle 0x78)

-- `^x{k}$`: the chain family of AxAreCompileLimits.
chain : Count -> Regex
chain k = Seq [Bol, Repeat ex k (UpTo k), Eol]

-- `^(?:a?){k}$`: the empty-run family (`a?` as the IR holds it: the empty string or `a`).
optionals : Count -> Regex
optionals k = Seq [Bol, Repeat (Alt [Eps, Chars (csSingle 0x61)]) k (UpTo k), Eol]

-- The chain family at the stack floor's edge: 1847 fits, 1848 is too deep.
0 chainAtEdge : (0 h : Holds AxAreCompileLimits) -> areFit h (chain 1847) = AreFits
chainAtEdge _ = Refl

0 chainPastEdge : (0 h : Holds AxAreCompileLimits) -> areFit h (chain 1848) = AreTooDeep 1848 Refl
chainPastEdge _ = Refl

-- The empty-run family at the compile budget's edge: 64 fits, 65 costs past it.
0 optionalsAtEdge : (0 h : Holds AxAreCompileLimits) -> areFit h (optionals 64) = AreFits
optionalsAtEdge _ = Refl

0 optionalsPastEdge : (0 h : Holds AxAreCompileLimits) -> areFit h (optionals 65) = AreTooCostly 1566480 Refl
optionalsPastEdge _ = Refl

--------------------------------------------------------------------------------
-- A checked pattern: the one way to a pattern CHECK
--------------------------------------------------------------------------------

||| A pattern the checker admitted: its source and flags as written, its IR, the proof that a write compiles its ARE
||| within PostgreSQL's limits, and that ARE, printed once. Minted only by `checkPattern` (the constructor is this
||| module's), so no pattern reaches a CHECK unparsed, unfitted, or printed twice.
export
record CheckedPattern where
  constructor MkCheckedPattern
  source : String
  flags : PatternFlags
  regex : Regex
  0 compiles : Holds AxAreCompileLimits
  0 fits : areFit compiles regex = AreFits
  are : AsciiText

||| The source as the author wrote it.
export
patternSource : CheckedPattern -> String
patternSource p = p.source

||| The pattern's language, as the checker parsed it.
export
patternRegex : CheckedPattern -> Regex
patternRegex p = p.regex

||| The pattern's ARE as PostgreSQL's `~` reads it: printable ASCII, so no U+0000.
export
patternAre : CheckedPattern -> AsciiText
patternAre p = p.are

||| What the checker decides of a pattern: admitted, or refused as malformed or outside grizzle's grammar (at its
||| code point), past the stack floor, or past a write's compile budget.
public export
data PatternVerdict : Type where
  PatternAdmitted : CheckedPattern -> PatternVerdict
  PatternMalformed : PatternFault -> PatternVerdict
  PatternTooDeep : (depth : Integer) -> (0 past : (depth > Grizzle.PgAxiom.pgAreMaxDepth.bound) = True) -> PatternVerdict
  PatternTooCostly : (compileNs : Integer) -> (0 past : (compileNs > Grizzle.PgAxiom.pgAreCompileBudgetNs) = True)
                  -> PatternVerdict

||| Parses, fits and prints a pattern once.
export
checkPattern : (0 ax : Holds AxAreCompileLimits) -> PatternDesc -> PatternVerdict
checkPattern ax pat = case parseRegex pat.flags pat.source of
  RefusedPattern f => PatternMalformed f
  ParsedRegex r => fitted r
  where
    fitted : Regex -> PatternVerdict
    fitted r with (areFit ax r) proof fit
      _ | AreTooDeep d past = PatternTooDeep d past
      _ | AreTooCostly n past = PatternTooCostly n past
      _ | AreFits = PatternAdmitted (MkCheckedPattern pat.source pat.flags r ax fit (printAre r))
