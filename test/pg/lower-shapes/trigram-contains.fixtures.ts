/** What trigram-contains.test.ts reads: its schema, its reads and one case's run. */

import { codePointsText } from "@bjornpagen/grizzle-text/text"
import { assert } from "@bjornpagen/testing/assert"
import { array, element, type Gen, int, map, weighted } from "@bjornpagen/testing/gen"
import { agree, exact } from "@bjornpagen/testing/oracle"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import { type PlanNode, planNodes, scannedRows } from "#bench/harness/explain.ts"
import { textArrayParam } from "#compiler/codec/recordset.ts"
import { Text } from "#compiler/public/compute.ts"
import { closedId, int8 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { termSeek } from "#compiler/scalar/regex/admit.ts"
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

/** A store's kinds of entry, a closed roster, as qti-pie's Timeback holds its document roots. */
const kinds = ["item", "test", "stimulus"] as const
type Kind = (typeof kinds)[number]
const Kind = closed.unordered("Kind", kinds)

/** A folded prompt: lowercase, of no byte bound, as Timeback's prompt fold stores it. */
const PromptFold = str.regex("^.*$", "su")

/**
 * A live prompt, as the relation of Timeback's live prompts holds one (qti-pie's LivePrompt, live versions alone): by
 * its entry's identifier and kind, its folded prompt.
 */
const LivePrompt = relation(
	"LivePrompt",
	{ ident: int8, kind: closedId(Kind), promptFolded: PromptFold },
	["ident", "kind"]
)

const store = schema("TrigramContains", [Kind, LivePrompt], [])

/** The call's term, as Timeback's `search=` sends it, folded. */
const term = param("term", PromptFold)

/** The live prompts of a kind holding the call's term, unordered. */
const holding = query(store).rule((r) => {
	const { ident, promptFolded } = v(LivePrompt, "prompt")
	return r
		.match(LivePrompt, { ident, kind: param("kind", closedId(Kind)), promptFolded })
		.where(Text.contains(promptFolded, term))
		.find({ ident })
})

/** The prompts holding the term counted, as Timeback's `search=` total counts its items: a count over the bound rule. */
const holdingCount = query(store).rule((r) => {
	const bound = holding.bind({ kind: param("kind", closedId(Kind)), term })
	const { ident } = v(bound, "held")
	return r.match(bound, { ident }).find({ found: r.count() })
})

/** The store installed through its first migration, with a reader whose workload's indexes the reads earn. */
export const containsTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "trigram contains",
	fixture: store,
	programs: { holdingCount },
	contexts: [],
	label: "trigram_contains",
	ambient: ordinarySession
})

/**
 * The terms a case counts, items' `search=` terms as MasteryTrack sends them, folded: Seekable each but those whose
 * longest run of alphanumerics is under three, and the LIKE specials `%`, `_` and `\`, which the test reads as
 * themselves.
 */
const terms = [
	"fraction",
	"which of the following",
	"tei verification",
	"x",
	"g3",
	"50%",
	"a_b",
	"c:\\d",
	"area of a"
] as const
type Term = (typeof terms)[number]

/** The words a prompt is drawn from, items' prompts' own, so each term is held by some prompts and is dense or rare. */
const words = [
	"which",
	"of",
	"the",
	"following",
	"fraction",
	"area",
	"a",
	"x",
	"g3",
	"50%",
	"a_b",
	"c:\\d",
	"equals",
	"shown"
] as const

/**
 * A case: `prompts` live prompts over the kinds, one in `rare` reading "tei verification form"; the kind counted; the
 * term; and the pg_class state the table stands in as its load ends (test/support/advice.ts PgClassState).
 */
interface ContainsCase {
	readonly prompts: number
	readonly rare: number
	readonly kind: Kind
	readonly term: Term
	readonly state: PgClassState
}

export const containsGen: Gen<ContainsCase> = (s) => ({
	prompts: s.draw(int(20000, 60000)),
	rare: s.draw(int(200, 2000)),
	kind: s.draw(element(kinds)),
	term: s.draw(element(terms)),
	state: s.draw(element(pgClassStates))
})

export type ContainsFeature =
	| "a seekable term"
	| "an unseekable term"
	| "a term holding a LIKE special"
	| `its table ${PgClassState}`

/** The rows of `kind` in `prompts` whose prompt holds `held` by strpos, over a read no index serves: every count's oracle. */
const oracleCount = (connection: CaseConnection, prompts: string, kind: string, held: string) =>
	Effect.map(
		connection.queryValues(
			`SELECT count(*)::int FROM ${prompts} WHERE kind = ${kind} AND strpos(prompt_folded || '', $1) > 0`,
			[held]
		),
		(rows) => Number(rows[0]?.[0])
	)

/** The count a count's statement answers: its one row's, or none, where no row held the term. */
const countOf = (connection: CaseConnection, sql: string, params: ReadonlyArray<string>) =>
	Effect.map(connection.queryValues(sql, params), (rows) => Number(rows[0]?.[0] ?? 0))

/** The plan's nodes that ran on `table` (a node of an arm its gate skipped never runs: no loop). */
const ranOn = (plan: PlanNode, table: string): ReadonlyArray<PlanNode> =>
	Arr.filter([...planNodes(plan)], (n) => Option.contains(n.relation, table) && n.actualLoops > 0)

/** The rows a heap scan fetched: those it returned and those its recheck and its filter removed, over its loops. */
const fetched = (n: PlanNode): number =>
	n.returned.most + n.removedByIndexRecheck.most + n.removedByFilter.most

/** The schema pg_trgm stands in, quoted. */
const trigramSchema = (connection: CaseConnection) =>
	Effect.map(
		connection.queryValues(
			"SELECT quote_ident(n.nspname) FROM pg_catalog.pg_extension AS e JOIN pg_catalog.pg_namespace AS n ON n.oid = e.extnamespace WHERE e.extname = 'pg_trgm'",
			[]
		),
		(rows) => String(rows[0]?.[0])
	)

/**
 * One case in its one transaction, which the case's end rolls back: the prompts stored, the table stood in the case's
 * pg_class state, and the count read with no advice in force (test/support/advice.ts unadvisedRun):
 * - its answer is the oracle's, the rows of the kind whose prompt holds the term by strpos over a read no index serves;
 * - a Seekable term's count reads LivePrompt by one Bitmap Heap Scan of its trigram index alone, fetching at most the
 *   trigram candidates: the rows of any kind whose prompt holds every trigram of the term's words (pg_trgm show_trgm),
 *   a superset of the rows its GIN search of the LIKE pattern returns;
 * - an Unseekable term's count reads at most the kind's rows, none sequentially.
 */
export const runContainsCount = (
	installed: Installed,
	connection: CaseConnection,
	c: ContainsCase,
	k: Case<ContainsFeature>
) =>
	Effect.gen(function* () {
		const session = caseTransaction(connection)
		const names = namesOf(installed)
		const prompts = names.table(LivePrompt)
		const codes = Arr.map(kinds, (kind) => String(names.code(Kind, kind)))
		const vocabulary = `ARRAY[${Arr.join(
			Arr.map(words, (w) => `'${w.replaceAll("'", "''")}'`),
			", "
		)}]::text[]`
		const word = (stride: number): string =>
			`(${vocabulary})[1 + (n * ${String(stride)}) % ${String(words.length)}]`
		const load: StateLoad = {
			tables: [prompts],
			units: c.prompts,
			load: (from, to) =>
				connection.query(
					`INSERT INTO ${prompts} SELECT n, (ARRAY[${Arr.join(codes, ", ")}]::smallint[])[1 + n % 3], CASE WHEN n % ${String(c.rare)} = 0 THEN 'tei verification form ' || n ELSE ${word(7)} || ' ' || ${word(11)} || ' ' || ${word(5)} || ' ' || ${word(3)} END FROM generate_series(${String(from)}, ${String(to)}) AS g(n)`,
					[]
				)
		}
		yield* standIn(session, load, c.state)
		const read = yield* servedRead(
			installed,
			fullWorldRole(installed, store, []),
			holdingCount,
			"the count"
		)
		const values = { kind: c.kind, term: c.term }
		const plan = yield* unadvisedRun(session, read, values)
		const kind = String(names.code(Kind, c.kind))
		yield* agree(
			[
				[
					"the prompts of the kind holding the term by strpos over a read no index serves",
					yield* oracleCount(connection, prompts, kind, c.term)
				],
				["the count", yield* countOf(connection, read.statement.sql, read.params(values))]
			],
			exact
		)
		const table = names.tableIdent(LivePrompt)
		const ran = ranOn(plan, table)
		if (termSeek(c.term) === "seekable") {
			const trigrams = `${yield* trigramSchema(connection)}.show_trgm`
			const [candidates] = yield* connection.queryValues(
				`SELECT count(*)::text FROM ${prompts}, LATERAL (SELECT array_agg(t) AS need FROM unnest(${trigrams}($1)) AS t WHERE t !~ ' ') AS w WHERE ${trigrams}(prompt_folded) @> w.need`,
				[c.term]
			)
			const heap = Arr.filter(ran, (n) => n.nodeType === "Bitmap Heap Scan")
			const other = Arr.filter(
				ran,
				(n) => n.nodeType !== "Bitmap Heap Scan" && n.nodeType !== "Bitmap Index Scan"
			)
			const heapRows = Arr.reduce(heap, 0, (sum, n) => sum + fetched(n))
			assert.ok(
				heap.length === 1 && other.length === 0 && heapRows <= Number(candidates?.[0]),
				`${Formatter.format(c)}: a Seekable count read LivePrompt by ${Arr.join(
					Arr.map(ran, (n) => n.nodeType),
					", "
				)}, fetching ${String(heapRows)} rows past the ${String(candidates?.[0])} trigram candidates\n${read.statement.sql}`
			)
			k.note("a seekable term")
		} else {
			const own = Arr.filter(
				Array.from({ length: c.prompts }, (_, i) => kinds[(i + 1) % 3]),
				(of) => of === c.kind
			).length
			const rows = Arr.reduce(ran, 0, (sum, n) => sum + scannedRows(n))
			const whole = Arr.filter(ran, (n) => n.nodeType === "Seq Scan").length
			assert.ok(
				whole === 0 && rows <= own,
				`${Formatter.format(c)}: an Unseekable count read ${String(rows)} rows of LivePrompt, ${String(whole)} of its scans sequential, past the ${String(own)} of its kind\n${read.statement.sql}`
			)
			k.note("an unseekable term")
		}
		if (/[%_\\]/u.test(c.term)) {
			k.note("a term holding a LIKE special")
		}
		k.note(`its table ${c.state}`)
	})

/**
 * The code points a drawn prompt and term are spelled of: letters, a digit, a space, and LIKE's specials `%`, `_` and
 * `\`, so words, their trigrams and the escaped specials meet.
 */
const alphabet = [0x61, 0x62, 0x63, 0x31, 0x20, 0x25, 0x5f, 0x5c] as const

/** A text drawn over the alphabet, up to twelve characters. */
const textGen = (max: number): Gen<string> =>
	map(array(element(alphabet), { min: 0, max }), codePointsText)

/** A case of the oracle property: the prompts its rows cycle through, the term and the table's pg_class state. */
interface OracleCase {
	readonly prompts: Arr.NonEmptyReadonlyArray<string>
	readonly term: string
	readonly state: PgClassState
}

export const oracleGen: Gen<OracleCase> = (s) => ({
	prompts: [s.draw(textGen(12)), ...s.draw(array(textGen(12), { min: 0, max: 15 }))],
	term: s.draw(weighted<string>([[6, textGen(5)], [1, element(["%", "_", "\\", "%%", "\\%", "a_c"])]])),
	state: s.draw(element(pgClassStates))
})

export type OracleFeature =
	| "a seekable term"
	| "an unseekable term"
	| "the trigram arm ran"
	| "some row held the term"
	| "a term holding a LIKE special"
	| `its table ${PgClassState}`

/** The rows each oracle case stores, its prompts cycled: enough pages that the trigram arm is a bitmap read. */
const oracleRows = 4000

/**
 * One case of the oracle property: rows of one kind whose prompt cycles through the case's prompts, the table stood in
 * the case's pg_class state, and the count read with no advice in force: its answer is the rows whose prompt holds the
 * term by strpos over a read no index serves, whichever arm its seek ran, the trigram arm's LIKE among them.
 */
export const runOracle = (
	installed: Installed,
	connection: CaseConnection,
	c: OracleCase,
	k: Case<OracleFeature>
) =>
	Effect.gen(function* () {
		const session = caseTransaction(connection)
		const names = namesOf(installed)
		const prompts = names.table(LivePrompt)
		const kind = String(names.code(Kind, "item"))
		const load: StateLoad = {
			tables: [prompts],
			units: oracleRows,
			load: (from, to) =>
				connection.query(
					`INSERT INTO ${prompts} SELECT n, ${kind}, ($1::text[])[1 + n % ${String(c.prompts.length)}] FROM generate_series(${String(from)}, ${String(to)}) AS g(n)`,
					[textArrayParam(c.prompts)]
				)
		}
		yield* standIn(session, load, c.state)
		const read = yield* servedRead(
			installed,
			fullWorldRole(installed, store, []),
			holdingCount,
			"the count"
		)
		const values = { kind: "item", term: c.term }
		const plan = yield* unadvisedRun(session, read, values)
		const answer = yield* countOf(connection, read.statement.sql, read.params(values))
		yield* agree(
			[
				[
					"the prompts holding the term by strpos over a read no index serves",
					yield* oracleCount(connection, prompts, kind, c.term)
				],
				["the count", answer]
			],
			exact
		)
		k.note(termSeek(c.term) === "seekable" ? "a seekable term" : "an unseekable term")
		if (
			Arr.some(
				[...planNodes(plan)],
				(n) => n.nodeType === "Bitmap Heap Scan" && n.actualLoops > 0
			)
		) {
			k.note("the trigram arm ran")
		}
		if (answer > 0) {
			k.note("some row held the term")
		}
		if (/[%_\\]/u.test(c.term)) {
			k.note("a term holding a LIKE special")
		}
		k.note(`its table ${c.state}`)
	})
