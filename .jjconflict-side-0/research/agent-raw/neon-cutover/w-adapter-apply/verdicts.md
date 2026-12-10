# Verdicts: w-adapter-apply
Status: none (Neon v2 exhausted, length, no answer) | Cost: $0.00

## Questions

| Q | Answer | Mechanism / finding |
|---|--------|---------------------|
| 1 | Holds | A whole call is one runFramed flight (BEGIN … COMMIT in one pipeline; after a refusal every later statement answers 25P02 and COMMIT answers ROLLBACK, settledEnd reports a COMMIT answered otherwise as CommitLost). A shared call (runWriteShares) runs every share in one transaction; runFramedFlights rolls back alone (endAlone ROLLBACK) on a refused flight, a failed sendPlan or a `next` failure (ShareRejected, EncodingFailure, InputTooLarge). A defect in `next`/`read` leaves the transaction open on an open session (own-2), but the probe shows the next call fails and commits nothing. |
| 2 | Holds | No path reports committed after an error: runWrite's retry (attempt(false)) runs only after a BatchRefused whose transaction rolled back; hidden-occupant and unmatched diagnoses run in frames ending ROLLBACK and only reclassify a refusal; CommitLost is CommitUnknown. A read-back's UnreadableAnswer after COMMIT is reported as an ExecutionFailure with its `fate` "committed" (documented). |
| 3 | Breaks | own-1: a call drawn in shares returns its read-back over the last share's carried delta only. |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---------|---------|----------|------------------|-------------|
| own-1 | Shared call's read-back reads only the last share's carried delta | PROVED | data | Probe (own-1.probe) at fb02f4a4: 4000 stamped owners committed, read-back returned 1652; 100 owners (whole) returns 100 | Land |
| own-2 | A defect while binding a later share or reading a share's rows leaves the transaction open on a session the pool reuses | PROVED | other | Probe (own-2.probe, defect injected on the second share's bind): first call dies with 0 rows visible, the next lawful call on the released session fails "permission denied for table __ledger", nothing committed | Record |

## own-1 (PROVED, data): shared call, read-back over the last share's delta only

**Evidence.** packages/grizzle/src/adapter/apply/run.ts::drawnCall refuses a shared draw only for a *riding* read-back (`run.kind === "riding"`). A read-back placed after the last stratum (engine write/schedule/plan.ts::placeReadBacks `after`, because it reads state the delta's statement writes) reads each delta side from a carrier filled inside the statement making it (write/readback/deltas.ts::carriedStash → write/carriers/carriers.ts::carrierStash, `set_config(carrier, array_agg(...), true)`, an overwrite). For a family additions statement (write/program/compile.ts::ridingFamily, a stamped owner's added side), apply/shares.ts::sendsAlone ignores familyWrite statements, so the write is drawn in shares (write/program/decide.ts::shareDrawOf never looks at read-backs), and runWriteShares sends the family statement once per share: each share's stash replaces the previous share's rows, and the closing read-back (bound over `empty`) reads the last share's delta alone. A single statement carrying a side is safe only by accident: its stash arm makes it an `always` unit sent in the call of no facts, so sendsAlone keeps the call whole; it is also not cuttable (flight.ts cuttable).

**Trigger.** Owner(g, h, s place, x, body str.bytes(512), ms drawn) keyed (g, h, s), M1 ordered at ms; `ChangeSet.empty(S).insert(Owner, []).read("written", d => match(d.added(Owner)).match(Owner, {g,h,s,x}))`, served and called with 4000 owners (facts > writeBatching.bytes, 1 MiB). Outcome accepted, Owner holds 4000 rows, `reads.written` holds 1652 (`AssertionError: read-back rows 1652 vs stored [["4000"]]`). 100 owners: 100 rows read back.

**Fix (hard cutover).** Decide the draw at compile over the plan: write/program/decide.ts::shareDrawOf returns `unshared` for any write whose plan has a riding read-back or carries a delta side (WritePlan `carried` non-empty), so a shared draw and a per-statement carrier cannot coexist; delete drawnCall's runtime riding check (the draw already says). Files: packages/engine/src/write/program/decide.ts, packages/engine/src/write/schedule/plan.ts (expose carried to the draw), packages/grizzle/src/adapter/apply/run.ts (drawnCall).

**Witness sketch.** own-1.probe/ncut-probe.test.ts as a pg property beside test/pg/write/streamed: a stamped-owner insert past 1 MiB with a read-back of d.added(Owner) joined to Owner; assert the read-back holds every committed owner. Red at main (1652 of 4000).

## own-2 (PROVED, other): defect mid-shares leaves an open transaction on a reusable session

**Evidence.** packages/grizzle/src/adapter/wire/batch.ts::runFramedFlights rolls back on a *failure* of `next` (`Effect.result` catches E only) and on a refused flight; a defect (die) thrown by `next` (hostInputs → engine bindWrite `defect()`/`defined()`) or by `read` (run.ts runWriteShares → interpretRows) escapes with BEGIN and every earlier share sent and no ROLLBACK. wire/pool.ts `release` returns the client to the pool when `session.state() === "open"`, and nothing reads ReadyForQuery's transaction status. Probe with a defect injected at the second share's bind (own-2.probe/injected-defect.diff): first call fails, Owner holds 0 rows; the next lawful call (one owner, whole) on the reused session fails `the write failed: permission denied for table __ledger` (its prologue runs inside the leftover transaction's role settings), Owner still 0. No partial commit was observed; the cost is a misreported failure of an unrelated lawful call. Reachable only after an engine defect, hence `other`.

**Fix.** Make "released with a transaction open" unrepresentable: the session records the transaction status of its last ReadyForQuery and the pool's release retires any session not idle ('I'); runFramedFlights then needs no defect path of its own. Files: packages/grizzle/src/adapter/wire/session.ts, packages/grizzle/src/adapter/wire/pool.ts.

**Witness sketch.** A unit/pg test that dies inside `next` of runFramedFlights after the opening flight, then asserts the session is retired (state !== "open") and the next lease's call succeeds.
