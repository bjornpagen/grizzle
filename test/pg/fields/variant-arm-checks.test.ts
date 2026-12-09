/**
 * A variant's arm field is held by its variant's domain to every check a stored column of its type carries
 * (physical/ddl/variants.ts armCheck, physical/ddl/column-checks.ts valueChecks), the one roster both read: a date among
 * the days a CalendarDate spells, an integer numeric no NaN, a computed numeric within its bound, a range of its shape,
 * its fixed width and its endpoints' domain. Before, an arm's field was held to a closed id's subset and an exact value's
 * scale alone, so a direct writer's record of an arm of a date holding infinity, or of a range holding an empty range,
 * was a value of the variant that no host codec decodes.
 *
 * The box, exhausted: a direct writer's record of each variant's one arm, holding a value its type's stored column
 * admits and each kind of value that column's checks refuse. Oracle: specification, a stored column's checks of the
 * field's type, as physical/date, numeric and range storage state them.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type ArmWrite,
	type ArmWriteFeature,
	armWriteCase,
	armWriteGen,
	armWrites
} from "#test/pg/fields/variant-arm-checks.fixtures.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** An arm's field is admitted by its variant's domain exactly where a stored column of its type admits it. */
export const anArmFieldIsHeldToEveryCheckOfAStoredColumnOfItsType = property.exhaust(
	finite(armWriteGen),
	{
		box: "a direct writer's record of each variant's one arm, a date, an integer numeric, a computed numeric, a range, a range of a fixed width and a range over a domain, holding a value its type's stored column admits and each kind it refuses",
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: Arr.map(armWrites, (w) => w.feature) satisfies ReadonlyArray<
			Reached<ArmWriteFeature>
		>,
		check:
			({ substrate }, c: Case<ArmWriteFeature>) =>
			(w: ArmWrite) =>
				Effect.scoped(
					Effect.provideServiceEffect(
						Effect.gen(function* () {
							const admitted = yield* armWriteCase(w)
							assert.equal(
								admitted,
								w.admitted,
								`${w.variant} of ${w.value}: ${w.admitted ? "admitted" : "refused"}, as a stored column of its type`
							)
							c.note(w.feature)
						}),
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "a stored column's checks of the field's type, as the storage forms state them"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/variants.ts",
				original:
					"\t\t\t\t\tvalueChecks(f.field.type, cx).map((c) => c.predicate(valueAttribute(f.attribute)))\n",
				replacement: "\t\t\t\t\t[]\n",
				why: "The variant's domain holds no arm field to its type's checks: a direct writer's infinite day, an integer's NaN, a value past its bound, an empty, unbounded or misfit range is a value of its variant; the property fails."
			}
		]
	}
)
