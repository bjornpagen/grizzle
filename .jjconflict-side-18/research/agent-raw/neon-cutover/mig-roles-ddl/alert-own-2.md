# ALERT mig-roles-ddl#own-2 [data]

**Title:** A role holding INSERT on a relation with a place (or a clock) through a filtered query entry holds EXECUTE on the head's SECURITY DEFINER stamp function, which stamps any key it is given: the role advances the head of a group outside its filter, and the next lawful insert there stores a place past a gap, breaking the place's gapless-from-0 invariant (no law states it, so nothing refuses it).

**Location:** packages/engine/src/physical/ddl/roles.ts :: addWorlds `held` (`called`: every stamp function of a relation the role may INSERT into) and addRole's `grant(["EXECUTE"], ... held ...)`; packages/engine/src/physical/ddl/stamps.ts (the stamp function takes arbitrary `__children_*` arrays, no membership check).

**Trigger:** the own-1 schema (Claim(step, attempt place, kind) key (step, attempt), unit Steps, mutable; clerk writes `Claim where kind = 1` by "write"; filer inserts Claim whole). filer inserts {step 2, kind 2} (attempt 0). As clerk: `SELECT * FROM <schema>.__stamp_claim_attempt_*(ARRAY[2])` returns [2, 1] and commits. filer's next insert {step 2, kind 2} is accepted and stores attempt 2: rows [[2,0,2],[2,2,2]], no attempt 1.

**Evidence (probe run, fb02f4a4):** routines granted to clerk: __stamp_claim_attempt_7j375vhqhm; stamped=[[2,1,"1238"]]; second insert accepted; rows=[[2,0n,2],[2,2n,2]].

**Witness sketch:** own-2.probe/ (ncut-head.fixtures.ts, ncut-head.test.ts): red at main where it asserts every group's places are 0..n-1 after the filer's inserts (or that clerk cannot stamp group 2).

**Fix (sketch):** the stamp function is no role's to call with keys of its choosing: either hold the stamp's keys to the caller's membership inside the function (the entry's filter over the group, as the policy states it), or, by construction, stamp inside the INSERT's own statement through a trigger/definer the row's policy has already admitted, granting EXECUTE to no role.
