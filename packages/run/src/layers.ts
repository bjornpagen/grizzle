/**
 * The deployments' layers. Each builds the Sessions of the capabilities its deployment has, over node-postgres:
 *
 * - NodeDb: a long-lived process. A `pg.Pool` in pipeline mode for QueryDb (`max` the login's `connections`) and one
 *   out of pipeline mode for CopyDb's COPY (`max` its `loadConnections`); background work runs as a detached fiber.
 * - VercelDb: the same pools, each registered with Vercel's `attachDatabasePool` right after it is made, so idle
 *   clients are released before a Fluid function suspends; background work goes to `waitUntil`. Both functions come
 *   from `@vercel/functions`, passed in by the app.
 * - CloudflareDb: a Worker over a caching-disabled Hyperdrive binding (`nodejs_compat`, pg >= 8.16.3), a `pg.Client`
 *   per lease, ended when the lease is given back; QueryDb only, since Hyperdrive serves neither COPY nor replication;
 *   background work goes to the request's `ctx.waitUntil`. What a session learns once (the handshake's facts, the
 *   lease's renewal) lives in an isolate made once at the top of the module, so it is learned once per isolate, not per request.
 */
import { Context, Effect, Layer, type Scope } from "effect"
import * as Pg from "pg"
import { from as copyFrom } from "pg-copy-streams"
import { Unavailable } from "#run/errors.ts"
import {
	type CopyIn,
	connectionOf,
	failureOf,
	pgClientOf,
	rawTypes,
	StatementFailed
} from "#run/pg.ts"
import type { Login } from "#run/program.ts"
import {
	CopyDb,
	type Lease,
	QueryDb,
	type Session,
	type SessionState,
	type Transport
} from "#run/session.ts"


/** The backend process id pg read from BackendKeyData (pg keeps it on the client; its types leave it out). */
const backendOf = (client: Pg.ClientBase): number => {
	const id: unknown = Reflect.get(client, "processID")
	return typeof id === "number" ? id : 0
}

/**
 * COPY on a client out of pipeline mode, through pg-copy-streams: the chunks written into `COPY ... FROM STDIN` in
 * order, waiting for `drain` when the socket's buffer is full, settled when the server has taken the COPY.
 */
const copyInOf =
	(client: Pg.ClientBase): CopyIn =>
	(copy, chunks) =>
		Effect.callback<void, StatementFailed>((resume) => {
			const stream = client.query(copyFrom(copy))
			stream.on("error", (cause: unknown) =>
				resume(Effect.fail(new StatementFailed({ failure: failureOf(cause) })))
			)
			stream.on("finish", () => resume(Effect.void))
			const pending = chunks[Symbol.iterator]()
			const pump = (): void => {
				for (let next = pending.next(); next.done !== true; next = pending.next()) {
					if (!stream.write(next.value)) {
						stream.once("drain", pump)
						return
					}
				}
				stream.end()
			}
			pump()
		})

/** SQLSTATEs of a server refusing the login's credentials: invalid_password, invalid_authorization_specification. */
const credentialCodes: ReadonlySet<string> = new Set(["28P01", "28000"])

/** A connection that did not open: refused for the login's credentials, or not reached. */
const connectFailed = (cause: unknown): Unavailable => {
	const failure = failureOf(cause)
	return new Unavailable({
		retry: "safe",
		phase:
			failure.tag === "Server" && credentialCodes.has(failure.code) ? "credentials" : "connect",
		detail: failure.message
	})
}

/**
 * A client `connect` resolves to, handed back by `give` if the wait for it was interrupted (a caller's deadline passed)
 * before it arrived, so no client a lease never took is held out of its pool or left open.
 */
const connected = <C>(
	connect: () => Promise<C>,
	give: (client: C) => void
): Effect.Effect<C, Unavailable> =>
	Effect.tryPromise({
		try: (signal) => {
			const pending = connect()
			signal.addEventListener("abort", () => {
				pending.then(give, () => undefined)
			})
			return pending
		},
		catch: connectFailed
	})

/** A lease of a pooled client: released to the pool when clean, destroyed (`release(err)`) otherwise. */
const pooledLease = (pool: Pg.Pool): Effect.Effect<Lease, Unavailable> =>
	Effect.map(
		connected(
			() => pool.connect(),
			(client) => client.release()
		),
		(client) => ({
			connection: connectionOf(pgClientOf(client, backendOf(client)), copyInOf(client)),
			release: (how) =>
				Effect.sync(() =>
					client.release(how === "destroy" ? new Error("grizzle destroyed the client") : false)
				)
		})
	)

/** Asks the server to cancel what `backend` runs, from a fresh connection of `config` (never a pooled one). */
const cancelFrom =
	(config: Pg.ClientConfig) =>
	(backend: number): Effect.Effect<void> =>
		Effect.acquireUseRelease(
			Effect.tryPromise({
				try: () => {
					const client = new Pg.Client(config)
					return client.connect().then(() => client)
				},
				catch: connectFailed
			}),
			(client) =>
				Effect.promise(() =>
					client.query({ text: "SELECT pg_cancel_backend($1)", values: [backend] })
				),
			(client) => Effect.promise(() => client.end())
		).pipe(Effect.catchCause((cause) => Effect.logWarning("CancelRequestFailed", cause)))

/** What a long-lived deployment passes: the login, how to reach the server, and the deployment's id. */
export interface PoolOptions<L extends string> {
	readonly login: Login<L, unknown>
	/** pg's connection settings, without the pool's size, pipeline mode or type parsers, which the runtime sets. */
	readonly connection: Pg.ClientConfig
	readonly deploymentId: string
}

/** A session's state, learned nothing yet. */
const freshState = (): SessionState => ({ facts: { tag: "Unknown" }, leaseRenewedAt: 0 })

const poolsLayer = <L extends string>(
	options: PoolOptions<L>,
	attach: (pool: Pg.Pool) => void,
	background: (work: Effect.Effect<void>) => Effect.Effect<void>
): Layer.Layer<QueryDb<L> | CopyDb<L>> =>
	Layer.effectContext(
		Effect.gen(function* () {
			const { login, connection, deploymentId } = options
			const made = (max: number, pipelined: boolean): Effect.Effect<Pg.Pool, never, Scope.Scope> =>
				Effect.acquireRelease(
					Effect.sync(() => {
						const pool = new Pg.Pool({ ...connection, max, pipeline: pipelined, types: rawTypes })
						attach(pool)
						return pool
					}),
					(pool) => Effect.promise(() => pool.end())
				)
			const queries = yield* made(login.connections, true)
			const loads = yield* made(login.loadConnections, false)
			const transport = (pool: Pg.Pool): Transport => ({
				mode: { tag: "Direct", cancel: cancelFrom(connection) },
				acquire: pooledLease(pool),
				background,
				deploymentId
			})
			const query: Session<L> = { login, transport: transport(queries), state: freshState() }
			const copy: Session<L> = { login, transport: transport(loads), state: freshState() }
			return Context.make(QueryDb(login.name), query).pipe(Context.add(CopyDb(login.name), copy))
		})
	)

/**
 * A long-lived Node process's layer: its login's QueryDb and CopyDb over its own pools; background work as detached
 * fibers.
 */
export const NodeDb = Object.freeze({
	layer: <L extends string>(options: PoolOptions<L>): Layer.Layer<QueryDb<L> | CopyDb<L>> =>
		poolsLayer(
			options,
			() => undefined,
			(work) => work.pipe(Effect.forkDetach, Effect.asVoid)
		)
})

/** What a Vercel deployment passes beside its pool options: `@vercel/functions`' two functions. */
export interface VercelOptions<L extends string> extends PoolOptions<L> {
	readonly attachDatabasePool: (pool: Pg.Pool) => void
	readonly waitUntil: (promise: Promise<unknown>) => void
}

/** Runs `work` past the response through a platform's `waitUntil`. */
const waitingUntil =
	(waitUntil: (promise: Promise<unknown>) => void) =>
	(work: Effect.Effect<void>): Effect.Effect<void> =>
		Effect.sync(() => waitUntil(Effect.runPromise(work)))

/** A Vercel Fluid deployment's layer: NodeDb's pools, each attached, background work by `waitUntil`. */
export const VercelDb = Object.freeze({
	layer: <L extends string>(options: VercelOptions<L>): Layer.Layer<QueryDb<L> | CopyDb<L>> =>
		poolsLayer(options, options.attachDatabasePool, waitingUntil(options.waitUntil))
})

/** A Worker isolate's lasting part: the login, the deployment's id, and what the isolate's session learns once. */
export interface CloudflareIsolate<L extends string> {
	readonly login: Login<L, unknown>
	readonly deploymentId: string
	readonly state: SessionState
}

/** One request's part: the caching-disabled Hyperdrive binding's connection string and the request's `waitUntil`. */
export interface CloudflareRequest {
	readonly connectionString: string
	readonly waitUntil: (promise: Promise<unknown>) => void
}

/** A Worker over Hyperdrive: QueryDb only, a pg.Client per lease. */
export const CloudflareDb = Object.freeze({
	/** The isolate's lasting part, made once at the top of the module. */
	isolate: <L extends string>(login: Login<L, unknown>, deploymentId: string): CloudflareIsolate<L> => ({
		login,
		deploymentId,
		state: freshState()
	}),
	/** One request's layer. */
	layer: <L extends string>(
		isolate: CloudflareIsolate<L>,
		request: CloudflareRequest
	): Layer.Layer<QueryDb<L>> => {
		const acquire: Effect.Effect<Lease, Unavailable> = Effect.map(
			connected(
				() => {
					const client = new Pg.Client({
						connectionString: request.connectionString,
						pipeline: true,
						types: rawTypes
					})
					return client.connect().then(() => client)
				},
				(client) => {
					client.end().catch(() => undefined)
				}
			),
			(client) => ({
				connection: connectionOf(pgClientOf(client, backendOf(client)), copyInOf(client)),
				release: () => Effect.promise(() => client.end())
			})
		)
		const session: Session<L> = {
			login: isolate.login,
			transport: {
				mode: { tag: "Hyperdrive" },
				acquire,
				background: waitingUntil(request.waitUntil),
				deploymentId: isolate.deploymentId
			},
			state: isolate.state
		}
		return Layer.succeed(QueryDb(isolate.login.name), session)
	}
})
