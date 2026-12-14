||| A constraint side's selection (the side's `where`): which rows of its relation the side names. Owner N-CONSTR.
|||
||| A side without `where` names every row; one with `where` names the rows where every conjunct holds, each conjunct a
||| row-local predicate over the side's relation (Check.Schema.TupleConstraint's rowPredicate), so a row is in the side
||| or not by that row alone.
|||
||| What a selection changes downstream is carried by its type, never re-derived: a side carrying one (SelectedRows) is
||| never a native FOREIGN KEY side, since PostgreSQL's takes no WHERE, so Check.Schema routes its inclusion to SetWise;
||| a key over a selection holds only where its selection does, so it is no functional dependency of the whole relation
||| (Keys must state that condition; Logical.Build's keysByRelation takes only keys of every row).
|||
||| Contract with Check.Schema: `checkSelection` is called for every side whose `where` holds a conjunct, after its
||| relation resolved and before its terms are read; an Accepted Selection rides on the side (SelectedRows) into the
||| constraint that holds it, and a side carrying one is never a native FOREIGN KEY side (Check.Schema routes it to
||| SetWise). Declined: the constraint is refused with exactly these refusals and its terms are not read.
module Grizzle.Check.Schema.Side

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Desc.Located
import Grizzle.Check.Schema.Verdict
import Grizzle.Check.Schema.TupleConstraint

%default total

||| An admitted selection: the conjuncts that pick the side's rows, each row-local over the side's relation, and the side's
||| `where` as the description holds it, at its place (what a selection typed later reads each conjunct's place from).
public export
record Selection where
  constructor MkSelection
  conjuncts : NonEmpty RowPredicate
  first : ExprDesc
  rest : List ExprDesc
  at : At (first :: rest)

||| The attributes a selection reads, each once, in first-read order.
export
selectionReads : Selection -> List String
selectionReads s = nub (concatMap rowReads (neToList s.conjuncts))

-- The attributes of a relation's row.
rowAttributes : RelationDesc -> List String
rowAttributes r = case r.definition of
  DefinitionBase _ _ attrs => map (\a => a.name.text) (neToList attrs)
  DefinitionDerived _ heading _ _ => map (\a => a.name.text) (neToList heading)
  DefinitionImported _ _ heading => map (\a => a.name.text) (neToList heading)

-- A where's conjuncts, each with its place.
placesOf : (x : ExprDesc) -> (xs : List ExprDesc) -> Places (x :: xs) -> NonEmpty (e : ExprDesc ** At e)
placesOf x xs (PCons a rest) = MkNonEmpty (x ** a) (withPlaces xs rest)

||| A side's selection over its relation, its conjuncts each at its place, as constraint `c` states it: every conjunct
||| row-local, or every refusal of those that are not.
export
checkSelection : DeclaredNames -> (c : QualName) -> (relation : QualName) -> RelationDesc -> (x : ExprDesc) -> (xs : List ExprDesc)
              -> At (x :: xs) -> Verdict Selection
checkSelection named c rel r x xs wa =
  let hd = rowAttributes r
      MkNonEmpty (x0 ** xa) rest = placesOf x xs (places wa)
      one : (e : ExprDesc) -> At e -> Verdict RowPredicate
      one e a = case rowPredicate named c rel hd e a of
        IsRowPredicate p => Accepted p
        NotRowLocal rs => Declined rs
  in case allAccepted (MkNonEmpty (one x0 xa) (map (\(e ** a) => one e a) rest)) of
       Accepted ps => Accepted (MkSelection ps x xs wa)
       Declined rs => Declined rs

-- The attribute of the row a term reads, when it is one.
rowAttributeOf : ExprDesc -> Lookup String
rowAttributeOf (ExprField f) = Found f.text
rowAttributeOf (ExprRow f) = Found f.text
rowAttributeOf _ = Missing

mutual
  -- The text an equality conjunct pins the attribute to, either way round, or a conjunct of a conjunction does.
  pinnedBy : String -> ExprDesc -> Lookup String
  pinnedBy a (ExprCompare CompareEq l (ExprLiteral (ValueText v))) = case rowAttributeOf l of
    Found f => if f == a then Found v else Missing
    Missing => Missing
  pinnedBy a (ExprCompare CompareEq (ExprLiteral (ValueText v)) r) = case rowAttributeOf r of
    Found f => if f == a then Found v else Missing
    Missing => Missing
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
