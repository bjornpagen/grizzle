/**
 * A change member's call fitted before any session is leased (run.ts fitWrite), as its handle's `fit` and `pack` give
 * it and its `run` takes it: minted here alone, so a FittedCall holds a fit its member made, and its run sends the
 * encoding that fit measured, with no second bind.
 */
import { Data } from "effect"
import type { CallFit, FittedWrite } from "#adapter/apply/run.ts"
import type { CallError } from "#compiler/live/index.ts"

/**
 * A call of a change member fitted (run.ts FittedWrite), and how its flight fits its wire's bounds (`fit`). Only this
 * module constructs one (`fittedCall`); its write is read by `fittedWrite` alone.
 */
export class FittedCall {
	readonly fit: CallFit
	readonly #write: FittedWrite<unknown>

	private constructor(write: FittedWrite<unknown>) {
		this.fit = write.fit
		this.#write = write
	}

	/** The FittedCall of a fitted write. */
	static of(write: FittedWrite<unknown>): FittedCall {
		return new FittedCall(write)
	}

	/** The write a FittedCall holds. */
	static write(call: FittedCall): FittedWrite<unknown> {
		return call.#write
	}
}

/** The FittedCall of a fitted write. */
export const fittedCall = (write: FittedWrite<unknown>): FittedCall => FittedCall.of(write)

/** The write a FittedCall holds, which its run sends. */
export const fittedWrite = (call: FittedCall): FittedWrite<unknown> => FittedCall.write(call)

/** Unit `unit` of a loader's units, refused alone by a change member's pack: `error`, the refusal its once would meet. */
export class UnitRefused extends Data.TaggedError("UnitRefused")<{
	readonly unit: number
	readonly error: CallError
}> {}

/**
 * Units `first` and `second` of a loader's units, each admitted alone, refused together by a change member's pack:
 * they state different facts at one key, which `error`, the laws' rejection, names in its witness.
 */
export class UnitsConflict extends Data.TaggedError("UnitsConflict")<{
	readonly first: number
	readonly second: number
	readonly error: CallError
}> {}
