# Verdicts: w-frontend-1

Status: exhausted (Neon v2 ran out on thinking, no answer; no v3) | Cost: $0.00

Reviewed by NCUT-b05 against N-CUTOVER fb02f4a4.

## Questions

| Q | Answer | Mechanism / finding |
|---|---|---|
| 1 | Holds | One operation's sources on one relation become one action over a Union read as a set (compile.ts draftsByStratum/actionsOf, insert/input.ts factSet); headings differ only by instants a put/delete must state (check/member.ts checkMemberHeading, instants.ts stampsOf); slots are named by stratum, op and relation (writeSlotId), so no member is dropped or doubled. |
| 2 | Holds | Refusals in this part are documented UnsupportedOperation rules (sequence member, tree put, put-only entry delete, family member by query); none found refusing a write the model admits. own-1 is the opposite: an admission gap. |
| 3 | Holds | Same-op sources are one statement whose same-key check refuses two facts at one key; different ops are ordered removals-before-additions per relation (schedule.ts followsOnRelation), so an insert after a put meets it as a repeat or a conflict, never an override. |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---|---|---|---|---|
| own-1 | An insert appending to two families with immutable owners is checked against the first family only | PROVED | other | `packages/engine/src/write/frontend/compile.ts :: compile (strataMembers, `fixed` / appendsToStored)` | Record |

### own-1: An insert appending to two families with immutable owners is checked against the first family only

Location: `packages/engine/src/write/frontend/compile.ts :: compile (strataMembers, `fixed` / appendsToStored)`

Evidence: `fixed = memberFamilies(...).find(f => !isTreeOf && !owner.mutable)` takes the first immutable-owner family; appendsToStored tests only fixed.owner. A member of two counted families whose immutable owners are A (inserted in the stratum) and B (stored) compiles, while the same insert with B alone is refused at compile. nestedFixed (two lines below) filters every family correctly. The runtime still refuses the append (write/family/additions.ts joinedArms in-statement where the group holds stored members; the member's deferred foreign key to B's count at COMMIT otherwise), so no row is stored wrongly: the refusal only moves from compile time to run time, with a different cause.

Fix: Read every immutable-owner family of the member (filter, as nestedFixed does) and refuse where any owner is not inserted in the stratum; one check over a list replaces the first-only `find`, and the delete branch reads the same list.

Files: packages/engine/src/write/frontend/compile.ts

Witness: Unit compile of a schema where M is a counted member of A.k and B.k, both immutable; a stratum inserting A and M (appending to stored B): expected UnsupportedOperation (fixedSentence), at main it compiles.
