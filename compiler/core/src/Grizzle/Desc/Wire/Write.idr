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

||| A set's elements, ascending by their canonical texts, an element equal to an earlier one dropped: as they are when
||| they already are, sorted otherwise.
public export
setJson : List Json -> Json
setJson js = case ascendingFrom AtFirst js of
  True => JArray js
  False => JArray (map snd (sortSet compareCanonical (map (\j => (j, j)) js)))

||| Each element beside its position, from `i`.
indexed : Nat -> List a -> List (Nat, a)
indexed _ [] = []
indexed i (x :: xs) = (i, x) :: indexed (S i) xs

||| A constant relation's heading in canonical order (a set: ascending by each attribute's canonical text, the first of
||| equal attributes kept) and each built position's rank in it, Missing at a dropped duplicate. O(n log n).
headingRanks : Vect n Json -> (List Json, Vect n (Lookup Nat))
headingRanks hs =
  let kept = sortSet compareCanonical (map (\(i, j) => (j, (i, j))) (indexed 0 (vectList hs)))
      byBuilt = sortSet compareBuilt (map (\(r, k) => (fst (snd k), r)) (indexed 0 kept))
  in (map (\k => snd (snd k)) kept, rankOf 0 byBuilt hs)
  where
    compareBuilt : Nat -> Nat -> Ordering
    compareBuilt = compare
    rankOf : Nat -> List (Nat, Nat) -> Vect m Json -> Vect m (Lookup Nat)
    rankOf _ _ [] = []
    rankOf i [] (_ :: xs) = Missing :: rankOf (S i) [] xs
    rankOf i ps@((b, r) :: rest) (_ :: xs) = if b == i then Found r :: rankOf (S i) rest xs else Missing :: rankOf (S i) ps xs

||| A tuple's values in the heading's canonical order: each at its attribute's rank, a dropped duplicate's value dropped
||| with it. O(n log n).
alignedTuple : Vect n (Lookup Nat) -> Vect n Json -> Json
alignedTuple ranks vs = JArray (map snd (sortSet compare (keep (vectList (zip ranks vs)))))
  where
    keep : List (Lookup Nat, Json) -> List (Nat, Json)
    keep [] = []
    keep ((Found r, v) :: rest) = (r, v) :: keep rest
    keep ((Missing, _) :: rest) = keep rest

||| A constant relation's members from its heading's attributes and its tuples, each encoded as built and as long as
||| the heading: every tuple's values move with their attributes.
public export
valuesMembers : Vect n Json -> List (Vect n Json) -> Vect 2 Json
valuesMembers hs ts = case ascendingFrom AtFirst (vectList hs) of
  True => [JArray (vectList hs), setJson (map (\t => JArray (vectList t)) ts)]
  False => let (heading, ranks) = headingRanks hs in [JArray heading, setJson (map (alignedTuple ranks) ts)]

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
