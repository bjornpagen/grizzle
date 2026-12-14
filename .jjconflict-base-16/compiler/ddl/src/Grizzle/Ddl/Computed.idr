||| Each computed column's generated term, from its role in the checked catalogue (Computed: a RowTerm over its
||| relation's stored heading, row-local and total, proved once by the check), spelled once under the installation's
||| catalogue render for Ddl.Objects to print as its column's `GENERATED ALWAYS AS (term) STORED`.
module Grizzle.Ddl.Computed

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import public Grizzle.Sql.Ast
import Grizzle.Logical.Sql
import Grizzle.Logical.Tuple
import Grizzle.Check.Catalogue
import Grizzle.Check.Schema.Computed

%default total

||| A computed attribute's key in ComputedSqls: its relation's layer and name, and its own name.
export
computedKey : QualName -> String -> String
computedKey (MkQualName (MkSchemaName l) r) a = l ++ "." ++ r ++ "." ++ a

||| Each computed attribute's generated term, by `computedKey`. STUB (staged, recorded): the name-keyed join exists
||| only while Ddl.Objects walks the description's attributes; once Objects reads the catalogue's columns, each
||| column's term is `computedColumnSql` of its own slot and this map is deleted.
public export
ComputedSqls : Type
ComputedSqls = TotalMap String (SqlExpr NotNull)

-- The generated term of a column whose role is Computed.
roleSql : {s : CheckedSchema} -> {r : Decl s DeclRelation} -> CatalogRender -> ColumnRole s r t -> Lookup (Outcome (SqlExpr NotNull))
roleSql render (Computed rt) = Found (rowTermSql render (storedHeading s r) rt.term rt.local)
roleSql _ _ = Missing

||| A column's generated term, when its role is Computed: the check's own typed term, spelled over its relation's
||| stored columns.
export
computedColumnSql : {s : CheckedSchema} -> {r : Decl s DeclRelation} -> CatalogRender -> (c : Column s r)
                 -> Lookup (Outcome (SqlExpr NotNull))
computedColumnSql render c = roleSql render (columnRole c)

||| Every computed column's generated term in the catalogue, by `computedKey`.
export
computedSqls : CatalogRender -> CheckedSchema -> Outcome ComputedSqls
computedSqls render s = mapOutcome (mapFromList . concat) (gatherAll relation (declarations s DeclRelation))
  where
    relation : Decl s DeclRelation -> Outcome (List (String, SqlExpr NotNull))
    relation r = gatherAll id (concatMap one (neToList (columns r)))
      where
        one : Column s r -> List (Outcome (String, SqlExpr NotNull))
        one c = case computedColumnSql render c of
          Found o => [mapOutcome (\e => (computedKey (declName r) (columnName c), e)) o]
          Missing => []
