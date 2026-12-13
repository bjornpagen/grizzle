import type { Json } from "@bjornpagen/grizzle-text/utf8"
import type { Validator } from "@hyperjump/json-schema/draft-2020-12"
import { Array as Arr, Record } from "effect"
import { foldJson } from "#model/json-tree.ts"
import type { JsonFold } from "#model/json-tree.ts"
import { formatPointer } from "#model/pointer.ts"
import type { SpecLine } from "#model/spec-section.ts"
import { surrogateSite } from "#validate/surrogates.ts"

/**
 * The validator library's own JSON type, with mutable arrays and objects.
 */
export type ValidatorInput = Parameters<Validator>[0]

/**
 * What one walk of a document gives validation: the validator's own copy of it, with the 3.1
 * text's dialect id rewritten, the pointers of the values rewritten, and the pointers of the
 * property names that hold a lone surrogate, in document order.
 */
interface DocumentReading {
	readonly copy: ValidatorInput
	readonly occurrences: readonly string[]
	readonly surrogates: readonly string[]
}

const textBase = "https://spec.openapis.org/oas/3.1/dialect/base"

const schemaBase = "https://spec.openapis.org/oas/3.1/dialect/2024-11-10"

const isDialectId = (tokens: readonly string[], key: string, member: Json): boolean =>
	member === textBase && (key === "$schema" || (tokens.length === 0 && key === "jsonSchemaDialect"))

const reading = (rewrite: boolean): JsonFold<DocumentReading> => ({
	array: (items) => ({
		copy: Arr.map(items, (item) => item.copy),
		occurrences: Arr.flatMap(items, (item) => item.occurrences),
		surrogates: Arr.flatMap(items, (item) => item.surrogates)
	}),
	leaf: (value) => ({ copy: value, occurrences: [], surrogates: [] }),
	object: (members, tokens) => {
		const rewritten = (key: string, value: Json): boolean =>
			rewrite && isDialectId(tokens, key, value)

		return {
			copy: Record.fromEntries(
				Arr.map(members, ({ folded, key, value }) => [
					key,
					rewritten(key, value) ? schemaBase : folded.copy
				])
			),
			occurrences: Arr.flatMap(members, ({ folded, key, value }) =>
				rewritten(key, value) ? [formatPointer([...tokens, key])] : folded.occurrences
			),
			surrogates: Arr.flatMap(members, ({ folded, key }) => [
				...surrogateSite(tokens, key),
				...folded.surrogates
			])
		}
	}
})

/**
 * Reads a document of `line` for validation in one walk (design 3.2): a deep copy as the
 * validator library's own mutable input type, which the readonly document cannot be handed over
 * as, the library only reading it; on the 3.1 line, `jsonSchemaDialect` and Schema Object
 * `$schema` values equal to the 3.1.2 text's own dialect id rewritten into the dated id
 * `schema-base` pins (Dialect id substitution), every `$schema` property counting wherever it
 * sits, because the walk does not distinguish Schema Objects from other values; and the property
 * names holding a lone surrogate. The document is never changed.
 */
export const readDocument = (document: Json, line: SpecLine): DocumentReading =>
	foldJson(document, reading(line === "3.1"), [])

/**
 * A deep copy of a vendored schema as the validator library's own mutable input type, nothing
 * rewritten.
 */
export const validatorCopy = (value: Json): ValidatorInput =>
	foldJson(value, reading(false), []).copy
