/**
 * A connection's socket over a WebSocket (types/layer.ts WebSocketTransport): a Node stream, as pg 8.23 reads a
 * session's and as a CancelRequest's connection writes one, whose bytes are the binary messages of a WebSocket the
 * transport's `open` makes, so the WebSocket's far end, splicing them to the server's socket, carries the protocol
 * unread.
 *
 * - Open. The stream is made unconnected; `connect` opens the WebSocket to the transport's URL, whatever host and port
 *   pg passes, which name nothing a WebSocket reaches, and the stream emits `connect` once the WebSocket is open.
 * - Write. Each write is one binary message, and the writes a corked flight holds are sent as one message, their bytes
 *   in order (`_writev`), so a flight crosses the splice as it was written.
 * - Read. Each binary message's bytes are read in order; a text message carries no bytes of the server's stream, so it
 *   fails the stream (WebSocketFailed, `textFrame`) and closes the WebSocket.
 * - End. The stream is a socket's, not half-open: its read side ending ends its write side, as a TCP socket's does, so
 *   a connection the server closed is done both ways and emits `close`, its read side flowing so that the end is read
 *   whether or not anything reads the stream (a CancelRequest's connection, which reads nothing). A WebSocket that closes cleanly once open ends
 *   the read side, as a TCP connection's orderly end does; one that closes before it opened, or not cleanly, fails the
 *   stream with its close's code and reason, as a refused or reset TCP connection fails its socket; and an `error`
 *   fails the stream at once, 1006 its code, since an error is reported with neither. Ending or destroying the stream
 *   closes the WebSocket, and what the WebSocket reports after that is no longer read.
 *
 * A WebSocket has no Nagle delay, no keepalive of the stream's own and no handle that holds an event loop up, so the
 * socket calls pg makes for those change nothing.
 */
import { Buffer } from "node:buffer"
import { Duplex } from "node:stream"
import * as Arr from "effect/Array"
import * as Predicate from "effect/Predicate"
import { WebSocketFailed, type WebSocketFault } from "#adapter/errors/failures.ts"
import type { PgSocket, PgWebSocket } from "#adapter/types/driver.ts"

/**
 * The close code a WebSocket reports when its connection closed with no close frame, which a runtime gives a failed
 * WebSocket, and which grizzle states for an `error`, which carries no code.
 *
 * @formatConstant RFC 6455 section 7.4.1's status code 1006, a connection closed abnormally
 */
const abnormalClosure = 1006

/** The fault of a close event as its runtime reports it: its code, 1006 where it carries none, and its reason. */
const closedFault = (event: unknown): WebSocketFault => ({
	kind: "closed",
	code:
		Predicate.hasProperty(event, "code") && typeof event.code === "number"
			? event.code
			: abnormalClosure,
	reason:
		Predicate.hasProperty(event, "reason") && Predicate.isString(event.reason) ? event.reason : ""
})

/** Whether a close event reports a clean close, its closing handshake completed. */
const cleanClose = (event: unknown): boolean =>
	Predicate.hasProperty(event, "wasClean") && event.wasClean === true

/**
 * The WebSocket a stream runs over, what the stream's write side sends through: none before `connect` makes it, then
 * made, then open.
 */
interface Wire {
	state:
		| { readonly kind: "unmade" }
		| { readonly kind: "made"; readonly socket: PgWebSocket }
		| { readonly kind: "open"; readonly socket: PgWebSocket }
}

/** The wire's WebSocket closed, where `connect` made one. */
const closeWire = (wire: Wire): void => {
	if (wire.state.kind !== "unmade") {
		wire.state.socket.close()
	}
}

/**
 * Sends `chunks` as one binary message, their bytes in order; refused, the WebSocket not open, as a write to an
 * unconnected socket is.
 */
const sent = (wire: Wire, chunks: ReadonlyArray<Uint8Array>): WebSocketFailed | undefined => {
	const state = wire.state
	if (state.kind !== "open") {
		return new WebSocketFailed({ fault: { kind: "closed", code: abnormalClosure, reason: "" } })
	}
	const [only] = chunks
	state.socket.send(chunks.length === 1 && only !== undefined ? only : Buffer.concat(chunks))
	return undefined
}

/** A connection's socket over a WebSocket to `url`, made by `open` once the stream connects. */
export class WebSocketStream extends Duplex implements PgSocket {
	readonly #url: string
	readonly #open: (url: string) => PgWebSocket
	readonly #wire: Wire

	constructor(url: string, open: (url: string) => PgWebSocket) {
		const wire: Wire = { state: { kind: "unmade" } }
		super({
			allowHalfOpen: false,
			read() {},
			write(chunk: Uint8Array, ...[, callback]) {
				callback(sent(wire, [chunk]))
			},
			writev(chunks: Array<{ chunk: Uint8Array; encoding: BufferEncoding }>, callback) {
				callback(
					sent(
						wire,
						Arr.map(chunks, (written) => written.chunk)
					)
				)
			},
			final(callback) {
				closeWire(wire)
				callback()
			},
			destroy(error, callback) {
				closeWire(wire)
				callback(error)
			}
		})
		this.#url = url
		this.#open = open
		this.#wire = wire
	}

	/** Opens the WebSocket; `connect` is emitted once it is open. */
	connect(): this {
		const wire = this.#wire
		const socket = this.#open(this.#url)
		socket.binaryType = "arraybuffer"
		wire.state = { kind: "made", socket }
		socket.addEventListener("open", () => {
			if (this.destroyed) {
				return
			}
			wire.state = { kind: "open", socket }
			this.emit("connect")
		})
		socket.addEventListener("message", (event) => {
			if (this.destroyed || this.readableEnded) {
				return
			}
			const data = Predicate.hasProperty(event, "data") ? event.data : undefined
			if (data instanceof ArrayBuffer) {
				this.push(Buffer.from(data))
				return
			}
			this.destroy(new WebSocketFailed({ fault: { kind: "textFrame" } }))
		})
		socket.addEventListener("close", (event) => {
			if (this.destroyed || this.readableEnded) {
				return
			}
			if (wire.state.kind === "open" && cleanClose(event)) {
				this.push(null)
				this.resume()
				return
			}
			this.destroy(new WebSocketFailed({ fault: closedFault(event) }))
		})
		socket.addEventListener("error", () => {
			if (this.destroyed || this.readableEnded) {
				return
			}
			this.destroy(
				new WebSocketFailed({ fault: { kind: "closed", code: abnormalClosure, reason: "" } })
			)
		})
		return this
	}

	setNoDelay(): this {
		return this
	}

	setKeepAlive(): this {
		return this
	}

	ref(): this {
		return this
	}

	unref(): this {
		return this
	}
}
