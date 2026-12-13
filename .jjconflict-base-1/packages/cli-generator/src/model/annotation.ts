import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { Array as Arr, Record } from "effect"
import { isSpecificationExtension } from "#model/extension.ts"
import { isObject } from "#model/json-tree.ts"

/**
 * The keywords that assert nothing of the values a schema admits, whatever stands beside them: its annotations (JSON
 * Schema Validation 2020-12 §9: `title`, `description`, `default`, `deprecated`, `readOnly`, `writeOnly`, `examples`;
 * OpenAPI's `example`) and its comment, identifiers and locations (JSON Schema Core 2020-12 §8: `$comment`, `$id`,
 * `$anchor`, `$schema`, `$defs`, and 3.0's `definitions`). `nullable` is no member: on 3.0 it admits null beside a
 * type.
 */
export const nonAssertingKeywords = [
	"$anchor",
	"$comment",
	"$defs",
	"$id",
	"$schema",
	"default",
	"definitions",
	"deprecated",
	"description",
	"example",
	"examples",
	"readOnly",
	"title",
	"writeOnly"
] as const

const nonAsserting: ReadonlySet<string> = new Set(nonAssertingKeywords)

/** Whether `keyword` asserts nothing of the values its schema admits: a non-asserting keyword, or an extension. */
const assertsNothing = (keyword: string): boolean =>
	nonAsserting.has(keyword) || isSpecificationExtension(keyword)

/**
 * Whether a schema admits every value: the boolean schema `true`, or an object of keywords that assert nothing alone,
 * `{}` among them. The one reading of a bare schema: a multipart part's, a `not` that admits nothing, an
 * `additionalProperties` that constrains no key.
 */
export const admitsEverything = (schema: Json): boolean =>
	schema === true || (isObject(schema) && Arr.every(Record.keys(schema), assertsNothing))
