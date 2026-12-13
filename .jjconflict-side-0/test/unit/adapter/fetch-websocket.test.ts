/**
 * `fetchWebSocket` (#adapter/wire/fetch-websocket.ts) opens a `PgWebSocket` through a runtime's `fetch` upgrade:
 * - rewrites `wss:`/`ws:` to `https:`/`http:`, sends `upgrade: websocket` and every caller-supplied header;
 * - sets `binaryType = "arraybuffer"` on the upgraded runtime socket strictly before `accept()`, so runtimes whose
 *   default is `"blob"` deliver binary PostgreSQL frames as `ArrayBuffer`s in order;
 * - on a non-101 response, a 101 carrying no `webSocket`, or a rejected fetch, dispatches `error` followed by an
 *   unclean `close` (code 1006) whose reason names only the status or error and never any request header.
 *
 * Oracle: RFC 6455 section 7.4.1 (close code 1006), RFC 9110 section 15.2.2 (101 Switching Protocols), and the
 * `websocket_standard_binary_type` specification (binary frames arrive as Blobs unless `binaryType` is `"arraybuffer"`
 * before `accept()`).
 */
import { assert } from "@bjornpagen/testing/assert"
import { array, bytes, type Gen, int } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Predicate, String as Str } from "effect"
import { type FetchUpgradedWebSocket, fetchWebSocket } from "#adapter/wire/fetch-websocket.ts"

/** The binary frames a server sends over one upgraded socket: one to eight, including an empty frame. */
const framesGen: Gen<ReadonlyArray<Uint8Array>> = array(bytes({ min: 0, max: 64 }), {
	min: 1,
	max: 8
})

/** A message event's data as the bytes of an ArrayBuffer, or none for any other payload (such as a Blob). */
const arrayBufferBytesOf = (event: unknown): Option.Option<ReadonlyArray<number>> =>
	typeof event === "object" &&
	event !== null &&
	"data" in event &&
	event.data instanceof ArrayBuffer
		? Option.some(Array.from(new Uint8Array(event.data)))
		: Option.none()

/** Recorded upgrade request metadata observed by the stubbed `fetch`. */
interface RecordedUpgrade {
	url: string
	upgrade: string | null
	token: string | null
}

/**
 * A runtime's `fetch` answering a WebSocket upgrade: records the URL and headers it received, returns a 101 carrying
 * a socket whose `binaryType` defaults to `"blob"` and delivers each frame as `ArrayBuffer` only if `"arraybuffer"`
 * was set before `accept()`.
 */
const acceptingRuntime = (
	frames: ReadonlyArray<Uint8Array>,
	recorded: RecordedUpgrade
): typeof globalThis.fetch => {
	const listeners = new Map<string, ReadonlyArray<(event: unknown) => void>>()
	const emit = (type: string, event: unknown) => {
		for (const listener of listeners.get(type) ?? []) {
			listener(event)
		}
	}
	const socket: FetchUpgradedWebSocket = {
		binaryType: "blob",
		accept: () => {
			const delivered = socket.binaryType
			Effect.runFork(
				Effect.yieldNow.pipe(
					Effect.andThen(
						Effect.sync(() => {
							for (const frame of frames) {
								emit("message", {
									data:
										delivered === "arraybuffer"
											? Uint8Array.from(frame).buffer
											: new Blob([Uint8Array.from(frame)])
								})
							}
							emit("close", { code: 1000, reason: "", wasClean: true })
						})
					)
				)
			)
		},
		send: () => undefined,
		close: () => undefined,
		addEventListener: (type, listener) => {
			listeners.set(type, [...(listeners.get(type) ?? []), listener])
		}
	}
	const answer = Object.assign(
		Object.defineProperty(new Response(null), "status", { value: 101 }),
		{ webSocket: socket }
	)
	const stub: typeof globalThis.fetch = function (this: unknown, input, init) {
		if (this !== undefined && this !== globalThis) {
			throw new TypeError("Illegal invocation: fetch called with invalid receiver")
		}
		recorded.url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
		const headers = new Headers(init?.headers)
		recorded.upgrade = headers.get("upgrade")
		recorded.token = headers.get("x-upgrade-token")
		return Promise.resolve(answer)
	}
	return stub
}

/**
 * A generated upgrade refusal: an arbitrary non-101 HTTP status carrying a socket, so its status alone refuses it, a 101
 * without `.webSocket`, or a fetch error.
 */
type RefusalCase =
	| { readonly kind: "http-status"; readonly status: number }
	| { readonly kind: "missing-socket" }
	| { readonly kind: "fetch-rejected" }

const refusalGen: Gen<RefusalCase> = (source) => {
	const arm = source.draw(int(0, 2))
	if (arm === 0) {
		return { kind: "http-status", status: source.draw(int(200, 599)) }
	}
	return arm === 1 ? { kind: "missing-socket" } : { kind: "fetch-rejected" }
}

/** A synthetic header secret that must never leak into a close reason. */
const syntheticSecret = "synthetic-upgrade-token"

/**
 * A socket a refused upgrade's response carries anyway: accepted, it closes cleanly after a yield, so a refusal that
 * accepted it would dispatch `open` and a clean `close` where the refusal's `error` and unclean `close` belong.
 */
const strayWebSocket = (): FetchUpgradedWebSocket => {
	const listeners = new Map<string, ReadonlyArray<(event: unknown) => void>>()
	return {
		binaryType: "blob",
		accept: () => {
			Effect.runFork(
				Effect.yieldNow.pipe(
					Effect.andThen(
						Effect.sync(() => {
							for (const listener of listeners.get("close") ?? []) {
								listener({ code: 1000, reason: "", wasClean: true })
							}
						})
					)
				)
			)
		},
		send: () => undefined,
		close: () => undefined,
		addEventListener: (type, listener) => {
			listeners.set(type, [...(listeners.get(type) ?? []), listener])
		}
	}
}

/** A runtime `fetch` exhibiting one refusal case. */
const refusingRuntime = (refusal: RefusalCase): typeof globalThis.fetch => {
	switch (refusal.kind) {
		case "http-status":
			return () =>
				Promise.resolve(
					Object.assign(new Response(null, { status: refusal.status }), {
						webSocket: strayWebSocket()
					})
				)
		case "missing-socket":
			return () =>
				Promise.resolve(Object.defineProperty(new Response(null), "status", { value: 101 }))
		case "fetch-rejected":
			return () => Promise.reject(new TypeError("network down"))
	}
}

/** Extracts close-event fields without type assertions. */
const closeInfoOf = (
	event: unknown
): Readonly<{ code: number; reason: string; wasClean: boolean }> => ({
	code: Predicate.hasProperty(event, "code") && typeof event.code === "number" ? event.code : -1,
	reason:
		Predicate.hasProperty(event, "reason") && typeof event.reason === "string" ? event.reason : "",
	wasClean: Predicate.hasProperty(event, "wasClean") && event.wasClean === true
})

export const fetchWebSocketDeliversArrayBuffersAndForwardsHeaders = property.explore(framesGen, {
	needs: {},
	situations: ["one frame", "several frames", "an empty frame"],
	check: (_resources, c) => (frames) =>
		Effect.gen(function* () {
			c.note(frames.length === 1 ? "one frame" : "several frames")
			if (Arr.some(frames, (frame) => frame.length === 0)) {
				c.note("an empty frame")
			}
			const recorded: RecordedUpgrade = {
				url: "",
				upgrade: null,
				token: null
			}
			const socket = fetchWebSocket({
				fetch: acceptingRuntime(frames, recorded),
				headers: { "x-upgrade-token": syntheticSecret }
			})("wss://db.example/")
			const events: Array<string> = []
			const received: Array<unknown> = []
			socket.addEventListener("open", () => {
				events.push("open")
			})
			socket.addEventListener("message", (event) => {
				received.push(event)
			})
			yield* Effect.callback<void>((resume) => {
				socket.addEventListener("close", () => {
					events.push("close")
					resume(Effect.void)
				})
			})
			assert.equal(recorded.url, "https://db.example/", "wss: is rewritten to https: for fetch")
			assert.equal(recorded.upgrade, "websocket", "Upgrade: websocket header is sent")
			assert.equal(
				recorded.token,
				syntheticSecret,
				"caller headers are forwarded on the upgrade request"
			)
			assert.deepEqual(events, ["open", "close"], "open fires before close")
			assert.deepEqual(
				Arr.map(received, arrayBufferBytesOf),
				Arr.map(frames, (frame) => Option.some(Array.from(frame))),
				"every binary frame arrives as an ArrayBuffer of its bytes, in order"
			)
		}),
	oracle: {
		kind: "specification",
		name: "Workers' websocket_standard_binary_type: binary frames arrive as Blobs unless binaryType is arraybuffer before accept()"
	},
	kept: [],
	kills: [
		{
			file: "packages/grizzle/src/adapter/wire/fetch-websocket.ts",
			original: '\t\t\tsocket.binaryType = "arraybuffer"',
			replacement: '\t\t\tsocket.binaryType = "blob"',
			why: "Every binary frame arrives as a Blob, which grizzle reads as a text frame and closes the connection on."
		},
		{
			file: "packages/grizzle/src/adapter/wire/fetch-websocket.ts",
			original: "\t\t\t\t\t\t...options.headers,",
			replacement: "",
			why: "Caller headers are dropped from the upgrade request."
		},
		{
			file: "packages/grizzle/src/adapter/wire/fetch-websocket.ts",
			original: "\t\t\t\tinvokeFetch(httpUrlOf(url), {",
			replacement: "\t\t\t\toptions.fetch(httpUrlOf(url), {",
			why: "Calling fetch as a method on options passes options as `this`, which throws TypeError: Illegal invocation in WebIDL runtimes like Cloudflare Workers."
		}
	]
})

export const fetchWebSocketRefusesNon101AndFetchFailures = property.explore(refusalGen, {
	needs: {},
	situations: ["http-status", "missing-socket", "fetch-rejected"],
	check: (_resources, c) => (refusal) =>
		Effect.gen(function* () {
			c.note(refusal.kind)
			const socket = fetchWebSocket({
				fetch: refusingRuntime(refusal),
				headers: { "x-upgrade-token": syntheticSecret }
			})("wss://db.example/")
			const events: Array<string> = []
			const closed = yield* Effect.callback<
				Readonly<{ code: number; reason: string; wasClean: boolean }>
			>((resume) => {
				socket.addEventListener("error", () => {
					events.push("error")
				})
				socket.addEventListener("close", (event) => {
					events.push("close")
					resume(Effect.succeed(closeInfoOf(event)))
				})
			})
			assert.deepEqual(events, ["error", "close"], "error is dispatched before close")
			assert.equal(closed.code, 1006, "refused upgrade closes with RFC 6455 code 1006")
			assert.equal(closed.wasClean, false, "refused upgrade close is not clean")
			assert.ok(
				!Str.includes(syntheticSecret)(closed.reason),
				"close reason never leaks request header secrets"
			)
		}),
	oracle: {
		kind: "specification",
		name: "RFC 6455 section 7.4.1 (1006 abnormal closure) and RFC 9110 section 15.2.2 (101 Switching Protocols)"
	},
	kept: [],
	kills: [
		{
			file: "packages/grizzle/src/adapter/wire/fetch-websocket.ts",
			original: "\tresponse.status === switchingProtocols &&",
			replacement: "\tresponse.status >= switchingProtocols &&",
			why: "A response of a status past 101 carrying a socket is accepted: it dispatches open and a clean close where the refusal's error and unclean close belong."
		}
	]
})
