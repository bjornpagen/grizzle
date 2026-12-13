/** What pattern-source.test.ts reads: the schema, its template, the space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import { pagesOf, planNodes, scannedRows } from "#bench/harness/explain.ts"
import type { BenchSession } from "#bench/harness/session.ts"
import { outline } from "#bench/query/support/plans.ts"
import { Text } from "#compiler/public/compute.ts"
import { closedId, int4, int8 } from "#compiler/public/fields.ts"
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

/**
 * The pages one probe planned once may read where it reads its table whole instead: PostgreSQL 19 prices a sequential
 * scan below a descent of the key's index only where the table holds at most this many pages (costsize.c
 * cost_seqscan against cost_index's two random pages), so such a scan of a table counted empty or analysed small is one
 * probe's cost.
 *
 * @limitKind derived
 * @owner test/pg/lower-shapes/pattern-source.test.ts
 * @unit pages of a scan's one loop
 * @scope each sequential scan of Src a probe of one key makes
 * @derivation seq_page_cost 1 per page against cost_index's 2 × random_page_cost 4 = 8 at the defaults
 */
const onePage = 8

/** The kinds of key: a closed code, as Timeback's document roots. */
const Kind = closed.ordered("Kind", ["item", "test"])

/** A source's language: a closed code of two values, a share of the sources no index bounds. */
const Lang = closed.unordered("Lang", ["en", "es"])

/** Each key of a kind at its live version, as Timeback's LiveEntry holds a key's version. */
const Doc = relation("Doc", { kind: closedId(Kind), id: int4, version: int4 }, ["kind", "id"])

/** Each version of a key and the source it was read from, as Timeback's VersionDocument holds a version's source. */
const Ver = relation("Ver", { kind: closedId(Kind), id: int4, number: int4, source: int8 }, [
	"kind",
	"id",
	"number"
])

/** Each source, its language and its text, as Timeback's SourceBytes holds a version's raw document. */
const Src = relation("Src", { source: int8, lang: closedId(Lang), body: str.bytes(32) }, ["source"])

const Store = schema("PatternSource", [Kind, Lang, Doc, Ver, Src], [])

const kind = param("kind", closedId(Kind))

/** A clause of a call: a pattern, and the language of the sources it is tested against. */
const clause = { pattern: Text.patternColumn("u"), lang: closedId(Lang) } as const

/**
 * Each key of the kind some clause's pattern matches the source of its live version in the clause's language, as
 * qti-pie's sourceMatches reads a `rawXml~` clause: the key's version row at its version, the version's source at its
 * key, the match their filter. The clauses reach the source through its language alone, a code.
 */
const sourceMatches = query(Store).rule((r) => {
	const clauses = r.relation("clauses", clause)
	const c = v(clauses, "c")
	const d = v(Doc, "d")
	const { source } = v(Ver, "ver")
	const { body } = v(Src, "src")
	return r
		.match(clauses, { lang: c.lang, pattern: c.pattern })
		.match(Doc, { id: d.id, kind, version: d.version })
		.match(Ver, { id: d.id, kind, number: d.version, source })
		.match(Src, { body, lang: c.lang, source })
		.where(Text.matches(body, c.pattern))
		.find({ id: d.id })
})

/**
 * The keys of the kind some clause matches, a page at a time in id order, as qti-pie's filter<Sort><Dir> lists a kind's
 * keys some `rawXml~` clause holds of: the match an existence test of each key the walk reads.
 */
const matchingPage = query(Store)
	.rule((r) => {
		const held = sourceMatches.bind({ clauses: r.relation("clauses", clause), kind })
		const { id } = v(Doc, "key")
		return r.match(Doc, { id, kind }).where(r.exists(held, { id })).find({ id })
	})
	.orderBy(["id", "asc"])

/** The schema installed through its first migration as `grizzle generate` drafts and serves it, paging matchingPage. */
export const patternSourceTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "pattern source",
	fixture: Store,
	programs: { matchingPage: answered(paged(matchingPage)) },
	contexts: [],
	label: "pattern_source",
	ambient: ordinarySession
})

/**
 * A case: the pg_class state, how many keys of each kind the store holds, and how many versions each key has had
 * before its live one (each version's source a row of Src, in the language of its number's parity, so a language holds
 * about half of every key's sources).
 */
interface SourceCase {
	readonly state: PgClassState
	readonly keys: number
	readonly versions: number
}

export const sourceGen: Gen<SourceCase> = (s) => ({
	state: s.draw(element<PgClassState>(pgClassStates)),
	keys: s.draw(int(1500, 4000)),
	versions: s.draw(int(1, 4))
})

export type SourceFeature = `with its tables ${PgClassState}` | "a key with older versions"

/** The rows a window takes. */
const size = 10

/**
 * The keys of both kinds, item (code 0) and test, each live at its last version, `versions` of them, each version's
 * source `b<id>` in the language of its number's parity: at 1,500 keys Src holds more pages than a probe reads.
 */
const loaded = (session: BenchSession, installed: Installed, c: SourceCase): StateLoad => {
	const names = namesOf(installed)
	const docs = names.table(Doc)
	const vers = names.table(Ver)
	const srcs = names.table(Src)
	const last = c.versions
	return {
		tables: [docs, vers, srcs],
		units: c.keys,
		load: (from, to) =>
			Effect.asVoid(
				Effect.all([
					session.values(
						`INSERT INTO ${docs} (kind, id, version) SELECT k, i, ${String(last)} FROM generate_series(${from}, ${to}) AS g(i), generate_series(0, 1) AS t(k)`,
						[]
					),
					session.values(
						`INSERT INTO ${vers} (kind, id, number, source) SELECT k, i, n, ((k * 10000000 + i) * 10 + n)::bigint FROM generate_series(${from}, ${to}) AS g(i), generate_series(0, 1) AS t(k), generate_series(1, ${String(last)}) AS v(n)`,
						[]
					),
					session.values(
						`INSERT INTO ${srcs} (source, lang, body) SELECT ((k * 10000000 + i) * 10 + n)::bigint, (n % 2)::smallint, 'b' || i::text FROM generate_series(${from}, ${to}) AS g(i), generate_series(0, 1) AS t(k), generate_series(1, ${String(last)}) AS v(n)`,
						[]
					)
				])
			)
	}
}

/**
 * One case in its one transaction, which the case's end rolls back: the keys stored, the tables stood in the case's
 * pg_class state, then the page's first window read as the reader serves it, a clause of each language matching every
 * source, so the window holds the first ten ids. Its plan with no advice in force reads Src at each key the walk reads,
 * the source of its live version, never a language's sources against the clauses: its index scans of Src read at most
 * a row for each key of the kind and each of two windows' keys (a window's first read may test every key of the kind
 * before it takes its ten), and a sequential scan of it at most a loop for each such key, a probe's pages each.
 */
export const runSource = (
	installed: Installed,
	clone: RolledBack<unknown>,
	c: SourceCase,
	k: Case<SourceFeature>
) =>
	Effect.gen(function* () {
		const { connection } = clone
		const session = caseTransaction(connection)
		yield* standIn(session, loaded(session, installed, c), c.state)
		const page = yield* servedPageRead(
			installed,
			fullWorldRole(installed, Store, []),
			matchingPage,
			"the keys some clause matches the source of"
		)
		const codes = namesOf(installed).installation.names.codes
		const params = {
			kind: "item",
			clauses: [
				{ pattern: "^b", lang: "en" },
				{ pattern: "^b", lang: "es" }
			]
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
			Arr.map(window.keys, (key) => Arr.join(Arr.map(key, String), "@")),
			Array.from({ length: size }, (_, i) => String(i + 1)),
			`${Formatter.format(c)}: the first window holds the first ids`
		)
		const plan = yield* unadvisedExplain(
			session,
			window.sql,
			Arr.map(window.params, paramInputText)
		)
		const srcs = namesOf(installed).tableIdent(Src)
		const reads = Arr.filter(
			[...planNodes(plan)],
			(n) => Option.contains(n.relation, srcs) && n.nodeType !== "Bitmap Index Scan"
		)
		const keys = c.keys + 2 * size
		const ranged = Arr.reduce(
			Arr.filter(reads, (n) => n.nodeType !== "Seq Scan"),
			0,
			(sum, n) => sum + scannedRows(n)
		)
		const whole = Arr.filter(
			reads,
			(n) =>
				n.nodeType === "Seq Scan" && (n.actualLoops > keys || pagesOf(n) > onePage * n.actualLoops)
		)
		assert.ok(
			whole.length === 0 && ranged <= keys,
			`${Formatter.format(c)}: Src's index scans read ${String(ranged)} sources, past one a key for the kind's keys and two windows', ${String(keys)}, or ${String(whole.length)} sequential scans of it ran past a probe a key\n${window.sql}\n${outline(plan, 0)}`
		)
		k.note(`with its tables ${c.state}`)
		if (c.versions > 1) {
			k.note("a key with older versions")
		}
	})
