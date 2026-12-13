# The generated module

Normative. This is the contract between the compiler (Idris: `Grizzle.Program` holds its data, `Grizzle.Emit.Module`
and `Grizzle.Emit.Codecs` print it) and the runtime (`packages/run`, `@bjornpagen/grizzle-run`, published as
`@bjornpagen/grizzle/run`), which interprets it. Its TypeScript form is `packages/run/src/program.ts`; this page states
what each member means and how the runtime runs it. Where the two disagree, this page is fixed and the source is the
bug.

Status: **draft 2** (architecture v6: writes are function calls only, the fence is in the database, programs are
indexed by transport capability). Members marked *(may change)* wait on another lane; the rest is stable.

## 1. Files

For a schema module `src/qti.schema.ts`, `grizzle generate` writes beside it:

- `src/qti.schema.g.js`: plain ES (erasable syntax only, `module` `nodenext`), one frozen object literal per export;
- `src/qti.schema.g.d.ts`: the exact types of those exports, written against the runtime's types.

The app imports `./qti.schema.g.js`; TypeScript reads the `.d.ts` beside it; Node loads the `.js` as is. The only
import a generated module makes is `import * as R from "@bjornpagen/grizzle/run"` (the wire library of section 4 and
the types of `program.ts`). The schema module itself is never imported by production code.

## 2. Exports

| Export | Type (`program.ts`) | Capability | One per |
|---|---|---|---|
| a read | `Read<I, C, Row, "One" \| "Many">` | `QueryCap` | `g.query` |
| a page | `Page<I, C, Row, "Keyset" \| "Bidirectional">` | `QueryCap` | `g.paged` |
| a write | `Write<I, C, O, K>` | `QueryCap` | `g.write` |
| a load | `Load<I, C, O, K>` | `CopyCap` | `g.load` |
| a watch | `Watch<I, C, Row>` | `ReplicateCap` | a live read |
| a login | `Login<Name, Roles>` | | `g.login`; its `roles` record holds each `Role` |
| a brand | a type only (`string & R.Brand<"ItemId">`) | | each domain |

`I` is the program's input record, `C` its claims record (`{}` for a role with no claims, never absent), `Row` and `O`
its results, `K` the union of the constraint ids a write can be refused for (`never` when every constraint is proved).
Every record is readonly with every member present: no optional member, no `undefined`, no `null`. Exact integers are
`bigint`, numerics `R.Numeric`, digests `R.Sha256`, instants `bigint` epoch microseconds, sums tagged unions.

## 3. Program data (the compiler's `Grizzle.Program`, level 5)

Each program is one of **five cases**, each needing one transport capability and run by one protocol (section 5). The
data members below are exactly what `Grizzle.Program` holds and are JSON-representable; the function members
(section 4) are printed from the wire types the data names. In the JSON fixture form
(`packages/run/test/fixtures/*.program.json`, which C-DATA's tests compare against) each function member is absent and
only the data remains.

### 3.1 Statements

```ts
type WireType = string            // "int8", "text", "bytea", "numeric", "bool", "uuid", "timestamp", or "\"schema\".\"type\""
interface Column { name: string; type: WireType }
interface Statement {
  name: string                    // "s_" + 52 base32 chars of SHA-256(canonical text, param and column types, advice)
  text: string                    // $1..$n; fully schema-qualified; no literal values
  advice: string                  // the whole pg_plan_advice text; "" when the statement plans no choice
  params: WireType[]              // every $n in order; a program statement's $1 is "text" (below)
  columns: Column[]               // result columns, in order
}
type Cap = "QueryCap" | "CopyCap" | "ReplicateCap"
type NonEmpty<A> = [A, ...A[]]
```

- A statement is sent by the extended protocol under its `name`, never SQL `PREPARE`; the name is its content
  address, so one name never denotes two statements and pg parses it once per connection.
- **Fence parameter.** Every statement of a program takes `$1` = the binding's `contractId`; its encoder produces `$2`
  on. A write or apply function checks it first; a read carries `WHERE "__grizzle_<root>".assert_fence($1)`, a STABLE
  function of parameters only, which PostgreSQL runs once as a one-time filter before any scan, in the statement's own
  snapshot. The fence checks the contract only, never the plan-advice mode: no call is ever refused for the mode, and
  the same statements run correctly in both (advice is inert under `Off`).
- A relation input is one parameter in PostgreSQL's composite-array text form (`{"(f1,f2)",...}`, every field
  quoted); the server resolves its types from the function's signature, so no Describe round trip is needed. A scalar
  `bytea` or digest is sent as bytes (binary); every other parameter as text.
- A domain parameter is cast in the text (`$3::"qti"."ItemId"`), so the server checks it.
- Result columns are never NULL (grizzle's SQL proves it); a NULL cell is a defect of the generated module.

### 3.2 The five cases

| Case | Data | Function members |
|---|---|---|
| `Read` | `tag: "Read"`, `name`, `step.statement`, `cardinality: "One" \| "Many"` | `step.encode`, `decode` |
| `Page` | `tag: "Page"`, `name`, `form` (below) | each statement's `encode`, `decode`, `cursorOf` |
| `Write` | `tag: "Write"`, `name`, `call.statement`, `refusals[]` | `call.encode`, `outcome`, witness codecs |
| `Load` | `tag: "Load"`, `name`, `stages` (non-empty: `copy`, `columns`), `apply.statement`, `refusals[]` | `stages[].encode`, `apply.encode`, `outcome`, witness codecs |
| `Watch` | `tag: "Watch"`, `name`, `snapshot.statement`, `live` | `snapshot.encode`, `decode`, `keyOf` |

- **Write.** One statement, the call of the write's installed `SECURITY DEFINER` PL/pgSQL function:
  `SELECT * FROM "__grizzle_<root>".w_<52 base32>($1, …)`. Its locks, strata, maintenance of stored derived
  relations, set-wise constraint checks, `SET LOCAL pg_plan_advice.advice` per body statement and
  `SET CONSTRAINTS ALL IMMEDIATE` are inside it; its one row is the read-back, a content-addressed composite holding
  the outcome and the commit mark (`pg_current_xact_id()`). There is no other write form.
- **Load.** `stages` is non-empty by type (a program that stages nothing is a Write). Each stage is an installed
  `UNLOGGED` staging table `st_…` filled by `copy` (`COPY "__grizzle_<root>".st_… (cols) FROM STDIN (FORMAT binary)`);
  `apply` calls the load's apply function `a_…`, which reads and clears the rows of its own transaction.
- **Page.** `form` is `{ tag: "Keyset", first, after }` or `{ tag: "Bidirectional", first, after, last, before }`,
  each a statement asking for `size + 1` rows (`last` and `before` in descending key order). *(may change: a
  `Positioned` form, lane C-LOWER.)*
- **Refusal** data: `{ sqlstate, constraint, id, witness }` where `witness` is `{ tag: "Detail" }` (a checked
  invariant raised its violating keys in the error's `DETAIL`) or `{ tag: "Read", step: { statement } }` (a native
  constraint's violating rows, read after the rollback). `sqlstate` and `constraint` are what pg reports
  (`DatabaseError.code`, `.constraint`); `id` is the constraint's id in the schema, a member of `K`.
- **Watch.** `snapshot` is one READ COMMITTED statement whose last column is `pg_current_snapshot()`; `live =
  { publication, relations: [{ relation: "schema.table", key: [positions in the pgoutput tuple] }] }`. *(may change:
  the live lane's leader and broker.)*

### 3.3 Login data

```ts
interface Login {
  name: string                    // the PostgreSQL login role
  bindingFormatVersion: 1
  fingerprint: string             // the installation state this binding was generated against
  contractId: string              // digest of the database interface and constraint set the binding relies on
  connections: number             // the login's declared pool size
  slaMillis: number               // the login's declared bound on one call (also its role's statement_timeout)
  fence: { sqlstate: "GZ001"; constraint: "grizzle_fence"; diagnose: Statement }
  handshake: Statement            // section 5.5
  lease: { statement: Statement; ttlMillis: number }
  verifier: { lockKey: string; record: Statement; cases: { statement: string; prepare: string; explain: string }[] }
  roles: Record<string, { name: string; programs: string[] }>   // + each role's claims decoder
}
```

- `fence.diagnose($1 contract)` answers one `text` column: `Behind`, `Migrating`, `Migrated` or `Incompatible`.
- `lease.statement` is `lease_binding($1 deployment id, $2 fingerprint)`; `ttlMillis` the lease's lifetime.
- `verifier.lockKey` is a decimal `int8` text (the installation's verifier lock key, in its lock namespace).

## 4. Codecs (function members)

```ts
type Param = Uint8Array | string            // bytes: binary format; string: text format (pg's rule)
type Cells = ReadonlyArray<Uint8Array>      // one row, binary cells in column order
type Encoded<A> = { tag: "Encoded"; value: A } | { tag: "InputRefused"; fault: { path: string[]; fault: string } }

step.encode(input: I, claims: C): Encoded<Param[]>          // $2 on
decode(cells: Cells): Row                                   // one row
outcome(rows: Cells[]): O                                   // a write's or load's rows
cursorOf(row: Row): string                                  // a page's cursor at this row (opaque, URL-safe)
stage.encode(input: I): Encoded<Iterable<Uint8Array>>       // the PGCOPY binary stream, header to trailer
witness.decode(detail: string): string[]                    // Detail witness: the violating keys
witness.decode(cells: Cells): string                        // Read witness: one violating key
keyOf(row: Row): string                                     // a live row's key
role.claims(payload: unknown): Encoded<C>                   // a verified Clerk token's payload to typed claims
verifier.cases[i].judge(mode, explainJson): PlanVerdict     // section 5.5
```

- **Encoders** are straight-line: they check what the types cannot (NFC with an ASCII fast path, byte bounds, a
  domain's pattern, the input's byte budget) and refuse with the member's path, before any I/O; they never normalize.
  Claims are bound as parameters like inputs. Text-format literals use `R.wire.arrayLiteral` and
  `R.wire.recordLiteral`; PGCOPY streams `R.wire.copyStream` with `R.wire.write*` fields.
- **Decoders** are straight-line calls of the runtime's wire readers (`R.wire.int8(cell)`, `R.wire.text(cell)`,
  `R.wire.numeric(cell)`, `R.wire.record(cell)`, `R.wire.array(cell)`, …) returning fixed-shape object literals; no
  per-row Effect, no intermediate arrays. A reader throws only on bytes the server cannot have sent for its wire type,
  which the runtime reports as a defect.
- Codecs keep no state between calls.

## 5. Protocols

The runtime runs over node-postgres (`pg` >= 8.23). Every statement is sent as `{ name, text, values, rowMode:
"array", binary: true }` with every type parser the identity, so each cell arrives as its binary bytes. "One pipeline"
means every message is written before any answer is read: one round trip.

### 5.1 Read and Page (QueryCap)

| Mode | Sent |
|---|---|
| `Off` | the statement alone, in autocommit: one statement, one snapshot |
| `On` | `BEGIN READ ONLY`, `SET LOCAL pg_plan_advice.advice = '<advice>'`, the statement, `COMMIT`, in one pipeline |

`SET LOCAL` is a utility statement: never planned, so it raises no advice feedback; advice is read when the statement
is planned, at Bind, so it is in force. Under `On` the runtime refuses the call if `BEGIN`'s answer is not `BEGIN`
before it reads any later answer, so no statement is ever taken as run outside its transaction. `One` requires exactly
one row. A page binds `{ input, size, from }` and runs the statement its `from` names (`First` → `first`,
`After c` → `after`, `Last` → `last`, `Before c` → `before`); it answers the first `size` rows in key order, with
`after: More(cursorOf(row))` when the extra row came, and `before` likewise for the backward statements (`End` for a
keyset page's `before`).

### 5.2 Write (QueryCap)

The call alone, in autocommit, one statement. State machine `Pending → Sent`: `Sent` from the moment the statement is
handed to pg. Any ErrorResponse proves a rollback. On the deadline once `Sent`: on a direct connection the runtime
asks the server to cancel (`pg_cancel_backend` of the client's backend, from a fresh connection), on Hyperdrive it
relies on the login role's `statement_timeout`; then it waits at most `slaMillis` for the answer: rows mean the write
committed, 57014 means it did not (`Unavailable`, retry safe), silence means `CommitUnknown`.

### 5.3 Load (CopyCap)

On a client out of pipeline mode: `BEGIN` (its answer must be `BEGIN`), each stage's `COPY … FROM STDIN (FORMAT
binary)` with its stream, the apply call, `COMMIT`. State machine `Pending → InTransaction → SentCommit`: failure
before `COMMIT` is sent proves a rollback (retry safe); `CommitUnknown` only after.

### 5.4 Watch (ReplicateCap) *(may change: the live lane)*

A long-lived direct leader holds the installation's replication slot and fans events out through a broker (LISTEN on a
direct deployment, a Durable Object on Workers). A subscriber subscribes first, then runs `snapshot` (one READ
COMMITTED statement answering its rows and `pg_current_snapshot()`), drops buffered events whose commit xid the
snapshot already shows, and streams `reset | upsert | remove | ready` keyed by `keyOf`. No REPEATABLE READ anywhere.

### 5.5 Handshake, plan-advice mode, verifier, lease

- **Handshake.** Once per pool or isolate boot, before its first call, the runtime runs `handshake` (no parameters,
  one round trip) and reads one row of these columns, in this order:

  | Column | Wire type | Meaning |
  |---|---|---|
  | `mode` | `text` | `On` when `pg_plan_advice.feedback_warnings` is in `pg_settings` with `vartype = 'bool'`, else `Off` |
  | `recorded` | `text` | the mode the installation last recorded (`Off` or `On`) |
  | `server_version_num` | `int4` | at least 190000 |
  | `plan_cache_mode` | `text` | must be `force_generic_plan` (the login role's setting) |
  | `jit` | `bool` | must be false |
  | `geqo` | `bool` | |
  | `geqo_threshold` | `int4` | must exceed 8 when `geqo` is on |
  | `join_collapse_limit` | `int4` | at least 8 |
  | `from_collapse_limit` | `int4` | at least 8 |
  | `stash` | `text` | `pg_stash_advice.stash_name`, must be empty (`''` when absent) |

  A server breaking a "must" is refused (`Unavailable`, stage `handshake`, naming the setting). `mode` differing from
  `recorded` is logged as the typed warning `PlanAdviceModeChanged { recorded, server }` and starts the verifier; it
  never refuses a call. The runtime serves in the server's mode from then on (section 5.1).
- **Verifier.** One instance per installation, elected by `pg_try_advisory_xact_lock(lockKey)` in its own
  transaction, runs each case (`PREPARE`, then `EXPLAIN (COSTS OFF, FORMAT JSON[, PLAN_ADVICE])` of `EXECUTE` with
  typed dummy arguments), judges each plan with the case's `judge`, and calls `record($1 mode, $2 verdicts)` (the only
  write a login makes to the internals). Others skip. Verdicts never refuse a call. It runs in the background
  (`waitUntil` on Vercel and Workers).
- **Lease.** The runtime renews the binding's lease (`lease.statement` with the deployment's id and `fingerprint`)
  when a quarter of `ttlMillis` passed since its last renewal, in the background; a lease is seeded at deploy, so a
  renewal never gates a call.
- **Fence.** In the database (section 3.1). On GZ001 / `grizzle_fence`, or a catalog-drift SQLSTATE (0A000, 26000,
  42P05, 42883, 42P01, 42703, XX000, an unmapped 23xxx), the runtime discards the client and runs `fence.diagnose`
  once on a fresh one: `Stale { reason }`.

### 5.6 Errors

| What happened | Error (`errors.ts`) |
|---|---|
| an encoder refused | `InputRefused { fault }` (nothing sent) |
| GZ001 or catalog drift, diagnosed | `Stale { reason }` |
| a write's or load's error matches a refusal `(sqlstate, constraint)` | `Refused { constraint: id, witness: Confirmed keys \| ConcurrentChange }` |
| no connection; a connection lost before a write was sent or a load's COMMIT; 57014; any other server error | `Unavailable { retry: "safe", stage }` |
| a write sent, or a load's COMMIT sent, and no answer by the deadline plus `slaMillis` or the connection lost | `CommitUnknown { retry: "never" }` |

A read never answers `CommitUnknown` or `Refused` (its error union excludes them). After any error or interruption the
client is destroyed (`release(err)`), never returned to the pool. The runtime retries nothing.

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

Brands are minted only by generated decoders; the brand's symbol is not exported to consumer code.

## 7. The runtime's entry

```ts
import * as R from "@bjornpagen/grizzle/run"

R.run(program, input, claims): Effect<OutputOf<P>, CallErrorOf<P>, R.QueryDb | R.Deadline>   // Read, Page, Write
R.load(program, input, claims): Effect<OutputOf<P>, CallErrorOf<P>, R.CopyDb | R.Deadline>
R.watch(program, input, claims): Stream<LiveEvent<Row>, ReadError, R.LiveDb>                // (may change)
```

Each deployment's layer provides the capabilities it has: `R.NodeDb.layer` (a `pg.Pool`: `QueryDb` and `CopyDb`),
`R.VercelDb.layer` (the same pool registered with `attachDatabasePool`, background work by `waitUntil`), and
`R.CloudflareDb.layer` (a `pg.Client` per request over a caching-disabled Hyperdrive binding: `QueryDb` only, so a
`load` or `watch` there fails to typecheck). The Hyperdrive binding must have caching disabled (`--caching-disabled`):
its cache is not invalidated by writes, and the fence must read the installation as it is now; the Cloudflare layer
checks this with a canary once per isolate *(may change: the canary's statement)*.
