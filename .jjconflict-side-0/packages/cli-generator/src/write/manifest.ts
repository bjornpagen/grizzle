import type { Json } from "@bjornpagen/grizzle-text/utf8"
import {
	Array as Arr,
	Brand,
	Data,
	Effect,
	Option,
	Order,
	Record,
	Result,
	String as Str
} from "effect"
import { printJson } from "#emit/printer.ts"
import { isSha256Hex } from "#model/digest.ts"
import type { Sha256Hex } from "#model/digest.ts"
import { isArray, isJson, isObject } from "#model/json-tree.ts"
import type { JsonObject } from "#model/json-tree.ts"
import { parseJson } from "#runtime/json.ts"
import { runLockFileName } from "#write/lock.ts"

/**
 * The manifest file the writer commits last in the output directory (design 3.6, Write).
 */
export const manifestFileName = ".openapi-cli-manifest.json"

/** The previous manifest is not one JSON text of the manifest's shape. */
class ManifestMalformed extends Data.TaggedError("ManifestMalformed") {
	override get message(): string {
		return "the manifest is not one JSON text of its shape"
	}
}

/** The previous manifest lists one path twice, compared folded. */
class ManifestRepeatsPath extends Data.TaggedError("ManifestRepeatsPath") {
	override get message(): string {
		return "the manifest lists one path twice"
	}
}

/**
 * Why a previous manifest could not be read, by its reason. `subject` names the path involved, or the manifest file
 * when no path is.
 */
class ManifestError extends Data.TaggedError("ManifestError")<{
	readonly reason: ManifestMalformed | ManifestRepeatsPath
	readonly subject: string
}> {}

/**
 * A path the writer may write inside its output directory: relative and `/`-separated, each segment non-empty and none
 * `.` or `..`, no `\\` or NUL, so joined to the output directory it stays inside it; and not one of the writer's own
 * reserved names (the manifest and the run lock), compared folded. Minted only by {@link outputPath}, at the plan and
 * at the manifest a later run reads, so nothing that reads one checks it again.
 */
export type OutputPath = string & Brand.Brand<"OutputPath">

/** The key two paths are one file by on a case-insensitive, normalizing file system: NFC, then lower case. */
export const fold = (path: string): string => Str.toLowerCase(Str.normalize("NFC")(path))

const reserved: ReadonlySet<string> = new Set([fold(manifestFileName), fold(runLockFileName)])

const segmentsOf = (path: string): readonly string[] => Str.split("/")(path)

const wellFormed = (path: string): boolean =>
	path !== "" &&
	!Str.includes("\\")(path) &&
	!Str.includes("\u0000")(path) &&
	Arr.every(segmentsOf(path), (segment) => segment !== "" && segment !== "." && segment !== "..")

/** A path that leaves the output directory or is malformed: empty, absolute, a `.` or `..` segment, `\\` or NUL. */
export class UnsafePath extends Data.TaggedError("UnsafePath") {
	override get message(): string {
		return "the path leaves the output directory or is malformed"
	}
}

/** A path that names one of the writer's own files, the manifest or the run lock, compared folded. */
export class ReservedPath extends Data.TaggedError("ReservedPath") {
	override get message(): string {
		return "the path names the writer's own manifest or lock"
	}
}

/** Why a text is no OutputPath. */
type PathFault = ReservedPath | UnsafePath

/** A text as an OutputPath, or why it is none. */
export const outputPath = (text: string): Result.Result<OutputPath, PathFault> => {
	if (!wellFormed(text)) {
		return Result.fail(new UnsafePath())
	}

	return reserved.has(fold(text))
		? Result.fail(new ReservedPath())
		: Result.succeed(Brand.nominal<OutputPath>()(text))
}

/** The parent directories of a path, outermost first, as paths of their own. */
export const ancestorsOf = (path: string): readonly string[] => {
	const parents = Arr.dropRight(segmentsOf(path), 1)

	return Arr.map(parents, (_, index) => Arr.join(Arr.take(parents, index + 1), "/"))
}

/**
 * One generated file: its path relative to the output directory, the sha256 of its bytes and
 * their count. The count bounds what a later run reads to judge the file: a file of another size
 * is not the one written, and is never read.
 */
export interface ManifestEntry {
	readonly path: OutputPath
	readonly sha256: Sha256Hex
	readonly size: number
}

/**
 * A previous manifest read back: the entries whose paths are OutputPaths, and the paths of the others, a path that
 * leaves the output directory or names a reserved file. The writer never lists such a path, so the manifest is not
 * its own there; a later run leaves those paths alone, never touching or probing them.
 */
export interface PreviousManifest {
	readonly entries: readonly ManifestEntry[]
	readonly unsafe: readonly string[]
}

type ReadEntry = Readonly<{ path: string; sha256: Sha256Hex; size: number }>

const byPath = Order.mapInput(Order.String, (entry: Readonly<{ path: string }>) => entry.path)

/**
 * Whether every member of an object is one of `names`: an unknown member refuses the object, and a missing one is
 * refused by the reader of its value.
 */
const holdsOnly = (object: JsonObject, names: ReadonlyArray<string>): boolean =>
	Arr.every(Record.keys(object), (name) => Arr.contains(names, name))

const entryMembers: ReadonlyArray<string> = ["path", "sha256", "size"]

/**
 * A manifest entry read from a JSON value: an object of exactly `path`, a non-empty string,
 * `sha256`, 64 lowercase hex digits, and `size`, a whole number of bytes.
 */
const entryOf = (value: Json): Option.Option<ReadEntry> => {
	if (!isObject(value) || !holdsOnly(value, entryMembers)) {
		return Option.none()
	}

	const { path, sha256, size } = value

	return typeof path === "string" &&
		path !== "" &&
		typeof sha256 === "string" &&
		isSha256Hex(sha256) &&
		typeof size === "number" &&
		Number.isSafeInteger(size) &&
		size >= 0
		? Option.some({ path, sha256, size })
		: Option.none()
}

/** A manifest's entries read from a JSON value: an object of exactly `files`, a list of entries. */
const entriesOf = (value: Json): Option.Option<readonly ReadEntry[]> =>
	isObject(value) && holdsOnly(value, ["files"])
		? Record.get(value, "files").pipe(
				Option.filter(isArray),
				Option.flatMap((files) => Option.all(Arr.map(files, entryOf)))
			)
		: Option.none()

/** The first path of a sorted list one before it already names, compared folded as the writer compares them. */
const duplicatePath = (sorted: readonly ReadEntry[]): Option.Option<string> => {
	const seen = new Set<string>()

	return Option.map(
		Arr.findFirst(sorted, (entry) => {
			const key = fold(entry.path)
			const repeated = seen.has(key)
			seen.add(key)
			return repeated
		}),
		(entry) => entry.path
	)
}

/** The read entries, those at an OutputPath apart from the paths of the others. */
const classified = (sorted: readonly ReadEntry[]): PreviousManifest => {
	const [entries, unsafe] = Arr.partition(sorted, (entry) =>
		Result.match(outputPath(entry.path), {
			onFailure: () => Result.fail(entry.path),
			onSuccess: (path) => Result.succeed({ path, sha256: entry.sha256, size: entry.size })
		})
	)

	return { entries, unsafe }
}

/**
 * Prints the manifest in the `docs/printer.md` JSON layout: `{"files": [...]}` with entries sorted
 * by path (code-unit order), whatever the input order. The writer's own entries come in, each path
 * one the plan admitted once, so nothing here is refused.
 */
export const printManifest = (entries: readonly ManifestEntry[]): string =>
	printJson({
		files: Arr.map(Arr.sort(entries, byPath), (entry) => ({
			path: entry.path,
			sha256: entry.sha256,
			size: entry.size
		}))
	})

/**
 * Reads a previous manifest's text into its entries sorted by path. Anything but `{"files": [{path,
 * sha256, size}]}` (an unknown member, an empty path, a bad sha256, a size that is no whole
 * number of bytes, a path repeated, compared folded) fails. A path that is no OutputPath still reads, apart: the
 * manifest is the writer's own only where its paths are, and a later run leaves the rest alone.
 */
export const decodeManifest = (text: string): Effect.Effect<PreviousManifest, ManifestError> =>
	parseJson(text).pipe(
		Result.getSuccess,
		Option.filter(isJson),
		Option.flatMap(entriesOf),
		Option.match({
			onNone: () =>
				Effect.fail(
					new ManifestError({ reason: new ManifestMalformed(), subject: manifestFileName })
				),
			onSome: (entries) => {
				const sorted = Arr.sort(entries, byPath)
				return Option.match(duplicatePath(sorted), {
					onNone: () => Effect.succeed(classified(sorted)),
					onSome: (subject) =>
						Effect.fail(new ManifestError({ reason: new ManifestRepeatsPath(), subject }))
				})
			}
		})
	)
