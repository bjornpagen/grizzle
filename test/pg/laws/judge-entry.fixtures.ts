/** What judge-entry.test.ts reads: its schemas, one per size, their templates, its space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, String as Str } from "effect"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { quoteIdent, quoteString } from "#compiler/core/text.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	type AnySchema,
	check,
	contained,
	derived,
	mutable,
	on,
	relation,
	schema,
	select,
	type Statement,
	unit
} from "#compiler/public/schema.ts"
import { relationBuilder } from "#compiler/schema/relation.ts"
import type { AnyRelation } from "#compiler/types/schema/relation.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { pgCluster } from "#test/support/env.ts"
import { type Installed, migratedTemplate, noPlaceholders } from "#test/support/install-migrate.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { refusalOf } from "#test/support/substrate.ts"
import { openSession, type RawSession } from "#test/support/substrate/session.ts"
import { ownerSession, type SubstrateShape } from "#test/support/substrate/substrate.ts"

/** A learner's visits, keyed by the learner first. */
const Visit = relation("Visit", { child: int4, at: int4 }, ["child", "at"])
/** The answers a learner gave in a visit, in the learner's unit. */
const Answer = relation("Answer", { child: int4, at: int4, n: int4 }, ["child", "at", "n"])

/**
 * The installation's sizes: the pairs of relations beside Visit and Answer, each pair one containment the judge holds,
 * so each size's judge holds the more tables the more pairs, while the write the case makes stays Visit's and Answer's.
 */
const sizes = [1, 8, 32] as const
type Size = (typeof sizes)[number]

/** The learner's two relations, each mutable in the learner's unit, which a rule over a query of them reads. */
const Learner = schema(
	"JudgeEntry",
	[Visit, Answer],
	[mutable(Visit), mutable(Answer), unit("Learner", { child: int4 }, "keyed")]
)

/**
 * The answers at no visit of their learner, which Visited forbids: a negation of Visit under each answer of a
 * nonnegative number, by the learner alone, so it is live and Visited is judged whole over its definition in the
 * learner's unit (as test/pg/laws/rule-dispatch's). Stated as a rule over a query, which the judge holds, where the
 * containment of the answers in their visits, a containment into a relation a write changes, is held by its own row
 * triggers (laws/model/plan.ts changingTargetDischarge) and never enters the judge.
 */
const Unvisited = derived(
	"Unvisited",
	query(Learner).rule((r) => {
		const { child, at, n } = v(Answer, "a")
		return r
			.match(Answer, { child, at, n })
			.where(Logic.ge(n, 0), r.not(Visit, { child, at }))
			.find({ child, at, n })
	})
)

/**
 * The schema of `pairs` pairs beside the learner's two relations: no answer of a nonnegative number at no visit
 * (Visited over `Unvisited`), and each pair's selected rows of `ZpadNA`, mutable in its unit, lie in `ZpadNB`, which no
 * write changes, so the containment is the judge's whole (laws/model/plan.ts containmentDischarge) and each A a table
 * the judge captures and a rule's part reads. Each pair's names sort after Visit's and Answer's, so the learner's
 * tables keep their tags and parts at every size (physical/ddl/rules.ts tagOf, partsOf). A pair is built by its name at
 * run time, as the compile benchmark's generated relations are (bench/compile/schema.ts), each typed by its fields.
 */
const sized = (pairs: Size): AnySchema => {
	const pads = Array.from({ length: pairs }, (_, i) => ({
		a: relationBuilder(`Zpad${i}A`, { k: int4, v: int4 }, ["k"], []),
		b: relationBuilder(`Zpad${i}B`, { k: int4 }, ["k"], [])
	}))
	const relations: ReadonlyArray<AnyRelation> = Arr.flatMap(pads, (p) => [p.a, p.b])
	const statements: ReadonlyArray<Statement> = [
		...Arr.map(pads, (p) => mutable(p.a)),
		...Arr.map(pads, (p) =>
			contained(
				on(
					select(p.a, (a) => Logic.ge(a.v, 0)),
					"k"
				),
				on(p.b, "k")
			)
		),
		unit("Pad", { k: int4 }, "keyed"),
		check("Visited", Unvisited, (u) => Logic.lt(u.n, 0))
	]
	return schema.extend([Learner], "JudgeEntry_1", [Unvisited, ...relations], statements)
}

/** The schema of `pairs` pairs (`sized`) installed through its first migration, with no login. */
const templateOf = (pairs: Size) =>
	migratedTemplate({
		declaredIn: import.meta,
		name: `judge entry, ${pairs} pairs`,
		content: { schema: "JudgeEntry", logins: [], pairs },
		versions: [{ schema: sized(pairs), declarations: noDeclarations }],
		options: {
			label: `judge_entry_${pairs}`,
			extensions: [],
			compile: fixtureInstallation,
			ambient: ordinarySession,
			review: noPlaceholders
		}
	})

export const entryTemplates = {
	small: templateOf(1),
	medium: templateOf(8),
	large: templateOf(32)
} as const

/**
 * A case's write, the same at every size: Visit's and Answer's rows alone, two answers in two statements, two captures
 * of one transaction, which arm its judge once.
 */
export const writes = [
	"a visit and two answers inserted",
	"an answer inserted under a stored visit",
	"a stored answer deleted"
] as const
export type Write = (typeof writes)[number]

export const writeGen: Gen<Write> = (s) => s.draw(element(writes))

/** The statements of each write that a capture logs, by their place: Visit's insert logs nothing, its only side olds. */
const capturing: Readonly<Record<Write, ReadonlyArray<number>>> = {
	"a visit and two answers inserted": [1, 2],
	"an answer inserted under a stored visit": [0],
	"a stored answer deleted": [0]
}

/**
 * The statements of `write`, in their order, each writing one judged table; where `broken` names one of them, that one
 * breaks Visited in its place, its own rows alone (`brokenAt`), each other as the write states it.
 */
const statementsOf = (
	installed: Installed,
	write: Write,
	broken: number | "none"
): ReadonlyArray<string> =>
	Arr.map(lawfulOf(installed, write), (sql, at) =>
		at === broken ? brokenAt(installed, write) : sql
	)

/**
 * A statement of `write` that breaks Visited by its own rows alone: an answer at a visit no row states, or, where the
 * write deletes, the stored visit under the stored answer deleted in its place.
 */
const brokenAt = (installed: Installed, write: Write): string => {
	const names = namesOf(installed)
	return write === "a stored answer deleted"
		? `DELETE FROM ${names.table(Visit)} WHERE child = 1 AND at = 1`
		: `INSERT INTO ${names.table(Answer)} (child, at, n) VALUES (1, 9, 3)`
}

/** The statements of `write`, in their order, each writing one judged table, Visited kept. */
const lawfulOf = (installed: Installed, write: Write): ReadonlyArray<string> => {
	const names = namesOf(installed)
	switch (write) {
		case "a visit and two answers inserted":
			return [
				`INSERT INTO ${names.table(Visit)} (child, at) VALUES (1, 2)`,
				`INSERT INTO ${names.table(Answer)} (child, at, n) VALUES (1, 2, 1)`,
				`INSERT INTO ${names.table(Answer)} (child, at, n) VALUES (1, 2, 2)`
			]
		case "an answer inserted under a stored visit":
			return [`INSERT INTO ${names.table(Answer)} (child, at, n) VALUES (1, 1, 2)`]
		case "a stored answer deleted":
			return [`DELETE FROM ${names.table(Answer)} WHERE child = 1 AND at = 1 AND n = 1`]
	}
}

/** What a size's COMMIT planned of the judge's: each statement planned, its normalized text, and its length in bytes. */
interface Planned {
	readonly texts: ReadonlyArray<string>
	readonly bytes: number
}

/**
 * The statements PostgreSQL planned below the client's own (pg_stat_statements, toplevel false, its plans past
 * `before`'s): the judge's, its parts' and blocks', and the captures', each once by its query id, its normalized text
 * with the installation's schema, whose name each template draws for itself, read as `S`, so two sizes' texts are
 * compared by what the compiler made of them alone.
 */
const plannedSince = (
	statistics: RawSession,
	substrate: SubstrateShape,
	installed: Installed,
	before: ReadonlyMap<string, number>
): Effect.Effect<Planned> =>
	statistics
		.values(
			"SELECT s.queryid::text, s.plans::int8, s.query FROM public.pg_stat_statements AS s JOIN pg_catalog.pg_database AS d ON d.oid = s.dbid WHERE d.datname = $1::text AND NOT s.toplevel ORDER BY s.queryid",
			[substrate.database]
		)
		.pipe(
			Effect.orDie,
			Effect.map((rows): Planned => {
				const texts = Arr.flatMap(rows, (row) => {
					const plans = Number(row[1])
					return plans > (before.get(String(row[0])) ?? 0)
						? [Str.replaceAll(installed.schema, "S")(String(row[2]))]
						: []
				})
				return {
					texts,
					bytes: Arr.reduce(texts, 0, (sum, t) => sum + new TextEncoder().encode(t).length)
				}
			})
		)

/** The plans of every statement below the client's own the clone's statistics hold now, by query id. */
const plansNow = (
	statistics: RawSession,
	substrate: SubstrateShape
): Effect.Effect<ReadonlyMap<string, number>> =>
	statistics
		.values(
			"SELECT s.queryid::text, s.plans::int8 FROM public.pg_stat_statements AS s JOIN pg_catalog.pg_database AS d ON d.oid = s.dbid WHERE d.datname = $1::text AND NOT s.toplevel",
			[substrate.database]
		)
		.pipe(
			Effect.orDie,
			Effect.map(
				(rows) => new Map(Arr.map(rows, (row) => [String(row[0]), Number(row[1])] as const))
			)
		)

/**
 * The settings that make the clone's sessions count every statement's plans, in functions too (pg_stat_statements:
 * compute_query_id on, track all, track_planning on, each the owner's to set, pg.config.ts ownerParameters), and every
 * PL/pgSQL function's calls (track_functions, the bootstrap superuser's to set), for the database alone: a session
 * opened after them counts both.
 */
const tracked = (substrate: SubstrateShape) =>
	Effect.gen(function* () {
		for (const setting of [
			"compute_query_id = 'on'",
			"pg_stat_statements.track = 'all'",
			"pg_stat_statements.track_planning = 'on'"
		]) {
			yield* Effect.orDie(
				substrate.admin.query(`ALTER DATABASE ${quoteIdent(substrate.database)} SET ${setting}`, [])
			)
		}
		yield* substrate.superuser(
			`ALTER DATABASE ${quoteIdent(substrate.database)} SET track_functions = 'pl'`
		)
	})

/**
 * What one size measured of the write: what its fresh session's COMMIT planned, how often each transaction ran the
 * judge, and the captures the write made (a table no side of which its statement writes captures nothing: an insert of
 * Visit, whose only side is of olds).
 */
interface Measured {
	readonly planned: Planned
	readonly immediateRuns: number
	readonly deferredRuns: number
	readonly captures: number
	/** Each capture's breaking variant (`brokenAt`), by its statement's place, and the SQLSTATE its checkpoint met. */
	readonly refused: ReadonlyArray<{ readonly at: number; readonly code: string | undefined }>
}

/**
 * The calls of the judge (identity.ruleJudge) and of the tables' captures (identity.ruleCapture) the session's backend
 * holds pending (pg_stat_xact_user_functions): a backend flushes its pending counts only outside a transaction, so the
 * difference of two reads inside one transaction is that transaction's calls alone.
 */
const callsNow = (values: (sql: string) => Effect.Effect<ReadonlyArray<ReadonlyArray<unknown>>>) =>
	Effect.map(
		values(
			`SELECT COALESCE(sum(f.calls) FILTER (WHERE f.funcname = ${quoteString(identifierOf(identity.ruleJudge()))}), 0)::int8, COALESCE(sum(f.calls) FILTER (WHERE f.funcname LIKE '\\_\\_capture\\_%'), 0)::int8 FROM pg_catalog.pg_stat_xact_user_functions AS f`
		),
		(rows) => ({ judge: Number(rows[0]?.[0] ?? 0), captures: Number(rows[0]?.[1] ?? 0) })
	)

/**
 * One size's measurement of `write` on its fresh clone: a visit and its answer stored first, the clone's sessions
 * counting their plans and their functions' calls (`tracked`), then on a fresh session, its first transaction the write
 * and COMMIT, what its judge planned (`plannedSince`); then the write again, rolled back, under SET CONSTRAINTS ALL
 * IMMEDIATE, the judge's runs; then again, rolled back, deferred, the judge's runs once SET CONSTRAINTS ALL IMMEDIATE
 * fires the transaction's queue.
 */
const measured = (substrate: SubstrateShape, installed: Installed, write: Write) =>
	Effect.gen(function* () {
		const names = namesOf(installed)
		yield* Effect.orDie(
			substrate.admin.query(`INSERT INTO ${names.table(Visit)} (child, at) VALUES (1, 1)`, [])
		)
		yield* Effect.orDie(
			substrate.admin.query(
				`INSERT INTO ${names.table(Answer)} (child, at, n) VALUES (1, 1, 1)`,
				[]
			)
		)
		yield* tracked(substrate)
		const session = yield* Effect.orDie(
			substrate.session({ ...ownerSession(), label: "judge entry" })
		)
		/** The cluster's statement statistics, read in the owner's own database, whose public schema holds the view. */
		const statistics = yield* Effect.orDie(
			openSession(substrate.cluster, {
				database: pgCluster.owner,
				credentials: substrate.owner,
				label: "statement statistics"
			})
		)
		const statements = statementsOf(installed, write, "none")
		const values = (sql: string) => Effect.orDie(session.values(sql, []))
		const before = yield* plansNow(statistics, substrate)
		yield* Effect.orDie(session.begin)
		for (const sql of statements) {
			yield* Effect.orDie(session.query(sql, []))
		}
		yield* Effect.orDie(session.commit)
		const planned = yield* plannedSince(statistics, substrate, installed, before)
		const runs = (immediate: boolean) =>
			Effect.gen(function* () {
				yield* Effect.orDie(session.begin)
				const before = yield* callsNow(values)
				if (immediate) {
					yield* Effect.orDie(session.query("SET CONSTRAINTS ALL IMMEDIATE", []))
				}
				for (const sql of statements) {
					yield* Effect.orDie(session.query(sql, []))
				}
				yield* Effect.orDie(session.query("SET CONSTRAINTS ALL IMMEDIATE", []))
				const after = yield* callsNow(values)
				yield* Effect.orDie(session.rollback)
				return { judge: after.judge - before.judge, captures: after.captures - before.captures }
			})
		const undo =
			write === "a stored answer deleted"
				? `INSERT INTO ${names.table(Answer)} (child, at, n) VALUES (1, 1, 1)`
				: write === "an answer inserted under a stored visit"
					? `DELETE FROM ${names.table(Answer)} WHERE child = 1 AND at = 1 AND n = 2`
					: `DELETE FROM ${names.table(Answer)} WHERE child = 1 AND at = 2`
		yield* Effect.orDie(session.begin)
		yield* Effect.orDie(session.query(undo, []))
		if (write === "a visit and two answers inserted") {
			yield* Effect.orDie(
				session.query(`DELETE FROM ${names.table(Visit)} WHERE child = 1 AND at = 2`, [])
			)
		}
		yield* Effect.orDie(session.commit)
		const immediate = yield* runs(true)
		const deferred = yield* runs(false)
		/** Each capture's statement broken in its place under a standing SET CONSTRAINTS ALL IMMEDIATE, then a checkpoint. */
		const refused = yield* Effect.forEach(capturing[write], (at) =>
			Effect.gen(function* () {
				yield* session.begin
				yield* session.query("SET CONSTRAINTS ALL IMMEDIATE", [])
				for (const sql of statementsOf(installed, write, at)) {
					yield* session.query(sql, [])
				}
				const met = yield* session.query("SET CONSTRAINTS ALL IMMEDIATE", []).pipe(refusalOf)
				yield* session.rollback
				return {
					at,
					code: met.pipe(
						Option.map((m) => m.code),
						Option.getOrUndefined
					)
				}
			}).pipe(Effect.orDie)
		)
		return {
			planned,
			immediateRuns: immediate.judge,
			deferredRuns: deferred.judge,
			captures: immediate.captures,
			refused
		} satisfies Measured
	}).pipe(Effect.scoped)

/** The text of a planned statement that names a relation of a pair (`sized`), which no write of the box reaches. */
const namesAPair = (text: string): boolean => Str.includes("zpad")(text)

/**
 * One case: `write` measured at every size (`measured`), each on its own fresh clone. What a fresh session's COMMIT
 * plans is the same at every size, statement for statement and byte for byte, and names no relation of a pair: the
 * judge's walk, its borrow, the parts the written tables reach, their claims and their blocks, and the captures, each
 * O(the tables the write touched), however many tables the installation judges. Under a standing SET CONSTRAINTS ALL
 * IMMEDIATE the judge is called inside the write's first capture, where it defers itself, and judges once at the
 * checkpoint after the write, every capture of the transaction among what it judges: each capture's statement broken in
 * its place, by its own rows alone, is refused under Visited there; deferred, it runs once, at the checkpoint.
 */
export const runEntry = (
	measuredAt: ReadonlyArray<{
		readonly size: Size
		readonly substrate: SubstrateShape
		readonly installed: Installed
	}>,
	write: Write,
	c: Case<Write>
) =>
	Effect.gen(function* () {
		c.note(write)
		const all = yield* Effect.forEach(measuredAt, ({ size, substrate, installed }) =>
			Effect.map(measured(substrate, installed, write), (m) => ({ size, m }))
		)
		const [first, ...rest] = all
		assert.ok(first !== undefined, "a size measured")
		const where = (size: Size) => `${write}, ${size} pairs beside the learner's relations`
		for (const { size, m } of all) {
			assert.ok(
				m.planned.texts.length > 0,
				`${where(size)}: its COMMIT planned the judge's statements`
			)
			const reaching = Arr.filter(m.planned.texts, namesAPair)
			assert.deepEqual(
				reaching,
				[],
				`${where(size)}: its COMMIT planned no statement naming a relation the write never touched`
			)
			assert.ok(m.captures > 0, `${where(size)}: the write's captures`)
			assert.equal(
				m.immediateRuns,
				2,
				`${where(size)}: under a standing SET CONSTRAINTS ALL IMMEDIATE the judge is called twice: inside the first capture, where it defers itself and judges nothing, and at the checkpoint, where it judges every capture`
			)
			assert.equal(
				m.deferredRuns,
				1,
				`${where(size)}: deferred, the judge runs once, at the checkpoint, for the transaction`
			)
			assert.deepEqual(
				m.refused,
				Arr.map(capturing[write], (at) => ({ at, code: "23514" })),
				`${where(size)}: each capture's statement, broken in its place under a standing SET CONSTRAINTS ALL IMMEDIATE, is refused under Visited at the checkpoint`
			)
		}
		for (const { size, m } of rest) {
			assert.equal(
				m.planned.texts.length,
				first.m.planned.texts.length,
				`${where(size)}: its COMMIT planned as many statements as at ${first.size} pairs: ${Formatter.format(m.planned.texts)}`
			)
			assert.equal(
				m.planned.bytes,
				first.m.planned.bytes,
				`${where(size)}: its COMMIT planned as many bytes as at ${first.size} pairs (${first.m.planned.bytes})`
			)
		}
	})
