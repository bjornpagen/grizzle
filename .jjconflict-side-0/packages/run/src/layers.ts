/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * The deployments' layers. Each builds the Sessions of the capabilities its deployment has, over node-postgres, every
 * session leased per call from the login's one budget (lessor.ts): opened when a call needs it, handed to a waiting
 * call of the instance or ended when the call ends, so no instance holds a session idle and none takes a share of the
 * login's connections.
 *
 * - NodeDb: a Node process on its Host (lessor.ts): long-lived, or an instance that freezes between requests (a Vercel
 *   Fluid function). QueryDb's sessions run in pipeline mode; CopyDb's, for COPY, out of it.
 *   A login without loads refuses COPY locally.
 * - CloudflareDb: a Worker over a caching-disabled Hyperdrive binding (`nodejs_compat`, pg >= 8.16.3), QueryDb only,
 *   since Hyperdrive serves neither COPY nor replication; background work goes to the request's `ctx.waitUntil`. What
 *   a session learns once (the handshake's facts and the lease) lives in an isolate made once at the top of the module,
 *   so it is learned once per isolate, not per request.
 */
import { Array as Arr, Context, Effect, Layer, type Scope } from "effect"
import * as Pg from "pg"
import { from as copyFrom } from "pg-copy-streams"
import { Unavailable } from "#run/errors.ts"
import { backgroundOf, connectFailed, type Host, type Lessor, lessorOf } from "#run/lessor.ts"
import {
	backendKeyOf,
	type Connection,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	type CopyIn,
	connectionOf,
	failureOf,
	pgClientOf,
	rawTypes,
	StatementFailed
} from "#run/pg.ts"
import type { Login } from "#run/program.ts"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import {
	CopyDb,
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { cancelRequest, type Credential, clientConfigOf, type Reach } from "#run/reach.ts"
import {
	CopyDb,
	HubDb,
	type HubLogin,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	type Lease,
	QueryDb,
	type Session,
	type SessionState,
	type Transport
} from "#run/session.ts"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { SqlToolDb, type SqlToolLogin, type SqlToolSession } from "#run/sql-tool.ts"

/** Any login, as a layer takes it. */

/**
 * COPY on a client out of pipeline mode, through pg-copy-streams: the chunks written into `COPY ... FROM STDIN` in
 * order, waiting for `drain` when the socket's buffer is full, settled when the server has taken the COPY. Every CopyDb
 * session's COPY is this one.
 */
export const copyInOf =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
export interface PoolOptions {
	readonly login: AnyLogin
	/** pg's connection settings, without the pool's size, pipeline mode or type parsers, which the runtime sets. */
	readonly connection: Pg.ClientConfig
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** Ends a client, whatever state it is in, never failing. */
const ended = (client: Pg.Client): void => {
	client.end().catch(() => undefined)
}

/**
 * The lessor of sessions of `config`: each a pg.Client of its own, opened when a call needs one, its BackendKeyData
 * read as it opens (a session that sent none never leases).
 */
const clientsOf = (config: Pg.ClientConfig): Lessor<Pg.Client> =>
	lessorOf({
		open: () => {
			const client = new Pg.Client({ ...config, types: rawTypes })
			return client.connect().then(() => {
				try {
					backendKeyOf(client)
				} catch (cause) {
					ended(client)
					throw cause
				}
				return client
			})
		},
		end: ended
	})

/** The lease of a session of `lessor`: handed on when its call ended cleanly, ended otherwise. */
const leaseOf = (lessor: Lessor<Pg.Client>): Effect.Effect<Lease, Unavailable> =>
	Effect.map(lessor.acquire, (client) => ({
		connection: connectionOf(pgClientOf(client), copyInOf(client)),
		release: (how) =>
			Effect.sync(() => (how === "clean" ? lessor.give(client) : lessor.end(client)))
	}))

/** A transport over `reach`: its sessions leased from `config`'s lessor, each cancelled by CancelRequest. */
const transportOf = (
	reach: Reach,
	config: Pg.ClientConfig,
	host: Host,
	deploymentId: string
): Transport => ({
	mode: { tag: "Direct", cancel: cancelRequest(reach) },
	acquire: leaseOf(clientsOf(config)),
	background: backgroundOf(host),
	deploymentId
})

/** What a deployment passes: the login, where its sessions go and how its role signs in, its host, and its id. */
export interface DbOptions<L extends string> {
	readonly login: Login<L, unknown>
	readonly reach: Reach
	readonly credential: Credential
	readonly host: Host
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly deploymentId: string
}

/** A session's state, learned nothing yet. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
const freshState = (): SessionState => ({ facts: { tag: "Unknown" }, leaseRenewedAt: 0 })

const poolsLayer = (
	options: PoolOptions,
	attach: (pool: Pg.Pool) => void,
	background: (work: Effect.Effect<void>) => Effect.Effect<void>
): Layer.Layer<QueryDb | CopyDb> =>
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
			const query: Session = { login, transport: transport(queries), state: freshState() }
			const copy: Session = { login, transport: transport(loads), state: freshState() }
			return Context.make(QueryDb, query).pipe(Context.add(CopyDb, copy))
		})
	)

/** A long-lived Node process's layer: QueryDb and CopyDb over its own pools; background work as detached fibers. */
export const NodeDb = Object.freeze({
	layer: (options: PoolOptions): Layer.Layer<QueryDb | CopyDb> =>
		poolsLayer(
			options,
			() => undefined,
			(work) => work.pipe(Effect.forkDetach, Effect.asVoid)
		)
})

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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const freshState = (): SessionState => ({ facts: { tag: "Unknown" } })

/** What a watch hub's deployment passes: the hub's login, where its session goes, how it signs in, its host and id. */
export interface HubOptions {
	readonly login: HubLogin
	readonly reach: Reach
	readonly credential: Credential
	readonly host: Host
	readonly deploymentId: string
}

/**
 * What an SQL tool's session is built of: its psql login, where it goes (the server itself: an agent's statement may
 * set what outlives its transaction, which a transaction pooler would lend to another client), how it signs in, the
 * deployment's host and id.
 */
export interface SqlToolOptions {
	readonly login: SqlToolLogin
	readonly reach: Reach
	readonly credential: Credential
	readonly host: Host
	readonly deploymentId: string
}

/** An SQL tool's session (NodeDb.sqlTool). */
const sqlToolSession = (options: SqlToolOptions): SqlToolSession => {
	const config = clientConfigOf(options.reach, options.credential, options.login.name)
	return {
		login: options.login,
		transport: transportOf(
			options.reach,
			{ ...config, pipeline: true },
			options.host,
			options.deploymentId
		)
	}
}

/** A Node process's layers, on its host. */
export const NodeDb = Object.freeze({
	/** QueryDb (sessions in pipeline mode) and CopyDb (out of it, for COPY), sharing what they learn once. */
	layer: <L extends string>(options: DbOptions<L>): Layer.Layer<QueryDb<L> | CopyDb<L>> => {
		const { login, reach, credential, host, deploymentId } = options
		const config = clientConfigOf(reach, credential, login.name)
		const query: Session = {
			login,
			transport: transportOf(reach, { ...config, pipeline: true }, host, deploymentId),
			state: freshState()
		}
		const copy: Session = {
			login,
			transport:
				login.loadConnections === 0
					? {
							...query.transport,
							acquire: Effect.fail(
								new Unavailable({
									retry: "safe",
									phase: "connect",
									detail: "the login declares no load connections"
								})
							)
						}
					: transportOf(reach, { ...config, pipeline: false }, host, deploymentId),
			state: freshState()
		}
		return Layer.succeedContext(
			Context.make(QueryDb.of(login.name), query).pipe(Context.add(CopyDb.of(login.name), copy))
		)
	},
	/** A watch hub's layer: HubDb, its sessions in pipeline mode. */
	hub: (options: HubOptions): Layer.Layer<HubDb> => {
		const config = clientConfigOf(options.reach, options.credential, options.login.name)
		return Layer.succeed(HubDb, {
			login: options.login,
			transport: transportOf(
				options.reach,
				{ ...config, pipeline: true },
				options.host,
				options.deploymentId
			)
		})
	},
	/** The SQL tools' sessions, one per psql login, by the login's name. */
	sqlTools: (options: ReadonlyArray<SqlToolOptions>): Layer.Layer<SqlToolDb> =>
		Layer.succeed(SqlToolDb, {
			sessions: new Map(
				Arr.map(Arr.map(options, sqlToolSession), (s) => [s.login.name, s] as const)
			)
		}),
	/** One SQL tool's session. */
	sqlTool: (options: SqlToolOptions): SqlToolSession => sqlToolSession(options)
})

/** A Worker isolate's lasting part: the login, the deployment's id, and what the isolate's session learns once. */
export interface CloudflareIsolate<L extends string> {
	readonly login: Login<L, unknown>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly deploymentId: string
	readonly state: SessionState
}

/** One request's part: the caching-disabled Hyperdrive binding's connection string and the request's `waitUntil`. */
export interface CloudflareRequest {
	readonly connectionString: string
	readonly waitUntil: (promise: Promise<unknown>) => void
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** A Worker over Hyperdrive: QueryDb only, a pg.Client per lease. */
export const CloudflareDb = Object.freeze({
	/** The isolate's lasting part, made once at the top of the module. */
	isolate: (login: AnyLogin, deploymentId: string): CloudflareIsolate => ({
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * A Worker over Hyperdrive: QueryDb only, each call's session a pg.Client of its own over the binding, leased from the
 * login's budget like any other (an isolate freezes between requests, so it keeps none).
 */
export const CloudflareDb = Object.freeze({
	/** The isolate's lasting part, made once at the top of the module. */
	isolate: <L extends string>(
		login: Login<L, unknown>,
		deploymentId: string
	): CloudflareIsolate<L> => ({
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		login,
		deploymentId,
		state: freshState()
	}),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	/** One request's session of the isolate's login (QueryDb's service). */
	session: <L extends string>(isolate: CloudflareIsolate<L>, request: CloudflareRequest): Session => ({
		login: isolate.login,
		transport: {
			mode: { tag: "Hyperdrive" },
			acquire: leaseOf(clientsOf({ connectionString: request.connectionString, pipeline: true })),
			background: backgroundOf({ tag: "Freezable", waitUntil: request.waitUntil }),
			deploymentId: isolate.deploymentId
		},
		state: isolate.state
	}),
	/** One request's layer. */
	layer: <L extends string>(
		isolate: CloudflareIsolate<L>,
		request: CloudflareRequest
	): Layer.Layer<QueryDb<L>> =>
		Layer.succeed(QueryDb.of(isolate.login.name), CloudflareDb.session(isolate, request))
})

/**
 * The deploy verbs' connection (`grizzle migrate`): one client out of pipeline mode, opened from the process's
 * PostgreSQL environment (PGHOST, PGDATABASE, ...) and ended with its scope, as a Connection, so a migration's
 * statements and the SQLSTATE of each failure pass through the runtime's one contact with node-postgres (pg.ts).
 */
export const adminConnection: Effect.Effect<Connection, Unavailable, Scope.Scope> = Effect.map(
	Effect.acquireRelease(
		Effect.tryPromise({
			try: () => {
				const client = new Pg.Client({ types: rawTypes })
				return client.connect().then(() => client)
			},
			catch: connectFailed
		}),
		(client) => Effect.promise(() => client.end())
	),
	(client) => connectionOf(pgClientOf(client), copyInOf(client))
)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
