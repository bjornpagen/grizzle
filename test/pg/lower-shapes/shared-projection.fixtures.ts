/** What shared-projection.test.ts reads: the schema, its template, the space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { type PlanNode, planNodes } from "#bench/harness/explain.ts"
import type { BenchSession } from "#bench/harness/session.ts"
import { Logic } from "#compiler/public/compute.ts"
import { bool, closedId, int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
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

/** The kinds of key: a closed code, which identifies no key's rows (Timeback's item and test kinds). */
const Kind = closed.ordered("Kind", ["item", "test"])

/**
 * Each entry of a key of a kind, by its sequence: whether it is flagged, and the owner sequence it names (qti-pie's
 * LiveEntry).
 */
const Live = relation(
	"Live",
	{ id: int4, kind: closedId(Kind), seq: int4, flag: bool, oseq: int4 },
	["id", "kind", "seq"]
)

/** Each owner change of a key of a kind at a sequence. */
const Owner = relation("Owner", { id: int4, kind: closedId(Kind), seq: int4, owner: int4 }, [
	"id",
	"kind",
	"seq"
])

const Stored = schema("SharedProjection", [Kind, Live, Owner], [])

/** The kind every read is at: a parameter, Timeback's `kind`. */
const kind = param("kind", closedId(Kind))

/** The clauses the reads compare owners with: Timeback's `!=` owner clause's values, a set the call passes. */
const clause = { value: int4 } as const

/**
 * Whether a projection of Live keeps its key: `drops`, (flag, id, oseq), realized behind a DISTINCT, as Timeback's
 * filters read LiveEntry; `keeps`, seq beside them, no DISTINCT.
 */
type Projection = "drops" | "keeps"

/**
 * Each key with an entry unflagged or naming no owner change at a clause's owner, beside each clause: a region over
 * Live's projection, its clauses matched first or last (`clausesFirst`), so the two are two queries of one share key and
 * the projections they read two copies of one (lower/optimize/cte-policy rule 3d), as Timeback's `allFails` and
 * `anyHolds` read LiveEntry's (one query read twice is one node).
 */
const failing = (projection: Projection, clausesFirst: boolean) =>
	query(Stored).rule((r) => {
		const clauses = r.relation("clauses", clause)
		const c = v(clauses, "clause")
		const e = v(Live, "entry")
		const live =
			projection === "drops"
				? { flag: e.flag, id: e.id, kind, oseq: e.oseq }
				: { flag: e.flag, id: e.id, kind, oseq: e.oseq, seq: e.seq }
		return (
			clausesFirst
				? r.match(clauses, { value: c.value }).match(Live, live)
				: r.match(Live, live).match(clauses, { value: c.value })
		)
			.where(
				Logic.or([Logic.not(e.flag), r.not(Owner, { id: e.id, kind, owner: c.value, seq: e.oseq })])
			)
			.find({ id: e.id })
	})

/** How many reads of the projection the page makes per key: one (`failing` alone), two, or three. */
type Readers = 1 | 2 | 3

/**
 * Each key of Live tested at its id by `readers` reads of the projection: no failing entry; two, no failing entry and a
 * failing entry (Timeback's `allFails` beside `anyHolds`, no key both); three, no failing entry, thrice.
 */
const page = (projection: Projection, readers: Readers) =>
	query(Stored).rule((r) => {
		const { id } = v(Live, "key")
		const read = (clausesFirst: boolean) =>
			failing(projection, clausesFirst).bind({ clauses: r.relation("clauses", clause), kind })
		const tests = [
			r.not(read(true), { id }),
			...(readers === 2 ? [r.exists(read(false), { id })] : []),
			...(readers === 3 ? [r.not(read(false), { id }), r.not(read(true), { id })] : [])
		]
		return r.match(Live, { id, kind }).where(Logic.and(tests)).find({ id })
	})

const programs = {
	drops1: page("drops", 1),
	drops2: page("drops", 2),
	drops3: page("drops", 3),
	keeps1: page("keeps", 1),
	keeps2: page("keeps", 2),
	keeps3: page("keeps", 3)
} as const

/** The schema installed through its first migration as `grizzle generate` drafts and serves it, reading each page. */
export const sharedProjectionTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "shared projection",
	fixture: Stored,
	programs,
	contexts: [],
	label: "shared_projection",
	ambient: ordinarySession
})

/**
 * A case: how many keys the store holds, two entries each; the projection the reads make; how many reads; and the
 * pg_class state of every table.
 */
interface Shared {
	readonly keys: number
	readonly projection: Projection
	readonly readers: Readers
	readonly state: PgClassState
}

export const sharedGen: Gen<Shared> = (s) => {
	const state = s.draw(element<PgClassState>(pgClassStates))
	const projection = s.draw(element<Projection>(["drops", "keeps"]))
	const readers = s.draw(element<Readers>([1, 2, 3]))
	return { keys: s.draw(int(300, 800)), projection, readers, state }
}

export type SharedProjectionFeature =
	| `with every table ${PgClassState}`
	| "a projection that drops its key"
	| "a projection read twice or more"

/** The owner every case reads at. */
const theOwner = 7

/**
 * Key i's entries, all of the kind item (code 0), sequences 0 and 1: flagged unless i is a multiple of 3, each naming its own sequence as its owner
 * sequence; and an owner change at the owner for each sequence of an even key, so an odd key's flagged entries fail.
 */
const loaded = (session: BenchSession, installed: Installed, c: Shared): StateLoad => {
	const names = namesOf(installed)
	const live = names.table(Live)
	const owners = names.table(Owner)
	return {
		tables: [live, owners],
		units: c.keys,
		load: (from, to) =>
			Effect.asVoid(
				session
					.values(
						`INSERT INTO ${live} (id, kind, seq, flag, oseq) SELECT i, 0, s, i % 3 <> 0, s FROM generate_series(${from}, ${to}) AS g(i), generate_series(0, 1) AS t(s)`,
						[]
					)
					.pipe(
						Effect.andThen(
							session.values(
								`INSERT INTO ${owners} (id, kind, seq, owner) SELECT i, 0, s, ${theOwner} FROM generate_series(${from}, ${to}) AS g(i), generate_series(0, 1) AS t(s) WHERE i % 2 = 0`,
								[]
							)
						)
					)
			)
	}
}

/**
 * The keys the page answers: key i fails where some entry is unflagged (i a multiple of 3) or names no owner change at
 * the owner (i odd); two reads answer the keys that fail and do not, none.
 */
const expected = (c: Shared): ReadonlyArray<string> =>
	c.readers === 2
		? []
		: Arr.map(
				Arr.filter(
					Array.from({ length: c.keys }, (_, i) => i + 1),
					(i) => i % 3 !== 0 && i % 2 === 0
				),
				String
			)

/** The rows a plan's nodes touched over their loops: those each returned and those its filters removed. */
const touched = (plan: PlanNode): number =>
	Iterator.from(planNodes(plan)).reduce(
		(sum, n) =>
			sum +
			(n.actualRows +
				n.rowsRemovedByFilter +
				n.rowsRemovedByJoinFilter +
				n.rowsRemovedByIndexRecheck) *
				n.actualLoops,
		0
	)

/** Whether a plan scans a CTE: a CTE Scan node anywhere in it. */
const scansCte = (plan: PlanNode): boolean =>
	Iterator.from(planNodes(plan)).some((n) => n.nodeType === "CTE Scan")

/**
 * One case in its one transaction, which the case's end rolls back: the keys stored, every table stood in the case's
 * pg_class state, then the page read as a served Db of the full world runs it, under its carried advice and with none
 * in force, as an installation whose planAdvice is "absent" runs it. It answers the keys `expected` gives; neither plan
 * scans a CTE; and the advised plan, and the unadvised one where pg_class counts each table at scale (`large`, where
 * PostgreSQL's own costs choose an index descent over a scan of a few pages), touch at most a few rows per node and
 * key, each key's tests reading Live by an index descent at its id: never the projection derived once, a MATERIALIZED
 * CTE each key's test scans whole, the square of the keys.
 */
export const runShared = (
	clone: RolledBack<Generated>,
	c: Shared,
	k: Case<SharedProjectionFeature>
) =>
	Effect.gen(function* () {
		const { connection } = clone
		const installed = clone.value.installed
		const session = caseTransaction(connection)
		yield* standIn(session, loaded(session, installed, c), c.state)
		const program = programs[`${c.projection}${c.readers}`]
		const what = `the page of ${c.readers} reads of the projection that ${c.projection} its key`
		const read = yield* servedRead(installed, fullWorldRole(installed, Stored, []), program, what)
		const rows = yield* connection.queryValues(
			read.statement.sql,
			read.params({ clauses: [{ value: theOwner }], kind: "item" })
		)
		assertThat(
			Arr.map(rows, ([key]) => String(key)),
			multisetOf(expected(c)),
			`${Formatter.format(c)}: ${what}`
		)
		const advised = yield* servedRun(session, read, {
			clauses: [{ value: theOwner }],
			kind: "item"
		})
		const unadvised = yield* unadvisedRun(session, read, {
			clauses: [{ value: theOwner }],
			kind: "item"
		})
		const bounded = c.state === "large" ? [advised, unadvised] : [advised]
		for (const [plan, how] of [
			[advised, "under its advice"],
			[unadvised, "with no advice"]
		] as const) {
			assert.ok(
				!scansCte(plan),
				`${Formatter.format(c)}: ${what} ${how} scans a CTE\n${read.statement.sql}`
			)
			const nodes = Arr.fromIterable(planNodes(plan)).length
			const bound = nodes * c.keys * 4
			const work = touched(plan)
			assert.ok(
				!bounded.includes(plan) || work <= bound,
				`${Formatter.format(c)}: ${what} ${how} touched ${work} rows over its ${nodes} plan nodes, at most ${bound}, 4 for each node and key\n${read.statement.sql}`
			)
		}
		k.note(`with every table ${c.state}`)
		if (c.projection === "drops") {
			k.note("a projection that drops its key")
		}
		if (c.readers > 1) {
			k.note("a projection read twice or more")
		}
	})
