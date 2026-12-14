/** What the property of nested-style.test.ts reads: a 3.2 form-data part nesting one part that gives style fields or none, under a nested body that is a form one or not. */

import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { boolean, constant, type Gen, oneOf } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option } from "effect"
import { scopeName } from "#model/diagnostic.ts"
import { nestedItemOf, nestedRulesOf, strict } from "#model/entities.ts"
import { formatPointer } from "#model/pointer.ts"
import { normalizeBody } from "#normalize/bodies.ts"
import { pathItemOwner } from "#normalize/parameters.ts"
import { wireText } from "#test/support/diagnostic.ts"
import { documentAt, openapiOf, resolvedAt } from "#test/support/normalizing.ts"

/** The parent part's contentType: one form body, one other multipart body, or a list of two. */
type Parent =
	| "multipart/form-data"
	| "application/x-www-form-urlencoded"
	| "multipart/mixed"
	| "multipart/form-data, multipart/mixed"

/** The nested part's style fields: none, the two the writer sends as form pairs, or two that join values. */
type Style = "none" | "form exploded" | "allowReserved alone" | "spaceDelimited" | "form unexploded"

/** Where the nested part stands: by name (`encoding`), by position (`prefixEncoding`), or as the item (`itemEncoding`). */
type Nesting = "name" | "prefix" | "item"

/**
 * A 3.2 multipart/form-data body whose one property `batch` (required or not) has the parent contentType and nests
 * one part, which gives the style fields and, or not, a contentType of its own.
 */
type NestedStyleSketch = Readonly<{
	parent: Parent
	style: Style
	contentType: boolean
	nesting: Nesting
	required: boolean
}>

/** Every parent, style, nesting and requirement, with and without the nested contentType. */
export const nestedStyleSpace: Gen<NestedStyleSketch> = (source) => ({
	parent: oneOf([
		constant<Parent>("multipart/form-data"),
		constant<Parent>("application/x-www-form-urlencoded"),
		constant<Parent>("multipart/mixed"),
		constant<Parent>("multipart/form-data, multipart/mixed")
	])(source),
	style: oneOf([
		constant<Style>("none"),
		constant<Style>("form exploded"),
		constant<Style>("allowReserved alone"),
		constant<Style>("spaceDelimited"),
		constant<Style>("form unexploded")
	])(source),
	contentType: boolean(source),
	nesting: oneOf([
		constant<Nesting>("name"),
		constant<Nesting>("prefix"),
		constant<Nesting>("item")
	])(source),
	required: boolean(source)
})

const styleJson: Readonly<Record<Style, Readonly<Record<string, Json>>>> = {
	none: {},
	"form exploded": { explode: true, style: "form" },
	"allowReserved alone": { allowReserved: true },
	spaceDelimited: { style: "spaceDelimited" },
	"form unexploded": { explode: false, style: "form" }
}

const partSchema: Readonly<Record<Nesting, Json>> = {
	name: { properties: { note: { type: "string" } }, type: "object" },
	prefix: { prefixItems: [{ type: "string" }], type: "array" },
	item: { items: { type: "string" }, type: "array" }
}

const nestingField: Readonly<Record<Nesting, (entry: Json) => Readonly<Record<string, Json>>>> = {
	name: (entry) => ({ encoding: { note: entry } }),
	prefix: (entry) => ({ prefixEncoding: [entry] }),
	item: (entry) => ({ itemEncoding: entry })
}

const media = formatPointer([
	"paths",
	"/a",
	"post",
	"requestBody",
	"content",
	"multipart/form-data"
])

const parentEntry = `${media}/encoding/batch`

const nestedEntry: Readonly<Record<Nesting, string>> = {
	name: `${parentEntry}/encoding/note`,
	prefix: `${parentEntry}/prefixEncoding/0`,
	item: `${parentEntry}/itemEncoding`
}

const documentOf = (sketch: NestedStyleSketch): Json =>
	documentAt("3.2", {
		paths: {
			"/a": {
				post: {
					requestBody: {
						content: {
							"multipart/form-data": {
								encoding: {
									batch: {
										contentType: sketch.parent,
										...nestingField[sketch.nesting]({
											...(sketch.contentType ? { contentType: "text/csv" } : {}),
											...styleJson[sketch.style]
										})
									}
								},
								schema: {
									properties: { batch: partSchema[sketch.nesting] },
									...(sketch.required ? { required: ["batch"] } : {}),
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

/** A finding as the model states it: code, severity, scope, pointer, related pointers, wire name and message. */
type Located = readonly [
	code: string,
	severity: string,
	scope: string,
	pointer: string,
	related: string,
	wire: string,
	message: string
]

/** The nested rule as the model states it: its target and contentType. */
type NestedRule = readonly [target: string, contentType: ReadonlyArray<string>]

/** The alternative, kept with `batch`'s nested rule or `batch` refused, or dropped; and the findings. */
type NestedStyleModel = Readonly<{
	alternative: Option.Option<
		Readonly<{ nested: Option.Option<NestedRule>; refusedFields: ReadonlyArray<string> }>
	>
	findings: ReadonlyArray<Located>
}>

/** The ENC-40 message of a nested part, which names it by its name or position and says the part nesting it has no flag. */
const joinsMessage = (nesting: Nesting): string =>
	`The nested part "${nesting === "name" ? "note" : "position 0"}" uses a style that joins its values into one, which is not supported; the part that nests it has no flag.`

/**
 * ENC-12: a nested part's style fields apply where its nested body (its parent's one contentType) is form-urlencoded
 * or multipart/form-data, and are ignored with a notice elsewhere. Applied, they make its contentType ignored (ENC-13,
 * noticed when given), and the writer sends only `form` with explode, as pairs under `text/plain`, the rule's type; any
 * other style refuses the part that nests it, at field scope beside its kept alternative, or dropping the alternative
 * when it is required (ENC-40). Without style fields the part is typed by its contentType or the table (ENC-20,
 * `text/plain`).
 */
export const nestedStyleExpected = (sketch: NestedStyleSketch): NestedStyleModel => {
	const styled =
		sketch.parent === "multipart/form-data" || sketch.parent === "application/x-www-form-urlencoded"
	const given = sketch.style !== "none"
	const honored = styled && given
	const pairs = sketch.style === "form exploded" || sketch.style === "allowReserved alone"
	const at = nestedEntry[sketch.nesting]
	const target = sketch.nesting === "name" ? "note" : "#0"
	const notices: ReadonlyArray<Located> = [
		...(given && !styled
			? [["ENC-12/style-ignored", "notice", "element", at, "", "", ""] as const]
			: []),
		...(honored && sketch.contentType
			? [["ENC-13/content-type-ignored", "notice", "element", at, "", "", ""] as const]
			: [])
	]
	if (honored && !pairs) {
		const refusal = (scope: string, pointer: string, wire: string): Located =>
			[
				"ENC-40/unsupported-part-style",
				"refusal",
				scope,
				pointer,
				at,
				wire,
				joinsMessage(sketch.nesting)
			] as const
		return sketch.required
			? { alternative: Option.none(), findings: [...notices, refusal("element", media, "")] }
			: {
					alternative: Option.some({ nested: Option.none(), refusedFields: ["batch"] }),
					findings: [...notices, refusal("field", parentEntry, "batch")]
				}
	}

	const contentType = honored || !sketch.contentType ? ["text/plain"] : ["text/csv"]
	return {
		alternative: Option.some({
			nested: Option.some([target, contentType] as const),
			refusedFields: []
		}),
		findings: notices
	}
}

/** The body as normalizeBody gives it: `batch`'s nested rule, by name, by position or as the item. */
export const nestedStyleActual = (sketch: NestedStyleSketch) =>
	Effect.gen(function* () {
		const resolution = yield* resolvedAt("3.2", documentOf(sketch), [])
		const outcome = yield* normalizeBody(resolution, {
			owner: pathItemOwner,
			nonStandard: strict,
			openapi: openapiOf["3.2"],
			pointer: formatPointer(["paths", "/a", "post", "requestBody"])
		})
		const model: NestedStyleModel = {
			alternative:
				outcome._tag === "Implemented"
					? Option.map(Arr.head(outcome.body.alternatives), (found) => ({
							nested: Option.map(
								Arr.findFirst(found.encoding, (rule) => rule.target.kind === "property"),
								(rule) => {
									const nested =
										sketch.nesting === "item"
											? Option.getOrUndefined(nestedItemOf(rule))
											: nestedRulesOf(rule)[0]
									return [
										nested === undefined
											? "none"
											: nested.target.kind === "property"
												? nested.target.name
												: `#${nested.target.index}`,
										Arr.map(nested?.contentType ?? [], String)
									] as const
								}
							),
							refusedFields: Arr.map(found.refusedFields, String)
						}))
					: Option.none(),
			findings: Arr.map(outcome.diagnostics, (each): Located => [
				each.code,
				each.severity,
				scopeName(each.scope),
				String(each.pointer),
				Arr.join(
					Arr.map(each.related, (site) => String(site.pointer)),
					" "
				),
				wireText(each.scope),
				each.code === "ENC-40/unsupported-part-style" ? each.message : ""
			])
		}
		return model
	})
