/**
 * The generated-module contract, as types: what a `<m>.schema.g.js` exports and what this runtime reads of it.
 * Normative together with docs/generated-module.md. The Idris compiler's `Grizzle.Program` is the data half of these
 * types (every member that is not a function); `Grizzle.Emit.Codecs` prints the function half (encoders, decoders)
 * from the wire types the data names. The runtime reads nothing of a generated module beyond these types.
 *
 * Every member is present: no optional member, no `undefined`, no `null`. Every closed choice is a tagged union whose
 * arms carry their own fields. A generated value is a frozen object literal.
 */

// ---------------------------------------------------------------------------------------------------------------
// Data: what the compiler's Program holds (JSON-representable)
// ---------------------------------------------------------------------------------------------------------------

/**
 * A wire type: a built-in PostgreSQL type by the name `format_type` prints (`int8`, `text`, `bytea`, `numeric`,
 * `bool`, `uuid`, `timestamp`, ...), or `"schema"."name"` for a type of the installation. Results are binary always.
 */
export type WireType = string

/** One result column of a statement: its name in the result and its wire type. */
export interface Column {
	readonly name: string
	readonly type: WireType
}

/**
 * A named prepared statement, sent by the extended protocol under its name (never SQL `PREPARE`). `name` is its
 * content address (`s_` and 52 base32 characters of the SHA-256 of its canonical text, its parameter and column wire
 * types and its advice), so one name never denotes two statements. `params` lists every `$n` in order: `$1` is always
 * the binding's contract id (`text`) and `$2` the detected plan-advice mode (`text`, `Off` or `On`), which the
 * statement's fence reads; the step's encoder produces `$3` on. `advice` is the statement's whole `pg_plan_advice` text
 * (the empty text when it plans no choice); it is sent only under mode `On`, and only for reads.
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

/** Why the installation does not serve this binding, as the fence's diagnosis reports it. */
export type StaleReason = "Behind" | "Migrating" | "Migrated" | "Incompatible" | "AdviceModeDrift"

/** The plan-advice mode: a fact read from the server at the handshake, never configured. */
export type PlanAdviceMode = "Off" | "On"

/**
 * The transport capability a program needs: plain queries (every deployment), COPY (a direct, non-pooled-by-
 * transaction connection), or logical replication (a long-lived direct leader).
 */
export type Cap = "QueryCap" | "CopyCap" | "ReplicateCap"

// ---------------------------------------------------------------------------------------------------------------
// Codecs: what Grizzle.Emit.Codecs prints beside the data
// ---------------------------------------------------------------------------------------------------------------

/** One parameter value: bytes are bound in binary format, a string in text format (pg's rule for each). */
export type Param = Uint8Array | string

/** One answered row: its cells in column order, each the binary bytes the server sent. */
export type Cells = ReadonlyArray<Uint8Array>

/**
 * Why a caller's input could not be encoded: the path of the offending member and what was wrong. Generated encoders
 * check what the types cannot (NFC, byte bounds, a domain's pattern, the input's byte budget) and refuse here, before
 * any I/O.
 */
export interface InputFault {
	readonly path: ReadonlyArray<string>
	readonly fault: string
}

/** An encoder's answer. */
export type Encoded<A> =
	| { readonly tag: "Encoded"; readonly value: A }
	| { readonly tag: "InputRefused"; readonly fault: InputFault }

/** A statement bound by a call: its parameters from `$3` on come from the call's input and the caller's claims. */
export interface Step<I, C> {
	readonly statement: Statement
	readonly encode: (input: I, claims: C) => Encoded<ReadonlyArray<Param>>
}

/**
 * How a refusal's violating rows are learned. `Detail`: a checked invariant of the write function raises them in its
 * error's DETAIL, decoded here (no extra round trip, no race). `Read`: a native constraint's violating rows are read
 * after the rollback by the witness statement; zero rows means a concurrent change removed them.
 */
export type Witness<I, C> =
	| { readonly tag: "Detail"; readonly decode: (detail: string) => ReadonlyArray<string> }
	| { readonly tag: "Read"; readonly step: Step<I, C>; readonly decode: (cells: Cells) => string }

/**
 * A refusal a write can raise for a constraint its compile left checked, matched by SQLSTATE and constraint name
 * (pg's DatabaseError `code` and `constraint`).
 */
export interface Refusal<I, C, K extends string> {
	readonly sqlstate: string
	readonly constraint: string
	readonly id: K
	readonly witness: Witness<I, C>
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
// Programs: five closed cases, each needing one capability and run by one protocol
// ---------------------------------------------------------------------------------------------------------------

/** A read: one statement, one READ COMMITTED snapshot. Needs QueryCap. */
export interface Read<I, C, Row, N extends Cardinality> {
	readonly tag: "Read"
	readonly name: string
	readonly step: Step<I, C>
	readonly cardinality: N
	readonly decode: (cells: Cells) => Row
}

/** Where a keyset page starts. */
export type KeysetFrom = { readonly tag: "First" } | { readonly tag: "After"; readonly cursor: string }

/** Where a bidirectional keyset page starts. */
export type BidirectionalFrom =
	| KeysetFrom
	| { readonly tag: "Last" }
	| { readonly tag: "Before"; readonly cursor: string }

/** What a page statement binds: the program's input, the page's size, and where the page starts. */
export interface PageCall<I, From> {
	readonly input: I
	readonly size: number
	readonly from: From
}

/** A page's edge: no rows beyond it, or the cursor that reads the rows beyond it. */
export type Edge = { readonly tag: "End" } | { readonly tag: "More"; readonly cursor: string }

/**
 * A page's statements, one per start; each asks for `size + 1` rows so the runtime knows whether more follow.
 * `last` and `before` answer rows in descending key order; the runtime reverses them.
 */
export type PageForm<I, C> =
	| {
			readonly tag: "Keyset"
			readonly first: Step<PageCall<I, KeysetFrom>, C>
			readonly after: Step<PageCall<I, KeysetFrom>, C>
	  }
	| {
			readonly tag: "Bidirectional"
			readonly first: Step<PageCall<I, BidirectionalFrom>, C>
			readonly after: Step<PageCall<I, BidirectionalFrom>, C>
			readonly last: Step<PageCall<I, BidirectionalFrom>, C>
			readonly before: Step<PageCall<I, BidirectionalFrom>, C>
	  }

/** A keyset page. Needs QueryCap. */
export interface Page<I, C, Row, F extends PageForm<I, C>["tag"]> {
	readonly tag: "Page"
	readonly name: string
	readonly form: Extract<PageForm<I, C>, { readonly tag: F }>
	readonly decode: (cells: Cells) => Row
	readonly cursorOf: (row: Row) => string
}

/** A page answered: its rows in key order and its two edges (a keyset page's `before` is always `End`). */
export interface PageOf<Row> {
	readonly rows: ReadonlyArray<Row>
	readonly before: Edge
	readonly after: Edge
}

/**
 * A write: one bare statement, the call of its installed SECURITY DEFINER function
 * (`SELECT * FROM "__grizzle_<root>".w_…($1, …)`), run in autocommit, so the statement commits as it ends. Its locks,
 * strata, maintenance, constraint checks and per-statement advice are the function's; it checks the fence first
 * (GZ001); its rows are the read-back, one content-addressed composite. Needs QueryCap.
 */
export interface Write<I, C, O, K extends string> {
	readonly tag: "Write"
	readonly name: string
	readonly call: Step<I, C>
	/** The outcome, from the call's rows. */
	readonly outcome: (rows: ReadonlyArray<Cells>) => O
	readonly refusals: ReadonlyArray<Refusal<I, C, K>>
}

/** A load: `BEGIN`, COPY into each staging table, one call of its apply function (`a_…`), `COMMIT`. Needs CopyCap. */
export interface Load<I, C, O, K extends string> {
	readonly tag: "Load"
	readonly name: string
	readonly stages: NonEmpty<Stage<I>>
	readonly apply: Step<I, C>
	readonly outcome: (rows: ReadonlyArray<Cells>) => O
	readonly refusals: ReadonlyArray<Refusal<I, C, K>>
}

/** A live read: a keyed snapshot handed over to the installation's replication stream. Needs ReplicateCap. */
export interface Watch<I, C, Row> {
	readonly tag: "Watch"
	readonly name: string
	/** One READ COMMITTED statement answering the rows and, in its last column, `pg_current_snapshot()`. */
	readonly snapshot: Step<I, C>
	readonly decode: (cells: Cells) => Row
	readonly keyOf: (row: Row) => string
	readonly live: LiveSpec
}

// ---------------------------------------------------------------------------------------------------------------
// Logins and roles
// ---------------------------------------------------------------------------------------------------------------

/**
 * The fence. Every statement a program sends checks it in the database: a write or apply function first thing, a read
 * by its `assert_fence($1, $2)` one-time filter. A mismatch raises `sqlstate` (GZ001, constraint `grizzle_fence`);
 * then, and on a catalog-drift SQLSTATE, the runtime discards the client and runs `diagnose` once on a fresh one,
 * whose one `text` column names the StaleReason.
 */
export interface Fence {
	readonly sqlstate: string
	readonly constraint: string
	readonly diagnose: Statement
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
	/** The login's declared bound on one call, in milliseconds: also its role's server-side `statement_timeout`. */
	readonly slaMillis: number
	readonly fence: Fence
	/** One row of the handshake's facts (docs/generated-module.md "Handshake"), run once per pool or isolate. */
	readonly handshake: Statement
	/** The binding's lease: `lease_binding($1 deployment, $2 fingerprint)`, renewed when a quarter of `ttlMillis` passed. */
	readonly lease: { readonly statement: Statement; readonly ttlMillis: number }
	readonly verifier: {
		/** The transaction-level advisory lock key (a decimal int8) that elects one verifier per installation. */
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

/* oxlint-disable no-explicit-any -- the existentials of every program's type parameters */

/** Any program of a capability. */
export type ProgramOf<K extends Cap> = K extends "QueryCap"
	? Read<any, any, any, Cardinality> | Page<any, any, any, PageForm<any, any>["tag"]> | Write<any, any, any, string>
	: K extends "CopyCap"
		? Load<any, any, any, string>
		: Watch<any, any, any>

/** What a call of a program takes. */
export type InputOf<P> =
	P extends Read<infer I, any, any, any>
		? I
		: P extends Page<infer I, any, any, infer F>
			? PageCall<I, F extends "Bidirectional" ? BidirectionalFrom : KeysetFrom>
			: P extends Write<infer I, any, any, any>
				? I
				: P extends Load<infer I, any, any, any>
					? I
					: P extends Watch<infer I, any, any>
						? I
						: never

/** The claims a program binds. */
export type ClaimsOf<P> =
	P extends Read<any, infer C, any, any>
		? C
		: P extends Page<any, infer C, any, any>
			? C
			: P extends Write<any, infer C, any, any>
				? C
				: P extends Load<any, infer C, any, any>
					? C
					: P extends Watch<any, infer C, any>
						? C
						: never

/** What a call of a program answers. */
export type OutputOf<P> =
	P extends Read<any, any, infer R, infer N>
		? N extends "One"
			? R
			: ReadonlyArray<R>
		: P extends Page<any, any, infer R, any>
			? PageOf<R>
			: P extends Write<any, any, infer O, any>
				? O
				: P extends Load<any, any, infer O, any>
					? O
					: never

/** The constraints a write or load can be refused for. */
export type RefusalOf<P> = P extends Write<any, any, any, infer K> ? K : P extends Load<any, any, any, infer K> ? K : never

/* oxlint-enable no-explicit-any */
