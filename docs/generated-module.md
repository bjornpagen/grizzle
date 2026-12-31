# The generated module

Normative. This is the contract between the compiler (Idris: `Grizzle.Program` holds its data, `Grizzle.Emit.Module`
and `Grizzle.Emit.Codecs` print it) and the runtime (`packages/run`, `@bjornpagen/grizzle-run`, published as
`@bjornpagen/grizzle/run`), which interprets it. Its TypeScript form is `packages/run/src/program.ts`; this page states
what each member means and how the runtime runs it. Where the two disagree, this page is fixed and the source is the
bug.

Status: **draft 4** (results are text; per-role calls; positioned pages; live reads refreshed by key; run against
PostgreSQL 19 by test/pg/run). Before it, draft 3. It takes in architecture v6 and its corrections: every call is one pipelined transaction opened by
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
| a write | `Write<I, O, K, L, R, W>` | `QueryDb` (and `DenQueue` when `W` is non-empty) | `g.write` |
| a load | `Load<P, D, A, K, L, R, W>` | `CopyDb` (and `DenQueue` when `W` is non-empty) | `g.load` |
| a watch | `Watch<I, Row, R>` | `QueryDb` and `LiveDb` | a live read |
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

A program names the logins and roles that may call it. Before acquiring a database session, the
runtime checks both lists against the principal and fails with `NotPermitted` on either mismatch.
This applies to JavaScript and TypeScript callers, including measurement calls. Call gates, row
policies and PostgreSQL privileges still apply to every admitted call. A service must derive the
principal from its authenticated caller and use trusted generated program definitions.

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
| `Write` | `tag: "Write"`, `name`, `roles`, `calls` (keyed by role: `{ [role]: { statement } }`), `expected[]`, `commitTags` (on armed writes), `refusals[]`, `wakes[]` | `calls[role].encode`, `outcome`, violating codecs |
| `Load` | `tag: "Load"`, `name`, `roles`, `stagingTables` (non-empty: `copy`, `columns`), `calls` (keyed by role), `expected[]`, `refusals[]`, `wakes[]` | `stagingTables[].encode`, `calls[role].encode`, violating codecs |
| `Watch` | `tag: "Watch"`, `name`, `roles`, `snapshot.statement`, `live` (`relation`, `key`, `refresh.statement`) | `snapshot.encode`, `live.refresh.encode`, `decode`, `keyOf` |

- **Read.** `decode(rows)` reads every row into the output: for `One` the row itself (exactly one row, else a
  defect), for `Many` the rows in result-key order.
- **Write.** One call per role that may run it (`calls`, a record keyed by role name, so a role without a call cannot be written): each role's writer role `w_<role>` owns its own function,
  with that role's row security, and the runtime runs the call of the principal's role. Each is one statement, the call
  of an installed `SECURITY DEFINER` PL/pgSQL function:
  `SELECT * FROM "__grizzle_<root>".w_<52 base32>($1, …)`, owned by the role's writer role `w_<role>` (with
  `SET search_path = pg_catalog`, `row_security = on`, `grizzle_w.claims = ''`). Its locks, strata, maintenance of
  stored derived relations, set-wise constraint checks, per-statement `SET LOCAL pg_plan_advice.advice` and
  `SET CONSTRAINTS ALL IMMEDIATE` are inside it; its one row carries the commit mark (`OUT o__0 xid8`,
  `pg_current_xact_id()`), any committed outcome arm columns, and the read-back arrays. There is no other write form.
- **Outcome arms and `expected[]`.** `g.updateProgram`'s seventh argument `(q) => [...]` declares outcome arms in three
  kinds, evaluated in declared order (every pre-state arm precedes every committed arm; out-of-order lists are refused
  `GZ0607`, and outcome arms on `g.load` are refused `GZ0090`):
  - **Refused arm** (`g.refuseWhen(arm, status, body)` / `g.refuseUnless(arm, status, body)`, `status` in
    `403 | 404 | 409 | 412 | 422`): read before the program's first change under its locks; fires when `body` yields a
    tuple (`When`) or none (`Unless`), raising `GZ006` with `CONSTRAINT = <arm>`, rolling back the transaction, and
    answering `{ tag: "<arm>" }` on `R.write` and `R.measureWrite` (zero Den wakes, zero `onCommit`).
  - **Unchanged arm** (`g.unchangedWhen(arm, body)` / `g.unchangedUnless(arm, body)`): same pre-state evaluation and
    `GZ006` rollback; answers `{ tag: "<arm>" }` with HTTP status `200` (zero Den wakes, zero `onCommit`).
  - **Committed arm** (`g.outcomeArm(arm, body)`): read in the call's final state after all changes and checks (at most
    one tuple, last committed arm total; fields `tag` and `row` are reserved, `GZ0604`). The first hit wins.
  - Each entry of `expected[]` is either a constraint-backed arm (`{ constraint, sqlstate, arm, status, answer }`) or a
    pre-state outcome arm (`{ sqlstate: "GZ006", arm, status, answer }`).
  - A write with no expected or outcome arms answers its bare read-back row. A write with expected or pre-state arms
    and no committed arms answers `{ tag: "committed", row }` on commit and `{ tag: "<arm>" }` on a rolled-back arm.
  - A write with committed arms (an armed write, `R.ArmedWrite`) exports `commitTags: NonEmpty<string>` (the committed
    arm names in declared order). Its function returns `OUT o__0 xid8`, `OUT o__1 int2` (0-based index of the winning
    arm), `OUT o__2 .. o__(1 + totalArmCols)` each typed `T[]` (one element for the winning arm and `'{}'` for every
    non-winning arm, enforced by a single `coalesce(o__k, '{}')` epilogue before the sole `RETURN;`, so no cell is ever
    `NULL`), followed by read-back arrays from `o__(2 + totalArmCols)`. `outcome(rows)` decodes each winning arm field
    with `R.kit.armCell(r, c)` and answers `{ tag: "<arm>", ...fields, row }`. Den (`den.bind`, `den.bindExpected`) and
    `wakes` treat a call as committed iff it returned a committed row (a tag in `commitTags` for an armed write, or
    `"committed"` / bare row for a plain write).
- **Load.** `stagingTables` is non-empty by type (a program that fills no staging table is a Write). Each is an installed
  `UNLOGGED` staging table `st_…` filled by `copy` (`COPY "__grizzle_<root>".st_… (cols) FROM STDIN (FORMAT binary)`);
  each of `calls` (one per role) calls the load's apply function `a_…`, binding the load's scalars (`<Prog>$Params`)
  once as its parameters, which reads and clears the rows of its own
  transaction.
- **Wakes.** `wakes` of a Write or a Load is the names, ascending, of the den flows a committed call can make work
  for, empty where the installation declares no flow or the program enables none. The compiler derives it
  (Den.Wakes): a flow's work reads are what its `due` and `expired` queries and its claim, admit and finish-starting
  programs read, down to the installation's tables, and a program wakes the flow where one of its changes (or a
  family accumulator it advances) can add a row to one of them: an insert under a positive read, a delete under an
  antijoin's right side, an update or an opaque read either way. It is a superset over the program's arguments,
  never a subset, den's own programs aside: the programs every wake of a flow calls (its schedules' requests, its
  admit, its finish-starting program) wake no flow, and the programs its drain calls for one task's step (claim,
  spend, requeue, lapse, each kind's ends) wake every flow they can but their own, so every ring is caused by an
  application's call or one task's step, never by a wake alone. The module that exports the program carries the
  member; the login's contract id does not hold it.
- **Page.** `form` is `{ tag: "Keyset", first, after }`, `{ tag: "Bidirectional", first, after, last, before }` or
  `{ tag: "Positioned", at }`, each a statement asking for `size + 1` rows (`last` and `before` in descending key
  order). A positioned page seeks a dense position column (`position >= $n`, then `size + 1`, after the input's
  parameters), never OFFSET; its cursor names the next position.
- **Refusal** data: `{ sqlstate, constraint, id, violating }`; `violating` is `{ tag: "Detail" }` (a checked invariant
  raised its violating keys in the error's DETAIL) or `{ tag: "Read", prepared: { statement } }` (a native constraint's
  violating rows, read after the rollback under the same principal). Native PERIOD coverage uses
  `{ tag: "Period", schema }`. PostgreSQL reports the child schema and constraint but no typed keys, so
  the refusal has `violating.tag === "NotReported"`. The client never parses the localized message.
  Text patterns enforced directly on columns use `{ tag: "Column", schema, table }`. The refusal
  identifies the field and rule as `column <schema>.<table>.<field> <rule>`, with `NotReported` keys.
  `sqlstate` and `constraint` are what pg reports
  (`DatabaseError.code`, `.constraint`); `id` is the constraint's id in the schema, a member of `K`.
- **Watch.** `snapshot` is one READ COMMITTED statement answering ONE row of two columns: `rows`, an array of the
  row composite in result-key order, and `snapshot`, `pg_current_snapshot()`, so an empty watch still answers its
  snapshot. `live = { relation: "schema.table", key: [positions of its key columns in a pgoutput tuple], refresh }`:
  `refresh` is the watch's query restricted to `key = ANY($n)` after the input's parameters, its parameter the changed
  keys, each key's text `R.wire.recordLiteral` of its key columns' texts, which `keyOf(row)` also answers.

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
  domains: { constraint: string; domain: string }[]  // each domain's CHECK and each table CHECK backing it
  prologue: Statement
  handshake: Statement
  cacheProbe: { read: Statement; bump: Statement }   // (may change: lane NEXT-EDGE)
  lease: Statement
  live: { slot: string; publication: string }        // the installation's replication slot and publication
  verifier: { lockKey: string; record: Statement; cases: { statement: string; prepare: string; explain: string }[] }
  roles: Record<string, { name: string; dbRole: string }>   // + each role's claims decoder and JSON printer
}
```

- **The prologue** is the one SELECT after `BEGIN` of every call: a plain SELECT of `set_config(…, true)` calls and,
  last, the fence function, run as the login itself. It is never one SECURITY DEFINER function, since PostgreSQL
  refuses to set `role` inside one. The fence function is SECURITY DEFINER and EXECUTE-granted to the login: a
  function's privilege is checked when the statement starts, before the SELECT's own `set_config('role', …)` takes
  effect. Its
  parameters, in order: `$1` the role's
  `dbRole` (`set_config('role', $1, true)`: `SET LOCAL ROLE` into the role's read role, a NOLOGIN role granted to the
  login), `$2` the call's remaining deadline in whole milliseconds, at least 1 (`statement_timeout`,
  `lock_timeout`, both local; no `transaction_timeout`, whose expiry would end the session), `$3` the claims' JSON (`grizzle_r.claims`, which the role's
  policies read), `$4` the statement's advice (`pg_plan_advice.advice`; inert under mode `Off`, so the same text runs
  in both modes), `$5` the contract id, which the fence checks, raising GZ001 / `grizzle_fence` on a mismatch only.
- `fence.diagnose($1 contract)` answers one `text` column: `Behind`, `Migrating`, `Migrated` or `Incompatible`.
- `handshake`, `diagnose`, `cacheProbe`, `lease` and `verifier.record` run as the login itself, outside the prologue;
  the compiler grants the login EXECUTE on exactly the functions they call.
- `cacheProbe` *(may change)*: `read` answers one cacheable row of a counter, `bump` changes it.
- `lease` is `lease_binding($1 deployment id, $2 member)`, the member the login's contract id's bytes.
- `verifier.lockKey` is a decimal `int8` text (the installation's verifier lock key). `verifier.record` is
  `record_plan_verdict($1 mode, $2 statement name, $3 verdict tag, $4 notes text[])`. Each case's `prepare` uses a
  `v_` name, never an `s_` one.

## Codecs

```ts
type Param = Uint8Array | string            // bytes: binary format; string: text format (pg's rule)
type Cells = ReadonlyArray<string>          // one row, each cell its type's output text, in column order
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
  per-row Effect, no intermediate arrays. Results are text: node-postgres reads every DataRow cell as UTF-8 text (its
  protocol parser has no binary mode), so a binary result cell would arrive re-encoded and lossy. A reader parses its
  type's output text (ISO DateStyle, `bytea_output = hex`; composites and arrays in their text forms) and throws only
  on text the server cannot have sent for its type,
  which the runtime reports as a defect. PGCOPY streams use `R.wire.copyStream` with `R.wire.write*` fields.
- `role.claims` takes the verified payload as `@bjornpagen/grizzle-text/json`'s `JsonObject` (strict: numbers kept as
  their text, no duplicate keys, JSON null its own arm), as the edge reads it.
- **The kit** (`R.kit`, packages/run/src/kit.ts): `at`, `armCell`, `narrow`, `one`, `sum` and `sha256` for decoders;
  `encode(maxBytes, (c) => params)` whose `Check` writes each scalar's parameter text under its shape check (NFC,
  byte bounds, integer ranges, uuid shape) and the input's byte budget, plus `record`, `array`, `sum`, `sumOf`,
  `rows`, `limit` and `after`; `copy(rows, maxBytes, (row, c) => cells)` whose `CopyCheck` writes the same scalars in
  binary for a PGCOPY stream; `noParams`; `keyPart.<type>` (a decoded value's parameter text, for keys and cursors);
  `keyText`, `cursor`, `cursorParts`, `nextPosition`, `detailKeys`; and `R.frozen`, `R.Pattern<P>` (a pattern
  domain's arkregex type).
- **JSON** (`R.json`, packages/run/src/json.ts), for endpoints and claims: `decode(maxBytes, (c) => value)` with a
  reader per scalar under the same checks, `record`, `array`, `sum` (by member `tag`), `page` and
  `pageBidirectional`; writers `of.<type>`, `object`, `array`, `page`, and `canonical` (the claims' JSON). Dates and
  timestamps travel as PostgreSQL's ISO text, bytes as base64 in its one spelling, numbers as their text.
- **Ranges.** The client represents a finite half-open range as `{ readonly start, readonly end }` with `start < end`:
  `Int4Range` (`number`, signed 32-bit integers), `Int8Range` (`bigint`, signed 64-bit integers), `DateRange` (`number`,
  epoch days since 1970-01-01), and `TimestampRange` (`bigint`, epoch microseconds since 1970-01-01 UTC). JSON uses the
  same two required fields (`start`, `end`) with each endpoint's JSON form (exact numbers for integers, ISO text for
  dates and UTC timestamps). PostgreSQL text uses `[start,end)` (with quoted BC dates and quoted ISO timestamps). Binary
  COPY uses the inclusive-lower flag (`0x02`) and two length-prefixed binary endpoints (`int4send`, `int8send`,
  `date_send`, `timestamptz_send`).
- Codecs keep no state between calls.

## Protocols

The runtime runs over node-postgres (`pg` >= 8.23). Every statement is sent as `{ name, text, values, rowMode:
"array" }` with every type parser the identity, so each cell arrives as the text the server sent. A call runs as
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
- **Wakes.** A write or a load whose transaction committed, or whose commit is unknown, rings each flow of its
  program's `wakes` once, at the current UTC minute, on the `DenQueue` of the caller's context
  (`R.denWake.ringOf`), as the session's background work: it adds no statement to the call, and the queue's failure
  is logged and never the call's. A call that rolled back rings nothing. The type parameter `W` on `Write` and `Load`
  holds the exact literal tuple of woken flow names (`readonly []` or `readonly ["FlowA", ...]`), so `write` and
  `load` statically require `DenQueue` in the Effect context (`R.WakeService<W>`) whenever `W` is non-empty, and
  require no `DenQueue` when `W` is `readonly []`: forgetting `DenQueue` on a waking write is a compile-time error,
  never silent degradation to the cron census. A deployment that runs flows provides its queue's `DenQueue` layer
  (`R.denQueue.layer`, `R.denCloudflareQueue.layer`) to the runtime its writes run in and via `denWake: { tag: "Queue", layer }`
  to `gEdge.mount`; no application lists which write wakes which flow or rings one after a write.
- **Commit-unknown.** A write's pipeline holds its COMMIT, so once it is handed to pg an ERROR on any message proves
  a rollback, while a lost connection, silence past the grace, or a FATAL or PANIC answering the COMMIT itself (the
  server ended the session, perhaps after the commit was durable) is `CommitUnknown`. A FATAL answering an earlier
  message (25P04, the server's transaction timeout, among them) proves a rollback. A read's every such end is
  `Unavailable`.

### Loads

On a client of the `CopyDb` pool (out of pipeline mode), each awaited in turn: `BEGIN` (its answer must be `BEGIN`),
the prologue, each staging table's `COPY … FROM STDIN (FORMAT binary)` with its documents' stream (each a
`<Prog>$Document`), the apply call binding the scalars once, `COMMIT`. It answers `{ tag: "committed", documents }`,
each document `Applied`, `Refused` (pass, refusal) or `Expected` (pass, its expected key's answer), or, where the apply
call raised an expected key's unique violation, that arm's answer, the whole load rolled back. Before
`COMMIT` is sent every failure proves a rollback (retry safe); `CommitUnknown` only after.

### Watch

A long-lived direct process runs the installation's leader (`R.LiveLeader.layer`): one replication connection
streaming `login.live.slot` over `login.live.publication` (pgoutput protocol 1, COPY BOTH), which publishes, at each
Commit, the transaction's 32-bit xid and the rows it changed (new rows, old rows' keys), and only then confirms the
transaction's end position to the server, so the slot never forgets a change no subscriber was told of. A watch
subscribes first, then runs `snapshot` and answers each row (`Upsert`) and `Ready`; for each later commit the
snapshot does not show (its xid, widened by the snapshot's epoch, at or past xmin and running or past xmax) that
changed `live.relation`, it runs `live.refresh` over the changed keys under its own principal: a row it answers is an
`Upsert`, a changed key it does not answer that the watch holds is a `Remove`. Row security applies to every read;
nothing is evaluated host-side. No REPEATABLE READ anywhere. Cross-process fan-out (LISTEN on a direct deployment, a
Durable Object on Workers) *(may change: a later landing)*.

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
never refuses a call. On `Hyperdrive` the isolate also runs `cacheProbe` (read, bump, read, in autocommit): the same
answer twice means the binding caches, and the isolate is refused (`Unavailable`, phase `connect`); on `Pooled` (a
direct non-caching transaction pooler such as PlanetScale's port-6432 PgBouncer), `cacheProbe` is omitted. A cold
read, page, snapshot or write runs the handshake and its own transaction on one leased connection and schedules any
background verifier pass after the call finishes so cold startup neither opens a second connection nor competes with
the first call.

### Verifier, lease and fence

- **Verifier.** One instance per installation, elected by `pg_try_advisory_xact_lock(lockKey)` in its own
  transaction, runs each case (`PREPARE`, then `EXPLAIN (COSTS OFF, FORMAT JSON[, PLAN_ADVICE])` of `EXECUTE` with
  typed dummy arguments), reads the verdict of each plan with the case's `verdictOf`, and stores each verdict with `record`. Others
  skip. Verdicts never refuse a call. It runs in the background (`waitUntil` on Vercel and Workers) on a connection
  destroyed after, so its prepared names never reach the pool.
- **Lease.** The handshake registers the binding's lease (deployment, login, member) once per pool or isolate; a
  lease already standing is left as it is. A lease has no lifetime and is never renewed: it ends only when
  `grizzle drain <config> (--all | <deployment>...)` ends it, or atomically inside a retiring folder's cutover
  transaction when `grizzle migrate` is given `--drain-all` or `--drain <deployment>...`. Without those flags,
  `grizzle migrate` refuses a folder that retires a contract a leased binding holds (GZ0918), naming the deployments.
  PostgreSQL holds nothing that tells a deployment that still serves from one that is gone, so `grizzle drain` does
  not refuse one that still serves: drained ahead of time, it leases again at its next handshake, and once a folder
  retires its contract each of its calls is `Stale`.
- **Fence.** On GZ001 / `grizzle_fence`, or a catalog-drift SQLSTATE (0A000, 26000, 42P05, 42883, 42P01, 42703,
  XX000, an unmapped 23xxx), the runtime discards the client and runs `fence.diagnose` once on a fresh one, as the
  login: `Stale { reason }` (3F000 or 42P01 from the diagnosis itself is `Behind`).

### Errors

| What happened | Error (`errors.ts`) |
|---|---|
| an encoder refused | `InputRefused { fault }` (nothing sent) |
| 23514 naming a constraint of `Login.domains` | `DomainRefused { domain }` |
| GZ001 or catalog drift, diagnosed | `Stale { reason }` |
| a write's or load's error matches a refusal `(sqlstate, constraint)` | `Refused { constraint: id, violating: Confirmed keys \| ConcurrentChange \| NotReported }` |
| no connection (phase `connect`; `credentials` when the server refused the login's credentials, 28P01 or 28000); a read's lost connection; 57014, 55P03 or 25P04; any other server error | `Unavailable { retry: "safe", phase }` |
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
export declare const Web: R.Login<"web", { readonly author: R.Role<"web", "author", { readonly sub: UserId }, false> }>
```

Brands are minted only by generated decoders; the brand's symbol is not exported to consumer code.

## The runtime's entries

```ts
import * as R from "@bjornpagen/grizzle/run"

R.principal(role, claims): Principal<Name>
R.read(program, input, who): Effect<O, ReadError, R.QueryDb | R.Deadline>
R.page(program, { input, size, from }, who): Effect<PageOf<Row>, ReadError, R.QueryDb | R.Deadline>
R.write(program, input, who): Effect<O, WriteError<K>, R.QueryDb | R.Deadline | R.WakeService<W>>
R.load(program, params, documents, who): Effect<LoadOutcome<K, A>, WriteError<K>, R.CopyDb | R.Deadline | R.WakeService<W>>
R.watch(program, input, who, perRead): Stream<LiveEvent<Row>, ReadError, R.QueryDb | R.LiveDb>
R.probeCache: Effect<void, Unavailable, R.QueryDb | R.Deadline>   // the Hyperdrive cache probe, for a deploy gate
R.Deadline.within(duration)(effect)          // every call runs under a deadline
```

Each deployment's layer provides the services it has: `R.NodeDb.layer({ login, reach, credential, host, deploymentId })`
(`QueryDb` in pipeline mode, `CopyDb` out of it, each call's session leased from the login's connection limit and
ended or handed to a waiting call of the instance when the call ends; `host` is `LongLived`, background work a
detached fiber, or `Freezable` with its platform's `waitUntil`), and `R.CloudflareDb.layer(isolate, { connectionString, pooler, waitUntil })` with
`isolate = R.CloudflareDb.isolate(login, deploymentId)` made once at the top of the module (a `pg.Client` per lease over
`pooler: "Hyperdrive"` or direct `pooler: "Pooled"`, `nodejs_compat`: `QueryDb` only, so a `load` there fails to typecheck), and
`R.LiveLeader.layer({ login, connection })` for a long-lived process that runs live reads (`LiveDb`; the connection's
role holds REPLICATION).
