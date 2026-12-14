/** What the properties of direct-tls.test.ts read: a PostgreSQL in memory behind direct TLS, its profiles and its sign-ins. */

import { Buffer } from "node:buffer"
import { createServer, type Server, Socket } from "node:net"
import type { TLSSocket } from "node:tls"
import { Array as Arr, Effect, Option, type Scope, String as Str } from "effect"
import type { PolicyLack } from "#adapter/errors/failures.ts"
import type { PgSocket } from "#adapter/types/driver.ts"
import {
	type Link,
	memoryEndpointUnder,
	memoryTransport,
	policyServer,
	type ServerProfile,
	type TlsEndpoint,
	tlsMaterial
} from "#test/support/memory-tls.ts"
import {
	authenticationOk,
	frame,
	int32,
	readyForQuery,
	syncAnswer
} from "#test/unit/adapter/pool.fixtures.ts"

/**
 * The servers the TLS policy meets: one that meets it, and one that lacks each of its parts in turn, each with what the
 * refusal must name it lacks (failures.ts PolicyLack), none for the one that meets it.
 */
/** What a refusal names the server lacks: `lack`, as the profile table states it. */
const lacking = (lack: PolicyLack): Option.Option<PolicyLack> => Option.some(lack)

/** That the server lacks nothing. */
const meets: Option.Option<PolicyLack> = Option.none()

export const profiles = {
	"meets the policy": { profile: policyServer, lacks: meets },
	"TLS 1.2 alone": {
		profile: {
			...policyServer,
			minVersion: "TLSv1.2",
			maxVersion: "TLSv1.2",
			ecdhCurve: "X25519:P-256",
			ciphers: "ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384"
		},
		lacks: lacking("tls13")
	},
	"X25519 alone": {
		profile: { ...policyServer, ecdhCurve: "X25519" },
		lacks: lacking("keyExchangeOrCiphersuite")
	},
	"TLS_AES_128_GCM_SHA256 alone": {
		profile: { ...policyServer, ciphers: "TLS_AES_128_GCM_SHA256" },
		lacks: lacking("keyExchangeOrCiphersuite")
	},
	"no ALPN selected": { profile: { ...policyServer, alpn: [] }, lacks: lacking("alpn") },
	"another ALPN protocol": {
		profile: { ...policyServer, alpn: ["http/1.1"] },
		lacks: lacking("alpn")
	}
} as const satisfies Record<
	string,
	{ readonly profile: ServerProfile; readonly lacks: Option.Option<PolicyLack> }
>

export type ProfileName = keyof typeof profiles

export const profileNames: Arr.NonEmptyReadonlyArray<ProfileName> = [
	"meets the policy",
	"TLS 1.2 alone",
	"X25519 alone",
	"TLS_AES_128_GCM_SHA256 alone",
	"no ALPN selected",
	"another ALPN protocol"
]

/**
 * When a server resets a connection, before it answers any of the TLS handshake: as it accepts it (`accepted`), or as
 * the client's ClientHello arrives (`clientHello`).
 */
export type ResetMoment = "accepted" | "clientHello"

/** Each moment a server resets a connection at (ResetMoment). */
export const resetMoments: Arr.NonEmptyReadonlyArray<ResetMoment> = ["accepted", "clientHello"]

/**
 * A server on the loopback that resets every connection at `moment` (ResetMoment), as a TCP RST, so the client's socket
 * fails with the system error ECONNRESET under its TLS handshake; closed with the scope, every connection destroyed.
 * `transport` reaches it by a TCP socket to its port, verified against its CA as any server's.
 */
export const resettingServer = (
	moment: ResetMoment
): Effect.Effect<TlsEndpoint, never, Scope.Scope> =>
	Effect.acquireRelease(
		Effect.callback<{ readonly tcp: Server; readonly transport: TlsEndpoint }>((resume) => {
			const material = tlsMaterial("reset-postgres.test")
			const tcp = createServer((raw) => {
				raw.on("error", () => undefined)
				switch (moment) {
					case "accepted":
						raw.resetAndDestroy()
						return
					case "clientHello":
						raw.once("data", () => {
							raw.resetAndDestroy()
						})
						return
				}
			})
			tcp.listen(0, "127.0.0.1", () => {
				const address = tcp.address()
				if (address === null || typeof address !== "object") {
					return
				}
				resume(
					Effect.succeed({
						tcp,
						transport: {
							kind: "directTls",
							host: "127.0.0.1",
							port: address.port,
							open: () => new Socket(),
							ca: material.ca,
							servername: material.servername,
							routing: { kind: "direct" }
						}
					})
				)
			})
		}),
		({ tcp }) =>
			Effect.sync(() => {
				tcp.close()
			})
	).pipe(Effect.map(({ transport }) => transport))

/**
 * How the server authenticates a startup: `trust`, ready at once; `oauth accepts`, AuthenticationSASL offering
 * OAUTHBEARER, then ready once it reads the initial response; `oauth refuses`, the same, then the RFC 7628 error in an
 * AuthenticationSASLContinue, then, once it reads the client's dummy byte, a FATAL 28000; `scram only`,
 * AuthenticationSASL offering SCRAM-SHA-256 alone; `cleartext`, AuthenticationCleartextPassword.
 */
export type Authentication =
	| "trust"
	| "oauth accepts"
	| "oauth refuses"
	| "scram only"
	| "cleartext"

export const bearerAuthentications: Arr.NonEmptyReadonlyArray<Authentication> = [
	"oauth accepts",
	"oauth refuses",
	"scram only",
	"cleartext"
]

/** The error the server answers a refused token with (RFC 7628 section 3.2.2), as PostgreSQL 19 sends it. */
export const refusalStatus =
	'{"status":"invalid_token","scope":"openid","openid-configuration":"https://oidc.example.test/.well-known/openid-configuration"}'

/** An AuthenticationSASL offering `mechanisms`, each NUL-terminated, the list ended by an empty one. */
const saslOffer = (mechanisms: ReadonlyArray<string>): Buffer =>
	frame("R", Buffer.concat([int32(10), Buffer.from(`${Arr.join(mechanisms, "\0")}\0\0`, "utf8")]))

/** An AuthenticationSASLContinue carrying `data`. */
const saslContinue = (data: string): Buffer =>
	frame("R", Buffer.concat([int32(11), Buffer.from(data, "utf8")]))

/** A FATAL invalid_authorization_specification, as PostgreSQL ends a refused OAUTHBEARER exchange. */
const bearerRefused = frame(
	"E",
	Buffer.from("SFATAL\0VFATAL\0C28000\0MOAuth bearer authentication failed\0\0", "latin1")
)

/**
 * The bytes a correct client sends as its OAUTHBEARER initial response for `token`, built here from RFC 7628 section
 * 3.1 and the protocol's SASLInitialResponse alone: type p, its Int32 length, the mechanism NUL-terminated, the
 * response's Int32 length, then `n,,` 0x01 `auth=Bearer <token>` 0x01 0x01.
 */
export const expectedInitialResponse = (token: string): Buffer => {
	const response = Buffer.concat([
		Buffer.from("n,,", "latin1"),
		Buffer.from([1]),
		Buffer.from(`auth=Bearer ${token}`, "latin1"),
		Buffer.from([1, 1])
	])
	const mechanism = Buffer.from("OAUTHBEARER\0", "latin1")
	const body = Buffer.concat([mechanism, int32(response.length), response])
	return Buffer.concat([Buffer.from("p", "latin1"), int32(4 + body.length), body])
}

/** The SASLResponse a correct client answers a refusal with: type p, length 5, and the one dummy byte 0x01. */
export const expectedDummy = Buffer.concat([Buffer.from("p", "latin1"), int32(5), Buffer.from([1])])

/**
 * One connection the server accepted: every typed p message the client sent it, whole, the parameters of its startup
 * message (none until a startup is read), whether its first message was read (a startup, or a CancelRequest, which
 * `cancelled` marks), and whether it closed.
 */
interface Accepted {
	readonly passwords: Array<Buffer>
	readonly parameters: Map<string, string>
	/** The Syncs it sent, each answered by syncAnswer. */
	syncs: number
	startup: boolean
	cancelled: boolean
	closed: boolean
}

/**
 * Reads the parameters of `message`, a StartupMessage (its length, its protocol version, then each name and value as
 * a NUL-terminated string, ended by one more NUL), into `into`.
 */
const startupParameters = (message: Buffer, into: Map<string, string>): void => {
	const texts = Str.split(message.subarray(8).toString("utf8"), "\0")
	for (let at = 0; at + 1 < texts.length && texts[at] !== ""; at += 2) {
		into.set(texts[at] ?? "", texts[at + 1] ?? "")
	}
}

/** A CancelRequest's code, its first message's second Int32 (protocol 3.0). */
const cancelRequestCode = 80877102

/**
 * A PostgreSQL server in memory behind direct TLS under `profile` (memory-tls.ts memoryEndpointUnder), answering each
 * startup by `authentication`, each Sync with `reap`, as PostgreSQL answers the read of a session's reap window, and ending a
 * connection on Terminate, and one whose first message is a CancelRequest once it has read it. Its first connection's
 * link is whole, every later one's `later` (memory-tls.ts Link).
 */
export class DirectServer {
	readonly accepted: Array<Accepted> = []
	readonly transport: TlsEndpoint
	readonly #closes = new Set<() => void>()
	/** What the server answers each Sync with: the read of a session's reap window (pool.fixtures.ts reapWindowAnswerOf). */
	readonly #reap: Buffer
	#pid = 5100

	constructor(profile: ServerProfile, authentication: Authentication, reap: Buffer, later: Link) {
		this.#reap = reap
		const material = tlsMaterial("direct-postgres.test")
		const endpoint = memoryEndpointUnder(
			material,
			profile,
			"a turn later",
			(connection) => (connection === 0 ? "whole" : later),
			(secure) => {
				this.#serve(secure, authentication)
			}
		)
		this.transport = memoryTransport(material, (): PgSocket => endpoint())
	}

	/** Returns once every connection the server accepted has closed, as the server observes it. */
	readonly allClosed: Effect.Effect<void> = Effect.callback<void>((resume) => {
		const check = (): void => {
			if (Arr.every(this.accepted, (a) => a.closed)) {
				this.#closes.delete(check)
				resume(Effect.void)
			}
		}
		this.#closes.add(check)
		check()
		return Effect.sync(() => {
			this.#closes.delete(check)
		})
	})

	#ready(secure: TLSSocket): void {
		const pid = this.#pid
		this.#pid += 1
		secure.write(
			Buffer.concat([
				authenticationOk,
				frame("K", Buffer.concat([int32(pid), int32(pid * 7919)])),
				readyForQuery
			])
		)
	}

	#serve(secure: TLSSocket, authentication: Authentication): void {
		const accepted: Accepted = {
			passwords: [],
			parameters: new Map(),
			syncs: 0,
			startup: false,
			cancelled: false,
			closed: false
		}
		this.accepted.push(accepted)
		let read = Buffer.alloc(0)
		const take = (): void => {
			for (;;) {
				const header = accepted.startup ? 5 : 8
				if (read.length < header) {
					return
				}
				const length = accepted.startup ? 1 + read.readInt32BE(1) : read.readInt32BE(0)
				if (read.length < length) {
					return
				}
				const message = read.subarray(0, length)
				read = read.subarray(length)
				if (!accepted.startup && message.readInt32BE(4) === cancelRequestCode) {
					accepted.startup = true
					accepted.cancelled = true
					secure.end()
				} else if (!accepted.startup) {
					accepted.startup = true
					startupParameters(message, accepted.parameters)
					this.#started(secure, authentication)
				} else {
					this.#typed(secure, accepted, authentication, message)
				}
			}
		}
		secure.on("data", (chunk: Buffer) => {
			read = Buffer.concat([read, chunk])
			take()
		})
		secure.once("close", () => {
			accepted.closed = true
			for (const check of this.#closes) {
				check()
			}
		})
	}

	#started(secure: TLSSocket, authentication: Authentication): void {
		switch (authentication) {
			case "trust":
				this.#ready(secure)
				return
			case "oauth accepts":
			case "oauth refuses":
				secure.write(saslOffer(["OAUTHBEARER"]))
				return
			case "scram only":
				secure.write(saslOffer(["SCRAM-SHA-256"]))
				return
			case "cleartext":
				secure.write(frame("R", int32(3)))
				return
		}
	}

	#typed(
		secure: TLSSocket,
		accepted: Accepted,
		authentication: Authentication,
		message: Buffer
	): void {
		const type = message[0]
		if (type === 0x70) {
			accepted.passwords.push(Buffer.from(message))
			if (authentication === "oauth accepts" && accepted.passwords.length === 1) {
				this.#ready(secure)
			} else if (authentication === "oauth refuses" && accepted.passwords.length === 1) {
				secure.write(saslContinue(refusalStatus))
			} else {
				secure.end(bearerRefused)
			}
		} else if (type === 0x58) {
			secure.end()
		} else if (type === 0x53) {
			accepted.syncs += 1
			secure.write(syncAnswer(this.#reap, accepted.syncs))
		}
	}
}

/** The characters of an RFC 6750 b64token: letters, digits and `-._~+/`; `=` may only pad its end. */
export const b64Alphabet: Arr.NonEmptyReadonlyArray<string> = Str.split(
	"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~+/",
	""
)
