/**
 * A drawn schema's every call costs the same at a fresh unit and at a unit grown past a heap page and a B-tree level:
 * the history invariant (test/support/history-invariant.ts), its world drawn.fixtures.ts's over planned-queries.fixtures.ts's
 * schemas and workloads. Each count of a call's cost vector, its statements, each relation's tuples inserted, updated,
 * deleted and read, scans and heap blocks, each index's scans, entries read and blocks, and its WAL records by
 * relation and type, is the same at both, but an index's blocks, which may differ by its descents times the levels it
 * gained, read live.
 *
 * Oracle: PostgreSQL's statistics (pg_stat_user_tables, pg_statio_user_tables, pg_stat_user_indexes,
 * pg_statio_user_indexes) flushed by the call's own backend, and pg_walinspect's block references of the call's WAL.
 */
import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import { historyWorldOf } from "#test/pg/history/drawn.fixtures.ts"
import { planGen } from "#test/pg/plan-bounds/planned-queries.fixtures.ts"
import { historyCase } from "#test/support/history-invariant.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** Every call of a drawn schema costs the same at a fresh unit and at a grown one, but through log n. */
export const everyCallCostsTheSameAtAFreshUnitAndAtAGrownOne = property.exhaust(finite(planGen), {
	box: "one to three members, each mutable or not and every one past the first a child or not, with no join or a join checked or not",
	needs: { substrate: Substrate.fresh(baseSubstrate) },
	situations: [],
	check:
		({ substrate }) =>
		(s) =>
			Effect.gen(function* () {
				const problems = yield* historyCase(historyWorldOf(s))
				assert.deepEqual(problems, [], "each call's cost at a grown unit, against a fresh one")
			}).pipe(
				Effect.scoped,
				Effect.provideServiceEffect(
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				)
			),
	oracle: {
		kind: "postgresql",
		name: "the call's backend's statistics, flushed, and pg_walinspect's block references of its WAL"
	},
	show: Formatter.format,
	kept: [],
	kills: []
})
