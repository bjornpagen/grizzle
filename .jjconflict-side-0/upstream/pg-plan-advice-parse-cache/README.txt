README: pg_plan_advice parses the advice string in force at every planning, and its GUC check hook parses it again at
every SET; a draft patch that parses each distinct text once per backend

Status: draft, NOT sent. Nothing in this folder has gone to any list, site, commitfest or PostgreSQL remote. Sending it
publishes under Bjorn's name and needs his OK on the final text; he sends it, by hand. Not built or run here: grizzle
runs stock PostgreSQL 19.0 only.

1. THE COST, IN THE SOURCE (PostgreSQL 19.0, contrib/pg_plan_advice)
   - pgpa_planner.c pgpa_planner_setup(): every planning, a statement's or a PL/pgSQL expression's, calls
     pgpa_parse(supplied_advice) on the whole string in force and builds a trove of it, whatever the statement reads.
   - pg_plan_advice.c pg_plan_advice_advice_check_hook(): every assignment of pg_plan_advice.advice parses the text and
     throws the tree away ("*extra can only point to a single guc_malloc'd chunk"), so a function's SET clause parses
     its advice at every call.
   So a function of k statements carrying the union of their advice costs O(k * advice) to plan: quadratic in its size.

2. MEASURED (repro.sql, psql -X, stock 19.0 on aarch64, 2026-12-09): a trivial EXECUTE planned under advice of n atoms
      atoms   bytes   us/plan
          0       0       2.9
        100    2883      45.6
        400   12183     176.4
       1600   50585     797.8
   about 15 ns a byte of advice, every planning. grizzle measured the same on an application's install: 157 us a plan
   under one function's 11 KB of advice against 3 us under none, and a session's first call of one write spending
   about 130 ms of its 870 ms of backend CPU in this parse.

3. THE PATCH (v1-0001, against REL_19 19.0; applies to master's same lines)
   pgpa_parse_cached(text): a backend-local hash of parsed advice by its text (hash_bytes, then strcmp, texts of one
   hash chained), in a context under TopMemoryContext. pgpa_planner_setup and the check hook both call it, so each
   distinct text is parsed once per backend. Sound because pgpa_parse is a pure function of its text and
   pgpa_build_trove never writes the items it is given: it allocates its own JOIN_ORDER surrogate targets and keeps
   the feedback flags in its own trove entries.

4. OPEN FOR REVIEW
   - The cache holds every distinct text a backend parsed for its life. A session's texts are its functions' SET
     clauses and its SET LOCALs, so it grows with them; a workload that sets ever-new texts would grow it without end.
     A reviewer may want it reset by DISCARD ALL, or keyed by the GUC's source, or the parse tree kept beside the
     GUC's value instead (a GUC extension that lets *extra hold a memory context would do it).
   - No regression test yet: the module's tests would pass unchanged; a test would assert one parse per text through
     a debug counter.

5. BUILT AND MEASURED AGAINST STOCK 19.0 (2026-12-10, lane F-FK-LOCK, a scratch bench cluster only)
   v1-0001 applied to a copy of 19.0's contrib/pg_plan_advice, built by PGXS against the installed 19.0
   (make USE_PGXS=1), the scratch cluster preloading the built module; grizzle's tests and databases run stock 19.0.
   The cost it removes is the check hook's: a SECURITY DEFINER function whose SET clause carries its advice parses that
   text at every call, its plan cached under force_generic_plan. Backend CPU of a row probe, a deferred constraint
   trigger whose function holds two probes' advice (12 atoms, 450 bytes), 10,000 transactions of 20 rows each:
      module        us per row   the same function with no advice
      stock 19.0       10.9          6.4
      v1-0001           6.4          6.4
   So the parse was 4.5 us of each call, every row a deferred row trigger fired for. Under 64 concurrent clients,
   19,200 transactions of 20 rows: PostgreSQL's CPU per transaction 497-515 us stock, 364-407 us with v1-0001.
