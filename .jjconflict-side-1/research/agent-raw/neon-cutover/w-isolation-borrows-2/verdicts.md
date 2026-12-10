# Verdicts: w-isolation-borrows-2

Status: exhausted (Neon v2 cut off on thinking, no answer; no v3) | Neon answers used: none | Cost: $0.00

## Questions

| Q | Answer | Mechanism or finding |
|---|---|---|
| 1 | Holds | As borrows-1 Q1; lockOrder refuses a kind borrowed both in flight and at the judge (self-edge), and installationOrder ranks every kind once. |
| 2 | Holds | seals.ts: `unwritten` needs no role write (migrations hold the ledger's ACCESS EXCLUSIVE); `point`/`counted` need an insert-only relation and a group of one call value at a whole declared key / counted family group; `arbitrated` needs an earlier certain proposal of that key; `contained` needs no earlier write of the carrying read's relation and no arbitration; an arbitration of a relation a role updates or deletes outside every unit is unsealed. |
| 3 | Holds | No refusal of a conflict-free write found; sealed sweeps are refused only where a founding member reads a relation the sweep's member writes (sweepFaults). |

## Findings

None: no Neon hypothesis to verify, and no defect found reviewing the whole file against the questions.
