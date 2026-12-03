/** What the properties of websocket.test.ts read: its WebSocket, the server behind it, its box and its verdicts. */

import { Buffer } from "node:buffer"
import { createHash, createHmac, pbkdf2Sync } from "node:crypto"
import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import type { PgWebSocket } from "#adapter/types/driver.ts"
import {
	authenticationOk,
	frame,
	int32,
	readyForQuery,
	reapWindowAnswer
} from "#test/unit/adapter/pool.fixtures.ts"

/**
 * How the server behind the WebSocket signs a startup in: `scram`, SCRAM-SHA-256 with the role's real verifier, its
 * final message the proof the client checks; `forged proof`, SCRAM-SHA-256 whose final message is signed with another
 * key, as a server that does not hold the verifier signs it; `trust`, AuthenticationOk at once, as a server that asks
 * for nothing (or an impostor) answers; `cleartext` and `salted hash`, the requests for a password by those methods
 * (codes 3 and 5); and `sasl without scram`, AuthenticationSASL offering OAUTHBEARER alone.
 */
export type Authentication =
	| "scram"
	| "forged proof"
	| "trust"
	| "cleartext"
	| "salted hash"
	| "sasl without scram"

export const authentications: Arr.NonEmptyReadonlyArray<Authentication> = [
	"scram",
	"forged proof",
	"trust",
	"cleartext",
	"salted hash",
	"sasl without scram"
]

/**
 * The WebSocket's far end: `splices`, its binary messages both ways to the server; `refuses`, the WebSocket failing
 * before it opens, an error then a close with no frame (1006), as a runtime reports a refused upgrade; `answers in
 * text`, a text message for the first one it is sent.
 */
export type FarEnd = "splices" | "refuses" | "answers in text"

export const farEnds: Arr.NonEmptyReadonlyArray<FarEnd> = ["splices", "refuses", "answers in text"]

/** The role's password, which the server's verifier is derived from. */
export const password = "pw-websocket"

/** The SCRAM iteration count the server states: PostgreSQL's default scram_iterations. */
const iterations = 4096

/** The codes of the untyped first messages a client may send: SSLRequest, CancelRequest, protocol 3.0's startup. */
const sslRequestCode = 80877103
const cancelRequestCode = 80877102
const protocol30 = 196608

/** The PasswordMessage's type, p, which carries a password, a salted hash or a SASL response alike. */
const passwordMessage = 0x70

/** The Terminate message's type, X. */
const terminate = 0x58

/** The Sync message's type, S, which ends each statement pg sends on the extended protocol. */
const sync = 0x53

/** A FATAL invalid_password, which the server sends a password it refuses, and then closes the connection. */
const passwordRefused = frame(
	"E",
	Buffer.from("SFATAL\0VFATAL\0C28P01\0Mpassword authentication failed\0\0", "latin1")
)

/** The request each authentication opens with, but SCRAM's and trust's, which the server answers as they go. */
const passwordRequest = {
	cleartext: frame("R", int32(3)),
	"salted hash": frame("R", Buffer.concat([int32(5), Buffer.from([1, 2, 3, 4])])),
	"sasl without scram": frame(
		"R",
		Buffer.concat([int32(10), Buffer.from("OAUTHBEARER\0\0", "latin1")])
	)
} as const

/** AuthenticationSASL offering SCRAM-SHA-256 alone. */
const scramOffer = frame(
	"R",
	Buffer.concat([int32(10), Buffer.from("SCRAM-SHA-256\0\0", "latin1")])
)

/**
 * What a connection's first message was, as the server read it: an SSLRequest; a CancelRequest, with the key it carries
 * and the bytes the connection carried in all; or a startup packet, with the parameters it names.
 */
export type First =
	| { readonly kind: "sslRequest" }
	| {
			readonly kind: "cancel"
			readonly processId: number
			readonly secretKey: number
			readonly bytes: number
	  }
	| { readonly kind: "startup"; readonly parameters: ReadonlyMap<string, string> }

/**
 * One WebSocket the far end accepted: the URL it was opened to, its first message, how many PasswordMessages (a
 * password, a salted hash or a SASL response) reached the server on it, whether it has closed, and the BackendKeyData
 * the server sent it, where it signed the startup in.
 */
export interface Accepted {
	readonly url: string
	first: Option.Option<First>
	passwordMessages: number
	closed: boolean
	key: Option.Option<{ readonly processId: number; readonly secretKey: number }>
}

/** A startup packet's parameters: name and value pairs, each NUL-terminated, the list ending with an empty name. */
const parametersOf = (body: Buffer): ReadonlyMap<string, string> => {
	const texts = Str.split(body.toString("utf8"), "\0")
	const parameters = new Map<string, string>()
	for (let at = 0; at + 1 < texts.length; at += 2) {
		const name = texts[at]
		const value = texts[at + 1]
		if (name === undefined || name === "" || value === undefined) {
			return parameters
		}
		parameters.set(name, value)
	}
	return parameters
}

const hmac = (key: Buffer, text: string): Buffer => createHmac("sha256", key).update(text).digest()

/** A SCRAM exchange's state on the server: its client-first-message-bare and its server-first-message, once sent. */
interface ScramState {
	readonly salt: Buffer
	readonly serverNonce: string
	firstBare: string
	serverFirst: string
}

/** A SASL attribute's value, `name=value` among the message's comma-separated attributes. */
const attribute = (message: string, name: string): string => {
	const found = Arr.findFirst(Str.split(message, ","), (part) => Str.startsWith(`${name}=`)(part))
	return Option.isSome(found) ? Str.slice(name.length + 1)(found.value) : ""
}

/** The server: the far end's state and the connections it accepted, each answered by `authentication`. */
export class WebSocketServer {
	readonly accepted: Array<Accepted> = []
	readonly #authentication: Authentication
	readonly #farEnd: FarEnd
	#pid = 5100

	constructor(authentication: Authentication, farEnd: FarEnd) {
		this.#authentication = authentication
		this.#farEnd = farEnd
	}

	/** A new WebSocket to `url`, as a transport's `open` makes one: the far end's, to this server. */
	readonly open = (url: string): PgWebSocket => new FarWebSocket(url, this.#farEnd, this)

	/** Records a connection to `url` and returns it. */
	accept(url: string): Accepted {
		const accepted: Accepted = {
			url,
			first: Option.none(),
			passwordMessages: 0,
			closed: false,
			key: Option.none()
		}
		this.accepted.push(accepted)
		return accepted
	}

	/** Reads `message`, the connection's first or a typed one, and answers it on `socket`. */
	receive(socket: FarWebSocket, accepted: Accepted, message: Buffer, scram: ScramState): void {
		if (Option.isNone(accepted.first)) {
			this.#first(socket, accepted, message)
			return
		}
		const type = message[0] ?? 0
		if (type === passwordMessage) {
			accepted.passwordMessages += 1
			this.#password(socket, accepted, message.subarray(5), scram)
		} else if (type === terminate) {
			socket.serverClose()
		} else if (type === sync) {
			socket.deliver(reapWindowAnswer)
		}
	}

	#first(socket: FarWebSocket, accepted: Accepted, message: Buffer): void {
		const code = message.readInt32BE(4)
		switch (code) {
			case sslRequestCode:
				accepted.first = Option.some({ kind: "sslRequest" })
				socket.serverClose()
				return
			case cancelRequestCode:
				accepted.first = Option.some({
					kind: "cancel",
					processId: message.readInt32BE(8),
					secretKey: message.readInt32BE(12),
					bytes: message.length
				})
				socket.serverClose()
				return
			case protocol30:
				accepted.first = Option.some({
					kind: "startup",
					parameters: parametersOf(message.subarray(8))
				})
				switch (this.#authentication) {
					case "scram":
					case "forged proof":
						socket.deliver(scramOffer)
						return
					case "trust":
						socket.deliver(this.#ready(accepted))
						return
					case "cleartext":
					case "salted hash":
					case "sasl without scram":
						socket.deliver(passwordRequest[this.#authentication])
						return
				}
			default:
				socket.serverClose()
		}
	}

	/** AuthenticationOk, the server's BackendKeyData, and ReadyForQuery, in one message. */
	#ready(accepted: Accepted): Buffer {
		const key = { processId: this.#pid, secretKey: this.#pid * 7919 }
		this.#pid += 1
		accepted.key = Option.some(key)
		return Buffer.concat([
			authenticationOk,
			frame("K", Buffer.concat([int32(key.processId), int32(key.secretKey)])),
			readyForQuery
		])
	}

	/**
	 * A PasswordMessage: under SCRAM, the SASLInitialResponse, answered with the server-first-message, then the
	 * client-final-message, whose proof the server checks against the verifier and answers with its signature, forged
	 * under `forged proof`, then signed in; under any other method, refused.
	 */
	#password(socket: FarWebSocket, accepted: Accepted, body: Buffer, scram: ScramState): void {
		if (this.#authentication !== "scram" && this.#authentication !== "forged proof") {
			socket.deliver(passwordRefused)
			socket.serverClose()
			return
		}
		const salted = pbkdf2Sync(password, scram.salt, iterations, 32, "sha256")
		if (scram.serverFirst === "") {
			const nul = body.indexOf(0)
			const data = body.subarray(nul + 5).toString("utf8")
			scram.firstBare = Arr.join(Arr.drop(Str.split(data, ","), 2), ",")
			const nonce = `${attribute(scram.firstBare, "r")}${scram.serverNonce}`
			scram.serverFirst = `r=${nonce},s=${scram.salt.toString("base64")},i=${iterations}`
			socket.deliver(frame("R", Buffer.concat([int32(11), Buffer.from(scram.serverFirst, "utf8")])))
			return
		}
		const final = body.toString("utf8")
		const withoutProof = Arr.join(
			Arr.filter(Str.split(final, ","), (part) => !Str.startsWith("p=")(part)),
			","
		)
		const authMessage = `${scram.firstBare},${scram.serverFirst},${withoutProof}`
		const clientKey = hmac(salted, "Client Key")
		const storedKey = createHash("sha256").update(clientKey).digest()
		const signature = hmac(storedKey, authMessage)
		const proof = Buffer.from(attribute(final, "p"), "base64")
		const recovered = Buffer.from(Arr.map([...proof], (byte, at) => byte ^ (signature[at] ?? 0)))
		if (!createHash("sha256").update(recovered).digest().equals(storedKey)) {
			socket.deliver(passwordRefused)
			socket.serverClose()
			return
		}
		const serverKey = hmac(
			this.#authentication === "scram" ? salted : Buffer.from("not the verifier"),
			"Server Key"
		)
		const serverFinal = `v=${hmac(serverKey, authMessage).toString("base64")}`
		socket.deliver(
			Buffer.concat([
				frame("R", Buffer.concat([int32(12), Buffer.from(serverFinal, "utf8")])),
				this.#ready(accepted)
			])
		)
	}

	/** The connections the far end accepted, once every one has closed: a fact the server observes. */
	readonly allClosed: Effect.Effect<ReadonlyArray<Accepted>> = Effect.suspend(() =>
		Arr.every(this.accepted, (a) => a.closed)
			? Effect.succeed(this.accepted)
			: Effect.flatMap(Effect.yieldNow, () => this.allClosed)
	)
}

/** A listener of a WebSocket's event. */
type Listener = (event: unknown) => void

/**
 * The far end's WebSocket: a runtime's, as a transport's `open` returns it, whose events are dispatched later than the
 * call that causes them, in order, as a runtime dispatches them; a binary message's data an ArrayBuffer once the
 * client set `binaryType` to "arraybuffer", else a Blob, which carries no bytes the client reads.
 */
class FarWebSocket implements PgWebSocket {
	binaryType: "arraybuffer" | "blob" = "blob"
	readonly #listeners = new Map<string, Array<Listener>>()
	readonly #farEnd: FarEnd
	readonly #server: WebSocketServer
	readonly #accepted: Accepted | undefined
	readonly #scram: ScramState = {
		salt: Buffer.from("grizzle-salt-16b"),
		serverNonce: "c2VydmVyLW5vbmNl",
		firstBare: "",
		serverFirst: ""
	}
	#read = Buffer.alloc(0)
	#open = false
	#closed = false

	constructor(url: string, farEnd: FarEnd, server: WebSocketServer) {
		this.#farEnd = farEnd
		this.#server = server
		this.#accepted = farEnd === "refuses" ? undefined : server.accept(url)
		queueMicrotask(() => {
			if (farEnd === "refuses") {
				this.#closed = true
				this.#dispatch("error", {})
				this.#dispatch("close", { code: 1006, reason: "", wasClean: false })
				return
			}
			this.#open = true
			this.#dispatch("open", {})
		})
	}

	addEventListener(type: "open" | "message" | "close" | "error", listener: Listener): void {
		const listeners = this.#listeners.get(type) ?? []
		listeners.push(listener)
		this.#listeners.set(type, listeners)
	}

	send(data: Uint8Array): void {
		assert.ok(this.#open, "a message is sent only once the WebSocket is open")
		const accepted = this.#accepted
		if (this.#closed || accepted === undefined) {
			return
		}
		if (this.#farEnd === "answers in text") {
			queueMicrotask(() => {
				this.#dispatch("message", { data: "a text message" })
			})
			return
		}
		this.#read = Buffer.concat([this.#read, data])
		for (;;) {
			const started = Option.isSome(accepted.first)
			const header = started ? 5 : 8
			if (this.#read.length < header) {
				return
			}
			const length = started ? 1 + this.#read.readInt32BE(1) : this.#read.readInt32BE(0)
			if (this.#read.length < length) {
				return
			}
			const message = this.#read.subarray(0, length)
			this.#read = this.#read.subarray(length)
			this.#server.receive(this, accepted, message, this.#scram)
		}
	}

	close(): void {
		this.#end({ code: 1000, reason: "", wasClean: true })
	}

	/** A binary message of the server's bytes, dispatched as the client's `binaryType` asks. */
	deliver(bytes: Buffer): void {
		queueMicrotask(() => {
			if (this.#closed) {
				return
			}
			const copy = Uint8Array.from(bytes)
			this.#dispatch("message", {
				data: this.binaryType === "arraybuffer" ? copy.buffer : new Blob([copy])
			})
		})
	}

	/** The server's close of the connection, which the far end closes the WebSocket for, cleanly. */
	serverClose(): void {
		queueMicrotask(() => {
			this.#end({ code: 1000, reason: "", wasClean: true })
		})
	}

	#end(event: {
		readonly code: number
		readonly reason: string
		readonly wasClean: boolean
	}): void {
		if (this.#closed) {
			return
		}
		this.#closed = true
		if (this.#accepted !== undefined) {
			this.#accepted.closed = true
		}
		queueMicrotask(() => {
			this.#dispatch("close", event)
		})
	}

	#dispatch(type: string, event: unknown): void {
		for (const listener of this.#listeners.get(type) ?? []) {
			listener(event)
		}
	}
}

/** The parameters of the startup packet `accepted` began with: a connection's first message, never an SSLRequest. */
export const startupOf = (accepted: Accepted): ReadonlyMap<string, string> => {
	const first = accepted.first
	assert.ok(Option.isSome(first), "the connection sent a first message")
	if (first.value.kind !== "startup") {
		return assert.fail(
			`the connection's first message is a ${first.value.kind}, never a startup packet`
		)
	}
	return first.value.parameters
}
