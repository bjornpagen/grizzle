# The cut: what grizzle v2 keeps of grizzle v1

The cut was made on a branch, next, forked from main at 79640e5b and merged back into `main` on 17 Dec 2026 (a57b2fa5b6,
2c072f716a), then deleted: `main` is the repository's one branch, and every change lands on it. grizzle v2 (the
architecture's sections 2 and 6) writes the compiler in Idris under `compiler/`; the TypeScript side is three things:
the API (`packages/schema`, schemas and queries as plain values that run to a `Desc`), the runtime (`packages/run`, a
thin Effect layer over node-postgres) and the HTTP edge (`packages/edge`). The v1 TypeScript compiler is deleted whole,
with its tests and benches. Main keeps every file at the fork; a lane that wants v1's code reads it there (`git show
79640e5b:<path>`), never restores it.

The rule for each directory: KEEP what v2's TypeScript side runs or tests with as it stands; DELETE what is the v1
compiler, what imports it, or what only tests or measures it. A file is the compiler's when its import closure reaches
`packages/engine`: the v1 adapter, CLI, HTTP and MCP servers import the engine's plan IR at 333 sites
(`#compiler/plan/*`), so none of them stands without the compiler.

## Packages

| Directory | Verdict | Reason |
|---|---|---|
| `packages/engine` | DELETE | The v1 compiler entire: the type-level DSL (`types/`), the schema and query builders (`schema/`, `query/`, `write/`, `public/`), the checker (`check/`), analyses (`analysis/`, `logical/`, `allen/`, `laws/`), the optimizer and lowering (`lower/`, `program/`, `physical/`), the SQL printer (`sql/`), deploy and diff planning (`deploy/`, `plan/`), and the IR, codecs and live plans they share (`ir/`, `scalar/`, `codec/`, `live/`, `runtime/`, `served/`, `core/`, `domain/`, `text/`). v2's engine is `compiler/`; its codecs are generated per program. |
| `packages/grizzle` | DELETE | The v1 adapter, CLI, HTTP, MCP and client, each built on the engine's plan IR, and with them v1's client-pipelined writes: a v2 write is one call of its installed function from the first release (Bjorn, 13 Dec), so no write machinery of v1's is kept. One file is carried, not deleted: `src/adapter/live/pgoutput.ts`, the pgoutput decoder the architecture keeps as today's (section 2.5, Live streams), moves to `packages/run/src/live/pgoutput.ts`. The v1 skill (`skills/grizzle`, linked from `.agents/skills/grizzle`) goes with it. |
| `packages/openapi` | DELETE | Generates OpenAPI from the engine's served plans; v2's engine emits `openapi/<login>.json` itself. |
| `packages/experiments/ssi-summary` | DELETE | A SERIALIZABLE experiment; v2 bans SERIALIZABLE (architecture section 1.5). |
| `packages/text` | KEEP, reduced | Dependency-free UTF-8 decode, length and writing; NFC's quick check, the code points a text has a normalization boundary before, which accepts a text of them alone and never refuses one (a decoder normalizes a text holding any other, after checking it is well formed, since `normalize` keeps a lone surrogate); and SHA-256 and HMAC-SHA-256 with the framing of byte fields for a digest. Deleted as the v1 compiler's: the regex engine (parsers, IR, automata, printer; TypeScript-side regex typing is arkregex's and a runtime check PostgreSQL's), `base/` (graph, tuple-map, equality closure, the defect log, the engine's Result), the boundary-after set (a compile-time proof about joined texts), `scripts/gen/ctype` and the case-fold, category and lowercase tables, URI and resource parsing, chunked texts and their JSON reader, base64 (es2026's `Uint8Array` methods), and XML whiteSpace and lowercase handling. |
| `packages/pg` | KEEP | The PostgreSQL 19 pin and build, and the postmasters the test clusters run: the runtime's and the oracle's database tests need them. |
| `packages/cli-generator` | DELETE | OpenAPI documents to standalone Effect CLIs. psql replaces the CLI (Bjorn, 13 Dec: "hard-delete the OpenAI one because PSQL fully replaces the CLI. We don't need a CLI anymore."). |

## The rest of the tree

| Directory | Verdict | Reason |
|---|---|---|
| `test/unit/text`, `test/unit/core/{utf8,utf8-writer}`, `test/unit/substrate/postmasters` | KEEP | They test `packages/text` and `packages/pg`, which stay. |
| `test/unit/dev/{references,optional-members}` | KEEP | Repository laws v2 keeps: every citation of a document names a heading; no optional member (the settled decision). |
| `test/support` (the files the kept tests import) | KEEP | `files.ts` and what the kept tests reach; every other helper is v1's. |
| the rest of `test/` (`test/pg`, `test/schedules`, `test/types`, `test/unit/*` beside the above) | DELETE | They compile v1 schemas or drive the v1 adapter. The oracle lane (`packages/oracle`) writes v2's differential tests against main's frozen pin. |
| `bench/` | DELETE | Benchmarks of v1's compile, query, write and bulk paths. v2's budgets live in the new packages' tests (architecture section 6.1). |
| `scripts/pg`, `scripts/gen/unicode` | KEEP | The PostgreSQL build and the NFC table `packages/text` is generated from. |
| `scripts/gate.sh`, `scripts/tree.sh`, `scripts/tiers.sh`, `scripts/release.sh`, `scripts/kills.sh` | KEEP | The lane gate and the release and kill checks, layout-free. |
| `scripts/land-push.sh` | KEEP, changed | It lands on `main`, and runs no consumer leg. |
| `scripts/dev/shared/native-syntax.ts`, `scripts/dev/toolchain-imports.ts` | KEEP | The optional-members law reads sources through the first; the toolchain's import check is the second. |
| `scripts/consumer-*`, `scripts/intake.sh`, `scripts/replay-set.sh`, `scripts/dev/{profile,plan-census.ts,connective-list*,star-imports*}`, `scripts/gen/allen` | DELETE | Consumer legs, codemods, profilers and generators of v1's compiler and its consumers' v1 schemas. |
| `docs/` (v1's pages: schema, open-work, reads-and-writes, errors-and-concurrency, operations, access, limits) | DELETE | They describe the deleted compiler. v2's docs are written by the lane that owns each part, against `docs/names.md`; `docs/next-cut.md` is this page. |
| `README.md` | KEEP, replaced | States v2's layout; v1's examples go with their tests. |
| `upstream/`, `patches/`, `handoff/`, `research/` | KEEP | Upstream drafts, the arkregex patch (arkregex is `packages/pg`'s and the tests' dependency), and records. |
| `vendor/toolchain` | KEEP | The toolchain submodule: typecheck, lint, format, test runner. |

## v2's layout

| Directory | Owner | What it is |
|---|---|---|
| `compiler/` | IDRIS-NEON-FILES | The Idris compiler in `compiler/grizzle.ipkg` (see `compiler/README.md`). Its executable reads a `Desc` and writes the generated modules and SQL. |
| `packages/schema` | NEXT-API | `@bjornpagen/grizzle-schema`: the TypeScript API, plain constructors whose values a schema module exports; running it writes the `Desc`. |
| `packages/run` | NEXT-RUN | `@bjornpagen/grizzle-run`: the runtime over `pg`, imported by generated modules and apps; a write is one call of its installed function. |
| `packages/edge` | NEXT-EDGE | `@bjornpagen/grizzle-edge`: the Effect HTTP server on Cloudflare Workers, Clerk claims. |
| `packages/oracle` | NEXT-ORACLE | `@bjornpagen/grizzle-oracle`: the differential harness, v1's frozen pin against v2. |

A package joins the workspace (`packages/*`) with its first source, never before: the workspace gate refuses a
`tsconfig.json` that roots no file, and a package without one. It brings its `package.json`, its `tsconfig.json`
extending the root's (as `packages/run`'s does; a package for Cloudflare Workers overrides its `lib` and `types`), its zone and rule in `.fallowrc.json` (every file must lie in a zone),
and its reference in the root `tsconfig.json` when it is composite.

`grizzle generate` is a Turbo task in a consumer's pipeline, the task `generate` (`turbo.json`, which states it once
for every package): inputs are the package's sources (its schema modules and what they import), its
`grizzle.config.ts`, its committed migrations (the snapshot among them) and the engine (here the compiler's sources; a
consumer's lockfile names the engine's version); outputs are the committed `src/**/*.schema.g.js`,
`src/**/*.schema.g.d.ts`, `migrations/**` (the snapshot among them), `openapi/**`, `mcp/**` and `admin/**`.
`grizzle check` proves them current in CI.

## What a lane reads from main

Main keeps v1 whole at 79640e5b. The pieces of it the architecture keeps "as today" are built on the v1 compiler's plan
IR, so they are ported, not carried; each lane reads them there (`git show 79640e5b:<path>`):

- The live replication client, its leader and fan-out: `packages/grizzle/src/adapter/live/{source,leader,listen}.ts`,
  `packages/grizzle/src/adapter/pool/live.ts`, `packages/engine/src/live/notify.ts`.
- Transports, TLS, routing and credentials: `packages/grizzle/src/adapter/wire/{websocket,fetch-websocket}.ts`,
  `packages/grizzle/src/adapter/connection/{config,environment,routing,tls-policy}.ts`,
  `packages/grizzle/src/adapter/errors/credential.ts`.
- Deadlines, sessions, pipelines and plans: `packages/grizzle/src/adapter/deadline.ts`,
  `packages/grizzle/src/adapter/wire/{batch,failure,pool,reap,session,settle,statement}.ts`,
  `packages/grizzle/src/adapter/explain/plan.ts`.
- COPY and the binary codecs: `packages/engine/src/codec/{binary,read,scalar,row,recordset}.ts`.
- HTTP, SSE and MCP: `packages/grizzle/src/http/{sse,events,request,node}.ts`, `packages/grizzle/src/client/sse.ts`,
  `packages/grizzle/src/mcp/{handler,index}.ts`.
- The test clusters and their faults: `test/support/{cluster,pg,substrate,memory-tls,wire,wire-tap}.ts`,
  `test/support/substrate/`, and the OpenAPI 3.2 validator, `test/support/openapi/`.

The oracle reads v1 from a checkout of main at its frozen pin, outside the workspace.
