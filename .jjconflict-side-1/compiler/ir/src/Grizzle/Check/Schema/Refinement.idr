||| A refinement type's predicate (its `check`). Owner N-TEMPORAL.
|||
||| Contract with Check.Schema: `checkRefinementPredicate` is called for every refinement type that states a
||| predicate, `at` its `check` node; an Accepted RefinementPredicate is stored in the checked schema
||| (Check.Schema.refinementPredicates, by the refinement's qualified name).
module Grizzle.Check.Schema.Refinement

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict

%default total

||| An admitted refinement predicate over the checked value of the base type.
public export
record RefinementPredicate where
  constructor MkRefinementPredicate
  base : TypeDesc
  predicate : ExprDesc

export
checkRefinementPredicate : (refinement : QualName) -> RefinementDesc -> (at : JsonPath) -> ExprDesc
                        -> Verdict RefinementPredicate
checkRefinementPredicate _ _ at _ = declinedAt at (NotImplemented "a refinement type's predicate")
