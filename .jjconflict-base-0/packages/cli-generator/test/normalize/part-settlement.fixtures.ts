/** What the property of part-settlement.test.ts reads: form, multipart and querystring form parts whose rules refuse, and the property rules design 8.5 states. */

import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { boolean, constant, type Gen, oneOf } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option, Record as Rec, String as Str } from "effect"
import type { Diagnostic } from "#model/diagnostic.ts"
import { scopeName } from "#model/diagnostic.ts"
import type { EncodingRule } from "#model/entities.ts"
import { strict } from "#model/entities.ts"
import { formatPointer } from "#model/pointer.ts"
import type { SpecLine } from "#model/spec-section.ts"
import { FormContentOutcome, formContentRules, normalizeBody } from "#normalize/bodies.ts"
import { pathItemOwner } from "#normalize/parameters.ts"
import { wireText } from "#test/support/diagnostic.ts"
import { documentAt, openapiOf, resolvedAt } from "#test/support/normalizing.ts"

/** Where the parts are read: a form request body, a `multipart/form-data` request body, or a 3.2 `querystring` parameter's form content. */
type Carrier = "form" | "multipart" | "querystring"

/**
 * What a part's Encoding Object does to its rule: nothing (the part has none); refuses it by a cause its property can
 * carry at `field` scope (a form contentType other than the table's, a multipart style the writer cannot send); or
 * refuses it by one no field carries (a multipart contentType that is no media range).
 */
type Fault = "none" | "field" | "hard"

/** Three string properties, `a`, `b` and `c` in that order, each required or not with its fault. */
type SettlementSketch = Readonly<{
	line: SpecLine
	carrier: Carrier
	properties: ReadonlyArray<readonly [required: boolean, fault: Fault]>
}>

const names = ["a", "b", "c"] as const

const faultGen = (carrier: Carrier): Gen<Fault> =>
	carrier === "multipart"
		? oneOf([constant<Fault>("none"), constant<Fault>("field"), constant<Fault>("hard")])
		: oneOf([constant<Fault>("none"), constant<Fault>("field")])

/** Every carrier, on 3.1 and 3.2 (querystring is 3.2's), and every requirement and fault of three properties. */
export const settlementSpace: Gen<SettlementSketch> = (source) => {
	const carrier = oneOf([
		constant<Carrier>("form"),
		constant<Carrier>("multipart"),
		constant<Carrier>("querystring")
	])(source)
	const line =
		carrier === "querystring"
			? "3.2"
			: oneOf([constant<SpecLine>("3.1"), constant<SpecLine>("3.2")])(source)
	const fault = faultGen(carrier)
	return {
		line,
		carrier,
		properties: Arr.map(names, () => [boolean(source), fault(source)] as const)
	}
}

const mediaKey = (carrier: Carrier): string =>
	carrier === "multipart" ? "multipart/form-data" : "application/x-www-form-urlencoded"

const mediaOf = (sketch: SettlementSketch): string =>
	sketch.carrier === "querystring"
		? formatPointer([
				"paths",
				"/a",
				"get",
				"parameters",
				"0",
				"content",
				"application/x-www-form-urlencoded"
			])
		: `/paths/~1a/post/requestBody/content/${Str.replace("/", "~1")(mediaKey(sketch.carrier))}`

const faultJson = (carrier: Carrier, fault: Exclude<Fault, "none">): Json => {
	if (fault === "hard") {
		return { contentType: "not a type" }
	}

	return carrier === "multipart" ? { style: "spaceDelimited" } : { contentType: "image/png" }
}

const documentOf = (sketch: SettlementSketch): Json => {
	const parts = Arr.zip(names, sketch.properties)
	const media: Json = {
		encoding: Rec.fromEntries(
			Arr.flatMap(parts, ([name, [, fault]]): ReadonlyArray<readonly [string, Json]> =>
				fault === "none" ? [] : [[name, faultJson(sketch.carrier, fault)]]
			)
		),
		schema: {
			properties: Rec.fromEntries(Arr.map(names, (name) => [name, { type: "string" }] as const)),
			type: "object",
			...(Arr.some(sketch.properties, ([required]) => required)
				? {
						required: Arr.flatMap(parts, ([name, [required]]) => (required ? [name] : []))
					}
				: {})
		}
	}
	const responses = { "200": { description: "ok" } }
	const operation: Json =
		sketch.carrier === "querystring"
			? {
					get: {
						parameters: [
							{ content: { [mediaKey("querystring")]: media }, in: "querystring", name: "q" }
						],
						responses
					}
				}
			: { post: { requestBody: { content: { [mediaKey(sketch.carrier)]: media } }, responses } }
	return documentAt(sketch.line, { paths: { "/a": operation } })
}

/** A finding as the model states it: code, severity, scope, pointer, related pointers and wire name. */
type Located = readonly [
	code: string,
	severity: string,
	scope: string,
	pointer: string,
	related: string,
	wire: string
]

/** Whether the alternative or content entry stays, the properties it keeps a rule for and refuses at `field` scope, and its findings. */
type SettlementModel = Readonly<{
	kept: boolean
	rules: ReadonlyArray<string>
	refusedFields: ReadonlyArray<string>
	findings: ReadonlyArray<Located>
}>

/** A refused part's code and the keyword it stands at. */
const causeOf = (
	carrier: Carrier,
	fault: Exclude<Fault, "none">,
	entry: string
): readonly [code: string, at: string] => {
	if (fault === "hard") {
		return ["ENC-02/invalid-content-type", `${entry}/contentType`]
	}

	return carrier === "multipart"
		? ["ENC-40/unsupported-part-style", entry]
		: ["ENC-02/form-content-type", `${entry}/contentType`]
}

/**
 * Design 8.5 rules 2, 3 and 11 over every part, whatever their order: a part refused by a cause no field carries, or a
 * refused property counted as required (every property of a `querystring` entry, design 6.1), drops the alternative,
 * each part's refusal then reported at the media type with its keyword related; otherwise each refused property is
 * refused at `field` scope at its Encoding entry, named by its wire name, and only the rest keep a rule.
 */
export const settlementExpected = (sketch: SettlementSketch): SettlementModel => {
	const media = mediaOf(sketch)
	const parts = Arr.zip(names, sketch.properties)
	const drops = Arr.some(
		parts,
		([, [required, fault]]) =>
			fault === "hard" || (fault === "field" && (required || sketch.carrier === "querystring"))
	)
	const findings = Arr.flatMap(parts, ([name, [, fault]]): ReadonlyArray<Located> => {
		if (fault === "none") {
			return []
		}

		const entry = `${media}/encoding/${name}`
		const [code, at] = causeOf(sketch.carrier, fault, entry)
		return [
			drops
				? [code, "refusal", "element", media, at, ""]
				: [code, "refusal", "field", entry, at === entry ? "" : at, name]
		]
	})
	const named = (fault: Fault) =>
		drops ? [] : Arr.flatMap(parts, ([name, [, each]]) => (each === fault ? [name] : []))

	return { kept: !drops, rules: named("none"), refusedFields: named("field"), findings }
}

const locatedOf = (diagnostics: ReadonlyArray<Diagnostic>): ReadonlyArray<Located> =>
	Arr.map(diagnostics, (each): Located => [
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

const targetsOf = (rules: ReadonlyArray<EncodingRule>): ReadonlyArray<string> =>
	Arr.map(rules, ({ target }) => (target.kind === "property" ? target.name : `#${target.index}`))

/** The alternative as normalizeBody gives it, or the `querystring` content entry as formContentRules does. */
export const settlementActual = (sketch: SettlementSketch) =>
	Effect.gen(function* () {
		const resolution = yield* resolvedAt(sketch.line, documentOf(sketch), [])
		if (sketch.carrier === "querystring") {
			const outcome = yield* formContentRules(
				resolution,
				{
					owner: pathItemOwner,
					nonStandard: strict,
					openapi: openapiOf[sketch.line],
					pointer: formatPointer(["paths", "/a", "get", "parameters", "0"])
				},
				mediaKey("querystring")
			)
			const model: SettlementModel = {
				kept: FormContentOutcome.$is("Implemented")(outcome),
				rules: FormContentOutcome.$is("Implemented")(outcome) ? targetsOf(outcome.encoding) : [],
				refusedFields: [],
				findings: locatedOf(outcome.diagnostics)
			}
			return model
		}

		const outcome = yield* normalizeBody(resolution, {
			owner: pathItemOwner,
			nonStandard: strict,
			openapi: openapiOf[sketch.line],
			pointer: formatPointer(["paths", "/a", "post", "requestBody"])
		})
		const alternative =
			outcome._tag === "Implemented" ? Arr.head(outcome.body.alternatives) : Option.none()
		const model: SettlementModel = Option.match(alternative, {
			onNone: () => ({
				kept: false,
				rules: [],
				refusedFields: [],
				findings: locatedOf(outcome.diagnostics)
			}),
			onSome: (found) => ({
				kept: true,
				rules: targetsOf(found.encoding),
				refusedFields: Arr.map(found.refusedFields, String),
				findings: locatedOf(outcome.diagnostics)
			})
		})
		return model
	})
