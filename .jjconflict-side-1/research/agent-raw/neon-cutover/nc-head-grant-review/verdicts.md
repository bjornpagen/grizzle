# Verdicts: nc-head-grant-review (clocks option A diff)
Status: exhausted. Seven xhigh calls (a, b, a/split-a, a/split-b, b/split-a, then the narrower a/split-b/split-1, a/split-b/split-2 and b/split-a/split-1 with no <standard>) all ended `length` with 0 answer characters. a/split-a/split-1 was still running at this writing. No finding text came back. The hypotheses below are read off the streamed reasoning summaries and checked against the source.

| # | Hypothesis (from reasoning summaries) | Verdict | Check & Evidence | Disposition |
|---|---|---|---|---|
| 1 | __now's arithmetic or calls hijacked through pg_temp operators or functions (search_path) | DISPROVED | __now is printed with SET search_path = pg_catalog, pg_temp, with pg_temp last, and every call is qualified (inCatalog). An exact pg_catalog match wins. No role or login holds TEMPORARY (docs/operations.md, sign-in revokes PUBLIC's), so none can create a temp object. | Drop |
| 2 | session_authorization vs a SET ROLE in the session lets a role pose as a mover | DISPROVED | session_authorization is the session user and moves only under SET SESSION AUTHORIZATION, which needs a superuser; SET ROLE leaves it alone. The witness test clock-reach shows a non-mover's moved setting ignored. | Drop |
| 3 | A raw insert that never calls the stamp is admitted | DISPROVED (by design) | The guard sets the head to greatest(__now(), h+1) and admits only that instant, exactly what the stamp returns, so the reachable instants are the same as a stamping writer's (stamps.test direct cases). | Drop |
| 4 | ON CONFLICT "cannot affect row a second time" in the guard's lock | DISPROVED | The lock's source is DISTINCT over the keys alone (its value and stamper columns are constant per statement), so each key is proposed once. | Drop |
| 5 | A savepoint rollback after the guard set the head | DISPROVED | The head's update rolls back with the rows it guarded. A later stamp re-derives greatest(__now(), h+1) from the restored head, the same instant. | Drop |
| 6 | A row moved twice in one transaction: a deferred __clock_moved event for an intermediate NEW sets the head at a key no row holds at COMMIT | OPEN (low) | Only a writer allowed to UPDATE the clock (the owner or a data step; no served role holds UPDATE on a clock) can reach it, at a key it wrote moments before. Before this change the same event only checked. | Recorded in the report; no change |

## Minimal Holds/Breaks round (the coordinator's shape)
- m2, clock.ts and the adapter prologue (can a non-mover move __now; does a moved instant reach exactly its own transaction): **Holds** (stop, $0.97). Also seen: none.
- d2, the served stamp call, test stampCall and movedServedFixture: **Holds** (retry-1 stop, $0.77; the first attempt was terminated by the gateway). Also seen: (a) "stampCall's subquery needs an alias" is DISPROVED: PostgreSQL 16+ admits an unaliased FROM subquery, and merged-members runs `SELECT FROM <stampCall>` green. (b) "movedServedFixture holds its owner session for the caller's scope" is PROVED and LANDED: the grant runs in its own Effect.scoped.
- m1a, m1b, m1a/split-a, m1b/split-a, q1, q2 (stamp/guard concurrency, down to three statements over one table) and d1 (the clockNow kind across deploy): all `length` with 0 characters. The reasoning summaries walk PostgreSQL's speculative insertion and ON CONFLICT locking and name no breaking interleaving. These parts are verified by tests instead:
  - stamp races, the property of test/pg/isolation/stamps.test.ts: 376 cases, commit order and uniqueness under drawn interleavings, green, its kills killed;
  - the two-writer schedule of test/schedules/write/instants.test.ts: 302 cases, green;
  - fresh installs of every pg test, with formats and record-shape green;
  - a signature change of a stamp is handled by deploy/diff/diff.ts headStamp (it drops the old signature), and resetObjects keys recreated functions by name without arguments (nameKey), so Publish revokes nothing on the dropped signature.

## One-interleaving slices with PG19 executor source (stop, ~$0.94 each)
- c1, two first stamps at a key with no head row: **Holds**.
- c2, a stamp waiting on another's lock across its commit: **Holds**.
- c3, two stamps in one transaction before its guard: **Holds**.
- Also seen, all three: "C does not check head.stamper". DISPROVED for the code: the guard runs `settled` (lock, then set where the stamper is not the transaction) before its test in the same function, for every key its rows hold, so no path reaches C without S. A transaction that skips the stamp is still guarded, and its row must equal what S set. The conjunct's kill survived, which proves it redundant.
- Also seen, c1: "unqualified now() resolves to pg_catalog.now()". DISPROVED: an artifact of the brief's shorthand. The generated SQL calls the schema-qualified "<schema>"."__now"().
