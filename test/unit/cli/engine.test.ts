/**
 * The engine boundary (`packages/cli/src/engine.ts`) and the test resident-engine harness (`test/support/engine.ts`):
 *
 * 1. `aPackedArtifactResolvesAndEveryChangeAfterPackingIsRefused`: a packed artifact resolves to its entry, and every
 *    change to it after packing (a byte, an execute bit, an added file, a symbolic link) is refused before it runs.
 * 2. `productionSpawnExchangeEnforcesTheEngineProtocol`: exercises production `spawnEngine` and `exchange` across a
 *    valid 1-line answer with an empty child environment, non-zero exit code, empty stdout, missing trailing newline,
 *    multi-line stdout, malformed answer JSON, and missing executable.
 * 3. `residentEnginePreservesFramingPairingRecoveryAndCleanClose`: exercises `test/support/engine.ts`'s
 *    `openResidentEngine` across multi-request reuse, concurrent fibers receiving exact FIFO answers, interruption
 *    while waiting in `withTurn`'s turn queue, >256 KB multi-chunk linear framing, mid-flight interruption killing
 *    and transparently reopening a fresh process, mid-flight crash auto-recovery with zero stderr leak across reopen,
 *    empty-line and extra-line rejection, non-zero exit verification on clean close, and `Engine` capability /
 *    newline-fallback behavior.
 *
 * Oracle: the specification, `packages/engine/src/index.ts` `artifactDigest`, `packages/cli/src/engine.ts`
 * `spawnEngine` and `exchange`, and `packages/engine/src/protocol.ts`.
 */

import { assert } from "@bjornpagen/testing/assert"
import { awaitFact } from "@bjornpagen/testing/fact"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	Array as Arr,
	Console,
	Deferred,
	Effect,
	Exit,
	Fiber,
	FileSystem,
	Option,
	Ref,
	type Scope,
	String as Str
} from "effect"
import { ChildProcessSpawner } from "effect/process"
import { type Engine, exchange, spawnEngine } from "#cli/engine.ts"
import { AdminConfigMalformed, adminConnectionError, diagnosticOf } from "#cli/errors.ts"
import { runCliWith } from "#cli/main.ts"
import { loadProject } from "#cli/project.ts"
import { AdminConfigError, AdminConnectionConfig, AdminTlsConfig } from "#run/layers.ts"
import { openResidentEngine } from "#test/support/engine.ts"
import { joinPath, repoRoot } from "#test/support/files.ts"
import { packedThenResolved, type Tampering, tamperings } from "#test/unit/cli/engine.fixtures.ts"

const standIn = joinPath(import.meta.dirname, "stand-in-engine.ts")

const standInEngine = (mode: string): Engine => spawnEngine(process.execPath, [standIn, mode])

const validRequest =
	'{"format":"grizzle.engine.request","request":{"installations":[],"kind":"generate"},"version":2}'

const rootRequest = (root: string): string =>
	`{"format":"grizzle.engine.request","request":{"installations":[{"input":{"description":{"root":"${root}"},"emit":{"exports":[]}}}],"kind":"generate"},"version":2}`

/** A packed artifact resolves to its entry, and every change after packing is refused. */
export const aPackedArtifactResolvesAndEveryChangeAfterPackingIsRefused = property.exhaust(
	finite(tamperings),
	{
		needs: {},
		situations: [
			"none",
			"a changed byte",
			"a lost execute bit",
			"an added file",
			"a symbolic link"
		] satisfies ReadonlyArray<Reached<Tampering>>,
		check: (_, c) => (t) => packedThenResolved(t, c),
		oracle: {
			kind: "specification",
			name: "packages/engine/src/index.ts, artifactDigest, the manifest's digest"
		},
		box: "every way an artifact can change after packing, and none",
		kept: [],
		kills: [
			{
				file: "packages/text/src/engine-manifest.ts",
				original: '\t\tfield(f.executable ? "x" : "-")',
				replacement: '\t\tfield("x")',
				why: "A digest blind to the execute bit passes an entry that can no longer run."
			}
		]
	}
)

const spawnCases = [
	"valid one-line answer",
	"empty child environment",
	"non-zero exit code",
	"empty stdout",
	"no trailing newline",
	"multi-line stdout",
	"trailing blank line",
	"malformed answer json",
	"missing executable"
] as const
type SpawnCase = (typeof spawnCases)[number]

/** Production `spawnEngine` keeps the one-request, one-line, exit-0, empty-environment contract. */
export const productionSpawnExchangeEnforcesTheEngineProtocol = property.exhaust(
	finite((source) => source.draw(element(spawnCases))),
	{
		needs: {},
		situations: [...spawnCases] satisfies ReadonlyArray<Reached<SpawnCase>>,
		check: (_, c: Case<SpawnCase>) => (which) =>
			Effect.gen(function* () {
				c.note(which)
				switch (which) {
					case "valid one-line answer": {
						const answer = yield* exchange(standInEngine("generate"), validRequest)
						assert.equal(answer.kind, "generated")
						return
					}
					case "empty child environment": {
						const answer = yield* exchange(standInEngine("spawn-check-env"), validRequest)
						assert.equal(answer.kind, "generated")
						return
					}
					case "non-zero exit code": {
						const { reason } = yield* Effect.flip(
							exchange(standInEngine("spawn-exit-70"), validRequest)
						)
						assert.equal(reason._tag, "EngineFault")
						if (reason._tag === "EngineFault") {
							assert.ok(Str.includes("status 70")(reason.detail), reason.detail)
							assert.ok(Str.includes("exit-70-stderr")(reason.detail), reason.detail)
						}
						return
					}
					case "empty stdout": {
						const { reason } = yield* Effect.flip(
							exchange(standInEngine("spawn-empty"), validRequest)
						)
						assert.equal(reason._tag, "EngineFault")
						if (reason._tag === "EngineFault") {
							assert.ok(Str.includes("other than one line")(reason.detail), reason.detail)
						}
						return
					}
					case "no trailing newline": {
						const { reason } = yield* Effect.flip(
							exchange(standInEngine("spawn-no-newline"), validRequest)
						)
						assert.equal(reason._tag, "EngineFault")
						if (reason._tag === "EngineFault") {
							assert.ok(Str.includes("other than one line")(reason.detail), reason.detail)
						}
						return
					}
					case "multi-line stdout": {
						const { reason } = yield* Effect.flip(
							exchange(standInEngine("spawn-two-lines"), validRequest)
						)
						assert.equal(reason._tag, "EngineFault")
						if (reason._tag === "EngineFault") {
							assert.ok(Str.includes("other than one line")(reason.detail), reason.detail)
						}
						return
					}
					case "trailing blank line": {
						const { reason } = yield* Effect.flip(
							exchange(standInEngine("spawn-trailing-blank"), validRequest)
						)
						assert.equal(reason._tag, "EngineFault")
						if (reason._tag === "EngineFault") {
							assert.ok(Str.includes("other than one line")(reason.detail), reason.detail)
						}
						return
					}
					case "malformed answer json": {
						const { reason } = yield* Effect.flip(
							exchange(standInEngine("spawn-malformed"), validRequest)
						)
						assert.equal(reason._tag, "EngineFault")
						if (reason._tag === "EngineFault") {
							assert.ok(Str.includes("no grizzle.engine.answer")(reason.detail), reason.detail)
						}
						return
					}
					case "missing executable": {
						const { reason } = yield* Effect.flip(
							exchange(spawnEngine("/nonexistent/grizzle-compile-missing", []), validRequest)
						)
						assert.equal(reason._tag, "EngineFault")
						if (reason._tag === "EngineFault") {
							assert.ok(
								Str.includes("did not start")(reason.detail) ||
									Str.includes("ended with status")(reason.detail),
								reason.detail
							)
						}
						return
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/engine.ts spawnEngine and exchange: empty env, exit 0, strictly one canonical answer line"
		},
		box: "every success and failure branch of production spawnExchange",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/engine.ts",
				original: "\t\t\tif (exit !== 0) {",
				replacement: "\t\t\tif (false) {",
				why: "Ignoring a non-zero exit code accepts an engine that answered and then faulted on exit."
			},
			{
				file: "packages/cli/src/engine.ts",
				original: '\t\t\tif (end !== "" || Arr.isArrayNonEmpty(rest)) {',
				replacement: '\t\t\tif (end !== "") {',
				why: "Dropping the trailing-lines check accepts multi-line output instead of strictly one line."
			},
			{
				file: "packages/cli/src/engine.ts",
				original: '\t\t\tif (end !== "" || Arr.isArrayNonEmpty(rest)) {',
				replacement: "\t\t\tif (Arr.isArrayNonEmpty(rest)) {",
				why: "Dropping the terminating-newline check accepts empty or unterminated stdout."
			},
			{
				file: "packages/cli/src/engine.ts",
				original: "\t\t\t\t.spawn(ChildProcess.make(executable, args, { env: {}, stdin: input }))",
				replacement:
					'\t\t\t\t.spawn(ChildProcess.make(executable, args, { env: { LEAK: "1" }, stdin: input }))',
				why: "Leaking environment variables into the spawned engine breaks its empty-environment contract."
			}
		]
	}
)

const isProcessGone = (pid: number): boolean => {
	try {
		process.kill(pid, 0)
		return false
	} catch {
		return true
	}
}

const waitForProcessGone = (pid: number): Effect.Effect<true> =>
	awaitFact(Effect.sync(() => (isProcessGone(pid) ? Option.some(true as const) : Option.none())))

const assertScopeFinalizerFails = <E, R>(
	body: Effect.Effect<void, E, R | Scope.Scope>,
	message: string
): Effect.Effect<void, E, Exclude<R, Scope.Scope>> =>
	Effect.gen(function* () {
		const bodyCompleted = yield* Ref.make(false)
		const exit = yield* body.pipe(
			Effect.tap(() => Ref.set(bodyCompleted, true)),
			Effect.scoped,
			Effect.exit
		)
		const completed = yield* Ref.get(bodyCompleted)
		if (!completed) {
			if (Exit.isFailure(exit)) {
				return yield* Effect.failCause(exit.cause)
			}
			assert.fail("scoped body did not complete")
		}
		assert.ok(Exit.isFailure(exit), message)
	})

const residentCases = [
	"multi-request reuse and clean close",
	"concurrent fibers receive exact FIFO answers",
	"interrupted queued waiter releases turn cleanly",
	"interrupted handed turn passes baton cleanly",
	"interrupt between spawn and registration leaves no orphan",
	"large multi-chunk linear framing",
	"interrupted request kills and recovers",
	"crashed engine latches fault and isolates fresh handle stderr",
	"empty line latches fault",
	"extra line latches fault",
	"answers, then exits non-zero while idle",
	"answers, then a late extra line",
	"closing scope while exchange is busy fails",
	"non-zero exit verified on clean close",
	"engine capability and newline fallback"
] as const
type ResidentCase = (typeof residentCases)[number]

/** `test/support/engine.ts`'s `openResidentEngine` enforces linear framing, FIFO turns, orphan-free spawn, latched faults, and exit-0 close. */
export const residentEnginePreservesFramingPairingRecoveryAndCleanClose = property.exhaust(
	finite((source) => source.draw(element(residentCases))),
	{
		needs: {},
		situations: [...residentCases] satisfies ReadonlyArray<Reached<ResidentCase>>,
		check: (_, c: Case<ResidentCase>) => (which) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(which)
					switch (which) {
						case "multi-request reuse and clean close": {
							const resident = yield* openResidentEngine(process.execPath, [
								standIn,
								"spawn-check-env"
							])
							const a1 = yield* resident.exchange(validRequest)
							const pid1 = yield* resident.pid
							const a2 = yield* resident.exchange(validRequest)
							const pid2 = yield* resident.pid
							assert.equal(a1.kind, "generated")
							assert.equal(a2.kind, "generated")
							assert.equal(pid1, pid2, "repeated exchanges reuse the same resident child")
							yield* resident.close
							return
						}
						case "concurrent fibers receive exact FIFO answers": {
							const fs = yield* FileSystem.FileSystem
							const tmp = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-resident-fifo-" })
							const entered = joinPath(tmp, "entered")
							const release = joinPath(tmp, "release")
							const resident = yield* openResidentEngine(process.execPath, [
								standIn,
								"resident-hold-until-release",
								entered,
								release
							])
							const warm = yield* resident.exchange(rootRequest("Warmup"))
							assert.equal(warm.kind, "generated")
							const pidBefore = yield* resident.pid
							const completed: Array<string> = []
							const fiber0 = yield* Effect.forkChild(
								resident.exchange(rootRequest("HOLD_MARKER")).pipe(
									Effect.tap(() =>
										Effect.sync(() => {
											completed.push("HOLD_MARKER")
										})
									)
								)
							)
							yield* awaitFact(
								fs
									.exists(entered)
									.pipe(
										Effect.map((exists) => (exists ? Option.some(true as const) : Option.none()))
									)
							)
							const queued1 = Deferred.makeUnsafe<void>()
							const fiber1 = yield* Effect.forkChild(
								Effect.gen(function* () {
									yield* Deferred.succeed(queued1, undefined)
									const ans = yield* resident.exchange(rootRequest("Fiber1"))
									completed.push("Fiber1")
									return ans
								})
							)
							yield* Deferred.await(queued1)
							yield* Effect.yieldNow
							const queued2 = Deferred.makeUnsafe<void>()
							const fiber2 = yield* Effect.forkChild(
								Effect.gen(function* () {
									yield* Deferred.succeed(queued2, undefined)
									const ans = yield* resident.exchange(rootRequest("Fiber2"))
									completed.push("Fiber2")
									return ans
								})
							)
							yield* Deferred.await(queued2)
							yield* Effect.yieldNow
							yield* fs.writeFileString(release, "go\n")
							const [ans0, ans1, ans2] = yield* Effect.all([
								Fiber.join(fiber0),
								Fiber.join(fiber1),
								Fiber.join(fiber2)
							])
							assert.deepEqual(
								Arr.map([ans0, ans1, ans2], (ans) =>
									ans.kind === "generated" ? ans.admin[0]?.root : ans.kind
								),
								["HOLD_MARKER", "Fiber1", "Fiber2"],
								"withTurn serializes concurrent fibers so each receives its own exact matching answer"
							)
							assert.deepEqual(
								completed,
								["HOLD_MARKER", "Fiber1", "Fiber2"],
								"withTurn completes concurrent fibers in exact FIFO order"
							)
							const pidAfter = yield* resident.pid
							assert.equal(
								pidAfter,
								pidBefore,
								"all concurrent fibers shared the same resident process from before to after"
							)
							yield* resident.close
							return
						}
						case "interrupted queued waiter releases turn cleanly": {
							const fs = yield* FileSystem.FileSystem
							const tmp = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-resident-queue-" })
							const entered = joinPath(tmp, "entered")
							const release = joinPath(tmp, "release")
							const resident = yield* openResidentEngine(process.execPath, [
								standIn,
								"resident-hold-until-release",
								entered,
								release
							])
							const warmup = yield* resident.exchange(rootRequest("Warmup"))
							assert.equal(warmup.kind, "generated")
							const pid1 = yield* resident.pid
							const fiberA = yield* Effect.forkChild(resident.exchange(rootRequest("HOLD_MARKER")))
							yield* awaitFact(
								fs
									.exists(entered)
									.pipe(
										Effect.map((exists) => (exists ? Option.some(true as const) : Option.none()))
									)
							)
							const queuedB = Deferred.makeUnsafe<void>()
							const fiberB = yield* Effect.forkChild(
								Effect.gen(function* () {
									yield* Deferred.succeed(queuedB, undefined)
									return yield* resident.exchange(rootRequest("QueuedB"))
								})
							)
							yield* Deferred.await(queuedB)
							yield* Effect.yieldNow
							yield* Fiber.interrupt(fiberB)
							yield* fs.writeFileString(release, "go\n")
							const ansA = yield* Fiber.join(fiberA)
							assert.equal(ansA.kind, "generated")
							if (ansA.kind === "generated") {
								assert.equal(ansA.admin[0]?.root, "HOLD_MARKER")
							}
							const ansC = yield* resident.exchange(rootRequest("AfterC"))
							assert.equal(ansC.kind, "generated")
							if (ansC.kind === "generated") {
								assert.equal(
									ansC.admin[0]?.root,
									"AfterC",
									"caller after interrupted queued waiter takes turn cleanly"
								)
							}
							const pid2 = yield* resident.pid
							assert.equal(
								pid2,
								pid1,
								"interrupting a queued waiter does not kill the active child"
							)
							yield* resident.close
							return
						}
						case "interrupted handed turn passes baton cleanly": {
							const baseSpawner = yield* ChildProcessSpawner.ChildProcessSpawner
							const spawnEntered = Deferred.makeUnsafe<void>()
							const releaseSpawn = Deferred.makeUnsafe<void>()
							const fiberBRef = yield* Ref.make<Option.Option<Fiber.Fiber<unknown, unknown>>>(
								Option.none()
							)
							const wrappedSpawner: ChildProcessSpawner.ChildProcessSpawner["Service"] = {
								...baseSpawner,
								spawn: (command) =>
									Effect.gen(function* () {
										const handle = yield* baseSpawner.spawn(command)
										yield* Deferred.succeed(spawnEntered, undefined)
										yield* Deferred.await(releaseSpawn)
										const maybeB = yield* Ref.get(fiberBRef)
										if (Option.isSome(maybeB)) {
											maybeB.value.interruptUnsafe()
										}
										return handle
									})
							}
							const resident = yield* openResidentEngine(process.execPath, [
								standIn,
								"generate"
							]).pipe(
								Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, wrappedSpawner)
							)
							const fiberA = yield* Effect.forkChild(resident.warm)
							yield* Deferred.await(spawnEntered)
							const queuedB = Deferred.makeUnsafe<void>()
							const startedB = yield* Effect.forkChild(
								Effect.gen(function* () {
									yield* Deferred.succeed(queuedB, undefined)
									return yield* resident.pid
								})
							)
							yield* Ref.set(fiberBRef, Option.some(startedB))
							yield* Deferred.await(queuedB)
							yield* Effect.yieldNow
							yield* Deferred.succeed(releaseSpawn, undefined)
							yield* Fiber.join(fiberA)
							const exitB = yield* Fiber.await(startedB)
							assert.ok(
								Exit.isFailure(exitB),
								"queued waiter interrupted during handoff exits interrupted"
							)
							const fiberC = yield* Effect.forkChild(resident.pid)
							yield* Effect.yieldNow
							yield* Effect.yieldNow
							const polledC = fiberC.pollUnsafe()
							if (polledC === undefined) {
								yield* Fiber.interrupt(fiberC)
								assert.fail("turn handed to an interrupted waiter leaked the busy lock")
							}
							const pidC = yield* Fiber.join(fiberC)
							assert.ok(pidC > 0, "caller after interrupted handoff takes turn cleanly")
							yield* resident.close
							return
						}
						case "interrupt between spawn and registration leaves no orphan": {
							const baseSpawner = yield* ChildProcessSpawner.ChildProcessSpawner
							const spawnedPid = Deferred.makeUnsafe<number>()
							const interruptSent = Deferred.makeUnsafe<void>()
							const interruptedInSpawn = yield* Ref.make(false)
							const wrappedSpawner: ChildProcessSpawner.ChildProcessSpawner["Service"] = {
								...baseSpawner,
								spawn: (command) =>
									Effect.gen(function* () {
										const handle = yield* baseSpawner.spawn(command)
										yield* Deferred.succeed(spawnedPid, Number(handle.pid))
										yield* Deferred.await(interruptSent).pipe(
											Effect.onInterrupt(() => Ref.set(interruptedInSpawn, true))
										)
										return handle
									})
							}
							const resident = yield* openResidentEngine(process.execPath, [
								standIn,
								"generate"
							]).pipe(
								Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, wrappedSpawner)
							)
							const warmFiber = yield* Effect.forkChild(resident.warm)
							const pid = yield* Deferred.await(spawnedPid)
							const interrupter = yield* Fiber.interrupt(warmFiber).pipe(Effect.forkChild)
							yield* Effect.yieldNow
							yield* Effect.yieldNow
							yield* Deferred.succeed(interruptSent, undefined)
							yield* Fiber.join(interrupter)
							yield* Fiber.await(warmFiber)
							yield* resident.close
							assert.equal(
								yield* Ref.get(interruptedInSpawn),
								false,
								"spawnLive must stay uninterruptible between spawner.spawn and registration"
							)
							assert.equal(
								isProcessGone(pid),
								true,
								"interrupting between spawner.spawn and registration must not leave an unregistered orphan child"
							)
							return
						}
						case "large multi-chunk linear framing": {
							const resident = yield* openResidentEngine(process.execPath, [
								standIn,
								"resident-large"
							])
							const a1 = yield* resident.exchange(validRequest)
							const a2 = yield* resident.exchange(validRequest)
							assert.equal(a1.kind, "generated")
							assert.equal(a2.kind, "generated")
							if (a1.kind === "generated" && a2.kind === "generated") {
								const [m1] = a1.modules
								const [m2] = a2.modules
								assert.ok(m1?.js.length === 300_000, "full 300 KB payload received")
								assert.ok(m2?.js.length === 300_000, "second large payload clean")
							}
							yield* resident.close
							return
						}
						case "interrupted request kills and recovers": {
							const fs = yield* FileSystem.FileSystem
							const tmp = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-resident-int-" })
							const marker = joinPath(tmp, "hanging")
							const resident = yield* openResidentEngine(process.execPath, [
								standIn,
								"resident-hang-on-marker",
								marker
							])
							const first = yield* resident.exchange(validRequest)
							assert.equal(first.kind, "generated")
							const pid1 = yield* resident.pid
							const hangingFiber = yield* Effect.forkChild(
								resident.exchange('{"kind":"HANG_MARKER"}')
							)
							yield* awaitFact(
								fs
									.exists(marker)
									.pipe(
										Effect.map((exists) => (exists ? Option.some(true as const) : Option.none()))
									)
							)
							yield* Fiber.interrupt(hangingFiber)
							const recovered = yield* resident.exchange(validRequest)
							const pid2 = yield* resident.pid
							assert.equal(
								recovered.kind,
								"generated",
								"next caller recovers cleanly after interrupt"
							)
							assert.ok(
								pid2 !== pid1,
								"interrupted child was killed and replaced by a fresh process"
							)
							yield* resident.close
							return
						}
						case "crashed engine latches fault and isolates fresh handle stderr": {
							yield* assertScopeFinalizerFails(
								Effect.gen(function* () {
									const resident = yield* openResidentEngine(process.execPath, [
										standIn,
										"resident-crash-on-marker"
									])
									const before = yield* resident.exchange(validRequest)
									assert.equal(before.kind, "generated")
									const firstFault = yield* Effect.flip(
										resident.exchange('{"kind":"CRASH_BEFORE_REOPEN"}')
									)
									assert.equal(firstFault.reason._tag, "EngineFault")
									if (firstFault.reason._tag === "EngineFault") {
										assert.ok(
											Str.includes("status 42")(firstFault.reason.detail),
											firstFault.reason.detail
										)
										assert.ok(
											Str.includes("STDERR_MARKER_BEFORE_REOPEN")(firstFault.reason.detail),
											firstFault.reason.detail
										)
									}
									const latchedExchange = yield* Effect.flip(resident.exchange(validRequest))
									assert.equal(latchedExchange.reason._tag, "EngineFault")
									if (latchedExchange.reason._tag === "EngineFault") {
										assert.ok(
											Str.includes("status 42")(latchedExchange.reason.detail),
											latchedExchange.reason.detail
										)
									}
									const latchedClose = yield* Effect.flip(resident.close)
									assert.equal(latchedClose.reason._tag, "EngineFault")
								}),
								"a faulted handle's scope finalizer never silently passes"
							)
							yield* assertScopeFinalizerFails(
								Effect.gen(function* () {
									const fresh = yield* openResidentEngine(process.execPath, [
										standIn,
										"resident-crash-on-marker"
									])
									const secondFault = yield* Effect.flip(
										fresh.exchange('{"kind":"CRASH_AFTER_REOPEN"}')
									)
									assert.equal(secondFault.reason._tag, "EngineFault")
									if (secondFault.reason._tag !== "EngineFault") {
										return
									}
									assert.ok(
										Str.includes("status 43")(secondFault.reason.detail),
										secondFault.reason.detail
									)
									assert.ok(
										Str.includes("STDERR_MARKER_AFTER_REOPEN")(secondFault.reason.detail),
										secondFault.reason.detail
									)
									assert.ok(
										!Str.includes("STDERR_MARKER_BEFORE_REOPEN")(secondFault.reason.detail),
										`fresh handle must not carry prior stderr: ${secondFault.reason.detail}`
									)
								}),
								"second faulted handle's scope finalizer fails"
							)
							return
						}
						case "empty line latches fault": {
							yield* assertScopeFinalizerFails(
								Effect.gen(function* () {
									const resident = yield* openResidentEngine(process.execPath, [
										standIn,
										"resident-empty-line-on-marker"
									])
									const emptyErr = yield* Effect.flip(
										resident.exchange('{"kind":"EMPTY_LINE_MARKER"}')
									)
									assert.equal(emptyErr.reason._tag, "EngineFault")
									if (emptyErr.reason._tag === "EngineFault") {
										assert.ok(
											Str.includes("empty line")(emptyErr.reason.detail),
											`empty line must report the empty-line diagnostic: ${emptyErr.reason.detail}`
										)
									}
									const afterErr = yield* Effect.flip(resident.exchange(validRequest))
									assert.equal(afterErr.reason._tag, "EngineFault")
								}),
								"empty-line faulted handle fails on scope close"
							)
							return
						}
						case "extra line latches fault": {
							yield* assertScopeFinalizerFails(
								Effect.gen(function* () {
									const resident = yield* openResidentEngine(process.execPath, [
										standIn,
										"resident-extra-line-on-marker"
									])
									const extraErr = yield* Effect.flip(
										resident.exchange('{"kind":"EXTRA_LINE_MARKER"}')
									)
									assert.equal(extraErr.reason._tag, "EngineFault")
									if (extraErr.reason._tag === "EngineFault") {
										assert.ok(
											Str.includes("other than one line")(extraErr.reason.detail),
											extraErr.reason.detail
										)
									}
									const afterErr = yield* Effect.flip(resident.exchange(validRequest))
									assert.equal(afterErr.reason._tag, "EngineFault")
								}),
								"extra-line faulted handle fails on scope close"
							)
							return
						}
						case "answers, then exits non-zero while idle": {
							const fs = yield* FileSystem.FileSystem
							const tmp = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-idle-exit-" })
							const trigger1 = joinPath(tmp, "trigger-1")
							yield* assertScopeFinalizerFails(
								Effect.gen(function* () {
									const r = yield* openResidentEngine(process.execPath, [
										standIn,
										"resident-answer-then-exit-3",
										trigger1
									])
									const a1 = yield* r.exchange(validRequest)
									assert.equal(a1.kind, "generated")
									const pid1 = yield* r.pid
									yield* fs.writeFileString(trigger1, "exit\n")
									yield* waitForProcessGone(pid1)
									const nextErr = yield* Effect.flip(r.exchange(validRequest))
									assert.equal(nextErr.reason._tag, "EngineFault")
									if (nextErr.reason._tag === "EngineFault") {
										assert.ok(
											Str.includes("status 3")(nextErr.reason.detail),
											nextErr.reason.detail
										)
										assert.ok(
											Str.includes("idle-exit-3-stderr")(nextErr.reason.detail),
											nextErr.reason.detail
										)
									}
								}),
								"scope finalizer fails after idle non-zero exit (after failed exchange)"
							)

							const trigger2 = joinPath(tmp, "trigger-2")
							yield* assertScopeFinalizerFails(
								Effect.gen(function* () {
									const r = yield* openResidentEngine(process.execPath, [
										standIn,
										"resident-answer-then-exit-3",
										trigger2
									])
									const a1 = yield* r.exchange(validRequest)
									assert.equal(a1.kind, "generated")
									const pid1 = yield* r.pid
									yield* fs.writeFileString(trigger2, "exit\n")
									yield* waitForProcessGone(pid1)
									const closeErr = yield* Effect.flip(r.close)
									assert.equal(closeErr.reason._tag, "EngineFault")
									if (closeErr.reason._tag === "EngineFault") {
										assert.ok(
											Str.includes("status 3")(closeErr.reason.detail),
											closeErr.reason.detail
										)
									}
								}),
								"scope finalizer fails after idle non-zero exit (after failed close)"
							)

							const trigger3 = joinPath(tmp, "trigger-3")
							yield* assertScopeFinalizerFails(
								Effect.gen(function* () {
									const r = yield* openResidentEngine(process.execPath, [
										standIn,
										"resident-answer-then-exit-3",
										trigger3
									])
									const a1 = yield* r.exchange(validRequest)
									assert.equal(a1.kind, "generated")
									const pid1 = yield* r.pid
									yield* fs.writeFileString(trigger3, "exit\n")
									yield* waitForProcessGone(pid1)
								}),
								"scope finalizer catches idle non-zero exit even with no subsequent exchange or explicit close"
							)
							return
						}
						case "answers, then a late extra line": {
							const fs = yield* FileSystem.FileSystem
							const tmp = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-late-line-" })
							const trigger1 = joinPath(tmp, "trigger-1")
							yield* assertScopeFinalizerFails(
								Effect.gen(function* () {
									const r = yield* openResidentEngine(process.execPath, [
										standIn,
										"resident-answer-then-late-line",
										trigger1
									])
									const a1 = yield* r.exchange(validRequest)
									assert.equal(a1.kind, "generated")
									const pid1 = yield* r.pid
									yield* fs.writeFileString(trigger1, "extra\n")
									yield* waitForProcessGone(pid1)
									const nextErr = yield* Effect.flip(r.exchange(validRequest))
									assert.equal(nextErr.reason._tag, "EngineFault")
									if (nextErr.reason._tag === "EngineFault") {
										assert.ok(
											Str.includes("other than one line")(nextErr.reason.detail),
											nextErr.reason.detail
										)
										assert.ok(
											Str.includes("late-line-stderr")(nextErr.reason.detail),
											nextErr.reason.detail
										)
									}
								}),
								"scope finalizer fails after late extra line (after failed exchange)"
							)

							const trigger2 = joinPath(tmp, "trigger-2")
							yield* assertScopeFinalizerFails(
								Effect.gen(function* () {
									const r = yield* openResidentEngine(process.execPath, [
										standIn,
										"resident-answer-then-late-line",
										trigger2
									])
									const a1 = yield* r.exchange(validRequest)
									assert.equal(a1.kind, "generated")
									const pid1 = yield* r.pid
									yield* fs.writeFileString(trigger2, "extra\n")
									yield* waitForProcessGone(pid1)
									const closeErr = yield* Effect.flip(r.close)
									assert.equal(closeErr.reason._tag, "EngineFault")
									if (closeErr.reason._tag === "EngineFault") {
										assert.ok(
											Str.includes("other than one line")(closeErr.reason.detail),
											closeErr.reason.detail
										)
									}
								}),
								"scope finalizer fails after late extra line (after failed close)"
							)

							const trigger3 = joinPath(tmp, "trigger-3")
							yield* assertScopeFinalizerFails(
								Effect.gen(function* () {
									const r = yield* openResidentEngine(process.execPath, [
										standIn,
										"resident-answer-then-late-line",
										trigger3
									])
									const a1 = yield* r.exchange(validRequest)
									assert.equal(a1.kind, "generated")
									const pid1 = yield* r.pid
									yield* fs.writeFileString(trigger3, "extra\n")
									yield* waitForProcessGone(pid1)
								}),
								"scope finalizer catches late extra line even with no subsequent exchange or explicit close"
							)
							return
						}
						case "closing scope while exchange is busy fails": {
							const fs = yield* FileSystem.FileSystem
							const tmp = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-busy-close-" })
							const marker = joinPath(tmp, "hanging")
							yield* assertScopeFinalizerFails(
								Effect.gen(function* () {
									const r = yield* openResidentEngine(process.execPath, [
										standIn,
										"resident-hang-on-marker",
										marker
									])
									yield* Effect.forkDetach(r.exchange('{"kind":"HANG_MARKER"}'))
									yield* awaitFact(
										fs
											.exists(marker)
											.pipe(
												Effect.map((exists) =>
													exists ? Option.some(true as const) : Option.none()
												)
											)
									)
								}),
								"closeCleanly must fail when closing a handle with an in-flight request"
							)
							return
						}
						case "non-zero exit verified on clean close": {
							yield* assertScopeFinalizerFails(
								Effect.gen(function* () {
									const resident = yield* openResidentEngine(process.execPath, [
										standIn,
										"resident-exit-70-on-eof"
									])
									const ans = yield* resident.exchange(validRequest)
									assert.equal(ans.kind, "generated")
									const closeErr = yield* Effect.flip(resident.close)
									assert.equal(closeErr.reason._tag, "EngineFault")
									if (closeErr.reason._tag === "EngineFault") {
										assert.ok(
											Str.includes("status 70")(closeErr.reason.detail),
											closeErr.reason.detail
										)
										assert.ok(
											Str.includes("eof-flush-fault")(closeErr.reason.detail),
											closeErr.reason.detail
										)
									}
								}),
								"non-zero exit on explicit close also latches for scope finalizer"
							)
							yield* assertScopeFinalizerFails(
								Effect.gen(function* () {
									const r = yield* openResidentEngine(process.execPath, [
										standIn,
										"resident-exit-70-on-eof"
									])
									yield* r.exchange(validRequest)
								}),
								"scope close never silently accepts a non-zero exit"
							)
							return
						}
						case "engine capability and newline fallback": {
							const resident = yield* openResidentEngine(process.execPath, [standIn, "generate"])
							const viaEngine = yield* exchange(resident.engine, rootRequest("ViaCapability"))
							assert.equal(viaEngine.kind, "generated")
							if (viaEngine.kind === "generated") {
								assert.equal(viaEngine.admin[0]?.root, "ViaCapability")
							}
							const other = yield* exchange(standInEngine("ice"), validRequest)
							assert.equal(
								other.kind,
								"ice",
								"independent Engine values route to their own exchange"
							)
							yield* resident.close

							yield* assertScopeFinalizerFails(
								Effect.gen(function* () {
									const fallbackFaulted = yield* openResidentEngine(process.execPath, [
										standIn,
										"generate"
									])
									const nlErr = yield* Effect.flip(
										fallbackFaulted.exchange(`${validRequest}\n${validRequest}`)
									)
									assert.equal(
										nlErr.reason._tag,
										"EngineFault",
										"newline-containing request falls back to spawnEngine and fails closed on two lines"
									)
									const afterFallback = yield* Effect.flip(fallbackFaulted.exchange(validRequest))
									assert.equal(
										afterFallback.reason._tag,
										"EngineFault",
										"a fallback child fault latches on the handle and fails subsequent exchanges"
									)
								}),
								"a fallback fault also fails scope close"
							)

							yield* assertScopeFinalizerFails(
								Effect.gen(function* () {
									const crashed = yield* openResidentEngine(process.execPath, [
										standIn,
										"resident-crash-on-marker"
									])
									const crashErr = yield* Effect.flip(
										crashed.exchange('{"kind":"CRASH_BEFORE_REOPEN"}')
									)
									assert.equal(crashErr.reason._tag, "EngineFault")
									const nlAfterCrash = yield* Effect.flip(crashed.exchange(`${validRequest}\n`))
									assert.equal(nlAfterCrash.reason._tag, "EngineFault")
									if (nlAfterCrash.reason._tag === "EngineFault") {
										assert.ok(
											Str.includes("status 42")(nlAfterCrash.reason.detail),
											`newline request after a latched fault must fail with the latched fault, got: ${nlAfterCrash.reason.detail}`
										)
									}
								}),
								"newline request cannot bypass latched fault on scope close"
							)
							return
						}
					}
				})
			),
		oracle: {
			kind: "specification",
			name: "test/support/engine.ts openResidentEngine: O(n) framing, FIFO turns, orphan-free spawn, latched faults, exit-0 close"
		},
		box: "all resident engine framing, concurrent FIFO, queued-waiter and handed-turn interrupt, spawn-interrupt window, mid-flight and idle fault latching, exit-check, and newline fallback behaviors",
		kept: [],
		kills: [
			{
				file: "test/support/engine.ts",
				original: '\t\t\t\t\t\t\t\tif (firstLine === "") {',
				replacement: "\t\t\t\t\t\t\t\tif (false) {",
				why: "Skipping the empty-line guard drops the empty-line framing check and lets empty output fall through to JSON parsing."
			},
			{
				file: "test/support/engine.ts",
				original: '\t\t\t\tif (exited.success._tag !== "Exited" || exited.success.code !== 0) {',
				replacement: "\t\t\t\tif (false) {",
				why: "Skipping the exit-0 check in closeCleanly accepts a resident engine that faults on EOF."
			},
			{
				file: "test/support/engine.ts",
				original:
					"\t\t\t\tif (state.poisoned || state.pending.length > 0) {\n\t\t\t\t\tconst err = firstFault ?? fault(`${executable} closed while busy`)\n\t\t\t\t\tlatchFault(err)\n\t\t\t\t\tyield* killAndDiscard(live, err)\n\t\t\t\t\treturn yield* err\n\t\t\t\t}",
				replacement:
					"\t\t\t\tif (state.poisoned || state.pending.length > 0) {\n\t\t\t\t\tyield* killAndDiscard(live, fault(`${executable} closed while busy`))\n\t\t\t\t\treturn\n\t\t\t\t}",
				why: "Returning success from closeCleanly on a poisoned or busy child silently swallows an in-flight hang or crash on scope close."
			},
			{
				file: "test/support/engine.ts",
				original: "\t\t\t\t\tif (busy || turnWaiters.length > 0) {",
				replacement: "\t\t\t\t\tif (false) {",
				why: "Bypassing withTurn lets concurrent fibers interleave requests on stdin and steal each other's positional answers."
			},
			{
				file: "test/support/engine.ts",
				original: "\t\t\t\t\tstate.poisoned = true\n\t\t\t\t\tlatchFault(error)",
				replacement: "\t\t\t\t\tstate.poisoned = true",
				why: "Dropping fault latching in abortFromStdout allows an idle non-zero exit or late extra line after an answer to vanish while the next exchange silently spawns a fresh child."
			},
			{
				file: "test/support/engine.ts",
				original:
					"\t\tconst ensureLive = (): Effect.Effect<LiveProcess, CliError> =>\n\t\t\tEffect.suspend(() => {\n\t\t\t\tif (firstFault !== undefined) {\n\t\t\t\t\treturn Effect.fail(firstFault)\n\t\t\t\t}\n\t\t\t\treturn current !== undefined && !current.state.poisoned\n\t\t\t\t\t? Effect.succeed(current)\n\t\t\t\t\t: spawnLive()\n\t\t\t})",
				replacement:
					"\t\tconst ensureLive = (): Effect.Effect<LiveProcess, CliError> =>\n\t\t\tEffect.suspend(() =>\n\t\t\t\tcurrent !== undefined && !current.state.poisoned ? Effect.succeed(current) : spawnLive()\n\t\t\t)",
				why: "Skipping the latched firstFault check in ensureLive allows a subsequent exchange to spawn a fresh child after a faulted one."
			},
			{
				file: "test/support/engine.ts",
				original:
					"\t\tconst spawnLive = (): Effect.Effect<LiveProcess, CliError> =>\n\t\t\tEffect.uninterruptible(",
				replacement:
					"\t\tconst spawnLive = (): Effect.Effect<LiveProcess, CliError> =>\n\t\t\tEffect.suspend(() =>",
				why: "Removing Effect.uninterruptible around spawnLive lets an interrupt between spawner.spawn and current registration leave an unregistered orphan child."
			},
			{
				file: "test/support/engine.ts",
				original:
					"\t\t\t\t\t\t\t\tif (Arr.isArrayNonEmpty(middleParts) || pendingChunks.length > 0) {",
				replacement: "\t\t\t\t\t\t\t\tif (false) {",
				why: "Dropping the extra-line check accepts multi-line output on a resident request."
			},
			{
				file: "test/support/engine.ts",
				original:
					'\t\t\tif (Str.includes("\\n")(request)) {\n\t\t\t\treturn Effect.suspend(() =>\n\t\t\t\t\tfirstFault !== undefined\n\t\t\t\t\t\t? Effect.fail(firstFault)\n\t\t\t\t\t\t: spawnFallback(request).pipe(\n\t\t\t\t\t\t\t\tEffect.tapError((err) => Effect.sync(() => latchFault(err)))\n\t\t\t\t\t\t\t)\n\t\t\t\t).pipe(withTurn)\n\t\t\t}',
				replacement:
					'\t\t\tif (Str.includes("\\n")(request)) {\n\t\t\t\treturn spawnFallback(request)\n\t\t\t}',
				why: "Routing newline-containing requests directly to spawnFallback bypasses firstFault latching and withTurn."
			},
			{
				file: "test/support/engine.ts",
				original: "\t\t\t\t\t\t\t\tenv: {},",
				replacement: '\t\t\t\t\t\t\t\tenv: { LEAK: "1" },',
				why: "Leaking environment variables into the resident child breaks its empty-environment contract."
			}
		]
	}
)

const adminConfigCliCases = [
	"diagnostic maps AdminConfigError to GZ0902 status 2",
	"runCliWith drain reports GZ0902 status 2"
] as const
type AdminConfigCliCase = (typeof adminConfigCliCases)[number]

/** CLI commands report `AdminConfigError` as a typed configuration error (`GZ0902`, status `2`), never `EngineFault` (`GZ0920`, status `70`). */
export const cliReportsAdminConfigErrorsAsConfigurationErrorsNotEngineFaults = property.exhaust(
	finite((source) => source.draw(element(adminConfigCliCases))),
	{
		needs: {},
		situations: [...adminConfigCliCases] satisfies ReadonlyArray<Reached<AdminConfigCliCase>>,
		check: (_, c: Case<AdminConfigCliCase>) => (which) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(which)
					if (which === "diagnostic maps AdminConfigError to GZ0902 status 2") {
						const err = adminConnectionError(
							new AdminConfigError({
								retry: "never",
								phase: "connect",
								detail: "Explicit admin connection requires a non-empty role"
							}),
							"connecting"
						)
						assert.ok(err.reason instanceof AdminConfigMalformed)
						const diag = diagnosticOf(err.reason)
						assert.equal(diag.status, 2, "AdminConfigError exits with configuration status 2")
						assert.ok(
							Arr.some(
								diag.lines,
								(l) => Str.includes("GZ0902")(l) && Str.includes("non-empty role")(l)
							),
							Arr.join(diag.lines, "\n")
						)
						assert.ok(
							!Arr.some(diag.lines, (l) => Str.includes("GZ0920")(l)),
							"never misreported as EngineFault GZ0920"
						)
						return
					}

					const fs = yield* FileSystem.FileSystem
					const scratch = joinPath(repoRoot, ".turbo/grizzle-cli-tests")
					yield* fs.makeDirectory(scratch, { recursive: true })
					const dir = yield* fs.makeTempDirectoryScoped({
						directory: scratch,
						prefix: "cli-admin-cfg-"
					})
					const configFile = joinPath(dir, "grizzle.config.ts")
					const schemaFile = joinPath(dir, "app.schema.ts")
					const adminFile = joinPath(dir, "admin", "Shop.ts")
					yield* fs.makeDirectory(joinPath(dir, "admin"), { recursive: true })
					yield* fs.writeFileString(
						configFile,
						'export default { modules: ["app.schema.ts"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] }\n'
					)
					yield* fs.copyFile(
						joinPath(import.meta.dirname, "fixtures", "project", "app.schema.ts"),
						schemaFile
					)
					yield* fs.writeFileString(
						adminFile,
						Arr.join(
							[
								'const s = { name: "s", text: "SELECT 1" }',
								'const u = { utility: "SELECT 1" }',
								"export const admin = {",
								'\tformat: "grizzle.admin",',
								"\tversion: 3,",
								'\troot: "Shop",',
								'\tinternals: "__grizzle__Shop",',
								"\tposition: 0,",
								"\thistory: {",
								"\t\tmigrationLocks: 0,",
								"\t\tlock: u,",
								"\t\tretirement: { lock: u },",
								"\t\tlockCapacity: s, extensionsAbsent: s, installer: s, unadministered: s, largeObjects: s,",
								"\t\townerForeign: s, applied: s, receipt: s, install: s, fence: s, rollback: s,",
								"\t\tserveFromReady: s, serveRetry: s, adviceMode: s, withdraw: s, accept: s, contract: s,",
								"\t\tmember: s, generation: s, live: s, drain: s, connectGrantable: s, installation: s,",
								"\t\taccepted: s, generations: s, members: s",
								"\t}",
								"}"
							],
							"\n"
						)
					)
					const stderrLines: Array<string> = []
					const noop = (): void => undefined
					const captureConsole: Console.Console = {
						assert: noop,
						clear: noop,
						count: noop,
						countReset: noop,
						debug: noop,
						dir: noop,
						dirxml: noop,
						error: (...args: ReadonlyArray<unknown>) => {
							stderrLines.push(Arr.join(Arr.map(args, String), " "))
						},
						group: noop,
						groupCollapsed: noop,
						groupEnd: noop,
						info: noop,
						log: noop,
						table: noop,
						time: noop,
						timeEnd: noop,
						timeLog: noop,
						trace: noop,
						warn: noop
					}
					const status = yield* runCliWith(
						["drain", configFile, "dep-1"],
						dir,
						Effect.succeed(standInEngine("generate")),
						loadProject
					).pipe(
						Effect.provideService(Console.Console, captureConsole),
						Effect.provideService(AdminConnectionConfig, {
							tag: "Explicit",
							reach: { tag: "Socket", directory: "/var/run/pg", port: 5432, database: "app" },
							role: "",
							credential: { tag: "Peer" }
						}),
						Effect.provideService(AdminTlsConfig, { tag: "Default" })
					)
					assert.equal(
						status,
						2,
						`invalid AdminConnectionConfig must exit 2, got ${String(status)} (${Arr.join(stderrLines, " | ")})`
					)
					assert.ok(
						Arr.some(
							stderrLines,
							(l) => Str.includes("GZ0902")(l) && Str.includes("non-empty role")(l)
						),
						`expected GZ0902 admin-connection diagnostic, got: ${Arr.join(stderrLines, "\n")}`
					)
					assert.ok(
						!Arr.some(stderrLines, (l) => Str.includes("GZ0920")(l)),
						`must not print EngineFault GZ0920: ${Arr.join(stderrLines, "\n")}`
					)
				})
			),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/errors.ts adminConnectionError and diagnosticOf: AdminConfigError exits 2 with GZ0902"
		},
		box: "unit diagnostic mapping and end-to-end runCliWith drain under invalid AdminConnectionConfig",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/errors.ts",
				original: '\terror._tag === "AdminConfigError"',
				replacement: "\tfalse",
				why: "Mapping AdminConfigError through DatabaseFault reports a static config mistake as GZ0922 status 70 instead of GZ0902 status 2."
			}
		]
	}
)
