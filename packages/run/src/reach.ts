/**
 * Where a deployment's sessions go and how each signs in, typed so every connection states each choice: the server's
 * Unix-domain socket, or the network under grizzle's one TLS policy; on the network, how the startup packet names the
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
 * `<role>.<branch>`, which the router strips before the server reads it. The server signs the session in as the role
 * itself either way, so every name grizzle compares with the server's is the role's.
 */
export type Routing =
	| { readonly tag: "Direct" }
	| { readonly tag: "Branch"; readonly branch: BranchId }

/** The startup packet's `user` that `routing` names `role` by. */
export const startupUser = (routing: Routing, role: string): string =>
	routing.tag === "Direct" ? role : Arr.join([role, routing.branch.id], ".")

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

/**
 * What a network reach connects to: `Server`, PostgreSQL itself; `TransactionPooler`, a pooler before it in
 * transaction mode (PgBouncer at PlanetScale's port 6432), which lends its client a server session per transaction
 * and keeps those sessions, and their prepared statements, warm for every client. grizzle's call is one transaction
 * that sets only transaction-local settings (set_config(…, true)), takes only transaction-scoped advisory locks,
 * prepares its statements by the protocol (Parse, which PgBouncer tracks and re-prepares on the session it lends when
 * its max_prepared_statements is above 0, PlanetScale's default 200), and cancels by CancelRequest, which the pooler
 * routes, so its calls run through one unchanged. An SQL tool runs an agent's own statements, which may set what
 * outlives a transaction (a session-level advisory lock, a session setting), so its reach is a server (ServerReach).
 */
export type Endpoint = { readonly tag: "Server" } | { readonly tag: "TransactionPooler" }

/** The server's Unix-domain socket `<directory>/.s.PGSQL.<port>` on its own machine: no network, so no TLS. */
export interface SocketReach {
	readonly tag: "Socket"
	readonly directory: string
	readonly port: number
	readonly database: string
}

/**
 * A host and port under the TLS policy, verified against `ca` (PEM texts, at least one) naming `servername`, its role
 * named by `routing`, reaching `endpoint`.
 */
export interface NetworkReach<E extends Endpoint> {
	readonly tag: "Network"
	readonly host: string
	readonly port: number
	readonly database: string
	readonly servername: string
	readonly ca: Arr.NonEmptyReadonlyArray<string>
	readonly routing: Routing
	readonly endpoint: E
}

/** Where sessions go: the server's socket, or the network, to the server or a transaction pooler before it. */
export type Reach = SocketReach | NetworkReach<Endpoint>

/** A reach whose every session is the server's own, so nothing a session sets is lent to another client. */
export type ServerReach = SocketReach | NetworkReach<{ readonly tag: "Server" }>

/** node-postgres's settings for a session of `role` over `reach`, signed in by `credential`. */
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
		case "Socket":
			return {
				host: reach.directory,
				port: reach.port,
				database: reach.database,
				user: role,
				...password
			}
		case "Network":
			return {
				host: reach.host,
				port: reach.port,
				database: reach.database,
				user: startupUser(reach.routing, role),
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
 * (SSLRequest, then the handshake, then the request), never in the clear. The server (or a transaction pooler, which
 * routes it to the session its client holds) answers by closing the connection; it opens no session, so the cancel
 * takes nothing from the login's budget.
 */
export const cancelRequest =
	(reach: Reach) =>
	(key: BackendKey): Effect.Effect<void> =>
		Effect.callback<void>((resume) => {
			const request = startupMessage(cancelRequestCode, [key.pid, key.secret])
			const settle = (socket: Socket): void => {
				socket.on("error", () => socket.destroy())
				socket.once("close", () => resume(Effect.void))
			}
			switch (reach.tag) {
				case "Socket": {
					const socket = netConnect(`${reach.directory}/.s.PGSQL.${reach.port}`, () => {
						socket.end(request)
					})
					settle(socket)
					return Effect.sync(() => socket.destroy())
				}
				case "Network": {
					const raw = netConnect(reach.port, reach.host, () => {
						raw.write(startupMessage(sslRequestCode, []))
					})
					settle(raw)
					raw.once("data", (answer) => {
						if (answer[0] !== 0x53) {
							raw.destroy()
							return
						}
						const secure = tlsConnect(
							{
								socket: raw,
								...tlsPolicy,
								secureContext: createSecureContext({ ...tlsPolicy, ca: [...reach.ca] }),
								servername: reach.servername,
								rejectUnauthorized: true
							},
							() => {
								secure.end(request)
							}
						)
						secure.on("error", () => raw.destroy())
					})
					return Effect.sync(() => raw.destroy())
				}
			}
		})
