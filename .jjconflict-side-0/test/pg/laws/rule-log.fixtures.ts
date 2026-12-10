/** What rule-log.test.ts reads: its space, over rule-delta-reads.fixtures.ts's installation, and each case's run. */

import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Result } from "effect"
import { quoteString } from "#compiler/core/text.ts"
import type { CreateJudgeLog, CreateJudgeRows } from "#compiler/sql/ast.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { selectionRelations } from "#test/pg/laws/rule-delta-reads.fixtures.ts"
import { heightsOf } from "#test/support/advice.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { RawSession } from "#test/support/substrate/session.ts"
import type { SubstrateShape } from "#test/support/substrate/substrate.ts"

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

/**
 * The installation's log of the rule judge, printed, the index of its slot's constraint, printed, and each judged
 * table's rows, printed, with the sides they hold (sql/ast.ts CreateJudgeLog, CreateJudgeRows).
 */
export const logOf = (
	installed: Installed
): {
	readonly table: string
	readonly slot: string
	readonly rows: ReadonlyArray<{ readonly table: string; readonly sides: ReadonlyArray<string> }>
} => {
	const [log, ...more] = Arr.flatMap(
		installed.installation.statements,
		(st): ReadonlyArray<CreateJudgeLog> => (st.kind === "createJudgeLog" ? [st] : [])
	)
	assert.ok(log !== undefined && more.length === 0, "the installation creates the judge's one log")
	return {
		table: printObjectName(log.table),
		slot: printObjectName({ schema: log.table.schema, name: log.slot }),
		rows: Arr.map(
			Arr.flatMap(installed.installation.statements, (st): ReadonlyArray<CreateJudgeRows> =>
				st.kind === "createJudgeRows" ? [st] : []
			),
			(rows) => ({
				table: printObjectName(rows.table),
				sides: Arr.map(rows.sides, (side) => side.column)
			})
		)
	}
}

/** The rows the transaction inserted, updated and deleted of every judged table's rows so far (`touched`). */
const rowsTouched = (session: RawSession, log: ReturnType<typeof logOf>) =>
	Effect.map(
		Effect.forEach(log.rows, (rows) => touched(session, rows.table)),
		(each) => ({
			inserted: Arr.reduce(each, 0, (n, t) => n + t.inserted),
			updated: Arr.reduce(each, 0, (n, t) => n + t.updated),
			deleted: Arr.reduce(each, 0, (n, t) => n + t.deleted)
		})
	)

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
 * One case on a fresh clone, in one session: its transaction's statements, each an INSERT of `rows` rows of T, each of
 * a judged kind, so T's capture logs each statement's rows on T's side of news (physical/ddl/rules.ts logged). Before
 * the judge runs, the log holds one row for each statement and the judged tables' rows one for each, across them each
 * row the statements wrote once, and,
 * past the first statement, the transaction's head; the transaction has updated the first capture's row once, moving
 * it out of the slot, and the head once for each statement past the second, and no other row, each capture's row
 * inserted where it stands until the judge claims it. Once the judge has run, at SET CONSTRAINTS ALL IMMEDIATE, the
 * transaction has deleted each row it inserted once, of the log and of the tables' rows, and updated no more: a
 * capture costs its own rows, never a
 * rewrite of a row another wrote but the first's one move, so the log's work over s statements of n rows is s rows and
 * s times n elements, where an append of each capture's rows to one row of the transaction's rewrote that row at each,
 * s times s times n elements over the transaction.
 */
export const runLogging = (
	installed: Installed,
	session: RawSession,
	k: Logging,
	c: Case<LoggingFeature>
) =>
	Effect.gen(function* () {
		const log = logOf(installed)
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
		/** The rows past the statements' own: the transaction's head, from its second capture on. */
		const heads = k.statements > 1 ? 1 : 0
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
		const logged = yield* touched(session, log.table)
		assert.deepEqual(
			logged,
			{ inserted: k.statements + heads, updated: k.statements - 1, deleted: 0 },
			`${where}: each capture inserts its one row, past the first the head, and moves the head; the second moves the first's row out of the slot; none rewrites another row`
		)
		const rowsLogged = yield* rowsTouched(session, log)
		assert.deepEqual(
			rowsLogged,
			{ inserted: k.statements, updated: 0, deleted: 0 },
			`${where}: each capture inserts its one row of its table's rows, and none rewrites one`
		)
		const counts = yield* Effect.forEach(log.rows, (rows) =>
			session.values(
				`SELECT COALESCE(sum(${Arr.join(
					Arr.map(rows.sides, (side) => `COALESCE(pg_catalog.cardinality(d.${side}), 0)`),
					" + "
				)}), 0)::int8 FROM ${rows.table} AS d`,
				[]
			)
		)
		assert.equal(
			Arr.reduce(counts, 0, (n, rows) => n + Number(rows[0]?.[0] ?? 0)),
			k.statements * k.rows,
			`${where}: the judged tables' rows hold each row the statements wrote once`
		)
		yield* session.query("SET CONSTRAINTS ALL IMMEDIATE", [])
		const claimed = yield* touched(session, log.table)
		assert.deepEqual(
			claimed,
			{ inserted: k.statements + heads, updated: k.statements - 1, deleted: k.statements + heads },
			`${where}: the judge's claim deletes each row of the log once, the head among them, and nothing rewrites one`
		)
		const rowsClaimed = yield* rowsTouched(session, log)
		assert.deepEqual(
			rowsClaimed,
			{ inserted: k.statements, updated: 0, deleted: k.statements },
			`${where}: the judge deletes each row of the judged tables' rows once, and nothing rewrites one`
		)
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
 * transaction and writes its rows of T, then each commits, in the drawn order, its judge claiming its own log rows at
 * its COMMIT. Both commit: no read of the log takes a predicate lock, every read of it by tuple id of the transaction's
 * own rows (predicate.c PredicateLockTID) or an arbiter's check under a dirty snapshot, so neither's capture or claim
 * conflicts with the other's, where a claim that read the log by an index range of its transaction's id took a
 * predicate lock on the index's page both transactions' rows share, and failed one of them 40001 at every
 * interleaving.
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

/** The rows a case's one statement writes, the transactions before it, and the log's history: none, or that many. */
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

export type EntryFeature = "a fresh log" | "a log of ten thousand transactions"

/**
 * The pages the transaction read so far of the log's heap and of its slot's index, and the rows it inserted, updated
 * and deleted of the log (pg_stat_get_xact_blocks_fetched, pg_stat_xact_user_tables), the backend's pending counts,
 * which an earlier transaction of the session may have left unflushed: a reading is the difference of two.
 */
const entryReading = (session: RawSession, log: ReturnType<typeof logOf>) =>
	Effect.map(
		session.values(
			`SELECT pg_catalog.pg_stat_get_xact_blocks_fetched(pg_catalog.to_regclass(${quoteString(log.table)}))::int8, pg_catalog.pg_stat_get_xact_blocks_fetched(pg_catalog.to_regclass(${quoteString(log.slot)}))::int8, pg_catalog.pg_stat_get_xact_tuples_inserted(pg_catalog.to_regclass(${quoteString(log.table)}))::int8, pg_catalog.pg_stat_get_xact_tuples_updated(pg_catalog.to_regclass(${quoteString(log.table)}))::int8, pg_catalog.pg_stat_get_xact_tuples_deleted(pg_catalog.to_regclass(${quoteString(log.table)}))::int8`,
			[]
		),
		(rows) => {
			const at = (i: number): number => Number(rows[0]?.[i] ?? 0)
			return { heap: at(0), slot: at(1), inserted: at(2), updated: at(3), deleted: at(4) }
		}
	)

/** What one transaction of `rows` rows of T, its judge run at SET CONSTRAINTS ALL IMMEDIATE, read and wrote of the log. */
const enteredOnce = (
	session: RawSession,
	log: ReturnType<typeof logOf>,
	table: string,
	rows: number,
	from: number
) =>
	Effect.gen(function* () {
		yield* session.begin
		const before = yield* entryReading(session, log)
		yield* session.query(
			`INSERT INTO ${table} (doc, at, kind, b) VALUES ${Arr.join(
				Array.from({ length: rows }, (_, i) => `(1, ${from + i}, ${(i % 3) + 1}, ${i})`),
				", "
			)}`,
			[]
		)
		yield* session.query("SET CONSTRAINTS ALL IMMEDIATE", [])
		const after = yield* entryReading(session, log)
		yield* session.commit
		return {
			heap: after.heap - before.heap,
			slot: after.slot - before.slot,
			inserted: after.inserted - before.inserted,
			updated: after.updated - before.updated,
			deleted: after.deleted - before.deleted
		}
	})

/** The height of the log's slot's index as its metapage records it (test/support/advice.ts heightsOf). */
const slotHeight = (substrate: SubstrateShape, log: ReturnType<typeof logOf>) =>
	Effect.map(
		substrate.superuserRead((rows) => heightsOf(rows, [log.slot])),
		(heights) => defined(heights.get(log.slot), "the height of the slot's index")
	)

/**
 * The descents of the slot's index a transaction of one capture makes: its capture's INSERT, a speculative insertion,
 * descends to check for a conflicting row, then to insert its entry (nodeModifyTable.c ExecInsert, execIndexing.c
 * ExecCheckIndexConstraints then ExecInsertIndexTuples); the judge's read of its slot through ON CONFLICT descends once
 * (physical/ddl/rules.ts slotRead). Each reads the index's metapage once a session (nbtpage.c _bt_getroot caches it in
 * rd_amcache) and h pages.
 *
 * @limitKind derived
 * @derivation three descents of h pages, h the index's height from its metapage (heightsOf), and one metapage read
 */
const slotDescents = 3

/**
 * The most pages of the log's heap a transaction of one capture over T reads, past the fresh log's: the free space map's
 * descent the capture's INSERT reads to find a page with room once the log holds pages of dead rows, FSM_TREE_DEPTH
 * levels at BLCKSZ 8192 (freespace.c GetPageWithFreeSpace, fsm_internals.h), every other read of it by tuple id, of the
 * transaction's own rows, the same at any history.
 *
 * @limitKind derived
 * @derivation FSM_TREE_DEPTH, 3 at 8 kB pages (PostgreSQL 19 src/include/storage/fsm_internals.h)
 */
const freeSpaceDescent = 3

/**
 * One case on a fresh clone, in one session: the log's first transaction, of one row, whose capture makes its slot
 * index's root page, once an installation; a transaction of one statement of `rows` rows of T, its one capture, its
 * judge run at SET CONSTRAINTS ALL IMMEDIATE; then `age` transactions of one row each; then the same again. Each
 * transaction writes the log twice, its capture's row into its slot and the judge's claim of it, and nothing else, at
 * any history; reads its slot's index three descents of its height and a metapage (`slotDescents`), the height read off
 * the metapage as the index stands after it; and reads of the log's heap the pages the fresh transaction read, past them
 * at most the free space map's descent (`freeSpaceDescent`). Where each transaction entered the judge through an arm
 * row it inserted, moved and deleted beside its delta row, it wrote the log five times and read 25 pages of it, 30
 * after ten thousand transactions.
 */
export const runEntry = (
	installed: Installed,
	substrate: SubstrateShape,
	session: RawSession,
	k: Entry,
	c: Case<EntryFeature>
) =>
	Effect.gen(function* () {
		const log = logOf(installed)
		const [T] = selectionRelations
		const table = namesOf(installed).table(T)
		c.note(k.age === 0 ? "a fresh log" : "a log of ten thousand transactions")
		const where = Formatter.format(k)
		yield* enteredOnce(session, log, table, 1, 10_000)
		const fresh = yield* enteredOnce(session, log, table, k.rows, 0)
		const freshHeight = yield* slotHeight(substrate, log)
		if (k.age > 0) {
			yield* session.query(
				`DO $gz_age$ BEGIN FOR i IN 1..${String(k.age)} LOOP INSERT INTO ${table} (doc, at, kind, b) VALUES (2, i, 1, 0); COMMIT; END LOOP; END $gz_age$`,
				[]
			)
		}
		const aged = yield* enteredOnce(session, log, table, k.rows, 1000)
		const agedHeight = yield* slotHeight(substrate, log)
		for (const [state, m, height] of [
			["fresh", fresh, freshHeight],
			["aged", aged, agedHeight]
		] as const) {
			assert.deepEqual(
				{ inserted: m.inserted, updated: m.updated, deleted: m.deleted },
				{ inserted: 1, updated: 0, deleted: 1 },
				`${where}, ${state}: the transaction writes the log twice, its one row in and out`
			)
			assert.ok(
				m.slot <= slotDescents * height + 1,
				`${where}, ${state}: the slot's index reads ${String(m.slot)} pages against ${String(slotDescents)} descents of height ${String(height)} and its metapage`
			)
		}
		assert.ok(
			aged.heap <= fresh.heap + freeSpaceDescent,
			`${where}: the log's heap reads ${String(aged.heap)} pages after ${String(k.age)} transactions against ${String(fresh.heap)} fresh and the free space map's descent`
		)
	}).pipe(Effect.scoped)
