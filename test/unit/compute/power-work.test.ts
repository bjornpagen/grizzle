/**
 * The work of every power the power suites draw, held to a measured limit: the oracle's port of numeric.c counts the
 * base-10000 digit operations it performs (test/support/oracle/evaluate/power.ts powerWork), the ones PostgreSQL's
 * power_var performs for the same power, and each power the proof admits stays within powerWorkLimit: the suites' fixed
 * powers, their edges and the costliest power the proof admits that they know, each once per run, a box exhausted; and
 * a batch of their generator (test/support/power-pairs.ts powerBatch) per case of a search.
 *
 * The oracle: numeric.c's own truncations, mul_var's maxdigits and the series' working scales, bound the digits a
 * power's evaluation computes, and the limit is the costliest such power measured, with its margin; an evaluation that
 * computes past them, as an exact product would, passes it at the costliest power.
 *
 * Features: an admitted power evaluated, and a power next to exp(6000) evaluated.
 */

import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	batchSpace,
	evaluatedWithinLimit,
	fixedPowers,
	situations,
	type WorkFeature
} from "#test/unit/compute/power-work.fixtures.ts"

/** The mutant both properties catch: a power lowered without its exponent, which the proof then admits nowhere. */
const exponentDropped = {
	file: "packages/engine/src/scalar/compute/builders.ts",
	original:
		'\tconst real: OpenExpr = { kind: "compute", fn, args: [a.real, ...others.map((o) => o.real)] }',
	replacement: '\tconst real: OpenExpr = { kind: "compute", fn, args: [a.real] }',
	why: "Operator mutant (element) at packages/engine/src/scalar/compute/builders.ts:536 in computeCall: `[a.real, ...others.map((o) => o.real)]` becomes `[a.real]`; the property fails (lane CATCH, grizzle 0baff5d6)."
} as const

/** Both properties' oracle: numeric.c's truncations, which bound the digits a power's evaluation computes. */
const truncations = {
	kind: "specification",
	name: "numeric.c's truncations, which powerWorkLimit's measurement bounds"
} as const

/**
 * Numeric power's evaluation does no more digit work than numeric.c does, within the measured limit, for each of the
 * suites' fixed powers: their edges and the costliest power the proof admits that they know.
 */
export const numericPowersEvaluationDoesNoMoreDigitWorkThanNumericCDoesWithinTheMeasuredLimitForEachFixedPowerOfTheSuites =
	property.exhaust(fixedPowers, {
		box: "the power suites' edges and the costliest power the proof admits that they know (test/support/power-pairs.ts edges, costliest)",
		needs: {},
		situations: ["an admitted power evaluated"] satisfies ReadonlyArray<Reached<WorkFeature>>,
		check: (_, c: Case<WorkFeature>) => (pair) =>
			Effect.sync(() => {
				if (evaluatedWithinLimit(pair)) {
					c.note("an admitted power evaluated")
				}
			}),
		oracle: truncations,
		kept: [],
		kills: [exponentDropped]
	})

/**
 * Numeric power's evaluation does no more digit work than numeric.c does, within the measured limit, for every power
 * the suites draw in a batch of their generator.
 *
 * @limitKind derived
 * @owner test/unit/compute/power-work.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 1, a quarter of 4, its suite's before it was a property (test/unit/compute/power-work.test.ts at
 *   4ca3036a); steered, one case per situation: each steered case reaches the situation its turn aims at by
 *   construction (power-work.fixtures.ts batchSpace: a one-digit integer's power, which the proof admits, or a pair
 *   just below exp(6000)), and the runner's turns aim a window's cases at distinct pending situations (the
 *   toolchain's features.ts Turns), so no situation is pending after as many steered cases as there are situations
 */
export const numericPowersEvaluationDoesNoMoreDigitWorkThanNumericCDoesWithinTheMeasuredLimitForEveryPowerTheSuitesDraw =
	property.explore(batchSpace, {
		needs: {},
		budget: { floor: 1, steered: situations.length },
		situations: situations satisfies ReadonlyArray<Reached<WorkFeature>>,
		check: (_, c: Case<WorkFeature>) => (batch) =>
			Effect.gen(function* () {
				for (const [pairs, near] of [
					[batch.ordinary, false],
					[batch.near, true]
				] as const) {
					for (const pair of pairs) {
						yield* Effect.yieldNow
						if (!evaluatedWithinLimit(pair)) {
							continue
						}
						c.note("an admitted power evaluated")
						if (near) {
							c.note("a power next to exp(6000) evaluated")
						}
					}
				}
			}),
		oracle: truncations,
		kept: [],
		kills: [exponentDropped]
	})
