/**
 * @bjornpagen/grizzle/locks, read as gLocks: the locks one transaction of `grizzle migrate` holds installing a
 * migrations directory, at most, as its folders state them (migrationLocks), and one served call's transaction beside
 * its borrows, as its committed served files state them (servedLocks), and PostgreSQL's law of the lock table that
 * holds them, by which `grizzle migrate` refuses a server too small (LockTableShort): its capacity from the six settings
 * that size it (LockTableSettings, lockTableCapacity, lockTableFormula), and the least max_locks_per_transaction or
 * max_connections at which a server holds a demand (maxLocksPerTransactionFor, maxConnectionsFor); and the most keys
 * of each bulk unit a call of a change member takes before it escalates (bulkKeys), by which a loader sizes its calls. A cluster's
 * specification sizes its members by these, a test cluster's by the demand times the transactions that run at once, so
 * no consumer restates the formula. It loads what the commands over the committed files load and no more: no schema, no
 * compiler.
 */
export { migrationLocks, servedLocks } from "#cli/locks.ts"
export type { CallLocks } from "#compiler/plan/change.ts"
export {
	bulkKeys,
	type LockTableSettings,
	lockTableCapacity,
	lockTableFormula,
	maxConnectionsFor,
	maxLocksPerTransactionFor
} from "#adapter/migrate/locks.ts"
