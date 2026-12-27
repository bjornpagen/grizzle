/**
 * Shared L4 TCP-to-Unix-socket PostgreSQL v3 wire proxy for CLI migration tests (`test/pg/cli`):
 * observes post-startup wire round trips (`inFlight: 0 -> 1` on `'Q'`/`'S'` against server `'Z'`),
 * decodes every transmitted client SQL query (`'Q'` Simple Query and `'P'` Parse) and server
 * `'C'` CommandComplete tag directly from the PostgreSQL v3 framing, supports fast passthrough,
 * FIFO WAN latency delay, read-side backpressure pacing, deterministic post-commit TCP severing,
 * frame-accurate Flight 2 mid-flight / post-COMMIT reply cuts, and pre-query pause hooks for
 * mid-statement process kills.
 */

import { Buffer } from "node:buffer"
import { createConnection, createServer, type Server, type Socket } from "node:net"
import { contractId, readCanonical, textOf } from "@bjornpagen/grizzle-engine/protocol"
import { sha256 } from "@bjornpagen/grizzle-text/sha256"
import { assert } from "@bjornpagen/testing/assert"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import type { PgMember } from "@bjornpagen/testing/resources"
import {
	Array as Arr,
	Duration,
	Effect,
	FileSystem,
	Option,
	Order,
	Predicate,
	type Scope,
	Stream,
	String as Str
} from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { copied } from "#test/pg/cli/cli.fixtures.ts"
import { copyTree } from "#test/support/files.ts"

/** Wire statistics and SQL transcript observed independently by the TCP proxy. */
interface WireStats {
	readonly roundTrips: number
	readonly queryMessages: number
	readonly readyMessages: number
	readonly clientBytes: number
	readonly queries: ReadonlyArray<string>
	readonly queryRoundTrips: ReadonlyArray<number>
	readonly commands: ReadonlyArray<string>
	readonly pipelinedFlight2: boolean
	readonly serverCommittedFlight2: boolean
}

/** Handle to one running L4 PostgreSQL wire proxy on `127.0.0.1`. */
export interface PgWireProxy {
	readonly port: number
	readonly stats: () => WireStats
	readonly reset: () => void
	readonly destroyActive: () => void
}

/** Traffic shaping mode for the TCP wire proxy. */
type ProxyMode =
	| { readonly kind: "fast" }
	| { readonly kind: "wan"; readonly oneWayDelayMillis: number }
	| { readonly kind: "paced"; readonly chunkBytes: number; readonly pauseMillis: number }

/** Deterministic protocol-level observation or fault hook for the TCP wire proxy. */
type ProxyHook =
	| { readonly kind: "observe" }
	| {
			readonly kind: "cutAfterCommits"
			readonly afterMarkerSql: string
			readonly commitCount: number
	  }
	| {
			readonly kind: "pauseBeforeQuery"
			readonly matchSql: string
			readonly onMatched: () => Promise<void>
	  }
	| {
			readonly kind: "pauseOnQueries"
			readonly hooks: ReadonlyArray<{
				readonly matchSql: string
				readonly onMatched: () => Promise<void>
			}>
	  }
	| {
			readonly kind: "severOnQuery"
			readonly matchSql: string
	  }
	| {
			readonly kind: "severOnQueryIndex"
			readonly targetIndex: number
	  }
	| {
			readonly kind: "cutMidFlight2BeforeCommit"
			readonly flightFirstSql: string
			readonly dropFromSql: string
	  }
	| {
			readonly kind: "dropReplyAfterFlight2Commit"
			readonly flightFirstSql: string
			readonly cutAt:
				| { readonly kind: "beforeSetLocal" }
				| { readonly kind: "afterFileReplies"; readonly count: number }
	  }
	| {
			readonly kind: "observeFlight2Commit"
			readonly flightFirstSql: string
			readonly onCommitForwarded: (backendPid: number) => void
	  }

interface WireFrame {
	readonly tag: number
	readonly payload: Buffer
	readonly raw: Buffer
}

const frameScanner = (onFrame: (frame: WireFrame) => void) => {
	let buf: Buffer = Buffer.alloc(0)
	return (chunk: Buffer): void => {
		buf = buf.length === 0 ? Buffer.from(chunk) : Buffer.concat([buf, chunk])
		while (buf.length >= 5) {
			const tag = buf[0] ?? 0
			const len = buf.readInt32BE(1)
			const total = len + 1
			if (len < 4 || buf.length < total) {
				break
			}
			const raw = Buffer.from(buf.subarray(0, total))
			const payload = raw.subarray(5)
			buf = buf.subarray(total)
			onFrame({ tag, payload, raw })
		}
	}
}

const decodeNullTerminated = (
	buf: Buffer,
	start: number
): { readonly text: string; readonly next: number } => {
	const nul = buf.indexOf(0, start)
	if (nul === -1) {
		return { text: buf.subarray(start).toString("utf8"), next: buf.length }
	}
	return { text: buf.subarray(start, nul).toString("utf8"), next: nul + 1 }
}

const decodeClientSql = (frame: WireFrame): string => {
	if (frame.tag === 0x51) {
		return decodeNullTerminated(frame.payload, 0).text
	}
	if (frame.tag === 0x50) {
		const stmtName = decodeNullTerminated(frame.payload, 0)
		return decodeNullTerminated(frame.payload, stmtName.next).text
	}
	return ""
}

type ProxyListen =
	| { readonly kind: "tcp" }
	| { readonly kind: "unix"; readonly directory: string; readonly port: number }

const openWireProxy = (
	member: PgMember,
	mode: ProxyMode,
	hook: ProxyHook,
	listen: ProxyListen
): Effect.Effect<PgWireProxy, never, Scope.Scope> =>
	Effect.gen(function* () {
		const ctx = yield* Effect.context()
		const runSleep = (millis: number): Promise<void> =>
			Effect.runPromiseWith(ctx)(Duration.millis(millis).pipe(Effect.sleep))
		const state: {
			roundTrips: number
			queryMessages: number
			readyMessages: number
			clientBytes: number
			pipelinedFlight2: boolean
			serverCommittedFlight2: boolean
			readonly queries: Array<string>
			readonly queryRoundTrips: Array<number>
			readonly commands: Array<string>
		} = {
			roundTrips: 0,
			queryMessages: 0,
			readyMessages: 0,
			clientBytes: 0,
			pipelinedFlight2: false,
			serverCommittedFlight2: false,
			queries: [],
			queryRoundTrips: [],
			commands: []
		}
		const handle = yield* Effect.acquireRelease(
			Effect.callback<{ readonly server: Server; readonly sockets: Set<Socket> }>((resume) => {
				const sockets = new Set<Socket>()
				const socketPath = `${member.socket}/.s.PGSQL.${String(member.port)}`
				const server = createServer((clientSock) => {
					const upstream = createConnection({ path: socketPath })
					sockets.add(clientSock)
					sockets.add(upstream)
					let startupDone = false
					let startupBuf: Buffer = Buffer.alloc(0)
					let inFlight = 0
					let pacedBytes = 0
					let markerSeen = false
					let commitsAfterMarker = 0
					let cutArmed = false
					let pauseFired = false
					const firedPauseIndices = new Set<number>()
					let clientSockEnded = false
					let severed = false
					let flight2Active = false
					let flight2FirstReadySeen = false
					let flight2ServerReadiesToSkip = 0
					let flight2FileReadiesDelivered = 0
					let flight2DropClient = false
					let flight2HoldingServer = false
					let backendPid = 0
					let inTxFromBegin = false
					let txSawSetLocal = false
					let txParseCount = 0
					let lastReadyStatus = 0

					const sever = (): void => {
						if (severed) {
							return
						}
						severed = true
						clientSock.destroy()
						upstream.destroy()
					}

					/** Flushes any already-written replies to the client then sends clean FIN while closing upstream. */
					const closeAfterDeliveredReplies = (): void => {
						if (severed) {
							return
						}
						severed = true
						if (!clientSock.destroyed) {
							clientSock.end()
						}
						upstream.destroy()
					}

					const forwardDelayed = (target: Socket, afterDeliver: (buf: Buffer) => void) => {
						if (mode.kind !== "wan") {
							return (chunk: Buffer): void => {
								if (!target.destroyed) {
									target.write(chunk)
								}
								afterDeliver(chunk)
							}
						}
						const delay = mode.oneWayDelayMillis
						let tail: Promise<void> = Promise.resolve()
						return (chunk: Buffer): void => {
							const copy = Buffer.from(chunk)
							const gate = runSleep(delay)
							tail = tail.then(() =>
								gate.then(() => {
									if (!target.destroyed) {
										target.write(copy)
									}
									afterDeliver(copy)
								})
							)
						}
					}

					const toUpstream = forwardDelayed(upstream, () => undefined)
					const toClientRaw = forwardDelayed(clientSock, () => undefined)

					const isFlight2Hook =
						hook.kind === "cutMidFlight2BeforeCommit" ||
						hook.kind === "dropReplyAfterFlight2Commit" ||
						hook.kind === "observeFlight2Commit"
					const isFrameForwardHook = isFlight2Hook || hook.kind === "severOnQueryIndex"

					const handleClientFrame = (frame: WireFrame): void => {
						if (severed) {
							return
						}
						const sql = frame.tag === 0x51 || frame.tag === 0x50 ? decodeClientSql(frame) : ""
						if (sql !== "") {
							const queryIndex = state.queries.length
							const rtNum = inFlight === 0 ? state.roundTrips + 1 : state.roundTrips
							state.queries.push(sql)
							state.queryRoundTrips.push(rtNum)
							if (hook.kind === "cutAfterCommits" && Str.includes(hook.afterMarkerSql)(sql)) {
								markerSeen = true
							}
							if (hook.kind === "severOnQuery" && Str.includes(hook.matchSql)(sql)) {
								sever()
								return
							}
							if (hook.kind === "severOnQueryIndex" && queryIndex === hook.targetIndex) {
								sever()
								return
							}
						}
						const isQuerySync = frame.tag === 0x51 || frame.tag === 0x53

						if (frame.tag === 0x50 && inTxFromBegin) {
							txParseCount += 1
						}
						if (frame.tag === 0x51) {
							const trimmedSql = Str.trim(sql)
							if (Str.startsWith("BEGIN")(trimmedSql)) {
								inTxFromBegin = true
								txSawSetLocal = false
								txParseCount = 0
							} else if (trimmedSql === "COMMIT" || trimmedSql === "ROLLBACK") {
								inTxFromBegin = false
								txSawSetLocal = false
								txParseCount = 0
							} else if (Str.includes("SET LOCAL lock_timeout")(sql)) {
								const followsProbeFlight =
									inTxFromBegin &&
									!txSawSetLocal &&
									txParseCount > 0 &&
									inFlight === 0 &&
									lastReadyStatus === 0x54
								txSawSetLocal = true
								if (
									hook.kind === "dropReplyAfterFlight2Commit" &&
									hook.cutAt.kind === "beforeSetLocal" &&
									followsProbeFlight &&
									!flight2HoldingServer
								) {
									flight2HoldingServer = true
								}
							}
						}

						if (isFlight2Hook && frame.tag === 0x51) {
							if (!flight2Active && Str.includes(hook.flightFirstSql)(sql)) {
								flight2Active = true
								flight2ServerReadiesToSkip = inFlight
							} else if (flight2Active && !flight2FirstReadySeen) {
								state.pipelinedFlight2 = true
							}
							if (
								hook.kind === "cutMidFlight2BeforeCommit" &&
								flight2Active &&
								!flight2DropClient &&
								Str.includes(hook.dropFromSql)(sql)
							) {
								flight2DropClient = true
							}
						}

						if (isQuerySync) {
							state.queryMessages += 1
							if (inFlight === 0) {
								state.roundTrips += 1
							}
							inFlight += 1
						}

						if (flight2DropClient) {
							if (flight2ServerReadiesToSkip === 0) {
								closeAfterDeliveredReplies()
							}
							return
						}

						if (hook.kind === "severOnQueryIndex") {
							toUpstream(frame.raw)
							return
						}

						if (isFlight2Hook) {
							toUpstream(frame.raw)
							if (
								hook.kind === "observeFlight2Commit" &&
								flight2Active &&
								frame.tag === 0x51 &&
								Str.trim(sql) === "COMMIT"
							) {
								hook.onCommitForwarded(backendPid)
							}
						}
					}

					const scanClient = frameScanner(handleClientFrame)

					const handleServerFrame = (frame: WireFrame): void => {
						if (severed) {
							return
						}
						if (frame.tag === 0x4b && frame.payload.length >= 4) {
							backendPid = frame.payload.readInt32BE(0)
						}
						if (frame.tag === 0x5a && frame.payload.length >= 1) {
							lastReadyStatus = frame.payload[0] ?? 0
						}
						if (frame.tag === 0x43) {
							const tag = decodeNullTerminated(frame.payload, 0).text
							state.commands.push(tag)
							if (hook.kind === "cutAfterCommits" && markerSeen && tag === "COMMIT") {
								commitsAfterMarker += 1
								if (commitsAfterMarker >= hook.commitCount) {
									cutArmed = true
								}
							}
							if (
								hook.kind === "dropReplyAfterFlight2Commit" &&
								flight2Active &&
								flight2HoldingServer
							) {
								if (tag === "COMMIT") {
									state.serverCommittedFlight2 = true
									closeAfterDeliveredReplies()
									return
								}
								if (tag === "ROLLBACK") {
									closeAfterDeliveredReplies()
									return
								}
							}
						}

						if (
							hook.kind === "cutMidFlight2BeforeCommit" &&
							flight2Active &&
							flight2DropClient &&
							flight2ServerReadiesToSkip === 0
						) {
							closeAfterDeliveredReplies()
							return
						}

						if (hook.kind === "dropReplyAfterFlight2Commit" && flight2HoldingServer) {
							if (frame.tag === 0x5a) {
								state.readyMessages += 1
								if (inFlight > 0) {
									inFlight -= 1
								}
								if (flight2Active) {
									if (flight2ServerReadiesToSkip > 0) {
										flight2ServerReadiesToSkip -= 1
									} else {
										flight2FirstReadySeen = true
									}
								}
							}
							return
						}

						if (isFlight2Hook) {
							toClientRaw(frame.raw)
						}

						if (frame.tag === 0x5a) {
							if (!startupDone) {
								startupDone = true
							} else {
								state.readyMessages += 1
								if (inFlight > 0) {
									inFlight -= 1
								}
								if (isFlight2Hook && flight2Active) {
									if (flight2ServerReadiesToSkip > 0) {
										flight2ServerReadiesToSkip -= 1
										if (
											hook.kind === "cutMidFlight2BeforeCommit" &&
											flight2DropClient &&
											flight2ServerReadiesToSkip === 0
										) {
											closeAfterDeliveredReplies()
											return
										}
										if (
											hook.kind === "dropReplyAfterFlight2Commit" &&
											hook.cutAt.kind === "afterFileReplies" &&
											flight2ServerReadiesToSkip === 0 &&
											hook.cutAt.count === 0
										) {
											flight2HoldingServer = true
										}
									} else {
										flight2FirstReadySeen = true
										flight2FileReadiesDelivered += 1
										if (
											hook.kind === "dropReplyAfterFlight2Commit" &&
											hook.cutAt.kind === "afterFileReplies" &&
											flight2FileReadiesDelivered >= hook.cutAt.count
										) {
											flight2HoldingServer = true
										}
									}
								}
							}
						}
					}

					const scanServer = frameScanner(handleServerFrame)

					const toClient = isFlight2Hook
						? (chunk: Buffer): void => {
								scanServer(chunk)
							}
						: forwardDelayed(clientSock, (delivered) => {
								scanServer(delivered)
							})

					const cleanup = (): void => {
						sockets.delete(clientSock)
						sockets.delete(upstream)
					}
					clientSock.on("error", () => upstream.destroy())
					upstream.on("error", () => clientSock.destroy())
					clientSock.once("end", () => {
						clientSockEnded = true
						if (!upstream.destroyed) {
							upstream.end()
						}
					})
					clientSock.once("close", () => {
						cleanup()
						if (!clientSockEnded) {
							upstream.destroy()
						}
					})
					upstream.once("close", () => {
						cleanup()
						clientSock.destroy()
					})

					clientSock.on("data", (chunk) => {
						if (severed) {
							return
						}
						const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
						if (cutArmed) {
							sever()
							return
						}
						state.clientBytes += buf.length
						const queriesBefore = state.queries.length
						if (!startupDone) {
							startupBuf = startupBuf.length === 0 ? buf : Buffer.concat([startupBuf, buf])
							if (startupBuf.length >= 4) {
								const startupLen = startupBuf.readInt32BE(0)
								if (startupBuf.length >= startupLen) {
									if (isFrameForwardHook) {
										toUpstream(startupBuf.subarray(0, startupLen))
									}
									if (startupBuf.length > startupLen) {
										scanClient(startupBuf.subarray(startupLen))
									}
									startupBuf = Buffer.alloc(0)
									if (isFrameForwardHook) {
										return
									}
								} else if (isFrameForwardHook) {
									return
								}
							} else if (isFrameForwardHook) {
								return
							}
						} else {
							scanClient(buf)
							if (isFrameForwardHook) {
								return
							}
						}
						if (clientSock.destroyed) {
							return
						}
						if (
							hook.kind === "pauseBeforeQuery" &&
							!pauseFired &&
							state.queries.length > queriesBefore &&
							Arr.some(Arr.drop(state.queries, queriesBefore), Str.includes(hook.matchSql))
						) {
							pauseFired = true
							clientSock.pause()
							const copy = Buffer.from(buf)
							void hook.onMatched().then(
								() => {
									toUpstream(copy)
									if (!clientSock.destroyed) {
										clientSock.resume()
									}
								},
								() => {
									sever()
								}
							)
							return
						}
						if (hook.kind === "pauseOnQueries" && state.queries.length > queriesBefore) {
							const batch = Arr.drop(state.queries, queriesBefore)
							const matchedIdx = Arr.findFirstIndex(
								hook.hooks,
								(entry, idx) =>
									!firedPauseIndices.has(idx) && Arr.some(batch, Str.includes(entry.matchSql))
							)
							if (Option.isSome(matchedIdx)) {
								const entry = hook.hooks[matchedIdx.value]
								if (entry !== undefined) {
									firedPauseIndices.add(matchedIdx.value)
									clientSock.pause()
									const copy = Buffer.from(buf)
									void entry.onMatched().then(
										() => {
											toUpstream(copy)
											if (!clientSock.destroyed) {
												clientSock.resume()
											}
										},
										() => {
											sever()
										}
									)
									return
								}
							}
						}
						toUpstream(buf)
						if (mode.kind === "paced" && startupDone) {
							pacedBytes += buf.length
							if (pacedBytes >= mode.chunkBytes) {
								pacedBytes = 0
								clientSock.pause()
								void runSleep(mode.pauseMillis).then(() => {
									if (!clientSock.destroyed) {
										clientSock.resume()
									}
								})
							}
						}
					})

					upstream.on("data", (chunk) => {
						const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
						toClient(buf)
					})
				})
				server.once("error", (err) => resume(Effect.die(err)))
				if (listen.kind === "tcp") {
					server.listen(0, "127.0.0.1", () => resume(Effect.succeed({ server, sockets })))
				} else {
					const unixPath = `${listen.directory}/.s.PGSQL.${String(listen.port)}`
					server.listen(unixPath, () => resume(Effect.succeed({ server, sockets })))
				}
			}),
			({ server, sockets }) =>
				Effect.callback<void>((resume) => {
					for (const s of sockets) {
						s.destroy()
					}
					server.close(() => resume(Effect.void))
				})
		)
		let resolvedPort: number
		if (listen.kind === "tcp") {
			const addr = handle.server.address()
			if (addr === null || typeof addr === "string") {
				return assert.fail("pg wire proxy has numeric TCP port")
			}
			resolvedPort = addr.port
		} else {
			resolvedPort = listen.port
		}
		return {
			port: resolvedPort,
			stats: () => ({
				roundTrips: state.roundTrips,
				queryMessages: state.queryMessages,
				readyMessages: state.readyMessages,
				clientBytes: state.clientBytes,
				queries: [...state.queries],
				queryRoundTrips: [...state.queryRoundTrips],
				commands: [...state.commands],
				pipelinedFlight2: state.pipelinedFlight2,
				serverCommittedFlight2: state.serverCommittedFlight2
			}),
			reset: () => {
				state.roundTrips = 0
				state.queryMessages = 0
				state.readyMessages = 0
				state.clientBytes = 0
				state.pipelinedFlight2 = false
				state.serverCommittedFlight2 = false
				state.queries.length = 0
				state.queryRoundTrips.length = 0
				state.commands.length = 0
			},
			destroyActive: () => {
				for (const s of handle.sockets) {
					s.destroy()
				}
			}
		}
	})

/**
 * Starts a plaintext TCP-to-Unix-socket PostgreSQL v3 wire proxy on `127.0.0.1` scoped to `Scope.Scope`.
 */
export const pgWireProxy = (
	member: PgMember,
	mode: ProxyMode,
	hook: ProxyHook
): Effect.Effect<PgWireProxy, never, Scope.Scope> =>
	openWireProxy(member, mode, hook, { kind: "tcp" })

/**
 * Starts a Unix-domain-socket-to-Unix-socket PostgreSQL v3 wire proxy at `${directory}/.s.PGSQL.${port}` scoped to
 * `Scope.Scope` so in-process `AdminConnection` (`Explicit` `SocketReach`) routes through the proxy without spawning
 * a subprocess per cut.
 */
export const pgUnixWireProxy = (
	member: PgMember,
	directory: string,
	port: number,
	mode: ProxyMode,
	hook: ProxyHook
): Effect.Effect<PgWireProxy, never, Scope.Scope> =>
	openWireProxy(member, mode, hook, { kind: "unix", directory, port })

/** Runs `packages/cli/src/bin.ts` from `treeRoot` over the TCP wire proxy on `proxyPort`. */
export const runBinOverProxy = (
	treeRoot: string,
	dir: string,
	argv: ReadonlyArray<string>,
	proxyPort: number,
	database: string
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const handle = yield* spawner.spawn(
				ChildProcess.make(process.execPath, [`${treeRoot}/packages/cli/src/bin.ts`, ...argv], {
					cwd: dir,
					extendEnv: false,
					env: {
						PGHOST: "127.0.0.1",
						PGPORT: String(proxyPort),
						PGUSER: bootstrapSuperuser(),
						PGDATABASE: database
					},
					stdin: "ignore"
				})
			)
			const [out, err, status] = yield* Effect.all(
				[
					handle.stdout.pipe(Stream.decodeText, Stream.mkString),
					handle.stderr.pipe(Stream.decodeText, Stream.mkString),
					handle.exitCode
				],
				{ concurrency: "unbounded" }
			)
			return {
				status: Number(status),
				lines: Arr.filter(Str.split(`${out}${err}`, "\n"), Str.isNonEmpty)
			}
		})
	)

/** Runs `packages/cli/src/bin.ts` from `treeRoot` directly over Unix socket `member.socket` as `user`. */
export const runBinDirectAs = (
	treeRoot: string,
	dir: string,
	argv: ReadonlyArray<string>,
	member: PgMember,
	database: string,
	user: string,
	password: string
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const handle = yield* spawner.spawn(
				ChildProcess.make(process.execPath, [`${treeRoot}/packages/cli/src/bin.ts`, ...argv], {
					cwd: dir,
					extendEnv: false,
					env: {
						PGHOST: member.socket,
						PGPORT: String(member.port),
						PGUSER: user,
						...(password !== "" ? { PGPASSWORD: password } : {}),
						PGDATABASE: database
					},
					stdin: "ignore"
				})
			)
			const [out, err, status] = yield* Effect.all(
				[
					handle.stdout.pipe(Stream.decodeText, Stream.mkString),
					handle.stderr.pipe(Stream.decodeText, Stream.mkString),
					handle.exitCode
				],
				{ concurrency: "unbounded" }
			)
			return {
				status: Number(status),
				lines: Arr.filter(Str.split(`${out}${err}`, "\n"), Str.isNonEmpty)
			}
		})
	)

/** Runs `packages/cli/src/bin.ts` from `treeRoot` directly over Unix socket `member.socket`. */
export const runBinDirect = (
	treeRoot: string,
	dir: string,
	argv: ReadonlyArray<string>,
	member: PgMember,
	database: string
) => runBinDirectAs(treeRoot, dir, argv, member, database, bootstrapSuperuser(), "")

/**
 * Derives a short, alphanumeric, per-database installation root name (e.g. `Diff8a7b189`) from a fresh test database
 * name (`gz_c_<hash>_<seq>`) so concurrent workers on the same PostgreSQL cluster member never collide on cluster-wide
 * roles (`<root>__internals`, `l__<root>__*`, `r__<root>__*`, `w__<root>__*`).
 */
export const rootForDb = (prefix: string, database: string): string => {
	const parts = Str.split(database, "_")
	const tail = parts[parts.length - 1] ?? "0"
	const hashPart = parts[parts.length - 2] ?? "0000"
	const shortHash = Str.slice(Math.max(0, hashPart.length - 4))(hashPart)
	return `${prefix}${shortHash}${tail}`
}

/** Parses a canonical snapshot JSON string and returns the parsed object, serving contract id, and own accepted entry. */
export const parseSnapshot = (text: string) => {
	const parsed = readCanonical(text)
	if (parsed.kind === "malformed") {
		return assert.fail(parsed.detail)
	}
	const s = parsed.value
	if (
		!Predicate.isObject(s) ||
		!Predicate.hasProperty(s, "accepted") ||
		!Arr.isArray(s.accepted) ||
		!Predicate.hasProperty(s, "generation") ||
		!Predicate.isObject(s.generation) ||
		!Predicate.hasProperty(s.generation, "contract") ||
		typeof s.generation.contract !== "string"
	) {
		return assert.fail("expected valid snapshot fixture")
	}
	const serving = s.generation.contract
	const own = Option.getOrElse(
		Arr.findFirst(
			s.accepted,
			(c) => Predicate.isObject(c) && Predicate.hasProperty(c, "id") && c.id === serving
		),
		() => assert.fail("expected serving contract in accepted")
	)
	return { snapshot: s, serving, own }
}

/** Rewrites the QTI `TimebackLists` snapshot fixture to a per-database root and recomputes its SHA-256 contract IDs. */
export const retargetSnapshotText = (rawText: string, instRoot: string): string => {
	const replaced = Str.replaceAll("TimebackLists", instRoot)(rawText)
	const parsed = readCanonical(replaced)
	if (parsed.kind === "malformed") {
		return assert.fail(parsed.detail)
	}
	const s = parsed.value
	if (
		!Predicate.isObject(s) ||
		!Predicate.hasProperty(s, "accepted") ||
		!Arr.isArray(s.accepted) ||
		!Predicate.hasProperty(s, "generation") ||
		!Predicate.isObject(s.generation) ||
		!Predicate.hasProperty(s.generation, "contract") ||
		typeof s.generation.contract !== "string"
	) {
		return assert.fail("expected valid snapshot fixture")
	}
	const idMap = new Map<string, string>()
	const nextAccepted: Array<{
		readonly id: string
		readonly members: ReadonlyArray<{ readonly login: string; readonly member: string }>
	}> = []
	for (const entry of s.accepted) {
		if (
			!Predicate.isObject(entry) ||
			!Predicate.hasProperty(entry, "id") ||
			typeof entry.id !== "string" ||
			!Predicate.hasProperty(entry, "members") ||
			!Arr.isArray(entry.members)
		) {
			return assert.fail("expected valid accepted contract entry")
		}
		const members: Array<{ readonly login: string; readonly member: string }> = []
		for (const m of entry.members) {
			if (
				!Predicate.isObject(m) ||
				!Predicate.hasProperty(m, "login") ||
				typeof m.login !== "string" ||
				!Predicate.hasProperty(m, "member") ||
				typeof m.member !== "string"
			) {
				return assert.fail("expected valid contract member entry")
			}
			members.push({ login: m.login, member: m.member })
		}
		const nextId = contractId(
			Arr.map(members, (m) => ({ login: m.login, member: Uint8Array.fromHex(m.member) }))
		)
		idMap.set(entry.id, nextId)
		nextAccepted.push({ id: nextId, members })
	}
	const sortedAccepted = Arr.sort(
		nextAccepted,
		Order.mapInput(Order.String, (entry: { readonly id: string }) => entry.id)
	)
	const nextServing = idMap.get(s.generation.contract)
	if (nextServing === undefined) {
		return assert.fail("expected serving contract id in accepted map")
	}
	return textOf({
		...s,
		accepted: sortedAccepted,
		generation: { ...s.generation, contract: nextServing }
	})
}

/** Writes `admin/<root>.ts` and its self-consistent `reports/<root>/build.json` (`grizzle.build` v1) together. */
export const writeAdminWithBuildReport = Effect.fn("writeAdminWithBuildReport")(function* (
	dir: string,
	root: string,
	adminSource: string
) {
	const fs = yield* FileSystem.FileSystem
	yield* fs.makeDirectory(`${dir}/admin`, { recursive: true })
	yield* fs.writeFileString(`${dir}/admin/${root}.ts`, adminSource)
	yield* fs.makeDirectory(`${dir}/reports/${root}`, { recursive: true })
	yield* fs.writeFileString(
		`${dir}/reports/${root}/build.json`,
		`${textOf({
			admin: sha256(new TextEncoder().encode(adminSource)).toHex(),
			bundle: Str.repeat(64)("0"),
			clients: [],
			documents: [],
			engine: Str.repeat(64)("0"),
			format: "grizzle.build",
			modules: [],
			publications: { kind: "none" },
			root,
			version: 1
		})}\n`
	)
})

/**
 * Materializes the QTI migration project at `dir` under the isolated installation root `instRoot` reading `1_init` SQL
 * and snapshots from `sqlFixturesRoot`, `history.json` from `adminFixturesRoot`, and `node_modules` from
 * `nodeModulesRoot`.
 */
export const qtiProjectForRootWithFormat = Effect.fn("qtiProjectForRootWithFormat")(function* (
	sqlFixturesRoot: string,
	adminFixturesRoot: string,
	nodeModulesRoot: string,
	dir: string,
	instRoot: string,
	adminVersion: 3 | 4
) {
	const fs = yield* FileSystem.FileSystem
	const gate = `${sqlFixturesRoot}/test/fixtures/next-gate`
	yield* copyTree(fs, `${gate}/qti`, `${dir}/qti`)
	const listsSchema = yield* fs.readFileString(`${dir}/qti/TimebackLists.schema.ts`)
	yield* fs.writeFileString(
		`${dir}/qti/TimebackLists.schema.ts`,
		Str.replaceAll('"TimebackLists"', `"${instRoot}"`)(listsSchema)
	)
	yield* copied(`${gate}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
	yield* fs.symlink(`${nodeModulesRoot}/node_modules`, `${dir}/node_modules`)
	const rawHistory = yield* fs.readFileString(
		`${adminFixturesRoot}/test/fixtures/apply/history.json`
	)
	const historyText = Str.replaceAll("TimebackLists", instRoot)(rawHistory)
	const adminSource = `export const admin = { format: "grizzle.admin", version: ${String(adminVersion)}, root: "${instRoot}", internals: "__grizzle__${instRoot}", position: 0, history: ${historyText} }\n`
	yield* writeAdminWithBuildReport(dir, instRoot, adminSource)
	const folders = `${dir}/migrations/${instRoot}`
	yield* fs.makeDirectory(`${folders}/1_init`, { recursive: true })
	const sqlDir = `${sqlFixturesRoot}/test/fixtures/apply/a/sql`
	for (const file of yield* fs.readDirectory(sqlDir)) {
		const rawSql = yield* fs.readFileString(`${sqlDir}/${file}`)
		yield* fs.writeFileString(
			`${folders}/1_init/${file}`,
			Str.replaceAll("TimebackLists", instRoot)(rawSql)
		)
	}
	const rawAText = yield* fs.readFileString(
		`${sqlFixturesRoot}/test/fixtures/apply/a/snapshot.json`
	)
	const rawBText = yield* fs.readFileString(
		`${sqlFixturesRoot}/test/fixtures/apply/b/snapshot.json`
	)
	const aText = retargetSnapshotText(rawAText, instRoot)
	const bText = retargetSnapshotText(rawBText, instRoot)
	yield* fs.writeFileString(`${folders}/1_init/snapshot.json`, aText)
	return {
		root: instRoot,
		internals: `"__grizzle__${instRoot}"`,
		reader: `l__${instRoot}__timeback_reader_app`,
		folders,
		aSnap: parseSnapshot(aText),
		bSnap: parseSnapshot(bText)
	}
})

/**
 * Materializes the QTI migration project at `dir` under the isolated installation root `instRoot`
 * (retargeting schema layer, v4 admin module, history SQL, `1_init` SQL files, and snapshot contract IDs).
 */
export const qtiProjectForRoot = (checkoutRoot: string, dir: string, instRoot: string) =>
	qtiProjectForRootWithFormat(checkoutRoot, checkoutRoot, checkoutRoot, dir, instRoot, 4)
