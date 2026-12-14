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
 *   background work goes to the request's `ctx.waitUntil`. What a session learns once (the handshake's facts and
 *   the lease) lives in an isolate made once at the top of the module, so it is learned once per isolate, not per request.
 */
import { Array as Arr, Context, Effect, Layer, type Scope } from "effect"
import * as Pg from "pg"
import { from as copyFrom } from "pg-copy-streams"
import { Unavailable } from "#run/errors.ts"
import {
	type Connection,
	type CopyIn,
	connectionOf,
	failureOf,
	pgClientOf,
	rawTypes,
	StatementFailed
} from "#run/pg.ts"
import type { Login } from "#run/program.ts"
import {
	type Credential,
	clientConfigOf,
	type PoolShare,
	type Reach,
	SecretUnavailable
} from "#run/reach.ts"
import {
	CopyDb,
	HubDb,
	type HubLogin,
	type Lease,
	QueryDb,
	type Session,
	type SessionState,
	type Transport
} from "#run/session.ts"
import { SqlStateCode } from "#run/sqlstate.ts"
import { SqlToolDb, type SqlToolLogin, type SqlToolSession } from "#run/sql-tool.ts"

/** Any login, as a layer takes it. */
type AnyLogin = Login<string, unknown>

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

/**
 * A connection that did not open: refused for the login's credentials (invalid_password,
 * invalid_authorization_specification) or with no password to send (SecretUnavailable), or not reached.
 */
const connectFailed = (cause: unknown): Unavailable => {
	if (cause instanceof SecretUnavailable) {
		return new Unavailable({
			retry: "safe",
			phase: "credentials",
			detail: `the password of ${cause.role} could not be had: ${cause.detail}`
		})
	}
	const failure = failureOf(cause)
	const credentials =
		failure.tag === "Server" &&
		(failure.code.tag === SqlStateCode.InvalidPassword ||
			failure.code.tag === SqlStateCode.InvalidAuthorizationSpecification)
	return new Unavailable({
		retry: "safe",
		phase: credentials ? "credentials" : "connect",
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

/**
 * What a long-lived deployment passes: the login, where its sessions go and how its role signs in, its instance's share
 * of the login's connections, and the deployment's id.
 */
export interface PoolOptions {
	readonly login: AnyLogin
	readonly reach: Reach
	readonly credential: Credential
	readonly pool: PoolShare
	readonly deploymentId: string
}

/** A session's state, learned nothing yet. */
const freshState = (): SessionState => ({ facts: { tag: "Unknown" } })

const poolsLayer = (
	options: PoolOptions,
	attach: (pool: Pg.Pool) => void,
	background: (work: Effect.Effect<void>) => Effect.Effect<void>
): Layer.Layer<QueryDb | CopyDb> =>
	Layer.effectContext(
		Effect.gen(function* () {
			const { login, reach, credential, pool, deploymentId } = options
			const connection = clientConfigOf(reach, credential, login.name)
			const made = (max: number, pipelined: boolean): Effect.Effect<Pg.Pool, never, Scope.Scope> =>
				Effect.acquireRelease(
					Effect.sync(() => {
						const pool = new Pg.Pool({ ...connection, max, pipeline: pipelined, types: rawTypes })
						attach(pool)
						return pool
					}),
					(pool) => Effect.promise(() => pool.end())
				)
			const queries = yield* made(pool.queries, true)
			const loads = yield* made(pool.loads, false)
			const transport = (pool: Pg.Pool): Transport => ({
				mode: { tag: "Direct", cancel: cancelFrom(connection) },
				acquire: pooledLease(pool),
				background,
				deploymentId
			})
			const query: Session = { login, transport: transport(queries), state: freshState() }
			const copy: Session = { login, transport: transport(loads), state: freshState() }
			return Context.make(QueryDb, query).pipe(Context.add(CopyDb, copy))
		})
	)

/** What a watch hub's deployment passes: the hub's login, where its session goes, how it signs in, the deployment's id. */
export interface HubPoolOptions {
	readonly login: HubLogin
	readonly reach: Reach
	readonly credential: Credential
	readonly deploymentId: string
}

/** What an SQL tool's session is built of: its psql login, where it goes and how it signs in, and the deployment. */
export interface SqlToolPoolOptions {
	readonly login: SqlToolLogin
	/** The most connections its pool opens: the psql login's declared `connections`. */
	readonly connections: number
	readonly reach: Reach
	readonly credential: Credential
	readonly deploymentId: string
}

/** Background work of a long-lived process: a detached fiber. */
const detached = (work: Effect.Effect<void>): Effect.Effect<void> =>
	work.pipe(Effect.forkDetach, Effect.asVoid)

/** A long-lived Node process's layers: QueryDb and CopyDb over its own pools; background work as detached fibers. */
export const NodeDb = Object.freeze({
	layer: (options: PoolOptions): Layer.Layer<QueryDb | CopyDb> =>
		poolsLayer(options, () => undefined, detached),
	/**
	 * A watch hub's layer: HubDb over a pipelined pool of one connection, as a hub's rounds and collections run one
	 * after another.
	 */
	hub: (options: HubPoolOptions): Layer.Layer<HubDb> => {
		const connection = clientConfigOf(options.reach, options.credential, options.login.name)
		return Layer.effect(
			HubDb,
			Effect.acquireRelease(
				Effect.sync(() => new Pg.Pool({ ...connection, max: 1, pipeline: true, types: rawTypes })),
				(pool) => Effect.promise(() => pool.end())
			).pipe(
				Effect.map((pool) => ({
					login: options.login,
					transport: {
						mode: { tag: "Direct", cancel: cancelFrom(connection) },
						acquire: pooledLease(pool),
						background: detached,
						deploymentId: options.deploymentId
					}
				}))
			)
		)
	},
	/**
	 * An MCP endpoint's SQL tool's session (sql-tool.ts): its psql login over a pipelined pool of the login's declared
	 * connections. Every call destroys the session it ran on, so the pool opens one per call.
	 */
	/** The SQL tools' sessions, one per psql login (each NodeDb.sqlTool), by the login's name. */
	sqlTools: (options: ReadonlyArray<SqlToolPoolOptions>): Layer.Layer<SqlToolDb> =>
		Layer.effect(
			SqlToolDb,
			Effect.forEach(options, sqlToolSession).pipe(
				Effect.map((sessions) => ({
					sessions: new Map(Arr.map(sessions, (s) => [s.login.name, s] as const))
				}))
			)
		),
	sqlTool: (options: SqlToolPoolOptions): Effect.Effect<SqlToolSession, never, Scope.Scope> => sqlToolSession(options)
})

/** An SQL tool's session over its own pool (NodeDb.sqlTool). */
const sqlToolSession = (options: SqlToolPoolOptions): Effect.Effect<SqlToolSession, never, Scope.Scope> => {
		const connection = clientConfigOf(options.reach, options.credential, options.login.name)
		return Effect.acquireRelease(
			Effect.sync(() => new Pg.Pool({ ...connection, max: options.connections, pipeline: true, types: rawTypes })),
			(pool) => Effect.promise(() => pool.end())
		).pipe(
			Effect.map((pool) => ({
				login: options.login,
				transport: {
					mode: { tag: "Direct", cancel: cancelFrom(connection) },
					acquire: pooledLease(pool),
					background: detached,
					deploymentId: options.deploymentId
				}
			}))
		)
}

/** What a Vercel deployment passes beside its pool options: `@vercel/functions`' two functions. */
export interface VercelOptions extends PoolOptions {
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
	layer: (options: VercelOptions): Layer.Layer<QueryDb | CopyDb> =>
		poolsLayer(options, options.attachDatabasePool, waitingUntil(options.waitUntil))
})

/** A Worker isolate's lasting part: the login, the deployment's id, and what the isolate's session learns once. */
export interface CloudflareIsolate {
	readonly login: AnyLogin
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
	isolate: (login: AnyLogin, deploymentId: string): CloudflareIsolate => ({
		login,
		deploymentId,
		state: freshState()
	}),
	/** One request's layer. */
	layer: (isolate: CloudflareIsolate, request: CloudflareRequest): Layer.Layer<QueryDb> => {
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
		const session: Session = {
			login: isolate.login,
			transport: {
				mode: { tag: "Hyperdrive" },
				acquire,
				background: waitingUntil(request.waitUntil),
				deploymentId: isolate.deploymentId
			},
			state: isolate.state
		}
		return Layer.succeed(QueryDb, session)
	}
})

/**
 * The deploy verbs' connection (`grizzle migrate`): one client out of pipeline mode, opened from the process's
 * PostgreSQL environment (PGHOST, PGDATABASE, ...) and ended with its scope, as a Connection, so a migration's
 * statements and the SQLSTATE of each failure pass through the runtime's one contact with node-postgres (pg.ts).
 */
export const adminConnection: Effect.Effect<Connection, Unavailable, Scope.Scope> = Effect.map(
	Effect.acquireRelease(
		connected(
			() => {
				const client = new Pg.Client({ types: rawTypes })
				return client.connect().then(() => client)
			},
			(client) => {
				client.end().catch(() => undefined)
			}
		),
		(client) => Effect.promise(() => client.end())
	),
	(client) => connectionOf(pgClientOf(client, backendOf(client)), copyInOf(client))
)
