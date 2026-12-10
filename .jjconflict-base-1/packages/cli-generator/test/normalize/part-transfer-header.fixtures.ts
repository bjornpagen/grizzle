/** What the property of part-transfer-header.test.ts reads: multipart parts with Content-Transfer-Encoding headers, and the ENC-39 rule design 6.3 states. */

import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { boolean, constant, type Gen, oneOf } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { scopeName } from "#model/diagnostic.ts"
import { strict } from "#model/entities.ts"
import { formatPointer } from "#model/pointer.ts"
import type { SpecLine } from "#model/spec-section.ts"
import { normalizeBody } from "#normalize/bodies.ts"
import { pathItemOwner } from "#normalize/parameters.ts"
import { wireText } from "#test/support/diagnostic.ts"
import { documentAt, openapiOf, resolvedAt } from "#test/support/normalizing.ts"

/** A casing of the Content-Transfer-Encoding header name; header names are case-insensitive. */
type TransferName = "Content-Transfer-Encoding" | "content-transfer-encoding"

/**
 * A Content-Transfer-Encoding header's schema: one that rules nothing out, a `const` that admits base64, or one that
 * admits `7bit` only, by a `const`, an `enum`, an `allOf` member, a `const` beside a `$ref`, a `$ref` target, or the
 * `false` schema.
 */
type TransferShape =
	| "plain"
	| "constBase64"
	| "const7bit"
	| "enum7bit"
	| "allOf7bit"
	| "refSibling7bit"
	| "refTarget7bit"
	| "false"

/**
 * One part, `file`, sent base64 or as plain text, whose Encoding Object declares a Content-Disposition header or not,
 * then its Content-Transfer-Encoding headers in document order: one, or the name in two casings.
 */
type TransferSketch = Readonly<{
	line: SpecLine
	disposition: boolean
	base64: boolean
	headers: ReadonlyArray<readonly [name: TransferName, shape: TransferShape]>
}>

const shapeGen: Gen<TransferShape> = oneOf([
	constant<TransferShape>("plain"),
	constant<TransferShape>("constBase64"),
	constant<TransferShape>("const7bit"),
	constant<TransferShape>("enum7bit"),
	constant<TransferShape>("allOf7bit"),
	constant<TransferShape>("refSibling7bit"),
	constant<TransferShape>("refTarget7bit"),
	constant<TransferShape>("false")
])

const headersGen: Gen<TransferSketch["headers"]> = (source) => {
	if (boolean(source)) {
		return [["Content-Transfer-Encoding", shapeGen(source)]]
	}

	const upperFirst = boolean(source)
	const first: TransferName = upperFirst ? "Content-Transfer-Encoding" : "content-transfer-encoding"
	const second: TransferName = upperFirst
		? "content-transfer-encoding"
		: "Content-Transfer-Encoding"
	return [
		[first, shapeGen(source)],
		[second, shapeGen(source)]
	]
}

/** Every line with boolean schemas, Content-Disposition or none, base64 or plain, and every header list. */
export const transferSpace: Gen<TransferSketch> = (source) => ({
	line: oneOf([constant<SpecLine>("3.1"), constant<SpecLine>("3.2")])(source),
	disposition: boolean(source),
	base64: boolean(source),
	headers: headersGen(source)
})

const shapeJson = (shape: TransferShape): Json => {
	switch (shape) {
		case "plain":
			return { type: "string" }
		case "constBase64":
			return { const: "base64" }
		case "const7bit":
			return { const: "7bit" }
		case "enum7bit":
			return { enum: ["7bit", "8bit"], type: "string" }
		case "allOf7bit":
			return { allOf: [{ type: "string" }, { const: "7bit" }] }
		case "refSibling7bit":
			return { $ref: "#/components/schemas/Text", const: "7bit" }
		case "refTarget7bit":
			return { $ref: "#/components/schemas/Seven" }
		case "false":
			return false
	}
}

const bodyPointer = formatPointer(["paths", "/a", "post", "requestBody"])

const media = `${bodyPointer}/content/multipart~1form-data`

const entry = `${media}/encoding/file`

const documentOf = (sketch: TransferSketch): Json =>
	documentAt(sketch.line, {
		components: { schemas: { Seven: { const: "7bit" }, Text: { type: "string" } } },
		paths: {
			"/a": {
				post: {
					requestBody: {
						content: {
							"multipart/form-data": {
								encoding: {
									file: {
										headers: Rec.fromEntries([
											...(sketch.disposition
												? [["Content-Disposition", { schema: { type: "string" } }] as const]
												: []),
											...Arr.map(sketch.headers, ([name, shape]): readonly [string, Json] => [
												name,
												{ schema: shapeJson(shape) }
											])
										])
									}
								},
								schema: {
									properties: {
										file: sketch.base64
											? { contentEncoding: "base64", type: "string" }
											: { type: "string" }
									},
									type: "object"
								}
							}
						}
					},
					responses: { "200": { description: "ok" } }
				}
			}
		}
	})

/** A finding as the model states it: code, severity, scope, pointer, related pointers and wire name. */
type Located = readonly [
	code: string,
	severity: string,
	scope: string,
	pointer: string,
	related: string,
	wire: string
]

/** Whether the multipart alternative stays, and its findings. */
type TransferModel = Readonly<{ kept: boolean; findings: ReadonlyArray<Located> }>

/**
 * Where a header's schema rules base64 out, read through its `allOf`, its `$ref` target and, from 3.1, the keywords
 * beside its `$ref`: at the first `const` or `enum` admitting no base64 in that walk, else at a `false` schema.
 */
const conflictAt = (at: string, shape: TransferShape): Option.Option<string> => {
	switch (shape) {
		case "plain":
		case "constBase64":
			return Option.none()
		case "const7bit":
		case "refSibling7bit":
			return Option.some(`${at}/schema/const`)
		case "enum7bit":
			return Option.some(`${at}/schema/enum`)
		case "allOf7bit":
			return Option.some(`${at}/schema/allOf/1/const`)
		case "refTarget7bit":
			return Option.some("/components/schemas/Seven/const")
		case "false":
			return Option.some(`${at}/schema`)
	}
}

/**
 * Design 6.3: the writer owns Content-Disposition and Content-Transfer-Encoding, each declared one noticed in document
 * order, and every Content-Transfer-Encoding header, whatever its casing, whose schema rules out the base64 a part is
 * sent with refuses the part (ENC-39) where it stands, the notices before it kept; the refused part drops the
 * alternative, its refusal reported at the media type.
 */
export const transferExpected = (sketch: TransferSketch): TransferModel => {
	const notice = (at: string): Located => [
		"ENC-03/writer-owned-header",
		"notice",
		"element",
		at,
		"",
		""
	]
	const findings: Array<Located> = sketch.disposition
		? [notice(`${entry}/headers/Content-Disposition`)]
		: []
	for (const [name, shape] of sketch.headers) {
		const at = `${entry}/headers/${name}`
		const conflict = sketch.base64 ? conflictAt(at, shape) : Option.none()
		if (Option.isSome(conflict)) {
			return {
				kept: false,
				findings: [
					...findings,
					["ENC-39/conflicting-transfer-encoding", "refusal", "element", media, conflict.value, ""]
				]
			}
		}

		findings.push(notice(at))
	}

	return { kept: true, findings }
}

/** The multipart alternative as normalizeBody gives it. */
export const transferActual = (sketch: TransferSketch) =>
	Effect.gen(function* () {
		const resolution = yield* resolvedAt(sketch.line, documentOf(sketch), [])
		const outcome = yield* normalizeBody(resolution, {
			owner: pathItemOwner,
			nonStandard: strict,
			openapi: openapiOf[sketch.line],
			pointer: bodyPointer
		})
		const model: TransferModel = {
			kept:
				outcome._tag === "Implemented" && Arr.isReadonlyArrayNonEmpty(outcome.body.alternatives),
			findings: Arr.map(outcome.diagnostics, (each): Located => [
				each.code,
				each.severity,
				scopeName(each.scope),
				String(each.pointer),
				Arr.join(
					Arr.map(each.related, (site) => String(site.pointer)),
					" "
				),
				wireText(each.scope)
			])
		}
		return model
	})
