import type { ConnectionOptions } from "node:tls"
import type { Brand } from "effect"
import type { ClientBase, Submittable } from "pg"

/**
 * node-postgres as grizzle uses it: the module the caller imports and passes in (DbConnection.driver), so grizzle
 * imports nothing of pg at run time. Types only. Each member is exactly what grizzle reaches of pg 8.23, and a module
 * without one of them, or whose Client has no pipeline mode, is no PgDriver: a pg too old for pipelining is a type
 * error where the config is written, never a flight that silently takes a round trip per statement.
 *
 * - Client: the class grizzle extends for every session (wire/session.ts sessionClient), constructed with the
 *   configuration grizzle states in full (PgClientConfig). Its instances keep `pipeline`, which pg 8.23 added with the
 *   pipeline mode every flight is written in.
 * - Pool: the pool grizzle builds each session pool from (wire/pool.ts makePool), which constructs its clients from
 *   the Client class grizzle derives from this driver's own (PgPoolConfig.Client).
 * - Query: the query class every statement of a flight is submitted as (wire/session.ts submit), with listeners and no
 *   callback, so pg hands over each row as it arrives and keeps none: a pipelined client takes no other submittable.
 * - DatabaseError: the class pg reports an ErrorResponse with, which grizzle tells from its other failures by
 *   `instanceof`.
 */
export interface PgDriver {
	readonly Client: new (config: PgClientConfig) => PgClient
	readonly Pool: new (config: PgPoolConfig) => PgPool
	readonly Query: new (config: PgQueryConfig) => PgQuery
	readonly DatabaseError: abstract new (...args: never) => PgDatabaseError
}

/**
 * One query as grizzle submits it, in array row mode: a served statement under its name, one planned with every
 * parameter NULL and never run (wire/session.ts planQueryClass), a one-shot statement as the unnamed statement on the
 * extended protocol, or a transaction control's simple Query (wire/session.ts).
 */
export type PgQueryConfig =
	| {
			readonly name: string
			readonly text: string
			readonly values: Array<string | Uint8Array>
			readonly rowMode: "array"
	  }
	| {
			readonly name: string
			readonly text: string
			readonly values: Array<null>
			readonly rowMode: "array"
	  }
	| {
			readonly text: string
			readonly values: Array<string | Uint8Array>
			readonly rowMode: "array"
			readonly queryMode: "extended"
	  }
	| { readonly text: string; readonly rowMode: "array" }

/**
 * A query of pg's own class, submitted to a client, reporting what pg 8.23 query.js emits: each row as it arrives, its
 * cells in column order; then its end, with its command tag, at the ReadyForQuery after it; or its error in place of
 * its end, except an error pg raises building the query's Bind (query.js prepare: a parameter it cannot serialize),
 * which it emits without sending the query, then writes a Close and a Sync in its place and emits an end, of no
 * command, at that Sync's ReadyForQuery. A query with a row listener and no callback keeps no row
 * (handleRowDescription's _accumulateRows), so its end's result holds none. The listener's type follows the event as
 * pg's own declaration states it.
 */
export interface PgQuery extends Submittable {
	on<E extends "row" | "error" | "end">(
		event: E,
		listener: E extends "row"
			? (row: ReadonlyArray<unknown>) => void
			: E extends "error"
				? (error: unknown) => void
				: (result: PgCompletion) => void
	): unknown
	/** Drops every listener of `event`, so pg's later emission of it reaches none (EventEmitter removeAllListeners). */
	removeAllListeners(event: "end"): unknown
}

/**
 * The connection pg hands a Submittable's `submit`, whose protocol writers a pipeline's COPY uses (wire/session.ts
 * copyQueryClass): Parse, Bind and Execute as pg 8.23 serializes them, and its stream, the socket its CopyData, CopyDone,
 * CopyFail and Sync are written to.
 */
export type PgSubmitConnection = Parameters<Submittable["submit"]>[0]

/**
 * What Node's TLS upgrades: the `socket` of `tls.connect`, which pg 8.23 hands every session's socket to
 * (lib/connection.js upgradeToSSL), as wire/session.ts hands a CancelRequest's, and which pg's own client configuration
 * takes its `stream` as.
 */
type TlsUpgradable = NonNullable<ConnectionOptions["socket"]>

/**
 * The socket a connection runs over, unconnected: a network transport's, as the caller's transport opens it, which pg
 * connects (`connect(port, host)`, pg 8.23 lib/connection.js), sets no-delay on, refs and unrefs, and upgrades, from its
 * first byte, through `tls.connect({ socket })` (TlsUpgradable), a CancelRequest's connection opened, connected and
 * upgraded the same way (wire/session.ts); or a Unix socket transport's, a `net.Socket` grizzle opens itself, which pg
 * connects by its socket file's path alone (lib/client.js) and never upgrades. A plain Node caller opens
 * `new net.Socket()`.
 */
export interface PgSocket extends TlsUpgradable {
	connect(port: number, host: string): unknown
	setNoDelay(noDelay: boolean): unknown
	setKeepAlive(enable: boolean, initialDelay: number): unknown
	ref(): unknown
	unref(): unknown
}

/**
 * A WebSocket as grizzle uses one (types/layer.ts WebSocketTransport): the standard WebSocket of a runtime, a
 * Cloudflare Worker's or Node's, whose `binaryType` grizzle sets to "arraybuffer" so a binary message's data is an
 * ArrayBuffer, which sends a binary message for each write and closes, and whose events are `open`, each `message`,
 * one `close` with its code and reason, and an `error`, which a close follows.
 */
export interface PgWebSocket {
	binaryType: "arraybuffer" | "blob"
	send(data: Uint8Array): void
	close(): void
	addEventListener(
		type: "open" | "message" | "close" | "error",
		listener: (event: unknown) => void
	): void
}

/**
 * How a session's client meets the wire: in pipeline mode, every session but two, its flights each written at once; or
 * one simple Query at a time, a copying owner's session (wire/session.ts connectCopying), whose COPY is a Submittable
 * of grizzle's own, and the replication connection, the live leader's (wire/session.ts connectReplication), a walsender
 * of its database whose stream is one too, each of which pg 8.23 refuses on a pipelined client ("Custom query classes
 * such as pg-cursor and pg-query-stream are not supported in pipeline mode", lib/client.js).
 */
export type PgWireMode =
	| { readonly pipeline: true }
	| { readonly pipeline: false }
	| { readonly pipeline: false; readonly replication: "database" }

/**
 * The configuration of every session's client, each setting stated, so pg reads none of them from the environment
 * (connection/environment.ts): the destination and login, the password as a function pg calls when the server asks for
 * one, verify-full TLS under the one policy, negotiated directly (`sslnegotiation: "direct"`), over a network transport's
 * socket, or `false` over a Unix socket, which
 * has none and which pg would otherwise read PGSSLMODE for, no connect timeout, its wire mode, text results, and its
 * startup options: a login's pinned ones, an owner's own, and none for a replication connection.
 *
 * `connectionTimeoutMillis` is 0, the one value pg 8.23 sets no timer for (lib/client.js `if
 * (this._connectionTimeoutMillis > 0)`): a connection attempt waits for its server's own answer or failure, never a
 * number of grizzle's or its caller's (types/layer.ts DbConnection).
 */
export type PgClientConfig = PgClientSettings | (PgClientSettings & { readonly options: string })

/**
 * The startup packet's `user`: the name a session's role is sent under, which its transport's routing makes (wire/
 * session.ts startupUserOf), the role's own over a direct one, `<role>.<branch>` over a branch's (types/layer.ts
 * Routing). A brand of its own, which only a client's settings take and only connection/routing.ts mints, so the wire's name
 * is no role's: every name compared with the server's is the role's itself, which the server signs the session in as.
 */
export type StartupUser = string & Brand.Brand<"StartupUser">

/**
 * A client's settings but its startup packet's `options`, which a config states only where it sends one: pg sends no
 * `options` for a config without (pg 8.23 lib/client.js getStartupConf `if (params.options)`).
 */
export type PgClientSettings = PgWireMode & {
	readonly host: string
	readonly port: number
	readonly database: string
	readonly user: StartupUser
	readonly password: () => Promise<string>
	readonly client_encoding: string
	readonly sslnegotiation: "postgres" | "direct"
	readonly types: { readonly getTypeParser: () => (text: string) => string }
	readonly connectionTimeoutMillis: 0
	readonly ssl: ConnectionOptions | false
	readonly stream: () => PgSocket
}

/**
 * A connected client as grizzle reaches it: pg's own client, whose queries and events it uses, with its pipeline mode and
 * its connection. It is pg's ClientBase because pg's Pool takes a client class of it (PgPoolConfig.Client).
 */
export interface PgClient extends ClientBase {
	readonly pipeline: boolean
	readonly connection: PgConnection
	end(callback: () => void): void
}

/** A client of pg's Pool: one it handed over, which goes back to it, or is closed when `close` holds. */
export interface PgPoolClient extends PgClient {
	release(close: boolean): void
}

/**
 * A client's connection: the stream it writes a flight to, corked, and destroys; its `error` event, a failure of the
 * client's own during startup; its `sslconnect`, once pg has upgraded its stream to TLS and the handshake has begun; and its first ReadyForQuery, once the server has answered the startup and
 * sent its BackendKeyData.
 */
interface PgConnection {
	readonly stream: PgStream
	on(event: "error", listener: () => void): unknown
	/** Hears the first of the event, with its message as pg-protocol parsed it: a ReadyForQuery's, none of sslconnect. */
	once(event: "readyForQuery" | "sslconnect", listener: (message: unknown) => void): unknown
	/**
	 * Hears every ReadyForQuery, its message as pg-protocol parsed it, ahead of the client's own handling of it, which
	 * ends the query it answers (wire/session.ts makeSession).
	 */
	prependListener(event: "readyForQuery", listener: (message: unknown) => void): unknown
	/** Fails the startup with `error`, as pg fails one it cannot answer: the client ends the attempt with it. */
	emit(event: "error", error: unknown): boolean
	/**
	 * Hears the server's ErrorResponse, or the connection's end, before the client does: a bearer client refused in its
	 * exchange surfaces the server's error (wire/session.ts bearerClient) ahead of pg's reading of the FATAL after it.
	 */
	prependOnceListener(event: "errorMessage" | "end", listener: () => void): unknown
}

/**
 * The stream of a client's connection: the transport's socket, or the TLS socket over it once upgraded, whose
 * handshake ends with `secureConnect` and whose failures are its `error` events. A write's callback reports how the
 * write ended, an Error when it failed, `destroyed` whether the stream was destroyed, and `readableEnded` whether its
 * read side ended, the server having closed it.
 */
interface PgStream {
	cork(): void
	uncork(): void
	write(chunk: Uint8Array, callback: (error: unknown) => void): unknown
	readonly destroyed: boolean
	readonly readableEnded: boolean
	destroy(): unknown
	once(event: "secureConnect", listener: () => void): unknown
	prependListener(event: "error", listener: (error: unknown) => void): unknown
}

/**
 * What grizzle builds pg's Pool with: its client class, its most sessions (DbConfig.pool), and its idle timeout: 0, pg's
 * own "never", since pg's Pool sets an idle client's timer only when its idleTimeoutMillis is truthy (pg-pool 3.14.0
 * index.js 409, `if (this.options.idleTimeoutMillis && this._isAboveMin())`) and reads one left out as 10,000 (index.js
 * 98), so the 0 is stated. A closing pool sets it to its server's reap window once a lease has read it (PgPool.options).
 */
export interface PgPoolConfig {
	readonly Client: new () => PgClient
	readonly max: number
	readonly idleTimeoutMillis: number
}

/**
 * pg's Pool as a closing pool hands it to its platform's hook (types/layer.ts ClosingPool `attach`): its idle timeout,
 * its server's reap window once a lease has read it (wire/pool.ts), and its `release` event, which pg emits at each release of a client with the error
 * it was released with, if any, and the client (pg-pool 3.14.0 index.js `this.emit('release', err, client)`). Vercel's attachDatabasePool reads exactly these of a pg Pool, and wraps
 * the pool's `connect` to learn which request leased each client, which grizzle's leases then call through.
 */
export interface AttachedPool {
	readonly options: { readonly idleTimeoutMillis: number | null }
	on(event: "release", listener: (error: unknown, client: object) => void): unknown
}

/**
 * pg's Pool as grizzle reaches it: asked for a client, ended without awaiting, its counts, its `error` event, and, for
 * a closing pool's platform hook (AttachedPool), the options it was built with and its `release` event,
 * which pg emits with the error a client was released with, if any, and the client, as it emits `error` (pg-pool 3.14.0
 * index.js).
 */
export interface PgPool extends AttachedPool {
	/**
	 * The options pg's Pool was built with, which it reads again at each release: the idle timeout a released client is
	 * closed after, where it is not 0 (pg-pool 3.14.0 index.js 409, `if (this.options.idleTimeoutMillis && ...)`), so a
	 * closing pool sets it to its server's reap window once it has read it.
	 */
	options: { idleTimeoutMillis: number | null }
	readonly ending: boolean
	readonly totalCount: number
	readonly idleCount: number
	readonly waitingCount: number
	/**
	 * Asks for a client: pg answers the error alone where it made none (pg-pool 3.14.0 index.js `cb(err, undefined,
	 * NOOP)`), else no error and the client.
	 */
	connect(callback: (...answer: PoolAnswer) => void): void
	end(callback: () => void): void
	/** pg's events of a client: an idle client's error, and each release, each with the client it is of. */
	on(event: "error" | "release", listener: (error: unknown, client: PgPoolClient) => void): unknown
}

/** What pg's Pool answers an ask for a client with (PgPool.connect): the error alone, or no error and the client. */
export type PoolAnswer = readonly [error: unknown] | readonly [error: unknown, client: PgPoolClient]

/**
 * pg's report of an ErrorResponse: the server's fields grizzle keeps (wire/failure.ts serverFailure), each a string
 * where the server gave it and none where it did not, read as the foreign values they are by that one reader.
 */
export interface PgDatabaseError extends Error {
	readonly code: unknown
	readonly severity: unknown
	readonly routine: unknown
	readonly detail: unknown
	readonly hint: unknown
	readonly schema: unknown
	readonly table: unknown
	readonly column: unknown
	readonly dataType: unknown
	readonly constraint: unknown
}

/** What pg reports at a query's end: its command tag. */
export interface PgCompletion {
	readonly command: string
}
