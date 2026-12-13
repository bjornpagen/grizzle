# Verdicts: mig-ledger
Status: exhausted (Neon v2 used up its budget on thinking and gave no answer) | Cost: $0.00

Neon answers used: none. Every question was answered by the verifier against origin/main fb02f4a4.

## Questions

| Q | Answer | Mechanism / finding |
|---|---|---|
| 1 | Breaks | Recorded-as-applied holds: a transactional file's row is inserted inside its own transaction, after its statements, together with the folder's entry and the head (apply.ts runFile record). A no-transaction file's row is recorded only after its last statement succeeded, so ledger.ts ledgerState reads `started = completed + 1` as `withinFile`. Applied twice breaks: decide.ts::resumed resumes a `withinFile` stop under the same draft without checking who wrote the file's statements, so committed person-written statements run again. Filed once as mig-apply#own-1 (data; alert written there). |
| 2 | Holds | The apply lock (pg_try_advisory_lock on the one session, held for the whole apply) refuses a second runner (ApplyBusy) before its ledger read. Every ledger-writing transaction takes the ledger's ACCESS EXCLUSIVE lock first, and the head is written in the same transaction as every ledger row. A second run of a recorded transactional file fails on the files table's PK (folder, ordinal), and its statements roll back with it. |
| 3 | Holds | plan.ts::appliedEdits checks every complete folder and the partial folder. A file row whose file is missing or renamed is reported `missing`. A digest that differs is `edited`. A complete folder's meta.json digest that differs is `edited`. A file added to a complete folder is `added`. A recorded folder missing from disk is reported `missing`, as its meta.json. A folder added out of order, sorting at or before the latest complete folder, is refused `sortsBefore`. Any of these refuses the whole apply before a statement runs. |
| 4 | Holds | planApply walks the folders in name order. decideFolder skips a folder only when a complete row has its name and both of its meta fingerprints (any mismatch is `moved`). A new folder must sort after every complete folder and start at the latest target. A partial folder must be the one that resumes (`partialFirst`). ledgerState refuses damaged rows: a source that breaks the chain, more files than the folder holds, a partial folder followed by another, or a started count off by more than one. The chain must end at the known snapshot (SnapshotUnreached). |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---|---|---|---|---|
| - | Within-file resume reruns person-written statements | PROVED | data | Filed as mig-apply#own-1 (decide.ts::resumed plus apply.ts::runApart); alert-own-1.md there. | Land (filed under mig-apply) |
