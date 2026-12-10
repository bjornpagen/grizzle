# Verdicts: w-frontend-2

Status: exhausted (Neon v2 ran out on thinking, no answer; no v3) | Cost: $0.00

Reviewed by NCUT-b05 against N-CUTOVER fb02f4a4.

## Questions

| Q | Answer | Mechanism / finding |
|---|---|---|
| 1 | Holds | stratumEdits keeps the first edit slot per op (`slice(0, 1)`), safe because one relation group pushes at most one insert/put/delete edit per stratum; family work (familyWorkOf) derives removals/additions per member relation from those edits and nested layouts, each member once (stampedTogether partitions). |
| 2 | Holds | The refusals here (family members in more than one stratum, a refill outside the first stratum, deltas of family-written relations, a stratum whose keys order a cycle) are documented UnsupportedOperation/UnorderableStratum rules. Known open refusal SWARM-QUERIED-REFILL (docs/open-work.md) is the refill slice's, not re-reported. |
| 3 | Holds | foldedIn folds a put's payload into the one additions statement that recounts its owner only where that put is the owner's only action and no other family statement writes it; overlap of two writers at one owner row is excluded by `familyWritten` and the one-recounter test. Known sibling FOLDED-PUT-OWNER-COPY (docs/open-work.md, additions.ts ownerFallback) cited, not re-reported. |

## Findings

None proved. Neon gave no answers to verify.
