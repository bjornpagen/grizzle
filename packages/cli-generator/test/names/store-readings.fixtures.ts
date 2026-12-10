/**
 * What the property of store-readings.test.ts reads: request bodies and parameter schemas whose decisive keyword sits
 * past a two-hop `$ref` alias or inside an `allOf` member, as the schema store holds them; and what flattenBody and
 * parameterInput read of each.
 */

import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { element, finite, type FiniteSpace } from "@bjornpagen/testing/gen"
import { Array as Arr, Result, String as Str } from "effect"
import { fixedMediaRange } from "#model/brands.ts"
import { defsRef } from "#model/defs-ref.ts"
import { strict } from "#model/entities.ts"
import type { SpecLine } from "#model/spec-section.ts"
import { flattenBody } from "#names/flatten.ts"
import { parameterInput } from "#names/parameter-input.ts"
import type { ParameterInput } from "#names/parameter-input.ts"
import { plainAlternative, schemaAt } from "#test/support/alternative.ts"

/** Where a schema's decisive keyword sits: on the schema, past one `$ref`, past two, or in an `allOf` member. */
type Placement = "own" | "one hop" | "two hops" | "allOf"

/**
 * What is read: a 3.0 JSON field's read-only mark, a multipart part's password, a JSON field's password, and a query
 * parameter's boolean, integer or string-list type.
 */
type Reading =
	| "read-only field"
	| "password part"
	| "password field"
	| "boolean parameter"
	| "integer parameter"
	| "list parameter"

type StoreCase = Readonly<{ reading: Reading; placement: Placement }>

export const storeSpace: FiniteSpace<StoreCase> = finite((source) => ({
	reading: source.draw(
		element<Reading>([
			"read-only field",
			"password part",
			"password field",
			"boolean parameter",
			"integer parameter",
			"list parameter"
		])
	),
	placement: source.draw(element<Placement>(["own", "one hop", "two hops", "allOf"]))
}))

/** The keyword a reading turns on, and the type beside it. */
const decisive = (
	reading: Reading
): Readonly<{ type: Json; mark: Readonly<Record<string, Json>> }> => {
	switch (reading) {
		case "read-only field":
			return { type: "string", mark: { readOnly: true } }
		case "password part":
		case "password field":
			return { type: "string", mark: { format: "password" } }
		case "boolean parameter":
			return { type: "boolean", mark: {} }
		case "integer parameter":
			return { type: "integer", mark: {} }
		case "list parameter":
			return { type: "array", mark: { items: { type: "string" } } }
	}
}

/** The schema at `Leaf` holds the decisive keyword where the case places it, and `Leaf`'s use names it. */
const storeOf = (c: StoreCase): Readonly<Record<string, Json>> => {
	const { type, mark } = decisive(c.reading)
	const marked: Json = { type, ...mark }
	switch (c.placement) {
		case "own":
			return { Leaf: marked }
		case "one hop":
			return { Leaf: { $ref: defsRef("Target") }, Target: marked }
		case "two hops":
			return {
				Leaf: { $ref: defsRef("Alias") },
				Alias: { $ref: defsRef("Target") },
				Target: marked
			}
		case "allOf":
			return { Leaf: { allOf: [{ type }, { ...mark }] } }
	}
}

const bodyStore = (c: StoreCase): Readonly<Record<string, Json>> => ({
	...storeOf(c),
	Root: { properties: { field: { $ref: defsRef("Leaf") } }, type: "object" }
})

const lineOf = (c: StoreCase): SpecLine => (c.reading === "read-only field" ? "3.0" : "3.1")

/** A parameter's input as text: its tag, an integer's or number's kind, and `repeated` for one given once per item. */
const inputText = (input: ParameterInput): string => {
	switch (input._tag) {
		case "Boolean":
		case "Json":
			return input._tag
		case "Numeric":
			return input.repeated ? `${input.kind} repeated` : input.kind
		case "String":
			return input.repeated ? "string repeated" : "string"
	}
}

/** The input of a styled query parameter whose schema is `Leaf`. */
const parameterRead = (c: StoreCase): ReadonlyArray<string> => [
	inputText(
		parameterInput(storeOf(c), lineOf(c), {
			location: "query",
			schema: { key: "Leaf" },
			serialization: { kind: "style", nonStandard: strict, objectValued: false }
		})
	)
]

/** The body's flags as `<name> <kind>`, the whole-body flags left out. */
const bodyRead = (c: StoreCase): ReadonlyArray<string> => {
	const codec = c.reading === "password part" ? "multipart" : "json"
	return Result.match(
		flattenBody(
			bodyStore(c),
			{
				...plainAlternative,
				codec,
				mediaType: fixedMediaRange(codec === "json" ? "application/json" : "multipart/form-data"),
				schema: schemaAt("Root")
			},
			lineOf(c)
		),
		{
			onFailure: (failure) => [failure._tag],
			onSuccess: (body) =>
				Arr.filter(
					Arr.map(body.flags, (flag) => `${flag.name} ${flag.kind}`),
					(flag) => !Str.startsWith("body")(flag)
				)
		}
	)
}

/** What a case reads: the body's flags as `<name> <kind>`, or the parameter's input. */
export const actualOf = (c: StoreCase): ReadonlyArray<string> => {
	switch (c.reading) {
		case "boolean parameter":
		case "integer parameter":
		case "list parameter":
			return parameterRead(c)
		case "read-only field":
		case "password part":
		case "password field":
			return bodyRead(c)
	}
}

/**
 * The specification's reading, wherever the keyword sits: a schema is the conjunction of itself, its `$ref` targets
 * and its `allOf` members, so a 3.0 read-only field has no flag, a password multipart part is a file part, a password
 * JSON field is read from a file (`--field-file`), a boolean is a boolean, an integer is checked as one, and a list of
 * strings is given once per item.
 */
export const expectedOf = (c: StoreCase): ReadonlyArray<string> => {
	switch (c.reading) {
		case "read-only field":
			return []
		case "password part":
			return ["field file"]
		case "password field":
			return ["field-file secret-file"]
		case "boolean parameter":
			return ["Boolean"]
		case "integer parameter":
			return ["integer"]
		case "list parameter":
			return ["string repeated"]
	}
}

export type StoreFeature = `${Reading} ${Placement}`

export const storeFeatures = (c: StoreCase): ReadonlyArray<StoreFeature> => [
	`${c.reading} ${c.placement}`
]
