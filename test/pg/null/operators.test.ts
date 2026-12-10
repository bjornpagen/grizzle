/**
 * Every operation of grizzle's scalar language over operands that are each one of two values, on PostgreSQL 19:
 * grizzle's host evaluator (scalar/compute/evaluate.ts) agrees with PostgreSQL, and so does the model of language.ts.
 *
 * The box, exhausted: each operation the host evaluates in a check (each comparison over each sort, BETWEEN, IN, AND,
 * OR, NOT, arithmetic, greatest, a guarded division and remainder, concatenation and a text's prefix and suffix tests,
 * a set's algebra and tests, and a conditional), with each operand slot a closed read of Pick at k0 or at k1, the first
 * value or the second, Pick holding a row at both, so each read is proved held. A slot of a set reads Next at the flag
 * Pick holds, a bigint casts the integer, an exact integer adds zero to it, and a truth compares the boolean with true.
 * Each case's expression stands in a row check, whose installed predicate the law model holds; the host evaluates it,
 * and for a term its first operand, over the closed rows the host's fill reads, and PostgreSQL evaluates the
 * expression written in plain SQL from its meaning alone.
 *
 * The roundings (round, trunc, ceil and floor) are a query's alone: each case of one holds that every place the host
 * evaluates an expression refuses it at compile (a row check, a generated field, a containment's and a key's
 * selection, a fold's selection and a fold stepping a generated field), and that the host's evaluator, over the
 * registry's node of it, claims no value for it.
 *
 * Oracle: PostgreSQL itself, the expression written in plain SQL from its meaning alone, with the model of language.ts
 * agreeing.
 *
 * Features: every operation family, a guard's otherwise at a zero divisor, a conditional's else, and each rounding
 * refused in every place.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	caseGen,
	type Feature,
	operatorCase,
	roundingPositions
} from "#test/pg/null/operators.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** Each operation is evaluated by the host as PostgreSQL evaluates it, at every slot one of two values. */
export const eachOperationIsEvaluatedByTheHostAsPostgreSQLEvaluatesItAtEverySlotOneOfTwoValues =
	property.exhaust(finite(caseGen), {
		needs: { tx: Substrate.rolledBack(baseSubstrate) },
		situations: [
			"compare",
			"between",
			"in",
			"connective",
			"not",
			"arith",
			"extremum",
			"cast",
			"text",
			"set",
			"cond",
			"guard",
			"a guard takes its otherwise",
			"a conditional takes its else",
			...Arr.map(roundingPositions, (position): Feature => `a ${position} refuses a rounding`),
			"the host declines a rounding"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check:
			({ tx }, c: Case<Feature>) =>
			(oc) =>
				Effect.gen(function* () {
					const { session: owner } = yield* tx
					return yield* operatorCase(owner, oc, c)
				}),
		oracle: {
			kind: "postgresql",
			name: "the expression written in plain SQL from its meaning alone, evaluated by PostgreSQL, with the model of language.ts agreeing"
		},
		box: "each operation the host evaluates in a check, and each rounding in every place the host evaluates an expression, every operand slot one of two values",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/evaluate.ts",
				original: '\t\t\tif (fn === "greatest" ? order > 0 : order < 0) {',
				replacement: '\t\t\tif (fn === "greatest" ? order < 0 : order > 0) {',
				why: "The host's greatest returns the lesser of its operands: greatest over Pick's two payloads of a sort is the first where PostgreSQL's is the second."
			}
		]
	})
