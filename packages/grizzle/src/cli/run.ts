import { Array as Arr, Cause, Effect, Exit, FileSystem, Path, Result } from "effect"
import { mismatchLine } from "#adapter/admission/drift.ts"
import type { MigrateError, MigrationPlace } from "#adapter/migrate/errors.ts"
import { type ConnectingCommand, parseArgs } from "#cli/args.ts"
import {
	type ConfigFile,
	readsNothingGenerated,
	type ResolvedConfig,
	resolveConfig
} from "#cli/config.ts"
import { type CliError, cliErrorLines } from "#cli/errors.ts"
import { type PhaseMeter, phasedEffect, phaseRun } from "#cli/phases.ts"
import { migrateFix } from "#cli/refusals.ts"
import {
	type CliReport,
	type CommandRefused,
	type VacuumAnalyzeStopped,
	type DriftStopped,
	type DiedReport,
	exitCodes,
	type MigrateStopped,
	type Ran,
	type RanReport,
	type RefusedReport,
	type ReindexStopped,
	type RolesStopped,
	ran,
	type RetireStopped,
	type UninstallStopped
} from "#cli/report.ts"
import { helpText } from "#cli/usage.ts"
import type { Phases } from "#compiler/plan/common.ts"
import { silentPhases } from "#compiler/plan/migrate.ts"

/** The folder, file and statement a place names, outermost first. */
const placeParts = (place: MigrationPlace): ReadonlyArray<string> => {
	switch (place.kind) {
		case "directory":
			return []
		case "folder":
			return [place.folder]
		case "file":
			return [place.folder, place.file]
		case "statement":
			return [place.folder, place.file, `statement ${place.statement}`]
	}
}

/**
 * The lines a refusal lists under its first, each a fact of its own: each fact the drift check found missing or
 * unexpected.
 */
const reasonLines = (e: MigrateError): ReadonlyArray<string> => {
	const reason = e.reason
	switch (reason._tag) {
		case "Drifted":
			return Arr.map(reason.mismatches, (m) => `  ${mismatchLine(m)}`)
		case "FlightsDrifted":
			return Arr.map(reason.mismatches, (m) => `  ${m}`)
		case "GenerationsUnread":
		case "GenerationBlocked":
		case "FlightsFailed":
		case "RetireRefused":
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
		case "StatementFailed":
		case "GuardedTableUnbracketed":
		case "TransactionFailed":
		case "BracketFailed":
		case "LedgerUnlocked":
		case "AdviceRefused":
		case "RecordFailed":
		case "FileCommitRefused":
		case "FileCommitLost":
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
			return []
	}
}

/** The outcome line of each outcome a refused `grizzle migrate` can leave. */
const migrateLines: { readonly [O in MigrateStopped["outcome"]]: string } = {
	nothingRan: "No statement of any folder ran; the ledger and the catalog are unchanged.",
	resumes: "The files before it stay applied and recorded; a rerun resumes at the failed file.",
	drifted: "Every folder applied, but the catalog differs from the snapshot.",
	noVerdict: "Every folder applied; the drift check reached no verdict.",
	applied: "Every folder applied and the catalog is the snapshot's; its proofs were not recorded."
}

/** The outcome line of each outcome a refused `grizzle drift` can leave. */
const driftLines: { readonly [O in DriftStopped["outcome"]]: string } = {
	nothingChecked:
		"The drift check did not run; nothing was applied, and the ledger and the catalog are unchanged.",
	drifted: "Nothing was applied; the catalog differs from the snapshot.",
	noVerdict: "Nothing was applied; the drift check reached no verdict."
}

/** The outcome line of each outcome a refused `grizzle vacuum-analyze` can leave. */
const vacuumAnalyzeLines: { readonly [O in VacuumAnalyzeStopped["outcome"]]: string } = {
	nothingVacuumed: "Nothing was vacuumed; the database is unchanged.",
	partlyVacuumed:
		"No row was written; each table vacuumed before the refusal, if any, stays vacuumed and analyzed, and a rerun vacuums every one again."
}

/** The outcome line of each outcome a refused `grizzle reindex` can leave. */
const reindexLines: { readonly [O in ReindexStopped["outcome"]]: string } = {
	nothingReindexed: "No index was rebuilt; the database is unchanged.",
	partlyReindexed:
		"No row was written; the indexes of each table rebuilt before the refusal, if any, stay rebuilt, the refused table's are as they were, and a rerun rebuilds every one again."
}

/** The outcome line of each outcome a refused `grizzle roles` can leave. */
const rolesLines: { readonly [O in RolesStopped["outcome"]]: string } = {
	unchanged: "Nothing was changed; roles reads the cluster's roles and writes nothing."
}

/** The outcome line of each outcome a refused `grizzle uninstall` can leave. */
const uninstallLines: { readonly [O in UninstallStopped["outcome"]]: string } = {
	nothingDropped: "Nothing was dropped; the database and the cluster's roles are unchanged."
}

/** The outcome line of each outcome a refused `grizzle retire` can leave. */
const retireLines: { readonly [O in RetireStopped["outcome"]]: string } = {
	nothingDropped: "Nothing was dropped; every generation active before it still is.",
	partlyRetired:
		"Each schema before the one it names is retired as asked; that schema's generations are as they were, or its transaction committed and its check refused."
}

/** A refused connecting command's report, by the command that stopped: its error's lines, then its outcome's. */
const renderRefused = (e: CommandRefused): ReadonlyArray<string> => {
	const stop = e.reason
	switch (stop._tag) {
		case "MigrateStopped":
			return renderMigrate(stop)
		case "DriftStopped":
			return renderDrift(stop)
		case "VacuumAnalyzeStopped":
			return renderVacuumAnalyze(stop)
		case "ReindexStopped":
			return renderReindex(stop)
		case "RolesStopped":
			return renderRoles(stop)
		case "UninstallStopped":
			return renderUninstall(stop)
		case "RetireStopped":
			return renderRetire(stop)
	}
}

/** A refused `grizzle migrate`'s report. */
const renderMigrate = (stop: MigrateStopped): ReadonlyArray<string> =>
	renderMigrateError("migrate", stop.error, migrateLines[stop.outcome])

/** A refused `grizzle drift`'s report. */
const renderDrift = (stop: DriftStopped): ReadonlyArray<string> =>
	renderMigrateError("drift", stop.error, driftLines[stop.outcome])

/** A refused `grizzle vacuum-analyze`'s report. */
const renderVacuumAnalyze = (stop: VacuumAnalyzeStopped): ReadonlyArray<string> =>
	renderMigrateError("vacuum-analyze", stop.error, vacuumAnalyzeLines[stop.outcome])

/** A refused `grizzle reindex`'s report. */
const renderReindex = (stop: ReindexStopped): ReadonlyArray<string> =>
	renderMigrateError("reindex", stop.error, reindexLines[stop.outcome])

/** A refused `grizzle roles`'s report. */
const renderRoles = (stop: RolesStopped): ReadonlyArray<string> =>
	renderMigrateError("roles", stop.error, rolesLines[stop.outcome])

/** A refused `grizzle retire`'s report. */
const renderRetire = (stop: RetireStopped): ReadonlyArray<string> =>
	renderMigrateError("retire", stop.error, retireLines[stop.outcome])

/** A refused `grizzle uninstall`'s report. */
const renderUninstall = (stop: UninstallStopped): ReadonlyArray<string> =>
	renderMigrateError("uninstall", stop.error, uninstallLines[stop.outcome])

/**
 * The report of a refused connecting command: one line naming the command and the stage, where it stopped (the schema,
 * folder, file and statement, and the server's SQLSTATE and constraint) and the reason's message, which carries the
 * server's message; then each unresolved marker and data loss, each fact the drift check found missing or unexpected,
 * and the server's DETAIL and HINT, each a line of its own, the last two as psql prints them; then `outcome`, what the
 * database holds, its command's line for the stage (renderRefused), and the fix, by the reason.
 */
const renderMigrateError = (
	command: ConnectingCommand,
	e: MigrateError,
	outcome: string
): ReadonlyArray<string> => {
	const server = e.server.by === "server" ? [e.server.error] : []
	const schema = e.schema
	const where = [
		...(schema === undefined ? [] : [`schema ${schema}`]),
		...placeParts(e.place),
		...Arr.flatMap(server, (s) => [
			`SQLSTATE ${s.sqlstate}`,
			...(s.constraint._tag === "Named" ? [`constraint ${s.constraint.name}`] : [])
		])
	]
	const said = Arr.flatMap(server, (s) => [
		...(s.detail._tag === "Said" ? [`  DETAIL: ${s.detail.text}`] : []),
		...(s.hint._tag === "Said" ? [`  HINT: ${s.hint.text}`] : [])
	])
	return [
		`grizzle ${command}: refused at stage ${e.stage}${where.length === 0 ? "" : ` (${Arr.join(where, ", ")})`}: ${e.reason.message}`,
		...reasonLines(e),
		...said,
		outcome,
		`fix: ${migrateFix[e.fix]}`
	]
}

/** The import of the configuration file at an absolute path: the bin's (main.ts), or a test's. */
export type ConfigLoader = (
	file: string
) => Effect.Effect<ConfigFile, CliError, FileSystem.FileSystem | Path.Path>

/**
 * A refused command line, with the project root a call site its refusal shows is spelled from (core/loc.ts siteText):
 * the configuration file's directory, by its real path once it loaded, the directory of the file the command line
 * names before, and the directory grizzle runs in for a command line that names none.
 */
interface Refused {
	readonly refusal: CliError | CommandRefused
	readonly root: string
}

/** A refusal of a command line whose call sites are spelled from `root`. */
const refusedAt =
	(root: string) =>
	(refusal: CliError | CommandRefused): Refused => ({ refusal, root })

const program = Effect.fn("program")(function* (
	argv: ReadonlyArray<string>,
	cwd: string,
	node: string,
	load: ConfigLoader,
	meter: PhaseMeter
): Effect.fn.Return<Ran, Refused, FileSystem.FileSystem | Path.Path> {
	const path = yield* Path.Path
	const parsed = parseArgs(argv)
	if (Result.isFailure(parsed)) {
		return yield* parsed.failure.pipe(refusedAt(cwd), Effect.fail)
	}
	const line = parsed.success
	switch (line.kind) {
		case "help":
			return ran(exitCodes.ok, [helpText], [])
		case "compile": {
			const run = phaseRun(meter, line.phases)
			const command = line.command
			const named = path.dirname(path.resolve(cwd, line.config))
			return yield* configAt(line.config, cwd, load, run.phases).pipe(
				Effect.mapError(refusedAt(named)),
				Effect.flatMap(({ loaded, config }) =>
					Effect.flatMap(
						Effect.promise(() => import("#cli/compile-commands.ts")),
						(m) =>
							Effect.mapError(
								m.compileCommand(command, loaded, config, cwd, node, run.phases),
								refusedAt(config.directory)
							)
					)
				),
				Effect.ensuring(Effect.sync(run.done))
			)
		}
		case "deploy": {
			const command = line.command
			const named = path.dirname(path.resolve(cwd, line.config))
			return yield* configAt(line.config, cwd, load, silentPhases).pipe(
				Effect.mapError(refusedAt(named)),
				Effect.flatMap(({ config }) =>
					Effect.flatMap(
						Effect.promise(() => import("#cli/migrate.ts")),
						(m) => Effect.mapError(m.deployCommand(command, config), refusedAt(config.directory))
					)
				)
			)
		}
	}
})

/**
 * The configuration file a command line names, `given`, loaded and resolved, its phase reported to `phases`: the file as
 * `load` names it (ConfigFile `file`), by its real path, every symbolic link resolved, as the runtime names the modules
 * its import loads, so its directory, the project root, is the one every path from it is read against (core/loc.ts
 * projectPath): a module of its closure in a draft's key, and the call site the shell shows beside a builder's refusal.
 * A command that compiles imports the compiler (compile-commands.ts), and a command over the committed files alone
 * never does (migrate.ts).
 */
const configAt = Effect.fn("configAt")(function* (
	given: string,
	cwd: string,
	load: ConfigLoader,
	phases: Phases
): Effect.fn.Return<
	{ readonly loaded: ConfigFile; readonly config: ResolvedConfig },
	CliError,
	FileSystem.FileSystem | Path.Path
> {
	const path = yield* Path.Path
	const file = path.resolve(cwd, given)
	return yield* phasedEffect(
		phases,
		{ name: "config", of: [] },
		Effect.flatMap(load(file), (imported) =>
			Effect.flatMap(resolveConfig(imported.value, imported.file), (resolved) =>
				readsNothingGenerated(imported, resolved, path).pipe(
					Effect.fromResult,
					Effect.map((held) => ({
						loaded: imported,
						config: held
					}))
				)
			)
		)
	)
})

/** The report of a command line the runtime refused: a usage error, any other CLI refusal, or a connecting command's. */
const refusedReport = ({ refusal: e, root }: Refused): RefusedReport => {
	if (e._tag === "CliError") {
		return {
			outcome: "refused",
			code: e.stage === "usage" ? exitCodes.usage : exitCodes.failed,
			stdout: [],
			stderr: cliErrorLines(e, root),
			refusal: e
		}
	}
	return {
		outcome: "refused",
		code: exitCodes.failed,
		stdout: [],
		stderr: renderRefused(e),
		refusal: e
	}
}

/**
 * The `grizzle` command line as an Effect: argv, the directory it runs in, against which the configuration file it
 * names resolves, the version of the Node that runs it, a draft's input (draft-inputs.ts), and the import of that file,
 * which only a command that reads the configuration runs, in; its report
 * out, which main.ts writes for the bin and a test reads. The command ran, with its report; it was refused, with its
 * error and the stage that refused it, rendered; or it died, reported as an internal error. An interruption stays the
 * fiber's interruption, so an interrupted migrate closes its connection, which rolls an open file transaction back,
 * and the ledger tells where a rerun resumes (packages/grizzle/src/adapter/migrate/apply.ts).
 *
 * Its phases, where the command line asks (`--phases`), are written to `meter` as each starts and ends, apart from the
 * report (phases.ts), which they leave as it is.
 *
 * Output is stable plain text. No command reads a clock for what it writes: a new folder's ordinal is its committed
 * chain's next (ledger/ordinal.ts ordinalAfter), so a draft is a function of its inputs (draft-inputs.ts). Its traces run untimed: it
 * hands them to no tracer and reports its phases by its own meter, so the times Effect's tracer reads at each trace's
 * start and end would be read for nothing, and untimed a draft reads no clock at all. No command reads the
 * environment for where to connect: migrate, drift, roles and uninstall connect with the configuration's connection
 * (connection.ts).
 */
export const runCli = (
	argv: ReadonlyArray<string>,
	cwd: string,
	node: string,
	load: ConfigLoader,
	meter: PhaseMeter
): Effect.Effect<CliReport, never, FileSystem.FileSystem | Path.Path> =>
	Effect.withTracerTiming(cliRun(argv, cwd, node, load, meter), false)

/** The command line as runCli runs it, untimed. */
const cliRun = Effect.fn("runCli")(function* (
	argv: ReadonlyArray<string>,
	cwd: string,
	node: string,
	load: ConfigLoader,
	meter: PhaseMeter
): Effect.fn.Return<CliReport, never, FileSystem.FileSystem | Path.Path> {
	const exit = yield* Effect.exit(program(argv, cwd, node, load, meter))
	if (Exit.isSuccess(exit)) {
		const done: RanReport = {
			outcome: "ran",
			code: exit.value.code,
			stdout: exit.value.out,
			stderr: exit.value.err
		}
		return done
	}
	const failure = Cause.findError(exit.cause)
	if (Result.isSuccess(failure)) {
		return refusedReport(failure.success)
	}
	if (Cause.hasInterruptsOnly(exit.cause)) {
		return yield* Effect.interrupt
	}
	const died: DiedReport = {
		outcome: "died",
		code: exitCodes.failed,
		stdout: [],
		stderr: ["grizzle: internal error", Cause.pretty(exit.cause)]
	}
	return died
})
