/** What deadline-cancel.test.ts reads: where a Db call's deadline passes while the server runs it, and its run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Cause, Clock, Deferred, Duration, Effect, Exit, Fiber, Option, Result } from "effect"
import { TestClock } from "effect/testing"
import { after, Sla } from "#adapter/deadline.ts"
import {
	nothingImmediate,
	oneShotStatement,
	readFrame,
	runFramed,
	writeFrame
} from "#adapter/wire/batch.ts"
import type { SealedSession } from "#adapter/wire/session.ts"
import { quoteIdent } from "#compiler/core/text.ts"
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

/**
 * Where a call's deadline passes while the server runs it (wire/batch.ts byDeadline): a read whose statement takes a
 * unit's advisory lock and then sleeps; a write that took the unit's lock and inserted a row, at a statement that
 * sleeps, before its COMMIT is written; or a write that took the unit's lock, at its COMMIT, which waits on a deferred
 * trigger's lock another session holds. Each holds the unit's lock, as a ChangeSet over a unit holds it, when its
 * deadline passes.
 */
type Passing = "a read's statement" | "a write's statement" | "a write's COMMIT"

export const passings: Gen<Passing> = (source) =>
	source.draw(element<Passing>(["a read's statement", "a write's statement", "a write's COMMIT"]))

export type PassingFeature = `deadline passed at ${Passing}`

/**
 * The stopped call's Sla. Its passing is the case's own act (TestClock): the call's clock stands until the case moves
 * it past the Sla, which it does once the server shows the call waiting where the case stops it.
 */
const caseSla: Sla = Result.getOrThrow(Sla.parse(Duration.seconds(1)))

/**
 * A case on a fresh clone: its schema fenced for a login of its own, a table `t (k)` the login writes, whose every row a
 * deferred constraint trigger checks at COMMIT by taking the advisory lock `gate`, a function `hold(k)` that takes the
 * transaction-level advisory lock `k` and then sleeps until cancelled, and a pool of one session of the login. A call
 * runs on a leased session on the case's clock, and the case passes its deadline once the server shows it waiting at
 * `passing`. Then a lawful write on the pool, which takes the same unit's lock.
 *
 * What holds: a read fails as its deadline's (FlightTimedOut); a write, whose COMMIT rides its flight (wire/batch.ts
 * runEntered), stopped at a statement is of unknown fate (CommitLost `timedOut`), since the deadline severs the
 * connection right after its CancelRequest, before the server answers it; one stopped at COMMIT as the server answered
 * COMMIT where that answer came before the connection was severed, the cancel's 57014 read as the deadline's
 * (FlightTimedOut, nothing committed), never as the server's refusal (CommitRefused), else of unknown fate (CommitLost
 * `timedOut`); the server ended the
 * statement at the deadline's CancelRequest, so its backend runs nothing and its locks, the unit's advisory lock among
 * them, are released; the lawful write after it, which waits on the unit's lock by its own deadline, commits on the pool;
 * nothing of the stopped call committed, and no backend of the login is left idle in a transaction.
 */
export const runPassed = (passing: Passing, c: Case<PassingFeature>) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const raw = yield* s.schema(freshSchema)
		const login = yield* substrateLogin(raw, "pooled", roleDefaults)
		const fence = fenceSql(raw, login.role)
		for (const { sql, params } of fence.slice(
			0,
			fence.length - sessionFunctionsSql(raw, [login.role]).length
		)) {
			yield* s.admin.query(sql, params)
		}
		const holder = yield* superuserClient(s.cluster, s.database, "deadline cancel gate holder")
		const [held] = yield* holder.query("SELECT pg_catalog.pg_backend_pid()::text", [])
		/** The gate's lock and the unit's: keys from the holder's own pid, which no other case of the database holds. */
		const gate = String(held?.[0])
		const unit = String(-Number(held?.[0]))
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
		yield* s.admin.query(
			`CREATE FUNCTION ${schema}."hold"(k int8) RETURNS text LANGUAGE plpgsql AS $$BEGIN PERFORM pg_catalog.pg_advisory_xact_lock(k); PERFORM pg_catalog.pg_sleep('infinity'); RETURN 'held'; END$$`,
			[]
		)
		const pool = yield* poolFor(login, {
			...defaultPool,
			seal: sealText(raw),
			pool: { kind: "kept", max: 1 }
		})
		const write = writeFrame(prologueIn(raw), nothingImmediate, noAdvice)
		const insert = (k: number) =>
			oneShotStatement(testSql(`INSERT INTO ${table} ("k") VALUES (${String(k)})`), [])
		const unitLock = oneShotStatement(
			testSql(`SELECT 1::text FROM pg_catalog.pg_advisory_xact_lock(${unit})`),
			[]
		)
		const holding = oneShotStatement(testSql(`SELECT ${schema}."hold"(${unit})`), [])
		/** The stopped call on `session`, by a deadline the case's Sla from now on its clock. */
		const stoppedCall = (session: SealedSession) =>
			Effect.flatMap(after(caseSla), (deadline) => {
				switch (passing) {
					case "a read's statement":
						return runFramed(session, deadline, readFrame(prologueIn(raw), noAdvice), [holding])
					case "a write's statement":
						return runFramed(session, deadline, write, [insert(1), holding])
					case "a write's COMMIT":
						return runFramed(session, deadline, write, [unitLock, insert(1)])
				}
			})
		if (passing === "a write's COMMIT") {
			yield* holder.query("SELECT pg_catalog.pg_advisory_lock($1::bigint)", [gate])
		}
		const clock = yield* TestClock.make()
		const leased = yield* Deferred.make<{ readonly pid: number }>()
		const stopped = yield* Effect.forkChild(
			Effect.scoped(
				Effect.gen(function* () {
					const session = yield* leaseOf(pool)
					yield* Deferred.succeed(leased, { pid: yield* backendPidOf(session) })
					return yield* Effect.provideService(stoppedCall(session), Clock.Clock, clock)
				})
			),
			{ startImmediately: true }
		)
		const { pid } = yield* Deferred.await(leased)
		/** The stopped call's backend waits where `passing` stops it: asleep in hold, or at COMMIT on the gate. */
		const waiting = Effect.map(
			s.admin.queryValues(
				"SELECT coalesce(wait_event::text, ''), query FROM pg_catalog.pg_stat_activity WHERE pid = $1::int4",
				[pid]
			),
			(rows) =>
				passing === "a write's COMMIT"
					? rows[0]?.[0] === "advisory" && rows[0][1] === "COMMIT"
					: rows[0]?.[0] === "PgSleep"
		)
		yield* until(waiting)
		yield* clock.adjust(Duration.nanos(caseSla))
		const exit = yield* Fiber.await(stopped)
		const failure = Exit.isFailure(exit) ? Cause.findErrorOption(exit.cause) : Option.none()
		assert.ok(
			Option.exists(failure, (f) => {
				switch (passing) {
					case "a read's statement":
						return f._tag === "FlightTimedOut"
					case "a write's statement":
						return f._tag === "CommitLost" && f.why === "timedOut"
					case "a write's COMMIT":
						return f._tag === "FlightTimedOut" || (f._tag === "CommitLost" && f.why === "timedOut")
				}
			}),
			`a read its deadline ended fails as the deadline's; a write, whose COMMIT rides its flight, is of unknown fate where the deadline severed it right after its CancelRequest, before the server's answer to it, as a statement's always is, and at COMMIT as the deadline's where the server answered COMMIT with the cancel's 57014, never as the server's refusal, or else of unknown fate; the rows say what the server did: ${passing}: ${Exit.isFailure(exit) ? Cause.pretty(exit.cause) : "it succeeded"}`
		)
		if (passing === "a write's COMMIT") {
			yield* holder.query("SELECT pg_catalog.pg_advisory_unlock($1::bigint)", [gate])
		}
		const lawful = yield* leaseOf(pool).pipe(
			Effect.flatMap((session) => framedNow(session, write, [unitLock, insert(9)])),
			Effect.scoped,
			Effect.exit
		)
		assert.ok(
			Exit.isSuccess(lawful),
			`the next call on the pool takes the unit's lock the stopped call held, and commits: ${passing}: ${Exit.isFailure(lawful) ? Cause.pretty(lawful.cause) : ""}`
		)
		/**
		 * The server ended the stopped call's statement at the deadline's CancelRequest: its backend runs nothing of it,
		 * a fact that comes within a round trip of the request the call sent before it ended.
		 */
		const ended = backendState(pid).pipe(Effect.map((b) => b.state !== "active"))
		yield* until(ended)
		const rows = yield* s.admin.queryValues(`SELECT "k"::text FROM ${table} ORDER BY "k"`, [])
		assert.deepEqual(rows, [["9"]], `nothing of the stopped call committed: ${passing}`)
		const idle = yield* s.admin.queryValues(
			"SELECT count(*)::text FROM pg_catalog.pg_stat_activity WHERE usename = $1 AND state LIKE 'idle in transaction%'",
			[login.role]
		)
		assert.deepEqual(idle, [["0"]], "no backend of the login is left idle in a transaction")
		c.note(`deadline passed at ${passing}`)
	})
