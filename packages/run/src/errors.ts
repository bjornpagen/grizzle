/**
 * The errors a call can answer, each a tagged Effect error. A read or page answers ReadError; a write or load of
 * constraints Ks answers WriteError<Ks>. Anything else (a broken generated module, a row a decoder cannot read) is a
 * defect, never an error a caller handles.
 */
import type { Json } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Data } from "effect"
import type { InputFault, StaleReason } from "#run/program.ts"

/** The input broke a check its types cannot state (NFC or a byte bound); nothing was sent. */
export class InputRefused extends Data.TaggedError("InputRefused")<{
	readonly fault: InputFault
}> {}

/**
 * PostgreSQL's CHECK of the domain `domain` refused a value of the input (check_violation naming one of the domain's
 * constraints): grizzle checks patterns and value domains in the database alone. Nothing was committed.
 */
export class DomainRefused extends Data.TaggedError("DomainRefused")<{
	readonly schema: string
	readonly domain: string
}> {}

/** The installation does not serve this binding; `reason` says why (the fence's diagnosis). Retry after a deploy. */
export class Stale extends Data.TaggedError("Stale")<{ readonly reason: StaleReason }> {}

/** Where an Unavailable call stopped. */
export type UnavailablePhase =
	| "connect"
	| "credentials"
	| "handshake"
	| "cache"
	| "deadline"
	| "connection"
	| "server"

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
 * Each constraint a program can be refused for, by its id, with the key its violating rows are named by: the key's
 * columns, each typed by its wire (a generated module states it per program).
 */
export type RefusalKeys = { readonly [id: string]: object }

/**
 * What a refusal's violating found: the violating rows' keys, each typed by its constraint's key, or none left because a
 * concurrent change supplied what was missing.
 */
export type ViolatingRows<Key> =
	| { readonly tag: "Confirmed"; readonly keys: ReadonlyArray<Key> }
	| { readonly tag: "ConcurrentChange" }

/** A write or load was refused for one of its constraints; nothing was committed. */
export class Refused extends Data.TaggedError("Refused")<{
	readonly constraint: string
	readonly violating: ViolatingRows<object>
	/** Each violating key's JSON, each column by its wire, in the keys' order (none for a concurrent change). */
	readonly keysJson: ReadonlyArray<Json>
}> {}

/**
 * A refusal for constraint K, its violating keys typed by its key. Refused's own `constraint` and `violating` are
 * omitted, not intersected: an intersection keeps Refused's `object` keys, so a caller reading a typed key's column
 * would not typecheck.
 */
export type RefusedOf<K extends string, Key extends object> = Omit<
	Refused,
	"constraint" | "violating"
> & {
	readonly constraint: K
	readonly violating: ViolatingRows<Key>
}

/** Each constraint's refusal of Ks, by its id: indexed by one id K, the refusal for K alone. */
export type RefusedMap<Ks extends RefusalKeys> = { [K in keyof Ks & string]: RefusedOf<K, Ks[K]> }

/** A refusal for one of the constraints Ks a program can break, each with its own key type. */
export type RefusedFor<Ks extends RefusalKeys> = RefusedMap<Ks>[keyof Ks & string]

/** The refusal for constraint `constraint`, typed by it and by its key. */
export const refused = <K extends string, Key extends object>(
	constraint: K,
	violating: ViolatingRows<Key>,
	keyJson: (key: Key) => Json
): RefusedOf<K, Key> =>
	Object.assign(
		new Refused({
			constraint,
			violating,
			keysJson: violating.tag === "Confirmed" ? Arr.map(violating.keys, keyJson) : []
		}),
		{ constraint, violating }
	)

/** Every error a read or page can answer. */
export type ReadError = InputRefused | DomainRefused | Stale | Unavailable

/** Every error a write or load of constraints Ks can answer. */
export type WriteError<Ks extends RefusalKeys> = ReadError | CommitUnknown | RefusedFor<Ks>
