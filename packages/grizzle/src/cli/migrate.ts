import { Array as Arr, Effect, type FileSystem, Option, type Path } from "effect"
import { applyMigrations, checkDriftOf, type SchemaApplyReport } from "#adapter/migrate/apply.ts"
import type { MigrateError } from "#adapter/migrate/errors.ts"
import type { MigrationTarget } from "#adapter/migrate/input.ts"
import type { MigrationConnection } from "#adapter/migrate/session.ts"
import { installationRoles, type UninstallReport, uninstall } from "#adapter/migrate/uninstall.ts"
import type { DeployCommand } from "#cli/args.ts"
import {
	type CommittedInstallation,
	committedInstallations,
	namedAmong,
	unabandoned
} from "#cli/committed.ts"
import type { ResolvedConfig } from "#cli/config.ts"
import { migrationConnection } from "#cli/connection.ts"
import { type CliError, cliError, SchemaChoiceRefused } from "#cli/errors.ts"
import { checkFiles, findingsOf, findingText, targetOf } from "#cli/files-check.ts"
import { names } from "#cli/names.ts"
import { type CommandRefused, exitCodes, type Ran, ran, refusedBy } from "#cli/report.ts"
import { levelsRoot } from "#compiler/plan/migrate.ts"

/**
 * The committed installations a command over the committed files takes (args.ts DeployCommand), read before
 * connecting, compiling nothing (committed.ts committedInstallations): the one `--schema` names, by the rule of every
 * command that takes it (committed.ts namedAmong), or every one; refused (SchemaChoiceRefused) where the directory
 * commits several and the command is uninstall, which drops one installation, so no uninstall drops an installation
 * its command line does not name.
 */
const chosenInstallations = Effect.fn("chosenInstallations")(function* (
	config: ResolvedConfig,
	command: DeployCommand
): Effect.fn.Return<
	ReadonlyArray<CommittedInstallation>,
	CliError,
	FileSystem.FileSystem | Path.Path
> {
	const committed = yield* committedInstallations(config.migrations)
	return yield* Option.match(command.schema, {
		onSome: (named) =>
			Effect.fromResult(namedAmong(committed, (c) => c.installation, named, "migrations")),
		onNone: () =>
			command.kind === "uninstall" && committed.length > 1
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
 * Every committed installation's migration target, read before connecting: its committed snapshot and folders,
 * compiling nothing, the installations the migrations directory commits (committed.ts committedInstallations), none of
 * them abandoned (committed.ts unabandoned).
 */
export const readTargets = (
	config: ResolvedConfig
): Effect.Effect<ReadonlyArray<MigrationTarget>, CliError, FileSystem.FileSystem | Path.Path> =>
	committedInstallations(config.migrations).pipe(
		Effect.flatMap((committed) => Effect.fromResult(unabandoned(committed))),
		Effect.map(Arr.map(targetOf))
	)

/**
 * `grizzle migrate` and `grizzle drift`.
 *
 * The command takes `--schema` alone. Where to connect comes first (run.ts, connection.ts migrationConnection), so a
 * connection or a process environment it refuses is refused before any check runs or any directory is read; then the
 * installations it takes, those the migrations directory commits or the one `--schema` names (chosenInstallations),
 * none abandoned (committed.ts unabandoned), each directory, its snapshot.json and its folders read as text once
 * (committed.ts committedInstallations); then every check of those committed files `grizzle check` runs (files-check.ts
 * checkFiles), compiling nothing, since migrate applies the files as they are; then it hands those targets and the
 * connection to the apply runner (packages/grizzle/src/adapter/migrate), which connects as the migration identity and,
 * for every installation in the directory's order, checks
 * before any statement of any folder runs that the role owns the schema, that the apply lock is free, that the ledger's
 * chain continues into the folders, that every applied file is still the text that ran, and that no file holds a
 * marker; then runs each pending file in its transaction or statement by statement, recording each as it completes, so
 * a rerun resumes at a failed file; and admits the catalog against the snapshot afterwards, refusing drift. The runner
 * applies exactly the texts read here.
 *
 * `grizzle drift` is handed its connection first too, and reads its installations the same way, then runs only the
 * drift check of every schema (packages/grizzle/src/adapter/migrate checkDriftOf): no apply lock, no file run, nothing
 * committed. A folder not yet applied is a mismatch of its own.
 *
 * Applies the pending migrations of `targets`, as the file checks read them (files-check.ts checkFiles), connecting
 * with `connection`, the configuration's.
 */
export const migrate = (
	targets: ReadonlyArray<MigrationTarget>,
	connection: MigrationConnection
): Effect.Effect<ReadonlyArray<SchemaApplyReport>, MigrateError> =>
	applyMigrations({ connection, targets })

/**
 * Checks the catalog of each of `targets` against its committed snapshot, applying nothing; it connects with
 * `connection`, as migrate does.
 */
export const drift = Effect.fn("drift")(function* (
	targets: ReadonlyArray<MigrationTarget>,
	connection: MigrationConnection
): Effect.fn.Return<ReadonlyArray<DriftReport>, MigrateError> {
	yield* checkDriftOf({ connection, targets })
	return Arr.map(targets, (t) => ({
		schema: levelsRoot(t.snapshot.levels).schema,
		fingerprint: t.snapshot.fingerprint
	}))
})

/** A schema whose catalog matched its snapshot. */
export interface DriftReport {
	readonly schema: string
	readonly fingerprint: string
}

/**
 * A command over the committed files alone, `config`'s: it never imports the configuration's installations, so it
 * loads no schema and no compiler (run.ts imports this module for it). Where to connect comes first for a command that
 * connects; then the installations it takes (chosenInstallations). migrate then runs every check of the committed
 * files grizzle check runs (files-check.ts checkFiles), before connecting, since it applies those files as they are.
 * `grizzle roles` lists the roles of its installations in the cluster, under the connection's role prefix, and
 * `grizzle uninstall` drops its one installation from the connection's database, its schemas with every row they hold,
 * and its roles from the cluster, in one transaction (adapter/migrate/uninstall.ts); both read an abandoned
 * installation, which is still installed until it is uninstalled, as migrate and drift do not.
 */
export const deployCommand = Effect.fn("deployCommand")(function* (
	command: DeployCommand,
	config: ResolvedConfig,
	cwd: string
): Effect.fn.Return<Ran, CliError | CommandRefused, FileSystem.FileSystem | Path.Path> {
	switch (command.kind) {
		case "names": {
			const chosen = yield* chosenInstallations(config, command)
			const listed = names(chosen)
			return ran(exitCodes.ok, listed, [])
		}
		case "migrate": {
			const connection = yield* migrationConnection(config)
			const chosen = yield* chosenInstallations(config, command)
			const installations = yield* Effect.fromResult(unabandoned(chosen))
			const checks = yield* checkFiles(installations, cwd)
			if (findingsOf(checks) > 0) {
				return ran(
					exitCodes.failed,
					[],
					[
						...Arr.flatMap(checks, (c) => Arr.map(c.findings, findingText)),
						"grizzle migrate: refused before connecting; nothing ran."
					]
				)
			}
			const applied = yield* Effect.mapError(
				migrate(Arr.map(installations, targetOf), connection),
				refusedBy("migrate")
			)
			return ran(exitCodes.ok, renderApply(applied), [])
		}
		case "roles": {
			const connection = yield* migrationConnection(config)
			const chosen = yield* chosenInstallations(config, command)
			const targets = Arr.map(chosen, targetOf)
			const listed = yield* Effect.mapError(
				installationRoles({ connection, targets }),
				refusedBy("roles")
			)
			return ran(exitCodes.ok, listed, [])
		}
		case "uninstall": {
			const connection = yield* migrationConnection(config)
			const chosen = yield* chosenInstallations(config, command)
			const targets = Arr.map(chosen, targetOf)
			const dropped = yield* Effect.mapError(
				uninstall({ connection, targets }),
				refusedBy("uninstall")
			)
			return ran(exitCodes.ok, renderUninstall(dropped), [])
		}
		case "drift": {
			const connection = yield* migrationConnection(config)
			const chosen = yield* chosenInstallations(config, command)
			const installations = yield* Effect.fromResult(unabandoned(chosen))
			const matched = yield* Effect.mapError(
				drift(Arr.map(installations, targetOf), connection),
				refusedBy("drift")
			)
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
