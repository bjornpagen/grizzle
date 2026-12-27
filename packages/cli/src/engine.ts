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
	targetOf
} from "@bjornpagen/grizzle-text/engine-manifest"
import { type Answer, readAnswer } from "@bjornpagen/grizzle-text/protocol"
import { Array as Arr, Context, Effect, FileSystem, Path, Stream, String as Str } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { type CliError, cliError, EngineFault } from "#cli/errors.ts"

/** An engine to run: its executable and the arguments it is run with. */
export interface Engine {
	readonly executable: string
	readonly args: ReadonlyArray<string>
}

/**
 * How the command line exchanges one request line with an engine: `spawn` starts one process per request (the
 * default), while `custom` routes requests to a caller-provided handler.
 */
export type EngineTransportShape =
	| { readonly kind: "spawn" }
	| {
			readonly kind: "custom"
			readonly exchange: (engine: Engine, request: string) => Effect.Effect<Answer, CliError>
	  }

/**
 * The command line's engine transport service: defaults to spawning one process per request (`spawn`), and can be
 * overridden with a custom handler.
 */
export class EngineTransport extends Context.Reference<EngineTransportShape>(
	"@bjornpagen/grizzle/engine/EngineTransport",
	{ defaultValue: (): EngineTransportShape => ({ kind: "spawn" }) }
) {}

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

/** The engine whose artifact is `directory`, built for `target`: its manifest read and its digest held. */
export const engineIn = (
	directory: string,
	target: Target
): Effect.Effect<Engine, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const manifestFile = path.join(directory, "engine.json")
		const text = yield* fs
			.readFileString(manifestFile)
			.pipe(
				Effect.mapError(() => fault(`no engine for ${target}: ${manifestFile} is not installed`))
			)
		const read = readManifest(target, text)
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
 * loaded lazily so runtime consumers without `@bjornpagen/grizzle-engine` never load the prebuilt engine package until
 * a compile command runs.
 */
export const packagedEngine = (
	platform: string,
	arch: string
): Effect.Effect<Engine, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const of = targetOf(platform, arch)
		if (of.kind === "unsupported") {
			return yield* fault(`no engine is built for ${of.platform}-${of.arch}`)
		}
		const { targetDirectory } = yield* Effect.tryPromise({
			try: () => import("@bjornpagen/grizzle-engine"),
			catch: (cause) =>
				fault(
					`@bjornpagen/grizzle-engine is not installed (install it as a devDependency to run grizzle generate, check, plan or migrate new): ${Error.isError(cause) ? cause.message : String(cause)}`
				)
		})
		return yield* engineIn(targetDirectory(of.target), of.target)
	})

/** Spawns one engine process for a single request line and reads its one answer line. */
const spawnExchange = (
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

/**
 * Sends the engine one request line and reads its one answer line: an exit other than 0, or output other than one
 * line, is the engine's fault. Routes through `EngineTransport` when a custom transport is provided.
 */
export const exchange = (
	engine: Engine,
	request: string
): Effect.Effect<Answer, CliError, ChildProcessSpawner.ChildProcessSpawner> =>
	Effect.flatMap(EngineTransport, (transport) =>
		transport.kind === "custom"
			? transport.exchange(engine, request)
			: spawnExchange(engine, request)
	)
