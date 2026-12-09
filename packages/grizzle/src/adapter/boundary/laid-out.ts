/**
 * A file generate lays out in parts, read back (deploy/render/parts.ts): its entries read in order, each a block at a
 * time (adapter/boundary/files.ts readText), and their texts joined into the one text generate laid out, before anything
 * of it is read. Only generate, check, migrate and the lock report read such a file, each held first to its name's
 * layout (layouts, isLaidOut), so every reader admits the same files.
 */
import { joinedParts, type TextChunks } from "@bjornpagen/grizzle-text/chunks"
import { Array as Arr, Effect, FileSystem, Path, type PlatformError } from "effect"
import { type NotUtf8, readText } from "#adapter/boundary/files.ts"
import { toResult } from "#adapter/engine.ts"
import type { Artifact, CompileError } from "#compiler/plan/common.ts"
import {
	isEntryOf,
	laidOutFiles,
	malformedArtifact,
	manifestFileName,
	metaFileName,
	snapshotFileName
} from "#compiler/plan/migrate.ts"
import type { LaidOutFile } from "#compiler/plan/migration.ts"

/** A laid-out file of `directory` read as its one text (deploy/render/parts.ts): its entries read in order (readText),
 * their texts joined (grizzle-text joinedParts), so every reader reads the text generate laid out, whole. */
export const readLaidOut = (
	directory: string,
	file: LaidOutFile
): Effect.Effect<
	TextChunks,
	NotUtf8 | PlatformError.PlatformError,
	FileSystem.FileSystem | Path.Path
> =>
	Effect.gen(function* () {
		const path = yield* Path.Path
		const parts = yield* Effect.forEach(file.entries, (entry) =>
			readText(path.join(directory, entry))
		)
		return joinedParts(parts)
	})

/**
 * How generate lays out each file a reader reads back by its name (deploy/render/parts.ts): manifest.json and a
 * migration folder's meta.json in parts where one is past the bound (laidOut), and snapshot.json, which an application
 * imports whole by its path, always whole.
 */
export const layouts = {
	[manifestFileName]: "parts",
	[metaFileName]: "parts",
	[snapshotFileName]: "whole"
} as const

/** A file read back by its name (layouts). */
export type LaidOutName = keyof typeof layouts

/**
 * Whether `file` of `directory` is laid out as `layout` admits, whole or, for a file laid out in parts, its parts, and
 * each of its entries a file: what every reader holds a laid-out file to before it reads it (readLaidOut).
 */
export const isLaidOut = (
	directory: string,
	file: LaidOutFile,
	layout: (typeof layouts)[LaidOutName]
): Effect.Effect<boolean, PlatformError.PlatformError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		if (layout === "whole" && file.entries.length > 1) {
			return false
		}
		const types = yield* Effect.forEach(file.entries, (entry) =>
			Effect.map(fs.stat(path.join(directory, entry)), (info) => info.type)
		)
		return Arr.every(types, (type) => type === "File")
	})

/**
 * The text of the file `name` of `directory` as generate laid it out: its entries among the directory's (parts.ts
 * isEntryOf) read as one (readLaidOut), the file whole or its parts joined; refused as MalformedArtifact of `artifact`
 * where none is, where its parts lay out no file (parts.ts laidOutFiles), or where it is laid out otherwise than its
 * name's layout admits or an entry of it is no file (isLaidOut).
 */
export const readNamed = (
	directory: string,
	name: LaidOutName,
	artifact: Artifact
): Effect.Effect<
	TextChunks,
	CompileError | NotUtf8 | PlatformError.PlatformError,
	FileSystem.FileSystem | Path.Path
> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const layout = layouts[name]
		const laid =
			layout === "parts"
				? `${name} whole, or its parts numbered from 1, at least two`
				: `${name} whole`
		const listed = yield* fs.readDirectory(directory)
		const entries = Arr.filter(listed, (e) => isEntryOf(e, name))
		const files = yield* toResult(laidOutFiles(entries)).pipe(
			Effect.fromResult,
			Effect.mapError(() => malformedArtifact(artifact, [], laid))
		)
		const file = yield* Arr.head(files).pipe(
			Effect.fromOption,
			Effect.mapError(() => malformedArtifact(artifact, [], `${directory} holding ${name}`))
		)
		if (!(yield* isLaidOut(directory, file, layout))) {
			return yield* Effect.fail(malformedArtifact(artifact, [], `${laid}, each a file`))
		}
		return yield* readLaidOut(directory, file)
	})
