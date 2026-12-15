/**
 * The watch hub's round predicate over one change relation `changed(xid xid8, k int8)`, read in a READ ONLY REPEATABLE
 * READ transaction whose snapshot is S2 (pg_current_snapshot()), S1 the previous round's: exactly the transactions
 * visible in S2 and not in S1.
 */
export const roundRows = (previous: string): string =>
	`SELECT xid::text, k::text FROM changed WHERE (xid >= pg_snapshot_xmax('${previous}'::pg_snapshot) AND xid < pg_snapshot_xmax(pg_current_snapshot()) AND pg_visible_in_snapshot(xid, pg_current_snapshot())) OR xid IN (SELECT pg_snapshot_xip('${previous}'::pg_snapshot) EXCEPT SELECT pg_snapshot_xip(pg_current_snapshot()))`
