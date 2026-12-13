/**
 * Desc: the description of one installation, the one input of grizzle's engine and the contract between the two APIs
 * (TypeScript, Idris) and the engine. docs/desc.md is its normative specification; these types are that
 * specification's TypeScript form, member for member. Nothing here is optional and nothing is null: every absence is
 * an arm of a sum that names it (`{ kind: "none" }`), or an empty array where an array may be empty. Desc itself holds
 * no span, path or module, so one schema written in TypeScript and in Idris is one text and one digest; where each
 * node was built rides beside it (CompileInput's SpanTable).
 *
 * Arrays are of two kinds, which docs/desc.md "Sets and sequences" lists member by member: sets, which the canonical
 * form sorts by each element's canonical text and holds without duplicates, and sequences, whose order is
 * meaning (a key's fields, a rule's matches, a call's arguments). A NonEmpty array holds at least one element.
 */

/** The format's name and version. A change to any shape below is a new version, stated in docs/desc.md. */
export const descFormat = "grizzle.desc"
export const descVersion = 1

export type NonEmpty<T> = readonly [T, ...Array<T>]

/**
 * The compile input `grizzle generate` hands the engine for one installation: the semantic Desc, which alone is hashed
 * and snapshotted, and two sidecars, never hashed: where each spanned node of `desc` was built (SpanTable), and which
 * schema module exports each declaration (EmitMap). Its canonical JSON text is the wire form (docs/desc.md section 1).
 */
export interface CompileInput {
	readonly format: typeof descFormat
	readonly version: typeof descVersion
	readonly desc: Desc
	readonly spans: SpanTable
	readonly emit: EmitMap
}

/**
 * The spans of `desc`'s spanned nodes: `files`, every file a span names (a set), and `spans`, one per spanned node by
 * its preorder index (the index of its `{` among every object's in `desc`'s canonical text), in that order.
 */
export interface SpanTable {
	readonly files: ReadonlyArray<string>
	readonly spans: ReadonlyArray<NodeSpan>
}

/** Where one node was built: its preorder index, its file's index in `files`, and a 1-based line and column. */
export interface NodeSpan {
	readonly node: number
	readonly file: number
	readonly line: number
	readonly column: number
}

/** Which module exports each exported declaration, by its kind and name (a set). */
export interface EmitMap {
	readonly exports: ReadonlyArray<Export>
}

export interface Export {
	readonly kind: DeclKind
	readonly name: string
	/** The schema module, by its path from the project root. */
	readonly module: string
	/** The export's identifier in that module. */
	readonly export: string
}

export const declKinds = [
	"schema",
	"domain",
	"roster",
	"variant",
	"relation",
	"lockGroup",
	"function",
	"claims",
	"query",
	"write",
	"role",
	"login",
	"endpoint",
	"flow"
] as const
export type DeclKind = (typeof declKinds)[number]

/** One installation: its root schema and every layer below it, root last. Hashed: no span, no path, no module. */
export interface Desc {
	readonly root: string
	readonly schemas: NonEmpty<Schema>
}

export interface Schema {
	readonly name: string
	/** The layers this one extends, by name: none for a root layer. A set. */
	readonly bases: ReadonlyArray<string>
	readonly domains: ReadonlyArray<Domain>
	readonly rosters: ReadonlyArray<Roster>
	readonly variants: ReadonlyArray<Variant>
	readonly relations: ReadonlyArray<Relation>
	readonly constraints: ReadonlyArray<Constraint>
	readonly lockGroups: ReadonlyArray<LockGroup>
	readonly functions: ReadonlyArray<Fn>
	readonly claims: ReadonlyArray<Claims>
	readonly policies: ReadonlyArray<Policy>
	readonly queries: ReadonlyArray<Query>
	readonly writes: ReadonlyArray<Write>
	readonly roles: ReadonlyArray<Role>
	readonly logins: ReadonlyArray<Login>
	readonly endpoints: ReadonlyArray<Endpoint>
	readonly flows: ReadonlyArray<Flow>
}

// ---------------------------------------------------------------------------------------------------------------------
// Types

/** The types a field, a parameter or a literal has. Named types (domain, variant, roster, set) refer by name. */
export type Type =
	| { readonly kind: ScalarKind }
	| { readonly kind: "numeric"; readonly precision: NumericPrecision }
	| { readonly kind: "text"; readonly patterns: ReadonlyArray<string>; readonly bytes: ByteBound }
	| { readonly kind: "range"; readonly endpoint: Type }
	| { readonly kind: "vector"; readonly dimensions: number }
	| { readonly kind: "search"; readonly configuration: SearchConfiguration }
	| { readonly kind: "domain"; readonly name: string }
	| { readonly kind: "variant"; readonly name: string }
	| { readonly kind: "roster"; readonly name: string; readonly only: RosterSubset }
	| { readonly kind: "set"; readonly roster: string }

export const scalarKinds = [
	"bool",
	"int2",
	"int4",
	"int8",
	"natural",
	"float4",
	"float8",
	"money",
	"date",
	"instant",
	"uuid",
	"bytea",
	"sha256",
	"inet",
	"cidr"
] as const
export type ScalarKind = (typeof scalarKinds)[number]

/** numeric with no typmod, holding every numeric value, or numeric(precision, scale). */
export type NumericPrecision =
	| { readonly kind: "any" }
	| { readonly kind: "fixed"; readonly precision: number; readonly scale: number }

/** The most UTF-8 bytes a text holds: none but its patterns', or a stated bound. */
export type ByteBound =
	| { readonly kind: "unbounded" }
	| { readonly kind: "atMost"; readonly bytes: number }

export const searchConfigurations = ["simple", "english"] as const
export type SearchConfiguration = (typeof searchConfigurations)[number]

/** Which handles of a roster a value is one of: every handle, or the listed ones (a set). */
export type RosterSubset =
	| { readonly kind: "every" }
	| { readonly kind: "some"; readonly handles: NonEmpty<string> }

export interface Column {
	readonly name: string
	readonly type: Type
}

/** A check on a value: none, or a predicate whose leaves read the checked value (`value`) or its fields (`field`). */
export type Check = { readonly kind: "none" } | { readonly kind: "check"; readonly predicate: Expr }

export interface Domain {
	readonly name: string
	readonly base: Type
	readonly check: Check
}

/** A closed set of handles: in declared order (their comparison order), or unordered (a set, sorted). */
export interface Roster {
	readonly name: string
	readonly order: "declared" | "unordered"
	readonly handles: NonEmpty<string>
}

/** A typed sum: its arms, each tagged by a handle (the variant's own roster, in arm order), with its fields. */
export interface Variant {
	readonly name: string
	readonly arms: NonEmpty<VariantArm>
}

export interface VariantArm {
	readonly handle: string
	readonly fields: ReadonlyArray<Column>
	readonly check: Check
}

// ---------------------------------------------------------------------------------------------------------------------
// Relations

/**
 * A relation, base or derived alike: one concept, with its heading and its key. Its definition is Written (rows its
 * callers write: its fields, each with how it is written, and whether it is insert-only or updatable within a lock
 * group) or a Query (its rows are the query's: a derived relation, or a constant one, whose body is a `values` stage).
 * Whether a Query relation is computed, stored and maintained incrementally, or elided is the engine's decision with
 * evidence, never the author's; keys beyond `key` are `unique` constraints.
 */
export interface Relation {
	readonly name: string
	readonly key: NonEmpty<string>
	readonly definition: Definition
}

export type Definition =
	| { readonly kind: "written"; readonly mutability: Mutability; readonly fields: NonEmpty<Field> }
	| { readonly kind: "query"; readonly heading: NonEmpty<Column>; readonly body: Stage }

/** An insert-only table, or a table updatable within its lock group (whose key its primary key leads with). */
export type Mutability =
	| { readonly kind: "insertOnly" }
	| { readonly kind: "updatable"; readonly lockGroup: string }

export interface Field {
	readonly name: string
	readonly type: Type
	readonly writing: Writing
}

/**
 * How a field is written: by its caller; by the database at commit (a commit timestamp); generated from the row's
 * own fields; a maintained column (a child set's slot, a hierarchy's interval); a maintained aggregate, from its
 * start value; or a position, stamped one past its group's greatest by the insert that adds its row.
 */
export type Writing =
	| { readonly kind: "caller" }
	| { readonly kind: "commitTimestamp" }
	| { readonly kind: "generated"; readonly expr: Expr }
	| { readonly kind: "maintained" }
	| { readonly kind: "maintainedAggregate"; readonly start: Value }
	| { readonly kind: "position"; readonly order: PositionOrder }

/** How a migration that adds a position numbers the rows it finds: none may share a group, or by a field. */
export type PositionOrder =
	| { readonly kind: "unordered" }
	| { readonly kind: "by"; readonly field: string }

// ---------------------------------------------------------------------------------------------------------------------
// Constraints and lock groups

/** One side of a key or containment: a relation's terms, over its rows that meet every `where` conjunct. */
export interface Side {
	readonly relation: string
	readonly terms: NonEmpty<Term>
	readonly where: ReadonlyArray<Expr>
}

/** A side's term: a field, or a range field read for overlap (a key WITHOUT OVERLAPS). */
export type Term =
	| { readonly kind: "field"; readonly field: string }
	| { readonly kind: "overlap"; readonly field: string }

/** A child set's slots: the owner relation, and the owner's field that counts its members. */
export interface Slots {
	readonly owner: string
	readonly count: string
}

export const monoids = ["count", "sum", "or", "twos", "max", "concat"] as const
export type Monoid = (typeof monoids)[number]

export type Constraint =
	| { readonly kind: "unique"; readonly side: Side }
	| { readonly kind: "contained"; readonly from: Side; readonly to: Side }
	| {
			readonly kind: "check"
			readonly name: string
			readonly relation: string
			readonly predicate: Expr
	  }
	| { readonly kind: "firstWriterWins"; readonly relation: string }
	| { readonly kind: "gaplessCounter"; readonly relation: string; readonly field: string }
	| {
			readonly kind: "childSet"
			readonly order: "ordered" | "counted"
			readonly member: Side
			readonly slots: Slots
	  }
	| {
			readonly kind: "hierarchy"
			readonly member: Side
			readonly slots: Slots
			readonly root: NonEmpty<string>
	  }
	| {
			readonly kind: "maintainedAggregate"
			readonly childSet: Slots
			readonly monoid: Monoid
			readonly step: Side
			readonly end: Side
	  }

/**
 * A lock group: the rows of every table whose primary key leads with `key`'s fields, guarded by one advisory lock per
 * key value. A table is updatable only within one (Mutability `updatable`).
 */
export interface LockGroup {
	readonly name: string
	readonly key: NonEmpty<Column>
	readonly firstInsert: "writeOnce" | "any"
	readonly locking: "keyed" | "bulk"
}

/** A declared PostgreSQL function: its typed signature, volatility and body, the author's trusted text. */
export interface Fn {
	readonly name: string
	readonly args: ReadonlyArray<Column>
	readonly returns:
		| { readonly kind: "scalar"; readonly type: Type }
		| { readonly kind: "rows"; readonly heading: NonEmpty<Column> }
	readonly language: "sql" | "plpgsql"
	readonly volatility: "immutable" | "stable" | "volatile"
	readonly body: string
}

// ---------------------------------------------------------------------------------------------------------------------
// Expressions

/** A value as written: typed by its context (text, integer, decimal, boolean), or by its stated type and text. */
export type Value =
	| { readonly kind: "text"; readonly text: string }
	| { readonly kind: "integer"; readonly integer: string }
	| { readonly kind: "decimal"; readonly decimal: string }
	| { readonly kind: "boolean"; readonly boolean: boolean }
	| { readonly kind: "typed"; readonly type: Type; readonly text: string }

export const compareOps = ["eq", "ne", "lt", "le", "gt", "ge"] as const
export type CompareOp = (typeof compareOps)[number]

/** The scalar catalogue: each a function of PostgreSQL's or grizzle's, typed by the engine's registry. */
export const computeFns = [
	"add",
	"sub",
	"mul",
	"div",
	"mod",
	"neg",
	"quot",
	"abs",
	"sign",
	"round",
	"trunc",
	"ceil",
	"floor",
	"gcd",
	"lcm",
	"power",
	"sqrt",
	"least",
	"greatest",
	"widthBucket",
	"minScale",
	"lower",
	"upper",
	"width",
	"charLength",
	"octetLength",
	"utf16Length",
	"concat",
	"startsWith",
	"endsWith",
	"contains",
	"matches",
	"translate",
	"lowerAscii",
	"lowercase",
	"collapse",
	"resolveReference",
	"cutBefore",
	"cutFrom",
	"trim",
	"replace",
	"isXsdPattern",
	"parseFloat8",
	"parseNumeric",
	"sha256",
	"utf8Text",
	"fromBase64",
	"floatBits",
	"cosineDistance",
	"textDocument",
	"websearchMatches",
	"plainMatches",
	"websearchRank",
	"plainRank",
	"websearchRankCd",
	"plainRankCd",
	"union",
	"intersection",
	"difference",
	"cardinality",
	"subset",
	"disjoint",
	"singleton",
	"netWithin",
	"netStrictlyWithin",
	"netContains",
	"netStrictlyContains",
	"netOverlaps",
	"wall",
	"epochDay",
	"dateOfEpochDay",
	"pointIn",
	"allen"
] as const
export type ComputeFn = (typeof computeFns)[number]

/**
 * A term or predicate. Leaves name what a context binds: `column`, a field of a rule's match by its index; `parent`,
 * a column of the enclosing query's result (inside an attachment); `param`, a query's or write's parameter; `claim`, a
 * claim of the caller's token; `value` and `field`, the checked value and its relation's fields (checks, generated
 * fields, sides); `row`, a field of the row a write member writes; `input` and `output`, a den step's payloads.
 */
export type Expr =
	| { readonly kind: "column"; readonly match: number; readonly field: string }
	| { readonly kind: "parent"; readonly column: string }
	| { readonly kind: "param"; readonly name: string }
	| { readonly kind: "claim"; readonly claims: string; readonly field: string }
	| { readonly kind: "value" }
	| { readonly kind: "field"; readonly field: string }
	| { readonly kind: "row"; readonly field: string }
	| { readonly kind: "input"; readonly field: string }
	| { readonly kind: "output"; readonly field: string }
	| { readonly kind: "literal"; readonly value: Value }
	| { readonly kind: "compute"; readonly fn: ComputeFn; readonly args: ReadonlyArray<Expr> }
	| { readonly kind: "compare"; readonly op: CompareOp; readonly left: Expr; readonly right: Expr }
	| { readonly kind: "and"; readonly args: NonEmpty<Expr> }
	| { readonly kind: "or"; readonly args: NonEmpty<Expr> }
	| { readonly kind: "not"; readonly arg: Expr }
	| { readonly kind: "cond"; readonly pred: Expr; readonly then: Expr; readonly else: Expr }
	| { readonly kind: "between"; readonly arg: Expr; readonly low: Expr; readonly high: Expr }
	| { readonly kind: "in"; readonly arg: Expr; readonly values: NonEmpty<Value> }
	| { readonly kind: "cast"; readonly to: Type; readonly arg: Expr }
	| { readonly kind: "exists"; readonly source: Source; readonly bindings: ReadonlyArray<Binding> }
	| { readonly kind: "absent"; readonly source: Source; readonly bindings: ReadonlyArray<Binding> }
	| { readonly kind: "call"; readonly function: string; readonly args: ReadonlyArray<Argument> }
	| {
			readonly kind: "constantAt"
			readonly relation: string
			readonly field: string
			readonly key: NonEmpty<Expr>
	  }
	| { readonly kind: "constantHas"; readonly relation: string; readonly key: NonEmpty<Expr> }
	| { readonly kind: "variantTag"; readonly arg: Expr }
	| {
			readonly kind: "variantField"
			readonly arg: Expr
			readonly handle: string
			readonly field: string
	  }
	| {
			readonly kind: "variantMake"
			readonly variant: string
			readonly handle: string
			readonly fields: ReadonlyArray<Argument>
	  }
	| { readonly kind: "cases"; readonly subject: Expr; readonly arms: NonEmpty<CaseArm> }

/** A field of a source equated to a term. A set, by field. */
export interface Binding {
	readonly field: string
	readonly value: Expr
}

/** A named argument of a call or a field of a made value. A set, by name. */
export interface Argument {
	readonly name: string
	readonly value: Expr
}

export interface CaseArm {
	readonly handle: string
	readonly value: Expr
}

// ---------------------------------------------------------------------------------------------------------------------
// Queries

export type ParamType =
	| { readonly kind: "scalar"; readonly type: Type }
	| { readonly kind: "rows"; readonly heading: NonEmpty<Column> }
	| { readonly kind: "pattern" }

export interface Param {
	readonly name: string
	readonly type: ParamType
}

/** What a match reads: a relation, a named query with its parameters bound, a rows parameter, the recursion's own rows, or a function's rows. */
export type Source =
	| { readonly kind: "relation"; readonly name: string }
	| { readonly kind: "query"; readonly name: string; readonly bind: ReadonlyArray<Argument> }
	| { readonly kind: "rowsParam"; readonly name: string }
	| { readonly kind: "self" }
	| { readonly kind: "call"; readonly function: string; readonly args: ReadonlyArray<Argument> }

export interface Match {
	readonly source: Source
	readonly bindings: ReadonlyArray<Binding>
}

export const aggregateFns = ["sum", "mean", "min", "max"] as const
export type AggregateFn = (typeof aggregateFns)[number]

/** A result column's value: a term (a group key where the rule aggregates), or an aggregate over the rule's rows. */
export type Head =
	| { readonly kind: "term"; readonly value: Expr }
	| { readonly kind: "count" }
	| { readonly kind: "aggregate"; readonly fn: AggregateFn; readonly arg: Expr }

export interface HeadColumn {
	readonly name: string
	readonly head: Head
}

/** One rule: its matches (a sequence; `column` leaves index it), its filter conjuncts, and its result columns (a set). */
export interface Rule {
	readonly matches: ReadonlyArray<Match>
	readonly where: ReadonlyArray<Expr>
	readonly head: NonEmpty<HeadColumn>
}

export type Count =
	| { readonly kind: "literal"; readonly count: number }
	| { readonly kind: "param"; readonly name: string }

export interface Ordering {
	readonly column: string
	readonly direction: "asc" | "desc"
}

/**
 * A query's body, innermost stage first: rules (a union of their arms), a recursion, or fixed rows (`values`, a set,
 * each row a value per column in `heading`'s order); then attachments, order, take, nearest, page.
 */
export type Stage =
	| { readonly kind: "rules"; readonly arms: NonEmpty<Rule> }
	| {
			readonly kind: "values"
			readonly heading: NonEmpty<Column>
			readonly rows: ReadonlyArray<ReadonlyArray<Value>>
	  }
	| {
			readonly kind: "recursive"
			readonly row: NonEmpty<Column>
			readonly base: NonEmpty<Rule>
			readonly step: NonEmpty<Rule>
	  }
	| {
			readonly kind: "attach"
			readonly input: Stage
			readonly name: string
			readonly cardinality: "many" | "one"
			readonly child: Stage
	  }
	| { readonly kind: "order"; readonly input: Stage; readonly by: NonEmpty<Ordering> }
	| { readonly kind: "take"; readonly input: Stage; readonly count: Count }
	| {
			readonly kind: "nearest"
			readonly input: Stage
			readonly by: string
			readonly count: Count
	  }
	| {
			readonly kind: "page"
			readonly input: Stage
			readonly by: NonEmpty<Ordering>
			readonly form: "keyset" | "bidirectional" | "positioned"
	  }

/** A read: `many` rows, or exactly `one` (a call that finds none is refused NotFound unless the engine proves one exists). */
export interface Query {
	readonly name: string
	readonly cardinality: "many" | "one"
	readonly params: ReadonlyArray<Param>
	readonly body: Stage
}

// ---------------------------------------------------------------------------------------------------------------------
// Writes

/** A member's rows: a rows parameter of the write, or a query's rows. */
export type Rows =
	| { readonly kind: "param"; readonly name: string }
	| { readonly kind: "query"; readonly body: Stage }

export type WriteOp = "insert" | "put" | "update" | "delete"

/**
 * One effect of a write: its operation on a relation, its rows, and its guards over each `row` (the call is refused
 * unless every guard holds of every row). A write's members are a set: the engine orders their statements inside
 * the write's one function, and refuses two members that touch one relation's key.
 */
export interface Member {
	readonly op: WriteOp
	readonly relation: string
	readonly rows: Rows
	readonly guards: ReadonlyArray<Expr>
}

export interface ReadBack {
	readonly name: string
	readonly body: Stage
}

/**
 * A write: one program, installed as one SECURITY DEFINER function and called once (`call`), or loaded through its
 * staging tables and one apply call (`load`). Its parameters, members and read-backs are sets.
 */
export interface Write {
	readonly name: string
	readonly mode: "call" | "load"
	readonly params: ReadonlyArray<Param>
	readonly members: NonEmpty<Member>
	readonly reads: ReadonlyArray<ReadBack>
}

// ---------------------------------------------------------------------------------------------------------------------
// Access

/** Where a claims record's facts come from: a verified Clerk token (its top level, or one claim's object), or the server's attestation. */
export type ClaimsSource =
	| {
			readonly kind: "token"
			readonly at:
				| { readonly kind: "topLevel" }
				| { readonly kind: "claim"; readonly claim: string }
	  }
	| { readonly kind: "attested" }

/** A principal's typed claims: one row, its fields typed. `claim` leaves read them by field name. */
export interface Claims {
	readonly name: string
	readonly fields: NonEmpty<Column>
	readonly source: ClaimsSource
}

/** An operation a policy admits on a relation; `update` names the columns it may change (a set). */
export type Op =
	| { readonly kind: "read" }
	| { readonly kind: "insert" }
	| { readonly kind: "update"; readonly columns: NonEmpty<string> }
	| { readonly kind: "delete" }

/**
 * A policy: for one role, relation and operation, the rows the operation may reach: every row, or those meeting
 * `predicate`, whose leaves read the row (`field`) and the role's claims (`claim`), joining by `exists`. A
 * (role, relation, operation) no policy names is no access. A set, by role, relation and operation.
 */
export interface Policy {
	readonly role: string
	readonly relation: string
	readonly op: Op
	readonly rows: { readonly kind: "all" } | { readonly kind: "where"; readonly predicate: Expr }
}

/**
 * A group role: the claims its callers bring (none for an anonymous role), its policies (in Schema.policies), and
 * the programs it may call, each proved inside its policies. Sets.
 */
export interface Role {
	readonly name: string
	readonly claims:
		| { readonly kind: "anonymous" }
		| { readonly kind: "token"; readonly claims: string }
	readonly reads: ReadonlyArray<string>
	readonly writes: ReadonlyArray<string>
}

/** A login role: the group roles it is granted (a set), its most connections, and its calls' deadline. */
export interface Login {
	readonly name: string
	readonly roles: NonEmpty<string>
	readonly connections: number
	readonly slaMillis: number
}

// ---------------------------------------------------------------------------------------------------------------------
// Endpoints

export type Endpoint =
	| {
			readonly kind: "mcp"
			readonly name: string
			readonly login: string
			readonly role: string
			readonly description: string
			readonly tools: NonEmpty<Tool>
			readonly resources: ReadonlyArray<Resource>
	  }
	| {
			readonly kind: "http"
			readonly name: string
			readonly login: string
			readonly role: string
			readonly routes: NonEmpty<Route>
	  }

/** An MCP tool: a program of the endpoint's role, and the view it shows (an MCP App resource), or none. A set, by program. */
export interface Tool {
	readonly program: string
	readonly ui:
		| { readonly kind: "none" }
		| { readonly kind: "app"; readonly resource: string; readonly visibility: Visibility }
		| { readonly kind: "viewless"; readonly visibility: Visibility }
}

/** Who may call a tool: the model, the views, or both. */
export type Visibility = "model" | "app" | "both"

/** An MCP resource: a text, or an MCP App view (SEP-1865), its HTML document and its content security policy. */
export type Resource =
	| { readonly kind: "text"; readonly name: string; readonly text: string }
	| {
			readonly kind: "app"
			readonly name: string
			readonly html: string
			readonly csp: Csp
			readonly border: "prefers" | "none"
	  }

/** An app's CSP: each list a set of origins. */
export interface Csp {
	readonly connect: ReadonlyArray<string>
	readonly resource: ReadonlyArray<string>
	readonly frame: ReadonlyArray<string>
	readonly baseUri: ReadonlyArray<string>
}

/** An HTTP route: its method and path, and the program it calls. A set, by method and path. */
export interface Route {
	readonly method: "GET" | "POST"
	readonly path: string
	readonly program: string
}

// ---------------------------------------------------------------------------------------------------------------------
// den flows

/** A step's or scope's payload: a heading, or a variant by name. */
export type Payload =
	| { readonly kind: "heading"; readonly heading: NonEmpty<Column> }
	| { readonly kind: "variant"; readonly name: string }

export type Retry =
	| { readonly kind: "untilSettled" }
	| { readonly kind: "attempts"; readonly attempts: number }

/** A spawned step: its kind and its input, a term per input field over the spawning context's `input`/`output`. */
export interface Spawn {
	readonly step: string
	readonly input: NonEmpty<Argument>
}

/** What an edge spawns from a finished step: always the same spawns, or per arm of a variant output. */
export type Spawns =
	| { readonly kind: "always"; readonly spawns: ReadonlyArray<Spawn> }
	| {
			readonly kind: "byArm"
			readonly arms: NonEmpty<{ readonly handle: string; readonly spawns: ReadonlyArray<Spawn> }>
	  }

export interface Step {
	readonly name: string
	readonly input: NonEmpty<Column>
	readonly output: Payload
	readonly retry: Retry
}

export interface Scope {
	readonly name: string
	readonly input: NonEmpty<Column>
	readonly start: ReadonlyArray<Spawn>
	readonly finish: "all"
}

export type Trigger =
	| { readonly kind: "schedule"; readonly cron: string }
	| { readonly kind: "call" }

export interface Root {
	readonly name: string
	readonly trigger: Trigger
	readonly start: ReadonlyArray<Spawn>
}

export interface Edge {
	readonly from: string
	readonly to: string
	readonly spawns: Spawns
}

/** A den flow: its step, scope and root kinds (sets, by name) and its edges (a set, by span-free text). */
export interface Flow {
	readonly name: string
	readonly steps: ReadonlyArray<Step>
	readonly scopes: ReadonlyArray<Scope>
	readonly roots: ReadonlyArray<Root>
	readonly edges: ReadonlyArray<Edge>
}
