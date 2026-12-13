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
 * The most bytes one jsonb value holds: an apply's checks gather the keys its documents write into one jsonb per
 * statement (engine load/checks.ts, the credit map of its twin keys), each document's share of it its map bytes
 * (DocumentSize `mapBytes`, ingest's count of the entries it adds), so the documents of one apply hold at most this many
 * map bytes between them, and no statement's map can pass jsonb's bound.
 *
 * @limitKind published
 * @owner PostgreSQL 19.0 (jsonb's JENTRY_OFFLENMASK)
 * @unit bytes of one jsonb value
 * @scope the map bytes of one apply's documents (`cut`)
 * @constraint 2^28 - 1
 * @source https://github.com/postgres/postgres/blob/REL_19_0/src/include/utils/jsonb.h
 */
export const jsonbMostBytes = 2 ** 28 - 1

/**
 * The bytes the next apply may carry: none to state where the session is unmeasured (`one`, a single document), else
 * the SLA's share of one pass (`applyPasses`) in milliseconds times the last pace.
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
				bytes: Math.floor(
					(Number(budget.slaNanos) / nanosPerMilli / applyPasses) * pace.bytesPerMilli
				)
			}
	}
}

/**
 * A document as an apply cuts by it: `bytes`, what its apply sends of it, and `mapBytes`, its share of the jsonb its
 * apply's checks gather its keys into (ingest's exact count; a document whose own share passes `jsonbMostBytes` is
 * refused at ingest, so every document here holds at most that).
 */
export interface DocumentSize {
	readonly bytes: number
	readonly mapBytes: number
}

/**
 * How many of the next documents, `sizes` in order, the next apply takes: the longest run whose bytes are within
 * `bytes` and whose map bytes are within `jsonbMostBytes`, and at least the first, so a load always moves; one where
 * `bytes` is `one`. `sizes` is read only as far as the cut and one past it, so a caller sizes no document beyond. So no
 * apply's checks gather a jsonb past its bound, whatever its SLA and pace.
 */
export const cut = (bytes: ApplyBytes, sizes: Iterable<DocumentSize>): number => {
	let taken = 0
	let sum = 0
	let mapSum = 0
	for (const size of sizes) {
		if (
			taken > 0 &&
			(bytes.kind === "one" ||
				sum + size.bytes > bytes.bytes ||
				mapSum + size.mapBytes > jsonbMostBytes)
		) {
			return taken
		}
		sum += size.bytes
		mapSum += size.mapBytes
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
