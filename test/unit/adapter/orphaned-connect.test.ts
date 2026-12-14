/**
 * A lease that leaves while its pool's connection attempt is still connecting takes the attempt's connection with it:
 * the attempt's socket is destroyed, pg's Pool answers the attempt with that failure at once, and its permit comes back
 * (packages/grizzle/src/adapter/wire/pool.ts cutAttempt), however long the server would take to answer. Against a
 * server that accepted and never answers (a stuck proxy, a failover), the attempt held its permit for good before:
 * each lease that left so took one of the pool's sessions with it, and after `max` of them every lease waited forever.
 *
 * Each case: a pool of `max` sessions over the in-memory PostgreSQL (test/unit/adapter/pool.fixtures.ts FakeServer)
 * holding every startup's answer, `max` leases each asking for a session, each interrupted once its startup is held, as
 * a caller's own timeout interrupts it. Then the server answers again, and one more lease connects.
 *
 * Oracle: the specification: the pool's permits all free once the leases have left (PoolState), no connection of theirs
 * still open at the server, and the lease after them connecting. The box is exhausted: pools of one to three sessions.
 * Features: the pool's size. Beside it, a session pg's Pool hands a lease that has left is closed, never kept idle
 * (aSessionHandedToALeaseThatLeftIsClosedNeverKeptIdle).
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Exit, Fiber, Formatter } from "effect"
import pgDriver from "pg"
import { controlTexts } from "#adapter/wire/batch.ts"
import { makePool } from "#adapter/wire/pool.ts"
import { servedSession } from "#compiler/program/session.ts"
import { leaseOf, testLoginSla } from "#test/support/deadline.ts"
import { scriptedSeal } from "#test/support/flight/scripted.ts"
import { noPassword, parsedConnection } from "#test/support/pg.ts"
import { until } from "#test/support/pg/adapter/support.ts"
import { FakeServer } from "#test/unit/adapter/pool.fixtures.ts"

/** The pool sizes a case takes. */
const sizes = [1, 2, 3] as const
type Size = (typeof sizes)[number]

type OrphanedFeature = `a pool of ${Size}`

/** A lease that leaves while its attempt connects gives its permit back, its connection cut, and the next lease connects. */
export const aLeaseThatLeavesWhileItsAttemptConnectsCutsTheConnectionAndItsPermitComesBack =
	property.exhaust(
		finite((source) => source.draw(element(sizes))),
		{
			needs: {},
			situations: ["a pool of 1", "a pool of 2", "a pool of 3"] satisfies ReadonlyArray<
				Reached<OrphanedFeature>
			>,
			check: (_, c: Case<OrphanedFeature>) => (max) =>
				Effect.gen(function* () {
					const server = new FakeServer()
					server.holding = true
					const pool = yield* makePool({
						connection: parsedConnection(
							{
								driver: pgDriver,
								transport: {
									...server.transport,
									credential: { kind: "password", password: noPassword }
								},
								database: "fake",
								roleSpace: { kind: "stems" }
							},
							"fake"
						),
						startup: servedSession.startup,
						controls: controlTexts(servedSession),
						bounds: { kind: "kept", max },
						seal: scriptedSeal,
						sla: testLoginSla
					})
					const leases = yield* Effect.forEach(Array.from({ length: max }), () =>
						Effect.forkChild(leaseOf(pool).pipe(Effect.scoped), { startImmediately: true })
					)
					yield* until(Effect.sync(() => server.opened === max))
					yield* server.startupHeld()
					yield* Effect.forEach(leases, Fiber.interrupt)
					yield* until(pool.state.pipe(Effect.map((state) => state.attempting === 0)))
					const settled = yield* pool.state
					assert.deepEqual(
						settled,
						{ free: max, attempting: 0, leased: 0, waiting: 0 },
						"every permit of the leases that left is free"
					)
					yield* until(Effect.sync(() => server.open.size === 0))
					server.releaseHeld()
					const next = yield* leaseOf(pool).pipe(Effect.scoped, Effect.exit)
					assert.ok(
						Exit.isSuccess(next),
						`the lease after them connects: ${Formatter.format(next)}`
					)
					c.note(`a pool of ${max}`)
				}).pipe(Effect.scoped),
			oracle: {
				kind: "specification",
				name: "every permit free once the leases left, none of their connections open, and the next lease connecting"
			},
			box: "pools of one to three sessions, as many leases each interrupted while the server holds its startup",
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/wire/pool.ts",
					original:
						"\t\t\t\t\tstate.attempt.waiter = nobody\n\t\t\t\t\tcutAttempt(state.attempt)\n",
					replacement: "\t\t\t\t\tstate.attempt.waiter = nobody\n",
					why: "A lease that leaves leaves its attempt connecting to a server that never answers: its permit is never back, and the wait for the free permits never ends."
				}
			]
		}
	)

/** The pool kinds the untaken-client case takes. */
const kinds = ["kept", "closing"] as const
type Kind = (typeof kinds)[number]

type UntakenFeature = `a ${Kind} pool's untaken session closed`

/**
 * A session pg's Pool hands a lease that has left is closed, never kept idle: no lease took it, and on a closing pool
 * an idle session no lease probed has no idle timeout yet, so it would hold one of the login's sessions for good.
 *
 * Each case: a pool of one session of either kind over the in-memory server, its session leased and released, idle;
 * then a lease interrupted at once, while pg's Pool hands it that idle session on its next turn. Oracle: the
 * specification: the permit free, and the session closed at the server.
 */
export const aSessionHandedToALeaseThatLeftIsClosedNeverKeptIdle = property.exhaust(
	finite((source) => source.draw(element(kinds))),
	{
		needs: {},
		situations: [
			"a kept pool's untaken session closed",
			"a closing pool's untaken session closed"
		] satisfies ReadonlyArray<Reached<UntakenFeature>>,
		check: (_, c: Case<UntakenFeature>) => (kind) =>
			Effect.gen(function* () {
				const server = new FakeServer()
				const pool = yield* makePool({
					connection: parsedConnection(
						{
							driver: pgDriver,
							transport: {
								...server.transport,
								credential: { kind: "password", password: noPassword }
							},
							database: "fake",
							roleSpace: { kind: "stems" }
						},
						"fake"
					),
					startup: servedSession.startup,
					controls: controlTexts(servedSession),
					bounds:
						kind === "kept"
							? { kind, max: 1 }
							: { kind, attach: () => undefined, idleSessionTimeout: 1 },
					seal: scriptedSeal,
					sla: testLoginSla
				})
				yield* leaseOf(pool).pipe(Effect.scoped)
				assert.equal(server.open.size, 1, "the released session is idle, open")
				const lease = yield* Effect.forkChild(leaseOf(pool).pipe(Effect.scoped), {
					startImmediately: true
				})
				yield* Fiber.interrupt(lease)
				yield* until(pool.state.pipe(Effect.map((state) => state.attempting === 0)))
				const settled = yield* pool.state
				assert.deepEqual(
					settled,
					{ free: 1, attempting: 0, leased: 0, waiting: 0 },
					"the permit of the lease that left is free"
				)
				yield* until(Effect.sync(() => server.open.size === 0))
				c.note(`a ${kind} pool's untaken session closed`)
			}).pipe(Effect.scoped),
		oracle: {
			kind: "specification",
			name: "the permit free and the untaken session closed at the server"
		},
		box: "a pool of one session of either kind, its idle session handed to a lease interrupted at once",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/wire/pool.ts",
				original: "\t\t\tclient?.release(true)\n",
				replacement: "\t\t\tclient?.release(false)\n",
				why: "A session handed to a lease that left goes back idle: on a closing pool no lease read its reap window, so it is never closed and holds a session of the login's limit for good."
			}
		]
	}
)
