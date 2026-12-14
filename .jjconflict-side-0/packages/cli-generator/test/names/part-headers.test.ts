/**
 * Design 4.5 and 6.3's part header flags (names/plan.ts draftPartHeaders): a multipart part's declared header is the
 * flag `--<part>-<header>`, folded as every flag is, its fold notices reported, one flag across media only when it is
 * the same flag under each (its input and its value's form), any other same-named pair a collision, and a header
 * name with nothing to fold refused by the plan, never left for the emitter to refuse.
 *
 * Oracle: design 4.5's flag rules over a body of two form-data media, each with a binary part whose Encoding rule
 * types one header.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	actualOf,
	expectedOf,
	type PartHeaderFeature,
	partHeaderFeatures,
	partHeaderSpace
} from "#test/names/part-headers.fixtures.ts"

/** A part header's flag is one flag across media only when it is the same flag under each. */
export const partHeaders = property.exhaust(partHeaderSpace, {
	box: "a part header named X-Tag, 2x or ~, typed boolean, integer, string or a list of strings under each of two form-data media",
	needs: {},
	situations: [
		"one flag for both media",
		"a header typed apart refused",
		"a digit-led header noticed",
		"a header with nothing to fold refused"
	] satisfies ReadonlyArray<Reached<PartHeaderFeature>>,
	check: (_, k: Case<PartHeaderFeature>) => (c) =>
		Effect.gen(function* () {
			k.noteAll(partHeaderFeatures(c))
			const actual = yield* actualOf(c)
			assert.deepEqual(actual, expectedOf(c))
		}),
	oracle: {
		kind: "specification",
		name: "design 4.5's flag rules for a multipart part's declared header across media"
	},
	kept: [],
	kills: [
		{
			file: "packages/cli-generator/src/names/plan.ts",
			original:
				"\t\t\t\t\tknown.header.serialization.kind === header.serialization.kind &&\n\t\t\t\t\tsameInput(known.input, input)\n",
			replacement: "\t\t\t\t\tknown.header.serialization.kind === header.serialization.kind\n",
			why: "A header boolean under one medium and a string under another is merged into one flag, so the string medium can send only true or false; the property fails (neon-r2 cg-names-check#4, case K)."
		},
		{
			file: "packages/cli-generator/src/names/parameter-input.ts",
			original: '\t\t\treturn right._tag === "String" && right.repeated === left.repeated\n',
			replacement: '\t\t\treturn right._tag === "String"\n',
			why: "A header given once per item under one medium and once under the other is merged into one flag, which reads it at the first medium's cardinality; the property fails."
		},
		{
			file: "packages/cli-generator/src/names/plan.ts",
			original: "\t\tnotes: option.notes,\n",
			replacement: "\t\tnotes: [],\n",
			why: "A part header's fold notes are dropped, so a digit-led header's `n` prefix is never noticed; the property fails (neon-r2 cg-names-check#4, case K2)."
		}
	]
})
