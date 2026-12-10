# Verdicts: mig-backfill
Status: exhausted (Neon v2 exhausted on thinking, no answer; v3 not run) | Cost: $0.00

Neon answers used: none. Every question answered by the verifier against origin/main fb02f4a4.

## Questions

| Q | Answer | Mechanism / finding |
|---|---|---|
| 1 | Holds | Members, counts, folds and predecessor copies are drawn by the write path's own scan (write/family/scan.ts scanOf, ir/fill.ts layouts) over stored rows from slot 0, every group whole; places by row_number in their `by` order; carried columns from the previous containment's row. A new index is drawn in member-key order since the caller's insertion order is not recoverable (documented, by design); a kept index keeps the caller's order. |
| 2 | Holds | Each table is written by one UPDATE joined at ctid to its staged rows (passes, staged), every derivation a set joined once by LEFT JOIN at ctid; keyChecks refuse stored rows repeating a key a family relies on whose law no constraint held before; a key whose law the previous snapshot records and whose constraint a conversion took is re-added and validated in structure.constraints inside the same transaction (ownConstraint, converted), so a repeat aborts Structure before commit; rows no derivation meets keep or take the placeholder (Presented before). |
| 3 | Holds | ordered places every derivation after those drawing what it reads (cycles refused); a table's UPDATE reads a column of an earlier UPDATE as stored and recomputes a later table's in its own WITH (presentedTo); structure.backfill follows every fill and settle and precedes structure.constraints; kept CHECKs/keys over revalued columns are taken unless their final state holds them (revaluationTakes). |
| 4 | Holds | No per-row probe: sorts, windows and hash/merge joins of whole sets, one UPDATE per table, only changed rows written (record_image_ne); only tree/predecessor chains recurse, one round per slot or level (documented). Locks are the Structure transaction's ACCESS EXCLUSIVE already held by its alterations. |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---|---|---|---|---|
| - | none | - | - | - | - |
