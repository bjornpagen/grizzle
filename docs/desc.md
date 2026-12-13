# Desc: the description of an installation (format `grizzle.desc`, version 1)

This is the normative specification of Desc, the one input of grizzle's engine (`grizzle-compile`) and the contract
between the two APIs that write it (the TypeScript API, `@bjornpagen/grizzle/schema`, and the Idris API,
`grizzle-edsl`) and the engine that reads it (`Grizzle.Desc.Codec`). Its TypeScript form is
`packages/schema/src/desc.ts`, member for member; where the two differ, this document is right and the code is a bug.

A Desc describes one installation: its root schema and every layer below it, with every declaration that names them:
domains, rosters, variants, relations, constraints, lock groups, functions, claims, access policies, queries, writes,
roles, logins, endpoints and den flows. It holds no span, file path or module: one schema written in TypeScript and in
Idris is one text and one digest. Where each node was built, and which module exports each declaration, ride beside it
in the compile input's two sidecars, so every refusal of the engine still names a line of the author's code.

## 1. The wire form

The engine reads one **compile input** per installation:

| Node | Members |
|---|---|
| `CompileInput` | `format: "grizzle.desc"`, `version: 1`, `desc: Desc`, `spans: SpanTable`, `emit: EmitMap` |
| `SpanTable` | `files: string[]` **set** (every file a span names, by its path from the project root), `spans: NodeSpan[]` **seq** (ascending by `node`, each node once) |
| `NodeSpan` | `node: int` (a node's preorder index in `desc`, section 1.10), `file: int` (an index into `files`), `line: int`, `column: int` (1-based) |
| `EmitMap` | `exports: Export[]` **set** |
| `Export` | `kind: DeclKind`, `name` (the declaration's name), `module` (the schema module, by its path from the project root), `export` (its identifier there) |

`DeclKind` is one of `schema domain roster variant relation lockGroup function claims query write role login endpoint
flow`. A path is `/`-separated, from the directory of `grizzle.config.ts`, with no `.` segment and `..` segments only
first.

Its one wire format is **canonical JSON**, UTF-8, with no byte order mark and no trailing newline:

1. **Values.** JSON objects, arrays, strings, booleans and integers. There is no `null`, no fraction, no exponent and
   no number outside `[-(2^53 - 1), 2^53 - 1]`; `-0` is not a number of the format. Exact values of any size (an
   `int8`, a `numeric`) are strings inside `Value` nodes (section 2.5), never JSON numbers.
2. **Every member present, no other member.** Each object has exactly the members its node lists. No member is
   optional: an absence is an arm of a sum that names it (`{"kind":"none"}`, `{"kind":"unbounded"}`,
   `{"kind":"anonymous"}`), or an empty array where the array may be empty.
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
   `grizzle.desc.v1`, one 0x00 byte, then the canonical text of `desc`. The sidecars are never hashed: a Desc moved
   to other lines, files or modules has the same digest, and a Desc whose sets were built in another order has the same
   text and the same digest.
9. **JCS.** Every member name is ASCII and every number an integer in the safe range, so the canonical text is the
   JCS (RFC 8785) text of the same value: any JCS writer writes it.
10. **Preorder index.** The nodes of `desc` are its JSON objects, numbered 0, 1, 2, ... in the order their `{` occurs
    in the canonical text of `desc` (`desc` itself is 0). A `NodeSpan` names a node by that number; a node with no
    span is located by its nearest spanned ancestor and its path from it.

**Reading.** A reader (`decodeDesc`) accepts a text exactly when it is the canonical text of a CompileInput of this
version: it parses the JSON, checks every node against sections 1 and 2, writes the canonical text of what it read,
and requires that to be byte-identical to its input (`GZ0001`, non-canonical input). It refuses, naming the JSON path
of the first offending node, a text that is not JSON; an unknown `format` or `version` (`GZ0002`); a missing, extra or
mistyped member; an unknown `kind`; an empty NonEmpty array; a set out of order or holding a duplicate; members out of
order; whitespace; a string not NFC; a `NodeSpan` naming no node of `desc` or no file. Every such refusal is a writer's
bug, never the author's: an author's mistakes are refused by the writers and by the engine's checker, at the author's
span.

**Version.** Any change to a node of this document (a member, an arm, a set or sequence ruling) is a new version,
stated here in the same change; a reader reads exactly its own version.

**What the TypeScript writer spans.** Every declaration (schema, domain, roster, variant, relation, field, constraint,
lock group, function, claims, policy, query, write, role, login, endpoint, resource, flow, step, scope, root), every
rule, match and `where` conjunct of a query, every member and read-back of a write, and every edge and spawn of a flow:
the calls an author writes. An expression inside them is located by its spanned ancestor and its path. The Idris
writer spans declarations alone.

## 2. The nodes

Notation: `T[]` is an array, `T[]+` a NonEmpty array (at least one element), each marked **set** or **seq**. A
name is a non-empty string; its admissible spelling (an identifier PostgreSQL holds) is the checker's to refuse, at
the node's span.

### 2.1 Desc and Schema

| Node | Members |
|---|---|
| `Desc` | `root: string` (the root schema's name), `schemas: Schema[]+` **seq** (every layer the root reaches, each once, each after all its bases, the root last; among layers that may come next, the least name first) |
| `Schema` | `name`, `bases: string[]` **set** (the layers it extends, by name; none for a root layer), `domains: Domain[]` **set**, `rosters: Roster[]` **set**, `variants: Variant[]` **set**, `relations: Relation[]` **set**, `constraints: Constraint[]` **set**, `lockGroups: LockGroup[]` **set**, `functions: Fn[]` **set**, `claims: Claims[]` **set**, `policies: Policy[]` **set**, `queries: Query[]` **set**, `writes: Write[]` **set**, `roles: Role[]` **set**, `logins: Login[]` **set**, `endpoints: Endpoint[]` **set**, `flows: Flow[]` **set** |

A declaration belongs to the layer its author declared it on. Names are unique per kind across the whole Desc (two
relations of one name in two layers are refused); relations, queries and writes share one namespace of programs and
relations (a role names each by name).

### 2.2 Types

`Type` (by `kind`):

| kind | Members | Meaning |
|---|---|---|
| `bool`, `int2`, `int4`, `int8`, `natural`, `float4`, `float8`, `money`, `date`, `instant`, `uuid`, `bytea`, `sha256`, `inet`, `cidr` | none | PostgreSQL's type of that name; `natural` is an `int8` at least 0; `instant` a database-stamped `timestamptz` in microseconds; `sha256` a 32-byte digest |
| `numeric` | `precision: NumericPrecision` | `numeric` |
| `text` | `patterns: string[]` **set**, `bytes: ByteBound` | text matching every pattern (grizzle's regex grammar), at most `bytes` UTF-8 bytes; NFC always |
| `range` | `endpoint: Type` | a range over `endpoint` |
| `vector` | `dimensions: int` | `vector(dimensions)` |
| `search` | `configuration: "simple" \| "english"` | a text search document |
| `domain` | `name` | the schema's domain of that name |
| `variant` | `name` | the schema's variant of that name |
| `roster` | `name`, `only: RosterSubset` | one handle of the roster |
| `set` | `roster: string` | a set of the roster's handles |

| Node | Arms / members |
|---|---|
| `NumericPrecision` | `{kind:"any"}` (no typmod, every numeric value) \| `{kind:"fixed", precision: int, scale: int}` |
| `ByteBound` | `{kind:"unbounded"}` (its patterns' bound, if any) \| `{kind:"atMost", bytes: int}` |
| `RosterSubset` | `{kind:"every"}` \| `{kind:"some", handles: string[]+ set}` |
| `Column` | `name`, `type: Type` |
| `Check` | `{kind:"none"}` \| `{kind:"check", predicate: Expr}` (leaves: `value`, and in a variant arm `field`) |
| `Domain` | `name`, `base: Type`, `check: Check` |
| `Roster` | `name`, `handles: {kind:"declared", handles: string[]+ seq}` (their comparison order) \| `{kind:"unordered", handles: string[]+ set}` |
| `Variant` | `name`, `arms: VariantArm[]+` **seq** (the order of its tags) |
| `VariantArm` | `handle`, `fields: Column[]` **set**, `check: Check` |

### 2.3 Relations

One concept for base and derived relations.

| Node | Arms / members |
|---|---|
| `Relation` | `name`, `key: string[]+` **seq** (its primary key), `definition: Definition` |
| `Definition` | `{kind:"written", mutability: Mutability, fields: Field[]+ set}` \| `{kind:"query", heading: Column[]+ set, body: Stage}` |
| `Mutability` | `{kind:"insertOnly"}` \| `{kind:"updatable", lockGroup}` (updatable within the lock group, whose key `key` leads with) |
| `Field` | `name`, `type: Type`, `writing: Writing` |
| `Writing` | `{kind:"caller"}` \| `{kind:"commitTimestamp"}` \| `{kind:"generated", expr: Expr}` (leaves: `field`) \| `{kind:"maintained"}` \| `{kind:"maintainedAggregate", start: Value}` \| `{kind:"position", order: PositionOrder}` |
| `PositionOrder` | `{kind:"unordered"}` \| `{kind:"by", field: string}` |

A `query` relation's rows are its body's: a derived relation, or a constant table (a `values` body); its heading
states its columns' types, which the engine checks against the body. Its storage (computed, stored and maintained
incrementally, or elided) is the engine's decision, never stated here. Keys beyond `key` are `unique` constraints.

### 2.4 Constraints, lock groups, functions

| Node | Arms / members |
|---|---|
| `Side` | `relation`, `terms: Term[]+` **seq**, `where: Expr[]` **set** (conjuncts; leaves: `field`) |
| `Term` | `{kind:"field", field}` \| `{kind:"overlap", field}` (a range field, WITHOUT OVERLAPS) |
| `Slots` | `owner: string` (the owner relation), `count: string` (its field counting members) |
| `Constraint` | `{kind:"unique", side}` \| `{kind:"contained", from: Side, to: Side}` \| `{kind:"check", name, relation, predicate: Expr}` (leaves: `field`) \| `{kind:"firstWriterWins", relation}` \| `{kind:"gaplessCounter", relation, field}` \| `{kind:"childSet", order: "ordered" \| "counted", member: Side, slots: Slots}` \| `{kind:"hierarchy", member: Side, slots: Slots, root: string[]+ seq}` \| `{kind:"maintainedAggregate", childSet: Slots, monoid: "count" \| "sum" \| "or" \| "twos" \| "max" \| "concat", step: Side, end: Side}` |
| `LockGroup` | `name`, `key: Column[]+` **seq** (the fields every member table's primary key leads with), `firstInsert: "writeOnce" \| "any"`, `locking: "keyed" \| "bulk"` |
| `Fn` | `name`, `args: Column[]` **seq**, `returns: {kind:"scalar", type} \| {kind:"rows", heading: Column[]+ seq}`, `language: "sql" \| "plpgsql"`, `volatility: "immutable" \| "stable" \| "volatile"`, `body: string` |

### 2.5 Expressions

`Value` (a literal's value): `{kind:"text", text}` \| `{kind:"integer", integer}` (decimal digits, a leading `-` for a
negative one, no leading zero) \| `{kind:"decimal", decimal}` (`-`? digits `.` digits) \| `{kind:"boolean", boolean}`
\| `{kind:"typed", type: Type, text}` (PostgreSQL's input text of `type`). The first four are typed by their context
(the engine's checker); `typed` states its type.

`Expr` (by `kind`):

| kind | Members | Where it may stand |
|---|---|---|
| `column` | `match: int`, `field` | a rule: field `field` of the rule's match at index `match` (0-based) |
| `parent` | `column` | an attachment's child: a result column of the enclosing query |
| `param` | `name` | a query or write: its parameter |
| `claim` | `claims`, `field` | a query, write or policy: a field of the caller's claims of that name |
| `value` | none | a check: the checked value |
| `field` | `field` | a check, a generated field, a side, a policy: the row's field |
| `row` | `field` | a write member's guard: the field of the row it writes |
| `input`, `output` | `field` | a den spawn: the spawning step's or scope's input, the finished step's output |
| `literal` | `value: Value` | anywhere |
| `compute` | `fn: ComputeFn`, `args: Expr[]` **seq** | anywhere |
| `compare` | `op: "eq" \| "ne" \| "lt" \| "le" \| "gt" \| "ge"`, `left`, `right` | anywhere |
| `and`, `or` | `args: Expr[]+` **set** | anywhere |
| `not` | `arg` | anywhere |
| `cond` | `pred`, `whenTrue`, `whenFalse` | anywhere |
| `between` | `arg`, `low`, `high` | anywhere |
| `in` | `arg`, `values: Value[]+` **set** | anywhere |
| `cast` | `to: Type`, `arg` | anywhere |
| `exists`, `absent` | `source: Source`, `bindings: Binding[]` **set** | queries, writes, policies, constraints' `where` |
| `call` | `function`, `args: Argument[]` **set** | queries, writes |
| `constantAt` | `relation`, `field`, `key: Expr[]+` **seq** | anywhere: the field of a constant relation's row at a key |
| `constantHas` | `relation`, `key: Expr[]+` **seq** | anywhere: whether a constant relation holds the key |
| `variantTag` | `arg` | anywhere |
| `variantField` | `arg`, `handle`, `field` | inside the `cases` arm of `handle` |
| `variantMake` | `variant`, `handle`, `fields: Argument[]` **set** | anywhere |
| `cases` | `subject`, `arms: CaseArm[]+` **set** | anywhere |

`ComputeFn` is one of: `add sub mul div mod neg quot abs sign round trunc ceil floor gcd lcm power sqrt least greatest
widthBucket minScale lower upper width charLength octetLength utf16Length concat startsWith endsWith contains matches
translate lowerAscii lowercase collapse resolveReference cutBefore cutFrom trim replace isXsdPattern parseFloat8
parseNumeric sha256 utf8Text fromBase64 floatBits cosineDistance textDocument websearchMatches plainMatches
websearchRank plainRank websearchRankCd plainRankCd union intersection difference cardinality subset disjoint singleton
netWithin netStrictlyWithin netContains netStrictlyContains netOverlaps wall epochDay dateOfEpochDay pointIn allen`.
Each takes its arguments positionally; `round` and `trunc` take the scale as their second argument (an `int4`
literal); `allen` takes its mask as its second argument (an `int4` literal) between its two ranges.

| Node | Members |
|---|---|
| `Binding` | `field`, `value: Expr` |
| `Argument` | `name`, `value: Expr` |
| `CaseArm` | `handle`, `value: Expr` |

### 2.6 Queries

| Node | Arms / members |
|---|---|
| `Query` | `name`, `cardinality: "many" \| "one"`, `params: Param[]` **set**, `body: Stage` (`one`: exactly one row; a call finding none is refused `NotFound` unless the engine proves one exists) |
| `Param` | `name`, `type: ParamType` |
| `ParamType` | `{kind:"scalar", type: Type}` \| `{kind:"rows", heading: Column[]+ set}` \| `{kind:"pattern"}` (a regex a caller states, judged at the boundary) |
| `Source` | `{kind:"relation", name}` \| `{kind:"query", name, bind: Argument[] set}` (a named query, its params bound) \| `{kind:"rowsParam", name}` \| `{kind:"self"}` (a recursion's own rows) \| `{kind:"call", function, args: Argument[] set}` |
| `Match` | `source: Source`, `bindings: Binding[]` **set** (each a field of the source equated to a term) |
| `Head` | `{kind:"term", value: Expr}` (a group key where the rule aggregates) \| `{kind:"count"}` \| `{kind:"aggregate", fn: "sum" \| "mean" \| "min" \| "max", arg: Expr}` |
| `HeadColumn` | `name`, `head: Head` |
| `Rule` | `matches: Match[]` **seq**, `where: Expr[]` **set**, `head: HeadColumn[]+` **set** |
| `Ordering` | `column`, `direction: "asc" \| "desc"` |
| `Count` | `{kind:"literal", count: int}` \| `{kind:"param", name}` |
| `Stage` | `{kind:"rules", arms: Rule[]+ set}` (the union of its arms) \| `{kind:"values", heading: Column[]+ set, rows: Value[][] set}` (each row a value per heading column, in the heading's canonical order) \| `{kind:"recursive", row: Column[]+ set, base: Rule[]+ set, step: Rule[]+ set}` \| `{kind:"attach", input: Stage, name, cardinality: "many" \| "one", child: Stage}` \| `{kind:"order", input: Stage, by: Ordering[]+ seq}` \| `{kind:"take", input: Stage, count: Count}` \| `{kind:"nearest", input: Stage, by: string, count: Count}` \| `{kind:"page", input: Stage, by: Ordering[]+ seq, form: "keyset" \| "bidirectional" \| "positioned"}` |

A result leaving the database is ordered by its result key ascending unless an `order` or `page` stage states
otherwise (the canonical result order); a query states no order it does not need.

### 2.7 Writes

| Node | Arms / members |
|---|---|
| `Write` | `name`, `mode: "call" \| "load"`, `params: Param[]` **set**, `members: Member[]+` **set**, `reads: ReadBack[]` **set** |
| `Member` | `op: "insert" \| "put" \| "update" \| "delete"`, `relation`, `rows: Rows`, `guards: Expr[]` **set** (leaves: `row`, `param`, `claim`; the call is refused unless every guard holds of every row) |
| `Rows` | `{kind:"param", name}` (a `rows` parameter) \| `{kind:"query", body: Stage}` |
| `ReadBack` | `name`, `body: Stage` |

A write is one program: `call` installs it as one `SECURITY DEFINER` PL/pgSQL function called once; `load` stages its
rows parameters by COPY and applies them in one call. Its members are a set: the engine orders their statements, and
refuses two members over one relation's key.

### 2.8 Access

| Node | Arms / members |
|---|---|
| `Claims` | `name`, `fields: Column[]+` **set**, `source: {kind:"token", at: {kind:"topLevel"} \| {kind:"claim", claim}} \| {kind:"attested"}` |
| `Op` | `{kind:"read"}` \| `{kind:"insert"}` \| `{kind:"update", columns: string[]+ set}` \| `{kind:"delete"}` |
| `Policy` | `role`, `relation`, `op: Op`, `rows: {kind:"all"} \| {kind:"where", predicate: Expr}` (leaves: `field`, `claim`; joins by `exists`) |
| `Role` | `name`, `claims: {kind:"anonymous"} \| {kind:"token", claims: string}`, `reads: string[]` **set** (queries and relations), `writes: string[]` **set** |
| `Login` | `name`, `roles: string[]+` **set**, `connections: int`, `slaMillis: int` |

A (role, relation, operation) that no policy names is no access. The engine proves every program a role names, and
every endpoint serving it, inside the role's policies (reads determined by its policy views, writes inside each
operation's policy, no escalation, the error channel included), and emits RLS and grants from the same policies.

### 2.9 Endpoints

| Node | Arms / members |
|---|---|
| `Endpoint` | `{kind:"mcp", name, login, role, description, tools: Tool[]+ set, resources: Resource[] set}` \| `{kind:"http", name, login, role, routes: Route[]+ set}` |
| `Tool` | `program`, `ui: {kind:"none"} \| {kind:"app", resource, visibility: Visibility} \| {kind:"viewless", visibility: Visibility}` |
| `Visibility` | `"model"` \| `"app"` \| `"both"` |
| `Resource` | `{kind:"text", name, text}` \| `{kind:"app", name, html, csp: Csp, border: "prefers" \| "none"}` (an MCP App view, SEP-1865) |
| `Csp` | `connect: string[]` **set**, `resource: string[]` **set**, `frame: string[]` **set**, `baseUri: string[]` **set** (origins) |
| `Route` | `method: "GET" \| "POST"`, `path`, `program` |

### 2.10 den flows

| Node | Arms / members |
|---|---|
| `Flow` | `name`, `steps: Step[]` **set**, `scopes: Scope[]` **set**, `roots: Root[]` **set**, `edges: Edge[]` **set** |
| `Step` | `name`, `input: Column[]+` **set**, `output: Payload`, `retry: {kind:"untilSettled"} \| {kind:"attempts", attempts: int}` |
| `Payload` | `{kind:"heading", heading: Column[]+ set}` \| `{kind:"variant", name}` |
| `Scope` | `name`, `input: Column[]+` **set**, `start: Spawn[]` **set**, `finish: "all"` |
| `Root` | `name`, `trigger: {kind:"schedule", cron} \| {kind:"call"}`, `start: Spawn[]` **set** |
| `Edge` | `from`, `to`, `spawns: {kind:"always", spawns: Spawn[] set} \| {kind:"byArm", arms: {handle, spawns: Spawn[] set}[]+ set}` |
| `Spawn` | `step`, `input: Argument[]+` **set** (leaves: `input`, `output`, literals and `compute`) |

## 3. Example

A schema module (`src/qti.schema.ts`). Its compile input, as `grizzle generate` writes it, is added here with the
TypeScript writer, held equal to the writer's output by a test that reads this section.

```ts example:module
import * as g from "@bjornpagen/grizzle/schema"

export const Qti = g.schema("Qti")
export const ItemId = Qti.domain("ItemId", g.str.regex("^i_[0-9a-z]{1,32}$"))
export const Item = Qti.relation("Item", { id: ItemId, title: g.str.bytes(200) }, ["id"])
```

## 4. Who writes and reads it

- **Writers.** `grizzle generate` runs each schema module named by `grizzle.config.ts`, collects what they export, and
  writes one Desc per installation (`packages/schema/src/generate.ts`, `descOf` and `encodeDesc`). The Idris API's
  `emitDesc` writes the same text for the same declarations (C-EDSL's acceptance).
- **Reader.** `grizzle-compile` reads it (`Grizzle.Desc.Codec.decodeDesc`). Its acceptance (C-DESC) is this
  document: every corpus Desc read and written back byte-identical; permuted sets, one text and one digest.
