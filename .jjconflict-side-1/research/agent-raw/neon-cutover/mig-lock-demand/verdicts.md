# Verdicts: mig-lock-demand

Status: exhausted (v2 exhausted at length, no Neon answer; reviewed by NCUT-b04 alone) | Neon answers used: none | Cost: $0.00

## Questions

| Q | Answer | Mechanism / finding |
|---|---|---|
| 1 | Holds | demand.ts declares no lock modes: it counts the distinct objects a migration transaction keeps locked, for max_locks_per_transaction (an undercount would fail the transaction with 53200 and roll it back whole, never half-apply). Traced claims hold against PG 19.0 source: an INSERT's index locks are released at statement end (execIndexing.c ExecCloseIndices 'Drop lock acquired by ExecOpenIndices', index_close RowExclusiveLock), foreign-key ends are counted for adds/removes/sets (endsAt, RI_FKey_*), rewrites count the transient heap and its TOAST, catalog TOAST datums are counted. The 3,196-line catalog was not exhaustively re-derived. |
| 2 | Holds | A migration takes the ledger's ACCESS EXCLUSIVE first, then locks in statement order; a served write that locks two tables in the other order meets PostgreSQL's deadlock detector, which aborts one transaction whole: a migration so aborted rolls back and is rerun, no partial state (plan.ts: every Structure step is in one transaction). |
| 3 | Holds | By design: Structure's in-place conversions and data steps hold ACCESS EXCLUSIVE for their rows' time; index builds on tables that may hold rows are CONCURRENTLY, constraints are added NOT VALID and validated in a transaction that blocks no read, and Publish's ACCESS EXCLUSIVE statements read no rows (plan.ts slot roster). The owner accepted one-time outages (2026-11-19). |

## Findings

None: every question Holds on the code read (see the table).
