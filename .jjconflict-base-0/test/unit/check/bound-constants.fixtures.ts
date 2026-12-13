/** What the property of bound-constants.test.ts reads: its schema, its box and the verdict of a case. */

import { Array as Arr } from "effect"
import { checkQuery } from "#compiler/check/index.ts"
import { queryInput } from "#compiler/program/input.ts"
import { Logic, Type } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { refusalLoc, succeeded } from "#test/support/assert.ts"
import { checking, checkOptions } from "#test/support/policy.ts"

/** Texts of at most four code points: the type a case's bind entry states of its constant. */
const Short = str.regex("^.{0,4}$", "su")
/** Every text: the type of the imported parameter and of the columns it meets. */
const Any = str.regex("^.*$", "su")
const Note = relation("Note", { id: int4, s: Any, t: Any }, ["id"])
const Bound = schema("BoundConstants", [Note], [])

/** Where the imported query uses its parameter p: compared with a column, fixing one, in a negation, or in its head. */
export type Site = "compared" | "fixed" | "negated" | "in the head"

const sites: Arr.NonEmptyReadonlyArray<Site> = ["compared", "fixed", "negated", "in the head"]

/** The constants a case binds p to: of none, four, five and eight code points, Short's longest and one past it among them. */
const values: Arr.NonEmptyReadonlyArray<string> = ["", "abcd", "abcde", "abcdefgh"]

export const box: Arr.NonEmptyReadonlyArray<readonly [Site, string]> = Arr.flatMap(sites, (site) =>
	Arr.map(values, (value) => [site, value] as const)
)

/** The imported query of a site: Note's rows, p used at the site, each row's id and a text beside it. */
const compared = query(Bound).rule((r) => {
	const { id, s, t } = v(Note, "n")
	return r
		.match(Note, { id, s, t })
		.where(Logic.eq(s, param("p", Any)))
		.find({ id, c: t })
})
const fixed = query(Bound).rule((r) => {
	const { id, t } = v(Note, "n")
	return r.match(Note, { id, s: param("p", Any), t }).find({ id, c: t })
})
const negated = query(Bound).rule((r) => {
	const { id, t } = v(Note, "n")
	return r
		.match(Note, { id, t })
		.where(r.not(Note, { id, s: param("p", Any) }))
		.find({ id, c: t })
})
const inTheHead = query(Bound).rule((r) => {
	const { id } = v(Note, "n")
	return r.match(Note, { id }).find({ id, c: param("p", Any) })
})

/** The query of a case at each site: the rows of the site's query, p bound to Type.literal(Short, value). */
const readers: Readonly<Record<Site, (value: string) => unknown>> = {
	compared: (value) =>
		query(Bound).rule((r) => {
			const { id } = v(compared, "q")
			return r.match(compared.bind({ p: Type.literal(Short, value) }), { id }).find({ id })
		}),
	fixed: (value) =>
		query(Bound).rule((r) => {
			const { id } = v(fixed, "q")
			return r.match(fixed.bind({ p: Type.literal(Short, value) }), { id }).find({ id })
		}),
	negated: (value) =>
		query(Bound).rule((r) => {
			const { id } = v(negated, "q")
			return r.match(negated.bind({ p: Type.literal(Short, value) }), { id }).find({ id })
		}),
	"in the head": (value) =>
		query(Bound).rule((r) => {
			const { id } = v(inTheHead, "q")
			return r.match(inTheHead.bind({ p: Type.literal(Short, value) }), { id }).find({ id })
		})
}

/**
 * A case's verdict: its query (readers) admitted, or the reason it is refused for at the path it is refused at.
 */
export const verdictOf = (site: Site, value: string): string => {
	const checked = checkQuery(
		checking(Bound),
		succeeded(queryInput(readers[site](value)), "a query value").desc,
		checkOptions("query")
	)
	return checked.ok
		? "admitted"
		: `${checked.error.reason._tag} at ${Arr.join(Arr.map(refusalLoc(checked.error).path, String), ".")}`
}
