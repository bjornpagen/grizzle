import { Data } from "effect"
import type { MigrateError } from "#adapter/migrate/errors.ts"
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

/** A command that connects, whose refusal by the database its report names. */
export type ConnectingCommand = "migrate" | "drift" | "roles" | "uninstall"

/** A connecting command the database refused, with the command that ran, which its report names. */
export class CommandRefused extends Data.TaggedError("CommandRefused")<{
	readonly command: ConnectingCommand
	readonly error: MigrateError
}> {}

/** A command's failure: a CLI refusal as it is, a connecting command's refusal with its command. */
export const refusedBy =
	(command: ConnectingCommand) =>
	(e: CliError | MigrateError): CliError | CommandRefused =>
		e._tag === "CliError" ? e : new CommandRefused({ command, error: e })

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
