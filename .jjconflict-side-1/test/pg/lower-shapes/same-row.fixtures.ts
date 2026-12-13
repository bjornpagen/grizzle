/** What same-row.test.ts reads: the schema, its template, the space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Number as Num, Option } from "effect"
import { type PlanNode, planNodes, scannedRows } from "#bench/harness/explain.ts"
import type { BenchSession } from "#bench/harness/session.ts"
import { outline } from "#bench/query/support/plans.ts"
import { Logic, Text } from "#compiler/public/compute.ts"
import { closedId, int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { closed, key, on, relation, schema } from "#compiler/public/schema.ts"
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

/** The kinds of key: a closed code, which identifies no key's rows. */
const Kind = closed.ordered("Kind", ["item", "test"])

/**
 * Each live entry of a key of a kind, at its change `at`, keyed by all three and by its id and kind (Timeback's
 * LiveEntry, `(identifier, kind, at)`, and its law "Entry live once", a key's one live entry): a test at a key's id and
 * kind reads the key's one row, whatever column it reads.
 */
const Live = relation(
	"Live",
	{ id: int4, kind: closedId(Kind), at: int4, created: int4, updated: int4, owner: int4 },
	["id", "kind", "at"]
)

/** Each owner of a key, by its sequence: Timeback's DocumentOwner, read at a live entry's `ownerSeq`. */
const Owner = relation(
	"Owner",
	{ id: int4, kind: closedId(Kind), seq: int4, name: str.bytes(16) },
	["id", "kind", "seq"]
)

const Stored = schema("SameRow", [Kind, Live, Owner], [key(on(Live, "id", "kind"))])

const kind = param("kind", closedId(Kind))
const clause = { op: int4, value: int4 } as const
const bound = { value: int4 } as const
/** A required `owner~` clause: its number and its pattern, read blind to case (Timeback's matchAll). */
const ownerClause = { clause: int4, pattern: Text.patternColumn("iu") } as const

/**
 * Each key whose owner a clause's pattern matches, by clause (Timeback's textMatches `owner` rule): the key's live
 * entry at its id and kind, then its owner at the entry's `owner` sequence.
 */
const ownerMatches = query(Stored).rule((r) => {
	const clauses = r.relation("clauses", ownerClause)
	const c = v(clauses, "ownerClause")
	const e = v(Live, "owned")
	const { name } = v(Owner, "ownerOf")
	return r
		.match(clauses, { clause: c.clause, pattern: c.pattern })
		.match(Live, { id: e.id, kind, owner: e.owner })
		.match(Owner, { id: e.id, kind, name, seq: e.owner })
		.where(Text.matches(name, c.pattern))
		.find({ clause: c.clause, id: e.id })
})

/**
 * Each entry's key that fails a required clause (Timeback's allFails): its id one of `clauses` (op 0 an equality the id
 * differs from, op 1 a lower bound it is under), the identifier arm, which reads the key's columns alone; or its
 * creation under one of `later`'s bounds, the title arm's form, which reads a column past the key, the key's one row's.
 */
const fails = query(Stored)
	.rule((r) => {
		const clauses = r.relation("clauses", clause)
		const c = v(clauses, "clause")
		const e = v(Live, "failing")
		return r
			.match(clauses, { op: c.op, value: c.value })
			.match(Live, { id: e.id, kind })
			.where(
				Logic.or([
					Logic.and([Logic.eq(c.op, 0), Logic.ne(e.id, c.value)]),
					Logic.and([Logic.eq(c.op, 1), Logic.lt(e.id, c.value)])
				])
			)
			.find({ id: e.id })
	})
	.rule((r) => {
		const later = r.relation("later", bound)
		const b = v(later, "bound")
		const e = v(Live, "early")
		return r
			.match(later, { value: b.value })
			.where(r.exists(later, {}))
			.match(Live, { created: e.created, id: e.id, kind })
			.where(Logic.lt(e.created, b.value))
			.find({ id: e.id })
	})
	.rule((r) => {
		const since = r.relation("since", bound)
		const b = v(since, "since")
		const e = v(Live, "stale")
		return r
			.match(since, { value: b.value })
			.where(r.exists(since, {}))
			.match(Live, { id: e.id, kind, updated: e.updated })
			.where(Logic.lt(e.updated, b.value))
			.find({ id: e.id })
	})
	.rule((r) => {
		const until = r.relation("until", bound)
		const b = v(until, "until")
		const e = v(Live, "fresh")
		return r
			.match(until, { value: b.value })
			.where(r.exists(until, {}))
			.match(Live, { id: e.id, kind, updated: e.updated })
			.where(Logic.gt(e.updated, b.value))
			.find({ id: e.id })
	})
	.rule((r) => {
		const owners = r.relation("owners", ownerClause)
		const matched = ownerMatches.bind({ clauses: owners, kind })
		const c = v(owners, "owners")
		const e = v(Live, "unowned")
		return r
			.match(owners, { clause: c.clause })
			.where(r.exists(owners, {}))
			.match(Live, { id: e.id, kind })
			.where(r.not(matched, { clause: c.clause, id: e.id }))
			.find({ id: e.id })
	})

/** Each key of the kind no clause fails (Timeback's matching). */
const matching = query(Stored).rule((r) => {
	const failing = fails.bind({
		clauses: r.relation("clauses", clause),
		kind,
		later: r.relation("later", bound),
		owners: r.relation("owners", ownerClause),
		since: r.relation("since", bound),
		until: r.relation("until", bound)
	})
	const { id } = v(Live, "matched")
	return r.match(Live, { id, kind }).where(r.not(failing, { id })).find({ id })
})

/** The kind's entries whose key matches, newest first (Timeback's filterCreatedAtDesc over filteredOf). */
const sameRowPage = query(Stored)
	.rule((r) => {
		const listed = matching.bind({
			clauses: r.relation("clauses", clause),
			kind,
			later: r.relation("later", bound),
			owners: r.relation("owners", ownerClause),
			since: r.relation("since", bound),
			until: r.relation("until", bound)
		})
		const { at, created, id } = v(Live, "listed")
		return r.match(listed, { id }).match(Live, { at, created, id, kind }).find({ at, created, id })
	})
	.orderBy(["created", "desc"], ["id", "asc"], ["at", "asc"])

/**
 * The kind's entries whose key matches, by id (Timeback's filterIdentifierAsc over filteredOf, a keyset sweep of an
 * `updatedAt` window): the walk is Live's own rows in id order, each key tested at its own row.
 */
const sameRowSweep = query(Stored)
	.rule((r) => {
		const listed = matching.bind({
			clauses: r.relation("clauses", clause),
			kind,
			later: r.relation("later", bound),
			owners: r.relation("owners", ownerClause),
			since: r.relation("since", bound),
			until: r.relation("until", bound)
		})
		const { at, id } = v(Live, "swept")
		return r.match(listed, { id }).match(Live, { at, id, kind }).find({ at, id })
	})
	.orderBy(["id", "asc"], ["at", "asc"])

/**
 * The schema installed through its first migration as `grizzle generate` drafts and serves it, paging `sameRowPage`
 * and `sameRowSweep`.
 */
export const sameRowTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "same row",
	fixture: Stored,
	programs: {
		sameRowPage: answered(paged(sameRowPage)),
		sameRowSweep: answered(paged(sameRowSweep))
	},
	contexts: [],
	label: "same_row",
	ambient: ordinarySession
})

/** A case: the pg_class state and how many keys the store holds. */
interface Keys {
	readonly state: PgClassState
	readonly keys: number
}

export const keysGen: Gen<Keys> = (s) => ({
	state: s.draw(element<PgClassState>(pgClassStates)),
	keys: 3000
})

export type SameRowFeature = `with every table ${PgClassState}`

/** The rows a window takes. */
const size = 10

/** Key i's one entry, of the kind item (code 0), at 0, created i. */
const loaded = (session: BenchSession, installed: Installed, c: Keys): StateLoad => {
	const live = namesOf(installed).table(Live)
	const owners = namesOf(installed).table(Owner)
	return {
		tables: [live, owners],
		units: c.keys,
		load: (from, to) =>
			Effect.gen(function* () {
				yield* session.values(
					`INSERT INTO ${live} (id, kind, at, created, updated, owner) SELECT i, 0, 0, i, (i * ${stride}) % ${c.keys}, 1 FROM generate_series(${from}, ${to}) AS g(i)`,
					[]
				)
				yield* session.values(
					`INSERT INTO ${owners} (id, kind, seq, name) SELECT i, 0, 1, 'o' || i::text FROM generate_series(${from}, ${to}) AS g(i)`,
					[]
				)
			})
	}
}

/**
 * The plan's reads of a stored table run once for each row of the kind: a scan of a relation looped past half the keys.
 * A read of the call's clauses, a function's rows, is no read of the store.
 */
const perRow = (plan: PlanNode, keys: number, live: string): ReadonlyArray<PlanNode> =>
	Arr.filter(
		[...planNodes(plan)],
		(n) => Option.contains(n.relation, live) && n.actualLoops >= keys / 2
	)

/**
 * One case in its one transaction: the keys stored, every table stood in the case's pg_class state, then the page's
 * first window read as the reader serves it, under one clause no key passes but key `keys` (`id = keys`), a bound of
 * creation every key passes and an owner~ clause every key's owner (`o<id>`) matches: the window holds that key alone,
 * and the page tests every key of the kind by all three. Its plan with no advice in force reads Live once for each key,
 * the page's walk, and never again at each key's id; Owner, read at each key's owner, is no read of Live.
 */
export const runSameRow = (
	installed: Installed,
	clone: RolledBack<unknown>,
	c: Keys,
	k: Case<SameRowFeature>
) =>
	Effect.gen(function* () {
		const { connection } = clone
		const session = caseTransaction(connection)
		yield* standIn(session, loaded(session, installed, c), c.state)
		const page = yield* servedPageRead(
			installed,
			fullWorldRole(installed, Stored, []),
			sameRowPage,
			"the kind's keys no clause fails"
		)
		const codes = namesOf(installed).installation.names.codes
		const params = {
			kind: "item",
			clauses: [{ op: 0, value: c.keys }],
			later: [{ value: 0 }],
			owners: [{ clause: 1, pattern: "^o" }],
			since: [],
			until: []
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
			[`${c.keys}@${c.keys}`],
			`${Formatter.format(c)}: the window holds the one key no clause fails\n${window.sql}`
		)
		const plan = yield* unadvisedExplain(
			session,
			window.sql,
			Arr.map(window.params, paramInputText)
		)
		assert.deepEqual(
			Arr.map(perRow(plan, c.keys, namesOf(installed).tableIdent(Live)), (n) => n.nodeType),
			[],
			`${Formatter.format(c)}: nothing but the page's walk reads Live once a key\n${window.sql}\n${outline(plan, 0)}`
		)
		yield* sweptOnce(installed, clone, c)
		k.note(`with every table ${c.state}`)
	})

/**
 * The `updated` window the sweep reads, [since, until]: 45 of 3,000 keys, 1.5%, scattered over the ids by `stride`, as
 * Primer's keyset sweeps read a 2-day `updatedAt` window at about 1.5% of a kind's keys.
 */
const since = 1000
const until = 1044

/** The multiplier that scatters `updated` over the ids, `(id * stride) % keys`: prime to 3,000, so a permutation. */
const stride = 67

/**
 * The sweep (Timeback's filterIdentifierAsc under an updatedAt window, Primer's keyset sweep): its first window and the
 * window after that window's last key, each the next ten ids the window holds. Each plan with no advice in force reads
 * Live by its walk alone, once (no node of Live looped), and at most two buffers a walked key: a key's heap tuple and
 * its share of the walk's index pages, each at most one.
 */
const sweptOnce = (installed: Installed, clone: RolledBack<unknown>, c: Keys) =>
	Effect.gen(function* () {
		const { connection } = clone
		const session = caseTransaction(connection)
		const sweep = yield* servedPageRead(
			installed,
			fullWorldRole(installed, Stored, []),
			sameRowSweep,
			"the kind's keys updated in the window, by id"
		)
		const codes = namesOf(installed).installation.names.codes
		const params = {
			kind: "item",
			clauses: [],
			later: [],
			owners: [],
			since: [{ value: since }],
			until: [{ value: until }]
		}
		const held = Arr.filter(
			Array.from({ length: c.keys }, (_, i) => i + 1),
			(id) => Num.between({ minimum: since, maximum: until })((id * stride) % c.keys)
		)
		const live = namesOf(installed).tableIdent(Live)
		const first = yield* runWindow(
			sweep.runtime,
			connection,
			params,
			codes,
			{ kind: "start" },
			size
		)
		const last = Arr.last(first.keys)
		if (Option.isNone(last)) {
			return assert.fail(`${Formatter.format(c)}: the sweep's first window holds a key`)
		}
		const next = yield* runWindow(
			sweep.runtime,
			connection,
			params,
			codes,
			{ kind: "after", key: last.value },
			size
		)
		for (const [window, expected] of [
			[first, Arr.take(held, size)],
			[next, Arr.take(Arr.drop(held, size), size)]
		] as const) {
			assert.deepEqual(
				Arr.map(window.keys, (key) => String(key[0])),
				Arr.map(expected, String),
				`${Formatter.format(c)}: the sweep's window holds the next ids the window holds\n${window.sql}`
			)
			const plan = yield* unadvisedExplain(
				session,
				window.sql,
				Arr.map(window.params, paramInputText)
			)
			const nodes = [...planNodes(plan)]
			const reads = Arr.filter(nodes, (n) => Option.contains(n.relation, live))
			const walked = Arr.reduce(reads, 0, (sum, n) => sum + scannedRows(n))
			const buffers = plan.buffers.sharedHit + plan.buffers.sharedRead
			assert.ok(
				Arr.every(reads, (n) => n.actualLoops <= 1) && buffers <= 2 * walked,
				`${Formatter.format(c)}: the sweep reads Live by its walk alone, ${String(walked)} keys in ${String(buffers)} buffers, ${(buffers / Math.max(walked, 1)).toFixed(2)} a key (at most 2)\n${window.sql}\n${outline(plan, 0)}`
			)
		}
	})
