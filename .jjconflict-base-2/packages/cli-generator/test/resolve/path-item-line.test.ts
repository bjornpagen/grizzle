/**
 * The resolver reads a Path Item by its document's line (resolve/index.ts grammar, model/path-item.ts methodMembers):
 * `query` is an operation it walks on 3.2 alone, so an unanswered reference inside a `query` refuses a 3.2 set and is
 * no field of a 3.0 or 3.1 one, where a `get` is walked on every line.
 */
import { assert } from "@bjornpagen/testing/assert"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	actualOf,
	expectedOf,
	type PathItemCase,
	pathItemCases
} from "#test/resolve/path-item-line.fixtures.ts"

type PathItemFeature = `${PathItemCase["method"]} on ${PathItemCase["line"]}`

/** Each line with each method once: the Path Item's member is walked as its line's grammar says. */
export const pathItemsByLine = property.exhaust(pathItemCases, {
	box: "a Path Item holding get or query, under an entry of 3.0, 3.1 and 3.2",
	needs: {},
	situations: [
		"get on 3.0",
		"get on 3.1",
		"get on 3.2",
		"query on 3.0",
		"query on 3.1",
		"query on 3.2"
	] satisfies ReadonlyArray<PathItemFeature>,
	check: (_, c: Case<PathItemFeature>) => (pathItem) =>
		Effect.gen(function* () {
			c.note(`${pathItem.method} on ${pathItem.line}`)
			const actual = yield* actualOf(pathItem)
			assert.deepEqual(actual, expectedOf(pathItem))
		}),
	oracle: {
		kind: "specification",
		name: "a Path Item's operations are its line's methods: query on 3.2 only"
	},
	kept: [],
	kills: [
		{
			file: "packages/cli-generator/src/resolve/index.ts",
			original: '...Arr.map(methodMembers(line), (method): Field => [method, "operation", "one"])',
			replacement:
				'...Arr.map(methodMembers("3.2"), (method): Field => [method, "operation", "one"])',
			why: "Every line's Path Item walks query as an operation, as it did, so a 3.1 set is refused for a reference no 3.1 field holds; the property fails."
		}
	]
})
