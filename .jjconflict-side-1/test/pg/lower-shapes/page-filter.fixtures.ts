/** What page-filter.test.ts reads: its schema, its two filtered pages and one case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, Order, String as Str } from "effect"
import { type PlanNode, planNodes, scannedRows } from "#bench/harness/explain.ts"
import { outline } from "#bench/query/support/plans.ts"
import type { Anchor } from "#compiler/live/index.ts"
import { Logic, Text } from "#compiler/public/compute.ts"
import { int4, int8 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { answered, paged } from "#compiler/public/workload.ts"
import { AdmittedCallPattern } from "#compiler/scalar/regex/admit.ts"
import { type Run, runWindow } from "#test/pg/lower-shapes/page-keys.fixtures.ts"
import {
	caseTransaction,
	fullWorldRole,
	type PgClassState,
	pgClassStates,
	servedPageRead,
	standIn,
	unadvisedExplain
} from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { RolledBack } from "#test/support/substrate/substrate.ts"
import { textsOfParams } from "#test/support/wire.ts"

const Identifier = str.and(str.bytes(64), str.regex("^.+$", "su"))

/** Entries of a list, as Timeback's live entries: each of a kind, at a revision, last updated at a time. */
const Entry = relation("Entry", { kind: int4, identifier: Identifier, at: int8, updatedAt: int8 }, [
	"at",
	"identifier",
	"kind"
])

/** Each entry's metadata, a value at a path, as Timeback's metadata strings: the per-key filter's other relation. */
const Meta = relation("Meta", { identifier: Identifier, path: int4, value: int4 }, [
	"identifier",
	"path",
	"value"
])

const Filters = schema("PageFilter", [Entry, Meta], [])

/** The entries holding a value at a path, both the call's: Timeback's `metadata.<path>=` clause. */
const holding = query(Filters).rule((r) => {
	const { identifier } = v(Meta, "held")
	return r
		.match(Meta, { identifier, path: param("path", int4), value: param("value", int4) })
		.find({ identifier })
})

/** The order every page states: the latest update first, Timeback's filterUpdatedAtDesc. */
const latestFirst = [
	["updatedAt", "desc"],
	["identifier", "desc"],
	["at", "desc"]
] as const

/** One kind's entries holding the value, each tested by an existence test of its key: S3's shape. */
const byMeta = query(Filters)
	.rule((r) => {
		const { kind, identifier, at, updatedAt } = v(Entry, "entry")
		return r
			.match(Entry, { kind, identifier, at, updatedAt })
			.where(
				Logic.eq(kind, param("kind", int4)),
				r.exists(holding.bind({ path: param("path", int4), value: param("value", int4) }), {
					identifier
				})
			)
			.find({ kind, identifier, at, updatedAt })
	})
	.orderBy(...latestFirst)

/** One kind's entries whose identifier matches the call's pattern, a filter of each entry's own row: the `~` rules. */
const byPattern = query(Filters)
	.rule((r) => {
		const { kind, identifier, at, updatedAt } = v(Entry, "entry")
		return r
			.match(Entry, { kind, identifier, at, updatedAt })
			.where(
				Logic.eq(kind, param("kind", int4)),
				Text.matches(identifier, Text.patternParam("pattern", "su"))
			)
			.find({ kind, identifier, at, updatedAt })
	})
	.orderBy(...latestFirst)

/** The schema installed through its first migration, its reader paging both filters. */
export const filterTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "page filter",
	fixture: Filters,
	programs: { byMeta: answered(paged(byMeta)), byPattern: answered(paged(byPattern)) },
	contexts: [],
	label: "page_filter",
	ambient: ordinarySession
})

/**
 * Entries stored, numbered 1 to `entries`, as page-walk's: entry g of kind g mod 2, at revision g, its identifier g ×
 * 7919 mod 2003 in six digits, its update time g × 104729 mod 1000; and its one metadata value, at path 1, its update
 * time mod 3, so a third of the entries, every third update time, hold each value.
 *
 * @limitKind derived
 * @owner the page filter witness (page-filter.test.ts)
 * @unit rows of Entry
 * @scope one case's load
 * @derivation page-walk's (page-walk.fixtures.ts `entries`): some 10 leaves of the walk's index under a root
 */
const entries = 2000

/** Entry g as the load writes it (`entries`), its metadata value its update time mod 3. */
const entryOf = (g: number) => {
	const updatedAt = (g * 104729) % 1000
	const identifier = Str.padStart(6, "0")(String((g * 7919) % 2003))
	return { kind: g % 2, identifier, at: g, updatedAt, value: updatedAt % 3 }
}

/** The filters: a value's existence test, or a pattern of the identifier's own. */
type Filter = "an existence test" | "an own pattern"

const filters = ["an existence test", "an own pattern"] as const satisfies ReadonlyArray<Filter>

/**
 * The identifiers the pattern keeps: those ending in 0, 3 or 6, some three in ten of them.
 *
 * @limitKind derived
 * @owner the page filter witness (page-filter.test.ts)
 * @unit a pattern
 * @scope every case of an own pattern
 * @derivation a share near the existence test's third, so both filters read some three entries a row kept
 */
const pattern = "[036]$"

/** The pattern as a call's read admits it (AdmittedCallPattern), the value its parameter encodes. */
const admittedPattern = (): AdmittedCallPattern => {
	const admitted = AdmittedCallPattern.admit(pattern, "su")
	return admitted.ok ? admitted.value : assert.fail(`the pattern ${pattern} is admitted`)
}

/** Whether entry `e` passes filter `f`. */
const passes = (f: Filter, e: ReturnType<typeof entryOf>): boolean =>
	f === "an existence test"
		? e.value === 0
		: Arr.some(["0", "3", "6"], (digit) => Str.endsWith(digit)(e.identifier))

const kinds = [0, 1] as const

/**
 * A window's size.
 *
 * @limitKind derived
 * @owner the page filter witness (page-filter.test.ts)
 * @unit rows of a window
 * @scope one case's paging
 * @derivation a kind's some 330 kept entries paged 5 at a time are some 66 windows, 25 some 14
 */
const sizes = [5, 25] as const

interface FilterCase {
	readonly filter: Filter
	readonly kind: (typeof kinds)[number]
	readonly size: (typeof sizes)[number]
	readonly state: PgClassState
}

export const filterGen: Gen<FilterCase> = (s) => ({
	filter: s.draw(element(filters)),
	kind: s.draw(element(kinds)),
	size: s.draw(element(sizes)),
	state: s.draw(element(pgClassStates))
})

export type FilterFeature =
	| `${Filter} filter`
	| `with every table ${PgClassState}`
	| "a window past an anchor"

/**
 * The states whose plan is a cost, not a proof: no statistics (`never vacuumed`) or statistics of a first hundredth
 * (`skewed`), where the planner counts the kind's rows few, so a sort of them costs less than the tenth of the walk a
 * LIMIT of a parameter asks (planner.c preprocess_limit). Measured, both plan the fenced read as a sort of the kind.
 * Their plans are recorded, never held, until a walk of one descent a row closes them by construction. A table counted
 * empty walks fenced, where unfenced it scanned the kind and sorted: its filter's cost beside the walk priced the walk
 * past a sort of the one row counted.
 */
const priced = (c: FilterCase): boolean => c.state === "never vacuumed" || c.state === "skewed"

interface Paging {
	readonly anchor: Anchor
	readonly runs: ReadonlyArray<Run>
	readonly ended: boolean
}

const unpaged: Paging = { anchor: { kind: "start" }, runs: [], ended: false }

/** Whether a plan sorts. */
const sorts = (plan: PlanNode): boolean =>
	Arr.some([...planNodes(plan)], (n) => n.nodeType === "Sort" || n.nodeType === "Incremental Sort")

/**
 * The most entries one window's walk reads: a third of the entries pass either filter, each run of failing ones at most
 * a few update times long, so k rows kept are read among some 3 × (k + 1) entries, twice that for the ties of an update
 * time, from the window's anchor.
 *
 * @limitKind derived
 * @owner the page filter witness (page-filter.test.ts)
 * @unit entries of the walk's index
 * @scope one window
 * @derivation the rows a walk reads for k survivors at a pass share of a third, k ÷ (1/3), with a factor 2 for the
 *   update times two entries of a kind share
 */
const walkBound = (size: number): number => 2 * 3 * (size + 1)

/**
 * One case in its one transaction on `clone`, rolled back at its end: the entries and their metadata stored and stood in
 * the case's pg_class state, and the filtered page paged through from its first row, each window past the last's last
 * row. Its rows are the kind's entries the filter keeps in the order, each once; and each window's generic plan with no
 * advice, outside the priced states, scans the entries by one ordered Index Scan of the order's index, sorts nothing,
 * and reads at most `walkBound` entries.
 */
export const runFilter = (
	installed: Installed,
	clone: RolledBack<unknown>,
	c: FilterCase,
	k: Case<FilterFeature>
) =>
	Effect.gen(function* () {
		const { connection } = clone
		const session = caseTransaction(connection)
		const names = namesOf(installed)
		const table = names.table(Entry)
		const meta = names.table(Meta)
		const column = (field: "kind" | "identifier" | "at" | "updatedAt") => names.column(Entry, field)
		const metaColumn = (field: "identifier" | "path" | "value") => names.column(Meta, field)
		yield* standIn(
			session,
			{
				tables: [table, meta],
				units: entries,
				load: (from, to) =>
					Effect.andThen(
						connection.query(
							`INSERT INTO ${table} (${column("kind")}, ${column("identifier")}, ${column("at")}, ${column("updatedAt")}) ` +
								`SELECT g % 2, pg_catalog.lpad(((g::pg_catalog.int8 * 7919) % 2003)::pg_catalog.text, 6, '0'), g, (g::pg_catalog.int8 * 104729) % 1000 ` +
								`FROM generate_series(${String(from)}, ${String(to)}) AS g`,
							[]
						),
						connection.query(
							`INSERT INTO ${meta} (${metaColumn("identifier")}, ${metaColumn("path")}, ${metaColumn("value")}) ` +
								`SELECT pg_catalog.lpad(((g::pg_catalog.int8 * 7919) % 2003)::pg_catalog.text, 6, '0'), 1, ((g::pg_catalog.int8 * 104729) % 1000) % 3 ` +
								`FROM generate_series(${String(from)}, ${String(to)}) AS g`,
							[]
						)
					).pipe(Effect.asVoid)
			},
			c.state
		)
		const page = yield* servedPageRead(
			installed,
			fullWorldRole(installed, Filters, []),
			c.filter === "an existence test" ? byMeta : byPattern,
			`the page filtered by ${c.filter}`
		)
		const codes = names.installation.names.codes
		const params =
			c.filter === "an existence test"
				? { kind: c.kind, path: 1, value: 0 }
				: { kind: c.kind, pattern: admittedPattern() }
		const latest = Order.flip(
			Order.combine(
				Order.mapInput(Order.Number, (e: ReturnType<typeof entryOf>) => e.updatedAt),
				Order.combine(
					Order.mapInput(Order.String, (e: ReturnType<typeof entryOf>) => e.identifier),
					Order.mapInput(Order.Number, (e: ReturnType<typeof entryOf>) => e.at)
				)
			)
		)
		const expected = Arr.map(
			Arr.sort(
				Arr.filter(
					Arr.map(Arr.range(1, entries), entryOf),
					(e) => e.kind === c.kind && passes(c.filter, e)
				),
				latest
			),
			(e) => `${String(e.updatedAt)}|${e.identifier}@${String(e.at)}`
		)
		const paging = yield* Effect.reduce(
			Array.from({ length: Math.ceil(expected.length / c.size) + 1 }, (_, at) => at),
			() => unpaged,
			(at) =>
				at.ended
					? Effect.succeed(at)
					: Effect.map(
							runWindow(page.runtime, connection, params, codes, at.anchor, c.size),
							(run): Paging => {
								const last = run.keys.at(-1)
								return last === undefined || run.keys.length < c.size
									? { anchor: at.anchor, runs: [...at.runs, run], ended: true }
									: { anchor: { kind: "after", key: last }, runs: [...at.runs, run], ended: false }
							}
						)
		)
		assert.ok(paging.ended, `${Formatter.format(c)}: the windows end`)
		assert.deepEqual(
			Arr.flatMap(paging.runs, (w) =>
				Arr.map(w.keys, (key) => `${String(key[0])}|${String(key[1])}@${String(key[2])}`)
			),
			expected,
			`${Formatter.format(c)}: the windows deliver the kind's kept entries latest first, each once`
		)
		const unquoted = Str.replaceAll('"', "")(Arr.lastNonEmpty(Str.split(".")(table)))
		const orderIndexes = yield* connection.queryValues(
			"SELECT c.relname::pg_catalog.text FROM pg_catalog.pg_index AS i JOIN pg_catalog.pg_class AS c ON c.oid = i.indexrelid " +
				`WHERE i.indrelid = '${table}'::pg_catalog.regclass ` +
				"AND pg_catalog.pg_get_indexdef(i.indexrelid, 1, true) = $1 AND pg_catalog.pg_get_indexdef(i.indexrelid, 2, true) = $2",
			[Str.replaceAll('"', "")(column("kind")), Str.replaceAll('"', "")(column("updatedAt"))]
		)
		const found = orderIndexes[0]?.[0]
		const orderIndex =
			typeof found === "string" ? found : assert.fail("the order's index (kind, updatedAt, ...)")
		for (const w of [paging.runs[0], paging.runs[1]]) {
			if (w === undefined) {
				continue
			}
			const plan = yield* unadvisedExplain(session, w.sql, textsOfParams(w.params))
			const shown = `${w.sql}\n${outline(plan, 0)}`
			if (priced(c)) {
				continue
			}
			const scans = Arr.filter([...planNodes(plan)], (n) => Option.contains(n.relation, unquoted))
			assert.ok(!sorts(plan), `${Formatter.format(c)}: the window sorts no rows\n${shown}`)
			assert.deepEqual(
				Arr.map(scans, (n) => ({
					walks: n.nodeType === "Index Scan" || n.nodeType === "Index Only Scan",
					index: Option.getOrElse(n.index, () => "none")
				})),
				[{ walks: true, index: orderIndex }],
				`${Formatter.format(c)}: the window walks its order's index\n${shown}`
			)
			const read = Arr.reduce(scans, 0, (sum, n) => sum + scannedRows(n))
			assert.ok(
				read <= walkBound(c.size),
				`${Formatter.format(c)}: the window's walk read ${String(read)} entries, past ${String(walkBound(c.size))}\n${shown}`
			)
		}
		if (paging.runs.length > 1) {
			k.note("a window past an anchor")
		}
		k.note(`${c.filter} filter`)
		k.note(`with every table ${c.state}`)
	})
