/** What owner-page.test.ts reads: the schema, its template, the space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { type PlanNode, planNodes } from "#bench/harness/explain.ts"
import type { BenchSession } from "#bench/harness/session.ts"
import { outline } from "#bench/query/support/plans.ts"
import { Logic } from "#compiler/public/compute.ts"
import { bool, closedId, int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { closed, derived, relation, schema } from "#compiler/public/schema.ts"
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

/** The kinds of key: a closed code, which identifies no key's rows. */
const Kind = closed.ordered("Kind", ["item", "test"])

/** Each entry of a key of a kind, by its sequence: whether it is flagged, and the owner sequence it names. */
const Live = relation(
	"Live",
	{ id: int4, kind: closedId(Kind), seq: int4, flag: bool, oseq: int4 },
	["id", "kind", "seq"]
)

/**
 * Each owner change of a key of a kind at a sequence, keyed under its owner, so an owner's keys of a kind are one range
 * of its key in the page's order (Timeback's LiveOwner index over its sort).
 */
const Owner = relation("Owner", { id: int4, kind: closedId(Kind), seq: int4, owner: int4 }, [
	"owner",
	"kind",
	"seq",
	"id"
])

const Stored = schema("OwnerPage", [Kind, Live, Owner], [])

/** Each key's owner at each sequence, `at` its sequence (Timeback's LiveOwner, the owner's keys in the page's order). */
const Owned = derived(
	"Owned",
	query(Stored).rule((r) => {
		const o = v(Owner, "owned")
		return r
			.match(Owner, { id: o.id, kind: o.kind, owner: o.owner, seq: o.seq })
			.find({ at: o.seq, id: o.id, kind: o.kind, owner: o.owner })
	})
)

const Level = schema.extend([Stored], "OwnerPageLevel", [Owned], [])

const kind = param("kind", closedId(Kind))
const owner = param("owner", int4)
const clause = { value: int4 } as const

/**
 * Each key with an entry unflagged or naming no owner change at a clause's owner, beside each clause, its clauses
 * matched first or last (`clausesFirst`): two queries of one share key, the projections of Live they read two copies
 * of one (Timeback's `allFails`, read by each filter of a listing).
 */
const failing = (clausesFirst: boolean) =>
	query(Level).rule((r) => {
		const clauses = r.relation("clauses", clause)
		const c = v(clauses, "clause")
		const e = v(Live, "entry")
		const live = { flag: e.flag, id: e.id, kind, oseq: e.oseq }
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

/**
 * The owner's keys of the kind in sequence and id order, each tested at its key by two reads of `failing`
 * (Timeback's filterOwnerCreatedAtAsc: one range of the owner's keys, each tested per key).
 */
const ownerPage = query(Level)
	.rule((r) => {
		const { at, id } = v(Owned, "key")
		const read = (clausesFirst: boolean) =>
			failing(clausesFirst).bind({ clauses: r.relation("clauses", clause), kind })
		return r
			.match(Owned, { at, id, kind, owner })
			.where(Logic.and([r.not(read(true), { id }), r.not(read(false), { id })]))
			.find({ at, id })
	})
	.orderBy(["at", "asc"], ["id", "asc"])

/** The schema installed through its first migration as `grizzle generate` drafts and serves it, paging `ownerPage`. */
export const ownerPageTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "owner page",
	fixture: Level,
	programs: { ownerPage: answered(paged(ownerPage)) },
	contexts: [],
	label: "owner_page",
	ambient: ordinarySession
})

/** A case: the pg_class state and how many keys the store holds (3,000, every fifth the owner's, past one leaf of each index). */
interface Owners {
	readonly state: PgClassState
	readonly keys: number
}

export const ownersGen: Gen<Owners> = (s) => ({
	state: s.draw(element<PgClassState>(pgClassStates)),
	keys: 3000
})

export type OwnerPageFeature = `with every table ${PgClassState}`

/** The owner the page reads, and the rows a window takes. */
const theOwner = 7
const size = 10

/**
 * Key i's entries, all of the kind item (code 0), sequences 0 and 1, flagged unless i is a multiple of 3, each naming
 * owner sequence 0; and its owner change at sequence 0, the page's owner for a multiple of 5, another else.
 */
const loaded = (session: BenchSession, installed: Installed, c: Owners): StateLoad => {
	const names = namesOf(installed)
	const live = names.table(Live)
	const owners = names.table(Owner)
	return {
		tables: [live, owners],
		units: c.keys,
		load: (from, to) =>
			session
				.values(
					`INSERT INTO ${live} (id, kind, seq, flag, oseq) SELECT i, 0, s, i % 3 <> 0, 0 FROM generate_series(${from}, ${to}) AS g(i), generate_series(0, 1) AS t(s)`,
					[]
				)
				.pipe(
					Effect.andThen(
						session.values(
							`INSERT INTO ${owners} (id, kind, seq, owner) SELECT i, 0, 0, CASE WHEN i % 5 = 0 THEN ${theOwner} ELSE 3 END FROM generate_series(${from}, ${to}) AS g(i)`,
							[]
						)
					),
					Effect.asVoid
				)
	}
}

/** Whether a plan holds a node of one of `types`. */
const holds = (plan: PlanNode, types: ReadonlyArray<string>): boolean =>
	Arr.some([...planNodes(plan)], (n) => types.includes(n.nodeType))

/**
 * Whether a plan sorts the page: a sort run once, over the window's rows; a key's own DISTINCT of its few entries, run
 * per key inside its test, is no sort of the page.
 */
const pageSorted = (plan: PlanNode): boolean =>
	Arr.some(
		[...planNodes(plan)],
		(n) => (n.nodeType === "Sort" || n.nodeType === "Incremental Sort") && n.actualLoops <= 1
	)

/**
 * The states whose plan is a cost, not a proof: where the planner counts the tables few or knows nothing of them, a
 * scan and a sort of the owner's few counted rows cost less than a walk (page-walk.fixtures.ts `priced`).
 */
const priced = (c: Owners): boolean => c.state !== "analyzed" && c.state !== "large"

/**
 * One case in its one transaction, which the case's end rolls back: the keys stored, every table stood in the case's
 * pg_class state, then the page's first window read, as the reader serves it. It holds the owner's first ten keys that
 * no test fails, multiples of 5 and of no 3, in id order; its plan with no advice in force (an installation whose
 * planAdvice is "absent") scans no CTE: each key's tests read Live and Owner at that key, never a set of the owner's keys
 * derived whole for the statement and scanned per key; and where the statistics state the tables as they stand
 * (`priced`), it sorts no page (`pageSorted`) and scans no table whole: one range of the owner's keys in the page's
 * order, stopping at the window's end.
 */
export const runOwnerPage = (
	installed: Installed,
	clone: RolledBack<unknown>,
	c: Owners,
	k: Case<OwnerPageFeature>
) =>
	Effect.gen(function* () {
		const { connection } = clone
		const session = caseTransaction(connection)
		yield* standIn(session, loaded(session, installed, c), c.state)
		const page = yield* servedPageRead(
			installed,
			fullWorldRole(installed, Level, []),
			ownerPage,
			"the owner's keys no test fails"
		)
		const codes = namesOf(installed).installation.names.codes
		const params = { kind: "item", owner: theOwner, clauses: [{ value: theOwner }] }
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
					Array.from({ length: c.keys }, (_, i) => i + 1),
					(i) => i % 5 === 0 && i % 3 !== 0
				),
				size
			),
			(i) => `0@${i}`
		)
		assert.deepEqual(
			Arr.map(window.keys, (key) => Arr.join(Arr.map(key, String), "@")),
			expected,
			`${Formatter.format(c)}: the first window holds the owner's first keys no test fails`
		)
		const plan = yield* unadvisedExplain(
			session,
			window.sql,
			Arr.map(window.params, paramInputText)
		)
		assert.ok(
			!holds(plan, ["CTE Scan"]),
			`${Formatter.format(c)}: the window scans no CTE\n${window.sql}`
		)
		assert.ok(
			priced(c) || (!pageSorted(plan) && !holds(plan, ["Seq Scan"])),
			`${Formatter.format(c)}: the window sorts nothing and scans no table whole\n${window.sql}\n${outline(plan, 0)}`
		)
		k.note(`with every table ${c.state}`)
	})
