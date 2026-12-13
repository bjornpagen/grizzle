/**
 * @bjornpagen/grizzle/deploy, read as gDeploy: the commands over an application's committed migrations as Effects, for
 * a program that deploys without spawning the command line: migrate, drift, vacuumAnalyze, reindex, roles and uninstall, each over a
 * Deployment (its configuration's migrations directory, absolute, its rolePrefixBytes and its connection Effect) and the
 * one committed installation it acts on, named by its declared name or its PostgreSQL schema. `grizzle migrate`,
 * `drift`, `vacuum-analyze`, `reindex`, `roles` and `uninstall` run these over their configuration's deployment and render what they
 * return, so a program and the command line run one code path and are refused alike: CliError before the apply runner
 * (its `reason` a tagged class, CommittedFilesRefused holding the committed files' findings), MigrateError in it, typed
 * by the reasons its command can raise (its `stage` saying where it stopped, and so what the database holds). It loads
 * what those commands load and no more: no schema, no compiler.
 */
export {
	copyDatabase,
	type Deployment,
	type DeploymentError,
	type DriftReport,
	drift,
	dropDatabase,
	ensureDatabase,
	migrate,
	reindex,
	roles,
	uninstall,
	vacuumAnalyze
} from "#cli/migrate.ts"
export type { DroppedDatabase, EnsuredDatabase } from "#adapter/migrate/database.ts"
export type { SchemaApplyReport } from "#adapter/migrate/apply.ts"
export type { VacuumAnalyzeReport } from "#adapter/migrate/statistics.ts"
export type { ReindexReport } from "#adapter/migrate/reindex.ts"
export {
	type DatabaseLocale,
	DatabaseRefused,
	DatabaseUnfit,
	DatabaseUnread,
	MigrateError,
	OrphansRefused,
	OrphansUnadopted,
	ReindexFailed,
	type ReindexReason,
	VacuumAnalyzeFailed,
	type VacuumAnalyzeReason
} from "#adapter/migrate/errors.ts"
export type { UninstallReport } from "#adapter/migrate/uninstall.ts"
export { CliError, CommittedFilesRefused, SchemaChoiceRefused } from "#cli/errors.ts"
export { openLoad } from "#cli/load.ts"
export { loadMachine } from "#cli/machine.ts"
export {
	apply,
	type LoadDocuments,
	LoadDefect,
	LoadIngestDied,
	LoadFailed,
	LoadLost,
	type LoadApplyEnd,
	type LoadApplyReport,
	type LoadMachine,
	type LoadOutcome,
	LoadStale,
	type LoadSession,
	type LoadVerdict
} from "#adapter/load/run.ts"
export { LoadLocksShort } from "#adapter/load/size.ts"
export type { FactsOf, LoadBindRefusal } from "#adapter/load/bind.ts"
export { loadFile, type ServedLoad } from "#compiler/plan/load.ts"
