||| A declared key beside a relation's primary key. Owner N-KEYS. (KeySize sizes every key, and decides a key column
||| over a float, KeySize.floatKeyColumn, whose Accepted FloatKeyColumn the checked schema stores: floatKeyColumns.)
|||
||| Contract with Check.Schema:
||| - `declaredKey` is called for every key constraint whose side resolved, `rule` its rule's node (its key sized by
|||   KeySize.keyCheck); an Accepted
|||   DeclaredKey is stored in the checked schema (Check.Schema.declaredKeys) and given to Inclusion.inclusionTarget
|||   for every inclusion dependency of the description.
module Grizzle.Check.Schema.Keys

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict
import Grizzle.Check.Schema.Resolved
import Grizzle.Check.Schema.KeySize

%default total

||| An admitted declared key: its constraint and its side.
public export
record DeclaredKey where
  constructor MkDeclaredKey
  path : DeclPath
  side : ResolvedSide

export
declaredKey : (constraint : DeclPath) -> (refinements : List RefinementDesc) -> (rule : JsonPath) -> ResolvedSide
           -> Verdict DeclaredKey
declaredKey _ _ rule _ = declinedAt rule (NotImplemented "a declared key beside the primary key")
