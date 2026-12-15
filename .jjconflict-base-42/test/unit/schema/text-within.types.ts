/**
 * A text type's byte bound, held by the type checker: `g.str.bytes(n)` and `g.str.matchingWithin(p, n)` state `n` in
 * their type (g.Within<n>), a refinement over one states its base's, and `g.TextWithin<803>` is every type whose stated
 * bound is from 1 to 803 bytes (qti-pie's learner type, within its widest learner key). The bound the type states and
 * the bound the description lowers are one value (index.ts boundedText). Each `@ts-expect-error` states a type tsc
 * must refuse (an unused directive is itself an error, so a form that loosens fails the typecheck).
 */

import * as g from "@bjornpagen/grizzle-schema"

const printable = g.regex("^[\\x20-\\x7E]{1,255}$")

export const Learner = g.refinement("Learner", g.str.matchingWithin(printable, 803))
export const Code = g.checkedRefinement("Code", g.str.bytes(40), (v) =>
	g.ne(v, g.str.bytes(40).of(""))
)

export const learner: g.TextWithin<803> = Learner
export const code: g.TextWithin<803> = Code
export const exact: g.Within<803> = Learner
export const narrow: g.TextWithin<40> = g.str.bytes(40)
export const one: g.TextWithin<2704> = g.str.matchingAllWithin([printable, printable], 1)
export const widest: g.TextWithin<2704> = g.str.bytes(2704)

/** A learner binding's type, as a consumer requires it: a text refinement of at most 803 bytes. */
const bind = (type: g.Refinement<string, g.Text, string> & g.TextWithin<803>): string => type.name
export const bound = bind(Learner)

// @ts-expect-error a bound past 803 bytes
export const wide: g.TextWithin<803> = g.str.bytes(804)
// @ts-expect-error a text of no stated bound
export const any: g.TextWithin<803> = g.str.any
// @ts-expect-error a refinement of an unbounded base
export const bare: g.TextWithin<803> = g.refinement("Bare", g.str.matching(printable))
// @ts-expect-error a bound the engine sizes beside a key's fields, a count tsc does not know
export const beside: g.TextWithin<803> = g.str.bytes(g.keyTextBytes([g.int8]))
// @ts-expect-error a count tsc does not know
export const counted: g.TextWithin<803> = g.str.bytes(Number("803"))
// @ts-expect-error a refinement of no text
export const integer: g.TextWithin<803> = g.refinement("Integer", g.int8)
// @ts-expect-error a learner binding of an unbounded refinement
export const unbound = bind(g.refinement("Unbound", g.str.any))
