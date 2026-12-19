||| One decision for the physical migration. All three proofs refer to the exact same transaction boundaries.
module Grizzle.Migrate.Verified

import Grizzle.Base.Prelude
import Grizzle.PgAxiom
import Grizzle.Types
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
import Grizzle.Migrate.Graph
import Grizzle.Migrate.Gate
import Grizzle.Migrate.ViewIdentity
import Grizzle.Migrate.RoleCatalog

%default total

-- Derive the lock assumptions from the very catalogs checked for roles and views.
foreignKeys : List StoredObject -> List StoredObject
foreignKeys = filter (\o => case o.kind of { KForeignKey => True; _ => False })

domainKeys : List StoredObject -> List ObjKey
domainKeys = concatMap (\o => case o.kind of { KDomain => [o.key]; _ => [] })

export
data Verified : List StoredObject -> List StoredObject -> Renames -> List (Transaction ev) -> Type where
  Checked : (0 locks : PlanSafe (foreignKeys old) (domainKeys old ++ domainKeys new) (domainHoldersOf old new) txs) ->
            (0 views : ViewSafe old new rs txs) ->
            (0 roles : RolesSafe old new txs) -> Verified old new rs txs

public export
data MigrationDecision : List StoredObject -> List StoredObject -> Renames -> List (Transaction ev) -> Type where
  MigrationPasses : (0 ok : Verified old new rs txs) -> MigrationDecision old new rs txs
  LocksRejected : NonEmpty Unsafety -> MigrationDecision old new rs txs
  ViewsRejected : ViewFailure -> MigrationDecision old new rs txs
  RolesRejected : RoleFault -> MigrationDecision old new rs txs

export
decideMigration : (0 table : Holds AxDdlLockTable) -> (previous, target : List StoredObject) ->
                  (bindings : Renames) -> (txs : List (Transaction ev)) ->
                  MigrationDecision previous target bindings txs
decideMigration table old new rs txs =
  case decidePlan table (foreignKeys old) (domainKeys old ++ domainKeys new) (domainHoldersOf old new) txs of
    PlanFails fs => LocksRejected fs
    PlanPasses locks => case decideViews old new rs txs of
      ViewsFail err => ViewsRejected err
      ViewsPass _ views => case decideRoles old new txs of
        RolesFail err => RolesRejected err
        RolesPass roles => MigrationPasses (Checked locks views roles)
