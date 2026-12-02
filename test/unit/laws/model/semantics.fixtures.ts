/** What the properties of semantics.test.ts read: its spaces, models and helpers. */

import {
	aimed,
	type Aimed,
	array,
	constant,
	type Gen,
	int,
	map,
	oneOf
} from "@bjornpagen/testing/gen"
import { bigint } from "@bjornpagen/testing/values"

/** A closed relation over a roster: none, or one value of a bigint payload per handle that has a row. */
type Payload =
	| { readonly kind: "none" }
	| { readonly kind: "values"; readonly values: ReadonlyArray<bigint> }

/** A roster of one to three handles, alone or with a closed relation of its payload. */
export interface RosterSketch {
	readonly handles: number
	readonly payload: Payload
}

const payloadGen: Gen<Payload> = oneOf([
	constant<Payload>({ kind: "none" }),
	map(array(bigint(-5n, 5n), { min: 3, max: 3 }), (values): Payload => ({ kind: "values", values }))
])

const rosterGen: Gen<RosterSketch> = (source) => ({
	handles: source.draw(int(1, 3)),
	payload: source.draw(payloadGen)
})

/** What a schema of rosters holds. */
export const semanticsSituations = ["no relation", "a roster alone", "a closed relation"] as const

export type SemanticsFeature = (typeof semanticsSituations)[number]

/** Drawn rosters after `first`, at most three in all. */
const after =
	(first: Payload): Gen<ReadonlyArray<RosterSketch>> =>
	(source) => [
		{ handles: source.draw(int(1, 3)), payload: first },
		...source.draw(array(rosterGen, { min: 0, max: 2 }))
	]

/** Rosters that reach `feature` on every draw: none, or a first roster alone or with its closed relation. */
const aimOf = (feature: SemanticsFeature): Gen<ReadonlyArray<RosterSketch>> => {
	switch (feature) {
		case "no relation":
			return constant<ReadonlyArray<RosterSketch>>([])
		case "a roster alone":
			return after({ kind: "none" })
		case "a closed relation":
			return after({ kind: "values", values: [1n, 2n, 3n] })
	}
}

/**
 * The property's space: zero to three rosters, and a steered case whose turn aims at a pending situation drawn at it
 * (aimOf), so the steered phase reaches every situation in at most as many cases as there are.
 */
export const rostersSpace: Aimed<ReadonlyArray<RosterSketch>, SemanticsFeature> = aimed(
	array(rosterGen, { min: 0, max: 3 }),
	{
		"no relation": aimOf("no relation"),
		"a roster alone": aimOf("a roster alone"),
		"a closed relation": aimOf("a closed relation")
	}
)
