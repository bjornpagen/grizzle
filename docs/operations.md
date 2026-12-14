# Operations reference

The reference grizzle's source and tests cite by heading (test/unit/dev/references.test.ts). A claim here that the code contradicts is a bug of this page, fixed here.

## Requirements in full

- **Peer dependencies.** `effect` 4.1.2 or a later 4.x, and `pg` (node-postgres) 8.23.1 or a later 8.x: install one copy of each beside grizzle. grizzle imports no driver: you pass the `pg` you import as each connection's `driver`, and a `pg` without pipeline mode, which every call's pipelined flight needs, is a type error there. `@types/pg`, where TypeScript reads `pg`'s types, is an optional peer.
- **TypeScript.** Your tsconfig typechecks grizzle's source as part of your program, so it needs `allowImportingTsExtensions` (grizzle's modules import each other by their `.ts` paths) and `moduleResolution` `nodenext` or `bundler`, which read the packages' `exports` and `imports`. grizzle's own tsconfigs extend only files inside its repository, so a tool that reads the nearest tsconfig of each module, as Vite does, needs nothing else of yours. grizzle-text (`packages/text`) needs TypeScript 7.1 or later, the first with the `es2026` library: its `lib` is `es2026` or later (for `Map.prototype.getOrInsertComputed` and `Uint8Array.fromBase64`) and its `types` include `node` (for `TextEncoder` and `TextDecoder`), and it holds with `strict` off. `packages/text/tsconfig.floor.json` is that floor, run by the package's typecheck.
- **A refusal beside a TypeScript error.** A grizzle refusal reported beside a TypeScript error at its source, such as TS2552 or TS2304 (a name no module declares), is that error's cascade: the unresolved name reads as `any`, and a check downstream of it can no longer read what it states. Fix the first TypeScript error.
- **Hardened Node.** grizzle runs under `--disable-proto=delete` and `--disable-sigusr1`: it never touches `Object.prototype.__proto__`, the `grizzle` command starts with both flags, and every test runs under both.
- **The database.** UTF8 with the builtin `C.UTF-8` locale, on a server host that has the `C.UTF-8` operating-system locale. `btree_gist` must be available; a migration creates it when a no-overlap key or a coverage rule needs it. pgvector 0.8.7 is needed only for vector fields; it is not a trusted extension, so a superuser creates `vector` first where the migration role cannot.

### A migration role that owns the database

It owns the schema and the database, and has CREATEROLE to create the PostgreSQL roles of your logins and roles. It needs no superuser. A role without CREATE on the database fails the first migration with 42501 ("permission denied for database") at its first statement, the CREATE SCHEMA of the installed schema: the database's owner holds CREATE on it, and another role only where it is granted. A migration that creates `btree_gist`, a trusted extension, needs it too. It also holds `pg_signal_backend` (`GRANT pg_signal_backend TO <migration role>`, which a superuser gives, or a role holding it WITH ADMIN): a migration that drops a role first ends the sessions holding that role's temporary objects ([Deploying](#deploying)), and PostgreSQL lets a role end a session only where it holds the privileges of the session's login or pg_signal_backend's. Without it, such a migration fails with 42501 ("permission denied to terminate process") and rolls back, as it fails with 2BP01 when nothing ends them.

- **The decoder login's replication right, which `grizzle migrate` gives** where the installation serves a live read, once its files commit: the REPLICATION attribute, which the migration role may give where it is a superuser or holds REPLICATION (a role that is no superuser gives it with its CREATEROLE and the ADMIN OPTION it holds on the decoder login, having created it, as PlanetScale's `postgres` does), or else, on Amazon RDS, a membership in `rds_replication`, which it may grant where it holds ADMIN on that role. Where it may give neither, the files stay committed and migrate is refused (`DecoderUnreplicated`, stage `replication`), naming the decoder login: as a superuser run `ALTER ROLE … REPLICATION`, or on RDS, as a member of `rds_superuser`, `GRANT rds_replication TO … WITH INHERIT TRUE, SET FALSE`, then migrate again.
- **Each login's sign-in, which `grizzle migrate` sets**: the connection's `signIn`, a function of each login's PostgreSQL role (its decoder login's among them, `roleNameOf(WebServed.decoder, connection.roleSpace)`), yields how it signs in: `{ kind: "password", password }`, a password of printable ASCII (U+0020 to U+007E), the one alphabet every client's SASLprep agrees on; `{ kind: "iam" }`, Amazon RDS's IAM authentication, a membership in `rds_iam` (WITH INHERIT TRUE, SET FALSE) and no password, refused where the cluster has no `rds_iam`; or `{ kind: "peer" }`, the operating-system account over the server's Unix socket or a WebSocket's far end, and no password. Every migrate sets every login's, nothing pending or not, so a rotated secret takes at the next migrate; it calls `signIn` for each login before any file runs, so a secret it cannot read refuses the apply with nothing run (stage `credentials`). No credential is ever text of a statement: migrate computes each password's SCRAM-SHA-256 verifier itself, at the server's `scram_iterations` under a fresh salt, and sends the verifier only as COPY data into a temporary table its transaction drops, which a DO block reads and sets nested and concealed (see [Login sign-in](#login-sign-in)). Each connection authenticates with exactly the password its configuration names: node-postgres never reads `PGPASSWORD` or `~/.pgpass` for one.
- **TLS with verify-full**, the only mode over the network. Plaintext is refused. Over the server's Unix socket there is no TLS: PostgreSQL offers none there, and nothing crosses a network. Over a WebSocket the TLS is the `wss:` URL's, its runtime's, and no password is sent: the far end admits the caller, and the server signs the session in by the far end's operating-system account (Deploying).
- **lz4 TOAST compression.** Every installed column of a type PostgreSQL may compress (typstorage main or extended: text and its domains, bytea and the SHA-256 digest domain, numeric, inet, cidr, sets, ranges, tsvector, variants, arrays) states `COMPRESSION lz4`, in its CREATE TABLE or ADD COLUMN, or for a table its statement creates with no column's (a stored derived relation's, the installation's secret) in an `ALTER TABLE ... SET COMPRESSION lz4` right after it, before any row, so its values compress by lz4 whatever the server's or the session's `default_toast_compression`; grizzle's own bookkeeping tables, whose values never leave their rows, state none. lz4 is PostgreSQL 19's default where it is built with lz4, and PlanetScale's PostgreSQL's default. A server built without lz4 refuses the first such statement with 0A000. A value stored before a migration stated lz4 on its column keeps the method it was compressed by until it is written again.
- **A direct connection.** PgBouncer is not supported.
- **A live source's WAL.** An installation that serves a live read decodes its changes from the WAL, so the server's `wal_level` is `replica`, PostgreSQL 19's default, which turns logical decoding on by itself when the source's replication slot is made, or `logical`. At `minimal`, which no slot changes, `grizzle migrate` refuses the apply before any statement runs (`WalLevelMinimal`, stage `wal`): a superuser sets `wal_level` and restarts the server.
- **A failover slot.** The live leader makes the source's replication slot with `FAILOVER true`, and alters a slot it finds standing without it into one where it stands, keeping its position, so a primary whose standbys synchronize slots (`sync_replication_slots`) keeps the slot across a failover, as PlanetScale's PostgreSQL requires. On a primary with no such standby the flag changes nothing.

## Login sign-in

`grizzle migrate` sets every login's sign-in after the apply's files commit and before its drift check, in one
transaction on a session of its own: a temporary table, `pg_temp.__sign_in`, ON COMMIT DROP; COPY FROM STDIN of each
password login's role and verifier; one DO block that revokes `CONNECT` and `TEMPORARY` on the database from `PUBLIC`,
then sets each login's sign-in and grants it `CONNECT` on the database; COMMIT. The password never leaves the
process, and the verifier is in no statement's text and no bound parameter, so neither reaches a server log line or a
statement statistic:

- ALTER ROLE takes no parameter, and a bound parameter of any statement is logged in full under `log_statement = all`,
  `log_min_duration_statement` and the sampled logs (PostgreSQL 19 src/backend/tcop/postgres.c errdetail_params) unless
  `log_parameter_max_length` is 0, a superuser's setting; auto_explain logs a planned statement's parameters; and
  pg_stat_statements keeps a top-level ALTER ROLE's text verbatim. COPY data is no statement's text: nothing logs it.
- The DO block reads each verifier into a variable and EXECUTEs the ALTER ROLE it formats, a nested statement, which
  `log_statement`, the duration logs and pg_stat_statements at `track = top` never record. Each login's statements are
  concealed: an error is raised again with its SQLSTATE and message alone, so the CONTEXT that quotes the nested text is
  never logged or sent, and `log_min_error_statement` logs the DO's own text, which holds no verifier.
- pg_stat_statements at `track = all` with `track_utility` on records nested statements' texts: migrate reads both
  settings in its survey and refuses the apply before anything runs (`SignInTracked`, stage `credentials`).
- Every standing login it signs in must be one the migration identity may alter, as PostgreSQL's ALTER ROLE requires:
  not a superuser (unless the identity is one), and held by the identity WITH ADMIN OPTION, which it holds on every role
  its migrations create. migrate reads both in its survey and refuses the apply before anything runs
  (`SignInUnalterable`, stage `credentials`), naming the login and the right: a hand change no installation makes,
  which a superuser undoes.
- The carrier is the transaction's: dropped at COMMIT, and rolled back with a failed transaction, its CREATE included.
  A refused sign-in (`SignInFailed`, stage `signIn`) leaves every login signing in as it did; run migrate again once
  the server's refusal is fixed.

An IAM login is also granted `rds_iam`, and a password or peer login on a cluster that has `rds_iam` leaves it, since
RDS signs every member of `rds_iam` in by IAM token alone. The migration identity needs ADMIN on every login, which it
holds on each role its migrations create, and on `rds_iam` for an IAM login (RDS's master user holds it).

## Login connection limits

Every login states the most sessions PostgreSQL admits of it at once, `login(base, name, roles, { connections,
workload })`: a positive integer, its `CONNECTION LIMIT`. Nothing is unbounded by declaration, so the sessions a
deployment can open are a sum its tests can state before it deploys.

- **Migrated.** The migration that creates a login runs `CREATE ROLE … LOGIN NOINHERIT CONNECTION LIMIT <n>`; one
  whose declaration changes the limit runs `ALTER ROLE … CONNECTION LIMIT <n>` in Publish, beside the roles, and the
  snapshot records each login's limit. A live source's decoder login is the one login of no declared limit: it is
  created `CONNECTION LIMIT -1`, PostgreSQL's unbounded, and holds one listening session in each process serving a
  live read; its replication stream is a walsender, which no role's limit counts.
- **Drift-checked.** `grizzle drift`, and the drift check every migrate ends with, read each login's
  `pg_roles.rolconnlimit`: a limit changed by hand is drift, `role <login> connection limit`, the snapshot's count
  against the installed one, which the next migration of a changed declaration, or `ALTER ROLE … CONNECTION LIMIT`
  back to the snapshot's, puts right.
- **Waited for past it.** The server refuses a session past a login's limit at its startup with 53300, `too many
  connections for role`, with nothing of a call's sent. PostgreSQL counts a login's sessions as a new one starts, its
  own among them, so two starting together may each be refused one short of the limit, and a session ended a moment
  ago is counted until its backend exits; a superuser's sessions are never counted. So no call fails for it: the pool
  asks again after a wait drawn at random up to the refused attempt's own latency times 2^(k−1) at the k-th refusal in
  a row, each wait's most one latency past the sum of every earlier one's, so a call learns of a freed session within
  about the time it had already waited, and two refused together draw apart. The call waits until a session of the
  login frees, or until its deadline, the one its caller states ([Deadlines](errors-and-concurrency.md#deadlines)),
  which ends it `unavailable`, `timedOut`, at stage `cooling`. The server's own limit reached is `unavailable`,
  `tooManyConnections` ([Errors](errors-and-concurrency.md)).
- **Budgeted.** `g.loginConnections(logins)` is the sum of the logins' limits, a pure function of the logins your
  installations list, so a test of yours holds the server's budget:

```ts
import * as g from "@bjornpagen/grizzle"
import { logins } from "./installations.ts"

/** The server's max_connections less superuser_reserved_connections (3) and reserved_connections (0). */
const admitted = 100 - 3
/** The decoder login's listening sessions (one a process), the migration's session and the other services'. */
const others = 4 + 1 + 10

assert(g.loginConnections(logins) + others <= admitted)
```

A login's served file carries its `connections`, and each layer derives its pool from it, so no client states a pool
size that could disagree with the server: a `{ kind: "kept", instances }` pool, one of `instances` processes holding the
login's sessions at once, opens at most ⌊connections ÷ instances⌋, and a layer whose `instances` exceeds `connections`
is refused at its build (`OpenError`, stage `config`); a `{ kind: "watched", instances }` pool, a kept pool whose
process also waits for its ledger's head ([Deploying](#deploying)), holds as many, its head watch's one and its pool's
⌊connections ÷ instances⌋ − 1, refused where `instances` exceeds half the `connections`; a `{ kind: "closing", attach }`
pool opens at most one ([Sessions on the server](#deploying)). `poolMax(login, pool)` answers a layer's pool's bound,
for a caller that sizes its own concurrency by it. Size `connections` from the deployment: a kept deployment's
processes times the sessions each needs at once, a closing one's instances live or frozen within the reap window.

## Login SLAs

Every login states the most any one call of it may take, `login(base, name, roles, { connections, sla, workload })`:
`sla` is `{ millis }`, a positive integer of milliseconds up to 2,147,483,646. Nothing is unbounded by declaration, and
the bound is per login: a student-facing login states its call budget, a bulk loader's login one that covers its
longest call, measured.

- **Installed.** The migration that creates a login stores, beside its other defaults, `ALTER ROLE … SET
  idle_in_transaction_session_timeout = <millis>` and `ALTER ROLE … SET transaction_timeout = <millis + 1>`; one
  whose declaration changes the SLA stores the new values, and the snapshot records them. A backend learns that its
  client is gone only at its next read or write, so without them a client that dies mid-transaction leaves its
  backend holding its locks and its session. PostgreSQL arms `transaction_timeout` as each transaction of the login
  starts, an implicit one included, and ends the session of one that outlives it, running or waiting on its client
  (FATAL 25P04), rolling it back and releasing its locks. An error inside a transaction block releases the block's
  locks and disarms `transaction_timeout`, and the backend waits in the aborted block for its client's `ROLLBACK`;
  `idle_in_transaction_session_timeout` ends that wait, as every wait on the client inside a transaction, at the SLA
  (FATAL 25P03). PostgreSQL arms it only below a positive `transaction_timeout`, hence the one millisecond, the
  settings' quantum. Each interval starts inside a call, after the call's start, so neither ends a call its client
  still waits on. Stored on the role, both outrank the database's, the cluster's and the server's values.
- **Drift-checked.** `grizzle drift`, and the drift check every migrate ends with, read each login's stored settings:
  either timeout changed or reset by hand, or set on the login in the database alone, is drift.
- **Served.** A login's served file carries its `sla`, beside its `connections`.

Derive each login's `sla` from its own budget, never a shared number: a student-facing login's from its product's
latency objective for its slowest call, a loader's from its longest call measured on production-sized data.

## Plan advice

grizzle carries each statement's proven plan to PostgreSQL as plan advice, which PostgreSQL 19's contrib module `pg_plan_advice` enforces; without the library loaded, PostgreSQL ignores the advice silently and plans by its own costs. grizzle assumes the library. A superuser loads it once, for the database (`ALTER DATABASE <db> SET session_preload_libraries = 'pg_plan_advice'`, read by each new session) or for the server (`shared_preload_libraries = 'pg_plan_advice'`, a restart); never on a role, whose own settings are drift. It has no extension to create. `grizzle migrate` refuses a session that has not loaded it before anything runs (stage `advice`), and refuses a migration role that sets its own `session_preload_libraries` (`MigratorPreloads`), whose session would load the library where the logins' sessions may not: reset it on the role and load the library for the database or the server. Each pooled session checks once, at its seal on its first lease, and a call on a session that did not load it fails with `AdviceUnloaded` before any statement. Leave `pg_plan_advice.feedback_warnings` off, its default.

The configuration's required `planAdvice` states whether the database has the library:

- `"pinned"`: it does, and everything above holds. Every routine `grizzle generate` drafts states `SET pg_plan_advice.advice = '<advice>'`, every Db transaction's prologue and every migration file's transaction sets its own advice, the session seal refuses a session that did not load the library, `ensureDatabase` and `copyDatabase` make the database preload it, and the drift check plans its catalog reads under advice.
- `"absent"`: the host offers no `pg_plan_advice` (stock PlanetScale today), so no statement grizzle drafts names it, and none it sends sets or requires it (`grizzle migrate`'s survey still reads which modules its session loaded, PostgreSQL's `pg_get_loaded_modules()`, and refuses nothing by it). No routine states its advice: without the library the setting is a placeholder, and `CREATE FUNCTION ... SET` of a placeholder by a role that is not a superuser is refused (42501, permission denied to set parameter). The session seal reads no loaded module, no Db transaction or migration file sets advice, and no call fails with `AdviceUnloaded`; `grizzle migrate` does not require the library (no stage `advice`, no `MigratorPreloads`), `ensureDatabase` and `copyDatabase` do not preload it, and the drift check reads the catalog unadvised.

`grizzle generate` compiles under the configuration's `planAdvice` and the committed snapshot records it (`snapshot.json`'s `planAdvice`, under its fingerprint), with every routine's recorded statement; `grizzle migrate`, `grizzle drift` and every Db act by the committed snapshot's, never the configuration's, so what they do is what was drafted. `grizzle check` holds the committed snapshot to the configuration, so a `planAdvice` changed without `grizzle generate` is refused there.

The switch is for a host that lacks the library, until it offers it. Advice is speed, never correctness: under `"absent"` every check, law, refusal, borrow and lock order stands as under `"pinned"`, each fixed by construction rather than by a plan, and every answer is the one the pinned plan gives, in the same order. What moves is the plan PostgreSQL chooses by its own costs, statement by statement: a keyed read may become a bitmap scan or a sequential scan, a join may change its method, a carried write may plan in parallel, and its cost may be orders of magnitude above the proved plan's (a keyed two-table join over a million rows, with statistics that say a table is empty, measured 2.6 s and 10 million buffers against 0.6 ms and 534 under its advice). One edge depends on the plan without changing any row: a read that evaluates a declared function or a domain's check on a row a later join discards may raise its error (22004, or the domain's) under one join method and not another, so under `"absent"` whether such a read fails can change with the statistics, where under `"pinned"` it is fixed.

One plan the statement's shape carries in place of the advice. A stored read bound at a row another read reached (a per-key test at the key a listing walks, Timeback's MetadataString at LiveEntry's identifier) beside equalities at the rows of a list the call passes (its clauses) is, under `"pinned"`, one descent of an index binding all of them, which its advice pins. Under `"absent"` a generic plan clamps every index's rows to one and picks the index binding fewest conditions, the key a filter, every row of the call's values read at each key; so the read states the walked key's equalities alone inside a derived table ordered by the key they lead under a LIMIT planning cannot read, its other conditions above it, and PostgreSQL can plan it only on an index the key leads, reading the key's rows (core/advice.ts `servedCarrierUnder`). Its text differs between the two values of `planAdvice`; its plan, its index requests and so its DDL do not.

Turning `"absent"` back to `"pinned"` is a change `grizzle generate` drafts like any other: a migration that replaces every routine with its advice again, the session seal with its library check among them, and the logins' served files written again; the database must load the library before `grizzle migrate` applies it. A migrations directory replays its folders in order, each as it was drafted, so a chain whose early folders were drafted under `"pinned"` does not install on a database without the library (42501 at the first routine): an installation moving to such a host is drafted afresh under `"absent"`.

## Migrations

`grizzle.config.ts`, whose default export is `defineConfig({ ... })`, and which every command names as its argument:

```ts
import net from "node:net"
import * as g from "@bjornpagen/grizzle"
import { Config, Effect } from "effect"
import pgDriver from "pg"
import { caPem } from "./src/certs.ts"

export default g.defineConfig({
	installations: () => import("./src/installations.ts"),
	migrations: "migrations",
	rolePrefixBytes: 0,
	planAdvice: "pinned",
	connection: Effect.sync(() => ({
		driver: pgDriver,
		transport: {
			kind: "directTls",
			host: "db.internal",
			port: 5432,
			open: () => new net.Socket(),
			ca: caPem,
			servername: "db.internal",
			routing: { kind: "direct" },
			credential: {
				kind: "password",
				password: () =>
					Config.Redacted("MIGRATION_PASSWORD").pipe(
						Effect.mapError((cause) => new g.CredentialRefused({ cause }))
					)
			}
		},
		database: "app",
		roleSpace: { kind: "stems" },
		role: "app_owner",
		/** How each login signs in, which `grizzle migrate` sets: here, by a password of its own. */
		signIn: (role) =>
			Config.Redacted(`PASSWORD_${role}`).pipe(
				Effect.mapBoth({
					onSuccess: (password): g.SignIn => ({ kind: "password", password }),
					onFailure: (cause) => new g.CredentialRefused({ cause })
				})
			)
	}))
})
```

Every setting is required, and nothing else is configurable:

- **`installations`**: the import of the module that exports `schemas` and `logins`, called only by `generate`,
  `check` and `draft-key`; `migrate`, `drift`, `roles`, `uninstall` and `names` read the committed migrations directory
  alone and load no schema. Keep the config file free of static imports of the schemas.
  - **`schemas`**: the installations, at least one, each listed by its top level, which installs every level below
    it. Each PostgreSQL schema is one installation's: two listed schemas any of whose levels install in one PostgreSQL
    schema (two over one root, one a level of the other, or two levels of one name over two roots) are refused, and
    so is a migrations directory that commits two such installations, so an installation's objects are its own and
    `grizzle uninstall --schema` drops exactly the one it names.
  - **`logins`**: every login, and through them every role and workload, each over a level of a listed schema. A login
    over a schema no listed one holds is refused; a login not listed is not installed, nor are its roles. Login and
    role names are unique across an installation.
- **`migrations`**: the directory, absolute or relative to the config file's directory.
- **`rolePrefixBytes`**: the bytes of the longest role prefix any installation of the config is under, a fact of the
  deployment: the bytes of the prefix production's roles run under (`0` where they are at their stems, `9` for a
  prefix like `r20261120`); a test harness that installs each case under a prefix of its own states the longest such
  prefix's length. Every command
  refuses a login or role whose PostgreSQL role, `<prefix>__<stem>`, would pass PostgreSQL's
  63 bytes under a prefix that long, naming the role, its bytes and the limit, before anything is written, so
  `generate` never drafts a role `migrate` would cut short; and every command that connects refuses a connection whose
  role space's prefix is longer.
- **`planAdvice`**: whether the database has `pg_plan_advice`, `"pinned"` or `"absent"`, a fact of the deployment,
  stated and never defaulted ([Plan advice](#plan-advice)): the routines `generate` drafts, and the advice `migrate`,
  `drift` and every Db transaction set, follow it.
- **`connection`**: an Effect yielding where `migrate`, `drift`, `roles` and `uninstall` connect, as the
  role that owns the schemas, run under the command line's `FileSystem` and `Path`, so it reads a CA file as any Effect
  does; a failure or defect is refused as `ConnectionFailed`. Only they run it, so `generate`, `check` and `names` read
  no cluster setting and no CA file, and run in CI where no cluster is reachable. Its network transport's
  `credential`, `{ kind: "password", password }` or `{ kind: "bearer", token }`, holds a function of the role signed
  in as, `(role) => Effect<Redacted, CredentialFailure>`, called for each connection attempt; the server's Unix socket
  (`transport: { kind: "unixSocket", directory, port }`) holds none, and a WebSocket (`transport: { kind:
  "webSocket", url, open }`) none either. Its `signIn`, `(role) => Effect<SignIn,
  CredentialFailure>`, is how each login of the installation signs in, which `migrate` sets ([Login sign-in](#login-sign-in)).
  Its `roleSpace`, which `DbLayer.make` takes too, is the installation's own: `{ kind: "stems" }`, or `{ kind:
  "prefixed", prefix }`, see "Two installations on one cluster" below.

grizzle reads no file you don't name and no environment variable for where to connect: the config reads its own
credentials.

```text
grizzle generate <config> [--name <name>] [--schema <schema>] [--rename <old>=<new>]... [--drop <old>]...
        [--writes <Relation>(<field>, ...)]... [--phases]
    draft the next migration from the schemas' changes
grizzle generate <config> --custom --name <name> [--schema <schema>] [--phases]
    an empty migration for data steps
grizzle draft-key <config> [generate's options]
    the key of the draft generate makes with these options: the SHA-256 of every input it reads
grizzle check <config> [--phases]
    generated, resolved and untampered? (offline)
grizzle plan <config> [--schema <schema>]
    what migrate would apply, one line a schema ending COMPATIBLE or BREAKING (applies nothing; exit 3 on BREAKING)
grizzle migrate <config> --lock-wait <seconds> [--schema <schema>]
    apply pending migrations, waiting at most <seconds> for a folder's locks taken at once, then check the
    database against the snapshot as drift does
grizzle drift <config> [--schema <schema>]
    does the database match the snapshot? (applies nothing; migrate ends with this check)
grizzle vacuum-analyze <config> [--schema <schema>]
    VACUUM and ANALYZE every table of the installation, freezing its immutable relations' rows, once a load's rows
    have committed
grizzle reindex <config> [--schema <schema>]
    rebuild every index of the installation's tables, packing them, once a bulk load's last phase has committed and
    before vacuum-analyze, with no other session connected
grizzle names <config> [--schema <schema>]
    each hashed object's PostgreSQL name and what it is
grizzle roles <config> [--schema <schema>]
    the installation's PostgreSQL roles in the cluster
grizzle uninstall <config> [--schema <schema>]
    drop one installation's schemas, with every row they hold, and its roles
```

`migrate`, `drift`, `vacuum-analyze`, `reindex`, `names`, `roles` and `uninstall` take the installations the migrations directory commits, and
`--schema` alone, which chooses one of them by its declared name or its PostgreSQL schema, as `generate`'s chooses a
configured schema: it is accepted only when the directory commits several, and `uninstall`, which drops one
installation, needs it there, refusing to choose for you (`SchemaChoiceRefused`, a usage error).

A program deploys without spawning the command line: `@bjornpagen/grizzle/deploy` holds `migrate`, `drift`,
`vacuumAnalyze`, `reindex`, `roles` and `uninstall` as Effects over a `Deployment`, the configuration's `migrations` (absolute),
`rolePrefixBytes`, `planAdvice` and `connection`, and the one committed installation it acts on, named by its declared
name or its PostgreSQL schema
(`SchemaChoiceRefused` where the directory commits none of that name); the command line resolves `--schema` and calls
them once for each installation it takes. The commands run exactly these and render what they
return, so a program is refused as the command line is: a `CliError` before the apply runner, whose `reason` is a
tagged class (`CommittedFilesRefused` holds the findings of the committed files migrate refused to apply, each with its
fix, their paths relative to the migrations directory's parent; `SchemaChoiceRefused`, `ConnectionRefused` and the
rest), or a `MigrateError` in it, typed by the reasons its command can raise (`MigrateError<ApplyReason>` for
`migrate`, `DriftReason`, `RolesReason` and `UninstallReason` for the others), whose `stage` says where it stopped.

```ts
import * as gDeploy from "@bjornpagen/grizzle/deploy"
import config from "./grizzle.config.ts"

const deployment: gDeploy.Deployment = { ...config, migrations: `${import.meta.dirname}/migrations` }
/** Applies every committed installation's pending migrations: a SchemaApplyReport each. */
export const deploy = gDeploy.migrate(deployment, "blog")
```

The deployment's database itself, its connection's `database`, is the migration identity's to make and drop, from
another database of the cluster it connects to (`maintenance`, `postgres` on most), with CREATEDB, and where its
`planAdvice` is `"pinned"` SET on `session_preload_libraries` (`GRANT SET ON PARAMETER session_preload_libraries TO
<migration role>`, a superuser's):
`gDeploy.ensureDatabase(deployment, maintenance)` makes it from `template0` under the builtin provider's `C.UTF-8` in
UTF-8, the one locale every installation assumes, its sessions preloading `pg_plan_advice` by the database's own
`session_preload_libraries` where its `planAdvice` is `"pinned"` ([Plan advice](#plan-advice)), where none of that name stands (`made`), takes one standing under
that locale as it is (`stood`), and refuses one under another (`DatabaseUnfit`, stage `database`);
`gDeploy.copyDatabase(deployment, { maintenance, template })` makes it as a byte copy of `template`, which PostgreSQL
refuses while another session is connected to the template, so a test suite installs once and copies per file, its
sessions preloading `pg_plan_advice` as well where its `planAdvice` is `"pinned"`, a per-database setting no copy carries; and
`gDeploy.dropDatabase(deployment, maintenance)` closes it to new sessions (`ALLOW_CONNECTIONS false`), ends every
client's and WAL sender's session on it, so no replication slot made in it is active, and drops it without `FORCE`:
PostgreSQL drops its inactive slots with it and ends its autovacuum workers itself (a drop `WITH (FORCE)` refuses an
identity without `pg_signal_backend` one, 42501), then, in one transaction, every role of the installations its migrations directory commits that no
database or shared object depends on any longer. A copy's roles are its template's, so dropping either leaves them
while the other stands, and the last drop takes them; a refused role drop (stage `orphans`) leaves the database dropped
and the roles standing, and dropping again drops them. A database dropped beneath its installation some other way (an
operator's `DROP DATABASE`) leaves its roles standing with nothing depending on them: `grizzle migrate` into a database
that holds no ledger of the installation drops those roles before its first file, which creates them again (stage
`adopt` where the drop is refused; nothing ran). A live installation's roles are never among them: each holds a
privilege in its database, each login its `CONNECT`. No name is ever spliced: each is a quoted identifier.

`--name` is lowercase ASCII letters and digits in words joined by `_` or `-`, and the folder `<ordinal>_<name>` it names
fits one file name (NAME_MAX, 255 bytes), or `generate` refuses it; without it, a drafted folder is named after its
change, cut to fit. The ordinal is the folder's place in the committed chain, never a clock's reading: a schema's first
folder is `1_init`, each later one's ordinal the newest folder's plus one, written with no leading zero (a folder named
`01_x` is no folder), and folders run in their ordinals' order (`ls` lists `10_x` before `2_y`). So two drafts on one
chain (two lines of work merged) share an ordinal, which `generate`, `check` and `migrate` refuse as a forked chain. `--schema` is accepted only when the config lists several schemas, and required
there with `--custom`, `--rename`, `--drop` or `--writes`. `--phases`, which `check` takes too, reports each phase of
the run on stderr as it starts and ends, and changes nothing else the command writes or prints. Exit codes: 0 ok, 1
refused, 2 usage error, 130 interrupted.

The loop: change the schema in code, run `grizzle generate grizzle.config.ts`, read the SQL it drafts and resolve its
markers, run `grizzle check grizzle.config.ts`, commit, and run `grizzle migrate grizzle.config.ts --lock-wait <seconds>` from CI or the
deploy.

- **Drafted from a snapshot, never from a live database.** `generate` compares your schemas, their roles and logins,
  and every login's workloads with the committed snapshot, and writes the new snapshot and a folder
  `migrations/<root>/<ordinal>_<name>/` of numbered SQL files and a `meta.json`, `<root>` the PostgreSQL schema of
  the installation's root level. A snapshot is two files in `migrations/<root>/`, one value under the one fingerprint
  `snapshot.json` records: `snapshot.json` (the fingerprint, the levels, the constraints' laws and the rosters' codes)
  and `manifest.json`, the rest. Beside them, `served/<login>.json` holds each login's workloads compiled under the
  snapshot, and `served/<login>.ts` is the login's served module, the one file an app imports for `DbLayer.make`
  (`import Web from "./migrations/blog/served/web.ts"`): TypeScript Node runs by type stripping, typed as the
  configuration's login of its name, which imports the served file through its loader `served/<login>.json.mjs`,
  whose declaration `served/<login>.json.d.mts` TypeScript reads in its place, so no TypeScript program that holds it
  parses the file's JSON. `openapi/<login>.json` is each login's OpenAPI 3.2 document, its wire beside it
  (`x-grizzle-wire`), which a client and the CLI generator read. Commit all of them.
- **A draft is a function of its inputs, and `grizzle draft-key` prints their key.** `grizzle generate <config>
  [flags]` leaves the migrations directory byte for byte the same, folder names included, wherever and whenever it
  runs, given the same inputs, which grizzle names in one roster (`packages/grizzle/src/cli/draft-inputs.ts`), listed in
  CONTRIBUTING.md, "Drafts and their key". `grizzle draft-key <config> [generate's flags]` prints the SHA-256 of
  exactly these, in hex on one line, never by an absolute path: a cache of generate's output keys by it and keeps no
  list of its own. A project with no `pnpm-lock.yaml` at or above its configuration file has no key, since none of its
  inputs would name the packages it loads. A configuration module that reads a file, a variable or a clock as it loads
  makes an input no key sees: keep the configuration a function of its modules.
- **`manifest.json` is the record of what is installed**, which a draft reads of the installation it migrates from,
  where only the record can say what is installed, and the drift check judges a database by: each installed
  statement compact on a line of its own, but a PL/pgSQL function and a constant, each recorded by its header alone, a
  function with the SHA-256 of its source as PostgreSQL stores it (`pg_proc.prosrc`), a constant by its name, which
  digests its content. Their whole text is in the migration file that installed them, never twice in a file of its
  size. Each object lists what it is created after that its statements do not name, `unnamed`, one identity a line,
  so a dependency is stated once, under the object that has it, and one its statements name is read off them. Of the
  installation's COMMENTs it records each hashed name's display, `displays`, whose targets the statements create. It
  records no object's reasons, state or phase, which only the compile reads, and
  carries its own seal, the digest of both files, so a file edited, corrupted or merged, or one of another snapshot,
  is refused; `check` holds the record to the one the schemas compile to.
- **No generated file is larger than 50 MiB**, the size GitHub warns at (it refuses a file past 100 MiB). `manifest.json`
  and each file of a migration folder (`meta.json`, `NN-<phase>.sql`) that would be larger are written as parts,
  `manifest.1.json`, `manifest.2.json`, … or `04-validate.1.sql`, `04-validate.2.sql`, …, each at most 50 MiB and each
  ending, where it can, at a blank line between statements, else at the end of a line; every command reads the parts
  back as the one file before it reads anything of it, so a seal, a ledger digest or a statement is the whole file's.
  Commit them all, and never rename one: parts that lay out no file (one missing between two, one alone, or parts
  beside the whole file) are refused by name. `snapshot.json` and each `served/` and `openapi/` file, which an
  application imports whole by its path, are never split: `generate` refuses one larger than 50 MiB, `FileTooLarge`,
  before writing anything.
- **Every file grizzle reads back records its format**: `snapshot.json`, each `meta.json` and each served file as
  their `format` member, grizzle's format number and the digest of the file's shape, `<number>:<digest>`;
  `manifest.json`'s seal digests both snapshot files under it, and a `meta.json`'s seal its meta. The shape is the structure of the file's type, a snapshot's record and the
  facts derived beside it alike, so a grizzle that changes what a file can hold reads and writes a new format. A pair whose `snapshot.json` records another
  format, or none, is read no further: `check` reports it with the format it records and the one this grizzle reads
  and writes, and `generate`, `migrate`, `drift`, `names`, `roles` and `uninstall` refuse it at stage `format`,
  writing nothing; so is a `meta.json` of another format, or none, which `check` reports with the format it records, and every reader of
  `meta.json` refuses, `generate` at stage `format`. One command
  reads a format before this grizzle's, and only through its crossing: `grizzle generate` crosses a committed snapshot
  of a format `core/crossing.ts` lists (each change of what a committed snapshot holds adds the crossing from the
  format it leaves), its seal checked under that format, its record stepped to this one with its fingerprint kept, the
  one the ledger names, and drafts from it the migration to what the schema compiles to now, which carries the rows
  and which `grizzle migrate` applies and the ledger records; where the compile is the same it drafts no folder and
  writes the two snapshot files again. A record whose internals stand outside the internals schema, or under the
  lead `__` there, is crossed by a folder of its own, `<n>_crossing`, before the draft's: each such object moved
  (SET SCHEMA) and renamed (RENAME TO), its OID kept, and USAGE on the internals schema granted to each role that held
  USAGE where they stood, every statement transactional, so `grizzle migrate` applies the folder in one transaction,
  which also enters the folder after it unfinished: a Db of the old snapshot is refused Migrated from its commit, and
  one of the new snapshot Behind before it and Migrating after it, until the folder after it completes. An
  installation holding data is never purged. A format no crossing reads is a
  newer grizzle's, or one before the cutover: run the grizzle that wrote it; only an installation holding no data may
  instead be purged and regenerated, `grizzle uninstall` at the pin that wrote it, its migrations directory emptied,
  `grizzle generate` and `grizzle migrate`. A served file is written
  again by `grizzle generate`, and an application refuses one, or a `snapshot.json`, of another format where it loads
  it, `ArtifactFormat`.
- **Plain SQL you may edit**, as long as the database ends where the snapshot says, and the drift check after the apply
  judges every edit by the catalog it reaches. Any text tool may read and write a drafted file back: every constant
  whose value holds a control character or a line or paragraph separator is written as an escape string (`E'\r'`, a
  function body as one continued line by line), which PostgreSQL reads as the same value, so no line ending a tool
  rewrites sits inside a value. What the schema drops is
  dropped in the same migration, as declared. A declared rename happens in place, as does a type change of a field its
  caller writes by a cast; any other type change sets the field aside, filled by the value you write at a
  `-- grizzle: placeholder` marker in its table's fill, which may join other tables, once every new column holds its
  value. A placeholder also asks for the values of a new field its caller writes, on a table that may hold rows. Roles' views, policies and functions hold no data: one that
  changes, or reads anything the migration changes, is dropped and created again in one transaction. Privileges change
  one at a time, each privilege of one role on one object: the migration grants what the target holds and the
  previous installation did not, revokes what that held and the target does not, and touches no other grant, so a
  migration that changes one relation or one role leaves every other role's grants as they are. An object the
  migration drops takes its grants with it, and one it creates again, a view, is granted
  again what the target states on it, to every role the target grants it to.
- **No guessing.** grizzle never guesses a rename and drops nothing you didn't declare. Declare each with
  `--rename <old>=<new>` or `--drop <old>`, once per name, each side a relation (`Task`), a field (`Task.title`), a
  roster's handle (`Status#done`) or a login (`@web`); swaps and chains work. A renamed relation keeps its rows, a
  field its values, a handle its code, and a login its PostgreSQL role (`ALTER ROLE ... RENAME TO`), with its password
  and grants. A family's hidden columns (its copy of the count, a counted index, a fold's hidden accumulators, each
  `pred` term) are named by the laws they hold the values of, so renaming the owner, the member, the
  count, or a roster or handle a fold's selection reads renames them too, in place (`ALTER TABLE ... RENAME COLUMN`),
  and every key, index, CHECK and foreign key the renamed names reach is renamed to its new name by its definition,
  never built or validated again: a pure rename keeps every drawn value, with no backfill, no table rewrite and no
  index build. A name the schema dropped that no declaration names is refused, naming it: a stored relation, a field
  its caller writes, a handle, or a login, whose password and outside grants no migration can give back.
- **A schema renamed in code is a new PostgreSQL schema.** Its first migration, drafted while the migrations directory
  holds schemas the config doesn't list, carries its creating statement commented out under
  `-- grizzle: data loss`: uncomment it to start empty and leave the old rows behind, never migrated again, or keep
  the old name and delete the folder. `check` and `migrate` refuse the folder until you decide. Once it is decided,
  delete the old schema's directory: the migrations directory holds a directory for exactly the configured
  installations, which `check` holds it to, and `migrate` and `drift` refuse a directory another installation's chain
  records as abandoned. The old schema's objects stay in each database it was installed in until it is uninstalled:
  `grizzle uninstall <config> --schema <old>` there, which reads an abandoned installation, then delete its directory.
  Removing an installation is the same: `grizzle uninstall <config> --schema <it>` where it is installed (no
  `--schema` where the directory commits it alone), then delete its directory.
- **Codes are history.** The snapshot records each roster's codes: a new handle takes the next code, a renamed one
  keeps its own, and a removed one leaves a hole no handle takes again, whether the roster is ordered or not. The migration validates the roster's domain
  against its new names constant once every relation and field it drops is gone, refusing, by table and column, every
  row that holds a removed code. Change or delete those rows in a data step first: preferably a custom migration
  (`generate --custom`) drafted before the removal, so the removal applies after it in the same `migrate`. After a
  refused attempt the removal's folder is partially applied and resumes where it stopped, so no folder can go before
  it: write the data step into the file it stopped at, above the statement that refused, and run `migrate` again. A
  statement you write in a drafted file runs as a custom migration's does (Data steps), the closed relations' guards
  lifted around it, so it may rewrite or delete a closed relation's rows; outside a migration no one can, the owner
  included. A set over a grown roster converts in place to its wider
  domain, the new handles absent. An ordered roster declared out of its codes' order is refused before anything is
  drafted: append new handles, or declare the roster `closed.unordered` where its order means nothing. An unordered
  roster has no order to keep, so its handles may be declared in any order, and a declaration that only reorders them
  is no change at all; its new handles take the next codes in the UTF-16 order of their names. Declaring an existing
  roster `closed.unordered` moves no code and installs no constant: the migration it drafts holds no SQL, only the
  snapshot that records the roster's kind. Declaring one `closed.ordered` again holds its codes too, and is refused
  unless its handles are declared in their codes' order.
- **A roster continues one roster at most.** It continues the roster a `--rename` names, or else the roster of its own
  name or an alike spelling of it (`Status`, `status`), unless a rename of another roster takes that name, whatever
  either one's kind: a roster declared `closed.unordered` continues the ordered roster of its name with its codes, so
  it needs no `--rename` and no placeholder. Every other roster is new, its codes from 0. A closed id or a set keeps its stored codes only on the roster its own continues.
  Anywhere else its codes would name other handles, so its conversion is a `-- grizzle: placeholder`: moved to
  another roster, to or from an integer, renamed without `--rename` (that is a `--drop` and a new roster), or left on a
  name another roster takes (`--rename Draft=Status --drop Status`). The marker says why, and it offers no cast:
  compute each row's new value from what its old value means.
- **A closed relation's change is a new constant.** Constants are named by their contents, so a change installs new
  ones, replaces and validates every CHECK that reads them, gives every generated field that reads them its new
  expression (`SET EXPRESSION`), and drops the old ones `RESTRICT`, so PostgreSQL refuses a migration that missed a
  reader. `SET EXPRESSION` checks every constraint over its field against the new values in its own statement, so a
  CHECK, key or unique index over the field that the target defines otherwise, or that reads a field the backfill draws
  again, is dropped before it and added again after it. A rule over closed relations alone, new or with changed closed
  rows, runs as its violation query in the migration's first file, once the schema and the constants it reads stand,
  refusing the migration in that file's transaction, so nothing it changed stands. A key holding slots reads its owners'
  counts, never its slot roster's size: a changed count replaces its counts' and rows' constants and its owners' bases
  where they move, and a grown or renamed slot roster replaces none.
- **A family added to stored rows is backfilled** by SQL over those rows, in the migration that adds it: each member's
  index in its member key's order, each count, each fold's running values in index order, and a tree's intervals. So
  is every value whose filler changes: a fold that steps over another field, a copy that reads another field, a family
  whose group or order changes; and every value drawn from one of those, through any chain of copies and folds, such as
  a copy of a copy whose target moved. The snapshot records what fills each drawn or accumulated field, its family's,
  fold's or copy's law, so a changed filler draws the field again, and one only renamed keeps it. A copy is its pair's:
  the field it copies along its family's axis, whatever else the containment that carries it states. A copy added to
  or taken from that containment, or a field added to the relation, keeps every other copy, its column and its values;
  only the axis's foreign key and the UNIQUE it references, which read every copy the axis carries, are built again.

### A stored index is data

An ordered family's or a tree's index holds the order its caller wrote, so a migration
that re-points the family's group (its owner re-keyed, the group's fields dropped and added, a tree's parent field
replaced) keeps every stored index, as it keeps one only renamed: the field stays the index of the same owner's
count, of the same kind. Its count, copies and folds are drawn again over the kept order, each fold's running values
in that order, after your data step fills the new group. Validate then proves the kept order a sequence of each new
group: a data step that moves members between owners so that an owner's indices are no longer 0 … n − 1 is refused
by the family's own key, bound or foreign keys, naming its law, and nothing is renumbered silently. To regroup and
give up the stored order, declare it: `--drop Line.at` while the schema still declares `Line.at` drops the stored
index, and the migration draws the target's anew in member-key order. Only an index new to the migration, or one
whose family changes owner, count or kind, is drawn anew undeclared. A tree's interval is kept as its index is, so a
tree re-keyed by its root (a root field added, renamed or replaced) keeps every row's `at`, `start` and `end`, and its `parent`, drawn anew, is drawn from them: each
row's parent is the row of its own root value whose interval holds its own most tightly. Your data step fills the
new root fields before the backfill; Validate proves the kept intervals each new root's one tree, so a data step that
maps two stored trees onto one root value, or splits one across two, is refused by the tree's key or its laws. A
tree added to rows that held none, whose intervals no installed tree drew, is refused, naming it. The constraints are
added
after the backfill, `NOT VALID`, and validated, so a value drawn wrongly refuses the migration. A fold added to a
tree that holds rows, or changed on one, is drawn in the tree's stored sibling order, which is its caller's. A family
the stored rows alone don't determine is refused, naming it: copies that read each other, or a fold over a copy. A
chain is drawn by recursion: along a family's slots by the family's scan, and down a tree from its roots. The
backfill's window functions and its recursive steps are migration SQL you review; queries at run time use neither.

- **A data step that rewrites a referenced column is declared.** `--writes <Relation>(<field>, ...)`, once per
  relation, names the fields the data steps you write in the draft's Structure rewrite in place, each as the schema
  declares it: the draft drops each foreign key whose referenced columns they are before Structure's data steps, and
  adds it again after them, validated over every row once, in Structure's one transaction, whose drop holds both of its
  tables for itself until it commits, so no other writer meets either without it. PostgreSQL then runs its check of
  each referenced row an UPDATE changes, a query its RI code plans itself, for none of the step's rows: undeclared,
  each such check reads the rows that reference the updated one by whatever index the planner picks, which on a tree
  is the whole tree (pantry's ancestry placement, 13 s, 56 s and 217 s at 12.9k, 25.8k and 51.6k nodes). A step that
  rewrites a referenced column it does not declare meets the foreign key as it stands, which holds the law at that
  cost; a declared write proves nothing else of what the step writes, so the step you write is re-checked by the
  reviewer re-check, as any step a reviewer writes is. A relation or field the schema does not declare is refused, and a `--custom` folder takes none.
- **Data steps** go in a custom migration, `generate --custom`: a folder holding only `meta.json`, from the committed
  snapshot to itself, which is refused before the schema's first migration (`CustomBeforeInstall`), since a data step
  steps on an installed schema.
  Add `01-<words>.sql`, `02-<words>.sql` and so on, each one transaction unless its first line is
  `-- grizzle: no-transaction`, which runs each statement alone, each ending at a semicolon where psql would end it:
  outside quotes, dollar quotes, comments, parentheses and the `BEGIN ATOMIC … END` body of a function or procedure.
  None controls its own transaction. Every file runs at READ COMMITTED, and the database must still end at the
  snapshot. A transactional file's statements run as a data step: every guard of the installation's closed relations
  lifted just before them and created again after them, in the same transaction, so a statement may rewrite or delete
  a closed relation's rows, and once they ran their deferred laws are made immediate and every rule and stored relation
  over a closed relation is checked again, so a step that breaks one is refused in its own transaction, naming the law.
  A no-transaction file has no transaction to bracket: its statements run with every guard standing, and one that
  writes a closed relation's table is refused as `GuardedTableUnbracketed`, naming the table; write it in a
  transactional file. The same holds for a statement you write in a drafted file: each run of your statements is
  bracketed so, but one written at a draft's data-step slot, after its Structure's SET CONSTRAINTS ALL IMMEDIATE, which
  stands inside the draft's own bracket and its reviewer re-check. A drafted file's first line is its draft's: the
  no-transaction marker added to a file drafted as one transaction, or taken from the concurrent index build's file, is
  refused before its folder runs (`InputRefused`, `modeChanged`). grizzle binds none of your statements and proves no plan of them, so PostgreSQL plans each by its own
  costs: a custom file's transaction runs under no plan advice (`pg_plan_advice.advice` set empty first), where a
  drafted file's runs under the advice its `meta.json` records of its data steps, each bound to read whole and join by
  a hash, a read at a constant through an index that stands where the step runs. A drafted file keeps that advice while
  its recorded statements still stand in it, in their order and as recorded: a statement you write between them, a
  data step at a draft's slot, runs under none, the advice set off just before it and set again after it in the same
  flight, so grizzle's statements keep their proven plans and none of yours meets them. A drafted file whose recorded
  statements no longer all stand, one deleted, rewritten or moved, runs under no advice at all, as a custom file does.
- **`check` reads no database.** It reports, each with its fix, a schema change you haven't generated, a drop no
  declaration names, a workload program whose index needs differ from the snapshot's (naming it), a served file that
  is not what its login's workload compiles to (naming the login and the first program where they part), one missing
  or one of a login the configuration does not list, a served module edited, missing or of no listed login, a login's
  OpenAPI document missing, not the one its served file writes, or of no listed login, an unresolved marker or data
  loss, and an edited `snapshot.json`, `manifest.json` or `meta.json`.
- **`migrate`** connects as the role that owns the schema and the database, applies the pending files, records each in
  the schema's ledger, and refuses an applied file edited, removed or added since. Then it refuses drift, a database
  that is not exactly the snapshot's, so on a database changed by hand it applies its files, then refuses, one line a
  fact: a missing or unexpected one, or a changed one by where its two definitions first differ, at which character,
  and each around it, every control character escaped. A PL/pgSQL function is judged by its definition's header and
  by its source's SHA-256 apart: one whose source differs is reported with both digests and the committed statement
  that last defines it (`statement <n> of <folder>/<file>`), the text to compare the installed source with.
  It runs that check in the session that applied, also when nothing was pending, so no `drift` need follow it.
  Its sessions run with row security off, as pg_dump's do: the role owns every table, so no policy applies to it,
  and on a table changed by hand to `FORCE ROW LEVEL SECURITY` a file whose statement reads or writes it stops
  (42501) rather than reading only the rows a policy leaves it.
  A folder an apply stopped in is partially applied: the files that committed are recorded, and the next `migrate`
  resumes it at its first file without a row, before any other folder, under the draft that started it, the files
  that committed unchanged (an edit of one is refused at stage `edited`). A stop within a no-transaction file leaves
  the statements before it committed, and the rerun runs the file again from its first statement, which only a
  draft's own statements are safe for: a folder stopped within a no-transaction file that holds a statement you
  wrote, a custom migration's or yours beside a draft's, is refused (`personStoppedWithin`, naming the file), so settle
  it by hand or restore the database to before the folder. Write a statement that must not run twice in a
  transactional file. Its files that did not run yet you may edit,
  as the reviewer of any draft does, or draft again: put back the snapshot the folder starts from, delete the folder
  and run `generate` with its `--name` and declarations, which writes it under its name again. The redraft resumes
  where the folder stopped when its source and its number of files are the started draft's (`moved`, `resized`),
  its completed files are its first files in their order (`reordered`), its `meta.json` records each completed file
  exactly as it ran (`redrafted`, naming the first that it does not), and the folder stopped between two files: one
  stopped within a no-transaction file, some of whose statements may have committed under the draft that ran them, is
  refused (`redraftUnverifiable`, naming that file), so finish it under the draft the ledger names or settle the
  catalog by hand. Each refusal is a `FolderRefused` at stage `order`, before any statement runs; the ledger takes the
  redraft's `meta.json` and target in the first transaction of it that commits.
  `drift` runs the same check alone, for a database not just migrated: from CI or a schedule. Both judge the database
  as it stands: a grant already held, or a revoke of a privilege never held, changes nothing. Both refuse a process
  environment that sets `PGREPLICATION`, at stage `environment`; an owner's session sets its own startup options, so
  the environment's `PGOPTIONS` reaches none.

### Names come from your code

A declared name is ASCII letters, digits and underscores, starting with a letter.
`TaskNote` becomes `task_note` for the schema, tables, derived tables, domains, rosters' domains, columns, row
checks, a table's whole view and a role's query entries' views; a domain's CHECK is `check`; a schema's schema of
whole views is hashed over its own, `__` and its own, `_` and a digest. A login's or role's PostgreSQL role joins its schema's conversion and its own, its
stem, under the installation's role prefix: take it from `roleNameOf(login or role, connection.roleSpace)`, a schema's from
`schemaNameOf(schema)`, a role's schema of views from `roleSchemaNameOf(role)` (none for a role that holds every entry
whole), and a schema's schema of whole views from `wholeSchemaNameOf`,
never spell one. A relation or roster whose name a library derives is the exception, records' own among them: its
table or domain and its whole view are hashed over its name (Records of a query, `derivedName`, `derivedRoster`), whatever its
length.
Refused: two names that convert to one, a conversion over 63 bytes (a login's or role's with its schema's,
and with the role prefix, which `migrate`, `DbLayer.make` and `roleNameOf` refuse before they connect), and a schema
name or a role prefix starting with `pg_`. A relation's, roster's, derived relation's or schema's name over 63 bytes
is refused by its builder, `IdentifierTooLong` naming it and its conversion's bytes, and a field's or a check's by
its schema's compilation. A program that writes declared names judges each by the same rule,
`parseDeclaredName(name)`: the name, or its `NameFault`, its characters or its conversion and that conversion's
bytes, which `nameFaultText` states. Everything else (keys, foreign keys, indexes, functions, triggers) is
named `__<readable part>_<digest>`, with a COMMENT saying what it is, and listed by `grizzle names`. grizzle's SQL
qualifies every name: a table as `"shop"."task"`, a type as `"pg_catalog"."text"` or its keyword (`integer`), a
function as `"pg_catalog"."count"`. So a relation may be called `Text` or `Uuid`, and no search_path, the
database's, a role's or a session's, changes what a migration or a query means.

- **Two installations on one cluster.** PostgreSQL roles are the cluster's, every database's, while an installation is
  one database's: two installations of one schema on one cluster need roles of their own. Give each connection its
  role space, `{ kind: "prefixed", prefix }`, its prefix used verbatim (words of lowercase letters and digits joined by single `_`s, led by a letter,
  `[a-z][a-z0-9]*(_[a-z0-9]+)*`, so no `__` and no last `_`, since a role's first `__` must be its prefix's end, not
  starting with `pg_`, and at most 43 bytes, so the installation's decoder login, `__live_<digest>`, its function owner,
  `__owner_<digest>`, and a login's role set aside while logins are renamed, `__aside_<digest>`, fit under it in
  PostgreSQL's 63; anything else is refused at
  stage `config`), beside its `database`, in `grizzle.config.ts` and in
  `DbLayer.make` alike, and state the longest in the config's `rolePrefixBytes`. Every login's and role's PostgreSQL
  role is then `<prefix>__<stem>`: `a__keys__dashboard`
  in one installation, `b__keys__dashboard` in the other, `keys__dashboard` in one of `{ kind: "stems" }`, the names never
  meeting. One committed `generate` output installs into all of them: the drafted SQL names each role by its variable,
  `:"keys__dashboard"`, as psql writes it, and `migrate` fills each with its installation's before it connects,
  refusing a variable it cannot fill; a statement never filled is a syntax error, never another role. Write a role in a
  data step the same way, and the current database as `:"DBNAME"`, which `migrate` fills with its connection's; no
  drafted statement names the database. The ledger
  records each file as written, so one folder's digest is the same in every installation. The snapshot and the served
  files hold the stems, and `check` reads no prefix.
- **`roles` and `uninstall`.** `grizzle roles` lists the installation's roles in the cluster, one per line: every role
  its migrations create under its role prefix (or at their stems without one) for a level of a committed installation,
  whatever snapshot the database is at, and no other: each login's and role's, `<prefix>__<level>__<name>`, and the
  decoder login and the function owner each level's schema names, `<prefix>____live_<digest>` and
  `<prefix>____owner_<digest>`. `grizzle uninstall` destroys the installation and every row it
  holds: under its apply lock, the lock `grizzle migrate` holds for its whole apply, so either
  command is refused at stage `busy` while the other runs, and in one transaction, it drops its schemas in the connection's database (each level's, each level's schema of
  whole views and each role's schema of views) with everything in them, ends every session holding a temporary object of
  one of its roles, as a migration that drops a role does ([Deploying](#deploying)), revokes what its roles still hold there and on the database (DROP OWNED, under
  the database privilege's lock), drops the roles, and last drops its live source's replication slots, the one drop
  no rollback undoes, which PostgreSQL refuses while a leader streams from one (SQLSTATE 55006). The extension's
  schema and every other role stay. PostgreSQL refuses to drop a role that anything of another database still depends
  on (SQLSTATE 2BP01, its DETAIL naming that database): the transaction rolls back whole, nothing is dropped, and the
  report carries PostgreSQL's message and detail. The sessions it ended stay ended: DROP OWNED and DROP ROLE need them
  ended first, and no rollback undoes the end of a session. After it, `grizzle roles` prints nothing, and `grizzle migrate` installs afresh.
- **Indexes follow the code.** Every index comes from a rule, from a workload program's queries through the roles they
  read, or from a role's write filter. Every workload program edit, addition, rename or removal is refused by `check`
  until you run `generate`, which commits the login's served file again, with the indexes the edit needs.

The [agent guide](packages/grizzle/skills/grizzle/SKILL.md) is the full workflow: markers, renames, legal edits,
refusals and deploys.

## Deploying

Size the server's lock table before a large schema's first `grizzle migrate`. A migration runs file by file, each file
one transaction, which keeps every object it locks until it commits, and PostgreSQL 19's lock table holds exactly
`max_locks_per_transaction × (max_connections + autovacuum_worker_slots + max_worker_processes + max_wal_senders + 2 +
max_prepared_transactions)` locked objects, the 2 its autovacuum launcher and slot sync worker, shared by every
transaction at once: 19 sizes it at startup with no margin past it, where 18 let a transaction run past (PostgreSQL
commit 79534f906, which doubled the default to keep the capacity). `grizzle generate` counts, from the drafted
statements, the most objects one transaction of each file locks, and records it in the file's entry of meta.json
(`locks`) and prints it: every relation the file creates, alters or drops, with its TOAST relations and row types; every
object a catalog row it writes depends on, which PostgreSQL 19 locks for the dependency it records (pg_depend.c
dependencyLockAndCheckObject): a column's domain, a CHECK's function, a key's constraint, a trigger's function, an
object's schema and owner; every object a GRANT, a REVOKE or a COMMENT names; every relation a query plans over, with
every index of it, and what each trigger of a table it writes runs; the transient table a rewrite copies a table into,
which outlives its drop as a lock. The count is an upper bound of what PostgreSQL holds, at most twice it on the
generated migrations of the suite. A fresh install of edullm's QTI database (Qti, the ledger and delivery) holds 2,419
objects in 01-setup.sql, 5,146 in 02-structure.sql, 376 in 03-indexes.sql, 4,199 in 04-validate.sql and 2,840 in
05-publish.sql, which a server at PostgreSQL 19's defaults, 128 × (100 + 16 + 8 + 10 + 2) = 17,408, holds three times
over; a server that keeps 18's default of 64 holds 8,704. Each COMMENT runs in the transaction that creates or renames
its object, which holds it locked already, so it locks nothing there but pg_description. `grizzle migrate` reads the six
settings in its survey, before anything runs, and refuses an apply whose largest transaction, with the session's apply
lock of each schema it holds through every transaction, the table cannot hold (LockTableShort): it names the file, its
count and the least max_locks_per_transaction (it takes a restart), or max_connections, that holds it, and nothing has
run. It counts its drift check too, which replays in one transaction beside the schema every object of the snapshot
its held proofs do not prove, under the server as the survey reads it, and every object one of them is created after:
every object at a schema's first migration, or after a migration whose drift check recorded nothing it proved, refused
or interrupted, and at any other every object a pending folder adds or changes and every object created after one,
with what each of them is created after. A
file that changes the server itself, an extension's version, moves every proof, which the count does not foresee.
Every other session's locks share the table and are not counted: a server where
several migrations or test installs run at once needs the count for each, and a test cluster whose workers each install
the schema sizes its members by the count times the workers a member serves. `@bjornpagen/grizzle/locks` holds both
halves: `migrationLocks` reads a migrations directory's largest count, as the commands read the directory (a hidden
entry or an empty directory is no installation, and adds no lock), and the law above, `lockTableCapacity` of the six
`LockTableSettings` and its `lockTableFormula`, and the least `maxLocksPerTransactionFor` or `maxConnectionsFor` that
holds a count, the functions LockTableShort states its fix by, so a cluster's specification never restates the
formula. A file edited past its record and a custom
migration's file state none, since no count read their statements; a statement the server still refuses for want of
shared memory stops with SQLSTATE 53200, rolled back whole: the refusal (LockTableExhausted) keeps PostgreSQL's message,
names `max_locks_per_transaction`, and states the six settings it read from the server.

Every `grizzle migrate` ends, after the drift check and whether or not it applied anything, with one statement per
installation that states each of its tables and indexes that pg_class counts empty (`reltuples` 0) of unknown size
(`pg_restore_relation_stats(..., 'reltuples', -1)`, its pages kept; stage `sizes`, `SizesUnstated`). PostgreSQL counts
a table empty while it holds rows when a VACUUM or an ANALYZE meets a load still open: an insert in progress is no live
row to either (pruneheap.c, analyze.c), and every later VACUUM that reads part of the table spreads that density of 0
over the pages it skips (vacuum.c `vac_estimate_reltuples`), so the count stays near 0 however the table grows, until an
ANALYZE. Counted empty, every index path of a keyed read costs a row, and a planner with no plan advice keeps the index
made last, a filter over every row that index's prefix holds: a keyed read of a million-row table filtered 930,000 rows
in 143 ms where the key's probe takes 0.05 ms. Of unknown size, the planner sizes the table by its pages as they stand
and its rows' width, as it does one never vacuumed, and the key wins; a size an ANALYZE or a VACUUM measured, anything
but 0, is kept. The statement takes each relation's SHARE UPDATE EXCLUSIVE lock, as ANALYZE does, which no write
conflicts with. Under `planAdvice` `"absent"`, a loader's call (a change member's `pack`, each call it gives run by
`run`) holds the counts of the tables its write writes: right after its prologue it calls the installation's
`borrow_counts` (SECURITY DEFINER, the migration identity's), which reads, for each of those tables, whether pg_class
holds no committed row and then whether pg_class counts it 0. A table that holds committed rows and is counted other
than 0 is passed over; a VACUUM or an ANALYZE may still count it 0 during the call where it extrapolates a density near
0 over the pages it skips or samples, or meets a plain write's open insert, and the next loader's call states it of
unknown size again. Otherwise the first call to take the table's count hold (an advisory lock of its transaction keyed by the
table) states the table and each partial index of it counted 0 of unknown size, which takes the table's SHARE UPDATE
EXCLUSIVE lock to the end of the call; a call that finds the hold taken waits for its holder's end and reads the table
again. So no VACUUM or ANALYZE counts a table while a loader's call holds the only rows in it (autovacuum skips the
locked table; an operator's waits), no statement of the call, nor any read after it commits, is planned at a count of 0,
and loaders starting into a fresh installation's empty tables wait for one call's end per table, once: the first to
commit rows into it. A plain write holds no count: a VACUUM that meets its open insert into an empty table counts it 0
until the next loader's call, `grizzle migrate` or `grizzle vacuum-analyze` restates it, or autovacuum's ANALYZE counts
it after 50 committed changes and its naptime, so its own statements plan over its own rows, and reads over them, at
that count meanwhile. Under `"pinned"` every statement is planned under its advice, so none of this is installed or run.
An ANALYZE of a table counts only committed rows, and over an empty one it counts 0 again. `grizzle vacuum-analyze` (and `vacuumAnalyze` of
`@bjornpagen/grizzle/deploy`, the same Effect) does it as the migration identity, which owns every table: it runs
`VACUUM (ANALYZE)` on each table of the installation, alone, as VACUUM must run, then the statement that states it and
its indexes of unknown size where the ANALYZE counted them 0 (a table of no committed row), so one SHARE UPDATE
EXCLUSIVE lock is held at a time and no table is left counted 0 where it stops (stage `vacuumAnalyze`,
`VacuumAnalyzeFailed`); and once after every table, `VACUUM (ONLY_DATABASE_STATS)`, since each table's VACUUM skips
restating the database's frozen horizon, which reads the whole of pg_class. An immutable relation's table is vacuumed
with FREEZE: PostgreSQL 19 sets a full page of inserted rows all-visible on its first read without freezing them, and a
plain VACUUM then skips the page, so without FREEZE every such page waits for an anti-wraparound vacuum to read and
dirty it again, at the write rate's cadence (every 200M transaction ids, under an hour at 50,000 writes a second); its
rows never change, so they are frozen once, as the load ends, and every anti-wraparound vacuum after reads the table's
visibility map alone. A mutable relation's rows, which a later write may replace, are not frozen. It refuses a table
the connecting role may not vacuum (42501), where VACUUM alone would warn and skip it. It takes no apply lock and writes
no row.

A bulk load's concurrent writers leave its B-trees about half full: writers over disjoint ascending key ranges insert
into the middle of each index, and PostgreSQL splits a page that is not the rightmost 50/50 (nbtsplitloc.c), so the
leaves stand near 52% full (qti-pie, 48.6M rows, 16 writers), about twice a packed index's bytes. `grizzle reindex` (and
`reindex` of `@bjornpagen/grizzle/deploy`, the same Effect) rebuilds every index of the installation's tables as the
migration identity, which owns them: `REINDEX TABLE` on each table, alone, so each commits by itself and a refusal keeps
the tables before it rebuilt (stage `reindex`, `ReindexFailed`). A rebuild sorts the rows and fills each leaf to the
B-tree's fillfactor, 90 (nbtsort.c), whatever order they were loaded in. Every index keeps its oid, its name and its
definition, a primary, unique or exclusion constraint's, each TOAST table's and each one plan advice names among them,
so the drift check passes after it. Run it once, after the load's last phase has committed and before `vacuum-analyze`
and traffic, with no other session connected: it is plain `REINDEX`, not `REINDEX CONCURRENTLY`, which holds SHARE on
each table while it rebuilds, refusing every write, and ACCESS EXCLUSIVE on each of its indexes until the table's
statement commits, so a read that plans over the table waits for it (index.c reindex_relation, reindex_index).
CONCURRENTLY would let reads and writes through, but it builds every index anew under a new oid in about twice the
time, cannot run inside a transaction block, and skips an exclusion constraint's index with a warning
(indexcmds.c ReindexRelationConcurrently), leaving that one as the load left it; with no session connected, nothing
needs what it buys. Each rebuilt index is WAL-logged whole as it is written (wal_level replica), each page an image
without its free space, so the WAL it writes is about the bytes of the indexes it writes, which each replica replays:
measured on PostgreSQL 19.0 over 5M rows of 100,000 text-keyed packages loaded by 16 interleaved writers (a primary key
and a unique key, 542 MB at 53% and 51% leaf density), the rebuild wrote 315 MB of indexes at 90% in 4.6 s and 285 MB
of WAL, 0.90 bytes of WAL per byte of index written. It refuses a table the
connecting role may not maintain (42501). It takes no apply lock and writes no row.

Build each `DbLayer` once per process, in module scope. Building it reads the login's served file once and rebuilds what
runs each of its programs: the parameters' codecs, the rows' readers, the refusal classifier and the prologue, under
the codes of the rosters the file holds. It compiles nothing and evaluates no schema, so it costs tens of milliseconds
however large the schema. grizzle trusts its own file: `grizzle check` refuses a served file that is not its login's
compile under the committed snapshot, a stale one or one edited by hand, and every transaction guards the database
with the file's fingerprint. `DbLayer.make` fails with an `OpenError` at stage `config` for a file of another login
than the name `served` was given.

Open a `Db` per request or handler. `Db.open` contacts nothing: it finds the role's login layer, turns the token into
claims and builds the handle on the host, so a request's first call is its first round trip. grizzle assumes the
database is the one the served file's snapshot was migrated to, and checks nothing of it at runtime beyond what every transaction
checks (below). `grizzle migrate`, which runs the drift check after every apply, and `grizzle drift` judge the rest:

- **The server:** PostgreSQL 19, the database UTF8 with the builtin `C.UTF-8` locale, and the server's
  `max_stack_depth` at least its default, 2MB, which the limits grizzle holds every pattern to rest on
  ([Limits](limits.md#limits)); `grizzle migrate` refuses a server below it. The server is built with PostgreSQL's default
  `block_size`, 8192 bytes, from which grizzle derives the bound of every key, row and index entry it admits;
  `grizzle migrate` refuses a server built with other pages at stage `blocks` (`BlockSizeMismatched`), in the same
  first read, before anything runs. The extensions the schema needs are the
  migration's to install.
- **Settings:** the login's and the role's settings exactly as the snapshot installs them; the database's own defaults
  are its owner's, none of them grizzle's. Every login's own defaults pin its sessions, each a setting a grizzle guarantee rests on:
  `search_path = pg_catalog, pg_temp`, `extra_float_digits = 1`, `DateStyle = 'ISO, YMD'`, `bytea_output = hex`, and
  `lc_monetary`, `lc_numeric` and `lc_time` at `C.UTF-8`; a login whose roles search vectors also
  `hnsw.iterative_scan = strict_order` and `hnsw.max_scan_tuples = 20000`. Every session of the login's pool sends them as startup options, so neither a
  role's, the database's or the server's default nor the environment's `PGOPTIONS` reaches it, and `DbLayer.make`
  refuses a process environment that sets `PGREPLICATION` (stage `config`). A login with one missing, changed, or set
  for it in this database alone is drift. Every other setting is the database owner's, on the database or the server,
  JIT among them: on a server built with LLVM, `jit_above_cost` can make a large statement compile its plan to machine
  code first.
- **Privileges:** the login's and the role's privileges exactly as the snapshot installs them, and the policies naming
  the role the snapshot's, by table and name. Each login holds `CONNECT` on the database by a grant of its own, and no role or login holds
  `TEMPORARY`: a write's carriers travel in its transaction's settings. `PUBLIC` holds neither: PostgreSQL gives it both
  on every database it makes, and every `grizzle migrate` revokes both from it and grants each login its `CONNECT`, in
  its sign-in's transaction ([Login sign-in](#login-sign-in)), so a login reaches only the databases it is a login of.
  The drift check judges each role's and login's own `CONNECT` and `TEMPORARY` grants exactly, and `PUBLIC`'s, none. A
  copy of an installed database (`copyDatabase`) is given its template's grants on the database, which PostgreSQL's
  `CREATE DATABASE` does not copy. No login holds `EXECUTE` on the installation's clock, `<schema>.now()`, which moves
  for a login that does ([Instants](reads-and-writes.md#instants)): a test's setup grants it to its moved Db's login, and
  a production database where a login holds it is drift. `now` is an SQL function PostgreSQL inlines into every
  stamp and guard, so an unmoved reading costs `transaction_timestamp()`'s; it calls `<schema>.now_moved()`, the
  definer that checks the login's `EXECUTE` on `now`, only where a transaction sets `grizzle.clock`. No role or
  login holds `EXECUTE` on `now_moved`. The login is LOGIN NOINHERIT and the
  role NOLOGIN, neither with
  SUPERUSER, CREATEDB, CREATEROLE, REPLICATION or BYPASSRLS. A role's members are its login and the migration role; any
  other membership of the login that confers something is drift. Row-level security is enabled, not forced, on every
  table the role writes through a query entry that leaves rows out.

A value that is not a role of a served login is refused at stage `schema`. Otherwise `Db.open`'s refusal is an
`OpenError` at the first stage that fails: `role` (no provided layer holds its login, or the layer's file holds no role
of its name), `schema` (the token is not a
string) and `token` (`verify` refused or threw, or the payload does not decode through the role's contexts). A claim of
a refined field is judged by the field's domain where a statement reads it: one PostgreSQL refuses fails that call
with the server's `ServerError`, as does a statement naming an extension's type the role holds no USAGE on, or that
the database does not install.

**Migrations are downtime.** Each migration file takes the ledger's exclusive lock, which waits for the transactions in
flight: it is asked NOWAIT, again each `deadlock_timeout` within `--lock-wait`, so no `Db` call queues behind it; where
every session holding the ledger is a login's, whose transactions PostgreSQL ends at its SLA, it is asked once in the
ledger's queue, waiting at most the longest of those SLAs, so served traffic that never leaves the ledger free cannot
starve the migration. From the first file until the last commits, and while a stopped run leaves a folder unfinished, every `Db` call
fails at once with a `stale` `CallError` (`StaleSnapshot`, reason `Migrating`) before any statement runs. After the migration, a `Db` opened at the old snapshot fails with `stale` (reason `Migrated`),
and keeps failing: deploy the code that carries the new served files and open new `Db`s with them. A `Db` whose
snapshot no migration has reached yet fails with `stale` (reason `Behind`) until one does, on the same pool: one
deployed before its migrate, whose snapshot no folder of the ledger records (the guard's 55Z03), and one whose served
files place the installation's internals where no migration has put them yet. Only a `Db` whose snapshot a folder of
the ledger records, with the head past it outside the run of compatible folders, fails with `stale` (reason
`Migrated`), as does one whose installation was migrated past the layout its files place.

**Waiting for the head.** A served call never waits: it is refused at once, typed. A caller that holds its requests
across a deploy, new code up before its migrate, waits once with `waitForHead(role)` (`@bjornpagen/grizzle/runtime`),
the role a `Db.open` takes, under the request's deadline (`Deadline.provide(sla)`), and answers `AtHead` (send the
refused call once more), `PastHead` (the image is stale: fence it) or `DeadlineExpired`. It polls nothing: the layer's
one head watch, a session of the login outside its pool, LISTENs on the installation's channel, the name of its
internals schema, which every transaction of `grizzle migrate` that may move the head NOTIFYs at its COMMIT, and checks
the head by the fence's own rule behind the ledger's lock taken in its queue, so a check under a running migration
meets the head once that migration's transaction ends. Every wait of a layer shares that watch, open only while a wait
stands, and only a layer of a `{ kind: "watched", instances }` pool, whose share of the login's `CONNECTION LIMIT` is its
pool's sessions and the watch's one, or of a `{ kind: "watchedClosing", attach }` pool, a closing pool whose instance
holds its one session and, while a request waits, the watch's, holds one; a kept or a closing pool's layer answers
`HeadUnwatched`.

**Compatible migrations are not.** `grizzle plan` states, before anything is applied, one line for every schema,
whatever is pending: `<schema>: nothing to apply, at <fingerprint>: COMPATIBLE`, the database at the committed snapshot
by the ledger's own check (a records-only crossing `grizzle generate` made, which keeps the fingerprint, among them);
or `<schema>: <n> folders <from>→<to>: COMPATIBLE`, or `... BREAKING at <folder>/<file> statement <k> (<class>: <why>)`
at the first breaking statement. It reads the ledger, takes no apply lock and writes nothing, and exits 3 where any
schema's line is BREAKING, 0 otherwise, so a deploy's preflight runs it first and refuses a BREAKING release outside a
breaking window: the database cannot tell whether a previous release's tasks still run, so that decision is the
deploy's. `grizzle migrate` prints the same lines before its first statement runs. It derives each folder's step from
its own SQL files, never from a declaration, and prints it beside the folder: `COMPATIBLE`, where every statement only adds what a statement of an
earlier snapshot can neither name nor observe; or `BREAKING at <file> statement <n> (<class>: <why>)`, at the first
statement that may (deploy/ledger/compat.ts). The compatible statements are a non-unique `CREATE INDEX [CONCURRENTLY]`,
the `DROP INDEX IF EXISTS` of an index the same folder builds, `COMMENT ON`, `CREATE STATISTICS`, `CREATE EXTENSION
pg_trgm VERSION '1.6'`, the version PostgreSQL 19.0 ships, whose scripts are proven to add nothing an earlier statement
resolves to (a statement that names no version installs whatever the server's control file names, and is breaking; the
proof rests on stock PostgreSQL 19.0, which grizzle assumes and does not check), a new table, type, domain or view (no `OR REPLACE`) that references only what the folder creates, and an `ALTER
TABLE`, a trigger, a `GRANT` or a `REVOKE` on what the folder creates; every other statement is breaking, a function's
`CREATE` (a new overload may win an earlier call), a unique index, any change, rename or drop of what stood before (an
index's among them, since plan advice names indexes), every other extension and every data step among them. A `Db` at
any target of the run of compatible folders that ends at the latest one stays admitted, while each runs and after it,
so the tasks of a blue/green deploy that still serve the previous served files keep running across an index build. A
breaking folder refuses every `Db` while it runs and admits only its own target after it. A release that installs a
new extension other than pg_trgm, or changes what earlier statements read, is a breaking one: ship it apart from the
releases that only add indexes. A change of the lock protocol, the order every call takes its locks in (each lock
kind's rank, its class and whether it escalates past a call's budget), is breaking even where the schema change behind
it installs nothing else: the installation holds the protocol's digest as the body of `grizzle_<root>.__lock_protocol()`,
which no statement calls, and a migration that moves the protocol replaces it, a `CREATE OR REPLACE`, so no client of
the old protocol runs beside one of the new. A migration that
drops a role, a login, the decoder login or the function owner ends, right before its DROP ROLE, every session that
holds a temporary object of it, and waits for each to exit: grizzle's own transactions make none, since a write's
carriers travel in its transaction's settings, and no role or login holds `TEMPORARY` on the database, but a session
that began before a migrate revoked `PUBLIC`'s may hold one, which stands until its session ends, and PostgreSQL
refuses to drop a role while one does (2BP01). Such a
session belongs to the installation that is ending; its pool opens a new connection at the next lease, and every other
session, of the same login among them, runs on. A migration whose
Structure holds a data step (a backfill, a fill, a reviewer's UPDATE) drops the immutability guard of every immutable
relation's table before its data steps and creates it again after them, in the same transaction, so a direct SQL reader
of any such table also waits for the migration to commit: DROP TRIGGER takes ACCESS EXCLUSIVE. Only dropped, never
disabled, does the guard leave the steps' UPDATEs as fast as the table without it: PostgreSQL counts a disabled
BEFORE ROW UPDATE trigger as one, which makes an UPDATE compute every stored generated column of every row it writes
and hold memory that grows with its rows. Without the guard a data step may delete or rewrite an immutable relation's
rows, which the rule judge is compiled never to see from any other writer: it reads no row a write removes of an
immutable relation, and no row a write adds to one where a contained relation pins its key
([Rules over queries](schema.md#rules-over-queries)). So the data step pays for it, once, in its own transaction: right after
its data steps and before the guards stand again, every stored derived relation whose definition reads an immutable
relation is made its definition's rows again by one MERGE of its table, each followed by a `SET CONSTRAINTS ALL
IMMEDIATE` at which the rule judge keeps every stored relation the MERGE's rows reach before the next statement reads
them, and every rule over a query that reads an immutable relation is checked over every row, wherever a step you write can move them. The steps grizzle drafts, a
fill, a placeholder's column and the backfill, write columns it knows, so after them only the rules whose checks read
one of those columns are checked, and only the stored relations that read one and stand from before the migration
refilled; a rule re-checked there is checked in Validate no more. A draft's Structure that holds any data step also
holds, after them, its reviewer re-check, DO blocks each under a `-- grizzle: reviewer re-check` line: one refilling each
such stored relation the migration keeps and its own steps do not refill, among the fills of the stored relations it
creates, each after every refill or fill of a table its definition reads, and one checking every such rule after them,
which `grizzle migrate` runs exactly where a statement of yours stands in the file beside the drafted ones, and skips
where the file is as drafted. Write your step after the file's
`SET CONSTRAINTS ALL IMMEDIATE`, beside every drafted statement. `grizzle migrate` sends a `SET CONSTRAINTS ALL
IMMEDIATE` of its own after each statement from that place on, yours and the drafted ones, so the rule judge runs over each
statement's rows before the next, and a statement reads every stored relation current as the ones before it left
their rows. A Structure file holding that place whose drafted
statements no longer all stand, one deleted, rewritten or moved, the reviewer re-check among them, is refused before
its folder runs. A custom migration's file re-checks everything after its statements. A data step that deletes or rewrites immutable rows against a rule is
refused before it commits, 23000 with the law as its constraint, and rolled back with its transaction; a stored
relation over immutable rows equals its definition after it. A custom migration's transactional file does the same
after its statements, through the function `recheck` each level holds where it has such a rule or stored relation.
A migration with no data step re-checks nothing. The re-check reads each table as a rule's first migration reads it,
a bounded number of times for each law over it.

**Each transaction checks the snapshot.** Every transaction a `Db` sends starts with two statements in the same round
trip: one takes the ledger's lock without waiting, so a running migration refuses it at once and the app never waits;
one checks the snapshot and takes on the role and the claims for that transaction only. A pooled connection never
carries one request's role or claims into the next. An apply with nothing to write still sends BEGIN, those two
statements and COMMIT, so a stale `Db` never answers `unchanged`.

**Sessions on the server.** A pool of `{ kind: "kept", instances }` keeps every session it opened until the session fails or the layer's scope closes,
at most ⌊connections ÷ instances⌋ of them (a watched pool one fewer, beside its head watch), so the `instances` processes of a deployment hold at most the login's
`connections` sessions open on the server, each process the most its calls ever needed at once up to its share. A platform that suspends an instance between requests, as Vercel's Fluid compute
does, suspends its sessions with it: an instance that resumes reuses them warm, and the server ends those of an
instance that stays suspended once its TCP keepalive finds no answer, after `tcp_keepalives_idle` plus
`tcp_keepalives_count` times `tcp_keepalives_interval` seconds of silence: 300 + 2 × 30 = 360 s under the defaults of
Amazon RDS for PostgreSQL, and 7,200 + 9 × 75 = 7,875 s under PostgreSQL's own, which take Linux's. Vercel publishes
no cap on its instances, so no instance count divides the login's `connections` there: a closing pool holds one
session per instance, the instance's concurrent calls taking it in turn, and the login's `connections` is the most
instances, live or suspended within that window, it serves at once; past them the login's own CONNECTION LIMIT, which
the server holds across every instance, holds the next instance's call until a session frees
([Login connection limits](#login-connection-limits)). Keep every login's `connections` (`g.loginConnections(logins)`),
beside the migration's sessions and every other service's, within the server's `max_connections` (on RDS,
`LEAST({DBInstanceClassMemory/9531392}, 5000)` by default). Past the login's limit, the call that asked for a session waits until one of the login's frees
([Login connection limits](#login-connection-limits)); past the server's, any next session is `unavailable` with the
cause `tooManyConnections`. A session silent past that window, or past the
server's `idle_session_timeout` where it is set and shorter, may have been ended by its server while its instance was
suspended, unheard, so the pool probes it before a call runs anything on it, one round trip that reads the window
again: a dead one is closed and another opened in its place, and the call answers as on a live session. Each session
reads its window from its server at its first call, beside its connection, and a call on a session silent for less
sends nothing more. Silence is counted from the call that last took the session, on the process's monotonic clock and
its wall clock, the larger reading kept: a freeze neither counts goes unseen (a Firecracker microVM's guest clocks
continue from the pause until the guest sets its wall clock), and then the first call on a dead session answers
`commitUnknown` for a write, its COMMIT gone out with no answer back, and `transport` for a read. A pool of `{ kind:
"closing", attach }`, for a platform that freezes its process between requests, closes its session instead once it has been idle
for that window, cleanly, where its server would have ended it unseen, and hands the driver's pool to `attach` once, as
it is made and before any call, for the platform's hook that keeps the process up past each request until its idle
sessions have closed (Vercel's `attachDatabasePool`). grizzle depends on no platform's package.

**RDS with IAM authentication.** The password is a function of the role grizzle signs in as, returning an Effect
that signs a token for that role at each connection attempt; `@aws-sdk/rds-signer` signs locally, without a network
call, so one installation connection serves every login and the decoder login alike. Give each login `signIn` `{ kind:
"iam" }`: `grizzle migrate` grants it `rds_iam` WITH INHERIT TRUE, SET FALSE and clears its password
([Login sign-in](#login-sign-in)). `grizzle drift` judges what a login can do, not
how its memberships are spelled: a membership beyond the login's roles is no drift when it carries SET FALSE and no
ADMIN and the login's privileges on the installation stay exactly its own (USAGE on the schema, SELECT on the ledger and its head).
`rds_iam` holds nothing in the installation, so it is no drift; a membership that would hand the login any privilege or
ownership there is.

```ts
import { Signer } from "@aws-sdk/rds-signer"
import * as gRuntime from "@bjornpagen/grizzle/runtime"
import { Redacted } from "effect"

export const RdsEtlLayer = gRuntime.DbLayer.make({
	...connection,
	transport: {
		...network,
		credential: {
			kind: "password",
			password: (role) =>
				Effect.tryPromise({
					try: () =>
						new Signer({
							hostname: "db.internal",
							port: 5432,
							region: "us-east-1",
							username: role
						}).getAuthToken(),
					catch: (cause) => new g.CredentialUnavailable({ cause })
				}).pipe(Effect.map(Redacted.make))
		}
	},
	login: EtlServed,
	pool: { kind: "kept", instances: 1 }
})
```

**On the database's own machine.** A program beside its PostgreSQL connects over the server's Unix-domain socket,
`transport: { kind: "unixSocket", directory: "/run/postgresql", port: 5432 }`, the socket file
`/run/postgresql/.s.PGSQL.5432` that `unix_socket_directories` and `port` name. It states no `ca`, `servername`, `open`
or `credential`, and each is a type error and a `config` refusal in a socket's transport: the connection sends no SSLRequest and
carries no TLS, which PostgreSQL offers over no Unix socket and which nothing crossing no network needs, and the kernel
tells the server which operating-system account is calling. Authenticate it by that account, mapped to the login's
PostgreSQL role, `roleNameOf(login, connection.roleSpace)`: `blog__web` for the README's `web` login of `Blog` under
`{ kind: "stems" }`:

```text
# pg_hba.conf
local  app  all  peer map=app
# pg_ident.conf: each account and the role it signs in as
app    web-app      blog__web
app    migrator     app_owner
```

A server whose `local` line names a password method instead is refused at the connection, `PasswordAsked`, which a
`Db` call reads as `credentialRefused` (`driverRefused`): no password is ever sent over the socket, and neither
`PGPASSWORD` nor a password file is read. A socket file that is not there is `unavailable` (`connectionRefused`,
ENOENT), as a refused TCP connection is. The kernel bounds the socket file's path, 107 bytes on Linux and 103 on
macOS: a longer one fails every connection with the socket's EINVAL. A CancelRequest goes over a second connection to
the same socket.

**From a runtime that opens no socket.** A Cloudflare Worker connects over a WebSocket, `transport: { kind:
"webSocket", url: "wss://db.example.com/", open: (url) => new WebSocket(url) }`, whose far end (an origin of your own)
splices each binary message's bytes to the server's Unix socket, both ways. Its transport holds no `credential`:
the far end is the authenticator. It admits the caller by its own means (a secret in the upgrade request, which `open`
sends), holds the startup to the role it admitted, and the server signs the session in by the far end's account:
`local app all peer map=edge` in `pg_hba.conf`, `pg_ident.conf` mapping the far end's account to the role. The
connection's TLS is the WebSocket's, its runtime's, which grizzle neither configures nor verifies, so it sends no
SSLRequest. A server that asks for a password is refused at the connection, `PasswordAsked`, which a `Db` call reads
as `credentialRefused` (`driverRefused`), and nothing is sent in answer. A WebSocket that fails or closes before the
session is ready is `WebSocketFailed`, read as `unavailable` (`connectionClosed`); a text message, which carries no
bytes of the server's stream, fails it alike. A CancelRequest goes over a WebSocket of its own to the same URL. The far
end, and whoever holds the runtime's account, carries the session's statements and rows and stands for the server: use
the transport where that is accepted.

## PostgreSQL known issues

**Imprecise GiST indexes over multibyte text.** Through PostgreSQL 19, btree_gist prices a UTF8 text key by the byte after the common prefix of its subtree's bounds, cut at a character boundary, so characters that share leading bytes, such as the CJK Unified Ideographs, price alike, and a GiST index led by such text is imprecise: a point lookup takes 14 buffers for one row of 20,000 two-ideograph keys, where ASCII keys take 3. grizzle builds such an index only for a no-overlap key or a range filter whose text field comes first. It stays valid; only its lookups cost more. PostgreSQL's master branch fixes this in commit b82d69abf6, for PostgreSQL 20, where the lookup takes 3 buffers; rebuild an older index there. No PostgreSQL 19 release carries it (a request to back-patch it is drafted, not filed, in [upstream/btree-gist-multibyte-penalty](upstream/btree-gist-multibyte-penalty)), and grizzle's tests run on the unpatched release, so the indexes the test suite builds pay this cost too.

**CHECKs and generated columns re-planned per statement.** PostgreSQL 19 parses and plans every CHECK and stored generation expression again in each statement that writes its table: it reads each literal back from the stored expression a byte at a time and evaluates each IMMUTABLE function the expression calls, copying the value in. Counted in user-mode instructions of the writing backend on 19.0, a literal costs a statement about 207 instructions a byte, and a call of a constant about 7,800 plus 0.83 a byte of its value; before grizzle answered it, each INSERT statement into qti's interaction_attribute table paid 90.6 million instructions for its CHECKs and generations, its attribute table 35.0 million. grizzle installs each CHECK and stored generation that calls a constant of the installation's data, a closed relation's, a roster's or a dictionary's ([Closed relations](schema.md#closed-relations)), that matches a pattern, or whose literals hold more than 21 bytes of text or bits together, as a row function: a PL/pgSQL function of the columns it reads, named by its printed definition's digest, which each backend plans once with the constants folded in, and the CHECK or the column calls it. A statement then pays the call once a row, about 4,400 instructions, where it paid the literals and the constants once a statement, so a statement of many rows into a table of many such expressions pays more than it did: qti's interaction_attribute, 72 calls a row, breaks even near 300 rows a statement. Planning CHECKs once per relcache entry, as PostgreSQL plans index expressions and domain checks, would remove both costs: a change of grizzle's own that no PostgreSQL release carries ([upstream/relcache-planned-check-and-generation](upstream/relcache-planned-check-and-generation)). A roster's domain is unaffected: a domain's check is planned once per backend. Only the cost differs, never the behaviour.

**PL/pgSQL functions with many IFs or CASE arms compile in quadratic time, unless each statement is one line.** PL/pgSQL learns an IF's, an ELSIF's and a CASE WHEN's line number after its body's statements have asked for theirs, and PostgreSQL 19 rescans the function's source from its start whenever a location lies on a line before the one it last resolved, so a function of N such statements written over lines compiles in O(N x length), at CREATE FUNCTION and again at its first call in each backend: one CASE of 40,000 arms takes about 17 s. grizzle prints every statement of a PL/pgSQL block on one line, its body with it, and spells a string constant that holds a line feed as an escape string, so no location goes back but the block's own BEGIN, and its law functions compile in time linear in their length: qti's largest, 4.3 MB of 1,764 IF and ELSIF branches, resolves its lines in one walk of its source, where printed over lines it rescanned 2.3 GB. Recording where each line starts once and finding a location's line by binary search would fix it for every function, with the same line numbers: a change of grizzle's own that no PostgreSQL release carries, prepared for pgsql-hackers in [upstream/plpgsql-lineno-rescan](upstream/plpgsql-lineno-rescan) and not yet sent.

**A BEFORE UPDATE row trigger costs every row of an UPDATE, even disabled.** Through PostgreSQL 19, an UPDATE of a table with a `BEFORE UPDATE` row trigger locks each row before it updates it, a lock record in the WAL and the lock left on the new row version, computes every stored generated column whatever the UPDATE assigns, and keeps about 41 bytes of executor memory a row until the statement ends; an `INSERT … ON CONFLICT DO UPDATE` keeps the same for each row it updates, with no trigger at all: 4 MB a 100,000 rows. A trigger disabled by `ALTER TABLE … DISABLE TRIGGER` costs all of it, since PostgreSQL still marks the table as having one: on 19.0 a disabled one made an UPDATE of 100,000 rows compute 100,000 generation expressions it needed none of, write 5.6 MB more WAL and take 730 ms where 450 ms sufficed. grizzle's immutability guard is such a trigger ([Tables and types](schema.md#tables-and-types)), so a migration's data steps drop it and create it again after them, never disable it ([Migrations](#migrations)), and meet none of this; a write's in-place rewrite of an immutable table and its inserts that meet stored rows `ON CONFLICT DO UPDATE` pay the memory. Two fixes are prepared and not sent: keeping the per-row memory in the per-tuple context, a reply to the 2023 pgsql-hackers thread that fixed its sibling ([upstream/update-lock-mode-key-columns](upstream/update-lock-mode-key-columns)), and letting a disabled trigger mark nothing, a new thread ([upstream/disabled-trigger-hint-flags](upstream/disabled-trigger-hint-flags)). Only the cost differs, never the behaviour.
