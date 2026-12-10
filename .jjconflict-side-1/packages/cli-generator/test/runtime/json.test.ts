/**
 * JSON text reads as JSON.parse reads it (runtime/json.ts): a text RFC 8259 admits as the value it spells, each
 * object's members held in the order ECMAScript holds them, a duplicated key's last value at its first place and
 * `__proto__` an own member, a number as ECMAScript reads its digits; a reviver called on each value innermost first,
 * with each primitive's text as written, its answer of undefined deleting the member, its throw refusing the text; and
 * every text the grammar refuses refused, whatever surrounds the fault. Texts of every length up to 2^17, nested as
 * deep as they are long, read on the reader's own stacks in time linear in their length.
 *
 * Oracle: RFC 8259's grammar and ECMA-262's JSON.parse (InternalizeJSONProperty, with source text access), each value's
 * expected reading built beside its text by the drawing, its objects by CreateDataProperty (Object.fromEntries).
 *
 * The runner's workers run under --disable-proto=delete, where no assignment of `__proto__` sets a prototype, so a
 * reader that assigned the member would read alike here; json.ts's own definition of it serves a generated CLI's
 * process, which runs without that flag, and no kill stands for it.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Result } from "effect"
import { parseJson, parseRevivedJson } from "#runtime-src/runtime/json.ts"
import {
	held,
	judgedOf,
	jsonFeaturesOf,
	type JsonFeature,
	jsonSpace,
	longSpace,
	longText,
	measured,
	parsedOf,
	revivedOf,
	valueOf,
	valueWithout,
	visitsOf
} from "#test/runtime/json.fixtures.ts"

/**
 * A drawn text reads as the value it spells, by the door, the judge and a reviver alike, and a spoiled one is refused
 * by each; its budget is the runner's floor beside one steered case per aim.
 */
export const jsonReading = property.explore(jsonSpace, {
	needs: {},
	check: (_, c: Case<JsonFeature>) => (drawn) =>
		Effect.sync(() => {
			c.noteAll(jsonFeaturesOf(drawn))
			if (drawn.spoiled._tag === "Some") {
				const spoiled = drawn.spoiled.value.text
				assert.equal(Result.isFailure(parsedOf(spoiled)), true, "a spoiled text is refused")
				assert.equal(judgedOf(spoiled), false, "a spoiled text is judged no JSON text")
				assert.equal(
					Result.isFailure(revivedOf(spoiled, (_key, value) => value)),
					true,
					"a spoiled text is refused under a reviver"
				)
				return
			}
			const expected = held(valueOf(drawn.tree))
			assert.deepEqual(
				parsedOf(drawn.text),
				Result.succeed(expected),
				"the text reads as the value it spells"
			)
			assert.equal(judgedOf(drawn.text), true, "the text is judged one JSON text")
			assert.deepEqual(
				revivedOf(drawn.text, (_key, value) => value),
				Result.succeed([expected, visitsOf(drawn.tree, "")] as const),
				"a reviver is called on each value innermost first, each primitive with its text"
			)
			assert.deepEqual(
				Result.map(
					revivedOf(drawn.text, (key, value) => (key === "b" ? undefined : value)),
					([value]) => value
				),
				Result.succeed(held(valueWithout(drawn.tree, "b"))),
				"a reviver's undefined deletes the member"
			)
			assert.equal(
				Result.isFailure(
					revivedOf(drawn.text, () => {
						throw new RangeError("refused")
					})
				),
				true,
				"a reviver's throw refuses the text"
			)
		}),
	oracle: {
		kind: "specification",
		name: "RFC 8259's grammar and ECMA-262's JSON.parse with source text access, each value built beside its text"
	},
	kept: [],
	kills: [
		{
			file: "packages/cli-generator/src/runtime-src/runtime/json.ts",
			original: "return scan.done ? { value, record } : undefined",
			replacement: "return { value, record }",
			why: "Text after the value is read past, so a text of a value and more is admitted; the property fails."
		},
		{
			file: "packages/cli-generator/src/runtime-src/runtime/json.ts",
			original: "\\\\u0000-\\\\u001f]*'",
			replacement: "]*'",
			why: "A raw control character is read as a string's own, so a string holding one is admitted; the property fails."
		},
		{
			file: "packages/cli-generator/src/runtime-src/runtime/json.ts",
			original: '"-?(?:0|[1-9][0-9]*)',
			replacement: '"-?(?:[0-9]+)',
			why: "A number with a leading zero is read, which RFC 8259 refuses; the property fails."
		},
		{
			file: "packages/cli-generator/src/runtime-src/runtime/json.ts",
			original: '\t["/", "/"],\n',
			replacement: "",
			why: "The escaped solidus is refused, so a string writing one reads as no JSON text; the property fails."
		},
		{
			file: "packages/cli-generator/src/runtime-src/runtime/json.ts",
			original: "frame.records.records.set(frame.key, record)",
			replacement: "undefined",
			why: "No member's record is kept, so a reviver is called on an object's primitives without their texts; the property fails."
		},
		{
			file: "packages/cli-generator/src/runtime-src/runtime/json.ts",
			original: "place(parent.children.target, visit.name, revived)",
			replacement: "undefined",
			why: "A reviver's answer is never set, so its undefined deletes no member; the property fails."
		}
	]
})

/**
 * Every shape a scan meets, at every length from 1 to 2^17, reads as its length says, by the door and under a
 * reviver: nested as deep as it is long, on the reader's own stacks, which no depth overflows, in time linear in its
 * length, which a scan that read any part of the text again, or a walk of every path to a value, would not finish.
 */
export const jsonAtLength = property.exhaust(longSpace, {
	box: "nested arrays, nested objects, a string of escapes, an array of items and an object of members, each 2^0 to 2^17 long",
	needs: {},
	situations: [],
	check: () => (c) =>
		Effect.sync(() => {
			const text = longText(c)
			assert.deepEqual(
				Result.map(parseJson(text), (value) => measured(c, value)),
				Result.succeed(c.length),
				"the text reads as its length says"
			)
			assert.deepEqual(
				Result.map(
					parseRevivedJson(text, (_key, value) => value),
					(value) => measured(c, value)
				),
				Result.succeed(c.length),
				"the text reads as its length says under a reviver"
			)
		}),
	oracle: {
		kind: "specification",
		name: "RFC 8259's grammar: a text's depth, its string's length and its container's count, as it was written"
	},
	kept: [],
	kills: []
})
