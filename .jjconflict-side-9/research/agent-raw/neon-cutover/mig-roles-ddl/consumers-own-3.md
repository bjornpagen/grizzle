# own-3 in consumers: NONE

No consumer installation has the shape (a role holding UPDATE on a member table under row security with no policy of its own there). Decided from the installed SQL each consumer's generate drafts, by `own-3.scan/scan.py` (per 05-publish.sql: tables with ENABLE ROW LEVEL SECURITY, the roles each CREATE POLICY names, every GRANT carrying UPDATE whole or by column; flags an RLS table with an UPDATE grantee lacking a policy).

The test is exact for own-3: copyGrants prints `GRANT UPDATE ("copy", ...) ON TABLE member` (column form, as `GRANT SELECT ("person") ON TABLE "auth"."person"` shows the printer's column shape) to a role not already holding it; a role holding whole UPDATE on the member holds it from its own entry and so is a writer with a policy (addRowSecurity). Across every file below there are zero column UPDATE grants, and no row-secured table has any UPDATE grantee at all: every row-secured table in metis is written by INSERT only.

| Consumer / config | File | RLS tables | Column UPDATE grants | UPDATE on an RLS table |
|---|---|---|---|---|
| metis database (newest drafted, PIN5 repin 2026-12-10) | ~/.cache/metis/PIN5-1210-ws/packages/database/migrations/qti/19700101000000_init/05-publish.sql | access.principal, assignment.invalidation_reason, assignment.reinstatement_reason, auth.person, auth.person_accommodations | 0 | none (policies: ops__operator, ops__loader, auth__identity) |
| metis database (committed main) | ~/Documents/metis/packages/database/migrations/qti/19700101000000_init/05-publish.sql (+ 19700101000001, 19700101000002) | 6 (reasons, api_key*, person) | 0 | none (only INSERT grants) |
| metis integration suite | ~/.cache/metis/REPIN-1208-ws/packages/database/integration/suite/migrations/qti/19700101000000_init/05-publish.sql | same 6 | 0 | none |
| metis published | ~/Documents/metis/packages/database/published/migrations/published/19700101000000_init/05-publish.sql | 0 | 0 | n/a |
| metis key-entry grader | ~/.cache/metis/PIN5-1210-ws/packages/key-entry/grader/migrations/qti/19700101000000_init/05-publish.sql | 0 | 0 | n/a |
| qti-pie pantry (REPIN-5, 2026-12-10) | ~/.cache/qti-pie/REPIN-5/packages/pantry/migrations/qti/19700101000000_init/05-publish.sql | 0 | 0 | n/a |
| qti-pie checks (REPIN-5) | ~/.cache/qti-pie/REPIN-5/packages/checks/migrations/checks/19700101000000_init/05-publish.sql | 0 | 0 | n/a |
| den slice (vendored in metis PIN5) | ~/.cache/metis/PIN5-1210-ws/vendor/den/packages/den/integration/slice/migrations/slice/19700101000000_init/05-publish.sql | 0 | 0 | n/a |

qti-pie source also declares no claims contexts (no `context.claims`, no non-empty `contexts:` in packages/), so no filtered entry and no row security can arise there; its only grizzle configs are packages/pantry and packages/checks (the Timeback integration and ledger live in pantry's schema).

Disposition: own-3 is a latent engine defect (Land on its own merits, as verdicts.md says), but no consumer installation reaches it today; nothing blocks the cutover on it.
