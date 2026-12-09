/**
 * A multipart part's Content-Transfer-Encoding headers (design 6.3): the writer owns the header, so each declared one
 * is noticed in document order, whatever the casing of its name; one whose schema rules out the base64 a part is sent
 * with refuses the part where it stands (ENC-39), its schema read through `allOf`, its `$ref` target, the keywords
 * beside its `$ref` (from 3.1) and the `false` schema, and the notices before it kept.
 *
 * Oracle: design 6.3's writer-owned headers and ENC-39, with JSON Schema 2020-12's `allOf`, `$ref` and `false`.
 */
import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	transferActual,
	transferExpected,
	transferSpace
} from "#test/normalize/part-transfer-header.fixtures.ts"

/**
 * A part's Content-Transfer-Encoding headers are each noticed, and the first whose schema rules out the part's base64
 * refuses it at the keyword that does, the Content-Disposition notice before it kept.
 */
export const partTransferHeader = property.exhaust(finite(transferSpace), {
	box: "every line with boolean schemas, Content-Disposition or none, base64 or plain part, one header or two casings in either order, and every pair of their schemas",
	needs: {},
	situations: [],
	check: () => (sketch) =>
		Effect.gen(function* () {
			const actual = yield* transferActual(sketch)
			assert.deepEqual(actual, transferExpected(sketch))
		}),
	oracle: {
		kind: "specification",
		name: "design 6.3's writer-owned headers and ENC-39, with JSON Schema 2020-12's `allOf`, `$ref` and `false`"
	},
	kept: [],
	kills: [
		{
			file: "packages/cli-generator/src/normalize/bodies.ts",
			original: 'writing.base64 && folded === "content-transfer-encoding"',
			replacement: 'writing.base64 && name === "Content-Transfer-Encoding"',
			why: "A lowercase content-transfer-encoding header is never checked, so its conflicting schema leaves the base64 part kept; the property fails."
		},
		{
			file: "packages/cli-generator/src/normalize/bodies.ts",
			original: "return Step.Refused({ cause: conflict.value, findings })",
			replacement: "return Step.Refused({ cause: conflict.value, findings: [] })",
			why: "A conflict drops the notices before it, so the Content-Disposition notice is lost beside ENC-39; the property fails."
		},
		{
			file: "packages/cli-generator/src/normalize/bodies.ts",
			original: "const keyword = Arr.findFirst(flat.nodes,",
			replacement: "const keyword = Arr.findFirst(Arr.take(flat.nodes, 1),",
			why: "Only the header schema's own node is read, so a `const` in an `allOf` member or a `$ref` target conflicts with nothing; the property fails."
		},
		{
			file: "packages/cli-generator/src/normalize/bodies.ts",
			original: 'Stop.$is("False")(stop) ? Option.some(stop.at)',
			replacement: 'Stop.$is("Unread")(stop) ? Option.some(stop.at)',
			why: "A `false` transfer schema reads as admitting base64, so the part is kept; the property fails."
		}
	]
})
