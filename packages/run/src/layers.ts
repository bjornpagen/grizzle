/**
 * The deployments' layers. Each builds the Sessions of the capabilities its deployment has, over node-postgres, every
 * session leased per call from the login's one budget (lessor.ts): opened when a call needs it, handed to a waiting
 * call of the instance when the call ends, and otherwise governed by the host's `IdlePolicy` (`none` on `Freezable`,
 * holding zero idle sessions; `bounded` on `LongLived`, retaining a small warm LIFO set bounded by count and idle
 * timeout and torn down on scope close).
 *
 * - NodeDb: a Node process on its Host (lessor.ts): long-lived, or an instance that freezes between requests (a Vercel
 *   Fluid function). QueryDb's sessions run in pipeline mode; CopyDb's, for COPY, out of it.
 *   A login without loads refuses COPY locally.
 * - CloudflareDb: a Worker over a caching-disabled Hyperdrive binding (`nodejs_compat`, pg >= 8.16.3), QueryDb only,
 *   since Hyperdrive serves neither COPY nor replication; background work goes to the request's `ctx.waitUntil`. What
 *   a session learns once (the handshake's facts and the lease) lives in an isolate made once at the top of the module,
 *   so it is learned once per isolate, not per request.
 */
import {
	Array as Arr,
	Context,
	Data,
	Effect,
	Layer,
	Number as Num,
	Predicate,
	Record as Rec,
	type Scope,
	String as Str
} from "effect"
import * as Pg from "pg"
import { from as copyFrom } from "pg-copy-streams"
import { Unavailable } from "#run/errors.ts"
import {
	type Acquired,
	backgroundOf,
	connectFailed,
	type Host,
	type IdlePolicy,
	type Lessor,
	lessorOf
} from "#run/lessor.ts"
import {
	backendKeyOf,
	type CopyIn,
	connectionOf,
	failureOf,
	type PgQuery,
	type PgResult,
	type PipelinedConnection,
	pgClientOf,
	pipelinedConnectionOf,
	pooledPgClientOf,
	rawTypes,
	StatementFailed
} from "#run/pg.ts"
import type { Login } from "#run/program.ts"
import {
	cancelRequest,
	type Credential,
	clientConfigOf,
	connectTimeoutMillis,
	type Reach,
	type SocketReach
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
import { SqlToolDb, type SqlToolLogin, type SqlToolSession } from "#run/sql-tool.ts"

/** Any login, as a layer takes it. */

/** The one method `copyInOf` uses on a node-postgres client, kept structural so unit tests pass a fake directly. */
export interface CopySubmitter {
	readonly query: <T extends Pg.Submittable>(queryStream: T) => T
}

/**
 * COPY on a client out of pipeline mode, through pg-copy-streams: the chunks written into `COPY ... FROM STDIN` in
 * order, waiting for `drain` when the socket's buffer is full, settled when the server has taken the COPY. Every
 * CopyDb session's COPY is this one. Listeners attach to the CopyStreamQuery before `client.query` submits it so a
 * dead client emitting `'error'` synchronously can never escape as an uncaught EventEmitter error, and every callback
 * (`pump` on `'drain'`, `close`, and interrupt `destroy`) is guarded so no stream error can exit the process.
 */
export const copyInOf =
	(client: CopySubmitter): CopyIn =>
	(copy, chunks) =>
		Effect.callback<void, StatementFailed>((resume) => {
			let settled = false
			const isSettled = (): boolean => settled
			const stream = copyFrom(copy)
			const fail = (cause: unknown): void => {
				if (settled) {
					return
				}
				settled = true
				resume(Effect.fail(new StatementFailed({ failure: failureOf(cause) })))
			}
			stream.on("error", fail)
			stream.on("finish", () => {
				if (settled) {
					return
				}
				settled = true
				resume(Effect.void)
			})
			stream.on("close", () => {
				fail(new Error("COPY stream closed before finish"))
			})
			try {
				client.query(stream)
			} catch (cause) {
				fail(cause)
				return Effect.void
			}
			if (isSettled()) {
				return Effect.void
			}
			let pending: Iterator<Uint8Array>
			try {
				pending = chunks[Symbol.iterator]()
			} catch (cause) {
				fail(cause)
				return Effect.void
			}
			const pump = (): void => {
				try {
					for (let next = pending.next(); next.done !== true; next = pending.next()) {
						if (settled) {
							return
						}
						if (!stream.write(next.value)) {
							stream.once("drain", pump)
							return
						}
					}
					if (!settled) {
						stream.end()
					}
				} catch (cause) {
					fail(cause)
				}
			}
			pump()
			return Effect.sync(() => {
				const alreadySettled = settled
				settled = true
				if (!alreadySettled && !stream.destroyed) {
					try {
						stream.destroy()
					} catch {
						return
					}
				}
			})
		})

/**
 * Ends a client, whatever state it is in, never failing or throwing synchronously. On a freezable host, registers the
 * closing promise with `waitUntil` so the platform does not freeze the instance before PostgreSQL receives Terminate.
 */
const endOn =
	(host: Host) =>
	(client: Pg.Client): void => {
		let closing: Promise<undefined>
		try {
			closing = client.end().then(
				() => undefined,
				() => undefined
			)
		} catch {
			return
		}
		if (host.tag === "Freezable" || host.tag === "Vercel") {
			host.waitUntil(closing)
		}
	}

/** Force-destroys a node-postgres client's underlying socket stream without throwing. */
const destroyStream = (client: object): void => {
	try {
		const connection: unknown = Reflect.get(client, "connection")
		if (typeof connection === "object" && connection !== null) {
			const stream: unknown = Reflect.get(connection, "stream")
			if (typeof stream === "object" && stream !== null) {
				const destroy: unknown = Reflect.get(stream, "destroy")
				if (typeof destroy === "function") {
					Reflect.apply(destroy, stream, [])
				}
			}
		}
	} catch {
		return
	}
}

/**
 * Force-destroys a client after an error, timeout or interruption: pg's `client.end()` on a pipelined client waits
 * for `drain` while any query is active or queued, which hangs forever after a Silent timeout. Initiating `end()` first
 * marks the client ending, and destroying the underlying stream settles `end()` and releases the socket immediately.
 */
const destroyOn =
	(host: Host) =>
	(client: Pg.Client): void => {
		endOn(host)(client)
		destroyStream(client)
	}

/**
 * Share divisor of a login's declared `connections` that one `LongLived` instance may retain idle: dividing by 16 caps
 * 6 steady-state tasks at 37.5% of the login's connection limit and 12 overlapping tasks during a rolling deploy at
 * 75%, leaving at least 25% of the login's budget free for concurrent bursts.
 *
 * @limitKind derived
 * @owner the runtime's long-lived session lessor (packages/run/src/layers.ts, `idlePolicyOf`)
 * @unit connections per idle slot
 * @scope each `LongLived` `NodeDb` transport (QueryDb or CopyDb) per login per process
 * @guards idle sessions across long-lived tasks exhausting the login's server-wide CONNECTION LIMIT during rolling
 *   deploys (12 overlapping tasks)
 * @derivation 12 overlapping tasks / 16 = 0.75 <= 1, sizing a 40-connection login to 2 idle sessions per task
 *   (6 * 2 = 12, leaving 70% free in steady state and 40% free at deploy peak)
 */
const longLivedIdleBudgetDivisor = 16

/**
 * Upper bound on idle sessions retained per login per `LongLived` instance, even for large connection limits: 4 warm
 * sessions per task cover typical per-task query concurrency without parking excess backend memory across a fleet.
 *
 * @limitKind derived
 * @owner the runtime's long-lived session lessor (packages/run/src/layers.ts, `idlePolicyOf`)
 * @unit idle sessions
 * @scope one `LongLived` `NodeDb` transport (QueryDb or CopyDb) per login per process
 * @guards high-limit logins (100+ connections) parking dozens of idle backends per task across a multi-task fleet
 * @derivation at 6 steady-state tasks (12 during rolling deploy), 4 idle slots per task is 24 (48 at deploy peak)
 *   slots, leaving over half of a 100-connection login free for concurrent calls
 */
const longLivedMaxIdleCeiling = 4

/**
 * Idle eviction window for a clean parked session on a `LongLived` host: under live traffic (4 req/s across 6
 * Fargate tasks = 0.67 req/s/task), the Poisson p99.99 inter-arrival time is ln(10_000) / 0.67 ≈ 13.8 s, so 15 s
 * keeps >99.99% warm session reuse while automatically releasing idle slots back to PostgreSQL within 15 s when a task
 * goes quiet or another instance contends on 53300.
 *
 * @limitKind derived
 * @owner the runtime's long-lived session lessor (packages/run/src/layers.ts, `idlePolicyOf`)
 * @unit milliseconds
 * @scope each clean session parked idle in one `LongLived` `NodeDb` lessor
 * @guards idle sessions on quiet or draining `LongLived` tasks holding server connection slots indefinitely
 * @derivation ceil(ln(10_000) / (4 / 6)) = 14 s -> 15_000 ms (>99.99% warm hit rate under live traffic, bounded
 *   15 s release back to the login's server-wide CONNECTION LIMIT when quiet)
 */
const longLivedIdleMillis = 15_000

/**
 * Maximum concurrent clients one Vercel Fluid instance's `pg.Pool` opens to the transaction pooler (`8`).
 *
 * @limitKind derived
 * @owner the runtime's Vercel Fluid pooled transport (packages/run/src/layers.ts, `vercelPoolTransportOf`)
 * @unit client connections per Fluid instance
 * @scope each `Vercel` `NodeDb` `QueryDb` `pg.Pool` per login per instance
 * @guards fleet-wide Fluid instances exceeding PlanetScale's live PgBouncer `max_client_conn` (`7,600` on `PS_1280_AWS_ARM`)
 * @derivation even at 500 concurrent hot Fluid instances (25x observed peak concurrency), 500 * 8 = 4,000 <= 7,600
 *   (52.6% of `max_client_conn`), while `attachDatabasePool` closes every idle client before Vercel suspends the instance
 */
export const vercelPoolMaxClients = 8

/**
 * Idle eviction window for a clean pooled client on a Vercel Fluid instance (`5_000` ms): paired with
 * `@vercel/functions`'s `attachDatabasePool(pool)`, Vercel holds the instance awake for `idleTimeoutMillis + 100 ms`
 * after release so `pg.Pool` closes every idle client cleanly before suspension while keeping active bursts warm.
 *
 * @limitKind derived
 * @owner the runtime's Vercel Fluid pooled transport (packages/run/src/layers.ts, `vercelPoolTransportOf`)
 * @unit milliseconds
 * @scope `pg.Pool` `idleTimeoutMillis` on a `Vercel` host
 * @guards idle clients surviving past Fluid suspension and leaking PgBouncer client slots while frozen
 * @derivation 5_000 ms (+100 ms Fluid grace) matches Vercel's Fluid pooling guidance and releases idle slots cleanly
 */
export const vercelPoolIdleMillis = 5_000

/** Bounds a Vercel Fluid instance's `pg.Pool` `max` to `clamp(floor(connections), 1, vercelPoolMaxClients)`. */
export const vercelPoolMaxOf = (connections: number): number => {
	const budget = Number.isFinite(connections) ? Math.floor(connections) : 1
	return Num.clamp(budget, { minimum: 1, maximum: vercelPoolMaxClients })
}

/**
 * The idle retention policy for `host` and a login's declared `connections`: `Freezable` always uses `none` (zero idle
 * sessions, zero timers), `Vercel` uses `pg.Pool` in `NodeDb.layer` and `none` for non-pooled direct transports,
 * `LongLived` retains a small bounded LIFO set derived from `connections`, and `LongLivedBounded` retains up to
 * `min(host.maxIdle, floor(connections))` clean sessions (or `none` when `connections` is non-finite or below 1).
 */
export const idlePolicyOf = (host: Host, connections: number): IdlePolicy => {
	switch (host.tag) {
		case "Freezable":
		case "Vercel":
			return { kind: "none" }
		case "LongLived": {
			if (connections <= 0) {
				return { kind: "none" }
			}
			const maxIdle = Num.clamp(Math.floor(connections / longLivedIdleBudgetDivisor), {
				minimum: 1,
				maximum: longLivedMaxIdleCeiling
			})
			return { kind: "bounded", maxIdle, idleMillis: longLivedIdleMillis }
		}
		case "LongLivedBounded": {
			const budget = Number.isFinite(connections) ? Math.floor(connections) : 0
			if (budget < 1) {
				return { kind: "none" }
			}
			return {
				kind: "bounded",
				maxIdle: Math.min(host.maxIdle, budget),
				idleMillis: longLivedIdleMillis
			}
		}
	}
}

/**
 * Whether opening a connection requires PostgreSQL startup `BackendKeyData` (`Backend`, for direct transports that
 * cancel queries with `CancelRequest`) or connects through a transaction pooler such as Cloudflare Hyperdrive that
 * omits `BackendKeyData` (`Pooled`).
 */
type BackendKeyMode = "Backend" | "Pooled"

/**
 * The lessor of sessions of `config`: each a pg.Client of its own, opened when a call needs one. Under `Backend`,
 * its BackendKeyData is read as it opens (a session that sent none never leases); under `Pooled` (Hyperdrive), no
 * BackendKeyData is demanded. Under `policy`, a `LongLived` host may retain clean sessions idle between calls while
 * watching each parked socket for unexpected errors or closure.
 */
const clientsOf = (
	config: Pg.ClientConfig,
	host: Host,
	policy: IdlePolicy,
	keyMode: BackendKeyMode
): Lessor<Pg.Client> => {
	const end = endOn(host)
	const destroy = destroyOn(host)
	const deadClients = new WeakSet<Pg.Client>()
	const isDead = (client: Pg.Client): boolean =>
		deadClients.has(client) ||
		Reflect.get(client, "_ended") === true ||
		Reflect.get(client, "_ending") === true ||
		Reflect.get(client, "_queryable") === false
	return lessorOf(
		{
			open: () => {
				try {
					const client = new Pg.Client({ ...config, types: rawTypes })
					const markDead = (): void => {
						deadClients.add(client)
					}
					client.on("error", markDead)
					client.on("end", markDead)
					return client.connect().then(() => {
						if (keyMode === "Backend") {
							try {
								backendKeyOf(client)
							} catch (cause) {
								destroy(client)
								throw cause
							}
						}
						return client
					})
				} catch (cause) {
					return Promise.reject(Error.isError(cause) ? cause : new Error(String(cause)))
				}
			},
			end,
			destroy,
			watchIdle: (client, onDead) => {
				if (isDead(client)) {
					onDead()
					return () => undefined
				}
				let fired = false
				const dead = (): void => {
					if (fired) {
						return
					}
					fired = true
					client.off("error", dead)
					client.off("end", dead)
					onDead()
				}
				client.on("error", dead)
				client.on("end", dead)
				return () => {
					fired = true
					client.off("error", dead)
					client.off("end", dead)
				}
			}
		},
		policy
	)
}

/** The lease of a session acquired from `lessor`: handed on when its call ended cleanly, destroyed otherwise. */
const leaseFrom = (
	lessor: Lessor<Pg.Client>,
	acquired: Effect.Effect<Acquired<Pg.Client>, Unavailable>,
	keyMode: BackendKeyMode
): Effect.Effect<Lease, Unavailable> =>
	Effect.map(acquired, ({ client, origin }) => ({
		origin,
		connection: connectionOf(
			keyMode === "Backend" ? pgClientOf(client) : pooledPgClientOf(client),
			copyInOf(client)
		),
		release: (how) =>
			Effect.sync(() => (how === "clean" ? lessor.give(client) : lessor.end(client)))
	}))

/**
 * A scoped transport over `reach`: its sessions leased from `config`'s lessor under `policy`, each cancelled by
 * CancelRequest, and every parked idle session ended cleanly when the layer's scope closes.
 */
const scopedTransportOf = (
	reach: Reach,
	config: Pg.ClientConfig,
	host: Host,
	deploymentId: string,
	policy: IdlePolicy
): Effect.Effect<Transport, never, Scope.Scope> =>
	Effect.map(
		Effect.acquireRelease(
			Effect.sync(() => clientsOf(config, host, policy, "Backend")),
			(lessor) => Effect.sync(lessor.closeAll)
		),
		(lessor): Transport => ({
			mode: { tag: "Direct", cancel: cancelRequest(reach) },
			acquire: leaseFrom(lessor, lessor.acquire, "Backend"),
			acquireFresh: leaseFrom(lessor, lessor.acquireFresh, "Backend"),
			background: backgroundOf(host),
			deploymentId
		})
	)

/** What a deployment passes: the login, where its sessions go and how its role signs in, its host, and its id. */
export interface DbOptions<L extends string> {
	readonly login: Login<L, unknown>
	readonly reach: Reach
	readonly credential: Credential
	readonly host: Host
	readonly deploymentId: string
}

/** A session's state, learned nothing yet. */
const freshState = (): SessionState => ({ scope: "Shared", facts: { tag: "Unknown" } })
const freshIsolatedState = (): SessionState => ({ scope: "PerRequest", facts: { tag: "Unknown" } })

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

/** An SQL tool's session (NodeDb.sqlTool): every call destroys its session after ROLLBACK, so none is retained idle. */
const sqlToolSession = (options: SqlToolOptions): SqlToolSession => {
	const config = clientConfigOf(options.reach, options.credential, options.login.name)
	const lessor = clientsOf({ ...config, pipeline: true }, options.host, { kind: "none" }, "Backend")
	return {
		login: options.login,
		transport: {
			mode: { tag: "Direct", cancel: cancelRequest(options.reach) },
			acquire: leaseFrom(lessor, lessor.acquire, "Backend"),
			acquireFresh: leaseFrom(lessor, lessor.acquireFresh, "Backend"),
			background: backgroundOf(options.host),
			deploymentId: options.deploymentId
		}
	}
}

/** Minimal structural `Pg.PoolClient` surface leased by `poolTransportOf` (real `Pg.PoolClient` satisfies it). */
export interface PgPoolClientLike {
	readonly query: (query: PgQuery) => Promise<PgResult | Arr.NonEmptyReadonlyArray<PgResult>>
	readonly release: Pg.PoolClient["release"]
	readonly on: (event: "error", listener: (err: Error) => void) => unknown
}

/** Minimal structural `Pg.Pool` surface leased by `poolTransportOf` (real `Pg.Pool` satisfies it directly). */
export interface PgPoolLike<C extends PgPoolClientLike = PgPoolClientLike> {
	readonly connect: () => Promise<C>
	readonly end: () => Promise<void>
	readonly on: (event: "error", listener: (err: Error) => void) => unknown
}

const releasePooledClient = (client: PgPoolClientLike, how: "clean" | "destroy"): void => {
	if (how === "clean") {
		try {
			client.release()
		} catch {
			return
		}
		return
	}
	try {
		client.release(new Error("grizzle: pooled session destroyed"))
	} catch {
		void 0
	}
	destroyStream(client)
}

/**
 * A scoped pooled transport over a node-postgres `Pool` (Vercel Fluid Compute over a transaction pooler such as
 * PlanetScale `:6432`): registers `pool.on("error")` so idle resets never crash Node, registers one persistent
 * `client.on("error")` per checked-out `PoolClient` (since `pg-pool` removes its idle listener on checkout while
 * `pg` `Client._handleErrorEvent` unconditionally emits `"error"` on socket faults during checkout), calls
 * `host.attachPool(pool)` (`attachDatabasePool` from `@vercel/functions`) once before any checkout, tags first
 * checkout as `Fresh` and subsequent reuses as `Warm`, passes `release(err)` + stream destroy on broken clients,
 * evicts stale `Warm` clients on `acquireFresh` (reads only; writes never call `acquireFresh`), and ends the pool
 * on scope close.
 */
export const poolTransportOf = <C extends PgPoolClientLike, P extends PgPoolLike<C>>(
	pool: P,
	host: {
		readonly waitUntil: (promise: Promise<unknown>) => void
		readonly attachPool: (pool: P) => void
	},
	deploymentId: string,
	maxClients: number
): Effect.Effect<Transport, never, Scope.Scope> =>
	Effect.acquireRelease(
		Effect.sync(() => {
			pool.on("error", () => undefined)
			host.attachPool(pool)
			const seenClients = new WeakSet<C>()
			const connectOnce: Effect.Effect<
				{ readonly client: C; readonly origin: "Fresh" | "Warm" },
				Unavailable
			> = Effect.callback((resume) => {
				let cancelled = false
				pool.connect().then(
					(client) => {
						const isWarm = seenClients.has(client)
						if (!isWarm) {
							seenClients.add(client)
							client.on("error", () => undefined)
						}
						if (cancelled) {
							releasePooledClient(client, "destroy")
							return
						}
						resume(
							Effect.succeed({
								client,
								origin: isWarm ? ("Warm" as const) : ("Fresh" as const)
							})
						)
					},
					(cause: unknown) => {
						if (!cancelled) {
							resume(Effect.fail(connectFailed(cause)))
						}
					}
				)
				return Effect.sync(() => {
					cancelled = true
				})
			})
			const leaseOf = (client: C, origin: "Fresh" | "Warm"): Lease => ({
				origin,
				connection: connectionOf(
					{
						query: (q) => client.query(q),
						key: { tag: "Pooled" }
					},
					() =>
						Effect.fail(
							new StatementFailed({
								failure: { tag: "Lost", message: "transaction pooler serves no COPY" }
							})
						)
				),
				release: (how) => Effect.sync(() => releasePooledClient(client, how))
			})
			const acquire: Effect.Effect<Lease, Unavailable> = Effect.map(
				connectOnce,
				({ client, origin }) => leaseOf(client, origin)
			)
			const evictBound = Math.max(1, Math.floor(maxClients))
			const acquireFresh: Effect.Effect<Lease, Unavailable> = Effect.gen(function* () {
				for (let attempt = 0; attempt <= evictBound; attempt++) {
					const got = yield* connectOnce
					if (got.origin === "Fresh") {
						return leaseOf(got.client, "Fresh")
					}
					releasePooledClient(got.client, "destroy")
				}
				return yield* new Unavailable({
					retry: "safe",
					phase: "connect",
					detail: "could not open a fresh pooled session"
				})
			})
			const transport: Transport = {
				mode: { tag: "Pooled" },
				acquire,
				acquireFresh,
				background: backgroundOf({ tag: "Freezable", waitUntil: host.waitUntil }),
				deploymentId
			}
			return transport
		}),
		() =>
			Effect.sync(() => {
				void pool.end().then(
					() => undefined,
					() => undefined
				)
			})
	)

const vercelPoolTransportOf = (
	config: Pg.ClientConfig,
	host: Extract<Host, { readonly tag: "Vercel" }>,
	deploymentId: string,
	maxClients: number
): Effect.Effect<Transport, never, Scope.Scope> =>
	Effect.suspend(() => {
		const pool = new Pg.Pool({
			...config,
			types: rawTypes,
			max: maxClients,
			min: 0,
			idleTimeoutMillis: vercelPoolIdleMillis,
			allowExitOnIdle: false
		})
		return poolTransportOf(pool, host, deploymentId, maxClients)
	})

/** A Node process's layers, on its host. */
export const NodeDb = Object.freeze({
	/** QueryDb (sessions in pipeline mode) and CopyDb (out of it, for COPY), sharing what they learn once. */
	layer: <L extends string>(options: DbOptions<L>): Layer.Layer<QueryDb<L> | CopyDb<L>> =>
		Layer.effectContext(
			Effect.gen(function* () {
				const { login, reach, credential, host, deploymentId } = options
				const config = clientConfigOf(reach, credential, login.name)
				const state = freshState()
				const isVercel = host.tag === "Vercel"
				const queryTransport = isVercel
					? yield* vercelPoolTransportOf(
							{ ...config, pipeline: true },
							host,
							deploymentId,
							vercelPoolMaxOf(login.connections)
						)
					: yield* scopedTransportOf(
							reach,
							{ ...config, pipeline: true },
							host,
							deploymentId,
							idlePolicyOf(host, login.connections)
						)
				const query: Session = {
					login,
					transport: queryTransport,
					state
				}
				const noLoads = Effect.fail(
					new Unavailable({
						retry: "safe",
						phase: "connect",
						detail: isVercel
							? "transaction pooler serves no COPY"
							: "the login declares no load connections"
					})
				)
				const copyTransport: Transport =
					isVercel || login.loadConnections === 0
						? {
								...query.transport,
								acquire: noLoads,
								acquireFresh: noLoads
							}
						: yield* scopedTransportOf(
								reach,
								{ ...config, pipeline: false },
								host,
								deploymentId,
								idlePolicyOf(host, login.loadConnections)
							)
				const copy: Session = {
					login,
					transport: copyTransport,
					state
				}
				return Context.make(QueryDb.of(login.name), query).pipe(
					Context.add(CopyDb.of(login.name), copy)
				)
			})
		),
	/** A watch hub's layer: HubDb, its sessions in pipeline mode. */
	hub: (options: HubOptions): Layer.Layer<HubDb> =>
		Layer.effect(
			HubDb,
			scopedTransportOf(
				options.reach,
				{
					...clientConfigOf(options.reach, options.credential, options.login.name),
					pipeline: true
				},
				options.host,
				options.deploymentId,
				idlePolicyOf(options.host, 1)
			).pipe(Effect.map((transport) => ({ login: options.login, transport })))
		),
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
	readonly deploymentId: string
	readonly state: SessionState
}

/**
 * Which pooler sits between a Cloudflare Worker and PostgreSQL: `Hyperdrive` (Cloudflare Hyperdrive, which must pass
 * the cold-isolate cache probe proving `--caching-disabled`) or `Pooled` (a direct non-caching transaction pooler such
 * as PlanetScale's port-6432 PgBouncer, which skips the Hyperdrive cache probe).
 */
export type CloudflarePooler = "Hyperdrive" | "Pooled"

/** One request's part: the pooler's connection string, which pooler it reaches, and the request's `waitUntil`. */
export interface CloudflareRequest {
	readonly connectionString: string
	readonly pooler: CloudflarePooler
	readonly waitUntil: (promise: Promise<unknown>) => void
}

/**
 * A Worker over a transaction pooler (`Hyperdrive` or direct `Pooled`): QueryDb only, each call's session a pg.Client
 * of its own, leased from the login's budget like any other (an isolate freezes between requests, so it keeps none).
 */
export const CloudflareDb = Object.freeze({
	/** The isolate's lasting part, made once at the top of the module. */
	isolate: <L extends string>(
		login: Login<L, unknown>,
		deploymentId: string
	): CloudflareIsolate<L> => ({
		login,
		deploymentId,
		state: freshIsolatedState()
	}),
	/** One request's session of the isolate's login (QueryDb's service). */
	session: <L extends string>(
		isolate: CloudflareIsolate<L>,
		request: CloudflareRequest
	): Session => {
		const host: Host = { tag: "Freezable", waitUntil: request.waitUntil }
		const lessor = clientsOf(
			{
				connectionString: request.connectionString,
				pipeline: true,
				connectionTimeoutMillis: connectTimeoutMillis
			},
			host,
			{ kind: "none" },
			"Pooled"
		)
		const acquire = leaseFrom(lessor, lessor.acquireFresh, "Pooled")
		return {
			login: isolate.login,
			transport: {
				mode: { tag: request.pooler },
				acquire,
				acquireFresh: acquire,
				background: backgroundOf(host),
				deploymentId: isolate.deploymentId
			},
			state: isolate.state
		}
	},
	/** One request's layer. */
	layer: <L extends string>(
		isolate: CloudflareIsolate<L>,
		request: CloudflareRequest
	): Layer.Layer<QueryDb<L>> =>
		Layer.succeed(QueryDb.of(isolate.login.name), CloudflareDb.session(isolate, request)),
	/**
	 * One invocation's layer for a write-only den flow (`loadConnections === 0`) on Workers over Hyperdrive: provides
	 * `QueryDb` for queries and writes plus a `CopyDb` that refuses COPY locally, satisfying `den.FlowEnv<L>`. Dies if
	 * the login declares `loadConnections > 0`, since Hyperdrive serves no COPY.
	 */
	flowLayer: <L extends string>(
		isolate: CloudflareIsolate<L>,
		request: CloudflareRequest
	): Layer.Layer<QueryDb<L> | CopyDb<L>> =>
		Layer.effectContext(
			Effect.suspend(() => {
				if (isolate.login.loadConnections > 0) {
					return Effect.die(
						`CloudflareDb.flowLayer: login ${isolate.login.name} declares ${isolate.login.loadConnections} load connections, and Hyperdrive serves no COPY`
					)
				}
				const query = CloudflareDb.session(isolate, request)
				const noCopy = Effect.fail(
					new Unavailable({
						retry: "safe",
						phase: "connect",
						detail: "Hyperdrive serves no COPY"
					})
				)
				const copy: Session = {
					...query,
					transport: {
						...query.transport,
						acquire: noCopy,
						acquireFresh: noCopy
					}
				}
				return Effect.succeed(
					Context.make(QueryDb.of(isolate.login.name), query).pipe(
						Context.add(CopyDb.of(isolate.login.name), copy)
					)
				)
			})
		)
})

/**
 * TLS CA override for an admin connection (`adminConnection`), because node-postgres reads `PGSSLMODE` from the
 * process environment while ignoring `PGSSLROOTCERT`.
 */
export type AdminTls =
	| { readonly tag: "Default" }
	| { readonly tag: "VerifyFull"; readonly ca: string }
	| { readonly tag: "VerifyCa"; readonly ca: string }

/**
 * The admin connection's TLS override service (`Default` unless the entry point read `PGSSLROOTCERT` alongside an
 * encrypted `PGSSLMODE`).
 */
export class AdminTlsConfig extends Context.Reference<AdminTls>(
	"@bjornpagen/grizzle-run/layers/AdminTlsConfig",
	{ defaultValue: (): AdminTls => ({ tag: "Default" }) }
) {}

/**
 * How `adminConnection` configures its node-postgres client: `Env` reads the process's `PG*` environment variables
 * alongside `AdminTlsConfig`, `Url` connects to an explicit PostgreSQL connection string (`--database-url`) alongside
 * `AdminTlsConfig`, while `Explicit` connects over a local Unix-domain socket (`SocketReach`) with `reach.ts`'s
 * `Credential` and `clientConfigOf`, isolated from every `PG*` environment variable and `~/.pgpass`.
 */
export type AdminConnection =
	| { readonly tag: "Env" }
	| { readonly tag: "Url"; readonly connectionString: string }
	| {
			readonly tag: "Explicit"
			readonly reach: SocketReach
			readonly role: string
			readonly credential: Credential
	  }

/**
 * The admin connection's target service (`Env` by default, or `Explicit` for callers that provide connection
 * parameters without mutating `process.env`).
 */
export class AdminConnectionConfig extends Context.Reference<AdminConnection>(
	"@bjornpagen/grizzle-run/layers/AdminConnectionConfig",
	{ defaultValue: (): AdminConnection => ({ tag: "Env" }) }
) {}

/**
 * Outgoing user-space write-buffer threshold for pipelined admin flights (`4 MiB`): normal migration segments stay
 * below it and enqueue synchronously in one uninterrupted burst, while multi-megabyte migrations (such as 5,806-file
 * installs totaling ~60 MiB) pause on `'drain'` once 4 MiB is queued on top of the kernel TCP send buffer so Node's
 * event loop reads incoming `ReadyForQuery` frames full-duplex without deadlocking or buffering the whole payload.
 *
 * @limitKind derived
 * @owner the runtime's pipelined admin connection (packages/run/src/layers.ts, `attachWireMeter`)
 * @unit bytes
 * @scope `stream.writableLength` on a pipelined `meteredAdminConnection` socket
 * @guards unbounded synchronous writes buffering 60+ MiB in Node's `net.Socket` writable queue, while keeping well
 *   above Node's 16 KiB default `writableHighWaterMark` and kernel TCP windows so the pipe never drains to zero
 *   in-flight queries mid-segment
 * @derivation 4 MiB exceeds typical kernel TCP send buffers and 100 ms WAN BDP at 300 Mbps (`3.75 MiB`), keeping
 *   the pipe continuously full across `'drain'` yields while bounding JS buffer memory to O(4 MiB)
 */
export const adminPipelineHighWaterBytes = 4 * 1024 * 1024

/**
 * Whether a pipelined admin socket's outgoing user-space write buffer sits below `adminPipelineHighWaterBytes`
 * (`Ready`) or has reached the high-water mark and should pause on `waitDrain` (`NeedsDrain`).
 */
export type WriteBufferState = "Ready" | "NeedsDrain"

/**
 * One pipelined admin connection with wire round-trip metering, socket corking, write-buffer backpressure, and peak
 * buffered-byte measurement: `connection` submits queries over a `pg.Client` in pipeline mode (exposing no `copyIn`);
 * `roundTrips()` counts every post-startup PostgreSQL wire round trip (each `'Q'` or `'S'` message submitted when zero
 * prior queries are awaiting `'Z'` `ReadyForQuery`, excluding TCP/TLS/startup handshake round trips); `cork()` /
 * `uncork()` coalesce pipelined bursts into contiguous writes even under `TCP_NODELAY`; `writeBuffer()` and
 * `waitDrain` bound outgoing buffer memory near `adminPipelineHighWaterBytes`; `peakBufferedBytes()` reports the
 * highest `stream.writableLength` observed right after wire submissions.
 */
export interface MeteredConnection {
	readonly connection: PipelinedConnection
	readonly roundTrips: () => number
	readonly peakBufferedBytes: () => number
	readonly cork: () => void
	readonly uncork: () => void
	readonly writeBuffer: () => WriteBufferState
	readonly waitDrain: Effect.Effect<void>
}

const isNonNullObject = (value: unknown): value is object =>
	typeof value === "object" && value !== null

const hasPendingQueries = (client: Pg.Client): boolean => {
	const active: unknown = Reflect.get(client, "_activeQuery")
	const sent: unknown = Reflect.get(client, "_sentQueryQueue")
	const queued: unknown = Reflect.get(client, "_queryQueue")
	return (
		active !== null ||
		(Arr.isArray(sent) && sent.length > 0) ||
		(Arr.isArray(queued) && queued.length > 0)
	)
}

/**
 * Hooks the connected `pg.Client`'s wire `Connection` (`query`, `sync`, and `readyForQuery`) to count real post-startup
 * wire round trips (`wireInFlight: 0 -> 1` transitions), track peak outgoing `stream.writableLength`, and expose
 * socket write-buffer backpressure (`writeBuffer` / `waitDrain`). Attaching `prependListener("readyForQuery", ...)`
 * after `connect()` resolves skips startup framing and decrements `wireInFlight` before `pg` dispatches any queued
 * query, so disabling `pipeline: true` immediately surfaces as `N` measured round trips instead of `1`.
 */
const attachWireMeter = (
	client: Pg.Client
): {
	readonly roundTrips: () => number
	readonly peakBufferedBytes: () => number
	readonly cork: () => void
	readonly uncork: () => void
	readonly writeBuffer: () => WriteBufferState
	readonly waitDrain: Effect.Effect<void>
} => {
	let wireInFlight = 0
	let trips = 0
	let peakBuffered = 0
	const streamOf = (): object | null => {
		const connection: unknown = Reflect.get(client, "connection")
		if (!isNonNullObject(connection)) {
			return null
		}
		const stream: unknown = Reflect.get(connection, "stream")
		return isNonNullObject(stream) ? stream : null
	}
	const sampleBuffered = (): void => {
		const stream = streamOf()
		if (stream === null) {
			return
		}
		const len: unknown = Reflect.get(stream, "writableLength")
		if (typeof len === "number" && len > peakBuffered) {
			peakBuffered = len
		}
	}
	const conn: unknown = Reflect.get(client, "connection")
	if (isNonNullObject(conn)) {
		const prepend: unknown = Reflect.get(conn, "prependListener")
		const once: unknown = Reflect.get(conn, "once")
		const on: unknown = Reflect.get(conn, "on")
		const origQuery: unknown = Reflect.get(conn, "query")
		const origSync: unknown = Reflect.get(conn, "sync")
		const recordSend = (): void => {
			if (wireInFlight === 0) {
				trips += 1
			}
			wireInFlight += 1
		}
		const recordReady = (): void => {
			if (wireInFlight > 0) {
				wireInFlight -= 1
			}
		}
		const resetFlight = (): void => {
			wireInFlight = 0
		}
		if (typeof prepend === "function") {
			Reflect.apply(prepend, conn, ["readyForQuery", recordReady])
		}
		if (typeof once === "function") {
			Reflect.apply(once, conn, ["end", resetFlight])
		}
		if (typeof on === "function") {
			Reflect.apply(on, conn, ["error", resetFlight])
		}
		if (typeof origQuery === "function") {
			Reflect.set(conn, "query", (text: unknown): void => {
				recordSend()
				Reflect.apply(origQuery, conn, [text])
				sampleBuffered()
			})
		}
		if (typeof origSync === "function") {
			Reflect.set(conn, "sync", (): void => {
				recordSend()
				Reflect.apply(origSync, conn, [])
				sampleBuffered()
			})
		}
	}
	const writeBuffer = (): WriteBufferState => {
		const stream = streamOf()
		if (stream === null) {
			return "Ready"
		}
		const destroyed: unknown = Reflect.get(stream, "destroyed")
		const writableEnded: unknown = Reflect.get(stream, "writableEnded")
		const writableNeedDrain: unknown = Reflect.get(stream, "writableNeedDrain")
		const writableLength: unknown = Reflect.get(stream, "writableLength")
		return destroyed !== true &&
			writableEnded !== true &&
			writableNeedDrain === true &&
			typeof writableLength === "number" &&
			writableLength >= adminPipelineHighWaterBytes
			? "NeedsDrain"
			: "Ready"
	}
	const waitDrain: Effect.Effect<void> = Effect.callback<void>((resume) => {
		if (writeBuffer() !== "NeedsDrain") {
			resume(Effect.void)
			return
		}
		const stream = streamOf()
		if (stream === null) {
			resume(Effect.void)
			return
		}
		const onceFn: unknown = Reflect.get(stream, "once")
		const offFn: unknown = Reflect.get(stream, "off")
		if (typeof onceFn !== "function" || typeof offFn !== "function") {
			resume(Effect.void)
			return
		}
		const detach = (): void => {
			Reflect.apply(offFn, stream, ["drain", done])
			Reflect.apply(offFn, stream, ["close", done])
			Reflect.apply(offFn, stream, ["error", done])
		}
		const done = (): void => {
			detach()
			resume(Effect.void)
		}
		Reflect.apply(onceFn, stream, ["drain", done])
		Reflect.apply(onceFn, stream, ["close", done])
		Reflect.apply(onceFn, stream, ["error", done])
		return Effect.sync(detach)
	})
	const cork = (): void => {
		const stream = streamOf()
		if (stream === null) {
			return
		}
		const fn: unknown = Reflect.get(stream, "cork")
		if (typeof fn === "function") {
			Reflect.apply(fn, stream, [])
		}
	}
	const uncork = (): void => {
		const stream = streamOf()
		if (stream === null) {
			return
		}
		const fn: unknown = Reflect.get(stream, "uncork")
		if (typeof fn === "function") {
			Reflect.apply(fn, stream, [])
		}
	}
	return {
		roundTrips: () => trips,
		peakBufferedBytes: () => peakBuffered,
		cork,
		uncork,
		writeBuffer,
		waitDrain
	}
}

const adminClientBaseConfig: Pick<
	Pg.ClientConfig,
	"types" | "pipeline" | "connectionTimeoutMillis"
> = {
	types: rawTypes,
	pipeline: true,
	connectionTimeoutMillis: connectTimeoutMillis
}

/**
 * Static misconfiguration or broken driver isolation on an admin connection: retrying cannot repair a malformed
 * configuration, a `Peer` credential challenged for a password, an invalid `PG*` constructor parameter, or an
 * unexpected node-postgres internal shape (`retry: "never"`), so it is never classified as a retry-safe `Unavailable`.
 */
export class AdminConfigError extends Data.TaggedError("AdminConfigError")<{
	readonly retry: "never"
	readonly phase: "connect"
	readonly detail: string
}> {
	override get message(): string {
		return `AdminConfigError (${this.phase}, retry: ${this.retry}): ${this.detail}`
	}
}
const adminEnvClientConfigOf = (tls: AdminTls): Pg.ClientConfig => {
	switch (tls.tag) {
		case "Default":
			return { ...adminClientBaseConfig }
		case "VerifyFull":
			return {
				...adminClientBaseConfig,
				ssl: { ca: tls.ca, rejectUnauthorized: true }
			}
		case "VerifyCa":
			return {
				...adminClientBaseConfig,
				ssl: { ca: tls.ca, rejectUnauthorized: true, checkServerIdentity: () => undefined }
			}
	}
}

const explicitConfigError = (detail: string): AdminConfigError =>
	new AdminConfigError({ retry: "never", phase: "connect", detail })

/**
 * Clears node-postgres's startup-packet `PGOPTIONS` and `PGREPLICATION` fallbacks on an `Explicit` client, failing
 * closed with `AdminConfigError` if node-postgres does not expose `connectionParameters` with own `options` and
 * `replication` properties.
 */
export const stripExplicitEnvDefaults = (client: unknown): Effect.Effect<void, AdminConfigError> =>
	Effect.suspend(() => {
		if (!Predicate.isObject(client)) {
			return Effect.fail(explicitConfigError("node-postgres client is not an object"))
		}
		const params: unknown = Reflect.get(client, "connectionParameters")
		if (
			!Predicate.isObject(params) ||
			!Rec.has(params, "options") ||
			!Rec.has(params, "replication")
		) {
			return Effect.fail(
				explicitConfigError(
					"node-postgres client does not expose connectionParameters.options and connectionParameters.replication"
				)
			)
		}
		Reflect.set(params, "options", undefined)
		Reflect.set(params, "replication", undefined)
		return Effect.void
	})

const configThrowError = (cause: unknown): AdminConfigError =>
	explicitConfigError(Predicate.isError(cause) ? cause.message : String(cause))

/**
 * Builds the un-connected node-postgres client for `conn` and `tls`: `Env` keeps node-postgres's environment
 * resolution with `AdminTlsConfig`, while `Explicit` validates every required `SocketReach` member, builds the
 * client config through `reach.ts`'s `clientConfigOf` plus `adminClientBaseConfig` (preserving `pipeline: true`),
 * pins admin socket defaults (`ssl: false`, `sslnegotiation: "postgres"`, `application_name: "grizzle"`,
 * `client_encoding: "UTF8"`, and a rejecting `Peer` password callback), and clears startup-packet `PGOPTIONS` and
 * `PGREPLICATION` fallbacks. Static mistakes and broken driver isolation fail closed with `AdminConfigError`
 * (`retry: "never"`).
 */
export const adminClientOf = (
	conn: AdminConnection,
	tls: AdminTls
): Effect.Effect<Pg.Client, AdminConfigError> => {
	if (conn.tag === "Env") {
		return Effect.try({
			try: () => new Pg.Client(adminEnvClientConfigOf(tls)),
			catch: configThrowError
		})
	}
	if (conn.tag === "Url") {
		if (conn.connectionString === "") {
			return Effect.fail(
				explicitConfigError("Url admin connection requires a non-empty database URL")
			)
		}
		return Effect.try({
			try: () =>
				new Pg.Client({
					...adminEnvClientConfigOf(tls),
					connectionString: conn.connectionString
				}),
			catch: configThrowError
		})
	}
	if (conn.role === "") {
		return Effect.fail(explicitConfigError("Explicit admin connection requires a non-empty role"))
	}
	if (conn.reach.database === "") {
		return Effect.fail(
			explicitConfigError("Explicit admin connection requires a non-empty database")
		)
	}
	if (!Number.isInteger(conn.reach.port) || conn.reach.port < 1 || conn.reach.port > 65_535) {
		return Effect.fail(
			explicitConfigError("Explicit admin connection requires a port between 1 and 65535")
		)
	}
	if (conn.reach.directory === "" || !Str.startsWith("/")(conn.reach.directory)) {
		return Effect.fail(
			explicitConfigError("Explicit socket admin connection requires an absolute socket directory")
		)
	}
	const config: Pg.ClientConfig = {
		...clientConfigOf(conn.reach, conn.credential, conn.role),
		...adminClientBaseConfig,
		...(conn.credential.tag === "Peer"
			? {
					password: () =>
						Promise.reject(
							explicitConfigError(`Explicit peer admin connection for ${conn.role} has no password`)
						)
				}
			: {}),
		ssl: false,
		sslnegotiation: "postgres",
		application_name: "grizzle",
		client_encoding: "UTF8"
	}
	return Effect.try({
		try: () => new Pg.Client(config),
		catch: configThrowError
	}).pipe(Effect.tap(stripExplicitEnvDefaults))
}

/**
 * The deploy verbs' pipelined connection (`grizzle migrate`): one `pg.Client` in pipeline mode opened from the
 * process's PostgreSQL environment (`PGHOST`, `PGDATABASE`, ...) by default or from `AdminConnectionConfig` when
 * explicitly provided, ended with its scope (destroying the socket immediately if queries are still pending on
 * abnormal close), and carrying post-startup wire round-trip metering, socket corking, and write-buffer backpressure.
 */
export const meteredAdminConnection: Effect.Effect<
	MeteredConnection,
	Unavailable | AdminConfigError,
	Scope.Scope
> = Effect.gen(function* () {
	const conn = yield* AdminConnectionConfig
	const tls = yield* AdminTlsConfig
	const client = yield* Effect.acquireRelease(
		adminClientOf(conn, tls).pipe(
			Effect.flatMap((c) =>
				Effect.tryPromise({
					try: () => {
						c.on("error", () => undefined)
						return c.connect().then(
							() => c,
							(err: unknown) => {
								try {
									destroyOn({ tag: "LongLived" })(c)
								} catch {}
								throw err
							}
						)
					},
					catch: (cause): Unavailable | AdminConfigError =>
						cause instanceof AdminConfigError ? cause : connectFailed(cause)
				})
			)
		),
		(c) =>
			Effect.promise(() => {
				try {
					const ending = c.end().then(
						() => undefined,
						() => undefined
					)
					if (hasPendingQueries(c)) {
						destroyOn({ tag: "LongLived" })(c)
					}
					return ending
				} catch {
					return Promise.resolve(undefined)
				}
			})
	)
	const meter = attachWireMeter(client)
	return {
		connection: pipelinedConnectionOf(pgClientOf(client)),
		roundTrips: meter.roundTrips,
		peakBufferedBytes: meter.peakBufferedBytes,
		cork: meter.cork,
		uncork: meter.uncork,
		writeBuffer: meter.writeBuffer,
		waitDrain: meter.waitDrain
	}
})

/**
 * The deploy verbs' pipelined connection (`grizzle migrate`, `grizzle ready`, `grizzle drain`): one pipelined client
 * opened from the process's PostgreSQL environment (`PGHOST`, `PGDATABASE`, ...) by default or from
 * `AdminConnectionConfig` when explicitly provided, and ended with its scope, as a `PipelinedConnection` (omitting
 * `copyIn`), so a migration's statements and the SQLSTATE of each failure pass through the runtime's one contact with
 * node-postgres (pg.ts).
 */
export const adminConnection: Effect.Effect<
	PipelinedConnection,
	Unavailable | AdminConfigError,
	Scope.Scope
> = Effect.map(meteredAdminConnection, (metered) => metered.connection)
