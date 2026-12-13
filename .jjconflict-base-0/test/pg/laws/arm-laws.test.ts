/**
 * A law that is not unit-local reads a variant's arm as it reads a plain field: metis's SittingLimit, a derived relation
 * that matches a timed test's arm (Limit.arm) beside a sitting, under a containment of each sitting's budget in it and a
 * check that no limit passes an hour, and a check over UntimedBudget, which negates the arm, each judged by its probes, as the relations SittingLimit reads are neither all
 * immutable nor all of one unit (arm-laws.fixtures.ts). The flattener reads the arm as the conditions it is over its
 * value (analysis/theory/query.ts): its tag the arm's, and each field it binds its value's field.
 *
 * Each case: one call inserting a test's timing (untimed, or timed within the hour or past it), its sitting and the
 * sitting's budget (none, its limit, or another). Oracle: the specification, the laws over the call's facts.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { type ArmLawFeature, armLawGen, runArmLaw } from "#test/pg/laws/arm-laws.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A containment and checks over derived relations that match or negate a variant's arm refuse exactly the writes that break them. */
export const lawsOverARelationThatReadsAVariantsArmRefuseExactlyTheWritesThatBreakThem =
	property.exhaust(finite(armLawGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a lawful write accepted",
			"refused by the containment",
			"refused by the check",
			"refused by the check over a negated arm",
			"an untimed sitting",
			"a timed sitting"
		] satisfies ReadonlyArray<Reached<ArmLawFeature>>,
		check:
			({ substrate }, c) =>
			(armLaw) =>
				runArmLaw(armLaw, c).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					),
					bounded
				),
		oracle: {
			kind: "specification",
			name: "the laws over the call's facts: a lawful call accepted, an unlawful one refused by a law it breaks"
		},
		box: "one call inserting a test's timing, untimed or timed within the hour or past it, its sitting, and the sitting's budget: none, its limit or another",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/query.ts",
				original: '\t\t\t\t\t? { kind: "arm", value: source.value, handle: source.handle }\n',
				replacement: `\t\t\t\t\t? this.#refuse(relation, \`\${verb} a variant's arm, which only a unit-local rule reads\`)\n`,
				why: "A law over a definition that matches a variant's arm is refused unless it is unit-local, as before the flattener read an arm as its conditions: SittingLimit's containment is refused where the schema compiles, so no case opens."
			},
			{
				file: "packages/engine/src/analysis/theory/query.ts",
				original: '\t\t\t{ kind: "literal", value: arm.handle }\n',
				replacement: '\t\t\t{ kind: "variant", op: { kind: "tag" }, args: [value] }\n',
				why: "An arm's tag is compared with itself, never with the arm's handle: UntimedBudget's negation of the timed arm holds of no value, so an untimed sitting's budget of a second is accepted though the check Untimed refuses it."
			},
			{
				file: "packages/engine/src/analysis/theory/query.ts",
				original:
					'\t\t\t\t\t\t\tkind: "not",\n\t\t\t\t\t\t\targ: connectiveExpr("and", armConditions(source, leaves, bindings))\n',
				replacement: '\t\t\t\t\t\t\tkind: "not",\n\t\t\t\t\t\t\targ: connectiveExpr("or", [])\n',
				why: "A negated arm adds a condition that always holds: UntimedBudget holds every budget, so a timed sitting's budget at its limit is refused by the check Untimed."
			}
		]
	})
