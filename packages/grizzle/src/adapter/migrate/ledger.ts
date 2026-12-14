import { Array as Arr, Result } from "effect"
import { toResult } from "#adapter/engine.ts"
import {
	LedgerDamaged,
	LedgerUncompiled,
	LedgerUnread,
	type MigrateError,
	stopped
} from "#adapter/migrate/errors.ts"
import type { ParsedFile, ParsedFolder } from "#adapter/migrate/input.ts"
import { apartRow } from "#adapter/migrate/session.ts"
import { type ApartAnswer, type BatchStatement, oneShotStatement } from "#adapter/wire/batch.ts"
import type { CatalogQuery } from "#adapter/wire/statement.ts"
import type { InstallationKey, OutputRows, OutputText, ParamText } from "#compiler/plan/common.ts"
import {
	C,
	countParam,
	emitCatalog,
	emptyFingerprint,
	type FolderStep,
	type FormerLedger,
	formerLedgerName,
	formerLedgerStatements,
	formerRunName,
	ledgerState,
	ledgerRunTableName,
	ledgerStatements,
	ledgerTableName,
	metaSource,
	metaTarget,
	rowText,
	SchemaFingerprint,
	textParam,
	internalsSchema
} from "#compiler/plan/migrate.ts"
import type {
	BoundSql,
	LedgerFileRow,
	LedgerFolderRow,
	LedgerState,
	LedgerStatements
} from "#compiler/plan/serve.ts"

const relations = C.from("pg_class", "c")
const namespaces = C.from("pg_namespace", "n")

/**
 * One row, the number of tables of the schema $1 named $2, the ledger's or the drift check's proofs': 0 before the
 * migration that creates it, else 1.
 */
export const tableExists: CatalogQuery<boolean> = {
	sql: emitCatalog(
		C.query(
			[C.asText(C.countStar)],
			[C.inNamespace(relations.item, namespaces, relations.col("relnamespace"))],
			[
				C.eq(namespaces.col("nspname"), C.param(1, "text")),
				C.eq(relations.col("relname"), C.param(2, "name")),
				C.eq(relations.col("relkind"), C.letter("r"))
			]
		)
	),
	what: "a table count of 0 or 1",
	row: ([count]) => (count === "1" ? true : count === "0" ? false : undefined)
}

/**
 * Reading and writing a schema's `__migrations` ledger from the apply runner.
 *
 * Bootstrap. Before its first migration a schema has no ledger, and the database holds the schema's empty snapshot,
 * whose fingerprint depends on the schema identifier alone (snapshot/read.ts emptyFingerprint). The
 * runner reads an absent ledger as exactly that state: no folder recorded, latest target the empty snapshot. The
 * first migration's Setup file creates the schema and then the ledger, so the first file's own row is inserted in
 * the transaction that created the table, after its statements, and a failure of that file rolls the schema and the
 * ledger back together, leaving the empty state to resume from. A folder whose first transaction cannot find the
 * ledger to record in (a custom migration applied before the schema exists) fails at its record with the ledger's
 * absence named, and its transaction rolls back.
 *
 * The statements are ledger/ledger.ts's, emitted like every other text: the rows of its folders and of its files, the
 * folder and file records, each a parameterized INSERT whose parameters are text, and a redraft's re-record, a
 * parameterized UPDATE.
 *
 * The ledger is read in two steps: whether its folders' table exists, a catalog read sent with the rest of its step
 * (ledgerExistsRead), then, only where the catalog holds it, its folders' and its files' rows (ledgerRowsRead), the two
 * tables the Setup of a schema's first migration creates in one transaction. No statement names a ledger the catalog
 * does not hold, so a schema's first migration meets no refusal of a missing relation (42P01, or 3F000 before the schema
 * exists) and its server logs none: an absent ledger is the catalog's answer (LedgerRead `absent`), never a refusal read
 * as one.
 */
export const statementsFor = (
	key: InstallationKey
): Result.Result<LedgerStatements, MigrateError<LedgerUncompiled>> =>
	Result.mapError(toResult(ledgerStatements(internalsSchema(key))), (error) =>
		stopped(new LedgerUncompiled({ key, error }))
	)

/**
 * A row of the folders' rows statement (LedgerStatements `folders`), converted: the ledger is grizzle's own tables,
 * written only by the apply runner's records, so each text is the one a record wrote and each integer PostgreSQL's
 * output of the one it wrote.
 */
const folderRowOf = (row: ReadonlyArray<OutputText>): LedgerFolderRow => ({
	folder: rowText(row, 0),
	source: SchemaFingerprint(rowText(row, 1)),
	target: SchemaFingerprint(rowText(row, 2)),
	files: Number(rowText(row, 3)),
	meta: rowText(row, 4),
	started: Number(rowText(row, 5))
})

/** A row of the files' rows statement (LedgerStatements `files`), converted as a folder's row is (folderRowOf). */
const fileRowOf = (row: ReadonlyArray<OutputText>): LedgerFileRow => ({
	folder: rowText(row, 0),
	ordinal: Number(rowText(row, 1)),
	file: rowText(row, 2),
	digest: rowText(row, 3)
})

/**
 * The ledger's state from its folders' and its files' rows exactly as the server sent them. The one reading of the
 * ledger's rows: the apply runner's and the drift check's (installedLedger). Rows that are damage no apply leaves
 * behind (ledgerState) are refused.
 */
const ledgerOfRows = (
	key: InstallationKey,
	folders: OutputRows,
	files: OutputRows
): Result.Result<LedgerState, LedgerDamaged> =>
	Result.mapError(
		toResult(
			ledgerState(Arr.map(folders, folderRowOf), Arr.map(files, fileRowOf), emptyFingerprint(key))
		),
		(error) => new LedgerDamaged({ key, error })
	)

/** The catalog read of whether an installation's ledger exists, its folders' table (see the header). */
export const ledgerExistsRead = (key: InstallationKey): BatchStatement =>
	oneShotStatement(tableExists.sql, [textParam(internalsSchema(key)), textParam(ledgerTableName)])

/**
 * The catalog read of whether the ledger of the installation rooted at `root` stands where the former layout `former`
 * laid it (FormerLedger): the one read of that layout, the survey's, which an installation crossed into this grizzle's
 * internals schema answers absent (apply.ts LedgerAt, the crossing's).
 */
export const formerLedgerRead = (root: string, former: FormerLedger): BatchStatement => {
	const name = formerLedgerName(root, former)
	return oneShotStatement(tableExists.sql, [textParam(name.schema), textParam(name.name)])
}

/** The catalog read of whether the ledger's run stands where the former layout `former` laid it (formerLedgerRead). */
export const formerRunRead = (root: string, former: FormerLedger): BatchStatement => {
	const name = formerRunName(root, former)
	return oneShotStatement(tableExists.sql, [textParam(name.schema), textParam(name.name)])
}

/** The ledger's statements where the former layout `former` holds it (formerLedgerRead): the reads of its rows, the
 * fence the crossing's first file takes before it carries them into the internals schema, and the records of a folder
 * before the crossing. */
export const formerStatementsFor = (
	key: InstallationKey,
	root: string,
	former: FormerLedger
): Result.Result<LedgerStatements, MigrateError<LedgerUncompiled>> =>
	Result.mapError(toResult(formerLedgerStatements(key, root, former)), (error) =>
		stopped(new LedgerUncompiled({ key, error }))
	)

/** The reads of an installation's ledger rows, its folders' then its files', sent only where its catalog read found the ledger
 * (see the header). */
export const ledgerRowsRead = (
	statements: LedgerStatements
): readonly [BatchStatement, BatchStatement] => [
	oneShotStatement(statements.folders.text, []),
	oneShotStatement(statements.files.text, [])
]

/**
 * An installation's ledger as the apply reads it: absent before the schema's first migration, the database holding the
 * schema's empty snapshot (snapshot/read.ts emptyFingerprint); or installed, with the state its rows record.
 */
export type LedgerRead =
	| { readonly kind: "absent" }
	| { readonly kind: "installed"; readonly state: LedgerState }

/** Whether an installation's ledger table exists, from its catalog read's answer (ledgerExistsRead). */
export const ledgerPresence = (
	key: InstallationKey,
	exists: ApartAnswer
): Result.Result<LedgerRead["kind"], LedgerUnread> =>
	Result.mapBoth(apartRow(tableExists, exists), {
		onFailure: (failure) => new LedgerUnread({ key, failure }),
		onSuccess: (present) => (present ? "installed" : "absent")
	})

/** An installed ledger from its rows reads' answers (ledgerRowsRead), its folders' and its files'; rows that are damage
 * are refused (ledgerOfRows). */
export const installedLedger = (
	key: InstallationKey,
	[folders, files]: readonly [ApartAnswer, ApartAnswer]
): Result.Result<LedgerRead, LedgerUnread | LedgerDamaged> =>
	Result.isFailure(folders)
		? Result.fail(new LedgerUnread({ key, failure: folders.failure }))
		: Result.isFailure(files)
			? Result.fail(new LedgerUnread({ key, failure: files.failure }))
			: Result.map(
					ledgerOfRows(key, folders.success.rows, files.success.rows),
					(state): LedgerRead => ({ kind: "installed", state })
				)

/** The state a ledger read records: its rows', or, absent, the schema's empty snapshot's, no folder recorded. */
export const ledgerStateOf = (key: InstallationKey, read: LedgerRead): LedgerState => {
	switch (read.kind) {
		case "absent":
			return { kind: "complete", latest: emptyFingerprint(key), complete: [] }
		case "installed":
			return read.state
	}
}

/** `statement` sent alone, bound to its parameters' values by name (deploy/ledger/ledger.ts BoundSql). */
const bound = <P extends string>(
	statement: BoundSql<P>,
	values: { readonly [K in P]: ParamText }
): BatchStatement => oneShotStatement(statement.text, statement.bind(values))

/** The folder's row, if absent (LedgerStatements `recordFolder`): its name, its fingerprints and file count as its
 * meta.json records them, the digest of its meta.json, and none of its files started, which the transaction that
 * enters or records a file of it then counts (entryRecord). */
export const folderRecord = (statements: LedgerStatements, folder: ParsedFolder): BatchStatement =>
	bound(statements.recordFolder, {
		folder: textParam(folder.name),
		source: textParam(metaSource(folder.meta)),
		target: textParam(metaTarget(folder.meta)),
		files: countParam(folder.files.length),
		meta: textParam(folder.metaDigest),
		started: countParam(0)
	})

/**
 * The folder's row as `file` of it enters (LedgerStatements `enterFile`), in the transaction that records the file, or
 * that enters a no-transaction file before its statements run alone: the target and the meta.json digest of the draft
 * that runs it, the folder's own, and the files that have started with it, those before it in their order and it.
 */
export const entryRecord = (
	statements: LedgerStatements,
	folder: ParsedFolder,
	file: ParsedFile
): BatchStatement =>
	bound(statements.enterFile, {
		folder: textParam(folder.name),
		target: textParam(metaTarget(folder.meta)),
		meta: textParam(folder.metaDigest),
		started: countParam(filesBefore(folder, file) + 1)
	})

/**
 * How many of `folder`'s files the ledger records before the runner runs `file`: the files before it in their order
 * (input.ts), since the runner records a folder's files in their order. A reviewer's file may skip ordinals
 * (`NN-<words>.sql`, render/folder.ts), so no ordinal counts them.
 */
export const filesBefore = (folder: ParsedFolder, file: ParsedFile): number =>
	Arr.filter(folder.files, (f) => f.ordinal < file.ordinal).length

/**
 * The ledger's run as a transaction recording a row of a folder leaves it, by the folder's step (compat.ts FolderStep),
 * before the head (LedgerStatements `extendRun`, `resetRun`): extended by the head it finds complete, the folder's
 * source, in its first transaction, where the folder is compatible; emptied where it is breaking.
 */
export const runRecord = (statements: LedgerStatements, step: FolderStep): BatchStatement => {
	switch (step.kind) {
		case "compatible":
			return oneShotStatement(statements.extendRun.text, [])
		case "breaking":
			return oneShotStatement(statements.resetRun.text, [])
	}
}

/** The catalog read of whether an installation's ledger's run exists (ledger/ledger.ts runTable): not before the migration
 * that creates it, in an installation an earlier grizzle made. */
export const runExistsRead = (key: InstallationKey): BatchStatement =>
	oneShotStatement(tableExists.sql, [
		textParam(internalsSchema(key)),
		textParam(ledgerRunTableName)
	])

/** Whether an installation's ledger's run exists, from its catalog read's answer (runExistsRead). */
export const runPresence = (
	key: InstallationKey,
	exists: ApartAnswer
): Result.Result<"absent" | "present", LedgerUnread> =>
	Result.mapBoth(apartRow(tableExists, exists), {
		onFailure: (failure) => new LedgerUnread({ key, failure }),
		onSuccess: (present) => (present ? "present" : "absent")
	})

/**
 * The ledger's head as a transaction recording a row of `folder` leaves it (LedgerStatements `recordHead`): the folder,
 * its target, `recorded`, how many of its files the ledger records once the transaction commits, and how many it
 * holds, so its folder is complete exactly when the ledger records every file of it, the rule the ledger's state reads
 * it by (ledgerState).
 */
export const headRecord = (
	statements: LedgerStatements,
	folder: ParsedFolder,
	recorded: number
): BatchStatement =>
	bound(statements.recordHead, {
		folder: textParam(folder.name),
		target: textParam(metaTarget(folder.meta)),
		recorded: countParam(recorded),
		files: countParam(folder.files.length)
	})

/** A file's transaction's advice set (LedgerStatements `advise`): the advice its statements next run under. */
export const adviceSet = (statements: LedgerStatements, advice: string): BatchStatement =>
	bound(statements.advise, { advice: textParam(advice) })

/** A file's row (LedgerStatements `recordFile`): its folder, its ordinal and name, and the digest of the applied text. */
export const fileRecord = (
	statements: LedgerStatements,
	folder: ParsedFolder,
	file: ParsedFile
): BatchStatement =>
	bound(statements.recordFile, {
		folder: textParam(folder.name),
		ordinal: countParam(file.ordinal),
		file: textParam(file.name),
		digest: textParam(file.digest)
	})
