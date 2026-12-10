# Neon review: grizzle's test suite: judges, budgets, plans and the SQL verifier (call 1 of 2)

Call `tests-support.1-r3`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `test.config.ts`
- `test/support/judge.ts`

## Findings (verbatim)

1. **Probe-guard queries are silently discarded and unmeasured, while guarded rule tests run unconditionally (`test/support/judge.ts`: `JudgedStatement`, `judgedStatementsIn`, `RuleStatement`, `judgeRun`, `judgeWorkOf`, `runsNow`).**
   - **Why it matters:** `JudgedStatement` forces every extracted `whenFound` to carry `raise: Raise`. Because a probe guard (`whenFound` whose `body` does not start with `raise`) raises nothing, `judgedStatementsIn` throws `s.query` away and flattens `s.body` into a flat list of raising leaves. This creates two real test-oracle bugs: (a) a performance regression (such as a sequential scan or quadratic join) inside a probe guard is never explained or counted by `judgeRun` / `judgeWorkOf`, so it cannot fail any budget test; (b) `judgeRun` unconditionally explains every guarded inner rule query even when its probe guard returned 0 rows (and `runsNow` ignores guards), measuring work PostgreSQL's real judge skips.
   - **Concrete change:** Represent the block's probe tree directly instead of flattening away guards:
     ```ts
     export type JudgeCheck =
     	| { readonly kind: "rule"; readonly query: OperandSelect; readonly raise: Raise }
     	| {
     			readonly kind: "probeGuard"
     			readonly query: OperandSelect
     			readonly guarded: ReadonlyArray<JudgeCheck>
     	  }
     ```
     Extend `JudgeStatement` with a `ProbeGuardStatement` arm (`readonly kind: "probeGuard"`, carrying `routine`, `query`, `deltas`, `stored`, `guarded: ReadonlyArray<RuleStatement | ProbeGuardStatement>`). In `judgeRun`, explain each `probeGuard` query, record its `JudgePlan` in the returned plans, and descend into `guarded` only when `plan.actualRows > 0`. Update `runsNow` and `judgeStatementName` exhaustively over the new arm.
   - **What it deletes & prevents:** Deletes the silent discarding of `s.query` in `judgedStatementsIn`. Makes unmeasured probe-guard regressions and explaining unreached guarded rule queries impossible to write.

> **Verdict: ADAPTED** (S-TEST, large, P2). Duplicate of tests-support.1-r2#1. The guard is an IF EXISTS (whenExists, rules.ts:1280), not a whenFound with a non-raise body, and judgedStatementsIn (judge.ts:211-216) drops its condition. Same change as there: a guard arm explained as EXISTS, descending only when true, with rule-guard.fixtures.ts guardsOf folded in. At `test/support/judge.ts:207`.

> **Status:** fixed 1ae9e2d0 — as tests-support.1-r2#1: RuleStatement.guard, explained first as an EXISTS, the test explained only where it holds a row; guardsOf folded in.

2. **`undoneRead` / `undoneValues` / `givenIn` silently corrupt `NULL`, leak uncommitted subtransaction writes and stale values on `RETURN`, and propagate `unknown` with a `"{}"` fallback (`test/support/judge.ts`: `undoneRead`, `undoneValues`, `givenIn`, `undoneReadSettings`, `nettedValue`, `argumentValue`, `setValue`, `runsNow`, `judgeRun`).**
   - **Why it matters:** Three compounding bugs in the `undoneRead` transport violate "parse at the boundary" and "no fallbacks":
     1. In PL/pgSQL, `RAISE ... USING DETAIL = CAST(var AS text)` collapses SQL `NULL` into `""` in `PG_EXCEPTION_DETAIL`. Both `runsNow` and `judgeRun` test `a !== "{}"`, so `""` (or `null`) evaluates as non-empty and then crashes PostgreSQL with `22P02: malformed array literal: ""` when bound as an array parameter.
     2. `undoneValues` returns `{ detail: rows[0]?.[0] ?? null, hint: rows[0]?.[1] ?? null }` typed as `unknown`, leaking `unknown` through `partValue`, `nettedValue`, `argumentValue`, `setValue`, `boundQuery`, `set`, and `given`, until `givenIn` papers over it with `typeof text === "string" ? text : "{}"` (silently fabricating an empty array literal even for non-array types or failed reads).
     3. `undoneRead` appends `raised` to `body` and never clears its GUCs beforehand. If any statement in `walk`, `part.body`, or `by` executes `RETURN` before reaching `raised`, the `DO` block exits *normally*: the subtransaction **commits** instead of rolling back (leaving `n.dispatch` rows or an upkeep `DELETE` applied), and `undoneValues` silently returns the **stale GUC from the previous `undoneRead` call**.
   - **Concrete change:** Replace the two-slot `detail`/`hint` protocol with one `text[]` array slot:
     ```ts
     const undoneReadSetting = "grizzle.judge_read" as const

     const undoneRead = (
     	created: PlFunction,
     	declare: ReadonlyArray<PlDeclaration>,
     	body: ReadonlyArray<PlStatement>,
     	outputs: ReadonlyArray<Expr>
     ): string => { /* rewrite every `return` in `body` to `raised` via Transform;
     	raise DETAIL = CAST(ARRAY[CAST(e1 AS text), ...] AS text);
     	clear `undoneReadSetting` to '' before BEGIN so missing EXCEPTION is caught */ }

     const undoneValues = <E>(
     	values: Values<E>,
     	expectedCount: number
     ): Effect.Effect<ReadonlyArray<string | null>, E> =>
     	/* read `SELECT pg_catalog.current_setting(undoneReadSetting)` — assert non-empty,
     	   then `SELECT v FROM pg_catalog.unnest(pg_catalog.current_setting(...)::text[])
     	   WITH ORDINALITY AS t(v, ord) ORDER BY ord`, narrowing each cell to `string | null`
     	   and asserting `rows.length === expectedCount` */
     ```
     Emit a typed SQL `NULL` literal cast to `type` in `givenIn` when `value === null`, and `cast(lit.text(value, types.text), type)` when `typeof value === "string"`. Change the non-empty array check in `runsNow` and `judgeRun` to `a !== null && a !== "{}"`.
   - **What it deletes & prevents:** Deletes `undoneReadSettings.hint`, every dummy `lit.text("", types.text)` argument, `?? null` in `undoneValues`, `typeof text === "string" ? text : "{}"` in `givenIn`, and every `unknown` return/field type across `walkedOf`, `partValue`, `nettedValue`, `argumentValue`, `setValue`, `set`, and `given`. Makes `NULL`-to-`""` corruption, silent `"{}"` fallbacks, stale-GUC reads, and committed subtransactions on early `RETURN` impossible.

> **Verdict: ADAPTED** (S-TEST, small, P4). Duplicate of tests-support.1-r2#2. NULL is refused loudly by RAISE (pl_exec.c:3899), not collapsed to ''. The stale-GUC claim needs a RETURN in the replayed prefix: rules.ts builds no return statement in the judge, its nettings or its parts (the only one is a trigger's in physical/ddl/definer.ts:55), and the slices end at the setter. Real: unknown and the '{}' fallback (judge.ts:787-800). Same change as r2#2. At `test/support/judge.ts:787`.

> **Status:** fixed 1ae9e2d0 — as tests-support.1-r2#2: undoneValues text at the boundary, failing closed, givenIn's fallback deleted, one undone read per producer under a tag the block does not hold. The NULL claim and the stale-GUC claim are wrong, as the verdict says: RAISE refuses NULL, and no judge, netting or part body holds a RETURN.

3. **`judgeRun` and `partValue` re-walk the delta log and re-run all nettings once per parameter of every statement, overflowing PostgreSQL's 64-subxid cache and drifting block arguments (`test/support/judge.ts`: `judgeRun`, `partValue`, `walkedOf`, `setValue`, `boundQuery`).**
   - **Why it matters:** A performance regression is a bug, and backend CPU is metered against `test.config.ts`'s `runBudgetMillis`. In `judgeRun`, every single parameter of every statement (including skipped blocks, multiple statements of the same block, and all read-only phase B `RuleStatement`s) calls `partValue`, which runs `walkedOf` (3 SQL round trips + 1 `EXCEPTION` subxid) and then `n.dispatch` + `part.body` (3 more SQL round trips + 1 `EXCEPTION` subxid): **6 SQL round trips and 2 subxids per parameter**. Past 32 parameters in one transaction (e.g., 16 two-argument rule tests), `judgeRun` overflows `PGPROC_MAX_CACHED_SUBXIDS = 64` into `pg_subtrans` SLRU. Likewise, `setValue` runs the entire `DELETE` + rollback once per `INTO` variable, and a multi-statement upkeep block re-reads its entry parameters from the mutated log before statement 2 instead of holding the parameters passed on block entry.
   - **Concrete change:** Using the multi-output `undoneRead` from item 2:
     - Maintain a per-log-epoch cache in `judgeRun` (`walked` + `Map<producerFnName, ReadonlyMap<string, string | null>>`), invalidated **only** after an `upkeep` statement executes (never between `RuleStatement`s, and never between statements of the same block).
     - Batch-read all needed outputs of a producer function (netting or part) in **one** `undoneRead` call per producer per epoch (and run `walkedOf` once per epoch).
     - Batch-read all `planned.sets` of an `into` statement in **one** `undoneRead` call instead of `Effect.forEach(planned.sets, ...)`.
     - Bind each block's entry arguments once per block invocation so statement 2 of an upkeep block sees the exact arguments statement 1 entered with.
     - Use the same batched producer reader in `boundQuery`.
   - **What it deletes & prevents:** Deletes $O(\text{statements} \times \text{params})$ repeated `walkedOf` walks and `n.dispatch` runs and per-variable `setValue` re-executions. Reduces phase B from $6 \cdot \sum |params|$ round trips and $2 \cdot \sum |params|$ subxids to $O(\text{distinct parts})$, preventing subtransaction-cache overflow and multi-statement block argument drift.

> **Verdict: ADAPTED** (S-TEST, large, P3). Duplicate of tests-support.1-r2#4 for the repeated walks, which are real waste (judge.ts:1080, 935-991). The subxid-cache overflow is wrong: each undone read's subtransaction is rolled back, aborted subxacts leave the PGPROC cache, and a read-only one is assigned no xid. Same change as r2#4: a per-epoch cache invalidated after upkeep statements, and batched producer reads. At `test/support/judge.ts:935`.

> **Status:** fixed 1ae9e2d0 — as tests-support.1-r2#4: values cached per log epoch, invalidated after an upkeep statement, read once per producer, boundQuery restoring its advice. The subxid-cache overflow is wrong, as the verdict says.

4. **Unparsed `Installation` representation causes repeated AST scraping, prefix-based role guessing, hardcoded compiler variable names, `createdOf` re-scans, and nested `Transform`s (`test/support/judge.ts`: `JudgeFunction`, `functionNamed`, `judgeFunctionsOf`, `createdOf`, `partSetting`, `walkedOf`, `nettingDispatchOf`, `partValue`, `rowTypesOf`, `arrayReadOf`, `tablesReadBy`, `storedTablesReadBy`, `boundOver`, `walkedNames`, `nettedNames`; `#compiler/physical/ddl/rules.ts`).**
   - **Why it matters:** Violates "parse, don't validate", "closed vocabularies live at their owner", and "one implementation per concept":
     - `JudgeFunction` discards the `PlFunction` it was built from, forcing `createdOf` to re-scan `installation.statements` in 4 callers and `partValue` to rebuild `declared` and linear-search it despite `JudgeFunction.typed`.
     - `judgeFunctionsOf` classifies functions via `Str.startsWith(\`${judge}_\`)` and lumps four roles (judge entry, nettings, parts, blocks) into one flat array, forcing `partSetting` to scan every function (including blocks and the judge itself) relying on declaration order, `partValue` to infer role via `part.params.has("__netted_tids")`, and `walkedOf` / `nettingDispatchOf` to re-scan `judgeFunctionsOf` for the judge.
     - Six compiler-owned PL/pgSQL names (`"__tids"`, `"__tags"`, `"__netted_tids"`, `"__netted_tags"`, `"__tag"`, `"__due"`) are hand-spelled in `judge.ts` instead of imported from `#compiler/physical/ddl/rules.ts`; `walkedOf` strips every `if` in the judge prefix with `(s) => s.kind !== "if"`, assuming only the anchor-move `if` can appear.
     - `rowTypesOf` rescans all statements on every `capturedDeltasOf` and `arrayReadOf` call; `tablesReadBy` omits the `rowTypesOf` check so any `FromSource` function call whose first arg is a non-delta named-type `plVar` is misclassified as a delta; `storedTablesReadBy(routine, query)` demands an unused `routine` parameter only to satisfy `tablesReadBy`.
     - `boundOver` constructs a new `Transform` inside another `Transform`'s `expr` hook on every `plVar` leaf and linearly scans `bound`.
   - **Concrete change:**
     - Export `judgeNames` (the single `as const` roster for `__tids`, `__tags`, `__netted_tids`, `__netted_tags`, `__tag`, `__due`) from `#compiler/physical/ddl/rules.ts` and import it in `judge.ts`.
     - Store `readonly create: PlFunction` on `JudgeFunction` (built by one `toJudgeFunction(s: PlFunction)` helper) and parse `Installation` once into a `CompiledJudge` (indexed by `installation.identities` into distinct `judge`, `nettings`, `parts`, `blocks`, `rowProbes`, `captures`, `upkeeps`, and `rowTypes: ReadonlyMap<string, ReadonlyArray<string>>`, cached via `WeakMap<Installation, CompiledJudge>` or passed directly).
     - Split `storedTablesReadBy(query: OperandSelect): ReadonlySet<string>` from delta extraction, and validate delta names against `rowTypes` in `tablesReadBy`.
     - Replace `boundOver` and both duplicate `new Transform` wrappers (`boundQuery`, `judgeRun`) with one `bindVariables(bound): Transform` backed by `ReadonlyMap<string, Expr>`.
   - **What it deletes & prevents:** Deletes `createdOf`, `walkedNames`, `nettedNames`, `boundOver`, duplicate `JudgeFunction` construction, `part.params.has(...)` role guessing, `Str.startsWith` function classification, the dead `routine` parameter on `storedTablesReadBy`, and repeated `rowTypesOf` / `installation.statements` scans. Makes variable-name drift, misclassifying blocks as parts/nettings, and treating non-delta named variables as deltas impossible.

> **Verdict: ADAPTED** (S-TEST, large, P4). Merges tests-support.1-r2#5 (JudgeFunction drops PlFunction, createdOf, rowTypesOf), r2#10 (judgeNames at rules.ts:3397 spelled in judge.ts:839-840, 918, 978), r2#9 (tablesReadBy without the row-type check) and r2#6 (boundOver). All real as cleanups. The walkedOf if-strip is deliberate (judge.ts:847-850). Same changes as those: export judgeNames, keep the PlFunction, share delta extraction, one map-backed binding Transform. At `test/support/judge.ts:62`.

> **Status:** fixed 1ae9e2d0 — as tests-support.1-r2#5, #6, #9 and #10: JudgeFunction keeps its PlFunction (functionsNamedBy), judgeNames exported and read, unnestedDelta shared, boundOver deleted. The walkedOf if-filter is kept, deliberate (anchorMoved).

5. **Duplicate statement/plan types and object-reference recovery let `rowProbeStatementsOf` crash `judgedPlans` at runtime (`test/support/judge.ts`: `JudgedStatement`, `RuleStatement`, `JudgedPlan`, `JudgePlan`, `judgeBodiesOf`, `judgedStatementsOf`, `judgedDeltaReadsOf`, `rowProbeStatementsOf`, `judgedPlans`).**
   - **Why it matters:** `judgedStatementsOf` flattens `judgeBodiesOf`, throwing away each statement's owning `JudgeFunction`, and returns `ReadonlyArray<JudgedStatement>` — the exact same type as `rowProbeStatementsOf`. `judgedDeltaReadsOf` is a redundant alias for `ruleStatementsOf` that keeps `routine`. Then `judgedPlans` takes `ReadonlyArray<JudgedStatement>`, reverse-engineers `routine` by scanning all judge functions for `s.query === statement.query` by object identity, wraps them back into `RuleStatement`, calls `judgeRun`, and strips `JudgePlan<RuleStatement>` down to the duplicate type `JudgedPlan`. Passing `rowProbeStatementsOf(installation)` (or any cloned `JudgedStatement`) to `judgedPlans` compiles cleanly and crashes at runtime in `defined(...)`.
   - **Concrete change:**
     - Give row probes their own type (`RowProbeStatement` carrying its row-probe `routine`, `query`, and `raise`).
     - Make `judgedStatementsOf(installation): ReadonlyArray<RuleStatement>` return `RuleStatement` directly (carrying `routine`), and have callers pass it straight to `judgeRun`, which is already generic over `S extends JudgeStatement` and returns `ReadonlyArray<JudgePlan<RuleStatement>>`.
     - Delete `JudgedPlan`, `judgedPlans`, `judgedDeltaReadsOf`, and `judgeBodiesOf`.
   - **What it deletes & prevents:** Deletes 4 redundant exported symbols/types and the O(N²) `s.query === statement.query` reference-equality lookup. Makes passing a row-probe statement (or detached query) to `judgeRun` a compile-time type error.

> **Verdict: ACCEPTED** (S-TEST, small, P4). Duplicate of the judgedPlans part of tests-support.1-r2#5. judgedPlans (judge.ts:1125-1148) recovers the routine by `s.query === statement.query` and would fail defined() on a row-probe statement from rowProbeStatementsOf (judge.ts:233), which shares the JudgedStatement type. Every judgedPlans caller passes judgedStatementsOf. Returning RuleStatement from judgedStatementsOf and deleting JudgedPlan, judgedPlans and judgedDeltaReadsOf (judge.ts:606) is right; a distinct row-probe type is right too. At `test/support/judge.ts:1125`.

> **Status:** fixed 1ae9e2d0 — judgedPlans, JudgedPlan and judgedDeltaReadsOf deleted; callers run judgeRun over RuleStatements (judgedStatementsOf), and a row probe's statement is a RuleStatement of its own block.

6. **Three hand-rolled `PlStatement` walkers disagree on container variants and silently drop statements inside `wholeReads`, `whenFound`, `case`, and `forQuery` (`test/support/judge.ts`: `loggedDeltas`, `judgedStatementsIn`, `sets`).**
   - **Why it matters:** All three walk `PlStatement` trees, and each misses container variants the others handle:
     - `loggedDeltas` recurses into `if` and `wholeReads`, ignoring `case`, `forQuery`, `whenFound`.
     - `judgedStatementsIn` uses non-exhaustive `if`s (not a `switch`) and recurses only into `if` and `whenFound`, silently dropping any rule test wrapped in `wholeReads`, `case`, or `forQuery`.
     - `sets` recurses into `if`, `case`, `forQuery`, ignoring `wholeReads` and `whenFound` (silently returning `false` for any assignment or `into` inside `wholeReads`).
     Adding a new container `PlStatement` kind causes no compile error in `judgedStatementsIn` and inconsistent failures across the three.
   - **Concrete change:** Define one exhaustive container extractor:
     ```ts
     const childStatementsOf = (s: PlStatement): ReadonlyArray<PlStatement> => {
     	switch (s.kind) {
     		case "if":
     			return [...Arr.flatMap(s.branches, (b) => b.body), ...s.else]
     		case "case":
     			return Arr.flatMap(s.whens, (w) => w.body)
     		case "forQuery":
     		case "wholeReads":
     		case "whenFound":
     			return s.body
     		case "assign":
     		case "into":
     		case "modify":
     		case "perform":
     		case "raise":
     		case "return":
     		case "returnQuery":
     			return []
     	}
     }
     ```
     Build `loggedDeltas`, `sets`, and `judgedStatementsIn` over `childStatementsOf` (or `Transform` for the flat visitors `loggedDeltas` and `sets`).
   - **What it deletes & prevents:** Deletes three inconsistent recursive switches. Makes silently missing statements inside `wholeReads` / `whenFound` / `case` / `forQuery` — or forgetting a new `PlStatement` container variant — a compile-time error in one place.

> **Verdict: ACCEPTED** (S-TEST, small, P4). Duplicate of tests-support.1-r2#3. loggedDeltas (judge.ts:116), judgedStatementsIn (judge.ts:207) and sets (judge.ts:693), plus rule-guard.fixtures.ts:496 guardsOf, each cover different containers. One exhaustive childStatementsOf beside PlStatement in sql/ast.ts is right. At `test/support/judge.ts:116`.

> **Status:** fixed 1ae9e2d0 — as tests-support.1-r2#3: one exhaustive childStatementsOf in test/support/judge.ts, which every walk reads; rule-guard.fixtures.ts guardsOf deleted.

7. **Negative-exclusion identity matching, hardcoded `judgeLogColumns` keys, fragile `ctes[0]` indexing, and silent identity drops (`test/support/judge.ts`: `isUpkeepPart`, `upkeepFunctionsOf`, `rowProbeStatementsOf`, `loggedDeltas`, `upkeepWriteOf`, `upkeepReadsOf`; `#compiler/core/identity.ts`: `identity.storedUpkeep`).**
   - **Why it matters:**
     - `isUpkeepPart` imports `upkeepParts` yet hardcodes `"units"`, `"lost"`, `"gained"` and matches `"units"` negatively (`second !== "lost" && second !== "gained"`). Adding a fourth member `p` to `upkeepParts` silently matches `[relation, p]` under **both** `"units"` and `p`, duplicating and double-running the function in `upkeepFunctionsOf` and `judgeRun`; a `"units"` selection named `"lost"` or `"gained"` is silently misordered.
     - `loggedDeltas` hardcodes `c !== judgeLogColumns.prev && c !== judgeLogColumns.of && c !== judgeLogColumns.locks`; adding a fourth metadata column to `judgeLogColumns` causes `capturedDeltasOf` to treat it as a delta name and crash.
     - `upkeepWriteOf` indexes only `run.statement.with?.ctes[0]` (failing if a helper CTE precedes the `DELETE` or if `into` is a direct `DELETE ... RETURNING`), and `upkeepReadsOf` dispatches with non-exhaustive `if`s on `m.kind`.
     - `upkeepFunctionsOf` and `rowProbeStatementsOf` silently swallow dangling identities via `Option.toArray(functionNamed(...))`.
   - **Concrete change:**
     - Always record `part` explicitly at `parts[1]` in `identity.storedUpkeep` (no implicit `"units"` by absence), reducing `isUpkeepPart` to `named.kind === "storedUpkeep" && named.parts[0] === relation && named.parts[1] === part`.
     - Derive `const logMetaColumns: ReadonlySet<string> = new Set(Object.values(judgeLogColumns))` directly from `judgeLogColumns`.
     - In `upkeepWriteOf`, handle direct `run.statement.kind === "delete"` and otherwise locate the single deleting CTE across `run.statement.with?.ctes` (asserting exactly one); make `upkeepReadsOf` an exhaustive `switch (m.kind)`.
     - Resolve matched upkeep and row-probe identities with `defined(...)` instead of `Option.toArray(...)`.
   - **What it deletes & prevents:** Deletes the hardcoded `"units"`/`"lost"`/`"gained"` strings, the hardcoded 3-column filter, and silent drops of missing functions. Makes double-running a new `upkeepParts` member, misordering `"lost"`/`"gained"` selections, and `judgeLogColumns` drift impossible.

> **Verdict: ADAPTED** (S-TEST, small, P4). Partly a duplicate of tests-support.1-r2#10 (isUpkeepPart) and r2#3 (judgeLogColumns). New and real: upkeepFunctionsOf (judge.ts:283) and rowProbeStatementsOf (judge.ts:237) drop a minted identity whose function is missing via Option.toArray, where defined() would fail closed. upkeepWriteOf's ctes[0] (judge.ts:329) already fails closed through defined() against rules.ts's one-CTE removal. Better change: defined() for those lookups; isUpkeepPart tests the non-units members of upkeepParts in the test, without changing identity names. At `test/support/judge.ts:257`.

> **Status:** fixed 1ae9e2d0 — upkeepFunctionsOf and rowProbeStatementsOf read functionsNamedBy, which refuses a minted identity whose function is missing or created twice; upkeepPartOf tests membership in upkeepParts.

8. **Split-brain plan-work metrics leave judge measurements blind to quadratic `CTE Scan` loops, and `scannedTableOf` uses a negative suffix heuristic (`test/support/judge.ts`: `scannedWork`, `readWork`, `measuredWork`, `scannedRowsOf`, `scannedTableOf`; `#bench/harness/explain.ts`).**
   - **Why it matters:** `readWork` adds `CTE Scan` rows across all loops to `scannedWork` specifically to catch correlated $O(N^2)$ CTE scans, yet `measuredWork` calls `scannedWork` (which sums only `rowsRead + rowsGenerated`). Because compiled rule queries and upkeep statements can materialize CTEs, a correlated `CTE Scan` blowup inside a judge statement passes `measuredWork` completely uncounted. Meanwhile, `scannedTableOf` identifies table scans via `n.nodeType !== "Bitmap Index Scan" && Str.endsWith(" Scan")(n.nodeType)` (a negative exclusion heuristic rather than a closed roster of PostgreSQL table-scan node types), and all four pure `PlanNode` metrics live in `judge.ts` separated from their owner `#bench/harness/explain.ts`.
   - **Concrete change:**
     - Move `scannedRowsOf`, `scannedTableOf`, `scannedWork`, and `readWork` into `#bench/harness/explain.ts` alongside `scannedRows`, `rowsRead`, `rowsGenerated`, and `planNodes`.
     - Define a closed `as const` roster `tableScanNodeTypes` (`"Seq Scan"`, `"Sample Scan"`, `"Index Scan"`, `"Index Only Scan"`, `"Bitmap Heap Scan"`, `"Tid Scan"`, `"Tid Range Scan"`) and a `cteScanNodeType = "CTE Scan"` constant in `explain.ts`, replacing `n.nodeType !== "Bitmap Index Scan" && Str.endsWith(" Scan")(n.nodeType)` and bare `"CTE Scan"`.
     - Unify `scannedWork` and `readWork` (or account for `CTE Scan` loops in `measuredWork`, counting repeated loops `(n.actualLoops - 1) * scannedRowsOf(n)` if single-pass CTEs must not double-count, or full `readWork` everywhere) so no metric is blind to quadratic `CTE Scan` loops.
   - **What it deletes & prevents:** Deletes the negative-exclusion `endsWith(" Scan")` heuristic and the split between read-work and judge-work definitions. Prevents correlated `CTE Scan` regressions in judge queries from escaping work budgets and prevents non-table `* Scan` nodes from being misclassified as heap scans.

> **Verdict: ADAPTED** (S-TEST, small, P3). Duplicate of tests-support.1-r2#7. measuredWork (judge.ts:1261) uses scannedWork, which counts no CTE Scan. Same change: one metric in bench/harness/explain.ts that counts CTE Scan rows beyond the first loop (Neon's own (loops-1) alternative), and scannedTableOf reads explain.ts:928 storedScan. At `test/support/judge.ts:1255`.

> **Status:** fixed 1b5d730b — as tests-support.1-r2#7: bench/harness/explain.ts readWork, counting the rows a CTE's scans read past those its plan yielded, per CTE: the per-scan (loops - 1) count misses the second scan every CTE the compiler holds has (sql/print-once.ts). scannedTableOf reads explain.ts storedScan.

9. **Manual small-stack allowlist in `test.config.ts` silently misses new lowering/rewrite suites, and the file's two docblocks contradict each other on whether small-stack modules run once or twice (`test.config.ts`: `smallStackModules`, `defineRunner`).**
   - **Why it matters:** Because default-stack rewrite-universe tests share `test/unit/lower/rewrite/` (34 files) with the small-stack generated rewrite tests, `smallStackModules` cannot glob `test/unit/lower/**/*.test.ts` and instead fractures it into 5 directory globs plus 10 hand-listed `.test.ts` paths. Any new lowering subdirectory under `test/unit/lower/` or any new generated rewrite pass added to `test/unit/lower/rewrite/` silently runs without `SMALL_STACK` coverage. Separately, `smallStackModules`'s JSDoc states those modules run *"on that stack alone"*, while `defineRunner`'s JSDoc in the same file states they run *"a second time on small-stack workers"* — a direct contract contradiction (and if they actually run twice, wasted CPU against `runBudgetMillis`).
   - **Concrete change:** Move the default-stack rewrite-universe tests out of `test/unit/lower/rewrite/` into a sibling directory (e.g., `test/unit/rewrite-universe/`), and collapse all 15 `test/unit/lower/...` entries in `smallStackModules` into one glob: `"test/unit/lower/**/*.test.ts"`. Reconcile the two docblocks (and runner behavior if it runs them twice) so `smallStack` modules run strictly once on small-stack workers.
   - **What it deletes & prevents:** Deletes 14 manual glob/file entries from `test.config.ts` and the doc contradiction. Makes silently omitting a new lowering or generated rewrite test from small-stack verification impossible.

> **Verdict: ADAPTED** (S-TEST, small, P4). Duplicate of tests-support.1-r2#12. The rewrite allowlist (test.config.ts:67-76) and the doc contradiction (test.config.ts:88-89 versus runner/stack.ts:4-5) are real. The claim that a new test/unit/lower subdirectory escapes is speculative: catalog, conservative, dedup and shapes are all listed. Better change: split rewrite into its universe and passes directories and glob the passes, but keep the rewrite universe off the small stack, as the doc at test.config.ts:55-57 requires, rather than one test/unit/lower/** glob. At `test.config.ts:60`.

> **Status:** fixed 35e65566 — as tests-support.1-r2#12.

10. **`committedJudged` leaks an open transaction on interruption between statements or before commit (`test/support/judge.ts`: `committedJudged`, `judgeWorkOf`).**
    - **Why it matters:** `committedJudged` attaches `Effect.onError(..., () => Effect.ignore(session.rollback))` only to each individual `session.query(sql, [])` call, leaving the gaps after `session.begin`, between statements, and around `session.commit` unprotected (unlike `judgeWorkOf` directly above it, which wraps the entire body after `begin`). An interruption anywhere outside `session.query` leaves the reused `RawSession` in an open transaction.
    - **Concrete change:** Wrap the entire post-`begin` body (loop + `session.commit`) in one `Effect.onError(..., () => Effect.ignore(session.rollback))`, or extract one shared transaction-body helper used by both `judgeWorkOf` and `committedJudged`.
    - **What it deletes & prevents:** Deletes per-statement `Effect.onError` wrapping in `committedJudged` and prevents leaked `INTRANS` sessions on fiber interruption.

> **Verdict: ACCEPTED** (S-TEST, small, P4). Duplicate of tests-support.1-r2#11. judge.ts:1271-1274 guards each query alone, so an interruption between statements or during COMMIT is unguarded. Bracket the whole post-begin body once, shared with judgeWorkOf. At `test/support/judge.ts:1265`.

> **Status:** fixed 1ae9e2d0 — as tests-support.1-r2#11: one inTransaction bracket around the post-BEGIN body, shared by judgeWorkOf and committedJudged.
