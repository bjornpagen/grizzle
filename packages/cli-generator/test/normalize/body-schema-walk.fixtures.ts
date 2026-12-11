/** What the property of body-schema-walk.test.ts reads: form bodies whose schema is a `$ref` with siblings, and the rules design 6.3 and 8.5 state. */

import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { boolean, constant, type Gen, oneOf } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option } from "effect"
import { scopeName } from "#model/diagnostic.ts"
import { strict } from "#model/entities.ts"
import { formatPointer } from "#model/pointer.ts"
import type { SpecLine } from "#model/spec-section.ts"
import { normalizeBody } from "#normalize/bodies.ts"
import { pathItemOwner } from "#normalize/parameters.ts"
import { wireText } from "#test/support/diagnostic.ts"
import { documentAt, lineGen, openapiOf, resolvedAt } from "#test/support/normalizing.ts"

/**
 * A form body whose schema is `{ $ref: Base }`, Base declaring the property `p` whose Encoding entry refuses: where
 * `required: ["p"]` sits, whether `q` is declared beside the `$ref`, and where an `allOf: [false]` member sits (3.1 and
 * 3.2 only, `false` being no 3.0 schema).
 */
type WalkSketch = Readonly<{
	line: SpecLine
	required: "none" | "target" | "sibling"
	extra: boolean
	closed: "none" | "target" | "sibling"
}>

const placeGen: Gen<"none" | "target" | "sibling"> = oneOf([
	constant<"none" | "target" | "sibling">("none"),
	constant<"none" | "target" | "sibling">("target"),
	constant<"none" | "target" | "sibling">("sibling")
])

/** Every line, place of `required`, `q` and place of the `false` member. */
export const walkSpace: Gen<WalkSketch> = (source) => {
	const line = lineGen(source)
	return {
		line,
		required: placeGen(source),
		extra: boolean(source),
		closed: line === "3.0" ? "none" : placeGen(source)
	}
}

const media = formatPointer([
	"paths",
	"/a",
	"post",
	"requestBody",
	"content",
	"application/x-www-form-urlencoded"
])

const bodyPointer = formatPointer(["paths", "/a", "post", "requestBody"])

const documentOf = (sketch: WalkSketch): Json => {
	const closed: Readonly<Record<string, Json>> = { allOf: [false] }
	const required: Readonly<Record<string, Json>> = { required: ["p"] }
	return documentAt(sketch.line, {
		components: {
			schemas: {
				Base: {
					properties: { p: { type: "string" } },
					type: "object",
					...(sketch.required === "target" ? required : {}),
					...(sketch.closed === "target" ? closed : {})
				}
			}
		},
		paths: {
			"/a": {
				post: {
					requestBody: {
						content: {
							"application/x-www-form-urlencoded": {
								encoding: { p: { contentType: "not a type" } },
								schema: {
									$ref: "#/components/schemas/Base",
									...(sketch.required === "sibling" ? required : {}),
									...(sketch.extra ? { properties: { q: { type: "string" } } } : {}),
									...(sketch.closed === "sibling" ? closed : {})
								}
							}
						}
					},
					responses: { "200": { description: "ok" } }
				}
			}
		}
	})
}

/** A finding as the model states it: code, scope, pointer, related pointers and wire name. */
type Placed = readonly [code: string, scope: string, pointer: string, related: string, wire: string]

/** The form alternative normalized: its rules' targets and refused fields when it stays, and its findings. */
type WalkModel = Readonly<{
	alternative: Option.Option<
		Readonly<{ targets: ReadonlyArray<string>; refusedFields: ReadonlyArray<string> }>
	>
	findings: ReadonlyArray<Placed>
}>

/**
 * From 3.1 (JSON Schema 2020-12) the keywords beside a `$ref` apply with its target, and 3.0 ignores them; a `false`
 * member leaves no instance valid, so no property is known to be optional. `p`'s invalid contentType refuses its rule:
 * at field scope when `p` is optional, the alternative kept with `q`'s rule; dropping it, reported at the media type,
 * when `p` is required (design 8.5 rules 2 and 3).
 */
export const walkExpected = (sketch: WalkSketch): WalkModel => {
	const siblings = sketch.line !== "3.0"
	const required =
		sketch.required === "target" ||
		(sketch.required === "sibling" && siblings) ||
		sketch.closed !== "none"
	const entry = `${media}/encoding/p`
	if (required) {
		return {
			alternative: Option.none(),
			findings: [["ENC-02/invalid-content-type", "element", media, `${entry}/contentType`, ""]]
		}
	}
	return {
		alternative: Option.some({
			targets: sketch.extra && siblings ? ["q"] : [],
			refusedFields: ["p"]
		}),
		findings: [["ENC-02/invalid-content-type", "field", entry, `${entry}/contentType`, "p"]]
	}
}

/** The form alternative as normalizeBody gives it. */
export const walkActual = (sketch: WalkSketch) =>
	Effect.gen(function* () {
		const resolution = yield* resolvedAt(sketch.line, documentOf(sketch), [])
		const outcome = yield* normalizeBody(resolution, {
			owner: pathItemOwner,
			nonStandard: strict,
			openapi: openapiOf[sketch.line],
			pointer: bodyPointer
		})
		const model: WalkModel = {
			alternative:
				outcome._tag === "Implemented"
					? Option.map(Arr.head(outcome.body.alternatives), (found) => ({
							targets: Arr.map(found.encoding, (rule) =>
								rule.target.kind === "property" ? rule.target.name : `#${rule.target.index}`
							),
							refusedFields: Arr.map(found.refusedFields, String)
						}))
					: Option.none(),
			findings: Arr.map(outcome.diagnostics, (each): Placed => [
				each.code,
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
