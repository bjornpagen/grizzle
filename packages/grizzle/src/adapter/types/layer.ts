import type { Effect, Layer, Redacted, Result } from "effect"
import type { Token } from "#adapter/db/token.ts"
import type { CredentialFailure } from "#adapter/errors/credential.ts"
import type { OpenError } from "#adapter/errors/execution.ts"
import type { TokenRefused, VerifierUnavailable } from "#adapter/errors/failures.ts"
import type { AttachedPool, PgDriver, PgSocket, PgWebSocket } from "#adapter/types/driver.ts"
import type { ShapeOf } from "#compiler/live/index.ts"
import type {
	AnyLogin,
	AnyMcpLogin,
	AnyLoginRole,
	Built,
	CompileError,
	Invariant,
	LoginReadsToken,
	LoginWorkloadsOf,
	McpLogin,
	Phantom,
	ProgramsOf,
	Refusal,
	RolesOf,
	RoleSpace,
	phantom
} from "#compiler/plan/common.ts"
import type { Workload } from "#compiler/plan/common.ts"
import type { ServedFile } from "#compiler/plan/serve.ts"

/**
 * The connection layer. Types only: packages/grizzle/src/adapter implements DbLayer. A platform's credentials (an RDS IAM token, a
 * secret manager's lookup) are the caller's, through its transport's `credential` (RoleSecret): grizzle names no platform's
 * SDK.
 *
 * A layer is built for one login: one credential and one pool, which serves every role of the login, and the login's
 * workloads as its served file holds them, loaded once. Db.open(Web.roles.member) requires DbLayer<role, "transaction">, and the layer of a login
 * provides DbLayer<R, C> for each of its roles R, C its file's clock (DbLayerOf), so a role of another login, or of a
 * file of the other clock, does not open on it.
 *
 * The Effect service Db.open and Db.openMoved require: a layer that serves the role R over the clock C (ServedClock),
 * invariantly in each, so DbLayer<R, C> provides the requirement DbLayer<R, C> and no other role's, and a layer of a
 * file compiled for one clock serves no Db opened for the other. No runtime value holds the phantom (core/phantom.ts).
 */
export interface DbLayerService<in out R, in out C extends ServedClock> {
	readonly [phantom]: {
		readonly role: R
		readonly clock: C
		readonly serves: (serves: R, clock: C) => void
	}
}

/** What the layer of login L's file of clock C provides: DbLayer<R, C> for every role R of the login. */
export type DbLayerOf<L, C extends ServedClock> =
	RolesOf<L> extends infer R ? (R extends unknown ? DbLayerService<R, C> : never) : never

/**
 * How a connection reaches the server: over the network, verify-full TLS under grizzle's one TLS policy
 * (DirectTlsTransport); over the server's own Unix-domain socket, from a program on the server's machine
 * (UnixSocketTransport); or over a `wss:` WebSocket whose far end splices its bytes to the server's socket
 * (WebSocketTransport), for a runtime that may open no socket of its own. Nothing ever crosses a network in plaintext:
 * a direct connection negotiates nothing less than the policy, and a WebSocket's connection is TLS that its runtime
 * makes, to a far end that authenticates the caller itself.
 */
export type Transport = DirectTlsTransport | UnixSocketTransport | WebSocketTransport

/**
 * A connection over the network: the transport's socket, which `open` makes unconnected and the driver connects to
 * `host` and `port`, then TLS from its first byte, no SSLRequest, under grizzle's one TLS policy, which no setting
 * weakens: the ALPN protocol `postgresql`, which PostgreSQL requires of a direct connection; TLS 1.3 alone; the key
 * exchange X25519MLKEM768 alone, the hybrid of X25519 and ML-KEM-768; the ciphersuites TLS_AES_256_GCM_SHA384 and
 * TLS_CHACHA20_POLY1305_SHA256 alone; and verify-full, the server certificate chained to `ca` and naming `servername`.
 * A server that cannot meet it is refused, the refusal naming what it lacks (TlsRefused). A plain Node caller opens
 * `() => new net.Socket()`; a tunnel connects to its local end and names the server it reaches.
 */
export interface DirectTlsTransport {
	readonly kind: "directTls"
	/**
	 * The host the socket connects to, nonempty: a name or an IP address, never a path (a host starting with /), which
	 * node-postgres reads as a Unix socket's directory, over which PostgreSQL offers no TLS.
	 */
	readonly host: string
	/** The port the socket connects to, an integer from 1 to 65535. */
	readonly port: number
	/** A new, unconnected socket, for each session and for each CancelRequest. */
	readonly open: () => PgSocket
	/** PEM certificates the server certificate must chain to: one text, or a nonempty list of them. */
	readonly ca: string | ReadonlyArray<string>
	/** The name the server certificate must carry, nonempty. */
	readonly servername: string
	/** How the connection signs in once its TLS is up and verified (ConnectionCredential). */
	readonly credential: ConnectionCredential
	/** How the role grizzle signs in as is named in the startup packet's `user` (Routing). */
	readonly routing: Routing
}

/**
 * How a network connection names the role it signs in as in its startup packet's `user`, one of two kinds, each stated:
 *
 * - `direct`: the role's own name, as a server reached with no router in front of it reads it;
 * - `branch`: `<role>.<branch>`, for a router that picks the server a connection reaches by its startup user and strips
 *   the suffix before the server reads it, as PlanetScale's PostgreSQL routes a connection to the branch whose id
 *   `branch` is (https://planetscale.com/docs/postgres/connecting/roles: "the user `matt.nk35mx55qq` routes to the
 *   PlanetScale database with branch id `nk35mx55qq`"). `branch` is lowercase ASCII letters and digits, nonempty, the
 *   alphabet of PlanetScale's branch ids, so the suffix is the one after the role's last period.
 *
 * Only the startup packet's `user` reads it. The server signs the session in as the role, its current_user and
 * session_user the role's own name, so every name grizzle compares with the server's (migrate's read of current_user,
 * drift's of the logins, the sign-in facts) is the role's, and so is the one the connection's secret (RoleSecret) is
 * called with. A Unix socket or a WebSocket reaches its server with no router between, so it states none.
 */
export type Routing =
	| { readonly kind: "direct" }
	| { readonly kind: "branch"; readonly branch: string }

/**
 * How a connection over the network signs in once its TLS is up and verified, one of two kinds, each holding its own
 * secret (RoleSecret): `password`, by whatever password method the server asks for; or `bearer`, an OAuth bearer
 * token, by SASL OAUTHBEARER (RFC 7628) and nothing else. A bearer token is sent only over a connection that met the
 * TLS policy, only in the OAUTHBEARER exchange: a server that asks for a password, offers SASL without OAUTHBEARER or
 * answers the exchange out of turn is refused, and nothing falls back to another mechanism. A connection over a Unix
 * socket or a WebSocket holds no credential: its transport has none to hold.
 */
export type ConnectionCredential =
	| { readonly kind: "password"; readonly password: RoleSecret }
	| { readonly kind: "bearer"; readonly token: RoleSecret }

/**
 * A connection over the server's Unix-domain socket, for a program on the server's own machine: the socket file
 * `<directory>/.s.PGSQL.<port>`, as PostgreSQL names it from its unix_socket_directories and its port. grizzle opens
 * the socket itself. The connection crosses no network, so it sends no SSLRequest and has no TLS, which PostgreSQL
 * offers over no Unix socket; and it carries no password: the kernel tells the server which operating-system account
 * is calling, and pg_hba.conf's `local` line authenticates it by that account (`peer`, the account mapped to the login
 * role by pg_ident.conf). The kernel bounds the socket file's path (its sun_path: 108 bytes on Linux and 104 on macOS,
 * a terminating NUL among them): a longer path is no address, and each connection to it fails with the socket's
 * EINVAL (SocketFailed).
 */
export interface UnixSocketTransport {
	readonly kind: "unixSocket"
	/** The directory the server's socket is in, one of its unix_socket_directories: an absolute path, no NUL in it. */
	readonly directory: string
	/** The server's port, which names its socket file: an integer from 1 to 65535. */
	readonly port: number
}

/**
 * A connection over a WebSocket, for a runtime that opens no socket of its own (a Cloudflare Worker): `open` makes a new
 * WebSocket to `url`, a `wss:` URL, for each session and for each CancelRequest, and the WebSocket's far end splices
 * the bytes of each binary message, both ways, to the server's socket, knowing nothing of the protocol. Each message
 * grizzle sends carries what it writes at once, and each message it receives is bytes of the server's stream, so a
 * text message is no message of the connection, and ends it.
 *
 * The connection's TLS is the WebSocket's own, which its runtime makes and grizzle neither configures nor verifies, so
 * grizzle's TLS policy is no part of it, and PostgreSQL's own TLS is not negotiated inside it: the splice reaches the
 * server's Unix socket, over which PostgreSQL offers none. The connection carries no password. Its far end is the
 * authenticator: it admits the caller by its own means (a secret in the WebSocket's upgrade, which `open` sends),
 * holds the startup to the role it admitted, and the server signs the session in by the far end's operating-system
 * account, which pg_ident.conf maps to that role (`peer`), as over a Unix socket. A server that asks for a password
 * anyway is refused, PasswordAsked, and nothing is sent in answer. The far end carries the session's statements and
 * rows and stands for the server: the transport is for a far end the caller trusts with both.
 */
export interface WebSocketTransport {
	readonly kind: "webSocket"
	/** The WebSocket's URL: `wss:`, holding no user name, password or fragment. */
	readonly url: string
	/** A new WebSocket to `url`, unopened until the runtime opens it: `(url) => new WebSocket(url)`. */
	readonly open: (url: string) => PgWebSocket
}

/**
 * A connection's secret, its password or its bearer token (ConnectionCredential), a function of the PostgreSQL role
 * grizzle signs in as: grizzle chooses the role (a login's, roleNameOf under the connection's role space, its
 * installation's decoder login's, or the migration role), and calls it with that role's name for each connection
 * attempt, then runs the Effect it returns, so one connection serves every login of an installation, a credential
 * signed per role (an RDS IAM token) or held per role needs no connection per login, and a rotating or short-lived one
 * is fresh at every sign-in and needs no restart. A secret the same for every role ignores its argument:
 * `() => Effect.succeed(secret)`. Its Effect fails with CredentialRefused where its provider refused the role a
 * credential, never retried, and with CredentialUnavailable where its provider could not answer now, retried safely.
 */
export type RoleSecret = (role: string) => Effect.Effect<Redacted.Redacted, CredentialFailure>

/**
 * Where a connection goes and how it authenticates, which a DbLayer's config and the migration connection share: the
 * driver, the transport, which holds the credential a network connection signs in with (DirectTlsTransport
 * credential), the database and its installation's role space. A connection over a Unix socket or a WebSocket holds
 * no credential: the server authenticates the operating-system account the kernel names, or the far end's.
 *
 * It states no timeout: a call's connection attempt ends by the call's deadline, its caller's (adapter/deadline.ts),
 * or earlier at its server's own answer or failure, as the operating system reports an unreachable host (a refused or
 * timed-out TCP connect, a socket file that is not there, SocketFailed with its code) and as PostgreSQL ends a startup
 * it does not finish (its authentication_timeout).
 */
export interface DbConnection {
	/** node-postgres, as the caller imports it (`import pg from "pg"`): grizzle imports no driver itself. */
	readonly driver: PgDriver
	readonly transport: Transport
	readonly database: string
	/**
	 * The installation's role space (core/identity.ts RoleSpace), which roleNameOf names its roles in: `{ kind: "stems"
	 * }`, each login's and role's PostgreSQL role the name `grizzle generate` committed, an installation alone on its
	 * cluster; or `{ kind: "prefixed", prefix }`, each `<prefix>__<role>`, so two installations of one schema share a
	 * cluster, each in its own database under its own prefix. The prefix is used verbatim, as rolePrefixOf parses it
	 * (words of lowercase letters and digits joined by single underscores, led by a letter, leading no role with `pg_`,
	 * within maxRolePrefixBytes), and the layer and the command line parse it again for a JavaScript caller.
	 */
	readonly roleSpace: RoleSpace
}

/**
 * The session pool a DbLayer builds for its login. Its most sessions is no number of the caller's: it is derived from the
 * login's `connections`, the CONNECTION LIMIT its served file carries, and the pool's kind (pool/served.ts
 * sessionBounds), so a pool never opens more sessions than its share of what the login admits. A lease waits for a
 * session until the call's deadline, its caller's (adapter/deadline.ts), and no number of grizzle's bounds the wait,
 * which holds nothing past it: its ask withdrawn, a connection it was making cut, its permit back.
 *
 * It is one of two kinds, by `kind`. A `kept` pool (KeptPool) keeps a session, once opened, for the pool's life, the
 * layer's, and closes it only when it fails or the layer's scope closes: a session's cold cost, its connection and the
 * planning of each statement it runs first, is paid once per session, never again after a pause between requests. A
 * `closing` pool (ClosingPool), for a process its platform may freeze between requests (a serverless function's),
 * closes a session idle for its `idleSessionTimeout`, its client while the process runs and its server, by that
 * idle_session_timeout, once the process is frozen, and hands pg's Pool to `attach`, the platform's hook that keeps the
 * process up until none is left open on the server.
 */
export type PoolBounds = KeptPool | ClosingPool

/**
 * A pool that keeps its sessions for its life, in one of `instances` processes of the deployment that hold sessions of
 * the login at once: an integer from 1 to the login's `connections`. Each process's pool opens at most
 * ⌊connections ÷ instances⌋ sessions, so the deployment's processes together never open more than the login admits,
 * and none takes a share another holds for its life. A layer whose `instances` exceeds the login's `connections` is
 * refused at its build (OpenError{stage: "config"}), before any session opens.
 */
export interface KeptPool {
	readonly kind: "kept"
	readonly instances: number
}

/**
 * A pool for a process its platform may freeze between requests (a serverless function's), whose sessions are each
 * closed once idle for `idleSessionTimeout` milliseconds, on both ends of the connection, so no instance holds a
 * session of the login's CONNECTION LIMIT longer than that past its last call, live or frozen:
 *
 * - The server's end. Each session starts with idle_session_timeout at `idleSessionTimeout` among its startup options
 *   (wire/pool.ts startupOf), so its server ends it once it has sat that long outside a transaction with no word from
 *   its client: a frozen instance, which sends nothing and answers nothing, has its session ended by the server on
 *   time. The server's other way of ending a silent session, its TCP keepalive, waits tcp_keepalives_idle plus
 *   tcp_keepalives_count probes tcp_keepalives_interval apart, 7,200 + 9 × 75 = 7,875 s at Linux's defaults (PS-1280
 *   states them), and a server's own idle_session_timeout is 0, none, by default: without the startup option a frozen
 *   instance held its session for over two hours.
 * - The client's end. The session's reap window, which its first lease reads from the server (wire/reap.ts), is the
 *   lesser of that idle_session_timeout and the keepalive's, so at most `idleSessionTimeout`, and pg's Pool is told
 *   it as its idle timeout before the session is released: a running instance closes the session once it has sat
 *   idle that long, or, where the server's timer, which runs from the backend's last answer, a moment before the
 *   client's release, fires first, hears the server's end (FATAL 57P05) and drops the session. Either way the session
 *   is gone that long after the instance's last call. The pool is handed to `attach` once, as it is made and before
 *   any lease, for the platform's hook (Vercel's attachDatabasePool), which on each release keeps the process up for
 *   pg's idle timeout past it, or until a second before its request's deadline where that comes first
 *   (@vercel/functions 3.12.2 db-connections waitUntilIdleTimeout): the running process sees its session closed, and
 *   one frozen first has it ended by its server.
 * - A call after either end. A session silent past its window is probed before anything runs on it, and one its
 *   server ended is replaced by a new one (wire/pool.ts, its header's Reap), so the call runs on a session its server
 *   answered and never meets the end as its own error.
 *
 * Such a platform runs as many instances as its traffic asks and states no most, so no instance count exists to divide
 * the login's `connections` by: each instance's pool holds at most one session, which its concurrent calls take in
 * turn. The login's `connections` therefore serves every instance that made a call within the last
 * `idleSessionTimeout` milliseconds; past that the login's CONNECTION LIMIT, which the server holds across every
 * instance, is the deployment's one bound, and the next instance's first session waits for one of the login's to free
 * (wire/pool.ts), within its call's deadline.
 *
 * `idleSessionTimeout` is the deployment's choice, required, with no default of grizzle's: a longer one spares an
 * instance whose calls come further apart its reconnection and its statements' first plans, and holds each session of
 * the login that much longer past its instance's last call. Its owner sizes it so that the most instances its
 * deployment runs calls on within any `idleSessionTimeout` milliseconds is at most the login's `connections`, and,
 * for the client to close its own session while its platform still runs it, well within its function's longest
 * request (Vercel's maxDuration). It is an integer of milliseconds from 1 to PostgreSQL's most (connection/config.ts
 * mostIdleSessionTimeout); 0, PostgreSQL's "no timeout", is no value of it, since the server would then never end a
 * frozen instance's session.
 */
export interface ClosingPool {
	readonly kind: "closing"
	readonly attach: (pool: AttachedPool) => void
	readonly idleSessionTimeout: number
}

/**
 * Turns a Db's token into the payload its token's contexts are decoded from, once per Db.open: a JWT verifier, for
 * instance. It fails with TokenRefused where its verifier refuses the token, and with VerifierUnavailable where no
 * verifier could judge it now (its service down or unreachable), which a caller may retry: an outage is never read as a
 * refused token. It is handed only a Token, token68 text, which every door parses
 * a token into before verify runs (Db.open's options, an HTTP call's Authorization header), refusing any other text
 * with TokenMalformed; a verify written over any string takes one.
 */
export type Verify = (token: Token) => Effect.Effect<unknown, TokenRefused | VerifierUnavailable>

/** A DbConfig's `verify`, which a login one of whose roles declares a token's context takes (DbConfigShape). */
interface Verifying {
	readonly verify: Verify
}

/**
 * Whose clock a served login's file is compiled to read: `transaction`, the instant each call's transaction began,
 * every file `grizzle generate` writes and compileServed serves; or `moved`, the instant a moved Db states at each call
 * (adapter/db/moved.ts), every file compileServedMoved serves. A login, its roles and its layer are of one clock: Db.open
 * opens a `transaction` role and Db.openMoved a `moved` one, on a layer of that clock, so neither file is the other's
 * Db's (engine ir/clock.ts ClockSource, the compile's).
 */
export type ServedClock = "transaction" | "moved"

/**
 * A role of a served login, reached through it by name, `Ledger.roles.member`: what Db.open takes, or Db.openMoved for a
 * role of a file of a moved clock (C, ServedClock). It names its login's base and the login by their declared names,
 * itself by its name in the login, and its file's clock, the key its layer is provided under and the role the layer
 * serves; R, the role, and P, the programs of the login's workloads a Db of it runs, are a phantom no runtime value
 * holds, so its Db is typed exactly as the login's type states and nothing of the schema is evaluated. Only a served
 * module (servedLogin), compileServed and compileServedMoved build one.
 */
export interface ServedRole<R, P, C extends ServedClock> extends Phantom<{
	readonly role: Invariant<R>
	readonly workload: Invariant<P>
}> {
	readonly kind: "servedRole"
	readonly base: string
	readonly login: string
	readonly role: string
	readonly clock: C
}

/**
 * The installation's decoder login as a served login's file names it: the one login `grizzle migrate` grants
 * REPLICATION, which LiveSource.layer over that served login logs in as, its connection's credential that login's, and
 * whose PostgreSQL role roleNameOf names under the installation's role prefix. `login` is the served login whose file
 * names it, where a refusal of its role is reported; `stem` is the role `grizzle generate` committed, the live source's
 * name, which roleNameOf alone reads. Only a served module (servedLogin) and compileServed build one: the brand no barrel exports keeps a decoder login
 * spelled by hand from roleNameOf, so its name stays the compiler's.
 */
export interface DecoderLogin extends Built {
	readonly kind: "decoderLogin"
	readonly login: string
	readonly stem: string
}

/** The decoder of a login that serves no read: its LiveSource.layer holds no source and reads no credential. */
export interface NoDecoder {
	readonly kind: "none"
}

/**
 * The decoder login a served login's file names: NoDecoder for a login that serves no read, or its installation's
 * DecoderLogin. A served login's type narrows it by its login's (DecoderOf).
 */
export type ServedDecoder = NoDecoder | DecoderLogin

/**
 * The roles of a served login of L by name, each reached through it with the programs its Dbs run, those of its login's
 * workloads over it or a level of it (LoginWorkloadsOf, ProgramsOf), and its file's clock C.
 */
export type ServedRoles<L, C extends ServedClock> = L extends { readonly roles: infer Rs }
	? {
			readonly [K in keyof Rs]: Rs[K] extends AnyLoginRole
				? ServedRole<Rs[K]["role"], ProgramsOf<Rs[K]["role"], LoginWorkloadsOf<Rs[K]>>, C>
				: never
		}
	: never

/**
 * A login's served workload, the file `grizzle generate` committed as `migrations/<schema>/served/<login>.json`, read
 * once by the login's generated served module, `served/<login>.ts`, typed as the login type L it serves: its name, L's, its base's, its roles, the tokens
 * Db.open takes, and the installation's decoder login its file
 * names, compiled for the clock C (ServedClock): a committed file's and compileServed's `transaction`, compileServedMoved's
 * `moved`, whose roles Db.openMoved alone opens. Nothing of it is loaded until DbLayer.make builds the layer over it, and
 * no schema module is evaluated: L is a type alone. Only a served module (servedLogin), compileServed and
 * compileServedMoved build one.
 */
export interface ServedLogin<L, C extends ServedClock> extends Phantom<{
	readonly login: Invariant<L>
}> {
	readonly kind: "servedLogin"
	readonly name: string
	/** The declared name of the level the login is over, as its file names it: its layer's key, with the name. */
	readonly base: string
	/** The clock its file is compiled to read: its layer's key, with the base and the name. */
	readonly clock: C
	readonly roles: ServedRoles<L, C>
	/**
	 * The installation's decoder login as the file names it, none where the login serves no read, typed by what L's type
	 * proves (DecoderOf): `roleNameOf(WebServed.decoder, connection.roleSpace)` for a login that reads, no narrowing.
	 */
	readonly decoder: DecoderOf<L>
	/** The file, read once by servedLogin (served/json.ts servedFile); DbLayer.make loads it. */
	readonly file: ServedFile
}

/** What every DbConfig of the login L states beside its connection: the login's served workload and its pool. */
interface ServedConfig<L> {
	readonly login: ServedLogin<L, ServedClock>
	/** The login's one session pool, which serves every role of the login. */
	readonly pool: PoolBounds
}

/**
 * DbLayer.make's config: a connection for the login L, whose PostgreSQL login role is the one its served file names
 * (roleNameOf), fixed for the connection's lifetime, and the login's served workload, the one thing the layer reads of
 * the login; and its verify (Verifying) exactly when a role of the login declares a token's context (LoginReadsToken),
 * no setting of a login whose roles declare none, since no Db of it reads a token: the layer refuses one there.
 */
export type DbConfigShape<L> =
	LoginReadsToken<L> extends true
		? DbConnection & ServedConfig<L> & Verifying
		: DbConnection & ServedConfig<L>

/**
 * The Effect service of an installation's live source, which every DbLayer of a login of it that serves a read requires
 * (LiveOf): one per process per installation, built by LiveSource.layer, which holds the installation's leader
 * candidacy, its fan-out's listening session and the registry of every live read of the process's layers of it. B, the
 * installation's base schema, is a phantom no runtime value holds, so the source of one installation serves no other's.
 */
export interface LiveSourceService<in out B> {
	readonly [phantom]: { readonly base: B; readonly serves: (serves: B) => void }
}

/** A login's base schema, the installation its live source serves. */
export type LoginBase<L> = L extends { readonly base: infer B } ? B : never

/**
 * What a login's type proves of its live reads, the one decision LiveOf and a served login's decoder (DecoderOf) read:
 * `none`, no member serves one; `some`, a member does; or `may`, the type cannot tell. A member serves a live read
 * unless its answer is a write's (engine live/program.ts ShapeOf), a ChangeSet's, or an answered read's
 * (workload Answered, a clocked member's among them), at its call's instant alone, which registers no watch; every
 * other read needs the live source, a read of closed relations alone too, for the version notice a migration ends its
 * watch with. Exactly a workload that serves one plans a live query program (engine program/workload/compile.ts
 * servesRead), so `grizzle generate` gives a `none` login's served file no live source and a `some` login's the
 * installation's: a login whose reads are all answered, beside its writes, opens with no LiveSource.
 */
type Reads = "none" | "some" | "may"

/** One decision of a union of them: `none` or `some` where every member is, `may` otherwise. */
type Settled<R> = [R] extends ["none"] ? "none" : [R] extends ["some"] ? "some" : "may"

/** The decision of two parts together: `some` where either is, `none` where both are, `may` otherwise. */
type Joined<A, B> = A extends "some"
	? "some"
	: B extends "some"
		? "some"
		: A extends "none"
			? B
			: "may"

/**
 * What a workload's type proves of its live reads (Reads): `none` where no member serves one, `some` where its programs
 * are a record of known keys of which one does, and `may` where they are a record of any keys (AnyWorkload's) or its
 * type is no workload's.
 */
type WorkloadReads<W> =
	W extends Workload<unknown, infer P>
		? [Extract<ShapeOf<P[keyof P]>, "list">] extends [never]
			? "none"
			: string extends keyof P
				? "may"
				: "some"
		: "may"

/**
 * What a login's workloads' type proves of their live reads (Reads): a tuple's, each workload's joined; an array's,
 * `none` where every element is read-free, else `may`, since it may hold none; anything else's, `may`.
 */
type WorkloadsReads<Ws> = Ws extends readonly []
	? "none"
	: Ws extends readonly [infer W, ...infer Rest]
		? Joined<Settled<WorkloadReads<W>>, WorkloadsReads<Rest>>
		: Ws extends ReadonlyArray<infer W>
			? Settled<WorkloadReads<W>> extends "none"
				? "none"
				: "may"
			: "may"

/** What login L's type proves of its live reads (Reads): a login whose type states no workloads may serve one. */
type ReadsOf<L> = Settled<L extends { readonly workload: infer Ws } ? WorkloadsReads<Ws> : "may">

/**
 * What DbLayer.make of login L requires: its installation's live source unless L's type proves its workloads
 * read-free (ReadsOf), whose watches register on it. A login whose type erases its workloads, AnyLogin among them, and
 * a generic L require it: providing a source no layer uses is legal, and leaving out one a layer uses is a type error
 * where the program is run, so the runtime's refusal of a reading login without one (LiveSourceMissing) is unreachable
 * from typed code.
 */
export type LiveOf<L> = [ReadsOf<L>] extends ["none"] ? never : LiveSourceService<LoginBase<L>>

/**
 * The decoder login a served login of L names (ServedLogin decoder), by what L's type proves of its live reads
 * (ReadsOf), the decision LiveOf reads: NoDecoder where L serves none, DecoderLogin where it serves one, so neither
 * names an arm its file cannot hold; ServedDecoder, either, where its type cannot tell (AnyLogin, a generic L).
 */
export type DecoderOf<L> = DecoderByReads[ReadsOf<L>]

/** The decoder a served login names under each decision of its login's type (DecoderOf), one for every Reads. */
interface DecoderByReads extends Readonly<Record<Reads, ServedDecoder>> {
	readonly none: NoDecoder
	readonly some: DecoderLogin
	readonly may: ServedDecoder
}

/**
 * LiveSource.layer's config: the connection of the installation's decoder login, whose transport's credential is that login's
 * credential over the network (over a Unix socket, the account the kernel names is), the one login that reads the
 * installation's replication slot, and a served login of the installation,
 * whose file carries the installation's live source (texts, names and tables) where the login serves a read. The
 * decoder login is the served login's `decoder`, its PostgreSQL role `roleNameOf(login.decoder, connection.roleSpace)`.
 */
export type LiveSourceConfigShape<L> = DbConnection & {
	readonly login: ServedLogin<L, ServedClock>
}

/**
 * LiveSource.layer; packages/grizzle/src/adapter/pool/live.ts implements it. Its config is parsed where it is given,
 * as DbLayer.make's is: one no connection can use fails the layer with OpenError{stage: "config"}. Building the layer
 * connects nothing: the installation's fan-out and this process's candidacy for its leader start at the first watch of
 * any layer it serves, and end with its scope. Over a login that serves no read it holds no source and reads no
 * credential, so generic code may provide it to every layer it builds.
 */
export interface LiveSourceConstructor {
	layer<const L extends AnyLogin>(
		config: LiveSourceConfigShape<NoInfer<L>> & { readonly login: ServedLogin<L, ServedClock> }
	): Layer.Layer<LiveSourceService<LoginBase<L>>, OpenError>
}

/**
 * DbLayer.make; packages/grizzle/src/adapter/public/layer.ts implements it. The config is parsed where it is given: one
 * no connection can use (a driver that is no driver, an empty host or one that is a path, a socket directory that is no
 * absolute path, a port outside 1 to 65535, an empty CA bundle, no servername, a setting of the other transport's, a
 * credential of a kind no network connection signs in with, a pool bound outside its range) fails the layer with
 * OpenError{stage: "config"}, as does a served file of another login than the name its served module was given.
 * Building the layer reads the served file once and rebuilds what runs each of its programs (codecs, readers,
 * decoders, the refusal classifier and the prologue); it compiles nothing and evaluates no schema. L is read off the
 * served login alone, and the rest of the config is checked against it (NoInfer), so a setting left out or mistyped is
 * named where it is, never as a login of another type; C, its file's clock, too, which the layer's service carries
 * (DbLayerOf), so a moved file's layer serves only Db.openMoved.
 */
export interface DbLayerConstructor {
	make<const L extends AnyLogin, const C extends ServedClock>(
		config: DbConfigShape<NoInfer<L>> & { readonly login: ServedLogin<L, C> }
	): Layer.Layer<DbLayerOf<L, C>, OpenError, LiveOf<L>>
}

/**
 * Each login a configuration C lists, read off its type alone: the `logins` of the module its `installations` imports
 * (adapter/types/config.ts Installations), so no schema module is evaluated.
 */
export type ConfiguredLoginOf<C> = C extends {
	readonly installations: () => Promise<infer I>
}
	? I extends { readonly logins: infer Ls extends ReadonlyArray<AnyLogin | AnyMcpLogin> }
		? LoginOfEntry<Ls[number]>
		: never
	: never

/** The login a configuration's entry names: its own, or the login an MCP door serves (mcp(login, declaration)). */
type LoginOfEntry<E> = E extends McpLogin<infer L> ? L : E

/** The login the configuration C lists under the name N (ConfiguredLoginOf). */
export type LoginNamed<C, N extends string> = Extract<ConfiguredLoginOf<C>, { readonly name: N }>

/**
 * servedLogin<C, N>(file, name), building the ServedLogin of the login C lists under the name N from its committed
 * file, of the transaction's clock, as every file `grizzle generate` writes is, or the CompileError the file is refused
 * with: the call each login's generated served module makes
 * (`migrations/<schema>/served/<login>.ts`), the login it gives looked up by its name in the configuration's type
 * (LoginNamed), never asserted.
 */
export type ServedLoginConstructor = <C, const N extends string>(
	file: unknown,
	name: N & ListedLogin<C, N>
) => Result.Result<ServedLogin<LoginNamed<C, N>, "transaction">, CompileError>

/** A name the configuration C lists a login under, or its refusal, at the name (servedLogin). */
type ListedLogin<C, N extends string> = [LoginNamed<C, N>] extends [never]
	? Refusal<"a served module serves a login its configuration lists, by its declared name">
	: unknown
