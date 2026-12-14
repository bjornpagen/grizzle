||| Each computed attribute's generated term, by its relation and attribute: the logical set's computed columns
||| (Logical.Computed, each a row-local, total term over its relation's stored row) spelled once under the
||| installation's catalogue render, for Ddl.Objects to print as its column's `GENERATED ALWAYS AS (term) STORED`.
module Grizzle.Ddl.Computed

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import public Grizzle.Sql.Ast
import Grizzle.Logical.Sql
import Grizzle.Logical.Computed
import Grizzle.Logical.Build

%default total

||| A computed attribute's key in ComputedSqls: its relation's layer and name, and its own name.
export
computedKey : QualName -> String -> String
computedKey (MkQualName (MkSchemaName l) r) a = l ++ "." ++ r ++ "." ++ a

||| Each computed attribute's generated term, by `computedKey`.
public export
ComputedSqls : Type
ComputedSqls = TotalMap String (SqlExpr NotNull)

-- One base relation's computed columns' terms.
relationSqls : CatalogRender -> RelationIR -> Outcome (List (String, SqlExpr NotNull))
relationSqls render r = case r.relDefinition of
  Extensional _ NoComputed _ => Done []
  Extensional _ (WithComputed s cs) _ =>
    gatherAll (\c => mapOutcome (\e => (computedKey r.relName (computedAttribute c), e)) (computedColumnSql render s c)) (neToList cs)
  Intensional _ => Done []

||| The computed attributes' generated terms of the logical set's relations, spelled under the installation's
||| catalogue render.
export
computedSqls : CatalogRender -> List RelationIR -> Outcome ComputedSqls
computedSqls render rels = mapOutcome (mapFromList . concat) (gatherAll (relationSqls render) rels)
