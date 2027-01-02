/**
 * What every engine request starts from: the project's installations, described by running its schema modules and
 * checked (each root a plain path segment, declared once; each emitting module local or a listed package's), ordered by root;
 * each installation's committed history; and the diagnostic lines of an engine refusal, each at its location (a
 * description node at the TypeScript line that built it, a snapshot node at the snapshot, an authorization entry at the
 * argument it came from).
 */

import { registerHooks } from "node:module"
import { fileURLToPath, pathToFileURL } from "node:url"
import type { CompileInput } from "@bjornpagen/grizzle-schema/desc"
import { utf8Text } from "@bjornpagen/grizzle-text/decode"
import {
	type Authorization,
	compareText,
	type DataStep,
	type EngineRefusal,
	type HistoryText,
	historyText,
	type Installed,
	jsonString,
	type NonEmpty,
	readCanonical,
	readCanonicalFields,
	readCanonicalFieldTexts,
	requestLineWithExternal,
	type RetireDeclaration,
	textOf
} from "@bjornpagen/grizzle-text/protocol"
import {
	Array as Arr,
	Effect,
	FileSystem,
	Option,
	Order,
	Path,
	Predicate,
	Result,
	String as Str
} from "effect"
import { isMigrationName, type MigrateTarget } from "#cli/command.ts"
import { isModulePath, isOwnedSegment, isPackageModule } from "#cli/config.ts"
import { type Described, describe, packageModuleFiles } from "#cli/describe.ts"
import {
	ArgumentsMalformed,
	type CliError,
	cliError,
	ConfigMalformed,
	Diverged,
	EngineFault,
	ExternalCatalogUnfit,
	FolderMisnamed,
	OrdinalRepeated,
	FileFault,
	ModuleOutside,
	NoInstallation,
	Refused,
	RootMalformed,
	SnapshotMalformed,
	SnapshotMissing,
	Symlinked
} from "#cli/errors.ts"
import { type Location, locator } from "#cli/locate.ts"
import type { Project } from "#cli/project.ts"
import { sha256 } from "#cli/sha256.ts"
import {
	decodeSnapshotBytes,
	snapshotCompressedName,
	type SnapshotFileName,
	snapshotPlainName
} from "#cli/snapshot-file.ts"
import { readSnapshot, readSnapshotMetadata } from "#cli/snapshot.ts"
import { loadStep, type StepArgument } from "#cli/step.ts"

/** An engine fault: the engine's bug, never the author's. */
export const internal = (detail: string): CliError => cliError(new EngineFault({ detail }))

/** A file the command line reads or writes, failed at the file system. */
export const fileFault =
	(path: string) =>
	(cause: { readonly message: string }): CliError =>
		cliError(new FileFault({ path, detail: cause.message }))

/**
 * Refuses (GZ0914) a path whose existing part passes through a symbolic link: the real path of its longest existing
 * prefix must be that prefix under the root's real path, so no read, write or delete leaves the project.
 */
export const contained = (
	project: Project,
	p: string
): Effect.Effect<void, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const root = yield* fs.realPath(project.root).pipe(Effect.mapError(fileFault(".")))
		let prefix = p
		while (prefix !== ".") {
			const info = yield* fs.lstat(path.join(project.root, prefix)).pipe(
				Effect.asSome,
				Effect.catchReason("PlatformError", "NotFound", () => Effect.succeedNone),
				Effect.mapError(fileFault(p))
			)
			if (info._tag === "Some") {
				if (info.value.type === "SymbolicLink") {
					return yield* cliError(new Symlinked({ path: p }))
				}
				break
			}
			prefix = path.dirname(prefix)
		}
		const real = yield* fs
			.realPath(path.join(project.root, prefix))
			.pipe(Effect.mapError(fileFault(p)))
		if (real !== path.join(root, prefix)) {
			return yield* cliError(new Symlinked({ path: p }))
		}
	})

/** The digits a digest's lower-case hex is written in. */
const hexDigits = "0123456789abcdef"

/** A SHA-256 digest's text: 64 lower-case hex digits. */
export const isHex32 = (v: unknown): v is string =>
	typeof v === "string" &&
	v.length === 64 &&
	Arr.every(Str.split("")(v), (c) => Str.includes(c)(hexDigits))

/** The order of texts by their code points, which is the order of their UTF-8 bytes. */
export const textOrder: Order.Order<string> = Order.make(compareText)

/** A committed migration folder of an installation: `<ordinal>_<name>`, its ordinal 1 or more. */
interface EntryName {
	readonly ordinal: bigint
	readonly folder: string
}

/** A validated migration folder entry with its resolved snapshot file (`snapshot.json.gz` or legacy `snapshot.json`). */
interface ResolvedEntryName extends EntryName {
	readonly snapshotFile: SnapshotFileName
}

/** What a directory of migrations/<root>/ names: a migration folder, a misnamed one, or no folder of the history. */
type Entry =
	| { readonly kind: "folder"; readonly folder: EntryName }
	| { readonly kind: "misnamed" }
	| { readonly kind: "other" }

const isDigit = (c: string): boolean => c >= "0" && c <= "9"

/**
 * A directory's entry: a name beginning with a digit is a migration folder's, a canonical ordinal (no leading zero, not
 * 0) then `_` and a migration's name (command.ts isMigrationName), or misnamed; any other name is no folder of the
 * history (the hidden names a draft is written under among them).
 */
const entryOf = (name: string): Entry => {
	const first = Str.charAt(0)(name)
	if (first._tag === "None" || !isDigit(first.value)) {
		return { kind: "other" }
	}
	const split = Str.indexOf("_")(name)
	if (split._tag === "None") {
		return { kind: "misnamed" }
	}
	const digits = Str.slice(0, split.value)(name)
	return Arr.every(Arr.fromIterable(digits), isDigit) &&
		!Str.startsWith("0")(digits) &&
		isMigrationName(Str.slice(split.value + 1)(name))
		? { kind: "folder", folder: { ordinal: BigInt(digits), folder: name } }
		: { kind: "misnamed" }
}

/** A draft and its committed folder must name the same installation and zero-based generation. */
export const readSnapshotAt = (text: string, root: string, index: number) => {
	const read = readSnapshot(text)
	if (read.kind !== "read") {
		return read
	}
	const generation = read.value["generation"]
	if (
		read.value.root !== root ||
		!Predicate.hasProperty(generation, "ordinal") ||
		generation.ordinal !== index
	) {
		return {
			kind: "misplaced" as const,
			detail: `expected a snapshot of ${root}, generation ${index}`
		}
	}
	return read
}

const readSnapshotMetadataAt = (text: string, root: string, index: number) => {
	const read = readSnapshotMetadata(text)
	if (read.kind !== "read") {
		return read
	}
	const generation = read.value["generation"]
	if (
		read.value.root !== root ||
		!Predicate.hasProperty(generation, "ordinal") ||
		generation.ordinal !== index
	) {
		return {
			kind: "misplaced" as const,
			detail: `expected a snapshot of ${root}, generation ${index}`
		}
	}
	return read
}

/**
 * Validates directory entries of `migrations/<root>/`: rejects loose snapshot/interface files, misnamed folders,
 * repeated ordinals, ordinal gaps, folders holding both `snapshot.json` and `snapshot.json.gz`, and folders missing
 * both, returning the ordered folder sequence with each folder's resolved snapshot file name.
 */
const orderedFolderEntries = (
	project: Project,
	root: string
): Effect.Effect<ReadonlyArray<ResolvedEntryName>, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const at = `migrations/${root}`
		const dir = path.join(project.root, at)
		const present = yield* fs.exists(dir).pipe(Effect.mapError(fileFault(at)))
		const entries = present ? yield* fs.readDirectory(dir).pipe(Effect.mapError(fileFault(at))) : []
		if (
			Arr.contains(entries, snapshotPlainName) ||
			Arr.contains(entries, snapshotCompressedName) ||
			Arr.contains(entries, "interface.json")
		) {
			return yield* cliError(
				new Diverged({
					at,
					detail:
						"the installation holds a loose snapshot or interface outside its numbered folders"
				})
			)
		}
		const byOrdinal = new Map<bigint, string>()
		for (const e of Arr.sort(entries, textOrder)) {
			const entry = entryOf(e)
			if (entry.kind === "other") {
				continue
			}
			const info = yield* fs.lstat(path.join(dir, e)).pipe(Effect.mapError(fileFault(`${at}/${e}`)))
			if (entry.kind === "misnamed" || info.type !== "Directory") {
				return yield* cliError(new FolderMisnamed({ folder: `${at}/${e}` }))
			}
			const held = byOrdinal.get(entry.folder.ordinal)
			if (held !== undefined) {
				return yield* cliError(new OrdinalRepeated({ folders: [`${at}/${held}`, `${at}/${e}`] }))
			}
			byOrdinal.set(entry.folder.ordinal, e)
		}

		const sequence = Arr.sort(
			Arr.map(Arr.fromIterable(byOrdinal), ([ordinal, folder]) => ({ ordinal, folder })),
			Order.mapInput(Order.BigInt, (f: EntryName) => f.ordinal)
		)
		const resolved: Array<ResolvedEntryName> = []
		for (const [index, e] of sequence.entries()) {
			const folder = `${at}/${e.folder}`
			if (e.ordinal !== BigInt(index + 1)) {
				return yield* cliError(
					new Diverged({ at: folder, detail: `expected migration folder number ${index + 1}` })
				)
			}
			const plainRel = `${folder}/${snapshotPlainName}`
			const gzRel = `${folder}/${snapshotCompressedName}`
			const hasPlain = yield* fs
				.exists(path.join(project.root, plainRel))
				.pipe(Effect.mapError(fileFault(plainRel)))
			const hasGz = yield* fs
				.exists(path.join(project.root, gzRel))
				.pipe(Effect.mapError(fileFault(gzRel)))
			if (hasPlain && hasGz) {
				return yield* cliError(
					new Diverged({
						at: folder,
						detail: `folder holds both ${snapshotPlainName} and ${snapshotCompressedName}; keep only one`
					})
				)
			}
			if (!hasPlain && !hasGz) {
				return yield* cliError(new SnapshotMissing({ folder }))
			}
			resolved.push({
				ordinal: e.ordinal,
				folder: e.folder,
				snapshotFile: hasGz ? snapshotCompressedName : snapshotPlainName
			})
		}
		return resolved
	})

/** Reads and validates one committed folder's snapshot (`snapshot.json.gz` or legacy `snapshot.json`) at zero-based generation `index`. */
const readCommittedFolder = (
	project: Project,
	root: string,
	e: ResolvedEntryName,
	index: number,
	parseObjects: boolean
): Effect.Effect<CommittedFolder, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const snapshot = `migrations/${root}/${e.folder}/${e.snapshotFile}`
		const bytes = yield* fs
			.readFile(path.join(project.root, snapshot))
			.pipe(Effect.mapError(fileFault(snapshot)))
		const decoded = decodeSnapshotBytes(bytes, e.snapshotFile === snapshotCompressedName)
		if (Result.isFailure(decoded)) {
			return yield* cliError(new SnapshotMalformed({ snapshot, detail: decoded.failure }))
		}
		const text = decoded.success
		const read = parseObjects
			? readSnapshotAt(text, root, index)
			: readSnapshotMetadataAt(text, root, index)
		if (read.kind === "malformed") {
			return yield* cliError(new SnapshotMalformed({ snapshot, detail: read.detail }))
		}
		if (read.kind === "misplaced") {
			return yield* cliError(new Diverged({ at: snapshot, detail: read.detail }))
		}
		return { folder: e.folder, snapshot, text, value: read.value, ordinal: BigInt(index) }
	})

/**
 * Validates one non-head committed folder's snapshot (`snapshot.json.gz` or legacy `snapshot.json`) at zero-based
 * generation `index` without allocating AST for `objects` or `description`: verifies canonical JSON across every byte,
 * requires format `grizzle.snapshot` version 5, matching `root`, matching `generation.ordinal`, and a valid 64-hex
 * `generation.contract`, and returns the validated canonical text so `readyInstallationsOf` can build `historyText`
 * for the preceding folder without a second read or AST parse.
 */
const verifyNonHeadCommittedFolder = (
	project: Project,
	root: string,
	e: ResolvedEntryName,
	index: number
): Effect.Effect<string, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const snapshot = `migrations/${root}/${e.folder}/${e.snapshotFile}`
		const bytes = yield* fs
			.readFile(path.join(project.root, snapshot))
			.pipe(Effect.mapError(fileFault(snapshot)))
		const decoded = decodeSnapshotBytes(bytes, e.snapshotFile === snapshotCompressedName)
		if (Result.isFailure(decoded)) {
			return yield* cliError(new SnapshotMalformed({ snapshot, detail: decoded.failure }))
		}
		const text = decoded.success
		const read = readCanonicalFields(text, ["format", "generation", "root", "version"])
		if (read.kind === "malformed") {
			return yield* cliError(new SnapshotMalformed({ snapshot, detail: read.detail }))
		}
		const fields = read.value
		if (fields.get("format") !== "grizzle.snapshot" || fields.get("version") !== 5) {
			return yield* cliError(
				new Diverged({
					at: snapshot,
					detail:
						"expected a version 5 grizzle snapshot (an older one: purge and regenerate at the pin that wrote it)"
				})
			)
		}
		const generation = fields.get("generation")
		const ordinal =
			Predicate.isObject(generation) && Predicate.hasProperty(generation, "ordinal")
				? generation.ordinal
				: undefined
		if (fields.get("root") !== root || ordinal !== index) {
			return yield* cliError(
				new Diverged({
					at: snapshot,
					detail: `expected a snapshot of ${root}, generation ${index}`
				})
			)
		}
		if (
			!Predicate.isObject(generation) ||
			!Predicate.hasProperty(generation, "contract") ||
			!isHex32(generation.contract)
		) {
			return yield* cliError(
				new SnapshotMalformed({ snapshot, detail: "states no generation contract" })
			)
		}
		return text
	})

/**
 * An installation's committed migration folders, ascending by ordinal: the directories of migrations/<root>/ whose names
 * begin with a digit, none on a fresh installation. A misnamed one, or two of one ordinal, is refused (GZ0923).
 */
const committedFolders = (
	project: Project,
	root: string,
	parseAllObjects: boolean
): Effect.Effect<ReadonlyArray<CommittedFolder>, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const sequence = yield* orderedFolderEntries(project, root)
		return yield* Effect.forEach(sequence, (e, index) =>
			readCommittedFolder(project, root, e, index, parseAllObjects || index + 1 === sequence.length)
		)
	})

/** A folder whose snapshot belongs to its installation and position. Folder one writes generation zero. */
interface CommittedFolder {
	readonly folder: string
	readonly snapshot: string
	readonly text: string
	readonly value: unknown
	readonly ordinal: bigint
}

/** One installation: its root, its compile input and that input's canonical text. */
export interface Installation {
	readonly root: string
	readonly input: CompileInput
	readonly text: string
	readonly folders: ReadonlyArray<CommittedFolder>
}

/**
 * Latest committed migration folder on disk for an installation, when at least one folder exists: its name, its
 * snapshot's path, the contract that snapshot states, its `adviceMode`, and its canonical normalized description text.
 */
export type CommittedHead =
	| { readonly kind: "none" }
	| {
			readonly kind: "head"
			readonly folder: string
			readonly snapshot: string
			readonly contract: string
			readonly adviceMode: "off" | "on"
			readonly descriptionText: string
	  }

/**
 * One installation as `grizzle ready` reads it: its root, compile input, canonical description, emit, and committed
 * history JSON texts (for `bundleDigest` verification matching the `generate` request), ordered committed folder
 * names, and head snapshot metadata (non-head folders verified for canonical JSON, format/version, root, ordinal, and
 * contract without allocating their `objects` AST).
 */
export interface ReadyInstallation {
	readonly root: string
	readonly input: CompileInput
	readonly descriptionText: string
	readonly emitText: string
	readonly historyText: string
	readonly folders: ReadonlyArray<string>
	readonly head: CommittedHead
}

/** Describes and validates every installation declared by `project`, ascending by root, before loading snapshots. */
const describedInstallationsOf = (
	project: Project
): Effect.Effect<NonEmpty<Described>, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const described =
			project.inputs.kind === "modules"
				? yield* describe(project, project.inputs.modules)
				: project.inputs.described
		const packages = new Set<string>()
		if (project.inputs.kind === "modules" && Arr.some(project.inputs.modules, isPackageModule)) {
			const path = yield* Path.Path
			const listed = yield* packageModuleFiles(project, project.inputs.modules)
			for (const file of listed.values()) {
				const module = Arr.join(Str.split(path.sep)(path.relative(project.root, file)), "/")
				if (Str.startsWith("../")(module)) {
					packages.add(module)
				}
			}
		}
		const byRoot = Arr.sort(
			described,
			Order.mapInput(textOrder, (d: Described) => d.input.description.root)
		)
		const seen = new Set<string>()
		for (const d of byRoot) {
			const root = d.input.description.root
			if (!isOwnedSegment(root) || seen.has(root)) {
				return yield* cliError(new RootMalformed({ file: project.configFile, root }))
			}
			const [outside] = Arr.filter(
				d.input.emit.exports,
				(e) => !isModulePath(e.module) && !packages.has(e.module)
			)
			if (outside !== undefined) {
				return yield* cliError(
					new ModuleOutside({ file: project.configFile, module: outside.module })
				)
			}
			seen.add(root)
			for (const { name } of d.input.description.schemas) {
				if (name === root || !isOwnedSegment(name)) {
					continue
				}
				const prior = yield* orderedFolderEntries(project, name)
				if (Arr.isReadonlyArrayNonEmpty(prior)) {
					return yield* cliError(
						new Diverged({
							at: `migrations/${name}`,
							detail: `${name} has its own migration history. Keep it as a root and use g.publish and g.import to read it from ${root}.`
						})
					)
				}
			}
		}
		const [first, ...rest] = byRoot
		return first === undefined
			? yield* cliError(new NoInstallation({ file: project.configFile }))
			: [first, ...rest]
	})

/** The project's installations, ascending by root. A committed root stays independent even when a layer extends it. */
export const installationsOf = (
	project: Project
): Effect.Effect<NonEmpty<Installation>, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const described = yield* describedInstallationsOf(project)
		const out: Array<Installation> = []
		for (const d of described) {
			const root = d.input.description.root
			out.push({
				root,
				input: d.input,
				text: d.text,
				folders: yield* committedFolders(project, root, false)
			})
		}
		const [first, ...rest] = out
		return first === undefined
			? yield* cliError(new NoInstallation({ file: project.configFile }))
			: [first, ...rest]
	})

/**
 * The installations `grizzle migrate` targets: every installation declared by `project` when `target` is `all`, or
 * only the single named installation when `target` is `root` (refused `ArgumentsMalformed` GZ0903 before reading any
 * other installation's committed folders, admin module, or database when `target.root` names no installation of
 * `project`), together with the bundle's total installation count so `admin.position` bounds still hold.
 */
export const migrateInstallationsOf = (
	project: Project,
	target: MigrateTarget
): Effect.Effect<
	{ readonly installations: NonEmpty<Installation>; readonly totalInstallations: number },
	CliError,
	FileSystem.FileSystem | Path.Path
> =>
	Effect.gen(function* () {
		const described = yield* describedInstallationsOf(project)
		const selected: NonEmpty<Described> =
			target.kind === "all"
				? described
				: yield* Effect.flatMap(
						Effect.succeed(
							Arr.findFirst(described, (d) => d.input.description.root === target.root)
						),
						Option.match({
							onNone: () =>
								cliError(
									new ArgumentsMalformed({
										detail: `--root ${target.root}: ${jsonString(target.root)} is no installation of this project`
									})
								),
							onSome: (d): Effect.Effect<NonEmpty<Described>, CliError> => Effect.succeed([d])
						})
					)
		const out: Array<Installation> = []
		for (const d of selected) {
			const root = d.input.description.root
			out.push({
				root,
				input: d.input,
				text: d.text,
				folders: yield* committedFolders(project, root, true)
			})
		}
		const [first, ...rest] = out
		return first === undefined
			? yield* cliError(new NoInstallation({ file: project.configFile }))
			: { installations: [first, ...rest], totalInstallations: described.length }
	})

/**
 * The project's installations for `grizzle ready`, ascending by root: validates folder sequences and `snapshot.json`
 * presence across all committed folders, verifies every non-head folder's snapshot metadata (canonical JSON, format,
 * version, root, ordinal, and contract) without allocating `objects`, and parses the head folder's snapshot to
 * cross-check its contract digest, `adviceMode`, and schema description.
 */
export const readyInstallationsOf = (
	project: Project
): Effect.Effect<NonEmpty<ReadyInstallation>, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const described = yield* describedInstallationsOf(project)
		const out: Array<ReadyInstallation> = []
		for (const d of described) {
			const root = d.input.description.root
			const slices = readCanonicalFieldTexts(d.text, ["description", "emit"])
			const descriptionText = slices.kind === "read" ? slices.value.get("description") : undefined
			const emitText = slices.kind === "read" ? slices.value.get("emit") : undefined
			if (descriptionText === undefined || emitText === undefined) {
				return yield* internal(`the compile input of ${root} lacks canonical description or emit`)
			}
			const entries = yield* orderedFolderEntries(project, root)
			const folders = Arr.map(entries, (e) => e.folder)
			let previousText = ""
			for (let index = 0; index + 1 < entries.length; index += 1) {
				const entry = entries[index]
				if (entry !== undefined) {
					const verifiedText = yield* verifyNonHeadCommittedFolder(project, root, entry, index)
					if (index + 2 === entries.length) {
						previousText = verifiedText
					}
				}
			}
			const lastEntry = Arr.last(entries)
			const headRead: { readonly head: CommittedHead; readonly history: HistoryText } =
				Option.isSome(lastEntry)
					? yield* Effect.flatMap(
							readCommittedFolder(project, root, lastEntry.value, entries.length - 1, true),
							(
								committed
							): Effect.Effect<
								{ readonly head: CommittedHead; readonly history: HistoryText },
								CliError
							> => {
								const digest = snapshotContractOf(committed.value)
								if (Option.isNone(digest) || !isHex32(digest.value)) {
									return cliError(
										new SnapshotMalformed({
											snapshot: committed.snapshot,
											detail: "states no generation contract"
										})
									)
								}
								const advice =
									Predicate.isObject(committed.value) &&
									Predicate.hasProperty(committed.value, "adviceMode")
										? committed.value.adviceMode
										: undefined
								if (advice !== "off" && advice !== "on") {
									return cliError(
										new SnapshotMalformed({
											snapshot: committed.snapshot,
											detail: "states no valid adviceMode"
										})
									)
								}
								const desc =
									Predicate.isObject(committed.value) &&
									Predicate.hasProperty(committed.value, "description")
										? committed.value.description
										: undefined
								const history: HistoryText =
									entries.length >= 2
										? { kind: "following", previous: previousText, snapshot: committed.text }
										: { kind: "installed", snapshot: committed.text }
								return Effect.succeed({
									head: {
										kind: "head",
										folder: committed.folder,
										snapshot: committed.snapshot,
										contract: digest.value,
										adviceMode: advice,
										descriptionText: textOf(desc)
									},
									history
								})
							}
						)
					: { head: { kind: "none" }, history: { kind: "fresh" } }
			out.push({
				root,
				input: d.input,
				descriptionText,
				emitText,
				historyText: historyText(headRead.history),
				folders,
				head: headRead.head
			})
		}
		const [first, ...rest] = out
		return first === undefined
			? yield* cliError(new NoInstallation({ file: project.configFile }))
			: [first, ...rest]
	})

/** Reads a snapshot JSON value's `generation.contract` hex digest, when present. */
export const snapshotContractOf = (value: unknown): Option.Option<string> => {
	if (!Predicate.isObject(value) || !Predicate.hasProperty(value, "generation")) {
		return Option.none()
	}
	const { generation } = value
	return Predicate.isObject(generation) &&
		Predicate.hasProperty(generation, "contract") &&
		typeof generation.contract === "string"
		? Option.some(generation.contract)
		: Option.none()
}

const snapshotAcceptedIdsOf = (value: unknown): ReadonlyArray<string> => {
	if (!Predicate.isObject(value) || !Predicate.hasProperty(value, "accepted")) {
		return []
	}
	const { accepted } = value
	if (!Arr.isArray(accepted)) {
		return []
	}
	return Arr.filterMap(accepted, (entry) =>
		Predicate.isObject(entry) && Predicate.hasProperty(entry, "id") && typeof entry.id === "string"
			? Result.succeed(entry.id)
			: Result.failVoid
	)
}

/**
 * Even a generation that retains no older login contract has a predecessor after the first folder. When a breaking
 * retirement is declared (`includeAncestors`) and the head snapshot's open window still accepts earlier contracts older
 * than `previous`, carry only the committed ancestor snapshot(s) serving those remaining contracts (O(|open window|))
 * so the engine holds each surviving contract's recorded lock plan without bloating `snapshot.json`.
 */
const historyOf = ({ folders }: Installation, includeAncestors: boolean): HistoryText => {
	const head = Arr.last(folders)
	if (Option.isNone(head)) {
		return { kind: "fresh" }
	}
	const snapshot = head.value.text
	const previous = Arr.get(folders, folders.length - 2)
	if (Option.isNone(previous)) {
		return { kind: "installed", snapshot }
	}
	if (!includeAncestors || folders.length <= 2) {
		return { kind: "following", previous: previous.value.text, snapshot }
	}
	const headContract = snapshotContractOf(head.value.value)
	const previousContract = snapshotContractOf(previous.value.value)
	const needed = new Set(snapshotAcceptedIdsOf(head.value.value))
	if (Option.isSome(headContract)) {
		needed.delete(headContract.value)
	}
	if (Option.isSome(previousContract)) {
		needed.delete(previousContract.value)
	}
	if (needed.size === 0) {
		return { kind: "following", previous: previous.value.text, snapshot }
	}
	const collected: Array<string> = []
	for (let i = folders.length - 3; i >= 0 && needed.size > 0; i--) {
		const candidate = folders[i]
		if (candidate === undefined) {
			continue
		}
		const contract = snapshotContractOf(candidate.value)
		if (Option.isSome(contract) && needed.has(contract.value)) {
			collected.push(candidate.text)
			needed.delete(contract.value)
		}
	}
	const ancestors = Arr.reverse(collected)
	return Arr.isReadonlyArrayNonEmpty(ancestors)
		? { kind: "followingWithAncestors", ancestors, previous: previous.value.text, snapshot }
		: { kind: "following", previous: previous.value.text, snapshot }
}

/** A located node's text: at its span, or, with no spanned ancestor, at the configuration with its path. */
const nodeLine = (project: Project, root: string, at: Location, r: EngineRefusal): string =>
	at.kind === "spanned"
		? `${at.file}:${at.line}:${at.column} ${r.code} ${r.message}${at.path === "" ? "" : ` (at ${at.path})`}`
		: `${project.configFile} ${r.code} ${r.message} (at ${root}: ${at.path})`

/**
 * A refusal as this command line presents it: GZ1110's fix ends in the exact command that refreshes the publisher's
 * pin file, `grizzle generate` of the configuration this run read (the engine never learns its path).
 */
const presented = (project: Project, r: EngineRefusal): EngineRefusal =>
	r.code === "GZ1110"
		? { ...r, message: `${r.message}: grizzle generate ${project.configFile}` }
		: r

/**
 * Where a diagnostic line stands in the canonical order every refused run answers in: its installation (the request's
 * order, which is by root; a request-wide line, an authorization entry or a v1 source, before every installation), then
 * its file, then its position there.
 */
interface Placed {
	readonly installation: number
	readonly file: string
	readonly line: number
	readonly column: number
	readonly text: string
}

const placedOrder: Order.Order<Placed> = Order.combineAll([
	Order.mapInput(Order.Number, (p: Placed) => p.installation),
	Order.mapInput(textOrder, (p: Placed) => p.file),
	Order.mapInput(Order.Number, (p: Placed) => p.line),
	Order.mapInput(Order.Number, (p: Placed) => p.column)
])

/**
 * The diagnostic lines of a refused answer, every one the engine found, each at its location and all in the canonical
 * order (installation, file, position: Placed); `argumentAt` names the argument an authorization path came from (none
 * for a request that carries no authorization). A refusal naming nothing of the request is the engine's fault.
 */
export const refusedLines = (
	project: Project,
	installations: ReadonlyArray<Installation>,
	argumentAt: (path: string) => string | undefined,
	refusals: NonEmpty<EngineRefusal>
): Effect.Effect<never, CliError> =>
	Effect.gen(function* () {
		const locators = new Map(Arr.map(installations, (i) => [i.root, locator(i.input)] as const))
		const positions = new Map(Arr.map(installations, (i, n) => [i.root, n] as const))
		const indexOf = (root: string): number => positions.get(root) ?? installations.length
		const lineOf = (refusal: EngineRefusal): Effect.Effect<Placed, CliError> => {
			const r = presented(project, refusal)
			const at = r.at
			switch (at.kind) {
				case "node": {
					const locate = locators.get(at.root)
					const located = locate === undefined ? undefined : locate(at.node)
					return located === undefined
						? Effect.fail(internal(`a refusal names no node of the installation ${at.root}`))
						: Effect.succeed({
								installation: indexOf(at.root),
								file: located.kind === "spanned" ? located.file : project.configFile,
								line: located.kind === "spanned" ? located.line : 0,
								column: located.kind === "spanned" ? located.column : 0,
								text: nodeLine(project, at.root, located, r)
							})
				}
				case "snapshot": {
					const head = Arr.findFirst(installations, (i) => i.root === at.root).pipe(
						Option.flatMap((i) => Arr.last(i.folders))
					)
					return Option.isSome(head)
						? Effect.succeed({
								installation: indexOf(at.root),
								file: head.value.snapshot,
								line: 0,
								column: 0,
								text: `${head.value.snapshot} ${at.path} ${r.code} ${r.message}`
							})
						: Effect.fail(internal(`a refusal names the snapshot of no installation, ${at.root}`))
				}
				case "authorization": {
					const argument = argumentAt(at.path)
					return argument === undefined
						? Effect.fail(
								internal(`a refusal names no entry of the request's authorization, ${at.path}`)
							)
						: Effect.succeed({
								installation: -1,
								file: "",
								line: 0,
								column: 0,
								text: `grizzle ${argument} ${r.code} ${r.message}`
							})
				}
				case "source":
					return Effect.succeed({
						installation: -1,
						file: "",
						line: 0,
						column: 0,
						text: `grizzle migrate cross: the v1 source ${at.path} ${r.code} ${r.message}`
					})
			}
		}
		const [first, ...rest] = refusals
		const head = yield* lineOf(first)
		const tail = yield* Effect.forEach(rest, lineOf)
		const [h, ...t] = Arr.sort([head, ...tail], placedOrder)
		return yield* cliError(new Refused({ diagnostics: [h.text, ...Arr.map(t, (p) => p.text)] }))
	})

/** Each installation as every request carries it (Installed): its input's text, its history and the plan-advice switch. */
export const installedOf = (
	project: Project,
	installations: Arr.NonEmptyReadonlyArray<Installation>
): Effect.Effect<Arr.NonEmptyReadonlyArray<Installed>> =>
	Effect.succeed(
		Arr.map(installations, (i) => ({
			input: i.text,
			history: historyOf(
				i,
				Arr.some(project.retirements, (r) => r.root === i.root)
			),
			planAdvice: project.planAdvice,
			installer: project.installer
		}))
	)

/** Each draft names the successor of its own installation. */
export const nextFolder = (i: Installation, name: string): string =>
	`${i.folders.length + 1}_${name}`

/** The empty authorization for a no-flag request (`grizzle check`, no-flag `plan` and `migrate new`). */
export const noAuthorization = (): Authorization => ({
	contract: false,
	renames: [],
	drops: [],
	fills: [],
	reshapes: []
})

/**
 * The configuration's `retirements` checked against the project: an entry naming no installation of it is refused
 * (GZ0902), so a stale or misspelt root is never silently ignored.
 */
const strayRetirement = (
	project: Project,
	installations: ReadonlyArray<{ readonly root: string }>
): Effect.Effect<void, CliError> => {
	const stray = Arr.findFirst(
		project.retirements,
		(r) => !Arr.some(installations, (i) => i.root === r.root)
	)
	return stray._tag === "Some"
		? cliError(
				new ConfigMalformed({
					file: project.configFile,
					fault: {
						kind: "malformedSetting",
						setting: "retirements",
						detail: `${jsonString(stray.value.root)} is no installation of this project`
					}
				})
			)
		: Effect.void
}

/**
 * The retirement the configuration declares for the installation at `root`: the committed generation its entry names,
 * or none where no entry names it. With none, an advance whose write functions cannot serve beside the committed ones
 * is refused GZ1016; a declaration the engine has no use for, GZ1017 or GZ1018.
 */
const retirementOf = (project: Project, root: string): RetireDeclaration => {
	const declared = Arr.findFirst(project.retirements, (r) => r.root === root)
	return declared._tag === "Some"
		? { kind: "predecessor", ordinal: declared.value.ordinal }
		: { kind: "none" }
}

/** Validates every `--step` root against the project's installations and loads each step module in argument order. */
const loadSteps = (
	project: Project,
	installations: ReadonlyArray<{ readonly root: string }>,
	steps: ReadonlyArray<StepArgument>
): Effect.Effect<
	ReadonlyArray<{ readonly root: string; readonly step: DataStep }>,
	CliError,
	Path.Path
> =>
	Effect.gen(function* () {
		const stray = Arr.findFirst(steps, (s) => !Arr.some(installations, (i) => i.root === s.root))
		if (stray._tag === "Some") {
			return yield* cliError(
				new ArgumentsMalformed({
					detail: `--step ${stray.value.root}=${stray.value.module}: ${jsonString(stray.value.root)} is no installation of this project`
				})
			)
		}
		return yield* Effect.forEach(steps, (s) =>
			Effect.map(loadStep(project.root, s.module), (step) => ({ root: s.root, step }))
		)
	})

/** One installation prepared for either a `plan` or `migrateNew` request. */
interface PreparedMigrationInstallation {
	readonly installation: Installation
	readonly installed: Installed
	readonly retirePredecessor: RetireDeclaration
	readonly steps: ReadonlyArray<DataStep>
}

/**
 * The one preparation shared by `grizzle migrate new`, `grizzle plan`, and `grizzle check`: validates `project.retirements`
 * against `installations` (`strayRetirement`, GZ0902), builds `Installed` inputs (carrying open-window ancestors when
 * a retirement is declared and `--contract` is off), loads any `--step` modules, and attaches each installation's
 * declared `retirePredecessor` so all three commands ask the engine the exact same question.
 */
const preparedMigrationInstallations = (
	project: Project,
	installations: NonEmpty<Installation>,
	authorization: Authorization,
	steps: ReadonlyArray<StepArgument>
): Effect.Effect<NonEmpty<PreparedMigrationInstallation>, CliError, Path.Path> =>
	Effect.gen(function* () {
		yield* strayRetirement(project, installations)
		const installed = yield* installedOf(
			authorization.contract ? { ...project, retirements: [] } : project,
			installations
		)
		const loaded = yield* loadSteps(project, installations, steps)
		return Arr.map(Arr.zip(installations, installed), ([installation, inst]) => ({
			installation,
			installed: inst,
			retirePredecessor: retirementOf(project, installation.root),
			steps: Arr.map(
				Arr.filter(loaded, (l) => l.root === installation.root),
				(l) => l.step
			)
		}))
	})

/** One verified external published catalog (`grizzle.interface` v1), pinned by raw-byte SHA-256. */
export interface LoadedExternalCatalog {
	readonly root: string
	readonly text: string
	readonly sha256: string
}

const resolveExternalCatalogPath = (
	project: Project,
	specifier: string
): Effect.Effect<string, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		if (!isPackageModule(specifier)) {
			const realRoot = yield* fs
				.realPath(project.root)
				.pipe(Effect.orElseSucceed(() => project.root))
			return path.resolve(realRoot, specifier)
		}
		return yield* Effect.try({
			try: () => {
				const configUrl = pathToFileURL(`${project.root}/${project.configFile}`).href
				const hooks = registerHooks({
					resolve: (s, context, nextResolve) =>
						context.parentURL === import.meta.url && s === specifier
							? nextResolve(s, { ...context, parentURL: configUrl })
							: nextResolve(s, context)
				})
				try {
					return fileURLToPath(import.meta.resolve(specifier))
				} finally {
					hooks.deregister()
				}
			},
			catch: (cause) =>
				cliError(
					new ExternalCatalogUnfit({
						at: specifier,
						detail: `does not resolve: ${Error.isError(cause) ? cause.message : String(cause)}`
					})
				)
		})
	})

/**
 * Loads and cryptographically verifies every external published catalog declared in `project.externalCatalogs`:
 * refuses any root colliding with a local installation root, missing file, raw-byte SHA-256 mismatch, non-UTF-8 or
 * non-canonical JSON, wrong format/version (`grizzle.interface` v1), or root mismatch (`GZ0940`), returning catalogs
 * ascending by `root`.
 */
export const externalCatalogsOf = (
	project: Project,
	localRoots: ReadonlyArray<string>
): Effect.Effect<
	ReadonlyArray<LoadedExternalCatalog>,
	CliError,
	FileSystem.FileSystem | Path.Path
> =>
	Effect.gen(function* () {
		if (project.externalCatalogs.length === 0) {
			return []
		}
		const fs = yield* FileSystem.FileSystem
		const localSet = new Set(localRoots)
		const loaded: Array<LoadedExternalCatalog> = []
		for (const entry of project.externalCatalogs) {
			if (localSet.has(entry.root)) {
				return yield* cliError(
					new ExternalCatalogUnfit({
						at: project.configFile,
						detail: `externalCatalog root ${jsonString(entry.root)} is also declared as a local installation in modules`
					})
				)
			}
			const abs = yield* resolveExternalCatalogPath(project, entry.interface)
			const present = yield* fs
				.exists(abs)
				.pipe(
					Effect.mapError((e) =>
						cliError(new ExternalCatalogUnfit({ at: entry.interface, detail: e.message }))
					)
				)
			if (!present) {
				return yield* cliError(
					new ExternalCatalogUnfit({ at: entry.interface, detail: "file does not exist" })
				)
			}
			const bytes = yield* fs
				.readFile(abs)
				.pipe(
					Effect.mapError((e) =>
						cliError(new ExternalCatalogUnfit({ at: entry.interface, detail: e.message }))
					)
				)
			const actualDigest = sha256(bytes).toHex()
			if (actualDigest !== entry.sha256) {
				return yield* cliError(
					new ExternalCatalogUnfit({
						at: entry.interface,
						detail: `SHA-256 digest mismatch: expected ${entry.sha256}, found ${actualDigest}`
					})
				)
			}
			const rawText = utf8Text(bytes)
			if (rawText === undefined) {
				return yield* cliError(
					new ExternalCatalogUnfit({
						at: entry.interface,
						detail: "file is not valid UTF-8"
					})
				)
			}
			const canonicalText = Str.endsWith("\n")(rawText) ? Str.slice(0, -1)(rawText) : rawText
			const parsed = readCanonical(canonicalText)
			if (parsed.kind === "malformed") {
				return yield* cliError(
					new ExternalCatalogUnfit({
						at: entry.interface,
						detail: `not canonical JSON: ${parsed.detail}`
					})
				)
			}
			const val = parsed.value
			if (
				!Predicate.isObject(val) ||
				!Predicate.hasProperty(val, "format") ||
				val.format !== "grizzle.interface" ||
				!Predicate.hasProperty(val, "version") ||
				val.version !== 1
			) {
				return yield* cliError(
					new ExternalCatalogUnfit({
						at: entry.interface,
						detail: 'expected format "grizzle.interface" version 1'
					})
				)
			}
			if (!Predicate.hasProperty(val, "root") || val.root !== entry.root) {
				return yield* cliError(
					new ExternalCatalogUnfit({
						at: entry.interface,
						detail: `interface root does not match configured root ${jsonString(entry.root)}`
					})
				)
			}
			loaded.push({ root: entry.root, text: canonicalText, sha256: actualDigest })
		}
		return Arr.sort(
			loaded,
			Order.mapInput(textOrder, (c: LoadedExternalCatalog) => c.root)
		)
	})

/** One installation's target folder metadata for a `migrateNew` request. */
export interface DraftTarget {
	readonly root: string
	readonly ordinal: number
	readonly folder: string
}

/**
 * Builds the canonical `migrateNew` request line and per-installation draft targets through the single shared
 * preparation (`preparedMigrationInstallations`), used by both `grizzle migrate new` and `grizzle check`.
 */
export const migrateNewRequestOf = (
	project: Project,
	installations: NonEmpty<Installation>,
	name: string,
	authorization: Authorization,
	steps: ReadonlyArray<StepArgument>
): Effect.Effect<
	{ readonly request: string; readonly drafted: NonEmpty<DraftTarget> },
	CliError,
	FileSystem.FileSystem | Path.Path
> =>
	Effect.gen(function* () {
		const prepared = yield* preparedMigrationInstallations(
			project,
			installations,
			authorization,
			steps
		)
		const externals = yield* externalCatalogsOf(
			project,
			Arr.map(installations, (i) => i.root)
		)
		return {
			drafted: Arr.map(prepared, (p) => ({
				root: p.installation.root,
				ordinal: p.installation.folders.length,
				folder: nextFolder(p.installation, name)
			})),
			request: requestLineWithExternal(
				{
					kind: "migrateNew",
					installations: Arr.map(prepared, (p) => ({
						installed: p.installed,
						folder: nextFolder(p.installation, name),
						retirePredecessor: p.retirePredecessor,
						steps: p.steps
					})),
					authorization
				},
				Arr.map(externals, (e) => e.text)
			)
		}
	})

/**
 * Builds the canonical `plan` request line through the single shared preparation (`preparedMigrationInstallations`),
 * guaranteeing `grizzle plan`, `grizzle migrate new`, and `grizzle check` send the engine identical installation inputs.
 */
export const planRequestOf = (
	project: Project,
	installations: NonEmpty<Installation>,
	authorization: Authorization,
	steps: ReadonlyArray<StepArgument>
): Effect.Effect<string, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const prepared = yield* preparedMigrationInstallations(
			project,
			installations,
			authorization,
			steps
		)
		const externals = yield* externalCatalogsOf(
			project,
			Arr.map(installations, (i) => i.root)
		)
		return requestLineWithExternal(
			{
				kind: "plan",
				installations: Arr.map(prepared, (p) => ({
					installed: p.installed,
					retirePredecessor: p.retirePredecessor,
					steps: p.steps
				})),
				authorization
			},
			Arr.map(externals, (e) => e.text)
		)
	})
