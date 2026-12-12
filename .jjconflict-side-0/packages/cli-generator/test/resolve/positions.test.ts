/**
 * The resolver records what a reference's grammar position makes it as it walks (resolve/index.ts Position), never by
 * a pointer's text: a schema's `allOf` member reference is its target's referrer, a Path Item reference in a callback
 * named `allOf` (whose pointer ends as an `allOf` member's does) is none; and a Path Item of the entry's `paths` that
 * ends in another document is held elsewhere (PTH-10), where a webhook's or a component's is not.
 */
import { assert } from "@bjornpagen/testing/assert"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	actualOf,
	expectedOf,
	type PathItemPlace,
	places
} from "#test/resolve/positions.fixtures.ts"

/** Each place once: the records are the grammar's. */
export const recordedByPosition = property.exhaust(places, {
	box: "a Path Item reference in a callback named allOf, a path, a webhook and a component, beside one allOf schema",
	needs: {},
	situations: [
		"a callback named allOf",
		"a path",
		"a webhook",
		"a component"
	] satisfies ReadonlyArray<PathItemPlace>,
	check: (_, c: Case<PathItemPlace>) => (place) =>
		Effect.gen(function* () {
			c.note(place)
			const actual = yield* actualOf(place)
			assert.deepEqual(actual, expectedOf(place))
		}),
	oracle: {
		kind: "specification",
		name: "allOf referrers are allOf members by the grammar; PTH-10 holds the entry's paths alone"
	},
	kept: [],
	kills: [
		{
			file: "packages/cli-generator/src/resolve/index.ts",
			original: '\t\tif (\n\t\t\tsite.position === "pathsMember" &&',
			replacement:
				'\t\tif (Str.endsWith("/allOf/0")(site.pointer)) {\n\t\t\tthis.allOf.push({ site: siteKey, target: keyAt(target) })\n\t\t}\n\t\tif (\n\t\t\tsite.position === "pathsMember" &&',
			why: "A site is read as an allOf member by its pointer's text, as isAllOfMember read it, whatever kind of reference stands there, so a callback named allOf counts among its target's referrers; the property fails."
		},
		{
			file: "packages/cli-generator/src/resolve/index.ts",
			original: 'enqueue(members, value, at, kind === "paths" ? "pathsMember" : "other")',
			replacement: 'enqueue(members, value, at, "pathsMember")',
			why: "Every member a Path Item map holds (a callback's) is read as a path, so its reference into another document is refused as PTH-10; the property fails."
		}
	]
})
