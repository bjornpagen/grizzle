# Neon review: the toolchain's gate: preset, workspace gate, tsconfigs, typecheck (call 2 of 3)

Call `tc-gate1.2`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer cut off at the output limit (finish_reason length); the findings below are those it wrote before the cut.

## Scope

- `packages/devtools/src/workspace-gate.ts`
- `packages/devtools/src/workspace/tsconfigs.ts`
- `packages/devtools/src/tool-typecheck.ts`

## Findings (verbatim)

1. **`packages/devtools/src/workspace/tsconfigs.ts` — `comparable`, `installedRoster`, `rosterFindings` silently pass misspelled and kebab-case Effect diagnostic names and emit an impossible suggestion.**
   - **Why it matters:** `comparable` strips all hyphens and lowercases both sides (`Str.replaceAll("-", "")(Str.toLowerCase(name))`), while `@effect/language-service` looks up `diagnosticSeverity` keys in `tsconfig.json` by exact case-sensitive camelCase (e.g. `floatingEffect`). Worse, `rosterFindings` prints the raw kebab-case name from `installedRoster` (`floating-effect`) in its diagnostic message. If a developer pastes `floating-effect`, or typos `floatingeffect` / `FloatingEffect`, into `tsconfig.base.json` and `tsconfig.json`, both `rosterFindings` and `standardFindings` pass while `@effect/tsgo` silently ignores the key and stops enforcing the diagnostic. In addition, the suggestion on missing diagnostics tells the user to `"reject it in toolchain.config.ts's rejected.diagnostics"`, which contradicts the code: `rosterFindings` checks `tsconfig.base.json`, not `toolchain.config.ts`, so adding it to `rejected.diagnostics` neither satisfies `rosterFindings` nor works with `standardFindings` (see

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P3). comparable (workspace/tsconfigs.ts:182) lowercases and strips hyphens before matching the installed roster, so a misspelled or kebab-cased diagnostic in the shared base (tsconfig.base.json, camelCase keys) passes, while repository tsconfigs are compared exactly against the base (tsconfigs.ts:157). The suggestion at tsconfigs.ts:264 says to reject the name in toolchain.config.ts, which cannot apply to the shared base (it should be listed at error or in DROPPED_DIAGNOSTICS). Compare exact names after a precise kebab-to-camel conversion and correct the suggestion. At `vendor/toolchain/packages/devtools/src/workspace/tsconfigs.ts:182`.

> **Status:** fixed ceee135 — `comparable` deleted: the roster is compared exactly with @effect/tsgo's schema.json names, a respelling gets 'Spell it <exact>', and a missing diagnostic's suggestion points at the shared base or DROPPED_DIAGNOSTICS.
