# Verdicts: mig-snapshot-build
Status: exhausted (Neon v2 exhausted on thinking, no answer; v3 not run) | Cost: $0.00

Neon answers used: none. Every question answered by the verifier against origin/main fb02f4a4.

## Questions

| Q | Answer | Mechanism / finding |
|---|---|---|
| 1 | Holds | theoryOf records every stored relation (ident, level, mutability, fields with typeDigest and writing digest, primary key, attnums), rosters with codes, stored derived relations with meaning, every law with its kind and check digest; the manifest records every installed object's DDL (recordedManifest), constraintToLaw, logins and grants. A relation's level is recorded, though the draft does not use it (see mig-declared#own-1). |
| 2 | Holds | Content is canonical: records sorted by key (byKey, sortedRecord), digests over canonical encodings with source locations omitted (withoutSourceLocs, withoutRosters), fingerprint over the whole canonical value; attnums and codes are the only history, deterministic from the previous snapshot and the plan. |
| 3 | Holds | Column facts are the manifest's own CREATE TABLE/ADD COLUMN statements the installation runs (recordedDdl of the installed objects), so types, collations and order are what the DDL creates; kept stored tables are recorded as installed (withInstalledViews); attnums count each ADD COLUMN the plan drafts, a set-aside column's included (addedColumns, keyed by bare table name, which is unique across levels). |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---|---|---|---|---|
| - | none | - | - | - | - |
