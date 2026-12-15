/**
 * The generated-module contract, as types: what a `<m>.schema.g.js` exports and what this runtime reads of it.
 * Normative together with docs/generated-module.md. The Idris compiler's `Grizzle.Program` is the data half of these
 * types (every member that is not a function); `Grizzle.Emit.Codecs` prints the function half (encoders, decoders)
 * from the wire types the data names. The runtime reads nothing of a generated module beyond these types.
 *
 * Every member is present: no optional member, no `undefined`, no `null`. Every closed choice is a tagged union whose
 * arms carry their own fields. A generated value is a frozen object literal.
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import type { JsonObject } from "@bjornpagen/grizzle-text/json"
=======
import type { Json, JsonObject } from "@bjornpagen/grizzle-text/json"
import type { RefusalKeys } from "#run/errors.ts"
import type { RefusalSqlState, SqlStateCode } from "#run/sqlstate.ts"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import type { Json, JsonObject } from "@bjornpagen/grizzle-text/json"
import type { RefusalKeys } from "#run/errors.ts"
import type { RefusalSqlState, SqlStateCode } from "#run/sqlstate.ts"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import type { Json, JsonObject } from "@bjornpagen/grizzle-text/json"
import type { RefusalKeys } from "#run/errors.ts"
import type { RefusalSqlState, SqlStateCode } from "#run/sqlstate.ts"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import type { Json, JsonObject } from "@bjornpagen/grizzle-text/json"
import type { RefusalKeys } from "#run/errors.ts"
import type { RefusalSqlState, SqlStateCode } from "#run/sqlstate.ts"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** A list of at least one. */
export type NonEmpty<A> = readonly [A, ...ReadonlyArray<A>]

/** A read's cardinality: exactly one row, or any number in result-key order. */
export type Cardinality = "One" | "Many"

/** Why the installation does not serve this binding, as the fence's diagnosis reports it. */
export type StaleReason = "Behind" | "Migrating" | "Migrated" | "Incompatible"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export type Violating<I> =
	| { readonly tag: "Detail"; readonly decode: (detail: string) => ReadonlyArray<string> }
	| {
			readonly tag: "Read"
			readonly prepared: Prepared<I>
			readonly decode: (cells: Cells) => string
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export type Violating<I, Key> =
	| { readonly tag: "Detail"; readonly decode: (detail: string) => ReadonlyArray<Key> }
	| {
			readonly tag: "Read"
			readonly prepared: Prepared<I>
			readonly decode: (cells: Cells) => Key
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
	  }

/**
 * A refusal a write can raise for a constraint its compile left checked, matched by SQLSTATE and constraint name
 * (pg's DatabaseError `code` and `constraint`); `id` is the constraint's id in the schema.
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export interface Refusal<I, K extends string> {
	readonly sqlstate: string
	readonly constraint: string
	readonly id: K
	readonly violating: Violating<I>
}

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
/** A staging table a load fills by `COPY ... FROM STDIN (FORMAT binary)` before its apply call. */
export interface StagingTable<I> {
	/** The COPY statement: the staging table, schema-qualified, and its payload columns in stream order. */
	readonly copy: string
	readonly columns: ReadonlyArray<Column>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	/** The PGCOPY binary stream for the input (signature, header, tuples, trailer), in chunks. */
	readonly encode: (input: I) => Encoded<Iterable<Uint8Array>>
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
 * `last` and `before` answer rows in descending key order; the runtime reverses them.
 */
export type PageForm<I> =
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * `last` and `before` answer rows in descending key order; the runtime reverses them. A keyset page's cursor is its
 * edge row's key (`cursorOf`); a positioned page's is the position after its last row, which the runtime counts.
 */
export type PageForm<I, Row> =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	| {
			readonly tag: "Keyset"
			readonly first: Prepared<PageCall<I>>
			readonly after: Prepared<PageCall<I>>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
			readonly cursorOf: (row: Row) => string
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			readonly cursorOf: (row: Row) => string
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			readonly cursorOf: (row: Row) => string
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	  }
	| {
			readonly tag: "Bidirectional"
			readonly first: Prepared<PageCall<I>>
			readonly after: Prepared<PageCall<I>>
			readonly last: Prepared<PageCall<I>>
			readonly before: Prepared<PageCall<I>>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	  }
	| {
			/**
			 * A seek on a dense position column (`position >= $n`, then `size + 1`, after the input's parameters), never
			 * OFFSET: `First` binds the first position, `After c` the position the cursor names.
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			readonly cursorOf: (row: Row) => string
	  }
	| {
			/**
			 * The rows from the one at a position of the page's order (from 0), which its rank index finds, then `size + 1`
			 * (after the input's parameters, the position, then the rows), never OFFSET: `First` reads from position 0,
			 * `After c` from the position the cursor names.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			 */
			readonly tag: "Positioned"
			readonly at: Prepared<PageCall<I>>
	  }

/** A keyset page. Needs QueryDb. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export interface Page<I, Row, F extends PageFormTag, R extends string> {
	readonly tag: "Page"
	readonly name: string
	readonly roles: ReadonlyArray<R>
	readonly form: Extract<PageForm<I>, { readonly tag: F }>
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export interface Page<I, Row, F extends PageFormTag, L extends string, R extends string> {
	readonly tag: "Page"
	readonly name: string
	/** Every login whose principal serves it, at least one: a call runs on its caller's login, one of these. */
	readonly logins: NonEmpty<L>
	readonly roles: ReadonlyArray<R>
	/** Its caller patterns, in input order: a refusal of one names its input (InputRefused). */
	readonly patterns: ReadonlyArray<PatternInput>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	readonly form: Extract<PageForm<I>, { readonly tag: F }>
	readonly gate: Gate
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
	readonly decode: (cells: Cells) => Row
	readonly cursorOf: (row: Row) => string
=======
	readonly form: Extract<PageForm<I, Row>, { readonly tag: F }>
	readonly gate: Gate
	readonly decode: (cells: Cells) => Row
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	readonly form: Extract<PageForm<I, Row>, { readonly tag: F }>
	readonly gate: Gate
	readonly decode: (cells: Cells) => Row
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	readonly form: Extract<PageForm<I, Row>, { readonly tag: F }>
	readonly gate: Gate
	readonly decode: (cells: Cells) => Row
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
}

/** A page answered: its rows in key order and its two edges (a keyset page's `before` is always `End`). */
export interface PageOf<Row> {
	readonly rows: ReadonlyArray<Row>
	readonly before: Edge
	readonly after: Edge
}

/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * A write: one call of its installed SECURITY DEFINER function (`SELECT * FROM "__grizzle_<root>".w_…(…) AS __c`), owned
 * by the role's writer role, in one transaction. Its locks, strata, maintenance, constraint checks, per-statement advice
 * and read-backs are the function's: its one row is its commit mark, then each read-back's columns as arrays. Needs
 * QueryDb.
 */
export interface Write<I, O, Ks extends RefusalKeys, L extends string, R extends string> {
	readonly tag: "Write"
	readonly name: string
	/** Every login whose principal serves it, at least one: a call runs on its caller's login, one of these. */
	readonly logins: NonEmpty<L>
	readonly roles: ReadonlyArray<R>
	/** Its caller patterns, in input order: a refusal of one names its input (InputRefused). */
	readonly patterns: ReadonlyArray<PatternInput>
	/** Each role's call: each role's writer role owns its own function, with that role's row security. */
	readonly calls: RoleCalls<I, R>
	/** The outcome: the call's one row decoded, each read-back's rows read from its arrays (kit.back). */
	readonly outcome: (rows: ReadonlyArray<Cells>) => O
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	/**
	 * Each expected conflict the program answers itself: a unique violation (23505) of `constraint`, the key's name as
	 * the compiler minted it, rolled the call back whole, and the call answers `answer`, one of its outcomes.
	 */
	readonly expected: ReadonlyArray<ExpectedArm<O>>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly refusals: ReadonlyArray<RefusalOf<I, Ks>>
	readonly footprint: LockFootprint<I>
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** An expected conflict of a write: its key's constraint name and the outcome the call answers when it was met. */
export interface ExpectedArm<O> {
	readonly constraint: string
	readonly answer: O
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** The members of an input I that are relation inputs: arrays of its rows. */
export type RowsMember<I> = {
	[K in keyof I & string]: I[K] extends ReadonlyArray<unknown> ? K : never
}[keyof I & string]

/**
 * A write's or load's lock footprint (the compiler's Grizzle.LockTable.Footprint over its relation inputs): `fixed`, the
 * entries one call's transaction takes in the server's shared lock table whatever its relation inputs' sizes, and per
 * relation input the entries each of its rows adds. A call is admitted by it before it is sent, and a batch packed to
 * it (locks.ts); a split read's rows, which no caller knows, the function's lock statement admits itself (GZ005).
 */
export interface LockFootprint<I> {
	readonly fixed: number
	readonly perRow: ReadonlyArray<{ readonly input: RowsMember<I>; readonly entries: number }>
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
}

/** The calls of a write or apply function, keyed by role: a role a program names without a call cannot be written. */
export type RoleCalls<I, R extends string> = { readonly [Name in R]: Prepared<I> }

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * A load's apply call: `SELECT * FROM a__…()`, which binds nothing (its input is the transaction's staged rows) and
 * answers one row per refused document (kit.settled).
 */
export interface ApplyCall {
	readonly statement: Statement
}

/**
 * A load: its documents (each one call's input) COPYed into each staging table, then one call of its apply function
 * (`a__…`), in one transaction, which applies every document the per-call write would apply in document order and
 * refuses the rest, each with its own refusal.
 */
export interface Load<I, Ks extends RefusalKeys, L extends string, R extends string> {
	readonly tag: "Load"
	readonly name: string
	/** Every login whose principal serves it, at least one: a call runs on its caller's login, one of these. */
	readonly logins: NonEmpty<L>
	readonly roles: ReadonlyArray<R>
	/** Its caller patterns, in input order: a refusal of one names its input (InputRefused). */
	readonly patterns: ReadonlyArray<PatternInput>
	readonly stagingTables: NonEmpty<StagingTable<I>>
	/** Each role's apply call: each role's writer role owns its own function. */
	readonly calls: { readonly [Name in R]: ApplyCall }
	/** Each refusal a document can meet, the per-call write's: a refused document's witness is one of them, or a domain's. */
	readonly refusals: ReadonlyArray<RefusalOf<I, Ks>>
	readonly footprint: LockFootprint<I>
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
}

/**
 * The fence. The prologue checks the binding's contract and raises `sqlstate` (GZ001) with `constraint`
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * (`grizzle_fence`) on a mismatch; on that, and on a catalog-drift SQLSTATE, the runtime discards the client and runs
 * `diagnose($1 contract)` once on a fresh one, whose one `text` column names the StaleReason.
 */
export interface Fence {
	readonly sqlstate: string
	readonly constraint: string
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * (`grizzle__fence`) on a mismatch; on that, and on a catalog-drift SQLSTATE, the runtime discards the client and runs
 * `diagnose($1 contract)` once on a fresh one, whose one `text` column names the StaleReason.
 */
export interface Fence {
	readonly sqlstate: typeof SqlStateCode.FenceRefused
	readonly constraint: "grizzle__fence"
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
	readonly diagnose: Statement
}

/** A verdict on one statement's plan, facts by generated code from `EXPLAIN (FORMAT JSON)`'s document. */
export type PlanVerdict =
	| { readonly tag: "Agrees" }
	| { readonly tag: "Differs"; readonly detail: string }
	| { readonly tag: "Matched" }
	| { readonly tag: "NotMatched"; readonly items: ReadonlyArray<string> }

/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * One statement the elected verifier plans: PREPARE (under a `v_` name), then EXPLAIN EXECUTE with typed dummies; the
 * generated `verdictOf` reads `EXPLAIN (FORMAT JSON)`'s document as the text the server sent.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * One statement the elected verifier plans: PREPARE (under a `v_` name), then EXPLAIN EXECUTE with typed dummies, then
 * DEALLOCATE, all in the verifier's one transaction, so no prepared statement of its outlives it on a session a
 * transaction pooler lends to another client; the generated `verdictOf` reads `EXPLAIN (FORMAT JSON)`'s document as
 * the text the server sent.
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
 */
export interface VerifyCase {
	readonly statement: string
	readonly prepare: string
	/** The EXPLAIN text per mode: `PLAN_ADVICE` is an EXPLAIN option only with pg_plan_advice loaded. */
	readonly explain: { readonly [M in PlanAdviceMode]: string }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	/** `DEALLOCATE` of the name `prepare` made. */
	readonly deallocate: string
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	/** `DEALLOCATE` of the name `prepare` made. */
	readonly deallocate: string
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	/** `DEALLOCATE` of the name `prepare` made. */
	readonly deallocate: string
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	/** `DEALLOCATE` of the name `prepare` made. */
	readonly deallocate: string
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly verdictOf: (mode: PlanAdviceMode, plan: string) => PlanVerdict
}

/**
 * A role: its name, the PostgreSQL role its calls run as (`SET ROLE` in the prologue; NOLOGIN, granted to the login),
 * the decoder of its typed claims from a verified Clerk token's payload, and the claims' canonical JSON, which the
 * prologue puts in `grizzle_r.claims` for the role's policies.
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export interface Role<Name extends string, C> {
=======
export interface Role<L extends string, Name extends string, C> {
	/** The login the role is a role of: a principal of it runs only that login's programs. */
	readonly login: L
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
export interface Role<L extends string, Name extends string, C> {
	/** The login the role is a role of: a principal of it runs only that login's programs. */
	readonly login: L
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
export interface Role<L extends string, Name extends string, C> {
	/** The login the role is a role of: a principal of it runs only that login's programs. */
	readonly login: L
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
export interface Role<L extends string, Name extends string, C> {
	/** The login the role is a role of: a principal of it runs only that login's programs. */
	readonly login: L
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly name: Name
	readonly dbRole: string
	readonly claims: (payload: JsonObject) => Encoded<C>
	readonly json: (claims: C) => string
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
}

<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** Who a call runs as: a role and its claims' JSON. Made only by `principal` (run.ts) from a role and typed claims. */
export interface Principal<Name extends string> {
	readonly role: Name
	readonly dbRole: string
	readonly claims: string
}
=======
export type { Principal } from "#run/principal.ts"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	/** Its admission of the programs it serves (R.admittedAll). */
	readonly admission: RoleAdmission
}

export type { Principal } from "#run/principal.ts"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	/**
	 * Every refinement CHECK an input can break, by constraint name, and the refinement type (domain) it belongs to: each
	 * domain's own constraint and each table CHECK that backs it on a column.
	 */
	readonly domains: ReadonlyArray<{ readonly constraint: string; readonly domain: string }>
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	/** PostgreSQL identifies a domain CHECK by its schema, data type and constraint name. */
	readonly domains: ReadonlyArray<{
		readonly schema: string
		readonly domain: string
		readonly constraint: string
	}>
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
	/**
	 * The one SELECT after `BEGIN` of every call: `$1` the role to `SET ROLE` to, `$2` the remaining deadline in whole
	 * milliseconds (at least 1) for `statement_timeout` and `lock_timeout`, `$3` the claims'
	 * JSON for `grizzle_r.claims`, `$4` the statement's advice, `$5` the contract id the fence checks.
	 */
	readonly prologue: Statement
	/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	 * The call gate: `LOCK TABLE <internals>.call_gate IN ACCESS SHARE MODE`, every call transaction's first statement,
	 * sent right after its BEGIN in the same pipeline, so the transaction's snapshot is taken after any retirement of a
	 * contract committed and a just-retired binding is fenced (GZ001) under every isolation.
	 */
	readonly callGate: UtilityStatement
	/**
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
	 * The Hyperdrive cache probe: `read` answers one cacheable row of a counter, `bump` changes it. Run read, bump, read
	 * once per isolate: the same answer twice means the binding caches reads, which grizzle refuses.
	 */
	readonly cacheProbe: { readonly read: Statement; readonly bump: Statement }
	/** One row of the handshake's facts (docs/generated-module.md section 5.5), run once per pool or isolate. */
	readonly handshake: Statement
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	/** The binding's lease: `lease_binding($1 deployment, $2 fingerprint)`, renewed when a quarter of `ttlMillis` passed. */
	readonly lease: { readonly statement: Statement; readonly ttlMillis: number }
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	/**
	 * Registers the binding's lease, `lease_binding($1 deployment, $2 member)` (the login's contract id's bytes), with the handshake: once per session,
	 * answered before its first call. A lease is a row that stands until fenced: it has no lifetime and is never renewed.
	 */
	readonly lease: Statement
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
	readonly verifier: {
		/** The transaction's advisory lock key (a decimal int8) that elects one verifier per installation. */
		readonly lockKey: string
		/** Stores one verdict: `record_plan_verdict($1 mode, $2 statement, $3 verdict tag, $4 notes text[])`. */
		readonly record: Statement
		readonly cases: ReadonlyArray<VerifyCase>
	}
	readonly roles: Roles
}
