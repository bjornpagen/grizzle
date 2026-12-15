/**
 * Running the engine (packages/engine/src/protocol.ts): one process per run, started with an empty environment,
 * handed one request line on its standard input, which it then closes; the engine answers one line and exits 0. The
 * engine is any executable that keeps the contract: the packaged one for the host's target, its digest checked before
 * it runs, or, in tests, a stand-in run by Node.
 */

import {
	type ArtifactFile,
	artifactDigest,
	readManifest,
	type Target,
	targetDirectory,
	targetOf,
	targetsRoot
} from "@bjornpagen/grizzle-engine"
import { type Answer, readAnswer } from "@bjornpagen/grizzle-engine/protocol"
import { engineSource } from "@bjornpagen/grizzle-engine/source"
import { Array as Arr, Effect, FileSystem, Order, Path, Stream, String as Str } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { type CliError, cliError, EngineFault, EngineUnbuilt } from "#cli/errors.ts"

/** An engine to run: its executable and the arguments it is run with. */
export interface Engine {
	readonly executable: string
	readonly args: ReadonlyArray<string>
}

const fault = (detail: string): CliError => cliError(new EngineFault({ detail }))

/** The owner's execute bit of a file's mode. */
const ownerExecute = 0o100

/**
 * Every regular file of an artifact's directory but its manifest, with its mode, read for its digest: a symbolic link
 * anywhere in it is refused, so the digest covers every byte the entry can load from beside itself.
 */
export const artifactFiles = (
	directory: string
): Effect.Effect<ReadonlyArray<ArtifactFile>, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const unreadable = (e: { readonly message: string }): CliError =>
			fault(`the engine's artifact ${directory} does not read: ${e.message}`)
		const entries = yield* fs
			.readDirectory(directory, { recursive: true })
			.pipe(Effect.mapError(unreadable))
		const files: Array<ArtifactFile> = []
		for (const entry of entries) {
			const relative = Arr.join(Str.split(path.sep)(entry), "/")
			const file = path.join(directory, entry)
			const info = yield* fs.lstat(file).pipe(Effect.mapError(unreadable))
			if (info.type === "SymbolicLink") {
				return yield* fault(`the engine's artifact holds a symbolic link, ${relative}`)
			}
			if (info.type === "File" && relative !== "engine.json") {
				const bytes = yield* fs.readFile(file).pipe(Effect.mapError(unreadable))
				files.push({ path: relative, executable: (info.mode & ownerExecute) !== 0, bytes })
			}
		}
		return files
	})

/**
 * The engine of `target` packed under `root` from the compiler of source digest `source`: its manifest read and its
 * digest held. An engine packed from any other source lives under another digest and is never found: its absence is
 * refused GZ0934, naming the source needed and the sources packed, before any work.
 */
export const engineIn = (
	root: string,
	source: string,
	target: Target
): Effect.Effect<Engine, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const directory = targetDirectory(root, source, target)
		const manifestFile = path.join(directory, "engine.json")
		const installed = yield* fs.exists(manifestFile).pipe(Effect.orElseSucceed(() => false))
		if (!installed) {
			const sources = yield* fs.readDirectory(root).pipe(Effect.orElseSucceed(() => []))
			const built = yield* Effect.filter(sources, (s) =>
				fs
					.exists(path.join(targetDirectory(root, s, target), "engine.json"))
					.pipe(Effect.orElseSucceed(() => false))
			)
			return yield* cliError(
				new EngineUnbuilt({ target, needed: source, built: Arr.sort(built, Order.String) })
			)
		}
		const text = yield* fs
			.readFileString(manifestFile)
			.pipe(
				Effect.mapError((e) =>
					fault(`the engine's manifest ${manifestFile} does not read: ${e.message}`)
				)
			)
		const read = readManifest(source, target, text)
		if (read.kind === "malformed") {
			return yield* fault(`the engine's manifest ${manifestFile} is malformed: ${read.detail}`)
		}
		const files = yield* artifactFiles(directory)
		if (artifactDigest(target, read.manifest.entry, files) !== read.manifest.digest) {
			return yield* fault(`the engine's artifact ${directory} does not hold its manifest's digest`)
		}
		return { executable: path.join(directory, read.manifest.entry), args: [] }
	})

/**
 * The packaged engine for the platform and architecture Node reports: its target's artifact in the engine package,
 * packed from the compiler this command line ships beside (engineSource), the one check every command that runs the
 * engine passes before any work.
 */
export const packagedEngine = (
	platform: string,
	arch: string
): Effect.Effect<Engine, CliError, FileSystem.FileSystem | Path.Path> => {
	const of = targetOf(platform, arch)
	if (of.kind === "unsupported") {
		return Effect.fail(fault(`no engine is built for ${of.platform}-${of.arch}`))
	}
	return Effect.try({
		try: engineSource,
		catch: (e) =>
			fault(`the compiler's source does not read, so no engine is known to be its: ${String(e)}`)
	}).pipe(Effect.flatMap((source) => engineIn(targetsRoot, source, of.target)))
}

/**
 * Sends the engine one request line and reads its one answer line: an exit other than 0, or output other than one
 * line, is the engine's fault.
 */
export const exchange = (
	engine: Engine,
	request: string
): Effect.Effect<Answer, CliError, ChildProcessSpawner.ChildProcessSpawner> =>
	Effect.scoped(
		Effect.gen(function* () {
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const input = Stream.make(new TextEncoder().encode(`${request}\n`))
			const handle = yield* spawner
				.spawn(ChildProcess.make(engine.executable, engine.args, { env: {}, stdin: input }))
				.pipe(Effect.mapError((e) => fault(`${engine.executable} did not start: ${e.message}`)))
			const [stdout, stderr, exit] = yield* Effect.all(
				[
					handle.stdout.pipe(Stream.decodeText, Stream.mkString),
					handle.stderr.pipe(Stream.decodeText, Stream.mkString),
					handle.exitCode
				],
				{ concurrency: "unbounded" }
			).pipe(Effect.mapError((e) => fault(`${engine.executable} failed: ${e.message}`)))
			if (exit !== 0) {
				return yield* fault(`${engine.executable} ended with status ${exit}: ${Str.trim(stderr)}`)
			}
			const lines = Str.split("\n")(stdout)
			const [line, end, ...rest] = lines
			if (end !== "" || Arr.isArrayNonEmpty(rest)) {
				return yield* fault(
					`${engine.executable} answered other than one line: ${Str.trim(stderr)}`
				)
			}
			const answer = readAnswer(line)
			if (answer.kind === "malformed") {
				return yield* fault(
					`${engine.executable} answered no grizzle.engine.answer: ${answer.detail}`
				)
			}
			return answer.value
		})
	)
