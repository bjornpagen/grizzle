||| A key's attributes and its btree index entry: each column sized as PostgreSQL stores it in an index entry, the
||| entry held within PostgreSQL's btree limit, and the key's columns known, distinct and at most 32. One sizing for every
||| key: the primary key (Check.Schema) and a declared key (Keys). Owner N-KEYS (after the contract extraction).
module Grizzle.Check.Schema.KeySize

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.PgAxiom
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Regex.Ir
import Grizzle.Regex.Automata
import Grizzle.Regex.Product
import Grizzle.Check.Schema.Verdict
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Schema.Env
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9

%default total

indexed : List a -> List (Nat, a)
indexed = go 0
  where
    go : Nat -> List a -> List (Nat, a)
    go _ [] = []
    go n (x :: xs) = (n, x) :: go (S n) xs

||| A refinement type's declaration by its name.
public export
refinementNamed : String -> List RefinementDesc -> Lookup RefinementDesc
refinementNamed _ [] = Missing
refinementNamed n (r :: rs) = if r.name.text == n then Found r else refinementNamed n rs

||| The most bytes a datum of a key column takes in an index entry, and its alignment: PostgreSQL's typlen and
||| typalign, a varlena counted with its 4-byte header at its longest, uncompressed.
||| A type's alignment (PostgreSQL's typalign): char, short, int or double.
public export
data Align = Align1 | Align2 | Align4 | Align8

-- The most padding a datum of the alignment takes before it.
alignPad : Align -> Nat
alignPad Align1 = 0
alignPad Align2 = 1
alignPad Align4 = 3
alignPad Align8 = 7

public export
data KeyDatum : Type where
  Datum : (bytes : Nat) -> Align -> KeyDatum
  ||| A text of no byte bound.
  UnboundedText : KeyDatum
  ||| A column the first slice does not size yet.
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  Unsized : String -> KeyDatum
=======
  Unsized : Unimplemented -> KeyDatum
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
  ||| A type reference that resolves to nothing: typeRefusals refuses it, so sizing says nothing more.
  Unresolved : KeyDatum

||| The bound a text type's patterns alone give its values: the longest text all of them match (the product
||| automaton's, so two patterns unbounded alone may bound their intersection), none, or a refused pattern (refused at
||| its own node by typeRefusals).
public export
data PatternsBound : Type where
  PatternsAtMost : Nat -> PatternsBound
  PatternsUnbounded : PatternsBound
  PatternsRefused : PatternsBound

||| The parsed patterns, or Missing when one is refused.
export
parsedPatterns : List PatternDesc -> Lookup (List Regex)
parsedPatterns [] = Found []
parsedPatterns (pat :: rest) = case parseRegex pat.flags pat.source of
  RefusedPattern _ => Missing
  ParsedRegex r => case parsedPatterns rest of
    Found rs => Found (r :: rs)
    Missing => Missing

export
patternsBound : List PatternDesc -> PatternsBound
patternsBound [] = PatternsUnbounded
patternsBound pats = case parsedPatterns pats of
  Missing => PatternsRefused
  Found rs => case longestBytes rs of
    LongestAtMost n => PatternsAtMost n
    NoMember => PatternsAtMost 0
    NoLongest => PatternsUnbounded
    LongestUndecided => PatternsUnbounded

mutual
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  plainDatum : TypeDesc -> KeyDatum
  plainDatum (TypeScalar k) = scalarDatum k
  plainDatum (TypeNumeric (PrecisionFixed p _)) = Datum (8 + 2 * (cast (p.value `div` 4) + 2)) Align4
  plainDatum (TypeNumeric PrecisionAny) = Unsized "a numeric of no precision"
  plainDatum (TypeNumeric PrecisionIntegral) = Unsized "an integral numeric"
  plainDatum (TypeText patterns bytes) = textDatum patterns bytes
  plainDatum (TypeRefinement _) = Unsized "a refinement type over a refinement type"
  plainDatum (TypeEnum _ _) = Datum 4 Align4
  plainDatum (TypeRange _) = Unsized "a range"
  plainDatum (TypeVector _) = Unsized "a vector"
  plainDatum (TypeBytea (BytesAtMost n) _) = Datum (4 + cast n.value) Align4
  plainDatum (TypeBytea BytesUnbounded _) = Unsized "a bytea of no byte bound"
  plainDatum (TypeSearch _) = Unsized "a text search document"
  plainDatum (TypeSum _) = Unsized "a sum type"
  plainDatum (TypeSet _) = Unsized "a set"
=======
  -- A type's datum, a byte bound beside fields sized by `beside`.
  plainDatum : (beside : NonEmpty TypeDesc -> KeyDatum) -> TypeDesc -> KeyDatum
  plainDatum _ (TypeScalar k) = scalarDatum k
  plainDatum beside (TypeNumeric (PrecisionFixed p _)) = Datum (8 + 2 * (cast (p.value `div` 4) + 2)) Align4
  plainDatum beside (TypeNumeric PrecisionAny) = Unsized KeyOverUnprecisedNumeric
  plainDatum beside (TypeNumeric PrecisionIntegral) = Unsized KeyOverIntegralNumeric
  plainDatum beside (TypeText patterns bytes) = textDatum beside patterns bytes
  plainDatum beside (TypeRefinement _) = Unsized KeyOverNestedRefinement
  plainDatum beside (TypeEnum _ _) = Datum 4 Align4
  plainDatum beside (TypeRange e) = rangeDatum e
  plainDatum beside (TypeVector _) = Unsized KeyOverVector
  plainDatum beside (TypeBytea (BytesAtMost n) _) = Datum (4 + cast n.value) Align4
  plainDatum beside (TypeBytea BytesUnbounded _) = Unsized KeyOverUnboundedBytea
  plainDatum beside (TypeBytea (BytesBeside fs) _) = beside fs
  plainDatum beside (TypeSearch _) = Unsized KeyOverSearchDocument
  plainDatum beside (TypeSum _) = Unsized KeyOverSum
  plainDatum beside (TypeSet _) = Unsized KeyOverSet
  -- never a relation's attribute: typeOf refuses it (PatternOutsideParameter)
  plainDatum beside (TypePattern _) = Unresolved
  -- an inferred head attribute's type: typed from its body by the catalogue, never sized from its description
  plainDatum _ TypeInferred = Unresolved

  -- A built-in range at its widest (both bounds finite): its varlena header, its type's OID, its two bounds and its
  -- flags byte (rangetypes.c range_serialize; PostgreSQL 19's pg_column_size of [1,5)::int8range is 25), aligned as
  -- the range type is (int8range and tstzrange `d`, int4range and daterange `i`).
  rangeDatum : TypeDesc -> KeyDatum
  rangeDatum (TypeScalar ScalarInt4) = Datum 17 Align4
  rangeDatum (TypeScalar ScalarDate) = Datum 17 Align4
  rangeDatum (TypeScalar ScalarInt8) = Datum 25 Align8
  rangeDatum (TypeScalar ScalarTimestamp) = Datum 25 Align8
  rangeDatum _ = Unsized KeyOverUnfixedRange
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9

  scalarDatum : ScalarKind -> KeyDatum
  scalarDatum ScalarBool = Datum 1 Align1
  scalarDatum ScalarInt2 = Datum 2 Align2
  scalarDatum ScalarInt4 = Datum 4 Align4
  scalarDatum ScalarInt8 = Datum 8 Align8
  scalarDatum ScalarNatural = Datum 8 Align8
  scalarDatum ScalarFloat4 = Datum 4 Align4
  scalarDatum ScalarFloat8 = Datum 8 Align8
  scalarDatum ScalarMoney = Datum 8 Align8
  scalarDatum ScalarDate = Datum 4 Align4
  scalarDatum ScalarTimestamp = Datum 8 Align8
  scalarDatum ScalarUuid = Datum 16 Align1
  scalarDatum ScalarSha256 = Datum 36 Align4
  scalarDatum ScalarInet = Datum 23 Align4
  scalarDatum ScalarCidr = Datum 23 Align4

  -- A text: its stated bound, or the bound its patterns prove, with its varlena header.
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  textDatum : List PatternDesc -> ByteBoundDesc -> KeyDatum
  textDatum _ (BytesAtMost n) = Datum (4 + cast n.value) Align4
  textDatum patterns BytesUnbounded = case patternsBound patterns of
=======
  textDatum : (NonEmpty TypeDesc -> KeyDatum) -> List PatternDesc -> ByteBoundDesc -> KeyDatum
  textDatum _ _ (BytesAtMost n) = Datum (4 + cast n.value) Align4
  textDatum beside _ (BytesBeside fs) = beside fs
  textDatum _ patterns BytesUnbounded = case patternsBound patterns of
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
    PatternsAtMost m => Datum (4 + m) Align4
    PatternsUnbounded => UnboundedText
    PatternsRefused => Unresolved

<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A key column's datum: a refinement type's by its base.
export
keyDatum : List RefinementDesc -> TypeDesc -> KeyDatum
keyDatum rs (TypeRefinement n) = case refinementNamed n.text rs of
  Found r => plainDatum r.base
  Missing => Unresolved
keyDatum _ t = plainDatum t
=======
-- A column's datum, a refinement type's by its base, a byte bound beside fields sized by `beside`.
datumWith : (beside : NonEmpty TypeDesc -> KeyDatum) -> List RefinementDesc -> TypeDesc -> KeyDatum
datumWith beside rs (TypeRefinement n) = case refinementNamed n.text rs of
  Found r => plainDatum beside r.base
  Missing => Unresolved
datumWith beside rs (TypeRange (TypeRefinement n)) = case refinementNamed n.text rs of
  Found r => plainDatum beside (TypeRange r.base)
  Missing => Unresolved
datumWith beside _ t = plainDatum beside t
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9

-- The name of the widest sized column.
widestName : List (String, Nat, Align) -> String
widestName xs = go "" 0 xs
  where
    go : String -> Nat -> List (String, Nat, Align) -> String
    go best _ [] = best
    go best w ((k, b, _) :: rest) = if b > w then go k b rest else go best w rest

-- A count as a Bits32, held at the greatest Bits32 past it (so a comparison with a limit stays right).
saturate : Nat -> Bits32
saturate n = let i = the Integer (cast n) in if i > 4294967295 then 4294967295 else fromInteger i

-- A float, or a refinement type over one.
isFloat : TypeDesc -> Bool
isFloat (TypeScalar ScalarFloat4) = True
isFloat (TypeScalar ScalarFloat8) = True
isFloat _ = False

isFloatBased : List RefinementDesc -> TypeDesc -> Bool
isFloatBased rs (TypeRefinement n) = case refinementNamed n.text rs of
  Found r => isFloat r.base
  Missing => False
isFloatBased _ t = isFloat t

||| The entry's bytes in its worst column order: the 8-byte index tuple header, each datum after at most its
-- alignment's padding, the whole MAXALIGNed to 8.
export
entryBytes : List (Nat, Align) -> Nat
entryBytes cols =
  let raw = cast pgIndexTupleHeaderBytes + sum (map (\(b, a) => b + alignPad a) cols)
      r = (the Integer (cast raw)) `mod` 8
  in if r == 0 then raw else raw + cast (8 - r)

<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
-- A text's varlena header and its alignment's worst padding.
textHeaderAndPad : Nat
textHeaderAndPad = 4 + alignPad Align4

||| keyTextBytes's bound: the most UTF-8 bytes a text holds as itself beside `fields` in one B-tree entry, whatever
||| their order: PostgreSQL's entry limit (MAXALIGNed down) less the entry's header, each field at its widest with its
||| alignment's worst padding, and the text's varlena header and padding (entryBytes's sizing, which keyCheck reads, so
||| a key of the text beside those fields fits by construction). A field of no size an entry holds (an unbounded text,
||| a byte bound beside fields of its own) is refused by its index; fields leaving no byte, by what they take.
export
besideRoom : List RefinementDesc -> NonEmpty TypeDesc -> Either BesideFault Nat
besideRoom rs fs =
  let datums = indexed (map (datumWith (\_ => Unresolved) rs) (neToList fs))
      unsized = concatMap (\(j, d) => case d of { Datum _ _ => []; _ => [j] }) datums
      sized = concatMap (\(_, d) => case d of { Datum b a => [(b, a)]; _ => [] }) datums
      limit = the Nat (cast pgBtreeMaxItemBytes)
      usable = minus limit (integerToNat ((the Integer (cast limit)) `mod` 8))
      used = cast pgIndexTupleHeaderBytes + sum (map (\(b, a) => b + alignPad a) sized) + textHeaderAndPad
  in case unsized of
       j :: _ => Left (BesideFieldUnsized j)
       [] => if used < usable then Right (minus usable used)
               else Left (BesideNoRoom (saturate (entryBytes (sized ++ [(5, Align4)]))) pgBtreeMaxItemBytes)

-- A byte bound beside fields as a datum: the text at its room, with its header; Unresolved where it sizes none (the
-- type's own node refuses it, Catalogue.typeOf).
besideDatum : List RefinementDesc -> NonEmpty TypeDesc -> KeyDatum
besideDatum rs fs = case besideRoom rs fs of
  Right n => Datum (4 + n) Align4
  Left _ => Unresolved

||| A key column's datum: a refinement type's by its base, a byte bound beside fields at its room.
export
keyDatum : List RefinementDesc -> TypeDesc -> KeyDatum
keyDatum rs = datumWith (besideDatum rs) rs

||| A stated byte bound: a bound beside fields at its room, none where it sizes none (refused at its node).
export
statedBound : List RefinementDesc -> ByteBoundDesc -> ByteBound
statedBound _ BytesUnbounded = NoByteBound
statedBound _ (BytesAtMost n) = AtMostBytes (integerToNat (cast n.value))
statedBound rs (BytesBeside fs) = either (const NoByteBound) AtMostBytes (besideRoom rs fs)

>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
||| An admitted key column over a float: its relation, its attribute and its index in the key.
public export
record FloatKeyColumn where
  constructor MkFloatKeyColumn
  relation : QualName
  attribute : String
  index : Nat

||| A key's column over a float (or a refinement type over one), `at` its node in the key.
export
floatKeyColumn : (relation : QualName) -> (at : JsonPath) -> (attribute : String) -> (index : Nat) -> Verdict FloatKeyColumn
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
floatKeyColumn _ at a _ = declinedAt at (NotImplemented ("a key over the float " ++ a ++ " (-0 and 0 are one value of =)"))
=======
floatKeyColumn _ at a _ = declinedAt at (NotImplemented (KeyOverFloat a))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9

||| What a key's sizing decided: its refusals, and the float columns floatKeyColumn admitted.
public export
record KeyCheck where
  constructor MkKeyCheck
  refusals : List Refusal
  floatKeys : List FloatKeyColumn

||| A key of the relation, `at` its node: each column by name with its type, Missing when the relation holds no such
||| attribute; each column's refusals at `at ++ [AtIndex j]`.
export
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
keyCheck : List RefinementDesc -> QualName -> (at : JsonPath) -> NonEmpty (String, Lookup TypeDesc) -> KeyCheck
keyCheck rs rel at key =
=======
keyCheck : (0 _ : KeyLimits) -> List RefinementDesc -> QualName -> (at : JsonPath) -> NonEmpty (String, Lookup TypeDesc) -> KeyCheck
keyCheck _ rs rel at key =
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
  let found = indexed (neToList key)
      unknown = concatMap (\(j, k, l) => case l of
                  Found _ => []
                  Missing => [refuseAt (at ++ [AtIndex j]) (UnknownAttribute rel k NoNearest)]) found
      repeated = concatMap (\(j, k, _) => if length (filter (\(x, _) => x == k) (neToList key)) > 1
                   then [refuseAt (at ++ [AtIndex j]) (KeyRepeatsAttribute rel k)] else []) found
      count = neLength key
      tooMany = case checkBool (pgIndexMaxKeys < saturate count) of
                  IsTrue past => [refuseAt at (KeyTooManyAttributes rel (saturate count) pgIndexMaxKeys past)]
                  IsFalse _ => []
      datums = concatMap (\(j, k, l) => case l of
                 Found t => [(j, k, keyDatum rs t)]
                 Missing => []) found
      floatVerdicts = concatMap (\(j, k, l) => case l of
                        Found t => if isFloatBased rs t then [floatKeyColumn rel (at ++ [AtIndex j]) k j] else []
                        Missing => []) found
      floats = concatMap verdictRefusals floatVerdicts
      sizing = concatMap (\(j, k, d) => case d of
                 UnboundedText => [refuseAt (at ++ [AtIndex j]) (UnboundedKeyText rel k)]
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
                 Unsized what => [refuseAt (at ++ [AtIndex j]) (NotImplemented ("a key over " ++ what))]
=======
                 Unsized what => [refuseAt (at ++ [AtIndex j]) (NotImplemented what)]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
                 Datum _ _ => []
                 Unresolved => []) datums
      sized = concatMap (\(_, k, d) => case d of { Datum b a => [(k, b, a)]; _ => [] }) datums
      bytes = entryBytes (map (\(_, b, a) => (b, a)) sized)
      tooWide = if null sizing
                  then (case checkBool (pgBtreeMaxItemBytes < saturate bytes) of
                          IsTrue past => [refuseAt at (KeyTooWide rel (widestName sized) (saturate bytes) pgBtreeMaxItemBytes past)]
                          IsFalse _ => [])
                  else []
  in MkKeyCheck (unknown ++ repeated ++ tooMany ++ floats ++ sizing ++ tooWide) (concatMap acceptedOf floatVerdicts)

||| A key's refusals (keyCheck's).
export
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
keyRefusals : List RefinementDesc -> QualName -> (at : JsonPath) -> NonEmpty (String, Lookup TypeDesc) -> List Refusal
keyRefusals rs rel at key = (keyCheck rs rel at key).refusals
=======
keyRefusals : (0 kl : KeyLimits) -> List RefinementDesc -> QualName -> (at : JsonPath) -> NonEmpty (String, Lookup TypeDesc) -> List Refusal
keyRefusals kl rs rel at key = (keyCheck kl rs rel at key).refusals
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9

||| Whether an index leading with the target's attributes can exist: their btree entry fits, so the inclusion is checked
||| by probing it (FK option 1).
export
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
probeIndexFits : List RefinementDesc -> List TypeDesc -> Bool
probeIndexFits rs ts =
=======
probeIndexFits : (0 _ : KeyLimits) -> List RefinementDesc -> List TypeDesc -> Bool
probeIndexFits _ rs ts =
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
  let datums = map (keyDatum rs) ts
      sized = concatMap (\d => case d of { Datum b a => [(b, a)]; _ => [] }) datums
  in andB (length sized == length datums) (entryBytes sized <= cast pgBtreeMaxItemBytes)
