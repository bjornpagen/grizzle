||| The one decoder of the wire: every node read from its spec (Grizzle.Desc.Wire.Spec), refusing the first offending
||| node in text order at its JSON path with a closed fault. It recurses on the JSON value alone (an object's members and
||| an array's elements are its subterms), so it is total with no fuel. Members are read in lockstep with the spec's
||| names, which ascend as the text's do, so the first fault met is the first in the text.
module Grizzle.Desc.Wire.Read

import Data.List
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Json
import Grizzle.Desc.Ast
import Grizzle.Desc.Wire.Knot
import Grizzle.Desc.Wire.Spec
import Grizzle.Encoding.Sha256

%default total

------------------------------------------------------------------------------------------------------------------------
-- Faults
------------------------------------------------------------------------------------------------------------------------

||| A text of the format refined by a check: an integer's digits, a decimal's, a path from the project root.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
data RefinedText = IntegerDigits | DecimalDigits | ProjectPathText | DigestHexText | SeparatorText | NulFreeText | WordingText
=======
data RefinedText = IntegerDigits | DecimalDigits | ProjectPathText | DigestHexText | SeparatorText
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
data RefinedText = IntegerDigits | DecimalDigits | ProjectPathText | DigestHexText | SeparatorText
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  ||| A pattern's source grizzle's regex grammar refuses: its first construct outside it.
  NotPatternSource : PatternFault -> WireFault
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| An array that holds at least one element, empty.
  EmptyNonEmpty : WireFault
  ||| A set's element not after the one before it in canonical order.
  SetOutOfOrder : WireFault
  ||| A set's element equal to the one before it.
  SetRepeats : WireFault
  ||| A constant relation's tuple of another length than its heading.
  TupleArity : (heading : Nat) -> (tuple : Nat) -> WireFault
  ||| A constant relation's heading naming one attribute twice.
  NameRepeated : WireFault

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


||| A text leaf's refinement: what a string node must be to be read as its leaf, decided on its text.
public export
data Refined : Type -> Type where
  AnyText : Refined String
  AName : Refined Name
  AWord : Words a -> Refined a
  AnIntegerText : Refined IntegerText
  ADecimalText : Refined DecimalText
  AProjectPath : Refined ProjectPath
  ADigest : Refined Digest
  ASeparator : Refined Separator
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  APgText : Refined PgText
  AWording : Refined Wording
  APatternSource : Refined PatternSource
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A text as its refinement reads it, or the fault refusing it.
public export
refineText : Refined a -> String -> Either WireFault a
refineText AnyText s = Right s
refineText AName s = case mkName s of
  IsName n => Right n
  EmptyName => Left EmptyName
refineText (AWord w) s = case findWord w.text w.cases s of
  Found x => Right x
  Missing => Left (UnknownWord s (map w.text w.cases))
refineText AnIntegerText s = case checkBool (isIntegerText s) of
  IsTrue prf => Right (MkIntegerText s prf)
  IsFalse _ => Left (Malformed IntegerDigits)
refineText ADecimalText s = case checkBool (isDecimalText s) of
  IsTrue prf => Right (MkDecimalText s prf)
  IsFalse _ => Left (Malformed DecimalDigits)
refineText AProjectPath s = case checkBool (isProjectPath s) of
  IsTrue prf => Right (MkProjectPath s prf)
  IsFalse _ => Left (Malformed ProjectPathText)
refineText ADigest s = case digestOfHex (unpack s) of
  Found d => if digestHex d == s then Right d else Left (Malformed DigestHexText)
  Missing => Left (Malformed DigestHexText)
refineText ASeparator s = case checkBool (isSeparator s) of
  IsTrue prf => Right (MkSeparator s prf)
  IsFalse _ => Left (Malformed SeparatorText)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
refineText APgText s = case checkBool (hasNul s) of
  IsFalse prf => Right (MkPgText s prf)
  IsTrue _ => Left (Malformed NulFreeText)
refineText AWording s = case checkBool (isWording s) of
  IsTrue prf => Right (MkWording s prf)
  IsFalse _ => Left (Malformed WordingText)
refineText APatternSource s = case checkBool (isSourceText s) of
  IsTrue prf => Right (MkPatternSource s prf)
  IsFalse no => Left (NotPatternSource (sourceFault s no))
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A string node read as its refinement.
public export
decodeText : Refined a -> Here -> Json -> Reading a
decodeText r h (JString s) = case refineText r s of
  Right x => Got x
  Left e => refuse h e
decodeText _ h _ = refuse h NotText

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

||| A pattern's flags: exactly `["u"]` or `["s","u"]`.
public export
decodeFlags : Here -> Json -> Reading PatternFlags
decodeFlags h (JArray [JString u]) = if u == "u" then Got (MkPatternFlags False) else refuse h InvalidPatternFlags
decodeFlags h (JArray [JString s, JString u]) =
  if s == "s" then (if u == "u" then Got (MkPatternFlags True) else refuse h InvalidPatternFlags) else refuse h InvalidPatternFlags
decodeFlags h _ = refuse h InvalidPatternFlags

||| A count of the format: a Nat of the safe range.
public export
natFrom : Here -> Nat -> Reading SafeNat
natFrom h n = case mkSafeNat n of
  IsSafeNat k => Got k
  TooLarge => refuse h OutsideSafeRange

||| A count or an index: an integer of at least 0 and at most 2^53 - 1.
public export
natOf : Here -> Integer -> Reading SafeNat
natOf h n = if not (isSafeInteger n) then refuse h OutsideSafeRange else if n < 0 then refuse h Negative else natFrom h (integerToNat n)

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


mutual
  ||| The names of a set after `prev`, the `i`th on: each a name after the one before it by their keys (the set's order,
  ||| the order of their canonical texts), so the set's proof is built as it is read.
  public export
  decodeNames : Here -> Nat -> (prev : Name) -> List Json -> Reading (ys : List Name ** keysAscend (nameKeys (prev :: ys)) = True)
  decodeNames _ _ _ [] = Got ([] ** Refl)
  decodeNames h i prev (j :: js) = bindR (decodeText AName (AtIndex i :: h) j) (\n => nameStep h i prev n (keyOrder (nameKey prev) (nameKey n)) Refl js)

  public export
  nameStep : Here -> Nat -> (prev, n : Name) -> (o : Ordering) -> keyOrder (nameKey prev) (nameKey n) = o -> List Json
          -> Reading (ys : List Name ** keysAscend (nameKeys (prev :: ys)) = True)
  nameStep h i prev n LT e js = mapR (\r => (n :: r.fst ** rewrite e in r.snd)) (decodeNames h (S i) n js)
  nameStep h i _ _ EQ _ _ = refuse (AtIndex i :: h) SetRepeats
  nameStep h i _ _ GT _ _ = refuse (AtIndex i :: h) SetOutOfOrder

||| A set of names: an array of names, each after the one before it.
public export
decodeNameSet : Here -> Json -> Reading NameSet
decodeNameSet _ (JArray []) = Got noNames
decodeNameSet h (JArray (j :: js)) =
  bindR (decodeText AName (AtIndex 0 :: h) j) (\n => mapR (\r => MkNameSet (n :: r.fst) r.snd) (decodeNames h 1 n js))
decodeNameSet h _ = refuse h NotArray
public export
decodeLeaf : Leaf a -> Here -> Json -> Reading a
decodeLeaf LText h j = decodeText AnyText h j
decodeLeaf LName h j = decodeText AName h j
decodeLeaf LSafeInt h j = bindR (asInteger h j) (safeIntOf h)
decodeLeaf LPositive h j = bindR (asInteger h j) (positiveOf h)
decodeLeaf LSafeNat h j = bindR (asInteger h j) (natOf h)
decodeLeaf LBool h j = asBool h j
decodeLeaf (LWord w) h j = decodeText (AWord w) h j
decodeLeaf LIntegerText h j = decodeText AnIntegerText h j
decodeLeaf LDecimalText h j = decodeText ADecimalText h j
decodeLeaf LProjectPath h j = decodeText AProjectPath h j
decodeLeaf LDigest h j = decodeText ADigest h j
decodeLeaf LPatternFlags h j = decodeFlags h j
decodeLeaf LSeparator h j = decodeText ASeparator h j
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
decodeLeaf LPgText h j = decodeText APgText h j
decodeLeaf LWording h j = decodeText AWording h j
decodeLeaf LPatternSource h j = decodeText APatternSource h j
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
decodeLeaf LNameSet h j = decodeNameSet h j

------------------------------------------------------------------------------------------------------------------------
-- Nodes
------------------------------------------------------------------------------------------------------------------------

||| Whether an element comes next in a set: strictly after the element before it.
public export
setStep : SetPlace -> Here -> Json -> Reading ()
setStep AtFirst _ _ = Got ()
setStep (AfterNode p) h j = case compareCanonical p j of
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
valuesTail = FKind $ FMember (wire "tuples") (MkDescTsDoc []) (SList Set (SList Sequence (SKnot KValue))) FNil

||| Every tuple of a constant relation as a Vect as long as its heading, the first of another length refused.
public export
aligned : Here -> (k : Nat) -> Nat -> List (List ValueDesc) -> Reading (List (Vect k ValueDesc))
aligned _ _ _ [] = Got []
aligned h k i (t :: ts) = case exactVect k t of
  Found v => mapR (v ::) (aligned h k (S i) ts)
  Missing => refuse (AtIndex i :: AtKey "tuples" :: h) (TupleArity k (length t))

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
      bindR (decode s (AtIndex 0 :: h) j) (\x => mapR (MkNonEmpty x) (decodeSet s h 1 (AfterNode j) js))

    public export
    decodeSeq : Spec v a -> Here -> Nat -> List Json -> Reading (List a)
    decodeSeq _ _ _ [] = Got []
    decodeSeq s h i (j :: js) = bindR (decode s (AtIndex i :: h) j) (\x => mapR (x ::) (decodeSeq s h (S i) js))

    public export
    decodeSet : Spec v a -> Here -> Nat -> SetPlace -> List Json -> Reading (List a)
    decodeSet _ _ _ _ [] = Got []
    decodeSet s h i prev (j :: js) =
      bindR (setStep prev (AtIndex i :: h) j) (\_ =>
      bindR (decode s (AtIndex i :: h) j) (\x =>
      mapR (x ::) (decodeSet s h (S i) (AfterNode j) js)))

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
      if a.tag.text == t then mapR a.inject (decodeFields a.fields h t ms) else refuse (AtKey "kind" :: h) (UnknownKind t (map (.text) (armTags every)))
=======
      if a.tag.text == t then mapR a.inject (decodeFields a.fields h t ms) else refuse (AtKey "kind" :: h) (UnknownKind t (armTags every))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      if a.tag.text == t then mapR a.inject (decodeFields a.fields h t ms) else refuse (AtKey "kind" :: h) (UnknownKind t (armTags every))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    decodeArm every (ACons a rest) t h ms =
      if a.tag.text == t then mapR a.inject (decodeFields a.fields h t ms) else decodeArm every rest t h ms

    ||| Members in lockstep with the spec's names: a member before the next expected one is extra, the expected one
    ||| absent is missing; `tag` is the arm's, which the `kind` member must hold.
    public export
    decodeFields : Fields v hk ts -> Here -> String -> List (String, Json) -> Reading (All ts)
    decodeFields FNil _ _ [] = Got []
    decodeFields FNil h _ ((k, _) :: _) = refuse (AtKey k :: h) (ExtraMember k)
    decodeFields (FMember n _ s fs) h tag ((k, j) :: ms) =
      if n.text == k then bindR (decode s (AtKey k :: h) j) (\x => mapR (x ::) (decodeFields fs h tag ms))
      else if compareNames k n.text == LT then refuse (AtKey k :: h) (ExtraMember k)
      else refuse h (MissingMember n.text)
    decodeFields (FMember n _ _ _) h _ [] = refuse h (MissingMember n.text)
    decodeFields (FKind fs) h tag ((k, JString t) :: ms) =
      if k == "kind" then (if t == tag then decodeFields fs h tag ms else refuse (AtKey "kind" :: h) (UnknownKind t [tag]))
      else if compareNames k "kind" == LT then refuse (AtKey k :: h) (ExtraMember k) else refuse h (MissingMember "kind")
    decodeFields (FKind fs) h tag ((k, _) :: ms) =
      if k == "kind" then refuse (AtKey "kind" :: h) NotText
      else if compareNames k "kind" == LT then refuse (AtKey k :: h) (ExtraMember k) else refuse h (MissingMember "kind")
    decodeFields (FKind _) h _ [] = refuse h (MissingMember "kind")
    decodeFields FValues h _ [] = refuse h (MissingMember "heading")
    decodeFields FValues h tag ((k, j) :: ms) =
      if k == "heading" then
        bindR (decode {v = Inner} (SList1 Set (SKnot KAttribute)) (AtKey k :: h) j) (\hd =>
        valuesOf hd (checkBool (keysAscend (attributeKeys (neToList hd)))) h (decodeFields {v = Inner} valuesTail h tag ms))
      else if compareNames k "heading" == LT then refuse (AtKey k :: h) (ExtraMember k)
      else refuse h (MissingMember "heading")

    ||| A constant relation's tuples after its heading, read once its heading's names are known distinct and in their
    ||| one order.
    public export
    valuesOf : (hd : NonEmpty AttributeDesc) -> BoolCheck (keysAscend (attributeKeys (neToList hd))) -> Here
            -> Reading (All [List (List ValueDesc)]) -> Reading (All [ValuesBody])
    valuesOf hd (IsTrue ok) h tl = bindR tl (\[ts] => mapR (\vs => [MkValuesBody hd ok vs]) (aligned h (neLength hd) 0 ts))
    valuesOf _ (IsFalse _) h _ = refuse (AtKey "heading" :: h) NameRepeated
