# Candidate design: one generative suite for a consumer's lived schema evolution

## Goal

Cover, by search against oracles, what a consumer lives through: a populated installation evolved over many
successive `grizzle generate` + `grizzle migrate` runs, with adds, drops, renames, retypes, key changes, laws (rules,
containments, families) added and removed, levels, roles and logins changing, data steps, refused edits, partial and
caller-interrupted migrations, drift planted by hand, and served writers running while a migration applies.

## Existing building blocks (test support)

- A commands framework (`@bjornpagen/testing/commands`): a pure Machine<Model, Params, Refusal> whose each command
  returns `accepted(next)` or `refused(reason)`, a Real per command run against the system, programs drawn and shrunk
  step by step, features noted per step.
- `histories` (a commands program, 1–5 steps): rename-only identity model (relations, fields, a closed roster's
  handles, a context, roles, logins); facts loaded once before step 1; after each step: catalog equals a fresh install
  of the version, OIDs of logins kept, rows equal the carry model's loaded into a fresh install.
- `paths` (explore, A→B→C): a successor generator over random oracle schemas (field add/remove/retype, primary and
  candidate key change, mutable on/off, containment add/remove, relation add/remove, roster handle add, closed payload
  replaced, roster added, relation re-declared), drafted with declared renames/drops, reviewed with typed placeholder
  values from the carry model, applied by the real runner; checks catalog = fresh install, rows = carry model, and
  A→C directly equals A→B→C.
- `ledger` (commands, fixed three folders): apply as of folder k, gaps, unreviewed folders, failing statements before /
  inside / after a no-transaction file, edited applied files, busy lock, wrong identity; the ledger read back strictly.
- `cutover` (commands): re-keys uuid→compound key with references re-pointed, ordered→counted family, family dropped,
  generated columns, data-step-filled caller fields; facts written through the served login before each version.
- A host reference interpreter of reviewed migration SQL over a model catalog (`test/support/migrate/interpret.ts`).
- Concurrency: the interleave primitive (every order under sleep sets, PCT, drawn), and a lock-wait barrier that
  observes pg_locks.

## Candidate structure

1. **One walk.** A single commands program `evolution` whose model is the consumer's world:
   - `schema`: the declared version as a sketch (relations, fields with domains, primary/candidate keys, containments,
     families, rules over queries, closed rosters with codes, mutability, levels, roles with entries, logins with roles);
   - `identity`: for every declared object its origin (which installed object it continues), so renames chain;
   - `rows`: the facts the installation holds, per relation, as the carry model transforms them;
   - `ledger`: the folders committed, the folders recorded applied, and a partial folder with its recorded files;
   - `drift`: hand changes planted and not yet repaired;
   - `served`: the logins' served files of the installed snapshot (what an app has deployed).
2. **Commands**, each lawful or deliberately unlawful, the model predicting accepted or refused-with-reason:
   - schema edits (the union of paths' successor edits and histories' identity edits, plus rules and families added /
     removed, levels added, roles/logins changed), drafted with the declarations the identity map implies;
     unlawful arms: an undeclared drop, a rename into a taken name, an unrepresentable key, an out-of-order ordered
     roster, a login/role exchange, a removed handle still held by rows;
   - `write`: facts written through a served login of the installed snapshot (lawful and law-breaking writes);
   - `customStep`: a `generate --custom` folder with a data step the model can express (insert, update a mutable row,
     re-insert a closed row), lawful or breaking a law (refused at its file, the folder partial);
   - `failAt`: apply pending folders with a statement failing at a drawn file (a data step raising), then `resume`;
   - `cancel`: a caller-requested interruption of migrate at a drawn file boundary (exit 130), then `resume`;
   - `remigrate`: migrate with nothing pending;
   - `plant`: a hand change to the catalog (grant, column default, trigger disabled, function source), then `drift`
     must refuse naming it, then `repair` reverts it;
   - `race`: served writers issued while a migration applies, scheduled by the interleave primitive at lock waits.
3. **Oracles after every accepted command** (one narrow assertion each):
   - O1 catalog: the migrated installation's catalog image equals a fresh install of the model's version;
   - O2 rows: the stored rows equal the model's rows loaded into that fresh install, read back by PostgreSQL;
   - O3 laws: every law of the version holds over the stored rows (each rule's violation query is empty);
   - O4 drift: the drift check reads zero (none planted), or names exactly the planted changes;
   - O5 idempotence: `remigrate` applies nothing, records nothing, and keeps every OID;
   - O6 atomicity: a refused file leaves the catalog and rows exactly as after the last recorded file;
   - O7 resume: an interrupted-then-resumed apply ends in the state an uninterrupted apply reaches;
   - O8 identity: a renamed relation, column or login keeps its OID / attnum / role OID; nothing declared renamed is
     dropped and re-added;
   - O9 refusal: a refused draft writes nothing and its error names the object and the fix;
   - O10 concurrency: every served call during a migration either commits wholly before it, or fails `stale`
     (Migrating) without effect; after it, a Db at the old snapshot fails `stale` (Migrated); no committed state breaks
     a law.
4. **Distribution.** Walks of 3–12 commands; a swarm over command kinds per walk; steering aimed at every command
   kind and at pairs (an edit over a relation holding rows, an edit right after a resume, a rename after a retype of
   the same field); small rows (0–4 per relation).
5. **Refactor.** The existing generative suites become this walk's arms; a suite whose claims and kills the walk
   reproduces is deleted; its kept cases are replayed as the walk's kept cases where they translate, else the suite
   stays as a narrow property.

## Open questions this design leaves

- Whether one walk or a few walks (schema-shape walk vs. operations walk) gives better shrinking and coverage per CPU.
- How the model predicts row transformation for retypes and key changes without re-implementing the drafter.
- How to keep each step's cost (a compile, a draft, a fresh install for O1/O2) within budget over 12 steps.
- How to schedule served writers against the migration deterministically, given each migration file is one
  transaction taking the ledger's exclusive lock.
