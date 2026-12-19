/**
 * The errors a call can answer, each a tagged Effect error. A read or page answers ReadError; a write or load of
 * constraints Ks answers WriteError<Ks>. Anything else (a broken generated module, a row a decoder cannot read) is a
 * defect, never an error a caller handles.
 */
import { type Json, writeJson } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Data } from "effect"
import type { InputFault, StaleReason } from "#run/program.ts"

/** The input broke a check its types cannot state (NFC, NUL, unknown/missing property, or a byte bound); nothing was sent. */
export class InputRefused extends Data.TaggedError("InputRefused")<{
	readonly fault: InputFault
}> {
	override get message(): string {
		const at = Arr.join(this.fault.path, ".")
		if (this.fault.fault === "a member" && at !== "") {
			return `InputRefused: missing required property ${at}`
		}
		if (this.fault.fault === "unknown property" && at !== "") {
			return `InputRefused: unknown property ${at}`
		}
		if (this.fault.fault === "text with no NUL" && at !== "") {
			return `InputRefused: NUL byte in text at ${at}`
		}
		return at === ""
			? `InputRefused: ${this.fault.fault}`
			: `InputRefused at ${at}: ${this.fault.fault}`
	}
}

/**
 * PostgreSQL's CHECK of the domain `domain` refused a value of the input (check_violation naming one of the domain's
 * constraints): grizzle checks patterns and value domains in the database alone. Nothing was committed.
 */
export class DomainRefused extends Data.TaggedError("DomainRefused")<{
	readonly schema: string
	readonly domain: string
	readonly constraint: string
}> {
	override get message(): string {
		return this.constraint === ""
			? `DomainRefused: value violates refinement ${this.schema}.${this.domain}`
			: `DomainRefused: value violates refinement ${this.schema}.${this.domain} (constraint ${this.constraint})`
	}
}

/**
 * The program's gate refused the caller: its claims do not meet a gate (GZ004, raised before the call's own statements: a read's by
 * its gate statement, a write's first in its function, before its lock).
 * Nothing ran and nothing was committed; the same caller is refused again until its claims change.
 */
export class NotPermitted extends Data.TaggedError("NotPermitted") {
	override get message(): string {
		return "NotPermitted: caller is not permitted to run this program"
	}
}

/**
 * The call would take more of the server's lock table than its transaction's share (its `max_locks_per_transaction`):
 * `taking` entries against `share`. Refused before anything was sent where the input alone passes the share (the
 * program's footprint), or by the function's lock statement before its first lock (GZ005, a split read's rows); nothing
 * was committed and the same input is refused again. A batch is packed into calls that fit (`pack`).
 */
export class OverShare extends Data.TaggedError("OverShare")<{
	readonly taking: number
	readonly share: number
}> {
	override get message(): string {
		return `OverShare: call needs ${this.taking} lock entries, exceeding transaction share ${this.share}`
	}
}

/**
 * A batch cannot be packed: one row of `along` alone, beside the rest of the input, takes `taking` entries of the lock
 * table, more than a transaction's `share`, so no call can carry it.
 */
export class NoRowFits extends Data.TaggedError("NoRowFits")<{
	readonly along: string
	readonly taking: number
	readonly share: number
}> {
	override get message(): string {
		return `NoRowFits: one row of ${this.along} needs ${this.taking} lock entries, exceeding transaction share ${this.share}`
	}
}

/** The installation does not serve this binding; `reason` says why (the fence's diagnosis). Retry after a deploy. */
export class Stale extends Data.TaggedError("Stale")<{ readonly reason: StaleReason }> {
	override get message(): string {
		return `Stale: installation does not serve this binding (${this.reason})`
	}
}

/**
 * The engine broke its own contract: a call's statement failed with `sqlstate` (an undefined table, function or column, a
 * plan that changed shape, ...) while the fence confirms the installation serves this very binding, so no catalog drift
 * explains it. A grizzle bug, never Stale (which tells a caller to redeploy) and never a retry; `message` is the
 * server's.
 */
export class EngineFault extends Data.TaggedError("EngineFault")<{
	readonly sqlstate: string
	readonly message: string
}> {}

/**
 * Where an Unavailable call stopped. `secretUnavailable`: the login's password could not be had (its password command
 * or secret manager failed), so no sign-in was tried; `signInRefused`: the server refused the sign-in (invalid_password,
 * invalid_authorization_specification). Two arms, so a caller tells a broken secret source from a refused login.
 */
export type UnavailablePhase =
	| "connect"
	| "secretUnavailable"
	| "signInRefused"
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
}> {
	override get message(): string {
		return this.detail === ""
			? `Unavailable (${this.phase}, retry: ${this.retry})`
			: `Unavailable (${this.phase}, retry: ${this.retry}): ${this.detail}`
	}
}

/**
 * A write's or load's COMMIT was handed to pg and nothing settled it: the connection was lost, or the deadline and the
 * grace after it passed. Its fate is unknown; never retry it blindly.
 */
export class CommitUnknown extends Data.TaggedError("CommitUnknown")<{
	readonly retry: "never"
	readonly phase: "deadline" | "connection"
}> {
	override get message(): string {
		return `CommitUnknown (${this.phase}, retry: ${this.retry}): commit outcome is unknown`
	}
}

/**
 * Each constraint a program can be refused for, by its id, with the key its violating rows are named by: the key's
 * columns, each typed by its wire (a generated module states it per program).
 */
export type RefusalKeys = { readonly [id: string]: object }

/** One violating row: its key, typed by its constraint's key, and the key's JSON, each column by its wire. */
export interface ViolatingRow<Key> {
	readonly key: Key
	readonly json: Json
}

/**
 * A refusal may name the violating rows. A fresh read can instead find a concurrent change.
 * PostgreSQL native PERIOD and column violations identify the constraint without supplying typed row keys.
 */
export type ViolatingRows<Key> =
	| { readonly tag: "Confirmed"; readonly rows: Arr.NonEmptyReadonlyArray<ViolatingRow<Key>> }
	| { readonly tag: "ConcurrentChange" }
	| { readonly tag: "NotReported" }

/** A constraint a write can be refused for: its id, and the key its violating rows are named by. */
export interface Refusable {
	readonly constraint: string
	readonly key: unknown
}

/** A write or load was refused for the constraint C names, its violating rows keyed by C's key; nothing was committed. */
export class Refused<C extends Refusable = Refusable> extends Data.TaggedError("Refused")<{
	readonly constraint: C["constraint"]
	readonly violating: ViolatingRows<C["key"]>
}> {
	override get message(): string {
		switch (this.violating.tag) {
			case "Confirmed": {
				const [first, ...rest] = this.violating.rows
				const suffix = rest.length > 0 ? ` (+${rest.length} more)` : ""
				return `Refused (${this.constraint}): violating ${writeJson(first.json)}${suffix}`
			}
			case "ConcurrentChange":
				return `Refused (${this.constraint}): concurrent change`
			case "NotReported":
				return `Refused (${this.constraint})`
		}
	}
}

/** Each constraint's refusal of Ks, by its id: indexed by one id K, the refusal for K alone. */
export type RefusedMap<Ks extends RefusalKeys> = {
	[K in keyof Ks & string]: Refused<{ readonly constraint: K; readonly key: Ks[K] }>
}

/** A refusal for one of the constraints Ks a program can break, each with its own key type. */
export type RefusedFor<Ks extends RefusalKeys> = RefusedMap<Ks>[keyof Ks & string]

/**
 * The refusal for constraint `constraint` of the violating keys a read found, each with its JSON: Confirmed, or, where
 * the read found none, ConcurrentChange.
 */
export const refused = <K extends string, Key>(
	constraint: K,
	keys: ReadonlyArray<Key>,
	keyJson: (key: Key) => Json
): Refused<{ readonly constraint: K; readonly key: Key }> =>
	new Refused({
		constraint,
		violating: Arr.isReadonlyArrayNonEmpty(keys)
			? { tag: "Confirmed", rows: Arr.map(keys, (key) => ({ key, json: keyJson(key) })) }
			: { tag: "ConcurrentChange" }
	})

/** Every error a read or page can answer. */
export type ReadError =
	| InputRefused
	| DomainRefused
	| NotPermitted
	| Stale
	| EngineFault
	| Unavailable

/** Every error a write or load of constraints Ks can answer. */
export type WriteError<Ks extends RefusalKeys> =
	| ReadError
	| CommitUnknown
	| OverShare
	| RefusedFor<Ks>
