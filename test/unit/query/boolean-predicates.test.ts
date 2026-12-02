/**
 * A boolean term is a predicate itself (scalar/compute/term.ts heldPredicate): wherever a predicate stands, a rule's
 * where, r.and and r.or, Logic.and and Logic.or, a conditional's condition, the term holds where its value is true, and
 * `Logic.not` of it where its value is false, and either is the one Description an equality of the boolean with that
 * constant is, the form every analysis reads as fixing the boolean (a key it pins, a constant an index seeks) and every
 * law's identity and SQL are printed from; a comparison of a boolean with a literal, the second spelling of the same
 * predicate, is refused by every builder of a comparison.
 *
 * - **Canonical identity:** over every position, polarity and kind of boolean term (a field, a parameter), the query
 *   spelled with the term, or Logic.not of it, has the Description of the one spelled with its equality with the
 *   constant, built as its Description before the refusal. Oracle: that Description, a second spelling of one
 *   predicate.
 * - **Refusal:** each comparison of Logic, of a rule and of a row check, over a boolean term and a JavaScript boolean
 *   opposite it, is refused as Refused, naming the term as the predicate. Oracle: the specification, one spelling.
 *
 * Features: each position under each polarity, each kind of term; each builder's refusal.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { catchCompileError } from "#compiler/core/canonical.ts"
import { query, v } from "#compiler/public/query.ts"
import * as RuleTerms from "#compiler/query/build/terms.ts"
import { computeCore } from "#compiler/scalar/compute/builders.ts"
import { rowHelpers } from "#compiler/schema/terms.ts"
import { descOf, Preference, Settings } from "#test/support/unit/query/fixtures.ts"
import {
	type BooleanFeature,
	operands,
	polarities,
	positions,
	spelledQuery
} from "#test/unit/query/boolean-predicates.fixtures.ts"

/** A boolean term where a predicate stands is the Description of its equality with the constant it holds at. */
export const aBooleanTermWhereAPredicateStandsIsTheDescriptionOfItsEqualityWithTheConstantItHoldsAt =
	property.exhaust(
		finite(
			(source) =>
				[
					source.draw(element(positions)),
					source.draw(element(polarities)),
					source.draw(element(operands))
				] as const
		),
		{
			needs: {},
			situations: [
				...Arr.flatMap(positions, (p) => Arr.map(polarities, (q): BooleanFeature => `${p} ${q}`)),
				...operands
			] satisfies ReadonlyArray<Reached<BooleanFeature>>,
			check:
				(_, c: Case<BooleanFeature>) =>
				([position, polarity, operand]) =>
					Effect.sync(() => {
						assert.deepEqual(
							descOf(spelledQuery(position, polarity, operand, "the term")),
							descOf(spelledQuery(position, polarity, operand, "its equality with a constant"))
						)
						c.note(`${position} ${polarity}`)
						c.note(operand)
					}),
			oracle: {
				kind: "second-implementation",
				name: "the boolean's equality with the constant, built as its Description"
			},
			box: "every predicate position, under each polarity, over a boolean field and a boolean parameter",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/scalar/compute/term.ts",
					original: "\t\t: booleanHolds(entry.expr, true)\n",
					replacement: "\t\t: entry.expr\n",
					why: "A rule's where, r.and and r.or hold a bare boolean, a second Description of the predicate, which no analysis reads as fixing the boolean and whose law identity and SQL differ from the equality's."
				},
				{
					file: "packages/engine/src/scalar/compute/builders.ts",
					original: "\t\t\t\treal: booleanHolds(term.expr, !negated),\n",
					replacement: "\t\t\t\treal: term.expr,\n",
					why: "Logic's connectives, negation and conditional hold a bare boolean, and Logic.not of it states the term itself: a second Description, and under not the opposite predicate."
				}
			]
		}
	)

/** The comparisons each builder makes, by name. */
const comparisons = ["eq", "ne", "lt", "le", "gt", "ge", "between", "in"] as const
type Comparison = (typeof comparisons)[number]
const builders = ["Logic", "a rule", "a row check"] as const
type Builder = (typeof builders)[number]
type RefusalFeature = `refused by ${Builder}`

/** The comparison `name` of the builder, of the boolean `b` and the JavaScript boolean `literal`. */
const compared = (builder: Builder, name: Comparison, b: unknown, literal: boolean): unknown => {
	const made = {
		Logic: computeCore,
		"a rule": {
			eq: RuleTerms.compare("eq"),
			ne: RuleTerms.compare("ne"),
			lt: RuleTerms.compare("lt"),
			le: RuleTerms.compare("le"),
			gt: RuleTerms.compare("gt"),
			ge: RuleTerms.compare("ge"),
			between: RuleTerms.between,
			in: RuleTerms.membership
		},
		"a row check": rowHelpers
	}[builder]
	switch (name) {
		case "eq":
		case "ne":
		case "lt":
		case "le":
		case "gt":
		case "ge":
			return made[name](b, literal)
		case "between":
			return made.between(b, literal, true)
		case "in":
			return made.in(b, [literal])
	}
}

/**
 * The comparison `name` of the builder, of Preference's boolean field and the JavaScript boolean `literal`, made inside
 * a rule callback, where v types the field, as the compile error it throws or the value it makes.
 */
const comparedInARule = (builder: Builder, name: Comparison, literal: boolean) => {
	let made: ReturnType<typeof catchCompileError<unknown>> | undefined
	query(Settings).rule((r) => {
		const { account, enabled } = v(Preference, "preference")
		made = catchCompileError(() => compared(builder, name, enabled, literal))
		return r.match(Preference, { account, enabled }).find({ account })
	})
	if (made === undefined) {
		throw new Error("the rule callback ran")
	}
	return made
}

/** A comparison of a boolean term with a literal is refused by every builder of a comparison. */
export const aComparisonOfABooleanTermWithALiteralIsRefusedByEveryBuilderOfAComparison =
	property.exhaust(
		finite(
			(source) =>
				[
					source.draw(element(builders)),
					source.draw(element(comparisons)),
					source.draw(element([true, false] as const))
				] as const
		),
		{
			needs: {},
			situations: Arr.map(
				builders,
				(b): RefusalFeature => `refused by ${b}`
			) satisfies ReadonlyArray<Reached<RefusalFeature>>,
			check:
				(_, c: Case<RefusalFeature>) =>
				([builder, name, literal]) =>
					Effect.sync(() => {
						const made = comparedInARule(builder, name, literal)
						if (made.ok) {
							return assert.fail(`${builder}'s ${name} of a boolean with ${literal} is refused`)
						}
						const reason = made.error.reason
						if (reason._tag !== "Refused") {
							return assert.fail(`the refusal is Refused, not ${reason._tag}`)
						}
						assert.equal(
							reason.refusal,
							"a boolean term is a predicate itself: write the term where it holds and Logic.not of it where it fails, never its comparison with a literal"
						)
						c.note(`refused by ${builder}`)
					}),
			oracle: { kind: "specification", name: "one spelling of a boolean's predicate" },
			box: "every comparison of Logic, a rule and a row check, of a boolean field with true and with false",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/scalar/compute/builders.ts",
					original: '\toperands.some((o) => typeof o === "boolean")\n',
					replacement: '\toperands.some((o) => typeof o === "symbol")\n',
					why: "Every builder takes a boolean's comparison with a literal, a second spelling of the boolean's predicate."
				}
			]
		}
	)
