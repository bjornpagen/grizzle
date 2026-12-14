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
import Grizzle.Refusal
import Grizzle.Sql.Ast
import Grizzle.PgAxiom
import Grizzle.Regex.Ir
import Grizzle.Regex.Automata
import Grizzle.Desc.Ast

%default total

-- The greatest count an ARE bound states (DUPMAX).
dupMax : Count
dupMax = 255

hexDigit : Bits32 -> Char
hexDigit d = if d < 10 then chr (cast d + ord '0') else chr (cast d - 10 + ord 'A')

-- A code point's `width` hex digits, most significant first.
hexOf : Nat -> Bits32 -> List Char
hexOf w c = go w c []
  where
    go : Nat -> Bits32 -> List Char -> List Char
    go Z _ acc = acc
    go (S k) v acc = go k (v `div` 16) (hexDigit (v `mod` 16) :: acc)

||| A code point as a character-entry escape: `\uXXXX`, or `\UXXXXXXXX` past U+FFFF.
export
escapeOf : CodePoint -> String
escapeOf c = if c <= 0xFFFF then pack ('\\' :: 'u' :: hexOf 4 c) else pack ('\\' :: 'U' :: hexOf 8 c)

intervalText : Interval -> String
intervalText (MkInterval lo hi) = if lo == hi then escapeOf lo else escapeOf lo ++ "-" ++ escapeOf hi

||| A set of code points: one escape, or a bracket expression of its intervals.
export
charsText : CharSet -> String
charsText cs = case intervalsOf cs of
  [MkInterval lo hi] => if lo == hi then escapeOf lo else "[" ++ intervalText (MkInterval lo hi) ++ "]"
  is => "[" ++ concatMap intervalText is ++ "]"

-- A printed node and whether it is one atom a quantifier may follow (an escape, a bracket or a group).
record Printed where
  constructor MkPrinted
  text : String
  atom : Bool

group : String -> String
group s = "(?:" ++ s ++ ")"

-- A node as a quantifier's operand: itself when it is an atom, else grouped.
operand : Printed -> String
operand p = if p.atom then p.text else group p.text

-- A node as an item of a concatenation: an alternation grouped, anything else itself.
item : Regex -> Printed -> String
item (Alt _) p = group p.text
item _ p = p.text

-- `x{k}` and `x{m,n}` within DUPMAX.
exactly : String -> Count -> String
exactly x 0 = ""
exactly x 1 = x
exactly x k = x ++ "{" ++ show k ++ "}"

atMostWithin : String -> Count -> String
atMostWithin x 0 = ""
atMostWithin x 1 = x ++ "?"
atMostWithin x j = x ++ "{0," ++ show j ++ "}"

-- An operand repeated exactly k times, any k up to 2^53: k div 255 repetitions of `x{255}` (nested the same way
-- while past DUPMAX), then k mod 255. Each level divides k by 255, so 8 levels reach 2^53's (255^7 > 2^53).
repeatExactly : (fuel : Nat) -> String -> Count -> Lookup String
repeatExactly fuel x k =
  if k <= dupMax then Found (exactly x k)
  else case fuel of
    Z => Missing
    S f => mapLookup (\q => q ++ exactly x (k `mod` dupMax)) (repeatExactly f (group (x ++ "{255}")) (k `div` dupMax))

-- An operand repeated 0 to j times: j div 255 repetitions of `x{0,255}`, then up to j mod 255.
repeatAtMost : (fuel : Nat) -> String -> Count -> Lookup String
repeatAtMost fuel x j =
  if j <= dupMax then Found (atMostWithin x j)
  else mapLookup (\q => q ++ atMostWithin x (j `mod` dupMax)) (repeatExactly fuel (group (x ++ "{0,255}")) (j `div` dupMax))

-- An operand repeated m to max times.
quantified : String -> Count -> RepeatMax -> Lookup String
quantified x 0 NoLimit = Found (x ++ "*")
quantified x 1 NoLimit = Found (x ++ "+")
quantified x m NoLimit =
  if m <= dupMax then Found (x ++ "{" ++ show m ++ ",}") else mapLookup (++ (x ++ "*")) (repeatExactly 8 x m)
quantified x m (UpTo n) =
  if n <= dupMax then Found (if m == n then exactly x m else x ++ "{" ++ show m ++ "," ++ show n ++ "}")
  else case (repeatExactly 8 x m, repeatAtMost 8 x (n - m)) of
    (Found a, Found b) => Found (a ++ b)
    _ => Missing

-- The ARE of a node, or Missing where a count passes 2^53 (no Count does: countOf holds counts at 2^53).
mutual
  printed : Regex -> Lookup Printed
  printed Never = Found (MkPrinted ("[^" ++ concatMap intervalText (intervalsOf textUniverse) ++ "]") True)
  printed Eps = Found (MkPrinted (group "") True)
  printed (Chars cs) = Found (MkPrinted (charsText cs) True)
  printed Bol = Found (MkPrinted "^" False)
  printed Eol = Found (MkPrinted "$" False)
  printed (Seq xs) = mapLookup (\ts => MkPrinted (concat ts) False) (items xs)
  printed (Alt xs) = mapLookup (\ts => MkPrinted (joinBy "|" ts) False) (arms xs)
  printed (Repeat b m mx) = case printed b of
    Found p => mapLookup (\t => MkPrinted t False) (quantified (operand p) m mx)
    Missing => Missing

  items : List Regex -> Lookup (List String)
  items [] = Found []
  items (x :: xs) = case (printed x, items xs) of
    (Found p, Found ts) => Found (item x p :: ts)
    _ => Missing

  arms : List Regex -> Lookup (List String)
  arms [] = Found []
  arms (x :: xs) = case (printed x, arms xs) of
    (Found p, Found ts) => Found (p.text :: ts)
    _ => Missing

||| A pattern's ARE: the text `VALUE ~ '<ARE>'` searches by, with the proof it holds no U+0000 (it holds only ASCII
||| printing characters: every code point is an escape). An internal error is unreachable: no count of the IR passes
||| 2^53, and no printed character is U+0000.
export
printAre : Regex -> Outcome (s : String ** hasNul s = False)
printAre r = case printed r of
  Missing => Internal (MkIce "Regex.Are: a count past 2^53")
  Found p => checked p.text
  where
    checked : String -> Outcome (s : String ** hasNul s = False)
    checked s with (hasNul s) proof noNul
      _ | False = Done (s ** noNul)
      _ | True = Internal (MkIce "Regex.Are: a printed ARE holds U+0000")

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
  AreTooDeep : (depth : Integer) -> AreFit
  AreTooCostly : (compileNs : Integer) -> AreFit

export
areFit : Regex -> AreFit
areFit r =
  let c = areCost r in
  if c.depth > pgAreMaxDepth.bound then AreTooDeep c.depth
  else let ns = areCompileNs c in if ns > pgAreCompileBudgetNs then AreTooCostly ns else AreFits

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

-- A code point is its escape, past U+FFFF the eight-digit one.
0 escapeBmp : escapeOf 0x78 = "\\u0078"
escapeBmp = Refl

0 escapeAstral : escapeOf 0x10FFFF = "\\U0010FFFF"
escapeAstral = Refl

-- The chain family at the stack floor's edge: 1847 fits, 1848 is too deep.
0 chainAtEdge : areFit (chain 1847) = AreFits
chainAtEdge = Refl

0 chainPastEdge : areFit (chain 1848) = AreTooDeep 1848
chainPastEdge = Refl

-- The empty-run family at the compile budget's edge: 64 fits, 65 costs past it.
0 optionalsAtEdge : areFit (optionals 64) = AreFits
optionalsAtEdge = Refl

0 optionalsPastEdge : areFit (optionals 65) = AreTooCostly 1566480
optionalsPastEdge = Refl

--------------------------------------------------------------------------------
-- A checked pattern: the one way to a pattern CHECK
--------------------------------------------------------------------------------

||| A pattern the checker admitted: its source and flags as written, its IR with the parse receipt tying it to exactly
||| that source (parseRegex flags source = ParsedRegex regex), the proof that a write compiles its ARE within
||| PostgreSQL's limits, and that ARE, printed once. Minted only by `checkPattern` (the constructor is this module's),
||| so no pattern reaches a CHECK unparsed, unfitted, printed twice, or with a source beside another source's regex.
export
record CheckedPattern where
  constructor MkCheckedPattern
  source : String
  flags : PatternFlags
  regex : Regex
  0 parsed : parseRegex flags source = ParsedRegex regex
  0 fits : areFit regex = AreFits
  are : String
  noNul : hasNul are = False

||| The source as the author wrote it.
export
patternSource : CheckedPattern -> String
patternSource p = p.source

||| The pattern's language, as the checker parsed it.
export
patternRegex : CheckedPattern -> Regex
patternRegex p = p.regex

||| The pattern's flags as written.
export
patternFlags : CheckedPattern -> PatternFlags
patternFlags p = p.flags

||| The parse receipt: the pattern's regex is exactly what its source parses to under its flags.
export
0 patternParsed : (p : CheckedPattern) -> parseRegex (patternFlags p) (patternSource p) = ParsedRegex (patternRegex p)
patternParsed p = p.parsed

||| The fit receipt: a write compiles the pattern's ARE within PostgreSQL's limits.
export
0 patternFits : (p : CheckedPattern) -> areFit (patternRegex p) = AreFits
patternFits p = p.fits

||| The pattern's ARE as PostgreSQL's `~` reads it, with the proof it holds no U+0000.
export
patternAre : (p : CheckedPattern) -> (s : String ** hasNul s = False)
patternAre p = (p.are ** p.noNul)

||| What the checker decides of a pattern: admitted, or refused as malformed or outside grizzle's grammar (at its
||| code point), past the stack floor, or past a write's compile budget.
public export
data PatternVerdict : Type where
  PatternAdmitted : CheckedPattern -> PatternVerdict
  PatternMalformed : PatternFault -> PatternVerdict
  PatternTooDeep : (depth : Integer) -> PatternVerdict
  PatternTooCostly : (compileNs : Integer) -> PatternVerdict

||| Parses, fits and prints a pattern once. An internal error is unreachable: printAre fails only past 2^53 or on a
||| U+0000 it cannot print (see printAre).
export
checkPattern : PatternDesc -> Outcome PatternVerdict
checkPattern pat with (parseRegex pat.flags pat.source) proof parsed
  _ | RefusedPattern f = Done (PatternMalformed f)
  _ | ParsedRegex r = fitted r parsed
  where
    fitted : (r : Regex) -> (0 _ : parseRegex pat.flags pat.source = ParsedRegex r) -> Outcome PatternVerdict
    fitted r parsedR with (areFit r) proof fit
      _ | AreTooDeep d = Done (PatternTooDeep d)
      _ | AreTooCostly n = Done (PatternTooCostly n)
      _ | AreFits = mapOutcome (\(s ** ok) => PatternAdmitted (MkCheckedPattern pat.source pat.flags r parsedR fit s ok)) (printAre r)
