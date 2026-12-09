# Neon review: grizzle's test suite: the oracle runner and reference evaluator (call 5 of 8)

Call `tests-oracle.5`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `test/support/oracle/reference/evaluate.ts (lines 655 to 979; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **Collapse `MatchRegion.equalities` into static equivalence-class slots and pre-split occurrence bindings (`test/support/oracle/reference/evaluate.ts`: `equatePass`, `extended`, `occurrencePlan`, `probeOf`, `readingOrder`)**
   - **Why it matters:** Multiple real bugs and representation failures share one root cause — keeping `MatchRegion` variable equalities as an unresolved runtime list (`pending: ReadonlyArray<Equality>`) and keeping variable environments as a dynamic `Map<VarDecl, Value>`:
     - **Real ordering bug in `readingOrder`:** `readingOrder` seeds `given` only from `node.correlated` and adds only `next.o.bindings` to `bound`, completely ignoring `node.equalities`. If `correlated` binds `a`, `node.equalities` equates `a = b`, and `occurrences` is `[o1 (reads c), o2 (reads b, binds c)]`, neither occurrence is considered ready (`b ∉ bound`), so `readingOrder` falls back to `pending[0]` and schedules `o1` before `o2`, failing on unbound `c`. The same happens when `o3` binds `a`, `a = b`, and `o2` reads `b`.
     - **Real mutation-on-failure bug and $O(|E|^2)$-per-tuple cost in `equatePass`:** `equatePass` mutates `values: Map<VarDecl, Value>` in place (`values.set(e.b, a)`) and returns `Option.none()` upon meeting a later disagreement, leaving `values` half-mutated; and because it runs one pass over `pending` returning `left`, a chain of $k$ equalities in reverse order requires $O(k^2)$ passes on every partial match.
     - **Real performance bug in `probeOf`:** `if (fresh.has(b.var)) return Option.none()` disables indexed lookup whenever an occurrence repeats a fresh variable before a bound one (e.g. `(col0 -> x, col1 -> x, col2 -> y)` with `y` already bound), dropping to a nested-loop scan even though `extended` is a pure conjunction over bindings so filtering by `col2 = env[y]` first is semantically identical. Worse, `probeOf` only picks a single bound binding instead of all bound bindings, and misses probes across `node.equalities`.
     - **Discarded static proof & wasted allocation in `extended`:** Because `bound` at each step of `readingOrder` is statically known, `extended` unnecessarily re-checks `next.get(b.var) === undefined` on every binding of every row and unconditionally copies `const next = new Map(values)` *before* checking bindings — allocating and discarding a `Map` copy on every rejected row. Its generic constraint `<B extends { readonly var: VarDecl; readonly column: string }>` never reads `b.column`, forcing `OccurrencePlan["bindings"]` to carry a dead `column: string` field.
     - **Split variable identity:** `equatePass`, `extended`, `occurrencePlan`, and `probeOf` key variables by `VarDecl` object identity, while `readingOrder` keys them by `var.name: string` — violating one representation per concept and silently diverging if two distinct `VarDecl`s ever share a name.
   - **Concrete change:** Precompute a `RegionPlan` once per `MatchRegion` by union-finding `node.equalities` into equivalence classes, mapping every `VarDecl` and variable name through one table (`slotByVar` / `slotByName`) with dense slot indices assigned in topological binding order (`0 .. startWidth - 1` for `correlated`, then contiguous fresh slots per occurrence in `readingOrder`), and pre-partitioning each occurrence's bindings against the statically known `boundCount`:
     ```ts
     interface RegionPlan {
     	readonly startWidth: number
     	readonly startChecks: ReadonlyArray<{ readonly first: number; readonly second: number; readonly type: ScalarType }>
     	readonly slotByVar: ReadonlyMap<VarDecl, number>
     	readonly slotByName: ReadonlyMap<string, number>
     	readonly occurrences: ReadonlyArray<OccurrencePlan>
     }

     interface OccurrencePlan {
     	readonly source: RelNode
     	/** Bindings whose equivalence class is already bound (< boundCount): drives both composite hash probe and linear check. */
     	readonly checks: ReadonlyArray<{ readonly slot: number; readonly index: number; readonly type: ScalarType }>
     	/** Repeated bindings of a fresh equivalence class within this occurrence: row[first] == row[second]. */
     	readonly selfChecks: ReadonlyArray<{ readonly first: number; readonly second: number; readonly type: ScalarType }>
     	/** First binding of each equivalence class newly bound by this occurrence, in slot order. */
     	readonly fresh: ReadonlyArray<{ readonly slot: number; readonly index: number }>
     	readonly constants: ReadonlyArray<{ readonly index: number; readonly type: ScalarType; readonly expr: Expr }>
     }
     ```
     At runtime, the variable environment is a dense `ReadonlyArray<Value>` with no `undefined` holes (`env.length === boundCount`). `readingOrder` tracks equivalence-class slot ids (fixing the missing-equalities bug). Candidate rows are probed on all `checks`, verified against `selfChecks`, and only surviving rows allocate `[...env, ...Arr.map(plan.fresh, (f) => valueAt(row, f.index))]` (or reuse `env` unchanged when `plan.fresh.length === 0`).
   - **What it deletes & eliminates:** Deletes `equatePass`, `extended`, `probeOf`, `OccurrencePlan["bindings"][number]["column"]`, and per-row `Map` cloning. Makes half-mutated environments on failure, missed equality dependencies in `readingOrder`, missed equality/composite probes, and `VarDecl`-vs-name identity drift impossible to write.

> **Verdict: REJECTED**. equatePass mutates finishMatch's own copy (test/support/oracle/reference/evaluate.ts:2041), which a none discards whole, and region variables have distinct names (test/support/oracle/dag-validate.ts:942), so the name and VarDecl keys cannot drift. Equalities apply only when a combination completes (evaluate.ts:2041-2052), so an occurrence reading a variable only an equality gives finds it unbound in every order and refuses through lookup (evaluate.ts:481); reordering fixes nothing. The rest is allocation-level speed, and the planned matcher is held against the nested-loop definition (test/unit/oracle-runner/reference-plans.fixtures.ts:40-51), which a slot rewrite of both paths would give up. At `test/support/oracle/reference/evaluate.ts:659`.

> **Status:** wrong — equatePass mutates finishMatch's own copy, which a none discards whole, and region variables have distinct names (oracle/dag-validate.ts), so the name and VarDecl keys cannot drift; equalities apply only when a combination completes, so no reordering lets an occurrence read a variable only an equality gives, and the planned matcher is held against the nested-loop definition (reference-plans.fixtures.ts NestedLoops).

2. **Fix `readingOrder` clobbering shared `o.source.id` in `bySource`, remove its impossible `defined(...)` guard, and eliminate per-step Set spreads (`test/support/oracle/reference/evaluate.ts`: `readingOrder`)**
   - **Why it matters:**
     - **Real ordering/false-cycle bug:** `const bySource = new Map(Arr.map(node.occurrences, (o) => [o.source.id, o] as const))` overwrites earlier occurrences whenever two occurrences in a `MatchRegion` share the same `source` `RelNode` (`o1.source.id === o2.source.id`, e.g. a self-join over a shared `Base` node). When `readingOrder` scans `o1.constants` (`ownGiven = true`) and sees a column reference to `o1`'s *own* source (`ref.node === o1.source.id`), `bySource.get(ref.node)` returns `o2` (`other !== o1` is true) and spuriously adds `o2` to `o1.after`. If `o2` genuinely depends on a variable `o1` binds, this fabricates a cycle and causes `readingOrder` to fall back to `pending[0]`, scheduling `o2` before `o1`. Any third occurrence reading `o1.source.id` also drops its dependency on `o1`.
     - **Unnecessary runtime guard against an unrepresentable state:** Inside `for (let pending = reads; pending.length > 0;)`, `defined(Option.getOrUndefined(Arr.findFirst(pending, ready)) ?? pending[0], "an occurrence of the region not yet ordered")` throws at runtime for a `undefined` case that `pending.length > 0` already excludes.
     - **Repeated allocations in readiness check:** `ready` spreads `[...r.vars]` and `[...r.after]` into fresh arrays on every readiness check of every pending occurrence on every step.
   - **Concrete change:** Map `source.id` to all occurrences sharing it, ignore `ref.node === o.source.id` when `ownGiven` is true, narrow `pending` with `Arr.isReadonlyNonEmptyArray`, and check subset membership without spreading:
     ```ts
     const bySource = new Map<NodeId, Array<Occurrence>>()
     for (const o of node.occurrences) {
     	const group = bySource.get(o.source.id)
     	if (group === undefined) {
     		bySource.set(o.source.id, [o])
     	} else {
     		group.push(o)
     	}
     }
     // inside read(ref, ownGiven):
     if (ref.node === node.id) {
     	const slot = slotByName.get(ref.name)
     	if (slot !== undefined && !given.has(slot) && !(ownGiven && own.has(slot))) {
     		neededSlots.add(slot)
     	}
     } else if (!(ownGiven && ref.node === o.source.id)) {
     	for (const other of bySource.get(ref.node) ?? []) {
     		if (other !== o) {
     			after.add(other)
     		}
     	}
     }

     const isSubset = <T>(need: ReadonlySet<T>, have: ReadonlySet<T>): boolean => {
     	for (const item of need) {
     		if (!have.has(item)) {
     			return false
     		}
     	}
     	return true
     }
     const ready = (r: (typeof reads)[number]): boolean =>
     	isSubset(r.slots, bound) && isSubset(r.after, placed)

     for (let pending = reads; Arr.isReadonlyNonEmptyArray(pending);) {
     	const next = Option.getOrElse(Arr.findFirst(pending, ready), () => pending[0])
     	order.push(next.o)
     	placed.add(next.o)
     	for (const slot of next.own) {
     		bound.add(slot)
     	}
     	pending = Arr.filter(pending, (r) => r !== next)
     }
     ```
   - **What it deletes & eliminates:** Deletes the `defined(...)` runtime assertion and the per-check `[...set]` allocations; makes own-source self-dependencies and lost dependencies on shared `RelNode` sources impossible.

> **Verdict: ADAPTED** (S-TEST, small, P4). bySource (test/support/oracle/reference/evaluate.ts:922) loses an occurrence only when two occurrences of one region share a source node, and then every ColumnRef to that node, which names a source by id (packages/engine/src/ir/rel.ts:742-749), is ambiguous anyway. State 'a region's occurrences scan distinct sources' in test/support/oracle/dag-validate.ts instead of carrying a multimap, and narrow pending with Arr.isReadonlyNonEmptyArray to drop the defined guard (evaluate.ts:951-955); the Set spreads are negligible. At `test/support/oracle/reference/evaluate.ts:922`.

> **Status:** fixed 3f3d4894 — adapted: the verdict's 'a region's occurrences scan distinct sources' is false of built DAGs (meaning.test.ts's checked programs scan one source node from two occurrences of a self-join), so oracle/dag-validate.ts states 'a region reads no column of a source two of its occurrences scan' (checkRegionSources), the only case where bySource's loss is read, witnessed by a corruption twinning a region's first occurrence under a constant reading its source (test/unit/ir/corruptions.ts); readingOrder narrows its pending occurrences with Arr.isReadonlyArrayNonEmpty, its defined guard deleted.

3. **Unify composite hash-key extraction across `OccurrencePlan` and `ExistencePlan`, parse heading layouts once instead of falling back on invalid IR, and short-circuit `existenceKeys` (`test/support/oracle/reference/evaluate.ts`: `occurrencePlan`, `ExistencePlan`, `planExistence`, `pairKey`, `existenceKeys`)**
   - **Why it matters:**
     - **Duplicate implementations of one concept:** `OccurrencePlan` and `ExistencePlan` both build hash indexes over rows using `indexIdentity` + `Identities`, yet `ExistencePlan` supports multi-column composite keys (`pairs` + `pairKey` + `existenceKeys`) while `OccurrencePlan` only supports a single column (`probe`).
     - **Structural invalidity conflated with index eligibility (validate-deep-inside + fallback):** `occurrencePlan` and `planExistence` return `Option.none()` when `!distinctNames` or a referenced column is missing, silently routing invalid IR to an unplanned fallback evaluator instead of failing once at the boundary (contrast `sortRows`, which calls `columnIndex` and fails immediately). `existenceKeys` also checks `r.length < plan.rightWidth` (an asymmetric defensive check that ignores `r.length > rightWidth` and never checks left row width) while `pairKey` redundantly checks `Arr.get(row, at(p))`. Meanwhile, because `Layout.positions` stores only `Map<string, number>`, both `occurrencePlan` (line 725) and `planExistence` (line 834) do a second `heading[index]` lookup and guard an impossible `column === undefined`.
     - **Performance bug (no short-circuiting + 4–5 intermediate arrays per call):** `existenceKeys` calls `Option.all(Arr.map(rows, ...))` and `pairKey` calls `Option.all(Arr.map(pairs, ...))` followed by `Arr.flatten(parts)`, `Arr.map(all, ...)`, and `new Set(...)`. If row 0 lacks an `indexIdentity`, it still hashes and allocates keys for every remaining row before `Option.all` discards the entire result.
   - **Concrete change:**
     1. Parse headings once into `ResolvedLayout` carrying `{ readonly index: number; readonly type: ScalarType }` per name, failing once on duplicate names or unknown columns (making `occurrencePlan` total and deleting the fallback occurrence evaluator; `planExistence` returns `Option.none()` *only* when `onlyPairsOf(node.on, ...)` is `undefined`). Enforce row width at row construction and delete `OccurrencePlan.width` and `ExistencePlan.rightWidth`.
     2. Share one `KeyColumn` + short-circuiting `rowKey` helper across both `ExistencePlan` and `OccurrencePlan.checks`:
     ```ts
     export interface KeyColumn {
     	readonly index: number
     	readonly type: ScalarType
     }

     export interface ExistencePlan {
     	readonly left: ReadonlyArray<KeyColumn>
     	readonly right: ReadonlyArray<KeyColumn>
     }

     const rowKey = (row: Row, columns: ReadonlyArray<KeyColumn>): Option.Option<ValueIdentity> => {
     	const key: Array<ValueIdentity[number]> = []
     	for (const col of columns) {
     		const id = indexIdentity(valueAt(row, col.index), col.type)
     		if (id === undefined) {
     			return Option.none()
     		}
     		for (const part of id) {
     			key.push(part)
     		}
     	}
     	return Option.some(key)
     }

     const existenceKeys = (
     	rows: ReadonlyArray<Row>,
     	columns: ReadonlyArray<KeyColumn>,
     	identities: Identities
     ): Option.Option<ReadonlySet<Interned>> => {
     	const keys = new Set<Interned>()
     	for (const row of rows) {
     		const key = rowKey(row, columns)
     		if (Option.isNone(key)) {
     			return Option.none()
     		}
     		keys.add(identities.of(key.value))
     	}
     	return Option.some(keys)
     }
     ```
   - **What it deletes & eliminates:** Deletes `Option` wrapping on `occurrencePlan`, the unplanned occurrence fallback path, `OccurrencePlan.width`, `ExistencePlan.rightWidth`, `r.length < plan.rightWidth`, `Arr.get(row, at(p))`, every `heading[index]` + `column === undefined` guard, `pairKey`, and the 4 intermediate array allocations in `existenceKeys`. Makes silent fallback on malformed IR and unshort-circuited index scans impossible.

> **Verdict: ADAPTED** (S-TEST, small, P4). occurrencePlan and planExistence return none on repeated or unknown columns (test/support/oracle/reference/evaluate.ts:708-745, 819-839), which dag-validate already rules out (test/support/oracle/dag-validate.ts:140, :200); make them total and fail as defects there, and share one short-circuiting key builder between pairKey, existenceKeys and the occurrence probe (evaluate.ts:845-870). Keep matchByDefinition and the existence nested loop: reference-plans.test.ts holds the plans against them through NestedLoops (test/unit/oracle-runner/reference-plans.fixtures.ts:40-51), so deleting the fallback would delete that oracle. Width fields go with tests-oracle.4#7. At `test/support/oracle/reference/evaluate.ts:708`.

> **Status:** fixed d724f567 — occurrencePlan and planExistence are total, a column a heading lacks a defect where the plan is made (reference-faults.test.ts holds an occurrence and an anti-join's pair over a side of no row each a defect), and keyOf is the one short-circuiting key builder of the index, its probe and existenceKeys, pairKey deleted; matchByDefinition and the existence nested loop stay as NestedLoops' definition, and the width fields went with tests-oracle.4#7 (278f88e9).

4. **Replace `reachOf`, `freeColumnsOf`, `freeRefsOf`, `isClosed`, and the module-global `WeakMap` `readingOrders` with one bottom-up `analyzeQuery` pass (`test/support/oracle/reference/evaluate.ts`: lines 875–979)**
   - **Why it matters:**
     - **Performance bug in `isClosed` (double full-subtree traversal + $O(N^2)$ across a plan):** `isClosed(root)` calls `reachOf(root)` and builds `labels`, then calls `freeRefsOf(root)` -> `freeColumnsOf(root)` -> calls `reachOf(root)` *a second time*, builds `labels` *a second time*, materializes every free `ColumnRef` into an array and `Set<NodeId>` without short-circuiting, and spreads `[...reach]` five times total. Because none of `reachOf`, `freeColumnsOf`, `freeRefsOf`, or `isClosed` are memoized or computed bottom-up, checking `isClosed` across a query plan of $N$ nodes or calling `freeColumnsOf(o.source)` across nested `MatchRegion`s is $O(N^2)$.
     - **BFS duplicate-enqueue bug in `reachOf`:** `for (const input of Arr.filter(inputsOf(queued), (i) => !seen.has(i)))` tests `!seen.has(i)` *before* `seen.add(input)` runs, so any node referencing the same child twice (e.g. a self-join `Join(B, B)` or two occurrences on one `Base`) enqueues `B` multiple times, evaluates `inputsOf(B)` redundantly, and allocates a filtered array at every node.
     - **Split, module-global caching:** `readingOrders` is a module-level mutable `WeakMap` caching only `readingOrder`, leaving `isClosed`, `freeColumnsOf`, `occurrencePlan`, and `planExistence` to be recomputed on every correlated outer-row invocation.
     - **Duplicate representation of free references:** `freeColumnsOf` returns a deduplication-free `ReadonlyArray<ColumnRef>` while `freeRefsOf` copies its node ids into a separate `ReadonlySet<NodeId>`.
   - **Concrete change:** Represent free references once as `type FreeColumns = ReadonlyMap<NodeId, ReadonlySet<string>>` (whose keys *are* `freeRefs`, so `freeColumns.size === 0` replaces `freeRefsOf(root).size === 0`) and compute all static per-node facts in one bottom-up pass scoped to the evaluation:
     ```ts
     type FreeColumns = ReadonlyMap<NodeId, ReadonlySet<string>>

     interface NodeAnalysis {
     	readonly defined: ReadonlySet<NodeId>
     	readonly freeColumns: FreeColumns
     	readonly freeSelfRefs: ReadonlySet<NodeId>
     	readonly isClosed: boolean
     }

     interface QueryAnalysis {
     	readonly node: (n: RelNode) => NodeAnalysis
     	readonly region: (n: NodeOf<"MatchRegion">) => RegionPlan
     	readonly existence: (n: NodeOf<"SemiJoin"> | NodeOf<"AntiJoin">) => Option.Option<ExistencePlan>
     }
     ```
     Each node visits each distinct `input` of `inputsOf(node)` once (memoized in a `Map<RelNode, NodeAnalysis>`), merges `defined`, collects `freeColumns` from `exprClosure(exprsOf(node))` plus each child's `freeColumns` filtered by `!defined.has(refNode)`, collects `freeSelfRefs` from `SelfRef` nodes plus children filtered by `!defined.has(recursive)`, and sets `isClosed = freeColumns.size === 0 && freeSelfRefs.size === 0`. `readingOrder` reads `analysis.node(o.source).freeColumns` directly in $O(1)$ per referenced node rather than re-walking `o.source`.
   - **What it deletes & eliminates:** Deletes `reachOf`, `freeColumnsOf`, `freeRefsOf`, `isClosed`, and the module-level `WeakMap` `readingOrders`. Eliminates the duplicate-enqueue BFS bug, quadratic top-down re-traversals, repeated plan construction inside correlated loops, and process-lifetime global cache state.

> **Verdict: ADAPTED** (S-TEST, small, P4). reachOf filters a node's inputs against seen before adding any (test/support/oracle/reference/evaluate.ts:879), so an input read twice by one node is queued twice; test seen per input inside the loop. isClosed builds the reach twice through freeRefsOf (evaluate.ts:971-978); compute it once and pass it. A global analysis pass is not warranted: closedness is computed once per DAG in the constructor (evaluate.ts:1054) and readingOrders is a WeakMap that dies with its nodes (evaluate.ts:905). At `test/support/oracle/reference/evaluate.ts:879`.

> **Status:** fixed d724f567 — reachOf tests seen per input, freeColumnsOf and freeRefsOf take a reach, and isClosed computes it once.

5. **Pre-resolve column types and ordered indices once in `sortRows`, and fix its contradictory docstring (`test/support/oracle/reference/evaluate.ts`: `sortRows`)**
   - **Why it matters:**
     - **Hot-loop performance bug:** Inside the `Arr.sort` comparator (line 794), `columnAt(heading, k.index).type` is executed on every comparison of every key ($O(N \log N \cdot K)$ calls), even though the `ScalarType` is already available when building `keys` (for the tail columns, `c.type` is literally in scope on line 789).
     - **Quadratic name lookup instead of index tracking:** `Arr.some(order.keys, (k) => k.column === c.name)` performs an $O(|heading| \cdot |order.keys|)$ scan by string name instead of tracking resolved indices in a `Set<number>`.
     - **Docstring contradicts the code:** Line 775 states `"The first k tuples in order"` (there is no `k` parameter and `sortRows` sorts all rows without slicing) and `"so the tail never decides between distinct tuples"` (inverted: the tail *does* break ties between distinct tuples that agree on `order.keys`, which is what makes the completed order total over a set).
   - **Concrete change:** Resolve `{ index, type }` once via the shared heading resolver, record ordered indices in a `Set<number>`, and store `type` on each sort key:
     ```ts
     /**
      * All rows in `order`, every remaining heading column ascending after it to break ties: the completed order is total
      * over a set of distinct tuples.
      */
     export const sortRows = (
     	heading: Heading,
     	rows: ReadonlyArray<Row>,
     	order: CompletedOrder
     ): ReadonlyArray<Row> => {
     	const ordered = new Set<number>()
     	const primary = Arr.map(order.keys, (k) => {
     		const index = columnIndex(heading, k.column, "an order")
     		ordered.add(index)
     		return { index, type: columnAt(heading, index).type, desc: k.dir === "desc" }
     	})
     	const keys = [
     		...primary,
     		...Arr.flatMap(heading, (c, index) =>
     			ordered.has(index) ? [] : [{ index, type: c.type, desc: false }]
     		)
     	]
     	return Arr.sort(rows, (a: Row, b: Row) => {
     		for (const k of keys) {
     			const c = compare(valueAt(a, k.index), valueAt(b, k.index), k.type)
     			if (c !== 0) {
     				return k.desc ? (c < 0 ? 1 : -1) : c
     			}
     		}
     		return 0
     	})
     }
     ```
     (With Item 3's `ResolvedLayout`, `columnIndex` + `columnAt` collapses to a single `resolveColumn(heading, k.column, "an order")` returning `{ index, type }`.)
   - **What it deletes & eliminates:** Deletes $O(N \log N \cdot K)$ `columnAt` calls inside the sort comparator, the $O(|heading| \cdot |order.keys|)$ name scan, and the false docstring claims.

> **Verdict: ADAPTED** (S-TEST, small, P4). sortRows' doc (test/support/oracle/reference/evaluate.ts:777-779) speaks of the first k tuples though it returns every row and callers slice. Its claim that the tail never decides is false for ApproximateNearest, which passes a one-key score order that is not completed (evaluate.ts:1580), so type the parameter as order keys rather than CompletedOrder and say the tail breaks ties. Resolving each key's type once (evaluate.ts:796) is fine but minor. At `test/support/oracle/reference/evaluate.ts:777`.

> **Status:** fixed 278f88e9 — sortRows takes order keys rather than a CompletedOrder, and its doc says it returns every row, the remaining heading columns breaking ties an order of keys alone, as an ApproximateNearest's score, leaves.
