# ALERT w-family-removals#own-1 [data]

**Title:** A family member's delete removes the stored row at the fact's key even where the stored row is a different fact (delete is not exact fact identity for family members).

**Location:** packages/engine/src/write/family/removals.ts :: readEdit (`removing`, `shapedArm(w, relation, deletes)` -> `removedAt` -> keyset.ts `storedAtKeys`, key-only).

**Trigger:** schema Own(owner) counted family of Item(owner, k, note) keyed (owner, k), both mutable, unit Held(owner). Seed Item (1,1,0),(1,2,0),(1,3,0). Call `ChangeSet.empty(S).delete(Item, [])` with facts `{ delete: { Item: [{ owner: 1, k: 2, note: 9 }] } }` (a fact no stored row holds).

**Evidence (run at fb02f4a4, probe test in workspace NCUT-b07, test/pg/write/ncut-probe):**
- member: outcome accepted, Item deleted 1, Own put 1; Item left [(1,1,0),(1,3,0)], Own n 2. The stored row (1,2,0) is gone.
- plain relation Plain(owner, note) keyed (owner), same stale fact `{owner:1, note:9}` over stored (1,0): outcome `unchanged`, row kept (write/delete/exact.ts: exact fact identity).
Documented contract: types/changeset/changeset.ts:136 "a deletion is exact fact identity, so two facts at one key that differ elsewhere delete at most the one stored"; docs/reads-and-writes.md "A relation's rows are a set": "a deletion names its row exactly".

**Impact:** a client deleting a member from a stale read (the row was put since) deletes the current row, a lost write, and renumbers/recounts the family around it.

**Witness sketch:** the probe above as a kept case: seed three members with note 0, delete one member at its key with note 9; expect `unchanged` and three members, n 3. Red at main.

**Fix (hard cutover):** the removed arm of a member's deletes reaches the stored row by fact identity, not by key: the delete slot's every heading field compared with the stored row (factFieldEq, as exact.ts's DELETE ... WHERE (r.cols) = (q.cols)), one exact-fact arm shared by write/delete/exact.ts and removals.ts readEdit, so no key-only delete arm remains to express.
