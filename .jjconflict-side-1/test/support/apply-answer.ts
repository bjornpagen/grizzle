import { Effect } from "effect"
import type { ApplyError, InvariantRejected, OutsideWorld } from "#adapter/errors/execution.ts"

/** The write runtime's refusal of a write: by the laws (InvariantRejected), or by a fact outside the world relation. */
export type ApplyRefusal = InvariantRejected | OutsideWorld

/**
 * The write runtime's answer as its own suites read it: its outcome, or its refusal (ApplyRefusal) moved into the
 * value, as calls.ts writeAnswerOf moves a call's; every other ApplyError still its failure.
 */
export type ApplyAnswer<O> = O | ApplyRefusal

/** Whether a write runtime's failure is its refusal (ApplyRefusal). */
export const isApplyRefusal = (error: ApplyError): error is ApplyRefusal =>
	error._tag === "InvariantRejected" || error._tag === "OutsideWorld"

/** A write of the write runtime's own suites with its refusal moved into its value (ApplyAnswer). */
export const applyAnswerOf = <O, R>(
	apply: Effect.Effect<O, ApplyError, R>
): Effect.Effect<ApplyAnswer<O>, Exclude<ApplyError, ApplyRefusal>, R> =>
	Effect.catchIf(apply, isApplyRefusal, (refusal) => Effect.succeed<ApplyAnswer<O>>(refusal))
