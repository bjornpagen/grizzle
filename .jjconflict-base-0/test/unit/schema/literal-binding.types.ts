/**
 * Host literals in an atom's bindings, held by the type checker: an attribute binds a host value of its type's literals,
 * a bool `true`, an integer `3n`, an enumerated type's value by its name; each `@ts-expect-error` states a binding tsc
 * must refuse (an unused directive is itself an error, so a check that loosens fails the typecheck).
 */

import * as g from "@bjornpagen/grizzle-schema"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
const Interaction = g.enumeration("Interaction", ["qti-extended-text-interaction", "qti-choice-interaction"])
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const Interaction = g.enumeration("Interaction", [
	"qti-extended-text-interaction",
	"qti-choice-interaction"
])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const Part = g.relation(
	"Part",
	{ id: g.int8, kind: Interaction.one, blocking: g.bool, weight: g.int4 },
	(p) => [p.id]
)
const L = g.schema("Literals", [Part], [])

/** The blocking extended-text parts of weight 3: three literals bound by name and value. */
export const blockingText = g.query("blockingText", L).rule((r) => {
	const { p } = r.vars({ p: Part })
	return r
		.atom(Part, { id: p.id, kind: "qti-extended-text-interaction", blocking: true, weight: 3n })
		.project({ id: p.id })
})

/** An enumerated value by its handle, as before. */
export const byHandle = g.query("byHandle", L).rule((r) => {
	const { p } = r.vars({ p: Part })
	return r
		.atom(Part, { id: p.id, kind: Interaction.value["qti-choice-interaction"] })
		.project({ id: p.id })
})

/** A name of no value of the enumerated type. */
export const refusedNoSuchValue = g.query("noSuchValue", L).rule((r) => {
	const { p } = r.vars({ p: Part })
	// @ts-expect-error qti-slider-interaction is no value of Interaction
	return r.atom(Part, { id: p.id, kind: "qti-slider-interaction" }).project({ id: p.id })
})

/** A bool attribute bound to a text. */
export const refusedBoolText = g.query("boolText", L).rule((r) => {
	const { p } = r.vars({ p: Part })
	// @ts-expect-error a bool attribute's literals are booleans
	return r.atom(Part, { id: p.id, blocking: "true" }).project({ id: p.id })
})
