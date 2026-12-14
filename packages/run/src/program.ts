/**
 * The generated-module contract, as types: what a `<m>.schema.g.js` exports and what this runtime reads of it.
 * Normative together with docs/generated-module.md. The Idris compiler's `Grizzle.Program` is the data half of these
 * types (every member that is not a function); `Grizzle.Emit.Codecs` prints the function half (encoders, decoders)
 * from the wire types the data names. The runtime reads nothing of a generated module beyond these types.
 *
 * Every member is present: no optional member, no `undefined`, no `null`. Every closed choice is a tagged union whose
 * arms carry their own fields. A generated value is a frozen object literal.
 */
import type { JsonObject } from "@bjornpagen/grizzle-text/json"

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

/** A list of at least one. */
export type NonEmpty<A> = readonly [A, ...ReadonlyArray<A>]

/** A read's cardinality: exactly one row, or any number in result-key order. */
export type Cardinality = "One" | "Many"

/** Why the installation does not serve this binding, as the fence's diagnosis reports it. */
export type StaleReason = "Behind" | "Migrating" | "Migrated" | "Incompatible"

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
 * read after the rollback by the violating statement, under the same principal; none means a concurrent change.
 */
export type Violating<I> =
	| { readonly tag: "Detail"; readonly decode: (detail: string) => ReadonlyArray<string> }
	| {
			readonly tag: "Read"
			readonly prepared: Prepared<I>
			readonly decode: (cells: Cells) => string
	  }

/**
 * A refusal a write can raise for a constraint its compile left checked, matched by SQLSTATE and constraint name
 * (pg's DatabaseError `code` and `constraint`); `id` is the constraint's id in the schema.
 */
export interface Refusal<I, K extends string> {
	readonly sqlstate: string
	readonly constraint: string
	readonly id: K
	readonly violating: Violating<I>
}

/** A staging table a load fills by `COPY ... FROM STDIN (FORMAT binary)` before its apply call. */
export interface StagingTable<I> {
	/** The COPY statement: the staging table, schema-qualified, and its payload columns in stream order. */
	readonly copy: string
	readonly columns: ReadonlyArray<Column>
	/** The PGCOPY binary stream for the input (signature, header, tuples, trailer), in chunks. */
	readonly encode: (input: I) => Encoded<Iterable<Uint8Array>>
}

/**
 * A live read's replication facts: the relation (`schema.table`, in the installation's publication), its key's columns
 * by name in key order, `keyOf`, the key text from those columns' server texts in key order (the same column readers
 * and key parts Watch.keyOf composes, so a changed row and a read row key alike), and `refresh`, the watch's query
 * restricted to `key = ANY($n)` (after the input's parameters), whose parameter is the changed keys as an array literal
 * of key texts.
 */
export interface LiveSpec<I> {
	readonly relation: string
	readonly key: ReadonlyArray<string>
	readonly keyOf: (texts: ReadonlyArray<string>) => string
	readonly refresh: Prepared<{ readonly input: I; readonly keys: ReadonlyArray<string> }>
}

/**
 * A read: one statement in one READ ONLY transaction. Needs QueryDb. `R` names the roles that may run it. `decode`
 * reads every row into the output: the row itself for cardinality `One` (exactly one row, else a defect), the rows
 * in result-key order for `Many`.
 */
export interface Read<I, O, R extends string> {
	readonly tag: "Read"
	readonly name: string
	readonly roles: ReadonlyArray<R>
	readonly prepared: Prepared<I>
	readonly cardinality: Cardinality
	readonly decode: (rows: ReadonlyArray<Cells>) => O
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
 * `last` and `before` answer rows in descending key order; the runtime reverses them.
 */
export type PageForm<I> =
	| {
			readonly tag: "Keyset"
			readonly first: Prepared<PageCall<I>>
			readonly after: Prepared<PageCall<I>>
	  }
	| {
			readonly tag: "Bidirectional"
			readonly first: Prepared<PageCall<I>>
			readonly after: Prepared<PageCall<I>>
			readonly last: Prepared<PageCall<I>>
			readonly before: Prepared<PageCall<I>>
	  }
	| {
			/**
			 * A seek on a dense position column (`position >= $n`, then `size + 1`, after the input's parameters), never
			 * OFFSET: `First` binds the first position, `After c` the position the cursor names.
			 */
			readonly tag: "Positioned"
			readonly at: Prepared<PageCall<I>>
	  }

/** A keyset page. Needs QueryDb. */
export interface Page<I, Row, F extends PageFormTag, R extends string> {
	readonly tag: "Page"
	readonly name: string
	readonly roles: ReadonlyArray<R>
	readonly form: Extract<PageForm<I>, { readonly tag: F }>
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
 * A write: one call of its installed SECURITY DEFINER function (`SELECT * FROM "__grizzle_<root>".w_…(…)`), owned by
 * the role's writer role. Its locks, strata, maintenance, constraint checks and per-statement advice are the
 * function's; its one row is the read-back, a content-addressed composite. Needs QueryDb.
 */
export interface Write<I, O, K extends string, R extends string> {
	readonly tag: "Write"
	readonly name: string
	readonly roles: ReadonlyArray<R>
	/** Each role's call: each role's writer role owns its own function, with that role's row security. */
	readonly calls: RoleCalls<I, R>
	/** The outcome, from the call's rows. */
	readonly outcome: (rows: ReadonlyArray<Cells>) => O
	readonly refusals: ReadonlyArray<Refusal<I, K>>
}

/** The calls of a write or apply function, keyed by role: a role a program names without a call cannot be written. */
export type RoleCalls<I, R extends string> = { readonly [Name in R]: Prepared<I> }

/** A load: COPY into each staging table, then one call of its apply function (`a_…`), in one transaction. */
export interface Load<I, O, K extends string, R extends string> {
	readonly tag: "Load"
	readonly name: string
	readonly roles: ReadonlyArray<R>
	readonly stagingTables: NonEmpty<StagingTable<I>>
	/** Each role's apply call. */
	readonly calls: RoleCalls<I, R>
	readonly outcome: (rows: ReadonlyArray<Cells>) => O
	readonly refusals: ReadonlyArray<Refusal<I, K>>
}

/** A live read: a keyed snapshot handed over to the installation's replication stream. Needs a live leader. */
export interface Watch<I, Row, R extends string> {
	readonly tag: "Watch"
	readonly name: string
	readonly roles: ReadonlyArray<R>
	/**
	 * One READ COMMITTED statement answering the watch's rows in result-key order, one row a row, read whole again
	 * when the leader invalidates every key (live/handoff.ts Everything).
	 */
	readonly snapshot: Prepared<I>
	/** A row from its fields' texts (a row `snapshot` or `refresh` answers). */
	readonly decode: (cells: Cells) => Row
	/** A row's key text: `R.wire.recordLiteral` of its key columns' texts. */
	readonly keyOf: (row: Row) => string
	readonly live: LiveSpec<I>
}

/**
 * The fence. The prologue checks the binding's contract and raises `sqlstate` (GZ001) with `constraint`
 * (`grizzle_fence`) on a mismatch; on that, and on a catalog-drift SQLSTATE, the runtime discards the client and runs
 * `diagnose($1 contract)` once on a fresh one, whose one `text` column names the StaleReason.
 */
export interface Fence {
	readonly sqlstate: string
	readonly constraint: string
	readonly diagnose: Statement
}

/**
 * The advice a prepared statement's prologue sets (`$4`), as its verifier case binds it: `Advised` with its whole
 * pg_plan_advice text for a statement that plans a choice, `Unadvised` for one that plans none.
 */
export type CaseAdvice =
	| { readonly tag: "Advised"; readonly text: string }
	| { readonly tag: "Unadvised" }

/**
 * A verdict on one statement's plan as its calls run it (VerifyCase). The plan's shape is decided against the plan the
 * compiler chose; the advice by pg_plan_advice's own feedback on each item it was supplied (EXPLAIN's "Supplied Plan
 * Advice"), never by the shape. Under mode Off nothing applies advice, so the shape alone decides: Agrees or Differs.
 * Under On a case's verdict is one of:
 * - `Matched`: advice supplied, every item reported "matched" and nothing else (not inapplicable, conflicting or
 *   failed), and the plan agrees; `applied` holds the items, at least one: Matched exists only for advice applied.
 * - `NotMatched`: the advice applied, but the plan departs from the compiler's (`detail`, the first departure).
 * - `AdviceUnsupplied`: no advice reached the planner: the statement carries none (`Unadvised`), or pg_plan_advice reported
 *   none supplied (`Unreported`).
 * - `AdviceInapplicable`: some item was not applied as written; `items` are those items with their feedback.
 * And in either mode, before any plan is read: `SettingsDiffer`, the lease did not plan as the program call (its role,
 * `plan_cache_mode` or advice, `detail` naming which), and `PermissionDenied`, the case's role may not read what the
 * statement reads (42501, the server's message).
 */
export type PlanVerdict =
	| { readonly tag: "Agrees" }
	| { readonly tag: "Differs"; readonly detail: string }
	| { readonly tag: "Matched"; readonly applied: readonly [string, ...Array<string>] }
	| { readonly tag: "NotMatched"; readonly detail: string }
	| { readonly tag: "AdviceUnsupplied"; readonly reason: "Unadvised" | "Unreported" }
	| { readonly tag: "AdviceInapplicable"; readonly items: readonly [string, ...Array<string>] }
	| { readonly tag: "SettingsDiffer"; readonly detail: string }
	| { readonly tag: "PermissionDenied"; readonly detail: string }

/** Whether a lease plans as a case's program call: its binding read (kit.ts bindingRead) answered as the case binds it. */
export type Binding =
	| { readonly tag: "Bound" }
	| { readonly tag: "SettingsDiffer"; readonly detail: string }

/**
 * One prepared statement as the elected verifier plans it, bound once (kit.ts verifyCase, from the generated module's
 * `R.kit.verifyCase({ statement, role, advice, prepare, explain, expected })`): the statement's name, the content
 * address of its text, advice, parameters and columns (its fingerprint); the read role its calls run as; the advice
 * their prologue sets; its PREPARE under a `v_` name of the same text and parameter types; and the EXPLAIN of its
 * EXECUTE with typed dummies. The runtime plans it inside the login's own prologue run with `role` and `advice`, reads
 * the lease's settings with `bound`, and decides EXPLAIN (FORMAT JSON)'s document, the text the server sent, with
 * `verdictOf`, against this case's own advice and expected plan.
 */
export interface VerifyCase {
	readonly statement: string
	readonly role: string
	readonly advice: CaseAdvice
	readonly prepare: string
	readonly explain: string
	readonly bound: (row: Cells) => Binding
	readonly verdictOf: (mode: PlanAdviceMode, plan: string) => PlanVerdict
}

/**
 * A role: its name, the PostgreSQL role its calls run as (`SET ROLE` in the prologue; NOLOGIN, granted to the login),
 * the decoder of its typed claims from a verified Clerk token's payload, and the claims' canonical JSON, which the
 * prologue puts in `grizzle_r.claims` for the role's policies.
 */
export interface Role<Name extends string, C> {
	readonly name: Name
	readonly dbRole: string
	readonly claims: (payload: JsonObject) => Encoded<C>
	readonly json: (claims: C) => string
}

/** Who a call runs as: a role and its claims' JSON. Made only by `principal` (run.ts) from a role and typed claims. */
export interface Principal<Name extends string> {
	readonly role: Name
	readonly dbRole: string
	readonly claims: string
}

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
	/**
	 * Every refinement CHECK an input can break, by constraint name, and the refinement type (domain) it belongs to: each
	 * domain's own constraint and each table CHECK that backs it on a column.
	 */
	readonly domains: ReadonlyArray<{ readonly constraint: string; readonly domain: string }>
	/**
	 * The one SELECT after `BEGIN` of every call: `$1` the role to `SET ROLE` to, `$2` the remaining deadline in whole
	 * milliseconds (at least 1) for `statement_timeout` and `lock_timeout`, `$3` the claims'
	 * JSON for `grizzle_r.claims`, `$4` the statement's advice, `$5` the contract id the fence checks.
	 */
	readonly prologue: Statement
	/**
	 * The Hyperdrive cache probe: `read` answers one cacheable row of a counter, `bump` changes it. Run read, bump, read
	 * once per isolate: the same answer twice means the binding caches reads, which grizzle refuses.
	 */
	readonly cacheProbe: { readonly read: Statement; readonly bump: Statement }
	/** One row of the handshake's facts (docs/generated-module.md section 5.5), run once per pool or isolate. */
	readonly handshake: Statement
	/** The binding's lease: `lease_binding($1 deployment, $2 fingerprint)`, renewed when a quarter of `ttlMillis` passed. */
	readonly lease: { readonly statement: Statement; readonly ttlMillis: number }
	/** The installation's logical replication slot and the publication of every relation a watch reads. */
	readonly live: { readonly slot: string; readonly publication: string }
	readonly verifier: {
		/** The transaction's advisory lock key (a decimal int8) that elects one verifier per installation. */
		readonly lockKey: string
		/** Stores one verdict: `record_plan_verdict($1 mode, $2 statement, $3 verdict tag, $4 notes text[])`. */
		readonly record: Statement
		readonly cases: ReadonlyArray<VerifyCase>
	}
	readonly roles: Roles
}
