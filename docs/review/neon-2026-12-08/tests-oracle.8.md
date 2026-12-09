# Neon review: grizzle's test suite: the oracle runner and reference evaluator (call 8 of 8)

Call `tests-oracle.8`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `test/support/oracle/reference/evaluate.ts (lines 2116 to 2359; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **Un-factorizing `node.bound.repeats` into flat arrays (`test/support/oracle/reference/evaluate.ts`: `Reference.group`)**
   - **Defect:** `Reference.group` computes `repeats: bigint` as the product of `node.bound.repeats` and then expands every member into `Array.from({ length: Number(repeats) }, () => value)` before calling `aggregate(agg.value.fn, values, argType)`.
   - **Why it matters:** `node.bound.repeats` exists specifically because `R02.factorizedFold` collapses Cartesian factors into `bigint` multiplicity counts so queries stay O(|members|). Expanding `repeats` into a flat array reverses that factorization:
     - **Performance / OOM / watchdog-kill bug:** Cost blows up from O(|members|) to O(∏ factor sizes), exceeding its first-principles bound and risking V8 `RangeError`/OOM or a synchronous runaway that aborts the test worker process.
     - **Silent `bigint → number` and sign corruption:** `Number(repeats)` loses precision above `2^53 - 1`, and a negative `repeats` silently produces `[]` in `Array.from({ length: -k })` instead of failing.
     - **Zero-multiplicity side effect:** `this.expr(arg, ...)` is evaluated even when `repeats === 0n`, so an unsupported or failing expression on a zero-weight tuple aborts evaluation even though it contributes nothing.
   - **Concrete change:** Represent aggregate inputs as weighted contributions and evaluate each aggregate directly over weights in O(|members|) exact `bigint` arithmetic:
     ```ts
     type WeightedValue = { readonly value: Value; readonly weight: bigint }
     ```
     In `Reference.group`, refuse `repeats < 0n` via `referenceUnsupported`, skip `repeats === 0n` before evaluating `arg`, and pass `ReadonlyArray<WeightedValue>` to `aggregate(fn, weighted, argType)` (computing `count` as `∑ weight`, `sum`/`avg` using exact `weight` multiplication, and idempotent aggregates `min`/`max`/`bool_and`/`bool_or`/distinct aggregates over `weight > 0n` in O(|members|)).
   - **What it deletes & prevents:** Deletes `Array.from({ length: Number(repeats) }, () => value)` and the `bigint → number` truncation. Makes O(∏ repeats) memory/CPU blowups on factorized folds, `Number(bigint)` multiplicity corruption, negative-repeat silent drops, and zero-weight expression evaluation impossible.

2. **Signed `bigint` Take bound passed directly to `Array.prototype.slice` (`test/support/oracle/reference/evaluate.ts`: `Reference.bound`, `Reference.take`)**
   - **Defect:** `Reference.bound` returns an unchecked signed `bigint` (with a non-exhaustive `if (node.bound.kind === "literal")` check instead of an exhaustive `switch`), and `Reference.take` slices with `sorted.slice(0, Number(this.bound(node)))`.
   - **Why it matters:** Real silent correctness bug. In JavaScript, `Array.prototype.slice(0, end)` treats any negative `end` as `length + end`: a negative `"int"` parameter (e.g. `-1n`, which PostgreSQL rejects with SQLSTATE `2201W`) silently returns `sorted.length - 1` rows instead of refusing. Additionally, `Number(bigint)` loses precision for large `bigint` bounds, and the `if` on `node.bound.kind` violates exhaustive tag dispatch.
   - **Concrete change:** Make `Reference.bound` dispatch exhaustively over `node.bound.kind`, reject negative bounds, and slice safely without unchecked `bigint → number` narrowing:
     ```ts
     bound(node: NodeOf<"Take">): bigint {
         const value = ((): bigint => {
             switch (node.bound.kind) {
                 case "literal":
                     return node.bound.k
                 case "param": {
                     const p = this.param(node.bound.param)
                     if (p.kind !== "scalar" || p.value.kind !== "int") {
                         referenceUnsupported("a take bound value")
                     }
                     return p.value.value
                 }
                 default: {
                     const _: never = node.bound
                     return _
                 }
             }
         })()
         if (value < 0n) {
             referenceUnsupported("a negative take bound")
         }
         return value
     }
     ```
     In `Reference.take`:
     ```ts
     const limit = this.bound(node)
     const sorted = sortRows(input.heading, rows, soleOrder(node.orders))
     return limit >= BigInt(sorted.length) ? sorted : sorted.slice(0, Number(limit))
     ```
   - **What it deletes & prevents:** Deletes unchecked `Number(this.bound(node))` slicing and non-exhaustive `bound.kind` branching. Makes silent tail-dropping on negative `LIMIT` parameters, unsafe large-`bigint` narrowing, and silent mishandling of a new `Take["bound"]` arm impossible.

3. **Silent drop of multi-argument aggregate operands and sentinel `true` for 0-ary aggregates (`test/support/oracle/reference/evaluate.ts`: `Reference.group`)**
   - **Defect:** `Reference.group` reads only `const arg = agg.value.args[0]` and `const argType = arg?.type`, never checking `agg.value.args.length > 1`, and substitutes `arg === undefined ? true : ...` to manufacture dummy booleans for 0-ary `count(*)`.
   - **Why it matters:**
     - **Silent correctness bug:** Any 2+-argument aggregate (e.g. `string_agg(x, delim)`) has `args[1..]` silently discarded instead of being evaluated or refused with `referenceUnsupported`.
     - **Representation violation (no sentinels / no `undefined` standing for a variant):** Fabricating `true` with `argType: undefined` forces `aggregate` to ignore bogus boolean values when `fn` is 0-ary.
   - **Concrete change:** Parse each aggregate in `node.aggs` once before the group loop into a discriminated union by arity:
     ```ts
     type CompiledAgg =
         | { readonly kind: "nullary"; readonly fn: AggFn; readonly outType: Type }
         | { readonly kind: "unary"; readonly fn: AggFn; readonly arg: Expr; readonly outType: Type }
     ```
     Refuse `agg.args.length > 1` with `referenceUnsupported` (or add an explicit binary arm if supported). For `"nullary"`, compute the total `bigint` weight directly without evaluating `this.expr` or allocating `tupleOf`; for `"unary"`, pass non-optional `arg.type` to `aggregate`.
   - **What it deletes & prevents:** Deletes `agg.value.args[0]`, `arg?.type`, and the `arg === undefined ? true : ...` sentinel branch. Makes silently ignoring extra aggregate arguments and passing `undefined` types / bogus boolean payloads to `aggregate` impossible.

4. **`ScaledReference` only counts accepted rows and uses subclassing over a numeric `multiplier > 1` sentinel (`test/support/oracle/reference/evaluate.ts`: `ScaledReference`, `statingReference`, `Reference.finishMatch`)**
   - **Defect:** `statingReference(dag, input, multiplier: number)` branches on `multiplier > 1` (discarding the number) to instantiate `class ScaledReference extends Reference`, which overrides `finishMatch` solely to increment `#completed` when `Option.isSome(row)` exceeds `scaledRegionRows`.
   - **Why it matters:**
     - **Synchronous runaway bug:** When `multiplyFacts` scales input relations by `m`, a `MatchRegion` whose predicates reject most candidate combinations invokes `finishMatch` O(m^k) times with `Option.isNone(row)`. Because `#completed` only counts `Option.isSome(row)`, the limit never trips and the main thread can run past the watchdog grace window, aborting the whole test worker process.
     - **Representation violation:** A numeric `multiplier` stands in for a two-state budget choice, and inheritance (`ScaledReference extends Reference`) encodes a single optional counter that belongs as data on `Reference`.
   - **Concrete change:** Delete `ScaledReference`, `ScaledReference.scaled`, `override finishMatch`, and the `multiplier: number` parameter of `statingReference`. Represent the budget directly as a discriminated union on `Reference` (or `ReferenceInput`):
     ```ts
     export type ReferenceBudget =
         | { readonly kind: "unbounded" }
         | { readonly kind: "bounded"; readonly maxSteps: number }
     ```
     Charge the budget on every `finishMatch` attempt (before checking `Option.isSome(row)`) as well as each inner-loop probe in the `SemiJoin`/`AntiJoin` fallback, throwing `referenceUnsupported` once exceeded. Callers pass `{ kind: "bounded", maxSteps: scaledRegionRows }` when facts were multiplied and `{ kind: "unbounded" }` otherwise.
   - **What it deletes & prevents:** Deletes the entire `ScaledReference` subclass, its duplicate factory `ScaledReference.scaled`, and the `multiplier > 1` numeric sentinel branch. Makes unfiltered runaway loops over rejected match candidates on multiplied facts impossible to bypass the scaled budget.

5. **O(|base|²) `Arr.dedupeWith`, unread `Map<Interned, number>` values, and redundant cross-iteration `state` rescans (`test/support/oracle/reference/evaluate.ts`: `Reference.recursive`)**
   - **Defect:** `Reference.recursive` maintains `const seen = new Map<Interned, number>()` outside the fixpoint loop, never calls `seen.get`, and on every iteration allocates `[...state.keys()]`, `keyed`, `unrecorded`, and runs `Arr.dedupeWith(unrecorded, ([a], [b]) => a === b)` before inserting into `seen`.
   - **Why it matters:**
     - **Performance bug above first-principles bound:** `Arr.dedupeWith` is O(n²). On iteration `0`, `seen` is empty so `unrecorded` holds all of `state` (`base`, which was already deduplicated by `distinctRows`), turning linear set construction into O(|base|²). On every subsequent iteration `i > 0`, every key of `state` is already in `seen`, so allocating `[...state.keys()]`, `keyed`, `unrecorded`, and `unseen` does O(|state|) wasted work to insert zero entries.
     - **Dead representation:** `Map<Interned, number>` carries row indices that are written on every insertion and read nowhere.
   - **Concrete change:** Replace the persistent `Map<Interned, number>` and the 4-stage `keyed`/`unrecorded`/`unseen`/`Arr.dedupeWith` pipeline with a single O(|state| + |step|) local `Set<Interned>` per iteration (combined with item 6's paired `decidedKeys`):
     ```ts
     const seen = new Set<Interned>()
     const rows: Array<Row> = []
     let fresh = 0
     for (const { item, key } of keyed) {
         if (item.source === "state") {
             seen.add(key)
             rows.push(item.row)
         } else if (!seen.has(key)) {
             seen.add(key)
             rows.push(item.row)
             fresh++
         }
     }
     if (fresh === 0) {
         return rows
     }
     state = rows
     ```
   - **What it deletes & prevents:** Deletes `seen: Map<Interned, number>`, `[...state.keys()]`, `keyed`, `unrecorded`, `unseen`, and `Arr.dedupeWith` (over 20 lines). Eliminates O(|base|²) deduplication, dead index bookkeeping, and cross-iteration dependence on `seen` state.

6. **Detached parallel array from `decidedKeys` forcing manual index arithmetic and impossible-state `throw new Error` guards (`test/support/oracle/reference/evaluate.ts`: `decidedKeys`, `Reference.group`, `Reference.recursive`)**
   - **Defect:** `decidedKeys` accepts `ReadonlyArray<Row>` and returns an untied `ReadonlyArray<Interned>`. Because TypeScript cannot prove the returned array matches the input length, `Reference.group` indexes `projected[i]` and `groupKeys[i]` with `if (key === undefined || k === undefined) throw new Error(...)`, and `Reference.recursive` defines `keyAt(j)` with `if (key === undefined) throw new Error(...)` and computes manual offsets `keyAt(state.length + j)`.
   - **Why it matters:** Violates "make illegal states unrepresentable", "never defend against a trusted component", and "no thrown `Error`". Parallel arrays discard the 1-to-1 correspondence between each row and its `Interned` key, forcing every caller to re-validate array bounds and maintain brittle offset arithmetic (`state.length + j`).
   - **Concrete change:** Change `decidedKeys` to pair each input item with its projected row and `Interned` key directly:
     ```ts
     const decidedKeys = <A>(
         items: ReadonlyArray<A>,
         rowOf: (item: A) => Row,
         heading: Heading,
         context: string,
         identities: Identities
     ): ReadonlyArray<{ readonly item: A; readonly row: Row; readonly key: Interned }>
     ```
     In `Reference.group`, call `decidedKeys(tuples, (t) => projectRow(t, keyIndices), keyHeading, ...)` and iterate `{ item: t, row: key, key: k }`. In `Reference.recursive`, pass tagged `{ source: "state" | "step", row }` entries (as in item 5).
   - **What it deletes & prevents:** Deletes `keyAt`, both `if (... === undefined) throw new Error(...)` guards, `projected[i]` / `groupKeys[i]` parallel indexing, and `state.length + j` offset math. Makes index-out-of-bounds and misaligned-row/key bugs unrepresentable by type.

7. **Per-row resolution of `node.correlation` and outer `this.expr(c.expr, scope)` inside `Take`'s filter loop (`test/support/oracle/reference/evaluate.ts`: `Reference.take`)**
   - **Defect:** Inside `Arr.filter(input.rows, (row) => ...)`, `Reference.take` allocates `tupleOf(input, row)`, linearly scans `input.heading` with `Arr.findFirst` for every correlation `c`, refuses missing columns only there, and evaluates `this.expr(c.expr, scope)` on every row.
   - **Why it matters:**
     - **Empty-input semantic divergence:** When `input.rows` is empty, the filter callback never executes, so missing correlated columns (`Option.isNone(column)`) and unsupported or failing outer expressions `c.expr` are silently ignored instead of raising `referenceUnsupported`.
     - **Performance bug:** `c.expr` depends only on outer `scope`, not `row`, yet it is re-evaluated `|input.rows|` times; `input.heading` is scanned O(|rows| * |correlation| * |heading|) times; and `tupleOf(input, row)` allocates a map for every row even when `node.correlation` is empty.
   - **Concrete change:** Resolve `node.correlation` once before filtering, using `columnIndex` + `valueAt` directly:
     ```ts
     const correlations = Arr.map(node.correlation, (c) => {
         const index = columnIndex(input.heading, c.column, node.id)
         return {
             index,
             type: columnAt(input.heading, index).type,
             target: this.expr(c.expr, scope)
         }
     })
     const rows =
         correlations.length === 0
             ? input.rows
             : Arr.filter(input.rows, (row) =>
                   Arr.every(correlations, ({ index, type, target }) =>
                       equal(valueAt(row, index), target, type)
                   )
               )
     ```
   - **What it deletes & prevents:** Deletes `tupleOf(input, row)`, `Arr.findFirst(input.heading, ...)`, the `Option.isNone(column)` branch, and `lookup(tuple, ...)`. Makes empty-vs-non-empty validation divergence and redundant outer-expression evaluation impossible.

8. **Per-group / per-column / per-member dynamic resolution and discarded column indices (`test/support/oracle/reference/evaluate.ts`: `Reference.group`)**
   - **Defect:** `Reference.group` computes `columnIndex` to build `heading` and `keyHeading`, then discards those indices and calls `project(...)` per row. Inside `for (const { key, members } of groups.values())`, it allocates `keyTuple = tupleOf(keyLayout, key)`, checks the redundant condition `keyTuple.has(c.name) && node.keys.includes(c.name)`, linearly scans `node.aggs` via `Arr.findFirst`, and then inside *every* aggregate column re-allocates `tupleOf(boundLayout, m)` and recomputes `repeats` (with string `lookup`) for every member.
   - **Why it matters:**
     - **Empty-input validation hole:** If `groups` is empty, unknown output columns in `node.heading` and unknown repeat columns in `node.bound.repeats` are never validated and silently return `[]`.
     - **Redundant work above first-principles bound:** For `G` groups, `A` aggregates, and `M` members per group, `tupleOf(boundLayout, m)` and `repeats` are computed `G * A * M` times instead of `G * M` times (and `tupleOf` is unnecessary altogether for `nullary` aggregates and for `key` extraction).
     - **Redundant control flow:** `keyTuple.has(c.name) && node.keys.includes(c.name)` tests the same invariant twice because `keyLayout` is constructed directly from `node.keys`.
   - **Concrete change:** Compile the node's layout once before grouping into pre-indexed projectors, `repeatIndices`, and an output plan:
     ```ts
     type GroupColumn =
         | { readonly kind: "key"; readonly keyIndex: number }
         | { readonly kind: "agg"; readonly agg: CompiledAgg }
     ```
     Precompute `boundIndices`, `keyIndices`, `repeatIndices = Arr.map(node.bound.repeats, (r) => columnIndex(heading, r, node.id))`, and `columns: ReadonlyArray<GroupColumn>` from `node.heading` (refusing unknown columns even on empty input). Within each group, compute each member's `{ weight, tuple }` once (via `valueAt(m, idx)` for `repeatIndices`, creating `tuple` only when at least one `"agg"` is `"unary"`), then build the output row via exhaustive `switch (col.kind)` reading `valueAt(key, col.keyIndex)` for keys.
   - **What it deletes & prevents:** Deletes `keyLayout`, `keyTuple`, `keyTuple.has(c.name) && node.keys.includes(c.name)`, `lookup(keyTuple, ...)`, per-row name-based `project` calls, and per-(aggregate × member) `tupleOf`/`repeats` recomputation. Makes empty-input schema mismatches and quadratic-in-aggregates member materialization impossible.

9. **Exception leak of mutable `this.#state` and `cast` defects in fixpoint evaluation (`test/support/oracle/reference/evaluate.ts`: `Reference.recursive`)**
   - **Defect:** Three defects in `Reference.recursive`:
     1. `this.#state.set(node.id, ...)` followed by `cast(this.eval(node.step, scope))` and `this.#state.delete(node.id)` has no `try / finally` (and mutates instance state instead of binding through `scope`).
     2. `layoutOf(node.self.heading)` is recomputed on every fixpoint iteration.
     3. `cast(r)` returns `[]` early when `r.rows.length === 0` before validating `r.heading` against `node.heading`, and on non-empty rows performs a double `Arr.map` per row (`Arr.map(Arr.map(index, ...), ...)`) while calling `columnAt(node.heading, i)` for every cell.
   - **Why it matters:** If `this.eval(node.step, scope)` or `cast` throws (e.g. `referenceUnsupported`), `this.#state` stays polluted with `node.id` for any subsequent evaluation on the same `Reference`. Meanwhile, `cast` silently accepts a mismatched `r.heading` whenever `r.rows` is empty, and allocates an extra throwaway array per row on non-empty results.
   - **Concrete change:** Move recursive self-relation bindings into immutable `scope: Bindings` (so `this.#state` is deleted altogether and stale state is unrepresentable) — or, if `#state` is kept, restore the prior entry in `try { ... } finally { ... }` and hoist `const selfLayout = layoutOf(node.self.heading)` outside the loop. Rewrite `cast` to resolve `{ at, type }` unconditionally before the empty-rows fast path and run a single `Arr.map` per row:
     ```ts
     const cast = (r: RelationValue): ReadonlyArray<Row> => {
         const plan = Arr.map(node.heading, (c) => ({
             at: columnIndex(r.heading, c.name, node.id),
             type: c.type
         }))
         if (r.rows.length === 0) {
             return []
         }
         return Arr.map(r.rows, (row) =>
             Arr.map(plan, ({ at, type }) => coerce(valueAt(row, at), type))
         )
     }
     ```
   - **What it deletes & prevents:** Deletes mutable `#state` leakage on exceptions, repeated `layoutOf(node.self.heading)` per iteration, the intermediate array allocation per row in `cast`, and per-cell `columnAt` lookups. Makes leaked recursive state after an error and empty-row heading bypasses impossible.

10. **`tupleOf(right, r)` allocated O(|left| × |right|) times in the existence-join fallback (`test/support/oracle/reference/evaluate.ts`: `Reference` SemiJoin/AntiJoin fallback)**
    - **Defect:** In the nested-loop fallback for `SemiJoin`/`AntiJoin`, `[node.right.id, tupleOf(right, r)]` constructs `tupleOf(right, r)` inside the inner iteration over `right.rows` for every row of `left.rows`.
    - **Why it matters:** Allocates a new tuple map for every `(left, right)` pair — O(|left| × |right| × |right.heading|) work instead of O(|right| × |right.heading|), compounding severely under `multiplyFacts` perturbations.
    - **Concrete change:** Short-circuit when `right.rows.length === 0` (returning `keep ? [] : left.rows`) and cache each right tuple lazily once per right-row index:
      ```ts
      if (right.rows.length === 0) {
          return keep ? [] : left.rows
      }
      const rightTuples = new Array<Tuple>(right.rows.length)
      const rightTupleAt = (j: number, r: Row): Tuple => {
          const cached = rightTuples[j]
          if (cached !== undefined) {
              return cached
          }
          const built = tupleOf(right, r)
          rightTuples[j] = built
          return built
      }
      ```
      Use `rightTupleAt(j, r)` inside the inner loop (preserving early-exit laziness when `SemiJoin` matches early on `right.rows`).
    - **What it deletes & prevents:** Deletes redundant `tupleOf(right, r)` construction on every `left` row and unnecessary iteration over `left.rows` when `right.rows` is empty. Brings right-side tuple materialization down to its O(|right|) first-principles bound.
