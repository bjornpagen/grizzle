# Neon review: grizzle's test suite: the oracle runner and reference evaluator (call 2 of 8)

Call `tests-oracle.2`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `test/support/oracle/runner.ts (lines 614 to 1177; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **Row-bound truncation soundness bug and misclassified cardinality overflow (`test/support/oracle/runner.ts`: `bound` in `runNamed`, `sentRows`, `runProgram`)**
   - **Why it matters:** `runNamed` computes `bound = { kind: "atMost", rows: 1 + sum(expected.statements.length) }` on the assumption that any statement delivering more rows than the reference has already disagreed with it, yet neither `sentRows` nor `Run` / `StatementRows` carries whether `captureTexts` hit the bound. This creates a real bug under either `captureTexts` implementation:
     - If `captureTexts` truncates at `bound.rows`: when `left` (a lowering) is compared against `right` (`reference`) on a query expecting 1 row `{r1}` (`bound = 2`), a buggy `left` emitting `[r1, r1, r2]` is truncated to `[r1, r1]`. Because `compareRuns` compares raw text **sets** and only counts repeats on the **right** side (per `runOracle`'s contract), `{r1, r1}` equals `{r1}` with 0 right-side repeats — a **false pass** that hides both the duplicate and the wrong row `r2` (the same false pass applies to `compareRuns(side.first, again)` on the second reading).
     - If `captureTexts` instead fails with `RawCaptureError` past `bound`: a semantic wrong-result bug (extra rows from a broken join, filter, or missing `DISTINCT`) is mapped to `OracleFailure("execute", ...)` — folding a verdict into a harness execution failure (violating CONTRIBUTING.md Doctrine #5).
   - **Concrete change:** Represent bounded capture as a sum type threaded from `captureTexts` through `sentRows` and `Run` into `compareRuns`:
     ```ts
     export type CapturedRows =
       | { readonly kind: "complete"; readonly rows: ReadonlyArray<RawRow> }
       | { readonly kind: "exceeded"; readonly sample: ReadonlyArray<RawRow>; readonly limit: number }

     export type Run =
       | { readonly kind: "complete"; readonly name: string; readonly codes: Codebook; readonly statements: ReadonlyArray<StatementRows> }
       | { readonly kind: "exceeded"; readonly name: string; readonly limit: number; readonly sample: ReadonlyArray<RawRow> }
     ```
     In `compareRuns`, a `"exceeded"` run never compares equal to a `"complete"` run and produces an explicit cardinality-overflow disagreement in `Comparison`.
   - **What it deletes & makes impossible:** Deletes the silent truncation / `RawCaptureError`-as-verdict ambiguity. Makes it impossible for a truncated duplicate prefix (`[r1, r1]` out of `[r1, r1, r2]`) to falsely match a reference set, or for a wrong row count to be misreported as a SQL execution failure.

> **Verdict: REJECTED**. Each side is read to one row past the reference's total (test/support/oracle/runner.ts:1024-1030, test/support/oracle/install/capture.ts:56-61), and compareRuns counts the rows each side repeats as well as the sets (test/support/oracle/compare.ts:309-337). A truncated over-delivery therefore still differs from the reference by pigeonhole; Neon's set-only premise is wrong. At `test/support/oracle/runner.ts:1024`.

> **Status:** fixed with 06d627b2 — the pigeonhole holds wherever result rows are delivered rows, as the verdict reads, and every oracle case's are; it fails only for a part delivering a bytes column, one result row per chunk, which a bounded capture now refuses before its statement runs (runner.ts readable), naming the statement. Witness: test/unit/oracle-runner/bounded-capture.test.ts.

> **Status:** fixed 726afca1 — a bounded capture counts delivered rows: it reads a prefix, and longer ones, until it holds the whole answer or more delivered rows than the reference's (runner.ts prefixRead, codec/delivery.ts begunRows), so a chunked answer is read whole or found past like any other and nothing is refused; a run read past the count states its extent (compare.ts Extent past), a structural difference of its comparison, where the pigeonhole was implicit. Witness: test/unit/oracle-runner/bounded-capture.test.ts.

2. **Premature `Scope` closure (use-after-release) of `seat.schema("oracle")` (`test/support/oracle/runner.ts`: `runNamed`)**
   - **Why it matters:** `options.schema.kind === "fresh"` runs `name: yield* Effect.scoped(seat.schema("oracle"))`, which acquires the scoped schema resource and **immediately closes its `Scope`**, executing any release/drop finalizers before `caseInstallation` or `inRolledBackTransaction` ever uses `placement.name`. If `seat.schema` releases a pooled name or drops a schema on scope exit, this is a use-after-release / wasted `CREATE`+`DROP` bug; if it has no cleanup, its signature lies by requiring `Scope`.
   - **Concrete change:** Scope the schema acquisition over the entire case lifecycle in `runNamed` (sharing the scope with `inRolledBackTransaction`):
     ```ts
     const runNamed = (...): Effect.Effect<OracleOutcome, OracleFailure | SqlError, OracleSeat> =>
       Effect.scoped(
         Effect.gen(function* () {
           const seat = yield* OracleSeat
           const placement: Placement =
             options.schema.kind === "fresh"
               ? { kind: "named", name: yield* seat.schema("oracle") }
               : options.schema
           // caseInstallation and transaction run inside this same Scope
         })
       )
     ```
     (Or, if `seat.schema` only mints a fresh identifier with no finalizer, remove `Scope` from `OracleSeat.schema`'s `R` channel.)
   - **What it deletes & makes impossible:** Deletes the nested `Effect.scoped(seat.schema("oracle"))` escape and duplicate `Effect.scoped` inside `inRolledBackTransaction`. Makes using a schema name after its scope has finalized impossible.

> **Verdict: ACCEPTED** (S-TEST, small, P3). Effect.scoped(seat.schema('oracle')) (test/support/oracle/runner.ts:1039) closes its scope at once, running the substrate finalizer that drops the schema and its roles (test/support/substrate/substrate.ts:259, :716) before the case installs under that name. Hold the name in the case's own scope so it is released after the case, not before. At `test/support/oracle/runner.ts:1039`.

> **Status:** fixed 19d4970e — OracleSeat schema has no scope: the name is the case's rolled-back transaction's to allocate (OracleSeat.rolledBack), allocated by caseInstallation and dropped with the transaction, never before the case installs.

3. **Unconditional second reading on `!comparison.equal` and split verdict representation across `A` and `E` (`test/support/oracle/runner.ts`: `runNamed`, `OracleOutcome`, `InvarianceFailed`)**
   - **Why it matters:** Even after `compareRuns(leftRun, rightRun)` returns `equal: false`, `runNamed` still computes `restoredCase` and `factStatements` up front, executes `ROLLBACK TO SAVEPOINT stored`, reloads every restored fact, runs `ANALYZE` again, sets `secondPlan`, executes every lowered program a second time, and compares `side.first` against `again` — only to discard `itself` on `if (comparison.equal && !itself.equal)`. This doubles DB work on every failing shrink candidate, lets a second-plan error or `restoredStatements` failure abort with `OracleFailure` and **mask** the differential mismatch, and leaves `OracleOutcome` carrying an unconditional `again: SecondReading` that was never verified. Meanwhile, `InvarianceFailed` is split into the error channel `E` beside harness failures (`OracleFailure | SqlError`), dropping `name` (silently losing the label of `runLabelledOracle`), `plan`, first `perturbation`, and the other side, and duplicating report formatting inside `runNamed`. Violates SKILL.md #1 and CONTRIBUTING.md Doctrine #5.
   - **Concrete change:** Unify all three semantic verdicts into an exhaustive discriminated union on `OracleOutcome`, delete `InvarianceFailed` from `E`, and compute/execute the second reading only when `comparison.equal`:
     ```ts
     export type OracleVerdict =
       | { readonly kind: "agreed"; readonly comparison: AgreedComparison; readonly again: SecondReading }
       | { readonly kind: "disagreed"; readonly comparison: DisagreedComparison }
       | {
           readonly kind: "invarianceFailed"
           readonly comparison: AgreedComparison
           readonly role: SideRole
           readonly side: string
           readonly readings: Readings
         }

     export const runOracle = (
       input: QueryCase,
       left: Lowering,
       right: RunnerSide,
       options: RunOptions
     ): Effect.Effect<OracleOutcome, OracleFailure | SqlError, OracleSeat>
     ```
     Inside `runNamed`:
     ```ts
     const comparison = compareRuns(leftRun, rightRun)
     if (!comparison.equal) {
       return makeOutcome({ kind: "disagreed", comparison })
     }
     // Only here: compute restoredCase, factStatements, ROLLBACK TO SAVEPOINT stored, reload, second readings
     ```
   - **What it deletes & makes impossible:** Deletes `InvarianceFailed` from the error channel, the `if (comparison.equal && !itself.equal)` guard, the duplicated inline report builder in `runNamed`, and all wasted second-reading DB work on disagreements. Makes it impossible for a failed comparison to claim a checked `SecondReading`, for a second-reading error to mask a differential mismatch, for an invariance failure to drop the case's label or first perturbation, or for a caller to ignore invariance without exhaustively switching on `outcome.verdict.kind`.

> **Verdict: ADAPTED** (S-TEST, small, P3). When the first comparison is unequal, runNamed still restores the facts and reruns every side (test/support/oracle/runner.ts:1094-1160), though it reports InvarianceFailed only when the first comparison was equal (runner.ts:1136), so the work is wasted on every failing shrink step. Skip the second reading once the comparison disagrees; keep InvarianceFailed its own tagged error rather than Neon's merged verdict type. At `test/support/oracle/runner.ts:1094`.

> **Status:** fixed 19d4970e — runNamed reads no second time once the comparison disagrees: OracleOutcome.again is an Option<SecondReading>, none then; InvarianceFailed stays its own tagged error.

4. **Stale `perturbation.multiplier` in `secondPlan`, `OracleOutcome.again.plan`, and `InvarianceFailed` when `scaledPast` is true (`test/support/oracle/runner.ts`: `runNamed`)**
   - **Why it matters:** Real bug caused by a boolean flag (`scaledPast`). When `perturbation.multiplier > 1` and the reference exceeds its scaled row limit, `c` reverts to `input` (multiplier 1) and `OracleOutcome.perturbation` is patched to `{ ...perturbation, multiplier: 1 }` at the end of `runNamed`, **but `secondPlan = complementOf(perturbation)` still uses the unpatched `perturbation`**. As a result, `second.plan`, `OracleOutcome.again.plan`, `Readings.reading.plan`, and `InvarianceFailed.report` (`printPerturbation(secondPlan)`) report `multiplier > 1` even though `c` and `restoration.case` ran at `multiplier = 1`.
   - **Concrete change:** Resolve the active case and effective perturbation once up front into a single record and delete `scaledPast`:
     ```ts
     type ActiveCase = {
       readonly case: QueryCase
       readonly perturbation: Perturbation
       readonly right: RightPlan
     }
     ```
     Derive `secondPlan = complementOf(active.perturbation)`, `facts = factStatements(plan, factSet(active.case))`, and `OracleOutcome.perturbation = active.perturbation` exclusively from `active`.
   - **What it deletes & makes impossible:** Deletes the `scaledPast` boolean and the ad-hoc `scaledPast ? ... : ...` ternaries spread 200 lines apart. Makes divergence between the multiplier actually loaded and the multiplier passed to `complementOf`, `OracleOutcome`, or `InvarianceFailed` unrepresentable.

> **Verdict: ACCEPTED** (S-TEST, small, P4). When scaledPast, the case runs over unmultiplied facts (test/support/oracle/runner.ts:1009-1015), but secondPlan = complementOf(perturbation) (runner.ts:1060, test/support/oracle/perturb.ts:133-136) keeps the multiplier above 1, so the second reading's report names a perturbation that did not run; only runner.ts:1164 corrects it. Resolve the effective perturbation once after scaledPast and derive every report from it. At `test/support/oracle/runner.ts:1060`.

> **Status:** fixed 19d4970e — activeCase resolves the effective perturbation once (ActiveCase), its multiplier 1 on scaledPast, and the second plan (complementOf), OracleOutcome and InvarianceFailed all derive from it.

5. **Silently swallowed rollback failure on the pinned reused owner session (`test/support/oracle/runner.ts`: `inRolledBackTransaction`)**
   - **Why it matters:** `Effect.ensuring(Effect.ignore(session.pipeline(reading.close)))` discards any error from `ROLLBACK` / `ROLLBACK TO SAVEPOINT`. Because the runner reuses a pinned owner session across cases, a failed close on a passing case silently reports success while leaving an open/aborted transaction or uncommitted schema objects on the session, poisoning subsequent unrelated cases. Violates SKILL.md #3 (no silent `catch`/ignore swallowing failures).
   - **Concrete change:** Replace `Effect.ensuring(Effect.ignore(...))` with `Effect.onExit` (or push `close` into a proper `acquireRelease` finalizer that marks the session unhealthy/closes the connection on failure, while failing the effect if the body succeeded and `reading.close` failed):
     ```ts
     return yield* runStaged(
       session,
       [...Arr.map(reading.open, (sql) => ({ stage: "setup" as const, sql })), ...opening],
       executeFailure
     ).pipe(
       Effect.andThen(body(session)),
       Effect.onExit((exit) =>
         session.pipeline(reading.close).pipe(
           Effect.catch((closeError) =>
             Exit.isSuccess(exit)
               ? Effect.fail(failure("setup", "close", sqlMessage(closeError)))
               : Effect.die(closeError) // or taint/close the session in OracleSeat so no next case reuses it
           )
         )
       )
     )
     ```
   - **What it deletes & makes impossible:** Deletes `Effect.ignore` around transaction rollback. Makes it impossible for a failed rollback to return a clean pass or silently hand a dirty transaction to the next test case.

> **Verdict: ACCEPTED** (S-TEST, small, P4). inRolledBackTransaction ensures the close with Effect.ignore (test/support/oracle/runner.ts:924), so a failed ROLLBACK on the pinned, reused owner session is dropped and the next case runs on a session in an unknown state. Fail with the close's error when the body succeeded and keep the body's error otherwise. At `test/support/oracle/runner.ts:924`.

> **Status:** fixed 19d4970e — OracleSeat reading undoes its savepoint in Effect.onExit: a refused undo fails a reading whose body succeeded and joins the cause of one that failed; inRolledBackTransaction is deleted.

6. **`ANALYZE` stopgap runs twice per case and overwrites grizzle's declared schema statistics (`test/support/oracle/runner.ts`: `runNamed`)**
   - **Why it matters:** Violates the settled decision ("no ANALYZE stopgaps; statistics are declared from schema facts"), diverges from the write oracle (which explicitly declares/draws planner statistics per CONTRIBUTING.md), and incurs two full-table `ANALYZE` scans + `pg_statistic` catalog updates per case (once per reading, because `ROLLBACK TO SAVEPOINT stored` undoes the first `ANALYZE`). Worse, running `ANALYZE` overwrites whatever relation/attribute statistics `packages/engine/src/physical/install` installed, so the differential oracle never exercises grizzle's own declared statistics and masks statistics bugs in the installer. (Note: `plannerStatements(under)` stays, as CONTRIBUTING.md explicitly mandates planner perturbation for plan diversity.)
   - **Concrete change:** Delete `tables`, `analyzed`, and `...analyzed` from `stored` in `runNamed`. If oracle cases need row-count estimates matching the drawn `facts`, emit PostgreSQL 19 declared statistics statements from `factSet(active.case)`'s known cardinalities (using the same stats primitive as the installer/write oracle) **once before `SAVEPOINT stored`** so they persist across the savepoint rollback (row counts do not change on `restoredCase`).
   - **What it deletes & makes impossible:** Deletes `ANALYZE` from every oracle run (cutting two catalog-mutating scans per case) and stops hiding broken or missing schema-declared statistics behind an `ANALYZE` stopgap.

> **Verdict: REJECTED**. grizzle installs no declared statistics (no pg_restore_relation_stats or pg_restore_attribute_stats anywhere in packages/engine/src), so the in-transaction ANALYZE (test/support/oracle/runner.ts:1068-1072) overwrites nothing and is rolled back with the case. It is there for plan realism, verdicts do not depend on the plan, and the write oracle draws analyzed or none itself (test/support/oracle/write/run.ts:119). At `test/support/oracle/runner.ts:1072`.

> **Status:** fixed ed9e75ba — runNamed analyzes no table: the settled rule, no ANALYZE stopgaps, statistics declared from schema facts, holds over the verdict's plan-realism reading; the case's facts and planner settings are the whole of its setup.

7. **`right: RunnerSide` decomposed into parallel `T | undefined` locals and `?? []` fallbacks (`test/support/oracle/runner.ts`: `runNamed`)**
   - **Why it matters:** Violates SKILL.md #1, #3, and #6. `right` is already a two-way sum, yet `runNamed` tears it apart into three independent `T | undefined` locals (`first`, `expected`, `rightProgram`), re-tests `isReference(right)` / `expected === undefined` / `rightProgram === undefined` five separate times, and papers over the unprovable correlation with two silent fallbacks (`expected?.success.statements ?? []` and `expected?.success.declines ?? []`).
   - **Concrete change:** Give `RunnerSide` an explicit `kind` discriminant (`"reference" | "lowering"`) instead of a type predicate `isReference`, resolve it once into a discriminated `RightPlan`, then lower it once into `LoweredRight`:
     ```ts
     type RightPlan =
       | { readonly kind: "reference"; readonly stated: Stated; readonly bound: RowBound }
       | { readonly kind: "lowering"; readonly lowering: Lowering; readonly bound: typeof everyRow }

     type LoweredRight =
       | { readonly kind: "reference"; readonly stated: Stated; readonly bound: RowBound }
       | { readonly kind: "lowered"; readonly name: string; readonly program: SentProgram; readonly bound: typeof everyRow }
     ```
     Execute the right side with one exhaustive `switch (loweredRight.kind)` ending in `never` that yields `{ right: OutcomeSide, lowered: ReadonlyArray<LoweredRun> }`.
   - **What it deletes & makes impossible:** Deletes `first`, `expected`, `rightProgram`, `isReference`, 5 scattered conditionals, and both `?? []` fallbacks. Makes it a compile error for a new `RunnerSide` variant to fall silently into the wrong branch, or for the reference arm to run with an empty fallback array.

> **Verdict: ACCEPTED** (S-TEST, small, P4). runNamed splits the right side into rightProgram: SentProgram | undefined (test/support/oracle/runner.ts:1064) and expected?.success...?? [] reads (runner.ts:1015, 1092, 1169), so the reference and lowering arms are re-decided at every use. Resolve the right side once into a tagged plan (reference with its stated statements, or lowering with its program) and switch on it. At `test/support/oracle/runner.ts:1064`.

> **Status:** fixed 19d4970e — the right side resolves once into RightPlan, the reference's stated statements or a Lowering's program, which boundOf, rightRun and loweredSides switch on.

8. **`referenceStatements` catches `unknown` and conflates `ScaledReference` with structural `ReferenceUnsupported` and JS bugs (`test/support/oracle/runner.ts`: `referenceStatements`, `runNamed`)**
   - **Why it matters:** `referenceStatements` catches `unknown` in a `try/catch` and returns `Result.Result<Stated, unknown>`, while `runNamed` triggers fallback to `multiplier = 1` on `first.failure instanceof ReferenceUnsupported && perturbation.multiplier > 1`. This has three concrete flaws: (a) any structural `ReferenceUnsupported` on a multiplied case runs `statingReference` **twice** before failing; (b) a real `ReferenceUnsupported` bug triggered specifically by multiplied data is silently suppressed by retrying at `multiplier = 1`; and (c) unexpected evaluator crashes (`TypeError`, assertion bugs) are caught and flattened into `OracleFailure("reference", ...)` strings, losing stack traces and looking identical to expected refusals. Violates SKILL.md #1 and #3.
   - **Concrete change:** Change `statingReference` to return a typed `Result.Result<Stated, ReferenceRefusal>` instead of throwing for expected declines, separating scaled-limit exhaustion from structural refusal:
     ```ts
     export type ReferenceRefusal =
       | { readonly kind: "scaledPastLimit"; readonly rows: number; readonly limit: number }
       | { readonly kind: "unsupported"; readonly message: string }
     ```
     Remove the blanket `try/catch (e)` in `referenceStatements` so genuine JS bugs fail as defects, and retry at `multiplier = 1` **only** when `Result.isFailure(first) && first.failure.kind === "scaledPastLimit"`.
   - **What it deletes & makes impossible:** Deletes the `try/catch` returning `Result<Stated, unknown>`, the `instanceof ReferenceUnsupported` check, and the `perturbation.multiplier > 1` guard (since `"scaledPastLimit"` is only produced when `multiplier > 1`). Makes masking a non-limit `ReferenceUnsupported` or conflating evaluator crashes with expected refusals impossible.

> **Verdict: ADAPTED** (S-TEST, small, P3). referenceStatements catches unknown (test/support/oracle/runner.ts:865-889) and runNamed falls back to unmultiplied facts on any refusal (runner.ts:1009-1016), so a structural refusal of the scaled reference is read as giving up on size. Give ReferenceUnsupported a scaled-past refusal kind (test/support/oracle/reference/values.ts:145, evaluate.ts:2343) and fall back on that kind alone; let anything that is not ReferenceUnsupported surface as a defect. At `test/support/oracle/runner.ts:865`.

> **Status:** fixed 19d4970e — referenceStatements catches ReferenceUnsupported alone and rethrows anything else, and activeCase falls back to the facts as generated on the scaledPast refusal alone (N-ORACLE-REF's cfdf1368 the refusal kind).

9. **`"pattern"` inside `TypedLiteral` forces a runtime `throw new Error(...)` in `inputText` (`test/support/oracle/runner.ts`: `inputText`)**
   - **Why it matters:** `inputText` ends with `case "pattern": throw new Error("a value has no pattern literal: only a match reads one")`. As the message itself admits, a pattern is not a value literal; keeping `"pattern"` in `TypedLiteral` makes illegal patterns representable in `QueryCase.facts` and `QueryCase.query.params`, forcing runtime throws downstream. Violates SKILL.md #1 and #3.
   - **Concrete change:** Split `ValueLiteral` (all value kinds, no `"pattern"`) from `MatchPattern` (carried only on match AST nodes). Type facts, scalar/relation parameters, and `inputText` with `ValueLiteral`:
     ```ts
     export const inputText = (literal: ValueLiteral, type: ScalarType, codes: Codebook): string => {
       switch (literal.kind) {
         // ... value cases only; exhaustive switch ending in never
       }
     }
     ```
   - **What it deletes & makes impossible:** Deletes `case "pattern"` and the runtime `throw new Error(...)` in `inputText` (and any sibling `case "pattern"` throws across the reference evaluator and fact loader). Makes placing a pattern inside a fact row or query parameter a compile error.

> **Verdict: ADAPTED** (S-TEST, small, P4). inputText throws on a pattern literal (test/support/oracle/runner.ts:661) because TypedLiteral includes the pattern kind (packages/engine/src/ir/expr.ts:343), which no case value holds. Type case parameter and fact values in test support as Exclude<TypedLiteral, {kind: 'pattern'}> so the arm disappears; splitting the engine's IR literal type is a separate engine decision. At `test/support/oracle/runner.ts:661`.

> **Status:** fixed with f9efa5a2 — a case's values are parsed once where they enter a harness (runner.ts caseValue, at slotValue and at the harnesses that bind values themselves): every TypedLiteral kind but a pattern is the value it binds (CaseValue), and a pattern is refused as PatternInCase naming its spelling; inputText takes a CaseValue, its throw deleted. The fixtures build TypedLiteral as before, so the type split stays at the boundary rather than across them. Witness: test/unit/oracle-runner/case-value.test.ts.

10. **`OracleFailure` abuses `side` for setup phases, misclassifies pre-execution failures as `"execute"`, checks `part.fused` after running SQL, and repeats bare phase strings (`test/support/oracle/runner.ts`: `failure`, `executeFailure`, `runProgram`, `runNamed`)**
    - **Why it matters:** Violates SKILL.md #1, #2, and #5:
      - `executeFailure` passes `refusal.stage` (`"setup"`, `"install"`, `"facts"`, `"facts stored otherwise"`) into `OracleFailure.side`, mixing setup stages with lowering/reference side names in one untyped `string`.
      - Setup phase names are bare string literals repeated across `runner.ts` (`"facts stored otherwise"` in 3 places, `"facts"` in 3, `"install"` in 3, `"setup"` in 1).
      - `runProgram` classifies missing parameter slots (`paramValues`) and fused attachments (`part.fused.length > 0`) as `stage: "execute"`, AND only checks `part.fused.length > 0` **after** executing the SQL query on PostgreSQL and assembling every part's rows via `sentRows`.
    - **Concrete change:** Define a closed `SetupPhase` roster and a discriminated `OracleFailure` union where each arm carries only its own fields, and validate `program.roots` (no fused parts) and parameter slots **before** executing `sentRows`:
      ```ts
      export const setupPhases = ["setup", "install", "facts", "restoredFacts", "close"] as const
      export type SetupPhase = (typeof setupPhases)[number]

      export type OracleFailureReason =
        | { readonly kind: "plan"; readonly phase: SetupPhase; readonly message: string }
        | { readonly kind: "setup"; readonly phase: SetupPhase; readonly message: string }
        | { readonly kind: "lower"; readonly side: string; readonly message: string }
        | { readonly kind: "reference"; readonly phase: "evaluate" | "render"; readonly message: string }
        | { readonly kind: "program"; readonly side: string; readonly message: string }
        | { readonly kind: "execute"; readonly side: string; readonly sql: string; readonly message: string }
      ```
      Check `for (const labeled of labeledStatements(program.roots))` for `part.fused.length > 0` before calling `sentRows`, failing fast with `kind: "program"`.
    - **What it deletes & makes impossible:** Deletes `executeFailure`'s `refusal.stage -> side` punning, all bare setup-phase string literals, and wasted SQL execution + row assembly on fused programs. Makes conflating setup failures, lowering/program shape violations, and SQL execution errors impossible.

> **Verdict: ADAPTED** (S-TEST, small, P4). The stage and side union belongs with tests-oracle.1#6. Separately, the fused check (test/support/oracle/runner.ts:823) runs after the program executed, so a fused part fails as an execute failure after spending the run; check every part's fused list when the program is built, before anything runs. At `test/support/oracle/runner.ts:823`.

> **Status:** fixed 20f12a63 — a fused attachment fails its lowering (unfused) in lowerSide and before runProgram sends anything; the stage/side union landed with tests-oracle.1 #6 at 19d4970e.

11. **`slotValue` collapses 6 failure modes into `undefined`, duplicates `array_in` escaping, and `StatementRows` splits `heading` into parallel arrays while recomputing `schemaCodes` and `statementOutput` (`test/support/oracle/runner.ts`: `slotValue`, `paramValues`, `partTexts`, `runProgram`)**
    - **Why it matters:**
      - `slotValue` returns `string | undefined`, collapsing missing parameter name, scalar/relation kind mismatch, out-of-bounds `part.index`, missing column name, and all 5 write/page-only slot kinds (`member`, `nestedRows`, `admission`, `page`, `rank`) into one `undefined`, which `paramValues` turns into an opaque `no value for a ${slot.kind} placeholder` (dropping `slot.param` and `column.name`).
      - After finding `at` in `p.heading` via `Arr.findFirstIndex`, `slotValue` re-indexes `p.heading` with a runtime-throwing `elementAt`, recomputes `schemaCodes(c.schema)` on every slot and every statement in `runProgram`, and hand-rolls `array_in` escaping inline while its own comment cites `test/support/arrays.ts` (two implementations of one concept).
      - `runProgram` computes `statementOutput(part.role, part.heading, ...)` a second time (after `partTexts` already computed it), duplicates `codes: schemaCodes(c.schema)` on every `StatementRows` instead of once on `Run`, and splits `heading` into parallel `columns` and `types` arrays (allowing mismatched lengths).
    - **Concrete change:** Narrow query statement slots to `QueryParamSlot` (or return `Result.Result<string, SlotError>` naming `param`, `column`, and reason); compute `const codes = schemaCodes(c.schema)` once per case, store `codes` on `Run`, and pass it into `paramValues`/`slotValue`; import the single `array_in` literal formatter from `test/support/arrays.ts`; store `heading: ReadonlyArray<Column>` on `StatementRows` instead of parallel `columns` + `types`, computing `statementOutput` once per part.
    - **What it deletes & makes impossible:** Deletes the `string | undefined` error collapse, the 5 dead write/page slot arms (if narrowed to `QueryParamSlot`), the throwing `elementAt(p.heading, ...)` re-lookup, inline `array_in` escaping, redundant `schemaCodes` / `statementOutput` calls, and parallel `columns`/`types` arrays. Makes `columns.length !== types.length`, per-statement `Codebook` drift, and array-escaping divergence impossible.

> **Verdict: ADAPTED** (S-TEST, small, P4). slotValue (test/support/oracle/runner.ts:710) returns undefined for every reason a slot lacks a value because SentProgram's slots are ConservativeParamSlot. Narrow SentProgram's slots to DeclaredParamSlot (packages/engine/src/lower/conservative/types.ts:421) and return a Result naming the missing parameter; arrays.ts holds only array readers, so there is no duplicated array_in escaping to remove. At `test/support/oracle/runner.ts:710`.

> **Status:** fixed 20f12a63 — slotValue takes a DeclaredParamSlot and answers Result<string, NoParamValue> naming the parameter and what it lacks; the dead write and page arms are deleted; no array_in escaping is duplicated, as the verdict reads.

12. **Two `Result` vocabularies (`Result.Result` vs `{ ok, value, error }`), home-rolled `CaseName`, and `runLabelledOracle`'s example contract (`test/support/oracle/runner.ts`: `lowerSide`, `runOracle`, `runLabelledOracle`, `runNamed`)**
    - **Why it matters:** Violates SKILL.md ("use the representation vocabulary the repository already has — `Option`, `Result` — don't home-roll a second one") and CONTRIBUTING.md Doctrine #2:
      - `paramValues` and `referenceStatements` return Effect `Result.Result`, while `Lowering.lower` and `factStatements` return a home-rolled `{ ok: true, value } | { ok: false, error }` unpacked manually in `lowerSide` and `runNamed`.
      - `CaseName` (`{ kind: "unlabelled" } | { kind: "labelled"; label: string }`) is a home-rolled `Option.Option<string>`.
      - `runLabelledOracle` explicitly documents itself as running *"a hand-built case its suite names"*, which directly contradicts CONTRIBUTING.md Doctrine #2 banning hand-built examples.
    - **Concrete change:** Cut `Lowering.lower` and `factStatements` over to `Result.Result` so `runNamed` consumes them directly via `Effect.fromResult` (deleting `if (!facts.ok)` / `r.ok ? ...`). Delete `runLabelledOracle`, `LabelledCase`, and `CaseName` if their callers are banned hand-built examples (converting those callers to generators/boxes); if a legitimate non-example caller (e.g. a runner self-test) requires a label, replace `CaseName` with `Option.Option<string>` on a single `runOracle` entry point.
    - **What it deletes & makes impossible:** Deletes the second `Result` shape, manual `.ok` branching, the home-rolled `Option` type `CaseName`, and the duplicate `runLabelledOracle` wrapper.

> **Verdict: REJECTED**. Engine.Result {ok, value, error} is the Effect-free engine's own vocabulary, so lowerSide meeting it at the boundary (test/support/oracle/runner.ts:226) is intended. CaseName is covered by tests-oracle.1#10, and runLabelledOracle's callers label searches over drawn sketches (test/pg/recursion/graph/seed-sites.test.ts:83, test/pg/compute/float-binding.test.ts:105). At `test/support/oracle/runner.ts:226`.

> **Status:** wrong — Engine.Result is the engine's own vocabulary met at the boundary, as the verdict reads; at 19d4970e lowerSide and caseInstallation meet it through the adapter's one door, fromEngine (adapter/engine.ts).

13. **`runOracle` docstring contradicts the single-statement multiplexed execution model (`test/support/oracle/runner.ts`: `runOracle`)**
    - **Why it matters:** Step 2 of `runOracle`'s doc comment claims the runner *"run[s] every statement of its program in order, each placeholder filled from the case's parameter values, a relation parameter as its arrays, and an attachment's parent keys from the rows its parent statement delivered"*. The actual implementation (`runProgram`, `sentRows`, `slotValue`) executes **one** multiplexed SQL statement (`program.statement.sql.text`), splits its single result set into parts via `partRuns(program.parts, ...)`, and never feeds parent statement keys into child placeholders (`slotValue` handles only `scalar` and `relation` slots). A misleading contract doc causes contributors and test authors to reason about a multi-round-trip parent-key pipeline that no longer exists.
    - **Concrete change:** Replace step 2 of `runOracle`'s doc comment to accurately state that each lowered side runs its program's single multiplexed statement with scalar and relation parameter placeholders, demultiplexes the captured text rows by `program.parts` (`partRuns`), and assembles each delivered part via `codec/delivery.ts`.
    - **What it deletes & makes impossible:** Deletes the stale multi-statement/parent-key description so the documented contract matches the code.

> **Verdict: ACCEPTED** (S-TEST, small, P4). runOracle's step 2 (test/support/oracle/runner.ts:939-942) says every statement of the program runs in order with an attachment's parent keys filled from its parent's rows, while the runner sends one multiplexed statement and splits its rows by part (partRuns). Rewrite step 2 to the single statement split by parts. At `test/support/oracle/runner.ts:939`.

> **Status:** fixed 19d4970e — runOracle's step 2 reads the program's one statement (shapes/index.ts PartedStatement), its rows divided into its parts' runs as the runtime divides them (sentRows).
