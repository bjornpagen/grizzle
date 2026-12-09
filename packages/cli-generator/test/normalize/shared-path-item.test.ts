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
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	actualOf,
	expectedOf,
	type SharedFeature,
	sharedFeatures,
	sharedSpace
} from "#test/normalize/shared-path-item.fixtures.ts"

/** Each use of a shared path item is an operation of its own: its origin, its parameters' outcomes, its refusals. */
export const sharedPathItem = property.explore(sharedSpace, {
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
	kept: [
		{
			token: ReplayToken(
				"packages/cli-generator/test/normalize/shared-path-item.test.ts#sharedPathItem:f.0:0.0.0.0"
			),
			reason:
				"two 3.1 paths referencing one component path item: both operations took the item's target pointer as their origin, /components/pathItems/Shared/get, where each stands at its own /paths/<path>/get (operations.ts assembleOne; neon-r2 cg-normalize#5)",
			since: "2026-12-09"
		},
		{
			token: ReplayToken(
				"packages/cli-generator/test/normalize/shared-path-item.test.ts#sharedPathItem:f.1:0.0.0.1.1.0"
			),
			reason:
				"two 3.1 paths referencing one component path item whose get's one parameter is refused: the second operation read the first's cached outcome, so its STY-40 named /a and /b had none (operations.ts parameterOutcome cached operation-level entries by their target pointer; neon-r2 cg-normalize#5)",
			since: "2026-12-09"
		}
	],
	budget: { floor: 10, steered: 64 },
	kills: [
		{
			file: "packages/cli-generator/src/normalize/operations.ts",
			original: "\t\torigin: { document: resolution.document, pointer: raw.site },",
			replacement: "\t\torigin: { document: resolution.document, pointer: raw.pointer },",
			why: "An operation's origin is where its object stands, so every use of a shared path item has one origin; the property fails on its first kept case."
		},
		{
			file: "packages/cli-generator/src/normalize/operations.ts",
			original: '\tif (entry.level === "operation") {',
			replacement: "\tif (false) {",
			why: "An operation's own parameter is cached by where it stands, so a second use of a shared path item reads the first's outcome and its refusals name the first operation; the property fails on its second kept case."
		}
	]
})
