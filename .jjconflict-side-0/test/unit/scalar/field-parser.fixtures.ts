/** What the properties of field-parser.test.ts read: its roster, its domains and the fields its key box parses into. */

import { domain, int8, range, variant } from "#compiler/public/fields.ts"
import { closed } from "#compiler/public/schema.ts"

/** The variants' roster: one handle. */
export const Shape = closed.ordered("Shape", ["p"] as const)

const centsKey = Symbol("Cents")
/** A consumer's domain over int8. */
const Cents = domain(centsKey, "Cents", int8)
const outerKey = Symbol("Outer")
/** A consumer's domain over Cents. */
const Outer = domain(outerKey, "Outer", Cents)

/** The keys a parse is handed, none to three of them: the two keys in turn. */
export const handed = [centsKey, outerKey, centsKey] as const

/** How a field of the key box holds its domain: itself, as a range's endpoint, as a variant arm's field, or beside Cents. */
export const holdings = [
	"itself",
	"a range's endpoint",
	"an arm's field",
	"an arm's field beside Cents"
] as const

export type Holding = (typeof holdings)[number]

/**
 * A field of the key box: the domain it holds, Cents or Outer over it, held as `holding` states, and how many
 * consumers' domains it holds, as its construction states them.
 */
export interface KeyedField {
	readonly holding: Holding
	readonly field: unknown
	readonly held: number
}

/** The field holding Cents, or Outer where `outer`, as `holding` states. */
export const keyedField = (holding: Holding, outer: boolean): KeyedField => {
	const held = outer ? Outer : Cents
	const count = outer ? 2 : 1
	switch (holding) {
		case "itself":
			return { holding, field: held, held: count }
		case "a range's endpoint":
			return { holding, field: range(held), held: count }
		case "an arm's field":
			return { holding, field: variant("Priced", Shape, { p: { price: held } }), held: count }
		case "an arm's field beside Cents":
			return {
				holding,
				field: variant("Layered", Shape, { p: { price: Cents, other: held } }),
				held: count
			}
	}
}
