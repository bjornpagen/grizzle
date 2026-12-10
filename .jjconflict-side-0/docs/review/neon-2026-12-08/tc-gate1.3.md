# Neon review: the toolchain's gate: preset, workspace gate, tsconfigs, typecheck (call 3 of 3)

Call `tc-gate1.3`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `packages/devtools/src/workspace/core-lint.ts`
- `packages/devtools/src/workspace/test-system.ts`
- `packages/devtools/src/workspace/rules.ts`

## Findings (verbatim)

1. **Silent-rule detection in `packages/devtools/src/workspace/core-lint.ts` (`Rules`, `Stated`, `Resolved`, `turnedOn`, `atError`, `RESOLVED_PREFIXES`, `resolvedName`, `statedOn`, `coreFaults`, `judgedConfiguration`) collapses scopes, fails to merge `extends`, ignores path `extends`, treats `"allow"` as enabled, and omits oxlint's built-in plugin aliases.**
   - **Why it matters:** Six real bugs stem from representing layered, scoped lint rules as an unparsed `Record<string, unknown>` and pooling every scope into one flat `string[]`:
     - *False negative (scope collapse):* `judgedConfiguration` builds `resolvedRules` by concatenating top-level `resolved.rules` and all `resolved.overrides[*].rules`. If top-level enables `jsdoc/check-tag-names` without loading `jsdoc` (silent on every non-overridden file), and a single override loads `jsdoc` and configures that rule, `resolvedRules` contains the rule name and the gate misses the top-level silent rule completely. The same happens between two overrides where only one loads the plugin.
     - *False positive (`extends` overridden to `"off"`):* `statedOn` blindly unions `onIn(stated.rules)` with `statedOn(extended)` instead of merging `extends` left-to-right under `stated.rules`. When an extended config enables a non-core rule and the child config disables it with `"off"`, `oxlint --print-config` omits disabled rules from `resolved.rules`, yet `statedOn` still emits it and falsely reports an intentionally disabled rule as silent.
     - *False positive (`"allow"` + `unknown` rules):* `turnedOn` checks only `level !== "off" && level !== 0`, forgetting oxlint's native `"allow"` severity (even though `atError` right below knows `"deny"`). Disabling a rule with `"allow"`—or malformed `[]`/`null`/`undefined` entries admitted by `Schema.Unknown`—is treated as turned on and falsely reported as silent.
     - *False negative (path-based `extends` dropped):* `statedOn` returns `[]` for `typeof extended === "string"`, contradicting the file's own contract ("or in a configuration it extends"). In `.oxlintrc.json`/`.oxlintrc.jsonc` (where `extends` can only be file paths) and JS/TS configs using path `extends`, every silent rule in an extended file is missed.
     - *False positive & weak typing (`RESOLVED_PREFIXES`, unbranded rule names):* `RESOLVED_PREFIXES` maps only `eslint/`, `@typescript-eslint/`, and `jsx-a11y/`. Its comment falsely claims `jsx-a11y` is the only built-in plugin whose rule prefix differs from its plugin name—missing `react-perf/` → `react_perf/`, plus oxlint's built-in ESLint aliases (`react-hooks/` → `react/`, `@next/next/` → `nextjs/`, `n/` → `node/`, `import-x/` → `import/`, `deepscan/` → `oxc/`). Meanwhile, stated and resolved rule names are both unbranded `string`, and `coreFaults` looks up `core` rules without normalizing through `resolvedName` (violating SKILL #2, #4).
     - *Quadratic lookup:* `Arr.filter(statedOn(stated), (rule) => !Arr.contains(resolvedRules, rule))` performs linear scans over an undeduped array.
   - **Concrete change:**
     - Parse rule entries once at the Schema boundary into a closed `RuleLevel`, and brand canonicalized rule names:
       ```ts
       export type RuleLevel = "off" | "warn" | "error"
       export type ResolvedRuleName = string & Brand.Brand<"ResolvedRuleName">
       export type NormalizedRules = Readonly<Record<ResolvedRuleName, RuleLevel>>
       export type ScopedConfig = Readonly<{
         rules: NormalizedRules
         overrides: ReadonlyArray<Readonly<{ files: ReadonlyArray<string>; rules: NormalizedRules }>>
       }>
       ```
       Decode `"off" | "allow" | 0` → `"off"`, `"warn" | 1` → `"warn"`, `"error" | "deny" | 2` → `"error"` (alone or as `[level, ...options]`), and normalize every key through `resolvedName` (with the complete oxlint built-in prefix table) at parse time. Type `JudgedConfiguration.rules` as `NormalizedRules` and `coreFaults`'s `core` parameter as `ReadonlyArray<ResolvedRuleName>`.
     - Resolve `Stated` into a `ScopedConfig` by recursively reading path `extends` too (with visited-realpath cycle tracking), folding `extends` top-level `rules` left-to-right then applying own `rules` (last-wins on `ResolvedRuleName`), and concatenating `extends` overrides then own overrides in oxlint's order.
     - Compare scope-by-scope using `O(1)` `Record.has`:
       - Top-level silent rules: entries in `stated.rules` with `level !== "off"` absent from `resolved.rules` (never pooling overrides).
       - Per-override silent rules: for each override `i`, entries in `stated.overrides[i].rules` with `level !== "off"` absent from `resolved.overrides[i]?.rules`.
   - **Deletes & prevents:** Deletes `turnedOn`, `atError`, `Schema.Unknown` in `Rules` and `JudgedConfiguration`, flat `resolvedRules`, and `O(S * R)` `Arr.contains`. Makes `"allow"` misclassifications, `extends`-then-`"off"` false positives, cross-scope silent-rule masking, path-`extends` blind spots, and stated-vs-resolved name mixups unrepresentable.

> **Verdict: ADAPTED** (TOOLCHAIN, small, P3). Real as in tc-gate1-r3 #2: the union of resolved rules across scopes (workspace/core-lint.ts:311-314) masks a rule dropped at top level, turnedOn (core-lint.ts:137) treats `allow` as on, and RESOLVED_PREFIXES (core-lint.ts:149-153) lacks five of oxlint's aliases (n/ is not one; oxlint has no n plugin). Neon's claim that coreFaults needs name normalization is wrong (CORE_RULES are devtools/* names, preset.ts:602) and its quadratic lookup is harmless. One change covers it: per-scope comparison, an ordered extends merge, and the canonical alias table shared with the preset. At `vendor/toolchain/packages/devtools/src/workspace/core-lint.ts:137`.

> **Status:** fixed b04a94b — same change as tc-gate1-r3 #2: each scope compared with oxlint's own resolution of it, extends merged by oxlint, `allow` is off; no alias table is needed, since every name is oxlint's own (13 configurations, 11/11 kills).

2. **`packages/devtools/src/workspace/core-lint.ts` (`isLintConfiguration`, `STATED_PRINTER`, `judgedConfiguration`) crashes on `.oxlintrc.jsonc` via `JSON.parse`, wastes a Node subprocess on JSON/JSONC, and suffers from boolean blindness.**
   - **Why it matters:**
     - *Real bug:* `isLintConfiguration` explicitly accepts `.oxlintrc.jsonc` and `STATED_PRINTER` explicitly branches on `file.endsWith(".jsonc")`, then passes the file text to `JSON.parse(readFileSync(file, "utf8"))`—which throws `SyntaxError` on any comment or trailing comma, failing the gate on valid JSONC oxlint configs.
     - *Real bugs:* `isLintConfiguration` accepts empty-variant filenames like `oxlint..config.ts` (`parts = ["oxlint", "", "config", "ts"]`), and `STATED_PRINTER` crashes with `ERR_INVALID_ARG_TYPE` on `process.stdout.write(JSON.stringify(undefined))` when a JS/TS config has no `default` export.
     - *Representation & cost violation (SKILL #2, one implementation per concept):* `isLintConfiguration` parses the extension to distinguish JSON/JSONC from JS/TS modules, throws that classification away by returning `boolean`, and `STATED_PRINTER` re-checks `file.endsWith(".json") || file.endsWith(".jsonc")` inside a freshly spawned Node.js process even though `FileSystem` is already in `judgedConfiguration`'s Effect environment.
   - **Concrete change:**
     - Replace `isLintConfiguration(file: string): boolean` with a boundary parser returning a discriminated union (also requiring a non-empty variant when `parts.length === 4`):
       ```ts
       type LintConfigurationFile =
         | Readonly<{ kind: "jsonc"; file: string }>
         | Readonly<{ kind: "module"; file: string }>

       const parseLintConfiguration = (file: string): Option.Option<LintConfigurationFile> => ...
       ```
     - In `judgedConfiguration` (and recursive path-`extends` resolution), switch exhaustively on `config.kind`:
       - `"jsonc"`: read via `FileSystem.readFileString` and parse with the repository's shared JSONC parser (one implementation shared with `workspace/tsconfigs.ts`, zero child process).
       - `"module"`: run a minimal `MODULE_PRINTER` (no `node:fs`, no `.json`/`.jsonc` branch) that writes `"null"` when the default export is `undefined` so `Schema.decodeEffect(StatedText)` produces a clean `DevtoolFailure`.
   - **Deletes & prevents:** Deletes boolean `isLintConfiguration`, the duplicate `.json`/`.jsonc` branch and `node:fs` import in `STATED_PRINTER`, and Node process spawns for JSON/JSONC configs. Makes `.jsonc` `JSON.parse` crashes and `oxlint..config.ts` false matches impossible.

> **Verdict: ADAPTED** (TOOLCHAIN, small, P3). STATED_PRINTER (workspace/core-lint.ts:116-125) JSON.parses the file it prints, so an `.oxlintrc.jsonc` with comments throws a SyntaxError (reproduced) though oxlint reads it. The `oxlint..config.ts` spelling Neon cites is harmless, and a config with no default export already fails as a DevtoolFailure. Parse JSON/JSONC in process with a JSONC parser, keep the subprocess for TypeScript configs only, and replace isLintConfiguration's boolean with a discriminated config kind (part of the tc-gate1-r3 #2 change). At `vendor/toolchain/packages/devtools/src/workspace/core-lint.ts:116`.

> **Status:** fixed b04a94b — LintConfiguration is { kind: json | module }; JSON/JSONC is read by oxlint (and jsonc-parser for plugin locations), the Node subprocess and JSON.parse deleted.

3. **`packages/devtools/src/workspace/test-system.ts` (`Tree`, `readsText`, `stemIn`, `Manifest`, `scriptsOf`, `lineHolding`, `commandsOf`, `RULES`) scans `QUARANTINE` files as shell commands and silently skips unreadable/malformed manifests because `readsText` discards file kind and `Tree` decouples files from their text.**
   - **Why it matters:**
     - *Real bug (contradicts doc):* `readsText(path)` returns `true` for 5 distinct file roles (`package.json`, `lefthook.yml`/`.yaml`, `QUARANTINE`, `*.sh`, `vite.config.*`). `RULES["no-worker-flags"]` filters `readsText(path) && Option.isNone(stemIn(baseNameOf(path), VITE_STEMS))`, forgetting to exclude `QUARANTINE`. Every non-`#` line of the quarantine file is fed to `commandsOf`—contradicting `commandsOf`'s own doc comment ("a manifest's scripts, and every line of lefthook's configuration and of a shell script")—and scanned as a shell command.
     - *Real bugs (silent fallbacks, SKILL #3):* Because `Tree` exposes `(files: ReadonlyArray<string>, textOf: (path: string) => Option<string>)`, the invariant "`readsText(p) ⇒ textOf(p)` is `Some`" exists only in a comment; `no-vitest-config`, `no-plants`, and `no-worker-flags` all silently fall back to `false` / `[]` on `Option.none()`. Worse, `scriptsOf` uses `Schema.decodeUnknownOption(Manifest)` and silently returns `[]` on `None`, so a malformed `package.json` bypasses both `no-plants` and `no-worker-flags` with zero findings.
     - *Real bug (wrong line numbers):* `lineHolding(text, \`"${name}"\`)` searches `package.json` from line 1 rather than inside `"scripts"`, reporting wrong lines whenever a script name (e.g. `"plants"`, `"test"`) appears earlier in `"name"`, `"dependencies"`, `"description"`, or `"exports"`.
     - *Duplicate parsing & classification (SKILL #2):* `baseNameOf(path) === "package.json"` is checked in 3 places (`readsText`, `commandsOf`, `no-plants`), `stemIn(name, VITE_STEMS)` in 3 places (`readsText`, `no-vitest-config`, `no-worker-flags`), `stemIn`'s `Option<string>` payload is discarded at every call site, and every `package.json` is JSON-decoded twice (once in `no-plants`, once in `no-worker-flags`).
   - **Concrete change:**
     - Replace boolean `readsText` with one boundary classifier, and make `Snapshot` / `Tree` carry classified files with their text (and parsed scripts, failing at the boundary on malformed `package.json` instead of `decodeUnknownOption` → `[]`):
       ```ts
       export type ReadableFileKind = "manifest" | "lefthook" | "shell" | "vite-config" | "quarantine"
       export const readableFileKind = (path: string): Option.Option<ReadableFileKind> => ...

       export type LoadedFile =
         | Readonly<{ kind: "manifest"; path: string; scripts: ReadonlyArray<Script> }>
         | Readonly<{ kind: "lefthook"; path: string; text: string }>
         | Readonly<{ kind: "shell"; path: string; text: string }>
         | Readonly<{ kind: "vite-config"; path: string; text: string }>
         | Readonly<{ kind: "quarantine"; path: string; text: string }>
         | Readonly<{ kind: "other"; path: string }>
       ```
       Also make `Tree` hold `current: Snapshot` (matching `parent: Option.Option<Snapshot>` and `quarantineFindings`'s input) instead of intersecting `Snapshot & { ... }` and re-wrapping `{ current: tree }`.
     - Narrow `commandsOf` to take only `Extract<LoadedFile, { kind: "manifest" | "lefthook" | "shell" }>` with an exhaustive `switch (file.kind)` ending in `never`.
     - Compute script line numbers by searching only lines after the `"scripts"` property line for `"${name}":` (trimmed), falling back to the `"scripts"` line if single-line.
   - **Deletes & prevents:** Deletes `readsText`'s boolean blindness, `stemIn`'s unused `Option<string>`, all three `tree.textOf` `Option.none()` silent fallbacks, `decodeManifest`'s silent swallow, duplicate `package.json` decoding, and 5 redundant filename re-checks. Makes passing `quarantine` or `vite-config` to `commandsOf`—or running checks on a readable file whose text was never loaded—a compile error.

> **Verdict: ADAPTED** (TOOLCHAIN, small, P4). The QUARANTINE file is fed through the no-worker-flags command scan (workspace/test-system.ts:63-73, 291), scriptsOf turns an undecodable package.json into no scripts (test-system.ts:122, 141-142), and lineHolding searches from line 1 (test-system.ts:146). The textOf fallbacks Neon lists are dead by construction, since workspace-gate.ts:131-136 loads every readsText file. Classify each file once into a kind that carries its text, fail on an undecodable manifest, and drop the quarantine kind with the deletion in tc-gate2.4 #1. At `vendor/toolchain/packages/devtools/src/workspace/test-system.ts:141`.

> **Status:** fixed d325748 — each file classified once by its name, carrying its parsed content: a manifest read as a JSON tree (jsonTreeOf), a malformed one fails the gate, each script's line from its key's offset; the quarantine kind is gone with tc-gate2.4 #1.

4. **`packages/devtools/src/workspace/test-system.ts` (`WORKER_FLAGS`, `linesOf`, `wordsOf`, `isWorkerFlag`) is trivially bypassed by kebab-case Vitest flags, shell/YAML delimiters, and CRLF line endings.**
   - **Why it matters:**
     - *Kebab-case bypass:* `WORKER_FLAGS` mixes kebab-case (`--no-file-parallelism`) and camelCase (`--maxWorkers`, `--minWorkers`, `--fileParallelism`, `--runInBand`, `--singleThread`, `--singleFork`). Vitest's CLI accepts kebab-case for all of these (`--max-workers=1`, `--min-workers=1`, `--file-parallelism=false`, `--no-fileParallelism`, `--run-in-band`, `--single-thread`, `--single-fork`), and every one of them sails past `no-worker-flags`.
     - *Delimiter & CRLF bypass:* `linesOf` splits on `"\n"` leaving `"\r"` attached to the last token on CRLF lines, and `wordsOf` splits only on `" "`, `"\t"`, `'"'`, `"'"`, and ``"`"``. Flags adjacent to shell or YAML punctuation (`vitest --runInBand;`, `(vitest --runInBand)`, `vitest --runInBand&&true`, `["vitest", "--runInBand"]`) or CRLF (`--runInBand\r`) produce tokens like `"--runInBand;"` or `"--runInBand\r"` and evade detection.
     - *Wasted allocation:* `wordsOf` explodes every line into a single-character string array (`Str.split("")(line)`), maps it, rejoins it, splits on `" "`, and then splits every token on `"="`.
   - **Concrete change:**
     - Canonicalize `--`-prefixed flag names once (strip `-` after `--` and lowercase) and derive `CANONICAL_WORKER_FLAGS` / `CANONICAL_WORKER_PREFIXES` from `WORKER_FLAGS` / `WORKER_FLAG_PREFIXES` at module scope:
       ```ts
       const canonicalFlag = (word: string): Option.Option<string> =>
         Str.startsWith("--")(word)
           ? Option.some(Str.replaceAll("-", "")(Str.toLowerCase(Str.slice(2)(word))))
           : Option.none()
       ```
     - Strip trailing `"\r"` in `linesOf`, and rewrite `wordsOf` as a single-pass delimiter scanner (no raw regex, respecting `no-raw-regexp`) splitting on whitespace (`" "`, `"\t"`, `"\r"`), quotes (`'"'`, `"'"`, ``"`"``), and shell/YAML structural delimiters (`";"`, `"|"`, `"&"`, `"("`, `")"`, `"["`, `"]"`, `","`), taking the slice before `"="`.
   - **Deletes & prevents:** Eliminates camelCase/kebab-case spelling drift in `WORKER_FLAGS` (one canonical form catches every casing/hyphenation variant), deletes the per-character array/rejoin pass, and closes delimiter and CRLF evasions.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P3). WORKER_FLAGS (workspace/test-system.ts:37-47) holds camelCase spellings only and isWorkerFlag (test-system.ts:113-115) compares whole words, while wordsOf (test-system.ts:96) splits only at spaces, tabs and quotes and linesOf (test-system.ts:91-92) only at \n; so `--max-workers=2`, `--runInBand;`, `--maxWorkers&&...` and a CRLF line's trailing `\r` all pass. Normalize flags (kebab to camel, value stripped), tokenize at shell and YAML delimiters, and split lines at /\r?\n/, as Neon proposes. At `vendor/toolchain/packages/devtools/src/workspace/test-system.ts:37`.

> **Status:** fixed d325748 — flags canonicalized (hyphens dropped, lowercased) and read by a single-pass word scanner that ends a word at white space, quotes, a shell's or YAML's punctuation and \r (31/31 kills).

5. **`packages/devtools/src/workspace/core-lint.ts` (`judgedConfiguration`, `repositoryCoreLintFindings`) silently turns `PLUGIN_MODULE` resolution failures into `undefined` and falsely rejects package-name `jsPlugins`.**
   - **Why it matters:**
     - *Silent fallback masking toolchain breakage (SKILL #3):* `realOf` turns any `fs.realPath` error into `undefined` via `Effect.option` → `Option.getOrUndefined`. When `PLUGIN_MODULE` fails `fs.realPath` (missing build artifact or bad path), `plugin` silently becomes `undefined`, `loadsPlugin` silently becomes `false`, and the gate blames every repository oxlint config for "loads no dev tools plugin" instead of failing with `DevtoolFailure`.
     - *False refusal on bare package specifiers:* `PluginEntry`'s doc comment states a JS plugin is "the plugin's path or package name", yet `judgedConfiguration` maps any specifier not starting with `"."` or absolute to `Effect.undefined`. A config loading `@bjornpagen/devtools/oxlint-plugin` by package name is falsely reported as loading no dev tools plugin even though oxlint resolves and runs it—contradicting "as oxlint resolves it".
     - *`Option`→`undefined` bridge & repeated I/O (SKILL #1):* `realOf` + `Effect.undefined` + `plugin !== undefined` bridges Effect `Option` back to `undefined` (violating the repo's `no-option-bridge` standard), and `fs.realPath(PLUGIN_MODULE)` runs redundantly per configuration file.
   - **Concrete change:**
     - Resolve `PLUGIN_MODULE` via `fs.realPath(PLUGIN_MODULE).pipe(Effect.mapError(failureFrom(\`dev tools plugin module ${PLUGIN_MODULE} could not be resolved\`)))` (once in `repositoryCoreLintFindings`, failing with `DevtoolFailure` if absent) so `plugin` is always a `string`, never `undefined`.
     - Resolve each `jsPlugins` specifier to an `Option.Option<string>`: relative/absolute specifiers via `path.resolve(path.dirname(absolute), specifier)`, bare package specifiers via `Effect.try(() => createRequire(absolute).resolve(specifier))` (no `try/catch`, respecting `no-try`), then `fs.realPath` into `Option`. Compute `loadsPlugin` as `Arr.contains(Arr.getSomes(loaded), plugin)`.
   - **Deletes & prevents:** Deletes `realOf`'s `Option.getOrUndefined` bridge, `Effect.undefined`, and `plugin !== undefined`. Prevents a broken toolchain installation from producing bogus config findings and eliminates false refusals on package-specifier `jsPlugins`.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P4). realOf (workspace/core-lint.ts:286-287) maps a realPath failure to undefined through Effect.option, so an unresolvable PLUGIN_MODULE silently disables the plugin comparison, and a jsPlugins entry written as a package name becomes Effect.undefined (core-lint.ts:289-295) and is refused as not the plugin. Resolve PLUGIN_MODULE once, failing as a DevtoolFailure, and resolve package-name entries through module resolution. At `vendor/toolchain/packages/devtools/src/workspace/core-lint.ts:286`.

> **Status:** fixed b04a94b — devToolsPlugin resolves PLUGIN_MODULE once, failing as a DevtoolFailure; a package-name or # entry is resolved with createRequire from the configuration that names it.

6. **`packages/devtools/src/workspace/rules.ts` (`WORKSPACE_RULES`, `Paths`, `Exceptions`, `EffectFree`) keeps `WORKSPACE_RULES` private (forcing bare rule-ID strings in checks like `core-lint.ts`) and leaves path invariants only in JSDoc comments.**
   - **Why it matters:**
     - *No single owner for workspace rule IDs (SKILL #5):* `TEST_SYSTEM_RULES` is exported as `TestSystemRule`, but `WORKSPACE_RULES` is unexported (`const`) and non-exemptable rules aren't in the roster at all (`core-lint.ts` defines a bare `const CORE_LINT = "core-lint"`). Because workspace checks cannot type their `Finding.rule` from `rules.ts`, any typo or rename between a check's emitted rule ID and `WORKSPACE_RULES` compiles cleanly while silently breaking `toolchain.config.ts` exceptions.
     - *Unparsed boundary strings (SKILL #1, #2, #4):*
       - `EffectFree = Schema.Array(Schema.String)` does not enforce its own doc comment (`by repository-relative directory without a trailing "/"`): it silently accepts `""`, `"packages/plain/"` (trailing slash!), `"/abs/path"`, `"./packages/plain"`, and `"../outside"`, causing silent downstream path mismatches.
       - `Paths = Schema.Array(Schema.String)` does not enforce its own doc comment (`Repository-relative paths: one ending in "/" names a directory... any other one file`): `Exceptions` accepts `files: []`, `""`, `"/"`, `"/abs"`, `"./foo.ts"`, `"../foo.ts"`, and forces every consumer to re-check `Str.endsWith("/")` instead of matching a sum type.
   - **Concrete change:**
     - Export both `EXEMPTABLE_WORKSPACE_RULES` (currently `WORKSPACE_RULES`, used by `Exceptions`) and `MANDATORY_WORKSPACE_RULES` (including `"core-lint"` and the other non-exemptable workspace gate rules) from `rules.ts`, deriving `ExemptableWorkspaceRule` and `WorkspaceRule`. Delete `const CORE_LINT = "core-lint"` in `core-lint.ts` (and bare rule-ID literals in the other workspace checks) in favor of the exported roster.
     - Parse repository-relative paths once at the Schema boundary into branded/structured types sharing one validator (rejecting empty strings, leading `"/"` or `"./"`, `"\\"`, `"//"`, `"."` and `".."` segments):
       ```ts
       export type RepoRelativeDirectory = string & Brand.Brand<"RepoRelativeDirectory">
       export type RepoRelativeFile = string & Brand.Brand<"RepoRelativeFile">
       export type ExceptionTarget =
         | Readonly<{ kind: "directory"; directory: RepoRelativeDirectory }>
         | Readonly<{ kind: "file"; file: RepoRelativeFile }>

       export const Exceptions = Schema.Array(
         Schema.Struct({
           rule: Schema.Literals(EXEMPTABLE_WORKSPACE_RULES),
           files: Schema.NonEmptyArray(ExceptionTarget)
         })
       )
       export const EffectFree = Schema.Array(RepoRelativeDirectorySchema)
       ```
       Decode a trailing `"/"` in `ExceptionTarget` by stripping `"/"` into `{ kind: "directory", directory }` (rejecting bare `"/"`), and everything else into `{ kind: "file", file }`.
   - **Deletes & prevents:** Deletes bare rule-ID literals across workspace checks, downstream `Str.endsWith("/")` branching, and empty-`files` exceptions. Makes rule-ID drift between checks and `Exceptions`, trailing slashes in `effectFree`, leading `./`/absolute paths, and empty exception rules unrepresentable.

> **Verdict: ADAPTED** (TOOLCHAIN, small, P4). WORKSPACE_RULES is module-private (workspace/rules.ts:25) and checks name their findings with bare strings such as "core-lint" (workspace/core-lint.ts:35) while Finding.rule is a plain string. Export the roster and type each check's rule id from it so a misspelled id fails the typecheck. Branded path types are unnecessary: effect-free-packages (tsconfigs.ts listedFindings) and dead-paths already refuse a bad path at the gate. At `vendor/toolchain/packages/devtools/src/workspace/rules.ts:25`.

> **Status:** fixed bd9e715 — the workspace rules are two exported rosters (workspace/rules.ts EXEMPTABLE_WORKSPACE_RULES, MANDATORY_WORKSPACE_RULES) and every check returns WorkspaceFinding<its rule>, so a misspelled or another check's id fails the typecheck (13 of 13 witnesses); the bare rule-id constants deleted, turbo-pnpm-verified made exemptable, the gate filters every finding through the exceptions once; branded paths left out, as the verdict says.

7. **`packages/devtools/src/workspace/test-system.ts` (`isVitestBlock`) uses line-prefix and substring heuristics that both miss valid Vite `test` blocks and false-positive on comments and plugin options.**
   - **Why it matters:**
     - *False negatives (bypass):* `isVitestBlock` checks `Str.includes("vitest")(text)` or a trimmed line starting with `"test:"` or `"test :"`. A single-line Vite config (`export default defineConfig({ test: { globals: true } })`), quoted keys (`"test": { ... }`, `'test': { ... }`), tabbed colons (`test\t:`), or ES6 shorthand (`const test = { ... }; export default defineConfig({ test })`) all return `false` and bypass `no-vitest-config`.
     - *False positives:* Any comment mentioning `"vitest"` triggers `Str.includes("vitest")(text)`, and any nested Rollup/Vite plugin option named `test:` (e.g. `{ test: /\.svg$/ }`) triggers `Str.startsWith("test:")(trimmed)`.
   - **Concrete change:**
     - Replace `isVitestBlock`'s substring/line-prefix scan with an AST check over the `vite.config.*` source (using the JS/TS parser already in the devtools toolchain): flag a config iff it has an import/triple-slash reference targeting `"vitest"` / `"vitest/..."`, or its default-exported config object (directly or as the argument/return object of `defineConfig(...)`) contains a top-level property named `"test"` (covering identifier, string literal, and shorthand properties regardless of formatting).
   - **Deletes & prevents:** Deletes the `Str.includes("vitest")` and `Str.startsWith("test:")` / `Str.startsWith("test :")` line heuristics, closing single-line/quoted/shorthand bypasses while eliminating false positives from comments and nested plugin `test:` properties.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P4). isVitestBlock (workspace/test-system.ts:158-163) calls a Vite config Vitest's if its text contains "vitest" anywhere (a comment, a plugin's name) or a trimmed line starts with `test:`, so `defineConfig({ plugins, test: {...} })` on one line or a quoted `"test": {` key is missed while a comment matches. Parse the config with the TypeScript AST and look for a `test` property of the exported configuration object, as Neon proposes. At `vendor/toolchain/packages/devtools/src/workspace/test-system.ts:158`.

> **Status:** fixed d325748 — a Vite configuration is parsed with TypeScript's native AST (syntaxOf): Vitest's where it imports, re-exports or references Vitest, or holds a top-level `test` member of the configuration it exports.
