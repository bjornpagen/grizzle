/**
 * `grizzle vacuum-analyze` (adapter/migrate/statistics.ts vacuumAnalyzeTargets), the phase-end refresh a load runs once
 * its rows have committed, leaves every loaded table vacuumed and analyzed and an immutable relation's rows frozen, and
 * refuses a role that may not vacuum the installation's tables (42501).
 *
 * Why it freezes: PostgreSQL 19 sets a full page of inserted rows all-visible on the first read-only access after its
 * rows commit, without freezing them (heapam.c heap_insert sets the page's prune hint; pruneheap.c heap_page_prune_opt,
 * HEAP_PAGE_PRUNE_SET_VM with no FREEZE), and a plain VACUUM then skips the page (vacuumlazy.c, non-aggressive), so
 * each such page waits for an anti-wraparound vacuum to read and dirty it again, an 8 KiB full-page image each, at the
 * write rate's cadence (200M transaction ids). An immutable relation's rows never change once committed, so freezing
 * them once, as the load ends, is the one freeze they need, and every anti-wraparound vacuum after reads its visibility
 * map alone (research/agent-raw/f-xid, E1 and the Neon rounds r1 s5c, r2 freeze).
 *
 * Property, over vacuum-analyze.fixtures.ts's Answer (immutable), Note (mutable) and Unused (no row), loaded a sitting's
 * rows in a transaction of their own and read whole once: run by the migration identity, every page of Answer ends
 * all-visible and all-frozen, every page of Note all-visible with the pages the read set all-visible unfrozen, each
 * loaded table counted its rows and its columns analyzed, and Unused of unknown size; run by a login without MAINTAIN,
 * it is refused at a table with 42501 and freezes nothing.
 *
 * Oracle: PostgreSQL 19's own visibility map (pg_visibility_map_summary), pg_class's counts and the server's SQLSTATE.
 * Features: each runner.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type Runner,
	runners,
	vacuumedAfterALoad
} from "#test/pg/migrate/vacuum-analyze.fixtures.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** Each runner, drawn. */
const runnerGen: Gen<Runner> = (s) => s.draw(element(runners))

/** After a load, vacuum-analyze freezes an immutable relation's pages and refuses a role that may not vacuum them. */
export const afterALoadVacuumAnalyzeFreezesAnImmutableRelationsPagesAndRefusesARoleThatMayNotVacuumThem =
	property.exhaust(finite(runnerGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: runners satisfies ReadonlyArray<Reached<Runner>>,
		check:
			({ substrate }, c: Case<Runner>) =>
			(runner) =>
				Effect.gen(function* () {
					c.note(runner)
					yield* vacuumedAfterALoad(runner)
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL 19's visibility map, pg_class's count of each table, and the server's SQLSTATE"
		},
		box: "Answer (immutable, 10,000 rows), Note (mutable, 4,000 rows), Unused (no row), a sitting's rows loaded alone and read whole once; vacuum-analyze as the migration identity or as a login of no grant",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/print.ts",
				original: '\timmutable: "FREEZE, ANALYZE, SKIP_DATABASE_STATS",\n',
				replacement: '\timmutable: "ANALYZE, SKIP_DATABASE_STATS",\n',
				why: "An immutable relation is vacuumed without FREEZE: the full pages the load's read set all-visible are skipped, and stay unfrozen."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original: '\tmutable: "ANALYZE, SKIP_DATABASE_STATS"\n',
				replacement: '\tmutable: "FREEZE, ANALYZE, SKIP_DATABASE_STATS"\n',
				why: "A mutable relation is frozen too: every page of Note is frozen, which a later write of its rows undoes, a page dirtied for nothing."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original: '\timmutable: "FREEZE, ANALYZE, SKIP_DATABASE_STATS",\n',
				replacement: '\timmutable: "FREEZE, SKIP_DATABASE_STATS",\n',
				why: "An immutable relation is vacuumed without ANALYZE: its aggressive VACUUM counts its rows, but no column of Answer has a statistic."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/statistics.ts",
				original: "\t\t\t\toneShotStatement(restatedOf.sql, [textParam(oid)])\n",
				replacement: '\t\t\t\toneShotStatement(emitCatalog({ kind: "vacuum", table, rows }), [])\n',
				why: "No restatement follows a table's VACUUM: a login without MAINTAIN is warned and skipped, never refused, and Unused stays counted 0."
			}
		]
	})
