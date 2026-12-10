/**
 * A rule arm that negates a relation it matches, every negated field bound to the term the match binds it to, holds no
 * row, and the checker refuses it (core/causes.ts Malformation vacuousArm, check/checker.ts RuleCheck #vacuous); an arm
 * that binds a negated field apart from the match, or negates another relation, is admitted.
 *
 * Oracle: the implication over the bound fields, stated here (vacuous-arms.fixtures.ts vacuous): the same variable or
 * the same literal at every negated field.
 *
 * Features: refused by a variable and by a literal; admitted by a field bound apart and by another relation.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { type Arm, arms, outcomeOf, vacuous } from "#test/unit/check/vacuous-arms.fixtures.ts"

type Feature =
	| "refused, implied by a variable"
	| "refused, implied by a literal"
	| "admitted, a field bound apart"
	| "admitted, another relation negated"

const [first, ...rest] = arms
const box: ReadonlyArray<Arm> & Readonly<{ 0: Arm }> =
	first === undefined ? assert.fail("the box holds an arm") : [first, ...rest]

/** An arm that negates a fact it matches is refused, exactly where the negation is implied by the match. */
export const anArmThatNegatesAFactItMatchesIsRefusedExactlyWhereTheNegationIsImpliedByTheMatch =
	property.exhaust(
		finite((source) => source.draw(element(box))),
		{
			needs: {},
			situations: [
				"refused, implied by a variable",
				"refused, implied by a literal",
				"admitted, a field bound apart",
				"admitted, another relation negated"
			] satisfies ReadonlyArray<Reached<Feature>>,
			check: (_, c: Case<Feature>) => (arm) =>
				Effect.sync(() => {
					const expected = vacuous(arm) ? "vacuous" : "admitted"
					const negatedTerms = [arm.negated.a, arm.negated.b]
					if (expected === "vacuous") {
						c.note(
							Arr.some(negatedTerms, (t) => typeof t === "string")
								? "refused, implied by a variable"
								: "refused, implied by a literal"
						)
					} else {
						c.note(
							arm.negates === "S"
								? "admitted, another relation negated"
								: "admitted, a field bound apart"
						)
					}
					assert.equal(outcomeOf(arm), expected)
				}),
			oracle: {
				kind: "specification",
				name: "a negation of the matched relation implied by the match, every negated field at the match's own term"
			},
			box: "a match of R(a, b), each field x, y, 1 or 2, beside a negation of R or of S at a, b or both, each a literal or a variable the match binds",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/check/checker.ts",
					original: "\t\tthis.#vacuous()\n",
					replacement: "",
					why: "A vacuous arm is admitted: R matched at (x, y) and negated at (x, y) compiles to an arm that holds no row."
				},
				{
					file: "packages/engine/src/check/checker.ts",
					original: "\t\t\t\t\t\treturn matched !== undefined && sameTerm(term, matched)\n",
					replacement: "\t\t\t\t\t\treturn matched !== undefined\n",
					why: "A negation of the matched relation is refused whatever it binds: R matched at (x, y) and negated at (y, x), a real difference, is refused as vacuous."
				}
			]
		}
	)
