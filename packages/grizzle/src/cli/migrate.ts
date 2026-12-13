import { Array as Arr, Console, Effect, type FileSystem, Path, Result } from "effect"
import {
	applyMigrations,
	checkDriftOf,
	type LockWait,
	planMigrations,
	type SchemaApplyReport,
	type SchemaVerdict
} from "#adapter/migrate/apply.ts"
import {
	type DroppedDatabase,
	databaseCopied,
	databaseDropped,
	databaseEnsured,
	type EnsuredDatabase
} from "#adapter/migrate/database.ts"
import type {
	VacuumAnalyzeReason,
	ApplyReason,
	CopyReason,
	DriftReason,
	DropReason,
	EnsureReason,
	MigrateError,
	MigrateReason,
	ReindexReason,
	RolesReason,
	UninstallReason
} from "#adapter/migrate/errors.ts"
import { type CommittedTarget, committedInput } from "#adapter/migrate/input.ts"
import { type ReindexReport, reindexTargets } from "#adapter/migrate/reindex.ts"
import type { MigrationConnection } from "#adapter/migrate/session.ts"
import { type VacuumAnalyzeReport, vacuumAnalyzeTargets } from "#adapter/migrate/statistics.ts"
import {
	installationRoles,
	type UninstallReport,
	uninstallTargets
} from "#adapter/migrate/uninstall.ts"
import type { GrizzleConfig } from "#adapter/types/config.ts"
import type { ConnectingCommand, DeployCommand } from "#cli/args.ts"
import {
	type CommittedInstallation,
	committedInstallations,
	namedAmong,
	namedIn,
	unabandoned
} from "#cli/committed.ts"
import { malformedSetting, type ResolvedConfig } from "#cli/config.ts"
import { migrationConnection } from "#cli/connection.ts"
import { type CliError, CommittedFilesRefused, cliError, SchemaChoiceRefused } from "#cli/errors.ts"
import { checkFiles, targetOf } from "#cli/files-check.ts"
import { names } from "#cli/names.ts"
import {
	VacuumAnalyzeStopped,
	type CommandRefused,
	DriftStopped,
	PlanStopped,
	exitCodes,
	MigrateStopped,
	type Ran,
	RolesStopped,
	ran,
	ReindexStopped,
	refused,
	UninstallStopped
} from "#cli/report.ts"
import {
	folderStepText,
	parsePlanAdvice,
	type PlanAdvice,
	runVerdictText
} from "#compiler/plan/migrate.ts"

/**
 * A deployment of an application's committed migrations, the part of its configuration (GrizzleConfig) the commands
 * over the committed files read: the migrations directory `grizzle generate` wrote, absolute; the bytes of the longest
 * role prefix an installation of them is under; and the Effect yielding where the migration identity connects, with how
 * each login signs in. migrate, drift, roles and uninstall are Effects over one (@bjornpagen/grizzle/deploy), and
 * `grizzle migrate`, `drift`, `roles` and `uninstall` run them over their configuration's (deployCommand), so a program
 * and the command line run one code path, refused alike.
 */
export type Deployment = Pick<
	GrizzleConfig,
	"migrations" | "rolePrefixBytes" | "planAdvice" | "connection"
>

/**
 * Why a deployment's command stopped: before the apply runner (CliError), or in it for one of the reasons R the command
 * can raise (MigrateError).
 */
export type DeploymentError<R extends MigrateReason> = CliError | MigrateError<R>

/**
 * The installations each command that connects takes of those chosen: migrate and drift, which apply or check the
 * folders as a target, refuse an abandoned one (committed.ts unabandoned); roles and uninstall read it, since an
 * abandoned installation is installed until it is uninstalled.
 */
const taken: {
	readonly [C in ConnectingCommand]: (
		chosen: ReadonlyArray<CommittedInstallation>
	) => Result.Result<ReadonlyArray<CommittedInstallation>, CliError>
} = {
	plan: unabandoned,
	migrate: unabandoned,
	drift: unabandoned,
	"vacuum-analyze": unabandoned,
	reindex: unabandoned,
	roles: Result.succeed,
	uninstall: Result.succeed
}

/**
 * The installations a command line takes of those the migrations directory commits, read before connecting, compiling
 * nothing (committed.ts committedInstallations), each by its PostgreSQL schema, which every deployment Effect takes: the
 * ones `--schema` names, by the rule of every command that takes it (committed.ts namedAmong), or, without it, every
 * one; uninstall, which drops one installation, refused (SchemaChoiceRefused) where the directory commits several and
 * `--schema` names none, so no uninstall drops an installation its command line does not name. The command line's
 * boundary: past it, every Effect is given the one schema it acts on.
 */
const chosenInstallations = Effect.fn("chosenInstallations")(function* (
	migrations: string,
	command: DeployCommand
): Effect.fn.Return<
	ReadonlyArray<CommittedInstallation>,
	CliError,
	FileSystem.FileSystem | Path.Path
> {
	const committed = yield* committedInstallations(migrations)
	const choice = command.schema
	if (choice.kind === "named") {
		return yield* Effect.fromResult(
			namedAmong(committed, (c) => c.installation, choice.name, "migrations")
		)
	}
	return yield* command.kind === "uninstall" && committed.length > 1
		? cliError(
				new SchemaChoiceRefused({
					fault: {
						kind: "unchosen",
						by: { kind: "uninstall" },
						schemas: Arr.map(committed, (c) => c.installation)
					}
				})
			)
		: Effect.succeed(committed)
})

/**
 * Where `deployment` connects, then the installation `schema` names among those its migrations directory commits, by
 * its declared name or its PostgreSQL schema: the connection first (connection.ts migrationConnection), so a
 * connection, a role prefix or a process environment it refuses is refused before any directory is read; then the
 * committed installations, each directory, its snapshot.json and its folders read as text once, the one named
 * (committed.ts namedIn, SchemaChoiceRefused where none is) and as `command` takes it (taken).
 */
const opened = Effect.fn("opened")(function* (
	deployment: Deployment,
	command: ConnectingCommand,
	schema: string
): Effect.fn.Return<
	{
		readonly connection: MigrationConnection
		readonly installations: ReadonlyArray<CommittedInstallation>
	},
	CliError,
	FileSystem.FileSystem | Path.Path
> {
	const connection = yield* migrationConnection(deployment)
	const committed = yield* committedInstallations(deployment.migrations)
	const chosen = yield* Effect.fromResult(
		namedIn(committed, (c) => c.installation, schema, "migrations")
	)
	const installations = yield* Effect.fromResult(taken[command](chosen))
	return { connection, installations }
})

/** The installations `grizzle migrate` applies, every check of their committed files passed, each as its files'
 * one offline parse proved it (checkedMigration). */
interface CheckedMigration {
	readonly connection: MigrationConnection
	readonly targets: ReadonlyArray<CommittedTarget>
}

/**
 * `deployment`'s installation `schema`, by its declared name or its PostgreSQL schema, as `grizzle migrate` applies it:
 * every check of the committed files `grizzle check` runs (files-check.ts checkFiles), compiling nothing, since migrate
 * applies the files as they are, a finding refusing it before anything connects (CommittedFilesRefused), its paths
 * relative to the migrations directory's parent; else each installation's target as the one parse of its files proved
 * it, which migrate applies and parses no more.
 */
const checkedMigration = Effect.fn("checkedMigration")(function* (
	deployment: Deployment,
	schema: string
): Effect.fn.Return<CheckedMigration, CliError, FileSystem.FileSystem | Path.Path> {
	const path = yield* Path.Path
	const opening = yield* opened(deployment, "migrate", schema)
	const checks = yield* checkFiles(opening.installations, path.dirname(deployment.migrations))
	const findings = Arr.flatten(Arr.getFailures(checks))
	if (Arr.isReadonlyArrayNonEmpty(findings)) {
		return yield* cliError(new CommittedFilesRefused({ findings }))
	}
	return { connection: opening.connection, targets: Arr.getSuccesses(checks) }
})

/**
 * The apply runner over a checked installation (adapter/migrate/apply.ts applyMigrations), which connects as the
 * migration identity and, for every installation in the directory's order, checks before any statement of any folder
 * runs that the role owns the schema, that the apply lock is free, that the ledger's chain continues into the folders,
 * that every applied file is still the text that ran, and that no file holds a marker; runs each pending file in its
 * transaction or statement by statement, recording each as it completes, so a rerun resumes at a failed file; sets
 * every login's sign-in; and admits the catalog against the snapshot afterwards, refusing drift. Before the apply's
 * session opens it prints each schema's verdict line, as `grizzle plan` does (planMigrations), so the line stands
 * before any statement runs. The runner applies exactly the texts checkedMigration read.
 */
const appliedMigration = (checked: CheckedMigration, lockWait: LockWait) =>
	Effect.gen(function* () {
		const input = { connection: checked.connection, targets: checked.targets }
		const verdicts = yield* planMigrations(input)
		yield* Effect.forEach(renderVerdicts(verdicts), (line) => Console.log(line), { discard: true })
		return yield* applyMigrations(input, lockWait)
	})

/**
 * `grizzle plan` over `deployment`'s installation `schema`: its committed files checked (checkedMigration), then each
 * schema's apply stated before anything runs (adapter/migrate/apply.ts planMigrations), its ledger read and its folders
 * planned and classed, no apply lock taken and nothing written.
 */
export const plan = (
	deployment: Deployment,
	schema: string
): Effect.Effect<
	ReadonlyArray<SchemaVerdict>,
	DeploymentError<ApplyReason>,
	FileSystem.FileSystem | Path.Path
> =>
	Effect.flatMap(checkedMigration(deployment, schema), (checked) =>
		planMigrations({ connection: checked.connection, targets: checked.targets })
	)

/** Each schema's verdict line (deploy/ledger/compat.ts runVerdictText), one a schema, whatever its apply's shape. */
const renderVerdicts = (verdicts: ReadonlyArray<SchemaVerdict>): ReadonlyArray<string> =>
	Arr.map(verdicts, (v) => runVerdictText(v.schemaName, v.verdict))

/** Whether any schema's apply is BREAKING, which `grizzle plan` exits 3 on. */
const anyBreaking = (verdicts: ReadonlyArray<SchemaVerdict>): boolean =>
	Arr.some(verdicts, (v) => v.verdict.kind === "folders" && v.verdict.step.kind === "breaking")

/**
 * `grizzle migrate` over `deployment`'s installation `schema`: its committed files checked (checkedMigration), then
 * applied (appliedMigration).
 */
export const migrate = (
	deployment: Deployment,
	schema: string,
	lockWait: LockWait
): Effect.Effect<
	ReadonlyArray<SchemaApplyReport>,
	DeploymentError<ApplyReason>,
	FileSystem.FileSystem | Path.Path
> =>
	Effect.flatMap(checkedMigration(deployment, schema), (checked) =>
		appliedMigration(checked, lockWait)
	)

/** A schema whose catalog matched its snapshot. */
export interface DriftReport {
	readonly schema: string
	readonly fingerprint: string
}

/**
 * `grizzle drift` over `deployment`'s installation `schema`: the drift check of every
 * schema (adapter/migrate/apply.ts checkDriftOf), which takes no apply lock, runs no file and commits nothing. A folder
 * not yet applied is a mismatch of its own.
 */
export const drift = Effect.fn("drift")(function* (
	deployment: Deployment,
	schema: string
): Effect.fn.Return<
	ReadonlyArray<DriftReport>,
	DeploymentError<DriftReason>,
	FileSystem.FileSystem | Path.Path
> {
	const { connection, installations } = yield* opened(deployment, "drift", schema)
	const targets = yield* Effect.fromResult(
		Result.all(Arr.map(installations, (i) => committedInput(targetOf(i))))
	)
	yield* checkDriftOf({ connection, targets })
	return Arr.map(targets, (t) => ({ schema: t.schema, fingerprint: t.snapshot.fingerprint }))
})

/**
 * `grizzle vacuum-analyze` over `deployment`'s installation `schema`: every table of its levels vacuumed and analyzed,
 * an immutable relation's frozen, one statement and one lock at a time, each then stated of unknown size where it was
 * counted empty, and the database's frozen horizon stated once after them (adapter/migrate/statistics.ts
 * vacuumAnalyzeTargets), as the migration identity, which owns them. A load runs it once a phase's rows have committed:
 * its immutable rows are frozen once, there, so the anti-wraparound vacuums the writes after it bring read each such
 * table's visibility map and nothing else, and ANALYZE counts only committed rows, healing the count a VACUUM during the
 * load left (docs/operations.md). It reads the committed files and parses none, takes no apply lock and writes no row.
 */
export const vacuumAnalyze = Effect.fn("vacuumAnalyze")(function* (
	deployment: Deployment,
	schema: string
): Effect.fn.Return<
	ReadonlyArray<VacuumAnalyzeReport>,
	DeploymentError<VacuumAnalyzeReason>,
	FileSystem.FileSystem | Path.Path
> {
	const { connection, installations } = yield* opened(deployment, "vacuum-analyze", schema)
	return yield* vacuumAnalyzeTargets({ connection, targets: Arr.map(installations, targetOf) })
})

/**
 * `grizzle reindex` over `deployment`'s installation `schema`: every index of its levels' tables rebuilt, one table's
 * REINDEX at a time, as the migration identity, which owns them (adapter/migrate/reindex.ts reindexTargets). A bulk load
 * runs it once, after its last phase has committed and before vacuumAnalyze, with no writer or reader connected: the
 * concurrent writers of a load leave each B-tree's leaves about half full, and the rebuild packs them. It reads the
 * committed files and parses none, takes no apply lock and writes no row.
 */
export const reindex = Effect.fn("reindex")(function* (
	deployment: Deployment,
	schema: string
): Effect.fn.Return<
	ReadonlyArray<ReindexReport>,
	DeploymentError<ReindexReason>,
	FileSystem.FileSystem | Path.Path
> {
	const { connection, installations } = yield* opened(deployment, "reindex", schema)
	return yield* reindexTargets({ connection, targets: Arr.map(installations, targetOf) })
})

/**
 * `grizzle roles` over `deployment`'s installation `schema`: the installation's PostgreSQL roles in the cluster, under the connection's role prefix (adapter/migrate/uninstall.ts installationRoles).
 */
export const roles = Effect.fn("roles")(function* (
	deployment: Deployment,
	schema: string
): Effect.fn.Return<
	ReadonlyArray<string>,
	DeploymentError<RolesReason>,
	FileSystem.FileSystem | Path.Path
> {
	const { connection, installations } = yield* opened(deployment, "roles", schema)
	return yield* installationRoles({ connection, targets: Arr.map(installations, targetOf) })
})

/**
 * `grizzle uninstall` over `deployment`'s installation `schema`: its schemas dropped from the
 * connection's database, with every row they hold, and its roles from the cluster, in one transaction
 * (adapter/migrate/uninstall.ts).
 */
export const uninstall = Effect.fn("uninstall")(function* (
	deployment: Deployment,
	schema: string
): Effect.fn.Return<
	UninstallReport,
	DeploymentError<UninstallReason>,
	FileSystem.FileSystem | Path.Path
> {
	const { connection, installations } = yield* opened(deployment, "uninstall", schema)
	return yield* uninstallTargets({ connection, targets: Arr.map(installations, targetOf) })
})

/**
 * Whether the deployment's database has pg_plan_advice (its planAdvice, engine core/advice.ts PlanAdvice), which a
 * database made or copied preloads under `pinned`: refused (SettingRefused) where it is no PlanAdvice. Every other
 * command reads it off the committed snapshots it applies, which recorded it as generate drafted them.
 */
const deploymentAdvice = (deployment: Deployment): Effect.Effect<PlanAdvice, CliError> => {
	const planAdvice = parsePlanAdvice(deployment.planAdvice)
	return planAdvice === undefined
		? Effect.fromResult(malformedSetting("planAdvice"))
		: Effect.succeed(planAdvice)
}

/**
 * The deployment's database, its connection's `database`, made where it does not stand, from template0 under the
 * builtin provider's C.UTF-8 in UTF-8, which every installation assumes, and taken as it is where it stands under that
 * locale (DatabaseUnfit where under another), its sessions preloading pg_plan_advice where the deployment's planAdvice
 * is `pinned`, on a session of `maintenance`, another database of the cluster (adapter/migrate/database.ts). The
 * migration identity needs CREATEDB, and SET on session_preload_libraries under `pinned`. It reads no migrations
 * directory.
 */
export const ensureDatabase = Effect.fn("ensureDatabase")(function* (
	deployment: Deployment,
	maintenance: string
): Effect.fn.Return<
	EnsuredDatabase,
	DeploymentError<EnsureReason>,
	FileSystem.FileSystem | Path.Path
> {
	const planAdvice = yield* deploymentAdvice(deployment)
	const connection = yield* migrationConnection(deployment)
	return yield* databaseEnsured({ connection, maintenance, planAdvice })
})

/**
 * The deployment's database made as a byte copy of `template`, another database of the cluster, whatever it holds (an
 * installed template a test copies per file), on a session of `maintenance`: refused where one of that name stands, or
 * while another session is connected to the template (adapter/migrate/database.ts); its sessions preload pg_plan_advice
 * where the deployment's planAdvice is `pinned`, which no copy carries. The copy's installations share the
 * template's roles, which stand until the last database that depends on them is dropped (dropDatabase).
 */
export const copyDatabase = Effect.fn("copyDatabase")(function* (
	deployment: Deployment,
	copy: { readonly maintenance: string; readonly template: string }
): Effect.fn.Return<void, DeploymentError<CopyReason>, FileSystem.FileSystem | Path.Path> {
	const planAdvice = yield* deploymentAdvice(deployment)
	const connection = yield* migrationConnection(deployment)
	return yield* databaseCopied({ connection, ...copy, planAdvice })
})

/**
 * The deployment's database closed to new sessions, every client's and WAL sender's session in it ended, the
 * replication slots made in it dropped, and the database dropped without FORCE, PostgreSQL ending its autovacuum
 * workers itself; then every role of the installations its migrations directory commits, abandoned ones among them, that no
 * database or shared object depends on any longer, in one transaction, on a session of `maintenance`
 * (adapter/migrate/database.ts): a copy's drop leaves the roles its template still holds, the last drop takes them, and
 * a rerun drops what a refused one left.
 */
export const dropDatabase = Effect.fn("dropDatabase")(function* (
	deployment: Deployment,
	maintenance: string
): Effect.fn.Return<
	DroppedDatabase,
	DeploymentError<DropReason>,
	FileSystem.FileSystem | Path.Path
> {
	const connection = yield* migrationConnection(deployment)
	const installations = yield* committedInstallations(deployment.migrations)
	return yield* databaseDropped({
		connection,
		maintenance,
		targets: Arr.map(installations, targetOf)
	})
})

/**
 * A command over the committed files alone, `config`'s: it never imports the configuration's installations, so it
 * loads no schema and no compiler (run.ts imports this module for it). `grizzle names` lists the installations it
 * takes (chosenInstallations); each command that connects runs its deployment Effect over the configuration's
 * deployment once for each of them, in the directory's order, by its PostgreSQL schema, and renders what they return;
 * `grizzle migrate` checks every one's committed files before any of them connects (checkedMigration), so a finding in
 * any is refused before anything connects, whatever the directory's order.
 */
export const deployCommand = Effect.fn("deployCommand")(function* (
	command: DeployCommand,
	config: ResolvedConfig
): Effect.fn.Return<Ran, CliError | CommandRefused, FileSystem.FileSystem | Path.Path> {
	const chosen = yield* chosenInstallations(config.migrations, command)
	const schemas = Arr.map(chosen, (c) => c.installation.ident)
	switch (command.kind) {
		case "names":
			return ran(exitCodes.ok, names(chosen), [])
		case "plan": {
			const planned = yield* Effect.forEach(schemas, (schema) =>
				Effect.catchTag(plan(config, schema), "MigrateError", (error) =>
					refused(new PlanStopped({ error, outcome: "nothingApplied" }))
				)
			)
			const verdicts = Arr.flatten(planned)
			return ran(
				anyBreaking(verdicts) ? exitCodes.breaking : exitCodes.ok,
				renderVerdicts(verdicts),
				[]
			)
		}
		case "migrate": {
			const checked = yield* Effect.forEach(schemas, (schema) => checkedMigration(config, schema))
			const applied = yield* Effect.forEach(checked, (c) =>
				Effect.catchTag(appliedMigration(c, command.lockWait), "MigrateError", (error) =>
					refused(new MigrateStopped({ error }))
				)
			)
			return ran(exitCodes.ok, renderApply(Arr.flatten(applied)), [])
		}
		case "vacuum-analyze": {
			const vacuumed = yield* Effect.forEach(schemas, (schema) =>
				Effect.catchTag(vacuumAnalyze(config, schema), "MigrateError", (error) =>
					refused(new VacuumAnalyzeStopped({ error }))
				)
			)
			return ran(
				exitCodes.ok,
				Arr.map(
					Arr.flatten(vacuumed),
					(v) =>
						`grizzle vacuum-analyze: ${v.schema} vacuumed and analyzed ${v.vacuumed.length} table${v.vacuumed.length === 1 ? "" : "s"}`
				),
				[]
			)
		}
		case "reindex": {
			const rebuilt = yield* Effect.forEach(schemas, (schema) =>
				Effect.catchTag(reindex(config, schema), "MigrateError", (error) =>
					refused(new ReindexStopped({ error }))
				)
			)
			return ran(
				exitCodes.ok,
				Arr.map(
					Arr.flatten(rebuilt),
					(r) =>
						`grizzle reindex: ${r.schema} rebuilt the indexes of ${r.reindexed.length} table${r.reindexed.length === 1 ? "" : "s"}`
				),
				[]
			)
		}
		case "roles": {
			const listed = yield* Effect.forEach(schemas, (schema) =>
				Effect.catchTag(roles(config, schema), "MigrateError", (error) =>
					refused(new RolesStopped({ error }))
				)
			)
			return ran(exitCodes.ok, Arr.flatten(listed), [])
		}
		case "uninstall": {
			const dropped = yield* Effect.forEach(schemas, (schema) =>
				Effect.catchTag(uninstall(config, schema), "MigrateError", (error) =>
					refused(new UninstallStopped({ error }))
				)
			)
			return ran(
				exitCodes.ok,
				renderUninstall({
					schemas: Arr.flatMap(dropped, (d) => d.schemas),
					roles: Arr.flatMap(dropped, (d) => d.roles)
				}),
				[]
			)
		}
		case "drift": {
			const matched = yield* Effect.forEach(schemas, (schema) =>
				Effect.catchTag(drift(config, schema), "MigrateError", (error) =>
					refused(new DriftStopped({ error }))
				)
			)
			return ran(
				exitCodes.ok,
				Arr.map(
					Arr.flatten(matched),
					(m) => `grizzle drift: ${m.schema} matches snapshot ${m.fingerprint}`
				),
				[]
			)
		}
	}
})

/** What migrate applied, a line per schema, then a line per folder it applied, with its files and its step, COMPATIBLE
 * or BREAKING at its first breaking statement (deploy/ledger/compat.ts folderStepText), which decides whether Dbs at
 * the targets before it are still admitted. */
const renderApply = (reports: ReadonlyArray<SchemaApplyReport>): ReadonlyArray<string> =>
	Arr.flatMap(reports, (r) => [
		r.applied.length === 0
			? `${r.schemaName}: up to date at ${r.after}`
			: `${r.schemaName}: applied ${r.applied.length} migration${r.applied.length === 1 ? "" : "s"}, now at ${r.after}`,
		...Arr.map(
			r.applied,
			(a) =>
				`  ${a.folder}${a.resumed ? " (resumed)" : ""}: ${a.files.length === 0 ? "recorded" : Arr.join(a.files, ", ")}; ${folderStepText(a.step)}`
		)
	])

/** What uninstall dropped, a line each: every schema, then every role; that nothing was, when nothing was there. */
const renderUninstall = (dropped: UninstallReport): ReadonlyArray<string> =>
	dropped.schemas.length + dropped.roles.length === 0
		? ["grizzle uninstall: nothing installed"]
		: [
				...Arr.map(dropped.schemas, (s) => `dropped schema ${s}`),
				...Arr.map(dropped.roles, (r) => `dropped role ${r}`)
			]
