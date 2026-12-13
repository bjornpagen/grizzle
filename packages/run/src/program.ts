/**
 * The generated-module contract, as types: what a `<m>.schema.g.js` exports and what this runtime reads of it.
 * Normative together with docs/generated-module.md. The Idris compiler's `Grizzle.Program` is the data half of these
 * types (every member that is not a function); `Grizzle.Emit.Codecs` prints the function half (encoders, decoders) from
 * the wire types the data names. The runtime reads nothing of a generated module beyond these types.
 *
 * Every member is present: no optional member, no `undefined`, no `null`. Every closed choice is a tagged union whose
 * arms carry their own fields. A generated value is a frozen object literal.
 */

// ---------------------------------------------------------------------------------------------------------------
// Data: what the compiler's Program holds (JSON-representable)
// ---------------------------------------------------------------------------------------------------------------

/**
 * A wire type: a PostgreSQL type by its schema-qualified name as `format_type` prints it for a built-in
 * (`int8`, `text`, `bytea`, `numeric`, `bool`, `uuid`, `timestamptz` never: grizzle has no timestamptz carrier) or
 * `"schema"."name"` for a type of the installation (a domain's base is named, never the domain). Binary send/receive
 * format always.
 */
export type WireType = string

/** One result column of a statement: its name in the result and its wire type. */
export interface Column {
	readonly name: string
	readonly type: WireType
}

/**
 * A named prepared statement. `name` is its content address (`s-` and the base32 SHA-256 of its canonical text, its
 * parameter and result wire types and its advice, at most 63 bytes), so one name never denotes two statements; `text`
 * uses `$1..$n`; `advice` is its whole `pg_plan_advice` text, the empty text when it plans no choice, and is sent
 * like any other.
 */
export interface Statement {
	readonly name: string
	readonly text: string
	readonly advice: string
	readonly params: ReadonlyArray<WireType>
	readonly columns: ReadonlyArray<Column>
}

/** A list of at least one. */
export type NonEmpty<A> = readonly [A, ...ReadonlyArray<A>]

/** A read's cardinality: exactly one row, or any number in result-key order. */
export type Cardinality = "One" | "Many"

/** Why the installation does not serve this binding, as the fence reports it. */
export type StaleReason = "Behind" | "Migrating" | "Migrated" | "Incompatible"

/** The plan-advice mode: a fact read from the server at the handshake, never configured. */
export type PlanAdviceMode = "Off" | "On"

// ---------------------------------------------------------------------------------------------------------------
// Codecs: what Grizzle.Emit.Codecs prints beside the data
// ---------------------------------------------------------------------------------------------------------------

/** One parameter value: bytes are bound in binary format, a string in text format (pg's rule for each). */
export type Param = Uint8Array | string

/** One answered row: its cells in column order, each the binary bytes the server sent. */
export type Cells = ReadonlyArray<Uint8Array>

/**
 * Why a caller's input could not be encoded: the path of the offending member and what was wrong. Generated encoders
 * check what the types cannot (NFC, byte bounds, a domain's pattern) and refuse here, before any I/O.
 */
export interface InputFault {
	readonly path: ReadonlyArray<string>
	readonly fault: string
}

/** An encoder's answer. */
export type Encoded<A> =
	| { readonly tag: "Encoded"; readonly value: A }
	| { readonly tag: "InputRefused"; readonly fault: InputFault }

/** A statement bound by a call: its parameters come from the call's input and the caller's claims alone. */
export interface Step<I, C> {
	readonly statement: Statement
	readonly encode: (input: I, claims: C) => Encoded<ReadonlyArray<Param>>
}

/**
 * A refusal a write can raise for a constraint its compile left checked, matched by SQLSTATE and constraint name
 * (pg's DatabaseError `code` and `constraint`). Its witness is a read of the violating rows' keys, run after the
 * refused write rolled back, with the same input and claims.
 */
export interface Refusal<I, C, K extends string> {
	readonly sqlstate: string
	readonly constraint: string
	readonly id: K
	readonly witness: Step<I, C>
	/** A violating row's key, as the text the endpoints print. */
	readonly decodeWitness: (cells: Cells) => string
}

/** A keyset window's start: the first page, or after the row a cursor names. */
export type From = { readonly tag: "First" } | { readonly tag: "After"; readonly cursor: string }

/** A page request: where it starts and how many rows it holds (an integer, at least one). */
export interface Window {
	readonly from: From
	readonly size: number
}

/** A page answered: its rows, and the cursor of the next page when more rows follow. */
export interface PageOf<Row> {
	readonly rows: ReadonlyArray<Row>
	readonly next: { readonly tag: "End" } | { readonly tag: "More"; readonly cursor: string }
}

/** A staging table a load fills by `COPY ... FROM STDIN (FORMAT binary)` before its apply call. */
export interface Stage<I> {
	/** The COPY statement: the staging table, schema-qualified, and its payload columns in stream order. */
	readonly copy: string
	readonly columns: ReadonlyArray<Column>
	/** The PGCOPY binary stream for the input (signature, header, tuples, trailer), in chunks. */
	readonly encode: (input: I) => Encoded<Iterable<Uint8Array>>
}

/** A live read's replication facts. */
export interface LiveSpec {
	readonly publication: string
	/** `schema.table` to the positions of its key columns in a pgoutput tuple. */
	readonly relations: ReadonlyArray<{ readonly relation: string; readonly key: ReadonlyArray<number> }>
}

// ---------------------------------------------------------------------------------------------------------------
// Programs: five closed cases, each with one protocol (docs/generated-module.md "Protocols")
// ---------------------------------------------------------------------------------------------------------------

/** A read: one statement, one READ COMMITTED snapshot. */
export interface Read<I, C, Row, N extends Cardinality> {
	readonly tag: "Read"
	readonly name: string
	readonly step: Step<I, C>
	readonly cardinality: N
	readonly decode: (cells: Cells) => Row
}

/** A keyset page: its statement binds the window and asks for `size + 1` rows, so the runtime knows if more follow. */
export interface Page<I, C, Row> {
	readonly tag: "Page"
	readonly name: string
	readonly step: Step<{ readonly input: I; readonly window: Window }, C>
	readonly decode: (cells: Cells) => Row
	readonly cursorOf: (row: Row) => string
}

/**
 * A write: its steps run in order in one transaction, one pipeline, after the fence. Under Form C (writes as installed
 * functions) `steps` is the one call of the write's SECURITY DEFINER function (`w-…`), whose rows are the read-back,
 * and every lock, stratum, maintenance statement and constraint check is the function's. Under Form A (client
 * statements) `steps` is the lock statement, the strata and the read-backs. Which form the compiler emits is the
 * compiler's; the runtime runs both the same way.
 */
export interface Write<I, C, O, K extends string> {
	readonly tag: "Write"
	readonly name: string
	readonly steps: NonEmpty<Step<I, C>>
	/** The outcome, from each step's rows in step order. */
	readonly outcome: (results: ReadonlyArray<ReadonlyArray<Cells>>) => O
	readonly refusals: ReadonlyArray<Refusal<I, C, K>>
}

/**
 * A load: COPY into each staging table, then its apply steps (under Form C the one call of its apply function `a-…`),
 * all in one transaction.
 */
export interface Load<I, C, O, K extends string> {
	readonly tag: "Load"
	readonly name: string
	readonly stages: NonEmpty<Stage<I>>
	readonly steps: NonEmpty<Step<I, C>>
	readonly outcome: (results: ReadonlyArray<ReadonlyArray<Cells>>) => O
	readonly refusals: ReadonlyArray<Refusal<I, C, K>>
}

/** A live read: a keyed snapshot handed over to the installation's replication stream. */
export interface Watch<I, C, Row> {
	readonly tag: "Watch"
	readonly name: string
	readonly snapshot: Step<I, C>
	readonly decode: (cells: Cells) => Row
	readonly keyOf: (row: Row) => string
	readonly live: LiveSpec
}

// ---------------------------------------------------------------------------------------------------------------
// Logins and roles
// ---------------------------------------------------------------------------------------------------------------

/**
 * The fence: one statement carried in every transaction right after `BEGIN`. It answers no rows when the installation
 * serves the binding, and otherwise raises one of the SQLSTATEs of `stale`, which name the reason. A missing internals
 * schema (3F000) or history table (42P01) reads as `Behind`.
 */
export interface Fence {
	readonly statement: Statement
	readonly stale: ReadonlyArray<{ readonly sqlstate: string; readonly reason: StaleReason }>
}

/** A verdict on one statement's plan, judged by generated code from `EXPLAIN (FORMAT JSON)`'s document. */
export type PlanVerdict =
	| { readonly tag: "Agrees" }
	| { readonly tag: "Differs"; readonly detail: string }
	| { readonly tag: "Matched" }
	| { readonly tag: "NotMatched"; readonly items: ReadonlyArray<string> }

/** One statement the elected verifier plans: PREPARE, then EXPLAIN EXECUTE with typed dummy arguments. */
export interface VerifyCase {
	readonly statement: string
	readonly prepare: string
	readonly explain: string
	readonly judge: (mode: PlanAdviceMode, plan: unknown) => PlanVerdict
}

/** A role: its name, the decoder of its claims from a verified Clerk token's payload, and the programs it may run. */
export interface Role<Name extends string, C> {
	readonly name: Name
	readonly claims: (payload: unknown) => Encoded<C>
	readonly programs: ReadonlyArray<string>
}

/** A login: the PostgreSQL login role the runtime connects as, and everything its sessions need. */
export interface Login<Name extends string, Roles> {
	readonly name: Name
	readonly bindingFormatVersion: 1
	readonly fingerprint: string
	readonly contractId: string
	/** The most connections its pool opens: the login's declared `connections`. */
	readonly connections: number
	readonly fence: Fence
	/** One row of the handshake's facts (docs/generated-module.md "Handshake"). */
	readonly handshake: Statement
	readonly verifier: {
		/** The transaction-level advisory lock key that elects one verifier per installation. */
		readonly lockKey: string
		/** Calls `record_plan_mode($1 mode, $2 verdicts)`. */
		readonly record: Statement
		readonly cases: ReadonlyArray<VerifyCase>
	}
	readonly roles: Roles
}

// ---------------------------------------------------------------------------------------------------------------
// Type-level readers
// ---------------------------------------------------------------------------------------------------------------

/** Any program, for the runtime's dispatch. */
// oxlint-disable-next-line no-explicit-any -- the existential of every program's type parameters
export type AnyProgram = Read<any, any, any, Cardinality> | Page<any, any, any> | Write<any, any, any, string> | Load<any, any, any, string> | Watch<any, any, any>

/** What a call of a program takes. */
export type InputOf<P> =
	P extends Read<infer I, infer _C, infer _R, infer _N>
		? I
		: P extends Page<infer I, infer _C, infer _R>
			? { readonly input: I; readonly window: Window }
			: P extends Write<infer I, infer _C, infer _O, infer _K>
				? I
				: P extends Load<infer I, infer _C, infer _O, infer _K>
					? I
					: P extends Watch<infer I, infer _C, infer _R>
						? I
						: never

/** The claims a program binds. */
export type ClaimsOf<P> =
	P extends Read<infer _I, infer C, infer _R, infer _N>
		? C
		: P extends Page<infer _I, infer C, infer _R>
			? C
			: P extends Write<infer _I, infer C, infer _O, infer _K>
				? C
				: P extends Load<infer _I, infer C, infer _O, infer _K>
					? C
					: P extends Watch<infer _I, infer C, infer _R>
						? C
						: never

/** What a call of a program answers. */
export type OutputOf<P> =
	P extends Read<infer _I, infer _C, infer R, infer N>
		? N extends "One"
			? R
			: ReadonlyArray<R>
		: P extends Page<infer _I, infer _C, infer R>
			? PageOf<R>
			: P extends Write<infer _I, infer _C, infer O, infer _K>
				? O
				: P extends Load<infer _I, infer _C, infer O, infer _K>
					? O
					: never

/** The constraints a write or load can be refused for. */
export type RefusalOf<P> =
	P extends Write<infer _I, infer _C, infer _O, infer K> ? K : P extends Load<infer _I, infer _C, infer _O, infer K> ? K : never
