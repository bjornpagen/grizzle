# G-WRITE-COLD6 handoff (from G-WRITE-COLD5, 2026-12-09)

Problem (unchanged): qti-pie publisher_app `publish` (one one-item package, 69 rows) backend CPU on a session's first
call against a budget of <=250 ms cold, <=50 ms warm. Now ~655 ms cold, ~70 ms warm.

## Landed
- 40b7f41d: advice states only free choices. PlanLevel carries its planning's Parallelism (serial for INSERT/UPDATE/
  DELETE/MERGE or a SELECT with a writing CTE, set by sql/bind.ts at each query PostgreSQL plans on its own); PlanScan
  `rows` split into `rows` (sub-queries, views, arrays, VALUES, NOT MATERIALIZED CTEs, unbound stored reads) and
  `produced` (kept CTE scans, functions, transition tables); sql/advice.ts `gathers`. Law 1 (test/support/advice.ts
  forcedGather) reads the forced NO_GATHERs off PostgreSQL's plan (a ModifyTable anywhere; Function/Values/CTE/WorkTable/
  Named Tuplestore/Table Function/Tid Scan nodes) and holds grizzle to carrying none of them. Cold ~800 -> ~645,
  routine advice 1,108 -> 694 KB.
- bb41c640: netting Delivery sum type (rules.ts): logged (two+ readers: one log row) | returned (one reader: the part
  calls the netting, which RETURNS SETOF a composite identity.ruleNettedRow; no log row). Cold ~690 -> ~655, warm
  unchanged (72.5 -> 70.8 over 12 warm publishes). N-CLAIMS told (shape + sha).
- upstream/pg-plan-advice-parse-cache/: draft patch (unsent, not built) parsing each advice text once per backend.

## Open in this lane's scope
- Not done: a grizzle-side count budget test for "advice bytes parsed per publish" / plans per publish. Law 1 holds
  the advice's content statement by statement; rule-log holds log rows. A per-publish plans/advice budget needs a
  qti-pie-shaped fixture in grizzle (or lives in qti-pie's own budget test).
- Possible further vacuity: arrays (`columns`/`carried`/`setting`) and VALUES print as sub-queries of no stored
  relation, so their NO_GATHER is also forced, but PostgreSQL shows a Subquery Scan; the law would need "a Subquery
  Scan whose subtree holds no stored scan and no Append" as forced. ~12 KB of advice; measured gain within noise.
- The `parallel` arm is conservative for PL/pgSQL FOR-loop queries (pl_exec.c exec_run_select with a portal plans
  them without CURSOR_OPT_PARALLEL_OK, so they are serial in fact), but the law's EXPLAIN of the query alone plans it
  parallel; left parallel. RI_Initial_Check's validation query (SPI_prepare, cursorOptions 0) likewise.

## Cold split at bb41c640 (kit, b-b1 stats, PG 19.0, machine at load ~160)
- backend CPU cold ~640-655, warm ~60-70.
- planning ~270-290 ms: top-level 701 plans ~90 ms; nested SELECT 975 plans ~74 ms, INSERT 280 plans ~58-77 ms,
  UPDATE 58 plans ~7-13 ms, simple expressions ~20 ms.
- the rest of the cold extra (~300 ms): PL/pgSQL compile of reached functions, catalog/relcache loads, constants' first
  evaluations, executor startup.
- function self time over a 3-publish session (wall, loaded machine): captures 190-280 (88 fns), judge parts/blocks
  ~230 (122), upkeeps 120-170 (81), nettings 115-130 (60), __judge 60-80, row functions 45-63, constants ~40 (96).

## Next cuts, ranked by estimated ms
1. Captures: one function per (table, event) (identity.ruleCapture(relation, event)), so plpgsql compiles one arm per
   trigger, not three, and the TG_OP IF goes. Coordinate N-CLAIMS (a2758604d3f44674e): graph.ts reads the capture's
   num_nonnulls IFs (plannedCapture).
2. Top-level program statements' planning (~90 ms, 701 plans for 215 calls): S-WRITE's area; the 72 KB/90 KB INSERTs.
3. Upkeep INSERT planning (~60-75 ms): upkeep advice is 272 KB over 590 functions; check per-function plans x advice.
4. Constants and row functions (~85-100 ms): see g-write-cold4.md (first evaluation per backend; narrower constants).
5. Whole-row reads (array_agg(r) for array_agg((r.c1..cN)::T)): ~5% of nested bytes; needs an Expr arm.

## Kit
~/.cache/grizzle/G-WRITE-COLD3-tmp as before; sides m3 (main 5d399ed8), a2 (40b7f41d's tree), b1 (bb41c640's tree)
in lp/ and b-*/. ~/.cache/grizzle/G-WRITE-COLD5-tmp/ab.sh <bundle>... runs interleaved A/B (2 rounds x 3 sessions x
2 publishes). If the private cluster fails to start (psql to .s.PGSQL.5432 missing), a previous run left
~/.local/var/postgres/g-write-cold3-lane with port 5487: move it aside. Run measure.sh from a shell, not inside a
systemd unit (pg-held failed there).
