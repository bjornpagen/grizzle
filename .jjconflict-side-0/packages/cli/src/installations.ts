/**
 * What every engine request starts from: the project's installations, described by running its schema modules and
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * checked (each root a plain path segment, declared once; every emitting module inside the project), ordered by root;
=======
 * checked (each root a plain path segment, declared once; each emitting module local or a listed package's), ordered by root;
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
 * checked (each root a plain path segment, declared once; each emitting module local or a listed package's), ordered by root;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * checked (each root a plain path segment, declared once; each emitting module local or a listed package's), ordered by root;
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * checked (each root a plain path segment, declared once; each emitting module local or a listed package's), ordered by root;
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * each installation's committed history; and the diagnostic lines of an engine refusal, each at its location (a
 * description node at the TypeScript line that built it, a snapshot node at the snapshot, an authorization entry at the
 * argument it came from).
 */

import {
	compareText,
	type EngineRefusal,
	type HistoryText,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	type NonEmpty,
	readCanonical
} from "@bjornpagen/grizzle-engine/protocol"
import type { CompileInput } from "@bjornpagen/grizzle-schema/desc"
import { Array as Arr, Effect, FileSystem, Order, Path } from "effect"
import { isModulePath, isOwnedSegment } from "#cli/config.ts"
import { type Described, describe } from "#cli/describe.ts"
import { type CliError, cliError, EngineFault, FileFault, Refused } from "#cli/errors.ts"
import { type Location, locator } from "#cli/locate.ts"
import type { Project } from "#cli/project.ts"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	type Installed,
	type NonEmpty
} from "@bjornpagen/grizzle-engine/protocol"
import type { CompileInput } from "@bjornpagen/grizzle-schema/desc"
import {
	Array as Arr,
	Effect,
	FileSystem,
	Option,
	Order,
	Path,
	Predicate,
	String as Str
} from "effect"
import { isMigrationName } from "#cli/command.ts"
import { isModulePath, isOwnedSegment, isPackageModule } from "#cli/config.ts"
import { type Described, describe, packageModuleFiles } from "#cli/describe.ts"
import {
	type CliError,
	cliError,
	Diverged,
	EngineFault,
	FolderMisnamed,
	OrdinalRepeated,
	FileFault,
	ModuleOutside,
	NoInstallation,
	Refused,
	RootMalformed,
	SnapshotMalformed,
	SnapshotMissing
} from "#cli/errors.ts"
import { type Location, locator } from "#cli/locate.ts"
import type { Project } from "#cli/project.ts"
import { readSnapshot } from "#cli/snapshot.ts"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** An engine fault: the engine's bug, never the author's. */
export const internal = (detail: string): CliError => cliError(new EngineFault({ detail }))

/** A file the command line reads or writes, failed at the file system. */
export const fileFault =
	(path: string) =>
	(cause: { readonly message: string }): CliError =>
		cliError(new FileFault({ path, detail: cause.message }))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** One refusal line at `at`. */
export const refusedAt = (at: string, line: string): CliError =>
	cliError(new Refused({ diagnostics: [`${at} ${line}`] }))

/** The order of texts by their code points, which is the order of their UTF-8 bytes. */
export const textOrder: Order.Order<string> = Order.make(compareText)

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** The order of texts by their code points, which is the order of their UTF-8 bytes. */
export const textOrder: Order.Order<string> = Order.make(compareText)

/** A committed migration folder of an installation: `<ordinal>_<name>`, its ordinal 1 or more. */
interface EntryName {
	readonly ordinal: bigint
	readonly folder: string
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

/**
 * An installation's committed migration folders, ascending by ordinal: the directories of migrations/<root>/ whose names
 * begin with a digit, none on a fresh installation. A misnamed one, or two of one ordinal, is refused (GZ0923).
 */
const committedFolders = (
	project: Project,
	root: string
): Effect.Effect<ReadonlyArray<CommittedFolder>, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const at = `migrations/${root}`
		const dir = path.join(project.root, at)
		const present = yield* fs.exists(dir).pipe(Effect.mapError(fileFault(at)))
		const entries = present ? yield* fs.readDirectory(dir).pipe(Effect.mapError(fileFault(at))) : []
		if (Arr.contains(entries, "snapshot.json") || Arr.contains(entries, "interface.json")) {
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
		const folders: Array<CommittedFolder> = []
		for (const [index, e] of sequence.entries()) {
			const folder = `${at}/${e.folder}`
			if (e.ordinal !== BigInt(index + 1)) {
				return yield* cliError(
					new Diverged({ at: folder, detail: `expected migration folder number ${index + 1}` })
				)
			}
			const snapshot = `${folder}/snapshot.json`
			const file = path.join(project.root, snapshot)
			if (!(yield* fs.exists(file).pipe(Effect.mapError(fileFault(snapshot))))) {
				return yield* cliError(new SnapshotMissing({ folder }))
			}
			const text = yield* fs.readFileString(file).pipe(Effect.mapError(fileFault(snapshot)))
			const read = readSnapshotAt(text, root, index)
			if (read.kind === "malformed") {
				return yield* cliError(new SnapshotMalformed({ snapshot, detail: read.detail }))
			}
			if (read.kind === "misplaced") {
				return yield* cliError(new Diverged({ at: snapshot, detail: read.detail }))
			}
			folders.push({ folder: e.folder, snapshot, text, value: read.value, ordinal: BigInt(index) })
		}
		return folders
	})

/** A folder whose snapshot belongs to its installation and position. Folder one writes generation zero. */
interface CommittedFolder {
	readonly folder: string
	readonly snapshot: string
	readonly text: string
	readonly value: unknown
	readonly ordinal: bigint
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** One installation: its root, its compile input and that input's canonical text. */
export interface Installation {
	readonly root: string
	readonly input: CompileInput
	readonly text: string
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
}

/** The project's installations, ascending by root, each once, at least one. */
export const installationsOf = (
	project: Project
): Effect.Effect<NonEmpty<Installation>, CliError, Path.Path> =>
	Effect.gen(function* () {
		const described = yield* describe(project)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly folders: ReadonlyArray<CommittedFolder>
}

/** The project's installations, ascending by root. A committed root stays independent even when a layer extends it. */
export const installationsOf = (
	project: Project
): Effect.Effect<NonEmpty<Installation>, CliError, FileSystem.FileSystem | Path.Path> =>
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		const byRoot = Arr.sort(
			described,
			Order.mapInput(textOrder, (d: Described) => d.input.description.root)
		)
		const seen = new Set<string>()
		const out: Array<Installation> = []
		for (const d of byRoot) {
			const root = d.input.description.root
			if (!isOwnedSegment(root) || seen.has(root)) {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				return yield* refusedAt(
					project.configFile,
					`GZ0905 the installation ${root} is no plain path segment (no separator, not hidden, not node_modules), or is declared twice`
				)
			}
			const [outside] = Arr.filter(d.input.emit.exports, (e) => !isModulePath(e.module))
			if (outside !== undefined) {
				return yield* refusedAt(
					project.configFile,
					`GZ0905 the schema module ${outside.module} lies outside the project root, or in migrations/, node_modules/ or a hidden directory`
				)
			}
			seen.add(root)
			out.push({ root, input: d.input, text: d.text })
		}
		const [first, ...rest] = out
		return first === undefined
			? yield* refusedAt(project.configFile, "GZ0905 the schema modules declare no installation")
			: [first, ...rest]
	})

/** Reads one installation's history: none yet, or its committed snapshot, which must be one canonical JSON text. */
export const historyOf = (
	project: Project,
	root: string
): Effect.Effect<HistoryText, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const folder = `migrations/${root}`
		const snapshot = `${folder}/snapshot.json`
		const folderPresent = yield* fs
			.exists(path.join(project.root, folder))
			.pipe(Effect.mapError(fileFault(folder)))
		if (!folderPresent) {
			return { kind: "fresh" }
		}
		const snapshotPresent = yield* fs
			.exists(path.join(project.root, snapshot))
			.pipe(Effect.mapError(fileFault(snapshot)))
		if (!snapshotPresent) {
			return yield* refusedAt(folder, "GZ0906 the installation's folder holds no snapshot.json")
		}
		const text = yield* fs
			.readFileString(path.join(project.root, snapshot))
			.pipe(Effect.mapError(fileFault(snapshot)))
		const read = readCanonical(text)
		if (read.kind === "malformed") {
			return yield* refusedAt(
				snapshot,
				`GZ0906 the snapshot is no canonical JSON text: ${read.detail}`
			)
		}
		return { kind: "installed", snapshot: text }
	})
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
				const prior = yield* committedFolders(project, name)
				if (Arr.isReadonlyArrayNonEmpty(prior)) {
					return yield* cliError(
						new Diverged({
							at: `migrations/${name}`,
							detail: `${name} has its own migration history. Keep it as a root and use g.publish and g.import to read it from ${root}.`
						})
					)
				}
			}
			out.push({
				root,
				input: d.input,
				text: d.text,
				folders: yield* committedFolders(project, root)
			})
		}
		const [first, ...rest] = out
		return first === undefined
			? yield* cliError(new NoInstallation({ file: project.configFile }))
			: [first, ...rest]
	})

/** Even a generation that retains no older login contract has a predecessor after the first folder. */
const historyOf = ({ folders }: Installation): HistoryText => {
	const head = Arr.last(folders)
	if (Option.isNone(head)) {
		return { kind: "fresh" }
	}
	const snapshot = head.value.text
	const previous = Arr.get(folders, folders.length - 2)
	return Option.isNone(previous)
		? { kind: "installed", snapshot }
		: { kind: "following", previous: previous.value.text, snapshot }
}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** A located node's text: at its span, or, with no spanned ancestor, at the configuration with its path. */
const nodeLine = (project: Project, root: string, at: Location, r: EngineRefusal): string =>
	at.kind === "spanned"
		? `${at.file}:${at.line}:${at.column} ${r.code} ${r.message}${at.path === "" ? "" : ` (at ${at.path})`}`
		: `${project.configFile} ${r.code} ${r.message} (at ${root}: ${at.path})`

/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * A refusal as this command line presents it: GZ1110's fix ends in the exact command that refreshes the publisher's
 * pin file, `grizzle generate` of the configuration this run read (the engine never learns its path).
 */
const presented = (project: Project, r: EngineRefusal): EngineRefusal =>
	r.code === "GZ1110"
		? { ...r, message: `${r.message}: grizzle generate ${project.configFile}` }
		: r

/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * The diagnostic lines of a refused answer, each at its location; `argumentAt` names the argument an authorization path
 * came from (none for a request that carries no authorization). A refusal naming nothing of the request is the
 * engine's fault.
 */
export const refusedLines = (
	project: Project,
	installations: ReadonlyArray<Installation>,
	argumentAt: (path: string) => string | undefined,
	refusals: NonEmpty<EngineRefusal>
): Effect.Effect<never, CliError> =>
	Effect.gen(function* () {
		const locators = new Map(Arr.map(installations, (i) => [i.root, locator(i.input)] as const))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		const lines: Array<string> = []
		for (const r of refusals) {
=======
		const lineOf = (refusal: EngineRefusal): Effect.Effect<string, CliError> => {
			const r = presented(project, refusal)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		const lineOf = (refusal: EngineRefusal): Effect.Effect<string, CliError> => {
			const r = presented(project, refusal)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		const lineOf = (refusal: EngineRefusal): Effect.Effect<string, CliError> => {
			const r = presented(project, refusal)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		const lineOf = (refusal: EngineRefusal): Effect.Effect<string, CliError> => {
			const r = presented(project, refusal)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			const at = r.at
			switch (at.kind) {
				case "node": {
					const locate = locators.get(at.root)
					const located = locate === undefined ? undefined : locate(at.node)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					if (located === undefined) {
						return yield* internal(`a refusal names no node of the installation ${at.root}`)
					}
					lines.push(nodeLine(project, at.root, located, r))
					break
				}
				case "snapshot": {
					if (!locators.has(at.root)) {
						return yield* internal(`a refusal names the snapshot of no installation, ${at.root}`)
					}
					lines.push(`migrations/${at.root}/snapshot.json ${at.path} ${r.code} ${r.message}`)
					break
				}
				case "authorization": {
					const argument = argumentAt(at.path)
					if (argument === undefined) {
						return yield* internal(
							`a refusal names no entry of the request's authorization, ${at.path}`
						)
					}
					lines.push(`grizzle ${argument} ${r.code} ${r.message}`)
				}
			}
		}
		const [first, ...rest] = lines
		return first === undefined
			? yield* internal("refused with no refusal")
			: yield* cliError(new Refused({ diagnostics: [first, ...rest] }))
	})
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					return located === undefined
						? Effect.fail(internal(`a refusal names no node of the installation ${at.root}`))
						: Effect.succeed(nodeLine(project, at.root, located, r))
				}
				case "snapshot": {
					const head = Arr.findFirst(installations, (i) => i.root === at.root).pipe(
						Option.flatMap((i) => Arr.last(i.folders))
					)
					return Option.isSome(head)
						? Effect.succeed(`${head.value.snapshot} ${at.path} ${r.code} ${r.message}`)
						: Effect.fail(internal(`a refusal names the snapshot of no installation, ${at.root}`))
				}
				case "authorization": {
					const argument = argumentAt(at.path)
					return argument === undefined
						? Effect.fail(
								internal(`a refusal names no entry of the request's authorization, ${at.path}`)
							)
						: Effect.succeed(`grizzle ${argument} ${r.code} ${r.message}`)
				}
				case "source":
					return Effect.succeed(
						`grizzle migrate cross: the v1 source ${at.path} ${r.code} ${r.message}`
					)
			}
		}
		const [first, ...rest] = refusals
		const head = yield* lineOf(first)
		const tail = yield* Effect.forEach(rest, lineOf)
		return yield* cliError(new Refused({ diagnostics: [head, ...tail] }))
	})

/** Each installation as every request carries it (Installed): its input's text, its history and the plan-advice switch. */
export const installedOf = (
	project: Project,
	installations: Arr.NonEmptyReadonlyArray<Installation>
): Effect.Effect<Arr.NonEmptyReadonlyArray<Installed>> =>
	Effect.succeed(
		Arr.map(installations, (i) => ({
			input: i.text,
			history: historyOf(i),
			planAdvice: project.planAdvice,
			installer: project.installer
		}))
	)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
