||| A constraint side's temporal (overlap) terms. Owner N-TEMPORAL.
|||
||| Contract with Check.Schema: `checkTemporalTerms` is called for every side (its selection admitted, or none) whose
||| terms hold an overlap term, `at` the side's `terms` node; an Accepted TemporalSide's `sideColumns` are the side's
||| columns, in the side's order, and the side carries it (WithOverlap) into its constraint, which is never a native
||| FOREIGN KEY side (Check.Schema routes it to SetWise; a declared key receives it in Keys.declaredKey).
module Grizzle.Check.Schema.Temporal

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict

%default total

||| An admitted temporal side: its columns in the side's order, and the indices (in that order) of its overlap terms.
public export
record TemporalSide where
  constructor MkTemporalSide
  columns : NonEmpty SideColumn
  overlaps : NonEmpty Nat

||| The side's columns, as Check.Schema reads them.
export
sideColumns : TemporalSide -> NonEmpty SideColumn
sideColumns = (.columns)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export
checkTemporalTerms : (relation : QualName) -> RelationDesc -> (at : JsonPath) -> NonEmpty TermDesc -> Verdict TemporalSide
checkTemporalTerms _ _ at _ = declinedAt at (NotImplemented "a temporal (overlap) term")
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The relation's attributes, each with its position in the heading's order and its type.
positioned : RelationDesc -> List (String, (Bits32, TypeDesc))
positioned r = go 0 (heading r)
  where
    go : Bits32 -> List (String, TypeDesc) -> List (String, (Bits32, TypeDesc))
    go _ [] = []
    go j ((n, t) :: rest) = (n, (j, t)) :: go (j + 1) rest

    heading : RelationDesc -> List (String, TypeDesc)
    heading x = case x.definition of
      DefinitionBase _ _ attrs => map (\a => (a.name.text, a.type)) (neToList attrs)
      DefinitionDerived _ hd _ _ => map (\a => (a.name.text, a.type)) (neToList hd)
      DefinitionImported _ _ hd => map (\a => (a.name.text, a.type)) (neToList hd)

-- One term of a temporal side: an attribute, or an overlap term over a range attribute (each at its own node), its
-- column and whether it reads for overlap.
termAt : QualName -> List (String, (Bits32, TypeDesc)) -> JsonPath -> (Nat, TermDesc) -> Verdict (SideColumn, Bool)
termAt rel cols at (j, t) = case t of
  TermAttribute a => column a.text (\_ => False)
  TermOverlap a => case lookupAssoc a.text cols of
    Found (_, TypeRange _) => column a.text (\_ => True)
    Found _ => declinedAt (at ++ [AtIndex j]) (OverlapNotRange rel a.text)
    Missing => column a.text (\_ => True)
  TermPred _ => declinedAt (at ++ [AtIndex j]) (NotImplemented PredecessorBesideOverlap)
  where
    column : String -> (() -> Bool) -> Verdict (SideColumn, Bool)
    column a overlap = case lookupAssoc a cols of
      Found (k, ty) => Accepted (MkSideColumn a k ty, overlap ())
      Missing => declinedAt (at ++ [AtIndex j]) (UnknownAttribute rel a NoNearest)

||| A side holding an overlap term: each term's column in the side's order, and the indices of its overlap terms (each
||| over a range attribute; any other term an attribute). Refused at each term that names no attribute, reads for
||| overlap an attribute that is no range, or is a predecessor.
export
checkTemporalTerms : (relation : QualName) -> RelationDesc -> (at : JsonPath) -> NonEmpty TermDesc -> Verdict TemporalSide
checkTemporalTerms rel r at ts =
  case allAccepted (numbered ts) of
    Declined rs => Declined rs
    Accepted cs => case overlapsOf 0 (neToList cs) of
      (o :: os) => Accepted (MkTemporalSide (neMap fst cs) (MkNonEmpty o os))
      [] => declinedAt at (NotImplemented TemporalSideWithoutOverlap)
  where
    numbered : NonEmpty TermDesc -> NonEmpty (Verdict (SideColumn, Bool))
    numbered (MkNonEmpty t rest) = MkNonEmpty (termAt rel (positioned r) at (0, t)) (go 1 rest)
      where
        go : Nat -> List TermDesc -> List (Verdict (SideColumn, Bool))
        go _ [] = []
        go j (x :: xs) = termAt rel (positioned r) at (j, x) :: go (S j) xs

    overlapsOf : Nat -> List (SideColumn, Bool) -> List Nat
    overlapsOf _ [] = []
    overlapsOf i ((_, o) :: rest) = (if o then [i] else []) ++ overlapsOf (S i) rest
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
