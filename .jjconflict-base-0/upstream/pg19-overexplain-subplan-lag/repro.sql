-- pg_overexplain's EXPLAIN (RANGE_TABLE) prints, for each range table entry,
-- the subplan it was planned in.  After a subplan that added no entry to the
-- flattened range table, it prints each later entry with the previous
-- subplan's name, until a subplan with more than one entry makes up the
-- difference.
--
-- When setrefs.c's add_rtes_to_flat_rtable() recurses into a dummy subquery,
-- it adds only that subquery's relation RTEs, so a dummy subquery whose range
-- table holds only an unflattened subquery appends a SubPlanRTInfo and no RTE.
-- Below, the UNION's second arm, setop_2, is provably empty, and its range
-- table holds only b, which OFFSET 0 keeps from being pulled up.  The
-- SubPlanRTInfos are setop_2 (rtoffset 2, dummy, no RTE), b (rtoffset 2,
-- dummy, RTI 3), setop_1 (rtoffset 3, RTI 4) and a (rtoffset 4, RTI 5).
--
-- Unpatched, RTI 3 (b's item) shows "Subplan: setop_2 (dummy)", RTI 4 (a)
-- "Subplan: b (dummy)" and RTI 5 (a's item) "Subplan: setop_1".  Patched:
-- "b (dummy)", "setop_1" and "a", the subplans pg_plan_advice's generated
-- advice names for the same entries: BITMAP_HEAP_SCAN(item@a) and
-- NO_GATHER(a@setop_1 item@a).  PLAN_ADVICE is there only to show those
-- names; RANGE_TABLE alone shows the bug.
--
-- Run with psql -X -f repro.sql as a superuser (for LOAD), in a scratch
-- database of PostgreSQL 19 or master with contrib installed; no preload is
-- needed.  It creates and drops one table.
\set ON_ERROR_STOP on
LOAD 'pg_overexplain';
LOAD 'pg_plan_advice';

CREATE TABLE item (kind int, id int, PRIMARY KEY (kind, id));

EXPLAIN (COSTS OFF, RANGE_TABLE, PLAN_ADVICE)
SELECT id FROM (SELECT id FROM item WHERE kind = 1 OFFSET 0) a
UNION
SELECT id FROM (SELECT id FROM item WHERE false OFFSET 0) b;

DROP TABLE item;
