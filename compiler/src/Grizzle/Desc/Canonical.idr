||| Canonicality: what the decoder accepts, the encoder writes back exactly. For every spec, a node the decoder reads as
||| `x` is the node `x` is written as, so encode . decode = id on every accepted input, and decode . encode = id on every
||| value the decoder can produce. Proved by induction on the JSON (the decoder's own recursion), over two laws of the
||| backend's primitives (PrimLaws), never postulated: they are a parameter.
module Grizzle.Desc.Canonical

import Data.List
import Data.List.Elem

import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Json
import Grizzle.Desc.Ast
import Grizzle.PgText
import Grizzle.Desc.Spec
import Grizzle.Desc.Wire.Knot
import Grizzle.Desc.Wire.Order
import Grizzle.Desc.Wire.Read
import Grizzle.Desc.Wire.Spec
import Grizzle.Desc.Wire.Write
import Grizzle.Desc.Encode
import Grizzle.Desc.Decode
import Grizzle.Encoding.Sha256
import Grizzle.Encoding.Text
import Grizzle.Base.Bytes
import Grizzle.Base.Ascii

%default total

||| The backend's primitives as the proofs rely on them: a String or an Integer equal by `==` is equal, and an Integer
||| that is not negative survives the round trip through Nat. Each holds of Chez Scheme's strings and exact integers.
||| Acceptance relies on more of the same: `==` on a String is reflexive and symmetric, a Nat of the safe range is an
||| integer of it at least 0 that comes back through Nat, two JSON values compare as their canonical texts do (a strict
||| total order: Grizzle.Json.compareCanonical over canonicalChars, which no two values share), and a digest's hex
||| digits read back as the digest (Encoding.Sha256's digestHex and digestOfHex, over Bits32's shifts and masks).
public export
record PrimLaws where
  constructor MkPrimLaws
  textEq : (a, b : String) -> (a == b) = True -> a = b
  natRoundTrip : (n : Integer) -> (n < 0) = False -> natToInteger (integerToNat n) = n
  integerEq : (a, b : Integer) -> (a == b) = True -> a = b
  textRefl : (a : String) -> (a == a) = True
  textSym : (a, b : String) -> (a == b) = (b == a)
  natSafe : (n : Nat) -> isSafeNat n = True -> isSafeInteger (natToInteger n) = True
  natNotNegative : (n : Nat) -> (natToInteger n < 0) = False
  natBack : (n : Nat) -> integerToNat (natToInteger n) = n
  canonicalOrder : OrderLaws Json Grizzle.Json.compareCanonical
  digestRoundTrip : (d : Digest) -> digestOfHex (unpack (digestHex d)) = Found d
  ||| Bytes' base64 spelling reads back as them (Encoding.Text's base64 and fromBase64, over Bits32's shifts and masks).
  base64RoundTrip : (b : Bytes) -> fromBase64 (unpack (pack (asciiChars (base64 b)))) = Found b

Uninhabited (Bad p e = Got x) where
  uninhabited Refl impossible

gotInjective : Got x = Got y -> x = y
gotInjective Refl = Refl

------------------------------------------------------------------------------------------------------------------------
-- Leaves
------------------------------------------------------------------------------------------------------------------------

wordText : PrimLaws -> (text : a -> String) -> (cases : List a) -> (s : String) -> (x : a)
        -> findWord text cases s = Found x -> text x = s
wordText _ _ [] _ _ Refl impossible
wordText l text (c :: cs) s x prf with (text c == s) proof e
  wordText l text (c :: cs) s c Refl | True = l.textEq (text c) s e
  wordText l text (c :: cs) s x prf | False = wordText l text cs s x prf

nameText : (s : String) -> (n : Name) -> mkName s = IsName n -> JString n.text = JString s
nameText s n prf with (checkBool (isNameText s))
  nameText s _ Refl | IsTrue p = Refl
  nameText s n Refl | IsFalse _ impossible

safeIntValue : (i : Integer) -> (n : SafeInt) -> mkSafeInt i = IsSafeInt n -> JInt n.value = JInt i
safeIntValue i n prf with (checkBool (isSafeInteger i))
  safeIntValue i _ Refl | IsTrue p = Refl
  safeIntValue i n Refl | IsFalse _ impossible

positiveValue : (i : Integer) -> (n : PositiveInt) -> mkPositiveInt i = IsPositiveInt n -> JInt n.value = JInt i
positiveValue i n prf with (checkBool (isPositiveSafe i))
  positiveValue i _ Refl | IsTrue p = Refl
  positiveValue i n Refl | IsFalse _ impossible

||| A reading bound to a continuation that succeeded: its first part succeeded with some value, and the continuation on
||| that value succeeded with the result.
public export
record BoundGot (r : Reading a) (f : a -> Reading b) (x : b) where
  constructor MkBoundGot
  first : a
  firstGot : r = Got first
  thenGot : f first = Got x

export
bindGot : (r : Reading a) -> (f : a -> Reading b) -> bindR r f = Got x -> BoundGot r f x
bindGot (Got y) f prf = MkBoundGot y Refl prf
bindGot (Bad _ _) _ prf = absurd prf

export
mapGot : (r : Reading a) -> (f : a -> b) -> mapR f r = Got x -> (y : a ** (r = Got y, f y = x))
mapGot (Got y) f Refl = (y ** (Refl, Refl))
mapGot (Bad _ _) _ prf = absurd prf

||| A text leaf's value written as its leaf writes it.
writeRefined : Refined a -> a -> Json
writeRefined AnyText s = JString s
writeRefined AName n = JString n.text
writeRefined (AWord w) x = JString (w.text x)
writeRefined AnIntegerText t = JString t.text
writeRefined ADecimalText t = JString t.text
writeRefined AProjectPath t = JString t.text
writeRefined ADigest d = JString (digestHex d)
writeRefined ASeparator s = JString s.text
writeRefined ADocument d = JString (pack (asciiChars (base64 d.bytes)))
writeRefined APgText t = JString t.raw
writeRefined AWording w = JString w.text
writeRefined APatternSource p = JString p.text

refinedGot : PrimLaws -> (r : Refined a) -> (s : String) -> (x : a) -> refineText r s = Right x -> writeRefined r x = JString s
refinedGot l AnyText s _ Refl = Refl
refinedGot l AName s x prf with (mkName s) proof e
  refinedGot l AName s x prf | IsName n = case prf of Refl => nameText s n e
  refinedGot l AName s x prf | EmptyName = case prf of Refl impossible
refinedGot l (AWord w) s x prf with (findWord w.text w.cases s) proof e
  refinedGot l (AWord w) s x prf | Found y = case prf of Refl => cong JString (wordText l w.text w.cases s y e)
  refinedGot l (AWord w) s x prf | Missing = case prf of Refl impossible
refinedGot l AnIntegerText s x prf with (checkBool (isIntegerText s))
  refinedGot l AnIntegerText s x prf | IsTrue _ = case prf of Refl => Refl
  refinedGot l AnIntegerText s x prf | IsFalse _ = case prf of Refl impossible
refinedGot l ADecimalText s x prf with (checkBool (isDecimalText s))
  refinedGot l ADecimalText s x prf | IsTrue _ = case prf of Refl => Refl
  refinedGot l ADecimalText s x prf | IsFalse _ = case prf of Refl impossible
refinedGot l AProjectPath s x prf with (checkBool (isProjectPath s))
  refinedGot l AProjectPath s x prf | IsTrue _ = case prf of Refl => Refl
  refinedGot l AProjectPath s x prf | IsFalse _ = case prf of Refl impossible
refinedGot l ADigest s x prf with (digestOfHex (unpack s))
  refinedGot l ADigest s x prf | Found d with (digestHex d == s) proof e
    refinedGot l ADigest s x prf | Found d | True = case prf of Refl => cong JString (l.textEq (digestHex d) s e)
    refinedGot l ADigest s x prf | Found d | False = case prf of Refl impossible
  refinedGot l ADigest s x prf | Missing = case prf of Refl impossible
refinedGot l ASeparator s x prf with (checkBool (isSeparator s))
  refinedGot l ASeparator s x prf | IsTrue _ = case prf of Refl => Refl
  refinedGot l ASeparator s x prf | IsFalse _ = case prf of Refl impossible
refinedGot l ADocument s x prf with (fromBase64 (unpack s))
  refinedGot l ADocument s x prf | Found b with (pack (asciiChars (base64 b)) == s) proof e
    refinedGot l ADocument s x prf | Found b | True with (checkBool (isUtf8 b))
      refinedGot l ADocument s x prf | Found b | True | IsTrue _ = case prf of Refl => cong JString (l.textEq _ s e)
      refinedGot l ADocument s x prf | Found b | True | IsFalse _ = case prf of Refl impossible
    refinedGot l ADocument s x prf | Found b | False = case prf of Refl impossible
  refinedGot l ADocument s x prf | Missing = case prf of Refl impossible
refinedGot l APgText s x prf with (checkBool (hasNul s))
  refinedGot l APgText s x prf | IsFalse _ = case prf of Refl => Refl
  refinedGot l APgText s x prf | IsTrue _ = case prf of Refl impossible
refinedGot l AWording s x prf with (checkBool (isWording s))
  refinedGot l AWording s x prf | IsTrue _ = case prf of Refl => Refl
  refinedGot l AWording s x prf | IsFalse _ = case prf of Refl impossible
refinedGot l APatternSource s x prf with (checkBool (isSourceText s))
  refinedGot l APatternSource s x prf | IsTrue _ = case prf of Refl => Refl
  refinedGot l APatternSource s x prf | IsFalse _ = case prf of Refl impossible

textRead : PrimLaws -> (r : Refined a) -> (h : Here) -> (j : Json) -> (x : a) -> decodeText r h j = Got x -> writeRefined r x = j
textRead l r h (JString s) x prf with (refineText r s) proof e
  textRead l r h (JString s) x prf | Right y = case prf of Refl => refinedGot l r s y e
  textRead l r h (JString s) x prf | Left _ = absurd prf
textRead l r h (JObject _) x prf = absurd prf
textRead l r h (JArray _) x prf = absurd prf
textRead l r h (JInt _) x prf = absurd prf
textRead l r h (JBool _) x prf = absurd prf

integerGot : (h : Here) -> (j : Json) -> asInteger h j = Got n -> j = JInt n
integerGot h (JInt n) Refl = Refl
integerGot h (JObject _) prf = absurd prf
integerGot h (JArray _) prf = absurd prf
integerGot h (JString _) prf = absurd prf
integerGot h (JBool _) prf = absurd prf

boolGot : (h : Here) -> (j : Json) -> asBool h j = Got b -> j = JBool b
boolGot h (JBool b) Refl = Refl
boolGot h (JObject _) prf = absurd prf
boolGot h (JArray _) prf = absurd prf
boolGot h (JString _) prf = absurd prf
boolGot h (JInt _) prf = absurd prf

safeGot : (h : Here) -> (i : Integer) -> safeIntOf h i = Got n -> n.value = i
safeGot h i prf with (mkSafeInt i) proof e
  safeGot h i prf | IsSafeInt m = case prf of Refl => case safeIntValue i m e of Refl => Refl
  safeGot h i prf | OutOfRange = absurd prf

positiveGot : (h : Here) -> (i : Integer) -> positiveOf h i = Got n -> n.value = i
positiveGot h i prf with (mkPositiveInt i) proof e
  positiveGot h i prf | IsPositiveInt m = case prf of Refl => case positiveValue i m e of Refl => Refl
  positiveGot h i prf | NotPositiveInt = absurd prf

natGot : PrimLaws -> (h : Here) -> (i : Integer) -> natOf h i = Got n -> natToInteger n.value = i
natGot l h i prf with (isSafeInteger i)
  natGot l h i prf | False = absurd prf
  natGot l h i prf | True with (i < 0) proof neg
    natGot l h i prf | True | True = absurd prf
    natGot l h i prf | True | False with (checkBool (isSafeNat (integerToNat i)))
      natGot l h i Refl | True | False | IsTrue _ = l.natRoundTrip i neg
      natGot l h i prf | True | False | IsFalse _ = absurd prf

flagsGot : PrimLaws -> (h : Here) -> (j : Json) -> (f : PatternFlags) -> decodeFlags h j = Got f
        -> JArray (map JString (patternFlagTexts f)) = j
flagsGot l h (JArray [JString u]) f prf with (u == "u") proof e
  flagsGot l h (JArray [JString u]) _ Refl | True = rewrite l.textEq u "u" e in Refl
  flagsGot l h (JArray [JString u]) f prf | False = absurd prf
flagsGot l h (JArray [JString s, JString u]) f prf with (s == "s") proof es
  flagsGot l h (JArray [JString s, JString u]) f prf | True with (u == "u") proof eu
    flagsGot l h (JArray [JString s, JString u]) _ Refl | True | True = rewrite l.textEq s "s" es in rewrite l.textEq u "u" eu in Refl
    flagsGot l h (JArray [JString s, JString u]) f prf | True | False = absurd prf
  flagsGot l h (JArray [JString s, JString u]) f prf | False = absurd prf
flagsGot l h (JArray []) f prf = absurd prf
flagsGot l h (JArray [JObject _]) f prf = absurd prf
flagsGot l h (JArray [JArray _]) f prf = absurd prf
flagsGot l h (JArray [JInt _]) f prf = absurd prf
flagsGot l h (JArray [JBool _]) f prf = absurd prf
flagsGot l h (JArray (JString _ :: JObject _ :: _)) f prf = absurd prf
flagsGot l h (JArray (JString _ :: JArray _ :: _)) f prf = absurd prf
flagsGot l h (JArray (JString _ :: JInt _ :: _)) f prf = absurd prf
flagsGot l h (JArray (JString _ :: JBool _ :: _)) f prf = absurd prf
flagsGot l h (JArray (JString _ :: JString _ :: _ :: _)) f prf = absurd prf
flagsGot l h (JArray (JObject _ :: _ :: _)) f prf = absurd prf
flagsGot l h (JArray (JArray _ :: _ :: _)) f prf = absurd prf
flagsGot l h (JArray (JInt _ :: _ :: _)) f prf = absurd prf
flagsGot l h (JArray (JBool _ :: _ :: _)) f prf = absurd prf
flagsGot l h (JObject _) f prf = absurd prf
flagsGot l h (JString _) f prf = absurd prf
flagsGot l h (JInt _) f prf = absurd prf
flagsGot l h (JBool _) f prf = absurd prf


mutual
  ||| Names read after `prev` are written as the nodes they were read from.
  canonNames : PrimLaws -> (h : Here) -> (i : Nat) -> (prev : Name) -> (js : List Json)
              -> (r : (ys : List Name ** keysAscend (nameKeys (prev :: ys)) = True)) -> decodeNames h i prev js = Got r
              -> map (\n => JString n.text) r.fst = js
  canonNames l h i prev [] r prf = rewrite sym (gotInjective prf) in Refl
  canonNames l h i prev (j :: js) r prf =
    let MkBoundGot n got rest = bindGot (decodeText AName (AtIndex i :: h) j) (\n => nameStep h i prev n (keyOrder (nameKey prev) (nameKey n)) Refl js) prf in
    canonStep l h i prev n j js (keyOrder (nameKey prev) (nameKey n)) Refl r (textRead l AName (AtIndex i :: h) j n got) rest

  canonStep : PrimLaws -> (h : Here) -> (i : Nat) -> (prev, n : Name) -> (j : Json) -> (js : List Json) -> (o : Ordering)
             -> (e : keyOrder (nameKey prev) (nameKey n) = o) -> (r : (ys : List Name ** keysAscend (nameKeys (prev :: ys)) = True))
             -> JString n.text = j -> nameStep h i prev n o e js = Got r -> map (\n => JString n.text) r.fst = j :: js
  canonStep l h i prev n j js LT e r nj prf =
    let (r' ** (got, same)) = mapGot (decodeNames h (S i) n js) (\r => (n :: r.fst ** rewrite e in r.snd)) prf in
    rewrite sym same in rewrite nj in cong (j ::) (canonNames l h (S i) n js r' got)
  canonStep l h i prev n j js EQ e r nj prf = absurd prf
  canonStep l h i prev n j js GT e r nj prf = absurd prf

||| A set of names read is written as the node it was read from.
canonNameSet : PrimLaws -> (h : Here) -> (j : Json) -> (x : NameSet) -> decodeNameSet h j = Got x
              -> encodeLeaf LNameSet x = j
canonNameSet l h (JArray []) x prf = rewrite sym (gotInjective prf) in Refl
canonNameSet l h (JArray (j :: js)) x prf =
  let MkBoundGot n got rest = bindGot (decodeText AName (AtIndex 0 :: h) j) (\n => mapR (\r => MkNameSet (n :: r.fst) r.snd) (decodeNames h 1 n js)) prf
      (r ** (namesGot, same)) = mapGot (decodeNames h 1 n js) (\r => MkNameSet (n :: r.fst) r.snd) rest in
  rewrite sym same in rewrite textRead l AName (AtIndex 0 :: h) j n got in cong (\t => JArray (j :: t)) (canonNames l h 1 n js r namesGot)
canonNameSet l h (JObject _) x prf = absurd prf
canonNameSet l h (JString _) x prf = absurd prf
canonNameSet l h (JInt _) x prf = absurd prf
canonNameSet l h (JBool _) x prf = absurd prf
||| A leaf the decoder reads as `x` is written as the node it was read from.
export
canonLeaf : PrimLaws -> (lf : Leaf a) -> (h : Here) -> (j : Json) -> (x : a) -> decodeLeaf lf h j = Got x
         -> encodeLeaf lf x = j
canonLeaf l LText h j x prf = textRead l AnyText h j x prf
canonLeaf l LName h j x prf = textRead l AName h j x prf
canonLeaf l (LWord w) h j x prf = textRead l (AWord w) h j x prf
canonLeaf l LIntegerText h j x prf = textRead l AnIntegerText h j x prf
canonLeaf l LDecimalText h j x prf = textRead l ADecimalText h j x prf
canonLeaf l LProjectPath h j x prf = textRead l AProjectPath h j x prf
canonLeaf l LDigest h j x prf = textRead l ADigest h j x prf
canonLeaf l LSeparator h j x prf = textRead l ASeparator h j x prf
canonLeaf l LDocument h j x prf = textRead l ADocument h j x prf
canonLeaf l LPgText h j x prf = textRead l APgText h j x prf
canonLeaf l LWording h j x prf = textRead l AWording h j x prf
canonLeaf l LPatternSource h j x prf = textRead l APatternSource h j x prf
canonLeaf l LSafeInt h j x prf =
  let MkBoundGot i got v = bindGot (asInteger h j) (safeIntOf h) prf in
  rewrite integerGot h j got in cong JInt (safeGot h i v)
canonLeaf l LPositive h j x prf =
  let MkBoundGot i got v = bindGot (asInteger h j) (positiveOf h) prf in
  rewrite integerGot h j got in cong JInt (positiveGot h i v)
canonLeaf l LSafeNat h j x prf =
  let MkBoundGot i got v = bindGot (asInteger h j) (natOf h) prf in
  rewrite integerGot h j got in cong JInt (natGot l h i v)
canonLeaf l LBool h j x prf = sym (boolGot h j prf)
canonLeaf l LPatternFlags h j x prf = flagsGot l h j x prf
canonLeaf l LNameSet h j x prf = canonNameSet l h j x prf

------------------------------------------------------------------------------------------------------------------------
-- Sets
------------------------------------------------------------------------------------------------------------------------

||| An element the set's reading admitted follows on from where the set stood.
stepAscends : (prev : SetPlace) -> (h : Here) -> (j : Json) -> (js : List Json) -> setStep prev h j = Got ()
           -> ascendingFrom (AfterNode j) js = True -> ascendingFrom prev (j :: js) = True
stepAscends AtFirst h j js _ rest = rest
stepAscends (AfterNode p) h j js prf rest with (compareCanonical p j)
  stepAscends (AfterNode p) h j js prf rest | LT = rest
  stepAscends (AfterNode p) h j js prf rest | EQ = absurd prf
  stepAscends (AfterNode p) h j js prf rest | GT = absurd prf

||| A set written from elements already in its one order is those elements.
setAscending : (js : List Json) -> ascendingFrom AtFirst js = True -> setJson js = JArray js
setAscending js asc = rewrite asc in Refl

------------------------------------------------------------------------------------------------------------------------
-- A constant relation's heading and tuples
------------------------------------------------------------------------------------------------------------------------

||| A list read as a Vect is that list.
vectOfList : (k : Nat) -> (t : List a) -> (v : Vect k a) -> exactVect k t = Found v -> vectList v = t
vectOfList Z [] [] Refl = Refl
vectOfList (S k) (x :: xs) v prf with (exactVect k xs) proof e
  vectOfList (S k) (x :: xs) _ Refl | Found w = cong (x ::) (vectOfList k xs w e)
  vectOfList (S k) (x :: xs) v prf | Missing = absurd prf
vectOfList Z (_ :: _) _ prf = absurd prf
vectOfList (S _) [] _ prf = absurd prf

||| A heading's attributes written are its attributes written as a list.
headingList : (as : List AttributeDesc) -> encodeHeading as = encodeInList (SKnot KAttribute) as
headingList [] = Refl
headingList (a :: as) = cong (encodeAttribute a ::) (headingList as)

tupleList : (t : Vect n ValueDesc) -> vectList (encodeTuple t) = encodeInList (SKnot KValue) (vectList t)
tupleList [] = Refl
tupleList (v :: vs) = cong (encodeValue v ::) (tupleList vs)

||| Tuples read against their heading's length, written back, are the tuples read.
tuplesList : (h : Here) -> (k : Nat) -> (i : Nat) -> (ts : List (List ValueDesc)) -> (vs : List (Vect k ValueDesc))
          -> aligned h k i ts = Got vs
          -> map (\t => JArray (vectList t)) (encodeTuples vs) = encodeInList (SList Sequence (SKnot KValue)) ts
tuplesList h k i [] [] Refl = Refl
tuplesList h k i (t :: ts) vs prf with (exactVect k t) proof e
  tuplesList h k i (t :: ts) vs prf | Found v with (aligned h k (S i) ts) proof more
    tuplesList h k i (t :: ts) _ Refl | Found v | Got ws =
      rewrite tupleList v in rewrite vectOfList k t v e in cong (JArray (encodeInList (SKnot KValue) t) ::) (tuplesList h k (S i) ts ws more)
    tuplesList h k i (t :: ts) vs prf | Found v | Bad _ _ = absurd prf
  tuplesList h k i (t :: ts) vs prf | Missing = absurd prf

------------------------------------------------------------------------------------------------------------------------
-- Nodes inside a knot
------------------------------------------------------------------------------------------------------------------------

agreeOf : (k : Knot) -> ShapeAgrees (encodeKnot k) (knotShape k)
agreeOf k = agree k

mutual
  ||| A node inside a knot that the decoder reads as `x` is written as that node.
  export
  canonIn : PrimLaws -> (s : Spec Inner a) -> (h : Here) -> (j : Json) -> (x : a) -> decode KnotArms Grizzle.Desc.Spec.knotShape s h j = Got x -> encodeIn s x = j
  canonIn l (SLeaf lf) h j x prf = canonLeaf l lf h j x prf
  canonIn l (SList Sequence s) h (JArray js) xs prf = cong JArray (canonSeq l s h 0 js xs prf)
  canonIn l (SList Set s) h (JArray js) xs prf =
    let (eq, asc) = canonSet l s h 0 AtFirst js xs prf in
    rewrite eq in setAscending js asc
  canonIn l (SList1 _ s) h (JArray []) _ prf = absurd prf
  canonIn l (SList1 Sequence s) h (JArray (j :: js)) _ prf =
    let MkBoundGot x got rest = bindGot (decode KnotArms Grizzle.Desc.Spec.knotShape s (AtIndex 0 :: h) j) (\y => mapR (MkNonEmpty y) (decodeSeq KnotArms Grizzle.Desc.Spec.knotShape s h 1 js)) prf
        (xs ** (seqGot, Refl)) = mapGot (decodeSeq KnotArms Grizzle.Desc.Spec.knotShape s h 1 js) (MkNonEmpty x) rest in
    rewrite canonIn l s (AtIndex 0 :: h) j x got in rewrite canonSeq l s h 1 js xs seqGot in Refl
  canonIn l (SList1 Set s) h (JArray (j :: js)) _ prf =
    let MkBoundGot x got rest =
          bindGot (decode KnotArms Grizzle.Desc.Spec.knotShape s (AtIndex 0 :: h) j) (\y => mapR (MkNonEmpty y) (decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h 1 (AfterNode j) js)) prf
        (xs ** (setGot, Refl)) = mapGot (decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h 1 (AfterNode j) js) (MkNonEmpty x) rest
        (eq, asc) = canonSet l s h 1 (AfterNode j) js xs setGot in
    rewrite canonIn l s (AtIndex 0 :: h) j x got in rewrite eq in setAscending (j :: js) asc
  canonIn l (SKnot k) h (JObject ms) x prf = canonShape l (knotShape k) (encodeKnot k) (agreeOf k) h ms x prf
  canonIn l (SList _ _) h (JObject _) _ prf = absurd prf
  canonIn l (SList _ _) h (JString _) _ prf = absurd prf
  canonIn l (SList _ _) h (JInt _) _ prf = absurd prf
  canonIn l (SList _ _) h (JBool _) _ prf = absurd prf
  canonIn l (SList1 _ _) h (JObject _) _ prf = absurd prf
  canonIn l (SList1 _ _) h (JString _) _ prf = absurd prf
  canonIn l (SList1 _ _) h (JInt _) _ prf = absurd prf
  canonIn l (SList1 _ _) h (JBool _) _ prf = absurd prf
  canonIn l (SKnot _) h (JArray _) _ prf = absurd prf
  canonIn l (SKnot _) h (JString _) _ prf = absurd prf
  canonIn l (SKnot _) h (JInt _) _ prf = absurd prf
  canonIn l (SKnot _) h (JBool _) _ prf = absurd prf

  canonSeq : PrimLaws -> (s : Spec Inner a) -> (h : Here) -> (i : Nat) -> (js : List Json) -> (xs : List a)
            -> decodeSeq KnotArms Grizzle.Desc.Spec.knotShape s h i js = Got xs -> encodeInList s xs = js
  canonSeq l s h i [] [] Refl = Refl
  canonSeq l s h i (j :: js) _ prf =
    let MkBoundGot x got rest = bindGot (decode KnotArms Grizzle.Desc.Spec.knotShape s (AtIndex i :: h) j) (\y => mapR (y ::) (decodeSeq KnotArms Grizzle.Desc.Spec.knotShape s h (S i) js)) prf
        (xs ** (seqGot, Refl)) = mapGot (decodeSeq KnotArms Grizzle.Desc.Spec.knotShape s h (S i) js) (x ::) rest in
    rewrite canonIn l s (AtIndex i :: h) j x got in rewrite canonSeq l s h (S i) js xs seqGot in Refl

  canonSet : PrimLaws -> (s : Spec Inner a) -> (h : Here) -> (i : Nat) -> (prev : SetPlace) -> (js : List Json) -> (xs : List a)
            -> decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h i prev js = Got xs -> (encodeInList s xs = js, ascendingFrom prev js = True)
  canonSet l s h i prev [] [] Refl = (Refl, Refl)
  canonSet l s h i prev (j :: js) _ prf =
    let MkBoundGot () stepGot afterStep =
          bindGot (setStep prev (AtIndex i :: h) j)
                  (\_ => bindR (decode KnotArms Grizzle.Desc.Spec.knotShape s (AtIndex i :: h) j) (\y => mapR (y ::) (decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h (S i) (AfterNode j) js))) prf
        MkBoundGot x got rest = bindGot (decode KnotArms Grizzle.Desc.Spec.knotShape s (AtIndex i :: h) j) (\y => mapR (y ::) (decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h (S i) (AfterNode j) js)) afterStep
        (xs ** (setGot, Refl)) = mapGot (decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h (S i) (AfterNode j) js) (x ::) rest
        (eq, asc) = canonSet l s h (S i) (AfterNode j) js xs setGot in
    (rewrite canonIn l s (AtIndex i :: h) j x got in rewrite eq in Refl, stepAscends prev (AtIndex i :: h) j js stepGot asc)

  canonShape : PrimLaws -> (sh : Shape Inner a tss) -> (enc : a -> Json) -> ShapeAgrees enc sh -> (h : Here)
              -> (ms : List JsonMember) -> (x : a) -> decodeShape KnotArms Grizzle.Desc.Spec.knotShape sh h ms = Got x -> enc x = JObject ms
  canonShape l (Record fs build) enc (AgreeRecord agr) h ms _ prf =
    let (hs ** (fieldsGot, Refl)) = mapGot _ build prf in
    rewrite agr hs in cong JObject (canonFields l fs h "" ms hs fieldsGot)
  canonShape l (Sum as) enc (AgreeSum agrs) h ms x prf with (memberNamed "kind" ms)
    canonShape l (Sum as) enc (AgreeSum agrs) h ms x prf | Found (JString t) = canonArms l as as enc agrs t h ms x prf
    canonShape l (Sum as) enc (AgreeSum agrs) h ms x prf | Found (JObject _) = absurd prf
    canonShape l (Sum as) enc (AgreeSum agrs) h ms x prf | Found (JArray _) = absurd prf
    canonShape l (Sum as) enc (AgreeSum agrs) h ms x prf | Found (JInt _) = absurd prf
    canonShape l (Sum as) enc (AgreeSum agrs) h ms x prf | Found (JBool _) = absurd prf
    canonShape l (Sum as) enc (AgreeSum agrs) h ms x prf | Missing = absurd prf

  canonArms : PrimLaws -> (every : Arms Inner a uss) -> (as : Arms Inner a tss) -> (enc : a -> Json) -> ArmsAgree enc as
             -> (t : String) -> (h : Here) -> (ms : List JsonMember) -> (x : a)
             -> decodeArm KnotArms Grizzle.Desc.Spec.knotShape every as t h ms = Got x -> enc x = JObject ms
  canonArms l every (ALast arm) enc (AgreeLast agr) t h ms x prf with (arm.tag.text == t) proof e
    canonArms l every (ALast arm) enc (AgreeLast agr) t h ms x prf | True =
      let (hs ** (fieldsGot, Refl)) = mapGot _ arm.inject prf in
      rewrite agr hs in rewrite l.textEq arm.tag.text t e in cong JObject (canonFields l arm.fields h t ms hs fieldsGot)
    canonArms l every (ALast arm) enc (AgreeLast agr) t h ms x prf | False = absurd prf
  canonArms l every (ACons arm rest) enc (AgreeCons agr agrs) t h ms x prf with (arm.tag.text == t) proof e
    canonArms l every (ACons arm rest) enc (AgreeCons agr agrs) t h ms x prf | True =
      let (hs ** (fieldsGot, Refl)) = mapGot _ arm.inject prf in
      rewrite agr hs in rewrite l.textEq arm.tag.text t e in cong JObject (canonFields l arm.fields h t ms hs fieldsGot)
    canonArms l every (ACons arm rest) enc (AgreeCons agr agrs) t h ms x prf | False = canonArms l every rest enc agrs t h ms x prf

  canonFields : PrimLaws -> (fs : Fields Inner hk ts) -> (h : Here) -> (tag : String) -> (ms : List JsonMember)
               -> (hs : All ts) -> decodeFields KnotArms Grizzle.Desc.Spec.knotShape fs h tag ms = Got hs -> encodeFieldsIn fs tag hs = ms
  canonFields l FNil h tag [] [] Refl = Refl
  canonFields l FNil h tag ((_, _) :: _) hs prf = absurd prf
  canonFields l (FMember n dc s fs) h tag [] hs prf = absurd prf
  canonFields l (FMember n dc s fs) h tag ((k, j) :: ms) hs prf with (n.text == k) proof e
    canonFields l (FMember n dc s fs) h tag ((k, j) :: ms) _ prf | True =
      let MkBoundGot x got rest =
            bindGot (decode KnotArms Grizzle.Desc.Spec.knotShape s (AtKey k :: h) j) (\y => mapR (y ::) (decodeFields KnotArms Grizzle.Desc.Spec.knotShape fs h tag ms)) prf
          (xs ** (fieldsGot, Refl)) = mapGot _ (x ::) rest in
      rewrite l.textEq n.text k e in rewrite canonIn l s (AtKey k :: h) j x got in
      rewrite canonFields l fs h tag ms xs fieldsGot in Refl
    canonFields l (FMember n dc s fs) h tag ((k, j) :: ms) hs prf | False with (compareNames k n.text == LT)
      canonFields l (FMember n dc s fs) h tag ((k, j) :: ms) hs prf | False | True = absurd prf
      canonFields l (FMember n dc s fs) h tag ((k, j) :: ms) hs prf | False | False = absurd prf
  canonFields l (FKind fs) h tag [] hs prf = absurd prf
  canonFields l (FKind fs) h tag ((k, JString t) :: ms) hs prf with (k == "kind") proof ek
    canonFields l (FKind fs) h tag ((k, JString t) :: ms) hs prf | True with (t == tag) proof et
      canonFields l (FKind fs) h tag ((k, JString t) :: ms) hs prf | True | True =
        rewrite l.textEq k "kind" ek in rewrite l.textEq t tag et in rewrite canonFields l fs h tag ms hs prf in Refl
      canonFields l (FKind fs) h tag ((k, JString t) :: ms) hs prf | True | False = absurd prf
    canonFields l (FKind fs) h tag ((k, JString t) :: ms) hs prf | False with (compareNames k "kind" == LT)
      canonFields l (FKind fs) h tag ((k, JString t) :: ms) hs prf | False | True = absurd prf
      canonFields l (FKind fs) h tag ((k, JString t) :: ms) hs prf | False | False = absurd prf
  canonFields l (FKind fs) h tag ((k, JObject _) :: ms) hs prf with (k == "kind")
    canonFields l (FKind fs) h tag ((k, JObject _) :: ms) hs prf | True = absurd prf
    canonFields l (FKind fs) h tag ((k, JObject _) :: ms) hs prf | False with (compareNames k "kind" == LT)
      canonFields l (FKind fs) h tag ((k, JObject _) :: ms) hs prf | False | True = absurd prf
      canonFields l (FKind fs) h tag ((k, JObject _) :: ms) hs prf | False | False = absurd prf
  canonFields l (FKind fs) h tag ((k, JArray _) :: ms) hs prf with (k == "kind")
    canonFields l (FKind fs) h tag ((k, JArray _) :: ms) hs prf | True = absurd prf
    canonFields l (FKind fs) h tag ((k, JArray _) :: ms) hs prf | False with (compareNames k "kind" == LT)
      canonFields l (FKind fs) h tag ((k, JArray _) :: ms) hs prf | False | True = absurd prf
      canonFields l (FKind fs) h tag ((k, JArray _) :: ms) hs prf | False | False = absurd prf
  canonFields l (FKind fs) h tag ((k, JInt _) :: ms) hs prf with (k == "kind")
    canonFields l (FKind fs) h tag ((k, JInt _) :: ms) hs prf | True = absurd prf
    canonFields l (FKind fs) h tag ((k, JInt _) :: ms) hs prf | False with (compareNames k "kind" == LT)
      canonFields l (FKind fs) h tag ((k, JInt _) :: ms) hs prf | False | True = absurd prf
      canonFields l (FKind fs) h tag ((k, JInt _) :: ms) hs prf | False | False = absurd prf
  canonFields l (FKind fs) h tag ((k, JBool _) :: ms) hs prf with (k == "kind")
    canonFields l (FKind fs) h tag ((k, JBool _) :: ms) hs prf | True = absurd prf
    canonFields l (FKind fs) h tag ((k, JBool _) :: ms) hs prf | False with (compareNames k "kind" == LT)
      canonFields l (FKind fs) h tag ((k, JBool _) :: ms) hs prf | False | True = absurd prf
      canonFields l (FKind fs) h tag ((k, JBool _) :: ms) hs prf | False | False = absurd prf
  canonFields l FValues h tag [] hs prf = absurd prf
  canonFields l FValues h tag ((k, j) :: ms) hs prf with (k == "heading") proof ek
    canonFields l FValues h tag ((k, j) :: ms) hs prf | True with (decode KnotArms Grizzle.Desc.Spec.knotShape {v = Inner} (SList1 Set (SKnot KAttribute)) (AtKey k :: h) j) proof hdGot
      canonFields l FValues h tag ((k, j) :: ms) hs prf | True | Got (MkNonEmpty a as) with (checkBool (keysAscend (attributeKeys (a :: as))))
        canonFields l FValues h tag ((k, j) :: ms) hs prf | True | Got (MkNonEmpty a as) | IsFalse _ = absurd prf
        canonFields l FValues h tag ((k, j) :: ms) hs prf | True | Got (MkNonEmpty a as) | IsTrue ok with (decodeFields KnotArms Grizzle.Desc.Spec.knotShape {v = Inner} valuesTail h tag ms) proof tailGot
          canonFields l FValues h tag ((k, j) :: ms) hs prf | True | Got (MkNonEmpty a as) | IsTrue ok | Got [tup] with (aligned h (S (listLen as)) 0 tup) proof alGot
            canonFields l FValues h tag ((k, j) :: ms) _ Refl | True | Got (MkNonEmpty a as) | IsTrue ok | Got [tup] | Got vs =
              let (isHeading, asc) = canonSet1 l (SKnot KAttribute) (AtKey k :: h) j a as hdGot in
              rewrite l.textEq k "heading" ek in rewrite headingList as in rewrite isHeading in
              rewrite tuplesList h (S (listLen as)) 0 tup vs alGot in
              rewrite sym (canonFields l valuesTail h tag ms [tup] tailGot) in Refl
            canonFields l FValues h tag ((k, j) :: ms) hs prf | True | Got (MkNonEmpty a as) | IsTrue ok | Got [tup] | Bad _ _ = absurd prf
          canonFields l FValues h tag ((k, j) :: ms) hs prf | True | Got (MkNonEmpty a as) | IsTrue ok | Bad _ _ = absurd prf
      canonFields l FValues h tag ((k, j) :: ms) hs prf | True | Bad _ _ = absurd prf
    canonFields l FValues h tag ((k, j) :: ms) hs prf | False with (compareNames k "heading" == LT)
      canonFields l FValues h tag ((k, j) :: ms) hs prf | False | True = absurd prf
      canonFields l FValues h tag ((k, j) :: ms) hs prf | False | False = absurd prf

  ||| A NonEmpty set read: the node is its elements' encodings, already in their one order.
  canonSet1 : PrimLaws -> (s : Spec Inner a) -> (h : Here) -> (j : Json) -> (x : a) -> (xs : List a)
             -> decode KnotArms Grizzle.Desc.Spec.knotShape (SList1 Set s) h j = Got (MkNonEmpty x xs)
             -> (j = JArray (encodeIn s x :: encodeInList s xs), ascendingFrom AtFirst (encodeIn s x :: encodeInList s xs) = True)
  canonSet1 l s h (JArray (j :: js)) x xs prf =
    let MkBoundGot y got rest =
          bindGot (decode KnotArms Grizzle.Desc.Spec.knotShape s (AtIndex 0 :: h) j) (\z => mapR (MkNonEmpty z) (decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h 1 (AfterNode j) js)) prf
        (ys ** (setGot, same)) = mapGot (decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h 1 (AfterNode j) js) (MkNonEmpty y) rest
        (eq, asc) = canonSet l s h 1 (AfterNode j) js ys setGot in
    case same of
      Refl => (rewrite canonIn l s (AtIndex 0 :: h) j y got in rewrite eq in Refl,
               rewrite canonIn l s (AtIndex 0 :: h) j y got in rewrite eq in asc)
  canonSet1 l s h (JArray []) x xs prf = absurd prf
  canonSet1 l s h (JObject _) x xs prf = absurd prf
  canonSet1 l s h (JString _) x xs prf = absurd prf
  canonSet1 l s h (JInt _) x xs prf = absurd prf
  canonSet1 l s h (JBool _) x xs prf = absurd prf


------------------------------------------------------------------------------------------------------------------------
-- Nodes outside every knot
------------------------------------------------------------------------------------------------------------------------

||| What an object's reading found: the arm and values it built, which the generic writer writes back as the node.
public export
record ChoiceRead (sh : Shape Outer a tss) (x : a) (ms : List JsonMember) where
  constructor MkChoiceRead
  choice : Choice tss
  builds : injectOf sh choice = x
  writes : encodeChoice Grizzle.Desc.Spec.encodeKnot sh choice = JObject ms

public export
record ArmRead (as : Arms Outer a tss) (x : a) (ms : List JsonMember) where
  constructor MkArmRead
  choice : Choice tss
  builds : injectArms as choice = x
  writes : encodeArms Grizzle.Desc.Spec.encodeKnot as choice = JObject ms

mutual
  ||| A node outside every knot that the decoder reads as `x` is written as that node.
  export
  0 canonOut : PrimLaws -> (s : Spec Outer a) -> (h : Here) -> (j : Json) -> (x : a)
            -> decode KnotArms Grizzle.Desc.Spec.knotShape s h j = Got x -> encodeOut Grizzle.Desc.Spec.encodeKnot s x = j
  canonOut l (SLeaf lf) h j x prf = canonLeaf l lf h j x prf
  canonOut l (SList Sequence s) h (JArray js) xs prf = cong JArray (canonSeqOut l s h 0 js xs prf)
  canonOut l (SList Set s) h (JArray js) xs prf =
    let (eq, asc) = canonSetOut l s h 0 AtFirst js xs prf in
    rewrite eq in setAscending js asc
  canonOut l (SList1 _ s) h (JArray []) _ prf = absurd prf
  canonOut l (SList1 Sequence s) h (JArray (j :: js)) _ prf with (decode KnotArms Grizzle.Desc.Spec.knotShape s (AtIndex 0 :: h) j) proof got
    canonOut l (SList1 Sequence s) h (JArray (j :: js)) _ prf | Got x with (decodeSeq KnotArms Grizzle.Desc.Spec.knotShape s h 1 js) proof rest
      canonOut l (SList1 Sequence s) h (JArray (j :: js)) _ Refl | Got x | Got xs =
        rewrite canonOut l s (AtIndex 0 :: h) j x got in rewrite canonSeqOut l s h 1 js xs rest in Refl
      canonOut l (SList1 Sequence s) h (JArray (j :: js)) _ prf | Got x | Bad _ _ = absurd prf
    canonOut l (SList1 Sequence s) h (JArray (j :: js)) _ prf | Bad _ _ = absurd prf
  canonOut l (SList1 Set s) h (JArray (j :: js)) _ prf with (decode KnotArms Grizzle.Desc.Spec.knotShape s (AtIndex 0 :: h) j) proof got
    canonOut l (SList1 Set s) h (JArray (j :: js)) _ prf | Got x with (decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h 1 (AfterNode j) js) proof rest
      canonOut l (SList1 Set s) h (JArray (j :: js)) _ Refl | Got x | Got xs =
        let (eq, asc) = canonSetOut l s h 1 (AfterNode j) js xs rest in
        rewrite canonOut l s (AtIndex 0 :: h) j x got in rewrite eq in setAscending (j :: js) asc
      canonOut l (SList1 Set s) h (JArray (j :: js)) _ prf | Got x | Bad _ _ = absurd prf
    canonOut l (SList1 Set s) h (JArray (j :: js)) _ prf | Bad _ _ = absurd prf
  canonOut l (SKnot k) h (JObject ms) x prf = canonShape l (knotShape k) (encodeKnot k) (agree k) h ms x prf
  canonOut l (SObj (MkObj _ sh from fromInj _ _)) h (JObject ms) x prf =
    let MkChoiceRead c built written = canonShapeOut l sh h ms x prf in
    rewrite sym built in rewrite fromInj c in written
  canonOut l (SList _ _) h (JObject _) _ prf = absurd prf
  canonOut l (SList _ _) h (JString _) _ prf = absurd prf
  canonOut l (SList _ _) h (JInt _) _ prf = absurd prf
  canonOut l (SList _ _) h (JBool _) _ prf = absurd prf
  canonOut l (SList1 _ _) h (JObject _) _ prf = absurd prf
  canonOut l (SList1 _ _) h (JString _) _ prf = absurd prf
  canonOut l (SList1 _ _) h (JInt _) _ prf = absurd prf
  canonOut l (SList1 _ _) h (JBool _) _ prf = absurd prf
  canonOut l (SKnot _) h (JArray _) _ prf = absurd prf
  canonOut l (SKnot _) h (JString _) _ prf = absurd prf
  canonOut l (SKnot _) h (JInt _) _ prf = absurd prf
  canonOut l (SKnot _) h (JBool _) _ prf = absurd prf
  canonOut l (SObj _) h (JArray _) _ prf = absurd prf
  canonOut l (SObj _) h (JString _) _ prf = absurd prf
  canonOut l (SObj _) h (JInt _) _ prf = absurd prf
  canonOut l (SObj _) h (JBool _) _ prf = absurd prf

  0 canonSeqOut : PrimLaws -> (s : Spec Outer a) -> (h : Here) -> (i : Nat) -> (js : List Json) -> (xs : List a)
               -> decodeSeq KnotArms Grizzle.Desc.Spec.knotShape s h i js = Got xs -> encodeOutList Grizzle.Desc.Spec.encodeKnot s xs = js
  canonSeqOut l s h i [] [] Refl = Refl
  canonSeqOut l s h i (j :: js) _ prf with (decode KnotArms Grizzle.Desc.Spec.knotShape s (AtIndex i :: h) j) proof got
    canonSeqOut l s h i (j :: js) _ prf | Got x with (decodeSeq KnotArms Grizzle.Desc.Spec.knotShape s h (S i) js) proof rest
      canonSeqOut l s h i (j :: js) _ Refl | Got x | Got xs =
        rewrite canonOut l s (AtIndex i :: h) j x got in rewrite canonSeqOut l s h (S i) js xs rest in Refl
      canonSeqOut l s h i (j :: js) _ prf | Got x | Bad _ _ = absurd prf
    canonSeqOut l s h i (j :: js) _ prf | Bad _ _ = absurd prf

  0 canonSetOut : PrimLaws -> (s : Spec Outer a) -> (h : Here) -> (i : Nat) -> (prev : SetPlace) -> (js : List Json) -> (xs : List a)
               -> decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h i prev js = Got xs
               -> (encodeOutList Grizzle.Desc.Spec.encodeKnot s xs = js, ascendingFrom prev js = True)
  canonSetOut l s h i prev [] [] Refl = (Refl, Refl)
  canonSetOut l s h i prev (j :: js) _ prf with (setStep prev (AtIndex i :: h) j) proof step
    canonSetOut l s h i prev (j :: js) _ prf | Got () with (decode KnotArms Grizzle.Desc.Spec.knotShape s (AtIndex i :: h) j) proof got
      canonSetOut l s h i prev (j :: js) _ prf | Got () | Got x with (decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h (S i) (AfterNode j) js) proof rest
        canonSetOut l s h i prev (j :: js) _ Refl | Got () | Got x | Got xs =
          let (eq, asc) = canonSetOut l s h (S i) (AfterNode j) js xs rest in
          (rewrite canonOut l s (AtIndex i :: h) j x got in rewrite eq in Refl, stepAscends prev (AtIndex i :: h) j js step asc)
        canonSetOut l s h i prev (j :: js) _ prf | Got () | Got x | Bad _ _ = absurd prf
      canonSetOut l s h i prev (j :: js) _ prf | Got () | Bad _ _ = absurd prf
    canonSetOut l s h i prev (j :: js) _ prf | Bad _ _ = absurd prf

  0 canonShapeOut : PrimLaws -> (sh : Shape Outer a tss) -> (h : Here) -> (ms : List JsonMember) -> (x : a)
                 -> decodeShape KnotArms Grizzle.Desc.Spec.knotShape sh h ms = Got x -> ChoiceRead sh x ms
  canonShapeOut l (Record fs build) h ms x prf with (decodeFields KnotArms Grizzle.Desc.Spec.knotShape fs h "" ms) proof got
    canonShapeOut l (Record fs build) h ms _ Refl | Got hs = MkChoiceRead (Here hs) Refl (cong JObject (canonFieldsOut l fs h "" ms hs got))
    canonShapeOut l (Record fs build) h ms x prf | Bad _ _ = absurd prf
  canonShapeOut l (Sum as) h ms x prf with (memberNamed "kind" ms)
    canonShapeOut l (Sum as) h ms x prf | Found (JString t) =
      let MkArmRead c built written = canonArmsOut l as as t h ms x prf in MkChoiceRead c built written
    canonShapeOut l (Sum as) h ms x prf | Found (JObject _) = absurd prf
    canonShapeOut l (Sum as) h ms x prf | Found (JArray _) = absurd prf
    canonShapeOut l (Sum as) h ms x prf | Found (JInt _) = absurd prf
    canonShapeOut l (Sum as) h ms x prf | Found (JBool _) = absurd prf
    canonShapeOut l (Sum as) h ms x prf | Missing = absurd prf

  0 canonArmsOut : PrimLaws -> (every : Arms Outer a uss) -> (as : Arms Outer a tss) -> (t : String) -> (h : Here)
                -> (ms : List JsonMember) -> (x : a) -> decodeArm KnotArms Grizzle.Desc.Spec.knotShape every as t h ms = Got x
                -> ArmRead as x ms
  canonArmsOut l every (ALast (MkArm tg fs inj _)) t h ms x prf with (tg.text == t) proof e
    canonArmsOut l every (ALast (MkArm tg fs inj _)) t h ms x prf | True with (decodeFields KnotArms Grizzle.Desc.Spec.knotShape fs h t ms) proof got
      canonArmsOut l every (ALast (MkArm tg fs inj _)) t h ms _ Refl | True | Got hs =
        MkArmRead (Here hs) Refl (rewrite l.textEq tg.text t e in cong JObject (canonFieldsOut l fs h t ms hs got))
      canonArmsOut l every (ALast (MkArm tg fs inj _)) t h ms x prf | True | Bad _ _ = absurd prf
    canonArmsOut l every (ALast (MkArm tg fs inj _)) t h ms x prf | False = absurd prf
  canonArmsOut l every (ACons (MkArm tg fs inj _) rest) t h ms x prf with (tg.text == t) proof e
    canonArmsOut l every (ACons (MkArm tg fs inj _) rest) t h ms x prf | True with (decodeFields KnotArms Grizzle.Desc.Spec.knotShape fs h t ms) proof got
      canonArmsOut l every (ACons (MkArm tg fs inj _) rest) t h ms _ Refl | True | Got hs =
        MkArmRead (Here hs) Refl (rewrite l.textEq tg.text t e in cong JObject (canonFieldsOut l fs h t ms hs got))
      canonArmsOut l every (ACons (MkArm tg fs inj _) rest) t h ms x prf | True | Bad _ _ = absurd prf
    canonArmsOut l every (ACons (MkArm tg fs inj _) rest) t h ms x prf | False =
      let MkArmRead c built written = canonArmsOut l every rest t h ms x prf in MkArmRead (There c) built written

  0 canonFieldsOut : PrimLaws -> (fs : Fields Outer hk ts) -> (h : Here) -> (tag : String) -> (ms : List JsonMember)
                  -> (hs : All ts) -> decodeFields KnotArms Grizzle.Desc.Spec.knotShape fs h tag ms = Got hs
                  -> encodeFields Grizzle.Desc.Spec.encodeKnot fs tag hs = ms
  canonFieldsOut l FNil h tag [] [] Refl = Refl
  canonFieldsOut l FNil h tag ((_, _) :: _) hs prf = absurd prf
  canonFieldsOut l (FMember n dc s fs) h tag [] hs prf = absurd prf
  canonFieldsOut l (FMember n dc s fs) h tag ((k, j) :: ms) hs prf with (n.text == k) proof e
    canonFieldsOut l (FMember n dc s fs) h tag ((k, j) :: ms) hs prf | True with (decode KnotArms Grizzle.Desc.Spec.knotShape s (AtKey k :: h) j) proof got
      canonFieldsOut l (FMember n dc s fs) h tag ((k, j) :: ms) hs prf | True | Got x with (decodeFields KnotArms Grizzle.Desc.Spec.knotShape fs h tag ms) proof rest
        canonFieldsOut l (FMember n dc s fs) h tag ((k, j) :: ms) _ Refl | True | Got x | Got xs =
          rewrite l.textEq n.text k e in rewrite canonOut l s (AtKey k :: h) j x got in
          rewrite canonFieldsOut l fs h tag ms xs rest in Refl
        canonFieldsOut l (FMember n dc s fs) h tag ((k, j) :: ms) hs prf | True | Got x | Bad _ _ = absurd prf
      canonFieldsOut l (FMember n dc s fs) h tag ((k, j) :: ms) hs prf | True | Bad _ _ = absurd prf
    canonFieldsOut l (FMember n dc s fs) h tag ((k, j) :: ms) hs prf | False with (compareNames k n.text == LT)
      canonFieldsOut l (FMember n dc s fs) h tag ((k, j) :: ms) hs prf | False | True = absurd prf
      canonFieldsOut l (FMember n dc s fs) h tag ((k, j) :: ms) hs prf | False | False = absurd prf
  canonFieldsOut l (FKind fs) h tag [] hs prf = absurd prf
  canonFieldsOut l (FKind fs) h tag ((k, JString t) :: ms) hs prf with (k == "kind") proof ek
    canonFieldsOut l (FKind fs) h tag ((k, JString t) :: ms) hs prf | True with (t == tag) proof et
      canonFieldsOut l (FKind fs) h tag ((k, JString t) :: ms) hs prf | True | True =
        rewrite l.textEq k "kind" ek in rewrite l.textEq t tag et in rewrite canonFieldsOut l fs h tag ms hs prf in Refl
      canonFieldsOut l (FKind fs) h tag ((k, JString t) :: ms) hs prf | True | False = absurd prf
    canonFieldsOut l (FKind fs) h tag ((k, JString t) :: ms) hs prf | False with (compareNames k "kind" == LT)
      canonFieldsOut l (FKind fs) h tag ((k, JString t) :: ms) hs prf | False | True = absurd prf
      canonFieldsOut l (FKind fs) h tag ((k, JString t) :: ms) hs prf | False | False = absurd prf
  canonFieldsOut l (FKind fs) h tag ((k, JObject _) :: ms) hs prf with (k == "kind")
    canonFieldsOut l (FKind fs) h tag ((k, JObject _) :: ms) hs prf | True = absurd prf
    canonFieldsOut l (FKind fs) h tag ((k, JObject _) :: ms) hs prf | False with (compareNames k "kind" == LT)
      canonFieldsOut l (FKind fs) h tag ((k, JObject _) :: ms) hs prf | False | True = absurd prf
      canonFieldsOut l (FKind fs) h tag ((k, JObject _) :: ms) hs prf | False | False = absurd prf
  canonFieldsOut l (FKind fs) h tag ((k, JArray _) :: ms) hs prf with (k == "kind")
    canonFieldsOut l (FKind fs) h tag ((k, JArray _) :: ms) hs prf | True = absurd prf
    canonFieldsOut l (FKind fs) h tag ((k, JArray _) :: ms) hs prf | False with (compareNames k "kind" == LT)
      canonFieldsOut l (FKind fs) h tag ((k, JArray _) :: ms) hs prf | False | True = absurd prf
      canonFieldsOut l (FKind fs) h tag ((k, JArray _) :: ms) hs prf | False | False = absurd prf
  canonFieldsOut l (FKind fs) h tag ((k, JInt _) :: ms) hs prf with (k == "kind")
    canonFieldsOut l (FKind fs) h tag ((k, JInt _) :: ms) hs prf | True = absurd prf
    canonFieldsOut l (FKind fs) h tag ((k, JInt _) :: ms) hs prf | False with (compareNames k "kind" == LT)
      canonFieldsOut l (FKind fs) h tag ((k, JInt _) :: ms) hs prf | False | True = absurd prf
      canonFieldsOut l (FKind fs) h tag ((k, JInt _) :: ms) hs prf | False | False = absurd prf
  canonFieldsOut l (FKind fs) h tag ((k, JBool _) :: ms) hs prf with (k == "kind")
    canonFieldsOut l (FKind fs) h tag ((k, JBool _) :: ms) hs prf | True = absurd prf
    canonFieldsOut l (FKind fs) h tag ((k, JBool _) :: ms) hs prf | False with (compareNames k "kind" == LT)
      canonFieldsOut l (FKind fs) h tag ((k, JBool _) :: ms) hs prf | False | True = absurd prf
      canonFieldsOut l (FKind fs) h tag ((k, JBool _) :: ms) hs prf | False | False = absurd prf


------------------------------------------------------------------------------------------------------------------------
-- The compile input
------------------------------------------------------------------------------------------------------------------------

notEqual : PrimLaws -> (a, b : String) -> (a /= b) = False -> a = b
notEqual l a b prf with (a == b) proof e
  notEqual l a b prf | True = l.textEq a b e
  notEqual l a b Refl | False impossible

notEqualInteger : PrimLaws -> (a, b : Integer) -> (a /= b) = False -> a = b
notEqualInteger l a b prf with (a == b) proof e
  notEqualInteger l a b prf | True = l.integerEq a b e
  notEqualInteger l a b Refl | False impossible

holdsInjective : Holds x = Holds y -> x = y
holdsInjective Refl = Refl

pairFst : {0 a, c : Type} -> {0 x, z : a} -> {0 y, w : c} -> (x, y) = (z, w) -> x = z
pairFst Refl = Refl

||| What a checked reading that succeeded was bound to: its first part held, and the continuation on it held.
record BoundHolds (r : Checked a) (f : a -> Checked b) (x : b) where
  constructor MkBoundHolds
  first : a
  firstHolds : r = Holds first
  thenHolds : f first = Holds x

bindHolds : (r : Checked a) -> (f : a -> Checked b) -> bindC r f = Holds x -> BoundHolds r f x
bindHolds (Holds y) f prf = MkBoundHolds y Refl prf
bindHolds (Fails _ _) _ prf = absurd prf

readingHolds : (r : Reading a) -> fromReading r = Holds x -> r = Got x
readingHolds (Got y) Refl = Refl
readingHolds (Bad _ _) prf = absurd prf

||| Spans checked from their written members are written as them.
0 spansWritten : (nodes, files, i : Nat) -> (prev : Lookup Nat) -> (rs : List RawSpan) -> (ss : List (NodeSpan nodes files))
              -> spanList nodes files i prev rs = Holds ss
              -> map Grizzle.Desc.Encode.nodeSpanJson ss = encodeOutList Grizzle.Desc.Spec.encodeKnot (SObj Grizzle.Desc.Decode.rawSpanObj) rs
spansWritten nodes files i prev [] [] Refl = Refl
spansWritten nodes files i prev (MkRawSpan c f l n :: rest) ss prf with (checkBool (n.value < nodes))
  spansWritten nodes files i prev (MkRawSpan c f l n :: rest) ss prf | IsFalse _ = absurd prf
  spansWritten nodes files i prev (MkRawSpan c f l n :: rest) ss prf | IsTrue nb with (checkBool (f.value < files))
    spansWritten nodes files i prev (MkRawSpan c f l n :: rest) ss prf | IsTrue nb | IsFalse _ = absurd prf
    spansWritten nodes files i prev (MkRawSpan c f l n :: rest) ss prf | IsTrue nb | IsTrue fb with (spanFollows prev n.value)
      spansWritten nodes files i prev (MkRawSpan c f l n :: rest) ss prf | IsTrue nb | IsTrue fb | False = absurd prf
      spansWritten nodes files i prev (MkRawSpan c f l n :: rest) ss prf | IsTrue nb | IsTrue fb | True with (spanList nodes files (S i) (Found n.value) rest) proof more
        spansWritten nodes files i prev (MkRawSpan c f l n :: rest) _ Refl | IsTrue nb | IsTrue fb | True | Holds ss' =
          cong (encodeOut Grizzle.Desc.Spec.encodeKnot (SObj Grizzle.Desc.Decode.rawSpanObj) (MkRawSpan c f l n) ::)
               (spansWritten nodes files (S i) (Found n.value) rest ss' more)
        spansWritten nodes files i prev (MkRawSpan c f l n :: rest) ss prf | IsTrue nb | IsTrue fb | True | Fails _ _ = absurd prf

||| The files as their set's writer writes them.
0 fileNodesOut : (fs : List ProjectPath) -> fileNodes fs = encodeOutList Grizzle.Desc.Spec.encodeKnot (SLeaf LProjectPath) fs
fileNodesOut [] = Refl
fileNodesOut (f :: fs) = cong (JString f.text ::) (fileNodesOut fs)

||| A span table's files and spans, as read, written back.
0 spansOfWritten : PrimLaws -> (nodes : Nat) -> (h : Here) -> (fs, ss : Json) -> (files : List ProjectPath)
                -> decode KnotArms Grizzle.Desc.Spec.knotShape {v = Outer} (SList Set (SLeaf LProjectPath)) (AtKey "files" :: h) fs = Got files
                -> (raws : List RawSpan) -> decode KnotArms Grizzle.Desc.Spec.knotShape (SList Sequence (SObj Grizzle.Desc.Decode.rawSpanObj)) (AtKey "spans" :: h) ss = Got raws
                -> (t : SpanTable nodes) -> spansOf nodes h files raws = Holds t
                -> Encode.spanTable t = JObject [("files", fs), ("spans", ss)]
spansOfWritten l nodes h (JArray fjs) (JArray sjs) files fg raws rg t prf with (spanList nodes (length files) 0 Missing raws) proof e
  spansOfWritten l nodes h (JArray fjs) (JArray sjs) files fg raws rg t prf | Fails _ _ = absurd prf
  spansOfWritten l nodes h (JArray fjs) (JArray sjs) files fg raws rg t prf | Holds spans with (checkBool (ascendingFrom AtFirst (fileNodes files)))
    spansOfWritten l nodes h (JArray fjs) (JArray sjs) files fg raws rg _ Refl | Holds spans | IsTrue ordered =
      let (fileEq, _) = canonSetOut l (SLeaf LProjectPath) (AtKey "files" :: h) 0 AtFirst fjs files fg
          rawEq = canonSeqOut l (SObj Grizzle.Desc.Decode.rawSpanObj) (AtKey "spans" :: h) 0 sjs raws rg in
      trans (spanTableAs _) $ cong2 (\a, b => JObject [("files", JArray a), ("spans", JArray b)]) (trans (fileNodesOut files) fileEq)
            (trans (spansWritten nodes (length files) 0 Missing raws spans e) rawEq)
    spansOfWritten l nodes h (JArray fjs) (JArray sjs) files fg raws rg t prf | Holds spans | IsFalse _ = absurd prf
spansOfWritten l nodes h (JArray _) (JObject _) _ _ _ rg _ _ = absurd rg
spansOfWritten l nodes h (JArray _) (JString _) _ _ _ rg _ _ = absurd rg
spansOfWritten l nodes h (JArray _) (JInt _) _ _ _ rg _ _ = absurd rg
spansOfWritten l nodes h (JArray _) (JBool _) _ _ _ rg _ _ = absurd rg
spansOfWritten l nodes h (JObject _) _ _ fg _ _ _ _ = absurd fg
spansOfWritten l nodes h (JString _) _ _ fg _ _ _ _ = absurd fg
spansOfWritten l nodes h (JInt _) _ _ fg _ _ _ _ = absurd fg
spansOfWritten l nodes h (JBool _) _ _ fg _ _ _ _ = absurd fg

||| A span table the reader read is written as it was read.
0 spanTableWritten : PrimLaws -> (nodes : Nat) -> (h : Here) -> (j : Json) -> (t : SpanTable nodes) -> Decode.spanTable nodes h j = Holds t
                  -> Encode.spanTable t = j
spanTableWritten l nodes h (JObject [(k1, fs), (k2, ss)]) t prf with (k1 == "files") proof e1
  spanTableWritten l nodes h (JObject [(k1, fs), (k2, ss)]) t prf | True with (k2 == "spans") proof e2
    spanTableWritten l nodes h (JObject [(k1, fs), (k2, ss)]) t prf | True | True =
      let MkBoundHolds files filesHold rest = bindHolds (fromReading (decode KnotArms Grizzle.Desc.Spec.knotShape {v = Outer} (SList Set (SLeaf LProjectPath)) (AtKey "files" :: h) fs)) _ prf
          MkBoundHolds raws rawsHold built = bindHolds (fromReading (decode KnotArms Grizzle.Desc.Spec.knotShape (SList Sequence (SObj Grizzle.Desc.Decode.rawSpanObj)) (AtKey "spans" :: h) ss)) _ rest in
      rewrite l.textEq k1 "files" e1 in rewrite l.textEq k2 "spans" e2 in
      spansOfWritten l nodes h fs ss files (readingHolds _ filesHold) raws (readingHolds _ rawsHold) t built
    spanTableWritten l nodes h (JObject [(k1, fs), (k2, ss)]) t prf | True | False = absurd prf
  spanTableWritten l nodes h (JObject [(k1, fs), (k2, ss)]) t prf | False = absurd prf
spanTableWritten l nodes h (JObject []) t prf = absurd prf
spanTableWritten l nodes h (JObject [(_, _)]) t prf = absurd prf
spanTableWritten l nodes h (JObject ((_, _) :: (_, _) :: (_, _) :: _)) t prf = absurd prf
spanTableWritten l nodes h (JArray _) t prf = absurd prf
spanTableWritten l nodes h (JString _) t prf = absurd prf
spanTableWritten l nodes h (JInt _) t prf = absurd prf
spanTableWritten l nodes h (JBool _) t prf = absurd prf

------------------------------------------------------------------------------------------------------------------------
-- The layers
------------------------------------------------------------------------------------------------------------------------

0 boolUip : (p, q : b = True) -> p = q
boolUip Refl Refl = Refl

0 nameExt : (a, b : Name) -> a.text = b.text -> a = b
nameExt (MkName t p) (MkName t q) Refl = rewrite boolUip p q in Refl

||| A sealed stack is written as its top's name, its layers, and its pgSchema layout.
0 sealedRawWith : (st : Stack (S n)) -> (pg : PgSchemaLayout) -> (r : Lookup LayerFault) -> (p : firstLayerFault st = r)
               -> (rp : Lookup LayerFault) -> (qp : pgSchemaFault st pg = rp)
               -> (rs : stackInOrder (itemsOf st) = Right (n ** st)) -> (d : SemanticDesc)
               -> sealOfWith st pg r p rp qp rs = Holds d
               -> (pgLayout d = pg, (rootLayer d).name = topName st, neToList (layerList d) = stackItems st)
sealedRawWith (st :< top) pg Missing p Missing qp rs _ Refl = (Refl, Refl, aboveItems st top.schema [])
sealedRawWith st pg (Found f) p rp qp rs d prf = absurd prf
sealedRawWith st pg Missing p (Found f) qp rs d prf = absurd prf

0 rawEta : (r : RawDesc) -> r = MkRawDesc r.root r.schemas
rawEta (MkRawDesc _ _) = Refl

0 mappedRawEta : (r : MappedRawDesc) -> r = MkMappedRawDesc r.pgSchemas r.root r.schemas
mappedRawEta (MkMappedRawDesc _ _ _) = Refl

||| A description the reader stacked is written as it was read.
0 stackedRaw : PrimLaws -> (raw : RawDesc) -> (d : SemanticDesc) -> stackDesc raw = Holds d -> toRawForm d = RawOwn raw
stackedRaw l (MkRawDesc root ss) d prf with (stackInOrder ss) proof e
  stackedRaw l (MkRawDesc root ss) d prf | Left _ = absurd prf
  stackedRaw l (MkRawDesc root ss) d prf | Right (n ** st) with ((topName st).text == root.text) proof et
    stackedRaw l (MkRawDesc root ss) d prf | Right (n ** st) | False = absurd prf
    stackedRaw l (MkRawDesc root ss) d prf | Right (n ** st) | True =
      let (pgIs, rootIs, itemsAre) = sealedRawWith st OwnPgSchemas (firstLayerFault st) Refl Missing Refl _ d prf
          sameRoot = trans rootIs (nameExt (topName st) root (l.textEq _ _ et))
          sameLayers = neListEq (layerList d) ss (trans itemsAre (inOrderItems ss n st e)) in
      unfold d pgIs sameRoot sameLayers
      where
        0 unfold : (x : SemanticDesc) -> pgLayout x = OwnPgSchemas -> (rootLayer x).name = root -> layerList x = ss
                -> toRawForm x = RawOwn (MkRawDesc root ss)
        unfold (MkSemanticDesc (_ :< top) OwnPgSchemas _ _ _) Refl rEq lEq =
          rewrite rEq in rewrite lEq in Refl
        unfold (MkSemanticDesc _ (MappedPgSchemas _) _ _ _) pgEq _ _ = case pgEq of Refl impossible

0 stackedMappedRaw : PrimLaws -> (raw : MappedRawDesc) -> (d : SemanticDesc) -> stackDescMapped raw = Holds d -> toRawForm d = RawMapped raw
stackedMappedRaw l (MkMappedRawDesc bs root ss) d prf with (stackInOrder ss) proof e
  stackedMappedRaw l (MkMappedRawDesc bs root ss) d prf | Left _ = absurd prf
  stackedMappedRaw l (MkMappedRawDesc bs root ss) d prf | Right (n ** st) with ((topName st).text == root.text) proof et
    stackedMappedRaw l (MkMappedRawDesc bs root ss) d prf | Right (n ** st) | False = absurd prf
    stackedMappedRaw l (MkMappedRawDesc bs root ss) d prf | Right (n ** st) | True =
      let (pgIs, rootIs, itemsAre) = sealedRawWith st (MappedPgSchemas bs) (firstLayerFault st) Refl (pgSchemaFault st (MappedPgSchemas bs)) Refl _ d prf
          sameRoot = trans rootIs (nameExt (topName st) root (l.textEq _ _ et))
          sameLayers = neListEq (layerList d) ss (trans itemsAre (inOrderItems ss n st e)) in
      unfold d pgIs sameRoot sameLayers
      where
        0 unfold : (x : SemanticDesc) -> pgLayout x = MappedPgSchemas bs -> (rootLayer x).name = root -> layerList x = ss
                -> toRawForm x = RawMapped (MkMappedRawDesc bs root ss)
        unfold (MkSemanticDesc (_ :< top) (MappedPgSchemas bs') _ _ _) pgEq rEq lEq =
          case pgEq of
            Refl => rewrite rEq in rewrite lEq in Refl
        unfold (MkSemanticDesc _ OwnPgSchemas _ _ _) pgEq _ _ = case pgEq of Refl impossible

0 stackedRawForm : PrimLaws -> (raw : RawDescForm) -> (d : SemanticDesc) -> stackDescForm raw = Holds d -> toRawForm d = raw
stackedRawForm l (RawOwn r) d prf = stackedRaw l r d prf
stackedRawForm l (RawMapped r) d prf = stackedMappedRaw l r d prf

0 mapCHolds : (f : a -> b) -> (r : Checked a) -> mapC f r = Holds y -> (x : a ** (r = Holds x, f x = y))
mapCHolds f (Holds x) Refl = (x ** (Refl, Refl))
mapCHolds f (Fails _ _) prf = absurd prf

0 readDescFormWritten : PrimLaws -> (h : Here) -> (j : Json) -> (raw : RawDescForm)
                     -> readDescForm h j = Holds raw -> encodeRawForm raw = j
readDescFormWritten l h (JObject ((k, v) :: rest)) raw prf with (k == "pgSchemas")
  readDescFormWritten l h (JObject ((k, v) :: rest)) raw prf | True =
    let (mr ** (mrHold0, eq)) = mapCHolds RawMapped (readObj Grizzle.Desc.Spec.mappedDescriptionObj h (JObject ((k, v) :: rest))) prf
        mrHold = trans (sym (readObjIs Grizzle.Desc.Spec.mappedDescriptionObj h (JObject ((k, v) :: rest)))) mrHold0 in
    rewrite sym eq in
    canonOut l (SObj Grizzle.Desc.Spec.mappedDescriptionObj) h (JObject ((k, v) :: rest)) mr (readingHolds _ mrHold)
  readDescFormWritten l h (JObject ((k, v) :: rest)) raw prf | False =
    let (r ** (rHold0, eq)) = mapCHolds RawOwn (readObj Grizzle.Desc.Spec.descriptionObj h (JObject ((k, v) :: rest))) prf
        rHold = trans (sym (readObjIs Grizzle.Desc.Spec.descriptionObj h (JObject ((k, v) :: rest)))) rHold0 in
    rewrite sym eq in
    canonOut l (SObj Grizzle.Desc.Spec.descriptionObj) h (JObject ((k, v) :: rest)) r (readingHolds _ rHold)
readDescFormWritten l h (JObject []) raw prf =
  let (r ** (rHold0, eq)) = mapCHolds RawOwn (readObj Grizzle.Desc.Spec.descriptionObj h (JObject [])) prf
      rHold = trans (sym (readObjIs Grizzle.Desc.Spec.descriptionObj h (JObject []))) rHold0 in
  rewrite sym eq in canonOut l (SObj Grizzle.Desc.Spec.descriptionObj) h (JObject []) r (readingHolds _ rHold)
readDescFormWritten l h (JArray xs) raw prf =
  let (r ** (rHold0, eq)) = mapCHolds RawOwn (readObj Grizzle.Desc.Spec.descriptionObj h (JArray xs)) prf
      rHold = trans (sym (readObjIs Grizzle.Desc.Spec.descriptionObj h (JArray xs))) rHold0 in
  rewrite sym eq in canonOut l (SObj Grizzle.Desc.Spec.descriptionObj) h (JArray xs) r (readingHolds _ rHold)
readDescFormWritten l h (JString s) raw prf =
  let (r ** (rHold0, eq)) = mapCHolds RawOwn (readObj Grizzle.Desc.Spec.descriptionObj h (JString s)) prf
      rHold = trans (sym (readObjIs Grizzle.Desc.Spec.descriptionObj h (JString s))) rHold0 in
  rewrite sym eq in canonOut l (SObj Grizzle.Desc.Spec.descriptionObj) h (JString s) r (readingHolds _ rHold)
readDescFormWritten l h (JInt n) raw prf =
  let (r ** (rHold0, eq)) = mapCHolds RawOwn (readObj Grizzle.Desc.Spec.descriptionObj h (JInt n)) prf
      rHold = trans (sym (readObjIs Grizzle.Desc.Spec.descriptionObj h (JInt n))) rHold0 in
  rewrite sym eq in canonOut l (SObj Grizzle.Desc.Spec.descriptionObj) h (JInt n) r (readingHolds _ rHold)
readDescFormWritten l h (JBool b) raw prf =
  let (r ** (rHold0, eq)) = mapCHolds RawOwn (readObj Grizzle.Desc.Spec.descriptionObj h (JBool b)) prf
      rHold = trans (sym (readObjIs Grizzle.Desc.Spec.descriptionObj h (JBool b))) rHold0 in
  rewrite sym eq in canonOut l (SObj Grizzle.Desc.Spec.descriptionObj) h (JBool b) r (readingHolds _ rHold)

||| The compile input's members, as read, written back (its format and version members as they were).
public export
record MembersWritten (ms : List JsonMember) (i : CompileInput) where
  constructor MkMembersWritten
  formatJson : Json
  versionJson : Json
  members : ms = [ ("description", encodeDescJson i.description), ("emit", emitMap i.emit), ("format", formatJson)
                 , ("spans", Encode.spanTable i.spans), ("version", versionJson) ]

0 inputWritten : PrimLaws -> (ms : List JsonMember) -> (i : CompileInput) -> input ms = Holds i -> MembersWritten ms i
inputWritten l [(k1, dj), (k2, ej), (k3, fj), (k4, sj), (k5, vj)] i prf
  with (andB (k1 == "description") (andB (k2 == "emit") (andB (k3 == "format") (andB (k4 == "spans") (k5 == "version"))))) proof keys
  inputWritten l [(k1, dj), (k2, ej), (k3, fj), (k4, sj), (k5, vj)] i prf | True =
    let MkBoundHolds raw rawHold rest = bindHolds (readDescForm [AtKey descriptionMember] dj) _ prf
        MkBoundHolds e eHold0 rest' = bindHolds (readObj Grizzle.Desc.Spec.emitMapObj [AtKey "emit"] ej) _ rest
        eHold = trans (sym (readObjIs Grizzle.Desc.Spec.emitMapObj [AtKey "emit"] ej)) eHold0
        MkBoundHolds d dHold rest'' = bindHolds (stackDescForm raw) _ rest'
        MkBoundHolds t tHold built = bindHolds (spanTable (descNodes d) [AtKey "spans"] sj) _ rest''
        iIs = holdsInjective built
        rawWritten = readDescFormWritten l [AtKey descriptionMember] dj raw rawHold
        dWritten = trans (descAs d) (trans (cong encodeRawForm (stackedRawForm l raw d dHold)) rawWritten)
        eWritten = canonOut l (SObj Grizzle.Desc.Spec.emitMapObj) [AtKey "emit"] ej e (readingHolds _ eHold)
        tWritten = spanTableWritten l (descNodes d) [AtKey "spans"] sj t tHold
        k1Is = l.textEq k1 "description" (andBLeft keys)
        k2Is = l.textEq k2 "emit" (andBLeft (andBRight keys))
        k3Is = l.textEq k3 "format" (andBLeft (andBRight (andBRight keys)))
        k4Is = l.textEq k4 "spans" (andBLeft (andBRight (andBRight (andBRight keys))))
        k5Is = l.textEq k5 "version" (andBRight (andBRight (andBRight (andBRight keys)))) in
    replace {p = MembersWritten [(k1, dj), (k2, ej), (k3, fj), (k4, sj), (k5, vj)]} iIs
      (the (MembersWritten [(k1, dj), (k2, ej), (k3, fj), (k4, sj), (k5, vj)] (MkCompileInput d t e)) $ MkMembersWritten fj vj
        (rewrite k1Is in rewrite k2Is in rewrite k3Is in rewrite k4Is in rewrite k5Is in
         rewrite dWritten in rewrite trans (emitAs e) eWritten in rewrite tWritten in Refl))
  inputWritten l [(k1, dj), (k2, ej), (k3, fj), (k4, sj), (k5, vj)] i prf | False = absurd prf
inputWritten l [] i prf = absurd prf
inputWritten l [(_, _)] i prf = absurd prf
inputWritten l [(_, _), (_, _)] i prf = absurd prf
inputWritten l [(_, _), (_, _), (_, _)] i prf = absurd prf
inputWritten l [(_, _), (_, _), (_, _), (_, _)] i prf = absurd prf
inputWritten l ((_, _) :: (_, _) :: (_, _) :: (_, _) :: (_, _) :: (_, _) :: _) i prf = absurd prf

decodedInjective : Decoded x = Decoded y -> x = y
decodedInjective Refl = Refl

Uninhabited (NotDecoded u = Decoded i) where
  uninhabited Refl impossible

||| The format and version members of a compile input whose members are known.
0 envelope : (ms : List JsonMember) -> (i : CompileInput) -> (w : MembersWritten ms i)
          -> (memberNamed "format" ms = Found w.formatJson, memberNamed "version" ms = Found w.versionJson)
envelope ms i (MkMembersWritten fj vj members) = rewrite members in (Refl, Refl)

||| Canonicality: a compile input the reader reads is written back as exactly the value it was read from. So the
||| reader needs no write-back to hold the canonical form, and every accepted text is its value's one text.
export
0 canonical : PrimLaws -> (j : Json) -> (i : CompileInput) -> decodeDesc j = Decoded i -> encodeInputJson i = j
canonical l (JObject ms) i prf with (memberNamed "format" ms) proof ef
  canonical l (JObject ms) i prf | Found (JString f) with (f /= formatName) proof nf
    canonical l (JObject ms) i prf | Found (JString f) | False with (memberNamed "version" ms) proof ev
      canonical l (JObject ms) i prf | Found (JString f) | False | Found (JInt n) with (isSafeInteger n)
        canonical l (JObject ms) i prf | Found (JString f) | False | Found (JInt n) | True with (n /= formatVersion) proof nv
          canonical l (JObject ms) i prf | Found (JString f) | False | Found (JInt n) | True | False with (input ms) proof ip
            canonical l (JObject ms) i prf | Found (JString f) | False | Found (JInt n) | True | False | Holds i0 =
              let w = inputWritten l ms i0 ip
                  (fm, vm) = envelope ms i0 w
                  fIs = trans (foundInjective (trans (sym fm) ef)) (cong JString (notEqual l f formatName nf))
                  vIs = trans (foundInjective (trans (sym vm) ev)) (cong JInt (notEqualInteger l n formatVersion nv)) in
              rewrite sym (decodedInjective prf) in
              trans (inputAs i0)
                    (trans (cong2 (\a, b => JObject [ ("description", encodeDescJson i0.description), ("emit", emitMap i0.emit), ("format", a)
                                                     , ("spans", Encode.spanTable i0.spans), ("version", b) ])
                                  (sym fIs) (sym vIs))
                           (cong JObject (sym w.members)))
            canonical l (JObject ms) i prf | Found (JString f) | False | Found (JInt n) | True | False | Fails p e = void (refusedIsNot {p} {f = e} prf)
          canonical l (JObject ms) i prf | Found (JString f) | False | Found (JInt n) | True | True = void (refusedIsNot prf)
        canonical l (JObject ms) i prf | Found (JString f) | False | Found (JInt n) | False = void (refusedIsNot prf)
      canonical l (JObject ms) i prf | Found (JString f) | False | Found (JObject _) = void (refusedIsNot prf)
      canonical l (JObject ms) i prf | Found (JString f) | False | Found (JArray _) = void (refusedIsNot prf)
      canonical l (JObject ms) i prf | Found (JString f) | False | Found (JString _) = void (refusedIsNot prf)
      canonical l (JObject ms) i prf | Found (JString f) | False | Found (JBool _) = void (refusedIsNot prf)
      canonical l (JObject ms) i prf | Found (JString f) | False | Missing = void (refusedIsNot prf)
    canonical l (JObject ms) i prf | Found (JString f) | True = void (refusedIsNot prf)
  canonical l (JObject ms) i prf | Found (JObject _) = void (refusedIsNot prf)
  canonical l (JObject ms) i prf | Found (JArray _) = void (refusedIsNot prf)
  canonical l (JObject ms) i prf | Found (JInt _) = void (refusedIsNot prf)
  canonical l (JObject ms) i prf | Found (JBool _) = void (refusedIsNot prf)
  canonical l (JObject ms) i prf | Missing = void (refusedIsNot prf)
canonical l (JArray _) i prf = void (refusedIsNot prf)
canonical l (JString _) i prf = void (refusedIsNot prf)
canonical l (JInt _) i prf = void (refusedIsNot prf)
canonical l (JBool _) i prf = void (refusedIsNot prf)

||| The round trip on every value the reader produces: decode . encode = id there, since the value's text is the very
||| text it was read from. (That every value of the AST encodes to a text the reader accepts, sets aside, is the
||| acceptance theorem, not stated here.)
export
0 roundTrip : PrimLaws -> (j : Json) -> (i : CompileInput) -> decodeDesc j = Decoded i -> decodeDesc (encodeInputJson i) = Decoded i
roundTrip l j i prf = rewrite canonical l j i prf in prf

------------------------------------------------------------------------------------------------------------------------
-- Acceptance: every value is written as a node the reader reads
------------------------------------------------------------------------------------------------------------------------

||| A reading that succeeded, with its value.
public export
0 IsGot : {0 a : Type} -> Reading a -> Type
IsGot {a} r = (y : a ** r = Got y)

0 natFromGot : (h : Here) -> (v : Nat) -> isSafeNat v = True -> IsGot (natFrom h v)
natFromGot h v p with (checkBool (isSafeNat v))
  natFromGot h v p | IsTrue q = (MkSafeNat v q ** Refl)
  natFromGot h v p | IsFalse q = absurd (trans (sym p) q)


mutual
  ||| Names ascending after `prev`, written, are read.
  0 acceptNames : PrimLaws -> (h : Here) -> (i : Nat) -> (prev : Name) -> (ns : List Name)
               -> keysAscend (nameKeys (prev :: ns)) = True -> IsGot (decodeNames h i prev (map (\n => JString n.text) ns))
  acceptNames l h i prev [] _ = (_ ** Refl)
  acceptNames l h i prev (MkName t p :: ns) asc with (checkBool (isNameText t))
    acceptNames l h i prev (MkName t p :: ns) asc | IsTrue q =
      acceptStep l h i prev (MkName t q) ns (keyOrder (nameKey prev) (keyOf (unpack t))) Refl (ascendHead (nameKey prev) (keyOf (unpack t)) (nameKeys ns) asc)
        (ascendTail (nameKey prev) (keyOf (unpack t)) (nameKeys ns) asc)
    acceptNames l h i prev (MkName t p :: ns) asc | IsFalse q = absurd (trans (sym p) q)

  0 acceptStep : PrimLaws -> (h : Here) -> (i : Nat) -> (prev, n : Name) -> (ns : List Name) -> (o : Ordering)
              -> (e : keyOrder (nameKey prev) (nameKey n) = o) -> keyOrder (nameKey prev) (nameKey n) = LT -> keysAscend (nameKeys (n :: ns)) = True
              -> IsGot (nameStep h i prev n o e (map (\n => JString n.text) ns))
  acceptStep l h i prev n ns LT e _ asc = let r = acceptNames l h (S i) n ns asc in (_ ** rewrite r.snd in Refl)
  acceptStep l h i prev n ns EQ e lt asc = void (orderNot (trans (sym e) lt))
    where
      orderNot : Prelude.EQ = Prelude.LT -> Void
      orderNot Refl impossible
  acceptStep l h i prev n ns GT e lt asc = void (orderNot (trans (sym e) lt))
    where
      orderNot : Prelude.GT = Prelude.LT -> Void
      orderNot Refl impossible
||| Well-formed bytes are read as a document.
0 documentGot : (b : Bytes) -> isUtf8 b = True -> (d : Document ** documentOf b = Right d)
documentGot b p with (checkBool (isUtf8 b))
  documentGot b p | IsTrue q = (MkDocument b q ** Refl)
  documentGot b p | IsFalse q = absurd (trans (sym p) q)

||| A leaf's every value is written as a node its leaf reads.
export
0 acceptLeaf : PrimLaws -> (lf : Leaf a) -> (x : a) -> (h : Here) -> IsGot (decodeLeaf lf h (encodeLeaf lf x))
acceptLeaf l LText s h = (s ** Refl)
acceptLeaf l LName (MkName t p) h with (checkBool (isNameText t))
  acceptLeaf l LName (MkName t p) h | IsTrue q = (MkName t q ** Refl)
  acceptLeaf l LName (MkName t p) h | IsFalse q = absurd (trans (sym p) q)
acceptLeaf l LSafeInt (MkSafeInt v p) h with (checkBool (isSafeInteger v))
  acceptLeaf l LSafeInt (MkSafeInt v p) h | IsTrue q = (MkSafeInt v q ** Refl)
  acceptLeaf l LSafeInt (MkSafeInt v p) h | IsFalse q = absurd (trans (sym p) q)
acceptLeaf l LPositive (MkPositiveInt v p) h with (checkBool (isPositiveSafe v))
  acceptLeaf l LPositive (MkPositiveInt v p) h | IsTrue q = (MkPositiveInt v q ** Refl)
  acceptLeaf l LPositive (MkPositiveInt v p) h | IsFalse q = absurd (trans (sym p) q)
acceptLeaf l LSafeNat (MkSafeNat v p) h =
  rewrite l.natSafe v p in rewrite l.natNotNegative v in rewrite l.natBack v in natFromGot h v p
acceptLeaf l LBool b h = (b ** Refl)
acceptLeaf l (LWord w) x h = rewrite w.roundTrip x in (x ** Refl)
acceptLeaf l LIntegerText (MkIntegerText t p) h with (checkBool (isIntegerText t))
  acceptLeaf l LIntegerText (MkIntegerText t p) h | IsTrue q = (MkIntegerText t q ** Refl)
  acceptLeaf l LIntegerText (MkIntegerText t p) h | IsFalse q = absurd (trans (sym p) q)
acceptLeaf l LDecimalText (MkDecimalText t p) h with (checkBool (isDecimalText t))
  acceptLeaf l LDecimalText (MkDecimalText t p) h | IsTrue q = (MkDecimalText t q ** Refl)
  acceptLeaf l LDecimalText (MkDecimalText t p) h | IsFalse q = absurd (trans (sym p) q)
acceptLeaf l LProjectPath (MkProjectPath t p) h with (checkBool (isProjectPath t))
  acceptLeaf l LProjectPath (MkProjectPath t p) h | IsTrue q = (MkProjectPath t q ** Refl)
  acceptLeaf l LProjectPath (MkProjectPath t p) h | IsFalse q = absurd (trans (sym p) q)
acceptLeaf l LDigest d h = rewrite l.digestRoundTrip d in rewrite l.textRefl (digestHex d) in (d ** Refl)
acceptLeaf l LPatternFlags (MkPatternFlags False) h = (MkPatternFlags False ** Refl)
acceptLeaf l LPatternFlags (MkPatternFlags True) h = (MkPatternFlags True ** Refl)
acceptLeaf l LSeparator (MkSeparator t p) h with (checkBool (isSeparator t))
  acceptLeaf l LSeparator (MkSeparator t p) h | IsTrue q = (MkSeparator t q ** Refl)
  acceptLeaf l LSeparator (MkSeparator t p) h | IsFalse q = absurd (trans (sym p) q)
acceptLeaf l LDocument (MkDocument b p) h =
  rewrite l.base64RoundTrip b in
  rewrite l.textRefl (pack (asciiChars (base64 b))) in let (d ** e) = documentGot b p in rewrite e in (d ** Refl)
acceptLeaf l LPgText (MkPgText t p) h with (checkBool (hasNul t))
  acceptLeaf l LPgText (MkPgText t p) h | IsFalse q = (MkPgText t q ** Refl)
  acceptLeaf l LPgText (MkPgText t p) h | IsTrue q = absurd (trans (sym p) q)
acceptLeaf l LWording (MkWording t p) h with (checkBool (isWording t))
  acceptLeaf l LWording (MkWording t p) h | IsTrue q = (MkWording t q ** Refl)
  acceptLeaf l LWording (MkWording t p) h | IsFalse q = absurd (trans (sym p) q)
acceptLeaf l LPatternSource (MkPatternSource t p) h with (checkBool (isSourceText t))
  acceptLeaf l LPatternSource (MkPatternSource t p) h | IsTrue q = (MkPatternSource t q ** Refl)
  acceptLeaf l LPatternSource (MkPatternSource t p) h | IsFalse q = absurd (trans (sym p) q)
acceptLeaf l LNameSet (MkNameSet [] _) h = (_ ** Refl)
acceptLeaf l LNameSet (MkNameSet (MkName t p :: ns) asc) h with (checkBool (isNameText t))
  acceptLeaf l LNameSet (MkNameSet (MkName t p :: ns) asc) h | IsTrue q =
    let r = acceptNames l h 1 (MkName t q) ns asc in (_ ** rewrite r.snd in Refl)
  acceptLeaf l LNameSet (MkNameSet (MkName t p :: ns) asc) h | IsFalse q = absurd (trans (sym p) q)

||| The reader of a spec, its knots read through their shapes.
public export
readIn : Spec v a -> Here -> Json -> Reading a
readIn = decode KnotArms Grizzle.Desc.Spec.knotShape

||| Every element of a list satisfies `p`.
public export
data Every : (0 p : a -> Type) -> List a -> Type where
  ENil : Every p []
  ECons : {0 xs : List a} -> p x -> Every p xs -> Every p (x :: xs)

||| A reading that succeeded with a value satisfying `p`.
public export
0 GotP : {0 a : Type} -> (a -> Type) -> Reading a -> Type
GotP p r = (y : a ** (r = Got y, p y))

||| A node every path reads under a spec, to a value satisfying `p`.
public export
0 AcceptsP : {0 a : Type} -> Spec v a -> (a -> Type) -> Json -> Type
AcceptsP s p j = (h : Here) -> GotP p (readIn s h j)

||| A node every path reads under a spec.
public export
0 Accepts : {0 a : Type} -> Spec v a -> Json -> Type
Accepts s j = (h : Here) -> IsGot (readIn s h j)

||| Every value satisfies the trivial predicate: acceptance is acceptance of `()`.
0 plain : {s : Spec v a} -> Accepts s j -> AcceptsP s (\_ => ()) j
plain f h = let r = f h in (r.fst ** (r.snd, ()))

||| Nodes each read under a spec, to values satisfying `p`.
public export
data AllAccept : {a : Type} -> Spec v a -> (a -> Type) -> List Json -> Type where
  AccNil : AllAccept s p []
  AccCons : AcceptsP s p j -> AllAccept s p js -> AllAccept s p (j :: js)

0 acceptAt : AllAccept s p js -> Elem j js -> AcceptsP s p j
acceptAt (AccCons acc _) Here = acc
acceptAt (AccCons _ rest) (There e) = acceptAt rest e

||| A sequence of nodes each read is read, each value satisfying `p`.
0 seqAccept : (s : Spec v a) -> (js : List Json) -> AllAccept s p js -> (h : Here) -> (i : Nat)
           -> GotP (Every p) (decodeSeq KnotArms Grizzle.Desc.Spec.knotShape s h i js)
seqAccept s [] AccNil h i = ([] ** (Refl, ENil))
seqAccept s (j :: js) (AccCons acc rest) h i =
  let r = acc (AtIndex i :: h)
      q = seqAccept s js rest h (S i) in
  (r.fst :: q.fst ** (rewrite Builtin.fst r.snd in rewrite Builtin.fst q.snd in Refl, ECons (Builtin.snd r.snd) (Builtin.snd q.snd)))

||| A sequence read holds as many values as nodes.
0 seqLength : (s : Spec v a) -> (h : Here) -> (i : Nat) -> (js : List Json) -> (ys : List a)
           -> decodeSeq KnotArms Grizzle.Desc.Spec.knotShape s h i js = Got ys -> length ys = length js
seqLength s h i [] [] Refl = Refl
seqLength s h i (j :: js) ys prf =
  let MkBoundGot y got rest = bindGot (decode KnotArms Grizzle.Desc.Spec.knotShape s (AtIndex i :: h) j) (\y => mapR (y ::) (decodeSeq KnotArms Grizzle.Desc.Spec.knotShape s h (S i) js)) prf
      (ys' ** (seqGot, same)) = mapGot (decodeSeq KnotArms Grizzle.Desc.Spec.knotShape s h (S i) js) (y ::) rest in
  rewrite sym same in cong S (seqLength s h (S i) js ys' seqGot)

0 stepOk : (prev : SetPlace) -> (j : Json) -> (js : List Json) -> ascendingFrom prev (j :: js) = True -> (h : Here)
        -> (setStep prev h j = Got (), ascendingFrom (AfterNode j) js = True)
stepOk AtFirst j js asc h = (Refl, asc)
stepOk (AfterNode p) j js asc h with (compareCanonical p j)
  stepOk (AfterNode p) j js asc h | LT = (Refl, asc)
  stepOk (AfterNode p) j js asc h | EQ = absurd asc
  stepOk (AfterNode p) j js asc h | GT = absurd asc

||| Nodes in their one order, each read, are read as a set, each value satisfying `p`.
0 setAccept : (s : Spec v a) -> (prev : SetPlace) -> (js : List Json) -> ascendingFrom prev js = True -> AllAccept s p js
           -> (h : Here) -> (i : Nat) -> GotP (Every p) (decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h i prev js)
setAccept s prev [] _ AccNil h i = ([] ** (Refl, ENil))
setAccept s prev (j :: js) asc (AccCons acc rest) h i =
  let st = stepOk prev j js asc (AtIndex i :: h)
      r = acc (AtIndex i :: h)
      q = setAccept s (AfterNode j) js (Builtin.snd st) rest h (S i) in
  (r.fst :: q.fst ** (rewrite Builtin.fst st in rewrite Builtin.fst r.snd in rewrite Builtin.fst q.snd in Refl, ECons (Builtin.snd r.snd) (Builtin.snd q.snd)))

-- The set sort's output holds only its input's elements ----------------------------------------------------------------

mutual
  0 mergeElem : (cmp : k -> k -> Ordering) -> (xs, ys : List (k, v)) -> Elem p (merge cmp xs ys) -> Either (Elem p xs) (Elem p ys)
  mergeElem cmp [] ys e = Right e
  mergeElem cmp (x :: xs) ys e = mergeHeadElem cmp x xs ys e

  0 mergeHeadElem : (cmp : k -> k -> Ordering) -> (x : (k, v)) -> (xs, ys : List (k, v)) -> Elem p (mergeHead cmp x xs ys)
                 -> Either (Elem p (x :: xs)) (Elem p ys)
  mergeHeadElem cmp x xs [] e = Left e
  mergeHeadElem cmp x xs (y :: ys) e = mergeOnElem cmp (cmp (Builtin.fst x) (Builtin.fst y)) x xs y ys e

  0 mergeOnElem : (cmp : k -> k -> Ordering) -> (o : Ordering) -> (x : (k, v)) -> (xs : List (k, v)) -> (y : (k, v)) -> (ys : List (k, v))
               -> Elem p (mergeOn cmp o x xs y ys) -> Either (Elem p (x :: xs)) (Elem p (y :: ys))
  mergeOnElem cmp LT x xs y ys Here = Left Here
  mergeOnElem cmp LT x xs y ys (There e) = case mergeElem cmp xs (y :: ys) e of
    Left e' => Left (There e')
    Right e' => Right e'
  mergeOnElem cmp EQ x xs y ys Here = Left Here
  mergeOnElem cmp EQ x xs y ys (There e) = case mergeElem cmp xs ys e of
    Left e' => Left (There e')
    Right e' => Right (There e')
  mergeOnElem cmp GT x xs y ys Here = Right Here
  mergeOnElem cmp GT x xs y ys (There e) = case mergeHeadElem cmp x xs ys e of
    Left e' => Left e'
    Right e' => Right (There e')

||| An element in a run of a binary counter.
public export
data InDigits : (k, v) -> List (Digit k v) -> Type where
  InRun : Elem p r -> InDigits p (Run r :: ds)
  InLater : InDigits p ds -> InDigits p (d :: ds)

Uninhabited (InDigits p []) where
  uninhabited (InRun _) impossible
  uninhabited (InLater _) impossible

0 carryElem : (cmp : k -> k -> Ordering) -> (r : List (k, v)) -> (ds : List (Digit k v)) -> InDigits p (carry cmp r ds)
           -> Either (Elem p r) (InDigits p ds)
carryElem cmp r [] (InRun e) = Left e
carryElem cmp r [] (InLater x) = absurd x
carryElem cmp r (Empty :: ds) (InRun e) = Left e
carryElem cmp r (Empty :: ds) (InLater x) = Right (InLater x)
carryElem cmp r (Run o :: ds) (InLater x) = case carryElem cmp (merge cmp o r) ds x of
  Left e => case mergeElem cmp o r e of
    Left e' => Right (InRun e')
    Right e' => Left e'
  Right d => Right (InLater d)

0 collapseElem : (cmp : k -> k -> Ordering) -> (ds : List (Digit k v)) -> (acc : List (k, v)) -> Elem p (collapse cmp ds acc)
              -> Either (InDigits p ds) (Elem p acc)
collapseElem cmp [] acc e = Right e
collapseElem cmp (Empty :: ds) acc e = case collapseElem cmp ds acc e of
  Left d => Left (InLater d)
  Right a => Right a
collapseElem cmp (Run r :: ds) acc e = case collapseElem cmp ds (merge cmp r acc) e of
  Left d => Left (InLater d)
  Right m => case mergeElem cmp r acc m of
    Left e' => Left (InRun e')
    Right a => Right a

0 sortFromElem : (cmp : k -> k -> Ordering) -> (ys : List (k, v)) -> (ds : List (Digit k v)) -> Elem p (sortFrom cmp ys ds)
              -> Either (Elem p ys) (InDigits p ds)
sortFromElem cmp [] ds e = case collapseElem cmp ds [] e of
  Left d => Right d
  Right a => absurd a
sortFromElem cmp (y :: ys) ds e = case sortFromElem cmp ys (carry cmp [y] ds) e of
  Left e' => Left (There e')
  Right d => case carryElem cmp [y] ds d of
    Left Here => Left Here
    Left (There x) => absurd x
    Right d' => Right d'

||| Every element of a set's sorted output is an element of its input.
0 sortSetElem : (cmp : k -> k -> Ordering) -> (xs : List (k, v)) -> Elem p (sortSet cmp xs) -> Elem p xs
sortSetElem cmp xs e = case sortFromElem cmp xs [] e of
  Left e' => e'
  Right d => absurd d

0 dupElem : (js : List Json) -> Elem p (map (\j => (j, j)) js) -> (Builtin.fst p = Builtin.snd p, Elem (Builtin.snd p) js)
dupElem [] e = absurd e
dupElem (j :: js) Here = (Refl, Here)
dupElem (j :: js) (There e) = let r = dupElem js e in (Builtin.fst r, There (Builtin.snd r))

0 sortedAccept : (out : List (Json, k)) -> ((q : (Json, k)) -> Elem q out -> Elem (Builtin.fst q) js)
              -> AllAccept s p js -> AllAccept s p (map Builtin.fst out)
sortedAccept [] f all = AccNil
sortedAccept (q :: qs) f all = AccCons (acceptAt all (f q Here)) (sortedAccept qs (\r, e => f r (There e)) all)

0 stepAsc : (a, b : Json) -> (bs : List Json) -> compareCanonical a b = LT -> ascendingFrom (AfterNode b) bs = True
         -> ascendingFrom (AfterNode a) (b :: bs) = True
stepAsc a b bs c rest with (compareCanonical a b)
  stepAsc a b bs c rest | LT = rest
  stepAsc a b bs c rest | EQ = case c of Refl impossible
  stepAsc a b bs c rest | GT = case c of Refl impossible

0 ascendsFrom : (x : (Json, k)) -> (ps : List (Json, k)) -> Ascending Grizzle.Json.compareCanonical (x :: ps)
             -> ascendingFrom (AfterNode (Builtin.fst x)) (map Builtin.fst ps) = True
ascendsFrom x [] _ = Refl
ascendsFrom x (y :: ys) (AscCons c rest) = stepAsc (Builtin.fst x) (Builtin.fst y) (map Builtin.fst ys) c (ascendsFrom y ys rest)

||| A sorted set's keys, in their one order.
0 sortedAscends : (out : List (Json, k)) -> Ascending Grizzle.Json.compareCanonical out -> ascendingFrom AtFirst (map Builtin.fst out) = True
sortedAscends [] _ = Refl
sortedAscends (x :: xs) a = ascendsFrom x xs a

||| A set's sorted output as its elements: each pair's key is its element.
0 dupKeys : (js : List Json) -> map Builtin.snd (sortSet Grizzle.Json.compareCanonical (map (\j => (j, j)) js))
                              = map Builtin.fst (sortSet Grizzle.Json.compareCanonical (map (\j => (j, j)) js))
dupKeys js = sameKeys (sortSet compareCanonical (map (\j => (j, j)) js)) (\q, e => Builtin.fst (dupElem js (sortSetElem compareCanonical _ e)))
  where
    sameKeys : (ps : List (Json, Json)) -> ((q : (Json, Json)) -> Elem q ps -> Builtin.fst q = Builtin.snd q) -> map Builtin.snd ps = map Builtin.fst ps
    sameKeys [] _ = Refl
    sameKeys (q :: qs) eqs = cong2 (::) (sym (eqs q Here)) (sameKeys qs (\r, e => eqs r (There e)))

||| Nodes each read are read as a set, written by setJson (as they stand, or sorted), each value satisfying `p`.
export
0 setJsonAccept : PrimLaws -> (s : Spec v a) -> (js : List Json) -> AllAccept s p js -> (h : Here)
               -> GotP (Every p) (readIn (SList Set s) h (setJson js))
setJsonAccept l s js all h with (ascendingFrom AtFirst js) proof asc
  setJsonAccept l s js all h | True = setAccept s AtFirst js asc all h 0
  setJsonAccept l s js all h | False =
    rewrite dupKeys js in
    setAccept s AtFirst (map Builtin.fst (sortSet compareCanonical (map (\j => (j, j)) js)))
      (sortedAscends _ (sortSetAscending l.canonicalOrder (map (\j => (j, j)) js)))
      (sortedAccept _ (\q, e => rewrite Builtin.fst (dupElem js (sortSetElem compareCanonical _ e)) in Builtin.snd (dupElem js (sortSetElem compareCanonical _ e))) all) h 0

-- Non-empty lists ------------------------------------------------------------------------------------------------------

||| A list holding at least one element.
public export
data Inhabited : List a -> Type where
  IsCons : Inhabited (x :: xs)

0 mergeInhabited : (cmp : k -> k -> Ordering) -> (xs, ys : List (k, v)) -> Either (Inhabited xs) (Inhabited ys)
                -> Inhabited (merge cmp xs ys)
mergeInhabited cmp [] ys (Right i) = i
mergeInhabited cmp [] ys (Left IsCons) impossible
mergeInhabited cmp (x :: xs) [] _ = IsCons
mergeInhabited cmp (x :: xs) (y :: ys) _ with (cmp (Builtin.fst x) (Builtin.fst y))
  mergeInhabited cmp (x :: xs) (y :: ys) _ | LT = IsCons
  mergeInhabited cmp (x :: xs) (y :: ys) _ | EQ = IsCons
  mergeInhabited cmp (x :: xs) (y :: ys) _ | GT = IsCons

||| A binary counter holding an inhabited run.
public export
data HasRun : List (Digit k v) -> Type where
  RunHere : Inhabited r -> HasRun (Run r :: ds)
  RunLater : HasRun ds -> HasRun (d :: ds)

0 carryRun : (cmp : k -> k -> Ordering) -> (r : List (k, v)) -> (ds : List (Digit k v)) -> Inhabited r -> HasRun (carry cmp r ds)
carryRun cmp r [] i = RunHere i
carryRun cmp r (Empty :: ds) i = RunHere i
carryRun cmp r (Run o :: ds) i = RunLater (carryRun cmp (merge cmp o r) ds (mergeInhabited cmp o r (Right i)))

0 collapseKeeps : (cmp : k -> k -> Ordering) -> (ds : List (Digit k v)) -> (acc : List (k, v)) -> Inhabited acc
               -> Inhabited (collapse cmp ds acc)
collapseKeeps cmp [] acc i = i
collapseKeeps cmp (Empty :: ds) acc i = collapseKeeps cmp ds acc i
collapseKeeps cmp (Run r :: ds) acc i = collapseKeeps cmp ds (merge cmp r acc) (mergeInhabited cmp r acc (Right i))

0 collapseRun : (cmp : k -> k -> Ordering) -> (ds : List (Digit k v)) -> (acc : List (k, v)) -> HasRun ds
             -> Inhabited (collapse cmp ds acc)
collapseRun cmp (Run r :: ds) acc (RunHere i) = collapseKeeps cmp ds (merge cmp r acc) (mergeInhabited cmp r acc (Left i))
collapseRun cmp (Empty :: ds) acc (RunLater h) = collapseRun cmp ds acc h
collapseRun cmp (Run r :: ds) acc (RunLater h) = collapseRun cmp ds (merge cmp r acc) h

0 sortFromInhabited : (cmp : k -> k -> Ordering) -> (ys : List (k, v)) -> (ds : List (Digit k v))
                   -> Either (Inhabited ys) (HasRun ds) -> Inhabited (sortFrom cmp ys ds)
sortFromInhabited cmp [] ds (Right h) = collapseRun cmp ds [] h
sortFromInhabited cmp [] ds (Left IsCons) impossible
sortFromInhabited cmp (y :: ys) ds _ = sortFromInhabited cmp ys (carry cmp [y] ds) (Right (carryRun cmp [y] ds IsCons))

||| A set's sorted output of an inhabited input is inhabited.
0 sortSetInhabited : (cmp : k -> k -> Ordering) -> (xs : List (k, v)) -> Inhabited xs -> Inhabited (sortSet cmp xs)
sortSetInhabited cmp xs i = sortFromInhabited cmp xs [] (Left i)

0 mapInhabited : (f : a -> b) -> (xs : List a) -> Inhabited xs -> Inhabited (map f xs)
mapInhabited f (x :: _) IsCons = IsCons

||| Nodes in their one order, at least one, each read, are read as a NonEmpty set.
0 set1From : (s : Spec v a) -> (xs : List Json) -> Inhabited xs -> ascendingFrom AtFirst xs = True -> AllAccept s p xs -> (h : Here)
          -> GotP (\ne => Every p (neToList ne)) (decodeList1 KnotArms Grizzle.Desc.Spec.knotShape Set s h xs)
set1From s (x :: rest) IsCons asc (AccCons acc restAll) h =
  let r = acc (AtIndex 0 :: h)
      q = setAccept s (AfterNode x) rest asc restAll h 1 in
  (MkNonEmpty r.fst q.fst ** (rewrite Builtin.fst r.snd in rewrite Builtin.fst q.snd in Refl, ECons (Builtin.snd r.snd) (Builtin.snd q.snd)))

||| Nodes, at least one, each read, are read as a NonEmpty set, written by setJson.
export
0 setJson1Accept : PrimLaws -> (s : Spec v a) -> (js : List Json) -> Inhabited js -> AllAccept s p js -> (h : Here)
                -> GotP (\ne => Every p (neToList ne)) (readIn (SList1 Set s) h (setJson js))
setJson1Accept l s js inh all h with (ascendingFrom AtFirst js) proof asc
  setJson1Accept l s js inh all h | True = set1From s js inh asc all h
  setJson1Accept l s js inh all h | False =
    rewrite dupKeys js in
    set1From s (map Builtin.fst (sortSet compareCanonical (map (\j => (j, j)) js)))
      (mapInhabited Builtin.fst _ (sortSetInhabited compareCanonical _ (mapInhabited (\j => (j, j)) js inh)))
      (sortedAscends _ (sortSetAscending l.canonicalOrder (map (\j => (j, j)) js)))
      (sortedAccept _ (\q, e => rewrite Builtin.fst (dupElem js (sortSetElem compareCanonical _ e)) in Builtin.snd (dupElem js (sortSetElem compareCanonical _ e))) all) h

||| Nodes, at least one, each read, are read as a NonEmpty sequence.
0 seq1Accept : (s : Spec v a) -> (j : Json) -> (js : List Json) -> AllAccept s p (j :: js) -> (h : Here)
            -> GotP (\ne => Every p (neToList ne)) (decodeList1 KnotArms Grizzle.Desc.Spec.knotShape Sequence s h (j :: js))
seq1Accept s j js (AccCons acc rest) h =
  let r = acc (AtIndex 0 :: h)
      q = seqAccept s js rest h 1 in
  (MkNonEmpty r.fst q.fst ** (rewrite Builtin.fst r.snd in rewrite Builtin.fst q.snd in Refl, ECons (Builtin.snd r.snd) (Builtin.snd q.snd)))

-- Lengths ----------------------------------------------------------------------------------------------------------------

0 mapLength : (f : a -> b) -> (xs : List a) -> length (map f xs) = length xs
mapLength f [] = Refl
mapLength f (x :: xs) = cong S (mapLength f xs)

0 listLenLength : (xs : List a) -> listLen xs = length xs
listLenLength [] = Refl
listLenLength (x :: xs) = cong S (listLenLength xs)

||| A set read holds as many values as nodes.
0 setLength : (s : Spec v a) -> (h : Here) -> (i : Nat) -> (prev : SetPlace) -> (js : List Json) -> (ys : List a)
           -> decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h i prev js = Got ys -> length ys = length js
setLength s h i prev [] [] Refl = Refl
setLength s h i prev (j :: js) ys prf =
  let MkBoundGot () _ afterStep =
        bindGot (setStep prev (AtIndex i :: h) j)
                (\_ => bindR (decode KnotArms Grizzle.Desc.Spec.knotShape s (AtIndex i :: h) j) (\y => mapR (y ::) (decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h (S i) (AfterNode j) js))) prf
      MkBoundGot y _ rest = bindGot (decode KnotArms Grizzle.Desc.Spec.knotShape s (AtIndex i :: h) j) (\y => mapR (y ::) (decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h (S i) (AfterNode j) js)) afterStep
      (ys' ** (setGot, same)) = mapGot (decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h (S i) (AfterNode j) js) (y ::) rest in
  rewrite sym same in cong S (setLength s h (S i) (AfterNode j) js ys' setGot)

||| A NonEmpty set read holds as many values as nodes.
0 list1SetLength : (s : Spec v a) -> (h : Here) -> (js : List Json) -> (ne : Base.Prelude.NonEmpty a)
                -> decodeList1 KnotArms Grizzle.Desc.Spec.knotShape Set s h js = Got ne -> neLength ne = length js
list1SetLength s h [] ne prf = absurd prf
list1SetLength s h (j :: js) ne prf =
  let MkBoundGot y _ rest = bindGot (decode KnotArms Grizzle.Desc.Spec.knotShape s (AtIndex 0 :: h) j) (\y => mapR (MkNonEmpty y) (decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h 1 (AfterNode j) js)) prf
      (ys ** (setGot, same)) = mapGot (decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h 1 (AfterNode j) js) (MkNonEmpty y) rest in
  rewrite sym same in cong S (trans (listLenLength ys) (setLength s h 1 (AfterNode j) js ys setGot))

0 exactVectFound : (n : Nat) -> (t : List a) -> length t = n -> (v : Vect n a ** exactVect n t = Found v)
exactVectFound Z [] Refl = ([] ** Refl)
exactVectFound (S n) (x :: xs) prf = let r = exactVectFound n xs (cong pred prf) in (x :: r.fst ** rewrite r.snd in Refl)
exactVectFound Z (_ :: _) prf = absurd prf
exactVectFound (S _) [] prf = absurd prf

||| Tuples each as long as their heading are aligned.
0 alignedGot : (h : Here) -> (n : Nat) -> (i : Nat) -> (ts : List (List ValueDesc)) -> Every (\y => length y = n) ts
            -> IsGot (aligned h n i ts)
alignedGot h n i [] ENil = ([] ** Refl)
alignedGot h n i (t :: ts) (ECons len rest) =
  let v = exactVectFound n t len
      q = alignedGot h n (S i) ts rest in
  (v.fst :: q.fst ** rewrite v.snd in rewrite q.snd in Refl)

0 bindGotEq : (r : Reading a) -> r = Got x -> (f : a -> Reading b) -> bindR r f = f x
bindGotEq _ Refl f = Refl

0 mapGotEq : (r : Reading a) -> r = Got x -> (f : a -> b) -> mapR f r = Got (f x)
mapGotEq _ Refl f = Refl

0 trueNotFalse : (b : Bool) -> b = True -> b = False -> Void
trueNotFalse True _ Refl impossible
trueNotFalse False Refl _ impossible

||| A constant relation's members read: its heading read, its names distinct and in their one order, its `kind` its tag,
||| its tuples read and aligned.
0 valuesGot : PrimLaws -> (h : Here) -> (tag : String) -> (hj, tj : Json) -> (hd : Base.Prelude.NonEmpty AttributeDesc)
           -> keysAscend (attributeKeys (neToList hd)) = True
           -> (tsv : List (List ValueDesc)) -> (vs : List (Vect (neLength hd) ValueDesc))
           -> decode KnotArms Grizzle.Desc.Spec.knotShape {v = Inner} (SList1 Set (SKnot KAttribute)) (AtKey "heading" :: h) hj = Got hd
           -> decode KnotArms Grizzle.Desc.Spec.knotShape {v = Inner} (SList Set (SList Sequence (SKnot KValue))) (AtKey "tuples" :: h) tj = Got tsv
           -> aligned h (neLength hd) 0 tsv = Got vs
           -> IsGot (decodeFields KnotArms Grizzle.Desc.Spec.knotShape FValues h tag [("heading", hj), ("kind", JString tag), ("tuples", tj)])
valuesGot l h tag hj tj hd asc tsv vs p q r with (decode KnotArms Grizzle.Desc.Spec.knotShape {v = Inner} (SList1 Set (SKnot KAttribute)) (AtKey "heading" :: h) hj) proof ep
  valuesGot l h tag hj tj hd asc tsv vs p q r | Got hd' with (gotInjective p)
    valuesGot l h tag hj tj hd asc tsv vs p q r | Got hd | Refl with (checkBool (keysAscend (attributeKeys (neToList hd))))
      valuesGot l h tag hj tj hd asc tsv vs p q r | Got hd | Refl | IsFalse no = void (trueNotFalse _ asc no)
      valuesGot l h tag hj tj hd asc tsv vs p q r | Got hd | Refl | IsTrue ok with (tag == tag) proof et
        valuesGot l h tag hj tj hd asc tsv vs p q r | Got hd | Refl | IsTrue ok | True with (decode KnotArms Grizzle.Desc.Spec.knotShape {v = Inner} (SList Set (SList Sequence (SKnot KValue))) (AtKey "tuples" :: h) tj) proof eq
          valuesGot l h tag hj tj hd asc tsv vs p q r | Got hd | Refl | IsTrue ok | True | Got tsv' with (gotInjective q)
            valuesGot l h tag hj tj hd asc tsv vs p q r | Got hd | Refl | IsTrue ok | True | Got tsv | Refl with (aligned h (neLength hd) 0 tsv) proof ea
              valuesGot l h tag hj tj hd asc tsv vs p q r | Got hd | Refl | IsTrue ok | True | Got tsv | Refl | Got vs' = ([MkValuesBody hd ok vs'] ** Refl)
              valuesGot l h tag hj tj hd asc tsv vs p q r | Got hd | Refl | IsTrue ok | True | Got tsv | Refl | Bad _ _ = absurd r
          valuesGot l h tag hj tj hd asc tsv vs p q r | Got hd | Refl | IsTrue ok | True | Bad _ _ = absurd q
        valuesGot l h tag hj tj hd asc tsv vs p q r | Got hd | Refl | IsTrue ok | False = absurd (trans (sym et) (l.textRefl tag))
  valuesGot l h tag hj tj hd asc tsv vs p q r | Bad _ _ = absurd p

-- A constant relation's members ------------------------------------------------------------------------------------------

||| A tuple's values each read are read as a sequence as long as they are.
0 rowAccept : (vs : List Json) -> AllAccept (SKnot {v = Inner} KValue) (\_ => ()) vs
           -> AcceptsP (SList {v = Inner} Sequence (SKnot KValue)) (\y => length y = length vs) (JArray vs)
rowAccept vs all h =
  let r = seqAccept (SKnot {v = Inner} KValue) vs all h 0 in
  (r.fst ** (Builtin.fst r.snd, seqLength (SKnot {v = Inner} KValue) h 0 vs r.fst (Builtin.fst r.snd)))

0 rowsAsBuilt : (rows : List (Vect n Json)) -> Every (\t => AllAccept (SKnot {v = Inner} KValue) (\_ => ()) (vectList t)) rows
             -> AllAccept (SList {v = Inner} Sequence (SKnot KValue)) (\y => length y = n) (map (\t => JArray (vectList t)) rows)
rowsAsBuilt [] ENil = AccNil
rowsAsBuilt (t :: ts) (ECons acc rest) =
  AccCons (\h => let r = rowAccept (vectList t) acc h in (r.fst ** (Builtin.fst r.snd, trans (Builtin.snd r.snd) (vectListLength t))))
          (rowsAsBuilt ts rest)

||| An attribute's written node, its name's key read off it.
nameOfNode : Json -> List Char
nameOfNode (JObject ((_, JString s) :: _)) = keyOf (unpack s)
nameOfNode _ = []

0 namesOfHeading : (as : List AttributeDesc) -> map Canonical.nameOfNode (encodeHeading as) = attributeKeys as
namesOfHeading [] = Refl
namesOfHeading (MkAttribute n t :: as) = cong (keyOf (unpack n.text) ::) (namesOfHeading as)

||| Two headings written alike name their attributes alike.
0 keysWritten : (as, bs : List AttributeDesc) -> encodeHeading as = encodeHeading bs -> attributeKeys as = attributeKeys bs
keysWritten as bs prf = trans (sym (namesOfHeading as)) (trans (cong (map Canonical.nameOfNode) prf) (namesOfHeading bs))

||| An attribute's node is ordered against another's as their names' keys are.
0 attributeOrder : (x, y : AttributeDesc) -> keyOrder (attributeKey x) (attributeKey y) = LT
                -> compareCanonical (encodeAttribute x) (encodeAttribute y) = LT
attributeOrder (MkAttribute n t) (MkAttribute m u) prf = namedCompare prf

0 headingMap : (as : List AttributeDesc) -> encodeHeading as = map Grizzle.Desc.Spec.encodeAttribute as
headingMap [] = Refl
headingMap (a :: as) = cong (encodeAttribute a ::) (headingMap as)

0 encodeHeadingLength : (as : List AttributeDesc) -> length (encodeHeading as) = listLen as
encodeHeadingLength [] = Refl
encodeHeadingLength (a :: as) = cong S (encodeHeadingLength as)

||| A constant relation written is read: its heading, ascending by its names' keys, is a set in its one order whose
||| reading names its attributes as written (so in the same order), and its tuples are each as long as it.
0 valuesAccepted : PrimLaws -> (tag : String) -> (a : AttributeDesc) -> (as : List AttributeDesc)
                -> keysAscend (attributeKeys (a :: as)) = True -> (rows : List (Vect (S (listLen as)) Json))
                -> AllAccept (SKnot {v = Inner} KAttribute) (\_ => ()) (encodeAttribute a :: encodeHeading as)
                -> Every (\t => AllAccept (SKnot {v = Inner} KValue) (\_ => ()) (vectList t)) rows -> (h : Here)
                -> IsGot (decodeFields KnotArms Grizzle.Desc.Spec.knotShape FValues h tag (membersOf FValues tag (valuesMembers (encodeAttribute a :: encodeHeading as) rows)))
valuesAccepted l tag a as ok rows hacc racc h =
  let asc = the (ascendingFrom AtFirst (encodeAttribute a :: encodeHeading as) = True)
              (rewrite headingMap as in keyedAscending encodeAttribute attributeKey attributeOrder (a :: as) ok)
      hd = set1From (SKnot {v = Inner} KAttribute) (encodeAttribute a :: encodeHeading as) IsCons asc hacc (AtKey "heading" :: h)
      hdLen = list1SetLength (SKnot {v = Inner} KAttribute) (AtKey "heading" :: h) (encodeAttribute a :: encodeHeading as) hd.fst (Builtin.fst hd.snd)
      ts = setJsonAccept l (SList {v = Inner} Sequence (SKnot KValue)) (map (\t => JArray (vectList t)) rows) (rowsAsBuilt rows racc) (AtKey "tuples" :: h)
      al = alignedGot h (neLength hd.fst) 0 ts.fst (rewrite hdLen in rewrite encodeHeadingLength as in Builtin.snd ts.snd)
      hdOk = headingRead hd.fst (Builtin.fst hd.snd) in
  valuesGot l h tag (JArray (encodeAttribute a :: encodeHeading as)) (setJson (map (\t => JArray (vectList t)) rows)) hd.fst hdOk ts.fst al.fst
    (Builtin.fst hd.snd) (Builtin.fst ts.snd) al.snd
  where
    -- the heading read names the attributes written, so its keys ascend as theirs do
    headingRead : (hd : Base.Prelude.NonEmpty AttributeDesc)
               -> decode KnotArms Grizzle.Desc.Spec.knotShape {v = Inner} (SList1 Set (SKnot KAttribute)) (AtKey "heading" :: h) (JArray (encodeAttribute a :: encodeHeading as)) = Got hd
               -> keysAscend (attributeKeys (neToList hd)) = True
    headingRead (MkNonEmpty x xs) got =
      let (isHeading, _) = canonSet1 l (SKnot KAttribute) (AtKey "heading" :: h) (JArray (encodeAttribute a :: encodeHeading as)) x xs got
          same = keysWritten (a :: as) (x :: xs) (trans (justArray isHeading) (sym (cong (encodeAttribute x ::) (headingList xs)))) in
      rewrite sym same in ok
      where
        justArray : JArray p = JArray q -> p = q
        justArray Refl = Refl

-- Objects inside a knot ------------------------------------------------------------------------------------------------

||| What a constant relation's members need read: its heading's attributes and every tuple's values.
public export
0 ValuesAccept : ValuesBody -> Type
ValuesAccept (MkValuesBody (MkNonEmpty a as) _ ts) =
  ( AllAccept (SKnot {v = Inner} KAttribute) (\_ => ()) (encodeAttribute a :: encodeHeading as)
  , Every (\t => AllAccept (SKnot {v = Inner} KValue) (\_ => ()) (vectList (encodeTuple t))) ts )

||| What each member of an object needs read: its value, written by its member's spec, read back.
public export
0 FieldsAccept : Fields Inner hk ts -> All ts -> Type
FieldsAccept FNil [] = ()
FieldsAccept (FMember _ _ s fs) (x :: xs) = (Accepts s (encodeIn s x), FieldsAccept fs xs)
FieldsAccept (FKind fs) xs = FieldsAccept fs xs
FieldsAccept FValues [vb] = ValuesAccept vb

0 memberGot : PrimLaws -> (n : WireName) -> (dc : DescTsDoc) -> (s : Spec v t) -> (fs : Fields v hk ts) -> (h : Here) -> (tag : String)
           -> (j : Json) -> (ms : List JsonMember) -> (y : t) -> (ys : All ts)
           -> decode KnotArms Grizzle.Desc.Spec.knotShape s (AtKey n.text :: h) j = Got y
           -> decodeFields KnotArms Grizzle.Desc.Spec.knotShape fs h tag ms = Got ys
           -> decodeFields KnotArms Grizzle.Desc.Spec.knotShape (FMember n dc s fs) h tag ((n.text, j) :: ms) = Got (y :: ys)
memberGot l n dc s fs h tag j ms y ys p q with (n.text == n.text) proof e
  memberGot l n dc s fs h tag j ms y ys p q | True with (decode KnotArms Grizzle.Desc.Spec.knotShape s (AtKey n.text :: h) j)
    memberGot l n dc s fs h tag j ms y ys p q | True | Got y' with (gotInjective p)
      memberGot l n dc s fs h tag j ms y ys p q | True | Got y | Refl with (decodeFields KnotArms Grizzle.Desc.Spec.knotShape fs h tag ms)
        memberGot l n dc s fs h tag j ms y ys p q | True | Got y | Refl | Got ys' with (gotInjective q)
          memberGot l n dc s fs h tag j ms y ys p q | True | Got y | Refl | Got ys | Refl = Refl
        memberGot l n dc s fs h tag j ms y ys p q | True | Got y | Refl | Bad _ _ = absurd q
    memberGot l n dc s fs h tag j ms y ys p q | True | Bad _ _ = absurd p
  memberGot l n dc s fs h tag j ms y ys p q | False = absurd (trans (sym e) (l.textRefl n.text))

0 kindGot : PrimLaws -> (fs : Fields v NoKind ts) -> (h : Here) -> (tag : String) -> (ms : List JsonMember) -> (ys : All ts)
         -> decodeFields KnotArms Grizzle.Desc.Spec.knotShape fs h tag ms = Got ys
         -> decodeFields KnotArms Grizzle.Desc.Spec.knotShape (FKind fs) h tag (("kind", JString tag) :: ms) = Got ys
kindGot l fs h tag ms ys q with (tag == tag) proof e
  kindGot l fs h tag ms ys q | True = q
  kindGot l fs h tag ms ys q | False = absurd (trans (sym e) (l.textRefl tag))

0 tuplesAccept : (ts : List (Vect n ValueDesc)) -> Every (\t => AllAccept (SKnot {v = Inner} KValue) (\_ => ()) (vectList (encodeTuple t))) ts
              -> Every (\t => AllAccept (SKnot {v = Inner} KValue) (\_ => ()) (vectList t)) (encodeTuples ts)
tuplesAccept [] ENil = ENil
tuplesAccept (t :: ts) (ECons acc rest) = ECons acc (tuplesAccept ts rest)

||| An object's members, each read, are read.
0 fieldsAccept : PrimLaws -> (fs : Fields Inner hk ts) -> (tag : String) -> (xs : All ts) -> FieldsAccept fs xs -> (h : Here)
              -> IsGot (decodeFields KnotArms Grizzle.Desc.Spec.knotShape fs h tag (encodeFieldsIn fs tag xs))
fieldsAccept l FNil tag [] () h = ([] ** Refl)
fieldsAccept l (FMember n dc s fs) tag (x :: xs) (acc, rest) h =
  let r = acc (AtKey n.text :: h)
      q = fieldsAccept l fs tag xs rest h in
  (r.fst :: q.fst ** memberGot l n dc s fs h tag _ _ r.fst q.fst r.snd q.snd)
fieldsAccept l (FKind fs) tag xs rest h = let q = fieldsAccept l fs tag xs rest h in (q.fst ** kindGot l fs h tag _ q.fst q.snd)
fieldsAccept l FValues tag [MkValuesBody (MkNonEmpty a as) ok ts] (hacc, racc) h =
  valuesAccepted l tag a as ok (encodeTuples ts) hacc (tuplesAccept ts racc) h

||| A sum's arm, its members each read, is read.
0 armAccept : PrimLaws -> (arm : ArmSpec Inner a ts) -> (xs : All ts) -> FieldsAccept arm.fields xs -> (h : Here)
           -> IsGot (mapR arm.inject (decodeFields KnotArms Grizzle.Desc.Spec.knotShape arm.fields h arm.tag.text (encodeFieldsIn arm.fields arm.tag.text xs)))
armAccept l arm xs acc h = let q = fieldsAccept l arm.fields arm.tag.text xs acc h in (arm.inject q.fst ** mapGotEq _ q.snd arm.inject)

||| A record, its members each read, is read.
0 recordAccept : PrimLaws -> (fs : Fields Inner NoKind ts) -> (build : All ts -> a) -> (xs : All ts) -> FieldsAccept fs xs -> (h : Here)
              -> IsGot (mapR build (decodeFields KnotArms Grizzle.Desc.Spec.knotShape fs h "" (encodeFieldsIn fs "" xs)))
recordAccept l fs build xs acc h = let q = fieldsAccept l fs "" xs acc h in (build q.fst ** mapGotEq _ q.snd build)

mutual
  ||| Acceptance inside a knot: every value of a spec is written as a node the reader reads.
  export
  0 acceptIn : PrimLaws -> (s : Spec Inner a) -> (x : a) -> Accepts s (encodeIn s x)
  acceptIn l (SLeaf lf) x h = acceptLeaf l lf x h
  acceptIn l (SList Sequence s) xs h = let r = seqAccept s (encodeInList s xs) (acceptAll l s xs) h 0 in (r.fst ** Builtin.fst r.snd)
  acceptIn l (SList Set s) xs h = let r = setJsonAccept l s (encodeInList s xs) (acceptAll l s xs) h in (r.fst ** Builtin.fst r.snd)
  acceptIn l (SList1 Sequence s) (MkNonEmpty x xs) h =
    let r = seq1Accept s (encodeIn s x) (encodeInList s xs) (AccCons (plain (acceptIn l s x)) (acceptAll l s xs)) h in (r.fst ** Builtin.fst r.snd)
  acceptIn l (SList1 Set s) (MkNonEmpty x xs) h =
    let r = setJson1Accept l s (encodeIn s x :: encodeInList s xs) IsCons (AccCons (plain (acceptIn l s x)) (acceptAll l s xs)) h in
    (r.fst ** Builtin.fst r.snd)
  acceptIn l (SKnot k) x h = acceptKnot l k x h

  0 acceptAll : PrimLaws -> (s : Spec Inner a) -> (xs : List a) -> AllAccept s (\_ => ()) (encodeInList s xs)
  acceptAll l s [] = AccNil
  acceptAll l s (x :: xs) = AccCons (plain (acceptIn l s x)) (acceptAll l s xs)

  0 acceptKnot : PrimLaws -> (k : Knot) -> (x : KnotTy k) -> Accepts (SKnot {v = Inner} k) (encodeKnot k x)
  acceptKnot l KType x = acceptType l x
  acceptKnot l KNumericPrecision x = acceptNumericPrecision l x
  acceptKnot l KByteBound x = acceptByteBound l x
  acceptKnot l KByteContent x = acceptByteContent l x
  acceptKnot l KEnumSubset x = acceptEnumSubset l x
  acceptKnot l KPattern x = acceptPattern l x
  acceptKnot l KAttribute x = acceptAttribute l x
  acceptKnot l KValue x = acceptValue l x
  acceptKnot l KExpr x = acceptExpr l x
  acceptKnot l KBinding x = acceptBinding l x
  acceptKnot l KArgument x = acceptArgument l x
  acceptKnot l KRowsArgument x = acceptRowsArgument l x
  acceptKnot l KCaseArm x = acceptCaseArm l x
  acceptKnot l KSource x = acceptSource l x
  acceptKnot l KRelation x = acceptRelation l x
  acceptKnot l KRule x = acceptRule l x
  acceptKnot l KAtom x = acceptAtom l x
  acceptKnot l KProjected x = acceptProjected l x
  acceptKnot l KHead x = acceptHead l x
  acceptKnot l KOrdering x = acceptOrdering l x
  acceptKnot l KCount x = acceptCount l x
  acceptKnot l KSpawn x = acceptSpawn l x
  acceptKnot l KArmSpawns x = acceptArmSpawns l x

  0 acceptHeading : PrimLaws -> (as : List AttributeDesc) -> AllAccept (SKnot {v = Inner} KAttribute) (\_ => ()) (encodeHeading as)
  acceptHeading l [] = AccNil
  acceptHeading l (a :: as) = AccCons (plain (acceptAttribute l a)) (acceptHeading l as)

  0 acceptTuple : PrimLaws -> (t : Vect n ValueDesc) -> AllAccept (SKnot {v = Inner} KValue) (\_ => ()) (vectList (encodeTuple t))
  acceptTuple l [] = AccNil
  acceptTuple l (v :: vs) = AccCons (plain (acceptValue l v)) (acceptTuple l vs)

  0 acceptTuples : PrimLaws -> (ts : List (Vect n ValueDesc)) -> Every (\t => AllAccept (SKnot {v = Inner} KValue) (\_ => ()) (vectList (encodeTuple t))) ts
  acceptTuples l [] = ENil
  acceptTuples l (t :: ts) = ECons (acceptTuple l t) (acceptTuples l ts)

  0 acceptType : PrimLaws -> (x : TypeDesc) -> Accepts (SKnot {v = Inner} KType) (encodeType x)
  acceptType lw (TypeNumeric p) = armAccept lw typeNumericA [p] (acceptNumericPrecision lw p, ())
  acceptType lw (TypeText ps b) = armAccept lw typeTextA [b, ps] (acceptByteBound lw b, (acceptIn lw ((setOf (knot KPattern))) ps, ()))
  acceptType lw (TypeRange e) = armAccept lw typeRangeA [e] (acceptType lw e, ())
  acceptType lw (TypeVector d) = armAccept lw typeVectorA [d] (acceptIn lw (intS) d, ())
  acceptType lw (TypeBytea b c) = armAccept lw typeByteaA [b, c] (acceptByteBound lw b, (acceptByteContent lw c, ()))
  acceptType lw (TypeSearch c) = armAccept lw typeSearchA [c] (acceptIn lw ((word searchWords)) c, ())
  acceptType lw (TypeRefinement n) = armAccept lw typeRefinementA [n] (acceptIn lw (nameS) n, ())
  acceptType lw (TypeSum n) = armAccept lw typeSumA [n] (acceptIn lw (nameS) n, ())
  acceptType lw (TypeEnum n o) = armAccept lw typeEnumA [n, o] (acceptIn lw (nameS) n, (acceptEnumSubset lw o, ()))
  acceptType lw (TypeSet e) = armAccept lw typeSetA [e] (acceptIn lw (nameS) e, ())
  acceptType lw (TypePattern f) = armAccept lw typePatternA [f] (acceptIn lw ((setOf (word matchFlagWords))) f, ())
  acceptType lw TypeInferred = armAccept lw typeInferredA [] ()
  acceptType lw (TypeScalar ScalarBool) = armAccept lw (scalarA ScalarBool) [] ()
  acceptType lw (TypeScalar ScalarInt2) = armAccept lw (scalarA ScalarInt2) [] ()
  acceptType lw (TypeScalar ScalarInt4) = armAccept lw (scalarA ScalarInt4) [] ()
  acceptType lw (TypeScalar ScalarInt8) = armAccept lw (scalarA ScalarInt8) [] ()
  acceptType lw (TypeScalar ScalarNatural) = armAccept lw (scalarA ScalarNatural) [] ()
  acceptType lw (TypeScalar ScalarFloat4) = armAccept lw (scalarA ScalarFloat4) [] ()
  acceptType lw (TypeScalar ScalarFloat8) = armAccept lw (scalarA ScalarFloat8) [] ()
  acceptType lw (TypeScalar ScalarMoney) = armAccept lw (scalarA ScalarMoney) [] ()
  acceptType lw (TypeScalar ScalarDate) = armAccept lw (scalarA ScalarDate) [] ()
  acceptType lw (TypeScalar ScalarTimestamp) = armAccept lw (scalarA ScalarTimestamp) [] ()
  acceptType lw (TypeScalar ScalarUuid) = armAccept lw (scalarA ScalarUuid) [] ()
  acceptType lw (TypeScalar ScalarSha256) = armAccept lw (scalarA ScalarSha256) [] ()
  acceptType lw (TypeScalar ScalarInet) = armAccept lw (scalarA ScalarInet) [] ()
  acceptType lw (TypeScalar ScalarCidr) = armAccept lw (scalarA ScalarCidr) [] ()

  0 acceptNumericPrecision : PrimLaws -> (x : NumericPrecisionDesc) -> Accepts (SKnot {v = Inner} KNumericPrecision) (encodeNumericPrecision x)
  acceptNumericPrecision lw PrecisionAny = armAccept lw precisionAnyA [] ()
  acceptNumericPrecision lw PrecisionIntegral = armAccept lw precisionIntegralA [] ()
  acceptNumericPrecision lw (PrecisionFixed p s) = armAccept lw precisionFixedA [p, s] (acceptIn lw (intS) p, (acceptIn lw (intS) s, ()))

  0 acceptByteBound : PrimLaws -> (x : ByteBoundDesc) -> Accepts (SKnot {v = Inner} KByteBound) (encodeByteBound x)
  acceptByteBound lw BytesUnbounded = armAccept lw bytesUnboundedA [] ()
  acceptByteBound lw (BytesAtMost b) = armAccept lw bytesAtMostA [b] (acceptIn lw (intS) b, ())
  acceptByteBound lw (BytesBeside fs) = armAccept lw bytesBesideA [fs] (acceptIn lw ((seq1 (knot KType))) fs, ())

  0 acceptByteContent : PrimLaws -> (x : ByteContent) -> Accepts (SKnot {v = Inner} KByteContent) (encodeByteContent x)
  acceptByteContent lw ContentOpaque = armAccept lw contentOpaqueA [] ()
  acceptByteContent lw ContentUtf8 = armAccept lw contentUtf8A [] ()

  0 acceptEnumSubset : PrimLaws -> (x : EnumSubsetDesc) -> Accepts (SKnot {v = Inner} KEnumSubset) (encodeEnumSubset x)
  acceptEnumSubset lw SubsetEvery = armAccept lw subsetEveryA [] ()
  acceptEnumSubset lw (SubsetSome vs) = armAccept lw subsetSomeA [vs] (acceptIn lw ((set1 nameS)) vs, ())

  0 acceptPattern : PrimLaws -> (x : PatternDesc) -> Accepts (SKnot {v = Inner} KPattern) (encodePattern x)
  acceptPattern lw (MkPattern s f) = recordAccept lw patternF _ [f, s] (acceptIn lw ((SLeaf LPatternFlags)) f, (acceptIn lw (SLeaf LPatternSource) s, ()))

  0 acceptAttribute : PrimLaws -> (x : AttributeDesc) -> Accepts (SKnot {v = Inner} KAttribute) (encodeAttribute x)
  acceptAttribute lw (MkAttribute n t) = recordAccept lw attributeF _ [n, t] (acceptIn lw (nameS) n, (acceptType lw t, ()))

  0 acceptValue : PrimLaws -> (x : ValueDesc) -> Accepts (SKnot {v = Inner} KValue) (encodeValue x)
  acceptValue lw (ValueText t) = armAccept lw valueTextA [t] (acceptIn lw pgTextS t, ())
  acceptValue lw (ValueInteger i) = armAccept lw valueIntegerA [i] (acceptIn lw ((SLeaf LIntegerText)) i, ())
  acceptValue lw (ValueDecimal d) = armAccept lw valueDecimalA [d] (acceptIn lw ((SLeaf LDecimalText)) d, ())
  acceptValue lw (ValueBoolean b) = armAccept lw valueBooleanA [b] (acceptIn lw ((SLeaf LBool)) b, ())
  acceptValue lw (ValueTyped t x) = armAccept lw valueTypedA [x, t] (acceptIn lw (textS) x, (acceptType lw t, ()))

  0 acceptExpr : PrimLaws -> (x : ExprDesc) -> Accepts (SKnot {v = Inner} KExpr) (encodeExpr x)
  acceptExpr lw (ExprAttribute a n) = armAccept lw exprAttributeA [a, n] (acceptIn lw ((SLeaf LSafeNat)) a, (acceptIn lw (nameS) n, ()))
  acceptExpr lw (ExprOuter n) = armAccept lw exprOuterA [n] (acceptIn lw (nameS) n, ())
  acceptExpr lw (ExprParam n) = armAccept lw exprParamA [n] (acceptIn lw (nameS) n, ())
  acceptExpr lw (ExprClaim c a) = armAccept lw exprClaimA [a, c] (acceptIn lw (nameS) a, (acceptIn lw (nameS) c, ()))
  acceptExpr lw ExprValue = armAccept lw exprValueA [] ()
  acceptExpr lw (ExprField n) = armAccept lw exprFieldA [n] (acceptIn lw (nameS) n, ())
  acceptExpr lw (ExprRow n) = armAccept lw exprRowA [n] (acceptIn lw (nameS) n, ())
  acceptExpr lw (ExprInput n) = armAccept lw exprInputA [n] (acceptIn lw (nameS) n, ())
  acceptExpr lw (ExprOutput n) = armAccept lw exprOutputA [n] (acceptIn lw (nameS) n, ())
  acceptExpr lw ExprElement = armAccept lw exprElementA [] ()
  acceptExpr lw (ExprElementAttribute n) = armAccept lw exprElementAttributeA [n] (acceptIn lw (nameS) n, ())
  acceptExpr lw ExprTransactionTime = armAccept lw exprTransactionTimeA [] ()
  acceptExpr lw (ExprLiteral v) = armAccept lw exprLiteralA [v] (acceptValue lw v, ())
  acceptExpr lw (ExprCompute f as) = armAccept lw exprComputeA [as, f] (acceptIn lw ((seqOf (knot KExpr))) as, (acceptIn lw ((word computeWords)) f, ()))
  acceptExpr lw (ExprCompare o l r) = armAccept lw exprCompareA [l, o, r] (acceptExpr lw l, (acceptIn lw ((word compareWords)) o, (acceptExpr lw r, ())))
  acceptExpr lw (ExprAnd as) = armAccept lw exprAndA [as] (acceptIn lw ((set1 (knot KExpr))) as, ())
  acceptExpr lw (ExprOr as) = armAccept lw exprOrA [as] (acceptIn lw ((set1 (knot KExpr))) as, ())
  acceptExpr lw (ExprNot a) = armAccept lw exprNotA [a] (acceptExpr lw a, ())
  acceptExpr lw (ExprCond p t f) = armAccept lw exprCondA [p, f, t] (acceptExpr lw p, (acceptExpr lw f, (acceptExpr lw t, ())))
  acceptExpr lw (ExprBetween a l h) = armAccept lw exprBetweenA [a, h, l] (acceptExpr lw a, (acceptExpr lw h, (acceptExpr lw l, ())))
  acceptExpr lw (ExprIn a vs) = armAccept lw exprInA [a, vs] (acceptExpr lw a, (acceptIn lw ((set1 (knot KValue))) vs, ()))
  acceptExpr lw (ExprCast t a) = armAccept lw exprCastA [a, t] (acceptExpr lw a, (acceptType lw t, ()))
  acceptExpr lw (ExprSemijoin s bs) = armAccept lw exprSemijoinA [bs, s] (acceptIn lw ((setOf (knot KBinding))) bs, (acceptSource lw s, ()))
  acceptExpr lw (ExprAntijoin s bs) = armAccept lw exprAntijoinA [bs, s] (acceptIn lw ((setOf (knot KBinding))) bs, (acceptSource lw s, ()))
  acceptExpr lw (ExprCall f as) = armAccept lw exprCallA [as, f] (acceptIn lw ((setOf (knot KArgument))) as, (acceptIn lw (nameS) f, ()))
  acceptExpr lw (ExprConstantAt r a k) = armAccept lw exprConstantAtA [a, k, r] (acceptIn lw (nameS) a, (acceptIn lw ((seq1 (knot KExpr))) k, (acceptIn lw (nameS) r, ())))
  acceptExpr lw (ExprConstantHas r k) = armAccept lw exprConstantHasA [k, r] (acceptIn lw ((seq1 (knot KExpr))) k, (acceptIn lw (nameS) r, ()))
  acceptExpr lw (ExprSumTag a) = armAccept lw exprSumTagA [a] (acceptExpr lw a, ())
  acceptExpr lw (ExprSumAttribute a t n) = armAccept lw exprSumAttributeA [a, n, t] (acceptExpr lw a, (acceptIn lw (nameS) n, (acceptIn lw (nameS) t, ())))
  acceptExpr lw (ExprSumMake s t as) = armAccept lw exprSumMakeA [as, s, t] (acceptIn lw ((setOf (knot KArgument))) as, (acceptIn lw (nameS) s, (acceptIn lw (nameS) t, ())))
  acceptExpr lw (ExprCases s as) = armAccept lw exprCasesA [as, s] (acceptIn lw ((set1 (knot KCaseArm))) as, (acceptExpr lw s, ()))

  0 acceptBinding : PrimLaws -> (x : BindingDesc) -> Accepts (SKnot {v = Inner} KBinding) (encodeBinding x)
  acceptBinding lw (MkBinding a v) = recordAccept lw bindingF _ [a, v] (acceptIn lw (nameS) a, (acceptExpr lw v, ()))

  0 acceptArgument : PrimLaws -> (x : ArgumentDesc) -> Accepts (SKnot {v = Inner} KArgument) (encodeArgument x)
  acceptArgument lw (MkArgument n v) = recordAccept lw argumentF _ [n, v] (acceptIn lw (nameS) n, (acceptExpr lw v, ()))

  0 acceptRowsArgument : PrimLaws -> (x : RowsArgumentDesc) -> Accepts (SKnot {v = Inner} KRowsArgument) (encodeRowsArgument x)
  acceptRowsArgument lw (MkRowsArgument n v) = recordAccept lw rowsArgumentF _ [n, v] (acceptIn lw (nameS) n, (acceptRelation lw v, ()))

  0 acceptCaseArm : PrimLaws -> (x : CaseArmDesc) -> Accepts (SKnot {v = Inner} KCaseArm) (encodeCaseArm x)
  acceptCaseArm lw (MkCaseArm t v) = recordAccept lw caseArmF _ [t, v] (acceptIn lw (nameS) t, (acceptExpr lw v, ()))

  0 acceptSource : PrimLaws -> (x : SourceDesc) -> Accepts (SKnot {v = Inner} KSource) (encodeSource x)
  acceptSource lw (SourceRelation n) = armAccept lw sourceRelationA [n] (acceptIn lw (nameS) n, ())
  acceptSource lw (SourceQuery n bs rs) = armAccept lw sourceQueryA [bs, n, rs] (acceptIn lw ((setOf (knot KArgument))) bs, (acceptIn lw (nameS) n, (acceptIn lw ((setOf (knot KRowsArgument))) rs, ())))
  acceptSource lw (SourceRelationParam n) = armAccept lw sourceRelationParamA [n] (acceptIn lw (nameS) n, ())
  acceptSource lw (SourceLet n) = armAccept lw sourceLetA [n] (acceptIn lw (nameS) n, ())
  acceptSource lw (SourceAdded r) = armAccept lw sourceAddedA [r] (acceptIn lw (nameS) r, ())
  acceptSource lw (SourceSumArm c t) = armAccept lw sourceSumArmA [c, t] (acceptExpr lw c, (acceptIn lw (nameS) t, ()))
  acceptSource lw (SourceRequest r) = armAccept lw sourceRequestA [r] (acceptIn lw (nameS) r, ())
  acceptSource lw (SourceRequestSequence r f) = armAccept lw sourceRequestSequenceA [f, r] (acceptIn lw (nameS) f, (acceptIn lw (nameS) r, ()))
  acceptSource lw SourceSelf = armAccept lw sourceSelfA [] ()
  acceptSource lw (SourceCall f as) = armAccept lw sourceCallA [as, f] (acceptIn lw ((setOf (knot KArgument))) as, (acceptIn lw (nameS) f, ()))
  acceptSource lw (SourceBuiltin (BuiltinRest t p)) = armAccept lw sourceRestA [p, t] (acceptExpr lw p, (acceptExpr lw t, ()))
  acceptSource lw (SourceBuiltin (BuiltinSeries l h)) = armAccept lw sourceSeriesA [h, l] (acceptExpr lw h, (acceptExpr lw l, ()))
  acceptSource lw (SourceBuiltin (BuiltinSplit t s)) = armAccept lw sourceSplitA [s, t] (acceptIn lw separatorS s, (acceptExpr lw t, ()))
  acceptSource lw (SourceBuiltin (BuiltinSplitLast t s)) = armAccept lw sourceSplitLastA [s, t] (acceptIn lw separatorS s, (acceptExpr lw t, ()))
  acceptSource lw (SourceBuiltin (BuiltinTokens t)) = armAccept lw sourceTokensA [t] (acceptExpr lw t, ())

  0 acceptRelation : PrimLaws -> (x : RelationExprDesc) -> Accepts (SKnot {v = Inner} KRelation) (encodeRelation x)
  acceptRelation lw (RelRules rs) = armAccept lw relRulesA [rs] (acceptIn lw ((set1 (knot KRule))) rs, ())
  acceptRelation lw (RelRecursive h b i) = armAccept lw relRecursiveA [b, h, i] (acceptIn lw ((set1 (knot KRule))) b, (acceptIn lw ((set1 (knot KAttribute))) h, (acceptIn lw ((set1 (knot KRule))) i, ())))
  acceptRelation lw (RelNest i n c ch) = armAccept lw relNestA [c, ch, i, n] (acceptIn lw ((word cardinalityWords)) c, (acceptRelation lw ch, (acceptRelation lw i, (acceptIn lw (nameS) n, ()))))
  acceptRelation lw (RelOrder i by) = armAccept lw relOrderA [by, i] (acceptIn lw ((seq1 (knot KOrdering))) by, (acceptRelation lw i, ()))
  acceptRelation lw (RelTake i c) = armAccept lw relTakeA [c, i] (acceptCount lw c, (acceptRelation lw i, ()))
  acceptRelation lw (RelNearest i by c) = armAccept lw relNearestA [by, c, i] (acceptIn lw (nameS) by, (acceptCount lw c, (acceptRelation lw i, ())))
  acceptRelation lw (RelPage i by f) = armAccept lw relPageA [by, f, i] (acceptIn lw ((seq1 (knot KOrdering))) by, (acceptIn lw ((word pageFormWords)) f, (acceptRelation lw i, ())))
  acceptRelation lw (RelValues (MkNonEmpty a as) ok ts) = armAccept lw relValuesA [MkValuesBody (MkNonEmpty a as) ok ts] (AccCons (plain (acceptAttribute lw a)) (acceptHeading lw as), acceptTuples lw ts)

  0 acceptRule : PrimLaws -> (x : RuleDesc) -> Accepts (SKnot {v = Inner} KRule) (encodeRule x)
  acceptRule lw (MkRule as s p) = recordAccept lw ruleF _ [as, p, s] (acceptIn lw ((seqOf (knot KAtom))) as, (acceptIn lw ((set1 (knot KProjected))) p, (acceptIn lw ((setOf (knot KExpr))) s, ())))

  0 acceptAtom : PrimLaws -> (x : AtomDesc) -> Accepts (SKnot {v = Inner} KAtom) (encodeAtom x)
  acceptAtom lw (MkAtom s bs) = recordAccept lw atomF _ [bs, s] (acceptIn lw ((setOf (knot KBinding))) bs, (acceptSource lw s, ()))

  0 acceptProjected : PrimLaws -> (x : ProjectedDesc) -> Accepts (SKnot {v = Inner} KProjected) (encodeProjected x)
  acceptProjected lw (MkProjected n h) = recordAccept lw projectedF _ [h, n] (acceptHead lw h, (acceptIn lw (nameS) n, ()))

  0 acceptHead : PrimLaws -> (x : HeadDesc) -> Accepts (SKnot {v = Inner} KHead) (encodeHead x)
  acceptHead lw (HeadTerm v) = armAccept lw headTermA [v] (acceptExpr lw v, ())
  acceptHead lw HeadCount = armAccept lw headCountA [] ()
  acceptHead lw HeadCountNatural = armAccept lw headCountNaturalA [] ()
  acceptHead lw (HeadAggregate f a) = armAccept lw headAggregateA [a, f] (acceptExpr lw a, (acceptIn lw ((word aggregateWords)) f, ()))

  0 acceptOrdering : PrimLaws -> (x : OrderingDesc) -> Accepts (SKnot {v = Inner} KOrdering) (encodeOrdering x)
  acceptOrdering lw (MkOrdering a d) = recordAccept lw orderingF _ [a, d] (acceptIn lw (nameS) a, (acceptIn lw ((word directionWords)) d, ()))

  0 acceptCount : PrimLaws -> (x : CountDesc) -> Accepts (SKnot {v = Inner} KCount) (encodeCount x)
  acceptCount lw (CountLiteral n) = armAccept lw countLiteralA [n] (acceptIn lw (intS) n, ())
  acceptCount lw (CountParam n) = armAccept lw countParamA [n] (acceptIn lw (nameS) n, ())

  0 acceptSpawn : PrimLaws -> (x : SpawnDesc) -> Accepts (SKnot {v = Inner} KSpawn) (encodeSpawn x)
  acceptSpawn lw (SpawnOne t i) = armAccept lw spawnOneA [i, t] (acceptIn lw ((setOf (knot KArgument))) i, (acceptIn lw (nameS) t, ()))
  acceptSpawn lw (SpawnEach o s t i) = armAccept lw spawnEachA [i, o, s, t] (acceptIn lw ((setOf (knot KArgument))) i, (acceptIn lw ((word spawnOfWords)) o, (acceptIn lw (nameS) s, (acceptIn lw (nameS) t, ()))))
  acceptSpawn lw (SpawnByArm a as) = armAccept lw spawnByArmA [as, a] (acceptIn lw ((set1 (knot KArmSpawns))) as, (acceptIn lw (nameS) a, ()))

  0 acceptArmSpawns : PrimLaws -> (x : ArmSpawnsDesc) -> Accepts (SKnot {v = Inner} KArmSpawns) (encodeArmSpawns x)
  acceptArmSpawns lw (MkArmSpawns t ss) = recordAccept lw armSpawnsF _ [ss, t] (acceptIn lw ((seqOf (knot KSpawn))) ss, (acceptIn lw (nameS) t, ()))

------------------------------------------------------------------------------------------------------------------------
-- Acceptance outside every knot
------------------------------------------------------------------------------------------------------------------------

||| A knot reads alike in either stratum.
0 knotStratum : (k : Knot) -> (h : Here) -> (j : Json) -> readIn (SKnot {v = Outer} k) h j = readIn (SKnot {v = Inner} k) h j
knotStratum k h (JObject _) = Refl
knotStratum k h (JArray _) = Refl
knotStratum k h (JString _) = Refl
knotStratum k h (JInt _) = Refl
knotStratum k h (JBool _) = Refl

0 andNotLast : (a, b, c : Bool) -> andB a (andB (not b) (not c)) = True -> c = False
andNotLast True False False _ = Refl
andNotLast True False True prf = absurd prf
andNotLast True True _ prf = absurd prf
andNotLast False _ _ prf = absurd prf

||| No member name of the format is `kind`.
0 kindNotMember : PrimLaws -> (n : WireName) -> ("kind" == n.text) = False
kindNotMember l (MkWireName t v) = trans (l.textSym "kind" t) (andNotLast _ _ _ v)

Uninhabited (Choice []) where
  uninhabited (Here _) impossible
  uninhabited (There _) impossible

||| An arm's `kind`, found among its members.
0 kindAt : PrimLaws -> (fs : Fields Outer WithKind ts) -> (tag : String) -> (hs : All ts)
        -> memberNamed "kind" (encodeFields Grizzle.Desc.Spec.encodeKnot fs tag hs) = Found (JString tag)
kindAt l (FMember n dc s fs) tag (x :: xs) with ("kind" == n.text) proof e
  kindAt l (FMember n dc s fs) tag (x :: xs) | False = kindAt l fs tag xs
  kindAt l (FMember n dc s fs) tag (x :: xs) | True = absurd (trans (sym e) (kindNotMember l n))
kindAt l (FKind fs) tag xs = Refl

||| The tag of the arm a choice picks.
public export
chosenTag : Arms v a tss -> Choice tss -> String
chosenTag (ALast arm) (Here _) = arm.tag.text
chosenTag (ALast _) (There c) = absurd c
chosenTag (ACons arm _) (Here _) = arm.tag.text
chosenTag (ACons _ rest) (There c) = chosenTag rest c

||| The members of the arm a choice picks, written.
public export
armMembers : Arms Outer a tss -> Choice tss -> List JsonMember
armMembers (ALast (MkArm t fs _ _)) (Here hs) = encodeFields Grizzle.Desc.Spec.encodeKnot fs t.text hs
armMembers (ALast _) (There c) = absurd c
armMembers (ACons (MkArm t fs _ _) _) (Here hs) = encodeFields Grizzle.Desc.Spec.encodeKnot fs t.text hs
armMembers (ACons (MkArm _ _ _ _) rest) (There c) = armMembers rest c

0 armsAre : (as : Arms Outer a tss) -> (c : Choice tss) -> encodeArms Grizzle.Desc.Spec.encodeKnot as c = JObject (armMembers as c)
armsAre (ALast (MkArm _ _ _ _)) (Here hs) = Refl
armsAre (ALast _) (There c) = absurd c
armsAre (ACons (MkArm _ _ _ _) _) (Here hs) = Refl
armsAre (ACons (MkArm _ _ _ _) rest) (There c) = armsAre rest c

0 chosenIn : (as : Arms v a tss) -> (c : Choice tss) -> Elem (chosenTag as c) (armTags as)
chosenIn (ALast arm) (Here _) = Here
chosenIn (ALast _) (There c) = absurd c
chosenIn (ACons arm _) (Here _) = Here
chosenIn (ACons _ rest) (There c) = There (chosenIn rest c)

0 chosenKind : PrimLaws -> (as : Arms Outer a tss) -> (c : Choice tss) -> memberNamed "kind" (armMembers as c) = Found (JString (chosenTag as c))
chosenKind l (ALast (MkArm t fs _ _)) (Here hs) = kindAt l fs t.text hs
chosenKind l (ALast _) (There c) = absurd c
chosenKind l (ACons (MkArm t fs _ _) _) (Here hs) = kindAt l fs t.text hs
chosenKind l (ACons (MkArm _ _ _ _) rest) (There c) = chosenKind l rest c

0 notTrue : (b : Bool) -> not b = True -> b = False
notTrue False _ = Refl
notTrue True prf = absurd prf

0 notInElem : PrimLaws -> (t : String) -> (us : List String) -> notIn t us = True -> Elem u us -> (t == u) = False
notInElem l t [] _ e = absurd e
notInElem l t (u :: us) p Here = trans (l.textSym t u) (notTrue _ (andBLeft p))
notInElem l t (_ :: us) p (There e) = notInElem l t us (andBRight p) e

0 justInjective : Found x = Found y -> x = y
justInjective Refl = Refl

0 stringInjective : JString x = JString y -> x = y
stringInjective Refl = Refl

mutual
  ||| Acceptance outside every knot: every value of a spec is written as a node the reader reads.
  export
  0 acceptOut : PrimLaws -> (s : Spec Outer a) -> (x : a) -> Accepts s (encodeOut Grizzle.Desc.Spec.encodeKnot s x)
  acceptOut l (SLeaf lf) x h = acceptLeaf l lf x h
  acceptOut l (SList Sequence s) xs h =
    let r = seqAccept s (encodeOutList Grizzle.Desc.Spec.encodeKnot s xs) (acceptOutAll l s xs) h 0 in (r.fst ** Builtin.fst r.snd)
  acceptOut l (SList Set s) xs h =
    let r = setJsonAccept l s (encodeOutList Grizzle.Desc.Spec.encodeKnot s xs) (acceptOutAll l s xs) h in (r.fst ** Builtin.fst r.snd)
  acceptOut l (SList1 Sequence s) (MkNonEmpty x xs) h =
    let r = seq1Accept s _ _ (AccCons (plain (acceptOut l s x)) (acceptOutAll l s xs)) h in (r.fst ** Builtin.fst r.snd)
  acceptOut l (SList1 Set s) (MkNonEmpty x xs) h =
    let r = setJson1Accept l s (encodeOut Grizzle.Desc.Spec.encodeKnot s x :: encodeOutList Grizzle.Desc.Spec.encodeKnot s xs) IsCons
              (AccCons (plain (acceptOut l s x)) (acceptOutAll l s xs)) h in
    (r.fst ** Builtin.fst r.snd)
  acceptOut l (SKnot k) x h = rewrite knotStratum k h (encodeKnot k x) in acceptKnot l k x h
  acceptOut l (SObj (MkObj _ (Record fs build) from fi cv asc)) x h with (from x)
    acceptOut l (SObj (MkObj _ (Record fs build) from fi cv asc)) x h | Here hs =
      let q = fieldsOut l fs "" hs h in (build q.fst ** mapGotEq _ q.snd build)
    acceptOut l (SObj (MkObj _ (Record fs build) from fi cv asc)) x h | There c = absurd c
  acceptOut l (SObj (MkObj _ (Sum as) from fi cv asc)) x h =
    rewrite armsAre as (from x) in sumOut l as (from x) (andBRight asc) h

  0 acceptOutAll : PrimLaws -> (s : Spec Outer a) -> (xs : List a) -> AllAccept s (\_ => ()) (encodeOutList Grizzle.Desc.Spec.encodeKnot s xs)
  acceptOutAll l s [] = AccNil
  acceptOutAll l s (x :: xs) = AccCons (plain (acceptOut l s x)) (acceptOutAll l s xs)

  0 fieldsOut : PrimLaws -> (fs : Fields Outer hk ts) -> (tag : String) -> (hs : All ts) -> (h : Here)
             -> IsGot (decodeFields KnotArms Grizzle.Desc.Spec.knotShape fs h tag (encodeFields Grizzle.Desc.Spec.encodeKnot fs tag hs))
  fieldsOut l FNil tag [] h = ([] ** Refl)
  fieldsOut l (FMember n dc s fs) tag (x :: xs) h =
    let r = acceptOut l s x (AtKey n.text :: h)
        q = fieldsOut l fs tag xs h in
    (r.fst :: q.fst ** memberGot l n dc s fs h tag _ _ r.fst q.fst r.snd q.snd)
  fieldsOut l (FKind fs) tag xs h = let q = fieldsOut l fs tag xs h in (q.fst ** kindGot l fs h tag _ q.fst q.snd)

  0 sumOut : PrimLaws -> (as : Arms Outer a tss) -> (c : Choice tss) -> distinctTexts (armTags as) = True -> (h : Here)
          -> IsGot (decodeShape KnotArms Grizzle.Desc.Spec.knotShape (Sum as) h (armMembers as c))
  sumOut l as c dist h with (memberNamed "kind" (armMembers as c)) proof e
    sumOut l as c dist h | Found (JString t) with (stringInjective (justInjective (trans (sym e) (chosenKind l as c))))
      sumOut l as c dist h | Found (JString _) | Refl = armOut l as as c dist h
    sumOut l as c dist h | Found (JObject _) = case trans (sym e) (chosenKind l as c) of Refl impossible
    sumOut l as c dist h | Found (JArray _) = case trans (sym e) (chosenKind l as c) of Refl impossible
    sumOut l as c dist h | Found (JInt _) = case trans (sym e) (chosenKind l as c) of Refl impossible
    sumOut l as c dist h | Found (JBool _) = case trans (sym e) (chosenKind l as c) of Refl impossible
    sumOut l as c dist h | Missing = case trans (sym e) (chosenKind l as c) of Refl impossible

  0 armOut : PrimLaws -> (every : Arms Outer a uss) -> (as : Arms Outer a tss) -> (c : Choice tss) -> distinctTexts (armTags as) = True
          -> (h : Here) -> IsGot (decodeArm KnotArms Grizzle.Desc.Spec.knotShape every as (chosenTag as c) h (armMembers as c))
  armOut l every (ALast (MkArm t fs inj _)) (Here hs) dist h with (t.text == t.text) proof e
    armOut l every (ALast (MkArm t fs inj _)) (Here hs) dist h | True =
      let q = fieldsOut l fs t.text hs h in (inj q.fst ** mapGotEq _ q.snd inj)
    armOut l every (ALast (MkArm t fs inj _)) (Here hs) dist h | False = absurd (trans (sym e) (l.textRefl t.text))
  armOut l every (ALast _) (There c) dist h = absurd c
  armOut l every (ACons (MkArm t fs inj _) rest) (Here hs) dist h with (t.text == t.text) proof e
    armOut l every (ACons (MkArm t fs inj _) rest) (Here hs) dist h | True =
      let q = fieldsOut l fs t.text hs h in (inj q.fst ** mapGotEq _ q.snd inj)
    armOut l every (ACons (MkArm t fs inj _) rest) (Here hs) dist h | False = absurd (trans (sym e) (l.textRefl t.text))
  armOut l every (ACons (MkArm t fs inj _) rest) (There c) dist h with (t.text == chosenTag rest c) proof e
    armOut l every (ACons (MkArm t fs inj _) rest) (There c) dist h | False = armOut l every rest c (andBRight dist) h
    armOut l every (ACons (MkArm t fs inj _) rest) (There c) dist h | True =
      absurd (trans (sym e) (notInElem l t.text (armTags rest) (andBLeft dist) (chosenIn rest c)))

------------------------------------------------------------------------------------------------------------------------
-- Acceptance: the layer stack
------------------------------------------------------------------------------------------------------------------------

||| Two layers alike in all a stack reads of them: their names and their bases' names.
public export
0 Alike : SchemaDesc -> SchemaDesc -> Type
Alike s t = (s.name = t.name, s.bases.names = t.bases.names)

||| Two stacks of layers alike, position by position, each layer's bases the same.
public export
data StackAlike : Stack m -> Stack m -> Type where
  AlikeLin : StackAlike Lin Lin
  AlikeSnoc : {0 st, st' : Stack m} -> {0 l, l' : StackedLayer m} -> StackAlike st st' -> Alike l.schema l'.schema
           -> l.bases = l'.bases -> StackAlike (st :< l) (st' :< l')

||| Layers alike, one by one.
public export
data LayersAlike : List SchemaDesc -> List SchemaDesc -> Type where
  NoLayers : LayersAlike [] []
  MoreLayers : Alike s t -> LayersAlike ss ts -> LayersAlike (s :: ss) (t :: ts)

0 nameIndexAlike : {m : Nat} -> {0 st, st' : Stack m} -> StackAlike st st' -> (n : Name) -> nameIndex st n = nameIndex st' n
nameIndexAlike AlikeLin n = Refl
nameIndexAlike {m = S k} (AlikeSnoc {l} {l'} r (nm, _) _) n =
  rewrite nm in rewrite nameIndexAlike r n in Refl

0 resolveAlike : {m : Nat} -> {st, st' : Stack m} -> StackAlike st st' -> (i, b : Nat) -> (ns : List Name)
              -> resolveBases st i b ns = resolveBases st' i b ns
resolveAlike r i b [] = Refl
resolveAlike {st} {st'} r i b (n :: ns) with (nameIndex st n) proof e
  resolveAlike {st} {st'} r i b (n :: ns) | Found f =
    rewrite trans (sym (nameIndexAlike r n)) e in cong (map (f ::)) (resolveAlike r i (S b) ns)
  resolveAlike {st} {st'} r i b (n :: ns) | Missing = rewrite trans (sym (nameIndexAlike r n)) e in Refl

||| Layers alike stacked onto stacks alike stack alike.
0 ontoAlike : {m : Nat} -> {st, st' : Stack (S m)} -> StackAlike st st' -> (i : Nat) -> (ss, ts : List SchemaDesc)
           -> LayersAlike ss ts -> (n : Nat) -> (r : Stack (S n)) -> stackOnto st i ss = Right (n ** r)
           -> (r' : Stack (S n) ** (stackOnto st' i ts = Right (n ** r'), StackAlike r r'))
ontoAlike {st'} a i [] [] NoLayers _ _ Refl = (st' ** (Refl, a))
ontoAlike {st} {st'} a i (s :: ss) (t :: ts) (MoreLayers (nm, bn) rest) n r prf with (nameIndex st s.name) proof e1
  ontoAlike {st} {st'} a i (s :: ss) (t :: ts) (MoreLayers (nm, bn) rest) n r prf | Found _ = absurd prf
  ontoAlike {st} {st'} a i (s :: ss) (t :: ts) (MoreLayers (nm, bn) rest) n r prf | Missing with (resolveBases st i 0 s.bases.names) proof e2
    ontoAlike {st} {st'} a i (s :: ss) (t :: ts) (MoreLayers (nm, bn) rest) n r prf | Missing | Left _ = absurd prf
    ontoAlike {st} {st'} a i (s :: ss) (t :: ts) (MoreLayers (nm, bn) rest) n r prf | Missing | Right bs =
      let q = ontoAlike (AlikeSnoc {l = MkStackedLayer s bs} {l' = MkStackedLayer t bs} a (nm, bn) Refl) (S i) ss ts rest n r prf
          noName = trans (cong (nameIndex st') (sym nm)) (trans (sym (nameIndexAlike a s.name)) e1)
          resolved = trans (cong (resolveBases st' i 0) (sym bn)) (trans (sym (resolveAlike a i 0 s.bases.names)) e2) in
      (q.fst ** (rewrite noName in rewrite resolved in fst q.snd, snd q.snd))

||| Layers alike read in order stack alike.
0 inOrderAlike : (ss, ts : Base.Prelude.NonEmpty SchemaDesc) -> LayersAlike (neToList ss) (neToList ts) -> (n : Nat) -> (r : Stack (S n))
              -> stackInOrder ss = Right (n ** r) -> (r' : Stack (S n) ** (stackInOrder ts = Right (n ** r'), StackAlike r r'))
inOrderAlike (MkNonEmpty s ss) (MkNonEmpty t ts) (MoreLayers (nm, bn) rest) n r prf with (resolveBases Lin 0 0 s.bases.names) proof e
  inOrderAlike (MkNonEmpty s ss) (MkNonEmpty t ts) (MoreLayers (nm, bn) rest) n r prf | Left _ = absurd prf
  inOrderAlike (MkNonEmpty s ss) (MkNonEmpty t ts) (MoreLayers (nm, bn) rest) n r prf | Right bs =
    let q = ontoAlike (AlikeSnoc {l = MkStackedLayer s bs} {l' = MkStackedLayer t bs} AlikeLin (nm, bn) Refl) 1 ss ts rest n r prf in
    (q.fst ** (rewrite sym bn in rewrite e in fst q.snd, snd q.snd))

0 entriesAlike : {m : Nat} -> {0 st, st' : Stack m} -> StackAlike st st' -> (acc : List LayerEntry) -> entries st acc = entries st' acc
entriesAlike AlikeLin acc = Refl
entriesAlike {m = S k} (AlikeSnoc {l} {l'} r (nm, bn) bs) acc = rewrite nm in rewrite bn in rewrite bs in entriesAlike r _

0 repeatedAlike : {m : Nat} -> {st, st' : Stack m} -> StackAlike st st' -> repeatedIn st = repeatedIn st'
repeatedAlike AlikeLin = Refl
repeatedAlike {m = S k} (AlikeSnoc {st = s0} {st' = s0'} {l} {l'} r (nm, bn) bs) with (repeatedIn s0') proof e
  repeatedAlike {m = S k} (AlikeSnoc {st = s0} {st' = s0'} {l} {l'} r (nm, bn) bs) | Found f = rewrite repeatedAlike r in rewrite e in Refl
  repeatedAlike {m = S k} (AlikeSnoc {st = s0} {st' = s0'} {l} {l'} r (nm, bn) bs) | Missing with (nameIndex s0' l'.schema.name) proof e2
    repeatedAlike {m = S k} (AlikeSnoc {st = s0} {st' = s0'} {l} {l'} r (nm, bn) bs) | Missing | Found _ =
      rewrite repeatedAlike r in rewrite e in rewrite nameIndexAlike r l.schema.name in rewrite nm in rewrite e2 in rewrite nm in Refl
    repeatedAlike {m = S k} (AlikeSnoc {st = s0} {st' = s0'} {l} {l'} r (nm, bn) bs) | Missing | Missing =
      rewrite repeatedAlike r in rewrite e in rewrite nameIndexAlike r l.schema.name in rewrite nm in rewrite e2 in Refl

0 indicesAlike : {m : Nat} -> {st, st' : Stack m} -> StackAlike st st' -> (ns : List Name) -> baseIndices st ns = baseIndices st' ns
indicesAlike r [] = Refl
indicesAlike r (n :: ns) = rewrite nameIndexAlike r n in rewrite indicesAlike r ns in Refl

0 basesAgreeAlike : {m : Nat} -> {st, st' : Stack m} -> StackAlike st st' -> (es : List LayerEntry) -> basesAgree st es = basesAgree st' es
basesAgreeAlike r [] = Refl
basesAgreeAlike r (MkLayerEntry _ _ ns bs :: rest) = rewrite indicesAlike r ns in rewrite basesAgreeAlike r rest in Refl

||| Stacks alike are alike in their first fault.
0 faultAlike : {n : Nat} -> {st, st' : Stack (S n)} -> StackAlike st st' -> firstLayerFault st = firstLayerFault st'
faultAlike {st'} r = rewrite repeatedAlike r in rewrite entriesAlike r [] in rewrite basesAgreeAlike r (entries st' []) in Refl

-- What a written description says of its layers ------------------------------------------------------------------------

||| An object's member by name (JBool False for none): a probe proofs read a written node through.
memberOf : WireName -> Json -> Json
memberOf k (JObject ms) = case memberNamed k.text ms of
  Found j => j
  Missing => JBool False
memberOf _ _ = JBool False

0 arrayInjective : JArray x = JArray y -> x = y
arrayInjective Refl = Refl

||| Names written alike are the same names.
0 namesWritten : (xs, ys : List Name) -> map (\n => JString n.text) xs = map (\n => JString n.text) ys -> xs = ys
namesWritten [] [] _ = Refl
namesWritten (x :: xs) (y :: ys) prf =
  let (h, t) = consInjective prf in cong2 (::) (nameExt x y (stringInjective h)) (namesWritten xs ys t)
namesWritten [] (_ :: _) prf = case prf of Refl impossible
namesWritten (_ :: _) [] prf = case prf of Refl impossible

||| Layers written alike are alike: the same names, the same bases.
0 layerWritten : (s, t : SchemaDesc) -> encodeOut Grizzle.Desc.Spec.encodeKnot (SObj Grizzle.Desc.Spec.schemaObj) s
                                      = encodeOut Grizzle.Desc.Spec.encodeKnot (SObj Grizzle.Desc.Spec.schemaObj) t -> Alike s t
layerWritten (MkSchema n b _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _) (MkSchema n' b' _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _) prf =
  ( nameExt n n' (stringInjective (cong (memberOf (wire "name")) prf))
  , namesWritten b.names b'.names (arrayInjective (cong (memberOf (wire "bases")) prf)) )

0 layersWritten : (xs, ys : List SchemaDesc)
               -> encodeOutList Grizzle.Desc.Spec.encodeKnot (SObj Grizzle.Desc.Spec.schemaObj) xs
                = encodeOutList Grizzle.Desc.Spec.encodeKnot (SObj Grizzle.Desc.Spec.schemaObj) ys
               -> LayersAlike xs ys
layersWritten [] [] _ = NoLayers
layersWritten (x :: xs) (y :: ys) prf = let (h, t) = consInjective prf in MoreLayers (layerWritten x y h) (layersWritten xs ys t)
layersWritten [] (_ :: _) prf = case prf of Refl impossible
layersWritten (_ :: _) [] prf = case prf of Refl impossible

0 pgBindingFaultAlike : {m : Nat} -> {st, st' : Stack m} -> StackAlike st st' -> (i : Nat) -> (seen : List Name) -> (bs : List PgSchemaBinding)
                     -> pgBindingFault st i seen bs = pgBindingFault st' i seen bs
pgBindingFaultAlike _ _ _ [] = Refl
pgBindingFaultAlike r i seen (MkPgSchemaBinding l p :: rest) with (nameIndex st' l) proof e
  pgBindingFaultAlike r i seen (MkPgSchemaBinding l p :: rest) | Missing =
    rewrite nameIndexAlike r l in rewrite e in Refl
  pgBindingFaultAlike r i seen (MkPgSchemaBinding l p :: rest) | Found _ =
    rewrite nameIndexAlike r l in rewrite e in
    case checkBool (elem l seen) of
      IsTrue e1 => rewrite e1 in Refl
      IsFalse e1 => rewrite e1 in
        case checkBool (p == l) of
          IsTrue e2 => rewrite e2 in Refl
          IsFalse e2 => rewrite e2 in pgBindingFaultAlike r (S i) (l :: seen) rest

0 pgSchemaFaultAlike : {n : Nat} -> {st, st' : Stack (S n)} -> StackAlike st st' -> (pg : PgSchemaLayout)
                    -> pgSchemaFault st pg = pgSchemaFault st' pg
pgSchemaFaultAlike _ OwnPgSchemas = Refl
pgSchemaFaultAlike {st} {st'} r (MappedPgSchemas bs) = go (pgBindingFaultAlike r 0 [] (neToList bs))
  where
    0 go : pgBindingFault st 0 [] (neToList bs) = pgBindingFault st' 0 [] (neToList bs)
        -> pgSchemaFault st (MappedPgSchemas bs) = pgSchemaFault st' (MappedPgSchemas bs)
    go eq with (pgBindingFault st 0 [] (neToList bs)) | (pgBindingFault st' 0 [] (neToList bs))
      go Refl | Found f | Found f = Refl
      go Refl | Missing | Missing with (pgBindingsOrdered bs)
        go Refl | Missing | Missing | True = Refl
        go Refl | Missing | Missing | False = Refl
      go eq | Found _ | Missing = case eq of Refl impossible
      go eq | Missing | Found _ = case eq of Refl impossible

0 pgBindingFaultMissingOrdered : {n : Nat} -> (st : Stack (S n)) -> (bs : Base.Prelude.NonEmpty PgSchemaBinding)
                              -> pgSchemaFault st (MappedPgSchemas bs) = Missing -> pgBindingsOrdered bs = True
pgBindingFaultMissingOrdered st bs prf with (pgBindingFault st 0 [] (neToList bs))
  pgBindingFaultMissingOrdered st bs prf | Found f = case prf of Refl impossible
  pgBindingFaultMissingOrdered st bs prf | Missing with (pgBindingsOrdered bs)
    pgBindingFaultMissingOrdered st bs Refl | Missing | True = Refl
    pgBindingFaultMissingOrdered st bs prf | Missing | False = case prf of Refl impossible

0 pgBindingOut : (b : PgSchemaBinding) -> encodeOut Grizzle.Desc.Spec.encodeKnot (SObj Grizzle.Desc.Spec.pgSchemaBindingObj) b = Grizzle.Desc.Ast.pgBindingJson b
pgBindingOut (MkPgSchemaBinding l p) = Refl

0 pgBindingsOutList : (bs : List PgSchemaBinding)
                   -> encodeOutList Grizzle.Desc.Spec.encodeKnot (SObj Grizzle.Desc.Spec.pgSchemaBindingObj) bs = map Grizzle.Desc.Ast.pgBindingJson bs
pgBindingsOutList [] = Refl
pgBindingsOutList (b :: bs) = cong2 (::) (pgBindingOut b) (pgBindingsOutList bs)

0 pgBindingWritten : (a, b : PgSchemaBinding) -> Grizzle.Desc.Ast.pgBindingJson a = Grizzle.Desc.Ast.pgBindingJson b -> a = b
pgBindingWritten (MkPgSchemaBinding l1 p1) (MkPgSchemaBinding l2 p2) prf =
  rewrite nameExt l1 l2 (stringInjective (cong (memberOf (wire "layer")) prf)) in
  rewrite nameExt p1 p2 (stringInjective (cong (memberOf (wire "pgSchema")) prf)) in Refl

0 pgBindingsWritten : (xs, ys : List PgSchemaBinding) -> map Grizzle.Desc.Ast.pgBindingJson xs = map Grizzle.Desc.Ast.pgBindingJson ys -> xs = ys
pgBindingsWritten [] [] _ = Refl
pgBindingsWritten (x :: xs) (y :: ys) prf =
  let (h, t) = consInjective prf in
  cong2 (::) (pgBindingWritten x y h) (pgBindingsWritten xs ys t)
pgBindingsWritten [] (_ :: _) prf = case prf of Refl impossible
pgBindingsWritten (_ :: _) [] prf = case prf of Refl impossible

||| Two descriptions written alike name one root and layers alike.
0 rawWritten : (r, r' : RawDesc) -> encodeOut Grizzle.Desc.Spec.encodeKnot (SObj Grizzle.Desc.Spec.descriptionObj) r
                                  = encodeOut Grizzle.Desc.Spec.encodeKnot (SObj Grizzle.Desc.Spec.descriptionObj) r'
            -> (r.root.text = r'.root.text, LayersAlike (neToList r.schemas) (neToList r'.schemas))
rawWritten (MkRawDesc root (MkNonEmpty s ss)) (MkRawDesc root' (MkNonEmpty t ts)) prf =
  let (h, rest) = consInjective (arrayInjective (cong (memberOf (wire "schemas")) prf)) in
  (stringInjective (cong (memberOf (wire "root")) prf), MoreLayers (layerWritten s t h) (layersWritten ss ts rest))

||| Two mapped descriptions (whose pgSchemas are already ordered) written alike hold the same pgSchemas, root, and layers alike.
0 mappedRawWritten : (r, r' : MappedRawDesc)
                  -> pgBindingsOrdered r.pgSchemas = True -> pgBindingsOrdered r'.pgSchemas = True
                  -> encodeOut Grizzle.Desc.Spec.encodeKnot (SObj Grizzle.Desc.Spec.mappedDescriptionObj) r
                   = encodeOut Grizzle.Desc.Spec.encodeKnot (SObj Grizzle.Desc.Spec.mappedDescriptionObj) r'
                  -> (r.pgSchemas = r'.pgSchemas, r.root.text = r'.root.text, LayersAlike (neToList r.schemas) (neToList r'.schemas))
mappedRawWritten (MkMappedRawDesc (MkNonEmpty b bs) root (MkNonEmpty s ss)) (MkMappedRawDesc (MkNonEmpty b' bs') root' (MkNonEmpty t ts)) ord1 ord2 prf =
  let pgEq0 = cong (memberOf (wire "pgSchemas")) prf
      lhsSet = trans (cong setJson (cong2 (::) (pgBindingOut b) (pgBindingsOutList bs))) (setAscending (pgBindingJson b :: map pgBindingJson bs) ord1)
      rhsSet = trans (cong setJson (cong2 (::) (pgBindingOut b') (pgBindingsOutList bs'))) (setAscending (pgBindingJson b' :: map pgBindingJson bs') ord2)
      pgArrEq = arrayInjective (trans (sym lhsSet) (trans pgEq0 rhsSet))
      sameB = neListEq (MkNonEmpty b bs) (MkNonEmpty b' bs') (pgBindingsWritten (b :: bs) (b' :: bs') pgArrEq)
      (h, rest) = consInjective (arrayInjective (cong (memberOf (wire "schemas")) prf)) in
  (sameB, stringInjective (cong (memberOf (wire "root")) prf), MoreLayers (layerWritten s t h) (layersWritten ss ts rest))

||| A stack read in order alike to a sound one, whose top the root names: the reader stacks the description.
0 stackHolds : PrimLaws -> (root : Name) -> (ss : Base.Prelude.NonEmpty SchemaDesc) -> (n : Nat) -> (st : Stack (S n))
            -> stackInOrder ss = Right (n ** st) -> (topName st).text = root.text -> firstLayerFault st = Missing
            -> (d : SemanticDesc ** stackDesc (MkRawDesc root ss) = Holds d)
stackHolds l root ss n st e rootIs sound with (stackInOrder ss)
  stackHolds l root ss n st e rootIs sound | Left _ = case e of Refl impossible
  stackHolds l root ss n st Refl rootIs sound | Right (n ** st) with ((topName st).text == root.text) proof et
      stackHolds l root ss n st Refl rootIs sound | Right (n ** st) | True with (firstLayerFault st) proof ef
        stackHolds l root ss n st Refl rootIs sound | Right (n ** st) | True | Missing = (_ ** Refl)
        stackHolds l root ss n st Refl rootIs sound | Right (n ** st) | True | Found _ = case sound of Refl impossible
      stackHolds l root ss n st Refl rootIs sound | Right (n ** st) | False =
        absurd (trans (sym et) (rewrite rootIs in l.textRefl root.text))

0 stackMappedHolds : PrimLaws -> (bs : Base.Prelude.NonEmpty PgSchemaBinding) -> (root : Name) -> (ss : Base.Prelude.NonEmpty SchemaDesc)
                  -> (n : Nat) -> (st : Stack (S n))
                  -> stackInOrder ss = Right (n ** st) -> (topName st).text = root.text -> firstLayerFault st = Missing
                  -> pgSchemaFault st (MappedPgSchemas bs) = Missing
                  -> (d : SemanticDesc ** stackDescMapped (MkMappedRawDesc bs root ss) = Holds d)
stackMappedHolds l bs root ss n st e rootIs sound pgSound with (stackInOrder ss)
  stackMappedHolds l bs root ss n st e rootIs sound pgSound | Left _ = case e of Refl impossible
  stackMappedHolds l bs root ss n st Refl rootIs sound pgSound | Right (n ** st) with ((topName st).text == root.text) proof et
      stackMappedHolds l bs root ss n st Refl rootIs sound pgSound | Right (n ** st) | True with (firstLayerFault st) proof ef
        stackMappedHolds l bs root ss n st Refl rootIs sound pgSound | Right (n ** st) | True | Missing with (pgSchemaFault st (MappedPgSchemas bs)) proof ep
          stackMappedHolds l bs root ss n st Refl rootIs sound pgSound | Right (n ** st) | True | Missing | Missing = (_ ** Refl)
          stackMappedHolds l bs root ss n st Refl rootIs sound pgSound | Right (n ** st) | True | Missing | Found _ = case pgSound of Refl impossible
        stackMappedHolds l bs root ss n st Refl rootIs sound pgSound | Right (n ** st) | True | Found _ = case sound of Refl impossible
      stackMappedHolds l bs root ss n st Refl rootIs sound pgSound | Right (n ** st) | False =
        absurd (trans (sym et) (rewrite rootIs in l.textRefl root.text))

0 topAlike : {n : Nat} -> {0 st, st' : Stack (S n)} -> StackAlike st st' -> (topName st).text = (topName st').text
topAlike (AlikeSnoc _ (nm, _) _) = cong (.text) nm

firstKey : Json -> String
firstKey (JObject ((k, _) :: _)) = k
firstKey _ = ""

0 descFormAccepted : PrimLaws -> (d : SemanticDesc) -> (raw : RawDescForm)
                  -> encodeRawForm raw = encodeDescJson d
                  -> (pgOrd : case raw of { RawOwn _ => (); RawMapped r => pgBindingsOrdered r.pgSchemas = True })
                  -> (d' : SemanticDesc ** stackDescForm raw = Holds d')
descFormAccepted l (MkSemanticDesc {below} (st :< top) OwnPgSchemas restacks sound pgSound) (RawOwn (MkRawDesc root ss)) prf _ =
  let (rootIs, alike) = rawWritten (MkRawDesc top.schema.name (layersAbove st top.schema [])) (MkRawDesc root ss) (trans (sym (descAs _)) (sym prf))
      (st' ** (e, sa)) = inOrderAlike (itemsOf (st :< top)) ss alike below (st :< top) restacks in
  stackHolds l root ss below st' e (trans (sym (topAlike sa)) rootIs) (trans (sym (faultAlike sa)) sound)
descFormAccepted l (MkSemanticDesc {below} (st :< top) (MappedPgSchemas bs) restacks sound pgSound) (RawMapped (MkMappedRawDesc bs' root ss)) prf ord' =
  let ord1 = pgBindingFaultMissingOrdered (st :< top) bs pgSound
      (sameB, rootIs, alike) =
        mappedRawWritten (MkMappedRawDesc bs top.schema.name (layersAbove st top.schema [])) (MkMappedRawDesc bs' root ss)
          ord1 ord' (trans (sym (descAs _)) (sym prf))
      (st' ** (e, sa)) = inOrderAlike (itemsOf (st :< top)) ss alike below (st :< top) restacks
      pgSound' = replace {p = \x => pgSchemaFault st' (MappedPgSchemas x) = Missing} sameB (trans (sym (pgSchemaFaultAlike sa (MappedPgSchemas bs))) pgSound) in
  stackMappedHolds l bs' root ss below st' e (trans (sym (topAlike sa)) rootIs) (trans (sym (faultAlike sa)) sound) pgSound'
descFormAccepted l d@(MkSemanticDesc (_ :< _) OwnPgSchemas _ _ _) (RawMapped (MkMappedRawDesc _ _ _)) prf _ =
  case cong firstKey (trans prf (descAs d)) of Refl impossible
descFormAccepted l d@(MkSemanticDesc (_ :< _) (MappedPgSchemas _) _ _ _) (RawOwn (MkRawDesc _ _)) prf _ =
  case cong firstKey (trans prf (descAs d)) of Refl impossible

------------------------------------------------------------------------------------------------------------------------
-- Acceptance: the span table
------------------------------------------------------------------------------------------------------------------------

0 pathExt : (a, b : ProjectPath) -> a.text = b.text -> a = b
pathExt (MkProjectPath t p) (MkProjectPath t q) Refl = rewrite boolUip p q in Refl

||| Files written alike are the same files.
0 filesWritten : (xs, ys : List ProjectPath) -> fileNodes xs = fileNodes ys -> xs = ys
filesWritten [] [] _ = Refl
filesWritten (x :: xs) (y :: ys) prf =
  let (h, t) = consInjective prf in cong2 (::) (pathExt x y (stringInjective h)) (filesWritten xs ys t)
filesWritten [] (_ :: _) prf = case prf of Refl impossible
filesWritten (_ :: _) [] prf = case prf of Refl impossible

0 positiveExt : (a, b : PositiveInt) -> a.value = b.value -> a = b
positiveExt (MkPositiveInt v p) (MkPositiveInt v q) Refl = rewrite boolUip p q in Refl

0 safeNatExt : (a, b : SafeNat) -> a.value = b.value -> a = b
safeNatExt (MkSafeNat v p) (MkSafeNat v q) Refl = rewrite boolUip p q in Refl

0 intInjective : JInt x = JInt y -> x = y
intInjective Refl = Refl

0 natWritten : PrimLaws -> (a, b : Nat) -> natToInteger a = natToInteger b -> a = b
natWritten l a b prf = trans (sym (l.natBack a)) (trans (cong integerToNat prf) (l.natBack b))

||| Spans written alike are the same spans.
0 rawSpanWritten : PrimLaws -> (r, r' : RawSpan)
                -> encodeOut Grizzle.Desc.Spec.encodeKnot (SObj Grizzle.Desc.Decode.rawSpanObj) r = encodeOut Grizzle.Desc.Spec.encodeKnot (SObj Grizzle.Desc.Decode.rawSpanObj) r'
                -> r = r'
rawSpanWritten l (MkRawSpan c f li n) (MkRawSpan c' f' li' n') prf =
  rewrite positiveExt c c' (intInjective (cong (memberOf (wire "column")) prf)) in
  rewrite safeNatExt f f' (natWritten l _ _ (intInjective (cong (memberOf (wire "file")) prf))) in
  rewrite positiveExt li li' (intInjective (cong (memberOf (wire "line")) prf)) in
  rewrite safeNatExt n n' (natWritten l _ _ (intInjective (cong (memberOf (wire "node")) prf))) in Refl

0 rawSpansWritten : PrimLaws -> (rs, rs' : List RawSpan)
                 -> encodeOutList Grizzle.Desc.Spec.encodeKnot (SObj Grizzle.Desc.Decode.rawSpanObj) rs
                  = encodeOutList Grizzle.Desc.Spec.encodeKnot (SObj Grizzle.Desc.Decode.rawSpanObj) rs'
                 -> rs = rs'
rawSpansWritten l [] [] _ = Refl
rawSpansWritten l (r :: rs) (r' :: rs') prf =
  let (h, t) = consInjective prf in cong2 (::) (rawSpanWritten l r r' h) (rawSpansWritten l rs rs' t)
rawSpansWritten l [] (_ :: _) prf = case prf of Refl impossible
rawSpansWritten l (_ :: _) [] prf = case prf of Refl impossible

||| A span as its members are written.
rawOf : NodeSpan n f -> RawSpan
rawOf s = MkRawSpan s.column s.file s.line s.node

0 spansAsRaw : (ss : List (NodeSpan n f))
            -> map Grizzle.Desc.Encode.nodeSpanJson ss = encodeOutList Grizzle.Desc.Spec.encodeKnot (SObj Grizzle.Desc.Decode.rawSpanObj) (map Canonical.rawOf ss)
spansAsRaw [] = Refl
spansAsRaw (s :: ss) = cong (Grizzle.Desc.Encode.nodeSpanJson s ::) (spansAsRaw ss)

||| Spans each below their bounds and ascending by node are read.
0 spanListOf : (nodes, files, i : Nat) -> (prev : Lookup Nat) -> (ss : List (NodeSpan nodes files)) -> spansAscend prev ss = True
            -> (ss' : List (NodeSpan nodes files) ** spanList nodes files i prev (map Canonical.rawOf ss) = Holds ss')
spanListOf nodes files i prev [] _ = ([] ** Refl)
spanListOf nodes files i Missing (MkNodeSpan n nb f fb li c :: rest) asc with (checkBool (n.value < nodes))
  spanListOf nodes files i Missing (MkNodeSpan n nb f fb li c :: rest) asc | IsFalse no = absurd (trans (sym nb) no)
  spanListOf nodes files i Missing (MkNodeSpan n nb f fb li c :: rest) asc | IsTrue _ with (checkBool (f.value < files))
    spanListOf nodes files i Missing (MkNodeSpan n nb f fb li c :: rest) asc | IsTrue _ | IsFalse no = absurd (trans (sym fb) no)
    spanListOf nodes files i Missing (MkNodeSpan n nb f fb li c :: rest) asc | IsTrue _ | IsTrue _ =
      let r = spanListOf nodes files (S i) (Found n.value) rest asc in (_ ** rewrite r.snd in Refl)
spanListOf nodes files i (Found p) (MkNodeSpan n nb f fb li c :: rest) asc with (checkBool (n.value < nodes))
  spanListOf nodes files i (Found p) (MkNodeSpan n nb f fb li c :: rest) asc | IsFalse no = absurd (trans (sym nb) no)
  spanListOf nodes files i (Found p) (MkNodeSpan n nb f fb li c :: rest) asc | IsTrue _ with (checkBool (f.value < files))
    spanListOf nodes files i (Found p) (MkNodeSpan n nb f fb li c :: rest) asc | IsTrue _ | IsFalse no = absurd (trans (sym fb) no)
    spanListOf nodes files i (Found p) (MkNodeSpan n nb f fb li c :: rest) asc | IsTrue _ | IsTrue _ with (p < n.value) proof lt
      spanListOf nodes files i (Found p) (MkNodeSpan n nb f fb li c :: rest) asc | IsTrue _ | IsTrue _ | True =
        let r = spanListOf nodes files (S i) (Found n.value) rest asc in (_ ** rewrite r.snd in Refl)
      spanListOf nodes files i (Found p) (MkNodeSpan n nb f fb li c :: rest) asc | IsTrue _ | IsTrue _ | False = absurd asc

||| A span table's spans and files, as written, are read as a table.
0 spansOfHolds : (nodes : Nat) -> (h : Here) -> (files : List ProjectPath) -> (spans : List (NodeSpan nodes (length files)))
              -> ascendingFrom AtFirst (fileNodes files) = True -> spansAscend Missing spans = True
              -> (t : SpanTable nodes ** spansOf nodes h files (map Canonical.rawOf spans) = Holds t)
spansOfHolds nodes h files spans fo so with (spanList nodes (length files) 0 Missing (map Canonical.rawOf spans)) proof e
  spansOfHolds nodes h files spans fo so | Holds ss with (checkBool (ascendingFrom AtFirst (fileNodes files)))
    spansOfHolds nodes h files spans fo so | Holds ss | IsTrue _ = (_ ** Refl)
    spansOfHolds nodes h files spans fo so | Holds ss | IsFalse no = absurd (trans (sym fo) no)
  spansOfHolds nodes h files spans fo so | Fails _ _ =
    let r = spanListOf nodes (length files) 0 Missing spans so in case trans (sym e) r.snd of Refl impossible

||| Every span table written is read: its files, a set in its one order, read as themselves, and its spans, each below
||| its bounds and ascending by node, read as themselves.
export
0 spanAccepted : PrimLaws -> (nodes : Nat) -> (h : Here) -> (t : SpanTable nodes)
              -> (t' : SpanTable nodes ** Decode.spanTable nodes h (Encode.spanTable t) = Holds t')
spanAccepted l nodes h (MkSpanTable files spans fo so) =
  let fset = acceptOut l (SList Set (SLeaf LProjectPath)) files (AtKey "files" :: h)
      filesJson = trans (cong setJson (sym (fileNodesOut files))) (setAscending (fileNodes files) fo)
      fgot = replace {p = \j => readIn (SList {v = Outer} Set (SLeaf LProjectPath)) (AtKey "files" :: h) j = Got fset.fst} filesJson fset.snd
      (filesEq, _) = canonSetOut l (SLeaf LProjectPath) (AtKey "files" :: h) 0 AtFirst (fileNodes files) fset.fst fgot
      sameFiles = filesWritten files fset.fst (sym (trans (fileNodesOut fset.fst) filesEq))
      rset = acceptOut l (SList Sequence (SObj Grizzle.Desc.Decode.rawSpanObj)) (map Canonical.rawOf spans) (AtKey "spans" :: h)
      rawsEq = canonOut l (SList Sequence (SObj Grizzle.Desc.Decode.rawSpanObj)) (AtKey "spans" :: h) _ rset.fst rset.snd
      sameRaws = rawSpansWritten l rset.fst (map Canonical.rawOf spans) (arrayInjective rawsEq)
      filesRead : (decodeSet KnotArms Grizzle.Desc.Spec.knotShape {v = Outer} (SLeaf LProjectPath) (AtKey "files" :: h) 0 AtFirst (fileNodes files) = Got files)
        = trans fgot (cong Got (sym sameFiles))
      spansRead : (decodeSeq KnotArms Grizzle.Desc.Spec.knotShape (SObj Grizzle.Desc.Decode.rawSpanObj) (AtKey "spans" :: h) 0
                     (encodeOutList Grizzle.Desc.Spec.encodeKnot (SObj Grizzle.Desc.Decode.rawSpanObj) (map Canonical.rawOf spans)) = Got (map Canonical.rawOf spans))
        = trans rset.snd (cong Got sameRaws)
      table = spansOfHolds nodes h files spans fo so in
  (table.fst ** rewrite spanTableAs (MkSpanTable files spans fo so) in rewrite spansAsRaw spans in
                rewrite filesRead in rewrite spansRead in table.snd)


------------------------------------------------------------------------------------------------------------------------
-- Acceptance: the compile input
------------------------------------------------------------------------------------------------------------------------

-- Each reading named as the step after it states it, proved over abstract arguments: a proof over a whole compile input
-- converts between them by these, never by unfolding a reader over a concrete spec.
0 readInIs : (s : Spec v a) -> (h : Here) -> (j : Json) -> readIn s h j = decode KnotArms Grizzle.Desc.Spec.knotShape s h j
readInIs s h j = Refl

0 readOfIs : (o : Obj a) -> (h : Here) -> (j : Json) -> readOf o h j = readIn (SObj o) h j
readOfIs o h j = Refl

0 spanTableIndex : {a, b : Nat} -> (e : a = b) -> (t : SpanTable b) -> Encode.spanTable (replace {p = SpanTable} (sym e) t) = Encode.spanTable t
spanTableIndex Refl t = Refl

||| An object written is read, its reading as the reader of a compile input names it.
0 objRead : PrimLaws -> (o : Obj a) -> (h : Here) -> (x : a) -> (j : Json) -> j = encodeOut Grizzle.Desc.Spec.encodeKnot (SObj o) x
         -> (y : a ** (readObj o h j = Holds y, decode KnotArms Grizzle.Desc.Spec.knotShape (SObj o) h j = Got y))
objRead l o h x j e =
  let acc = acceptOut l (SObj o) x h
      got = replace {p = \k => readIn (SObj o) h k = Got acc.fst} (sym e) acc.snd in
  (acc.fst ** (trans (readObjIs o h j) (cong fromReading (trans (readOfIs o h j) got)), trans (sym (readInIs (SObj o) h j)) got))

0 decodeSet1Ordered : PrimLaws -> {0 a : Type} -> (s : Spec Outer a) -> (h : Here) -> (j : Json) -> (ne : NonEmpty a)
                   -> decode KnotArms Grizzle.Desc.Spec.knotShape (SList1 Set s) h j = Got ne
                   -> ascendingFrom AtFirst (encodeOut Grizzle.Desc.Spec.encodeKnot s (neHead ne) :: encodeOutList Grizzle.Desc.Spec.encodeKnot s (neTail ne)) = True
decodeSet1Ordered l s h (JArray (j0 :: js)) _ prf with (decode KnotArms Grizzle.Desc.Spec.knotShape s (AtIndex 0 :: h) j0) proof g0
  decodeSet1Ordered l s h (JArray (j0 :: js)) _ prf | Bad _ _ = absurd prf
  decodeSet1Ordered l s h (JArray (j0 :: js)) _ prf | Got x0 with (decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h 1 (AfterNode j0) js) proof gs
    decodeSet1Ordered l s h (JArray (j0 :: js)) _ prf | Got x0 | Bad _ _ = absurd prf
    decodeSet1Ordered l s h (JArray (j0 :: js)) _ Refl | Got x0 | Got xs =
      let eq0 = canonOut l s (AtIndex 0 :: h) j0 x0 g0
          (eqs, asc) = canonSetOut l s h 1 (AfterNode j0) js xs gs in
      rewrite eq0 in rewrite eqs in asc
decodeSet1Ordered _ _ _ (JArray []) _ prf = absurd prf
decodeSet1Ordered _ _ _ (JObject _) _ prf = absurd prf
decodeSet1Ordered _ _ _ (JString _) _ prf = absurd prf
decodeSet1Ordered _ _ _ (JInt _) _ prf = absurd prf
decodeSet1Ordered _ _ _ (JBool _) _ prf = absurd prf

0 firstFieldGot : {0 a, r : Type} -> {0 ts : List Type}
               -> (n : WireName) -> (doc : DescTsDoc) -> (s : Spec Outer a) -> (rest : Fields Outer NoKind ts)
               -> (build : All (a :: ts) -> r)
               -> (h : Here) -> (ms : List JsonMember) -> (out : r)
               -> mapR build (decodeFields KnotArms Grizzle.Desc.Spec.knotShape (FMember n doc s rest) h "" ms) = Got out
               -> (x : a ** xs : All ts ** jv : Json ** k : String ** (decode KnotArms Grizzle.Desc.Spec.knotShape s (AtKey k :: h) jv = Got x, build (x :: xs) = out))
firstFieldGot n doc s rest build h [] out prf = absurd prf
firstFieldGot n doc s rest build h ((k, jv) :: ms) out prf with (n.text == k)
  firstFieldGot n doc s rest build h ((k, jv) :: ms) out prf | True =
    let (all ** (fg, eq)) = mapGot (bindR (decode KnotArms Grizzle.Desc.Spec.knotShape s (AtKey k :: h) jv) (\x => mapR (x ::) (decodeFields KnotArms Grizzle.Desc.Spec.knotShape rest h "" ms))) build prf
        MkBoundGot x gx restR = bindGot (decode KnotArms Grizzle.Desc.Spec.knotShape s (AtKey k :: h) jv) (\x => mapR (x ::) (decodeFields KnotArms Grizzle.Desc.Spec.knotShape rest h "" ms)) fg
        (xs ** (_, eqA)) = mapGot (decodeFields KnotArms Grizzle.Desc.Spec.knotShape rest h "" ms) (x ::) restR in
    (x ** xs ** jv ** k ** (gx, trans (cong build eqA) eq))
  firstFieldGot n doc s rest build h ((k, jv) :: ms) out prf | False with (compareNames k n.text == LT)
    firstFieldGot n doc s rest build h ((k, jv) :: ms) out prf | False | True = absurd prf
    firstFieldGot n doc s rest build h ((k, jv) :: ms) out prf | False | False = absurd prf

0 objFirstSet1Ordered : PrimLaws -> {0 a, r : Type} -> {0 ts : List Type}
                     -> {decl : DescTsDecl} -> {n : WireName} -> {doc : DescTsDoc} -> {s : Spec Outer a} -> {rest : Fields Outer NoKind ts}
                     -> {build : All (NonEmpty a :: ts) -> r}
                     -> {0 from : r -> Choice [NonEmpty a :: ts]} -> {0 fi : _} -> {0 cv : _} -> {0 asc : _}
                     -> (o : Obj r) -> (0 eq : o = MkObj decl (Record (FMember n doc (SList1 Set s) rest) build) from fi cv asc)
                     -> (h : Here) -> (j : Json) -> (out : r)
                     -> decode KnotArms Grizzle.Desc.Spec.knotShape (SObj o) h j = Got out
                     -> (ne : NonEmpty a ** xs : All ts ** (build (ne :: xs) = out, ascendingFrom AtFirst (encodeOut Grizzle.Desc.Spec.encodeKnot s (neHead ne) :: encodeOutList Grizzle.Desc.Spec.encodeKnot s (neTail ne)) = True))
objFirstSet1Ordered l (MkObj _ (Record (FMember n doc (SList1 Set s) rest) build) _ _ _ _) Refl h (JObject ms) out prf =
  let (ne ** xs ** jv ** k ** (neGot, eq)) = firstFieldGot n doc (SList1 Set s) rest build h ms out prf in
  (ne ** xs ** (eq, decodeSet1Ordered l s (AtKey k :: h) jv ne neGot))
objFirstSet1Ordered _ (MkObj _ (Record (FMember _ _ (SList1 Set _) _) _) _ _ _ _) Refl _ (JArray _) _ prf = absurd prf
objFirstSet1Ordered _ (MkObj _ (Record (FMember _ _ (SList1 Set _) _) _) _ _ _ _) Refl _ (JString _) _ prf = absurd prf
objFirstSet1Ordered _ (MkObj _ (Record (FMember _ _ (SList1 Set _) _) _) _ _ _ _) Refl _ (JInt _) _ prf = absurd prf
objFirstSet1Ordered _ (MkObj _ (Record (FMember _ _ (SList1 Set _) _) _) _ _ _ _) Refl _ (JBool _) _ prf = absurd prf

0 mappedPgOrdered : PrimLaws -> (h : Here) -> (j : Json) -> (mr : MappedRawDesc)
                 -> decode KnotArms Grizzle.Desc.Spec.knotShape (SObj Grizzle.Desc.Spec.mappedDescriptionObj) h j = Got mr
                 -> pgBindingsOrdered mr.pgSchemas = True
mappedPgOrdered l h j mr prf =
  let (MkNonEmpty b bs ** [r, ss] ** (eq, asc)) = objFirstSet1Ordered l Grizzle.Desc.Spec.mappedDescriptionObj Refl h j mr prf in
  replace {p = \m => pgBindingsOrdered m.pgSchemas = True} eq
    (replace {p = \ks => ascendingFrom AtFirst ks = True} (cong2 (::) (pgBindingOut b) (pgBindingsOutList bs)) asc)

0 objFirstKey : {0 a, r : Type} -> {0 ts : List Type}
             -> {decl : DescTsDecl} -> {n : WireName} -> {doc : DescTsDoc} -> {s : Spec Outer a} -> {rest : Fields Outer NoKind ts}
             -> {build : All (a :: ts) -> r}
             -> {from : r -> Choice [a :: ts]} -> {0 fi : _} -> {0 cv : _} -> {0 asc : _}
             -> (o : Obj r) -> (0 eq : o = MkObj decl (Record (FMember n doc s rest) build) from fi cv asc)
             -> (x : r)
             -> (v : Json ** ms : List JsonMember ** encodeOut Grizzle.Desc.Spec.encodeKnot (SObj o) x = JObject ((n.text, v) :: ms))
objFirstKey (MkObj _ (Record (FMember _ _ _ _) _) from _ _ _) Refl x with (from x)
  objFirstKey (MkObj _ (Record (FMember _ _ _ _) _) from _ _ _) Refl x | Here (_ :: _) = (_ ** _ ** Refl)

0 readDescFormOwn : (h : Here) -> (v : Json) -> (rest : List JsonMember) -> (r : RawDesc)
                 -> readObj Grizzle.Desc.Spec.descriptionObj h (JObject (("root", v) :: rest)) = Holds r
                 -> readDescForm h (JObject (("root", v) :: rest)) = Holds (RawOwn r)
readDescFormOwn h v rest r prf = rewrite prf in Refl

0 readDescFormMapped : (h : Here) -> (v : Json) -> (rest : List JsonMember) -> (r : MappedRawDesc)
                    -> readObj Grizzle.Desc.Spec.mappedDescriptionObj h (JObject (("pgSchemas", v) :: rest)) = Holds r
                    -> readDescForm h (JObject (("pgSchemas", v) :: rest)) = Holds (RawMapped r)
readDescFormMapped h v rest r prf = rewrite prf in Refl

0 toRawFormOwn : (d : SemanticDesc) -> pgLayout d = OwnPgSchemas
              -> toRawForm d = RawOwn (MkRawDesc (rootLayer d).name (layerList d))
toRawFormOwn (MkSemanticDesc (_ :< _) OwnPgSchemas _ _ _) Refl = Refl
toRawFormOwn (MkSemanticDesc _ (MappedPgSchemas _) _ _ _) eq = case eq of Refl impossible

0 toRawFormMapped : (d : SemanticDesc) -> (bs : Base.Prelude.NonEmpty PgSchemaBinding) -> pgLayout d = MappedPgSchemas bs
                 -> toRawForm d = RawMapped (MkMappedRawDesc bs (rootLayer d).name (layerList d))
toRawFormMapped (MkSemanticDesc (_ :< _) (MappedPgSchemas bs) _ _ _) bs Refl = Refl
toRawFormMapped (MkSemanticDesc _ OwnPgSchemas _ _ _) _ eq = case eq of Refl impossible

0 descFormReadOwn : PrimLaws -> (d : SemanticDesc) -> (h : Here) -> pgLayout d = OwnPgSchemas
                 -> (raw : RawDescForm ** (readDescForm h (encodeDescJson d) = Holds raw, encodeRawForm raw = encodeDescJson d, case raw of { RawOwn _ => (); RawMapped r => pgBindingsOrdered r.pgSchemas = True }))
descFormReadOwn l d h pgEq =
  let asOwn = trans (descAs d) (cong encodeRawForm (toRawFormOwn d pgEq))
      (raw ** (descHolds, rawGot)) = objRead l Grizzle.Desc.Spec.descriptionObj h (MkRawDesc (rootLayer d).name (layerList d)) (encodeDescJson d) asOwn
      rawEq = canonOut l (SObj Grizzle.Desc.Spec.descriptionObj) h (encodeDescJson d) raw rawGot
      (v ** rest ** headEq) = objFirstKey Grizzle.Desc.Spec.descriptionObj Refl (MkRawDesc (rootLayer d).name (layerList d))
      jEq = trans asOwn headEq
      formHolds = replace {p = \j => readDescForm h j = Holds (RawOwn raw)} (sym jEq)
                    (readDescFormOwn h v rest raw (replace {p = \j => readObj Grizzle.Desc.Spec.descriptionObj h j = Holds raw} jEq descHolds)) in
  (RawOwn raw ** (formHolds, rawEq, ()))

0 descFormReadMapped : PrimLaws -> (d : SemanticDesc) -> (h : Here) -> (bs : Base.Prelude.NonEmpty PgSchemaBinding) -> pgLayout d = MappedPgSchemas bs
                    -> (raw : RawDescForm ** (readDescForm h (encodeDescJson d) = Holds raw, encodeRawForm raw = encodeDescJson d, case raw of { RawOwn _ => (); RawMapped r => pgBindingsOrdered r.pgSchemas = True }))
descFormReadMapped l d h bs pgEq =
  let asMapped = trans (descAs d) (cong encodeRawForm (toRawFormMapped d bs pgEq))
      (raw ** (descHolds, rawGot)) = objRead l Grizzle.Desc.Spec.mappedDescriptionObj h (MkMappedRawDesc bs (rootLayer d).name (layerList d)) (encodeDescJson d) asMapped
      rawEq = canonOut l (SObj Grizzle.Desc.Spec.mappedDescriptionObj) h (encodeDescJson d) raw rawGot
      ord = mappedPgOrdered l h (encodeDescJson d) raw rawGot
      (v ** rest ** headEq) = objFirstKey Grizzle.Desc.Spec.mappedDescriptionObj Refl (MkMappedRawDesc bs (rootLayer d).name (layerList d))
      jEq = trans asMapped headEq
      formHolds = replace {p = \j => readDescForm h j = Holds (RawMapped raw)} (sym jEq)
                    (readDescFormMapped h v rest raw (replace {p = \j => readObj Grizzle.Desc.Spec.mappedDescriptionObj h j = Holds raw} jEq descHolds)) in
  (RawMapped raw ** (formHolds, rawEq, ord))

0 descFormRead : PrimLaws -> (d : SemanticDesc) -> (h : Here)
              -> (raw : RawDescForm ** (readDescForm h (encodeDescJson d) = Holds raw, encodeRawForm raw = encodeDescJson d, case raw of { RawOwn _ => (); RawMapped r => pgBindingsOrdered r.pgSchemas = True }))
descFormRead l d h with (pgLayout d) proof pgEq
  descFormRead l d h | OwnPgSchemas = descFormReadOwn l d h pgEq
  descFormRead l d h | MappedPgSchemas bs = descFormReadMapped l d h bs pgEq

||| Acceptance: every compile input the AST holds is written as a text the reader reads. Its envelope is its own format
||| and version; its description is read and stacked (descFormAccepted), counting the nodes the written one counts (the
||| description read is written as the one written); its emit map is read; its span table is read against that count
||| (spanAccepted). With canonicality, every compile input's text is the one text of the value it reads to.
export
0 accepted : PrimLaws -> (i : CompileInput) -> (i' : CompileInput ** decodeDesc (encodeInputJson i) = Decoded i')
accepted l (MkCompileInput d t e) =
  let (raw ** (descHolds, rawEq, pgOrd)) = descFormRead l d [AtKey descriptionMember]
      (d' ** stacked) = descFormAccepted l d raw rawEq pgOrd
      sameJson = trans (descAs d') (trans (cong encodeRawForm (stackedRawForm l raw d' stacked)) rawEq)
      sameNodes = trans (descNodesAs d') (trans (cong objectCount sameJson) (sym (descNodesAs d)))
      (e' ** (emitHolds, _)) = objRead l Grizzle.Desc.Spec.emitMapObj [AtKey "emit"] e (emitMap e) (emitAs e)
      (t' ** spansRead) = spanAccepted l (descNodes d') [AtKey "spans"] (replace {p = SpanTable} (sym sameNodes) t)
      tGot = trans (cong (Decode.spanTable (descNodes d') [AtKey "spans"]) (sym (spanTableIndex sameNodes t))) spansRead in
  (MkCompileInput d' t' e' ** rewrite inputAs (MkCompileInput d t e) in rewrite descHolds in rewrite emitHolds in rewrite stacked in rewrite tGot in Refl)
