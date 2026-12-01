/**
 * The test oracle's class of evaluation for numeric power (test/support/oracle/evaluate/catalog.ts): its outcome is
 * claimed only where both ends of the libm error model give it, and a base whose estimate straddles an integer is
 * declined. Oracle: the libm error model's two ends, the platform's log and log10 moved libmUlps units in the last place
 * either way.
 *
 * Features: an outcome claimed at both ends, a declined one.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { describeOp } from "#compiler/ir/expr.ts"
import {
	atLibmEnd,
	evaluated,
	isDeclined,
	libmUlps,
	numericPower,
	outcome,
	type PowerFeature,
	powerSpace,
	situations
} from "#test/unit/compute/evaluation.fixtures.ts"

/**
 * The oracle's classes of evaluation claims numeric power's outcome only where both ends of the libm error model give
 * it.
 *
 * @limitKind derived
 * @owner test/unit/compute/evaluation.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 75, a quarter of 300, its suite's before it was a property (test/unit/compute/evaluation.test.ts at
 *   4ca3036a); steered, one case per situation: each steered case reaches the situation its turn aims at by
 *   construction (evaluation.fixtures.ts powerSpace: a small power of two, or a planted decline), and the runner's
 *   turns aim a window's cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is
 *   pending after as many steered cases as there are situations
 */
export const theOraclesClassesOfEvaluationClaimsNumericPowersOutcomeOnlyWhereBothEndsOfTheLibmErrorModelGiveIt =
	property.explore(powerSpace, {
		needs: {},
		budget: { floor: 75, steered: situations.length },
		situations: situations satisfies ReadonlyArray<Reached<PowerFeature>>,
		check: (_, c: Case<PowerFeature>) => (power) =>
			Effect.sync(() => {
				const result = evaluated(power)
				const at = describeOp(numericPower.id)
				if (power.planted) {
					assert.equal(outcome(result), `declined ${at}`)
				}
				assert.ok(
					result._tag === "Success" || result.failure.kind !== "unsupported",
					`${at}: ${outcome(result)}`
				)
				if (isDeclined(result)) {
					c.note("declined")
					return
				}
				/**
				 * A claimed outcome is every libm's within the model: at each end, the same, or declined where that end's
				 * own estimate leaves the model.
				 */
				const ends = Arr.map([-libmUlps, libmUlps], (n) => atLibmEnd(n, () => evaluated(power)))
				for (const end of ends) {
					if (!isDeclined(end)) {
						assert.equal(outcome(end), outcome(result), `${at} at a libm end`)
					}
				}
				if (!Arr.some(ends, isDeclined)) {
					c.note("outcome claimed at both ends")
				}
			}),
		oracle: { kind: "specification", name: "the libm error model's two ends" },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/values/decimal.ts",
				original:
					'\t\tif (typeof negative !== "boolean" || typeof coefficient !== "bigint" || coefficient < 0n) {',
				replacement:
					'\t\tif (typeof negative === "boolean" || typeof coefficient !== "bigint" || coefficient < 0n) {',
				why: "Operator mutant (comparison) at packages/engine/src/scalar/values/decimal.ts:201 in <module>: `!==` becomes `===`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	})
