import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { Array as Arr, Effect, Option, Order, Result, type Scope } from "effect"
import {
	driftCheck,
	type DriftFolder,
	driftTransaction,
	type DriftVerdict,
	heldProofs,
	ledgerMismatches,
	type ProofRow,
	proofRowsRead,
	proofsExistRead,
	anyProofHeld,
	proofsHeldRead,
	proofsPresence,
	type ReplayRange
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
	ServerError,
	StatementTooLarge
} from "#adapter/errors/failures.ts"
import {
	AdviceRefused,
	ApplyBusy,
	BracketFailed,
	Drifted,
	DriftUnchecked,
	FileCommitLost,
	FileCommitRefused,
	GuardedTableUnbracketed,
	InputRefused,
	LedgerUncompiled,
	LedgerUnlocked,
	LockTableExhausted,
	type LockedTransaction,
	LockTableShort,
	LockUnread,
	type MigrateError,
	MigratorPreloads,
	OwnedByAnother,
	OwnerUnread,
	ProofsUnrecorded,
	SurveyFailed,
	type RecordPlace,
	RecordFailed,
	ReplayRefused,
	RoleUnread,
	SignInUnplanned,
	StackTooShallow,
	StatementFailed,
	type StatementFailure,
	LedgerUnread,
	stopped,
	TransactionFailed
} from "#adapter/migrate/errors.ts"

import {
	type MigrationTarget,
	type ParsedFile,
	type ParsedFolder,
	type ParsedTarget,
	parseTarget
} from "#adapter/migrate/input.ts"

import { ownSettingsQuery } from "#adapter/admission/roles.ts"
import { toResult } from "#adapter/engine.ts"
import { AdviceUnloaded } from "#adapter/errors/execution.ts"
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
	statementsFor
} from "#adapter/migrate/ledger.ts"
import {
	attributeGrantColumn,
	decoderRole,
	grantReplicationRight,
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
import { type ApplyPlan, planApply, runFiles } from "#adapter/migrate/plan.ts"
import {
	apartRow,
	apartRows,
	decidingFailure,
	connectionInstallation,
	type MigrationConnection,
	type MigrationSession,
	type MigrationStage,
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
	snapshotLogins
} from "#adapter/migrate/sign-in.ts"
import {
	type ApartAnswer,
	type BatchStatement,
	oneShotStatement,
	sentAnswer
} from "#adapter/wire/batch.ts"
import { booleanCell, type CatalogQuery } from "#adapter/wire/statement.ts"
import { reportedOwner } from "#adapter/witness/keylaw.ts"
import type { EmittedText, LawId, ObjectName, SchemaFingerprint } from "#compiler/plan/common.ts"
import {
	levelsRoot,
	C,
	dataStepBracket,
	dataStepRecheckName,
	emitCatalog,
	immutableTriggerName,
	immutableTruncateTriggerName,
	lawsOfConstraint,
	loadedModuleColumns,
	planAdviceModule,
	proofsIdent,
	proofStatements,
	replayLocks,
	sqlstateClass,
	sqlstates,
	textArrayParam,
	textParam
} from "#compiler/plan/migrate.ts"
import type {
	FolderLaws,
	InstallationNames,
	ProofStatements,
	RecordedStanding
} from "#compiler/plan/migration.ts"
import type { DeploySnapshot, LedgerState, LedgerStatements } from "#compiler/plan/serve.ts"

/**
 * `grizzle migrate`: the apply runner.
 *
 * The command line reads each declared schema's snapshot.json and migration folders and calls applyMigrations with
 * the migration identity's connection: the CLI does the filesystem work, then calls adapter/migrate. Every step sends
 * its statements together, in one flight (session.ts). Before any statement of any folder runs:
 *
 * 1. Input (input.ts), for every schema, before anything is read: each folder's name, meta.json and files read as
 *    drafted; no file controls the transaction itself.
 * 2. The survey step, one flight for every schema: the session's role, the server's settings and whether its backend
 *    loaded pg_plan_advice, its role's own stored settings, then for each schema its owner, its apply lock, its
 *    ledger and its proofs, each statement apart. The session must have loaded the library, by the modules its backend loaded, and its
 *    role must store no session_preload_libraries of its own, so that every login's session, which takes the
 *    database's and the server's, loads it too (AdviceUnloaded, MigratorPreloads): a statement the server plans without
 *    it ignores the advice grizzle carries, and a function's advice is parsed as its CREATE FUNCTION runs only where the
 *    library is loaded. Its answers are judged for each schema in the order given:
 *    - Identity. Migrations run as the migration identity, which owns the schema: the role that connects, whatever its
 *      name, for neither the snapshot nor the drafted SQL names it. A schema that exists must be the session role's;
 *      one that does not yet is created by the first migration, and so the role's. Anything else is refused.
 *    - The apply lock. A session-level advisory lock keyed by the schema, its key derived on the host from the
 *      schema's name (sql/catalog.ts AdvisoryLock), taken with pg_try_advisory_lock, so two applies of one schema
 *      never interleave their files; a second apply is refused rather than waiting, because a waiting statement's
 *      snapshot would hold up the first one's CREATE INDEX CONCURRENTLY (its wait for older snapshots) while the first
 *      holds the lock the second waits on. The ledger is read after the lock in the same flight, so under it when it
 *      is taken; a refused apply's read is discarded. Every lock taken is released when the apply ends, in one step,
 *      and with the session in any case.
 *    - The ledger (ledger.ts), its absence read as the schema's empty snapshot, and the plan (plan.ts): which folders
 *      are applied, which resumes, which run; an out-of-order folder, a source that is not the latest target, a chain
 *      that does not end at the known snapshot, or an unresolved marker refuses the apply.
 *
 * Then every planned file runs, folder by folder:
 *
 * - a transactional file: one flight, BEGIN ISOLATION LEVEL READ COMMITTED (migrate/session.ts fileTransaction), the
 *   ledger's ACCESS EXCLUSIVE lock, each statement in order, then the folder's row where the ledger does not hold it yet
 *   (FolderLedger), the folder's row as the file enters it (ledger/ledger.ts enterFile: the target and meta.json of
 *   the draft that runs it, a redraft's among them, and the files started with it) and the file's row, then COMMIT;
 *   any failure rolls the whole file back, its rows with it;
 * - a no-transaction file (`-- grizzle: no-transaction` first): its folder's row, where the ledger does not hold it
 *   yet, and the folder's row as the file enters it, the file counted started, under the ledger's lock, in a
 *   transaction of its own, so the ledger records the folder stopped within the file while its statements run and a
 *   redraft cannot resume over them (deploy/ledger/decide.ts); then each statement alone, in autocommit, in a step of
 *   its own; then the rows, under the lock, in a transaction of their own. Each statement is a step because
 *   whether it runs depends on the answer of the one before it: a failure stops at the failing statement, so a failed
 *   CREATE INDEX CONCURRENTLY never lets a later statement run, and a rerun runs the file again from its first
 *   statement, which its drafted statements make safe;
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
 * What an apply did to one schema.
 */
export interface SchemaApplyReport {
	/** The declared schema's name and its PostgreSQL schema. */
	readonly schemaName: string
	readonly schema: string
	/** The latest applied target before and after. */
	readonly before: SchemaFingerprint
	readonly after: SchemaFingerprint
	readonly applied: ReadonlyArray<{
		readonly folder: string
		readonly files: ReadonlyArray<string>
		readonly resumed: boolean
	}>
}

/**
 * The key of `schema`'s apply lock (sql/catalog.ts AdvisoryLock), as every statement that takes or releases it prints
 * it.
 */
export const applyLockKey = (schema: string): C.CatalogExpr =>
	C.literal(C.advisoryKey({ kind: "apply", schema }), "bigint")

/**
 * A schema's apply lock: the statement that tries to take it, answering whether it did, and the statement that releases
 * it, each with the lock's key as a literal (applyLockKey), so neither takes a parameter. Every command that changes an
 * installation takes it first, migrate's survey and uninstall's first step, so neither interleaves with another.
 */
export interface ApplyLock {
	readonly take: CatalogQuery<boolean>
	readonly release: EmittedText
}

/** The apply lock of `schema`. */
export const applyLock = (schema: string): ApplyLock => {
	const key = applyLockKey(schema)
	return {
		take: {
			sql: emitCatalog(
				C.query([C.asText(C.catalogCall("pg_try_advisory_lock", [key]))], [], undefined)
			),
			what: "a Boolean",
			row: ([taken]) => booleanCell(taken)
		},
		release: emitCatalog(
			C.query([C.asText(C.catalogCall("pg_advisory_unlock", [key]))], [], undefined)
		)
	}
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
			C.eq(loadedModules.col(loadedModuleColumns[0]), C.text(planAdviceModule))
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
			undefined
		)
	),
	what: "a role name, nine settings, a loaded library and two privileges",
	row: ([user, stackDepth, pageBytes, loaded, walLevelText, attribute, membership, ...table]) => {
		const walLevel = Option.fromNullishOr(walLevelText).pipe(
			Option.flatMap(walLevelOf),
			Option.getOrUndefined
		)
		const lockTable = Option.getOrUndefined(lockTableOf(table))
		const adviceLoaded = booleanCell(loaded)
		const attributeGranted = booleanCell(attribute)
		const membershipGranted = booleanCell(membership)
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
	sql: emitCatalog(C.query(lockTableColumns, [], undefined)),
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
			C.eq(namespace.col("nspname"), C.param(1, "text"))
		)
	),
	what: "a role name",
	row: roleName
}

/**
 * The tables of the schemas $2 that carry an immutability guard of $1 (physical/ddl/immutable.ts
 * immutableTriggerName, immutableTruncateTriggerName), each as `<schema>.<table>`: the tables a no-transaction custom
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
					C.any(g.col("tgname"), C.arrayParam(1, "text"))
				)
			)
		),
		what: "a guarded table",
		row: ([schema, name]) =>
			schema === undefined || name === undefined ? undefined : `${schema}.${name}`
	}
})()

/**
 * The re-checks of a data step in the schemas $1, by schema and name: each function named $2 (core/identity.ts
 * dataStepRecheckName; physical/ddl/recheck.ts), one a level at most. What a custom migration's data step calls after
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
				C.and([
					C.eq(f.col("pronamespace"), n.col("oid")),
					C.eq(C.asText(f.col("proname")), C.param(2, "text")),
					C.any(n.col("nspname"), C.arrayParam(1, "text"))
				])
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
	/** Whether its proofs held a proof when the apply read them, under its apply lock. */
	readonly proven: Proven
}

/**
 * Whether a schema's proofs hold any proof: none where its proofs' table is absent, before its first migration, or
 * empty, after a migration whose drift check never recorded what it proved (a refusal, an interruption), so its drift
 * check replays every object of the snapshot (admission/drift.ts heldProofs).
 */
type Proven = "none" | "held"

/**
 * A schema's target, parsed before any session opens (checkTarget): its snapshot and its committed folders as parsed
 * (ParsedTarget), which the drift check names a function's defining statement from, its ledger's and its proofs'
 * statements, its apply lock, and its live source's decoder login under the installation's role space, by the name its
 * snapshot gives it (live.ts decoderRole), none where it installs none. The one representation of a target every stage
 * reads: the survey, the plan, the drift check and the proofs it records.
 */
export interface Checked extends ParsedTarget {
	readonly statements: LedgerStatements
	readonly proofs: ProofStatements
	readonly lock: ApplyLock
	readonly decoder: string | undefined
	/** Every login its snapshot creates, by its role under the installation's role space (sign-in.ts snapshotLogins). */
	readonly logins: ReadonlyArray<string>
}

export const checkTarget = (
	target: MigrationTarget,
	installation: InstallationNames
): Result.Result<Checked, MigrateError> =>
	Result.flatMap(parseTarget(target, installation), (parsed) =>
		Result.flatMap(statementsFor(parsed.schema), (statements) =>
			toResult(proofStatements(parsed.schema)).pipe(
				Result.mapError((error) => stopped(new LedgerUncompiled({ schema: parsed.schema, error }))),
				Result.flatMap((proofs) =>
					snapshotLogins(parsed.snapshot, installation.roles).pipe(
						Result.mapError((error) =>
							stopped(new SignInUnplanned({ schema: parsed.schema, error }))
						),
						Result.map((logins) => ({
							...parsed,
							statements,
							proofs,
							lock: applyLock(parsed.schema),
							decoder: decoderRole(parsed.snapshot, installation.roles),
							logins
						}))
					)
				)
			)
		)
	)

/**
 * Every target's input checked (checkTarget), in order, each parsed once: what migrate checks before it connects and
 * applies, and drift checks and judges by. A schema named twice is refused.
 */
const checkTargets = (
	targets: ReadonlyArray<MigrationTarget>,
	installation: InstallationNames
): Result.Result<ReadonlyArray<Checked>, MigrateError> =>
	Result.gen(function* () {
		const schemas = Arr.map(targets, (t) => levelsRoot(t.snapshot.levels).schema)
		const repeated = Arr.findFirst(schemas, (s, i) => schemas.indexOf(s) !== i)
		if (Option.isSome(repeated)) {
			return yield* new InputRefused({
				schema: repeated.value,
				fault: { kind: "repeatedSchema" }
			}).pipe(stopped, Result.fail)
		}
		const checked: Array<Checked> = []
		for (const t of targets) {
			checked.push(yield* checkTarget(t, installation))
		}
		return checked
	})

/**
 * The survey step's reads of one schema, apart and in the order it sends them (see the header): its owner, its apply
 * lock and whether its ledger and its proofs' table exist (ledger.ts ledgerExistsRead, admission/drift.ts
 * proofsExistRead). Each read's answer is at its position in this list,
 * counted from the schema's first answer, every schema sending each. A ledger's rows and whether the proofs hold one are
 * read in the step after, where each table exists (standingReads).
 */
const schemaReadOrder = ["owner", "lock", "ledger", "proofs"] as const
type SchemaRead = (typeof schemaReadOrder)[number]

/** The statements of a schema's survey reads, in schemaReadOrder. */
const schemaReads = (checked: Checked): ReadonlyArray<BatchStatement> => {
	const schema = checked.schema
	return [
		oneShotStatement(schemaOwner.sql, [textParam(schema)]),
		oneShotStatement(checked.lock.take.sql, []),
		ledgerExistsRead(schema),
		proofsExistRead(schema)
	]
}

/**
 * The survey step's reads of the session, apart, before every schema's: its role, the server's settings and its loaded
 * libraries (sessionRead), then its role's own stored settings (admission/roles.ts ownSettingsQuery), then what the
 * logins' sign-in reads of the server (sign-in.ts signInFactsRead).
 */
const sessionReads: Arr.NonEmptyReadonlyArray<BatchStatement> = [
	oneShotStatement(sessionRead.sql, []),
	oneShotStatement(ownSettingsQuery.sql, []),
	oneShotStatement(signInFactsRead.sql, [])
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
 * Each schema with where its answers start in the survey step: behind the session's reads, then the reads of the
 * schemas before it.
 */
const placed = (checked: ReadonlyArray<Checked>): ReadonlyArray<readonly [Checked, number]> =>
	Arr.zip(
		checked,
		Arr.scan(checked, sessionReads.length, (at, c) => at + schemaReads(c).length)
	)

/** The answer of a schema's read `read`, its answers starting at `at`. */
const readAnswer = (
	answers: ReadonlyArray<ApartAnswer>,
	at: number,
	read: SchemaRead
): ApartAnswer => sentAnswer(answers, at + schemaReadOrder.indexOf(read))

/** Whether a step took the apply lock `lock`: exactly when its statement answered true. */
export const lockTaken = (lock: ApplyLock, answer: ApartAnswer): boolean => {
	const taken = apartRow(lock.take, answer)
	return Result.isSuccess(taken) && taken.success
}

/**
 * The step that releases the apply locks the survey step took, `answers`, of the schemas `schemas`, each placed where
 * its answers start (placed); none when it took none.
 */
const releaseOf = (
	schemas: ReadonlyArray<readonly [Checked, number]>,
	answers: ReadonlyArray<ApartAnswer>
) =>
	Arr.flatMap(schemas, ([c, at]) =>
		lockTaken(c.lock, readAnswer(answers, at, "lock")) ? [oneShotStatement(c.lock.release, [])] : []
	)

/** What a schema's survey found standing under its apply lock: whether its ledger exists, and its proofs' table. */
interface Standing {
	readonly ledger: LedgerTable
	readonly proofs: "absent" | "present"
}

/**
 * One schema's checks from its answers in the survey step, from `at` on: its owner, its apply lock, and what stands of
 * its ledger and its proofs.
 */
const surveySchema = (
	checked: Checked,
	answers: ReadonlyArray<ApartAnswer>,
	at: number,
	user: string
): Result.Result<Standing, MigrateError> =>
	Result.gen(function* () {
		const { schema, lock } = checked
		const [owner] = yield* Result.mapError(
			apartRows(schemaOwner, readAnswer(answers, at, "owner")),
			(failure) => stopped(new OwnerUnread({ schema, failure }))
		)
		if (owner !== undefined && owner !== user) {
			return yield* new OwnedByAnother({ schema, owner, user }).pipe(stopped, Result.fail)
		}
		const taken = yield* Result.mapError(
			apartRow(lock.take, readAnswer(answers, at, "lock")),
			(failure) => stopped(new LockUnread({ schema, failure }))
		)
		if (!taken) {
			return yield* new ApplyBusy({ schema }).pipe(stopped, Result.fail)
		}
		const ledger = yield* Result.mapError(
			ledgerPresence(schema, readAnswer(answers, at, "ledger")),
			stopped
		)
		const proofs = yield* readAnswer(answers, at, "proofs").pipe(
			proofsPresence,
			Result.mapError((failure) => stopped(new LedgerUnread({ schema, failure })))
		)
		return { ledger, proofs }
	})

/**
 * A schema's reads of what stands, in the survey's second step, in the order it sends them: its ledger's rows where the
 * ledger exists, its folders' then its files' (ledgerRowsRead), read in the one step under the apply lock every write
 * of a ledger is made under, so the two reads of one ledger read one state; then whether its proofs' table holds a
 * proof where that exists.
 */
type StandingRead = "folders" | "files" | "proofs"

const standingReads = (standing: Standing): ReadonlyArray<StandingRead> => [
	...(standing.ledger === "installed" ? (["folders", "files"] as const) : []),
	...(standing.proofs === "present" ? (["proofs"] as const) : [])
]

/** The statement of a schema's read `read` of what stands. */
const standingStatement = (checked: Checked, read: StandingRead): BatchStatement => {
	switch (read) {
		case "folders":
			return ledgerRowsRead(checked.statements)[0]
		case "files":
			return ledgerRowsRead(checked.statements)[1]
		case "proofs":
			return proofsHeldRead(checked.proofs)
	}
}

/** One schema's plan from its ledger and its proofs as the survey read them. */
const planSchema = (
	checked: Checked,
	read: LedgerRead,
	proven: Proven
): Result.Result<Planned, MigrateError> =>
	Result.map(planApply(checked, ledgerStateOf(checked.schema, read)), (plan) => ({
		checked,
		plan,
		ledger: read.kind,
		proven
	}))

/**
 * The survey step (see the header): every schema's reads in one flight, every apply lock it took released when the
 * scope ends, in one step, and each schema planned from its answers in the order given, the plans refused where the
 * server's lock table cannot hold their largest transaction (lockTableHolds), so no plan it answers is unchecked. The
 * release is registered as soon as the flight has answered, without a moment for an interruption between; an
 * interruption of the flight itself cancels it, and its session, retired, releases whatever it holds when it closes.
 */
const surveyAll = Effect.fn("surveyAll")(function* (
	session: MigrationSession,
	checked: ReadonlyArray<Checked>
): Effect.fn.Return<
	{
		readonly planned: ReadonlyArray<Planned>
		readonly given: C.ReplicationGiven
		readonly signIn: SignInFacts
	},
	MigrateError,
	Scope.Scope
> {
	const schemas = placed(checked)
	const answers = yield* Effect.mapError(
		Effect.uninterruptibleMask((restore) =>
			Effect.tap(
				restore(session.apart([...sessionReads, ...Arr.flatMap(checked, schemaReads)])),
				(read) => {
					const release = releaseOf(schemas, read)
					return Arr.isReadonlyArrayNonEmpty(release)
						? Effect.addFinalizer(() => Effect.ignore(session.apart(release)))
						: Effect.void
				}
			)
		),
		(failure) => stopped(new SurveyFailed({ failure }))
	)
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
	if (!adviceLoaded) {
		return yield* stopped(new AdviceUnloaded())
	}
	/**
	 * The migration role's own session_preload_libraries, none where the session speaks for every login's: a login's
	 * own settings are the snapshot's (admission/roles.ts), none of them this, so its sessions load what the database's
	 * setting and the server's load, as this one does where its role stores none.
	 */
	const preloads = Arr.filter(own, (setting) => setting.parameter === sessionPreloads)
	if (Arr.isReadonlyArrayNonEmpty(preloads)) {
		return yield* stopped(new MigratorPreloads({ settings: preloads }))
	}
	const [sourced] = Arr.filter(checked, (c) => c.decoder !== undefined)
	const refused =
		sourced === undefined ? Option.none() : liveSourceRefusal(walLevel, sourced.schema)
	if (Option.isSome(refused)) {
		return yield* stopped(refused.value)
	}
	const signIn = yield* sentAnswer(answers, 2).pipe(signInFactsOf, Effect.fromResult)
	const surveyed: Array<readonly [Checked, Standing]> = []
	for (const [c, at] of schemas) {
		surveyed.push([c, yield* Effect.fromResult(surveySchema(c, answers, at, user))])
	}
	/**
	 * What stands of every schema, in survey order, read in a step of its own under the apply locks (standingReads), each
	 * schema's reads placed where its answers start.
	 */
	const reads = Arr.map(
		surveyed,
		([c, standing]) => [c, standing, standingReads(standing)] as const
	)
	const sent = Arr.flatMap(reads, ([c, , names]) => Arr.map(names, (n) => standingStatement(c, n)))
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
				: yield* installedLedger(c.schema, [answer("folders"), answer("files")]).pipe(
						Result.mapError(stopped),
						Effect.fromResult
					)
		const proven: Proven =
			standing.proofs === "absent"
				? "none"
				: yield* anyProofHeld(c.proofs, answer("proofs")).pipe(
						Result.mapError((failure) => stopped(new LedgerUnread({ schema: c.schema, failure }))),
						Effect.fromResult
					)
		const schemaPlan = yield* Effect.fromResult(planSchema(c, read, proven))
		planned.push(schemaPlan)
	}
	yield* lockTableHolds(planned, lockTable)
	return { planned, given, signIn }
})

/** An apply's transaction by the locks it holds, as its folders state them (LockedTransaction). */
interface Locked {
	readonly schema: string
	readonly at: LockedTransaction
	readonly locks: number
}

/**
 * Each transaction of a schema's plan whose locks its folders state, as deploy/locks/demand.ts counts them: each
 * planned file's, where its folder's meta.json records the file as written (input.ts ParsedFile `standing`), and the
 * drift check's replay where the schema holds no proof (Proven `none`), which replays every object of its snapshot
 * with no proof to spare one.
 */
const lockedTransactions = (p: Planned): ReadonlyArray<Locked> => [
	...Arr.flatMap(p.plan.runs, (r) =>
		Arr.flatMap(runFiles(r), (f): ReadonlyArray<Locked> =>
			f.standing.kind !== "asWritten"
				? []
				: [
						{
							schema: p.plan.schema,
							at: { kind: "file", folder: r.folder.name, file: f.name },
							locks: f.standing.locks
						}
					]
		)
	),
	...(p.proven === "none"
		? [
				{
					schema: p.plan.schema,
					at: { kind: "replay" } as const,
					locks: replayLocks(p.checked.snapshot)
				}
			]
		: [])
]

/**
 * The apply's largest transaction refused where the server's lock table cannot hold it with the session's apply locks,
 * one per schema, which it holds through every transaction (LockTableShort): before any statement of any folder runs.
 */
const lockTableHolds = (
	planned: ReadonlyArray<Planned>,
	lockTable: LockTableSettings
): Effect.Effect<void, MigrateError> => {
	const largest = Arr.reduce(
		Arr.flatMap(planned, lockedTransactions),
		undefined,
		(most: Locked | undefined, t: Locked) => (most === undefined || t.locks > most.locks ? t : most)
	)
	const held = planned.length
	return largest === undefined || largest.locks + held <= lockTableCapacity(lockTable)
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
			failure.constraint === undefined ||
			sqlstateClass(failure.sqlstate) !== sqlstateClass(sqlstates.integrityConstraintViolation)
		) {
			return []
		}
		const owner = reportedOwner(failure, schemas)
		return owner === undefined
			? []
			: (lawsOfConstraint(laws.constraintToLaw, owner, failure.constraint) ?? [])
	}
}

/**
 * A step of a file's transaction past its opening, as the runner stages its plan advice (docs/operations.md "Plan advice",
 * deploy/render/folder.ts RecordedStanding): the advice set (`advise`), or the file's statement at `index`.
 */
export type AdvisedStep =
	| { readonly kind: "advise"; readonly advice: string }
	| { readonly kind: "statement"; readonly index: number }

/**
 * The first `count` statements of a file, each under the advice its record states of it (RecordedStanding), the
 * transaction opened under the record's advice: the advice set off just before each reviewer's statement that follows
 * a recorded one, and the record's set again just before each recorded statement that follows a reviewer's, so every
 * recorded statement runs under the plans its record proved and no reviewer's statement under any, a name it writes
 * never meeting an atom of grizzle's. One flight sends them all, the sets among them.
 */
export const advisedSteps = (
	standing: RecordedStanding,
	count: number
): ReadonlyArray<AdvisedStep> => {
	const steps: Array<AdvisedStep> = []
	let inForce = standing.advice
	const skipped = new Set(standing.kind === "asWritten" ? standing.rechecks : [])
	for (let index = 0; index < count; index++) {
		if (skipped.has(index)) {
			continue
		}
		const wanted =
			standing.kind === "advised" && standing.reviewed[index] === true ? "" : standing.advice
		if (wanted !== inForce) {
			steps.push({ kind: "advise", advice: wanted })
			inForce = wanted
		}
		steps.push({ kind: "statement", index })
	}
	return steps
}

/**
 * Where a statement of a file's transaction stands (MigrationStage, runFile), which says what its refusal is: every
 * stage but the drift proofs' and an uninstall's.
 */
type FileStage = Exclude<MigrationStage, { readonly kind: "proofs" | "uninstall" }>

const adviceStage: FileStage = { kind: "advice" }

const lockStage: FileStage = { kind: "lock" }

/** The stage of the bracket's statements before the file's (MigrationStage `unguard`). */
const unguardStage: FileStage = { kind: "unguard" }

/** The stage of the bracket's statements after the file's (MigrationStage `laws`). */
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
 * Runs one file and records it, a refusal naming the laws it can break (`broken`, brokenLaws).
 *
 * Each statement alone, in a step of its own: whether it runs depends on the one before it (see the header).
 */
const runFile = (
	session: MigrationSession,
	schema: string,
	statements: LedgerStatements,
	folder: ParsedFolder,
	file: ParsedFile,
	ledger: FolderLedger,
	broken: (failure: StatementFailure) => ReadonlyArray<LawId>
): Effect.Effect<void, MigrateError> => {
	const at: FilePlace = { kind: "file", folder: folder.name, file: file.name }
	/**
	 * The level schemas of the snapshot the folder installs, root first (FolderLaws `schemas`): a custom folder's, the
	 * snapshot it was written at, whose levels stand while it runs, never the apply's last target's, which a folder after
	 * it may drop or add to.
	 */
	const levels = folder.meta.laws.schemas
	const advise = (advice: string) => adviceSet(statements, advice)
	const statementFailed = (index: number) => (failure: StatementFailure) =>
		stopped(
			new StatementFailed({
				schema,
				folder: folder.name,
				file: file.name,
				statement: index + 1,
				failure,
				laws: broken(failure)
			})
		)
	const recordFailed = (failure: StatementFailure) =>
		stopped(new RecordFailed({ schema, at, failure }))
	/** The file's deferred laws' refusal of it, at its COMMIT or made immediate in its bracket (`lawsChecked`). */
	const lawsFailed = (failure: StatementFailure) =>
		stopped(
			new FileCommitRefused({
				schema,
				folder: folder.name,
				file: file.name,
				failure,
				laws: broken(failure)
			})
		)
	/** A COMMIT the server refused, or one the connection was lost during, which may have committed. */
	const commitFailed = (
		failure: Extract<BatchFailure, { readonly _tag: "CommitRefused" | "CommitLost" }>
	) =>
		failure._tag === "CommitRefused"
			? lawsFailed(failure.failure)
			: stopped(new FileCommitLost({ schema, at }))
	/** The folder's row where the ledger does not hold it yet, at `held`. */
	const folderRow = (held: FolderLedger): ReadonlyArray<FileStatement> =>
		held === "open" ? [] : [recordOf("folder", folderRecord(statements, folder))]
	/** The file's rows as a transaction at `held` writes them: the folder's first where the ledger does not hold it yet,
	 * then the folder's as the file enters it. */
	const record = (held: FolderLedger): ReadonlyArray<FileStatement> => [
		...folderRow(held),
		recordOf("entry", entryRecord(statements, folder, file)),
		recordOf("file", fileRecord(statements, folder, file)),
		recordOf("head", headRecord(statements, folder, filesBefore(folder, file) + 1))
	]
	/** What a refusal of a statement of the file's transaction at `stage` is (FileStage). */
	const refusedAt = (stage: FileStage, refusal: StatementFailure): MigrateError => {
		switch (stage.kind) {
			case "advice":
				return stopped(new AdviceRefused({ schema, at, failure: refusal }))
			case "lock":
				return lockFailed(schema, at, refusal)
			case "unguard":
				return bracketFailed(schema, at, refusal)
			case "statement":
				return statementFailed(stage.index)(refusal)
			case "laws":
				return lawsFailed(refusal)
			case "record":
				return recordFailed(refusal)
		}
	}
	/**
	 * The file's transaction, each statement at its stage (FileStage): its plan advice (LedgerStatements `advise`), first,
	 * and the ledger's lock, then, bracketing its statements if it runs them inside it, each guard `bracket` drops (a
	 * custom migration's data step's, guardBracket), the statements, its deferred laws made immediate and its re-checks
	 * with each guard created again (`lawsChecked`), then its rows. A refusal is read off the stage of the statement that refused it (`refusedAt`), as the migration states
	 * the server's refusal (refusalOf).
	 */
	const transaction = (
		count: number,
		bracket: ReturnType<typeof dataStepBracket>,
		held: FolderLedger
	) => {
		const staged: ReadonlyArray<FileStatement> = [
			{ stage: adviceStage, statement: advise(file.standing.advice) },
			...fenceOf(statements, held),
			...Arr.map(bracket.before, (sql) => ({
				stage: unguardStage,
				statement: oneShotStatement(sql, [])
			})),
			...Arr.map(advisedSteps(file.standing, count), (step) =>
				step.kind === "advise"
					? { stage: adviceStage, statement: advise(step.advice) }
					: {
							stage: { kind: "statement" as const, index: step.index },
							statement: oneShotStatement(
								defined(file.statements[step.index], "a statement of the file"),
								[]
							)
						}
			),
			...Arr.map(bracket.after, (sql) => ({
				stage: lawsChecked,
				statement: oneShotStatement(sql, [])
			})),
			...record(held)
		]
		return Effect.catch(
			session.transaction(staged),
			(failure: BatchFailure | InputTooLarge | StatementTooLarge) => {
				switch (failure._tag) {
					case "BatchRefused": {
						const { stage } = defined(staged[failure.index], "the statement the server refused")
						return Effect.flatMap(refusalOf(session, failure.failure), (refusal) =>
							Effect.fail(refusedAt(stage, refusal))
						)
					}
					case "CommitRefused":
					case "CommitLost":
						return failure.pipe(commitFailed, Effect.fail)
					case "BeginRefused":
					case "RollbackRefused":
					case "ConnectionLost":
					case "DriverFailure":
					case "UnreadableAnswer":
					case "InputTooLarge":
					case "StatementTooLarge":
						return new TransactionFailed({
							schema,
							folder: folder.name,
							file: file.name,
							failure
						}).pipe(stopped, Effect.fail)
				}
			}
		)
	}
	if (!file.noTransaction) {
		return Effect.flatMap(
			folder.meta.kind === "custom"
				? guardBracket(session, levels, at, schema)
				: Effect.succeed(unbracketed),
			(bracket) => transaction(file.statements.length, bracket, ledger)
		)
	}
	return Effect.flatMap(
		folder.meta.kind === "custom"
			? guardedOf(session, levels, at, schema)
			: Effect.succeed(noGuards),
		(guarded) => {
			/** A statement's failure, or, where the guard of a table `guarded` holds refused it, why it may not run alone. */
			const aloneFailed = (index: number) => (failure: StatementFailure) => {
				const table =
					failure._tag === "ServerError" &&
					failure.sqlstate === sqlstates.insufficientPrivilege &&
					failure.schema !== undefined &&
					failure.table !== undefined
						? `${failure.schema}.${failure.table}`
						: undefined
				return table !== undefined && guarded.has(table)
					? stopped(
							new GuardedTableUnbracketed({
								schema,
								folder: folder.name,
								file: file.name,
								statement: index + 1,
								table,
								failure
							})
						)
					: statementFailed(index)(failure)
			}
			/**
			 * The file entered, under the ledger's lock, before its first statement runs alone: the folder's row where
			 * the ledger does not hold it yet (FolderLedger), and the folder's as the file enters it, the file counted
			 * started and none of it recorded; the file's rows after its statements find the folder held.
			 */
			const entered = recordAlone(
				session,
				schema,
				statements,
				folder,
				[
					...folderRow(ledger),
					recordOf("entry", entryRecord(statements, folder, file)),
					recordOf("head", headRecord(statements, folder, filesBefore(folder, file)))
				],
				ledger === "open" ? "installed" : ledger
			)
			return Effect.andThen(
				entered,
				Effect.andThen(
					Effect.forEach(
						file.statements,
						(sql, index) =>
							session.apart([oneShotStatement(sql, [])]).pipe(
								Effect.mapError(statementFailed(index)),
								Effect.flatMap((answers) =>
									sentAnswer(answers, 0).pipe(
										Effect.fromResult,
										Effect.mapError(aloneFailed(index))
									)
								)
							),
						{ discard: true }
					),
					transaction(0, unbracketed, "open")
				)
			)
		}
	)
}

/** A transaction no guard brackets: a drafted folder's, whose data steps the draft brackets itself (deploy/diff/diff.ts
 * unguard), and a no-transaction file's rows. */
const unbracketed: ReturnType<typeof dataStepBracket> = dataStepBracket([], [])

/** No guard: a drafted folder's no-transaction file, whose statements the draft wrote. */
const noGuards: ReadonlySet<string> = new Set()

/**
 * The tables of the installation's levels `levels` the catalog holds a guard on where a no-transaction custom file
 * runs (guardedTables), each as `<schema>.<table>`. A failed read is the bracket's (BracketFailed).
 */
const guardedOf = (
	session: MigrationSession,
	levels: ReadonlyArray<string>,
	at: FilePlace,
	schema: string
): Effect.Effect<ReadonlySet<string>, MigrateError> =>
	session
		.apart([
			oneShotStatement(guardedTables.sql, [
				textArrayParam([immutableTriggerName, immutableTruncateTriggerName]),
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
			Effect.mapError((failure) => bracketFailed(schema, at, failure))
		)

/**
 * The re-checks the catalog holds in the installation's levels `levels` where a custom migration's file runs
 * (installedRechecks), in the levels' order, so a level's stored tables are made again before a level above reads them.
 * A failed read is the bracket's (BracketFailed).
 */
const rechecksRead = (
	session: MigrationSession,
	levels: ReadonlyArray<string>,
	at: FilePlace,
	schema: string
): Effect.Effect<ReadonlyArray<ObjectName>, MigrateError> =>
	session
		.apart([
			oneShotStatement(installedRechecks.sql, [
				textArrayParam(levels),
				textParam(dataStepRecheckName)
			])
		])
		.pipe(
			Effect.flatMap((answers) =>
				apartRows(installedRechecks, sentAnswer(answers, 0)).pipe(
					Effect.fromResult,
					Effect.map((rechecks) =>
						Arr.sort(
							rechecks,
							Order.mapInput(Order.Number, (r: ObjectName) => levels.indexOf(r.schema))
						)
					)
				)
			),
			Effect.mapError((failure) => bracketFailed(schema, at, failure))
		)

/**
 * The bracket of a custom migration's transactional file, a data step written by hand, in its one transaction
 * (physical/ddl/immutable.ts dataStepBracket): before its statements, every guard of a table of the levels lifted, so a
 * statement that writes a table the rule judge holds is judged at the COMMIT as a served write is; after them, every
 * re-check of a data step the levels hold (rechecksRead), which refuses the step where it breaks a rule over a closed
 * relation the judge reads as no served write does, then each guard created again. Every re-check and guard, never
 * those of the tables a file's statements write, which no reading of hand-written SQL decides.
 */
const guardBracket = (
	session: MigrationSession,
	levels: ReadonlyArray<string>,
	at: FilePlace,
	schema: string
): Effect.Effect<ReturnType<typeof dataStepBracket>, MigrateError> =>
	Effect.map(rechecksRead(session, levels, at, schema), (rechecks) =>
		dataStepBracket(levels, rechecks)
	)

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
	ledger: FolderLedger
): ReadonlyArray<FileStatement> => {
	switch (ledger) {
		case "absent":
			return []
		case "installed":
		case "open":
			return [{ stage: lockStage, statement: oneShotStatement(statements.exclusive.text, []) }]
	}
}

/** The ledger's lock refused or failed. */
const lockFailed = (schema: string, at: RecordPlace, failure: StatementFailure): MigrateError =>
	stopped(new LedgerUnlocked({ schema, at, failure }))

/** A file's place in the ledger (RecordPlace `file`). */
type FilePlace = Extract<RecordPlace, { readonly kind: "file" }>

/**
 * A custom migration's file's guard bracket refused or failed: its read of the guards and re-checks its levels hold, or
 * its lifting of the guards.
 */
const bracketFailed = (schema: string, at: FilePlace, failure: StatementFailure): MigrateError =>
	stopped(new BracketFailed({ schema, folder: at.folder, file: at.file, failure }))

/**
 * Rows of the ledger, `rows`, in a transaction of their own under the ledger's lock: a folder without files, its row and
 * its head, none of its files recorded; and a no-transaction file entered before its first statement runs, so the
 * ledger holds the folder unfinished, stopped within the file, while its statements run alone and no Db runs then.
 */
const recordAlone = (
	session: MigrationSession,
	schema: string,
	statements: LedgerStatements,
	folder: ParsedFolder,
	rows: ReadonlyArray<FileStatement>,
	ledger: LedgerTable
): Effect.Effect<void, MigrateError> => {
	const at: RecordPlace = { kind: "folder", folder: folder.name }
	const fence = fenceOf(statements, ledger)
	const failed = (failure: StatementFailure) => stopped(new RecordFailed({ schema, at, failure }))
	return Effect.mapError(
		session.transaction([...fence, ...rows]),
		(failure: BatchFailure | InputTooLarge | StatementTooLarge) => {
			switch (failure._tag) {
				case "BatchRefused":
					return failure.index < fence.length
						? lockFailed(schema, at, failure.failure)
						: failed(failure.failure)
				case "CommitRefused":
					return failed(failure.failure)
				case "CommitLost":
					return stopped(new FileCommitLost({ schema, at }))
				case "BeginRefused":
				case "RollbackRefused":
				case "ConnectionLost":
				case "DriverFailure":
				case "UnreadableAnswer":
				case "InputTooLarge":
				case "StatementTooLarge":
					return failed(failure)
			}
		}
	)
}

/** Runs a schema's plan. */
const runPlan = Effect.fn("runPlan")(function* (
	session: MigrationSession,
	planned: Planned
): Effect.fn.Return<SchemaApplyReport, MigrateError> {
	const { plan } = planned
	const { statements, snapshot } = planned.checked
	/** The ledger exists once any transaction of the apply committed: the schema's first file creates it. */
	let ledger = planned.ledger
	for (const r of plan.runs) {
		if (r.folder.files.length === 0) {
			yield* recordAlone(
				session,
				plan.schema,
				statements,
				r.folder,
				[
					recordOf("folder", folderRecord(statements, r.folder)),
					recordOf("head", headRecord(statements, r.folder, 0))
				],
				ledger
			)
			ledger = "installed"
		}
		/** A resumed or redrafted folder's row is the ledger's already; a started one's once its first file commits. */
		let held: FolderLedger = r.kind === "start" ? ledger : "open"
		const broken = brokenLaws(r.folder.meta.laws)
		for (const f of runFiles(r)) {
			yield* runFile(session, plan.schema, statements, r.folder, f, held, broken)
			held = "open"
			ledger = "installed"
		}
	}
	return {
		schemaName: levelsRoot(snapshot.levels).name,
		schema: plan.schema,
		before: plan.before.latest,
		after: plan.after,
		applied: Arr.map(plan.runs, (r) => ({
			folder: r.folder.name,
			files: Arr.map(runFiles(r), (f) => f.name),
			resumed: r.kind !== "start"
		}))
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
	target: Checked
): Effect.fn.Return<DriftVerdict, MigrateError> {
	const { schema, snapshot } = target
	const { verdict, ledger } = yield* readDrift(session, target)
	/** Each mismatch is a fact of its own, which the report lists one per line. */
	const mismatches = [...ledgerMismatches(snapshot, ledger), ...verdict.mismatches]
	if (Arr.isReadonlyArrayNonEmpty(mismatches)) {
		return yield* stopped(new Drifted({ schema, snapshot: snapshot.fingerprint, mismatches }))
	}
	return verdict
})

/**
 * The drift check of one schema's catalog against `snapshot` as checkDrift runs it, its verdict and the ledger it read
 * beside it, judged by neither: what checkDrift refuses drift by.
 */
const readDrift = Effect.fn("readDrift")(function* (
	session: MigrationSession,
	target: Checked
): Effect.fn.Return<
	{ readonly verdict: DriftVerdict; readonly ledger: LedgerState },
	MigrateError
> {
	const { schema, snapshot, statements, proofs, folders } = target
	const unchecked = uncheckedOf(schema)
	/** Whether the ledger and the proofs exist, so the reads after name only tables the catalog holds. */
	const present = yield* Effect.mapError(
		session.apart([ledgerExistsRead(schema), proofsExistRead(schema)]),
		unchecked
	)
	const ledger = yield* ledgerPresence(schema, sentAnswer(present, 0)).pipe(
		Effect.fromResult,
		Effect.mapError(unchecked)
	)
	const proven = yield* sentAnswer(present, 1).pipe(
		proofsPresence,
		Effect.fromResult,
		Effect.mapError(unchecked)
	)
	/** The rows of each that exists, apart in front of the check's transaction: the ledger's, its folders' then its
	 * files', then the proofs'. */
	const ledgerRows = ledger === "installed" ? ledgerRowsRead(statements) : []
	const proofRows = proven === "present" ? [proofRowsRead(proofs)] : []
	/** The proofs the rows read apart hold; no proofs' table holds no proof: everything is unproven, and the replay whole. */
	const held = (
		answers: ReadonlyArray<ApartAnswer>
	): Result.Result<ReadonlyMap<string, ProofRow>, ServerError | CatalogRowRefused> =>
		proven === "present"
			? heldProofs(proofs, sentAnswer(answers, ledgerRows.length))
			: Result.succeed(new Map())
	const { verdict, alone } = yield* driftAlongside(
		session,
		snapshot,
		folders,
		[...ledgerRows, ...proofRows],
		held
	)
	const read: LedgerRead =
		ledger === "absent"
			? { kind: "absent" }
			: yield* installedLedger(schema, [sentAnswer(alone, 0), sentAnswer(alone, 1)]).pipe(
					Effect.fromResult,
					Effect.mapError(unchecked)
				)
	return { verdict, ledger: ledgerStateOf(schema, read) }
})

/** A drift check's failure to reach a verdict on `schema`'s catalog. */
const uncheckedOf =
	(schema: string) =>
	(failure: DriftUnchecked["failure"]): MigrateError =>
		stopped(new DriftUnchecked({ schema, failure }))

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
	MigrateError
> {
	const unchecked = uncheckedOf(levelsRoot(snapshot.levels).schema)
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
 * `schema`'s ledger as an apply reads it (ledger.ts ledgerStateOf), in steps of statements apart: whether the ledger
 * exists, then, only where it does, its rows. A step the server does not answer is LedgerUnread.
 */
export const readLedger = Effect.fn("readLedger")(function* (
	session: MigrationSession,
	schema: string,
	statements: LedgerStatements
): Effect.fn.Return<LedgerState, MigrateError> {
	const apart = (read: readonly [BatchStatement, ...Array<BatchStatement>]) =>
		Effect.mapError(session.apart(read), (failure) =>
			stopped(new LedgerUnread({ schema, failure }))
		)
	const present = yield* apart([ledgerExistsRead(schema)])
	const ledger = yield* ledgerPresence(schema, sentAnswer(present, 0)).pipe(
		Effect.fromResult,
		Effect.mapError(stopped)
	)
	if (ledger === "absent") {
		return ledgerStateOf(schema, { kind: "absent" })
	}
	const rows = yield* apart(ledgerRowsRead(statements))
	const read = yield* installedLedger(schema, [sentAnswer(rows, 0), sentAnswer(rows, 1)]).pipe(
		Effect.fromResult,
		Effect.mapError(stopped)
	)
	return ledgerStateOf(schema, read)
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
): Effect.Effect<void, MigrateError> => {
	const held = verdict.proofs
	const { schema, snapshot, proofs } = target
	if (
		held.kind === "held" ||
		!Arr.some(snapshot.manifest.objects, (o) => o.ident === proofsIdent(schema))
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
					schema,
					failure: decidingFailure(failure)
				})
			)
	)
}

/**
 * Applies every target on a session: parses every target (checkTargets) under the session's installation before a
 * statement is sent, then applies them (applyChecked). A refusal of any schema's checks runs no statement of any folder.
 */
export const applyOnSession = Effect.fn("applyOnSession")(function* (
	session: MigrationSession,
	targets: ReadonlyArray<MigrationTarget>
): Effect.fn.Return<ReadonlyArray<SchemaApplyReport>, MigrateError, Scope.Scope> {
	const checked = yield* Effect.fromResult(checkTargets(targets, session.installation))
	return yield* applyChecked(session, checked)
}, Effect.scoped)

/**
 * Applies every checked target on a session: plans every schema and resolves every login's sign-in (sign-in.ts), then
 * runs the plans in order, then sets every login's sign-in, then gives the decoder logins their replication right, then
 * checks every schema's drift, recording each one's proofs once its check found no drift, under its apply lock.
 */
const applyChecked = Effect.fn("applyChecked")(function* (
	session: MigrationSession,
	checked: ReadonlyArray<Checked>
): Effect.fn.Return<ReadonlyArray<SchemaApplyReport>, MigrateError, Scope.Scope> {
	const { planned, given, signIn } = yield* surveyAll(session, checked)
	const signIns = yield* resolveSignIns(
		session,
		Arr.flatMap(checked, (c) => c.logins),
		signIn
	)
	const reports: Array<SchemaApplyReport> = []
	for (const p of planned) {
		const report = yield* runPlan(session, p)
		reports.push(report)
	}
	yield* applySignIns(session, signIns)
	for (const p of planned) {
		yield* grantReplicationRight(session, p.checked.schema, p.checked.decoder, given)
	}
	for (const p of planned) {
		const verdict = yield* checkDrift(session, p.checked)
		yield* recordProofs(session, p.checked, verdict)
	}
	return reports
})

/**
 * Checks every checked target's catalog against its snapshot without applying anything: the drift check of each
 * schema, in order, with no apply lock taken and no file run. The first schema that drifts refuses, as migrate's drift
 * stage does.
 */
const driftChecked = Effect.fn("driftChecked")(function* (
	session: MigrationSession,
	checked: ReadonlyArray<Checked>
): Effect.fn.Return<void, MigrateError> {
	for (const target of checked) {
		yield* checkDrift(session, target)
	}
})

/** What `grizzle migrate` and `grizzle drift` are given: the migration identity's connection and every target. */
export interface MigrationInput {
	readonly connection: MigrationConnection
	readonly targets: ReadonlyArray<MigrationTarget>
}

/**
 * Parses every target under the connection's installation (checkTargets), then connects as the migration identity and
 * runs `run` over the session and the parsed targets: a target refused is refused before any connection is opened.
 */
const withCheckedSession = <A>(
	input: MigrationInput,
	run: (
		session: MigrationSession,
		checked: ReadonlyArray<Checked>
	) => Effect.Effect<A, MigrateError, Scope.Scope>
): Effect.Effect<A, MigrateError, Scope.Scope> =>
	Effect.gen(function* () {
		const checked = yield* Effect.fromResult(
			checkTargets(input.targets, connectionInstallation(input.connection))
		)
		const session = yield* openMigrationSession(input.connection)
		return yield* run(session, checked)
	})

/**
 * `grizzle drift`: parses every target, then connects as the migration identity and checks each one's catalog,
 * applying nothing.
 */
export const checkDriftOf = Effect.fn("checkDriftOf")(function* (
	input: MigrationInput
): Effect.fn.Return<void, MigrateError, Scope.Scope> {
	return yield* withCheckedSession(input, driftChecked)
}, Effect.scoped)

/** `grizzle migrate`: parses every target, then connects as the migration identity and applies every target. */
export const applyMigrations = Effect.fn("applyMigrations")(function* (
	input: MigrationInput
): Effect.fn.Return<ReadonlyArray<SchemaApplyReport>, MigrateError, Scope.Scope> {
	return yield* withCheckedSession(input, applyChecked)
}, Effect.scoped)
