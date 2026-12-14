/**
 * The errors a call can answer, each a tagged Effect error. A read or page answers ReadError; a write or load of
 * constraints K answers WriteError<K>. Anything else (a broken generated module, a row a decoder cannot read) is a
 * defect, never an error a caller handles.
 */
import { Data } from "effect"
import type { InputFault, StaleReason } from "#run/program.ts"

/** The input broke a check its types cannot state (NFC, a byte bound, a domain's pattern); nothing was sent. */
export class InputRefused extends Data.TaggedError("InputRefused")<{
	readonly fault: InputFault
}> {}

/**
 * PostgreSQL's CHECK of the domain `domain` refused a value of the input (check_violation naming one of the domain's
 * constraints): grizzle checks patterns and value domains in the database alone. Nothing was committed.
 */
export class DomainRefused extends Data.TaggedError("DomainRefused")<{ readonly domain: string }> {}

/**
 * Why a principal may not make a call: `Claim`, the role's decoder found a claim the role reads absent or ill-typed at
 * `path` (its source member first, `token` or `attested`), before any I/O; `Privilege`, PostgreSQL refused the role
 * (42501) at the prologue's `SET ROLE` (`role`: the login is not granted it) or at the program's statement
 * (`statement`: the role lacks a grant the binding states).
 */
export type AccessCause =
	| { readonly tag: "Claim"; readonly path: ReadonlyArray<string>; readonly fault: string }
	| { readonly tag: "Privilege"; readonly at: "role" | "statement"; readonly detail: string }

/**
 * The principal `role` may not make this call, for `cause`; nothing ran past the refusal and nothing was committed. Never
 * retried: the same principal is refused again.
 */
export class AccessRefused extends Data.TaggedError("AccessRefused")<{
	readonly retry: "never"
	readonly role: string
	readonly cause: AccessCause
}> {}

/** The installation does not serve this binding; `reason` says why (the fence's diagnosis). Retry after a deploy. */
export class Stale extends Data.TaggedError("Stale")<{ readonly reason: StaleReason }> {}

/** Where an Unavailable call stopped; `live`, a watch's end: its live leader ended (its stream, slot or gate failed, or its layer closed). */
export type UnavailablePhase =
	| "connect"
	| "credentials"
	| "handshake"
	| "cache"
	| "deadline"
	| "connection"
	| "server"
	| "live"

/**
 * The call committed nothing: no connection, a read's lost connection, a deadline the server enforced (57014, 25P04)
 * or the client saw pass, or a server error that is not the program's. A retry is safe.
 */
export class Unavailable extends Data.TaggedError("Unavailable")<{
	readonly retry: "safe"
	readonly phase: UnavailablePhase
	readonly detail: string
}> {}

/**
 * A write's or load's COMMIT was handed to pg and nothing settled it: the connection was lost, or the deadline and the
 * grace after it passed. Its fate is unknown; never retry it blindly.
 */
export class CommitUnknown extends Data.TaggedError("CommitUnknown")<{
	readonly retry: "never"
	readonly phase: "deadline" | "connection"
}> {}

/**
 * What a refusal's violating found: the violating rows' keys, or, for a native constraint read after the rollback, none
 * left because a concurrent change removed them.
 */
export type ViolatingRows =
	| { readonly tag: "Confirmed"; readonly keys: ReadonlyArray<string> }
	| { readonly tag: "ConcurrentChange" }

/** A write or load was refused for one of its constraints; nothing was committed. */
export class Refused extends Data.TaggedError("Refused")<{
	readonly constraint: string
	readonly violating: ViolatingRows
}> {}

/** A refusal for one of the constraints K a program can break. */
export type RefusedFor<K extends string> = Refused & { readonly constraint: K }

/** The refusal for constraint `constraint`, typed by it. */
export const refused = <K extends string>(constraint: K, violating: ViolatingRows): RefusedFor<K> =>
	Object.assign(new Refused({ constraint, violating }), { constraint })

/** Every error a read or page can answer. */
export type ReadError = AccessRefused | InputRefused | DomainRefused | Stale | Unavailable

/** Every error a write or load of constraints K can answer. */
export type WriteError<K extends string> = ReadError | CommitUnknown | RefusedFor<K>
