/**
 * The declarations law-places.test.ts exhausts: a law's catalog entry given at a domain wherever a relation's field
 * holds it, and at a unit before or after its seal.
 */

import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Option } from "effect"
import { domain, int4, int8, range, variant } from "#compiler/public/fields.ts"
import { closed, law, relation, schema, sealed, unit } from "#compiler/public/schema.ts"
import { levelOf } from "#compiler/schema/level.ts"
import type { AnyVariant } from "#compiler/types/fields/field.ts"
import type { AnySchema } from "#compiler/types/schema/schema.ts"
import type { Statement } from "#compiler/types/schema/statements.ts"

/** Where a law's entry is given: at a domain a field holds at each depth, or at a unit before or after its seal. */
export type LawPlace =
	| "a field's domain"
	| "another domain's base"
	| "a range's endpoint"
	| "a variant's arm's field"
	| "an open unit"
	| "a unit sealed after its entry"
	| "a unit sealed before its entry"

const placeGen: Gen<LawPlace> = element([
	"a field's domain",
	"another domain's base",
	"a range's endpoint",
	"a variant's arm's field",
	"an open unit",
	"a unit sealed after its entry",
	"a unit sealed before its entry"
] as const)

export const lawPlaces = finite(placeGen)

/** The entry every case gives. */
export const placedEntry = { name: "placed_law", source: "law-places" } as const

const tickKey = Symbol("Tick")
const outerKey = Symbol("Outer")

/** What a place's schema declares: the domain Tick, or the unit Learner, the entry given where the place says. */
type Placed =
	| { readonly kind: "domain"; readonly schema: AnySchema }
	| { readonly kind: "unit"; readonly schema: AnySchema }

/** The schema of a place, built fresh. */
export const placedOf = (place: LawPlace): Placed => {
	const Tick = law(placedEntry, domain(tickKey, "Tick", int8, undefined, undefined))
	const Side = closed.unordered("Side", ["least", "most"])
	const held = (
		fields: Parameters<typeof relation>[1],
		variants: ReadonlyArray<AnyVariant>
	): Placed => ({
		kind: "domain",
		schema: schema(
			"LawPlaces",
			[Side, ...variants, relation("Held", { id: int4, ...fields }, ["id"])],
			[]
		)
	})
	const learner = unit("Learner", { child: int4 })
	const units = (statement: Statement): Placed => ({
		kind: "unit",
		schema: schema(
			"LawPlaces",
			[relation("Work", { child: int4, n: int4 }, ["child", "n"])],
			[statement]
		)
	})
	switch (place) {
		case "a field's domain":
			return held({ tick: Tick }, [])
		case "another domain's base":
			return held({ tick: domain(outerKey, "Outer", Tick, undefined, undefined) }, [])
		case "a range's endpoint":
			return held({ period: range(Tick, undefined) }, [])
		case "a variant's arm's field": {
			const Mark = variant("Mark", Side, { least: { tick: Tick }, most: {} })
			return held({ mark: Mark }, [Mark])
		}
		case "an open unit":
			return units(law(placedEntry, learner))
		case "a unit sealed after its entry":
			return units(sealed(law(placedEntry, learner)))
		case "a unit sealed before its entry":
			return units(law(placedEntry, sealed(learner)))
	}
}

/** The entry the content of `s`'s level holds for the unit Learner's statement: none where it holds no unit. */
export const unitEntryOf = (s: AnySchema): unknown => {
	const level = levelOf(s)
	return level?.kind === "schema"
		? Option.getOrUndefined(Arr.findFirst(level.content.canonical, (c) => c.form.kind === "unit"))
				?.entry
		: undefined
}
