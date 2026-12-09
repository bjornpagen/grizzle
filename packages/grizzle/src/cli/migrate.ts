import { Array as Arr, Effect, type FileSystem, Option, Path, Result } from "effect"
import { applyMigrations, checkDriftOf, type SchemaApplyReport } from "#adapter/migrate/apply.ts"
import {
	type DroppedDatabase,
	databaseCopied,
	databaseDropped,
	databaseEnsured,
	type EnsuredDatabase
} from "#adapter/migrate/database.ts"
import type { MigrateError } from "#adapter/migrate/errors.ts"
import type { MigrationTarget } from "#adapter/migrate/input.ts"
import type { MigrationConnection } from "#adapter/migrate/session.ts"
import {
	installationRoles,
	type UninstallReport,
	uninstallTargets
} from "#adapter/migrate/uninstall.ts"
import type { GrizzleConfig } from "#adapter/types/config.ts"
import type { DeployCommand } from "#cli/args.ts"
import {
	type CommittedInstallation,
	committedInstallations,
	namedAmong,
	unabandoned
} from "#cli/committed.ts"
import type { ResolvedConfig } from "#cli/config.ts"
import { migrationConnection } from "#cli/connection.ts"
import { type CliError, CommittedFilesRefused, cliError, SchemaChoiceRefused } from "#cli/errors.ts"
import { checkFiles, targetOf } from "#cli/files-check.ts"
import { names } from "#cli/names.ts"
import {
	type CommandRefused,
	type ConnectingCommand,
	exitCodes,
	type Ran,
	ran,
	refusedBy
} from "#cli/report.ts"
import { levelsRoot } from "#compiler/plan/migrate.ts"

/**
 * A deployment of an application's committed migrations, the part of its configuration (GrizzleConfig) the commands
 * over the committed files read: the migrations directory `grizzle generate` wrote, absolute; the bytes of the longest
 * role prefix an installation of them is under; and the Effect yielding where the migration identity connects, with how
 * each login signs in. migrate, drift, roles and uninstall are Effects over one (@bjornpagen/grizzle/deploy), and
 * `grizzle migrate`, `drift`, `roles` and `uninstall` run them over their configuration's (deployCommand), so a program
 * and the command line run one code path, refused alike.
 */
export type Deployment = Pick<GrizzleConfig, "migrations" | "rolePrefixBytes" | "connection">

/** Why a deployment's command stopped: before the apply runner (CliError), or in it (MigrateError). */
export type DeploymentError = CliError | MigrateError

/**
 * The installations each command that connects takes of those chosen: migrate and drift, which apply or check the
 * folders as a target, refuse an abandoned one (committed.ts unabandoned); roles and uninstall read it, since an
 * abandoned installation is installed until it is uninstalled.
 */
const taken: {
	readonly [C in ConnectingCommand]: (
		chosen: ReadonlyArray<CommittedInstallation>
	) => Result.Result<ReadonlyArray<CommittedInstallation>, CliError>
} = { migrate: unabandoned, drift: unabandoned, roles: Result.succeed, uninstall: Result.succeed }

/**
 * The committed installations a command over the committed files takes, read before connecting, compiling nothing
 * (committed.ts committedInstallations): the one `schema` names, by the rule of every command that takes it
 * (committed.ts namedAmong), or every one; refused (SchemaChoiceRefused) where the directory commits several and the
 * command is uninstall, which drops one installation, so no uninstall drops an installation it is not given.
 */
const chosenInstallations = Effect.fn("chosenInstallations")(function* (
	migrations: string,
	command: DeployCommand["kind"],
	schema: Option.Option<string>
): Effect.fn.Return<
	ReadonlyArray<CommittedInstallation>,
	CliError,
	FileSystem.FileSystem | Path.Path
> {
	const committed = yield* committedInstallations(migrations)
	return yield* Option.match(schema, {
		onSome: (named) =>
			Effect.fromResult(namedAmong(committed, (c) => c.installation, named, "migrations")),
		onNone: () =>
			command === "uninstall" && committed.length > 1
				? cliError(
						new SchemaChoiceRefused({
							fault: {
								kind: "unchosen",
								by: "uninstall",
								schemas: Arr.map(committed, (c) => c.installation)
							}
						})
					)
				: Effect.succeed(committed)
	})
})

/**
 * Where `deployment` connects, then the installations `command` takes of its migrations directory: the connection
 * first (connection.ts migrationConnection), so a connection, a role prefix or a process environment it refuses is
 * refused before any directory is read; then the committed installations it takes (chosenInstallations, taken), each
 * directory, its snapshot.json and its folders read as text once.
 */
const opened = Effect.fn("opened")(function* (
	deployment: Deployment,
	command: ConnectingCommand,
	schema: Option.Option<string>
): Effect.fn.Return<
	{
		readonly connection: MigrationConnection
		readonly installations: ReadonlyArray<CommittedInstallation>
	},
	CliError,
	FileSystem.FileSystem | Path.Path
> {
	const connection = yield* migrationConnection(deployment)
	const chosen = yield* chosenInstallations(deployment.migrations, command, schema)
	const installations = yield* Effect.fromResult(taken[command](chosen))
	return { connection, installations }
})

/**
 * `grizzle migrate` over `deployment`, its installation `schema` names or every one it commits: every check of the
 * committed files `grizzle check` runs (files-check.ts checkFiles), compiling nothing, since migrate applies the files
 * as they are, a finding refusing the apply before anything connects (CommittedFilesRefused), its paths relative to the
 * migrations directory's parent; then the apply runner (adapter/migrate/apply.ts applyMigrations), which connects as
 * the migration identity and, for every installation in the directory's order, checks before any statement of any
 * folder runs that the role owns the schema, that the apply lock is free, that the ledger's chain continues into the
 * folders, that every applied file is still the text that ran, and that no file holds a marker; runs each pending file
 * in its transaction or statement by statement, recording each as it completes, so a rerun resumes at a failed file;
 * sets every login's sign-in; and admits the catalog against the snapshot afterwards, refusing drift. The runner applies
 * exactly the texts read here.
 */
export const migrate = Effect.fn("migrate")(function* (
	deployment: Deployment,
	schema: Option.Option<string>
): Effect.fn.Return<
	ReadonlyArray<SchemaApplyReport>,
	DeploymentError,
	FileSystem.FileSystem | Path.Path
> {
	const path = yield* Path.Path
	const { connection, installations } = yield* opened(deployment, "migrate", schema)
	const checks = yield* checkFiles(installations, path.dirname(deployment.migrations))
	const findings = Arr.flatMap(checks, (c) => c.findings)
	if (Arr.isReadonlyArrayNonEmpty(findings)) {
		return yield* cliError(new CommittedFilesRefused({ findings }))
	}
	return yield* applyMigrations({ connection, targets: Arr.map(installations, targetOf) })
})

/** A schema whose catalog matched its snapshot. */
export interface DriftReport {
	readonly schema: string
	readonly fingerprint: string
}

/**
 * `grizzle drift` over `deployment`, its installation `schema` names or every one it commits: the drift check of every
 * schema (adapter/migrate/apply.ts checkDriftOf), which takes no apply lock, runs no file and commits nothing. A folder
 * not yet applied is a mismatch of its own.
 */
export const drift = Effect.fn("drift")(function* (
	deployment: Deployment,
	schema: Option.Option<string>
): Effect.fn.Return<
	ReadonlyArray<DriftReport>,
	DeploymentError,
	FileSystem.FileSystem | Path.Path
> {
	const { connection, installations } = yield* opened(deployment, "drift", schema)
	const targets: ReadonlyArray<MigrationTarget> = Arr.map(installations, targetOf)
	yield* checkDriftOf({ connection, targets })
	return Arr.map(targets, (t) => ({
		schema: levelsRoot(t.snapshot.levels).schema,
		fingerprint: t.snapshot.fingerprint
	}))
})

/**
 * `grizzle roles` over `deployment`, its installation `schema` names or every one it commits: the installations'
 * PostgreSQL roles in the cluster, under the connection's role prefix (adapter/migrate/uninstall.ts installationRoles).
 */
export const roles = Effect.fn("roles")(function* (
	deployment: Deployment,
	schema: Option.Option<string>
): Effect.fn.Return<ReadonlyArray<string>, DeploymentError, FileSystem.FileSystem | Path.Path> {
	const { connection, installations } = yield* opened(deployment, "roles", schema)
	return yield* installationRoles({ connection, targets: Arr.map(installations, targetOf) })
})

/**
 * `grizzle uninstall` over `deployment`, its installation `schema` names, or its one where it commits one (refused,
 * SchemaChoiceRefused, where it commits several and `schema` names none): the installation's schemas dropped from the
 * connection's database, with every row they hold, and its roles from the cluster, in one transaction
 * (adapter/migrate/uninstall.ts).
 */
export const uninstall = Effect.fn("uninstall")(function* (
	deployment: Deployment,
	schema: Option.Option<string>
): Effect.fn.Return<UninstallReport, DeploymentError, FileSystem.FileSystem | Path.Path> {
	const { connection, installations } = yield* opened(deployment, "uninstall", schema)
	return yield* uninstallTargets({ connection, targets: Arr.map(installations, targetOf) })
})

/**
 * The deployment's database, its connection's `database`, made where it does not stand, from template0 under the
 * builtin provider's C.UTF-8 in UTF-8, which every installation assumes, and taken as it is where it stands under that
 * locale (DatabaseUnfit where under another), on a session of `maintenance`, another database of the cluster
 * (adapter/migrate/database.ts). The migration identity needs CREATEDB. It reads no migrations directory.
 */
export const ensureDatabase = Effect.fn("ensureDatabase")(function* (
	deployment: Deployment,
	maintenance: string
): Effect.fn.Return<EnsuredDatabase, DeploymentError, FileSystem.FileSystem | Path.Path> {
	const connection = yield* migrationConnection(deployment)
	return yield* databaseEnsured({ connection, maintenance })
})

/**
 * The deployment's database made as a byte copy of `template`, another database of the cluster, whatever it holds (an
 * installed template a test copies per file), on a session of `maintenance`: refused where one of that name stands, or
 * while another session is connected to the template (adapter/migrate/database.ts). The copy's installations share the
 * template's roles, which stand until the last database that depends on them is dropped (dropDatabase).
 */
export const copyDatabase = Effect.fn("copyDatabase")(function* (
	deployment: Deployment,
	copy: { readonly maintenance: string; readonly template: string }
): Effect.fn.Return<void, DeploymentError, FileSystem.FileSystem | Path.Path> {
	const connection = yield* migrationConnection(deployment)
	return yield* databaseCopied({ connection, ...copy })
})

/**
 * The deployment's database dropped WITH (FORCE), every session connected to it ended, after the replication slots made
 * in it; then every role of the installations its migrations directory commits, abandoned ones among them, that no
 * database or shared object depends on any longer, in one transaction, on a session of `maintenance`
 * (adapter/migrate/database.ts): a copy's drop leaves the roles its template still holds, the last drop takes them, and
 * a rerun drops what a refused one left.
 */
export const dropDatabase = Effect.fn("dropDatabase")(function* (
	deployment: Deployment,
	maintenance: string
): Effect.fn.Return<DroppedDatabase, DeploymentError, FileSystem.FileSystem | Path.Path> {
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
 * takes; the commands that connect are the deployment Effects over the configuration's deployment, each rendered.
 */
export const deployCommand = Effect.fn("deployCommand")(function* (
	command: DeployCommand,
	config: ResolvedConfig
): Effect.fn.Return<Ran, CliError | CommandRefused, FileSystem.FileSystem | Path.Path> {
	switch (command.kind) {
		case "names": {
			const chosen = yield* chosenInstallations(config.migrations, command.kind, command.schema)
			return ran(exitCodes.ok, names(chosen), [])
		}
		case "migrate": {
			const applied = yield* Effect.mapError(migrate(config, command.schema), refusedBy("migrate"))
			return ran(exitCodes.ok, renderApply(applied), [])
		}
		case "roles": {
			const listed = yield* Effect.mapError(roles(config, command.schema), refusedBy("roles"))
			return ran(exitCodes.ok, listed, [])
		}
		case "uninstall": {
			const dropped = yield* Effect.mapError(
				uninstall(config, command.schema),
				refusedBy("uninstall")
			)
			return ran(exitCodes.ok, renderUninstall(dropped), [])
		}
		case "drift": {
			const matched = yield* Effect.mapError(drift(config, command.schema), refusedBy("drift"))
			return ran(
				exitCodes.ok,
				Arr.map(matched, (m) => `grizzle drift: ${m.schema} matches snapshot ${m.fingerprint}`),
				[]
			)
		}
	}
})

/** What migrate applied, a line per schema, then a line per folder it applied, with its files. */
const renderApply = (reports: ReadonlyArray<SchemaApplyReport>): ReadonlyArray<string> =>
	Arr.flatMap(reports, (r) => [
		r.applied.length === 0
			? `${r.schemaName}: up to date at ${r.after}`
			: `${r.schemaName}: applied ${r.applied.length} migration${r.applied.length === 1 ? "" : "s"}, now at ${r.after}`,
		...Arr.map(
			r.applied,
			(a) =>
				`  ${a.folder}${a.resumed ? " (resumed)" : ""}: ${a.files.length === 0 ? "recorded" : Arr.join(a.files, ", ")}`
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
