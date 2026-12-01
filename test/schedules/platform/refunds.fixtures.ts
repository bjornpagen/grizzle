/** What the properties of refunds.test.ts read: its spaces, models and helpers. */

import { defined } from "@bjornpagen/testing/assert"
import { array, type Gen, int, shuffled, weighted } from "@bjornpagen/testing/gen"
import { keep, type Swarm, swarm } from "@bjornpagen/testing/swarm"
import { Array as Arr } from "effect"
import {
	amountOf,
	beforeOf,
	committedOf,
	type ExplainedRun,
	explainedIds,
	type Race,
	type RaceFeature,
	raceTxns,
	ranOf,
	type WriterChoice,
	writersGen
} from "#test/schedules/platform/support.ts"
import * as W from "#test/schedules/platform/world.ts"
import { rowsIn } from "#test/support/platform/laws.ts"

/** What this suite's own specification reaches, beside the races every suite notes: its planted situations. */
type Planted =
	| "a refund of an unpaid invoice refused"
	| "a refund one micro over what is left refused"
	| "a settlement refused by refunds"
	| "a settlement unchanged after another settled it"
	| "refunds summing to the invoice exactly"

const opFeatures = ["open", "void", "prior refund", "dispute"] as const

type OpFeature = (typeof opFeatures)[number]

export interface RefundSketch {
	/** Each refund's amount, 1 to maxRefund micro-dollars. */
	readonly refunds: ReadonlyArray<number>
	/**
	 * The invoice's amount: what was refunded before plus 1 and this, below the refunds' total less one, so the
	 * refunds together exceed what is left; but one sketch in four, exactly what a proper subset of the refunds sums to,
	 * and one in four, one micro less than two or more of the refunds together, so the last of them recorded can be one
	 * micro over what is left.
	 */
	readonly amount: number
	/** What was refunded before the race when the swarm keeps a prior refund, 1 to maxPrior. */
	readonly prior: number
	readonly ops: Swarm<OpFeature>
	readonly writers: ReadonlyArray<WriterChoice>
}

const maxRefund = 60

const maxPrior = 30

/**
 * A sketch's refunds and the amount past the prior refund the invoice leaves: anything that keeps one refund over; or,
 * one sketch in four, exactly what a proper subset of the refunds sums to, so the refunds that commit can meet the
 * invoice to the micro; or, one sketch in four, one micro less than two or more of the refunds together, so the last of
 * them recorded is one micro over what the others left.
 */
export const refundSketchGen: Gen<RefundSketch> = (source) => {
	const refunds = source.draw(array(int(1, maxRefund), { min: 2, max: 3 }))
	const total = Arr.reduce(refunds, 0, (a, b) => a + b)
	/** What a drawn set of `min` to `max` of the refunds sums to, less `less`. */
	const setSum =
		(min: number, max: number, less: number): Gen<number> =>
		(inner) =>
			Arr.reduce(inner.draw(shuffled(refunds, { min, max })), 0, (a, b) => a + b) - less
	return {
		refunds,
		amount: source.draw(
			weighted([
				[2, int(0, total - 2)],
				[1, setSum(1, refunds.length - 1, 1)],
				[1, setSum(2, refunds.length, 2)]
			])
		),
		prior: source.draw(int(1, maxPrior)),
		ops: source.draw(swarm(opFeatures)),
		writers: source.draw(writersGen)
	}
}

export const resolveRefunds =
	(k: RefundSketch): Gen<Race<Planted>> =>
	(source) => {
		const on = (feature: OpFeature): boolean => source.draw(keep(k.ops, feature))
		const refunds = Arr.map(k.refunds, (r) => BigInt(r))
		const open = on("open")
		const prior = !open && on("prior refund") ? BigInt(k.prior) : 0n
		const amount = prior + 1n + BigInt(k.amount)
		const base = W.invoiced(W.world(1_000_000_000n), amount, open ? "open" : "paid")
		const initial = prior === 0n ? base : { ...base, Refund: [W.refundOf(0, prior)] }
		const settlements = open
			? [W.payWrite(amount), ...(on("void") ? [W.voidWrite(amount)] : [])]
			: on("dispute")
				? [W.disputeWrite(amount)]
				: []
		const writes = [
			...settlements,
			...Arr.map(refunds, (r, i) => W.refundWrite(W.refundOf(i + 1, r), `refund ${i + 1} of ${r}`))
		]
		const refundAt = (id: number) =>
			id < settlements.length ? undefined : refunds[id - settlements.length]
		return {
			initial,
			txns: raceTxns(k.writers, writes),
			judge: (e) => judgeRefunds(e, refundAt)
		}
	}

/** What the explained order reached; every outcome the laws decide, the oracle has explained. */
const judgeRefunds = (
	e: ExplainedRun,
	refundAt: (id: number) => bigint | undefined
): {
	readonly departure: string | undefined
	readonly reached: ReadonlyArray<RaceFeature<Planted>>
} => {
	const reached: Array<RaceFeature<Planted>> = []
	const committed = committedOf(e)
	const charged = amountOf(defined(rowsIn(committed, "Invoice")[0], "the invoice"), "amount")
	if (W.refundedIn(committed) === charged) {
		reached.push("planted: refunds summing to the invoice exactly")
	}
	for (const id of explainedIds(e)) {
		const observed = ranOf(e, id).observed
		const before = beforeOf(e, id)
		const refund = refundAt(id)
		if (refund === undefined && observed.kind === "unchanged") {
			reached.push("planted: a settlement unchanged after another settled it")
		}
		if (refund === undefined && observed.kind === "refused" && W.refundedIn(before) > 0n) {
			reached.push("planted: a settlement refused by refunds")
		}
		if (refund === undefined) {
			continue
		}
		if (observed.kind !== "refused") {
			continue
		}
		if (W.invoiceStateIn(before) !== "paid") {
			reached.push("planted: a refund of an unpaid invoice refused")
		} else if (W.refundedIn(before) + refund === charged + 1n) {
			reached.push("planted: a refund one micro over what is left refused")
		}
	}
	return { departure: undefined, reached }
}
