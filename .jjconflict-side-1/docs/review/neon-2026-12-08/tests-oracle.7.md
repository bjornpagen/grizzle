# Neon review: grizzle's test suite: the oracle runner and reference evaluator (call 7 of 8)

Call `tests-oracle.7`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `test/support/oracle/reference/evaluate.ts (lines 1482 to 2115; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **`existence` (`SemiJoin` / `AntiJoin`) defeats its own hash semi-join, re-evaluates closed right-hand sides per left row, and eagerly evaluates `node.right` on empty `left`** (`test/support/oracle/reference/evaluate.ts`, `existence`)
   - **Why it matters:** A performance bug is a bug, and this also violates *make illegal states unrepresentable* and *no fallbacks*. Even when `this.closed(node.right)` is `true` and `matches` (`Option<ReadonlySet<Interned>>`) is `Some`, the `Arr.filter(left.rows, ...)` callback unconditionally constructs `tupleOf(left, row)` (a fresh `Map`), calls `bind(scope, ...)`, and calls `this.eval(node.right, ...)` on every left row—throwing `tuple` and `rel` away on every hash hit. When `this.closed(node.right)` is `true` and `this.#settledSet(node.right)` returns `None` (not yet evaluated/cached) or `existenceKeys` / `pairKey` returns `None`, `node.right` is still re-evaluated once per left row (including in the unplanned fallback branch), collapsing an O(|L| + |R|) semi-join to O(|L| · cost(R)). Finally, when `left.rows.length === 0`, `existence` still runs `this.#settledSet(node.right)` and `existenceKeys(...)`, which wastes work and can trigger `referenceUnsupported` or `observer.nearest` on an unreachable subquery that PostgreSQL never executes.
   - **Concrete change:** Short-circuit empty `left.rows` first, then resolve the execution strategy once outside the filter loop into a discriminated union that carries the settled `right.rows` and optional hash set together:
     ```ts
     type ExistenceStrategy =
     	| {
     			readonly kind: "closedIndexed"
     			readonly right: ReadonlyArray<Row>
     			readonly keys: ReadonlySet<Interned>
     	  }
     	| { readonly kind: "closedScan"; readonly right: ReadonlyArray<Row> }
     	| { readonly kind: "correlated" }
     ```
     ```ts
     existence(node: NodeOf<"SemiJoin"> | NodeOf<"AntiJoin">, scope: Bindings): ReadonlyArray<Row> {
     	const left = this.eval(node.left, scope)
     	if (left.rows.length === 0) {
     		return []
     	}
     	const keep = node.kind === "SemiJoin"
     	const closedRight = this.closed(node.right)
     		? Option.getOrElse(this.#settledSet(node.right), () => this.eval(node.right, scope))
     		: undefined
     	const planned = this.existencePlan(node, left)
     	if (Option.isSome(planned)) {
     		const plan = planned.value
     		const scan = (row: Row, rightRows: ReadonlyArray<Row>): boolean =>
     			Arr.some(rightRows, (r) =>
     				Arr.every(plan.pairs, (p) => equal(valueAt(row, p.left), valueAt(r, p.right), p.type))
     			)
     		const strategy: ExistenceStrategy =
     			closedRight === undefined
     				? { kind: "correlated" }
     				: Option.match(existenceKeys(closedRight.rows, plan, this.identities), {
     						onNone: () => ({ kind: "closedScan", right: closedRight.rows }),
     						onSome: (keys) => ({ kind: "closedIndexed", right: closedRight.rows, keys })
     					})
     		return Arr.filter(left.rows, (row) => {
     			const found = ((): boolean => {
     				switch (strategy.kind) {
     					case "closedIndexed":
     						return Option.match(pairKey(row, plan.pairs, (p) => p.left), {
     							onSome: (probe) => {
     								const token = this.identities.find(probe)
     								return token !== undefined && strategy.keys.has(token)
     							},
     							onNone: () => scan(row, strategy.right)
     						})
     					case "closedScan":
     						return scan(row, strategy.right)
     					case "correlated": {
     						const rel = this.eval(node.right, bind(scope, [[node.left.id, tupleOf(left, row)]]))
     						return scan(row, rel.rows)
     					}
     				}
     			})()
     			return found === keep
     		})
     	}
     	return Arr.filter(left.rows, (row) => {
     		const tuple = tupleOf(left, row)
     		const right = closedRight ?? this.eval(node.right, bind(scope, [[node.left.id, tuple]]))
     		// ... existing general predicate check using `right.rows`
     	})
     }
     ```
     Deletes per-row `tupleOf`, `bind`, and `this.eval(node.right, ...)` on all closed `SemiJoin`/`AntiJoin` nodes, eliminates the nested `Option.match(Option.flatMap(matches, ...))` per row, and makes evaluating `node.right` on an empty `left` or re-evaluating a closed `node.right` impossible.

> **Verdict: REJECTED**. eval of a closed node is a lookup of its settled set (test/support/oracle/reference/evaluate.ts:1098-1103), never a re-evaluation, so the per-row this.eval(node.right) on the hashed path (evaluate.ts:2081-2083) costs a tuple and a binding, not O(cost(R)). An empty left runs the filter over no row, and settling, not existence, is where a closed right and its observer run (evaluate.ts:1063-1071). The remaining allocation per left row does not warrant a strategy union. At `test/support/oracle/reference/evaluate.ts:2070`.

> **Status:** wrong — eval of a closed node is a lookup of its settled set, never a re-evaluation, so the per-row eval of a closed right side costs a tuple and a binding; an empty left runs the filter over no row, and settling, not existence, is where a closed right and its observer run.

2. **`matchByPlan`, `regionPlans`, `matchByDefinition`, and `finishMatch` contradict their own scope-building contract, miss correlated-variable indexing, duplicate the join engine, and burn work on every leaf** (`test/support/oracle/reference/evaluate.ts`, `match`, `regionPlans`, `matchByPlan`, `matchByDefinition`, `finishMatch`)
   - **Why it matters:** Violates *one implementation per concept*, *no fallbacks*, doc/code consistency, and first-principles join cost:
     1. `regionPlans` starts `const bound = new Set<VarDecl>()` empty even though `step` always starts with `this.correlatedStart(node, scope)`. Every correlated `MatchRegion` therefore fails to probe its first occurrence on a correlated variable and falls back to a full scan.
     2. `matchByPlan`'s docstring claims *"building a scope only where something reads it, and visiting only the candidate rows of a stable source's index"*, yet the code does the opposite: it allocates `regionTuple(values)` (a `Map`), copies `sources`, and allocates `bind(scope, ...)` **before** checking `if (stage === undefined)` (wasted on every join leaf); calls `this.eval(plan.source, inner)` on every step **even when `index` is `Some`**; allocates `tupleOf(source, row)` and `[...sources, ...]` on every row even when `plan.constants.length === 0` and no downstream stage reads `sources`; eagerly runs `#stableRows` and `indexRows` for all stages before stage 0 even executes (building indexes that are never probed when an earlier stage is empty); and contains a dead fallback `value === undefined ? source.rows : ...` for `probe.var` that `regionPlans` guarantees is bound.
     3. `matchByDefinition` duplicates `regionTuple`, `step`, `correlatedStart`, `finishMatch`, `extended`, and even the exact same `inner`-before-base-case bug.
     4. `finishMatch` runs `Arr.findFirst(node.vars, (d) => d.name === c.name)` per column on every emitted leaf, copies `new Map(bound)` and runs `equatePass` even when `node.equalities.length === 0`, and allocates a 0/1-element array via `Option.toArray(...)` + `appendAll` on every leaf.
   - **Concrete change:**
     - Seed `bound` in `regionPlans` with `new Set(Arr.map(node.correlated, (c) => c.var))`.
     - Resolve `headingVars: ReadonlyArray<VarDecl>` once per `MatchRegion` before `step` (catching missing heading vars even on 0 matched rows), skip `new Map(bound)` and `equatePass` when `node.equalities.length === 0`, and replace `appendAll(out, Option.toArray(...))` with direct `if (Option.isSome(finished)) out.push(finished.value)`.
     - Replace `{ plan, index: Option<...> }` with a per-stage source strategy resolved lazily on first visit to stage `i`, plus a precomputed `needsSources: boolean` (true iff any stage `j > i` is non-closed or has `constants.length > 0`) and `needsSelfTuple: boolean` (`plan.constants.length > 0 || needsSources`):
       ```ts
       type StageSource =
       	| { readonly kind: "unvisited" }
       	| {
       			readonly kind: "indexed"
       			readonly relation: Relation
       			readonly probe: OccurrenceProbe
       			readonly index: RowIndex
       	  }
       	| { readonly kind: "stable"; readonly relation: Relation }
       	| { readonly kind: "dynamic" }
       ```
       On the first visit to stage `i`, resolve `StageSource`: if `this.closed(plan.source)` (or `this.#stableRows(plan.source)` succeeds), cache the `Relation` and build `index` once if `plan.probe` is `Some`; otherwise mark `"dynamic"`. On subsequent visits, `"indexed"` and `"stable"` never call `this.eval(plan.source, inner)` and never build `inner`. Check `stage === undefined` before building `inner`, and only build `tupleOf(source, row)` / `placed` when `stage.needsSelfTuple` is `true`.
     - Collapse `matchByDefinition` into the single `match` traversal (if `occurrencePlan` can only fail on missing columns, reject them upfront; if a genuinely unplanned occurrence exists, make it one arm of `Stage` rather than duplicating the entire 50-line recursive driver and `regionTuple`). If a unit test compares indexed vs unindexed matching, run this single `match` with indexing disabled vs enabled.
     - Deletes `matchByDefinition`, the duplicated `regionTuple`, the dead `value === undefined` fallback, eager unused index builds, and O(|leaves| · |cols|) `Map`/`Arr.findFirst`/`Option.toArray` allocations.

> **Verdict: ADAPTED** (S-TEST, small, P4). regionPlans seeds bound empty (test/support/oracle/reference/evaluate.ts:1880) though step starts from correlatedStart, so an occurrence binding a correlated variable scans instead of probing; seed it with node.correlated's variables, after which the value === undefined arm (evaluate.ts:1941) is dead and can be a defect. Do not collapse matchByDefinition into the planned traversal: it is the definition reference-plans.test.ts holds the plans against (test/unit/oracle-runner/reference-plans.fixtures.ts:40-51). The per-leaf allocations are negligible at oracle sizes. At `test/support/oracle/reference/evaluate.ts:1880`.

> **Status:** fixed d724f567 — regionPlans seeds its bound variables with the region's correlated ones, so an occurrence binding a correlated variable probes, and the probe's missing value is a defect; matchByDefinition stays as the definition reference-plans.test.ts holds the plans against.

3. **`window` ignores `node.heading` / omits `coerce`, and silently chooses an arbitrary peer order on order-sensitive windows** (`test/support/oracle/reference/evaluate.ts`, `window`)
   - **Why it matters:** Two real oracle correctness bugs:
     1. `out.push([...row, value])` completely ignores `node.heading` and never calls `coerce(value, outCol.type)`—unlike every other node in this file (`ProjectSet`, `orderedSetAggregate`, `Union`, `Attach`, `base`). If `node.heading` reorders or drops any input column, every downstream column lookup reads the wrong slot; even when the window output column is last, omitting `coerce` leaves `aggregate("sum" | "avg", ...)` or `lag` / `lead` values uncoerced to the heading's `ScalarType` (e.g., numeric scale/typmod or integer widening).
     2. `window` explicitly handles peers (`dense`, `rank`, `lastPeer`), proving ties on `node.order` occur in `Window` nodes. Because grizzle relations are sets, any two rows in a partition that tie on `node.order` (`ordered(a, b) === 0`) are distinct on at least one non-order column. For `rowNumber`, `lag` / `lead` (with non-zero offset), and explicit `ROWS` frames (`node.frame !== undefined`), swapping two peers changes the output row set, so PostgreSQL may legally return a different result set under conservative vs optimized plans. Silently emitting the result for JS's incidental input order violates CONTRIBUTING.md doctrine #5 (*"An oracle states the outcome set PostgreSQL may legally produce, never one implementation's path"*).
   - **Concrete change:**
     - Pre-resolve `node.heading` once before iterating partitions into typed slots (`{ kind: "input", index, type } | { kind: "window", type }`, matching `node`'s output column name as `orderedSetAggregate` does, or checking `input.heading` prefix + output column if `Window` carries no output column name) and emit each output row through `coerce(value, slot.type)`.
     - Whenever a partition contains peers (`ordered(rows[i - 1], rows[i]) === 0`) and the window is order-sensitive (`node.fn === "rowNumber" || node.fn === "lag" || node.fn === "lead" || node.frame !== undefined`, with `offset !== 0n` for `lag`/`lead` if constant), decline with `referenceUnsupported` (or report to `this.input.observer`, as `ApproximateNearest` does).
     - Eliminates silent heading-order/type-coercion mismatches and false-red oracle failures when PostgreSQL breaks window peer ties differently from JS.

> **Verdict: ADAPTED** (S-TEST, small, P4). dag-validate fixes a Window's heading as its input's then its out column (test/support/oracle/dag-validate.ts:2099-2116), so out.push([...row, value]) (test/support/oracle/reference/evaluate.ts:1736) is the heading, and order-sensitive functions and ROWS frames require a total order (dag-validate.ts:2066-2073), so peers never change their output; rank, dense rank and unordered aggregates are peer-invariant. The real gap is the missing coerce: group coerces each aggregate to its column (evaluate.ts:2239) and window does not, though sum over integers is exactSum's numeric (test/support/oracle/reference/aggregate.ts:165-168). Coerce the window value at the out column's type. At `test/support/oracle/reference/evaluate.ts:1736`.

> **Status:** fixed d724f567 — window coerces its value at its out column's type, as group does; reference-faults.test.ts holds a window's count, sum, avg, min and max over its whole partition at the group's value over the same rows, the avg over numeric(10,2) at 0.02.

4. **`window` has three O(n²) per-partition loops and untyped `node.args` dispatch** (`test/support/oracle/reference/evaluate.ts`, `window`)
   - **Why it matters:** Violates first-principles complexity bounds and *parse, don't validate* / *make illegal states unrepresentable*:
     1. `case "rank"` runs `Arr.filter(rows, (peer) => ordered(peer, row) < 0)` on an already-sorted partition—O(n²) comparisons and O(n²) temporary array allocations per partition.
     2. `lastPeer(i)` scans forward from `i` for every row in a peer group—O(n²) when peer groups are large—with two `defined(rows[...], ...)` guards per step.
     3. `framed(i)` and `at(arg, r)` re-evaluate `node.filter` and `arg`—each allocating `tupleOf(input, r)` and `bind(scope, ...)`—for every row `r` inside every frame `i` (O(n²) evaluations and 2·O(n²) `Map` allocations for running or whole-partition frames).
     4. `dense` is allocated and computed for all 8 window functions even though only `denseRank` reads it, using `dense[i - 1] ?? 1n` and `dense[i] ?? 1n` fallbacks.
     5. `at(e: ScalarExpr | undefined, ...)` and `type(e: ScalarExpr | undefined)` re-check `node.args` inside the per-row loop, missing malformed `node.args` entirely when `input.rows` is empty, and `ordered` looks up `columnAt(heading, k.index).type` on every comparison.
   - **Concrete change:**
     - Parse `node.fn` and `node.args` once before iterating partitions into a discriminated union:
       ```ts
       type WindowOp =
       	| { readonly kind: "rowNumber" }
       	| { readonly kind: "rank" }
       	| { readonly kind: "denseRank" }
       	| { readonly kind: "count" }
       	| {
       			readonly kind: "aggregate"
       			readonly fn: "min" | "max" | "sum" | "avg"
       			readonly arg: ScalarExpr
       	  }
       	| {
       			readonly kind: "shift"
       			readonly dir: -1 | 1
       			readonly arg: ScalarExpr
       			readonly offset: ScalarExpr
       			readonly fallback: ScalarExpr
       	  }
       ```
     - Capture `{ index, desc, type: columnAt(heading, index).type }` once in `keys` (sharing a single `rowComparator(heading, order)` helper with `sortRows` and `orderedSetAggregate`).
     - Partition each sorted `rows` in one O(n) pass into **peer runs**:
       ```ts
       type PeerRun = {
       	readonly start: number
       	readonly end: number
       	readonly rank: bigint
       	readonly denseRank: bigint
       	readonly rows: Arr.NonEmptyReadonlyArray<Row>
       }
       ```
       Every row in a run shares `rank = BigInt(start + 1)`, `denseRank`, and `lastPeer = end`, and `runs.length < rows.length` tells you in O(1) whether the partition has any peers (for Finding 3).
     - Memoize per-row `filter` truth (`Array<boolean | undefined>`) and `arg` value (`Array<Value | undefined>`) within each partition so `tupleOf`, `bind`, `filter`, and `arg` evaluate at most once per row while preserving lazy non-evaluation of filtered-out or unframed rows.
     - Deletes `dense` (and both `?? 1n` fallbacks), `lastPeer` (and both `defined` guards), the O(n²) `Arr.filter` in `rank`, `at`/`type`'s `| undefined` guards, and O(n²) frame re-evaluation.

> **Verdict: REJECTED**. rank as one plus the rows ordered before, frames re-read per row and lastPeer's scan (test/support/oracle/reference/evaluate.ts:1655-1730) state PostgreSQL's definitions directly and are quadratic only in a partition's size, which oracle facts keep small. Window arity is validated (test/support/oracle/dag-validate.ts:2027-2033), so at and type's undefined arms refuse only unvalidated DAGs. A parsed WindowOp and peer runs would trade the reference's plainness for speed it does not need. At `test/support/oracle/reference/evaluate.ts:1707`.

> **Status:** wrong — rank, frames re-read per row and lastPeer's scan state PostgreSQL's definitions directly and are quadratic only in a partition's size, which oracle facts keep small, and window arity is validated (oracle/dag-validate.ts), so at and type's undefined arms refuse only unvalidated DAGs.

5. **`Intersect` / `Difference` ignores `node.heading`, projects `right` per row, and allocates an unused `Map<Interned, Row>`** (`test/support/oracle/reference/evaluate.ts`, `eval` cases `"Intersect"` and `"Difference"`)
   - **Why it matters:** A real semantic bug plus wasted work. Just six lines above, `Union` projects every arm to `node.heading` with `projectAll(r.heading, node.heading, r.rows, node.id)`. `Intersect` and `Difference` instead project `right` onto `left.heading` (via per-row `project(...)`, recomputing column indexes for every row) and return raw `left.rows` without ever projecting to `node.heading`. If `left.heading` differs from `node.heading` in column order or promoted `ScalarType` (e.g., `int4` vs `int8`, `numeric` scales, or text bounds), `right` is coerced into the wrong/narrower type and the returned rows do not match `node.heading`. In addition, `keys` builds a `Map<Interned, Row>` whose `Row` values are never read (only `matched !== undefined` is tested), and `Arr.flatMap` allocates a 0/1-element array per left row instead of `Arr.filter`.
   - **Concrete change:** Project both sides once onto `node.heading` via `projectAll`, store right keys in a `ReadonlySet<Interned>`, and filter `leftRows` directly (using the paired helper from Finding 6):
     ```ts
     case "Intersect":
     case "Difference": {
     	const left = this.eval(node.left, scope)
     	const right = this.eval(node.right, scope)
     	const leftRows = projectAll(left.heading, node.heading, left.rows, node.id)
     	const rightRows = projectAll(right.heading, node.heading, right.rows, node.id)
     	const { left: keyedLeft, right: keyedRight } = decidedSides(
     		leftRows,
     		rightRows,
     		node.heading,
     		`${node.kind} ${node.id}`,
     		this.identities
     	)
     	const rightKeys = new Set(Arr.map(keyedRight, ([, key]) => key))
     	const keep = node.kind === "Intersect"
     	return Arr.filterMap(keyedLeft, ([row, key]) =>
     		rightKeys.has(key) === keep ? Option.some(row) : Option.none()
     	)
     }
     ```
     Deletes per-row `project`, the unused `Map<Interned, Row>`, `keyAt`, the `left.rows.length + i` offset arithmetic, and the raw `throw new Error(...)`, and makes `left.heading`/`node.heading` divergence unrepresentable.

> **Verdict: REJECTED**. dag-validate requires an Intersect or Difference to have its left input's heading, with both inputs one column set at equal types (test/support/oracle/dag-validate.ts:1396-1408), so projecting the right onto the left's heading and returning the left's rows (test/support/oracle/reference/evaluate.ts:1527-1557) already yields node.heading; there is no type promotion to lose. The unused Map values and keyAt's raw Error are cosmetic and go with tests-oracle.7#6. At `test/support/oracle/reference/evaluate.ts:1527`.

> **Status:** wrong — dag-validate requires an Intersect or Difference to have its left input's heading, both inputs one column set at equal types, so projecting the right onto the left's heading and returning the left's rows already yields the node's heading; the unused Map values and keyAt's raw Error went with tests-oracle.7#6 (d724f567).

6. **Parallel-array `decidedKeys` API forces raw `throw new Error`, `undefined` guards, `defined(rows[0])`, and duplicated grouping loops** (`test/support/oracle/reference/evaluate.ts`, `eval` `"Intersect"`/`"Difference"`, `window`, `orderedSetAggregate`)
   - **Why it matters:** Violates *make illegal states unrepresentable*, *one implementation per concept*, and SKILL.md rule 3 (never throw raw `Error`). Because `decidedKeys` returns a detached `ReadonlyArray<Interned>` instead of pairing each row with its key, every caller indexes a parallel array by numeric position and defends against an impossible `undefined`: `Intersect`/`Difference` and `window` throw raw `new Error(...)`, while `orderedSetAggregate` calls `defined(groupKeys[r], ...)`. Both `window` and `orderedSetAggregate` then duplicate the same 12-line `Map<Interned, Array<Row>>` grouping loop—erasing the fact that every group is non-empty, which forces `defined(rows[0], ...)` and `defined(values[i], ...)` downstream—and still allocate `n` empty arrays and invoke `decidedKeys` when `node.partition` / `node.keys` is empty.
   - **Concrete change:** Replace parallel-array `decidedKeys` usage with two typed helpers that preserve pairing and non-emptiness:
     ```ts
     const decidedSides = (
     	left: ReadonlyArray<Row>,
     	right: ReadonlyArray<Row>,
     	heading: Heading,
     	context: string,
     	identities: Identities
     ): {
     	readonly left: ReadonlyArray<readonly [Row, Interned]>
     	readonly right: ReadonlyArray<readonly [Row, Interned]>
     } => { ... }

     const groupByColumns = (
     	rows: ReadonlyArray<Row>,
     	columns: ReadonlyArray<number>,
     	heading: Heading,
     	context: string,
     	identities: Identities
     ): ReadonlyArray<Arr.NonEmptyReadonlyArray<Row>> => {
     	if (!Arr.isReadonlyArrayNonEmpty(rows)) {
     		return []
     	}
     	if (columns.length === 0) {
     		return [rows]
     	}
     	const keys = decidedKeys(
     		Arr.map(rows, (row) => Arr.map(columns, (i) => valueAt(row, i))),
     		Arr.map(columns, (i) => columnAt(heading, i)),
     		context,
     		identities
     	)
     	const groups = new Map<Interned, Arr.NonEmptyArray<Row>>()
     	for (const [row, key] of Arr.zip(rows, keys)) {
     		const existing = groups.get(key)
     		if (existing === undefined) {
     			groups.set(key, [row])
     		} else {
     			existing.push(row)
     		}
     	}
     	return Array.from(groups.values())
     }
     ```
     Deletes two raw `throw new Error` guards, `defined(groupKeys[r], ...)`, `defined(rows[0], ...)`, the duplicated grouping loops in `window` and `orderedSetAggregate` (and any `group` caller earlier in the file), and wasted `decidedKeys` calls on unpartitioned/ungrouped inputs. Makes empty groups and row/key index drift unrepresentable.

> **Verdict: ACCEPTED** (S-TEST, small, P4). Three grouping loops zip decidedKeys' parallel array back to rows by index, each guarding an impossible missing key with a raw Error or defined (test/support/oracle/reference/evaluate.ts:1621-1636, 1759-1775, 2191-2212), as do Intersect's keyAt (evaluate.ts:1541-1546) and recursive's (evaluate.ts:2283-2289). decidedKeys must see every row at once (test/support/oracle/reference/values.ts:384-414), so add one helper over it returning rows paired with their keys and one grouping them into non-empty groups, and use them at all five sites. At `test/support/oracle/reference/evaluate.ts:1621`.

> **Status:** fixed d724f567 — keyedRows pairs each item with its row and the row's decided key, groupedRows groups items into non-empty groups, and Intersect and Difference, window, orderedSetAggregate, group and recursive read them, every raw Error and defined guard over decidedKeys' parallel array deleted.

7. **Per-row / per-group schema resolution and unvalidated empty-input paths in `orderedSetAggregate`, `Param`, `ProjectSet`, and `base`** (`test/support/oracle/reference/evaluate.ts`, `eval` param/`ProjectSet`, `orderedSetAggregate`, `base`)
   - **Why it matters:** Violates *parse, don't validate* and introduces both wasted work and inconsistent behavior on empty inputs:
     1. In `orderedSetAggregate`: `fraction(e)` evaluates `this.expr(e, scope)` once per group instead of once total and accepts `ScalarExpr | undefined` despite always being mapped over `node.fractions`; `rows` is sorted with `valueAt(a, at)` / `valueAt(b, at)` twice per comparison before extracting values; `node.keys.indexOf(c.name)` and `node.outs.indexOf(c.name)` run inside the per-group loop with `defined(keyIndexes[keyAt], ...)` and `defined(results[outAt], ...)` guards, skip heading validation when `groups` is empty, and **omit `coerce(..., c.type)` on key columns**; and `mode` overwrites `mode = v` on every increment of the winning run (selecting the last element of the run instead of the first, which can differ in representation for equal values such as `-0`/`+0` or distinct numeric scales prior to coercion).
     2. In the relation-param case (`eval`) and `ProjectSet`: `columnIndex(p.heading, c.name, node.id)` and `Arr.findFirst(node.out, (o) => o.name === c.name)` run inside `Arr.map(rows, ...)`, making projection O(|rows| · |cols|²) and silently skipping column/projection validation when `rows` is empty.
     3. In `base`: builds a parallel `index` array, re-indexes `index[i]` with an unreachable `if (at === undefined) referenceUnsupported(...)` branch, and calls `rowValues(fact)` once per column instead of once per fact.
   - **Concrete change:** Parse each node's heading/output plan once before iterating rows or groups:
     - In `orderedSetAggregate`:
       ```ts
       type OrderedSetSlot =
       	| { readonly kind: "key"; readonly index: number; readonly type: ScalarType }
       	| { readonly kind: "out"; readonly index: number; readonly type: ScalarType }
       ```
       Resolve `slots: ReadonlyArray<OrderedSetSlot>` and validate output arity (`node.fn === "mode" ? 1 : node.fractions.length`) once upfront; return `[]` after the `groups.size === 0` check, then evaluate `fractions: ReadonlyArray<number>` once before the group loop (deleting `ScalarExpr | undefined`); extract `Arr.map(rows, (row) => valueAt(row, at))` before sorting values; in `mode`, track `runHead` so ties keep the first value of the winning run; coerce both `"key"` and `"out"` slots to `slot.type`.
     - In relation-param and `base`: pre-resolve `columns = Arr.map(node.heading, (c) => ({ at: columnIndex(...), type: c.type }))` once, and hoist `const values = rowValues(fact)` outside the column map in `base`.
     - In `ProjectSet`: pre-resolve `projections = Arr.map(node.heading, (c) => ({ expr: ..., type: c.type }))` once before `Arr.map(input.rows, ...)`.
     - Deletes the unreachable `if (at === undefined)` branch in `base`, `defined(keyIndexes[...])` / `defined(results[...])` / `ScalarExpr | undefined` in `orderedSetAggregate`, per-column `rowValues(fact)`, and per-row/per-group O(|cols|) lookups, while making empty-input validation consistent across every operator.

> **Verdict: ADAPTED** (S-TEST, small, P4). mode keeps the value at which a run first exceeds the longest so far (test/support/oracle/reference/evaluate.ts:1815-1826), where PostgreSQL's mode_final keeps the run's first; but PostgreSQL's sort leaves equal values in no stated order, so neither choice is determined when the run holds distinct members such as -0 and +0 (test/support/oracle/reference/values.ts:224). Decline there, and likewise where percentile_disc's pick has a peer of another identity. The rest is cosmetic: fraction's ScalarExpr | undefined (evaluate.ts:1778) can be ScalarExpr, key columns are input values at their own types, and headings are validated by dag-validate. At `test/support/oracle/reference/evaluate.ts:1815`.

> **Status:** fixed d724f567 — mode keeps the winning run's first value, as mode_final does, and picked refuses a value read alone where an equal value of another member stands among the sorted values, for mode, percentile_disc and a percentile_cont at a whole position (reference-faults.test.ts holds each over -0 and +0 refused); fraction takes a ScalarExpr.

8. **Inner-loop throwing width checks in `matchByPlan` and `existence` defend against an internal invariant that belongs once at `eval`** (`test/support/oracle/reference/evaluate.ts`, `matchByPlan`, `existence`)
   - **Why it matters:** Both `matchByPlan` (`if (row.length < plan.width) { valueAt(row, row.length) }`) and `existence` (`if (r.length < plan.rightWidth) { valueAt(r, r.length) }`) re-validate row width inside O(|L| · |R|) nested loops by calling `valueAt` purely for its out-of-bounds throw side effect. This violates *parse at the boundary; never re-validate inside*, re-checks the same rows repeatedly across every outer tuple, never catches over-wide rows (`row.length > heading.length`), and forces `OccurrencePlan` and `ExistencePlan` to thread `width` / `rightWidth` fields through to `matchByPlan`, `existence`, and `indexRows`.
   - **Concrete change:** Assert `row.length === node.heading.length` once per produced row at the single `eval` boundary when constructing a `Relation` (the one place every operator's rows pass through), and delete `plan.width`, `plan.rightWidth`, and both inner-loop `if (row.length < ...) { valueAt(...) }` guards. Makes malformed row widths impossible to observe anywhere downstream of `eval`.

> **Verdict: ACCEPTED** (S-TEST, small, P4). matchByPlan (test/support/oracle/reference/evaluate.ts:1947) and existence (evaluate.ts:2098) call valueAt past a short row only for its throw, inside nested loops, and never see an over-wide row. Check row width once where a relation is built and delete the width and rightWidth fields; this is the change of tests-oracle.4#7. At `test/support/oracle/reference/evaluate.ts:1947`.

> **Status:** fixed with tests-oracle.4#7
