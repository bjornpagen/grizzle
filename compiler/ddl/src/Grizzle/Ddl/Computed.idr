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
import Grizzle.Logical.Computed
import Grizzle.Scalar.Registry

%default total

-- The generated term of a column whose role is Computed.
roleSql : {s : CheckedSchema} -> {r : Decl s DeclRelation} -> CatalogRender -> ColumnRole s r t -> Lookup (Outcome (SqlExpr 0 NotNull))
roleSql render (Computed rt) = Found (rowTermSql render (storedHeading s r) rt.term rt.local)
roleSql _ _ = Missing

||| A column's generated term, when its role is Computed: the check's own typed term, spelled over its relation's
||| stored columns.
export
computedColumnSql : {s : CheckedSchema} -> {r : Decl s DeclRelation} -> CatalogRender -> (c : Column s r)
                 -> Lookup (Outcome (SqlExpr 0 NotNull))
computedColumnSql render c = roleSql render (columnRole c)

||| The registry functions a relation's computed columns apply, every one at every depth (Logical.Computed's fnsOf over
||| each column's checked term): what the installation's helpers are read from (Scalar.Helpers' helpersOf).
export
computedFns : {s : CheckedSchema} -> (r : Decl s DeclRelation) -> List ScalarFn
computedFns r = concatMap fnsIn (neToList (columns r))
  where
    fnsIn : Column s r -> List ScalarFn
    fnsIn c = case columnRole c of
      Computed rt => fnsOf rt.term
      _ => []
