/** What few-key-count.test.ts reads: its schema, its reads and one case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import { planNodes, scannedRows } from "#bench/harness/explain.ts"
import { Logic, Text } from "#compiler/public/compute.ts"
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

/** A store's kinds of entry, a closed roster of five, as qti-pie's Timeback holds its document roots. */
const kinds = ["item", "test", "stimulus", "section", "resource"] as const
type Kind = (typeof kinds)[number]
const Kind = closed.unordered("Kind", kinds)

/**
 * A live entry, as Timeback's LiveEntry holds one: by its identifier, its kind and its version's instant, with the
 * instant it was created at and its title.
 */
/** Any text, a title. */
const anyText = str.regex("^.*$", "su")

const Live = relation(
	"Live",
	{ ident: int8, kind: closedId(Kind), at: int8, created: int8, title: anyText },
	["ident", "kind", "at"]
)

const store = schema("FewKeyCount", [Kind, Live], [])

/** The live entries of the kind at the parameter, counted, as Timeback's liveCountOf counts them. */
const liveCount = query(store).rule((r) => {
	const { ident, at, created, title } = v(Live, "live")
	return r
		.match(Live, { ident, kind: param("kind", closedId(Kind)), at, created, title })
		.find({ live: r.count() })
})

/** The entries of the kind created in a window, counted, as Timeback's facetCountOf counts them. */
const createdCount = query(store).rule((r) => {
	const { ident, at, created, title } = v(Live, "live")
	return r
		.match(Live, { ident, kind: param("kind", closedId(Kind)), at, created, title })
		.where(Logic.ge(created, param("from", int8)))
		.where(Logic.lt(created, param("before", int8)))
		.find({ found: r.count() })
})

/**
 * The entries of the kind whose title holds a term, as Timeback's search reads its kind's rows by two rules, a title's
 * and its folded title's, each a filter of every row of the kind read in no order of its own: a union of two arms.
 */
const searched = query(store)
	.rule((r) => {
		const { ident, at, created, title } = v(Live, "live")
		return r
			.match(Live, { ident, kind: param("kind", closedId(Kind)), at, created, title })
			.where(Text.contains(title, param("term", anyText)))
			.find({ ident })
	})
	.rule((r) => {
		const { ident, at, created, title } = v(Live, "live")
		return r
			.match(Live, { ident, kind: param("kind", closedId(Kind)), at, created, title })
			.where(Text.contains(Text.lowerAscii(title), param("term", anyText)))
			.find({ ident })
	})

/** The store installed through its first migration, with a reader whose workload's indexes the reads earn. */
export const fewKeyTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "few key count",
	fixture: store,
	programs: { liveCount, createdCount, searched },
	contexts: [],
	label: "few_key_count",
	ambient: ordinarySession
})

/** The reads a case makes: a count of every entry of its kind or of those created in a window, or a search of them. */
const counts = ["every entry", "a window", "a search"] as const
type Counted = (typeof counts)[number]

/**
 * A case: `entries` entries, the kind counted holding one in `share` of them, the rest spread over the other kinds;
 * the count read; and the pg_class state the table stands in as its load ends (test/support/advice.ts PgClassState).
 */
interface CountCase {
	readonly entries: number
	readonly share: number
	readonly kind: Kind
	readonly counted: Counted
	readonly state: PgClassState
}

export const countGen: Gen<CountCase> = (s) => ({
	entries: s.draw(int(2000, 40000)),
	share: s.draw(int(2, 40)),
	kind: s.draw(element(kinds)),
	counted: s.draw(element(counts)),
	state: s.draw(element(pgClassStates))
})

export type CountFeature = "a rare kind" | "a common kind" | Counted | `its table ${PgClassState}`

/** The kind entry n holds: the counted kind for one entry in `share`, else another, in turn. */
const kindOf = (c: CountCase, n: number): Kind => {
	const others = Arr.filter(kinds, (k) => k !== c.kind)
	return n % c.share === 0 ? c.kind : (others[n % others.length] ?? c.kind)
}

/**
 * One case in its one transaction, which the case's end rolls back: the entries stored, the table stood in the case's
 * pg_class state, and the count read with no advice in force, as an installation whose planAdvice is "absent" runs it
 * (test/support/advice.ts unadvisedRun): its scans of Live are the kind's index range, none sequential, and read at
 * most the rows of the kind counted, each arm of a search once, never every kind's.
 */
export const runCount = (
	installed: Installed,
	connection: CaseConnection,
	c: CountCase,
	k: Case<CountFeature>
) =>
	Effect.gen(function* () {
		const session = caseTransaction(connection)
		const names = namesOf(installed)
		const share = String(c.share)
		const counted = String(names.code(Kind, c.kind))
		const others = Arr.map(
			Arr.filter(kinds, (kind) => kind !== c.kind),
			(kind) => String(names.code(Kind, kind))
		)
		const load: StateLoad = {
			tables: [names.table(Live)],
			units: c.entries,
			load: (from, to) =>
				connection.query(
					`INSERT INTO ${names.table(Live)} SELECT (n * 48271) % 2147483647, CASE WHEN n % ${share} = 0 THEN ${counted} ELSE (ARRAY[${Arr.join(others, ", ")}]::smallint[])[1 + n % ${String(others.length)}] END, 1, n, 'title ' || n FROM generate_series(${String(from)}, ${String(to)}) AS g(n)`,
					[]
				)
		}
		yield* standIn(session, load, c.state)
		const read = yield* servedRead(
			installed,
			fullWorldRole(installed, store, []),
			c.counted === "every entry" ? liveCount : c.counted === "a window" ? createdCount : searched,
			"the count"
		)
		const plan = yield* unadvisedRun(
			session,
			read,
			c.counted === "every entry"
				? { kind: c.kind }
				: c.counted === "a window"
					? { kind: c.kind, from: 1n, before: BigInt(c.entries + 1) }
					: { kind: c.kind, term: "title" }
		)
		const table = names.tableIdent(Live)
		const scans = Arr.filter(
			[...planNodes(plan)],
			(n) => Option.contains(n.relation, table) && n.nodeType !== "Bitmap Index Scan"
		)
		const rows = Arr.reduce(scans, 0, (sum, n) => sum + scannedRows(n))
		const whole = Arr.filter(scans, (n) => n.nodeType === "Seq Scan").length
		const own = Arr.filter(
			Array.from({ length: c.entries }, (_, i) => kindOf(c, i + 1)),
			(kind) => kind === c.kind
		).length
		const arms = c.counted === "a search" ? 2 : 1
		assert.ok(
			whole === 0 && rows <= arms * own,
			`${Formatter.format(c)}: the read's scans of Live read ${String(rows)} rows, ${String(whole)} of them sequential, past the ${String(own)} of its kind read by each of its ${String(arms)} arms\n${read.statement.sql}`
		)
		k.note(c.share > 10 ? "a rare kind" : "a common kind")
		k.note(c.counted)
		k.note(`its table ${c.state}`)
	})
