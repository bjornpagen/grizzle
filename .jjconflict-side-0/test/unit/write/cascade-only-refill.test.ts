/**
 * A stratum whose changes reach no family's value has no refill (write/frontend/refill.ts StratumRefill, one refilled
 * family at least): a put of a plain owner whose copies cascade into a member's copy that the same stratum deletes, a
 * cascade the refill checks read for a role's holds alone, is no refill. At grizzle 9dad24d2 stratumRefill returned
 * such a stratum a refill of no family, which the frontend took for a refill, so in any stratum but the first the
 * ChangeSet was refused as refilling "the families ," outside its first stratum (UnsupportedOperation) (Neon neon-r2
 * write-schedule#2, lane R2-WRITE-FRONT).
 *
 * The box, exhausted: R0, R1 a member of R0's ordered family copying R0's v, R2 a counted member of R1 copying R1's
 * copy, each mutable; the cascade's stratum a put of R0 beside a delete of R2, the ChangeSet's only stratum or after a
 * stratum inserting R0. 2 cases.
 *
 * Oracle: the specification. Each compiles: no family is refilled, so nothing confines the stratum to the first.
 *
 * Features: the cascade's stratum, first or later.
 */

import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { succeeded } from "#test/support/assert.ts"
import {
	compiledOf,
	type Feature,
	featureGen
} from "#test/unit/write/cascade-only-refill.fixtures.ts"

/** A stratum whose changes only cascade into a copy its own delete removes compiles in any stratum: it refills nothing. */
export const aStratumWhoseChangesReachNoFamilysValueRefillsNothingAndCompilesInAnyStratum =
	property.exhaust(finite(featureGen), {
		box: "a put of R0 whose copies cascade through R1 into R2's copy, beside a delete of R2, in the first stratum or after an insert of R0",
		needs: {},
		situations: ["the first stratum", "a later stratum"] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (feature: Feature) =>
			Effect.sync(() => {
				c.note(feature)
				succeeded(compiledOf(feature), `the cascade in ${feature} compiles`)
			}),
		oracle: {
			kind: "specification",
			name: "a stratum that refills no family is confined to no stratum"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/frontend/refill.ts",
				original: "\tif (!isNonEmpty(drawnAgain)) {\n\t\treturn Result.ok(undefined)\n\t}\n",
				replacement: "",
				why: 'A stratum whose changes reach no family\'s value but cascade into a copy of a member it deletes is a refill of no family, as at 9dad24d2: in a later stratum the ChangeSet is refused as refilling the families "" outside its first stratum.'
			}
		]
	})
