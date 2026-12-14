# Verdicts: mig-admission-roles

Status: exhausted (Neon v2 and v3 returned no answer; reviewed and verified by NCUT-b03 alone) | Neon answers used: none | Cost: $0.00

## Questions

| Q | Answer | Mechanism or finding |
|---|---|---|
| 1 | Breaks | own-1 (other): attributes (SUPERUSER, CREATEDB, CREATEROLE, BYPASSRLS, REPLICATION, LOGIN/INHERIT), memberships granting SET or ADMIN, members, policies and every object privilege on the judged schemas (has_*_privilege, inherited included) are refused; a membership WITH INHERIT TRUE, SET FALSE, no ADMIN beyond the manifest's is tolerated whatever it confers outside object privileges on the judged schemas. |
| 2 | Holds | rds_iam (INHERIT TRUE, SET FALSE) is tolerated; the migration identity's adoption is judged apart (adoptionHeld); createrole_self_grant's ADMIN on the creator is the identity's; settings read as PostgreSQL stores them (storedSettingValue). |
| 3 | Holds | every catalog read is printed pg_catalog-qualified (print.ts catalog items via inCatalog), roles are looked up by pg_roles.rolname equality and objects by catalog schema and name or regclass of a quoted qualified name; nothing resolves through a search_path another role sets. |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---|---|---|---|---|
| own-1 | Admission tolerates any extra membership WITH INHERIT TRUE, SET FALSE: a login or theory role inheriting a predefined role whose power is not an object privilege on the judged schemas (pg_execute_server_program, pg_read_server_files, pg_write_server_files, pg_signal_backend) or a role holding privileges outside the installation is admitted | PROVED | other | packages/grizzle/src/adapter/admission/roles.ts :: membershipDifferences (tolerated = !set && !admin); membershipDifferences tolerates every unexpected membership with set=false and admin=false; the privileges judged are only those on the judged schemas' objects, schemas the snapshot grants on, and the database's CONNECT/TEMPORARY (deploy/admission/roles.ts JudgedRole). has_*_privilege does not refle… | Record |

### own-1: Admission tolerates any extra membership WITH INHERIT TRUE, SET FALSE: a login or theory role inheriting a predefined role whose power is not an object privilege on the judged schemas (pg_execute_server_program, pg_read_server_files, pg_write_server_files, pg_signal_backend) or a role holding privileges outside the installation is admitted

- **Location:** packages/grizzle/src/adapter/admission/roles.ts :: membershipDifferences (tolerated = !set && !admin)
- **Severity:** other
- **Evidence and trigger:** membershipDifferences tolerates every unexpected membership with set=false and admin=false; the privileges judged are only those on the judged schemas' objects, schemas the snapshot grants on, and the database's CONNECT/TEMPORARY (deploy/admission/roles.ts JudgedRole). has_*_privilege does not reflect pg_execute_server_program's COPY PROGRAM or pg_signal_backend. Reachable only after an operator grants such a role by hand (grizzle never does), so it is a drift the check misses, not a path grizzle opens.
- **Proposed fix:** Tolerate by name, not by option: an unexpected membership is admitted only where it is a role the configuration declares outside the installation (rds_iam on a cluster that has it), every other refused; the option-based tolerance deleted.
- **Files:** packages/grizzle/src/adapter/admission/roles.ts, packages/engine/src/deploy/admission/roles.ts
- **Witness sketch:** Grant a theory role pg_signal_backend WITH INHERIT TRUE, SET FALSE on an installed test cluster; the drift check passes at main, should report an unexpected membership.
