# The schema description (format `grizzle.desc`, version 3)

This is the normative specification of the schema description (`SemanticDesc`), the one input of grizzle's engine
(`grizzle-compile`) and the contract between the two APIs that write it (the TypeScript API,
`@bjornpagen/grizzle/schema`, and the Idris API, `grizzle-edsl`) and the engine that reads it
(`Grizzle.Desc.Decode.decodeDesc`; `Grizzle.Desc.Encode.encodeDesc` and `descDigest` write it back and hash it). Its TypeScript form is `packages/schema/src/desc.ts`, member for member; where the two differ,
this document is right and the code is a bug. Its names are the semantic vocabulary of architecture 1.4: base and
derived relations, keys, inclusion dependencies, tuple and denial constraints, refinement, sum and enumerated types,
Datalog rules of atoms, selections and projections, semijoins and antijoins, nested relations, update programs,
principals and policies over claims.

A schema description describes one installation: its root schema layer and every layer below it, with every
declaration that names them. It holds no span, file path or module: one schema written in TypeScript and in Idris is
one text and one digest. Where each node was built, and which module exports each declaration, ride beside it in the
compile input's two sidecars, so every refusal of the engine still names a line of the author's code.

## 1. The wire form

The engine reads one **compile input** per installation:

| Node | Members |
|---|---|
| `CompileInput` | `format: "grizzle.desc"`, `version: 3`, `description: SemanticDesc`, `spans: SpanTable`, `emit: EmitMap` |
| `SpanTable` | `files: string[]` **set** (every file a span names, by its path from the project root), `spans: NodeSpan[]` **seq** (ascending by `node`, each node once) |
| `NodeSpan` | `node: int` (a node's preorder index in `description`, item 10), `file: int` (an index into `files`), `line: int`, `column: int` (1-based) |
| `EmitMap` | `exports: Export[]` **set** |
| `Export` | `kind: DeclKind`, `name` (the declaration's name), `module` (the schema module, by its path from the project root), `export` (its identifier there) |

`DeclKind` is one of `schema refinement enumeration sum relation lockGroup function claims query updateProgram principal
loginRole endpoint flow`. A path is `/`-separated, from the directory of `grizzle.config.ts`, with no `.` segment and
`..` segments only first.

Its one wire format is **canonical JSON**, UTF-8, with no byte order mark and no trailing newline:

1. **Values.** JSON objects, arrays, strings, booleans and integers. There is no `null`, no fraction, no exponent and
   no number outside `[-(2^53 - 1), 2^53 - 1]`; `-0` is not a number of the format. Exact values of any size (an
   `int8`, a `numeric`) are strings inside `Value` nodes (section 2.5), never JSON numbers.
2. **Every member present, no other member.** Each object has exactly the members its node lists. No member is
   optional: an absence is an arm of a sum that names it (`{"kind":"none"}`, `{"kind":"unbounded"}`,
   `{"kind":"opaque"}`), or an empty array where the array may be empty.
3. **Member order.** Every member name is ASCII. An object's members are written sorted by the bytes of their names.
4. **Whitespace.** None outside strings.
5. **Strings.** NFC, with no lone surrogate. Written as ECMAScript's `JSON.stringify` writes them: `"` and `\`
   escaped, U+0008, U+0009, U+000A, U+000C and U+000D as `\b \t \n \f \r`, every other code point below U+0020 as
   `\u00xx` (lowercase hex), every other code point as itself.
6. **Integers.** In decimal, a leading `-` for a negative one, no leading zero (but `0` itself).
7. **Sets and sequences.** Every array is a *set* or a *sequence* (section 2 says which, member by member). A sequence
   is written in its order, which is meaning. A set is written sorted ascending by the bytes of each element's
   canonical text, and holds no two equal elements.
8. **Digest.** An installation's identity is `descDigest`, the lowercase hexadecimal SHA-256 of the bytes
   `grizzle.desc.v3`, one 0x00 byte, then the canonical text of `description`. The sidecars are never hashed: a
   description moved to other lines, files or modules has the same digest, and one whose sets were built in another
   order has the same text and the same digest.
9. **JCS.** Every member name is ASCII and every number an integer in the safe range, so the canonical text is the
   JCS (RFC 8785) text of the same value: any JCS writer writes it.
10. **Preorder index.** The nodes of `description` are its JSON objects, numbered 0, 1, 2, ... in the order their `{`
    occurs in its canonical text (`description` itself is 0). A `NodeSpan` names a node by that number; a node with no
    span is located by its nearest spanned ancestor and its path from it.

**Reading.** A reader (`decodeInput`) accepts a text exactly when it is the canonical text of a compile input of this
version: it parses the JSON, checks every node against sections 1 and 2, writes the canonical text of what it read,
and requires that to be byte-identical to its input (`GZ0001`, non-canonical input). It refuses, naming the JSON path
of the first offending node, a text that is not JSON of this form; an unknown `format` or `version` (`GZ0002`); a
missing, extra or mistyped member; an unknown `kind`; an empty NonEmpty array; a set out of order or holding a
duplicate; members out of order; whitespace; a string not NFC; a `NodeSpan` naming no node of `description` or no
file. Every such refusal is a writer's bug, never the author's: an author's mistakes are refused by the writers and by
the engine's checker, at the author's span.

**Version.** Any change to a node of this document (a member, an arm, a set or sequence ruling) is a new version,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
stated here in the same change; a reader reads exactly its own version. No installation holds a description: every `grizzle generate`
writes it afresh from the schema modules, so the writer of the new version is its whole format migration.
=======
stated here in the same change. Each committed folder's snapshot holds the description that produced it. A
format change must account for that history when moving an installation forward.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
stated here in the same change. Each committed folder's snapshot holds the description that produced it. A
format change must account for that history when moving an installation forward.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
stated here in the same change. Each committed folder's snapshot holds the description that produced it. A
format change must account for that history when moving an installation forward.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
stated here in the same change. Each committed folder's snapshot holds the description that produced it. A
format change must account for that history when moving an installation forward.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

**What the TypeScript writer spans.** Every declaration (schema layer, refinement, enumerated and sum type, relation,
constraint, lock group, function, claims, policy, query, update program, principal, login role, endpoint, flow, task,
task group, root), every rule, atom and selection conjunct of a query, every change and read-back of an update program, and
every edge and spawn of a flow: the calls an author writes. An expression inside them is located by its spanned
ancestor and its path. The Idris writer spans declarations alone.

## 2. The nodes

Notation: `T[]` is an array, `T[]+` a NonEmpty array (at least one element), each marked **set** or **seq**. A name is
a non-empty string; its admissible spelling (an identifier PostgreSQL holds) is the checker's to refuse, at the node's
span.

### 2.1 The description and its schema layers

| Node | Members |
|---|---|
| `SemanticDesc` | `root: string` (the root layer's name), `schemas: Schema[]+` **seq** (every layer the root reaches, each once, each after all its bases, the root last; among layers that may come next, the least name first) |
| `Schema` | `name`, `bases: string[]` **set** (the layers it extends, by name; none for a root layer), `refinements: Refinement[]` **set**, `enumerations: Enumeration[]` **set**, `sums: SumType[]` **set**, `relations: Relation[]` **set**, `constraints: Constraint[]` **set**, `lockGroups: LockGroup[]` **set**, `functions: Fn[]` **set**, `claims: Claims[]` **set**, `policies: Policy[]` **set**, `queries: Query[]` **set**, `updatePrograms: UpdateProgram[]` **set**, `principals: Principal[]` **set**, `loginRoles: LoginRole[]` **set**, `endpoints: Endpoint[]` **set**, `flows: Flow[]` **set** |

A declaration belongs to the layer its author declared it on. Names are unique per kind across the whole
description; relations, queries and update programs share one namespace (a principal names each by name).

### 2.2 Types

`Type` (by `kind`):

| kind | Members | Meaning |
|---|---|---|
| `bool`, `int2`, `int4`, `int8`, `natural`, `float4`, `float8`, `money`, `date`, `timestamp`, `uuid`, `sha256`, `inet`, `cidr` | none | PostgreSQL's type of that name; `natural` is an `int8` at least 0; `timestamp` a `timestamptz` in microseconds; `sha256` a 32-byte digest |
| `numeric` | `precision: NumericPrecision` | `numeric` |
| `text` | `patterns: Pattern[]` **set**, `bytes: ByteBound` | text matching every pattern, at most `bytes` UTF-8 bytes; NFC always |
| `bytea` | `bytes: ByteBound`, `content: ByteContent` | `bytea` of at most `bytes` bytes (PostgreSQL's `octet_length` CHECK), stored exactly as given |
| `range` | `endpoint: Type` | a range over `endpoint` |
| `vector` | `dimensions: int` | `vector(dimensions)` |
| `search` | `configuration: "simple" \| "english"` | a text search document |
| `refinement` | `name` | the refinement type of that name |
| `sum` | `name` | the sum type of that name |
| `enum` | `name`, `only: EnumSubset` | one value of the enumerated type |
| `set` | `enumeration: string` | a set of the enumerated type's values |

| Node | Arms / members |
|---|---|
| `NumericPrecision` | `{kind:"any"}` (no typmod, every numeric value) \| `{kind:"integral"}` (no typmod, only integers, of any size: PostgreSQL holds it as `numeric` with a CHECK that its scale is 0, so a fraction is refused, never rounded) \| `{kind:"fixed", precision: int, scale: int}` |
| `Pattern` | `source: string`, `flags: ("s" \| "u")[]` **set**, holding `u` always (an arkregex pattern's source and flags; the engine refuses a construct PostgreSQL's ARE reads otherwise, naming it, and at run time PostgreSQL's domain CHECK alone checks values) |
| `ByteBound` | `{kind:"unbounded"}` (a text's patterns' bound, if any; a bytea's longest value) \| `{kind:"atMost", bytes: int}` |
| `ByteContent` | `{kind:"opaque"}` (any bytes) \| `{kind:"utf8"}` (a valid UTF-8 encoding, PostgreSQL's CHECK refusing any other, never normalized; text functions read its decode) |
| `EnumSubset` | `{kind:"every"}` \| `{kind:"some", values: string[]+ set}` |
| `Attribute` | `name`, `type: Type` |
| `Check` | `{kind:"none"}` \| `{kind:"check", predicate: Expr}` (leaves: `value`, and in a sum arm `field`) |
| `Refinement` | `name`, `base: Type`, `check: Check` (the refinement type `{ x : base \| check }`) |
| `Enumeration` | `name`, `values: {kind:"ordered", values: string[]+ seq}` (their comparison order) \| `{kind:"unordered", values: string[]+ set}` |
| `SumType` | `name`, `arms: SumArm[]+` **seq** (the order of its tags) |
| `SumArm` | `tag`, `attributes: Attribute[]` **set**, `check: Check` |

### 2.3 Relations

One concept for base and derived relations.

| Node | Arms / members |
|---|---|
| `Relation` | `name`, `key: string[]+` **seq**, `definition: Definition` |
| `Definition` | `{kind:"base", writeMode: WriteMode, attributes: BaseAttribute[]+ set}` \| `{kind:"derived", heading: Attribute[]+ set, body: RelationExpr}` |
| `WriteMode` | `{kind:"insertOnly"}` \| `{kind:"mutable", lockGroup}` (mutable within the lock group, whose key `key` leads with) |
| `BaseAttribute` | `name`, `type: Type`, `writing: Writing` |
| `Writing` | `{kind:"caller"}` \| `{kind:"transactionTime"}` \| `{kind:"computed", expr: Expr}` (leaves: `field`) \| `{kind:"position", order: PositionOrder}` |
| `PositionOrder` | `{kind:"unordered"}` \| `{kind:"by", attribute}` |

A derived relation's tuples are its body's: a derived relation proper, an aggregate over others (aggregation in its
rules), or a constant relation (a `values` body). Its heading states its attributes' types, which the engine checks
against the body. Its storage (computed, stored and maintained by delta rules, or elided) is the engine's decision,
never stated here. Keys beyond `key` are `key` constraints.

### 2.4 Constraints, lock groups, functions

| Node | Arms / members |
|---|---|
| `Side` | `relation`, `terms: Term[]+` **seq**, `where: Expr[]` **set** (conjuncts; leaves: `field`) |
| `Term` | `{kind:"attribute", attribute}` \| `{kind:"overlap", attribute}` (a range attribute: a temporal key or dependency) |
| `Slots` | `owner: string` (the owner relation), `count: string` (its attribute counting members) |
| `Constraint` | `name`, `disclosure: "hidden" \| "disclosed"` (whether a write it refuses may disclose that a tuple its caller cannot read exists: `disclosed` is the author's declaration; `hidden` the engine proves of every write), `rule: ConstraintRule` |
| `ConstraintRule` | `{kind:"key", side}` \| `{kind:"inclusion", from: Side, to: Side}` (an inclusion dependency) \| `{kind:"tuple", relation, predicate: Expr}` (a tuple constraint; leaves: `field`) \| `{kind:"denial", violations: RelationExpr}` (a denial constraint: its violations are empty) \| `{kind:"firstWriterWinsKey", relation}` \| `{kind:"denseSequence", relation, attribute}` \| `{kind:"sequence", member: Side, slots: Slots}` \| `{kind:"hierarchy", member: Side, slots: Slots, root: string[]+ seq}` |
| `LockGroup` | `name`, `key: Attribute[]+` **seq** (the attributes every member relation's key leads with), `firstInsert: "writeOnce" \| "any"`, `locking: "keyed" \| "bulk"` |
| `Fn` | `name`, `args: Attribute[]` **seq**, `returns: {kind:"scalar", type} \| {kind:"relation", heading: Attribute[]+ seq, rows: int}` (`rows`: the most tuples one call returns, at least 1; the optimizer keeps a correlated call under a proved outer cap by it, and a call that returns more is an error at run time), `language: "sql" \| "plpgsql"`, `volatility: "immutable" \| "stable" \| "volatile"`, `body: string` |

### 2.5 Expressions

`Value` (a literal's value): `{kind:"text", text}` \| `{kind:"integer", integer}` (decimal digits, a leading `-` for a
negative one, no leading zero) \| `{kind:"decimal", decimal}` (`-`? digits `.` digits) \| `{kind:"boolean", boolean}`
\| `{kind:"typed", type: Type, text}` (PostgreSQL's input text of `type`). The first four are typed by their context
(the engine's checker); `typed` states its type.

`Expr` (by `kind`):

| kind | Members | Where it may stand |
|---|---|---|
| `attribute` | `atom: int`, `attribute` | a rule: the attribute of the rule's atom at index `atom` (0-based) |
| `outer` | `attribute` | a nested relation's rule: an attribute of the enclosing query's projection |
| `param` | `name` | a query or update program: its parameter |
| `claim` | `claims`, `attribute` | a query, update program or policy: an attribute of the caller's claims of that name |
| `value` | none | a check: the checked value |
| `field` | `attribute` | a check, a computed attribute, a side, a policy: the tuple's attribute |
| `row` | `attribute` | a change's guard: the attribute of the tuple it writes |
| `input`, `output` | `attribute` | a den spawn: an attribute of the spawning context's input, or of the finished task's output |
| `element` | none | an `each` spawn: the sequence's element, a value |
| `elementAttribute` | `attribute` | an `each` spawn: an attribute of the sequence's element, a tuple |
| `transactionTime` | none | anywhere: the writing transaction's timestamp, a `timestamp` (the database's clock, never a host's) |
| `literal` | `value: Value` | anywhere |
| `compute` | `fn: ComputeFn`, `args: Expr[]` **seq** | anywhere |
| `compare` | `op: "eq" \| "ne" \| "lt" \| "le" \| "gt" \| "ge"`, `left`, `right` | anywhere |
| `and`, `or` | `args: Expr[]+` **set** | anywhere |
| `not` | `arg` | anywhere |
| `cond` | `pred`, `whenTrue`, `whenFalse` | anywhere |
| `between` | `arg`, `low`, `high` | anywhere |
| `in` | `arg`, `values: Value[]+` **set** | anywhere |
| `cast` | `to: Type`, `arg` | anywhere |
| `semijoin`, `antijoin` | `source: Source`, `bindings: Binding[]` **set** | queries, update programs, policies, sides' `where` |
| `call` | `function`, `args: Argument[]` **set** | queries, update programs |
| `constantAt` | `relation`, `attribute`, `key: Expr[]+` **seq** | anywhere: the attribute of a constant relation's tuple at a key |
| `constantHas` | `relation`, `key: Expr[]+` **seq** | anywhere: whether a constant relation holds the key |
| `sumTag` | `arg` | anywhere |
| `sumAttribute` | `arg`, `tag`, `attribute` | inside the `cases` arm of `tag` |
| `sumMake` | `sum`, `tag`, `attributes: Argument[]` **set** | anywhere |
| `cases` | `subject`, `arms: CaseArm[]+` **set** | anywhere |

`ComputeFn` is one of: `add sub mul div mod neg quot abs sign round trunc ceil floor gcd lcm power sqrt least greatest
widthBucket minScale lower upper width charLength octetLength utf16Length concat startsWith endsWith contains matches
translate lowerAscii lowercase collapse resolveReference cutBefore cutFrom trim replace isXsdPattern parseFloat8
parseNumeric sha256 utf8Text fromBase64 floatBits cosineDistance textDocument websearchMatches plainMatches
websearchRank plainRank websearchRankCd plainRankCd union intersection difference cardinality subset disjoint singleton
netWithin netStrictlyWithin netContains netStrictlyContains netOverlaps wall epochDay dateOfEpochDay pointIn allen
plusMillis utcHour framedSha256 shard` (`plusMillis(timestamp, int8)` a timestamp that many milliseconds later;
`utcHour(timestamp)` its UTC hour, an `int4`; `framedSha256(a1, ..., an)` a `sha256`, the
SHA-256 of the concatenation, in argument order and with no separator, of each argument's frame: its canonical text's
byte length in UTF-8 as an 8-byte big-endian unsigned integer, then that text in UTF-8. An argument's canonical text is
PostgreSQL's `::text` of it under the session settings `DateStyle` `ISO, YMD`, `IntervalStyle` `postgres`, `TimeZone`
`UTC`, `extra_float_digits` `1` and `bytea_output` `hex` (a text argument is itself; an integer its decimal digits);
an explicit digest the schema states, never one the engine derives; `shard(s, a1, ..., an)` the `int4` in `[0, s)`
that is the first eight bytes of `framedSha256(a1, ..., an)`, read big-endian and unsigned, modulo `s`, an `int4`
literal of at least 1: a shard the schema declares, its count stated).
Each takes its arguments positionally; `round` and `trunc` take the scale as their second argument (an `int4`
literal); `allen` takes its mask as its second argument (an `int4` literal) between its two ranges.

| Node | Members |
|---|---|
| `Binding` | `attribute`, `value: Expr` |
| `Argument` | `name`, `value: Expr` |
| `CaseArm` | `tag`, `value: Expr` |

### 2.6 Queries

| Node | Arms / members |
|---|---|
| `Query` | `name`, `cardinality: "many" \| "one"`, `params: Param[]` **set**, `body: RelationExpr` (`one`: exactly one tuple; a call finding none is refused `NotFound` unless the engine proves one exists) |
| `Param` | `name`, `type: ParamType` |
| `ParamType` | `{kind:"scalar", type: Type}` \| `{kind:"relation", heading: Attribute[]+ set}` \| `{kind:"pattern"}` (a regex a caller states, checked at the boundary) |
| `Source` | `{kind:"relation", name}` \| `{kind:"query", name, bind: Argument[] set}` (a query, its parameters bound) \| `{kind:"relationParam", name}` \| `{kind:"self"}` (a recursive rule's own tuples) \| `{kind:"call", function, args: Argument[] set}` |
| `Atom` | `source: Source`, `bindings: Binding[]` **set** (each an attribute of the source equated to a term) |
| `Head` | `{kind:"term", value: Expr}` (a grouping term where the rule aggregates) \| `{kind:"count"}` \| `{kind:"aggregate", fn: "sum" \| "mean" \| "min" \| "max", arg: Expr}` |
| `Projected` | `name`, `head: Head` |
| `Rule` | `atoms: Atom[]` **seq**, `selection: Expr[]` **set** (conjuncts), `projection: Projected[]+` **set** |
| `Ordering` | `attribute`, `direction: "asc" \| "desc"` |
| `Count` | `{kind:"literal", count: int}` \| `{kind:"param", name}` |
| `RelationExpr` | `{kind:"rules", arms: Rule[]+ set}` (the union of its rules) \| `{kind:"values", heading: Attribute[]+ set, tuples: Value[][] set}` (each tuple a value per heading attribute, in the heading's canonical order) \| `{kind:"recursive", heading: Attribute[]+ set, base: Rule[]+ set, inductive: Rule[]+ set}` (the least fixpoint) \| `{kind:"nest", input: RelationExpr, name, cardinality: "many" \| "one", child: RelationExpr}` (a nested relation) \| `{kind:"order", input, by: Ordering[]+ seq}` \| `{kind:"take", input, count: Count}` \| `{kind:"nearest", input, by: string, count: Count}` \| `{kind:"page", input, by: Ordering[]+ seq, form: "keyset" \| "bidirectional" \| "positioned"}` |

A result leaving the database is ordered by its key ascending unless an `order` or `page` expression states otherwise
(the canonical result order); a query states no order it does not need.

### 2.7 Update programs

| Node | Arms / members |
|---|---|
| `UpdateProgram` | `name`, `mode: "call" \| "load"`, `params: Param[]` **set**, `changes` (a NonEmpty **set** of `Change`), `reads: ReadBack[]` **set**, `expected: Expected[]` **set** (no two of one `arm` or one `constraint`) |
| `Expected` | `constraint: string` (a key or inclusion constraint the program can name, which one of the program's changes can raise), `arm: string` (the success arm the call answers with when it is raised, beside its refusals; every other constraint the program can raise is a refusal) |
| `Change` | `op: "insert" \| "put" \| "update" \| "delete"`, `relation`, `tuples: Tuples`, `guards: Expr[]` **set** (leaves: `row`, `param`, `claim`; the call is refused unless every guard holds of every tuple) |
| `Tuples` | `{kind:"param", name}` (a relation parameter) \| `{kind:"expr", body: RelationExpr}` |
| `ReadBack` | `name`, `body: RelationExpr` |

An update program is one program: `call` installs it as one `SECURITY DEFINER` PL/pgSQL function called once; `load`
copies its relation parameters into tables of its own by COPY and applies them in one call. Its changes are a set: the engine orders their
statements, and refuses two changes over one relation's key.

### 2.8 Access

| Node | Arms / members |
|---|---|
| `Claims` | `name`, `attributes: Attribute[]+` **set**, `source: {kind:"token", at: {kind:"payload"} \| {kind:"claim", claim}} \| {kind:"attested"}` (a verified Clerk token, its whole payload or one claim's object; or the server's attestation) |
| `PolicyTuples` | `{kind:"all"}` \| `{kind:"where", predicate: Expr}` (leaves: `field`, `claim`; joins by semijoins) |
| `PolicyRule` | `{kind:"read", attributes: string[]+ set, using: PolicyTuples}` \| `{kind:"insert", check: PolicyTuples}` \| `{kind:"update", attributes: string[]+ set, using: PolicyTuples, check: PolicyTuples}` \| `{kind:"delete", using: PolicyTuples}` |
| `Policy` | `principal`, `relation`, `rule: PolicyRule` |
| `Principal` | `name`, `claims: string[]` **set** (the `Claims` declarations it reads, each by its own source; none for an anonymous principal; a `Claims` whose source a request lacks holds no tuple), `reads: string[]` **set** (queries and relations), `updates: string[]` **set** (update programs), `releases: Release[]` **set**, `hiddenReads: string[]` **set** (relations its policies read outside its own read policies, through the policy reader's lookups) |
| `Release` | `relation` (a derived relation it may read beyond its policies' views), `kind: "guarded" \| "interactive"` |
| `LoginRole` | `name`, `principals: string[]+` **set**, `connections: int`, `slaMillis: int` |

A policy is an authorization view: read reaches the tuples `using` admits and sees only `attributes`; delete reaches
the tuples `using` admits; insert writes only tuples `check` admits; update reaches the tuples `using` admits, changes
only `attributes`, and leaves tuples `check` admits. A (principal, relation, operation) that no policy names is no
access. The engine
proves every program a principal names, and every endpoint serving it, inside the principal's policies (reads
determined by its policy views, update programs inside each operation's policy, no escalation, the error channel
included), and emits RLS and grants from the same policies.

### 2.9 Endpoints

| Node | Arms / members |
|---|---|
| `Endpoint` | `{kind:"mcp", name, title: string, loginRole, principal, description, apps: "reads" \| "readsAndWrites", tools: Tool[]+ set, resources: McpResource[] set}` (under `reads`, an app-visible tool whose program writes is refused) \| `{kind:"http", name, loginRole, principal, routes: Route[]+ set}` |
| `Confirm` | `{kind:"none"}` \| `{kind:"elicit", message: string, fields: ConfirmField[]` **seq**`}` (a write's tool alone: a person confirms each call over MCP's form elicitation, the form stating `message` and the call's arguments and asking `fields` in order, every one required; no two fields of one `name`) |
| `ConfirmField` | `{kind:"boolean", name, title, description}` \| `{kind:"text", name, title, description}` \| `{kind:"choice", name, title, description, options: ConfirmOption[]+` **seq**`}` (no two options of one `value`) |
| `ConfirmOption` | `value: string`, `title: string` |
| `Tool` | `program`, `title: string`, `confirm: Confirm`, `ui: {kind:"none"} \| {kind:"app", resource, visibility: Visibility} \| {kind:"viewless", visibility: Visibility}` |
| `Visibility` | `"model"` \| `"app"` \| `"both"` |
| `McpResource` | `{kind:"text", name, text}` \| `{kind:"app", name, html, csp: Csp, border: "prefers" \| "none"}` (an MCP App view, SEP-1865) |
| `Csp` | `connect: string[]` **set**, `resource: string[]` **set**, `frame: string[]` **set**, `baseUri: string[]` **set** (origins) |
| `Route` | `method: "GET" \| "POST"`, `path`, `program` |

### 2.10 den flows

| Node | Arms / members |
|---|---|
| `Flow` | `name`, `writer` (the principal its commits run as), `tasks: Task[]` **set**, `groups: TaskGroup[]` **set**, `roots: Root[]` **set**, `edges: Edge[]` **set**, `resources: FlowResource[]` **set**, `pauseHandles: string[]` **set** |
| `FlowResource` | `name`, `seats: int` (at least 1) |
| `Payload` | `attributes: PayloadAttribute[]` **set** (none is the empty tuple) |
| `PayloadAttribute` | `{kind:"flat", name, type: FlowType}` \| `{kind:"sequence", name, element: {kind:"value", type: FlowType} \| {kind:"tuple", attributes: FlowAttribute[]+ set}}` (ordered, positions from 0) \| `{kind:"tagged", name, arms: {tag, attributes: FlowAttribute[] set}[]+ seq}` |
| `FlowAttribute` | `name`, `type: FlowType` |
| `FlowType` | `{kind:"type", type: Type}` \| `{kind:"values", values: string[]+ seq}` (a literal union; den derives its enumeration) |
| `ErrorPayload` | `{kind:"never"}` \| `{kind:"payload", payload: Payload}` |
| `Again` | `{kind:"untilSettled"}` \| `{kind:"once"}` |
| `Due` | `{kind:"spawned"}` \| `{kind:"after", millis: int}` \| `{kind:"at", attribute}` (a `timestamp` flat attribute of the input) |
| `Commit` | `{kind:"nothing"}` \| `{kind:"through", updateProgram: string (of the writer principal), clock: {param, resolution: "millis" \| "micros"}[] set}` |
| `FlowRead` | `name`, `query: string`, `bind: Argument[]` **set** (leaves: `input`) |
| `Await` | `relation`, `key: Binding[]+` **set** (each key attribute of `relation` bound to an `input` leaf) |
| `Task` | `name`, `input: Payload`, `output: Payload`, `error: ErrorPayload`, `reads: FlowRead[]` **set**, `awaits: Await[]` **set**, `uses: string[]` **seq** (resources and pause handles, in the order it takes them), `retry: Again`, `waits: Again`, `due: Due`, `commit: Commit` |
| `Finish` | `reads: string[]` **set** (the child kinds whose endings it reads), `output: Payload`, `error: ErrorPayload`, `uses: string[]` **seq**, `retry: Again`, `waits: Again`, `commit: Commit` |
| `TaskGroup` | `name`, `input: Payload`, `start: Spawn[]` **seq**, `finish: Finish` (once all its children are finished) |
| `Root` | `name`, `trigger: Trigger`, `source: {kind:"given"} \| {kind:"derived", key: FlowAttribute[]+ set, query: string}`, `input: Payload`, `start: Spawn[]` **seq**, `finish: Finish`, `exclusive: {kind:"shared"} \| {kind:"exclusive", key: Expr (leaves: input), contended: "skip" \| "wait"}`, `window: {kind:"always"} \| {kind:"utcHours", opens: int, closes: int}`, `precondition: {kind:"none"} \| {kind:"idle", flows: string[]+ set}` |
| `Trigger` | `{kind:"schedule", cron: Cron, members: string[]+ set}` \| `{kind:"operator"}` \| `{kind:"app"}` |
| `Cron` | `minute`, `hour`, `dayOfMonth`, `month`, `dayOfWeek`: each `{kind:"every"} \| {kind:"at", values: int[]+ set}` (UTC; the writer expands every range and stride) |
| `Edge` | `name`, `from` (a task or task group kind), `to` (a task or task group kind, never a root), `spawns: Spawn[]` **seq** |
| `Spawn` | `{kind:"one", target, input: Argument[] set}` \| `{kind:"each", of: "input" \| "output", sequence (a sequence attribute of the context's input or output), target, input: Argument[] set}` \| `{kind:"byArm", attribute (a tagged output attribute), arms: {tag, spawns: Spawn[] seq}[]+ set}` (leaves: `input`, `output`, `element`, `elementAttribute`, literals, `compute`) |

`target` names the spawned task or task group. A start's context is its task group's or root's input; an edge's the
`from` kind's input and output.

## 3. Example

A schema module (`src/qti.schema.ts`):

```ts
import * as g from "@bjornpagen/grizzle/schema"
import { regex } from "arkregex"

export const Qti = g.schema("Qti")
export const ItemId = Qti.refinement("ItemId", g.str.matching(regex("^i_[0-9a-z]{1,32}$", "u")))
export const Item = Qti.relation("Item", { id: ItemId, title: g.str.bytes(200) }, ["id"])
```

Its compile input, as the TypeScript writer writes it (its canonical text is this, on one line, with no whitespace):

```json
{"description":{"root":"Qti","schemas":[{"bases":[],"claims":[],"constraints":[],"endpoints":[],"enumerations":[],"flows":[],"functions":[],"lockGroups":[],"loginRoles":[],"name":"Qti","policies":[],"principals":[],"queries":[],"refinements":[{"base":{"bytes":{"kind":"unbounded"},"kind":"text","patterns":[{"flags":["u"],"source":"^i_[0-9a-z]{1,32}$"}]},"check":{"kind":"none"},"name":"ItemId"}],"relations":[{"definition":{"attributes":[{"name":"id","type":{"kind":"refinement","name":"ItemId"},"writing":{"kind":"caller"}},{"name":"title","type":{"bytes":{"bytes":200,"kind":"atMost"},"kind":"text","patterns":[]},"writing":{"kind":"caller"}}],"kind":"base","writeMode":{"kind":"insertOnly"}},"key":["id"],"name":"Item"}],"sums":[],"updatePrograms":[]}]},"emit":{"exports":[{"export":"Item","kind":"relation","module":"src/qti.schema.ts","name":"Item"},{"export":"ItemId","kind":"refinement","module":"src/qti.schema.ts","name":"ItemId"},{"export":"Qti","kind":"schema","module":"src/qti.schema.ts","name":"Qti"}]},"format":"grizzle.desc","spans":{"files":["src/qti.schema.ts"],"spans":[{"column":22,"file":0,"line":4,"node":1},{"column":27,"file":0,"line":5,"node":2},{"column":25,"file":0,"line":6,"node":7}]},"version":3}
```

## 4. Who writes and reads it

- **Writers.** The command line (`grizzle generate`, packages/cli) runs each schema module the configuration names,
  collects what they export, and writes one compile input per installation through the TypeScript API's `descOf` and
  `encodeInput` (packages/schema). The Idris API's `emitDesc` writes the same description text for
  the same declarations (C-EDSL's acceptance).
- **Reader.** `grizzle-compile` reads it (`Grizzle.Desc.Decode.decodeDesc`; `Grizzle.Desc.Encode.encodeDesc` and
  `descDigest` write it back and hash it). Its acceptance (C-DESC) is this document:
  every corpus compile input read and written back byte-identical; permuted sets, one text and one digest.
