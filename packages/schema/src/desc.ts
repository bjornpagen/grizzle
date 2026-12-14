/**
 * The schema description: the description of one installation, the one input of grizzle's engine (`grizzle-compile`)
 * and the contract between the two APIs that write it (this TypeScript API and the Idris API, `grizzle-edsl`) and the
 * engine that reads it (`Grizzle.Desc.Decode.decodeDesc`; `Grizzle.Desc.Encode.encodeDesc` and `descDigest` write it
 * back and hash it). This file is its normative statement: these types, member for member, with shape.ts (which marks
 * every array a set or a sequence, and every NonEmpty one), and the rules below. Its names are the semantic vocabulary:
 * base and derived relations, keys, inclusion dependencies, tuple constraints, refinement, sum and enumerated types,
 * Datalog rules of atoms, selections and projections, semijoins and antijoins, nested relations, update programs,
 * principals and policies over claims.
 *
 * The semantic description holds no span, path or module, so one schema written in TypeScript and in Idris is one text
 * and one digest; where each node was built, and which module exports each declaration, ride beside it in the compile
 * input's two sidecars (SpanTable, EmitMap), so every refusal of the engine still names a line of the author's code.
 *
 * Its one wire format is canonical JSON, UTF-8, with no byte order mark and no trailing newline:
 * 1. Values: objects, arrays, strings, booleans and integers; no null, no fraction, no exponent, no number outside
 *    [-(2^53 - 1), 2^53 - 1], and -0 is no number of the format. Exact values of any size (an int8, a numeric) are
 *    strings inside Value nodes, never JSON numbers.
 * 2. Every member present, no other member: nothing is optional and nothing is null; an absence is an arm of a sum that
 *    names it (`{"kind":"none"}`, `{"kind":"unbounded"}`), or an empty array where an array may be empty.
 * 3. Member names are ASCII, and an object's members are written sorted by the bytes of their names.
 * 4. No whitespace outside strings.
 * 5. Strings are NFC with no lone surrogate, written as ECMAScript's JSON.stringify writes them: `"` and `\` escaped,
 *    U+0008, U+0009, U+000A, U+000C and U+000D as `\b \t \n \f \r`, every other code point below U+0020 as `\u00xx`
 *    (lowercase hex), every other code point as itself.
 * 6. Integers in decimal, a leading `-` for a negative one, no leading zero (but 0 itself).
 * 7. Every array is a set or a sequence (shape.ts says which, member by member). A sequence is written in its order,
 *    which is meaning (a key's attributes, a rule's atoms, a function's parameters). A set is written sorted ascending by the
 *    bytes of each element's canonical text, and holds no two equal elements. A NonEmpty array holds at least one.
 * 8. A description's identity is descDigest, the lowercase hexadecimal SHA-256 of the bytes `grizzle.desc.v<version>`,
 *    one 0x00 byte, then the canonical text of `description`. The installation's key and the sidecars are never
 *    hashed: a description moved to other lines, files or modules, or installed under another key, has the same
 *    digest, and one whose sets were built in another order has the same text and digest.
 * 9. Member names are ASCII and every number a safe integer, so the canonical text is the JCS (RFC 8785) text of the
 *    same value: any JCS writer writes it.
 * 10. The nodes of `description` are its JSON objects, numbered 0, 1, 2, ... in the order their `{` occurs in its
 *    canonical text (`description` itself is 0). A NodeSpan names a node by that number; a node with no span is
 *    located by its nearest spanned ancestor and its path from it.
 *
 * Reading: a reader (wire.ts decodeInput) accepts a text exactly when it is the canonical text of a compile input of
 * this version: it parses the JSON, checks every node against these types and shape.ts, writes the canonical text of
 * what it read, and requires it byte-identical to its input (GZ0001). It refuses, naming the JSON path of the first
 * offending node, a text that is not JSON of this form; an unknown format or version (GZ0002); a missing, extra or
 * mistyped member; an unknown kind; an installation that is no declared key; an empty NonEmpty array; a set out of
 * order or holding a duplicate; members out of order; whitespace; a string not NFC; a NodeSpan naming no node of
 * `description` or no file. Every such refusal is a
 * writer's bug, never the author's: an author's mistakes are refused by the writers and the engine's checker, at the
 * author's span.
 *
 * A name is a non-empty string; its admissible spelling (an identifier PostgreSQL holds) is the checker's to refuse, at
 * the node's span. A path is `/`-separated, from the directory of `grizzle.config.ts`, with no `.` segment and `..`
 * segments only first.
 *
 * The TypeScript writer spans every declaration (schema layer, refinement, enumerated and sum type, relation,
 * constraint, lock group, function, claims, policy, query, update program, principal, login role, endpoint, flow,
 * task, task group, root), every rule, atom and selection conjunct of a query, every change and read-back of an update
 * program, and every edge and spawn of a flow: the calls an author writes. An expression inside them is located by its
 * spanned ancestor and its path. The Idris writer spans declarations alone.
 */

/**
 * The format's name and version. Any change to a node (a member, an arm, a set or sequence ruling) is a new version,
 * in the same change; a reader reads exactly its own version. No installation holds a description: every
 * `grizzle generate` writes it afresh from the schema modules, so the writer of a new version is its whole format
 * migration.
 */
export const descFormat = "grizzle.desc"
export const descVersion = 4

export type NonEmpty<T> = readonly [T, ...Array<T>]

/**
 * The compile input the command line hands the engine for one installation: the installation's declared key, the
 * semantic description, which alone is hashed and snapshotted, and two sidecars, never hashed: where each spanned node
 * of it was built (SpanTable), and which schema module exports each declaration (EmitMap). Its canonical JSON text is
 * the wire form.
 */
export interface CompileInput {
	readonly format: typeof descFormat
	readonly version: typeof descVersion
	/**
	 * The installation's declared key: its entry's key in grizzle.config.ts's record, `[a-z][a-z0-9]*`, at most 53 bytes,
	 * neither `pg` nor `grizzle` (installation.ts). It is the configuration's, never the description's: never derived from
	 * `root`, and outside the digest, so one schema installed under two keys is one description and one digest. descOf
	 * writes the key it is given; a malformed key is refused before (GZ0103), so no compile input holds one.
	 */
	readonly installation: string
	readonly description: SemanticDesc
	readonly spans: SpanTable
	readonly emit: EmitMap
	/**
	 * The recorded interfaces of the installations this one imports from, as `grizzle generate` reads them from their
	 * snapshots in the same database: a sidecar, never hashed, so an exporter's new generation leaves this
	 * description's digest as it was.
	 */
	readonly interfaces: ReadonlyArray<Interface>
}

/**
 * The spans of the description's spanned nodes: `files`, every file a span names (a set), and `spans`, one per spanned
 * node by its preorder index (the index of its `{` among every object's in the description's canonical text), in that
 * order.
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
	"refinement",
	"enumeration",
	"sum",
	"relation",
	"lockGroup",
	"function",
	"claims",
	"query",
	"updateProgram",
	"principal",
	"loginRole",
	"endpoint",
	"flow"
] as const
export type DeclKind = (typeof declKinds)[number]

/**
 * One installation: its root schema layer's name, and every layer the root reaches, each once, each after all its
 * bases, the root last; among layers that may come next, the least name first. Hashed: no span, path or module.
 */
export interface SemanticDesc {
	readonly root: string
	readonly schemas: NonEmpty<Schema>
}

/**
 * A schema layer: its name, the layers it extends (a set, by name; none for a root layer), and its declarations (each a
 * set). A declaration belongs to the layer its author declared it on. Names are unique per kind across the whole
 * description; relations, queries and update programs share one namespace (a principal names each by name).
 */
export interface Schema {
	readonly name: string
	readonly bases: ReadonlyArray<string>
	readonly refinements: ReadonlyArray<Refinement>
	readonly enumerations: ReadonlyArray<Enumeration>
	readonly sums: ReadonlyArray<SumType>
	readonly relations: ReadonlyArray<Relation>
	readonly constraints: ReadonlyArray<Constraint>
	readonly lockGroups: ReadonlyArray<LockGroup>
	readonly functions: ReadonlyArray<Fn>
	readonly claims: ReadonlyArray<Claims>
	readonly policies: ReadonlyArray<Policy>
	readonly queries: ReadonlyArray<Query>
	readonly updatePrograms: ReadonlyArray<UpdateProgram>
	readonly principals: ReadonlyArray<Principal>
	readonly loginRoles: ReadonlyArray<LoginRole>
	readonly endpoints: ReadonlyArray<Endpoint>
	readonly flows: ReadonlyArray<Flow>
	/** Its gates, the nullary predicates over claims a principal's grants may require. */
	readonly gates: ReadonlyArray<Gate>
	/** Its owner queries: derived relations of this layer released to named consumer roles of other installations. */
	readonly exports: ReadonlyArray<OwnerExport>
	/** Its reads of other installations' owner queries, each by the exporter's installation and export name. */
	readonly imports: ReadonlyArray<OwnerImport>
}

/**
 * The types an attribute, a parameter or a literal has. A scalar kind is PostgreSQL's type of that name, but `natural`
 * is an int8 at least 0, `timestamp` a timestamptz in microseconds and `sha256` a 32-byte digest. `text` matches every
 * pattern and holds at most `bytes` UTF-8 bytes, NFC always. `bytea` holds at most `bytes` bytes (PostgreSQL's
 * octet_length CHECK), stored exactly as given, its content any bytes or valid UTF-8. `range` is a range over its
 * endpoint type, `vector` vector(dimensions), `search` a text search document. Named types (refinement, sum, enum, set)
 * refer by name: an `enum` is one value of the enumerated type (of `only` its values), a `set` a set of its values.
 */
export type Type =
	| { readonly kind: ScalarKind }
	| { readonly kind: "numeric"; readonly precision: NumericPrecision }
	| { readonly kind: "text"; readonly patterns: ReadonlyArray<Pattern>; readonly bytes: ByteBound }
	| { readonly kind: "bytea"; readonly bytes: ByteBound; readonly content: ByteContent }
	| { readonly kind: "range"; readonly endpoint: Type }
	| { readonly kind: "vector"; readonly dimensions: number }
	| { readonly kind: "search"; readonly configuration: SearchConfiguration }
	| { readonly kind: "refinement"; readonly name: string }
	| { readonly kind: "sum"; readonly name: string }
	| { readonly kind: "enum"; readonly name: string; readonly only: EnumSubset }
	| { readonly kind: "set"; readonly enumeration: string }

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
	"timestamp",
	"uuid",
	"sha256",
	"inet",
	"cidr"
] as const
export type ScalarKind = (typeof scalarKinds)[number]

/**
 * numeric with no typmod, holding every numeric value; one holding only integers, of any size (PostgreSQL holds it as
 * numeric with a CHECK that its scale is 0, so a fraction is refused, never rounded); or numeric(precision, scale).
 */
export type NumericPrecision =
	| { readonly kind: "any" }
	| { readonly kind: "integral" }
	| { readonly kind: "fixed"; readonly precision: number; readonly scale: number }

/**
 * A pattern a text matches: its source and its flags (a set holding `u`, and `s` where `.` matches a newline), as the
 * TypeScript API takes
 * it from an arkregex pattern. The engine refuses a construct whose meaning PostgreSQL's ARE does not share (a
 * back-reference, a lookaround, a flag of another meaning), naming it, so the type checker's, the compiler's and the
 * database's readings of a pattern agree.
 */
export interface Pattern {
	readonly source: string
	readonly flags: ReadonlyArray<PatternFlag>
}

export const patternFlags = ["s", "u"] as const
export type PatternFlag = (typeof patternFlags)[number]

/**
 * What a bytea's bytes are: any bytes, or a valid UTF-8 encoding, PostgreSQL's CHECK refusing any other, stored exactly
 * as given and never normalized; text functions read its decode.
 */
export type ByteContent = { readonly kind: "opaque" } | { readonly kind: "utf8" }

/** The most bytes a value holds: for a text none but its patterns', for a bytea its longest value; or a stated bound. */
export type ByteBound =
	| { readonly kind: "unbounded" }
	| { readonly kind: "atMost"; readonly bytes: number }

export const searchConfigurations = ["simple", "english"] as const
export type SearchConfiguration = (typeof searchConfigurations)[number]

/** Which values of an enumerated type a value is one of: every one, or the listed ones (a set). */
export type EnumSubset =
	| { readonly kind: "every" }
	| { readonly kind: "some"; readonly values: NonEmpty<string> }

/** An attribute of a heading: its name and type. */
export interface Attribute {
	readonly name: string
	readonly type: Type
}

/** A check on a value: none, or a predicate whose leaves read the checked value (`value`) or its attributes (`field`). */
export type Check = { readonly kind: "none" } | { readonly kind: "check"; readonly predicate: Expr }

/** A refinement type `{ x : base | check }`. */
export interface Refinement {
	readonly name: string
	readonly base: Type
	readonly check: Check
}

/** An enumerated type: its values in declared order (their comparison order, a sequence), or unordered (a set). */
export interface Enumeration {
	readonly name: string
	readonly values: EnumValues
}

export type EnumValues =
	| { readonly kind: "ordered"; readonly values: NonEmpty<string> }
	| { readonly kind: "unordered"; readonly values: NonEmpty<string> }

/** A sum type: its arms (a sequence, the order of its tags), each tagged and with its attributes. */
export interface SumType {
	readonly name: string
	readonly arms: NonEmpty<SumArm>
}

export interface SumArm {
	readonly tag: string
	readonly attributes: ReadonlyArray<Attribute>
	readonly check: Check
}

/**
 * A relation, base or derived alike, with its key. A base relation's tuples are written by update programs: its
 * attributes, each with how it is written, its write mode, insert-only or mutable, and its lock group, which the write
 * mode does not decide: a relation of either mode is locked under a group or whole. A derived
 * relation's tuples are its body's (a constant relation's body is a `values` expression); whether it is computed,
 * stored or elided is the engine's decision with proof, never the author's. Keys beyond `key` are `key` constraints.
 */
export interface Relation {
	readonly name: string
	readonly key: NonEmpty<string>
	readonly definition: Definition
}

export type Definition =
	| {
			readonly kind: "base"
			readonly writeMode: WriteMode
			readonly lockGroup: RelationLockGroup
			readonly attributes: NonEmpty<BaseAttribute>
	  }
	| { readonly kind: "derived"; readonly heading: NonEmpty<Attribute>; readonly body: RelationExpr }

/** Insert-only (no update or delete writes it), or mutable (update programs may update and delete its tuples). */
export type WriteMode = { readonly kind: "insertOnly" } | { readonly kind: "mutable" }

/**
 * The lock a base relation's writes take, a property of the relation, independent of its write mode: `none`, the
 * relation locked whole; or `group`, a declared lock group's, taken per value of the group's key, which the checker
 * holds the relation's key leads with.
 */
export type RelationLockGroup =
	| { readonly kind: "none" }
	| { readonly kind: "group"; readonly name: string }

export interface BaseAttribute {
	readonly name: string
	readonly type: Type
	readonly writing: Writing
}

/**
 * How a base attribute is written: by the update program's caller; as the transaction-time timestamp; computed from the
 * tuple's own attributes; or as a position, one past its group's greatest, by the insert that adds the tuple.
 */
export type Writing =
	| { readonly kind: "caller" }
	| { readonly kind: "transactionTime" }
	| { readonly kind: "computed"; readonly expr: Expr }
	| { readonly kind: "position"; readonly order: PositionOrder }

/** How a migration that adds a position numbers the tuples it finds: none may share a group, or by an attribute. */
export type PositionOrder =
	| { readonly kind: "unordered" }
	| { readonly kind: "by"; readonly attribute: string }

/** One side of a key or inclusion dependency: a relation's terms, over its tuples meeting every `where` conjunct. */
export interface Side {
	readonly relation: string
	readonly terms: NonEmpty<Term>
	readonly where: ReadonlyArray<Expr>
}

/** A side's term: an attribute, or a range attribute read for overlap (a temporal key or dependency). */
export type Term =
	| { readonly kind: "attribute"; readonly attribute: string }
	| { readonly kind: "overlap"; readonly attribute: string }

/** A sequence's or hierarchy's owner: the owner relation, and its attribute holding the members' count. */
export interface Slots {
	readonly owner: string
	readonly count: string
}

/**
 * An integrity constraint: its name, whether a write refused by it may disclose that a tuple the caller cannot read
 * exists (`disclosed`, which its author declares) or may not (`hidden`, which the engine proves of every write it
 * compiles), and its rule.
 */
export interface Constraint {
	readonly name: string
	readonly disclosure: "hidden" | "disclosed"
	readonly rule: ConstraintRule
}

/**
 * A constraint's rule: a key; an inclusion dependency; a tuple constraint; a denial constraint (its violations, a
 * relational expression, are empty); a first-writer-wins key; a dense sequence (an attribute numbering 0, 1, 2, ...
 * with no gap); a sequence (each owner's members at positions 0 ... n-1); a hierarchy.
 */
export type ConstraintRule =
	| { readonly kind: "key"; readonly side: Side }
	| { readonly kind: "inclusion"; readonly from: Side; readonly to: Side }
	| { readonly kind: "tuple"; readonly relation: string; readonly predicate: Expr }
	| { readonly kind: "denial"; readonly violations: RelationExpr }
	| { readonly kind: "firstWriterWinsKey"; readonly relation: string }
	| { readonly kind: "denseSequence"; readonly relation: string; readonly attribute: string }
	| { readonly kind: "sequence"; readonly member: Side; readonly slots: Slots }
	| {
			readonly kind: "hierarchy"
			readonly member: Side
			readonly slots: Slots
			readonly root: NonEmpty<string>
	  }

/**
 * A lock group: the tuples of every base relation that names it (Definition `base`'s `lockGroup`, of either write
 * mode), each one's key leading with `key`'s attributes, taken as one per key value.
 */
export interface LockGroup {
	readonly name: string
	readonly key: NonEmpty<Attribute>
	readonly firstInsert: "writeOnce" | "any"
	readonly locking: "keyed" | "bulk"
}

/**
 * A declared PostgreSQL function: its typed signature, volatility and body, the author's trusted text. A function
 * returning a relation states `rows`, the most tuples one call returns (at least 1): the optimizer keeps a correlated
 * call under a proved outer cap by it, and a call that returns more is an error at run time.
 */
export interface Fn {
	readonly name: string
	readonly args: ReadonlyArray<Attribute>
	readonly returns:
		| { readonly kind: "scalar"; readonly type: Type }
		| { readonly kind: "relation"; readonly heading: NonEmpty<Attribute>; readonly rows: number }
	readonly language: "sql" | "plpgsql"
	readonly volatility: "immutable" | "stable" | "volatile"
	readonly body: string
}

/** A value as written: typed by its context (text, integer, decimal, boolean), or by its stated type and text. */
export type Value =
	| { readonly kind: "text"; readonly text: string }
	| { readonly kind: "integer"; readonly integer: string }
	| { readonly kind: "decimal"; readonly decimal: string }
	| { readonly kind: "boolean"; readonly boolean: boolean }
	| { readonly kind: "typed"; readonly type: Type; readonly text: string }

export const compareOps = ["eq", "ne", "lt", "le", "gt", "ge"] as const
export type CompareOp = (typeof compareOps)[number]

/**
 * The scalar catalogue: each a function of PostgreSQL's or grizzle's, typed by the engine's registry, taking its
 * arguments positionally. `round` and `trunc` take the scale as their second argument and `allen` its mask between its
 * two ranges (int4 literals). `plusMillis(timestamp, int8)` is a timestamp that many milliseconds later;
 * `utcHour(timestamp)` its UTC hour, an int4. `framedSha256(a1, ..., an)` is a sha256: the SHA-256 of the
 * concatenation, in argument order and with no separator, of each argument's frame, its canonical text's UTF-8 byte
 * length as an 8-byte big-endian unsigned integer and then that text in UTF-8; an argument's canonical text is
 * PostgreSQL's `::text` of it under DateStyle `ISO, YMD`, IntervalStyle `postgres`, TimeZone `UTC`,
 * extra_float_digits 1 and bytea_output `hex` (a text is itself, an integer its decimal digits). It is an explicit
 * digest the schema states, never one the engine derives. `shard(s, a1, ..., an)` is the int4 in [0, s) that is the
 * first eight bytes of framedSha256(a1, ..., an), read big-endian and unsigned, modulo `s`, an int4 literal of at
 * least 1: a shard the schema declares, its count stated.
 */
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
	"allen",
	"plusMillis",
	"utcHour",
	"framedSha256",
	"shard"
] as const
export type ComputeFn = (typeof computeFns)[number]

/**
 * A term or predicate. Leaves name what a context binds: `attribute`, an attribute of a rule's atom by its index;
 * `outer`, an attribute of the enclosing query's projection (inside a nested relation); `param`, a program's parameter;
 * `claim`, an attribute of the caller's claims; `value` and `field`, the checked value and its relation's attributes
 * (checks, computed attributes, sides, policies); `row`, an attribute of the tuple a change writes; `input` and
 * `output`, a den context's payload attributes; `element` and `elementAttribute`, the sequence element an `each` spawn
 * reads (a value, or an attribute of a tuple); `transactionTime`, the writing transaction's timestamp (the database's
 * clock, never a host's).
 */
export type Expr =
	| { readonly kind: "attribute"; readonly atom: number; readonly attribute: string }
	| { readonly kind: "outer"; readonly attribute: string }
	| { readonly kind: "param"; readonly name: string }
	| { readonly kind: "claim"; readonly claims: string; readonly attribute: string }
	| { readonly kind: "value" }
	| { readonly kind: "field"; readonly attribute: string }
	| { readonly kind: "row"; readonly attribute: string }
	| { readonly kind: "input"; readonly attribute: string }
	| { readonly kind: "output"; readonly attribute: string }
	| { readonly kind: "element" }
	| { readonly kind: "elementAttribute"; readonly attribute: string }
	| { readonly kind: "transactionTime" }
	| { readonly kind: "literal"; readonly value: Value }
	| { readonly kind: "compute"; readonly fn: ComputeFn; readonly args: ReadonlyArray<Expr> }
	| { readonly kind: "compare"; readonly op: CompareOp; readonly left: Expr; readonly right: Expr }
	| { readonly kind: "and"; readonly args: NonEmpty<Expr> }
	| { readonly kind: "or"; readonly args: NonEmpty<Expr> }
	| { readonly kind: "not"; readonly arg: Expr }
	| {
			readonly kind: "cond"
			readonly pred: Expr
			readonly whenTrue: Expr
			readonly whenFalse: Expr
	  }
	| { readonly kind: "between"; readonly arg: Expr; readonly low: Expr; readonly high: Expr }
	| { readonly kind: "in"; readonly arg: Expr; readonly values: NonEmpty<Value> }
	| { readonly kind: "cast"; readonly to: Type; readonly arg: Expr }
	| {
			readonly kind: "semijoin"
			readonly source: Source
			readonly bindings: ReadonlyArray<Binding>
	  }
	| {
			readonly kind: "antijoin"
			readonly source: Source
			readonly bindings: ReadonlyArray<Binding>
	  }
	| { readonly kind: "call"; readonly function: string; readonly args: ReadonlyArray<Argument> }
	| {
			readonly kind: "constantAt"
			readonly relation: string
			readonly attribute: string
			readonly key: NonEmpty<Expr>
	  }
	| { readonly kind: "constantHas"; readonly relation: string; readonly key: NonEmpty<Expr> }
	| { readonly kind: "sumTag"; readonly arg: Expr }
	| {
			readonly kind: "sumAttribute"
			readonly arg: Expr
			readonly tag: string
			readonly attribute: string
	  }
	| {
			readonly kind: "sumMake"
			readonly sum: string
			readonly tag: string
			readonly attributes: ReadonlyArray<Argument>
	  }
	| { readonly kind: "cases"; readonly subject: Expr; readonly arms: NonEmpty<CaseArm> }

/** An attribute of a source equated to a term. A set, by attribute. */
export interface Binding {
	readonly attribute: string
	readonly value: Expr
}

/** A named argument of a call, or an attribute of a made value. A set, by name. */
export interface Argument {
	readonly name: string
	readonly value: Expr
}

export interface CaseArm {
	readonly tag: string
	readonly value: Expr
}

export type ParamType =
	| { readonly kind: "scalar"; readonly type: Type }
	| { readonly kind: "relation"; readonly heading: NonEmpty<ParamColumn> }
	| { readonly kind: "pattern"; readonly flags: ReadonlyArray<CallerPatternFlag> }

/**
 * The flags of a pattern a caller gives (a set, holding `u` always): `i` matches case-insensitively, `s` lets `.` match
 * a newline. A caller's pattern runs only as `matches`' pattern, so `i` is admitted here, never in a domain's Pattern.
 */
export const callerPatternFlags = ["i", "s", "u"] as const
export type CallerPatternFlag = (typeof callerPatternFlags)[number]

/**
 * A column of a relation parameter's heading: a value of a type, or a pattern its caller gives per tuple (a regex,
 * checked at the boundary like a pattern parameter), which a rule matches a text against. A stored relation never holds
 * a pattern: an Attribute's type is a Type.
 */
export interface ParamColumn {
	readonly name: string
	readonly column:
		| { readonly kind: "value"; readonly type: Type }
		| { readonly kind: "pattern"; readonly flags: ReadonlyArray<CallerPatternFlag> }
}

export interface Param {
	readonly name: string
	readonly type: ParamType
}

/** What an atom reads: a relation, a query with its parameters bound, a relation parameter, the recursion's own tuples, or a function's. */
export type Source =
	| { readonly kind: "relation"; readonly name: string }
	| { readonly kind: "query"; readonly name: string; readonly bind: ReadonlyArray<Argument> }
	| { readonly kind: "relationParam"; readonly name: string }
	| { readonly kind: "import"; readonly name: string }
	| { readonly kind: "self" }
	| { readonly kind: "call"; readonly function: string; readonly args: ReadonlyArray<Argument> }

/** An atom of a rule: its source, and its attributes equated to terms. */
export interface Atom {
	readonly source: Source
	readonly bindings: ReadonlyArray<Binding>
}

export const aggregateFns = ["sum", "mean", "min", "max"] as const
export type AggregateFn = (typeof aggregateFns)[number]

/** A projected attribute's value: a term (a grouping term where the rule aggregates), or an aggregate. */
export type Head =
	| { readonly kind: "term"; readonly value: Expr }
	| { readonly kind: "count" }
	| { readonly kind: "aggregate"; readonly fn: AggregateFn; readonly arg: Expr }

export interface Projected {
	readonly name: string
	readonly head: Head
}

/** A Datalog rule: its atoms (a sequence; `attribute` leaves index it), its selection (conjuncts), its projection. */
export interface Rule {
	readonly atoms: ReadonlyArray<Atom>
	readonly selection: ReadonlyArray<Expr>
	readonly projection: NonEmpty<Projected>
}

export type Count =
	| { readonly kind: "literal"; readonly count: number }
	| { readonly kind: "param"; readonly name: string }

export interface Ordering {
	readonly attribute: string
	readonly direction: "asc" | "desc"
}

/**
 * A relational expression, innermost first: a union of rules, fixed tuples (`values`, a set, each a value per heading
 * attribute in the heading's canonical order), or a recursive rule (its least fixpoint); then nested relations, order,
 * take, nearest, page. A result leaving the database is ordered by its key ascending unless an `order` or `page`
 * expression states otherwise (the canonical result order); a query states no order it does not need.
 */
export type RelationExpr =
	| { readonly kind: "rules"; readonly arms: NonEmpty<Rule> }
	| {
			readonly kind: "values"
			readonly heading: NonEmpty<Attribute>
			readonly tuples: ReadonlyArray<ReadonlyArray<Value>>
	  }
	| {
			readonly kind: "recursive"
			readonly heading: NonEmpty<Attribute>
			readonly base: NonEmpty<Rule>
			readonly inductive: NonEmpty<Rule>
	  }
	| {
			readonly kind: "nest"
			readonly input: RelationExpr
			readonly name: string
			readonly cardinality: "many" | "one"
			readonly child: RelationExpr
	  }
	| { readonly kind: "order"; readonly input: RelationExpr; readonly by: NonEmpty<Ordering> }
	| { readonly kind: "take"; readonly input: RelationExpr; readonly count: Count }
	| {
			readonly kind: "nearest"
			readonly input: RelationExpr
			readonly by: string
			readonly count: Count
	  }
	| {
			readonly kind: "page"
			readonly input: RelationExpr
			readonly by: NonEmpty<Ordering>
			readonly form: "keyset" | "bidirectional" | "positioned"
	  }

/** A query: `many` tuples, or exactly `one` (a call finding none is refused NotFound unless the engine proves one exists). */
export interface Query {
	readonly name: string
	readonly cardinality: "many" | "one"
	readonly params: ReadonlyArray<Param>
	readonly body: RelationExpr
}

/** A change's tuples: a relation parameter of the update program, or a relational expression's. */
export type Tuples =
	| { readonly kind: "param"; readonly name: string }
	| { readonly kind: "expr"; readonly body: RelationExpr }

export type ChangeOp = "insert" | "put" | "update" | "delete"

/**
 * One change of an update program: its operation on a relation, its tuples, and its guards over each `row` (the call
 * is refused unless every guard holds of every tuple). An update program's changes are a set: the engine orders their
 * statements inside its one function, and refuses two changes over one relation's key.
 */
export interface Change {
	readonly op: ChangeOp
	readonly relation: string
	readonly tuples: Tuples
	readonly guards: ReadonlyArray<Expr>
}

export interface ReadBack {
	readonly name: string
	readonly body: RelationExpr
}

/**
 * An update program: one SECURITY DEFINER PL/pgSQL function, called once (`call`), or its relation parameters copied
 * by COPY into tables of its own and applied in one call (`load`). Its parameters, changes, read-backs and expected
 * constraints are sets; no two expected entries share an arm or a constraint.
 */
export interface UpdateProgram {
	readonly name: string
	readonly mode: "call" | "load"
	readonly params: ReadonlyArray<Param>
	readonly changes: NonEmpty<Change>
	readonly reads: ReadonlyArray<ReadBack>
	readonly expected: ReadonlyArray<Expected>
}

/**
 * A constraint the program can name, which one of its changes can raise, answered as the success arm `arm` beside the
 * call's refusals: a declared key or inclusion constraint, or a relation's primary key (its `key`). Every other
 * constraint the program can raise is a refusal.
 */
export interface Expected {
	readonly target:
		| { readonly kind: "constraint"; readonly name: string }
		| { readonly kind: "primaryKey"; readonly relation: string }
	readonly arm: string
}

/**
 * Where a claims declaration's facts come from: a verified Clerk token (its whole payload, or one claim's object); the
 * server's attestation; or the caller's membership of one Clerk organization (`organization` names the deploy setting
 * holding its id), its role key read through `roles` (each key once) as the declaration's one attribute, an
 * enumeration. No membership, or a role key `roles` does not name, holds no tuple.
 */
export type ClaimsSource =
	| {
			readonly kind: "token"
			readonly at: { readonly kind: "payload" } | { readonly kind: "claim"; readonly claim: string }
	  }
	| { readonly kind: "attested" }
	| {
			readonly kind: "membership"
			readonly organization: string
			readonly roles: NonEmpty<MembershipRole>
	  }

/**
 * How a Clerk organization role reads as a claims value: its role key (`org:admin`), and the value of the enumeration
 * typing the claims declaration's one attribute it reads as.
 */
export interface MembershipRole {
	readonly key: string
	readonly value: string
}

/** A principal's typed claims: one tuple, its attributes typed. `claim` leaves read them. */
export interface Claims {
	readonly name: string
	readonly attributes: NonEmpty<Attribute>
	readonly source: ClaimsSource
}

/** The tuples a policy rule admits: every tuple, or those meeting a predicate (leaves: `field`, `claim`; joins by semijoins). */
export type PolicyTuples =
	| { readonly kind: "all" }
	| { readonly kind: "where"; readonly predicate: Expr }

/**
 * A policy rule for one operation: read reaches the tuples `using` admits and sees only `attributes` (a set); delete
 * reaches the tuples `using` admits; insert writes only tuples `check` admits; update reaches the tuples `using`
 * admits, changes only `attributes` (a set), and leaves tuples `check` admits.
 */
export type PolicyRule =
	| { readonly kind: "read"; readonly attributes: NonEmpty<string>; readonly using: PolicyTuples }
	| { readonly kind: "insert"; readonly check: PolicyTuples }
	| {
			readonly kind: "update"
			readonly attributes: NonEmpty<string>
			readonly using: PolicyTuples
			readonly check: PolicyTuples
	  }
	| { readonly kind: "delete"; readonly using: PolicyTuples }

/**
 * A policy, an authorization view: for one principal and relation, one operation's rule. A (principal, relation,
 * operation) no policy names is no access. The engine proves every program a principal names, and every endpoint
 * serving it, inside the principal's policies (reads determined by its policy views, update programs inside each
 * operation's policy, no escalation, the error channel included), and emits RLS and grants from the same policies.
 */
export interface Policy {
	readonly principal: string
	readonly relation: string
	readonly rule: PolicyRule
}

/**
 * A principal: the claims its callers bring (none for an anonymous one), the programs it may call, each proved inside
 * its policies, its releases of derived relations, and its hidden reads. Sets.
 */
export interface Principal {
	readonly name: string
	/** The Claims declarations it reads, by name; none for an anonymous principal. A Claims whose source a request lacks holds no tuple. */
	readonly claims: ReadonlyArray<string>
	readonly reads: ReadonlyArray<string>
	readonly updates: ReadonlyArray<string>
	/** The derived relations it may read beyond its policies' views, each released guarded or interactive. */
	readonly releases: ReadonlyArray<Release>
	/** The relations its policies read outside its own read policies (through the policy reader's lookups). */
	readonly hiddenReads: ReadonlyArray<string>
	/** Its gated grants: each program it may call only where the gate holds of the caller (a set). */
	readonly gates: ReadonlyArray<{ readonly program: string; readonly gate: string }>
}

/**
 * A gate: a named nullary predicate over the caller's claims (claim leaves alone; semijoins and antijoins only over
 * insert-only and constant relations), which a principal's grant of a program may require. A call whose gate does not
 * hold is refused.
 */
export interface Gate {
	readonly name: string
	readonly predicate: Expr
}

export interface Release {
	readonly relation: string
	readonly kind: "guarded" | "interactive"
}

/** A login role: the principals it serves (a set), its most connections, and its calls' deadline. */
export interface LoginRole {
	readonly name: string
	readonly principals: NonEmpty<string>
	readonly connections: number
	readonly slaMillis: number
}

/**
 * An endpoint serving one principal under one login role: an MCP endpoint (its title, the protected resource its
 * callers' grants are issued for, its description, tools and resources; under `apps: "reads"`, an app-visible tool
 * whose program writes is refused), or HTTP routes.
 */
export type Endpoint =
	| {
			readonly kind: "mcp"
			readonly name: string
			readonly title: string
			readonly loginRole: string
			readonly principal: string
			readonly resource: ProtectedResource
			readonly description: string
			readonly apps: "reads" | "readsAndWrites"
			readonly tools: NonEmpty<Tool>
			readonly resources: ReadonlyArray<McpResource>
	  }
	| {
			readonly kind: "http"
			readonly name: string
			readonly loginRole: string
			readonly principal: string
			readonly routes: NonEmpty<Route>
	  }

/**
 * The OAuth protected resource an MCP endpoint is: `uri`, its canonical resource URI, an https URI, which Clerk issues
 * the endpoint's grants for (their audience); and `scopes`, the scope tokens a grant for it carries, at least one, each
 * once (a set), never `offline_access` (a grant to the endpoint is no refresh grant). The authorization server that
 * issues them is the deployment's, not the description's.
 */
export interface ProtectedResource {
	readonly uri: string
	readonly scopes: NonEmpty<string>
}

/** An MCP tool: a program of the endpoint's principal, and the view it shows (an MCP App resource), or none. A set. */
export interface Tool {
	readonly program: string
	readonly title: string
	readonly confirm: Confirm
	readonly ui:
		| { readonly kind: "none" }
		| { readonly kind: "app"; readonly resource: string; readonly visibility: Visibility }
		| { readonly kind: "viewless"; readonly visibility: Visibility }
}

/**
 * Whether a person confirms each call of a tool before it runs: `none`; or `elicit`, a write's alone, over MCP's form
 * elicitation: the form states `message` and the call's arguments, and asks `fields`, in order.
 */
export type Confirm =
	| { readonly kind: "none" }
	| {
			readonly kind: "elicit"
			readonly message: string
			readonly fields: ReadonlyArray<ConfirmField>
	  }

/** A field a confirmation form asks, every one required: a yes or no, a text, or one of its options, in order. */
export type ConfirmField =
	| {
			readonly kind: "boolean" | "text"
			readonly name: string
			readonly title: string
			readonly description: string
	  }
	| {
			readonly kind: "choice"
			readonly name: string
			readonly title: string
			readonly description: string
			readonly options: NonEmpty<ConfirmOption>
	  }

/** One option of a choice field: the value it answers and its title. */
export interface ConfirmOption {
	readonly value: string
	readonly title: string
}

/** Who may call a tool: the model, the views, or both. */
export type Visibility = "model" | "app" | "both"

/** An MCP resource: a text, or an MCP App view (SEP-1865), its HTML document and its content security policy. */
export type McpResource =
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

/** An HTTP route: its method and path, and the program it calls. A set. */
export interface Route {
	readonly method: "GET" | "POST"
	readonly path: string
	readonly program: string
}

/** A den flow attribute's type: a type of the description, or a literal union of values (den derives its enumeration). */
export type FlowType =
	| { readonly kind: "type"; readonly type: Type }
	| { readonly kind: "values"; readonly values: NonEmpty<string> }

export interface FlowAttribute {
	readonly name: string
	readonly type: FlowType
}

/** A payload attribute: a flat one, an ordered sequence (positions from 0), or a tagged one of arms. */
export type PayloadAttribute =
	| { readonly kind: "flat"; readonly name: string; readonly type: FlowType }
	| {
			readonly kind: "sequence"
			readonly name: string
			readonly element:
				| { readonly kind: "value"; readonly type: FlowType }
				| { readonly kind: "tuple"; readonly attributes: NonEmpty<FlowAttribute> }
	  }
	| { readonly kind: "tagged"; readonly name: string; readonly arms: NonEmpty<TaggedArm> }

export interface TaggedArm {
	readonly tag: string
	readonly attributes: ReadonlyArray<FlowAttribute>
}

/** A task's or task group's payload: its attributes (a set; none is the empty tuple). */
export interface Payload {
	readonly attributes: ReadonlyArray<PayloadAttribute>
}

export type ErrorPayload =
	| { readonly kind: "never" }
	| { readonly kind: "payload"; readonly payload: Payload }

/** Whether a failed or waiting task runs again until it settles, or once. */
export type Again = { readonly kind: "untilSettled" } | { readonly kind: "once" }

/** When a task is due: when spawned, a fixed time after, or at a timestamp attribute of its input. */
export type Due =
	| { readonly kind: "spawned" }
	| { readonly kind: "after"; readonly millis: number }
	| { readonly kind: "at"; readonly attribute: string }

/** What a task's ending commits: nothing, or a call of an update program of the flow's writer, its clock parameters stated. */
export type Commit =
	| { readonly kind: "nothing" }
	| {
			readonly kind: "through"
			readonly updateProgram: string
			readonly clock: ReadonlyArray<ClockEntry>
	  }

export interface ClockEntry {
	readonly param: string
	readonly resolution: "millis" | "micros"
}

/** A declared read of a task: a query, its parameters bound from the task's `input`. */
export interface FlowRead {
	readonly name: string
	readonly query: string
	readonly bind: ReadonlyArray<Argument>
}

/** A fact a task awaits: a relation's tuple at a key, each key attribute bound from the task's input. */
export interface Await {
	readonly relation: string
	readonly key: NonEmpty<Binding>
}

export interface Task {
	readonly name: string
	readonly input: Payload
	readonly output: Payload
	readonly error: ErrorPayload
	readonly reads: ReadonlyArray<FlowRead>
	readonly awaits: ReadonlyArray<Await>
	/** The resources and pause handles it takes, in the order it takes them. */
	readonly uses: ReadonlyArray<string>
	readonly retry: Again
	readonly waits: Again
	readonly due: Due
	readonly commit: Commit
}

/** How a task group or root finishes, once all its children have: what it reads, outputs, and commits. */
export interface Finish {
	readonly reads: ReadonlyArray<string>
	readonly output: Payload
	readonly error: ErrorPayload
	readonly uses: ReadonlyArray<string>
	readonly retry: Again
	readonly waits: Again
	readonly commit: Commit
}

export interface TaskGroup {
	readonly name: string
	readonly input: Payload
	readonly start: ReadonlyArray<Spawn>
	readonly finish: Finish
}

/** A cron field (UTC): every value, or the listed ones (the writer expands every range and stride). */
export type CronField =
	| { readonly kind: "every" }
	| { readonly kind: "at"; readonly values: NonEmpty<number> }

export interface Cron {
	readonly minute: CronField
	readonly hour: CronField
	readonly dayOfMonth: CronField
	readonly month: CronField
	readonly dayOfWeek: CronField
}

export type Trigger =
	| { readonly kind: "schedule"; readonly cron: Cron; readonly members: NonEmpty<string> }
	| { readonly kind: "operator" }
	| { readonly kind: "app" }

export interface Root {
	readonly name: string
	readonly trigger: Trigger
	readonly source:
		| { readonly kind: "given" }
		| { readonly kind: "derived"; readonly key: NonEmpty<FlowAttribute>; readonly query: string }
	readonly input: Payload
	readonly start: ReadonlyArray<Spawn>
	readonly finish: Finish
	readonly exclusive:
		| { readonly kind: "shared" }
		| { readonly kind: "exclusive"; readonly key: Expr; readonly contended: "skip" | "wait" }
	readonly window:
		| { readonly kind: "always" }
		| { readonly kind: "utcHours"; readonly opens: number; readonly closes: number }
	readonly precondition:
		| { readonly kind: "none" }
		| { readonly kind: "idle"; readonly flows: NonEmpty<string> }
}

/**
 * A spawn: one task or task group, one per element of a sequence attribute of the context's input or output, or per
 * arm of a tagged output attribute. `target` names the spawned task or task group.
 */
export type Spawn =
	| { readonly kind: "one"; readonly target: string; readonly input: ReadonlyArray<Argument> }
	| {
			readonly kind: "each"
			readonly of: "input" | "output"
			readonly sequence: string
			readonly target: string
			readonly input: ReadonlyArray<Argument>
	  }
	| {
			readonly kind: "byArm"
			readonly attribute: string
			readonly arms: NonEmpty<{ readonly tag: string; readonly spawns: ReadonlyArray<Spawn> }>
	  }

/**
 * An edge: from a task or task group kind to another (never a root), and the spawns it makes. A start's context is its
 * task group's or root's input; an edge's the `from` kind's input and output.
 */
export interface Edge {
	readonly name: string
	readonly from: string
	readonly to: string
	readonly spawns: ReadonlyArray<Spawn>
}

/** A resource of a flow: a pool of seats, each held by one task at a time. */
export interface FlowResource {
	readonly name: string
	readonly seats: number
}

/** A den flow: its writer principal, its task, task group and root kinds, edges, resources and pause handles (sets). */
export interface Flow {
	readonly name: string
	readonly writer: string
	readonly tasks: ReadonlyArray<Task>
	readonly groups: ReadonlyArray<TaskGroup>
	readonly roots: ReadonlyArray<Root>
	readonly edges: ReadonlyArray<Edge>
	readonly resources: ReadonlyArray<FlowResource>
	readonly pauseHandles: ReadonlyArray<string>
}

/**
 * A consumer of another installation: the installation (its root layer's name) and one of its principals. The
 * exporter's access proof holds the release against that principal's policy, and SELECT on the export's view is granted
 * to the login roles holding it.
 */
export interface ConsumerRole {
	readonly installation: string
	readonly principal: string
}

/**
 * An owner query: a relation of this layer (`relation`, base or derived), exported under `name` to the consumers that
 * may import it (a non-empty set). The exporter installs one view per live interface generation, SELECT granted to those
 * roles' read roles alone.
 */
export interface OwnerExport {
	readonly name: string
	readonly relation: string
	readonly roles: NonEmpty<ConsumerRole>
}

/**
 * A read of another installation's owner query: its local `name` (an atom's Source `import`), the exporter's
 * installation, its export's name, and the heading its author states, which the checker holds equal to the exporter's
 * recorded interface (HeadingMismatch otherwise). An import
 * is read by queries, pages, watches and computed derived relations, never by a write program, a stored derived
 * relation or a lock key.
 */
export interface OwnerImport {
	readonly name: string
	readonly installation: string
	readonly export: string
	readonly heading: NonEmpty<Attribute>
}

/**
 * One installation's recorded interface (its interface.json, verbatim): its live window, one settled generation, or a
 * transition from one generation to the next (`next.number` is `prev.number + 1`). An installation is named by its
 * declared key: `[a-z][a-z0-9]*`, at most 53 bytes, neither `pg` nor `grizzle`.
 */
export interface Interface {
	readonly format: "grizzle.interface"
	readonly version: 1
	readonly installation: string
	readonly window: InterfaceWindow
}

export type InterfaceWindow =
	| { readonly kind: "settled"; readonly current: Generation }
	| { readonly kind: "transition"; readonly prev: Generation; readonly next: Generation }

/** One generation of an interface (its number at least 1): its exports as consumers type them. */
export interface Generation {
	readonly number: number
	readonly exports: ReadonlyArray<ExportInterface>
}

/**
 * One export as recorded: its layer (the exporting schema layer), name, heading, its declared keys (each a non-empty set of heading attributes), its
 * roles, `definition`, the SHA-256 of its definition (64 lowercase hex digits), whether its definition is monotone, the exports of
 * other installations it imports (each once), and the exporter's pg_plan_advice items for its view's query, in order,
 * targets relative to its top (none when advice is off).
 */
export interface ExportInterface {
	readonly layer: string
	readonly name: string
	readonly heading: NonEmpty<Attribute>
	readonly keys: ReadonlyArray<NonEmpty<string>>
	readonly roles: NonEmpty<ConsumerRole>
	readonly definition: string
	readonly monotone: boolean
	readonly imports: ReadonlyArray<{ readonly installation: string; readonly export: string }>
	readonly advice: ReadonlyArray<AdviceItem>
}

/** A relation of a plan advice item names: its alias, in the outermost query or in a named subplan. */
export interface AdviceTarget {
	readonly alias: string
	readonly plan:
		| { readonly kind: "outermost" }
		| { readonly kind: "subplan"; readonly name: string }
}

/** A join order: one relation, a fixed order of orders, or a free set of relations. */
export type JoinOrder =
	| { readonly kind: "rel"; readonly target: AdviceTarget }
	| { readonly kind: "fixed"; readonly items: NonEmpty<JoinOrder> }
	| { readonly kind: "free"; readonly targets: NonEmpty<AdviceTarget> }

/** A join's inner side: one relation, or a set of them. */
export type InnerSide =
	| { readonly kind: "rel"; readonly target: AdviceTarget }
	| { readonly kind: "set"; readonly targets: NonEmpty<AdviceTarget> }

/** A schema-qualified name. */
export interface QualName {
	readonly schema: string
	readonly name: string
}

/** One pg_plan_advice item, structured: a join order, a join method, a scan, a semijoin's uniqueness, or no Gather. */
export type AdviceItem =
	| { readonly kind: "joinOrder"; readonly items: NonEmpty<JoinOrder> }
	| {
			readonly kind: "joinMethod"
			readonly method:
				| "hashJoin"
				| "nestedLoopPlain"
				| "nestedLoopMaterialize"
				| "nestedLoopMemoize"
				| "mergeJoinPlain"
				| "mergeJoinMaterialize"
			readonly inner: InnerSide
	  }
	| { readonly kind: "indexScan"; readonly target: AdviceTarget; readonly index: QualName }
	| { readonly kind: "indexOnlyScan"; readonly target: AdviceTarget; readonly index: QualName }
	| { readonly kind: "seqScan"; readonly target: AdviceTarget }
	| { readonly kind: "tidScan"; readonly target: AdviceTarget }
	| { readonly kind: "semijoinUnique"; readonly inner: InnerSide }
	| { readonly kind: "semijoinNonUnique"; readonly inner: InnerSide }
	| { readonly kind: "noGather"; readonly target: AdviceTarget }
