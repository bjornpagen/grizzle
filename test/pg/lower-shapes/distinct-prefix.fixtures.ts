/** What distinct-prefix.test.ts reads: its schema, its reads, the space and one case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import { planNodes, scannedRows } from "#bench/harness/explain.ts"
import { outline } from "#bench/query/support/plans.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { answered } from "#compiler/public/workload.ts"
import {
	caseTransaction,
	fullWorldRole,
	type PgClassState,
	pgClassStates,
	servedRead,
	standIn,
	type StateLoad,
	unadvisedRun
} from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { CaseConnection } from "#test/support/substrate/substrate.ts"

/** The tests of a facet, keyed under the facet so its tests are one range (Timeback's LiveFacet). */
const Facet = relation("Facet", { facet: int4, test: int4 }, ["facet", "test"])

/** The items a test references, at its place n (Timeback's ReferenceTarget, read through a test's document). */
const Ref = relation("Ref", { test: int4, n: int4, item: int4 }, ["test", "n"])

/**
 * An item's row, keyed by its kind and the item (Timeback's LiveEntry): no containment holds a reference's item in it,
 * so a referenced item may hold no row.
 */
const Item = relation("Item", { kind: int4, item: int4, title: int4 }, ["kind", "item"])

const Store = schema("DistinctPrefix", [Facet, Ref, Item], [])

const bound = { value: int4 } as const

/** Each item whose title passes a bound the call sends (Timeback's keptOf), read at the item's row. */
const kept = query(Store).rule((r) => {
	const above = r.relation("above", bound)
	const b = v(above, "above")
	const e = v(Item, "kept")
	return r
		.match(above, { value: b.value })
		.match(Item, { kind: param("kind", int4), item: e.item, title: e.title })
		.where(Logic.gt(e.title, b.value))
		.find({ item: e.item })
})

/**
 * Each item some test of the facet references, with its title, that the call's bound keeps or every one where it sends
 * none (Timeback's itemFacetDrivenOf): the facet's tests, their references, each item's row by its key.
 */
const driven = query(Store).rule((r) => {
	const above = r.relation("above", bound)
	const { test } = v(Facet, "driver")
	const { item, n } = v(Ref, "reference")
	const { title } = v(Item, "driven")
	return r
		.match(Facet, { facet: param("facet", int4), test })
		.match(Ref, { test, n, item })
		.match(Item, { kind: param("kind", int4), item, title })
		.where(
			Logic.or([
				r.exists(kept.bind({ above, kind: param("kind", int4) }), { item }),
				Logic.not(r.exists(above, {}))
			])
		)
		.find({ item, title })
})

/** The items counted (Timeback's filterItemFacetCountOf). */
const counted = query(Store).rule((r) => {
	const listed = driven.bind({
		above: r.relation("above", bound),
		facet: param("facet", int4),
		kind: param("kind", int4)
	})
	const { item, title } = v(listed, "counted")
	return r.match(listed, { item, title }).find({ found: r.count() })
})

/** The store installed through its first migration as `grizzle generate` drafts and serves it, answering `counted`. */
export const distinctPrefixTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "distinct prefix",
	fixture: Store,
	programs: { counted: answered(counted) },
	contexts: [],
	label: "distinct_prefix",
	ambient: ordinarySession
})

/**
 * A case: `items` items, each referenced by `fan` of the facet's `tests` tests, every ninth holding no row; a bound or
 * none; and the pg_class state the tables stand in.
 */
interface PrefixCase {
	readonly items: number
	readonly tests: number
	readonly fan: number
	readonly above: ReadonlyArray<number>
	readonly state: PgClassState
}

export const prefixGen: Gen<PrefixCase> = (s) => {
	const items = s.draw(int(50, 600))
	return {
		items,
		tests: s.draw(int(1, items)),
		fan: s.draw(int(2, 12)),
		above: s.draw(element([[], [s.draw(int(0, 49))]] as const)),
		state: s.draw(element(pgClassStates))
	}
}

export type PrefixFeature =
	| `its tables ${PgClassState}`
	| "a bound sent"
	| "no bound sent"
	| "few tests"
	| "many tests"

/** The facet the count reads. */
const theFacet = 3

/** Whether item i holds a row: every ninth holds none. */
const listed = (i: number): boolean => i % 9 !== 0

/** Item i's title. */
const titleOf = (i: number): number => i % 50

/** The kind the count reads, and the other kind, whose rows it never reads. */
const theKind = 1
const otherKind = 2

/**
 * Units are items: each item i's row of the kind (where it holds one) and three rows no test references beside it, and
 * its row of the other kind; its `fan` references, the k-th from test (i·k mod tests) + 1 at place i·fan + k; and the
 * facet's row of each test numbered i.
 */
const loaded = (connection: CaseConnection, installed: Installed, c: PrefixCase): StateLoad => {
	const names = namesOf(installed)
	const items = names.table(Item)
	const refs = names.table(Ref)
	const facets = names.table(Facet)
	return {
		tables: [items, refs, facets],
		units: c.items,
		load: (from, to) =>
			Effect.forEach(
				[
					`INSERT INTO ${items} (kind, item, title) SELECT ${theKind}, i, i % 50 FROM generate_series(${from}, ${to}) AS g(i) WHERE i % 9 <> 0`,
					`INSERT INTO ${items} (kind, item, title) SELECT ${theKind}, ${c.items} * u + i, i % 50 FROM generate_series(${from}, ${to}) AS g(i), generate_series(1, 3) AS h(u)`,
					`INSERT INTO ${items} (kind, item, title) SELECT ${otherKind}, i, i % 50 FROM generate_series(${from}, ${to}) AS g(i)`,
					`INSERT INTO ${refs} (test, n, item) SELECT (i * k) % ${c.tests} + 1, i * ${c.fan} + k, i FROM generate_series(${from}, ${to}) AS g(i), generate_series(1, ${c.fan}) AS f(k)`,
					`INSERT INTO ${facets} (facet, test) SELECT ${theFacet}, j FROM generate_series(${from}, LEAST(${to}, ${c.tests})) AS g(j)`
				],
				(sql: string) => connection.query(sql, []),
				{ discard: true }
			)
	}
}

/** The items the count counts: each listed item a test references whose title passes the bound, or each where none. */
const expected = (c: PrefixCase): number =>
	Arr.filter(
		Array.from({ length: c.items }, (_, i) => i + 1),
		(i) => listed(i) && (c.above.length === 0 || Arr.some(c.above, (b) => titleOf(i) > b))
	).length

/**
 * One case in its one transaction: the store loaded and stood in the case's pg_class state, then the count run as the
 * reader serves it with no advice in force. It counts the items the rules admit, and each read of Item is looped at
 * most once for each distinct item the facet's tests reference, never once for each reference: the items' keys made
 * distinct before their rows are read and their bound tested.
 */
export const runPrefix = (
	installed: Installed,
	connection: CaseConnection,
	c: PrefixCase,
	k: Case<PrefixFeature>
) =>
	Effect.gen(function* () {
		const session = caseTransaction(connection)
		yield* standIn(session, loaded(connection, installed, c), c.state)
		const read = yield* servedRead(
			installed,
			fullWorldRole(installed, Store, []),
			counted,
			"the facet's items counted"
		)
		const params = {
			facet: theFacet,
			kind: theKind,
			above: Arr.map(c.above, (value) => ({ value }))
		}
		const rows = yield* session.values(read.statement.sql, read.params(params))
		/** A fold over no row is no group: the count of none is no row, which the runtime reads as 0. */
		const found = Arr.match(rows, { onEmpty: () => "0", onNonEmpty: ([row]) => String(row[0]) })
		assert.equal(
			found,
			String(expected(c)),
			`${Formatter.format(c)}: the count counts the items the rules admit\n${read.statement.sql}`
		)
		const plan = yield* unadvisedRun(session, read, params)
		const item = namesOf(installed).tableIdent(Item)
		const reads = Arr.filter(
			[...planNodes(plan)],
			(n) => Option.contains(n.relation, item) && n.nodeType !== "Bitmap Index Scan"
		)
		assert.ok(
			Arr.every(reads, (n) => n.actualLoops <= c.items && scannedRows(n) <= c.items),
			`${Formatter.format(c)}: Item read ${Arr.join(
				Arr.map(reads, (n) => String(n.actualLoops)),
				", "
			)} times (${Arr.join(
				Arr.map(reads, (n) => String(scannedRows(n))),
				", "
			)} rows), past once per distinct referenced item, ${String(c.items)}, of ${String(c.items * c.fan)} references and ${String(c.items * 4)} items of the kind\n${read.statement.sql}\n${outline(plan, 0)}`
		)
		k.note(`its tables ${c.state}`)
		k.note(c.above.length > 0 ? "a bound sent" : "no bound sent")
		k.note(c.tests * 4 < c.items ? "few tests" : "many tests")
	})
