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
/**
 * A read's statement refused for privilege (42501, insufficient_privilege): its role holds no grant on what it reads,
 * an export view whose grant is missing or whose release was revoked among them. Never retried: nothing changes until
 * a grant does.
 */
export class Unreadable extends Data.TaggedError("Unreadable")<{
	readonly retry: "never"
	readonly detail: string
}> {}

/**
 * Why the installation refused this binding's lease (`lease_binding`'s GZ801, its HINT the kind): the contract is not
 * recorded, or a relation the binding imports is pinned to an exporter generation or definition the installation does
 * not serve as pinned (not live, a different definition, another owner, not released), or the login's plans have no
 * `grizzle verify` record at the server's current plan-advice mode (unverified, ranked below the five).
 */
export type BindingRefusal =
	| { readonly kind: "unrecorded"; readonly contract: string }
	| { readonly kind: "unverified"; readonly fingerprint: string }
	| {
			readonly kind: "not-live" | "definition-differs" | "wrong-owner" | "not-released"
			readonly owner: string
			readonly relation: string
	  }

/**
 * The installation refused this binding at its lease, before its first call or at a renewal: no call of the session
 * runs until the deployment ships a binding the installation serves. Never retried.
 */
export class BindingRefused extends Data.TaggedError("BindingRefused")<{
	readonly retry: "never"
	readonly refusal: BindingRefusal
}> {}

/**
 * What a read, page or watch answers. Unreadable only for a 42501 answering the read's own statement; a 42501 from the
 * prologue (the login lost its role) is Unavailable, never Unreadable, so no read is mistaken for one of no grant.
 */
export type ReadError =
	| InputRefused
	| DomainRefused
	| Stale
	| Unavailable
	| Unreadable
	| BindingRefused

/** Every error a write or load of constraints K can answer. */
export type WriteError<K extends string> =
	| InputRefused
	| DomainRefused
	| Stale
	| Unavailable
	| CommitUnknown
	| RefusedFor<K>
	| BindingRefused
