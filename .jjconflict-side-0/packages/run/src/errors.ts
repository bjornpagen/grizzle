/**
 * The errors a call can answer, each a tagged Effect error. A read or page answers ReadError; a write or load of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * constraints K answers WriteError<K>. Anything else (a broken generated module, a row a decoder cannot read) is a
 * defect, never an error a caller handles.
 */
import { Data } from "effect"
import type { InputFault, StaleReason } from "#run/program.ts"

/** The input broke a check its types cannot state (NFC, a byte bound, a domain's pattern); nothing was sent. */
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * constraints Ks answers WriteError<Ks>. Anything else (a broken generated module, a row a decoder cannot read) is a
 * defect, never an error a caller handles.
 */
import type { Json } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Data } from "effect"
import type { InputFault, StaleReason } from "#run/program.ts"

/** A declaration's qualified name: its schema and its name, as the author declared them. */
export interface QualName {
	readonly schema: string
	readonly name: string
}

/** Where a law is declared in its author's source: its file (project-relative) and its 1-based line and column. */
export interface Span {
	readonly file: string
	readonly line: number
	readonly column: number
}

/** The rule a declared constraint states (the schema's constraint rules, one word each). */
export type ConstraintRule =
	| "Key"
	| "Inclusion"
	| "Tuple"
	| "Denial"
	| "FirstWriterWinsKey"
	| "DenseSequence"
	| "Sequence"
	| "Hierarchy"
	| "Fold"

/** Which check of a domain refused: its byte bound, its NFC, its pattern, or a check its author declared. */
export type DomainCheck = "Bytes" | "Nfc" | "Pattern" | "Declared"

/**
 * A law of the schema, as its author declared it: what the database judged. A generated module states every law its
 * installation can raise (`Laws`), each at its declaration's span; a refusal answers the law, never a physical name.
 */
export type Law =
	| { readonly tag: "Key"; readonly relation: QualName; readonly span: Span }
	| {
			readonly tag: "Constraint"
			readonly constraint: QualName
			readonly rule: ConstraintRule
			readonly span: Span
	  }
	| { readonly tag: "Guard"; readonly write: QualName; readonly span: Span }
	| {
			readonly tag: "Computed"
			readonly relation: QualName
			readonly attribute: string
			readonly span: Span
	  }
	| {
			readonly tag: "Domain"
			readonly domain: QualName
			readonly check: DomainCheck
			readonly span: Span
	  }

/**
 * Every physical constraint an installation can raise, to its law: a table's by `${schema}.${table}.${constraint}`
 * and a domain's by `${schema}.${domain}.${constraint}`, pg's own error fields. Total: the compiler prints it from the
 * description the DDL is printed from, so no physical constraint stands without its law.
 */
export interface Laws {
	readonly tables: { readonly [physical: string]: Law }
	readonly domains: { readonly [physical: string]: Law & { readonly tag: "Domain" } }
}

/**
 * How a refusal broke its law: a key held twice by the write (`Conflict`), a key the write named that no row holds
 * (`Unheld`), a key the write named twice (`Twice`), or any other law's violation (`Violated`).
 */
export type Breach = "Conflict" | "Unheld" | "Twice" | "Violated"

/** The input broke a check its types cannot state (NFC or a byte bound); nothing was sent. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export class InputRefused extends Data.TaggedError("InputRefused")<{
	readonly fault: InputFault
}> {}

/**
 * PostgreSQL's CHECK of the domain `domain` refused a value of the input (check_violation naming one of the domain's
 * constraints): grizzle checks patterns and value domains in the database alone. Nothing was committed.
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export class DomainRefused extends Data.TaggedError("DomainRefused")<{ readonly domain: string }> {}
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export class DomainRefused extends Data.TaggedError("DomainRefused")<{
	readonly schema: string
	readonly domain: string
}> {}

/**
 * The program's gate refused the caller: its claims do not meet a gate (GZ004, raised before the call's own statements: a read's by
 * its gate statement, a write's first in its function, before its lock).
 * Nothing ran and nothing was committed; the same caller is refused again until its claims change.
 */
export class NotPermitted extends Data.TaggedError("NotPermitted")<Record<never, never>> {}

/**
 * The call would take more of the server's lock table than its transaction's share (its `max_locks_per_transaction`):
 * `taking` entries against `share`. Refused before anything was sent where the input alone passes the share (the
 * program's footprint), or by the function's lock statement before its first lock (GZ005, a split read's rows); nothing
 * was committed and the same input is refused again. A batch is packed into calls that fit (`pack`).
 */
export class OverShare extends Data.TaggedError("OverShare")<{
	readonly taking: number
	readonly share: number
}> {}

/**
 * A batch cannot be packed: one row of `along` alone, beside the rest of the input, takes `taking` entries of the lock
 * table, more than a transaction's `share`, so no call can carry it.
 */
export class NoRowFits extends Data.TaggedError("NoRowFits")<{
	readonly along: string
	readonly taking: number
	readonly share: number
}> {}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** The installation does not serve this binding; `reason` says why (the fence's diagnosis). Retry after a deploy. */
export class Stale extends Data.TaggedError("Stale")<{ readonly reason: StaleReason }> {}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** Where an Unavailable call stopped. */
export type UnavailablePhase =
	| "connect"
	| "credentials"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
export type ReadError = InputRefused | DomainRefused | Stale | Unavailable

/** Every error a write or load of constraints K can answer. */
export type WriteError<K extends string> = ReadError | CommitUnknown | RefusedFor<K>
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
 * What a refusal's violating found: the violating rows, at least one, or none left because a concurrent change supplied
 * what was missing.
 */
export type ViolatingRows<Key> =
	| { readonly tag: "Confirmed"; readonly rows: Arr.NonEmptyReadonlyArray<ViolatingRow<Key>> }
	| { readonly tag: "ConcurrentChange" }

/** A constraint a write can be refused for: its id, and the key its violating rows are named by. */
export interface Refusable {
	readonly constraint: string
	readonly key: unknown
}

/** A write or load was refused for the constraint C names, its violating rows keyed by C's key; nothing was committed. */
export class Refused<C extends Refusable = Refusable> extends Data.TaggedError("Refused")<{
	readonly constraint: C["constraint"]
	readonly violating: ViolatingRows<C["key"]>
}> {}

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
