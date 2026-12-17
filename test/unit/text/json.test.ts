/**
 * Iterative JSON writing (packages/text/src/json.ts writeJson, canonicalJson): preserves exact element and member
 * ordering (built order for writeJson, Unicode code-point order for canonicalJson), escapes control characters and
 * quotes per RFC 8259, round-trips through readJson, and handles deeply nested arrays and objects on small-stack
 * workers without overflowing the call stack.
 *
 * Oracle: direct string construction for each shape and readJson round-trip.
 */

import {
	canonicalJson,
	type Json,
	jsonArray,
	jsonNull,
	jsonNumber,
	jsonObject,
	readJson,
	writeJson
} from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"

type DeepShape = "array" | "object" | "alternating"

const shapes: ReadonlyArray<DeepShape> & { readonly 0: DeepShape } = [
	"array",
	"object",
	"alternating"
]

const depths = [0, 1, 3, 5_000] as const

const deepTree = (
	shape: DeepShape,
	depth: number
): { readonly value: Json; readonly expected: string } => {
	let value: Json = jsonNumber("1")
	let open = ""
	let close = ""
	for (let i = 0; i < depth; i += 1) {
		const isArray = shape === "array" || (shape === "alternating" && i % 2 === 0)
		if (isArray) {
			value = jsonArray([value])
			open = `[${open}`
			close = `${close}]`
		} else {
			value = jsonObject([["a", value]])
			open = `{"a":${open}`
			close = `${close}}`
		}
	}
	return { value, expected: `${open}1${close}` }
}

/**
 * writeJson and canonicalJson serialize flat, nested, empty, escaped, and deeply nested Json trees iteratively
 * (without call-stack recursion) and round-trip identically through readJson.
 */
export const writeJsonAndCanonicalJsonPreserveOrderAndNeverOverflowOnDeepTrees = property.exhaust(
	finite((source) => ({
		shape: source.draw(element(shapes)),
		depth: source.draw(element(depths))
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ shape, depth }) =>
				Effect.sync(() => {
					const { value, expected } = deepTree(shape, depth)
					assert.equal(writeJson(value), expected, `writeJson ${shape} depth ${depth}`)
					assert.equal(canonicalJson(value), expected, `canonicalJson ${shape} depth ${depth}`)
					const back = readJson(expected)
					assert.equal(back.tag, "Read", `readJson parses ${shape} depth ${depth}`)
					if (back.tag === "Read") {
						assert.equal(writeJson(back.value), expected, `round-trip ${shape} depth ${depth}`)
					}

					const structured = jsonObject([
						[
							"\u{10000}",
							jsonArray([true, false, jsonNull, jsonNumber("-0.5"), 'a"b\\c\n\t\u0001'])
						],
						["\uE000", jsonObject([])],
						["empty", jsonArray([])]
					])
					assert.equal(
						writeJson(structured),
						`{"\u{10000}":[true,false,null,-0.5,"a\\"b\\\\c\\n\\t\\u0001"],"\uE000":{},"empty":[]}`,
						"writeJson preserves built order and exact element order"
					)
					assert.equal(
						canonicalJson(structured),
						'{"empty":[],"\uE000":{},"' +
							'\u{10000}":[true,false,null,-0.5,"a\\"b\\\\c\\n\\t\\u0001"]}',
						"canonicalJson orders keys by Unicode code point (U+E000 before U+10000)"
					)
				}),
		oracle: {
			kind: "specification",
			name: "RFC 8259 JSON serialization, built vs Unicode code-point member order, and iterative stack-safe traversal"
		},
		box: "array, object, and alternating nesting at depths 0, 1, 3, and 5,000 plus multi-member built vs canonical objects",
		kept: [],
		kills: [
			{
				file: "packages/text/src/json.ts",
				original:
					'\t\t\tcase "JsonArray":\n\t\t\t\tparts.push("[")\n\t\t\t\tstack.push({ kind: "token", token: "]" })\n\t\t\t\tfor (let i = v.items.length - 1; i >= 0; i -= 1) {\n\t\t\t\t\tconst item = v.items[i]\n\t\t\t\t\tif (item !== undefined) {\n\t\t\t\t\t\tstack.push({ kind: "value", value: item })\n\t\t\t\t\t}\n\t\t\t\t\tif (i > 0) {\n\t\t\t\t\t\tstack.push({ kind: "token", token: "," })\n\t\t\t\t\t}\n\t\t\t\t}\n\t\t\t\tbreak',
				replacement:
					'\t\t\tcase "JsonArray":\n\t\t\t\tparts.push("[")\n\t\t\t\tv.items.forEach((item, i) => {\n\t\t\t\t\tif (i > 0) {\n\t\t\t\t\t\tparts.push(",")\n\t\t\t\t\t}\n\t\t\t\t\tparts.push(written(item, order))\n\t\t\t\t})\n\t\t\t\tparts.push("]")\n\t\t\t\tbreak',
				why: "Recursive array writing overflows the call stack on deep JSON arrays."
			},
			{
				file: "packages/text/src/json.ts",
				original: "\t\t\t\tfor (let i = v.items.length - 1; i >= 0; i -= 1) {",
				replacement: "\t\t\t\tfor (let i = 0; i < v.items.length; i += 1) {",
				why: "Pushing array items forward onto the LIFO stack reverses array element order."
			},
			{
				file: "packages/text/src/json.ts",
				original:
					'\t\t\t\t\tif (item !== undefined) {\n\t\t\t\t\t\tstack.push({ kind: "value", value: item })\n\t\t\t\t\t}\n\t\t\t\t\tif (i > 0) {\n\t\t\t\t\t\tstack.push({ kind: "token", token: "," })\n\t\t\t\t\t}',
				replacement:
					'\t\t\t\t\tif (item !== undefined) {\n\t\t\t\t\t\tstack.push({ kind: "value", value: item })\n\t\t\t\t\t}\n\t\t\t\t\tif (i < 0) {\n\t\t\t\t\t\tstack.push({ kind: "token", token: "," })\n\t\t\t\t\t}',
				why: "Omitting the comma separator produces invalid JSON for multi-element arrays."
			},
			{
				file: "packages/text/src/json.ts",
				original: "\t\t\t\tfor (let i = entries.length - 1; i >= 0; i -= 1) {",
				replacement: "\t\t\t\tfor (let i = 0; i < entries.length; i += 1) {",
				why: "Pushing object entries forward onto the LIFO stack reverses object member order."
			}
		]
	}
)
