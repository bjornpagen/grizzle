import type { PlatformError, Scope } from "effect"
import {
	Array as Arr,
	ByteSize,
	Effect,
	Exit,
	FileSystem,
	Option,
	Order,
	Path,
	Random,
	Data,
	Ref,
	Result
} from "effect"
import type { Digest } from "effect/crypto"
import { sha256Hex } from "#model/digest.ts"
import { acquireRunLock } from "#write/lock.ts"
import type { RunLock, RunLockHeld, RunLockUnavailable } from "#write/lock.ts"
import type {
	ManifestEntry,
	OutputPath,
	PreviousManifest,
	ReservedPath,
	UnsafePath
} from "#write/manifest.ts"
import {
	ancestorsOf,
	decodeManifest,
	fold,
	manifestFileName,
	outputPath,
	printManifest
} from "#write/manifest.ts"

/**
 * One generated file: a relative `/`-separated path inside the output directory and its text
 * (written as UTF-8).
 */
interface GeneratedFile {
	readonly path: string
	readonly content: string
}

/** Two files of the plan are one path, compared folded. */
export class DuplicatePath extends Data.TaggedError("DuplicatePath") {
	override get message(): string {
		return "two files of the plan are one path"
	}
}

/** The file system failed under the write, with the failure it reported. */
export class WriteIo extends Data.TaggedError("WriteIo")<{
	readonly cause: PlatformError.PlatformError
}> {
	override get message(): string {
		return `the file system failed: ${this.cause.message}`
	}
}

/** The output directory exists and is no directory. */
export class OutputNotDirectory extends Data.TaggedError("OutputNotDirectory") {
	override get message(): string {
		return "the output is no directory"
	}
}

/** The output directory is missing, and so is the directory that would hold it. */
export class OutputParentMissing extends Data.TaggedError("OutputParentMissing") {
	override get message(): string {
		return "the output directory's parent is missing"
	}
}

/** A path passes through a file, or a file of the plan stands where a directory is. */
export class PathConflict extends Data.TaggedError("PathConflict") {
	override get message(): string {
		return "a path passes through a file or names a directory"
	}
}

/** A symbolic link stands at the path or at one of its directories. */
export class Symlink extends Data.TaggedError("Symlink") {
	override get message(): string {
		return "a symbolic link stands at the path"
	}
}

/** Why the writer refused, by its reason. */
export type WriteReason =
	| DuplicatePath
	| OutputNotDirectory
	| OutputParentMissing
	| PathConflict
	| ReservedPath
	| Symlink
	| UnsafePath
	| WriteIo

/**
 * The writer refused before or during the write; `subject` names the path involved.
 */
export class WriteRefused extends Data.TaggedError("WriteRefused")<{
	readonly reason: WriteReason
	readonly subject: string
}> {}

/**
 * A previous-manifest path the writer left in place, or a previous manifest it could not use.
 */
export interface WriteNotice {
	readonly reason:
		| "edited"
		| "manifest-unreadable"
		| "not-regular-file"
		| "remove-failed"
		| "symlink"
		| "unreadable"
		| "unsafe-path"
	readonly path: string
}

type Services = FileSystem.FileSystem | Path.Path | Digest.Digest

const refused = (reason: WriteReason, subject: string) =>
	Effect.fail(new WriteRefused({ reason, subject }))

/** A file of the plan, its path an OutputPath. */
interface PlannedFile {
	readonly content: string
	readonly path: OutputPath
}

/**
 * The plan the writer writes, every path an OutputPath, or the first path it refuses before any mutation: one that is
 * no OutputPath, one another names again (compared folded), or one another's path passes through.
 */
const planOf = (
	files: readonly GeneratedFile[]
): Result.Result<readonly PlannedFile[], WriteRefused> => {
	const folded = new Set<string>()
	const plan: PlannedFile[] = []

	for (const { content, path: relative } of files) {
		const parsed = outputPath(relative)
		const key = fold(relative)

		if (Result.isFailure(parsed)) {
			return Result.fail(new WriteRefused({ reason: parsed.failure, subject: relative }))
		}

		if (folded.has(key)) {
			return Result.fail(new WriteRefused({ reason: new DuplicatePath(), subject: relative }))
		}

		folded.add(key)
		plan.push({ content, path: parsed.success })
	}

	return Option.match(
		Arr.findFirst(plan, ({ path: relative }) =>
			Arr.some(ancestorsOf(fold(relative)), (ancestor) => folded.has(ancestor))
		),
		{
			onNone: () => Result.succeed(plan),
			onSome: (conflicting) =>
				Result.fail(new WriteRefused({ reason: new PathConflict(), subject: conflicting.path }))
		}
	)
}

const ioFailure = (subject: string) => (cause: PlatformError.PlatformError) =>
	new WriteRefused({ reason: new WriteIo({ cause }), subject })

/**
 * A temp sibling's name part. The run lock keeps every other run out of the output directory and
 * `wx` refuses a name already taken, so the part needs no cryptographic randomness.
 */
const tempToken = Effect.map(
	Effect.all([Random.nextInt, Random.nextInt]),
	([high, low]) => `${high.toString(36)}${low.toString(36)}`
)

const probe = (fs: FileSystem.FileSystem, target: string, subject: string) =>
	fs.lstat(target).pipe(
		Effect.asSome,
		Effect.catchIf(
			(error) => error.reason._tag === "NotFound",
			() => Effect.succeedNone
		),
		Effect.mapError(ioFailure(subject))
	)

/**
 * What stands at a path under the output directory, read without following a symbolic link: nothing, a regular file,
 * a symbolic link at the path or at one of its ancestors (`at`), or what no file can be written over, an ancestor that
 * is no directory or a target that is no regular file (`at`).
 */
type Found =
	| Readonly<{ kind: "absent" }>
	| Readonly<{ kind: "file" }>
	| Readonly<{ at: string; kind: "conflict" | "symlink" }>

/** What a found type is at `at`: a regular file, a symbolic link, or, as the target, a conflict. */
const targetFound = (type: FileSystem.File.Type, at: string): Found => {
	if (type === "File") {
		return { kind: "file" }
	}

	return { at, kind: type === "SymbolicLink" ? "symlink" : "conflict" }
}

/**
 * Walk the existing ancestors of `relative` under `outputDir` (creating the missing ones when
 * `create`), then read the target itself, never following a symbolic link: the first symlink or non-directory
 * ancestor stops the walk at it, a missing ancestor (when not `create`) or target is absent.
 */
const walk = (
	outputDir: string,
	relative: string,
	create: boolean
): Effect.Effect<Found, WriteRefused, Services> =>
	Effect.gen(function* step1() {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path

		for (const ancestor of ancestorsOf(relative)) {
			const info = yield* probe(fs, path.join(outputDir, ancestor), ancestor)

			if (Option.isNone(info)) {
				if (!create) {
					return { kind: "absent" }
				}

				yield* fs
					.makeDirectory(path.join(outputDir, ancestor))
					.pipe(Effect.mapError(ioFailure(ancestor)))
			} else if (info.value.type !== "Directory") {
				return {
					at: ancestor,
					kind: info.value.type === "SymbolicLink" ? "symlink" : "conflict"
				}
			}
		}

		const target = yield* probe(fs, path.join(outputDir, relative), relative)

		return Option.match(target, {
			onNone: (): Found => ({ kind: "absent" }),
			onSome: (info) => targetFound(info.type, relative)
		})
	})

/** A found path a file may be written at, absent or a regular file; a symlink or a conflict is the write's refusal. */
const writable = (found: Found): Effect.Effect<"absent" | "file", WriteRefused> =>
	found.kind === "absent" || found.kind === "file"
		? Effect.succeed(found.kind)
		: refused(found.kind === "symlink" ? new Symlink() : new PathConflict(), found.at)

const checkTarget = (outputDir: string, relative: string, create: boolean) =>
	walk(outputDir, relative, create).pipe(Effect.flatMap(writable), Effect.asVoid)

/**
 * Check the output directory and create it (one level) when it is absent; true when created here.
 */
const ensureOutput = (outputDir: string): Effect.Effect<boolean, WriteRefused, Services> =>
	Effect.gen(function* step2() {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const existing = yield* probe(fs, outputDir, outputDir)

		if (Option.isSome(existing)) {
			if (existing.value.type === "SymbolicLink") {
				return yield* refused(new Symlink(), outputDir)
			}

			return existing.value.type === "Directory"
				? false
				: yield* refused(new OutputNotDirectory(), outputDir)
		}

		const parent = yield* fs.stat(path.dirname(outputDir)).pipe(Effect.option)

		if (Option.isNone(parent) || parent.value.type !== "Directory") {
			return yield* refused(new OutputParentMissing(), outputDir)
		}

		return yield* fs.makeDirectory(outputDir).pipe(
			Effect.as(true),
			Effect.catchIf(
				(error) => error.reason._tag === "AlreadyExists",
				() => Effect.succeed(false)
			),
			Effect.mapError(ioFailure(outputDir))
		)
	})

const writeAtomic = (
	outputDir: string,
	lock: RunLock,
	written: Ref.Ref<readonly string[]>,
	relative: string,
	content: string
): Effect.Effect<void, WriteRefused, Services> =>
	Effect.gen(function* step3() {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path

		yield* checkTarget(outputDir, relative, true)
		yield* Ref.update(written, (all) => [...all, relative])

		const target = path.join(outputDir, relative)
		const token = yield* tempToken
		const temp = path.join(path.dirname(target), `.${path.basename(target)}.${token}.tmp`)
		yield* lock.registerTemp(temp)
		yield* fs
			.writeFileString(temp, content, { flag: "wx" })
			.pipe(Effect.mapError(ioFailure(relative)))
		yield* fs.rename(temp, target).pipe(Effect.mapError(ioFailure(relative)))
	})

const unreadable: WriteNotice = { path: manifestFileName, reason: "manifest-unreadable" }

/**
 * The previous manifest's entries; a missing manifest is empty, and one that is a symlink, not a
 * file, unreadable or not the manifest shape yields a notice and no entries.
 */
const readPrevious = (
	outputDir: string
): Effect.Effect<
	{ readonly manifest: PreviousManifest; readonly notices: readonly WriteNotice[] },
	WriteRefused,
	Services
> =>
	Effect.gen(function* step4() {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const location = path.join(outputDir, manifestFileName)
		const info = yield* probe(fs, location, manifestFileName)
		const empty: PreviousManifest = { entries: [], unsafe: [] }
		const none = { manifest: empty, notices: [] }
		const skipped = { manifest: empty, notices: [unreadable] }

		if (Option.isNone(info)) {
			return none
		}

		if (info.value.type !== "File") {
			return skipped
		}

		const manifest = yield* fs
			.readFileString(location)
			.pipe(Effect.flatMap(decodeManifest), Effect.option)

		return Option.match(manifest, {
			onNone: () => skipped,
			onSome: (read) => ({ manifest: read, notices: [] })
		})
	})

const encoder = new TextEncoder()

/**
 * Whether the regular file at `target` holds exactly the bytes the manifest entry records: its
 * size is checked first, so only a file of the recorded size is read and hashed, and memory stays
 * bounded by what the generator itself wrote.
 */
const isAsWritten = (
	fs: FileSystem.FileSystem,
	target: string,
	entry: ManifestEntry
): Effect.Effect<boolean, PlatformError.PlatformError, Digest.Digest> =>
	Effect.gen(function* asWritten() {
		const info = yield* fs.lstat(target)
		if (info.size !== ByteSize.bytes(entry.size)) {
			return false
		}

		const bytes = yield* fs.readFile(target)
		const current = yield* sha256Hex(bytes)

		return current === entry.sha256
	})

const checkStale = (
	outputDir: string,
	entry: ManifestEntry
): Effect.Effect<Option.Option<WriteNotice>, WriteRefused, Services> =>
	Effect.gen(function* step5() {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const notice = (reason: WriteNotice["reason"]) =>
			Option.some<WriteNotice>({ path: entry.path, reason })
		const found = yield* walk(outputDir, entry.path, false)

		switch (found.kind) {
			case "absent":
				return Option.none()
			case "symlink":
				return notice("symlink")
			case "conflict":
				return notice("not-regular-file")
			case "file":
				break
		}

		const target = path.join(outputDir, entry.path)
		const unchanged = yield* isAsWritten(fs, target, entry).pipe(
			Effect.mapError(ioFailure(entry.path))
		)

		if (!unchanged) {
			return notice("edited")
		}

		return yield* fs.remove(target).pipe(
			Effect.as(Option.none<WriteNotice>()),
			Effect.orElseSucceed(() => notice("remove-failed"))
		)
	})

/**
 * A stale path that cannot be checked or read is left in place with a notice, never a failed run.
 */
const staleNotice = (
	outputDir: string,
	entry: ManifestEntry
): Effect.Effect<Option.Option<WriteNotice>, never, Services> =>
	checkStale(outputDir, entry).pipe(
		Effect.orElseSucceed(() => Option.some<WriteNotice>({ path: entry.path, reason: "unreadable" }))
	)

/**
 * The previous manifest's files this run no longer writes, each removed when unchanged or left with a notice, and each
 * path that is no OutputPath left untouched with a notice; the notices in path order.
 */
const removeStale = (
	outputDir: string,
	previous: PreviousManifest,
	written: ReadonlySet<string>
): Effect.Effect<readonly WriteNotice[], never, Services> =>
	Effect.forEach(
		Arr.filter(previous.entries, (entry) => !written.has(fold(entry.path))),
		(entry) => staleNotice(outputDir, entry)
	).pipe(
		Effect.map((stale) =>
			Arr.sort(
				[
					...Arr.getSomes(stale),
					...Arr.map(previous.unsafe, (path): WriteNotice => ({ path, reason: "unsafe-path" }))
				],
				Order.mapInput(Order.String, (notice: WriteNotice) => notice.path)
			)
		)
	)

/**
 * Remove the files this run wrote, last first; run while the lock is still held. The directories
 * the run made stay, empty: Effect's `FileSystem.remove` has no removal of an empty directory
 * alone, and a recursive one would delete what another party placed, so the writer never deletes
 * anything it did not write.
 */
const undoWrites = (outputDir: string, written: readonly string[]) =>
	Effect.gen(function* step8() {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path

		for (const relative of Arr.reverse(written)) {
			yield* Effect.ignore(fs.remove(path.join(outputDir, relative), { force: true }))
		}
	})

const writeUnderLock = (
	outputDir: string,
	sorted: readonly PlannedFile[],
	manifest: string,
	lock: RunLock,
	written: Ref.Ref<readonly string[]>
): Effect.Effect<readonly WriteNotice[], WriteRefused, Services> =>
	Effect.gen(function* step9() {
		for (const relative of [...Arr.map(sorted, (file) => file.path), manifestFileName]) {
			yield* checkTarget(outputDir, relative, false)
		}

		const previous = yield* readPrevious(outputDir)

		for (const file of sorted) {
			yield* writeAtomic(outputDir, lock, written, file.path, file.content)
		}

		yield* writeAtomic(outputDir, lock, written, manifestFileName, manifest)

		const stale = yield* removeStale(
			outputDir,
			previous.manifest,
			new Set(Arr.map(sorted, (file) => fold(file.path)))
		)

		return [...previous.notices, ...stale]
	})

/**
 * What a run puts in the output directory: its files in path order, and the manifest that lists
 * each with its sha256 and size. Writing and checking both start from it, so a check compares
 * exactly what a write would leave.
 */
const planned = (
	files: readonly PlannedFile[]
): Effect.Effect<
	{ readonly sorted: readonly PlannedFile[]; readonly manifest: string },
	never,
	Digest.Digest
> =>
	Effect.gen(function* plan() {
		const sorted = Arr.sort(
			files,
			Order.mapInput(Order.String, (file: PlannedFile) => file.path)
		)
		const entries = yield* Effect.forEach(sorted, (file) => {
			const bytes = encoder.encode(file.content)

			return sha256Hex(bytes).pipe(
				Effect.map((sha256): ManifestEntry => ({ path: file.path, sha256, size: bytes.length }))
			)
		})
		const manifest = printManifest(entries)
		return { sorted, manifest }
	})

const writeLocked = (
	outputDir: string,
	files: readonly PlannedFile[],
	created: boolean
): Effect.Effect<
	readonly WriteNotice[],
	RunLockHeld | RunLockUnavailable | WriteRefused,
	Services | Scope.Scope
> =>
	Effect.gen(function* step6() {
		const { sorted, manifest } = yield* planned(files)
		const lock = yield* acquireRunLock(outputDir)
		const written = yield* Ref.make<readonly string[]>([])

		return yield* writeUnderLock(outputDir, sorted, manifest, lock, written).pipe(
			Effect.onExit((exit) =>
				created && Exit.isFailure(exit)
					? Ref.get(written).pipe(Effect.flatMap((all) => undoWrites(outputDir, all)))
					: Effect.void
			)
		)
	})

/**
 * Write `files` into `outputDir` (design 3.6, Write and Run lock): validate every path before any
 * mutation, claim the run lock, replace each file by temp sibling plus rename, commit the manifest
 * last, then remove previous-manifest files the run no longer writes whose size and sha256 still
 * match. Files left in place and a previous manifest that could not be used come back as notices.
 * A failed run into an output directory it created removes the files it wrote and leaves the
 * directories, empty.
 */
export const writeFiles = (
	outputDir: string,
	files: readonly GeneratedFile[]
): Effect.Effect<
	readonly WriteNotice[],
	RunLockHeld | RunLockUnavailable | WriteRefused,
	Services
> =>
	Effect.gen(function* step7() {
		const plan = yield* Effect.fromResult(planOf(files))
		const created = yield* ensureOutput(outputDir)

		return yield* Effect.scoped(writeLocked(outputDir, plan, created))
	})

/**
 * How an output directory departs from a run's output (`generate --check`): a file the run writes
 * that holds other bytes (`edited`) or is not there (`missing`), or a file the directory's manifest
 * lists that the run no longer writes (`extra`). A file no manifest lists is not the generator's
 * (an author's command module, say) and is never one.
 */
export interface CheckDifference {
	readonly kind: "edited" | "extra" | "missing"
	readonly path: string
}

/**
 * What one file the run writes departs by: missing where nothing stands, edited where a regular file holds other
 * bytes. A symlink or a conflict on its path is the refusal a write would meet there, so a check never reads through a
 * link a write refuses.
 */
const departure = (
	outputDir: string,
	file: Readonly<{ content: string; path: string }>
): Effect.Effect<readonly CheckDifference[], WriteRefused, Services> =>
	Effect.gen(function* differs() {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const found = yield* Effect.flatMap(walk(outputDir, file.path, false), writable)

		if (found === "absent") {
			return [{ kind: "missing", path: file.path }]
		}

		const text = yield* fs
			.readFileString(path.join(outputDir, file.path))
			.pipe(Effect.mapError(ioFailure(file.path)))

		return text === file.content ? [] : [{ kind: "edited", path: file.path }]
	})

/**
 * Compares `outputDir` with what writing `files` would leave there (`planned`: the files and their
 * manifest), writing nothing and taking no lock: each file the run writes must hold exactly its
 * bytes, and no file the directory's manifest lists may be one the run no longer writes. A path a write would refuse
 * (a symlink, a conflict) is the check's refusal too, and a manifest path that is no OutputPath is never probed: the
 * manifest that lists it already departs from the one the run writes. The differences come back in path order; none
 * is a passing check.
 */
export const checkFiles = (
	outputDir: string,
	files: readonly GeneratedFile[]
): Effect.Effect<readonly CheckDifference[], WriteRefused, Services> =>
	Effect.gen(function* check() {
		const plan = yield* Effect.fromResult(planOf(files))
		const { sorted, manifest } = yield* planned(plan)
		const expected = [...sorted, { content: manifest, path: manifestFileName }]
		const found = yield* Effect.forEach(expected, (file) => departure(outputDir, file))
		const written = new Set(Arr.map(expected, (file) => fold(file.path)))
		const previous = yield* readPrevious(outputDir)
		const extra = yield* Effect.filter(
			Arr.filter(previous.manifest.entries, (entry) => !written.has(fold(entry.path))),
			(entry) => Effect.map(walk(outputDir, entry.path, false), (at) => at.kind !== "absent")
		)

		return Arr.sort(
			[
				...Arr.flatten(found),
				...Arr.map(extra, (entry): CheckDifference => ({ kind: "extra", path: entry.path }))
			],
			Order.mapInput(Order.String, (difference: CheckDifference) => difference.path)
		)
	})
