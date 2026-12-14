||| Each tuple constraint's CHECK expression, by its declaration: the logical set's tuple checks (Logical.Tuple, each a
||| row-local predicate over its own relation's heading) spelled once under the installation's catalogue render, for
||| Ddl.Objects to print as its table's CHECK.
module Grizzle.Ddl.TupleCheck

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import public Grizzle.Sql.Ast
import Grizzle.Logical.Sql
import Grizzle.Logical.Tuple
import Grizzle.Check.Catalogue
import Grizzle.Logical.Build

%default total

||| A declared constraint's key in TupleChecks: its layer and name.
export
declKey : DeclPath -> String
declKey (MkDeclPath _ (MkQualName (MkSchemaName l) n)) = l ++ "." ++ n

||| Each tuple constraint's CHECK expression, by its declaration: built once from the logical set's relations, each a
||| row-local predicate over its own table's bare columns.
public export
TupleChecks : Type
TupleChecks = TotalMap String (SqlExpr 0 NotNull)

||| The tuple checks of the logical set's relations, spelled under the installation's catalogue render.
export
tupleChecks : CatalogRender -> List (RelationIR sch) -> Outcome TupleChecks
tupleChecks render rels =
  mapOutcome (mapFromList . concat)
    (gatherAll (\r => gatherAll (\c => mapOutcome (\e => (declKey (tupleCheckPath c), e)) (tupleCheckSql render (relationHeading r) c)) r.relChecks) rels)

