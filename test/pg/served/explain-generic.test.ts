/**
 * A member's explain is its served generic plan: each statement it sends is prepared in the explain's transaction and
 * its EXECUTE explained with the call's values as literals, which PostgreSQL plans as every session serves the
 * statement, its generic plan under the call's advice, since each session runs at plan_cache_mode force_generic_plan;
 * an EXPLAIN of the text with the values bound planned it for those values, which PostgreSQL folds as constants, so a
 * read of the Attempts a relation parameter names was estimated at as many rows as the call passed, a plan no session
 * runs. A read's explainAnalyze runs that generic plan, and keeps each node's removed rows and its index searches beside
 * its rows and loops: the read's index scan searches Attempt's key once per wanted row. Each explain reports its
 * planning's time and memory.
 *
 * Box: a read of `count` and of `count + 3` of learner 1's attempts, and an insert of `count` and of `count + 1` grades,
 * for a count of one to three.
 *
 * Oracle: PostgreSQL's planner and executor, which plan a prepared statement's EXECUTE as its generic plan under
 * force_generic_plan and count an index scan's searches; the generic plan of a statement depends on no value.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Result } from "effect"
import { memberExplains, memberWriteExplain } from "#adapter/db/handles.ts"
import type { ExecutedPlan, Plan, StatementPlan } from "#adapter/types/db.ts"
import {
	factsOf,
	graded,
	gradeOf,
	measureTemplate,
	programsOf,
	wantedOf,
	worldOf
} from "#test/pg/served/measure.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { loadMigrated } from "#test/support/install-migrate.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A plan as its estimates hold it, each node's type, target, costs, rows and width, its children's alike. */
const estimated = (plan: Plan | ExecutedPlan): Plan => ({
	node: plan.node,
	on: plan.on,
	startupCost: plan.startupCost,
	totalCost: plan.totalCost,
	rows: plan.rows,
	width: plan.width,
	children: Arr.map(plan.children, estimated)
})

/** Every node of an executed plan, itself first. */
const nodesOf = (plan: ExecutedPlan): ReadonlyArray<ExecutedPlan> => [
	plan,
	...Arr.flatMap(plan.children, nodesOf)
]

/** What `effect` succeeds with; its failure fails the case, saying `what` failed. */
const succeeded = <A, E, R>(
	effect: Effect.Effect<A, E, R>,
	what: string
): Effect.Effect<A, never, R> =>
	Effect.result(effect).pipe(
		Effect.map((result) =>
			Result.isSuccess(result)
				? result.success
				: assert.fail(`${what}: ${Formatter.format(result.failure)}`)
		)
	)

/** A statement's estimated plan, by its name, and whether its planning was reported. */
const planOf = (p: StatementPlan) => {
	assert.ok(
		p.planning.memory.usedKb > 0 && p.planning.memory.allocatedKb >= p.planning.memory.usedKb,
		`${p.statement}'s planning reports the planner's memory: ${Formatter.format(p.planning)}`
	)
	return { statement: p.statement, plan: estimated(p.plan) }
}

/**
 * An explain plans each statement's generic plan, the same for any of the call's values; an explainAnalyze runs it and
 * counts the read's index searches, one per wanted row.
 */
export const anExplainIsTheServedGenericPlanAndAnAnalyzedOneCountsItsIndexSearches =
	property.exhaust(
		finite((source) => source.draw(graded)),
		{
			needs: Substrate.oneOf({ measure: measureTemplate }, Substrate.fresh),
			situations: [],
			check: (templates) => (count) =>
				Effect.scoped(
					Effect.gen(function* () {
						const taken = yield* templates.measure
						yield* Effect.provideService(
							Effect.gen(function* () {
								const installed = taken.value.installed
								yield* loadMigrated(installed, factsOf())
								const world = worldOf(installed.declared)
								yield* withServedDb(
									installed,
									world.server.roles.app,
									{},
									({ ctx: db, writer, loadWithTables }) =>
										Effect.gen(function* () {
											const loaded = yield* loadWithTables(programsOf(installed.declared))
											const wanted = memberExplains(
												db,
												loaded.tables,
												member(loaded.members, "wanted")
											)
											const grade = memberWriteExplain(
												writer,
												loaded.tables,
												member(loaded.members, "grade")
											)
											if (wanted.kind !== "read") {
												return assert.fail("wanted explains as a read")
											}
											if (grade.kind !== "change") {
												return assert.fail("grade explains as a change")
											}
											const fewer = yield* succeeded(
												wanted.explain(wantedOf(count)),
												`the explain of reading ${count} attempts`
											)
											const more = yield* succeeded(
												wanted.explain(wantedOf(count + 3)),
												`the explain of reading ${count + 3} attempts`
											)
											assert.deepEqual(
												planOf(fewer),
												planOf(more),
												`reading ${count} attempts and ${count + 3} plans one generic plan`
											)
											const writes = yield* succeeded(
												grade.explain(gradeOf(count)),
												`the explain of grading ${count} attempts`
											)
											const moreWrites = yield* succeeded(
												grade.explain(gradeOf(count + 1)),
												`the explain of grading ${count + 1} attempts`
											)
											assert.deepEqual(
												Arr.map(writes, planOf),
												Arr.map(moreWrites, planOf),
												`grading ${count} attempts and ${count + 1} plans one generic plan of each statement`
											)
											const ran = yield* succeeded(
												wanted.explainAnalyze(wantedOf(count)),
												`the explainAnalyze of reading ${count} attempts`
											)
											assert.deepEqual(
												{ statement: ran.statement, plan: estimated(ran.plan) },
												planOf(fewer),
												`reading ${count} attempts runs the generic plan its explain estimates`
											)
											const searches = Arr.reduce(
												nodesOf(ran.plan),
												0,
												(sum, node) => sum + node.actual.searches
											)
											assert.equal(
												searches,
												count,
												`reading ${count} attempts searches Attempt's key once per wanted row`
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
				name: "PostgreSQL's planner and executor: a prepared statement's EXECUTE plans its generic plan under force_generic_plan, and an index scan counts its searches"
			},
			box: "a read of count and count + 3 attempts and an insert of count and count + 1 grades, count one to three",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/physical/ddl/startup.ts",
					original: '\tvalue: "force_generic_plan"\n',
					replacement: '\tvalue: "force_custom_plan"\n',
					why: "Every session plans each call for its values, so an EXECUTE an explain sends is planned for the call's values too: the read's estimates follow the rows its relation parameter holds, and reading more attempts plans another plan."
				},
				{
					file: "packages/grizzle/src/adapter/explain/plan.ts",
					original: '\t\t\t\t\t\tsearches: "Index Searches" in node ? node["Index Searches"] : 0\n',
					replacement: "\t\t\t\t\t\tsearches: 0\n",
					why: "An executed plan drops PostgreSQL's Index Searches, so the read's index scan reports none where it searched Attempt's key once per wanted row."
				}
			]
		}
	)
