import { Effect, Option, Predicate, String as Str } from "effect"
import { WebSocketFailed } from "#adapter/errors/failures.ts"
import type { PgWebSocket } from "#adapter/types/driver.ts"

/** What a listener of a fetch-upgraded WebSocket is handed. */
type Listener = (event: unknown) => void

/**
 * The WebSocket a fetch-upgrade runtime (such as Cloudflare Workers' `Response.webSocket`) attaches to a `101 Switching
 * Protocols` response. Its `binaryType` may default to `"blob"`, so `fetchWebSocket` sets `"arraybuffer"` before
 * calling `accept()`.
 */
export interface FetchUpgradedWebSocket {
	binaryType: "arraybuffer" | "blob"
	readonly accept: () => void
	readonly send: (data: Uint8Array) => void
	readonly close: () => void
	readonly addEventListener: (
		type: "message" | "close" | "error",
		listener: (event: unknown) => void
	) => void
}

/** Whether `value` implements the runtime `FetchUpgradedWebSocket` shape attached to a `101` response. */
const isFetchUpgradedWebSocket = (value: unknown): value is FetchUpgradedWebSocket =>
	typeof value === "object" &&
	value !== null &&
	Predicate.hasProperty(value, "accept") &&
	typeof value.accept === "function" &&
	Predicate.hasProperty(value, "send") &&
	typeof value.send === "function" &&
	Predicate.hasProperty(value, "close") &&
	typeof value.close === "function" &&
	Predicate.hasProperty(value, "addEventListener") &&
	typeof value.addEventListener === "function"

/**
 * RFC 6455 section 7.4.1: the close code of a connection closed with no close frame.
 *
 * @formatConstant a WebSocket close code (1006, abnormal closure)
 */
const abnormalClosure = 1006

/**
 * RFC 9110 section 15.2.2: the HTTP status code of an accepted protocol upgrade.
 *
 * @formatConstant an HTTP status code (101, Switching Protocols)
 */
const switchingProtocols = 101

/**
 * How a `PgWebSocket` is opened through a `fetch` upgrade request: the `fetch` that sends it and the headers it carries
 * beside `upgrade: websocket`, none an empty record.
 */
export type FetchWebSocketOptions = Readonly<{
	readonly fetch: typeof globalThis.fetch
	readonly headers: Readonly<Record<string, string>>
}>

/**
 * Where a fetch-upgraded connection stands: its upgrade under way; closed by its caller before the upgrade answered,
 * so the socket it answers is closed at once; or open, its socket accepted. Only an open connection holds a socket.
 */
type Connection =
	| Readonly<{ kind: "upgrading" }>
	| Readonly<{ kind: "closedEarly" }>
	| Readonly<{ kind: "open"; socket: FetchUpgradedWebSocket }>

/** Extracts the runtime WebSocket from a `101` response, or none for any other status or missing socket. */
const upgradedOf = (response: Response): Option.Option<FetchUpgradedWebSocket> =>
	response.status === switchingProtocols &&
	Predicate.hasProperty(response, "webSocket") &&
	isFetchUpgradedWebSocket(response.webSocket)
		? Option.some(response.webSocket)
		: Option.none()

/** Rewrites `wss:`/`ws:` to `https:`/`http:` as `fetch` requires for WebSocket upgrade requests. */
const httpUrlOf = (url: string): string =>
	Str.startsWith("wss:")(url)
		? Str.replace("wss:", "https:")(url)
		: Str.startsWith("ws:")(url)
			? Str.replace("ws:", "http:")(url)
			: url

/**
 * Opens a `PgWebSocket` through a `fetch` implementation with `Upgrade: websocket` and the caller's request headers
 * (such as `Authorization`), for runtimes whose `new WebSocket(url)` cannot attach headers but whose `fetch` answers a
 * `101` response carrying `.webSocket` (e.g. Cloudflare Workers).
 *
 * The upgrade begins after a yield (`Effect.yieldNow`) so every listener grizzle attaches synchronously after
 * construction observes refusal events. Any non-101 response, missing `webSocket`, or fetch error dispatches `error`
 * followed by an unclean `close` (code 1006) whose reason names only the status or error, never any request header.
 */
export const fetchWebSocket =
	(options: FetchWebSocketOptions) =>
	(url: string): PgWebSocket => {
		const listeners = new Map<string, ReadonlyArray<Listener>>()
		const dispatch = (type: string, event: unknown) => {
			for (const listener of listeners.get(type) ?? []) {
				listener(event)
			}
		}
		let connection: Connection = { kind: "upgrading" }
		const refused = (reason: string) => {
			dispatch("error", {})
			dispatch("close", { code: abnormalClosure, reason, wasClean: false })
		}
		const accepted = (socket: FetchUpgradedWebSocket) => {
			socket.binaryType = "arraybuffer"
			socket.accept()
			const closedEarly = connection.kind === "closedEarly"
			connection = { kind: "open", socket }
			socket.addEventListener("message", (event) => dispatch("message", event))
			socket.addEventListener("close", (event) => dispatch("close", event))
			socket.addEventListener("error", (event) => dispatch("error", event))
			if (closedEarly) {
				socket.close()
			} else {
				dispatch("open", {})
			}
		}
		const invokeFetch = options.fetch
		const upgrade = Effect.tryPromise({
			try: (): Promise<Response> =>
				invokeFetch(httpUrlOf(url), {
					headers: {
						...options.headers,
						upgrade: "websocket"
					}
				}),
			catch: (cause) => (Error.isError(cause) ? cause.message : String(cause))
		})
		Effect.runFork(
			Effect.yieldNow.pipe(
				Effect.andThen(upgrade),
				Effect.match({
					onFailure: (failed) => refused(`websocket upgrade failed: ${failed}`),
					onSuccess: (response) =>
						Option.match(upgradedOf(response), {
							onNone: () => refused(`websocket upgrade answered ${String(response.status)}`),
							onSome: accepted
						})
				})
			)
		)
		return {
			binaryType: "arraybuffer",
			addEventListener: (type, listener) => {
				listeners.set(type, [...(listeners.get(type) ?? []), listener])
			},
			send: (data) => {
				if (connection.kind !== "open") {
					throw new WebSocketFailed({
						fault: { kind: "closed", code: abnormalClosure, reason: "sent before open" }
					})
				}
				connection.socket.send(data)
			},
			close: () => {
				switch (connection.kind) {
					case "upgrading":
						connection = { kind: "closedEarly" }
						return
					case "closedEarly":
						return
					case "open":
						connection.socket.close()
						return
				}
			}
		}
	}
