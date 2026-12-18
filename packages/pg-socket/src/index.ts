import { Buffer } from "node:buffer"
import { Duplex } from "node:stream"

/** One binary transport. The adapter reports a failed send explicitly and owns the close handshake. */
export interface Upgrade {
	readonly accept: () => void
	readonly send: (bytes: Uint8Array) => boolean
	readonly close: () => void
	readonly addEventListener: (
		type: "message" | "close" | "error",
		listener: (event: unknown) => void
	) => void
}

/** The driver never forwards an upstream exception, response body or close reason. */
export type SocketFault = "upgrade" | "binary" | "closed" | "write" | "overflow"

type Failure = (reason: SocketFault) => Error
type Dial = (signal: AbortSignal) => Promise<Upgrade>

interface Wire {
	readonly failure: Failure
	state:
		| { readonly kind: "opening"; dialing: boolean; readonly controller: AbortController }
		| { readonly kind: "open"; readonly socket: Upgrade }
		| { readonly kind: "closed" }
}

const stop = (wire: Wire): void => {
	const state = wire.state
	wire.state = { kind: "closed" }
	if (state.kind === "opening") {
		state.controller.abort()
	} else if (state.kind === "open") {
		state.socket.close()
	}
}

const send = (wire: Wire, bytes: Uint8Array, done: (...outcome: [] | [Error]) => void): void => {
	if (wire.state.kind !== "open") {
		done(wire.failure("closed"))
		return
	}
	if (!wire.state.socket.send(bytes)) {
		done(wire.failure("write"))
		return
	}
	done()
}

/** One stream per session. pg calls connect after construction and sends startup as its first write. */
export class PgSocket extends Duplex {
	readonly #wire: Wire
	readonly #dial: Dial

	constructor(dial: Dial, failure: Failure) {
		const wire: Wire = {
			failure,
			state: { kind: "opening", dialing: false, controller: new AbortController() }
		}
		super({
			allowHalfOpen: false,
			read() {},
			write(chunk: Uint8Array, ...[, done]) {
				send(wire, chunk, done)
			},
			writev(chunks: Array<{ chunk: Uint8Array; encoding: BufferEncoding }>, done) {
				send(wire, Buffer.concat(chunks.map((c) => c.chunk)), done)
			},
			final(done) {
				this.push(null)
				this.resume()
				stop(wire)
				done()
			},
			destroy(error, done) {
				stop(wire)
				done(error)
			}
		})
		this.#wire = wire
		this.#dial = dial
	}

	/** A push-only socket cannot pause its peer. Close when the reader stops draining its buffer. */
	#connected(socket: Upgrade): void {
		if (this.destroyed || this.#wire.state.kind !== "opening") {
			socket.accept()
			socket.close()
			return
		}
		this.#wire.state = { kind: "open", socket }
		socket.addEventListener("message", (event) => {
			if (this.destroyed || this.#wire.state.kind !== "open") {
				return
			}
			if (
				typeof event === "object" &&
				event !== null &&
				"data" in event &&
				event.data instanceof ArrayBuffer
			) {
				if (!this.push(Buffer.from(event.data))) {
					this.destroy(this.#wire.failure("overflow"))
				}
			} else {
				this.destroy(this.#wire.failure("binary"))
			}
		})
		socket.addEventListener("error", () => {
			this.destroy(this.#wire.failure("closed"))
		})
		socket.addEventListener("close", (event) => {
			if (this.destroyed) {
				return
			}
			if (
				this.writableEnded ||
				(typeof event === "object" &&
					event !== null &&
					"wasClean" in event &&
					event.wasClean === true)
			) {
				this.push(null)
				this.resume()
			} else {
				this.destroy(this.#wire.failure("closed"))
			}
		})
		socket.accept()
		this.emit("connect")
	}

	connect(): this {
		const state = this.#wire.state
		if (state.kind !== "opening" || state.dialing) {
			return this
		}
		state.dialing = true
		const refuse = (): void => {
			this.destroy(this.#wire.failure("upgrade"))
		}
		void Promise.try(this.#dial, state.controller.signal)
			.then((socket) => this.#connected(socket))
			.catch(refuse)
		return this
	}

	setNoDelay(): this {
		return this
	}
	setKeepAlive(): this {
		return this
	}
	unref(): this {
		return this
	}
	ref(): this {
		return this
	}
}
