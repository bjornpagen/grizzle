# The generated module

Normative. This is the contract between the compiler (Idris: `Grizzle.Program` holds its data, `Grizzle.Emit.Module`
and `Grizzle.Emit.Codecs` print it) and the runtime (`packages/run`, `@bjornpagen/grizzle-run`, published as
`@bjornpagen/grizzle/run`), which interprets it. Its TypeScript form is `packages/run/src/program.ts`; this page states
what each member means and how the runtime runs it. Where the two disagree, this page is fixed and the source is the
bug.

Status: **draft 3**. It takes in architecture v6 and its corrections: every call is one pipelined transaction opened by
the login's prologue; writes are function calls only; claims travel in the prologue, never as statement parameters;
patterns and value domains are PostgreSQL's domain CHECKs alone; no call is ever refused for the plan-advice mode.
Members marked *(may change)* wait on another lane; the rest is stable.

## Files

For a schema module `src/qti.schema.ts`, `grizzle generate` writes beside it:

- `src/qti.schema.g.js`: plain ES (erasable syntax only, `module` `nodenext`), one frozen object literal per export;
- `src/qti.schema.g.d.ts`: the exact types of those exports, written against the runtime's types.

The app imports `./qti.schema.g.js`; TypeScript reads the `.d.ts` beside it; Node loads the `.js` as is. The only
import a generated module makes is `import * as R from "@bjornpagen/grizzle/run"` (the wire library of "Codecs" and
the types of `program.ts`). The schema module itself is never imported by production code.

## Exports

| Export | Type (`program.ts`) | Service | One per |
|---|---|---|---|
| a read | `Read<I, O, R>` | `QueryDb` | `g.query` |
| a page | `Page<I, Row, "Keyset" \| "Bidirectional", R>` | `QueryDb` | `g.paged` |
| a write | `Write<I, O, K, R>` | `QueryDb` | `g.write` |
| a load | `Load<I, O, K, R>` | `CopyDb` | `g.load` |
| a watch | `Watch<I, Row, R>` | a live leader *(may change)* | a live read |
| a login | `Login<Name, Roles>` | | `g.login`; its `roles` record holds each `Role` |
| a brand | a type only (`string & R.Brand<"ItemId">`) | | each domain |

`I` is the program's input record, `O` and `Row` its results, `K` the union of the constraint ids a write can be
refused for (`never` when every constraint is proved), `R` the union of the role names that may run it. Every record
is readonly with every member present: no optional member, no `undefined`, no `null`. Exact integers are `bigint`,
numerics `R.Numeric`, digests `R.Sha256`, transaction-time timestamps `bigint` epoch microseconds, sums tagged unions.

## Program data

The data members below are exactly what `Grizzle.Program` (import depth 5) holds and are JSON-representable; the function
members ("Codecs") are printed from the wire types the data names. In the JSON fixture form
(`packages/run/test/fixtures/*.program.json`, which C-DATA's tests compare against) each function member is absent;
`web.program.json` is the first, and `web.install.sql` beside it the installation it binds, written by hand in the
shape this page states, for the runtime's PostgreSQL tests.

### Statements

```ts
interface Column { name: string; type: string }   // wire type: "int8", "text", "bytea", "numeric", "bool", "uuid",
                                                   // "timestamp", ..., or "\"schema\".\"type\"" of the installation
interface Statement {
  name: string        // "s_" + 52 base32 chars of SHA-256(canonical text, param and column types, advice)
  text: string        // $1..$n; fully schema-qualified; no literal values
  advice: string      // the whole pg_plan_advice text; "" when the statement plans no choice
  params: string[]    // each $n's wire type, in order
  columns: Column[]   // result columns, in order
}
type NonEmpty<A> = [A, ...A[]]
```

- A statement is sent by the extended protocol under its `name`, never SQL `PREPARE`; the name is its content
  address, so one name never denotes two statements, and pg parses it once per connection and binds it after.
- A statement's parameters come from the program's input alone. Claims, the role, the timeouts, the advice and the
  contract are the prologue's ("Logins").
- A relation input is one parameter in PostgreSQL's composite-array text form (`{"(f1,f2)",...}`, every field
  quoted; `R.wire.arrayLiteral`, `R.wire.recordLiteral`); the server resolves its types from the function's
  signature, so no Describe round trip is needed. A scalar `bytea` or digest is sent as bytes (binary); every other
  parameter as text.
- A domain parameter is cast in the text (`$1::"qti"."ItemId"`), so the server checks it: a value its domain's CHECK
  refuses fails with check_violation (23514) naming a constraint of `Login.domains`, which the runtime answers as
  `DomainRefused { domain }`. No pattern is checked in the app.
- Result columns are never NULL (grizzle's SQL proves it); a NULL cell is a defect of the generated module.

### The five cases

| Case | Data | Function members |
|---|---|---|
| `Read` | `tag: "Read"`, `name`, `roles`, `prepared.statement`, `cardinality: "One" \| "Many"` | `prepared.encode`, `decode` |
| `Page` | `tag: "Page"`, `name`, `roles`, `form` (below) | each statement's `encode`, `decode`, `cursorOf` |
| `Write` | `tag: "Write"`, `name`, `roles`, `call.statement`, `refusals[]` | `call.encode`, `outcome`, violating codecs |
| `Load` | `tag: "Load"`, `name`, `roles`, `stagingTables` (non-empty: `copy`, `columns`), `apply.statement`, `refusals[]` | `stagingTables[].encode`, `apply.encode`, `outcome`, violating codecs |
| `Watch` | `tag: "Watch"`, `name`, `roles`, `snapshot.statement`, `live` | `snapshot.encode`, `decode`, `keyOf` |

- **Read.** `decode(rows)` reads every row into the output: for `One` the row itself (exactly one row, else a
  defect), for `Many` the rows in result-key order.
- **Write.** One statement, the call of the write's installed `SECURITY DEFINER` PL/pgSQL function:
  `SELECT * FROM "__grizzle_<root>".w_<52 base32>($1, …)`, owned by the role's writer role `w_<role>` (with
  `SET search_path = pg_catalog`, `row_security = on`, `grizzle_w.claims = ''`). Its locks, strata, maintenance of
  stored derived relations, set-wise constraint checks, per-statement `SET LOCAL pg_plan_advice.advice` and
  `SET CONSTRAINTS ALL IMMEDIATE` are inside it; its one row is the read-back, a content-addressed composite holding
  the outcome and the commit mark (`pg_current_xact_id()`). There is no other write form.
- **Load.** `stagingTables` is non-empty by type (a program that fills no staging table is a Write). Each is an installed
  `UNLOGGED` staging table `st_…` filled by `copy` (`COPY "__grizzle_<root>".st_… (cols) FROM STDIN (FORMAT binary)`);
  `apply` calls the load's apply function `a_…`, which reads and clears the rows of its own transaction.
- **Page.** `form` is `{ tag: "Keyset", first, after }` or `{ tag: "Bidirectional", first, after, last, before }`,
  each a statement asking for `size + 1` rows (`last` and `before` in descending key order). *(may change: a
  `Positioned` form, lane C-LOWER.)*
- **Refusal** data: `{ sqlstate, constraint, id, violating }`; `violating` is `{ tag: "Detail" }` (a checked invariant
  raised its violating keys in the error's DETAIL) or `{ tag: "Read", prepared: { statement } }` (a native constraint's
  violating rows, read after the rollback under the same principal). `sqlstate` and `constraint` are what pg reports
  (`DatabaseError.code`, `.constraint`); `id` is the constraint's id in the schema, a member of `K`.
- **Watch** *(may change: the live lane)*. `snapshot` is one READ COMMITTED statement whose last column is
  `pg_current_snapshot()`; `live = { publication, relations: [{ relation: "schema.table", key: [positions in the
  pgoutput tuple] }] }`.

### Logins

```ts
interface Login {
  name: string                    // the PostgreSQL login role: NOINHERIT NOBYPASSRLS, no direct grant of its own
  bindingFormatVersion: 1
  fingerprint: string             // the installation state this binding was generated against
  contractId: string              // digest of the database interface and constraint set the binding relies on
  connections: number             // the login's declared query pool size
  loadConnections: number         // the login's declared load pool size (clients out of pipeline mode)
  slaMillis: number               // the login's declared bound on one call
  fence: { sqlstate: "GZ001"; constraint: "grizzle_fence"; diagnose: Statement }
  domains: { constraint: string; domain: string }[]
  prologue: Statement
  handshake: Statement
  cacheProbe: { read: Statement; bump: Statement }   // (may change: lane NEXT-EDGE)
  lease: { statement: Statement; ttlMillis: number }
  verifier: { lockKey: string; record: Statement; cases: { statement: string; prepare: string; explain: string }[] }
  roles: Record<string, { name: string; dbRole: string }>   // + each role's claims decoder and JSON printer
}
```

- **The prologue** is the one SELECT after `BEGIN` of every call: a plain SELECT of `set_config(…, true)` calls and,
  last, the fence function, run as the login itself. It is never one SECURITY DEFINER function, since PostgreSQL
  refuses to set `role` inside one; the fence function is SECURITY DEFINER and executable by every read role. Its
  parameters, in order: `$1` the role's
  `dbRole` (`set_config('role', $1, true)`: `SET LOCAL ROLE` into the role's read role, a NOLOGIN role granted to the
  login), `$2` the call's remaining deadline in whole milliseconds, at least 1 (`statement_timeout`,
  `transaction_timeout`, `lock_timeout`, all local), `$3` the claims' JSON (`grizzle_r.claims`, which the role's
  policies read), `$4` the statement's advice (`pg_plan_advice.advice`; inert under mode `Off`, so the same text runs
  in both modes), `$5` the contract id, which the fence checks, raising GZ001 / `grizzle_fence` on a mismatch only.
- `fence.diagnose($1 contract)` answers one `text` column: `Behind`, `Migrating`, `Migrated` or `Incompatible`.
- `handshake`, `diagnose`, `cacheProbe`, `lease` and `verifier.record` run as the login itself, outside the prologue;
  the compiler grants the login EXECUTE on exactly the functions they call.
- `cacheProbe` *(may change)*: `read` answers one cacheable row of a counter, `bump` changes it.
- `lease.statement` is `lease_binding($1 deployment id, $2 fingerprint)`; `ttlMillis` is the lease's lifetime.
- `verifier.lockKey` is a decimal `int8` text (the installation's verifier lock key). `verifier.record` is
  `record_plan_verdict($1 mode, $2 statement name, $3 verdict tag, $4 notes text[])`. Each case's `prepare` uses a
  `v_` name, never an `s_` one.

## Codecs

```ts
type Param = Uint8Array | string            // bytes: binary format; string: text format (pg's rule)
type Cells = ReadonlyArray<Uint8Array>      // one row, binary cells in column order
type Encoded<A> = { tag: "Encoded"; value: A } | { tag: "InputRefused"; fault: { path: string[]; fault: string } }

prepared.encode(input: I): Encoded<Param[]>                     // $1 on
read.decode(rows: Cells[]): O                               // every row of a read
page.decode(cells: Cells): Row                              // one row of a page
cursorOf(row: Row): string                                  // a page's cursor at this row (opaque, URL-safe)
outcome(rows: Cells[]): O                                   // a write's or load's rows
stagingTable.encode(input: I): Encoded<Iterable<Uint8Array>>       // the PGCOPY binary stream, header to trailer
violating.decode(detail: string): string[]                    // Detail violating: the violating keys
violating.decode(cells: Cells): string                        // Read violating: one violating key
keyOf(row: Row): string                                     // a live row's key
role.claims(payload: JsonObject): Encoded<C>                // a verified Clerk token's payload to typed claims
role.json(claims: C): string                                // the claims' canonical JSON, for the prologue
verifier.cases[i].verdictOf(mode, explain: string): PlanVerdict // from EXPLAIN (FORMAT JSON)'s text
```

- **Encoders** are straight-line: they check the shapes the types cannot state (NFC with an ASCII fast path, byte
  bounds, the input's byte budget) and refuse with the member's path, before any I/O; they never normalize. Patterns
  and value domains are left to the domain CHECKs.
- **Decoders** are straight-line calls of the runtime's wire readers (`R.wire.int8(cell)`, `R.wire.text(cell)`,
  `R.wire.numeric(cell)`, `R.wire.record(cell)`, `R.wire.array(cell)`, …) returning fixed-shape object literals; no
  per-row Effect, no intermediate arrays. A reader throws only on bytes the server cannot have sent for its type,
  which the runtime reports as a defect. PGCOPY streams use `R.wire.copyStream` with `R.wire.write*` fields.
- `role.claims` takes the verified payload as `@bjornpagen/grizzle-text/json`'s `JsonObject` (strict: numbers kept as
  their text, no duplicate keys, JSON null its own arm), as the edge reads it.
- Codecs keep no state between calls.

## Protocols

The runtime runs over node-postgres (`pg` >= 8.23). Every statement is sent as `{ name, text, values, rowMode:
"array", binary: true }` with every type parser the identity, so each cell arrives as its binary bytes. A call runs as
a `Principal` (`R.principal(role, claims)`: the role's name, its `dbRole` and its claims' JSON).

### Reads, pages and writes

One pipelined transaction, one round trip, on a client of the `QueryDb` pool (pipeline mode):

```text
BEGIN READ ONLY          -- BEGIN for a write
<prologue>($1 role, $2 timeout ms, $3 claims, $4 advice, $5 contract)
<the statement>          -- the read, a page statement, or SELECT * FROM w_…(…)
COMMIT
```

- pg writes a Sync after every message, so a failed `BEGIN` would let the later messages run in autocommit. That is
  harmless by construction: the login holds no grant of its own, every function the compiler installs has EXECUTE
  revoked from PUBLIC, and a `set_config(…, true)` outside a transaction lasts one statement, so the statement after
  it runs as the bare login and is refused. A `BEGIN` that does not answer `BEGIN`, and a `COMMIT` that does not answer
  `COMMIT` (an aborted transaction answers `ROLLBACK`), fail the call as a rollback (`Unavailable`, `server`).
- A call whose deadline passed before anything was sent fails `Unavailable` (`deadline`) and sends nothing.
- A client goes back to the pool only after its `COMMIT` answered `COMMIT`, so it is idle; any other end destroys it.
- A page binds `{ input, size, from }` and runs the statement its `from` names (`First` → `first`, `After c` →
  `after`, `Last` → `last`, `Before c` → `before`); it answers the first `size` rows in key order with
  `after: More(cursorOf(row))` when the extra row came, and `before` likewise for the backward statements (`End`
  for a keyset page's `before`).
- **Deadline.** The prologue gives the server the remaining deadline as its timeouts, so the server ends the call by
  then (57014, 55P03, 25P04: `Unavailable`, retry safe). Past the deadline, a direct connection asks the server to
  cancel (`pg_cancel_backend` of the client's backend, from a fresh connection; Hyperdrive relies on the server's
  timeouts) and the runtime waits up to `slaMillis` more for the answer.
- **Commit-unknown.** A write's pipeline holds its COMMIT, so once it is handed to pg an ERROR on any message proves
  a rollback, while a lost connection, silence past the grace, or a FATAL or PANIC answering the COMMIT itself (the
  server ended the session, perhaps after the commit was durable) is `CommitUnknown`. A FATAL answering an earlier
  message (25P04, the server's transaction timeout, among them) proves a rollback. A read's every such end is
  `Unavailable`.

### Loads

On a client of the `CopyDb` pool (out of pipeline mode), each awaited in turn: `BEGIN` (its answer must be `BEGIN`),
the prologue, each staging table's `COPY … FROM STDIN (FORMAT binary)` with its stream, the apply call, `COMMIT`. Before
`COMMIT` is sent every failure proves a rollback (retry safe); `CommitUnknown` only after.

### Watch *(may change: the live lane)*

A long-lived direct leader holds the installation's replication slot and fans events out through a broker (LISTEN on
a direct deployment, a Durable Object on Workers). A subscriber subscribes first, then runs `snapshot` (one READ
COMMITTED statement answering its rows and `pg_current_snapshot()`), drops buffered events whose commit xid the
snapshot already shows, and streams `reset | upsert | remove | ready` keyed by `keyOf`. No REPEATABLE READ anywhere.

### Handshake

Once per pool or isolate, before its first call, the runtime runs `handshake` (no parameters, one round trip) and
reads one row of these columns, in this order:

| Column | Wire type | Meaning |
|---|---|---|
| `mode` | `text` | `On` when `pg_plan_advice.feedback_warnings` is in `pg_settings` with `vartype = 'bool'`, else `Off` |
| `recorded` | `text` | the mode the installation last recorded (`Off` or `On`) |
| `server_version_num` | `int4` | at least 190000 |
| `plan_cache_mode` | `text` | must be `force_generic_plan` (the login's and its roles' setting) |
| `jit` | `bool` | must be false |
| `geqo` | `bool` | |
| `geqo_threshold` | `int4` | must exceed 8 when `geqo` is on |
| `join_collapse_limit` | `int4` | at least 8 |
| `from_collapse_limit` | `int4` | at least 8 |
| `stash` | `text` | `pg_stash_advice.stash_name`, must be empty (`''` when absent) |

A server breaking a "must" is refused (`Unavailable`, phase `handshake`, naming the setting). `mode` differing from
`recorded` is logged as the typed warning `PlanAdviceModeChanged { recorded, server }` and starts the verifier; it
never refuses a call. On Hyperdrive the isolate also runs `cacheProbe` (read, bump, read, in autocommit): the same
answer twice means the binding caches, and the isolate is refused (`Unavailable`, phase `connect`).

### Verifier, lease and fence

- **Verifier.** One instance per installation, elected by `pg_try_advisory_xact_lock(lockKey)` in its own
  transaction, runs each case (`PREPARE`, then `EXPLAIN (COSTS OFF, FORMAT JSON[, PLAN_ADVICE])` of `EXECUTE` with
  typed dummy arguments), reads the verdict of each plan with the case's `verdictOf`, and stores each verdict with `record`. Others
  skip. Verdicts never refuse a call. It runs in the background (`waitUntil` on Vercel and Workers) on a connection
  destroyed after, so its prepared names never reach the pool.
- **Lease.** The runtime renews the binding's lease when a quarter of `ttlMillis` passed since its last renewal, in
  the background; a lease is seeded at deploy, so a renewal never gates a call.
- **Fence.** On GZ001 / `grizzle_fence`, or a catalog-drift SQLSTATE (0A000, 26000, 42P05, 42883, 42P01, 42703,
  XX000, an unmapped 23xxx), the runtime discards the client and runs `fence.diagnose` once on a fresh one, as the
  login: `Stale { reason }` (3F000 or 42P01 from the diagnosis itself is `Behind`).

### Errors

| What happened | Error (`errors.ts`) |
|---|---|
| an encoder refused | `InputRefused { fault }` (nothing sent) |
| 23514 naming a constraint of `Login.domains` | `DomainRefused { domain }` |
| GZ001 or catalog drift, diagnosed | `Stale { reason }` |
| a write's or load's error matches a refusal `(sqlstate, constraint)` | `Refused { constraint: id, violating: Confirmed keys \| ConcurrentChange }` |
| no connection; a read's lost connection; 57014, 55P03 or 25P04; any other server error | `Unavailable { retry: "safe", phase }` |
| a write's or load's COMMIT handed to pg and nothing settled it, or a FATAL or PANIC answered that COMMIT | `CommitUnknown { retry: "never" }` |

A read or page answers `ReadError` (`InputRefused | DomainRefused | Stale | Unavailable`); a write or load
`WriteError<K>`, which adds `CommitUnknown` and `RefusedFor<K>`. After any error or interruption the client is
destroyed (`release(err)`), never returned to the pool. The runtime retries nothing.

## The declarations

```ts
import type * as R from "@bjornpagen/grizzle/run"
export type ItemId = string & R.Brand<"ItemId">
export declare const itemsByStandard: R.Read<{ readonly standard: string },
  ReadonlyArray<{ readonly id: ItemId; readonly title: string }>, "author">
export declare const align: R.Write<{ readonly rows: ReadonlyArray<{ readonly item: string; readonly standard: string }> },
  R.Outcome<"Alignment">, "Alignment.key" | "align.where", "author">
export declare const Web: R.Login<"web", { readonly author: R.Role<"author", { readonly sub: UserId }> }>
```

Brands are minted only by generated decoders; the brand's symbol is not exported to consumer code.

## The runtime's entries

```ts
import * as R from "@bjornpagen/grizzle/run"

R.principal(role, claims): Principal<Name>
R.read(program, input, who): Effect<O, ReadError, R.QueryDb | R.Deadline>
R.page(program, { input, size, from }, who): Effect<PageOf<Row>, ReadError, R.QueryDb | R.Deadline>
R.write(program, input, who): Effect<O, WriteError<K>, R.QueryDb | R.Deadline>
R.load(program, input, who): Effect<O, WriteError<K>, R.CopyDb | R.Deadline>
R.Deadline.within(duration)(effect)          // every call runs under a deadline
```

Each deployment's layer provides the services it has: `R.NodeDb.layer({ login, connection, deploymentId })` (two
`pg.Pool`s: `QueryDb` in pipeline mode, `CopyDb` out of it), `R.VercelDb.layer({ ..., attachDatabasePool, waitUntil })`
(the same pools registered with `attachDatabasePool`, background work by `waitUntil`, both from
`@vercel/functions`), and `R.CloudflareDb.layer(isolate, { connectionString, waitUntil })` with
`isolate = R.CloudflareDb.isolate(login, deploymentId)` made once at the top of the module (a `pg.Client` per lease over a
caching-disabled Hyperdrive binding, `nodejs_compat`: `QueryDb` only, so a `load` there fails to typecheck).
