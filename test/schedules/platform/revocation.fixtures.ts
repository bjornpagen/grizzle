/** What the properties of revocation.test.ts read: its spaces, models and helpers. */

import { type Reached } from "@bjornpagen/testing/features"
import { array, element, type Gen, int, constant } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import {
	beforeOf,
	committedOf,
	type ExplainedRun,
	explainedIds,
	type Race,
	type RaceFeature,
	raceTxns,
	ranOf,
	type Writers,
	writersGen
} from "#test/schedules/platform/support.ts"
import * as W from "#test/schedules/platform/world.ts"
import { FAR, JAN } from "#test/support/platform/generate.ts"
import { rowsIn } from "#test/support/platform/laws.ts"
import { platformRange } from "#test/support/platform/model.ts"

/** What this suite's own specification reaches, beside the races every suite notes: its planted situations. */
type Planted =
	| "a request after the revocation refused"
	| "a request ending at the revocation recorded"
	| "the revocation refused by later usage"

/** The revocation's instant, an hour into the month. */
const revokedAt = JAN + 3600n

/** Where a request's half-minute window lies against the revocation's instant. */
const placements = ["before", "ending at", "across", "starting at", "after"] as const

type Placement = (typeof placements)[number]

const windowOf = (where: Placement) => {
	switch (where) {
		case "before":
			return platformRange(revokedAt - 100n, revokedAt - 70n)
		case "ending at":
			return platformRange(revokedAt - 30n, revokedAt)
		case "across":
			return platformRange(revokedAt - 15n, revokedAt + 15n)
		case "starting at":
			return platformRange(revokedAt, revokedAt + 30n)
		case "after":
			return platformRange(revokedAt + 70n, revokedAt + 100n)
	}
}

export interface RevokeSketch {
	/** Per request: where its window lies, and its charge, 1 to maxCharge. */
	readonly requests: ReadonlyArray<{ readonly where: Placement; readonly charge: number }>
	readonly writers: Writers
}

const maxCharge = 20

export const revokeSketchGen: Gen<RevokeSketch> = (source) => ({
	requests: source.draw(
		array(
			(request) => ({
				where: request.draw(element(placements)),
				charge: request.draw(int(1, maxCharge))
			}),
			{ min: 1, max: 4 }
		)
	),
	writers: source.draw(writersGen)
})

/** A revocation race: its sketch has no swarm to thin, so its resolution draws nothing. */
export const resolveRevoke =
	(k: RevokeSketch): Gen<Race<Planted>> =>
	() => {
		const initial = W.world(1_000_000_000n)
		const requests = Arr.map(k.requests, (q, i) => ({
			where: q.where,
			record: W.recordOf(initial, new Map(), W.request(i + 1, windowOf(q.where), BigInt(q.charge)))
		}))
		/**
		 * The revocation, none where the race's writers are direct: it deletes the key's active range a direct request's
		 * event lies in (usageWhileActive) and inserts the cut range, so the request's foreign key check, waiting on the
		 * deleted row, finds neither it nor the cut its snapshot predates, and grizzle promises nothing between two direct
		 * writers. A served revocation and a served request are ordered by their borrows of the key's unit.
		 */
		const revocations =
			k.writers.kind === "direct" ? [] : [W.revokeWrite(revokedAt, platformRange(JAN, FAR))]
		const writes = [
			...revocations,
			...Arr.map(requests, (q, i) =>
				W.usageWrite("usage", q.record, `request ${i + 1} ${q.where} the revocation`)
			)
		]
		return {
			initial,
			txns: raceTxns(k.writers, writes),
			judge: (e) =>
				judgeRevoke(e, (id) =>
					id < revocations.length ? undefined : requests[id - revocations.length]
				)
		}
	}

/** What the explained order reached; every outcome the laws decide, the oracle has explained. */
const judgeRevoke = (
	e: ExplainedRun,
	requestAt: (id: number) => { readonly where: Placement } | undefined
): {
	readonly departure: string | undefined
	readonly reached: ReadonlyArray<RaceFeature<Planted>>
} => {
	const reached: Array<RaceFeature<Planted>> = []
	const revoked = rowsIn(committedOf(e), "Revocation").length > 0
	for (const id of explainedIds(e)) {
		const observed = ranOf(e, id).observed
		const q = requestAt(id)
		if (q === undefined && observed.kind === "refused") {
			reached.push("planted: the revocation refused by later usage")
		}
		if (q === undefined) {
			continue
		}
		const revokedBefore = rowsIn(beforeOf(e, id), "Revocation").length > 0
		if (observed.kind === "accepted" && q.where === "ending at" && revoked) {
			reached.push("planted: a request ending at the revocation recorded")
		}
		if (observed.kind === "refused" && revokedBefore) {
			reached.push("planted: a request after the revocation refused")
		}
	}
	return { departure: undefined, reached }
}

/**
 * The cases the search kept by value, which reached their situations on every run: each is the aim of the situations
 * it reaches (aimed), so a case whose turn aims at one draws it. None ever caught a bug (git log -S on the module).
 */
const revocationCases: ReadonlyArray<{
	readonly why: string
	readonly value: RevokeSketch
	readonly reaches: ReadonlyArray<RaceFeature<Planted>>
}> = [
	{
		why: "the revocation after a request recorded before its cut: the key's active range is replaced by the cut range, which still covers the request, so the PERIOD reference into it is checked at COMMIT, not between the deletion and the insertion",
		value: {
			requests: [{ where: "before", charge: 1 }],
			writers: { kind: "grizzle" }
		},
		reaches: ["write: revoke", "write: usage", "every interleaving"]
	}
]

/** The property's aims (revocation): each kept case's value at every situation it reaches. */
export const revocationAims: ReadonlyArray<
	readonly [Reached<RaceFeature<Planted>>, Gen<RevokeSketch>]
> = Arr.flatMap(revocationCases, (c) =>
	Arr.map(c.reaches, (situation) => [situation, constant(c.value)] as const)
)
