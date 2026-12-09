# Neon review: the toolchain's testing library: properties, generators, shrinking, exploration (call 1 of 5)

Call `tc-prop.1`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer cut off at the output limit (finish_reason length); the findings below are those it wrote before the cut.

## Scope

- `packages/testing/src/property.ts`

## Findings (verbatim)

1. **Split worker coverage representation (`guide` + magic `CALL_COUNTING_KEY` need + `Property.guide`/`Property.coverage`)**
   - **Defect:** `packages/testing/src/property.ts` — `CountsCalls`, `CountingContext`, `Guide`, `GuideOf`, `ExhaustSpec.guide`, `coverageOf`, `Property.guide`, `Property.coverage`.
   - **Why it matters:** A single 3-way mutually exclusive worker-start mode (`"none" | "blocks" | "calls"`) is split across two orthogonal fields: `spec.guide` for `"blocks"` and a magic `Need` (`CALL_COUNTING_KEY`) in `spec.needs` for `"calls"`. This causes two concrete bugs and violates SKILL.md Moves 1, 2, 3, and 6:
     1. **Compile-time/runtime predicate mismatch:** `CountsCalls<N>` checks structural value type (`Extract<N[keyof N], Need<Calls>>`), whereas `coverageOf` checks a runtime string key (`need.key === CALL_COUNTING_KEY`). Any custom `Need<Calls>` without `CALL_COUNTING_KEY` grants `CallCounter` to `check` at compile time while starting workers with `coverage: "none"`; conversely, any `Needs` where `callCounting` is widened to `Need<unknown>` bypasses `GuideOf<N>` alongside `guide` and throws an untyped `new Error(...)` in `coverageOf` at module load.
     2. **Redundant state with 3 illegal combinations:** `Property` stores both `guide: Sense` (2 arms) and `coverage: CoverageMode` (3 arms) — 6 states for 3 valid modes. And `ExhaustSpec` is forced to keep a misleading `guide` field whose own comment admits `"An exhaustion has no steered phase, so guide steers nothing"`.
   - **Concrete change:** Represent worker instrumentation as one 3-arm discriminated union and make `Property` store it as its single source of truth (no `callCounting` sentinel inside `needs`; `ready` wires call counting when `coverage.kind === "calls"`):
     ```ts
     export type Instrumentation =
     	| Readonly<{ kind: "none" }>
     	| Readonly<{ kind: "blocks"; files: Arr.NonEmptyReadonlyArray<string> }>
     	| Readonly<{ kind: "calls" }>

     export type CallsOnlyInstrumentation = Exclude<Instrumentation, Readonly<{ kind: "blocks" }>>

     export type CallsContext<I extends Instrumentation> =
     	[I] extends [Readonly<{ kind: "calls" }>] ? CallCounter : never

     const senseOf = (coverage: Instrumentation): Sense => {
     	switch (coverage.kind) {
     		case "blocks":
     			return { kind: "blocks", files: coverage.files }
     		case "none":
     		case "calls":
     			return { kind: "notes" }
     		default: {
     			const never: never = coverage
     			return never
     		}
     	}
     }
     ```
     On `explore` and `exhaust`, accept `coverage?: I` with `const I extends Instrumentation = Readonly<{ kind: "none" }>` (on `batched` and `exhaustBatched`, constrain `I extends CallsOnlyInstrumentation`), replace `CountingContext<N>` in `Check` / `BatchedSpec` with `CallsContext<I>`, and replace `Property.guide` + `Property.coverage` with a single `readonly coverage: Instrumentation` (whose `.kind` is already `CoverageMode`).
   - **What it deletes & prevents:** Deletes `CountsCalls`, `CountingContext`, `Guide`, `GuideOf`, `CALL_COUNTING_KEY` scanning in `property.ts`, `coverageOf` and its `throw new Error(...)`, `Property.guide`, and `ExhaustSpec.guide`. Makes `blocks`+`calls` collision, compile-time/runtime `CallCounter` divergence, and inconsistent `(guide, coverage)` pairs unrepresentable.

2. **Exhaustion specs drop `FiniteVocabulary<F>` and admit sampled-only fields (`budget`, `window`/`batches`)**
   - **Defect:** `packages/testing/src/property.ts` — `RequiredSituations`, `ExhaustSpec`, `BatchedSpec`, `property.exhaust`, `property.exhaustBatched`.
   - **Why it matters:** Three separate bugs/illegal states stem from sharing sampled-only spec types with exhaustions and applying `FiniteVocabulary<F>` ad hoc at 4 of 6 constructors:
     1. **Missed check bug:** `property.explore`, `property.batched`, `property.interleave`, and `property.stateful` all intersect `& FiniteVocabulary<F>`, but `property.exhaust` and `property.exhaustBatched` both omit it. An exhaustion's check can call `c.note(arbitraryRuntimeString)` (inferring `F = string`) and compile cleanly.
     2. **Silent dead config (`budget` on exhaustions):** Both `ExhaustSpec` and `property.exhaustBatched` intersect `RequiredSituations<F>`, which carries `budget?: Budget` (`{ floor, steered }`). Exhaustions have no floor stream and no steered phase, yet `budget` compiles without error, is copied into `run.limits` by `boundedBy`, and is silently ignored by `exhaustSearch`.
     3. **Nonsensical steering `window` on `exhaustBatched`:** `property.exhaustBatched` reuses `BatchedSpec`, forcing callers to pass both `window` ("how many cases its search draws under one snapshot of what is pending") and `batches`, only for line 578 to pass `batchingOf(spec).group` (`Math.ceil(window / batches)`) to `exhaustSearch` and discard `window`.
   - **Concrete change:** Split situations from witness budgets, split batched checking from sampled batching, and enforce `FiniteVocabulary<F>` on every public exhaustion spec:
     ```ts
     export type Situations<F extends string> = Readonly<{
     	situations: ReadonlyArray<Reached<F>>
     }>

     export type RequiredSituations<F extends string> = Situations<F> & Readonly<{ budget?: Budget }>

     type BatchedCheck<S, F extends string, N extends Needs, E, I extends CallsOnlyInstrumentation> =
     	Readonly<{
     		checkAll: (
     			resources: Resources<N>
     		) => (
     			cases: Arr.NonEmptyReadonlyArray<readonly [S, Case<F>]>
     		) => Effect.Effect<ReadonlyArray<Effect.Effect<void, E>>, E, CheckContext | CallsContext<I>>
     	}>

     export type ExhaustSpec<S, F extends string, N extends Needs, E, I extends Instrumentation> =
     	SingleSpec<S, F, N, E, I> & Situations<F> & Readonly<{ box: string }>

     export type ExhaustBatchedSpec<
     	S,
     	F extends string,
     	N extends Needs,
     	E,
     	I extends CallsOnlyInstrumentation
     > = CommonSpec<S, N, I> &
     	BatchedCheck<S, F, N, E, I> &
     	Situations<F> &
     	Readonly<{ box: string; batchSize: number }>
     ```
     Constrain both `property.exhaust` and `property.exhaustBatched` with `& FiniteVocabulary<F>`, and pass `spec.batchSize` directly to `exhaustSearch(searched, spec.box, spec.batchSize)` with deadline-only `citedIn` (no `budget` read).
   - **What it deletes & prevents:** Deletes `budget` acceptance on exhaustions, deletes `window`/`batches` fabrication and `batchingOf` misuse in `exhaustBatched`. Makes unbounded `string` note vocabularies in exhaustions, silently ignored exhaustion `budget`s, and dead `window` fields compile-time errors.

3. **Duplicated
