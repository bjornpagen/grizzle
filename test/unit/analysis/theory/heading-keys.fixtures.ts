/** What the property of heading-keys.test.ts reads: its box, each case's schema and the key laws its theory states. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { derived, key, on, relation, schema, select } from "#compiler/public/schema.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile } from "#test/support/compile.ts"

/**
 * Start's definition: one arm over Own, two arms each delivering its own `at`, or two arms renaming their columns to
 * `at`, Own's `epoch` and Carried's `start`, as metis's RecordingStart does.
 */
export type Arms = "one arm" | "two arms naming at" | "two arms renaming to at"

/** The key's terms: Start's whole heading in its order or another, or `number` alone, narrower. */
export type Terms = "number, generation, at" | "at, number, generation" | "number"

/** A case: Start's definition, the key's terms, and whether the key reads Start's facts whose `at` is not 0. */
export interface HeadingCase {
	readonly arms: Arms
	readonly terms: Terms
	readonly selected: boolean
}

export const headingGen: Gen<HeadingCase> = (s) => ({
	arms: s.draw(element<Arms>(["one arm", "two arms naming at", "two arms renaming to at"])),
	terms: s.draw(element<Terms>(["number, generation, at", "at, number, generation", "number"])),
	selected: s.draw(element([false, true]))
})

export type HeadingFeature =
	| "a whole heading in its order"
	| "a whole heading in another order"
	| "a whole heading over renamed arms"
	| "a whole heading over a selection"
	| "a narrower key"

const Own = relation("Own", { id: int4, number: int4, generation: int4, epoch: int4, at: int4 }, [
	"id"
])
const Carried = relation(
	"Carried",
	{ id: int4, number: int4, generation: int4, start: int4, at: int4 },
	["id"]
)
const Base = schema("HeadingKeysBase", [Own, Carried], [])

/** Own's facts at their own `at`. */
const ownAt = query(Base).rule((r) => {
	const { number, generation, at } = v(Own, "own")
	return r.match(Own, { number, generation, at }).find({ number, generation, at })
})

/** Start of the case's arms, its heading (number, generation, at). */
const startOf = (arms: Arms) => {
	switch (arms) {
		case "one arm":
			return derived("Start", ownAt)
		case "two arms naming at":
			return derived(
				"Start",
				ownAt.rule((r) => {
					const { number, generation, at } = v(Carried, "carried")
					return r.match(Carried, { number, generation, at }).find({ number, generation, at })
				})
			)
		case "two arms renaming to at":
			return derived(
				"Start",
				query(Base)
					.rule((r) => {
						const { number, generation, epoch } = v(Own, "own")
						return r
							.match(Own, { number, generation, epoch })
							.find({ number, generation, at: epoch })
					})
					.rule((r) => {
						const { number, generation, start } = v(Carried, "carried")
						return r
							.match(Carried, { number, generation, start })
							.find({ number, generation, at: start })
					})
			)
	}
}

/** Start of the case's arms and the case's key over it. */
const schemaOf = (c: HeadingCase) => {
	const Start = startOf(c.arms)
	const side = c.selected ? select(Start, (x) => x.not(x.eq(x.at, 0))) : Start
	const stated = (() => {
		switch (c.terms) {
			case "number, generation, at":
				return key(on(side, "number", "generation", "at"))
			case "at, number, generation":
				return key(on(side, "at", "number", "generation"))
			case "number":
				return key(on(side, "number"))
		}
	})()
	return schema.extend([Base], "HeadingKeys", [Start], [stated])
}

/** The number of laws the case's key statement states, as its compiled theory holds them. */
export const keyLawsOf = (c: HeadingCase): number => {
	const artifacts = succeeded(testArtifacts(schemaOf(c), testCompile), "the schema compiles")
	return Arr.filter(artifacts.laws.theory.laws, (law) => law.source.kind === "key").length
}

/**
 * Whether the case's key names Start's whole heading, the second implementation the ownership's (schema/own.ts
 * OwnedKeyLaw `heading`) is held to, from the terms alone: its facts are a set, so a key over every one of their
 * fields, in any order and over any selection of them, holds of every database, and only `number` alone states
 * anything.
 */
export const wholeHeading = (c: HeadingCase): boolean => c.terms !== "number"
