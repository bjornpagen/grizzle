/** What existence-union.test.ts reads: the schema, its template, the space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, String as Str } from "effect"
import { type PlanNode, planNodes, scannedRows, storedScan } from "#bench/harness/explain.ts"
import type { BenchSession } from "#bench/harness/session.ts"
import { outline } from "#bench/query/support/plans.ts"
import { Logic } from "#compiler/public/compute.ts"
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
	servedRun,
	standIn,
	type StateLoad,
	unadvisedRun
} from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import type { Generated, Installed } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { RolledBack } from "#test/support/substrate/substrate.ts"

/** The kinds of entry: a closed code. */
const Kind = closed.ordered("Kind", ["item", "test"])

const Text = str.bytes(64)

/** Each entry of a kind by its key, its creation, title and owner (qti-pie's TIMEBACK-PERF repro.sql table `e`). */
const Entry = relation(
	"Entry",
	{ kind: closedId(Kind), k: Text, created: int8, title: Text, owner: Text },
	["kind", "k"]
)

/** Each entry's source, a relation of its own beside the entry (qti-pie's SourceBytes, which a rawXml~ clause reads). */
const Source = relation("Source", { kind: closedId(Kind), k: Text, body: Text }, ["kind", "k"])

const Stored = schema("ExistenceUnion", [Kind, Entry, Source], [])

const kind = param("kind", closedId(Kind))
const title = param("title", Text)
const from = param("from", Text)

/**
 * Each key whose entry fails a filter of an identifier range, a title clause and a source clause: its key below the
 * range's start, its title other than the clause's, its owner the one no entry holds, or its source the one no entry's
 * holds (Timeback's required clauses' failure arms, qti-pie's identifier range before its rawXml~ clause), a union of
 * four arms, the three that read the entry's own row before the one that reads its source.
 */
const failing = query(Stored)
	.rule((r) => {
		const f = v(Entry, "ranged")
		return r.match(Entry, { kind, k: f.k }).where(Logic.lt(f.k, from)).find({ k: f.k })
	})
	.rule((r) => {
		const f = v(Entry, "titled")
		return r
			.match(Entry, { kind, k: f.k, title: f.title })
			.where(Logic.ne(f.title, title))
			.find({ k: f.k })
	})
	.rule((r) => {
		const f = v(Entry, "owned")
		return r
			.match(Entry, { kind, k: f.k, owner: f.owner })
			.where(Logic.eq(f.owner, "__none__"))
			.find({ k: f.k })
	})
	.rule((r) => {
		const f = v(Entry, "sourced")
		const s = v(Source, "source")
		return r
			.match(Entry, { kind, k: f.k })
			.match(Source, { kind, k: f.k, body: s.body })
			.where(Logic.eq(s.body, "__none__"))
			.find({ k: f.k })
	})

/** The kind's entries no failure arm holds, in creation order (repro.sql's `fenced`, Timeback's filterTitle). */
const listing = query(Stored)
	.rule((r) => {
		const { k, created } = v(Entry, "listed")
		return r
			.match(Entry, { kind, k, created })
			.where(r.not(failing.bind({ kind, title, from }), { k }))
			.find({ k, created })
	})
	.orderBy(["created", "desc"], ["k", "asc"])

/** The schema installed through its first migration as `grizzle generate` drafts and serves it, reading `listing`. */
export const existenceUnionTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "existence union",
	fixture: Stored,
	programs: { listing },
	contexts: [],
	label: "existence_union",
	ambient: ordinarySession
})

/** A case: the pg_class state of the tables, 20,000 entries of the kind, every 500th at the clause's title. */
interface Union {
	readonly state: PgClassState
}

export const unionGen: Gen<Union> = (s) => ({ state: s.draw(element<PgClassState>(pgClassStates)) })

export type ExistenceUnionFeature = `with every table ${PgClassState}`

/**
 * The entries stored: 20,000, entry g keyed `k<g in six digits>`, titled `title <g mod 500>`, owned by `o<g mod 7>`,
 * its source `b<g>`.
 */
const entries = 20000

/** The key the range starts at: the last 1,001 entries, two of them at the title (19,017 and 19,517). */
const rangeStart = 19000

const keyOf = (g: number): string => `k${Str.padStart(6, "0")(String(g))}`

const loaded = (session: BenchSession, installed: Installed): StateLoad => {
	const names = namesOf(installed)
	const entry = names.table(Entry)
	const source = names.table(Source)
	return {
		tables: [entry, source],
		units: entries,
		load: (from, to) =>
			Effect.andThen(
				session.values(
					`INSERT INTO ${entry} (kind, k, created, title, owner) SELECT 1, 'k' || lpad(g::text, 6, '0'), g, 'title ' || (g % 500), 'o' || (g % 7) FROM generate_series(${from}, ${to}) AS g`,
					[]
				),
				session.values(
					`INSERT INTO ${source} (kind, k, body) SELECT 1, 'k' || lpad(g::text, 6, '0'), 'b' || g FROM generate_series(${from}, ${to}) AS g`,
					[]
				)
			)
	}
}

/** A duplicate elimination run once per row of a reader: a Sort, a Unique or a hash aggregate run in more than one loop. */
const perRowDistinct = (plan: PlanNode): boolean =>
	Arr.some(
		[...planNodes(plan)],
		(n) =>
			(n.nodeType === "Unique" || n.nodeType === "Sort" || n.nodeType === "Aggregate") &&
			n.actualLoops > 1
	)

/** The rows a plan's scans of `table` read over every loop (scannedRows): its reads of the relation. */
const rowsOf = (plan: PlanNode, table: string): number =>
	Arr.reduce(
		Arr.filter([...planNodes(plan)], (n) => storedScan(n) && Option.contains(n.relation, table)),
		0,
		(sum, n) => sum + scannedRows(n)
	)

/**
 * A node that reads every arm before the existence test sees a row: a hash or merge semi- or anti-join (PostgreSQL's
 * pull-up of the test into a join, which builds or sorts its whole inner side), a Merge Append, or a parallel Append,
 * which runs its arms in cost order. Under the test the arms are a correlated subplan's plain Append, run in their
 * stated order, stopping at the first row (nodeAppend.c choose_next_subplan_locally, nodeSubplan.c EXISTS_SUBLINK).
 */
/** PostgreSQL's join types of an existence test pulled up into a join (EXPLAIN's Join Type). */
const existenceJoins: ReadonlyArray<string> = ["Semi", "Anti", "Right Semi", "Right Anti"]

const readsEveryArm = (n: PlanNode): boolean =>
	n.nodeType === "Merge Append" ||
	(n.nodeType === "Append" && n.parallelAware) ||
	((n.nodeType === "Hash Join" || n.nodeType === "Merge Join") &&
		Option.exists(n.joinType, (t) => Arr.contains(existenceJoins, t)))

/**
 * One case in its one transaction, which the case's end rolls back: the entries and sources stored, the tables stood
 * in the case's pg_class state, then `listing` read at the title `title 17` from `k019000` as a served Db of the full
 * world runs it, under its advice and with none in force. It answers the 2 entries at that title in the range, newest
 * first; neither plan sorts, uniques or aggregates a failure arm's rows once per entry; and neither reads a source more
 * often than the entries the arms before it keep, the 2 the range and the title keep, and no plan reads every arm before the test sees a row: the arms under the NOT EXISTS are
 * UNION ALL, whose repeats only the existence test reads (lower/optimize/dedup place.ts repeatsIgnored), so the test
 * stops at the first arm's first row, where a set UNION read every arm, the source too, for each of the 20,000 entries
 * the test was asked at, to deduplicate their rows (qti-pie's UTF8-RAWXML-2: an identifier range beside a rawXml~
 * clause read every key's SourceBytes).
 */
export const runListing = (
	clone: RolledBack<Generated>,
	c: Union,
	k: Case<ExistenceUnionFeature>
) =>
	Effect.gen(function* () {
		const { connection } = clone
		const installed = clone.value.installed
		const session = caseTransaction(connection)
		yield* standIn(session, loaded(session, installed), c.state)
		const what = "the kind's entries at the title in the range"
		const read = yield* servedRead(installed, fullWorldRole(installed, Stored, []), listing, what)
		const params = { kind: "test", title: "title 17", from: keyOf(rangeStart) }
		const rows = yield* connection.queryValues(read.statement.sql, read.params(params))
		const expected = Arr.map(
			Arr.filter(
				Array.from({ length: entries }, (_, i) => entries - i),
				(g) => g % 500 === 17 && g >= rangeStart
			),
			keyOf
		)
		assertThat(
			Arr.map(rows, (row) => String(row.at(-1))),
			multisetOf(expected),
			`${Formatter.format(c)}: ${what}`
		)
		for (const [plan, how] of [
			[yield* servedRun(session, read, params), "under its advice"],
			[yield* unadvisedRun(session, read, params), "with no advice"]
		] as const) {
			const sources = rowsOf(plan, namesOf(installed).tableIdent(Source))
			assert.ok(
				sources <= expected.length,
				`${Formatter.format(c)}: ${what} ${how} reads ${sources} sources, past the ${expected.length} entries the arms before theirs keep\n${read.statement.sql}\n${outline(plan, 0)}`
			)
			assert.ok(
				!Arr.some([...planNodes(plan)], readsEveryArm),
				`${Formatter.format(c)}: ${what} ${how} reads every arm before the test sees a row\n${read.statement.sql}\n${outline(plan, 0)}`
			)
			assert.ok(
				!perRowDistinct(plan),
				`${Formatter.format(c)}: ${what} ${how} deduplicates per row\n${read.statement.sql}\n${outline(plan, 0)}`
			)
		}
		k.note(`with every table ${c.state}`)
	})
