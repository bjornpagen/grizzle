import { lastNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { TextChunks } from "@bjornpagen/grizzle-text/chunks"
import { Array as Arr, Effect, type FileSystem, Option, type Path, Result } from "effect"
import { readDraftedFrom, readSnapshot } from "#adapter/boundary/snapshot.ts"
import type { MetaFault } from "#adapter/migrate/errors.ts"
import { ownMeta } from "#adapter/migrate/input.ts"
import {
	AbandonedInstallation,
	type ChainBreak,
	type ChoiceSource,
	type ChainFault,
	ChainRefused,
	type CliError,
	cliError,
	MetaFormat,
	SchemaChoiceRefused,
	SchemaClaimed,
	type SchemaNames,
	TreeRefused,
	SnapshotForeign,
	SnapshotFormat,
	SnapshotUnreadable
} from "#cli/errors.ts"
import { listMigrations, readSchemaTree, type SchemaTree } from "#cli/files.ts"
import type { CompileError } from "#compiler/plan/common.ts"
import {
	emptyFingerprint,
	emptySnapshot,
	levelsRoot,
	metaSource,
	metaTarget,
	parseFolderName
} from "#compiler/plan/migrate.ts"
import type { FolderTimestamp, ReadMeta, TimestampParts } from "#compiler/plan/migration.ts"
import type {
	CommittedSnapshot,
	Crossing,
	DeploySnapshot,
	EmptySnapshot,
	PriorSnapshot,
	SnapshotFiles
} from "#compiler/plan/serve.ts"

/**
 * An installation as its migrations directory names it, nothing compiled: its top level's declared name, which a refusal
 * names; its root's declared name and the identifier of its root's PostgreSQL schema, which name its snapshot; and its
 * directory, `<migrations>/<ident>`. A configured schema is one (installations.ts ConfiguredSchema); the committed
 * migrations directory lists them for the commands that apply what generate committed (committedInstallations).
 */
export interface Installation {
	readonly declared: string
	readonly root: string
	readonly ident: string
	readonly directory: string
}

/**
 * The installations among `among` that `named` names, by its declared name or its PostgreSQL schema identifier
 * (`names`), chosen from `from`: refused (SchemaChoiceRefused) where none is named so. The one reading of a schema's
 * name, the deploy Effects' (migrate.ts) and every `--schema`'s (namedAmong).
 */
export const namedIn = <S>(
	among: ReadonlyArray<S>,
	names: (s: S) => SchemaNames,
	named: string,
	from: ChoiceSource
): Result.Result<Arr.NonEmptyReadonlyArray<S>, CliError> =>
	Arr.match(
		Arr.filter(among, (s) => names(s).declared === named || names(s).ident === named),
		{
			onEmpty: () =>
				new SchemaChoiceRefused({
					fault: { kind: "unknown", from, named, schemas: Arr.map(among, names) }
				}).pipe(cliError, Result.fail),
			onNonEmpty: (found) => Result.succeed(found)
		}
	)

/**
 * The installations among `among` that `--schema` names, `named` (namedIn), the one chooser of every command that takes
 * `--schema`: refused (SchemaChoiceRefused) where `among` holds exactly one, which a command chooses by naming none.
 */
export const namedAmong = <S>(
	among: ReadonlyArray<S>,
	names: (s: S) => SchemaNames,
	named: string,
	from: ChoiceSource
): Result.Result<Arr.NonEmptyReadonlyArray<S>, CliError> =>
	among.length === 1
		? new SchemaChoiceRefused({ fault: { kind: "single", from } }).pipe(cliError, Result.fail)
		: namedIn(among, names, named, from)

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
	if (Option.isNone(tree.snapshotFiles)) {
		const empty: Committed = {
			kind: "empty",
			snapshot: emptySnapshot({ schemaName: schema.root, schema: schema.ident })
		}
		return empty
	}
	const read = yield* committedFiles(schema.declared, tree.directory, tree.snapshotFiles.value)
	yield* ownSnapshot(schema, tree, read.snapshot)
	return read
})

/** The refusal of a committed snapshot of another installation than `schema`: its PostgreSQL schema and declared name
 * are the configuration's. */
const ownSnapshot = (
	schema: Installation,
	tree: SchemaTree,
	snapshot: DeploySnapshot
): Effect.Effect<void, CliError> => {
	const root = levelsRoot(snapshot.levels)
	return root.schema === schema.ident && root.name === schema.root
		? Effect.void
		: cliError(
				new SnapshotForeign({
					declared: schema.declared,
					ident: schema.ident,
					directory: tree.directory,
					found: { schemaName: root.name, schema: root.schema }
				})
			)
}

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
	if (Option.isNone(tree.snapshotFiles)) {
		const empty: DraftedCommitted = {
			kind: "empty",
			snapshot: emptySnapshot({ schemaName: schema.root, schema: schema.ident })
		}
		return empty
	}
	const read = yield* readDraftedFrom(tree.snapshotFiles.value).pipe(
		Effect.fromResult,
		Effect.mapError((error) => snapshotRefusal(schema.declared, tree.directory, error))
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
	declared: string,
	directory: string,
	files: SnapshotFiles
): Effect.Effect<Extract<Committed, { readonly kind: "files" }>, CliError> => {
	const read = readSnapshot(files)
	return Result.isFailure(read)
		? Effect.fail(snapshotRefusal(declared, directory, read.failure))
		: Effect.succeed({ kind: "files", ...read.success })
}

/** The refusal of a committed snapshot's files that do not read, of the schema `declared` in `directory`: of another
 * format (SnapshotFormat) or unreadable. */
const snapshotRefusal = (declared: string, directory: string, error: CompileError): CliError => {
	const reason = error.reason
	return cliError(
		reason._tag === "ArtifactFormat"
			? new SnapshotFormat({
					declared,
					directory,
					recorded: reason.recorded,
					expected: reason.expected
				})
			: new SnapshotUnreadable({ declared, directory, error })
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
 * Where a folder's name places it: by the second its `<YYYYMMDDHHMMSS>_<name>` names (`placed`, deploy/render/folder.ts
 * parseFolderName); nowhere, as a fork (`forked`), where the folder named before it, `previous`, names that second too; or
 * nowhere (`misnamed`), a name of no folder, a hand-made one whose digits name no second among them.
 *
 * A chain's seconds strictly increase: a new folder's is the second after its chain's last folder's (timestamp.ts
 * nextTimestamp), so two folders of one second are two drafts on one chain, a fork, whose order only their names would
 * decide, and whose links a custom migration first, its source its target, would let pass as one chain.
 */
type FolderPlace =
	| { readonly kind: "placed"; readonly timestamp: TimestampParts }
	| { readonly kind: "forked"; readonly previous: string }
	| { readonly kind: "misnamed" }

/** The last folder before a folder whose name names a second: its name, and its second's timestamp. */
interface NamedSecond {
	readonly name: string
	readonly second: FolderTimestamp
}

/**
 * Where the folder named `name` is placed (FolderPlace) after `before`, the last folder before it in folder order whose
 * name names a second, and that last folder once it is read.
 */
const placeAfter = (
	before: Option.Option<NamedSecond>,
	name: string
): readonly [Option.Option<NamedSecond>, FolderPlace] => {
	const folder = parseFolderName(name)
	if (folder === undefined) {
		return [before, { kind: "misnamed" }]
	}
	const second = folder.timestamp.text
	const place: FolderPlace =
		Option.isSome(before) && before.value.second === second
			? { kind: "forked", previous: before.value.name }
			: { kind: "placed", timestamp: folder.timestamp.parts }
	return [Option.some({ name, second }), place]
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
 * The committed chain as one walk reads it: every folder, read once, in folder order, and the fingerprint the link walk
 * reaches. The walk judges the links of the placed folders in timestamp order, from the empty snapshot, up to the first
 * whose meta.json is not this schema's link from the fingerprint it reached; a misnamed or forked folder has no place in
 * it.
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
	const [, read] = Arr.mapAccum(folders, Option.none<NamedSecond>(), (before, f) => {
		const [after, place] = placeAfter(before, f.name)
		const folder: ReadFolderInput<F> = { name: f.name, place, meta: f.meta, files: f.files }
		return [after, folder] as const
	})
	const owner = { schemaName: schema.root, schema: schema.ident }
	const judged = Arr.map(read, (f) => ({ ...f, judged: ownMeta(f.meta, owner) }))
	/** The placed folders are in folder order, which is their timestamps' order, the timestamp leading the name. */
	const placed = Arr.filter(judged, (f) => f.place.kind === "placed")
	/** The walk from the placed folder at `at`, which the fingerprint `reached` must link: where it stops, and what it reached. */
	const walk = (
		at: number,
		reached: string
	): { readonly stop: (typeof judged)[number] | undefined; readonly reached: string } => {
		const folder = placed[at]
		const meta =
			folder === undefined || Result.isFailure(folder.judged) ? undefined : folder.judged.success
		return meta === undefined || metaSource(meta) !== reached
			? { stop: folder, reached }
			: walk(at + 1, metaTarget(meta))
	}
	const { stop, reached } = walk(0, emptyFingerprint(schema.ident))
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

/** A schema's committed chain read whole (wholeChain): its folders' timestamps, its folders, and what its links reach. */
interface WholeChain {
	readonly timestamps: ReadonlyArray<TimestampParts>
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
				declared: schema.declared,
				root: schema.root,
				ident: schema.ident,
				directory: tree.directory,
				fault
			})
		)
	const chain = committedChain(schema, tree.folders)
	const format = Arr.findFirst(chain.folders, (f) =>
		f.meta.kind === "fault" && f.meta.fault.kind === "metaFormat"
			? Option.some(
					new MetaFormat({
						declared: schema.declared,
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
		timestamps: Arr.flatMap(chain.folders, (f) =>
			f.place.kind === "placed" ? [f.place.timestamp] : []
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
		readonly timestamps: ReadonlyArray<TimestampParts>
		readonly folders: ReadonlyArray<CommittedFolder>
	},
	CliError
> {
	const { timestamps, folders, reached } = yield* wholeChain(schema, tree)
	if (reached !== snapshot.fingerprint) {
		const newest = Arr.last(folders)
		return yield* cliError(
			new ChainRefused({
				declared: schema.declared,
				root: schema.root,
				ident: schema.ident,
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
	return { timestamps, folders }
})

/**
 * Where a committed installation stands among the directory's: current, or abandoned by the installation whose first
 * migration records it so (abandonedBy): a schema renamed in code leaves its directory, which the renamed schema's
 * first draft read to decide the loss of its rows, and which never migrates again (unabandoned), though its objects
 * stay installed until it is uninstalled.
 */
type Standing =
	| { readonly kind: "current" }
	| { readonly kind: "abandoned"; readonly by: Installation }

/** An installation the migrations directory commits, read once: the installation, its tree, its committed snapshot and where it stands. */
export interface CommittedInstallation {
	readonly installation: Installation
	readonly tree: SchemaTree
	readonly committed: Extract<Committed, { readonly kind: "files" }>
	readonly standing: Standing
}

/**
 * The installations a schema's first migrations record as abandoned (deploy/render/folder.ts MetaLosses `abandoned`),
 * each by its directory's name, with the installation that records it.
 */
const abandonedBy = (
	read: ReadonlyArray<Omit<CommittedInstallation, "standing">>
): ReadonlyMap<string, Installation> => {
	const abandoned = new Map<string, Installation>()
	for (const { installation, tree } of read) {
		for (const folder of tree.folders) {
			const meta = folder.meta
			if (Result.isSuccess(meta) && meta.success.kind === "drafted") {
				for (const file of meta.success.record.files) {
					for (const step of file.steps) {
						if (step.kind === "loss") {
							for (const left of step.loses.abandoned) {
								abandoned.set(left.schema, installation)
							}
						}
					}
				}
			}
		}
	}
	return abandoned
}

/**
 * Every installation the migrations directory `migrations` commits, in its listing's order (files.ts listMigrations,
 * the one reading of the directory itself): each entry read as a schema's directory (files.ts readSchemaTree), one that
 * is no directory refused, named by its directory until its
 * snapshot names its schema; one that holds neither snapshot file nor folder is an installation `grizzle generate` has
 * not written, which holds nothing to apply, and is none; one that holds folders without its snapshot is refused, as is
 * a snapshot of another schema than its directory names, and so is one a level of which is installed in a PostgreSQL
 * schema a level of an installation read before it is installed in (SchemaClaimed): each PostgreSQL schema is one
 * installation's, so an uninstall of one drops nothing of another. Each is read with where it stands (Standing):
 * abandoned where another one's first migration records it so (abandonedBy), which the commands that read its folders
 * as a target refuse (unabandoned). The commands that apply what generate committed (migrate, drift, roles, uninstall) and names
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
	const read: Array<Omit<CommittedInstallation, "standing">> = []
	/** The PostgreSQL schema of each level of the installations read so far, with the installation that installs it. */
	const claimed = new Map<string, Installation>()
	for (const entry of yield* listMigrations(migrations)) {
		const { name, path: directory } = entry
		const tree = yield* readSchemaTree(name, entry)
		if (Option.isNone(tree.snapshotFiles)) {
			if (tree.folders.length === 0) {
				continue
			}
			return yield* cliError(
				new TreeRefused({ declared: name, fault: { kind: "unsnapshotted", directory } })
			)
		}
		const files = yield* committedFiles(name, directory, tree.snapshotFiles.value)
		const snapshot = files.snapshot
		const root = levelsRoot(snapshot.levels)
		if (root.schema !== name) {
			return yield* cliError(
				new SnapshotForeign({
					declared: name,
					ident: name,
					directory,
					found: { schemaName: root.name, schema: root.schema }
				})
			)
		}
		const installation: Installation = {
			declared: lastNonEmpty(snapshot.levels).name,
			root: root.name,
			ident: root.schema,
			directory
		}
		const clash = Arr.findFirst(snapshot.levels, (level) =>
			Option.map(Option.fromUndefinedOr(claimed.get(level.schema)), (other) => ({
				schema: level.schema,
				other
			}))
		)
		if (Option.isSome(clash)) {
			return yield* cliError(
				new SchemaClaimed({
					directory,
					declared: installation.declared,
					schema: clash.value.schema,
					other: clash.value.other.declared
				})
			)
		}
		for (const level of snapshot.levels) {
			claimed.set(level.schema, installation)
		}
		read.push({ installation, tree, committed: files })
	}
	const abandoned = abandonedBy(read)
	return Arr.map(read, (r): CommittedInstallation => {
		const by = abandoned.get(r.installation.ident)
		return { ...r, standing: by === undefined ? { kind: "current" } : { kind: "abandoned", by } }
	})
})

/**
 * `installations`, every one a target whose folders a command reads, migrate's or drift's: the first another
 * installation's first migration records as abandoned is refused (AbandonedInstallation), so a renamed schema's
 * leftover is never migrated again; deleting its directory, after `grizzle uninstall` of it, is how its loss is
 * accepted.
 */
export const unabandoned = (
	installations: ReadonlyArray<CommittedInstallation>
): Result.Result<ReadonlyArray<CommittedInstallation>, CliError> => {
	const left = Arr.findFirst(installations, (r) =>
		r.standing.kind === "abandoned"
			? Option.some({ installation: r.installation, by: r.standing.by })
			: Option.none()
	)
	return Option.match(left, {
		onNone: () => Result.succeed(installations),
		onSome: ({ installation, by }) =>
			new AbandonedInstallation({
				directory: installation.directory,
				declared: installation.declared,
				ident: installation.ident,
				by: by.declared
			}).pipe(cliError, Result.fail)
	})
}
