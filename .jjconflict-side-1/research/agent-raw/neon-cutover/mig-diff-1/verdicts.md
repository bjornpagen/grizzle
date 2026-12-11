# Verdicts: mig-diff-1
Status: exhausted (Neon v2 exhausted on thinking, no answer; v3 not run) | Cost: $0.00

Neon answers used: none. Every question answered by the verifier against origin/main fb02f4a4.

## Questions

| Q | Answer | Mechanism / finding |
|---|---|---|
| 1 | Breaks | Breaks: mig-declared#own-1 (data): the Differ keys kept tables by schema-qualified ident, so a relation moved to another level is removed (DROP TABLE in publish.removed) and created anew; no other change of a kept relation drops rows: a field is converted by cast only where representationOf says the values carry (keepsValues), else set aside and filled from the reviewer's value with the old column standing until structure.settle; a declared-dropped field goes last in publish.removed; renames are RENAME in setup.drop. |
| 2 | Holds | Every constraint over a column the migration fills is added after it: set-aside NOT NULL in structure.settle after every fill, carried NOT NULL after the backfill (backfill.ts notNulls), placeholder DROP DEFAULT after the reviewer's UPDATE, CHECKs/FKs NOT VALID in structure.constraints after structure.backfill and validated in Validate/revalidate, keys over converted columns re-added in structure.constraints, other keys built concurrently and attached in Publish; SET CONSTRAINTS ALL IMMEDIATE (checkedAtOnce) before the first data step; namedOrder defects on a wait across slots. |
| 3 | Holds | Kept objects are compared by definition, not text alone: tables field by field (fieldChange, retyped through domains and rosters), keys/CHECKs/FKs by redefinedConstraint over keyOrCheckDefinition, functions by header and source digest (sameRecord), stored tables by meaning (viewDropsOf), law columns by record with SET EXPRESSION where only the generation moved. The destructive recreates are of derived objects only (stored tables refilled in structure.stored, heads and founding tables refilled, rule log tables, sessions on a DDL change). Partial generations occur only on law columns, which sameRecord compares. |
| 4 | Holds | takenByReplacement records every object built over a converted/redefined/revalued/re-expressed column and dropReplaced drops it in structure.drop; its target object's arrival is `replaced`, so its visit creates it again (ownConstraint, foreignKey, index, lawColumn); views above a rewritten table are dropped top-down and recreated WITH NO DATA then filled; role worlds dropped in structure.drop are recreated in structure.worlds with regrantWorld, or in publish.worlds, and grants() regrants every reset object; foreign keys over a swapped/replaced key are unbound and rebound (unbind, rebind). |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---|---|---|---|---|
| - | none | - | - | - | - |

## Notes

The level-move data loss is filed once, under mig-declared#own-1 (alert-own-1.md there); its diff half is Differ.keptTablesOf keying tables by `table:<schema>.<name>`.
