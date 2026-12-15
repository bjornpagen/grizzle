||| A constraint side's selection (the side's `where`): which rows of its relation the side names. Owner N-CONSTR.
|||
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A side without `where` names every row; one with `where` names the rows where every conjunct holds, each conjunct a
||| row-local predicate over the side's relation (Check.Schema.TupleConstraint's rowPredicate), so a row is in the side
||| or not by that row alone.
|||
||| What a selection changes downstream is carried by its type, never re-derived: a side carrying one (SelectedRows) is
||| never a native FOREIGN KEY side, since PostgreSQL's takes no WHERE, so Check.Schema routes its inclusion to SetWise;
||| a key over a selection holds only where its selection does, so it is no functional dependency of the whole relation
||| (Keys must state that condition; Logical.Build's keysByRelation takes only keys of every row).
|||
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
||| Contract with Check.Schema: `checkSelection` is called for every side whose `where` holds a conjunct, after its
||| relation resolved and before its terms are read; an Accepted Selection rides on the side (SelectedRows) into the
||| constraint that holds it, and a side carrying one is never a native FOREIGN KEY side (Check.Schema routes it to
||| SetWise). Declined: the constraint is refused with exactly these refusals and its terms are not read.
module Grizzle.Check.Schema.Side

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Data.List
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Data.List
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Data.List
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Data.List
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

%default total

||| An admitted selection: the conjuncts that pick the side's rows.
public export
record Selection where
  constructor MkSelection
  conjuncts : NonEmpty ExprDesc

||| A side's selection over its relation, `at` the side's `where` node.
export
checkSelection : (relation : QualName) -> RelationDesc -> (at : JsonPath) -> NonEmpty ExprDesc -> Verdict Selection
checkSelection _ _ at _ = declinedAt at (NotImplemented "a constraint side's selection")
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Check.Schema.TupleConstraint

%default total

||| An admitted selection: its `where` node (conjunct j at index j below it) and the conjuncts that pick the side's
||| rows, each row-local over the side's relation.
public export
record Selection where
  constructor MkSelection
  at : JsonPath
  conjuncts : NonEmpty RowPredicate

||| The attributes a selection reads, each once, in first-read order.
export
selectionReads : Selection -> List String
selectionReads s = nub (concatMap rowReads (neToList s.conjuncts))

numbered : Nat -> List a -> List (Nat, a)
numbered _ [] = []
numbered n (x :: xs) = (n, x) :: numbered (S n) xs

-- The attributes of a relation's row.
rowAttributes : RelationDesc -> List String
rowAttributes r = case r.definition of
  DefinitionBase _ _ attrs => map (\a => a.name.text) (neToList attrs)
  DefinitionDerived _ heading _ _ => map (\a => a.name.text) (neToList heading)
  DefinitionImported _ _ heading => map (\a => a.name.text) (neToList heading)

||| A side's selection over its relation, `at` the side's `where` node, as constraint `c` states it: every conjunct
||| row-local, or every refusal of those that are not.
export
checkSelection : DeclaredNames -> (c : QualName) -> (relation : QualName) -> RelationDesc -> (at : JsonPath)
              -> NonEmpty ExprDesc -> Verdict Selection
checkSelection named c rel r at (MkNonEmpty x xs) =
  let hd = rowAttributes r
      one : (Nat, ExprDesc) -> Verdict RowPredicate
      one (j, e) = case rowPredicate named c rel hd (at ++ [AtIndex j]) e of
        IsRowPredicate p => Accepted p
        NotRowLocal rs => Declined rs
  in case allAccepted (MkNonEmpty (one (0, x)) (map one (numbered 1 xs))) of
       Accepted ps => Accepted (MkSelection at ps)
       Declined rs => Declined rs

-- The attribute of the row a term reads, when it is one.
rowAttributeOf : ExprDesc -> Lookup String
rowAttributeOf (ExprField f) = Found f.text
rowAttributeOf (ExprRow f) = Found f.text
rowAttributeOf _ = Missing

mutual
  -- The text an equality conjunct pins the attribute to, either way round, or a conjunct of a conjunction does.
  pinnedBy : String -> ExprDesc -> Lookup String
  pinnedBy a (ExprCompare CompareEq l (ExprLiteral x)) = case (rowAttributeOf l, untypedHandle x) of
    (Found f, ValueText v) => if f == a then Found v else Missing
    _ => Missing
  pinnedBy a (ExprCompare CompareEq (ExprLiteral x) r) = case (rowAttributeOf r, untypedHandle x) of
    (Found f, ValueText v) => if f == a then Found v else Missing
    _ => Missing
  pinnedBy a (ExprAnd (MkNonEmpty x xs)) = case pinnedBy a x of
    Found v => Found v
    Missing => pinnedAny a xs
  pinnedBy _ _ = Missing

  pinnedAny : String -> List ExprDesc -> Lookup String
  pinnedAny _ [] = Missing
  pinnedAny a (x :: xs) = case pinnedBy a x of
    Found v => Found v
    Missing => pinnedAny a xs

||| The text value every row of the selection holds at attribute `a`: one a conjunct `a = 'v'` states (so a child
||| attribute pinned to one enumeration value lands in a parent subset holding it). Missing when no conjunct pins it.
export
pinnedText : Selection -> String -> Lookup String
pinnedText s a = firstFound (\p => pinnedBy a (rowTerm p)) (neToList s.conjuncts)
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
