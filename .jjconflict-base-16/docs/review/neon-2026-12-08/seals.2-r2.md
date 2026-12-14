# Neon review: isolation: seals and the isolation facts of programs, with their contract (call 2 of 2)

Call `seals.2-r2`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer cut off at the output limit (finish_reason length); the findings below are those it wrote before the cut.

## Scope

- `packages/engine/src/program/isolation/input.ts (with line numbers)`

## Findings (verbatim)

*(Note: only `packages/engine/src/program/isolation/input.ts` was attached for this call; every finding below is grounded in that file, and any type definition or consumer living in an unattached file is explicitly marked as not shown.)*

1. **Defect**: `derivedKeys` has a correctness bug that violates its own minimality contract, an exponential ($2^k$) performance bug, and a dead `JSON.stringify`-keyed `Map`:
   > **Status:** fixed f0505aa9 — derivedKeys keeps its proven keys as an antichain (`kept`): a key within another is dropped and none is added within one kept, in one pass over the candidates, with no `JSON.stringify`-keyed Map (test/unit/program/isolation/derived-keys.test.ts).
   - **Contract violation (non-minimal superkeys retained):** Line 331 promises *"until none is new, each kept where no key found is within it."* `add` (lines 358–363) only checks whether an *already-found* key is a subset of the *incoming* key (`[...found.values()].some((k) => k.every((f) => sorted.includes(f)))`); it never removes already-found strict supersets when a smaller key is discovered later. Any input where a larger key precedes a smaller one — e.g. `d.read.keys` containing `["a", "b"]` with `{ by: ["a"], fields: ["b"] }` in `determined` (or `a = b` in `members`), or `["a", "b"]` listed before `["a"]`, or `["a", "b"]` plus `["c"]` with `a -> c` — returns both `["a", "b"]` and `["a"]`, and continues expanding dead superkeys in the outer loop (line 367).
   - **Exponential ($2^k$) superkey blowup + quadratic scans:** When a determinant determines $k$ fields of a composite key via separate dependencies (`a -> x1, ..., a -> xk`), FIFO expansion over `found.values()` without merging dependencies by determinant or minimizing candidate keys generates all $2^k - 2$ intermediate superkeys (`[a, x2, ..., xk]`, `[a, x3, ..., xk]`, …) before reaching `[a]` — and retains every one of them. Moreover, repeated `members`/`alternatives` across multiple entries of `d.read.keys` (lines 345–354) are never deduplicated, and every `add` copies `[...found.values()]` and runs $O(|k| \cdot |\text{sorted}|)$ `.includes()` scans on already-sorted arrays.
   - **Dead `Map` and `JSON.stringify` keys:** `found` (line 357) is a `Map<string, ReadonlyArray<string>>` keyed by `JSON.stringify(sorted)` (line 361), yet `.get`, `.has`, and `.delete` are never called once — exact duplicates are already rejected by line 360's subset check ($S \subseteq S$). Keying value-lists by JSON text also breaks the codebase's `TupleMap` discipline.
   - **Where**: `packages/engine/src/program/isolation/input.ts:328–376` (`derivedKeys`).
   - **Change**: Replace the unpruned BFS with Lucchesi–Osborn minimal-key closure maintaining a live antichain:
     - Merge dependencies by sorted determinant `by` via `TupleMap<ReadonlyArray<string>, Set<string>>` (`#compiler/core/tuple-map.ts`, not attached), stripping `by` from `fields` and dropping empty-`fields` trivial FDs (Armstrong's union rule: $X \to Y_1 \land X \to Y_2 \iff X \to Y_1 \cup Y_2$):
       ```ts
       interface MergedDep {
       	readonly by: ReadonlyArray<string>
       	readonly fields: ReadonlySet<string>
       }
       ```
     - Add `isSubsetSorted(sub, sup)` (two-pointer $O(|sub| + |sup|)$ scan) and `minimize(sorted, deps)` (using attribute closure under `deps`, drop any field $f$ determined by the remaining fields so no non-minimal superkey under `deps` is ever enqueued).
     - Store `entries: Array<{ readonly fields: ReadonlyArray<string>; live: boolean }>` (no `Map`, no `JSON.stringify`, no `Set` keyed by lists):
       - In `add(raw)`: dedupe/sort to `sorted`; if any live entry satisfies `isSubsetSorted(e.fields, sorted)`, return; compute `minimal = minimize(sorted, deps)`; mark any live entry with `isSubsetSorted(minimal, e.fields)` as `live = false` (handles multi-initial-key subsumption); push `{ fields: minimal, live: true }`.
       - Iterate `for (const entry of entries)`: skip if `!entry.live`; for each `dep` where `entry.fields.some((f) => dep.fields.has(f))`, call `add([...entry.fields.filter((f) => !dep.fields.has(f)), ...dep.by])` and `if (!entry.live) break` immediately if superseded.
       - Return `entries.filter((e) => e.live).map((e) => e.fields)`.
   - **Deletes**: The unread `Map<string, ReadonlyArray<string>>` and `JSON.stringify(sorted)` serialization (lines 357, 361); the per-`add` `[...found.values()]` copy and quadratic `.includes()` scan (line 360); duplicate unmerged per-key FDs and the per-iteration `!dep.by.includes(f)` check (line 369); expansion and retention of dead superkeys.
   - **Makes impossible**: Returning non-minimal or order-dependent superkeys in `RelationFacts.keys`, and $2^k$ superkey blowups when a single determinant determines multiple columns of a composite key.

> **Verdict: ADAPTED** (S-ISO, small, P4). derivedKeys (program/isolation/input.ts:328-376) keeps a superkey found before its subkey; a superkey is still a key, so no answer is wrong, only redundant. Its JSON.stringify-keyed Map is never used for lookup and breaks the TupleMap rule. Keep an antichain array that drops supersets as keys are found; Lucchesi-Osborn is overkill here. At `packages/engine/src/program/isolation/input.ts:328`.

2. **Defect**: `RoleSource` and `SourceMembers` admit two illegal/mismatched states:
   > **Status:** fixed 308f0e4d, b3ba325b — both types are deleted with isolationInput, their one reader, which nothing in the engine called (RoleWrites, RoleFacts and IsolationInput with them); b3ba325b deletes readableRelations, the last of that half, and worlds.test.ts reads the production grants (privilegesQuery, grantedPrivileges).
   - `{ kind: "served", members: [] }` is representable because `SourceMembers`'s `served` arm uses `ReadonlyArray` instead of a non-empty array (even though `@bjornpagen/grizzle-text/base/nonempty` is already imported on line 1). By the module's own contract (lines 42–43, 436–438), a role with no change member must be `{ kind: "none" }` so its writes are `{ kind: "unknown", readable }` (direct SQL bounded by grants). Passing `{ kind: "served", members: [] }` silently produces `RoleFacts.writes = { kind: "served", members: [] }` (lines 452–457), telling the isolation analyzer that an unserved role with write grants makes **zero writes** instead of **unknown direct-SQL writes** — a soundness hole.

> **Verdict: ADAPTED** (S-ISO, small, P4). isolationInput (program/isolation/input.ts:440) and RoleSource, SourceMembers, IsolationSources, IsolationInput, RoleFacts and RoleWrites have no caller: only input.ts and facts.ts mention them, to define them. Delete the dead code instead of tightening its types. At `packages/engine/src/program/isolation/input.ts:440`.
