||| Canonicality: what the decoder accepts, the encoder writes back exactly. For every spec, a node the decoder reads as
||| `x` is the node `x` is written as, so encode . decode = id on every accepted input, and decode . encode = id on every
||| value the decoder can produce. Proved by induction on the JSON (the decoder's own recursion), over two laws of the
||| backend's primitives (PrimLaws), never postulated: they are a parameter.
module Grizzle.Desc.Canonical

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

textGot : (h : Here) -> (j : Json) -> asText h j = Got s -> j = JString s
textGot h (JString s) Refl = Refl
textGot h (JObject _) prf = absurd prf
textGot h (JArray _) prf = absurd prf
textGot h (JInt _) prf = absurd prf
textGot h (JBool _) prf = absurd prf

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

nameGot : (h : Here) -> (s : String) -> nameOf h s = Got n -> n.text = s
nameGot h s prf with (mkName s) proof e
  nameGot h s prf | IsName m = case prf of Refl => case nameText s m e of Refl => Refl
  nameGot h s prf | EmptyName = absurd prf

safeGot : (h : Here) -> (i : Integer) -> safeIntOf h i = Got n -> n.value = i
safeGot h i prf with (mkSafeInt i) proof e
  safeGot h i prf | IsSafeInt m = case prf of Refl => case safeIntValue i m e of Refl => Refl
  safeGot h i prf | OutOfRange = absurd prf

positiveGot : (h : Here) -> (i : Integer) -> positiveOf h i = Got n -> n.value = i
positiveGot h i prf with (mkPositiveInt i) proof e
  positiveGot h i prf | IsPositiveInt m = case prf of Refl => case positiveValue i m e of Refl => Refl
  positiveGot h i prf | NotPositiveInt = absurd prf

natGot : PrimLaws -> (h : Here) -> (i : Integer) -> natOf h i = Got n -> natToInteger n = i
natGot l h i prf with (isSafeInteger i)
  natGot l h i prf | False = absurd prf
  natGot l h i prf | True with (i < 0) proof neg
    natGot l h i prf | True | True = absurd prf
    natGot l h i Refl | True | False = l.natRoundTrip i neg

wordGot : PrimLaws -> (w : Words a) -> (h : Here) -> (s : String) -> wordOf w h s = Got x -> w.text x = s
wordGot l w h s prf with (findWord w.text w.cases s) proof e
  wordGot l w h s prf | Found y = case prf of Refl => wordText l w.text w.cases s y e
  wordGot l w h s prf | Missing = absurd prf

integerTextGot : (h : Here) -> (s : String) -> integerTextOf h s = Got t -> t.text = s
integerTextGot h s prf with (checkBool (isIntegerText s))
  integerTextGot h s Refl | IsTrue _ = Refl
  integerTextGot h s prf | IsFalse _ = absurd prf

decimalTextGot : (h : Here) -> (s : String) -> decimalTextOf h s = Got t -> t.text = s
decimalTextGot h s prf with (checkBool (isDecimalText s))
  decimalTextGot h s Refl | IsTrue _ = Refl
  decimalTextGot h s prf | IsFalse _ = absurd prf

projectPathGot : (h : Here) -> (s : String) -> projectPathOf h s = Got t -> t.text = s
projectPathGot h s prf with (checkBool (isProjectPath s))
  projectPathGot h s Refl | IsTrue _ = Refl
  projectPathGot h s prf | IsFalse _ = absurd prf

flagsAfterGot : PrimLaws -> (h : Here) -> (s : String) -> (js : List Json) -> (f : PatternFlags) -> flagsAfter h s js = Got f
             -> JArray (map JString (patternFlagTexts f)) = JArray (JString s :: js)
flagsAfterGot l h u [] f prf with (u == "u") proof e
  flagsAfterGot l h u [] _ Refl | True = rewrite l.textEq u "u" e in Refl
  flagsAfterGot l h u [] f prf | False = absurd prf
flagsAfterGot l h s [j] f prf =
  let MkBoundGot u got rest = bindGot (asText h j) (flagsPair h s) prf in
  rewrite textGot h j got in aux f u rest
  where
    aux : (f : PatternFlags) -> (u : String) -> flagsPair h s u = Got f
       -> JArray (map JString (patternFlagTexts f)) = JArray [JString s, JString u]
    aux f u p with (s == "s") proof es
      aux f u p | True with (u == "u") proof eu
        aux _ u Refl | True | True = rewrite l.textEq s "s" es in rewrite l.textEq u "u" eu in Refl
        aux f u p | True | False = absurd p
      aux f u p | False = absurd p
flagsAfterGot l h _ (_ :: _ :: _) f prf = absurd prf

||| A leaf the decoder reads as `x` is written as the node it was read from.
export
canonLeaf : PrimLaws -> (lf : Leaf a) -> (h : Here) -> (j : Json) -> (x : a) -> decodeLeaf lf h j = Got x
         -> encodeLeaf lf x = j
canonLeaf l LText h j x prf = sym (textGot h j prf)
canonLeaf l LName h j x prf =
  let MkBoundGot s got named = bindGot (asText h j) (nameOf h) prf in
  rewrite textGot h j got in cong JString (nameGot h s named)
canonLeaf l LSafeInt h j x prf =
  let MkBoundGot i got v = bindGot (asInteger h j) (safeIntOf h) prf in
  rewrite integerGot h j got in cong JInt (safeGot h i v)
canonLeaf l LPositive h j x prf =
  let MkBoundGot i got v = bindGot (asInteger h j) (positiveOf h) prf in
  rewrite integerGot h j got in cong JInt (positiveGot h i v)
canonLeaf l LNat h j x prf =
  let MkBoundGot i got v = bindGot (asInteger h j) (natOf h) prf in
  rewrite integerGot h j got in cong JInt (natGot l h i v)
canonLeaf l LBool h j x prf = sym (boolGot h j prf)
canonLeaf l (LWord w) h j x prf =
  let MkBoundGot s got v = bindGot (asText h j) (wordOf w h) prf in
  rewrite textGot h j got in cong JString (wordGot l w h s v)
canonLeaf l LIntegerText h j x prf =
  let MkBoundGot s got v = bindGot (asText h j) (integerTextOf h) prf in
  rewrite textGot h j got in cong JString (integerTextGot h s v)
canonLeaf l LDecimalText h j x prf =
  let MkBoundGot s got v = bindGot (asText h j) (decimalTextOf h) prf in
  rewrite textGot h j got in cong JString (decimalTextGot h s v)
canonLeaf l LProjectPath h j x prf =
  let MkBoundGot s got v = bindGot (asText h j) (projectPathOf h) prf in
  rewrite textGot h j got in cong JString (projectPathGot h s v)
canonLeaf l LPatternFlags h (JArray (j :: js)) x prf =
  let MkBoundGot s got v = bindGot (asText h j) (\s => flagsAfter h s js) prf in
  rewrite textGot h j got in flagsAfterGot l h s js x v
canonLeaf l LPatternFlags h (JArray []) x prf = absurd prf
canonLeaf l LPatternFlags h (JObject _) x prf = absurd prf
canonLeaf l LPatternFlags h (JString _) x prf = absurd prf
canonLeaf l LPatternFlags h (JInt _) x prf = absurd prf
canonLeaf l LPatternFlags h (JBool _) x prf = absurd prf

------------------------------------------------------------------------------------------------------------------------
-- Sets
------------------------------------------------------------------------------------------------------------------------

||| An element the set's reading admitted follows on from where the set stood.
stepAscends : (prev : After) -> (h : Here) -> (j : Json) -> (js : List Json) -> setStep prev h j = Got ()
           -> ascendingFrom (AfterText (elementText j)) js = True -> ascendingFrom prev (j :: js) = True
stepAscends AtFirst h j js _ rest = rest
stepAscends (AfterText p) h j js prf rest with (compareNames p (elementText j))
  stepAscends (AfterText p) h j js prf rest | LT = rest
  stepAscends (AfterText p) h j js prf rest | EQ = absurd prf
  stepAscends (AfterText p) h j js prf rest | GT = absurd prf

||| A set written from elements already in its one order is those elements.
setAscending : (js : List Json) -> ascendingFrom AtFirst js = True -> setJson js = JArray js
setAscending js asc = rewrite asc in Refl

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
          bindGot (decode KnotArms Grizzle.Desc.Spec.knotShape s (AtIndex 0 :: h) j) (\y => mapR (MkNonEmpty y) (decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h 1 (AfterText (elementText j)) js)) prf
        (xs ** (setGot, Refl)) = mapGot (decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h 1 (AfterText (elementText j)) js) (MkNonEmpty x) rest
        (eq, asc) = canonSet l s h 1 (AfterText (elementText j)) js xs setGot in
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

  canonSet : PrimLaws -> (s : Spec Inner a) -> (h : Here) -> (i : Nat) -> (prev : After) -> (js : List Json) -> (xs : List a)
            -> decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h i prev js = Got xs -> (encodeInList s xs = js, ascendingFrom prev js = True)
  canonSet l s h i prev [] [] Refl = (Refl, Refl)
  canonSet l s h i prev (j :: js) _ prf =
    let MkBoundGot () stepGot afterStep =
          bindGot (setStep prev (AtIndex i :: h) j)
                  (\_ => bindR (decode KnotArms Grizzle.Desc.Spec.knotShape s (AtIndex i :: h) j) (\y => mapR (y ::) (decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h (S i) (AfterText (elementText j)) js))) prf
        MkBoundGot x got rest = bindGot (decode KnotArms Grizzle.Desc.Spec.knotShape s (AtIndex i :: h) j) (\y => mapR (y ::) (decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h (S i) (AfterText (elementText j)) js)) afterStep
        (xs ** (setGot, Refl)) = mapGot (decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h (S i) (AfterText (elementText j)) js) (x ::) rest
        (eq, asc) = canonSet l s h (S i) (AfterText (elementText j)) js xs setGot in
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
  canonFields l (FKind fs) h tag ((k, j) :: ms) hs prf with (k == "kind") proof ek
    canonFields l (FKind fs) h tag ((k, j) :: ms) hs prf | True =
      let (isTag, rest) = kindGot l fs h tag j ms hs prf in
      rewrite l.textEq k "kind" ek in rewrite isTag in rewrite canonFields l fs h tag ms hs rest in Refl
    canonFields l (FKind fs) h tag ((k, j) :: ms) hs prf | False with (compareNames k "kind" == LT)
      canonFields l (FKind fs) h tag ((k, j) :: ms) hs prf | False | True = absurd prf
      canonFields l (FKind fs) h tag ((k, j) :: ms) hs prf | False | False = absurd prf
  canonFields l FValues h tag [] hs prf = absurd prf
  canonFields l FValues h tag ((k, j) :: ms) hs prf with (k == "heading") proof ek
    canonFields l FValues h tag ((k, j) :: ms) hs prf | True with (decode KnotArms Grizzle.Desc.Spec.knotShape {v = Inner} (SList1 Set (SKnot KAttribute)) (AtKey k :: h) j) proof hdGot
      canonFields l FValues h tag ((k, j) :: ms) hs prf | True | Got (MkNonEmpty a as) with (decodeFields KnotArms Grizzle.Desc.Spec.knotShape {v = Inner} valuesTail h tag ms) proof tailGot
        canonFields l FValues h tag ((k, j) :: ms) hs prf | True | Got (MkNonEmpty a as) | Got [tup] with (aligned h (S (listLen as)) 0 tup)
          canonFields l FValues h tag ((k, j) :: ms) _ Refl | True | Got (MkNonEmpty a as) | Got [tup] | Got () =
            let (isHeading, asc) = canonSet1 l (SKnot KAttribute) (AtKey k :: h) j a as hdGot in
            rewrite l.textEq k "heading" ek in rewrite isHeading in rewrite asc in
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
          bindGot (decode KnotArms Grizzle.Desc.Spec.knotShape s (AtIndex 0 :: h) j) (\z => mapR (MkNonEmpty z) (decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h 1 (AfterText (elementText j)) js)) prf
        (ys ** (setGot, same)) = mapGot (decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h 1 (AfterText (elementText j)) js) (MkNonEmpty y) rest
        (eq, asc) = canonSet l s h 1 (AfterText (elementText j)) js ys setGot in
    case same of
      Refl => (rewrite canonIn l s (AtIndex 0 :: h) j y got in rewrite eq in Refl,
               rewrite canonIn l s (AtIndex 0 :: h) j y got in rewrite eq in asc)
  canonSet1 l s h (JArray []) x xs prf = absurd prf
  canonSet1 l s h (JObject _) x xs prf = absurd prf
  canonSet1 l s h (JString _) x xs prf = absurd prf
  canonSet1 l s h (JInt _) x xs prf = absurd prf
  canonSet1 l s h (JBool _) x xs prf = absurd prf

  ||| An arm's `kind` member read holds the arm's tag, and the members after it were read.
  kindGot : PrimLaws -> (fs : Fields Inner NoKind ts) -> (h : Here) -> (tag : String) -> (j : Json)
           -> (ms : List (String, Json)) -> (hs : All ts) -> kindThen KnotArms Grizzle.Desc.Spec.knotShape fs h tag j ms = Got hs
           -> (j = JString tag, decodeFields KnotArms Grizzle.Desc.Spec.knotShape fs h tag ms = Got hs)
  kindGot l fs h tag (JString t) ms hs prf with (t == tag) proof et
    kindGot l fs h tag (JString t) ms hs prf | True = (cong JString (l.textEq t tag et), prf)
    kindGot l fs h tag (JString t) ms hs prf | False = absurd prf
  kindGot l fs h tag (JObject _) ms hs prf = absurd prf
  kindGot l fs h tag (JArray _) ms hs prf = absurd prf
  kindGot l fs h tag (JInt _) ms hs prf = absurd prf
  kindGot l fs h tag (JBool _) ms hs prf = absurd prf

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
    canonOut l (SList1 Set s) h (JArray (j :: js)) _ prf | Got x with (decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h 1 (AfterText (elementText j)) js) proof rest
      canonOut l (SList1 Set s) h (JArray (j :: js)) _ Refl | Got x | Got xs =
        let (eq, asc) = canonSetOut l s h 1 (AfterText (elementText j)) js xs rest in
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

  0 canonSetOut : PrimLaws -> (s : Spec Outer a) -> (h : Here) -> (i : Nat) -> (prev : After) -> (js : List Json) -> (xs : List a)
               -> decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h i prev js = Got xs
               -> (encodeOutList Grizzle.Desc.Spec.encodeKnot s xs = js, ascendingFrom prev js = True)
  canonSetOut l s h i prev [] [] Refl = (Refl, Refl)
  canonSetOut l s h i prev (j :: js) _ prf with (setStep prev (AtIndex i :: h) j) proof step
    canonSetOut l s h i prev (j :: js) _ prf | Got () with (decode KnotArms Grizzle.Desc.Spec.knotShape s (AtIndex i :: h) j) proof got
      canonSetOut l s h i prev (j :: js) _ prf | Got () | Got x with (decodeSet KnotArms Grizzle.Desc.Spec.knotShape s h (S i) (AfterText (elementText j)) js) proof rest
        canonSetOut l s h i prev (j :: js) _ Refl | Got () | Got x | Got xs =
          let (eq, asc) = canonSetOut l s h (S i) (AfterText (elementText j)) js xs rest in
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
  canonFieldsOut l (FKind fs) h tag ((k, j) :: ms) hs prf with (k == "kind") proof ek
    canonFieldsOut l (FKind fs) h tag ((k, j) :: ms) hs prf | True =
      let (isTag, rest) = kindGotOut l fs h tag j ms hs prf in
      rewrite l.textEq k "kind" ek in rewrite isTag in rewrite canonFieldsOut l fs h tag ms hs rest in Refl
    canonFieldsOut l (FKind fs) h tag ((k, j) :: ms) hs prf | False with (compareNames k "kind" == LT)
      canonFieldsOut l (FKind fs) h tag ((k, j) :: ms) hs prf | False | True = absurd prf
      canonFieldsOut l (FKind fs) h tag ((k, j) :: ms) hs prf | False | False = absurd prf

  0 kindGotOut : PrimLaws -> (fs : Fields Outer NoKind ts) -> (h : Here) -> (tag : String) -> (j : Json)
              -> (ms : List (String, Json)) -> (hs : All ts) -> kindThen KnotArms Grizzle.Desc.Spec.knotShape fs h tag j ms = Got hs
              -> (j = JString tag, decodeFields KnotArms Grizzle.Desc.Spec.knotShape fs h tag ms = Got hs)
  kindGotOut l fs h tag (JString t) ms hs prf with (t == tag) proof et
    kindGotOut l fs h tag (JString t) ms hs prf | True = (cong JString (l.textEq t tag et), prf)
    kindGotOut l fs h tag (JString t) ms hs prf | False = absurd prf
  kindGotOut l fs h tag (JObject _) ms hs prf = absurd prf
  kindGotOut l fs h tag (JArray _) ms hs prf = absurd prf
  kindGotOut l fs h tag (JInt _) ms hs prf = absurd prf
  kindGotOut l fs h tag (JBool _) ms hs prf = absurd prf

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

Uninhabited (Fails p e = Holds x) where
  uninhabited Refl impossible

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

||| Spans the reader admitted ascend by node.
0 spansAscend : (nodes, files, i : Nat) -> (prev : Lookup Nat) -> (ss : List NodeSpan) -> spansFrom nodes files i prev ss = Holds ()
             -> nodesAscend prev ss = True
spansAscend nodes files i prev [] _ = Refl
spansAscend nodes files i prev (s :: rest) prf with (s.node >= nodes)
  spansAscend nodes files i prev (s :: rest) prf | True = absurd prf
  spansAscend nodes files i prev (s :: rest) prf | False with (s.file >= files)
    spansAscend nodes files i prev (s :: rest) prf | False | True = absurd prf
    spansAscend nodes files i Missing (s :: rest) prf | False | False = spansAscend nodes files (S i) (Found s.node) rest prf
    spansAscend nodes files i (Found p) (s :: rest) prf | False | False with (p < s.node)
      spansAscend nodes files i (Found p) (s :: rest) prf | False | False | True = spansAscend nodes files (S i) (Found s.node) rest prf
      spansAscend nodes files i (Found p) (s :: rest) prf | False | False | False = absurd prf

||| A span checked from its written members is written as them.
0 spanWritten : (h : Here) -> (r : RawSpan) -> (s : NodeSpan) -> nodeSpan h r = Holds s
             -> nodeSpanJson s = encodeOut Grizzle.Desc.Spec.encodeKnot (SObj Grizzle.Desc.Decode.rawSpanObj) r
spanWritten h (MkRawSpan c f l n) s prf with (checkBool (1 <= l))
  spanWritten h (MkRawSpan c f l n) s prf | IsTrue lp with (checkBool (1 <= c))
    spanWritten h (MkRawSpan c f l n) _ Refl | IsTrue lp | IsTrue cp = Refl
    spanWritten h (MkRawSpan c f l n) s prf | IsTrue lp | IsFalse _ = absurd prf
  spanWritten h (MkRawSpan c f l n) s prf | IsFalse _ = absurd prf

0 spansWritten : (h : Here) -> (i : Nat) -> (rs : List RawSpan) -> (ss : List NodeSpan) -> spanList h i rs = Holds ss
              -> map Grizzle.Desc.Encode.nodeSpanJson ss = encodeOutList Grizzle.Desc.Spec.encodeKnot (SObj Grizzle.Desc.Decode.rawSpanObj) rs
spansWritten h i [] [] Refl = Refl
spansWritten h i (r :: rs) ss prf with (nodeSpan (AtIndex i :: h) r) proof held
  spansWritten h i (r :: rs) ss prf | Holds s with (spanList h (S i) rs) proof more
    spansWritten h i (r :: rs) _ Refl | Holds s | Holds ss' =
      cong2 (::) (spanWritten (AtIndex i :: h) r s held) (spansWritten h (S i) rs ss' more)
    spansWritten h i (r :: rs) ss prf | Holds s | Fails _ _ = absurd prf
  spansWritten h i (r :: rs) ss prf | Fails _ _ = absurd prf

||| A span table's files and spans, as read, written back.
0 filesSpans : PrimLaws -> (h : Here) -> (fs, ss : Json) -> (files : List ProjectPath)
            -> decode KnotArms Grizzle.Desc.Spec.knotShape {v = Outer} (SList Set (SLeaf LProjectPath)) (AtKey "files" :: h) fs = Got files
            -> (raws : List RawSpan) -> decode KnotArms Grizzle.Desc.Spec.knotShape (SList Sequence (SObj Grizzle.Desc.Decode.rawSpanObj)) (AtKey "spans" :: h) ss = Got raws
            -> (spans : List NodeSpan) -> spanList (AtKey "spans" :: h) 0 raws = Holds spans
            -> nodesAscend Missing spans = True
            -> Encode.spanTable (MkSpanTable files spans) = JObject [("files", fs), ("spans", ss)]
filesSpans l h (JArray fjs) (JArray sjs) files fg raws rg spans sg nasc =
  let (fileEq, fileAsc) = canonSetOut l (SLeaf LProjectPath) (AtKey "files" :: h) 0 AtFirst fjs files fg
      rawEq = canonSeqOut l (SObj Grizzle.Desc.Decode.rawSpanObj) (AtKey "spans" :: h) 0 sjs raws rg
      cond = andBIntro (trans (cong (ascendingFrom AtFirst) fileEq) fileAsc) nasc in
  trans (spanTableFast (MkSpanTable files spans) cond)
        (cong2 (\a, b => JObject [("files", JArray a), ("spans", JArray b)]) fileEq
               (trans (spansWritten (AtKey "spans" :: h) 0 raws spans sg) rawEq))
filesSpans l h (JArray _) (JObject _) _ _ _ rg _ _ _ = absurd rg
filesSpans l h (JArray _) (JString _) _ _ _ rg _ _ _ = absurd rg
filesSpans l h (JArray _) (JInt _) _ _ _ rg _ _ _ = absurd rg
filesSpans l h (JArray _) (JBool _) _ _ _ rg _ _ _ = absurd rg
filesSpans l h (JObject _) _ _ fg _ _ _ _ _ = absurd fg
filesSpans l h (JString _) _ _ fg _ _ _ _ _ = absurd fg
filesSpans l h (JInt _) _ _ fg _ _ _ _ _ = absurd fg
filesSpans l h (JBool _) _ _ fg _ _ _ _ _ = absurd fg

||| A span table the reader read and whose spans ascend is written as it was read.
0 spanTableWritten : PrimLaws -> (h : Here) -> (j : Json) -> (t : SpanTable) -> Decode.spanTable h j = Holds t
                  -> nodesAscend Missing t.spans = True -> Encode.spanTable t = j
spanTableWritten l h (JObject [(k1, fs), (k2, ss)]) t prf asc with (k1 == "files") proof e1
  spanTableWritten l h (JObject [(k1, fs), (k2, ss)]) t prf asc | True with (k2 == "spans") proof e2
    spanTableWritten l h (JObject [(k1, fs), (k2, ss)]) t prf asc | True | True =
      let MkBoundHolds files filesHold rest = bindHolds (fromReading (decode KnotArms Grizzle.Desc.Spec.knotShape {v = Outer} (SList Set (SLeaf LProjectPath)) (AtKey "files" :: h) fs)) _ prf
          MkBoundHolds raws rawsHold rest' = bindHolds (fromReading (decode KnotArms Grizzle.Desc.Spec.knotShape (SList Sequence (SObj Grizzle.Desc.Decode.rawSpanObj)) (AtKey "spans" :: h) ss)) _ rest
          MkBoundHolds spans spansHold tIs = bindHolds (spanList (AtKey "spans" :: h) 0 raws) _ rest'
          asc' = replace {p = \u => nodesAscend Missing u.spans = True} (sym (holdsInjective tIs)) asc in
      rewrite sym (holdsInjective tIs) in rewrite l.textEq k1 "files" e1 in rewrite l.textEq k2 "spans" e2 in
      filesSpans l h fs ss files (readingHolds _ filesHold) raws (readingHolds _ rawsHold) spans spansHold asc'
    spanTableWritten l h (JObject [(k1, fs), (k2, ss)]) t prf asc | True | False = absurd prf
  spanTableWritten l h (JObject [(k1, fs), (k2, ss)]) t prf asc | False = absurd prf
spanTableWritten l h (JObject []) t prf asc = absurd prf
spanTableWritten l h (JObject [(_, _)]) t prf asc = absurd prf
spanTableWritten l h (JObject ((_, _) :: (_, _) :: (_, _) :: _)) t prf asc = absurd prf
spanTableWritten l h (JArray _) t prf asc = absurd prf
spanTableWritten l h (JString _) t prf asc = absurd prf
spanTableWritten l h (JInt _) t prf asc = absurd prf
spanTableWritten l h (JBool _) t prf asc = absurd prf

||| Layers the reader found in their one order are in it.
0 inOrder : (d : SemanticDesc) -> layerOrder d = Holds () -> inLayerOrder d.schemas = True
inOrder d prf with (inLayerOrder d.schemas)
  inOrder d prf | True = Refl
  inOrder d prf | False = absurd prf

||| The compile input's members, as read, written back (its format and version members as they were).
public export
record MembersWritten (ms : List (String, Json)) (i : CompileInput) where
  constructor MkMembersWritten
  formatJson : Json
  versionJson : Json
  members : ms = [ ("description", encodeDescJson i.description), ("emit", emitMap i.emit), ("format", formatJson)
                 , ("spans", Encode.spanTable i.spans), ("version", versionJson) ]

0 inputWritten : PrimLaws -> (ms : List (String, Json)) -> (i : CompileInput) -> (src : Json) -> input ms = Holds (i, src)
              -> layerOrder i.description = Holds () -> nodesAscend Missing i.spans.spans = True -> MembersWritten ms i
inputWritten l [(k1, dj), (k2, ej), (k3, fj), (k4, sj), (k5, vj)] i src prf ord asc
  with (andB (k1 == "description") (andB (k2 == "emit") (andB (k3 == "format") (andB (k4 == "spans") (k5 == "version"))))) proof keys
  inputWritten l [(k1, dj), (k2, ej), (k3, fj), (k4, sj), (k5, vj)] i src prf ord asc | True =
    let MkBoundHolds d dHold rest = bindHolds (fromReading (decode KnotArms Grizzle.Desc.Spec.knotShape (SObj Grizzle.Desc.Spec.descriptionObj) [AtKey descriptionMember] dj)) _ prf
        MkBoundHolds e eHold rest' = bindHolds (fromReading (decode KnotArms Grizzle.Desc.Spec.knotShape (SObj Grizzle.Desc.Spec.emitMapObj) [AtKey "emit"] ej)) _ rest
        MkBoundHolds t tHold built = bindHolds (spanTable [AtKey "spans"] sj) _ rest'
        iIs = holdsInjective built
        dWritten = canonOut l (SObj Grizzle.Desc.Spec.descriptionObj) [AtKey descriptionMember] dj d (readingHolds _ dHold)
        eWritten = canonOut l (SObj Grizzle.Desc.Spec.emitMapObj) [AtKey "emit"] ej e (readingHolds _ eHold)
        ord' = replace {p = \u => layerOrder u.description = Holds ()} (sym (pairFst iIs)) ord
        asc' = replace {p = \u => nodesAscend Missing u.spans.spans = True} (sym (pairFst iIs)) asc
        tWritten = spanTableWritten l [AtKey "spans"] sj t tHold asc'
        k1Is = l.textEq k1 "description" (andBLeft keys)
        k2Is = l.textEq k2 "emit" (andBLeft (andBRight keys))
        k3Is = l.textEq k3 "format" (andBLeft (andBRight (andBRight keys)))
        k4Is = l.textEq k4 "spans" (andBLeft (andBRight (andBRight (andBRight keys))))
        k5Is = l.textEq k5 "version" (andBRight (andBRight (andBRight (andBRight keys)))) in
    replace {p = MembersWritten [(k1, dj), (k2, ej), (k3, fj), (k4, sj), (k5, vj)]} (pairFst iIs)
      (the (MembersWritten [(k1, dj), (k2, ej), (k3, fj), (k4, sj), (k5, vj)] (MkCompileInput d t e)) $ MkMembersWritten fj vj
        (rewrite k1Is in rewrite k2Is in rewrite k3Is in rewrite k4Is in rewrite k5Is in
         rewrite trans (descKept d (inOrder d ord')) dWritten in rewrite trans (emitAs e) eWritten in rewrite tWritten in Refl))
  inputWritten l [(k1, dj), (k2, ej), (k3, fj), (k4, sj), (k5, vj)] i src prf ord asc | False = absurd prf
inputWritten l [] i src prf ord asc = absurd prf
inputWritten l [(_, _)] i src prf ord asc = absurd prf
inputWritten l [(_, _), (_, _)] i src prf ord asc = absurd prf
inputWritten l [(_, _), (_, _), (_, _)] i src prf ord asc = absurd prf
inputWritten l [(_, _), (_, _), (_, _), (_, _)] i src prf ord asc = absurd prf
inputWritten l ((_, _) :: (_, _) :: (_, _) :: (_, _) :: (_, _) :: (_, _) :: _) i src prf ord asc = absurd prf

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
            canonical l (JObject ms) i prf | Found (JString f) | False | Found (JInt n) | True | False | Holds (i0, src) with (layers i0.description)
              canonical l (JObject ms) i prf | Found (JString f) | False | Found (JInt n) | True | False | Holds (i0, src) | Holds () with (layerOrder i0.description) proof lo
                canonical l (JObject ms) i prf | Found (JString f) | False | Found (JInt n) | True | False | Holds (i0, src) | Holds () | Holds () with (spansFrom (objectCount src) (length i0.spans.files) 0 Missing i0.spans.spans) proof sv
                  canonical l (JObject ms) i prf | Found (JString f) | False | Found (JInt n) | True | False | Holds (i0, src) | Holds () | Holds () | Holds () =
                    let w = inputWritten l ms i0 src ip lo (spansAscend (objectCount src) (length i0.spans.files) 0 Missing i0.spans.spans sv)
                        (fm, vm) = envelope ms i0 w
                        fIs = trans (foundInjective (trans (sym fm) ef)) (cong JString (notEqual l f formatName nf))
                        vIs = trans (foundInjective (trans (sym vm) ev)) (cong JInt (notEqualInteger l n formatVersion nv)) in
                    rewrite sym (decodedInjective prf) in
                    trans (inputAs i0)
                          (trans (cong2 (\a, b => JObject [ ("description", encodeDescJson i0.description), ("emit", emitMap i0.emit), ("format", a)
                                                           , ("spans", Encode.spanTable i0.spans), ("version", b) ])
                                        (sym fIs) (sym vIs))
                                 (cong JObject (sym w.members)))
                  canonical l (JObject ms) i prf | Found (JString f) | False | Found (JInt n) | True | False | Holds (i0, src) | Holds () | Holds () | Fails p e = void (refusedIsNot {p} {f = e} prf)
                canonical l (JObject ms) i prf | Found (JString f) | False | Found (JInt n) | True | False | Holds (i0, src) | Holds () | Fails p e = void (refusedIsNot {p} {f = e} prf)
              canonical l (JObject ms) i prf | Found (JString f) | False | Found (JInt n) | True | False | Holds (i0, src) | Fails p e = void (refusedIsNot {p} {f = e} prf)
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
