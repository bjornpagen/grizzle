/**
 * A served program that calls declared functions returns the rows PostgreSQL computes calling them itself.
 *
 * - **Property:** a case draws Item's lines for three items, Seed's seeds, at most one an item, each with a shift, and
 *   explode's body in PL/pgSQL or SQL. The served program `run` matches each seed, then the rows of explode, a call of a
 *   rows argument (the seed's item's lines, a query bound to the seed's item) and a value argument (the seed's shift),
 *   which reads the variables of the match before it, and finds each row with scale(pos, 3), a call term, and the
 *   seed's mood as moodOf returns it, a closed id passed as its code and read back under its roster's domain. Where
 *   PostgreSQL's own rows hold no NULL, the served answer is exactly those rows, each once; where one holds NULL, a
 *   line of empty text, the call is refused, its statement raising SQLSTATE 22004, null_value_not_allowed.
 * - **Oracle:** PostgreSQL: the owner's direct call of explode at each seed's array of its lines and of scale at each
 *   row, as plain SQL over the installation's tables, each row's mood the one the case drew for its seed.
 *   And `twice`, one call of explode at every item's lines read at two places, no value of its statement restricting
 *   it, is evaluated once: its plan evaluates explode once, its one declared function evaluated.
 * - **Features:** each language, no seed, a seed of no line (an empty rows argument), two lines giving one row, a row
 *   holding NULL refused, rows answered, and the call read twice evaluated once.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { assertThat, elementsAre, fieldsAre } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Result } from "effect"
import { memberExplains, memberCalls } from "#adapter/db/handles.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import {
	type CallsFeature,
	callsTemplates,
	caseGen,
	drawnFeatures,
	factsOf,
	oracleRows,
	programsOf,
	rowText,
	sortedTexts,
	withMood,
	worldOf
} from "#test/pg/served/calls.fixtures.ts"
import { declaredEvaluations, readOnce } from "#test/support/calls.ts"
import { loadMigrated } from "#test/support/install-migrate.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

const features = [
	"a PL/pgSQL body",
	"an SQL body",
	"no seed",
	"a seed of no line, an empty rows argument",
	"two lines giving one row",
	"a row holding NULL, refused",
	"rows answered",
	"a call read twice that no value restricts, evaluated once"
] as const satisfies ReadonlyArray<Reached<CallsFeature>>

/**
 * A served program's calls of declared functions answer PostgreSQL's own rows of those calls, a NULL row refused.
 *
 * Its budget:
 *
 * @limitKind derived
 * @owner test/pg/served/calls.test.ts, this property's search
 * @unit cases: the rotating stream's runs, and the steered phase's most
 * @scope one search of this property in one run, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation runs 16, the rotating stream's exploration as it stood, which no claim reads; steered, one case per
 *   situation: each steered case reaches the situation its turn aims at by construction (calls.fixtures.ts caseGen, an
 *   aim for every situation), and the runner's turns aim a window's cases at distinct pending situations (the
 *   toolchain's features.ts Turns), so none is pending after as many steered cases as there are situations. Each
 *   kill's witness is a situation's case: a row holding NULL's, which the first kill answers; and every case's, twice's
 *   plan explained in each, which the second plans with two evaluations of explode
 */
export const aServedProgramsCallsAnswerPostgresqlsOwnRowsOfThem = property.explore(caseGen, {
	needs: Substrate.oneOf(callsTemplates, Substrate.fresh),
	situations: features,
	budget: { runs: 16, steered: features.length },
	check: (templates, notes: Case<CallsFeature>) => (c) =>
		Effect.scoped(
			Effect.gen(function* () {
				for (const feature of drawnFeatures(c)) {
					notes.note(feature)
				}
				const taken = yield* templates[c.language]
				yield* Effect.provideService(
					Effect.gen(function* () {
						const substrate = yield* Substrate
						const installed = taken.value.installed
						yield* loadMigrated(installed, factsOf(c))
						const expected = yield* oracleRows(substrate.admin, installed.schema)
						const world = worldOf(c.language, installed.declared)
						yield* withServedDb(
							installed,
							world.server.roles.app,
							{},
							({ ctx: db, loadWithTables }) =>
								Effect.gen(function* () {
									const loaded = yield* loadWithTables(programsOf(c.language))
									const twice = memberExplains(db, loaded.tables, member(loaded.members, "twice"))
									if (twice.kind !== "read") {
										return assert.fail("a read explains as a read")
									}
									const planned = yield* twice.explain({ params: { shift: 0 }, facts: {} })
									assertThat(
										declaredEvaluations(planned),
										elementsAre([fieldsAre({ name: "explode" })]),
										"twice's one call of explode, read at two places, is evaluated once"
									)
									notes.note("a call read twice that no value restricts, evaluated once")
									const run = member(loaded.members, "run")
									const input = { params: {}, facts: {} }
									const answered = yield* Effect.result(readOnce(memberCalls(db, run))(input))
									const refuses = Arr.some(expected, (row) => row["out"] === null)
									if (refuses) {
										notes.note("a row holding NULL, refused")
										assert.ok(
											Result.isFailure(answered),
											`a call whose rows hold NULL is refused: ${Formatter.format(answered)}`
										)
										const explains = memberExplains(db, loaded.tables, run)
										if (explains.kind !== "read") {
											return assert.fail("a read explains as a read")
										}
										const ran = yield* Effect.result(explains.explainAnalyze(input))
										assert.ok(
											Result.isFailure(ran) &&
												ran.failure._tag === "ReadFailure" &&
												ran.failure.reason._tag === "ServerError" &&
												ran.failure.reason.sqlstate === sqlstates.nullValueNotAllowed,
											`its statement raises null_value_not_allowed: ${Formatter.format(ran)}`
										)
										return
									}
									if (Result.isFailure(answered)) {
										return assert.fail(`the program answers: ${Formatter.format(answered.failure)}`)
									}
									if (expected.length > 0) {
										notes.note("rows answered")
									}
									assert.deepEqual(
										sortedTexts(Arr.map(answered.success, rowText)),
										sortedTexts(Arr.map(expected, (row) => rowText(withMood(c, row)))),
										"the served program answers PostgreSQL's own rows of its calls"
									)
								})
						)
					}),
					Substrate,
					taken.substrate
				)
			})
		),
	oracle: {
		kind: "postgresql",
		name: "PostgreSQL's own calls of explode at each seed's array of its lines and of scale at each row"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/lower/conservative/call/index.ts",
			original: "\treturn calledRows(node, columns, [item], [noNull], cx)",
			replacement: "\treturn calledRows(node, columns, [item], [], cx)",
			why: "A row of the function's holding NULL is delivered, not refused, so a call of a line of empty text answers."
		},
		{
			file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
			original: '\t"ApproximateNearest",\n\t"Call"\n]',
			replacement: '\t"ApproximateNearest"\n]',
			why: "A call costs no more than its arguments, so twice's call of explode, read at two places and restricted by no value of the statement, is a cheap scan inlined at each read, and its plan evaluates explode twice."
		}
	]
})
