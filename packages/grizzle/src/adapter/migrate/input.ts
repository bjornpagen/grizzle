import { ChunkView, type TextChunks } from "@bjornpagen/grizzle-text/chunks"
import { Array as Arr, Brand, Option, Record as Rec, Result, String as Str } from "effect"
import { toResult } from "#adapter/engine.ts"
import {
	type FileFault,
	InputRefused,
	type MetaFault,
	type MigrateError,
	stopped
} from "#adapter/migrate/errors.ts"
import type { MigrationText } from "#adapter/wire/batch.ts"
import type { CompileError, InstallationKey } from "#compiler/plan/common.ts"
import {
	fillStatement,
	findMarkers,
	isNoTransaction,
	compareOrdinals,
	leadingTokens,
	metaFileName,
	noTransactionMarker,
	orderFolderFiles,
	parseFolderName,
	readMeta,
	recordedStanding,
	sha256ChunksHex,
	splitStatements,
	textLines,
	variablesOf
} from "#compiler/plan/migrate.ts"
import {
	crossingMigrationName,
	databaseVariable,
	type FolderName,
	type FolderOrdinal,
	type FormerSpace,
	type InstallationNames,
	type ReadMeta,
	type RecordedStanding,
	type RoleNaming,
	type RoleSpace,
	type Token,
	type VariableStatement
} from "#compiler/plan/migration.ts"
import type { DeploySnapshot } from "#compiler/plan/serve.ts"

/**
 * What `grizzle migrate` is given, checked before it connects.
 *
 * The command line owns the filesystem: it reads `migrations/<schema>/snapshot.json`
 * and every folder `migrations/<schema>/<ordinal>_<name>/`, its meta.json and its `NN-<phase>.sql` files, and hands
 * them over as text. The runner applies exactly those texts: it never reads a file, and what it records
 * is the SHA-256 of the text it ran.
 *
 * Each declared schema's snapshot and folders are parsed once, offline, before anything connects (committedTarget),
 * every fault of every folder found at once, which `grizzle check` reports and `grizzle migrate` refuses alike:
 *
 * - each folder is named `<ordinal>_<words>` (render/folder.ts parseFolderName), names are distinct, and its meta.json reads as
 *   this schema's (readMeta); its files are `NN-<words>.sql`, one per ordinal, applied in ordinal
 *   order (orderFolderFiles);
 * - each file's statements are read with the drafted files' own splitter (render/markers.ts splitStatements), and a
 *   statement that controls the transaction (BEGIN, START TRANSACTION, COMMIT, END, ROLLBACK other than ROLLBACK TO,
 *   ABORT, PREPARE TRANSACTION) is refused: a file runs as one transaction, or each of its statements alone, and its
 *   ledger row is inserted inside its own transaction, which a file that commits
 *   or opens a transaction itself would break;
 * - each statement's variables are read (compiler/deploy/render/variables.ts variablesOf), and one whose name no
 *   installation fills is refused;
 * - each marker a reviewer has left to resolve is refused, and so is a no-transaction marker below a file's first line;
 * - each file's standing against its folder's meta.json is read (recordedStanding), and a file that cannot run as
 *   written is refused.
 *
 * Binding the parsed target to a connection only fills each variable with what its installation names it
 * (filledTarget), its one refusal a role its role space names past PostgreSQL's longest identifier: what is sent is the
 * filled statement, what the ledger records the digest of the file as written, the same in every installation.
 *
 * A folder as the command line read it: its texts.
 */
export interface FolderTexts {
	/** `<ordinal>_<name>`. */
	readonly name: string
	/** meta.json's text, as its chunks (grizzle-text TextChunks), as every text of the folder is held. */
	readonly metaText: TextChunks
	/** Every `NN-<phase>.sql` file of the folder; meta.json is metaText. */
	readonly files: ReadonlyArray<{ readonly name: string; readonly text: TextChunks }>
}

/** A file of a folder as it was read, its statements split once by the drafted files' own splitter, its text read
 * through a view of its chunks (grizzle-text ChunkView). */
export interface SourceFile {
	readonly name: string
	readonly text: TextChunks
	readonly statements: ReadonlyArray<string>
}

/**
 * A folder as `grizzle check` and migrate read it, parsed once where its texts are read (folderSource, which the
 * schema's directory's read runs on each folder: cli/files.ts readSchemaTree): its name, its meta.json as readMeta reads
 * it, or the reason it does not, the SHA-256 of that text, which the ledger records, and each file's statements. The
 * check's findings, the chain's walk and the apply read these, and none reads a text again.
 */
export interface FolderSource {
	readonly name: string
	readonly meta: Result.Result<ReadMeta, CompileError>
	readonly metaDigest: string
	readonly files: ReadonlyArray<SourceFile>
}

/** A folder's texts, parsed (FolderSource): the one parse of a folder, where its texts are read. */
export const folderSource = (folder: FolderTexts): FolderSource => ({
	name: folder.name,
	meta: toResult(readMeta(folder.metaText)),
	metaDigest: sha256ChunksHex(folder.metaText),
	files: Arr.map(folder.files, (f) => ({
		name: f.name,
		text: f.text,
		statements: splitStatements(new ChunkView(f.text))
	}))
})

/** One declared schema to apply: the snapshot the application knows and every folder of its migrations directory. */
export interface MigrationTarget {
	readonly snapshot: DeploySnapshot
	readonly folders: ReadonlyArray<FolderSource>
}

/** A statement of a reviewed migration file: the one door of MigrationText (wire/batch.ts). */
const reviewed = Brand.nominal<MigrationText>()

/**
 * A file of a committed folder as its parse proved it, its statements held as `S`: read for their variables before any
 * installation fills them (VariableStatement, CommittedTarget), or filled under one (MigrationText, ParsedFile).
 */
export interface FileOf<S> {
	readonly name: string
	readonly ordinal: number
	readonly text: TextChunks
	/** SHA-256 of the text, which the ledger records. */
	readonly digest: string
	/** The file's statements, each as reviewed: the one SQL grizzle sends that its printer did not print. */
	readonly statements: ReadonlyArray<S>
	/** How it stands against its folder's meta.json (deploy/render/folder.ts RecordedStanding), read once of the
	 * statements its folder's parse split and of its first line (recordedStanding): how it runs, in one transaction or
	 * each statement alone, as its first line says and its draft's mode, where its record stands in it; who wrote each
	 * statement, and so the bracket a person's runs in; the plan advice its transaction runs under, statement by
	 * statement, its data steps' plans joined over each recorded statement, none over a reviewer's between them, none at
	 * all for a file of no data step, one whose recorded statements no longer all stand, and a custom migration's; and
	 * its lock demand as the record counts it, where the record holds the file as written. */
	readonly standing: RecordedStanding
}

/** A committed folder as its parse proved it, its files' statements held as `S` (FileOf). */
export interface FolderOf<S> {
	readonly name: FolderName
	readonly ordinal: FolderOrdinal
	readonly meta: ReadMeta
	readonly metaDigest: string
	/** In ordinal order. */
	readonly files: ReadonlyArray<FileOf<S>>
}

/**
 * A committed statement filled under an installation's names: one migrate `send`s, or a move of a role onto the name
 * it already holds in the connection's role space (`same`), which a crossing states for every role it keeps
 * (deploy/render/generate.ts RoleCrossing `stays`) and which sends nothing, since PostgreSQL refuses a role renamed
 * onto its own name. Each keeps its filled text, which the ledger's and the compatibility readers read as the file
 * states it.
 */
export type FilledStatement =
	| { readonly kind: "send"; readonly text: MigrationText }
	| { readonly kind: "same"; readonly text: MigrationText }

/** A committed file filled under an installation's names. */
export type ParsedFile = FileOf<FilledStatement>
export type ParsedFolder = FolderOf<FilledStatement>

/** Each statement's filled text, sent or not, as the ledger's and the compatibility readers read a file. */
export const filledTexts = (file: ParsedFile): ReadonlyArray<MigrationText> =>
	Arr.map(file.statements, (s) => s.text)

/** A file as the ledger's and the compatibility readers read it: its name and each statement's filled text. */
export const stepFile = (file: ParsedFile): { readonly name: string; readonly statements: ReadonlyArray<string> } => ({
	name: file.name,
	statements: filledTexts(file)
})

/**
 * One schema's committed installation as its one offline parse proved it (committedTarget): its snapshot and every
 * folder, in ordinal order, which is the chain's order, each file's statements read for their variables, its digest, its
 * ordinal and its standing, with no fault of any. `grizzle check` reports that parse's faults, and `grizzle migrate`
 * and `grizzle drift` take only this, which binding to a connection fills (filledTarget): no command parses a committed
 * file twice, and none reaches a connection with a file the check would refuse.
 */
export type CommittedTarget = {
	readonly key: InstallationKey
	readonly snapshot: DeploySnapshot
	readonly folders: ReadonlyArray<FolderOf<VariableStatement>>
	/** Where the installation's crossing to keys stands in its history (CrossingAt). */
	readonly crossing: CrossingAt
} & Brand.Brand<"CommittedTarget">

/**
 * Where a history's crossing to keys stands: `none`, a history whose every folder names its roles by the key; or `at`,
 * the ordinal of the folder named `crossing` whose statements move the installation's roles (renamedRoleLead), every
 * folder before it naming its roles as a grizzle before keys did, in the role space the database held them in then.
 */
export type CrossingAt =
	| { readonly kind: "none" }
	| { readonly kind: "at"; readonly ordinal: FolderOrdinal; readonly leads: Arr.NonEmptyReadonlyArray<string> }

/** The one door of CommittedTarget: committedTarget's parse. */
const committed = Brand.nominal<CommittedTarget>()

/**
 * A committed folder as binding left it (filledTarget): `filled`, every statement filled under the installation's names
 * and, a former role's, under the space a crossing bound (FormerSpace); or `former`, a folder that names a role as a
 * grizzle before keys named it where no crossing bound the space those roles stand under, its statements as read
 * (VariableStatement): the database holds none of its former roles, so it ran before the crossing renamed them, and its
 * files stand for their digests alone; a plan that would run it is refused (plan.ts planApply) with `faults`, each
 * statement naming a former role.
 */
export type TargetFolder =
	| (ParsedFolder & { readonly fill: "filled" })
	| (FolderOf<VariableStatement> & {
			readonly fill: "former"
			readonly faults: Arr.NonEmptyReadonlyArray<FileFault>
	  })

/** A committed installation filled under the names of the installation it binds to (filledTarget). */
export interface ParsedTarget {
	readonly key: InstallationKey
	readonly snapshot: DeploySnapshot
	/** In ordinal order, which is the chain's order. */
	readonly folders: ReadonlyArray<TargetFolder>
}

/** The ASCII upper-cased text of the token at `at` of `tokens` when it is a word, or undefined past them or for another. */
const wordAt = (tokens: ReadonlyArray<Token>, at: number): string | undefined => {
	const t = tokens[at]
	return t?.kind === "word" ? t.upper : undefined
}

/** What a statement whose first word may control a transaction answers, given the tokens after that word, two at most. */
type Control = (after: ReadonlyArray<Token>) => string | undefined
const always =
	(command: string): Control =>
	() =>
		command

const transactionControls: ReadonlyMap<string, Control> = new Map<string, Control>([
	["BEGIN", always("BEGIN")],
	["START", always("START")],
	["COMMIT", always("COMMIT")],
	["END", always("END")],
	["ABORT", always("ABORT")],
	[
		"ROLLBACK",
		(after) => {
			const next = wordAt(after, 0) === "WORK" || wordAt(after, 0) === "TRANSACTION" ? 1 : 0
			return wordAt(after, next) === "TO" ? undefined : "ROLLBACK"
		}
	],
	[
		"PREPARE",
		(after) => {
			const third = after[1]
			const namesStatement =
				wordAt(after, 1) === "AS" || (third?.kind === "punct" && third.text === "(")
			return wordAt(after, 0) === "TRANSACTION" && !namesStatement
				? "PREPARE TRANSACTION"
				: undefined
		}
	]
])

/**
 * The tokens a statement's head holds that decide whether it controls a transaction: its verb and the two after it.
 *
 * @formatConstant gram.y's TransactionStmt read by its first three tokens: the verb, then WORK, TRANSACTION or TO
 */
const transactionHead = 3

/**
 * The transaction-control command a statement is, or undefined. It is read as PostgreSQL's grammar (gram.y
 * TransactionStmt and TransactionStmtLegacy) reads the statement's first tokens, as its scanner reads them
 * (sql/lexer.ts), past whitespace and comments:
 * - BEGIN, START, COMMIT, END and ABORT always control a transaction, COMMIT PREPARED another one's;
 * - ROLLBACK does, unless TO follows it after an optional WORK or TRANSACTION: ROLLBACK [WORK | TRANSACTION] TO
 *   [SAVEPOINT] name rolls back to a savepoint;
 * - PREPARE TRANSACTION does, unless AS or a parenthesis follows: PREPARE name [(types)] AS makes a server statement, whose
 *   name may be `transaction`;
 * - SAVEPOINT and RELEASE [SAVEPOINT] name a savepoint, and no other statement controls a transaction.
 * A word is a whole identifier, so `begin1` is no BEGIN.
 */
export const transactionControl = (statement: string): string | undefined => {
	const head = leadingTokens(statement, transactionHead)
	const verb = wordAt(head, 0)
	return verb === undefined ? undefined : transactionControls.get(verb)?.(head.slice(1))
}

/** The installation a folder's meta.json must be the meta of: its key, which meta.json records as `schema`. */
export interface MetaOwner {
	/** The key of the installation the folder is read under (meta.json `schema`). */
	readonly key: InstallationKey
}

/**
 * A folder's meta.json as readMeta read it, judged for the schema `owner` it is read under: its meta, or the fault it is
 * (MetaFault), a refusal at its format kept apart from one that does not read. It is the one judge of a meta.json,
 * which generate's chain (cli/committed.ts committedChain) and the offline parse of committed files that `grizzle
 * check` reports and migrate applies (committedFolders) apply alike, so a meta.json is the same fault to each.
 */
export const ownMeta = (
	meta: Result.Result<ReadMeta, CompileError>,
	owner: MetaOwner
): Result.Result<ReadMeta, MetaFault> => {
	if (Result.isFailure(meta)) {
		const reason = meta.failure.reason
		return Result.fail(
			reason._tag === "ArtifactFormat"
				? { kind: "metaFormat", recorded: reason.recorded, expected: reason.expected }
				: { kind: "unreadableMeta", error: meta.failure }
		)
	}
	const read = meta.success
	return read.schema === owner.key
		? Result.succeed(read)
		: Result.fail({
				kind: "foreignMeta",
				found: { schemaName: read.schemaName, schema: read.schema }
			})
}

/**
 * The key of the installation a target migrates, its snapshot's: what its apply lock and its internals schema are named
 * by (apply.ts applyLock), for every command that takes it, migrate's survey and uninstall's first step.
 */
export const targetKey = (target: MigrationTarget): InstallationKey => target.snapshot.key

/** A piece of a committed folder's parse, or every fault it has. */
type Parsed<A> = Result.Result<A, Arr.NonEmptyReadonlyArray<FileFault>>

/** Every fault of `pieces`. */
const faultsOf = (pieces: Iterable<Parsed<unknown>>): ReadonlyArray<FileFault> =>
	Arr.flatten(Arr.getFailures(pieces))

/** Every value of `pieces`, or every fault among them: a fault of any is refused with the faults of all. */
const gathered = <A>(pieces: ReadonlyArray<Parsed<A>>): Parsed<ReadonlyArray<A>> =>
	Arr.match(faultsOf(pieces), {
		onEmpty: () => Result.succeed(Arr.getSuccesses(pieces)),
		onNonEmpty: Result.fail
	})

/** The value of each of `pieces`, by its key, or every fault among them. */
const allOf = <P extends Readonly<Record<string, Parsed<unknown>>>>(pieces: P) =>
	Arr.match(faultsOf(Rec.values(pieces)), {
		onEmpty: () => Result.all(pieces),
		onNonEmpty: (faults) => Result.fail(faults)
	})

/** `fault` refused alone. */
const refusedBy = (fault: FileFault): Parsed<never> => Result.fail(Arr.of(fault))

/** A file's statement read for its variables (variablesOf), refused where it controls the transaction or names a
 * variable no installation fills, with each of the two faults it has. */
const statementOf = (
	folder: string,
	file: string,
	statement: string,
	at: number,
	naming: RoleNaming
): Parsed<VariableStatement> => {
	const control = transactionControl(statement)
	const read = variablesOf(statement, naming)
	return Result.map(
		allOf({
			control:
				control === undefined
					? Result.void
					: refusedBy({ kind: "transactionControl", folder, file, statement: at, control }),
			read: read.ok
				? Result.succeed(read.value)
				: refusedBy({ kind: "variable", folder, file, statement: at, fault: read.error })
		}),
		(proved) => proved.read
	)
}

/**
 * A file's statements read for their variables, each refused at once (statementOf), and its lines: each marker a
 * reviewer has left to resolve, and a no-transaction marker below its first line, where it means nothing.
 */
const statementsOf = (
	folder: string,
	file: SourceFile,
	naming: RoleNaming
): Parsed<ReadonlyArray<VariableStatement>> => {
	const view = new ChunkView(file.text)
	const lines: Array<Parsed<void>> = Arr.map(findMarkers(view), (m) =>
		refusedBy({ kind: "marker", folder, file: file.name, marker: m.kind, line: m.line })
	)
	let line = 0
	for (const written of textLines(view)) {
		line += 1
		if (line > 1 && Str.trim(written) === noTransactionMarker) {
			lines.push(refusedBy({ kind: "misplacedNoTransaction", folder, file: file.name, line }))
		}
	}
	return Result.map(
		allOf({
			lines: gathered(lines),
			statements: gathered(
				Arr.map(file.statements, (statement, i) =>
					statementOf(folder, file.name, statement, i + 1, naming)
				)
			)
		}),
		(proved) => proved.statements
	)
}

/** A file's standing against its folder's meta, `meta` (recordedStanding), of the statements its folder's read split
 * and its first line, or the fault it is. */
const standingOf = (folder: string, file: SourceFile, meta: ReadMeta): Parsed<RecordedStanding> => {
	const standing = recordedStanding(
		meta,
		file.name,
		file.statements,
		isNoTransaction(new ChunkView(file.text)) ? "apart" : "transaction"
	)
	return standing.ok
		? Result.succeed(standing.value)
		: refusedBy({ ...standing.error, folder, file: file.name })
}

/**
 * One folder of a schema `owner` parsed, offline, with every fault it has: its name (parseFolderName), given once
 * (`repeated` says it was given before); its meta.json this schema's (ownMeta); its files named once, meta.json not
 * among them, and in ordinal order (orderFolderFiles); each file's statements and lines (statementsOf); and, where its
 * meta.json is this schema's, each file's standing against it (standingOf).
 */
const committedFolder = (
	owner: MetaOwner,
	source: FolderSource,
	repeated: boolean,
	naming: RoleNaming
): Parsed<FolderOf<VariableStatement>> => {
	const folder = source.name
	const parsedName = parseFolderName(folder)
	const meta = Result.mapError(ownMeta(source.meta, owner), (fault) =>
		Arr.of<FileFault>({ ...fault, folder })
	)
	const fileNames = new Set(Arr.map(source.files, (f) => f.name))
	/** The folder's SQL files: meta.json among them is a fault of its own, never read as SQL. */
	const sqlFiles = Arr.filter(source.files, (f) => f.name !== metaFileName)
	const reads = Arr.map(sqlFiles, (file) => ({
		name: file.name,
		file,
		statements: statementsOf(folder, file, naming),
		standing: Result.flatMap(meta, (m) => standingOf(folder, file, m))
	}))
	const ordered = orderFolderFiles(reads)
	return Result.flatMap(
		allOf({
			name:
				parsedName === undefined
					? refusedBy({ kind: "folderName", folder })
					: Result.succeed(parsedName),
			once: repeated ? refusedBy({ kind: "repeatedFolder", folder }) : Result.void,
			fileOnce:
				fileNames.size === source.files.length
					? Result.void
					: refusedBy({ kind: "repeatedFile", folder }),
			noMeta: fileNames.has(metaFileName)
				? refusedBy({ kind: "metaAmongFiles", folder })
				: Result.void,
			ordered: ordered.ok
				? Result.succeed(ordered.value)
				: refusedBy({ kind: "fileNames", folder, error: ordered.error }),
			recorded: Result.flatMap(meta, (m) =>
				Result.map(gathered(Arr.map(reads, (r) => r.standing)), () => m)
			),
			statements: gathered(Arr.map(reads, (r) => r.statements))
		}),
		(proved) =>
			Result.map(
				gathered(
					Arr.map(proved.ordered, ({ file: read, ordinal }) =>
						Result.map(
							allOf({ statements: read.statements, standing: read.standing }),
							({ statements, standing }): FileOf<VariableStatement> => ({
								name: read.name,
								ordinal,
								text: read.file.text,
								digest: sha256ChunksHex(read.file.text),
								statements,
								standing
							})
						)
					)
				),
				(files): FolderOf<VariableStatement> => ({
					name: proved.name.name,
					ordinal: proved.name.ordinal,
					meta: proved.recorded,
					metaDigest: source.metaDigest,
					files
				})
			)
	)
}

/**
 * The lead of the former role a statement renames, `ALTER ROLE :"<lead>__<name>" RENAME TO :"<stem>"`, as a crossing's
 * folder spells its renames in place (deploy/diff/renamed.ts, sql/print.ts): the lead a grizzle before keys gave its
 * roles, its installed level's schema; none for any other statement.
 */
const renamedRoleLead = (statement: string): ReadonlyArray<string> => {
	const t = leadingTokens(statement, 8)
	const word = (i: number, upper: string): boolean => {
		const at = t[i]
		return at?.kind === "word" && at.upper === upper
	}
	const colon = (i: number): boolean => {
		const at = t[i]
		return at?.kind === "punct" && at.text === ":"
	}
	const from = t[3]
	if (
		!(word(0, "ALTER") && word(1, "ROLE") && colon(2) && word(4, "RENAME") && word(5, "TO") && colon(6)) ||
		from?.kind !== "quotedIdent" ||
		t[7]?.kind !== "quotedIdent"
	) {
		return []
	}
	const [lead, ...rest] = Str.split(from.text, "__")
	return lead !== undefined && lead !== "" && Arr.isReadonlyArrayNonEmpty(rest) ? [lead] : []
}

/** Where the crossing to keys of the history `sources` stands (CrossingAt): its last folder named `crossing` that
 * moves roles, by the leads its own renames read (renamedRoleLead). */
const crossingAtOf = (sources: ReadonlyArray<FolderSource>): CrossingAt => {
	const crossings = Arr.flatMap(sources, (source): ReadonlyArray<CrossingAt> => {
		const parsed = parseFolderName(source.name)
		if (parsed === undefined || parsed.migration !== crossingMigrationName) {
			return []
		}
		const leads = Arr.dedupe(
			Arr.flatMap(source.files, (f) => Arr.flatMap(f.statements, renamedRoleLead))
		)
		return Arr.isReadonlyArrayNonEmpty(leads) ? [{ kind: "at", ordinal: parsed.ordinal, leads }] : []
	})
	return Arr.last(crossings).pipe(Option.getOrElse((): CrossingAt => ({ kind: "none" })))
}

/** Where the folder of ordinal `ordinal` stands against the crossing `crossing`: before it, the crossing itself, or
 * after it (or in a history of none). */
const placeOf = (crossing: CrossingAt, ordinal: FolderOrdinal): "before" | "crossing" | "after" => {
	if (crossing.kind === "none") {
		return "after"
	}
	const order = compareOrdinals(ordinal, crossing.ordinal)
	return order < 0 ? "before" : order === 0 ? "crossing" : "after"
}

/**
 * How a committed history names its roles, folder by folder (core/identity.ts RoleNaming), the one decision `grizzle
 * migrate` and `grizzle check` read committed statements by: `crossed`, a history at this grizzle's format, whose folders
 * up to and including its crossing to keys (CrossingAt) name their roles as a grizzle before keys did, under the leads
 * the crossing's own renames read, and every later folder, or every folder of a history with no crossing, by the key;
 * or `beforeKeys`, a history whose committed snapshot is still at a format before keys and so holds no crossing yet,
 * every folder of which names its roles under `leads`, the lead its record's installed level gave them (the lead the
 * crossing generate drafts reads too), never one read off the folders' text.
 */
export type HistoryNaming =
	| { readonly kind: "crossed"; readonly crossing: CrossingAt }
	| { readonly kind: "beforeKeys"; readonly leads: Arr.NonEmptyReadonlyArray<string> }

/** The naming of a history at this grizzle's format, by its folders (HistoryNaming `crossed`). */
export const historyNamingOf = (sources: ReadonlyArray<FolderSource>): HistoryNaming => ({
	kind: "crossed",
	crossing: crossingAtOf(sources)
})

/**
 * The naming of a history whose committed snapshot is at a format before keys (HistoryNaming `beforeKeys`), by its
 * record as crossed to this grizzle's (deploy/snapshot/read.ts crossSnapshot): every folder names its roles under the
 * record's installed level's schema, the last of its levels, the lead a grizzle before keys gave every role.
 */
export const beforeKeysNaming = (crossed: DeploySnapshot): HistoryNaming => ({
	kind: "beforeKeys",
	leads: [Arr.lastNonEmpty(crossed.levels).schema]
})

/** How the folder named `name` of a history of naming `naming` names its roles. */
const folderNaming =
	(naming: HistoryNaming) =>
	(name: string): RoleNaming => {
		if (naming.kind === "beforeKeys") {
			return { kind: "former", leads: naming.leads }
		}
		const { crossing } = naming
		const parsed = parseFolderName(name)
		return crossing.kind === "at" && parsed !== undefined && placeOf(crossing, parsed.ordinal) !== "after"
			? { kind: "former", leads: crossing.leads }
			: { kind: "keyed" }
	}

/**
 * A schema's committed folders, as the command line read them, parsed once, offline, under the schema `owner` their
 * meta.json must be the meta of and the history's naming `naming`, in ordinal order, which is the chain's order: each
 * folder as committedFolder parses it, or every fault of every folder. It is the one parse of committed files, which
 * `grizzle check` reports every fault of (cli/files-check.ts) and committedTarget proves a target by.
 */
export const committedFolders = (
	owner: MetaOwner,
	sources: ReadonlyArray<FolderSource>,
	naming: HistoryNaming
): Parsed<ReadonlyArray<FolderOf<VariableStatement>>> => {
	const seen = new Set<string>()
	const folders: Array<Parsed<FolderOf<VariableStatement>>> = []
	const namingOf = folderNaming(naming)
	for (const source of sources) {
		folders.push(committedFolder(owner, source, seen.has(source.name), namingOf(source.name)))
		seen.add(source.name)
	}
	return Result.map(gathered(folders), (parsed) =>
		[...parsed].sort((a, b) => compareOrdinals(a.ordinal, b.ordinal))
	)
}

/**
 * One schema's snapshot and folders parsed, offline (committedFolders, under the schema its snapshot's root declares):
 * its CommittedTarget, the one door of one, or every fault of its folders, which `grizzle check` reports.
 */
export const committedTarget = (
	target: MigrationTarget
): Result.Result<CommittedTarget, Arr.NonEmptyReadonlyArray<FileFault>> => {
	const key = targetKey(target)
	return Result.map(committedFolders({ key }, target.folders, historyNamingOf(target.folders)), (folders) =>
		committed({ key, snapshot: target.snapshot, folders, crossing: crossingAtOf(target.folders) })
	)
}

/** A schema's committed target (committedTarget), or its faults refused as the input `grizzle migrate` is given:
 * what a caller that hands migrate its own texts parses them by. */
export const committedInput = (
	target: MigrationTarget
): Result.Result<CommittedTarget, MigrateError<InputRefused>> =>
	Result.mapError(committedTarget(target), (faults) =>
		stopped(new InputRefused({ key: targetKey(target), faults }))
	)

/** A statement read for its variables (VariableStatement) as its file spells it: each variable as `:"<name>"` or
 * `:'<name>'`, every other character as written. */
export const writtenStatement = (read: VariableStatement): string =>
	Arr.join(
		Arr.map(read, (piece) => {
			if (piece.kind === "text") {
				return piece.text
			}
			const name = piece.variable.kind === "role" ? piece.variable.name : databaseVariable
			return piece.spelling === "identifier"
				? `:"${Str.replaceAll('"', '""')(name)}"`
				: `:'${name}'`
		}),
		""
	)

/** Whether a statement read for its variables is a move of a role, `ALTER ROLE :"<from>" RENAME TO :"<to>"`, as a
 * crossing states one (deploy/render/generate.ts crossedOf): its two role variables, `from` and `to`. */
const roleMoveOf = (
	read: VariableStatement
): ReadonlyArray<{ readonly from: VariableStatement[number]; readonly to: VariableStatement[number] }> => {
	const [head, from, middle, to, tail, ...rest] = read
	if (
		head === undefined ||
		from === undefined ||
		middle === undefined ||
		to === undefined ||
		tail === undefined ||
		rest.length > 0
	) {
		return []
	}
	const text = (piece: VariableStatement[number]): string =>
		piece.kind === "text" ? Str.toUpperCase(Str.trim(piece.text)) : "\u0000"
	return from.kind === "variable" &&
		from.variable.kind === "role" &&
		to.kind === "variable" &&
		to.variable.kind === "role" &&
		text(head) === "ALTER ROLE" &&
		text(middle) === "RENAME TO" &&
		text(tail) === ""
		? [{ from, to }]
		: []
}

/** Each role variable of a folder's statements, refused as one no installation fills where no crossing bound the space
 * its folder's roles stand under (formerUnbound), by its file and place. */
export const formerFaults = (folder: FolderOf<VariableStatement>): ReadonlyArray<FileFault> =>
	Arr.flatMap(folder.files, (file) =>
		Arr.flatMap(file.statements, (statement, i) =>
			Arr.flatMap(statement, (piece): ReadonlyArray<FileFault> =>
				piece.kind === "variable" && piece.variable.kind === "role"
					? [
							{
								kind: "variable",
								folder: folder.name,
								file: file.name,
								statement: i + 1,
								fault: { kind: "formerUnbound", name: piece.variable.name }
							}
						]
					: []
			)
		)
	)

/**
 * The former roles a crossing's moves read the database's role space by (roleMoveOf), what bindFormerRoles binds: the
 * `from` of each move that renames its role, whose name stands only where the crossing has not run; or, where every move
 * keeps its role's name (a crossing that only moves the installation to another role space), every move's `from`. A
 * move that keeps its name names a role that stands under the connection's space once the crossing ran, so binding by it
 * beside a renamed one would read a partial holding of an installation the crossing already carried.
 */
export const movedRoles = (target: CommittedTarget): ReadonlyArray<string> => {
	const moves = Arr.flatMap(target.folders, (folder) =>
		target.crossing.kind === "at" && placeOf(target.crossing, folder.ordinal) === "crossing"
			? Arr.flatMap(folder.files, (file) =>
					Arr.flatMap(file.statements, (statement) =>
						Arr.flatMap(roleMoveOf(statement), ({ from, to }) =>
							from.kind === "variable" &&
							from.variable.kind === "role" &&
							to.kind === "variable" &&
							to.variable.kind === "role"
								? [{ from: from.variable.name, to: to.variable.name }]
								: []
						)
					)
				)
			: []
	)
	const renaming = Arr.filter(moves, (m) => m.from !== m.to)
	return Arr.dedupe(Arr.map(Arr.isReadonlyArrayNonEmpty(renaming) ? renaming : moves, (m) => m.from))
}

/**
 * The statement `read` of a folder at `place` filled: a folder after the crossing under the connection's names; one
 * before it, every role in the former space `space`, where the database held its roles when it ran; the crossing
 * itself, its statements before its first role move like one before it, each move's `from` in the former space and its
 * `to` in the connection's (`same` where the two fill alike: the role already stands there), and every later statement
 * under the connection's names.
 */
export const filledAt = (
	read: VariableStatement,
	names: InstallationNames,
	space: RoleSpace,
	former: "former" | "connection"
): Result.Result<FilledStatement, FillFault> => {
	const bound: FormerSpace = { kind: "bound", space }
	const [move] = roleMoveOf(read)
	if (move === undefined) {
		const text = fillStatement(read, former === "former" ? { ...names, roles: space } : names, bound)
		return text.ok ? Result.succeed({ kind: "send", text: reviewed(text.value) }) : Result.fail(text.error)
	}
	const from = fillStatement([move.from], { ...names, roles: space }, bound)
	if (!from.ok) {
		return Result.fail(from.error)
	}
	const to = fillStatement([move.to], names, bound)
	if (!to.ok) {
		return Result.fail(to.error)
	}
	const text = fillStatement(
		Arr.map(read, (piece): VariableStatement[number] =>
			piece === move.from ? { kind: "text", text: from.value } : piece
		),
		names,
		bound
	)
	if (!text.ok) {
		return Result.fail(text.error)
	}
	return Result.succeed(
		from.value === to.value
			? { kind: "same", text: reviewed(text.value) }
			: { kind: "send", text: reviewed(text.value) }
	)
}

/** What filling a statement refuses (deploy/render/variables.ts fillStatement). */
type FillFault = Extract<Extract<FileFault, { readonly kind: "variable" }>["fault"], { readonly kind: "formerUnbound" | "roleTooLong" }>

/**
 * A committed target bound to the installation `installation` names: each statement's variables filled with what it
 * names them (filledAt), a folder at or before the crossing under the space `former` a crossing bound; such a folder
 * where none is bound kept as read (TargetFolder `former`); every other fault binding finds, a role its role space
 * names past PostgreSQL's longest identifier, refused with every such statement.
 */
export const filledTarget = (
	target: CommittedTarget,
	installation: InstallationNames,
	former: FormerSpace
): Result.Result<ParsedTarget, MigrateError<InputRefused>> => {
	const folders = gathered(
		Arr.map(target.folders, (folder): Parsed<TargetFolder> => {
			const place = placeOf(target.crossing, folder.ordinal)
			if (place !== "after" && former.kind === "unbound") {
				const unbound = formerFaults(folder)
				if (Arr.isReadonlyArrayNonEmpty(unbound)) {
					return Result.succeed({ ...folder, fill: "former", faults: unbound })
				}
			}
			const space = former.kind === "bound" ? former.space : installation.roles
			return Result.map(
				gathered(
					Arr.map(folder.files, (file) => {
						/** The crossing's statements before its first role move run in the former space. */
						const firstMove = Arr.findFirstIndex(file.statements, (st) => roleMoveOf(st).length > 0)
						return Result.map(
							gathered(
								Arr.map(file.statements, (statement, i): Parsed<FilledStatement> => {
									const where =
										place === "before" ||
										(place === "crossing" && Option.match(firstMove, { onNone: () => false, onSome: (at) => i < at }))
											? "former"
											: "connection"
									const refused = (fault: FillFault): Parsed<FilledStatement> =>
										refusedBy({
											kind: "variable",
											folder: folder.name,
											file: file.name,
											statement: i + 1,
											fault
										})
									if (place === "after") {
										const text = fillStatement(statement, installation, former)
										return text.ok
											? Result.succeed<FilledStatement>({ kind: "send", text: reviewed(text.value) })
											: refused(text.error)
									}
									return Result.match(filledAt(statement, installation, space, where), {
										onFailure: refused,
										onSuccess: (filled): Parsed<FilledStatement> => Result.succeed(filled)
									})
								})
							),
							(statements): ParsedFile => ({ ...file, statements })
						)
					})
				),
				(files): TargetFolder => ({ ...folder, files, fill: "filled" })
			)
		})
	)
	return Result.match(folders, {
		onFailure: (faults) => new InputRefused({ key: target.key, faults }).pipe(stopped, Result.fail),
		onSuccess: (filled) =>
			Result.succeed({ key: target.key, snapshot: target.snapshot, folders: filled })
	})
}
