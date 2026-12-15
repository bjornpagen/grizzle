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
 * 8. An installation's identity is descDigest, the lowercase hexadecimal SHA-256 of the bytes `grizzle.desc.v<version>`,
 *    one 0x00 byte, then the canonical text of `description`. The sidecars are never hashed: a description moved to
 *    other lines, files or modules has the same digest, and one whose sets were built in another order has the same
 *    text and digest.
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
 * mistyped member; an unknown kind; an empty NonEmpty array; a set out of order or holding a duplicate; members out of
 * order; whitespace; a string not NFC; a NodeSpan naming no node of `description` or no file. Every such refusal is a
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
 *
 * Written from Grizzle.Desc.Spec by grizzle-core-desc-gen (compiler/core/test): edit the spec and run
 * `grizzle-core-desc-gen write <this directory>`, never this file. The drift test fails when the two differ.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
 *
 * Written from Grizzle.Desc.Spec by grizzle-core-desc-gen (compiler/core/test): edit the spec and run
 * `grizzle-core-desc-gen write <this directory>`, never this file. The drift test fails when the two differ.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 *
 * Written from Grizzle.Desc.Spec by grizzle-core-desc-gen (compiler/core/test): edit the spec and run
 * `grizzle-core-desc-gen write <this directory>`, never this file. The drift test fails when the two differ.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 *
 * Written from Grizzle.Desc.Spec by grizzle-core-desc-gen (compiler/core/test): edit the spec and run
 * `grizzle-core-desc-gen write <this directory>`, never this file. The drift test fails when the two differ.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 */

/**
 * The format's name and version. Any change to a node (a member, an arm, a set or sequence ruling) is a new version,
 * in the same change; a reader reads exactly its own version. No installation holds a description: every
 * `grizzle generate` writes it afresh from the schema modules, so the writer of a new version is its whole format
 * migration.
 */
export const descFormat = "grizzle.desc"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export const descVersion = 3
=======
export const descVersion = 42
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
export const descVersion = 43
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
export const descVersion = 43
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
export const descVersion = 44
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export type NonEmpty<T> = readonly [T, ...Array<T>]

/**
 * The compile input the command line hands the engine for one installation: the semantic description, which alone is
 * hashed and snapshotted, and two sidecars, never hashed: where each spanned node of it was built (SpanTable), and
 * which schema module exports each declaration (EmitMap). Its canonical JSON text is the wire form.
 */
export interface CompileInput {
	readonly format: typeof descFormat
	readonly version: typeof descVersion
	readonly description: SemanticDesc
	readonly spans: SpanTable
	readonly emit: EmitMap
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	readonly node: number
	readonly file: number
	readonly line: number
	readonly column: number
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly column: number
	readonly file: number
	readonly line: number
	readonly node: number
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

/** Which module exports each exported declaration, by its kind and name (a set). */
export interface EmitMap {
	readonly exports: ReadonlyArray<Export>
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export interface Export {
	readonly kind: DeclKind
	readonly name: string
	/** The schema module, by its path from the project root. */
	readonly module: string
	/** The export's identifier in that module. */
	readonly export: string
}
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export type Export =
	| {
			readonly kind: DeclKind
			/** The export's identifier in that module. */
			readonly export: string
			/** The schema module, by its path from the project root. */
			readonly module: string
			readonly name: string
	  }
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	"flow"
=======
	"flow",
	"snapshot"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	"flow",
	"snapshot"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	"flow",
	"snapshot"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	"flow",
	"snapshot"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly bases: ReadonlyArray<string>
	readonly claims: ReadonlyArray<Claims>
	readonly constraints: ReadonlyArray<Constraint>
	readonly endpoints: ReadonlyArray<Endpoint>
	readonly enumerations: ReadonlyArray<Enumeration>
	readonly flows: ReadonlyArray<Flow>
	readonly functions: ReadonlyArray<Fn>
	readonly lockGroups: ReadonlyArray<LockGroup>
	readonly loginRoles: ReadonlyArray<LoginRole>
	readonly name: string
	readonly policies: ReadonlyArray<Policy>
	readonly principals: ReadonlyArray<Principal>
	readonly psqlLogins: ReadonlyArray<PsqlLogin>
	readonly publications: ReadonlyArray<Publication>
	readonly queries: ReadonlyArray<Query>
	readonly refinements: ReadonlyArray<Refinement>
	readonly relations: ReadonlyArray<Relation>
	readonly snapshots: ReadonlyArray<Snapshot>
	readonly sums: ReadonlyArray<SumType>
	readonly updatePrograms: ReadonlyArray<UpdateProgram>
	readonly watches: ReadonlyArray<Watch>
}

/** A principal's typed claims: one tuple, its attributes typed. `claim` leaves read them. */
export interface Claims {
	readonly attributes: NonEmpty<Attribute>
	readonly name: string
	readonly shape: ClaimsShape
	readonly source: ClaimsSource
}

/** An attribute of a heading: its name and type. */
export interface Attribute {
	readonly name: string
	readonly type: Type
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
 * The types an attribute, a parameter or a literal has. A scalar kind is PostgreSQL's type of that name, but `natural`
 * is an int8 at least 0, `timestamp` a timestamptz in microseconds and `sha256` a 32-byte digest. `text` matches every
 * pattern and holds at most `bytes` UTF-8 bytes, NFC always. `bytea` holds at most `bytes` bytes (PostgreSQL's
 * octet_length CHECK), stored exactly as given, its content any bytes or valid UTF-8. `range` is a range over its
 * endpoint type, `vector` vector(dimensions), `search` a text search document. Named types (refinement, sum, enum, set)
 * refer by name: an `enum` is one value of the enumerated type (of `only` its values), a `set` a set of its values.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
 * A `pattern` is a regular expression a caller states (PostgreSQL's ARE), matched by `matches` under `flags`: the type
 * of a parameter or of a relation parameter's attribute only, never stored, compared or projected.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
 * A `pattern` is a regular expression a caller states (PostgreSQL's ARE), matched by `matches` under `flags`: the type
 * of a parameter or of a relation parameter's attribute only, never stored, compared or projected.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * A `pattern` is a regular expression a caller states (PostgreSQL's ARE), matched by `matches` under `flags`: the type
 * of a parameter or of a relation parameter's attribute only, never stored, compared or projected.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * A `pattern` is a regular expression a caller states (PostgreSQL's ARE), matched by `matches` under `flags`: the type
 * of a parameter or of a relation parameter's attribute only, never stored, compared or projected.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 */
export type Type =
	| { readonly kind: ScalarKind }
	| { readonly kind: "numeric"; readonly precision: NumericPrecision }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	| { readonly kind: "text"; readonly patterns: ReadonlyArray<Pattern>; readonly bytes: ByteBound }
	| { readonly kind: "bytea"; readonly bytes: ByteBound; readonly content: ByteContent }
	| { readonly kind: "range"; readonly endpoint: Type }
	| { readonly kind: "vector"; readonly dimensions: number }
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	| { readonly kind: "text"; readonly bytes: ByteBound; readonly patterns: ReadonlyArray<Pattern> }
	| { readonly kind: "range"; readonly endpoint: Type }
	| { readonly kind: "vector"; readonly dimensions: number }
	| { readonly kind: "bytea"; readonly bytes: ByteBound; readonly content: ByteContent }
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
	| { readonly kind: "search"; readonly configuration: SearchConfiguration }
	| { readonly kind: "refinement"; readonly name: string }
	| { readonly kind: "sum"; readonly name: string }
	| { readonly kind: "enum"; readonly name: string; readonly only: EnumSubset }
	| { readonly kind: "set"; readonly enumeration: string }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	| { readonly kind: "pattern"; readonly flags: ReadonlyArray<MatchFlag> }
	| { readonly kind: "inferred" }
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	| { readonly kind: "pattern"; readonly flags: ReadonlyArray<MatchFlag> }
	| { readonly kind: "inferred" }
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	| { readonly kind: "pattern"; readonly flags: ReadonlyArray<MatchFlag> }
	| { readonly kind: "inferred" }
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	| { readonly kind: "pattern"; readonly flags: ReadonlyArray<MatchFlag> }
	| { readonly kind: "inferred" }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** The most bytes a value holds: for a text none but its patterns', for a bytea its longest value; or a stated bound. */
export type ByteBound =
	| { readonly kind: "unbounded" }
	| { readonly kind: "atMost"; readonly bytes: number }
	| { readonly kind: "beside"; readonly fields: NonEmpty<Type> }

/**
 * A pattern a text matches: its source and its flags (a set holding `u`, and `s` where `.` matches a newline), as the
 * TypeScript API takes it from an arkregex pattern. The engine refuses a construct whose meaning PostgreSQL's ARE does
 * not share (a back-reference, a lookaround, a flag of another meaning), naming it, so the type checker's, the
 * compiler's and the database's readings of a pattern agree.
 */
export interface Pattern {
	readonly flags: ReadonlyArray<PatternFlag>
	readonly source: string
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

export const patternFlags = ["s", "u"] as const
export type PatternFlag = (typeof patternFlags)[number]

/**
 * What a bytea's bytes are: any bytes, or a valid UTF-8 encoding, PostgreSQL's CHECK refusing any other, stored exactly
 * as given and never normalized; text functions read its decode.
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export type ByteContent = { readonly kind: "opaque" } | { readonly kind: "utf8" }

/** The most bytes a value holds: for a text none but its patterns', for a bytea its longest value; or a stated bound. */
export type ByteBound =
	| { readonly kind: "unbounded" }
	| { readonly kind: "atMost"; readonly bytes: number }
=======
export type ByteContent =
	| { readonly kind: "opaque" }
	| { readonly kind: "utf8" }
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
export type ByteContent =
	| { readonly kind: "opaque" }
	| { readonly kind: "utf8" }
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
export type ByteContent =
	| { readonly kind: "opaque" }
	| { readonly kind: "utf8" }
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
export type ByteContent =
	| { readonly kind: "opaque" }
	| { readonly kind: "utf8" }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export const searchConfigurations = ["simple", "english"] as const
export type SearchConfiguration = (typeof searchConfigurations)[number]

/** Which values of an enumerated type a value is one of: every one, or the listed ones (a set). */
export type EnumSubset =
	| { readonly kind: "every" }
	| { readonly kind: "some"; readonly values: NonEmpty<string> }

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
 * attributes, each with how it is written, and its write mode, insert-only or mutable within a lock group. A derived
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
			readonly attributes: NonEmpty<BaseAttribute>
	  }
	| { readonly kind: "derived"; readonly heading: NonEmpty<Attribute>; readonly body: RelationExpr }

/** Insert-only, or mutable within its lock group (whose key the relation's key leads with). */
export type WriteMode =
	| { readonly kind: "insertOnly" }
	| { readonly kind: "mutable"; readonly lockGroup: string }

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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * A caller pattern's match flags (a set): `i` matches case-insensitively, `s` lets `.` and a negated bracket match a
 * line break. A pattern always reads code points (PostgreSQL's ARE in a UTF-8 database), so no flag states it. `i`
 * compares each code point with its other case under the database's C.UTF-8 ctype, one code point for one, never a
 * multi-character mapping (`ß` never matches `ss`).
 */
export const matchFlags = ["i", "s"] as const
export type MatchFlag = (typeof matchFlags)[number]

/**
 * How a token's claims hold the declaration's attributes: every one (`product`), or exactly one arm's (`sum`): the
 * first arm in the sequence whose every attribute decodes, decided once per call. An attribute of some arms only is
 * read only as one side of an `=` conjunct, false outside its arms.
 */
export type ClaimsShape =
	| { readonly kind: "product" }
	| { readonly kind: "sum"; readonly arms: NonEmpty<ClaimArm> }

/** One arm of a claims sum: its name and the attributes it carries, each one of the declaration's (a set). */
export interface ClaimArm {
	readonly attributes: NonEmpty<string>
	readonly name: string
}

/**
 * Where a claims record's facts come from: a verified Clerk token (its whole payload, or one claim's object), or the
 * server's attestation.
 */
export type ClaimsSource =
	| { readonly kind: "token"; readonly at: TokenAt }
	| { readonly kind: "attested" }

export type TokenAt =
	| { readonly kind: "payload" }
	| { readonly kind: "claim"; readonly claim: string }

/**
 * An integrity constraint: its name, whether a write refused by it may disclose that a tuple the caller cannot read
 * exists (`disclosed`, which its author declares) or may not (`hidden`, which the engine proves of every write it
 * compiles), and its rule.
 */
export interface Constraint {
	readonly disclosure: Disclosure
	readonly name: string
	readonly rule: ConstraintRule
}

export const disclosures = ["hidden", "disclosed"] as const
export type Disclosure = (typeof disclosures)[number]

/**
 * A constraint's rule: a key; an inclusion dependency; a tuple constraint; a denial constraint (its violations, a
 * relational expression, are empty); a first-writer-wins key; a dense sequence (an attribute numbering 0, 1, 2, ...
 * with no gap); a sequence (each owner's members at positions 0 ... n-1); a hierarchy; a fold (the
 * members of a sequence combined by a monoid in slot order: its step over the member, its group then its value, none
 * for count, then none or one (before, after) pair; its end over the owner, its key then one accumulated attribute).
 */
export type ConstraintRule =
	| { readonly kind: "key"; readonly side: Side }
	| { readonly kind: "inclusion"; readonly from: Side; readonly to: Side }
	| { readonly kind: "tuple"; readonly predicate: Expr; readonly relation: string }
	| { readonly kind: "denial"; readonly violations: RelationExpr }
	| { readonly kind: "firstWriterWinsKey"; readonly relation: string }
	| {
			readonly kind: "denseSequence"
			readonly attribute: string
			readonly relation: string
			readonly writing: SequenceWriting
	  }
	| {
			readonly kind: "sequence"
			readonly member: Side
			readonly slots: Slots
			readonly writing: SequenceWriting
	  }
	| {
			readonly kind: "hierarchy"
			readonly member: Side
			readonly root: NonEmpty<string>
			readonly slots: Slots
			readonly writing: SequenceWriting
	  }
	| {
			readonly kind: "fold"
			readonly end: Side
			readonly family: string
			readonly monoid: Monoid
			readonly step: Side
	  }
	| { readonly kind: "counted"; readonly member: Side; readonly slots: Slots }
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

/** One side of a key or inclusion dependency: a relation's terms, over its tuples meeting every `where` conjunct. */
export interface Side {
	readonly relation: string
	readonly terms: NonEmpty<Term>
	readonly where: ReadonlyArray<Expr>
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
 * A lock group: the tuples of every relation whose key leads with `key`'s attributes, taken as one per key value. A
 * relation is mutable only within one (WriteMode `mutable`).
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * A side's term: an attribute; a range attribute read for overlap (a temporal key or dependency); or a natural
 * attribute's predecessor, its value less one, defined only above zero, so a tuple whose attribute is 0 is no tuple of
 * the side.
 */
export type Term =
	| { readonly kind: "attribute"; readonly attribute: string }
	| { readonly kind: "overlap"; readonly attribute: string }
	| { readonly kind: "pred"; readonly attribute: string }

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
	| { readonly kind: "claim"; readonly attribute: string; readonly claims: string }
	| { readonly kind: "value" }
	| { readonly kind: "field"; readonly attribute: string }
	| { readonly kind: "row"; readonly attribute: string }
	| { readonly kind: "input"; readonly attribute: string }
	| { readonly kind: "output"; readonly attribute: string }
	| { readonly kind: "element" }
	| { readonly kind: "elementAttribute"; readonly attribute: string }
	| { readonly kind: "transactionTime" }
	| { readonly kind: "literal"; readonly value: Value }
	| { readonly kind: "compute"; readonly args: ReadonlyArray<Expr>; readonly fn: ComputeFn }
	| { readonly kind: "compare"; readonly left: Expr; readonly op: CompareOp; readonly right: Expr }
	| { readonly kind: "and"; readonly args: NonEmpty<Expr> }
	| { readonly kind: "or"; readonly args: NonEmpty<Expr> }
	| { readonly kind: "not"; readonly arg: Expr }
	| { readonly kind: "cond"; readonly pred: Expr; readonly whenFalse: Expr; readonly whenTrue: Expr }
	| { readonly kind: "between"; readonly arg: Expr; readonly high: Expr; readonly low: Expr }
	| { readonly kind: "in"; readonly arg: Expr; readonly values: NonEmpty<Value> }
	| { readonly kind: "cast"; readonly arg: Expr; readonly to: Type }
	| { readonly kind: "semijoin"; readonly bindings: ReadonlyArray<Binding>; readonly source: Source }
	| { readonly kind: "antijoin"; readonly bindings: ReadonlyArray<Binding>; readonly source: Source }
	| { readonly kind: "call"; readonly args: ReadonlyArray<Argument>; readonly function: string }
	| {
			readonly kind: "constantAt"
			readonly attribute: string
			readonly key: NonEmpty<Expr>
			readonly relation: string
	  }
	| { readonly kind: "constantHas"; readonly key: NonEmpty<Expr>; readonly relation: string }
	| { readonly kind: "sumTag"; readonly arg: Expr }
	| { readonly kind: "sumAttribute"; readonly arg: Expr; readonly attribute: string; readonly tag: string }
	| {
			readonly kind: "sumMake"
			readonly attributes: ReadonlyArray<Argument>
			readonly sum: string
			readonly tag: string
	  }
	| { readonly kind: "cases"; readonly arms: NonEmpty<CaseArm>; readonly subject: Expr }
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

/** A value as written: typed by its context (text, integer, decimal, boolean), or by its stated type and text. */
export type Value =
	| { readonly kind: "text"; readonly text: string }
	| { readonly kind: "integer"; readonly integer: string }
	| { readonly kind: "decimal"; readonly decimal: string }
	| { readonly kind: "boolean"; readonly boolean: boolean }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	| { readonly kind: "typed"; readonly type: Type; readonly text: string }

export const compareOps = ["eq", "ne", "lt", "le", "gt", "ge"] as const
export type CompareOp = (typeof compareOps)[number]
=======
	| { readonly kind: "typed"; readonly text: string; readonly type: Type }
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	| { readonly kind: "typed"; readonly text: string; readonly type: Type }
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	| { readonly kind: "typed"; readonly text: string; readonly type: Type }
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	| { readonly kind: "typed"; readonly text: string; readonly type: Type }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * least 1: a shard the schema declares, its count stated.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * least 1: a shard the schema declares, its count stated. `sumDigest(cell)` is a sha256, a sum value's identity
 * image: the SHA-256 of its arm's handle's SHA-256, then each of the arm's fields' images in declared order, each
 * of the one width its type fixes (a boolean 1 byte; int2, int4, int8 and a natural their big-endian bytes; a float
 * its binary64 bits, a real widened, every NaN 0x7ff8000000000000; a text, an integral numeric's decimal text, any
 * other numeric's trimmed text, an inet's and a cidr's text the SHA-256 of its UTF-8; a sha256 its 32 bytes; an
 * enumeration's handle its SHA-256; a uuid its 16 bytes; a date its days from 2000-01-01 as 4 bytes; a set the
 * SHA-256 of its members' handles' SHA-256s in code point order; no other type has an image, so a sum holding one
 * has no sumDigest), so two values have one image exactly where they are of one arm and every field is one value.
 * `hmacSha256(key, message)` is a bytea, RFC 2104's HMAC-SHA256 of the message under the key, each a bytea or a
 * text (its UTF-8): the SHA-256 of the key padded to 64 bytes (a key of more than 64 bytes its SHA-256 first) XOR
 * 0x5c repeated, then the SHA-256 of that key XOR 0x36 repeated and the message, 32 bytes.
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	"epochMicros",
	"epochMillis",
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	"epochMicros",
	"epochMillis",
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	"epochMicros",
	"epochMillis",
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	"epochMicros",
	"epochMillis",
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	"epochDay",
	"dateOfEpochDay",
	"pointIn",
	"allen",
	"plusMillis",
	"utcHour",
	"framedSha256",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	"shard",
	"sumDigest",
	"hmacSha256"
] as const
export type ComputeFn = (typeof computeFns)[number]

export const compareOps = ["eq", "ne", "lt", "le", "gt", "ge"] as const
export type CompareOp = (typeof compareOps)[number]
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

/** An attribute of a source equated to a term. A set, by attribute. */
export interface Binding {
	readonly attribute: string
	readonly value: Expr
}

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
/**
 * What an atom reads: a relation, a query with its parameters bound, a relation parameter, an update program's let,
 * the recursion's own tuples, or a function's.
 *
 * `added`: The tuples of `relation` now that were not in it before the call: in a stratum's changes and lets, now is the
 * state the strata before it left; in a read-back, the state after the last.
 *
 * `sumArm`: One arm of a sum cell read as rows: the arm's fields, one row where `cell` (a term over the atoms before it) is in
 * the arm `tag`, none where it is in another.
 *
 * `request`: A den root's request relation, by the root itself: den's expansion resolves it, in the reader's layer, to the
 * relation of the one flow declaring the root.
 *
 * `requestSequence`: A den root's request sequence relation of its input sequence field `field`, by the root itself (den's expansion
 * resolves it).
 */
export type Source =
	| { readonly kind: "relation"; readonly name: string }
	| {
			readonly kind: "query"
			readonly bind: ReadonlyArray<Argument>
			readonly name: string
			readonly rows: ReadonlyArray<RowsArgument>
	  }
	| { readonly kind: "relationParam"; readonly name: string }
	| { readonly kind: "let"; readonly name: string }
	| { readonly kind: "self" }
	| { readonly kind: "call"; readonly args: ReadonlyArray<Argument>; readonly function: string }
	| BuiltinSource
	| { readonly kind: "added"; readonly relation: string }
	| { readonly kind: "sumArm"; readonly cell: Expr; readonly tag: string }
	| { readonly kind: "request"; readonly root: string }
	| { readonly kind: "requestSequence"; readonly field: string; readonly root: string }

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
/** A named argument of a call, or an attribute of a made value. A set, by name. */
export interface Argument {
	readonly name: string
	readonly value: Expr
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export interface CaseArm {
	readonly tag: string
	readonly value: Expr
}

export type ParamType =
	| { readonly kind: "scalar"; readonly type: Type }
	| { readonly kind: "relation"; readonly heading: NonEmpty<Attribute> }
	| { readonly kind: "pattern" }

export interface Param {
	readonly name: string
	readonly type: ParamType
}

/** What an atom reads: a relation, a query with its parameters bound, a relation parameter, the recursion's own tuples, or a function's. */
export type Source =
	| { readonly kind: "relation"; readonly name: string }
	| { readonly kind: "query"; readonly name: string; readonly bind: ReadonlyArray<Argument> }
	| { readonly kind: "relationParam"; readonly name: string }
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * A bound query's relation parameter `name` bound to rows `value`, a relation expression in the reading rule's scope
 * (a reader's own relation parameter is the one-atom rule over it), whose heading is the parameter's, exactly:
 * evaluated once per call. A set, by name.
 */
export interface RowsArgument {
	readonly name: string
	readonly value: RelationExpr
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			readonly heading: NonEmpty<Attribute>
			readonly base: NonEmpty<Rule>
=======
			readonly base: NonEmpty<Rule>
			readonly heading: NonEmpty<Attribute>
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			readonly base: NonEmpty<Rule>
			readonly heading: NonEmpty<Attribute>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			readonly base: NonEmpty<Rule>
			readonly heading: NonEmpty<Attribute>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			readonly base: NonEmpty<Rule>
			readonly heading: NonEmpty<Attribute>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			readonly inductive: NonEmpty<Rule>
	  }
	| {
			readonly kind: "nest"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
 * A key or inclusion constraint the program can name, which one of its changes can raise, answered as the success arm
 * `arm` beside the call's refusals. Every other constraint the program can raise is a refusal.
 */
export interface Expected {
	readonly constraint: string
	readonly arm: string
}

/** Where a claims record's facts come from: a verified Clerk token (its whole payload, or one claim's object), or the server's attestation. */
export type ClaimsSource =
	| {
			readonly kind: "token"
			readonly at: { readonly kind: "payload" } | { readonly kind: "claim"; readonly claim: string }
	  }
	| { readonly kind: "attested" }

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
 * An endpoint serving one principal under one login role: an MCP endpoint (its title, description, tools and resources;
 * under `apps: "reads"`, an app-visible tool whose program writes is refused), or HTTP routes.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			readonly cardinality: Cardinality
			readonly child: RelationExpr
			readonly input: RelationExpr
			readonly name: string
	  }
	| { readonly kind: "order"; readonly by: NonEmpty<Ordering>; readonly input: RelationExpr }
	| { readonly kind: "take"; readonly count: Count; readonly input: RelationExpr }
	| { readonly kind: "nearest"; readonly by: string; readonly count: Count; readonly input: RelationExpr }
	| {
			readonly kind: "page"
			readonly by: NonEmpty<Ordering>
			readonly form: PageForm
			readonly input: RelationExpr
	  }

/** A Datalog rule: its atoms (a sequence; `attribute` leaves index it), its selection (conjuncts), its projection. */
export interface Rule {
	readonly atoms: ReadonlyArray<Atom>
	readonly projection: NonEmpty<Projected>
	readonly selection: ReadonlyArray<Expr>
}

/** An atom of a rule: its source, and its attributes equated to terms. */
export interface Atom {
	readonly bindings: ReadonlyArray<Binding>
	readonly source: Source
}

/** A projected attribute of a rule: its name and its value. */
export interface Projected {
	readonly head: Head
	readonly name: string
}

/** A projected attribute's value: a term (a grouping term where the rule aggregates), or an aggregate. */
export type Head =
	| { readonly kind: "term"; readonly value: Expr }
	| { readonly kind: "count" }
	| { readonly kind: "aggregate"; readonly arg: Expr; readonly fn: AggregateFn }

export const aggregateFns = ["sum", "mean", "min", "max"] as const
export type AggregateFn = (typeof aggregateFns)[number]

/**
 * How many tuples a read answers: `many`, any number; `nonEmpty`, at least one; `one`, exactly one. `nonEmpty` and
 * `one` are proved where the read is compiled, never checked when it runs: at least one by a chain of inclusion laws
 * from a driver row whose existence the call's own structure premises (a den task's input row) to every atom the
 * read reads, and at most one by keys its parameters and the driver bind. A read not so proved is refused.
 */
export const cardinalities = ["many", "nonEmpty", "one"] as const
export type Cardinality = (typeof cardinalities)[number]

/** An attribute an order or a page sorts by, and its direction. */
export interface Ordering {
	readonly attribute: string
	readonly direction: Direction
}

export const directions = ["asc", "desc"] as const
export type Direction = (typeof directions)[number]

/** How many tuples a take or a nearest keeps: a literal count, or a parameter's. */
export type Count =
	| { readonly kind: "literal"; readonly count: number }
	| { readonly kind: "param"; readonly name: string }

export const pageForms = ["keyset", "bidirectional", "positioned"] as const
export type PageForm = (typeof pageForms)[number]

/**
 * A set-returning builtin, its heading its PostgreSQL function's row type (`at` an int8 place from 0, a piece of text
 * a text), each argument a term over the atoms before it: `rest` {rest}, `split` {at, piece}, `splitLast` {before,
 * after}, `tokens` {at, token}, `series` {at}. A separator is one Unicode scalar value but U+0000.
 */
export type BuiltinSource =
	| { readonly kind: "rest"; readonly prefix: Expr; readonly text: Expr }
	| { readonly kind: "series"; readonly high: Expr; readonly low: Expr }
	| { readonly kind: "split"; readonly separator: string; readonly text: Expr }
	| { readonly kind: "splitLast"; readonly separator: string; readonly text: Expr }
	| { readonly kind: "tokens"; readonly text: Expr }

/** One arm of a `cases` expression: the sum's tag it answers and its value. */
export interface CaseArm {
	readonly tag: string
	readonly value: Expr
}

/**
 * How a dense sequence's, a sequence's or a hierarchy's positions are written: by the caller (the constraint checks
 * them), or as a position attribute the constraint owns (Writing `position`), with how a migration that adds it
 * numbers the tuples it finds in each group. A position attribute has exactly one owning constraint.
 */
export type SequenceWriting =
	| { readonly kind: "caller" }
	| { readonly kind: "position"; readonly order: PositionOrder }

/**
 * How a migration that adds positions numbers the tuples it finds in each group: none may share one, or by an
 * attribute.
 */
export type PositionOrder =
	| { readonly kind: "unordered" }
	| { readonly kind: "by"; readonly attribute: string }

/** A sequence's or hierarchy's owner: the owner relation, and its attribute holding the members' count. */
export interface Slots {
	readonly count: string
	readonly owner: string
}

/** The closed monoids a fold combines by: count adds one per member, sum its value, max keeps the greater. */
export const monoids = ["count", "sum", "max"] as const
export type Monoid = (typeof monoids)[number]

/**
 * An endpoint: an MCP door (its title, description, tools and resources; under `apps: "reads"`, an app-visible tool
 * whose program writes is refused), each tool run on every login whose principal serves its program, the caller's
 * claims choosing one; or HTTP routes serving one principal under one login role.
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
export type Endpoint =
	| {
			readonly kind: "mcp"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			readonly name: string
			readonly title: string
			readonly loginRole: string
			readonly principal: string
			readonly description: string
			readonly apps: "reads" | "readsAndWrites"
			readonly tools: NonEmpty<Tool>
			readonly resources: ReadonlyArray<McpResource>
	  }
	| {
			readonly kind: "http"
			readonly name: string
			readonly loginRole: string
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			readonly apps: Apps
			readonly description: string
			readonly name: string
			readonly resources: ReadonlyArray<McpResource>
			readonly sqlTools: ReadonlyArray<SqlTool>
			readonly title: string
			readonly tools: NonEmpty<Tool>
	  }
	| {
			readonly kind: "http"
			readonly loginRole: string
			readonly name: string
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
			readonly principal: string
			readonly routes: NonEmpty<Route>
	  }

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** An MCP tool: a program of the endpoint's principal, and the view it shows (an MCP App resource), or none. A set. */
export interface Tool {
	readonly program: string
	readonly title: string
	readonly confirm: Confirm
	readonly ui:
		| { readonly kind: "none" }
		| { readonly kind: "app"; readonly resource: string; readonly visibility: Visibility }
		| { readonly kind: "viewless"; readonly visibility: Visibility }
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export const appsModes = ["reads", "readsAndWrites"] as const
export type Apps = (typeof appsModes)[number]

/** An MCP resource: a text, or an MCP App view (SEP-1865), its HTML document and its content security policy. */
export type McpResource =
	| { readonly kind: "text"; readonly name: string; readonly text: string }
	| {
			readonly kind: "app"
			readonly border: Border
			readonly csp: Csp
			readonly html: string
			readonly name: string
	  }

export const borders = ["prefers", "none"] as const
export type Border = (typeof borders)[number]

/** An app's CSP: each list a set of origins. */
export interface Csp {
	readonly baseUri: ReadonlyArray<string>
	readonly connect: ReadonlyArray<string>
	readonly frame: ReadonlyArray<string>
	readonly resource: ReadonlyArray<string>
}

/**
 * An MCP endpoint's read-only SQL tool, named by its psql login `login` (a login that is a member of no role, so SET
 * ROLE and RESET ROLE reach no grant it lacks), which is no other tool's name of the endpoint: an agent's statements,
 * each opened as a NO SCROLL cursor in a READ ONLY transaction under that login, its answer the rows that fit `budget`
 * characters of their JSON texts (a positive safe integer) and a count of the rest. Before any statement opens, its
 * `audit` (an update program of the endpoint's principal, its one parameter a relation of one text
 * attribute) is committed with the call's statements under the caller's claims; an audit refused reads nothing. A set.
 */
export interface SqlTool {
	readonly audit: string
	readonly budget: number
	readonly login: string
}

/** An MCP tool: a program of the endpoint's principal, and the view it shows (an MCP App resource), or none. A set. */
export interface Tool {
	readonly confirm: Confirm
	readonly program: string
	readonly title: string
	readonly ui: ToolUi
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
 * Whether a person confirms each call of a tool before it runs: `none`; or `elicit`, a write's alone, over MCP's form
 * elicitation: the form states `message` and the call's arguments, and asks `fields`, in order.
 */
export type Confirm =
	| { readonly kind: "none" }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	| { readonly kind: "elicit"; readonly fields: ReadonlyArray<ConfirmField>; readonly message: string }

/** A field a confirmation form asks, every one required: a yes or no, a text, or one of its options, in order. */
export type ConfirmField =
	| { readonly kind: "boolean"; readonly description: string; readonly name: string; readonly title: string }
	| { readonly kind: "text"; readonly description: string; readonly name: string; readonly title: string }
	| {
			readonly kind: "choice"
			readonly description: string
			readonly name: string
			readonly options: NonEmpty<ConfirmOption>
			readonly title: string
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

/** One option of a choice field: the value it answers and its title. */
export interface ConfirmOption {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly title: string
	readonly value: string
}

export type ToolUi =
	| { readonly kind: "none" }
	| { readonly kind: "app"; readonly resource: string; readonly visibility: Visibility }
	| { readonly kind: "viewless"; readonly visibility: Visibility }

/** Who may call a tool: the model, the views, or both. */
export const visibilities = ["model", "app", "both"] as const
export type Visibility = (typeof visibilities)[number]

/**
 * An HTTP route: its method, its path, and the program it calls. A set. A path is its segments in order, each a literal
 * text or a scalar parameter of the program the segment's text binds; a GET binds every parameter of its program by its
 * path, so each is a segment exactly once, and a POST binds by its path the parameters its path names and the rest by
 * its body.
 */
export interface Route {
	readonly method: Method
	readonly path: NonEmpty<PathSegment>
	readonly program: string
}

export const methods = ["GET", "POST"] as const
export type Method = (typeof methods)[number]

/** A segment of a route's path: a literal text, or a parameter of the route's program, by its name. */
export type PathSegment =
	| { readonly kind: "literal"; readonly text: string }
	| { readonly kind: "param"; readonly name: string }

/** An enumerated type: its values in declared order (their comparison order, a sequence), or unordered (a set). */
export interface Enumeration {
	readonly name: string
	readonly values: EnumValues
}

export type EnumValues =
	| { readonly kind: "ordered"; readonly values: NonEmpty<string> }
	| { readonly kind: "unordered"; readonly values: NonEmpty<string> }

/** A den flow: its writer principal, its task, task group and root kinds, edges, resources and pause handles (sets). */
export interface Flow {
	readonly edges: ReadonlyArray<Edge>
	readonly groups: ReadonlyArray<TaskGroup>
	readonly name: string
	readonly pauseHandles: ReadonlyArray<string>
	readonly resources: ReadonlyArray<FlowResource>
	readonly roots: ReadonlyArray<Root>
	readonly tasks: ReadonlyArray<Task>
	readonly writer: string
}

/**
 * An edge: from a task or task group kind to another (never a root), and the spawns it makes. A start's context is its
 * task group's or root's input; an edge's the `from` kind's input and output.
 */
export interface Edge {
	readonly from: string
	readonly name: string
	readonly spawns: ReadonlyArray<Spawn>
	readonly to: string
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
 * A spawn: one task or task group, one per element of a sequence attribute of the context's input or output, or per
 * arm of a tagged output attribute. `target` names the spawned task or task group.
 */
export type Spawn =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	| { readonly kind: "one"; readonly input: ReadonlyArray<Argument>; readonly target: string }
	| {
			readonly kind: "each"
			readonly input: ReadonlyArray<Argument>
			readonly of: SpawnOf
			readonly sequence: string
			readonly target: string
	  }
	| { readonly kind: "byArm"; readonly arms: NonEmpty<ArmSpawns>; readonly attribute: string }

export const spawnOfs = ["input", "output"] as const
export type SpawnOf = (typeof spawnOfs)[number]

/** The spawns a `byArm` spawn makes for one arm of its tagged attribute. */
export interface ArmSpawns {
	readonly spawns: ReadonlyArray<Spawn>
	readonly tag: string
}

export interface TaskGroup {
	readonly finish: Finish
	readonly input: Payload
	readonly name: string
	readonly start: ReadonlyArray<Spawn>
}

/** How a task group or root finishes, once all its children have: what it reads, outputs, and commits. */
export interface Finish {
	readonly commit: Commit
	readonly error: ErrorPayload
	readonly output: Payload
	readonly reads: ReadonlyArray<string>
	readonly retry: Again
	readonly uses: ReadonlyArray<string>
	readonly waits: Again
}

/**
 * What a task's ending commits: nothing, or a call of an update program of the flow's writer, its clock parameters
 * stated.
 */
export type Commit =
	| { readonly kind: "nothing" }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	| { readonly kind: "through"; readonly clock: ReadonlyArray<ClockEntry>; readonly updateProgram: string }
=======
	| {
			readonly kind: "through"
			readonly clock: ReadonlyArray<ClockEntry>
			readonly conflicts: ReadonlyArray<Conflict>
			readonly updateProgram: string
	  }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export interface ClockEntry {
	readonly param: string
	readonly resolution: Resolution
}

export const resolutions = ["millis", "micros"] as const
export type Resolution = (typeof resolutions)[number]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
=======
/**
 * An expected conflict of a commit's update program, by its arm, and the end of the kind it maps to: its done end
 * (den's own, in its next transaction, without the app's rows) or its typed fail end.
 */
export interface Conflict {
	readonly arm: string
	readonly end: ConflictEnd
}

export const conflictEnds = ["done", "failed"] as const
export type ConflictEnd = (typeof conflictEnds)[number]

>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export type ErrorPayload =
	| { readonly kind: "never" }
	| { readonly kind: "payload"; readonly payload: Payload }

/** A task's or task group's payload: its attributes (a set; none is the empty tuple). */
export interface Payload {
	readonly attributes: ReadonlyArray<PayloadAttribute>
}

/** A payload attribute: a flat one, an ordered sequence (positions from 0), or a tagged one of arms. */
export type PayloadAttribute =
	| { readonly kind: "flat"; readonly name: string; readonly type: FlowType }
	| { readonly kind: "sequence"; readonly element: PayloadElement; readonly name: string }
	| { readonly kind: "tagged"; readonly arms: NonEmpty<TaggedArm>; readonly name: string }

/** A den flow attribute's type: a type of the description, or a literal union of values (den derives its enumeration). */
export type FlowType =
	| { readonly kind: "type"; readonly type: Type }
	| { readonly kind: "values"; readonly values: NonEmpty<string> }

export type PayloadElement =
	| { readonly kind: "value"; readonly type: FlowType }
	| { readonly kind: "tuple"; readonly attributes: NonEmpty<FlowAttribute> }

export interface FlowAttribute {
	readonly name: string
	readonly type: FlowType
}

export interface TaggedArm {
	readonly attributes: ReadonlyArray<FlowAttribute>
	readonly tag: string
}

/** Whether a failed or waiting task runs again until it settles, or once. */
export type Again =
	| { readonly kind: "untilSettled" }
	| { readonly kind: "once" }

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
/** A resource of a flow: a pool of seats, each held by one task at a time. */
export interface FlowResource {
	readonly name: string
	readonly seats: number
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export interface Root {
	readonly exclusive: Exclusive
	readonly finish: Finish
	readonly input: Payload
	readonly name: string
	readonly precondition: Precondition
	readonly source: RootSource
	readonly start: ReadonlyArray<Spawn>
	readonly trigger: Trigger
	readonly window: Window
}

export type Exclusive =
	| { readonly kind: "shared" }
	| { readonly kind: "exclusive"; readonly contended: Contended; readonly key: Expr }

export const contentions = ["skip", "wait"] as const
export type Contended = (typeof contentions)[number]

export type Precondition =
	| { readonly kind: "none" }
	| { readonly kind: "idle"; readonly flows: NonEmpty<string> }

export type RootSource =
	| { readonly kind: "given" }
	| { readonly kind: "derived"; readonly key: NonEmpty<FlowAttribute>; readonly query: string }

export type Trigger =
	| { readonly kind: "schedule"; readonly cron: Cron; readonly members: NonEmpty<string> }
	| { readonly kind: "commanded" }

export interface Cron {
	readonly dayOfMonth: CronField
	readonly dayOfWeek: CronField
	readonly hour: CronField
	readonly minute: CronField
	readonly month: CronField
}

/** A cron field (UTC): every value, or the listed ones (the writer expands every range and stride). */
export type CronField =
	| { readonly kind: "every" }
	| { readonly kind: "at"; readonly values: NonEmpty<number> }

export type Window =
	| { readonly kind: "always" }
	| { readonly kind: "utcHours"; readonly closes: number; readonly opens: number }

export interface Task {
	readonly awaits: ReadonlyArray<KeyedRow>
	readonly commit: Commit
	readonly due: Due
	readonly error: ErrorPayload
	readonly founded: ReadonlyArray<KeyedRow>
	readonly input: Payload
	readonly name: string
	readonly output: Payload
	readonly reads: ReadonlyArray<FlowRead>
	readonly retry: Again
	/** The resources and pause handles it takes, in the order it takes them. */
	readonly uses: ReadonlyArray<string>
	readonly waits: Again
}

/**
 * A relation's tuple at a key, each key attribute bound from the task's input: a fact the task awaits, or one its
 * input is founded on (the input included in the relation).
 */
export interface KeyedRow {
	readonly key: NonEmpty<Binding>
	readonly relation: string
}

/** When a task is due: when spawned, a fixed time after, or at a timestamp attribute of its input. */
export type Due =
	| { readonly kind: "spawned" }
	| { readonly kind: "after"; readonly millis: number }
	| { readonly kind: "at"; readonly attribute: string }

/**
 * A declared read of a task: a query, its scalar parameters bound from the task's `input`, its relation parameters
 * to rows of the input's sequences.
 */
export interface FlowRead {
	readonly bind: ReadonlyArray<Argument>
	readonly name: string
	readonly query: string
	readonly rows: ReadonlyArray<FlowRows>
}

/**
 * A relation parameter of a task read bound to the rows of a sequence attribute of the task's input: one row an
 * element, each attribute of the parameter by a term over the element and the input.
 */
export interface FlowRows {
	readonly param: string
	readonly sequence: string
	readonly tuple: NonEmpty<Argument>
}

/**
 * A declared PostgreSQL function: its typed signature, volatility and body, the author's trusted text. A function
 * returning a relation states `rows`, the most tuples one call returns (at least 1): the optimizer keeps a correlated
 * call under a proved outer cap by it, and a call that returns more is an error at run time.
 */
export interface Fn {
	readonly args: ReadonlyArray<Attribute>
	readonly body: string
	readonly language: Language
	readonly name: string
	readonly returns: FnReturns
	readonly volatility: Volatility
}

export const languages = ["sql", "plpgsql"] as const
export type Language = (typeof languages)[number]

export type FnReturns =
	| { readonly kind: "scalar"; readonly type: Type }
	| { readonly kind: "relation"; readonly heading: NonEmpty<Attribute>; readonly rows: number }

export const volatilities = ["immutable", "stable", "volatile"] as const
export type Volatility = (typeof volatilities)[number]

/**
 * A lock group: the tuples of every relation whose key leads with `key`'s attributes, taken as one per key value. A
 * relation is mutable only within one (WriteMode `mutable`).
 */
export interface LockGroup {
	readonly firstInsert: FirstInsert
	readonly key: NonEmpty<Attribute>
	readonly locking: Locking
	readonly name: string
	readonly retention: Retention
}

export const firstInserts = ["writeOnce", "any"] as const
export type FirstInsert = (typeof firstInserts)[number]

/**
 * How a lock group's writers lock it: `keyed`, one lock per key a write holds; `bulk`, one lock per value of its grain
 * `by` (a non-empty set of the group key's attributes), which a batch write takes exclusively in place of its rows' keys
 * and a write of single keys takes shared beside each key's own.
 */
export type Locking =
	| { readonly kind: "keyed" }
	| { readonly kind: "bulk"; readonly by: NonEmpty<string> }

/**
 * Whether a lock group's rows are ever erased: kept for ever, or erasable at a key of the group by its one generated
 * erase program, which the principal `by` alone may call. `identity` names the refinement typing one column of the
 * group's key: every column of that type, in any relation, holds the group's key, so it belongs to the group.
 */
export type Retention =
	| { readonly kind: "kept" }
	| { readonly kind: "erasable"; readonly by: string; readonly identity: string }

/** A login role: the principals it serves (a set), its most connections, and its calls' deadline. */
export interface LoginRole {
	readonly connections: number
	readonly name: string
	readonly principals: NonEmpty<string>
	readonly slaMillis: number
}

/**
 * A policy: the rows of one relation one principal reaches, every tuple or those meeting a predicate. It states rows
 * alone: the operations and attributes the principal's roles hold are derived from the programs its logins serve, under
 * the policy's rows. A (principal, relation) no policy names is no access; a policy over a relation no program of its
 * principal touches is refused as dead. The engine proves every program inside its principal's policies and emits RLS
 * and grants from the policies' rows and the programs' proved touches.
 */
export interface Policy {
	readonly principal: string
	readonly relation: string
	readonly rows: PolicyTuples
}

/**
 * The tuples a policy admits: every tuple, or those meeting a predicate (leaves: `field`, `claim`; joins by
 * semijoins).
 */
export type PolicyTuples =
	| { readonly kind: "all" }
	| { readonly kind: "where"; readonly predicate: Expr }

/**
 * A principal: the claims its callers bring (none for an anonymous one), the programs it may call, each proved inside
 * its policies, its releases of derived relations, and its hidden reads. Sets.
 */
export interface Principal {
	/** The Claims declarations it reads, by name; none for an anonymous principal. A Claims whose source a request lacks holds no tuple. */
	readonly claims: ReadonlyArray<string>
	/** The relations its policies read outside its own read policies (through the policy reader's lookups). */
	readonly hiddenReads: ReadonlyArray<string>
	readonly name: string
	/** The layers it opens: a relation of one, which its programs touch and no scope rule or policy of it covers, is reached at every tuple. */
	readonly opens: ReadonlyArray<string>
	readonly reads: ReadonlyArray<string>
	/** The derived relations it may read beyond its policies' views, each released guarded or interactive. */
	readonly releases: ReadonlyArray<Release>
	/** The root kinds whose request it may write, by name; den resolves each to the one flow of the principal's layer declaring that root and grants the principal its request program and relation. */
	readonly requests: ReadonlyArray<string>
	/** Its scope rules, at most one a refinement. */
	readonly scopes: ReadonlyArray<Scope>
	readonly updates: ReadonlyArray<string>
}

export type Release =
	| { readonly kind: ReleaseKind; readonly relation: string }

export const releaseKinds = ["guarded", "interactive"] as const
export type ReleaseKind = (typeof releaseKinds)[number]

/**
 * A scope rule of a principal: every base relation with an attribute of the refinement `refinement` that the principal's
 * programs touch is reached only in its rows whose every such attribute equals the claim `claims.attribute`. The
 * refinement is nominal. A policy of the principal over a relation a scope rule covers is refused.
 */
export interface Scope {
	readonly attribute: string
	readonly claims: string
	readonly refinement: string
	readonly through: ScopeThrough
}

/**
 * How a scope's claim reaches its refinement's values: `claim`, the claim is the value; `mapping`, the `target` of the
 * one row of `relation` whose `source`, its key, equals the claim.
 */
export type ScopeThrough =
	| { readonly kind: "claim" }
	| { readonly kind: "mapping"; readonly relation: string; readonly source: string; readonly target: string }

/**
 * A psql login: a login role a person (or an MCP endpoint's SQL tool) reads through, holding the reads of its
 * principals (a set), and the most sessions it opens at once (its role's CONNECTION LIMIT, a positive safe integer).
 */
export interface PsqlLogin {
	readonly connections: number
	readonly name: string
	readonly principals: NonEmpty<string>
}

/**
 * A publication: a projection of one of this installation's relations (`attributes`, a set holding one of its keys)
 * offered to its recipients (a set), each an installation's root and one of its principals.
 */
export interface Publication {
	readonly attributes: NonEmpty<string>
	readonly name: string
	readonly recipients: NonEmpty<Recipient>
	readonly relation: string
}

export interface Recipient {
	readonly installation: string
	readonly principal: string
}

/** A query: its tuples of its cardinality. */
export interface Query {
	readonly body: RelationExpr
	readonly cardinality: Cardinality
	/** Predicates over the caller's claims and literals every call meets before the read runs, else it is refused (NotPermitted), never answered fewer rows; none for a read every bound caller may make. */
	readonly gates: ReadonlyArray<Expr>
	readonly name: string
	readonly params: ReadonlyArray<Param>
	/** What the call itself guarantees exists (Premise). */
	readonly premise: Premise
	/**
	 * A set: the relations the query reads whole, binding no column of them (no key, no index prefix), each a read of
	 * every row the query states it pays. A whole read of a relation this set does not name is refused (GZ0307).
	 */
	readonly scans: ReadonlyArray<string>
}

export interface Param {
	readonly name: string
	readonly type: ParamType
}

export type ParamType =
	| { readonly kind: "scalar"; readonly type: Type }
	| { readonly kind: "relation"; readonly heading: NonEmpty<Attribute> }

/**
 * What a call guarantees exists, the premise a read's proof of at least one row rests on: nothing (every parameter is
 * the caller's), or a row of `relation` the call holds, read by the query's atom 0 at its key, which its parameters
 * bind (a den task's read, inside the transaction holding its task's claim). Only den's lowering states one.
 */
export type Premise =
	| { readonly kind: "held"; readonly relation: string }
	| { readonly kind: "none" }

/** A refinement type `{ x : base | check }`. */
export interface Refinement {
	readonly base: Type
	readonly check: Check
	readonly name: string
}

/** A check on a value: none, or a predicate whose leaves read the checked value (`value`) or its attributes (`field`). */
export type Check =
	| { readonly kind: "none" }
	| { readonly kind: "check"; readonly predicate: Expr }

/**
 * A relation, base or derived alike, with its key. A base relation's tuples are written by update programs: its
 * attributes, each with how it is written, and its write mode, insert-only or mutable within a lock group. A derived
 * relation's tuples are its body's (a constant relation's body is a `values` expression); whether it is computed,
 * stored or elided is the engine's decision with proof, never the author's. Keys beyond `key` are `key` constraints.
 */
export interface Relation {
	readonly definition: Definition
	readonly name: string
}

/**
 * A relation's definition, each arm stating its key: a base relation's attributes and write mode, its key declared; a
 * derived relation's body, its heading the body's projection and its key the one the engine proves of the body, or
 * the author's (which the engine checks the body proves).
 */
export type Definition =
	| {
			readonly kind: "base"
			readonly attributes: NonEmpty<BaseAttribute>
			readonly key: NonEmpty<string>
			readonly writeMode: WriteMode
	  }
	| {
			readonly kind: "derived"
			readonly body: RelationExpr
			/** Predicates over the caller's claims and literals that every program reading the relation (directly or through another derived relation) meets before its statements run, else it is refused (NotPermitted), never answered fewer rows. */
			readonly gates: ReadonlyArray<Expr>
			readonly heading: NonEmpty<Attribute>
			readonly key: DerivedKey
	  }
	| {
			readonly kind: "imported"
			readonly heading: NonEmpty<Attribute>
			readonly key: NonEmpty<string>
			readonly source: ImportSource
	  }

export interface BaseAttribute {
	readonly name: string
	readonly type: Type
	readonly writing: Writing
}

/**
 * How a base attribute is written: by the update program's caller; as the transaction-time timestamp; as a stamp (the
 * call's time on its clock, microseconds since the Unix epoch); computed from the tuple's own attributes;
 * as a position, one past its group's greatest, by the insert that adds the tuple; or as an accumulator of the one
 * sequence or fold that names it, from `start` (its monoid's identity), by the program appending the family's members.
 */
export type Writing =
	| { readonly kind: "caller" }
	| { readonly kind: "transactionTime" }
	| { readonly kind: "stamp" }
	| { readonly kind: "computed"; readonly expr: Expr }
	| { readonly kind: "position" }
	| { readonly kind: "accumulated"; readonly start: Value }

/** Insert-only, keeping its clock, or mutable within its lock group (whose key the relation's key leads with). */
export type WriteMode =
	| { readonly kind: "insertOnly"; readonly clock: Clock }
	| { readonly kind: "mutable"; readonly lockGroup: string }

/**
 * An insert-only relation's clock: its own rows', or its lock group's (whose key the relation's key leads with), so its
 * stamps share the group's head.
 */
export type Clock =
	| { readonly kind: "own" }
	| { readonly kind: "group"; readonly lockGroup: string }

/** A derived relation's key: the one minimal key the engine proves of its body, or the author's, a sequence. */
export type DerivedKey =
	| { readonly kind: "inferred" }
	| { readonly kind: "declared"; readonly attributes: NonEmpty<string> }

/** Where an imported relation's rows come from: the publication of the installation whose root is `installation`. */
export interface ImportSource {
	readonly definition: ImportPin
	readonly installation: string
	readonly publication: string
	readonly publicationSchema: string
}

/**
 * The definition an import binds: the one its publisher's publication resolves to in this build (the publisher is an
 * installation of the same request), or a digest the author pinned, 64 lowercase hexadecimal digits (a released
 * definition: a publisher whose publication now digests otherwise is refused, never rebound).
 */
export type ImportPin =
	| { readonly kind: "sameBundle" }
	| { readonly kind: "pinnedDigest"; readonly digest: string }

/**
 * A snapshot: named bodies over shared parameters, every body read at one snapshot of the database (one READ ONLY
 * REPEATABLE READ transaction), its result a record of the bodies' results. Its name is in the queries' namespace, and
 * a principal reads it as it reads a query. Its parameters and its bodies are sets.
 */
export interface Snapshot {
	readonly bodies: NonEmpty<SnapshotBody>
	readonly name: string
	readonly params: ReadonlyArray<Param>
}

/**
 * One body of a snapshot: its field of the snapshot's result, its cardinality and its read over the snapshot's
 * parameters.
 */
export interface SnapshotBody {
	readonly body: RelationExpr
	readonly cardinality: Cardinality
	readonly name: string
	/** A set: the relations the body reads whole, as a query's scans: a whole read it does not name is refused (GZ0307). */
	readonly scans: ReadonlyArray<string>
}

/**
 * A sum type: its tags, an enumeration each of whose values tags exactly one arm (its order the sum's), and its arms
 * (a set, one per value), each tagged and with its attributes.
 */
export interface SumType {
	readonly arms: NonEmpty<SumArm>
	readonly name: string
	readonly tags: string
}

export interface SumArm {
	readonly attributes: ReadonlyArray<Attribute>
	readonly check: Check
	readonly tag: string
}

/**
 * An update program: one SECURITY DEFINER PL/pgSQL function, called once (`call`), or its relation parameters copied
 * by COPY into tables of its own and applied in one call (`load`). Its strata run in order, each a transition from the
 * state the one before it left; its read-backs read the state after the last, and every let. Its parameters,
 * read-backs, expected constraints and gates are sets; no two expected entries share an arm or a constraint; a let's
 * name is no parameter's and no other let's.
 */
export interface UpdateProgram {
	readonly expected: ReadonlyArray<Expected>
	/** Predicates over the caller's claims and literals every call must meet before any statement, else it is refused (NotPermitted); none for a program every bound caller may call. */
	readonly gates: ReadonlyArray<Expr>
	readonly mode: ProgramMode
	readonly name: string
	/** A sequence: the call's outcome, the first arm whose body yields a tuple in the call's final state, the last arm's body total; none for a program whose result is its commit and read-backs alone. */
	readonly outcome: ReadonlyArray<OutcomeArm>
	readonly params: ReadonlyArray<Param>
	readonly reads: ReadonlyArray<ReadBack>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	/** A set: the relations the program reads whole, in any of its terms or its laws (Query.scans). */
	readonly scans: ReadonlyArray<string>
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly strata: NonEmpty<Stratum>
}

/**
 * A key or inclusion constraint the program can name, which one of its changes can raise, answered as the success arm
 * `arm` beside the call's refusals. Every other constraint the program can raise is a refusal.
 */
export interface Expected {
	readonly arm: string
	readonly constraint: string
}

export const programModes = ["call", "load"] as const
export type ProgramMode = (typeof programModes)[number]

/**
 * One arm of an update program's outcome: its name, and its body, read in the call's final state, of at most one
 * tuple.
 */
export interface OutcomeArm {
	readonly arm: string
	readonly body: RelationExpr
}

export interface ReadBack {
	readonly body: RelationExpr
	readonly name: string
}

/**
 * A stratum: its lets, in order, each reading the lets before it, then its changes, a set, each reading the state the
 * strata before it left (never another change of its own stratum).
 */
export interface Stratum {
	readonly changes: NonEmpty<Change>
	readonly lets: ReadonlyArray<Let>
}

/**
 * One change of a stratum: its operation on a relation, written as one statement over the union of its branches'
 * tuples, each branch keeping its own guards (a union of two programs' changes of one operation on one relation, whose
 * guards differ). A stratum's changes are a set: the engine orders their statements, and refuses two changes over one
 * relation's key.
 */
export interface Change {
	readonly branches: NonEmpty<Branch>
	readonly op: ChangeOp
	readonly target: ChangeTarget
}

/**
 * One branch of a change: its tuples and its guards over each `row` (the call is refused unless every guard holds of
 * every tuple of the branch). A set.
 */
export interface Branch {
	readonly guards: ReadonlyArray<Expr>
	readonly tuples: Tuples
}

/** A change's tuples: a relation parameter of the update program, or a relational expression's. */
export type Tuples =
	| { readonly kind: "param"; readonly name: string }
	| { readonly kind: "let"; readonly name: string }
	| { readonly kind: "expr"; readonly body: RelationExpr }

export const changeOps = ["insert", "put", "update", "delete"] as const
export type ChangeOp = (typeof changeOps)[number]

/**
 * What a change writes: a relation, or a den root's request relation or one of its request sequences, each by the root
 * itself (den's expansion resolves it to the relation).
 */
export type ChangeTarget =
	| { readonly kind: "relation"; readonly name: string }
	| { readonly kind: "request"; readonly root: string }
	| { readonly kind: "requestSequence"; readonly field: string; readonly root: string }

/**
 * A let: a relation, named, evaluated once at its stratum's start (after every earlier stratum's changes), which the
 * stratum's and every later stratum's changes, lets after it and read-backs read by its name (a `let` source or
 * tuples), its value fixed though later changes write what it read. A relation parameter bound by `bind`.
 */
export interface Let {
	readonly body: RelationExpr
	readonly name: string
}

/** A watch: a declared query its readers re-read at most every `freshnessMillis` milliseconds (a positive count). */
export interface Watch {
	readonly freshnessMillis: number
	readonly name: string
	readonly query: string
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
