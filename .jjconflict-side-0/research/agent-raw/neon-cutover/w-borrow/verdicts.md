# Verdicts: w-borrow

Status: exhausted (Neon v2 cut off on thinking, no answer; no v3) | Neon answers used: none | Cost: $0.00

## Questions

| Q | Answer | Mechanism or finding |
|---|---|---|
| 1 | Holds | compile.ts borrowsLead defects if any statement reading stored rows precedes the last borrow statement; memberBorrows takes the unit exclusively at every write site or faults (`key`, `update`, `delete`); held lookups are re-read by the guard after every lock and refused LookupMoved where they key a lock not taken (or not exclusive for an exclusive site). |
| 2 | Breaks | own-1: within one borrow statement locks are taken in (rank, id) order and judge kinds rank after flight kinds (lockOrder, self-edge is LockOrderCycle); but a call drawn in shares sends one borrow statement per share, in the caller's fact order. |
| 3 | Holds | No case found: a site the borrows cover is a `site` key (bound, learned, held) and takes no fault; the known imprecisions are over-locking (docs/open-work.md KEYED-SET-PRECISION, SIBLING-RESIDUAL-PRECISION), not refusals. |
| 4 | Holds | Within a call's borrow: take() raises a gathered lock to exclusive, takenLocks groups by id with bool_or, and the guard subtracts only locks recorded exclusive for an exclusive site. Across shares a shared-then-exclusive upgrade happens (own-1). |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---|---|---|---|---|
| own-1 | A call drawn in shares takes its unit locks share by share, in the caller's fact order, so two concurrent calls deadlock (40P01) and a lock taken shared in one share is upgraded to exclusive in a later one | PROVED | refusal | Read packages/grizzle/src/adapter/apply/run.ts :: runWriteShares/shareFlights; packages/grizzle/src/adapter/apply/shares.ts :: drawShares/sharesOf; packages/engine/src/write/borrow/statement.ts :: buildBorrow | Land |

### own-1: A call drawn in shares takes its unit locks share by share, in the caller's fact order, so two concurrent calls deadlock (40P01) and a lock taken shared in one share is upgraded to exclusive in a later one

**Evidence.** write/borrow/statement.ts header and docs/errors-and-concurrency.md 'READ COMMITTED writes' state every call takes all its locks in ONE statement in (rank, id) order, each once at its strongest mode ('no borrow is ever upgraded', core/certificate.ts BorrowMode), so two calls never wait in a cycle. A call whose write has the drawable shape (runtime/write/binding.ts drawableShape: member inserts only, one stratum, no relation parameter) and whose facts exceed writeBatching.bytes (runtime/write/transport.ts: 4 MiB work_mem / workMemParts 4 = 1 MiB) is drawn in shares (shares.ts drawShares -> sharesOf, 'each unit's slots in their order and each slot's facts in theirs', i.e. the caller's order, groups 'in the order their first facts are met'). runWriteShares -> runFramedFlights(shareFlights) binds each share as a call of its own (hostInputs -> bindWrite over the share's facts) and sends writeStatements(inputs.bound.sent), the write's whole flight, whose borrow statement (runtime/write/steps.ts BorrowStep: 'it is sent in every call', needs `always`) takes the locks of THAT share's keys only, ordered within the share. Locks of share 1 are held (transaction-scoped) while share 2's borrow statement waits. So call A with facts at unit keys k1 (share 1) then k2 (share 2) and call B with k2 then k1 hold one each and wait on the other: PostgreSQL's deadlock detector aborts one, which grizzle reports transient Deadlock. Likewise a key a share's borrow takes shared and a later share's takes exclusive is an upgrade: two calls each holding it shared both wait for exclusive, a cycle even with identical fact orders.

**Trigger.** Two concurrent served calls of one member-insert ChangeSet over the same unit, each with facts over 1 MiB at two unit keys, in opposite orders (or a shared-then-exclusive borrow of one key across two shares).

**Fix.** Hard cutover: a call drawn in shares borrows once, before its first share: the opening flight sends one borrow statement (and its guard) over the whole read call's key fields (the borrow statement already reads only key fields of a member slot, plan.ts keyReader), in (rank, id) order at each lock's strongest mode, and the share flights carry no borrow step, so the borrow is a property of the transaction, not of a share; deletes the per-share borrow/guard and makes 'one borrow statement per call' true by construction.

**Files.** packages/grizzle/src/adapter/apply/run.ts, packages/grizzle/src/adapter/apply/shares.ts, packages/engine/src/write/borrow/statement.ts, packages/engine/src/write/borrow/plan.ts, packages/engine/src/runtime/write/steps.ts, docs/errors-and-concurrency.md

**Witness sketch.** test/pg/isolation (new): unit U(k), relation R in U with a text payload; a ChangeSet inserting R members. Two calls, each with one fact at k=1 and one at k=2, each fact > 1 MiB so each call draws two shares, A ordered [k1,k2], B ordered [k2,k1]; a third session holds the advisory lock id of (U,k2) exclusively until both calls are past share 1 (pg_locks shows A waiting on k2's id and B granted k2? -- simpler: start A and B on two sessions, release the blocker); expect both to commit, red at main: one fails transient Deadlock (40P01). Upgrade variant: a member whose share reads U at k shared (e.g. a containment check under U) and a later share inserts at k.

## Reversal (2026-12-10, fix lane NC-SHARE-READBACK, at main 271f199c)

own-1 is DISPROVED: a write that borrows in flight is never drawn in shares. Its borrow step is always sent
(runtime/write/steps.ts sentWhere: borrow -> always), so adapter/apply/shares.ts sendsAlone is true and drawShares binds
the call whole with its one ordered borrow statement. Witness run at main: two concurrent member-insert calls in one unit
kind, each past half a share, keys in opposite or rotated orders, a third session holding the table in SHARE mode until
both waited; pg_locks showed one call's single borrow holding both keys' advisory locks while the other waited; 278
cases, both calls always committed, no 40P01.
