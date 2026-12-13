/** What held-row.test.ts reads: the schema, its template, the space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import { planNodes, scannedRows } from "#bench/harness/explain.ts"
import type { BenchSession } from "#bench/harness/session.ts"
import { outline } from "#bench/query/support/plans.ts"
import { Logic } from "#compiler/public/compute.ts"
import { closedId, int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
import { answered, paged } from "#compiler/public/workload.ts"
import { runWindow } from "#test/pg/lower-shapes/page-keys.fixtures.ts"
import {
	caseTransaction,
	fullWorldRole,
	type PgClassState,
	pgClassStates,
	servedPageRead,
	standIn,
	type StateLoad,
	unadvisedExplain
} from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { RolledBack } from "#test/support/substrate/substrate.ts"
import { paramInputText } from "#test/support/wire.ts"

/** The kinds of key: a closed code. */
const Kind = closed.ordered("Kind", ["item", "test"])

/** Each key of a kind: its title and its number, keyed by its id and kind (Timeback's LiveEntry). */
const Doc = relation("Doc", { id: int4, kind: closedId(Kind), title: int4, n: int4 }, [
	"id",
	"kind"
])

/**
 * Each facet of a key, keyed under its facet so a facet's keys are one range in id order (Timeback's LiveFacet): no
 * containment holds it in Doc, so a facet's key may hold no Doc row.
 */
const Facet = relation("Facet", { facet: int4, kind: closedId(Kind), id: int4 }, [
	"facet",
	"kind",
	"id"
])

const Store = schema("HeldRow", [Kind, Doc, Facet], [])

const kind = param("kind", closedId(Kind))
const facet = param("facet", int4)
const bound = { value: int4 } as const

/**
 * Each key a required clause fails (Timeback's allFails): its number under a `below` bound, or its title above a
 * `ceiling`, each arm reading the key's Doc row.
 */
const fails = query(Store)
	.rule((r) => {
		const below = r.relation("below", bound)
		const b = v(below, "below")
		const e = v(Doc, "low")
		return r
			.match(below, { value: b.value })
			.match(Doc, { id: e.id, kind, n: e.n })
			.where(Logic.lt(e.n, b.value))
			.find({ id: e.id })
	})
	.rule((r) => {
		const ceiling = r.relation("ceiling", bound)
		const b = v(ceiling, "ceiling")
		const e = v(Doc, "high")
		return r
			.match(ceiling, { value: b.value })
			.match(Doc, { id: e.id, kind, title: e.title })
			.where(Logic.gt(e.title, b.value))
			.find({ id: e.id })
	})

/** Each key an alternative clause holds of (Timeback's anyHolds): its title one of `equal`'s, read at its Doc row. */
const holds = query(Store).rule((r) => {
	const equal = r.relation("equal", bound)
	const b = v(equal, "equal")
	const e = v(Doc, "held")
	return r
		.match(equal, { value: b.value })
		.match(Doc, { id: e.id, kind, title: e.title })
		.where(Logic.eq(e.title, b.value))
		.find({ id: e.id })
})

/**
 * A facet's keys of the kind, by id, that no required clause fails and some alternative holds of, or every key where the
 * call sends no alternative (Timeback's filterFacet<Sort><Dir>): each key tested by two existence tests, each reading
 * the key's Doc row in every arm.
 */
const heldPage = query(Store)
	.rule((r) => {
		const equal = r.relation("equal", bound)
		const failing = fails.bind({
			below: r.relation("below", bound),
			ceiling: r.relation("ceiling", bound),
			kind
		})
		const held = holds.bind({ equal, kind })
		const { id } = v(Facet, "faceted")
		return r
			.match(Facet, { facet, id, kind })
			.where(
				Logic.and([
					r.not(failing, { id }),
					Logic.or([r.exists(held, { id }), Logic.not(r.exists(equal, {}))])
				])
			)
			.find({ id })
	})
	.orderBy(["id", "asc"])

/** The schema installed through its first migration as `grizzle generate` drafts and serves it, paging `heldPage`. */
export const heldRowTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "held row",
	fixture: Store,
	programs: { heldPage: answered(paged(heldPage)) },
	contexts: [],
	label: "held_row",
	ambient: ordinarySession
})

/**
 * A rule mix (the call's clauses) and a pg_class state: a `below` bound or none, a `ceiling` or none, and a list of
 * alternative titles or none, over 2,000 keys of one facet, every seventh holding no Doc row.
 */
interface Mix {
	readonly state: PgClassState
	readonly below: ReadonlyArray<number>
	readonly ceiling: ReadonlyArray<number>
	readonly equal: ReadonlyArray<number>
}

export const mixGen: Gen<Mix> = (s) => ({
	state: s.draw(element<PgClassState>(pgClassStates)),
	below: s.draw(element([[], [s.draw(int(0, 40))]] as const)),
	ceiling: s.draw(element([[], [s.draw(int(10, 50))]] as const)),
	equal: s.draw(
		element([[], [s.draw(int(0, 49))], [s.draw(int(0, 49)), s.draw(int(0, 49))]] as const)
	)
})

export type HeldRowFeature =
	| `with every table ${PgClassState}`
	| "a required clause sent"
	| "an alternative sent"
	| "no clause sent"

/** The keys of the facet, the rows a window takes, and the facet the page reads. */
const keys = 2000
const size = 10
const theFacet = 3

/** Whether key i holds a Doc row: every seventh holds none, a facet of a key the store no longer lists. */
const listed = (i: number): boolean => i % 7 !== 0

/** Key i's Doc row: title i % 50, number i % 41. */
const titleOf = (i: number): number => i % 50
const numberOf = (i: number): number => i % 41

/** Every key of the facet, of the kind item (code 0); and each listed key's Doc row. */
const loaded = (session: BenchSession, installed: Installed): StateLoad => {
	const names = namesOf(installed)
	const docs = names.table(Doc)
	const facets = names.table(Facet)
	return {
		tables: [docs, facets],
		units: keys,
		load: (from, to) =>
			session
				.values(
					`INSERT INTO ${docs} (id, kind, title, n) SELECT i, 0, i % 50, i % 41 FROM generate_series(${from}, ${to}) AS g(i) WHERE i % 7 <> 0`,
					[]
				)
				.pipe(
					Effect.andThen(
						session.values(
							`INSERT INTO ${facets} (facet, kind, id) SELECT ${theFacet}, 0, i FROM generate_series(${from}, ${to}) AS g(i)`,
							[]
						)
					),
					Effect.asVoid
				)
	}
}

/** The keys the page holds under a mix, by id: the rows its rules admit, a key of no Doc row failing no clause. */
const expected = (m: Mix): ReadonlyArray<number> =>
	Arr.filter(
		Array.from({ length: keys }, (_, i) => i + 1),
		(i) => {
			const failed =
				listed(i) &&
				(Arr.some(m.below, (b) => numberOf(i) < b) || Arr.some(m.ceiling, (c) => titleOf(i) > c))
			const held = listed(i) && Arr.contains(m.equal, titleOf(i))
			return !failed && (held || m.equal.length === 0)
		}
	)

/**
 * The nodes of a set operation's rows: the Append of its arms, and the Sort and Unique (or SetOp) that make them a set.
 * A test of a walked row runs one where its arms stand as sub-selects (a Result an arm, of no FROM item); a statement
 * runs one once, a test none.
 */
const setOperationNodes: ReadonlyArray<string> = [
	"Append",
	"Merge Append",
	"Sort",
	"Unique",
	"SetOp"
]

/**
 * One case in its one transaction: the keys stored, every table stood in the case's pg_class state, then the page's
 * first window read as the reader serves it. The window holds the first ten keys the rules admit, a key of no Doc row
 * among them where no alternative is sent (`expected`); and its plan with no advice in force reads Doc at most twice
 * for each facet row it walks, once a test: each node of Doc looped at most once a walked row, and at most two such
 * nodes; and runs no set operation more than once (`setOperationNodes`), each arm an expression of the held row.
 */
export const runHeldRow = (
	installed: Installed,
	clone: RolledBack<unknown>,
	m: Mix,
	k: Case<HeldRowFeature>
) =>
	Effect.gen(function* () {
		const { connection } = clone
		const session = caseTransaction(connection)
		yield* standIn(session, loaded(session, installed), m.state)
		const page = yield* servedPageRead(
			installed,
			fullWorldRole(installed, Store, []),
			heldPage,
			"the facet's keys the rules admit"
		)
		const codes = namesOf(installed).installation.names.codes
		const params = {
			kind: "item",
			facet: theFacet,
			below: Arr.map(m.below, (value) => ({ value })),
			ceiling: Arr.map(m.ceiling, (value) => ({ value })),
			equal: Arr.map(m.equal, (value) => ({ value }))
		}
		const window = yield* runWindow(
			page.runtime,
			connection,
			params,
			codes,
			{ kind: "start" },
			size
		)
		assert.deepEqual(
			Arr.map(window.keys, (key) => String(key[0])),
			Arr.map(Arr.take(expected(m), size), String),
			`${Formatter.format(m)}: the window holds the first keys the rules admit\n${window.sql}`
		)
		const plan = yield* unadvisedExplain(
			session,
			window.sql,
			Arr.map(window.params, paramInputText)
		)
		const nodes = [...planNodes(plan)]
		const docs = namesOf(installed).tableIdent(Doc)
		const facets = namesOf(installed).tableIdent(Facet)
		const walked = Arr.reduce(
			Arr.filter(nodes, (n) => Option.contains(n.relation, facets)),
			0,
			(sum, n) => sum + scannedRows(n)
		)
		const reads = Arr.filter(nodes, (n) => Option.contains(n.relation, docs) && n.actualLoops > 1)
		assert.ok(
			reads.length <= 2 && Arr.every(reads, (n) => n.actualLoops <= walked),
			`${Formatter.format(m)}: Doc read ${String(reads.length)} times a walked facet row (at most 2, one a test), over ${String(walked)} walked rows\n${window.sql}\n${outline(plan, 0)}`
		)
		const perRow = Arr.filter(
			nodes,
			(n) => setOperationNodes.includes(n.nodeType) && n.actualLoops > 1
		)
		assert.deepEqual(
			Arr.map(perRow, (n) => `${n.nodeType} loops=${String(n.actualLoops)}`),
			[],
			`${Formatter.format(m)}: no set operation runs a walked row, each arm of a test an expression of the held row\n${window.sql}\n${outline(plan, 0)}`
		)
		k.note(`with every table ${m.state}`)
		k.note(
			m.below.length + m.ceiling.length > 0
				? "a required clause sent"
				: m.equal.length > 0
					? "an alternative sent"
					: "no clause sent"
		)
		if (m.equal.length > 0) {
			k.note("an alternative sent")
		}
	})
