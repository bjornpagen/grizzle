/**
 * A read-only TLS probe of a PostgreSQL endpoint: what its TLS handshake negotiates, with no credential and no SQL.
 * It opens a TCP connection, sends PostgreSQL's SSLRequest, and on `S` performs the TLS handshake twice, each on a
 * connection of its own, then closes without a startup message, so the server never sees a user, a database or a
 * statement:
 * - `policy`: the runtime's one TLS policy (reach.ts tlsPolicy: TLS 1.3 alone, X25519MLKEM768 alone, its two
 *   ciphersuites), verified against the trust roots, naming the host: the handshake every runtime session makes;
 * - `open`: Node's defaults (TLS 1.2 or 1.3, its default groups), to report what the endpoint picks when the policy
 *   does not complete.
 */
import { connect as netConnect, type Socket } from "node:net"
import { connect as tlsConnect, type TLSSocket } from "node:tls"
import { Data, Effect } from "effect"
import { tlsPolicy } from "#run/reach.ts"

/** An endpoint to probe: its host and port, and the name its certificate must carry. */
export interface ProbeTarget {
	readonly host: string
	readonly port: number
	readonly servername: string
	/** The PEM texts to verify against: the trust roots Node carries, or a CA of the caller's (a test cluster's). */
	readonly trust: { readonly tag: "SystemRoots" } | { readonly tag: "Ca"; readonly pem: string }
}

/** The handshake a probe offers: the runtime's policy, or Node's defaults. */
export type Offer = "policy" | "open"

/** Whether the endpoint's certificate chained to the trust and named the servername. */
export type Verification =
	| { readonly tag: "Verified" }
	| { readonly tag: "Unverified"; readonly reason: string }

/** What one handshake did. */
export type Handshake =
	| {
			readonly tag: "Negotiated"
			readonly protocol: string
			readonly group: string
			readonly cipher: string
			readonly verification: Verification
	  }
	| { readonly tag: "NoTls" }
	| { readonly tag: "Failed"; readonly detail: string }

/** SSLRequest: its length (8) and its code, 1234 in the high 16 bits and 5679 in the low. */
const sslRequest = (): Uint8Array => {
	const bytes = new Uint8Array(8)
	const view = new DataView(bytes.buffer)
	view.setInt32(0, 8)
	view.setInt32(4, 80_877_103)
	return bytes
}

/** Why a probe's connection ended before its handshake: the connect, or the handshake itself. */
class ProbeFault extends Data.TaggedError("ProbeFault")<{ readonly detail: string }> {}

const messageOf = (cause: unknown): string =>
	cause instanceof Error ? cause.message : String(cause)

/** A TCP connection that sent SSLRequest, and the one byte the server answered (`S` for TLS, `N` for none). */
const requestTls = (
	target: ProbeTarget
): Effect.Effect<{ readonly socket: Socket; readonly answer: number }, ProbeFault> =>
	Effect.callback<{ readonly socket: Socket; readonly answer: number }, ProbeFault>((resume) => {
		const socket = netConnect(target.port, target.host, () => socket.write(sslRequest()))
		const cleanup = (): void => {
			socket.removeListener("error", failed)
			socket.removeListener("end", closed)
			socket.removeListener("close", closed)
		}
		const failed = (cause: unknown): void => {
			cleanup()
			socket.destroy()
			resume(Effect.fail(new ProbeFault({ detail: `connect: ${messageOf(cause)}` })))
		}
		const closed = (): void => {
			cleanup()
			socket.destroy()
			resume(Effect.fail(new ProbeFault({ detail: "connect: closed before SSLRequest answer" })))
		}
		socket.once("error", failed)
		socket.once("end", closed)
		socket.once("close", closed)
		socket.once("data", (data: Buffer) => {
			cleanup()
			const byte = data[0]
			if (byte === undefined) {
				socket.destroy()
				resume(Effect.fail(new ProbeFault({ detail: "connect: empty SSLRequest answer" })))
				return
			}
			resume(Effect.succeed({ socket, answer: byte }))
		})
		return Effect.sync(() => {
			cleanup()
			socket.destroy()
		})
	})

/** The handshake of `offer` on a socket that asked for TLS. */
const handshakeOn = (
	socket: Socket,
	target: ProbeTarget,
	offer: Offer
): Effect.Effect<TLSSocket, ProbeFault> =>
	Effect.callback<TLSSocket, ProbeFault>((resume) => {
		const trust = target.trust.tag === "Ca" ? { ca: [target.trust.pem] } : {}
		const tls = tlsConnect(
			{
				socket,
				servername: target.servername,
				rejectUnauthorized: false,
				...trust,
				...(offer === "policy" ? tlsPolicy : {})
			},
			() => {
				tls.removeListener("error", failed)
				tls.removeListener("close", closed)
				resume(Effect.succeed(tls))
			}
		)
		const failed = (cause: unknown): void => {
			tls.removeListener("close", closed)
			tls.destroy()
			socket.destroy()
			resume(Effect.fail(new ProbeFault({ detail: `handshake: ${messageOf(cause)}` })))
		}
		const closed = (): void => {
			tls.removeListener("error", failed)
			tls.destroy()
			socket.destroy()
			resume(Effect.fail(new ProbeFault({ detail: "handshake: closed before TLS completed" })))
		}
		tls.once("error", failed)
		tls.once("close", closed)
		return Effect.sync(() => {
			tls.removeListener("error", failed)
			tls.removeListener("close", closed)
			tls.destroy()
			socket.destroy()
		})
	})

/** The `S` SSLRequest's answer means TLS follows. */
const tlsFollows = 0x53

/** One handshake of `offer` with `target`, read and closed: no startup message is ever sent. */
export const probe = (target: ProbeTarget, offer: Offer): Effect.Effect<Handshake> =>
	Effect.gen(function* () {
		const { socket, answer } = yield* requestTls(target)
		if (answer !== tlsFollows) {
			socket.destroy()
			return { tag: "NoTls" } satisfies Handshake
		}
		const tls = yield* handshakeOn(socket, target, offer)
		const key = tls.getEphemeralKeyInfo()
		const group =
			typeof key === "object" && key !== null && "name" in key ? String(key.name) : "unknown"
		const handshake: Handshake = {
			tag: "Negotiated",
			protocol: tls.getProtocol() ?? "unknown",
			group,
			cipher: tls.getCipher().name,
			verification: tls.authorized
				? { tag: "Verified" }
				: { tag: "Unverified", reason: String(tls.authorizationError) }
		}
		tls.destroy()
		return handshake
	}).pipe(
		Effect.catchTag("ProbeFault", (fault) =>
			Effect.succeed<Handshake>({ tag: "Failed", detail: fault.detail })
		)
	)

/** A handshake's one line: `<offer>: negotiated <protocol> <group> <cipher> verified|unverified <reason>`, or why none. */
export const lineOf = (offer: Offer, h: Handshake): string => {
	switch (h.tag) {
		case "Negotiated":
			return `${offer}: negotiated ${h.protocol} ${h.group} ${h.cipher} ${
				h.verification.tag === "Verified" ? "verified" : `unverified ${h.verification.reason}`
			}`
		case "NoTls":
			return `${offer}: the endpoint answered SSLRequest with no TLS`
		case "Failed":
			return `${offer}: no handshake (${h.detail})`
	}
}

/** Whether a policy handshake is the runtime's: TLS 1.3, X25519MLKEM768, verified. */
export const isPolicy = (h: Handshake): boolean =>
	h.tag === "Negotiated" &&
	h.protocol === "TLSv1.3" &&
	h.group === "X25519MLKEM768" &&
	h.verification.tag === "Verified"
