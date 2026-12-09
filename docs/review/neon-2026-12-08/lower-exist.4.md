# Neon review: lowering: existence optimization and regions (call 4 of 5)

Call `lower-exist.4`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `packages/engine/src/lower/shapes/region/index.ts (lines 1194 to 1675; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **Unsound `plain` fencing pushes predicates and `Among` memberships into `WHERE` past ungrouped aggregates, ordered-set aggregates, window functions, and set-returning functions (`packages/engine/src/lower/shapes/region/index.ts`, `chainedSelect` -> `itemOf`, lines 1277–1306)**
   - **Why it matters:** `plain` checks `body.kind === "core"`, `distinct === false`, `groupBy.length === 0`, `having === undefined`, `with`/`orderBy`/`limit`/`offset` absent, and `body.targets.length === columns.length`, then inlines `body.targets[j].expr` into `body.where` and `amongAt(i)`. In SQL evaluation order, ungrouped aggregates (`SELECT count(*) FROM t`), ordered-set aggregates (`percentile_cont(...) WITHIN GROUP (...)`), window functions (`OVER (...)`), and set-returning functions all sit between `WHERE` and `DISTINCT` even when `groupBy` is empty. Pushing an outer predicate into `body.where` causes:
     1. **PostgreSQL errors** whenever `inside(i)` or `amongAt(i)` mentions the aggregate, window, or SRF column (`aggregate/window/set-returning functions are not allowed in WHERE`).
     2. **Silent wrong results** even when `inside(i)` only mentions a *different* column: filtering before a window function corrupts ranks/frames/partitions, and filtering before an ungrouped aggregate turns 0 matching rows into 1 row (e.g. `count(*) = 0`).
     3. **Subquery duplication** when a target expression contains a scalar subquery and `p.part.alias.col` appears multiple times across `inside(i)` and `amongAt(i)`.
     4. **Silent fallback to an unbound alias** (`at.get(e.column) ?? e` paired with unchecked `body.targets[j]?.expr`): if a column ever misses `at`, `p.part.alias.col` is emitted verbatim *inside* its own subquery.
   - **Concrete change:** Replace the boolean `plain` check plus index-zipped `at` map with a single parser `plainFencable(query: Select): { readonly core: SelectCore; readonly targets: ReadonlyMap<string, Expr> } | undefined` that succeeds only when:
     - `query` has no `with`/`orderBy`/`limit`/`offset` and `body.kind === "core"` with `distinct === false`, `groupBy.length === 0`, `having === undefined`;
     - every target in `body.targets` has a single resolved output name and contains no aggregate, ordered-set aggregate, window expression, or set-returning function (and no subquery for any column actually substituted into `inside(i)` / `amongAt(i)`, or conservatively no subquery in any target);
     - `targets` is built directly from `body.targets` (not zipped by index `j` against `selectColumns(query)`).
     Inside `inPlace`, look up `defined(plain.targets.get(e.column), ...)` instead of `?? e`.
   - **What it deletes & prevents:** Deletes `body.targets.length === columns.length`, unchecked `body.targets[j]?.expr`, and the `?? e` fallback. Makes invalid `WHERE` pushdowns across aggregation/window/SRF boundaries and silent unbound-alias leaks impossible.

> **Verdict: ADAPTED** (S-LOWER, small, P2). The `plain` test in lower/shapes/region/index.ts:1277-1287 checks only the FROM/WHERE shape, not whether the targets hold an aggregate, window, set-returning or volatile expression, so an ungrouped aggregate occurrence can pass as plain and get a WHERE pushed into it (an empty input then yields a count-0 row wrongly, or 42803). The classification already exists: sql/pull-up.ts:160 simpleQuery with flattenable/substitutable (181-212), which also builds the column map. Reuse it here instead of Neon's new parser. At `packages/engine/src/lower/shapes/region/index.ts:1277`.

> **Status:** fixed bb935056 — a fenced step is read in place only through sql/pull-up.ts simpleColumns (region readInPlace), its targets parsed once, each column one target's and none an aggregate, window, set-returning or VOLATILE call; no DAG reaches such a target there today (a Group is lowered with its GROUP BY, group/index.ts groupingOf), so no witness is red at main and the fix is the representation.

2. **Per-column `!holds` filtering before `amongOnce` causes unsound tuple splitting (wrong results), redundant `DISTINCT` driving scans, duplicate self-equated/`correlationValued` memberships, and `O(C^2 * O)` cubic runtime (`packages/engine/src/lower/shapes/region/index.ts`, `restrictedParts` & `amongOnce`, lines 1479–1604)**
   - **Why it matters:** `restrictedParts` treats `equal` (independent per-column scalar equality) and `among` (atomic per-`rows` tuple membership) uniformly in one flat array and filters `!holds(p, { column: b.column, value: e.value })` per column before `amongOnce`. This creates five distinct bugs:
     1. **Soundness bug (wrong results):** If occurrence `p` binds `(a, b)` for `among(R, ...)` and already `holds` `a` (e.g. from a `RowSite` or partial sub-region restriction) but not `b`, `!holds` drops `a` and keeps `b`. `amongOnce` emits only `p.b ∈ π_b(R)` instead of `(p.a, p.b) ∈ R`, weakening tuple membership to independent marginals and admitting cross-product rows `(a, b) ∉ R`.
     2. **Redundant `DISTINCT` scan bug (contradicts `amongOnce`'s contract):** If occurrence `p1` in `order` already `holds` all entries of `R` that `p2` binds, `!holds` hides `p1` from `amongOnce`, so `amongOnce` emits a redundant `Among` on `p2`.
     3. **Duplicate `Among` columns and memberships:** An occurrence binding two columns to the same variable class (e.g. `edge(x, x)`) emits both columns into the same `Among` (`(e.a, e.b) IN (SELECT DISTINCT id, id FROM R)`). And `correlationValued` (lines 1599–1603) bypasses `amongOnce` altogether, emitting a duplicate `Among` on `c.e` even when an occurrence in `order` already binds `classOf(c.v)` (since `fixed` only omits join equalities for `equal`, not `among`).
     4. **Silent predicate drop while `fixed` is active (line 1592):** `p.map.get(b.column)` silently returns `undefined` -> `[]` instead of defecting, even though `fixed` already suppressed inter-occurrence join equalities for that class.
     5. **Cubic complexity (`O(C^2 * O)`):** `amongOnce` loops over every column (`C`), inside which it scans `order` (`O`), inside which it runs `columns.find` (`C`) AND `entriesOf` (`columns.flatMap`, `C`), plus `[...a].every(...)` allocating an array copy of the set on every comparison—all to recompute a per-`(part, rows)` decision for every column.
   - **Concrete change:** Partition `entries` by `e.value.kind` (`"equal"` vs `"among"`) in `restrictedParts` so `amongOnce` never sees `"equal"` entries:
     ```ts
     type AmongBinding = {
     	readonly type: Type
     	readonly column: Expr
     	readonly at: Extract<ColumnValue, { readonly kind: "among" }>
     	readonly entry: ColumnEqualities[number]
     }
     ```
     - **`equal` path:** Emit per-binding unless `holds(p, { column: b.column, value: e.value })`, using `defined(p.map.get(b.column), ...)` instead of silently skipping `undefined`; plus all matching `correlationValued`.
     - **`among` path:** Index `order` once (`orderIndex: ReadonlyMap<PlacedOccurrence, number>`). Group by `e.value.rows`, and for each `p` in `order` collect:
       - `bound`: `Map<ColumnEqualities[number], AmongBinding>` (keeping **one** binding per entry/class on `p`, preventing duplicate columns on self-equated bindings);
       - `held`: `Set<ColumnEqualities[number]>` (entries in `bound` where `holds(p, ...)` is true).
       Evaluate dominance **once per `(rows, p)`** (not per column), using size-checked subset tests (`a.size <= b.size` iterating `a`, no `[...a]` copies):
       - Skip `p` if **any** `q` in `order` already satisfies `bound(p) ⊆ held(q)` (fixes redundant scans).
       - Otherwise emit `p`'s **entire** `bound(p)` (never subtracting `held(p)`, fixing unsound tuple splitting) iff no other `q` in `order` has `bound(p) ⊂ bound(q)` or (`bound(p) = bound(q)` and `orderIndex(q) < orderIndex(p)`).
     - **`correlationValued` for `among`:** Only emit entries whose variable class is bound by no occurrence in `order`.
   - **What it deletes & prevents:** Deletes both `at.kind === "equal"` branches inside `amongOnce`, the repeated `columns.find`/`columns.flatMap`/`order.indexOf`/`[...a]` allocations, and the silent `x === undefined ? []` drop. Makes partial-tuple degradation, redundant `Among` emissions on already-held occurrences, duplicate self-loop `Among` columns, and cubic scaling impossible.

> **Verdict: ADAPTED** (S-LOWER, small, P2). amongOnce/restrictedParts (lower/shapes/region/index.ts:1477-1575) drop held columns one column at a time (the `!holds` filter near 1549), so a tuple only partly held is stated as independent per-column memberships, weaker than (a,b) in R, while the reader relies on the restriction being the tuple. Filter by holds per (occurrence, rows) group and state the whole tuple unless every column is held. The dedupe and performance parts are minor and the self-loop duplicate is harmless. At `packages/engine/src/lower/shapes/region/index.ts:1549`.

> **Status:** fixed c7b8a6f5 — restrictedParts parts equal from among entries and amongOnce decides once per (rows, occurrence) what an occurrence holds and states (AmongBound), skipping one whose entries a step before it holds (ten redundant DISTINCT scans gone from qti-pie's ledger), one column per class, a correlation's value stated only where no step binds its class; Neon's wrong-answer case is none: a split tuple's rest is a superset the restriction admits by design (context.ts restrictedBy, met exactly by the condition it serves), and held entries are not restated (stated-once).

3. **Non-derived `FromItem`s (`table`, `cteRef`) before a `keyset` step silently drop all their columns (`columns = []`), crashing with `defect` or emitting invalid SQL (`packages/engine/src/lower/shapes/region/index.ts`, `chainedSelect` lines 1265–1271 & 1425–1428, `chainSelect` lines 1646–1649)**
   - **Why it matters:** Line 1426 computes `const columns = item.kind === "derived" ? selectColumns(item.query) : []` for every placed step (including `"lead"`, `"free"`, and `"keyset"` steps), even though `regionParts` can produce non-derived `FromItem`s (`table` or `cteRef`, which is why `chainSelect` explicitly exempts `lead` from its `apart` check and why line 1421 manually supplies `columns` for `cteRefAs(held, alias)`). Whenever any non-derived step precedes a `keyset` step:
     - If it is the only step before the `keyset`, `carried` is empty and line 1365 crashes with `defect("region ...'s key set read after a step of at least one column")`.
     - If another derived step also precedes the `keyset`, `carried` silently drops every column of the non-derived step; the `held` CTE omits them, `renames` omits them, and downstream `WHERE`/`SELECT` or the `keySet` CTE emits dangling references to the vanished table alias (invalid SQL).
     The same missing representation forces `itemOf` (line 1266) and `chainSelect` (`apart`, line 1646) to reject non-derived steps even though `fencedRead` (`LATERAL (SELECT inner.c ... FROM <item> AS inner WHERE ... OFFSET 0)`) works on any aliased `FromItem` (`table`, `cteRef`, `derived`), as `chainedSelect`'s own doc comment describes.
   - **Concrete change:** Store the exposed SQL columns and aliased item directly on `PlacedOccurrence` when `regionParts` constructs it:
     ```ts
     type PlacedOccurrence = {
     	readonly occurrence: Occurrence
     	readonly item: AliasedFromItem // TableFromItem | CteRefFromItem | DerivedFromItem
     	readonly alias: string
     	readonly columns: ReadonlyArray<string>
     	readonly map: ReadonlyMap<string, Expr>
     }
     ```
     In `chainedSelect`, use `p.part.columns` at line 1426 and in `itemOf` (running the `plain` in-place check only when `item.kind === "derived"`, and using `fencedRead` with `{ ...item, alias: inner }` for all other aliased `FromItem`s once `isNonEmpty(p.part.columns)`).
   - **What it deletes & prevents:** Deletes all three `item.kind === "derived" ? selectColumns(item.query) : []` rediscoveries (lines 1265, 1426, 1648) and the `item.kind !== "derived"` rejection in `itemOf` and `chainSelect`'s `apart` check. Eliminates silent column loss before `keyset` steps and lifts the artificial derived-only restriction on fencing.

> **Verdict: ADAPTED** (S-LOWER, small, P3). cteRef items (lower/shapes/share/keyed.ts:609) and semi-join items (semi-join/exists.ts:391) are placed with `columns: []` (region/index.ts:1265, 1426, 1648), so a keyset step after them cannot rebind their columns and the chain ICEs on an unbound name. Carry the column names on PlacedOccurrence/FromSource once, from the map each item is built with, instead of re-deriving them. At `packages/engine/src/lower/shapes/region/index.ts:1426`.

> **Status:** fixed 1802469d — PlacedOccurrence carries its item's column names (match-region regionParts, from InputSource columns), so chainedSelect and chainSelect re-derive none and a fenced step reads in place only a derived item, fencing any other at its columns; no region reaches a non-derived item today (every occurrence's item is cx.sourceAs's derived table; the cteRef items named stand in their own lowerings), so no witness is red at main and the fix is the representation.

4. **Flat `HeldChain` plus parallel `keySets`, `holding`, and split `KeySet` arrays admit illegal chains, silently drop missing keysets, and force `chainSelect` to pass a throwaway `freshCtes<RelNode>()` (`packages/engine/src/lower/shapes/region/index.ts`, `chainedSelect` lines 1213–1244 & 1355–1422, `chainSelect` lines 1653–1674)**
   - **Why it matters:** Violates SKILL.md #1 (make illegal states unrepresentable) and #3 (no fallbacks):
     - `HeldChain.steps` puts `"lead"`, `"free"`, `"fenced"`, and `"keyset"` in one flat array, admitting empty chains, `"fenced"`/`"keyset"` at step 0 (crashing at line 1365), and `"lead"` after step 0.
     - `keySets` is a parallel `ReadonlyMap<Occurrence, KeySet>` separate from `plan.steps`: line 1355 (`p.read === "keyset" ? keySets.get(p.occurrence) : undefined`) **silently degrades** a `"keyset"` step with a missing map entry to a `"free"` step instead of failing, and silently ignores entries for non-`"keyset"` steps.
     - `KeySet.from` and `KeySet.columns` are two separate `ReadonlyArray`s, admitting empty keysets (runtime `defect` at line 1403) and length mismatches between `from` and `columns`.
     - `chainedParts(parts.occurrences, plan)` strips `s.read`, forcing `chainedSelect` to rebuild `readOf = new Map(...)` and re-extract it with `defined(readOf.get(part.occurrence), ...)` (line 1241).
     - `chainSelect` has no `"keyset"` steps, yet must pass `noKeySets` and allocate an unused `freshCtes<RelNode>()` that would silently discard CTEs if a keyset step ever entered its plan.
   - **Concrete change:** Make the chain plan and keyset carry their own invariants:
     ```ts
     type KeySet = {
     	readonly name: string
     	readonly keys: NonEmptyReadonlyArray<{
     		readonly occurrence: Occurrence
     		readonly column: string
     		readonly as: string
     	}>
     }
     type DirectStep = ChainStep & { readonly read: "free" | "fenced" }
     type KeyedStep =
     	| DirectStep
     	| (ChainStep & { readonly read: "keyset"; readonly keySet: KeySet })
     type ChainPlan =
     	| { readonly kind: "direct"; readonly lead: ChainStep; readonly rest: ReadonlyArray<DirectStep> }
     	| {
     			readonly kind: "keyed"
     			readonly lead: ChainStep
     			readonly rest: ReadonlyArray<KeyedStep>
     			readonly holding: CteTable<RelNode>
     	  }
     ```
     Pair `plan` steps with `parts.occurrences` in one lookup (`Map<Occurrence, PlacedOccurrence>`) without discarding `read`.
   - **What it deletes & prevents:** Deletes `keySets` and `holding` as separate parameters of `chainedSelect`, `noKeySets` and `freshCtes<RelNode>()` in `chainSelect`, `readOf` and `defined(readOf.get(...))`, the silent `keySets.get(...)` fallback, and the empty-keyset `defect` (line 1403). Makes empty chains, step-0 fencing/keysets, orphan/missing keysets, mismatched keyset columns, and silently discarded CTEs unrepresentable.

> **Verdict: ADAPTED** (S-LOWER, small, P3). chainKeySets (lower/shapes/region/index.ts:949-1015) builds one KeySet per keyset step in a separate map, total by construction but not by type, which forces the defects near 1365 and 1403, noKeySets, and freshCtes in chainSelect. Fold the KeySet into a StepRead `keyset` variant with NonEmpty bindings (atKeySet already returns fenced when there are none). Neon's ChainPlan direct/keyed split is more than this needs. At `packages/engine/src/lower/shapes/region/index.ts:949`.

> **Status:** fixed 1802469d — HeldChain is { lead, rest }, a rest step's StepRead fenced, free or keyset carrying its KeySet (NonEmpty keys, each binding with its CTE column, its row site and its CTE table), built by keySetOf; chainKeySets, noKeySets, StepKey, the "lead" read, readOf and both key set defects are gone, and chainSelect passes no throwaway CTE table.

5. **Stringly-typed `Map<string, Expr>` `renames`, dummy-query `renameItem` hack, and unvalidated two-pass `keySet.from` resolution (`packages/engine/src/lower/shapes/region/index.ts`, `chainedSelect`, lines 1327–1347 & 1384–1419)**
   - **Why it matters:**
     - `renames` is typed `Map<string, Expr>` keyed by `` `${table}.${column}` ``. Widening values from column refs to `Expr` forces a runtime `at.kind === "column"` check at line 1388; string-concatenating keys allocates a template string for every `column` expression traversed and breaks if a column name contains `.`.
     - `renameItem` wraps a `FromItem` in a fake `SELECT true FROM <item>` just to call `transformQuery`, then unwraps `body.kind === "core" ? body.from[0] : undefined` with `defined(...)`—allocating a throwaway query even on `cteRefAs(held, alias)` which holds no expressions.
     - Lines 1394–1416 resolve `keySet.from` against *all* of `parts.occurrences` (including steps *after* the keyset!), then run **two** separate `transformExpr` traversals (`rename` to `alias`, then a second pass replacing `alias` with `keyAlias`). If `k.occurrence` was not materialized in `held` (out-of-order keyset or uncarried occurrence), `x.table === alias` is false and the keyset CTE silently emits invalid SQL referencing an out-of-scope table alias (`SELECT DISTINCT other.col FROM held AS keyAlias`).
   - **Concrete change:**
     - Type `renames` as `Map<string, Map<string, { readonly table: string; readonly column: string }>>` (table alias -> column name -> renamed column ref), with a small `renamedCol(renames, table, column)` lookup.
     - Add/use `transformFromItem(item, hooks)` directly (identity on `table`/`cteRef`, transforms `derived.query` and join conditions) in place of `renameItem`'s dummy `SELECT true` wrapper.
     - Resolve each keyset key directly against `renames` into `keyAlias` in **one** `transformExpr` pass, and `defect` if any column in `region` remains outside `keyAlias` (catching out-of-order or uncarried `keySet` sources immediately).
   - **What it deletes & prevents:** Deletes `` `${x.table}.${x.column}` `` key construction, `at.kind === "column"` check, the dummy `operandSelect(core([target(lit.bool(true))], ...))` + `defined(...)` hack, and the second `transformExpr` pass on keyset targets. Makes `.`-collision, silent out-of-scope keyset CTE aliases, and wasted dummy-query allocations impossible.

> **Verdict: ADAPTED** (S-LOWER, small, P4). The rename map (lower/shapes/region/index.ts:1327-1347) is keyed by a joined `${table}.${column}` string, which the Code rules replace with a TupleMap, and renameItem wraps the item in a dummy SELECT to reach the transform. Use `new Transform(hooks).fromItem` (sql/transform.ts:488) directly. Neon's out-of-order claim is harmless: keySet.from occurrences always precede the step (keyBindings reads `before`). At `packages/engine/src/lower/shapes/region/index.ts:1327`.

> **Status:** fixed 1802469d — renames is a TupleMap of [table, column] to [table, column] walked by one Transform (expressions and items through Transform.fromItem, no SELECT true wrapper), and each key column is read at the step before its key set that binds it, a defect where none does (none today, as the verdict says).

6. **`O((T + M) * P^2)` term and membership bucketing with duplicate `stepOf(t)` and impossible `placed[stepOf(t)]?.read` (`packages/engine/src/lower/shapes/region/index.ts`, `chainedSelect`, lines 1246–1259 & 1429–1435)**
   - **Why it matters:** `stepOf` linearly scans all `P` steps of `placed`, `inside(i)` and `amongAt(i)` linearly scan all `T` terms and `M` memberships on every step, and line 1431 re-implements `inside(i)` inside the step loop while calling `stepOf(t)` **twice** per `(step, term)` pair (`stepOf(t) === i && placed[stepOf(t)]?.read !== "fenced"`), using optional chaining `?.` to look up `placed[i]` even though `p` is the loop variable in scope. Total cost is `O((T + M) * P^2)` instead of linear `O(P + sum(|reads|))`.
   - **Concrete change:** Compute `stepIndex = new Map(placed.map((p, i) => [p.part.alias, i]))` once (replacing `within: Set<string>` as well). In one linear pass over `terms` and `parts.among`, compute each item's max `stepIndex` (dropping items with any alias absent from `stepIndex`) and push directly into `termsAt: Array<Array<Expr>>` and `amongAt: Array<Array<Among>>` indexed by step. In the loop, replace lines 1429–1435 with:
     ```ts
     if (p.read !== "fenced") {
     	appendAll(pending, termsAt[i])
     	appendAll(pendingAmong, amongAt[i])
     }
     ```
   - **What it deletes & prevents:** Deletes `within`, `stepOf`, `inside`, `amongAt` closures, the duplicate `stepOf(t)` call, and the impossible `placed[stepOf(t)]?.read` optional chain. Cuts placement cost from `O((T + M) * P^2)` to `O(P + sum(|reads|))`.

> **Verdict: ACCEPTED** (S-LOWER, small, P4). Each chain step rescans every term and membership for its own, and stepOf is evaluated twice for one term with `placed[stepOf(t)]?.read` at lower/shapes/region/index.ts:1447. Bucket terms and memberships by step once before the loop, as Neon says. At `packages/engine/src/lower/shapes/region/index.ts:1447`.

> **Status:** fixed bb935056 — each step's terms and memberships bucketed once by step (stepAt, termsAt, amongAt), stepOf once per term, the impossible `placed[stepOf(t)]?.read` gone.

7. **`chainSelect` validates then discards proof (`defined(read[i])`), picks target columns in arbitrary region order instead of chain order, lowers before pure checks, and duplicates `chainedParts` (`packages/engine/src/lower/shapes/region/index.ts`, `chainSelect`, lines 1626–1675)**
   - **Why it matters:** Violates SKILL.md #2 (parse, don't validate) and causes suboptimal SQL:
     - `read` is `Array<Target | undefined>`, validated with `!read.every((t) => t !== undefined)`, then indexed back by `i` and unwrapped with `defined(read[i], "a target's column")` (line 1666).
     - `placed` is filtered from `lowered.occurrences` via `chain.includes(p.occurrence)` (`O(N * M)`), keeping `lowered.occurrences` order rather than `steps` order. When two occurrences in the chain bind the same variable class, `.at(0)` can pick a column from a later `fenced` LATERAL subquery instead of the `lead` step—preventing PostgreSQL from applying `SELECT DISTINCT` directly over the lead's index/order.
     - `regionParts(region, cx, env, ...)` runs and allocates aliases before checking the pure AST precondition that every step occurs in `region` and every target's variable class is bound by `steps`.
     - `chainedParts(lowered.occurrences, plan)` is computed twice (line 1659 and inside `chainedSelect` line 1236) in addition to `placed` at line 1631.
   - **Concrete change:**
     1. Before calling `regionParts`, verify from `region`, `steps`, and `regionVarClasses(region)` that every step is distinct and in `region.occurrences` and every target's class is bound by some step in `steps`.
     2. Order `placed` by `steps` (building `byOcc = new Map(lowered.occurrences.map((p) => [p.occurrence, p]))` once) and pass the already-ordered placed steps into `restrictedParts` and `chainedSelect`.
     3. Parse `targets` directly into `resolvedTargets: NonEmptyReadonlyArray<Target> | undefined` (searching `placed` in chain order, lead first), returning `undefined` if any target fails to resolve; pass `resolvedTargets` straight to `distinctCore` without `defined(read[i], ...)`.
   - **What it deletes & prevents:** Deletes `defined(read[i], "a target's column")`, the `O(N * M)` `chain.includes(...)` filter, the duplicate `chainedParts` call, and wasted `regionParts` lowering on unchainable requests. Guarantees target columns come from the earliest step in the chain and makes out-of-sync target/read indexing unrepresentable.

> **Verdict: ADAPTED** (S-LOWER, small, P4). chainSelect (lower/shapes/region/index.ts:1626-1674) looks each step's targets up with defined(read[i]) instead of holding them parsed. Parse the targets once, before regionParts, to a NonEmpty array in chain order and drop the defined calls; members of a class are equated, so `.at(0)` is not wrong, only unproved. At `packages/engine/src/lower/shapes/region/index.ts:1626`.

> **Status:** fixed 40e99859 — chainSelect parses each target before regionParts to the first step of its chain binding its class (the lead first), NonEmpty (everyDefined) or undefined, and reads it at that step's part through one partsOf map shared with chainedParts; defined(read[i]), the chain.includes filter and the duplicate parts map are gone; .at(0) was never wrong (the region equates a class's members), only unproved.
