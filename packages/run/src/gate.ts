import { PgSocket, type SocketFault, type Upgrade } from "@bjornpagen/grizzle-pg-socket"
import { Data, Predicate, Redacted, Result } from "effect"

/** An authenticated HTTPS upgrade to a gate splicing each binary WebSocket to one private peer session. */
export interface GateReach {
	readonly tag: "Gate"
	readonly database: string
	readonly endpoint: `https://${string}`
	readonly fetch: typeof globalThis.fetch
	readonly authorization: Redacted.Redacted
}

interface WorkerSocket extends Omit<Upgrade, "send"> {
	binaryType: "arraybuffer" | "blob"
	readonly send: (bytes: Uint8Array) => void
}

/** Worker sockets can throw while sending or closing. Only the success of a send leaves the adapter. */
const binary = (socket: WorkerSocket): Upgrade => ({
	accept: () => {
		socket.binaryType = "arraybuffer"
		socket.accept()
	},
	send: (bytes) => Result.isSuccess(Result.try(() => socket.send(bytes))),
	close: () => {
		Result.try(() => socket.close())
	},
	addEventListener: (type, listener) => socket.addEventListener(type, listener)
})

const isUpgrade = (value: unknown): value is WorkerSocket =>
	Predicate.hasProperty(value, "accept") &&
	typeof value.accept === "function" &&
	Predicate.hasProperty(value, "close") &&
	typeof value.close === "function" &&
	Predicate.hasProperty(value, "send") &&
	typeof value.send === "function" &&
	Predicate.hasProperty(value, "addEventListener") &&
	typeof value.addEventListener === "function" &&
	Predicate.hasProperty(value, "binaryType") &&
	(value.binaryType === "arraybuffer" || value.binaryType === "blob")

/** Never include a request, its headers, a server's close reason or a fetch error in a transport diagnostic. */
class GateFailure extends Data.TaggedError("GateFailure")<{
	readonly reason: SocketFault
}> {}

/** HTTP Switching Protocols.
 * @formatConstant HTTP status 101 (RFC 9110 section 15.2.2)
 */
const switchingProtocols = 101

/**
 * Workers can reject error mode before dispatch. Manual mode never forwards the credential
 * to a redirect target. Only an HTTP 101 with a binary socket crosses into the driver.
 */
const dial = (reach: GateReach, signal: AbortSignal): Promise<Upgrade> => {
	const { endpoint, authorization, fetch: upgrade } = reach
	const target = new URL(endpoint)
	if (
		target.protocol !== "https:" ||
		target.username !== "" ||
		target.password !== "" ||
		target.hash !== ""
	) {
		return Promise.reject(new GateFailure({ reason: "upgrade" }))
	}
	return upgrade(endpoint, {
		headers: { upgrade: "websocket", authorization: Redacted.value(authorization) },
		redirect: "manual",
		signal
	}).then((response) =>
		response.status === switchingProtocols &&
		Predicate.hasProperty(response, "webSocket") &&
		isUpgrade(response.webSocket)
			? binary(response.webSocket)
			: Promise.reject(new GateFailure({ reason: "upgrade" }))
	)
}

/** Every session and every CancelRequest opens a separate authenticated socket. */
export class GateStream extends PgSocket {
	constructor(reach: GateReach) {
		super(
			(signal) => dial(reach, signal),
			(reason) => new GateFailure({ reason })
		)
	}
}
