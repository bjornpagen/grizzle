/**
 * A request body schema read through its `$ref` and `allOf` graph (design 6.3, 8.5): from 3.1 (JSON Schema 2020-12) the
 * keywords beside a `$ref` apply with its target, so a sibling `properties` declares a form property and a sibling
 * `required` makes one required; 3.0 ignores them. A `false` member, in the target or beside the `$ref`, leaves the walk
 * unable to know the schema's requirements, so every property counts as required and a refused one drops the
 * alternative.
 *
 * Oracle: JSON Schema 2020-12's `$ref` rule and design 8.5's property rules, applied to the drawn body.
 */
import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { walkActual, walkExpected, walkSpace } from "#test/normalize/body-schema-walk.fixtures.ts"

/**
 * A form body whose schema is a `$ref` with siblings keeps the rules and refuses the properties its whole schema
 * declares, its sibling keywords read on 3.1 and 3.2 only, and a `false` member makes every property required.
 */
export const bodySchemaWalk = property.exhaust(finite(walkSpace), {
	box: "every line, place of `required`, sibling property and place of a `false` member",
	needs: {},
	situations: [],
	check: () => (sketch) =>
		Effect.gen(function* () {
			const actual = yield* walkActual(sketch)
			assert.deepEqual(actual, walkExpected(sketch))
		}),
	oracle: {
		kind: "specification",
		name: "JSON Schema 2020-12's `$ref` rule and design 8.5's property rules, applied to the drawn body"
	},
	kept: [],
	kills: [
		{
			file: "packages/cli-generator/src/model/schema-graph.ts",
			original: 'const own = keywords.ref._tag === "Inline" || graph.siblings',
			replacement: 'const own = keywords.ref._tag === "Inline"',
			why: "The keywords beside a `$ref` are never read, so a 3.1 sibling `properties` declares nothing and a sibling `required` leaves its property optional; the property fails."
		},
		{
			file: "packages/cli-generator/src/model/schema-graph.ts",
			original: "\t\treturn Result.fail(Stop.False({ at }))",
			replacement: "\t\treturn Result.succeed(noKeywords)",
			why: "A `false` member reads as declaring nothing, so the walk counts its schema's requirements known and a refused property optional; the property fails."
		},
		{
			file: "packages/cli-generator/src/normalize/bodies.ts",
			original: "\tArr.isReadonlyArrayNonEmpty(flat.stops) ||\n",
			replacement: "\t",
			why: "An incomplete walk's requirements are read as known, so a refused property under a `false` member is optional; the property fails."
		},
		{
			file: "packages/cli-generator/src/normalize/document-set.ts",
			original: 'siblings: resolution.line !== "3.0"',
			replacement: "siblings: true",
			why: "3.0 reads the keywords beside a `$ref`, which it ignores, so a sibling `required` drops the alternative; the property fails."
		}
	]
})
