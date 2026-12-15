# Verdicts: w-laws-model-1
Status: exhausted (Neon v2 exhausted on length, no answer; v3 none) | Cost: $0.00

Neon answers used: none (v2 exhausted, v3 not run). Every question answered and every finding raised by the verifier (NCUT-b09) against origin/main fb02f4a4.

## Questions

| Q | Answer | Mechanism or finding |
|---|---|---|
| 1 | Holds | Every law gets a LawPlan (Recognizer.plan): native objects, an implied plan naming the object that refuses it, a judged rule (holder judge or rows), a roster/domain typing, or the migration for closed-only laws; anything else is refused at compile (UnsupportedLawFamily). model.ts undischargedLaws asserts no law of an installation's model is left undischarged; Specializer.run drops a rule only where its reads miss every ordinary and stored relation (closed-only, a migration law). |
| 2 | Holds | containmentDischarge/targetDischarge: into a mutable target a field-term containment is held by row probes on both sides (target loss re-probes sources and the target), else its FK, whose RESTRICT check PostgreSQL runs on target change; into an unchanging target an FK checked at each source write; a selected or keyless target is judged whole only where wholeRule admits unit-locality, else native or refused. The FK lowering of a rule (analysis/theory/laws.ts #lowering, read by ruleRoute) is exact: each match keyed by its term fields, existentials bound once, so the conjunction of per-match FKs equals the target. |
| 3 | Holds | Implied keys (impliedKeysOf/breaksKey) imply only where every pair the implied UNIQUE holds apart breaks the implying key, guards and equated fields included; a ranged key is implied only by a scalar key, which needs equality of fields the overlap rows share. The closed premise (immutable rows) is held by the immutability guards, and its only exception, a data step, rechecks every rule and refills every stored relation over a closed relation (recheck.ts). rosterDischarges needs a lone field whose roster domain is exactly the closed relation's ids. |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---|---|---|---|---|
| own-1 | A ranged projected key implied by a scalar key on equality the overlap does not give | DISPROVED | data | packages/engine/src/laws/model/plan.ts :: impliedKeysOf / breaksKey: kept keys exclude range fields (scalarKeys) and standing projected keys have no range term, so the implying key's terms lie among the ranged key's scalar columns, fixed fields or equated fields; two rows the WITHOUT OVERLAPS would refuse are equal there and both in its selection, so they break the implying key, whose UNIQUE refuses them. | Drop |
| own-2 | A containment into a stored derived relation discharged as an FK that misses the upkeep's deletes | DISPROVED | data | packages/engine/src/laws/model/plan.ts :: targetChanges / containmentDischarge: #containment defects on a stored side ('the theory judges one with a stored derived side as a rule over a query'), and analysis/theory/laws.ts #lowering returns byTriggers unless every match's target is an ordinary relation, so no FK into a stored table is planned. | Drop |
| own-3 | A plain containment into a superkey target refuses rows the law admits | DISPROVED | refusal | packages/engine/src/laws/model/plan.ts :: keyHolds / containmentDischarge: keyHolds requires a declared key or a projected key whose terms lie among the target's terms (keyedBy) or a fixed target's key (fixedKeyOf), so the referenced UNIQUE is that key or a superkey of it, which refuses nothing the key admits; a target no key holds apart is never given a UNIQUE (refused or judged). | Drop |
