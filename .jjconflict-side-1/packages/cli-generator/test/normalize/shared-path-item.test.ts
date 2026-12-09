/**
 * Paths that share one path item through a `$ref` (design 2.2): each path's operation is its own, its origin its use
 * site under `/paths`, while each reads the one object the references reach. A parameter of the shared item's
 * operation is read for each operation that uses it, its refusals naming that operation, so one operation's outcome is
 * never another's, and an operation refused for a required parameter is refused at its own use site.
 *
 * Oracle: the Path Item and Reference Objects' reading, applied to the drawn paths and parameters.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	actualOf,
	expectedOf,
	type SharedFeature,
	sharedFeatures,
	sharedSpace
} from "#test/normalize/shared-path-item.fixtures.ts"

/** Each use of a shared path item is an operation of its own: its origin, its parameters' outcomes, its refusals. */
export const sharedPathItem = property.exhaust(sharedSpace, {
	box: "two or three paths of 3.1 or 3.2 sharing one path item, with or without one in place, its get declaring up to two query parameters, each refused or read and required or not",
	needs: {},
	situations: [
		"three uses of one path item",
		"a refused parameter of a shared operation",
		"a shared operation refused for its required parameter",
		"a path item in place beside the shared one"
	] satisfies ReadonlyArray<Reached<SharedFeature>>,
	check: (_, c: Case<SharedFeature>) => (sketch) =>
		Effect.gen(function* () {
			c.noteAll(sharedFeatures(sketch))
			const actual = yield* actualOf(sketch)
			assert.deepEqual(actual, expectedOf(sketch))
		}),
	oracle: {
		kind: "specification",
		name: "the Path Item and Reference Objects' reading, applied to the drawn paths and parameters"
	},
	kept: [],
	kills: [
		{
			file: "packages/cli-generator/src/normalize/operations.ts",
			original: "\t\torigin: { document: resolution.document, pointer: raw.site },",
			replacement: "\t\torigin: { document: resolution.document, pointer: raw.pointer },",
			why: "An operation's origin is where its object stands, so every use of a shared path item has one origin; the property fails."
		},
		{
			file: "packages/cli-generator/src/normalize/operations.ts",
			original: '\tif (entry.level === "operation") {',
			replacement: "\tif (false) {",
			why: "An operation's own parameter is cached by where it stands, so a second use of a shared path item reads the first's outcome and its refusals name the first operation; the property fails."
		}
	]
})
