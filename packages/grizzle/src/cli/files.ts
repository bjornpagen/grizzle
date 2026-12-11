import { openApiDirectory, openApiPath } from "@bjornpagen/grizzle-openapi/openapi"
import { chunkBytes, type TextChunks } from "@bjornpagen/grizzle-text/chunks"
import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
import {
	Array as Arr,
	Effect,
	FileSystem,
	Option,
	Order,
	Path,
	type PlatformError,
	Record as Rec,
	type Scope,
	String as Str
} from "effect"
import type { NotUtf8 } from "#adapter/boundary/files.ts"
import { readText } from "#adapter/boundary/files.ts"
import { isLaidOut, layouts, readLaidOut } from "#adapter/boundary/laid-out.ts"
import { toResult } from "#adapter/engine.ts"
import { type FlightsSource, type FolderSource, folderSource } from "#adapter/migrate/input.ts"
import {
	type CliError,
	FileTooLarge,
	FolderExists,
	cliError,
	fileFailure,
	MigrationsUnread,
	PlacingFailed,
	StageUnwritten,
	TreeRefused,
	TreeUnread
} from "#cli/errors.ts"
import {
	isEntryOf,
	laidOut,
	laidOutFiles,
	manifestFileName,
	metaFileName,
	servedDirectory,
	servedPath,
	snapshotFileName
} from "#compiler/plan/migrate.ts"
import type { LaidOutFile, MigrationFolder } from "#compiler/plan/migration.ts"
import type { SnapshotFiles } from "#compiler/plan/serve.ts"

/**
 * The migrations directory on disk.
 *
 * Each declared schema has its own directory `<migrations>/<schema>/`, `<schema>` its PostgreSQL schema identifier,
 * holding the snapshot's two files, `snapshot.json` and `manifest.json`, one folder `<ordinal>_<name>/` per
 * migration, each with its `meta.json` and its `NN-<phase>.sql` files, and two directories of per-login files for each
 * login of the configuration over the schema (loginFiles): `served/`, the login's workload compiled under the snapshot
 * (adapter/served/compile.ts), `<login>.json`, which its application serves, and its served module, `<login>.ts`,
 * which the application imports, and `openapi/`, the login's OpenAPI document, `<login>.json`, read off its served file
 * (packages/openapi/src/openapi.ts). The command line owns this filesystem work; the compiler and the
 * apply runner only ever see texts, each as its chunks (grizzle-text TextChunks): a file is written a chunk at a time
 * (writeText) and read a block at a time (adapter/boundary/files.ts readText), and a login's file is held to the text
 * the compile gives by its bytes as they are read (matchesFile), never read whole, since one may be longer than any
 * string V8 builds.
 *
 * Reading is strict, because a draft continues exactly the committed chain: a schema directory holds the snapshot's two
 * files, both or neither, and migration folders, a folder holds meta.json and its SQL files, and anything else is
 * refused, except hidden entries (a leading dot), which no generator writes and an editor or the operating system may
 * leave. Writing is staged, then atomic per entry: each file is written into the process's hidden staging entry of the
 * schema's directory as its text is made (Staging), so no text is held past its write, and once every selected schema
 * has drafted, a folder is renamed into place whole, then manifest.json and snapshot.json are each replaced by rename,
 * so an interrupted generate leaves either nothing or a complete folder; a complete folder without its snapshot, or the
 * files of two snapshots, are the inconsistencies left, and the next generate refuses them: the newest folder's target
 * is not snapshot.json's fingerprint (generate.ts), or the files' fingerprint does not hold (boundary/snapshot.ts
 * readSnapshot).
 */
/**
 * What a schema's directory holds of its snapshot: nothing, before its first drafted migration, at its empty snapshot,
 * which is no file; or the texts of its two files, snapshot.json and manifest.json.
 */
export type TreeSnapshot =
	| { readonly kind: "empty" }
	| { readonly kind: "files"; readonly files: SnapshotFiles }

/** The directory of a schema's flights, within its migrations directory (physical/ddl/flights.ts). */
export const flightsDirectory = "flights"

/**
 * The files generate writes in a schema's flights directory, by kind: the generation's manifest, its install, and the
 * writer's grants (cli/flights.ts SchemaFlights).
 */
export const flightFiles = {
	manifest: "manifest.json",
	flights: "flights.sql",
	grants: "writer-grants.sql"
} as const

/** A kind of a schema's flight files (flightFiles). */
export type FlightFileKind = keyof typeof flightFiles

/** The kinds of a schema's flight files, in the order generate writes them. */
export const flightFileKinds: ReadonlyArray<FlightFileKind> = Rec.keys(flightFiles)

/** What a schema's directory holds of its flights: nothing, before its first generate, or the path of each file. */
export type FlightPaths =
	| { readonly kind: "absent" }
	| {
			readonly kind: "present"
			readonly paths: { readonly [K in FlightFileKind]: string }
			/** The manifest's text and the install's, which migrate parses (adapter/migrate/input.ts FlightsSource). */
			readonly source: Extract<FlightsSource, { readonly kind: "present" }>
	  }

export interface SchemaTree {
	readonly directory: string
	/** What the directory holds of its flights (FlightPaths), each file read only where it is held to a text. */
	readonly flights: FlightPaths
	/** What the directory holds of its snapshot (TreeSnapshot). */
	readonly snapshot: TreeSnapshot
	/** Every migration folder, in the listing's order, parsed as it is read (adapter/migrate/input.ts folderSource); a
	 * chain reads them in their ordinals' order (committed.ts). */
	readonly folders: ReadonlyArray<FolderSource>
	/**
	 * The path of each login's file of each kind (loginFiles), by its login's declared name, the stem of its name; none
	 * before generate wrote one. A file is read only where it is held to a text (adapter/boundary/files.ts matchesFile,
	 * readText), never whole.
	 */
	readonly logins: LoginPaths
}

/** A login's file `<login><extension>` in its served file's directory, within its schema's migrations directory. */
const servedBeside =
	(extension: string) =>
	(login: string): string =>
		`${servedDirectory}/${login}${extension}`

/** The extensions after a login's declared name of the three files of its served module (loginFiles). */
const servedModuleExtensions = {
	module: ".ts",
	loader: ".json.mjs",
	declaration: ".json.d.mts"
} as const

/**
 * The files generate writes beside the snapshot, one per login, by kind: a login's served file (served/forms.ts
 * servedPath); its served module, three files beside it: `served/<login>.ts`, which an application imports, typed as
 * the configuration's login of its name, the served file's loader `served/<login>.json.mjs`, the one module that
 * imports the file's JSON, and that loader's declaration `served/<login>.json.d.mts`, which TypeScript reads in its
 * place, so no program parses the JSON (cli/generate.ts servedModuleText); and its OpenAPI document
 * (packages/openapi/src/openapi.ts openApiPath). Each is a file `<login><extension>` in its kind's directory, each
 * refused there as the fault its kind names when that directory holds anything no kind of it names.
 */
export const loginFiles = {
	served: {
		directory: servedDirectory,
		extension: ".json",
		path: servedPath,
		stray: "strayServed"
	},
	module: {
		directory: servedDirectory,
		extension: servedModuleExtensions.module,
		path: servedBeside(servedModuleExtensions.module),
		stray: "strayServed"
	},
	loader: {
		directory: servedDirectory,
		extension: servedModuleExtensions.loader,
		path: servedBeside(servedModuleExtensions.loader),
		stray: "strayServed"
	},
	declaration: {
		directory: servedDirectory,
		extension: servedModuleExtensions.declaration,
		path: servedBeside(servedModuleExtensions.declaration),
		stray: "strayServed"
	},
	openapi: {
		directory: openApiDirectory,
		extension: ".json",
		path: openApiPath,
		stray: "strayDocument"
	}
} as const

/** A kind of file generate writes per login (loginFiles). */
export type LoginFileKind = keyof typeof loginFiles

/** The kinds of file generate writes per login, in loginFiles' order, the order it writes them. */
export const loginFileKinds: ReadonlyArray<LoginFileKind> = Rec.keys(loginFiles)

/** Each kind's files' paths, by login (SchemaTree logins). */
export type LoginPaths = { readonly [K in LoginFileKind]: ReadonlyMap<string, string> }

/** A schema directory's per-login files before generate wrote any. */
export const noLoginPaths: LoginPaths = Rec.map(loginFiles, () => new Map<string, string>())

/** The refusal of a schema's migrations directory that holds what no generator writes. */
const strayIn = (schema: string, fault: TreeRefused["fault"]): CliError =>
	cliError(new TreeRefused({ declared: schema, fault }))

const visible = (name: string): boolean => !Str.startsWith(".")(name)

/**
 * The entries of a directory a generator may have written, every hidden one left out, in code-unit order: the one
 * listing every command reads of a migrations directory, so an entry whose name starts with `.` (an editor's, an
 * interrupted write's scratch) is never an input of a draft.
 */
export const visibleEntries = (
	fs: FileSystem.FileSystem,
	directory: string
): Effect.Effect<ReadonlyArray<string>, PlatformError.PlatformError> =>
	Effect.map(fs.readDirectory(directory), (names) =>
		Arr.sort(Arr.filter(names, visible), Order.String)
	)

const entryType = (
	fs: FileSystem.FileSystem,
	path: string
): Effect.Effect<FileSystem.File.Type, PlatformError.PlatformError> =>
	Effect.map(fs.stat(path), (info) => info.type)

/**
 * A visible entry of the migrations directory as its listing found it (listMigrations): its name, its path, and whether
 * it is a directory, as an installation's is, or anything else, which no installation's is.
 */
export interface MigrationsEntry {
	readonly kind: "directory" | "other"
	readonly name: string
	readonly path: string
}

/**
 * The migrations directory as a command lists it, once, before it reads anything in it: its visible entries in
 * code-unit order (visibleEntries), none when it does not exist, as before the first draft. What the command reads of
 * the directory it reads off this listing, never the directory again: the installations it commits (committed.ts
 * committedInstallations), the entries no configured installation's (check.ts strayInstallations), the schemas a first
 * draft abandons (generate.ts abandonedSchemas), and each schema's own directory (schemaDirectory).
 */
export type MigrationsListing = ReadonlyArray<MigrationsEntry>

/**
 * A schema's directory, `<migrations>/<ident>`, as the migrations directory's listing found it: absent, a schema with
 * no migration yet, or an entry of it (MigrationsEntry), which readSchemaTree reads.
 */
export type SchemaDirectory = { readonly kind: "absent"; readonly path: string } | MigrationsEntry

/**
 * The migrations directory `migrations` listed (MigrationsListing), each visible entry's type read once; one that
 * cannot be read is MigrationsUnread.
 */
export const listMigrations = Effect.fn("listMigrations")(
	function* (
		migrations: string
	): Effect.fn.Return<
		MigrationsListing,
		PlatformError.PlatformError,
		FileSystem.FileSystem | Path.Path
	> {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		if (!(yield* fs.exists(migrations))) {
			return []
		}
		const names = yield* visibleEntries(fs, migrations)
		return yield* Effect.forEach(names, (name) => {
			const at = path.join(migrations, name)
			return Effect.map(entryType(fs, at), (type): MigrationsEntry => ({
				kind: type === "Directory" ? "directory" : "other",
				name,
				path: at
			}))
		})
	},
	(effect, migrations) =>
		Effect.mapError(effect, (cause) =>
			cliError(
				new MigrationsUnread({ directory: migrations, failure: fileFailure(cause, migrations) })
			)
		)
)

/** The directory of the installation `installation` as `listing` found it (SchemaDirectory). */
export const schemaDirectory = (
	listing: MigrationsListing,
	installation: { readonly ident: string; readonly directory: string }
): SchemaDirectory =>
	Option.getOrElse(
		Arr.findFirst(listing, (entry) => entry.name === installation.ident),
		(): SchemaDirectory => ({ kind: "absent", path: installation.directory })
	)

/** The files a directory's entries lay out (adapter/boundary/files.ts laidOutFiles), or the refusal of a file whose
 * parts are no layout generate writes. */
const laidOutIn = (
	schema: string,
	directory: string,
	entries: ReadonlyArray<string>
): Effect.Effect<ReadonlyArray<LaidOutFile>, CliError> =>
	toResult(laidOutFiles(entries)).pipe(
		Effect.fromResult,
		Effect.mapError((broken) =>
			strayIn(schema, { kind: "brokenParts", directory, file: broken.name })
		)
	)

const readFolder = Effect.fnUntraced(function* (schema: string, directory: string, name: string) {
	const fs = yield* FileSystem.FileSystem
	const paths = yield* Path.Path
	const path = paths.join(directory, name)
	const entries = yield* visibleEntries(fs, path)
	const laid = yield* laidOutIn(schema, path, entries)
	/** The first entry of `file` that is not a file, none when each is. */
	const notAFile = (file: LaidOutFile) =>
		Effect.map(
			Effect.forEach(file.entries, (entry) => entryType(fs, paths.join(path, entry))),
			(types) => Arr.findFirst(file.entries, (_, i) => types[i] !== "File")
		)
	const meta = Arr.findFirst(laid, (f) => f.name === metaFileName)
	const metaStray = Option.isSome(meta) ? yield* notAFile(meta.value) : Option.none()
	if (Option.isNone(meta) || Option.isSome(metaStray)) {
		return yield* strayIn(schema, { kind: "noMeta", folder: path })
	}
	const files: Array<{ readonly name: string; readonly text: TextChunks }> = []
	for (const file of Arr.filter(laid, (f) => f.name !== metaFileName)) {
		const stray = yield* notAFile(file)
		if (Option.isSome(stray)) {
			return yield* strayIn(schema, { kind: "notAFile", folder: path, entry: stray.value })
		}
		const text = yield* readLaidOut(path, file)
		files.push({ name: file.name, text })
	}
	const metaText = yield* readLaidOut(path, meta.value)
	return folderSource({ name, metaText, files })
})

/**
 * Reads a schema's directory of login files of the kinds `kinds` (loginFiles), every kind whose directory it is: every
 * entry a file named `<login><extension>` of one of them, its path by the login's declared name, under its kind.
 * Anything else is no file generate writes there, refused as the first kind's stray fault.
 */
const readLoginFiles = Effect.fnUntraced(function* (
	schema: string,
	directory: string,
	kinds: Arr.NonEmptyReadonlyArray<LoginFileKind>
) {
	const fs = yield* FileSystem.FileSystem
	const paths = yield* Path.Path
	const files = new Map<LoginFileKind, Map<string, string>>(
		Arr.map(kinds, (kind) => [kind, new Map<string, string>()] as const)
	)
	for (const entry of yield* visibleEntries(fs, directory)) {
		const file = paths.join(directory, entry)
		const kind = Arr.findFirst(kinds, (k) => {
			const extension = loginFiles[k].extension
			return Str.endsWith(extension)(entry) && entry.length > extension.length
		})
		if (Option.isNone(kind) || (yield* entryType(fs, file)) !== "File") {
			return yield* strayIn(schema, {
				kind: loginFiles[kinds[0]].stray,
				directory,
				entry,
				named: Arr.map(kinds, (k) => `<login>${loginFiles[k].extension}`)
			})
		}
		files.get(kind.value)?.set(Str.slice(0, -loginFiles[kind.value].extension.length)(entry), file)
	}
	return files
})

/**
 * Reads a schema's flights directory: exactly its three files (flightFiles), each a file, by kind. Anything else is no
 * file generate writes there (strayFlights), and a directory lacking any of them is one generate never leaves
 * (halfFlights).
 */
const readFlightPaths = Effect.fnUntraced(function* (schema: string, directory: string) {
	const fs = yield* FileSystem.FileSystem
	const paths = yield* Path.Path
	const named = Arr.map(flightFileKinds, (kind) => flightFiles[kind])
	for (const entry of yield* visibleEntries(fs, directory)) {
		if (
			!Arr.contains(named, entry) ||
			(yield* entryType(fs, paths.join(directory, entry))) !== "File"
		) {
			return yield* strayIn(schema, { kind: "strayFlights", directory, entry, named })
		}
	}
	const missing: Array<string> = []
	for (const name of named) {
		if (!(yield* fs.exists(paths.join(directory, name)))) {
			missing.push(name)
		}
	}
	if (Arr.isReadonlyArrayNonEmpty(missing)) {
		return yield* strayIn(schema, { kind: "halfFlights", directory, missing })
	}
	const at = Rec.map(flightFiles, (name) => paths.join(directory, name))
	const present: FlightPaths = {
		kind: "present",
		paths: at,
		source: {
			kind: "present",
			manifest: yield* readText(at.manifest),
			flights: yield* readText(at.flights)
		}
	}
	return present
})

/** The kinds of login file a schema directory's entry `entry` holds the directory of, none for any other entry. */
const loginDirectoryKinds = (entry: string): ReadonlyArray<LoginFileKind> =>
	Arr.filter(loginFileKinds, (kind) => loginFiles[kind].directory === entry)

/**
 * Reads one schema's directory as the migrations directory's listing found it (SchemaDirectory): an absent one is a
 * schema with no migration yet, and an entry that is no directory is refused.
 */
export const readSchemaTree = (
	schema: string,
	at: SchemaDirectory
): Effect.Effect<SchemaTree, CliError, FileSystem.FileSystem | Path.Path> => {
	switch (at.kind) {
		case "absent":
			return Effect.succeed({
				directory: at.path,
				folders: [],
				snapshot: { kind: "empty" },
				logins: noLoginPaths,
				flights: { kind: "absent" }
			})
		case "other":
			return Effect.fail(strayIn(schema, { kind: "notDirectory", directory: at.path }))
		case "directory":
			return readSchemaDirectory(schema, at.path)
	}
}

/** Reads one schema's directory, which its listing found a directory (readSchemaTree). */
const readSchemaDirectory = Effect.fn("readSchemaTree")(
	function* (
		schema: string,
		directory: string
	): Effect.fn.Return<
		SchemaTree,
		CliError | NotUtf8 | PlatformError.PlatformError,
		FileSystem.FileSystem | Path.Path
	> {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const snapshotTexts = new Map<string, TextChunks>()
		const folders: Array<FolderSource> = []
		const logins: { -readonly [K in LoginFileKind]: ReadonlyMap<string, string> } = {
			...noLoginPaths
		}
		let flights: FlightPaths = { kind: "absent" }
		const entries = yield* visibleEntries(fs, directory)
		for (const file of yield* laidOutIn(schema, directory, entries)) {
			if (
				(file.name === manifestFileName || file.name === snapshotFileName) &&
				(yield* isLaidOut(directory, file, layouts[file.name]))
			) {
				const text = yield* readLaidOut(directory, file)
				snapshotTexts.set(file.name, text)
				continue
			}
			const [entry] = file.entries
			const loginKinds = loginDirectoryKinds(file.name)
			if (
				file.entries.length > 1 ||
				(yield* entryType(fs, path.join(directory, entry))) !== "Directory"
			) {
				return yield* strayIn(schema, { kind: "strayEntry", directory, entry })
			}
			if (entry === flightsDirectory) {
				flights = yield* readFlightPaths(schema, path.join(directory, entry))
				continue
			}
			if (Arr.isReadonlyArrayNonEmpty(loginKinds)) {
				const read = yield* readLoginFiles(schema, path.join(directory, entry), loginKinds)
				for (const [kind, paths] of read) {
					logins[kind] = paths
				}
				continue
			}
			const folder = yield* readFolder(schema, directory, entry)
			folders.push(folder)
		}
		const snapshot = snapshotTexts.get(snapshotFileName)
		const manifest = snapshotTexts.get(manifestFileName)
		if (snapshot === undefined && manifest === undefined) {
			const unsnapshotted: SchemaTree = {
				directory,
				folders,
				snapshot: { kind: "empty" },
				logins,
				flights
			}
			return unsnapshotted
		}
		if (snapshot === undefined || manifest === undefined) {
			return yield* strayIn(schema, {
				kind: "halfSnapshot",
				directory,
				present: snapshot === undefined ? manifestFileName : snapshotFileName,
				missing: snapshot === undefined ? snapshotFileName : manifestFileName
			})
		}
		const tree: SchemaTree = {
			directory,
			folders,
			snapshot: { kind: "files", files: { snapshot, manifest } },
			logins,
			flights
		}
		return tree
	},
	(effect, schema, directory) =>
		Effect.catchTags(effect, {
			PlatformError: (cause) =>
				new TreeUnread({
					declared: schema,
					directory,
					failure: fileFailure(cause, directory)
				}).pipe(cliError, Effect.fail),
			NotUtf8: (cause) => Effect.fail(strayIn(schema, { kind: "notUtf8", file: cause.path }))
		})
)

/**
 * `text` written to `path` a chunk at a time, each chunk UTF-8 encoded alone and written before the next is encoded
 * (grizzle-text chunkBytes), so the file's bytes are exactly the text's UTF-8 and no encoding of the whole text, nor the
 * text as one string, is ever built: a served file's rope flattened as it was written whole is what edullm's qti
 * generate ran out of heap on.
 */
export const writeText = (
	path: string,
	text: TextChunks
): Effect.Effect<void, PlatformError.PlatformError, FileSystem.FileSystem> =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const file = yield* fs.open(path, { flag: "w" })
			for (const bytes of chunkBytes(text)) {
				yield* file.writeAll(bytes)
			}
		})
	)

/** How many bytes a text's UTF-8 holds. */
const textBytes = (text: TextChunks): number =>
	Arr.reduce(text, 0, (bytes, chunk) => bytes + utf8Length(chunk))

/**
 * Succeeds where each file an application imports whole by its path (snapshot.json, a login's served file and OpenAPI
 * document), which generate lays out in no parts, is within `bound` bytes (deploy/render/parts.ts
 * generatedFileMaxBytes); else refuses the first that is not, by its path in the schema's directory, FileTooLarge,
 * before anything is written.
 */
export const unsplitWithin = (
	schema: string,
	files: ReadonlyArray<{ readonly file: string; readonly text: TextChunks }>,
	bound: number
): Effect.Effect<void, CliError> =>
	Effect.forEach(
		files,
		({ file, text }) => {
			const bytes = textBytes(text)
			return bytes > bound
				? new FileTooLarge({ declared: schema, file, bytes, bound }).pipe(cliError, Effect.fail)
				: Effect.void
		},
		{ discard: true }
	)

/**
 * The hidden entry of a schema's directory a process of id `pid` stages its files in (Staging): hidden, so no command
 * reads it as an entry of its directory (visibleEntries), and the process's own, which the scope that made it removes.
 */
export const scratchName = (pid: number): string => `.partial-${pid}`

/**
 * Where a run writes one schema's files as their texts are made, so that no text outlives its write and none is in
 * place before every selected schema has drafted: the process's hidden entry of the schema's directory (scratchName),
 * holding each staged file at the path it takes in the directory (a folder, manifest.json's parts, snapshot.json,
 * `served/<login>.json`, `openapi/<login>.json`) until the commit renames it into place (commitFolder,
 * commitSnapshotFiles, commitLoginFiles), each entry by one rename, as atomic as a rename is. The area is its scope's
 * (stagingArea): what is left of it as the scope closes is removed, and so is each directory above it that the run
 * made and that holds nothing then, so a run refused before its commit leaves the migrations directory as it found it.
 */
export interface Staging {
	/** The schema's directory, which the commit renames each staged file into. */
	readonly directory: string
	/** The hidden entry of `directory` each file is staged in. */
	readonly scratch: string
}

/**
 * The staging area of the schema whose directory is `directory`, in the migrations directory `migrations` (Staging), the
 * scope's: whatever an earlier process of the same id left at its scratch entry is removed as it is made, and as the
 * scope closes the scratch entry is removed with what is left in it, then each directory from `directory` up to
 * `migrations` that did not exist as the area was made and holds nothing then, the deepest first. Making it reads no
 * path outside the migrations directory; the first file staged makes the directories.
 */
export const stagingArea = Effect.fn("stagingArea")(
	function* (
		...[, directory, migrations]: [schema: string, directory: string, migrations: string]
	): Effect.fn.Return<
		Staging,
		PlatformError.PlatformError,
		FileSystem.FileSystem | Path.Path | Scope.Scope
	> {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const scratch = path.join(directory, scratchName(process.pid))
		const made: Array<string> = []
		for (
			let at = directory;
			(at === migrations || Str.startsWith(`${migrations}/`)(at)) && !(yield* fs.exists(at));
			at = path.dirname(at)
		) {
			made.push(at)
		}
		const emptied = (at: string) =>
			Effect.flatMap(fs.exists(at), (exists) =>
				exists
					? Effect.flatMap(fs.readDirectory(at), (entries) =>
							entries.length === 0 ? fs.remove(at, { recursive: true }) : Effect.void
						)
					: Effect.void
			)
		const removed = fs.remove(scratch, { recursive: true, force: true })
		yield* Effect.addFinalizer(() =>
			removed.pipe(Effect.andThen(Effect.forEach(made, emptied, { discard: true })), Effect.ignore)
		)
		yield* removed
		return { directory, scratch }
	},
	(effect, schema, directory) =>
		Effect.catchTag(effect, "PlatformError", (cause) =>
			new TreeUnread({ declared: schema, directory, failure: fileFailure(cause, directory) }).pipe(
				cliError,
				Effect.fail
			)
		)
)

/**
 * Stages a drafted folder (Staging), meta.json and each SQL file laid out within `bound` bytes (`laidOut`), each file
 * written as its text's chunks are encoded (writeText).
 */
export const stageFolder = Effect.fn("stageFolder")(
	function* (
		...[, staging, folder, bound]: [
			schema: string,
			staging: Staging,
			folder: MigrationFolder,
			bound: number
		]
	): Effect.fn.Return<void, PlatformError.PlatformError, FileSystem.FileSystem | Path.Path> {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const staged = path.join(staging.scratch, folder.name)
		yield* fs.makeDirectory(staged, { recursive: true })
		for (const f of [{ name: metaFileName, text: folder.metaText }, ...folder.files]) {
			for (const part of laidOut(f.name, f.text, bound)) {
				yield* writeText(path.join(staged, part.entry), part.text)
			}
		}
	},
	(effect, schema, staging) =>
		Effect.catchTag(effect, "PlatformError", (cause) =>
			new StageUnwritten({ declared: schema, failure: fileFailure(cause, staging.scratch) }).pipe(
				cliError,
				Effect.fail
			)
		)
)

/**
 * Every path a run has put in place or removed in the migrations directory, in order, which each commit adds to as it
 * goes (commitFolder, commitSnapshotFiles, commitLoginFiles): what a failure part way names (PlacingFailed).
 */
export type Placed = Array<string>

/** A commit's failure part way, after every path `placed` holds, of `schema`'s directory. */
const placingFailed = (
	schema: string,
	staging: Staging,
	placed: Placed,
	cause: PlatformError.PlatformError
) =>
	new PlacingFailed({
		declared: schema,
		placed: [...placed],
		failure: fileFailure(cause, staging.directory)
	}).pipe(cliError, Effect.fail)

/**
 * Puts the folder `name` the staging area holds (stageFolder) into the schema's directory by one rename, never over an
 * entry of its name: a migration folder is never overwritten (FolderExists); returns its path.
 */
export const commitFolder = Effect.fn("commitFolder")(
	function* (
		schema: string,
		staging: Staging,
		name: string,
		placed: Placed
	): Effect.fn.Return<
		string,
		CliError | PlatformError.PlatformError,
		FileSystem.FileSystem | Path.Path
	> {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const final = path.join(staging.directory, name)
		if (yield* fs.exists(final)) {
			return yield* cliError(new FolderExists({ declared: schema, path: final }))
		}
		yield* fs.rename(path.join(staging.scratch, name), final)
		placed.push(final)
		return final
	},
	(effect, schema, staging, _name, placed) =>
		Effect.catchTag(effect, "PlatformError", (cause) =>
			placingFailed(schema, staging, placed, cause)
		)
)

/**
 * Stages the schema's manifest.json, laid out within `bound` bytes (`laidOut`), and its snapshot.json (Staging);
 * returns the entries manifest.json is laid out in, which its commit puts in place (commitSnapshotFiles).
 */
export const stageSnapshotFiles = Effect.fn("stageSnapshotFiles")(
	function* (
		...[, staging, files, bound]: [
			schema: string,
			staging: Staging,
			files: SnapshotFiles,
			bound: number
		]
	): Effect.fn.Return<
		ReadonlyArray<string>,
		PlatformError.PlatformError,
		FileSystem.FileSystem | Path.Path
	> {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		yield* fs.makeDirectory(staging.scratch, { recursive: true })
		const parts = laidOut(manifestFileName, files.manifest, bound)
		for (const part of parts) {
			yield* writeText(path.join(staging.scratch, part.entry), part.text)
		}
		yield* writeText(path.join(staging.scratch, snapshotFileName), files.snapshot)
		return Arr.map(parts, (part) => part.entry)
	},
	(effect, schema, staging) =>
		Effect.catchTag(effect, "PlatformError", (cause) =>
			new StageUnwritten({ declared: schema, failure: fileFailure(cause, staging.scratch) }).pipe(
				cliError,
				Effect.fail
			)
		)
)

/**
 * Replaces the schema's manifest.json by the entries `manifest` the staging area holds (stageSnapshotFiles), each by
 * rename, then removes every entry of the manifest the directory held before that it no longer does, and then replaces
 * its snapshot.json, by rename; returns the paths written. snapshot.json, which records the fingerprint over both, is
 * replaced last, so an interrupted commit leaves the files of two snapshots, or parts of two manifests, whose seal does
 * not hold or whose parts do not lay out one file, and the next generate refuses them.
 */
export const commitSnapshotFiles = Effect.fn("commitSnapshotFiles")(
	function* (
		...[, staging, manifest, placed]: [
			schema: string,
			staging: Staging,
			manifest: ReadonlyArray<string>,
			placed: Placed
		]
	): Effect.fn.Return<
		ReadonlyArray<string>,
		PlatformError.PlatformError,
		FileSystem.FileSystem | Path.Path
	> {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const put = (entry: string) => {
			const at = path.join(staging.directory, entry)
			return fs.rename(path.join(staging.scratch, entry), at).pipe(
				Effect.tap(() => Effect.sync(() => placed.push(at))),
				Effect.as(at)
			)
		}
		const written = yield* Effect.forEach(manifest, put)
		const kept = new Set(manifest)
		for (const entry of yield* visibleEntries(fs, staging.directory)) {
			if (isEntryOf(entry, manifestFileName) && !kept.has(entry)) {
				yield* fs.remove(path.join(staging.directory, entry))
				placed.push(path.join(staging.directory, entry))
			}
		}
		const snapshot = yield* put(snapshotFileName)
		return [...written, snapshot]
	},
	(effect, schema, staging, _manifest, placed) =>
		Effect.catchTag(effect, "PlatformError", (cause) =>
			placingFailed(schema, staging, placed, cause)
		)
)

/** Stages a login's file of `kind` (loginFiles), its text written as its chunks are encoded (writeText). */
export const stageLoginFile = Effect.fn("stageLoginFile")(
	function* (
		...[, kind, staging, login, text]: [
			schema: string,
			kind: LoginFileKind,
			staging: Staging,
			login: string,
			text: TextChunks
		]
	): Effect.fn.Return<void, PlatformError.PlatformError, FileSystem.FileSystem | Path.Path> {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const files = loginFiles[kind]
		yield* fs.makeDirectory(path.join(staging.scratch, files.directory), { recursive: true })
		yield* writeText(path.join(staging.scratch, files.path(login)), text)
	},
	(effect, schema, _kind, staging) =>
		Effect.catchTag(effect, "PlatformError", (cause) =>
			new StageUnwritten({ declared: schema, failure: fileFailure(cause, staging.scratch) }).pipe(
				cliError,
				Effect.fail
			)
		)
)

/**
 * Brings a schema's directory of one kind of login file (loginFiles) to what generate compiled: the file of each login
 * of `write` the staging area holds (stageLoginFile) put in place by rename, the directory made first when it puts
 * one, then each file of a login in `remove` removed; returns the paths written and removed.
 */
export const commitLoginFiles = Effect.fn("commitLoginFiles")(
	function* (
		...[, kind, staging, write, remove, placed]: [
			schema: string,
			kind: LoginFileKind,
			staging: Staging,
			write: ReadonlyArray<string>,
			remove: ReadonlyArray<string>,
			placed: Placed
		]
	): Effect.fn.Return<
		{ readonly written: ReadonlyArray<string>; readonly removed: ReadonlyArray<string> },
		PlatformError.PlatformError,
		FileSystem.FileSystem | Path.Path
	> {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const files = loginFiles[kind]
		if (write.length > 0) {
			yield* fs.makeDirectory(path.join(staging.directory, files.directory), { recursive: true })
		}
		const written: Array<string> = []
		for (const login of write) {
			const target = path.join(staging.directory, files.path(login))
			yield* fs.rename(path.join(staging.scratch, files.path(login)), target)
			placed.push(target)
			written.push(target)
		}
		const removed: Array<string> = []
		for (const login of remove) {
			const file = path.join(staging.directory, files.path(login))
			yield* fs.remove(file)
			placed.push(file)
			removed.push(file)
		}
		return { written, removed }
	},
	(effect, schema, _kind, staging, _write, _remove, placed) =>
		Effect.catchTag(effect, "PlatformError", (cause) =>
			placingFailed(schema, staging, placed, cause)
		)
)

/** Stages a schema's flight files (flightFiles), each written as its text is encoded (writeText). */
export const stageFlightFiles = Effect.fn("stageFlightFiles")(
	function* (
		...[, staging, texts]: [
			schema: string,
			staging: Staging,
			texts: { readonly [K in FlightFileKind]: TextChunks }
		]
	): Effect.fn.Return<void, PlatformError.PlatformError, FileSystem.FileSystem | Path.Path> {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		yield* fs.makeDirectory(path.join(staging.scratch, flightsDirectory), { recursive: true })
		for (const kind of flightFileKinds) {
			yield* writeText(path.join(staging.scratch, flightsDirectory, flightFiles[kind]), texts[kind])
		}
	},
	(effect, schema, staging) =>
		Effect.catchTag(effect, "PlatformError", (cause) =>
			new StageUnwritten({ declared: schema, failure: fileFailure(cause, staging.scratch) }).pipe(
				cliError,
				Effect.fail
			)
		)
)

/**
 * Brings a schema's flights directory to what generate made of it (`done`): nothing where it `held` it; removed whole
 * where it `removed` it, a schema of no login; else its staged flight files (stageFlightFiles) put in place, the
 * directory made first, the generation's install and the writer's grants each by rename before its manifest, so an
 * interrupted commit leaves a manifest whose digest of flights.sql does not hold, or the last one whole, and check
 * refuses the first; returns the paths written or removed.
 */
export const commitFlightFiles = Effect.fn("commitFlightFiles")(
	function* (
		...[, staging, done, placed]: [
			schema: string,
			staging: Staging,
			done: "staged" | "held" | "removed",
			placed: Placed
		]
	): Effect.fn.Return<
		ReadonlyArray<string>,
		PlatformError.PlatformError,
		FileSystem.FileSystem | Path.Path
	> {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		if (done === "held") {
			return []
		}
		if (done === "removed") {
			const directory = path.join(staging.directory, flightsDirectory)
			yield* fs.remove(directory, { recursive: true })
			placed.push(directory)
			return [directory]
		}
		yield* fs.makeDirectory(path.join(staging.directory, flightsDirectory), { recursive: true })
		const written: Array<string> = []
		for (const kind of ["flights", "grants", "manifest"] as const) {
			const name = path.join(flightsDirectory, flightFiles[kind])
			const target = path.join(staging.directory, name)
			yield* fs.rename(path.join(staging.scratch, name), target)
			placed.push(target)
			written.push(target)
		}
		return written
	},
	(effect, schema, staging, _done, placed) =>
		Effect.catchTag(effect, "PlatformError", (cause) =>
			placingFailed(schema, staging, placed, cause)
		)
)
