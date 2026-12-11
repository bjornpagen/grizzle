# Verdicts: w-program

Status: exhausted (Neon v2 ran out on thinking, no answer; no v3) | Cost: $0.00

Reviewed by NCUT-b05 against N-CUTOVER fb02f4a4.

## Questions

| Q | Answer | Mechanism / finding |
|---|---|---|
| 1 | Holds | The single-statement variant is chosen only where every action has one write step and the relations are distinct (plan.ts realizationOf), and a family statement before any action forces sequential; insert-only admission (insertOnly) refuses an UPDATE/DELETE outside the role's grants, ON CONFLICT ON CONSTRAINT being DO NOTHING by type (sql/ast.ts OnConflict). Read at the level of these choices, not every builder line. |
| 2 | Holds | No refusal found beyond grants the database would also refuse (42501); own findings w-frontend-rest#own-1 and w-schedule#own-1 are refusals that surface during program compile but live in those slices. |
| 3 | Holds | Staged slots keep every reader's heading (slotReaders defects on a mismatch) and renumber placeholders (renumberedForm); served.ts projects the statements and settings it was given. No loss or reorder found. |

## Findings

None proved. Neon gave no answers to verify.
