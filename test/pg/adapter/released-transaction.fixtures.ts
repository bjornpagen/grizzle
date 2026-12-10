/** What released-transaction.test.ts reads: how a Db transaction of several flights stops between two, and its run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Deferred, Effect, Exit, Fiber, Result } from "effect"
import {
	type FlightBatch,
	nothingImmediate,
	oneShotStatement,
	runFramed,
	runFramedFlights,
	writeFrame
} from "#adapter/wire/batch.ts"
import type { Session } from "#adapter/wire/session.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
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
import { freshSchema, Substrate } from "#test/support/substrate/substrate.ts"

/**
 * How a Db transaction of several flights stops once its first flight has drained, the transaction open: its fiber
 * interrupted while it draws the next batch, as a caller's timeout or a request's end lands while the next share is
 * bound on the host; or a defect, of the draw of the next batch or of the read of the first one's outcomes.
 */
type BetweenFlights = "interrupted drawing" | "dies drawing" | "dies reading"

export const betweenFlights: Gen<BetweenFlights> = (source) =>
	source.draw(element<BetweenFlights>(["interrupted drawing", "dies drawing", "dies reading"]))

export type BetweenFlightsFeature = `stopped: ${BetweenFlights}`

/**
 * A case on a fresh clone: its schema fenced as an installation's for a login of its own, a table `t (k)` the login
 * writes, and a pool of one session of the login. A lease runs a Db transaction of several flights whose first batch
 * inserts k = 1 and which stops between flights as `end` says; the lease ends. Then a second lease, a lawful call that
 * inserts k = 2.
 *
 * What holds: the session the stopped call left is not open once its lease ended, so its release closed it; the
 * lawful call commits; the table holds its row alone, nothing of the stopped call; the stopped call's backend exits;
 * and no backend of the login is left idle in a transaction.
 */
export const runBetweenFlights = (end: BetweenFlights, c: Case<BetweenFlightsFeature>) =>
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
		const table = `${quoteIdent(raw)}."t"`
		yield* s.admin.query(`CREATE TABLE ${table} ("k" int4 PRIMARY KEY)`, [])
		yield* s.admin.query(`GRANT SELECT, INSERT ON ${table} TO ${quoteIdent(login.role)}`, [])
		const pool = yield* poolFor(login, {
			...defaultPool,
			seal: sealText(raw),
			pool: { kind: "kept", max: 1 }
		})
		const frame = writeFrame(prologueIn(raw), nothingImmediate, noAdvice)
		const insert = (k: number) =>
			oneShotStatement(testSql(`INSERT INTO ${table} ("k") VALUES (${String(k)})`), [])

		const drawing = yield* Deferred.make<void>()
		let drawn = 0
		const next = (): Effect.Effect<FlightBatch<number> | undefined> =>
			Effect.suspend((): Effect.Effect<FlightBatch<number> | undefined> => {
				drawn += 1
				if (drawn === 1) {
					return Effect.succeed({ statements: [insert(1)], batch: 1 })
				}
				switch (end) {
					case "interrupted drawing":
						return Deferred.succeed(drawing, undefined).pipe(Effect.andThen(Effect.never))
					case "dies drawing":
						return Effect.die(new Error("a defect drawing the second batch"))
					case "dies reading":
						return Effect.undefined
				}
			})
		const read = (): void => {
			if (end === "dies reading") {
				throw new Error("a defect reading the first batch's outcomes")
			}
		}
		const held: Array<{ readonly session: Session; readonly pid: number }> = []
		const stopped = yield* Effect.forkChild(
			Effect.scoped(
				Effect.gen(function* () {
					const session = yield* pool.lease
					held.push({ session, pid: yield* backendPidOf(session) })
					return yield* runFramedFlights(session, frame, next, read, [])
				})
			),
			{ startImmediately: true }
		)
		if (end === "interrupted drawing") {
			yield* Deferred.await(drawing)
			yield* Fiber.interrupt(stopped)
		}
		const exit = yield* Fiber.await(stopped)
		assert.ok(
			end === "interrupted drawing" ? Exit.hasInterrupts(exit) : Exit.hasDies(exit),
			`the stopped call ends as it stopped: ${end}`
		)
		const [first] = held
		assert.ok(first !== undefined, "the stopped call leased a session")
		assert.notEqual(
			first.session.state(),
			"open",
			"a session released with its transaction open is not open: its release closes it"
		)

		const lawful = yield* pool.lease.pipe(
			Effect.flatMap((session) => runFramed(session, frame, [insert(2)])),
			Effect.scoped,
			Effect.result
		)
		assert.ok(
			Result.isSuccess(lawful),
			`the lawful call after it commits: ${Result.isFailure(lawful) ? lawful.failure._tag : ""}`
		)
		const rows = yield* s.admin.queryValues(`SELECT "k"::text FROM ${table} ORDER BY "k"`, [])
		assert.deepEqual(rows, [["2"]], "the table holds the lawful call's row alone")
		/** The closed session's backend exits once the server reads its Terminate. */
		const exited = backendState(first.pid).pipe(
			Effect.map((b) => b.state === "gone"),
			until
		)
		yield* exited
		const idle = yield* s.admin.queryValues(
			"SELECT count(*)::text FROM pg_catalog.pg_stat_activity WHERE usename = $1 AND state = 'idle in transaction'",
			[login.role]
		)
		assert.deepEqual(idle, [["0"]], "no backend of the login is left idle in a transaction")
		c.note(`stopped: ${end}`)
	})
