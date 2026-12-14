||| An inclusion dependency PostgreSQL cannot check as a native FOREIGN KEY: a side over a mutable or derived
||| relation, or a side with a selection or overlap terms. Owner N-SETWISE.
|||
||| Contract with Check.Schema: `checkSetWise` is called for every inclusion dependency whose sides both resolved and
||| are not both plain sides of insert-only base relations, `rule` its rule's node; an Accepted SetWiseInclusion is
||| stored in the checked schema (Check.Schema.setWiseInclusions, by the constraint's path).
module Grizzle.Check.Schema.SetWise

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict
import Grizzle.Check.Schema.Resolved

%default total

||| An admitted set-wise inclusion dependency: its constraint and its two sides.
public export
record SetWiseInclusion where
  constructor MkSetWiseInclusion
  path : DeclPath
  from : ResolvedSide
  to : ResolvedSide

export
checkSetWise : (constraint : DeclPath) -> (refinements : List RefinementDesc) -> (rule : JsonPath) -> (from : ResolvedSide)
            -> (to : ResolvedSide) -> Verdict SetWiseInclusion
checkSetWise _ _ rule _ _ =
  declinedAt rule (NotImplemented "an inclusion dependency over a mutable or derived relation (a set-wise check)")
