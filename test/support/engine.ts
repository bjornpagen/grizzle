/**
 * Case- and batch-scoped resident `grizzle-compile` engine harness for test suites (`test/pg/**` and
 * `test/unit/cli/engine.test.ts`): keeps one long-lived engine process within a case or batch `Scope` over
 * line-framed pipes so repeated requests avoid cold-booting Chez Scheme, exposing an explicit `Engine` value
 * (`handle.engine`) rather than an ambient override.
 *
 * Contract and boundary:
 * - linear O(n) newline framing (scans only newly arrived chunks, joining once per line);
 * - serialized FIFO turns (`withTurn`, keeping each waiter in `turnWaiters` until it acquires or interrupts so a
 *   wake never leaks the lock);
 * - latched child faults: the first fault of any child (crash, unexpected EOF, non-zero exit while idle or at close,
 *   malformed answer, empty line, or extra/late line) kills the child (`SIGKILL`), latches on the handle, and fails
 *   every subsequent `exchange`, `pid`, `warm`, `close`, and the enclosing scope's finalizer; `closeCleanly` on a
 *   poisoned or busy child also kills and fails;
 * - caller interrupt recovery: an explicit caller interrupt of an in-flight `exchange` kills the child without
 *   latching a fault so a subsequent request can spawn a fresh child, and each spawned child owns a local
 *   `stderrChunks` array;
 * - orphan-free spawn: `spawnLive` forks `childScope` from `outerScope` and runs spawn-to-registration inside
 *   `Effect.uninterruptible`, so no interrupt can orphan a child process;
 * - clean close verifies exit status 0 inside the enclosing case or batch scope (so a non-zero exit fails the
 *   verdict itself).
 */

import type { Answer } from "@bjornpagen/grizzle-text/protocol"
import { readAnswer } from "@bjornpagen/grizzle-text/protocol"
import {
	Array as Arr,
	type Cause,
	Deferred,
	Effect,
	Exit,
	Fiber,
	FileSystem,
	Option,
	type PlatformError,
	Queue,
	type Result,
	Scope,
	Stream,
	String as Str
} from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { type Engine, spawnEngine } from "#cli/engine.ts"
import { type CliError, cliError, EngineFault } from "#cli/errors.ts"

/**
 * A long-lived engine process managed within a `Scope`: lazily spawned on first exchange (or eagerly via `warm`),
 * exposed directly as an `Engine` (`engine`), latching the first fault of any child so later calls and scope close
 * fail closed, and verifying exit status 0 on clean close.
 */
export interface ResidentEngineHandle {
	readonly executable: string
	readonly args: ReadonlyArray<string>
	readonly engine: Engine
	readonly exchange: (request: string) => Effect.Effect<Answer, CliError>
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
 * latches the first child fault across later calls and scope close, kills and replaces the child only on caller
 * interruption, and verifies exit status 0 when closed cleanly inside the scope.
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
		const childrenScope = yield* Scope.fork(outerScope)
		const encoder = new TextEncoder()
		const fallbackEngine = spawnEngine(executable, args)

		let current: LiveProcess | undefined = undefined
		let firstFault: CliError | undefined = undefined
		let busy = false
		const turnWaiters: Array<Deferred.Deferred<void>> = []

		const latchFault = (error: CliError): void => {
			firstFault ??= error
		}

		const wakeHead = (): void => {
			if (!busy && turnWaiters[0] !== undefined) {
				Deferred.doneUnsafe(turnWaiters[0], Exit.void)
			}
		}

		const releaseTurn = (): void => {
			busy = false
			wakeHead()
		}

		const withTurn = <A, E>(body: Effect.Effect<A, E>): Effect.Effect<A, E> =>
			Effect.uninterruptibleMask((restore) =>
				Effect.gen(function* () {
					if (busy || turnWaiters.length > 0) {
						const gate = Deferred.makeUnsafe<void>()
						turnWaiters.push(gate)
						yield* restore(Deferred.await(gate)).pipe(
							Effect.onInterrupt(() =>
								Effect.sync(() => {
									const idx = turnWaiters.indexOf(gate)
									if (idx >= 0) {
										turnWaiters.splice(idx, 1)
									}
									wakeHead()
								})
							)
						)
						const idx = turnWaiters.indexOf(gate)
						if (idx >= 0) {
							turnWaiters.splice(idx, 1)
						}
					}
					busy = true
					return yield* restore(body).pipe(Effect.ensuring(Effect.sync(releaseTurn)))
				})
			)

		const spawnFallback = (request: string): Effect.Effect<Answer, CliError> =>
			fallbackEngine
				.exchange(request)
				.pipe(Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner))

		const abortFromStdout = (state: LiveState, error: CliError): Effect.Effect<void> =>
			Effect.uninterruptible(
				Effect.gen(function* () {
					state.poisoned = true
					latchFault(error)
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
					const err = firstFault ?? fault(`${executable} closed while busy`)
					latchFault(err)
					yield* killAndDiscard(live, err)
					return yield* err
				}
				state.closingCleanly = true
				yield* Queue.end(state.stdinQueue).pipe(Effect.ignore)
				yield* Fiber.await(live.stdoutFiber).pipe(Effect.ignore)
				yield* Fiber.await(state.stderrFiber).pipe(Effect.ignore)
				const exited = yield* Effect.result(state.handle.exitStatus)
				const stderrText = Arr.join(state.stderrChunks, "")
				yield* Scope.close(state.childScope, Exit.void).pipe(Effect.ignore)
				if (firstFault !== undefined) {
					return yield* firstFault
				}
				if (state.extraOutput || state.trailingBytes) {
					const err = fault(`${executable} answered other than one line: ${Str.trim(stderrText)}`)
					latchFault(err)
					return yield* err
				}
				if (exited._tag === "Failure") {
					const err = formatExitFault(executable, exited, stderrText)
					latchFault(err)
					return yield* err
				}
				if (exited.success._tag !== "Exited" || exited.success.code !== 0) {
					const err = formatExitFault(executable, exited, stderrText)
					latchFault(err)
					return yield* err
				}
			})

		const spawnLive = (): Effect.Effect<LiveProcess, CliError> =>
			Effect.uninterruptible(
				Effect.gen(function* () {
					const childScope = yield* Scope.fork(childrenScope)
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
							Effect.tapError(() => Scope.close(childScope, Exit.void).pipe(Effect.ignore))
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
			)

		const ensureLive = (): Effect.Effect<LiveProcess, CliError> =>
			Effect.suspend(() => {
				if (firstFault !== undefined) {
					return Effect.fail(firstFault)
				}
				return current !== undefined && !current.state.poisoned
					? Effect.succeed(current)
					: spawnLive()
			})

		yield* Effect.addFinalizer((exit) =>
			Effect.gen(function* () {
				const live = current
				if (!Exit.isSuccess(exit)) {
					if (live !== undefined) {
						yield* killAndDiscard(live, fault(`${executable} interrupted`))
					}
					return
				}
				if (live !== undefined) {
					yield* closeCleanly(live).pipe(Effect.orDie)
					return
				}
				if (firstFault !== undefined) {
					return yield* Effect.fail(firstFault).pipe(Effect.orDie)
				}
			})
		)

		const sendOnLive = (live: LiveProcess, request: string): Effect.Effect<Answer, CliError> =>
			Effect.uninterruptibleMask((restore) =>
				Effect.gen(function* () {
					const { state } = live
					if (state.poisoned) {
						yield* Fiber.await(state.stderrFiber).pipe(Effect.ignore)
						const exited = yield* Effect.result(state.handle.exitStatus)
						const err =
							firstFault ?? formatExitFault(executable, exited, Arr.join(state.stderrChunks, ""))
						latchFault(err)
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
						const err =
							firstFault ?? formatExitFault(executable, exited, Arr.join(state.stderrChunks, ""))
						latchFault(err)
						yield* killAndDiscard(live, err)
						return yield* err
					}
					const line = yield* restore(Deferred.await(waiter)).pipe(
						Effect.onInterrupt(() => killAndDiscard(live, fault(`${executable} interrupted`)))
					)
					if (state.extraOutput) {
						const err =
							firstFault ??
							fault(
								`${executable} answered other than one line: ${Str.trim(Arr.join(state.stderrChunks, ""))}`
							)
						latchFault(err)
						yield* killAndDiscard(live, err)
						return yield* err
					}
					const answer = readAnswer(line)
					if (answer.kind === "malformed") {
						const err = fault(`${executable} answered no grizzle.engine.answer: ${answer.detail}`)
						latchFault(err)
						yield* killAndDiscard(live, err)
						return yield* err
					}
					return answer.value
				})
			)

		const sendOne = (request: string): Effect.Effect<Answer, CliError> => {
			if (Str.includes("\n")(request)) {
				return Effect.suspend(() =>
					firstFault !== undefined
						? Effect.fail(firstFault)
						: spawnFallback(request).pipe(
								Effect.tapError((err) => Effect.sync(() => latchFault(err)))
							)
				).pipe(withTurn)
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

		const close: Effect.Effect<void, CliError> = Effect.suspend(() => {
			if (current !== undefined) {
				return closeCleanly(current)
			}
			return firstFault !== undefined ? Effect.fail(firstFault) : Effect.void
		}).pipe(withTurn)

		const engine: Engine = { executable, args, exchange: sendOne }

		return { executable, args, engine, exchange: sendOne, pid, warm, close }
	})

const statCommOf = (stat: string): string => {
	const open = Str.indexOf("(")(stat)
	const close = Str.lastIndexOf(")")(stat)
	return Option.isSome(open) && Option.isSome(close) && close.value > open.value
		? Str.slice(open.value + 1, close.value)(stat)
		: ""
}

const statCpuMillisOf = (stat: string): number => {
	const fields = Str.split(" ")(Arr.lastNonEmpty(Str.split(") ")(stat)))
	return (Number(fields[11] ?? "0") + Number(fields[12] ?? "0")) * 10
}

/**
 * The resident child process's own user + system CPU in milliseconds, read from `/proc/<pid>/stat` fields 14 and 15
 * (`utime` + `stime`, indices 11 and 12 after `") "`, in kernel clock ticks of 10 ms). When `toolchain-test` wraps a
 * non-Node child under `strace`, `handle.pid` is `strace` itself (which reports ~0 ms), so this follows
 * `/proc/<pid>/task/<pid>/children` past `strace` to read the traced engine child's own CPU.
 */
export const engineCpuMillis = (
	handle: ResidentEngineHandle
): Effect.Effect<number, CliError | PlatformError.PlatformError, FileSystem.FileSystem> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const rootPid = yield* handle.pid
		const readTree = (pid: number): Effect.Effect<number, PlatformError.PlatformError> =>
			Effect.gen(function* () {
				const stat = yield* fs.readFileString(`/proc/${String(pid)}/stat`)
				const selfMillis = statCommOf(stat) === "strace" ? 0 : statCpuMillisOf(stat)
				const childrenText = yield* fs
					.readFileString(`/proc/${String(pid)}/task/${String(pid)}/children`)
					.pipe(Effect.orElseSucceed(() => ""))
				let total = selfMillis
				for (const token of Str.split(" ")(Str.trim(childrenText))) {
					const childPid = Number(token)
					if (token !== "" && Number.isInteger(childPid) && childPid > 0) {
						total += yield* readTree(childPid)
					}
				}
				return total
			})
		return yield* readTree(rootPid)
	})
