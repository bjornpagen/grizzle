/**
 * What the property of store-readings.test.ts reads: request bodies and parameter schemas whose decisive keyword sits
 * past a two-hop `$ref` alias or inside an `allOf` member, as the schema store holds them; and what flattenBody and
 * isBooleanSchema read of each.
 */

import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { element, finite, type FiniteSpace } from "@bjornpagen/testing/gen"
import { Array as Arr, Result, String as Str } from "effect"
import { defsRef } from "#model/defs-ref.ts"
import type { SpecLine } from "#model/spec-section.ts"
import { flattenBody, isBooleanSchema } from "#names/flatten.ts"

/** Where a schema's decisive keyword sits: on the schema, past one `$ref`, past two, or in an `allOf` member. */
type Placement = "own" | "one hop" | "two hops" | "allOf"

/** What is read: a 3.0 JSON field's read-only mark, a multipart part's password, a JSON field's password, a boolean. */
type Reading = "read-only field" | "password part" | "password field" | "boolean parameter"

export type StoreCase = Readonly<{ reading: Reading; placement: Placement }>

export const storeSpace: FiniteSpace<StoreCase> = finite((source) => ({
	reading: source.draw(
		element<Reading>(["read-only field", "password part", "password field", "boolean parameter"])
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

/** What a case reads: the body's flags as `<name> <kind>`, or whether the parameter schema is a boolean. */
export const actualOf = (c: StoreCase): ReadonlyArray<string> => {
	if (c.reading === "boolean parameter") {
		return [String(isBooleanSchema(storeOf(c), lineOf(c), "Leaf"))]
	}
	const codec = c.reading === "password part" ? "multipart" : "json"
	return Result.match(flattenBody(bodyStore(c), { codec, schema: { key: "Root" } }, lineOf(c)), {
		onFailure: (failure) => [failure._tag],
		onSuccess: (body) =>
			Arr.filter(
				Arr.map(body.flags, (flag) => `${flag.name} ${flag.kind}`),
				(flag) => !Str.startsWith("body")(flag)
			)
	})
}

/**
 * The specification's reading, wherever the keyword sits: a schema is the conjunction of itself, its `$ref` targets
 * and its `allOf` members, so a 3.0 read-only field has no flag, a password multipart part is a file part, a password
 * JSON field is read from a file (`--field-file`), and a boolean is a boolean.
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
			return ["true"]
	}
}

export type StoreFeature = `${Reading} ${Placement}`

export const storeFeatures = (c: StoreCase): ReadonlyArray<StoreFeature> => [
	`${c.reading} ${c.placement}`
]
