/** What the property of dynamic-body.test.ts reads: form and multipart request bodies whose schema may reach a dynamic keyword, beside part rules that notice or refuse. */

import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { constant, type Gen, oneOf } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect } from "effect"
import { strict } from "#model/entities.ts"
import type { JsonObject } from "#model/json-tree.ts"
import { formatPointer } from "#model/pointer.ts"
import type { SpecLine } from "#model/spec-section.ts"
import { normalizeBody } from "#normalize/bodies.ts"
import { pathItemOwner } from "#normalize/parameters.ts"
import { documentAt, openapiOf, resolvedAt } from "#test/support/normalizing.ts"

/** Where the body schema meets a dynamic keyword, if anywhere. */
type Reach = "nowhere" | "$dynamicRef in place" | "a $ref to a $dynamicAnchor holder"

/** What the part `p`'s Encoding Object does: nothing, a notice, or a refusal that drops the alternative. */
type Fault = "none" | "notice" | "drop"

/** A form or multipart request body with one required string property `p`, its schema's reach and `p`'s fault. */
type DynamicBodySketch = Readonly<{
	line: SpecLine
	codec: "form" | "multipart"
	reach: Reach
	fault: Fault
}>

/** Every line of the 2020-12 dialect, both codecs, every reach and every fault. */
export const dynamicBodySpace: Gen<DynamicBodySketch> = (source) => ({
	line: oneOf([constant<SpecLine>("3.1"), constant<SpecLine>("3.2")])(source),
	codec: oneOf([constant<"form">("form"), constant<"multipart">("multipart")])(source),
	reach: oneOf([
		constant<Reach>("nowhere"),
		constant<Reach>("$dynamicRef in place"),
		constant<Reach>("a $ref to a $dynamicAnchor holder")
	])(source),
	fault: oneOf([constant<Fault>("none"), constant<Fault>("notice"), constant<Fault>("drop")])(
		source
	)
})

const objectSchema: JsonObject = {
	properties: { p: { type: "string" } },
	required: ["p"],
	type: "object"
}

const schemaOf = (reach: Reach): Json => {
	switch (reach) {
		case "nowhere":
			return objectSchema
		case "$dynamicRef in place":
			return { $dynamicRef: "#node", ...objectSchema }
		case "a $ref to a $dynamicAnchor holder":
			return { $ref: "#/components/schemas/Holder" }
	}
}

const mediaKey = (sketch: DynamicBodySketch): string =>
	sketch.codec === "form" ? "application/x-www-form-urlencoded" : "multipart/form-data"

/** `p`'s Encoding Object: a header a form ignores or a Content-Type header multipart ignores; a contentType that refuses it. */
const entryOf = (sketch: DynamicBodySketch): Json => {
	if (sketch.fault === "notice") {
		const name = sketch.codec === "form" ? "X-Note" : "Content-Type"
		return { headers: { [name]: { schema: { type: "string" } } } }
	}

	return { contentType: sketch.codec === "form" ? "image/png" : "not a type" }
}

const documentOf = (sketch: DynamicBodySketch): Json =>
	documentAt(sketch.line, {
		components: { schemas: { Holder: { $dynamicAnchor: "node", ...objectSchema } } },
		paths: {
			"/a": {
				post: {
					requestBody: {
						content: {
							[mediaKey(sketch)]: {
								...(sketch.fault === "none" ? {} : { encoding: { p: entryOf(sketch) } }),
								schema: schemaOf(sketch.reach)
							}
						}
					},
					responses: { "200": { description: "ok" } }
				}
			}
		}
	})

/** Whether the alternative stays, and the codes normalizeBody reports. */
type DynamicBodyModel = Readonly<{ kept: boolean; codes: ReadonlyArray<string> }>

/**
 * A body schema that applies a dynamic keyword cannot be checked, so its alternative stops before its parts are read,
 * reporting nothing (the schema stage refuses the keyword, SCH-05 or SCH-06; design 6.3); any other alternative reports its part rules' findings,
 * a refusal dropping it.
 */
export const dynamicBodyExpected = (sketch: DynamicBodySketch): DynamicBodyModel => {
	if (sketch.reach !== "nowhere") {
		return { kept: false, codes: [] }
	}

	switch (sketch.fault) {
		case "none":
			return { kept: true, codes: [] }
		case "notice":
			return {
				kept: true,
				codes: [
					sketch.codec === "form" ? "ENC-11/headers-ignored" : "ENC-11/content-type-header-ignored"
				]
			}
		case "drop":
			return {
				kept: false,
				codes: [
					sketch.codec === "form" ? "ENC-02/form-content-type" : "ENC-02/invalid-content-type"
				]
			}
	}
}

/** The body as normalizeBody gives it. */
export const dynamicBodyActual = (sketch: DynamicBodySketch) =>
	Effect.gen(function* () {
		const resolution = yield* resolvedAt(sketch.line, documentOf(sketch), [])
		const outcome = yield* normalizeBody(resolution, {
			owner: pathItemOwner,
			nonStandard: strict,
			openapi: openapiOf[sketch.line],
			pointer: formatPointer(["paths", "/a", "post", "requestBody"])
		})
		const model: DynamicBodyModel = {
			kept:
				outcome._tag === "Implemented" && Arr.isReadonlyArrayNonEmpty(outcome.body.alternatives),
			codes: Arr.map(outcome.diagnostics, (each) => each.code)
		}
		return model
	})
