# Neon review: the laws model and the law IR (call 1 of 4)

Call `laws.1`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer cut off at the output limit (finish_reason length); the findings below are those it wrote before the cut.

## Scope

- `packages/engine/src/laws/model/model.ts (lines 1 to 1078; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **`packages/engine/src/laws/model/model.ts` — `immediateOf`, `deferrable`, `fkEdges`: unsound `.some(...)` check for statement-level containment evidence, and `PeriodForeignKey` contradiction**
   - **Why it matters:** Two real bugs plus duplicated deferral logic:
     1. *Soundness bug:* `immediateOf` marks a containment law `immediate` whenever `plan.natives.some(...)` matches a single immediate constraint, ignoring both other deferred FKs on the same plan and any COMMIT-deferred `PlannedRule` on the plan. A containment discharged by one immediate native plus a deferred FK or a deferred rule trigger is falsely advertised as holding at every statement (`LawModel.immediate` → `LawModel.existence`). The author had to write `.some` instead of `.every` because `LawPlan.natives` mixes supporting objects (`LawColumn`, `Unique`, `ReverseIndex`) with enforcing constraints.
     2. *`PeriodForeignKey` contradiction:* `fkEdges` includes `PeriodForeignKey` as a statement-ordering FK (`(n.kind === "ForeignKey" && n.deferral !== "deferred") || n.kind === "PeriodForeignKey"`), and `partsKey` reads `object.deferrable` on `PeriodForeignKey`, yet `deferrable()` rejects `PeriodForeignKey` and `immediateOf()` ignores it completely. Either `PeriodForeignKey` can be non-deferrable (so `immediateOf` drops valid immediate evidence and deferral is duplicated elsewhere), or it is always deferred (so `fkEdges` wrongly injects deferred edges into the cycle graph, falsely deferring non-cyclic FKs).
     3. `deferrable(n, deferred)` is computed once in `immediateOf` on raw `LawPlan`s and computed a second time when materializing natives.
   - **Concrete change:** Unify FK and PERIOD FK deferral into one function called once during plan resolution, and classify every resolved native exhaustively into `"support" | "statement" | "commit"` so `immediateOf` reads the resolved enforcement timing:
     ```ts
     type EnforcementTiming = "support" | "statement" | "commit"

     const fkDeferrable = (
     	n: Extract<NativePlan, { readonly kind: "ForeignKey" | "PeriodForeignKey" }>,
     	deferral: Deferral
     ): boolean => {
     	switch (n.deferral) {
     		case "rule":
     			return deferral.rule({
     				relation: n.relation,
     				target: n.target,
     				targetFields: n.targetColumns.flatMap((c) => (c.kind === "field" ? [c.field] : []))
     			})
     		case "cycle":
     			return deferral.onCycle(n.relation.name, n.target.name)
     		case "immediate":
     			return false
     		case "deferred":
     			return true
     	}
     }

     const containmentTiming = (object: NativeObject): EnforcementTiming => {
     	switch (object.kind) {
     		case "ForeignKey":
     		case "PeriodForeignKey":
     			return object.deferrable ? "commit" : "statement"
     		case "ClosedCheck":
     		case "TableCheck":
     			return "statement"
     		case "PrimaryKey":
     		case "Unique":
     		case "WithoutOverlaps":
     		case "LawColumn":
     		case "Domain":
     		case "RosterDomain":
     		case "ReverseIndex":
     			return "support"
     		default: {
     			const _: never = object
     			return _
     		}
     	}
     }

     const isImmediateContainment = (
     	law: TheoryLaw,
     	natives: ReadonlyArray<NativeObject>,
     	rules: ReadonlyArray<PlannedRule>
     ): boolean => {
     	if (law.detail.kind !== "containment" || rules.length > 0) return false
     	let hasStatement = false
     	for (const n of natives) {
     		const timing = containmentTiming(n)
     		if (timing === "commit") return false
     		if (timing === "statement") hasStatement = true
     	}
     	return hasStatement
     }
     ```
     **Deletes:** The duplicate deferral computation on `LawPlan`s, the separate `PeriodForeignKey` deferral path, and the unsound `plan.natives.some(...)` check. **Impossible bug class:** A partially-deferred containment (or one with a deferred rule trigger) can no longer be marked `immediate`, and `ForeignKey` / `PeriodForeignKey` deferral can no longer diverge between `fkEdges`, materialization, and `immediateOf`.

> **Verdict: ACCEPTED** (S-ISO, small, P1). immediateOf (laws/model/model.ts:845-859) treats a containment law as immediate if any native is a GeneratedCheck or TableCheck, ignoring the plan's COMMIT rules and deferrable foreign keys. judgedPlan (laws/model/plan.ts:826) and #containment (plan.ts:2541-2610) add family-pin GeneratedChecks next to a rule or a deferred FK, and theoryEvidence then labels the containment 'immediate' (analysis/theory/theory.ts:1086). In-transaction reads therefore rely on a guarantee that only holds at COMMIT. Fix: immediate only when the plan has no rules, no deferrable FK or PERIOD FK, and a statement-time native that enforces the whole law. At `packages/engine/src/laws/model/model.ts:845`.

> **Status:** fixed 0ec56cac — each native object kind states when it refuses a state breaking a law it lists (laws/model/model.ts enforcement: support, statement or commit, one exhaustive switch), enforcedOf keeps the latest over the merged objects and rule triggers, and immediate is the laws held at the statement; the plan-level `.some` and the PERIOD foreign key's DeferralQuery are deleted, a PERIOD foreign key stated deferrable. Witness test/unit/laws/model/fin.test.ts aFamilysNativesAre21sThreeAxesEveryFamilyOfGroupWidth1Or2OrderedOrCountedWith0To2CopiesOnEachAxis, its kept case `:-:0.0.0.0.0.0.0.1` (an ordered family's accumulated copy on its deferred last axis) red before the fix; two kills. Its fkEdges half, fixed 8b1c9ed5: fkEdges takes no PERIOD foreign key as an edge of the graph whose cycles the schema-wide deferral reads (laws/model/model.ts), since one is always deferred and orders no write's statements, so a cycle only a PERIOD foreign key closes defers no plain foreign key on it. Witness test/unit/laws/model/coverage.test.ts aPERIODForeignKeyClosesNoCycleOfTheForeignKeysThatOrderAWritesStatements, red before the fix; two kills; byte-identical over grizzle's own config and qti-pie's pantry and ledger.

2. **`packages/engine/src/laws/model/model.ts` — `undischargedLaws`, `LawModel`, `CycleSource`: dual false-negative soundness bugs and conflated installation vs. scoped models**
   - **Why it matters:** `undischargedLaws` checks `discharged.has(law.id)` where `discharged` unions `model.natives.flatMap((n) => n.object.lawIds)`, `model.migrationLaws`, and `model.rules.map((r) => r.law.id)`. Two real soundness bugs let an unenforced law pass:
     1. *Non-enforcing natives counted as discharge:* `model.natives` includes `LawColumn` and `ReverseIndex`, both of which carry `lawIds` even though neither enforces any law. If a law plans a `LawColumn` or `ReverseIndex` and its constraint or `RuleTrigger` is omitted (e.g., by a bug or scoped filtering), `undischargedLaws` sees `law.id` on the helper column/index and falsely reports the law as discharged.
     2. *Multi-part laws unchecked for completeness:* `RuleTrigger` carries `part: RulePart` (*"The part of its law it judges"*), so one `LawId` can split across multiple discharge parts (e.g., a native plus a rule, or two rule parts). Testing set membership of `law.id` passes whenever *any one* part survived, silently accepting a dropped part.
     3. *Parse-don't-validate violation:* `LawModel` conflates a complete installation model (`CycleSource.kind === "planned"`, every law fully discharged) with a role-scoped model (`CycleSource.kind === "recorded"`, rules over unchanged relations omitted), forcing `installationOver` to run a post-hoc runtime scan (`undischargedLaws`).
   - **Concrete change:** Record discharge **per law** using a discriminated union that separates enforcing discharge from supporting natives, and distinguish a complete `InstallationLawModel` from a `ScopedLawModel` by excluding the `"unchanged"` arm at the type level:
     ```ts
     export type EnforcingNativeKind = ConstraintNativeKind | "Domain" | "RosterDomain"

     export type LawDischarge =
     	| { readonly kind: "migration" }
     	| {
     			readonly kind: "enforced"
     			readonly constraints: ReadonlyArray<NativeOf<EnforcingNativeKind>>
     			readonly rules: ReadonlyArray<RuleTrigger> // every planned RulePart accounted for
     	  }

     export type ScopedLawDischarge = LawDischarge | { readonly kind: "unchanged" }

     export interface LawModelBase<D extends ScopedLawDischarge> {
     	// ... shared fields ...
     	readonly discharges: ReadonlyMap<LawId, D>
     }
     export type InstallationLawModel = LawModelBase<LawDischarge>
     export type ScopedLawModel = LawModelBase<ScopedLawDischarge>
     ```
     Construct each `LawDischarge` directly from its `LawPlan` (verifying that every planned `RulePart` has a matching `RuleTrigger` and that `constraints.length + rules.length > 0` for non-migration laws — never counting `LawColumn` or `ReverseIndex`). **Deletes:** `undischargedLaws` and its post-hoc call in `installationOver`. **Impossible bug class:** A `LawColumn`/`ReverseIndex` can never satisfy law discharge, a partially discharged multi-part law cannot be constructed, and an installation consumer can never accept a scoped model with omitted rules.

> **Verdict: ADAPTED** (S-ISO, small, P3). undischargedLaws (laws/model/model.ts:555) treats any native as discharge, including LawColumn and ReverseIndex natives, which enforce nothing on their own. Better: count only enforcing natives (keys, checks, FKs, rules). Neon's multi-part version is wrong, because rules are filtered per whole plan (model.ts:1345-1349), not per part. At `packages/engine/src/laws/model/model.ts:555`.

> **Status:** fixed 5dde96d2 — undischargedLaws reads the laws enforcedOf gives a statement or a COMMIT (laws/model/model.ts), so a law only a law column or a reverse index lists, whose enforcement is support, is undischarged. Witness test/unit/laws/model/discharge.test.ts aLawColumnAndAReverseIndexDischargeNoLawOnTheirOwn, its kept case `:-:0.0` red before the fix; one kill.

3. **`packages/engine/src/laws/model/model.ts` — `lawPatterns`: silently drops regex patterns in generated `LawColumn` guards/terms and `Domain` checks**
   - **Why it matters:** Real bug. `lawPatterns` extracts regex patterns via an ad-hoc `switch (n.object.kind)` that handles `TableCheck` and `ClosedCheck` and returns `[]` for `LawColumn` and `Domain`. In the exact same file (`ColumnLowering.#lower`, lines 1012–1020), a generated `LawColumn` lowers `plan.selection.conjuncts` through the exact same `#guard` as `ClosedCheck` into `value.guard` and lowers `own.term` into `value.term`. Those expressions do not appear in stored field types, `generationOf(f)`, family folds, `TableCheck`, or `ClosedCheck`. Any partial `Unique`, partial `ForeignKey`, or guarded key term whose selection or term contains a regex match omits that pattern from `LawModel.patterns`, failing host evaluation/witnessing. Likewise, `Domain` natives carry `DomainCheck` (`{ kind: "pattern", regex } | { kind: "predicate", predicate }`), which `lawPatterns` skips.
   - **Concrete change:** Replace the ad-hoc `nativePatterns` switch with one canonical exhaustive extractor over `NativeObject`:
     ```ts
     export const nativePatternSources = (object: NativeObject): ReadonlyArray<PatternSource> => {
     	const fromExpr = (e: ScalarExpr) => tablePatterns(predicateTable(e))
     	switch (object.kind) {
     		case "TableCheck":
     			return fromExpr(object.predicate)
     		case "ClosedCheck":
     			return object.guard.flatMap((g) => fromExpr(g.predicate))
     		case "LawColumn":
     			return object.value.kind === "generated"
     				? [...object.value.guard.flatMap(fromExpr), ...fromExpr(object.value.term)]
     				: []
     		case "Domain":
     			return object.check.kind === "checked"
     				? object.check.terms.flatMap((t) =>
     						t.kind === "pattern" ? [t.regex] : fromExpr(t.predicate)
     					)
     				: []
     		case "PrimaryKey":
     		case "Unique":
     		case "WithoutOverlaps":
     		case "ForeignKey":
     		case "PeriodForeignKey":
     		case "RosterDomain":
     		case "ReverseIndex":
     			return []
     		default: {
     			const _: never = object
     			return _
     		}
     	}
     }
     ```
     **Deletes:** The local `nativePatterns` switch in `lawPatterns` (and any second native-expression walker). **Impossible bug class:** Generated `LawColumn` and `Domain` regex patterns can no longer be omitted from `LawModel.patterns`, and adding a new `NativeObject` variant forces compile-time handling.

> **Verdict: REJECTED**. lawPatterns (laws/model/model.ts:573) collects the patterns the host itself evaluates. The host never evaluates a generated law column (runtime/write/witness.ts:858-868 reads only filled ones), and a domain's predicates are already covered by the typePatterns of the field types that carry it (scalar/regex/patterns.ts:345-361), so nothing is missed. At `packages/engine/src/laws/model/model.ts:573`.

> **Status:** wrong — lawPatterns collects what the host evaluates; the host reads a law column's filled value, never its generation (runtime/write/witness.ts columnValue), and typePatterns already walks a domain's predicate and a variant's arm checks (scalar/regex/patterns.ts typePatterns).

4. **`packages/engine/src/laws/model/model.ts` — `partsKey` and `nativeIdentity`: broken generated `TableCheck` dedup, duplicate immediate+deferred FKs, tuple-length collision trick, and parallel FK column arrays**
   - **Why it matters:** Two real bugs and two representational hazards:
     1. *Broken generated `TableCheck` dedup:* `nativeIdentity`'s contract states *"every law it discharges left out, so two plans of one object are one object"*, yet `partsKey` hashes `object.check.law` (a `LawId`) for generated `TableCheck`s (line 637). Two distinct laws generating the exact same `(relation, predicate)` CHECK can **never** merge and install duplicate `CHECK` constraints on the same table.
     2. *Duplicate immediate + deferred foreign keys:* `partsKey` hashes `String(object.deferrable)` for `ForeignKey` (line 657) and `PeriodForeignKey` (line 623). When one law plans `deferral: "immediate"` and another plans the same FK as `"deferred" | "rule" | "cycle"`, both constraints are installed on the exact same columns — the immediate FK still rejects transient violations at statement end while the deferred FK adds pure redundant COMMIT trigger work.
     3. *Unenforced tuple-length invariant:* `NativeIdentity` is `readonly [string, ...Array<string>]`, mixing `keyTuple(...)` (relying on length ≥ 2) with 1-tuples `[partsKey(...)]` (relying on length 1) to prevent collisions. Meanwhile lines 618, 621, and 646 allocate 1-element arrays (`columnNames([object.range])`) just to call `columnKey`, and `ForeignKey`/`PeriodForeignKey` represent column pairs as two parallel arrays (`columns`, `targetColumns`) — admitting length mismatches — unlike `ClosedCheck`, which already uses `pairs`.
   - **Concrete change:**
     - Remove `law` from generated `TableCheck` (`check: { readonly kind: "declared"; readonly name: string; readonly named: Identity<"check"> } | { readonly kind: "generated" }` — `lawIds` already carries all laws, and the `generatedCheck` identity is minted from the merged check after dedup) and drop `object

> **Verdict: ADAPTED** (S-ISO, small, P4). partsKey (laws/model/model.ts:661-716) keys a generated CHECK by its law, so two plans can emit equal duplicate CHECKs, and it puts an FK's deferrable flag in its identity. For 'rule' and 'cycle' FKs deferral is a function of relation, target and columns, so plans already agree. Better: dedupe generated CHECKs by (relation, predicate), named from the merged lawIds, and drop deferrable from the identity, deciding it once per FK. At `packages/engine/src/laws/model/model.ts:661`.

> **Status:** fixed 88d92d78, its foreign key half — partsKey keys a foreign key by its relation, its columns, its target and the target's columns, never its deferral, and the merge holds a merged foreign key immediate where any plan of it is (laws/model/model.ts `replanned`), naming every plan's law; two plans of one key that disagreed on its deferral had compiled to a Defect (laws.2 #1). Witness test/unit/laws/lowered-rules.test.ts aForeignKeyAStatedContainmentAndALoweredRulesPartBothPlanIsOneConstraintImmediateWhereTheStatedContainmentsIsNamingBothLaws, red at its parent; two kills; no schema that compiled changes. Its CHECK half is wrong, its law deleted d44f5d8e: partsKey reads a generated CHECK's predicate by its expression's label, which one plan's lowering names (laws/model/model.ts #lowerCheck), and no two laws state one CHECK's row conditions on a table, a law's being one CHECK, their conjunction, its own (laws/model/plan.ts RowConditions, conditionsOf), so the law beside the label kept no merge apart; TableCheckOrigin's generated arm holds no law now (ir/law.ts), byte-identical.
