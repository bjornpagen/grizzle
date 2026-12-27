/**
 * Resident `grizzle-compile` engine harness for test suites (`test/pg/**` and `test/unit/cli/engine.test.ts`): keeps
 * one long-lived engine process per scope or worker over line-framed pipes so repeated requests avoid cold-booting
 * Chez Scheme, while preserving the spawn-per-request contract by construction:
 *
 * - linear O(n) newline framing (scans only newly arrived chunks, joining once per line);
 * - atomic request-answer pairing via a per-request `Deferred` FIFO inside `Effect.uninterruptibleMask`;
 * - fail-closed recovery: any interrupt, crash, unexpected EOF, malformed answer, empty line, or extra line kills the
 *   child immediately (`SIGKILL`), discards its state and stderr buffer, and lets the next exchange reopen a fresh
 *   child process cleanly;
 * - clean close verifies exit status 0 (reporting exact non-zero codes and signals) instead of ignoring exit status.
 */

import type { Answer } from "@bjornpagen/grizzle-text/protocol"
import { readAnswer } from "@bjornpagen/grizzle-text/protocol"
import { type Need, NeedFailed } from "@bjornpagen/testing/property"
import {
	Array as Arr,
	type Cause,
	Deferred,
	Effect,
	Exit,
	Fiber,
	FileSystem,
	type PlatformError,
	Queue,
	type Result,
	Scope,
	Stream,
	String as Str
} from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { type Engine, EngineTransport, type EngineTransportShape, exchange } from "#cli/engine.ts"
import { type CliError, cliError, EngineFault } from "#cli/errors.ts"

/**
 * A long-lived engine process managed within a `Scope`: lazily spawned on first exchange (or eagerly via `warm`),
 * transparently reopened after any crash or interruption, and verified to exit 0 on clean close.
 */
export interface ResidentEngineHandle {
	readonly executable: string
	readonly args: ReadonlyArray<string>
	readonly exchange: (request: string) => Effect.Effect<Answer, CliError>
	readonly transport: EngineTransportShape
	readonly pid: Effect.Effect<number, CliError>
	readonly warm: Effect.Effect<void, CliError>
	readonly close: Effect.Effect<void, CliError>
}

interface LiveState {
	readonly handle: ChildProcessSpawner.ChildProcessHandle
	readonly childScope: Scope.Closeable
	readonly stdinQueue: Queue.Queue<Uint8Array, Cause.Done>
	readonly pending: Array<Deferred.Deferred<string, CliError>>
	readonly stderrChunks: Array<string>
	readonly stderrFiber: Fiber.Fiber<void>
	closingCleanly: boolean
	extraOutput: boolean
	trailingBytes: boolean
	poisoned: boolean
}

interface LiveProcess {
	readonly state: LiveState
	readonly stdoutFiber: Fiber.Fiber<void>
}

const fault = (detail: string): CliError => cliError(new EngineFault({ detail }))

const sameEngine = (a: Engine, b: Engine): boolean =>
	a.executable === b.executable &&
	a.args.length === b.args.length &&
	Arr.every(a.args, (arg, i) => arg === b.args[i])

const formatExitFault = (
	executable: string,
	exited: Result.Result<ChildProcessSpawner.ExitStatus, PlatformError.PlatformError>,
	stderrText: string
): CliError => {
	const trimmed = Str.trim(stderrText)
	if (exited._tag === "Failure") {
		return fault(`${executable} failed: ${exited.failure.message}`)
	}
	const status = exited.success
	if (status._tag === "Signaled") {
		return fault(
			trimmed === ""
				? `${executable} failed: Process interrupted due to receipt of signal: '${status.signal}'`
				: `${executable} failed: Process interrupted due to receipt of signal: '${status.signal}': ${trimmed}`
		)
	}
	return fault(`${executable} ended with status ${String(status.code)}: ${trimmed}`)
}

const failAllPending = (state: LiveState, error: CliError): Effect.Effect<void> =>
	Effect.gen(function* () {
		while (state.pending.length > 0) {
			const waiter = state.pending.shift()
			if (waiter !== undefined) {
				yield* Deferred.fail(waiter, error)
			}
		}
	})

/**
 * Opens a resident engine handle for `executable` and `args` within the current `Scope`. The child starts with an
 * empty environment (`env: {}`) lazily on the first request (or `warm`), serializes exchanges over line-framed pipes,
 * kills and discards the child on any interrupt or protocol violation so later callers get a fresh process, and
 * verifies exit status 0 when closed cleanly.
 */
export const openResidentEngine = (
	executable: string,
	args: ReadonlyArray<string>
): Effect.Effect<
	ResidentEngineHandle,
	CliError,
	ChildProcessSpawner.ChildProcessSpawner | Scope.Scope
> =>
	Effect.gen(function* () {
		const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
		const outerScope = yield* Effect.scope
		const encoder = new TextEncoder()
		const ownEngine: Engine = { executable, args }

		let current: LiveProcess | undefined = undefined
		let busy = false
		const turnWaiters: Array<Deferred.Deferred<void>> = []

		const releaseTurn = (): void => {
			while (turnWaiters.length > 0) {
				const next = turnWaiters.shift()
				if (next !== undefined && Deferred.doneUnsafe(next, Exit.void)) {
					return
				}
			}
			busy = false
		}

		const withTurn = <A, E>(body: Effect.Effect<A, E>): Effect.Effect<A, E> =>
			Effect.uninterruptibleMask((restore) =>
				Effect.gen(function* () {
					if (busy) {
						const gate = Deferred.makeUnsafe<void>()
						turnWaiters.push(gate)
						yield* restore(Deferred.await(gate)).pipe(
							Effect.onInterrupt(() =>
								Effect.sync(() => {
									const idx = turnWaiters.indexOf(gate)
									if (idx >= 0) {
										turnWaiters.splice(idx, 1)
									} else {
										releaseTurn()
									}
								})
							)
						)
					} else {
						busy = true
					}
					return yield* restore(body).pipe(Effect.ensuring(Effect.sync(releaseTurn)))
				})
			)

		const spawnFallback = (requested: Engine, request: string): Effect.Effect<Answer, CliError> =>
			exchange(requested, request).pipe(
				Effect.provideService(EngineTransport, { kind: "spawn" }),
				Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner)
			)

		const abortFromStdout = (state: LiveState, error: CliError): Effect.Effect<void> =>
			Effect.uninterruptible(
				Effect.gen(function* () {
					state.poisoned = true
					if (current?.state === state) {
						current = undefined
					}
					yield* state.handle.kill({ killSignal: "SIGKILL" }).pipe(Effect.ignore)
					yield* failAllPending(state, error)
					yield* Scope.close(state.childScope, Exit.void).pipe(
						Effect.ignore,
						Effect.forkIn(outerScope)
					)
				})
			)

		const killAndDiscard = (live: LiveProcess, error: CliError): Effect.Effect<void> =>
			Effect.uninterruptible(
				Effect.gen(function* () {
					live.state.poisoned = true
					if (current === live) {
						current = undefined
					}
					yield* live.state.handle.kill({ killSignal: "SIGKILL" }).pipe(Effect.ignore)
					yield* failAllPending(live.state, error)
					yield* Scope.close(live.state.childScope, Exit.void).pipe(Effect.ignore)
				})
			)

		const closeCleanly = (live: LiveProcess): Effect.Effect<void, CliError> =>
			Effect.gen(function* () {
				const { state } = live
				if (current === live) {
					current = undefined
				}
				if (state.poisoned || state.pending.length > 0) {
					yield* killAndDiscard(live, fault(`${executable} closed while busy`))
					return
				}
				state.closingCleanly = true
				yield* Queue.end(state.stdinQueue).pipe(Effect.ignore)
				yield* Fiber.await(live.stdoutFiber).pipe(Effect.ignore)
				yield* Fiber.await(state.stderrFiber).pipe(Effect.ignore)
				const exited = yield* Effect.result(state.handle.exitStatus)
				const stderrText = Arr.join(state.stderrChunks, "")
				yield* Scope.close(state.childScope, Exit.void).pipe(Effect.ignore)
				if (state.extraOutput || state.trailingBytes) {
					return yield* fault(`${executable} answered other than one line: ${Str.trim(stderrText)}`)
				}
				if (exited._tag === "Failure") {
					return yield* formatExitFault(executable, exited, stderrText)
				}
				if (exited.success._tag !== "Exited" || exited.success.code !== 0) {
					return yield* formatExitFault(executable, exited, stderrText)
				}
			})

		const spawnLive = (): Effect.Effect<LiveProcess, CliError> =>
			Effect.gen(function* () {
				const childScope = yield* Scope.make()
				const stdinQueue = yield* Queue.unbounded<Uint8Array, Cause.Done>()
				const handle = yield* spawner
					.spawn(
						ChildProcess.make(executable, args, {
							env: {},
							stdin: Stream.fromQueue(stdinQueue)
						})
					)
					.pipe(
						Scope.provide(childScope),
						Effect.mapError((e) => fault(`${executable} did not start: ${e.message}`)),
						Effect.tapError(() => Scope.close(childScope, Exit.void).pipe(Effect.ignore)),
						Effect.onInterrupt(() => Scope.close(childScope, Exit.void).pipe(Effect.ignore))
					)
				const stderrChunks: Array<string> = []
				const stderrFiber = yield* handle.stderr.pipe(
					Stream.decodeText,
					Stream.runForEach((chunk) =>
						Effect.sync(() => {
							stderrChunks.push(chunk)
						})
					),
					Effect.ignore,
					Effect.forkIn(childScope)
				)
				const state: LiveState = {
					handle,
					childScope,
					stdinQueue,
					pending: [],
					stderrChunks,
					stderrFiber,
					closingCleanly: false,
					extraOutput: false,
					trailingBytes: false,
					poisoned: false
				}
				let pendingChunks: Array<string> = []
				const onStdoutEnd = Effect.gen(function* () {
					if (pendingChunks.length > 0) {
						state.trailingBytes = true
					}
					if (state.closingCleanly || state.poisoned) {
						return
					}
					yield* Fiber.await(stderrFiber).pipe(Effect.ignore)
					const exited = yield* Effect.result(handle.exitStatus)
					const err = formatExitFault(executable, exited, Arr.join(stderrChunks, ""))
					yield* abortFromStdout(state, err)
				})
				const stdoutFiber = yield* handle.stdout.pipe(
					Stream.decodeText,
					Stream.runForEach((chunk) =>
						Effect.gen(function* () {
							if (state.poisoned) {
								return
							}
							const parts = Str.split("\n")(chunk)
							if (parts.length === 1) {
								pendingChunks.push(chunk)
								return
							}
							const [firstPart, ...restParts] = parts
							const trailingPart = Arr.lastNonEmpty(parts)
							const middleParts = Arr.dropRight(restParts, 1)
							const firstLine =
								pendingChunks.length === 0
									? firstPart
									: `${Arr.join(pendingChunks, "")}${firstPart}`
							pendingChunks = trailingPart === "" ? [] : [trailingPart]
							if (firstLine === "") {
								state.extraOutput = true
								yield* abortFromStdout(
									state,
									fault(
										`${executable} answered an empty line: ${Str.trim(Arr.join(stderrChunks, ""))}`
									)
								)
								return
							}
							if (Arr.isArrayNonEmpty(middleParts) || pendingChunks.length > 0) {
								state.extraOutput = true
								yield* abortFromStdout(
									state,
									fault(
										`${executable} answered other than one line: ${Str.trim(Arr.join(stderrChunks, ""))}`
									)
								)
								return
							}
							const waiter = state.pending.shift()
							if (waiter === undefined) {
								state.extraOutput = true
								yield* abortFromStdout(
									state,
									fault(
										`${executable} answered other than one line: ${Str.trim(Arr.join(stderrChunks, ""))}`
									)
								)
								return
							}
							yield* Deferred.succeed(waiter, firstLine)
						})
					),
					Effect.ignore,
					Effect.ensuring(onStdoutEnd),
					Effect.forkIn(childScope)
				)
				const live: LiveProcess = { state, stdoutFiber }
				if (!state.poisoned) {
					current = live
				}
				return live
			})

		const ensureLive = (): Effect.Effect<LiveProcess, CliError> =>
			Effect.suspend(() =>
				current !== undefined && !current.state.poisoned ? Effect.succeed(current) : spawnLive()
			)

		yield* Effect.addFinalizer((exit) =>
			Effect.gen(function* () {
				const live = current
				if (live === undefined) {
					return
				}
				if (!Exit.isSuccess(exit) || live.state.poisoned || live.state.pending.length > 0) {
					yield* killAndDiscard(live, fault(`${executable} interrupted`))
					return
				}
				yield* closeCleanly(live).pipe(Effect.orDie)
			})
		)

		const sendOnLive = (live: LiveProcess, request: string): Effect.Effect<Answer, CliError> =>
			Effect.uninterruptibleMask((restore) =>
				Effect.gen(function* () {
					const { state } = live
					if (state.poisoned) {
						yield* Fiber.await(state.stderrFiber).pipe(Effect.ignore)
						const exited = yield* Effect.result(state.handle.exitStatus)
						const err = formatExitFault(executable, exited, Arr.join(state.stderrChunks, ""))
						yield* killAndDiscard(live, err)
						return yield* err
					}
					const waiter = Deferred.makeUnsafe<string, CliError>()
					const bytes = encoder.encode(`${request}\n`)
					state.pending.push(waiter)
					const offered = yield* Queue.offer(state.stdinQueue, bytes)
					if (!offered) {
						state.pending.pop()
						yield* Fiber.await(state.stderrFiber).pipe(Effect.ignore)
						const exited = yield* Effect.result(state.handle.exitStatus)
						const err = formatExitFault(executable, exited, Arr.join(state.stderrChunks, ""))
						yield* killAndDiscard(live, err)
						return yield* err
					}
					const line = yield* restore(Deferred.await(waiter)).pipe(
						Effect.onInterrupt(() => killAndDiscard(live, fault(`${executable} interrupted`)))
					)
					if (state.extraOutput) {
						const err = fault(
							`${executable} answered other than one line: ${Str.trim(Arr.join(state.stderrChunks, ""))}`
						)
						yield* killAndDiscard(live, err)
						return yield* err
					}
					const answer = readAnswer(line)
					if (answer.kind === "malformed") {
						const err = fault(`${executable} answered no grizzle.engine.answer: ${answer.detail}`)
						yield* killAndDiscard(live, err)
						return yield* err
					}
					return answer.value
				})
			)

		const sendOne = (request: string): Effect.Effect<Answer, CliError> => {
			if (Str.includes("\n")(request)) {
				return spawnFallback(ownEngine, request)
			}
			return ensureLive().pipe(
				Effect.flatMap((live) => sendOnLive(live, request)),
				withTurn
			)
		}

		const pid: Effect.Effect<number, CliError> = ensureLive().pipe(
			Effect.map((live) => Number(live.state.handle.pid)),
			withTurn
		)

		const warm: Effect.Effect<void, CliError> = ensureLive().pipe(Effect.asVoid, withTurn)

		const close: Effect.Effect<void, CliError> = Effect.suspend(() =>
			current === undefined ? Effect.void : closeCleanly(current)
		).pipe(withTurn)

		const transport: EngineTransportShape = {
			kind: "custom",
			exchange: (requested, request) =>
				sameEngine(requested, ownEngine) ? sendOne(request) : spawnFallback(requested, request)
		}

		return { executable, args, exchange: sendOne, transport, pid, warm, close }
	})

/**
 * The resident child process's own user + system CPU in milliseconds, read from `/proc/<pid>/stat` fields 14 and 15
 * (`utime` + `stime`, indices 11 and 12 after `") "`, in kernel clock ticks of 10 ms).
 */
export const engineCpuMillis = (
	handle: ResidentEngineHandle
): Effect.Effect<number, CliError | PlatformError.PlatformError, FileSystem.FileSystem> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const pid = yield* handle.pid
		const stat = yield* fs.readFileString(`/proc/${String(pid)}/stat`)
		const fields = Str.split(" ")(Arr.lastNonEmpty(Str.split(") ")(stat)))
		return (Number(fields[11] ?? "0") + Number(fields[12] ?? "0")) * 10
	})

const residentEngineKey = "grizzle.test.resident-engine"

/**
 * The CPU a worker may spend starting its resident `grizzle-compile` process once per worker.
 *
 * @limitKind measured
 * @owner the shared resident engine need (test/support/engine.ts)
 * @unit milliseconds of CPU
 * @scope one `grizzle-compile` Chez Scheme startup per worker
 * @evidence cold `grizzle-compile` startup takes ~237 ms CPU on metis-box; 10_000 ms leaves >40x headroom under load
 * @observed 2026-12-26
 * @environment metis-box, arm64 Linux, stock Idris 2 on Chez Scheme
 * @decision 10_000 ms bounds a hung binary while never tripping on a loaded worker
 * @revalidate if the engine binary startup cost changes materially
 */
const residentEngineBudgetMillis = 10_000

/**
 * Worker-scoped resident `grizzle-compile` need: starts one long-lived `grizzle-compile` process per worker in the
 * worker's scope, returning its `ResidentEngineHandle` to every case. Because the child warms inside the need's open,
 * `toolchain-test` traces it under the need's key so verdicts cache across all properties sharing the need.
 */
export const ResidentEngine: Need<ResidentEngineHandle> = {
	key: residentEngineKey,
	budget: residentEngineBudgetMillis,
	runNeeds: [],
	open: Effect.suspend(() =>
		openResidentEngine(`${process.cwd()}/compiler/build/exec/grizzle-compile`, []).pipe(
			Effect.tap((handle) => handle.warm),
			Effect.mapBoth({
				onFailure: (error) =>
					NeedFailed.make({
						need: residentEngineKey,
						message: error.message
					}),
				onSuccess: (handle) => Effect.succeed(handle)
			})
		)
	)
}

/** Runs `effect` with `EngineTransport` bound to `handle.transport` so every engine exchange reuses the resident process. */
export const withResidentEngine =
	(handle: ResidentEngineHandle) =>
	<A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
		Effect.provideService(effect, EngineTransport, handle.transport)
