/** What literal-drive.test.ts reads: its schema, its read and one case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Number as Num, Option } from "effect"
import { pagesOf, planNodes, scannedRows } from "#bench/harness/explain.ts"
import { closedId, int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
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
 * cost_seqscan against cost_index's two random pages, research/f-lockcut/law2 c4), so such a scan of a table counted
 * empty or analysed small is one probe's cost.
 *
 * @limitKind derived
 * @owner test/pg/lower-shapes/literal-drive.test.ts
 * @unit pages of a scan's one loop
 * @scope each sequential scan of Entry or Facet one loop of the read makes
 * @derivation seq_page_cost 1 per page against cost_index's 2 × random_page_cost 4 = 8 at the defaults
 */
const onePage = 8

/** A store's kinds of entry, a closed roster, as qti-pie's Timeback holds its document roots. */
const Kind = closed.unordered("Kind", ["item", "test"])

/** Which tag of an entry's metadata a facet is, as Timeback's MetadataFacetKind. */
const FacetKind = closed.unordered("FacetKind", ["grade", "subject"])

/** A live entry at its change, as Timeback's LiveEntry: keyed by the entry, its kind and the change's instant. */
const Entry = relation(
	"Entry",
	{ id: int8, kind: closedId(Kind), at: int8, seq: int8, version: int8 },
	["id", "kind", "at"]
)

/**
 * A facet of an entry's change, as Timeback's MetadataFacet: keyed by the entry, its kind, the change and the facet, so
 * no declared key leads with the value a read binds.
 */
const Facet = relation(
	"Facet",
	{ id: int8, kind: closedId(Kind), seq: int8, facet: closedId(FacetKind), value: int8 },
	["id", "kind", "seq", "facet"]
)

/** A version's document, as Timeback's VersionDocument: keyed by the entry, its kind and the version's number. */
const Doc = relation("Doc", { id: int8, kind: closedId(Kind), number: int8, pkg: int8 }, [
	"id",
	"kind",
	"number"
])

const store = schema("LiteralDrive", [Kind, FacetKind, Entry, Facet, Doc], [])

/**
 * The documents of the live tests holding each facet the call's rows name, as Timeback's itemFacetHolds reads them:
 * the entry matched first at its kind, a literal, the facet after it at the rows' (facet, value), then the document of
 * the entry's version.
 */
const testsHolding = query(store).rule((r) => {
	const rows = r.relation("rows", { facet: closedId(FacetKind), value: int8 })
	const c = v(rows, "row")
	const e = v(Entry, "e")
	const d = v(Doc, "d")
	return r
		.match(rows, { facet: c.facet, value: c.value })
		.match(Entry, { id: e.id, kind: "test", seq: e.seq, version: e.version })
		.match(Facet, { facet: c.facet, id: e.id, kind: "test", seq: e.seq, value: c.value })
		.match(Doc, { id: e.id, kind: "test", number: e.version, pkg: d.pkg })
		.find({ pkg: d.pkg, value: c.value })
})

/** The store installed through its first migration, with a reader whose workload's indexes the read earns. */
export const literalDriveTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "literal drive",
	fixture: store,
	programs: { testsHolding },
	contexts: [],
	label: "literal_drive",
	ambient: ordinarySession
})

/**
 * A case: `entries` entries of each kind, each with a subject of value `id % values` and a grade of another value; the
 * call's rows name `named` of the subject values; and the pg_class state both tables stand in as their load ends
 * (test/support/advice.ts PgClassState).
 */
interface DriveCase {
	readonly entries: number
	readonly values: number
	readonly named: number
	readonly state: PgClassState
}

export const driveGen: Gen<DriveCase> = (s) => {
	const values = s.draw(int(4, 60))
	return {
		entries: s.draw(int(40, 800)),
		values,
		named: s.draw(int(1, Math.max(1, Math.floor(values / 4)))),
		state: s.draw(element(pgClassStates))
	}
}

export type DriveFeature = "one value named" | "many values named" | `its tables ${PgClassState}`

/** The tests whose subject is one of the first `named` values: the rows the read reaches of each table. */
const holding = (c: DriveCase): number =>
	Arr.filter(
		Array.from({ length: c.entries }, (_, i) => Num.increment(i)),
		(e) => e % c.values < c.named
	).length

/**
 * One case in its one transaction, which the case's end rolls back: the entries and facets stored, the tables stood in
 * the case's pg_class state, and the read run with no advice in force (test/support/advice.ts unadvisedRun): the facet
 * range the rows name drives, so the read's index scans of each table read at most the tests holding a named value,
 * and a sequential scan of either, which a read planned once takes only of a table under one descent's cost, reads no
 * more than one probe's pages a loop. PostgreSQL states a loop's rows to two decimals, so their sum over a scan's loops
 * is the count it read, rounded.
 */
export const runDrive = (
	installed: Installed,
	connection: CaseConnection,
	c: DriveCase,
	k: Case<DriveFeature>
) =>
	Effect.gen(function* () {
		const session = caseTransaction(connection)
		const names = namesOf(installed)
		const kinds = `(VALUES (${String(names.code(Kind, "item"))}::smallint), (${String(names.code(Kind, "test"))}::smallint)) AS t(k)`
		const load: StateLoad = {
			tables: [names.table(Entry), names.table(Facet), names.table(Doc)],
			units: c.entries,
			load: (from, to) =>
				Effect.andThen(
					connection.query(
						`INSERT INTO ${names.table(Entry)} SELECT e, k, 1, 1, 1 FROM generate_series(${String(from)}, ${String(to)}) AS g(e), ${kinds}`,
						[]
					),
					connection.query(
						`INSERT INTO ${names.table(Facet)} SELECT e, k, 1, f, CASE WHEN f = ${String(names.code(FacetKind, "subject"))} THEN e % ${String(c.values)} ELSE 1000 + e % ${String(c.values)} END FROM generate_series(${String(from)}, ${String(to)}) AS g(e), ${kinds}, (VALUES (${String(names.code(FacetKind, "grade"))}::smallint), (${String(names.code(FacetKind, "subject"))}::smallint)) AS h(f)`,
						[]
					)
				).pipe(
					Effect.andThen(
						connection.query(
							`INSERT INTO ${names.table(Doc)} SELECT e, k, 1, e FROM generate_series(${String(from)}, ${String(to)}) AS g(e), ${kinds}`,
							[]
						)
					)
				)
		}
		yield* standIn(session, load, c.state)
		const read = yield* servedRead(
			installed,
			fullWorldRole(installed, store, []),
			testsHolding,
			"the tests"
		)
		const plan = yield* unadvisedRun(session, read, {
			rows: Array.from({ length: c.named }, (_, i) => ({ facet: "subject", value: BigInt(i) }))
		})
		const bound = holding(c)
		const overReads = Arr.flatMap(
			[names.tableIdent(Entry), names.tableIdent(Facet), names.tableIdent(Doc)],
			(table) => {
				const scans = Arr.filter(
					[...planNodes(plan)],
					(n) => Option.contains(n.relation, table) && n.nodeType !== "Bitmap Index Scan"
				)
				const rows = Arr.reduce(
					Arr.filter(scans, (n) => n.nodeType !== "Seq Scan"),
					0,
					(sum, n) => sum + scannedRows(n)
				)
				const wide = Arr.filter(
					scans,
					(n) => n.nodeType === "Seq Scan" && pagesOf(n) > onePage * n.actualLoops
				)
				return wide.length === 0 && Math.round(rows) <= bound
					? []
					: [
							`${table}: index scans read ${String(rows)} rows, ${String(wide.length)} sequential scans past one probe's pages`
						]
			}
		)
		assert.ok(
			overReads.length === 0,
			`${Formatter.format(c)}: the read reaches past the ${String(bound)} tests holding a named value: ${Arr.join(overReads, "; ")}\n${read.statement.sql}`
		)
		k.note(c.named > 1 ? "many values named" : "one value named")
		k.note(`its tables ${c.state}`)
	})
