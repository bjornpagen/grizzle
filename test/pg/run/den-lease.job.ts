/**
 * The den flow the den-lease harness runs: its install SQL, its Flow and its seeding. Today the stand-in
 * (den-job.install.sql, den-job.flow.ts); a real flow's emitted install SQL and generated Flow module (Den.Emit) replace
 * it here, in this one module, and the harness runs that flow unchanged.
 */
export {
	bytesOf,
	type CallTimed,
	endedCount,
	flowOf,
	type JobFlow,
	outputCount,
	type Scope,
	seedOf,
	seedRootsOf,
	textOf
} from "#test/pg/run/den-job.flow.ts"

/** The flow's install SQL, run as a superuser after the web fixture's. */
export const installUrl = new URL("./den-job.install.sql", import.meta.url)
