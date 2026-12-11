/**
 * A set of parts of two rules, each the parts of the call's sitting its Clock or its Budget holds, bound to a relation
 * parameter of an insertion that reads Clock, RunOut, or Clock and Budget at each part, is read at its own restriction,
 * and every read of a Learner relation at its rows binds the child. Two defects, each a FOUND METIS-LEARNED-DERIVED
 * shape past part 2 (lane G-BORROWS). Where the sittings are learned, each rule led by the account at the call's user, a
 * key the statement's values bind (share/sites.ts unitAtValues), the parts' read was restricted at the key set of Clock
 * at the stage alone, a loose seed (lower/shapes/share/keys.ts #crossing): every learner's clocks of the stage, a read
 * of unit Learner's rows that binds no key of it. And where Clock and Budget are both read at a part, each read's child
 * bound to the UNION's column, the child at an arm of the UNION held that arm's binding alone (analysis/isolation/
 * borrows.ts chosenAts): the arm's account, whose class holds both reads, reached the other read and the UNION again,
 * whose arm, its chain cut at the reads it passed, held nothing, so neither read bound the child.
 *
 * The box, exhausted: Clock(child, stage, part, banked, window) and Budget(child, stage, part, micros), each keyed
 * (child, stage, part), Stretch, each in unit Learner at child, Account(child, user), keyed (user), in unit User; RunOut,
 * derived, each clock and budget at one key where the budget is at most the banked time; the insertion of the stretch
 * of each part, read at Clock, at RunOut, or at both Clock and Budget; the parts' child named by the call's parameter or
 * learned, the account's at the call's user. Two axes: 6 cases.
 *
 * Oracle: the specification. No site of the insertion goes unproved: every read of a Learner relation binds the child,
 * the call's parameter or its account's.
 *
 * Features: each sittings, each reader.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type Drawn,
	drawnGen,
	type Feature,
	faultsOf
} from "#test/unit/write/union-part-keys.fixtures.ts"

/** A two-rule set of parts at the call's sitting, read at Clock, RunOut, or both Clock and Budget, binds the child. */
export const aSetOfPartsOfTwoRulesIsReadAtItsOwnRestrictionAndEveryReadAtItsRowsBindsTheChild =
	property.exhaust(finite(drawnGen), {
		box: "the insertion of the stretch of each of the parts of the call's sitting, a query of two rules over Clock and Budget, read at Clock, at RunOut, or at both Clock and Budget, its child named or learned through an account, every relation but Account in unit Learner at child",
		needs: {},
		situations: [
			"sittings named by the call's parameters, the parts read at Clock",
			"sittings named by the call's parameters, the parts read at RunOut",
			"sittings named by the call's parameters, the parts read at Clock and Budget",
			"sittings learned through the call's account, the parts read at Clock",
			"sittings learned through the call's account, the parts read at RunOut",
			"sittings learned through the call's account, the parts read at Clock and Budget"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (drawn: Drawn) =>
			Effect.sync(() => {
				c.note(`sittings ${drawn.sittings}, the parts read at ${drawn.reader}`)
				assert.deepEqual(
					faultsOf(drawn),
					[],
					`the insertion's sites no borrow proves, sittings ${drawn.sittings}, the parts read at ${drawn.reader}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "no site goes unproved: every read of a Learner relation binds the child, the call's parameter or its account's"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: "\t\tif (!done() && !tighterOver && !unitAtValues(region, o)) {\n",
				replacement: "\t\tif (!done() && !tighterOver) {\n",
				why: "A loose seed seeds the read of a source the statement's values hold at a key, as before: the learned parts are restricted at the key set of every learner's clocks of the stage, a read of Clock that binds no child."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					'\tconst all = [...arms, ...ats.filter((a) => a.kind !== "union" || !choice.has(a.rows))]\n',
				replacement: "\tconst all = chosen.size > 0 ? arms : ats\n",
				why: "A field at a chosen UNION holds that arm's binding alone, as before: where Clock and Budget are both read at the learned parts, each arm reaches nothing past the other read, and neither read binds the child."
			}
		]
	})
