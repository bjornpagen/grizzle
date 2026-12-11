/** What the property of closed-reverse.test.ts reads: its box and the installation of each case. */

import { boolean, element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { completeInstallOptions } from "#compiler/physical/complete.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { int4, natural } from "#compiler/public/fields.ts"
import { contained, mutable, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { installationsOf, rostersOf } from "#compiler/schema/own.ts"
import { succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { ownedInput } from "#test/support/policy.ts"

/** Child's fields, each a name the heading may list first, between or last. */
const childFields = ["n", "place", "k"] as const
type ChildField = (typeof childFields)[number]

/**
 * A case: Child's heading, an order of its fields, and whether a write changes Parent, which then stands open inside
 * the unit of its k.
 */
export interface ReverseCase {
	readonly heading: readonly [ChildField, ChildField, ChildField]
	readonly open: boolean
}

export type ReverseFeature = "a closed parent" | "an open parent"

/** Every order of Child's three fields. */
const headings: Arr.NonEmptyReadonlyArray<ReverseCase["heading"]> = [
	["n", "place", "k"],
	["n", "k", "place"],
	["place", "n", "k"],
	["place", "k", "n"],
	["k", "n", "place"],
	["k", "place", "n"]
]

/** Every heading, Parent open or closed. */
export const reverseGen: Gen<ReverseCase> = (source) => ({
	heading: source.draw(element(headings)),
	open: source.draw(boolean)
})

/** The situations a case reaches. */
export const featuresOf = (c: ReverseCase): ReadonlyArray<ReverseFeature> => [
	c.open ? "an open parent" : "a closed parent"
]

/** Child with its heading in the order `heading` lists its fields, keyed (k, place): an object literal's keys are its
 * heading, in their order. */
const childOf = (heading: ReverseCase["heading"]) => {
	const key = ["k", "place"] as const
	switch (Arr.join(heading, " ")) {
		case "n place k":
			return relation("Child", { n: natural, place: natural, k: int4 }, key)
		case "n k place":
			return relation("Child", { n: natural, k: int4, place: natural }, key)
		case "place n k":
			return relation("Child", { place: natural, n: natural, k: int4 }, key)
		case "place k n":
			return relation("Child", { place: natural, k: int4, n: natural }, key)
		case "k n place":
			return relation("Child", { k: int4, n: natural, place: natural }, key)
		default:
			return relation("Child", { k: int4, place: natural, n: natural }, key)
	}
}

/**
 * qti-pie's row-73 schema (TIMEBACK-PERF): Parent(k, n) keyed by k, and Child, its heading in the case's order, keyed
 * (k, place), each restating its parent's n, contained in Parent at (k, n); Parent closed, or open inside the unit of k.
 */
export const installationOf = (c: ReverseCase): Installation => {
	const Parent = relation("Parent", { k: int4, n: natural }, ["k"])
	const Child = childOf(c.heading)
	const base = schema(
		"key_first",
		[Parent, Child],
		[
			contained(on(Child, "k", "n"), on(Parent, "k", "n")),
			...(c.open ? [unit("Family", { k: int4 }, "keyed"), mutable(Parent)] : [])
		]
	)
	const owned = succeeded(ownedInput(base), "the schema")
	return succeeded(
		fixtureInstallation(
			owned,
			completeInstallOptions(
				owned,
				installationsOf(owned),
				[],
				[],
				firstCodebook(rostersOf(owned)),
				"pinned"
			)
		),
		"the schema compiles"
	)
}
