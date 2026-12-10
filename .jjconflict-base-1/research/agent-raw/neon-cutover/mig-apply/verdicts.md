# Verdicts: mig-apply
Status: stop (Neon v2 done: base length + cont-1 stop, combined.md) | Cost: $1.75

Neon answers used: v2 (combined.md). Every question was also answered by the verifier against origin/main fb02f4a4.

## Questions

| Q | Answer | Mechanism / finding |
|---|---|---|
| 1 | Breaks | own-1 (data): a stop inside a no-transaction file is resumed under the same draft by rerunning the file from its first statement, and person-written statements that already committed run again. A transactional file is atomic with its own ledger rows: runFile sends the statements, then entry, file and head in one transaction, and CommitLost is resolved by the file row. The sign-ins and replication grants that run after the head is complete are neon-Q1a (other). |
| 2 | Holds | The session-level pg_try_advisory_lock per schema (apply-lock.ts lockedStep) is taken in the survey flight before the ledger is read, and it is held for the scope of applyMigrations on the one session that sends every step. The session is never reconnected: an interruption retires it, and the lock goes with it. Every file transaction also takes the ledger's ACCESS EXCLUSIVE lock. If the advisory lock were lost, a second runner's transaction for an already-recorded transactional file would fail on the files table's primary key (folder, ordinal), and the whole transaction would roll back. |
| 3 | Breaks (OPEN) | neon-Q3 (OPEN): no lock_timeout. While `LOCK ledger IN ACCESS EXCLUSIVE MODE` waits behind a long ACCESS SHARE holder, for example a pg_dump, every new Db transaction is refused at its NOWAIT fence (55P03) for the whole wait. The wait has no bound. Holding the fence closed across a no-transaction file is by design. |
| 4 | Holds | Every statement answer is checked (runApart reads each answer; transaction failures are mapped exhaustively). FileCommitLost says that the outcome is unknown and that the ledger row tells. ProofsUnrecorded says "found no drift" and that the rerun records them. Neither misstates what committed (neon-Q4 disproved). |
| 5 | Holds | The survey requires that the schema owner is current_user (OwnedByAnother), that pg_plan_advice is loaded, that the role has no session_preload_libraries, and checks the stack depth, block size and lock table. The owner startup options pin plan_cache_mode, default_transaction_isolation and row_security (startup.ts ownerStartupOptions). The other cases need a misconfiguration by a superuser or the owner, or a reviewer's own non-LOCAL SET (neon-Q5, disproved as a defect). |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---|---|---|---|---|
| own-1 | Rerun inside a no-transaction file runs committed person-written statements again | PROVED | data | decide.ts::resumed returns `resume` whenever `partial.meta === folder.metaDigest`, without reading `stopped` or statement origins. runApart then runs `file.statements` from index 0. The safety claim in the code covers drafted statements only. | Land |
| neon-Q1a | The head is marked complete (Dbs admitted) before applySignIns and grantReplicationRight | PROVED | other | apply.ts::applyChecked runs runPlan (the last file's transaction writes head complete), then applySignIns, then grantReplicationRight. If either fails, the new snapshot admits Dbs while a new login has no sign-in or a decoder has no REPLICATION. migrate reports the failure, and a rerun plans no files and applies both again. Nothing stored is wrong. | Record |
| neon-Q1b | runApart partial commit | PROVED | data | Same defect as own-1, filed there. | Land (as own-1) |
| neon-Q2 | Apply lock lost, so two runners apply concurrently | DISPROVED | - | The lock lives on the one session that sends every step, and losing that session ends the apply. The second backend that copies sign-ins only sets the same sign-ins. Custom SQL that unlocks advisory locks, and a transaction-mode pooler placed in front of the migration identity, are operator misuse. Transactional files are also backstopped by the files table's PK (folder, ordinal) under the ledger's ACCESS EXCLUSIVE lock. | Drop |
| neon-Q3 | Ledger lock wait unbounded; fence held across no-transaction files | OPEN | refusal | Part 2 is the fence by design: physical/ddl/ledger.ts snapshotGuardDdl says "from the first transaction of a folder until its last commits, no Db call runs". Part 1 is real: session.ts states that nothing sets lock_timeout, and served traffic is refused (not queued) for as long as the LOCK waits. Option A: keep the unbounded wait. The docs would then have to correct "the operator's command waits, never the application", because the application is refused for the whole wait. Option B: give the runner's fence a `LOCK ... NOWAIT` plus retry, or a lock_timeout. Either is a number, and the user's indefensible-numbers rule must justify it. | Owner decision |
| neon-Q4 | Failure reported when everything committed; unlock failure ignored | DISPROVED | - | errors.ts::FileCommitLost: "whether it committed is unknown, and its ledger row tells: a rerun resumes after it exactly when it committed". ProofsUnrecorded: "found no drift, but its proofs could not be recorded". Effect.ignore on the release matters only through applyOnSession, which has no caller outside tests. The CLI's applyMigrations closes the session, which releases the lock. | Drop |
| neon-Q5 | Role/settings not verified; drift run without survey | DISPROVED | - | `grizzle drift` (checkDriftOf) applies nothing: its replay runs in a transaction that rolls back. A role-level `role`, `default_transaction_read_only`, `session_replication_role` or `statement_timeout` needs a superuser or the owner to configure it (session_replication_role is superuser-only), and its effects are refusals. A reviewer's non-LOCAL SET is the owner's own SQL. No role reaches anything it could not already reach. | Drop |
| neon-A1 | databaseEnsured: database made, preload failed, rerun finds it standing and never preloads | PROVED | other | database.ts::databaseEnsured returns `stood` with no advicePreloaded. The failure is closed: migrate's survey refuses AdviceUnloaded, and the guard raises 55Z04 with the ALTER DATABASE remedy. Recovery is manual. | Record |
| neon-A2 | COMMIT refusals and recordAlone refusals bypass refusalOf; every COMMIT refusal is worded as "deferred laws" | PROVED | other | apply.ts::runFile `CommitRefused → lawsFailed` (FileCommitRefused, "the deferred laws of … refused it") applies to every COMMIT refusal, whatever its SQLSTATE: a 53200, a 40P01, and others. recordAlone's BatchRefused and CommitRefused map straight to RecordFailed without refusalOf. Only the diagnosis text is wrong; the rollback is correct. | Record |
| neon-A3 | Multi-schema apply locks taken in target order, not a canonical order | DISPROVED | - | Every lock is a try-lock (pg_try_advisory_lock) in one flight. Two concurrent runners can both be refused, ApplyBusy, in any order, canonical or not. Nothing waits or deadlocks, and every lock that was taken is released at scope end. A canonical order does not change this. | Drop |

## own-1 (PROVED, data): a rerun inside a no-transaction file runs committed person-written statements again

**Evidence.** packages/engine/src/deploy/ledger/decide.ts::resumed: after the source, size and order checks, `if (partial.meta === folder.metaDigest) return partial.target === metaTarget(folder.meta) ? {kind: "resume", run} : moved(partial)`. Here `run` starts at the first unrecorded file. `partial.stopped` is consulted only on the redraft path. packages/grizzle/src/adapter/migrate/apply.ts::runPlan → runFile (`mode: "apart"`) → runApart: `recordAlone(entered)`, then `for (const [index, sql] of file.statements.entries())` from 0, then `recordAlone(recorded)`. ledger.ts::ledgerState reads `started = completed + 1` as `stopped: "withinFile"`. Both files say the rerun is safe because "its drafted statements make safe". That holds only for drafted concurrent builds, each preceded by `DROP INDEX IF EXISTS` (render/advise.ts). runApart admits a person's statements in a no-transaction file: a custom migration's whole file (`unrecorded`), or reviewer statements beside a drafted concurrent build (`advised`). It refuses them only where they write a guarded closed table (GuardedTableUnbracketed).

**Trigger.** A custom folder with a file whose first line is `-- grizzle: no-transaction`: statement 1 is a non-idempotent write to an open relation (an INSERT, or an `UPDATE ... SET n = n + 1`), and statement 2 fails (error, cancel or lost connection). Then `grizzle migrate` runs again. A custom folder's meta.json never changes when its files change, so the decision is always `resume`.

**Proposed fix (hard cutover).** Make the within-file stop a fact the decision must account for. In `resumed`, a partial folder with `stopped: "withinFile"` whose file at `rest[0]` holds any statement whose origin is not `drafted` (RecordedStanding `unrecorded`, or `advised` with a `reviewer` or `slot` origin) is refused with a new FolderRefusal `personStoppedWithin` naming the file, as `redraftUnverifiable` already refuses a redraft. The operator settles the catalog and records the file by hand, or rewrites the file to be rerun-safe and acknowledges it. This deletes the unconditional within-file resume. Automatic resume within a file remains only for files whose every statement is drafted, where rerun safety is a fact of the draft.

**Files.** packages/engine/src/deploy/ledger/decide.ts (FolderRefusal, resumed); packages/grizzle/src/adapter/migrate/errors.ts (refusal text); docs on no-transaction files.

**Witness sketch.** test/pg migrate test: an installation with an open relation `t` and a relation `u`. Add a custom folder with one file: `-- grizzle: no-transaction` / `INSERT INTO t ... VALUES (1);` / `INSERT INTO u ... VALUES (1);`. Seed `u` with a row so that statement 2 fails with 23505. The first migrate gives StatementFailed at statement 2. Delete the seeded row and migrate again. Assert `t` holds 1 row. At main it holds 2. Kill: drop the new refusal from `resumed`, and the witness turns red.

## neon-Q1a (PROVED, other): Dbs admitted before sign-ins and replication rights are set

**Evidence.** apply.ts::applyChecked: `runPlan` for every schema (the last file's transaction writes `head.complete = true` at plan.after), then `applySignIns`, then `grantReplicationRight` per schema, then the drift check. A failure after runPlan leaves the new snapshot admitted while a newly created login has no sign-in, or the decoder lacks REPLICATION. migrate fails loudly. The rerun has no files to run, and it applies both again.

**Fix.** The head's `complete` would become true only in a last transaction after sign-ins and replication rights: a head state of "files recorded, roles pending" that the guard reads as migrating. This adds a state to the head's derived fact. Record only, since nothing stored is wrong and the rerun completes.

**Witness.** Fail the copying session (or the replication grant) after the last file. Assert that a Db at the new snapshot is refused until the rerun. At main it is admitted.

## neon-A1 (PROVED, other): database made but not preloaded is never repaired

**Evidence.** database.ts::databaseEnsured: `Option.isSome(stood)` with a fitting locale returns `stood` without `advicePreloaded`. A failure between CREATE DATABASE and ALTER DATABASE ... SET session_preload_libraries is never repaired by a rerun. The failure is closed: the survey refuses AdviceUnloaded, and the Db guard raises 55Z04.

**Fix.** Make `ensure` idempotent in what it guarantees: the preload is applied, or read and verified (pg_db_role_setting), on the `stood` path too. "Stood" then means "stands as grizzle makes it".

**Witness.** Create the database by hand under C.UTF-8 without the setting, run ensureDatabase, and assert the database's setconfig holds the preload. At main it does not.

## neon-A2 (PROVED, other): COMMIT refusals worded as deferred-law refusals, refusalOf skipped

**Evidence.** apply.ts::runFile maps `case "CommitRefused": return failure.failure.pipe(lawsFailed, Effect.fail)`, whatever the SQLSTATE, so a COMMIT's 53200 (lock table) or 40P01 is reported as "the deferred laws of … refused it". recordAlone maps BatchRefused and CommitRefused to RecordFailed without refusalOf, so 53200 never becomes LockTableExhausted there.

**Fix.** One mapping: every server refusal passes through refusalOf, and FileCommitRefused is chosen only for SQLSTATE class 23 (as brokenLaws already reads it). Any other COMMIT refusal becomes TransactionFailed.

**Witness.** A unit test of runFile's error mapping with a CommitRefused of 40P01: expect TransactionFailed, not FileCommitRefused.
