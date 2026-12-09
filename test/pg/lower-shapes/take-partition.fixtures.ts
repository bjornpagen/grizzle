/** What take-partition.test.ts reads: its schema, its reads and one case's run. */

import { element, type Gen, int } from "@bjornpagen/testing/gen"
import { assertThat, atMost, multisetOf } from "@bjornpagen/testing/matcher"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { readWork } from "#bench/harness/explain.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { key, on, relation, schema } from "#compiler/public/schema.ts"
import {
	caseTransaction,
	fullWorldRole,
	type PgClassState,
	pgClassStates,
	servedRead,
	servedRun,
	standIn,
	type StateLoad
} from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Installed } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { PgConnection } from "#test/support/pg.ts"
import type { CaseConnection } from "#test/support/substrate/substrate.ts"

const i = int4

/**
 * A ledger shaped as metis's: each child's sittings of its stages, its item sessions at their stages (keyed by child,
 * stage and place too, as edullm's and metis's are), each session's attempts, a score each attempt's snapshot holds, and
 * a score asserted of some, which stands in place of the snapshot's.
 */
const Attempt = relation("Attempt", { child: i, n: i, at: i }, ["child", "n", "at"])
const ItemSession = relation("ItemSession", { child: i, n: i, stage: i }, ["child", "n"])
const Snapshot = relation("Snapshot", { child: i, n: i, at: i, score: i }, ["child", "n", "at"])
const Asserted = relation("Asserted", { child: i, n: i, at: i, score: i }, ["child", "n", "at"])
const Sitting = relation("Sitting", { sitting: i, child: i, stage: i }, ["sitting"])
const Ledger = schema(
	"TakePartition",
	[Attempt, ItemSession, Snapshot, Asserted, Sitting],
	[key(on(ItemSession, "child", "stage", "n"))]
)

/**
 * Each attempt's score in force: the score asserted of it, else its snapshot's where none is, as metis's credit reads
 * an attempt's values in force (a union, one rule an anti-join).
 */
const inForce = query(Ledger)
	.rule((r) => {
		const { child, n, at, score } = v(Asserted, "asserted")
		return r
			.match(Attempt, { child, n, at })
			.match(Asserted, { child, n, at, score })
			.find({ child, n, at, score })
	})
	.rule((r) => {
		const { child, n, at, score } = v(Snapshot, "snapshot")
		return r
			.match(Attempt, { child, n, at })
			.match(Snapshot, { child, n, at, score })
			.where(r.not(Asserted, { child, n, at }))
			.find({ child, n, at, score })
	})

/**
 * A sitting's sessions, each with its latest attempt's score in force attached, as metis's results page reads each
 * session's latest credit: the attachment's child a take of one by the attempts' times, newest first, correlated at
 * the session's child and place, its partition (lower/shapes/take/partition.ts), over the union of the scores in force.
 */
const latestRead = query(Ledger)
	.rule((r) => {
		const { child, n, stage } = v(ItemSession, "session")
		return r
			.match(Sitting, { sitting: r.param("sitting", i), child, stage })
			.match(ItemSession, { child, n, stage })
			.find({ child, n, stage })
	})
	.attach(
		"latest",
		(head) =>
			query(Ledger)
				.rule((r) => {
					const { at, score } = v(inForce, "inForce")
					return r.match(inForce, { child: head.child, n: head.n, at, score }).find({ at, score })
				})
				.orderBy(["at", "desc"])
				.take(1),
		"option"
	)

/**
 * The sessions of `latestRead`, each with its latest attempt's score in force attached where the take's input reads the
 * union twice, at each attempt's key: a node read twice under the attachment's take, which the take holds once at the
 * session's key (share/keys.ts restrictionWalk into the take's input at its partition, heldOnce), its derivation read at
 * both. Where the walk stopped at the take, the union was the statement's CTE, derived whole for every child stored and
 * read twice for each session.
 */
const heldLatestRead = query(Ledger)
	.rule((r) => {
		const { child, n, stage } = v(ItemSession, "session")
		return r
			.match(Sitting, { sitting: r.param("sitting", i), child, stage })
			.match(ItemSession, { child, n, stage })
			.find({ child, n, stage })
	})
	.attach(
		"latest",
		(head) =>
			query(Ledger)
				.rule((r) => {
					const { at, score } = v(inForce, "inForce")
					const again = v(inForce, "again")
					return r
						.match(inForce, { child: head.child, n: head.n, at, score })
						.match(inForce, { child: head.child, n: head.n, at, score: again.score })
						.find({ at, score })
				})
				.orderBy(["at", "desc"])
				.take(1),
		"option"
	)

/** Each child's total score in force. */
const totals = query(Ledger).rule((r) => {
	const { child, n, at, score } = v(inForce, "counted")
	return r.match(inForce, { child, n, at, score }).find({ child, total: r.sum(score) })
})

/** The children of the three greatest totals: a take of no correlation, so of no partition, ranking every child as one. */
const leaders = totals.orderBy(["total", "desc"]).take(3)

/**
 * A child's total where it is one of the leaders, read at the child: the parameter equates a column of the take's rows
 * that is no column of its partition, so it stays above the take, which ranks every child's total first.
 */
const leaderRead = query(Ledger).rule((r) => {
	const { total } = v(leaders, "leader")
	return r.match(leaders, { child: r.param("child", i), total }).find({ total })
})

/** The ledger installed through its first migration, with a reader whose workload's indexes the reads earn. */
export const partitionTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "take partition",
	fixture: Ledger,
	programs: { latestRead, heldLatestRead, leaderRead },
	contexts: [],
	label: "take_partition",
	ambient: ordinarySession
})

/**
 * A case: the children stored, each with `stages` stages of `sessions` item sessions, each of `attempts` attempts, the
 * latest of every third session asserted; the children stored beside them before the read is run again; and the
 * pg_class state its tables stand in as each load ends (test/support/advice.ts PgClassState).
 */
export interface PartitionCase {
	readonly children: number
	readonly stages: number
	readonly sessions: number
	readonly attempts: number
	readonly more: number
	readonly state: PgClassState
}

export const partitionGen: Gen<PartitionCase> = (s) => ({
	children: s.draw(int(10, 30)),
	stages: s.draw(int(2, 4)),
	sessions: s.draw(int(12, 24)),
	attempts: s.draw(int(2, 4)),
	more: s.draw(int(60, 160)),
	state: s.draw(element(pgClassStates))
})

export type StageFeature =
	| "beside a few children"
	| "beside many children"
	| `its tables ${PgClassState}`

export type LeaderFeature = "a leader's total" | "a child no leader"

/**
 * The statements storing children `from` to `to`: child c's sitting of each stage, its item session n at stage n mod
 * `stages`, each with `attempts` attempts, a snapshot score of each, and an asserted score of the latest attempt of
 * every third session. A score grows with its child, so the leaders are the children of the greatest numbers, no two totals tied.
 */
const stored = (
	installed: Installed,
	c: PartitionCase,
	from: number,
	to: number
): ReadonlyArray<string> => {
	const names = namesOf(installed)
	const children = `generate_series(${String(from)}, ${String(to)}) AS g(c)`
	const sessions = `FROM ${children}, generate_series(1, ${String(c.stages * c.sessions)}) AS h(n)`
	const attempts = `${sessions}, generate_series(1, ${String(c.attempts)}) AS a(at)`
	return [
		`INSERT INTO ${names.table(Sitting)} SELECT c * ${String(c.stages)} + s, c, s FROM ${children}, generate_series(0, ${String(c.stages - 1)}) AS t(s)`,
		`INSERT INTO ${names.table(ItemSession)} SELECT c, n, n % ${String(c.stages)} ${sessions}`,
		`INSERT INTO ${names.table(Attempt)} SELECT c, n, at ${attempts}`,
		`INSERT INTO ${names.table(Snapshot)} SELECT c, n, at, c * 10 + at ${attempts}`,
		`INSERT INTO ${names.table(Asserted)} SELECT c, n, ${String(c.attempts)}, c * 10 + 5 ${sessions} WHERE n % 3 = 0`
	]
}

/** The case's children `from` to `to` stored (`stored`). */
const store = (
	installed: Installed,
	connection: PgConnection,
	c: PartitionCase,
	from: number,
	to: number
) =>
	Effect.forEach(stored(installed, c, from, to), (sql) => connection.query(sql, []), {
		discard: true
	})

/**
 * The case's children `first` on, `units` of them, stored as one load its tables stand in a pg_class state after
 * (test/support/advice.ts standIn).
 */
const storing = (
	installed: Installed,
	connection: PgConnection,
	c: PartitionCase,
	first: number,
	units: number
): StateLoad => {
	const names = namesOf(installed)
	return {
		tables: [
			names.table(Attempt),
			names.table(ItemSession),
			names.table(Snapshot),
			names.table(Asserted),
			names.table(Sitting)
		],
		units,
		load: (from, to) => store(installed, connection, c, first + from - 1, first + to - 1)
	}
}

/**
 * The children a latest case stores beside its own before any of them, numbered past every child a case stores, each
 * of one sitting at stage 0 and one item session of one attempt, snapshot and assertion: a store large beside the
 * stage's rows: `rows` children, one past the read's bound, so a read of any relation whole, or at a prefix every child
 * shares, reads past it.
 */
const besideChildren = (
	installed: Installed,
	c: PartitionCase,
	rows: number
): ReadonlyArray<string> => {
	const names = namesOf(installed)
	const children = `FROM generate_series(1000000, ${String(1_000_000 + rows - 1)}) AS g(c)`
	return [
		`INSERT INTO ${names.table(Sitting)} SELECT c * ${String(c.stages)}, c, 0 ${children}`,
		`INSERT INTO ${names.table(ItemSession)} SELECT c, 1, 1 % ${String(c.stages)} ${children}`,
		`INSERT INTO ${names.table(Attempt)} SELECT c, 1, 1 ${children}`,
		`INSERT INTO ${names.table(Snapshot)} SELECT c, 1, 1, 1 ${children}`,
		`INSERT INTO ${names.table(Asserted)} SELECT c, 1, 1, 1 ${children}`
	]
}

/**
 * One case of the latest read in its one transaction, which the case's end rolls back: the children beside
 * (`besideChildren`) stored, then children 1 to `children`, its tables stood in the case's pg_class state, the read of
 * child 1's stage 0 through its sitting run under its carried advice once the plan laws hold over it
 * (test/support/advice.ts servedRun); then `more` children stored beside them, stood again, and the read run again.
 * Both times its work (bench/harness/explain.ts readWork) is at most three times the stage's stored rows, its sitting, its
 * sessions, their attempts, snapshots and assertions: each session's take reads that session's attempts by its key, the
 * union's arms each at it, and the asserted scores one probe a snapshot. A take ranked beside its parents, over the
 * union derived for every child, reads every child's rows; one ranked inside each session over the union derived at the
 * sitting's keys and read beside each session, a CTE no index reads, reads the stage's every attempt once for each of
 * its sessions, past three times its rows from twelve sessions on. And the held read (`heldLatestRead`) is run beside
 * it, its work at most three times the stage's rows and each session's scores in force read again, the union held once
 * at each session's key and read twice: where the restriction stopped at the take, the union is derived whole, every
 * child's, for each session.
 */
export const runLatest = (
	installed: Installed,
	connection: CaseConnection,
	c: PartitionCase,
	k: Case<StageFeature>
) =>
	Effect.gen(function* () {
		const session = caseTransaction(connection)
		/** The stage's stored rows: its sitting, its sessions, their attempts and snapshots, and at most one assertion each. */
		const own = 1 + c.sessions * (2 + 2 * c.attempts)
		/** The held read's own rows: the stage's, and each session's scores in force read a second time where held. */
		const heldOwn = own + c.sessions * c.attempts
		const reads = [
			{ query: latestRead, label: "the read of child 1's stage", own },
			{ query: heldLatestRead, label: "the held read of child 1's stage", own: heldOwn }
		] as const
		for (const sql of besideChildren(installed, c, 3 * heldOwn + 1)) {
			yield* connection.query(sql, [])
		}
		yield* standIn(session, storing(installed, connection, c, 1, c.children), c.state)
		const served = yield* Effect.forEach(reads, (r) =>
			Effect.map(
				servedRead(installed, fullWorldRole(installed, Ledger, []), r.query, r.label),
				(read) => ({ ...r, read })
			)
		)
		const bounded = (children: number) =>
			Effect.forEach(served, ({ read, label, own: rows }) =>
				Effect.map(servedRun(session, read, { sitting: c.stages }), (plan) => {
					const work = readWork(plan)
					const bound = 3 * rows
					assertThat(
						work,
						atMost(bound),
						`${Formatter.format(c)}: ${label} beside ${String(children)} children reads ${String(work)} rows, past its bound ${String(bound)} (the stage's ${String(rows)})\n${read.statement.sql}`
					)
				})
			)
		yield* bounded(c.children)
		yield* standIn(session, storing(installed, connection, c, c.children + 1, c.more), c.state)
		yield* bounded(c.children + c.more)
		k.note(c.children < 20 ? "beside a few children" : "beside many children")
		k.note(`its tables ${c.state}`)
	})

/**
 * The leaders' totals as a second implementation computes them, in plain SQL over the stored tables: each attempt's
 * score in force, each child's total, the three greatest (a score grows with its child, so no two children's totals
 * tie), and the total of the child `$1` where it is one of them.
 */
const leadersBySql = (installed: Installed): string => {
	const names = namesOf(installed)
	const [attempt, snapshot, asserted] = [
		names.table(Attempt),
		names.table(Snapshot),
		names.table(Asserted)
	]
	const attempted = (row: string) =>
		`EXISTS (SELECT FROM ${attempt} AS a WHERE a.child = ${row}.child AND a.n = ${row}.n AND a.at = ${row}.at)`
	return Arr.join(
		[
			`WITH f AS (SELECT s.child, s.n, s.at, s.score FROM ${asserted} AS s WHERE ${attempted("s")}`,
			`UNION SELECT s.child, s.n, s.at, s.score FROM ${snapshot} AS s WHERE ${attempted("s")}`,
			`AND NOT EXISTS (SELECT FROM ${asserted} AS x WHERE x.child = s.child AND x.n = s.n AND x.at = s.at)),`,
			"t AS (SELECT child, sum(score) AS total FROM f GROUP BY child ORDER BY total DESC LIMIT 3)",
			"SELECT total::text FROM t WHERE child = $1::integer"
		],
		" "
	)
}

/**
 * One case of the leaders' read in its one transaction: children 1 to `children` stored, the read of a child's total
 * among the leaders, the greatest child's (a leader's) or child 1's (no leader's), equal to the second implementation's
 * (leadersBySql). Restricted below the take, the parameter would rank its own child's total alone, child 1 then a
 * leader of one.
 */
export const runLeaders = (
	installed: Installed,
	connection: PgConnection,
	c: PartitionCase,
	k: Case<LeaderFeature>
) =>
	Effect.gen(function* () {
		yield* store(installed, connection, c, 1, c.children)
		const leaders = yield* servedRead(
			installed,
			fullWorldRole(installed, Ledger, []),
			leaderRead,
			"the read of a child's total among the leaders"
		)
		for (const child of [c.children, 1]) {
			const read = yield* connection.queryValues(leaders.statement.sql, leaders.params({ child }))
			const expected = yield* connection.queryValues(leadersBySql(installed), [String(child)])
			const texts = (rows: ReadonlyArray<ReadonlyArray<unknown>>) =>
				Arr.map(rows, (row) => String(row[0]))
			assertThat(
				texts(read),
				multisetOf(texts(expected)),
				`${Formatter.format(c)}: child ${String(child)}'s total among the three leaders\n${leaders.statement.sql}`
			)
			k.note(child === 1 ? "a child no leader" : "a leader's total")
		}
	})
