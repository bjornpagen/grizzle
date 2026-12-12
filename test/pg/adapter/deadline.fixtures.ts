/** What deadline.test.ts reads: its schema, its template, its box and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Clock, Duration, Effect, Exit, Fiber, Formatter, Layer, Result } from "effect"
import { TestClock } from "effect/testing"
import { transactionTimeoutOf } from "#adapter/deadline.ts"
import { readServedRole, servedSessions } from "#adapter/pool/served.ts"
import { Db, Deadline, Sla } from "#adapter/public/db.ts"
import type { ServedRole } from "#adapter/types/layer.ts"
import type { PoolState } from "#adapter/wire/pool.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import type { CallError } from "#compiler/live/index.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { mutable, relation, schema, unit } from "#compiler/public/schema.ts"
import { listedRows, writeAnswerOf } from "#test/support/calls.ts"
import { testSla } from "#test/support/deadline.ts"
import type { Generated } from "#test/support/install-migrate.ts"
import { sourcedDbLayer } from "#test/support/live-layer.ts"
import { clusterConnection, poolHolding } from "#test/support/pg.ts"
import { until } from "#test/support/pg/adapter/support.ts"
import { fixtureTemplate, openedIn } from "#test/support/pg/reads/support.ts"
import type { SubstrateCase } from "#test/support/substrate/substrate.ts"
import { makeTap, queriesSent } from "#test/support/wire-tap.ts"

const Note = relation("Note", { id: int4, n: int4 }, ["id"])

/** One mutable relation, put and read by its key. */
const Notes = schema("deadline", [Note], [mutable(Note), unit("Noted", { id: int4 }, "keyed")])

/** The login's two programs: a put of the notes it is given, and a read of one note by its key. */
const programs = Object.freeze({
	put: ChangeSet.empty(Notes).put(Note, []),
	read: query(Notes).rule((r) => {
		const { n } = v(Note, "note")
		return r.match(Note, { id: param("id", int4), n }).find({ n })
	})
})

const deadlineInstall = Object.freeze({ label: "deadline", programs })

/** Notes installed as `grizzle generate` drafts it: the template every case clones. */
export const deadlineTemplate = fixtureTemplate(import.meta, Notes, deadlineInstall)

/**
 * Where the server stops answering the call (see deadline.test.ts): its connection's startup, a read's flight after its
 * BEGIN answered, or a write's flight after every statement but its COMMIT answered, COMMIT sent; or a read's flight
 * after its BEGIN answered whose caller's Sla is longer than its login's SLA, which bounds it.
 */
type Point =
	| "connect"
	| "read before COMMIT"
	| "COMMIT sent"
	| "read past its login's SLA"
	| "read before COMMIT, its cancel stalled"

export type DeadlineFeature = `held at ${Point}`

export const pointGen: Gen<Point> = (source) =>
	source.draw(
		element<Point>([
			"connect",
			"read before COMMIT",
			"COMMIT sent",
			"read past its login's SLA",
			"read before COMMIT, its cancel stalled"
		])
	)

/**
 * The case's Sla, of the call the server stops answering. Its passing is the case's own act: the call's clock is the
 * case's (TestClock), which stands until the case moves it, so the call runs by it whatever the machine's load, and
 * the case moves it to one millisecond short of the deadline, then onto it. Any Sla above that millisecond is a
 * witness of the same law.
 */
const heldSla = Result.getOrThrow(Sla.parse(Duration.seconds(1)))

/** One millisecond, the step the case's clock stops short of the deadline by. */
const shortOfDeadline = Duration.millis(1)

/**
 * The pool of the layer the role's Db opens on, as the layer holds it: what the case reads its permits from
 * (wire/pool.ts PoolState).
 */
const poolOf = <R, P>(role: ServedRole<R, P, "transaction">) =>
	readServedRole<R, "transaction">(role, "transaction").pipe(
		Effect.fromResult,
		Effect.flatMap(servedSessions)
	)

/**
 * Two turns of the scheduler, no timer between them: a socket the call's deadline destroyed early closes at the next
 * tick, and the call ends with it, so a call still standing after them stood.
 */
const turns: Effect.Effect<void> = Effect.andThen(Effect.yieldNow, Effect.yieldNow)

/** Every permit of a pool of one session free, none attempting, leased or waiting. */
const allFree: PoolState = { free: 1, attempting: 0, leased: 0, waiting: 0 }

/** The CallError a call ended with; any other end fails the case. */
const callErrorOf = <A>(exit: Exit.Exit<A, CallError>, point: Point): CallError => {
	assert.ok(Exit.isFailure(exit), `the call held at ${point} fails: ${Formatter.format(exit)}`)
	const failure = Exit.findError(exit)
	assert.ok(Result.isSuccess(failure), `the call held at ${point} fails with a CallError`)
	return failure.success
}

/**
 * One case on a fresh clone: the login's layer built over a tap (test/support/wire-tap.ts) in front of the cluster, a
 * pool of one session, every call of the case on the case's clock (TestClock). The server's bytes to the call's
 * session are held at the case's point; the call is forked under Deadline.provide(heldSla); once the tap holds, the
 * case moves its clock to one millisecond short of the deadline, where the call still stands, then onto it.
 *
 * - `connect`: the tap holds the first session's every byte from the server, so its startup is never answered. The
 *   call ends `unavailable`, `timedOut`, its lease's ask withdrawn and its connection cut.
 * - `read before COMMIT`: a read on a warm session, its flight's bytes held after BEGIN's ReadyForQuery. The call ends
 *   `unavailable`, `timedOut`: a read commits nothing.
 * - `COMMIT sent`: a write on a warm session, its flight's bytes held after the ReadyForQuery of every query but
 *   COMMIT, which the server ran and answered. At its deadline the flight is abandoned and its doubt settled
 *   (wire/settle.ts): the xid its flight read committed, and the barrier proves it replicated, so the call answers as
 *   committed, and the note it put stands at the server.
 *
 * - `read before COMMIT, its cancel stalled`: as `read before COMMIT`, every CancelRequest's connection held by the tap
 *   as a proxy that stalls it would. At its deadline the call stands, its abandon waiting on its request; it ends
 *   `unavailable`, `timedOut` at its start plus its login's transaction_timeout (adapter/deadline.ts
 *   transactionTimeoutOf), when the server has ended the transaction itself, and not before.
 *
 * After each: the pool's every permit free (PoolState), and once the tap lets the server's bytes through again, a read
 * of the pool answers on a session of its own.
 */
export const runHeld = (taken: SubstrateCase<Generated>, point: Point, c: Case<DeadlineFeature>) =>
	Effect.gen(function* () {
		const o = yield* openedIn(Notes, {}, deadlineInstall, taken)
		const substrate = taken.substrate
		const tap = makeTap(substrate.cluster)
		const connection = clusterConnection(
			o.installed.cluster,
			o.installed.database,
			o.installed.as(o.server).password
		)
		const layer = sourcedDbLayer(o.installed, {
			...connection,
			transport: { ...tap.transport, credential: connection.transport.credential },
			pool: poolHolding(o.served.login, 1),
			login: o.served.login
		})
		const context = yield* Layer.build(layer)
		const clock = yield* TestClock.make()
		const role = o.installed.as(o.server).role
		const app = o.served.login.roles.app
		const held = yield* poolOf(app).pipe(Effect.provideContext(context))
		const pool = held.sessions.pool
		/** The login's SLA, which bounds each of its calls from its start (db/context.ts dbCallDeadline). */
		const loginBound = Duration.millis(held.sessions.login.sla.millis)
		/** A read of note `id` on a Db of its own. */
		const read = (id: number) =>
			Db.open(app, {}).pipe(
				Effect.orDie,
				Effect.flatMap((db) => listedRows(db.workload.read.once({ params: { id }, facts: {} })))
			)
		/** A put of note `id` on a Db of its own. */
		const put = (id: number) =>
			Db.open(app, {}).pipe(
				Effect.orDie,
				Effect.flatMap((db) =>
					writeAnswerOf(
						db.workload.put.once({ params: {}, facts: { put: { Note: [{ id, n: id }] } } })
					)
				)
			)
		/** A call on the layer, on the case's clock. */
		const run = <A, E>(call: Effect.Effect<A, E, Layer.Success<typeof layer>>) =>
			call.pipe(Effect.provideContext(context), Effect.provideService(Clock.Clock, clock))
		/**
		 * The call `call` forked, the tap holding at the case's point once `holding` resolves, its deadline `bound` from
		 * its start.
		 */
		const heldCall = <A>(
			call: Effect.Effect<A, CallError, Layer.Success<typeof layer>>,
			holding: Effect.Effect<void>,
			bound: Duration.Duration
		) =>
			Effect.gen(function* () {
				const fiber = yield* Effect.forkChild(run(call), { startImmediately: true })
				yield* holding
				yield* clock.adjust(Duration.subtract(bound, shortOfDeadline))
				yield* turns
				assert.equal(
					fiber.pollUnsafe(),
					undefined,
					`the call held at ${point} stands one millisecond short of its deadline`
				)
				yield* clock.adjust(shortOfDeadline)
				return yield* Fiber.await(fiber)
			})
		switch (point) {
			case "connect": {
				tap.gate.hold(0, { kind: "any" })
				const ended = yield* heldCall(
					read(1).pipe(Deadline.provide(heldSla)),
					tap.until(() => tap.startups()[0] !== undefined),
					Duration.nanos(heldSla)
				)
				const error = callErrorOf(ended, point)
				assert.deepEqual(
					{ kind: error._tag, reason: error._tag === "unavailable" ? error.reason._tag : "" },
					{ kind: "unavailable", reason: "timedOut" },
					`a startup never answered ends the call at its deadline, unavailable: ${Formatter.format(error)}`
				)
				yield* until(pool.state.pipe(Effect.map((state) => state.attempting === 0)))
				tap.gate.release()
				break
			}
			case "read before COMMIT": {
				yield* run(read(1).pipe(Deadline.provide(testSla)))
				const flight = tap.flight(role, {
					kind: "after",
					count: 1,
					of: { kind: "type", type: "Z" }
				})
				const ended = yield* heldCall(
					read(1).pipe(Deadline.provide(heldSla)),
					flight.holding,
					Duration.nanos(heldSla)
				)
				const error = callErrorOf(ended, point)
				assert.deepEqual(
					{ kind: error._tag, reason: error._tag === "unavailable" ? error.reason._tag : "" },
					{ kind: "unavailable", reason: "timedOut" },
					`a read whose answers stopped after BEGIN ends at its deadline, unavailable: ${Formatter.format(error)}`
				)
				flight.release()
				break
			}
			case "read past its login's SLA": {
				yield* run(read(1).pipe(Deadline.provide(testSla)))
				const flight = tap.flight(role, {
					kind: "after",
					count: 1,
					of: { kind: "type", type: "Z" }
				})
				const callerSla = Result.getOrThrow(Sla.parse(Duration.times(loginBound, 2)))
				const ended = yield* heldCall(
					read(1).pipe(Deadline.provide(callerSla)),
					flight.holding,
					loginBound
				)
				const error = callErrorOf(ended, point)
				assert.deepEqual(
					{ kind: error._tag, reason: error._tag === "unavailable" ? error.reason._tag : "" },
					{ kind: "unavailable", reason: "timedOut" },
					`a read whose caller's Sla outlasts its login's SLA ends at its start plus the login's SLA, before the server's own timeouts of the login: ${Formatter.format(error)}`
				)
				flight.release()
				break
			}
			case "read before COMMIT, its cancel stalled": {
				yield* run(read(1).pipe(Deadline.provide(testSla)))
				const flight = tap.flight(role, {
					kind: "after",
					count: 1,
					of: { kind: "type", type: "Z" }
				})
				tap.holdCancels()
				const fiber = yield* Effect.forkChild(run(read(1).pipe(Deadline.provide(heldSla))), {
					startImmediately: true
				})
				yield* flight.holding
				/** The call's deadline: its Sla, narrowed by its login's SLA (db/context.ts dbCallDeadline). */
				const deadline = Duration.min(Duration.nanos(heldSla), loginBound)
				/** The server's own end of the transaction: the login's transaction_timeout from the flight's start. */
				const serverEnd = Duration.nanos(transactionTimeoutOf(held.sessions.login.sla))
				yield* clock.adjust(deadline)
				yield* tap.until(() => tap.cancels() > 0)
				yield* turns
				assert.equal(
					fiber.pollUnsafe(),
					undefined,
					"a call whose deadline's CancelRequest is stalled stands at its deadline, its abandon waiting on the request"
				)
				yield* clock.adjust(
					serverEnd.pipe(Duration.subtract(deadline), Duration.subtract(shortOfDeadline))
				)
				yield* turns
				assert.equal(
					fiber.pollUnsafe(),
					undefined,
					"the call stands one millisecond short of its login's transaction_timeout"
				)
				yield* clock.adjust(shortOfDeadline)
				const ended = yield* Fiber.await(fiber)
				const error = callErrorOf(ended, point)
				assert.deepEqual(
					{ kind: error._tag, reason: error._tag === "unavailable" ? error.reason._tag : "" },
					{ kind: "unavailable", reason: "timedOut" },
					`a read whose deadline's CancelRequest never ends ends at its login's transaction_timeout, unavailable: ${Formatter.format(error)}`
				)
				tap.releaseCancels()
				flight.release()
				break
			}
			case "COMMIT sent": {
				yield* run(read(1).pipe(Deadline.provide(testSla)))
				const measured = tap.flight(role, { kind: "through" })
				yield* run(put(1).pipe(Deadline.provide(testSla)))
				const window = yield* measured.window
				const queries = queriesSent(window)
				measured.release()
				/** The pool's one session's backend, whose last query was the measured write's COMMIT. */
				const [heldBackend] = yield* substrate.admin.queryValues(
					"SELECT pid::text FROM pg_catalog.pg_stat_activity WHERE usename = $1 AND query = 'COMMIT'",
					[role]
				)
				const heldPid = String(heldBackend?.[0])
				const flight = tap.flight(role, {
					kind: "after",
					count: queries - 1,
					of: { kind: "type", type: "Z" }
				})
				const ended = yield* heldCall(
					put(2).pipe(Deadline.provide(heldSla)),
					flight.holding,
					Duration.nanos(heldSla)
				)
				assert.ok(
					Exit.isSuccess(ended),
					`a write whose COMMIT went out and went unanswered is settled at its deadline, its backend's COMMIT committed and proved replicated, so it answers as committed: ${Formatter.format(ended)}`
				)
				const stood = yield* substrate.admin.queryValues(
					`SELECT count(*)::text FROM ${quoteIdent(o.installed.names.relation("Note").schema)}.${quoteIdent(o.installed.names.relation("Note").name)} WHERE ${quoteIdent(o.installed.names.column("Note", "id"))} = 2`,
					[]
				)
				assert.deepEqual(stood, [["1"]], "the note the write put stands: its transaction committed")
				flight.release()
				/**
				 * The deadline's CancelRequest reached a backend whose COMMIT had completed: a cancel unattached to any
				 * statement, which could stop the next statement a reused session sent. The session is never reused
				 * (wire/batch.ts execute retires it, abandon severs it): the next call runs on a backend of its own, and the
				 * held one exits, a fact that comes within a round trip of the sever.
				 */
				const heldGone = substrate.admin
					.queryValues(
						"SELECT count(*)::text FROM pg_catalog.pg_stat_activity WHERE pid = $1::int4",
						[heldPid]
					)
					.pipe(Effect.map((rows) => rows[0]?.[0] === "0"))
				yield* run(read(1).pipe(Deadline.provide(testSla)))
				yield* until(heldGone)
				break
			}
		}
		const permits = yield* pool.state
		assert.deepEqual(permits, allFree, `every permit is free after the call held at ${point}`)
		const after = yield* run(read(1).pipe(Deadline.provide(testSla)))
		assert.ok(after.length <= 1, `a read after the call held at ${point} answers`)
		c.note(`held at ${point}`)
	})
