/** What same-row.test.ts reads: the schema, its template, the space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import { type PlanNode, planNodes } from "#bench/harness/explain.ts"
import type { BenchSession } from "#bench/harness/session.ts"
import { outline } from "#bench/query/support/plans.ts"
import { Logic } from "#compiler/public/compute.ts"
import { closedId, int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { closed, key, on, relation, schema } from "#compiler/public/schema.ts"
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
const Live = relation("Live", { id: int4, kind: closedId(Kind), at: int4, created: int4 }, [
	"id",
	"kind",
	"at"
])

const Stored = schema("SameRow", [Kind, Live], [key(on(Live, "id", "kind"))])

const kind = param("kind", closedId(Kind))
const clause = { op: int4, value: int4 } as const
const bound = { value: int4 } as const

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

/** Each key of the kind no clause fails (Timeback's matching). */
const matching = query(Stored).rule((r) => {
	const failing = fails.bind({
		clauses: r.relation("clauses", clause),
		kind,
		later: r.relation("later", bound)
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
			later: r.relation("later", bound)
		})
		const { at, created, id } = v(Live, "listed")
		return r.match(listed, { id }).match(Live, { at, created, id, kind }).find({ at, created, id })
	})
	.orderBy(["created", "desc"], ["id", "asc"], ["at", "asc"])

/** The schema installed through its first migration as `grizzle generate` drafts and serves it, paging `sameRowPage`. */
export const sameRowTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "same row",
	fixture: Stored,
	programs: { sameRowPage: answered(paged(sameRowPage)) },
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
	return {
		tables: [live],
		units: c.keys,
		load: (from, to) =>
			Effect.asVoid(
				session.values(
					`INSERT INTO ${live} (id, kind, at, created) SELECT i, 0, 0, i FROM generate_series(${from}, ${to}) AS g(i)`,
					[]
				)
			)
	}
}

/**
 * The plan's reads of a stored table run once for each row of the kind: a scan of a relation looped past half the keys.
 * A read of the call's clauses, a function's rows, is no read of the store.
 */
const perRow = (plan: PlanNode, keys: number): ReadonlyArray<PlanNode> =>
	Arr.filter([...planNodes(plan)], (n) => Option.isSome(n.relation) && n.actualLoops >= keys / 2)

/**
 * One case in its one transaction: the keys stored, every table stood in the case's pg_class state, then the page's
 * first window read as the reader serves it, under one clause no key passes but key `keys` (`id = keys`) and a bound
 * of creation every key passes: the window holds that key alone, and the page tests every key of the kind by both. Its plan with no advice in force reads Live once for
 * each key, the page's walk, and never again at each key's id.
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
		const params = { kind: "item", clauses: [{ op: 0, value: c.keys }], later: [{ value: 0 }] }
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
			Arr.map(perRow(plan, c.keys), (n) => n.nodeType),
			[],
			`${Formatter.format(c)}: nothing but the page's walk runs once a key\n${window.sql}\n${outline(plan, 0)}`
		)
		k.note(`with every table ${c.state}`)
	})
