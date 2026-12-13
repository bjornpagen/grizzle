import { hostArguments } from "#compiler/query/build/host.ts"
import * as T from "#compiler/query/build/terms.ts"
import type { PredicateValue } from "#compiler/scalar/compute/term.ts"

/** A member's predicate once its arguments are read as data where they enter (host.ts). */
const entered = (
	label: string,
	args: ReadonlyArray<unknown>,
	build: () => PredicateValue
): PredicateValue => {
	hostArguments(label, args)
	return build()
}

/**
 * Logic's comparisons, connectives and negation as a JavaScript caller sees them, taking what such a caller may pass,
 * as RuleValue is of a rule: the one implementation, which public/compute.ts types as Logic (LogicApi). Each reads its
 * arguments as data where they enter, then builds by the one builder of predicates (terms.ts): over typed terms the
 * scalar catalogue's, over a term the builder could not type as written, for the checker to type. A rule's filter, a
 * row check, a variant's check and a computation each build their predicates here.
 */
export const logicValue = Object.freeze({
	eq: (a: unknown, b: unknown) => entered("Logic.eq", [a, b], () => T.compare("eq")(a, b)),
	ne: (a: unknown, b: unknown) => entered("Logic.ne", [a, b], () => T.compare("ne")(a, b)),
	lt: (a: unknown, b: unknown) => entered("Logic.lt", [a, b], () => T.compare("lt")(a, b)),
	le: (a: unknown, b: unknown) => entered("Logic.le", [a, b], () => T.compare("le")(a, b)),
	gt: (a: unknown, b: unknown) => entered("Logic.gt", [a, b], () => T.compare("gt")(a, b)),
	ge: (a: unknown, b: unknown) => entered("Logic.ge", [a, b], () => T.compare("ge")(a, b)),
	between: (a: unknown, low: unknown, high: unknown) =>
		entered("Logic.between", [a, low, high], () => T.between(a, low, high)),
	in: (a: unknown, values: unknown) =>
		entered("Logic.in", [a, values], () => T.membership(a, values)),
	and: (ps: unknown) => entered("Logic.and", [ps], () => T.and(ps)),
	or: (ps: unknown) => entered("Logic.or", [ps], () => T.or(ps)),
	not: (p: unknown) => entered("Logic.not", [p], () => T.negation(p))
})
