/**
 * A parameter whose schema reaches a dynamic or recursive keyword (`$dynamicRef`, `$recursiveRef`, or a `$ref` to a
 * `$dynamicAnchor` or `$recursiveAnchor` holder) cannot be checked, so normalizeParameter refuses it, never sending it
 * unchecked: in place, in a subschema or through a chain of references, for a schema or a content entry's schema, on
 * every location, keeping its required mark so a required one raises its operation. A plain schema is built.
 *
 * Oracle: design 6.1's rule for schemas the generator cannot check, applied to the drawn parameter.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	actualOf,
	type DynamicFeature,
	dynamicFeatures,
	dynamicSpace,
	expectedOf
} from "#test/normalize/dynamic-parameter.fixtures.ts"

/**
 * A parameter reaching a dynamic keyword is refused keeping its required mark; one that reaches none is built.
 */
export const dynamicParameter = property.exhaust(finite(dynamicSpace), {
	box: "a parameter of every reach on every location and carrier, optional or required (a path parameter required), on either spec line",
	needs: {},
	situations: [
		"nowhere",
		"$dynamicRef in place",
		"$recursiveRef in place",
		"$dynamicRef in a subschema",
		"a $ref to a $dynamicAnchor holder",
		"a $ref to a $recursiveAnchor holder",
		"a $ref chain to a $dynamicAnchor holder",
		"content-entry schema",
		"path parameter",
		"header parameter",
		"required parameter refused",
		"optional parameter refused"
	] satisfies ReadonlyArray<Reached<DynamicFeature>>,
	check: (_, c: Case<DynamicFeature>) => (sketch) =>
		Effect.gen(function* () {
			c.noteAll(dynamicFeatures(sketch))
			const actual = yield* actualOf(sketch)
			assert.deepEqual(actual, expectedOf(sketch))
		}),
	oracle: {
		kind: "specification",
		name: "a schema the generator cannot check refuses its parameter, keeping required"
	},
	kept: [],
	kills: [
		{
			file: "packages/cli-generator/src/resolve/index.ts",
			original:
				',\n\t\t\t...Arr.map(methodMembers(line), (method): Field => [method, "operation", "one"])',
			replacement: "",
			why: "An operation's members are no longer walked, so a parameter's `$ref` to an anchor holder is never followed and the parameter is built unchecked; the property fails (CATCH's evidence, mutant 945327cbc8)."
		},
		{
			file: "packages/cli-generator/src/resolve/index.ts",
			original: "onSome: (own) => Result.succeed({ ...holder, base: own, openapi })",
			replacement:
				'onSome: () => Result.fail(failure("REF-12/invalid-base", { member: holder, pointer: "/$self" }))',
			why: "Every document with a base URI is read as having none, so resolution refuses every document; the property fails (CATCH's evidence, mutant 96109f34de)."
		},
		{
			file: "packages/cli-generator/src/normalize/schemas.ts",
			original:
				"\t\t\tif (reference !== undefined) {\n\t\t\t\ttargets.push(reference.target)\n\t\t\t}",
			replacement: "",
			why: "A schema's `$ref` targets are never scanned, so a parameter that reaches a dynamic keyword through a reference is built unchecked; the property fails (CATCH's evidence, mutant 8aa3a696a9)."
		}
	]
})
