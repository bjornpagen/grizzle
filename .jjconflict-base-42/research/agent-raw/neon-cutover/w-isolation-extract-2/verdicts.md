# Verdicts: w-isolation-extract-2

Status: exhausted (Neon v2 cut off on thinking, no answer; no v3) | Neon answers used: none | Cost: $0.00

## Questions

| Q | Answer | Mechanism or finding |
|---|---|---|
| 1 | Holds | Walk covers every Expr operand (operandsOf is an exhaustive switch; count(*) FILTER is its only filter), every sublink (exists/subquery/array/among), every FROM kind (table, probe, derived incl. LATERAL, cte, function args, VALUES, arrays/carrier reads), DML WITH/RETURNING/ON CONFLICT SET+WHERE/MERGE WHENs; a role's row policy USING (#policed), query-entry views (#defined), world functions (#inlined) are read as their owner; an unknown table, function or statement is an opaque read that the borrow rules refuse (`facts`). Reads no statement shows (FK checks, rule triggers, family upkeep of kept columns) are read from RelationFacts (references, triggerLaws, families.kept) by borrows.ts. changesNoRow/rowlessFrom drop only statements that yield no row whatever the tables hold. |
| 2 | Holds | A read is named by relationOf(table) (a relation's table, a whole view, a place's head table numbered as its relation); the unit is assigned in analysis/isolation/borrows.ts from BorrowInstallation.units, never by the extractor; a found key is re-read by the guard after the locks (LookupMoved). |
| 3 | Holds | Only `probe` (a scan of the statement's own written relation at what its INSERTs propose) and `arbiter` modes are read as decided by PostgreSQL's unique/exclusion check; every other read keeps positive/negated/counted mode with its probes for the borrow rules; statements after the member's last decision are single-snapshot observations (borrows.ts lastDecision). |

## Findings

None: no Neon hypothesis to verify, and no defect found reviewing the whole file against the questions.
