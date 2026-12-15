||| grizzle's pattern grammar and its regex IR.
|||
||| A pattern is a Desc string with its flags, read as ECMAScript reads a RegExp source under the flag u (always) and s
||| where stated, making `.` every code point, cut to the regular
||| subset PostgreSQL 19's ARE can state with the same meaning: literals and escapes, classes and ranges, `\d`, `\w`
||| and their complements, `.`, groups, `|`, `^` and `$` (the whole text's start and end), and greedy `?`, `*`, `+` and
||| `{m}`, `{m,}`, `{m,n}` of any whole-number counts in order. Everything else ECMAScript reads is refused here,
||| naming the construct and its code-point offset (Grizzle.Refusal's PatternFault): lookaround, `\p{..}`, `\s`,
||| `\b`, backreferences, named groups, inline modifiers, lazy quantifiers, NUL and lone surrogates. A malformed
||| source (one ECMAScript itself refuses under `u`) is refused the same way.
|||
||| The IR denotes a language of match ranges: a text is a member when some range of it matches, as ECMAScript's
||| `RegExp.prototype.test` and PostgreSQL's `~` both ask. Captures are no outputs, so groups leave no node. `.` is the
||| explicit class ECMAScript gives it under `u` (every code point but U+000A, U+000D, U+2028 and U+2029; every code
||| point under `s`), `\d` and
||| `\w` their ASCII classes, so nothing depends on a locale or a newline mode. PostgreSQL's ARE of a pattern is
||| printed from this IR (Grizzle.Regex.Are), never forwarded from the source.
|||
||| The smart constructors keep the IR normalized by language-preserving rewrites alone, and make every node that
||| matches no text `Never`: so `Never` is exactly the empty language. That rests on the path profiles below: a path
||| of the pattern consumes a code point or not, passes `^` or not, passes `$` or not, and under flag `u` `^` holds only
||| at the text's start and `$` only at its end, so a path is viable exactly when no code point precedes a `^` it passes
||| and none follows a `$`. The same per-profile summary gives the exact least and greatest UTF-8 bytes of the
||| language's members (textBytes), from which PatternWithin is decided.
|||
||| Every definition is `public export` (an accepted exception to the style rule of public export on matched data
||| alone): Grizzle.Edsl.Regex runs parseRegex and the automata inside its elaborator and in `Refl` proofs, where only
||| public definitions reduce. PatternWithin's constructor stays private.
module Grizzle.Regex.Ir

import Data.List
import Data.String
import Grizzle.Base.Prelude
import Grizzle.PgAxiom
import Grizzle.Refusal
import Grizzle.Desc.Ast

%default total

--------------------------------------------------------------------------------
-- Code points and sets of them
--------------------------------------------------------------------------------

||| A Unicode code point.
public export
CodePoint : Type
CodePoint = Bits32

||| A closed interval of code points, lo <= hi.
public export
record Interval where
  constructor MkInterval
  lo : CodePoint
  hi : CodePoint

public export
Eq Interval where
  MkInterval a b == MkInterval c d = andB (a == c) (b == d)

||| A set of code points an admitted text may hold: ascending, disjoint, non-adjacent intervals within textUniverse.
||| The constructor is public (the Idris API quotes automata holding sets); every exported operation keeps the form.
public export
data CharSet : Type where
  MkCharSet : List Interval -> CharSet

public export
Eq CharSet where
  MkCharSet xs == MkCharSet ys = xs == ys

public export
intervalsOf : CharSet -> List Interval
intervalsOf (MkCharSet xs) = xs

||| The greatest code point.
public export
maxCodePoint : CodePoint
maxCodePoint = 0x10FFFF

||| Every code point an admitted text may hold: no NUL (PostgreSQL's text holds none) and no surrogate.
public export
textUniverse : CharSet
textUniverse = MkCharSet [MkInterval 0x1 0xD7FF, MkInterval 0xE000 0x10FFFF]

public export
csEmpty : CharSet
csEmpty = MkCharSet []

public export
csIsEmpty : CharSet -> Bool
csIsEmpty (MkCharSet []) = True
csIsEmpty (MkCharSet (_ :: _)) = False

public export
mergeIntervals : List Interval -> List Interval -> List Interval
mergeIntervals [] ys = ys
mergeIntervals xs [] = xs
mergeIntervals xxs@(x :: xs) yys@(y :: ys) =
  if x.lo <= y.lo then x :: mergeIntervals xs yys else y :: mergeIntervals xxs ys

-- Joins sorted intervals that overlap or touch; `cur` is the interval being widened.
public export
coalesce : Interval -> List Interval -> List Interval
coalesce cur [] = [cur]
coalesce cur (x :: xs) =
  if orB (cur.hi == 0xFFFFFFFF) (x.lo <= cur.hi + 1)
     then coalesce (MkInterval cur.lo (max cur.hi x.hi)) xs
     else cur :: coalesce x xs

public export
csUnion : CharSet -> CharSet -> CharSet
csUnion (MkCharSet xs) (MkCharSet ys) =
  case mergeIntervals xs ys of
    [] => MkCharSet []
    (z :: zs) => MkCharSet (coalesce z zs)

public export
intersectIntervals : List Interval -> List Interval -> List Interval
intersectIntervals [] _ = []
intersectIntervals _ [] = []
intersectIntervals xxs@(x :: xs) yys@(y :: ys) =
  let l = max x.lo y.lo
      h = min x.hi y.hi
      rest = if x.hi < y.hi then intersectIntervals xs yys else intersectIntervals xxs ys
  in if l <= h then MkInterval l h :: rest else rest

public export
csIntersect : CharSet -> CharSet -> CharSet
csIntersect (MkCharSet xs) (MkCharSet ys) = MkCharSet (intersectIntervals xs ys)

-- The intervals of [from, maxCodePoint] that no interval of the sorted list covers.
public export
gapsFrom : CodePoint -> List Interval -> List Interval
gapsFrom from [] = if from <= maxCodePoint then [MkInterval from maxCodePoint] else []
gapsFrom from (x :: xs) =
  if from > maxCodePoint then []
  else if x.lo > x.hi then gapsFrom from xs
  else if x.lo > maxCodePoint then [MkInterval from maxCodePoint]
  else
    let next = if x.hi >= maxCodePoint then maxCodePoint + 1 else max from (x.hi + 1)
        rest = gapsFrom next xs
    in if from < x.lo then MkInterval from (x.lo - 1) :: rest else rest

||| The code points of the text universe outside the set.
public export
csComplement : CharSet -> CharSet
csComplement (MkCharSet xs) = csIntersect textUniverse (MkCharSet (gapsFrom 0 xs))

||| The code points lo to hi that an admitted text may hold.
public export
csRange : CodePoint -> CodePoint -> CharSet
csRange l h = if l <= h then csIntersect textUniverse (MkCharSet [MkInterval l h]) else csEmpty

public export
csSingle : CodePoint -> CharSet
csSingle c = csRange c c

public export
csMember : CodePoint -> CharSet -> Bool
csMember c (MkCharSet xs) = go xs
  where
    go : List Interval -> Bool
    go [] = False
    go (x :: rest) = if c < x.lo then False else if c <= x.hi then True else go rest

||| Whether every code point of the first set is in the second.
public export
csWithin : CharSet -> CharSet -> Bool
csWithin a b = csIntersect a b == a

||| The UTF-8 bytes of a code point.
public export
utf8Width : CodePoint -> Nat
utf8Width c = if c < 0x80 then 1 else if c < 0x800 then 2 else if c < 0x10000 then 3 else 4

public export
lastInterval : Interval -> List Interval -> Interval
lastInterval x [] = x
lastInterval _ (y :: ys) = lastInterval y ys

||| The least and greatest UTF-8 bytes of a member of a non-empty set (0 and 0 for the empty set).
public export
csWidths : CharSet -> (Nat, Nat)
csWidths (MkCharSet []) = (0, 0)
csWidths (MkCharSet (x :: xs)) = (utf8Width x.lo, utf8Width (lastInterval x xs).hi)

||| ECMAScript's `\d`: the ASCII digits.
public export
digitSet : CharSet
digitSet = MkCharSet [MkInterval 0x30 0x39]

||| ECMAScript's `\w` without the flag `i`: ASCII letters, digits and `_`.
public export
wordSet : CharSet
wordSet = MkCharSet [MkInterval 0x30 0x39, MkInterval 0x41 0x5A, MkInterval 0x5F 0x5F, MkInterval 0x61 0x7A]

||| ECMAScript's `.` under `u` without `s`: every code point but the line terminators U+000A, U+000D, U+2028, U+2029.
public export
dotSet : CharSet
dotSet = csComplement (MkCharSet [MkInterval 0x0A 0x0A, MkInterval 0x0D 0x0D, MkInterval 0x2028 0x2029])

--------------------------------------------------------------------------------
-- The IR
--------------------------------------------------------------------------------

||| A repetition's count. Read from its numeral exactly up to 2^53 and held at 2^53 past it: no text has 2^53 code
||| points (PostgreSQL holds at most 1 GB), and a body that matches the empty string repeats as at most as many
||| consuming iterations as the text has code points, so the language is the same. A machine word, so the automata
||| advance in constant time per count in compiled code and in Idris's normaliser alike (a Nat literal unfolds there).
public export
Count : Type
Count = Bits64

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The count a numeral reads as: its value, held at 2^53.
public export
countOf : Integer -> Count
countOf i = if i > 9007199254740992 then 9007199254740992 else fromInteger i
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The count a numeral reads as: its value (a natural number, so no count is negative), held at 2^53.
public export
countOf : Nat -> Count
countOf i = if i > 9007199254740992 then 9007199254740992 else fromInteger (natToInteger i)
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

||| The greatest count of a repetition: a whole number, or none.
public export
data RepeatMax : Type where
  UpTo : Count -> RepeatMax
  NoLimit : RepeatMax

public export
Eq RepeatMax where
  UpTo a == UpTo b = a == b
  NoLimit == NoLimit = True
  _ == _ = False

||| A pattern's language. Built only through the smart constructors of this module (seqOf, altOf, repeatOf and the
||| parser), which keep it normalized: `Never` is exactly the empty language and stands only as the whole pattern;
||| a `Seq` holds at least two items, none a `Seq`, `Eps` or `Never`; an `Alt` at least two arms, none an `Alt` or
||| `Never`, at most one `Chars`, in canonical order; `Chars` a non-empty set; a `Repeat` neither {1,1}, {0,0}, {0,1}
||| nor a body of `Eps`.
public export
data Regex : Type where
  ||| The empty language.
  Never : Regex
  ||| The empty string.
  Eps : Regex
  ||| One code point of the set.
  Chars : CharSet -> Regex
  ||| `^`: the text's start.
  Bol : Regex
  ||| `$`: the text's end.
  Eol : Regex
  Seq : List Regex -> Regex
  Alt : List Regex -> Regex
  ||| The body repeated min to max times, greedy.
  Repeat : Regex -> Count -> RepeatMax -> Regex

mutual
  public export
  regexEq : Regex -> Regex -> Bool
  regexEq Never Never = True
  regexEq Eps Eps = True
  regexEq (Chars a) (Chars b) = a == b
  regexEq Bol Bol = True
  regexEq Eol Eol = True
  regexEq (Seq xs) (Seq ys) = regexListEq xs ys
  regexEq (Alt xs) (Alt ys) = regexListEq xs ys
  regexEq (Repeat a m x) (Repeat b n y) = andB (regexEq a b) (andB (m == n) (x == y))
  regexEq _ _ = False

  public export
  regexListEq : List Regex -> List Regex -> Bool
  regexListEq [] [] = True
  regexListEq (x :: xs) (y :: ys) = andB (regexEq x y) (regexListEq xs ys)
  regexListEq _ _ = False

||| Structural equality: equal IR is equal language (the converse needs the automaton, Grizzle.Regex.Automata).
public export
Eq Regex where
  (==) = regexEq

public export
maxCompare : RepeatMax -> RepeatMax -> Ordering
maxCompare (UpTo i) (UpTo j) = compare i j
maxCompare (UpTo _) NoLimit = LT
maxCompare NoLimit (UpTo _) = GT
maxCompare NoLimit NoLimit = EQ

public export
intervalsCompare : List Interval -> List Interval -> Ordering
intervalsCompare [] [] = EQ
intervalsCompare [] (_ :: _) = LT
intervalsCompare (_ :: _) [] = GT
intervalsCompare (x :: xs) (y :: ys) = case compare x.lo y.lo of
  EQ => case compare x.hi y.hi of
    EQ => intervalsCompare xs ys
    o => o
  o => o

-- A total order on the IR, used to keep an alternation's arms canonical and by the automata's state sets.
mutual
  public export
  regexCompare : Regex -> Regex -> Ordering
  regexCompare a b = case compare (rank a) (rank b) of
    EQ => same a b
    o => o
    where
      rank : Regex -> Nat
      rank Never = 0
      rank Eps = 1
      rank (Chars _) = 2
      rank Bol = 3
      rank Eol = 4
      rank (Seq _) = 5
      rank (Alt _) = 6
      rank (Repeat _ _ _) = 7

      same : Regex -> Regex -> Ordering
      same (Chars x) (Chars y) = intervalsCompare (intervalsOf x) (intervalsOf y)
      same (Seq xs) (Seq ys) = regexListCompare xs ys
      same (Alt xs) (Alt ys) = regexListCompare xs ys
      same (Repeat x m p) (Repeat y n q) = case regexCompare x y of
        EQ => case compare m n of
          EQ => maxCompare p q
          o => o
        o => o
      same _ _ = EQ

  public export
  regexListCompare : List Regex -> List Regex -> Ordering
  regexListCompare [] [] = EQ
  regexListCompare [] (_ :: _) = LT
  regexListCompare (_ :: _) [] = GT
  regexListCompare (x :: xs) (y :: ys) = case regexCompare x y of
    EQ => regexListCompare xs ys
    o => o

--------------------------------------------------------------------------------
-- Path profiles and the language's byte bounds
--------------------------------------------------------------------------------

||| What a path of a pattern passes: whether it consumes a code point, passes `^`, passes `$`.
public export
record Profile where
  constructor MkProfile
  consumes : Bool
  passesBol : Bool
  passesEol : Bool

public export
profileEq : Profile -> Profile -> Bool
profileEq (MkProfile a b c) (MkProfile x y z) = andB (a == x) (andB (b == y) (c == z))

||| The greatest UTF-8 bytes of a text: a whole number, or none.
public export
data MaxBytes : Type where
  AtMostBytes : Nat -> MaxBytes
  NoMaxBytes : MaxBytes

public export
Eq MaxBytes where
  AtMostBytes a == AtMostBytes b = a == b
  NoMaxBytes == NoMaxBytes = True
  _ == _ = False

public export
addMax : MaxBytes -> MaxBytes -> MaxBytes
addMax (AtMostBytes a) (AtMostBytes b) = AtMostBytes (a + b)
addMax _ _ = NoMaxBytes

public export
widerMax : MaxBytes -> MaxBytes -> MaxBytes
widerMax (AtMostBytes a) (AtMostBytes b) = AtMostBytes (max a b)
widerMax _ _ = NoMaxBytes

||| The paths of one profile: the least and greatest UTF-8 bytes they consume.
public export
record PathClass where
  constructor MkPathClass
  profile : Profile
  minBytes : Nat
  maxBytes : MaxBytes

||| A pattern's paths by profile, each profile at most once. No class: the empty language.
public export
Summary : Type
Summary = List PathClass

-- Whether a path of profile q can follow one of profile p within one match: no code point before a `^`, none after
-- a `$`.
public export
canFollow : Profile -> Profile -> Bool
canFollow p q = not (orB (andB p.consumes q.passesBol) (andB p.passesEol q.consumes))

public export
joinProfile : Profile -> Profile -> Profile
joinProfile p q =
  MkProfile (orB p.consumes q.consumes) (orB p.passesBol q.passesBol) (orB p.passesEol q.passesEol)

-- Adds a class, merging it with the class of its profile.
public export
insertClass : PathClass -> Summary -> Summary
insertClass c [] = [c]
insertClass c (d :: ds) =
  if profileEq c.profile d.profile
     then MkPathClass d.profile (min c.minBytes d.minBytes) (widerMax c.maxBytes d.maxBytes) :: ds
     else d :: insertClass c ds

||| The paths of either.
public export
altSummary : Summary -> Summary -> Summary
altSummary [] b = b
altSummary (c :: cs) b = altSummary cs (insertClass c b)

-- The paths of one class followed by each class of b.
public export
followClass : PathClass -> Summary -> Summary -> Summary
followClass _ [] acc = acc
followClass c (d :: ds) acc =
  followClass c ds
    (if canFollow c.profile d.profile
        then insertClass (MkPathClass (joinProfile c.profile d.profile) (c.minBytes + d.minBytes)
                                      (addMax c.maxBytes d.maxBytes)) acc
        else acc)

||| The paths of a followed by b.
public export
catSummary : Summary -> Summary -> Summary
catSummary a b = go a []
  where
    go : Summary -> Summary -> Summary
    go [] acc = acc
    go (c :: cs) acc = go cs (followClass c b acc)

public export
epsSummary : Summary
epsSummary = [MkPathClass (MkProfile False False False) 0 (AtMostBytes 0)]

public export
charsSummary : CharSet -> Summary
charsSummary s =
  if csIsEmpty s then []
  else let (lo, hi) = csWidths s in [MkPathClass (MkProfile True False False) lo (AtMostBytes hi)]

public export
bolSummary : Summary
bolSummary = [MkPathClass (MkProfile False True False) 0 (AtMostBytes 0)]

public export
eolSummary : Summary
eolSummary = [MkPathClass (MkProfile False False True) 0 (AtMostBytes 0)]

-- The binary digits of a count, least significant first: at most 64, so 64 is the fuel.
public export
bitsOf : Nat -> Count -> List Bool
bitsOf Z _ = []
bitsOf (S f) k = if k == 0 then [] else (k `mod` 2 == 1) :: bitsOf f (k `div` 2)

-- s^k by its binary digits: square-and-multiply, O(log k) concatenations however large the count.
public export
powerSummary : Summary -> Count -> Summary
powerSummary s k = go (bitsOf 64 k) s epsSummary
  where
    go : List Bool -> Summary -> Summary -> Summary
    go [] _ acc = acc
    go (b :: bs) sq acc = go bs (catSummary sq sq) (if b then catSummary acc sq else acc)

-- The class of a profile in a summary.
public export
classOf : Profile -> Summary -> Lookup PathClass
classOf p = findFirst (\c => profileEq c.profile p)

-- s*, by the profile automaton: a state is the profile of the copies so far, a copy of class d leads from p to
-- p joined with d's profile when d can follow p. Joining only adds bits, so every path of the automaton is a chain of
-- at most three bit-adding moves and self-loops; a self-loop that consumes (a class that consumes and passes neither
-- anchor, from a state that consumes and has not passed `$`) can be taken without bound, so it makes its state's
-- greatest bytes NoMaxBytes, which every later move carries. Eight relaxations reach the fixpoint: three moves, the
-- marks between them, and their propagation.
public export
starSummary : Summary -> Summary
starSummary s = go 8 epsSummary
  where
    unbound : Profile -> Summary -> Summary
    unbound q [] = []
    unbound q (c :: cs) =
      if profileEq c.profile q then MkPathClass c.profile c.minBytes NoMaxBytes :: cs else c :: unbound q cs

    extend : PathClass -> Summary -> PathClass -> Summary
    extend p acc d =
      if not (canFollow p.profile d.profile) then acc
      else let q = joinProfile p.profile d.profile in
           if profileEq q p.profile
              then (if d.profile.consumes then unbound q acc else acc)
              else insertClass (MkPathClass q (p.minBytes + d.minBytes) (addMax p.maxBytes d.maxBytes)) acc

    relax : Summary -> Summary -> Summary
    relax acc [] = acc
    relax acc (p :: ps) = relax (foldl (extend p) acc s) ps

    go : Nat -> Summary -> Summary
    go Z t = t
    go (S k) t = go k (relax t t)

public export
repeatSummary : Summary -> Count -> RepeatMax -> Summary
repeatSummary s m (UpTo n) =
  if n < m then [] else catSummary (powerSummary s m) (powerSummary (altSummary epsSummary s) (n - m))
repeatSummary s m NoLimit = catSummary (powerSummary s m) (starSummary s)

mutual
  ||| A pattern's paths by profile, exactly.
  public export
  summarize : Regex -> Summary
  summarize Never = []
  summarize Eps = epsSummary
  summarize (Chars s) = charsSummary s
  summarize Bol = bolSummary
  summarize Eol = eolSummary
  summarize (Seq xs) = summarizeSeq xs
  summarize (Alt xs) = summarizeAlt xs
  summarize (Repeat b m x) = repeatSummary (summarize b) m x

  public export
  summarizeSeq : List Regex -> Summary
  summarizeSeq [] = epsSummary
  summarizeSeq (x :: xs) = catSummary (summarize x) (summarizeSeq xs)

  public export
  summarizeAlt : List Regex -> Summary
  summarizeAlt [] = []
  summarizeAlt (x :: xs) = altSummary (summarize x) (summarizeAlt xs)

||| The UTF-8 bytes of the texts a pattern's language holds.
public export
data TextBytes : Type where
  ||| The empty language: no text.
  NoText : TextBytes
  ||| The least and greatest bytes of a member.
  TextBytesOf : Nat -> MaxBytes -> TextBytes

||| The exact least and greatest UTF-8 bytes of a member of the language (a text holding a match anywhere). A path
||| passing both `^` and `$` is the whole text; any other is padded by any text before or after it, so the language
||| has a greatest member exactly when every path passes both anchors.
public export
textBytes : Regex -> TextBytes
textBytes r = case summarize r of
  [] => NoText
  (c :: cs) => TextBytesOf (leastOf (c :: cs)) (greatestOf (c :: cs))
  where
    bytesOfClass : PathClass -> MaxBytes
    bytesOfClass c = if andB c.profile.passesBol c.profile.passesEol then c.maxBytes else NoMaxBytes

    leastOf : Summary -> Nat
    leastOf [] = 0
    leastOf (c :: cs) = foldl (\acc, d => min acc d.minBytes) c.minBytes cs

    greatestOf : Summary -> MaxBytes
    greatestOf [] = AtMostBytes 0
    greatestOf (c :: cs) = foldl (\acc, d => widerMax acc (bytesOfClass d)) (bytesOfClass c) cs

||| The greatest UTF-8 bytes of a member of the language; AtMostBytes 0 for the empty language, which holds no text.
public export
maxUtf8Bytes : Regex -> MaxBytes
maxUtf8Bytes r = case textBytes r of
  NoText => AtMostBytes 0
  TextBytesOf _ m => m

||| Proof that every text of the pattern's language is at most n UTF-8 bytes. Decided only by decideWithin.
export
data PatternWithin : Nat -> Regex -> Type where
  MkPatternWithin : PatternWithin n r

public export
data WithinDecision : Nat -> Regex -> Type where
  IsWithin : (0 _ : PatternWithin n r) -> WithinDecision n r
  ||| Some member is longer: the language's greatest bytes, past n or none.
  NotWithin : MaxBytes -> WithinDecision n r

public export
decideWithin : (n : Nat) -> (r : Regex) -> WithinDecision n r
decideWithin n r = case maxUtf8Bytes r of
  AtMostBytes m => if m <= n then IsWithin MkPatternWithin else NotWithin (AtMostBytes m)
  NoMaxBytes => NotWithin NoMaxBytes

||| Whether the pattern matches no text.
public export
isNever : Regex -> Bool
isNever Never = True
isNever _ = False

--------------------------------------------------------------------------------
-- Smart constructors, over nodes that carry their summaries, so a parse summarizes each node once
--------------------------------------------------------------------------------

-- A profile as one of eight numbers, for sets of profiles.
public export
profileCode : Profile -> Nat
profileCode p = (if p.consumes then 1 else 0) + (if p.passesBol then 2 else 0) + (if p.passesEol then 4 else 0)

public export
insertProfile : Profile -> List Profile -> List Profile
insertProfile p [] = [p]
insertProfile p (q :: qs) = case compare (profileCode p) (profileCode q) of
  LT => p :: q :: qs
  EQ => q :: qs
  GT => q :: insertProfile p qs

||| The profiles of either (ascending by code, each once).
public export
unionProfiles : List Profile -> List Profile -> List Profile
unionProfiles [] b = b
unionProfiles (p :: ps) b = unionProfiles ps (insertProfile p b)

||| The profiles of a path of a followed by one of b.
public export
followProfiles : List Profile -> List Profile -> List Profile
followProfiles a b = go a []
  where
    go : List Profile -> List Profile -> List Profile
    go [] acc = acc
    go (p :: ps) acc = go ps (foldl (\acc2, q => if canFollow p q then insertProfile (joinProfile p q) acc2 else acc2) acc b)

public export
sameProfiles : List Profile -> List Profile -> Bool
sameProfiles a b = map profileCode a == map profileCode b

public export
epsProfiles : List Profile
epsProfiles = [MkProfile False False False]

||| The profiles of min to max copies of a body. The profiles of k + 1 copies are a function of those of k, so once two
||| counts in a row have the same set every later count has it too; the eight profiles stabilise within eight copies,
||| so this reads no count beyond comparing it, and costs the same for {1,64} as for {1,4}.
public export
repeatProfiles : List Profile -> Count -> RepeatMax -> List Profile
repeatProfiles body m x = go 16 0 epsProfiles []
  where
    reached : Count -> RepeatMax -> Bool
    reached k (UpTo n) = k == n
    reached _ NoLimit = False

    go : Nat -> Count -> List Profile -> List Profile -> List Profile
    go Z _ copies out = unionProfiles out copies
    go (S f) k copies out =
      let out' = if k >= m then unionProfiles out copies else out in
      if reached k x then out'
      else let next = followProfiles copies body in
           if sameProfiles next copies then unionProfiles out' copies
           else go f (k + 1) next out'

mutual
  ||| The profiles of a regex's viable paths, without its byte bounds.
  public export
  regexProfiles : Regex -> List Profile
  regexProfiles Never = []
  regexProfiles Eps = epsProfiles
  regexProfiles (Chars s) = if csIsEmpty s then [] else [MkProfile True False False]
  regexProfiles Bol = [MkProfile False True False]
  regexProfiles Eol = [MkProfile False False True]
  regexProfiles (Seq xs) = seqProfiles xs
  regexProfiles (Alt xs) = altProfiles xs
  regexProfiles (Repeat b m x) = repeatProfiles (regexProfiles b) m x

  seqProfiles : List Regex -> List Profile
  seqProfiles [] = epsProfiles
  seqProfiles (x :: xs) = followProfiles (regexProfiles x) (seqProfiles xs)

  altProfiles : List Regex -> List Profile
  altProfiles [] = []
  altProfiles (x :: xs) = unionProfiles (regexProfiles x) (altProfiles xs)

||| The profiles of a summary's classes.
public export
profilesOf : Summary -> List Profile
profilesOf cs = foldl (\acc, c => insertProfile c.profile acc) [] cs

||| A node of the IR with its paths by profile.
public export
record Node where
  constructor MkNode
  regex : Regex
  ||| The profiles of its viable paths: none for the empty language. Byte bounds are summarize's, on demand.
  paths : List Profile

||| A node of a regex, its summary computed.
public export
nodeOf : Regex -> Node
nodeOf r = MkNode r (regexProfiles r)

public export
neverNode : Node
neverNode = MkNode Never []

public export
epsNode : Node
epsNode = MkNode Eps epsProfiles

public export
anyNever : List Node -> Bool
anyNever [] = False
anyNever (n :: ns) = orB (isNever n.regex) (anyNever ns)

-- Adds an item to a reversed sequence: `^^` is `^` and `$$` is `$`, each the same position tested again.
public export
pushItem : List Regex -> Regex -> List Regex
pushItem (Bol :: as) Bol = Bol :: as
pushItem (Eol :: as) Eol = Eol :: as
pushItem as x = x :: as

public export
pushAll : List Regex -> List Regex -> List Regex
pushAll acc [] = acc
pushAll acc (y :: ys) = pushAll (pushItem acc y) ys

-- The items of a sequence, flattened (reversed): Eps dropped, nested sequences spliced.
public export
flattenSeq : List Regex -> List Node -> List Regex
flattenSeq acc [] = acc
flattenSeq acc (n :: ns) = case n.regex of
  Eps => flattenSeq acc ns
  Seq ys => flattenSeq (pushAll acc ys) ns
  x => flattenSeq (pushItem acc x) ns

public export
catAll : List Node -> List Profile
catAll [] = epsProfiles
catAll (n :: ns) = followProfiles n.paths (catAll ns)

||| The sequence of the nodes: the empty language when one is, or when no path can pass its anchors in order.
public export
seqNode : List Node -> Node
seqNode ns =
  if anyNever ns then neverNode
  else let paths = catAll ns in
       if null paths then neverNode
       else case reverse (flattenSeq [] ns) of
              [] => epsNode
              [x] => MkNode x paths
              ys => MkNode (Seq ys) paths

-- The arms of an alternation, flattened: Never dropped, nested alternations spliced, sets joined into one.
public export
flattenAlt : CharSet -> List Regex -> List Regex -> (CharSet, List Regex)
flattenAlt cs acc [] = (cs, acc)
flattenAlt cs acc (Never :: xs) = flattenAlt cs acc xs
flattenAlt cs acc (Chars s :: xs) = flattenAlt (csUnion cs s) acc xs
flattenAlt cs acc (Alt ys :: xs) = let (cs', acc') = flattenAlt cs acc ys in flattenAlt cs' acc' xs
flattenAlt cs acc (x :: xs) = flattenAlt cs (x :: acc) xs

public export
insertSorted : Regex -> List Regex -> List Regex
insertSorted x [] = [x]
insertSorted x (y :: ys) = case regexCompare x y of
  LT => x :: y :: ys
  EQ => y :: ys
  GT => y :: insertSorted x ys

public export
sortArms : List Regex -> List Regex -> List Regex
sortArms acc [] = acc
sortArms acc (x :: xs) = sortArms (insertSorted x acc) xs

public export
altAll : List Node -> List Profile
altAll [] = []
altAll (n :: ns) = unionProfiles n.paths (altAll ns)

||| The alternation of the nodes, in canonical order, each arm once.
public export
altNode : List Node -> Node
altNode ns =
  let (cs, others) = flattenAlt csEmpty [] (map (.regex) ns)
      arms = sortArms [] (if csIsEmpty cs then others else Chars cs :: others)
  in case arms of
       [] => neverNode
       [x] => MkNode x (altAll ns)
       ys => MkNode (Alt ys) (altAll ns)

||| The body repeated min to max times. {0,1} is the alternation with the empty string, {1,1} the body, {0,0} and a
||| body of Eps the empty string, a body of no text the empty string when min is 0 and the empty language otherwise.
public export
repeatNode : Node -> Count -> RepeatMax -> Node
repeatNode b m x =
  if isNever b.regex then (if m == 0 then epsNode else neverNode)
  else if isEps b.regex then epsNode
  else case x of
    UpTo n =>
      if n < m then neverNode
      else if n == 0 then epsNode
      else if andB (m == 1) (n == 1) then b
      else if andB (m == 0) (n == 1) then altNode [epsNode, b]
      else repeated
    NoLimit => repeated
  where
    isEps : Regex -> Bool
    isEps Eps = True
    isEps _ = False

    repeated : Node
    repeated = let paths = repeatProfiles b.paths m x in
               if null paths then neverNode else MkNode (Repeat b.regex m x) paths

public export
seqOf : List Regex -> Regex
seqOf xs = (seqNode (map nodeOf xs)).regex

public export
altOf : List Regex -> Regex
altOf xs = (altNode (map nodeOf xs)).regex

public export
repeatOf : Regex -> Count -> RepeatMax -> Regex
repeatOf b m x = (repeatNode (nodeOf b) m x).regex

--------------------------------------------------------------------------------
-- The grammar. Lexing is one pass over the code points whose every token consumes its first code point, so the
-- pass is total by the length of what is left; parsing is one pass over the tokens with a stack of opened groups.
--------------------------------------------------------------------------------

-- Code-point length, structural, so the lexer's measure reduces.
public export
len : List Char -> Nat
len = listLen

public export
cpOf : Char -> CodePoint
cpOf c = cast (ord c)

public export
isDigitChar : Char -> Bool
isDigitChar c = andB (c >= '0') (c <= '9')

public export
hexVal : Char -> Lookup CodePoint
hexVal c =
  if isDigitChar c then Found (cast (ord c - ord '0'))
  else if andB (c >= 'a') (c <= 'f') then Found (cast (ord c - ord 'a' + 10))
  else if andB (c >= 'A') (c <= 'F') then Found (cast (ord c - ord 'A' + 10))
  else Missing

public export
hex4 : Char -> Char -> Char -> Char -> Lookup CodePoint
hex4 a b c d = case (hexVal a, hexVal b, hexVal c, hexVal d) of
  (Found w, Found x, Found y, Found z) => Found (((w * 16 + x) * 16 + y) * 16 + z)
  _ => Missing

public export
isAsciiLetter : Char -> Bool
isAsciiLetter c = orB (andB (c >= 'a') (c <= 'z')) (andB (c >= 'A') (c <= 'Z'))

-- ECMAScript's SyntaxCharacter and `/`: the identity escapes the flag `u` admits outside a class.
public export
isSyntaxChar : Char -> Bool
isSyntaxChar c = elem c (unpack "^$\\.*+?()[]{}|/")

public export
isSurrogate : CodePoint -> Bool
isSurrogate c = andB (c >= 0xD800) (c <= 0xDFFF)

-- A token: a set of code points (an atom), an anchor, a group's opened or close, `|`, or a quantifier, each with the
-- code-point offset where it starts.
public export
data Token : Type where
  TSet : Nat -> CharSet -> Token
  TBol : Nat -> Token
  TEol : Nat -> Token
  TOpen : Nat -> Token
  TClose : Nat -> Token
  TBar : Nat -> Token
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ||| A quantifier: its offset, its text, its counts, and whether a lazy `?` follows it.
  TQuant : Nat -> String -> Count -> RepeatMax -> Bool -> Token
=======
  ||| A quantifier: its offset, its length as written (the lazy `?` apart), its counts, and whether a lazy `?` follows
  ||| it.
  TQuant : Nat -> Nat -> Count -> RepeatMax -> Bool -> Token
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  ||| A quantifier: its offset, its length as written (the lazy `?` apart), its counts, and whether a lazy `?` follows
  ||| it.
  TQuant : Nat -> Nat -> Count -> RepeatMax -> Bool -> Token
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| A quantifier: its offset, its length as written (the lazy `?` apart), its counts, and whether a lazy `?` follows
  ||| it.
  TQuant : Nat -> Nat -> Count -> RepeatMax -> Bool -> Token
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| A quantifier: its offset, its length as written (the lazy `?` apart), its counts, and whether a lazy `?` follows
  ||| it.
  TQuant : Nat -> Nat -> Count -> RepeatMax -> Bool -> Token
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- What a piece of the lexer read from `cs`: a value and the code points after it, no more than cs holds.
public export
data Read : List Char -> Type -> Type where
  ReadOk : a -> (rest : List Char) -> (0 _ : (len rest <= len cs) = True) -> Read cs a
  ReadFault : PatternFault -> Read cs a

public export
0 leSelf : (ys : List Char) -> (len ys <= len ys) = True
leSelf ys = natLeRefl (len ys)

-- What follows a fixed prefix is no longer than the prefix and it.
public export
0 leDrop : (pre : List Char) -> (r : List Char) -> (len r <= len (pre ++ r)) = True
leDrop [] r = leSelf r
leDrop (_ :: xs) r = natLeSuccR (leDrop xs r)

-- A read of a suffix of cs is a read of cs.
public export
liftRead : (0 _ : (len ys <= len cs) = True) -> Read ys a -> Read cs a
liftRead p (ReadOk x r q) = ReadOk x r (natLeTrans q p)
liftRead _ (ReadFault e) = ReadFault e

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
fault : Nat -> String -> PatternReason -> Read cs a
fault at construct reason = ReadFault (MkPatternFault at construct reason)
=======
fault : Nat -> Nat -> PatternReason -> Read cs a
fault at span reason = ReadFault (MkPatternFault at span reason)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
fault : Nat -> Nat -> PatternReason -> Read cs a
fault at span reason = ReadFault (MkPatternFault at span reason)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
fault : Nat -> Nat -> PatternReason -> Read cs a
fault at span reason = ReadFault (MkPatternFault at span reason)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
fault : Nat -> Nat -> PatternReason -> Read cs a
fault at span reason = ReadFault (MkPatternFault at span reason)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The offset of the first code point of `rest` within a source of srcLen code points.
public export
offsetOf : Nat -> List Char -> Nat
offsetOf srcLen rest = minus srcLen (len rest)

-- Decimal digits at the head of cs: their value, their count and what follows them.
public export
record Digits (cs : List Char) where
  constructor MkDigits
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  value : Integer
=======
  value : Nat
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  value : Nat
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  value : Nat
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  value : Nat
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  count : Nat
  rest : List Char
  0 within : (len rest <= len cs) = True

public export
readDigits : (cs : List Char) -> Digits cs
readDigits cs = go 0 0 cs (leSelf cs)
  where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    go : Integer -> Nat -> (ys : List Char) -> (0 _ : (len ys <= len cs) = True) -> Digits cs
=======
    go : Nat -> Nat -> (ys : List Char) -> (0 _ : (len ys <= len cs) = True) -> Digits cs
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    go : Nat -> Nat -> (ys : List Char) -> (0 _ : (len ys <= len cs) = True) -> Digits cs
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    go : Nat -> Nat -> (ys : List Char) -> (0 _ : (len ys <= len cs) = True) -> Digits cs
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    go : Nat -> Nat -> (ys : List Char) -> (0 _ : (len ys <= len cs) = True) -> Digits cs
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    go v n [] p = MkDigits v n [] p
    go v n (y :: ys) p =
      if isDigitChar y then go (v * 10 + cast (ord y - ord '0')) (S n) ys (natLeTrans (natLeSuccR (leSelf ys)) p)
                       else MkDigits v n (y :: ys) p

-- Hexadecimal digits at the head of cs, as a code point (held past maxCodePoint once it passes it).
public export
record HexDigits (cs : List Char) where
  constructor MkHexDigits
  value : Bits32
  count : Nat
  rest : List Char
  0 within : (len rest <= len cs) = True

public export
readHex : (cs : List Char) -> HexDigits cs
readHex cs = go 0 0 cs (leSelf cs)
  where
    go : Bits32 -> Nat -> (ys : List Char) -> (0 _ : (len ys <= len cs) = True) -> HexDigits cs
    go v n [] p = MkHexDigits v n [] p
    go v n (y :: ys) p = case hexVal y of
      Found d => go (if v > maxCodePoint then v else v * 16 + d) (S n) ys (natLeTrans (natLeSuccR (leSelf ys)) p)
      Missing => MkHexDigits v n (y :: ys) p

-- What a class atom or an escape denotes: one code point, or a class escape's set.
public export
data Atom : Type where
  AtomChar : CodePoint -> Atom
  AtomSet : CharSet -> Atom

public export
atomSet : Atom -> CharSet
atomSet (AtomChar c) = csSingle c
atomSet (AtomSet s) = s

-- A code point a pattern spells: NUL and a lone surrogate are no admitted text.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
literal : Nat -> String -> CodePoint -> (rest : List Char) -> (0 _ : (len rest <= len cs) = True) -> Read cs Atom
literal at construct c rest p =
  if c == 0 then fault at construct NulCharacter
  else if isSurrogate c then fault at construct LoneSurrogate
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
literal : Nat -> Nat -> CodePoint -> (rest : List Char) -> (0 _ : (len rest <= len cs) = True) -> Read cs Atom
literal at span c rest p =
  if c == 0 then fault at span NulCharacter
  else if isSurrogate c then fault at span LoneSurrogate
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
  else ReadOk (AtomChar c) rest p

-- `\u{H..}`'s closing brace (cs follows the digits).
public export
bracedEnd : Nat -> Bits32 -> Nat -> (cs : List Char) -> Read cs Atom
bracedEnd at v n ('}' :: r) =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  if andB (n > 0) (v <= maxCodePoint) then literal at "\\u{" v r (leDrop ['}'] r)
                                      else fault at "\\u{" InvalidUnicodeEscape
bracedEnd at _ _ _ = fault at "\\u{" InvalidUnicodeEscape
=======
  if andB (n > 0) (v <= maxCodePoint) then literal at 3 v r (leDrop ['}'] r)
                                      else fault at 3 InvalidUnicodeEscape
bracedEnd at _ _ _ = fault at 3 InvalidUnicodeEscape
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  if andB (n > 0) (v <= maxCodePoint) then literal at 3 v r (leDrop ['}'] r)
                                      else fault at 3 InvalidUnicodeEscape
bracedEnd at _ _ _ = fault at 3 InvalidUnicodeEscape
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  if andB (n > 0) (v <= maxCodePoint) then literal at 3 v r (leDrop ['}'] r)
                                      else fault at 3 InvalidUnicodeEscape
bracedEnd at _ _ _ = fault at 3 InvalidUnicodeEscape
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  if andB (n > 0) (v <= maxCodePoint) then literal at 3 v r (leDrop ['}'] r)
                                      else fault at 3 InvalidUnicodeEscape
bracedEnd at _ _ _ = fault at 3 InvalidUnicodeEscape
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The trail of a surrogate pair `\uHHHH\uHHHH` (cs follows the lead's four digits).
public export
trailSurrogate : Nat -> CodePoint -> (cs : List Char) -> Read cs Atom
trailSurrogate at lead ('\\' :: 'u' :: e :: f :: g :: h :: r) = case hex4 e f g h of
  Found t =>
    if andB (t >= 0xDC00) (t <= 0xDFFF)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
       then literal at "\\u" (0x10000 + (lead - 0xD800) * 0x400 + (t - 0xDC00)) r (leDrop ['\\', 'u', e, f, g, h] r)
       else fault at "\\u" LoneSurrogate
  Missing => fault at "\\u" LoneSurrogate
trailSurrogate at _ _ = fault at "\\u" LoneSurrogate
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
       then literal at 2 (0x10000 + (lead - 0xD800) * 0x400 + (t - 0xDC00)) r (leDrop ['\\', 'u', e, f, g, h] r)
       else fault at 2 LoneSurrogate
  Missing => fault at 2 LoneSurrogate
trailSurrogate at _ _ = fault at 2 LoneSurrogate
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

-- `\u` (cs follows the `u`): `\u{H..}`, or `\uHHHH`, a lead surrogate joined with a following trail as the flag `u`
-- reads the pair.
public export
unicodeEscape : Nat -> (cs : List Char) -> Read cs Atom
unicodeEscape at ('{' :: cs) =
  let MkHexDigits v n r p = readHex cs in
  liftRead (natLeTrans p (leDrop ['{'] cs)) (bracedEnd at v n r)
unicodeEscape at (a :: b :: c :: d :: r) = case hex4 a b c d of
  Found v =>
    if andB (v >= 0xD800) (v <= 0xDBFF) then liftRead (leDrop [a, b, c, d] r) (trailSurrogate at v r)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    else literal at "\\u" v r (leDrop [a, b, c, d] r)
  Missing => fault at "\\u" InvalidUnicodeEscape
unicodeEscape at _ = fault at "\\u" InvalidUnicodeEscape
=======
    else literal at 2 v r (leDrop [a, b, c, d] r)
  Missing => fault at 2 InvalidUnicodeEscape
unicodeEscape at _ = fault at 2 InvalidUnicodeEscape
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    else literal at 2 v r (leDrop [a, b, c, d] r)
  Missing => fault at 2 InvalidUnicodeEscape
unicodeEscape at _ = fault at 2 InvalidUnicodeEscape
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    else literal at 2 v r (leDrop [a, b, c, d] r)
  Missing => fault at 2 InvalidUnicodeEscape
unicodeEscape at _ = fault at 2 InvalidUnicodeEscape
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    else literal at 2 v r (leDrop [a, b, c, d] r)
  Missing => fault at 2 InvalidUnicodeEscape
unicodeEscape at _ = fault at 2 InvalidUnicodeEscape
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- `\cX` (cs follows the `c`).
public export
controlEscape : Nat -> (cs : List Char) -> Read cs Atom
controlEscape at (x :: r) =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  if isAsciiLetter x then ReadOk (AtomChar (cpOf x `mod` 32)) r (leDrop [x] r) else fault at "\\c" InvalidControlEscape
controlEscape at [] = fault at "\\c" InvalidControlEscape
=======
  if isAsciiLetter x then ReadOk (AtomChar (cpOf x `mod` 32)) r (leDrop [x] r) else fault at 2 InvalidControlEscape
controlEscape at [] = fault at 2 InvalidControlEscape
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  if isAsciiLetter x then ReadOk (AtomChar (cpOf x `mod` 32)) r (leDrop [x] r) else fault at 2 InvalidControlEscape
controlEscape at [] = fault at 2 InvalidControlEscape
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  if isAsciiLetter x then ReadOk (AtomChar (cpOf x `mod` 32)) r (leDrop [x] r) else fault at 2 InvalidControlEscape
controlEscape at [] = fault at 2 InvalidControlEscape
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  if isAsciiLetter x then ReadOk (AtomChar (cpOf x `mod` 32)) r (leDrop [x] r) else fault at 2 InvalidControlEscape
controlEscape at [] = fault at 2 InvalidControlEscape
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- `\xHH` (cs follows the `x`).
public export
hexEscape : Nat -> (cs : List Char) -> Read cs Atom
hexEscape at (a :: b :: r) = case (hexVal a, hexVal b) of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  (Found h, Found l) => literal at "\\x" (h * 16 + l) r (leDrop [a, b] r)
  _ => fault at "\\x" InvalidHexEscape
hexEscape at _ = fault at "\\x" InvalidHexEscape
=======
  (Found h, Found l) => literal at 2 (h * 16 + l) r (leDrop [a, b] r)
  _ => fault at 2 InvalidHexEscape
hexEscape at _ = fault at 2 InvalidHexEscape
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  (Found h, Found l) => literal at 2 (h * 16 + l) r (leDrop [a, b] r)
  _ => fault at 2 InvalidHexEscape
hexEscape at _ = fault at 2 InvalidHexEscape
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  (Found h, Found l) => literal at 2 (h * 16 + l) r (leDrop [a, b] r)
  _ => fault at 2 InvalidHexEscape
hexEscape at _ = fault at 2 InvalidHexEscape
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  (Found h, Found l) => literal at 2 (h * 16 + l) r (leDrop [a, b] r)
  _ => fault at 2 InvalidHexEscape
hexEscape at _ = fault at 2 InvalidHexEscape
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- `\0` (cs follows the `0`): NUL, or malformed before a digit.
public export
nulEscape : Nat -> (cs : List Char) -> Read cs Atom
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
nulEscape at (x :: _) = if isDigitChar x then fault at "\\0" InvalidEscape else fault at "\\0" NulCharacter
nulEscape at [] = fault at "\\0" NulCharacter
=======
nulEscape at (x :: _) = if isDigitChar x then fault at 2 InvalidEscape else fault at 2 NulCharacter
nulEscape at [] = fault at 2 NulCharacter
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
nulEscape at (x :: _) = if isDigitChar x then fault at 2 InvalidEscape else fault at 2 NulCharacter
nulEscape at [] = fault at 2 NulCharacter
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
nulEscape at (x :: _) = if isDigitChar x then fault at 2 InvalidEscape else fault at 2 NulCharacter
nulEscape at [] = fault at 2 NulCharacter
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
nulEscape at (x :: _) = if isDigitChar x then fault at 2 InvalidEscape else fault at 2 NulCharacter
nulEscape at [] = fault at 2 NulCharacter
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The escapes a class and the outside read alike (cs follows the escape's letter e), or Missing.
public export
characterEscape : Nat -> Char -> (cs : List Char) -> Lookup (Read cs Atom)
characterEscape at e cs = case e of
  'd' => Found (ReadOk (AtomSet digitSet) cs (leSelf cs))
  'D' => Found (ReadOk (AtomSet (csComplement digitSet)) cs (leSelf cs))
  'w' => Found (ReadOk (AtomSet wordSet) cs (leSelf cs))
  'W' => Found (ReadOk (AtomSet (csComplement wordSet)) cs (leSelf cs))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  's' => Found (fault at "\\s" WhitespaceClass)
  'S' => Found (fault at "\\S" WhitespaceClass)
  'p' => Found (fault at "\\p" PropertyEscape)
  'P' => Found (fault at "\\P" PropertyEscape)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  's' => Found (fault at 2 WhitespaceClass)
  'S' => Found (fault at 2 WhitespaceClass)
  'p' => Found (fault at 2 PropertyEscape)
  'P' => Found (fault at 2 PropertyEscape)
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
  't' => Found (ReadOk (AtomChar 0x09) cs (leSelf cs))
  'n' => Found (ReadOk (AtomChar 0x0A) cs (leSelf cs))
  'v' => Found (ReadOk (AtomChar 0x0B) cs (leSelf cs))
  'f' => Found (ReadOk (AtomChar 0x0C) cs (leSelf cs))
  'r' => Found (ReadOk (AtomChar 0x0D) cs (leSelf cs))
  'c' => Found (controlEscape at cs)
  'x' => Found (hexEscape at cs)
  'u' => Found (unicodeEscape at cs)
  '0' => Found (nulEscape at cs)
  _ => if isSyntaxChar e then Found (ReadOk (AtomChar (cpOf e)) cs (leSelf cs)) else Missing

-- An escape outside a class (cs follows the backslash).
public export
escapeOutside : Nat -> (cs : List Char) -> Read cs Atom
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
escapeOutside at [] = fault at "\\" TrailingBackslash
escapeOutside at (e :: cs) = case characterEscape at e cs of
  Found r => liftRead (leDrop [e] cs) r
  Missing =>
    if orB (e == 'b') (e == 'B') then fault at (pack ['\\', e]) WordBoundary
    else if andB (e >= '1') (e <= '9') then fault at (pack ['\\', e]) Backreference
    else if e == 'k' then (case cs of
      ('<' :: _) => fault at "\\k" NamedBackreference
      _ => fault at "\\k" InvalidEscape)
    else fault at (pack ['\\', e]) InvalidEscape
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
escapeOutside at [] = fault at 1 TrailingBackslash
escapeOutside at (e :: cs) = case characterEscape at e cs of
  Found r => liftRead (leDrop [e] cs) r
  Missing =>
    if orB (e == 'b') (e == 'B') then fault at 2 WordBoundary
    else if andB (e >= '1') (e <= '9') then fault at 2 Backreference
    else if e == 'k' then (case cs of
      ('<' :: _) => fault at 2 NamedBackreference
      _ => fault at 2 InvalidEscape)
    else fault at 2 InvalidEscape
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

-- An escape inside a class (cs follows the backslash): there `\b` is U+0008 and `\-` is `-`.
public export
escapeInClass : Nat -> (cs : List Char) -> Read cs Atom
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
escapeInClass at [] = fault at "\\" TrailingBackslash
=======
escapeInClass at [] = fault at 1 TrailingBackslash
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
escapeInClass at [] = fault at 1 TrailingBackslash
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
escapeInClass at [] = fault at 1 TrailingBackslash
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
escapeInClass at [] = fault at 1 TrailingBackslash
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
escapeInClass at (e :: cs) = case characterEscape at e cs of
  Found r => liftRead (leDrop [e] cs) r
  Missing =>
    if e == 'b' then ReadOk (AtomChar 0x08) cs (leDrop [e] cs)
    else if e == '-' then ReadOk (AtomChar 0x2D) cs (leDrop [e] cs)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    else fault at (pack ['\\', e]) InvalidEscape
=======
    else fault at 2 InvalidEscape
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    else fault at 2 InvalidEscape
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    else fault at 2 InvalidEscape
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    else fault at 2 InvalidEscape
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- One class atom starting with c (cs follows c).
public export
classAtom : Nat -> (c : Char) -> (cs : List Char) -> Read cs Atom
classAtom at '\\' cs = escapeInClass at cs
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
classAtom at c cs = literal at (pack [c]) (cpOf c) cs (leSelf cs)

-- After a class atom a (cs follows it): a range `a-b`, or the atom alone (a `-` before `]` is a literal).
public export
rangeTail : Nat -> Nat -> Char -> Atom -> (cs : List Char) -> Read cs CharSet
rangeTail srcLen at c a ('-' :: d :: r) =
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
classAtom at c cs = literal at 1 (cpOf c) cs (leSelf cs)

-- After a class atom a (cs follows it): a range `a-b`, or the atom alone (a `-` before `]` is a literal).
public export
rangeTail : Nat -> Nat -> Atom -> (cs : List Char) -> Read cs CharSet
rangeTail srcLen at a ('-' :: d :: r) =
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
  if d == ']' then ReadOk (atomSet a) ('-' :: d :: r) (leSelf ('-' :: d :: r))
  else case classAtom (offsetOf srcLen (d :: r)) d r of
    ReadFault e => ReadFault e
    ReadOk b r' p => case (a, b) of
      (AtomChar l, AtomChar h) =>
        if l <= h then ReadOk (csRange l h) r' (natLeTrans p (leDrop ['-', d] r))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
                  else fault at (pack [c, '-', d]) ClassRangeOutOfOrder
      _ => fault at (pack [c, '-', d]) ClassRangeOfSet
rangeTail _ _ _ a cs = ReadOk (atomSet a) cs (leSelf cs)
=======
                  else fault at (minus (offsetOf srcLen r') at) ClassRangeOutOfOrder
      _ => fault at (minus (offsetOf srcLen r') at) ClassRangeOfSet
rangeTail _ _ a cs = ReadOk (atomSet a) cs (leSelf cs)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
                  else fault at (minus (offsetOf srcLen r') at) ClassRangeOutOfOrder
      _ => fault at (minus (offsetOf srcLen r') at) ClassRangeOfSet
rangeTail _ _ a cs = ReadOk (atomSet a) cs (leSelf cs)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                  else fault at (minus (offsetOf srcLen r') at) ClassRangeOutOfOrder
      _ => fault at (minus (offsetOf srcLen r') at) ClassRangeOfSet
rangeTail _ _ a cs = ReadOk (atomSet a) cs (leSelf cs)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                  else fault at (minus (offsetOf srcLen r') at) ClassRangeOutOfOrder
      _ => fault at (minus (offsetOf srcLen r') at) ClassRangeOfSet
rangeTail _ _ a cs = ReadOk (atomSet a) cs (leSelf cs)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- One class item starting with c (cs follows c): an atom or a range.
public export
classItem : Nat -> (c : Char) -> (cs : List Char) -> Read cs CharSet
classItem srcLen c cs =
  let at = offsetOf srcLen (c :: cs) in
  case classAtom at c cs of
    ReadFault e => ReadFault e
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    ReadOk a r p => liftRead p (rangeTail srcLen at c a r)
=======
    ReadOk a r p => liftRead p (rangeTail srcLen at a r)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    ReadOk a r p => liftRead p (rangeTail srcLen at a r)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    ReadOk a r p => liftRead p (rangeTail srcLen at a r)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    ReadOk a r p => liftRead p (rangeTail srcLen at a r)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- A class's items up to its `]` (xs follows `[` or `[^`): the union of its atoms and ranges. Each item consumes its
-- first code point, so the fuel, the length of what is left, goes down by one at least.
public export
classBody : Nat -> Nat -> (fuel : Nat) -> CharSet -> (xs : List Char) -> (0 _ : (len xs <= fuel) = True)
         -> Read xs CharSet
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
classBody _ opened _ _ [] _ = fault opened "[" UnterminatedClass
=======
classBody _ opened _ _ [] _ = fault opened 1 UnterminatedClass
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
classBody _ opened _ _ [] _ = fault opened 1 UnterminatedClass
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
classBody _ opened _ _ [] _ = fault opened 1 UnterminatedClass
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
classBody _ opened _ _ [] _ = fault opened 1 UnterminatedClass
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
classBody _ _ Z _ (_ :: _) Refl impossible
classBody _ _ (S f) acc (']' :: cs) _ = ReadOk acc cs (leDrop [']'] cs)
classBody srcLen opened (S f) acc (c :: cs) fp = case classItem srcLen c cs of
  ReadFault e => ReadFault e
  ReadOk s r p => liftRead (leDrop [c] cs) (liftRead p (classBody srcLen opened f (csUnion acc s) r (natLeTrans p fp)))

-- `[` (cs follows it): a class, negated after `^`.
public export
classToken : Nat -> Nat -> (cs : List Char) -> Read cs Token
classToken srcLen at ('^' :: r) = case classBody srcLen at (len r) csEmpty r (leSelf r) of
  ReadOk s r' p => ReadOk (TSet at (csComplement s)) r' (natLeTrans p (leDrop ['^'] r))
  ReadFault e => ReadFault e
classToken srcLen at cs = case classBody srcLen at (len cs) csEmpty cs (leSelf cs) of
  ReadOk s r p => ReadOk (TSet at s) r p
  ReadFault e => ReadFault e

-- After `{m,` (cs follows the comma's digits).
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
maxEnd : Nat -> Integer -> Integer -> Nat -> (cs : List Char) -> Read cs (String, Count, RepeatMax)
maxEnd at m x k ('}' :: r) =
  if k == 0 then fault at "{" IncompleteQuantifier
  else if m <= x then ReadOk ("{" ++ show m ++ "," ++ show x ++ "}", countOf m, UpTo (countOf x)) r (leDrop ['}'] r)
  else fault at ("{" ++ show m ++ "," ++ show x ++ "}") QuantifierOutOfOrder
maxEnd at _ _ _ _ = fault at "{" IncompleteQuantifier

-- After `{m` (cs follows its digits).
public export
minEnd : Nat -> Integer -> (cs : List Char) -> Read cs (String, Count, RepeatMax)
minEnd at m ('}' :: r) = ReadOk ("{" ++ show m ++ "}", countOf m, UpTo (countOf m)) r (leDrop ['}'] r)
minEnd at m (',' :: '}' :: r) = ReadOk ("{" ++ show m ++ ",}", countOf m, NoLimit) r (leDrop [',', '}'] r)
minEnd at m (',' :: r) =
  let MkDigits x k r' p = readDigits r in
  liftRead (natLeTrans p (leDrop [','] r)) (maxEnd at m x k r')
minEnd at _ _ = fault at "{" IncompleteQuantifier

-- `{` (cs follows it): `{m}`, `{m,}` or `{m,n}`; anything else is malformed under the flag `u`.
public export
braceQuantifier : Nat -> (cs : List Char) -> Read cs (String, Count, RepeatMax)
braceQuantifier at cs =
  let MkDigits m n r p = readDigits cs in
  if n == 0 then fault at "{" IncompleteQuantifier else liftRead p (minEnd at m r)

-- A quantifier and whether the lazy suffix `?` follows it (refused once the parser knows it quantifies an atom).
public export
greedyOnly : Nat -> String -> Count -> RepeatMax -> (rest : List Char) -> (0 _ : (len rest <= len cs) = True)
          -> Read cs Token
greedyOnly at text m x ('?' :: r) p = ReadOk (TQuant at text m x True) r (natLeTrans (leDrop ['?'] r) p)
greedyOnly at text m x rest p = ReadOk (TQuant at text m x False) rest p
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
maxEnd : Nat -> Nat -> Nat -> Nat -> Nat -> (cs : List Char) -> Read cs (Count, RepeatMax)
maxEnd srcLen at m x k ('}' :: r) =
  if k == 0 then fault at 1 IncompleteQuantifier
  else if m <= x then ReadOk (countOf m, UpTo (countOf x)) r (leDrop ['}'] r)
  else fault at (minus (offsetOf srcLen r) at) QuantifierOutOfOrder
maxEnd _ at _ _ _ _ = fault at 1 IncompleteQuantifier

-- After `{m` (cs follows its digits).
public export
minEnd : Nat -> Nat -> Nat -> (cs : List Char) -> Read cs (Count, RepeatMax)
minEnd _ at m ('}' :: r) = ReadOk (countOf m, UpTo (countOf m)) r (leDrop ['}'] r)
minEnd _ at m (',' :: '}' :: r) = ReadOk (countOf m, NoLimit) r (leDrop [',', '}'] r)
minEnd srcLen at m (',' :: r) =
  let MkDigits x k r' p = readDigits r in
  liftRead (natLeTrans p (leDrop [','] r)) (maxEnd srcLen at m x k r')
minEnd _ at _ _ = fault at 1 IncompleteQuantifier

-- `{` (cs follows it): `{m}`, `{m,}` or `{m,n}`; anything else is malformed under the flag `u`.
public export
braceQuantifier : Nat -> Nat -> (cs : List Char) -> Read cs (Count, RepeatMax)
braceQuantifier srcLen at cs =
  let MkDigits m n r p = readDigits cs in
  if n == 0 then fault at 1 IncompleteQuantifier else liftRead p (minEnd srcLen at m r)

-- A quantifier and whether the lazy suffix `?` follows it (refused once the parser knows it quantifies an atom).
public export
greedyOnly : Nat -> Nat -> Count -> RepeatMax -> (rest : List Char) -> (0 _ : (len rest <= len cs) = True)
          -> Read cs Token
greedyOnly at span m x ('?' :: r) p = ReadOk (TQuant at span m x True) r (natLeTrans (leDrop ['?'] r) p)
greedyOnly at span m x rest p = ReadOk (TQuant at span m x False) rest p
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

-- `(` (cs follows it): a group's opened, capturing or not; every other `(?` construct is refused.
public export
groupOpen : Nat -> (cs : List Char) -> Read cs Token
groupOpen at ('?' :: ':' :: r) = ReadOk (TOpen at) r (leDrop ['?', ':'] r)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
groupOpen at ('?' :: '=' :: _) = fault at "(?=" Lookahead
groupOpen at ('?' :: '!' :: _) = fault at "(?!" Lookahead
groupOpen at ('?' :: '<' :: '=' :: _) = fault at "(?<=" Lookbehind
groupOpen at ('?' :: '<' :: '!' :: _) = fault at "(?<!" Lookbehind
groupOpen at ('?' :: '<' :: _) = fault at "(?<" NamedGroup
groupOpen at ('?' :: m :: _) =
  if elem m (unpack "ims-") then fault at (pack ['(', '?', m]) InlineModifiers else fault at "(?" InvalidGroup
groupOpen at ('?' :: []) = fault at "(?" InvalidGroup
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
groupOpen at ('?' :: '=' :: _) = fault at 3 Lookahead
groupOpen at ('?' :: '!' :: _) = fault at 3 Lookahead
groupOpen at ('?' :: '<' :: '=' :: _) = fault at 4 Lookbehind
groupOpen at ('?' :: '<' :: '!' :: _) = fault at 4 Lookbehind
groupOpen at ('?' :: '<' :: _) = fault at 3 NamedGroup
groupOpen at ('?' :: m :: _) =
  if elem m (unpack "ims-") then fault at 3 InlineModifiers else fault at 2 InvalidGroup
groupOpen at ('?' :: []) = fault at 2 InvalidGroup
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
groupOpen at cs = ReadOk (TOpen at) cs (leSelf cs)

public export
asToken : Nat -> Read cs Atom -> Read cs Token
asToken at (ReadOk a r p) = ReadOk (TSet at (atomSet a)) r p
asToken _ (ReadFault e) = ReadFault e

-- One token starting with c (cs follows c).
public export
token : CharSet -> Nat -> (c : Char) -> (cs : List Char) -> Read cs Token
token dot srcLen c cs =
  let at = offsetOf srcLen (c :: cs) in
  case c of
    '^' => ReadOk (TBol at) cs (leSelf cs)
    '$' => ReadOk (TEol at) cs (leSelf cs)
    '|' => ReadOk (TBar at) cs (leSelf cs)
    ')' => ReadOk (TClose at) cs (leSelf cs)
    '(' => groupOpen at cs
    '.' => ReadOk (TSet at dot) cs (leSelf cs)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    '*' => greedyOnly at "*" 0 NoLimit cs (leSelf cs)
    '+' => greedyOnly at "+" 1 NoLimit cs (leSelf cs)
    '?' => greedyOnly at "?" 0 (UpTo 1) cs (leSelf cs)
    '{' => case braceQuantifier at cs of
      ReadOk (text, m, x) r p => greedyOnly at text m x r p
      ReadFault e => ReadFault e
    '}' => fault at "}" LoneBracket
    ']' => fault at "]" LoneBracket
    '[' => classToken srcLen at cs
    '\\' => asToken at (escapeOutside at cs)
    _ => asToken at (literal at (pack [c]) (cpOf c) cs (leSelf cs))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    '*' => greedyOnly at 1 0 NoLimit cs (leSelf cs)
    '+' => greedyOnly at 1 1 NoLimit cs (leSelf cs)
    '?' => greedyOnly at 1 0 (UpTo 1) cs (leSelf cs)
    '{' => case braceQuantifier srcLen at cs of
      ReadOk (m, x) r p => greedyOnly at (minus (offsetOf srcLen r) at) m x r p
      ReadFault e => ReadFault e
    '}' => fault at 1 LoneBracket
    ']' => fault at 1 LoneBracket
    '[' => classToken srcLen at cs
    '\\' => asToken at (escapeOutside at cs)
    _ => asToken at (literal at 1 (cpOf c) cs (leSelf cs))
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
data Lexed : Type where
  LexedTokens : List Token -> Lexed
  LexFault : PatternFault -> Lexed

-- Every token of the source, in order.
public export
tokens : CharSet -> Nat -> (fuel : Nat) -> (xs : List Char) -> (0 _ : (len xs <= fuel) = True) -> List Token -> Lexed
tokens _ _ _ [] _ acc = LexedTokens (reverse acc)
tokens _ _ Z (_ :: _) Refl _ impossible
tokens dot srcLen (S f) (c :: cs) fp acc = case token dot srcLen c cs of
  ReadFault e => LexFault e
  ReadOk t r p => tokens dot srcLen f r (natLeTrans p fp) (t :: acc)

-- An item of the sequence being read: a quantifiable atom (a set or a group), an anchor, or a quantified atom.
public export
data Item : Type where
  IAtom : Node -> Item
  IAnchor : Node -> Item
  IQuantified : Node -> Item

public export
itemNode : Item -> Node
itemNode (IAtom n) = n
itemNode (IAnchor n) = n
itemNode (IQuantified n) = n

-- An opened group: where it opened, its arms so far and the items of the arm being read, both reversed.
public export
record Frame where
  constructor MkFrame
  openAt : Nat
  arms : List Node
  items : List Item

public export
closeArm : List Item -> Node
closeArm items = seqNode (reverse (map itemNode items))

public export
closeFrame : Frame -> Node
closeFrame fr = altNode (reverse (closeArm fr.items :: fr.arms))

||| A pattern read: its IR, or the first construct outside grizzle's grammar.
public export
data RegexParse : Type where
  ParsedRegex : Regex -> RegexParse
  RefusedPattern : PatternFault -> RegexParse

public export
parseTokens : List Token -> Frame -> List Frame -> RegexParse
parseTokens [] top [] = ParsedRegex (closeFrame top).regex
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
parseTokens [] fr (_ :: _) = RefusedPattern (MkPatternFault fr.openAt "(" UnterminatedGroup)
=======
parseTokens [] fr (_ :: _) = RefusedPattern (MkPatternFault fr.openAt 1 UnterminatedGroup)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
parseTokens [] fr (_ :: _) = RefusedPattern (MkPatternFault fr.openAt 1 UnterminatedGroup)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
parseTokens [] fr (_ :: _) = RefusedPattern (MkPatternFault fr.openAt 1 UnterminatedGroup)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
parseTokens [] fr (_ :: _) = RefusedPattern (MkPatternFault fr.openAt 1 UnterminatedGroup)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
parseTokens (TSet _ s :: ts) cur stack =
  parseTokens ts ({ items $= (IAtom (if csIsEmpty s then neverNode else nodeOf (Chars s)) ::) } cur) stack
parseTokens (TBol _ :: ts) cur stack = parseTokens ts ({ items $= (IAnchor (nodeOf Bol) ::) } cur) stack
parseTokens (TEol _ :: ts) cur stack = parseTokens ts ({ items $= (IAnchor (nodeOf Eol) ::) } cur) stack
parseTokens (TBar _ :: ts) cur stack = parseTokens ts ({ arms $= (closeArm cur.items ::), items := [] } cur) stack
parseTokens (TOpen at :: ts) cur stack = parseTokens ts (MkFrame at [] []) (cur :: stack)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
parseTokens (TClose at :: _) _ [] = RefusedPattern (MkPatternFault at ")" UnmatchedClose)
parseTokens (TClose _ :: ts) cur (outer :: stack) =
  parseTokens ts ({ items $= (IAtom (closeFrame cur) ::) } outer) stack
parseTokens (TQuant at text m x lazy :: ts) cur stack = case cur.items of
  (IAtom n :: rest) =>
    if lazy then RefusedPattern (MkPatternFault at (text ++ "?") LazyQuantifier)
    else parseTokens ts ({ items := IQuantified (repeatNode n m x) :: rest } cur) stack
  _ => RefusedPattern (MkPatternFault at text NothingToRepeat)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
parseTokens (TClose at :: _) _ [] = RefusedPattern (MkPatternFault at 1 UnmatchedClose)
parseTokens (TClose _ :: ts) cur (outer :: stack) =
  parseTokens ts ({ items $= (IAtom (closeFrame cur) ::) } outer) stack
parseTokens (TQuant at span m x lazy :: ts) cur stack = case cur.items of
  (IAtom n :: rest) =>
    if lazy then RefusedPattern (MkPatternFault at (S span) LazyQuantifier)
    else parseTokens ts ({ items := IQuantified (repeatNode n m x) :: rest } cur) stack
  _ => RefusedPattern (MkPatternFault at span NothingToRepeat)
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

||| What a pattern's flags make of `.`: under `s` every code point, else every code point but a line terminator.
public export
dotOfFlags : PatternFlags -> CharSet
dotOfFlags f = if f.s then textUniverse else dotSet

||| Reads a pattern of grizzle's grammar under its flags into its IR, or refuses the first construct outside it.
public export
parseRegex : PatternFlags -> String -> RegexParse
parseRegex flags src =
  let dot = dotOfFlags flags
      cs = unpack src
      n = len cs
  in case tokens dot n (len cs) cs (leSelf cs) [] of
       LexFault e => RefusedPattern e
       LexedTokens ts => parseTokens ts (MkFrame 0 [] []) []
