import { Logic, Type } from "#compiler/public/compute.ts"
import { bool, int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { predicateValue, termExpr } from "#compiler/scalar/compute/term.ts"
import type { BooleanTerm, PredicateLike } from "#compiler/types/core/phantom.ts"
import type { Rule } from "#compiler/types/query/rule.ts"
import { Preference, Settings } from "#test/support/unit/query/fixtures.ts"

/** Where a boolean stands as a predicate: alone in a where, in each connective, and as a conditional's condition. */
export const positions = ["where", "r.and", "r.or", "Logic.and", "Logic.or", "Logic.cond"] as const
export type Position = (typeof positions)[number]

/** Whether the predicate states the boolean holds or fails. */
export const polarities = ["holds", "fails"] as const
export type Polarity = (typeof polarities)[number]

/** The boolean term: a field of the matched relation, or a parameter. */
export const operands = ["a boolean field", "a boolean parameter"] as const
export type Operand = (typeof operands)[number]

export type BooleanFeature = `${Position} ${Polarity}` | Operand

/**
 * One spelling of a predicate over the boolean term: the term itself and Logic.not of it, or the equality the builders
 * refuse, written as its Description, `Logic.eq(b, true)` or `Logic.eq(b, false)`, as it was built before the refusal.
 */
export type Spelling = "the term" | "its equality with a constant"

const spelled = (b: BooleanTerm, polarity: Polarity, spelling: Spelling): PredicateLike => {
	if (spelling === "the term") {
		return polarity === "holds" ? b : Logic.not(b)
	}
	const left = termExpr(b)
	if (left === undefined) {
		throw new Error("the boolean is a term")
	}
	return predicateValue({
		kind: "compare",
		op: "eq",
		left,
		right: { kind: "literal", value: polarity === "holds" }
	})
}

/** The query a cell reads: Preference's accounts, the boolean's predicate standing at the position, spelled so. */
export const spelledQuery = (
	position: Position,
	polarity: Polarity,
	operand: Operand,
	spelling: Spelling
): unknown => {
	const rule = (
		stand: (r: Rule<typeof Settings>, p: PredicateLike, other: PredicateLike) => PredicateLike
	) =>
		query(Settings).rule((r) => {
			const { account, enabled } = v(Preference, "preference")
			const p = spelled(
				operand === "a boolean field" ? enabled : r.param("on", bool),
				polarity,
				spelling
			)
			const other = r.eq(account, r.param("account", Preference.fields.account))
			return r
				.match(Preference, { account, enabled })
				.where(stand(r, p, other))
				.find({ account })
		})
	switch (position) {
		case "where":
			return rule((_, p) => p)
		case "r.and":
			return rule((r, p, other) => r.and([p, other]))
		case "r.or":
			return rule((r, p, other) => r.or([p, other]))
		case "Logic.and":
			return rule((_, p, other) => Logic.and([other, p]))
		case "Logic.or":
			return rule((_, p, other) => Logic.or([other, p]))
		case "Logic.cond":
			return query(Settings).rule((r) => {
				const { account, enabled } = v(Preference, "preference")
				const p = spelled(
					operand === "a boolean field" ? enabled : r.param("on", bool),
					polarity,
					spelling
				)
				return r
					.match(Preference, { account, enabled })
					.find({ account, n: Logic.cond(p, Type.literal(int4, 1), 0) })
			})
	}
}
