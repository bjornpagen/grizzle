/** What key-led-probe.test.ts reads: the schema, its template, the space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, String as Strings } from "effect"
import { loopRows, pagesOf, type PlanNode, planNodes, scannedRows } from "#bench/harness/explain.ts"
import type { BenchSession } from "#bench/harness/session.ts"
import { outline } from "#bench/query/support/plans.ts"
import { Logic, Text } from "#compiler/public/compute.ts"
import { closedId, int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { answered, paged } from "#compiler/public/workload.ts"
import { runWindow } from "#test/pg/lower-shapes/page-keys.fixtures.ts"
import {
	caseTransaction,
	fullWorldRole,
	type PgClassState,
	pgClassStates,
	unadvisedPageRead,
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

/**
 * The pages one probe planned once may read where it reads its table whole instead: PostgreSQL 19 prices a sequential
 * scan below a descent of the key's index only where the table holds at most this many pages (costsize.c
 * cost_seqscan against cost_index's two random pages), so such a scan of a table counted empty or analysed small is one
 * probe's cost.
 *
 * @limitKind derived
 * @owner test/pg/lower-shapes/key-led-probe.test.ts
 * @unit pages of a scan's one loop
 * @scope each sequential scan of Str a key's test makes
 * @derivation seq_page_cost 1 per page against cost_index's 2 × random_page_cost 4 = 8 at the defaults
 */
const onePage = 8

/** The kinds of key, as Timeback's document roots: each id of the case is a key of every kind. */
const kindNames = ["item", "test"] as const

/** The kinds of key: a closed code, as Timeback's document roots. */
const Kind = closed.ordered("Kind", kindNames)

/** Each live key of a kind at its current change, as Timeback's LiveEntry holds a key and its metadataSeq. */
const Live = relation("Live", { id: int4, kind: closedId(Kind), at: int4, seq: int4 }, [
	"id",
	"kind"
])

/**
 * Each string a key's change holds at a path, as Timeback's MetadataString: keyed by the key, its kind, the change, the
 * depth, the path and the value, every change's strings kept.
 */
const Str = relation(
	"Str",
	{
		id: int4,
		kind: closedId(Kind),
		seq: int4,
		depth: int4,
		path: str.bytes(16),
		value: str.bytes(32)
	},
	["id", "kind", "seq", "depth", "path", "value"]
)

const Store = schema("KeyLedProbe", [Kind, Live, Str], [])

/** The kind every read is at: a parameter, Timeback's `kind`. */
const kind = param("kind", closedId(Kind))

/** A positive `metadata.<path>=` clause, as Timeback's metaClause (its `eq` arm). */
const metaClause = { depth: int4, path: str.bytes(16), value: str.bytes(32) } as const

/** A `metadata.<path>~` clause, as Timeback's metaMatchClause. */
const metaMatchClause = {
	clause: str.bytes(8),
	depth: int4,
	path: str.bytes(16),
	pattern: Text.patternColumn("iu")
} as const

/**
 * Each live key of the kind and each clause some string of its current change at the clause's path equals, as
 * Timeback's metaHolds reads an `eq` clause: a key's test of Str at the key, its change, the clause's depth, path and
 * value.
 */
const metaHolds = query(Store).rule((r) => {
	const clauses = r.relation("clauses", metaClause)
	const c = v(clauses, "holdsClause")
	const { id, seq } = v(Live, "holdsKey")
	return r
		.match(clauses, { depth: c.depth, path: c.path, value: c.value })
		.where(r.exists(clauses, {}))
		.match(Live, { id, kind, seq })
		.match(Str, { depth: c.depth, id, kind, path: c.path, seq, value: c.value })
		.find({ depth: c.depth, id, path: c.path, value: c.value })
})

/** Each live key of the kind some required clause fails, as Timeback's allFails' metaAll rule. */
const allFails = query(Store).rule((r) => {
	const clauses = r.relation("metaAll", metaClause)
	const holdsOf = metaHolds.bind({ clauses, kind })
	const c = v(clauses, "allClause")
	const e = v(Live, "allKey")
	return r
		.match(clauses, { depth: c.depth, path: c.path, value: c.value })
		.where(r.exists(clauses, {}))
		.match(Live, { id: e.id, kind })
		.where(r.not(holdsOf, { depth: c.depth, id: e.id, path: c.path, value: c.value }))
		.find({ id: e.id })
})

/**
 * Each live key of the kind and each `~` clause some string of its current change at the clause's path matches, as
 * Timeback's metaMatches.
 */
const metaMatches = query(Store).rule((r) => {
	const clauses = r.relation("clauses", metaMatchClause)
	const c = v(clauses, "matchesClause")
	const { id, seq } = v(Live, "matchesKey")
	const { value } = v(Str, "matchesString")
	return r
		.match(clauses, { clause: c.clause, depth: c.depth, path: c.path, pattern: c.pattern })
		.where(r.exists(clauses, {}))
		.match(Live, { id, kind, seq })
		.match(Str, { depth: c.depth, id, kind, path: c.path, seq, value })
		.where(Text.matches(value, c.pattern))
		.find({ clause: c.clause, id })
})

/** Each live key of the kind some alternative `~` clause holds of, as Timeback's metaHeld. */
const metaHeld = query(Store).rule((r) => {
	const matched = metaMatches.bind({ clauses: r.relation("metaMatchAny", metaMatchClause), kind })
	const { id } = v(matched, "held")
	return r.match(matched, { id }).find({ id })
})

/**
 * Each live key of the kind some string of whose current change at a clause's path is at least the clause's value, as
 * Timeback's metaHolds reads a `ge` clause: a key's test of Str at the key and its change, its value ranged by the
 * clause's.
 */
const metaAtLeast = query(Store).rule((r) => {
	const clauses = r.relation("clauses", metaClause)
	const c = v(clauses, "atLeastClause")
	const { id, seq } = v(Live, "atLeastKey")
	const { value } = v(Str, "atLeastString")
	return r
		.match(clauses, { depth: c.depth, path: c.path, value: c.value })
		.where(r.exists(clauses, {}))
		.match(Live, { id, kind, seq })
		.match(Str, { depth: c.depth, id, kind, path: c.path, seq, value })
		.where(Logic.ge(value, c.value))
		.find({ id })
})

/**
 * Each live key of the kind some string of whose current change equals a `!=` clause, as Timeback's metaAllNe: a key's
 * test of Str at the key and its change, the clause rows an existence test of its string.
 */
const metaEquals = query(Store).rule((r) => {
	const clauses = r.relation("clauses", metaClause)
	const { id, seq } = v(Live, "equalsKey")
	const { depth, path, value } = v(Str, "equalsString")
	return r
		.match(Live, { id, kind, seq })
		.match(Str, { depth, id, kind, path, seq, value })
		.where(r.exists(clauses, { depth, path, value }))
		.find({ id })
})

/**
 * The live keys of the kind a filter lists, a page at a time in id order, as Timeback's filter<Sort><Dir>: no required
 * clause fails of the key, and an alternative clause holds of it or none was sent. Each test reads Str at the key the
 * walk reads.
 */
const listing = query(Store)
	.rule((r) => {
		const metaAll = r.relation("metaAll", metaClause)
		const metaMatchAny = r.relation("metaMatchAny", metaMatchClause)
		const metaGe = r.relation("metaGe", metaClause)
		const metaNe = r.relation("metaNe", metaClause)
		const fails = allFails.bind({ kind, metaAll })
		const held = metaHeld.bind({ kind, metaMatchAny })
		const atLeast = metaAtLeast.bind({ clauses: metaGe, kind })
		const equal = metaEquals.bind({ clauses: metaNe, kind })
		const { id } = v(Live, "listed")
		return r
			.match(Live, { id, kind })
			.where(
				Logic.and([
					r.not(fails, { id }),
					Logic.or([r.exists(held, { id }), Logic.not(r.exists(metaMatchAny, {}))]),
					Logic.or([r.exists(atLeast, { id }), Logic.not(r.exists(metaGe, {}))]),
					r.not(equal, { id })
				])
			)
			.find({ id })
	})
	.orderBy(["id", "asc"])

/**
 * The keys of the kind holding a value at a path, Str read from the value, as Timeback's filterMetadataCountOf's driver:
 * the read that has the drafter lead an index of Str with the kind, the path and the value, beside the key's.
 */
const byValue = query(Store).rule((r) => {
	const { id } = v(Str, "driver")
	return r
		.match(Str, {
			depth: param("depth", int4),
			id,
			kind,
			path: param("path", str.bytes(16)),
			value: param("value", str.bytes(32))
		})
		.find({ id })
})

/** The schema installed through its first migration as `grizzle generate` drafts and serves it. */
export const keyLedProbeTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "key led probe",
	fixture: Store,
	programs: { listing: answered(paged(listing)), byValue },
	contexts: [],
	label: "key_led_probe",
	ambient: ordinarySession
})

/**
 * A case: the pg_class state, the keys of each kind, the paths each change holds a string at (the first, `subject`, the
 * same value `Math` at every key of the item kind), and the `~` clauses of the S1 call (one matches every key's subject,
 * the rest none).
 */
interface KeyLed {
	readonly state: PgClassState
	readonly keys: number
	readonly paths: number
	readonly clauses: number
}

export const keyLedGen: Gen<KeyLed> = (s) => ({
	state: s.draw(element<PgClassState>(pgClassStates)),
	keys: s.draw(int(50, 400)),
	paths: s.draw(int(2, 5)),
	clauses: s.draw(int(3, 20))
})

export type KeyLedFeature = `with its tables ${PgClassState}`

/** The rows a window takes. */
const size = 10

/** The changes each key holds strings of: an older one and its current one, Live's `seq`. */
const changes = 2

/** The path every key's change holds the common value at, as Timeback's `subject`. */
const subject = "subject"

/** The value every item's change holds at `subject`, as `Math` is most of Timeback's items' subject. */
const common = "Math"

/**
 * The keys of both kinds, each live at its current change, and each change's strings at `paths` paths: the subject
 * `Math` at an item's, `ELA` at a test's, then a value of the key's own at every other path.
 */
const loaded = (session: BenchSession, installed: Installed, c: KeyLed): StateLoad => {
	const names = namesOf(installed)
	const live = names.table(Live)
	const strs = names.table(Str)
	const item = names.code(Kind, "item")
	const kinds = `(VALUES (${String(item)}::smallint), (${String(names.code(Kind, "test"))}::smallint)) AS t(k)`
	const columns = (cs: ReadonlyArray<"id" | "kind" | "seq" | "depth" | "path" | "value">) =>
		Arr.join(
			Arr.map(cs, (f) => names.column(Str, f)),
			", "
		)
	return {
		tables: [live, strs],
		units: c.keys,
		load: (from, to) =>
			Effect.andThen(
				session.values(
					`INSERT INTO ${live} (${names.column(Live, "id")}, ${names.column(Live, "kind")}, ${names.column(Live, "at")}, ${names.column(Live, "seq")}) SELECT i, k, i, ${String(changes)} FROM generate_series(${String(from)}, ${String(to)}) AS g(i), ${kinds}`,
					[]
				),
				session.values(
					`INSERT INTO ${strs} (${columns(["id", "kind", "seq", "depth", "path", "value"])}) SELECT i, k, s, 1, CASE WHEN p = 1 THEN '${subject}' ELSE 'p' || p::text END, CASE WHEN p = 1 THEN CASE WHEN k = ${String(item)} THEN '${common}' ELSE 'ELA' END ELSE 'v' || i::text || '-' || s::text || '-' || p::text END FROM generate_series(${String(from)}, ${String(to)}) AS g(i), ${kinds}, generate_series(1, ${String(changes)}) AS h(s), generate_series(1, ${String(c.paths)}) AS q(p)`,
					[]
				)
			)
	}
}

/** Each index of `table` by its name, its leading column: the catalog's, never a guess at the drafter's names. */
const leadingColumns = (session: BenchSession, table: string) =>
	Effect.map(
		session.values(
			`SELECT ci.relname::text, a.attname::text FROM pg_index i JOIN pg_class ci ON ci.oid = i.indexrelid JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = i.indkey[0] WHERE i.indrelid = '${table}'::regclass`,
			[]
		),
		(rows) => new Map(Arr.map(rows, (row) => [String(row[0]), String(row[1])] as const))
	)

/**
 * The scans of Str in `plan` that break the key-led probe: each scan of it on an index not led by the key's column, or
 * whose index condition does not bind that column, or that reads more rows a loop than one key holds; a Bitmap Heap
 * Scan judged by its Bitmap Index Scans; a sequential scan past one probe's pages a loop. Each named as it fails.
 */
const offLed = (
	plan: PlanNode,
	table: string,
	leading: ReadonlyMap<string, string>,
	idColumn: string,
	idRows: number
): ReadonlyArray<string> => {
	const nodes = [...planNodes(plan)]
	const ofStr = Arr.filter(
		nodes,
		(n) =>
			n.actualLoops > 0 &&
			(Option.contains(n.relation, table) || Option.exists(n.index, (i) => leading.has(i)))
	)
	const bindsId = (cond: Option.Option<string>) =>
		Option.exists(cond, Strings.includes(`.${idColumn} = `))
	return Arr.flatMap(ofStr, (n): ReadonlyArray<string> => {
		switch (n.nodeType) {
			case "Index Scan":
			case "Index Only Scan":
			case "Bitmap Index Scan": {
				const index = Option.getOrElse(n.index, () => "")
				const lead = leading.get(index)
				const rows = loopRows(n)
				return lead === idColumn && bindsId(n.indexCond) && rows <= idRows
					? []
					: [
							`${n.nodeType} on ${index} (led by ${String(lead)}) cond ${Option.getOrElse(n.indexCond, () => "none")} filter ${Option.getOrElse(n.filter, () => "none")}: ${String(rows)} rows a loop over ${String(n.actualLoops)} loops, past the id's ${String(idRows)}`
						]
			}
			case "Bitmap Heap Scan":
				return loopRows(n) <= idRows
					? []
					: [
							`Bitmap Heap Scan of Str: ${String(loopRows(n))} rows a loop, past the id's ${String(idRows)}`
						]
			case "Seq Scan":
				return pagesOf(n) <= onePage * n.actualLoops
					? []
					: [`Seq Scan of Str: ${String(pagesOf(n))} pages over ${String(n.actualLoops)} loops`]
			default:
				return [`${n.nodeType} of Str`]
		}
	})
}

/**
 * The rows the listing's walk of Live reads, its outermost scan of Live's (the first in the plan's preorder): each row
 * it reads the key's tests run at, whatever stops the walk.
 */
const walkedRows = (plan: PlanNode, live: string): number =>
	Option.match(
		Arr.findFirst([...planNodes(plan)], (n) => Option.contains(n.relation, live)),
		{ onNone: () => 0, onSome: scannedRows }
	)

/** The loops of Str's scans, each a probe the plan made (a Bitmap Heap Scan's under its index scans). */
const strLoops = (plan: PlanNode, table: string): number =>
	Arr.reduce(
		Arr.filter(
			[...planNodes(plan)],
			(n) => Option.contains(n.relation, table) && n.nodeType !== "Bitmap Index Scan"
		),
		0,
		(sum, n) => sum + n.actualLoops
	)

/**
 * One case in its one transaction, which the case's end rolls back: the keys stored, the tables stood in the case's
 * pg_class state, then the listing's first window read twice as the reader serves it, with no advice in force. S3, as
 * Timeback's `metadata.subject='Math'` on items: every item holds it, so the window holds the first ten ids, and each
 * key's test reads Str at the key, never Math's every string of the kind. S1, as Timeback's metaMatchAny: one clause
 * matches every item's subject, the rest none, and each key reads its strings once, never once a clause. In both, every
 * scan of Str is a probe of an index led by the key's id, the id in its index condition, reading at most the rows one
 * key holds a loop; and in S1 Str is probed at most once a key the walk of Live reads, never once a clause.
 */
export const runKeyLed = (
	installed: Installed,
	clone: RolledBack<unknown>,
	c: KeyLed,
	k: Case<KeyLedFeature>
) =>
	Effect.gen(function* () {
		const { connection } = clone
		const session = caseTransaction(connection)
		yield* standIn(session, loaded(session, installed, c), c.state)
		const page = yield* unadvisedPageRead(
			installed,
			fullWorldRole(installed, Store, []),
			listing,
			"the keys the filter lists"
		)
		const names = namesOf(installed)
		const codes = names.installation.names.codes
		const table = names.tableIdent(Str)
		const leading = yield* leadingColumns(session, names.table(Str))
		const idColumn = names.columnIdent(Str, "id")
		/**
		 * The rows of Str at one walked id, of every kind and every change: what a probe fenced at the walked id reads
		 * (core/advice.ts KeyCarrier `shape`), its kind a filter of them beside the clause rows' values.
		 */
		const idRows = kindNames.length * changes * c.paths
		const calls: ReadonlyArray<
			readonly ["S3" | "S1" | "range" | "not equal", Readonly<Record<string, unknown>>]
		> = [
			[
				"S3",
				{
					kind: "item",
					metaAll: [{ depth: 1, path: subject, value: common }],
					metaGe: [],
					metaMatchAny: [],
					metaNe: []
				}
			],
			[
				"range",
				{
					kind: "item",
					metaAll: [],
					metaGe: [{ depth: 1, path: subject, value: "M" }],
					metaMatchAny: [],
					metaNe: []
				}
			],
			[
				"not equal",
				{
					kind: "item",
					metaAll: [],
					metaGe: [],
					metaMatchAny: [],
					metaNe: [{ depth: 1, path: subject, value: "ELA" }]
				}
			],
			[
				"S1",
				{
					kind: "item",
					metaAll: [],
					metaGe: [],
					metaNe: [],
					metaMatchAny: Array.from({ length: c.clauses }, (_, j) => ({
						clause: String(j),
						depth: 1,
						path: j === 0 ? subject : `p${String(2 + (j % Math.max(1, c.paths - 1)))}`,
						pattern: j === 0 ? "^Ma" : `^nothing${String(j)}`
					}))
				}
			]
		]
		const failures: Array<string> = []
		for (const [shape, params] of calls) {
			const window = yield* runWindow(
				page.runtime,
				connection,
				params,
				codes,
				{ kind: "start" },
				size
			)
			const plan = yield* unadvisedExplain(
				session,
				window.sql,
				Arr.map(window.params, paramInputText)
			)
			assert.deepEqual(
				Arr.map(window.keys, (key) => Arr.join(Arr.map(key, String), "@")),
				Array.from({ length: size }, (_, i) => String(i + 1)),
				`${Formatter.format(c)}: ${shape}'s first window holds the first ids\n${window.sql}\n${outline(plan, 0)}`
			)
			const broken = offLed(plan, table, leading, idColumn, idRows)
			const loops = strLoops(plan, table)
			const walked = walkedRows(plan, names.tableIdent(Live))
			const probes =
				shape === "S1" && loops > walked
					? [`Str probed ${String(loops)} times, past once a key the walk read (${String(walked)})`]
					: []
			const failed = [...broken, ...probes]
			if (failed.length > 0) {
				failures.push(`${shape}: ${Arr.join(failed, "; ")}\n${window.sql}\n${outline(plan, 0)}`)
			}
		}
		assert.ok(failures.length === 0, `${Formatter.format(c)}: ${Arr.join(failures, "\n\n")}`)
		k.note(`with its tables ${c.state}`)
	})
