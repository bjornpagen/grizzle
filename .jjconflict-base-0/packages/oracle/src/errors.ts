import { Data } from "effect"

/** A command of the oracle's own work ended with status other than 0: what ran, where, its status and its output's end. */
export class CommandFailed extends Data.TaggedError("CommandFailed")<{
	readonly command: string
	readonly cwd: string
	readonly status: number
	readonly tail: string
}> {
	override get message(): string {
		return `${this.command} (in ${this.cwd}) ended with status ${String(this.status)}:\n${this.tail}`
	}
}

/** A work, a database or a run came out other than the oracle lays it out: what it found. */
export class RunBroken extends Data.TaggedError("RunBroken")<{
	readonly detail: string
}> {
	override get message(): string {
		return this.detail
	}
}

/** The command line named no command the oracle has, or a corpus entry it does not hold. */
export class UsageRefused extends Data.TaggedError("UsageRefused")<{
	readonly detail: string
}> {
	override get message(): string {
		return `${this.detail}\n\n${usage}`
	}
}

/** A corpus entry whose inputs have not reached the oracle yet: what it waits for. */
export class EntryAwaiting extends Data.TaggedError("EntryAwaiting")<{
	readonly entry: string
	readonly awaiting: string
}> {
	override get message(): string {
		return `corpus entry ${this.entry} awaits ${this.awaiting}`
	}
}

type OracleReason = CommandFailed | RunBroken | UsageRefused | EntryAwaiting

/** Every way an oracle command fails, its case the reason. */
export class OracleError extends Data.TaggedError("OracleError")<{
	readonly reason: OracleReason
}> {
	override get message(): string {
		return this.reason.message
	}
}

/** The command line's usage. */
const usage = `Usage:
  oracle corpus
      every corpus entry and its source
  oracle checkout reference
  oracle checkout candidate <revision>
      lay out and install a side's grizzle checkout (the reference: main's frozen compiler at its pinned commit;
      the candidate: the commit <revision> names, HEAD for this checkout's)
  oracle tier1 <entry|all> <revision>
      byte-identical outputs of the reference's and the candidate's drafts, fresh and over each committed migration
      history, and grizzle check over each history
  oracle tier2 <entry|all> <revision>
      a PostgreSQL 19 cluster per side and configuration, each installed by its side: the entry's workload over each
      side's test host (answers, refusals, barrier schedules, contention, a rolling deploy, fault injection), then
      catalog, whole-database state digest, and each side's drift and plan over the other's database`
