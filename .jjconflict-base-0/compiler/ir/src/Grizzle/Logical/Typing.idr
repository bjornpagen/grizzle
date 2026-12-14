||| STUB (scaffold, not landed): N-CONSTR's frozen signature of Grizzle.Logical.Typing (Typing.sig.idr), bodies held as
||| holes so the cut type-checks against it. N-CONSTR's module replaces this file.
module Grizzle.Logical.Typing

import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Logical.Expr
import Grizzle.Logical.Tuple

%default total

public export
record TypeResolver where
  constructor MkTypeResolver
  scalarOf : TypeDesc -> Outcome ScalarTy
  refinementIdentity : QualName -> Bool
  sumNamed : String -> Lookup (QualName, List (String, List AttributeDesc))
  functionOf : String -> Lookup FnDesc
  claimField : (claims : String) -> (field : String) -> Lookup ScalarTy

||| The heading of one attribute, `value`, at a refinement's base.
export
valueHeading : QualName -> ScalarTy -> Heading
valueHeading = ?valueHeadingStub

export
typeValuePredicate : TypeResolver -> (refinement : QualName) -> (base : ScalarTy) -> (at : JsonPath) -> ExprDesc
                  -> Outcome (TupleCheck (valueHeading refinement base))
typeValuePredicate = ?typeValuePredicateStub
