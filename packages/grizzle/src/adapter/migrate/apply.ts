import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	Array as Arr,
	Clock,
	Effect,
	Number as Num,
	Option,
	Order,
	Result,
	type FileSystem,
	type Path,
	type Scope,
	type Stdio,
	String as Str
} from "effect"
import {
	driftCheck,
	type DriftFolder,
	driftTransaction,
	type DriftVerdict,
	environmentRead,
	heldProofs,
	ledgerMismatches,
	type ProofRow,
	proofRowsRead,
	proofsExistRead,
	proofsPresence,
	replayBound,
	type ReplayRange,
	serverEnvironment
} from "#adapter/admission/drift.ts"
import {
	blockSizeColumn,
	blockSizeRefusal,
	stackDepthColumn,
	stackDepthRequired,
	stackTooShallow
} from "#adapter/admission/expectation.ts"
import type {
	BatchFailure,
	CatalogRowRefused,
	InputTooLarge,
	ReportedText,
	ServerError,
	StatementTooLarge
} from "#adapter/errors/failures.ts"
import {
	AdviceRefused,
	type ApplyReason,
	BracketFailed,
	type ConnectRefused,
	type DriftCheckReason,
	Drifted,
	type DriftReason,
	DriftUnchecked,
	FileCommitLost,
	FileCommitRefused,
	FolderRefused,
	GuardedTableUnbracketed,
	HistoryRefused,
	InputRefused,
	LedgerDamaged,
	LedgerUncompiled,
	LedgerUnlocked,
	LedgerUnread,
	SessionUnbounded,
	type LockedTransaction,
	type LockHolder,
	LockTableExhausted,
	LockTableShort,
	LockWaitExpired,
	type MigrateError,
	type MigrateReason,
	MigratorPreloads,
	OldColourSessions,
	OrphansUnadopted,
	OwnedByAnother,
	OwnerUnread,
	ProofsUnrecorded,
	RecordFailed,
	type RecordPlace,
	ReplayRefused,
	RoleUnread,
	SignInUnplanned,
	StackTooShallow,
	StatementFailed,
	type StatementFailure,
	stopped,
	SurveyFailed,
	type TargetReason,
	TransactionFailed,
	FormerRolesUnbound,
	SignalUngranted
} from "#adapter/migrate/errors.ts"

import { bindFormerRoles, type StatedFormerSpace } from "#adapter/migrate/former-roles.ts"
import { awaitGo, type Ready } from "#adapter/migrate/ready.ts"
import {
	type CommittedTarget,
	filledTarget,
	movedRoles,
	type ParsedFile,
	stepFile,
	type TargetFolder,
	writtenStatement,
	type ParsedFolder,
	type ParsedTarget
} from "#adapter/migrate/input.ts"

import { ownSettingsQuery, settingsQuery, type StoredSetting } from "#adapter/admission/roles.ts"
import { toResult } from "#adapter/engine.ts"
import { AdviceUnloaded } from "#adapter/errors/execution.ts"
import { lockedStep, lockHeld, type TriedLock } from "#adapter/migrate/apply-lock.ts"
import {
	adviceSet,
	entryRecord,
	fileRecord,
	filesBefore,
	folderRecord,
	headRecord,
	installedLedger,
	type LedgerRead,
	ledgerExistsRead,
	ledgerPresence,
	ledgerRowsRead,
	ledgerStateOf,
	formerLedgerRead,
	formerRunRead,
	formerStatementsFor,
	runExistsRead,
	runPresence,
	runRecord,
	statementsFor
} from "#adapter/migrate/ledger.ts"
import {
	attributeGrantColumn,
	decoderRole,
	grantReplicationRight,
	type LiveDecoder,
	liveSourceRefusal,
	membershipGrantColumn,
	replicationGivenOf,
	type WalLevel,
	walLevelColumn,
	walLevelOf
} from "#adapter/migrate/live.ts"
import {
	lockTableCapacity,
	lockTableColumns,
	lockTableOf,
	type LockTableSettings
} from "#adapter/migrate/locks.ts"
import { orphanedRoles, orphansDroppedOf } from "#adapter/migrate/orphans.ts"
import { type ApplyPlan, planApply, runFiles } from "#adapter/migrate/plan.ts"
import {
	apartRow,
	apartRows,
	decidingFailure,
	connectionInstallation,
	type MigrationConnection,
	type MigrationSession,
	type FileStage,
	openMigrationSession,
	proofsStage,
	type StagedStatement
} from "#adapter/migrate/session.ts"
import {
	applySignIns,
	resolveSignIns,
	type SignInFacts,
	signInFactsOf,
	signInFactsRead,
	unalterableRead,
	snapshotLogins
} from "#adapter/migrate/sign-in.ts"
import { sizesUnknown } from "#adapter/migrate/statistics.ts"
import {
	type ApartAnswer,
	type BatchStatement,
	oneShotStatement,
	sentAnswer
} from "#adapter/wire/batch.ts"
import { booleanCell, type CatalogQuery } from "#adapter/wire/statement.ts"
import { reportedOwner } from "#adapter/witness/keylaw.ts"
import type {
	EmittedText,
	InstallationKey,
	LawId,
	ObjectName,
	SchemaFingerprint
} from "#compiler/plan/common.ts"
import {
	autovacuumProbe,
	C,
	checkpoint,
	createsTable,
	dataStepBracket,
	draftedWhole,
	emitCatalog,
	emptyFingerprint,
	firstLedgerPlace,
	folderLawsOf,
	type FolderPlaces,
	folderPlaces,
	type FolderStep,
	folderStep,
	type FormerLedger,
	formerLedgerName,
	formerRunName,
	historyFault,
	immutableTriggerName,
	internalsSchema,
	type LedgerPlace,
	ledgerRunTableName,
	ledgerTableName,
	loadedModuleColumns,
	lockTimeoutStatement,
	malformedArtifact,
	metaSource,
	metaTarget,
	type PlanAdvice,
	planAdviceModule,
	proofsIdent,
	proofStatements,
	recheckNameAt,
	replayLocks,
	runStep,
	type RunVerdict,
	sqlstateClass,
	sqlstates,
	statementOrigin,
	type StepFile,
	textArrayParam,
	textParam,
	parseFolderName
} from "#compiler/plan/migrate.ts"
import type {
	FolderLaws,
	FormerSpace,
	InstallationNames,
	ProofStatements,
	RecordedStanding
} from "#compiler/plan/migration.ts"
import { crossingMigrationName } from "#compiler/plan/migration.ts"
import type { DeploySnapshot, LedgerState, LedgerStatements } from "#compiler/plan/serve.ts"

/**
 * `grizzle migrate`: the apply runner.
 *
 * The command line reads each declared schema's snapshot.json and migration folders and calls applyMigrations with
 * the migration identity's connection: the CLI does the filesystem work, then calls adapter/migrate. Every step sends
 * its statements together, in one flight (session.ts), a step that commits a transaction its COMMIT with them
 * (wire/batch.ts runEntered). Before any statement of any folder runs:
 *
 * 1. Input (input.ts), for every schema, before anything is read: each folder's name, meta.json and files read as
 *    drafted; no file controls the transaction itself.
 * 2. The survey step, one flight for every schema under its apply lock: the session's role, the server's settings and whether its backend
 *    loaded pg_plan_advice, its role's own stored settings, then for each schema its owner, its apply lock, its
 *    ledger and its proofs, each statement apart. Where a schema's snapshot records its planAdvice `pinned`
 *    (requiredAdvice, libraryRefusal), the session must have loaded the library, by the modules its backend loaded, and its
 *    role must store no session_preload_libraries of its own, so that every login's session, which takes the
 *    database's and the server's, loads it too (AdviceUnloaded, MigratorPreloads): a statement the server plans without
 *    it ignores the advice grizzle carries, and a function's advice is parsed as its CREATE FUNCTION runs only where the
 *    library is loaded. Where it is `absent`, neither is required, and no file's transaction sets advice (`advised`). Its answers are judged for each schema in the order given:
 *    - Identity. Migrations run as the migration identity, which owns the schema: the role that connects, whatever its
 *      name, for neither the snapshot nor the drafted SQL names it. A schema that exists must be the session role's;
 *      one that does not yet is created by the first migration, and so the role's. Anything else is refused.
 *    - The apply lock (apply-lock.ts), so two applies of one schema never interleave their files: a second apply is
 *      refused rather than waiting. Every lock is tried first in the flight and the ledger read after it, so under it
 *      when it is taken; a refused apply's read is discarded. Every lock taken is released when the apply ends, in one
 *      step, and with the session in any case.
 *    - The ledger (ledger.ts), its absence read as the schema's empty snapshot, and the plan (plan.ts): which folders
 *      are applied, which resumes, which run; an out-of-order folder, a source that is not the latest target, a chain
 *      that does not end at the known snapshot, or an unresolved marker refuses the apply.
 *
 * Then every planned file runs, folder by folder:
 *
 * - a transactional file: one transaction, BEGIN ISOLATION LEVEL READ COMMITTED (migrate/session.ts fileTransaction), the
 *   ledger's ACCESS EXCLUSIVE lock, each statement in order, each run of statements a person wrote that no bracket of
 *   the draft's own holds inside a data step's bracket (fileSteps), then the folder's row where the ledger does not
 *   hold it yet (FolderLedger), the folder's row as the file enters it (ledger/ledger.ts enterFile: the target and
 *   meta.json of the draft that runs it, a redraft's among them, and the files started with it) and the file's row,
 *   then COMMIT, in the same flight;
 *   any failure rolls the whole file back, its rows with it;
 * - a no-transaction file (`-- grizzle: no-transaction` first): its folder's row, where the ledger does not hold it
 *   yet, and the folder's row as the file enters it, the file counted started, under the ledger's lock, in a
 *   transaction of its own, so the ledger records the folder stopped within the file while its statements run and a
 *   redraft cannot resume over them (deploy/ledger/decide.ts); then each statement alone, in autocommit, in a step of
 *   its own; then the rows, under the lock, in a transaction of their own that runs none of its statements and sets
 *   no plan advice. Each statement is a step because
 *   whether it runs depends on the answer of the one before it: a failure stops at the failing statement, so a failed
 *   CREATE INDEX CONCURRENTLY never lets a later statement run, and a rerun runs the file again from its first
 *   statement, which only a file whose every statement is drafted makes safe, so a folder stopped within any other is
 *   refused (deploy/ledger/decide.ts resumed, render/folder.ts draftedWhole);
 * - a folder with no file (an untouched custom migration) records its folder row alone, under the lock.
 *
 * The fence (physical/ddl/ledger.ts snapshotGuardDdl). Every transaction that writes the ledger takes its ACCESS
 * EXCLUSIVE lock first, before any statement of its file, except before the ledger exists, which the schema's first
 * file creates: the lock waits for the Db transactions holding the ledger's ACCESS SHARE lock, and refuses every new one
 * at once, and a folder whose row the ledger holds unfinished refuses them between files. So from the first transaction
 * of a folder until its last commits, no Db call runs and no Db opens: the operator's command waits, never the
 * application.
 *
 * A file's row is written after its statements and inside its transaction, so the ledger says exactly which files
 * committed, and a rerun after any failure, a lost COMMIT acknowledgement included, resumes at the first file without
 * a row. Statements are the file's own, split by the drafted files' splitter, sent as unnamed statements; the runner
 * adds nothing to them, and sets no statement_timeout or lock_timeout.
 *
 * Finally, the drift check (adapter/admission/drift.ts), for every schema and also when nothing was pending, one
 * flight each: the ledger's two reads apart, then the check's transaction, which replays the snapshot's objects into a
 * scratch schema, reads both through PostgreSQL's own deparse in one snapshot, and rolls back. The ledger's latest
 * complete target is the known snapshot with no partial folder, the schema's objects are described exactly as the
 * replayed ones (a constraint not validated and an index not valid included), the role schemas' views alike, and every
 * login's and role's login, settings, privileges, memberships and policies and the database's defaults are the
 * snapshot's. Drift is refused with every mismatch (edits
 * are allowed, drift is not).
 *
 * Last, each schema's tables and indexes that pg_class counts empty (reltuples 0), as a VACUUM during a load leaves them,
 * are stated of unknown size (statistics.ts sizesUnknown), one statement apart, also when nothing was pending, so a
 * keyed read the planner prices without plan advice probes its key rather than a filter through the index made last.
 *
 * What an apply did to one schema.
 */
export interface SchemaApplyReport {
	/** The key of the installation applied. */
	readonly key: InstallationKey
	/** The latest applied target before and after. */
	readonly before: SchemaFingerprint
	readonly after: SchemaFingerprint
	readonly applied: ReadonlyArray<{
		readonly folder: string
		/** What the folder is to the snapshots before it (deploy/ledger/compat.ts FolderStep), derived from its files. */
		readonly step: FolderStep
		readonly files: ReadonlyArray<string>
		readonly resumed: boolean
	}>
	/** Each crossing the apply ran, by its folder, with the logins' other sessions its TerminateLogins ended
	 * (`grizzle.terminated`, set by its transaction and read on the session once it committed). */
	readonly crossings: ReadonlyArray<{ readonly folder: string; readonly terminated: number }>
}

const roleName = ([name]: ReadonlyArray<string>): string | undefined => name

/**
 * The session's role, the server's max_stack_depth in kilobytes (admission/expectation.ts stackDepthColumn), its block
 * size in bytes (blockSizeColumn) and its wal_level (live.ts walLevelOf), whether its backend loaded pg_plan_advice
 * (adviceLoadedColumn), and what the session's role may give a decoder login (live.ts replicationGivenOf).
 */
interface SessionRow {
	readonly user: string
	readonly stackDepth: string
	readonly blockSize: string
	readonly adviceLoaded: boolean
	readonly walLevel: WalLevel
	readonly given: C.ReplicationGiven
	/** The six settings that size the server's lock table (locks.ts), which the apply's largest transaction must fit. */
	readonly lockTable: LockTableSettings
}

const loadedModules = C.fromFunction(
	C.catalogCall("pg_get_loaded_modules", []),
	"m",
	loadedModuleColumns,
	false
)

/**
 * Whether the session's backend loaded pg_plan_advice, by the modules it loaded, as the snapshot guard's first refusal
 * reads them (engine physical/ddl/ledger.ts adviceLoaded), never by a setting, which a placeholder answers whatever the
 * session loaded.
 */
const adviceLoadedColumn: C.CatalogExpr = C.asText(
	C.exists(
		C.query(
			[C.bool(true)],
			[loadedModules.item],
			[C.eq(loadedModules.col(loadedModuleColumns[0]), C.text(planAdviceModule))]
		)
	)
)

const sessionRead: CatalogQuery<SessionRow> = {
	sql: emitCatalog(
		C.query(
			[
				C.asText(C.currentUser),
				stackDepthColumn,
				blockSizeColumn,
				adviceLoadedColumn,
				walLevelColumn,
				attributeGrantColumn,
				membershipGrantColumn,
				...lockTableColumns
			],
			[],
			[]
		)
	),
	what: "a role name, nine settings, a loaded library and two privileges",
	row: (cells) => {
		const [user, stackDepth, pageBytes, , walLevelText, , , ...table] = cells
		const walLevel = Option.fromNullishOr(walLevelText).pipe(
			Option.flatMap(walLevelOf),
			Option.getOrUndefined
		)
		const lockTable = Option.getOrUndefined(lockTableOf(table))
		const adviceLoaded = booleanCell(cells, 3)
		const attributeGranted = booleanCell(cells, 5)
		const membershipGranted = booleanCell(cells, 6)
		return user === undefined ||
			stackDepth === undefined ||
			pageBytes === undefined ||
			walLevel === undefined ||
			lockTable === undefined ||
			adviceLoaded === undefined ||
			attributeGranted === undefined ||
			membershipGranted === undefined
			? undefined
			: {
					user,
					stackDepth,
					blockSize: pageBytes,
					adviceLoaded,
					walLevel,
					given: replicationGivenOf(attributeGranted, membershipGranted),
					lockTable
				}
	}
}

/** The settings that size the server's lock table (locks.ts), read after a refusal. */
const lockTableRead: CatalogQuery<LockTableSettings> = {
	sql: emitCatalog(C.query(lockTableColumns, [], [])),
	what: "six settings",
	row: (cells) => Option.getOrUndefined(lockTableOf(cells))
}

/**
 * A server's refusal of a statement of a migration's transaction, a file's, the drift check's replay or an
 * uninstall's (uninstall.ts), as the migration states it: a 53200, which a transaction that creates more objects than the server's lock table holds meets, is the
 * table exhausted (LockTableExhausted), its settings read in the same session once the transaction rolled back, one
 * statement apart on the failure path alone; any other refusal is itself.
 */
export const refusalOf = (
	session: MigrationSession,
	error: ServerError
): Effect.Effect<ServerError | LockTableExhausted> =>
	error.sqlstate !== sqlstates.outOfMemory
		? Effect.succeed(error)
		: session.apart([oneShotStatement(lockTableRead.sql, [])]).pipe(
				Effect.flatMap((answers) =>
					Effect.fromResult(apartRow(lockTableRead, sentAnswer(answers, 0)))
				),
				Effect.result,
				Effect.map(
					(read) =>
						new LockTableExhausted({
							error,
							table: Result.isSuccess(read)
								? { kind: "read", settings: read.success }
								: { kind: "unread", failure: read.failure }
						})
				)
			)

const namespace = C.from("pg_namespace", "n")

/** The owner of the schema $1: one row, or none before its first migration. */
const schemaOwner: CatalogQuery<string> = {
	sql: emitCatalog(
		C.query(
			[C.asText(C.catalogCall("pg_get_userbyid", [namespace.col("nspowner")]))],
			[namespace.item],
			[C.eq(namespace.col("nspname"), C.param(1, "text"))]
		)
	),
	what: "a role name",
	row: roleName
}

/**
 * The tables of the schemas $2 that carry an immutability guard of $1 (physical/ddl/immutable.ts
 * immutableTriggerName), each as `<schema>.<table>`: the tables a no-transaction custom
 * file's statement may not write, read where the file runs, under the apply lock, so a folder applied before it in the
 * same apply, which adds or drops a guard, is read as it left them. The schemas' tables are read by their namespaces
 * (sql/catalog.ts namespaceMemberCte) and each one's triggers by its oid, never a scan of pg_trigger.
 */
const guardedTables: CatalogQuery<string> = (() => {
	const g = C.from("pg_trigger", "g")
	const c = C.namespaceMembers("pg_class", "c")
	const n = C.from("pg_namespace", "n")
	return {
		sql: emitCatalog(
			C.withCtes(
				[C.namespaceMemberCte(C.namespacesNamed(C.arrayParam(2, "text")))],
				C.query(
					[C.asText(n.col("nspname")), C.asText(c.col("relname"))],
					[
						C.inNamespace(
							C.join(c.item, g.item, C.eq(g.col("tgrelid"), c.col("oid"))),
							n,
							c.col("relnamespace")
						)
					],
					[C.any(g.col("tgname"), C.arrayParam(1, "text"))]
				)
			)
		),
		what: "a guarded table",
		row: ([schema, name]) =>
			schema === undefined || name === undefined ? undefined : `${schema}.${name}`
	}
})()

/** A table of the installation a session other than the runner's holds a granted lock on, in the lock's mode as
 * pg_locks names it (lockHoldersRead). */
interface HeldTable {
	readonly holder: LockHolder
	readonly table: ObjectName
	readonly mode: string
}

/**
 * Each table of the schemas $1 a session other than this one holds a granted lock on, with the lock's mode and that
 * session: its pid, its backend's type, its role, its application name and its state, what LockWaitExpired names it
 * by. Read as the migrating role: pg_locks shows it every lock and its mode, and pg_stat_activity every session's pid,
 * but the rest of a session another role runs only under pg_read_all_stats (utils/adt/pgstatfuncs.c), an autovacuum
 * worker's among them, which reads as empty; so the runner probes a table by the mode it is held in, never by who
 * holds it (underLockWait).
 */
/**
 * The roles that may take the ledger's fence, the ledger $1.$2's readers that can log in and are no superuser: every
 * login of the installation (physical/ddl/roles.ts, SELECT on the ledger and its head, the fence every Db transaction
 * takes), and the migration identity, which owns it. What bounds the queued ledger lock (underLockWait): each such
 * login's stored transaction_timeout, its SLA's (physical/ddl/startup.ts slaSettings), ends every Db transaction that
 * holds the fence within it.
 */
const fenceRolesRead: CatalogQuery<string> = (() => {
	const r = C.from("pg_roles", "r")
	const c = C.from("pg_class", "c")
	const n = C.from("pg_namespace", "n")
	return {
		sql: emitCatalog(
			C.query(
				[C.asText(r.col("rolname"))],
				[r.item, c.item, n.item],
				[
					C.eq(c.col("relnamespace"), n.col("oid")),
					C.eq(n.col("nspname"), C.param(1, "text")),
					C.eq(c.col("relname"), C.param(2, "text")),
					C.eq(r.col("rolcanlogin"), C.bool(true)),
					C.eq(r.col("rolsuper"), C.bool(false)),
					C.eq(
						C.catalogCall("has_table_privilege", [r.col("oid"), c.col("oid"), C.text("SELECT")]),
						C.bool(true)
					)
				]
			)
		),
		what: "a role that may take the installation's ledger fence",
		row: ([role]) => role
	}
})()

const lockHoldersRead: CatalogQuery<HeldTable> = (() => {
	const l = C.from("pg_locks", "l")
	const c = C.from("pg_class", "c")
	const n = C.from("pg_namespace", "n")
	const a = C.from("pg_stat_activity", "a")
	return {
		sql: emitCatalog(
			C.query(
				[
					C.asText(a.col("pid")),
					C.coalesce([C.asText(a.col("backend_type")), C.text("")]),
					C.coalesce([C.asText(a.col("usename")), C.text("")]),
					C.coalesce([C.asText(a.col("application_name")), C.text("")]),
					C.coalesce([C.asText(a.col("state")), C.text("")]),
					C.asText(n.col("nspname")),
					C.asText(c.col("relname")),
					C.asText(l.col("mode"))
				],
				[l.item, c.item, n.item, a.item],
				[
					C.eq(l.col("relation"), c.col("oid")),
					C.eq(c.col("relnamespace"), n.col("oid")),
					C.eq(l.col("pid"), a.col("pid")),
					C.eq(l.col("granted"), C.bool(true)),
					C.ne(a.col("pid"), C.catalogCall("pg_backend_pid", [])),
					C.any(n.col("nspname"), C.arrayParam(1, "text"))
				]
			)
		),
		what: "a session holding a lock on the installation's tables",
		row: ([pid, backend, user, application, state, schema, name, mode]) =>
			pid === undefined ||
			backend === undefined ||
			user === undefined ||
			application === undefined ||
			state === undefined ||
			schema === undefined ||
			name === undefined ||
			mode === undefined
				? undefined
				: {
						holder: { pid: Number(pid), backend, user, application, state },
						table: { schema, name },
						mode
					}
	}
})()

/**
 * The server's deadlock_timeout in milliseconds, pg_settings' own unit for it: how long PostgreSQL lets a lock wait
 * before it checks the wait for a cycle, the interval the apply runner tries a refused NOWAIT lock again at (runFile).
 */
const deadlockTimeoutRead: CatalogQuery<number> = (() => {
	const st = C.from("pg_settings", "s")
	return {
		sql: emitCatalog(
			C.query(
				[C.asText(st.col("setting"))],
				[st.item],
				[C.eq(st.col("name"), C.text("deadlock_timeout"))]
			)
		),
		what: "the server's deadlock_timeout",
		row: ([setting]) => (setting === undefined ? undefined : Number(setting))
	}
})()

/** The mode an autovacuum worker holds its table in, as pg_locks names it (VACUUM's and ANALYZE's lock). */
const autovacuumMode = "ShareUpdateExclusiveLock"

/**
 * A transaction of the apply runner, `attempt`, under the run's lock wait (LockWait). It takes every lock it needs
 * first, NOWAIT, the ledger's and a crossing's (relocate.ts upFront): a conflict refuses it at once (55P03,
 * `lockRefused`), rolled back holding nothing, so it never waits in a lock's queue, where every Db transaction's fence
 * (ACCESS SHARE NOWAIT) behind it would be refused; and it is tried again each deadlock_timeout until the wait ends,
 * then refused LockWaitExpired naming the sessions holding the installation's tables (the schemas `levels`). Any other
 * failure is `failed`'s.
 *
 * A NOWAIT request never waits, so PostgreSQL never cancels an autovacuum worker for it: only a waiter's deadlock check
 * does, once it has waited deadlock_timeout on a worker that blocks it directly and is not preventing wraparound
 * (storage/lmgr/proc.c ProcSleep). So after a refusal, every table held in an autovacuum worker's mode, SHARE UPDATE
 * EXCLUSIVE, is probed, in a transaction of the runner's own that holds no other lock (deploy/ledger/ledger.ts
 * autovacuumProbe): that same mode, which waits on the holder and conflicts with no read or write, so no Db transaction
 * is refused while it waits, bounded by a lock_timeout of twice deadlock_timeout, the check's own interval and one more
 * for the worker's abort; the attempt is then tried again at once. The probe reads the holder by its mode alone
 * (lockHoldersRead), so PostgreSQL decides what it cancels: an autovacuum worker not preventing wraparound; any other
 * holder (one preventing wraparound, a VACUUM a person runs) outlasts the probe, which ends refused holding nothing,
 * and the tries go on, the holder named where the wait ends.
 *
 * The first attempt is queued, never NOWAIT: NOWAIT tries alone starve where served transactions overlap without a gap,
 * each holding the ledger's fence at every try. So the attempt is made first in the ledger's queue (LedgerLock
 * `queued`), under a lock_timeout of B, the longest stored transaction_timeout of the roles that may take the fence
 * (fenceRolesRead: the installation's logins, each bounded by its SLA, physical/ddl/startup.ts slaSettings), the lock
 * wait at most; the lock wait where no such role stores one. PostgreSQL 19 grants no later request that conflicts with
 * a waiter's mode ahead of it (lock.c LockAcquireExtended: a request whose mode conflicts with lock->waitMask waits, or
 * is refused NOWAIT), so every Db transaction's fence (ACCESS SHARE NOWAIT) arriving after the queued lock is refused at
 * once, 55P03, as Migrating, which a caller retrying typed staleness waits out; and the queued lock is granted once the
 * fences held before it end, every one within B. So the exclusive wait is at most B and the lock wait, and a reader is
 * refused for at most that and the crossing's span after it. A holder of no such bound (a person's session, a VACUUM)
 * outlasts it: the queued attempt is then refused 55P03 at its lock_timeout, holding nothing, and the NOWAIT tries and
 * the autovacuum probes above go on until the lock wait ends.
 */
const underLockWait = <E>(
	session: MigrationSession,
	key: InstallationKey,
	at: RecordPlace,
	levels: ReadonlyArray<string>,
	ledger: ObjectName,
	lockWait: LockWait,
	attempt: (lock: LedgerLock) => Effect.Effect<void, E>,
	lockRefused: (failure: E) => boolean,
	failed: (failure: E) => Effect.Effect<never, MigrateError<ApplyReason>>
): Effect.Effect<void, MigrateError<ApplyReason>> => {
	const unread = (failure: StatementFailure) => stopped(new LedgerUnread({ key, failure }))
	/** The installation's tables other sessions hold a lock on, read once a try is refused. */
	const held = session
		.apart([oneShotStatement(lockHoldersRead.sql, [textArrayParam(levels)])])
		.pipe(
			Effect.flatMap((answers) =>
				Effect.fromResult(apartRows(lockHoldersRead, sentAnswer(answers, 0)))
			),
			Effect.mapError(unread)
		)
	/** The server's deadlock_timeout, the interval a refused try is tried again at. */
	const interval = session.apart([oneShotStatement(deadlockTimeoutRead.sql, [])]).pipe(
		Effect.flatMap((answers) =>
			Effect.fromResult(apartRow(deadlockTimeoutRead, sentAnswer(answers, 0)))
		),
		Effect.mapError(unread)
	)
	/** The probe of each table held in an autovacuum's mode (see above), one transaction a table, in name order, so it
	 * never holds one table's lock while it waits on another's; refused or granted alike. */
	const probe = (workers: Arr.NonEmptyReadonlyArray<HeldTable>, step: number) =>
		Effect.forEach(
			Arr.dedupeWith(
				Arr.sort(
					Arr.map(workers, (w) => w.table),
					Order.mapInput(Order.String, (t: ObjectName) => `${t.schema}.${t.name}`)
				),
				(a, b) => a.schema === b.schema && a.name === b.name
			),
			(table) =>
				Effect.ignore(
					session.transaction(
						Arr.map(autovacuumProbe(table, 2 * step), (sql) => ({
							stage: lockStage,
							statement: oneShotStatement(sql.text, [])
						}))
					)
				),
			{ discard: true }
		)
	/**
	 * B, the longest positive transaction_timeout, in milliseconds, any role that may take the ledger's fence stores
	 * (fenceRolesRead, settingsQuery): none where none stores one.
	 */
	const fenceBound = session
		.apart([oneShotStatement(fenceRolesRead.sql, [textParam(ledger.schema), textParam(ledger.name)])])
		.pipe(
			Effect.flatMap((answers) => Effect.fromResult(apartRows(fenceRolesRead, sentAnswer(answers, 0)))),
			Effect.mapError(unread),
			Effect.flatMap((roles) =>
				Arr.isReadonlyArrayNonEmpty(roles)
					? session
							.apart(Arr.map(roles, (role) => oneShotStatement(settingsQuery.sql, [textParam(role)])))
							.pipe(
								Effect.flatMap((answers) =>
									Effect.forEach(roles, (_, i) =>
										Effect.fromResult(apartRows(settingsQuery, sentAnswer(answers, i)))
									)
								),
								Effect.mapBoth({
									onSuccess: (settings) => {
										const bounds = Arr.getSomes(Arr.map(settings, (one) => boundOfSettings([one])))
										return Arr.isReadonlyArrayNonEmpty(bounds)
											? Option.some(Arr.max(bounds, Num.Order))
											: Option.none<number>()
									},
									onFailure: unread
								})
							)
					: Effect.succeed(Option.none<number>())
			)
		)
	/**
	 * The attempt under `lock`, tried since `started` (the clock's milliseconds), waited the time since then: the queued
	 * attempt first, then NOWAIT tries (see above).
	 */
	const tried = (started: number, lock: LedgerLock): Effect.Effect<void, MigrateError<ApplyReason>> =>
		Effect.catch(attempt(lock), (failure: E) =>
			lockRefused(failure)
				? Effect.flatMap(
						Effect.all([interval, held, Clock.currentTimeMillis]),
						([step, tables, now]) => {
							const waited = now - started
							const workers = Arr.filter(tables, (t) => t.mode === autovacuumMode)
							const hold = lockWait.millis - waited
							const nowait: LedgerLock = { kind: "nowait", hold }
							return waited + step > lockWait.millis
								? new LockWaitExpired({
										key,
										at,
										waitedMillis: waited,
										holders: Arr.dedupeWith(
											Arr.map(tables, (t) => t.holder),
											(x, y) => x.pid === y.pid
										)
									}).pipe(stopped, Effect.fail)
								: Arr.isReadonlyArrayNonEmpty(workers)
									? probe(workers, step).pipe(Effect.andThen(tried(started, nowait)))
									: Effect.sleep(step).pipe(Effect.andThen(tried(started, nowait)))
						}
					)
				: failed(failure)
		)
	return Effect.flatMap(Effect.all([fenceBound, Clock.currentTimeMillis]), ([bound, started]) =>
		tried(
			started,
			{
				kind: "queued",
				millis: Math.min(Option.getOrElse(bound, () => lockWait.millis), lockWait.millis),
				hold: lockWait.millis
			}
		)
	)
}

/** A transaction's failure with the way its ledger's lock was taken, which places the statement it names (LedgerLock). */
interface Tried<F> {
	readonly lock: LedgerLock
	readonly failure: F
}

/**
 * How a transaction of the apply runner takes the ledger's lock (underLockWait): NOWAIT, refused at once where another
 * session holds it; or `queued`, once, in the ledger's queue under a lock_timeout of `millis`; and `hold`, the rest of
 * the run's lock wait, the lock_timeout every statement after it runs under (ledgerLockTexts, lockTimeoutStatement), so
 * none waits unbounded on another lock while the transaction holds the ledger.
 */
type LedgerLock =
	| { readonly kind: "nowait"; readonly hold: number }
	| { readonly kind: "queued"; readonly millis: number; readonly hold: number }

/**
 * The longest positive transaction_timeout, in milliseconds, the stored settings of each role in `settings` hold, one
 * list a role (settingsQuery): its own in the current database where it holds one, else its own; none where a role
 * holds none, which bounds no transaction of it.
 */
const boundOfSettings = (
	settings: ReadonlyArray<ReadonlyArray<StoredSetting>>
): Option.Option<number> => {
	const bounds = Arr.map(settings, (stored) => {
		const timeouts = Arr.filter(stored, (s) => s.parameter === "transaction_timeout")
		const chosen = Arr.findFirst(timeouts, (s) => s.scope === "roleInDatabase").pipe(
			Option.orElse(() => Arr.head(timeouts))
		)
		return chosen.pipe(
			Option.map((s) => Number(s.value)),
			Option.filter((millis) => Number.isSafeInteger(millis) && millis > 0)
		)
	})
	const found = Arr.getSomes(bounds)
	return Arr.every(bounds, Option.isSome) && Arr.isReadonlyArrayNonEmpty(found)
		? Option.some(Arr.max(found, Num.Order))
		: Option.none()
}

/**
 * The re-checks of a data step in the schemas $1, by schema and name: each function named $2, the re-check's name
 * where the ledger stands (recheckNameAt; physical/ddl/recheck.ts), one a level at most. What a custom migration's data step calls after
 * its statements, read where the step runs, under the apply lock, as its stand-ups are.
 */
const installedRechecks: CatalogQuery<ObjectName> = (() => {
	const f = C.from("pg_proc", "f")
	const n = C.from("pg_namespace", "n")
	return {
		sql: emitCatalog(
			C.query(
				[C.asText(n.col("nspname")), C.asText(f.col("proname"))],
				[f.item, n.item],
				[
					C.eq(f.col("pronamespace"), n.col("oid")),
					C.eq(C.asText(f.col("proname")), C.param(2, "text")),
					C.any(n.col("nspname"), C.arrayParam(1, "text"))
				]
			)
		),
		what: "a data step's re-check",
		row: ([schema, name]) =>
			schema === undefined || name === undefined ? undefined : { schema, name }
	}
})()

/**
 * A schema planned from the survey's answers: its target as parsed before any session opened (Checked), the drift check
 * and the proofs it records read from that one value; its plan; whether its ledger existed; and whether it held a proof.
 * A list of plans surveyAll answers fits the server's lock table (lockTableHolds).
 */
interface Planned {
	readonly checked: Checked
	readonly plan: ApplyPlan
	/** Whether the ledger existed when the apply read it, under its apply lock. */
	readonly ledger: LedgerTable
	/** Where the ledger stood when the apply read it (LedgerAt): where a former layout laid it (FormerLedger) only before
	 * the crossing carries it into the internals schema. */
	readonly at: LedgerAt
	/** Whether the ledger's run existed when the apply read it (Standing `run`). */
	readonly run: "absent" | "present"
	/**
	 * The proofs it held when the apply read them, under its apply lock, by object (admission/drift.ts heldProofs): none
	 * where its proofs' table is absent, before its first migration, or empty, after a migration whose drift check never
	 * recorded what it proved (a refusal, an interruption). The drift check after its files reads them, since no file
	 * writes them (DriftProofs `surveyed`).
	 */
	readonly proofs: ReadonlyMap<string, ProofRow>
	/** The locks its drift check's replay holds at most (admission/drift.ts replayBound, deploy/locks/demand.ts
	 * replayLocks): every object its held proofs do not prove, and what each is created after. */
	readonly replay: number
}

/**
 * A schema's target, bound to its installation's names before any session opens (checkTarget): its snapshot and its
 * committed folders as the offline parse proved them and the binding filled (ParsedTarget), which the drift check names a function's defining statement from, its ledger's and its proofs'
 * statements, its apply lock, and its live source's decoder login under the installation's role space, by the name its
 * snapshot gives it (live.ts decoderRole), none where it installs none. The one representation of a target every stage
 * reads: the survey, the plan, the drift check and the proofs it records.
 */
export interface Checked extends ParsedTarget {
	readonly statements: LedgerStatements
	/** The ledger's statements where each former layout holds it (ledger.ts formerStatementsFor): what the crossing reads
	 * and fences, and what a folder before it records into (LedgerAt). */
	readonly former: { readonly [F in FormerLedger]: LedgerStatements }
	readonly proofs: ProofStatements
	readonly decoder: LiveDecoder
	/** Every login its snapshot creates, by its role under the installation's role space (sign-in.ts snapshotLogins). */
	readonly logins: ReadonlyArray<string>
}

/**
 * A target bound with no former role bound (checkBoundTarget, FormerSpace `unbound`): what `grizzle drift` and a check
 * that runs no folder read, a folder naming a former role kept as read (input.ts TargetFolder `former`).
 */
export const checkTarget = (
	target: CommittedTarget,
	installation: InstallationNames
): Result.Result<Checked, MigrateError<TargetReason>> =>
	checkBoundTarget(target, installation, { kind: "unbound" })

const checkBoundTarget = (
	target: CommittedTarget,
	installation: InstallationNames,
	former: FormerSpace
): Result.Result<Checked, MigrateError<TargetReason>> =>
	Result.flatMap(filledTarget(target, installation, former), (parsed) =>
		Result.flatMap(statementsFor(parsed.key), (statements) =>
			Result.flatMap(formerStatementsOf(parsed.key, formerRoot(parsed.key)), (former) =>
				toResult(proofStatements(internalsSchema(parsed.key))).pipe(
					Result.mapError((error) => stopped(new LedgerUncompiled({ key: parsed.key, error }))),
					Result.flatMap((proofs) =>
						snapshotLogins(parsed.snapshot, installation.roles).pipe(
							Result.mapError((error) => stopped(new SignInUnplanned({ key: parsed.key, error }))),
							Result.map((logins) => ({
								...parsed,
								statements,
								former,
								proofs,
								decoder: decoderRole(parsed.snapshot, installation.roles),
								logins
							}))
						)
					)
				)
			)
		)
	)

/** The ledger's statements where each former layout holds it (Checked `former`). */
const formerStatementsOf = (
	key: InstallationKey,
	root: string
): Result.Result<Checked["former"], MigrateError<LedgerUncompiled>> =>
	Result.flatMap(formerStatementsFor(key, root, "rooted"), (rooted) =>
		Result.map(formerStatementsFor(key, root, "prefixed"), (prefixed) => ({ rooted, prefixed }))
	)

/**
 * The schema a former layout laid the ledger of the installation of key `key` in or after (deploy/ledger/ledger.ts
 * FormerLedger), what the crossing that carries the ledger into the internals schema reads it at: the key itself. A
 * former layout named an installation by its root level's schema, and the crossing of a record of that grizzle to this
 * one's keyed format reads its key off that schema alone (core/crossing.ts keyed), so the two are one name by
 * construction, whatever the committed snapshot's root level is named now: a draft that renames the root's schema in
 * place (QTI's `qti` to `qti_content`) leaves the folders before it reading their ledger where they laid it.
 */
const formerRoot = (key: InstallationKey): string => key

/**
 * A committed folder as the drift check reads it (DriftFolder): a filled one's statements as they run; a former one's
 * (input.ts TargetFolder `former`) as written, each variable spelled as the file spells it, since the check reads only
 * the functions a statement defines, which no role variable names.
 */
const driftFolderOf = (folder: TargetFolder): DriftFolder => {
	switch (folder.fill) {
		case "filled":
			return { name: folder.name, files: Arr.map(folder.files, stepFile) }
		case "former":
			return {
				name: folder.name,
				files: Arr.map(folder.files, (file) => ({
					name: file.name,
					statements: Arr.map(file.statements, writtenStatement)
				}))
			}
	}
}

/**
 * The space each installation's former roles are bound under, by its key (FormerSpace): `bound` where its committed
 * history's crossing renames roles the database holds (boundFormers), every other installation's `unbound`, which
 * fills no former role and keeps a folder that names one as read (input.ts TargetFolder `former`).
 */
type Formers = ReadonlyMap<InstallationKey, FormerSpace>

/** No installation's former roles bound: what a target is checked under before any session opens. */
const noFormers: Formers = new Map()

/** The space `formers` binds the former roles of the installation of key `key` under, `unbound` where none. */
const formerOf = (formers: Formers, key: InstallationKey): FormerSpace =>
	Option.getOrElse(Option.fromUndefinedOr(formers.get(key)), (): FormerSpace => ({ kind: "unbound" }))


/**
 * Each target's former roles bound on `session` (former-roles.ts bindFormerRoles) under the space `stated` adds to the
 * connection's: a target whose folders name none binds nothing; one whose former roles the database holds under exactly
 * one candidate is bound under it; one whose former roles it holds under none is bound under the connection's own space:
 * either the history's folders that create them have not run (a fresh install through a history before keys, whose
 * folders create them where the connection names them) or its crossing has run and moved them (every folder that
 * names them is applied, never run again); any other fault, a partial or an ambiguous holding, or a failed read,
 * refuses the apply before any statement runs.
 */
const boundFormers = (
	session: MigrationSession,
	targets: ReadonlyArray<CommittedTarget>,
	stated: StatedFormerSpace
): Effect.Effect<Formers, MigrateError<FormerRolesUnbound>> =>
	Effect.map(
		Effect.forEach(targets, (target) => {
			const stems = movedRoles(target)
			if (!Arr.isReadonlyArrayNonEmpty(stems)) {
				return Effect.succeed([] as ReadonlyArray<readonly [InstallationKey, FormerSpace]>)
			}
			return bindFormerRoles(session, { key: target.key, stems, stated }).pipe(
				Effect.map((bound): ReadonlyArray<readonly [InstallationKey, FormerSpace]> => [
					[target.key, { kind: "bound", space: bound.space }]
				]),
				Effect.catchIf(
					(e) => e.reason.fault.kind === "absent",
					(): Effect.Effect<ReadonlyArray<readonly [InstallationKey, FormerSpace]>> =>
						Effect.succeed([[target.key, { kind: "bound", space: session.installation.roles }]])
				)
			)
		}),
		(pairs) => new Map(Arr.flatten(pairs))
	)

/**
 * Every committed target bound to `installation` (checkTarget), in order: what migrate binds before it connects and
 * applies, and drift checks and judges by. Each was parsed once, offline (input.ts committedTarget), which no binding
 * repeats. A schema named twice is refused.
 */
const checkTargets = (
	targets: ReadonlyArray<CommittedTarget>,
	installation: InstallationNames,
	formers: Formers
): Result.Result<ReadonlyArray<Checked>, MigrateError<TargetReason>> =>
	Result.gen(function* () {
		const schemas = Arr.map(targets, (t) => t.key)
		const repeated = Arr.findFirst(schemas, (s, i) => schemas.indexOf(s) !== i)
		if (Option.isSome(repeated)) {
			return yield* new InputRefused({
				key: repeated.value,
				faults: [{ kind: "repeatedSchema" }]
			}).pipe(stopped, Result.fail)
		}
		const checked: Array<Checked> = []
		for (const t of targets) {
			checked.push(yield* checkBoundTarget(t, installation, formerOf(formers, t.key)))
		}
		return checked
	})

/**
 * The survey step's reads of one schema, apart and in the order it sends them under its apply lock (see the header,
 * apply-lock.ts lockedStep): its owner and whether its ledger and its proofs' table exist (ledger.ts ledgerExistsRead,
 * admission/drift.ts proofsExistRead). Each read's answer is at its position in this list,
 * counted from the schema's first answer, every schema sending each. A ledger's rows and whether the proofs hold one are
 * read in the step after, where each table exists (standingReads).
 */
const schemaReadOrder = [
	"owner",
	"ledger",
	"proofs",
	"run",
	"rootedLedger",
	"rootedRun",
	"prefixedLedger",
	"prefixedRun"
] as const
type SchemaRead = (typeof schemaReadOrder)[number]

/** The statements of a schema's survey reads, in schemaReadOrder. */
const schemaReads = (checked: Checked): ReadonlyArray<BatchStatement> => {
	const key = checked.key
	const root = formerRoot(checked.key)
	return [
		oneShotStatement(schemaOwner.sql, [textParam(internalsSchema(key))]),
		ledgerExistsRead(key),
		proofsExistRead(key),
		runExistsRead(key),
		formerLedgerRead(root, "rooted"),
		formerRunRead(root, "rooted"),
		formerLedgerRead(root, "prefixed"),
		formerRunRead(root, "prefixed")
	]
}

/**
 * The survey step's reads of the session, apart, before every schema's: its role, the server's settings and its loaded
 * libraries (sessionRead), then its role's own stored settings (admission/roles.ts ownSettingsQuery), then what the
 * logins' sign-in reads of the server (sign-in.ts signInFactsRead), then which of the targets' logins standing the
 * migration identity may not alter (unalterableRead), then what every proof digest digests of the server
 * (admission/drift.ts environmentRead), which bounds each schema's drift replay, then the cluster's roles nothing depends
 * on (orphans.ts orphanedRoles), which an installation the database holds no ledger of adopts.
 */
const sessionReads = (
	checked: ReadonlyArray<Checked>
): Arr.NonEmptyReadonlyArray<BatchStatement> => [
	oneShotStatement(sessionRead.sql, []),
	oneShotStatement(ownSettingsQuery.sql, []),
	oneShotStatement(signInFactsRead.sql, []),
	oneShotStatement(unalterableRead.sql, [
		textArrayParam(Arr.dedupe(Arr.flatMap(checked, (c) => c.logins)))
	]),
	environmentRead,
	oneShotStatement(orphanedRoles.sql, [])
]

/**
 * The parameter whose stored setting on the migration role decides which libraries its session loads apart from every
 * login's (MigratorPreloads).
 *
 * @formatConstant PostgreSQL's setting of the libraries a backend loads as it starts
 *   (https://github.com/postgres/postgres/blob/REL_19_0/src/backend/utils/misc/guc_parameters.dat#L2704)
 */
const sessionPreloads = "session_preload_libraries"

/**
 * The PlanAdvice the survey holds the migration session to: `pinned` where any schema it applies records it
 * (SnapshotMembers `planAdvice`), whose routines and files set advice the session must plan by; `absent` where none
 * does.
 */
const requiredAdvice = (checked: ReadonlyArray<Checked>): PlanAdvice =>
	Arr.some(checked, (c) => c.snapshot.planAdvice === "pinned") ? "pinned" : "absent"

/**
 * The survey's refusal of the migration session by the libraries it loads, under the PlanAdvice it holds it to
 * (requiredAdvice), from whether its backend loaded pg_plan_advice and its role's own stored
 * settings: under `pinned`, a session that did not load the library (AdviceUnloaded), then a role that stores its own
 * session_preload_libraries (MigratorPreloads), none where the session speaks for every login's, a login's own
 * settings being the snapshot's (admission/roles.ts), none of them this, so its sessions load what the database's
 * setting and the server's load, as this one does where its role stores none; under `absent`, none, the database
 * having no such library.
 */
const libraryRefusal: {
	readonly [M in PlanAdvice]: (
		adviceLoaded: boolean,
		own: ReadonlyArray<StoredSetting>
	) => Option.Option<AdviceUnloaded | MigratorPreloads>
} = {
	pinned: (adviceLoaded, own) => {
		const preloads = Arr.filter(own, (setting) => setting.parameter === sessionPreloads)
		return !adviceLoaded
			? Option.some(new AdviceUnloaded())
			: Arr.isReadonlyArrayNonEmpty(preloads)
				? Option.some(new MigratorPreloads({ settings: preloads }))
				: Option.none()
	},
	absent: () => Option.none()
}

/**
 * Each schema with where its answers start in the survey step: behind the session's reads, then the reads of the
 * schemas before it.
 */
const placed = (checked: ReadonlyArray<Checked>): ReadonlyArray<readonly [Checked, number]> =>
	Arr.zip(
		checked,
		Arr.scan(checked, sessionReads(checked).length, (at, c) => at + schemaReads(c).length)
	)

/** The answer of a schema's read `read`, its answers starting at `at`. */
const readAnswer = (
	answers: ReadonlyArray<ApartAnswer>,
	at: number,
	read: SchemaRead
): ApartAnswer => sentAnswer(answers, at + schemaReadOrder.indexOf(read))

/**
 * Where a schema's ledger stands: nowhere, before its first migration; in its internals schema, as this grizzle lays it
 * out; or where a former layout laid it (FormerLedger), which only the crossing's folder reads and carries into the
 * internals schema (runPlan): the survey's one reading of those layouts.
 */
type LedgerAt = "absent" | LedgerPlace

/** What a schema's survey found standing under its apply lock: where its ledger stands (LedgerAt), its proofs' table,
 * and its ledger's run where the ledger stands (ledger/ledger.ts runTable), which an installation an earlier grizzle made
 * holds none of. */
interface Standing {
	readonly ledger: LedgerAt
	readonly proofs: "absent" | "present"
	readonly run: "absent" | "present"
}

/**
 * One schema's checks from its answers in the survey step, from `at` on, and its apply lock as the step tried it
 * (`lock`): its owner, its apply lock (apply-lock.ts lockHeld), and what stands of its ledger and its proofs.
 */
const surveySchema = (
	checked: Checked,
	lock: TriedLock,
	answers: ReadonlyArray<ApartAnswer>,
	at: number,
	user: string
): Result.Result<Standing, MigrateError<ApplyReason>> =>
	Result.gen(function* () {
		const { key } = checked
		const [owner] = yield* Result.mapError(
			apartRows(schemaOwner, readAnswer(answers, at, "owner")),
			(failure) => stopped(new OwnerUnread({ key, failure }))
		)
		if (owner !== undefined && owner !== user) {
			return yield* new OwnedByAnother({ key, owner, user }).pipe(stopped, Result.fail)
		}
		yield* lockHeld(lock)
		const internals = yield* Result.mapError(
			ledgerPresence(key, readAnswer(answers, at, "ledger")),
			stopped
		)
		const rooted = yield* Result.mapError(
			ledgerPresence(key, readAnswer(answers, at, "rootedLedger")),
			stopped
		)
		const prefixed = yield* Result.mapError(
			ledgerPresence(key, readAnswer(answers, at, "prefixedLedger")),
			stopped
		)
		const proofs = yield* readAnswer(answers, at, "proofs").pipe(
			proofsPresence,
			Result.mapError((failure) => stopped(new LedgerUnread({ key, failure })))
		)
		const standing = ledgerPlaced(key, formerRoot(checked.key), {
			internals,
			rooted,
			prefixed
		})
		if (Result.isFailure(standing)) {
			return yield* standing.failure.pipe(stopped, Result.fail)
		}
		const ledger = standing.success
		const run = yield* Result.mapError(
			runPresence(key, readAnswer(answers, at, runRead[ledger])),
			stopped
		)
		return { ledger, proofs, run }
	})

/** The survey's read of whether the ledger's run stands where the ledger stands (LedgerAt). */
const runRead: { readonly [A in LedgerAt]: SchemaRead } = {
	absent: "run",
	internals: "run",
	rooted: "rootedRun",
	prefixed: "prefixedRun"
}

/**
 * Where a schema's ledger stands from whether each place holds it (LedgerAt): the one place that does, or none; a ledger
 * standing in two places is LedgerDamaged, naming them.
 */
const ledgerPlaced = (
	key: InstallationKey,
	root: string,
	found: { readonly [P in LedgerPlace]: LedgerRead["kind"] }
): Result.Result<LedgerAt, LedgerDamaged> => {
	const standing = Arr.filter(ledgerPlaceOrder, (p) => found[p] === "installed")
	const [one, two] = standing
	if (two !== undefined) {
		return Result.fail(
			new LedgerDamaged({
				key,
				error: malformedArtifact(
					"ledger",
					["schema"],
					`one ledger of ${key}; it stands in ${Arr.join(
						Arr.map(standing, (p) => printedPlace(key, root, p)),
						" and in "
					)}`
				)
			})
		)
	}
	return Result.succeed(one ?? "absent")
}

/** Every place a ledger may stand (LedgerPlace), this grizzle's first. */
const ledgerPlaceOrder: ReadonlyArray<LedgerPlace> = ["internals", "rooted", "prefixed"]

/** The ledger's table at `place`, as a refusal names it. */
const printedPlace = (key: InstallationKey, root: string, place: LedgerPlace): string => {
	if (place === "internals") {
		return `${internalsSchema(key)}.${ledgerTableName}`
	}
	const name = formerLedgerName(root, place)
	return `${name.schema}.${name.name}`
}

/**
 * A schema's reads of what stands, in the survey's second step, in the order it sends them: its ledger's rows where the
 * ledger exists, its folders' then its files' (ledgerRowsRead), read in the one step under the apply lock every write
 * of a ledger is made under, so the two reads of one ledger read one state; then its proofs' rows where their table
 * exists.
 */
type StandingRead = "folders" | "files" | "proofs"

const standingReads = (standing: Standing): ReadonlyArray<StandingRead> => [
	...(standing.ledger !== "absent" ? (["folders", "files"] as const) : []),
	...(standing.proofs === "present" ? (["proofs"] as const) : [])
]

/** The ledger's statements at `place` (LedgerPlace): this grizzle's internals schema's, or a former layout's. */
const ledgerAt = (checked: Checked, place: LedgerPlace): LedgerStatements =>
	place === "internals" ? checked.statements : checked.former[place]

/** The ledger's statements where `standing` finds it (ledgerAt), its internals schema's where it stands nowhere. */
const standingLedger = (checked: Checked, standing: Standing): LedgerStatements =>
	ledgerAt(checked, standing.ledger === "absent" ? "internals" : standing.ledger)

/** The statement of a schema's read `read` of what stands. */
const standingStatement = (
	checked: Checked,
	standing: Standing,
	read: StandingRead
): BatchStatement => {
	switch (read) {
		case "folders":
			return ledgerRowsRead(standingLedger(checked, standing))[0]
		case "files":
			return ledgerRowsRead(standingLedger(checked, standing))[1]
		case "proofs":
			return proofRowsRead(checked.proofs)
	}
}

/**
 * How long a migrate run waits for the locks a file takes at once (a crossing's LOCK TABLE ... NOWAIT,
 * deploy/diff/relocate.ts): the operator's window, stated for each run (`grizzle migrate --lock-wait <seconds>`), never a
 * number of grizzle's. A file refused 55P03 holds nothing; the runner tries it again each deadlock_timeout until the wait
 * ends, then refuses it (LockWaitExpired), naming the sessions that held the installation's tables.
 */
export interface LockWait {
	readonly millis: number
}

/**
 * The ledger state `state` of `checked` held to its committed history before anything is decided or appended
 * (deploy/ledger/decide.ts historyFault): its first folder's source is the installation's own empty snapshot, its first
 * folder is the committed history's first, and every folder it records is one the committed history holds with the
 * fingerprints it recorded; else HistoryRefused, naming the installation's key and what the ledger holds.
 */
const verifiedHistory = (
	checked: Checked,
	state: LedgerState
): Result.Result<LedgerState, MigrateError<HistoryRefused>> => {
	const verdict = historyFault(
		state,
		emptyFingerprint(checked.key),
		Arr.map(checked.folders, (f) => ({
			name: f.name,
			source: metaSource(f.meta),
			target: metaTarget(f.meta)
		}))
	)
	return verdict.kind === "none"
		? Result.succeed(state)
		: new HistoryRefused({ key: checked.key, fault: verdict.fault }).pipe(stopped, Result.fail)
}

/** One schema's plan from its ledger and its proofs as the survey read them, its replay's locks `replay`. */
const planSchema = (
	checked: Checked,
	read: LedgerRead,
	at: LedgerAt,
	run: "absent" | "present",
	proofs: ReadonlyMap<string, ProofRow>,
	replay: number
): Result.Result<Planned, MigrateError<ApplyReason>> =>
	verifiedHistory(checked, ledgerStateOf(checked.key, read)).pipe(
		Result.flatMap((state) => planApply(checked, state)),
		Result.map((plan) => ({
			checked,
			plan,
			ledger: read.kind,
			at,
			run,
			proofs,
			replay
		}))
	)

/**
 * The survey step (see the header): every schema's reads in one flight under the apply locks it tries (apply-lock.ts
 * lockedStep, which releases every lock it took when the scope ends), and each schema planned from its answers in the
 * order given, the plans refused where the server's lock table cannot hold their largest transaction (lockTableHolds),
 * so no plan it answers is unchecked.
 */
const surveyAll = Effect.fn("surveyAll")(function* (
	session: MigrationSession,
	checked: ReadonlyArray<Checked>
): Effect.fn.Return<
	{
		readonly planned: ReadonlyArray<Planned>
		readonly given: C.ReplicationGiven
		readonly signIn: SignInFacts
		readonly orphans: ReadonlyArray<string>
	},
	MigrateError<ApplyReason>,
	Scope.Scope
> {
	const schemas = placed(checked)
	const step = yield* lockedStep(
		session,
		Arr.map(checked, (c) => c.key),
		Arr.appendAll(sessionReads(checked), Arr.flatMap(checked, schemaReads))
	)
	const answers = step.answers
	/** The session's role and the server's setting concern no schema. */
	const { user, stackDepth, blockSize, adviceLoaded, walLevel, given, lockTable } = yield* apartRow(
		sessionRead,
		sentAnswer(answers, 0)
	).pipe(
		Result.mapError((failure) => stopped(new RoleUnread({ failure }))),
		Effect.fromResult
	)
	const own = yield* apartRows(ownSettingsQuery, sentAnswer(answers, 1)).pipe(
		Result.mapError((failure) => stopped(new RoleUnread({ failure }))),
		Effect.fromResult
	)
	if (stackTooShallow(stackDepth)) {
		return yield* stopped(
			new StackTooShallow({ observed: stackDepth, required: stackDepthRequired })
		)
	}
	const pages = blockSizeRefusal(blockSize)
	if (Option.isSome(pages)) {
		return yield* stopped(pages.value)
	}
	const library = libraryRefusal[requiredAdvice(checked)](adviceLoaded, own)
	if (Option.isSome(library)) {
		return yield* stopped(library.value)
	}
	const [sourced] = Arr.filter(checked, (c) => c.decoder.kind === "decoder")
	const refused = sourced === undefined ? Option.none() : liveSourceRefusal(walLevel, sourced.key)
	if (Option.isSome(refused)) {
		return yield* stopped(refused.value)
	}
	const signIn = yield* Effect.fromResult(
		signInFactsOf(sentAnswer(answers, 2), sentAnswer(answers, 3))
	)
	const orphans = yield* apartRows(orphanedRoles, sentAnswer(answers, 5)).pipe(
		Result.mapError((failure) =>
			stopped(new OrphansUnadopted({ orphans: { kind: "unread", failure } }))
		),
		Effect.fromResult
	)
	const server = yield* serverEnvironment(sentAnswer(answers, 4)).pipe(
		Result.mapError((failure) => stopped(new RoleUnread({ failure }))),
		Effect.fromResult
	)
	const surveyed: Array<readonly [Checked, Standing]> = []
	for (const [[c, at], lock] of Arr.zip(schemas, step.locks)) {
		surveyed.push([c, yield* Effect.fromResult(surveySchema(c, lock, answers, at, user))])
	}
	/**
	 * What stands of every schema, in survey order, read in a step of its own under the apply locks (standingReads), each
	 * schema's reads placed where its answers start.
	 */
	const reads = Arr.map(
		surveyed,
		([c, standing]) => [c, standing, standingReads(standing)] as const
	)
	const sent = Arr.flatMap(reads, ([c, standing, names]) =>
		Arr.map(names, (n) => standingStatement(c, standing, n))
	)
	const stood = Arr.isReadonlyArrayNonEmpty(sent)
		? yield* Effect.mapError(session.apart(sent), (failure) =>
				stopped(new SurveyFailed({ failure }))
			)
		: []
	const starts = Arr.scan(reads, 0, (at, [, , names]) => at + names.length)
	const planned: Array<Planned> = []
	for (const [[c, standing, names], at] of Arr.zip(reads, starts)) {
		const answer = (read: StandingRead) => sentAnswer(stood, at + names.indexOf(read))
		const read: LedgerRead =
			standing.ledger === "absent"
				? { kind: "absent" }
				: yield* installedLedger(c.key, [answer("folders"), answer("files")]).pipe(
						Result.mapError(stopped),
						Effect.fromResult
					)
		const proofs: ReadonlyMap<string, ProofRow> =
			standing.proofs === "absent"
				? new Map()
				: yield* heldProofs(c.proofs, answer("proofs")).pipe(
						Result.mapError((failure) => stopped(new LedgerUnread({ key: c.key, failure }))),
						Effect.fromResult
					)
		const replayed = replayBound(c.snapshot, session.installation, server, proofs)
		const schemaPlan = yield* Effect.fromResult(
			planSchema(
				c,
				read,
				standing.ledger,
				standing.run,
				proofs,
				replayLocks(c.snapshot, (ident) => replayed.has(ident))
			)
		)
		planned.push(schemaPlan)
	}
	yield* lockTableHolds(planned, lockTable)
	return { planned, given, signIn, orphans }
})

/** An apply's transaction by the locks it holds, as its folders state them (LockedTransaction). */
interface Locked {
	readonly key: InstallationKey
	readonly at: LockedTransaction
	readonly locks: number
}

/**
 * Each transaction of a schema's plan whose locks its folders state, as deploy/locks/demand.ts counts them: each
 * planned file's, where its folder's meta.json records the file as written (input.ts ParsedFile `standing`), and the
 * drift check's replay (Planned `replay`): every object its held proofs do not prove, the whole snapshot where it holds
 * none.
 */
const lockedTransactions = (p: Planned): ReadonlyArray<Locked> => [
	...Arr.flatMap(p.plan.runs, (r) =>
		Arr.flatMap(runFiles(r), (f): ReadonlyArray<Locked> =>
			f.standing.kind !== "asWritten"
				? []
				: [
						{
							key: p.plan.key,
							at: { kind: "file", folder: r.folder.name, file: f.name },
							locks: f.standing.locks
						}
					]
		)
	),
	{ key: p.plan.key, at: { kind: "replay" }, locks: p.replay }
]

/**
 * The apply's largest transaction refused where the server's lock table cannot hold it with the session's apply locks,
 * one per schema, which it holds through every transaction (LockTableShort): before any statement of any folder runs.
 */
const lockTableHolds = (
	planned: ReadonlyArray<Planned>,
	lockTable: LockTableSettings
): Effect.Effect<void, MigrateError<ApplyReason>> => {
	const transactions = Arr.flatMap(planned, lockedTransactions)
	if (!Arr.isReadonlyArrayNonEmpty(transactions)) {
		return Effect.void
	}
	const [first, ...rest] = transactions
	const largest = Arr.reduce(rest, first, (most: Locked, t: Locked) =>
		t.locks > most.locks ? t : most
	)
	const held = planned.length
	return largest.locks + held <= lockTableCapacity(lockTable)
		? Effect.void
		: stopped(new LockTableShort({ ...largest, held, table: lockTable }))
}

/**
 * The laws a refusal of a file of a folder can break, every law the refused constraint serves, by that folder's own laws (`laws`, its meta.json's FolderLaws), which
 * generate recorded from the snapshot the folder installs, as a refused write's law is read from the installation's
 * map (witness/keylaw.ts): an integrity violation PostgreSQL reports on a constraint of a table or domain of one of the
 * levels the folder installs (reportedOwner), such as a VALIDATE CONSTRAINT of a foreign key over stored rows, or a
 * deferred one at COMMIT; none for any other failure, and none for a violation check, which raises under the law's
 * identity itself.
 */
const brokenLaws = (laws: FolderLaws): ((failure: StatementFailure) => ReadonlyArray<LawId>) => {
	const schemas = new Set(laws.schemas)
	return (failure) => {
		if (
			failure._tag !== "ServerError" ||
			failure.constraint._tag === "Unnamed" ||
			sqlstateClass(failure.sqlstate) !== sqlstateClass(sqlstates.integrityConstraintViolation)
		) {
			return []
		}
		const owner = reportedOwner(failure, schemas)
		return owner === undefined
			? []
			: (folderLawsOf(laws.constraintToLaw, owner, failure.constraint.name) ?? [])
	}
}

/**
 * A step of a file's transaction past its opening, as the runner stages it (docs/operations.md "Plan advice" and "Data
 * steps", render/folder.ts RecordedStanding): the advice set (`advise`); the file's statement at `index`; or a side of
 * the data-step bracket the runner puts around each run of a person's statements the draft brackets nowhere (`bracket`,
 * physical/ddl/immutable.ts dataStepBracket): `open` before the run, every guard of the folder's levels lifted, and
 * `close` after it, the run's laws made immediate and re-checked and every guard created again.
 */
export type FileStep =
	| { readonly kind: "advise"; readonly advice: string }
	| { readonly kind: "statement"; readonly index: number }
	| { readonly kind: "checkpoint"; readonly after: number }
	| { readonly kind: "bracket"; readonly side: "open" | "close" }

/**
 * The `count` statements of a file, each under the advice its record states of it and the bracket its origin needs
 * (StatementOrigin), the transaction opened under the record's advice:
 * - the advice set off just before each person's statement that follows a recorded one, and the record's set again
 *   just before each recorded statement that follows a person's, so every recorded statement runs under the plans its
 *   record proved and no person's statement under any, a name it writes never meeting an atom of grizzle's;
 * - each run of a person's statements that no bracket of the draft's own holds (`reviewer`) bracketed as a custom
 *   migration's file is, inside the advice set off, so a statement that writes a closed relation's rows writes them as
 *   a data step does, wherever it stands: a custom migration's every statement is one run, and a reviewer's statement
 *   written at a draft's data-step slot (`slot`) stands inside the draft's own bracket, which re-checks it;
 * - a reviewer re-check of a file its record holds as written skipped, which re-checks no statement of a person's;
 * - each statement past the draft's data-step slot, drafted or a reviewer's (RecordedStanding `checkpointed`), followed by
 *   a checkpoint, SET CONSTRAINTS ALL IMMEDIATE (physical/ddl/immutable.ts checkpoint), at which the rule judge runs
 *   over the rows it wrote, so the next statement reads every stored relation current, a refusal there the statement's
 *   (FileStage `statement`), whose rows broke the law.
 * One flight sends them all, the sets, the checkpoints and the bracket among them.
 */
export const fileSteps = (standing: RecordedStanding, count: number): ReadonlyArray<FileStep> => {
	const steps: Array<FileStep> = []
	let inForce = standing.advice
	let open = false
	const skipped = new Set(standing.kind === "asWritten" ? standing.rechecks : [])
	const checkpointed = new Set(standing.kind === "unrecorded" ? [] : standing.checkpointed)
	for (let index = 0; index < count; index++) {
		if (skipped.has(index)) {
			continue
		}
		const origin = statementOrigin(standing, index)
		const bracketed = origin === "reviewer"
		if (open && !bracketed) {
			steps.push({ kind: "bracket", side: "close" })
			open = false
		}
		const wanted = origin === "drafted" ? standing.advice : ""
		if (wanted !== inForce) {
			steps.push({ kind: "advise", advice: wanted })
			inForce = wanted
		}
		if (bracketed && !open) {
			steps.push({ kind: "bracket", side: "open" })
			open = true
		}
		steps.push({ kind: "statement", index })
		if (checkpointed.has(index)) {
			steps.push({ kind: "checkpoint", after: index })
		}
	}
	if (open) {
		steps.push({ kind: "bracket", side: "close" })
	}
	return steps
}

const adviceStage: FileStage = { kind: "advice" }

/**
 * A migration file's advice as its transaction sets it (LedgerStatements `advise`, at the `advice` stage), under the
 * PlanAdvice its schema's snapshot records (SnapshotMembers `planAdvice`): the advice set, under `pinned`; nothing
 * under `absent`, the database having no pg_plan_advice whose setting it would be.
 */
const advised: {
	readonly [M in PlanAdvice]: (
		statements: LedgerStatements
	) => (advice: string) => ReadonlyArray<FileStatement>
} = {
	pinned: (statements) => (advice) => [
		{ stage: adviceStage, statement: adviceSet(statements, advice) }
	],
	absent: () => () => []
}

const lockStage: FileStage = { kind: "lock" }

/** The stage of the bracket's own statements, before a run of a person's statements and after its checks (MigrationStage `bracket`). */
const bracketStage: FileStage = { kind: "bracket" }

/** The stage of the bracket's checks after a run of a person's statements (MigrationStage `laws`). */
const lawsChecked: FileStage = { kind: "laws" }

/** A statement of a file's transaction at its stage (FileStage). */
interface FileStatement extends StagedStatement {
	readonly stage: FileStage
}

/** The ledger row `statement` writes, `row`, at its stage (MigrationStage `record`). */
const recordOf = (
	row: Extract<FileStage, { readonly kind: "record" }>["row"],
	statement: BatchStatement
): FileStatement => ({ stage: { kind: "record", row }, statement })

/**
 * The ledger's run as a folder's transactions keep it (ledger.ts runRecord): `kept`, by the folder's step, derived from
 * its files (deploy/ledger/compat.ts folderStep), where the run's table stands before the folder; `unmade`, before the
 * folder whose Setup creates it, which installs the snapshot guard that reads it in the same file: the guard of every
 * folder before it reads no run, so there is none to keep, and the run starts empty, every Db at another target refused.
 */
type RunRow = { readonly kind: "kept"; readonly step: FolderStep } | { readonly kind: "unmade" }

/** The run's row of a transaction recording a row of a folder, before the head (RunRow). */
const runRows = (statements: LedgerStatements, run: RunRow): ReadonlyArray<FileStatement> => {
	switch (run.kind) {
		case "kept":
			return [recordOf("run", runRecord(statements, run.step))]
		case "unmade":
			return []
	}
}

/** A data step's bracket as the runner sends it (physical/ddl/immutable.ts dataStepBracket). */
type DataStepBracket = ReturnType<typeof dataStepBracket>

/** The bracket of no level, which lifts and checks nothing: a file whose steps hold no side of a bracket (fileSteps)
 * reads none. */
const noLevels: DataStepBracket = dataStepBracket([], [])

/** One file of a run as the runner applies it: the file, the ledger's statements its rows are written by and those its
 * fence locks (ledgerPlaces), and what the ledger holds of its folder as it starts (FolderLedger). */
interface RunnerFile {
	readonly file: ParsedFile
	readonly statements: LedgerStatements
	readonly fenced: LedgerStatements
	/** Where the ledger stands as the file starts (FilePlaces `fence`), which names the re-check its bracket finds
	 * (recheckNameAt). */
	readonly place: LedgerPlace
	readonly ledger: FolderLedger
}

/**
 * One transactional file's statements as a transaction of the runner sends them, each at its stage (FileStage): its
 * plan advice (LedgerStatements `advise`) first, then the ledger's lock, then its steps (fileSteps), each side of a
 * bracket `bracket`'s, then its rows; and what a refusal of one of them is (`refusedAt`), its COMMIT's (`lawsFailed`)
 * and the session's (`lost`), as the migration states the server's refusal (refusalOf), the laws it can break named
 * (`broken`, brokenLaws).
 */
interface Segment {
	readonly at: FilePlace
	/** The ledger its fence locks (LedgerStatements `ledger`). */
	readonly ledger: ObjectName
	/** Its statements, the ledger's lock taken as `lock` says (LedgerLock, fenceOf). */
	readonly staged: (lock: LedgerLock) => ReadonlyArray<FileStatement>
	readonly refusedAt: (stage: FileStage, refusal: StatementFailure) => MigrateError<ApplyReason>
	readonly lawsFailed: (failure: StatementFailure) => MigrateError<ApplyReason>
	readonly lost: (
		failure:
			| Exclude<BatchFailure, { readonly _tag: "BatchRefused" | "CommitRefused" | "CommitLost" }>
			| InputTooLarge
			| StatementTooLarge
	) => MigrateError<ApplyReason>
}

/** What runFile reads of a file's folder and run, beside the file (RunnerFile). */
interface RunnerFolder {
	readonly session: MigrationSession
	readonly key: InstallationKey
	readonly planAdvice: PlanAdvice
	readonly folder: ParsedFolder
	readonly run: RunRow
	readonly broken: (failure: StatementFailure) => ReadonlyArray<LawId>
	readonly lockWait: LockWait
}

/**
 * The installation's internals schema, which holds its stored and unit tables and its data step's re-check, then the
 * level schemas of the snapshot `folder` installs, root first (FolderLaws `schemas`): a custom folder's, the snapshot it
 * was written at, whose levels stand while it runs, never the apply's last target's, which a folder after it may drop
 * or add to.
 */
const levelsOf = (key: InstallationKey, folder: ParsedFolder): ReadonlyArray<string> => [
	internalsSchema(key),
	...folder.meta.laws.schemas
]

/** The file's rows as a transaction at `held` writes them: the folder's first where the ledger does not hold it yet,
 * then the folder's as the file enters it. */
const fileRows = (
	of: RunnerFolder,
	f: Pick<RunnerFile, "file" | "statements">,
	held: FolderLedger
): ReadonlyArray<FileStatement> => [
	...(held === "open" ? [] : [recordOf("folder", folderRecord(f.statements, of.folder))]),
	recordOf("entry", entryRecord(f.statements, of.folder, f.file)),
	recordOf("file", fileRecord(f.statements, of.folder, f.file)),
	...runRows(f.statements, of.run),
	recordOf("head", headRecord(f.statements, of.folder, filesBefore(of.folder, f.file) + 1))
]

/** The statement-failed refusal of statement `index` of `file`, the laws it can break named (`broken`). */
const statementFailedOf =
	(of: RunnerFolder, file: ParsedFile) => (index: number) => (failure: StatementFailure) =>
		stopped(
			new StatementFailed({
				key: of.key,
				folder: of.folder.name,
				file: file.name,
				statement: index + 1,
				failure,
				laws: of.broken(failure)
			})
		)

/** The pids the crossing's guard against an old colour names in its DETAIL (physical/ddl/session.ts oldColourGuard),
 * comma-separated, in ascending order. */
const pidsOf = (detail: ReportedText): ReadonlyArray<number> =>
	detail._tag === "Said"
		? Arr.sort(
				Arr.map(Str.split(detail.text, ","), (p) => Number(p)),
				Order.Number
			)
		: []

/** One transactional file's segment (Segment), its steps `steps` and its bracket `bracket` read. */
const segmentOf = (
	of: RunnerFolder,
	f: RunnerFile,
	steps: ReadonlyArray<FileStep>,
	bracket: DataStepBracket
): Segment => {
	const { key, folder } = of
	const { file } = f
	const at: FilePlace = { kind: "file", folder: folder.name, file: file.name }
	const advise = advised[of.planAdvice](f.statements)
	const lawsFailed = (failure: StatementFailure) =>
		stopped(
			new FileCommitRefused({
				key,
				folder: folder.name,
				file: file.name,
				failure,
				laws: of.broken(failure)
			})
		)
	const sent = (
		texts: ReadonlyArray<EmittedText>,
		stage: FileStage
	): ReadonlyArray<FileStatement> =>
		Arr.map(texts, (sql) => ({ stage, statement: oneShotStatement(sql, []) }))
	return {
		at,
		ledger: f.fenced.ledger,
		staged: (lock) => [
			...advise(file.standing.advice),
			...fenceOf(f.fenced, f.ledger, lock),
			...Arr.flatMap(steps, (step): ReadonlyArray<FileStatement> => {
				switch (step.kind) {
					case "advise":
						return advise(step.advice)
					case "statement": {
						/** A move of a role onto the name it already holds sends nothing (input.ts FilledStatement). */
						const filled = defined(file.statements[step.index], "a statement of the file")
						return filled.kind === "same"
							? []
							: [
									{
										stage: { kind: "statement", index: step.index },
										statement: oneShotStatement(filled.text, [])
									}
								]
					}
					case "checkpoint":
						return sent([checkpoint], { kind: "statement", index: step.after })
					case "bracket":
						return step.side === "open"
							? sent(bracket.before, bracketStage)
							: [...sent(bracket.checks, lawsChecked), ...sent(bracket.after, bracketStage)]
				}
			}),
			...fileRows(of, f, f.ledger)
		],
		refusedAt: (stage, refusal) => {
			switch (stage.kind) {
				case "advice":
					return stopped(new AdviceRefused({ key, at, failure: refusal }))
				case "lock":
					return lockFailed(key, at, refusal)
				case "bracket":
					return bracketFailed(key, at, refusal)
				case "statement":
					return refusal._tag === "ServerError" &&
						refusal.sqlstate === sqlstates.grizzleOldColourSessions
						? stopped(
								new OldColourSessions({
									key,
									folder: folder.name,
									pids: pidsOf(refusal.detail)
								})
							)
						: statementFailedOf(of, file)(stage.index)(refusal)
				case "laws":
					return lawsFailed(refusal)
				case "record":
					return stopped(new RecordFailed({ key, at, failure: refusal }))
			}
		},
		lawsFailed,
		lost: (failure) =>
			stopped(new TransactionFailed({ key, folder: folder.name, file: file.name, failure }))
	}
}

/**
 * The segments `segments` (segmentOf), files of one folder in order, in ONE transaction under the run's lock wait
 * (underLockWait): every statement of each, its rows among them, commits at once or none does. A refusal is read off the
 * segment that holds the statement the server refused, by that statement's stage; a refusal at COMMIT is the last
 * file's, whose COMMIT it is. One file is one segment; a crossing (ledgerPlaces) is all its folder's files, so no state
 * between its files, a ledger moved and its grants not yet given, is ever committed for a Db to meet.
 */
const runSegments = (
	of: RunnerFolder,
	segments: Arr.NonEmptyReadonlyArray<Segment>
): Effect.Effect<void, MigrateError<ApplyReason>> => {
	const { session } = of
	const last = Arr.lastNonEmpty(segments)
	/** The segment holding the statement at `index` of the transaction its lock was taken in as `lock` says, and its
	 * stage. */
	const holding = (
		lock: LedgerLock,
		index: number
	): { readonly segment: Segment; readonly stage: FileStage } => {
		let from = 0
		for (const segment of segments) {
			const staged = segment.staged(lock)
			if (index < from + staged.length) {
				return {
					segment,
					stage: defined(staged[index - from], "the statement the server refused").stage
				}
			}
			from += staged.length
		}
		return defect(`statement ${index} of a transaction of ${from}`)
	}
	const settled = ({
		lock,
		failure
	}: Tried<BatchFailure | InputTooLarge | StatementTooLarge>): Effect.Effect<
		never,
		MigrateError<ApplyReason>
	> => {
		switch (failure._tag) {
			case "BatchRefused": {
				const { segment, stage } = holding(lock, failure.index)
				return Effect.flatMap(refusalOf(session, failure.failure), (refusal) =>
					Effect.fail(segment.refusedAt(stage, refusal))
				)
			}
			case "CommitRefused":
				return failure.failure.pipe(last.lawsFailed, Effect.fail)
			case "CommitLost":
				return new FileCommitLost({ key: of.key, at: last.at }).pipe(stopped, Effect.fail)
			case "BeginRefused":
			case "RollbackRefused":
			case "ConnectionLost":
			case "DriverFailure":
			case "UnreadableAnswer":
			case "InputTooLarge":
			case "StatementTooLarge":
				return Effect.fail(last.lost(failure))
		}
	}
	/** The NOWAIT locks the transaction takes first refused (55P03): a ledger's, or a statement's of its own, a
	 * crossing's up-front lock (underLockWait). */
	const lockRefused = ({
		lock,
		failure
	}: Tried<BatchFailure | InputTooLarge | StatementTooLarge>): boolean => {
		if (
			failure._tag !== "BatchRefused" ||
			failure.failure.sqlstate !== sqlstates.lockNotAvailable
		) {
			return false
		}
		const { stage } = holding(lock, failure.index)
		return stage.kind === "lock" || stage.kind === "statement"
	}
	return underLockWait(
		session,
		of.key,
		Arr.headNonEmpty(segments).at,
		levelsOf(of.key, of.folder),
		Arr.headNonEmpty(segments).ledger,
		of.lockWait,
		(lock) =>
			session
				.transaction(Arr.flatMap(segments, (g) => g.staged(lock)))
				.pipe(Effect.mapError((failure) => ({ lock, failure }))),
		lockRefused,
		settled
	)
}

/** A transactional file's segment, its bracket read first where its steps hold one (guardBracket). */
const segmentRead = (of: RunnerFolder, f: RunnerFile) => {
	const steps = fileSteps(f.file.standing, f.file.statements.length)
	const at: FilePlace = { kind: "file", folder: of.folder.name, file: f.file.name }
	return Effect.map(
		Arr.some(steps, (s) => s.kind === "bracket")
			? guardBracket(
					of.session,
					{ levels: levelsOf(of.key, of.folder), recheck: recheckNameAt(f.place) },
					at,
					of.key
				)
			: Effect.succeed(noLevels),
		(bracket) => segmentOf(of, f, steps, bracket)
	)
}

/**
 * Runs one file and records it, as its mode says (RecordedStanding `mode`): a transactional file in one transaction
 * with its rows (runSegments), a no-transaction file's statements each alone between the transaction that enters it and
 * the one that records it (runApart).
 *
 * Each statement alone, in a step of its own: whether it runs depends on the one before it (see the header).
 */
const runFile = (
	of: RunnerFolder,
	f: RunnerFile
): Effect.Effect<void, MigrateError<ApplyReason>> => {
	switch (f.file.standing.mode) {
		case "transaction":
			return Effect.flatMap(segmentRead(of, f), (segment) => runSegments(of, [segment]))
		case "apart":
			return runApart(of.session, of.key, f.statements, f.file, f.ledger, {
				at: { kind: "file", folder: of.folder.name, file: f.file.name },
				levels: levelsOf(of.key, of.folder),
				statementFailed: statementFailedOf(of, f.file),
				entered: [
					...(f.ledger === "open"
						? []
						: [recordOf("folder", folderRecord(f.statements, of.folder))]),
					recordOf("entry", entryRecord(f.statements, of.folder, f.file)),
					...runRows(f.statements, of.run),
					recordOf("head", headRecord(f.statements, of.folder, filesBefore(of.folder, f.file)))
				],
				recorded: fileRows(of, f, "open"),
				lockWait: of.lockWait
			})
	}
}

/**
 * Runs a crossing's files (ledgerPlaces), every one transactional, in one transaction (runSegments), which writes after
 * its last file's rows the rows of the folder after it, `entered` (PendingCrossing): so the head that transaction
 * commits names the next folder, unfinished, where it has files, and a Db of the draft's target reads Migrating, never
 * Migrated, from the crossing's commit until the next folder completes; or that folder whole, where it has none.
 */
const runCrossing = (
	of: RunnerFolder,
	files: Arr.NonEmptyReadonlyArray<RunnerFile>,
	entered: ReadonlyArray<FileStatement>
): Effect.Effect<void, MigrateError<ApplyReason>> =>
	Effect.flatMap(
		Effect.forEach(files, (f) => segmentRead(of, f)),
		(segments) => {
			if (!Arr.isReadonlyArrayNonEmpty(segments)) {
				return Effect.sync(() => defect("a crossing of no file"))
			}
			const last = Arr.lastNonEmpty(segments)
			return runSegments(
				of,
				Arr.append(Arr.initNonEmpty(segments), {
					...last,
					staged: (lock) => [...last.staged(lock), ...entered]
				})
			)
		}
	)

/** The sessions a crossing's TerminateLogins ended, as its transaction set `grizzle.terminated` for the session. */
const terminatedRead: CatalogQuery<number> = {
	sql: emitCatalog(
		C.query(
			[C.asText(C.catalogCall("current_setting", [C.literal("grizzle.terminated", "text")]))],
			[],
			[]
		)
	),
	what: "a count of sessions",
	row: ([count]) => {
		const n = count === undefined ? Number.NaN : Number(count)
		return Number.isSafeInteger(n) && n >= 0 ? n : undefined
	}
}

/**
 * The crossing `run` runs, then the count its TerminateLogins recorded, read on the session after its COMMIT (the
 * setting is the session's from that COMMIT, and a rollback leaves none): its folder's entry of the apply's report.
 */
const crossedWith = (
	session: MigrationSession,
	key: InstallationKey,
	of: RunnerFolder,
	crossings: Array<{ readonly folder: string; readonly terminated: number }>,
	run: Effect.Effect<void, MigrateError<ApplyReason>>
): Effect.Effect<void, MigrateError<ApplyReason>> =>
	Effect.flatMap(run, () =>
		session.apart([oneShotStatement(terminatedRead.sql, [])]).pipe(
			Effect.flatMap((answers) =>
				Effect.fromResult(apartRows(terminatedRead, sentAnswer(answers, 0)))
			),
			Effect.mapError((failure) => stopped(new LedgerUnread({ key, failure }))),
			Effect.flatMap((rows) =>
				Arr.match(rows, {
					onEmpty: () => Effect.sync(() => defect("current_setting answers one row")),
					onNonEmpty: ([terminated]) =>
						Effect.sync(() => {
							crossings.push({ folder: of.folder.name, terminated })
						})
				})
			)
		)
	)

/** Whether a plan runs its installation's crossing to keys (a folder named `crossing`), which ends its logins' other
 * sessions and so needs pg_signal_backend (SignalUngranted). */
const runsCrossing = (plan: ApplyPlan): boolean =>
	Arr.some(plan.runs, (r) => {
		const parsed = parseFolderName(r.folder.name)
		return parsed !== undefined && parsed.migration === crossingMigrationName
	})

/** Whether the migration identity is a member of pg_signal_backend, and its name. */
const signalHeld: CatalogQuery<{ readonly held: boolean; readonly role: string }> = {
	sql: emitCatalog(
		C.query(
			[
				C.asText(
					C.catalogCall("pg_has_role", [
						C.currentUser,
						C.literal("pg_signal_backend", "text"),
						C.literal("MEMBER", "text")
					])
				),
				C.asText(C.currentUser)
			],
			[],
			[]
		)
	),
	what: "a Boolean and a role's name",
	row: (cells) => {
		const held = booleanCell(cells, 0)
		const role = cells[1]
		return held === undefined || role === undefined ? undefined : { held, role }
	}
}

/**
 * The prerequisite of an apply whose plans run a crossing: the migration identity holds pg_signal_backend, read once
 * before any folder runs; else SignalUngranted, naming the role, and nothing runs.
 */
const signalGranted = (
	session: MigrationSession,
	planned: ReadonlyArray<Planned>
): Effect.Effect<void, MigrateError<ApplyReason>> => {
	const crossing = Arr.findFirst(planned, (p) => runsCrossing(p.plan))
	if (Option.isNone(crossing)) {
		return Effect.void
	}
	const key = crossing.value.plan.key
	return session.apart([oneShotStatement(signalHeld.sql, [])]).pipe(
		Effect.flatMap((answers) => Effect.fromResult(apartRows(signalHeld, sentAnswer(answers, 0)))),
		Effect.mapError((failure) => stopped(new LedgerUnread({ key, failure }))),
		Effect.flatMap((rows) =>
			Arr.match(rows, {
				onEmpty: () => Effect.void,
				onNonEmpty: ([one]) =>
					one.held
						? Effect.void
						: new SignalUngranted({ key, role: one.role }).pipe(stopped, Effect.fail)
			})
		)
	)
}

/**
 * A crossing (ledgerPlaces `oneTransaction`) not yet run: its folder and files, run once the rows of the folder after
 * it are known (runCrossing), or with none where it is the plan's last; or none.
 */
type PendingCrossing =
	| { readonly kind: "none" }
	| {
			readonly kind: "pending"
			readonly of: RunnerFolder
			readonly files: Arr.NonEmptyReadonlyArray<RunnerFile>
	  }

/**
 * A no-transaction file run (runFile): the guarded tables read where a person wrote a statement of it; then entered,
 * under the ledger's lock, before its first statement runs alone, the folder's row where the ledger does not hold it
 * yet (FolderLedger) and the folder's as the file enters it, the file counted started and none of it recorded; then
 * each statement alone, a refusal as the migration states the server's (refusalOf), and one the guard of a table of the
 * folder's levels refused why it may not run alone where a person wrote it (GuardedTableUnbracketed): a statement alone
 * has no transaction to bracket; then the file's rows, under the lock, in a transaction of their own, which run no
 * statement of the file and set no advice, a refusal the record's.
 */
const runApart = (
	session: MigrationSession,
	key: InstallationKey,
	statements: LedgerStatements,
	file: ParsedFile,
	ledger: FolderLedger,
	of: {
		readonly at: FilePlace
		readonly levels: ReadonlyArray<string>
		readonly statementFailed: (
			index: number
		) => (failure: StatementFailure) => MigrateError<ApplyReason>
		readonly entered: ReadonlyArray<FileStatement>
		readonly recorded: ReadonlyArray<FileStatement>
		readonly lockWait: LockWait
	}
): Effect.Effect<void, MigrateError<ApplyReason>> =>
	Effect.gen(function* () {
		const guarded = draftedWhole(file.standing)
			? noGuards
			: yield* guardedOf(session, of.levels, of.at, key)
		yield* recordAlone(
			session,
			key,
			statements,
			{ kind: "folder", folder: of.at.folder },
			of.entered,
			ledger === "open" ? "installed" : ledger,
			of.levels,
			of.lockWait
		)
		for (const [index, filled] of file.statements.entries()) {
			if (filled.kind === "same") {
				continue
			}
			const sql = filled.text
			const answers = yield* Effect.mapError(
				session.apart([oneShotStatement(sql, [])]),
				of.statementFailed(index)
			)
			const answer = sentAnswer(answers, 0)
			if (Result.isFailure(answer)) {
				const refusal = yield* refusalOf(session, answer.failure)
				return yield* aloneFailed(key, of.at, index, guarded, refusal, of)
			}
		}
		yield* recordAlone(
			session,
			key,
			statements,
			of.at,
			of.recorded,
			"installed",
			of.levels,
			of.lockWait
		)
	})

/** No guarded table: a no-transaction file no person wrote a statement of, whose statements the draft wrote. */
const noGuards: ReadonlySet<string> = new Set()

/**
 * A statement alone's refusal, or, where the row guard of a table `guarded` holds refused it, why it may not run alone:
 * a TRUNCATE guard's refusal names its trigger as its constraint (physical/ddl/immutable.ts addTruncateGuards), and a
 * bracket lifts no TRUNCATE guard, so it is the statement's refusal wherever it runs.
 */
const aloneFailed = (
	key: InstallationKey,
	at: FilePlace,
	index: number,
	guarded: ReadonlySet<string>,
	failure: StatementFailure,
	of: {
		readonly statementFailed: (
			index: number
		) => (failure: StatementFailure) => MigrateError<ApplyReason>
	}
): MigrateError<ApplyReason> => {
	const table =
		failure._tag === "ServerError" &&
		failure.sqlstate === sqlstates.insufficientPrivilege &&
		failure.constraint._tag === "Unnamed" &&
		failure.schema._tag === "Named" &&
		failure.table._tag === "Named"
			? `${failure.schema.name}.${failure.table.name}`
			: undefined
	return table !== undefined && guarded.has(table)
		? stopped(
				new GuardedTableUnbracketed({
					key,
					folder: at.folder,
					file: at.file,
					statement: index + 1,
					table,
					failure
				})
			)
		: of.statementFailed(index)(failure)
}

/**
 * The tables of the installation's levels `levels` the catalog holds a guard on where a no-transaction file a person
 * wrote a statement of runs (guardedTables), each as `<schema>.<table>`. A failed read is the bracket's (BracketFailed).
 */
const guardedOf = (
	session: MigrationSession,
	levels: ReadonlyArray<string>,
	at: FilePlace,
	key: InstallationKey
): Effect.Effect<ReadonlySet<string>, MigrateError<ApplyReason>> =>
	session
		.apart([
			oneShotStatement(guardedTables.sql, [
				textArrayParam([immutableTriggerName]),
				textArrayParam(levels)
			])
		])
		.pipe(
			Effect.flatMap((answers) =>
				apartRows(guardedTables, sentAnswer(answers, 0)).pipe(
					Effect.fromResult,
					Effect.map((tables) => new Set(tables))
				)
			),
			Effect.mapError((failure) => bracketFailed(key, at, failure))
		)

/**
 * The re-checks the catalog holds in the installation's levels where a file a person wrote a statement of runs, under
 * the name the ledger's place there gives them (RecheckSearch, installedRechecks), in the levels' order, so a level's
 * stored tables are made again before a level above reads them. A failed read is the bracket's (BracketFailed).
 */
const rechecksRead = (
	session: MigrationSession,
	search: RecheckSearch,
	at: FilePlace,
	key: InstallationKey
): Effect.Effect<ReadonlyArray<ObjectName>, MigrateError<ApplyReason>> =>
	session
		.apart([
			oneShotStatement(installedRechecks.sql, [
				textArrayParam(search.levels),
				textParam(search.recheck)
			])
		])
		.pipe(
			Effect.flatMap((answers) =>
				apartRows(installedRechecks, sentAnswer(answers, 0)).pipe(
					Effect.fromResult,
					Effect.map((rechecks) =>
						Arr.sort(
							rechecks,
							Order.mapInput(Order.Number, (r: ObjectName) => search.levels.indexOf(r.schema))
						)
					)
				)
			),
			Effect.mapError((failure) => bracketFailed(key, at, failure))
		)

/**
 * The bracket of a run of a person's statements in a transactional file (fileSteps): a custom migration's every
 * statement, and a reviewer's the draft brackets nowhere (physical/ddl/immutable.ts dataStepBracket): before them,
 * every guard of a table of the levels lifted, so a statement that writes a table the rule judge holds is judged at the
 * COMMIT as a served write is; after them, every re-check of a data step the levels hold (rechecksRead), which refuses
 * the step where it breaks a rule over a closed relation the judge reads as no served write does, then each guard
 * created again. Every re-check and guard, never those of the tables a person's statements write, which no reading of
 * hand-written SQL decides.
 */
const guardBracket = (
	session: MigrationSession,
	search: RecheckSearch,
	at: FilePlace,
	key: InstallationKey
): Effect.Effect<DataStepBracket, MigrateError<ApplyReason>> =>
	Effect.map(rechecksRead(session, search, at, key), (rechecks) =>
		dataStepBracket(search.levels, rechecks)
	)

/**
 * Where a file's bracket finds its re-checks: the installation's levels (levelsOf), and the re-check's name where the
 * ledger stands as the file runs (recheckNameAt).
 */
interface RecheckSearch {
	readonly levels: ReadonlyArray<string>
	readonly recheck: string
}

/** Whether the schema's ledger exists before a transaction of the apply: absent only before its first file committed. */
type LedgerTable = LedgerRead["kind"]

/**
 * Where the schema's ledger stands before a transaction of the apply, as to the folder that transaction runs a file
 * of: `absent` before the schema's first file committed; `installed`, the folder's row not in it yet; `open`, the
 * folder's row in it, written by a transaction of this apply, or, for a folder resumed or redrafted, by an apply before
 * it. A transaction at `open` writes no folder row.
 */
type FolderLedger = LedgerTable | "open"

/**
 * The lock every transaction of the apply that writes the ledger takes first, before any statement of its file: the
 * ledger's ACCESS EXCLUSIVE, which waits for the Db transactions holding its fence and refuses every new one at once
 * (physical/ddl/ledger.ts snapshotGuardDdl). None before the ledger exists: the schema's first file creates it, and no
 * Db opens before the ledger records a folder.
 */
const fenceOf = (
	statements: LedgerStatements,
	ledger: FolderLedger,
	lock: LedgerLock
): ReadonlyArray<FileStatement> => {
	switch (ledger) {
		case "absent":
			return []
		case "installed":
		case "open":
			return Arr.map(ledgerLockTexts(statements, lock), (text) => ({
				stage: lockStage,
				statement: oneShotStatement(text, [])
			}))
	}
}

/** The texts that take the ledger's lock as `lock` says: the lock_timeout of the rest of the run's lock wait first, so
 * no lock the transaction meets while it holds the ledger, a catalog's among them, waits past it, then its NOWAIT lock;
 * or its queued lock under the lock_timeout set for it, then the rest of the run's (LedgerLock). */
const ledgerLockTexts = (
	statements: LedgerStatements,
	lock: LedgerLock
): ReadonlyArray<EmittedText> => {
	switch (lock.kind) {
		case "nowait":
			return [lockTimeoutStatement(lock.hold).text, statements.exclusive.text]
		case "queued":
			return [
				lockTimeoutStatement(lock.millis).text,
				statements.exclusiveQueued.text,
				lockTimeoutStatement(lock.hold).text
			]
	}
}

/** The ledger's lock refused or failed. */
const lockFailed = (
	key: InstallationKey,
	at: RecordPlace,
	failure: StatementFailure
): MigrateError<ApplyReason> => stopped(new LedgerUnlocked({ key, at, failure }))

/** A file's place in the ledger (RecordPlace `file`). */
type FilePlace = Extract<RecordPlace, { readonly kind: "file" }>

/**
 * A custom migration's file's guard bracket refused or failed: its read of the guards and re-checks its levels hold, or
 * its lifting of the guards.
 */
const bracketFailed = (
	key: InstallationKey,
	at: FilePlace,
	failure: StatementFailure
): MigrateError<ApplyReason> =>
	stopped(new BracketFailed({ key, folder: at.folder, file: at.file, failure }))

/**
 * Rows of the ledger, `rows`, at `at`, in a transaction of their own under the ledger's lock, taken NOWAIT within the
 * run's lock wait `lockWait` (underLockWait), the holders of the schemas `levels` named where it ends: a folder without
 * files, its row and its head, none of its files recorded; a no-transaction file entered before its first statement
 * runs, so the ledger holds the folder unfinished, stopped within the file, while its statements run alone and no Db
 * runs then; and that file's rows once its last statement ran.
 */
const recordAlone = (
	session: MigrationSession,
	key: InstallationKey,
	statements: LedgerStatements,
	at: RecordPlace,
	rows: ReadonlyArray<FileStatement>,
	ledger: LedgerTable,
	levels: ReadonlyArray<string>,
	lockWait: LockWait
): Effect.Effect<void, MigrateError<ApplyReason>> => {
	/** The statements that take the ledger's lock as `lock` says. */
	const fence = (lock: LedgerLock) => fenceOf(statements, ledger, lock)
	const failed = (failure: StatementFailure) => stopped(new RecordFailed({ key, at, failure }))
	return underLockWait(
		session,
		key,
		at,
		levels,
		statements.ledger,
		lockWait,
		(lock) =>
			session
				.transaction([...fence(lock), ...rows])
				.pipe(Effect.mapError((failure) => ({ lock, failure }))),
		({ lock, failure }: Tried<BatchFailure | InputTooLarge | StatementTooLarge>) =>
			failure._tag === "BatchRefused" &&
			failure.index < fence(lock).length &&
			failure.failure.sqlstate === sqlstates.lockNotAvailable,
		({ lock, failure }: Tried<BatchFailure | InputTooLarge | StatementTooLarge>) => {
			switch (failure._tag) {
				case "BatchRefused":
					return Effect.fail(
						failure.index < fence(lock).length
							? lockFailed(key, at, failure.failure)
							: failed(failure.failure)
					)
				case "CommitRefused":
					return failure.failure.pipe(failed, Effect.fail)
				case "CommitLost":
					return new FileCommitLost({ key, at }).pipe(stopped, Effect.fail)
				case "BeginRefused":
				case "RollbackRefused":
				case "ConnectionLost":
				case "DriverFailure":
				case "UnreadableAnswer":
				case "InputTooLarge":
				case "StatementTooLarge":
					return failure.pipe(failed, Effect.fail)
			}
		}
	)
}

/** Where one run of a plan stands: the ledger's place as it starts (a fileless folder's rows are written there), each
 * of its files' (FilePlaces), in order, and how its files are applied: each in its own transaction, or, a crossing's,
 * every one in one transaction (runCrossing). */
interface RunPlaces extends FolderPlaces {
	readonly applied: "eachFile" | "oneTransaction"
}

/**
 * Where each folder of `plan` records, read off the history it applies by the one reading of a history's layouts
 * (deploy/ledger/ledger.ts folderPlaces), one for a fresh installation and one of a former layout (FormerLedger): the
 * ledger stands where the folders before put it. It starts where the apply found it (`found`, LedgerAt); absent, where
 * the plan's first folder creates it (firstLedgerPlace). A file that moves the ledger takes the fence of where it stood
 * and writes its rows where its own transaction carried it; every file after it reads that place. A plan whose history leaves the ledger where a former layout laid it is `uncrossed`,
 * naming its last folder and that layout: this grizzle reads the internals schema alone once the apply ends, so it runs
 * none of it. A crossing outside one transaction is a defect of the draft (relocate.ts).
 */
const ledgerPlaces = (
	plan: ApplyPlan,
	root: string,
	found: LedgerAt
):
	| { readonly kind: "placed"; readonly runs: ReadonlyArray<RunPlaces> }
	| { readonly kind: "uncrossed"; readonly folder: string; readonly former: FormerLedger } => {
	const [first] = plan.runs
	const start: LedgerPlace =
		found === "absent"
			? first === undefined
				? "internals"
				: firstLedgerPlace(root, Arr.map(first.folder.files, stepFile))
			: found
	const history = folderPlaces(
		plan.key,
		root,
		start,
		Arr.map(plan.runs, (r) => Arr.map(runFiles(r), stepFile))
	)
	const runs: Array<RunPlaces> = []
	for (const [i, r] of plan.runs.entries()) {
		const places = defined(history[i], "the run's places")
		const crossing = places.before !== places.after
		if (crossing && Arr.some(runFiles(r), (f) => f.standing.mode !== "transaction")) {
			return defect(`the crossing ${r.folder.name} holds a file outside a transaction`)
		}
		runs.push({ ...places, applied: crossing ? "oneTransaction" : "eachFile" })
	}
	const end = history.at(-1)?.after ?? start
	return end === "internals"
		? { kind: "placed", runs }
		: { kind: "uncrossed", folder: plan.runs.at(-1)?.folder.name ?? "none", former: end }
}

/** Every former layout (FormerLedger). */
const formerLayouts: ReadonlyArray<FormerLedger> = ["rooted", "prefixed"]

/** Whether the files `files` of a folder create the ledger's run, wherever this grizzle or a former layout lays it. */
const createsRun = (key: InstallationKey, root: string, files: ReadonlyArray<StepFile>): boolean =>
	createsTable(files, internalsSchema(key), ledgerRunTableName) ||
	Arr.some(formerLayouts, (former) => {
		const name = formerRunName(root, former)
		return createsTable(files, name.schema, name.name)
	})

/** Runs a schema's plan. */
const runPlan = Effect.fn("runPlan")(function* (
	session: MigrationSession,
	planned: Planned,
	lockWait: LockWait
): Effect.fn.Return<SchemaApplyReport, MigrateError<ApplyReason>> {
	const { plan } = planned
	const { snapshot } = planned.checked
	const history = ledgerPlaces(plan, formerRoot(plan.key), planned.at)
	if (history.kind === "uncrossed") {
		return yield* new FolderRefused({
			key: plan.key,
			folder: history.folder,
			refusal: { kind: "formerUncrossed", former: history.former }
		}).pipe(stopped, Effect.fail)
	}
	/** The ledger's statements where it stands at `place` (LedgerPlace). */
	const at = (place: LedgerPlace): LedgerStatements => ledgerAt(planned.checked, place)
	/** The ledger exists once any transaction of the apply committed: the schema's first file creates it. */
	let ledger = planned.ledger
	/** The ledger's run stands once a folder that creates it ran (RunRow). */
	let runStands = planned.run === "present"
	const steps: Array<FolderStep> = []
	/** The crossing the run before this one is, run once this run's rows are known (runCrossing). */
	let crossing: PendingCrossing = { kind: "none" }
	/** Each crossing run, with the sessions it ended. */
	const crossings: Array<{ readonly folder: string; readonly terminated: number }> = []
	for (const [i, r] of plan.runs.entries()) {
		const places = defined(history.runs[i], "the run's ledger places")
		const statements = at(places.before)
		const step = folderStep(Arr.map(r.folder.files, stepFile))
		steps.push(step)
		const run: RunRow = runStands ? { kind: "kept", step } : { kind: "unmade" }
		runStands =
			runStands || createsRun(plan.key, formerRoot(plan.key), Arr.map(r.folder.files, stepFile))
		/** This folder entered after the crossing before it, in that crossing's transaction: whole where it holds no
		 * file, else its row and the head naming it unfinished. */
		const entering = crossing
		if (entering.kind === "pending") {
			crossing = { kind: "none" }
			yield* crossedWith(session, plan.key, entering.of, crossings, runCrossing(
				entering.of,
				entering.files,
				r.folder.files.length === 0
					? [
							recordOf("folder", folderRecord(statements, r.folder)),
							...runRows(statements, run),
							recordOf("head", headRecord(statements, r.folder, 0))
						]
					: [
							recordOf("folder", folderRecord(statements, r.folder)),
							recordOf("head", headRecord(statements, r.folder, 0))
						]
			))
			ledger = "installed"
		} else if (r.folder.files.length === 0) {
			yield* recordAlone(
				session,
				plan.key,
				statements,
				{ kind: "folder", folder: r.folder.name },
				[
					recordOf("folder", folderRecord(statements, r.folder)),
					...runRows(statements, run),
					recordOf("head", headRecord(statements, r.folder, 0))
				],
				ledger,
				[internalsSchema(plan.key), ...r.folder.meta.laws.schemas],
				lockWait
			)
			ledger = "installed"
		}
		/** A resumed or redrafted folder's row is the ledger's already, as is one a crossing entered; a started one's once
		 * its first file commits. */
		let held: FolderLedger = r.kind === "start" && entering.kind === "none" ? ledger : "open"
		const of: RunnerFolder = {
			session,
			key: plan.key,
			planAdvice: snapshot.planAdvice,
			folder: r.folder,
			run,
			broken: brokenLaws(r.folder.meta.laws),
			lockWait
		}
		const files = Arr.map(runFiles(r), (f, j): RunnerFile => {
			const file = defined(places.files[j], "the file's ledger places")
			const runner: RunnerFile = {
				file: f,
				statements: at(file.records),
				fenced: at(file.fence),
				place: file.fence,
				ledger: held
			}
			held = "open"
			return runner
		})
		if (places.applied === "oneTransaction" && Arr.isReadonlyArrayNonEmpty(files)) {
			crossing = { kind: "pending", of, files }
		} else {
			for (const f of files) {
				yield* runFile(of, f)
			}
		}
		if (files.length > 0 && crossing.kind === "none") {
			ledger = "installed"
		}
	}
	if (crossing.kind === "pending") {
		yield* crossedWith(
			session,
			plan.key,
			crossing.of,
			crossings,
			runCrossing(crossing.of, crossing.files, [])
		)
	}
	return {
		key: plan.key,
		before: plan.before.latest,
		after: plan.after,
		applied: Arr.map(Arr.zip(plan.runs, steps), ([r, step]) => ({
			folder: r.folder.name,
			step,
			files: Arr.map(runFiles(r), (f) => f.name),
			resumed: r.kind !== "start"
		})),
		crossings
	}
})

/**
 * What stopped the drift check's second flight: a refusal of a statement of the replay is the replay's (ReplayRefused,
 * numbered within the replay, with the object it builds), as the migration states the server's refusal (refusalOf), and
 * every other failure is the reads' (decidingFailure).
 */
const driftFailure = (
	session: MigrationSession,
	replay: ReplayRange,
	failure: BatchFailure
): Effect.Effect<ReplayRefused | StatementFailure> => {
	switch (failure._tag) {
		case "BatchRefused": {
			const at = failure.index - replay.from
			const object = at >= 0 ? replay.objects[at] : undefined
			return object === undefined
				? Effect.succeed(failure.failure)
				: Effect.map(
						refusalOf(session, failure.failure),
						(refusal) =>
							new ReplayRefused({
								statement: at + 1,
								of: replay.objects.length,
								object,
								failure: refusal
							})
					)
		}
		case "BeginRefused":
		case "RollbackRefused":
		case "CommitRefused":
		case "CommitLost":
		case "ConnectionLost":
		case "DriverFailure":
		case "UnreadableAnswer":
			return failure.pipe(decidingFailure, Effect.succeed)
	}
}

/**
 * The drift check of one schema (adapter/admission/drift.ts), one transaction over two flights (see the header): the
 * ledger's and the proofs' two reads each apart in front of it, then the check's reads of the installed catalog; then,
 * made of their answers, the replay of what no proof proves and its scratch descriptions, and the transaction's
 * ROLLBACK. migrate runs it after every apply; `grizzle drift` runs it alone. A folder not yet applied is the ledger's
 * mismatch: the latest complete folder's target is not the snapshot. The migration identity owns the schema and every
 * object in it. Its verdict says what a migrate records of the proofs (recordProofs).
 */
export const checkDrift = Effect.fn("checkDrift")(function* (
	session: MigrationSession,
	target: Checked,
	proofs: DriftProofs
): Effect.fn.Return<DriftVerdict, MigrateError<DriftCheckReason>> {
	const { key, snapshot } = target
	const { verdict, ledger } = yield* readDrift(session, target, proofs)
	/** Each mismatch is a fact of its own, which the report lists one per line. */
	const mismatches = [...ledgerMismatches(snapshot, ledger), ...verdict.mismatches]
	if (Arr.isReadonlyArrayNonEmpty(mismatches)) {
		return yield* stopped(new Drifted({ key, snapshot: snapshot.fingerprint, mismatches }))
	}
	return verdict
})

/**
 * The proofs a drift check holds the catalog to: the ones it reads itself, apart in front of its transaction (`read`,
 * `grizzle drift`'s), or the ones an apply's survey read under its apply lock (`surveyed`, Planned `proofs`), which no
 * file of the apply writes, so the check after its files reads them no second time.
 */
export type DriftProofs =
	| { readonly kind: "read" }
	| { readonly kind: "surveyed"; readonly held: ReadonlyMap<string, ProofRow> }

/**
 * The drift check of one schema's catalog against `snapshot` as checkDrift runs it, under the proofs `given` says, its
 * verdict and the ledger it read beside it, judged by neither: what checkDrift refuses drift by.
 */
const readDrift = Effect.fn("readDrift")(function* (
	session: MigrationSession,
	target: Checked,
	given: DriftProofs
): Effect.fn.Return<
	{ readonly verdict: DriftVerdict; readonly ledger: LedgerState },
	MigrateError<DriftUnchecked>
> {
	const { key, snapshot, statements, proofs, folders } = target
	const unchecked = uncheckedOf(key)
	/** Whether the ledger and, where the check reads them, the proofs exist, so the reads after name only tables the
	 * catalog holds. */
	const present = yield* Effect.mapError(
		session.apart([
			ledgerExistsRead(key),
			...(given.kind === "read" ? [proofsExistRead(key)] : [])
		]),
		unchecked
	)
	const ledger = yield* ledgerPresence(key, sentAnswer(present, 0)).pipe(
		Effect.fromResult,
		Effect.mapError(unchecked)
	)
	/** Where the proofs that hold come from: the rows read apart where the check reads them and their table exists, or
	 * those it holds already, the survey's, or none where no proofs' table stands, so everything is unproven, and the
	 * replay whole. */
	const known:
		| { readonly kind: "rows" }
		| { readonly kind: "held"; readonly held: ReadonlyMap<string, ProofRow> } =
		given.kind === "surveyed"
			? { kind: "held", held: given.held }
			: (yield* sentAnswer(present, 1).pipe(
						proofsPresence,
						Effect.fromResult,
						Effect.mapError(unchecked)
				  )) === "present"
				? { kind: "rows" }
				: { kind: "held", held: new Map() }
	/** The rows of each that exists, apart in front of the check's transaction: the ledger's, its folders' then its
	 * files', then the proofs' where the check reads them. */
	const ledgerRows = ledger === "installed" ? ledgerRowsRead(statements) : []
	const proofRows = known.kind === "rows" ? [proofRowsRead(proofs)] : []
	const held = (
		answers: ReadonlyArray<ApartAnswer>
	): Result.Result<ReadonlyMap<string, ProofRow>, ServerError | CatalogRowRefused> =>
		known.kind === "rows"
			? heldProofs(proofs, sentAnswer(answers, ledgerRows.length))
			: Result.succeed(known.held)
	const { verdict, alone } = yield* driftAlongside(
		session,
		snapshot,
		Arr.map(folders, driftFolderOf),
		[...ledgerRows, ...proofRows],
		held
	)
	const read: LedgerRead =
		ledger === "absent"
			? { kind: "absent" }
			: yield* installedLedger(key, [sentAnswer(alone, 0), sentAnswer(alone, 1)]).pipe(
					Effect.fromResult,
					Effect.mapError(unchecked)
				)
	return { verdict, ledger: ledgerStateOf(key, read) }
})

/** A drift check's failure to reach a verdict on `schema`'s catalog. */
const uncheckedOf =
	(key: InstallationKey) =>
	(failure: DriftUnchecked["failure"]): MigrateError<DriftUnchecked> =>
		stopped(new DriftUnchecked({ key, failure }))

/**
 * The drift check of `snapshot` as one transaction over two flights (checkDrift's header), the statements `apart` sent
 * apart in front of it, their answers read into the proofs that hold (`held`): its verdict, and the answers apart.
 */
const driftAlongside = Effect.fn("driftAlongside")(function* (
	session: MigrationSession,
	snapshot: DeploySnapshot,
	folders: ReadonlyArray<DriftFolder>,
	apart: ReadonlyArray<BatchStatement>,
	held: (
		answers: ReadonlyArray<ApartAnswer>
	) => Result.Result<ReadonlyMap<string, ProofRow>, ServerError | CatalogRowRefused>
): Effect.fn.Return<
	{ readonly verdict: DriftVerdict; readonly alone: ReadonlyArray<ApartAnswer> },
	MigrateError<DriftUnchecked>
> {
	const unchecked = uncheckedOf(snapshot.key)
	const drift = yield* driftCheck(snapshot, session.installation, folders).pipe(
		Effect.fromResult,
		Effect.mapError(unchecked)
	)
	const answered = yield* Effect.mapError(
		session.alongside(
			apart,
			Arr.map(drift.first, (st) => st.statement),
			(alone, first) => Result.flatMap(held(alone), (rows) => drift.after(rows, first)),
			driftTransaction
		),
		unchecked
	)
	const opened = yield* answered.framed.pipe(
		Effect.fromResult,
		Effect.mapError((failure) => failure.pipe(decidingFailure, unchecked))
	)
	const made = yield* opened.made.pipe(Effect.fromResult, Effect.mapError(unchecked))
	const second = yield* made.second.pipe(
		Effect.fromResult,
		Effect.catch((failure) =>
			Effect.flatMap(driftFailure(session, made.value.replay, failure), (refused) =>
				refused.pipe(unchecked, Effect.fail)
			)
		)
	)
	const verdict = yield* made.value.read(second).pipe(Effect.fromResult, Effect.mapError(unchecked))
	return { verdict, alone: answered.alone }
})

/**
 * `schema`'s ledger as an apply reads it (ledger.ts ledgerStateOf), in steps of statements apart: where the ledger
 * stands, in the internals schema or where a former layout laid it (LedgerAt, ledgerPlaced), then, only where it does,
 * its rows, by the statements of where it stands. A step the server does not answer is LedgerUnread.
 */
export const readLedger = Effect.fn("readLedger")(function* (
	session: MigrationSession,
	key: InstallationKey,
	root: string,
	statements: LedgerStatements
): Effect.fn.Return<LedgerState, MigrateError<ApplyReason>> {
	const apart = (read: readonly [BatchStatement, ...Array<BatchStatement>]) =>
		Effect.mapError(session.apart(read), (failure) => stopped(new LedgerUnread({ key, failure })))
	const present = yield* apart([
		ledgerExistsRead(key),
		formerLedgerRead(root, "rooted"),
		formerLedgerRead(root, "prefixed")
	])
	const presence = (at: number) =>
		ledgerPresence(key, sentAnswer(present, at)).pipe(Effect.fromResult, Effect.mapError(stopped))
	const found = {
		internals: yield* presence(0),
		rooted: yield* presence(1),
		prefixed: yield* presence(2)
	}
	const place = yield* ledgerPlaced(key, root, found).pipe(
		Effect.fromResult,
		Effect.mapError(stopped)
	)
	if (place === "absent") {
		return ledgerStateOf(key, { kind: "absent" })
	}
	const at =
		place === "internals"
			? statements
			: yield* Effect.fromResult(formerStatementsFor(key, root, place))
	const rows = yield* apart(ledgerRowsRead(at))
	const read = yield* installedLedger(key, [sentAnswer(rows, 0), sentAnswer(rows, 1)]).pipe(
		Effect.fromResult,
		Effect.mapError(stopped)
	)
	return ledgerStateOf(key, read)
})

/**
 * The proofs a drift check that found no drift found (DriftVerdict proofs), recorded under the apply lock in a
 * transaction of their own: every row deleted and the check's rows written, where the check's rows are not the ones it
 * read; nothing where they are, or where the snapshot holds no proofs table, as the empty snapshot of a schema with no
 * committed migration does not.
 */
const recordProofs = (
	session: MigrationSession,
	target: Checked,
	verdict: DriftVerdict
): Effect.Effect<void, MigrateError<ApplyReason>> => {
	const held = verdict.proofs
	const { key, snapshot, proofs } = target
	if (
		held.kind === "held" ||
		!Arr.some(snapshot.manifest.objects, (o) => o.ident === proofsIdent(internalsSchema(key)))
	) {
		return Effect.void
	}
	return Effect.mapError(
		session.transaction(
			Arr.map(
				[
					oneShotStatement(proofs.clear.text, []),
					oneShotStatement(
						proofs.record.text,
						Arr.map(proofs.record.bind(held.rows), textArrayParam)
					)
				],
				(statement): StagedStatement => ({ stage: proofsStage, statement })
			)
		),
		(failure: BatchFailure | InputTooLarge | StatementTooLarge) =>
			stopped(
				new ProofsUnrecorded({
					key,
					failure: decidingFailure(failure)
				})
			)
	)
}

/**
 * The former space a session's own apply states: none beyond the session's connection (StatedFormerSpace `unstated`),
 * whose space is then the one candidate its former roles are bound under: a session is one installation's, under the
 * one role space its connection names, so a crossing it runs renames roles that stand under that space.
 */
const sessionFormerSpace: StatedFormerSpace = { kind: "unstated" }

/**
 * Applies every committed target on a session: binds every target (checkTargets) to the session's installation before
 * a statement is sent, then applies them (applyChecked). A refusal of any schema's binding runs no statement of any
 * folder.
 */
export const applyOnSession = Effect.fn("applyOnSession")(function* (
	session: MigrationSession,
	targets: ReadonlyArray<CommittedTarget>,
	lockWait: LockWait
): Effect.fn.Return<ReadonlyArray<SchemaApplyReport>, MigrateError<ApplyReason>, Scope.Scope> {
	const formers = yield* boundFormers(session, targets, sessionFormerSpace)
	const checked = yield* Effect.fromResult(checkTargets(targets, session.installation, formers))
	return yield* applyChecked(session, checked, lockWait)
}, Effect.scoped)

/** States every committed target's apply on a session as `grizzle plan` does (planChecked): binds every target
 * (checkTargets) to the session's installation first, then reads each ledger and plans, running nothing. */
export const planOnSession = Effect.fn("planOnSession")(function* (
	session: MigrationSession,
	targets: ReadonlyArray<CommittedTarget>
): Effect.fn.Return<ReadonlyArray<SchemaVerdict>, MigrateError<ApplyReason>> {
	const formers = yield* boundFormers(session, targets, sessionFormerSpace)
	const checked = yield* Effect.fromResult(checkTargets(targets, session.installation, formers))
	return yield* planChecked(session, checked)
})

/**
 * Checks every committed target's drift on a session as `grizzle drift` does (driftChecked): binds every target
 * (checkTargets) to the session's installation first, then runs no file and signs no login in.
 */
export const driftOnSession = Effect.fn("driftOnSession")(function* (
	session: MigrationSession,
	targets: ReadonlyArray<CommittedTarget>
): Effect.fn.Return<void, MigrateError<DriftReason>> {
	const checked = yield* Effect.fromResult(checkTargets(targets, session.installation, noFormers))
	return yield* driftChecked(session, checked)
})

/**
 * Applies every checked target on a session: plans every schema and resolves every login's sign-in (sign-in.ts), then
 * drops the orphaned roles of the targets the database holds no ledger of (orphans.ts), which their files create, then
 * runs the plans in order, then sets every login's sign-in, then gives the decoder logins their replication right, then
 * checks every schema's drift, recording each one's proofs once its check found no drift, under its apply lock; last,
 * once every schema's catalog is its snapshot's, so every relation of its levels is one it installed and owns, it states
 * the size of each of them counted empty unknown (sizesUnknown).
 */
const applyChecked = Effect.fn("applyChecked")(function* (
	session: MigrationSession,
	checked: ReadonlyArray<Checked>,
	lockWait: LockWait
): Effect.fn.Return<ReadonlyArray<SchemaApplyReport>, MigrateError<ApplyReason>, Scope.Scope> {
	const { planned, given, signIn, orphans } = yield* surveyAll(session, checked)
	yield* signalGranted(session, planned)
	const signIns = yield* resolveSignIns(
		session,
		Arr.flatMap(checked, (c) => c.logins),
		signIn
	)
	/** The targets the database holds no ledger of: only their roles can stand with nothing depending on them. */
	const fresh = Arr.filter(planned, (p) => p.ledger === "absent")
	yield* orphansDroppedOf(
		session,
		Arr.map(fresh, (p) => p.checked.snapshot.key),
		orphans
	).pipe(Effect.mapError((failure) => stopped(new OrphansUnadopted({ orphans: failure }))))
	const reports: Array<SchemaApplyReport> = []
	for (const p of planned) {
		const report = yield* runPlan(session, p, lockWait)
		reports.push(report)
	}
	yield* applySignIns(session, signIns)
	for (const p of planned) {
		yield* grantReplicationRight(session, p.checked.key, p.checked.decoder, given)
	}
	for (const p of planned) {
		const verdict = yield* checkDrift(session, p.checked, { kind: "surveyed", held: p.proofs })
		yield* recordProofs(session, p.checked, verdict)
	}
	for (const p of planned) {
		yield* sizesUnknown(session, p.checked.key, p.checked.snapshot.levels)
	}
	return reports
})

/**
 * One schema's apply as `grizzle plan` and `grizzle migrate` state it before any statement runs (RunVerdict), from its
 * plan: nothing to apply where no folder runs, the database at the snapshot by the ledger's own check (planApply refuses
 * a chain that does not end at it); else the folders that run, from the database's latest target to the snapshot's,
 * each classed whole from its files, a resumed one's among them (deploy/ledger/compat.ts runStep).
 */
export interface SchemaVerdict {
	readonly key: InstallationKey
	readonly verdict: RunVerdict
}

/** The verdict of a plan `plan` (SchemaVerdict). */
const verdictOf = (plan: ApplyPlan): SchemaVerdict => {
	const runs = plan.runs
	return {
		key: plan.key,
		verdict: Arr.isReadonlyArrayNonEmpty(runs)
			? {
					kind: "folders",
					count: runs.length,
					from: plan.before.latest,
					to: plan.after,
					step: runStep(
						Arr.map(runs, (r) => ({ name: r.folder.name, files: Arr.map(r.folder.files, stepFile) }))
					)
				}
			: { kind: "none", at: plan.after }
	}
}

/**
 * Every checked target's verdict (SchemaVerdict), reading each one's ledger and planning its folders, taking no apply
 * lock and running nothing: what `grizzle plan` prints, before a deploy applies anything.
 */
const planChecked = Effect.fn("planChecked")(function* (
	session: MigrationSession,
	checked: ReadonlyArray<Checked>
): Effect.fn.Return<ReadonlyArray<SchemaVerdict>, MigrateError<ApplyReason>> {
	const verdicts: Array<SchemaVerdict> = []
	for (const c of checked) {
		const state = yield* readLedger(session, c.key, formerRoot(c.key), c.statements)
		const plan = yield* Effect.fromResult(
			verifiedHistory(c, state).pipe(Result.flatMap((verified) => planApply(c, verified)))
		)
		verdicts.push(verdictOf(plan))
	}
	return verdicts
})

/**
 * Checks every checked target's catalog against its snapshot without applying anything: the drift check of each
 * schema, in order, with no apply lock taken and no file run. The first schema that drifts refuses, as migrate's drift
 * stage does.
 */
const driftChecked = Effect.fn("driftChecked")(function* (
	session: MigrationSession,
	checked: ReadonlyArray<Checked>
): Effect.fn.Return<void, MigrateError<DriftCheckReason>> {
	for (const target of checked) {
		yield* checkDrift(session, target, { kind: "read" })
	}
})

/**
 * What `grizzle migrate` and `grizzle drift` are given: the migration identity's connection and every target, each a
 * CommittedTarget, which only the offline parse mints (input.ts committedTarget): neither command parses a committed
 * file, and none is handed one the parse has not proved.
 */
export interface MigrationInput {
	readonly connection: MigrationConnection
	readonly targets: ReadonlyArray<CommittedTarget>
}

/**
 * What `grizzle migrate` and `grizzle plan` take (MigrationInput), and the space the operator states a crossing's
 * former roles stand under (`--former-role-prefix`, former-roles.ts StatedFormerSpace), which boundFormers adds to the
 * connection's own.
 */
export interface ApplyInput extends MigrationInput {
	readonly formerRoles: StatedFormerSpace
}

export type { Ready } from "#adapter/migrate/ready.ts"

/** What `grizzle migrate` takes (ApplyInput), and when it runs once its offline work is done (ready.ts Ready). */
export interface MigrateInput extends ApplyInput {
	readonly ready: Ready
}

/**
 * What bounds every lock wait of a session (boundSession): `grizzle migrate`'s, its lock wait (LockWait); `grizzle
 * plan`'s, which takes no lock it waits for past the reads it plans by, the same lock wait's default bound is its own
 * call's to state, so a plan's session is bounded by the server's lock_timeout as it stands.
 */
type SessionBound = { readonly kind: "migrate"; readonly lockWait: LockWait } | { readonly kind: "plan" }

/**
 * lock_timeout for the whole session, set once as it opens, before any read (`SELECT set_config('lock_timeout',
 * '<ms>ms', false)`, at least 1 ms, since 0 would disable it): every statement it sends after, a catalog read among them,
 * waits no longer on a lock than the run's lock wait. A read of the installed catalog may take locks it never names
 * (PostgreSQL 19 ruleutils.c: pg_get_viewdef and pg_get_ruledef deparse a view's query through AcquireRewriteLocks,
 * ACCESS SHARE on every relation it reads, so a session holding one of them ACCESS EXCLUSIVE stalled `grizzle migrate
 * --lock-wait 0` unbounded); bounded, it is refused 55P03 at the lock wait instead. A transaction that takes the ledger
 * sets its own, the rest of the lock wait, as before (ledgerLockTexts), local to it.
 */
const boundSession = (
	session: MigrationSession,
	bound: SessionBound
): Effect.Effect<void, MigrateError<SessionUnbounded>> => {
	switch (bound.kind) {
		case "plan":
			return Effect.void
		case "migrate":
			return session
				.apart([oneShotStatement(sessionLockTimeout(bound.lockWait.millis).sql, [])])
				.pipe(
					Effect.asVoid,
					Effect.mapError((failure) => stopped(new SessionUnbounded({ failure })))
				)
	}
}

/** `SELECT set_config('lock_timeout', '<millis>ms', false)`, at least 1 ms: the session's lock_timeout (boundSession). */
const sessionLockTimeout = (millis: number): CatalogQuery<string> => ({
	sql: emitCatalog(
		C.query(
			[C.catalogCall("set_config", [C.text("lock_timeout"), C.text(`${Math.max(1, millis)}ms`), C.bool(false)])],
			[],
			[]
		)
	),
	what: "the session's lock_timeout",
	row: ([setting]) => setting
})

/**
 * Binds every target to the connection's installation (checkTargets), then connects as the migration identity and
 * runs `run` over the session and the bound targets: a target refused is refused before any connection is opened.
 */
const withCheckedSession = <A, R extends MigrateReason>(
	input: MigrationInput,
	run: (
		session: MigrationSession,
		checked: ReadonlyArray<Checked>
	) => Effect.Effect<A, MigrateError<R>, Scope.Scope>
): Effect.Effect<A, MigrateError<R | TargetReason | ConnectRefused>, Scope.Scope> =>
	Effect.gen(function* () {
		const checked = yield* Effect.fromResult(
			checkTargets(input.targets, connectionInstallation(input.connection), noFormers)
		)
		const session = yield* openMigrationSession(input.connection)
		return yield* run(session, checked)
	})

/**
 * As withCheckedSession, each target checked offline first, so a target refused is refused before any session opens;
 * then, once the session is open and `go` has come (`grizzle migrate`'s ready.ts awaitGo; at once for `grizzle
 * plan`), nothing of the database read before it, each target's former roles bound (boundFormers, under the space `stated` adds) and the targets checked
 * again under them, which `run` takes: what `grizzle migrate` and `grizzle plan` run a crossing's folders by.
 */
const withBoundSession = <A, R extends MigrateReason, G>(
	input: ApplyInput,
	go: Effect.Effect<void, never, G>,
	bound: SessionBound,
	run: (
		session: MigrationSession,
		checked: ReadonlyArray<Checked>
	) => Effect.Effect<A, MigrateError<R>, Scope.Scope>
): Effect.Effect<
	A,
	MigrateError<R | TargetReason | ConnectRefused | FormerRolesUnbound | SessionUnbounded | LockWaitExpired>,
	Scope.Scope | G
> =>
	Effect.gen(function* () {
		const installation = connectionInstallation(input.connection)
		const offline = yield* Effect.fromResult(checkTargets(input.targets, installation, noFormers))
		const session = yield* openMigrationSession(input.connection)
		/** Nothing of the database is read before the go: the binding, the survey under the lock and every folder
		 * after it. */
		yield* go
		yield* boundSession(session, bound)
		const formers = yield* boundFormers(session, input.targets, input.formerRoles)
		/** Bound nothing, the targets stand as checked offline: each is filled once. */
		const checked =
			formers.size === 0
				? offline
				: yield* Effect.fromResult(checkTargets(input.targets, installation, formers))
		return yield* Effect.catch(run(session, checked), (error: MigrateError<R>) =>
			lockWaitOfRead(session, bound, checked, error)
		)
	})

/**
 * One mapping at the session's boundary, for every statement the migration session sends (boundSession): a failure
 * whose server refusal is 55P03, a lock the session's lock_timeout, its lock wait, would not wait for past it, is
 * LockWaitExpired naming the sessions holding a lock on the installations' tables (lockHoldersRead), whatever read or
 * statement met it, a catalog read's (`catalog`) among them; one already LockWaitExpired, a file's first locks', stands.
 * Any other failure, or a plan's session, which states no lock wait, stands as it is.
 */
const lockWaitOfRead = <R extends MigrateReason>(
	session: MigrationSession,
	bound: SessionBound,
	checked: ReadonlyArray<Checked>,
	error: MigrateError<R>
): Effect.Effect<never, MigrateError<R | LockWaitExpired>> => {
	const reason: MigrateReason = error.reason
	const [first] = checked
	if (
		bound.kind !== "migrate" ||
		first === undefined ||
		reason._tag === "LockWaitExpired" ||
		!("failure" in reason) ||
		!refusedForLock(reason.failure)
	) {
		return Effect.fail(error)
	}
	const key = "key" in reason ? reason.key : first.key
	const levels = Arr.flatMap(checked, (c) => [
		internalsSchema(c.key),
		...Arr.map(c.snapshot.levels, (l) => String(l.schema))
	])
	return session
		.apart([oneShotStatement(lockHoldersRead.sql, [textArrayParam(levels)])])
		.pipe(
			Effect.flatMap((answers) => Effect.fromResult(apartRows(lockHoldersRead, sentAnswer(answers, 0)))),
			Effect.match({
				onFailure: (): ReadonlyArray<LockHolder> => [],
				onSuccess: (tables): ReadonlyArray<LockHolder> =>
					Arr.dedupeWith(
						Arr.map(tables, (t) => t.holder),
						(x, y) => x.pid === y.pid
					)
			}),
			Effect.flatMap((holders) =>
				new LockWaitExpired({
					key,
					at: { kind: "catalog" },
					waitedMillis: bound.lockWait.millis,
					holders
				}).pipe(stopped, Effect.fail)
			)
		)
}

/** Whether `failure`, a reason's, is the server's 55P03: refused itself, or a statement of a step refused so. */
const refusedForLock = (failure: unknown): boolean => {
	if (typeof failure !== "object" || failure === null || !("_tag" in failure)) {
		return false
	}
	if (failure._tag === "ServerError" && "sqlstate" in failure) {
		return failure.sqlstate === sqlstates.lockNotAvailable
	}
	return failure._tag === "BatchRefused" && "failure" in failure && refusedForLock(failure.failure)
}

/**
 * `grizzle drift`: binds every target, then connects as the migration identity and checks each one's catalog,
 * applying nothing.
 */
export const checkDriftOf = Effect.fn("checkDriftOf")(function* (
	input: MigrationInput
): Effect.fn.Return<void, MigrateError<DriftReason>, Scope.Scope> {
	return yield* withCheckedSession(input, driftChecked)
}, Effect.scoped)

/** `grizzle plan`: binds every target, then connects as the migration identity and states each one's apply before
 * anything runs (planChecked), applying nothing. */
export const planMigrations = Effect.fn("planMigrations")(function* (
	input: ApplyInput
): Effect.fn.Return<ReadonlyArray<SchemaVerdict>, MigrateError<ApplyReason>, Scope.Scope> {
	return yield* withBoundSession(input, Effect.void, { kind: "plan" }, planChecked)
}, Effect.scoped)

/** `grizzle migrate`: binds every target, then connects as the migration identity and applies every target. */
export const applyMigrations = Effect.fn("applyMigrations")(function* (
	input: MigrateInput,
	lockWait: LockWait
): Effect.fn.Return<
	ReadonlyArray<SchemaApplyReport>,
	MigrateError<ApplyReason>,
	Scope.Scope | Stdio.Stdio | FileSystem.FileSystem | Path.Path
> {
	const go = awaitGo(
		input.ready,
		Arr.map(input.targets, (t) => t.key)
	)
	return yield* withBoundSession(input, go, { kind: "migrate", lockWait }, (session, checked) =>
		applyChecked(session, checked, lockWait)
	)
}, Effect.scoped)
