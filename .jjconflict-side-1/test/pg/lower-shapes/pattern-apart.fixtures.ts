/** What pattern-apart.test.ts reads: its schema, its read and one case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { array, element, type Gen, int } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, String as Strings } from "effect"
import { pagesOf, planNodes, scannedRows } from "#bench/harness/explain.ts"
import { Text } from "#compiler/public/compute.ts"
import { closedId, int8 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import {
	caseTransaction,
	fullWorldRole,
	type PgClassState,
	pgClassStates,
	servedRead,
	standIn,
	unadvisedRun,
	type StateLoad
} from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Installed } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { CaseConnection } from "#test/support/substrate/substrate.ts"

/**
 * The pages one probe planned once may read where it reads its table whole instead: PostgreSQL 19 prices a sequential
 * scan below a descent of the key's index only where the table holds at most this many pages (costsize.c
 * cost_seqscan against cost_index's two random pages), so such a scan of a table counted empty or analysed small is one
 * probe's cost.
 *
 * @limitKind derived
 * @owner test/pg/lower-shapes/pattern-apart.test.ts
 * @unit pages of a scan's one loop
 * @scope each sequential scan of Entry a probe of one match makes
 * @derivation seq_page_cost 1 per page against cost_index's 2 × random_page_cost 4 = 8 at the defaults
 */
const onePage = 8

/** A store's kinds of entry, a closed roster, as qti-pie's Timeback holds its document roots. */
const Kind = closed.unordered("Kind", ["item", "test"])

/** The live row of each entry, its current change, as Timeback's LiveEntry holds it. */
const Entry = relation("Entry", { id: int8, kind: closedId(Kind), at: int8, seq: int8 }, [
	"id",
	"kind"
])

/**
 * A string of an entry's change at a path, as Timeback's MetadataString holds one: keyed by the entry, its kind, the
 * change, the path and the value.
 */
const Str = relation(
	"Str",
	{ id: int8, kind: closedId(Kind), seq: int8, path: int8, value: str.bytes(32) },
	["id", "kind", "seq", "path", "value"]
)

const store = schema("PatternApart", [Kind, Entry, Str], [])

/**
 * The live entries some string of whose current change, at a row's path, matches the row's pattern, as Timeback's
 * filterMetaPattern* reads its clause rows: the match reads the rows and the strings alone, never the entry.
 */
const matched = query(store).rule((r) => {
	const rows = r.relation("rows", { path: int8, pattern: Text.patternColumn("u") })
	const { path, pattern } = v(rows, "row")
	const { id, seq, value } = v(Str, "s")
	const { at } = v(Entry, "e")
	const kind = param("kind", closedId(Kind))
	return r
		.match(rows, { path, pattern })
		.match(Str, { id, kind, path, seq, value })
		.match(Entry, { at, id, kind, seq })
		.where(Text.matches(value, pattern))
		.find({ at, id })
})

/** The store installed through its first migration, with a reader whose workload's indexes the read earns. */
export const patternApartTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "pattern apart",
	fixture: store,
	programs: { matched },
	contexts: [],
	label: "pattern_apart",
	ambient: ordinarySession
})

/**
 * The patterns a row may name, each an anchored prefix: the strings of entries whose number starts with its digits, or
 * none. A string is `v<entry * 1000 + path>`, so `^v1` matches the entries 1, 10 to 19 and 100 to 199 at each path.
 */
const prefixes = { "^v1": "v1", "^v2": "v2", "^v35": "v35", "^x": "x" } as const

const patterns = ["^v1", "^v2", "^v35", "^x"] as const

/**
 * A case: `entries` entries of the kind, each live at its first change with a string at each of `paths` paths there,
 * and the other kind's alike; the call's rows, each a path of them and a pattern; and the pg_class state the tables
 * stand in as the load ends (test/support/advice.ts PgClassState).
 */
interface ApartCase {
	readonly entries: number
	readonly paths: number
	readonly rows: ReadonlyArray<{
		readonly path: number
		readonly pattern: (typeof patterns)[number]
	}>
	readonly state: PgClassState
}

export const apartGen: Gen<ApartCase> = (s) => {
	const paths = s.draw(int(1, 20))
	return {
		entries: s.draw(int(10, 400)),
		paths,
		rows: s.draw(
			array((t) => ({ path: t.draw(int(1, paths)), pattern: t.draw(element(patterns)) }), {
				min: 1,
				max: 40
			})
		),
		state: s.draw(element(pgClassStates))
	}
}

export type ApartFeature =
	| "a string at a row's path no pattern matches"
	| "two rows at one path"
	| "no string matches"
	| "many rows"
	| `its tables ${PgClassState}`

/**
 * One case in its one transaction, which the case's end rolls back: the entries and strings stored, the tables stood in
 * the case's pg_class state, and the read run with no advice in force (test/support/advice.ts unadvisedRun). The match
 * runs before any probe of Entry, which it reads nothing of: Entry's index scans read at most a row for each pair of a
 * call's row and a string at its path that the row's pattern matches, and a sequential scan of it runs at most once a
 * match, a probe's pages each.
 */
export const runApart = (
	installed: Installed,
	connection: CaseConnection,
	c: ApartCase,
	k: Case<ApartFeature>
) =>
	Effect.gen(function* () {
		const session = caseTransaction(connection)
		const names = namesOf(installed)
		const kinds = `(VALUES (${String(names.code(Kind, "item"))}::smallint), (${String(names.code(Kind, "test"))}::smallint)) AS t(k)`
		const load: StateLoad = {
			tables: [names.table(Entry), names.table(Str)],
			units: c.entries,
			load: (from, to) =>
				Effect.andThen(
					connection.query(
						`INSERT INTO ${names.table(Entry)} SELECT e, k, e, 1 FROM generate_series(${String(from)}, ${String(to)}) AS g(e), ${kinds}`,
						[]
					),
					connection.query(
						`INSERT INTO ${names.table(Str)} SELECT e, k, 1, p, 'v' || (e * 1000 + p)::text FROM generate_series(${String(from)}, ${String(to)}) AS g(e), generate_series(1, ${String(c.paths)}) AS h(p), ${kinds}`,
						[]
					)
				)
		}
		yield* standIn(session, load, c.state)
		const read = yield* servedRead(
			installed,
			fullWorldRole(installed, store, []),
			matched,
			"the matched entries"
		)
		const plan = yield* unadvisedRun(session, read, {
			kind: "item",
			rows: Arr.map(c.rows, (row) => ({ path: BigInt(row.path), pattern: row.pattern }))
		})
		const at = (path: number, pattern: (typeof patterns)[number]): number =>
			Arr.filter(
				Array.from({ length: c.entries }, (_, i) => i + 1),
				(e) => Strings.startsWith(prefixes[pattern])(`v${String(e * 1000 + path)}`)
			).length
		const matches = Arr.reduce(c.rows, 0, (sum, row) => sum + at(row.path, row.pattern))
		const table = names.tableIdent(Entry)
		const scans = Arr.filter(
			[...planNodes(plan)],
			(n) => Option.contains(n.relation, table) && n.nodeType !== "Bitmap Index Scan"
		)
		const indexed = Arr.filter(scans, (n) => n.nodeType !== "Seq Scan")
		const sequential = Arr.filter(scans, (n) => n.nodeType === "Seq Scan")
		const rows = Arr.reduce(indexed, 0, (sum, n) => sum + scannedRows(n))
		const wide = Arr.filter(
			sequential,
			(n) => n.actualLoops > matches || pagesOf(n) > onePage * n.actualLoops
		)
		assert.ok(
			wide.length === 0 && rows <= matches,
			`${Formatter.format(c)}: Entry's index scans read ${String(rows)} rows, past the ${String(matches)} matches, or ${String(wide.length)} sequential scans of it ran past a probe a match\n${read.statement.sql}`
		)
		const nodes = [...planNodes(plan)]
		const strings = names.tableIdent(Str)
		const paths = new Set(Arr.map(c.rows, (row) => row.path)).size
		const ranges = Arr.filter(
			nodes,
			(n) => Option.contains(n.relation, strings) && n.nodeType !== "Bitmap Index Scan"
		)
		const ranged = Arr.reduce(
			Arr.filter(ranges, (n) => n.nodeType !== "Seq Scan"),
			0,
			(sum, n) => sum + scannedRows(n)
		)
		const wholeStrings = Arr.filter(
			ranges,
			(n) =>
				n.nodeType === "Seq Scan" && (n.actualLoops > paths || pagesOf(n) > onePage * n.actualLoops)
		)
		assert.ok(
			wholeStrings.length === 0 && ranged <= paths * c.entries,
			`${Formatter.format(c)}: Str's index scans read ${String(ranged)} strings, past the ${String(paths * c.entries)} at the ${String(paths)} distinct paths the rows name, each range read once, or ${String(wholeStrings.length)} sequential scans of it ran past a read a path\n${read.statement.sql}`
		)
		const sorted = Arr.filter(
			nodes,
			(n) => n.nodeType === "Sort" || n.nodeType === "Incremental Sort"
		)
		const bound = Math.max(c.rows.length, matches)
		assert.ok(
			Arr.every(sorted, (n) => n.actualRows * n.actualLoops <= bound),
			`${Formatter.format(c)}: a sort's input is the call's ${String(c.rows.length)} rows (or the ${String(matches)} matches the read delivers), never the pairs of a row and a string at its path\n${read.statement.sql}`
		)
		const rescanned = Arr.filter(nodes, (n) => n.nodeType === "CTE Scan" && n.actualLoops > 1)
		assert.ok(
			rescanned.length === 0,
			`${Formatter.format(c)}: ${String(rescanned.length)} CTEs scanned more than once, the held strings read again for each row\n${read.statement.sql}`
		)
		if (paths < c.rows.length) {
			k.note("two rows at one path")
		}
		if (matches < c.rows.length * c.entries) {
			k.note("a string at a row's path no pattern matches")
		}
		if (matches === 0) {
			k.note("no string matches")
		}
		if (c.rows.length > 1) {
			k.note("many rows")
		}
		k.note(`its tables ${c.state}`)
	})
