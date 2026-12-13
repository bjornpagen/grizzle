/**
 * How a load's documents are cut into applies (`cut`), so no caller chooses a count of documents: each apply is the
 * longest run of the next documents whose bytes its login's SLA carries at the pace the session's own applies were
 * measured at (`Pace`); the first apply of a session, measured at no pace yet, is one document. Where two documents of
 * a run write one key of a mutable or upkeep unit, the apply itself ends before the later one, server-side, and commits
 * the documents before it (the load program's `cut`), so the packer cuts by bytes alone.
 *
 * An apply holds every written unit's own lock for its whole transaction (write/borrow/apply.ts), so the lock table
 * bounds no count of documents: its entries are its program's, a constant the load program states, which a session
 * holds against the server's max_locks_per_transaction once, at its open (`locksFit`). Nor does a judge's delta bound
 * it, since no judge runs inside an apply: its set checks read the apply's touched keys from their stages. What is left
 * to bound an apply is time: it must end within its login's SLA, as PostgreSQL's transaction_timeout ends one that does
 * not (engine core/sla.ts).
 *
 * The pace is the bytes a millisecond of an apply's round trip carried, its bytes over the time from its first byte
 * sent to its COMMIT answered, so the wire's time is measured with the server's and no rate of either is declared.
 * Model an apply of b bytes as taking F + c·b, F what any apply costs and c each byte's: the next apply's bytes, the
 * SLA's share of one pass times the last pace, are b' = (sla / applyPasses) · b / (F + c·b), whose fixed point is the b at
 * which an apply's passes take the whole SLA, F + c·b = sla / applyPasses, and which it reaches from below without passing
 * it, each step's b' greater than its b while F + c·b is under the share. So the pace converges on the largest apply
 * its SLA carries in as many applies as F's share of the first takes to amortize, with no growth factor and no number
 * of the code's. An apply abandoned at its deadline measured at least its SLA, so the next carries at most a share of
 * the bytes it held.
 *
 * An apply runs its strata at most twice in its one transaction (`applyPasses`). A run of one document is the least
 * apply, cut whatever its bytes; one whose single document its SLA cannot carry is abandoned at its deadline as any
 * call is.
 */
import { Data } from "effect"

/**
 * What the session's applies were measured at so far: `unmeasured`, no apply has ended, so the next is one document;
 * or `paced`, the bytes per millisecond of the last apply's round trip, its bytes over its time, which sizes the next.
 */
export type Pace =
	| { readonly kind: "unmeasured" }
	| { readonly kind: "paced"; readonly bytesPerMilli: number }

/** No apply measured yet. */
export const unmeasured: Pace = Object.freeze({ kind: "unmeasured" })

/**
 * An apply as it ended: its bytes, every byte its stages' COPY data and its statements sent, and its round trip in
 * nanoseconds, from its first byte sent to its COMMIT answered, or to its deadline where it was abandoned there.
 */
export interface ApplyMeasure {
	readonly bytes: number
	readonly nanos: bigint
}

const nanosPerMilli = 1_000_000

/**
 * The pace an apply measured: its bytes over its round trip's milliseconds. An apply ends at least one nanosecond after
 * its first byte, so no pace divides by zero; one of no bytes is no apply.
 */
export const paceOf = (m: ApplyMeasure): Pace =>
	Object.freeze({
		kind: "paced",
		bytesPerMilli: m.bytes / (Number(m.nanos > 0n ? m.nanos : 1n) / nanosPerMilli)
	})

/**
 * The most times one apply runs its strata in its transaction: its first pass, every statement after a savepoint and
 * its checks; and, where the checks answer a least refused document d, a second, back at the savepoint, that writes
 * the documents before d alone, unchecked, each having passed against its prefix in the first, and commits them. The
 * documents after d are the next apply's, so a refusal they meet in turn is that apply's, never a third pass of this.
 *
 * @limitKind derived
 * @owner the load apply's protocol (engine load/types.ts ApplyOutcome `refused`)
 * @unit passes of an apply's strata
 * @scope one apply's transaction
 * @derivation 1 checked pass + 1 unchecked rewrite of the refused document's prefix; no apply iterates
 */
export const applyPasses = 2

/** What an apply's time is held to: its login's SLA in nanoseconds, the one bound of any call of it. */
export interface ApplyBudget {
	readonly slaNanos: bigint
}

/**
 * The most bytes one apply carries, whatever its pace: an apply's stages hold its documents' bytes, of which the keys its
 * checks gather into one jsonb value per statement (engine load/checks.ts, the credit map of the apply's twin keys) are
 * a part, and a jsonb value holds at most 268,435,455 bytes (PostgreSQL 19 src/include/utils/jsonb.h JENTRY_OFFLENMASK,
 * 2^28 - 1), so the apply's bytes times the most a byte of a key's text spells in JSON, 6 (`\u00XX`, a control
 * character's escape), stay within it: 268,435,455 / 6, 44,739,242 bytes. A run of documents is cut there whatever
 * the SLA carries, so no apply's keys can pass jsonb's bound, however fast its server.
 *
 * @limitKind derived
 * @owner PostgreSQL 19.0 (jsonb's JENTRY_OFFLENMASK) and JSON's escape of a control character
 * @unit bytes of an apply's documents
 * @scope one apply (`cut`)
 * @derivation floor((2^28 - 1) / 6)
 * @source https://github.com/postgres/postgres/blob/REL_19_0/src/include/utils/jsonb.h
 */
export const applyMostBytes = Math.floor((2 ** 28 - 1) / 6)

/**
 * The bytes the next apply may carry: none to state where the session is unmeasured (`one`, a single document), else
 * the SLA's share of one pass (`applyPasses`) in milliseconds times the last pace, at most `applyMostBytes`.
 */
export type ApplyBytes =
	| { readonly kind: "one" }
	| { readonly kind: "bytes"; readonly bytes: number }

export const applyBytes = (budget: ApplyBudget, pace: Pace): ApplyBytes => {
	switch (pace.kind) {
		case "unmeasured":
			return { kind: "one" }
		case "paced":
			return {
				kind: "bytes",
				bytes: Math.min(
					applyMostBytes,
					Math.floor((Number(budget.slaNanos) / nanosPerMilli / applyPasses) * pace.bytesPerMilli)
				)
			}
	}
}

/**
 * How many of the next documents, `sizes` their bytes in order, as their apply sends them, the next apply takes: the
 * longest run whose bytes are within `bytes`, and at least the first, so a load always moves; one where `bytes` is
 * `one`. `sizes` is read only as far as the cut and one past it, so a caller sizes no document beyond.
 */
export const cut = (bytes: ApplyBytes, sizes: Iterable<number>): number => {
	let taken = 0
	let sum = 0
	for (const size of sizes) {
		if (taken > 0 && (bytes.kind === "one" || sum + size > bytes.bytes)) {
			return taken
		}
		sum += size
		taken += 1
	}
	return taken
}

/**
 * A load program whose apply holds more entries of the lock table than its server's max_locks_per_transaction lets one
 * transaction hold, refused at the session's open, before any apply: `entries`, what the program states its apply holds
 * (its written and read units' own locks, its relations' and their indexes' locks, its transaction's own), and
 * `maxLocksPerTransaction`, the server's, read once per session.
 */
export class LoadLocksShort extends Data.TaggedError("LoadLocksShort")<{
	readonly program: string
	readonly entries: number
	readonly maxLocksPerTransaction: number
}> {
	override get message(): string {
		return `the load program ${this.program}'s apply holds ${this.entries} entries of the server's lock table in one transaction, past its max_locks_per_transaction ${this.maxLocksPerTransaction}: set max_locks_per_transaction to ${this.entries} or more (a server restart), then open the load again; nothing ran`
	}
}

/** Whether a load program's apply of `entries` fits a server of `maxLocksPerTransaction`, else its refusal. */
export const locksFit = (
	program: string,
	entries: number,
	maxLocksPerTransaction: number
): { readonly kind: "fits" } | { readonly kind: "short"; readonly refusal: LoadLocksShort } =>
	entries <= maxLocksPerTransaction
		? { kind: "fits" }
		: { kind: "short", refusal: new LoadLocksShort({ program, entries, maxLocksPerTransaction }) }
