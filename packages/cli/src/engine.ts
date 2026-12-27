/**
 * Running the engine (packages/engine/src/protocol.ts): one process per run, started with an empty environment,
 * handed one request line on its standard input, which it then closes; the engine answers one line and exits 0. The
 * engine is any executable that keeps the contract: the packaged one for the host's target, its digest checked before
 * it runs, or, in tests, a stand-in run by Node.
 */

import {
	type ArtifactFile,
	artifactDigest,
	isEngineDigest,
	type Manifest,
	readManifest,
	type Target,
	targetOf
} from "@bjornpagen/grizzle-text/engine-manifest"
import { type Answer, readAnswer } from "@bjornpagen/grizzle-text/protocol"
import {
	Array as Arr,
	Effect,
	FileSystem,
	Option,
	Path,
	Predicate,
	Stream,
	String as Str
} from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { type CliError, cliError, EngineFault } from "#cli/errors.ts"

/** An engine to run: its executable, its arguments, and how it exchanges one request line for one answer. */
export interface Engine {
	readonly executable: string
	readonly args: ReadonlyArray<string>
	readonly exchange: (
		request: string
	) => Effect.Effect<Answer, CliError, ChildProcessSpawner.ChildProcessSpawner>
}

/**
 * Compiler source identity read from the engine artifact the CLI would run:
 * - `known`: read directly from the resolved engine target's `engine.json` (or an unpacked engine build's stamp),
 *   paired with the path where that engine stands (`at`);
 * - `absent`: no engine artifact is installed in this environment (for example a `--prod` deploy closure without the
 *   `@bjornpagen/grizzle-engine` devDependency).
 */
export type ExpectedEngineIdentity =
	| { readonly kind: "known"; readonly identity: string; readonly at: string }
	| { readonly kind: "absent" }

/**
 * How the command line resolves its engine executable (for compile commands) and its compiler source identity (for
 * `grizzle ready`), both bound to the same engine artifact by construction.
 */
export interface EngineSource<R> {
	readonly engine: Effect.Effect<Engine, CliError, R>
	readonly identity: Effect.Effect<ExpectedEngineIdentity, CliError, R>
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

/** Parses `manifestFile` for `target`, distinguishing an older-pack manifest from a malformed file. */
const parseManifestIn = (
	manifestFile: string,
	target: Target,
	text: string
): Effect.Effect<Manifest, CliError> => {
	const read = readManifest(target, text)
	switch (read.kind) {
		case "read":
			return Effect.succeed(read.manifest)
		case "olderVersion":
			return Effect.fail(
				fault(
					`the engine at ${manifestFile} is from an older pack (manifest version ${String(read.version)}, expected 2) and must be repacked or reinstalled for this Grizzle`
				)
			)
		case "malformed":
			return Effect.fail(
				fault(`the engine's manifest ${manifestFile} is malformed: ${read.detail}`)
			)
	}
}

/**
 * State of an engine target directory's manifest (`directory/engine.json`), shared by `engineIn` (`generate`, `check`,
 * `plan`, `migrate new`) and `engineIdentityIn` (`ready`) so both commands classify absent/empty, half-installed, and
 * present targets identically.
 */
type TargetDirectoryState =
	| { readonly kind: "absent" }
	| { readonly kind: "present"; readonly manifest: Manifest }

/**
 * Classifies `directory` for `target`:
 * - `absent` when `directory` does not exist or is empty;
 * - `present` carrying the parsed v2 `Manifest` when `directory/engine.json` exists and parses cleanly;
 * - fails closed with `EngineFault` (`GZ0920`) when `directory` holds files without `engine.json` (a half-installed
 *   target), when `engine.json` is from an older pack, or when `directory` or `engine.json` cannot be read or is
 *   malformed.
 */
const classifyTargetDirectory = (
	directory: string,
	target: Target
): Effect.Effect<TargetDirectoryState, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const manifestFile = path.join(directory, "engine.json")
		const present = yield* fs
			.exists(manifestFile)
			.pipe(
				Effect.mapError((e) =>
					fault(`the engine's manifest ${manifestFile} does not read: ${e.message}`)
				)
			)
		if (!present) {
			const entries = yield* fs.readDirectory(directory).pipe(
				Effect.asSome,
				Effect.catchReason("PlatformError", "NotFound", () => Effect.succeedNone),
				Effect.mapError((e) =>
					fault(`the engine's target directory ${directory} does not read: ${e.message}`)
				)
			)
			if (Option.isNone(entries) || entries.value.length === 0) {
				return { kind: "absent" }
			}
			return yield* fault(
				`the engine's target directory ${directory} holds files without engine.json; repack or reinstall the engine`
			)
		}
		const text = yield* fs
			.readFileString(manifestFile)
			.pipe(
				Effect.mapError((e) =>
					fault(`the engine's manifest ${manifestFile} does not read: ${e.message}`)
				)
			)
		const manifest = yield* parseManifestIn(manifestFile, target, text)
		return { kind: "present", manifest }
	})

/** The engine whose artifact is `directory`, built for `target`: its manifest read and its digest held. */
export const engineIn = (
	directory: string,
	target: Target
): Effect.Effect<Engine, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const path = yield* Path.Path
		const state = yield* classifyTargetDirectory(directory, target)
		if (state.kind === "absent") {
			const manifestFile = path.join(directory, "engine.json")
			return yield* fault(`no engine for ${target}: ${manifestFile} is not installed`)
		}
		const { manifest } = state
		const files = yield* artifactFiles(directory)
		if (artifactDigest(target, manifest.entry, manifest.identity, files) !== manifest.digest) {
			return yield* fault(
				`the engine's artifact ${directory} does not hold its manifest's digest; repack or reinstall the engine`
			)
		}
		return spawnEngine(path.join(directory, manifest.entry), [])
	})

/** Whether a dynamic import error reports that `@bjornpagen/grizzle-engine` itself is not installed. */
const isEnginePackageAbsent = (cause: unknown): boolean => {
	if (!Predicate.isObject(cause) || Arr.isArray(cause)) {
		return false
	}
	const code: unknown = Reflect.get(cause, "code")
	const message: unknown = Reflect.get(cause, "message")
	return (
		code === "ERR_MODULE_NOT_FOUND" &&
		typeof message === "string" &&
		Str.includes("'@bjornpagen/grizzle-engine'")(message)
	)
}

/**
 * Reads the compiler source identity recorded in `directory/engine.json` for `target`.
 * Returns `absent` only when `directory` does not exist or is empty; fails closed with `EngineFault` (`GZ0920`) when
 * `directory` holds files without `engine.json` (a half-installed target) or when `engine.json` is from an older pack,
 * unreadable, or malformed.
 */
export const engineIdentityIn = (
	directory: string,
	target: Target
): Effect.Effect<ExpectedEngineIdentity, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.map(classifyTargetDirectory(directory, target), (state): ExpectedEngineIdentity =>
		state.kind === "absent"
			? { kind: "absent" }
			: { kind: "known", identity: state.manifest.identity, at: directory }
	)

/**
 * Reads the compiler source identity from an unpacked Idris build's provenance stamp
 * (`<dir>/<name>_app/<name>.ss.stamp`) written alongside `executable` by `compiler/test/lib.sh`.
 * Returns `absent` when no stamp stands beside `executable`; fails closed when the stamp is present but malformed.
 */
export const builtEngineIdentity = (
	executable: string
): Effect.Effect<ExpectedEngineIdentity, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const base = path.basename(executable)
		const stampFile = path.join(path.dirname(executable), `${base}_app`, `${base}.ss.stamp`)
		const present = yield* fs
			.exists(stampFile)
			.pipe(
				Effect.mapError((e) => fault(`the engine's stamp ${stampFile} does not read: ${e.message}`))
			)
		if (!present) {
			return { kind: "absent" }
		}
		const text = yield* fs
			.readFileString(stampFile)
			.pipe(
				Effect.mapError((e) => fault(`the engine's stamp ${stampFile} does not read: ${e.message}`))
			)
		let found: ExpectedEngineIdentity = { kind: "absent" }
		for (const rawLine of Str.split("\n")(text)) {
			const line = Str.trim(rawLine)
			if (line === "") {
				continue
			}
			if (Str.startsWith("engine_identity=")(line)) {
				const value = Str.slice("engine_identity=".length)(line)
				if (found.kind === "known" || !isEngineDigest(value)) {
					return yield* fault(
						`the engine's stamp ${stampFile} holds an invalid or repeated engine_identity`
					)
				}
				found = { kind: "known", identity: value, at: executable }
			}
		}
		if (found.kind === "absent") {
			return yield* fault(`the engine's stamp ${stampFile} lacks engine_identity`)
		}
		return found
	})

type EnginePackageImportFailure =
	| { readonly kind: "notInstalled" }
	| { readonly kind: "fault"; readonly error: CliError }

/**
 * Resolves the packaged engine's compiler source identity from `@bjornpagen/grizzle-engine`'s `targets/<target>/engine.json`
 * without ever reading `compiler/` sources. Returns `absent` on unsupported host targets, when `@bjornpagen/grizzle-engine`
 * is not installed (`--prod` deploy closures), or when no `engine.json` exists for this target; fails closed on a
 * malformed `engine.json` or broken engine package import.
 */
export const packagedEngineIdentity = (
	platform: string,
	arch: string
): Effect.Effect<ExpectedEngineIdentity, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const of = targetOf(platform, arch)
		if (of.kind === "unsupported") {
			return { kind: "absent" }
		}
		const loaded = yield* Effect.tryPromise({
			try: () => import("@bjornpagen/grizzle-engine"),
			catch: (cause): EnginePackageImportFailure =>
				isEnginePackageAbsent(cause)
					? { kind: "notInstalled" }
					: {
							kind: "fault",
							error: fault(
								`loading @bjornpagen/grizzle-engine failed: ${Error.isError(cause) ? cause.message : String(cause)}`
							)
						}
		}).pipe(
			Effect.map((mod) => ({ kind: "installed" as const, targetDirectory: mod.targetDirectory })),
			Effect.catch((err) =>
				err.kind === "notInstalled"
					? Effect.succeed({ kind: "notInstalled" as const })
					: Effect.fail(err.error)
			)
		)
		if (loaded.kind === "notInstalled") {
			return { kind: "absent" }
		}
		return yield* engineIdentityIn(loaded.targetDirectory(of.target), of.target)
	})

/**
 * The packaged engine for the platform and architecture Node reports: its target's artifact in the engine package,
 * loaded lazily so runtime consumers without `@bjornpagen/grizzle-engine` never load the prebuilt engine package until
 * a compile command runs.
 */
const packagedEngine = (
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

/** Packed engine source for a specific target directory: both execution and `ready` identity read `directory/engine.json`. */
export const engineInSource = (
	directory: string,
	target: Target
): EngineSource<FileSystem.FileSystem | Path.Path> => ({
	engine: engineIn(directory, target),
	identity: engineIdentityIn(directory, target)
})

/** Packaged engine source for `(platform, arch)`: both execution and `ready` identity resolve `@bjornpagen/grizzle-engine`. */
export const packagedEngineSource = (
	platform: string,
	arch: string
): EngineSource<FileSystem.FileSystem | Path.Path> => ({
	engine: packagedEngine(platform, arch),
	identity: packagedEngineIdentity(platform, arch)
})

/** Unpacked Idris build engine source: executes `executable` and reads its compiler identity from its sibling `.ss.stamp`. */
export const builtEngineSource = (
	executable: string
): EngineSource<FileSystem.FileSystem | Path.Path> => ({
	engine: Effect.succeed(spawnEngine(executable, [])),
	identity: builtEngineIdentity(executable)
})

/** Spawns one engine process for a single request line and reads its one answer line. */
const spawnExchange = (
	executable: string,
	args: ReadonlyArray<string>,
	request: string
): Effect.Effect<Answer, CliError, ChildProcessSpawner.ChildProcessSpawner> =>
	Effect.scoped(
		Effect.gen(function* () {
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const input = Stream.make(new TextEncoder().encode(`${request}\n`))
			const handle = yield* spawner
				.spawn(ChildProcess.make(executable, args, { env: {}, stdin: input }))
				.pipe(Effect.mapError((e) => fault(`${executable} did not start: ${e.message}`)))
			const [stdout, stderr, exit] = yield* Effect.all(
				[
					handle.stdout.pipe(Stream.decodeText, Stream.mkString),
					handle.stderr.pipe(Stream.decodeText, Stream.mkString),
					handle.exitCode
				],
				{ concurrency: "unbounded" }
			).pipe(Effect.mapError((e) => fault(`${executable} failed: ${e.message}`)))
			if (exit !== 0) {
				return yield* fault(`${executable} ended with status ${exit}: ${Str.trim(stderr)}`)
			}
			const lines = Str.split("\n")(stdout)
			const [line, end, ...rest] = lines
			if (end !== "" || Arr.isArrayNonEmpty(rest)) {
				return yield* fault(`${executable} answered other than one line: ${Str.trim(stderr)}`)
			}
			const answer = readAnswer(line)
			if (answer.kind === "malformed") {
				return yield* fault(`${executable} answered no grizzle.engine.answer: ${answer.detail}`)
			}
			return answer.value
		})
	)

/**
 * Builds an `Engine` that starts one fresh process per request (`env: {}`), hands it one request line on standard
 * input, closes standard input, and enforces exit status 0 and strictly one canonical answer line on standard output.
 */
export const spawnEngine = (executable: string, args: ReadonlyArray<string>): Engine => ({
	executable,
	args,
	exchange: (request) => spawnExchange(executable, args, request)
})

/**
 * Sends `engine` one request line and returns its answer by delegating to `engine.exchange`. Engines built with
 * `spawnEngine` (including `engineIn` and `packagedEngine`) start a fresh process with an empty environment per
 * request and treat any exit other than 0 or output other than one canonical line as the engine's fault.
 */
export const exchange = (
	engine: Engine,
	request: string
): Effect.Effect<Answer, CliError, ChildProcessSpawner.ChildProcessSpawner> =>
	engine.exchange(request)
