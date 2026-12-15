# ALERT mig-apply#own-1 [data]

**Title:** A rerun after a stop inside a no-transaction file runs the person-written statements that already committed a second time.

**Where:** packages/engine/src/deploy/ledger/decide.ts :: resumed (the `partial.meta === folder.metaDigest` branch), and packages/grizzle/src/adapter/migrate/apply.ts :: runApart.

**Trigger:** A file headed `-- grizzle: no-transaction` that holds statements a person wrote. This covers every statement of a custom migration (RecordedStanding `unrecorded`) and every reviewer statement in a drafted concurrent-build file (`advised`, origin `reviewer`). Example: `UPDATE app.t SET n = n + 1 WHERE ...;` as statement 1. Statement k > 1 then fails: an error, a lost connection, or a cancel. `runApart` has already committed statements 1..k-1, each alone in autocommit. The ledger records the folder as `started = completed + 1`, which ledgerState reads as `stopped: "withinFile"`. The operator reruns `grizzle migrate`, and the folder's meta.json has not changed. A custom folder's meta.json never changes when one of its files is edited.

**Evidence:**
- `decideFolder` → `resumed`: when `partial.meta === folder.metaDigest` it returns `{kind: "resume", run}` without reading `partial.stopped` and without reading who wrote the file. `stopped` is read only on the redraft path (`redraftUnverifiable`).
- `runPlan` → `runFile` → `runApart` then runs `file.statements.entries()` from index 0. Statements 1..k-1 run again.
- The design comment in decide.ts claims safety only for drafted statements: "Under that draft the file reruns from its first statement, which its drafted statements make safe". apply.ts says "a rerun runs the file again from its first statement, which its drafted statements make safe". Drafted concurrent builds are safe because each is preceded by `DROP INDEX IF EXISTS` (render/advise.ts). A person's statements have no such guarantee.
- `runApart` refuses a person's statement only when it writes a guarded (closed) table (GuardedTableUnbracketed). Writes to open relations, and any other non-idempotent DML or DDL, are admitted.

**Effect:** Non-idempotent rows are written twice, for example a counter incremented twice or a batch inserted twice, and nothing reports it. The drift check compares the catalog, not row values, so it does not catch this either.

**Witness sketch (red at main):** Build an installation with an open relation `t(n)`. Add a custom folder with one file: `-- grizzle: no-transaction` / `INSERT INTO <t> VALUES (1);` / `INSERT INTO <u> VALUES (1);`. Seed `u` with a row that makes the second insert fail with 23505. Run migrate and expect StatementFailed at statement 2. Delete the seeded row from `u`, then run migrate again. Assert `count(*) FROM t = 1`. At main the count is 2.

**Fix (representation-first):** Let the ledger's decision state who wrote the statements. In `resumed`, a folder with `stopped: "withinFile"` whose file to resume holds any statement whose origin is not `drafted` is refused with a new FolderRefusal, for example `{kind: "personStoppedWithin", file}`. The refusal names the file and asks the operator to settle it, as `redraftUnverifiable` does. Automatic resume within a file stays only for files whose every statement is drafted. This removes the unconditional within-file resume. An alternative cutover is to refuse person-written statements in no-transaction files at input, unless the file has been made rerun-safe, but that removes a lawful feature.
