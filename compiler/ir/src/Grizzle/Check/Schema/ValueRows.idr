||| A body's value tuples as lists (a value per heading attribute), read where Data.Vect's names would be ambiguous.
module Grizzle.Check.Schema.ValueRows

import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Desc.Ast

%default total

||| A body's value tuples as lists, a value per heading attribute; none for any other body.
export
valueRows : RelationExprDesc -> List (List ValueDesc)
valueRows (RelValues _ _ ts) = map toList ts
valueRows _ = []
