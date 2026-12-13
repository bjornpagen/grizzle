/** What interrupted-write.test.ts reads: where a Db write stops before or at its COMMIT, and its run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Cause, Deferred, Effect, Exit, Fiber, Option } from "effect"
import {
	type BatchStatement,
	nothingImmediate,
	oneShotStatement,
	takenRows,
	writeFrame
} from "#adapter/wire/batch.ts"
import type { Session } from "#adapter/wire/session.ts"
import { prepared } from "#compiler/core/prepared.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import type { Param } from "#compiler/plan/common.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import { framedNow, leaseOf } from "#test/support/deadline.ts"
import { fenceSql, prologueIn } from "#test/support/flight/model.ts"
import {
	backendPidOf,
	backendState,
	defaultPool,
	poolFor,
	roleDefaults,
	substrateLogin,
	until
} from "#test/support/pg/adapter/support.ts"
import { sealText, sessionFunctionsSql } from "#test/support/session-seal.ts"
import { testSql } from "#test/support/sql.ts"
import { superuserClient } from "#test/support/substrate/shared.ts"
import { freshSchema, Substrate } from "#test/support/substrate/substrate.ts"
import { paramBinary } from "#test/support/wire.ts"

/**
 * Where a Db write stops (wire/batch.ts runEntered, its COMMIT in its statements' flight): interrupted while a
 * statement runs, blocked on a lock; once every statement answered, the interruption coming as the last one's row
 * arrives, its COMMIT already sent; while its COMMIT runs, blocked at a deferred trigger's lock; or at a statement
 * whose parameter pg cannot serialize, which pg would skip while it sends the rest of the flight (pg 8.23 query.js
 * prepare), its COMMIT among them.
 */
type Stop =
	| "while its statements run"
	| "once its statements answered"
	| "while its COMMIT runs"
	| "at a statement pg cannot bind"

export const stops: Gen<Stop> = (source) =>
	source.draw(
		element<Stop>([
			"while its statements run",
			"once its statements answered",
			"while its COMMIT runs",
			"at a statement pg cannot bind"
		])
	)

export type StopFeature = `stopped ${Stop}`

/**
 * A parameter pg cannot serialize: binary bytes whose buffer was transferred away, which pg 8.23 cannot copy into its
 * Bind (utils.js prepareValue, Buffer.from of a detached ArrayBuffer throws), so it answers the query with the error and
 * sends the queries after it (query.js prepare), a COMMIT among them where the flight carries one.
 */
const unserializable = (): Param => {
	const bytes = new Uint8Array(1)
	bytes.buffer.transfer()
	return paramBinary(bytes)
}

/**
 * A case on a fresh clone: its schema fenced as an installation's for a login of its own, a table `t (k)` the login
 * writes, whose every row a deferred constraint trigger checks at COMMIT by taking the transaction-level advisory lock
 * `gate`, and a pool of one session of the login. A lease runs a write that stops as `stop` says; the lease ends. Then
 * a second lease, a lawful write of k = 9.
 *
 * What holds: a write interrupted while its flight is in flight is abandoned, its session evicted, never handed back
 * to the pool, its backend exiting: one interrupted while a statement runs has it cancelled, so its transaction aborts
 * and the COMMIT behind it rolls back, committing nothing; one interrupted as its last answer arrives may lose the race
 * to its COMMIT, which the server reads before the CancelRequest, so it committed all of its rows or none, never part;
 * a write interrupted while its COMMIT waits on the trigger's lock, every statement answered, waits out its COMMIT,
 * which cancels nothing, then ends as its interruption: it committed, and its session, idle and in no transaction, goes
 * back to the pool; a write of which pg would skip a statement is refused before any byte of its flight is written, the
 * driver's failure, never CommitLost, and commits nothing, its session evicted; the lawful write commits; and no
 * backend of the login is left idle in a transaction.
 */
export const runInterrupted = (stop: Stop, c: Case<StopFeature>) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const raw = yield* s.schema(freshSchema)
		const login = yield* substrateLogin(raw, "pooled", roleDefaults)
		/** The fence for the login without the session functions substrateLogin made already, its last statements. */
		const fence = fenceSql(raw, login.role)
		for (const { sql, params } of fence.slice(
			0,
			fence.length - sessionFunctionsSql(raw, [login.role]).length
		)) {
			yield* s.admin.query(sql, params)
		}
		const holder = yield* superuserClient(s.cluster, s.database, "interrupted write lock holder")
		const [held] = yield* holder.query("SELECT pg_catalog.pg_backend_pid()::text", [])
		/** The lock the gate takes: the holder's own backend's pid, a key no other case of the database holds. */
		const gate = String(held?.[0])
		const schema = quoteIdent(raw)
		const table = `${schema}."t"`
		yield* s.admin.query(`CREATE TABLE ${table} ("k" int4 PRIMARY KEY)`, [])
		yield* s.admin.query(`GRANT SELECT, INSERT ON ${table} TO ${quoteIdent(login.role)}`, [])
		yield* s.admin.query(
			`CREATE FUNCTION ${schema}."gate"() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN PERFORM pg_catalog.pg_advisory_xact_lock(${gate}); RETURN NULL; END$$`,
			[]
		)
		yield* s.admin.query(
			`CREATE CONSTRAINT TRIGGER "gate" AFTER INSERT ON ${table} DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ${schema}."gate"()`,
			[]
		)
		const pool = yield* poolFor(login, {
			...defaultPool,
			seal: sealText(raw),
			pool: { kind: "kept", max: 1 }
		})
		const frame = writeFrame(prologueIn(raw), nothingImmediate, noAdvice)
		const insert = (k: number, params: ReadonlyArray<Param>) =>
			oneShotStatement(
				testSql(
					`INSERT INTO ${table} ("k") VALUES (${String(k)}${params.length === 0 ? "" : " + length($1::text)"})`
				),
				params
			)
		/** Done as the row of the stopped write's last statement arrives, before its answer ends. */
		const answered = yield* Deferred.make<void>()
		const statements = ((): ReadonlyArray<BatchStatement> => {
			switch (stop) {
				case "while its statements run":
					return [
						insert(1, []),
						oneShotStatement(
							testSql(`SELECT 1::text FROM pg_catalog.pg_advisory_xact_lock(${gate})`),
							[]
						)
					]
				case "once its statements answered":
					return [
						insert(1, []),
						{
							_tag: "prepared",
							text: prepared({
								text: testSql(`INSERT INTO ${table} ("k") VALUES (2) RETURNING "k"::text`),
								types: []
							}),
							params: [],
							intake: takenRows(() => {
								Deferred.doneUnsafe(answered, Exit.void)
							}),
							tables: []
						}
					]
				case "while its COMMIT runs":
					return [insert(1, []), insert(2, [])]
				case "at a statement pg cannot bind":
					return [insert(1, []), insert(2, [unserializable()]), insert(3, [])]
			}
		})()
		const blocked = stop === "while its statements run" || stop === "while its COMMIT runs"
		if (blocked) {
			yield* holder.query("SELECT pg_catalog.pg_advisory_lock($1::bigint)", [gate])
		}
		const leased = yield* Deferred.make<{ readonly session: Session; readonly pid: number }>()
		const stopped = yield* Effect.forkChild(
			Effect.scoped(
				Effect.gen(function* () {
					const session = yield* leaseOf(pool)
					yield* Deferred.succeed(leased, { session, pid: yield* backendPidOf(session) })
					return yield* framedNow(session, frame, statements)
				})
			),
			{ startImmediately: true }
		)
		const first = yield* Deferred.await(leased)
		/** The stopped write's backend waits on the gate, at a statement or at COMMIT, as `query` says. */
		const waitsAt = (query: string) =>
			Effect.map(
				s.admin.queryValues(
					"SELECT coalesce(wait_event::text, ''), query FROM pg_catalog.pg_stat_activity WHERE pid = $1::int4",
					[first.pid]
				),
				(rows) => rows[0]?.[0] === "advisory" && (query === "" || rows[0][1] === query)
			)
		switch (stop) {
			case "while its statements run":
				yield* until(waitsAt(""))
				yield* Fiber.interrupt(stopped)
				break
			case "once its statements answered":
				yield* Deferred.await(answered)
				yield* Fiber.interrupt(stopped)
				break
			case "while its COMMIT runs": {
				yield* until(waitsAt("COMMIT"))
				const interrupting = yield* Effect.forkChild(Fiber.interrupt(stopped), {
					startImmediately: true
				})
				yield* Effect.yieldNow
				/**
				 * The interruption retired the session and cancels COMMIT where it waits: the gate is let go once COMMIT has
				 * left its wait, or at once where the session was not retired, so a write whose interruption waits out its
				 * COMMIT ends rather than waiting on the gate.
				 */
				const cancelled = Effect.map(
					waitsAt("COMMIT"),
					(waits) => !waits || first.session.state() !== "retired"
				)
				yield* until(cancelled)
				yield* holder.query("SELECT pg_catalog.pg_advisory_unlock($1::bigint)", [gate])
				yield* Fiber.join(interrupting)
				break
			}
			case "at a statement pg cannot bind":
				break
		}
		const exit = yield* Fiber.await(stopped)
		if (stop === "while its statements run") {
			yield* holder.query("SELECT pg_catalog.pg_advisory_unlock($1::bigint)", [gate])
		}
		if (stop === "at a statement pg cannot bind") {
			const failure = Exit.isFailure(exit) ? Cause.findErrorOption(exit.cause) : Option.none()
			assert.ok(
				Option.exists(failure, (f) => f._tag === "DriverFailure"),
				`a write pg skipped a statement of fails as the driver's failure, never CommitLost: ${Exit.isFailure(exit) ? Cause.pretty(exit.cause) : "it committed"}`
			)
		} else {
			assert.ok(Exit.hasInterrupts(exit), `the stopped write ends as its interruption: ${stop}`)
		}
		/**
		 * Whether the call handed its session back: it did where the interruption came once every statement had answered,
		 * so it waited out the COMMIT, cancelling nothing; where it came while the flight was in flight, the call
		 * abandoned the flight and evicted the session, never handing it back to the pool, and its backend exits. A
		 * statement it cancelled, or a flight never written, is the second; one stopped while COMMIT waits the first; and
		 * one stopped as its last answer arrives either, as that answer and the interruption race.
		 */
		const kept = first.session.state() === "open"
		switch (stop) {
			case "while its statements run":
			case "at a statement pg cannot bind":
				assert.ok(
					!kept,
					"the stopped write's session is evicted as its lease ends, never handed back to the pool"
				)
				break
			case "while its COMMIT runs":
				assert.ok(
					kept,
					"a write whose interruption waited out its COMMIT hands its session back, idle in no transaction"
				)
				break
			case "once its statements answered":
				break
		}
		if (!kept) {
			const evicted = backendState(first.pid).pipe(Effect.map((b) => b.state === "gone"))
			yield* until(evicted)
		}
		const idle = yield* s.admin.queryValues(
			"SELECT count(*)::text FROM pg_catalog.pg_stat_activity WHERE usename = $1 AND state LIKE 'idle in transaction%'",
			[login.role]
		)
		assert.deepEqual(idle, [["0"]], "no backend of the login is left idle in a transaction")
		const rows = yield* s.admin.queryValues(`SELECT "k"::text FROM ${table} ORDER BY "k"`, [])
		const whole = [["1"], ["2"]]
		switch (stop) {
			case "while its statements run":
			case "at a statement pg cannot bind":
				assert.deepEqual(rows, [], `a write stopped before its COMMIT commits nothing: ${stop}`)
				break
			case "once its statements answered":
				assert.ok(
					(rows.length === 2 && rows[0]?.[0] === "1" && rows[1]?.[0] === "2") ||
						(!kept && rows.length === 0),
					`a write whose COMMIT raced its interruption committed all of its rows or none, all where it waited COMMIT out: ${rows.length} rows`
				)
				break
			case "while its COMMIT runs":
				assert.deepEqual(
					rows,
					whole,
					"a write whose interruption waited out its COMMIT committed it"
				)
				break
		}
		const lawful = yield* leaseOf(pool).pipe(
			Effect.flatMap((session) =>
				Effect.tap(backendPidOf(session), () => framedNow(session, frame, [insert(9, [])]))
			),
			Effect.scoped,
			Effect.exit
		)
		assert.ok(
			Exit.isSuccess(lawful) && (lawful.value !== first.pid || kept),
			`the lawful write after it commits, on a session of its own where the stopped one was evicted: ${Exit.isFailure(lawful) ? Cause.pretty(lawful.cause) : "the stopped write's backend"}`
		)
		const after = yield* s.admin.queryValues(`SELECT "k"::text FROM ${table} WHERE "k" = 9`, [])
		assert.deepEqual(after, [["9"]], "the lawful write's row is stored")
		c.note(`stopped ${stop}`)
	})
