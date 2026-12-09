import { Effect, Result } from "effect"
import type { ApplyError, TransientFailure } from "#adapter/errors/execution.ts"
import type { TransientTag } from "#compiler/core/errors.ts"
import type { CallError, CallErrorOf, WriteOutcome } from "#compiler/live/index.ts"
import type { WriteAnswer } from "#test/support/calls.ts"

/**
 * What a retried operation reports: the reason of each refused call in order, then the value of the call that
 * answered.
 */
export interface Retried<A> {
	readonly refused: ReadonlyArray<TransientTag>
	readonly answered: A
}

/** A call's failures but its transient refusal, which the caller runs the call again after. */
export type Answered = Exclude<CallError, CallErrorOf<"transient">>

/**
 * A grizzle write as an application calls it: again after each transient refusal, until a call answers.
 *
 * grizzle makes one attempt per call, and refuses it as transient only where its reason proves a concurrent
 * transaction's work (core/errors.ts TransientReason): a deadlock (40P01) needs another backend in its cycle, a put
 * target conflict another transaction's write of the put's target, and an unseen occupant another transaction's commit
 * after the statement's snapshot, exact by exhaustion (adapter/outcomes unseenOccupantRefusal). No count of them is
 * grizzle's or PostgreSQL's, nor stands in for those proofs, so a write a model judges is retried until it answers,
 * which it does once the race's other transactions have ended, a write that never answers being its case's hang
 * (caseHang): a refusal no other transaction caused. Any other failure is the failure, so none is a refusal. Each
 * refusal is read by its reason (CallError transient `reason`).
 */
export const untilAnswered = <A, R>(
	call: Effect.Effect<A, CallError, R>
): Effect.Effect<Retried<A>, Answered, R> =>
	Effect.gen(function* () {
		const refused: Array<TransientTag> = []
		for (;;) {
			const result = yield* Effect.result(call)
			if (Result.isSuccess(result)) {
				return { refused, answered: result.success }
			}
			const error = result.failure
			if (error._tag !== "transient") {
				return yield* Effect.fail(error)
			}
			refused.push(error.reason)
		}
	})

/** A call run until it ends other than in a TransientFailure: how many times it ran, and how its last run ended. */
interface Tried<A> {
	readonly tries: number
	readonly ran: Result.Result<A, Answered>
}

/** A grizzle write's tried call: its answer (calls.ts writeAnswerOf) once it is no TransientFailure, and its runs. */
export type TriedWrite = Tried<WriteAnswer<WriteOutcome<unknown>>>

/**
 * `call` run as untilAnswered runs it, again after each transient refusal, each run counted, its last run's failure
 * kept as its value beside the count, so a suite reads how many runs an answer took.
 */
export const triedUntilAnswered = <A, R>(
	call: Effect.Effect<A, CallError, R>
): Effect.Effect<Tried<A>, never, R> =>
	Effect.gen(function* () {
		for (let tries = 1; ; tries++) {
			const ran = yield* Effect.result(call)
			if (Result.isSuccess(ran)) {
				return { tries, ran: Result.succeed(ran.success) }
			}
			const error = ran.failure
			if (error._tag !== "transient") {
				return { tries, ran: Result.fail(error) }
			}
		}
	})

/**
 * A write of the write runtime's own suites, which read its internal outcome and errors (test/support/served-db.ts
 * applicationOf), called as untilAnswered calls one: again after each TransientFailure, each refused attempt's reason
 * kept.
 */
export const untilApplied = <A, R>(
	call: Effect.Effect<A, ApplyError, R>
): Effect.Effect<Retried<A>, Exclude<ApplyError, TransientFailure>, R> =>
	Effect.gen(function* () {
		const refused: Array<TransientTag> = []
		for (;;) {
			const result = yield* Effect.result(call)
			if (Result.isSuccess(result)) {
				return { refused, answered: result.success }
			}
			const error = result.failure
			if (error._tag !== "TransientFailure") {
				return yield* Effect.fail(error)
			}
			refused.push(error.reason._tag)
		}
	})
