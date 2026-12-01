/**
 * Writes from a query that calls a declared function, in one stratum, guarded by a derived relation, call the function
 * once and write exactly the guarded rows.
 *
 * - **Property:** a case draws sessions with their shifts and lines, closes some by an Attempt, and answers one, which
 *   may be none of them. The served ChangeSet `answer` inserts, in one stratum, the session's Attempt and its Values,
 *   both from `graded`, the rows of grade's call at the session's lines and shift read only where Open, the derived
 *   relation of sessions no Attempt holds, holds the session. Its statements' plans evaluate grade exactly once, one
 *   Function Scan of grade and of no other declared function (test/support/calls.ts declaredEvaluations), the call both
 *   members read; and after it applies, Attempt and Value hold exactly what PostgreSQL's own
 *   call gives an open session, beside the closed sessions' Attempts, and nothing new for a closed session or none.
 * - **Oracle:** PostgreSQL: the owner's direct call of grade at the session's array of lines and its shift, and the
 *   catalog's plan of each statement.
 * - **Features:** an open session graded, of no line, of several lines' values, a closed session left unwritten, and
 *   no such session.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { assertThat, elementsAre, fieldsAre } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter, Result } from "effect"
import { memberExplains, memberCalls } from "#adapter/db/handles.ts"
import {
	drawnFeatures,
	expectedOf,
	factsOf,
	type GradingFeature,
	gradingCases,
	gradingTemplate,
	programsOf,
	worldOf,
	writtenOf
} from "#test/pg/served/call-writes.fixtures.ts"
import { declaredEvaluations, writeOnce } from "#test/support/calls.ts"
import { loadMigrated } from "#test/support/install-migrate.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

const features = [
	"an open session graded",
	"a closed session left unwritten",
	"no such session",
	"an open session of no line",
	"values of several lines"
] as const satisfies ReadonlyArray<Reached<GradingFeature>>

/**
 * One stratum's writes from one call of a declared function, guarded by a derived relation, call it once and write the
 * guarded rows alone.
 *
 * Its budget:
 *
 * @limitKind derived
 * @owner test/pg/served/call-writes.test.ts, this property's search
 * @unit cases: the rotating stream's runs, and the steered phase's most
 * @scope one search of this property in one run, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation runs 16, the rotating stream's exploration as it stood, which no claim reads; steered, one case per
 *   situation: each steered case reaches the situation its turn aims at by construction (call-writes.fixtures.ts
 *   gradingCases, an aim for every situation), and the runner's turns aim a window's cases at distinct pending
 *   situations (the toolchain's features.ts Turns), so none is pending after as many steered cases as there are
 *   situations. The kill's witness is every case's, whose plan the check reads first: without the copy of graded each
 *   member's statement calls grade
 */
export const writesFromACallGuardedByADerivedRelationCallItOnceAndWriteTheGuardedRows =
	property.explore(gradingCases, {
		needs: Substrate.oneOf({ grading: gradingTemplate }, Substrate.fresh),
		situations: features,
		budget: { floor: 4, steered: features.length },
		check: (templates, notes: Case<GradingFeature>) => (c) =>
			Effect.scoped(
				Effect.gen(function* () {
					for (const feature of drawnFeatures(c)) {
						notes.note(feature)
					}
					const taken = yield* templates.grading
					yield* Effect.provideService(
						Effect.gen(function* () {
							const substrate = yield* Substrate
							const installed = taken.value.installed
							yield* loadMigrated(installed, factsOf(c))
							const expected = yield* expectedOf(substrate.admin, installed.schema, c)
							const world = worldOf(installed.declared)
							yield* withServedDb(
								installed,
								world.server.roles.app,
								{},
								({ ctx: db, loadWithTables }) =>
									Effect.gen(function* () {
										const loaded = yield* loadWithTables(programsOf(installed.declared))
										const answer = member(loaded.members, "answer")
										const input = { params: { session: c.answered }, facts: {} }
										const explains = memberExplains(db, loaded.tables, answer)
										if (explains.kind !== "change") {
											return assert.fail("a ChangeSet explains as a change")
										}
										const plans = yield* explains.explain(input)
										assertThat(
											declaredEvaluations(plans),
											elementsAre([fieldsAre({ name: "grade" })]),
											"answer evaluates grade once for both members"
										)
										const applied = yield* Effect.result(writeOnce(memberCalls(db, answer))(input))
										if (Result.isFailure(applied)) {
											return assert.fail(`answer applies: ${Formatter.format(applied.failure)}`)
										}
										const written = yield* writtenOf(substrate.admin, installed.schema)
										assert.deepEqual(
											written,
											expected,
											"answer writes exactly the guarded rows of PostgreSQL's own call"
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
			name: "PostgreSQL's own call of grade at the answered session's lines and shift, and its plan of each statement"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/share/statements.ts",
				original: '\t\tcase "expensive":\n\t\t\treturn true\n',
				replacement: '\t\tcase "expensive":\n\t\t\treturn false\n',
				why: "An expensive node, grade's call among them, is computed at each read (lower/shapes/share/statements.ts sharedOnce), so the stratum carries no copy of graded and each member's statement calls grade itself."
			}
		]
	})
