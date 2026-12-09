import { assert } from "@bjornpagen/testing/assert"
/**
 * A publish's work held to its laws, in counts PostgreSQL states, never time: the insert of every member of a
 * qti-pie-shaped unit (planned-queries.fixtures.ts publishGen: members each a child of the first, wide, many facts each,
 * a stored or live join of them a rule checks), made on a brand-new backend and again on the same session.
 *
 * - **Statements at their written width.** The call sends at most one statement that writes for each relation it
 *   writes (statementsOf, steps write, single and familyWrite): a write of k relations is never cut into more.
 * - **A warm call plans nothing.** A session plans each statement it runs once, every statement served under its
 *   generic plan and every PL/pgSQL statement's plan kept by its function for the backend's life, so a later call on
 *   the same session plans none of what its first planned: the hot path's planning is zero.
 *
 * Oracle: pg_stat_statements, track all and track_planning on: each entry's plans and calls, and the bytes of the texts
 * planned, for each call after its reset; statementsOf for the statements the call sends.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import {
	measured,
	type PlannedFeature,
	publishGen
} from "#test/pg/plan-bounds/planned-queries.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** The steps of a statement that writes a relation's facts (SentStep). */
const writing: ReadonlySet<string> = new Set(["write", "single", "familyWrite"])

/** A publish's insert of every member meets its laws, cold and warm (see the header). */
export const aPublishWritesAtItsWidthAndPlansNothingWarm = property.explore(publishGen, {
	needs: { substrate: Substrate.fresh(baseSubstrate) },
	situations: ["a rule over a query judged", "a stored join kept"] satisfies ReadonlyArray<
		Reached<PlannedFeature>
	>,
	check:
		({ substrate }, c: Case<PlannedFeature>) =>
		(s) =>
			Effect.gen(function* () {
				const calls = yield* measured(s, c.note)
				for (const call of calls) {
					if (call.program !== "insertAll" || call.first.outcome !== "succeeds") {
						continue
					}
					for (const { way } of call.ways) {
						const writes = Arr.filter(way.statements, (st) => writing.has(st.step)).length
						assert.ok(
							writes <= s.members.length,
							`the publish sends ${String(writes)} writing statements for ${String(s.members.length)} relations`
						)
					}
					assert.ok(
						call.warm.planned.plans === 0,
						`a warm publish planned ${String(call.warm.planned.plans)} times (${String(call.warm.planned.bytes)} bytes): ${Arr.join(call.warm.planned.texts, "; ")}`
					)
				}
			}).pipe(
				Effect.scoped,
				Effect.provideServiceEffect(
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				)
			),
	oracle: {
		kind: "postgresql",
		name: "pg_stat_statements, track all and track_planning on, each entry's plans and planned text of one publish on a brand-new backend and a later one on the same session, each after its reset; statementsOf"
	},
	show: Formatter.format,
	kept: [],
	kills: [
		{
			file: "packages/engine/src/physical/ddl/startup.ts",
			original: '\tvalue: "force_generic_plan"\n',
			replacement: '\tvalue: "auto"\n',
			why: "Sessions plan each prepared statement afresh for its first five executions: a warm publish plans its statements again, the hot path's planning no longer zero."
		}
	]
})
