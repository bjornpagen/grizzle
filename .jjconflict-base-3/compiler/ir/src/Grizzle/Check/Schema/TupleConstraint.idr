||| Tuple constraints and the row-local predicate. Owner N-CONSTR.
|||
||| A row-local predicate reads one row of one relation, literals and built-in functions of them, so PostgreSQL decides
||| it from that row alone. A tuple constraint's predicate over a base relation is one (its table CHECK, which
||| Check.Schema admits itself); so is each conjunct of a constraint side's selection (Check.Schema.Side), the rows of
||| its relation the side names. `rowLocalRefusals` decides it at the description: every term it reads is an attribute
||| of the row, a literal, or a built-in function of those (Logical.Build refuses a stable one once the terms are
||| typed); each other term is refused at its node, naming what it reads, and an attribute the row does not hold is
||| refused as unknown. `rowPredicate` mints a RowPredicate only from a term it admits.
|||
||| Contract with Check.Schema: `checkDerivedTuple` is called for every tuple constraint whose relation is derived,
||| `at` the rule's `relation` node (`rule` is the rule's own node); an Accepted DerivedTuple is stored in the checked
||| schema (Check.Schema.derivedTuples, by the constraint's path).
module Grizzle.Check.Schema.TupleConstraint

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict

%default total

-- An attribute the predicate reads: one its row holds.
rowAttribute : QualName -> List String -> JsonPath -> Name -> List Refusal
rowAttribute rel hd p a = if elem a.text hd then [] else [refuseAt (p ++ [AtKey "attribute"]) (UnknownAttribute rel a.text NoNearest)]

-- The relation a source reads, by name (`self` is the constraint's own relation).
sourceName : QualName -> SourceDesc -> String
sourceName _ (SourceRelation n) = n.text
sourceName _ (SourceQuery n _) = n.text
sourceName _ (SourceRelationParam n) = n.text
sourceName rel SourceSelf = rel.name
sourceName _ (SourceCall n _) = n.text

mutual
  ||| The refusals of a predicate that is not row-local over `rel`'s row of attributes `heading`, each at its node and
  ||| naming the constraint `c` it belongs to; none when it is row-local.
  export
  rowLocalRefusals : (c : QualName) -> (rel : QualName) -> (heading : List String) -> JsonPath -> ExprDesc
                  -> List Refusal
  rowLocalRefusals c rel hd p (ExprField a) = rowAttribute rel hd p a
  rowLocalRefusals c rel hd p (ExprRow a) = rowAttribute rel hd p a
  rowLocalRefusals c rel hd p (ExprLiteral _) = []
  rowLocalRefusals c rel hd p (ExprParam _) = [refuseAt p (TupleNotRowLocal c ReadsParameter)]
  rowLocalRefusals c rel hd p (ExprClaim _ _) = [refuseAt p (TupleNotRowLocal c ReadsClaim)]
  rowLocalRefusals c rel hd p ExprTransactionTime = [refuseAt p (TupleNotRowLocal c ReadsTransactionTime)]
  rowLocalRefusals c rel hd p (ExprAttribute _ _) = [refuseAt p (TupleNotRowLocal c ReadsRuleTerm)]
  rowLocalRefusals c rel hd p (ExprOuter _) = [refuseAt p (TupleNotRowLocal c ReadsRuleTerm)]
  rowLocalRefusals c rel hd p ExprValue = [refuseAt p (TupleNotRowLocal c ReadsForeignContext)]
  rowLocalRefusals c rel hd p (ExprInput _) = [refuseAt p (TupleNotRowLocal c ReadsForeignContext)]
  rowLocalRefusals c rel hd p (ExprOutput _) = [refuseAt p (TupleNotRowLocal c ReadsForeignContext)]
  rowLocalRefusals c rel hd p ExprElement = [refuseAt p (TupleNotRowLocal c ReadsForeignContext)]
  rowLocalRefusals c rel hd p (ExprElementAttribute _) = [refuseAt p (TupleNotRowLocal c ReadsForeignContext)]
  rowLocalRefusals c rel hd p (ExprCall f _) = [refuseAt p (TupleNotRowLocal c (CallsFunction f.text))]
  rowLocalRefusals c rel hd p (ExprSemijoin src _) = [refuseAt p (TupleNotRowLocal c (ReadsRelation (sourceName rel src)))]
  rowLocalRefusals c rel hd p (ExprAntijoin src _) = [refuseAt p (TupleNotRowLocal c (ReadsRelation (sourceName rel src)))]
  rowLocalRefusals c rel hd p (ExprCompute _ args) = rowLocalList c rel hd (p ++ [AtKey "args"]) 0 args
  rowLocalRefusals c rel hd p (ExprCompare _ l r) =
    rowLocalRefusals c rel hd (p ++ [AtKey "left"]) l ++ rowLocalRefusals c rel hd (p ++ [AtKey "right"]) r
  rowLocalRefusals c rel hd p (ExprAnd (MkNonEmpty x xs)) =
    rowLocalRefusals c rel hd (p ++ [AtKey "args", AtIndex 0]) x ++ rowLocalList c rel hd (p ++ [AtKey "args"]) 1 xs
  rowLocalRefusals c rel hd p (ExprOr (MkNonEmpty x xs)) =
    rowLocalRefusals c rel hd (p ++ [AtKey "args", AtIndex 0]) x ++ rowLocalList c rel hd (p ++ [AtKey "args"]) 1 xs
  rowLocalRefusals c rel hd p (ExprNot x) = rowLocalRefusals c rel hd (p ++ [AtKey "arg"]) x
  rowLocalRefusals c rel hd p (ExprCond x a b) =
    rowLocalRefusals c rel hd (p ++ [AtKey "pred"]) x ++ rowLocalRefusals c rel hd (p ++ [AtKey "whenTrue"]) a
      ++ rowLocalRefusals c rel hd (p ++ [AtKey "whenFalse"]) b
  rowLocalRefusals c rel hd p (ExprBetween x lo hi) =
    rowLocalRefusals c rel hd (p ++ [AtKey "arg"]) x ++ rowLocalRefusals c rel hd (p ++ [AtKey "low"]) lo
      ++ rowLocalRefusals c rel hd (p ++ [AtKey "high"]) hi
  rowLocalRefusals c rel hd p (ExprIn x _) = rowLocalRefusals c rel hd (p ++ [AtKey "arg"]) x
  rowLocalRefusals c rel hd p (ExprCast _ x) = rowLocalRefusals c rel hd (p ++ [AtKey "arg"]) x
  rowLocalRefusals c rel hd p (ExprConstantAt _ _ (MkNonEmpty x xs)) =
    rowLocalRefusals c rel hd (p ++ [AtKey "key", AtIndex 0]) x ++ rowLocalList c rel hd (p ++ [AtKey "key"]) 1 xs
  rowLocalRefusals c rel hd p (ExprConstantHas _ (MkNonEmpty x xs)) =
    rowLocalRefusals c rel hd (p ++ [AtKey "key", AtIndex 0]) x ++ rowLocalList c rel hd (p ++ [AtKey "key"]) 1 xs
  rowLocalRefusals c rel hd p (ExprSumTag x) = rowLocalRefusals c rel hd (p ++ [AtKey "arg"]) x
  rowLocalRefusals c rel hd p (ExprSumAttribute x _ _) = rowLocalRefusals c rel hd (p ++ [AtKey "arg"]) x
  rowLocalRefusals c rel hd p (ExprSumMake _ _ args) = rowLocalArgs c rel hd (p ++ [AtKey "attributes"]) 0 args
  rowLocalRefusals c rel hd p (ExprCases x (MkNonEmpty a as)) =
    rowLocalRefusals c rel hd (p ++ [AtKey "subject"]) x ++ rowLocalArm c rel hd (p ++ [AtKey "arms"]) 0 a
      ++ rowLocalArms c rel hd (p ++ [AtKey "arms"]) 1 as

  rowLocalList : QualName -> QualName -> List String -> JsonPath -> Nat -> List ExprDesc -> List Refusal
  rowLocalList _ _ _ _ _ [] = []
  rowLocalList c rel hd p i (x :: xs) = rowLocalRefusals c rel hd (p ++ [AtIndex i]) x ++ rowLocalList c rel hd p (S i) xs

  rowLocalArgs : QualName -> QualName -> List String -> JsonPath -> Nat -> List ArgumentDesc -> List Refusal
  rowLocalArgs _ _ _ _ _ [] = []
  rowLocalArgs c rel hd p i (MkArgument _ v :: xs) =
    rowLocalRefusals c rel hd (p ++ [AtIndex i, AtKey "value"]) v ++ rowLocalArgs c rel hd p (S i) xs

  rowLocalArms : QualName -> QualName -> List String -> JsonPath -> Nat -> List CaseArmDesc -> List Refusal
  rowLocalArms _ _ _ _ _ [] = []
  rowLocalArms c rel hd p i (x :: xs) = rowLocalArm c rel hd p i x ++ rowLocalArms c rel hd p (S i) xs

  rowLocalArm : QualName -> QualName -> List String -> JsonPath -> Nat -> CaseArmDesc -> List Refusal
  rowLocalArm c rel hd p i (MkCaseArm _ v) = rowLocalRefusals c rel hd (p ++ [AtIndex i, AtKey "value"]) v

mutual
  -- Every attribute of the row a term reads, in read order, repeats kept.
  readsOf : ExprDesc -> List String
  readsOf (ExprField a) = [a.text]
  readsOf (ExprRow a) = [a.text]
  readsOf (ExprCompute _ args) = readsList args
  readsOf (ExprCompare _ l r) = readsOf l ++ readsOf r
  readsOf (ExprAnd (MkNonEmpty x xs)) = readsOf x ++ readsList xs
  readsOf (ExprOr (MkNonEmpty x xs)) = readsOf x ++ readsList xs
  readsOf (ExprNot x) = readsOf x
  readsOf (ExprCond x a b) = readsOf x ++ readsOf a ++ readsOf b
  readsOf (ExprBetween x lo hi) = readsOf x ++ readsOf lo ++ readsOf hi
  readsOf (ExprIn x _) = readsOf x
  readsOf (ExprCast _ x) = readsOf x
  readsOf (ExprConstantAt _ _ (MkNonEmpty x xs)) = readsOf x ++ readsList xs
  readsOf (ExprConstantHas _ (MkNonEmpty x xs)) = readsOf x ++ readsList xs
  readsOf (ExprSumTag x) = readsOf x
  readsOf (ExprSumAttribute x _ _) = readsOf x
  readsOf (ExprSumMake _ _ args) = readsArgs args
  readsOf (ExprCases x (MkNonEmpty a as)) = readsOf x ++ readsArm a ++ readsArms as
  readsOf (ExprLiteral _) = []
  -- the terms below are no row's attribute (rowLocalRefusals refuses each but ExprCall's arguments)
  readsOf (ExprAttribute _ _) = []
  readsOf (ExprOuter _) = []
  readsOf (ExprParam _) = []
  readsOf (ExprClaim _ _) = []
  readsOf ExprValue = []
  readsOf (ExprInput _) = []
  readsOf (ExprOutput _) = []
  readsOf ExprElement = []
  readsOf (ExprElementAttribute _) = []
  readsOf ExprTransactionTime = []
  readsOf (ExprSemijoin _ _) = []
  readsOf (ExprAntijoin _ _) = []
  readsOf (ExprCall _ _) = []

  readsList : List ExprDesc -> List String
  readsList [] = []
  readsList (x :: xs) = readsOf x ++ readsList xs

  readsArgs : List ArgumentDesc -> List String
  readsArgs [] = []
  readsArgs (MkArgument _ v :: xs) = readsOf v ++ readsArgs xs

  readsArm : CaseArmDesc -> List String
  readsArm (MkCaseArm _ v) = readsOf v

  readsArms : List CaseArmDesc -> List String
  readsArms [] = []
  readsArms (x :: xs) = readsArm x ++ readsArms xs

||| A row-local predicate over one relation's row: its term, and the attributes of the row it reads, each once, in
||| first-read order. Built only by `rowPredicate`, so its term is row-local (rowLocalRefusals admitted it).
export
record RowPredicate where
  constructor MkRowPredicate
  term : ExprDesc
  reads : List String

||| The predicate's term, as the description states it.
export
rowTerm : RowPredicate -> ExprDesc
rowTerm = (.term)

||| The attributes of its row the predicate reads.
export
rowReads : RowPredicate -> List String
rowReads = (.reads)

public export
data RowPredicateCheck = IsRowPredicate RowPredicate | NotRowLocal (NonEmpty Refusal)

||| The term as a row-local predicate of constraint `c` over `rel`'s row of attributes `heading`, or its refusals.
export
rowPredicate : (c : QualName) -> (rel : QualName) -> (heading : List String) -> JsonPath -> ExprDesc -> RowPredicateCheck
rowPredicate c rel hd p e = case rowLocalRefusals c rel hd p e of
  [] => IsRowPredicate (MkRowPredicate e (nub (readsOf e)))
  (r :: rs) => NotRowLocal (MkNonEmpty r rs)

||| An admitted tuple constraint over a derived relation: the relation and the predicate each of its tuples holds.
public export
record DerivedTuple where
  constructor MkDerivedTuple
  relation : QualName
  predicate : ExprDesc

export
checkDerivedTuple : (constraint : DeclPath) -> (relation : QualName) -> RelationDesc -> (rule : JsonPath)
                 -> (at : JsonPath) -> ExprDesc -> Verdict DerivedTuple
checkDerivedTuple _ _ _ _ at _ = declinedAt at (NotImplemented "a tuple constraint over a derived relation")
