/**
 * A region is read by index lookups where its every occurrence's source is (lower/shapes/share/keys.ts Lookups
 * computedByLookup), a derived relation's definition among them, a projection of a filter over a region of stored
 * relations: the negation of a derived relation that two rules read, a share key's MATERIALIZED CTE, is computed at its
 * key set LATERAL per key (share/keyed.ts KeyedLowering body), its reads of the stored relations at each key; a source
 * the statement computes once, a CTE or a carrier, still is not, which no index reads. Before, a region was read by
 * lookups only where its every occurrence was a stored relation's, so the negated region, its one occurrence the
 * definition, was computed whole, its stored reads restricted by what the statement's values fix alone: where the
 * sittings are learned through an account lookup, the child no value of the statement binds, each read bound the stage
 * alone and its unit's key went unbound: metis's start and showItem, their reads of PartEnd and TestSession under a
 * qti-pie derived relation over them ("a read or write of unit Learner's rows that binds no key of it, its fields child
 * unbound", FOUND METIS-LEARNED-DERIVED, lane G-BORROWS). The box is qti-pie's PartRunOut's shape.
 *
 * The box, exhausted: Clock(child, stage, part, banked, window), Budget(child, stage, part, micros) and Win(child,
 * stage, n), each open in unit Learner at child, Account(child, user), keyed (user); RunOut, derived, each clock and
 * budget at one key where the budget is at most the banked time; a change putting the window of each of the call's
 * sittings and the clock of each part of theirs RunOut holds no row at, by one rule (a negation read once) or two (a
 * negation two rules read, a CTE); its sittings named by the call's parameters, or learned, the child the account at
 * the call's user holds. Two axes: 4 cases.
 *
 * Oracle: the specification. No site of the change goes unproved: every read of a Learner relation binds the child, the
 * call's parameter or its account's.
 *
 * Features: each sittings, each negation.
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
} from "#test/unit/write/derived-region-keys.fixtures.ts"

/** A negated derived relation's CTE at the call's sittings reads its stored relations at the child, however bound. */
export const aRegionOverADerivedRelationsDefinitionIsReadByLookupsAndItsCteAtTheSittingsKeys =
	property.exhaust(finite(drawnGen), {
		box: "a change putting the window and the clock of each part RunOut holds none of, of each of the call's sittings, named or learned through an account, by one rule or two, every relation in unit Learner at child",
		needs: {},
		situations: [
			"sittings named by the call's parameters, the negation read once",
			"sittings named by the call's parameters, the negation read by two rules",
			"sittings learned through the call's account, the negation read once",
			"sittings learned through the call's account, the negation read by two rules"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (drawn: Drawn) =>
			Effect.sync(() => {
				c.note(`sittings ${drawn.sittings}, the negation ${drawn.negation}`)
				assert.deepEqual(
					faultsOf(drawn),
					[],
					`the change's sites no borrow proves, sittings ${drawn.sittings}, the negation ${drawn.negation}`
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
				original: "\t\t\t\t\treturn node.occurrences.every((o) => this.readByLookup(o.source))\n",
				replacement:
					'\t\t\t\t\treturn node.occurrences.every((o) => o.source.kind === "Base" && !this.#computed(o.source))\n',
				why: "A region is read by lookups only where its every occurrence is a stored relation's, as before: RunOut's negated region, read by two rules at the learned sittings, is computed whole, and its reads of Clock and Budget bind the stage alone, unit Learner's child unbound."
			}
		]
	})
