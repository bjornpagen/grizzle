# Neon review: grizzle's test suite: judges, budgets, plans and the SQL verifier (call 1 of 2)

Call `tests-support.1-r2`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `test.config.ts`
- `test/support/judge.ts (with line numbers)`

## Findings (verbatim)

1. **Defect**: `judgedStatementsIn` flattens `if` branches and probe-guard `whenFound` wrappers (`whenFound(guardQuery, [whenFound(ruleQuery, [raise])])`) into an unguarded list of `JudgedStatement`s, discarding both the `if` condition and the outer probe guard's query. `judgeRun` then checks only whether any block parameter is non-`"{}"` and unconditionally runs `EXPLAIN ANALYZE` on every flattened `RuleStatement`. As a result, (a) probe-guard queries are never explained or measured by `judgeRun`/`judgeWorkOf`, so a full scan or regression in a probe guard is invisible to work/plan gates; (b) guarded rule queries are measured even when their probe guard returned 0 rows or their `if` branch was not taken (and both `if` and `else` branches are measured as if both ran); and (c) checking only `const [first] = s.body; first.kind === "raise"` silently drops any `whenFound` whose `raise` is preceded by another statement.
   - **Where**: `test/support/judge.ts:198-222`, `test/support/judge.ts:467-473`, `test/support/judge.ts:546-562`, `test/support/judge.ts:1067-1119`.
   - **Change**: Represent a block's executable steps as a guarded tree rather than flattening guards away:
     ```ts
     export type BlockStep =
     	| { readonly kind: "probe"; readonly query: OperandSelect; readonly then: ReadonlyArray<BlockStep> }
     	| { readonly kind: "if"; readonly branches: ReadonlyArray<{ readonly cond: Expr; readonly body: ReadonlyArray<BlockStep> }>; readonly else: ReadonlyArray<BlockStep> }
     	| { readonly kind: "rule"; readonly query: OperandSelect; readonly raise: Raise }
     ```
     Add a `{ readonly kind: "probe"; ... }` variant to `JudgeStatement` (or measure a `BlockStep` tree in `judgeRun`). When `judgeRun` executes a `"probe"` step, it `EXPLAIN ANALYZE`s `step.query`, records its `JudgePlan`, and descends into `step.then` only when `plan.actualRows > 0` (already reported by `EXPLAIN ANALYZE`, zero extra round-trips). For `"if"`, evaluate branch conditions against the block's bound variables and descend only into the taken branch. Detect a raising `whenFound` by the presence of a direct `raise` in `s.body` rather than `s.body[0]`. *(Note: `analysis/theory/query.ts` and external callers of `judgeStatementsOf`/`judgeWorkOf` were not attached and will need to handle the `"probe"` arm exhaustively.)*
   - **Deletes**: Guard-stripping flattening in `judgedStatementsIn` (`test/support/judge.ts:210-222`) and the `s.body[0].kind === "raise"` assumption.
   - **Makes impossible**: Probe-guard full scans escaping work/plan budgets unseen, and false-positive plan measurements on rule queries behind unsatisfied probe guards or untaken `if`/`else` branches.

2. **Defect**: `undoneRead`, `undoneValues`, and `givenIn` corrupt SQL `NULL`, leak `unknown` with silent fallbacks, hardcode a fixed 2-slot `DETAIL`/`HINT` channel, and allow PostgreSQL dollar-quote breakout on row data:
   - `undoneRead` (`757-765`, `776-778`) transports values through `RAISE ... USING DETAIL = cast(detail, types.text), HINT = cast(hint, types.text)` and `GET STACKED DIAGNOSTICS`. In PostgreSQL PL/pgSQL, a `NULL` `DETAIL`/`HINT` comes back from `GET STACKED DIAGNOSTICS` as `""` (empty string), indistinguishable from `""`.
   - `undoneValues` (`787-794`) returns `{ detail: rows[0]?.[0] ?? null, hint: rows[0]?.[1] ?? null }`, which stays typed as `unknown` and silently papers over empty rows with `null`.
   - `runsNow` (`1049`) and `judgeRun` (`1081`) test `a !== "{}"`, so both `""` (from a `NULL` variable) and `null` evaluate to `true`, causing `judgeRun` to execute the block and crash PostgreSQL with `malformed array literal: ""`.
   - `givenIn` (`800`) hides `unknown` behind a silent fallback `typeof text === "string" ? text : "{}"`, turning SQL `NULL` or bad values into `"{}"` (which is also invalid for non-array `TypeRef`s).
   - `undoneRead` (`771`, `780`) uses a fixed dollar-quote delimiter `$gz_judge_read$`. Because `givenIn` splices row text via `lit.text(...)` into `block`, and PostgreSQL dollar quotes terminate on the first matching tag even inside single-quoted string literals, any row value containing `$gz_judge_read$` causes a syntax error.
   - Hardcoding 2 output slots forces `setValue` (`828`) and `partValue` (`985`) to pass dummy `lit.text("", types.text)` for `hint`, and forces `judgeRun` (`1098-1103`) to execute `by` in `undoneRead` once per target variable in `run.into`.
   - **Where**: `test/support/judge.ts:722-725`, `test/support/judge.ts:750-833`, `test/support/judge.ts:967-990`, `test/support/judge.ts:1049`, `test/support/judge.ts:1075-1112`.
   - **Change**:
     - Parameterize `undoneRead` over `outputs: Arr.NonEmptyReadonlyArray<Expr>` and raise a single `DETAIL` equal to `ARRAY[cast(e1, text), ..., cast(en, text)]::text` into one GUC (`grizzle.judge_read`). PostgreSQL's `text[]` text format is never `NULL` itself and losslessly separates `NULL`, `""`, and `"{}"`.
     - Generate a dollar-quote tag guaranteed absent from `block` (e.g., `$gz_judge_read$`, appending `_` until `!block.includes(tag)`).
     - Read back in `undoneValues` via `SELECT v FROM pg_catalog.unnest(pg_catalog.current_setting('grizzle.judge_read')::text[]) WITH ORDINALITY AS u(v, i) ORDER BY i` and parse once at the boundary into `ReadonlyArray<Option.Option<string>>` (asserting row count equals `outputs.length` and every cell is `string | null` — no `JSON.parse`, no `any`).
     - Type `givenIn(name: string, type: TypeRef, value: Option.Option<string>)` to emit `cast(lit.text(value.value, types.text), type)` on `Some` and a typed SQL `NULL` literal (`#compiler/sql/ast.ts`, unattached) on `None`.
     - Replace `a !== "{}"` with `hasRows(v: Option.Option<string>): boolean => Option.isSome(v) && v.value !== "{}"`.
     - Extract all `run.into` targets in a single `setValue` call instead of `Effect.forEach(planned.sets, ...)`.
   - **Deletes**: `undoneReadSettings.hint`, the `hint` parameter of `undoneRead`, both dummy `lit.text("", types.text)` arguments (`828`, `985`), the `?? null` fallback (`793`), the `typeof text === "string" ? text : "{}"` fallback (`800`), `unknown` values throughout `walkedOf`/`partValue`/`setValue`/`nettedValue`/`argumentValue`/`judgeRun`, and per-target `setValue` re-execution (`1098-1103`).
   - **Makes impossible**: `NULL`-to-`""` corruption causing false non-empty delta checks, silent `"{}"` substitution for `NULL` or wrong types, dollar-quote breakout from generated row values, and re-running a multi-target `INTO` statement once per target variable.

3. **Defect**: Three hand-rolled recursive `PlStatement` walkers disagree on which compound statement kinds they traverse, so every one of them misses real AST containers:
   - `sets` (`693-715`) descends into `forQuery`, `case`, and `if`, but returns `false` for `wholeReads` (`708`) and `whenFound` (`707`) even though both carry `.body: ReadonlyArray<PlStatement>` (confirmed at `133` and `220`).
   - `judgedStatementsIn` (`207-222`) uses non-exhaustive `if` checks and silently drops `wholeReads`, `case`, and `forQuery` (and any future compound `PlStatement`).
   - `loggedDeltas` (`116-145`) descends into `if` and `wholeReads`, but returns `[]` for `case`, `forQuery`, and `whenFound`. Additionally, `loggedDeltas` (`126-129`) filters out `judgeLogColumns.prev`, `judgeLogColumns.of`, and `judgeLogColumns.locks` by spelling three individual keys instead of excluding all values of `judgeLogColumns`, so adding a fourth metadata column to `judgeLogColumns` silently reports it as a delta name.
   - **Where**: `test/support/judge.ts:116-145`, `test/support/judge.ts:207-222`, `test/support/judge.ts:693-715`.
   - **Change**: Extract one exhaustive `childStatementsOf(s: PlStatement): ReadonlyArray<PlStatement>` covering every `PlStatement` kind (`if` -> branches + else, `case` -> whens [and `else` if present in `#compiler/sql/ast.ts`, unattached], `forQuery` -> body, `wholeReads` -> body, `whenFound` -> body, leaf kinds -> `[]`), and implement `loggedDeltas`, `sets`, and block walking over it. Replace the three individual `c !== judgeLogColumns.*` checks with `const logMetaColumns: ReadonlySet<string> = new Set(Object.values(judgeLogColumns))`.
   - **Deletes**: Three separate, inconsistent recursive traversals of `PlStatement` and the hardcoded 3-column `judgeLogColumns` exclusion list.
   - **Makes impossible**: Dropping nested statements inside `wholeReads`/`whenFound`/`case`/`forQuery` in any walker, silently ignoring a newly added compound `PlStatement` kind, or misclassifying a newly added `judgeLogColumns` column as a delta.

4. **Defect**: `judgeRun` re-walks the delta log and re-runs all nettings and part bodies on every parameter of every statement (6 SQL round-trips and 2 subtransaction rollbacks per parameter per statement), re-evaluates a block's parameters between statements of the same block, strips all `if` statements before the first walk to work around splitting the walk from netting across two subtransactions, and leaks `routineAdviceHeld` session state from pure value reads:
   - Across all read-only `kind: "rule"` statements (Phase B), `filledBy(statement)` is empty and the delta log never changes, yet `judgeRun` (`1080`) calls `argumentValue` -> `partValue` -> `walkedOf` + `n.dispatch` from scratch for every parameter of every statement. The same waste occurs across multiple parameters of a single statement in `boundQuery` (`1027`) and `runsNow` (`1046`).
   - Inside a multi-statement upkeep block (`routine`), Statement 1's `EXPLAIN ANALYZE` writes to the stored table and triggers its capture into the delta log, and then line `1080` re-evaluates `routine`'s parameters for Statement 2 against the mutated log instead of reusing the arguments bound when `routine` was entered (violating PL/pgSQL call semantics).
   - `walkedOf` (`870`) drops every `s.kind === "if"` before the first walk only because rolling back `walkedOf`'s subtransaction before running `partValue`'s subtransaction invalidates anchor-moved `ctid`s; if any other `if` precedes the first walk, it is silently deleted.
   - `walkedOf` (`873`) and `partValue` (`965`) execute `routineAdviceHeld(judge.fn)` / `routineAdviceHeld(part.fn)` on the session for pure data reads, leaving callers of `boundQuery`, `runsNow`, and `nettedValue` with the session's plan advice silently overwritten by `part.fn`'s advice instead of `routine.fn`'s. *(Note: `test/support/advice-held.ts` was not attached.)*
   - **Where**: `test/support/judge.ts:851-886`, `test/support/judge.ts:935-1050`, `test/support/judge.ts:1067-1119`.
   - **Change**:
     - Run the judge's walk, netting dispatch, and part prefix inside a single `undoneRead` subtransaction (keeping `ctid`s valid without stripping `if`s), using Finding 2's multi-output `undoneRead` to return all needed variables of a netting or part at once, without calling `routineAdviceHeld` during value extraction.
     - Maintain a log-epoch cache inside `judgeRun` that reuses extracted argument values across all statements in the same epoch and invalidates only after an `"upkeep"` statement executes.
     - Bind each block's parameter values once at entry to the block so later statements in the same block reuse the entry arguments alongside `set` locals.
   - **Deletes**: Separate `walkedOf` subtransactions and the `s.kind !== "if"` filter (`870`), `routineAdviceHeld` calls in `walkedOf` (`873`) and `partValue` (`965`), the unexported `argumentValue` alias (`1007-1011`, identical to `partValue`), and $O(\text{statements} \times \text{params})$ redundant log walks and netting dispatches.
   - **Makes impossible**: Quadratic log-walk/netting overhead across Phase B, mid-block parameter drift after an upkeep statement writes, silent deletion of non-anchor `if` statements in `walkedOf`, and wrong-routine plan advice leaking out of `boundQuery`/`runsNow`/`nettedValue`.

5. **Defect**: `Installation` is never parsed once into a structured judge representation, causing `JudgeFunction` to discard its `PlFunction`, lumping four distinct routine roles (`judge`, `netting`, `part`, `block`) into one flat list, duplicating `JudgedStatement`/`RuleStatement` and `JudgedPlan`/`JudgePlan`, and repeating full-DDL linear scans everywhere:
   - `JudgeFunction` (`62-68`) drops the `PlFunction` it was constructed from, forcing duplicate construction in `functionNamed` (`74-81`) and `judgeFunctionsOf` (`93-100`) and forcing `createdOf` (`728-739`) to re-scan `installation.statements` in `setValue`, `walkedOf`, `nettingDispatchOf`, and `partValue`.
   - `judgeFunctionsOf` (`86-104`) uses a string-prefix check (`Str.startsWith(`${judge}_`)`) and mixes the judge, nettings, parts, and blocks in one array. Downstream code then guesses roles ad hoc: `walkedOf` (`856`) and `nettingDispatchOf` (`911`) construct `JudgeFunction`s for every routine just to find `identity.ruleJudge()`; `partSetting` (`896`) searches all functions (including `judge` and `blocks`), relying on statement order so nettings appear before parts; `partValue` (`940`) probes `part.params.has(nettedNames.tids)` and rebuilds `declared` to linearly scan variable types (`945-964`).
   - `judgedStatementsOf` (`225`) discards `routine` via `judgeBodiesOf` while `judgedDeltaReadsOf` (`606`) keeps it in `RuleStatement`, forcing `judgedPlans` (`1125-1148`) to reverse-engineer each statement's `routine` by pointer equality (`s.query === statement.query`), wrap into `RuleStatement`, call `judgeRun`, and strip `JudgePlan<RuleStatement>` back into the duplicate type `JudgedPlan` (`620-623`).
   - `rowTypesOf(installation)` (`148`) re-scans all DDL statements on every `capturedDeltasOf` call and on every `FromSource` in `arrayReadOf` (`406`); `upkeepRuns` (`1165`) computes upkeep statements for every stored relation in the schema only to filter to one `relation`; `rowProbeStatementsOf` (`235`) lacks the `new Set` deduplication that `upkeepFunctionsOf` (`278`) applies to `installation.identities`; and `functionNamed` (`73`) ignores `s.name.schema` (unlike `createdOf` at `733`).
   - **Where**: `test/support/judge.ts:55-104`, `test/support/judge.ts:148-174`, `test/support/judge.ts:225-240`, `test/support/judge.ts:273-284`, `test/support/judge.ts:399-420`, `test/support/judge.ts:559-632`, `test/support/judge.ts:728-739`, `test/support/judge.ts:853-964`, `test/support/judge.ts:1125-1168`.
   - **Change**:
     - Store `readonly created: PlFunction` on `JudgeFunction` and build it through one `judgeFunctionOf(fn: PlFunction)` helper.
     - Parse `installation` once into an indexed `CompiledJudge`:
       ```ts
       export interface CompiledJudge {
       	readonly judge: JudgeFunction
       	readonly nettings: ReadonlyArray<JudgeFunction>
       	readonly parts: ReadonlyArray<JudgeFunction>
       	readonly blocks: ReadonlyArray<JudgeFunction>
       	readonly functionsByName: ReadonlyMap<string, JudgeFunction>
       	readonly rowTypes: ReadonlyMap<string, ReadonlyArray<string>>
       }
       type DeltaProducer =
       	| { readonly kind: "netting"; readonly fn: JudgeFunction }
       	| { readonly kind: "part"; readonly fn: JudgeFunction }
       ```
       Classify functions via `installation.identities` (assuming all judge roles are recorded there; `#compiler/core/identity.ts` and `#compiler/physical/install/compile.ts` were not attached) or once at parse time, and key `functionsByName` by schema-qualified name (`printObjectName`).
     - Attach `routine` directly to `RuleStatement`, unify `judgedStatementsOf` and `judgedDeltaReadsOf`, and delete `JudgedPlan` and `judgedPlans` so callers use `judgeRun` directly.
     - Factor `upkeepStatementsFor(compiled, installation, relation)` for both `upkeepJudgeStatementsOf` and `upkeepRuns`, and deduplicate `rowProbeBlock` identities the same way as `upkeepFunctionsOf`.
   - **Deletes**: `createdOf`, `JudgedPlan`, `judgedPlans` (and its `routineOf` pointer-equality reverse lookup), `judgedDeltaReadsOf`, duplicate `JudgeFunction` construction, the `isPart` boolean probe, `partValue`'s `declared` array reconstruction and linear type lookup (`945-964`), and repeated full-DDL scans in `rowTypesOf`/`functionNamed`/`judgeFunctionsOf`.
   - **Makes impossible**: Pointer-equality reverse-lookup mismatches, `partSetting` matching `judge` or a `block`, schema-less function name collisions, duplicate row-probe statements, and $O(\text{DDL} \times \text{FROM})$ / $O(\text{DDL} \times \text{params})$ quadratic scanning.

6. **Defect**: `Planned` represents a SQL query/statement as a printing closure (`sql: (transform: Transform) => string`) instead of AST data, so `judgeRun` runs the full SQL printer and scope checker (`sql/scope.ts`) twice per statement — once inside `readVariables(planned.sql, routine)` only to discard the printed string, and again to send to `EXPLAIN ANALYZE`. Alongside this, `boundOver` allocates a fresh `new Transform(...)` and runs a linear `Arr.findFirstIndex` for every single `plVar` leaf node encountered by an outer `Transform` in both `boundQuery` and `judgeRun`.
   - **Where**: `test/support/judge.ts:505-543`, `test/support/judge.ts:649-690`, `test/support/judge.ts:1026-1033`, `test/support/judge.ts:1085-1110`.
   - **Change**:
     - Reify `Planned` as data:
       ```ts
       type PlannedBody =
       	| { readonly kind: "found"; readonly query: OperandSelect }
       	| { readonly kind: "query"; readonly query: OperandSelect }
       	| { readonly kind: "statement"; readonly statement: Statement }
       ```
       with exhaustive `walkPlanned(body, transform)` (AST walk only, no printing) and `printPlanned(body, transform)` (single transform + print).
     - Replace `boundOver` and both duplicate `new Transform({ ... expr: (x) => (x.kind === "plVar" ? boundOver(x, ...) : x) })` blocks with one `bindTransform(bound)` backed by a `Map<string, Expr>` built once.
   - **Deletes**: `boundOver` (`649-663`), duplicate `Transform` wrappers in `boundQuery` (`1028-1031`) and `judgeRun` (`1093-1096`), and the discarded SQL print + scope check at `judgeRun` line `1086`.
   - **Makes impossible**: Triggering SQL printing and scope validation during read-only variable discovery, and per-`plVar` `Transform` allocations.

7. **Defect**: `measuredWork` reports `scannedWork(p.plan)` instead of `readWork(p.plan)`, ignoring every `"CTE Scan"` row — even though `readWork` (`1185-1196`) exists specifically to catch correlated CTEs scanned whole on every loop, and upkeep statements themselves use `WITH` CTEs (`upkeepWriteOf`, `328-334`). In addition, `scannedTableOf` (`1179-1182`) identifies table scans with a negative string-suffix check (`n.nodeType !== "Bitmap Index Scan" && Str.endsWith(" Scan")(n.nodeType)`) rather than a closed vocabulary of PostgreSQL 19 table-scan node types, and `scannedRowsOf` (`1171-1172`) duplicates the row formula of `#bench/harness/explain.ts`'s `scannedRows` under a nearly identical name with different loop semantics (per-loop vs total).
   - **Where**: `test/support/judge.ts:5-12`, `test/support/judge.ts:1170-1205`, `test/support/judge.ts:1254-1262`.
   - **Change**: Move `scannedTableOf` (using a closed `as const` set of PG 19 table-scan node types: `"Seq Scan"`, `"Index Scan"`, `"Index Only Scan"`, `"Bitmap Heap Scan"`, `"Tid Scan"`, `"Tid Range Scan"`, `"Sample Scan"`), per-loop/total `scannedRows`, and `readWork` into `#bench/harness/explain.ts` as the single owner of `PlanNode` metrics. Switch `measuredWork` to `readWork(p.plan)` (and delete `scannedWork` if no unattached caller genuinely requires excluding repeated `CTE Scan` rows). *(Note: `#bench/harness/explain.ts` and external callers of `scannedWork` were not attached.)*
   - **Deletes**: Duplicate `PlanNode` metric helpers in `judge.ts`, the negative `!== "Bitmap Index Scan" && endsWith(" Scan")` heuristic, and the metric split between `measuredWork` and `readWork`.
   - **Makes impossible**: Quadratic `CTE Scan` loops passing judge work budgets unreported through `measuredWork`, or drift between `judge.ts` and `explain.ts` on scan-node classification.

8. **Defect**: `judgeStatementName` passes `raisedRule(statement.statement)` — which returns `Option.Option<string>` — straight to `Formatter.format(...)`, printing Effect's `Option` structural representation (`some("...")` / `none()`) into report strings instead of the rule name.
   - **Where**: `test/support/judge.ts:4`, `test/support/judge.ts:369-377`, `test/support/judge.ts:1240-1252`.
   - **Change**: Parse the rule name into a required `readonly rule: string` field on `JudgedStatement` at construction (failing closed with `defined` if a judged `RAISE` lacks `USING CONSTRAINT`, consistent with lines `231` and `369`) — or, if unnamed raises are legitimately possible, unwrap `raisedRule` with `Option.match` rather than `Formatter.format`.
   - **Deletes**: The `Formatter` import (`4`, unused anywhere else in the file) and `Option` wrapper formatting at `1247`.
   - **Makes impossible**: Leaking Effect's `Option` representation into rule test names and failure reports.

9. **Defect**: `arrayReadOf` and `tablesReadBy` duplicate delta-unnest detection, neither verifies that `source.call` is actually `unnest`, and `tablesReadBy` omits the `rowTypes` membership check — so any `FROM fn(v)` where `v` is a `plVar` of any `named` `TypeRef` (a domain, enum, or non-delta composite) is misclassified as a delta in `RuleStatement.deltas` / `UpkeepStatement.deltas`. Also, `storedTablesReadBy` requires callers to pass `routine: JudgeFunction` even though stored-table extraction never touches `routine`.
   - **Where**: `test/support/judge.ts:383-464`.
   - **Change**: Extract one shared `deltaUnnestOf(source, routine, rowTypes)` helper that checks `source.kind === "function"` first (removing the redundant check on line `407`), verifies `source.call` is `unnest`, resolves `args[0]` via `deltaOfVariable`, and looks up `rowTypes.get(delta)` (returning `undefined` for non-delta named types). Use it in both `arrayReadOf` and `tablesReadBy`. Split `storedTablesIn(walk)` from `tablesReadBy` so `storedTablesReadBy(query)` takes only `query`.
   - **Deletes**: Duplicate `FromSource` delta extraction in `tablesReadBy` (`448-452`), the redundant `source.kind !== "function"` guard (`407`), and the unused `routine` parameter of `storedTablesReadBy`.
   - **Makes impossible**: Misclassifying non-delta named types (domains/enums) as deltas in `tablesReadBy`, or positionally mapping non-`unnest` SRF output columns onto delta row-type attributes.

10. **Defect**: `test/support/judge.ts` duplicates compiler-owned closed vocabularies as raw strings, uses a fragile negative check in `isUpkeepPart`, hand-writes raw SQL in `foundQueryOf`, and leaves `upkeepReadsOf` non-exhaustive:
    - Six internal PL/pgSQL variable names from `physical/ddl/rules.ts` (`__tids`, `__tags`, `__netted_tids`, `__netted_tags`, `__tag`, `__due`) are spelled as string literals (`839-840`, `918`, `978`) even though line `837` cites `rules.ts judgeNames`.
    - `isUpkeepPart` (`266`) writes `part === "units" ? second !== "lost" && second !== "gained" : second === part`, hardcoding `"lost"` and `"gained"` negatively; adding any fourth member `p` to `upkeepParts` matches `p` under both `"units"` and `p`, causing `upkeepFunctionsOf` to return `p`'s functions twice.
    - `foundQueryOf` (`366-367`) concatenates raw SQL `` `SELECT EXISTS ${printExpr({ kind: "subquery", query })}` `` instead of printing a `Select` AST via `printPlannedQuery` (violating CONTRIBUTING.md "SQL is printed, never written").
    - `upkeepReadsOf` (`349-352`) checks `m.kind === "delete"` and `m.kind === "insert"` with `if`, silently returning `[]` for any other `Modified` variant (such as `update`).
    - **Where**: `test/support/judge.ts:257-267`, `test/support/judge.ts:343-353`, `test/support/judge.ts:366-367`, `test/support/judge.ts:839-840`, `test/support/judge.ts:918`, `test/support/judge.ts:978`.
    - **Change**: Export `judgeNames` from `#compiler/physical/ddl/rules.ts` and import it in `judge.ts` *(file not attached)*. Give `"units"` an explicit part tag in `identity.storedUpkeep` (`#compiler/core/identity.ts`, unattached) so `isUpkeepPart` is uniformly `named.parts[1] === part` (or at minimum negate against `upkeepParts.filter((p) => p !== "units")`). Build `foundQueryOf` as a `Select` AST printed through `printPlannedQuery`. Replace the `if` chain in `upkeepReadsOf` with an exhaustive `switch (m.kind)`.
    - **Deletes**: Six duplicated PL/pgSQL variable names, hardcoded `"lost"`/`"gained"` negation, raw SQL concatenation in `foundQueryOf`, and non-exhaustive branching in `upkeepReadsOf`.
    - **Makes impossible**: Silent drift when `rules.ts` renames a judge variable, duplicate upkeep functions when `upkeepParts` grows, raw SQL bypassing the AST printer, and silently ignored `Modified` kinds in `upkeepReadsOf`.

11. **Defect**: `committedJudged` attaches `Effect.onError(..., () => Effect.ignore(session.rollback))` inside the `for` loop on each `session.query` individually and leaves `yield* session.commit` unguarded. An interruption between statements or during `commit`, or a non-server `commit` failure, exits without rolling back and leaks an open transaction on the pooled `session` (contrast with `judgeWorkOf` immediately above it, which wraps the entire post-`begin` body in one `Effect.onError`).
    - **Where**: `test/support/judge.ts:1212-1234`, `test/support/judge.ts:1265-1275`.
    - **Change**: Wrap the entire post-`begin` body of `committedJudged` (both the `for` loop and `yield* session.commit`) in one `Effect.onError(..., () => Effect.ignore(session.rollback))` — or share a single transaction-bracket helper between `judgeWorkOf` and `committedJudged`.
    - **Deletes**: Per-iteration `Effect.onError` wrapping in `committedJudged` (`1272`) and duplicate transaction-abort boilerplate.
    - **Makes impossible**: Leaking an open transaction on `session` when interrupted between statements or during `commit`.

12. **Defect**: `test.config.ts` has both a representation defect in `smallStackModules` and an internal documentation contradiction:
    - Two categories of tests with different stack requirements (default-stack rewrite universe tests vs small-stack generative rewrite tests) share one flat directory `test/unit/lower/rewrite/` (34 files in the manifest). Because runner globs support only `*` and `**`, `smallStackModules` maintains a manual allow-list of 10 filenames (`59-68`), so any new generative rewrite module added to `test/unit/lower/rewrite/` silently misses the small-stack gate unless manually added to `test.config.ts`. *(Note: the individual file listing of `test/unit/lower/rewrite/` was not attached, so some of the other 24 files may already be omitted unintentionally.)*
    - Lines `45-46` state small-stack modules run "on that stack alone", while lines `80-81` state they run "a second time on small-stack workers" — a direct contradiction in the same file *(actual runner behaviour lives in `@bjornpagen/testing/runner`, unattached)*.
    - **Where**: `test.config.ts:45-52`, `test.config.ts:59-68`, `test.config.ts:80-81`.
    - **Change**: Separate `test/unit/lower/rewrite/` into two subdirectories reflecting the execution split (e.g. `test/unit/lower/rewrite/universe/` for default-stack universe tests and `test/unit/lower/rewrite/passes/` for small-stack generative tests), replacing the 10 manual paths in `smallStackModules` with one glob `"test/unit/lower/rewrite/passes/**/*.test.ts"`. Reconcile the contradictory JSDoc (`45-46` vs `80-81`) with `@bjornpagen/testing/runner`.
    - **Deletes**: All 10 hand-enumerated `test/unit/lower/rewrite/*.test.ts` entries in `smallStackModules` (`59-68`) and the false stack-execution claim.
    - **Makes impossible**: Newly added generative rewrite tests silently escaping the small-stack gate due to a forgotten manual entry in `test.config.ts`.
