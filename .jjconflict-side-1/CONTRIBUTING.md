# Contributing

The code and the tests are the specification. A behaviour is defined by what the compiler's and the packages' sources do
and what `test/` checks against PostgreSQL. A change that alters a documented behaviour changes the test that pins it in the same
commit. Branch `next` is grizzle v2 (docs/next-cut.md): the compiler is Idris, under `compiler/`; the API, the runtime,
the edge and the oracle are TypeScript, under `packages/`.

## Layout

The repository is a pnpm workspace of grizzle's packages, every directory under `packages/`, with the Idris compiler,
the dev tools and the testing library beside them and the tests and scripts at its root:

- **`compiler/`** is the compiler, in Idris 2: one directory per Idris package (`compiler/README.md`). It reads a
  schema description (`SemanticDesc`) and writes an installation's migrations, snapshot, generated modules and
  documents.
- **`packages/text`** (`@bjornpagen/grizzle-text`) is grizzle's text primitives and its one regex engine,
  dependency-free and browser-safe: code point order, UTF-8, NFC, SHA-256, XML's whiteSpace collapse and replace, the
  regex IR, its parsers, automata and printer, and the base they stand on. It loads no Effect at run time and no Node
  module, and reads no clock, randomness, environment or I/O.
- **`packages/pg`** (`@bjornpagen/grizzle-pg`) is the PostgreSQL 19 pin and its build, and the postmasters the test
  clusters run.
- **`packages/run`** (`@bjornpagen/grizzle-run`) is the runtime: a thin Effect layer over node-postgres that runs the
  programs a generated `<m>.schema.g.js` exports. A write is one call of its installed function.
- **The API, the edge and the oracle** (`packages/schema`, `packages/edge`, `packages/oracle`) join the workspace with
  their first sources: each package's `package.json`, its `tsconfig.json` extending the root `tsconfig.json` (as
  `packages/run`'s does), or `tsconfig.base.json` for an Effect-free package (listed in `toolchain.config.ts`'s
  `effectFree`), its zone in `.fallowrc.json` and its line in the root `tsconfig.json`'s references when it is composite.
- **`grizzle generate`** is the Turbo task `generate` (`turbo.json`): a package with schema modules declares a
  `generate` script, and the task's key holds its sources, its `grizzle.config.ts`, its committed migrations and the
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  compiler, so an unchanged schema reruns nothing; its outputs, the generated pairs, migrations and documents, are
  committed.
=======
  compiler, so an unchanged schema reruns nothing. Commit the generated pairs, administration statements and documents.
  `grizzle migrate new` owns the numbered migration folders, including each folder's snapshot and any interface.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  compiler, so an unchanged schema reruns nothing. Commit the generated pairs, administration statements and documents.
  `grizzle migrate new` owns the numbered migration folders, including each folder's snapshot and any interface.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  compiler, so an unchanged schema reruns nothing. Commit the generated pairs, administration statements and documents.
  `grizzle migrate new` owns the numbered migration folders, including each folder's snapshot and any interface.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  compiler, so an unchanged schema reruns nothing. Commit the generated pairs, administration statements and documents.
  `grizzle migrate new` owns the numbered migration folders, including each folder's snapshot and any interface.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
- **`vendor/toolchain`** is the [toolchain](https://github.com/bjornpagen/toolchain), every repository's one copy of
  the dev tools and the testing library, a git submodule pinned by commit (`git submodule update --init` after a clone
  or a pull that moves it). Its two packages join the workspace and run from source: `@bjornpagen/devtools`
  (the oxlint preset and plugin, each rule reading syntax alone, the workspace gate, the hooks' gate and the typecheck
  and oxlint commands, each rule's fixtures) and `@bjornpagen/testing`, the
  choice-stream testing library every test runs on (generators, properties, `commands`, the shrinker, the runner
  `toolchain-test`, the test rules' oxlint plugin and the source-mutation tester). Their own
  suites, fixtures and checks are the toolchain's gate, not grizzle's. grizzle's decisions for them are
  `toolchain.config.ts` at the root: its rejected rules and diagnostics, the workspace gate's exceptions, its
  Effect-free packages and its packs; the plugin's names for grizzle, and every lint rule's exceptions, are
  `oxlint.config.ts`'s. A fix to either goes to the toolchain repository, and grizzle takes it by moving the
  submodule.
- **`test/` and `scripts/`** reach the packages by their names, and the root's own modules through its `#` subpath
  imports (`#test/*`, `#scripts/*`).
- **Test layering.** Each test tier, a directory of `test/` (`test/unit` today; the runtime's and the oracle's database
  tiers as they land), imports its own tier and the shared layer alone, `test/support`; `test/support` and `scripts/`
  import no tier. A module two directories or two tiers read is shared test code, and lives in `test/support`. The root
  lint holds the tiers (`oxlint.config.ts` TEST_TIERS, `tierLayering`).
- **`.agents/skills/`** is the one agent skills folder: `.claude/skills` and `.cursor/skills` link to it, its
  `indefensible-numbers` links the toolchain's (`vendor/toolchain/packages/devtools/skills/indefensible-numbers`), pnpm
  links approved dependencies' skills into it (`skills.dirs` and `permissions` in `pnpm-workspace.yaml`) behind its own
  `.gitignore` there, and a personal skill is `local-<name>`, ignored.

## Development environment

Everything runs natively on one Linux machine, Ubuntu. There is no Docker, no container image and no hosted CI, and no
git hook: a lane lands on `next` through its checks and `scripts/land-push.sh` (How changes land), and the release
check (`scripts/release.sh`) searches every test tier at once under the seed the release gates on. The kill census
(`scripts/kills.sh`) checks every declared kill: the release check proves the product right, the census that each test
still catches the bug it declares.

- **Toolchain:** `apt install build-essential meson ninja-build pkg-config bison flex libssl-dev liblz4-dev libzstd-dev
  libreadline-dev zlib1g-dev python3 git`. You need Node 26 or later, pnpm at the version `packageManager` pins, and,
  for `compiler/`, stock Idris 2 on Chez Scheme at idris-llvm's pin. `pnpm install` patches TypeScript 7.1 for
  `@effect/tsgo` (the `prepare` script). There is no build for the TypeScript packages: Node runs each package's
  `src/*.ts` directly through type stripping, and every package's `exports` name its `src/` modules.
- **Dependencies** are plain: no patch but the arkregex patch the toolchain carries, no vendored fork. The runtime's
  one driver is node-postgres (`pg`) in pipeline mode, and `pnpm install --frozen-lockfile` installs everything.
- **`pnpm pg:build`** builds the pinned PostgreSQL, the official 19.0 release, unpatched, as hosted providers build it.
  grizzle carries no patch to PostgreSQL: a cost or defect of PostgreSQL's own is answered by grizzle's representation,
  and a fix for PostgreSQL goes upstream as a draft (`upstream/`). The pin is in `scripts/pg/pin.env`; the build takes
  its source from `pnpm pg:source`, runs PostgreSQL's own regression suites, builds pgvector at its pinned tag, and
  installs under `~/.local/opt/postgresql/<version>/` by one rename once the build is complete.
- **`pg.config.ts`** states the one local cluster, which the testing library settles and reads
  (`@bjornpagen/testing/pg`); `packages/pg` holds the pin and the postmasters that run from it.
- **Heavy work runs as a systemd unit** of `grizzle.slice` with a memory limit (`systemd-run --user
  --working-directory=<abs> --slice=grizzle.slice --collect -p MemoryMax=<n>G`), never in an interactive shell.

## How changes land

Branch `next` is trunk for grizzle v2: no lane holds a branch of its own. A lane works in its own jj workspace from
`next@origin`, lands small and often, and lands each change as it goes:

1. `jj git fetch`, then `jj rebase -b @ -o next@origin`.
2. The checks pass on the tree that lands: `pnpm check`'s typecheck, lint, format, dead-code, workspace gate,
   architecture and dedupe, and the repository properties (`test/unit/dev`).
3. A commit that touches `packages/*/src` or `compiler/` carries a Neon review: one bounded call on the change and the
   contract it implements, each finding verified and recorded accepted or rejected with its reason in the commit
   message, and the trailer `Neon-review: <path to review.md>` (relative to `~/.cache/grizzle/research`), which
   `scripts/land-push.sh` checks is an answered review.
4. A commit that undoes a hunk of a commit landed after its change was begun names it, one `Undoes: <commit>` trailer
   each; `scripts/land-push.sh` refuses a silent undo.
5. The commit's message states what changed and what was deleted; it lands fast-forward only, hub then origin, by
   `scripts/land-push.sh <commit>`, which runs the checks on the tree that lands, never `jj git push`.

A lane's scripts are committed under `scripts/`, never kept under `~/.cache`.

## Commands

| Command | What it does |
| --- | --- |
| `pnpm check` | Every check the landing runs: typecheck, workspace gate, lint, format, dead-code, architecture, dedupe, the module load check and the documents' properties. |
| `pnpm types` | Every package's typecheck and the root's, through turbo. |
| `pnpm lint` | Every package's oxlint and the root's, through turbo. |
| `pnpm format` / `pnpm format:write` | oxfmt's check, or its rewrite, over the repository. |
| `pnpm dead-code` / `pnpm architecture` | fallow (`.fallowrc.json`): unused files, exports and dependencies; the zones each package may import. |
| `pnpm documents` | The properties that read the tree's texts as data: references, optional members and retired names. |
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
| `turbo run generate` | `grizzle generate` over every package that declares it: the schema modules run, the compiler writes the generated modules, migrations and documents. |
=======
| `turbo run generate` | Runs `grizzle generate` for each package that declares it and writes the generated modules, administration statements and documents. |
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
| `turbo run generate` | Runs `grizzle generate` for each package that declares it and writes the generated modules, administration statements and documents. |
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
| `turbo run generate` | Runs `grizzle generate` for each package that declares it and writes the generated modules, administration statements and documents. |
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
| `turbo run generate` | Runs `grizzle generate` for each package that declares it and writes the generated modules, administration statements and documents. |
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
| `node_modules/.bin/toolchain-test run [paths \| ids]` | Every test module, or the paths and properties named. |
| `node_modules/.bin/toolchain-test fuzz <fuzztime> [paths \| ids]` | Fresh seeds round after round for the fuzz time. |
| `node_modules/.bin/toolchain-test mutate` | The mutation tester. |
| `scripts/gate.sh [paths]` | Every property, or the named modules', on the working tree, as a unit of `grizzle.slice`. |
| `scripts/release.sh` | The release check: every property of every tier searched. |
| `scripts/kills.sh` | The kill census: every kill each property declares checked. |
| `scripts/land-push.sh <commit>` | Lands a checked commit on `next`, hub then origin, fast-forward only. |
| `pnpm pg:build` / `pnpm pg:source` | The pinned PostgreSQL's build and source. |

## Code rules

- **Fully type-safe.** Every package's `src`, `test/` and `scripts/` follow these rules, and the dev tools enforce
  them: oxlint (type-aware, with the toolchain's preset and plugin, `@bjornpagen/devtools`) and Effect's diagnostics:
    - no type assertion except `as const`;
    - no `any`, explicit, implicit or through an alias, so no `JSON.parse` and no read of a Context's `mapUnsafe`,
      whose results are `any`;
    - no non-null assertion `!`;
    - no overload signatures, a Function.dual's two call signatures included;
    - no `@ts-ignore` or `@ts-nocheck`, and `@ts-expect-error` only in a negative type test, stating its claim;
    - no written type that holds both `null` and `undefined`;
    - no absence check (`=== undefined`, `== null`, `??`, `?.`) on a value whose type admits neither;
    - no `default` in a switch whose cases already cover every member of its union;
    - no list compared by reference where its elements are its meaning, and no builtin `Map` or `Set` keyed by a list;
    - internal modules only through `#` subpath imports with their file extension, never a relative import.

  Review also rejects these loopholes: a type predicate that doesn't check what it claims; `unknown` narrowed without
  a check; foreign input admitted without a narrowing reader of its own that fails closed with a typed error; widening
  to `object` or `{}`; shadow declarations. Brands are type-only, each minted by one function. If TypeScript cannot
  prove a type claim, use the plainer type it can check rather than adding machinery to keep the claim alive.
- **Total records.** No optional or default parameter: absence is a sum type whose arms name its states, or the reader
  reads the relation that holds the fact (AGENTS.md, "No optional"). Only a lookup's result, consumed at once by its
  caller, is an `Option`: no field, parameter, record member or type alias of a package's source holds an `Option`,
  `| undefined` or a `?` mark (test/unit/dev/optional-members.test.ts). A public input has no optional property either.
- **One name per concept per layer.** Every concept is named by docs/names.md: the semantic layer's name in the
  TypeScript and Idris APIs, the schema description and the docs' concepts, PostgreSQL's name in generated SQL, the runtime, deploy
  and the compiler's internals. A new concept gets its name there first, in the change that introduces it.
  A person's words quoted verbatim (Bjorn's rulings) stand in a markdown block quote right after a line that ends
  `verbatim:`, byte for byte and nothing else, which the retired-names property skips; prose around them, an editor's
  narration included, speaks the table's names.
- **Effect-free packages.** `packages/text` and `packages/schema`, the packages `toolchain.config.ts` lists as
  `effectFree`, load no Effect at run time; `packages/text` loads no Node module either and reads no clock, randomness,
  environment or I/O (`oxlint.config.ts`), so a browser loads all of it. Because the Effect language service never
  runs there, the bans Effect owns elsewhere hold on them by review: no `try` but a catch door, no `new Error`, no
  `async`, strict boolean conditions, no console, no `process.env` and no `Math.random`.
- **Effect, in the runtime, the edge, the oracle, the tests and the scripts.** Every Effect language-service
  diagnostic is an error, except the ones `toolchain.config.ts`'s `rejected.diagnostics` rejects and the per-file
  exceptions in the plugin's `overrides`. An error is a `Data.TaggedError` whose classified case is its `reason`, a
  union of reason classes, so `Effect.catchReason` reaches every case. Effect Schema never runs in `packages/*/src`:
  what PostgreSQL answers grizzle's own statements is decoded by the generated codecs, and every foreign input (a
  configuration, claims, a request) is narrowed by a reader of its own.
- **Hardened Node.** grizzle works under `--disable-proto=delete` and `--disable-sigusr1`. Never read or write the
  `__proto__` accessor: a null-prototype object is the `{ __proto__: null }` literal or `Object.create(null)`, a key
  from outside is read with `Object.hasOwn`.
- **grizzle mints no ids.** Keys are natural, and a transaction-time timestamp is the database clock's.
- **SQL is printed, never written.** Every SQL text grizzle sends is the compiler's print of an AST or a reviewed
  migration file's statement, and the printer names every type, function and relation by its schema, so no
  search_path changes what a statement means.
- **Tests go through the doors.** Assertions come from the testing library's door, `@bjornpagen/testing/assert`;
  oxlint's `import-doors` refuses `node:assert` and `isDeepStrictEqual` everywhere. Emitted SQL is asserted by its
  structure, never its text, except the migration DDL a person reviews. A test asserts an error's tag, reason and
  fields, never its prose, and declares its features as a closed union.
- **Every test case is a search.** A test module exports properties alone, each a search of the runner's
  (`property.explore`, `property.exhaust`, `property.interleave`, `property.stateful`): a case of one is a value of its
  space, never a hand-picked example. The plugin's `no-case-list` refuses a search whose space is a list of cases
  written in the tests: a space is a box its bounds define, a dictionary or a roster the source declares.
- **No module state.** The plugin's `no-module-state` refuses a module-level `let` or `var`, a constant holding a
  mutable array, object, `Map` or `Set`, or a regular expression with a cursor, and a write to the global object, in
  every file. A WeakMap or WeakSet keyed by a handle is a registry and allowed; a cache of a derived fact is deleted.
- **A bound is a constant with its evidence, or the caller's input.** grizzle chooses no number on its caller's
  behalf: what is a choice is an input, and what is not is a constant in the module that uses it, its evidence in its
  JSDoc (`@limitKind` `published`, `measured`, `derived` or `provisional`, with `@owner`, `@unit`, `@scope` and the
  kind's tags). The indefensible-numbers skill (`.agents/skills/indefensible-numbers`) is the policy; its first
  question is whether the cap should exist at all.
- **The library reads no environment.** The preset's environment bans (`environment` in `oxlint.config.ts`) hold the
  runtime's `src`, and hold every package an application loads: what it needs is its caller's input, a configuration
  the application builds.
- **Regular expressions are arkregex's `regex()`**, which types a pattern's captures, everywhere, tests included (the
  plugin's `no-raw-regexp`).
- **Representation first.** When a new case shows up, change the data so the case stops being special or stops being
  expressible, instead of adding a branch, flag, guard or sentinel. Parse at the boundary, dispatch exhaustively, and
  make invalid states unrepresentable. See `.agents/skills/representation-first/SKILL.md`.
- **Insert-only by default.** A relation is insert-only, its facts inserted and never changed or deleted, unless
  declared mutable inside the lock group its primary key leads with. Code follows the same default: readonly data,
  values rather than mutable builders.
- **Layering.** Each package imports only the zones its rule in `.fallowrc.json`'s `boundaries` allows, a DAG; fallow
  requires every source module to lie in a zone, and `src` never imports `test` or `scripts`. No module of `src` loads
  a platform's SDK: the caller wires a platform's credentials.
- **Tabs**, counted two columns wide in a 100-column line, in TypeScript, JSON and shell. oxfmt formats.
- **Comments state rules in plain words.** Say what the code guarantees and why. Never cite a review, a work item or
  a commit, and never narrate what the code used to do. Only JSDoc on a declaration survives: the plugin's
  `no-comment` refuses every other comment but a tool's directive.
- **Correctness over performance.** When in doubt, pick the stronger semantics and the least surprising behaviour;
  then reach the theoretical bound, held by a test.

### Settled decisions

The settled decisions are AGENTS.md's "Settled decisions (do not reopen)": closed questions, each with Bjorn's words
and its reasons.

### Rejected rules

The rules rejected on purpose live in `toolchain.config.ts`: `rejected.rules` for oxlint, and `rejected.diagnostics` for
Effect's diagnostics, each with its reason. A rejected rule is off in every block `lintConfig` builds, naming one in a block of
`oxlint.config.ts` is a type error (`active`), and the workspace gate refuses a tsconfig whose Effect offs differ from
`rejected.diagnostics` and the toolchain's dropped diagnostics. A rule that forces worse code is rejected in the
preset, never kept with an allow-list or worked around. A rule off for some files
only is an override in `oxlint.config.ts`, with its reason beside it. There is no inline suppression (the plugin's
`no-inline-suppression`): an exception to an oxlint rule is a per-file override in `oxlint.config.ts`, an exception to
a workspace gate rule an entry in `toolchain.config.ts`'s `exceptions`, and an exception to an Effect diagnostic a
per-file entry in the plugin's `overrides` of the tsconfig whose project holds the file.

## Tests

The suite tests the correctness and performance of grizzle's own code.

**In scope:**

- the compiler: checking, analysis, optimization and every rewrite, by its own proofs (what Idris's types state needs
  no test), its schema refusals, and the differential oracle against v1's frozen pin where a feature is kept
  (`packages/oracle`);
- the SQL grizzle emits and the catalog objects it installs, including integrity constraints, write outcomes,
  counterexamples, transient failures, migrations and drift;
- policies: what each policy admits to read and write over its claims, and that no error carries a value outside its policy;
- the concurrency semantics of that SQL under concurrent READ COMMITTED writers and the advisory locks of their lock
  plans;
- the runtime's handling of PostgreSQL's documented results: SQLSTATE classification, transient failures, decoding,
  sessions, and cancellation a caller requests;
- the runtime's answer to a session that reports a FATAL error, loses its connection or refuses BEGIN, drawn on a
  scripted session: these are results the protocol documents, so how the runtime reports them is in scope, though
  injecting them into a real server or network is not;
- the TypeScript API's types, both positive inference and negative fixtures;
- performance: the budgets the tests hold, compile cost, and the plans grizzle's SQL produces.

**Out of scope**, because they are other systems' responsibility:

- network faults;
- PostgreSQL restarts, crashes or killed backends;
- operator-set server timeouts, resource exhaustion and read-only standbys;
- clock jumps;
- a host process killed or stopped.

Tests that inject such faults are not written.

**Doctrine:**

1. **Every test is significantly valuable.** A test exists only if it catches a class of bugs that nothing else
   catches. Merge or delete near-duplicates. No test at all beats a ceremonial one.
2. **An oracle, then search; never an example.** A test is an example when a person chose its inputs and wrote its
   verdict, and examples are banned (owner, 2026-11-06): a hand list run through `exhaust`, `explore` or `element` is
   one. The test run refuses a case that runs no search (the reporter's `examples`), and `pnpm check` a search whose
   space is a written list of cases (`no-case-list`). What stays:
   - a search against an oracle, over generated inputs;
   - a box exhausted, each axis drawn on its own from its bounds, its values or a roster the source declares, the
     verdict the oracle's;
   - kept cases, the shrunk failures a search left, replayed through its own property;
   - dictionaries of the values the code branches on, never of verdicts;

   A module that runs no search exports no property, so the runner runs nothing of it (see "Every test case is a
   search" above).
3. **Small, tricky inputs from explicit distributions.** Generators draw few rows and short values, valid by
   construction, from a randomly chosen subset of features (swarm testing), with dictionaries of the values the code
   branches on. Plan diversity comes from perturbing the planner and drawing the thresholds a deciding function takes
   as its own parameter, not from large data.
4. **An escaped bug is a bug in the generator.** Fix the generator so it finds the bug and its relatives, then fix the
   code, then keep the shrunk case.
5. **Assert the claim, not the trace.** A property fails only when something its claim needs broke, never when the
   implementation took another legal path to the same outcome: a brittle red is a missing matcher, so state the
   property with one (`@bjornpagen/testing/matcher`, gMock's vocabulary) instead of spelling out what the code happens
   to do today.
   - **One narrow assertion of what the property claims.** Agreement with the oracle modulo what the specification
     leaves open: the constraint's outcome and its counterexample, the fields the claim is about (`fieldsAre`), one plan per
     statement. A whole object compared deep, or a list of everything one module did, asserts every unrelated
     behaviour with it.
   - **No exact SQL text, OIDs, relfilenodes, generated names, statement indices or counts, result order, or digests,
     unless that is the property.** A statement is found by the structure that states it (the program's own record
     of where its parts sit, the AST), never by its text or position; a catalog object by its definition, never its OID
     or name; an unordered result by `setOf` or `multisetOf`, never both sides sorted; a generated name through the
     compiler's own record of it, never spelled. The text is the property for
     migration DDL a person reviews and the printer's own round trip; an OID is for "this object was not rebuilt";
     results leaving the database are ordered by result key, so that order is the claim.
   - **An oracle states the outcome set PostgreSQL may legally produce, never one implementation's path.** Where a
     write breaks several constraints, PostgreSQL raises whichever it meets first, so the refusal may name any
     constraint the write breaks (`each(oneOf(broken))`); a plan, a catalog order or a lock order the server
     chooses is one of its choices, not a verdict.
   - **A bound comes from the structure,** never a hand count or a measured number: pages from the B-tree's height and
     direction, round trips from the protocol, a steered budget of one case per situation its generator aims at.
   - **A property reports the failure it saw.** A harness or setup failure (a compile refusal before the interleaving,
     a fixture that did not install) is that failure, never counted in the oracle's verdict.
   - **Facts the test needs are derived, never copied:** constraint lists from the installed catalog, configuration
     from the program's own modules, so a fixture cannot drift from what it copies.
6. **Waits observe facts, never sleep, and no verdict depends on the clock.** A wait, such as a lock-wait barrier or a
   concurrency driver's, observes a fact (a lock wait in pg_locks, a
   backend gone from pg_stat_activity, a message on the wire) with no deadline; a wait that never ends is a hang, which
   the case's hang guard (`caseHang`) reports.

**A synchronous runaway ends its test process.** Node 26 cannot stop synchronous JavaScript inside a thread without
aborting the process. Termination, by a `vm` timeout or by the inspector's `Runtime.terminateExecution`, skips the
`finally` of every async scope it unwinds, and every Effect fiber resume enters one, so Node then finds its async-hook
stack corrupted. So a case is terminable only with its process. A case that yields is its hang guard's to stop, with
CaseHung. A case that holds the main thread past the moment its guard would stop it (its hang limit, or its search's cut
if that comes first) and the watchdog's grace (`watchdogGraceMillis`, vendor/toolchain/packages/testing/src/live.ts) ends its process.
The watchdog prints the case's hang report, with its replay token, on stderr; the toolchain's packages/testing/src/blocking.test.ts
holds it to that. Replay the token to reproduce the case alone.

**The testing library** (`vendor/toolchain/packages/testing`, `@bjornpagen/testing`) holds the generic testing primitives on Effect and
its runner: a choice-stream engine, where every case is a tape of bounded choices that one generator searches at random,
enumerates exhaustively, replays, mutates and shrinks. grizzle's own primitives, which know its packages and PostgreSQL, live in `test/support`. Use one
primitive per job; a suite never grows its own runner, coverage counter, seed parser, PRNG, fixed-seed sample or SQL
text match.

| Job | Primitive |
| --- | --- |
| Search: kept cases, floor, steered and rotating streams, shrinking bounded by a count of candidates, one failure report with its replay token and kept-case literal | `@bjornpagen/testing/explore`: `explore` (`drawn`, `sketched`), `exhaust` |
| Generators on the choice stream: bounded whole numbers, elements, weighted and proportional choices, collections that state their bounds, recursion, patterns, Unicode scalars, doubles and their special values | `@bjornpagen/testing/gen`, `pattern`, `values` |
| What the cases reached: required situations and pairs, judged on the label-fixed witnesses; the Good–Turing residual over independent cases | `@bjornpagen/testing/features` |
| A state machine judged by a pure model, its programs shrunk step by step | `@bjornpagen/testing/commands` |
| Schedules: every order under sleep sets, PCT, drawn and scripted, over a driver of the system | `@bjornpagen/testing/interleave` |
| Steering by a suite's notes or by V8 block coverage | `@bjornpagen/testing/sense` |
| Choosing features and options with a floor for every choice; Live, Stale and Wild values at a public boundary | `@bjornpagen/testing/swarm`, `lsw` |
| A wait that observes a fact | `@bjornpagen/testing/fact` |
| N implementations agreeing modulo a declared equivalence (exact, order, a set that fails on a repeated item, a projection) | `@bjornpagen/testing/oracle` |
| A value matched against the property it claims, its mismatch explained: `assertThat` with `eq`, `fieldsAre`, `oneOf`, `setOf`, `multisetOf`, `containsElement`, `each`, `atMost` and the rest | `@bjornpagen/testing/matcher` |

- **Features are semantic:** rewrites fired, plan shapes chosen, refusal reasons, plan node kinds, state-machine states, and
  pairs of them. Never SQL text, allocated names, costs or parameter values. A suite declares the features its
  population must reach, and fails when its witnesses stop reaching one.
- **Residual risk** is counted over the rotating stream, the only one that samples the generator afresh, and the
  library's reporter prints it, one line per suite.
- **Coverage steering** is part of a requirement: `coverage: required(situations, { cases, sense })`, or
  `noCoverage`, and `requiredInSpace(situations)` for an exhaustion. Every suite that requires situations states its
  steered phase, which runs only while one is unreached, on a stream its label fixes. The generator of a floor or
  steered case sees what is pending and may draw a case aimed at it: `aimed(gen, aims)` for a table of situations and
  the generators that reach them, `steered((steering) => gen, resolve)` otherwise. A property never sees steering, so
  the case an aim drew is the one the search runs, prints, shrinks, keeps and replays. Rotating cases are plain draws
  and a kept case is its sketch: they never meet a requirement, and only the rotating stream's independent cases enter
  the residual-risk estimate, whose Good-Turing assumption needs them; a witness's notes never reach that tally, by its
  type. An exhaustion steers nothing: every case of its box runs. Never raise `runs` to reach coverage: give the
  generator an arm, aim it, or give the steered phase more cases.
