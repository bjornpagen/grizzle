module MigrateDemandTest

-- Migrate.Demand's TOAST rule, held at compile time as heapam_relation_needs_toast_table decides it on PostgreSQL 19:
-- fixed-length columns alone never have a TOAST table, and one varlena of no bound always does. The proofs reduce
-- `needsToast`, so a rule that drifts fails to build.
-- The counts themselves are held against stock PostgreSQL 19.0 by test/pg/cli/migration-locks.test.ts.

import Data.List
import Grizzle.Migrate.Demand

%default total

||| A table of bool and int8 columns has no TOAST table (cache_probe's shape).
export
0 fixedOnly : needsToast [Fixed 1 1, Fixed 8 8] = False
fixedOnly = Refl

||| One text column gives a table its TOAST table.
export
0 oneUnbounded : needsToast [Fixed 8 8, Unbounded] = True
oneUnbounded = Refl
