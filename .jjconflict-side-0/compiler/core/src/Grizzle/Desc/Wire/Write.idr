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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
import Grizzle.Encoding.Text
import Grizzle.Base.Bytes
import Grizzle.Base.Ascii
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
encodeLeaf LDocument d = JString (pack (asciiChars (base64 d.bytes)))
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
encodeLeaf LPatternFlags f = JArray (map JString (patternFlagTexts f))
encodeLeaf LSeparator s = JString s.text
encodeLeaf LNameSet s = JArray (map (\n => JString n.text) s.names)

||| A set's elements, ascending by their canonical texts, an element equal to an earlier one dropped: as they are when
||| they already are, sorted otherwise.
public export
setJson : List Json -> Json
setJson js = case ascendingFrom AtFirst js of
  True => JArray js
  False => JArray (map snd (sortSet compareCanonical (map (\j => (j, j)) js)))

||| A constant relation's members: its heading's attributes as built (in their one order, which the heading holds by
||| construction: Grizzle.Desc.Ast.RelValues), and its tuples, a set, each as built. O(n) for the heading, its set's
||| order checked (and made only when not already held) for the tuples.
public export
valuesMembers : List Json -> List (Vect n Json) -> Vect 2 Json
valuesMembers hs ts = [JArray hs, setJson (map (\t => JArray (vectList t)) ts)]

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
  encodeOut knots (SObj (MkObj _ sh from _ _ _)) x = encodeChoice knots sh (from x)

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
  encodeArms knots (ALast (MkArm t fs _ _)) (Here hs) = JObject (encodeFields knots fs t.text hs)
  encodeArms knots (ACons (MkArm t fs _ _) _) (Here hs) = JObject (encodeFields knots fs t.text hs)
  encodeArms knots (ACons _ rest) (There c) = encodeArms knots rest c

  public export
  encodeFields : ((k : Knot) -> KnotTy k -> Json) -> Fields Outer h ts -> String -> All ts -> List (String, Json)
  encodeFields _ FNil _ [] = []
  encodeFields knots (FMember n _ s fs) tag (x :: xs) = (n.text, encodeOut knots s x) :: encodeFields knots fs tag xs
  encodeFields knots (FKind fs) tag xs = ("kind", JString tag) :: encodeFields knots fs tag xs
