/**
 * An explain of a guarded flight plans its guard: a call whose borrow keys a lock by a row another call may change
 * sends its borrow statement, which records the locks it took in two settings local to its transaction
 * (runtime/write/steps.ts borrowedSettings), then its guard, which reads them back, both arrays unnested in one function
 * scan. An explain plans the borrow statement and never runs it, and PostgreSQL evaluates the scan's arrays as it plans
 * the guard, to estimate its rows: on a session where no guarded flight had run it refused the unset setting (SQLSTATE
 * 42704), and on one where one had, the empty text that transaction left it at on the session, no array's, as malformed
 * (22P02), each refusing the explain as a failed call. Before the flight's first statement the explain now sets every
 * setting its statements set for a later one, both among them, to its value over nothing, by the statement its program
 * records (runtime/write/flight.ts ServedWrite `nothingRecorded`), as the plan bounds do
 * before they plan a flight's statements apart (test/pg/plan-bounds/observed.ts), so the guard plans over the locks of
 * none taken.
 *
 * Box: the person the clerk serves in need already, so the bump between the two explains inserts nothing, or not.
 *
 * Oracle: PostgreSQL's planner, which plans the guard, and the flight's own statements, the guard among them.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Result } from "effect"
import { memberCalls, memberExplains } from "#adapter/db/handles.ts"
import {
	factsOf,
	guardedTemplate,
	inNeed,
	input,
	programsOf,
	worldOf
} from "#test/pg/served/explain-guarded.fixtures.ts"
import { writeOnce } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { loadMigrated } from "#test/support/install-migrate.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { wholeForm } from "#test/support/whole-forms.ts"

/**
 * A guarded flight's explain plans its guard, on a session where no guarded flight has run and on one where one has.
 */
export const anExplainOfAGuardedFlightPlansItsGuardWhetherOrNotOneRanOnItsSession =
	property.exhaust(
		finite((source) => source.draw(inNeed)),
		{
			needs: Substrate.oneOf({ guarded: guardedTemplate }, Substrate.fresh),
			situations: [],
			check: (templates) => (needed) =>
				Effect.scoped(
					Effect.gen(function* () {
						const taken = yield* templates.guarded
						yield* Effect.provideService(
							Effect.gen(function* () {
								const installed = taken.value.installed
								yield* loadMigrated(installed, factsOf(needed))
								const world = worldOf(installed.declared)
								yield* withServedDb(
									installed,
									world.server.roles.app,
									{},
									({ ctx: db, loadWithTables }) =>
										Effect.gen(function* () {
											const loaded = yield* loadWithTables(programsOf(installed.declared))
											const bump = member(loaded.members, "bump")
											const program =
												bump.kind === "change" && bump.variants.kind === "change"
													? bump.variants.change.entry.program
													: assert.fail("bump loads as one change")
											const [guardName] = Arr.flatMap(program.statements, (s) =>
												s.kind === "whole" &&
												s.step.kind === "borrow" &&
												s.step.statement === "guard"
													? [wholeForm(s).text.name]
													: []
											)
											if (guardName === undefined) {
												return assert.fail("bump's flight sends a guard after its borrow statement")
											}
											const explains = memberExplains(db, loaded.tables, bump)
											if (explains.kind !== "change") {
												return assert.fail("a ChangeSet explains as a change")
											}
											/** The explain, on the Db's one idle session, the one each call here leases in turn
											 * (adapter/wire/pool.ts), whose plans must hold the guard's. */
											const plansGuard = (session: string) =>
												Effect.gen(function* () {
													const planned = yield* Effect.result(explains.explain(input))
													if (Result.isFailure(planned)) {
														return assert.fail(
															`bump's explain on a session ${session} plans: ${Formatter.format(planned.failure)}`
														)
													}
													assert.ok(
														Arr.some(planned.success, (s) => s.statement === guardName),
														`bump's explain on a session ${session} plans its guard`
													)
												})
											yield* plansGuard("no guarded flight has run on")
											const applied = yield* Effect.result(writeOnce(memberCalls(db, bump))(input))
											if (Result.isFailure(applied)) {
												return assert.fail(`bump applies: ${Formatter.format(applied.failure)}`)
											}
											yield* plansGuard("a guarded flight has run on")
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
				name: "PostgreSQL's planner, which plans the guard, and the flight's own statements"
			},
			box: "the person the clerk serves in need already or not, the bump between the two explains inserting nothing or a Need",
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/served/explain.ts",
					original: "\t\t\t\t\t...recordedNothing(entry.program),\n",
					replacement: "",
					why: "The explain plans the guard where nothing set what its borrow statement records, so PostgreSQL, folding the guard's unnested settings to estimate its scan, refuses the unset setting (42704) on a fresh session."
				},
				{
					file: "packages/engine/src/write/program/served.ts",
					original:
						"\t\t? [borrowedSettings.ids, borrowedSettings.exclusive].map((name): FlightSetting => ({\n",
					replacement: "\t\t? [borrowedSettings.ids].map((name): FlightSetting => ({\n",
					why: "The program records the borrowed ids and not their modes among the settings its flight sets (runtime/write/steps.ts borrowedSettings), so the explain sets the ids alone to none taken: the guard unnests both in one function scan, and PostgreSQL, planning it, refuses the unset one (42704)."
				}
			]
		}
	)
