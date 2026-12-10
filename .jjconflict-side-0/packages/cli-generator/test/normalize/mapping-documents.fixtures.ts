/** What the property of mapping-documents.test.ts reads: a discriminator and its branch in the entry, in another document of the set, or apart, its mapping value a name or a URI reference, to a component or an alias of it. */

import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { constant, type Gen, oneOf } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option, Record } from "effect"
import { checkSpecText } from "#check/index.ts"
import { fixedDocumentUri } from "#model/brands.ts"
import { compositionKeyword, strict } from "#model/entities.ts"
import { formatPointer } from "#model/pointer.ts"
import type { SpecLine } from "#model/spec-section.ts"
import { hintDiscriminators, normalizeBody } from "#normalize/bodies.ts"
import { pathItemOwner } from "#normalize/parameters.ts"
import { branchComponent, hintOf } from "#test/support/alternative.ts"
import { documentAt, entryText, openapiOf, resolvedAt } from "#test/support/normalizing.ts"

/** A document of the set: the entry, or `pets.json` beside it. */
type Home = "entry" | "member"

/**
 * Where the discriminated schema `Pet`, its branch `Cat` and `Cat`'s alias `CatAlias` live: all in the entry, all in
 * the member, or `Pet` in the entry and `Cat` and `CatAlias` in the member.
 */
type Layout = "entry" | "member" | "split"

/**
 * How the mapping value names its target: a component name; a fragment; a relative reference naming the document
 * that holds the target; an absolute URI of that document; or a relative reference with no fragment, naming that whole
 * document.
 */
type Form = "name" | "fragment" | "relative" | "absolute" | "document"

/** Where the value sits: a `mapping` entry, or on 3.2 the `defaultMapping`. */
type Slot = "mapping" | "defaultMapping"

/**
 * A JSON body whose schema is `Pet`, `oneOf` its one branch `Cat`, the value naming `Cat` or `CatAlias` (a `$ref` to
 * it); `reached` when the response's `$ref` reaches `CatAlias`, else the response's schema is `Cat`.
 */
type MappingSketch = Readonly<{
	line: SpecLine
	layout: Layout
	form: Form
	alias: boolean
	slot: Slot
	reached: boolean
}>

const memberText = "file:///spec/pets.json"

const fileOf = (home: Home): string => (home === "entry" ? "openapi.json" : "pets.json")

const uriOf = (home: Home): string => (home === "entry" ? entryText : memberText)

/** The document that holds `Pet`. */
const petHome = (layout: Layout): Home => (layout === "member" ? "member" : "entry")

/** The document that holds `Cat` and `CatAlias`. */
const catHome = (layout: Layout): Home => (layout === "entry" ? "entry" : "member")

/** A reference from `from` to the component schema `name` of `to`. */
const refTo = (from: Home, to: Home, name: string): Json => ({
	$ref: `${from === to ? "" : fileOf(to)}#/components/schemas/${name}`
})

/** Every line, every layout, every form, a component or its alias, on 3.2 both slots, the alias reached or not. */
export const mappingSpace: Gen<MappingSketch> = (source) => {
	const line = oneOf([
		constant<SpecLine>("3.0"),
		constant<SpecLine>("3.1"),
		constant<SpecLine>("3.2")
	])(source)

	return {
		line,
		layout: oneOf([
			constant<Layout>("entry"),
			constant<Layout>("member"),
			constant<Layout>("split")
		])(source),
		form: oneOf([
			constant<Form>("name"),
			constant<Form>("fragment"),
			constant<Form>("relative"),
			constant<Form>("absolute"),
			constant<Form>("document")
		])(source),
		alias: oneOf([constant(false), constant(true)])(source),
		slot:
			line === "3.2"
				? oneOf([constant<Slot>("mapping"), constant<Slot>("defaultMapping")])(source)
				: "mapping",
		reached: oneOf([constant(false), constant(true)])(source)
	}
}

const valueOf = (sketch: MappingSketch): string => {
	const name = sketch.alias ? "CatAlias" : "Cat"
	const fragment = `#/components/schemas/${name}`
	switch (sketch.form) {
		case "name":
			return name
		case "fragment":
			return fragment
		case "relative":
			return `${fileOf(catHome(sketch.layout))}${fragment}`
		case "absolute":
			return `${uriOf(catHome(sketch.layout))}${fragment}`
		case "document":
			return fileOf(catHome(sketch.layout))
	}
}

/** The component schemas of `home`: `Pet` where it lives, `Cat` and `CatAlias` where they live. */
const schemasOf = (sketch: MappingSketch, home: Home): Readonly<Record<string, Json>> => {
	const value = valueOf(sketch)
	const pets: Readonly<Record<string, Json>> =
		petHome(sketch.layout) === home
			? {
					Pet: {
						discriminator: {
							propertyName: "petType",
							...(sketch.slot === "mapping"
								? { mapping: { cat: value } }
								: { defaultMapping: value })
						},
						oneOf: [refTo(home, catHome(sketch.layout), "Cat")]
					}
				}
			: {}
	const cats: Readonly<Record<string, Json>> =
		catHome(sketch.layout) === home
			? {
					Cat: {
						properties: { petType: { type: "string" } },
						required: ["petType"],
						type: "object"
					},
					CatAlias: refTo(home, home, "Cat")
				}
			: {}

	return { ...pets, ...cats }
}

/** The document `home` holds, its component schemas if any. */
const membersOf = (sketch: MappingSketch, home: Home): Readonly<Record<string, Json>> => {
	const schemas = schemasOf(sketch, home)

	return Record.isEmptyRecord(schemas) ? {} : { components: { schemas } }
}

/**
 * The entry: the body's schema is `Pet`; the response's is `CatAlias` when `reached`, so a `$ref` reaches the alias,
 * else `Cat`, and the alias in another document is reached by the mapping alone.
 */
const entryOf = (sketch: MappingSketch): Json =>
	documentAt(sketch.line, {
		...membersOf(sketch, "entry"),
		paths: {
			"/a": {
				post: {
					requestBody: {
						content: {
							"application/json": { schema: refTo("entry", petHome(sketch.layout), "Pet") }
						},
						required: true
					},
					responses: {
						"200": {
							content: {
								"application/json": {
									schema: refTo(
										"entry",
										catHome(sketch.layout),
										sketch.reached ? "CatAlias" : "Cat"
									)
								}
							},
							description: "ok"
						}
					}
				}
			}
		}
	})

/** A hint as the model states it: its keyword, property and branches (component, index, labels). */
type HintModel = Readonly<{
	keyword: string
	propertyName: string
	branches: ReadonlyArray<
		readonly [component: Option.Option<string>, index: number, labels: ReadonlyArray<string>]
	>
}>

/** The check codes, each with the document it sits in, and the hint. */
type MappingModel = Readonly<{
	codes: ReadonlyArray<readonly [code: string, document: string]>
	hint: Option.Option<HintModel>
}>

/**
 * Whether the value reaches `Cat` or `CatAlias`: a name only as an entry component (design 3.3); a fragment only in the
 * document that holds the discriminator, its base; a relative or absolute reference names their document; a reference
 * with no fragment names the whole document, neither of them.
 */
const reaches = (sketch: MappingSketch): boolean => {
	switch (sketch.form) {
		case "name":
			return catHome(sketch.layout) === "entry"
		case "fragment":
			return catHome(sketch.layout) === petHome(sketch.layout)
		case "relative":
		case "absolute":
			return true
		case "document":
			return false
	}
}

/**
 * Whether the value names a Schema Object: one it reaches, or a whole document whose root may be one, `pets.json`, a
 * fragment; the entry's root is an OpenAPI Object, never a schema (D-AD12).
 */
const resolves = (sketch: MappingSketch): boolean =>
	reaches(sketch) || (sketch.form === "document" && catHome(sketch.layout) === "member")

/**
 * A mapping value is a component name of the entry (design 3.3), else a URI reference resolved against the base of the
 * document that holds the discriminator, into any document of the set (OpenAPI 3.0 to 3.2, Discriminator Object).
 * Check reads the discriminator in the entry or another document of the set, where a value that names no Schema
 * Object is DSC-03 (mapping) or DSC-04 (defaultMapping), in the document that holds it, which withholds the hint. Otherwise the branch `Cat`, after `$ref`, is labeled `cat` by a mapping
 * that reaches it, alias or not; under `defaultMapping`, or a mapping that reaches another schema or nothing, it keeps
 * its implicit label, its entry component name, or none when it is no entry component.
 */
export const mappingExpected = (sketch: MappingSketch): MappingModel => {
	const reached = reaches(sketch)
	if (!resolves(sketch)) {
		return {
			codes: [
				[
					sketch.slot === "mapping" ? "DSC-03/unresolved-target" : "DSC-04/unresolved-target",
					uriOf(petHome(sketch.layout))
				]
			],
			hint: Option.none()
		}
	}

	const component = catHome(sketch.layout) === "entry" ? Option.some("Cat") : Option.none()
	const labels =
		sketch.slot === "mapping" && reached
			? ["cat"]
			: Option.match(component, { onNone: () => [], onSome: (name) => [name] })

	return {
		codes: [],
		hint: Option.some({
			keyword: "oneOf",
			propertyName: "petType",
			branches: [[component, 0, labels]]
		})
	}
}

/** Check's findings and the hint hintDiscriminators puts on the body's alternative. */
export const mappingActual = (sketch: MappingSketch) =>
	Effect.gen(function* () {
		const members =
			sketch.layout === "entry"
				? []
				: [
						{
							document: fixedDocumentUri(memberText),
							kind: "fragment" as const,
							value: membersOf(sketch, "member")
						}
					]
		const resolution = yield* resolvedAt(sketch.line, entryOf(sketch), members)
		const findings = yield* checkSpecText(resolution)
		const outcome = yield* normalizeBody(resolution, {
			owner: pathItemOwner,
			nonStandard: strict,
			openapi: openapiOf[sketch.line],
			pointer: formatPointer(["paths", "/a", "post", "requestBody"])
		})
		const hint =
			outcome._tag === "Implemented"
				? Option.flatMap(
						Arr.head(hintDiscriminators(resolution, outcome.body, findings).alternatives),
						hintOf
					)
				: Option.none()
		const model: MappingModel = {
			codes: Arr.map(findings, (each) => [each.code, each.document] as const),
			hint: Option.map(hint, (found) => ({
				keyword: compositionKeyword(found),
				propertyName: found.propertyName,
				branches: Arr.map(
					found.branches,
					(each) => [branchComponent(each), each.index, each.labels] as const
				)
			}))
		}
		return model
	})
