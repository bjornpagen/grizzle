import { Array as Arr, Effect, type FileSystem, Path, Result, String as Str } from "effect"
import { type FileFault, inputFaultText, variableFaultText } from "#adapter/migrate/errors.ts"
import {
	beforeKeysNaming,
	type CommittedTarget,
	committedFolders,
	committedTarget,
	historyNamingOf,
	type MigrationTarget
} from "#adapter/migrate/input.ts"
import {
	chainWhole,
	type Committed,
	type CommittedInstallation,
	committedChain,
	draftedCommitted,
	type Installation
} from "#cli/committed.ts"
import type { CliError } from "#cli/errors.ts"
import {
	type LoginPaths,
	noLoginPaths,
	readSchemaTree,
	type SchemaDirectory,
	type SchemaTree
} from "#cli/files.ts"
import { refusalText, treeFinding } from "#cli/refusals.ts"
import type { RecordedFormat } from "#compiler/plan/common.ts"
import {
	compileReasonText,
	defined,
	type FolderPlaces,
	firstLedgerPlace,
	folderPlaces,
	type InstallationKey,
	internalNameAt,
	type LedgerPlace,
	literalPackFault,
	looksLikeLiteralPack,
	recordedFormatText,
	type StepFile,
	snapshotFileName
} from "#compiler/plan/migrate.ts"
import type {
	CellApart,
	KeyAt,
	OwnerRole,
	PackAgainst,
	PackFault,
	PackReader,
	Parting
} from "#compiler/plan/migration.ts"
import type { DeploySnapshot, PriorSnapshot } from "#compiler/plan/serve.ts"

/**
 * A refusal a finding is of: any of the refusal table's but an edited literal pack's and a snapshot's or a meta.json's
 * of another format, which carry their own facts.
 */
export type PlainKind = Exclude<
	keyof typeof refusalText,
	"literalPack" | "snapshotFormat" | "metaFormat"
>

/**
 * What a finding is: a refusal of the table; an edited literal pack, with the statement of its file that states it,
 * counted from 1, and its fault (physical/ddl/literal.ts PackFault); or a snapshot.json or a meta.json of another
 * format than this grizzle's, with what it records and the format this grizzle reads (errors.ts SnapshotFormat,
 * MetaFormat).
 */
type FindingOf =
	| { readonly kind: PlainKind }
	| { readonly kind: "literalPack"; readonly statement: number; readonly fault: PackFault }
	| {
			readonly kind: "snapshotFormat" | "metaFormat"
			readonly recorded: RecordedFormat
			readonly expected: string
	  }

/**
 * One finding: what it is, where, and its fix; `problem` is its text, rendered from what it is, which check prints and
 * nothing reads back.
 */
export type CheckFinding = FindingOf & {
	/** The declared schema. */
	readonly schema: string
	/** A path, `<path>:<line>` or the declared schema's name. */
	readonly where: string
	readonly problem: string
	readonly fix: string
}

/**
 * `grizzle check`: generated, resolved and untampered, without a database.
 *
 * The gate an AI runs before committing and CI runs on every push. For each configured schema it reads the migrations
 * directory as `migrate` would (files.ts), compiles the schema and every program of its logins' workloads as generate
 * and DbLayer.make do, and reports every finding, one per line with its fix, rather than stopping at the first.
 * `grizzle migrate` runs the findings about the committed files alone, which compile nothing (checkFiles), before it
 * connects:
 *
 * - an illegal entry or file: a stray entry in the schema's directory, a folder not named `<ordinal>_<name>`, a
 *   file not named `NN-<words>.sql` or two files of one ordinal, a statement that controls the transaction, or a
 *   `-- grizzle: no-transaction` marker below a file's first line, where it means nothing;
 * - an unreadable snapshot.json or meta.json: a snapshot that does not decode, or of another schema, and a meta.json
 *   that does not read or names another schema; and either of another format than this grizzle's, or of none;
 * - a broken chain: a folder whose source is not the previous folder's target (the empty snapshot's for the first), or
 *   a newest target that is not snapshot.json's;
 * - an unresolved placeholder, in any folder: `migrate` refused it before the folder ran and refuses an applied file
 *   edited afterwards, so an applied folder holds none either;
 * - a workload program whose access moved: each login's workloads' programs read through other access paths or
 *   statistics than snapshot.json records, or a program it does not record, or it records one no workload holds, each
 *   finding naming the login's program (program/workload/compile.ts accessDrift);
 * - a roster reordered: a roster declares a handle before one that holds a lower code in snapshot.json, which no
 *   draft can keep every stored code's meaning across (cli/errors.ts RosterReordered), so nothing else of the schema
 *   is compared;
 * - an ungenerated change: the schemas and their logins compile to another snapshot than snapshot.json, so `grizzle
 *   generate` has something to draft; and among them a name the snapshot holds that the schema drops, which the draft
 *   refuses until `--drop` or `--rename` declares it (UndeclaredDrop);
 * - derived facts out of date: the schemas compile to snapshot.json's own snapshot, but the derived runtime facts it
 *   records beside it, outside its fingerprint, are not the ones the compile derives (build.ts derivedHolds), or it
 *   records none, which `grizzle generate` writes again with no migration; beside an ungenerated change they follow
 *   from it, and the folder generate drafts for it writes them, so they are no finding of their own;
 * - a manifest.json out of date: the schemas compile to snapshot.json's own snapshot, but manifest.json's record of it,
 *   which its seal alone trusts, is not the record the compile reaches (build.ts recordHolds); generate writes it again,
 *   with no migration where nothing else changed;
 * - a served workload out of date: each login of the configuration over the schema compiled under the snapshot the
 *   draft lays out, as generate compiles it (generate.ts eachServedFile), whose committed `served/<login>.json` is not
 *   that text byte for byte, each named with the first member where they part (served/compile.ts servedDifference); a
 *   login with no served file; and a served file of a login the configuration does not list;
 * - a literal pack edited: a closed relation's constant, stated as one hex literal, whose literal does not decode to
 *   the content its comment states and its function's name digests, decoded back to its cells and held to them, each
 *   named with every closed relation that reads it and the first cell and key where it parts from the rows the schema
 *   declares that relation (physical/ddl/literal.ts literalPackFault).
 *
 * Whether a folder is applied, and whether an applied file was edited, only the database knows; `migrate` checks them.
 * check never reads the configuration's connection.
 */
export interface SchemaCheck {
	readonly schema: string
	readonly findings: ReadonlyArray<CheckFinding>
	/** The committed snapshot's fingerprint as the check read it (CheckedSnapshot); and the number of folders. */
	readonly snapshot: CheckedSnapshot
	readonly folders: number
}

/**
 * A schema's committed snapshot as a check reports it: refused, where its files or its tree are, a finding saying why; or
 * read, by its fingerprint, the one fact of it the report states.
 */
export type CheckedSnapshot =
	| { readonly kind: "refused" }
	| { readonly kind: "read"; readonly fingerprint: PriorSnapshot["fingerprint"] }

/** What a schema's directory commits as a check reads it: refused, a finding saying why; or read (Committed). */
export type CheckedCommitted =
	| { readonly kind: "refused" }
	| { readonly kind: "read"; readonly committed: Committed }

/** A statement of a committed file that states a literal pack, where it is: what check holds to its content. */
export interface PackStatement {
	readonly where: string
	readonly statement: string
	readonly ordinal: number
	/** Where its folder stands in the chain's history (folderPlaces `after`), whose layout spells its constant's name. */
	readonly place: LedgerPlace
}

/**
 * What a schema's committed files come to before anything is compiled: every finding about the files themselves, the
 * committed snapshot, the number of folders, and each literal pack statement, which `packFindings` holds to its content.
 */
export interface CommittedCheck {
	readonly findings: ReadonlyArray<CheckFinding>
	readonly committed: CheckedCommitted
	readonly folders: number
	readonly packs: ReadonlyArray<PackStatement>
	/** The committed served files' and OpenAPI documents' paths, by kind and login (files.ts SchemaTree). */
	readonly logins: LoginPaths
}

/** A finding of `kind` about `schema` at `where`, with its fix. */
export const finding = (
	schema: string,
	kind: PlainKind,
	where: string,
	problem: string
): CheckFinding => ({ schema, kind, where, problem, fix: refusalText[kind].fix })

/**
 * One schema's committed files checked, its directory as the migrations directory's listing found it (files.ts
 * schemaDirectory), compiling nothing: a directory its reading refuses one finding, of its fault (treeFindings); else
 * the folder's chain faults first, its name, then its meta.json or its link; each statement that controls the
 * transaction, each misplaced no-transaction marker and each marker left to resolve; each loss left undecided; and a
 * chain that does not end at snapshot.json. A custom migration drafts nothing, so it records no decisions. A directory
 * that cannot be read at all is no finding: it fails the check (TreeUnread).
 */
export const checkCommitted = Effect.fn("checkCommitted")(function* (
	schema: Installation,
	directory: SchemaDirectory,
	cwd: string
): Effect.fn.Return<CommittedCheck, CliError, FileSystem.FileSystem | Path.Path> {
	const paths = yield* Path.Path
	const read = yield* Effect.result(readSchemaTree(schema.key, directory))
	if (Result.isFailure(read)) {
		const reason = read.failure.reason
		if (reason._tag !== "TreeRefused") {
			return yield* read.failure
		}
		return {
			findings: [
				finding(
					schema.key,
					treeFinding[reason.fault.kind],
					paths.relative(cwd, schema.directory),
					reason.message
				)
			],
			committed: { kind: "refused" },
			folders: 0,
			packs: [],
			logins: noLoginPaths
		}
	}
	const drafted = yield* Effect.result(draftedCommitted(schema, read.success))
	const state: CommittedState = Result.isFailure(drafted)
		? { kind: "refused", error: drafted.failure }
		: drafted.success.kind === "crossed"
			? { kind: "crossing", snapshot: drafted.success.snapshot }
			: { kind: "committed", committed: drafted.success }
	const naming =
		state.kind === "crossing"
			? beforeKeysNaming(state.snapshot)
			: historyNamingOf(read.success.folders)
	const parsed = committedFolders({ key: schema.key }, read.success.folders, naming)
	return yield* checkTree(schema, read.success, state, faultsOf(parsed), cwd)
})

/**
 * A schema's committed snapshot as check reads it (committed.ts draftedCommitted, the reader generate drafts from): the
 * snapshot its directory commits at this grizzle's format; one at a format before keys, which generate crosses, so its
 * crossing is not drafted yet (`crossing`, one snapshotNeedsCrossing finding, its folders read under the naming the
 * crossed record gives them, adapter/migrate/input.ts beforeKeysNaming); or refused, as its reader refuses it.
 */
type CommittedState =
	| { readonly kind: "committed"; readonly committed: Committed }
	| { readonly kind: "crossing"; readonly snapshot: DeploySnapshot }
	| { readonly kind: "refused"; readonly error: CliError }

/**
 * Where each folder of the committed history `folders` of the installation of key `key` stands (folderPlaces), its
 * ledger starting where the first folder created it (firstLedgerPlace): a former layout laid it in or beside the
 * installation's pre-key root, which is its key (the crossing proves a keyless installation's root is its key), never a
 * level's schema, so a renamed installation, its levels `<key>_<level>`, reads its history at the layouts it was
 * drafted at.
 */
export const historyPlaces = (
	key: InstallationKey,
	folders: ReadonlyArray<ReadonlyArray<StepFile>>
): ReadonlyArray<FolderPlaces> => {
	const [first] = folders
	return folderPlaces(
		key,
		key,
		first === undefined ? "internals" : firstLedgerPlace(key, first),
		folders
	)
}

/** The path of `parts` under `schema`'s directory, relative to `cwd`, as a finding names it. */
const pathIn =
	(paths: Path.Path, cwd: string, schema: Installation) =>
	(...parts: ReadonlyArray<string>): string =>
		paths.relative(cwd, Arr.join([schema.directory, ...parts], "/"))

/** The faults the offline parse of a schema's folders found (adapter/migrate/input.ts committedFolders): none where it
 * proved them. */
const faultsOf = (
	parsed: Result.Result<unknown, ReadonlyArray<FileFault>>
): ReadonlyArray<FileFault> => (Result.isFailure(parsed) ? parsed.failure : [])

/**
 * One schema's tree checked, its snapshot as `committed` read it and its folders as their one offline parse found them
 * (`faults`, adapter/migrate/input.ts committedFolders), compiling nothing (checkCommitted): its snapshot's refusal a
 * finding, then the chain's findings and each fault of the files.
 */
const checkTree = Effect.fn("checkTree")(function* (
	schema: Installation,
	tree: SchemaTree,
	state: CommittedState,
	faults: ReadonlyArray<FileFault>,
	cwd: string
): Effect.fn.Return<CommittedCheck, never, Path.Path> {
	const findings: Array<CheckFinding> = []
	const at = (kind: PlainKind, where: string, problem: string) =>
		findings.push(finding(schema.key, kind, where, problem))
	const paths = yield* Path.Path
	const path = pathIn(paths, cwd, schema)
	if (state.kind === "crossing") {
		at("snapshotNeedsCrossing", path(snapshotFileName), refusalText.snapshotNeedsCrossing.problem)
	}
	if (state.kind === "refused") {
		const reason = state.error.reason
		if (reason._tag === "SnapshotFormat") {
			findings.push({
				schema: schema.key,
				kind: "snapshotFormat",
				recorded: reason.recorded,
				expected: reason.expected,
				where: path(snapshotFileName),
				problem: `${refusalText.snapshotFormat.problem}: ${recordedFormatText(reason.recorded, reason.expected)}`,
				fix: refusalText.snapshotFormat.fix
			})
		} else {
			at("unreadableSnapshot", path(snapshotFileName), refusalText.unreadableSnapshot.problem)
		}
	}
	const recorded: CheckedCommitted =
		state.kind === "committed" ? { kind: "read", committed: state.committed } : { kind: "refused" }

	/** The chain, folder by folder, from the empty snapshot (committed.ts, the walk generate continues). */
	const chain = committedChain(schema, tree.folders)
	const packs: Array<PackStatement> = []
	const history = historyPlaces(
		schema.key,
		Arr.map(chain.folders, (f) => f.files)
	)
	for (const [n, folder] of chain.folders.entries()) {
		const layout = defined(history[n], "the folder's places").after
		const place = folder.place
		switch (place.kind) {
			case "forked":
				at(
					"forkedChain",
					path(folder.name),
					`${refusalText.forkedChain.problem}, this one and ${place.previous}`
				)
				break
			case "misnamed":
			case "placed":
				break
		}
		switch (folder.meta.kind) {
			case "unlinked":
				at("brokenChain", path(folder.name, "meta.json"), refusalText.brokenChain.problem)
				break
			case "fault":
			case "sound":
				break
		}
		for (const file of folder.files) {
			const where = path(folder.name, file.name)
			for (const [i, statement] of file.statements.entries()) {
				if (looksLikeLiteralPack(statement)) {
					packs.push({ where, statement, ordinal: i + 1, place: layout })
				}
			}
		}
	}
	for (const fault of faults) {
		findings.push(faultFinding(schema, fault, path))
	}
	if (
		recorded.kind === "read" &&
		chainWhole(chain) &&
		chain.reached !== recorded.committed.snapshot.fingerprint
	) {
		at("chainEnd", path(snapshotFileName), refusalText.chainEnd.problem)
	}
	return {
		findings,
		committed: recorded,
		folders: tree.folders.length,
		packs,
		logins: tree.logins
	}
})

const statedPacks: PackAgainst = { kind: "stated" }

/**
 * The finding a fault of the offline parse of a schema's folders is (adapter/migrate/input.ts committedFolders), at
 * its folder, its meta.json, its file, its line or its statement, `path` making each path, one finding for each fault:
 * a misnamed folder and a meta.json no meta of this schema's are the chain walk's misplaced folders and faults too
 * (committed.ts committedChain), judged by the same parseFolderName and ownMeta, and reported here alone; a folder
 * given twice shares its timestamp with itself, a forked chain; and a file named twice, or meta.json among the SQL
 * files, is a file of no name of its own.
 */
const faultFinding = (
	schema: Installation,
	fault: FileFault,
	path: (...parts: ReadonlyArray<string>) => string
): CheckFinding => {
	const plain = (kind: PlainKind, where: string, problem: string) =>
		finding(schema.key, kind, where, problem)
	switch (fault.kind) {
		case "folderName":
			return plain("folderName", path(fault.folder), refusalText.folderName.problem)
		case "metaFormat":
			return {
				schema: schema.key,
				kind: "metaFormat",
				recorded: fault.recorded,
				expected: fault.expected,
				where: path(fault.folder, "meta.json"),
				problem: `${refusalText.metaFormat.problem}: ${recordedFormatText(fault.recorded, fault.expected)}`,
				fix: refusalText.metaFormat.fix
			}
		case "unreadableMeta":
		case "foreignMeta":
			return plain(
				"unreadableMeta",
				path(fault.folder, "meta.json"),
				refusalText.unreadableMeta.problem
			)
		case "repeatedFolder":
			return plain("forkedChain", path(fault.folder), refusalText.forkedChain.problem)
		case "repeatedFile":
		case "metaAmongFiles":
			return plain("fileName", path(fault.folder), refusalText.fileName.problem)
		case "fileNames":
			return plain("fileName", path(fault.folder), compileReasonText(fault.error.reason))
		case "transactionControl":
			return plain(
				"transactionControl",
				path(fault.folder, fault.file),
				`statement ${fault.statement} is ${fault.control}: ${refusalText.transactionControl.problem}`
			)
		case "variable":
			return plain(
				"variable",
				path(fault.folder, fault.file),
				`statement ${fault.statement} ${variableFaultText(fault.fault)}`
			)
		case "marker":
			return plain(
				fault.marker,
				`${path(fault.folder, fault.file)}:${fault.line}`,
				refusalText[fault.marker].problem
			)
		case "misplacedNoTransaction":
			return plain(
				"misplacedNoTransaction",
				`${path(fault.folder, fault.file)}:${fault.line}`,
				refusalText.misplacedNoTransaction.problem
			)
		case "slotRewritten":
		case "modeChanged":
			return plain(fault.kind, path(fault.folder, fault.file), inputFaultText(schema.key, fault))
	}
}

/**
 * Each literal pack held to its content (physical/ddl/literal.ts literalPackFault): against the installation the
 * schema drafts, which names each relation that reads an edited literal and the cell where it parts from that relation's
 * declared rows, or against none, which holds the literal to the digest and the row count it states.
 */
export const packFindings = (
	schema: Installation,
	packs: ReadonlyArray<PackStatement>,
	against: PackAgainst
): ReadonlyArray<CheckFinding> =>
	Arr.flatMap(packs, (pack) => {
		const fault = literalPackFault(against, pack.statement, (name) =>
			internalNameAt(pack.place, name)
		)
		return fault === undefined
			? []
			: [
					{
						kind: "literalPack",
						statement: pack.ordinal,
						fault,
						schema: schema.key,
						where: pack.where,
						problem: `statement ${pack.ordinal}: ${packFaultText(fault)}: ${refusalText.literalPack.problem}`,
						fix: refusalText.literalPack.fix
					}
				]
	})

/**
 * What a literal's layout fault is, in words: no array of its layout, an element spelled otherwise, indexes out of
 * order, an index not followed by its successor, or an index or a payload code past what its comment states.
 */
const layoutFaultText = (
	fn: string,
	fault: Extract<PackFault, { readonly kind: "layout" }>["fault"]
): string => {
	switch (fault.kind) {
		case "array":
			return `the literal of ${fn} is no array of its elements in braces, each after a comma, a cells literal's the sentinel -1 then each index and its successor, a payloads literal's -1 then each payload code followed by -1`
		case "element":
			return `the literal of ${fn} holds an element at entry ${fault.at} that is no decimal numeral of no sign and no leading 0, or, at an odd entry of a payloads literal, no -1`
		case "order":
			return `the literal of ${fn} holds an index at entry ${fault.at} no greater than the index before it`
		case "successor":
			return `the literal of ${fn} holds an element at entry ${fault.at} that is not the successor of the index before it`
		case "cell":
			return `the literal of ${fn} holds the index ${fault.cell} at entry ${fault.at}, past the cells its comment states`
		case "code":
			return `the literal of ${fn} holds the payload code ${fault.code} at entry ${fault.at}, past the payload codes its comment states`
	}
}

/** Where an edited literal parts from its reader's declared rows, in words (Parting): a cell, or past them, or none. */
const partingText = (parts: Parting<CellApart>): ReadonlyArray<string> => {
	switch (parts.kind) {
		case "unplanned":
		case "alike":
			return []
		case "past":
			return ["past every declared cell"]
		case "cell":
			return [`first at cell ${parts.cell}`]
	}
}

/** A relation's cell's key, in words (KeyAt). */
const keyText = (key: KeyAt): string => {
	switch (key.kind) {
		case "handles":
			return `key (${Arr.join(key.handles, ", ")})`
		case "unblocked":
			return "in no owner's block"
	}
}

/** Which owner function a reader is, in words (OwnerRole). */
const ownerText = (owns: OwnerRole, relation: string): string => {
	switch (owns.kind) {
		case "bases":
			return `the block bases of closed relation ${relation}`
		case "count":
			return `count ${owns.count + 1} of closed relation ${relation}`
	}
}

/**
 * A reader of an edited literal, in words (PackReader): the closed relation whose own constant or owner function reads
 * it, the first cell where the literal parts from that constant's declared rows and, for a relation's own, that cell's
 * key, each where it is known.
 */
const readerText = (reader: PackReader): string => {
	switch (reader.kind) {
		case "relation":
			return Arr.join(
				[
					`closed relation ${reader.relation}`,
					...partingText(reader.parts),
					...(reader.parts.kind === "cell" ? [keyText(reader.parts.key)] : [])
				],
				", "
			)
		case "owner":
			return Arr.join([ownerText(reader.owns, reader.relation), ...partingText(reader.parts)], ", ")
		case "unread":
			return Arr.join(partingText(reader.parts), ", ")
		case "unchecked":
			return ""
	}
}

/**
 * What a literal pack's fault is, in words: its form, its layout, or its content, with each constant that reads it and
 * the cell and key it parts at there.
 */
const packFaultText = (fault: PackFault): string => {
	switch (fault.kind) {
		case "form":
			return "a statement that begins as a literal pack's comment departs from its printed form"
		case "layout":
			return layoutFaultText(fault.function, fault.fault)
		case "rows":
			return `the comment of ${fault.function} states ${fault.stated} rows where its literal holds ${fault.held}`
		case "content": {
			const readers = Arr.filter(Arr.map(fault.readers, readerText), Str.isNonEmpty)
			return `the literal of ${fault.function} differs from its declared rows${Arr.isArrayNonEmpty(readers) ? `: ${Arr.join(readers, "; ")}` : ""}`
		}
	}
}

/**
 * The committed installations' files as `grizzle migrate` checks them before it connects, in the directory's order,
 * compiling nothing (checkTree, each literal pack held to the digest and the rows it states): each installation's
 * target as the one offline parse of its files proved it (adapter/migrate/input.ts committedTarget), which migrate
 * applies, or every finding `grizzle check` finds of the files themselves, since migrate applies the committed files as
 * they are, each tree read once (committed.ts committedInstallations) and parsed once: a fault of that parse is a
 * finding of its own (faultFinding), so a target is refused exactly where its findings are.
 */
export const checkFiles = (
	installations: ReadonlyArray<CommittedInstallation>,
	cwd: string
): Effect.Effect<
	ReadonlyArray<Result.Result<CommittedTarget, Arr.NonEmptyReadonlyArray<CheckFinding>>>,
	never,
	Path.Path
> =>
	Effect.forEach(
		installations,
		Effect.fnUntraced(function* (read) {
			const { installation, tree, committed } = read
			const paths = yield* Path.Path
			const path = pathIn(paths, cwd, installation)
			const target = committedTarget(targetOf(read))
			const checked = yield* checkTree(
				installation,
				tree,
				{ kind: "committed", committed },
				faultsOf(target),
				cwd
			)
			return Arr.match(
				[...checked.findings, ...packFindings(installation, checked.packs, statedPacks)],
				{
					onNonEmpty: Result.fail,
					onEmpty: () =>
						Result.mapError(target, (faults) =>
							Arr.map(faults, (fault) => faultFinding(installation, fault, path))
						)
				}
			)
		})
	)

/** The target a committed installation is migrated to: its snapshot, with every folder as its tree's read parsed it. */
export const targetOf = (read: CommittedInstallation): MigrationTarget => ({
	snapshot: read.committed.snapshot,
	folders: read.tree.folders
})
