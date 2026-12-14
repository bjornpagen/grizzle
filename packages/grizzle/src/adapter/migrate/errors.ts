import { isAsciiDigits } from "@bjornpagen/grizzle-text/text"
import { Array as Arr, Data, Formatter, Option, type Redacted, String as Str } from "effect"
import type { DriftMismatch } from "#adapter/admission/drift.ts"
import type { StoredSetting } from "#adapter/admission/roles.ts"
import type { AdviceUnloaded } from "#adapter/errors/execution.ts"
import type {
	BeginRefused,
	CatalogRowRefused,
	CommitLost,
	ConnectionLost,
	ConnectRefusal,
	DriverFailure,
	InputTooLarge,
	RollbackRefused,
	ServerError,
	StatementTooLarge,
	UnreadableAnswer
} from "#adapter/errors/failures.ts"
import {
	type LockTableSettings,
	lockTableFormula,
	lockTableText,
	maxConnectionsFor,
	maxLocksPerTransactionFor
} from "#adapter/migrate/locks.ts"
import type { OrphansFailure } from "#adapter/migrate/orphans.ts"
import type {
	DirectTlsTransport,
	UnixSocketTransport,
	WebSocketTransport
} from "#adapter/types/layer.ts"
import type {
	CompileError,
	InstallationKey,
	LawId,
	ObjectName,
	RecordedFormat,
	RoleSpace
} from "#compiler/plan/common.ts"
import {
	catalogDeparted,
	compileReasonText,
	formatRefusal,
	type HistoryFault,
	internalsSchema,
	quoteIdent,
	recordedFormatText,
	sqlstates
} from "#compiler/plan/migrate.ts"
import type {
	FileMode,
	FolderRefusal,
	findMarkers,
	VariableFault
} from "#compiler/plan/migration.ts"

/**
 * The failure of `grizzle migrate` and `grizzle drift`.
 *
 * The apply runner is not part of the library's public API: the command line drives it, so its failure is one internal
 * MigrateError the CLI reports, whose classified case is its `reason`: one of the classes here, each a
 * Data.TaggedError carrying exactly what happened and rendering its own `message`. What follows from a reason is a
 * getter of the error, never a stored field: the stage, the schema and the place in its migrations directory it
 * concerns, and what the server said. A failure underneath is grizzle's own classified failure (a connection attempt's
 * refusal, a ServerError, a lost connection, a CompileError), kept as it is, so no `cause` wraps a foreign value here.
 *
 * The stage says where the apply stopped and so what the database holds:
 *
 * - Before any statement of any folder ran: `connect`, `stack` (the server's max_stack_depth below the default the
 *   pattern limits were measured at), `blocks` (the server's block size other than the one grizzle's page bounds were
 *   derived from), `advice` (the session does not load pg_plan_advice, or the migration role's own
 *   session_preload_libraries leaves what the logins' sessions load unknown), `wal` (the server's wal_level minimal,
 *   which no live source decodes at),
 *   `owner`, `input`, `busy`, `ledger`, `edited`, `order` and `locks` (the server's lock table
 *   smaller than the apply's largest transaction as its folders state it). Nothing was written; the ledger and
 *   the catalog are as they were. `edited` is an applied
 *   file whose text is no longer the one its ledger row's digest records, or one deleted from or added to an applied
 *   folder: the database ran another text than the repository holds, so the repository must be restored.
 * - In a file: `statement` (one of its statements failed), `record` (its ledger row could not be written) or
 *   `commit` (its COMMIT was refused, or the connection was lost while it ran). A transactional file rolled back
 *   whole, and its ledger row with it; a no-transaction file stopped at its failing statement, and the statements
 *   before it stay applied. A rerun resumes at the failed file where its drafted statements, every one of it, make it
 *   safe to run again, and is refused at stage `order` (`personStoppedWithin`) where a person wrote any of it. Only a lost connection during COMMIT leaves the outcome unknown, and the ledger answers it: the file's
 *   row is inserted inside its own transaction, so the file committed exactly when its row exists.
 * - `grizzle roles` and `grizzle uninstall`: `uninstall`, the installation's roles or schemas could not be read, or
 *   uninstall's transaction that drops them was refused and rolled back whole, as PostgreSQL refuses DROP ROLE while
 *   anything of another database depends on a role (2BP01, its DETAIL naming the database). Nothing was dropped; roles
 *   writes nothing at all.
 * - A deployment's database (adapter/migrate/database.ts): `database`, the cluster's databases or roles unread, a
 *   database standing under another locale than grizzle assumes, or a CREATE DATABASE, a slot's drop or a DROP DATABASE
 *   refused, which made or dropped nothing; `orphans`, the database dropped and the drop of its installations' roles
 *   nothing depends on refused and rolled back, so they stand until the database is dropped again.
 * - Before any folder runs, after the survey: `adopt`, the roles of an installation the database holds no ledger of that
 *   stand with nothing depending on them, left by a dropped database, unread, or their drop refused and rolled back
 *   (adapter/migrate/orphans.ts). Nothing was written.
 * - Before any folder runs, after the survey: `credentials`, a login's sign-in the configuration's `signIn` could not
 *   give, or a server whose pg_stat_statements would record it (adapter/migrate/sign-in.ts). Nothing was written.
 * - After every folder applied: `signIn`, the logins' sign-in refused and rolled back, so every login signs in as it did
 *   before the apply;
 *   `replication`, a live source's decoder login left with no replication right, which the
 *   migration identity could not give it, before any drift check ran; `drift`, the drift check of the catalog against
 *   the target snapshot
 *   (adapter/admission/drift.ts; edits are allowed, drift is not), with every mismatch; `unchecked`, a drift check
 *   that reached no verdict, because the snapshot did not render, the ledger or the catalog could not be read, or the
 *   replay that builds the snapshot beside the schema was refused, and the check changed nothing: it rolled back;
 *   `proofs`, a drift check that found no drift whose proofs could not be recorded, the catalog the snapshot's; or
 *   `sizes`, the sizes of the relations counted empty not stated unknown after the check, the catalog the snapshot's.
 * - `grizzle vacuum-analyze`: `vacuumAnalyze`, a read of the installation's tables, a table's VACUUM or restatement,
 *   or the database's frozen horizon refused, every table before it vacuumed.
 * - `grizzle reindex`: `reindex`, a read of the installation's tables or a table's REINDEX refused, every table before
 *   it rebuilt.
 *
 * The stage says where the command stopped, and so, by the command that stopped there, what the database holds (the
 * outcome of cli/report.ts CommandRefused, by the stages of the reasons each command can raise); what the operator does
 * next follows from the reason itself (MigrateFix), since one stage stops for reasons whose fixes differ: a lost
 * connection and a damaged ledger both stop at `ledger`.
 */
type MigrateStage =
	| "connect"
	| "stack"
	| "blocks"
	| "advice"
	| "wal"
	| "owner"
	| "input"
	| "busy"
	| "ledger"
	| "edited"
	| "order"
	| "locks"
	| "statement"
	| "record"
	| "commit"
	| "credentials"
	| "signIn"
	| "replication"
	| "signal"
	| "drift"
	| "unchecked"
	| "proofs"
	| "sizes"
	| "vacuumAnalyze"
	| "reindex"
	| "uninstall"
	| "database"
	| "orphans"
	| "adopt"

/**
 * What the operator does about a reason, as the report's fix line says it (cli/refusals.ts migrateFix): a reason
 * the server's settings or a role's rights stop names them; one whose read or statement the server refused names what
 * that refusal asks (`read`, `statement`, `record`, `uninstall`); one whose session failed is run again once the server
 * answers (`connection`), or reported when grizzle could not read the answer (`answer`).
 */
export type MigrateFix =
	| "connect"
	| "stack"
	| "blocks"
	| "advice"
	| "wal"
	| "owner"
	| "input"
	| "busy"
	| "held"
	| "ledger"
	| "compile"
	| "edited"
	| "history"
	| "formerRoles"
	| "order"
	| "marker"
	| "locks"
	| "read"
	| "statement"
	| "drifted"
	| "sessionHeld"
	| "rows"
	| "inUse"
	| "record"
	| "noLedger"
	| "commit"
	| "connection"
	| "answer"
	| "credentials"
	| "unalterable"
	| "tracked"
	| "signIn"
	| "replication"
	| "signal"
	| "drift"
	| "unchecked"
	| "proofs"
	| "sizes"
	| "vacuumAnalyze"
	| "reindex"
	| "uninstall"
	| "uninstallRefused"
	| "database"
	| "unfit"
	| "orphans"
	| "adopt"

/** A statement apart's answer that is no row its query reads: the server's refusal, or a row the catalog cannot give. */
type RowFailure = ServerError | CatalogRowRefused

/**
 * A step that failed as a whole: the connection lost, the driver, the server's refusal of its transaction's BEGIN or
 * ROLLBACK, or an answer grizzle cannot read; or a step longer than one write carries, refused before any byte of it
 * was written.
 */
type FlightFailure =
	| ConnectionLost
	| DriverFailure
	| BeginRefused
	| RollbackRefused
	| UnreadableAnswer
	| InputTooLarge
	| StatementTooLarge

/** How a read fails: the server refused it, the session failed, or it answered what the read cannot. */
export type ReadFailure = RowFailure | FlightFailure

/**
 * How one statement fails: the server refused it, or refused it for want of shared memory in a migration's transaction
 * (LockTableExhausted), the session failed, it answered rows grizzle's SQL cannot deliver, the catalog answered what
 * the statement cannot, or the connection was lost after the COMMIT that ends it was sent (CommitLost), so whether it
 * committed is unknown.
 */
export type StatementFailure = ReadFailure | LockTableExhausted | CommitLost

const serverSaid = (e: ServerError): string =>
	`SQLSTATE ${e.sqlstate}${e.constraint._tag === "Named" ? ` (constraint ${e.constraint.name})` : ""}: ${e.message}`

/**
 * The server's lock table as its settings size it (adapter/migrate/locks.ts), read in the migration's session once the
 * refused transaction rolled back; or the read's own failure, when that session could not answer it.
 */
export type ServerLockTable =
	| { readonly kind: "read"; readonly settings: LockTableSettings }
	| { readonly kind: "unread"; readonly failure: ReadFailure }

/** The lock table's size, as a refusal states it. */
const serverLockTableText = (table: ServerLockTable): string => {
	switch (table.kind) {
		case "read":
			return lockTableText(table.settings)
		case "unread":
			return `${lockTableFormula} locks (its settings could not be read: ${failureText(table.failure)})`
	}
}

/**
 * A statement of a migration's transaction, a file's or the drift check's replay, the server refused for want of shared
 * memory (SQLSTATE 53200, its report kept): a transaction holds one lock per object it creates or alters until it ends,
 * and the server's lock table, `table`, is shared by every transaction at once and holds exactly what its settings size,
 * so a migration that creates more objects than it holds stops, and rolls back whole. The fix is the server's setting,
 * max_locks_per_transaction, which takes a restart; the migration's one transaction stays whole.
 */
export class LockTableExhausted extends Data.TaggedError("LockTableExhausted")<{
	readonly error: ServerError
	readonly table: ServerLockTable
}> {
	override get message(): string {
		return `the server ran out of shared memory for locks (${serverSaid(this.error)}): a migration's transaction holds one lock per object it creates or alters until it ends, and the server's lock table holds ${serverLockTableText(this.table)} for every transaction at once; raise max_locks_per_transaction (a server restart) until it holds more than the objects the migration creates, then run grizzle migrate again`
	}
}

/**
 * The transaction of an apply that holds the most locks, as its folders state them: a file's, by its folder's meta.json
 * (deploy/locks/demand.ts fileLockSets), or the drift check's replay of a schema's first migration, which replays every
 * object of its snapshot, none yet proven.
 */
export type LockedTransaction =
	| { readonly kind: "file"; readonly folder: string; readonly file: string }
	| { readonly kind: "replay" }

/**
 * The server's lock table, `table`, holds fewer objects locked at once than the apply's largest transaction, `at` of
 * `schema`, states it holds (`locks`), with the apply locks the session holds through every transaction (`held`, one
 * per schema): refused in the survey, before any statement of any folder ran, where the transaction would have run out
 * of the table and rolled back with 53200 (LockTableExhausted). The fix is the server's max_locks_per_transaction (a
 * restart), or its max_connections, each stated at the least that holds the transaction; other sessions' locks share
 * the table, and are not counted.
 */
export class LockTableShort extends Data.TaggedError("LockTableShort")<{
	readonly key: InstallationKey
	readonly at: LockedTransaction
	readonly locks: number
	readonly held: number
	readonly table: LockTableSettings
}> {
	override get message(): string {
		const total = this.locks + this.held
		const where =
			this.at.kind === "file"
				? `${this.at.folder}/${this.at.file}'s transaction holds ${this.locks} locks, as its meta.json states`
				: `the drift check of its first migration replays every object of the snapshot, ${this.locks} locks`
		return `the server's lock table holds ${lockTableText(this.table)} for every transaction at once, and in installation ${this.key} ${where}, ${total} with the ${this.held} apply lock${this.held === 1 ? "" : "s"} the session holds: set max_locks_per_transaction to ${maxLocksPerTransactionFor(total, this.table)} or more (a server restart), or max_connections to ${maxConnectionsFor(total, this.table)} or more, then run grizzle migrate again; nothing ran`
	}
}

/** A statement's failure, as a refusal's message states it after a colon. */
const failureText = (failure: StatementFailure): string => {
	switch (failure._tag) {
		case "ServerError":
			return serverSaid(failure)
		case "LockTableExhausted":
			return failure.message
		case "ConnectionLost":
			return `the connection was lost${failure.ended.by === "server" ? `: ${serverSaid(failure.ended.error)}` : ""}`
		case "BeginRefused":
			return `the server refused BEGIN: ${serverSaid(failure.failure)}`
		case "RollbackRefused":
			return `the server refused ROLLBACK: ${serverSaid(failure.failure)}`
		case "CommitLost":
			return failure.message
		case "CatalogRowRefused":
			return `the catalog's answer is not ${failure.what}`
		case "DriverFailure":
			return "the driver refused it"
		case "UnreadableAnswer":
			return "it answered rows grizzle cannot read"
		case "InputTooLarge":
		case "StatementTooLarge":
			return failure.message
	}
}

/**
 * What the server said of a failure: its refusal, of a statement or of a transaction's BEGIN or ROLLBACK, or the report
 * it ended the connection with (a FATAL or PANIC); nothing when no server answered, such as a lost connection.
 */
export type ServerReport =
	| { readonly by: "server"; readonly error: ServerError }
	| { readonly by: "none" }

const noServerReport: ServerReport = Object.freeze({ by: "none" })

/** What the server said refusing a session's startup, where it refused it (StartupRefused); nothing for any other refusal. */
const startupReport = (refusal: ConnectRefusal): ServerReport =>
	refusal._tag === "StartupRefused" ? { by: "server", error: refusal.error } : noServerReport

const serverReport = (failure: StatementFailure): ServerReport => {
	switch (failure._tag) {
		case "ServerError":
			return { by: "server", error: failure }
		case "LockTableExhausted":
			return { by: "server", error: failure.error }
		case "ConnectionLost":
			return failure.ended.by === "server" ? failure.ended : noServerReport
		case "BeginRefused":
		case "RollbackRefused":
			return { by: "server", error: failure.failure }
		case "CommitLost":
		case "CatalogRowRefused":
		case "DriverFailure":
		case "UnreadableAnswer":
		case "InputTooLarge":
		case "StatementTooLarge":
			return noServerReport
	}
}

/**
 * Where in a schema's migrations directory a failure is: the directory as a whole, one folder, one file of it, or one
 * statement (1-based) of that file.
 */
export type MigrationPlace =
	| { readonly kind: "directory" }
	| { readonly kind: "folder"; readonly folder: string }
	| { readonly kind: "file"; readonly folder: string; readonly file: string }
	| {
			readonly kind: "statement"
			readonly folder: string
			readonly file: string
			readonly statement: number
	  }

const directory: MigrationPlace = Object.freeze({ kind: "directory" })

/**
 * What a ledger write records: a folder's row alone (a folder without files, or a no-transaction file's folder before
 * its first statement), or a file's rows.
 */
export type RecordPlace =
	| { readonly kind: "folder"; readonly folder: string }
	| { readonly kind: "file"; readonly folder: string; readonly file: string }

const recordText = (at: RecordPlace): string =>
	at.kind === "folder" ? at.folder : `${at.folder}/${at.file}`

/**
 * An applied folder's file that no longer matches its ledger row: its text was edited after it ran, it was deleted,
 * or it was added to a folder every file of which had already run.
 */
export type AppliedEdit = {
	readonly folder: string
	readonly file: string
	readonly kind: "edited" | "missing" | "added"
}

/** What each applied edit says after its file's path, with its fix. */
export const appliedEditPhrase: Readonly<Record<AppliedEdit["kind"], string>> = {
	edited: "was edited after it was applied; restore it from git",
	missing: "was applied but is missing; restore it from git",
	added:
		"was added after its folder was applied; move it into a new migration (grizzle generate <config> --custom --name <name>)"
}

const fileOf = (first: { readonly folder: string; readonly file: string }): MigrationPlace => ({
	kind: "file",
	folder: first.folder,
	file: first.file
})

/**
 * The server a connection reaches for, as its transport names it: a network host and its port, the server's Unix
 * socket, in its directory and named by its port, or a WebSocket's URL.
 */
export type ConnectTarget =
	| Pick<DirectTlsTransport, "kind" | "host" | "port">
	| Pick<UnixSocketTransport, "kind" | "directory" | "port">
	| Pick<WebSocketTransport, "kind" | "url">

/** A connect target as a sentence names it: `host:port`, the Unix socket's file, or the WebSocket's URL. */
const targetText = (target: ConnectTarget): string => {
	switch (target.kind) {
		case "directTls":
			return `${target.host}:${target.port}`
		case "unixSocket":
			return `the Unix socket ${target.directory}/.s.PGSQL.${target.port}`
		case "webSocket":
			return `the WebSocket ${target.url}`
	}
}

/** The migration identity could not connect to `target` as `role`, for `refusal`; no schema is concerned yet. */
export class ConnectRefused extends Data.TaggedError("ConnectRefused")<{
	readonly role: string
	readonly target: ConnectTarget
	readonly refusal: ConnectRefusal
}> {
	override get message(): string {
		return `the migration identity ${this.role} could not connect to ${targetText(this.target)}: ${this.refusal.message}`
	}
}

/** The survey's second step, which reads what stands of each schema's ledger and proofs under its apply lock, failed whole. */
export class SurveyFailed extends Data.TaggedError("SurveyFailed")<{
	readonly failure: FlightFailure
}> {
	override get message(): string {
		return `what stands of the schemas' ledgers and proofs could not be read: ${failureText(this.failure)}`
	}
}

/**
 * The server's max_stack_depth, `observed` kilobytes as pg_settings reports it, is below `required`, the default the
 * limits grizzle holds every pattern to were measured at, so a domain's pattern could be refused as too complex.
 */
export class StackTooShallow extends Data.TaggedError("StackTooShallow")<{
	readonly observed: string
	readonly required: string
}> {
	override get message(): string {
		return `the server's max_stack_depth is ${this.observed} kB, below ${this.required}; a superuser raises it`
	}
}

/**
 * The server's block size, `observed` bytes as current_setting reports it, is not `required`, PostgreSQL's default,
 * which every bound grizzle holds a key, a row and an index entry to was derived from (core/page.ts blockSize), so the
 * server would refuse keys and rows grizzle admits, or admit what it refuses. A server's block size is fixed when it is
 * built.
 */
export class BlockSizeMismatched extends Data.TaggedError("BlockSizeMismatched")<{
	readonly observed: string
	readonly required: number
}> {
	override get message(): string {
		return `the server's block_size is ${this.observed} bytes, where every bound grizzle holds a key and a row to was derived from ${String(this.required)}, PostgreSQL's default`
	}
}

/**
 * The migration identity stores its own session_preload_libraries (ALTER ROLE ... SET, for every database or this one
 * alone), so the libraries its session loads say nothing of the logins' sessions, whose own settings the drift check
 * holds to the snapshot's, none of them this: grizzle cannot tell that every session it serves loads pg_plan_advice.
 * `settings` are the role's own, as pg_db_role_setting stores them.
 */
export class MigratorPreloads extends Data.TaggedError("MigratorPreloads")<{
	readonly settings: Arr.NonEmptyReadonlyArray<StoredSetting>
}> {
	override get message(): string {
		return `the migration role sets its own session_preload_libraries (${Arr.join(
			Arr.map(this.settings, (s) => `${s.scope} ${s.value}`),
			", "
		)}), so its session cannot tell whether the logins' sessions load pg_plan_advice: reset it on the role and load the library for the database or the server`
	}
}

/** The session's role could not be read, which concerns no schema. */
export class RoleUnread extends Data.TaggedError("RoleUnread")<{ readonly failure: RowFailure }> {
	override get message(): string {
		return `the session's role could not be read: ${failureText(this.failure)}`
	}
}

/** The installation's namespace could not be read: the cluster's roles, or the schemas of its database. */
export class NamespaceUnread extends Data.TaggedError("NamespaceUnread")<{
	readonly what: "roles" | "schemas" | "publications"
	readonly failure: RowFailure | FlightFailure
}> {
	override get message(): string {
		return `the installation's ${this.what} could not be read: ${failureText(this.failure)}`
	}
}

/**
 * The transaction that uninstalls the installation, its schemas, its roles and its slots, was refused and rolled back
 * whole: by PostgreSQL's DROP ROLE while a role holds a privilege or an object anywhere else (2BP01, whose DETAIL names
 * the database), by a slot's drop while a leader streams from it (55006), by the lock table exhausted (53200,
 * LockTableExhausted), or for any other failure of a statement of it. Nothing is dropped; the sessions it ended holding
 * a temporary object of one of its roles stay ended.
 */
export class UninstallRefused extends Data.TaggedError("UninstallRefused")<{
	readonly failure: StatementFailure
}> {
	override get message(): string {
		return `the uninstall was refused and rolled back, nothing dropped (the sessions it ended stay ended): ${failureText(this.failure)}`
	}
}

/**
 * The cluster's catalog of databases or roles could not be read on the maintenance database's session, while a
 * deployment's database was made, copied or dropped (adapter/migrate/database.ts). Nothing was made or dropped.
 */
export class DatabaseUnread extends Data.TaggedError("DatabaseUnread")<{
	readonly database: string
	readonly failure: ReadFailure
}> {
	override get message(): string {
		return `the cluster's databases or roles could not be read for database ${this.database}: ${failureText(this.failure)}`
	}
}

/** A database's locale: its provider's code in pg_database, its locale, none for libc, and its encoding. */
export interface DatabaseLocale {
	readonly provider: string
	readonly locale: string
	readonly encoding: string
}

/**
 * The deployment's database stands under `found`, another locale than `assumed`, the builtin provider's C.UTF-8 in
 * UTF-8, by which every installation's text orders and compares; ensureDatabase takes no such database.
 */
export class DatabaseUnfit extends Data.TaggedError("DatabaseUnfit")<{
	readonly database: string
	readonly found: DatabaseLocale
	readonly assumed: DatabaseLocale
}> {
	override get message(): string {
		const f = this.found
		return `database ${this.database} stands under locale provider ${f.provider}, locale ${f.locale === "" ? "(none)" : f.locale}, encoding ${f.encoding}; grizzle assumes the builtin provider's ${this.assumed.locale} in ${this.assumed.encoding}`
	}
}

/**
 * The server refused a statement of a deployment's database's lifecycle, each alone: its CREATE DATABASE from template0
 * (`create`) or as a copy of a template (`copy`), or its DROP DATABASE (`drop`): a database of that name standing
 * (42P04), a template another session is connected to (55006), a role without CREATEDB (42501). The statement made or
 * dropped nothing.
 */
/** A step of a database's lifecycle (adapter/migrate/database.ts), each one statement sent alone. */
export type DatabaseStep = "create" | "copy" | "preload" | "close" | "endSessions" | "drop"

/** What each database step does, as a refusal names it. */
const databaseStepText: Readonly<Record<DatabaseStep, string>> = {
	create: "creation",
	copy: "copy",
	preload: "preload of pg_plan_advice",
	close: "closing to new sessions",
	endSessions: "end of the sessions",
	drop: "drop"
}

export class DatabaseRefused extends Data.TaggedError("DatabaseRefused")<{
	readonly database: string
	readonly step: DatabaseStep
	readonly failure: StatementFailure
}> {
	override get message(): string {
		return `the ${databaseStepText[this.step]} of database ${this.database} was refused: ${failureText(this.failure)}`
	}
}

/**
 * The deployment's database is dropped, and the transaction that drops `roles`, its installations' roles no database
 * or shared object depends on any longer, was refused and rolled back: they stand, and dropping the database again
 * drops them.
 */
export class OrphansRefused extends Data.TaggedError("OrphansRefused")<{
	readonly database: string
	readonly roles: Arr.NonEmptyReadonlyArray<string>
	readonly failure: StatementFailure
}> {
	override get message(): string {
		return `database ${this.database} is dropped; the drop of its installations' roles ${Arr.join(this.roles, ", ")} was refused and rolled back: ${failureText(this.failure)}`
	}
}

/**
 * The orphaned roles of an installation the database holds no ledger of, roles its files create that stand in the
 * cluster with nothing depending on them (adapter/migrate/orphans.ts), could not be dropped before its first file: their
 * read failed, or the transaction that drops `roles` was refused and rolled back. Nothing ran.
 */
export class OrphansUnadopted extends Data.TaggedError("OrphansUnadopted")<{
	readonly orphans: OrphansFailure
}> {
	override get message(): string {
		const o = this.orphans
		return o.kind === "unread"
			? `the cluster's roles nothing depends on could not be read: ${failureText(o.failure)}`
			: `the drop of the installation's roles ${Arr.join(o.roles, ", ")}, which stand with nothing depending on them, was refused and rolled back: ${failureText(o.failure)}`
	}
}

/** The owner of the internals schema of the installation of key `key` could not be read. */
export class OwnerUnread extends Data.TaggedError("OwnerUnread")<{
	readonly key: InstallationKey
	readonly failure: RowFailure
}> {
	override get message(): string {
		return `the owner of ${internalsSchema(this.key)}, the internals schema of installation ${this.key}, could not be read: ${failureText(this.failure)}`
	}
}

/** The internals schema of the installation of key `key` is owned by `owner`, another role than `user`, the connecting one. */
export class OwnedByAnother extends Data.TaggedError("OwnedByAnother")<{
	readonly key: InstallationKey
	readonly owner: string
	readonly user: string
}> {
	override get message(): string {
		return `${internalsSchema(this.key)}, the internals schema of installation ${this.key}, is owned by ${this.owner}, not by the connecting role ${this.user}; migrations run as the installation's owner`
	}
}

/**
 * What a folder's meta.json is to the schema it is read under, when it is no meta of that schema's, as the one judge of
 * it says (input.ts ownMeta), which `grizzle check`, generate's chain and migrate's input all apply: it records another
 * format than this grizzle's, or none (`metaFormat`, core/format-version.ts formatOf), it does not read as a meta.json
 * grizzle wrote (`unreadableMeta`), or it is the meta of another schema, its declared root `found.schemaName` in the
 * PostgreSQL schema `found.schema` (`foreignMeta`).
 */
export type MetaFault =
	| { readonly kind: "metaFormat"; readonly recorded: RecordedFormat; readonly expected: string }
	| { readonly kind: "unreadableMeta"; readonly error: CompileError }
	| {
			readonly kind: "foreignMeta"
			readonly found: { readonly schemaName: string; readonly schema: string }
	  }

/** A meta.json's fault as a refusal states it after its folder's path and a `/` (MetaFault). */
export const metaFaultText = (fault: MetaFault, key: InstallationKey): string => {
	switch (fault.kind) {
		case "metaFormat":
			return `${formatRefusal.meta.problem}: ${recordedFormatText(fault.recorded, fault.expected)}`
		case "unreadableMeta":
			return `meta.json is malformed: ${compileReasonText(fault.error.reason)}`
		case "foreignMeta":
			return `meta.json belongs to installation ${fault.found.schema} (its root ${fault.found.schemaName}), not ${key}`
	}
}

/**
 * What a schema's input refuses, before anything is read (input.ts): its schema given twice, a folder's name, a folder
 * given twice, its meta.json no meta of this schema's (MetaFault), a file named twice or meta.json among its SQL files,
 * its files' names (`error`, render/folder.ts orderFolderFiles), a drafted file holding the place of a data step whose
 * drafted statements no longer all stand (render/folder.ts StandingFault `slotRewritten`), a drafted file whose first
 * line says it runs in another mode than its draft does (StandingFault `modeChanged`), a statement that controls the
 * transaction itself, a statement's variable no installation fills by its name, or, binding to a connection, whose role
 * its role space names past PostgreSQL's longest identifier (`variable`), a marker a reviewer has left to resolve
 * (`marker`, its line 1-based), a no-transaction marker below a file's first line, where it means nothing
 * (`misplacedNoTransaction`), or a loss of stored data a drafted folder leaves undecided, a schema's first migration
 * beside a schema the configuration no longer lists, its statement still commented (`loss`, what it loses as
 * deploy/render/folder.ts lossText says it).
 */
export type InputFault =
	| { readonly kind: "repeatedSchema" }
	| { readonly kind: "folderName"; readonly folder: string }
	| { readonly kind: "repeatedFolder"; readonly folder: string }
	| ({ readonly folder: string } & MetaFault)
	| { readonly kind: "repeatedFile"; readonly folder: string }
	| { readonly kind: "metaAmongFiles"; readonly folder: string }
	| { readonly kind: "fileNames"; readonly folder: string; readonly error: CompileError }
	| { readonly kind: "slotRewritten"; readonly folder: string; readonly file: string }
	| {
			readonly kind: "modeChanged"
			readonly folder: string
			readonly file: string
			readonly drafted: FileMode
	  }
	| {
			readonly kind: "transactionControl"
			readonly folder: string
			readonly file: string
			readonly statement: number
			readonly control: string
	  }
	| {
			readonly kind: "variable"
			readonly folder: string
			readonly file: string
			readonly statement: number
			readonly fault: VariableFault
	  }
	| {
			readonly kind: "marker"
			readonly folder: string
			readonly file: string
			readonly marker: ReturnType<typeof findMarkers>[number]["kind"]
			readonly line: number
	  }
	| {
			readonly kind: "misplacedNoTransaction"
			readonly folder: string
			readonly file: string
			readonly line: number
	  }

/** A fault of a schema's committed files, as their offline parse finds it (input.ts committedFolders): every fault of
 * its input but a schema given twice, which only a list of targets is. */
export type FileFault = Exclude<InputFault, { readonly kind: "repeatedSchema" }>

/** What a statement's variable that no installation fills is, as a refusal states it (deploy/render/variables.ts). */
export const variableFaultText = (fault: VariableFault): string => {
	switch (fault.kind) {
		case "unknownVariable":
			return `names the variable :${quoteIdent(fault.name)}, which is neither :"DBNAME" nor a role's name: its stem <key>__<name>, the name a rename sets it aside under, __aside_<digest>, the installation's decoder login's, __live_<digest>, or its function owner's, __owner_<digest>, each as an earlier grizzle spelled it too, with segments before its digest; write a slice with a space after its colon`
		case "formerUnbound":
			return `names the former role :${quoteIdent(fault.name)}, as the installation named its roles before it had a key, and no crossing bound the role space its former roles stand under`
		case "roleTooLong":
			return `names the role ${fault.name}, which the installation's role prefix makes ${fault.role}, past PostgreSQL's ${fault.limit} bytes`
	}
}

/** Where in a schema's migrations directory `fault` is: its folder, meta.json, file or statement, or the directory for
 * the schema given twice. */
const faultPlace = (fault: InputFault): MigrationPlace => {
	switch (fault.kind) {
		case "repeatedSchema":
			return directory
		case "folderName":
		case "repeatedFolder":
		case "repeatedFile":
		case "metaAmongFiles":
		case "fileNames":
			return { kind: "folder", folder: fault.folder }
		case "metaFormat":
		case "unreadableMeta":
		case "foreignMeta":
			return { kind: "file", folder: fault.folder, file: "meta.json" }
		case "slotRewritten":
		case "modeChanged":
		case "marker":
		case "misplacedNoTransaction":
			return { kind: "file", folder: fault.folder, file: fault.file }
		case "transactionControl":
		case "variable":
			return {
				kind: "statement",
				folder: fault.folder,
				file: fault.file,
				statement: fault.statement
			}
	}
}

/** What `fault` of the input of the installation of key `key` is, in words. */
export const inputFaultText = (key: InstallationKey, fault: InputFault): string => {
	switch (fault.kind) {
		case "repeatedSchema":
			return `installation ${key} is given twice; each installation has one snapshot and one migrations directory`
		case "folderName":
			return `migration folder ${Formatter.format(fault.folder)} is not named <ordinal>_<name>`
		case "repeatedFolder":
			return `migration folder ${fault.folder} is given twice`
		case "metaFormat":
		case "unreadableMeta":
		case "foreignMeta":
			return `${fault.folder}/${metaFaultText(fault, key)}`
		case "repeatedFile":
			return `migration ${fault.folder} names a file twice`
		case "metaAmongFiles":
			return `migration ${fault.folder} passes meta.json among its SQL files`
		case "fileNames":
			return `migration ${fault.folder}: ${compileReasonText(fault.error.reason)}`
		case "slotRewritten":
			return `${fault.folder}/${fault.file} holds the place of the migration's data steps, and a statement grizzle drafted there was deleted, rewritten or moved: write your own statements beside every drafted one, after its SET CONSTRAINTS ALL IMMEDIATE, so its reviewer re-check runs after them, or write a custom migration (grizzle generate --custom)`
		case "modeChanged":
			return fault.drafted === "apart"
				? `${fault.folder}/${fault.file} was drafted to run each statement alone, and its first line no longer says -- grizzle: no-transaction: a concurrent index build runs in no transaction, so restore the line`
				: `${fault.folder}/${fault.file} was drafted to run as one transaction, and its first line says -- grizzle: no-transaction: its drafted statements, the guards it lifts and the laws it defers among them, hold only together, so delete the line, or write statements that run alone in a custom migration (grizzle generate --custom)`
		case "transactionControl":
			return `${fault.folder}/${fault.file} statement ${fault.statement} is ${fault.control}: a migration file runs as one transaction, or each statement alone with -- grizzle: no-transaction, and its ledger row is recorded in its own transaction`
		case "variable":
			return `${fault.folder}/${fault.file} statement ${fault.statement} ${variableFaultText(fault.fault)}`
		case "marker":
			return `${fault.folder}/${fault.file}:${fault.line} holds an unresolved ${fault.marker} marker, which a reviewer resolves by supplying the value and deleting the marker line`
		case "misplacedNoTransaction":
			return `${fault.folder}/${fault.file}:${fault.line} says -- grizzle: no-transaction below its first line, where it means nothing: move it to the first line, or delete it`
	}
}

/** `schema`'s snapshot and folders, as the command line read them, or as a connection binds them, are refused for
 * every fault in `faults`, each found at once. */
export class InputRefused extends Data.TaggedError("InputRefused")<{
	readonly key: InstallationKey
	readonly faults: Arr.NonEmptyReadonlyArray<InputFault>
}> {
	/** The folder, meta.json, file or statement its first fault is at; the directory for the schema given twice. */
	get place(): MigrationPlace {
		return faultPlace(this.faults[0])
	}

	override get message(): string {
		return Arr.join(
			Arr.map(this.faults, (fault) => inputFaultText(this.key, fault)),
			"; "
		)
	}
}

/**
 * The step that takes the apply locks of the installations of keys `keys` and the reads sent under them failed whole (apply-lock.ts
 * lockedStep): no lock's take answered, so none is held.
 */
export class LocksUnread extends Data.TaggedError("LocksUnread")<{
	readonly keys: ReadonlyArray<InstallationKey>
	readonly failure: FlightFailure
}> {
	override get message(): string {
		return `the apply locks of ${Arr.join(this.keys, ", ")}, and what was read under them, could not be read: ${failureText(this.failure)}`
	}
}

/** The apply lock of `schema` could not be taken: its statement did not answer whether it was. */
export class LockUnread extends Data.TaggedError("LockUnread")<{
	readonly key: InstallationKey
	readonly failure: RowFailure
}> {
	override get message(): string {
		return `the apply lock of installation ${this.key} could not be taken: ${failureText(this.failure)}`
	}
}

/**
 * The server's wal_level is minimal: the live source of `schema` reads its changes by logical decoding of the WAL,
 * which PostgreSQL 19 runs at replica, its default, where it turns itself on when the source's slot is made, and at
 * logical, never at minimal, so the apply is refused before any statement runs (live.ts liveSourceRefusal).
 */
export class WalLevelMinimal extends Data.TaggedError("WalLevelMinimal")<{
	readonly key: InstallationKey
}> {
	override get message(): string {
		return `the server's wal_level is minimal, and the live source of installation ${this.key} decodes the WAL, which PostgreSQL 19 does at wal_level = replica, its default, turning logical decoding on by itself when the source's slot is made, and at logical, but never at minimal: set wal_level = replica and migrate again`
	}
}

/**
 * The decoder login `role` of `schema` holds no replication right once the files committed: the grant's DO block
 * (sql/catalog.ts replicationRightBlock) failed with `failure`, the server's refusal, 42501 where the migration identity
 * can grant it neither the REPLICATION attribute, which takes a superuser or a role holding it, nor a membership in
 * Amazon RDS's rds_replication, which takes ADMIN on that role, or the session's failure under it.
 */
export class DecoderUnreplicated extends Data.TaggedError("DecoderUnreplicated")<{
	readonly key: InstallationKey
	readonly role: string
	readonly failure: StatementFailure
}> {
	override get message(): string {
		return `the decoder login ${this.role} of installation ${this.key} holds no replication right, and its grant failed: ${failureText(this.failure)}; as a superuser, run ALTER ROLE "${this.role}" REPLICATION; on Amazon RDS, as a member of rds_superuser, run GRANT rds_replication TO "${this.role}" WITH INHERIT TRUE, SET FALSE; then migrate again`
	}
}

/**
 * The migration identity `role` is no member of pg_signal_backend, which the crossing of installation `key` needs to end
 * its logins' other sessions before it commits (TerminateLogins): read before the survey, so nothing ran.
 */
export class SignalUngranted extends Data.TaggedError("SignalUngranted")<{
	readonly key: InstallationKey
	readonly role: string
}> {
	override get message(): string {
		return `the migration identity ${this.role} is no member of pg_signal_backend, which the crossing of installation ${this.key} needs to end its logins' other sessions before it commits: as a superuser, run GRANT pg_signal_backend TO "${this.role}"; then migrate again`
	}
}

/**
 * Why a login's sign-in (adapter/types/config.ts SignIn) could not be given, before any file ran: the configuration's
 * `signIn` failed or died for the login (`credential`, its cause Redacted, as a password Effect's is), it yielded no
 * SignIn (`notSignIn`), a password that is empty or not printable ASCII (`password`), or an IAM sign-in on a cluster
 * that has no Amazon RDS rds_iam (`iamUnavailable`).
 */
export type SignInFault =
	| { readonly kind: "credential"; readonly cause: Redacted.Redacted<unknown> }
	| { readonly kind: "notSignIn" }
	| { readonly kind: "password" }
	| { readonly kind: "iamUnavailable" }

/** What each sign-in fault says. */
const signInFaultText = (fault: SignInFault): string => {
	switch (fault.kind) {
		case "credential":
			return "the configuration's signIn Effect failed for it"
		case "notSignIn":
			return 'the configuration\'s signIn yielded no sign-in: one of { kind: "password", password }, { kind: "iam" } or { kind: "peer" }'
		case "password":
			return "its password is empty or not printable ASCII (U+0020 to U+007E), the one alphabet every client's SASLprep agrees on"
		case "iamUnavailable":
			return "it signs in by IAM, and the cluster has no rds_iam role: IAM sign-in is Amazon RDS's"
	}
}

/**
 * The right the migration identity lacks to alter a login, as PostgreSQL 19 requires it of ALTER ROLE ... PASSWORD
 * (src/backend/commands/user.c AlterRole): `superuser`, the login holds SUPERUSER, which only a superuser alters, and
 * the identity is none; `admin`, the identity holds no ADMIN OPTION on it.
 */
export type LoginRight = "superuser" | "admin"

/**
 * The login `role`, standing, is one the migration identity may not alter (LoginRight), so its sign-in would be
 * refused after every file committed: refused by the survey's read of it instead, before anything runs. No
 * installation gives a login SUPERUSER or takes the identity's ADMIN on it, so a superuser undoes the hand change.
 */
export class SignInUnalterable extends Data.TaggedError("SignInUnalterable")<{
	readonly role: string
	readonly right: LoginRight
}> {
	override get message(): string {
		switch (this.right) {
			case "superuser":
				return `the login ${this.role} cannot be signed in: it holds SUPERUSER, which only a superuser may alter, and the migration identity is none`
			case "admin":
				return `the login ${this.role} cannot be signed in: the migration identity holds no ADMIN OPTION on it, which PostgreSQL requires of a role that alters another`
		}
	}
}

/** The login `role`'s sign-in could not be given (SignInFault); nothing ran. */
export class SignInRefused extends Data.TaggedError("SignInRefused")<{
	readonly role: string
	readonly fault: SignInFault
}> {
	override get message(): string {
		return `the login ${this.role} cannot be signed in: ${signInFaultText(this.fault)}`
	}
}

/**
 * The server's pg_stat_statements records nested utility statements' texts (pg_stat_statements.track = all, with
 * track_utility on), so it would keep the text of the ALTER ROLE that sets a login's verifier; nothing ran.
 */
export class SignInTracked extends Data.TaggedError("SignInTracked") {
	override get message(): string {
		return "pg_stat_statements.track is all with track_utility on, so the server would record the statement that sets a login's SCRAM verifier: have a superuser set pg_stat_statements.track to top or none, or track_utility off, then run grizzle migrate again"
	}
}

/**
 * The logins of `schema`'s snapshot could not be signed in: a login's role passes PostgreSQL's longest identifier under
 * the connection's role prefix; nothing ran.
 */
export class SignInUnplanned extends Data.TaggedError("SignInUnplanned")<{
	readonly key: InstallationKey
	readonly error: CompileError
}> {
	override get message(): string {
		return `the logins of installation ${this.key} could not be read for their sign-in: ${compileReasonText(this.error.reason)}`
	}
}

/** What a sign-in reads of the server before any file runs (scram_iterations, rds_iam) could not be read. */
export class SignInUnread extends Data.TaggedError("SignInUnread")<{
	readonly failure: ReadFailure
}> {
	override get message(): string {
		return `the server's scram_iterations and roles could not be read for the logins' sign-in: ${failureText(this.failure)}`
	}
}

/** The session that sets the logins' sign-in, once every file committed, could not connect. */
export class SignInUnconnected extends Data.TaggedError("SignInUnconnected")<{
	readonly refusal: ConnectRefusal
}> {
	override get message(): string {
		return `every file committed, and the session that signs the logins in could not connect: ${this.refusal.message}`
	}
}

/**
 * The transaction that sets the logins' sign-in, once every file committed, failed and rolled back: no login's sign-in
 * changed, and its carrier went with it. The server's message names the login (`signing in <role>: ...`) and holds no
 * verifier.
 */
export class SignInFailed extends Data.TaggedError("SignInFailed")<{
	readonly failure: ServerError | ConnectionLost | DriverFailure
}> {
	override get message(): string {
		return `every file committed, and the logins' sign-in was refused and rolled back: ${failureText(this.failure)}`
	}
}

/** Another grizzle migrate or uninstall of `schema` holds its apply lock. */
export class ApplyBusy extends Data.TaggedError("ApplyBusy")<{ readonly key: InstallationKey }> {
	override get message(): string {
		return `another grizzle migrate or uninstall of installation ${this.key} holds its apply lock; the command is refused before any statement runs`
	}
}

/** The ledger statements of `schema` do not compile. */
export class LedgerUncompiled extends Data.TaggedError("LedgerUncompiled")<{
	readonly key: InstallationKey
	readonly error: CompileError
}> {
	override get message(): string {
		return `the ledger statements of installation ${this.key} do not compile: ${compileReasonText(this.error.reason)}`
	}
}

/** The session's lock_timeout, its run's lock wait (apply.ts boundSession), could not be set as it opened: nothing ran. */
export class SessionUnbounded extends Data.TaggedError("SessionUnbounded")<{
	readonly failure: StatementFailure
}> {
	override get message(): string {
		return `the migration session's lock_timeout could not be set to its lock wait: ${failureText(this.failure)}`
	}
}

/** The ledger of `schema` could not be read. */
export class LedgerUnread extends Data.TaggedError("LedgerUnread")<{
	readonly key: InstallationKey
	readonly failure: StatementFailure
}> {
	override get message(): string {
		return `the ledger of installation ${this.key} could not be read: ${failureText(this.failure)}`
	}
}

/**
 * The ledger of `schema` holds rows that are damage no apply leaves behind (ledger/ledger.ts ledgerState); `error` says
 * what.
 */
export class LedgerDamaged extends Data.TaggedError("LedgerDamaged")<{
	readonly key: InstallationKey
	readonly error: CompileError
}> {
	override get message(): string {
		return `the ledger of installation ${this.key} is damaged: ${compileReasonText(this.error.reason)}`
	}
}

/** Applied files of `schema` whose texts are no longer the ones their ledger rows record. */
export class AppliedEdited extends Data.TaggedError("AppliedEdited")<{
	readonly key: InstallationKey
	readonly edits: Arr.NonEmptyReadonlyArray<AppliedEdit>
}> {
	override get message(): string {
		return Arr.join(
			Arr.map(this.edits, (e) => `${e.folder}/${e.file} ${appliedEditPhrase[e.kind]}`),
			"; "
		)
	}
}

/**
 * The ledger in the internals schema of the installation of key `key` is not its committed history, so nothing is
 * appended to it (deploy/ledger/decide.ts historyFault): its first folder starts from another installation's empty
 * snapshot (`otherKey`), its first folder is not the committed history's first by name or by fingerprints
 * (`otherHistory`: another installation's history under the same key, a key collision, among them), or it records a folder
 * the committed history does not hold (`unknownApplied`). An installation's identity is its key and its history, so
 * neither forks: no ledger is started afresh beside another and none is appended to past a head it does not reach.
 */
export class HistoryRefused extends Data.TaggedError("HistoryRefused")<{
	readonly key: InstallationKey
	readonly fault: HistoryFault
}> {
	override get message(): string {
		const fault = this.fault
		const ledger = `the ledger in ${internalsSchema(this.key)}`
		switch (fault.kind) {
			case "otherKey":
				return `${ledger} starts from another installation's empty snapshot (its first folder ${fault.folder} has source ${fault.source}), not installation ${this.key}'s: it records another installation's history`
			case "otherHistory":
				return `${ledger} records ${fault.recorded} first, and installation ${this.key}'s committed history ${fault.committed.kind === "none" ? "holds no folder" : fault.committed.name === fault.recorded ? `starts with a folder of that name to another snapshot` : `starts with ${fault.committed.name}`}: it is another history under key ${this.key}, which another installation holds`
			case "unknownApplied":
				return `${ledger} records ${fault.folder}, which installation ${this.key}'s committed history does not hold as applied: its applied head is past the committed history`
		}
	}
}

/** A former role a crossing renames, as the database holds it: the stem the crossing's record names, its role under
 * the bound space (former-roles.ts BoundFormerRoles), and its OID, which the rename keeps. */
export interface FormerRole {
	readonly stem: string
	readonly role: string
	readonly oid: number
}

/**
 * Why no role space binds a crossing's former roles (former-roles.ts decideFormerSpace), over the candidates: the
 * connection's space and the one the operator stated for the crossing:
 * - `absent`: under no candidate does pg_roles hold any of them;
 * - `partial`: one candidate holds some of them and lacks the rest, the stems it holds and those it lacks;
 * - `ambiguous`: more than one candidate holds some of them, so the database does not say which space is the former;
 * - `unread`: pg_roles could not be read.
 */
export type FormerSpaceFault =
	| { readonly kind: "absent"; readonly candidates: Arr.NonEmptyReadonlyArray<RoleSpace> }
	| {
			readonly kind: "partial"
			readonly space: RoleSpace
			readonly held: Arr.NonEmptyReadonlyArray<string>
			readonly lacking: Arr.NonEmptyReadonlyArray<string>
	  }
	| { readonly kind: "ambiguous"; readonly spaces: Arr.NonEmptyReadonlyArray<RoleSpace> }
	| { readonly kind: "unread"; readonly failure: ReadFailure }

/** A role space as a refusal names it. */
const roleSpaceText = (space: RoleSpace): string =>
	space.kind === "stems" ? "no prefix" : `the prefix ${space.prefix}`

/**
 * The crossing of installation `key` refused before its transaction: no one role space binds the former roles its
 * renames name (FormerSpaceFault). A folder names its roles by their stems, whatever the deployment; the space its
 * former roles stand under is a fact of the database, read by exact name, never a setting and never guessed, so the
 * crossing renames only roles it found whole under one space. Nothing ran.
 */
export class FormerRolesUnbound extends Data.TaggedError("FormerRolesUnbound")<{
	readonly key: InstallationKey
	readonly fault: FormerSpaceFault
}> {
	override get message(): string {
		const fault = this.fault
		const of = `the former roles of installation ${this.key}'s crossing`
		switch (fault.kind) {
			case "absent":
				return `${of} stand under none of ${Arr.join(Arr.map(fault.candidates, roleSpaceText), " and ")}`
			case "partial":
				return `${of} stand only partly under ${roleSpaceText(fault.space)}: it holds ${Arr.join(fault.held, ", ")} and lacks ${Arr.join(fault.lacking, ", ")}`
			case "ambiguous":
				return `${of} stand under more than one role space, ${Arr.join(Arr.map(fault.spaces, roleSpaceText), " and ")}, so the database does not say which is theirs`
			case "unread":
				return `${of} could not be read from pg_roles: ${failureText(fault.failure)}`
		}
	}
}

/** `folder` of `schema` cannot continue the ledger's chain, for `refusal` (ledger/decide.ts decideFolder). */
export class FolderRefused extends Data.TaggedError("FolderRefused")<{
	readonly key: InstallationKey
	readonly folder: string
	readonly refusal: FolderRefusal
}> {
	override get message(): string {
		const refusal = this.refusal
		switch (refusal.kind) {
			case "moved":
				return `folder ${this.folder} was recorded with source ${refusal.source} and target ${refusal.target}, not the fingerprints its meta.json names`
			case "resized":
				return `folder ${this.folder} was started with ${refusal.started} files and now holds ${refusal.holds}`
			case "reordered":
				return `folder ${this.folder} completed ${refusal.completed}, which is no longer its file at that place (${refusal.holds}): a partial folder resumes only with its completed files first, in the order they ran, so restore the files' names`
			case "redraftUnverifiable":
				return `folder ${this.folder} was redrafted after it started, and it would resume at ${refusal.file}, which runs outside a transaction: the ledger cannot tell whether the draft that started the folder ran part of it, so finish the folder under that draft, or settle the catalog by hand`
			case "personStoppedWithin":
				return `folder ${this.folder} stopped within ${refusal.file}, which runs outside a transaction and holds a statement a person wrote: the ledger cannot tell which of its statements committed, and a rerun would run each again from its first, so settle the file by hand, or restore the database to before the folder ran; write a statement that must not run twice in a transactional file`
			case "redrafted":
				return `folder ${this.folder} was redrafted after it started, and its meta.json does not record ${refusal.file} as it ran: a redraft resumes only when it records every completed file as that file's text holds it`
			case "partialFirst":
				return `folder ${refusal.partial} is partially applied; it resumes before ${this.folder} runs`
			case "sortsBefore":
				return `folder ${this.folder} has an ordinal at or before the applied folder ${refusal.applied}'s; a new folder follows every applied one`
			case "source":
				return `folder ${this.folder} starts from snapshot ${refusal.source}, but the database's latest applied target is ${refusal.latest}`
			case "formerUncrossed":
				return `the database holds this installation's ledger ${refusal.former === "rooted" ? `in its root schema, where a grizzle before the internals schema laid it` : `in ${internalsSchema(this.key)} under the name a grizzle before this one gave it`}, and folder ${this.folder} does not carry it into ${internalsSchema(this.key)} under this grizzle's: run grizzle generate with this grizzle, which drafts the folder that carries the installation across, and migrate that folder first`
		}
	}
}

/**
 * The chain does not end at snapshot `known`, the one the application knows: it ends at `reached`, the database's latest
 * applied target with no pending folder (`ledger`), or the last pending folder's target (`folders`).
 */
export class SnapshotUnreached extends Data.TaggedError("SnapshotUnreached")<{
	readonly key: InstallationKey
	readonly known: string
	readonly reached: string
	readonly by: "ledger" | "folders"
}> {
	override get message(): string {
		return this.by === "ledger"
			? `the database's latest applied target is ${this.reached}, but the application knows snapshot ${this.known}, and no pending folder leads there`
			: `the pending folders end at snapshot ${this.reached}, but the application knows snapshot ${this.known}; snapshot.json and the folders disagree`
	}
}

/** How a refusal of a migration file names every law its constraint serves (`brokenLaws` in apply.ts), when it does. */
const lawText = (laws: ReadonlyArray<LawId>): string =>
	laws.length === 0
		? ""
		: `, breaking ${laws.length === 1 ? "law" : "one of the laws"} ${Arr.join(laws, ", ")}`

/**
 * Statement `statement` (1-based) of `folder`/`file` failed: `laws` every law the refused constraint serves, by the
 * laws of `folder` itself (its meta.json's FolderLaws), as a refused write names them (apply.ts brokenLaws), none where
 * PostgreSQL named no constraint of the folder's levels.
 */
export class StatementFailed extends Data.TaggedError("StatementFailed")<{
	readonly key: InstallationKey
	readonly folder: string
	readonly file: string
	readonly statement: number
	readonly failure: StatementFailure
	readonly laws: ReadonlyArray<LawId>
}> {
	/** Why the statement failed, as far as a fix tells (StatementDiagnosis). */
	get diagnosis(): StatementDiagnosis {
		return diagnosisOf(this.failure)
	}

	override get message(): string {
		return `${this.folder}/${this.file} statement ${this.statement} failed${lawText(this.laws)}: ${failureText(this.failure)}${diagnosisText[this.diagnosis]}`
	}
}

/** What a statement over an object the catalog departs in found (StatementDiagnosis drifted). */
const driftedText =
	"; the installation may have drifted from its snapshot, an object this statement names dropped, created or depended on outside any migration"

/** The schema a session's own temporary objects stand in, `pg_temp_<its proc number>`, as a DETAIL line names one. */
const temporarySchemaLead = " pg_temp_"

/** Whether a DETAIL line names an object in a session's temporary schema: its lead, then digits, then the dot. */
const namesTemporary = (line: string): boolean =>
	Option.match(Str.indexOf(temporarySchemaLead)(line), {
		onNone: () => false,
		onSome: (at) => {
			const rest = Str.slice(at + temporarySchemaLead.length)(line)
			return Option.match(Str.indexOf(".")(rest), {
				onNone: () => false,
				onSome: (dot) => dot > 0 && isAsciiDigits(rest, 0, dot)
			})
		}
	})

/**
 * Whether the server refused a drop (2BP01) for an object of another session's own, which its DETAIL names in that
 * session's temporary schema: a temporary table typed by what the statement drops, or a function of it, which no
 * migration made and which stands until its session ends. It is no departure of the installation: grizzle's own
 * sessions hold their values by session types (ir/physical.ts sessionTypeRef) and a role's drop ends the sessions
 * holding its objects, so the session is another client's, such as a direct SQL session's.
 */
const sessionHeld = (failure: ServerError): boolean =>
	failure.sqlstate === sqlstates.dependentObjectsStillExist &&
	failure.detail._tag === "Said" &&
	Arr.some(Str.split("\n")(failure.detail.text), namesTemporary)

/** What a drop another session's temporary object refused found (StatementDiagnosis sessionHeld). */
const sessionHeldText =
	"; another session's temporary object, in the pg_temp schema the DETAIL names, depends on what this statement drops and stands until that session ends"

/**
 * What a drop PostgreSQL refused because what it drops is in use (55006) found: a replication slot a leader still
 * streams from, a live source's (physical/ddl/live.ts dropLiveSlot). grizzle ends no leader.
 */
const inUseText = "; a leader still streams from a replication slot this statement drops"

/**
 * What a domain's new CHECK refused by rows a column holds found, PostgreSQL's VALIDATE of it (a check_violation naming
 * the column and no constraint, typecmds.c validateDomainCheckConstraint), a removed handle's code among them.
 */
const rowsText = "; rows a column holds break the domain's new CHECK"

/**
 * Why a statement of a migration file failed, by the fix that tells the operator what to do, each its own SQLSTATE's,
 * so no two hold at once:
 * - `drifted`: the statement met an object it names missing from the catalog or already in it (core/sqlstate.ts
 *   catalogDeparted), other than another session's own (`sessionHeld`): the installation may have drifted from its
 *   snapshot, an object dropped or created outside any migration, which `grizzle drift` reports. The file's
 *   transaction rolled back, so nothing of it applied.
 * - `sessionHeld`: a drop refused (2BP01) for an object of another session's own, in that session's temporary schema
 *   (sessionHeld, sessionHeldText).
 * - `rows`: a domain's new CHECK refused by rows a column holds (rowsText).
 * - `inUse`: a drop of a replication slot a leader still streams from (55006, inUseText).
 * - `other`: any other failure, which no fix names.
 */
export type StatementDiagnosis = "drifted" | "sessionHeld" | "rows" | "inUse" | "other"

const diagnosisOf = (failure: StatementFailure): StatementDiagnosis => {
	if (failure._tag !== "ServerError") {
		return "other"
	}
	if (sessionHeld(failure)) {
		return "sessionHeld"
	}
	if (catalogDeparted.has(failure.sqlstate)) {
		return "drifted"
	}
	if (
		failure.sqlstate === sqlstates.checkViolation &&
		failure.column._tag === "Named" &&
		failure.constraint._tag === "Unnamed"
	) {
		return "rows"
	}
	return failure.sqlstate === sqlstates.objectInUse ? "inUse" : "other"
}

/** What each diagnosis found, after the failure: nothing for one no other fault explains. */
const diagnosisText: Readonly<Record<StatementDiagnosis, string>> = {
	drifted: driftedText,
	sessionHeld: sessionHeldText,
	rows: rowsText,
	inUse: inUseText,
	other: ""
}

/** The fix of each diagnosis, its own; a failure no fault explains is the file's to fix (`statement`). */
const diagnosisFix: { readonly [D in StatementDiagnosis]: MigrateFix } = {
	drifted: "drifted",
	sessionHeld: "sessionHeld",
	rows: "rows",
	inUse: "inUse",
	other: "statement"
}

/**
 * Statement `statement` (1-based) of the no-transaction file `folder`/`file`, one a person wrote, wrote `table`, whose
 * immutability guard refused it: a statement run alone has no transaction for the guard to be dropped in and created
 * again before it commits, as a transactional data step's is (apply.ts guardBracket), so it must run in one.
 */
export class GuardedTableUnbracketed extends Data.TaggedError("GuardedTableUnbracketed")<{
	readonly key: InstallationKey
	readonly folder: string
	readonly file: string
	readonly statement: number
	readonly table: string
	readonly failure: StatementFailure
}> {
	override get message(): string {
		return `${this.folder}/${this.file} statement ${this.statement} writes ${this.table}, whose immutability guard refused it: a statement run alone cannot write a guarded table; write it in a transactional file`
	}
}

/** The transaction of `folder`/`file` failed whole: its BEGIN refused, the connection lost, or the driver (FlightFailure). */
export class TransactionFailed extends Data.TaggedError("TransactionFailed")<{
	readonly key: InstallationKey
	readonly folder: string
	readonly file: string
	readonly failure: FlightFailure
}> {
	override get message(): string {
		return `${this.folder}/${this.file} failed: ${failureText(this.failure)}`
	}
}

/**
 * The guard bracket of a person's statements in the file `folder`/`file` was refused or failed, and the file rolled
 * back: its read of the guards and the data step's re-checks its folder's levels hold (apply.ts guardedOf,
 * rechecksRead), its lifting of every guard in the file's transaction, which takes ACCESS EXCLUSIVE on each guarded
 * table, or its creating each again after the statements (physical/ddl/immutable.ts dataStepBracket).
 */
export class BracketFailed extends Data.TaggedError("BracketFailed")<{
	readonly key: InstallationKey
	readonly folder: string
	readonly file: string
	readonly failure: StatementFailure
}> {
	override get message(): string {
		return `the guard bracket of ${this.folder}/${this.file} could not lift the guards of installation ${this.key}'s levels, or create them again: ${failureText(this.failure)}`
	}
}

/**
 * The file at `at` could not take the locks its first statement takes at once (LOCK TABLE ... NOWAIT, the crossing's,
 * deploy/diff/relocate.ts) within the run's lock wait, `waitedMillis`: each try was refused 55P03 holding nothing, and
 * `holders` are the sessions that held a lock on the installation's tables at the last one.
 */
export class LockWaitExpired extends Data.TaggedError("LockWaitExpired")<{
	readonly key: InstallationKey
	readonly at: LockWaitPlace
	readonly waitedMillis: number
	readonly holders: ReadonlyArray<LockHolder>
}> {
	override get message(): string {
		const held = Arr.join(
			Arr.map(
				this.holders,
				(h) =>
					`pid ${h.pid} (${Arr.join(
						Arr.filter([h.backend, h.user, h.application, h.state], (part) => part !== ""),
						", "
					)})`
			),
			"; "
		)
		const what =
			this.at.kind === "catalog"
				? `a read of installation ${this.key}'s installed catalog waited on a lock`
				: `the locks a file of installation ${this.key} takes first were held`
		return `${what} past the run's lock wait of ${this.waitedMillis} ms${held === "" ? "" : `, by ${held}`}`
	}
}

/**
 * Where a lock wait expired (LockWaitExpired): a file's first locks (RecordPlace), or a read of the installed catalog
 * the session's lock_timeout refused (`catalog`, apply.ts lockWaitOfRead), which takes a lock it never names (a view's
 * deparse, PostgreSQL 19 ruleutils.c AcquireRewriteLocks).
 */
export type LockWaitPlace = RecordPlace | { readonly kind: "catalog" }

/** A session that held a lock on an installation's table (LockWaitExpired): its pid, its backend's type
 * (pg_stat_activity.backend_type: a client backend, an autovacuum worker), its role, its application and its state. */
export interface LockHolder {
	readonly pid: number
	readonly backend: string
	readonly user: string
	readonly application: string
	readonly state: string
}

/**
 * The crossing (deploy/diff/relocate.ts) refused at its guard against an old colour (physical/ddl/session.ts
 * oldColourGuard): backends of the database run at `pids`, each a pid a session an image of the installation's former
 * layout sealed holds, so the crossing would carry the installation under a session of its old colour. Nothing of the
 * crossing committed; drain the old colour (or end those backends), then run migrate again.
 */
export class OldColourSessions extends Data.TaggedError("OldColourSessions")<{
	readonly key: InstallationKey
	readonly folder: string
	readonly pids: ReadonlyArray<number>
}> {
	override get message(): string {
		return `the crossing ${this.folder} of installation ${this.key} refused: sessions of a former layout's images still run at pids ${Arr.join(Arr.map(this.pids, String), ", ")}; drain the old colour, then run migrate again`
	}
}

/** The lock every ledger write takes first, the ledger's ACCESS EXCLUSIVE, was refused or failed. */
export class LedgerUnlocked extends Data.TaggedError("LedgerUnlocked")<{
	readonly key: InstallationKey
	readonly at: RecordPlace
	readonly failure: StatementFailure
}> {
	override get message(): string {
		return `the ledger of installation ${this.key} could not be locked: ${failureText(this.failure)}`
	}
}

/**
 * The plan advice of the file at `at`, its transaction's first statement (deploy/ledger/ledger.ts LedgerStatements
 * `advise`), was refused, so the file rolled back before any statement of it ran.
 */
export class AdviceRefused extends Data.TaggedError("AdviceRefused")<{
	readonly key: InstallationKey
	readonly at: RecordPlace
	readonly failure: StatementFailure
}> {
	override get message(): string {
		return `the plan advice of ${recordText(this.at)} could not be set: ${failureText(this.failure)}`
	}
}

/**
 * The ledger row of `at` could not be written. The server's 42P01 says the ledger does not exist: a schema's first
 * migration creates it in its first file, so a folder whose first transaction cannot find it ran before the schema was
 * created.
 */
export class RecordFailed extends Data.TaggedError("RecordFailed")<{
	readonly key: InstallationKey
	readonly at: RecordPlace
	readonly failure: StatementFailure
}> {
	/** Whether the server said the ledger does not exist (42P01): the folder ran before the schema was created. */
	get ledgerAbsent(): boolean {
		return this.failure._tag === "ServerError" && this.failure.sqlstate === sqlstates.undefinedTable
	}

	override get message(): string {
		const creates = "a schema's first migration creates its ledger in its first file"
		if (!this.ledgerAbsent) {
			return `${recordText(this.at)} could not be recorded in the ledger: ${failureText(this.failure)}`
		}
		return this.at.kind === "folder"
			? `the ledger of installation ${this.key} does not exist to record ${this.at.folder}: ${creates}`
			: `${this.at.folder}/${this.at.file} ran, but the ledger of installation ${this.key} does not exist to record it: ${creates}`
	}
}

/**
 * The deferred laws of `folder`/`file` refused it, at its COMMIT or made immediate after its statements in a custom
 * migration's bracket, beside its re-checks (physical/ddl/immutable.ts dataStepBracket), so the file rolled back with
 * its ledger row: `laws` every law the deferred constraint that refused it serves, by the laws of `folder` itself (its
 * meta.json's FolderLaws, apply.ts brokenLaws).
 */
export class FileCommitRefused extends Data.TaggedError("FileCommitRefused")<{
	readonly key: InstallationKey
	readonly folder: string
	readonly file: string
	readonly failure: StatementFailure
	readonly laws: ReadonlyArray<LawId>
}> {
	override get message(): string {
		return `the deferred laws of ${this.folder}/${this.file} refused it${lawText(this.laws)}: ${failureText(this.failure)}`
	}
}

/** The connection was lost during the COMMIT of `at`, so whether it committed is unknown, and its ledger row tells. */
export class FileCommitLost extends Data.TaggedError("FileCommitLost")<{
	readonly key: InstallationKey
	readonly at: RecordPlace
}> {
	override get message(): string {
		return this.at.kind === "folder"
			? `the connection was lost during the COMMIT recording ${this.at.folder}; whether it committed is unknown, and its ledger row tells`
			: `the connection was lost during the COMMIT of ${this.at.folder}/${this.at.file}; whether it committed is unknown, and its ledger row tells: a rerun resumes after it exactly when it committed`
	}
}

/** After every folder applied, the catalog of `schema` differs from snapshot `snapshot` by each mismatch. */
export class Drifted extends Data.TaggedError("Drifted")<{
	readonly key: InstallationKey
	readonly snapshot: string
	readonly mismatches: Arr.NonEmptyReadonlyArray<DriftMismatch>
}> {
	override get message(): string {
		const n = this.mismatches.length
		return `the catalog of installation ${this.key} differs from snapshot ${this.snapshot} by ${n} fact${n === 1 ? "" : "s"} (edits are allowed, drift is not)`
	}
}

/**
 * Statement `statement` of the `of` statements of the drift check's replay, which builds the snapshot's objects beside
 * the schema to compare them, was refused by the server: the check reached no verdict, and rolled back.
 */
export class ReplayRefused extends Data.TaggedError("ReplayRefused")<{
	readonly statement: number
	readonly of: number
	/** The manifest identity of the object the refused statement builds. */
	readonly object: string
	readonly failure: ServerError | LockTableExhausted
}> {
	override get message(): string {
		return `statement ${this.statement} of ${this.of} of the replay, which builds ${this.object}, was refused: ${failureText(this.failure)}`
	}
}

/**
 * The drift check of `schema` found no drift, but its proofs could not be recorded (deploy/ledger/ledger.ts
 * proofsTable): every folder applied and the catalog is the snapshot's, and a rerun checks it again, replaying what the
 * proofs it finds do not prove, and records them.
 */
export class ProofsUnrecorded extends Data.TaggedError("ProofsUnrecorded")<{
	readonly key: InstallationKey
	readonly failure: StatementFailure
}> {
	override get message(): string {
		return `the drift check of installation ${this.key} found no drift, but its proofs could not be recorded: ${failureText(this.failure)}`
	}
}

/**
 * The drift check of `schema` found no drift and its proofs stand, but the sizes of its tables and indexes counted empty
 * could not be stated unknown (apply.ts sizesUnknown): every folder applied and the catalog is the snapshot's, and a
 * rerun states them.
 */
export class SizesUnstated extends Data.TaggedError("SizesUnstated")<{
	readonly key: InstallationKey
	readonly failure: StatementFailure
}> {
	override get message(): string {
		return `every folder of installation ${this.key} is applied and its catalog is the snapshot's, but the sizes of its relations counted empty could not be stated unknown: ${failureText(this.failure)}`
	}
}

/**
 * `grizzle vacuum-analyze` stopped at a step over `schema`'s tables (statistics.ts vacuumAnalyzeTarget): `tables`, the
 * read of its levels' tables; `table`, the one it names, its VACUUM or the restatement of its size after it; or
 * `database`, the database's frozen horizon stated after every table. Every table vacuumed before it stays vacuumed,
 * each VACUUM committed alone, and a rerun vacuums every one again, finding a table frozen before at its visibility map.
 */
export class VacuumAnalyzeFailed extends Data.TaggedError("VacuumAnalyzeFailed")<{
	readonly key: InstallationKey
	readonly step:
		| { readonly kind: "tables"; readonly failure: StatementFailure }
		| { readonly kind: "table"; readonly table: ObjectName; readonly failure: StatementFailure }
		| { readonly kind: "database"; readonly failure: StatementFailure }
}> {
	get failure(): StatementFailure {
		return this.step.failure
	}

	override get message(): string {
		return `${vacuumAnalyzeStepText(this.key, this.step)}: ${failureText(this.step.failure)}`
	}
}

/**
 * `grizzle reindex` stopped at a step over `schema`'s tables (reindex.ts reindexTarget): `tables`, the read of its
 * levels' tables; or `table`, the one it names, its REINDEX. Every table rebuilt before it stays rebuilt, each REINDEX
 * committed alone; the table it stopped at keeps its indexes as they were, its REINDEX rolled back; and a rerun rebuilds
 * every one again.
 */
export class ReindexFailed extends Data.TaggedError("ReindexFailed")<{
	readonly key: InstallationKey
	readonly step:
		| { readonly kind: "tables"; readonly failure: StatementFailure }
		| { readonly kind: "table"; readonly table: ObjectName; readonly failure: StatementFailure }
}> {
	get failure(): StatementFailure {
		return this.step.failure
	}

	override get message(): string {
		return `${reindexStepText(this.key, this.step)}: ${failureText(this.step.failure)}`
	}
}

/** What a reindex's failed step could not do, by its step (ReindexFailed). */
const reindexStepText = (schema: string, step: ReindexFailed["step"]): string => {
	switch (step.kind) {
		case "tables":
			return `the tables of ${schema} could not be read`
		case "table":
			return `the indexes of ${step.table.schema}.${step.table.name} could not be rebuilt`
	}
}

/** What a vacuum-analyze's failed step could not do, by its step (VacuumAnalyzeFailed). */
const vacuumAnalyzeStepText = (schema: string, step: VacuumAnalyzeFailed["step"]): string => {
	switch (step.kind) {
		case "tables":
			return `the tables of ${schema} could not be read`
		case "table":
			return `${step.table.schema}.${step.table.name} could not be vacuumed and analyzed`
		case "database":
			return `every table of ${schema} is vacuumed and analyzed, but the database's frozen horizon could not be stated`
	}
}

/**
 * The drift check of `schema` reached no verdict: the snapshot's installation does not render (a CompileError), its
 * ledger could not be read, the replay that builds the snapshot beside it was refused, or the catalog could not be read.
 * A StatementFailure here is a read's.
 */
export class DriftUnchecked extends Data.TaggedError("DriftUnchecked")<{
	readonly key: InstallationKey
	readonly failure: CompileError | LedgerUnread | LedgerDamaged | ReplayRefused | StatementFailure
}> {
	/**
	 * What the server said, when the ledger's read, the replay or the catalog's reads failed; nothing for a snapshot that
	 * does not render or a damaged ledger.
	 */
	get server(): ServerReport {
		const failure = this.failure
		switch (failure._tag) {
			case "CompileError":
			case "LedgerDamaged":
				return noServerReport
			case "LedgerUnread":
			case "ReplayRefused":
				return serverReport(failure.failure)
			case "ServerError":
			case "LockTableExhausted":
			case "ConnectionLost":
			case "BeginRefused":
			case "RollbackRefused":
			case "CommitLost":
			case "CatalogRowRefused":
			case "DriverFailure":
			case "UnreadableAnswer":
			case "InputTooLarge":
			case "StatementTooLarge":
				return serverReport(failure)
		}
	}

	override get message(): string {
		const failure = this.failure
		switch (failure._tag) {
			case "CompileError":
				return `the snapshot's installation of installation ${this.key} could not be rendered to compare definitions: ${failure.message}`
			case "LedgerUnread":
			case "LedgerDamaged":
				return failure.message
			case "ReplayRefused":
				return `the snapshot of installation ${this.key} could not be built beside it to compare (statement ${failure.statement} of ${failure.of} of the replay): ${failureText(failure.failure)}`
			case "ServerError":
			case "LockTableExhausted":
			case "ConnectionLost":
			case "BeginRefused":
			case "RollbackRefused":
			case "CommitLost":
			case "CatalogRowRefused":
			case "DriverFailure":
			case "UnreadableAnswer":
			case "InputTooLarge":
			case "StatementTooLarge":
				return `the catalog of installation ${this.key} could not be read: ${failureText(failure)}`
		}
	}
}

/**
 * Why a target of `grizzle migrate` or `grizzle drift` was refused before any session opened (apply.ts checkTargets):
 * its snapshot or folders refused, its ledger's or proofs' statements or its logins' roles not compiled.
 */
export type TargetReason = InputRefused | LedgerUncompiled | SignInUnplanned

/** Why a drift check refused a schema's catalog: drift found, or no verdict reached (apply.ts checkDrift). */
export type DriftCheckReason = Drifted | DriftUnchecked

/** Why an apply lock was not taken: the locks' or one lock's answer unread, or the lock another session's. */
export type LockReason = LocksUnread | LockUnread | ApplyBusy

/** Why `grizzle drift` stopped (apply.ts checkDriftOf). */
export type DriftReason = ConnectRefused | TargetReason | DriftCheckReason

/** Why `grizzle migrate` stopped (apply.ts applyMigrations). */
export type ApplyReason =
	| DriftReason
	| LockReason
	| SurveyFailed
	| StackTooShallow
	| BlockSizeMismatched
	| AdviceUnloaded
	| MigratorPreloads
	| LockTableShort
	| RoleUnread
	| OwnerUnread
	| OwnedByAnother
	| WalLevelMinimal
	| SignInRefused
	| SignInUnalterable
	| SignInTracked
	| SignInUnread
	| SignInUnconnected
	| SignInFailed
	| DecoderUnreplicated
	| SignalUngranted
	| SessionUnbounded
	| LedgerUnread
	| LedgerDamaged
	| AppliedEdited
	| HistoryRefused
	| FormerRolesUnbound
	| FolderRefused
	| SnapshotUnreached
	| StatementFailed
	| GuardedTableUnbracketed
	| TransactionFailed
	| BracketFailed
	| LedgerUnlocked
	| OldColourSessions
	| LockWaitExpired
	| AdviceRefused
	| RecordFailed
	| FileCommitRefused
	| FileCommitLost
	| ProofsUnrecorded
	| SizesUnstated
	| OrphansUnadopted

/** Why `grizzle vacuum-analyze` stopped (statistics.ts vacuumAnalyzeTargets). */
export type VacuumAnalyzeReason = ConnectRefused | VacuumAnalyzeFailed

/** Why `grizzle reindex` stopped (reindex.ts reindexTargets). */
export type ReindexReason = ConnectRefused | ReindexFailed

/** Why `grizzle roles` stopped (uninstall.ts installationRoles). */
export type RolesReason = ConnectRefused | NamespaceUnread

/** Why `grizzle uninstall` stopped (uninstall.ts uninstallTargets). */
export type UninstallReason = ConnectRefused | LockReason | NamespaceUnread | UninstallRefused

/** Why a deployment's database was not made (database.ts databaseEnsured). */
export type EnsureReason = ConnectRefused | DatabaseUnread | DatabaseRefused | DatabaseUnfit

/** Why a deployment's database was not copied (database.ts databaseCopied). */
export type CopyReason = ConnectRefused | DatabaseRefused

/** Why a deployment's database or its installations' roles were not dropped (database.ts databaseDropped). */
export type DropReason = ConnectRefused | DatabaseUnread | DatabaseRefused | OrphansRefused

/** Why a command over committed migrations or a deployment's database stopped: every reason of each. */
export type MigrateReason =
	| ApplyReason
	| VacuumAnalyzeReason
	| ReindexReason
	| RolesReason
	| UninstallReason
	| EnsureReason
	| CopyReason
	| DropReason

/** The stage each reason stops at. */
const stageOf = {
	ConnectRefused: "connect",
	SurveyFailed: "owner",
	StackTooShallow: "stack",
	BlockSizeMismatched: "blocks",
	AdviceUnloaded: "advice",
	MigratorPreloads: "advice",
	LockTableShort: "locks",
	RoleUnread: "owner",
	OwnerUnread: "owner",
	OwnedByAnother: "owner",
	InputRefused: "input",
	LockUnread: "busy",
	LocksUnread: "busy",
	ApplyBusy: "busy",
	WalLevelMinimal: "wal",
	SignInRefused: "credentials",
	SignInUnalterable: "credentials",
	SignInTracked: "credentials",
	SignInUnplanned: "input",
	SignInUnread: "credentials",
	SignInUnconnected: "signIn",
	SignInFailed: "signIn",
	DecoderUnreplicated: "replication",
	SignalUngranted: "signal",
	LedgerUncompiled: "ledger",
	SessionUnbounded: "ledger",
	LedgerUnread: "ledger",
	LedgerDamaged: "ledger",
	AppliedEdited: "edited",
	HistoryRefused: "order",
	FormerRolesUnbound: "order",
	FolderRefused: "order",
	SnapshotUnreached: "order",
	StatementFailed: "statement",
	GuardedTableUnbracketed: "statement",
	TransactionFailed: "statement",
	BracketFailed: "record",
	LedgerUnlocked: "record",
	OldColourSessions: "statement",
	LockWaitExpired: "record",
	AdviceRefused: "record",
	RecordFailed: "record",
	FileCommitRefused: "commit",
	FileCommitLost: "commit",
	Drifted: "drift",
	DriftUnchecked: "unchecked",
	ProofsUnrecorded: "proofs",
	SizesUnstated: "sizes",
	VacuumAnalyzeFailed: "vacuumAnalyze",
	ReindexFailed: "reindex",
	NamespaceUnread: "uninstall",
	UninstallRefused: "uninstall",
	DatabaseUnread: "database",
	DatabaseUnfit: "database",
	DatabaseRefused: "database",
	OrphansRefused: "orphans",
	OrphansUnadopted: "adopt"
} as const satisfies { readonly [Tag in MigrateReason["_tag"]]: MigrateStage }

/** The stage a reason of R stops at. */
export type StageOf<R extends MigrateReason> = (typeof stageOf)[R["_tag"]]

/**
 * The fix of a reason holding `failure`: `refused`, the reason's own, where the server refused the statement; the
 * lock table's where it refused it for want of shared memory; `connection` where the session ended, before COMMIT or
 * after it; `answer` where grizzle could not read or send what the step held.
 */
const failureFix = (failure: StatementFailure, refused: MigrateFix): MigrateFix => {
	switch (failure._tag) {
		case "ServerError":
		case "BeginRefused":
		case "RollbackRefused":
		case "InputTooLarge":
		case "StatementTooLarge":
			return refused
		case "LockTableExhausted":
			return "locks"
		case "ConnectionLost":
		case "CommitLost":
			return "connection"
		case "CatalogRowRefused":
		case "DriverFailure":
		case "UnreadableAnswer":
			return "answer"
	}
}

/**
 * The fix of a drift check that reached no verdict, by what kept it from one: a damaged ledger the ledger's, a ledger
 * read, the replay's or the catalog's failure by that failure (failureFix), the read's own refusal `unchecked`'s; a
 * snapshot that does not render `unchecked`'s.
 */
const uncheckedFix = (failure: DriftUnchecked["failure"]): MigrateFix => {
	switch (failure._tag) {
		case "CompileError":
			return "unchecked"
		case "LedgerDamaged":
			return "ledger"
		case "LedgerUnread":
		case "ReplayRefused":
			return failureFix(failure.failure, "unchecked")
		case "ServerError":
		case "LockTableExhausted":
		case "ConnectionLost":
		case "BeginRefused":
		case "RollbackRefused":
		case "CommitLost":
		case "CatalogRowRefused":
		case "DriverFailure":
		case "UnreadableAnswer":
		case "InputTooLarge":
		case "StatementTooLarge":
			return failureFix(failure, "unchecked")
	}
}

/**
 * The fix of an uninstall the server refused, by its SQLSTATE: a role holding a privilege or an object anywhere else
 * (2BP01) the DETAIL's grant to revoke; a slot a leader streams from (55006) the leaders to stop; any other its own.
 */
const uninstallFix = (failure: StatementFailure): MigrateFix => {
	if (failure._tag !== "ServerError") {
		return "uninstallRefused"
	}
	switch (failure.sqlstate) {
		case sqlstates.dependentObjectsStillExist:
			return "uninstall"
		case sqlstates.objectInUse:
			return "inUse"
		default:
			return "uninstallRefused"
	}
}

/** The fix of an input's refusal, by its first fault: a marker resolved, a loss decided, any other fault's input fixed. */
const inputFix: { readonly [K in InputFault["kind"]]: MigrateFix } = {
	repeatedSchema: "input",
	folderName: "input",
	repeatedFolder: "input",
	metaFormat: "input",
	unreadableMeta: "input",
	foreignMeta: "input",
	repeatedFile: "input",
	metaAmongFiles: "input",
	fileNames: "input",
	slotRewritten: "input",
	modeChanged: "input",
	transactionControl: "input",
	variable: "input",
	marker: "marker",
	misplacedNoTransaction: "input"
}

/** The fix of each reason (MigrateFix), by what it found, never by the stage it stops at alone. */
const fixOf = (reason: MigrateReason): MigrateFix => {
	switch (reason._tag) {
		case "ConnectRefused":
			return "connect"
		case "StackTooShallow":
			return "stack"
		case "BlockSizeMismatched":
			return "blocks"
		case "AdviceUnloaded":
		case "MigratorPreloads":
			return "advice"
		case "WalLevelMinimal":
			return "wal"
		case "LockTableShort":
			return "locks"
		case "OwnedByAnother":
			return "owner"
		case "InputRefused":
			return inputFix[reason.faults[0].kind]
		case "ApplyBusy":
			return "busy"
		case "LedgerDamaged":
			return "ledger"
		case "LedgerUncompiled":
			return "compile"
		case "AppliedEdited":
			return "edited"
		case "HistoryRefused":
			return "history"
		case "FormerRolesUnbound":
			return reason.fault.kind === "unread"
				? failureFix(reason.fault.failure, "read")
				: "formerRoles"
		case "FolderRefused":
		case "SnapshotUnreached":
			return "order"
		case "SurveyFailed":
		case "LocksUnread":
		case "RoleUnread":
		case "OwnerUnread":
		case "LockUnread":
		case "SessionUnbounded":
		case "LedgerUnread":
		case "NamespaceUnread":
		case "SignInUnread":
		case "DatabaseUnread":
			return failureFix(reason.failure, "read")
		case "StatementFailed":
			return failureFix(reason.failure, diagnosisFix[reason.diagnosis])
		case "GuardedTableUnbracketed":
		case "TransactionFailed":
		case "FileCommitRefused":
			return failureFix(reason.failure, "statement")
		case "BracketFailed":
		case "LedgerUnlocked":
		case "AdviceRefused":
			return failureFix(reason.failure, "record")
		case "LockWaitExpired":
		case "OldColourSessions":
			return "held"
		case "RecordFailed":
			return failureFix(reason.failure, reason.ledgerAbsent ? "noLedger" : "record")
		case "FileCommitLost":
			return "commit"
		case "SignInRefused":
			return "credentials"
		case "SignInUnalterable":
			return "unalterable"
		case "SignInTracked":
			return "tracked"
		case "SignInUnplanned":
			return "compile"
		case "SignInUnconnected":
			return "connection"
		case "SignInFailed":
			return failureFix(reason.failure, "signIn")
		case "DecoderUnreplicated":
			return "replication"
		case "SignalUngranted":
			return "signal"
		case "Drifted":
			return "drift"
		case "DriftUnchecked":
			return uncheckedFix(reason.failure)
		case "ProofsUnrecorded":
			return failureFix(reason.failure, "proofs")
		case "SizesUnstated":
			return failureFix(reason.failure, "sizes")
		case "VacuumAnalyzeFailed":
			return failureFix(reason.failure, "vacuumAnalyze")
		case "ReindexFailed":
			return failureFix(reason.failure, "reindex")
		case "UninstallRefused":
			return failureFix(reason.failure, uninstallFix(reason.failure))
		case "DatabaseUnfit":
			return "unfit"
		case "DatabaseRefused":
			return failureFix(reason.failure, "database")
		case "OrphansRefused":
			return failureFix(reason.failure, "orphans")
		case "OrphansUnadopted":
			return failureFix(reason.orphans.failure, "adopt")
	}
}

/**
 * A command over committed migrations or a deployment's database stopped for `reason`, one of the reasons R the command
 * can raise, at the stage that reason stops at. An input or edit refusal is located at its first fault or edit; a
 * reason that holds a failure of the server's carries what the server said.
 */
export class MigrateError<R extends MigrateReason = MigrateReason> extends Data.TaggedError(
	"MigrateError"
)<{
	readonly reason: R
}> {
	/** Why the command stopped, one of the reasons R it can raise. */
	declare readonly reason: R

	get stage(): StageOf<R> {
		const reason: R = this.reason
		const tag: R["_tag"] = reason._tag
		return stageOf[tag]
	}

	/** What the operator does next, by the reason (MigrateFix). */
	get fix(): MigrateFix {
		return fixOf(this.reason)
	}

	/** The key of the installation the failure concerns: none for a connection or the session's role. */
	get key(): InstallationKey | undefined {
		const reason: MigrateReason = this.reason
		switch (reason._tag) {
			case "ConnectRefused":
			case "SurveyFailed":
			case "LocksUnread":
			case "StackTooShallow":
			case "BlockSizeMismatched":
			case "AdviceUnloaded":
			case "MigratorPreloads":
			case "RoleUnread":
			case "NamespaceUnread":
			case "UninstallRefused":
			case "DatabaseUnread":
			case "DatabaseRefused":
			case "OrphansRefused":
			case "OrphansUnadopted":
			case "DatabaseUnfit":
			case "SignInRefused":
			case "SignInUnalterable":
			case "SignInTracked":
			case "SignInUnread":
			case "SignInUnconnected":
			case "SignInFailed":
			case "SessionUnbounded":
				return undefined
			case "LockTableShort":
			case "OwnerUnread":
			case "OwnedByAnother":
			case "InputRefused":
			case "LockUnread":
			case "ApplyBusy":
			case "WalLevelMinimal":
			case "DecoderUnreplicated":
			case "SignalUngranted":
			case "SignInUnplanned":
			case "LedgerUncompiled":
			case "LedgerUnread":
			case "LedgerDamaged":
			case "AppliedEdited":
			case "HistoryRefused":
			case "FormerRolesUnbound":
			case "FolderRefused":
			case "SnapshotUnreached":
			case "StatementFailed":
			case "GuardedTableUnbracketed":
			case "TransactionFailed":
			case "BracketFailed":
			case "LedgerUnlocked":
			case "LockWaitExpired":
			case "OldColourSessions":
			case "AdviceRefused":
			case "RecordFailed":
			case "FileCommitRefused":
			case "FileCommitLost":
			case "Drifted":
			case "DriftUnchecked":
			case "ProofsUnrecorded":
			case "SizesUnstated":
			case "VacuumAnalyzeFailed":
			case "ReindexFailed":
				return reason.key
		}
	}

	/** Where in the schema's migrations directory the failure is. */
	get place(): MigrationPlace {
		const reason: MigrateReason = this.reason
		switch (reason._tag) {
			case "InputRefused": {
				const refused: InputRefused = reason
				return refused.place
			}
			case "AppliedEdited":
				return fileOf(reason.edits[0])
			case "FolderRefused":
			case "OldColourSessions":
				return { kind: "folder", folder: reason.folder }
			case "StatementFailed":
			case "GuardedTableUnbracketed":
				return {
					kind: "statement",
					folder: reason.folder,
					file: reason.file,
					statement: reason.statement
				}
			case "TransactionFailed":
			case "BracketFailed":
			case "FileCommitRefused":
				return fileOf(reason)
			case "LockWaitExpired":
				return reason.at.kind === "catalog" ? directory : reason.at
			case "LedgerUnlocked":
			case "AdviceRefused":
			case "RecordFailed":
			case "FileCommitLost":
				return reason.at
			case "LockTableShort":
				return reason.at.kind === "file"
					? { kind: "file", folder: reason.at.folder, file: reason.at.file }
					: directory
			case "ConnectRefused":
			case "SurveyFailed":
			case "LocksUnread":
			case "StackTooShallow":
			case "BlockSizeMismatched":
			case "AdviceUnloaded":
			case "MigratorPreloads":
			case "RoleUnread":
			case "OwnerUnread":
			case "OwnedByAnother":
			case "LockUnread":
			case "ApplyBusy":
			case "WalLevelMinimal":
			case "DecoderUnreplicated":
			case "SignalUngranted":
			case "LedgerUncompiled":
			case "SessionUnbounded":
			case "LedgerUnread":
			case "LedgerDamaged":
			case "HistoryRefused":
			case "FormerRolesUnbound":
			case "SnapshotUnreached":
			case "Drifted":
			case "DriftUnchecked":
			case "ProofsUnrecorded":
			case "SizesUnstated":
			case "VacuumAnalyzeFailed":
			case "ReindexFailed":
			case "NamespaceUnread":
			case "UninstallRefused":
			case "DatabaseUnread":
			case "DatabaseRefused":
			case "OrphansRefused":
			case "OrphansUnadopted":
			case "DatabaseUnfit":
			case "SignInRefused":
			case "SignInUnalterable":
			case "SignInTracked":
			case "SignInUnplanned":
			case "SignInUnread":
			case "SignInUnconnected":
			case "SignInFailed":
				return directory
		}
	}

	/**
	 * What the server said of the failure the reason holds, wherever it holds one: a statement's or a read's refusal,
	 * the report the server ended the session with, or its refusal of the migration identity's startup; nothing for a
	 * reason that holds no failure of the server's.
	 */
	get server(): ServerReport {
		const reason: MigrateReason = this.reason
		switch (reason._tag) {
			case "SurveyFailed":
			case "LocksUnread":
			case "RoleUnread":
			case "OwnerUnread":
			case "LockUnread":
			case "SessionUnbounded":
			case "LedgerUnread":
			case "StatementFailed":
			case "GuardedTableUnbracketed":
			case "TransactionFailed":
			case "BracketFailed":
			case "LedgerUnlocked":
			case "AdviceRefused":
			case "RecordFailed":
			case "FileCommitRefused":
			case "ProofsUnrecorded":
			case "SizesUnstated":
			case "VacuumAnalyzeFailed":
			case "ReindexFailed":
			case "NamespaceUnread":
			case "UninstallRefused":
			case "DatabaseUnread":
			case "DatabaseRefused":
			case "OrphansRefused":
			case "DecoderUnreplicated":
			case "SignInUnread":
			case "SignInFailed":
				return serverReport(reason.failure)
			case "SignalUngranted":
				return noServerReport
			case "OrphansUnadopted":
				return serverReport(reason.orphans.failure)
			case "FormerRolesUnbound":
				return reason.fault.kind === "unread" ? serverReport(reason.fault.failure) : noServerReport
			case "ConnectRefused":
			case "SignInUnconnected":
				return startupReport(reason.refusal)
			case "DriftUnchecked": {
				const unchecked: DriftUnchecked = reason
				return unchecked.server
			}
			case "StackTooShallow":
			case "BlockSizeMismatched":
			case "AdviceUnloaded":
			case "MigratorPreloads":
			case "LockTableShort":
			case "OwnedByAnother":
			case "InputRefused":
			case "ApplyBusy":
			case "WalLevelMinimal":
			case "LedgerUncompiled":
			case "LedgerDamaged":
			case "AppliedEdited":
			case "HistoryRefused":
			case "FolderRefused":
			case "SnapshotUnreached":
			case "FileCommitLost":
			case "LockWaitExpired":
			case "OldColourSessions":
			case "Drifted":
			case "SignInRefused":
			case "SignInUnalterable":
			case "SignInTracked":
			case "SignInUnplanned":
			case "DatabaseUnfit":
				return noServerReport
		}
	}

	override get message(): string {
		return `the migration stopped at stage ${this.stage}: ${this.reason.message}`
	}
}

/** The MigrateError of `reason`, typed by it. */
export const stopped = <R extends MigrateReason>(reason: R): MigrateError<R> =>
	new MigrateError({ reason })
