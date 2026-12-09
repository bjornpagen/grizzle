# Neon review: the write path: decisions and runtime binding and fill (call 1 of 4)

Call `write-runtime.1`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer cut off at the output limit (finish_reason length); the findings below are those it wrote before the cut.

## Scope

- `packages/engine/src/write/program/decide.ts`

## Findings (verbatim)

1. **Three FK-soundness bugs and a `""` sentinel graph in `shareDrawOf` and `stronglyConnected` (`packages/engine/src/write/program/decide.ts`: `shareDrawOf`, `inFamily`, `stronglyConnected`, `WriteFrontend["references"]`)**
   > **Status:** fixed b8043b8d — 1.2's cross-family order and 1.4's sentinel graph: one draw node per set of slots their counted families link, ordered by the immediate references between nodes in one stronglyConnected pass, a reference within a node kept only where it equates every group column of a family the node keeps (withinGroup), else drawn whole; 1.1's and 1.3's examples are wrong as written (a self-reference on its own cycle and a member's reference into its owner, whose count field it leaves unreferenced, are deferrable by laws/model/model.ts deferrable/onCycleOf, and a call's shares are one transaction), their mechanism, a reference exempted by its relations' names, is the one fixed
   - **Why it matters:** Real runtime bugs (23503 foreign-key failures on valid writes drawn in shares) caused directly by a broken representation:
     1. **`inFamily(from, to)` exempts non-tree self-references on every relation in any family.** `own = [f.owner.name, f.member.name]; return own.includes(from) && own.includes(to)` is `true` whenever `from === to` and that relation is either owner or member of *any* family (e.g. `Order -> Item` makes `inFamily("Order", "Order")` and `inFamily("Item", "Item")` both `true`). For an ordinary self-FK like `Order.parent_order_id -> Order.id` or `Item.supersedes_id -> Item.id`, both the nested (`from !== ""`) and grouped (`from === ""`, `f.slot === t.slot`) branches skip `looped.add(from)`, emitting `whole: false` and letting `drawShares` split mutually referencing rows across shares -> 23503.
     2. **Collapsing all counted families into one `""` super-node breaks cross-family FK ordering and misses cross-family cycles.** Suppose Family 1 is `Customer -> Note` (`customersSlot`, `notesSlot`) and Family 2 is `Order -> LineItem` (`ordersSlot`, `itemsSlot`), with `Note.oid -> Order.id`. All four slots map to `node = ""`, and `groupedBefore` is acyclic (`notesSlot -> {customersSlot, ordersSlot}`, `itemsSlot -> {ordersSlot}`), so `groupedWhole = false`. When `members` lists `customersSlot` before `ordersSlot`, `stronglyConnected` emits `[customersSlot, ordersSlot, notesSlot, itemsSlot]` with `whole: false`. Because each group is numbered where its first fact is met, `customersSlot` opens groups `0..k`, `ordersSlot` opens `k+1..m`, and `notesSlot` joins its `Customer`'s group `0..k`—so Share 1 sends `Customer + Note` before Share 2 sends `Order` -> 23503. Adding `LineItem.cid -> Customer.id` still leaves `groupedBefore` acyclic (`whole: false`), even though no share split can satisfy both FKs without `whole: true`.
     3. **`inFamily` ignores family scope and FK identity.** It checks all `frontend.laws.families` globally rather than only the active counted families in `fresh` or the families reached by that nesting, and checks only `(r.from, r.to)` relation names. A second, non-group FK from a family's member to its owner (e.g. `Item.related_order_id -> Order.id` beside `Item.order_id -> Order.id`) either passes `inFamily` (nested slot) or merely adds `itemsSlot -> ordersSlot` in `groupedBefore` (grouped unit, `whole: false`), allowing an `Item` in Order 1's share to reference Order 999 in a later share -> 23503.
     4. **Sentinel and weak types (SKILL.md #1, #4).** Encoding the grouped node as `""` erases `ParamId` to `string`, duplicates the graph (`before` + `groupedBefore`) and Tarjan pass (`units` + `groupedOrder`), hides non-emptiness behind `isNonEmpty(slots) ? slots : defect(...)`, and forces six `?? 0` fallbacks in `stronglyConnected`.
   - **Concrete change:**
     - Carry reference provenance/columns on `frontend.references` (e.g. `{ readonly from: StoredRelationName; readonly to: StoredRelationName; readonly columns: NonEmptyArray<readonly [string, string]> }` or a tagged classification `{ readonly kind: "familyGroup"; readonly family: FamilyName } | { readonly kind: "general" }`) so an edge is intra-group iff it is the group/parent FK of a family actually active in that component (for `fresh`) or that nesting (for nested slots).
     - Partition `members` into connected components of slots linked by `fresh`'s `FamilyShares` (ungrouped slots are singleton components), then run ONE generic Tarjan pass over components:
       ```ts
       type DrawComponent = {
           readonly slots: NonEmptyArray<ParamId>
           readonly families: ReadonlySet<FamilyKey>
           readonly nesting: boolean
       }

       const stronglyConnected = <T>(
           nodes: ReadonlyArray<T>,
           before: (n: T) => ReadonlyArray<T>
       ): ReadonlyArray<NonEmptyArray<T>>
       ```
       implemented with one `Map<T, { readonly index: number; low: number; onStack: boolean }>` (no `?? 0` fallbacks; each component pushes `n`, proving `NonEmptyArray<T>`).
     - For each reference `r` from `f` (in component `C_f`) to `t` (in component `C_t`): if `C_f !== C_t`, add edge `C_f -> C_t`; if `C_f === C_t`, mark `looped.add(C_f)` unless `r` is an active family's group/parent FK inside `C_f` (for a grouped component) or inside that nesting (for a nested singleton).
     - Each resulting SCC of components flattens to `slots: NonEmptyArray<ParamId>` with `whole: scc.length > 1 || scc.some((c) => looped.has(c))`.
   - **What it deletes & prevents:** Deletes the `""` sentinel, `node`, `inFamily`, `groupedBefore`, `groupedOrder`, `groupedWhole`, the second `stronglyConnected` call, all six `?? 0` fallbacks, and the unreachable `defect("a unit of a share draw holds a slot")`. Unrelated counted families become separately ordered units (`Order`/`LineItem` before `Customer`/`Note`), mutual cross-family FKs become a 2-component SCC (`whole: true`), and non-group self-FKs / alternate FKs mark `looped` (`whole: true`), eliminating share-splitting 23503 failures.

> **Verdict: ADAPTED** (S-WRITE, small, P2). Sub-claims 1 and 3 are wrong: a user foreign key on a cycle (a self-reference included) or into a target with an unreferenced field is installed deferrable (laws/model/model.ts:769-775, 1629-1636), and every family owner carries its count, so the only immediate self-references in `references` are a family's own axes (laws/model/plan.ts:3106, 3226-3229). Sub-claim 2 is real: drawShares numbers groups by first fact in the draw's slot order (packages/grizzle/src/adapter/apply/shares.ts:214-236) and a member's facts join their owner's group, so an immediate key from one counted family's member into another family's pure-key member can sit in an earlier group than its target and fail with 23503 across a share boundary, since write/program/decide.ts:791-823 orders slots, not families. Order the grouped slots by family components (slots joined by FamilyShares) with an edge per cross-component reference and whole on a cycle, which also removes the empty-name sentinel node and the second Tarjan pass. At `packages/engine/src/write/program/decide.ts:812`.

2. **Real bug: `witnessEvaluation` drops `keyGenerated` expressions (`packages/engine/src/write/program/decide.ts`: `witnessEvaluation`, `witnessField`)**
   > **Status:** wrong — the crash is not reachable: every key generation installs its key's CHECK field = generation (laws/model/plan.ts keyGenerationCheck), a row test whose predicate already brings its closed relations and patterns into the witness evaluation; representation change landed ae36c82e: collected through judgedGeneration, check tests by exhaustive switch
   - **Why it matters:** `witnessField` / `witnessWriting` explicitly attaches `expr: predicateTable(w.expr)` to both `"generated"` and `"keyGenerated"` fields (*"a generated field and a key generation by their generations, which the judge computes"*), and `evaluationOf` explicitly includes `keyGenerationTables(frontend)`, proving `keyGenerated` expressions can read closed relations and regex patterns. Yet `witnessEvaluation` only extracts:
     ```ts
     ...t.fields.flatMap((f) => (f.writing.kind === "generated" ? [f.writing.expr] : [])),
     ```
     silently omitting `"keyGenerated"`. On any refused write touching a relation whose `keyGenerated` expression reads a closed relation or regex pattern, `witness.evaluation` lacks that closed relation or compiled pattern and crashes the witness judge.
   - **Concrete change:** Extract expressions and patterns from `WitnessField["writing"]` and `CheckTest` via exhaustive `switch` helpers ending in `never`:
     ```ts
     const witnessWritingExprs = (w: WitnessField["writing"]): ReadonlyArray<ExprTable> => {
         switch (w.kind) {
             case "generated":
             case "keyGenerated":
                 return [w.expr]
             case "caller":
             case "drawn":
             case "accumulated":
             case "instant":
             case "place":
                 return []
         }
     }

     const checkTestExprs = (test: CheckTest): ReadonlyArray<ExprTable> => {
         switch (test.kind) {
             case "row":
                 return [test.predicate]
             case "closed":
                 return test.guard
             case "endpoint":
                 return []
         }
     }

     const checkTestPatterns = (test: CheckTest): ReadonlyArray<PatternSource> => {
         switch (test.kind) {
             case "endpoint":
                 return typePatterns(test.level)
             case "row":
             case "closed":
                 return []
         }
     }
     ```
   - **What it deletes & prevents:** Deletes the three non-exhaustive ternaries in `witnessEvaluation`. Makes omitting any expression-bearing `WitnessField["writing"]` or `CheckTest` variant from `witness.evaluation` a compile

> **Verdict: ADAPTED** (S-WRITE, small, P3). witnessEvaluation (write/program/decide.ts:1072-1087) collects expressions only from `generated` fields, but the judge computes key generations too (runtime/write/witness.ts:129-140 judgedGeneration), and its closed table is cut to the witness's own list (witness.ts:925, runtime/write/fill.ts:613), so a key generation reading a closed relation no other witness expression reads would ICE while explaining a refusal. Collect through judgedGeneration instead of Neon's new switch helper, and make the check-test ternaries one exhaustive switch. At `packages/engine/src/write/program/decide.ts:1077`.
