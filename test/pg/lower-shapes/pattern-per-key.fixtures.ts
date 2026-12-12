/** What pattern-per-key.test.ts reads: the schema, its template, the space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, String as Str } from "effect"
import { planNodes, scannedRows } from "#bench/harness/explain.ts"
import type { BenchSession } from "#bench/harness/session.ts"
import { outline } from "#bench/query/support/plans.ts"
import { Text } from "#compiler/public/compute.ts"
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

/** The kinds of key: a closed code, as Timeback's document roots. */
const Kind = closed.ordered("Kind", ["item", "test"])

/** Each key of a kind and its title, as Timeback's LiveEntry holds a key's identifier and folded title. */
const Doc = relation("Doc", { kind: closedId(Kind), id: int4, title: str.bytes(32) }, [
	"kind",
	"id"
])

const Store = schema("PatternPerKey", [Kind, Doc], [])

const kind = param("kind", closedId(Kind))

/** A `title~` clause of a call: its pattern, read blind to case as TimeBack's `~`. */
const clause = { pattern: Text.patternColumn("iu") } as const

/**
 * Each key of the kind some clause's pattern matches the title of, as qti-pie's textMatches reads a `title~` clause:
 * the clauses joined to every key of the kind, the match their filter.
 */
const titleMatches = query(Store).rule((r) => {
	const clauses = r.relation("clauses", clause)
	const c = v(clauses, "c")
	const d = v(Doc, "m")
	return r
		.match(clauses, { pattern: c.pattern })
		.match(Doc, { id: d.id, kind, title: d.title })
		.where(Text.matches(d.title, c.pattern))
		.find({ id: d.id })
})

/**
 * The keys of the kind some clause matches, a page at a time in id order, as qti-pie's filter<Sort><Dir> lists a
 * kind's keys some alternative `~` clause holds of: the match an existence test of each key the walk reads.
 */
const matchingPage = query(Store)
	.rule((r) => {
		const held = titleMatches.bind({ clauses: r.relation("clauses", clause), kind })
		const { id } = v(Doc, "key")
		return r.match(Doc, { id, kind }).where(r.exists(held, { id })).find({ id })
	})
	.orderBy(["id", "asc"])

/** The schema installed through its first migration as `grizzle generate` drafts and serves it, paging matchingPage. */
export const patternPerKeyTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "pattern per key",
	fixture: Store,
	programs: { matchingPage: answered(paged(matchingPage)) },
	contexts: [],
	label: "pattern_per_key",
	ambient: ordinarySession
})

/**
 * A case: the pg_class state, how many keys of the kind the store holds (titles `t<id>`), and how many distinct
 * patterns the call's clauses hold, 9 or more, so every title matches one (each leading digit), some lists past the 32
 * regexes PostgreSQL caches.
 */
interface PerKey {
	readonly state: PgClassState
	readonly keys: number
	readonly patterns: number
}

export const perKeyGen: Gen<PerKey> = (s) => ({
	state: s.draw(element<PgClassState>(pgClassStates)),
	keys: s.draw(int(500, 3000)),
	patterns: s.draw(int(9, 40))
})

export type PerKeyFeature = `with its table ${PgClassState}` | "past the 32 cached regexes"

/** The rows a window takes. */
const size = 10

/** The call's patterns: `^t<d>` for each leading digit d, then the same anchors widened by `.?` again, each distinct. */
const patternsOf = (n: number): ReadonlyArray<string> =>
	Array.from(
		{ length: n },
		(_, j) => `^t${String(1 + (j % 9))}${Str.repeat(Math.floor(j / 9))(".?")}`
	)

/** The keys of both kinds, item (code 0) and test, each titled `t<id>`. */
const loaded = (session: BenchSession, installed: Installed, c: PerKey): StateLoad => {
	const docs = namesOf(installed).table(Doc)
	return {
		tables: [docs],
		units: c.keys,
		load: (from, to) =>
			Effect.asVoid(
				session.values(
					`INSERT INTO ${docs} (kind, id, title) SELECT k, i, 't' || i::text FROM generate_series(${from}, ${to}) AS g(i), generate_series(0, 1) AS t(k)`,
					[]
				)
			)
	}
}

/**
 * One case in its one transaction, which the case's end rolls back: the keys stored, the table stood in the case's
 * pg_class state, then the page's first window read as the reader serves it, every key matching some clause, so the
 * window holds the first ten ids. Its plan with no advice in force scans no CTE once a key, a set of the stored keys
 * derived whole and scanned per key, and reads Doc only by its walk, each key's title its own row's, never read again
 * inside the key's test (sql/same-row.ts); and its regex tests are bounded by the keys the walk reads times the
 * patterns: at most k tests a key, for at most two windows' keys, never the kind's every key.
 */
export const runPerKey = (
	installed: Installed,
	clone: RolledBack<unknown>,
	c: PerKey,
	k: Case<PerKeyFeature>
) =>
	Effect.gen(function* () {
		const { connection } = clone
		const session = caseTransaction(connection)
		yield* standIn(session, loaded(session, installed, c), c.state)
		const page = yield* servedPageRead(
			installed,
			fullWorldRole(installed, Store, []),
			matchingPage,
			"the keys some clause matches"
		)
		const codes = namesOf(installed).installation.names.codes
		const patterns = patternsOf(c.patterns)
		const params = { kind: "item", clauses: Arr.map(patterns, (pattern) => ({ pattern })) }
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
		const nodes = [...planNodes(plan)]
		const perKeyCte = Arr.filter(nodes, (n) => n.nodeType === "CTE Scan" && n.actualLoops > 1)
		const tests = Arr.reduce(
			Arr.filter(nodes, (n) => Option.exists(n.filter, Str.includes(" ~ "))),
			0,
			(sum, n) => sum + scannedRows(n)
		)
		const docs = namesOf(installed).tableIdent(Doc)
		const reread = Arr.filter(nodes, (n) => Option.contains(n.relation, docs) && n.actualLoops > 1)
		assert.ok(
			reread.length === 0,
			`${Formatter.format(c)}: Doc read again inside its own per-key test, ${String(reread.length)} scans of it run once a key, where the key's own row holds the title the test matches\n${window.sql}\n${outline(plan, 0)}`
		)
		const bound = 2 * size * c.patterns
		assert.ok(
			perKeyCte.length === 0 && tests <= bound,
			`${Formatter.format(c)}: ${String(perKeyCte.length)} CTEs scanned once a key, and ${String(tests)} regex tests past the ${String(bound)} of two windows' keys times ${String(c.patterns)} patterns\n${window.sql}\n${outline(plan, 0)}`
		)
		k.note(`with its table ${c.state}`)
		if (c.patterns > 32) {
			k.note("past the 32 cached regexes")
		}
	})
