/** What the property of vacuous-arms.test.ts reads: its box, its model and the compile of each case. */

import { Array as Arr } from "effect"
import { checkQuery } from "#compiler/check/index.ts"
import { queryInput } from "#compiler/program/input.ts"
import { int4 } from "#compiler/public/fields.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { succeeded } from "#test/support/assert.ts"
import { checking, checkOptions } from "#test/support/policy.ts"

/** A term a binding takes: one of two variables, x and y, or the literal 1 or 2. */
export type Term = "x" | "y" | 1 | 2

/** R's and S's fields, each bound by the match and each a field a negation may bind. */
export type Field = "a" | "b"

/**
 * A case: a rule matching R at `matched`, its every field bound, beside a negation of R or of S, of one shape, at
 * `negated`, one or both fields, each bound to a literal or to a variable the match binds.
 */
export interface Arm {
	readonly matched: Readonly<Record<Field, Term>>
	readonly negates: "R" | "S"
	readonly negated: Readonly<Partial<Record<Field, Term>>>
}

const terms: ReadonlyArray<Term> = ["x", "y", 1, 2]

/** Every arm of the box (Arm): every match of R's two fields, every negated relation, field set and term. */
export const arms: ReadonlyArray<Arm> = Arr.flatMap(terms, (ma) =>
	Arr.flatMap(terms, (mb) => {
		const matched = { a: ma, b: mb } as const
		const negatable = Arr.filter(terms, (t) => typeof t === "number" || t === ma || t === mb)
		const negations: ReadonlyArray<Partial<Record<Field, Term>>> = [
			...Arr.map(negatable, (a) => ({ a })),
			...Arr.map(negatable, (b) => ({ b })),
			...Arr.flatMap(negatable, (a) => Arr.map(negatable, (b) => ({ a, b })))
		]
		return Arr.flatMap(["R", "S"] as const, (negates) =>
			Arr.map(negations, (negated) => ({ matched, negates, negated }))
		)
	})
)

/**
 * The model: the arm is vacuous exactly where it negates the relation it matches and binds every negated field to the
 * term the match binds it to, the same variable or the same literal, so the matched fact is a negated one.
 */
export const vacuous = (arm: Arm): boolean =>
	arm.negates === "R" &&
	Arr.every(["a", "b"] as const, (f) => {
		const negated = arm.negated[f]
		return negated === undefined || negated === arm.matched[f]
	})

/** What a case's compile gives: admitted, refused as a vacuous arm, or refused otherwise (a fault of the box). */
export type Outcome = "admitted" | "vacuous" | "refused otherwise"

const R = relation("R", { a: int4, b: int4 }, ["a", "b"])
const S = relation("S", { a: int4, b: int4 }, ["a", "b"])
const Arms = schema("Arms", [R, S], [])
const checked = checking(Arms)

/** The compile of `arm`'s query, counted, under the box's schema. */
export const outcomeOf = (arm: Arm): Outcome => {
	const built = queryOver(Arms).rule((q: RuleValue) => {
		const x = varsOver(R, "x")["a"]
		const y = varsOver(R, "y")["a"]
		const term = (t: Term) => (t === "x" ? x : t === "y" ? y : t)
		const negated: Record<string, unknown> = {}
		for (const f of ["a", "b"] as const) {
			const t = arm.negated[f]
			if (t !== undefined) {
				negated[f] = term(t)
			}
		}
		return q
			.match(R, { a: term(arm.matched.a), b: term(arm.matched.b) })
			.where(q.not(arm.negates === "R" ? R : S, negated))
			.find({ n: q.count() })
	})
	const result = checkQuery(
		checked,
		succeeded(queryInput(built), "the arm's query").desc,
		checkOptions("vacuous arms")
	)
	if (result.ok) {
		return "admitted"
	}
	const reason = result.error.reason
	return reason._tag === "MalformedDescription" && reason.what.kind === "vacuousArm"
		? "vacuous"
		: "refused otherwise"
}
