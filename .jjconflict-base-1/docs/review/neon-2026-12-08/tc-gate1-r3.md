# Neon review: the toolchain's gate: preset, workspace gate, tsconfigs, typecheck

Call `tc-gate1-r3`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer cut off at the output limit (finish_reason length); the findings below are those it wrote before the cut.

## Scope

- `packages/devtools/src/preset.ts`
- `packages/devtools/src/workspace-gate.ts`
- `packages/devtools/src/workspace/tsconfigs.ts`
- `packages/devtools/src/tool-typecheck.ts`
- `packages/devtools/src/workspace/core-lint.ts`
- `packages/devtools/src/workspace/test-system.ts`
- `packages/devtools/src/workspace/rules.ts`

## Findings (verbatim)

1. **`packages/devtools/src/preset.ts` (`StandardRule`, `RejectsNoStandardRule`, `ActiveRules`) and `packages/devtools/src/workspace/core-lint.ts` (`RESOLVED_PREFIXES`): oxlint rule-alias bypass lets `toolchain.config.ts` silently disable standard, listed, testing, and Tailwind rules.**
   - **Why it matters:** `standard()` spreads `...off` (built from `toolchain.rejected.rules`) *last* in every rule map, relying on `RejectsNoStandardRule<T>` to refuse rejecting any standard rule at compile time. `StandardRule` only contains exact keys of `GENERIC_RULES`, `EFFECT_FREE_BANS`, `ListedRule`, and `devtools/*`, with two real holes:
     1. It omits oxlint's alternate rule spellings (`no-restricted-imports`, `typescript/no-restricted-imports`, `@typescript-eslint/no-restricted-imports`, `no-shadow`, `@typescript-eslint/no-explicit-any`, `jsx_a11y/anchor-ambiguous-text`, `no-console`, `no-unassigned-import`). Putting `"no-restricted-imports": "reason"` in `toolchain.rejected.rules` typechecks cleanly and emits `"no-restricted-imports": "off"` after `"eslint/no-restricted-imports": ["error", ...]` in every block — silently disabling the `zod` ban, relative-import ban, Effect metrics ban, and every repository restriction. `ActiveRules<Rejected>` has the same alias gap for `Rejected` rules.
     2. `StandardRule` completely omits `@bjornpagen/testing/oxlint`'s standard rules (`EVERY_FILE_RULES`, `TEST_RULES`, `MODULE_RULES`, `CLOCK_RULES`) and Tailwind class rules (`TAILWIND_PLUGIN`), so `toolchain.rejected.rules` can silently turn off every testing-library and Tailwind rule.
     3. Meanwhile `core-lint.ts`'s `RESOLVED_PREFIXES` maintains a second, incomplete copy of oxlint's prefix-alias mapping (covering only `eslint/`, `@typescript-eslint/`, and `jsx-a11y/`, missing `react-hooks/`, `@next/next/`, `n/`, `import-x/`, `react-perf/`).
   - **Concrete change:** Create one canonical oxlint rule-prefix table (shared by `preset.ts` and `core-lint.ts`, e.g. `src/oxlint/canonical.ts`):
     ```ts
     export const RULE_PREFIX_ALIASES = [
       ["eslint/", ""],
       ["@typescript-eslint/", "typescript/"],
       ["jsx-a11y/", "jsx_a11y/"],
       ["react-hooks/", "react/"],
       ["@next/next/", "nextjs/"],
       ["n/", "node/"],
       ["import-x/", "import/"],
       ["react-perf/", "react_perf/"]
     ] as const

     export type RuleSpellings<R extends string> =
       | R
       | (R extends `eslint/${infer N}` ? N | `typescript/${N}` | `@typescript-eslint/${N}` : never)
       | (R extends `typescript/${infer N}` ? `@typescript-eslint/${N}` : never)
       | (R extends `jsx-a11y/${infer N}` ? `jsx_a11y/${N}` : never)
       | (R extends `import/${infer N}` ? N | `import-x/${N}` : never)
       | (R extends `node/${infer N}` ? `n/${N}` : never)
       | (R extends `react/${infer N}` ? `react-hooks/${N}` : never)
       | (R extends `nextjs/${infer N}` ? `@next/next/${N}` : never)
     ```
     Extend `StandardRule` in `preset.ts` to include `keyof typeof EVERY_FILE_RULES | keyof typeof TEST_RULES | keyof typeof MODULE_RULES | keyof typeof CLOCK_RULES | `${typeof TAILWIND_PLUGIN}/${ClassPluginRule}`` (using the exact plugin rule ids from `#style/classes.ts`), then check `RejectedStandard<T>` against `RuleSpellings<StandardRule> | `${string}${ListedName}`` and type `ActiveRules<Rejected>` with `Partial<Record<RuleSpellings<Rejected>, never>>`.
   - **What it deletes & makes impossible:** Deletes the duplicate `RESOLVED_PREFIXES` table in `core-lint.ts`. Makes silently disabling any standard, listed, testing, or Tailwind rule through an alias spelling or omitted plugin rule a compile error.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P2). StandardRule (preset.ts:682-695) knows only canonical spellings, so a `rejected` entry written with an oxlint alias prefix (import-x/, react-hooks/, react-perf/, @next/next/, deepscan/) passes RejectsNoStandardRule, and the testing sets (EVERY_FILE/TEST/MODULE/CLOCK_RULES) and Tailwind class rules are not in the roster at all; the `...off` spread comes last in each composed block (preset.ts:849, 891, 1002, 1016), so the rejection wins. oxlint 1.94 --print-config confirms it resolves each of those aliases to the canonical plugin, and RESOLVED_PREFIXES (workspace/core-lint.ts:149-153) lacks them too. Neon's change is right: one canonical prefix table shared by preset and core-lint, every rejected name normalized through it, and the testing and Tailwind rules in the roster. At `vendor/toolchain/packages/devtools/src/preset.ts:682`.

> **Status:** fixed 25189b5 and b04a94b — every rule name the preset admits is a built-in rule's canonical name, by type (25189b5: an alias prefix or a respelling is a type error, a plugin rule such as testing/ or better-tailwindcss/ is not rejectable, so no rejection's `off` silences a preset rule); core-lint's RESOLVED_PREFIXES deleted, every name now oxlint's own from --print-config (b04a94b).

2. **`packages/devtools/src/workspace/core-lint.ts` (`judgedConfiguration`, `statedOn`, `STATED_PRINTER`, `turnedOn`, `realOf`, `coreFaults`): cross-scope flattening masks silent rules, `extends` ignores precedence and file paths, `.oxlintrc.jsonc` crashes `JSON.parse`, and IO is tangled with pure checks.**
   - **Why it matters:** Five real defects stem from collapsing scoped configurations into one flat rule bag and conflating IO with judgment:
     1. `resolvedRules` unions top-level `resolved.rules` and all `resolved.overrides[].rules`. Because `preset.ts` loads `"vitest"` with `categories: { correctness: "error" }` inside the `TEST_SCOPE` override, every `vitest/*` correctness rule appears in `resolved.overrides`. Turning on any such rule at top-level `rules` (or in a non-test override without `"vitest"`) is silently dropped by oxlint and completely missed by `core-lint`. The same masking happens for any plugin loaded in any single override.
     2. `statedOn` blindly unions `extends` and child `rules` without override precedence (a child disabling a rule enabled in `extends` still reports it as turned on), and silently skips string-path `extends` (`typeof extended === "string" ? []`).
     3. `isLintConfiguration` accepts `.oxlintrc.jsonc`, yet `STATED_PRINTER` parses `.jsonc` with `JSON.parse`, crashing on valid JSONC comments or trailing commas.
     4. `turnedOn` treats `"allow"` (oxlint's own "off" spelling) and `[]` as turned on (`level !== "off" && level !== 0`).
     5. `realOf(PLUGIN_MODULE)` swallows `fs.realPath` errors into `undefined` and re-runs once per config, turning a broken devtools install into a misleading `"loads no dev tools plugin"` finding on every config; and `oxlint --print-config` and `node STATED_PRINTER` execute sequentially even though they have no data dependency on each other.
   - **Concrete change:**
     - Split `judgedConfiguration` into a pure boundary loader `loadConfiguration` returning parsed scopes:
       ```ts
       export type LoadedConfiguration = Readonly<{
         file: string
         loadsPlugin: boolean
         resolved: Readonly<{ rules: RuleSet; overrides: ReadonlyArray<RuleSet> }>
         stated: Readonly<{ rules: Readonly<Record<string, RuleSeverity>>; overrides: ReadonlyArray<Readonly<Record<string, RuleSeverity>>> }>
       }>
       ```
     - Parse oxlint rule entries once via a single shared `ruleSeverityOf(entry: unknown): Option<"off" | "warn" | "error">` (handling scalar and `[level, ...]` forms for `"off" | "allow" | 0`, `"warn" | 1`, `"error" | "deny" | 2`, and rejecting `[]`), shared with `workspace-gate.ts` (`shapeExemptions`).
     - Resolve `PLUGIN_MODULE` once in `repositoryCoreLintFindings` with `DevtoolFailure` on error (never `Option`).
     - Read `.json`/`.jsonc` in-process (stripping JSONC comments/trailing commas) without spawning Node; for `.ts`/`.mts`/`.js`/`.mjs`, spawn `oxlint --print-config` and `node` concurrently via `Effect.all(..., { concurrency: "unbounded" })`. Follow string `extends` paths recursively (with cycle detection) and merge extended top-level `rules` in order before own `rules` so child overrides parent.
     - Move `silent` computation into pure `coreFaults(config, core)`: check top-level stated `"warn" | "error"` rules against top-level `resolved.rules`, and each flattened override's stated rules against its corresponding `resolved.overrides[i]` (never the cross-scope union).
   - **What it deletes & makes impossible:** Deletes `turnedOn`, `atError`, the Node subprocess for JSON/JSONC configs, and the sequential wait between `oxlint` and `node`. Makes cross-scope silent-rule masking, `.oxlintrc.jsonc` crashes, swallowed `PLUGIN_MODULE` failures, and `extends`-override false positives impossible, while making all `silent` logic directly testable without subprocesses.

> **Verdict: ADAPTED** (TOOLCHAIN, small, P3). judgedConfiguration unions every scope's resolved rules (workspace/core-lint.ts:311-314), so a rule oxlint drops at top level for want of its plugin but keeps in an override that loads the plugin is masked (reproduced with oxlint 1.94); turnedOn (core-lint.ts:137) counts `allow` as on, STATED_PRINTER JSON.parses an `.oxlintrc.jsonc` with comments and throws (core-lint.ts:116-125), and realOf swallows a PLUGIN_MODULE failure (core-lint.ts:286-287). Rather than Neon's wholesale split of IO from pure checks, make the targeted cutover: compare per scope (top level against top level, each override against its own resolved override), merge `extends` in order with the child last, parse JSON/JSONC in process with a JSONC parser, and resolve PLUGIN_MODULE once, failing as a DevtoolFailure. Same change as tc-gate1.3 #1, #2 and #5. At `vendor/toolchain/packages/devtools/src/workspace/core-lint.ts:311`.

> **Status:** fixed b04a94b — oxlint is the one resolver: each scope's resolution (top level against top level, each override against its own) is compared with the configuration's stated one (every built-in plugin on, categories off), extends merged by oxlint, `allow` is off, JSON/JSONC read by oxlint, PLUGIN_MODULE resolved once as a DevtoolFailure (13 configurations, 11/11 kills).

3. **`packages/devtools/src/workspace/tsconfigs.ts` (`workspaceTsconfigs`, `workspaceFindings`, `readTsconfig`): secondary `tsconfig.*.json` files are completely ungated, and `tsconfig.json` files are re-read up to `N + 3` times.**
   - **Why it matters:** `workspaceTsconfigs` only inspects `${root}/tsconfig.json` and `${leaf}/tsconfig.json`, even though `tool-typecheck.ts` explicitly supports multi-program packages (`-p tsconfig.browser.json -p tsconfig.test.json`) and `CONTRIBUTING.md` / `workspace-gate.ts` state that `rejected-diagnostics` holds *every* tsconfig. Any `tsconfig.<variant>.json` can turn off every Effect diagnostic, declare its own plugins, or drop inheritance of the root Effect plugin block with zero findings. Meanwhile, `readTsconfig` re-reads and re-parses `root/tsconfig.json` in `standardFindings`, `rootBlockFindings`, once per package in `pluginBlockOf`, and again in `rootIncludeOf`, and reads every package's `tsconfig.json` three times. Also, `tsconfig.effect-free.json` (`EFFECT_FREE_BASE`) is never verified to stay free of the Effect plugin.
   - **Concrete change:** Pass `files` (already fetched by `gitFilesUnder` in `workspace-gate.ts`) into `tsconfigFindings` (matching `core-lint.ts`). Discover every non-vendored, non-fixture `tsconfig.json` and `tsconfig.*.json` in the repository, classifying the two shipped bases (`TSCONFIG_BASE`, `EFFECT_FREE_BASE`) explicitly:
     - Verify `EFFECT_FREE_BASE` carries no Effect plugin (`pluginBlockOf` resolves to no `EFFECT_PLUGIN`).
     - Hold every other own tsconfig (root, package `tsconfig.json`, and every `tsconfig.*.json`) to `rejected-diagnostics`, `effect-plugin-block`, and `effect-free-packages` (resolving whether its package is `effectFree`).
     - Decode each tsconfig once

> **Verdict: ADAPTED** (TOOLCHAIN, small, P3). workspaceTsconfigs (workspace/tsconfigs.ts:99-107) gathers only the root and each package's tsconfig.json, so tracked variants such as grizzle's packages/grizzle/tsconfig.dom.json and packages/text/tsconfig.floor.json are never gated. Gate every tracked tsconfig*.json through the same per-file checks. The EFFECT_FREE_BASE property is already enforced transitively by packageFindings' carriesEffect walk (tsconfigs.ts:519), and re-reading a handful of small files is harmless, so no read cache is needed. At `vendor/toolchain/packages/devtools/src/workspace/tsconfigs.ts:99`.

> **Status:** fixed ceee135 — every tsconfig.<name>.json at the root or a package root is gated: it declares no plugins of its own, every extends must exist, a package variant takes its plugins from the root tsconfig.json or none when effectFree lists it, EFFECT_FREE_BASE checked plugin-free; each tsconfig read once as JSONC (shared/jsonc.ts jsoncValueOf, jsonc-parser 3.3.1 in the catalog).
