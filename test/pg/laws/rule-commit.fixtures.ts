/** What rule-commit.test.ts reads: its spaces over rule-whole.fixtures.ts's judges, and each case's run. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Data, Effect, Formatter, Option } from "effect"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { quoteString } from "#compiler/core/text.ts"
import {
	bracketOf,
	type Judge,
	type ShapeKey,
	shapeKeys,
	statementsOf,
	tablesOf
} from "#test/pg/laws/rule-whole.fixtures.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { judgeSettingsOf, markerOf, settingsHeld } from "#test/support/judge.ts"
import { refusalOf } from "#test/support/substrate.ts"
import type { RawSession } from "#test/support/substrate/session.ts"

const judges = ["sealed", "probed"] as const satisfies ReadonlyArray<Judge>
const docs = [1, 2] as const

/**
 * The document the case's last transaction writes and rolls back: one no transaction founded, since a sealed unit's
 * rows are inserted only by the transaction that founds it, and one dropped was founded by an earlier transaction.
 */
const unfounded = 3

/**
 * A case: the judge and the unit shape it runs on, and its session's transactions, each a write of one document: both
 * documents written whole and lawful (rule-whole.fixtures.ts statementsOf `unit` at type 1, which keeps every rule; at
 * type 0 One type refuses it), the first the session's first transaction, then one of them dropped: on the probed judge
 * a served write; on the sealed judge a data step, its relations closed (rule-whole.fixtures.ts bracketOf), whose
 * removals each capture sets on its side of news, each counted, which the judge its bracket runs nets away.
 */
interface Commits {
	readonly judge: Judge
	readonly shape: ShapeKey
	readonly dropped: (typeof docs)[number]
}

export const commitsGen: Gen<Commits> = (s) => ({
	judge: s.draw(element(judges)),
	shape: s.draw(element(shapeKeys)),
	dropped: s.draw(element(docs))
})

type CommitFeature =
	| "a sealed judge's marker"
	| "a probed judge's marker"
	| "a sealed judge's data step, its removals netted away"

class Judged extends Data.TaggedError("Judged")<{ readonly message: string }> {}

/** One count `sql` reads. */
const counted = (session: RawSession, sql: string) =>
	Effect.map(session.values(sql, []), (rows) => Number(rows[0]?.[0]))

/** The rows the judge's marker holds, as the transaction sees it. */
const markerRows = (session: RawSession, marker: string) =>
	counted(session, `SELECT count(*) FROM ${marker}`)

/**
 * The predicate locks the session's transaction holds on the marker: none, since its one read of it is its arm's DELETE
 * of the row it inserted, by tuple id (REL_19_0 src/backend/storage/lmgr/predicate.c PredicateLockTID, which returns
 * before it locks a tuple its own transaction wrote), so no SERIALIZABLE transaction of another session conflicts with
 * this one's arm.
 */
const predicateLocks = (session: RawSession, marker: string) =>
	counted(
		session,
		`SELECT count(*) FROM pg_catalog.pg_locks AS l WHERE l.mode = 'SIReadLock' AND l.pid = pg_catalog.pg_backend_pid() AND l.relation = pg_catalog.to_regclass(${quoteString(marker)})`
	)

/**
 * The rows of the system catalogs the transaction inserted, updated or deleted so far (pg_stat_xact_sys_tables, its
 * counts not yet flushed): none, since a served transaction writes no catalog, the judge's marker standing since its
 * install, where a session's first write stood up its temporary deltas, each a pg_class, pg_type, pg_attribute and
 * pg_depend row, whose invalidations every backend of the database reads.
 */
const catalogWrites = (session: RawSession) =>
	counted(
		session,
		"SELECT COALESCE(sum(s.n_tup_ins + s.n_tup_upd + s.n_tup_del), 0)::int8 FROM pg_catalog.pg_stat_xact_sys_tables AS s"
	)

/**
 * The grantees of the marker other than its owner, whether that owner is the judge's definer, the owner of the
 * marker's trigger's function, and the roles but the prefix function's owner that may execute it: none, none, so no
 * role but the judge's definer writes the marker or names a setting of the judge's (pg_class relacl, pg_proc proacl, or
 * their defaults where none is set, acldefault, which grants a table its owner alone and a function PUBLIC).
 */
const closed = (session: RawSession, marker: string, prefix: string) =>
	Effect.map(
		session.values(
			`SELECT (SELECT count(*) FROM pg_catalog.pg_class AS c, pg_catalog.aclexplode(COALESCE(c.relacl, pg_catalog.acldefault('r', c.relowner))) AS g WHERE c.oid = pg_catalog.to_regclass(${quoteString(marker)}) AND g.grantee <> c.relowner), (SELECT pg_catalog.bool_and(c.relowner = p.proowner) FROM pg_catalog.pg_class AS c, pg_catalog.pg_trigger AS t JOIN pg_catalog.pg_proc AS p ON p.oid = t.tgfoid WHERE t.tgrelid = pg_catalog.to_regclass(${quoteString(marker)}) AND c.oid = pg_catalog.to_regclass(${quoteString(marker)})), (SELECT count(*) FROM pg_catalog.pg_proc AS p, pg_catalog.aclexplode(COALESCE(p.proacl, pg_catalog.acldefault('f', p.proowner))) AS g WHERE p.oid = pg_catalog.to_regprocedure(${quoteString(prefix)}) AND g.grantee <> p.proowner)`,
			[]
		),
		(rows) => ({
			grantees: Number(rows[0]?.[0]),
			definers: rows[0]?.[1] === true,
			callers: Number(rows[0]?.[2])
		})
	)

/**
 * Writes the case's documents whole, one transaction each, in one fresh session, then drops one, then writes a
 * document no transaction founded (`unfounded`) in a transaction it rolls back, and reads what each leaves of the judge's marker and settings. The marker and the
 * prefix are their owner's alone, the judge's definer's. A served write's captures set its rows and arm the judge once:
 * the marker's row in and out, its nonce held. The sealed judge's drop is a data step, inside its bracket, whose
 * captures set each removed row on its side of news, counted, and whose bracket's SET CONSTRAINTS ALL IMMEDIATE runs
 * the judge, which nets them away, before its re-check judges the step whole. Once the judge has run, at SET
 * CONSTRAINTS ALL IMMEDIATE, the marker holds no row and every setting of the judge's is empty; the transaction holds no
 * predicate lock on the marker after its captures or after its judge, and a served one has written no catalog row, its
 * first included, where a session's first write stood up its deltas as temporary tables. After each COMMIT, and after
 * the rollback, the marker holds no row and no setting of the judge's holds a value.
 */
export const runCommits = (
	installed: Installed,
	session: RawSession,
	k: Commits,
	c: Case<CommitFeature>
) =>
	Effect.gen(function* () {
		const tables = tablesOf(installed, k.shape)
		const marker = markerOf(installed.installation)
		const settings = judgeSettingsOf(installed.installation)
		c.note(k.judge === "sealed" ? "a sealed judge's marker" : "a probed judge's marker")
		const owned = yield* closed(session, marker, settings.prefix)
		if (owned.grantees > 0 || !owned.definers || owned.callers > 0) {
			return yield* new Judged({
				message: `the marker or the prefix reaches beyond the judge's definer (${owned.grantees} other grantees of the marker, its definer's: ${String(owned.definers)}, ${owned.callers} other callers of the prefix) in ${Formatter.format(k)}`
			})
		}
		const empty = (after: string) =>
			Effect.gen(function* () {
				const rows = yield* markerRows(session, marker)
				const held = yield* settingsHeld(session, settings)
				if (rows > 0 || held.length > 0) {
					return yield* new Judged({
						message: `the marker holds ${rows} rows and the judge's settings ${Formatter.format(held)} ${after}`
					})
				}
			})
		const ops = [
			...Arr.map(docs, (doc) => ({ kind: "unit", doc, type: 1 }) as const),
			{ kind: "drop", doc: k.dropped } as const
		]
		for (const op of ops) {
			const where = `${op.kind} of document ${op.doc} in ${Formatter.format(k)}`
			const bracket = bracketOf(k.judge, installed, [op])
			yield* session.begin
			for (const sql of [
				...Option.match(bracket, { onNone: () => [], onSome: (b) => b.before }),
				...statementsOf(tables, op)
			]) {
				yield* session.query(sql, [])
			}
			const captured = yield* predicateLocks(session, marker)
			if (captured > 0) {
				return yield* new Judged({
					message: `the transaction holds ${captured} predicate locks on the marker after its captures, ${where}`
				})
			}
			if (Option.isSome(bracket)) {
				for (const sql of [...bracket.value.checks, ...bracket.value.after]) {
					yield* session.query(sql, [])
				}
				c.note("a sealed judge's data step, its removals netted away")
			} else {
				yield* session.query("SET CONSTRAINTS ALL IMMEDIATE", [])
				const judged = yield* predicateLocks(session, marker)
				if (judged > 0) {
					return yield* new Judged({
						message: `the transaction holds ${judged} predicate locks on the marker after its judge, ${where}`
					})
				}
				const written = yield* catalogWrites(session)
				if (written > 0) {
					return yield* new Judged({
						message: `the served transaction wrote ${written} catalog rows, ${where}`
					})
				}
			}
			yield* empty(`after its judge, ${where}`)
			yield* session.commit
			yield* empty(`after the COMMIT, ${where}`)
		}
		yield* session.begin
		for (const sql of statementsOf(tables, { kind: "unit", doc: unfounded, type: 1 })) {
			yield* session.query(sql, [])
		}
		const rows = yield* markerRows(session, marker)
		const held = yield* settingsHeld(session, settings)
		const armed = Arr.filter(held, (h) => h.suffix === "_armed")
		const tagged = Arr.filter(held, (h) => h.suffix === "_tags")
		if (rows > 0 || armed.length !== 1 || tagged.length !== 1) {
			return yield* new Judged({
				message: `the transaction's arm leaves ${rows} rows of the marker and its settings hold ${Formatter.format(held)}, a unit of document ${unfounded} in ${Formatter.format(k)}`
			})
		}
		yield* session.rollback
		yield* empty(`after a rolled-back unit of document ${unfounded} in ${Formatter.format(k)}`)
	})

/** Where a case's RESET ALL stands among its write's statements: before its last, or after it, before its COMMIT. */
const resets = ["between two writes", "after the last write"] as const
export type ResetFeature = (typeof resets)[number]

/** A case: the judge and the unit shape it runs on, and where its transaction's RESET ALL stands. */
interface Resetting {
	readonly judge: Judge
	readonly shape: ShapeKey
	readonly reset: ResetFeature
}

export const resettingGen: Gen<Resetting> = (s) => ({
	judge: s.draw(element(judges)),
	shape: s.draw(element(shapeKeys)),
	reset: s.draw(element(resets))
})

/**
 * Writes one document whole and lawful in a transaction of its own, a RESET ALL among its statements where the case
 * draws it: before the last statement, which captures again under a nonce of its own, or after the last, before its
 * COMMIT. The COMMIT is refused, SQLSTATE 55000: the reset emptied the judge's settings, the arm's nonce among them, so
 * the marker's trigger finds its row's nonce no longer the transaction's and refuses the write rather than judge it
 * over less than it wrote. The marker holds no row after the refusal.
 */
export const runResetting = (
	installed: Installed,
	session: RawSession,
	k: Resetting,
	c: Case<ResetFeature>
) =>
	Effect.gen(function* () {
		const tables = tablesOf(installed, k.shape)
		const marker = markerOf(installed.installation)
		const where = Formatter.format(k)
		c.note(k.reset)
		const statements = statementsOf(tables, { kind: "unit", doc: 1, type: 1 })
		const [last, ...before] = Arr.reverse(statements)
		if (last === undefined || before.length === 0) {
			return yield* new Judged({
				message: `a unit of document 1 writes ${statements.length} statements, fewer than two, ${where}`
			})
		}
		yield* session.begin
		for (const sql of [
			...Arr.reverse(before),
			...(k.reset === "between two writes" ? ["RESET ALL", last] : [last, "RESET ALL"])
		]) {
			yield* session.query(sql, [])
		}
		const refused = yield* refusalOf(session.commit)
		if (Option.isNone(refused) || refused.value.code !== sqlstates.objectNotInPrerequisiteState) {
			return yield* new Judged({
				message: `a write whose transaction reset the judge's settings before its COMMIT was not refused ${sqlstates.objectNotInPrerequisiteState}: ${Formatter.format(refused)}, ${where}`
			})
		}
		const rows = yield* markerRows(session, marker)
		if (rows > 0) {
			return yield* new Judged({
				message: `the marker holds ${rows} rows after a refused COMMIT, ${where}`
			})
		}
	})
