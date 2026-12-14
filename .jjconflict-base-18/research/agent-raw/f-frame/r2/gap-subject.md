# The per-transaction frame of a compiled grizzle flight, after F-FRAME step 1 (2026-12-11)

Measured on PostgreSQL 19.0 (fsync on, one client, pgbench -M prepared, backend CPU per transaction from /proc/<pid>/schedstat, medians at a host load of 150-700, so +-10 us), each frame part added alone to BEGIN + one-row HOT upsert + COMMIT (34.2 us; the same upsert autocommit 27.3 us):

| part | cost now | placement adopted or in flight |
|---|---|---|
| explicit BEGIN/COMMIT envelope | +7 us | removed only by a one-message flight (A1: one SECURITY DEFINER plpgsql function per compiled flight, called by one autocommit SELECT) |
| fence: LOCK TABLE ledger IN ACCESS SHARE MODE NOWAIT, its own statement | +8.3 us | stays for reads; under A1 a static LOCK ... NOWAIT on an empty per-snapshot relation as the flight function's first statement |
| entry statement: snapshot guard | was +20 us as its own statement (+10 us inside the entry); now an inline read of the one-row ledger head (+3.6 us inside the entry) plus, until step 2 lands, an inline read of the backend's loaded modules (+2.4 us); step 2 moves the library read to the per-session seal | done / landing |
| entry statement: claims entry (SECURITY DEFINER plpgsql: sessions-table probe by pid + SHA-256 HMAC, sets a transaction-local setting) | +22.4 us | lane F-CLAIMS: served statements read claims from carrier settings filled once; A1: claims become arguments of the flight function |
| entry statement: set_config('role', ..., true) | +10.6 us | A1: role is the flight function's owner |
| entry statement: set_config('pg_plan_advice.advice', <the transaction's advice>, true) | per-transaction parse of the advice text (~16 ns/byte; a flight's advice is several kB) | lane ADVICE-OFF made it optional per installation; under pinned, A1 puts it on the function |
| borrow statement: aggregate of lock ids + SECURITY DEFINER plpgsql __borrow walking them | +37 us for one id (+11 us for a bare pg_advisory_xact_lock statement) | sub-lane cuts the function body (integer FOR, simple-expression assignment, STRICT: -12 us; SECURITY INVOKER without SET clauses: -5 us more); A1 walks inside the flight function |
| SET CONSTRAINTS <deferrable FKs> IMMEDIATE | +7.0 us | kept: the commit judge relies on FK checks firing before it |
| clock stamp (head upsert inside a SECURITY DEFINER SETOF plpgsql function) | +34 us per stamping call | replaced on main 2026-12-11 by an installation clock __now() (another lane) |
| commit judge + capture tables | 280-4,000 us per call (dominant) | lane F-JUDGE (judge storage), Neon design "S" proposes native CHECK / WHEN-guarded triggers / FK |

SLA C-1: backend CPU per student beacon <= 50 us at 50,000 students (one autocommit HOT upsert measures 25-34 us; a SECURITY DEFINER plpgsql function doing advisory lock + upsert called by one autocommit SELECT measures 31.2 us). The beacon today: ~10.7 ms, ~116 statements per call (upkeep 44%, judge 27%, capture 21% of function time), 120-150 relations locked per transaction.
