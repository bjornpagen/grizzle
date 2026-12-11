# Verdicts: mig-snapshot-read
Status: exhausted (Neon v2 exhausted on thinking, no answer; v3 not run) | Cost: $0.00

Neon answers used: none. Every question answered by the verifier against origin/main fb02f4a4.

## Questions

| Q | Answer | Mechanism / finding |
|---|---|---|
| 1 | Holds | openSnapshot decodes snapshot.json and manifest.json through the format codec (decodeFormattedJson, decodeFormat), refuses another format except through a declared crossing (crossSnapshot), and checks manifest.json's seal over both files (snapshotSeal) before joining them; roster codes come from snapshot.json by name (installedOf, defined). |
| 2 | Holds | A rule is skipped in Validate only where the previous snapshot recorded it as a trigger with the same check digest and no column it reads is rewritten (heldBefore), or a native containment now judged by the rule; Structure rechecks every rule meeting a column grizzle's steps write and runs the reviewer recheck where a reviewer's statement stands; migration-discharged laws are checked when their digest changes; domains revalidated in publish.validate after drops. |
| 3 | Holds | Checks are skipped only where they provably find no row: every row starting at a table this migration creates that no data step writes (ruleChecks `created`), or a law held on every row before (heldBefore); the violation query reads exactly the law's Forbid DAG, pruned per law (readsOf). |
| 4 | Holds | Each violation step raises under its own law identity (Action violation, law), the query being that law's own DAG; it runs in the migration's transaction as the installing role, so no served role reads it. |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---|---|---|---|---|
| - | none | - | - | - | - |
