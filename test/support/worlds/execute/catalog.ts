import { Array as Arr, Effect, Option, Record as Rec, Result, String as Str } from "effect"
import { mismatchFact } from "#adapter/admission/drift.ts"
import { fromEngine } from "#adapter/engine.ts"
import { applyOnSession, driftOnSession } from "#adapter/migrate/apply.ts"
import type { MigrateError } from "#adapter/migrate/errors.ts"
import { committedInput, type FolderTexts, folderSource } from "#adapter/migrate/input.ts"
import {
	type MigrationSession,
	type InstallationSignIns,
	migrationSession,
	type StagedStatement
} from "#adapter/migrate/session.ts"
import { oneShotStatement } from "#adapter/wire/batch.ts"
import type { Session } from "#adapter/wire/session.ts"
import type { InstalledWrite } from "#compiler/core/certificate.ts"
import type { CompileError, Named } from "#compiler/core/errors.ts"
import { identifierOf, identity, roleIdentity } from "#compiler/core/identity.ts"
import type { LawId } from "#compiler/core/ids.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { sqlstateClass, sqlstates } from "#compiler/core/sqlstate.ts"
import { quoteIdent, quoteString } from "#compiler/core/text.ts"
import type { Declarations } from "#compiler/deploy/diff/plan.ts"
import type { GenerateResult } from "#compiler/deploy/render/generate.ts"
import { rosterFates, historyOf } from "#compiler/deploy/snapshot/build.ts"
import { installedState, emptySnapshot } from "#compiler/deploy/snapshot/read.ts"
import type { DeploySnapshot, PriorSnapshot } from "#compiler/deploy/snapshot/types.ts"
import { draftCodebook, noRenames, reorderRefusal } from "#compiler/ir/codes.ts"
import { immutableTriggerName, truncateTriggerName } from "#compiler/physical/ddl/immutable.ts"
import { directView, namedRole, worldNames } from "#compiler/physical/ddl/names.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import type { AnyLogin, AnySchema } from "#compiler/public/schema.ts"
import { type Owned, type OwnedRole, own, rostersOf } from "#compiler/schema/own.ts"
import { schemaDescOf } from "#compiler/schema/schema.ts"
import {
	type CreatePolicy,
	type CreateView,
	type ObjectName,
	policyFilters,
	type RoleSetting
} from "#compiler/sql/ast.ts"
import { and, col, derived, lit, provedSelect, target } from "#compiler/sql/build.ts"
import { namedQuery } from "#compiler/sql/naming.ts"
import { printExpr, storedSettingValue } from "#compiler/sql/print.ts"
import type { AmbientOwner } from "#test/support/ambient.ts"
import { succeeded } from "#test/support/assert.ts"
import { chunked, joined } from "#test/support/chunked.ts"
import { filledStatements } from "#test/support/compile.ts"
import { triggerDisabled } from "#test/support/drift/hand-change.ts"
import { generatedDrafting } from "#test/support/install-migrate.ts"
import { parsedName, parsedSchemaName } from "#test/support/kernel/naming.ts"
import { fromSnapshot, noDeclarations } from "#test/support/migrate/kit.ts"
import { review, takeEvery } from "#test/support/migrate/review.ts"
import type { OracleTable } from "#test/support/oracle/install/model.ts"
import type { RealInstallPlan } from "#test/support/oracle/install/real.ts"
import {
	clusterSignIns,
	type PgConnection,
	runAlone,
	type SqlError,
	wireSession
} from "#test/support/pg.ts"
import { ownedInput } from "#test/support/policy.ts"
import { fieldText } from "#test/support/server-fields.ts"
import { testSql } from "#test/support/sql.ts"
import type { SubstrateShape } from "#test/support/substrate/substrate.ts"
import { type Built, buildInstall, domainOf } from "#test/support/worlds/execute/build.ts"
import { columnLiteral } from "#test/support/worlds/execute/direct.ts"
import { sqlStateOf } from "#test/support/worlds/execute/observe.ts"
import { RealizeRefused } from "#test/support/worlds/execute/refused.ts"
import type { Seen } from "#test/support/worlds/execute/session.ts"
import { refusedWith, seen } from "#test/support/worlds/execute/session.ts"
import { rosterMembers } from "#test/support/worlds/model/rosters.ts"
import type {
	BaseSpec,
	CatalogPerturbation,
	FieldDomain,
	HostValue,
	InstalledNames,
	InstallSpec,
	MigrationHow,
	MigrationRefusal,
	Observation,
	TriggerRef,
	WorldFunction
} from "#test/support/worlds/model/types.ts"

/**
 * The installation's catalog as the migration identity meets it: `grizzle drift`'s check of the applied folders, and a
 * perturbation of the catalog behind grizzle's back, made as the owner with the installation's own names.
 */
const refusals: ReadonlySet<string> = new Set([
	"input",
	"edited",
	"ledger",
	"order",
	"credentials",
	"drift"
])

const isRefusal = (stage: string): stage is MigrationRefusal => refusals.has(stage)

/**
 * A MigrateError as the observation of the refusal it is: drift, as the action that ran meets it (`drifted` of the
 * mismatches: a drift run's report, a migrate's refusal at stage drift); a file's statement PostgreSQL refused: a law the
 * data breaks, installed by its index or constraint; an object the catalog lacks or holds, which the report says the
 * installation may have drifted over (StatementFailed diagnosis drifted); or any other, refused with its SQLSTATE; a refusal stage
 * the model names; or a defect for any other.
 */
export const migrationRefused = (
	error: MigrateError,
	drifted: (objects: ReadonlyArray<string>) => Observation,
	lawOf: (identity: string) => Effect.Effect<Option.Option<LawId>>
): Effect.Effect<Seen> => {
	const reason = error.reason
	if (reason._tag === "Drifted") {
		return Effect.succeed(
			seen(drifted(Arr.map(reason.mismatches, (m) => `${m.kind} ${mismatchFact(m)}`)))
		)
	}
	const server = error.server
	if (error.stage === "statement" && server.by === "server") {
		return Effect.forEach(refusedIdentities(error, server.error), lawOf).pipe(
			Effect.map(Arr.getSomes),
			Effect.map((laws) =>
				refusedWith(
					Arr.isReadonlyArrayNonEmpty(laws)
						? { kind: "migration-law-refused", laws }
						: reason._tag === "StatementFailed" && reason.diagnosis === "drifted"
							? { kind: "migration-drifted" }
							: { kind: "refused", sqlstate: sqlStateOf(server.error.sqlstate) },
					error
				)
			)
		)
	}
	return isRefusal(error.stage)
		? Effect.succeed(refusedWith({ kind: "migration-refused", stage: error.stage }, error))
		: Effect.die(
				new Error(`a migration failed at ${error.stage}, which no refusal names`, {
					cause: error
				})
			)
}

/**
 * The identities of the laws a migration's failed statement refused, as migrate reports them: any code of class 23,
 * under every law its folder's constraint map names for the refused constraint (adapter/migrate/apply.ts brokenLaws),
 * or, for a check grizzle runs itself, the law's identity the statement raised under as its constraint; none for any
 * other failure.
 */
const refusedIdentities = (
	error: MigrateError,
	server: Extract<MigrateError["server"], { readonly by: "server" }>["error"]
): ReadonlyArray<string> => {
	const reason = error.reason
	if (sqlstateClass(server.sqlstate) !== sqlstateClass(sqlstates.integrityConstraintViolation)) {
		return []
	}
	const laws = reason._tag === "StatementFailed" ? reason.laws : []
	return Arr.isReadonlyArrayNonEmpty(laws)
		? laws
		: Option.toArray(Option.fromUndefinedOr(fieldText(server.constraint)))
}

/** The folder a run stopped in when one of its files failed: a statement, its ledger record or its COMMIT. */
export const failedFolder = (error: MigrateError): Option.Option<string> => {
	const reason = error.reason
	switch (reason._tag) {
		case "StatementFailed":
		case "GuardedTableUnbracketed":
		case "TransactionFailed":
		case "BracketFailed":
		case "FileCommitRefused":
			return Option.some(reason.folder)
		case "LedgerUnlocked":
		case "AdviceRefused":
		case "RecordFailed":
		case "FileCommitLost":
			return Option.some(reason.at.folder)
		case "ConnectRefused":
		case "SurveyFailed":
		case "LocksUnread":
		case "StackTooShallow":
		case "BlockSizeMismatched":
		case "AdviceUnloaded":
		case "MigratorPreloads":
		case "LockTableShort":
		case "RoleUnread":
		case "OwnerUnread":
		case "OwnedByAnother":
		case "InputRefused":
		case "LockUnread":
		case "ApplyBusy":
		case "WalLevelMinimal":
		case "DecoderUnreplicated":
		case "SignInRefused":
		case "SignInUnalterable":
		case "SignInTracked":
		case "SignInUnplanned":
		case "SignInUnread":
		case "SignInUnconnected":
		case "SignInFailed":
		case "LedgerUncompiled":
		case "LedgerUnread":
		case "LedgerDamaged":
		case "AppliedEdited":
		case "FolderRefused":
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
		case "DatabaseUnfit":
		case "DatabaseRefused":
		case "OrphansRefused":
		case "OrphansUnadopted":
			return Option.none()
	}
}

/**
 * The ledger record a killed deploy dies at: the row of one file of a folder. The deploy's connection ends as it sends
 * that record's transaction, so nothing of it commits.
 */
interface KillPoint {
	readonly folder: string
	readonly file: string
}

/** How a run of the migration runner ends: as the runner ends it, or killed at a ledger record, as a deploy dies. */
export type RunEnd =
	| { readonly kind: "runner" }
	| { readonly kind: "killed"; readonly at: KillPoint }

/**
 * What a run did: every folder applied and the drift check passed; the runner refused (a MigrateError, raised before,
 * while or after its folders applied); or its process was killed part-way, the transactions before committed.
 */
export type RunOutcome =
	| { readonly kind: "applied" }
	| { readonly kind: "refused"; readonly error: MigrateError }
	| { readonly kind: "killed" }

/**
 * Whether a statement is the file row `at` names: the runner's file row (MigrationStage `record`), of $1 folder and $3
 * file, as adapter/migrate/ledger.ts fileParams spells it.
 */
const writesRecord = (at: KillPoint, staged: StagedStatement): boolean => {
	const params = staged.statement.params
	return (
		staged.stage.kind === "record" &&
		staged.stage.row === "file" &&
		params[0] === at.folder &&
		params[2] === at.file
	)
}

/**
 * The migration session of a deploy killed at `at`: as the runner sends the transaction holding that record, the
 * connection ends at once, failing it and whatever follows, as when the process running the runner dies.
 */
const killedAt = (
	session: Session,
	at: KillPoint,
	database: string,
	signIns: InstallationSignIns
): MigrationSession => {
	const inner = migrationSession(session, { database, roles: { kind: "stems" } }, signIns)
	return {
		installation: inner.installation,
		signIns: inner.signIns,
		apart: inner.apart,
		alongside: inner.alongside,
		transaction: (statements) =>
			Effect.suspend(() => {
				if (Arr.some(statements, (statement) => writesRecord(at, statement))) {
					session.destroy()
				}
				return inner.transaction(statements)
			})
	}
}

/**
 * Waits until the server has ended the backend `pid`, polling pg_stat_activity back to back and judging nothing by
 * time: the server ends a backend once it reads its connection's end, a moment after the client destroyed it, and only
 * then frees the session's locks, the migration's session-level apply lock among them.
 */
const backendEnded = (admin: PgConnection, pid: number): Effect.Effect<void, SqlError> =>
	Effect.flatMap(
		admin.queryValues("SELECT 1 FROM pg_catalog.pg_stat_activity WHERE pid = $1::int4", [pid]),
		(listed) =>
			listed.length === 0
				? Effect.void
				: Effect.flatMap(Effect.yieldNow, () => backendEnded(admin, pid))
	)

/**
 * Runs `command` in the substrate's database with `folders` (applied or pending) on a migration session of `owner`, the
 * installation's owner login, under the ambient session it was installed under: the migration runner (applyOnSession),
 * what `grizzle migrate` sends, its survey, its files and its drift check after them, or the drift check alone
 * (driftOnSession), what `grizzle drift` sends; ended as `end` says. A killed deploy's run ends once the server has
 * ended its backend, as a process's death ends its connection: until then the backend still holds the deploy's apply
 * lock, and the next migrate of the schema would be refused as busy, an apply the dead deploy no longer runs. The session's backend is read by a statement that names no type: the
 * ambient session's grizzle-first path puts the installation's schemas, whose tables are types (a relation named Text
 * is one), ahead of pg_catalog, and the answer's cells arrive as text whatever their type.
 */
export const runFolders = (
	substrate: SubstrateShape,
	owner: AmbientOwner,
	snapshot: DeploySnapshot,
	folders: ReadonlyArray<FolderTexts>,
	end: RunEnd,
	command: typeof applyOnSession | typeof driftOnSession
): Effect.Effect<RunOutcome> =>
	Effect.scoped(
		Effect.gen(function* () {
			const connection = yield* Effect.orDie(
				wireSession(substrate.cluster, {
					database: substrate.database,
					username: owner.credentials.role,
					password: owner.credentials.password
				})
			)
			const pid = yield* Effect.orDie(
				runAlone(connection, oneShotStatement(testSql("SELECT pg_catalog.pg_backend_pid()"), []))
			)
			const signIns = clusterSignIns(substrate.cluster, substrate.database, owner.credentials)
			const session =
				end.kind === "runner"
					? migrationSession(
							connection,
							{ database: substrate.database, roles: { kind: "stems" } },
							signIns
						)
					: killedAt(connection, end.at, substrate.database, signIns)
			const ran = yield* Effect.result(
				Effect.gen(function* () {
					const target = yield* Effect.fromResult(
						committedInput({ snapshot, folders: Arr.map(folders, folderSource) })
					)
					return yield* command(session, [target])
				})
			)
			if (Result.isSuccess(ran)) {
				return { kind: "applied" }
			}
			if (connection.state() === "ended" && end.kind === "killed") {
				yield* Effect.orDie(backendEnded(substrate.admin, Number(pid.rows[0]?.[0])))
				return { kind: "killed" }
			}
			return { kind: "refused", error: ran.failure }
		})
	)

/**
 * `grizzle drift` over the applied folders, nothing pending (driftOnSession): the catalog checked against the snapshot,
 * no file run and no login signed in.
 */
export const drift = (
	substrate: SubstrateShape,
	owner: AmbientOwner,
	snapshot: DeploySnapshot,
	folders: ReadonlyArray<FolderTexts>
): Effect.Effect<Seen> =>
	Effect.flatMap(
		runFolders(substrate, owner, snapshot, folders, { kind: "runner" }, driftOnSession),
		(outcome) => {
			switch (outcome.kind) {
				case "applied":
					return Effect.succeed(seen({ kind: "drift", objects: [] }))
				case "refused":
					return migrationRefused(
						outcome.error,
						(objects) => ({ kind: "drift", objects }),
						() => Effect.succeedNone
					)
				case "killed":
					return Effect.die(new Error("a drift run no one killed was killed"))
			}
		}
	)

/**
 * What a perturbation is made with: the current installation's names and compiled statements, the database it is in,
 * its owner, and the finalizer that restores what outlives the installation's own objects.
 */
export interface Catalog {
	readonly names: InstalledNames
	readonly installation: Installation
	readonly database: string
	readonly owner: string
	/** A grizzle role's owned role, read from its value. */
	readonly owned: (role: string) => Effect.Effect<OwnedRole>
	/** The schema-qualified, quoted name of a function the installation defines. */
	readonly function: (fn: WorldFunction) => Effect.Effect<string>
	/** The installation's base: its relations' fields and their domains, its rosters' members. */
	readonly base: BaseSpec
	/** A relation's installed table, as the installer's plan has it. */
	readonly table: (relation: string) => Effect.Effect<OracleTable>
	/**
	 * Registers what undoes a database-level change when the realization ends: the database and the owner outlive
	 * every installation the file makes, and the shared database is released only as the template left it.
	 */
	readonly restoring: (undo: Effect.Effect<void, SqlError>) => Effect.Effect<void>
	/** One statement as the cluster's superuser, for what only an operator with every right may do. */
	readonly superuser: (sql: string) => Effect.Effect<void>
}

/**
 * The role attributes only a superuser grants: an operator with every right, which drift must catch. The substrate's
 * release of a role takes them first (substrate.ts dropRole), so none outlives the realization.
 */
const operatorAttributes: ReadonlySet<string> = new Set([
	"SUPERUSER",
	"BYPASSRLS",
	"REPLICATION",
	"CREATEDB"
])

const rawName = (
	record: Readonly<Record<string, string>>,
	key: string,
	what: string
): Effect.Effect<string> =>
	Option.match(Rec.get(record, key), {
		onNone: () => Effect.die(new Error(`the installation names no ${what} ${key}`)),
		onSome: Effect.succeed
	})

const nameOf = (
	record: Readonly<Record<string, string>>,
	key: string,
	what: string
): Effect.Effect<string> => Effect.map(rawName(record, key, what), quoteIdent)

/** A grizzle role or login by its declared name. */
const worldRole = (names: InstalledNames, name: string): Effect.Effect<string> =>
	nameOf({ ...names.roles, ...names.logins }, name, "role or login")

/** A relation's table or view, in the schema of the level declaring it. */
const tableNamed = (names: InstalledNames, relation: string): Effect.Effect<ObjectName> =>
	Option.match(Rec.get(names.tables, relation), {
		onNone: () => Effect.die(new Error(`the installation names no table ${relation}`)),
		onSome: Effect.succeed
	})

const tableOf = (names: InstalledNames, relation: string): Effect.Effect<string> =>
	Effect.map(tableNamed(names, relation), (t) => `${quoteIdent(t.schema)}.${quoteIdent(t.name)}`)

const columnOf = (names: InstalledNames, relation: string, field: string): Effect.Effect<string> =>
	nameOf(names.columns[relation] ?? {}, field, `column of ${relation}`)

/** The table of the base's first stored relation, which the extra role is granted a privilege on. */
const firstTable = (names: InstalledNames): Effect.Effect<string> =>
	Option.match(Arr.head(Rec.keys(names.tables)), {
		onNone: () => Effect.die(new Error("the installation names no table")),
		onSome: (relation) => tableOf(names, relation)
	})

/**
 * A role the executor grants memberships and privileges through, on one side of the world roles: a parent, which a
 * login or a world role is granted (an extra membership, an inherited grant), or a member, which is granted a world role.
 * One role on both sides would close a cycle of memberships, which PostgreSQL refuses (0LP01), so a member-extra and an
 * inherited grant of one role could not both be made.
 */
type ExtraSide = "parent" | "member"

/**
 * The executor's role on a side, named by the installation's own role naming under its schema, so the substrate
 * releases it with the installation's logins and roles.
 */
const extraRole = (catalog: Catalog, side: ExtraSide): string =>
	identifierOf(
		roleIdentity(
			catalog.installation.names.installation,
			parsedName(side === "parent" ? "executorParent" : "executorMember"),
			SourceLoc(`the executor's ${side} role`, [])
		)
	)

const ensureExtraRole = (
	admin: PgConnection,
	catalog: Catalog,
	side: ExtraSide
): Effect.Effect<void, SqlError> =>
	Effect.gen(function* () {
		const role = extraRole(catalog, side)
		const found = yield* admin.queryValues(
			"SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = $1::text",
			[role]
		)
		if (found.length === 0) {
			yield* admin.query(`CREATE ROLE ${quoteIdent(role)} NOLOGIN`, [])
		}
	})

/** The PostgreSQL role a role setting names: a login's or a grizzle role's. */
const settingRole = (names: InstalledNames, who: SettingWho): Effect.Effect<string> =>
	who.kind === "login"
		? rawName(names.logins, who.login, "login")
		: rawName(names.roles, who.role, "role")

type SettingWho = Extract<CatalogPerturbation, { readonly kind: "role-setting" }>["who"]

/** The role-level defaults the installation stores for a PostgreSQL role, in install order. */
const installedDefaults = (installation: Installation, role: string): ReadonlyArray<RoleSetting> =>
	Arr.filterMap(installation.statements, (s) =>
		s.kind === "alterRole" && s.name === role && s.action.kind === "set"
			? Result.succeed(s.action.setting)
			: Result.failVoid
	)

/**
 * The server's default of `setting`'s parameter, `boot`, as ALTER ROLE ... SET spells it: pg_settings spells a
 * search_path as the list it is, each schema as quote_identifier does; any other value is one string literal.
 */
const bootSql = (setting: RoleSetting, boot: string): string =>
	setting.parameter === "search_path" ? boot : quoteString(boot)

/** The value the server gives a parameter no setting names. */
const bootValue = (admin: PgConnection, parameter: string): Effect.Effect<string, SqlError> =>
	Effect.flatMap(
		admin.queryValues("SELECT boot_val FROM pg_catalog.pg_settings WHERE name = $1::text", [
			parameter
		]),
		(rows) => {
			const value = rows[0]?.[0]
			return typeof value === "string"
				? Effect.succeed(value)
				: Effect.die(new Error(`the server has no parameter ${parameter}`))
		}
	)

/** A parameter the installation never stores for any role: what an extra setting sets. */
const extraParameter = { parameter: "work_mem", value: "8MB" } as const

/**
 * A role setting changed behind grizzle's back, at the role's own level or in this database only:
 * - default-reset: the parameter the installation stores first for the role back at the server's default, by RESET at
 *   its own level, by a setting of the server's default in this database; a role the installation stores nothing for
 *   has nothing to reset;
 * - default-changed: extra_float_digits, which the installation stores for every login, at another value;
 * - extra: a parameter the installation never stores.
 */
const roleSettingStatements = (
	admin: PgConnection,
	catalog: Catalog,
	p: Extract<CatalogPerturbation, { readonly kind: "role-setting" }>
): Effect.Effect<ReadonlyArray<string>, SqlError> =>
	Effect.gen(function* () {
		const role = yield* settingRole(catalog.names, p.who)
		const at =
			p.scope === "own"
				? `ALTER ROLE ${quoteIdent(role)}`
				: `ALTER ROLE ${quoteIdent(role)} IN DATABASE ${quoteIdent(catalog.database)}`
		const defaults = installedDefaults(catalog.installation, role)
		switch (p.change) {
			case "default-reset":
				return yield* Option.match(Arr.head(defaults), {
					onNone: () => Effect.succeed([]),
					onSome: (d) =>
						p.scope === "own"
							? Effect.succeed([`${at} RESET ${d.parameter}`])
							: Effect.map(bootValue(admin, d.parameter), (value) => [
									`${at} SET ${d.parameter} = ${bootSql(d, value)}`
								])
				})
			case "default-changed": {
				const installed = Arr.findFirst(defaults, (d) => d.parameter === "extra_float_digits")
				const value = Option.exists(installed, (d) => storedSettingValue(d) === "0") ? "1" : "0"
				return [`${at} SET extra_float_digits = ${quoteString(value)}`]
			}
			case "extra":
				return [`${at} SET ${extraParameter.parameter} = ${quoteString(extraParameter.value)}`]
		}
	})

/**
 * A database-level setting made behind grizzle's back: a default isolation, REPEATABLE READ, which no session grizzle
 * opens starts at, or a setting of the owner's in this database, neither of which the drift check judges, since grizzle
 * sets no database default and every transaction it opens names its level (sql/ast.ts TransactionControl). Each is undone
 * when the realization ends: a test database holds no default isolation (test/support/pg.ts testDatabaseSettings).
 */
const databaseSettingStatements = (
	admin: PgConnection,
	catalog: Catalog,
	change: Extract<CatalogPerturbation, { readonly kind: "database-setting" }>["change"]
): Effect.Effect<ReadonlyArray<string>, SqlError> =>
	Effect.gen(function* () {
		const database = quoteIdent(catalog.database)
		switch (change) {
			case "isolation-changed": {
				yield* catalog.restoring(
					admin.query(`ALTER DATABASE ${database} RESET default_transaction_isolation`, [])
				)
				return [`ALTER DATABASE ${database} SET default_transaction_isolation = 'repeatable read'`]
			}
			case "owner-setting": {
				const owner = `ALTER ROLE ${quoteIdent(catalog.owner)} IN DATABASE ${database}`
				yield* catalog.restoring(admin.query(`${owner} RESET ${extraParameter.parameter}`, []))
				return [`${owner} SET ${extraParameter.parameter} = ${quoteString(extraParameter.value)}`]
			}
		}
	})

/** A writable entry's one policy over its target's table, as the installation created it, or none for another entry. */
const policyOf = (
	catalog: Catalog,
	role: string,
	entry: string
): Effect.Effect<Option.Option<CreatePolicy>> =>
	Effect.gen(function* () {
		const owned = yield* catalog.owned(role)
		const names = catalog.installation.names
		const theory = worldNames(
			succeeded(namedRole(owned, names.levelSchemas), `role ${role} named`),
			names
		).role
		const target = Option.map(Option.fromNullishOr(owned.writes.get(entry)), (e) =>
			e.kind === "whole" ? e.relation.name : e.writable.target
		)
		return Option.flatMap(target, (relation) => {
			const table = catalog.installation.names.relation(relation)
			return Arr.findFirst(
				catalog.installation.statements,
				(s): s is CreatePolicy =>
					s.kind === "createPolicy" &&
					s.name === theory &&
					s.table.schema === table.schema &&
					s.table.name === table.name
			)
		})
	})

/** A role relation's view as the installation created it, or none for a closed whole entry, which has no view. */
const viewOf = (
	catalog: Catalog,
	role: string,
	entry: string
): Effect.Effect<Option.Option<CreateView>> =>
	Effect.gen(function* () {
		const owned = yield* catalog.owned(role)
		const names = catalog.installation.names
		const view = yield* Effect.sync(() =>
			directView(
				succeeded(namedRole(owned, names.levelSchemas), `role ${role} named`),
				names
			)(entry)
		)
		return Arr.findFirst(
			catalog.installation.statements,
			(s): s is CreateView =>
				s.kind === "createView" && s.name.schema === view.schema && s.name.name === view.name
		)
	})

/**
 * A view's definition replaced by one of the same rows that reads differently, its query under a WHERE true, as sent
 * into `database`: the CREATE VIEW the view's statement prints (sql/print.ts), made CREATE OR REPLACE, which keeps the
 * view's grants and comments. A print that no longer opens so is sent as a CREATE VIEW of a view that stands, which the
 * server refuses (42P07), so the tamper fails loudly, never as a verdict.
 */
const redefinedView = (view: CreateView, database: string): Effect.Effect<string> => {
	const alias = "executor_redefined"
	const query = provedSelect(
		"keyed",
		Arr.map(view.columns, (c) => target(col(alias, c))),
		[derived(namedQuery(view.query, view.columns), alias, false)],
		[lit.bool(true)]
	)
	const [created] = filledStatements([{ ...view, query }], database)
	return created === undefined
		? Effect.die(new Error("a view prints as no command"))
		: Effect.succeed(Str.replace("CREATE VIEW ", "CREATE OR REPLACE VIEW ")(created))
}

/**
 * A value the column's domain admits, a default's: the zero uuid, the empty text, 0, false, the roster's first handle,
 * the integer range [0,1). It is spelled as SQL by its column (direct.ts columnLiteral), never here.
 */
const defaultValue = (base: BaseSpec, domain: FieldDomain): HostValue => {
	switch (domain.kind) {
		case "uuid":
			return "00000000-0000-0000-0000-000000000000"
		case "text":
			return ""
		case "integer":
		case "domain":
			return 0
		case "boolean":
			return false
		case "handle":
			return rosterMembers(base, domain.closed)[0]
		case "range":
			return { start: 0, end: 1 }
	}
}

/** Both immutability guards of a table of the installation's schema, by its table and name: the triggers a trigger
 * reference names on its relation's table. */
const triggersQuery =
	"SELECT c.relname::text, t.tgname::text FROM pg_catalog.pg_trigger AS t JOIN pg_catalog.pg_class AS c ON c.oid = t.tgrelid " +
	"WHERE NOT t.tgisinternal AND c.relnamespace = pg_catalog.to_regnamespace($1::text) AND c.relname = $2::name " +
	"AND t.tgname IN ($3::name, $4::name)"

/** The installation's triggers `trigger` names (triggersQuery) on its relation's table, each disabled. */
const disabledTriggers = (
	admin: PgConnection,
	catalog: Catalog,
	trigger: TriggerRef
): Effect.Effect<ReadonlyArray<string>, SqlError> =>
	Effect.gen(function* () {
		const schema = catalog.names.schema
		const table = yield* tableNamed(catalog.names, trigger.relation)
		const rows = yield* admin.queryValues(`${triggersQuery} ORDER BY 1, 2`, [
			schema,
			table.name,
			immutableTriggerName,
			truncateTriggerName
		])
		const disabled = yield* Effect.forEach(rows, ([relname, name]) =>
			typeof relname === "string" && typeof name === "string"
				? Effect.succeed(triggerDisabled({ schema, name: relname }, name))
				: Effect.die(new Error("a trigger row without its table and name"))
		)
		return Arr.isReadonlyArrayNonEmpty(disabled)
			? disabled
			: yield* Effect.die(new Error(`the table of ${trigger.relation} holds no immutability guard`))
	})

/** The statements that make one perturbation, as the owner, in order. */
const perturbationStatements = (
	admin: PgConnection,
	catalog: Catalog,
	p: CatalogPerturbation
): Effect.Effect<ReadonlyArray<string>, SqlError> =>
	Effect.gen(function* () {
		const names = catalog.names
		switch (p.kind) {
			case "membership-admin":
				return [
					`GRANT ${yield* worldRole(names, p.role)} TO ${yield* worldRole(names, p.login)} WITH ADMIN OPTION`
				]
			case "membership-inherit":
				return [
					`GRANT ${yield* worldRole(names, p.role)} TO ${yield* worldRole(names, p.login)} WITH INHERIT TRUE`
				]
			case "membership-revoked":
				return [
					`REVOKE ${yield* worldRole(names, p.role)} FROM ${yield* worldRole(names, p.login)}`
				]
			case "role-attribute": {
				const role = yield* worldRole(names, p.role)
				if (!operatorAttributes.has(p.attribute)) {
					return [`ALTER ROLE ${role} ${p.attribute}`]
				}
				yield* catalog.superuser(`ALTER ROLE ${role} ${p.attribute}`)
				return []
			}
			case "role-setting":
				return yield* roleSettingStatements(admin, catalog, p)
			case "database-setting":
				return yield* databaseSettingStatements(admin, catalog, p.change)
			case "row-security": {
				const state = p.state === "disabled" ? "DISABLE" : p.state === "forced" ? "FORCE" : "ENABLE"
				return [`ALTER TABLE ${yield* tableOf(names, p.relation)} ${state} ROW LEVEL SECURITY`]
			}
			case "extra-grant":
				return [
					`GRANT ${p.privilege} ON ${yield* tableOf(names, p.relation)} TO ${yield* worldRole(names, p.role)}`
				]
			case "grant-revoked":
				return [
					`REVOKE ${p.privilege} ON ${yield* tableOf(names, p.relation)} FROM ${yield* worldRole(names, p.role)}`
				]
			case "public-grant":
				return [`GRANT SELECT ON ${yield* tableOf(names, p.relation)} TO PUBLIC`]
			case "not-null-dropped":
				return [
					`ALTER TABLE ${yield* tableOf(names, p.relation)} ALTER COLUMN ${yield* columnOf(names, p.relation, p.field)} DROP NOT NULL`
				]
			case "extra-index":
				return [
					`CREATE INDEX ON ${yield* tableOf(names, p.relation)} (${yield* columnOf(names, p.relation, p.field)})`
				]
			case "extra-table":
				return [
					`CREATE TABLE ${quoteIdent(names.schema)}.${quoteIdent("executor_extra")} (x integer)`
				]
			case "membership-extra": {
				yield* ensureExtraRole(admin, catalog, "parent")
				const extra = quoteIdent(extraRole(catalog, "parent"))
				const granted = `GRANT ${extra} TO ${yield* worldRole(names, p.login)} WITH INHERIT ${p.inherit ? "TRUE" : "FALSE"}, SET ${p.set ? "TRUE" : "FALSE"}`
				return p.holds === "nothing"
					? [granted]
					: [granted, `GRANT SELECT ON ${yield* firstTable(names)} TO ${extra}`]
			}
			case "member-extra":
				yield* ensureExtraRole(admin, catalog, "member")
				return [
					`GRANT ${yield* worldRole(names, p.role)} TO ${quoteIdent(extraRole(catalog, "member"))} WITH SET ${p.set ? "TRUE" : "FALSE"}`
				]
			case "extra-column-grant":
				return [
					`GRANT ${p.privilege} (${yield* columnOf(names, p.relation, p.field)}) ON ${yield* tableOf(names, p.relation)} TO ${yield* worldRole(names, p.role)}`
				]
			case "inherited-grant": {
				yield* ensureExtraRole(admin, catalog, "parent")
				const extra = quoteIdent(extraRole(catalog, "parent"))
				return [
					`GRANT ${p.privilege} ON ${yield* tableOf(names, p.relation)} TO ${extra}`,
					`GRANT ${extra} TO ${yield* worldRole(names, p.role)} WITH INHERIT TRUE`
				]
			}
			case "policy-dropped": {
				const existingPolicy = yield* policyOf(catalog, p.role, p.entry)
				return Option.match(existingPolicy, {
					onNone: () => [],
					onSome: (policy) =>
						filledStatements(
							[{ kind: "dropPolicy", name: policy.name, table: policy.table }],
							catalog.database
						)
				})
			}
			case "policy-edited": {
				const currentPolicy = yield* policyOf(catalog, p.role, p.entry)
				return Option.match(currentPolicy, {
					onNone: () => [],
					onSome: (policy) =>
						filledStatements(
							[
								{ kind: "dropPolicy", name: policy.name, table: policy.table },
								{
									...policy,
									admits: {
										kind: "writes",
										filter: and([lit.bool(true), ...policyFilters(policy.admits)])
									}
								}
							],
							catalog.database
						)
				})
			}
			case "view-redefined": {
				const existingView = yield* viewOf(catalog, p.role, p.entry)
				return yield* Option.match(existingView, {
					onNone: () => Effect.succeed([]),
					onSome: (view) => Effect.map(redefinedView(view, catalog.database), (sql) => [sql])
				})
			}
			case "function-redefined":
				return [`ALTER FUNCTION ${yield* catalog.function(p.fn)} COST 7`]
			case "search-path-altered":
				return [
					`ALTER FUNCTION ${yield* catalog.function(p.fn)} SET search_path = public, pg_catalog, pg_temp`
				]
			case "column-default": {
				const domain = yield* domainOf(catalog.base, p.relation, p.field)
				const table = yield* catalog.table(p.relation)
				const value = yield* columnLiteral(
					table,
					p.field,
					domain,
					defaultValue(catalog.base, domain)
				)
				return [
					`ALTER TABLE ${yield* tableOf(names, p.relation)} ALTER COLUMN ${yield* columnOf(names, p.relation, p.field)} SET DEFAULT ${printExpr(value)}`
				]
			}
			case "trigger-disabled":
				return yield* disabledTriggers(admin, catalog, p.trigger)
			case "rewrite-rule":
				return [
					`CREATE RULE ${quoteIdent("executor_rule")} AS ON UPDATE TO ${yield* tableOf(names, p.relation)} DO INSTEAD NOTHING`
				]
			case "default-privileges":
				return p.privilege === "EXECUTE"
					? [
							`ALTER DEFAULT PRIVILEGES IN SCHEMA ${quoteIdent(names.schema)} GRANT EXECUTE ON FUNCTIONS TO PUBLIC`
						]
					: [
							`ALTER DEFAULT PRIVILEGES IN SCHEMA ${quoteIdent(names.schema)} GRANT USAGE ON TYPES TO PUBLIC`
						]
		}
	})

/**
 * One perturbation of the catalog behind grizzle's back, made as the owner in one transaction, with the installation's
 * own names: its compiled policies and views edited where it compiled them, its functions and triggers by the names it
 * gave them, its roles and the extra role by its own role naming. A perturbation of an object the installation does
 * not hold (the policy of an entry it does not write, the view of a closed whole entry) changes nothing.
 */
export const tamper = (
	admin: PgConnection,
	catalog: Catalog,
	p: CatalogPerturbation
): Effect.Effect<Observation, SqlError> =>
	Effect.gen(function* () {
		const statements = yield* perturbationStatements(admin, catalog, p)
		yield* Effect.scoped(
			Effect.gen(function* () {
				const connection = yield* admin.pin
				yield* connection.query("BEGIN", [])
				for (const statement of statements) {
					yield* Effect.onError(connection.query(statement, []), () =>
						Effect.ignore(connection.query("ROLLBACK", []))
					)
				}
				yield* connection.query("COMMIT", [])
			})
		)
		return { kind: "ok" }
	})

/** What a migration installs: its plan and the snapshot it reaches, and the folder it applies as `how` says, none where
 * the draft changes nothing (render/generate.ts UnchangedDraft), for which `grizzle generate` writes no folder. */
type Drafted =
	| { readonly change: "none"; readonly plan: RealInstallPlan; readonly snapshot: DeploySnapshot }
	| {
			readonly change: "schema"
			readonly plan: RealInstallPlan
			readonly folder: FolderTexts
			readonly snapshot: DeploySnapshot
	  }

/** The version a migration continues: the snapshot it drafts from and the folders the ledger has applied. */
interface Continued {
	readonly snapshot: PriorSnapshot
	readonly folders: ReadonlyArray<FolderTexts>
}

/**
 * Every drop of stored state from `previous` to `owned` and its `logins`, declared as a reviewer declares it
 * (`--drop`): each login the snapshot holds that the next version does not, each stored relation or roster the snapshot
 * holds that the next version lacks, each field of a relation both hold that the next version's lacks, and each live
 * handle of a roster both hold that the next version no longer declares. The worlds declare no rename: a login, relation
 * or handle that goes is dropped, and one that comes is new.
 */
const dropsOf = (
	previous: PriorSnapshot,
	owned: Owned,
	logins: ReadonlyArray<string>
): Declarations => {
	const drops: Array<Named> = []
	for (const login of Rec.keys(installedState(previous).logins)) {
		if (!logins.includes(login)) {
			drops.push({ kind: "login", login: parsedName(login) })
		}
	}
	for (const [name, r] of Rec.toEntries(installedState(previous).theory.relations)) {
		const now = owned.relations[name]
		const relation = parsedName(name)
		if (r.kind === "derived") {
			continue
		}
		if (now === undefined) {
			drops.push({ kind: "relation", relation })
			continue
		}
		if (r.kind === "relation" && now.kind === "relation") {
			for (const f of r.fields) {
				if (!Rec.has(now.fields, f.name)) {
					drops.push({ kind: "field", relation, field: parsedName(f.name) })
				}
			}
		}
		if (r.kind === "closed" && now.kind === "closed") {
			for (const slot of r.codes) {
				if (
					slot.kind === "live" &&
					!Arr.some(now.desc.handles, (handle) => handle === slot.handle)
				) {
					drops.push({ kind: "handle", roster: relation, handle: slot.handle })
				}
			}
		}
	}
	return { writes: [], renames: [], drops }
}

/**
 * A version's installation under `schema`, its values built under that name, drafted with its logins as `grizzle
 * generate` drafts it over the directory's snapshot `previous` at `step` under `declarations` (install-migrate.ts
 * generatedDrafting), with the base it owns and the draft as generate wrote it: its rosters numbered by the codes they
 * continue, every handle the snapshot holds keeping its own (D1); a version that declares a roster out of its codes'
 * order is refused as generate refuses it, before anything is drafted, and one the compiler refuses, a write whose
 * reads its borrow rules cannot prove among them (BorrowRefused), with the compiler's refusal.
 */
export const plannedVersion = (
	declared: AnySchema,
	logins: ReadonlyArray<AnyLogin>,
	schema: string,
	previous: PriorSnapshot,
	at: { readonly step: number; readonly declarations: Declarations }
): Effect.Effect<
	{ readonly plan: RealInstallPlan; readonly owned: Owned; readonly generated: GenerateResult },
	RealizeRefused
> =>
	Effect.gen(function* () {
		const desc = schemaDescOf(declared)
		if (desc === undefined) {
			return yield* Effect.die(new Error("the next version's base is no schema value"))
		}
		const owned = yield* Effect.orDie(fromEngine(own(desc)))
		const rosters = rostersOf(owned)
		const drafted = draftCodebook(
			rosterFates(
				installedState(previous),
				noDeclarations,
				Arr.map(rosters, (r) => r.closed)
			),
			noRenames,
			rosters,
			historyOf(installedState(previous))
		)
		if (!drafted.ok) {
			return yield* new RealizeRefused({
				what: `the codes of roster ${drafted.error.roster}`,
				refusal: reorderRefusal(drafted.error)
			})
		}
		const { plan, generated } = yield* generatedDrafting(
			{ schema: declared, logins, declarations: at.declarations },
			{
				installation: identity.schema(parsedSchemaName(schema)),
				previous: fromSnapshot(previous),
				step: at.step
			}
		).pipe(Effect.mapError((refusal) => new RealizeRefused({ what: "the installation", refusal })))
		return { plan, owned, generated }
	})

/**
 * A version's drafting the compiler refused (plannedVersion), as the model names it: BorrowRefused as each fault of each
 * change member it refuses, by the member's role and the fault's relation, a `key` fault with the unit's fields it
 * leaves unbound (`borrow-refused`); any other refusal, a version generate refuses for its codes' order among them,
 * `compile-refused`.
 */
export const draftRefusal = (refusal: CompileError): Observation =>
	refusal.reason._tag === "BorrowRefused"
		? {
				kind: "borrow-refused",
				reads: Arr.flatMap(refusal.reason.refused, (m) =>
					Arr.map(m.faults, (f) => ({
						role: m.member.role,
						relation: f.relation,
						missing: f.kind === "key" ? f.missing : []
					}))
				)
			}
		: { kind: "compile-refused" }

/**
 * The next version of an installation under `schema`, its values built under that name, drafted over the directory's
 * snapshot `previous` as `grizzle generate` drafts it (plannedVersion), no rename declared and every drop declared
 * (dropsOf), at `step`: its plan and the draft as generate wrote it, every loss and placeholder still the reviewer's.
 */
export const nextVersion = (
	declared: AnySchema,
	logins: ReadonlyArray<AnyLogin>,
	schema: string,
	previous: PriorSnapshot,
	step: number
): Effect.Effect<
	{ readonly plan: RealInstallPlan; readonly generated: GenerateResult },
	RealizeRefused
> =>
	Effect.gen(function* () {
		const owned = yield* Effect.orDie(fromEngine(ownedInput(declared)))
		const drops = dropsOf(
			previous,
			owned,
			Arr.map(logins, (l) => l.name)
		)
		const { plan, generated } = yield* plannedVersion(declared, logins, schema, previous, {
			step,
			declarations: drops
		})
		return { plan, generated }
	})

/**
 * The next migration of an installation under `schema`, its values built under that name, drafted from the directory's
 * snapshot as `grizzle generate` drafts it (nextVersion), every loss written in, at the step after every folder
 * applied. A version whose plan is refused is refused before anything is drafted. A draft that needs a placeholder
 * value is a defect of the drawn spec.
 */
export const draftNext = (
	declared: AnySchema,
	logins: ReadonlyArray<AnyLogin>,
	schema: string,
	previous: Continued
): Effect.Effect<Drafted, RealizeRefused> =>
	Effect.gen(function* () {
		const { plan, generated: g } = yield* nextVersion(
			declared,
			logins,
			schema,
			previous.snapshot,
			previous.folders.length
		)
		if (g.change === "none") {
			return { change: "none", plan, snapshot: g.snapshot }
		}
		const reviewed = review(g, {
			decide: takeEvery,
			value: (placeholder) => {
				throw new Error(
					`the next version needs a value for a placeholder of ${placeholder.table.name}`
				)
			}
		})
		const files = Arr.map(reviewed.files, (f) => ({ name: f.name, text: f.text }))
		return {
			change: "schema",
			plan,
			folder: { name: g.folder.name, metaText: g.folder.metaText, files },
			snapshot: g.snapshot
		}
	})

/**
 * The phase of each file of the folder `grizzle generate` drafts for a migration from one installation to another, in
 * order (`NN-<phase>.sql`), the first installation drafted from the empty snapshot under `schema`: the drafter's word on
 * a folder's files, which the worlds model's folderFiles restates. An installation grizzle's builders refuse is the
 * refusal.
 */
export const draftedPhases = (
	from: InstallSpec,
	to: InstallSpec,
	schema: string
): Effect.Effect<ReadonlyArray<string>, RealizeRefused> =>
	Effect.gen(function* () {
		const before = yield* buildInstall(from, schema)
		const after = yield* buildInstall(to, schema)
		const first = yield* draftNext(before.base, before.drafting, schema, {
			snapshot: firstSnapshot(schema),
			folders: []
		})
		const next = yield* draftNext(after.base, after.drafting, schema, {
			snapshot: first.snapshot,
			folders: first.change === "none" ? [] : [first.folder]
		})
		return next.change === "none" ? [] : Arr.map(next.folder.files, (f) => Str.slice(3, -4)(f.name))
	})

/**
 * The snapshot a schema's first version is drafted over, as `grizzle generate` drafts its first folder: the empty one of
 * the schema declared `schema`, of the PostgreSQL schema its identity names (core/identity.ts identity.schema), the
 * installed schema a draft's previous snapshot must be of (deploy/render/generate.ts planMigration).
 */
const firstSnapshot = (schema: string): PriorSnapshot =>
	emptySnapshot({
		schemaName: schema,
		schema: identifierOf(identity.schema(parsedSchemaName(schema)))
	})

/**
 * What an installation's roles may write, as its first version under `schema` drafts it (plannedVersion; physical/
 * install/compile.ts InstalledBorrows `writes`), every role that writes an application's, its relations written by its
 * ChangeSets (Built `drafting`): what a served compile from the installation's snapshot proves a write's flight over
 * (adapter/served/compile.ts). An installation generate refuses is the refusal.
 */
export const draftedWrites = (
	built: Built,
	schema: string
): Effect.Effect<ReadonlyArray<InstalledWrite>, RealizeRefused> =>
	Effect.map(
		plannedVersion(built.base, built.drafting, schema, firstSnapshot(schema), {
			step: 0,
			declarations: noDeclarations
		}),
		({ plan }) => plan.installation.borrows.writes
	)

/** A file with a line a person added by hand, after it was written. */
const editedByHand = (file: FolderTexts["files"][number]): FolderTexts["files"][number] => ({
	name: file.name,
	text: chunked(`${joined(file.text)}\n-- edited by hand\n`)
})

/** The folders of a migrations directory: the ones the ledger applied, oldest first, and the ones still pending. */
interface FolderList {
	readonly applied: ReadonlyArray<FolderTexts>
	readonly pending: ReadonlyArray<FolderTexts>
}

/**
 * The folders a migration hands the runner, its new folder, where its draft writes one (Drafted), whole after the
 * directory's (applied, then pending): as
 * written, or, edited by hand, with the last applied folder's first file a person edited after it ran, which the runner
 * refuses before it runs anything (an edit to a folder not yet applied is legal, docs/operations.md "Migrations", so a pending
 * folder is never the one edited).
 */
export const landedFolders = (
	directory: FolderList,
	added: ReadonlyArray<FolderTexts>,
	how: MigrationHow
): ReadonlyArray<FolderTexts> => {
	switch (how) {
		case "complete":
		case "half-applied":
			return [...directory.applied, ...directory.pending, ...added]
		case "hand-edited":
			return [
				...Arr.map(directory.applied, (applied, i) =>
					i === directory.applied.length - 1
						? {
								...applied,
								files: Arr.map(applied.files, (f, j) => (j === 0 ? editedByHand(f) : f))
							}
						: applied
				),
				...directory.pending,
				...added
			]
	}
}

/**
 * How a migration's run ends, as `how` says: as the runner ends it, or, half-applied, a deploy killed inside its new
 * folder once k of its n files committed, k half of n and less than n (none for a folder of one file), so the folder is
 * left in progress in the ledger, or not started (main's ruling). A half-applied migration is drawn only to an
 * installation that differs, so a new folder with no file to stop in is a defect of the run.
 */
export const runEndOf = (folder: FolderTexts, how: MigrationHow): Effect.Effect<RunEnd> => {
	switch (how) {
		case "complete":
		case "hand-edited":
			return Effect.succeed({ kind: "runner" })
		case "half-applied": {
			const cut =
				folder.files[Math.min(Math.floor(folder.files.length / 2), folder.files.length - 1)]
			return cut === undefined
				? Effect.die(new Error(`the half-applied folder ${folder.name} has no file to stop in`))
				: Effect.succeed({ kind: "killed", at: { folder: folder.name, file: cut.name } })
		}
	}
}

/**
 * How a migration whose draft changes nothing ends, as `how` says: as the runner ends it, since generate writes no
 * folder for it to stop in. A half-applied migration is drawn only to an installation that differs, so one to the
 * installation it continues is a defect of the run.
 */
export const unchangedEnd = (how: MigrationHow): Effect.Effect<RunEnd> =>
	how === "half-applied"
		? Effect.die(
				new Error(
					"a half-applied migration to the installation it continues, which no folder holds"
				)
			)
		: Effect.succeed({ kind: "runner" })
