/** What per-row-exists.test.ts reads: the schema, its template, the space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { type PlanNode, planNodes } from "#bench/harness/explain.ts"
import type { BenchSession } from "#bench/harness/session.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import {
	caseTransaction,
	fullWorldRole,
	type PgClassState,
	pgClassStates,
	servedRead,
	servedRun,
	standIn,
	type StateLoad
} from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import type { Generated, Installed } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { RolledBack } from "#test/support/substrate/substrate.ts"

/** Boxes by their key. */
const Box = relation("Box", { k: int8, tick: int8 }, ["k"])

const Stored = schema("PerRowExists", [Box], [])

/**
 * The boxes some pair of boxes lies below, the second box's key between the first's and theirs: the two boxes bind
 * their keys alone, which only the condition relating them to the outer box reads, so they are one existence test
 * (lower/optimize/existence), a semi-join whose right side is their product, tested for each outer box (serving's
 * token 3: `Logic.between(c.k, b.k, a.k)` beside a box read in order and taken first).
 */
const below = query(Stored).rule((r) => {
	const a = v(Box, "outer")
	const b = v(Box, "low")
	const c = v(Box, "high")
	return r
		.match(Box, { k: a.k })
		.match(Box, { k: b.k })
		.match(Box, { k: c.k })
		.where(Logic.between(c.k, b.k, a.k))
		.find({ k: a.k })
})

/** The schema installed through its first migration as `grizzle generate` drafts and serves it, reading `below`. */
export const perRowExistsTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "per row exists",
	fixture: Stored,
	programs: { below },
	contexts: [],
	label: "per_row_exists",
	ambient: ordinarySession
})

/** A case: how many boxes the store holds, whether they are stored in descending key order, and the pg_class state. */
interface Boxed {
	readonly boxes: number
	readonly descending: boolean
	readonly state: PgClassState
}

export const boxedGen: Gen<Boxed> = (s) => ({
	boxes: s.draw(int(400, 1000)),
	descending: s.draw(element([true, false])),
	state: s.draw(element<PgClassState>(pgClassStates))
})

export type PerRowExistsFeature =
	| `with every table ${PgClassState}`
	| "stored in descending key order"

/** The boxes stored by ordinary writes, a box its unit: box i's key i, or boxes + 1 - i stored descending. */
const loaded = (session: BenchSession, installed: Installed, c: Boxed): StateLoad => {
	const table = namesOf(installed).table(Box)
	const key = c.descending ? `${c.boxes + 1} - i` : "i"
	return {
		tables: [table],
		units: c.boxes,
		load: (from, to) =>
			Effect.asVoid(
				session.values(
					`INSERT INTO ${table} SELECT ${key}, i % 7 FROM generate_series(${from}, ${to}) AS g(i)`,
					[]
				)
			)
	}
}

/**
 * The rows every node of a plan touched over its loops: those it returned and those its filters, join filter and index
 * recheck removed.
 */
const touched = (plan: PlanNode): number =>
	Iterator.from(planNodes(plan)).reduce(
		(sum, n) =>
			sum +
			(n.actualRows +
				n.rowsRemovedByFilter +
				n.rowsRemovedByJoinFilter +
				n.rowsRemovedByIndexRecheck) *
				n.actualLoops,
		0
	)

/**
 * One case in its one transaction, which the case's end rolls back: the boxes stored, the table stood in the case's
 * pg_class state, then `below` read as a served Db of the full world runs it, under its carried advice once the plan
 * laws hold over it. It answers every box, the pair of a box with itself lying at it, and its plan touches at most as
 * many rows per node as the store holds, one for each outer box: each outer box's test reads the first box's relation
 * by its key at or below the outer box's, the bound its level's order implies (sql/bind.ts orderingOf), and probes the
 * second's by its key between the first's and the outer box's, each from its least key, so each stops at its first
 * row; never a set of their pairs derived once and scanned again for each outer box, which touched the square of the
 * boxes for each, nor the first box's relation read from its first row until a box at or below the outer box's, which
 * touched every box stored before it.
 */
export const runBelow = (clone: RolledBack<Generated>, c: Boxed, k: Case<PerRowExistsFeature>) =>
	Effect.gen(function* () {
		const { connection } = clone
		const installed = clone.value.installed
		const session = caseTransaction(connection)
		yield* standIn(session, loaded(session, installed, c), c.state)
		const what = "the boxes some pair of boxes lies below"
		const read = yield* servedRead(installed, fullWorldRole(installed, Stored, []), below, what)
		const plan = yield* servedRun(session, read, {})
		const rows = yield* connection.queryValues(read.statement.sql, read.params({}))
		const nodes = Arr.fromIterable(planNodes(plan)).length
		const bound = nodes * c.boxes
		const work = touched(plan)
		assertThat(
			Arr.map(rows, ([key]) => String(key)),
			multisetOf(Array.from({ length: c.boxes }, (_, i) => String(i + 1))),
			`${Formatter.format(c)}: ${what}`
		)
		assert.ok(
			work <= bound,
			`${Formatter.format(c)}: the read touched ${work} rows over its ${nodes} plan nodes, at most ${bound}, ${c.boxes} for each node, one for each outer box\n${read.statement.sql}`
		)
		k.note(`with every table ${c.state}`)
		if (c.descending) {
			k.note("stored in descending key order")
		}
	})
