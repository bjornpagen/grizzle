/** What own-condition.test.ts reads: the schema, its template, the space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { type Aimed, aimed, element, type Gen, int } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { type PlanNode, planNodes } from "#bench/harness/explain.ts"
import type { BenchSession } from "#bench/harness/session.ts"
import { ALLEN } from "#compiler/allen/mask.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4, int8, range } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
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
		.where(r.allen(b.during, ALLEN.intersects, param("window", Booking.fields.during)))
		.find({ room: a.room })
})

/**
 * The rooms some booking holds whose range some booking's range intersects: the second booking binds its range alone,
 * which only the condition relating it to the first booking's range reads (RED-D2, serving's hang: a booking matched at
 * its range alone beside one it intersects, `r.allen(b.during, ALLEN.intersects, a.during)`, read as a product of the
 * two under DISTINCT).
 */
const intersected = query(Stored).rule((r) => {
	const a = v(Booking, "first")
	const b = v(Booking, "second")
	return r
		.match(Booking, { room: a.room, during: a.during })
		.match(Booking, { during: b.during })
		.where(r.allen(b.during, ALLEN.intersects, a.during))
		.find({ room: a.room })
})

/**
 * The rooms some booking holds where a second booking's range intersects the window or the first booking's room is the
 * chosen one: the second booking binds its range alone, which one disjunct of a disjunction reads, the other reading
 * the first booking's room alone (serving's generated workload at rotating seed 0xcab56f27: `v14.tick0 >= p0_0 or
 * v4.tick0 = p0_1` over two Dpow occurrences, read as the second booking's rows for each of the first's).
 */
const chosen = query(Stored).rule((r) => {
	const a = v(Booking, "first")
	const b = v(Booking, "second")
	return r
		.match(Booking, { room: a.room, during: a.during })
		.match(Booking, { during: b.during })
		.where(
			Logic.or([
				r.allen(b.during, ALLEN.intersects, param("window", Booking.fields.during)),
				Logic.eq(a.room, param("room", Booking.fields.room))
			])
		)
		.find({ room: a.room })
})

/**
 * The schema installed through its first migration as `grizzle generate` drafts and serves it, reading `rooms`,
 * `intersected` and `chosen`.
 */
export const ownConditionTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "own condition",
	fixture: Stored,
	programs: { rooms, intersected, chosen },
	contexts: [],
	label: "own_condition",
	ambient: ordinarySession
})

/**
 * A case: how many bookings the store holds, over how many rooms (how they lie is each read's, Layout), and the
 * pg_class state.
 */
interface Stocked {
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

/** Bookings and rooms as stockedGen draws them, every table in `state`. */
const stockedIn =
	(state: PgClassState): Gen<Stocked> =>
	(s) => ({ bookings: s.draw(int(400, 1000)), rooms: s.draw(int(1, 40)), state })

/**
 * stockedGen aimed at each pg_class state, each situation's aim drawing its state directly, so one steered case
 * reaches each.
 */
export const stockedSpace: Aimed<Stocked, OwnConditionFeature> = aimed(stockedGen, {
	"with every table never vacuumed": stockedIn("never vacuumed"),
	"with every table counted empty": stockedIn("counted empty"),
	"with every table analyzed": stockedIn("analyzed"),
	"with every table skewed": stockedIn("skewed"),
	"with every table large": stockedIn("large")
})

/**
 * How a case's bookings lie: booking i's room and range, SQL over the i of generate_series, and the rooms they hold. A
 * room's bookings never overlap, the table's key an exclusion constraint on its room and range.
 */
interface Layout {
	readonly booking: (c: Stocked) => string
	readonly rooms: (c: Stocked) => ReadonlyArray<number>
}

/** Booking i room i mod rooms over [i, i + 1): no two bookings intersect. */
const apart: Layout = {
	booking: (c) => `i % ${c.rooms}, int8range(i, i + 1)`,
	rooms: (c) => Array.from({ length: Math.min(c.rooms, c.bookings) }, (_, room) => room)
}

/**
 * Booking 1 alone in a room of its own, room `rooms`, over [0, bookings + 1), every other booking's range within it;
 * each booking i after it room (i - 2) mod rooms over [i, i + 1), apart from the rest: every booking intersects
 * booking 1.
 */
const enclosing: Layout = {
	booking: (c) =>
		`CASE WHEN i = 1 THEN ${c.rooms} ELSE (i - 2) % ${c.rooms} END, CASE WHEN i = 1 THEN int8range(0, ${c.bookings + 1}) ELSE int8range(i, i + 1) END`,
	rooms: (c) => [
		...Array.from({ length: Math.min(c.rooms, c.bookings - 1) }, (_, room) => room),
		c.rooms
	]
}

/** The bookings stored by ordinary writes, a booking its unit, lying as `layout` lays them. */
const loaded = (
	session: BenchSession,
	installed: Installed,
	c: Stocked,
	layout: Layout
): StateLoad => {
	const table = namesOf(installed).table(Booking)
	return {
		tables: [table],
		units: c.bookings,
		load: (from, to) =>
			Effect.asVoid(
				session.values(
					`INSERT INTO ${table} SELECT ${layout.booking(c)} FROM generate_series(${from}, ${to}) AS g(i)`,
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

/** A read of rooms: the program, what it reads, how its bookings lie, its parameters, and the rooms it answers. */
interface RoomsRead {
	readonly program: unknown
	readonly what: string
	readonly layout: Layout
	readonly params: Readonly<Record<string, unknown>>
	readonly answer: (c: Stocked) => ReadonlyArray<number>
}

/**
 * One case in its one transaction, which the case's end rolls back: the bookings stored as the read's layout lays them,
 * the table stood in the case's pg_class state, then `program` read as a served Db of the full world runs it, under its
 * carried advice once the plan laws hold over it. It answers the rooms the read states, and its plan touches at most as
 * many rows per node as the store holds: each EXISTS over the second booking is read once, or for each booking of the
 * first until a booking meets it, never as a product of the two.
 */
const runRooms = (
	clone: RolledBack<Generated>,
	c: Stocked,
	k: Case<OwnConditionFeature>,
	r: RoomsRead
) =>
	Effect.gen(function* () {
		const { connection } = clone
		const installed = clone.value.installed
		const session = caseTransaction(connection)
		yield* standIn(session, loaded(session, installed, c, r.layout), c.state)
		const read = yield* servedRead(
			installed,
			fullWorldRole(installed, Stored, []),
			r.program,
			r.what
		)
		const plan = yield* servedRun(session, read, r.params)
		const rows = yield* connection.queryValues(read.statement.sql, read.params(r.params))
		assertThat(
			Arr.map(rows, ([room]) => String(room)),
			multisetOf(Arr.map(r.answer(c), String)),
			`${Formatter.format(c)}: ${r.what}`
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

/**
 * The rooms where a booking's range overlaps the window, every booking's (runRooms): its bookings apart, the EXISTS
 * over the second booking uncorrelated, read once.
 */
export const runOwnCondition = (
	clone: RolledBack<Generated>,
	c: Stocked,
	k: Case<OwnConditionFeature>
) =>
	runRooms(clone, c, k, {
		program: rooms,
		what: "the rooms where a booking's range overlaps the window",
		layout: apart,
		params: { window: { start: 0n, end: BigInt(c.bookings) + 1n } },
		answer: apart.rooms
	})

/**
 * The rooms whose booking's range some booking's range intersects (runRooms): every booking intersecting the first,
 * whose range holds theirs, the EXISTS over the second booking correlated on the first's range, met by the first
 * booking it reads that intersects it.
 */
export const runIntersected = (
	clone: RolledBack<Generated>,
	c: Stocked,
	k: Case<OwnConditionFeature>
) =>
	runRooms(clone, c, k, {
		program: intersected,
		what: "the rooms whose booking's range some booking's range intersects",
		layout: enclosing,
		params: {},
		answer: enclosing.rooms
	})

/**
 * The rooms where a second booking's range intersects the window or the first booking's room is the chosen one
 * (runRooms): the window past every booking's range, so no second booking intersects it, and the chosen room the first
 * booking's, alone in it, so the read answers that room alone. The lowering spells the semi-join's disjunction as an
 * EXISTS for each disjunct (lower/conservative/semi-join/exists.ts existenceOf): the window's over the second booking,
 * and the chosen room's beside an EXISTS of any second booking, each read once, where the disjunction as one condition
 * of one EXISTS read every second booking for each first booking of another room, all but one of them.
 */
export const runChosen = (clone: RolledBack<Generated>, c: Stocked, k: Case<OwnConditionFeature>) =>
	runRooms(clone, c, k, {
		program: chosen,
		what: "the rooms where a second booking's range intersects the window or the first booking's room is the chosen one",
		layout: enclosing,
		params: {
			window: { start: BigInt(c.bookings) + 10n, end: BigInt(c.bookings) + 11n },
			room: c.rooms
		},
		answer: (c) => [c.rooms]
	})
