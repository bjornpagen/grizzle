/**
 * By-construction process-survival proofs for every database, socket, stream, timer and background boundary in
 * `packages/run`:
 * - `copyInOf` attaches `error`/`finish`/`close` listeners before `client.query(stream)` and guards `pump` + close
 *   + interrupt `destroy`, so a dead COPY client, throwing chunk iterator or clean FIN fails typed (`StatementFailed`)
 *   with zero uncaught errors;
 * - `backgroundOf` on `Freezable` absorbs defects so `host.waitUntil` never receives a rejecting Promise;
 * - `lessorOf` turns synchronous throws from `opener.open()` into typed `Unavailable` and absorbs synchronous throws
 *   from `opener.end()` / `opener.destroy()`;
 * - `cancelRequest` guards every socket and TLS callback (`netConnect`, `write`, `createSecureContext`, `tlsConnect`,
 *   `end`, `destroy`) and keeps permanent `'error'` listeners so a broken CA or peer RST during cancellation never
 *   exits the process;
 * - `tls-probe` keeps permanent `'error'` listeners across the TCP->TLS handover and guards `tlsConnect`, returning a
 *   typed `Failed` handshake on peer RST or invalid CA.
 *
 * @unit process-survival boundaries of packages/run (layers.ts, lessor.ts, reach.ts, tls-probe.ts)
 */
import { createServer, type Server, type Socket } from "node:net"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Duration, Effect, Redacted, Result, type Scope, String as Str } from "effect"
import { GateStream, type GateReach } from "#run/gate.ts"
import { type CopySubmitter, copyInOf } from "#run/layers.ts"
import { backgroundOf, lessorOf } from "#run/lessor.ts"
import { cancelRequest } from "#run/reach.ts"
import { probe } from "#run/tls-probe.ts"

/** Starts a loopback TCP server handling each connection with `onConn`, closing all sockets when the scope ends. */
const loopbackServer = (
	onConn: (socket: Socket) => void
): Effect.Effect<number, never, Scope.Scope> =>
	Effect.acquireRelease(
		Effect.callback<{ readonly server: Server; readonly sockets: Set<Socket> }>((resume) => {
			const sockets = new Set<Socket>()
			const server = createServer((sock) => {
				sockets.add(sock)
				sock.once("close", () => {
					sockets.delete(sock)
				})
				onConn(sock)
			})
			server.once("error", (err) => resume(Effect.die(err)))
			server.listen(0, "127.0.0.1", () => resume(Effect.succeed({ server, sockets })))
		}),
		({ server, sockets }) =>
			Effect.callback<void>((resume) => {
				for (const sock of sockets) {
					sock.destroy()
				}
				server.close(() => resume(Effect.void))
			})
	).pipe(
		Effect.map(({ server }) => {
			const addr = server.address()
			if (addr === null || typeof addr === "string") {
				assert.fail("loopback TCP server has numeric port")
			}
			return addr.port
		})
	)

/** Calls a named method on an unknown stream object when present. */
const invokeMethod = (target: object, name: string, arg: unknown): void => {
	const method: unknown = Reflect.get(target, name)
	if (typeof method === "function") {
		Reflect.apply(method, target, [arg])
	}
}

/** Fake CopySubmitter whose `query(stream)` runs `onQuery` on the submitted CopyStreamQuery. */
const fakeCopyClient = (onQuery: (stream: object) => void): CopySubmitter => ({
	query: (stream) => {
		onQuery(stream)
		return stream
	}
})

export const runtimeBoundariesNeverTurnDatabaseOrSocketEventsIntoProcessExits = property.exhaust(
	finite((source) =>
		source.draw(
			element([
				"copyDeadSyncEmit",
				"copySyncThrow",
				"copyThrowingChunks",
				"copyCleanClose",
				"backgroundFreezableDefect",
				"lessorSyncThrows",
				"gateCancel",
				"gateRefuses",
				"gateRedirect",
				"gateSendFailure",
				"gateOverflow",
				"gateUrl",
				"gateText",
				"gateFetchFailure",
				"cancelBrokenCaAndRst",
				"tlsProbeRstAfterSslAccept"
			] as const)
		)
	),
	{
		needs: {},
		situations: [],
		check: () => (scenario) =>
			Effect.scoped(
				Effect.gen(function* () {
					const escaped: Array<unknown> = []
					const onEscaped = (reason: unknown): void => {
						escaped.push(reason)
					}
					yield* Effect.acquireRelease(
						Effect.sync(() => {
							process.on("unhandledRejection", onEscaped)
							process.on("uncaughtException", onEscaped)
						}),
						() =>
							Effect.sync(() => {
								process.off("unhandledRejection", onEscaped)
								process.off("uncaughtException", onEscaped)
							})
					)

					switch (scenario) {
						case "copyDeadSyncEmit": {
							const client = fakeCopyClient((stream) => {
								invokeMethod(stream, "handleError", new Error("Connection terminated"))
							})
							const out = yield* copyInOf(client)("COPY t FROM STDIN", [
								new Uint8Array([97, 10])
							]).pipe(Effect.result)
							assert.ok(
								Result.isFailure(out) && out.failure.failure.tag === "Lost",
								"synchronous COPY stream error fails typed as Lost without uncaught error event"
							)
							break
						}
						case "copySyncThrow": {
							const client = fakeCopyClient(() => {
								throw new Error("client already ended")
							})
							const out = yield* copyInOf(client)("COPY t FROM STDIN", []).pipe(Effect.result)
							assert.ok(
								Result.isFailure(out) && out.failure.failure.tag === "Lost",
								"synchronous throw from client.query(copyFrom) fails typed as Lost"
							)
							break
						}
						case "copyThrowingChunks": {
							const client = fakeCopyClient(() => undefined)
							const badChunks: Iterable<Uint8Array> = {
								[Symbol.iterator]: () => ({
									next: () => {
										throw new Error("chunk encoder failed")
									}
								})
							}
							const out = yield* copyInOf(client)("COPY t FROM STDIN", badChunks).pipe(
								Effect.result
							)
							assert.ok(
								Result.isFailure(out) && out.failure.failure.tag === "Lost",
								"synchronous throw from COPY chunk iterator fails typed as Lost"
							)
							break
						}
						case "copyCleanClose": {
							const client = fakeCopyClient((stream) => {
								queueMicrotask(() => {
									invokeMethod(stream, "emit", "close")
								})
							})
							const out = yield* copyInOf(client)("COPY t FROM STDIN", []).pipe(Effect.result)
							assert.ok(
								Result.isFailure(out) && out.failure.failure.tag === "Lost",
								"COPY stream closing cleanly before finish settles typed as Lost instead of hanging"
							)
							break
						}
						case "backgroundFreezableDefect": {
							const waited: Array<Promise<unknown>> = []
							const bg = backgroundOf({
								tag: "Freezable",
								waitUntil: (p) => {
									waited.push(p)
								}
							})
							yield* bg(Effect.die(new Error("background defect")))
							assert.equal(waited.length, 1, "Freezable hands one promise to waitUntil")
							const settled = yield* Effect.promise(() =>
								Arr.getUnsafe(waited, 0).then(
									() => "fulfilled" as const,
									() => "rejected" as const
								)
							)
							assert.equal(
								settled,
								"fulfilled",
								"Freezable waitUntil receives a non-rejecting promise even when background work dies"
							)
							break
						}
						case "lessorSyncThrows": {
							const brokenOpen = lessorOf<string>(
								{
									open: () => {
										throw new Error("sync open fault")
									},
									end: () => undefined,
									destroy: () => undefined,
									watchIdle: () => () => undefined
								},
								{ kind: "none" }
							)
							const acq = yield* brokenOpen.acquire.pipe(Effect.result)
							assert.ok(
								Result.isFailure(acq) && acq.failure.phase === "connect",
								"synchronous opener.open() throw maps to typed Unavailable(connect)"
							)

							const brokenTeardown = lessorOf<string>(
								{
									open: () => Promise.resolve("c1"),
									end: () => {
										throw new Error("sync end fault")
									},
									destroy: () => {
										throw new Error("sync destroy fault")
									},
									watchIdle: () => () => undefined
								},
								{ kind: "none" }
							)
							const { client: c } = yield* brokenTeardown.acquire
							brokenTeardown.give(c)
							brokenTeardown.end(c)
							brokenTeardown.closeAll()
							break
						}
						case "gateCancel":
						case "gateRefuses":
						case "gateRedirect":
						case "gateSendFailure":
						case "gateOverflow":
						case "gateUrl":
						case "gateText":
						case "gateFetchFailure": {
							const frames: Array<ReadonlyArray<number>> = []
							const requests: Array<string> = []
							const events = new EventTarget()
							const secret = "Bearer fixture"
							let limit = 0
							const socket = {
								binaryType: "blob",
								accept: () => requests.push(socket.binaryType),
								addEventListener: events.addEventListener.bind(events),
								send: (bytes: Uint8Array) => {
									frames.push(Array.from(bytes))
									if (scenario === "gateSendFailure") {
										throw new Error(secret)
									}
									if (scenario === "gateOverflow") {
										events.dispatchEvent(
											Object.assign(new Event("message"), { data: new ArrayBuffer(limit) })
										)
									} else if (scenario === "gateText") {
										events.dispatchEvent(Object.assign(new Event("message"), { data: secret }))
									} else {
										events.dispatchEvent(Object.assign(new Event("close"), { wasClean: true }))
									}
								},
								close: () => requests.push("closed")
							}
							const reach: GateReach = {
								tag: "Gate",
								database: "db",
								endpoint:
									scenario === "gateUrl"
										? "https://gate.invalid/#fragment"
										: "https://gate.invalid/",
								authorization: Redacted.make(secret),
								fetch: (url, opt) => {
									requests.push(
										typeof url === "string" ? url : "unexpected URL type",
										String(opt?.redirect),
										String(new Headers(opt?.headers).get("authorization"))
									)
									if (scenario === "gateFetchFailure") {
										return Promise.reject(new Error(secret))
									}
									if (scenario === "gateRefuses") {
										return Promise.resolve(new Response(secret, { status: 403 }))
									}
									if (scenario === "gateRedirect") {
										return Promise.resolve(Response.redirect("https://elsewhere.invalid/", 307))
									}
									return Promise.resolve(
										Object.defineProperties(new Response(), {
											status: { value: 101 },
											webSocket: { value: socket }
										})
									)
								}
							}
							const writeFault =
								scenario === "gateText" ||
								scenario === "gateSendFailure" ||
								scenario === "gateOverflow"
							if (scenario === "gateCancel") {
								const answer = yield* cancelRequest(reach)({ pid: 42, secret: 99 }).pipe(
									Effect.timeoutOption(Duration.seconds(2))
								)
								assert.equal(
									answer._tag,
									"Some",
									"the peer closing the cancel socket settles cancellation"
								)
								assert.deepEqual(
									frames,
									[[0, 0, 0, 16, 4, 210, 22, 46, 0, 0, 0, 42, 0, 0, 0, 99]],
									"one complete CancelRequest before close"
								)
							} else {
								const fault = yield* Effect.callback<string>((resume) => {
									const stream = new GateStream(reach)
									limit = stream.readableHighWaterMark
									stream.on("error", (e) => resume(Effect.succeed(String(e))))
									stream.once("connect", () => {
										stream.write(Buffer.from([1]))
									})
									stream.ref().unref().setKeepAlive().setNoDelay().connect().connect()
									return Effect.sync(() => {
										stream.destroy()
									})
								}).pipe(Effect.timeoutOption(Duration.seconds(2)))
								assert.ok(
									fault._tag === "Some" && !Str.includes(secret)(fault.value),
									"transport errors never echo a credential"
								)
								assert.equal(
									frames.length,
									writeFault ? 1 : 0,
									"only an accepted socket is written"
								)
							}
							assert.deepEqual(
								requests,
								scenario === "gateUrl"
									? []
									: [
											reach.endpoint,
											"manual",
											secret,
											...(writeFault || scenario === "gateCancel" ? ["arraybuffer", "closed"] : [])
										],
								"an authenticated upgrade accepts binary data and never follows a redirect"
							)
							break
						}
						case "cancelBrokenCaAndRst": {
							const port = yield* loopbackServer((sock) => {
								sock.once("data", () => {
									sock.write(Buffer.from("S"))
								})
							})
							const cancelled = yield* cancelRequest({
								tag: "Network",
								host: "127.0.0.1",
								port,
								database: "db",
								servername: "127.0.0.1",
								ca: ["-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----\n"],
								routing: { tag: "Direct" }
							})({ pid: 42, secret: 99 }).pipe(Effect.timeoutOption(Duration.millis(500)))
							assert.equal(
								cancelled._tag,
								"Some",
								"cancelRequest settles cleanly instead of hanging or throwing on tlsConnect error"
							)
							break
						}
						case "tlsProbeRstAfterSslAccept": {
							const port = yield* loopbackServer((sock) => {
								sock.once("data", () => {
									sock.write(Buffer.from("S"), () => {
										sock.resetAndDestroy()
									})
								})
							})
							const syncErr = yield* probe(
								{
									host: "127.0.0.1",
									port,
									servername: "127.0.0.1",
									trust: { tag: "SystemRoots" }
								},
								"policy"
							)
							assert.equal(
								syncErr.tag,
								"Failed",
								"tls-probe returns typed Failed handshake on synchronous tlsConnect throw"
							)
							const rstErr = yield* probe(
								{
									host: "127.0.0.1",
									port,
									servername: "localhost",
									trust: { tag: "SystemRoots" }
								},
								"policy"
							)
							assert.equal(
								rstErr.tag,
								"Failed",
								"tls-probe returns typed Failed handshake on immediate peer RST after SSLRequest S"
							)
							break
						}
					}

					yield* Effect.yieldNow
					assert.equal(
						escaped.length,
						0,
						`scenario ${scenario}: zero unhandledRejection events (saw ${String(escaped.length)})`
					)
				})
			),
		oracle: {
			kind: "specification",
			name: "packages/run process-survival boundaries: zero unhandledRejection or uncaught EventEmitter errors across COPY, backgroundOf, lessorOf, cancelRequest and tls-probe"
		},
		box: "synthetic COPY stream faults, Freezable background defects, synchronous lessor opener throws, Gate upgrade, cancellation, overflow and framing failures, invalid-CA cancelRequest, and immediate-RST tls-probe",
		kept: [],
		kills: [
			{
				file: "packages/run/src/gate.ts",
				original: 'redirect: "manual"',
				replacement: 'redirect: "error"',
				why: "The deployed Worker rejects error mode before the WebSocket upgrade reaches the gate."
			},
			{
				file: "packages/run/src/layers.ts",
				original: "const stream = copyFrom(copy)\n\t\t\tconst fail = (cause: unknown): void => {",
				replacement:
					"const stream = client.query(copyFrom(copy))\n\t\t\tconst fail = (cause: unknown): void => {",
				why: "Submitting copyFrom before attaching stream.on('error', fail) lets a dead client's synchronous error emit uncaught."
			},
			{
				file: "packages/run/src/lessor.ts",
				original:
					'\t\t\tcase "Freezable":\n\t\t\t\treturn Effect.sync(() =>\n\t\t\t\t\thost.waitUntil(\n\t\t\t\t\t\tEffect.runPromise(guarded).then(\n\t\t\t\t\t\t\t() => undefined,\n\t\t\t\t\t\t\t() => undefined\n\t\t\t\t\t\t)\n\t\t\t\t\t)\n\t\t\t\t)',
				replacement:
					'\t\t\tcase "Freezable":\n\t\t\t\treturn Effect.sync(() => host.waitUntil(Effect.runPromise(work)))',
				why: "Passing raw Effect.runPromise(work) to Freezable waitUntil hands a rejecting Promise when background work dies."
			},
			{
				file: "packages/run/src/lessor.ts",
				original:
					"\t\t\ttry {\n\t\t\t\topened = opener.open()\n\t\t\t} catch (cause) {\n\t\t\t\tonRejected(cause)\n\t\t\t\treturn Effect.void\n\t\t\t}",
				replacement: "\t\t\topened = opener.open()",
				why: "Letting opener.open() throw synchronously escapes Effect.callback as a defect instead of Unavailable(connect)."
			},
			{
				file: "packages/run/src/reach.ts",
				original:
					'\t\t\t\t\t\ttry {\n\t\t\t\t\t\t\tconst secure = tlsConnect(\n\t\t\t\t\t\t\t\t{\n\t\t\t\t\t\t\t\t\tsocket: raw,\n\t\t\t\t\t\t\t\t\t...tlsPolicy,\n\t\t\t\t\t\t\t\t\tsecureContext: createSecureContext({ ...tlsPolicy, ca: [...reach.ca] }),\n\t\t\t\t\t\t\t\t\tservername: reach.servername,\n\t\t\t\t\t\t\t\t\trejectUnauthorized: true\n\t\t\t\t\t\t\t\t},\n\t\t\t\t\t\t\t\t() => {\n\t\t\t\t\t\t\t\t\ttry {\n\t\t\t\t\t\t\t\t\t\tsecure.end(request)\n\t\t\t\t\t\t\t\t\t} catch {\n\t\t\t\t\t\t\t\t\t\tdestroyAll()\n\t\t\t\t\t\t\t\t\t}\n\t\t\t\t\t\t\t\t}\n\t\t\t\t\t\t\t)\n\t\t\t\t\t\t\tsockets.unshift(secure)\n\t\t\t\t\t\t\tsecure.on("error", destroyAll)\n\t\t\t\t\t\t\tsecure.once("close", finish)\n\t\t\t\t\t\t} catch {\n\t\t\t\t\t\t\tdestroyAll()\n\t\t\t\t\t\t}',
				replacement:
					'\t\t\t\t\t\tconst secure = tlsConnect(\n\t\t\t\t\t\t\t{\n\t\t\t\t\t\t\t\tsocket: raw,\n\t\t\t\t\t\t\t\t...tlsPolicy,\n\t\t\t\t\t\t\t\tsecureContext: createSecureContext({ ...tlsPolicy, ca: [...reach.ca] }),\n\t\t\t\t\t\t\t\tservername: reach.servername,\n\t\t\t\t\t\t\t\trejectUnauthorized: true\n\t\t\t\t\t\t\t},\n\t\t\t\t\t\t\t() => {\n\t\t\t\t\t\t\t\tsecure.end(request)\n\t\t\t\t\t\t\t}\n\t\t\t\t\t\t)\n\t\t\t\t\t\tsockets.unshift(secure)\n\t\t\t\t\t\tsecure.on("error", destroyAll)\n\t\t\t\t\t\tsecure.once("close", finish)',
				why: "Leaving createSecureContext/tlsConnect unguarded inside raw.once('data') throws an uncaughtException on malformed CA PEM."
			},
			{
				file: "packages/run/src/tls-probe.ts",
				original:
					'\t\ttry {\n\t\t\ttls = tlsConnect(\n\t\t\t\t{\n\t\t\t\t\tsocket,\n\t\t\t\t\tservername: target.servername,\n\t\t\t\t\trejectUnauthorized: false,\n\t\t\t\t\t...trust,\n\t\t\t\t\t...(offer === "policy" ? tlsPolicy : {})\n\t\t\t\t},\n\t\t\t\t() => {\n\t\t\t\t\ttls.removeListener("close", closed)\n\t\t\t\t\tif (settled) {\n\t\t\t\t\t\treturn\n\t\t\t\t\t}\n\t\t\t\t\tsettled = true\n\t\t\t\t\tresume(Effect.succeed(tls))\n\t\t\t\t}\n\t\t\t)\n\t\t} catch (cause) {\n\t\t\tsocket.destroy()\n\t\t\tfinishFail(`handshake: ${messageOf(cause)}`)\n\t\t\treturn Effect.void\n\t\t}',
				replacement:
					'\t\ttls = tlsConnect(\n\t\t\t{\n\t\t\t\tsocket,\n\t\t\t\tservername: target.servername,\n\t\t\t\trejectUnauthorized: false,\n\t\t\t\t...trust,\n\t\t\t\t...(offer === "policy" ? tlsPolicy : {})\n\t\t\t},\n\t\t\t() => {\n\t\t\t\ttls.removeListener("close", closed)\n\t\t\t\tif (settled) {\n\t\t\t\t\treturn\n\t\t\t\t}\n\t\t\t\tsettled = true\n\t\t\t\tresume(Effect.succeed(tls))\n\t\t\t}\n\t\t)',
				why: "Unguarded tlsConnect throws synchronously on an invalid CA PEM instead of returning a typed Failed handshake."
			}
		]
	}
)
