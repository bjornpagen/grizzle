# Neon review: the toolchain's test runner: cases, run, search, closure, affected (call 3 of 4)

Call `tc-runner2.3`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer cut off at the output limit (finish_reason length); the findings below are those it wrote before the cut.

## Scope

- `packages/testing/src/runner/search.ts`

## Findings (verbatim)

1. **Broken batch isolation and misattributed `where` (`packages/testing/src/runner/search.ts`: `Sent`, `Origin`, `Witnessed`, `windowOf`, `witnessOf`, `isolated`, `keptFinding`, `exploreSearch`)**
   > **Status:** fixed 92775a21 — runner/search.ts: Sent has alone, batch, series and count arms and each Draw its where, so witnessOf isolates every case of a lost batch, each named at its own place; witness search.test.ts aBatchedLossIsNamedAsAlone
   - **Why it matters:** Violates SKILL.md Move 1 (boolean flag standing for a distinct structure). `windowOf` and `keptFinding` immediately call `Arr.flatten` on `run.evaluator.evaluate`'s batch-grouped results, discarding which cases ran together, and `Sent` stores only `{ kind: "drawn"; chooser: ChooserSpec; alone: boolean }` (with `alone: group === 1`). Two real bugs follow:
     1. When a batched evaluation (`group > 1`) ends `lost` because case `k > 0` crashed the worker, `witnessOf` passes `isolated` a **1-element array** containing only case 0 (`[{ kind: "drawn", chooser: sent.chooser, drawn: origin.drawn }]`). Case 0 passes alone, `isolated` emits `"and run again one case at a time, 1 cases, none ended so"`, and the search returns an `unnamed` witness without ever testing cases `1 .. group - 1`. Conversely, a trailing 1-case batch when `group > 1` has `alone === false` and gets needlessly re-run through `isolated`.
     2. `Origin` holds a single static `where: string` and `Witnessed.witness` carries no `where`. When `isolated` identifies case `at > 0` in a `series` (or a `batch` once fixed, including batched `keptFinding`), `findingOf` stamps case 0's `where` (e.g. `"case 0"` or the first kept token's reason) onto case `at`'s finding and witness token.
     3. `witnessOf` also skips isolation on `ended === "misused"` for `drawn` batches (`sent.alone || ended === "misused"`), contradicting its own doc comment ("a case of a batch evaluated together or of a series, by isolating it").
   - **Concrete change:** Preserve batch grouping out of `evaluate` and replace `Sent.drawn` + `alone: boolean` with distinct `alone` and `batch` arms that carry each case's own `where`, plus `whereAt` on `series` and `where` on `Witnessed.witness`:
     ```ts
     type DrawnCase = Readonly<{
       where: string
       chooser: ChooserSpec
       drawn: Drawn
     }>

     type Sent =
       | Readonly<{ kind: "alone"; chooser: ChooserSpec }>
       | Readonly<{ kind: "batch"; cases: Arr.NonEmptyReadonlyArray<DrawnCase> }>
       | Readonly<{ kind: "series"; series: SeriesOrder; whereAt: (offset: number) => string }>
       | Readonly<{ kind: "count" }>

     type Witnessed =
       | Readonly<{ kind: "witness"; where: string; witness: Witness }>
       | Readonly<{ kind: "found"; finding: Finding }>
     ```
     Have `windowOf` (and `keptFinding`) return each result paired with its `DrawnCase` and enclosing batch (`batch.length === 1` constructs `{ kind: "alone", chooser }`; `batch.length > 1` constructs `{ kind: "batch", cases: batch }`). In `witnessOf`, pass `sent.cases` (all sibling cases of the batch) to `isolated`, and for `series` map `listed.cases` with `where: sent.whereAt(at)`. Have `isolated` return `{ kind: "witness", where: culprit.where, witness }` on `ended` and pass `where: culprit.where` to `findingOf` on other non-passing outcomes.
   - **What it deletes & prevents:** Deletes `alone: boolean`, `Arr.flatten` in `windowOf`/`keptFinding`, and `group === 1` checks at 3 call sites. Makes it impossible to drop batch siblings during isolation, misclassify a 1-case trailing batch as grouped, or attach case 0's `where` to case `k`'s witness token.

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P3). A lost unit answers every case of its batch lost (protocol.ts:588-591 doneWith), so the window loop meets the batch's first case first (search.ts:1197-1205) and witnessOf isolates a one-element array holding only that case (:450-462); when another case of the batch killed the worker, the first passes alone and the witness comes back unnamed, with no token to reproduce the crash. A finding met during isolation also keeps the origin's where (:531-536). Carry the batch's draws in Sent and isolate all of them, each with its own where; skipping isolation for misused (:450) is fine, since a misuse is judged per case. At `vendor/toolchain/packages/testing/src/runner/search.ts:450`.

2. **Shrink stop-predicate mismatch (`packages/testing/src/runner/search.ts`: `candidatesOf`, `windowOf`, `judgedOf`)**
   > **Status:** fixed 8a7989f0 — runner/search.ts candidatesOf stops only where judgedOf does not hold (failed, unopened), so a hung, misused or lost candidate drops none after it; witness search.test.ts aShrinkStopsOnlyAtAFailingCandidate
   - **Why it matters:** Real correctness / width-dependence bug. `judgedOf` maps `"failed"` to `"fails"`, `"unopened"` to `"unjudged"`, and `"passed" | "misused" | "hung" | "lost"` to `"holds"`. Yet `candidatesOf` delegates to `windowOf`, which passes `stops` to `run.evaluator.evaluate` — stopping the batch on the first result that did not `"passed"`. When candidate `k` in a parallel shrink batch ends `"hung"`, `"misused"`, or `"lost"`, `stops` cancels candidates `k + 1 .. width - 1` and truncates the returned array even though `judgedOf` treats candidate `k` as `"holds"`. Either `shrinkInOrder` advances past the unrun tail (silently dropping smaller counterexamples and violating `search.ts`'s width-invariance contract: width 1 finds a smaller failure that width `N` misses) or it pays wasted cancellations and extra serial rounds.
   - **Concrete change:** Parameterize `windowOf` (or have `candidatesOf` call `run.evaluator.evaluate` directly) with a stop condition matching `judgedOf`'s non-`"holds"` arms — stopping only on `"failed" | "unopened"`, never on `"hung" | "misused" | "lost"` (if `#runner/protocol.ts`'s `stops` is a stop-policy tag rather than a predicate, add the `"failed-or-unopened"` stop policy alongside `stops` and dispatch exhaustively in the evaluator):
     ```ts
     const shrinkStops = (result: CaseResult): boolean =>
       result.outcome.kind === "failed" || result.outcome.kind === "unopened"
     ```
   - **What it deletes & prevents:** Deletes `candidatesOf`'s reuse of `plainly("nothing")` (its sole caller, deleting `plainly` as well) and eliminates width-dependent truncation or unnecessary cancellation of shrink batches whenever a shrink candidate hangs, crashes, or misuses.

> **Verdict: ADAPTED** (TOOLCHAIN, small, P4). candidatesOf (search.ts:291-305) evaluates through windowOf with `stops` (protocol.ts:963: any non-pass), so a hung, misused or lost candidate drops the speculated candidates after it although judgedOf (search.ts:257-270) treats it as holding. No smaller counterexample is lost: shrinkInOrder breaks on the missing verdict (shrink.ts:626-630) and re-proposes the rest from the same walk, so the result is width-invariant and only the dropped work is wasted. Give candidatesOf a stop on failed or unopened alone. At `vendor/toolchain/packages/testing/src/runner/search.ts:291`.

3. **Non-exhaustive, serial O(N), tape-wasting isolation (`packages/testing/src/runner/search.ts`: `isolated`, `isolatedOrder`)**
   > **Status:** fixed b6b2a89d — runner/search.ts isolated sends every case it isolates in one evaluate and takes the first that does not pass, any outcome, as its finding, keeping no tape; witness search.test.ts aLostCaseIsNamedByItsChooserOrSaysWhyNot
   - **Why it matters:** Four bugs in one 45-line function:
     1. **Non-exhaustive outcome dispatch (SKILL.md Move 6):** `isolated` checks only `outcome.kind === ended` and `outcome.kind === "failed" || outcome.kind === "hung"`. If an isolated case ends `"unopened"` (e.g. a broken resource), `isolated` ignores it, retries every remaining case in the series/batch against the dead resource, and finally reports `unnamed` instead of `{ kind: "unopened" }`. Likewise, if `ended === "lost"` and a case run alone ends `"misused"` (or vice versa), it is silently dropped.
     2. **Silent skip on missing result:** `if (Option.isNone(result)) { continue }` silently ignores a dropped evaluator result instead of failing like `tokenRun`/`keptFinding`.
     3. **Performance bug above first-principles bound:** `isolated` loops serially calling `run.evaluator.evaluate([[order]], stops, cases.length - 1 - at)` one case at a time. A single series holds `Math.max(window, Math.ceil(count / workers))` cases — potentially thousands — turning isolation into thousands of sequential parent-worker round-trips with zero parallelism, even though `listed.cases` is already materialized and `evaluate` already isolates each `[order]` in its own unit in parallel and stops at the first non-passing case via `stops`.
     4. **Wasted IPC:** `isolatedOrder` sets `keep: "tape"`, even though neither `isolated` nor `findingOf` ever reads `outcome.kept` (`failed` and `hung` carry `outcome.tape` directly), serializing and shipping full tapes for every passing case during isolation.
   - **Concrete change:** Set `keep: "nothing"` in `isolatedOrder`, send all isolated cases as singleton units in one `evaluate` call, and dispatch exhaustively on the first non-`"passed"` outcome:
     ```ts
     const isolated = (
       run: SearchRun,
       origin: Origin,
       cases: ReadonlyArray<Isolating>,
       ended: "misused" | "lost",
       among: string
     ): Effect.Effect<Witnessed> =>
       Effect.gen(function* () {
         const orders = Arr.map(cases, (one) => [isolatedOrder(run, one)] as const)
         const batches = Arr.isReadonlyArrayNonEmpty(orders)
           ? yield* run.evaluator.evaluate(orders, stops, 0)
           : []
         const pairs = yield* zipSingletons(run.id, cases, batches)

> **Verdict: ACCEPTED** (TOOLCHAIN, small, P4). search.ts:507-549 evaluates each isolated case in its own sequential evaluate call, so a series of thousands isolates in thousands of round trips, though evaluate runs singleton batches in parallel and stops at the first in order. It acts only on `ended`, failed and hung, so an unopened need or a misuse met while isolating a lost case is passed over, and a missing result is skipped (:521) where keptFinding dies (:795). isolatedOrder keeps tapes (:559) no reader uses, since keep only fills a pass's kept tape (case.ts:702); send all cases in one evaluate, dispatch on every outcome, die on a missing result, and keep nothing. At `vendor/toolchain/packages/testing/src/runner/search.ts:507`.
