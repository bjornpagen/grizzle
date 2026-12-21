import * as NodeFileSystem from "@effect/platform-node/NodeFileSystem"
import * as NodePath from "@effect/platform-node/NodePath"
import { Array as Arr, Effect, FileSystem, Layer, ManagedRuntime, Path } from "effect"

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
 * FileSystem: a listing a run needs and cannot read is a defect of the run, as fileText's is.
 */
export const directoryNames = (path: string): Effect.Effect<ReadonlyArray<string>> =>
	Effect.orDie(files.readDirectory(path))

/** Whether the entry at `path` is a directory, read through Effect's FileSystem. */
export const isDirectory = (path: string): Effect.Effect<boolean> =>
	files.stat(path).pipe(
		Effect.orDie,
		Effect.map((info) => info.type === "Directory")
	)

/** `segments` joined into one normalized path, as Effect's Path joins them. */
export const joinPath = (...segments: ReadonlyArray<string>): string =>
	Arr.reduce(segments, "", (path, segment) => paths.join(path, segment))

/** The repository's root directory, ending in a slash. */
export const repoRoot = `${joinPath(import.meta.dirname, "../..")}/`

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
		for (const name of yield* directoryNames(path)) {
			const pkg = joinPath(path, name)
			entries.push(name)
			if (!(yield* isDirectory(pkg))) {
				continue
			}
			for (const child of yield* directoryNames(pkg)) {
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
