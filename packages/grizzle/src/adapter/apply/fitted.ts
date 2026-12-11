/**
 * A change member's call fitted before any session is leased (run.ts fitWrite), as its handle's `fit` and `pack` give
 * it and its `run` takes it: minted here alone, so a FittedCall holds a fit its member made, and its run sends the
 * encoding that fit measured, with no second bind.
 */
import { Data } from "effect"
import type { CallFit, FittedWrite } from "#adapter/apply/run.ts"
import type { CallError } from "#compiler/live/index.ts"
import { defect } from "#compiler/plan/runtime.ts"

/**
 * The key this module alone holds, which minting a FittedCall and reading its write each take, so no other module,
 * holding no key, forges one or reads what it holds.
 */
const key: unique symbol = Symbol("FittedCall")

/**
 * A call of a change member fitted (run.ts FittedWrite), and how its flight fits its wire's bounds (`fit`). Only this
 * module constructs one (`fittedCall`) and reads its write (`fittedWrite`), each by the module's key.
 */
export class FittedCall {
	readonly fit: CallFit
	readonly #write: FittedWrite<unknown>

	private constructor(held: typeof key, write: FittedWrite<unknown>) {
		if (held !== key) {
			defect("a FittedCall is minted by apply/fitted.ts alone")
		}
		this.fit = write.fit
		this.#write = write
	}

	/** The FittedCall of `write`, minted by the module's key. */
	static mint(held: typeof key, write: FittedWrite<unknown>): FittedCall {
		return new FittedCall(held, write)
	}

	/** The write `call` holds, read by the module's key. */
	static read(held: typeof key, call: FittedCall): FittedWrite<unknown> {
		return held === key
			? call.#write
			: defect("a FittedCall's write is read by apply/fitted.ts alone")
	}
}

/** The FittedCall of a fitted write. */
export const fittedCall = (write: FittedWrite<unknown>): FittedCall => FittedCall.mint(key, write)

/** The write a FittedCall holds, which its run sends. */
export const fittedWrite = (call: FittedCall): FittedWrite<unknown> => FittedCall.read(key, call)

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
