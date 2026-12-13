# The generated module

Normative. This is the contract between the compiler (Idris: `Grizzle.Program` holds its data, `Grizzle.Emit.Module`
and `Grizzle.Emit.Codecs` print it) and the runtime (`packages/run`, `@bjornpagen/grizzle/run`), which interprets it.
Its TypeScript form is `packages/run/src/program.ts`; this document states what each member means and how the runtime
runs it. Where the two disagree, this document is fixed and the source is the bug.

Status: **draft 1**. Members marked *(may change)* wait on a ruling or another lane; everything else is stable.

## 1. Files

For a schema module `src/qti.schema.ts`, `grizzle generate` writes beside it:

- `src/qti.schema.g.js`: plain ES (erasable syntax only, `module` `nodenext`), one frozen object literal per export;
- `src/qti.schema.g.d.ts`: the exact types of those exports, written against the runtime's types.

The app imports `./qti.schema.g.js`; TypeScript reads the `.d.ts` beside it; Node loads the `.js` as is. The only
import a generated module makes is `import * as R from "@bjornpagen/grizzle/run"` (the wire codec library of section 4
and the types of `program.ts`). The schema module itself is never imported by production code.

## 2. Exports

A generated module exports, under the names the schema module gave them:

| Export | Type (`program.ts`) | One per |
|---|---|---|
| a read | `Read<I, C, Row, "One" \| "Many">` | `g.query` with a cardinality |
| a page | `Page<I, C, Row>` | `g.paged` |
| a write | `Write<I, C, O, K>` | `g.write` |
| a load | `Load<I, C, O, K>` | `g.load` |
| a watch | `Watch<I, C, Row>` | a live read |
| a login | `Login<Name, Roles>` | `g.login`; its `roles` record holds each `Role` it may assume |
| a brand | a type only (`string & R.Brand<"ItemId">`) | each domain |

`I` is the program's input record, `C` its claims record (`{}` for a role with no claims, never absent), `Row` and `O`
its results, `K` the union of the constraint ids a write can be refused for (`never` when every constraint is proved).
Every record is readonly with every member present: no optional member, no `undefined`, no `null`. Exact integers are
`bigint`, numerics `R.Numeric`, digests `R.Sha256`, sums tagged unions (`{ readonly tag: "paid"; ... }`).

## 3. Program data (the compiler's `Grizzle.Program`, level 5)

Each program is one of **five cases**. The data members below are exactly what `Grizzle.Program` holds and are
JSON-representable; the function members (section 4) are printed from the wire types the data names. In the JSON
fixture form (`packages/run/test/fixtures/*.program.json`, the form C-DATA's tests compare against) each function
member is replaced by the name of what it codes, as shown.

### 3.1 Shared data

```ts
type WireType = string            // "int8", "text", "bytea", "numeric", "bool", "uuid", or "\"schema\".\"type\""
interface Column { name: string; type: WireType }
interface Statement {
  name: string                    // "s-" + base32(SHA-256(canonical text, param and column wire types, advice)), <= 63 bytes
  text: string                    // $1..$n; fully schema-qualified; no literal values (one exception: section 5.6)
  advice: string                  // the whole pg_plan_advice text; "" when the statement plans no choice
  params: WireType[]              // one per $n, in order
  columns: Column[]               // result columns, in order; [] for a statement that answers none
}
type Cardinality = "One" | "Many"
type NonEmpty<A> = [A, ...A[]]
```

- A statement's `name` is its identity: the same name always denotes the same text, types and advice, so a client
  that parsed it once binds it on every later use.
- A domain parameter is sent as its base type and cast in the text (`$1::"qti"."ItemId"`), so the server checks it.
- Result columns are never NULL (grizzle's SQL proves it); a NULL cell is a defect of the generated module.

### 3.2 The five cases

| Case | Data | Function members |
|---|---|---|
| `Read` | `tag: "Read"`, `name`, `step.statement`, `cardinality` | `step.encode`, `decode` |
| `Page` | `tag: "Page"`, `name`, `step.statement` | `step.encode`, `decode`, `cursorOf` |
| `Write` | `tag: "Write"`, `name`, `steps[].statement` (non-empty), `refusals[]` data | `steps[].encode`, `outcome`, `refusals[].witness.encode`, `refusals[].decodeWitness` |
| `Load` | `tag: "Load"`, `name`, `stages[]` (non-empty: `copy`, `columns`), `steps[].statement` (non-empty), `refusals[]` data | `stages[].encode`, `steps[].encode`, `outcome`, refusal codecs |
| `Watch` | `tag: "Watch"`, `name`, `snapshot.statement`, `live` | `snapshot.encode`, `decode`, `keyOf` |

A refusal's data is `{ sqlstate, constraint, id, witness: { statement } }`: the SQLSTATE and constraint name pg reports
(`DatabaseError.code`, `.constraint`), the constraint's id in the schema (a member of `K`), and the read of the
violating rows' keys.

**Write and the two write forms.** A write's `steps` run in order, in one transaction, after the fence. Under
**Form C** (writes as installed functions) `steps` is exactly one step: the call of the write's installed
`SECURITY DEFINER` PL/pgSQL function (`SELECT * FROM "__grizzle_<root>"."w-…"($1, …)`), whose rows are the read-back;
its locks, strata, maintenance, constraint checks and per-statement advice are inside the function. Under **Form A**
(client statements) `steps` is the lock statement, the strata and the read-backs. *(may change: whether `next` emits
Form C only is with Bjorn; the data and the runtime serve both unchanged.)* A load is the same, after its COPYs:
under Form C, `steps` is the one call of its apply function (`a-…`).

`Write` with an empty staging list does not exist: a program that stages is a `Load`, whose `stages` is non-empty by
type, and the runtime's protocol follows the case.

**Live facts** *(may change: lane C-LOWER's `Grizzle.Lower.Live`)*: `live = { publication, relations: [{ relation:
"schema.table", key: [column positions in the pgoutput tuple] }] }`.

### 3.3 Login data

```ts
interface Login {
  name: string                    // the PostgreSQL login role
  bindingFormatVersion: 1
  fingerprint: string             // the installation state this binding was generated against
  contractId: string              // digest of the database interface and constraint set the binding relies on
  connections: number             // the login's declared pool size
  fence: { statement: Statement; stale: { sqlstate: string; reason: "Behind" | "Migrating" | "Migrated" | "Incompatible" }[] }
  handshake: Statement            // section 5.5
  verifier: { lockKey: string; record: Statement; cases: { statement: string; prepare: string; explain: string }[] }
  roles: Record<string, Role>     // Role = { name, programs: string[] } + the claims decoder
}
```

`lockKey` is a decimal `int8` text (the installation's verifier lock key, in its lock namespace).

## 4. Codecs (function members)

```ts
type Param = Uint8Array | string            // bytes: binary format; string: text format (pg's rule)
type Cells = ReadonlyArray<Uint8Array>      // one row, binary cells in column order
type Encoded<A> = { tag: "Encoded"; value: A } | { tag: "InputRefused"; fault: { path: string[]; fault: string } }

step.encode(input: I, claims: C): Encoded<Param[]>          // one Param per statement.params
decode(cells: Cells): Row                                   // one row
outcome(results: Cells[][]): O                              // each step's rows, in step order
cursorOf(row: Row): string                                  // a page's cursor after this row (opaque, URL-safe)
stage.encode(input: I): Encoded<Iterable<Uint8Array>>       // the PGCOPY binary stream, header to trailer
decodeWitness(cells: Cells): string                         // a violating row's key, as endpoints print it
keyOf(row: Row): string                                     // a live row's key
role.claims(payload: unknown): Encoded<C>                   // a verified Clerk token's payload to typed claims
verifier.cases[i].judge(mode, explainJson): PlanVerdict     // section 5.5
```

- **Encoders** are straight-line: they check what the types cannot (NFC with an ASCII fast path, byte bounds, a
  domain's pattern) and refuse with the member's path, before any I/O. Claims are bound as parameters like inputs.
- **Decoders** are straight-line calls of the runtime's wire reader (`R.wire.int8(cell)`, `R.wire.text(cell)`,
  `R.wire.numeric(cell)`, …) returning fixed-shape object literals; no per-row Effect, no intermediate arrays. A
  decoder throws only on bytes the server could not have sent for its wire type, which the runtime reports as a
  defect.
- Everything a codec needs is in its closure; codecs keep no state between calls.

## 5. Protocols (how the runtime runs each case)

The runtime runs over node-postgres (`pg` >= 8.23): a `pg.Pool` with `pipeline: true` and binary results; every
statement is sent as `{ name, text, values, rowMode: "array", binary: true }`, so pg parses a name once per connection
and binds it on every later use. "One pipeline" means every message is written before any answer is read: one round
trip.

### 5.1 Read and Page

```text
BEGIN READ ONLY
<fence>
SET LOCAL pg_plan_advice.advice = '<advice>'      -- a utility statement: never planned, raises no feedback
<statement>
COMMIT
```

One pipeline. `One` requires exactly one row; `Many` takes the rows in result-key order. A page binds `{ input,
window }`, asks for `size + 1` rows, and answers the first `size` with `next: More(cursorOf(row size))` when the extra
row came, else `End`.

### 5.2 Write

```text
BEGIN
<fence>
SET LOCAL pg_plan_advice.advice = '<advice of step 1>'
<step 1>
...                                                 -- each further step after its own SET LOCAL
COMMIT
```

One pipeline. Deferred constraint triggers fire at COMMIT, so COMMIT's answer can be a refusal.

### 5.3 Load

On a client out of pipeline mode (COPY cannot share a pipeline):

```text
BEGIN; <fence>                                      -- one round trip
COPY <stage 1> FROM STDIN (FORMAT binary)           -- the stage's stream; one per stage
...
SET LOCAL ...; <step 1>; ...; COMMIT                -- one round trip
```

### 5.4 Watch *(may change: the live lane's details)*

The snapshot statement runs in `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY` under the replication slot's exported
snapshot (`SET TRANSACTION SNAPSHOT`, the one fixed runtime step allowed REPEATABLE READ); then the leader's pgoutput
stream yields `reset | upsert | remove | ready` events keyed by `keyOf`, from cursor `First | After key`.

### 5.5 Fence, handshake, plan-advice mode, verifier

- **Fence.** Every transaction carries `fence.statement` right after `BEGIN`. It answers no rows when the installation
  serves the binding (it is at `fingerprint`, or lists `contractId` among its compatible contracts) and otherwise
  raises a SQLSTATE of `fence.stale`, which names the reason. A missing internals schema (3F000) or history table
  (42P01) reads as `Behind`. The runtime holds no SQLSTATE of its own for staleness: the table is the module's.
- **Handshake.** Before a connection's first call, the runtime runs `handshake` (one round trip, outside any call) and
  reads one row of these columns, in this order:

  | Column | Wire type | Meaning |
  |---|---|---|
  | `mode` | `text` | `On` when `pg_plan_advice.feedback_warnings` is in `pg_settings` with `vartype = 'bool'`, else `Off` |
  | `recorded` | `text` | the mode the installation's history table last recorded (`Off` or `On`) |
  | `server_version_num` | `int4` | |
  | `plan_cache_mode` | `text` | must be `force_generic_plan` (the login role's setting) |
  | `jit` | `bool` | must be false |
  | `geqo_threshold` | `int4` | with `geqo`, must exceed 8 when `geqo` is on |
  | `geqo` | `bool` | |
  | `join_collapse_limit` | `int4` | must be at least 8 |
  | `from_collapse_limit` | `int4` | must be at least 8 |
  | `stash` | `text` | `pg_stash_advice.stash_name`, must be empty (`''` when the setting is absent) |

  A server breaking a "must" is refused (`Unavailable`, stage `handshake`, naming the setting). `mode` differing from
  `recorded` is logged as the warning `PlanAdviceModeChanged { recorded, server }` and never refuses: advice is sent in
  both modes.
- **Verifier.** On `PlanAdviceModeChanged`, the runtime tries `pg_try_advisory_xact_lock(lockKey)` in its own
  transaction; the one instance that gets it runs each case (`PREPARE`, then `EXPLAIN (COSTS OFF, FORMAT JSON
  [, PLAN_ADVICE])` of `EXECUTE` with typed dummy arguments), judges each plan with the case's `judge`, and calls
  `verifier.record` with the server's mode and the verdicts (the only write a login makes to the internals). Other
  instances skip it. Verdicts never refuse a call.

### 5.6 Errors

| What happened | Error (`errors.ts`) |
|---|---|
| an encoder refused | `InputRefused { fault }` (nothing sent) |
| the fence raised a `stale` SQLSTATE, or 3F000/42P01 from the fence | `Stale { reason }` |
| a step raised `(code, constraint)` matching a refusal row | `Refused { constraint: id, witnesses }`, after ROLLBACK, the witness read run in a new read transaction |
| no connection, or a server error that is no refusal and no staleness, before COMMIT was sent | `Unavailable { retry: "safe" }` |
| the deadline passed or the connection was lost after the pipeline holding COMMIT was handed to pg | `CommitUnknown { retry: "never" }` |
| the deadline passed before that | `Unavailable { stage: "deadline" }` |
| a catalog-change error (0A000, 26000, 42P05, 42883, 42P01, 42703) outside the fence | the client is destroyed and the fence re-run on a fresh client: `Stale` if it reports so, else `Unavailable` |

In a pipeline the first error aborts the transaction and every later message answers 25P02; the runtime reports the
first error that is not 25P02, settles every queued query before the client is released, and destroys the client
(`release(err)`) on any error or interruption. A `BEGIN` whose answer is not `BEGIN` refuses the call before any later
answer is read, so no statement of the pipeline is ever taken as run outside its transaction.

## 6. The `.g.d.ts`

```ts
import type * as R from "@bjornpagen/grizzle/run"
export type ItemId = string & R.Brand<"ItemId">
export declare const itemsByStandard: R.Read<{ readonly standard: string }, { readonly sub: UserId },
  { readonly id: ItemId; readonly title: string }, "Many">
export declare const align: R.Write<{ readonly rows: ReadonlyArray<{ readonly item: string; readonly standard: string }> },
  { readonly sub: UserId }, R.Outcome<"Alignment">, "Alignment.key" | "align.where">
export declare const Web: R.Login<"web", { readonly author: R.Role<"author", { readonly sub: UserId }> }>
```

Brands are minted only by the runtime's decoders; the brand's symbol is not exported to consumer code.

## 7. The runtime's entry

```ts
import * as R from "@bjornpagen/grizzle/run"

R.run(program, input, claims): Effect<OutputOf<P>, CallErrorOf<P>, R.Db>   // Read, Page, Write
R.load(program, input, claims): Effect<OutputOf<P>, CallErrorOf<P>, R.LoadDb>
R.watch(program, input, claims): Stream<LiveEvent<Row>, ReadError, R.LiveDb>
```

`R.Db` is provided by a layer per deployment: `R.NodeDb.layer({ login, pool })` (a `pg.Pool` it builds),
`R.VercelDb.layer({ login, ..., attach: attachDatabasePool })`, `R.CloudflareDb.layer({ login, hyperdrive })`. A
deployment that cannot run a case does not provide its service: Cloudflare Workers provide `Db` only (Hyperdrive serves
no COPY and no replication), so a `load` or `watch` there fails to typecheck rather than at run time. Hyperdrive must
be a caching-disabled configuration (`--caching-disabled`): its cache is not invalidated by writes, and the fence read
must be fresh.
