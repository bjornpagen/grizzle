||| The one decoder of the wire: every node read from its spec (Grizzle.Desc.Wire.Spec), refusing the first offending
||| node in text order at its JSON path with a closed fault. It recurses on the JSON value alone (an object's members and
||| an array's elements are its subterms), so it is total with no fuel. Members are read in lockstep with the spec's
||| names, which ascend as the text's do, so the first fault met is the first in the text.
module Grizzle.Desc.Wire.Read

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Json
import Grizzle.Desc.Ast
import Grizzle.Desc.Wire.Knot
import Grizzle.Desc.Wire.Spec

%default total

------------------------------------------------------------------------------------------------------------------------
-- Faults
------------------------------------------------------------------------------------------------------------------------

||| A text of the format refined by a check: an integer's digits, a decimal's, a path from the project root.
public export
data RefinedText = IntegerDigits | DecimalDigits | ProjectPathText

||| Why a node is no node of its spec. Every fault is the writer's bug, never the author's (the author's mistakes are
||| refused by the checker, at their span).
public export
data WireFault : Type where
  NotObject : WireFault
  NotArray : WireFault
  NotText : WireFault
  NotInteger : WireFault
  NotBoolean : WireFault
  ||| The spec's member, absent here.
  MissingMember : (member : String) -> WireFault
  ||| A member the node does not have.
  ExtraMember : (member : String) -> WireFault
  ||| A sum's `kind` naming none of its arms.
  UnknownKind : (found : String) -> (arms : List String) -> WireFault
  ||| A word of none of its vocabulary's texts.
  UnknownWord : (found : String) -> (words : List String) -> WireFault
  EmptyName : WireFault
  OutsideSafeRange : WireFault
  NotPositive : WireFault
  Negative : WireFault
  Malformed : RefinedText -> WireFault
  ||| A pattern's flags other than `["u"]` or `["s","u"]`.
  InvalidPatternFlags : WireFault
  ||| An array that holds at least one element, empty.
  EmptyNonEmpty : WireFault
  ||| A set's element not after the one before it in canonical order.
  SetOutOfOrder : WireFault
  ||| A set's element equal to the one before it.
  SetRepeats : WireFault
  ||| A constant relation's tuple of another length than its heading.
  TupleArity : (heading : Nat) -> (tuple : Nat) -> WireFault

||| A reading: the value, or the path of the first offending node and its fault.
public export
data Reading : Type -> Type where
  Got : a -> Reading a
  Bad : JsonPath -> WireFault -> Reading a

||| Bind, defined by matching so that proofs reduce through it.
public export
bindR : Reading a -> (a -> Reading b) -> Reading b
bindR (Got x) f = f x
bindR (Bad p e) _ = Bad p e

public export
mapR : (a -> b) -> Reading a -> Reading b
mapR f (Got x) = Got (f x)
mapR _ (Bad p e) = Bad p e

||| A reversed path: the innermost segment first, so a segment is added in O(1).
public export
Here : Type
Here = List JsonSegment

public export
refuse : Here -> WireFault -> Reading a
refuse h e = Bad (reverse h) e

------------------------------------------------------------------------------------------------------------------------
-- Leaves
------------------------------------------------------------------------------------------------------------------------


||| A string node's text.
public export
asText : Here -> Json -> Reading String
asText _ (JString s) = Got s
asText h _ = refuse h NotText

||| An integer node's value.
public export
asInteger : Here -> Json -> Reading Integer
asInteger _ (JInt n) = Got n
asInteger h _ = refuse h NotInteger

||| A boolean node's value.
public export
asBool : Here -> Json -> Reading Bool
asBool _ (JBool b) = Got b
asBool h _ = refuse h NotBoolean

||| A pattern's two flags: `s` then `u`.
public export
flagsPair : Here -> String -> String -> Reading PatternFlags
flagsPair h s u = if s == "s" then (if u == "u" then Got (MkPatternFlags True) else refuse h InvalidPatternFlags)
                  else refuse h InvalidPatternFlags

||| A pattern's flags after their first text: `["u"]` or `["s","u"]`, nothing else.
public export
flagsAfter : Here -> String -> List Json -> Reading PatternFlags
flagsAfter h u [] = if u == "u" then Got (MkPatternFlags False) else refuse h InvalidPatternFlags
flagsAfter h s [j] = bindR (asText h j) (flagsPair h s)
flagsAfter h _ (_ :: _ :: _) = refuse h InvalidPatternFlags

public export
decodeFlags : Here -> Json -> Reading PatternFlags
decodeFlags h (JArray (j :: js)) = bindR (asText h j) (\s => flagsAfter h s js)
decodeFlags h _ = refuse h InvalidPatternFlags

||| A count: a safe integer of at least 0.
public export
natOf : Here -> Integer -> Reading Nat
natOf h n = if not (isSafeInteger n) then refuse h OutsideSafeRange else if n < 0 then refuse h Negative else Got (integerToNat n)

public export
nameOf : Here -> String -> Reading Name
nameOf h s = case mkName s of
  IsName n => Got n
  EmptyName => refuse h EmptyName

public export
safeIntOf : Here -> Integer -> Reading SafeInt
safeIntOf h n = case mkSafeInt n of
  IsSafeInt i => Got i
  OutOfRange => refuse h OutsideSafeRange

public export
positiveOf : Here -> Integer -> Reading PositiveInt
positiveOf h n = case mkPositiveInt n of
  IsPositiveInt p => Got p
  NotPositiveInt => refuse h NotPositive

public export
integerTextOf : Here -> String -> Reading IntegerText
integerTextOf h s = case checkBool (isIntegerText s) of
  IsTrue prf => Got (MkIntegerText s prf)
  IsFalse _ => refuse h (Malformed IntegerDigits)

public export
decimalTextOf : Here -> String -> Reading DecimalText
decimalTextOf h s = case checkBool (isDecimalText s) of
  IsTrue prf => Got (MkDecimalText s prf)
  IsFalse _ => refuse h (Malformed DecimalDigits)

public export
projectPathOf : Here -> String -> Reading ProjectPath
projectPathOf h s = case checkBool (isProjectPath s) of
  IsTrue prf => Got (MkProjectPath s prf)
  IsFalse _ => refuse h (Malformed ProjectPathText)

public export
wordOf : Words a -> Here -> String -> Reading a
wordOf w h s = case findWord w.text w.cases s of
  Found x => Got x
  Missing => refuse h (UnknownWord s (map w.text w.cases))

public export
decodeLeaf : Leaf a -> Here -> Json -> Reading a
decodeLeaf LText h j = asText h j
decodeLeaf LName h j = bindR (asText h j) (nameOf h)
decodeLeaf LSafeInt h j = bindR (asInteger h j) (safeIntOf h)
decodeLeaf LPositive h j = bindR (asInteger h j) (positiveOf h)
decodeLeaf LNat h j = bindR (asInteger h j) (natOf h)
decodeLeaf LBool h j = asBool h j
decodeLeaf (LWord w) h j = bindR (asText h j) (wordOf w h)
decodeLeaf LIntegerText h j = bindR (asText h j) (integerTextOf h)
decodeLeaf LDecimalText h j = bindR (asText h j) (decimalTextOf h)
decodeLeaf LProjectPath h j = bindR (asText h j) (projectPathOf h)
decodeLeaf LPatternFlags h j = decodeFlags h j

------------------------------------------------------------------------------------------------------------------------
-- Nodes
------------------------------------------------------------------------------------------------------------------------

||| Whether an element comes next in a set: strictly after the element before it.
public export
setStep : After -> Here -> Json -> Reading ()
setStep AtFirst _ _ = Got ()
setStep (AfterText p) h j = case compareNames p (elementText j) of
  LT => Got ()
  EQ => refuse h SetRepeats
  GT => refuse h SetOutOfOrder

||| The member named `k` of an object's members.
public export
memberNamed : String -> List (String, Json) -> Lookup Json
memberNamed _ [] = Missing
memberNamed k ((k', j) :: ms) = if k == k' then Found j else memberNamed k ms

||| A constant relation's members after its heading, before the tuples' lengths are checked.
public export
valuesTail : Fields v WithKind [List (List ValueDesc)]
valuesTail = FKind $ FMember (wire "tuples") (SList Set (SList Sequence (SKnot KValue))) FNil

||| Every tuple of a constant relation as long as its heading.
public export
aligned : Here -> Nat -> Nat -> List (List ValueDesc) -> Reading ()
aligned _ _ _ [] = Got ()
aligned h k i (t :: ts) =
  if length t == k then aligned h k (S i) ts else refuse (AtIndex i :: AtKey "tuples" :: h) (TupleArity k (length t))

parameters (armsOf : Knot -> List (List Type)) (shapeOf : (k : Knot) -> Shape Inner (KnotTy k) (armsOf k))
  mutual
    public export
    decode : Spec v a -> Here -> Json -> Reading a
    decode (SLeaf l) h j = decodeLeaf l h j
    decode (SList o s) h (JArray js) = decodeList o s h js
    decode (SList1 o s) h (JArray js) = decodeList1 o s h js
    decode (SKnot k) h (JObject ms) = decodeShape (shapeOf k) h ms
    decode (SObj o) h (JObject ms) = decodeShape o.shape h ms
    decode (SList _ _) h _ = refuse h NotArray
    decode (SList1 _ _) h _ = refuse h NotArray
    decode (SKnot _) h _ = refuse h NotObject
    decode (SObj _) h _ = refuse h NotObject

    public export
    decodeList : Order -> Spec v a -> Here -> List Json -> Reading (List a)
    decodeList Sequence s h js = decodeSeq s h 0 js
    decodeList Set s h js = decodeSet s h 0 AtFirst js

    public export
    decodeList1 : Order -> Spec v a -> Here -> List Json -> Reading (NonEmpty a)
    decodeList1 _ _ h [] = refuse h EmptyNonEmpty
    decodeList1 Sequence s h (j :: js) =
      bindR (decode s (AtIndex 0 :: h) j) (\x => mapR (MkNonEmpty x) (decodeSeq s h 1 js))
    decodeList1 Set s h (j :: js) =
      bindR (decode s (AtIndex 0 :: h) j) (\x => mapR (MkNonEmpty x) (decodeSet s h 1 (AfterText (elementText j)) js))

    public export
    decodeSeq : Spec v a -> Here -> Nat -> List Json -> Reading (List a)
    decodeSeq _ _ _ [] = Got []
    decodeSeq s h i (j :: js) = bindR (decode s (AtIndex i :: h) j) (\x => mapR (x ::) (decodeSeq s h (S i) js))

    public export
    decodeSet : Spec v a -> Here -> Nat -> After -> List Json -> Reading (List a)
    decodeSet _ _ _ _ [] = Got []
    decodeSet s h i prev (j :: js) =
      bindR (setStep prev (AtIndex i :: h) j) (\_ =>
      bindR (decode s (AtIndex i :: h) j) (\x =>
      mapR (x ::) (decodeSet s h (S i) (AfterText (elementText j)) js)))

    public export
    decodeShape : Shape v a tss -> Here -> List (String, Json) -> Reading a
    decodeShape (Record fs inj) h ms = mapR inj (decodeFields fs h "" ms)
    decodeShape (Sum as) h ms = case memberNamed "kind" ms of
      Found (JString t) => decodeArm as as t h ms
      Found _ => refuse (AtKey "kind" :: h) NotText
      Missing => refuse h (MissingMember "kind")

    ||| The arm whose tag is `t`, read; `every` is the whole sum, for the fault naming its tags.
    public export
    decodeArm : Arms v a tss -> Arms v a uss -> String -> Here -> List (String, Json) -> Reading a
    decodeArm every (ALast a) t h ms =
      if a.tag.text == t then mapR a.inject (decodeFields a.fields h t ms) else refuse (AtKey "kind" :: h) (UnknownKind t (armTags every))
    decodeArm every (ACons a rest) t h ms =
      if a.tag.text == t then mapR a.inject (decodeFields a.fields h t ms) else decodeArm every rest t h ms

    ||| Members in lockstep with the spec's names: a member before the next expected one is extra, the expected one
    ||| absent is missing; `tag` is the arm's, which the `kind` member must hold.
    public export
    decodeFields : Fields v hk ts -> Here -> String -> List (String, Json) -> Reading (All ts)
    decodeFields FNil _ _ [] = Got []
    decodeFields FNil h _ ((k, _) :: _) = refuse (AtKey k :: h) (ExtraMember k)
    decodeFields (FMember n s fs) h tag ((k, j) :: ms) =
      if n.text == k then bindR (decode s (AtKey k :: h) j) (\x => mapR (x ::) (decodeFields fs h tag ms))
      else if compareNames k n.text == LT then refuse (AtKey k :: h) (ExtraMember k)
      else refuse h (MissingMember n.text)
    decodeFields (FMember n _ _) h _ [] = refuse h (MissingMember n.text)
    decodeFields (FKind fs) h tag ((k, j) :: ms) =
      if k == "kind" then kindThen fs h tag j ms
      else if compareNames k "kind" == LT then refuse (AtKey k :: h) (ExtraMember k) else refuse h (MissingMember "kind")
    decodeFields (FKind _) h _ [] = refuse h (MissingMember "kind")
    decodeFields FValues h _ [] = refuse h (MissingMember "heading")
    decodeFields FValues h tag ((k, j) :: ms) =
      if k == "heading" then
        bindR (decode {v = Inner} (SList1 Set (SKnot KAttribute)) (AtKey k :: h) j) (\hd =>
        bindR (decodeFields {v = Inner} valuesTail h tag ms) (\[ts] =>
        mapR (\() => [hd, ts]) (aligned h (neLength hd) 0 ts)))
      else if compareNames k "heading" == LT then refuse (AtKey k :: h) (ExtraMember k)
      else refuse h (MissingMember "heading")

    ||| An arm's `kind` member holding its tag, then the members after it.
    public export
    kindThen : Fields v NoKind ts -> Here -> String -> Json -> List (String, Json) -> Reading (All ts)
    kindThen fs h tag (JString t) ms = if t == tag then decodeFields fs h tag ms else refuse (AtKey "kind" :: h) (UnknownKind t [tag])
    kindThen _ h _ _ _ = refuse (AtKey "kind" :: h) NotText
