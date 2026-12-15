import { DevtoolFailure, failureFrom } from "@bjornpagen/devtools/devtool"
import { runDevtool } from "@bjornpagen/devtools/run"
import {
	artifactDigest,
	manifestText,
	targetDirectory,
	targets,
	targetsRoot
} from "@bjornpagen/grizzle-engine"
import { engineSource } from "@bjornpagen/grizzle-engine/source"
import { Array as Arr, Console, Effect, FileSystem, Path } from "effect"
import { artifactFiles, engineIn } from "#cli/engine.ts"

/**
 * Packs a built grizzle-compile as one target's artifact of the engine package (packages/engine/src/index.ts): the
 * build's directory copied whole, modes kept, into packages/engine/targets/<source>/<target>/, keyed by the source
 * digest of the compiler in this tree (engineSource), which the build is of (whatever was there removed first, and
 * every engine of this target packed from another source with it: none of them could run), and its manifest, engine.json, written beside it with the digest of every file, then read back
 * as the command line reads it, digest checked:
 *
 *   node scripts/dev/pack-engine.ts <target> <build directory> <entry>
 *
 * `<entry>` is the executable's path inside the build directory (`grizzle-compile` for an Idris 2 Chez build's
 * build/exec). A build holding a symbolic link is refused: the digest covers every byte the entry loads from beside
 * itself.
 */
const main = Effect.gen(function* () {
	const fs = yield* FileSystem.FileSystem
	const path = yield* Path.Path
	const [targetName, source, entry, ...rest] = yield* Effect.sync((): ReadonlyArray<string> =>
		process.argv.slice(2)
	)
	const [target] = Arr.filter(targets, (t) => t === targetName)
	if (
		target === undefined ||
		source === undefined ||
		entry === undefined ||
		Arr.isArrayNonEmpty(rest)
	) {
		return yield* DevtoolFailure.make({
			detail: `Name the target (${Arr.join(targets, ", ")}), the build directory and the entry: node scripts/dev/pack-engine.ts <target> <build directory> <entry>`
		})
	}
	const compiled = yield* Effect.try({
		try: engineSource,
		catch: failureFrom("the compiler's source does not read")
	})
	const from = path.resolve(source)
	const to = targetDirectory(targetsRoot, compiled, target)
	const packed = yield* fs.readDirectory(targetsRoot).pipe(Effect.orElseSucceed(() => []))
	yield* Effect.forEach(
		Arr.filter(packed, (s) => s !== compiled),
		(s) =>
			fs
				.remove(targetDirectory(targetsRoot, s, target), { recursive: true, force: true })
				.pipe(Effect.mapError(failureFrom(`the stale engine ${s}/${target} could not be removed`)))
	)
	const files = yield* artifactFiles(from).pipe(
		Effect.mapError(failureFrom(`${from} is no artifact`))
	)
	if (!Arr.some(files, (f) => f.path === entry && f.executable)) {
		return yield* DevtoolFailure.make({ detail: `${entry} is no executable file of ${from}` })
	}
	yield* fs
		.remove(to, { recursive: true, force: true })
		.pipe(Effect.mapError(failureFrom(`${to} could not be removed`)))
	yield* fs
		.copy(from, to)
		.pipe(Effect.mapError(failureFrom(`${from} could not be copied to ${to}`)))
	const digest = artifactDigest(target, entry, files)
	const manifest = manifestText({
		format: "grizzle.engine.manifest",
		version: 2,
		source: compiled,
		target,
		entry,
		digest
	})
	yield* fs
		.writeFileString(path.join(to, "engine.json"), manifest)
		.pipe(Effect.mapError(failureFrom(`${to}/engine.json could not be written`)))
	yield* engineIn(targetsRoot, compiled, target).pipe(
		Effect.mapError(failureFrom(`${to} does not read back as an engine`))
	)
	yield* Console.log(
		`packed ${target} of source ${compiled}: ${files.length} files, digest ${digest}`
	)
	return 0
})

runDevtool(main)
