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
import Grizzle.Schema.Env
import Grizzle.Check.Schema.Computed
import Grizzle.Logical.Computed
import Grizzle.Scalar.Registry

%default total

||| A computed column's generated term: the check's own typed term (its role's, Computed), spelled over its relation's
||| stored columns.
export
computedColumnSql : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> {0 t : ScalarTy (rosterOf (envOf s))} -> CatalogRender (rosterOf (envOf s)) -> ComputedTerm s r t
                 -> Outcome (SqlExpr 0 NotNull)
computedColumnSql s r render rt = rowTermSql render (storedHeading (envOf s) r) rt.term rt.local

||| The registry functions a relation's stored row applies, every one at every depth (Logical.Computed's fnsOf): each
||| computed column's checked term and each tuple CHECK's predicate, every term its table's DDL runs on a write: what the
||| installation's helpers are read from (Scalar.Helpers' helpersOf), so a CHECK calling a helper installs it.
export
computedFns : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> List (ScalarFn (rosterOf (envOf s)))
computedFns s r = concatMap fnsIn (neToList (columns s r)) ++ concatMap (\(_, c) => fnsOf (tupleCheckPred c)) (tupleConstraints s r)
  where
    fnsIn : Column s r -> List (ScalarFn (rosterOf (envOf s)))
    fnsIn c = case columnRole s c of
      Computed rt => fnsOf rt.term
      _ => []
