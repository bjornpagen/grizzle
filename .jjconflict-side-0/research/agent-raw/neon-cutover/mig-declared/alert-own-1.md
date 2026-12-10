# ALERT mig-declared#own-1 [data]

**A stored relation moved to another level of its schema is dropped with its rows and created empty, undeclared.**

- Location: packages/engine/src/deploy/diff/declared.ts :: applyDeclarations (undeclared-drop check, `heldAlike(after, targetName(name))` compares the relation by name and kind only, never by its level/schema); packages/engine/src/deploy/diff/diff.ts :: Differ.keptTablesOf / constructor (kept tables keyed by manifest ident `table:<schema>.<name>`, so the previous table's fate is `removed`, dropped in publish.removed).
- Trigger: v1 `schema("Movers",[A])` + `schema.extend([root],"Movers_1",[B])`; v2 `schema("Movers",[A,B])` + `schema.extend([root],"Movers_1",[])` (B moved down a level, same name, no declaration). Also any `--rename` of a relation whose level changes (renamedSnapshot renames within the old schema).
- Evidence (probe at fb02f4a4, draftMigration on the two versions, no declarations; probe kept as mig-declared/own-1.level-move.probe.ts, run with node --experimental-strip-types from a grizzle tree root): no refusal; the draft is
  - 01-structure.sql: `CREATE TABLE "movers"."b" (...)`
  - 03-publish.sql: `DROP TRIGGER ... ON "movers_1"."b"`, `DROP TABLE "movers_1"."b"`
  with no `--drop` required and no data-loss marker: every row of B is lost on migrate.
- Witness sketch: test/unit/deploy (renames box): a relation present in both versions at different levels, no declarations; assert the draft holds no DROP TABLE of it (red at main: DROP TABLE "movers_1"."b").
- Fix (hard cutover): a relation's level is a fact of its record; applyDeclarations carries a level move as `ALTER TABLE/DOMAIN ... SET SCHEMA` beside the renames in setup.drop (the previous snapshot restated at the target level), or else refuses it as UndeclaredDrop; the diff then never sees a kept relation as removed+new.
