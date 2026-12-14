/**
 * What a Db transaction's flight sends after its own statements and before its end, in order: the one model of the
 * frame's trail, which the shell's flight sends (wire/batch.ts planOf) and the planned queries count
 * (program/planned.ts frameEntries, coldPlans), so no reader of a flight can leave a step of it out.
 *
 * - `immediate`: a write's SET CONSTRAINTS IMMEDIATE of the deferrable foreign keys its rows touch, where its program
 *   states one (runtime/write/flight.ts WriteImmediate), so their checks run before the rule judge's at COMMIT; a
 *   prepared utility statement PostgreSQL plans nothing for, sent by the flight that begins the transaction.
 * - `xid`: the transaction's read of its own xid (settle.ts xidRead), sent by every transaction whose COMMIT may commit
 *   a write, by the flight that ends it, right before COMMIT; a named prepared query, planned once a session. It has a
 *   statement of its own: it must follow every write of the transaction, whose first assigns the xid, and the only
 *   statements after the writes are this trail's and COMMIT, utility statements that return no row; a write's target
 *   list is evaluated before a data-modifying CTE no one references runs (execMain.c ExecPostprocessPlan); and
 *   pg_current_xact_id(), read earlier, assigns an xid, so a write that wrote nothing would commit a record.
 */
export type TrailStep = "immediate" | "xid"

/**
 * The trail of a flight (TrailStep), in the order it is sent: its Immediate where `immediate`, then its xid read where
 * `committing`.
 */
export const trailOf = (flight: {
	readonly immediate: boolean
	readonly committing: boolean
}): ReadonlyArray<TrailStep> => [
	...(flight.immediate ? (["immediate"] as const) : []),
	...(flight.committing ? (["xid"] as const) : [])
]

/**
 * What PostgreSQL makes of each step's statement, both sent as named prepared statements: the Immediate a prepared
 * utility statement, which pg_stat_statements counts at its first run in a session alone (a utility statement's cached
 * plan has its query id zeroed at that run, REL_19_0 contrib/pg_stat_statements/pg_stat_statements.c
 * pgss_ProcessUtility); the xid read a query, planned once a session and counted at every run.
 */
export const trailStatementKind: { readonly [S in TrailStep]: "preparedUtility" | "query" } = {
	immediate: "preparedUtility",
	xid: "query"
}
