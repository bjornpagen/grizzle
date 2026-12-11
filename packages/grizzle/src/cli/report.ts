import { Data, Effect } from "effect"
import type {
	ApplyReason,
	VacuumAnalyzeReason,
	DriftReason,
	MigrateError,
	ReindexReason,
	RetireReason,
	RolesReason,
	StageOf,
	UninstallReason
} from "#adapter/migrate/errors.ts"
import type { CliError } from "#cli/errors.ts"

/**
 * The exit statuses a command line's report carries: 0 when the command succeeded, 1 when it was refused or failed, 2
 * for a usage error. An interrupt (SIGINT) produces no report: the runtime exits 130.
 */
export const exitCodes = { ok: 0, failed: 1, usage: 2 } as const

/** A report's lines for stdout and stderr, as the bin writes them. */
interface ReportLines {
	readonly stdout: ReadonlyArray<string>
	readonly stderr: ReadonlyArray<string>
}

/** The command ran to its end: status 0 when it succeeded, 1 when it reported findings. */
export interface RanReport extends ReportLines {
	readonly outcome: "ran"
	readonly code: typeof exitCodes.ok | typeof exitCodes.failed
}

/** The command was refused, by `refusal`: status 2 for a usage error, 1 for any other refusal. */
export interface RefusedReport extends ReportLines {
	readonly outcome: "refused"
	readonly code: typeof exitCodes.failed | typeof exitCodes.usage
	readonly refusal: CliError | CommandRefused
}

/** The command died, reported as an internal error: status 1. */
export interface DiedReport extends ReportLines {
	readonly outcome: "died"
	readonly code: typeof exitCodes.failed
}

/** What one command line came to, as the bin writes it, by how it ended: its exit status and its lines. */
export type CliReport = RanReport | RefusedReport | DiedReport

/**
 * What the database holds after a refused `grizzle migrate`, as its report's outcome line says it: nothing run at all,
 * the files before the failed one (a rerun resumes), every folder with a catalog that differs, every folder with no
 * verdict, or every folder with the catalog the snapshot's (`applied`, its proofs unrecorded).
 */
export type MigrateOutcome = "nothingRan" | "resumes" | "drifted" | "noVerdict" | "applied"

/**
 * What the database holds after a refused `grizzle drift`, which applies nothing: nothing checked, a catalog that
 * differs, or no verdict.
 */
type DriftOutcome = "nothingChecked" | "drifted" | "noVerdict"

/** The outcome of each stage a reason of `grizzle migrate` stops at. */
const migrateOutcome: { readonly [S in StageOf<ApplyReason>]: MigrateOutcome } = {
	connect: "nothingRan",
	stack: "nothingRan",
	blocks: "nothingRan",
	advice: "nothingRan",
	wal: "nothingRan",
	owner: "nothingRan",
	input: "nothingRan",
	busy: "nothingRan",
	ledger: "nothingRan",
	edited: "nothingRan",
	order: "nothingRan",
	locks: "nothingRan",
	adopt: "nothingRan",
	credentials: "nothingRan",
	statement: "resumes",
	record: "resumes",
	commit: "resumes",
	signIn: "noVerdict",
	replication: "noVerdict",
	drift: "drifted",
	unchecked: "noVerdict",
	proofs: "applied",
	sizes: "applied",
	generations: "nothingRan",
	flights: "noVerdict"
}

/**
 * What the database holds after a refused `grizzle vacuum-analyze`, which writes no row: no table vacuumed, where it
 * never connected (`nothingVacuumed`), or the tables before the step it stopped at vacuumed and analyzed, none where it
 * stopped reading them (`partlyVacuumed`).
 */
type VacuumAnalyzeOutcome = "nothingVacuumed" | "partlyVacuumed"

/** The outcome of each stage a reason of `grizzle vacuum-analyze` stops at. */
const vacuumAnalyzeOutcome: { readonly [S in StageOf<VacuumAnalyzeReason>]: VacuumAnalyzeOutcome } =
	{
		connect: "nothingVacuumed",
		vacuumAnalyze: "partlyVacuumed"
	}

/**
 * What the database holds after a refused `grizzle reindex`, which writes no row: no index rebuilt, where it never
 * connected (`nothingReindexed`), or the indexes of the tables before the step it stopped at rebuilt, none where it
 * stopped reading them (`partlyReindexed`).
 */
type ReindexOutcome = "nothingReindexed" | "partlyReindexed"

/** The outcome of each stage a reason of `grizzle reindex` stops at. */
const reindexOutcome: { readonly [S in StageOf<ReindexReason>]: ReindexOutcome } = {
	connect: "nothingReindexed",
	reindex: "partlyReindexed"
}

/** The outcome of each stage a reason of `grizzle drift` stops at. */
const driftOutcome: { readonly [S in StageOf<DriftReason>]: DriftOutcome } = {
	connect: "nothingChecked",
	input: "nothingChecked",
	ledger: "nothingChecked",
	drift: "drifted",
	unchecked: "noVerdict"
}

/**
 * The outcome of each stage a reason of `grizzle roles` stops at: the cluster unchanged, since roles writes nothing.
 */
const rolesOutcome: { readonly [S in StageOf<RolesReason>]: "unchanged" } = {
	connect: "unchanged",
	uninstall: "unchanged"
}

/**
 * The outcome of each stage a reason of `grizzle uninstall` stops at: nothing dropped, its one transaction rolled back
 * whole.
 */
const uninstallOutcome: { readonly [S in StageOf<UninstallReason>]: "nothingDropped" } = {
	connect: "nothingDropped",
	busy: "nothingDropped",
	uninstall: "nothingDropped"
}

/** `grizzle migrate` stopped, for one of the reasons it can raise. */
export class MigrateStopped extends Data.TaggedError("MigrateStopped")<{
	readonly error: MigrateError<ApplyReason>
}> {
	/** What the database holds now, by the stage it stopped at. */
	get outcome(): MigrateOutcome {
		return migrateOutcome[this.error.stage]
	}

	override get message(): string {
		return `grizzle migrate: ${this.error.message}`
	}
}

/** `grizzle drift` stopped, for one of the reasons it can raise. */
export class DriftStopped extends Data.TaggedError("DriftStopped")<{
	readonly error: MigrateError<DriftReason>
}> {
	/** What the database holds now, by the stage it stopped at. */
	get outcome(): DriftOutcome {
		return driftOutcome[this.error.stage]
	}

	override get message(): string {
		return `grizzle drift: ${this.error.message}`
	}
}

/** `grizzle vacuum-analyze` stopped, for one of the reasons it can raise. */
export class VacuumAnalyzeStopped extends Data.TaggedError("VacuumAnalyzeStopped")<{
	readonly error: MigrateError<VacuumAnalyzeReason>
}> {
	/** What the database holds now, by the stage it stopped at. */
	get outcome(): VacuumAnalyzeOutcome {
		return vacuumAnalyzeOutcome[this.error.stage]
	}

	override get message(): string {
		return `grizzle vacuum-analyze: ${this.error.message}`
	}
}

/** `grizzle reindex` stopped, for one of the reasons it can raise. */
export class ReindexStopped extends Data.TaggedError("ReindexStopped")<{
	readonly error: MigrateError<ReindexReason>
}> {
	/** What the database holds now, by the stage it stopped at. */
	get outcome(): ReindexOutcome {
		return reindexOutcome[this.error.stage]
	}

	override get message(): string {
		return `grizzle reindex: ${this.error.message}`
	}
}

/** `grizzle roles` stopped, for one of the reasons it can raise. */
export class RolesStopped extends Data.TaggedError("RolesStopped")<{
	readonly error: MigrateError<RolesReason>
}> {
	/** What the cluster holds now, by the stage it stopped at. */
	get outcome(): "unchanged" {
		return rolesOutcome[this.error.stage]
	}

	override get message(): string {
		return `grizzle roles: ${this.error.message}`
	}
}

/** `grizzle uninstall` stopped, for one of the reasons it can raise. */
export class UninstallStopped extends Data.TaggedError("UninstallStopped")<{
	readonly error: MigrateError<UninstallReason>
}> {
	/** What the database holds now, by the stage it stopped at. */
	get outcome(): "nothingDropped" {
		return uninstallOutcome[this.error.stage]
	}

	override get message(): string {
		return `grizzle uninstall: ${this.error.message}`
	}
}

/**
 * The outcome of each stage a reason of `grizzle retire` stops at: nothing dropped where it stopped before its
 * transaction or that transaction rolled back; every schema before it retired where its check refused.
 */
const retireOutcome: {
	readonly [S in StageOf<RetireReason>]: "nothingDropped" | "partlyRetired"
} = {
	connect: "nothingDropped",
	busy: "nothingDropped",
	input: "nothingDropped",
	generations: "nothingDropped",
	retire: "nothingDropped",
	flights: "partlyRetired",
	drift: "partlyRetired"
}

/** `grizzle retire` stopped, for one of the reasons it can raise. */
export class RetireStopped extends Data.TaggedError("RetireStopped")<{
	readonly error: MigrateError<RetireReason>
}> {
	/** What the database holds now, by the stage it stopped at. */
	get outcome(): "nothingDropped" | "partlyRetired" {
		return retireOutcome[this.error.stage]
	}

	override get message(): string {
		return `grizzle retire: ${this.error.message}`
	}
}

/** Which connecting command stopped, each holding only the reasons its command can raise. */
export type CommandStop =
	| MigrateStopped
	| DriftStopped
	| VacuumAnalyzeStopped
	| ReindexStopped
	| RolesStopped
	| UninstallStopped
	| RetireStopped

/** A connecting command the database refused, by the command that stopped, which its report names. */
export class CommandRefused extends Data.TaggedError("CommandRefused")<{
	readonly reason: CommandStop
}> {
	override get message(): string {
		return this.reason.message
	}
}

/** The failure of a connecting command that stopped (`stop`). */
export const refused = (stop: CommandStop): Effect.Effect<never, CommandRefused> =>
	Effect.fail(new CommandRefused({ reason: stop }))

/**
 * A command that ran to its end: its exit status, 0 when it succeeded and 1 when it reported findings, and its report.
 */
export interface Ran {
	readonly kind: "ran"
	readonly code: typeof exitCodes.ok | typeof exitCodes.failed
	readonly out: ReadonlyArray<string>
	readonly err: ReadonlyArray<string>
}

export const ran = (
	code: Ran["code"],
	out: ReadonlyArray<string>,
	err: ReadonlyArray<string>
): Ran => ({
	kind: "ran",
	code,
	out,
	err
})
