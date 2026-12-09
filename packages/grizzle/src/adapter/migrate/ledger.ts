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
import type { OutputRows, OutputText, ParamText } from "#compiler/plan/common.ts"
import {
	C,
	countParam,
	emitCatalog,
	emptyFingerprint,
	ledgerState,
	ledgerStatements,
	ledgerTableName,
	metaSource,
	metaTarget,
	rowText,
	SchemaFingerprint,
	textParam
} from "#compiler/plan/migrate.ts"
import type { Redraft } from "#compiler/plan/migration.ts"
import type {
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
			C.and([
				C.eq(namespaces.col("nspname"), C.param(1, "text")),
				C.eq(relations.col("relname"), C.param(2, "name")),
				C.eq(relations.col("relkind"), C.letter("r"))
			])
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
export const statementsFor = (schema: string): Result.Result<LedgerStatements, MigrateError> =>
	Result.mapError(toResult(ledgerStatements(schema)), (error) =>
		stopped(new LedgerUncompiled({ schema, error }))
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
	meta: rowText(row, 4)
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
	schema: string,
	folders: OutputRows,
	files: OutputRows
): Result.Result<LedgerState, LedgerDamaged> =>
	Result.mapError(
		toResult(
			ledgerState(
				Arr.map(folders, folderRowOf),
				Arr.map(files, fileRowOf),
				emptyFingerprint(schema)
			)
		),
		(error) => new LedgerDamaged({ schema, error })
	)

/** The catalog read of whether a schema's ledger exists, its folders' table (see the header). */
export const ledgerExistsRead = (schema: string): BatchStatement =>
	oneShotStatement(tableExists.sql, [textParam(schema), textParam(ledgerTableName)])

/** The reads of a schema's ledger rows, its folders' then its files', sent only where its catalog read found the ledger
 * (see the header). */
export const ledgerRowsRead = (
	statements: LedgerStatements
): readonly [BatchStatement, BatchStatement] => [
	oneShotStatement(statements.folders.text, []),
	oneShotStatement(statements.files.text, [])
]

/**
 * A schema's ledger as the apply reads it: absent before the schema's first migration, the database holding the
 * schema's empty snapshot (snapshot/read.ts emptyFingerprint); or installed, with the state its rows record.
 */
export type LedgerRead =
	| { readonly kind: "absent" }
	| { readonly kind: "installed"; readonly state: LedgerState }

/** Whether a schema's ledger table exists, from its catalog read's answer (ledgerExistsRead). */
export const ledgerPresence = (
	schema: string,
	exists: ApartAnswer
): Result.Result<LedgerRead["kind"], LedgerUnread> =>
	Result.mapBoth(apartRow(tableExists, exists), {
		onFailure: (failure) => new LedgerUnread({ schema, failure }),
		onSuccess: (present) => (present ? "installed" : "absent")
	})

/** An installed ledger from its rows reads' answers (ledgerRowsRead), its folders' and its files'; rows that are damage
 * are refused (ledgerOfRows). */
export const installedLedger = (
	schema: string,
	[folders, files]: readonly [ApartAnswer, ApartAnswer]
): Result.Result<LedgerRead, LedgerUnread | LedgerDamaged> =>
	Result.isFailure(folders)
		? Result.fail(new LedgerUnread({ schema, failure: folders.failure }))
		: Result.isFailure(files)
			? Result.fail(new LedgerUnread({ schema, failure: files.failure }))
			: Result.map(
					ledgerOfRows(schema, folders.success.rows, files.success.rows),
					(state): LedgerRead => ({ kind: "installed", state })
				)

/** The state a ledger read records: its rows', or, absent, the schema's empty snapshot's, no folder recorded. */
export const ledgerStateOf = (schema: string, read: LedgerRead): LedgerState => {
	switch (read.kind) {
		case "absent":
			return { kind: "complete", latest: emptyFingerprint(schema), complete: [] }
		case "installed":
			return read.state
	}
}

/** The folder row, if absent: $1 folder, $2 source, $3 target, $4 files, $5 digest of meta.json. */
export const folderParams = (folder: ParsedFolder): ReadonlyArray<ParamText> => [
	textParam(folder.name),
	textParam(metaSource(folder.meta)),
	textParam(metaTarget(folder.meta)),
	countParam(folder.files.length),
	textParam(folder.metaDigest)
]

/**
 * A folder's row re-recorded under its redraft `record` (decide.ts Redraft): $1 folder, $2 the redraft's target, $3
 * the digest of its meta.json.
 */
export const redraftParams = (folder: ParsedFolder, record: Redraft): ReadonlyArray<ParamText> => [
	textParam(folder.name),
	textParam(record.target),
	textParam(record.meta)
]

/**
 * How many of `folder`'s files the ledger records before the runner runs `file`: the files before it in their order
 * (input.ts), since the runner records a folder's files in their order. A reviewer's file may skip ordinals
 * (`NN-<words>.sql`, render/folder.ts), so no ordinal counts them.
 */
export const filesBefore = (folder: ParsedFolder, file: ParsedFile): number =>
	Arr.filter(folder.files, (f) => f.ordinal < file.ordinal).length

/**
 * The ledger's head as a transaction recording a row of `folder` leaves it (LedgerStatements `recordHead`): $1 folder,
 * $2 its target, $3 `recorded`, how many of its files the ledger records once the transaction commits, and $4 how many
 * it holds, so its folder is complete exactly when the ledger records every file of it, the rule the ledger's state
 * reads it by (ledgerState).
 */
export const headParams = (folder: ParsedFolder, recorded: number): ReadonlyArray<ParamText> => [
	textParam(folder.name),
	textParam(metaTarget(folder.meta)),
	countParam(recorded),
	countParam(folder.files.length)
]

/** A file's transaction's advice set (LedgerStatements `advise`): $1 the advice its statements next run under. */
export const adviceParams = (advice: string): ReadonlyArray<ParamText> => [textParam(advice)]

/** A file's row: $1 folder, $2 ordinal, $3 file, $4 digest of the applied text. */
export const fileParams = (folder: ParsedFolder, file: ParsedFile): ReadonlyArray<ParamText> => [
	textParam(folder.name),
	countParam(file.ordinal),
	textParam(file.name),
	textParam(file.digest)
]
