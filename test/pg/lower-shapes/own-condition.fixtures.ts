/** What own-condition.test.ts reads: the schema, its template, the space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { type PlanNode, planNodes } from "#bench/harness/explain.ts"
import type { BenchSession } from "#bench/harness/session.ts"
import { ALLEN } from "#compiler/allen/mask.ts"
import { int4, int8, range } from "#compiler/public/fields.ts"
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

/** Bookings of rooms over ranges. */
const Booking = relation("Booking", { room: int4, during: range(int8) }, ["room", "during"])

const Stored = schema("OwnCondition", [Booking], [])

/**
 * The rooms some booking holds where any booking's range overlaps the window: the second booking binds its range alone,
 * which only its own overlap reads (X37, serving's GiST kept case in small, whose overlap of the range with itself is
 * refused since main's ruling of 2026-12-02, query/build/self-comparison.ts selfComparison).
 */
const rooms = query(Stored).rule((r) => {
	const a = v(Booking, "first")
	const b = v(Booking, "second")
	return r
		.match(Booking, { room: a.room, during: a.during })
		.match(Booking, { during: b.during })
		.where(r.allen(b.during, ALLEN.intersects, r.param("window", Booking.fields.during)))
		.find({ room: a.room })
})

/** The schema installed through its first migration as `grizzle generate` drafts and serves it, reading `rooms`. */
export const ownConditionTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "own condition",
	fixture: Stored,
	programs: { rooms },
	contexts: [],
	label: "own_condition",
	ambient: ordinarySession
})

/** A case: how many bookings the store holds (booking i is room i mod rooms over [i, i + 1)), and the pg_class state. */
export interface Stocked {
	readonly bookings: number
	readonly rooms: number
	readonly state: PgClassState
}

export const stockedGen: Gen<Stocked> = (s) => ({
	bookings: s.draw(int(400, 1000)),
	rooms: s.draw(int(1, 40)),
	state: s.draw(element<PgClassState>(pgClassStates))
})

export type OwnConditionFeature = `with every table ${PgClassState}`

/** The bookings stored by ordinary writes, a booking its unit. */
const loaded = (session: BenchSession, installed: Installed, c: Stocked): StateLoad => {
	const table = namesOf(installed).table(Booking)
	return {
		tables: [table],
		units: c.bookings,
		load: (from, to) =>
			Effect.asVoid(
				session.values(
					`INSERT INTO ${table} SELECT i % ${c.rooms}, int8range(i, i + 1) FROM generate_series(${from}, ${to}) AS g(i)`,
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
 * One case in its one transaction, which the case's end rolls back: the bookings stored, the table stood in the case's
 * pg_class state, then the rooms read as a served Db of the full world runs it, under its carried advice once the plan
 * laws hold over it, its window every booking's range overlaps. It answers every room, and its plan touches at most as
 * many rows per node as the store holds: the EXISTS over the second booking is read once, never once per booking of
 * the first.
 */
export const runOwnCondition = (
	clone: RolledBack<Generated>,
	c: Stocked,
	k: Case<OwnConditionFeature>
) =>
	Effect.gen(function* () {
		const { connection } = clone
		const installed = clone.value.installed
		const session = caseTransaction(connection)
		yield* standIn(session, loaded(session, installed, c), c.state)
		const read = yield* servedRead(
			installed,
			fullWorldRole(installed, Stored, []),
			rooms,
			"the rooms where a booking's range overlaps the window"
		)
		const window = { window: { start: 0n, end: BigInt(c.bookings) + 1n } }
		const plan = yield* servedRun(session, read, window)
		const rows = yield* connection.queryValues(read.statement.sql, read.params(window))
		assertThat(
			Arr.map(rows, ([room]) => String(room)),
			multisetOf(Array.from({ length: Math.min(c.rooms, c.bookings) }, (_, room) => String(room))),
			`${Formatter.format(c)}: every room`
		)
		const nodes = Arr.fromIterable(planNodes(plan)).length
		const bound = nodes * c.bookings
		const work = touched(plan)
		assert.ok(
			work <= bound,
			`${Formatter.format(c)}: the read touched ${work} rows over its ${nodes} plan nodes, at most ${bound}, ${c.bookings} for each\n${read.statement.sql}`
		)
		k.note(`with every table ${c.state}`)
	})
