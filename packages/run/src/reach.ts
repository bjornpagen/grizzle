/**
 * Where a deployment's sessions go and how each signs in, typed so every connection states each choice: the server's
 * Unix-domain socket, a Gate WebSocket over authenticated HTTPS, or a network session under grizzle's TLS policy.
 * On a network session the startup packet names the
 * role (Routing: the role itself, or `<role>.<branch>` for a router that picks a branch by it, as PlanetScale's
 * PostgreSQL does); and the credential the role signs in with. No setting is optional and none weakens the policy: a
 * reach is one of its arms, each holding exactly its own fields. The role is always the login's own name, so no
 * caller names a user.
 */
import { connect as netConnect, type Socket } from "node:net"
import { connect as tlsConnect, createSecureContext } from "node:tls"
import { regex } from "arkregex"
import { Array as Arr, Data, Effect, Redacted, Result } from "effect"
import type * as Pg from "pg"
import { type GateReach, GateStream } from "#run/gate.ts"
import type { BackendKey } from "#run/pg.ts"

/**
 * The one TLS policy of every network connection: TLS 1.3 alone, the key exchange X25519MLKEM768 alone (the hybrid of
 * X25519 and ML-KEM-768, OpenSSL 3.5's), the ciphersuites TLS_AES_256_GCM_SHA384 and TLS_CHACHA20_POLY1305_SHA256
 * alone, and verify-full: the server's certificate chained to the reach's CA and naming its servername. Node reads the
 * version, group and cipher options only when it makes the secure context itself, so the context is made under them and
 * the connection's options restate them.
 */
export const tlsPolicy = {
	minVersion: "TLSv1.3",
	maxVersion: "TLSv1.3",
	ecdhCurve: "X25519MLKEM768",
	ciphers: "TLS_AES_256_GCM_SHA384:TLS_CHACHA20_POLY1305_SHA256"
} as const

/** A router's branch id: lowercase ASCII letters and digits, at least one (PlanetScale's alphabet). */
export interface BranchId {
	readonly tag: "BranchId"
	readonly id: string
}

/** The branch id `text` names, or why it names none. */
export const branchIdOf = (text: string): Result.Result<BranchId, "notLowercaseAlphanumeric"> =>
	regex("^[a-z0-9]+$", "u").test(text)
		? Result.succeed({ tag: "BranchId", id: text })
		: Result.fail("notLowercaseAlphanumeric")

/**
 * How a network connection names its role in the startup packet's `user`: `Direct`, the role's own name; `Branch`,
 * `<role>.<branch>`, which the router strips before the server reads it; `BranchReplica`, `<role>.<branch>|replica`,
 * which routes read-only sessions to a branch's read replica (PlanetScale PostgreSQL). The server signs the session in
 * as the role itself in every case, so every name grizzle compares with the server's is the role's.
 */
export type Routing =
	| { readonly tag: "Direct" }
	| { readonly tag: "Branch"; readonly branch: BranchId }
	| { readonly tag: "BranchReplica"; readonly branch: BranchId }

/** The startup packet's `user` that `routing` names `role` by. */
export const startupUser = (routing: Routing, role: string): string => {
	switch (routing.tag) {
		case "Direct":
			return role
		case "Branch":
			return Arr.join([role, routing.branch.id], ".")
		case "BranchReplica":
			return Arr.join([Arr.join([role, routing.branch.id], "."), "replica"], "|")
	}
}

/**
 * A login role's password could not be had now: the secret's source (a password command, a secret manager) failed for
 * `role`. The session did not open; a retry is safe.
 */
export class SecretUnavailable extends Data.TaggedError("SecretUnavailable")<{
	readonly role: string
	readonly detail: string
}> {}

/**
 * How a session signs in: `Peer`, by the operating-system account the server's socket names (pg_hba.conf's `local`
 * peer or trust line), so it sends no secret; `Password`, by whatever password method the server asks for, the
 * password `secret` gives for the role at each sign-in, so a rotated or per-role password needs no restart. A
 * password the same for every role ignores its argument: `() => Effect.succeed(Redacted.make(password))`.
 */
export type Credential =
	| { readonly tag: "Peer" }
	| {
			readonly tag: "Password"
			readonly secret: (role: string) => Effect.Effect<Redacted.Redacted, SecretUnavailable>
	  }
/** The server's Unix-domain socket `<directory>/.s.PGSQL.<port>` on its own machine: no network, so no TLS. */
export interface SocketReach {
	readonly tag: "Socket"
	readonly directory: string
	readonly port: number
	readonly database: string
}

/**
 * PostgreSQL itself over the network (PlanetScale's direct endpoint, port 5432, its branch named by `routing`): a host
 * and port under the TLS policy, verified against `ca` (PEM texts, at least one) naming `servername`. A session is the
 * server's own, never one a transaction pooler lends: per-call leasing (lessor.ts) already bounds the sessions a
 * freezable host holds, and a pooler's semantics (what a session sets outliving its transaction, prepared statements
 * kept at the protocol level and re-prepared on another session) are what a call would otherwise have to guard
 * against. Its cost, a session open per leased call, is held by test/pg/run/connect-cost.test.ts.
 */
export interface NetworkReach {
	readonly tag: "Network"
	readonly host: string
	readonly port: number
	readonly database: string
	readonly servername: string
	readonly ca: Arr.NonEmptyReadonlyArray<string>
	readonly routing: Routing
}

/** Where sessions go: a socket, an authenticated WebSocket or the server over TLS; every session is the server's own. */
export type Reach = SocketReach | NetworkReach | GateReach

/**
 * Startup timeout for `pg.Client.connect()` (TCP/socket connect, SSLRequest, TLS 1.3 handshake, SCRAM-SHA-256 sign-in,
 * ReadyForQuery): node-postgres defaults `connectionTimeoutMillis` to `0`, which waits until Linux's `tcp_syn_retries`
 * (~127 s) or indefinitely after TCP accept on a stalled proxy.
 *
 * @limitKind provisional
 * @owner the runtime's client configuration (packages/run/src/reach.ts, `clientConfigOf`)
 * @unit milliseconds
 * @scope each `pg.Client.connect()` call on a `Socket` or `Network` reach (and Hyperdrive in `layers.ts`)
 * @guards a blackholed TCP connect or stalled TLS/SCRAM startup hanging `pg.Client.connect()` without bound
 * @measure measure p99.99 remote cold-open duration including single-SYN-loss recovery from ECS to PlanetScale
 *   PostgreSQL 19 (`us-east-1`) and replace with `@limitKind measured`
 * @origin covers one RFC 6298 1 s initial SYN retransmit plus cold TLS 1.3 + SCRAM-SHA-256 open (measured 45-66 ms on
 *   PlanetScale `us-east-1`, 25 ms loopback CPU floor in `test/pg/run/connect-cost.test.ts`)
 * @recorded 2026-12-18
 */
export const connectTimeoutMillis = 3_000

/**
 * Initial idle delay before TCP keepalive probes begin on a `Network` connection: strictly below
 * `longLivedIdleMillis` (`15_000 ms` in `layers.ts`) so probes fire while warm sessions sit parked idle, detecting
 * middlebox or NAT drops before checkout.
 *
 * @limitKind provisional
 * @owner the runtime's network client configuration (packages/run/src/reach.ts, `clientConfigOf`)
 * @unit milliseconds
 * @scope each idle TCP connection opened by `clientConfigOf` before the kernel sends its first keepalive probe
 * @guards silent middlebox or NAT idle drops leaving a parked `LongLived` TCP socket undetected while idle
 *   (node-postgres defaults `keepAlive` to `false`)
 * @measure measure middlebox TCP idle-drop detection latency across AWS ECS -> PlanetScale port 5432 at 3_000, 5_000
 *   and 10_000 ms keepalive delays and replace with `@limitKind measured`
 * @origin one-third of `longLivedIdleMillis` (`15_000 ms`, `packages/run/src/layers.ts`), starting probes well inside
 *   the 15 s warm idle retention window
 * @recorded 2026-12-18
 */
export const keepAliveInitialDelayMillis = 5_000

/**
 * Gate runs PostgreSQL inside a binary WebSocket. The Worker owns HTTPS, and the private socket uses peer
 * authentication. The driver receives no database password and opens no second TLS session inside that socket.
 * Every cancellation upgrades a new connection with the same authentication.
 *
 * node-postgres's settings for a session of `role` over `reach`, signed in by `credential`. Sets a non-zero
 * `connectionTimeoutMillis` on every reach and enables TCP `keepAlive` (`keepAliveInitialDelayMillis` below
 * `longLivedIdleMillis`) on network reaches. Node 26's `net.Socket` API (`setKeepAlive`, `setTimeout`) does not expose
 * Linux's `TCP_USER_TIMEOUT` socket option without native addons, so `connectionTimeoutMillis` bounds startup,
 * `keepAlive` probes idle sockets, and userspace `warmOpeningLivenessMillis` (`run.ts`) detects half-open or
 * blackholed warm sockets in milliseconds regardless of Linux's `tcp_retries2 = 15`.
 */
export const clientConfigOf = (
	reach: Reach,
	credential: Credential,
	role: string
): Pg.ClientConfig => {
	const password =
		credential.tag === "Password"
			? {
					password: () =>
						Effect.runPromise(credential.secret(role).pipe(Effect.map(Redacted.value)))
				}
			: {}
	switch (reach.tag) {
		case "Gate":
			return {
				host: "localhost",
				database: reach.database,
				user: role,
				ssl: false,
				password: () =>
					Promise.reject(
						new SecretUnavailable({ role, detail: "Gate requires peer authentication" })
					),
				stream: () => new GateStream(reach),
				connectionTimeoutMillis: connectTimeoutMillis
			}
		case "Socket":
			return {
				host: reach.directory,
				port: reach.port,
				database: reach.database,
				user: role,
				connectionTimeoutMillis: connectTimeoutMillis,
				...password
			}
		case "Network":
			return {
				host: reach.host,
				port: reach.port,
				database: reach.database,
				user: startupUser(reach.routing, role),
				connectionTimeoutMillis: connectTimeoutMillis,
				keepAlive: true,
				keepAliveInitialDelayMillis,
				...password,
				ssl: {
					...tlsPolicy,
					secureContext: createSecureContext({ ...tlsPolicy, ca: [...reach.ca] }),
					servername: reach.servername,
					rejectUnauthorized: true
				}
			}
	}
}

/** CancelRequest's code (PostgreSQL's protocol, 55.2.8): 1234 in the high 16 bits, 5678 in the low. */
const cancelRequestCode = 80_877_102

/** SSLRequest's code: 1234 in the high 16 bits, 5679 in the low. */
const sslRequestCode = 80_877_103

/** A startup-phase message of two int32s and `words` more: its length, then its code and words, big-endian. */
const startupMessage = (code: number, words: ReadonlyArray<number>): Uint8Array => {
	const bytes = new Uint8Array(8 + 4 * words.length)
	const view = new DataView(bytes.buffer)
	view.setInt32(0, bytes.length)
	view.setInt32(4, code)
	for (const [i, word] of words.entries()) {
		view.setInt32(8 + 4 * i, word)
	}
	return bytes
}

/**
 * Sends the CancelRequest naming `key` to `reach`: on its socket, or on the network inside TLS under the one policy
 * (SSLRequest, then the handshake, then the request), never in the clear. The server answers by closing the
 * connection; it opens no session, so the cancel takes nothing from the login's budget. Every socket/TLS callback is
 * guarded and retains a permanent error listener so no network or TLS fault during cancellation can exit the process.
 */
export const cancelRequest =
	(reach: Reach) =>
	(key: BackendKey): Effect.Effect<void> =>
		Effect.callback<void>((resume) => {
			let settled = false
			const finish = (): void => {
				if (settled) {
					return
				}
				settled = true
				resume(Effect.void)
			}
			const sockets: Array<Socket | GateStream> = []
			const destroyAll = (): void => {
				for (const socket of sockets) {
					try {
						socket.destroy()
					} catch {
						continue
					}
				}
				finish()
			}
			const request = startupMessage(cancelRequestCode, [key.pid, key.secret])
			switch (reach.tag) {
				case "Gate": {
					const stream = new GateStream(reach)
					sockets.push(stream)
					stream.on("error", destroyAll)
					stream.once("close", finish)
					stream.once("connect", () => {
						stream.write(request)
					})
					stream.connect()
					return Effect.sync(destroyAll)
				}
				case "Socket": {
					let socket: Socket
					try {
						socket = netConnect(`${reach.directory}/.s.PGSQL.${reach.port}`, () => {
							try {
								socket.end(request)
							} catch {
								destroyAll()
							}
						})
					} catch {
						finish()
						return Effect.void
					}
					sockets.push(socket)
					socket.on("error", destroyAll)
					socket.once("close", finish)
					return Effect.sync(destroyAll)
				}
				case "Network": {
					let raw: Socket
					try {
						raw = netConnect(reach.port, reach.host, () => {
							try {
								raw.write(startupMessage(sslRequestCode, []))
							} catch {
								destroyAll()
							}
						})
					} catch {
						finish()
						return Effect.void
					}
					sockets.push(raw)
					raw.on("error", destroyAll)
					raw.once("close", finish)
					raw.once("data", (answer) => {
						if (raw.destroyed || answer[0] !== 0x53) {
							destroyAll()
							return
						}
						try {
							const secure = tlsConnect(
								{
									socket: raw,
									...tlsPolicy,
									secureContext: createSecureContext({ ...tlsPolicy, ca: [...reach.ca] }),
									servername: reach.servername,
									rejectUnauthorized: true
								},
								() => {
									try {
										secure.end(request)
									} catch {
										destroyAll()
									}
								}
							)
							sockets.unshift(secure)
							secure.on("error", destroyAll)
							secure.once("close", finish)
						} catch {
							destroyAll()
						}
					})
					return Effect.sync(destroyAll)
				}
			}
		})
