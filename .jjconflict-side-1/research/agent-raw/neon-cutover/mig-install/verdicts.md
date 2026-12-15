# Verdicts: mig-install

Status: exhausted (Neon v2 and v3 returned no answer; reviewed and verified by NCUT-b03 alone) | Neon answers used: none | Cost: $0.00

## Questions

| Q | Answer | Mechanism or finding |
|---|---|---|
| 1 | Breaks | mig-roles-ddl#own-2 (the stamp function, SECURITY DEFINER, stamps any key a caller passes). Every other definer is pinned to search_path pg_catalog, pg_temp (declared functions pg_catalog, their level, pg_temp) with pg_temp last and TEMPORARY revoked from PUBLIC; key/unique probes answer one bit about a hidden key, which docs/access.md 'What a role can learn' states; the filter function evaluates the role's own membership. |
| 2 | Holds | tables, views, functions and schemas are owned by the migration identity; declared functions by the function owner, NOLOGIN, granted only to the migration identity (functions.ts addOwner); theory roles are granted to their login alone; no login holds a role that owns anything. |
| 3 | Holds | not refuted in this pass: column types come from the same descriptors the runtime binds (ir/physical.ts fieldColumnType, baseTypeRef) and the grants law (sql/grants.ts) plus the generated-statement tests cover the written columns; no mismatch found. |
| 4 | Holds | startup.ts holds role/owner settings only (no objects); head tables are filled from stored rows where a migration adds them (stamps.ts headFill); migration bankruptcy (settled 2026-11-26) leaves no cross-format installation to meet. |

## Findings

None: every question holds (above).
