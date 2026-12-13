# Verdicts: w-laws-model-2
Status: exhausted (Neon v2 exhausted on length, no answer; v3 none) | Cost: $0.00

Neon answers used: none (v2 exhausted, v3 not run). Every question answered and every finding raised by the verifier (NCUT-b09) against origin/main fb02f4a4.

## Questions

| Q | Answer | Mechanism or finding |
|---|---|---|
| 1 | Holds | Same plan as part 1: the Recognizer's family/fold/tree planning (FamilyPlanner) puts each axis on an FK or a judged rule (lawColumnsDischarge for law-column axes, rows holder for field-term axes into mutable targets), riders carried as ImpliedBy rule pairs; fold accumulators get CHECKs and pins; unhandled shapes are refused. undischargedLaws holds the model to no law left. |
| 2 | Holds | uniques.ts describes each unique object by the fields its UNIQUE/PK/WITHOUT OVERLAPS holds and the guards (law-column selections) both rows meet, matching the objects plan.ts emits; restate.ts installedLaw reads the law as installed. These host descriptions decide witnesses and ON CONFLICT arbiters, not enforcement, which is the installed constraint itself, so a mismatch would mis-name a refusal, not admit a breach; no mismatch found. |
| 3 | Holds | Proofs read from stored facts are held by construction: keys by UNIQUE/PK, NOT NULL on every column, keyGenerated fields by a row CHECK, roster domains by the domain CHECK (migrated with the roster), closed contents by the immutability guards with the data-step recheck. CLOSED-FACT-CARDINALITY (docs/open-work.md) is a recorded open type-vs-engine question, not an unsound check. |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---|---|---|---|---|
| own-1 | rosterDischarges skips the containment for a field typed by a subset of the roster | DISPROVED | data | packages/engine/src/laws/model/plan.ts :: rosterDischarges: baseOf(type) of a closed-id subset is its roster; the subset's domain admits a subset of the roster's codes, each an id of the closed relation (the roster's rows), so the containment holds for every typed value. | Drop |
