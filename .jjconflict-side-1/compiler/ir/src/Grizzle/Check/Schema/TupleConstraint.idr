||| A tuple constraint over a derived relation. Owner N-CONSTR. (A tuple constraint over a base relation is a table
||| CHECK Check.Schema admits itself.)
|||
||| Contract with Check.Schema: `checkDerivedTuple` is called for every tuple constraint whose relation is derived,
||| `at` the rule's `relation` node (`rule` is the rule's own node); an Accepted DerivedTuple is stored in the checked
||| schema (Check.Schema.derivedTuples, by the constraint's path).
module Grizzle.Check.Schema.TupleConstraint

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict

%default total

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
