# The cut: what branch `next` keeps of grizzle v1

Branch `next` forks from main at 79640e5b. grizzle v2 (the architecture's sections 2 and 6) writes the compiler in
Idris under `compiler/`; the TypeScript side is three things: the API (`packages/api`, schemas and queries as plain
values that run to a `Desc`), the runtime (`packages/run`, a thin Effect layer over node-postgres) and the HTTP edge
(`packages/edge`). The v1 TypeScript compiler is deleted whole, with its tests and benches. Main keeps every file at
the fork; a lane that wants v1's code reads it there (`git show 79640e5b:<path>`), never restores it.

The rule for each directory: KEEP what v2's TypeScript side runs or tests with as it stands; DELETE what is the v1
compiler, what imports it, or what only tests or measures it. A file is the compiler's when its import closure reaches
`packages/engine`: the v1 adapter, CLI, HTTP and MCP servers import the engine's plan IR at 333 sites
(`#compiler/plan/*`), so none of them stands without the compiler.

## Packages

| Directory | Verdict | Reason |
|---|---|---|
| `packages/engine` | DELETE | The v1 compiler entire: the type-level DSL (`types/`), the schema and query builders (`schema/`, `query/`, `write/`, `public/`), the checker (`check/`), analyses (`analysis/`, `logical/`, `allen/`, `laws/`), the optimizer and lowering (`lower/`, `program/`, `physical/`), the SQL printer (`sql/`), deploy and diff planning (`deploy/`, `plan/`), and the IR, codecs and live plans they share (`ir/`, `scalar/`, `codec/`, `live/`, `runtime/`, `served/`, `core/`, `domain/`, `text/`). v2's engine is `compiler/`; its codecs are generated per program. |
| `packages/grizzle` | DELETE | The v1 adapter, CLI, HTTP, MCP and client, each built on the engine's plan IR. One file is carried, not deleted: `src/adapter/live/pgoutput.ts`, the pgoutput decoder the architecture keeps as today's (section 2.5, Live streams), moves to `packages/run/src/live/pgoutput.ts`. The v1 skill (`skills/grizzle`, linked from `.agents/skills/grizzle`) goes with it. |
| `packages/openapi` | DELETE | Generates OpenAPI from the engine's served plans; v2's engine emits `openapi/<login>.json` itself. |
| `packages/experiments/ssi-summary` | DELETE | A SERIALIZABLE experiment; v2 bans SERIALIZABLE (architecture section 1.5). |
| `packages/text` | KEEP | Dependency-free NFC, UTF-8, SHA-256, URI and the regex engine: the runtime's boundary decoders (NFC with an ASCII fast path, byte bounds, shapes) and the API's patterns. The runtime lane reduces it to what it uses (es2026 deletes `base64.ts`). |
| `packages/pg` | KEEP | The PostgreSQL 19 pin and build, and the postmasters the test clusters run: the runtime's and the oracle's database tests need them. |
| `packages/cli-generator` | KEEP | OpenAPI documents to standalone Effect CLIs; it imports nothing of the compiler. Its grizzle tier (`test/grizzle`, which drove v1's CLI) is deleted, with its dev dependency on `@bjornpagen/grizzle`. |

## The rest of the tree

| Directory | Verdict | Reason |
|---|---|---|
| `test/unit/text`, `test/unit/core/{utf8,utf8-writer,tuple-map,defects}`, `test/unit/substrate/postmasters` | KEEP | They test `packages/text` and `packages/pg`, which stay. |
| `test/unit/dev/{references,optional-members}` | KEEP | Repository laws v2 keeps: every citation of a document names a heading; no optional member (the settled decision). |
| `test/support` (the files the kept tests import) | KEEP | `files.ts` and what the kept tests reach; every other helper is v1's. |
| the rest of `test/` (`test/pg`, `test/schedules`, `test/types`, `test/unit/*` beside the above) | DELETE | They compile v1 schemas or drive the v1 adapter. The oracle lane (`packages/oracle`) writes v2's differential tests against main's frozen pin. |
| `bench/` | DELETE | Benchmarks of v1's compile, query, write and bulk paths. v2's budgets live in the new packages' tests (architecture section 6.1). |
| `scripts/pg`, `scripts/gen/unicode`, `scripts/gen/ctype` | KEEP | The PostgreSQL build and the Unicode and ctype tables `packages/text` is generated from. |
| `scripts/gate.sh`, `scripts/tree.sh`, `scripts/tiers.sh`, `scripts/release.sh`, `scripts/kills.sh` | KEEP | The lane gate and the release and kill checks, layout-free. |
| `scripts/land-push.sh` | KEEP, changed | On `next` it lands on `next`, and runs no consumer leg: no consumer pins `next` before the cutover. |
| `scripts/dev/shared/native-syntax.ts`, `scripts/dev/toolchain-imports.ts` | KEEP | The optional-members law reads sources through the first; the toolchain's import check is the second. |
| `scripts/consumer-*`, `scripts/intake.sh`, `scripts/replay-set.sh`, `scripts/dev/{profile,plan-census.ts,connective-list*,star-imports*}`, `scripts/gen/allen` | DELETE | Consumer legs, codemods, profilers and generators of v1's compiler and its consumers' v1 schemas. |
| `docs/` | KEEP | The rules prose v2 still holds (keys and limits, the schema's semantics, errors and concurrency); each page is rewritten as v2's surface lands. `docs/next-cut.md` is this page. |
| `README.md` | KEEP, replaced | States v2's layout; v1's examples go with their tests. |
| `upstream/`, `patches/`, `handoff/`, `research/` | KEEP | Upstream drafts, the arkregex patch (`packages/text`'s and the generator's dependency), and records. |
| `vendor/toolchain` | KEEP | The toolchain submodule: typecheck, lint, format, test runner. |

## v2's layout

| Directory | Owner | What it is |
|---|---|---|
| `compiler/` | IDRIS-NEON-FILES | The Idris compiler (`grizzle.ipkg`); `grizzle-compile` reads a `Desc` and writes the generated modules and SQL. |
| `packages/api` | NEXT-API | `@bjornpagen/grizzle`: the TypeScript API, plain constructors whose values a schema module exports; running it writes the `Desc`. |
| `packages/run` | NEXT-RUN | `@bjornpagen/grizzle-run`: the runtime over `pg`, imported by generated modules and apps. |
| `packages/edge` | NEXT-EDGE | `@bjornpagen/grizzle-edge`: the Effect HTTP server on Cloudflare Workers, Clerk claims. |
| `packages/oracle` | NEXT-ORACLE | `@bjornpagen/grizzle-oracle`: the differential harness, v1's frozen pin against v2. |

`grizzle generate` is the Turbo task `generate`: inputs are the schema modules (`src/**/*.schema.ts` and what they
import), `grizzle.config.ts` and the engine's version; outputs are the committed `src/**/*.schema.g.js`,
`src/**/*.schema.g.d.ts` and `migrations/**`.
