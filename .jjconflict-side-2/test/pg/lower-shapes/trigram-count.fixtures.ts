/** What trigram-count.test.ts reads: its schema, its reads and one case's run. */

import { codePointsText } from "@bjornpagen/grizzle-text/text"
import { assert } from "@bjornpagen/testing/assert"
import { array, boolean, element, type Gen, int, map, weighted } from "@bjornpagen/testing/gen"
import { agree, exact } from "@bjornpagen/testing/oracle"
import type { Case } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect, Formatter, Option, Predicate } from "effect"
import { type PlanNode, planNodes, scannedRows } from "#bench/harness/explain.ts"
import { textArrayParam } from "#compiler/codec/recordset.ts"
import { trustedJson } from "#compiler/core/trusted.ts"
import { Logic, Text } from "#compiler/public/compute.ts"
import { closedId, int8 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { answered, paged } from "#compiler/public/workload.ts"
import { AdmittedCallPattern } from "#compiler/scalar/regex/admit.ts"
import {
	caseTransaction,
	fullWorldRole,
	type PgClassState,
	pgClassStates,
	servedPageRead,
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
import { patternOver } from "#test/support/unit/text/generators.ts"

/** A store's kinds of entry, a closed roster, as qti-pie's Timeback holds its document roots. */
const kinds = ["item", "test", "stimulus"] as const
type Kind = (typeof kinds)[number]
const Kind = closed.unordered("Kind", kinds)

/** A folded text: a title's or an identifier's, lowercase, as Timeback's fold stores them. */
const Folded = str.bytes(256)

/** A live entry, as Timeback's LiveEntry holds one: by its identifier, its kind and its version's instant. */
const Live = relation(
	"Live",
	{ ident: int8, kind: closedId(Kind), at: int8, titleFolded: Folded, identFolded: Folded },
	["ident", "kind", "at"]
)

const store = schema("TrigramCount", [Kind, Live], [])

/** The call's pattern, read blind to case, as Timeback's `query=` reads it. */
const q = Text.patternParam("q", "isu")

/** The live entries of a kind whose folded title or identifier holds a match of the call's pattern, unordered. */
const matches = query(store).rule((r) => {
	const { ident, at, titleFolded, identFolded } = v(Live, "live")
	return r
		.match(Live, { ident, kind: param("kind", closedId(Kind)), at, titleFolded, identFolded })
		.where(Logic.or([Text.matches(titleFolded, q), Text.matches(identFolded, q)]))
		.find({ ident, at })
})

/** The matches counted, as Timeback's patternCountOf counts them: a count over the bound rule. */
const matchCount = query(store).rule((r) => {
	const bound = matches.bind({ kind: param("kind", closedId(Kind)), q })
	const { ident, at } = v(bound, "matched")
	return r.match(bound, { ident, at }).find({ found: r.count() })
})

/** The matches paged in identifier order each way, as Timeback's patternIdentifierAsc and patternIdentifierDesc page them. */
const matchPages = {
	asc: matches.orderBy(["ident", "asc"], ["at", "asc"]),
	desc: matches.orderBy(["ident", "desc"], ["at", "desc"])
} as const

/** The store installed through its first migration, with a reader whose workload's indexes the reads earn. */
export const trigramTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "trigram count",
	fixture: store,
	programs: {
		matchCount,
		matchPageAsc: answered(paged(matchPages.asc)),
		matchPageDesc: answered(paged(matchPages.desc))
	},
	contexts: [],
	label: "trigram_count",
	ambient: ordinarySession
})

/**
 * The patterns a case counts, Timeback's own `query=` calls (qti-pie FILTER-F), each with its literal factor, the run of
 * words every match holds: Seekable each but `G3`, whose longest run of alphanumerics is two.
 */
const patterns = {
	"TEI Verification Form": { literal: "tei verification form", seek: "seekable" },
	"Alpha Math STAAR G4.2017": { literal: "alpha math staar g4", seek: "seekable" },
	"Alpha Standardized": { literal: "alpha standardized", seek: "seekable" },
	Alpha: { literal: "alpha", seek: "seekable" },
	G3: { literal: "g3", seek: "unseekable" },
	"^_test-": { literal: "_test-", seek: "seekable" }
} as const
type Pattern = keyof typeof patterns
const patternNames = [
	"TEI Verification Form",
	"Alpha Math STAAR G4.2017",
	"Alpha Standardized",
	"Alpha",
	"G3",
	"^_test-"
] as const satisfies ReadonlyArray<Pattern>

/** The words a title is drawn from, Timeback's titles' own, so each pattern matches some rows and is dense or rare. */
const words = [
	"alpha",
	"math",
	"staar",
	"g4.2017",
	"standardized",
	"reading",
	"language",
	"g3",
	"quiz",
	"unit",
	"science",
	"lesson",
	"review"
] as const

/**
 * A case: `entries` entries over the kinds, one in `rare` titled as the rare test "TEI Verification Form"; the kind
 * counted; the pattern; and the pg_class state the table stands in as its load ends (test/support/advice.ts
 * PgClassState).
 */
interface TrigramCase {
	readonly entries: number
	readonly rare: number
	readonly kind: Kind
	readonly pattern: Pattern
	readonly state: PgClassState
}

export const trigramGen: Gen<TrigramCase> = (s) => ({
	entries: s.draw(int(20000, 60000)),
	rare: s.draw(int(200, 2000)),
	kind: s.draw(element(kinds)),
	pattern: s.draw(element(patternNames)),
	state: s.draw(element(pgClassStates))
})

export type TrigramFeature =
	| "a seekable pattern"
	| "an unseekable pattern"
	| `its table ${PgClassState}`

/**
 * The rows of `kind` in `live` whose title or identifier `~` the pattern's ARE, over a read no index serves, each subject
 * an expression no index holds: the oracle of every count.
 */
const oracleCount = (
	connection: CaseConnection,
	live: string,
	kind: string,
	pattern: AdmittedCallPattern
) =>
	Effect.map(
		connection.queryValues(
			`SELECT count(*)::int FROM ${live} WHERE kind = ${kind} AND ((title_folded || '') ~ $1 OR (ident_folded || '') ~ $1)`,
			[pattern.are]
		),
		(rows) => Number(rows[0]?.[0])
	)

/** The count a count's statement answers: its one row's, or none, where no row matched (its GROUP BY true groups none). */
const countOf = (connection: CaseConnection, sql: string, params: ReadonlyArray<string>) =>
	Effect.map(connection.queryValues(sql, params), (rows) => Number(rows[0]?.[0] ?? 0))

/** The plan's nodes that ran on `table` (a node of an arm its gate skipped never runs: no loop). */
const ranOn = (plan: PlanNode, table: string): ReadonlyArray<PlanNode> =>
	Arr.filter([...planNodes(plan)], (n) => Option.contains(n.relation, table) && n.actualLoops > 0)

/** The rows a heap scan fetched: those it returned and those its recheck and its filter removed, over its loops. */
const fetched = (n: PlanNode): number =>
	n.returned.most + n.removedByIndexRecheck.most + n.removedByFilter.most

/**
 * One case in its one transaction, which the case's end rolls back: the entries stored, the table stood in the case's
 * pg_class state, and the count read with no advice in force (test/support/advice.ts unadvisedRun):
 * - its answer is the oracle's, the rows of the kind whose title or identifier `~` the pattern's ARE over a read no
 *   index serves (each subject an expression no index holds);
 * - a Seekable pattern's count reads Live through a BitmapOr of its trigram indexes and a Bitmap Heap Scan alone, which
 *   fetches at most the trigram candidates: the rows of any kind whose title or identifier holds every trigram of the
 *   pattern's literal factor inside a word (pg_trgm show_trgm), a superset of the rows its GIN search returns;
 * - an Unseekable pattern's count reads the kind's rows as today, its index range, none sequential, at most its rows.
 */
export const runTrigramCount = (
	installed: Installed,
	connection: CaseConnection,
	c: TrigramCase,
	k: Case<TrigramFeature>
) =>
	Effect.gen(function* () {
		const session = caseTransaction(connection)
		const names = namesOf(installed)
		const live = names.table(Live)
		const codes = Arr.map(kinds, (kind) => String(names.code(Kind, kind)))
		const vocabulary = `ARRAY[${Arr.join(
			Arr.map(words, (w) => `'${w}'`),
			", "
		)}]::text[]`
		const word = (stride: number): string =>
			`(${vocabulary})[1 + (n * ${String(stride)}) % ${String(words.length)}]`
		const load: StateLoad = {
			tables: [live],
			units: c.entries,
			load: (from, to) =>
				connection.query(
					`INSERT INTO ${live} SELECT n, (ARRAY[${Arr.join(codes, ", ")}]::smallint[])[1 + n % 3], 1, CASE WHEN n % ${String(c.rare)} = 0 THEN 'tei verification form ' || n ELSE ${word(7)} || ' ' || ${word(11)} || ' ' || ${word(5)} END, CASE WHEN n % 50 = 0 THEN '_test-' ELSE 'qti-' END || n FROM generate_series(${String(from)}, ${String(to)}) AS g(n)`,
					[]
				)
		}
		yield* standIn(session, load, c.state)
		const read = yield* servedRead(
			installed,
			fullWorldRole(installed, store, []),
			matchCount,
			"the count"
		)
		const admitted = AdmittedCallPattern.admit(c.pattern, "isu")
		assert.ok(admitted.ok, `${c.pattern} is admitted`)
		const pattern = admitted.value
		assert.ok(
			pattern.seek === patterns[c.pattern].seek,
			`${c.pattern} is ${patterns[c.pattern].seek}, its admission ${pattern.seek}`
		)
		const values = { kind: c.kind, q: pattern }
		const plan = yield* unadvisedRun(session, read, values)
		/** The count's rows: one, its count, or none where no row matched (its GROUP BY true groups no row). */
		const kind = String(names.code(Kind, c.kind))
		yield* agree(
			[
				[
					"the count's rows `~` matches over a read no index serves",
					yield* oracleCount(connection, live, kind, pattern)
				],
				["the count", yield* countOf(connection, read.statement.sql, read.params(values))]
			],
			exact
		)
		const table = names.tableIdent(Live)
		const [stored] = yield* connection.queryValues(
			`SELECT count(*)::int FROM pg_catalog.pg_index AS i JOIN pg_catalog.pg_class AS c ON c.oid = i.indexrelid JOIN pg_catalog.pg_am AS a ON a.oid = c.relam WHERE i.indrelid = '${live}'::regclass AND a.amname = 'gin' AND c.reloptions @> ARRAY['fastupdate=off']`,
			[]
		)
		assert.ok(
			stored?.[0] === 2,
			`${Formatter.format(c)}: Live holds ${String(stored?.[0])} GIN indexes stored with fastupdate off, not its two trigram indexes`
		)
		const ran = ranOn(plan, table)
		if (pattern.seek === "seekable") {
			const [schema] = yield* connection.queryValues(
				"SELECT quote_ident(n.nspname) FROM pg_catalog.pg_extension AS e JOIN pg_catalog.pg_namespace AS n ON n.oid = e.extnamespace WHERE e.extname = 'pg_trgm'",
				[]
			)
			const trigrams = `${String(schema?.[0])}.show_trgm`
			const [candidates] = yield* connection.queryValues(
				`SELECT count(*)::text FROM ${live}, LATERAL (SELECT array_agg(t) AS need FROM unnest(${trigrams}($1)) AS t WHERE t !~ ' ') AS w WHERE ${trigrams}(title_folded) @> w.need OR ${trigrams}(ident_folded) @> w.need`,
				[patterns[c.pattern].literal]
			)
			const heap = Arr.filter(ran, (n) => n.nodeType === "Bitmap Heap Scan")
			const other = Arr.filter(
				ran,
				(n) => n.nodeType !== "Bitmap Heap Scan" && n.nodeType !== "Bitmap Index Scan"
			)
			const ored = Arr.some(
				[...planNodes(plan)],
				(n) => n.nodeType === "BitmapOr" && n.actualLoops > 0
			)
			const heapRows = Arr.reduce(heap, 0, (sum, n) => sum + fetched(n))
			assert.ok(
				heap.length === 1 && other.length === 0 && ored && heapRows <= Number(candidates?.[0]),
				`${Formatter.format(c)}: a Seekable count read Live by ${Arr.join(
					Arr.map(ran, (n) => n.nodeType),
					", "
				)}, a BitmapOr ${ored ? "among them" : "none"}, fetching ${String(heapRows)} rows past the ${String(candidates?.[0])} trigram candidates\n${read.statement.sql}`
			)
			k.note("a seekable pattern")
		} else {
			const own = Arr.filter(
				Array.from({ length: c.entries }, (_, i) => kinds[(i + 1) % 3]),
				(of) => of === c.kind
			).length
			const rows = Arr.reduce(ran, 0, (sum, n) => sum + scannedRows(n))
			const whole = Arr.filter(ran, (n) => n.nodeType === "Seq Scan").length
			assert.ok(
				whole === 0 && rows <= own,
				`${Formatter.format(c)}: an Unseekable count read ${String(rows)} rows of Live, ${String(whole)} of its scans sequential, past the ${String(own)} of its kind\n${read.statement.sql}`
			)
			k.note("an unseekable pattern")
		}
		k.note(`its table ${c.state}`)
	})

/** The code points a drawn title and pattern are spelled of: letters of both cases, a digit, a space, a hyphen, an underscore and a dot, so words, their trigrams and the patterns' literal runs meet. */
const alphabet = [0x61, 0x62, 0x63, 0x41, 0x42, 0x31, 0x20, 0x2d, 0x5f, 0x2e] as const

/**
 * A call's pattern a drawn case counts: one over the alphabet (test/support/unit/text/generators.ts patternOver), or one
 * of the constructs a call's grammar reads beside it that pg_trgm's extraction treats apart (trgm_regexp.c): a
 * lookahead or lookbehind of either sense, treated as satisfied; a POSIX class, a color of many characters; and a
 * repetition past a graph's expansion.
 */
const sourceGen: Gen<string> = weighted<string>([
	[6, patternOver(alphabet)],
	[
		1,
		element(["ab(?=c)c", "ab(?!x)c", "(?<=a)bca", "(?<!x)abc", "[[:alpha:]]bc", "a[[:digit:]]c"])
	],
	[1, element(["(abc){3}", "a.c", "(?:ab|bc)ca", "a{3,}b", "^abc", "abc$"])]
])

/** A title drawn over the alphabet, up to twelve characters. */
const titleGen: Gen<string> = map(array(element(alphabet), { min: 0, max: 12 }), codePointsText)

/** A case of the oracle property: the titles its rows cycle through, the pattern and the table's pg_class state. */
interface OracleCase {
	readonly titles: Arr.NonEmptyReadonlyArray<string>
	readonly source: string
	readonly state: PgClassState
}

export const oracleGen: Gen<OracleCase> = (s) => ({
	titles: [s.draw(titleGen), ...s.draw(array(titleGen, { min: 0, max: 15 }))],
	source: s.draw(sourceGen),
	state: s.draw(element(pgClassStates))
})

export type OracleFeature =
	| "a seekable pattern"
	| "an unseekable pattern"
	| "the trigram arm ran"
	| "some row matched"
	| `its table ${PgClassState}`

/** The rows each oracle case stores, its titles cycled: enough pages that the large state's count makes the trigram arm a bitmap read. */
const oracleRows = 4000

/**
 * One case of the oracle property: rows of one kind whose title cycles through the case's titles, the table stood in the
 * case's pg_class state, and the count read with no advice in force: its answer is the rows `~` the pattern's ARE over
 * a read no index serves, whichever arm its seek ran, the trigram arm's GIN search, which pg_trgm extracts from the
 * pattern's graph at execution, among them.
 */
export const runOracle = (
	installed: Installed,
	connection: CaseConnection,
	c: OracleCase,
	k: Case<OracleFeature>
) =>
	Effect.gen(function* () {
		const admitted = AdmittedCallPattern.admit(c.source, "isu")
		if (!admitted.ok) {
			return
		}
		const pattern = admitted.value
		const session = caseTransaction(connection)
		const names = namesOf(installed)
		const live = names.table(Live)
		const kind = String(names.code(Kind, "test"))
		const load: StateLoad = {
			tables: [live],
			units: oracleRows,
			load: (from, to) =>
				connection.query(
					`INSERT INTO ${live} SELECT n, ${kind}, 1, ($1::text[])[1 + n % ${String(c.titles.length)}], 'qti-' || n FROM generate_series(${String(from)}, ${String(to)}) AS g(n)`,
					[textArrayParam(c.titles)]
				)
		}
		yield* standIn(session, load, c.state)
		const read = yield* servedRead(
			installed,
			fullWorldRole(installed, store, []),
			matchCount,
			"the count"
		)
		const values = { kind: "test", q: pattern }
		const plan = yield* unadvisedRun(session, read, values)
		const answer = yield* countOf(connection, read.statement.sql, read.params(values))
		yield* agree(
			[
				[
					"the count's rows `~` matches over a read no index serves",
					yield* oracleCount(connection, live, kind, pattern)
				],
				["the count", answer]
			],
			exact
		)
		k.note(pattern.seek === "seekable" ? "a seekable pattern" : "an unseekable pattern")
		if (Arr.some([...planNodes(plan)], (n) => n.nodeType === "BitmapOr" && n.actualLoops > 0)) {
			k.note("the trigram arm ran")
		}
		if (answer > 0) {
			k.note("some row matched")
		}
		k.note(`its table ${c.state}`)
	})

/** A case of the upkeep witness: the entries stored, the folds a case writes again, and the table's pg_class state. */
interface UpkeepCase {
	readonly entries: number
	readonly writes: number
	readonly state: PgClassState
}

export const upkeepGen: Gen<UpkeepCase> = (s) => ({
	entries: s.draw(int(2000, 20000)),
	writes: s.draw(int(1, 40)),
	state: s.draw(element(pgClassStates))
})

export type UpkeepFeature = "one write" | "many writes" | `its table ${PgClassState}`

/** `o`'s member `key`, where it is a record holding one. */
const member = (o: unknown, key: string): unknown =>
	Predicate.isObject(o) && Predicate.hasProperty(o, key) ? o[key] : undefined

/** A count a plan's JSON states, none where it states no number. */
const counted = (o: unknown): number => (typeof o === "number" ? o : 0)

/** The shared buffers an EXPLAIN (FORMAT JSON)'s root touched, hit or read, every node below it and its index updates among them. */
const touched = (explained: unknown): number => {
	const plans: unknown = typeof explained === "string" ? trustedJson<unknown>(explained) : explained
	const root = member(Arr.isArray(plans) ? plans[0] : undefined, "Plan")
	return counted(member(root, "Shared Hit Blocks")) + counted(member(root, "Shared Read Blocks"))
}

/**
 * One case of the upkeep witness: entries stored with their trigram indexes, and `writes` of them given a new version
 * of a new title, each write a LiveEntry upkeep's insert of a version whose fold changed, its trigrams put into each GIN
 * index's entry tree at once (fastupdate off): each write touches at most a few pages a trigram of its new folds and a few an index of the table
 * (O(t log E), the descent of each entry and each B-tree), never a merge of a pending list of earlier writes into the
 * tree (ginfast.c ginInsertCleanup), which a pending list's write pays whenever the list passes its limit.
 */
export const runUpkeep = (
	installed: Installed,
	connection: CaseConnection,
	c: UpkeepCase,
	k: Case<UpkeepFeature>
) =>
	Effect.gen(function* () {
		const session = caseTransaction(connection)
		const names = namesOf(installed)
		const live = names.table(Live)
		const codes = Arr.map(kinds, (kind) => String(names.code(Kind, kind)))
		const load: StateLoad = {
			tables: [live],
			units: c.entries,
			load: (from, to) =>
				connection.query(
					`INSERT INTO ${live} SELECT n, (ARRAY[${Arr.join(codes, ", ")}]::smallint[])[1 + n % 3], 1, 'alpha math staar ' || n, 'qti-' || n FROM generate_series(${String(from)}, ${String(to)}) AS g(n)`,
					[]
				)
		}
		yield* standIn(session, load, c.state)
		const [schema] = yield* connection.queryValues(
			"SELECT quote_ident(n.nspname) FROM pg_catalog.pg_extension AS e JOIN pg_catalog.pg_namespace AS n ON n.oid = e.extnamespace WHERE e.extname = 'pg_trgm'",
			[]
		)
		const trigrams = `${String(schema?.[0])}.show_trgm`
		const [indexes] = yield* connection.queryValues(
			`SELECT count(*)::int FROM pg_catalog.pg_index WHERE indrelid = '${live}'::regclass`,
			[]
		)
		for (let i = 1; i <= c.writes; i++) {
			const ident = String(1 + ((i * 7919) % c.entries))
			const title = `tei verification form review ${String(i)}`
			const folded = `qti-${ident}`
			const [t] = yield* connection.queryValues(
				`SELECT (cardinality(${trigrams}($1)) + cardinality(${trigrams}($2)))::int`,
				[title, folded]
			)
			const [explained] = yield* connection.queryValues(
				`EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, FORMAT JSON) INSERT INTO ${live} SELECT ident, kind, at + 1, $1, $2 FROM ${live} WHERE ident = ${ident} AND at = 1`,
				[title, folded]
			)
			const spent = touched(explained?.[0])
			const budget = 4 * Number(t?.[0]) + 4 * Number(indexes?.[0]) + 16
			assert.ok(
				spent <= budget,
				`${Formatter.format(c)}: write ${String(i)} touched ${String(spent)} buffers, past its budget ${String(budget)} for ${String(t?.[0])} trigrams over ${String(indexes?.[0])} indexes`
			)
		}
		k.note(c.writes === 1 ? "one write" : "many writes")
		k.note(`its table ${c.state}`)
	})

/** A bool placeholder, `$n::boolean`, as a pattern's seek prints. */
const seekPlaceholder = regex("\\$[0-9]+::boolean")

/** A case of the page witness: the direction its matches are paged in. */
export const pageGen = map(boolean, (ascending): "asc" | "desc" => (ascending ? "asc" : "desc"))

/**
 * A paged read of a call pattern's matches holds no seek: each of its reads is ordered by its level, a window's by its
 * LIMIT and its whole read's by its ORDER BY, and the binder splits by a seek only a read its level reads in no order
 * of its own (sql/bind.ts Binder `#seekSplit`, `#unordered`), so its rows as a served paged member compiles them, its
 * whole read and each window's request read as main's grizzle read them (docs/open-work.md TRGM-PAGES).
 */
export const runPage = (installed: Installed, direction: "asc" | "desc") =>
	Effect.gen(function* () {
		const page = yield* servedPageRead(
			installed,
			fullWorldRole(installed, store, []),
			matchPages[direction],
			"the matches' page"
		)
		const rows = yield* servedRead(
			installed,
			fullWorldRole(installed, store, []),
			matchPages[direction],
			"the matches' page's rows"
		)
		const texts = [
			rows.statement.sql,
			...Arr.map(page.compiled.template.optimized, (s) => s.sql),
			...Arr.map(page.scope.statements, (s) => s.sql)
		]
		const seeking = Arr.filter(texts, (sql) => seekPlaceholder.test(sql))
		assert.ok(
			seeking.length === 0,
			`a page's statements hold a bool placeholder, a pattern's seek:\n${Arr.join(seeking, "\n")}`
		)
	})
