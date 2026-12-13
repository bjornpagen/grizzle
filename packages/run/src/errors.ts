/**
 * The errors a call can answer. Each is a tagged Effect error; a program's narrowed union is CallErrorOf<P>: a read
 * can be InputRefused, Stale or Unavailable; a write or load adds Refused (for its own constraints only) and
 * CommitUnknown. Anything else (a broken generated module, a row the decoder cannot read) is a defect, never an error
 * a caller handles.
 */
import { Data } from "effect"
import type { InputFault, Load, RefusalOf, StaleReason, Write } from "./program.ts"

/** The input broke a check its types cannot state (NFC, a byte bound, a domain's pattern); nothing was sent. */
export class InputRefused extends Data.TaggedError("InputRefused")<{ readonly fault: InputFault }> {}

/** The installation does not serve this binding; `reason` says why (the fence's answer). Retry after a deploy. */
export class Stale extends Data.TaggedError("Stale")<{ readonly reason: StaleReason }> {}

/**
 * The call committed nothing: no connection, a connection lost before a write was sent, a deadline that passed (the
 * server's statement or transaction timeout, 57014, or the client's before sending), or a server error that is not
 * the program's. A retry is safe.
 */
export class Unavailable extends Data.TaggedError("Unavailable")<{
	readonly retry: "safe"
	readonly stage: UnavailableStage
	readonly detail: string
}> {}

/** Where an Unavailable call stopped. */
export type UnavailableStage = "connect" | "handshake" | "deadline" | "connection" | "server" | "cache"

/**
 * A write was sent (its statement commits as it ends) or a load's COMMIT was, and no answer came: the connection was
 * lost, or the deadline passed and no cancellation settled it. Its fate is unknown; never retry it blindly.
 */
export class CommitUnknown extends Data.TaggedError("CommitUnknown")<{
	readonly retry: "never"
	readonly stage: "deadline" | "connection"
}> {}

/**
 * What a refusal's witness found: the violating rows' keys, or, for a native constraint read after the rollback, none
 * left because a concurrent change removed them.
 */
export type WitnessOutcome =
	| { readonly tag: "Confirmed"; readonly keys: ReadonlyArray<string> }
	| { readonly tag: "ConcurrentChange" }

/** A write or load was refused for one of its constraints; nothing was committed. */
export class Refused<K extends string> extends Data.TaggedError("Refused")<{
	readonly constraint: K
	readonly witness: WitnessOutcome
}> {}

/** Every error a read can answer. */
export type ReadError = InputRefused | Stale | Unavailable

/** Every error a write or load of constraints K can answer. */
export type WriteError<K extends string> = ReadError | CommitUnknown | Refused<K>

/** The narrowed errors of a program. */
// oxlint-disable-next-line no-explicit-any -- matches every write and load whatever their type parameters
export type CallErrorOf<P> = P extends Write<any, any, any, string> | Load<any, any, any, string> ? WriteError<RefusalOf<P>> : ReadError
