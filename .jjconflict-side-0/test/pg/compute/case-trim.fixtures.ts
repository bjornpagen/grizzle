/**
 * What the properties of case-trim.test.ts read: their batches, Text.lower and Text.trim lowered at both sites, their
 * SQL and the host's and the reference evaluator's values.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { array, element, type Gen, weighted } from "@bjornpagen/testing/gen"
import { Array as Arr, Formatter, String as Str } from "effect"
import type { ExprDesc } from "#compiler/ir/desc.ts"
import { predicateTable, type ScalarExpr } from "#compiler/ir/expr.ts"
import { textBoundsOf } from "#compiler/ir/scalar.ts"
import { compiledExpr, noParamLeaf, noValueLeaf } from "#compiler/scalar/compute/evaluate.ts"
import { ProgramPatterns, tablePatterns } from "#compiler/scalar/regex/patterns.ts"
import { succeeded } from "#test/support/assert.ts"
import { evaluate } from "#test/support/oracle/evaluate/catalog.ts"
import { patternMember } from "#test/support/oracle/reference/evaluate.ts"
import {
	baseParams,
	lowerWith,
	plainRender,
	renderSql
} from "#test/support/unit/compute/support.ts"
import { boundedColumn, textColumn } from "#test/support/unit/compute/text.fixtures.ts"

/** A text and the set of characters a trim strips from either end of it. */
export interface CaseTrimCase {
	readonly text: string
	readonly chars: string
}

/**
 * The characters texts are drawn of: ASCII letters of both cases, a space and a tab, the two capitals whose lowercase
 * is wider (U+023A, U+023E), U+0130 and a capital sigma, whose full mappings C.UTF-8 never applies, the Kelvin sign,
 * three bytes to one, a lowercase and a capital beyond the BMP (Deseret), and a character no case maps.
 */
const characters = ["a", "B", " ", "\t", "Ⱥ", "Ⱦ", "İ", "Σ", "K", "𐐀", "𐐨", "😀"] as const

/** A text of `min` to `max` characters of the dictionary. */
const textOf =
	(min: number, max: number): Gen<string> =>
	(s) =>
		Arr.join(s.draw(array(element(characters), { min, max })), "")

/** A case: a text of up to ten characters, and a set of up to three, a repeat now and then, the empty set among them. */
const caseGen: Gen<CaseTrimCase> = (s) => ({
	text: s.draw(textOf(0, 10)),
	chars: s.draw(
		weighted<string>([
			[6, textOf(1, 3)],
			[1, () => ""]
		])
	)
})

/** A batch of cases, each read in one statement. */
export const caseTrimBatch: Gen<Arr.NonEmptyReadonlyArray<CaseTrimCase>> = (s) => {
	const [first, ...rest] = s.draw(array(caseGen, { min: 1, max: 24 }))
	return [defined(first, "a batch's first case"), ...rest]
}

/**
 * The model of Text.lower: each code point by the first code point of its JavaScript lowercase, which is its simple
 * lowercase mapping (scripts/gen/unicode/generate.ts lowerOf), read here code point by code point and never by the
 * table the host reads.
 */
export const lowerModel = (text: string): string =>
	Arr.join(
		Arr.map(Array.from(text), (point) => Array.from(Str.toLowerCase(point))[0] ?? point),
		""
	)

/** The model of Text.trim: the text's code points with the longest run of the set's at either end dropped. */
export const trimModel = (c: CaseTrimCase): string => {
	const points = Array.from(c.text)
	const set = new Set(Array.from(c.chars))
	let start = 0
	let end = points.length
	while (start < end && set.has(points[start] ?? "")) {
		start += 1
	}
	while (end > start && set.has(points[end - 1] ?? "")) {
		end -= 1
	}
	return Arr.join(points.slice(start, end), "")
}

/** Text.lower of the column `t`. */
const lowerDesc: ExprDesc = { kind: "compute", fn: "lowercase", args: [{ kind: "var", var: "t" }] }

/** Text.trim of the column `t` by the column `c`. */
const trimDesc: ExprDesc = {
	kind: "compute",
	fn: "trim",
	args: [
		{ kind: "var", var: "t" },
		{ kind: "var", var: "c" }
	]
}

/** A term lowered at `mode` over columns whose pattern bounds their bytes (boundedColumn), or over any texts. */
const lowered = (desc: ExprDesc, mode: "query" | "check", bounded: boolean) =>
	lowerWith(
		mode,
		desc,
		bounded ? { t: boundedColumn, c: boundedColumn } : { t: textColumn, c: textColumn },
		false,
		baseParams
	)

/** The bounded column's bytes. */
const boundedBytes = defined(
	boundedColumn.kind === "column" ? textBoundsOf(boundedColumn.type)?.bytes : undefined,
	"the bounded column's bytes"
)

/** A term of each site the properties read, and the byte bound its type states. */
export interface Lowered {
	readonly label: string
	readonly term: ScalarExpr
}

/**
 * Every lowering of `desc` the properties read: each site over the bounded columns, and a check over any texts, each
 * term within `bytes` of the bounded column's bytes, or of no bound over any texts.
 */
const termsOf = (desc: ExprDesc, bytes: number): ReadonlyArray<Lowered> =>
	Arr.map(
		[
			["a query over bounded texts", "query", true],
			["a check over bounded texts", "check", true],
			["a check over any texts", "check", false]
		] as const,
		([label, mode, bounded]) => {
			const root = succeeded(lowered(desc, mode, bounded), `${label} holds ${desc.kind}`).root
			assert.equal(
				textBoundsOf(root.nominal)?.bytes,
				bounded ? bytes : undefined,
				`${label}: the term is text within its bound`
			)
			return { label, term: root.expr }
		}
	)

/**
 * Text.lower's terms: within the bytes the lowercase of a bounded text takes, the bounded column's own, since its
 * pattern's characters fill its bytes with no character two bytes wide alone.
 */
export const lowerTerms = termsOf(lowerDesc, boundedBytes)

/** Text.trim's terms, within the bounded column's bytes. */
export const trimTerms = termsOf(trimDesc, boundedBytes)

/** Text.lower lowered in a query over any texts, whose lowercase no pattern bounds: refused. */
export const unboundedLower = lowered(lowerDesc, "query", false)

/** Text.trim lowered in a query over any texts: admitted, since btrim allocates at most its operand's bytes. */
export const unboundedTrim = lowered(trimDesc, "query", false)

/** The SQL of every term over a batch's cases, `$1` their JSON, in their order. */
const sqlOf = (terms: ReadonlyArray<Lowered>): string =>
	`SELECT ${Arr.join(
		Arr.map(terms, (t) => `(${renderSql(t.term, plainRender)})::text`),
		", "
	)} FROM jsonb_to_recordset($1::text::jsonb) AS r0(ord int4, t text, c text) ORDER BY r0.ord`

export const lowerSql = sqlOf(lowerTerms)
export const trimSql = sqlOf(trimTerms)

/** The code points of Unicode's plane `plane` but the surrogates and U+0000: its lowest and its highest. */
export const planeBounds = (plane: number): readonly [number, number] => [
	Math.max(1, plane * 0x10000),
	plane * 0x10000 + 0xffff
]

/**
 * Every code point of Unicode's plane `plane` the server lowers to another, and its lowercase, in code point order:
 * lower over each code point of the plane but the surrogates and U+0000, in one statement, compared with the host's
 * table.
 */
export const lowerTableSql = (plane: number): string => {
	const [low, high] = planeBounds(plane)
	return `SELECT cp, ascii(lower(chr(cp) COLLATE pg_catalog.pg_c_utf8)) FROM generate_series(${String(low)}, ${String(high)}) AS cp WHERE cp NOT BETWEEN 55296 AND 57343 AND ascii(lower(chr(cp) COLLATE pg_catalog.pg_c_utf8)) <> cp ORDER BY cp`
}

/** A case's columns, by name. */
const columnOf = (c: CaseTrimCase, name: string): string => (name === "t" ? c.text : c.chars)

/** The host evaluator's text of a lowered term over a case (scalar/compute/evaluate.ts). */
export const hostText = (term: ScalarExpr, c: CaseTrimCase): string => {
	const table = predicateTable(term)
	const value = succeeded(
		compiledExpr(table)(
			{
				value: noValueLeaf,
				column: (ref) => columnOf(c, ref.name),
				closed: () => undefined,
				param: noParamLeaf
			},
			ProgramPatterns.of(tablePatterns(table))
		),
		"the host evaluates the term"
	)
	return typeof value === "string"
		? value
		: assert.fail(`the host's term is a text, not ${Formatter.format(value)}`)
}

/** The reference evaluator's text of a lowered term over a case (test/support/oracle/evaluate/catalog.ts). */
export const referenceText = (term: ScalarExpr, c: CaseTrimCase): string => {
	const value = evaluate(term, {
		kind: "row",
		column: (ref) => columnOf(c, ref.name),
		param: () => undefined,
		regexMember: patternMember
	})
	return value._tag === "Success" && typeof value.success === "string"
		? value.success
		: assert.fail(`the reference's term is a text: ${Formatter.format(value)}`)
}

export type LowerFeature =
	| "a capital lowered wider"
	| "U+0130 lowered to one code point"
	| "a capital sigma"
	| "a character beyond the Basic Multilingual Plane lowered"
	| "no character lowered"

/** The situations a case's lowercase reaches. */
export const lowerFeatures = (c: CaseTrimCase): ReadonlyArray<LowerFeature> => {
	const points = Array.from(c.text)
	const has = (p: string): boolean => Arr.contains(points, p)
	return [
		...(has("Ⱥ") || has("Ⱦ") ? ["a capital lowered wider" as const] : []),
		...(has("İ") ? ["U+0130 lowered to one code point" as const] : []),
		...(has("Σ") ? ["a capital sigma" as const] : []),
		...(has("𐐀") ? ["a character beyond the Basic Multilingual Plane lowered" as const] : []),
		...(lowerModel(c.text) === c.text ? ["no character lowered" as const] : [])
	]
}

export type TrimFeature =
	| "both ends trimmed"
	| "one end trimmed"
	| "every character trimmed"
	| "an empty set"
	| "a repeated character in the set"

/** The situations a case's trim reaches. */
export const trimFeatures = (c: CaseTrimCase): ReadonlyArray<TrimFeature> => {
	const points = Array.from(c.text)
	const set = Array.from(c.chars)
	const at = (p: string | undefined): boolean => p !== undefined && Arr.contains(set, p)
	const trimmed = trimModel(c)
	return [
		...(c.chars === "" ? ["an empty set" as const] : []),
		...(new Set(set).size < set.length ? ["a repeated character in the set" as const] : []),
		...(points.length > 0 && trimmed === "" && c.chars !== ""
			? ["every character trimmed" as const]
			: []),
		...(trimmed !== "" && at(points[0]) && at(points.at(-1)) ? ["both ends trimmed" as const] : []),
		...(trimmed !== "" && at(points[0]) !== at(points.at(-1)) ? ["one end trimmed" as const] : [])
	]
}
