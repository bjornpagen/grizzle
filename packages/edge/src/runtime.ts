/**
 * Hyperdrive's binding as a Worker's `env` holds it (developers.cloudflare.com/hyperdrive): the connection string a
 * node-postgres client connects with, which reaches Hyperdrive's pool, never the database itself.
 */
export interface Hyperdrive {
	readonly connectionString: string
}

/** The part of a Worker's ExecutionContext a request's services use: `waitUntil`, for work that outlives the answer. */
export interface WorkerContext {
	readonly waitUntil: (promise: Promise<unknown>) => void
}
