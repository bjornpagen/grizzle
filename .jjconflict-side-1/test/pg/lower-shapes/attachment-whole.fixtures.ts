/** What attachment-whole.test.ts reads: its schema, its reads and one case's run of each. */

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

/** A board's lanes, one for its done tasks and one for the rest: a key whose one column is of a code's type, a bool. */
const Lane = relation("Lane", { done: bool, cap: int4 }, ["done"])

/** A board's shelves, one for its done tasks and one for the rest, as its lanes: a second key of a code's type. */
const Shelf = relation("Shelf", { done: bool, cap: int4 }, ["done"])

const Board = schema("AttachmentWhole", [Task, Lane, Shelf], [])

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

/**
 * Every task, each with its peers, the tasks that share its state (`peers`): the board's attachment with no fold, so
 * its child is a plain read of Task, a query PostgreSQL pulls up into the level it is joined at (prepjointree.c
 * is_simple_subquery) unless a fence keeps it apart. The policy derives it whole as it does the count (attachmentRead
 * `whole`), so the attachment reads it apart, fenced by an OFFSET 0 (lower/conservative/context.ts LowerContext apart,
 * sql/pull-up.ts fenced), and the binding hashes it. Pulled up, the child's Task stood in the parent keys' level, and
 * the binding probed it at each parent's `done` through Task's key, every peer of a state read again for each parent,
 * as serving.test.ts's kept case of G-SERVE2's fuzz-c7b1-hang probed OnPs at each of 13,333 parents.
 */
const peerRead = query(Board)
	.rule((r) => {
		const { done, id, weight } = v(Task, "task")
		return r.match(Task, { done, id, weight }).find({ done, id, weight })
	})
	.attach(
		"peers",
		(task) =>
			query(Board).rule((r) => {
				const { id, weight } = v(Task, "peer")
				return r.match(Task, { done: task.done, id, weight }).find({ id, weight })
			}),
		"array"
	)

/**
 * Every task, each with the caps its lane and its shelf hold at its `done` (`caps`): an attachment correlated at
 * `done`, a column of a code's type held as a constant, which holds Lane's key and Shelf's wholly, one row each
 * whatever their columns' types (lower/optimize/cte-policy KeyHold `whole`), so the policy reads the child for each
 * task at the key (attachmentRead `perKey`), a probe of each at `done`. A union of the two reads, which the binding
 * reads per row only as the lowering writes it (sql/bind.ts derivedEntry: #reaches proves the rows of a level of stored
 * reads, never of a set operation), so KeyHold alone reads it per key or whole, where a read of Lane alone derived
 * whole the binding reads per task at Lane's key by that rule. Lane and Shelf derived whole and hashed cost no more:
 * their key's two values hold each to two rows, so either reads O(P) for P tasks, and the plan's shape alone tells them
 * apart.
 */
const laneRead = query(Board)
	.rule((r) => {
		const { done, id, weight } = v(Task, "task")
		return r.match(Task, { done, id, weight }).find({ done, id, weight })
	})
	.attach(
		"caps",
		(task) =>
			query(Board)
				.rule((r) => {
					const { cap } = v(Lane, "lane")
					return r.match(Lane, { done: task.done, cap }).find({ cap })
				})
				.rule((r) => {
					const { cap } = v(Shelf, "shelf")
					return r.match(Shelf, { done: task.done, cap }).find({ cap })
				}),
		"array"
	)

/** The schema installed through its first migration, with a reader whose workload's indexes the reads earn. */
export const wholeTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "attachment whole",
	fixture: Board,
	programs: { boardRead, peerRead, laneRead },
	contexts: [],
	label: "attachment_whole",
	ambient: ordinarySession
})

/**
 * A case: the board's `tasks` tasks, task g done where g is even, its two lanes and two shelves, and the pg_class state
 * its tables stand in as the load ends (test/support/advice.ts PgClassState).
 */
interface WholeCase {
	readonly tasks: number
	readonly state: PgClassState
}

export const wholeGen: Gen<WholeCase> = (s) => ({
	tasks: s.draw(int(2, 400)),
	state: s.draw(element(pgClassStates))
})

export type WholeFeature = `its tables ${PgClassState}`

/** Whether a plan joins by a hash: the child the policy derives whole, joined to its parents. */
const hashes = (plan: PlanNode): boolean =>
	Arr.some([...planNodes(plan)], (n) => n.nodeType === "Hash Join")

/**
 * The plan of `read`, named `label`, in one case's one transaction, which the case's end rolls back: the board's tasks
 * and its two lanes and two shelves, the first two units', stored and stood in the case's pg_class state, and the read
 * run under its carried advice once the plan laws hold over it (test/support/advice.ts servedRun), with its statement's
 * text.
 */
const boardPlan = (
	installed: Installed,
	connection: CaseConnection,
	c: WholeCase,
	read: unknown,
	label: string
) =>
	Effect.gen(function* () {
		const session = caseTransaction(connection)
		const task = namesOf(installed).table(Task)
		const lane = namesOf(installed).table(Lane)
		const shelf = namesOf(installed).table(Shelf)
		yield* standIn(
			session,
			{
				tables: [task, lane, shelf],
				units: c.tasks,
				load: (from, to) =>
					Effect.andThen(
						connection.query(
							`INSERT INTO ${task} SELECT g % 2 = 0, g, g % 7 FROM generate_series(${String(from)}, ${String(to)}) AS g`,
							[]
						),
						Effect.andThen(
							connection.query(
								`INSERT INTO ${lane} SELECT g % 2 = 0, g * 10 FROM generate_series(${String(from)}, LEAST(${String(to)}, 2)) AS g`,
								[]
							),
							Effect.asVoid(
								connection.query(
									`INSERT INTO ${shelf} SELECT g % 2 = 0, g * 100 FROM generate_series(${String(from)}, LEAST(${String(to)}, 2)) AS g`,
									[]
								)
							)
						)
					)
			},
			c.state
		)
		const served = yield* servedRead(installed, fullWorldRole(installed, Board, []), read, label)
		const plan = yield* servedRun(session, served, {})
		return { plan, sql: served.statement.sql }
	})

/**
 * One case of the read of the board (boardPlan), its child joined to the tasks by a hash. Its Hash Join pairs the
 * child's `done` with its task's, a stored read on its inner side that its outer side binds, which the plan derives
 * whole (advice.ts LawScope `derived`), so Law 2 reads it as no binding lost.
 */
export const runWhole = (
	installed: Installed,
	connection: CaseConnection,
	c: WholeCase,
	k: Case<WholeFeature>
) =>
	Effect.gen(function* () {
		const { plan, sql } = yield* boardPlan(
			installed,
			connection,
			c,
			boardRead,
			"the read of the board"
		)
		assert.ok(
			hashes(plan),
			`${Formatter.format(c)}: the read of the board joins its child by no hash\n${sql}`
		)
		k.note(`its tables ${c.state}`)
	})

/**
 * One case of the read of each task's peers (boardPlan), its child, a plain read of Task, derived apart and joined to
 * the tasks by a hash, as the count is: no Hash Join is the child pulled up and probed at each parent's `done`.
 */
export const runPeers = (
	installed: Installed,
	connection: CaseConnection,
	c: WholeCase,
	k: Case<WholeFeature>
) =>
	Effect.gen(function* () {
		const { plan, sql } = yield* boardPlan(
			installed,
			connection,
			c,
			peerRead,
			"the read of each task's peers"
		)
		assert.ok(
			hashes(plan),
			`${Formatter.format(c)}: the read of each task's peers joins its child by no hash\n${sql}`
		)
		k.note(`its tables ${c.state}`)
	})

/**
 * One case of the read of each task's caps (boardPlan), its child read for each task at Lane's key and Shelf's, joined
 * by no hash: a Hash Join is the union derived whole and paired with its tasks' `done`, which Law 2 reads as no binding
 * lost (advice.ts LawScope `derived`) and no cost law refuses, Lane and Shelf two rows each.
 */
export const runLane = (
	installed: Installed,
	connection: CaseConnection,
	c: WholeCase,
	k: Case<WholeFeature>
) =>
	Effect.gen(function* () {
		const { plan, sql } = yield* boardPlan(
			installed,
			connection,
			c,
			laneRead,
			"the read of each task's caps"
		)
		assert.ok(
			!hashes(plan),
			`${Formatter.format(c)}: the read of each task's caps joins its child by a hash\n${sql}`
		)
		k.note(`its tables ${c.state}`)
	})
