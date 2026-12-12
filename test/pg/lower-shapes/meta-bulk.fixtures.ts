/**
 * What meta-bulk.test.ts reads: the schema, its template, the space, and each case's run.
 *
 * A listing of one kind's keys in their update order, newest first, each key tested by a metadata string at a clause's
 * path matching the call's pattern (qti-pie's Timeback `metadata.orgId~` and `metadata.authorId~`, read off
 * MetadataString), as a semi-join, an anti-join and a mark join; the strings at the entry's current metadata sequence
 * alone, so the test's right side semi-joins Entry again.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, String as Str } from "effect"
import { type PlanNode, planNodes } from "#bench/harness/explain.ts"
import type { BenchSession } from "#bench/harness/session.ts"
import { outline } from "#bench/query/support/plans.ts"
import { Logic, Text } from "#compiler/public/compute.ts"
import { closedId, int4, int8, natural } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { answered, paged } from "#compiler/public/workload.ts"
import { AdmittedCallPattern } from "#compiler/scalar/regex/admit.ts"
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

/** The kinds of key: a closed code, which identifies no key's rows. */
const Kind = closed.ordered("Kind", ["item", "test"])

const Identifier = str.and(str.bytes(64), str.regex("^.+$", "su"))
const Path = str.and(str.bytes(64), str.regex("^.+$", "su"))
const Value = str.and(str.bytes(256), str.regex("^.*$", "su"))

/** Each live key of a kind: its update instant and the sequence its metadata is stored at (Timeback's LiveEntry). */
const Entry = relation(
	"Entry",
	{ id: Identifier, kind: closedId(Kind), updated: int8, mseq: int4 },
	["id", "kind"]
)

/** Each metadata string of a key's metadata at a sequence, by depth and path (Timeback's MetadataString). */
const Meta = relation(
	"Meta",
	{ id: Identifier, kind: closedId(Kind), seq: int4, depth: natural, path: Path, value: Value },
	["id", "kind", "seq", "depth", "path"]
)

const MetaBulk = schema("MetaBulk", [Kind, Entry, Meta], [])

const kind = param("kind", closedId(Kind))

/** The call's pattern of its metadata `~` clauses, read as upstream's `like_regex … flag "i"`. */
const metaPattern = Text.patternParam("metaPattern", "iu")

/** A metadata `~` clause: the depth and path whose strings it matches. */
const clause = { depth: natural, path: Path } as const

/**
 * Each live key of the kind some string at a clause's path, at the key's current metadata sequence, matches the
 * pattern of (Timeback's metaMatches).
 */
const metaMatches = query(MetaBulk).rule((r) => {
	const clauses = r.relation("clauses", clause)
	const c = v(clauses, "clause")
	const { id, mseq } = v(Entry, "matchedEntry")
	const { value } = v(Meta, "matchedString")
	return r
		.match(clauses, { depth: c.depth, path: c.path })
		.match(Entry, { id, kind, mseq })
		.match(Meta, { depth: c.depth, id, kind, path: c.path, seq: mseq, value })
		.where(Text.matches(value, metaPattern))
		.find({ depth: c.depth, id, path: c.path })
})

/** How a listing tests its keys: some clause matches (semi), none does (anti), or some does or no clause was sent (mark). */
type Test = "semi" | "anti" | "mark"

/** The keys of the kind in update order, newest first, each tested by `test`. */
const listing = (test: Test) =>
	query(MetaBulk)
		.rule((r) => {
			const { id, updated } = v(Entry, "listed")
			const m = metaMatches.bind({ clauses: r.relation("clauses", clause), kind, metaPattern })
			const tested =
				test === "semi"
					? r.exists(m, { id })
					: test === "anti"
						? r.not(m, { id })
						: Logic.or([
								r.exists(m, { id }),
								Logic.not(r.exists(r.relation("clauses", clause), {}))
							])
			return r.match(Entry, { id, kind, updated }).where(tested).find({ id, updated })
		})
		.orderBy(["updated", "desc"], ["id", "asc"])

const listings = { semi: listing("semi"), anti: listing("anti"), mark: listing("mark") } as const

/** The schema installed through its first migration as `grizzle generate` drafts and serves it, paging each listing. */
export const metaBulkTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "meta bulk",
	fixture: MetaBulk,
	programs: {
		semiListing: answered(paged(listings.semi)),
		antiListing: answered(paged(listings.anti)),
		markListing: answered(paged(listings.mark))
	},
	contexts: [],
	label: "meta_bulk",
	ambient: ordinarySession
})

/**
 * How many keys a call's pattern meets: none (the window walks every key to find none), a few (every 97th key's org), or
 * every key that holds an org.
 */
type Selectivity = "none" | "few" | "every"

/** A case: the pg_class state, the test, and how many keys the pattern meets. */
interface Listed {
	readonly state: PgClassState
	readonly test: Test
	readonly selectivity: Selectivity
}

export const listedGen: Gen<Listed> = element<Listed>(
	Arr.flatMap(pgClassStates, (state) =>
		Arr.flatMap(["semi", "anti", "mark"] as const, (test) =>
			Arr.map(["none", "few", "every"] as const, (selectivity) => ({ state, test, selectivity }))
		)
	)
)

export type MetaBulkFeature =
	| `with every table ${PgClassState}`
	| `a ${Test} test`
	| `a pattern meeting ${Selectivity}`

/** The keys the store holds, past one leaf of each index, and the rows a window takes. */
const keys = 3000
const size = 10

/** Key i's identifier, its update instant (the reverse of i, so the window's order is no key order), its sequence. */
const idOf = (i: number): string => `k${Str.padStart(5, "0")(String(i))}`

/**
 * Key i's strings at its current sequence 1: an org at depth 1 for every 4th key (`org-<i mod 97 = 0 ? "hot" : i mod
 * 13>`), an author for every 6th, a note for every key; and a stale org at sequence 0 for every 10th key, which no
 * listing lists (the strings at the entry's current sequence alone).
 */
const loaded = (session: BenchSession, installed: Installed): StateLoad => {
	const names = namesOf(installed)
	const entry = names.table(Entry)
	const meta = names.table(Meta)
	const id = (i: string) => `'k' || lpad(${i}::text, 5, '0')`
	return {
		tables: [entry, meta],
		units: keys,
		load: (from, to) =>
			session
				.values(
					`INSERT INTO ${entry} (id, kind, updated, mseq) SELECT ${id("i")}, 1, ${keys} - i, 1 FROM generate_series(${from}, ${to}) AS g(i)`,
					[]
				)
				.pipe(
					Effect.andThen(
						session.values(
							`INSERT INTO ${meta} (id, kind, seq, depth, path, value)
							 SELECT ${id("i")}, 1, 1, 1, 'orgId', 'org-' || CASE WHEN i % 97 = 0 THEN 'hot' ELSE (i % 13)::text END FROM generate_series(${from}, ${to}) AS g(i) WHERE i % 4 = 0
							 UNION ALL SELECT ${id("i")}, 1, 1, 1, 'authorId', 'author-' || (i % 7)::text FROM generate_series(${from}, ${to}) AS g(i) WHERE i % 6 = 0
							 UNION ALL SELECT ${id("i")}, 1, 1, 1, 'note', 'org-hot note' FROM generate_series(${from}, ${to}) AS g(i)
							 UNION ALL SELECT ${id("i")}, 1, 0, 1, 'orgId', 'org-hot' FROM generate_series(${from}, ${to}) AS g(i) WHERE i % 10 = 0`,
							[]
						)
					),
					Effect.asVoid
				)
	}
}

/** The pattern a case's call states. */
const patternOf = (s: Selectivity): string =>
	s === "none" ? "nomatch" : s === "few" ? "^ORG-HOT$" : "^org-"

/** A case's pattern admitted as the reader admits a call's (adapter/reader/params.ts admittedPatterns), under `iu`. */
const admittedPattern = (source: string): AdmittedCallPattern => {
	const admitted = AdmittedCallPattern.admit(source, "iu")
	assert.ok(admitted.ok, `the case's pattern ${source} is admitted`)
	return admitted.value
}

/** Whether key i holds a string at its current sequence at the orgId or authorId path the case's pattern meets. */
const meets = (i: number, s: Selectivity): boolean =>
	s === "none" ? false : s === "few" ? i % 4 === 0 && i % 97 === 0 : i % 4 === 0

/** Whether key i is listed by `test`: met (semi), not met (anti), met or (no clause is ever sent here) met (mark). */
const listed = (i: number, c: Listed): boolean =>
	c.test === "anti" ? !meets(i, c.selectivity) : meets(i, c.selectivity)

/** Whether a plan holds a node of `type`. */
const holds = (plan: PlanNode, type: string): boolean =>
	Arr.some([...planNodes(plan)], (n) => n.nodeType === type)

/** The most times any node of a plan ran: a probe's per row of what drives it, a SubPlan's per evaluation. */
const mostRuns = (plan: PlanNode): number =>
	Arr.reduce([...planNodes(plan)], 0, (most, n) => Math.max(most, n.actualLoops))

/**
 * How many strings at the orgId or authorId path the case's pattern meets, at any sequence: the rows the set test's
 * tuples hold, each of which the test of the key's current sequence probes Entry once for by its key (the stale org of
 * every 10th key at sequence 0 among them).
 */
const matched = (s: Selectivity): number =>
	s === "none"
		? 0
		: Arr.filter(
				Array.from({ length: keys }, (_, j) => j + 1),
				(i) => meets(i, s)
			).length +
			keys / 10

/**
 * One case in its one transaction, which the case's end rolls back: the keys stored, every table stood in the case's
 * pg_class state, then the listing's first window read, as the reader serves it, with the orgId and authorId clauses.
 * It holds the first `size` keys the test lists, newest first; and its plan with no advice in force (an installation
 * whose planAdvice is "absent") is the set test's (lower/conservative/semi-join/exists.ts setTest): a WindowAgg over the
 * union of Entry's keys and the matched strings' keys, its filler sub-links run once, no Nested Loop, and no node run
 * more often than the strings the pattern meets (the test of each matched string's current sequence, one probe of Entry
 * by its key each), so no side is read per row of the keys the window walks, however the statistics state the tables.
 */
export const runMetaBulk = (
	installed: Installed,
	clone: RolledBack<unknown>,
	c: Listed,
	k: Case<MetaBulkFeature>
) =>
	Effect.gen(function* () {
		const { connection } = clone
		const session = caseTransaction(connection)
		yield* standIn(session, loaded(session, installed), c.state)
		const program =
			c.test === "semi" ? listings.semi : c.test === "anti" ? listings.anti : listings.mark
		const page = yield* servedPageRead(
			installed,
			fullWorldRole(installed, MetaBulk, []),
			program,
			`the keys a ${c.test} test lists`
		)
		const codes = namesOf(installed).installation.names.codes
		const params = {
			kind: "test",
			metaPattern: admittedPattern(patternOf(c.selectivity)),
			clauses: [
				{ depth: 1n, path: "orgId" },
				{ depth: 1n, path: "authorId" }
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
		const expected = Arr.map(
			Arr.take(
				Arr.filter(
					Array.from({ length: keys }, (_, j) => j + 1),
					(i) => listed(i, c)
				),
				size
			),
			(i) => `${keys - i}@${idOf(i)}`
		)
		assert.deepEqual(
			Arr.map(window.keys, (key) => Arr.join(Arr.map(key, String), "@")),
			expected,
			`${Formatter.format(c)}: the first window holds the first keys the test lists, newest first`
		)
		const plan = yield* unadvisedExplain(
			session,
			window.sql,
			Arr.map(window.params, paramInputText)
		)
		assert.ok(
			holds(plan, "WindowAgg") &&
				!holds(plan, "Nested Loop") &&
				mostRuns(plan) <= Math.max(1, matched(c.selectivity)),
			`${Formatter.format(c)}: the window is a set test, a window over both sides, no nested loop and no node run more than the ${matched(c.selectivity)} matched strings\n${window.sql}\n${outline(plan, 0)}`
		)
		k.note(`with every table ${c.state}`)
		k.note(`a ${c.test} test`)
		k.note(`a pattern meeting ${c.selectivity}`)
	})
