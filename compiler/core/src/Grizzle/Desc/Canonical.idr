||| Canonicality: what the decoder accepts, the encoder writes back exactly. For every spec, a node the decoder reads as
||| `x` is the node `x` is written as, so encode . decode = id on every accepted input, and decode . encode = id on every
||| value the decoder can produce. Proved by induction on the JSON (the decoder's own recursion), over two laws of the
||| backend's primitives (PrimLaws), never postulated: they are a parameter.
module Grizzle.Desc.Canonical

import Data.List
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Json
import Grizzle.Desc.Ast
import Grizzle.Desc.Spec
import Grizzle.Desc.Wire.Knot
import Grizzle.Desc.Wire.Read
import Grizzle.Desc.Wire.Spec
import Grizzle.Desc.Wire.Write
import Grizzle.Desc.Encode
import Grizzle.Desc.Decode
import Grizzle.Encoding.Sha256

%default total

||| The backend's primitives as the proofs rely on them: a String or an Integer equal by `==` is equal, and an Integer
||| that is not negative survives the round trip through Nat. Each holds of Chez Scheme's strings and exact integers.
public export
record PrimLaws where
  constructor MkPrimLaws
  textEq : (a, b : String) -> (a == b) = True -> a = b
  natRoundTrip : (n : Integer) -> (n < 0) = False -> natToInteger (integerToNat n) = n
  integerEq : (a, b : Integer) -> (a == b) = True -> a = b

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

||| A heading's attributes written as a Vect are its attributes written as a list.
headingList : (as : List AttributeDesc) -> vectList (encodeHeading as) = encodeInList (SKnot KAttribute) as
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
              -> (ms : List (String, Json)) -> (x : a) -> decodeShape KnotArms Grizzle.Desc.Spec.knotShape sh h ms = Got x -> enc x = JObject ms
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
             -> (t : String) -> (h : Here) -> (ms : List (String, Json)) -> (x : a)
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

  canonFields : PrimLaws -> (fs : Fields Inner hk ts) -> (h : Here) -> (tag : String) -> (ms : List (String, Json))
               -> (hs : All ts) -> decodeFields KnotArms Grizzle.Desc.Spec.knotShape fs h tag ms = Got hs -> encodeFieldsIn fs tag hs = ms
  canonFields l FNil h tag [] [] Refl = Refl
  canonFields l FNil h tag ((_, _) :: _) hs prf = absurd prf
  canonFields l (FMember n s fs) h tag [] hs prf = absurd prf
  canonFields l (FMember n s fs) h tag ((k, j) :: ms) hs prf with (n.text == k) proof e
    canonFields l (FMember n s fs) h tag ((k, j) :: ms) _ prf | True =
      let MkBoundGot x got rest =
            bindGot (decode KnotArms Grizzle.Desc.Spec.knotShape s (AtKey k :: h) j) (\y => mapR (y ::) (decodeFields KnotArms Grizzle.Desc.Spec.knotShape fs h tag ms)) prf
          (xs ** (fieldsGot, Refl)) = mapGot _ (x ::) rest in
      rewrite l.textEq n.text k e in rewrite canonIn l s (AtKey k :: h) j x got in
      rewrite canonFields l fs h tag ms xs fieldsGot in Refl
    canonFields l (FMember n s fs) h tag ((k, j) :: ms) hs prf | False with (compareNames k n.text == LT)
      canonFields l (FMember n s fs) h tag ((k, j) :: ms) hs prf | False | True = absurd prf
      canonFields l (FMember n s fs) h tag ((k, j) :: ms) hs prf | False | False = absurd prf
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
      canonFields l FValues h tag ((k, j) :: ms) hs prf | True | Got (MkNonEmpty a as) with (decodeFields KnotArms Grizzle.Desc.Spec.knotShape {v = Inner} valuesTail h tag ms) proof tailGot
        canonFields l FValues h tag ((k, j) :: ms) hs prf | True | Got (MkNonEmpty a as) | Got [tup] with (aligned h (S (listLen as)) 0 tup) proof alGot
          canonFields l FValues h tag ((k, j) :: ms) _ Refl | True | Got (MkNonEmpty a as) | Got [tup] | Got vs =
            let (isHeading, asc) = canonSet1 l (SKnot KAttribute) (AtKey k :: h) j a as hdGot in
            rewrite l.textEq k "heading" ek in rewrite headingList as in rewrite asc in rewrite headingList as in rewrite isHeading in
            rewrite tuplesList h (S (listLen as)) 0 tup vs alGot in
            rewrite sym (canonFields l valuesTail h tag ms [tup] tailGot) in Refl
          canonFields l FValues h tag ((k, j) :: ms) hs prf | True | Got (MkNonEmpty a as) | Got [tup] | Bad _ _ = absurd prf
        canonFields l FValues h tag ((k, j) :: ms) hs prf | True | Got (MkNonEmpty a as) | Bad _ _ = absurd prf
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
record ChoiceRead (sh : Shape Outer a tss) (x : a) (ms : List (String, Json)) where
  constructor MkChoiceRead
  choice : Choice tss
  builds : injectOf sh choice = x
  writes : encodeChoice Grizzle.Desc.Spec.encodeKnot sh choice = JObject ms

public export
record ArmRead (as : Arms Outer a tss) (x : a) (ms : List (String, Json)) where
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
  canonOut l (SObj (MkObj sh from fromInj _ _)) h (JObject ms) x prf =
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

  0 canonShapeOut : PrimLaws -> (sh : Shape Outer a tss) -> (h : Here) -> (ms : List (String, Json)) -> (x : a)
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
                -> (ms : List (String, Json)) -> (x : a) -> decodeArm KnotArms Grizzle.Desc.Spec.knotShape every as t h ms = Got x
                -> ArmRead as x ms
  canonArmsOut l every (ALast (MkArm tg fs inj)) t h ms x prf with (tg.text == t) proof e
    canonArmsOut l every (ALast (MkArm tg fs inj)) t h ms x prf | True with (decodeFields KnotArms Grizzle.Desc.Spec.knotShape fs h t ms) proof got
      canonArmsOut l every (ALast (MkArm tg fs inj)) t h ms _ Refl | True | Got hs =
        MkArmRead (Here hs) Refl (rewrite l.textEq tg.text t e in cong JObject (canonFieldsOut l fs h t ms hs got))
      canonArmsOut l every (ALast (MkArm tg fs inj)) t h ms x prf | True | Bad _ _ = absurd prf
    canonArmsOut l every (ALast (MkArm tg fs inj)) t h ms x prf | False = absurd prf
  canonArmsOut l every (ACons (MkArm tg fs inj) rest) t h ms x prf with (tg.text == t) proof e
    canonArmsOut l every (ACons (MkArm tg fs inj) rest) t h ms x prf | True with (decodeFields KnotArms Grizzle.Desc.Spec.knotShape fs h t ms) proof got
      canonArmsOut l every (ACons (MkArm tg fs inj) rest) t h ms _ Refl | True | Got hs =
        MkArmRead (Here hs) Refl (rewrite l.textEq tg.text t e in cong JObject (canonFieldsOut l fs h t ms hs got))
      canonArmsOut l every (ACons (MkArm tg fs inj) rest) t h ms x prf | True | Bad _ _ = absurd prf
    canonArmsOut l every (ACons (MkArm tg fs inj) rest) t h ms x prf | False =
      let MkArmRead c built written = canonArmsOut l every rest t h ms x prf in MkArmRead (There c) built written

  0 canonFieldsOut : PrimLaws -> (fs : Fields Outer hk ts) -> (h : Here) -> (tag : String) -> (ms : List (String, Json))
                  -> (hs : All ts) -> decodeFields KnotArms Grizzle.Desc.Spec.knotShape fs h tag ms = Got hs
                  -> encodeFields Grizzle.Desc.Spec.encodeKnot fs tag hs = ms
  canonFieldsOut l FNil h tag [] [] Refl = Refl
  canonFieldsOut l FNil h tag ((_, _) :: _) hs prf = absurd prf
  canonFieldsOut l (FMember n s fs) h tag [] hs prf = absurd prf
  canonFieldsOut l (FMember n s fs) h tag ((k, j) :: ms) hs prf with (n.text == k) proof e
    canonFieldsOut l (FMember n s fs) h tag ((k, j) :: ms) hs prf | True with (decode KnotArms Grizzle.Desc.Spec.knotShape s (AtKey k :: h) j) proof got
      canonFieldsOut l (FMember n s fs) h tag ((k, j) :: ms) hs prf | True | Got x with (decodeFields KnotArms Grizzle.Desc.Spec.knotShape fs h tag ms) proof rest
        canonFieldsOut l (FMember n s fs) h tag ((k, j) :: ms) _ Refl | True | Got x | Got xs =
          rewrite l.textEq n.text k e in rewrite canonOut l s (AtKey k :: h) j x got in
          rewrite canonFieldsOut l fs h tag ms xs rest in Refl
        canonFieldsOut l (FMember n s fs) h tag ((k, j) :: ms) hs prf | True | Got x | Bad _ _ = absurd prf
      canonFieldsOut l (FMember n s fs) h tag ((k, j) :: ms) hs prf | True | Bad _ _ = absurd prf
    canonFieldsOut l (FMember n s fs) h tag ((k, j) :: ms) hs prf | False with (compareNames k n.text == LT)
      canonFieldsOut l (FMember n s fs) h tag ((k, j) :: ms) hs prf | False | True = absurd prf
      canonFieldsOut l (FMember n s fs) h tag ((k, j) :: ms) hs prf | False | False = absurd prf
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
spansWritten nodes files i prev (MkRawSpan c f l n :: rest) ss prf with (finBelow nodes n.value) proof en
  spansWritten nodes files i prev (MkRawSpan c f l n :: rest) ss prf | Missing = absurd prf
  spansWritten nodes files i prev (MkRawSpan c f l n :: rest) ss prf | Found node with (finBelow files f.value) proof ef
    spansWritten nodes files i prev (MkRawSpan c f l n :: rest) ss prf | Found node | Missing = absurd prf
    spansWritten nodes files i prev (MkRawSpan c f l n :: rest) ss prf | Found node | Found file with (spanFollows prev n.value)
      spansWritten nodes files i prev (MkRawSpan c f l n :: rest) ss prf | Found node | Found file | False = absurd prf
      spansWritten nodes files i prev (MkRawSpan c f l n :: rest) ss prf | Found node | Found file | True with (spanList nodes files (S i) (Found n.value) rest) proof more
        spansWritten nodes files i prev (MkRawSpan c f l n :: rest) _ Refl | Found node | Found file | True | Holds ss' =
          rewrite finBelowIs nodes n.value node en in rewrite finBelowIs files f.value file ef in
          cong (encodeOut Grizzle.Desc.Spec.encodeKnot (SObj Grizzle.Desc.Decode.rawSpanObj) (MkRawSpan c f l n) ::)
               (spansWritten nodes files (S i) (Found n.value) rest ss' more)
        spansWritten nodes files i prev (MkRawSpan c f l n :: rest) ss prf | Found node | Found file | True | Fails _ _ = absurd prf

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

||| A stack's layers, bottom first.
stackItems : Stack m -> List SchemaDesc
stackItems Lin = []
stackItems (st :< l) = stackItems st ++ [l.schema]

0 aboveItems : (st : Stack m) -> (x : SchemaDesc) -> (acc : List SchemaDesc) -> neToList (layersAbove st x acc) = stackItems st ++ (x :: acc)
aboveItems Lin x acc = Refl
aboveItems (st :< l) x acc = rewrite aboveItems st l.schema (x :: acc) in appendAssociative (stackItems st) [l.schema] (x :: acc)

0 ontoItems : (st : Stack (S m)) -> (i : Nat) -> (ss : List SchemaDesc) -> (n : Nat) -> (st' : Stack (S n))
           -> stackOnto st i ss = Right (n ** st') -> stackItems st' = stackItems st ++ ss
ontoItems st i [] _ _ Refl = sym (appendNilRightNeutral (stackItems st))
ontoItems st i (s :: rest) n st' prf with (nameIndex st s.name.text)
  ontoItems st i (s :: rest) n st' prf | Found _ = absurd prf
  ontoItems st i (s :: rest) n st' prf | Missing with (resolveBases st i 0 s.bases)
    ontoItems st i (s :: rest) n st' prf | Missing | Left _ = absurd prf
    ontoItems st i (s :: rest) n st' prf | Missing | Right bs =
      rewrite ontoItems (st :< MkStackedLayer s bs) (S i) rest n st' prf in sym (appendAssociative (stackItems st) [s] rest)

0 inOrderItems : (ss : Base.Prelude.NonEmpty SchemaDesc) -> (n : Nat) -> (st : Stack (S n)) -> stackInOrder ss = Right (n ** st) -> stackItems st = neToList ss
inOrderItems (MkNonEmpty s ss) n st prf with (resolveBases Lin 0 0 s.bases)
  inOrderItems (MkNonEmpty s ss) n st prf | Left _ = absurd prf
  inOrderItems (MkNonEmpty s ss) n st prf | Right bs = ontoItems (Lin :< MkStackedLayer s bs) 1 ss n st prf

0 neListEq : (a, b : Base.Prelude.NonEmpty x) -> neToList a = neToList b -> a = b
neListEq (MkNonEmpty y ys) (MkNonEmpty y ys) Refl = Refl

0 boolUip : (p, q : b = True) -> p = q
boolUip Refl Refl = Refl

0 nameExt : (a, b : Name) -> a.text = b.text -> a = b
nameExt (MkName t p) (MkName t q) Refl = rewrite boolUip p q in Refl

||| A sealed stack is written as its top's name and its layers.
0 sealedRaw : (st : Stack (S n)) -> (r : Lookup LayerFault) -> (p : firstLayerFault st = r) -> (d : SemanticDesc)
           -> sealOf st r p = Holds d -> ((toRaw d).root = topName st, neToList (toRaw d).schemas = stackItems st)
sealedRaw (st :< top) Missing p _ Refl = (Refl, aboveItems st top.schema [])
sealedRaw st (Found f) p d prf = absurd prf

0 rawEta : (r : RawDesc) -> r = MkRawDesc r.root r.schemas
rawEta (MkRawDesc _ _) = Refl

||| A description the reader stacked is written as it was read.
0 stackedRaw : PrimLaws -> (raw : RawDesc) -> (d : SemanticDesc) -> stackDesc raw = Holds d -> toRaw d = raw
stackedRaw l (MkRawDesc root ss) d prf with (stackInOrder ss) proof e
  stackedRaw l (MkRawDesc root ss) d prf | Left _ = absurd prf
  stackedRaw l (MkRawDesc root ss) d prf | Right (n ** st) with ((topName st).text == root.text) proof et
    stackedRaw l (MkRawDesc root ss) d prf | Right (n ** st) | False = absurd prf
    stackedRaw l (MkRawDesc root ss) d prf | Right (n ** st) | True =
      let (rootIs, itemsAre) = sealedRaw st (firstLayerFault st) Refl d prf
          sameRoot = trans rootIs (nameExt (topName st) root (l.textEq _ _ et))
          sameLayers = neListEq (toRaw d).schemas ss (trans itemsAre (inOrderItems ss n st e)) in
      rewrite sym sameRoot in rewrite sym sameLayers in rawEta (toRaw d)
||| The compile input's members, as read, written back (its format and version members as they were).
public export
record MembersWritten (ms : List (String, Json)) (i : CompileInput) where
  constructor MkMembersWritten
  formatJson : Json
  versionJson : Json
  members : ms = [ ("description", encodeDescJson i.description), ("emit", emitMap i.emit), ("format", formatJson)
                 , ("spans", Encode.spanTable i.spans), ("version", versionJson) ]

0 inputWritten : PrimLaws -> (ms : List (String, Json)) -> (i : CompileInput) -> input ms = Holds i -> MembersWritten ms i
inputWritten l [(k1, dj), (k2, ej), (k3, fj), (k4, sj), (k5, vj)] i prf
  with (andB (k1 == "description") (andB (k2 == "emit") (andB (k3 == "format") (andB (k4 == "spans") (k5 == "version"))))) proof keys
  inputWritten l [(k1, dj), (k2, ej), (k3, fj), (k4, sj), (k5, vj)] i prf | True =
    let MkBoundHolds raw rawHold rest = bindHolds (fromReading (decode KnotArms Grizzle.Desc.Spec.knotShape (SObj Grizzle.Desc.Spec.descriptionObj) [AtKey descriptionMember] dj)) _ prf
        MkBoundHolds e eHold rest' = bindHolds (fromReading (decode KnotArms Grizzle.Desc.Spec.knotShape (SObj Grizzle.Desc.Spec.emitMapObj) [AtKey "emit"] ej)) _ rest
        MkBoundHolds t tHold rest'' = bindHolds (spanTable (objectCount dj) [AtKey "spans"] sj) _ rest'
        MkBoundHolds d dHold built = bindHolds (stackDesc raw) _ rest''
        iIs = holdsInjective built
        rawWritten = canonOut l (SObj Grizzle.Desc.Spec.descriptionObj) [AtKey descriptionMember] dj raw (readingHolds _ rawHold)
        dWritten = trans (descAs d) (trans (cong (encodeOut Grizzle.Desc.Spec.encodeKnot (SObj Grizzle.Desc.Spec.descriptionObj)) (stackedRaw l raw d dHold)) rawWritten)
        eWritten = canonOut l (SObj Grizzle.Desc.Spec.emitMapObj) [AtKey "emit"] ej e (readingHolds _ eHold)
        tWritten = spanTableWritten l (objectCount dj) [AtKey "spans"] sj t tHold
        k1Is = l.textEq k1 "description" (andBLeft keys)
        k2Is = l.textEq k2 "emit" (andBLeft (andBRight keys))
        k3Is = l.textEq k3 "format" (andBLeft (andBRight (andBRight keys)))
        k4Is = l.textEq k4 "spans" (andBLeft (andBRight (andBRight (andBRight keys))))
        k5Is = l.textEq k5 "version" (andBRight (andBRight (andBRight (andBRight keys)))) in
    replace {p = MembersWritten [(k1, dj), (k2, ej), (k3, fj), (k4, sj), (k5, vj)]} iIs
      (the (MembersWritten [(k1, dj), (k2, ej), (k3, fj), (k4, sj), (k5, vj)] (MkCompileInput d (objectCount dj) t e)) $ MkMembersWritten fj vj
        (rewrite k1Is in rewrite k2Is in rewrite k3Is in rewrite k4Is in rewrite k5Is in
         rewrite dWritten in rewrite trans (emitAs e) eWritten in rewrite tWritten in Refl))
  inputWritten l [(k1, dj), (k2, ej), (k3, fj), (k4, sj), (k5, vj)] i prf | False = absurd prf
inputWritten l [] i prf = absurd prf
inputWritten l [(_, _)] i prf = absurd prf
inputWritten l [(_, _), (_, _)] i prf = absurd prf
inputWritten l [(_, _), (_, _), (_, _)] i prf = absurd prf
inputWritten l [(_, _), (_, _), (_, _), (_, _)] i prf = absurd prf
inputWritten l ((_, _) :: (_, _) :: (_, _) :: (_, _) :: (_, _) :: (_, _) :: _) i prf = absurd prf

foundInjective : Found x = Found y -> x = y
foundInjective Refl = Refl

decodedInjective : Decoded x = Decoded y -> x = y
decodedInjective Refl = Refl

Uninhabited (NotDecoded u = Decoded i) where
  uninhabited Refl impossible

||| The format and version members of a compile input whose members are known.
0 envelope : (ms : List (String, Json)) -> (i : CompileInput) -> (w : MembersWritten ms i)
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
