import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { TextChunks } from "@bjornpagen/grizzle-text/chunks"
import { Array as Arr, Effect, type FileSystem, Option, Order, type Path, Result } from "effect"
import { readDraftedFrom, readSnapshot } from "#adapter/boundary/snapshot.ts"
import type { MetaFault } from "#adapter/migrate/errors.ts"
import { ownMeta } from "#adapter/migrate/input.ts"
import {
	type ChainBreak,
	type ChoiceSource,
	type ChainFault,
	ChainRefused,
	type CliError,
	cliError,
	MetaFormat,
	InstallationChoiceRefused,
	DirectoryUnkeyed,
	SchemaClaimed,
	TreeRefused,
	SnapshotForeign,
	SnapshotFormat,
	SnapshotUnreadable
} from "#cli/errors.ts"
import { listMigrations, readSchemaTree, type SchemaTree } from "#cli/files.ts"
import {
	type CompileError,
	type InstallationKey,
	parseInstallationKey
} from "#compiler/plan/common.ts"
import {
	compareOrdinals,
	emptyFingerprint,
	emptySnapshot,
	metaSource,
	metaTarget,
	parseFolderName
} from "#compiler/plan/migrate.ts"
import type { FolderOrdinal, ReadMeta } from "#compiler/plan/migration.ts"
import type {
	CommittedSnapshot,
	Crossing,
	DeploySnapshot,
	EmptySnapshot,
	PriorSnapshot,
	SnapshotFiles
} from "#compiler/plan/serve.ts"

/**
 * An installation as its migrations directory names it, nothing compiled: its key (core/identity.ts InstallationKey),
 * declared in its configuration, which names its directory, `<migrations>/<key>`, its snapshot and every name it
 * installs. A configured schema is one (installations.ts ConfiguredSchema); the committed migrations directory lists
 * them for the commands that apply what generate committed (committedInstallations).
 */
export interface Installation {
	readonly key: InstallationKey
	readonly directory: string
}

/**
 * The installations among `among` that `named` names by its key, chosen from `from`: refused
 * (InstallationChoiceRefused) where none is named so. The one reading of an installation's name, the deploy Effects'
 * (migrate.ts) and every `--installation`'s (namedAmong).
 */
export const namedIn = <S>(
	among: ReadonlyArray<S>,
	keyOf: (s: S) => InstallationKey,
	named: string,
	from: ChoiceSource
): Result.Result<Arr.NonEmptyReadonlyArray<S>, CliError> =>
	Arr.match(
		Arr.filter(among, (s) => keyOf(s) === named),
		{
			onEmpty: () =>
				new InstallationChoiceRefused({
					fault: { kind: "unknown", from, named, keys: Arr.map(among, keyOf) }
				}).pipe(cliError, Result.fail),
			onNonEmpty: (found) => Result.succeed(found)
		}
	)

/**
 * The installations among `among` that `--installation` names, `named` (namedIn), the one chooser of every command that
 * takes `--installation`: refused (InstallationChoiceRefused) where `among` holds exactly one, which a command chooses by
 * naming none.
 */
export const namedAmong = <S>(
	among: ReadonlyArray<S>,
	keyOf: (s: S) => InstallationKey,
	named: string,
	from: ChoiceSource
): Result.Result<Arr.NonEmptyReadonlyArray<S>, CliError> =>
	among.length === 1
		? new InstallationChoiceRefused({ fault: { kind: "single", from } }).pipe(cliError, Result.fail)
		: namedIn(among, keyOf, named, from)

/**
 * What a schema's directory commits: its empty snapshot, before its first migration, which is no file and records no
 * derived facts; or the snapshot its two files lay out, with the derived runtime facts snapshot.json records.
 */
export type Committed =
	| { readonly kind: "empty"; readonly snapshot: EmptySnapshot }
	| ({ readonly kind: "files" } & CommittedSnapshot)

/**
 * A schema's committed migration state as the command line reads it: its snapshot's two files and its folders.
 *
 * The snapshot is read by the generator's own reader, which refuses a pair of another format than this grizzle's
 * (SnapshotFormat, the one refusal check, generate, migrate, drift, names, roles and uninstall read of it) and trusts the record once its
 * seal holds (boundary/snapshot.ts readSnapshot). A schema without them is at
 * its empty snapshot, whose fingerprint depends on the installed schema identifier alone (snapshot/build.ts
 * emptySnapshot): the empty snapshot is never a file. The snapshot must be the configured schema's: its PostgreSQL
 * schema and declared name are the configuration's. It names no owner: the migration identity is whoever connects.
 *
 * What the schema's directory commits: the snapshot its files lay out and the derived facts they record, or its empty
 * snapshot when it has neither snapshot file.
 */
export const committedSnapshot = Effect.fn("committedSnapshot")(function* (
	schema: Installation,
	tree: SchemaTree
): Effect.fn.Return<Committed, CliError> {
	if (tree.snapshot.kind === "empty") {
		const empty: Committed = {
			kind: "empty",
			snapshot: emptySnapshot(schema.key)
		}
		return empty
	}
	const read = yield* committedFiles(schema.key, tree.directory, tree.snapshot.files)
	yield* ownSnapshot(schema, tree, read.snapshot)
	return read
})

/** The refusal of a committed snapshot of another installation than `schema`: its key is the configuration's. */
const ownSnapshot = (
	schema: Installation,
	tree: SchemaTree,
	snapshot: DeploySnapshot
): Effect.Effect<void, CliError> =>
	snapshot.key === schema.key
		? Effect.void
		: cliError(
				new SnapshotForeign({ key: schema.key, directory: tree.directory, found: snapshot.key })
			)

/**
 * What `grizzle generate` drafts a schema's change from: what its directory commits (Committed), or the installed
 * snapshot a committed snapshot of a format before this grizzle's states, crossed to this grizzle's (read.ts
 * crossSnapshot), with the crossings that stepped it, whose derived facts and report generate writes again from its
 * compile. generate is the one command that crosses a snapshot; every other command refuses one of another format
 * (committedSnapshot).
 */
export type DraftedCommitted =
	| Committed
	| {
			readonly kind: "crossed"
			readonly snapshot: DeploySnapshot
			readonly chain: NonEmptyReadonlyArray<Crossing>
	  }

/** What a schema's directory commits as `grizzle generate` reads it (DraftedCommitted). */
export const draftedCommitted = Effect.fn("draftedCommitted")(function* (
	schema: Installation,
	tree: SchemaTree
): Effect.fn.Return<DraftedCommitted, CliError> {
	if (tree.snapshot.kind === "empty") {
		const empty: DraftedCommitted = {
			kind: "empty",
			snapshot: emptySnapshot(schema.key)
		}
		return empty
	}
	const read = yield* readDraftedFrom(tree.snapshot.files).pipe(
		Effect.fromResult,
		Effect.mapError((error) => snapshotRefusal(schema.key, tree.directory, error))
	)
	const drafted: DraftedCommitted =
		read.kind === "current"
			? { kind: "files", ...read.committed }
			: { kind: "crossed", snapshot: read.snapshot, chain: read.chain }
	yield* ownSnapshot(schema, tree, drafted.snapshot)
	return drafted
})

/**
 * A schema's two snapshot files read by the generator's own reader (boundary/snapshot.ts readSnapshot), the refusal of
 * a pair of another format than this grizzle's or of one that does not read naming the schema `declared` and its
 * directory.
 */
const committedFiles = (
	key: InstallationKey,
	directory: string,
	files: SnapshotFiles
): Effect.Effect<Extract<Committed, { readonly kind: "files" }>, CliError> => {
	const read = readSnapshot(files)
	return Result.isFailure(read)
		? Effect.fail(snapshotRefusal(key, directory, read.failure))
		: Effect.succeed({ kind: "files", ...read.success })
}

/** The refusal of a committed snapshot's files that do not read, of the schema `declared` in `directory`: of another
 * format (SnapshotFormat) or unreadable. */
const snapshotRefusal = (
	key: InstallationKey,
	directory: string,
	error: CompileError
): CliError => {
	const reason = error.reason
	return cliError(
		reason._tag === "ArtifactFormat"
			? new SnapshotFormat({
					key,
					directory,
					recorded: reason.recorded,
					expected: reason.expected
				})
			: new SnapshotUnreadable({ key, directory, error })
	)
}

/** A committed folder whose meta.json reads, with its name and its files' texts. */
interface CommittedFolder {
	readonly name: string
	readonly meta: ReadMeta
	readonly files: ReadonlyArray<{ readonly name: string; readonly text: TextChunks }>
}

/**
 * What a folder's meta.json says to the chain: no meta of this schema's (`fault`, the one judge's MetaFault,
 * adapter/migrate/input.ts ownMeta), one of another format refused at its format before the chain is judged; this
 * schema's, a placed folder's link that breaks the chain where the walk reaches it (`unlinked`); or neither (`sound`).
 */
type FolderMeta =
	| { readonly kind: "fault"; readonly fault: MetaFault }
	| { readonly kind: "unlinked" | "sound"; readonly meta: ReadMeta }

/**
 * Where a folder's name places it: by the ordinal its `<ordinal>_<name>` starts with (`placed`, deploy/render/folder.ts
 * parseFolderName); nowhere, as a fork (`forked`), where the folder before it in chain order, `previous`, has that
 * ordinal too; or nowhere (`misnamed`), a name of no folder, a hand-made one whose ordinal has a leading zero among them.
 *
 * A chain's ordinals strictly increase: a new folder's is its chain's last folder's successor (ledger/ordinal.ts ordinalAfter),
 * so two folders of one ordinal are two drafts on one chain, a fork, whose order only their names would decide, and
 * whose links a custom migration first, its source its target, would let pass as one chain.
 */
type FolderPlace =
	| { readonly kind: "placed"; readonly ordinal: FolderOrdinal }
	| { readonly kind: "forked"; readonly previous: string }
	| { readonly kind: "misnamed" }

/** Named folders by their ordinals (ledger/ordinal.ts compareOrdinals). */
const chainOrder = Order.make(
	(a: { readonly ordinal: FolderOrdinal }, b: { readonly ordinal: FolderOrdinal }) => {
		const order = compareOrdinals(a.ordinal, b.ordinal)
		return order < 0 ? -1 : order > 0 ? 1 : 0
	}
)

/**
 * Where each folder is placed (FolderPlace), in chain order: every misnamed folder first, in the listing's order, then
 * the named ones by their ordinals (ledger/ordinal.ts compareOrdinals), the listing's order between two of one ordinal, each
 * of the ordinal of the folder before it a fork of that one.
 */
const placed = <F extends { readonly name: string }>(
	folders: ReadonlyArray<F>
): ReadonlyArray<{ readonly folder: F; readonly place: FolderPlace }> => {
	const read = Arr.map(folders, (folder) => ({ folder, parsed: parseFolderName(folder.name) }))
	const misnamed = Arr.flatMap(read, ({ folder, parsed }) =>
		parsed === undefined ? [{ folder, place: { kind: "misnamed" } satisfies FolderPlace }] : []
	)
	const named = Arr.sort(
		Arr.flatMap(read, ({ folder, parsed }) =>
			parsed === undefined ? [] : [{ folder, ordinal: parsed.ordinal }]
		),
		chainOrder
	)
	return [
		...misnamed,
		...Arr.map(named, ({ folder, ordinal }, i) => {
			const before = named[i - 1]
			const place: FolderPlace =
				before?.ordinal === ordinal
					? { kind: "forked", previous: before.folder.name }
					: { kind: "placed", ordinal }
			return { folder, place }
		})
	]
}

/** A committed folder, read once: where its name places it in chain order, and its meta.json, as the chain judges it. */
interface ReadFolder<F extends FileText = FileText> {
	readonly name: string
	readonly place: FolderPlace
	readonly meta: FolderMeta
	readonly files: ReadonlyArray<F>
}

/** A file of a folder as the walk carries it: its name and text, and whatever its reader read of it besides. */
interface FileText {
	readonly name: string
	readonly text: TextChunks
}

/**
 * The committed chain as one walk reads it: every folder, read once, in chain order (placed), and the fingerprint the
 * link walk reaches. The walk judges the links of the placed folders in ordinal order, from the empty snapshot, up to
 * the first whose meta.json is not this schema's link from the fingerprint it reached; a misnamed or forked folder has
 * no place in it.
 */
interface CommittedChain<F extends FileText = FileText> {
	readonly folders: ReadonlyArray<ReadFolder<F>>
	readonly reached: string
}

/** The break a folder's name is to the chain, when it is one: a name of no folder, or a fork's. */
const placeBreak = (folder: ReadFolder): ChainBreak | undefined => {
	const p = folder.place
	switch (p.kind) {
		case "misnamed":
			return { kind: "misnamed", folder: folder.name }
		case "forked":
			return { kind: "forked", folder: folder.name, previous: p.previous }
		case "placed":
			return undefined
	}
}

/**
 * The fault a folder's meta.json is to the chain, when it is one: a meta.json of another format is none, since it is
 * refused at its format before the chain is judged (wholeChain).
 */
const folderFault = (folder: ReadFolder): ChainFault | undefined => {
	const m = folder.meta
	switch (m.kind) {
		case "fault":
			return m.fault.kind === "metaFormat" ? undefined : { ...m.fault, folder: folder.name }
		case "unlinked":
			return { kind: "brokenChain", folder: folder.name }
		case "sound":
			return undefined
	}
}

/** Whether every folder is placed and none is a fault: the chain a draft may continue. */
export const chainWhole = (chain: CommittedChain): boolean =>
	Arr.every(chain.folders, (f) => f.place.kind === "placed" && f.meta.kind === "sound")

/** A folder with its meta.json read, as the walk reads it: what check reads it from (adapter/migrate/input.ts
 * FolderSource), and generate from its texts. */
interface MetaFolder<F extends FileText> {
	readonly name: string
	readonly meta: Result.Result<ReadMeta, CompileError>
	readonly files: ReadonlyArray<F>
}

/** A folder as it is read, before the walk judges its meta.json. */
interface ReadFolderInput<F extends FileText> extends MetaFolder<F> {
	readonly place: ReadFolder["place"]
}

/** The one walk of a schema's committed chain, which `grizzle check` reports and `grizzle generate` continues, over its
 * folders with their meta.json read. */
export const committedChain = <F extends FileText>(
	schema: Installation,
	folders: ReadonlyArray<MetaFolder<F>>
): CommittedChain<F> => {
	const read = Arr.map(placed(folders), ({ folder: f, place }): ReadFolderInput<F> => ({
		name: f.name,
		place,
		meta: f.meta,
		files: f.files
	}))
	const judged = Arr.map(read, (f) => ({ ...f, judged: ownMeta(f.meta, { key: schema.key }) }))
	/** The placed folders, in their ordinals' order. */
	const chain = Arr.filter(judged, (f) => f.place.kind === "placed")
	/**
	 * The walk from the placed folder at `at`, which the fingerprint `reached` must link: the place among the placed
	 * folders where it stops, past the last where every one links, and what it reached.
	 */
	const walk = (
		at: number,
		reached: string
	): { readonly stop: number; readonly reached: string } => {
		const folder = chain[at]
		const meta =
			folder === undefined || Result.isFailure(folder.judged) ? undefined : folder.judged.success
		return meta === undefined || metaSource(meta) !== reached
			? { stop: at, reached }
			: walk(at + 1, metaTarget(meta))
	}
	const walked = walk(0, emptyFingerprint(schema.key))
	const stop = chain[walked.stop]
	const reached = walked.reached
	return {
		folders: Arr.map(judged, (f) => ({
			name: f.name,
			place: f.place,
			files: f.files,
			meta: Result.isFailure(f.judged)
				? { kind: "fault", fault: f.judged.failure }
				: { kind: f === stop ? "unlinked" : "sound", meta: f.judged.success }
		})),
		reached
	}
}

/** A schema's committed chain read whole (wholeChain): its folders' ordinals, its folders, and what its links reach. */
interface WholeChain {
	readonly ordinals: ReadonlyArray<FolderOrdinal>
	readonly folders: ReadonlyArray<CommittedFolder>
	readonly reached: string
}

/**
 * A schema's committed chain read whole, and the fingerprint its links reach, or the refusal of its first break: a
 * meta.json of another format before anything else (MetaFormat, at the stage format), then a folder's name, misnamed or
 * a fork's, before any other fault. It reads each folder's meta.json alone; a draft holds the fingerprint it reaches to
 * snapshot.json's (continuedChain).
 */
const wholeChain = Effect.fn("wholeChain")(function* (
	schema: Installation,
	tree: SchemaTree
): Effect.fn.Return<WholeChain, CliError> {
	const breaks = (fault: ChainBreak): CliError =>
		cliError(
			new ChainRefused({
				key: schema.key,
				directory: tree.directory,
				fault
			})
		)
	const chain = committedChain(schema, tree.folders)
	const format = Arr.findFirst(chain.folders, (f) =>
		f.meta.kind === "fault" && f.meta.fault.kind === "metaFormat"
			? Option.some(
					new MetaFormat({
						key: schema.key,
						directory: tree.directory,
						folder: f.name,
						recorded: f.meta.fault.recorded,
						expected: f.meta.fault.expected
					})
				)
			: Option.none()
	)
	if (Option.isSome(format)) {
		return yield* cliError(format.value)
	}
	const named = Arr.findFirst(chain.folders, (f) => Option.fromUndefinedOr(placeBreak(f)))
	if (Option.isSome(named)) {
		return yield* breaks(named.value)
	}
	const fault = Arr.findFirst(chain.folders, (f) => Option.fromUndefinedOr(folderFault(f)))
	if (Option.isSome(fault)) {
		return yield* breaks(fault.value)
	}
	const folders = Arr.flatMap(chain.folders, (f): ReadonlyArray<CommittedFolder> =>
		f.meta.kind === "fault" ? [] : [{ name: f.name, meta: f.meta.meta, files: f.files }]
	)
	return {
		ordinals: Arr.flatMap(chain.folders, (f) =>
			f.place.kind === "placed" ? [f.place.ordinal] : []
		),
		folders,
		reached: chain.reached
	}
})

/**
 * The chain a draft continues, whole and reaching snapshot.json's fingerprint, or the refusal of its first break: a
 * folder's name, misnamed or a fork's, before any other fault (wholeChain).
 */
export const continuedChain = Effect.fn("continuedChain")(function* (
	schema: Installation,
	tree: SchemaTree,
	snapshot: PriorSnapshot
): Effect.fn.Return<
	{
		readonly ordinals: ReadonlyArray<FolderOrdinal>
		readonly folders: ReadonlyArray<CommittedFolder>
	},
	CliError
> {
	const { ordinals, folders, reached } = yield* wholeChain(schema, tree)
	if (reached !== snapshot.fingerprint) {
		const newest = Arr.last(folders)
		return yield* cliError(
			new ChainRefused({
				key: schema.key,
				directory: tree.directory,
				fault: Option.isNone(newest)
					? { kind: "unreached", snapshot: snapshot.fingerprint }
					: {
							kind: "diverged",
							folder: newest.value.name,
							reached,
							snapshot: snapshot.fingerprint
						}
			})
		)
	}
	return { ordinals, folders }
})

/** An installation the migrations directory commits, read once: the installation, its tree and its committed snapshot. */
export interface CommittedInstallation {
	readonly installation: Installation
	readonly tree: SchemaTree
	readonly committed: Extract<Committed, { readonly kind: "files" }>
}

/**
 * Every installation the migrations directory `migrations` commits, in its listing's order (files.ts listMigrations,
 * the one reading of the directory itself): each entry an installation's directory, named by its key (DirectoryUnkeyed
 * where its name is none), read as its tree (files.ts readSchemaTree), one that is no directory refused; one that holds
 * neither snapshot file nor folder is an installation `grizzle generate` has not written, which holds nothing to apply,
 * and is none; one that holds folders without its snapshot is refused, as is a snapshot of another installation than
 * its directory's key (SnapshotForeign), and so is one a level of which renders a PostgreSQL schema, whole, that a level
 * of an installation read before it renders too (SchemaClaimed): each PostgreSQL schema is one installation's, so an
 * uninstall of one drops nothing of another. The commands that apply what generate committed (migrate, drift, roles, uninstall) and names
 * read the installations here alone, never the configuration's schemas, which `grizzle check` holds the directory to
 * (check.ts strayInstallations).
 */
export const committedInstallations = Effect.fn("committedInstallations")(function* (
	migrations: string
): Effect.fn.Return<
	ReadonlyArray<CommittedInstallation>,
	CliError,
	FileSystem.FileSystem | Path.Path
> {
	const read: Array<CommittedInstallation> = []
	/**
	 * Each PostgreSQL schema the installations read so far install, by its whole rendered name, with the installation and
	 * the level that install it.
	 */
	const claimed = new Map<string, { readonly key: InstallationKey; readonly level: string }>()
	for (const entry of yield* listMigrations(migrations)) {
		const { name, path: directory } = entry
		const parsed = parseInstallationKey(name)
		if (!parsed.ok) {
			return yield* cliError(new DirectoryUnkeyed({ directory, entry: name, fault: parsed.error }))
		}
		const key = parsed.value
		const tree = yield* readSchemaTree(key, entry)
		if (tree.snapshot.kind === "empty") {
			if (tree.folders.length === 0) {
				continue
			}
			return yield* cliError(new TreeRefused({ key, fault: { kind: "unsnapshotted", directory } }))
		}
		const files = yield* committedFiles(key, directory, tree.snapshot.files)
		const snapshot = files.snapshot
		if (snapshot.key !== key) {
			return yield* cliError(new SnapshotForeign({ key, directory, found: snapshot.key }))
		}
		const clash = Arr.findFirst(snapshot.levels, (level) =>
			Option.map(Option.fromUndefinedOr(claimed.get(level.schema)), (other) => ({ level, other }))
		)
		if (Option.isSome(clash)) {
			return yield* cliError(
				new SchemaClaimed({
					directory,
					key,
					level: clash.value.level.name,
					schema: clash.value.level.schema,
					other: clash.value.other.key,
					otherLevel: clash.value.other.level
				})
			)
		}
		for (const level of snapshot.levels) {
			claimed.set(level.schema, { key, level: level.name })
		}
		read.push({ installation: { key, directory }, tree, committed: files })
	}
	return read
})
