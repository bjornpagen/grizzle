import { ChunkView, type TextChunks } from "@bjornpagen/grizzle-text/chunks"
import { Array as Arr, Brand, Record as Rec, Result, String as Str } from "effect"
import { toResult } from "#adapter/engine.ts"
import {
	type FileFault,
	InputRefused,
	type MetaFault,
	type MigrateError,
	stopped
} from "#adapter/migrate/errors.ts"
import type { MigrationText } from "#adapter/wire/batch.ts"
import type { CompileError } from "#compiler/plan/common.ts"
import {
	fillStatement,
	findMarkers,
	levelsRoot,
	isNoTransaction,
	compareOrdinals,
	decodeFlightsManifest,
	type FlightsManifest,
	leadingTokens,
	lossDecisions,
	lossText,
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
import type {
	FolderName,
	FolderOrdinal,
	InstallationNames,
	ReadMeta,
	RecordedStanding,
	Token,
	VariableStatement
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
 *   written is refused, as is each loss of stored data a drafted folder leaves undecided (lossDecisions).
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

/**
 * One declared schema to apply: the snapshot the application knows, every folder of its migrations directory, and its
 * flights (FlightsSource).
 */
export interface MigrationTarget {
	readonly snapshot: DeploySnapshot
	readonly folders: ReadonlyArray<FolderSource>
	readonly flights: FlightsSource
}

/**
 * A schema's flights as the command line read them (cli/files.ts flightFiles): none, where its directory holds no
 * flights directory, or its manifest's text and its install's.
 */
export type FlightsSource =
	| { readonly kind: "absent" }
	| { readonly kind: "present"; readonly manifest: TextChunks; readonly flights: TextChunks }

/**
 * A schema's flights as their parse proved them (flightsOf), their install's statements held as `S`: none, for a schema
 * whose directory holds no flights, as generate leaves one of no login, which no build calls; or its generation's.
 */
export type CommittedFlights<S> =
	| { readonly kind: "none" }
	| ({ readonly kind: "generation" } & FlightsOf<S>)

/**
 * A schema's generation of flights as its parse proved it: the manifest, of this grizzle's format, its snapshot the
 * target's and its digest of flights.sql the text's, and each statement of flights.sql, which migrate runs in the
 * transaction that installs the generation.
 */
export interface FlightsOf<S> {
	readonly manifest: FlightsManifest
	/** The manifest's text as generate wrote it, which the generation's row records. */
	readonly manifestText: string
	readonly statements: ReadonlyArray<S>
}

/** The folder and file a flight statement's fault names: the schema's flights directory and its install. */
const flightsPlace = { folder: "flights", file: "flights.sql" } as const

/**
 * A schema's flights parsed, offline (CommittedFlights): none where its directory holds none; else its manifest
 * decoded under this grizzle's format, refused where it is of another (`format`), where it names another snapshot than `snapshot` (`snapshot`) or another digest of flights.sql
 * than the text's (`digest`); each statement of flights.sql read for its variables (statementOf).
 */
const flightsOf = (
	source: FlightsSource,
	snapshot: DeploySnapshot
): Parsed<CommittedFlights<VariableStatement>> => {
	if (source.kind === "absent") {
		return Result.succeed({ kind: "none" })
	}
	const decoded = decodeFlightsManifest(source.manifest)
	if (!decoded.ok) {
		return refusedBy({ kind: "flights", problem: "format" })
	}
	const manifest = decoded.value
	const statements = gathered(
		Arr.map(splitStatements(new ChunkView(source.flights)), (statement, i) =>
			statementOf(flightsPlace.folder, flightsPlace.file, statement, i + 1)
		)
	)
	return Result.map(
		allOf({
			snapshot:
				manifest.fingerprint === snapshot.fingerprint
					? Result.void
					: refusedBy({ kind: "flights", problem: "snapshot" }),
			digest:
				manifest.flights === sha256ChunksHex(source.flights)
					? Result.void
					: refusedBy({ kind: "flights", problem: "digest" }),
			statements
		}),
		(proved): CommittedFlights<VariableStatement> => ({
			kind: "generation",
			manifest,
			manifestText: Arr.join(source.manifest, ""),
			statements: proved.statements
		})
	)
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

/** A committed file filled under an installation's names. */
export type ParsedFile = FileOf<MigrationText>
export type ParsedFolder = FolderOf<MigrationText>

/**
 * One schema's committed installation as its one offline parse proved it (committedTarget): its snapshot and every
 * folder, in ordinal order, which is the chain's order, each file's statements read for their variables, its digest, its
 * ordinal and its standing, with no fault of any. `grizzle check` reports that parse's faults, and `grizzle migrate`
 * and `grizzle drift` take only this, which binding to a connection fills (filledTarget): no command parses a committed
 * file twice, and none reaches a connection with a file the check would refuse.
 */
export type CommittedTarget = {
	readonly schema: string
	readonly snapshot: DeploySnapshot
	readonly folders: ReadonlyArray<FolderOf<VariableStatement>>
	readonly flights: CommittedFlights<VariableStatement>
} & Brand.Brand<"CommittedTarget">

/** The one door of CommittedTarget: committedTarget's parse. */
const committed = Brand.nominal<CommittedTarget>()

/** A committed installation filled under the names of the installation it binds to (filledTarget). */
export interface ParsedTarget {
	readonly schema: string
	readonly snapshot: DeploySnapshot
	/** In ordinal order, which is the chain's order. */
	readonly folders: ReadonlyArray<ParsedFolder>
	/** Its flights, each statement filled as a migration file's is. */
	readonly flights: CommittedFlights<MigrationText>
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

/** The schema a folder's meta.json must be the meta of: its declared root's name and its PostgreSQL schema. */
export interface MetaOwner {
	readonly schemaName: string
	readonly schema: string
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
	return read.schema === owner.schema && read.schemaName === owner.schemaName
		? Result.succeed(read)
		: Result.fail({
				kind: "foreignMeta",
				found: { schemaName: read.schemaName, schema: read.schema }
			})
}

/**
 * The PostgreSQL schema a target installs, its snapshot's root level's: what its apply lock is keyed by (apply.ts
 * applyLock), for every command that takes it, migrate's survey and uninstall's first step.
 */
export const targetSchema = (target: MigrationTarget): string =>
	levelsRoot(target.snapshot.levels).schema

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
	at: number
): Parsed<VariableStatement> => {
	const control = transactionControl(statement)
	const read = variablesOf(statement)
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
	file: SourceFile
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
				Arr.map(file.statements, (statement, i) => statementOf(folder, file.name, statement, i + 1))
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

/** Each loss a drafted folder's record holds that its files leave undecided, refused (lossDecisions); a custom
 * migration drafts nothing, so it records no decisions. */
const lossesOf = (
	folder: string,
	meta: ReadMeta,
	files: ReadonlyArray<SourceFile>
): Parsed<ReadonlyArray<void>> =>
	gathered(
		meta.kind === "drafted"
			? Arr.flatMap(lossDecisions(meta.record, files), (d): ReadonlyArray<Parsed<void>> =>
					d.kind === "unresolved"
						? [refusedBy({ kind: "loss", folder, file: d.file, loses: lossText(d.loss.loses) })]
						: []
				)
			: []
	)

/**
 * One folder of a schema `owner` parsed, offline, with every fault it has: its name (parseFolderName), given once
 * (`repeated` says it was given before); its meta.json this schema's (ownMeta); its files named once, meta.json not
 * among them, and in ordinal order (orderFolderFiles); each file's statements and lines (statementsOf); and, where its
 * meta.json is this schema's, each file's standing against it (standingOf) and each loss it leaves undecided
 * (lossesOf).
 */
const committedFolder = (
	owner: MetaOwner,
	source: FolderSource,
	repeated: boolean
): Parsed<FolderOf<VariableStatement>> => {
	const folder = source.name
	const parsedName = parseFolderName(folder)
	const meta = Result.mapError(ownMeta(source.meta, owner), (fault) =>
		Arr.of<FileFault>({ ...fault, folder, schemaName: owner.schemaName })
	)
	const fileNames = new Set(Arr.map(source.files, (f) => f.name))
	/** The folder's SQL files: meta.json among them is a fault of its own, never read as SQL. */
	const sqlFiles = Arr.filter(source.files, (f) => f.name !== metaFileName)
	const reads = Arr.map(sqlFiles, (file) => ({
		name: file.name,
		file,
		statements: statementsOf(folder, file),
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
				Result.map(
					allOf({
						standings: gathered(Arr.map(reads, (r) => r.standing)),
						losses: lossesOf(folder, m, sqlFiles)
					}),
					() => m
				)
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
 * A schema's committed folders, as the command line read them, parsed once, offline, under the schema `owner` their
 * meta.json must be the meta of, in ordinal order, which is the chain's order: each folder as committedFolder parses it, or
 * every fault of every folder. It is the one parse of committed files, which `grizzle check` reports every fault of
 * (cli/files-check.ts) and committedTarget proves a target by.
 */
export const committedFolders = (
	owner: MetaOwner,
	sources: ReadonlyArray<FolderSource>
): Parsed<ReadonlyArray<FolderOf<VariableStatement>>> => {
	const seen = new Set<string>()
	const folders: Array<Parsed<FolderOf<VariableStatement>>> = []
	for (const source of sources) {
		folders.push(committedFolder(owner, source, seen.has(source.name)))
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
	const schema = targetSchema(target)
	const owner: MetaOwner = { schemaName: levelsRoot(target.snapshot.levels).name, schema }
	return Result.map(
		allOf({
			folders: committedFolders(owner, target.folders),
			flights: flightsOf(target.flights, target.snapshot)
		}),
		({ folders, flights }) => committed({ schema, snapshot: target.snapshot, folders, flights })
	)
}

/** A schema's committed target (committedTarget), or its faults refused as the input `grizzle migrate` is given:
 * what a caller that hands migrate its own texts parses them by. */
export const committedInput = (
	target: MigrationTarget
): Result.Result<CommittedTarget, MigrateError<InputRefused>> =>
	Result.mapError(committedTarget(target), (faults) =>
		stopped(new InputRefused({ schema: targetSchema(target), faults }))
	)

/**
 * A committed target bound to the installation `installation` names: each statement's variables filled with what it
 * names them (fillStatement), the one fault binding finds, a role its role space names past PostgreSQL's longest
 * identifier, refused with every such statement.
 */
export const filledTarget = (
	target: CommittedTarget,
	installation: InstallationNames
): Result.Result<ParsedTarget, MigrateError<InputRefused>> => {
	const folders = gathered(
		Arr.map(target.folders, (folder) =>
			Result.map(
				gathered(
					Arr.map(folder.files, (file) =>
						Result.map(
							gathered(
								Arr.map(file.statements, (statement, i) => {
									const filled = fillStatement(statement, installation)
									return filled.ok
										? Result.succeed(reviewed(filled.value))
										: refusedBy({
												kind: "variable",
												folder: folder.name,
												file: file.name,
												statement: i + 1,
												fault: filled.error
											})
								})
							),
							(statements): ParsedFile => ({ ...file, statements })
						)
					)
				),
				(files): ParsedFolder => ({ ...folder, files })
			)
		)
	)
	const flights = gathered(
		Arr.map(
			target.flights.kind === "generation" ? target.flights.statements : [],
			(statement, i) => {
				const filled = fillStatement(statement, installation)
				return filled.ok
					? Result.succeed(reviewed(filled.value))
					: refusedBy({ kind: "variable", ...flightsPlace, statement: i + 1, fault: filled.error })
			}
		)
	)
	return Result.match(allOf({ folders, flights }), {
		onFailure: (faults) =>
			new InputRefused({ schema: target.schema, faults }).pipe(stopped, Result.fail),
		onSuccess: (filled) =>
			Result.succeed({
				schema: target.schema,
				snapshot: target.snapshot,
				folders: filled.folders,
				flights:
					target.flights.kind === "generation"
						? { ...target.flights, statements: filled.flights }
						: target.flights
			})
	})
}

/**
 * Statements grizzle printed for an installation, its roles named as a migration file names them (deploy/render
 * variables.ts), filled under `installation` as a committed file's are (filledTarget): what a retire sends of the
 * writer's grants it revokes. A statement that names a variable no installation fills is a defect of the printer, and a
 * role its role space names past PostgreSQL's longest identifier is refused as a committed statement's is.
 */
export const installationStatements = (
	schema: string,
	texts: ReadonlyArray<string>,
	installation: InstallationNames
): Result.Result<ReadonlyArray<MigrationText>, MigrateError<InputRefused>> =>
	Result.mapError(
		gathered(
			Arr.map(texts, (text, i) => {
				const read = variablesOf(text)
				if (!read.ok) {
					return refusedBy({
						kind: "variable",
						...flightsPlace,
						statement: i + 1,
						fault: read.error
					})
				}
				const filled = fillStatement(read.value, installation)
				return filled.ok
					? Result.succeed(reviewed(filled.value))
					: refusedBy({ kind: "variable", ...flightsPlace, statement: i + 1, fault: filled.error })
			})
		),
		(faults) => stopped(new InputRefused({ schema, faults }))
	)
