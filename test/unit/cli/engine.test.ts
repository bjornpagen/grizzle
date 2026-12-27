/**
 * The engine boundary (`packages/cli/src/engine.ts`) and the test resident-engine harness (`test/support/engine.ts`):
 *
 * 1. `aPackedArtifactResolvesAndEveryChangeAfterPackingIsRefused`: a packed artifact resolves to its entry, and every
 *    change to it after packing (a byte, an execute bit, an added file, a symbolic link) is refused before it runs.
 * 2. `productionSpawnExchangeEnforcesTheEngineProtocol`: exercises production `exchange` (default `spawn` transport,
 *    no override) across a valid 1-line answer with an empty child environment, non-zero exit code, empty stdout,
 *    missing trailing newline, multi-line stdout, malformed answer JSON, and missing executable.
 * 3. `residentEnginePreservesFramingPairingRecoveryAndCleanClose`: exercises `test/support/engine.ts`'s
 *    `openResidentEngine` across multi-request reuse, >256 KB multi-chunk linear framing, mid-flight interruption
 *    killing and transparently reopening a fresh process, mid-flight crash auto-recovery without poisoning or leaking
 *    stderr to later callers, empty/extra line rejection, non-zero exit verification on clean close, and spawn
 *    fallback for mismatched engines or newline-containing requests.
 *
 * Oracle: the specification, `packages/engine/src/index.ts` `artifactDigest`, `packages/cli/src/engine.ts` `exchange`,
 * and `packages/engine/src/protocol.ts`.
 */

import { assert } from "@bjornpagen/testing/assert"
import { awaitFact } from "@bjornpagen/testing/fact"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Exit, Fiber, FileSystem, Option, String as Str } from "effect"
import { type Engine, exchange } from "#cli/engine.ts"
import { openResidentEngine } from "#test/support/engine.ts"
import { joinPath } from "#test/support/files.ts"
import { packedThenResolved, type Tampering, tamperings } from "#test/unit/cli/engine.fixtures.ts"

const standIn = joinPath(import.meta.dirname, "stand-in-engine.ts")

const standInEngine = (mode: string): Engine => ({
	executable: process.execPath,
	args: [standIn, mode]
})

const validRequest =
	'{"format":"grizzle.engine.request","request":{"installations":[],"kind":"generate"},"version":2}'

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

/** Production `spawnExchange` keeps the one-request, one-line, exit-0, empty-environment contract. */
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
							exchange(
								{ executable: "/nonexistent/grizzle-compile-missing", args: [] },
								validRequest
							)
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
			name: "packages/cli/src/engine.ts exchange: empty env, exit 0, strictly one canonical answer line"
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
				original:
					"\t\t\t\t.spawn(ChildProcess.make(engine.executable, engine.args, { env: {}, stdin: input }))",
				replacement:
					'\t\t\t\t.spawn(ChildProcess.make(engine.executable, engine.args, { env: { LEAK: "1" }, stdin: input }))',
				why: "Leaking environment variables into the spawned engine breaks its empty-environment contract."
			}
		]
	}
)

const residentCases = [
	"multi-request reuse and clean close",
	"large multi-chunk linear framing",
	"interrupted request kills and recovers",
	"crashed engine recovers without poisoning",
	"empty line fails closed and recovers",
	"extra line fails closed and recovers",
	"non-zero exit verified on clean close",
	"mismatched engine and newline fallback"
] as const
type ResidentCase = (typeof residentCases)[number]

/** `test/support/engine.ts`'s `openResidentEngine` enforces linear framing, atomic pairing, recovery, and exit-0 close. */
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
							const resident = yield* openResidentEngine(process.execPath, [standIn, "generate"])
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
						case "crashed engine recovers without poisoning": {
							const resident = yield* openResidentEngine(process.execPath, [
								standIn,
								"resident-crash-on-marker"
							])
							const before = yield* resident.exchange(validRequest)
							assert.equal(before.kind, "generated")
							const pid1 = yield* resident.pid
							const crashed = yield* Effect.flip(resident.exchange('{"kind":"CRASH_MARKER"}'))
							assert.equal(crashed.reason._tag, "EngineFault")
							if (crashed.reason._tag === "EngineFault") {
								assert.ok(Str.includes("status 42")(crashed.reason.detail), crashed.reason.detail)
								assert.ok(
									Str.includes("resident-crash-stderr")(crashed.reason.detail),
									crashed.reason.detail
								)
							}
							const after = yield* resident.exchange(validRequest)
							const pid2 = yield* resident.pid
							assert.equal(after.kind, "generated", "crashed engine reopens transparently")
							assert.ok(pid2 !== pid1, "fresh process started after crash")
							yield* resident.close
							return
						}
						case "empty line fails closed and recovers": {
							const resident = yield* openResidentEngine(process.execPath, [
								standIn,
								"resident-empty-line-on-marker"
							])
							const pid1 = yield* resident.pid
							const emptyErr = yield* Effect.flip(resident.exchange('{"kind":"EMPTY_LINE_MARKER"}'))
							assert.equal(emptyErr.reason._tag, "EngineFault")
							const recovered = yield* resident.exchange(validRequest)
							const pid2 = yield* resident.pid
							assert.equal(recovered.kind, "generated")
							assert.ok(pid2 !== pid1, "empty-line child was discarded and replaced")
							yield* resident.close
							return
						}
						case "extra line fails closed and recovers": {
							const resident = yield* openResidentEngine(process.execPath, [
								standIn,
								"resident-extra-line-on-marker"
							])
							const pid1 = yield* resident.pid
							const extraErr = yield* Effect.flip(resident.exchange('{"kind":"EXTRA_LINE_MARKER"}'))
							assert.equal(extraErr.reason._tag, "EngineFault")
							const recovered = yield* resident.exchange(validRequest)
							const pid2 = yield* resident.pid
							assert.equal(recovered.kind, "generated")
							assert.ok(pid2 !== pid1, "extra-line child was discarded and replaced")
							yield* resident.close
							return
						}
						case "non-zero exit verified on clean close": {
							const resident = yield* openResidentEngine(process.execPath, [
								standIn,
								"resident-exit-70-on-eof"
							])
							const ans = yield* resident.exchange(validRequest)
							assert.equal(ans.kind, "generated")
							const closeErr = yield* Effect.flip(resident.close)
							assert.equal(closeErr.reason._tag, "EngineFault")
							if (closeErr.reason._tag === "EngineFault") {
								assert.ok(Str.includes("status 70")(closeErr.reason.detail), closeErr.reason.detail)
								assert.ok(
									Str.includes("eof-flush-fault")(closeErr.reason.detail),
									closeErr.reason.detail
								)
							}
							const scopedExit = yield* Effect.gen(function* () {
								const r = yield* openResidentEngine(process.execPath, [
									standIn,
									"resident-exit-70-on-eof"
								])
								yield* r.exchange(validRequest)
							}).pipe(Effect.scoped, Effect.exit)
							assert.ok(
								Exit.isFailure(scopedExit),
								"scope close never silently accepts a non-zero exit"
							)
							return
						}
						case "mismatched engine and newline fallback": {
							const resident = yield* openResidentEngine(process.execPath, [standIn, "generate"])
							assert.equal(resident.transport.kind, "custom")
							if (resident.transport.kind === "custom") {
								const other = yield* resident.transport.exchange(standInEngine("ice"), validRequest)
								assert.equal(other.kind, "ice", "mismatched engine routes to spawnExchange")
							}
							const nlErr = yield* Effect.flip(
								resident.exchange(`${validRequest}\n${validRequest}`)
							)
							assert.equal(
								nlErr.reason._tag,
								"EngineFault",
								"newline-containing request falls back to spawnExchange and fails closed on two lines"
							)
							yield* resident.close
							return
						}
					}
				})
			),
		oracle: {
			kind: "specification",
			name: "test/support/engine.ts openResidentEngine: O(n) framing, atomic FIFO pairing, kill-and-reopen recovery, exit-0 close"
		},
		box: "all resident engine framing, interruption, crash recovery, extra/empty line, exit-check, and fallback behaviors",
		kept: [],
		kills: []
	}
)
