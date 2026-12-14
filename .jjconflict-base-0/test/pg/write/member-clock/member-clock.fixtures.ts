/** What the property of member-clock.test.ts reads: its box, each case's schema and calls, and its features. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { drawn, instant, int4, natural } from "#compiler/public/fields.ts"
import { counted, fin, mutable, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"

/**
 * Whether the owner is mutable, in the unit U at its key, its stored groups taking members call after call; or
 * immutable, every group of a call fresh, its owner inserted beside its members.
 */
type Owner = "mutable" | "immutable"

/** A case: its owner, and whether one call inserts two members of one group, which the member's clock stamps alike. */
export interface ClockCase {
	readonly owner: Owner
	readonly conflict: boolean
}

/** The box, exhausted: each owner, with and without two members of one group in a call. */
export const clockCaseGen: Gen<ClockCase> = (source) => ({
	owner: source.draw(element(["mutable", "immutable"] as const)),
	conflict: source.draw(element([false, true] as const))
})

export type ClockFeature = `owner ${Owner}` | "conflict" | "accepted"

export const featuresOf = (c: ClockCase): ReadonlyArray<ClockFeature> => [
	`owner ${c.owner}`,
	c.conflict ? "conflict" : "accepted"
]

/**
 * A case's schema under `name`: Top(u, n), `n` the count of its counted family of C(u, at, x), keyed (u, at), `at` C's
 * own clock of child u; Top mutable in the unit U at u, or immutable.
 */
export const clockSchemaOf = (c: Pick<ClockCase, "owner">, name: string) => {
	const Top = relation("Top", { u: int4, n: drawn(natural) }, ["u"])
	const C = relation("C", { u: int4, at: instant, x: int4 }, ["u", "at"])
	const declared = schema(
		name,
		[Top, C],
		[
			counted(on(C, "u"), fin(Top, "n")),
			...(c.owner === "mutable" ? [unit("U", { u: int4 }, "keyed"), mutable(Top)] : [])
		]
	)
	return {
		schema: declared,
		Top,
		C,
		/** Each member the case serves: a mutable owner's insert of its owners, and the insert of members, beside their
		 * owners where the owner is immutable. */
		members: {
			owners: ChangeSet.empty(declared).insert(Top, []),
			members:
				c.owner === "mutable"
					? ChangeSet.empty(declared).insert(C, [])
					: ChangeSet.empty(declared).insert(Top, []).insert(C, [])
		}
	}
}

/** A member's row as a call states it: its group and its payload, never its clock. */
interface Member {
	readonly u: number
	readonly x: number
}

/**
 * The calls of the members' insert, in order, each its members and the owners an immutable owner's call inserts beside
 * them: two calls, the first at u 1 and 2 and the second at u 1 again (mutable) or at u 3 (immutable); a conflict's one
 * call, two members at u 1.
 */
export const callsOf = (
	c: ClockCase
): ReadonlyArray<{
	readonly owners: ReadonlyArray<number>
	readonly members: ReadonlyArray<Member>
}> => {
	if (c.conflict) {
		return [
			{
				owners: c.owner === "mutable" ? [] : [1],
				members: [
					{ u: 1, x: 10 },
					{ u: 1, x: 11 }
				]
			}
		]
	}
	return c.owner === "mutable"
		? [
				{
					owners: [],
					members: [
						{ u: 1, x: 10 },
						{ u: 2, x: 20 }
					]
				},
				{ owners: [], members: [{ u: 1, x: 12 }] }
			]
		: [
				{
					owners: [1, 2],
					members: [
						{ u: 1, x: 10 },
						{ u: 2, x: 20 }
					]
				},
				{ owners: [3], members: [{ u: 3, x: 30 }] }
			]
}

/** The owners a mutable owner's setup call inserts before the members' calls: every group the calls name. */
export const ownersBefore = (c: ClockCase): ReadonlyArray<number> =>
	c.owner === "mutable" ? [1, 2] : []
