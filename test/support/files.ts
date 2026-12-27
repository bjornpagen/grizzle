import * as NodeFileSystem from "@effect/platform-node/NodeFileSystem"
import * as NodePath from "@effect/platform-node/NodePath"
import {
	Array as Arr,
	Effect,
	FileSystem,
	Layer,
	ManagedRuntime,
	Path,
	String as Str
} from "effect"

/**
 * Node's file system and paths, taken once from a runtime of their layers: test code reads the files it loads through
 * them, so no test code reads a file or joins a path but through Effect's FileSystem and Path.
 */
const { files, paths } = await ManagedRuntime.make(
	Layer.mergeAll(NodeFileSystem.layer, NodePath.layer)
).runPromise(
	Effect.all({ files: Effect.service(FileSystem.FileSystem), paths: Effect.service(Path.Path) })
)

/**
 * The text of the file at `path`, read through Effect's FileSystem. A file a run needs and cannot read is a defect of
 * the run, as the module that reads it when it loads fails to load: `await Effect.runPromise(fileText(path))` there.
 */
export const fileText = (path: string): Effect.Effect<string> =>
	Effect.orDie(files.readFileString(path))

/**
 * Every entry under the directory at `path`, at any depth, by its path from it, read through Effect's FileSystem: a
 * listing a run needs and cannot read is a defect of the run, as fileText's is.
 */
export const directoryEntries = (path: string): Effect.Effect<ReadonlyArray<string>> =>
	Effect.orDie(files.readDirectory(path, { recursive: true }))

/**
 * The names of the entries directly under the directory at `path`, files and directories alike, read through Effect's
 * FileSystem; fails when `path` is missing or not a directory so callers can walk with pure `readdir` (no `stat`).
 */
export const directoryNames = (path: string) => files.readDirectory(path)

/** `segments` joined into one normalized path, as Effect's Path joins them. */
export const joinPath = (...segments: ReadonlyArray<string>): string =>
	Arr.reduce(segments, "", (path, segment) => paths.join(path, segment))

/** The repository's root directory, ending in a slash. */
export const repoRoot = `${joinPath(import.meta.dirname, "../..")}/`

/** Whether the entry at `path` is a directory, read through Effect's FileSystem. */
const isDirectory = (path: string): Effect.Effect<boolean> =>
	files.stat(path).pipe(
		Effect.orDie,
		Effect.map((info) => info.type === "Directory")
	)

/**
 * Files under a repository directory for the source checks. A package typecheck removes and recreates types/
 * while the checks run. Skip those outputs before descent, since filtering after a recursive read still races.
 * A missing source directory or an unreadable source file remains an error.
 */
export const sourceEntries = (root: string): Effect.Effect<ReadonlyArray<string>> => {
	const path = joinPath(repoRoot, root)
	if (root !== "packages") {
		return directoryEntries(path)
	}
	return Effect.gen(function* () {
		const entries: Array<string> = []
		for (const name of yield* Effect.orDie(directoryNames(path))) {
			const pkg = joinPath(path, name)
			entries.push(name)
			if (!(yield* isDirectory(pkg))) {
				continue
			}
			for (const child of yield* Effect.orDie(directoryNames(pkg))) {
				if (child === "types" || child === "node_modules" || child === ".turbo") {
					continue
				}
				const relative = joinPath(name, child)
				const absolute = joinPath(pkg, child)
				entries.push(relative)
				if (yield* isDirectory(absolute)) {
					for (const item of yield* directoryEntries(absolute)) {
						entries.push(joinPath(relative, item))
					}
				}
			}
		}
		return entries
	})
}

/**
 * Copies one regular file's bytes from `from` to `to` using pure `readFile` + `writeFile` (zero `stat`/`lstat`), so
 * `toolchain-test` verdicts cache cleanly. Does not preserve file mode bits, follows symlinks as regular files, and
 * defects (`orDie`) when `from` is missing or unreadable.
 */
export const copyFile = (
	fs: FileSystem.FileSystem,
	from: string,
	to: string
): Effect.Effect<void> =>
	fs.readFile(from).pipe(
		Effect.flatMap((bytes) => fs.writeFile(to, bytes)),
		Effect.orDie
	)

/**
 * Copies a directory tree from `from` to `to` using pure `readDirectory({ recursive: true })` + `readFile` +
 * `writeFile` (zero `stat`/`lstat`, and never calling `readDirectory` on a file path), so `toolchain-test` verdicts
 * cache cleanly.
 *
 * Contract: requires non-empty directories with no symlinked directories (an empty or symlinked directory dies with
 * `EISDIR`), copies regular file bytes without preserving mode bits, merges into an existing destination, and defects
 * (`orDie`) on missing or unreadable sources. Sufficient for test fixture, migration and generated trees.
 */
export const copyTree = (
	fs: FileSystem.FileSystem,
	from: string,
	to: string
): Effect.Effect<void> =>
	Effect.gen(function* () {
		yield* fs.makeDirectory(to, { recursive: true })
		const entries = yield* fs.readDirectory(from, { recursive: true })
		const dirs = new Set<string>()
		for (const entry of entries) {
			const parts = Str.split(entry, "/")
			for (let i = 1; i < parts.length; i += 1) {
				dirs.add(Arr.join(Arr.take(parts, i), "/"))
			}
		}
		for (const dir of dirs) {
			yield* fs.makeDirectory(joinPath(to, dir), { recursive: true })
		}
		for (const entry of entries) {
			if (!dirs.has(entry)) {
				const bytes = yield* fs.readFile(joinPath(from, entry))
				yield* fs.writeFile(joinPath(to, entry), bytes)
			}
		}
	}).pipe(Effect.orDie)
