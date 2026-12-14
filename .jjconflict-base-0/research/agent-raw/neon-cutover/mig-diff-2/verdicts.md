# Verdicts: mig-diff-2
Status: exhausted (Neon v2 exhausted on thinking, no answer; v3 not run) | Cost: $0.00

Neon answers used: none. Every question answered by the verifier against origin/main fb02f4a4.

## Questions

| Q | Answer | Mechanism / finding |
|---|---|---|
| 1 | Breaks | Breaks: own-1 (other): a generated field made caller-written is dropped in structure.drop and re-added at a placeholder (fieldChange `rewritten`), losing its values though DROP EXPRESSION would carry them. Every other change carries rows: conversion by cast only when keepsValues, set-aside fill otherwise, drawn fields redrawn in place, a drawn field left to its caller keeps column and values, key generations refused (keyGenerationsKept). |
| 2 | Holds | Every constraint over a column the migration fills is added after it: set-aside NOT NULL in structure.settle after every fill, carried NOT NULL after the backfill (backfill.ts notNulls), placeholder DROP DEFAULT after the reviewer's UPDATE, CHECKs/FKs NOT VALID in structure.constraints after structure.backfill and validated in Validate/revalidate, keys over converted columns re-added in structure.constraints, other keys built concurrently and attached in Publish; SET CONSTRAINTS ALL IMMEDIATE (checkedAtOnce) before the first data step; namedOrder defects on a wait across slots. |
| 3 | Holds | Kept objects are compared by definition, not text alone: tables field by field (fieldChange, retyped through domains and rosters), keys/CHECKs/FKs by redefinedConstraint over keyOrCheckDefinition, functions by header and source digest (sameRecord), stored tables by meaning (viewDropsOf), law columns by record with SET EXPRESSION where only the generation moved. The destructive recreates are of derived objects only (stored tables refilled in structure.stored, heads and founding tables refilled, rule log tables, sessions on a DDL change). Partial generations occur only on law columns, which sameRecord compares. |
| 4 | Holds | takenByReplacement records every object built over a converted/redefined/revalued/re-expressed column and dropReplaced drops it in structure.drop; its target object's arrival is `replaced`, so its visit creates it again (ownConstraint, foreignKey, index, lawColumn); views above a rewritten table are dropped top-down and recreated WITH NO DATA then filled; role worlds dropped in structure.drop are recreated in structure.worlds with regrantWorld, or in publish.worlds, and grants() regrants every reset object; foreign keys over a swapped/replaced key are unbound and rebound (unbind, rebind). |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---|---|---|---|---|
| own-1 | A stored generated field made caller-written is dropped and re-added at the reviewer's placeholder instead of keeping its values | PROVED | other | packages/engine/src/deploy/diff/diff.ts :: fieldChange / Differ.rewriteField / Differ.addedField; fieldChange returns `rewritten` when a field's generation appears or disappears ((before===undefined)!==(after===undefined)); keptTablesOf gives it fate `redefined`, planKept puts it in drops.first (structure.drop), and rewriteField re-adds it by addedField, which for a non-generated column is addCo... | Record |

### own-1: A stored generated field made caller-written is dropped and re-added at the reviewer's placeholder instead of keeping its values

- **Severity:** other
- **Location:** packages/engine/src/deploy/diff/diff.ts :: fieldChange / Differ.rewriteField / Differ.addedField
- **Evidence and trigger:** fieldChange returns `rewritten` when a field's generation appears or disappears ((before===undefined)!==(after===undefined)); keptTablesOf gives it fate `redefined`, planKept puts it in drops.first (structure.drop), and rewriteField re-adds it by addedField, which for a non-generated column is addColumnPlaceholder. So a field that was `generated(...)` and is now written by its caller loses every stored value in structure.drop, before the reviewer's UPDATE could read the old column, and the reviewer must recompute them from the generation's inputs. ALTER COLUMN ... DROP EXPRESSION keeps them in place. The parallel case of a drawn/accumulated field left to its caller keeps column and values (diff.ts redrawn doc: 'keeps its column and its values, which are lawful, as the caller's data'). Not silent: the placeholder blocks check/migrate until the reviewer writes a value, and the inputs still stand (declared drops run in publish.removed), so no value is unrecoverable.
- **Proposed fix:** Split FieldChange `rewritten` so generated->caller is its own change, `released`, drafted as ALTER COLUMN DROP EXPRESSION in the table's one Structure alteration (column, values and everything built over it kept); only caller->generated and retyped generations stay drop+add.
- **Files:** packages/engine/src/deploy/diff/diff.ts, packages/engine/src/sql/ast.ts
- **Witness sketch:** Draft a relation with f = generated(...) then f a caller field: assert no DROP COLUMN f and no placeholder for f (red at main: DROP COLUMN in structure.drop, ADD COLUMN at the placeholder).

## Notes

Also read: grants() column-grant handling (a role holds one entry per relation, so a table-level and a column-level grant of one privilege never coexist and the table REVOKE never strips a kept column grant); a declared function recreated for a new signature is without EXECUTE from Setup to Publish (resetObjects), a one-time window, not a finding.
