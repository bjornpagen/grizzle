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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Schema.Env
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Schema.Env
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Schema.Env
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Schema.Env
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Check.Schema.Computed
import Grizzle.Logical.Computed
import Grizzle.Scalar.Registry

%default total

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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

||| The registry functions a relation's computed columns apply, every one at every depth (Logical.Computed's fnsOf over
||| each column's checked term): what the installation's helpers are read from (Scalar.Helpers' helpersOf).
export
computedFns : {s : CheckedSchema} -> (r : Decl s DeclRelation) -> List ScalarFn
computedFns r = concatMap fnsIn (neToList (columns r))
  where
    fnsIn : Column s r -> List ScalarFn
    fnsIn c = case columnRole c of
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      Computed rt => fnsOf rt.term
      _ => []
