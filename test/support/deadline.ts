import { Duration, Effect, Result, type Scope } from "effect"
import { after, Deadline, type Deadline as Instant, Sla } from "#adapter/deadline.ts"
import {
	type BatchOutcome,
	type FlightFailure,
	type Frame,
	type FramedStatements,
	runFramed
} from "#adapter/wire/batch.ts"
import type { LeaseRefusal, SessionPool } from "#adapter/wire/pool.ts"
import type { SealedSession } from "#adapter/wire/session.ts"
import { testSlaMs } from "#test/support/limits.ts"

/** The Sla of every call a test makes (limits.ts testSlaMs). */
export const testSla: Sla = Result.getOrThrow(Sla.parse(Duration.millis(testSlaMs)))

/** A test's call bound by the test Sla (Deadline.provide), each run its own deadline. */
export const bounded = Deadline.provide(testSla)

/** A test's write watch or answered read's stream bound by the test Sla (Deadline.provideStream). */
export const boundedStream = Deadline.provideStream(testSla)

/** A test's live read watch, each read bound by the test Sla (Deadline.perRead). */
export const perTestRead = Deadline.perRead(testSla)

/** A deadline the test Sla from now, for a test that leases a session or sends a flight itself. */
export const testDeadline: Effect.Effect<Instant> = after(testSla)

/** A session of `pool` for the scope, leased by a deadline the test Sla from now (SessionPool.lease). */
export const leaseOf = (
	pool: SessionPool
): Effect.Effect<SealedSession, LeaseRefusal, Scope.Scope> =>
	Effect.flatMap(testDeadline, pool.lease)

/** `statements` framed in `frame` on `session` (wire/batch.ts runFramed), by a deadline the test Sla from now. */
export const framedNow = <F extends Frame>(
	session: SealedSession,
	frame: F,
	statements: FramedStatements<F>
): Effect.Effect<ReadonlyArray<BatchOutcome>, FlightFailure> =>
	Effect.flatMap(testDeadline, (deadline) => runFramed(session, deadline, frame, statements))
