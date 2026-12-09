/**
 * A form or multipart request body alternative whose schema applies a dynamic keyword (`$dynamicRef` in place, or a
 * `$ref` to a `$dynamicAnchor` holder) cannot be checked, so normalizeBody stops it before reading its parts and reports
 * nothing of them, whether they notice or refuse; the schema stage refuses the keyword where the schema holds it
 * (SCH-05, SCH-06). Any other alternative reports its parts.
 *
 * Oracle: design 6.3's rule for schemas the generator cannot check, applied to the drawn body.
 */
import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	dynamicBodyActual,
	dynamicBodyExpected,
	dynamicBodySpace
} from "#test/normalize/dynamic-body.fixtures.ts"

/**
 * An alternative whose schema reaches a dynamic keyword stops with no finding of its parts; any other reports them.
 */
export const dynamicBody = property.exhaust(finite(dynamicBodySpace), {
	box: "a form or multipart body on 3.1 and 3.2, its schema reaching a dynamic keyword or not, its part noticed, refused or neither",
	needs: {},
	situations: [],
	check: () => (sketch) =>
		Effect.gen(function* () {
			const actual = yield* dynamicBodyActual(sketch)
			assert.deepEqual(actual, dynamicBodyExpected(sketch))
		}),
	oracle: {
		kind: "specification",
		name: "a body schema the generator cannot check stops its alternative before its parts are read"
	},
	kept: [],
	kills: [
		{
			file: "packages/cli-generator/src/normalize/bodies.ts",
			original: "if (Arr.some(read, (site) => appliesDynamicKeyword(resolution, site))) {",
			replacement: "if (Arr.some(read, () => false)) {",
			why: "A body schema applying a dynamic keyword is read as any other, so its alternative is kept unchecked; the property fails."
		},
		{
			file: "packages/cli-generator/src/normalize/bodies.ts",
			original:
				"const read = [...Option.toArray(sites.schema), ...Option.toArray(sites.itemSchema)]",
			replacement: "const read = Option.toArray(sites.itemSchema)",
			why: "A body's schema is not among the sites read for a dynamic keyword, so a dynamic one is not seen and its alternative is kept unchecked; the property fails."
		}
	]
})
