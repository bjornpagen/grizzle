/**
 * `grizzle reindex` (adapter/migrate/reindex.ts reindexTargets), the step a bulk load runs once its last phase has
 * committed, before vacuum-analyze and traffic, rebuilds every index of the installation's tables, packing the B-trees
 * the load's concurrent writers left about half full, and keeps every index's oid, name, definition and constraint, so
 * the drift check passes after; and it refuses a role that may not maintain the installation's tables (42501).
 *
 * Why: concurrent writers over disjoint ascending key ranges insert into the middle of each B-tree, and a page that is
 * not the rightmost splits 50/50 (nbtsplitloc.c), so the load's indexes stand about half full, near twice a packed
 * index's bytes (qti-pie, 48.6M rows, 16 writers: ~52% leaf density); a rebuild sorts the rows and fills each leaf to the
 * B-tree's fillfactor, 90 (nbtsort.c), whatever order they were loaded in.
 *
 * Property, over reindex.fixtures.ts's Item (a primary key and a unique key, loaded as 16 writers interleave their
 * ascending ranges) and Slot (keyed by a range, so by an exclusion constraint, with a TOAST table): run by the migration
 * identity, every index of the installation is written to a new file under its own oid, name, definition and
 * constraint, Item's B-trees' leaves are packed (avg_leaf_density at least 85), and the drift check passes; run by a login
 * without MAINTAIN, it is refused at a table with 42501 and rebuilds nothing.
 *
 * Oracle: PostgreSQL 19's catalog (pg_index, pg_class, pg_constraint, pg_get_indexdef), pgstattuple's pgstatindex and
 * the server's SQLSTATE. Features: each runner.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { type Runner, reindexedAfterALoad, runners } from "#test/pg/migrate/reindex.fixtures.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** Each runner, drawn. */
const runnerGen: Gen<Runner> = (s) => s.draw(element(runners))

/** After a load, reindex packs the installation's B-trees, keeps every index as it was declared, and refuses a role
 * that may not maintain its tables. */
export const afterALoadReindexPacksTheInstallationsIndexesKeepsEachAsDeclaredAndRefusesARoleThatMayNotMaintainThem =
	property.exhaust(finite(runnerGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: runners satisfies ReadonlyArray<Reached<Runner>>,
		check:
			({ substrate }, c: Case<Runner>) =>
			(runner) =>
				Effect.gen(function* () {
					c.note(runner)
					yield* reindexedAfterALoad(runner)
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL 19's catalog of each index, pgstattuple's leaf density, and the server's SQLSTATE"
		},
		box: "Item (76,800 rows, a primary key and a unique key, 16 writers' ascending ranges interleaved), Slot (1,000 ranges, an exclusion constraint, a TOAST table); reindex as the migration identity or as a login of no grant",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/print.ts",
				original: "return out.line(`REINDEX TABLE ",
				replacement: "return out.line(`ANALYZE ",
				why: "No index is rebuilt: Item's unique key stays about half full, every index in its old file."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original: "return out.line(`REINDEX TABLE ",
				replacement: "return out.line(`REINDEX TABLE CONCURRENTLY ",
				why: "CONCURRENTLY builds each index anew under a new oid and skips the exclusion constraint's, left in its old file (indexcmds.c ReindexRelationConcurrently)."
			}
		]
	})
