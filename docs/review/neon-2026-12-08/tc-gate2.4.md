# Neon review: the toolchain's lint plugin, land script and tool wrappers (call 4 of 4)

Call `tc-gate2.4`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `packages/devtools/src/workspace/quarantine.ts`
- `packages/devtools/src/tool-oxlint.ts`
- `packages/devtools/src/turbo.ts`

## Findings (verbatim)

1. **Defect: `packages/devtools/src/workspace/quarantine.ts` — `includedOf`, `literalsOf`, `SEPARATORS`, `QUOTES`, `findingAt` (raw substring scanner instead of TypeScript AST parser).**
   - **Why it matters:** Violates SKILL.md #1 (illegal states), #2 (parse at the boundary), #6 (typed errors instead of prose fragments), and the performance-as-bug rule.
     - **Gate bypasses:** `Str.indexOf("include")(text)` and `Str.indexOf("[")(after)` do not parse TypeScript. Putting `// include: ["src/old.test.ts"]` or `/* include: [] */` above `export default defineConfig({ test: { include: ["src/**/*.test.ts"] } })` makes `includedOf` return `["src/old.test.ts"]` (or `[]`) and ignore the real `include` Vitest executes (line 0 of `items` is `"src/old.test.ts"]`, which does not start with `//`, so it survives line-comment filtering). Any second `include`, `includeSource`, `projects`, `workspace`, spread (`...other`), `mergeConfig`, or computed key (`["inc" + "lude"]`) also passes unseen.
     - **False failures & broken grammar:** Any earlier comment or identifier containing `"include"` (e.g. `// Do not include globs` before `plugins: []` or `plugins: [react()]` or `string[]`) hijacks `Str.indexOf("[")` and either silently returns `[]` or rejects a valid config. Trailing line comments (`"src/a.test.ts", // legacy`), block comments, and escaped quotes fail; missing commas (`"a.test.ts" "b.test.ts"`) are silently accepted because `SEPARATORS` conflates whitespace with `,`.
     - **Performance bug:** On each of $k$ entries across remaining text of length $N$, `literalsOf` executes `Str.split("")(text)` → `Arr.dropWhile` → `Arr.join("")` and `Arr.append(read, ...)` with non-TCO recursion: $O(k \cdot N + k^2)$ time/allocations and $O(k)$ stack depth instead of $O(N)$ time and $O(1)$ stack.
     - **Stringly-typed error channel & lying locations:** Exported `includedOf` returns `Result<ReadonlyArray<string>, string>` whose failure strings are lowercase sentence fragments coupled to `quarantineFindings`'s template, and `findingAt` hardcodes `line: 1, column: 1` for every diagnostic.
   - **Concrete change:** Delete `SEPARATORS`, `QUOTES`, `literalsOf`, and the substring `includedOf`. Parse `quarantine.vitest.config.ts` with a real TypeScript/JS AST parser (the parser already used by the devtools/oxlint pipeline) and restrict the module to one closed AST grammar: a default export of a config object (or `defineConfig({ ... })`) whose `test` object has no spreads, no computed keys, no `includeSource`/`projects`/`workspace`, and exactly one `include` property whose value is an `ArrayExpression` of plain `StringLiteral` nodes. Return spans and a discriminated error union:
     ```ts
     export type SourceLocation = Readonly<{ line: number; column: number }>

     export type QuarantineEntry = Readonly<{
     	raw: string
     	location: SourceLocation
     }>

     export type IncludeParseError =
     	| Readonly<{ _tag: "SyntaxError"; location: SourceLocation }>
     	| Readonly<{ _tag: "InvalidExportShape"; location: SourceLocation }>
     	| Readonly<{ _tag: "UnsupportedTestProperty"; name: string; location: SourceLocation }>
     	| Readonly<{ _tag: "MissingIncludeList"; location: SourceLocation }>
     	| Readonly<{ _tag: "DuplicateIncludeProperty"; location: SourceLocation }>
     	| Readonly<{ _tag: "NonLiteralIncludeItem"; location: SourceLocation }>

     export const parseIncluded = (
     	text: string
     ): Result.Result<ReadonlyArray<QuarantineEntry>, IncludeParseError> => /* single-pass AST check */
     ```
     Format `IncludeParseError` exhaustively at the `Finding` boundary and emit each entry's actual `location.line` / `location.column`.
   - **Deletes & bugs made impossible:** Deletes `SEPARATORS`, `QUOTES`, `literalsOf`, the line-comment stripping hack, prose-fragment errors, and hardcoded `1:1` spans. Makes comment/substring smuggling, spread/`projects`/`includeSource` bypasses, missing-comma/trailing-comment misparses, and quadratic string-splitting/stack overflow impossible.

> **Verdict: ADAPTED** (TOOLCHAIN, small, P3). includedOf (workspace/quarantine.ts:72-87) takes the first `include` substring anywhere in the text, a comment's included, and literalsOf (quarantine.ts:42-64) scans quotes from the next `[`. The defect is real, but the quarantine is a dead transitional form: no repository in the tree (grizzle, metis, edullm, toolchain) tracks a quarantine.vitest.config.ts, the migration note keeps it only 'until the Vitest adapter goes' (vendor/toolchain/docs/migrations.md:1573), which is gone from packages/testing, and nothing in packages/testing reads it. Delete it (quarantine.ts with its fixtures and test, the parent.ts snapshot, the shape-exemption check) so any Vitest config is a plain no-vitest-config finding and every override turning testing/test-module-shape off is refused. At `vendor/toolchain/packages/devtools/src/workspace/quarantine.ts:72`.

> **Status:** fixed d325748 — the quarantine deleted (quarantine.ts with its fixtures and test, parent.ts, the shape-exemption check): any Vitest configuration is a plain no-vitest-config finding, and every override holding testing/test-module-shape below error is refused.

2. **Defect: `packages/devtools/src/workspace/quarantine.ts` — `allowedOf` and `quarantineFindings` (three ratchet bypasses that break "the list only falls").**
   - **Why it matters:** Directly contradicts the module's core invariant (*"The list only falls: a file enters it only while it is still the legacy test module it was in the parent commit, never a new one"*), and violates SKILL.md #1 and #3 (fail-open fallback).
     - **Clean-package / delete-and-recreate bypass:** In `allowedOf`, when `before.textOf(path)` is `Option.none()`, `onNone` permits *every tracked file* under `directoryOf(path)` in `parent`. A package that finished migrating and deleted `quarantine.vitest.config.ts` in commit $t$ (list fell $1 \to 0$) can recreate it in commit $t+1$ with every pre-existing test module (or even non-test files like `src/index.ts`), turning $1 \to 0$ into $1 \to 0 \to N$. Any clean package that never used Vitest can likewise create a quarantine and move all its existing tests out of `toolchain-test`.
     - **Cross-package hijacking via root or ancestor quarantine:** `atRoot` only checks `Arr.contains(current.files, beneath(directory, "package.json"))`. Because a monorepo root has a `package.json`, creating a root `quarantine.vitest.config.ts` (`directory === ""`) passes `atRoot`, hits `directoryOf(path) === ""` in `allowedOf` (matching *every tracked file in every workspace package*), and is never checked for package ownership — letting a root quarantine capture files from child packages (even files already removed from a child package's quarantine). Likewise, nested fixture directories containing a `package.json` (such as `packages/devtools/src/workspace/fixtures/clean-mixed/package.json`) falsely pass `atRoot`.
     - **Empty quarantine loophole:** Once `include: []` is left behind after the last file is converted, `quarantineFindings` accepts it forever instead of requiring deletion.
   - **Concrete change:** Represent a commit's packages and each package's parent quarantine state explicitly instead of prefix-matching paths:
     ```ts
     export type ParentPackageState =
     	| Readonly<{ _tag: "InitialCommit" }>
     	| Readonly<{ _tag: "Clean" }>
     	| Readonly<{ _tag: "Quarantined"; files: ReadonlySet<string> }>
     ```
     - Pass the workspace's declared package roots (or compute each file's owning package as its nearest ancestor `package.json` root) so every quarantine must sit at a real package root and every entry must be owned by *that exact package root* (never crossing into a descendant package's directory).
     - In `ParentPackageState`: `Clean` permits the **empty set** (creating a quarantine in a package that had none in the parent commit is refused outright — hard cutover with zero `onNone` floodgate; if a repo is still mid-bootstrap from a legacy `vitest.config.*`, make `{ _tag: "LegacyVitest"; files: ReadonlySet<string> }` a distinct variant populated only when the parent actually had a legacy Vitest config at that package root).
     - Require live quarantines to be non-empty (`Arr.isNonEmptyReadonlyArray(entries)`), refusing an empty `include: []` with a finding to delete `quarantine.vitest.config.ts`.
   - **Deletes & bugs made impossible:** Deletes the `directoryOf(path) === ""` prefix bypass and the fail-open `onNone` branch. Makes quarantine re-introduction after deletion, quarantining clean packages, cross-package capture via root/ancestor configs, overlapping quarantines, and lingering empty quarantine files impossible.

> **Verdict: ADAPTED** (TOOLCHAIN, small, P3). allowedOf's onNone branch (workspace/quarantine.ts:106-111) admits every file of the package when the parent kept no readable list, and for a quarantine at the repository root directoryOf is "", so it admits every tracked file; both break 'the list only falls'. Same change as #1: delete the quarantine rather than repair its ratchet. At `vendor/toolchain/packages/devtools/src/workspace/quarantine.ts:106`.

> **Status:** fixed d325748 — deleted with the quarantine (#1): its ratchet against the parent commit (allowedOf, parent.ts) is gone, not repaired.

3. **Defect: `packages/devtools/src/workspace/quarantine.ts` — `Snapshot`, `quarantineFindings`, and `allowedOf` (split `files` / partial `textOf` representation forces silent fallbacks and $O(E \cdot F + E^2)$ scans).**
   - **Why it matters:** Violates SKILL.md #1 (make illegal states unrepresentable), #2 (parse at the boundary), #3 (no fallbacks), and the first-principles performance bound.
     - `Snapshot` holds `files: ReadonlyArray<string>` alongside `textOf: (path: string) => Option.Option<string>`, admitting states where `files` and `textOf` disagree. Downstream code papers over them with three silent fallbacks:
       1. `Option.getOrElse(current.textOf(path), () => "")` (line 142): if a tracked quarantine returns `None`, it feeds `""` to `includedOf` and emits a lying finding (`"This quarantine states no \`include\` list"`).
       2. `Option.match(before.textOf(path), { onNone: ... })` (line 101): if `path` existed in `before.files` but `textOf(path)` returned `None`, `allowedOf` silently fails open and permits all files in the package.
       3. `Result.getOrElse(includedOf(text), () => [])` (line 111): an unparseable parent quarantine is silently treated as empty, blaming every entry in `current` for growing the quarantine instead of surfacing the corrupt parent state.
     - **Performance bug:** `current.files`, `before.files`, `allowed`, and `quarantined` are `ReadonlyArray<string>` scanned linearly with `Arr.contains` inside `flatMap`/`filterMap`: $O(E \cdot F)$ for tracked-file checks, $O(E \cdot F)$ for parent-allowed checks, and $O(|exemptions| \cdot E)$ for exemption checks, where the first-principles bound is $O(F + E + |exemptions|)$.
   - **Concrete change:** Build an indexed, coherent `Snapshot` once at the git/filesystem boundary so missing text for a present quarantine cannot be represented:
     ```ts
     export type Snapshot = Readonly<{
     	files: ReadonlySet<string>
     	packageRoots: ReadonlySet<string>
     	quarantines: ReadonlyMap<string, string> // invariant enforced at construction: keys are the exact QUARANTINE files in `files`
     }>
     ```
     Represent a corrupt parent quarantine as an explicit arm of `ParentPackageState` (`{ _tag: "CorruptParentQuarantine"; error: IncludeParseError }`) rather than falling back to `[]`. Use `ReadonlySet.has` / `ReadonlyMap.get` for all membership lookups.
   - **Deletes & bugs made impossible:** Deletes `Option.getOrElse(current.textOf(path), () => "")`, the `Arr.filter(current.files, ...)` quarantine scan, the `Result.getOrElse(..., () => [])` fallback, and all $O(F)$ / $O(E)$ linear `Arr.contains` loops. Makes file-list/content disagreement, lying empty-file diagnostics, fail-open parent reads, and quadratic check cost impossible.

> **Verdict: ADAPTED** (TOOLCHAIN, small, P3). Snapshot keeps the file list apart from a partial textOf, so the quarantine falls back silently where a text is missing (workspace/quarantine.ts:114, 151: an unreadable list becomes no entries, an absent text becomes "") and scans every entry against every file. Real, but it lives only in the quarantine: delete it with #1, and parent.ts's snapshot of the parent's quarantines (workspace/parent.ts:54-59) goes with it. At `vendor/toolchain/packages/devtools/src/workspace/quarantine.ts:114`.

> **Status:** fixed d325748 — deleted with the quarantine (#1): Snapshot, textOf's fallbacks and parent.ts's snapshot of the parent's quarantines are gone; each file is read once, classified by its name with its content.

4. **Defect: `packages/devtools/src/workspace/quarantine.ts` — `quarantineFindings`, `beneath`, `GLOB_MARKS` (one-way `shapeExemptions` check contradicts exact-equality contract, invalid entries leak into `quarantined`, and validated quarantined set is discarded).**
   - **Why it matters:** Contradicts the file's own documented contract and error message, and leaks unvalidated strings into a trusted set (SKILL.md #2).
     - **Contract contradiction:** Both the module docstring (*"the oxlint override that exempts the quarantined modules from a test module's shape names exactly them"*) and the finding message (*"it names exactly the quarantined files"*) state set equality, yet lines 178–186 only check `shapeExemptions ⊆ quarantined`. A quarantined file missing from `shapeExemptions`, or duplicates in either `include` or `shapeExemptions`, produce zero findings.
     - **Invalid entries pollute `quarantined`:** Line 174 unconditionally exports `Arr.map(entries, (entry) => beneath(directory, entry))` into `quarantined` — including globs (`src/**/*.test.ts`), untracked ghost paths, newly added files that grew the quarantine, and entries from misplaced configs where `atRoot` failed. Putting a glob in both `quarantine.vitest.config.ts` and `oxlint.config.ts` therefore passes the `shapeExemptions` check.
     - **Path & glob edge cases:** `beneath("packages/a", "./src/a.test.ts")` produces `"packages/a/./src/a.test.ts"`, falsely reporting `"names no tracked file: delete it"` even when `packages/a/src/a.test.ts` is tracked. `GLOB_MARKS` (`* ? { } [ ] !`) omits picomatch/tinyglobby alternation (`|`), extglob parens (`(`, `)`), and escape (`\`).
     - **Duplicate concept:** `quarantineFindings` computes `quarantined` and discards it (returning only `ReadonlyArray<Finding>`), even though the docstring states the runner needs the repo-relative quarantined paths.
   - **Concrete change:** Validate each entry into a canonical, normalized `RepoRelativePath` (rejecting leading `./`, `/`, `..`, `\`, duplicates, and glob metacharacters including `|`, `(`, `)`, `\`) and collect only *valid* quarantined paths (from valid package-root configs) into `quarantined: ReadonlySet<string>`. Check symmetric set equality between `quarantined` and `shapeExemptions` (reporting both extra exemptions not in `quarantined`, missing exemptions for valid `quarantined` files, and duplicate entries), and return both results from one function:
     ```ts
     export type QuarantineCheck = Readonly<{
     	findings: ReadonlyArray<Finding>
     	quarantined: ReadonlySet<string>
     }>
     ```
   - **Deletes & bugs made impossible:** Deletes the silent leakage of unvalidated entries into `quarantined` and any need for a second consumer to re-discover/re-parse quarantined paths. Makes stale/missing shape exemptions, glob-matching exemptions, duplicate entries, and misleading `./` "untracked file" diagnostics impossible.

> **Verdict: ADAPTED** (TOOLCHAIN, small, P3). The shape-exemption check (workspace/quarantine.ts:199-209) refuses an exemption naming no quarantined file but not a quarantined file without an exemption, against its 'names exactly the quarantined files' message, and invalid entries still count as quarantined. Delete with #1: with no quarantine, every override turning testing/test-module-shape off is refused outright. At `vendor/toolchain/packages/devtools/src/workspace/quarantine.ts:199`.

> **Status:** fixed d325748 — deleted with the quarantine (#1): no shape exemption remains, and every override holding testing/test-module-shape below error is a no-vitest-config finding.

5. **Defect: `packages/devtools/src/turbo.ts` — `main` (`compileCacheOf(process.cwd())`).**
   - **Why it matters:** Direct doc-vs-code contradiction, cache fragmentation/inode leak, and cross-checkout write hazard.
     - The docstring explicitly contracts that `NODE_COMPILE_CACHE` is set to *"the repository root's compile cache ... its own directory in `toolchain-test`'s store, which no other checkout writes"*.
     - Line 36 calls `compileCacheOf(process.cwd())`, which is wrong in two real cases:
       1. Invoking `toolchain-turbo` from any workspace subdirectory (`packages/foo`) keys the compile cache to `/repo/packages/foo` while `turbo` walks up to `/repo`, missing the repo-root cache used by `toolchain-test` and multiplying cache directories/inodes per subdirectory (the exact tmpfs inode-exhaustion problem this code was introduced to solve).
       2. Passing `turbo run --cwd <other-checkout>` executes `turbo` in `<other-checkout>` while pointing `NODE_COMPILE_CACHE` at the caller's `process.cwd()` cache — causing two checkouts to write into the same compile-cache directory in direct violation of *"which no other checkout writes"*.
   - **Concrete change:** Resolve the repository root from the effective working directory (`--cwd` parsed from `args`, falling back to `process.cwd()`) using the repository-root resolver in `#shared/repository.ts`, and pass that canonical `repoRoot` to `compileCacheOf(repoRoot)`.
   - **Deletes & bugs made impossible:** Deletes the ambient `process.cwd()` assumption at the compile-cache call site. Makes subdirectory cache fragmentation and cross-checkout compile-cache aliasing impossible.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P4). main calls compileCacheOf(process.cwd()) (turbo.ts:38) though the module doc says it sets NODE_COMPILE_CACHE to the repository root's compile cache (turbo.ts:17-18), so a run started from a package directory keys a separate cache there while turbo itself walks up to the root. Resolve the repository root and pass that; Neon's --cwd scenario is speculative but the fix is the same. At `vendor/toolchain/packages/devtools/src/turbo.ts:38`.

> **Status:** fixed efabb68 — toolchain-turbo keys NODE_COMPILE_CACHE to the repository root (shared/repository.ts), not process.cwd() (compile-cache.test.ts 4 cases, 2/2 kills).

6. **Defect: `packages/devtools/src/turbo.ts` — `Arguments` and `main` (unparsed `string[]` forwarding creates `--concurrency` vs `TURBO_CONCURRENCY` split-brain and accepts empty `run`).**
   - **Why it matters:** Violates SKILL.md #1 (two representations of one concept that can disagree) and #2 (parse once at the boundary).
     - **Concurrency split-brain:** `turbo.ts` communicates `width` to `turbo` exclusively via `env.TURBO_CONCURRENCY`, while forwarding `args` verbatim to `ChildProcess.make("turbo", args, ...)`. In Turborepo, CLI `--concurrency` takes precedence over `TURBO_CONCURRENCY`, whereas tasks only receive `env.TURBO_CONCURRENCY` via `globalPassThroughEnv`. Whenever `args` carries `--concurrency=...` / `--concurrency ...` and `runWidth` picks a different `width`, `turbo` runs at the CLI's concurrency while every child task computes its CPU share from `width`, oversubscribing the machine or misallocating threads.
     - **Boundary schema bug:** `Schema.TupleWithRest(Schema.Tuple([Schema.Literal("run")]), [Schema.String])` accepts `["run"]` with zero trailing arguments, contradicting its own usage error `"usage: toolchain-turbo run <turbo run's arguments>"` and letting an empty `run` fall through into `runWidth`.
   - **Concrete change:** Parse `given` once at the boundary into a structured command requiring at least one non-empty argument after `"run"`, extracting `--cwd` and `--concurrency` out of passthrough args:
     ```ts
     type TurboRunCommand = Readonly<{
     	cwd: Option.Option<string>
     	concurrency: Option.Option<string>
     	args: readonly [string, ...Array<string>] // guaranteed non-empty, no --concurrency
     }>
     ```
     Pass the parsed command to `runWidth(command)`, resolve `repoRoot` from `command.cwd`, and invoke `turbo` with `["run", "--concurrency", `${width}`, ...command.args]` alongside `TURBO_CONCURRENCY: `${width}``. (If CLI `--concurrency` is not a supported caller override, reject `--concurrency` outright at the boundary instead of accepting it.)
   - **Deletes & bugs made impossible:** Deletes raw `string[]` flag rescanning downstream and the two-channel concurrency representation. Makes disagreement between `turbo`'s actual concurrency and child tasks' `TURBO_CONCURRENCY`, as well as empty `toolchain-turbo run` invocations, impossible.

> **Verdict: ADAPTED** (TOOLCHAIN, small, P4). The wrapper forwards every argument to turbo and sets TURBO_CONCURRENCY to its width (turbo.ts:29, 44-46) while runWidth reads only TURBO_CONCURRENCY or turbo's configured concurrency (shared/threads.ts:74-83), so a --concurrency flag, which turbo honors over the variable the wrapper sets, splits the run's real width from the width each task divides the machine by. Refuse --concurrency at the boundary so width has one channel; a full parse of turbo's arguments is unnecessary, and an empty `run` is harmless. At `vendor/toolchain/packages/devtools/src/turbo.ts:29`.

> **Status:** fixed efabb68 — turboRunOf splits at `--` and parses a TurboRun, refusing (exit 2) a bare `run` and `--concurrency` or `--cwd` among turbo's own arguments, so turbo's width is the TURBO_CONCURRENCY its tasks get (turbo.test.ts 20 cases, 6/6 kills).

7. **Defect: `packages/devtools/src/tool-oxlint.ts` — `main` (silent fallback from `tsrs-lint` to `tsgolint`).**
   - **Why it matters:** Violates SKILL.md #2 (parse/resolve at the boundary), #3 (no fallbacks), the hard-cutover rule (*"one code path"*), and the performance-regression rule (*"a performance regression is a bug and blocks like a red"*).
     - The docstring commits to running type-aware rules exclusively in `tsrs-lint` (TypeScript 7.1.0-beta, 8–11 s) rather than `tsgolint` (TypeScript 7.0.2, 1,451 s — ~150× slower), relying solely on `oxlint`'s `try_find_tsgolint_executable` preferring `tsrs-lint` on `node_modules/.bin` ahead of `tsgolint`.
     - `main` does nothing to verify or pin `tsrs-lint`. If `tsrs-lint` is missing from the local `node_modules/.bin` (non-hoisted workspace package invocation, missing root dependency, broken install) or overridden by a stray `OXC_TSGOLINT_PATH`, `oxlint` silently falls back to `tsgolint` — linting against an older TypeScript checker than `tool-typecheck` at ~150× latency with zero diagnostic or refusal. Because type-aware mode can be enabled inside `oxlint.config.ts` without a `--type-aware` CLI flag, this cannot be gated on CLI flags.
   - **Concrete change:** Resolve the repository root's `node_modules/.bin/tsrs-lint` unconditionally at the boundary in `tool-oxlint.ts` (failing fast with a typed error via `failureFrom` if missing or non-executable) and pass the resolved executable path explicitly in the spawned `oxlint` environment (`OXC_TSGOLINT_PATH: tsrsLintPath`) via `toolRun`:
     ```ts
     const main = Effect.gen(function* () {
     	const stdio = yield* Stdio.Stdio
     	const args = yield* stdio.args
     	const tsrsLint = yield* resolveTsrsLint(process.cwd())
     	return yield* toolRun(TOOLS.oxlint, args, Option.some({ OXC_TSGOLINT_PATH: tsrsLint }))
     })
     ```
   - **Deletes & bugs made impossible:** Deletes the implicit reliance on `oxlint`'s ambient binary search order. Makes silent fallback to `tsgolint`, checker-version skew against `tool-typecheck`, and the 150× lint slowdown impossible.

> **Verdict: REJECTED**. Harmless: main (tool-oxlint.ts:15-18) only forwards to oxlint, and oxlint-tsgolint is no dependency of any package in the tree, only oxlint's optional peer (pnpm-lock.yaml:1646-1651), while tsgo-components refuses a repository with no tsrs installed (workspace/tsgo-components.ts:13-14). So a missing tsrs-lint makes oxlint's type-aware run fail loudly for want of any linter binary rather than fall back silently; pinning the path through an environment variable would add a second channel for what the install already decides. At `vendor/toolchain/packages/devtools/src/tool-oxlint.ts:15`.

> **Status:** fixed efabb68 — taken despite the verdict, so oxlint lints with the root's tsrs whatever directory it runs in: a Tool carries an environment, oxlint's sets OXLINT_TSGOLINT_PATH to <root>/node_modules/.bin/tsrs-lint, and a root without it fails exit 2 before oxlint starts (tool-oxlint.test.ts 8 cases, 3/3 kills).
