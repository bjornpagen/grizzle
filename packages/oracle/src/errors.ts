import { Data } from "effect"

/** A step of the oracle's own work exited other than 0: what ran, where, its status and its output's end. */
export class StepFailed extends Data.TaggedError("StepFailed")<{
	readonly step: string
	readonly cwd: string
	readonly status: number
	readonly tail: string
}> {
	override get message(): string {
		return `${this.step} (in ${this.cwd}) exited ${String(this.status)}:\n${this.tail}`
	}
}

/** A stage, a twin or a run came out other than the oracle lays it out: what it found. */
export class StageBroken extends Data.TaggedError("StageBroken")<{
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

type OracleReason = StepFailed | StageBroken | UsageRefused | EntryAwaiting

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
      every corpus entry, its source and its tiers
  oracle tree <reference|candidate>
      lay out and install the side's grizzle tree (the reference: main's frozen compiler at its pinned commit;
      the candidate: this checkout's HEAD commit)
  oracle tier1 <entry|all>
      byte-identical outputs of the reference's and the candidate's grizzle generate, fresh and over each
      committed migration history, and grizzle check over each history
  oracle tier2 <entry|all>
      twin PostgreSQL 19 clusters, one installed by each side: catalog, whole-database state digest and
      grizzle drift and plan of each side over the other's installation`
