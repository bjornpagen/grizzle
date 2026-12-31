/**
 * The generated-module contract, as types: what a `<m>.schema.g.js` exports and what this runtime reads of it.
 * Normative together with docs/generated-module.md. The Idris compiler's `Grizzle.Program` is the data half of these
 * types (every member that is not a function); `Grizzle.Emit.Codecs` prints the function half (encoders, decoders)
 * from the wire types the data names. The runtime reads nothing of a generated module beyond these types.
 *
 * Every member is present: no optional member, no `undefined`, no `null`. Every closed choice is a tagged union whose
 * arms carry their own fields. A generated value is a frozen object literal.
 */
import type { Json, JsonObject } from "@bjornpagen/grizzle-text/json"
import type { RefusalKeys } from "#run/errors.ts"
import type { RefusalSqlState, SqlStateCode } from "#run/sqlstate.ts"

/**
 * One result column of a statement: its name in the result and its wire type, a built-in PostgreSQL type by the name
 * `format_type` prints (`int8`, `text`, `bytea`, `numeric`, `bool`, `uuid`, `timestamp`, ...) or `"schema"."name"` for
 * a type of the installation. Results are binary always.
 */
export interface Column {
	readonly name: string
	readonly type: string
}

/**
 * A named prepared statement, sent by the extended protocol under its name (never SQL `PREPARE`). `name` is its
 * content address (`s_` and 52 base32 characters of the SHA-256 of its canonical text, its parameter and column wire
 * types and its advice), so one name never denotes two statements. `params` lists every `$n` in order. `advice` is
 * its whole `pg_plan_advice` text, the empty text when it plans no choice; the prologue sets it.
 */
export interface Statement {
	readonly name: string
	readonly text: string
	readonly advice: string
	/** Each `$n`'s wire type, in order, named as a Column's type is. */
	readonly params: ReadonlyArray<string>
	readonly columns: ReadonlyArray<Column>
}

/**
 * What a read's or page's call runs after its prologue and before its own statements: nothing, or its gate statement,
 * which raises GZ004 (NotPermitted) when the caller's claims do not meet the read's gates, so its statements never run.
 */
export type Gate =
	| { readonly tag: "Ungated" }
	| { readonly tag: "Gated"; readonly statement: Statement }

/** The gate of a call that states none: a write's gates run inside its function. */
export const ungated: Gate = { tag: "Ungated" }

/**
 * A role's admission of every program it serves: every program open, or the open ones by name and one read-only
 * statement selecting, per gated program (`gated`, in its columns' order), whether the caller's claims meet its gates.
 * Each column is the term the program's own call is gated by (its read's gate statement prints the same term; its
 * write's function checks the same gates), so `admittedAll` and the calls cannot disagree.
 */
export type RoleAdmission =
	| { readonly tag: "AllOpen"; readonly open: ReadonlyArray<string> }
	| {
			readonly tag: "Batched"
			readonly open: ReadonlyArray<string>
			readonly statement: Statement
			readonly gated: NonEmpty<string>
	  }

/**
 * A utility statement: its text alone, run as itself (`utility`), never prepared, since PostgreSQL cannot PREPARE it
 * (42601). It has no name, no parameter and no columns, so it cannot be passed where a Statement is run.
 */
export interface UtilityStatement {
	readonly utility: string
}

/** A list of at least one. */
export type NonEmpty<A> = readonly [A, ...ReadonlyArray<A>]

/** A read's cardinality: exactly one row, at least one in result-key order, or any number in result-key order. */
export type Cardinality = "One" | "AtLeastOne" | "Many"

/**
 * Why the installation does not serve this binding, as the fence's diagnosis reports it: `Behind`, the binding's contract
 * is accepted but the catalog it prepared against changed (reconnect); `Migrating`, the installation is fenced for a
 * migration; `Migrated`, the installation applied this contract and moved past it (deploy the newer binding);
 * `NotInstalled`, the installation holds no generation of this contract (its migration has not run here, or the binding
 * is another installation's: the database cannot tell which).
 */
export type StaleReason = "Behind" | "Migrating" | "Migrated" | "NotInstalled"

/** The plan-advice mode: a fact read from the server at the handshake, never configured, never a refusal. */
export type PlanAdviceMode = "Off" | "On"

/** One parameter value: bytes are bound in binary format, a string in text format (pg's rule for each). */
export type Param = Uint8Array | string

/**
 * One answered row: its cells in column order, each the text the server sent (its type's output function's text).
 * Results are text, never binary: node-postgres reads every DataRow cell as UTF-8 text, so a binary cell would arrive
 * re-encoded and lossy.
 */
export type Cells = ReadonlyArray<string>

/**
 * Why a caller's input could not be encoded: the path of the offending member and what was wrong. Generated encoders
 * check the shapes the types cannot state (NFC, byte bounds, the input's byte budget) and refuse here, before any I/O;
 * they never normalize. Patterns and value domains are PostgreSQL's domain CHECKs alone (DomainRefused).
 */
export interface InputFault {
	readonly path: ReadonlyArray<string>
	readonly fault: string
}

/** An encoder's answer. */
export type Encoded<A> =
	| { readonly tag: "Encoded"; readonly value: A }
	| { readonly tag: "InputRefused"; readonly fault: InputFault }

/** A statement bound by a call: its parameters come from the call's input alone (claims travel in the prologue). */
export interface Prepared<I> {
	readonly statement: Statement
	readonly encode: (input: I) => Encoded<ReadonlyArray<Param>>
}

/**
 * How a refusal's violating rows are learned. `Detail`: a checked invariant of the write function raises their keys
 * in its error's DETAIL, decoded here (no extra round trip, no window for a concurrent change). `Read`: a native constraint's violating rows are
 * read after the rollback by the violating statement, under the same principal. An empty result means a concurrent change.
 * `Column` identifies a native text check by its schema, table and constraint.
 * `Period` marks a deferred native check that identifies the constraint in its child schema without typed keys.
 */
export type Violating<I, Key> =
	| { readonly tag: "Column"; readonly schema: string; readonly table: string }
	| { readonly tag: "Period"; readonly schema: string }
	| { readonly tag: "Detail"; readonly decode: (detail: string) => ReadonlyArray<Key> }
	| {
			readonly tag: "Read"
			readonly prepared: Prepared<I>
			readonly decode: (cells: Cells) => Key
	  }

/**
 * A refusal a write can raise for a constraint its compile left checked, matched by SQLSTATE and constraint name
 * (pg's DatabaseError `code` and `constraint`); `id` is the constraint's id in the schema.
 */
export interface Refusal<I, K extends string, Key> {
	readonly sqlstate: RefusalSqlState
	readonly constraint: string
	readonly id: K
	readonly violating: Violating<I, Key>
	/** A violating key's JSON, each column by its wire (the edge answers a refusal's keys with it). */
	readonly keyJson: (key: Key) => Json
}

/** Each constraint's refusal of Ks, by its id: indexed by one id K, the refusal for K alone. */
export type RefusalMap<I, Ks extends RefusalKeys> = {
	[K in keyof Ks & string]: Refusal<I, K, Ks[K]>
}

/** One refusal for each constraint of Ks, its violating keys typed by that constraint's key. */
export type RefusalOf<I, Ks extends RefusalKeys> = RefusalMap<I, Ks>[keyof Ks & string]

/** A staging table a load fills by `COPY ... FROM STDIN (FORMAT binary)` before its apply call. */
export interface StagingTable<I> {
	/** The COPY statement: the staging table, schema-qualified, and its payload columns in stream order. */
	readonly copy: string
	readonly columns: ReadonlyArray<Column>
	/**
	 * The PGCOPY binary stream of a load's documents (signature, header, tuples, trailer), in chunks: each document's rows
	 * numbered by `__o` and `__document`, unsettled.
	 */
	readonly encode: (documents: ReadonlyArray<I>) => Encoded<Iterable<Uint8Array>>
}

/**
 * The rows of one statement of a read, each with its children's rows: `rows` its own (a child's without its leading
 * ordinal), and per child of the read at this depth, in the program's order, that child's rows grouped by these rows.
 */
export interface Level {
	readonly rows: ReadonlyArray<Cells>
	readonly kids: ReadonlyArray<Nest>
}

/**
 * A child's rows grouped under its parent level's rows: the rows of parent row `n` are `level.rows[starts[n]]` up to
 * `level.rows[starts[n + 1]]`, in the child's result order, so `starts` holds one more entry than the parent has rows.
 */
export interface Nest {
	readonly starts: ReadonlyArray<number>
	readonly level: Level
}

/** What a child statement binds: the call's input and its parent level's rows, which its parent columns read. */
export interface Parents<I> {
	readonly input: I
	readonly parents: ReadonlyArray<Cells>
}

/**
 * A child of a nested read: one statement over the call's input and its parent's rows (one array a parent column it
 * reads, over every parent row in order), each row led by the 1-based ordinal of the parent row it belongs to, and its
 * own children, run after it. Its cardinality is its decoder's.
 */
export interface Child<I> {
	readonly name: string
	readonly prepared: Prepared<Parents<I>>
	readonly children: ReadonlyArray<Child<I>>
}

/**
 * A caller pattern a program takes (a pattern parameter, or a relation parameter's pattern column): the constraint its
 * write function refuses a source under (23514, `pattern <param>`, `pattern <param>.<attribute>`), and its path in the
 * program's input. A source PostgreSQL's regular expressions refuse is the call's input refused, never a server fault.
 */
export interface PatternInput {
	readonly constraint: string
	readonly path: NonEmpty<string>
}

/**
 * A read: its statement, then each depth of its children's statements (each child of one depth in one round trip,
 * after the rows of its parents), in one READ ONLY transaction, REPEATABLE READ when it has children so every
 * statement reads one snapshot. Needs QueryDb. `R` names the roles that may run it. `decode` reads the rows into the
 * output: the row itself for cardinality `One` (exactly one row, else a defect), the rows in result-key order for
 * `Many`, each row's children by their cardinalities.
 */
export interface Read<I, O, L extends string, R extends string> {
	readonly tag: "Read"
	readonly name: string
	/** Every login whose principal serves it, at least one: a call runs on its caller's login, one of these. */
	readonly logins: NonEmpty<L>
	readonly roles: ReadonlyArray<R>
	/** Its caller patterns, in input order: a refusal of one names its input (InputRefused). */
	readonly patterns: ReadonlyArray<PatternInput>
	readonly prepared: Prepared<I>
	readonly gate: Gate
	readonly cardinality: Cardinality
	readonly children: ReadonlyArray<Child<I>>
	readonly decode: (level: Level) => O
}

/**
 * A read of an imported relation: like a read, but its statement is each role's own, since each principal reads the
 * import through its own barrier view. `calls` holds each role's statement; it has no children.
 */
export interface RoleRead<I, O, L extends string, R extends string> {
	readonly tag: "RoleRead"
	readonly name: string
	/** Every login whose principal serves it, at least one: a call runs on its caller's login, one of these. */
	readonly logins: NonEmpty<L>
	readonly roles: ReadonlyArray<R>
	/** Its caller patterns, in input order: a refusal of one names its input (InputRefused). */
	readonly patterns: ReadonlyArray<PatternInput>
	readonly calls: { readonly [K in R]: Prepared<I> }
	readonly gate: Gate
	readonly cardinality: Cardinality
	readonly decode: (level: Level) => O
}

/**
 * A snapshot's body: its field of the snapshot's output, its statement over the snapshot's input, its cardinality and its
 * children (a nested read's, each run after its parents' rows in the snapshot's transaction).
 */
export interface Body<I> {
	readonly name: string
	readonly prepared: Prepared<I>
	readonly cardinality: Cardinality
	readonly children: ReadonlyArray<Child<I>>
}

/** A snapshot's answered bodies, each body's rows by its name. */
export type Levels = ReadonlyMap<string, Level>

/**
 * A snapshot: its bodies' statements, every one in one READ ONLY REPEATABLE READ transaction on one connection, each
 * under its own plan advice, so every body reads one snapshot of the database and the call answers every body or none.
 * Needs QueryDb. `R` names the roles that may run it. `decode` reads each body's rows, by its name, into the output.
 */
export interface Snapshot<I, O, L extends string, R extends string> {
	readonly tag: "Snapshot"
	readonly name: string
	/** Every login whose principal serves it, at least one: a call runs on its caller's login, one of these. */
	readonly logins: NonEmpty<L>
	readonly roles: ReadonlyArray<R>
	/** Its caller patterns, in input order: a refusal of one names its input (InputRefused). */
	readonly patterns: ReadonlyArray<PatternInput>
	readonly bodies: NonEmpty<Body<I>>
	readonly decode: (levels: Levels) => O
}

/**
 * A snapshot with at least one body reading an imported relation: like a snapshot, but its bodies are each role's own,
 * since each principal reads an import through its own barrier view. `calls` holds each role's bodies, every one run in
 * one READ ONLY REPEATABLE READ transaction on one connection under that role.
 */
export interface RoleSnapshot<I, O, L extends string, R extends string> {
	readonly tag: "RoleSnapshot"
	readonly name: string
	/** Every login whose principal serves it, at least one: a call runs on its caller's login, one of these. */
	readonly logins: NonEmpty<L>
	readonly roles: ReadonlyArray<R>
	/** Its caller patterns, in input order: a refusal of one names its input (InputRefused). */
	readonly patterns: ReadonlyArray<PatternInput>
	readonly calls: { readonly [K in R]: NonEmpty<Body<I>> }
	readonly decode: (levels: Levels) => O
}

/** Where a keyset page starts. */
export type KeysetFrom =
	| { readonly tag: "First" }
	| { readonly tag: "After"; readonly cursor: string }

/** Where a bidirectional keyset page starts. */
export type BidirectionalFrom =
	| KeysetFrom
	| { readonly tag: "Last" }
	| { readonly tag: "Before"; readonly cursor: string }

/** A page form's tag. */
export type PageFormTag = "Keyset" | "Bidirectional" | "Positioned"

/** Where a page of a form may start. */
export type FromOf<F extends PageFormTag> = F extends "Bidirectional"
	? BidirectionalFrom
	: KeysetFrom

/** A page request: the program's input, the page's size (at least one), and where it starts, as its form allows. */
export interface PageRequest<I, F extends PageFormTag> {
	readonly input: I
	readonly size: number
	readonly from: FromOf<F>
}

/** What a page statement binds: a request of either form (each statement reads the members it needs). */
export interface PageCall<I> {
	readonly input: I
	readonly size: number
	readonly from: BidirectionalFrom
}

/** A page's edge: no rows beyond it, or the cursor that reads the rows beyond it. */
export type Edge = { readonly tag: "End" } | { readonly tag: "More"; readonly cursor: string }

/**
 * A page's statements, one per start; each asks for `size + 1` rows so the runtime knows whether more follow.
 * `last` and `before` answer rows in descending key order; the runtime reverses them. A keyset page's cursor is its
 * edge row's key (`cursorOf`); a positioned page's is the position after its last row, which the runtime counts.
 */
export type PageForm<I, Row> =
	| {
			readonly tag: "Keyset"
			readonly first: Prepared<PageCall<I>>
			readonly after: Prepared<PageCall<I>>
			readonly cursorOf: (row: Row) => string
	  }
	| {
			readonly tag: "Bidirectional"
			readonly first: Prepared<PageCall<I>>
			readonly after: Prepared<PageCall<I>>
			readonly last: Prepared<PageCall<I>>
			readonly before: Prepared<PageCall<I>>
			readonly cursorOf: (row: Row) => string
	  }
	| {
			/**
			 * The rows from the one at a position of the page's order (from 0), which its rank index finds, then `size + 1`
			 * (after the input's parameters, the position, then the rows), never OFFSET: `First` reads from position 0,
			 * `After c` from the position the cursor names.
			 */
			readonly tag: "Positioned"
			readonly at: Prepared<PageCall<I>>
	  }

/**
 * A page: its statement for its start, then each depth of its children's statements over the page's rows (each child
 * of one depth in one round trip, after the rows of its parents), in one READ ONLY transaction, REPEATABLE READ when it
 * has children so every statement reads one snapshot. Its children's parents are the page's own rows (never the row
 * past its size its statement reads to learn whether more follow). Needs QueryDb. `decode` reads row `n` of the page's
 * level, its children's rows of that row by their cardinalities.
 */
export interface Page<I, Row, F extends PageFormTag, L extends string, R extends string> {
	readonly tag: "Page"
	readonly name: string
	/** Every login whose principal serves it, at least one: a call runs on its caller's login, one of these. */
	readonly logins: NonEmpty<L>
	readonly roles: ReadonlyArray<R>
	/** Its caller patterns, in input order: a refusal of one names its input (InputRefused). */
	readonly patterns: ReadonlyArray<PatternInput>
	readonly form: Extract<PageForm<I, Row>, { readonly tag: F }>
	readonly gate: Gate
	readonly children: ReadonlyArray<Child<I>>
	readonly decode: (cells: Cells, n: number, level: Level) => Row
}

/** A page answered: its rows in key order and its two edges (a keyset page's `before` is always `End`). */
export interface PageOf<Row> {
	readonly rows: ReadonlyArray<Row>
	readonly before: Edge
	readonly after: Edge
}

/**
 * A write: one call of its installed SECURITY DEFINER function (`SELECT * FROM "__grizzle_<root>".w_…(…) AS __c`), owned
 * by the role's writer role, in one transaction. Its locks, strata, maintenance, constraint checks, per-statement advice
 * and read-backs are the function's: its one row is its commit mark, then each read-back's columns as arrays. Needs
 * QueryDb.
 */
export interface WriteBase<
	I,
	O,
	Ks extends RefusalKeys,
	L extends string,
	R extends string,
	W extends ReadonlyArray<string>
> {
	readonly tag: "Write"
	readonly name: string
	/** Every login whose principal serves it, at least one: a call runs on its caller's login, one of these. */
	readonly logins: NonEmpty<L>
	readonly roles: ReadonlyArray<R>
	/** Its caller patterns, in input order: a refusal of one names its input (InputRefused). */
	readonly patterns: ReadonlyArray<PatternInput>
	/** Each role's call: each role's writer role owns its own function, with that role's row security. */
	readonly calls: RoleCalls<I, R>
	/** The outcome: the call's one row decoded, each read-back's rows and its children's read from its arrays (kit.backRead). */
	readonly outcome: (rows: ReadonlyArray<Cells>) => O
	/**
	 * Each expected non-committed outcome the program answers itself: a declared schema constraint or a pre-state
	 * outcome arm (`GZ006`) that rolled the call back whole and answered `answer`.
	 */
	readonly expected: ReadonlyArray<ExpectedArm<O>>
	readonly refusals: ReadonlyArray<RefusalOf<I, Ks>>
	readonly footprint: LockFootprint<I>
	/**
	 * The flows a committed call can make work for, by name ascending, as the compiler read them off the program's
	 * changes and each flow's work reads (Den.Wakes): the runtime rings each on the deployment's `DenQueue` when the
	 * call's transaction commits (den-wake.ts `ringOf`). No caller rings them by hand.
	 */
	readonly wakes: W
}

/** An armed write program whose committed outcome arms declare their own `commitTags`. */
export interface ArmedWrite<
	I,
	O,
	Ks extends RefusalKeys,
	L extends string,
	R extends string,
	W extends ReadonlyArray<string>
> extends WriteBase<I, O, Ks, L, R, W> {
	readonly commitTags: NonEmpty<string>
}

/**
 * A write program: either a plain write (commits with bare row or `"committed"`) or an armed write whose committed
 * outcome arms declare their own `commitTags`.
 */
export type Write<
	I,
	O,
	Ks extends RefusalKeys,
	L extends string,
	R extends string,
	W extends ReadonlyArray<string>
> = WriteBase<I, O, Ks, L, R, W> | ArmedWrite<I, O, Ks, L, R, W>

/** An HTTP 4xx refusal status for an expected schema constraint or refused outcome arm. */
export type ExpectedRefusalStatus = 403 | 404 | 409 | 412 | 422

/** The HTTP status an expected arm maps to on an endpoint (`200` or a 4xx refusal status). */
export type ExpectedStatus = 200 | ExpectedRefusalStatus

/**
 * An expected non-committed outcome of a write or load: either a constraint-backed arm (carrying its DDL `constraint`
 * and `RefusalSqlState`) or a pre-state outcome arm (`GZ006`, matched by its `arm` name).
 */
export type ExpectedArm<O> =
	| {
			readonly constraint: string
			readonly sqlstate: RefusalSqlState
			readonly arm: string
			readonly status: ExpectedStatus
			readonly answer: O
	  }
	| {
			readonly sqlstate: typeof SqlStateCode.OutcomeArmRefused
			readonly arm: string
			readonly status: ExpectedStatus
			readonly answer: O
	  }

/** The members of an input I that are relation inputs: arrays of its rows. */
export type RowsMember<I> = {
	[K in keyof I & string]: I[K] extends ReadonlyArray<unknown> ? K : never
}[keyof I & string]

/** One relation input's fields that feed a distinct lock group: each row's tuple of values at `fields` identifies a lock key. */
export interface LockGroupSource<I> {
	readonly input: RowsMember<I>
	readonly fields: ReadonlyArray<string>
}

/**
 * A write's or load's lock footprint (the compiler's Grizzle.LockTable.Footprint over its relation inputs): `fixed`, the
 * entries one call's transaction takes in the server's shared lock table whatever its relation inputs' sizes, per
 * relation input the linear upper bound `perRow` each of its rows adds, and optional `groups` partitioning row-scaled
 * lock takes by shared lock group and call-constant key slots (matching PostgreSQL's `SELECT DISTINCT ON (__k.__id)`
 * deduplication across rows, relation inputs, and staged documents). A call is admitted by it before it is sent, and a
 * batch packed to it (locks.ts); a split read's rows, which no caller knows, the function's lock statement admits
 * itself (GZ005).
 */
export interface LockFootprint<I> {
	readonly fixed: number
	readonly perRow: ReadonlyArray<{ readonly input: RowsMember<I>; readonly entries: number }>
	readonly groups?: ReadonlyArray<ReadonlyArray<LockGroupSource<I>>>
}

/** The calls of a write or apply function, keyed by role: a role a program names without a call cannot be written. */
export type RoleCalls<I, R extends string> = { readonly [Name in R]: Prepared<I> }

/**
 * A load: one call binding its scalars `S` once and staging its documents `D` (each one document's relation inputs),
 * COPYed into each staging table, then one call of its apply function (`a__…($1, …)`, its parameters the scalars), in
 * one transaction, which applies every document the per-call write (over the scalars and that document) would apply
 * in document order and settles the rest, each with its own refusal or expected arm. A scalar is the call's, never a
 * document's, so no two documents of one call can state it differently.
 */
export interface Load<
	S,
	D,
	A,
	Ks extends RefusalKeys,
	L extends string,
	R extends string,
	W extends ReadonlyArray<string>
> {
	readonly tag: "Load"
	readonly name: string
	/** Every login whose principal serves it, at least one: a call runs on its caller's login, one of these. */
	readonly logins: NonEmpty<L>
	readonly roles: ReadonlyArray<R>
	/** Its caller patterns, in input order: a refusal of one names its input (InputRefused). */
	readonly patterns: ReadonlyArray<PatternInput>
	readonly stagingTables: NonEmpty<StagingTable<D>>
	/**
	 * Each role's apply call, which binds the load's scalars (its rows are the transaction's stages) and answers one row
	 * per settled document (kit.settled): each role's writer role owns its own function.
	 */
	readonly calls: RoleCalls<S, R>
	/**
	 * Each expected conflict the load answers itself: a unique violation (23505) of `constraint` settles the document
	 * that met it in its pass with `answer`, or, raised by the apply call, rolls the load back and answers `answer`.
	 */
	readonly expected: ReadonlyArray<ExpectedArm<A>>
	/**
	 * Each refusal a document can meet, the per-call write's over the scalars and that document: a refused document's
	 * witness is one of them, or a domain's.
	 */
	readonly refusals: ReadonlyArray<RefusalOf<S & D, Ks>>
	readonly footprint: LockFootprint<D>
	/** The flows a committed load can make work for, as a write's `wakes`. */
	readonly wakes: W
}

/**
 * The fence. The prologue checks the binding's contract and raises `sqlstate` (GZ001) with `constraint`
 * (`grizzle__fence`) on a mismatch; on that, and on a catalog-drift SQLSTATE, the runtime discards the client and runs
 * `diagnose($1 contract)` once on a fresh one, whose one `text` column names the StaleReason.
 */
export interface Fence {
	readonly sqlstate: typeof SqlStateCode.FenceRefused
	readonly constraint: "grizzle__fence"
	readonly diagnose: Statement
}

/** A verdict on one statement's plan, facts by generated code from `EXPLAIN (FORMAT JSON)`'s document. */
export type PlanVerdict =
	| { readonly tag: "Agrees" }
	| { readonly tag: "Differs"; readonly detail: string }
	| { readonly tag: "Matched" }
	| { readonly tag: "NotMatched"; readonly items: ReadonlyArray<string> }

/**
 * One statement the elected verifier plans: PREPARE (under a `v_` name), then EXPLAIN EXECUTE with typed dummies, then
 * DEALLOCATE, all in the verifier's one transaction, so no prepared statement of its outlives it on a session a
 * transaction pooler lends to another client; the generated `verdictOf` reads `EXPLAIN (FORMAT JSON)`'s document as
 * the text the server sent.
 */
export interface VerifyCase {
	readonly statement: string
	readonly prepare: string
	/** The EXPLAIN text per mode: `PLAN_ADVICE` is an EXPLAIN option only with pg_plan_advice loaded. */
	readonly explain: { readonly [M in PlanAdviceMode]: string }
	/** `DEALLOCATE` of the name `prepare` made. */
	readonly deallocate: string
	readonly verdictOf: (mode: PlanAdviceMode, plan: string) => PlanVerdict
}

/**
 * A role: its name, the PostgreSQL role its calls run as (`SET ROLE` in the prologue; NOLOGIN, granted to the login),
 * the decoder of its typed claims from a verified Clerk token's payload, the claims' canonical JSON, which the
 * prologue puts in `grizzle_r.claims` for the role's policies, its admission of the programs it serves, and whether
 * any claim it reads comes from the server's attestation (Clerk's Backend API).
 */
export interface Role<L extends string, Name extends string, C, Attested extends boolean> {
	/** The login the role is a role of: a principal of it runs only that login's programs. */
	readonly login: L
	readonly name: Name
	readonly dbRole: string
	readonly claims: (payload: JsonObject) => Encoded<C>
	readonly json: (claims: C) => string
	/** Its admission of the programs it serves (R.admittedAll). */
	readonly admission: RoleAdmission
	/** Whether any claim this role reads comes from server attestation (Clerk's Backend API). */
	readonly readsAttestation: Attested
}

export type { Principal } from "#run/principal.ts"

/** A login: the PostgreSQL login role the runtime connects as, and everything its sessions need. */
export interface Login<Name extends string, Roles> {
	readonly name: Name
	readonly bindingFormatVersion: 1
	readonly fingerprint: string
	readonly contractId: string
	/** The most connections its query pool opens: the login's declared `connections`. */
	readonly connections: number
	/** The most connections its load pool opens (clients out of pipeline mode): the login's declared `loads`. */
	readonly loadConnections: number
	/** The login's declared bound on one call, in milliseconds. */
	readonly slaMillis: number
	readonly fence: Fence
	/** PostgreSQL identifies a domain CHECK by its schema, data type and constraint name. */
	readonly domains: ReadonlyArray<{
		readonly schema: string
		readonly domain: string
		readonly constraint: string
	}>
	/**
	 * The one SELECT after `BEGIN` of every call: `$1` the role to `SET ROLE` to, `$2` the remaining deadline in whole
	 * milliseconds (at least 1) for `statement_timeout` and `lock_timeout`, `$3` the claims'
	 * JSON for `grizzle_r.claims`, `$4` the statement's advice, `$5` the contract id the fence checks.
	 */
	readonly prologue: Statement
	/**
	 * The call gate: `LOCK TABLE <internals>.call_gate IN ACCESS SHARE MODE`, every call transaction's first statement,
	 * sent right after its BEGIN in the same pipeline, so the transaction's snapshot is taken after any retirement of a
	 * contract committed and a just-retired binding is fenced (GZ001) under every isolation.
	 */
	readonly callGate: UtilityStatement
	/**
	 * The Hyperdrive cache probe: `read` answers one cacheable row of a counter, `bump` changes it. Run read, bump, read
	 * once per isolate: the same answer twice means the binding caches reads, which grizzle refuses.
	 */
	readonly cacheProbe: { readonly read: Statement; readonly bump: Statement }
	/** One row of the handshake's facts (docs/generated-module.md section 5.5), run once per pool or isolate. */
	readonly handshake: Statement
	/**
	 * Registers the binding's lease, `lease_binding($1 deployment, $2 member)` (the login's contract id's bytes), with the handshake: once per session,
	 * answered before its first call. A lease is a row that stands until fenced: it has no lifetime and is never renewed.
	 */
	readonly lease: Statement
	readonly verifier: {
		/** The transaction's advisory lock key (a decimal int8) that elects one verifier per installation. */
		readonly lockKey: string
		/** Stores one verdict: `record_plan_verdict($1 mode, $2 statement, $3 verdict tag, $4 notes text[])`. */
		readonly record: Statement
		readonly cases: ReadonlyArray<VerifyCase>
	}
	readonly roles: Roles
}
