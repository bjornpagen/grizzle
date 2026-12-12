/** What existence-union.test.ts reads: the schema, its template, the space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, String as Str } from "effect"
import { type PlanNode, planNodes } from "#bench/harness/explain.ts"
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

const Stored = schema("ExistenceUnion", [Kind, Entry], [])

const kind = param("kind", closedId(Kind))
const title = param("title", Text)

/**
 * Each key whose entry fails a filter of a title clause: its title other than the clause's, or its owner the one no
 * entry holds (Timeback's required clauses' failure arms), a union of two arms.
 */
const failing = query(Stored)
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

/** The kind's entries no failure arm holds, in creation order (repro.sql's `fenced`, Timeback's filterTitle). */
const listing = query(Stored)
	.rule((r) => {
		const { k, created } = v(Entry, "listed")
		return r
			.match(Entry, { kind, k, created })
			.where(r.not(failing.bind({ kind, title }), { k }))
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

/** A case: the pg_class state of the table, 20,000 entries of the kind, every 500th at the clause's title. */
interface Union {
	readonly state: PgClassState
}

export const unionGen: Gen<Union> = (s) => ({ state: s.draw(element<PgClassState>(pgClassStates)) })

export type ExistenceUnionFeature = `with every table ${PgClassState}`

/** The entries stored: 20,000, entry g titled `title <g mod 500>`, owned by `o<g mod 7>`. */
const entries = 20000

const loaded = (session: BenchSession, installed: Installed): StateLoad => {
	const table = namesOf(installed).table(Entry)
	return {
		tables: [table],
		units: entries,
		load: (from, to) =>
			Effect.asVoid(
				session.values(
					`INSERT INTO ${table} (kind, k, created, title, owner) SELECT 1, 'k' || lpad(g::text, 6, '0'), g, 'title ' || (g % 500), 'o' || (g % 7) FROM generate_series(${from}, ${to}) AS g`,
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

/**
 * One case in its one transaction, which the case's end rolls back: the entries stored, the table stood in the case's
 * pg_class state, then `listing` read at the title `title 17` as a served Db of the full world runs it, under its
 * advice and with none in force. It answers the 40 entries at that title in creation order, newest first; and neither
 * plan sorts, uniques or aggregates a failure arm's rows once per entry: the arms under the NOT EXISTS are UNION ALL,
 * whose repeats only the existence test reads (lower/optimize/dedup place.ts repeatsIgnored), where a set UNION sorted
 * them for each entry the test was asked at.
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
		const what = "the kind's entries at the title"
		const read = yield* servedRead(installed, fullWorldRole(installed, Stored, []), listing, what)
		const params = { kind: "test", title: "title 17" }
		const rows = yield* connection.queryValues(read.statement.sql, read.params(params))
		const expected = Arr.map(
			Arr.filter(
				Array.from({ length: entries }, (_, i) => entries - i),
				(g) => g % 500 === 17
			),
			(g) => `k${Str.padStart(6, "0")(String(g))}`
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
			assert.ok(
				!perRowDistinct(plan),
				`${Formatter.format(c)}: ${what} ${how} deduplicates per row\n${read.statement.sql}\n${outline(plan, 0)}`
			)
		}
		k.note(`with every table ${c.state}`)
	})
