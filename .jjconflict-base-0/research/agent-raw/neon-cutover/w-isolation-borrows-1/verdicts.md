# Verdicts: w-isolation-borrows-1

Status: exhausted (Neon v2 cut off on thinking, no answer; no v3) | Neon answers used: none | Cost: $0.00

## Questions

| Q | Answer | Mechanism or finding |
|---|---|---|
| 1 | Holds | Every write in a unit borrows it exclusively at its key; an outside insert is arbitrated by a whole declared key; an outside read is sealed (unwritten, arbiter, arbitrated, contained), an immutable fact the gate judges (every write joined with it, `unowned`, `early`), held by a group's lock, or a fault (`borrow`, `absence`, `direct`); a rule a trigger holds faults (`law`) unless every other occurrence some role can make true is unit-held, borrowed at the written row's key, implied by an FK into an insert-only key, an own row, or not exposed (lawFaults, witnessAt, exposed). |
| 2 | Holds | No refusal of a conflict-free write found in this half; over-locking is recorded as precision work, not refusals. |
| 3 | Holds | A bound key reads call values; a learned lookup is of a sealed row; a held lookup reads a row under a unit the call takes shared at the lookup's own key (heldWithin/siteUnder), and the guard re-reads it after every lock; a generated key recomputes the stored generation (requestedValue), which PostgreSQL holds immutable. |

## Findings

None: no Neon hypothesis to verify, and no defect found reviewing the whole file against the questions.
