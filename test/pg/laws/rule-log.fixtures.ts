/** What rule-log.test.ts reads: its space, over rule-delta-reads.fixtures.ts's installation, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Number as Num, Result, String as Str } from "effect"
import { quoteString } from "#compiler/core/text.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { selectionRelations } from "#test/pg/laws/rule-delta-reads.fixtures.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { judgeSettingsOf, markerOf, settingsHeld } from "#test/support/judge.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { RawSession } from "#test/support/substrate/session.ts"

/** The statements a case's transaction writes through: one, a few, and many, each a capture's one call. */
const statementCounts = [1, 8, 64] as const

/** A case: the statements its one transaction runs, each writing `rows` rows of T of the judged kinds. */
interface Logging {
	readonly statements: (typeof statementCounts)[number]
	readonly rows: number
}

export const loggingGen: Gen<Logging> = (s) => ({
	statements: s.draw(element(statementCounts)),
	rows: s.draw(int(1, 16))
})

export type LoggingFeature = "one statement" | "a few statements" | "many statements"

/** The rows the transaction inserted, updated and deleted of `table` so far (pg_stat_xact_user_tables). */
export const touched = (session: RawSession, table: string) =>
	Effect.map(
		session.values(
			`SELECT n_tup_ins::int8, n_tup_upd::int8, n_tup_del::int8 FROM pg_catalog.pg_stat_xact_user_tables WHERE relid = pg_catalog.to_regclass(${quoteString(table)})`,
			[]
		),
		(rows) => ({
			inserted: Number(rows[0]?.[0] ?? 0),
			updated: Number(rows[0]?.[1] ?? 0),
			deleted: Number(rows[0]?.[2] ?? 0)
		})
	)

/**
 * Every table but a stored relation's of `stored` the transaction inserted, updated or deleted a row of so far
 * (pg_stat_xact_user_tables), with its counts, each named by the printed name of `named` it is, its own name where it
 * is none of them: the tables of the writes and the judge's own, not those its upkeeps keep.
 */
const tablesWritten = (
	session: RawSession,
	named: ReadonlyArray<string>,
	stored: ReadonlyArray<string>
) =>
	Effect.map(
		session.values(
			`SELECT COALESCE(n.name, s.relname::text), s.n_tup_ins::int8, s.n_tup_upd::int8, s.n_tup_del::int8 FROM pg_catalog.pg_stat_xact_user_tables AS s LEFT JOIN pg_catalog.unnest(ARRAY[${Arr.join(
				Arr.map(named, quoteString),
				", "
			)}]::text[]) AS n (name) ON pg_catalog.to_regclass(n.name) = s.relid WHERE s.n_tup_ins + s.n_tup_upd + s.n_tup_del > 0 AND s.relid <> ALL (ARRAY[${Arr.join(
				Arr.map(stored, (table) => `pg_catalog.to_regclass(${quoteString(table)})`),
				", "
			)}]::pg_catalog.regclass[])`,
			[]
		),
		(rows) =>
			Arr.map(rows, (row) => ({
				table: String(row[0]),
				inserted: Number(row[1]),
				updated: Number(row[2]),
				deleted: Number(row[3])
			}))
	)

/** The rows a setting of the judge's holds, by its suffix (`settingsHeld`): the elements of the array its text is. */
const elementsOf = (session: RawSession, prefix: string, suffix: string) =>
	Effect.map(
		session.values(
			`SELECT COALESCE(pg_catalog.cardinality(NULLIF(pg_catalog.current_setting(${prefix} || '${suffix}', true), '')::text[]), 0)::int8`,
			[]
		),
		(rows) => Number(rows[0]?.[0] ?? 0)
	)

/**
 * One case on a fresh clone, in one session: its transaction's statements, each an INSERT of `rows` rows of T, each of
 * a judged kind, so T's capture sets each statement's rows on T's side of news (physical/ddl/rules.ts logged). Before
 * the judge runs, the transaction has written, of every table, T's rows and the judge's marker's one row, inserted and
 * deleted by the first capture's arm alone, and nothing else: no capture writes a row of any other table, and none
 * after the first arms again; the settings of T's sides hold each row the statements wrote once among their elements.
 * Once the judge has run, at SET CONSTRAINTS ALL IMMEDIATE, the transaction has written nothing more of any table but
 * the stored relations its upkeeps keep, and every setting of the judge's is empty again. So a capture costs its own rows' text, never a row of a table: the
 * judge's bookkeeping over s statements writes one row in and out, whatever s is.
 */
export const runLogging = (
	installed: Installed,
	session: RawSession,
	k: Logging,
	c: Case<LoggingFeature>
) =>
	Effect.gen(function* () {
		const marker = markerOf(installed.installation)
		const settings = judgeSettingsOf(installed.installation)
		const stored = Arr.flatMap(installed.installation.statements, (s) =>
			s.kind === "createStoredTable" ? [printObjectName(s.name)] : []
		)
		const [T] = selectionRelations
		const table = namesOf(installed).table(T)
		c.note(
			k.statements === 1
				? "one statement"
				: k.statements === 8
					? "a few statements"
					: "many statements"
		)
		const where = Formatter.format(k)
		const expected = multisetOf<unknown>([
			{ table, inserted: k.statements * k.rows, updated: 0, deleted: 0 },
			{ table: marker, inserted: 1, updated: 0, deleted: 1 }
		])
		yield* session.begin
		for (const at of Array.from({ length: k.statements }, (_, i) => i)) {
			const values = Array.from(
				{ length: k.rows },
				(_, i) => `(1, ${at * 1000 + i}, ${(i % 3) + 1}, ${i})`
			)
			yield* session.query(
				`INSERT INTO ${table} (doc, at, kind, b) VALUES ${Arr.join(values, ", ")}`,
				[]
			)
		}
		const captured = yield* tablesWritten(session, [table, marker], stored)
		assertThat(
			captured,
			expected,
			`${where}: the transaction writes T's rows and the marker's one row in and out, by its first capture's arm, and no row of any other table`
		)
		const held = yield* settingsHeld(session, settings)
		const sides = Arr.filter(held, (h) => Str.startsWith("_d")(h.suffix))
		const counts = yield* Effect.forEach(sides, (h) =>
			elementsOf(session, settings.prefix, h.suffix)
		)
		assert.equal(
			Num.sumAll(counts),
			k.statements * k.rows,
			`${where}: the settings of T's sides hold each row the statements wrote once`
		)
		yield* session.query("SET CONSTRAINTS ALL IMMEDIATE", [])
		const judged = yield* tablesWritten(session, [table, marker], stored)
		assertThat(
			judged,
			expected,
			`${where}: the judge writes no row of any table but a stored relation's its upkeeps keep`
		)
		const left = yield* settingsHeld(session, settings)
		assert.deepEqual(left, [], `${where}: the judge leaves every setting it read empty`)
		yield* session.commit
	}).pipe(Effect.scoped)

/** A case of two writers: the rows each writes of its own document, and which commits first. */
interface TwoWriters {
	readonly rows: readonly [number, number]
	readonly firstCommits: 0 | 1
}

export const twoWritersGen: Gen<TwoWriters> = (s) => ({
	rows: [s.draw(int(1, 16)), s.draw(int(1, 16))],
	firstCommits: s.draw(element([0, 1] as const))
})

export type TwoWritersFeature = "the first writer commits first" | "the second writer commits first"

/**
 * Two SERIALIZABLE writers of documents of their own, each in a session of its own, interleaved: each opens its
 * transaction and writes its rows of T, then each commits, in the drawn order, its judge reading its own settings at
 * its COMMIT. Both commit: no statement of a capture or of the judge reads the marker but its arm's DELETE of its own
 * row by tuple id (predicate.c PredicateLockTID, which returns before it locks a tuple its own transaction wrote), so
 * neither's arm conflicts with the other's, where a read of the marker by a scan would take a predicate lock on the
 * relation both transactions write and fail one of them 40001.
 */
export const runTwoWriters = (
	installed: Installed,
	sessions: readonly [RawSession, RawSession],
	k: TwoWriters,
	c: Case<TwoWritersFeature>
) =>
	Effect.gen(function* () {
		const [T] = selectionRelations
		const table = namesOf(installed).table(T)
		c.note(
			k.firstCommits === 0 ? "the first writer commits first" : "the second writer commits first"
		)
		for (const [at, session] of sessions.entries()) {
			yield* session.begin
			const values = Array.from(
				{ length: k.rows[at] ?? 1 },
				(_, i) => `(${at + 1}, ${i}, ${(i % 3) + 1}, ${i})`
			)
			yield* session.query(
				`INSERT INTO ${table} (doc, at, kind, b) VALUES ${Arr.join(values, ", ")}`,
				[]
			)
		}
		const order = k.firstCommits === 0 ? sessions : ([sessions[1], sessions[0]] as const)
		for (const [at, session] of order.entries()) {
			const committed = yield* Effect.result(session.commit)
			assert.ok(
				Result.isSuccess(committed),
				`${Formatter.format(k)}: the writer committing ${at === 0 ? "first" : "second"} commits, its judge conflicting with no other's`
			)
		}
	})

/** The rows a case's one statement writes, the transactions before it, and the marker's history: none, or that many. */
const entryRows = [1, 10, 100] as const
const entryAges = [0, 10_000] as const

/** A case: one transaction of one statement of `rows` rows of T, after `age` transactions of one row each. */
interface Entry {
	readonly rows: (typeof entryRows)[number]
	readonly age: (typeof entryAges)[number]
}

export const entryGen: Gen<Entry> = (s) => ({
	rows: s.draw(element(entryRows)),
	age: s.draw(element(entryAges))
})

export type EntryFeature = "a fresh marker" | "a marker of ten thousand transactions"

/**
 * The pages the transaction read so far of the marker's heap, and the rows it inserted, updated and deleted of it
 * (pg_stat_get_xact_blocks_fetched, pg_stat_xact_user_tables), the backend's pending counts, which an earlier
 * transaction of the session may have left unflushed: a reading is the difference of two.
 */
const entryReading = (session: RawSession, marker: string) =>
	Effect.map(
		session.values(
			`SELECT pg_catalog.pg_stat_get_xact_blocks_fetched(pg_catalog.to_regclass(${quoteString(marker)}))::int8, pg_catalog.pg_stat_get_xact_tuples_inserted(pg_catalog.to_regclass(${quoteString(marker)}))::int8, pg_catalog.pg_stat_get_xact_tuples_updated(pg_catalog.to_regclass(${quoteString(marker)}))::int8, pg_catalog.pg_stat_get_xact_tuples_deleted(pg_catalog.to_regclass(${quoteString(marker)}))::int8`,
			[]
		),
		(rows) => {
			const at = (i: number): number => Number(rows[0]?.[i] ?? 0)
			return { heap: at(0), inserted: at(1), updated: at(2), deleted: at(3) }
		}
	)

/** What one transaction of `rows` rows of T, its judge run at SET CONSTRAINTS ALL IMMEDIATE, read and wrote of the marker. */
const enteredOnce = (
	session: RawSession,
	marker: string,
	table: string,
	rows: number,
	from: number
) =>
	Effect.gen(function* () {
		yield* session.begin
		const before = yield* entryReading(session, marker)
		yield* session.query(
			`INSERT INTO ${table} (doc, at, kind, b) VALUES ${Arr.join(
				Array.from({ length: rows }, (_, i) => `(1, ${from + i}, ${(i % 3) + 1}, ${i})`),
				", "
			)}`,
			[]
		)
		yield* session.query("SET CONSTRAINTS ALL IMMEDIATE", [])
		const after = yield* entryReading(session, marker)
		yield* session.commit
		return {
			heap: after.heap - before.heap,
			inserted: after.inserted - before.inserted,
			updated: after.updated - before.updated,
			deleted: after.deleted - before.deleted
		}
	})

/**
 * The most pages of the marker's heap a transaction of one capture over T reads, past the fresh marker's: the free
 * space map's descent the arm's INSERT reads to find a page with room once the marker holds pages of dead rows,
 * FSM_TREE_DEPTH levels at BLCKSZ 8192 (freespace.c GetPageWithFreeSpace, fsm_internals.h), its DELETE reading its own
 * row by tuple id, the same at any history.
 *
 * @limitKind derived
 * @derivation FSM_TREE_DEPTH, 3 at 8 kB pages (PostgreSQL 19 src/include/storage/fsm_internals.h)
 */
const freeSpaceDescent = 3

/**
 * One case on a fresh clone, in one session: the marker's first transaction, of one row; a transaction of one statement
 * of `rows` rows of T, its one capture, its judge run at SET CONSTRAINTS ALL IMMEDIATE; then `age` transactions of one
 * row each; then the same again. Each transaction writes the marker twice, its arm's row in and out, and nothing else,
 * at any history, and reads of the marker's heap the pages the fresh transaction read, past them at most the free space
 * map's descent (`freeSpaceDescent`): the arm's DELETE reads its own row by tuple id, never the marker's dead rows.
 */
export const runEntry = (
	installed: Installed,
	session: RawSession,
	k: Entry,
	c: Case<EntryFeature>
) =>
	Effect.gen(function* () {
		const marker = markerOf(installed.installation)
		const [T] = selectionRelations
		const table = namesOf(installed).table(T)
		c.note(k.age === 0 ? "a fresh marker" : "a marker of ten thousand transactions")
		const where = Formatter.format(k)
		yield* enteredOnce(session, marker, table, 1, 10_000)
		const fresh = yield* enteredOnce(session, marker, table, k.rows, 0)
		if (k.age > 0) {
			yield* session.query(
				`DO $gz_age$ BEGIN FOR i IN 1..${String(k.age)} LOOP INSERT INTO ${table} (doc, at, kind, b) VALUES (2, i, 1, 0); COMMIT; END LOOP; END $gz_age$`,
				[]
			)
		}
		const aged = yield* enteredOnce(session, marker, table, k.rows, 1000)
		for (const [state, m] of [
			["fresh", fresh],
			["aged", aged]
		] as const) {
			assert.deepEqual(
				{ inserted: m.inserted, updated: m.updated, deleted: m.deleted },
				{ inserted: 1, updated: 0, deleted: 1 },
				`${where}, ${state}: the transaction writes the marker twice, its arm's row in and out`
			)
		}
		assert.ok(
			aged.heap <= fresh.heap + freeSpaceDescent,
			`${where}: the marker's heap reads ${String(aged.heap)} pages after ${String(k.age)} transactions against ${String(fresh.heap)} fresh and the free space map's descent`
		)
	}).pipe(Effect.scoped)
