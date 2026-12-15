||| Text refinement types by pattern, for the Idris API: a literal of such a type carries the proof that it is a member,
||| decided while the module is type-checked from the same automaton the engine's checker builds
||| (`Grizzle.Regex.Automata`), so a literal outside its refinement type is refused at its call, never at run time.
|||
||| None of this reaches the emitters: the description carries a refinement's patterns as text, PostgreSQL's domain
||| CHECK checks run-time values, and the generated `.d.ts` types the attribute with arkregex. This module only spares an
||| Idris author a literal the database would refuse.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
module Grizzle.Edsl.Regex

import Language.Reflection
import Grizzle.Base.Prelude
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
|||
||| A macro reduces its definitions in the module that calls it, where Idris unfolds only what that module sees: so the
||| modules the patterns, the automata and the NFC check read are imported publicly here, and every module calling
||| `regex` or `ofText` sees them (a module that did not see the Unicode tables left `isNfc` stuck, and the refusal of
||| a decomposed literal was an elaborator's "not a data value", bug B14).
module Grizzle.Edsl.Regex

import public Data.Bits
import Language.Reflection
import public Grizzle.Base.Prelude
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Types
import Grizzle.Desc.Ast
import Grizzle.Refusal
import Grizzle.Refusal.Format
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Regex.Ir
import Grizzle.Regex.Automata
import Grizzle.Encoding.Nfc
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import public Grizzle.Regex.Ir
import public Grizzle.Regex.Automata
import public Grizzle.Encoding.Nfc
import public Grizzle.Encoding.UnicodeTables
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%language ElabReflection
%hide Language.Reflection.TT.Name
%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Texts

||| Every code point below U+0300, the first combining mark: every such code point is NFC_Quick_Check=Yes, so the text
||| is NFC.
public export
belowCombining : List Char -> Bool
belowCombining [] = True
belowCombining (c :: cs) = if ord c < 0x300 then belowCombining cs else False

||| NFC, deciding the common case without the normalization tables.
public export
nfcLiteral : String -> Bool
nfcLiteral lit = if belowCombining (unpack lit) then True else isNfc lit

||| No U+0000, which PostgreSQL's text cannot hold.
public export
noNul : List Char -> Bool
noNul [] = True
noNul (c :: cs) = if ord c == 0 then False else noNul cs

-- ---------------------------------------------------------------------------------------------------------------
-- Patterns

||| A pattern's source parsed and compiled, or the grammar's reason it is not a pattern.
public export
data Compiled : Type where
  CompiledTo : Dfa -> Compiled
  NotPattern : PatternFault -> Compiled

||| The one way a source becomes an automaton: the engine's parser and compiler.
public export
compilePattern : PatternFlags -> String -> Compiled
compilePattern fl src =
  case parseRegex fl src of
    ParsedRegex re => CompiledTo (compileDfa re)
    RefusedPattern fault => NotPattern fault

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| No flag set (`u` is always on): `{ s := True } noFlags` makes `.` match every code point.
public export
noFlags : PatternFlags
noFlags = MkPatternFlags False

||| Whether a source is a pattern of grizzle's grammar.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Unicode mode alone (`u`, always on).
public export
unicode : PatternFlags
unicode = MkPatternFlags False

||| Unicode mode, `.` matching a line break too (`s`).
public export
dotAll : PatternFlags
dotAll = MkPatternFlags True

||| Whether a source is a pattern of grizzle's grammar.
||| A pattern of grizzle's grammar: its flags and source as written (what the description carries), with the proof
||| that the engine's parser takes them. A match is decided by `compilePattern`'s automaton itself, so a pattern is
||| sound whoever builds it; `regex` builds it while the module is type-checked, refusing a source outside the grammar
||| at its call.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
isPattern : Compiled -> Bool
isPattern (CompiledTo _) = True
isPattern (NotPattern _) = False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A pattern of grizzle's grammar: its flags and source as written (what the description carries), with the proof
||| that the engine's parser takes them. A match is decided by `compilePattern`'s automaton itself, so a pattern is
||| sound whoever builds it; `regexLit` builds it while the module is type-checked, refusing a source outside the
||| grammar at its call.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- ---------------------------------------------------------------------------------------------------------------
-- Position automata

||| One position of a pattern's position automaton (Glushkov's): a code point set of the pattern, the positions that
||| may consume the code point after it (a bit each), and whether a match may end right after it inside the text or at
||| its end.
public export
record Position where
  constructor MkPosition
  chars : CharSet
  follow : Integer
  endsInside : Bool
  endsAtEnd : Bool

||| A pattern's position automaton: its positions, the positions a match may start with at the text's start and inside
||| it, and whether the pattern matches the empty string at the start (of the empty text, of a longer one) or inside
||| the text (at its end, before it). A state is the set of positions reached, an Integer of their bits, so every state
||| is a numeral: a literal's run is a list of numerals, each checked from the one before in one step.
public export
record Positions where
  constructor MkPositions
  table : List Position
  firstAtStart : Integer
  firstInside : Integer
  emptyStartEnd : Bool
  emptyStart : Bool
  emptyInsideEnd : Bool
  emptyInside : Bool

-- A fragment of a pattern while its automaton is built: its positions' sets and follow bits (from `offset`), the
-- positions it may start with (at the start, inside), the positions it may end after (with the rest of it empty at
-- the text's end, inside), and whether it matches the empty string at a position at the start or not and at the end or
-- not.
public export
record Frag where
  constructor MkFrag
  sets : List CharSet
  follows : List Integer
  firstS : Integer
  firstM : Integer
  lastE : Integer
  lastM : Integer
  nullSE : Bool
  nullSM : Bool
  nullME : Bool
  nullMM : Bool

public export
fragSize : Frag -> Nat
fragSize f = length (sets f)

public export
emptyFrag : (se, sm, me, mm : Bool) -> Frag
emptyFrag se sm me mm = MkFrag [] [] 0 0 0 0 se sm me mm

public export
charsFrag : Nat -> CharSet -> Frag
charsFrag offset s = let b = bit offset in MkFrag [s] [0] b b b b False False False False

-- Each position of `fs` (from `offset`) in `lasts` may be followed by the positions `nexts`.
public export
addFollow : Nat -> Integer -> Integer -> List Integer -> List Integer
addFollow _ _ _ [] = []
addFollow i lasts nexts (f :: fs) = (if testBit lasts i then f .|. nexts else f) :: addFollow (S i) lasts nexts fs

public export
seqFrag : Nat -> Frag -> Frag -> Frag
seqFrag offset a b =
  MkFrag (sets a ++ sets b) (addFollow offset (lastM a) (firstM b) (follows a) ++ follows b)
    (firstS a .|. (if nullSM a then firstS b else 0))
    (firstM a .|. (if nullMM a then firstM b else 0))
    (lastE b .|. (if nullME b then lastE a else 0))
    (lastM b .|. (if nullMM b then lastM a else 0))
    (nullSE a && nullSE b) (nullSM a && nullSM b) (nullME a && nullME b) (nullMM a && nullMM b)

public export
altFrag : Frag -> Frag -> Frag
altFrag a b =
  MkFrag (sets a ++ sets b) (follows a ++ follows b) (firstS a .|. firstS b) (firstM a .|. firstM b)
    (lastE a .|. lastE b) (lastM a .|. lastM b)
    (nullSE a || nullSE b) (nullSM a || nullSM b) (nullME a || nullME b) (nullMM a || nullMM b)

public export
starFrag : Nat -> Frag -> Frag
starFrag offset a =
  MkFrag (sets a) (addFollow offset (lastM a) (firstM a) (follows a)) (firstS a) (firstM a) (lastE a) (lastM a)
    True True True True

-- A fragment normalized once and written out as a value, so what is built from it next reads a value, never the
-- computation that made it (the normalizer shares nothing: a fragment read twice would be built twice).
public export
force : Frag -> Elab Frag
force f = do
  t <- quote f
  check t

mutual
  ||| The fragment of a regex whose first position is `offset`, each combination written out once.
  public export
  fragOf : Nat -> Regex -> Elab Frag
  fragOf _ Never = pure (emptyFrag False False False False)
  fragOf _ Eps = pure (emptyFrag True True True True)
  fragOf o (Chars s) = force (charsFrag o s)
  fragOf _ Bol = pure (emptyFrag True True False False)
  fragOf _ Eol = pure (emptyFrag True False True False)
  fragOf o (Seq xs) = seqOf o xs
  fragOf o (Alt xs) = altOf o xs
  fragOf o (Repeat b m NoLimit) = do
    lead <- copies o b (integerToNat (cast m))
    rest <- fragOf (o + fragSize lead) b
    force (seqFrag o lead (starFrag (o + fragSize lead) rest))
  fragOf o (Repeat b m (UpTo n)) = do
    lead <- copies o b (integerToNat (cast m))
    optional (o + fragSize lead) b (minus (integerToNat (cast n)) (integerToNat (cast m))) >>= force . seqFrag o lead

  public export
  seqOf : Nat -> List Regex -> Elab Frag
  seqOf _ [] = pure (emptyFrag True True True True)
  seqOf o (x :: xs) = do
    a <- fragOf o x
    b <- seqOf (o + fragSize a) xs
    force (seqFrag o a b)

  public export
  altOf : Nat -> List Regex -> Elab Frag
  altOf _ [] = pure (emptyFrag False False False False)
  altOf o (x :: xs) = do
    a <- fragOf o x
    b <- altOf (o + fragSize a) xs
    force (altFrag a b)

  -- `k` copies of the body in sequence.
  public export
  copies : Nat -> Regex -> Nat -> Elab Frag
  copies _ _ Z = pure (emptyFrag True True True True)
  copies o b (S k) = do
    a <- fragOf o b
    rest <- copies (o + fragSize a) b k
    force (seqFrag o a rest)

  -- `k` optional copies of the body in sequence (`b?` each).
  public export
  optional : Nat -> Regex -> Nat -> Elab Frag
  optional _ _ Z = pure (emptyFrag True True True True)
  optional o b (S k) = do
    a <- fragOf o b
    rest <- optional (o + fragSize a) b k
    force (seqFrag o (altFrag (emptyFrag True True True True) a) rest)

public export
positionsOf : Frag -> Positions
positionsOf f =
  MkPositions (entries 0 (sets f) (follows f)) (firstS f) (firstM f) (nullSE f) (nullSM f) (nullME f) (nullMM f)
  where
    entries : Nat -> List CharSet -> List Integer -> List Position
    entries i (s :: ss) (fl :: fls) = MkPosition s fl (testBit (lastM f) i) (testBit (lastE f) i) :: entries (S i) ss fls
    entries _ _ _ = []

||| The positions reached from state `st` by consuming `c`, at the text's start or inside it: those following a
||| position of `st`, or starting a match here, whose set holds `c`.
public export
advance : Positions -> (atStart : Bool) -> Integer -> Char -> Integer
advance a s st c = consumes (table a) 0 (followOf (table a) 0 .|. (if s then firstAtStart a else firstInside a))
  where
    followOf : List Position -> Nat -> Integer
    followOf [] _ = 0
    followOf (p :: ps) i = (if testBit st i then follow p else 0) .|. followOf ps (S i)
    consumes : List Position -> Nat -> Integer -> Integer
    consumes [] _ _ = 0
    consumes (p :: ps) i cand =
      (if testBit cand i && csMember (cast (ord c)) (chars p) then bit i else 0) .|. consumes ps (S i) cand

||| Whether a match ends right after the code point that reached `st`: at a position of `st` with the rest empty, or as
||| the empty match here.
public export
endsAfter : Positions -> (atEnd : Bool) -> Integer -> Bool
endsAfter a atEnd st = go (table a) 0 || (if atEnd then emptyInsideEnd a else emptyInside a)
  where
    go : List Position -> Nat -> Bool
    go [] _ = False
    go (p :: ps) i = (testBit st i && (if atEnd then endsAtEnd p else endsInside p)) || go ps (S i)

public export
isLast : List Char -> Bool
isLast [] = True
isLast (_ :: _) = False

||| A run of the position automaton over a text from state `st`, ending where a match ends: each next state written
||| out as a numeral with the proof that one step reaches it. The type checker checks each step from a written state,
||| so checking a literal is linear in its length (the derivative automaton, run by one reduction, rebuilt every
||| earlier state at each step: exponential, bug B34).
public export
data Run : Positions -> (atStart : Bool) -> Integer -> List Char -> Type where
  RunEnds :
    (next : Integer) -> (0 step : advance a s st c = next) -> (0 ends : endsAfter a (isLast cs) next = True) ->
    Run a s st (c :: cs)
  RunOn : (next : Integer) -> (0 step : advance a s st c = next) -> Run a False next cs -> Run a s st (c :: cs)

||| A text holds a match of the pattern (search semantics, as PostgreSQL's `~`): the empty match at its start, or a run.
public export
data Matches : Positions -> List Char -> Type where
  MatchesEmpty : {0 a : Positions} -> {0 cs : List Char} -> (0 ok : (if isLast cs then emptyStartEnd a else emptyStart a) = True) -> Matches a cs
  MatchesRun : Run a True 0 cs -> Matches a cs

-- ---------------------------------------------------------------------------------------------------------------
-- Patterns

||| A pattern of grizzle's grammar: its flags and source as written (what the description carries), the proof that the
||| engine's parser takes them, and its position automaton, built while the module is type-checked from the engine's
||| parse and written out as a value.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
record Pattern where
  constructor MkCompiledPattern
  flags : PatternFlags
  source : String
  0 compiles : isPattern (compilePattern flags source) = True
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

||| `regexLit noFlags "^i_[0-9a-z]{1,32}$"`: the pattern, parsed while the module is type-checked; a source outside
||| grizzle's grammar is refused here with the grammar's reason.
export %macro
regexLit : PatternFlags -> String -> Elab Pattern
regexLit fl src =
  case compilePattern fl src of
    NotPattern fault => fail (formatRefusalKind (PatternRefused src fault))
    CompiledTo _ => if not (nfcLiteral src) then fail (formatRefusalKind (LiteralNotNfc src)) else do
      flT <- quote fl
      srcT <- quote src
      check `(Grizzle.Edsl.Regex.MkCompiledPattern ~(flT) ~(srcT) Refl)

-- ---------------------------------------------------------------------------------------------------------------
-- Refinement types

||| A refinement type of text: `{ x : text | x matches every pattern, x has at most the bound's bytes }`, every text NFC.
public export
record RegexRefinement where
  constructor MkRegexRefinement
  name : QualName
  patterns : NonEmpty Pattern
  bytes : MaxBytes
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  positions : Positions

public export
patternTerm : PatternFlags -> String -> Elab TTImp
patternTerm fl src =
  case compilePattern fl src of
    NotPattern fault => fail (renderDoc (refusalDoc (PatternRefused src fault)))
    CompiledTo (MkDfa re) => if not (nfcLiteral src) then fail (renderDoc (refusalDoc (LiteralNotNfc src))) else do
      frag <- fragOf 0 re
      posT <- quote (positionsOf frag)
      flT <- quote fl
      srcT <- quote src
      pure `(Grizzle.Edsl.Regex.MkCompiledPattern ~(flT) ~(srcT) Refl ~(posT))

||| `regex "^i_[0-9a-z]{1,32}$"`: a pattern in Unicode mode (the TypeScript API's `g.regex`), parsed while the module
||| is type-checked; a source outside grizzle's grammar is refused here with the grammar's reason.
export %macro
regex : String -> Elab Pattern
regex src = patternTerm unicode src >>= check

||| A pattern in Unicode mode whose `.` also matches a line break (`g.regexDotAll`).
export %macro
regexDotAll : String -> Elab Pattern
regexDotAll src = patternTerm dotAll src >>= check

-- ---------------------------------------------------------------------------------------------------------------
-- Literals of text refinement types
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

public export
codePointBytes : Char -> Nat
codePointBytes c =
  let n = ord c
  in if n < 0x80 then 1 else if n < 0x800 then 2 else if n < 0x10000 then 3 else 4

||| A text's length in UTF-8 bytes.
public export
utf8Bytes : List Char -> Nat
utf8Bytes [] = Z
utf8Bytes (c :: cs) = codePointBytes c + utf8Bytes cs

public export
withinBytes : MaxBytes -> String -> Bool
withinBytes NoMaxBytes _ = True
withinBytes (AtMostBytes n) lit = utf8Bytes (unpack lit) <= n

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

||| Whether a compiled pattern matches a text: the engine's automaton decides (search semantics, as PostgreSQL's `~`).
public export
matchesCompiled : Compiled -> String -> Bool
matchesCompiled (CompiledTo dfa) lit = dfaAccepts dfa lit
matchesCompiled (NotPattern _) _ = False

public export
allMatch : List Pattern -> String -> Bool
allMatch [] _ = True
allMatch (p :: ps) lit = if matchesCompiled (compilePattern (flags p) (source p)) lit then allMatch ps lit else False

||| Whether `lit` is a member of the refinement type: NFC, within its bytes, matching every pattern.
public export
member : RegexRefinement -> String -> Bool
member r lit =
  andB (noNul (unpack lit))
    (andB (nfcLiteral lit) (andB (withinBytes (bytes r) lit) (allMatch (neToList (patterns r)) lit)))

||| `lit` is a member of `r`, by the type checker's reduction of `member`.
public export
Matches : RegexRefinement -> String -> Type
Matches r lit = member r lit = True

||| A literal of a refinement type, with its membership proof.
public export
data RefinedText : RegexRefinement -> Type where
  MkRefinedText : (lit : String) -> (0 ok : Matches r lit) -> RefinedText r

export
refinedText : RefinedText r -> String
refinedText (MkRefinedText lit _) = lit

-- The first reason a literal is not a member, for the message; `member` runs once, the reasons only on a refusal.
public export
data NonMember : Type where
  NotNfc : NonMember
  OutsidePatterns : NonMember
  IsMember : NonMember

public export
nonMember : RegexRefinement -> String -> NonMember
nonMember r lit =
  if member r lit then IsMember else (if nfcLiteral lit then OutsidePatterns else NotNfc)

||| `refinementLit ItemId "i_42"`: a literal of `ItemId`, its membership decided here; a literal that is not NFC, has
||| more bytes than the bound or misses a pattern is refused with the refinement's name.
export %macro
refinementLit : (r : RegexRefinement) -> (lit : String) -> Elab (RefinedText r)
refinementLit r lit =
  case nonMember r lit of
    IsMember => do
      litT <- quote lit
      check `(Grizzle.Edsl.Regex.MkRefinedText ~(litT) Refl)
    NotNfc => fail (formatRefusalKind (LiteralNotNfc lit))
    OutsidePatterns => fail (formatRefusalKind (LiteralOutsideRefinement (name r) lit))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A text every pattern matches.
public export
data AllMatch : List Pattern -> List Char -> Type where
  NoPattern : AllMatch [] cs
  PatternMatches : Matches (positions p) cs -> AllMatch ps cs -> AllMatch (p :: ps) cs

||| A literal of the text type matching `ps` within `bytes`: NFC, no U+0000, within the bound, and matched by every
||| pattern, each fact an erased proof.
public export
data MemberText : (0 ps : List Pattern) -> (0 bytes : MaxBytes) -> Type where
  MkMemberText :
    (lit : String) -> (0 nul : noNul (unpack lit) = True) -> (0 nfc : nfcLiteral lit = True) ->
    (0 within : withinBytes bytes lit = True) -> (0 matched : AllMatch ps (unpack lit)) -> MemberText ps bytes

export
memberText : MemberText ps bytes -> String
memberText (MkMemberText lit _ _ _ _) = lit

-- A proof term, or none where the text holds no match.
public export
data Proof : Type where
  Proved : TTImp -> Proof
  Unproved : Proof

-- The run from `st`, each next state normalized once (a numeral) and written into the proof.
public export
runTerm : Positions -> Bool -> Integer -> List Char -> Elab Proof
runTerm _ _ _ [] = pure Unproved
runTerm a s st (c :: cs) = do
  nextT <- quote (advance a s st c)
  next <- check {expected = Integer} nextT
  if endsAfter a (isLast cs) next
    then pure (Proved `(Grizzle.Edsl.Regex.RunEnds ~(nextT) Refl Refl))
    else do
      rest <- runTerm a False next cs
      pure (case rest of
        Proved restT => Proved `(Grizzle.Edsl.Regex.RunOn ~(nextT) Refl ~(restT))
        Unproved => Unproved)

public export
matchesTerm : Positions -> List Char -> Elab Proof
matchesTerm a cs =
  if (if isLast cs then emptyStartEnd a else emptyStart a)
    then pure (Proved `(Grizzle.Edsl.Regex.MatchesEmpty Refl))
    else do
      run <- runTerm a True 0 cs
      pure (case run of
        Proved t => Proved `(Grizzle.Edsl.Regex.MatchesRun ~(t))
        Unproved => Unproved)

public export
allMatchTerm : List Pattern -> List Char -> Elab Proof
allMatchTerm [] _ = pure (Proved `(Grizzle.Edsl.Regex.NoPattern))
allMatchTerm (p :: ps) cs = do
  first <- matchesTerm (positions p) cs
  rest <- allMatchTerm ps cs
  pure (case (first, rest) of
    (Proved f, Proved r) => Proved `(Grizzle.Edsl.Regex.PatternMatches ~(f) ~(r))
    _ => Unproved)

||| The term of `lit` as a member of the text type matching `ps` within `bytes`, named `q` in the refusal of a literal
||| that is not NFC, holds U+0000, has more bytes than the bound or misses a pattern.
public export
memberTerm : QualName -> List Pattern -> MaxBytes -> String -> Elab TTImp
memberTerm q ps bytes lit =
  if not (nfcLiteral lit) then fail (renderDoc (refusalDoc (LiteralNotNfc lit)))
  else if not (andB (noNul (unpack lit)) (withinBytes bytes lit)) then fail (renderDoc (refusalDoc (LiteralOutsideRefinement q lit)))
  else do
    matched <- allMatchTerm ps (unpack lit)
    case matched of
      Unproved => fail (renderDoc (refusalDoc (LiteralOutsideRefinement q lit)))
      Proved m => do
        litT <- quote lit
        pure `(Grizzle.Edsl.Regex.MkMemberText ~(litT) Refl Refl Refl ~(m))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
