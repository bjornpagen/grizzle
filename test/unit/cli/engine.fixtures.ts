/**
 * What the properties of engine.test.ts read: an artifact packed into a scratch directory as
 * scripts/dev/pack-engine.ts packs one (the files, then the canonical manifest with their digest), and every way the
 * artifact can stop being the one its manifest names.
 */

import { artifactDigest, manifestText } from "@bjornpagen/grizzle-engine"
import { assert } from "@bjornpagen/testing/assert"
import type { Gen } from "@bjornpagen/testing/gen"
import { element } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import { artifactFiles, engineIn } from "#cli/engine.ts"
import { diagnosticOf } from "#cli/errors.ts"
import { joinPath, repoRoot } from "#test/support/files.ts"

/**
 * Where a case's scratch copy lives: under the repository's node_modules, so its modules resolve the workspace's
 * packages and no check that reads the repository's files meets a copy while it exists.
 */
const scratch = joinPath(repoRoot, "node_modules/.cache/grizzle-cli-tests")

/** What is done to a packed artifact before it is resolved. */
export type Tampering =
	| "none"
	| "a changed byte"
	| "a lost execute bit"
	| "an added file"
	| "a symbolic link"
	| "an altered manifest identity"

export const tamperings: Gen<Tampering> = (s) =>
	s.draw(
		element([
			"none",
			"a changed byte",
			"a lost execute bit",
			"an added file",
			"a symbolic link",
			"an altered manifest identity"
		] as const)
	)

const testEngineIdentity = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
const alteredEngineIdentity = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210"

const tamper = (
	dir: string,
	digest: string,
	t: Tampering
): Effect.Effect<void, never, FileSystem.FileSystem> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		switch (t) {
			case "none":
				return
			case "a changed byte":
				return yield* fs.writeFileString(joinPath(dir, "app/boot.bin"), "boot!")
			case "a lost execute bit":
				return yield* fs.chmod(joinPath(dir, "grizzle-compile"), 0o644)
			case "an added file":
				return yield* fs.writeFileString(joinPath(dir, "app/extra.so"), "extra")
			case "a symbolic link":
				return yield* fs.symlink("boot.bin", joinPath(dir, "app/link.bin"))
			case "an altered manifest identity":
				return yield* fs.writeFileString(
					joinPath(dir, "engine.json"),
					manifestText({
						format: "grizzle.engine.manifest",
						version: 2,
						target: "linux-arm64",
						entry: "grizzle-compile",
						digest,
						identity: alteredEngineIdentity
					})
				)
		}
	}).pipe(Effect.orDie)

/**
 * A packed artifact resolves to its entry; every tampering after packing is refused as an engine fault before the
 * entry could run.
 */
export const packedThenResolved = (t: Tampering, c: Case<Tampering>) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		yield* fs.makeDirectory(scratch, { recursive: true })
		const dir = yield* fs.makeTempDirectoryScoped({ directory: scratch, prefix: "cli-" })
		yield* fs.makeDirectory(joinPath(dir, "app"))
		yield* fs.writeFileString(joinPath(dir, "grizzle-compile"), "#!/bin/sh\n")
		yield* fs.chmod(joinPath(dir, "grizzle-compile"), 0o755)
		yield* fs.writeFileString(joinPath(dir, "app/boot.bin"), "boot")
		const files = yield* artifactFiles(dir)
		const digest = artifactDigest("linux-arm64", "grizzle-compile", testEngineIdentity, files)
		yield* fs.writeFileString(
			joinPath(dir, "engine.json"),
			manifestText({
				format: "grizzle.engine.manifest",
				version: 2,
				target: "linux-arm64",
				entry: "grizzle-compile",
				digest,
				identity: testEngineIdentity
			})
		)
		c.note(t)
		yield* tamper(dir, digest, t)
		if (t === "none") {
			const resolved = yield* engineIn(dir, "linux-arm64")
			assert.equal(
				resolved.executable,
				joinPath(dir, "grizzle-compile"),
				"the packed artifact resolves to its entry"
			)
			return
		}
		const { reason } = yield* Effect.flip(engineIn(dir, "linux-arm64"))
		assert.equal(reason._tag, "EngineFault", "as an engine fault")
		const diag = diagnosticOf(reason)
		assert.equal(diag.status, 70)
		const line = Arr.join(diag.lines, "\n")
		if (t !== "a symbolic link") {
			assert.ok(
				Str.includes("does not hold its manifest's digest; repack or reinstall the engine")(line),
				`digest mismatch must name repack or reinstall remedy, got: ${line}`
			)
		}
	}).pipe(Effect.orDie)
