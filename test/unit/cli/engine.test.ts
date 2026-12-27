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

import { artifactDigest, manifestText, readManifest } from "@bjornpagen/grizzle-engine"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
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
	Stream,
	String as Str
} from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { buildReportName } from "#cli/build-report.ts"
import {
	artifactFiles,
	builtEngineIdentity,
	type Engine,
	engineIdentityIn,
	engineIn,
	engineInSource,
	exchange,
	packagedEngineIdentity,
	spawnEngine
} from "#cli/engine.ts"
import { AdminConfigMalformed, adminConnectionError, diagnosticOf } from "#cli/errors.ts"
import { runCliWith } from "#cli/main.ts"
import { loadProject } from "#cli/project.ts"
import { sha256 } from "#cli/sha256.ts"
import { AdminConfigError, AdminConnectionConfig, AdminTlsConfig } from "#run/layers.ts"
import { openResidentEngine } from "#test/support/engine.ts"
import { copyTree, joinPath, repoRoot } from "#test/support/files.ts"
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
			"a symbolic link",
			"an altered manifest identity"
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
			},
			{
				file: "packages/text/src/engine-manifest.ts",
				original: "\tfield(identity)",
				replacement: '\tfield("")',
				why: "A digest blind to manifest identity lets engine.json claim a forged identity without invalidating digest."
			},
			{
				file: "packages/cli/src/engine.ts",
				original:
					"\t\t\treturn yield* fault(\n\t\t\t\t`the engine's artifact ${directory} does not hold its manifest's digest; repack or reinstall the engine`\n\t\t\t)",
				replacement:
					"\t\t\treturn yield* fault(`the engine's artifact ${directory} does not hold its manifest's digest`)",
				why: "Omitting the repack or reinstall remedy from an artifact digest mismatch leaves the operator with no working next step."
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
					const adminText = Arr.join(
						[
							'const s = { name: "s", text: "SELECT 1" }',
							'const u = { utility: "SELECT 1" }',
							'const d = "0".repeat(64)',
							"export const admin = {",
							'\tformat: "grizzle.admin",',
							"\tversion: 4,",
							'\troot: "Shop",',
							'\tinternals: "__grizzle__Shop",',
							"\tposition: 0,",
							"\thistory: {",
							"\t\tmigrationLocks: 0,",
							"\t\tlock: u,",
							"\t\tretirement: { lock: u },",
							"\t\tlockCapacity: s, extensionsAbsent: s, installer: s, unadministered: s, largeObjects: s,",
							"\t\townerForeign: s, applied: s, receipt: s, install: s, fence: s, rollback: s,",
							"\t\tserveFromReady: s, serveRetry: s, advanceStaging: s, enterApplying: s, advanceApplying: s,",
							"\t\tfinishApplying: s, adviceMode: s, withdraw: s, accept: s, contract: s,",
							"\t\tmember: s, generation: s, live: s, drain: s, connectGrantable: s, installation: s,",
							"\t\taccepted: s, generations: s, members: s,",
							"\t\tformatUpgrade: {",
							"\t\t\tformatVersion: 2, formatDigest: d, v1Lock: u, installationLock: u,",
							"\t\t\tv1Install: s, v1Generation: s, v1Installation: s, v1Generations: s,",
							"\t\t\tddlBeforeUpdate: [], updateRow: [], ddlAfterUpdate: [], ddlPhase2: [],",
							"\t\t\tfunctionsOff: [], functionsOn: [], invokerFunctions: []",
							"\t\t}",
							"\t}",
							"}"
						],
						"\n"
					)
					yield* fs.writeFileString(adminFile, adminText)
					const adminSha = sha256(new TextEncoder().encode(adminText)).toHex()
					const zeroSha = Str.repeat(64)("0")
					yield* fs.makeDirectory(joinPath(dir, "reports", "Shop"), { recursive: true })
					yield* fs.writeFileString(
						joinPath(dir, "reports", "Shop", buildReportName),
						`{"admin":"${adminSha}","bundle":"${zeroSha}","clients":[],"documents":[],"engine":"${zeroSha}","format":"grizzle.build","modules":[],"publications":{"kind":"none"},"root":"Shop","version":1}\n`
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
						{
							engine: Effect.succeed(standInEngine("generate")),
							identity: Effect.succeed({ kind: "absent" })
						},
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

const identityPlumbingCases = [
	"manifest-v2-valid",
	"manifest-v1-older-pack",
	"manifest-v3-malformed",
	"manifest-invalid-identity-rejected",
	"manifest-extra-member-rejected",
	"engineIn-v1-older-pack",
	"engineIn-empty-dir-not-installed",
	"engineIn-missing-dir-not-installed",
	"engineIn-nonempty-dir-without-manifest-faults",
	"engineIdentityIn-valid",
	"engineIdentityIn-v1-older-pack",
	"engineIdentityIn-empty-dir-absent",
	"engineIdentityIn-missing-dir-absent",
	"engineIdentityIn-nonempty-dir-without-manifest-faults",
	"engineIdentityIn-malformed",
	"builtEngineIdentity-valid",
	"builtEngineIdentity-absent",
	"builtEngineIdentity-missing-key",
	"builtEngineIdentity-invalid-hex",
	"builtEngineIdentity-repeated-key",
	"packagedEngineIdentity-unsupported-platform",
	"packagedEngineIdentity-absent-package-no-compiler",
	"packagedEngineIdentity-broken-package-faults",
	"engineInSource-reads-manifest-identity"
] as const

type IdentityPlumbingCase = (typeof identityPlumbingCases)[number]

const sampleDigestA = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
const sampleIdentityA = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"

/**
 * Engine identity comes strictly from the resolved engine artifact (`engine.json` v2 or unpacked `.ss.stamp`):
 * never hashes `compiler/`, returns `absent` when `@bjornpagen/grizzle-engine` is absent (`--prod` deploy closure),
 * platform is unsupported, or target directory is missing/empty; fails closed (`GZ0920`, exit 70) on half-installed
 * non-empty target directories without `engine.json`, older v1 packs (explaining repack/reinstall rather than
 * "malformed"), malformed manifests/stamps, or broken engine packages.
 */
export const engineIdentityPlumbingReadsFromArtifactAndHandlesAbsence = property.exhaust(
	finite((source) => source.draw(element(identityPlumbingCases))),
	{
		needs: { checkout: Checkout.dir },
		situations: [...identityPlumbingCases] satisfies ReadonlyArray<Reached<IdentityPlumbingCase>>,
		check:
			({ checkout }, c: Case<IdentityPlumbingCase>) =>
			(mode) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(mode)
						const checkoutRoot = yield* checkout
						const fs = yield* FileSystem.FileSystem
						const validManifest = manifestText({
							format: "grizzle.engine.manifest",
							version: 2,
							target: "linux-arm64",
							entry: "grizzle-compile",
							digest: sampleDigestA,
							identity: sampleIdentityA
						})
						const v1Text = `{"digest":"${sampleDigestA}","entry":"grizzle-compile","format":"grizzle.engine.manifest","target":"linux-arm64","version":1}`
						switch (mode) {
							case "manifest-v2-valid": {
								const parsed = readManifest("linux-arm64", validManifest)
								assert.equal(parsed.kind, "read")
								if (parsed.kind === "read") {
									assert.equal(parsed.manifest.version, 2)
									assert.equal(parsed.manifest.identity, sampleIdentityA)
									assert.equal(parsed.manifest.digest, sampleDigestA)
								}
								return
							}
							case "manifest-v1-older-pack": {
								const parsed = readManifest("linux-arm64", v1Text)
								assert.deepEqual(parsed, { kind: "olderVersion", version: 1 })
								return
							}
							case "manifest-v3-malformed": {
								const v3Text = `{"digest":"${sampleDigestA}","entry":"grizzle-compile","format":"grizzle.engine.manifest","identity":"${sampleIdentityA}","target":"linux-arm64","version":3}`
								const parsed = readManifest("linux-arm64", v3Text)
								assert.equal(parsed.kind, "malformed")
								if (parsed.kind === "malformed") {
									assert.ok(Str.includes("version 2")(parsed.detail), parsed.detail)
								}
								return
							}
							case "manifest-invalid-identity-rejected": {
								const badText = `{"digest":"${sampleDigestA}","entry":"grizzle-compile","format":"grizzle.engine.manifest","identity":"not-hex","target":"linux-arm64","version":2}`
								const parsed = readManifest("linux-arm64", badText)
								assert.equal(parsed.kind, "malformed")
								if (parsed.kind === "malformed") {
									assert.ok(Str.includes("identity")(parsed.detail), parsed.detail)
								}
								return
							}
							case "manifest-extra-member-rejected": {
								const extraText = `{"digest":"${sampleDigestA}","entry":"grizzle-compile","extra":1,"format":"grizzle.engine.manifest","identity":"${sampleIdentityA}","target":"linux-arm64","version":2}`
								const parsed = readManifest("linux-arm64", extraText)
								assert.equal(parsed.kind, "malformed")
								return
							}
							case "engineIn-v1-older-pack":
							case "engineIdentityIn-v1-older-pack": {
								const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-eid-v1-" })
								yield* fs.writeFileString(joinPath(dir, "engine.json"), v1Text)
								const err = yield* mode === "engineIn-v1-older-pack"
									? Effect.flip(engineIn(dir, "linux-arm64"))
									: Effect.flip(engineIdentityIn(dir, "linux-arm64"))
								assert.equal(err.reason._tag, "EngineFault")
								const diag = diagnosticOf(err.reason)
								assert.equal(diag.status, 70)
								const line = diag.lines[0] ?? ""
								assert.ok(Str.includes("GZ0920")(line), line)
								assert.ok(Str.includes("older pack")(line), line)
								assert.ok(Str.includes("repacked or reinstalled")(line), line)
								assert.equal(
									Str.includes("malformed")(line),
									false,
									`v1 manifest must not be called malformed: ${line}`
								)
								return
							}
							case "engineIdentityIn-valid": {
								const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-eid-in-" })
								yield* fs.writeFileString(joinPath(dir, "engine.json"), validManifest)
								const res = yield* engineIdentityIn(dir, "linux-arm64")
								assert.deepEqual(res, { kind: "known", identity: sampleIdentityA, at: dir })
								return
							}
							case "engineIdentityIn-empty-dir-absent": {
								const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-eid-absent-" })
								const res = yield* engineIdentityIn(dir, "linux-arm64")
								assert.deepEqual(res, { kind: "absent" })
								return
							}
							case "engineIdentityIn-missing-dir-absent": {
								const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-eid-missing-" })
								const res = yield* engineIdentityIn(joinPath(dir, "nonexistent"), "linux-arm64")
								assert.deepEqual(res, { kind: "absent" })
								return
							}
							case "engineIn-empty-dir-not-installed":
							case "engineIn-missing-dir-not-installed": {
								const base = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-ein-absent-" })
								const dir =
									mode === "engineIn-empty-dir-not-installed" ? base : joinPath(base, "nonexistent")
								const err = yield* Effect.flip(engineIn(dir, "linux-arm64"))
								assert.equal(err.reason._tag, "EngineFault")
								const diag = diagnosticOf(err.reason)
								assert.equal(diag.status, 70)
								const line = diag.lines[0] ?? ""
								assert.ok(Str.includes("GZ0920")(line), line)
								assert.ok(Str.includes("is not installed")(line), line)
								assert.equal(
									Str.includes("holds files without engine.json")(line),
									false,
									`truly absent/empty dir must keep is not installed: ${line}`
								)
								return
							}
							case "engineIn-nonempty-dir-without-manifest-faults":
							case "engineIdentityIn-nonempty-dir-without-manifest-faults": {
								const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-eid-half-" })
								yield* fs.writeFileString(joinPath(dir, "grizzle-compile"), "#!/bin/sh\n")
								const genErr = yield* Effect.flip(engineIn(dir, "linux-arm64"))
								const readyErr = yield* Effect.flip(engineIdentityIn(dir, "linux-arm64"))
								assert.equal(genErr.reason._tag, "EngineFault")
								assert.equal(readyErr.reason._tag, "EngineFault")
								const genDiag = diagnosticOf(genErr.reason)
								const readyDiag = diagnosticOf(readyErr.reason)
								assert.equal(genDiag.status, 70)
								assert.equal(readyDiag.status, 70)
								const genLine = genDiag.lines[0] ?? ""
								const readyLine = readyDiag.lines[0] ?? ""
								assert.equal(
									genLine,
									readyLine,
									"half-unpacked target must produce the exact same diagnostic in engineIn and engineIdentityIn"
								)
								assert.ok(Str.includes("GZ0920")(genLine), genLine)
								assert.ok(
									Str.includes(
										`the engine's target directory ${dir} holds files without engine.json; repack or reinstall the engine`
									)(genLine),
									genLine
								)
								assert.equal(
									Str.includes("is not installed")(genLine),
									false,
									`half-unpacked target must not say is not installed: ${genLine}`
								)
								return
							}
							case "engineIdentityIn-malformed": {
								const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-eid-bad-" })
								yield* fs.writeFileString(joinPath(dir, "engine.json"), "{bad")
								const err = yield* Effect.flip(engineIdentityIn(dir, "linux-arm64"))
								assert.equal(err.reason._tag, "EngineFault")
								return
							}
							case "builtEngineIdentity-valid": {
								const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-eid-stamp-" })
								const exe = joinPath(dir, "grizzle-compile")
								yield* fs.makeDirectory(joinPath(dir, "grizzle-compile_app"), { recursive: true })
								yield* fs.writeFileString(
									joinPath(dir, "grizzle-compile_app/grizzle-compile.ss.stamp"),
									`source_key=${sampleDigestA}\nengine_identity=${sampleIdentityA}\nss_sha256=${sampleDigestA}\ngit_head=unknown\n`
								)
								const res = yield* builtEngineIdentity(exe)
								assert.deepEqual(res, { kind: "known", identity: sampleIdentityA, at: exe })
								return
							}
							case "builtEngineIdentity-absent": {
								const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-eid-nostamp-" })
								const res = yield* builtEngineIdentity(joinPath(dir, "grizzle-compile"))
								assert.deepEqual(res, { kind: "absent" })
								return
							}
							case "builtEngineIdentity-missing-key": {
								const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-eid-nokey-" })
								const exe = joinPath(dir, "grizzle-compile")
								yield* fs.makeDirectory(joinPath(dir, "grizzle-compile_app"), { recursive: true })
								yield* fs.writeFileString(
									joinPath(dir, "grizzle-compile_app/grizzle-compile.ss.stamp"),
									`source_key=${sampleDigestA}\nss_sha256=${sampleDigestA}\ngit_head=unknown\n`
								)
								const err = yield* Effect.flip(builtEngineIdentity(exe))
								assert.equal(err.reason._tag, "EngineFault")
								return
							}
							case "builtEngineIdentity-invalid-hex": {
								const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-eid-badhex-" })
								const exe = joinPath(dir, "grizzle-compile")
								yield* fs.makeDirectory(joinPath(dir, "grizzle-compile_app"), { recursive: true })
								yield* fs.writeFileString(
									joinPath(dir, "grizzle-compile_app/grizzle-compile.ss.stamp"),
									`engine_identity=dev\n`
								)
								const err = yield* Effect.flip(builtEngineIdentity(exe))
								assert.equal(err.reason._tag, "EngineFault")
								return
							}
							case "builtEngineIdentity-repeated-key": {
								const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-eid-dup-" })
								const exe = joinPath(dir, "grizzle-compile")
								yield* fs.makeDirectory(joinPath(dir, "grizzle-compile_app"), { recursive: true })
								yield* fs.writeFileString(
									joinPath(dir, "grizzle-compile_app/grizzle-compile.ss.stamp"),
									`engine_identity=${sampleIdentityA}\nengine_identity=${sampleIdentityA}\n`
								)
								const err = yield* Effect.flip(builtEngineIdentity(exe))
								assert.equal(err.reason._tag, "EngineFault")
								return
							}
							case "packagedEngineIdentity-unsupported-platform": {
								const res = yield* packagedEngineIdentity("freebsd", "riscv64")
								assert.deepEqual(res, { kind: "absent" })
								return
							}
							case "packagedEngineIdentity-absent-package-no-compiler":
							case "packagedEngineIdentity-broken-package-faults": {
								const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
								const iso = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-eid-iso-" })
								yield* copyTree(fs, `${checkoutRoot}/packages/cli/src`, `${iso}/packages/cli/src`)
								yield* fs.copyFile(
									`${checkoutRoot}/packages/cli/package.json`,
									`${iso}/packages/cli/package.json`
								)
								yield* copyTree(fs, `${checkoutRoot}/packages/text/src`, `${iso}/packages/text/src`)
								yield* fs.copyFile(
									`${checkoutRoot}/packages/text/package.json`,
									`${iso}/packages/text/package.json`
								)
								yield* fs.makeDirectory(`${iso}/node_modules/@bjornpagen`, { recursive: true })
								yield* fs.symlink(
									`${checkoutRoot}/node_modules/effect`,
									`${iso}/node_modules/effect`
								)
								yield* fs.symlink(
									`${checkoutRoot}/node_modules/@effect`,
									`${iso}/node_modules/@effect`
								)
								yield* fs.symlink(
									`${iso}/packages/text`,
									`${iso}/node_modules/@bjornpagen/grizzle-text`
								)
								if (mode === "packagedEngineIdentity-broken-package-faults") {
									yield* fs.makeDirectory(`${iso}/node_modules/@bjornpagen/grizzle-engine`, {
										recursive: true
									})
									yield* fs.writeFileString(
										`${iso}/node_modules/@bjornpagen/grizzle-engine/package.json`,
										'{"name":"@bjornpagen/grizzle-engine","type":"module","exports":{".":"./index.js"}}\n'
									)
									yield* fs.writeFileString(
										`${iso}/node_modules/@bjornpagen/grizzle-engine/index.js`,
										"export const broken = (\n"
									)
								}
								const script = `
import * as NodeServices from "@effect/platform-node/NodeServices"
import { Effect } from "effect"
import { packagedEngineIdentity } from "./packages/cli/src/engine.ts"
const outcome = await Effect.runPromise(
	packagedEngineIdentity("linux", "arm64").pipe(
		Effect.map((id) => ({ ok: true, id })),
		Effect.catch((err) => Effect.succeed({ ok: false, tag: err.reason._tag, detail: err.message })),
		Effect.provide(NodeServices.layer)
	)
)
console.log(JSON.stringify(outcome))
`
								const handle = yield* spawner.spawn(
									ChildProcess.make(process.execPath, ["--input-type=module", "-e", script], {
										cwd: iso,
										stdin: "ignore"
									})
								)
								const [stdout, stderr, exit] = yield* Effect.all(
									[
										handle.stdout.pipe(Stream.decodeText, Stream.mkString),
										handle.stderr.pipe(Stream.decodeText, Stream.mkString),
										handle.exitCode
									],
									{ concurrency: "unbounded" }
								)
								assert.equal(
									Number(exit),
									0,
									`${mode} child exited ${String(exit)}: stdout=${stdout} stderr=${stderr}`
								)
								if (mode === "packagedEngineIdentity-absent-package-no-compiler") {
									assert.equal(Str.trim(stdout), '{"ok":true,"id":{"kind":"absent"}}')
								} else {
									assert.ok(
										Str.includes('"ok":false')(stdout) &&
											Str.includes('"tag":"EngineFault"')(stdout),
										`broken engine package must fail EngineFault, got: ${stdout}`
									)
								}
								return
							}
							case "engineInSource-reads-manifest-identity": {
								const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-eid-src-" })
								yield* fs.writeFileString(joinPath(dir, "grizzle-compile"), "#!/bin/sh\n")
								yield* fs.chmod(joinPath(dir, "grizzle-compile"), 0o755)
								const files = yield* artifactFiles(dir)
								const digest = artifactDigest(
									"linux-arm64",
									"grizzle-compile",
									sampleIdentityA,
									files
								)
								yield* fs.writeFileString(
									joinPath(dir, "engine.json"),
									manifestText({
										format: "grizzle.engine.manifest",
										version: 2,
										target: "linux-arm64",
										entry: "grizzle-compile",
										digest,
										identity: sampleIdentityA
									})
								)
								const src = engineInSource(dir, "linux-arm64")
								const resolvedEngine = yield* src.engine
								const resolvedId = yield* src.identity
								assert.equal(resolvedEngine.executable, joinPath(dir, "grizzle-compile"))
								assert.deepEqual(resolvedId, {
									kind: "known",
									identity: sampleIdentityA,
									at: dir
								})
								return
							}
						}
					})
				),
		oracle: {
			kind: "specification",
			name: "packages/text/src/engine-manifest.ts readManifest v2/olderVersion and packages/cli/src/engine.ts engineIdentityIn/builtEngineIdentity/packagedEngineIdentity"
		},
		box: "manifest v2 identity validation, v1 older-pack refusal, engineIn/engineIdentityIn empty/missing/half-installed/malformed handling, builtEngineIdentity, packagedEngineIdentity absent/unsupported/broken handling, and engineInSource (24 cases)",
		kept: [],
		kills: [
			{
				file: "packages/text/src/engine-manifest.ts",
				original: "\tif (!isEngineDigest(identity)) {",
				replacement: "\tif (false) {",
				why: "Skipping identity hex validation accepts non-SHA-256 identity strings in engine.json."
			},
			{
				file: "packages/text/src/engine-manifest.ts",
				original:
					'\tif (typeof version === "number" && Number.isInteger(version) && version >= 1 && version < 2) {',
				replacement: "\tif (false) {",
				why: "Skipping olderVersion classification reports a v1 engine manifest as malformed instead of an older pack."
			},
			{
				file: "packages/text/src/engine-manifest.ts",
				original: "\tif (version !== 2) {",
				replacement: "\tif (false) {",
				why: "Skipping manifest version 2 verification accepts unsupported manifest versions."
			},
			{
				file: "packages/cli/src/engine.ts",
				original:
					'\t\tcase "olderVersion":\n\t\t\treturn Effect.fail(\n\t\t\t\tfault(\n\t\t\t\t\t`the engine at ${manifestFile} is from an older pack (manifest version ${String(read.version)}, expected 2) and must be repacked or reinstalled for this Grizzle`\n\t\t\t\t)\n\t\t\t)',
				replacement:
					'\t\tcase "olderVersion":\n\t\t\treturn Effect.fail(\n\t\t\t\tfault(`the engine\'s manifest ${manifestFile} is malformed: not grizzle.engine.manifest version 2`)\n\t\t\t)',
				why: "Calling an older v1 pack malformed instead of advising repack/reinstall breaks operator guidance."
			},
			{
				file: "packages/cli/src/engine.ts",
				original: '\t\t\t: { kind: "known", identity: state.manifest.identity, at: directory }',
				replacement: '\t\t\t: { kind: "absent" }',
				why: "Returning absent instead of manifest.identity disables engine identity matching."
			},
			{
				file: "packages/cli/src/engine.ts",
				original:
					"\t\t\treturn yield* fault(\n\t\t\t\t`the engine's target directory ${directory} holds files without engine.json; repack or reinstall the engine`\n\t\t\t)",
				replacement: '\t\t\treturn { kind: "absent" }',
				why: "Treating a non-empty target directory without engine.json as absent silently ignores a half-installed engine in ready and misreports it as not installed in generate."
			},
			{
				file: "packages/cli/src/engine.ts",
				original:
					'\t\t\tif (Option.isNone(entries) || entries.value.length === 0) {\n\t\t\t\treturn { kind: "absent" }\n\t\t\t}',
				replacement:
					"\t\t\tif (Option.isNone(entries) || entries.value.length === 0) {\n\t\t\t\treturn yield* fault(`the engine's target directory ${directory} is missing or empty`)\n\t\t\t}",
				why: "Faulting on a missing or empty target directory refuses checkouts without packed targets and breaks the is-not-installed message in engineIn."
			},
			{
				file: "packages/cli/src/engine.ts",
				original:
					'\t\tconst manifest = yield* parseManifestIn(manifestFile, target, text)\n\t\treturn { kind: "present", manifest }',
				replacement:
					'\t\treturn yield* parseManifestIn(manifestFile, target, text).pipe(\n\t\t\tEffect.map((manifest): TargetDirectoryState => ({ kind: "present", manifest })),\n\t\t\tEffect.orElseSucceed((): TargetDirectoryState => ({ kind: "absent" }))\n\t\t)',
				why: "Treating a malformed engine.json as absent fails open instead of raising EngineFault."
			},
			{
				file: "packages/cli/src/engine.ts",
				original:
					'\t\tconst of = targetOf(platform, arch)\n\t\tif (of.kind === "unsupported") {\n\t\t\treturn { kind: "absent" }\n\t\t}',
				replacement:
					'\t\tconst of = targetOf(platform, arch)\n\t\tif (of.kind === "unsupported") {\n\t\t\treturn yield* fault(`no engine is built for ${of.platform}-${of.arch}`)\n\t\t}',
				why: "Faulting on an unsupported platform in packagedEngineIdentity refuses lawful deploys on hosts without a prebuilt engine."
			},
			{
				file: "packages/cli/src/engine.ts",
				original: '\t\t\t\tif (found.kind === "known" || !isEngineDigest(value)) {',
				replacement: "\t\t\t\tif (!isEngineDigest(value)) {",
				why: "Allowing duplicate engine_identity lines in .ss.stamp silently overwrites the first identity."
			},
			{
				file: "packages/cli/src/engine.ts",
				original: '\t\tif (found.kind === "absent") {',
				replacement: "\t\tif (false) {",
				why: "Accepting a .ss.stamp without engine_identity silently degrades to absent instead of failing closed."
			},
			{
				file: "packages/cli/src/engine.ts",
				original: '\t\t\t\tisEnginePackageAbsent(cause)\n\t\t\t\t\t? { kind: "notInstalled" }',
				replacement: '\t\t\t\tfalse\n\t\t\t\t\t? { kind: "notInstalled" }',
				why: "Refusing absent @bjornpagen/grizzle-engine breaks lawful --prod deploy closures."
			},
			{
				file: "packages/cli/src/engine.ts",
				original: '\t\t\t\tisEnginePackageAbsent(cause)\n\t\t\t\t\t? { kind: "notInstalled" }',
				replacement: '\t\t\t\tBoolean(cause)\n\t\t\t\t\t? { kind: "notInstalled" }',
				why: "Swallowing non-not-found import errors hides a corrupt installed @bjornpagen/grizzle-engine package."
			}
		]
	}
)
