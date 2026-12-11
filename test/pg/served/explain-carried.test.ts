/**
 * An explain of a ChangeSet plans its read-back over a delta carried out of a planned write statement: a write
 * statement whose delta a read-back after the last stratum reads carries that delta out of itself into a carrier, the
 * transaction-local settings it sets from its own rows (write/schedule/plan.ts CarriedSide), which the read-back's
 * statement unnests in one function scan. An explain plans the write statement and never runs it, and PostgreSQL
 * evaluates the carrier's settings as it plans the read-back, to estimate the scan's rows: on a session where no call
 * had run it refused the unset setting (SQLSTATE 42704), and on one where one had, the empty text that transaction left
 * it at on the session, no array's, as malformed (22P02), each refusing the explain as a failed call. Before the flight's
 * first statement the explain now sets every setting its statements set for a later one, the carriers' and a guarded
 * flight's borrow statement's alike, to its value over nothing, by the statement its program records
 * (runtime/write/flight.ts ServedWrite `nothingRecorded`), as the plan bounds do before they plan a flight's statements
 * apart (test/pg/plan-bounds/observed.ts), so the read-back plans over a delta of no row.
 *
 * Box: the call takes one attempt or two, and it runs between the two explains.
 *
 * Oracle: PostgreSQL's planner, which plans the read-back and the flight's own statements.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Result } from "effect"
import { memberCalls, memberWriteExplain } from "#adapter/db/handles.ts"
import {
	attempts,
	carriedTemplate,
	inputOf,
	programsOf,
	worldOf
} from "#test/pg/served/explain-carried.fixtures.ts"
import { writeOnce } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { loadMigrated } from "#test/support/install-migrate.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A ChangeSet's explain plans its read-back over the delta its write statement carries, on a session where no call has
 * run and on one where one has.
 */
export const anExplainPlansAReadBackOverADeltaAPlannedWriteStatementCarries = property.exhaust(
	finite((source) => source.draw(attempts)),
	{
		needs: Substrate.oneOf({ carried: carriedTemplate }, Substrate.fresh),
		situations: [],
		check: (templates) => (count) =>
			Effect.scoped(
				Effect.gen(function* () {
					const taken = yield* templates.carried
					yield* Effect.provideService(
						Effect.gen(function* () {
							const installed = taken.value.installed
							yield* loadMigrated(installed, { Attempt: [], Graded: [] })
							const world = worldOf(installed.declared)
							yield* withServedDb(
								installed,
								world.server.roles.app,
								{},
								({ ctx: db, writer, loadWithTables }) =>
									Effect.gen(function* () {
										const loaded = yield* loadWithTables(programsOf(installed.declared))
										const answer = member(loaded.members, "answer")
										const change =
											answer.kind === "change" && answer.variants.kind === "change"
												? answer.variants.change
												: assert.fail("answer loads as one change")
										const program = change.entry.program
										assert.ok(
											Arr.every(program.statements, (s) => s.step.kind !== "carrier"),
											"answer's flight fills no carrier apart: its write statement carries the delta its read-back reads"
										)
										const backs = Arr.flatMap(change.reads.runs.runs, (run) =>
											run.kind === "sent" ? [run.program.run.spec.text.name] : []
										)
										if (!Arr.isReadonlyArrayNonEmpty(backs)) {
											return assert.fail(
												"answer's read-back runs as its own statement after the writes"
											)
										}
										const explains = memberWriteExplain(writer, loaded.tables, answer)
										if (explains.kind !== "change") {
											return assert.fail("a ChangeSet explains as a change")
										}
										const input = inputOf(count)
										/** The explain, on the Db's one idle session, the one each call here leases in
										 * turn (adapter/wire/pool.ts), whose plans must hold the read-back's. */
										const plansReadBack = (session: string) =>
											Effect.gen(function* () {
												const planned = yield* Effect.result(explains.explain(input))
												if (Result.isFailure(planned)) {
													return assert.fail(
														`answer's explain on a session ${session} plans: ${Formatter.format(planned.failure)}`
													)
												}
												assert.ok(
													Arr.every(backs, (name) =>
														Arr.some(planned.success, (s) => s.statement === name)
													),
													`answer's explain on a session ${session} plans its read-back`
												)
											})
										yield* plansReadBack("no call has run on")
										const applied = yield* Effect.result(writeOnce(memberCalls(db, answer))(input))
										if (Result.isFailure(applied)) {
											return assert.fail(`answer applies: ${Formatter.format(applied.failure)}`)
										}
										yield* plansReadBack("a call has run on")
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
			name: "PostgreSQL's planner, which plans the read-back and the flight's own statements"
		},
		box: "the call taking one attempt or two, run between the two explains",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/served/explain.ts",
				original: "\t\t\t\t\t...recordedNothing(entry.program),\n",
				replacement: "",
				why: "The explain plans the flight's statements where nothing set what they record: PostgreSQL, folding the read-back's unnested carrier to estimate its scan, refuses the unset setting (42704) on a fresh session."
			},
			{
				file: "packages/engine/src/write/program/served.ts",
				original: "\t...artifact.carriers.flatMap(carrierSettings),\n",
				replacement: "",
				why: "The program records the borrow statement's settings and not its carriers' (write/carriers/carriers.ts carrierSettings): the explain sets none of the carrier the read-back reads, and PostgreSQL, planning it, refuses the unset setting (42704)."
			}
		]
	}
)
