# ALERT mig-roles-ddl#own-1 [security]

**Title:** A role that deletes from a place's relation through a filtered query entry holds table-wide SELECT and DELETE on the place's head table, with no row security: it reads every group's head and deletes the head of any group, its filter's or not, so a later lawful insert into that group is answered `unchanged` (lost) or refused.

**Location:** packages/engine/src/physical/ddl/roles.ts :: addWorlds `held` (released heads) and addRole `privileges.push(grant(["SELECT","DELETE"], ... released ...))`; packages/engine/src/physical/ddl/roles.ts :: releasedHeads; physical/ddl/stamps.ts header ("lets it do no more than its DELETE on the relation does" is false).

**Trigger:** schema Claim(step int4, attempt place, kind int4) key (step, attempt), unit Steps{step}, mutable(Claim); role clerk writes `Ones = Claim where kind = 1` by "write" (a constant filter, no claim); role filer inserts Claim whole. filer inserts {step 2, kind 2} (attempt 0 stamped). As clerk (SET ROLE, any session of the login): `SELECT * FROM <schema>.__head_claim_attempt_*` returns every group's head (step 2, a row clerk's policy hides under any claims) and `DELETE FROM <head>` deletes it. filer's next lawful insert {step 2, kind 2} is answered `{"_tag":"unchanged"}` and stores nothing (rows stay [[2,0,2]]): the head restamps 0 and the new fact reads as the stored one. With another kind it is refused at the key.

**Evidence (probe run, fb02f4a4):** clerk's grants per information_schema.role_table_grants: head table DELETE + SELECT (table-level), claim DELETE; head relrowsecurity=false; as clerk seen=[[2,0,"1152"]] deleted=[[2,0,"1152"]]; second insert `unchanged`, rows=[[2,0n,2]].

**Witness sketch:** the probe in own-1.probe/ (ncut-head.fixtures.ts, ncut-head.test.ts): red at main where it asserts the filer's second insert is accepted with attempt 1, or that clerk holds no privilege on the head table.

**Fix (sketch):** no role holds any privilege on a head table; the place release is a SECURITY DEFINER function of the head (beside the stamp function) that deletes the head of a group only where the relation holds no row of it, called by the delete's statement over its removed groups; delete `released`/`releasedHeads` and the head grants.
