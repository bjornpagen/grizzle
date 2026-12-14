||| A derived relation's definition. Owner N-CONSTR.
|||
||| Contract with Check.Schema: `checkDerived` is called for every relation whose definition is derived, `at` its
||| `definition` node; an Accepted DerivedRelation is stored in the checked schema (Check.Schema.derivedRelations, by
||| the relation's qualified name). The relation's heading and key stay its description's (headingOf, resolvedKeys).
module Grizzle.Check.Schema.Derived

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict

%default total

||| An admitted derived relation: its heading and the body that computes it.
public export
record DerivedRelation where
  constructor MkDerivedRelation
  heading : NonEmpty AttributeDesc
  body : RelationExprDesc

export
checkDerived : (relation : QualName) -> RelationDesc -> (at : JsonPath) -> NonEmpty AttributeDesc -> RelationExprDesc
            -> Verdict DerivedRelation
checkDerived _ _ at _ _ = declinedAt at (NotImplemented "a derived relation")
