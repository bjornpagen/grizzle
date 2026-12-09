/**
 * A file generate lays out in parts, read back (deploy/render/parts.ts): its entries read in order, each a block at a
 * time (adapter/boundary/files.ts readText), and their texts joined into the one text generate laid out, before anything
 * of it is read. Only the reading of a schema's directory (cli/files.ts readSchemaTree), which generate, check, migrate
 * and the lock report read through, reads such a file, each held first to its name's
 * layout (layouts, isLaidOut), so every reader admits the same files.
 */
import { joinedParts, type TextChunks } from "@bjornpagen/grizzle-text/chunks"
import { Array as Arr, Effect, FileSystem, Path, type PlatformError } from "effect"
import { type NotUtf8, readText } from "#adapter/boundary/files.ts"
import { manifestFileName, metaFileName, snapshotFileName } from "#compiler/plan/migrate.ts"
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
