/**
 * A strict declared function's call at a NULL argument is NULL, or no row for a function of rows, without running its
 * body, on PostgreSQL 19, in its own call and in the reference's model of it; a function called on NULL input runs its
 * body there. A served program's argument is never NULL: every grizzle term has a value (a closed read compiles only at
 * a key its relation holds), so a served program calls a function at values alone, where its answer is PostgreSQL's.
 *
 * - **Property:** the box, exhausted: each function's signature (`plain`, an integer and a text; `coded`, a digest's
 *   bytea and a closed id's code), its result (a value, or rows of a heading), its language, its null input (`called`
 *   or `strict`) and what its body does at a NULL argument (answers 7, answers NULL, or fails), one installation holding
 *   every one (strict-calls.fixtures.ts). Each case calls its function at every pattern of its two arguments, each NULL
 *   or one of two values: PostgreSQL's answer is the declaration's meaning (a strict function's at a NULL argument NULL,
 *   or no row, every other call its body's answer, its failure among them), and the reference's call of the function's
 *   model (reference/functions.ts modelledCall) is PostgreSQL's. A plain function of a value is called besides by a
 *   served program over every probe of two keys and a value, which keeps the probes whose value is the call at Pick's
 *   payload at their keys, values since Pick holds every key: the host declines every such call, PostgreSQL alone
 *   running a body, and the program keeps at each pair of keys exactly the probe holding PostgreSQL's direct call at
 *   its pattern.
 * - **Oracle:** PostgreSQL's own call of each installed function at literal arguments, as the owner, and the
 *   declaration's meaning: STRICT's, and the body's text read in TypeScript.
 * - **Features:** every axis of the box, each kind of call at a NULL argument, and a served call at every probe.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { memberCalls } from "#adapter/db/handles.ts"
import {
	anyNull,
	byPattern,
	caseGen,
	directAnswer,
	drawnFeatures,
	expectedAnswer,
	expectedServed,
	features,
	hostAnswers,
	isServed,
	nameOf,
	patterns,
	probeFacts,
	programOf,
	referenceAnswer,
	type Served,
	servedOf,
	type StrictFeature,
	strictTemplate,
	worldOf
} from "#test/pg/served/strict-calls.fixtures.ts"
import { readOnce } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { loadMigrated } from "#test/support/install-migrate.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A strict function's call at a NULL argument is NULL or no row, its body never run; a served call is at values. */
export const aStrictFunctionsCallAtANullArgumentIsNullWithoutRunningItsBody = property.exhaust(
	finite(caseGen),
	{
		needs: Substrate.oneOf({ strict: strictTemplate }, Substrate.fresh),
		situations: features satisfies ReadonlyArray<Reached<StrictFeature>>,
		check: (templates, notes: Case<StrictFeature>) => (c) =>
			Effect.scoped(
				Effect.gen(function* () {
					for (const feature of drawnFeatures(c)) {
						notes.note(feature)
					}
					const taken = yield* templates.strict
					yield* Effect.provideService(
						Effect.gen(function* () {
							const substrate = yield* Substrate
							const installed = taken.value.installed
							const direct = yield* Effect.forEach(patterns, (pattern) =>
								Effect.map(
									directAnswer(substrate.admin, installed.schema, c, pattern),
									(answer) => ({ pattern, answer })
								)
							)
							for (const { pattern, answer } of direct) {
								if (anyNull(pattern)) {
									notes.note(
										c.nullInput === "strict"
											? "a strict call at a NULL argument, its body never run"
											: "a called call at a NULL argument, its body run"
									)
									if (c.nullInput === "strict" && c.returns === "rows") {
										notes.note("a strict set-returning call at a NULL argument, no row")
									}
								}
								assert.deepEqual(
									answer,
									expectedAnswer(c, pattern),
									`PostgreSQL's call of ${nameOf(c)} at ${Arr.join(Arr.map(pattern, String), ", ")} is its declaration's meaning`
								)
								assert.deepEqual(
									referenceAnswer(c, pattern),
									answer,
									`the reference's call of ${nameOf(c)} at ${Arr.join(Arr.map(pattern, String), ", ")} is PostgreSQL's`
								)
							}
							if (!isServed(c)) {
								return
							}
							for (const { pattern, answer } of hostAnswers(c)) {
								assert.equal(
									answer,
									"declined",
									`the host declines ${nameOf(c)} at ${Arr.join(Arr.map(pattern, String), ", ")}, PostgreSQL alone running its body`
								)
							}
							yield* loadMigrated(installed, probeFacts)
							const world = worldOf(installed.declared)
							const served: ReadonlyArray<Served> = yield* withServedDb(
								installed,
								world.server.roles.app,
								{},
								({ ctx: db, loadWithTables }) =>
									Effect.gen(function* () {
										const loaded = yield* loadWithTables(programOf(c, installed.declared))
										const run = member(loaded.members, nameOf(c))
										const answered = yield* readOnce(memberCalls(db, run))({
											params: {},
											facts: {}
										})
										return Arr.sort(
											Arr.map(answered, (row) =>
												servedOf(
													Reflect.get(row, "key"),
													Reflect.get(row, "other"),
													Reflect.get(row, "v")
												)
											),
											byPattern
										)
									})
							)
							notes.note("a served call keeping PostgreSQL's answer at every probe")
							assert.deepEqual(
								served,
								expectedServed(direct),
								`the program over ${nameOf(c)} answers PostgreSQL's calls of it at every probe`
							)
						}),
						Substrate,
						taken.substrate
					)
				})
			).pipe(bounded),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL's own call of each installed function at literal arguments, as the owner, and the declaration's meaning: STRICT's, and the body's text read in TypeScript"
		},
		box: "each function's signature, result, language, null input and body's NULL behaviour, every pattern of its two arguments NULL or a value",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/functions.ts",
				original: "\t\t\t\t\t\tnullInput: nullInputClause[nullInputOf(fn.desc)],",
				replacement: '\t\t\t\t\t\tnullInput: "CALLED ON NULL INPUT",',
				why: "A strict function installs called on NULL input, so its body runs at a NULL argument: it answers 7, or fails, where STRICT answers NULL."
			},
			{
				file: "test/support/oracle/reference/functions.ts",
				original: '\t\t\treturn { kind: "rows", rows: [] }',
				replacement: '\t\t\treturn { kind: "rows", rows: [null] }',
				why: "The reference answers a strict set-returning call at a NULL argument one NULL row, where PostgreSQL answers none."
			}
		]
	}
)
