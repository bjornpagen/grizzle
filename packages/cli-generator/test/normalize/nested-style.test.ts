/**
 * A 3.2 multipart/form-data part nesting one part by name, by position or as its item (ENC-07 to ENC-09), as
 * normalizeBody builds the nested rule: the nested part's style fields apply where its nested body, the parent's one
 * contentType, is form-urlencoded or multipart/form-data, and are ignored with a notice elsewhere (ENC-12). Applied,
 * they make its contentType ignored (ENC-13), and the rule is `text/plain` when the writer sends them as form pairs, as
 * a top-level part's is; any other style refuses the part that nests it as a part's own style refuses it (ENC-40).
 *
 * Oracle: design 6.3's nested Encoding Objects and ENC-12, ENC-13 and ENC-40, applied to the drawn body.
 */
import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	nestedStyleActual,
	nestedStyleExpected,
	nestedStyleSpace
} from "#test/normalize/nested-style.fixtures.ts"

/**
 * A nested part's style fields type its rule `text/plain`, or refuse the part nesting it, where its nested body is a
 * form one, and are ignored elsewhere.
 */
export const nestedStyle = property.exhaust(finite(nestedStyleSpace), {
	box: "a form-data part with each parent contentType, nesting one part by name, by position or as its item with each style or none, with or without its own contentType, required or not",
	needs: {},
	situations: [],
	check: () => (sketch) =>
		Effect.gen(function* () {
			const actual = yield* nestedStyleActual(sketch)
			assert.deepEqual(actual, nestedStyleExpected(sketch))
		}),
	oracle: {
		kind: "specification",
		name: "design 6.3's nested Encoding Objects with ENC-12, ENC-13 and ENC-40"
	},
	kept: [],
	kills: [
		{
			file: "packages/cli-generator/src/normalize/bodies.ts",
			original: "const typing = typingOf(node, input.actual, styled, () =>",
			replacement: "const typing = typingOf(node, input.actual, false, () =>",
			why: "A nested part's style fields are ignored under a form nested body as under any other, so its rule carries no style and a joining style refuses nothing; the property fails."
		},
		{
			file: "packages/cli-generator/src/normalize/bodies.ts",
			original:
				'(codecOf(mediaEssence(only)) === "form" || multipartKindOf(mediaEssence(only)) === "formData")',
			replacement: 'multipartKindOf(mediaEssence(only)) === "formData"',
			why: "A form-urlencoded nested body is read as no form one, so its nested part's style fields are noticed as ignored; the property fails."
		},
		{
			file: "packages/cli-generator/src/normalize/bodies.ts",
			original: "\tonly !== undefined &&\n\tmore.length === 0 &&",
			replacement: "\tonly !== undefined &&",
			why: "A parent listing multipart/form-data among two types is read as a form nested body, so style fields the specification ignores are applied; the property fails."
		},
		{
			file: "packages/cli-generator/src/normalize/bodies.ts",
			original: "\t\t\tonSuccess: ({ contentType }) => ({\n\t\t\t\tcontentType,\n",
			replacement:
				"\t\t\tonSuccess: () => ({\n\t\t\t\tcontentType: Result.getOrElse(partContentTyping(ctx.line, input, node, flat, facts, false), () => ({ contentType: [] })).contentType,\n",
			why: "A nested part sent by its style keeps the type its contentType or the table gives, not the text/plain its pairs are sent under; the property fails."
		},
		{
			file: "packages/cli-generator/src/normalize/bodies.ts",
			original: "nested: Result.all(nested.value) })",
			replacement: "nested: Result.succeed(Arr.getSuccesses(nested.value)) })",
			why: "A nested part's joining style refuses nothing, its rule left out, so the part nesting it is kept; the property fails."
		},
		{
			file: "packages/cli-generator/src/normalize/bodies.ts",
			original: "Result.all({ item: built,",
			replacement:
				"Result.all({ item: Result.succeed(built.pipe(Result.getOrElse((): ItemRule<PlainNested> => unruled))),",
			why: "A nested item's joining style refuses nothing, its rule left out, so the part nesting it is kept; the property fails."
		},
		{
			file: "packages/cli-generator/src/normalize/bodies.ts",
			original: "onFailure: () => unsupportedNestedStyle(input),",
			replacement: "onFailure: (cause) => cause,",
			why: "A nested part's ENC-40 refusal reads as a top-level part's, saying the nested part has no flag when the part nesting it has none; the property fails."
		}
	]
})
