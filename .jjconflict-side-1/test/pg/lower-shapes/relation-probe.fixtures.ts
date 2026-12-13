/** What relation-probe.test.ts reads: its schema, its read and one case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import { pagesOf, planNodes, scannedRows } from "#bench/harness/explain.ts"
import { closedId, int8 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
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
 * @owner test/pg/lower-shapes/relation-probe.test.ts
 * @unit pages of a scan's one loop
 * @scope each sequential scan of Str a probe of one row makes
 * @derivation seq_page_cost 1 per page against cost_index's 2 × random_page_cost 4 = 8 at the defaults
 */
const onePage = 8

/** A store's kinds of entry, a closed roster, as qti-pie's Timeback holds its document roots. */
const Kind = closed.unordered("Kind", ["item", "test"])

/**
 * A string of an entry's change at a path, as Timeback's MetadataString holds one: keyed by the entry, its kind, the
 * change, the path and the value, so no declared key leads with the path a read binds.
 */
const Str = relation(
	"Str",
	{ id: int8, kind: closedId(Kind), seq: int8, path: int8, value: int8 },
	["id", "kind", "seq", "path", "value"]
)

const store = schema("RelationProbe", [Kind, Str], [])

/** The strings of the kind at each path the call's rows name, as Timeback's metadata filter reads them. */
const atPaths = query(store).rule((r) => {
	const rows = r.relation("rows", { path: int8 })
	const { path } = v(rows, "row")
	const { id, seq, value } = v(Str, "s")
	return r
		.match(rows, { path })
		.match(Str, { id, kind: param("kind", closedId(Kind)), seq, path, value })
		.find({ id, path, value })
})

/** The store installed through its first migration, with a reader whose workload's indexes the read earns. */
export const relationProbeTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "relation probe",
	fixture: store,
	programs: { atPaths },
	contexts: [],
	label: "relation_probe",
	ambient: ordinarySession
})

/**
 * A case: `entries` entries of the kind, each with a string at each of `paths` paths and the other kind's alike; the
 * call's rows name `named` of the paths; and the pg_class state the table stands in as its load ends
 * (test/support/advice.ts PgClassState).
 */
interface ProbeCase {
	readonly entries: number
	readonly paths: number
	readonly named: number
	readonly state: PgClassState
}

export const probeGen: Gen<ProbeCase> = (s) => {
	const paths = s.draw(int(2, 60))
	return {
		entries: s.draw(int(10, 400)),
		paths,
		named: s.draw(int(1, paths)),
		state: s.draw(element(pgClassStates))
	}
}

export type ProbeFeature = "one path named" | "many paths named" | `its table ${PgClassState}`

/**
 * One case in its one transaction, which the case's end rolls back: the strings stored, the table stood in the case's
 * pg_class state, and the read run with no advice in force, as an installation whose planAdvice is "absent" runs it
 * (test/support/advice.ts unadvisedRun): its index scans of Str read at most the strings at the paths the rows name,
 * and a sequential scan of it, which a probe planned once takes only of a table under one descent's cost, reads no more
 * than one probe's pages for each row.
 */
export const runProbe = (
	installed: Installed,
	connection: CaseConnection,
	c: ProbeCase,
	k: Case<ProbeFeature>
) =>
	Effect.gen(function* () {
		const session = caseTransaction(connection)
		const names = namesOf(installed)
		const load: StateLoad = {
			tables: [names.table(Str)],
			units: c.entries,
			load: (from, to) =>
				connection.query(
					`INSERT INTO ${names.table(Str)} SELECT e, k, 1, p, e * 1000 + p FROM generate_series(${String(from)}, ${String(to)}) AS g(e), generate_series(1, ${String(c.paths)}) AS h(p), (VALUES (${String(names.code(Kind, "item"))}::smallint), (${String(names.code(Kind, "test"))}::smallint)) AS t(k)`,
					[]
				)
		}
		yield* standIn(session, load, c.state)
		const read = yield* servedRead(
			installed,
			fullWorldRole(installed, store, []),
			atPaths,
			"the strings"
		)
		const plan = yield* unadvisedRun(session, read, {
			kind: "item",
			rows: Array.from({ length: c.named }, (_, i) => ({ path: BigInt(i + 1) }))
		})
		const table = names.tableIdent(Str)
		const scans = Arr.filter(
			[...planNodes(plan)],
			(n) => Option.contains(n.relation, table) && n.nodeType !== "Bitmap Index Scan"
		)
		const indexed = Arr.filter(scans, (n) => n.nodeType !== "Seq Scan")
		const sequential = Arr.filter(scans, (n) => n.nodeType === "Seq Scan")
		const rows = Arr.reduce(indexed, 0, (sum, n) => sum + scannedRows(n))
		const bound = c.named * c.entries
		const wide = Arr.filter(
			sequential,
			(n) => n.actualLoops > c.named || pagesOf(n) > onePage * n.actualLoops
		)
		assert.ok(
			wide.length === 0 && rows <= bound,
			`${Formatter.format(c)}: the read's index scans of Str read ${String(rows)} rows, past the ${String(bound)} at the ${String(c.named)} paths named, or ${String(wide.length)} sequential scans of it read more than one probe's pages a row\n${read.statement.sql}`
		)
		k.note(c.named > 1 ? "many paths named" : "one path named")
		k.note(`its table ${c.state}`)
	})
