/**
 * An accumulated field holds its start, a literal of its type, at its axis's base, and is of a type a fold combines or
 * a copy carries: the decoder holds a described one to the roster's accumulated position (ir/desc.ts writingTypeHolds,
 * ir/positions.ts declaredAdmits), which admits neither bytes, which no literal is of, nor a search document, which only
 * its generation parses from its row's texts. So no description reaches the checked schema's writing with an
 * accumulated field of either (analysis/schema.ts CheckedSchema #writing), which states no rule of its own for them.
 *
 * - **Property:** a schema description with an accumulated field of bytes or of a search document is refused where it
 *   is decoded, at the field, as malformed.
 * - **Oracle:** the specification: an accumulated field is of a type the roster admits as accumulated.
 * - **Box, exhausted:** the field's type, bytes or a search document under the english configuration.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { refusalLoc, throwsRefused } from "#test/support/assert.ts"
import { theoryResult } from "#test/support/unit/analysis/theory/support.ts"
import {
	type Accumulated,
	accumulatedGen,
	schemaWith
} from "#test/unit/schema/accumulated-start.fixtures.ts"

/** An accumulated field of bytes or of a search document is refused where its description is decoded. */
export const anAccumulatedFieldOfBytesOrOfASearchDocumentIsRefusedWhereItIsDecoded =
	property.exhaust(finite(accumulatedGen), {
		needs: {},
		situations: ["bytes", "a search document"],
		check: (_, c: Case<Accumulated>) => (type: Accumulated) =>
			Effect.sync(() => {
				const e = throwsRefused(
					() => theoryResult(schemaWith(type)),
					"MalformedDescription",
					`an accumulated field of ${type}`
				)
				assert.deepEqual(
					refusalLoc(e).path,
					["relations", 0, "fields", "total"],
					"refused at the field, its start never read"
				)
				c.note(type)
			}),
		oracle: {
			kind: "specification",
			name: "an accumulated field is of a type the roster admits as accumulated"
		},
		box: "an accumulated field of bytes or of a search document",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/desc.ts",
				original: '\t\t\treturn !instantTyped && declaredAdmits(decl.type, "accumulated")\n',
				replacement: "\t\t\treturn !instantTyped\n",
				why: "The decoder admits an accumulated field of any type but an instant: bytes and a search document reach the checked schema, which refuses them at their start or by the textSearch capability, after the description was admitted."
			}
		]
	})
