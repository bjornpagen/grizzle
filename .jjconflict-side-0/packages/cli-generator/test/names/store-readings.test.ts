/**
 * The names stage reads a stored schema through its whole `$ref` and `allOf` walk (names/flatten.ts storeGraph over
 * model/schema-graph.ts flattenSchema), so a 3.0 field's read-only mark, a multipart part's or a JSON field's password
 * and a parameter's boolean, integer or string-list type decide alike whether they sit on the schema, past one or two
 * `$ref` hops, or in an `allOf` member.
 *
 * Oracle: JSON Schema's conjunction of a schema with its `$ref` targets and `allOf` members, and design 4.5 and 13.1
 * R4's readings of it.
 */
import { assert } from "@bjornpagen/testing/assert"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	actualOf,
	expectedOf,
	type StoreFeature,
	storeFeatures,
	storeSpace
} from "#test/names/store-readings.fixtures.ts"

/** A reading decides alike wherever its keyword sits in the schema's walk. */
export const storeReadings = property.exhaust(storeSpace, {
	box: "a read-only, password, boolean, integer or string-list keyword on the schema, one or two $ref hops away, or in an allOf member",
	needs: {},
	situations: [
		"read-only field two hops",
		"read-only field allOf",
		"password part allOf",
		"password part two hops",
		"password field allOf",
		"boolean parameter allOf",
		"integer parameter allOf",
		"list parameter allOf",
		"list parameter two hops"
	],
	check: (_, k: Case<StoreFeature>) => (c) =>
		Effect.sync(() => {
			k.noteAll(storeFeatures(c))
			assert.deepEqual(actualOf(c), expectedOf(c))
		}),
	oracle: {
		kind: "specification",
		name: "JSON Schema's conjunction through $ref and allOf, read by design 4.5 and 13.1 R4"
	},
	kept: [],
	kills: [
		{
			file: "packages/cli-generator/src/names/flatten.ts",
			original:
				"\tArr.some(flattenSchema(ctx.graph, site).nodes, ({ keywords }) => keywords.readOnly === true)",
			replacement:
				"\tArr.some(Arr.take(flattenSchema(ctx.graph, site).nodes, 2), ({ keywords }) => keywords.readOnly === true)",
			why: "Read-only is read on the schema and its first `$ref` target alone, so a field two hops from its read-only schema is offered on 3.0; the property fails (neon-r2 cg-names-check#3, case J)."
		},
		{
			file: "packages/cli-generator/src/names/flatten.ts",
			original: "\tif (ctx.fileParts && isPasswordString(ctx, site)) {",
			replacement: "\tif (false) {",
			why: "A multipart part's password is read nowhere but its leaf, so an allOf of a string and a password format is no file part; the property fails (neon-r2 cg-names-check#3, case I)."
		},
		{
			file: "packages/cli-generator/src/names/flatten.ts",
			original: "const items = firstLocated(nodes, (keywords) => keywords.items)",
			replacement: "const items = firstLocated(Arr.take(nodes, 1), (keywords) => keywords.items)",
			why: "An array parameter's items are read on its own schema alone, as api.ts's chain walk read them, so a list whose items sit past a `$ref` or in an allOf member is one string; the property fails."
		}
	]
})
