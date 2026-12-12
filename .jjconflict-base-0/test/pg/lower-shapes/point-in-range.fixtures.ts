/** What point-in-range.test.ts reads: the schema, its template, the space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { type PlanNode, planNodes } from "#bench/harness/explain.ts"
import type { BenchSession } from "#bench/harness/session.ts"
import { Logic } from "#compiler/public/compute.ts"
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

/** Points by their key, each at an int4 in a zone. */
const Point = relation("Point", { k: int8, at: int4, zone: int4 }, ["k"])

/** Stays by their key, each a half-open int4 range in a zone. Every point and stay is of zone 0. */
const Stay = relation("Stay", { k: int8, during: range(int4), zone: int4 }, ["k"])

const Stored = schema("PointInRange", [Point, Stay], [])

/**
 * The pairs of a stay and a point it holds, the stay matched first: the two relations share no variable, so the
 * containment alone joins them, and the point's read, the later, is the one an earlier item drives.
 */
const stayFirst = query(Stored).rule((r) => {
	const s = v(Stay, "stay")
	const p = v(Point, "point")
	return r
		.match(Stay, { k: s.k, during: s.during })
		.match(Point, { k: p.k, at: p.at })
		.where(r.pointIn(p.at, s.during))
		.find({ stay: s.k, point: p.k })
})

/** The same pairs, the point matched first, so the stay's read is the later. */
const pointFirst = query(Stored).rule((r) => {
	const p = v(Point, "point")
	const s = v(Stay, "stay")
	return r
		.match(Point, { k: p.k, at: p.at })
		.match(Stay, { k: s.k, during: s.during })
		.where(r.pointIn(p.at, s.during))
		.find({ stay: s.k, point: p.k })
})

/**
 * The points as a derived table, a union of two rules over them, the nonnegative and the negative, which every reader
 * reads through its own fence, never flattened into its level.
 */
const pointRows = query(Stored)
	.rule((r) => {
		const p = v(Point, "point")
		return r
			.match(Point, { k: p.k, at: p.at, zone: p.zone })
			.where(Logic.ge(p.at, 0))
			.find({ k: p.k, at: p.at, zone: p.zone })
	})
	.rule((r) => {
		const p = v(Point, "point")
		return r
			.match(Point, { k: p.k, at: p.at, zone: p.zone })
			.where(Logic.lt(p.at, 0))
			.find({ k: p.k, at: p.at, zone: p.zone })
	})

/**
 * The same pairs, the stay matched first and the points read through their derived table, joined by the containment
 * and by an equality of their zones, which a hash class serves: the derived table, the later read, is the one an earlier
 * item drives, the containment pushed into it beside the zone, never a set join that filters the containment after
 * joining.
 */
const stayThenDerived = query(Stored).rule((r) => {
	const s = v(Stay, "stay")
	const p = v(pointRows, "point")
	return r
		.match(Stay, { k: s.k, during: s.during, zone: s.zone })
		.match(pointRows, { k: p.k, at: p.at, zone: s.zone })
		.where(r.pointIn(p.at, s.during))
		.find({ stay: s.k, point: p.k })
})

const programs = { stayFirst, pointFirst, stayThenDerived } as const

/**
 * The schema installed through its first migration as `grizzle generate` drafts and serves it, reading both programs.
 */
export const pointInRangeTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "point in range",
	fixture: Stored,
	programs,
	contexts: [],
	label: "point_in_range",
	ambient: ordinarySession
})

/**
 * A case: how many points and stays the store holds (each stay i is [i * 10, i * 10 + width), each point i at i), the
 * stays' width, which program reads them, and the pg_class state.
 */
interface Stayed {
	readonly rows: number
	readonly width: number
	readonly program: keyof typeof programs
	readonly state: PgClassState
}

export const stayedGen: Gen<Stayed> = (s) => ({
	rows: s.draw(int(400, 1000)),
	width: s.draw(int(1, 10)),
	program: s.draw(element<keyof typeof programs>(["stayFirst", "pointFirst", "stayThenDerived"])),
	state: s.draw(element<PgClassState>(pgClassStates))
})

export type PointInRangeFeature =
	| `with every table ${PgClassState}`
	| "the stay matched first"
	| "the point matched first"
	| "the stay matched first, the points derived"

/** The feature each program reaches. */
const programFeature = {
	stayFirst: "the stay matched first",
	pointFirst: "the point matched first",
	stayThenDerived: "the stay matched first, the points derived"
} as const satisfies Record<keyof typeof programs, PointInRangeFeature>

/** The points and stays stored by ordinary writes, a row of each its unit. */
const loaded = (session: BenchSession, installed: Installed, c: Stayed): StateLoad => {
	const names = namesOf(installed)
	const points = names.table(Point)
	const stays = names.table(Stay)
	return {
		tables: [points, stays],
		units: c.rows,
		load: (from, to) =>
			Effect.asVoid(
				Effect.all([
					session.values(
						`INSERT INTO ${points} SELECT i, i, 0 FROM generate_series(${from}, ${to}) AS g(i)`,
						[]
					),
					session.values(
						`INSERT INTO ${stays} SELECT i, int4range(i * 10, i * 10 + ${c.width}), 0 FROM generate_series(${from}, ${to}) AS g(i)`,
						[]
					)
				])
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

/** The pairs the host computes: stay i holds the points i * 10 to i * 10 + width - 1 among 1 to rows. */
const pairs = (c: Stayed): ReadonlyArray<string> =>
	Arr.flatMap(
		Array.from({ length: c.rows }, (_, i) => i + 1),
		(stay) =>
			Arr.flatMap(
				Array.from({ length: c.width }, (_, j) => stay * 10 + j),
				(point) => (point <= c.rows ? [`${stay} ${point}`] : [])
			)
	)

/**
 * One case in its one transaction, which the case's end rolls back: the points and stays stored, the tables stood in the
 * case's pg_class state, then the case's program read as a served Db of the full world runs it, under its carried
 * advice once the plan laws hold over it (no Join Filter holds the containment, Law 2). It answers every pair the host
 * computes, and its plan touches at most as many rows per node as the store holds, one for each driving row: the later
 * read is probed for each row of the earlier, the point's B-tree by the stay's bounds or the stay's GiST index by the
 * point, never read whole for each and filtered after joining, which touched the square of the rows.
 */
export const runStayed = (clone: RolledBack<Generated>, c: Stayed, k: Case<PointInRangeFeature>) =>
	Effect.gen(function* () {
		const { connection } = clone
		const installed = clone.value.installed
		const session = caseTransaction(connection)
		yield* standIn(session, loaded(session, installed, c), c.state)
		const what = `the pairs of a stay and a point it holds, read by ${c.program}`
		const read = yield* servedRead(
			installed,
			fullWorldRole(installed, Stored, []),
			programs[c.program],
			what
		)
		const plan = yield* servedRun(session, read, {})
		const rows = yield* connection.queryValues(read.statement.sql, read.params({}))
		const nodes = Arr.fromIterable(planNodes(plan)).length
		const bound = nodes * c.rows * (c.width + 1)
		const work = touched(plan)
		assertThat(
			Arr.map(rows, ([point, stay]) => `${String(stay)} ${String(point)}`),
			multisetOf(pairs(c)),
			`${Formatter.format(c)}: ${what}`
		)
		assert.ok(
			work <= bound,
			`${Formatter.format(c)}: the read touched ${work} rows over its ${nodes} plan nodes, at most ${bound}, ${c.rows} rows and their pairs for each node\n${read.statement.sql}`
		)
		k.note(`with every table ${c.state}`)
		k.note(programFeature[c.program])
	})
