/** What page-walk.test.ts reads: its schema, its windows and one case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, Order, String as Str } from "effect"
import { type PlanNode, planNodes } from "#bench/harness/explain.ts"
import { outline } from "#bench/query/support/plans.ts"
import type { Anchor } from "#compiler/live/index.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4, int8 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { answered, paged } from "#compiler/public/workload.ts"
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

/**
 * Entries of a list, as Timeback's live entries: each of a kind, named by its identifier, at a revision, last updated at
 * a time, at an ordinal, keyed as Timeback's (at, identifier, kind).
 */
const Entry = relation(
	"Entry",
	{ kind: int4, identifier: Identifier, at: int8, updatedAt: int8, ordinal: int8 },
	["at", "identifier", "kind"]
)
const Walks = schema("PageWalk", [Entry], [])

/** One kind's entries updated within a half-open window of times, each with its key and its update time. */
const updatedWithin = () =>
	query(Walks).rule((r) => {
		const { kind, identifier, at, updatedAt } = v(Entry, "entry")
		return r
			.match(Entry, { kind, identifier, at, updatedAt })
			.where(
				Logic.eq(kind, param("kind", int4)),
				Logic.ge(updatedAt, param("from", int8)),
				Logic.lt(updatedAt, param("before", int8))
			)
			.find({ kind, identifier, at, updatedAt })
	})

/** One kind's entries updated within a half-open window of times, each with its ordinal too. */
const updatedWithinOrdinals = () =>
	query(Walks).rule((r) => {
		const { kind, identifier, at, updatedAt, ordinal } = v(Entry, "entry")
		return r
			.match(Entry, { kind, identifier, at, updatedAt, ordinal })
			.where(
				Logic.eq(kind, param("kind", int4)),
				Logic.ge(updatedAt, param("from", int8)),
				Logic.lt(updatedAt, param("before", int8))
			)
			.find({ kind, identifier, at, updatedAt, ordinal })
	})

/**
 * The window in identifier order, Timeback's exporter's: its order's index (kind, identifier, at, ...) bounds no range of
 * updatedAt, so each window walks that index from its anchor, the index holding updatedAt past its order, an Index Only
 * Scan, the window of times a filter of what each entry holds above the walk's fence.
 */
const byIdentifier = updatedWithin().orderBy(["identifier", "asc"], ["at", "asc"])

/**
 * The same window delivering each entry's ordinal, which the walk's index holds no entry of: each row the window keeps
 * reads its ordinal again by a probe at the table's key.
 */
const byIdentifierOrdinals = updatedWithinOrdinals().orderBy(["identifier", "asc"], ["at", "asc"])

/** The window in updatedAt order, whose index (kind, updatedAt, ...) ranges the window: the sibling index. */
const byUpdated = updatedWithin().orderBy(
	["updatedAt", "asc"],
	["identifier", "asc"],
	["at", "asc"]
)

/** The schema installed through its first migration, its reader paging both orders. */
export const walkTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "page walk",
	fixture: Walks,
	programs: {
		byIdentifier: answered(paged(byIdentifier)),
		byIdentifierOrdinals: answered(paged(byIdentifierOrdinals)),
		byUpdated: answered(paged(byUpdated))
	},
	contexts: [],
	label: "page_walk",
	ambient: ordinarySession
})

/**
 * Entries stored, numbered 1 to `entries`: entry g of kind g mod 2, at revision g, its identifier g × 7919 mod 2003
 * written in six digits, a different one for each g (2003 is prime and divides no product of 7919 and a smaller g), its
 * update time g × 104729 mod 1000, spread over the identifier order, its ordinal 1,000,000 + g, seven digits no other
 * value a window delivers writes.
 *
 * @limitKind derived
 * @owner the page walk witness (page-walk.test.ts)
 * @unit rows of Entry
 * @scope one case's load
 * @derivation an entry of the walk's index is some 40 bytes, so a leaf holds some 200: 2,000 entries are some 10
 *   leaves under a root, past one leaf, so a walk and a range of the sibling index read different pages
 */
const entries = 2000

/** Entry g's identifier, update time, kind and ordinal, as the load writes them (`entries`). */
const entryOf = (g: number) => ({
	kind: g % 2,
	identifier: Str.padStart(6, "0")(String((g * 7919) % 2003)),
	at: g,
	updatedAt: (g * 104729) % 1000,
	ordinal: 1_000_000 + g
})

/**
 * What a window reads of an entry: the columns its walk's index holds (`byIdentifier`), or one past them too, its
 * ordinal (`byIdentifierOrdinals`).
 */
type Reads = "the index's columns" | "a column past them"

const readings = [
	"the index's columns",
	"a column past them"
] as const satisfies ReadonlyArray<Reads>

/** A window of update times: a tenth of them, or every one. */
type Width = "a tenth" | "every time"

const widths = ["a tenth", "every time"] as const satisfies ReadonlyArray<Width>

const timesOf: { readonly [W in Width]: { readonly from: number; readonly before: number } } = {
	"a tenth": { from: 300, before: 400 },
	"every time": { from: 0, before: 1000 }
}

/**
 * The planner's effective_cache_size: the cluster's own, or one page, below the table's pages, where the planner prices
 * a walk's heap fetches as reads of their own (costsize.c index_pages_fetched): a host whose cache it states below the
 * table.
 */
type Cache = "the cluster's" | "below the table"

const caches = ["the cluster's", "below the table"] as const satisfies ReadonlyArray<Cache>

/** The kinds the load writes (`entryOf`): g mod 2. */
const kinds = [0, 1] as const

/**
 * A window's size: a few rows, and more than one leaf's worth of the window's entries past an anchor.
 *
 * @limitKind derived
 * @owner the page walk witness (page-walk.test.ts)
 * @unit rows of a window
 * @scope one case's paging
 * @derivation a tenth of a kind's 1,000 entries is some 100, so 3 rows a window pages it in some 34 windows, many past
 *   an anchor, and 17 in some 6
 */
const sizes = [3, 17] as const

/** The windows read so far, the anchor of the next, and whether the last came back short of its size. */
interface Paging {
	readonly anchor: Anchor
	readonly runs: ReadonlyArray<Run>
	readonly ended: boolean
}

/** No window read yet, the first's anchor the order's first row. */
const unpaged: Paging = { anchor: { kind: "start" }, runs: [], ended: false }

/**
 * A case: the kind, its window, what it reads of each entry, its page size, the table's pg_class state and the planner's
 * cache.
 */
interface WalkCase {
	readonly kind: (typeof kinds)[number]
	readonly width: Width
	readonly reads: Reads
	readonly size: (typeof sizes)[number]
	readonly state: PgClassState
	readonly cache: Cache
}

export const walkGen: Gen<WalkCase> = (s) => ({
	kind: s.draw(element(kinds)),
	width: s.draw(element(widths)),
	reads: s.draw(element(readings)),
	size: s.draw(element(sizes)),
	state: s.draw(element(pgClassStates)),
	cache: s.draw(element(caches))
})

export type WalkFeature =
	| `${Width} window`
	| `reading ${Reads}`
	| `with every table ${PgClassState}`
	| `under ${Cache} cache`

/**
 * The states whose plan is a cost, not a proof, each planned as a sort of the kind's rows where the planner counts
 * them few, its rows the windows' all the same; the walk is proved where the statistics state the table as it stands,
 * `analyzed` and `large`, under the cluster's cache. A share of the walk, the tenth of its rows a LIMIT of a parameter
 * asks (planner.c preprocess_limit), costs more than a sort of the rows the planner counts at the kind where it counts
 * them few:
 * - `never vacuumed`: no statistics state the kind's share, and PostgreSQL prices `kind = $1` at half a percent of the
 *   rows (selfuncs.c DEFAULT_EQ_SEL); measured, the table walks from some 300,000 rows, and autovacuum's ANALYZE states
 *   the share;
 * - `skewed`: statistics of its first hundredth, which count the kind's rows a hundredth of them;
 * - `counted empty`: pg_class counts no row on the table's pages, every path about one row (test/support/advice.ts
 *   PgClassState);
 * - a cache below the table, which prices each heap page the walk fetches as a read of its own (costsize.c
 *   index_pages_fetched, Mackert and Lohman), so a scan of the heap and a sort cost less than a share of the walk.
 */
const priced = (c: WalkCase): boolean =>
	(c.state !== "analyzed" && c.state !== "large") || c.cache === "below the table"

/** Whether a plan sorts. */
const sorts = (plan: PlanNode): boolean =>
	Arr.some([...planNodes(plan)], (n) => n.nodeType === "Sort" || n.nodeType === "Incremental Sort")

/**
 * The scans of the table `table` names, unquoted, in a plan, each the walk's (`walks`) or a probe's: a scan under the
 * inner side of a Nested Loop (its child whose parent relationship is Inner), read once per row its outer side yields, as
 * the probe of each row the window keeps is (sql/ast.ts FromSource `probe`); any other scan the walk's.
 */
const scanRoles = (
	plan: PlanNode,
	table: string
): ReadonlyArray<{ readonly scan: PlanNode; readonly walks: boolean }> => {
	const under = (
		n: PlanNode,
		inner: boolean
	): ReadonlyArray<{ scan: PlanNode; walks: boolean }> => [
		...(Option.contains(n.relation, table) ? [{ scan: n, walks: !inner }] : []),
		...Arr.flatMap(n.children, (child) =>
			under(
				child,
				inner ||
					(n.nodeType === "Nested Loop" && Option.contains(child.parentRelationship, "Inner"))
			)
		)
	]
	return under(plan, false)
}

/** Whether a condition a node prints reads the column `column`, unquoted. */
const readsColumn = (condition: Option.Option<string>, column: string): boolean =>
	Option.exists(condition, (text) => Str.includes(column)(text))

/**
 * One case in its one transaction on `clone`, rolled back at its end: the entries stored and stood in the case's
 * pg_class state (standIn), the planner's cache set, and the window paged through from its first row, each window past
 * the last one's last row (an `after` anchor), as the exporter reads it. Its rows, window after window, are the kind's
 * entries within the window of times in identifier order, each once, each row with its own entry's ordinal where the
 * window reads it; and each window's generic plan with no advice in force (an installation whose planAdvice is
 * "absent"), the first's and the one past an anchor, in every state: tests the times in a filter above the walk, no
 * index condition of any scan of the table reading them, and reads the table again at its key at most once for each of
 * the window's k rows, none where the walk's index holds every column the window reads; and, but in a priced state
 * (`priced`), whose plan is a cost, sorts nothing and walks the index whose keys lead with the kind and the identifier
 * by an Index Only Scan.
 */
export const runWalk = (
	installed: Installed,
	clone: RolledBack<unknown>,
	c: WalkCase,
	k: Case<WalkFeature>
) =>
	Effect.gen(function* () {
		const { connection } = clone
		const session = caseTransaction(connection)
		const names = namesOf(installed)
		const table = names.table(Entry)
		const column = (field: "kind" | "identifier" | "at" | "updatedAt" | "ordinal") =>
			names.column(Entry, field)
		yield* standIn(
			session,
			{
				tables: [table],
				units: entries,
				load: (from, to) =>
					Effect.asVoid(
						connection.query(
							`INSERT INTO ${table} (${column("kind")}, ${column("identifier")}, ${column("at")}, ${column("updatedAt")}, ${column("ordinal")}) ` +
								`SELECT g % 2, pg_catalog.lpad(((g::pg_catalog.int8 * 7919) % 2003)::pg_catalog.text, 6, '0'), g, (g::pg_catalog.int8 * 104729) % 1000, 1000000 + g ` +
								`FROM generate_series(${String(from)}, ${String(to)}) AS g`,
							[]
						)
					)
			},
			c.state
		)
		if (c.cache === "below the table") {
			yield* connection.query("SET LOCAL effective_cache_size = 1", [])
		}
		const role = fullWorldRole(installed, Walks, [])
		const page = yield* c.reads === "the index's columns"
			? servedPageRead(installed, role, byIdentifier, "the window in identifier order")
			: servedPageRead(
					installed,
					role,
					byIdentifierOrdinals,
					"the window in identifier order with ordinals"
				)
		const codes = names.installation.names.codes
		const times = timesOf[c.width]
		const params = { kind: c.kind, from: BigInt(times.from), before: BigInt(times.before) }
		const expected = Arr.map(
			Arr.sort(
				Arr.filter(
					Arr.map(Arr.range(1, entries), entryOf),
					(e) => e.kind === c.kind && e.updatedAt >= times.from && e.updatedAt < times.before
				),
				Order.mapInput(Order.String, (e: ReturnType<typeof entryOf>) => e.identifier)
			),
			(e) => `${e.identifier}@${String(e.at)}`
		)
		/**
		 * The windows from the first row, each past the last one's last row, until one comes back short of its size: at most
		 * one more than the windows the expected rows fill.
		 */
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
		const windows = paging.runs
		const delivered = Arr.flatMap(windows, (w) =>
			Arr.map(w.keys, (key) => `${String(key[0])}@${String(key[1])}`)
		)
		assert.deepEqual(
			delivered,
			expected,
			`${Formatter.format(c)}: the windows deliver the kind's entries within the times in identifier order, each once`
		)
		const position = Math.floor(expected.length / 2)
		const positioned = yield* runWindow(
			page.runtime,
			connection,
			params,
			codes,
			{ kind: "at", position },
			c.size
		)
		assert.deepEqual(
			Arr.map(positioned.keys, (key) => `${String(key[0])}@${String(key[1])}`),
			expected.slice(position, position + c.size),
			`${Formatter.format(c)}: the window at the position halfway in delivers the entries there`
		)
		const unquoted = Str.replaceAll('"', "")(Arr.lastNonEmpty(Str.split(".")(table)))
		const walkIndexes = yield* connection.queryValues(
			"SELECT c.relname::pg_catalog.text FROM pg_catalog.pg_index AS i JOIN pg_catalog.pg_class AS c ON c.oid = i.indexrelid " +
				`WHERE i.indrelid = '${table}'::pg_catalog.regclass ` +
				"AND pg_catalog.pg_get_indexdef(i.indexrelid, 1, true) = $1 AND pg_catalog.pg_get_indexdef(i.indexrelid, 2, true) = $2",
			[Str.replaceAll('"', "")(column("kind")), Str.replaceAll('"', "")(column("identifier"))]
		)
		const found = walkIndexes[0]?.[0]
		const walkIndex =
			typeof found === "string" ? found : assert.fail("the walk's index (kind, identifier, ...)")
		if (c.reads === "a column past them") {
			const ordinals = new Map(
				Arr.map(Arr.range(1, entries), (g) => [entryOf(g).identifier, String(entryOf(g).ordinal)])
			)
			assert.ok(
				Arr.every(
					Arr.flatMap(windows, (w) => Arr.flatten(w.runs)),
					(row) => {
						const identifier = row.find((cell) => cell.length === 6)
						return (
							identifier !== undefined &&
							row.find((cell) => cell.length === 7) === ordinals.get(identifier)
						)
					}
				),
				`${Formatter.format(c)}: each row the windows deliver holds its own entry's ordinal, read again at its key`
			)
		}
		const updated = Str.replaceAll('"', "")(column("updatedAt"))
		for (const w of [windows[0], windows[1]]) {
			if (w === undefined) {
				continue
			}
			const plan = yield* unadvisedExplain(session, w.sql, textsOfParams(w.params))
			const shown = `${w.sql}\n${outline(plan, 0)}`
			const roles = scanRoles(plan, unquoted)
			assert.ok(
				Arr.every(
					roles,
					({ scan }) =>
						!readsColumn(scan.indexCond, updated) && !readsColumn(scan.recheckCond, updated)
				) && Arr.some([...planNodes(plan)], (n) => readsColumn(n.filter, updated)),
				`${Formatter.format(c)}: no index of the table ranges the window's times, a filter above the walk tests them\n${shown}`
			)
			const probes = Arr.filter(roles, (r) => !r.walks)
			assert.ok(
				c.reads === "the index's columns"
					? probes.length === 0
					: Arr.reduce(probes, 0, (sum, r) => sum + r.scan.actualLoops) <= c.size,
				`${Formatter.format(c)}: the window reads again at its key at most its ${String(c.size)} rows, once each\n${shown}`
			)
			if (priced(c)) {
				continue
			}
			assert.ok(!sorts(plan), `${Formatter.format(c)}: the window sorts no rows\n${shown}`)
			assert.deepEqual(
				Arr.map(
					Arr.filter(roles, (r) => r.walks),
					({ scan }) => ({ type: scan.nodeType, index: Option.getOrElse(scan.index, () => "none") })
				),
				[{ type: "Index Only Scan", index: walkIndex }],
				`${Formatter.format(c)}: the window walks the index of its order, reading each entry from the index alone\n${shown}`
			)
		}
		k.note(`${c.width} window`)
		k.note(`reading ${c.reads}`)
		k.note(`with every table ${c.state}`)
		k.note(`under ${c.cache} cache`)
	})
