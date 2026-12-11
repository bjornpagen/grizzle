/**
 * Every rewrite of a comparison computes exactly the comparison's plain meaning, on PostgreSQL 19.
 *
 * The lowering decides some comparisons by another form: a text's equation with a concatenation, `t = p || q`, by its
 * lengths, a prefix and a suffix, so that nothing allocates (scalar/compute/typing.ts concatEquation); ends_with as
 * `right(a, char_length(b)) = b`; a match whose pattern is a closed relation's str.pattern payload by a read of the
 * payload's ARE dictionary at its key; and, in a query, an IEEE 754 division by its guarded form, a zero divisor's
 * infinity or NaN chosen by the dividend's sign. PostgreSQL reads BETWEEN as two comparisons and IN as one per value. A
 * form whose conjuncts read different operands, or that decides by its suffix what its length or prefix refutes, gives
 * another value than the plain meaning; a form that sets two operands that read no row side by side in a comparison or
 * a CASE fails a generation expression's installation with 42P22 (upstream/generated-column-collation-before-planning).
 *
 * Each case draws a roster Kind of one to three handles and Pick, a closed relation of a text t, its pattern p (a
 * str.pattern payload holding t's value, the one text payload a match reads as its pattern) and a double f at every
 * kind, so each read of it is at a key it is proved to hold (C.at is total: the row's kind ranges over the roster, a
 * written handle is one Pick holds). An operand is the row's own text, Pick.at("t", kind) at the row's kind, Pick.at at a
 * handle written in the term, or a literal, over the letters a and b, which a pattern reads as themselves. The
 * predicates: a concatenation's equation or inequation with an operand, on either side; starts_with and ends_with; a
 * match against a literal or Pick's pattern; BETWEEN two operands, in a query two others than its own, since a rule
 * refuses a term between bounds one of which is itself (query/build/self-comparison.ts); IN a list of literals; in a
 * query, whether f over the row's double is below zero; under AND, OR and NOT. Positions, each its own relation: a row
 * check, a generated field `Logic.cond(φ, n, m)`, a containment of a selection into a closed relation, a key over a
 * selection, and a query's filter. Each position must find a rewritten comparison both true and false; a
 * concatenation's equation must be true, refuted by its suffix, and refuted by its length or prefix where its suffix
 * holds; a division must meet a zero divisor; and a generation expression must hold each constant pair.
 *
 * The oracle is the plain meaning restated over the drawn values: texts ordered by code point, a pattern of letters
 * matching where the text holds it, IEEE 754's division, and two-valued AND, OR and NOT, no operand being NULL. The
 * schema must install. A lawful row is accepted and an unlawful one refused by its relation's law; a generated value is n
 * exactly where φ is true; the query returns exactly the rows φ is true of.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { steered } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	aimedCaseGen,
	type Feature,
	rewriteCase,
	situations
} from "#test/pg/closed/null-rewrites.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/**
 * Every rewrite of a comparison computes exactly the comparison's plain meaning, in every position.
 *
 * Its pre-conversion budget: runs 24, coverage cases 64 (test/pg/closed/null-rewrites.test.ts at d8eed1786).
 */
export const everyRewriteOfAComparisonComputesExactlyTheComparisonsPlainMeaningInEveryPosition =
	property.explore(steered(aimedCaseGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: situations satisfies ReadonlyArray<Reached<Feature>>,
		check:
			({ substrate }, c2: Case<Feature>) =>
			(value) =>
				Effect.provideServiceEffect(
					rewriteCase(value, c2),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				).pipe(bounded),
		oracle: {
			kind: "specification",
			name: "each comparison's plain meaning over the drawn values: texts by code point, a pattern of letters, IEEE 754's division and order, and two-valued AND, OR and NOT"
		},
		budget: { floor: 6, steered: 64 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original: '\t\treturn desc.op === "eq"\n\t\t\t? holds\n',
				replacement: '\t\treturn desc.op !== "lt"\n\t\t\t? holds\n',
				why: "A concatenation's inequation rewritten as its equation: a check, a selection and a filter over ne(concat(…), t) hold exactly where the comparison is false."
			}
		]
	})
