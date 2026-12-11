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
import { assertThat, elementsAre, fieldsAre } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Result } from "effect"
import { memberWriteExplain, memberCalls } from "#adapter/db/handles.ts"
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
import { bounded } from "#test/support/deadline.ts"
import { loadMigrated } from "#test/support/install-migrate.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * One stratum's writes from one call of a declared function, guarded by a derived relation, call it once and write the
 * guarded rows alone.
 *
 * Its budget:
 *
 * @limitKind derived
 * @derivation runs 16, the rotating stream's exploration as it stood, which no claim reads
 */
export const writesFromACallGuardedByADerivedRelationCallItOnceAndWriteTheGuardedRows =
	property.explore(gradingCases, {
		needs: Substrate.oneOf({ grading: gradingTemplate }, Substrate.fresh),
		budget: { floor: 4 },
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
								({ ctx: db, writer, loadWithTables }) =>
									Effect.gen(function* () {
										const loaded = yield* loadWithTables(programsOf(installed.declared))
										const answer = member(loaded.members, "answer")
										const input = { params: { session: c.answered }, facts: {} }
										const explains = memberWriteExplain(writer, loaded.tables, answer)
										if (explains.kind !== "change") {
											return assert.fail("a ChangeSet explains as a change")
										}
										const plans = yield* explains.explain(input)
										assertThat(
											Arr.flatMap(plans, declaredEvaluations),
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
			).pipe(bounded),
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
