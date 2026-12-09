import type { ContentSerialization, Parameter, StyleSerialization } from "#model/entities.ts"
import type { JsonObject } from "#model/json-tree.ts"
import type { SpecLine } from "#model/spec-section.ts"
import { valueShapeOf } from "#names/flatten.ts"
import type { ScalarType } from "#names/flatten.ts"
import type { NumericKind } from "#runtime-src/runtime/input.ts"
import { mediaEssence } from "#runtime-src/runtime/sequential.ts"
import { isJsonMedia } from "#runtime-src/runtime/serialize.ts"

/**
 * What the operator gives for a parameter, or for a part header typed as a header parameter is
 * (ENC-03): a styled boolean, negatable; JSON text, for an object, a union the scalar switch covers
 * or `content` under JSON media; a number checked against its grammar; or a string. A styled array
 * of scalar items is given once per item, `repeated`. Every site that types such a value reads it
 * from here.
 */
export type ParameterInput =
	| { readonly _tag: "Boolean" }
	| { readonly _tag: "Json" }
	| { readonly _tag: "Numeric"; readonly kind: NumericKind; readonly repeated: boolean }
	| { readonly _tag: "String"; readonly repeated: boolean }

/**
 * What typing a header-shaped value reads of a parameter, or of a part header typed as one
 * (ENC-03): its location, its stored schema, and the serialization facts that decide its input.
 */
export interface Typed {
	readonly location: Parameter["location"]
	readonly schema: Parameter["schema"]
	readonly serialization:
		| Pick<ContentSerialization, "kind" | "mediaType">
		| Pick<StyleSerialization, "kind" | "nonStandardScalars" | "objectValued">
}

export const formMedia = "application/x-www-form-urlencoded"

/**
 * Whether a `content` parameter's value is JSON data: under JSON media, which the runtime writes as
 * compact JSON text, and under form media in `querystring`, whose object the runtime writes as
 * pairs. Under any other media the value is the operator's string, sent as given.
 */
const takesJsonContent = (location: Parameter["location"], mediaType: string): boolean =>
	isJsonMedia(mediaType) || (location === "querystring" && mediaEssence(mediaType) === formMedia)

/** A value of scalar type `type`, given once or once per item: a number checked against its grammar, or a string. */
const scalarInput = (type: ScalarType | undefined, repeated: boolean): ParameterInput => {
	switch (type) {
		case "integer":
		case "number": {
			return { _tag: "Numeric", kind: type, repeated }
		}
		case "boolean":
		case "string":
		case undefined: {
			return { _tag: "String", repeated }
		}
	}
}

/**
 * A parameter's input (design 6.1). A `content` parameter is one value whatever its schema: JSON
 * data under JSON media and form querystring media, the operator's string under any other. A
 * styled object, or a union the scalar switch covers (`nonStandardScalars`, design 6.1 Scalar
 * switch), takes JSON, which the builder hands to the style serializer. Any other styled parameter
 * is typed by what its schema's walk declares (`valueShapeOf`): an array of scalar items is given
 * once per item, a boolean is negatable, and an `integer` or `number`, or an array of them, is
 * checked against its grammar and sent unchanged.
 */
export const parameterInput = (
	defs: JsonObject,
	line: SpecLine,
	{ location, schema, serialization }: Typed
): ParameterInput => {
	if (serialization.kind === "content") {
		return takesJsonContent(location, serialization.mediaType)
			? { _tag: "Json" }
			: { _tag: "String", repeated: false }
	}

	if (serialization.objectValued || serialization.nonStandardScalars !== undefined) {
		return { _tag: "Json" }
	}

	const shape = valueShapeOf(defs, line, schema.key)
	switch (shape._tag) {
		case "Array": {
			return scalarInput(shape.items, shape.items !== undefined)
		}
		case "Scalar": {
			return shape.type === "boolean" ? { _tag: "Boolean" } : scalarInput(shape.type, false)
		}
	}
}

/** Whether an input is given once per item, its value a list; every other input's is one value. */
export const inputRepeats = (input: ParameterInput): boolean => {
	switch (input._tag) {
		case "Boolean":
		case "Json": {
			return false
		}
		case "Numeric":
		case "String": {
			return input.repeated
		}
	}
}

/** Whether two inputs are one: a flag shared by several values reads them all as one input. */
export const sameInput = (left: ParameterInput, right: ParameterInput): boolean => {
	switch (left._tag) {
		case "Boolean":
		case "Json": {
			return right._tag === left._tag
		}
		case "Numeric": {
			return (
				right._tag === "Numeric" && right.kind === left.kind && right.repeated === left.repeated
			)
		}
		case "String": {
			return right._tag === "String" && right.repeated === left.repeated
		}
	}
}
