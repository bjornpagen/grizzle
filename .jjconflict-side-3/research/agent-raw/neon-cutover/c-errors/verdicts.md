# Verdicts: c-errors
Status: none (Neon v2 exhausted, length, no answer) | Cost: $0.00

## Questions

| Q | Answer | Mechanism / finding |
|---|--------|---------------------|
| 1 | Holds, with own-1 | wire/batch.ts failureAt: a flight carrying COMMIT whose write was not cut and that met no answer, pg's own failure, or a FATAL at COMMIT is CommitLost (execution.ts CommitUnknown, "may have committed", not retryable); settledEnd turns a COMMIT answered by anything but `COMMIT` into CommitLost; ConnectionLost (TransportFailure "changed nothing") only where COMMIT provably did not run: a cut write (callback error before Node destroys the stream), a FATAL at a position before COMMIT, or a flight carrying no COMMIT. The one hole is the FATAL/refused split read from the localized severity (own-1). |
| 2 | Holds | Laws are read only from class 23 reports naming an installation constraint (witness/classify.ts violationClassifier) or grizzle's own 40Z01/42Z01; a deadlock 40P01 is TransientFailure (outcomes/index.ts deadlockRefusal); no transaction is SERIALIZABLE, so no 40001; a statement's 55P03 or 57014 is an ExecutionFailure carrying the ServerError, never a law; the fence's 55P03 is StaleSnapshot (Migrating); a lost connection is TransportFailure or CommitUnknown. |
| 3 | Holds | A native violation's DETAIL is redacted by PostgreSQL itself where the role lacks SELECT on the columns or the table has row security (BuildIndexValueDescription, ri_ReportViolation, ExecBuildSlotValueDescription); grizzle's own law refusals are decoded to the relation and key the call submitted (readLawDetail) and witnessed on the host from the call's own stated facts (witnessContext over `stated`); the hidden-occupant diagnosis reveals only that the submitted key is taken, which any unique key reveals. |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---------|---------|----------|------------------|-------------|
| own-1 | FATAL/PANIC is told from a refusal by the localized severity, so under a translated lc_messages a PANIC answering COMMIT reads as CommitRefused | PROVED | other | wire/failure.ts serverFailure tests `error.severity` against "FATAL"/"PANIC"; pg-protocol 1.16 parser.js sets `severity = fields.S` (localized) and drops `V` (never localized, PostgreSQL 9.6+); engine physical/ddl/startup.ts leaves lc_messages to the database owner | Record |

## own-1 (PROVED, other): termination read from the localized severity

**Evidence.** packages/grizzle/src/adapter/wire/failure.ts::serverFailure classifies `terminated` by `error.severity` in {"FATAL", "PANIC"}; pg-protocol 1.16.1 dist/parser.js parseErrorMessage keeps only the `S` field, which PostgreSQL translates under lc_messages (e.g. "PANIK" in German, "ВАЖНО" for FATAL in Russian), never the untranslated `V`. lc_messages is deliberately the owner's (startup.ts roleDefaultSettings doc). A translated FATAL or PANIC is then `refused`: at COMMIT, batch.ts failureAt returns CommitRefused (nothing committed) where it should be CommitLost. A FATAL at COMMIT normally means COMMIT did not run (a termination read before it), and the one committed-then-terminated case, a sync-rep wait cut by termination, sends no message (SyncRepWaitForLSN sets DestNone); what remains is a PANIC after the commit record is flushed, a crash. Under English messages it holds. Reachable only by a translated lc_messages and a post-commit PANIC, hence `other`; the cost would be a committed write reported as not committed.
**Fix.** Read termination from what the wire proves, not a translated word: an ErrorResponse followed by the connection's end is terminated (the session's `ended` state at the drain), or carry pg's untranslated `V` field where the driver exposes it; delete the fatalSeverities set. Files: packages/grizzle/src/adapter/wire/failure.ts, packages/grizzle/src/adapter/wire/batch.ts (failureAt reads the drained session state).
**Witness sketch.** Unit test of serverFailure/failureAt with a DatabaseError whose severity is "PANIK" and code XX000 answering the end position of a COMMIT flight whose session then ends: expect CommitLost; red at main (CommitRefused).
