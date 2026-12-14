# Verdicts: w-family-removals
Status: exhausted (Neon v2 cut off on length, no answer; no v3) | Cost: $0.00 | Neon answers used: none

Subject: packages/engine/src/write/family/removals.ts at fb02f4a4 (callers read: write/program/compile.ts, write/family/additions.ts appendedOf, written.ts drawnScan/seedOf, keyset.ts storedAtKeys/keysetOf/mergedSources). One check run (probe property in workspace NCUT-b07, test/pg/write/ncut-probe, stock PG 19.0).

## Questions

| Q | Answer | Mechanism / finding |
|---|--------|---------------------|
| 1. Gap, duplicate position or stale count after removals? | Breaks (own-1, via the wrong row removed); the renumbering itself Holds | redraw: kept = stored count − count(removed) per group (GROUP BY over `touched`, removed rows distinct by keysetOf's DISTINCT/UNION); counted: movers (kept members at slot ≥ kept, ranked by slot desc) pair 1:1 by rank with freed slots (removed slots < kept, ranked asc), equal in number since both are \|removed below kept\|; in-place arm is slots [first, kept); ordered: kept members from `first` renumbered first+row_number−1. Recount here (recountLasts: scan at kept−1, else stored at kept−1 below `first`, else start at kept 0) or deferred to additions, which append at max(index)+1 and recount from the scan (additions.ts header, appendedOf). Deferral sets (deferringFacts) match the additions' appended sources. |
| 2. Wrong member or another owner's member removed? | Breaks (own-1) | A member delete removes the stored row at the fact's key whatever its other fields (readEdit `shapedArm` → storedAtKeys, key only), where a delete is exact fact identity. Owner isolation Holds: notRemoved/memberInGroup bind every group field and the primary key; movers/freed ranks partitioned by group (rowNumber(mGroup), sameGroupExprs). |
| 3. Removal + addition in one write: order or copies wrong? | Holds | Removals run first and leave each group dense; the stratum's appends/owner puts mark the group not recounted here (deferral overlay) and the additions recount it after the put, appending at max(index)+1; a re-placed row's copies are refilled by the additions' riders. Put+delete of one member key checked: the put wins as docs state (probe `putAndDelete`: item (1,2,5), n 3). |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---------|---------|----------|------------------|-------------|
| own-1 | A family member's delete removes the stored row at its key even when the stored row is another fact | PROVED | data | readEdit `removing` key-only arm; probe: delete Item {1,2,note 9} over stored (1,2,0) → accepted, deleted 1, n 3→2; same stale fact on a plain relation → `unchanged` | Land |
| own-2 | Put and delete of one member key in one stratum: UPDATE of a row the same statement deletes is skipped, losing the put | DISPROVED | data | probe `putAndDelete`: accepted, item (1,2,5) stored, n 3, as docs/reads-and-writes.md "A row one stratum both adds and deletes stays" | Drop |
| own-3 | A put moving a member's counted group re-appends it at the end of its unchanged ordered group (reorders the sequence) | DISPROVED | data | Documented contract: docs/schema.md "A re-placed row is drawn whole" (deleted and inserted again); the reference models it (test/support/families/fill.ts:3076 "moves … to the end of … its group") | Drop |
| own-4 | (hint from w-family-rest) a mergedSources/UPDATE … FROM source of removals holds two rows for one stored row | DISPROVED | data | Removals' sources are one row per key: recount lasts one per group (groups CTE GROUP BY group, one owner key each), scans one per member key, the updated overlay a GROUP BY at the member key (`overlaid` HAVING base), written rows a GROUP BY at key (writtenOf); mergedSources GROUP BY key across sources by tag | Drop |

## own-1 (PROVED, data): a member delete is key-only, not exact fact identity

- **Evidence:** removals.ts `readEdit`: `removing = [shapedArm(w, relation, deletes), ...moved()]`; `shapedArm`'s `key` is the fact's primary key alone and `removedAt` reaches stored rows by `storedAtKeys` (keyset.ts), a key-only keyset join, so the stored row at the key is removed (deleted by `deleteOf`, counted out of `kept`, its slot freed and refilled). Contract: types/changeset/changeset.ts:136 ("a deletion is exact fact identity, so two facts at one key that differ elsewhere delete at most the one stored"), docs/reads-and-writes.md "A relation's rows are a set" ("a deletion names its row exactly"); write/delete/exact.ts implements exactly that for plain relations.
- **Trigger / check output:** schema Own(owner, n) counted over Item(owner, k, note) keyed (owner, k), mutable, unit Held(owner); seed (1,1,0),(1,2,0),(1,3,0); delete facts `{ Item: [{ owner: 1, k: 2, note: 9 }] }`:
  `PROBE memberStale outcome={"_tag":"accepted","counts":{"Item":{"added":0n,"deleted":1n,"put":0n},"Own":{…"put":1n}}} items=[(1,1,0),(1,3,0)] own=[{"owner":1,"n":2n}]`; the same stale fact over a plain relation: `outcome={"_tag":"unchanged"}`, row kept.
- **Impact:** a client deleting a member from a stale read (the member was put since) deletes the current row and renumbers its family: lost data, silently accepted.
- **Fix (hard cutover, representation-first):** a deletion's arm is one exact-fact arm, the stored row reached at the key AND equal to the fact at every heading field (factFieldEq), built by one function shared by write/delete/exact.ts and removals.ts readEdit; the key-only `shapedArm` over delete facts is deleted, so a key-only delete arm is no longer expressible. (A put's `moved` arm stays key-based: a put replaces at its key.)
- **Files:** packages/engine/src/write/family/removals.ts (readEdit), packages/engine/src/write/delete/exact.ts (shared arm), possibly packages/engine/src/write/family/keyset.ts.
- **Witness:** a pg property over the probe schema: seed three members note 0, delete one at its key with note 9; expect `unchanged`, three members, n 3. Red at main (output above). Kill: the exact arm's field equalities dropped.
