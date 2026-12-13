/**
 * A projection of a stored relation that drops its key, read by two imports or more, each a test of one key of its
 * reader's, is read at each key by an index descent of the relation, never as one MATERIALIZED CTE each key's test scans
 * whole: the test's read of its right side per left row is a row site (lower/shapes/share/keys.ts rowReading,
 * lower/optimize/cte-policy perLeftRow), read at the key's values in place. qti-pie's Timeback filters read LiveEntry's (hasOwner, identifier, kind,
 * ownerSeq) beside a clause set in `allFails` and in `anyHolds`, each a per-key EXISTS: the two reads were copies of one
 * share key (rule 3d), the projection realized behind a DISTINCT, so readWhole held and rule 3c made it a statement-scope
 * MATERIALIZED CTE of the whole kind, each key's `identifier = outer` above a CTE scan no index reaches; a page of 40,000
 * keys read 40,000² rows, 77 to 86 s. A read restricted per row at the projection's columns is now none that computes
 * it whole: PostgreSQL moves an equality on a DISTINCT column into the DISTINCT subquery, and the lowering places it
 * there itself.
 *
 * On PostgreSQL 19, over 300 to 800 keys of two entries each, every table in each pg_class state
 * (test/support/advice.ts PgClassState), the page read as a served Db of the full world runs it, under its carried
 * advice and with none in force (an installation whose planAdvice is "absent").
 *
 * Oracle: the keys the page's tests keep, computed from the rows stored; no CTE Scan in either plan; and a bound on the
 * advised plan, and on the unadvised one where pg_class counts each table at scale (`large`): the rows the plan's nodes
 * touch over their loops, those they return and those their filters remove, at most four for each node and key, where
 * the shared projection's CTE touched the square of the keys.
 *
 * Features: a projection that drops its key; a projection read twice or more; every table in each pg_class state.
 */
import { property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	runShared,
	type SharedProjectionFeature,
	sharedGen,
	sharedProjectionTemplate
} from "#test/pg/lower-shapes/shared-projection.fixtures.ts"
import { pgClassStates } from "#test/support/advice.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A projection of Live read by one to three imports per key is read at each key by an index descent of Live, the page's
 * rows linear in the keys.
 *
 * Its budget, measured:
 *
 * @limitKind measured
 * @owner test/pg/lower-shapes/shared-projection.test.ts, this property's search
 * @unit cases of the rotating stream; the floor stream runs a quarter of them, rounded up
 * @scope one search of this property in one run; the steered phase's cases, its cap, run only while a required
 *   situation is pending
 * @evidence its kills judged on its kept cases at this budget (lane CTE-DISTINCT-CORR)
 * @observed 2026-12-12
 * @environment metis-box, Ubuntu 26.04 on arm64, 64 cores; PostgreSQL 19.0; grizzle at main 7d32f05c with lane
 *   CTE-DISTINCT-CORR's change
 * @workload its kills each applied alone and judged on the property's witnesses: its kept cases, its floor stream and
 *   its steered phase, which no run seed moves
 * @result its kills went red on its kept case of two reads of the projection that drops its key
 * @decision 1, the least a generative search draws; the kept cases hold Timeback's shape and both controls
 * @revalidate a change of its space, situations or kills, of its label (the floor stream's seed), or of the runner's
 *   floor rule
 */
export const aSharedProjectionIsReadAtEachKeyByAnIndexDescent = property.explore(sharedGen, {
	needs: { stored: Substrate.rolledBack(sharedProjectionTemplate) },
	situations: [
		"a projection that drops its key",
		"a projection read twice or more",
		...Arr.map(pgClassStates, (s) => `with every table ${s}` as const)
	] satisfies ReadonlyArray<SharedProjectionFeature>,
	check:
		({ stored }, c) =>
		(drawn) =>
			Effect.flatMap(stored, (clone) => runShared(clone, drawn, c)),
	oracle: {
		kind: "universal",
		name: "the keys the page's tests keep, no CTE Scan, and bound: the rows the plan's nodes touch at most four for each node and key"
	},
	budget: { floor: 1, steered: 40 },
	kept: [
		{
			token: ReplayToken(
				"test/pg/lower-shapes/shared-projection.test.ts#aSharedProjectionIsReadAtEachKeyByAnIndexDescent:-:1.0.1.0"
			),
			reason:
				"qti-pie TIMEBACK-PERF shape 3, every table counted empty: two imports read Live's projection that drops its key, each a per-key test; rule 3d classed them one, readWhole held through the DISTINCT, and rule 3c made a statement-scope MATERIALIZED CTE each key's test scanned whole (main 7d32f05c)",
			since: "2026-12-12"
		},
		{
			token: ReplayToken(
				"test/pg/lower-shapes/shared-projection.test.ts#aSharedProjectionIsReadAtEachKeyByAnIndexDescent:-:2.0.1.0"
			),
			reason: "qti-pie TIMEBACK-PERF shape 3, every table analyzed",
			since: "2026-12-12"
		},
		{
			token: ReplayToken(
				"test/pg/lower-shapes/shared-projection.test.ts#aSharedProjectionIsReadAtEachKeyByAnIndexDescent:-:4.0.1.0"
			),
			reason: "qti-pie TIMEBACK-PERF shape 3, every table counted large",
			since: "2026-12-12"
		},
		{
			token: ReplayToken(
				"test/pg/lower-shapes/shared-projection.test.ts#aSharedProjectionIsReadAtEachKeyByAnIndexDescent:-:2.0.0.0"
			),
			reason:
				"TIMEBACK-PERF's control 1: one read of the projection that drops its key, inlined and read at each key's id",
			since: "2026-12-12"
		},
		{
			token: ReplayToken(
				"test/pg/lower-shapes/shared-projection.test.ts#aSharedProjectionIsReadAtEachKeyByAnIndexDescent:-:2.1.1.0"
			),
			reason:
				"TIMEBACK-PERF's control 2: two reads of a projection that keeps Live's key, no DISTINCT, each inlined at its read (rule 4)",
			since: "2026-12-12"
		}
	],
	kills: [
		{
			file: "packages/engine/src/lower/shapes/share/keys.ts",
			original: "\t\tconst tested = perLeftRow(node)\n",
			replacement: '\t\tconst tested = node.kind === "Union" ? perLeftRow(node) : undefined\n',
			why: "An existence test's right side read once per left row is no row site again: the projection that drops its key, read by two imports, is one copy class read whole behind its DISTINCT (cte-policy rule 3c), a MATERIALIZED CTE each key's test scans whole, the square of the keys."
		}
	]
})
