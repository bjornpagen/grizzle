/** What existence-bounds.test.ts reads: the schema, its template, the two spaces, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import { type PlanNode, planNodes, relationDescents, scannedRows } from "#bench/harness/explain.ts"
import type { BenchSession } from "#bench/harness/session.ts"
import { outline } from "#bench/query/support/plans.ts"
import { int4 } from "#compiler/public/fields.ts"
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

/** The entries of queues, each an item at its place in its queue. */
const Entry = relation("Entry", { queue: int4, at: int4, item: int4 }, ["queue", "at", "item"])

/** The items served. */
const Served = relation("Served", { item: int4 }, ["item"])

/** The pairs of keys asked. */
const Pair = relation("Pair", { a: int4, b: int4 }, ["a", "b"])

/** A store of facts by a pair of keys, several at each pair. */
const Crossed = relation("Crossed", { a: int4, b: int4, x: int4 }, ["a", "b", "x"])

const Stored = schema("ExistenceBounds", [Entry, Served, Pair, Crossed], [])

/** The items served: a right side of one stored relation, which holds no set where it is read at a left row. */
const served = query(Stored).rule((r) => {
	const { item } = v(Served, "served")
	return r.match(Served, { item }).find({ item })
})

/** A queue's head: its first entry by place, then item, whose item is not served. */
const head = query(Stored)
	.rule((r) => {
		const { at, item } = v(Entry, "entry")
		return r
			.match(Entry, { queue: param("queue", Entry.fields.queue), at, item })
			.where(r.not(served, { item }))
			.find({ at, item })
	})
	.orderBy(["at", "asc"], ["item", "asc"])
	.take(1)

/** How many facts Crossed holds at each pair: a fold by both keys, a right side that holds a set. */
const folded = query(Stored).rule((r) => {
	const { a, b, x } = v(Crossed, "crossed")
	return r.match(Crossed, { a, b, x }).find({ a, b, n: r.count() })
})

/** The pairs asked at which Crossed holds no fact: a fold of one stored relation, probed at each pair. */
const unmatched = query(Stored).rule((r) => {
	const { a, b } = v(Pair, "pair")
	return r.match(Pair, { a, b }).where(r.not(folded, { a, b })).find({ a, b })
})

/**
 * How many served facts Crossed holds at each pair: a fold by both keys over a region of two stored relations, a right
 * side that holds a set where it is read at a left row (cte-policy holdsAtRow).
 */
const foldedServed = query(Stored).rule((r) => {
	const { a, b, x } = v(Crossed, "crossed")
	return r
		.match(Crossed, { a, b, x })
		.match(Served, { item: x })
		.find({ a, b, n: r.count() })
})

/** The pairs asked at which Crossed holds no served fact: a fold that holds a set, read once at the pairs asked. */
const unserved = query(Stored).rule((r) => {
	const { a, b } = v(Pair, "pair")
	return r.match(Pair, { a, b }).where(r.not(foldedServed, { a, b })).find({ a, b })
})

/** The forms a fold tested at the pairs asked is read in: per pair, or once at their DISTINCT tuples. */
const pairsForms = ["probed at each pair", "read once at the pairs asked"] as const

export type PairsForm = (typeof pairsForms)[number]

/** Each fold's read of the pairs it lacks, by the form its right side is read in at the pairs asked. */
const pairsReads = {
	"probed at each pair": unmatched,
	"read once at the pairs asked": unserved
} satisfies Record<PairsForm, unknown>

/**
 * The schema installed through its first migration as `grizzle generate` drafts and serves it, with its full world's
 * login, whose workload reads a queue's head and the pairs the store lacks, by each fold: the indexes those reads ask are
 * the installation's.
 */
export const existenceBoundsTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "existence bounds",
	fixture: Stored,
	programs: { head, unmatched, unserved },
	contexts: [],
	label: "existence_bounds",
	ambient: ordinarySession
})

/** The rows a plan's scans of `table` read over every loop, and the most PostgreSQL's rounding may add to the sum. */
const readOf = (plan: PlanNode, table: string): { readonly rows: number; readonly slack: number } =>
	Arr.reduce(
		Arr.filter(
			Arr.fromIterable(planNodes(plan)),
			(n) => Option.contains(n.relation, table) && n.nodeType !== "Bitmap Index Scan"
		),
		{ rows: 0, slack: 0 },
		(sum, n) => ({ rows: sum.rows + scannedRows(n), slack: sum.slack + n.actualLoops / 200 })
	)

/** A row the read delivers, its values joined by spaces. */
const rowOf = (row: ReadonlyArray<unknown>): string =>
	Arr.join(
		Arr.map(row, (x) => (typeof x === "string" ? x : String(x))),
		" "
	)

/**
 * A case of the take: how many entries each of three queues holds, how many of each queue's first entries are served,
 * so the head of the asked queue stands after them, and the pg_class state every table stands in
 * (test/support/advice.ts PgClassState).
 */
interface HeadCase {
	readonly entries: number
	readonly served: number
	readonly state: PgClassState
}

export const headGen: Gen<HeadCase> = (s) => ({
	entries: s.draw(int(1000, 3000)),
	served: s.draw(int(0, 20)),
	state: s.draw(element<PgClassState>(pgClassStates))
})

export type HeadFeature =
	| "the queue's first entry its head"
	| "served entries before its head"
	| `with every table ${PgClassState}`

/** The queue the read asks for, the second of three. */
const askedQueue = 2

/** The item at place `at` of queue `queue`. */
const itemOf = (queue: number, at: number): number => queue * 100000 + at

/**
 * The case's rows stored by ordinary writes (test/support/advice.ts StateLoad), a place its unit: places `from` to `to`
 * of each queue's entries, and the items of those among each queue's first `served` places.
 */
const headLoad = (session: BenchSession, installed: Installed, c: HeadCase): StateLoad => {
	const names = namesOf(installed)
	const entry = names.table(Entry)
	const servedTable = names.table(Served)
	return {
		tables: [entry, servedTable],
		units: c.entries,
		load: (from, to) =>
			Effect.forEach(
				[
					`INSERT INTO ${entry} SELECT q, at, q * 100000 + at FROM generate_series(1, 3) AS g(q), generate_series(${from}, ${to}) AS h(at)`,
					`INSERT INTO ${servedTable} SELECT q * 100000 + at FROM generate_series(1, 3) AS g(q), generate_series(${from}, ${Math.min(to, c.served)}) AS h(at)`
				],
				(sql) => session.values(sql, []),
				{ discard: true }
			)
	}
}

/**
 * One case of the take in its one transaction, which the case's end rolls back: the queues and the served items stored,
 * every table stood in the case's pg_class state (test/support/advice.ts standIn), then the read of the asked queue's
 * head as a served Db of the full world runs it (servedRead), run under its carried advice once the plan laws hold over
 * it (servedRun), and read. It answers the host's head, the first entry after the served ones, and its scans of Entry
 * read at most the served entries and the head, however many entries the queue holds: the right side is probed per
 * entry, and the take stops at the head.
 */
export const runHead = (clone: RolledBack<Generated>, c: HeadCase, k: Case<HeadFeature>) =>
	Effect.gen(function* () {
		const { connection } = clone
		const installed = clone.value.installed
		const session = caseTransaction(connection)
		yield* standIn(session, headLoad(session, installed, c), c.state)
		const read = yield* servedRead(
			installed,
			fullWorldRole(installed, Stored, []),
			head,
			"the head of a queue"
		)
		const params = { queue: askedQueue }
		const plan = yield* servedRun(session, read, params)
		const rows = yield* connection.queryValues(read.statement.sql, read.params(params))
		const at = c.served + 1
		assertThat(
			Arr.map(rows, rowOf),
			multisetOf([`${at} ${itemOf(askedQueue, at)}`]),
			`${Formatter.format(c)}: the queue's first entry not served`
		)
		const scanned = readOf(plan, namesOf(installed).tableIdent(Entry))
		assert.ok(
			scanned.rows <= at + scanned.slack,
			`${Formatter.format(c)}: the read's scans of Entry read ${scanned.rows} rows, at most the ${c.served} served and the head, of the ${3 * c.entries} stored\n${read.statement.sql}\n${outline(plan, 0)}`
		)
		k.note(c.served === 0 ? "the queue's first entry its head" : "served entries before its head")
		k.note(`with every table ${c.state}`)
	})

/**
 * A case of the pairs: `keys` keys, Crossed holding `each` facts at every pair of two of them, each fact's x among the
 * `each` items served, Pair asking each key paired with itself and the first `lacking` keys paired with 0, which Crossed
 * holds no fact at; the fold the pairs are tested against, in the form it is read in at them; and the pg_class state
 * every table stands in (test/support/advice.ts PgClassState).
 */
interface PairsCase {
	readonly keys: number
	readonly each: number
	readonly lacking: number
	readonly form: PairsForm
	readonly state: PgClassState
}

export const pairsGen: Gen<PairsCase> = (s) => ({
	keys: s.draw(int(20, 60)),
	each: s.draw(int(1, 4)),
	lacking: s.draw(int(1, 5)),
	form: s.draw(element<PairsForm>(pairsForms)),
	state: s.draw(element<PgClassState>(pgClassStates))
})

export type PairsFeature =
	| "one pair the store lacks"
	| "several pairs the store lacks"
	| `the fold ${PairsForm}`
	| `with every table ${PgClassState}`

/**
 * The case's rows stored by ordinary writes (test/support/advice.ts StateLoad), a key its unit: the pairs of keys
 * `from` to `to` with themselves, and with 0 among the first `lacking`; the facts of Crossed at each of those keys
 * paired with every key; and the items among the first `each`, served.
 */
const pairsLoad = (session: BenchSession, installed: Installed, c: PairsCase): StateLoad => {
	const names = namesOf(installed)
	const pair = names.table(Pair)
	const crossed = names.table(Crossed)
	const served = names.table(Served)
	return {
		tables: [pair, crossed, served],
		units: c.keys,
		load: (from, to) =>
			Effect.forEach(
				[
					`INSERT INTO ${pair} SELECT i, i FROM generate_series(${from}, ${to}) AS g(i)`,
					`INSERT INTO ${pair} SELECT i, 0 FROM generate_series(${from}, ${Math.min(to, c.lacking)}) AS g(i)`,
					`INSERT INTO ${crossed} SELECT i, j, x FROM generate_series(${from}, ${to}) AS g(i), generate_series(1, ${c.keys}) AS h(j), generate_series(1, ${c.each}) AS e(x)`,
					`INSERT INTO ${served} SELECT i FROM generate_series(${from}, ${Math.min(to, c.each)}) AS g(i)`
				],
				(sql) => session.values(sql, []),
				{ discard: true }
			)
	}
}

/**
 * One case of the pairs in its one transaction, which the case's end rolls back: the pairs and the facts stored, every
 * table stood in the case's pg_class state, then the read of the asked pairs the case's fold counts no fact at as a
 * served Db of the full world runs it, run under its carried advice once the plan laws hold over it, and read. It
 * answers the host's pairs, those with 0, and its scans of Crossed descend its index once for each pair Pair holds and
 * read at most the facts at those pairs: the fold is read at the left side's pairs, per pair or once at their DISTINCT
 * tuples, each pair one search, never at the cross product of the values each key column holds, every pair of two
 * keys, which the store holds facts at.
 */
export const runPairs = (clone: RolledBack<Generated>, c: PairsCase, k: Case<PairsFeature>) =>
	Effect.gen(function* () {
		const { connection } = clone
		const installed = clone.value.installed
		const session = caseTransaction(connection)
		yield* standIn(session, pairsLoad(session, installed, c), c.state)
		const read = yield* servedRead(
			installed,
			fullWorldRole(installed, Stored, []),
			pairsReads[c.form],
			`the pairs the fold ${c.form} lacks`
		)
		const plan = yield* servedRun(session, read, {})
		const rows = yield* connection.queryValues(read.statement.sql, read.params({}))
		assertThat(
			Arr.map(rows, rowOf),
			multisetOf(Array.from({ length: c.lacking }, (_, i) => `${i + 1} 0`)),
			`${Formatter.format(c)}: the pairs Crossed holds no fact at`
		)
		const table = namesOf(installed).tableIdent(Crossed)
		const pairs = c.keys + c.lacking
		const descents = relationDescents(plan, table)
		const scanned = readOf(plan, table)
		const bound = c.keys * c.each
		assert.ok(
			descents <= pairs && scanned.rows <= bound + scanned.slack,
			`${Formatter.format(c)}: the read's scans of Crossed descended its index ${descents} times, at most once for each of the ${pairs} pairs asked, and read ${scanned.rows} rows, at most the ${bound} at them, of the ${c.keys * c.keys * c.each} stored\n${read.statement.sql}\n${outline(plan, 0)}`
		)
		k.note(c.lacking === 1 ? "one pair the store lacks" : "several pairs the store lacks")
		k.note(`the fold ${c.form}`)
		k.note(`with every table ${c.state}`)
	})
