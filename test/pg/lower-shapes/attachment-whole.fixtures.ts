/** What attachment-whole.test.ts reads: its schema, its read and one case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { type PlanNode, planNodes } from "#bench/harness/explain.ts"
import { bool, int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import {
	caseTransaction,
	fullWorldRole,
	type PgClassState,
	pgClassStates,
	servedRead,
	servedRun,
	standIn
} from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { CaseConnection } from "#test/support/substrate/substrate.ts"

/** A board's tasks, each by whether it is done and its number: a key led by a column of a code's type, a bool. */
const Task = relation("Task", { done: bool, id: int4, weight: int4 }, ["done", "id"])
const Board = schema("AttachmentWhole", [Task], [])

/**
 * Every task, each with how many tasks share its state (`peers`): an attachment correlated at `done`, a column of a
 * code's type, which a read holds as a constant, so it starts no prefix of Task's key (lower/optimize/cte-policy
 * KeyHold `none`) and the policy derives the child once for every task and joins it to them by a hash (attachmentRead
 * `whole`), where a probe at `done` would read half the board for each task.
 */
const boardRead = query(Board)
	.rule((r) => {
		const { done, id, weight } = v(Task, "task")
		return r.match(Task, { done, id, weight }).find({ done, id, weight })
	})
	.attach(
		"peers",
		(task) =>
			query(Board).rule((r) => {
				const { id, weight } = v(Task, "peer")
				return r.match(Task, { done: task.done, id, weight }).find({ n: r.count() })
			}),
		"array"
	)

/** The schema installed through its first migration, with a reader whose workload's indexes the read earns. */
export const wholeTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "attachment whole",
	fixture: Board,
	programs: { boardRead },
	contexts: [],
	label: "attachment_whole",
	ambient: ordinarySession
})

/**
 * A case: the board's `tasks` tasks, task g done where g is even, and the pg_class state Task stands in as the load
 * ends (test/support/advice.ts PgClassState).
 */
export interface WholeCase {
	readonly tasks: number
	readonly state: PgClassState
}

export const wholeGen: Gen<WholeCase> = (s) => ({
	tasks: s.draw(int(2, 400)),
	state: s.draw(element(pgClassStates))
})

export type WholeFeature = `its table ${PgClassState}`

/** Whether a plan joins by a hash: the child the policy derives whole, joined to its parents. */
const hashes = (plan: PlanNode): boolean =>
	Arr.some([...planNodes(plan)], (n) => n.nodeType === "Hash Join")

/**
 * One case in its one transaction, which the case's end rolls back: the board's tasks stored and stood in the case's
 * pg_class state, and the read of the board run under its carried advice once the plan laws hold over it
 * (test/support/advice.ts servedRun), its child joined to the tasks by a hash. Its Hash Join pairs the child's `done`
 * with its task's, a stored read on its inner side that its outer side binds, which the plan derives whole
 * (advice.ts LawScope `derived`), so Law 2 reads it as no binding lost.
 */
export const runWhole = (
	installed: Installed,
	connection: CaseConnection,
	c: WholeCase,
	k: Case<WholeFeature>
) =>
	Effect.gen(function* () {
		const session = caseTransaction(connection)
		const task = namesOf(installed).table(Task)
		yield* standIn(
			session,
			{
				tables: [task],
				units: c.tasks,
				load: (from, to) =>
					Effect.asVoid(
						connection.query(
							`INSERT INTO ${task} SELECT g % 2 = 0, g, g % 7 FROM generate_series(${String(from)}, ${String(to)}) AS g`,
							[]
						)
					)
			},
			c.state
		)
		const read = yield* servedRead(
			installed,
			fullWorldRole(installed, Board, []),
			boardRead,
			"the read of the board"
		)
		const plan = yield* servedRun(session, read, {})
		assert.ok(
			hashes(plan),
			`${Formatter.format(c)}: the read of the board joins its child by no hash\n${read.statement.sql}`
		)
		k.note(`its table ${c.state}`)
	})
