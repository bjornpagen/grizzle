/**
 * A schema predicate reads its row alone, and one that reads a parameter is refused alike whichever door it enters by
 * (schema/terms.ts foreignInput, rowOnlyRefusal): a Description's row check and a Description's selected key's
 * selection are each Refused as the types and the builder refuse it (test/support/agreement/schemas.ts
 * parameterizedCheck), "a schema predicate reads no parameter".
 *
 * The box is row-only.fixtures.ts: each statement. The oracle is the rule restated: one refusal class for a parameter,
 * at every door.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { own } from "#compiler/schema/own.ts"
import { type RowDoor, rowDoorOf, rowDoors } from "#test/unit/schema/row-only.fixtures.ts"

/** A schema predicate reading a parameter is Refused alike at every door. */
export const aSchemaPredicateReadingAParameterIsRefusedAlikeAtEveryDoor = property.exhaust(
	rowDoors,
	{
		needs: {},
		situations: ["description check", "description selection"] satisfies ReadonlyArray<
			Reached<RowDoor>
		>,
		check: (_, c: Case<RowDoor>) => (door) =>
			Effect.sync(() => {
				c.note(door)
				const refused = own(rowDoorOf(door))
				if (refused.ok) {
					return assert.fail(`${door}: a predicate over a parameter is refused`)
				}
				const reason = refused.error.reason
				assert.equal(reason._tag, "Refused", `${door}: Refused, as the types refuse it`)
				assert.ok(
					reason._tag === "Refused" && reason.refusal === "a schema predicate reads no parameter",
					`${door}: refused as reading a parameter`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a schema predicate reads no parameter, one refusal at every door"
		},
		box: "a Description's row check and selected key's selection, each over a parameter",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/terms.ts",
				original: '\t\t\treturn ruleRefused(loc, "a schema predicate reads no parameter")\n',
				replacement: '\t\t\treturn malformedDescription(loc, stated("a parameter"))\n',
				why: "A Description's predicate over a parameter is MalformedDescription where the builder's is Refused: one predicate, two refusal classes by its door."
			}
		]
	}
)
