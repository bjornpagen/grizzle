# Verdicts: mig-declared
Status: exhausted (Neon v2 exhausted on thinking, no answer; v3 not run) | Cost: $0.00

Neon answers used: none. Every question answered by the verifier against origin/main fb02f4a4.

## Questions

| Q | Answer | Mechanism / finding |
|---|---|---|
| 1 | Breaks | own-1 (data): a relation whose level changes (with or without --rename) is drafted as DROP TABLE + CREATE TABLE. Otherwise a declared rename is RENAME through an aside name (renamedSnapshot, relationAside, columnRenames), parts paired by definition and renamed (pairedParts), login renamed in place (loginRenamed). |
| 2 | Holds | A reviewer's data step stands at structure.immediate, after every drop and alteration and before fills, settle, backfill and constraints; renames and asides run first in setup.drop, so the previous state under the target's names stands before any step; a custom folder is applied between folders by the ledger. |
| 3 | Holds | An aside is a rename to a census-admitted temporary (aside.ts asideName, TemporaryCensus) in setup.drop, under a confirm marker, so the target's object of that name is created anew and the aside is dropped in publish.removed only after the target no longer needs it (dropOrder, reverse install order); a declared rename takes it from the aside name. |
| 4 | Holds | privileges.ts compares held privileges one (object, privilege, grantee) at a time (heldOf, cutGrants): revoke what only the previous states, grant what only the target states; objects dropped and recreated (resetObjects) are regranted whole, world objects recreated in Structure regranted at once (regrantWorld), column grants revoked by table REVOKE and regranted with any table-level grant the target keeps (columnRevoked). |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---|---|---|---|---|
| own-1 | A stored relation moved to another level of its schema is dropped with its rows and created empty, with no declared drop | PROVED | data | packages/engine/src/deploy/diff/declared.ts :: applyDeclarations (undeclared-drop check); packages/engine/src/deploy/diff/diff.ts :: Differ.keptTablesOf / constructor fates; applyDeclarations matches a previous relation to the target by heldAlike(after, targetName(name)) (name and kind only) and never compares its level, so no UndeclaredDrop fires; the diff keys kept tables by manifest ident `table:<schema>.<name>` (graph.ts qualifiedIdent), and every level is its own P... | Land |

### own-1: A stored relation moved to another level of its schema is dropped with its rows and created empty, with no declared drop

- **Severity:** data
- **Location:** packages/engine/src/deploy/diff/declared.ts :: applyDeclarations (undeclared-drop check); packages/engine/src/deploy/diff/diff.ts :: Differ.keptTablesOf / constructor fates
- **Evidence and trigger:** applyDeclarations matches a previous relation to the target by heldAlike(after, targetName(name)) (name and kind only) and never compares its level, so no UndeclaredDrop fires; the diff keys kept tables by manifest ident `table:<schema>.<name>` (graph.ts qualifiedIdent), and every level is its own PostgreSQL schema (docs/schema.md Levels), so the previous table's fate is `removed` (dropped in publish.removed) and the target's is new (CREATE TABLE). A --rename across levels meets the same end: renamedSnapshot renames within the old schema (secondAsides `name: from` in first.name.schema). Probe at fb02f4a4 (mig-declared/own-1.level-move.probe.ts: draftMigration of v1 schema(Movers,[A]) + schema.extend([root],Movers_1,[B]) then v2 schema(Movers,[A,B]) + schema.extend([root],Movers_1,[]), no declarations): no refusal; 01-structure.sql `CREATE TABLE "movers"."b" (...)`, 03-publish.sql `DROP TRIGGER ... ON "movers_1"."b"`, `DROP TABLE "movers_1"."b"`. Every stored row of B is lost with no --drop and no data-loss marker.
- **Proposed fix:** Representation-first: a relation's level schema is part of its record, and applyDeclarations carries a level move like a rename, an `ALTER TABLE|DOMAIN ... SET SCHEMA` in setup.drop (the previous snapshot restated at the target level, its renamed parts with it), so the diff sees one kept table; a move it cannot carry is refused as UndeclaredDrop/Misdeclared, never drafted as drop+create. Deletes the silent removal path for a relation the target still holds.
- **Files:** packages/engine/src/deploy/diff/declared.ts, packages/engine/src/deploy/diff/diff.ts, packages/engine/src/deploy/diff/aside.ts, packages/engine/src/deploy/snapshot/build.ts
- **Witness sketch:** test/unit/deploy renames box (or a new property): a relation held by both versions at two different levels, no declarations; assert the draft holds no DROP TABLE of its previous table and no CREATE TABLE of it (red at main: DROP TABLE "movers_1"."b" + CREATE TABLE "movers"."b").
