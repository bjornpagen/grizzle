# Neon review: the write path: schedule plan and program compile (call 4 of 4)

Call `write-plan.4`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer cut off at the output limit (finish_reason length); the findings below are those it wrote before the cut.

## Scope

- `packages/engine/src/write/program/compile.ts (lines 1439 to 2416; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **Name-counter regression bug and manual cursor threading in `buildParts` (`packages/engine/src/write/program/compile.ts`: `optimizedPlacement` `case "single"`, `ridersOver`, `ridingSingle`, `ridingPartOf`)**
   - **Defect:** Inside `buildParts`, both shared CTE allocation (`const names = freshNames(namesPast(supply.map(), ownStatement), width)`) and write-part progression (`start = namesPast(statement.sql.nameMap, ownStatement)`) pass the initial constant `ownStatement` as the floor argument to `namesPast` instead of the current high-water mark `start`. By contrast, `ridersOver` and `ridingSingle` pass `cursor`/`start`. Across `compile.ts`, monotonic name progression is hand-threaded with mutable `start`/`cursor` variables and repeated `NameMap` rescans (`ridersOver` scans `statement.sql.nameMap` once, `ridingPartOf` copies it into `own.part.nameMap`, and `ridersOver` scans it a second time).
   - **Why it matters:** This is a real bug. Whenever any shared CTE part or write part allocates zero names of some counter category (for example, a projection over an earlier CTE or a write that emits relation aliases but no column aliases, or vice versa), `namesPast(..., ownStatement)` resets that counter back to `ownStatement`. Every subsequent shared CTE, write part, `singleStatement` write-part CTE (which starts at `built.start`), delta CTE, riding read-back, and carried-stash CTE can then mint colliding aliases in the same SQL statement. Representationally, exposing a raw `NameSupplyStart` plus a separate floor parameter makes counter regression expressible.
   - **Concrete change:** Introduce a monotonic cursor type (in the name-supply module, used by `compile.ts`) whose state can only move forward:
     ```ts
     export class NameCursor {
       private at: NameSupplyStart
       constructor(start: NameSupplyStart) { this.at = start }
       current(): NameSupplyStart { return this.at }
       advance(map: NameMap): void { this.at = namesPast(map, this.at) }
       fresh(width: number): { readonly relation: string; readonly columns: ReadonlyArray<string>; readonly nameMap: NameMap } {
         const names = freshNames(this.at, width)
         this.at = names.next
         return names
       }
       withSupply<T>(run: (supply: NameSupply) => T): { readonly value: T; readonly nameMap: NameMap } {
         const supply = new NameSupply(this.at)
         const value = run(supply)
         const nameMap = supply.map()
         this.advance(nameMap)
         return { value, nameMap }
       }
     }
     ```
     Use `NameCursor` in `buildParts`, `ridersOver`, and `ridingSingle`, and have `ridingPartOf` return only its newly allocated names (or accept `cursor` directly) instead of spreading `statement.sql.nameMap` for a second `namesPast` pass.
   - **What it deletes & prevents:** Deletes every manual `let start` / `let cursor` floor-threading call site, the buggy `ownStatement` floor arguments, and the redundant `statement.sql.nameMap` copy/rescan in `ridingPartOf`/`ridersOver`. Makes backward counter regression and cross-part alias collisions from forgotten floors impossible to write.

> **Verdict: ADAPTED** (S-WRITE, small, P3). In buildParts a shared part's next start is `freshNames(namesPast(supply.map(), ownStatement), width)` (write/program/compile.ts:1641) and each write's is `namesPast(statement.sql.nameMap, ownStatement)` (1680); supply.map() holds only that part's own names (sql/naming.ts:140), so a part that mints no name of one kind would reset that counter and collide with earlier parts. Today every part's query mints at least one relation and one column, so it is latent, not live. Use the existing `supply.past()` at 1641, floor at `start` at 1680, and `supply.past()` in write/program/single.ts:146; Neon's NameCursor class is unnecessary. At `packages/engine/src/write/program/compile.ts:1641`.

> **Status:** fixed d03d5e66 — latent, as the verdict reads it: every write part returns at least one column (an empty result heading is only a carrier fill's, an entry check's or a borrow's, never a single statement's part), so each part advances both counters; a zero-width part is only a carried-side stash, last among the riders; and the riders and family statements were already named past the whole name map. A probe counting duplicate and zero-width part names in every single statement built found none over test/unit/write, test/unit/program and qti-pie's pantry and ledger generation, so there is no witness. The threading is gone rather than floored at each site: one `NameCursor` (sql/naming.ts), which only moves forward, names every part of a single statement (`buildParts`, single.ts `openSingleStatement`, `ridersOver`, `ridingSingle`, `ridingFamilyStatement`), so no floor argument, no `let start`/`next`/`cursor` and no `namesPast(…, ownStatement)` is left, and `ridersOver` passes a read-back's names once; `supply.past()` at the three sites would have kept three threadings to get right. Generated SQL byte-identical (own 13 files, qti-pie pantry 13 and ledger 18 files).

2. **Duplicate write-part CTE name prediction in `builtEnd` (`packages/engine/src/write/program/compile.ts`: `builtEnd`, `singleOf`, `optimizedPlacement` `case "single"`)**
   - **Defect:** `builtEnd` re-implements `single.ts`'s `singleStatement` internal write-part CTE naming loop (`built.writes.reduce((at, x) => freshNames(at, resultHeading(x.step.result).length).next, built.start)`) so `ridingSingle` can guess where `singleStatement`'s names end before `singleStatement` is called. In addition, `resultHeading(x.step.result).length` is computed three separate times per write (`builtEnd`, `singleOf`, and `unbound.step.parts`).
   - **Why it matters:** Violates "one implementation per concept." `compile.ts` silently depends on the exact number and shape of `freshNames` calls inside `single.ts`'s `singleStatement`. Any change to write-part CTE allocation inside `single.ts` will silently desynchronize `builtEnd` and collide with riding delta CTEs and riding read-back names.
   - **Concrete change:** Split `singleStatement` in `packages/engine/src/write/program/single.ts` so `single.ts` owns write-part naming once, and store `width` on each built write part:
     ```ts
     export interface OpenSingleStatement {
       readonly afterWrites: NameSupplyStart
       finish(riding: Riding): SingleStatement
     }
     export const openSingleStatement = (
       shares: ReadonlyArray<SharedPart>,
       writes: NonEmptyReadonlyArray<SingleWritePart>,
       start: NameSupplyStart
     ): OpenSingleStatement
     ```
     In `case "single"`, call `const open = openSingleStatement(parts.shares, parts.writes, parts.start)`, pass `open.afterWrites` to `ridingSingle`, and finalize with `open.finish(riding)`.
   - **What it deletes & prevents:** Deletes `builtEnd`, `singleOf`, and two of the three `resultHeading(...).length` calculations per write. Makes name-allocation drift between `single.ts` and `compile.ts` impossible.

> **Verdict: ACCEPTED** (S-WRITE, small, P3). builtEnd (write/program/compile.ts:1805-1809) repeats write/program/single.ts:197-199's per-write freshNames loop so ridingSingle can start its delta names where singleStatement's end; a change to either silently collides names. Let single.ts own that naming once (Neon's open/finish split, or one exported function both use) and keep each write's width on BuiltParts so resultHeading is not recomputed three times. At `packages/engine/src/write/program/compile.ts:1805`.

> **Status:** fixed d03d5e66 — single.ts `openSingleStatement` names the writes' parts once and returns `OpenSingleStatement { end, finish }`; `case "single"` opens it, hands `end` to `ridingSingle` and finishes it with the riding, so compile.ts no longer predicts single.ts's names. `builtEnd` and `singleOf` are deleted, and each write's width (`resultHeading(…).length`) is computed once, on its `BuiltWrite`. Not a live bug: `builtEnd` ran the same loop, so the two agreed. Generated SQL byte-identical.

3. **Unscoped mutable `StatementSharing`, split `fills`/`held` arrays, and lying `{ kind: "member" }` fill source (`packages/engine/src/write/program/compile.ts`: `optimizedPlacement` `case "fill"` and `case "single"`)**
   - **Defect:** One mutable `StatementSharing` instance holds three distinct lifetimes: cross-statement carriers (`{ kind: "carrier" }`), statement-local CTEs (`{ kind: "enclosing" }`), and statement-local call evaluations (`carryEvaluation`/`clearEvaluations`).
     - In `case "fill"`, `step` separates `fills` and `held` into two independent arrays (rebuilding `const holds = new Set(held)`). `leading()` mutates global `sharing.carry(share, { kind: "enclosing", ... })` as a hidden side effect that `buildFillCarriers` must execute before lowering `sources`; `sources` tags held shares as `{ kind: "member", node: f.share.node }` purely to route them back through `w.cx` to that mutated entry; and `case "fill"` never calls `uncarry`, relying entirely on the post-statement `for (const f of fills)` loop to overwrite every `held` share.
     - In `case "single"`, `buildParts` defensively calls `sharing.clearEvaluations()` at both entry and exit, mutates `sharing.carry(share, source)`, and does not call `sharing.uncarry(step.shares)` until the end of `case "single"` (leaving statement-local CTEs carried across `ridingSingle`).
   - **Why it matters:** Violates "make illegal states unrepresentable," "no defensive cleanup," and explicit data flow. If `step.held` ever contains a share absent from `step.fills`, its `{ kind: "enclosing" }` CTE binding leaks permanently into all subsequent statements, generating SQL referencing a CTE from an earlier statement. `buildFillCarriers` also carries an invisible temporal ordering requirement between `leading()` and `sources`.
   - **Concrete change:**
     1. Replace `step.held` + 2-arm `fills` on `PlanStep` (`kind: "fill"`) with a 3-arm union:
        ```ts
        type PlannedFill =
          | { readonly kind: "member"; readonly carrier: Carrier; readonly node: RelNode; readonly relation: string }
          | { readonly kind: "share"; readonly carrier: Carrier; readonly share: PlannedShare }
          | { readonly kind: "heldShare"; readonly carrier: Carrier; readonly share: PlannedShare }
        ```
     2. Give `StatementSharing` a non-mutating statement scope `sharing.scoped()` (an overlay holding enclosing CTEs and evaluations on top of the cross-statement carrier map, discarded when the statement returns) and add `{ kind: "cte"; readonly name: string; readonly columns: ReadonlyArray<string> }` (or pass the scoped `dispatch`) to `CarrierFilling` instead of lying with `{ kind: "member" }`.
   - **What it deletes & prevents:** Deletes `step.held`, `const holds = new Set(held)`, both `sharing.clearEvaluations()` calls, `sharing.uncarry(step.shares)`, the fake `{ kind: "member" }` tag for held shares, and the hidden mutation side effect inside `leading()`. Makes leaking a statement-local CTE or call evaluation across statements — or having a held share without a carrier fill — unrepresentable.

> **Verdict: ADAPTED** (S-WRITE, small, P4). No leak exists: `held` is derived from `fills` by heldShares (write/schedule/plan.ts:789-800, 891), and the loop after the fill statement (write/program/compile.ts:1607-1616) re-carries every held share as its carrier. The representational point stands: make a held share a third fill arm in PlanStep (Neon's PlannedFill) to delete the separate array and the `holds` Set (compile.ts:1556-1590), and drop the redundant clearEvaluations on entry to buildParts. A scoped overlay StatementSharing is more than needed. At `packages/engine/src/write/program/compile.ts:1556`.

> **Status:** fixed da2c0783 — as the verdict reads it: a held share is a fill of its own kind, `heldShare` (write/schedule/plan.ts CarrierFill: member, share or heldShare), which heldShares marks once over the statement's fills, so PlanStep fill's `held` array and compile.ts's `holds` Set are deleted, `leading` builds a CTE for each heldShare fill and no other, and `sources` and the carry after the statement are exhaustive switches over the three kinds. CarrierSource `member` is now `node` (a described member's, a bound input's or a held share's node, lowered through its statement's dispatch), so a held share's fill is no longer tagged a member's. buildParts' entry clearEvaluations is deleted; its exit one and `uncarry` stay. No leak was reachable (`held` was computed from `fills`, and the carry after the statement re-carried each held share as its carrier), so there is no witness, and the scoped overlay StatementSharing is not made. Generated SQL byte-identical (own 13 files, qti-pie pantry 13 and ledger 18 files).

4. **Two-phase mutable `bound` map, inverted `planWrite`/`Lowering` order, and contradicting doc comment (`packages/engine/src/write/program/compile.ts`: `compileAt`)**
   - **Defect:** `compileAt` constructs an empty mutable `const bound = new Map<ParamId, BoundCarrier>()`, closes over it in `lowering.bound` and `w` (`writeContext`), hands `lowering.w.cx` to `planWrite` (via `(node) => heldEvaluationKey(lowering.w.cx, node)`), and only populates `bound` after `planWrite` returns (`for (const [param, carrier] of plan.bound) bound.set(...)`). Its doc comment explicitly states *"which the plan's carriers' typing reads this lowering to make, so it is held here once the plan is made"*, which directly contradicts the code: `carriers: { typing: sessionTyping(options.names) }` does not read `lowering` at all.
   - **Why it matters:** Violates "parse/construct once, never leave half-initialized states representable" and leaves a stale doc comment contradicting the code. Worse, it is a live phase-ordering hazard: `planWrite` evaluates `heldEvaluationKey(lowering.w.cx, node)` while `bound` is empty, whereas `case "single"` later calls `heldParts(sharing.index, w.cx, ...)` after `bound` is populated; any dependence of evaluation keying on `cx.bound` causes planning and lowering to silently disagree.
   - **Concrete change:** Construct `shareIndex = new ShareIndex(restated.ir.dag, unnarrowed, templates, placed.facts)` before `planWrite`. Narrow `heldEvaluationKey` to take only the pre-plan read-only inputs (`templates`, `reads`, `params`, etc. — or if it genuinely depends on carried bound inputs, supply `bound` inside `planWrite` once `plan.bound` is determined). Run `planWrite` first, construct an immutable `ReadonlyMap<ParamId, BoundCarrier>`:
     ```ts
     const bound: ReadonlyMap<ParamId, BoundCarrier> = new Map(
       [...plan.bound].map(([param, carrier]) => [param, carrierRows(carrier)])
     )
     ```
     and only then construct `w` and `lowering`.
   - **What it deletes & prevents:** Deletes the empty mutable `bound` map, the post-plan mutation loop, and the false doc comment. Makes constructing a `Lowering` or `WriteContext` with an unpopulated `bound` map impossible.

> **Verdict: ADAPTED** (S-WRITE, small, P4). The bound map is created empty (write/program/compile.ts:2266) and filled from plan.bound after planWrite, and its doc says the carriers' typing reads the lowering, which it does not (sessionTyping reads only names); what planning reads is lowering.w.cx through heldEvaluationKey (2303). No disagreement is live: evaluationKey, freeRefs and readsFeedback read the DAG, narrowing and templates, never bound (lower/conservative/context.ts:1338, 1610, 1708). Fix the doc, and where cheap compute the held evaluation keys without a LowerContext so planWrite runs first and bound is built immutable. At `packages/engine/src/write/program/compile.ts:2266`.

> **Status:** fixed ec38d5cf — as the verdict reads it: the doc is fixed, and the bound map is built immutable. plan.ts `boundCarriers(frontend, declaring)` makes each carried bound input's carrier, the first of the program's, before the plan; compileAt builds the `ReadonlyMap` every lowering reads its InputSets through from it before the lowering, and `planWrite(frontend, chosen, carried, evidence)` continues their supply (`CarrierSupply.following`), so its own carriers follow theirs. PlanEvidence `carriers`, the empty Map and the loop after planWrite that filled it are deleted. The held evaluation keys still read the lowering's LowerContext (freeRefs, readsFeedback and EvaluationKeys are its caches, which the lowering then reads), so computing them apart is not cheap and planWrite still runs after the lowering is built; it no longer fills anything the lowering reads. No disagreement was live, so there is no witness. Generated SQL byte-identical.

5. **Stringly-typed lookups, `O(W·(D + C))` rescans, parallel arrays, and runtime `defined(...)` assertions in `ridingSingle` and riding steps (`packages/engine/src/write/program/compile.ts`: `BuiltParts`, `ridingSingle`, `optimizedPlacement` `case "family"` and `case "single"`)**
   - **Defect:**
     - `BuiltParts.writes` discards `planned.relation`, keeping only `step.relation: string`. `ridingSingle` then rebuilds `named = new Map(...)` from `frontend.deltas` just to recover `Relation` and guard `delta === undefined`.
     - `ridingSingle` discards each write's index `at`, its `statement`, and whether `deltaCte(statement, cte)` exists, storing only `Map<string, Map<DeltaSide, DeltaCteName>>`. That forces: an `O(W·(D + C))` nested `flatMap` scan inside `for (const x of built.writes)`, an `O(W)` `built.writes.find` + `defined(...)` inside `statementOf` (called per `held()` lookup and again in `riding()`), a second `O(W)` `built.writes.findIndex` in `riding()`, a string `Set` `returned` to rediscover whether `deltaCte` returned `undefined`, a parallel `stashNames` array indexed via `defined(stashNames[i], ...)`, a third `defined(names.get(c.relation)?.get(c.side), ...)`, a single-use `const riding = () => ...` closure, and a pointless `writes: built.writes` pass-through.
     - Both `case "family"` and `case "single"` represent riding as two independent arrays (`step.readBacks`, `step.carries`), repeating `isNonEmpty(step.readBacks) || isNonEmpty(step.carries)` and duplicating the identical `RidingContext` object literal, while `case "single"` duplicates `built(buildParts)` and `singleOf(...)` in both branches.
   - **Why it matters:** Violates "make illegal states unrepresentable," "never re-validate/re-lookup what you already held," and first-principles `O(W + D + C)` complexity.
   - **Concrete change:**
     1. Keep `readonly relation: Relation` and `readonly width: number` on each element of `BuiltParts.writes`.
     2. Pre-index needed sides per target relation once in `O(D + C)` (`Map<string, Set<DeltaSide>>`), then iterate `built.writes.entries()` once to store:
        ```ts
        type PlannedDelta =
          | { readonly kind: "returned"; readonly at: number; readonly name: DeltaCteName; readonly cte: Cte }
          | { readonly kind: "empty"; readonly name: DeltaCteName }
        ```
        directly keyed by `(relation, side)` (computing `deltaCte(x.statement, name)` once). Map `carries` directly into `stashes` in one pass with no parallel `stashNames` array.
     3. Replace `readBacks`/`carries` pairs on `"family"` and `"single"` `PlanStep`s with `readonly riding: PlannedRiding` (`{ readonly kind: "none" } | { readonly kind: "riding"; readonly readBacks: ReadonlyArray<ReadBack>; readonly carries: ReadonlyArray<CarriedSide> }`), hoist one `ridingContext` in `optimizedPlacement`, and return `{ readonly riding: Riding; readonly riders: ReadonlyArray<RidingReadBack> }` from `ridingSingle` so `case "single"` builds `parts` and constructs the single statement once.
   - **What it deletes & prevents:** Deletes `named`, `delta === undefined`, `statementOf`, both `built.writes.find`/`findIndex` scans, the `returned` string `Set`, `stashNames`, two `defined(...)` assertions, the `riding()` thunk, `writes` pass-through, and duplicated `RidingContext`/`isNonEmpty` branches. Reduces complexity from `O(W·(D + C))` to `O(W + D + C)` and eliminates index/string-desync bugs.

> **Verdict: ADAPTED** (S-WRITE, small, P4). ridingSingle (write/program/compile.ts:1909-2014) rebuilds `named` from frontend.deltas, finds each write by relation with find/findIndex plus defined, and keeps a `returned` string Set and a parallel stashNames array. W, D and C are one stratum's writes and deltas, so the complexity claim is immaterial, but the lookups re-derive what BuiltParts dropped. Keep relation and index on BuiltParts.writes and build each delta CTE once in one pass over built.writes.entries(); the PlannedRiding union is optional. At `packages/engine/src/write/program/compile.ts:1909`.

> **Status:** fixed d03d5e66 — a single or family step's riders are one `PlannedRiding` (write/schedule/plan.ts: `none`, or `riding` with its read-backs and carried sides) instead of the `readBacks`/`carries` pair. `BuiltWrite` keeps its relation and statement, so `ridingSingle` names each delta side once, in write order, as a `RidingDelta` (`returned` with its write's position and CTE, or `empty`), indexed once by relation and side: O(W + D + C). `named`, `statementOf`, both `find`/`findIndex` scans, the `returned` string Set, `stashNames`, the `riding()` thunk, `deltaIn` and the duplicated `RidingContext`/`isNonEmpty` branches are deleted. One `defined` is left, the carried side's delta, which the plan guarantees. Generated SQL byte-identical.

6. **Checked `WriteFrontend` and restated `WriteFrontend` share the same type (`packages/engine/src/write/program/compile.ts`: `PreparedWrite.compile`, `compileAt`, `optimizedPlacement`)**
   - **Defect:** `PreparedWrite.compile` creates `const restated: WriteFrontend = Object.freeze({ ...this.frontend, ...this.frontend.restated })`, preserving the exact same type `WriteFrontend` (including stale `.restated` and `.restate` properties). `compileAt` keeps both `frontend` and `restated` in scope and threads one or the other into `placementOf`, `ShareIndex`, `writeContext`, `planWrite`, `optimizedArtifact`, `immediateOf`, `callerParams`, `clockedParams`, `decideBinding`, and `CompiledWrite.frontend`.
   - **Why it matters:** Violates "brand/distinguish what is distinct" and "make illegal states unrepresentable." Passing unrestated `frontend` to `planWrite` or `optimizedArtifact`, passing `restated` to `CompiledWrite.frontend`, or restating twice all type-check silently and compile the wrong DAG.
   - **Concrete change:** Define a distinct type stripped of the restatement fields:
     ```ts
     declare const restatedBrand: unique symbol
     export type RestatedFrontend = Omit<WriteFrontend, "restated" | "restate"> & {
       readonly [restatedBrand]: true
     }
     export const restateFrontend = (frontend: WriteFrontend): RestatedFrontend
     ```
     Type `placementOf`, `planWrite`, `optimizedArtifact`, `optimizedPlacement`, and `RidingContext.frontend` to accept `RestatedFrontend` (and `chosenIn` to return a distinct `RestatedChosenTargets`).
   - **What it deletes & prevents:** Deletes stale `.restated`/`.restate` fields from the restated value and makes mixing checked vs. restated frontends or double-restating a compile-time type error.

> **Verdict: ACCEPTED** (S-WRITE, small, P4). PreparedWrite.compile builds `restated` by spreading frontend.restated over the frontend and types it WriteFrontend (write/program/compile.ts:2189), so compileAt can pass either where the other is meant, and it already mixes them at placementOf(restated.ir.dag, this.frontend). A distinct RestatedFrontend type made by one function makes each use explicit. At `packages/engine/src/write/program/compile.ts:2189`.

> **Status:** fixed 7665ced0 — as the verdict reads it: plan.ts `RestatedFrontend` (WriteFrontend without `restated` and `restate`, branded) and `RestatedTargets` are minted only by `restatedWrite(frontend, chosen)`, which compileAt calls once. planWrite, boundCarriers and plan.ts's step builders, optimizedArtifact, optimizedPlacement, `RidingContext.frontend`, familyProgram, memberSlotOf, filledInput and keyBindings take it, planWrite the `RestatedTargets`, and `CompiledWrite.frontend` stays the checked WriteFrontend, so passing either where the other is meant, planning put targets not read through the restatement, or restating twice no longer type-checks. placementOf takes the catalog (finding 7), so the placement no longer reads `restated.ir.dag` beside `this.frontend`; decide.ts freshLayoutOf, which both front ends reach, takes `Pick<WriteFrontend, "fresh" | "laws">`. Not a live bug: every use passed the right front end, and the placement's catalog reads only the laws and views, the same in both, so there is no witness. Generated SQL byte-identical.

7. **Uncoupled `WriteWorld` vs. `WriteFrontend`/`ActionCheck` causing runtime `defect(...)`, non-exhaustive `.kind` branches, and per-check recomputation (`packages/engine/src/write/program/compile.ts`: `entryCheckOf`, `actionEntryCheckOf`, `compileAt`, `placementOf`)**
   - **Defect:**
     - `actionEntryCheckOf` checks `if (world.kind !== "role") defect(...)` deep inside lowering because `WriteFrontend`, `WritePlan`, and `PrepareWriteOptions` allow pairing a role frontend/plan (containing `"membership"` checks) with a `"reality"` `WriteWorld`.
     - `actionEntryCheckOf` uses `if (check.kind === "claimed") return ...` and implicitly falls through to `"membership"` rather than switching exhaustively on `check.kind`. Similarly, `compileAt` uses binary ternaries on `options.world.kind === "role"` and `node.kind === "Union"` instead of exhaustive switches.
     - `actionEntryCheckOf` calls `frontend.schema.definitions()` and `evidenceCatalog(frontend)` on every `check` step and on every check of every admitted action in every `admit` step (in addition to `placementOf` calling `evidenceCatalog` again), even though both are constant for the entire compile.
   - **Why it matters:** Violates "make illegal states unrepresentable," "parse at the boundary; never re-validate inside," and "exhaustive dispatch over tags." A mismatched `preparedWrite(schema, roleFrontend, realityOptions)` only fails via an ICE deep in statement emission, a new `ActionCheck`/`WriteWorld`/keyed-node variant silently falls into the wrong branch, and schema definitions/catalogs are rebuilt per check.
   - **Concrete change:** Parameterize `WriteFrontend<W extends WriteWorld["kind"]>` and `WritePlan<W>` (keeping `WriteFrontend` free of installed `world.names` so `preparedWrite` continues sharing one role frontend across installations) so `ActionCheck<"reality">` excludes `"membership"` and `PreparedWrite`/`compileAt` pairs `WriteFrontend<W>` with `Extract<WriteWorld, { readonly kind: W }>`. Precompute `const base = frontend.schema.definitions()` and `const catalog = evidenceCatalog(frontend)` once in `compileAt` and pass them in. Replace the `if`/ternary `.kind` dispatches in `entryCheckOf`, `actionEntryCheckOf`, and `compileAt` with exhaustive `switch`es ending in `never`.
   - **What it deletes & prevents:** Deletes the runtime `if (world.kind !== "role") defect(...)` guard and repeated `definitions()`/`evidenceCatalog()` calls per check. Makes pairing a role frontend with a reality world or silently mis-handling a newly added `ActionCheck`, `WriteWorld`, or keyed-restriction

> **Verdict: ADAPTED** (S-WRITE, small, P4). actionEntryCheckOf (write/program/compile.ts:2116-2147) handles `claimed` by an if and falls through to membership, defects when the world is not a role's (2131), and calls frontend.schema.definitions() and evidenceCatalog(frontend) for every check. Use an exhaustive switch on check.kind, compute definitions and the catalog once in compileAt, and check the frontend/world pairing once where preparedWrite pairs a frontend with options; parameterizing WriteFrontend by world kind is a large change for one guard. At `packages/engine/src/write/program/compile.ts:2131`.

> **Status:** fixed 7665ced0 — as the verdict reads it: entryCheckOf and actionEntryCheckOf are exhaustive switches over `check.kind`, the membership arm over `world.kind`; compileAt makes the schema's base and its evidence catalog once (`CheckBasis`, Lowering `checks`), which every check and the placement (`placementOf(dag, catalog)`) read; the binding is `bindingOf`, a switch on the world, and the keyed restriction a switch on `node.kind`. preparedOver, through which prepareWrite and preparedWrite both pair a front end with options, checks once that the front end's schema and the options are of one world, so a mispairing dies where it is prepared, whether or not the write has a query entry; the membership arm's reality case stays as the narrowing the unparameterized WriteFrontend needs, unreachable past preparedOver. No caller mispairs (program/workload/change.ts preparedFrom pairs a role's checked schema with writeOptionsOf's role world), so there is no witness. Generated SQL byte-identical.
