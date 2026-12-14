||| The writer's pieces that need no recursion into a knot: leaves, sets in canonical order, a constant relation's
||| heading and aligned tuples, and the generic writer of the nodes outside every knot (Grizzle.Desc.Wire.Spec's
||| `Outer` stratum), which reaches a knot only through the knot writer it is given.
module Grizzle.Desc.Wire.Write

import Data.List
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Json
import Grizzle.Desc.Ast
import Grizzle.Desc.Wire.Knot
import Grizzle.Desc.Wire.Order
import Grizzle.Desc.Wire.Spec
import Grizzle.Encoding.Sha256

%default total

public export
encodeLeaf : Leaf a -> a -> Json
encodeLeaf LText s = JString s
encodeLeaf LName n = JString n.text
encodeLeaf LSafeInt i = JInt i.value
encodeLeaf LPositive p = JInt p.value
encodeLeaf LSafeNat n = JInt (natToInteger n.value)
encodeLeaf LBool b = JBool b
encodeLeaf (LWord w) x = JString (w.text x)
encodeLeaf LIntegerText t = JString t.text
encodeLeaf LDecimalText d = JString d.text
encodeLeaf LProjectPath p = JString p.text
encodeLeaf LDigest d = JString (digestHex d)
encodeLeaf LPatternFlags f = JArray (map JString (patternFlagTexts f))
encodeLeaf LSeparator s = JString s.text

||| A set's elements, ascending by their canonical texts, an element equal to an earlier one dropped: as they are when
||| they already are, sorted otherwise.
public export
setJson : List Json -> Json
setJson js = case ascendingFrom AtFirst js of
  True => JArray js
  False => JArray (map snd (sortSet compareCanonical (map (\j => (j, j)) js)))

||| Each element beside its position.
public export
positioned : Vect n a -> List (a, Fin n)
positioned [] = []
positioned (x :: xs) = (x, FZ) :: map (\p => (Builtin.fst p, FS (Builtin.snd p))) (positioned xs)

||| A constant relation's heading as written: as built when in its one order, else sorted (ascending by each attribute's
||| canonical text, the first of equal attributes kept).
public export
valuesHeading : Vect n Json -> Json
valuesHeading hs = case ascendingFrom AtFirst (vectList hs) of
  True => JArray (vectList hs)
  False => JArray (map Builtin.fst (sortSet compareCanonical (positioned hs)))

||| A constant relation's tuples as written: each as built when its heading is in its one order, else each tuple's values
||| taken at the kept attributes' positions, so every tuple is as long as the heading written. O(n^2) a tuple of n
||| values (each value read at its position).
public export
valuesTuples : Vect n Json -> List (Vect n Json) -> Json
valuesTuples hs ts = case ascendingFrom AtFirst (vectList hs) of
  True => setJson (map (\t => JArray (vectList t)) ts)
  False => setJson (map (\t => JArray (map (\i => index i t) (map Builtin.snd (sortSet compareCanonical (positioned hs))))) ts)

||| A constant relation's members from its heading's attributes and its tuples, each encoded as built and as long as
||| the heading.
public export
valuesMembers : Vect n Json -> List (Vect n Json) -> Vect 2 Json
valuesMembers hs ts = [valuesHeading hs, valuesTuples hs ts]

mutual
  ||| The writer of the nodes outside every knot, given the knots' writer: it recurses on the spec, a knot reached only
  ||| through `knots`.
  public export
  encodeOut : ((k : Knot) -> KnotTy k -> Json) -> Spec Outer a -> a -> Json
  encodeOut _ (SLeaf l) x = encodeLeaf l x
  encodeOut knots (SList Sequence s) xs = JArray (encodeOutList knots s xs)
  encodeOut knots (SList Set s) xs = setJson (encodeOutList knots s xs)
  encodeOut knots (SList1 Sequence s) (MkNonEmpty x xs) = JArray (encodeOut knots s x :: encodeOutList knots s xs)
  encodeOut knots (SList1 Set s) (MkNonEmpty x xs) = setJson (encodeOut knots s x :: encodeOutList knots s xs)
  encodeOut knots (SKnot k) x = knots k x
  encodeOut knots (SObj (MkObj sh from _ _ _)) x = encodeChoice knots sh (from x)

  public export
  encodeOutList : ((k : Knot) -> KnotTy k -> Json) -> Spec Outer a -> List a -> List Json
  encodeOutList _ _ [] = []
  encodeOutList knots s (x :: xs) = encodeOut knots s x :: encodeOutList knots s xs

  public export
  encodeChoice : ((k : Knot) -> KnotTy k -> Json) -> Shape Outer a tss -> Choice tss -> Json
  encodeChoice knots (Record fs _) (Here hs) = JObject (encodeFields knots fs "" hs)
  encodeChoice knots (Sum as) c = encodeArms knots as c

  public export
  encodeArms : ((k : Knot) -> KnotTy k -> Json) -> Arms Outer a tss -> Choice tss -> Json
  encodeArms knots (ALast (MkArm t fs _)) (Here hs) = JObject (encodeFields knots fs t.text hs)
  encodeArms knots (ACons (MkArm t fs _) _) (Here hs) = JObject (encodeFields knots fs t.text hs)
  encodeArms knots (ACons _ rest) (There c) = encodeArms knots rest c

  public export
  encodeFields : ((k : Knot) -> KnotTy k -> Json) -> Fields Outer h ts -> String -> All ts -> List (String, Json)
  encodeFields _ FNil _ [] = []
  encodeFields knots (FMember n s fs) tag (x :: xs) = (n.text, encodeOut knots s x) :: encodeFields knots fs tag xs
  encodeFields knots (FKind fs) tag xs = ("kind", JString tag) :: encodeFields knots fs tag xs
