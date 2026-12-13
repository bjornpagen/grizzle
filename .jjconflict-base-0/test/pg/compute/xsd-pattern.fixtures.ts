/** What the property of xsd-pattern.test.ts reads: its space of texts, Appendix F's patterns and others, and its SQL. */

import { assert } from "@bjornpagen/testing/assert"
import {
	array,
	constant,
	element,
	type Gen,
	int,
	oneOf,
	weighted,
	steeredAt
} from "@bjornpagen/testing/gen"
import { Array as Arr, Formatter, String as Str } from "effect"
import type { ExprDesc } from "#compiler/ir/desc.ts"
import { predicateTable } from "#compiler/ir/expr.ts"
import { libraryCreate } from "#compiler/physical/ddl/library.ts"
import { compiledExpr, noParamLeaf, noValueLeaf } from "#compiler/scalar/compute/evaluate.ts"
import { patternMatchers, tablePatterns } from "#compiler/scalar/regex/patterns.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { succeeded } from "#test/support/assert.ts"
import {
	baseParams,
	lowerWith,
	plainRender,
	renderSql
} from "#test/support/unit/compute/support.ts"
import { textColumn } from "#test/support/unit/compute/text.fixtures.ts"
import { patternGen, refusedGen } from "#test/support/unit/text/xsd.fixtures.ts"

/** What drew a text of a batch, and how the reader judged it. */
export type XsdPatternFeature =
	| "a pattern of every construct"
	| "a construct outside the grammar"
	| "a pattern one character off"
	| "a run of the grammar's characters"
	| "nested groups"
	| "nested class subtractions"
	| "a class subtraction nested and closed"
	| "nesting past a thousand"
	| "a group closed before one opens"
	| "a category name the grammar lacks"
	| "a count whose greatest is below its least"
	| "an ASCII code point outside XML's Char"
	| "a code point past ASCII outside XML's Char"
	| "a text the reader admits"
	| "a text the reader refuses"

/** A text of a batch and what drew it. */
interface DrawnText {
	readonly text: string
	readonly features: ReadonlyArray<XsdPatternFeature>
}

/** The characters a pattern one character off gains, or a run is drawn from: each the grammar reads as itself. */
const grammarCharacters = [
	"\\",
	"[",
	"]",
	"(",
	")",
	"{",
	"}",
	"|",
	"?",
	"*",
	"+",
	"-",
	"^",
	",",
	".",
	"0",
	"2",
	"n",
	"s",
	"p",
	"a",
	"é",
	"😀"
] as const

/** A drawn pattern with one character inserted, removed or replaced at a drawn place. */
const offByOne: Gen<DrawnText> = (source) => {
	const pattern = Array.from(source.draw(patternGen).xsd)
	const at = source.draw(int(0, pattern.length))
	const edit = source.draw(element(["insert", "remove", "replace"] as const))
	const c = source.draw(element(grammarCharacters))
	const edited =
		edit === "insert"
			? [...pattern.slice(0, at), c, ...pattern.slice(at)]
			: [...pattern.slice(0, at), ...(edit === "replace" ? [c] : []), ...pattern.slice(at + 1)]
	return { text: Arr.join(edited, ""), features: ["a pattern one character off"] }
}

/**
 * A drawn pattern with a code point outside XML's Char inserted at a drawn place, `points` drawing it: an ASCII control
 * character but tab, line feed and carriage return, or U+FFFE or U+FFFF, the code points past ASCII outside it that a
 * PostgreSQL text holds.
 */
const outsideXmlOf =
	(points: Gen<string>, feature: XsdPatternFeature): Gen<DrawnText> =>
	(source) => {
		const pattern = Array.from(source.draw(patternGen).xsd)
		const at = source.draw(int(0, pattern.length))
		return {
			text: Arr.join([...pattern.slice(0, at), source.draw(points), ...pattern.slice(at)], ""),
			features: [feature]
		}
	}

const asciiOutsideXml = outsideXmlOf(
	element(["\u0001", "\u0008", "\u000B", "\u000C", "\u001F"] as const),
	"an ASCII code point outside XML's Char"
)

const pastAsciiOutsideXml = outsideXmlOf(
	element(["\uFFFE", "\uFFFF"] as const),
	"a code point past ASCII outside XML's Char"
)

/** A run of up to sixteen of the grammar's characters and category names. */
const run: Gen<DrawnText> = (source) => ({
	text: Arr.join(
		source.draw(
			array(
				element([...grammarCharacters, "\\p{Lu}", "\\P{IsBasicLatin}", "-[", "{2,3}", "{3,2}"]),
				{
					min: 0,
					max: 16
				}
			)
		),
		""
	),
	features: ["a run of the grammar's characters"]
})

/** How far a nesting's closing brackets are off its depth: none most often, one too few or one too many. */
const closesOff: Gen<number> = weighted([
	[2, constant(0)],
	[1, constant(-1)],
	[1, constant(1)]
])

/**
 * Groups or class subtractions nested `depth` deep, `kind` drawn, closed `off` brackets past their depth:
 * `((…(a){2}…){2}){2}`, a count at every level, and `[a-[b-[…]]]`, a class of a subtraction within it nested and closed
 * where it is two or more deep and every bracket closes.
 */
const nestedOf =
	(depth: Gen<number>, kind: Gen<"groups" | "subtractions">, off: Gen<number>): Gen<DrawnText> =>
	(source) => {
		const deepness = source.draw(depth)
		const closes = Math.max(deepness + source.draw(off), 0)
		const past: ReadonlyArray<XsdPatternFeature> =
			deepness >= 1000 ? ["nesting past a thousand"] : []
		const closed: ReadonlyArray<XsdPatternFeature> =
			deepness >= 2 && closes === deepness ? ["a class subtraction nested and closed"] : []
		return source.draw(kind) === "groups"
			? {
					text: `${Str.repeat(deepness)("(")}a${Str.repeat(closes)("){2}")}`,
					features: ["nested groups", ...past]
				}
			: {
					text: `[a${Str.repeat(deepness - 1)("-[b")}${Str.repeat(closes)("]")}`,
					features: ["nested class subtractions", ...closed, ...past]
				}
	}

/** Nestings from one to nine deep, or from 1,000 to 2,000, each closed, or with one closing bracket too few or too many. */
const nested: Gen<DrawnText> = nestedOf(
	(source) =>
		source.draw(element([false, true])) ? source.draw(int(1000, 2000)) : source.draw(int(1, 9)),
	element(["groups", "subtractions"] as const),
	closesOff
)

/** A drawn pattern of every construct, which the reader admits. */
const ofEveryConstruct: Gen<DrawnText> = (s) => ({
	text: s.draw(patternGen).xsd,
	features: ["a pattern of every construct"]
})

/** A construct outside the grammar, which the reader refuses. */
const outside: Gen<DrawnText> = (s) => ({
	text: s.draw(refusedGen).source,
	features: ["a construct outside the grammar"]
})

/** A batch of 16 to 48 texts, each drawn from one of the spaces. */
const drawnBatch: Gen<Arr.NonEmptyReadonlyArray<DrawnText>> = (source) => {
	const drawn = source.draw(
		array(
			oneOf<DrawnText>([
				ofEveryConstruct,
				outside,
				offByOne,
				run,
				nested,
				asciiOutsideXml,
				pastAsciiOutsideXml
			]),
			{
				min: 16,
				max: 48
			}
		)
	)
	return Arr.isReadonlyArrayNonEmpty(drawn) ? drawn : assert.fail("a batch of at least 16 texts")
}

/** A drawn batch beside a text `aim` draws. */
const besides =
	(aim: Gen<DrawnText>): Gen<Arr.NonEmptyReadonlyArray<DrawnText>> =>
	(source) => [...source.draw(drawnBatch), source.draw(aim)]

/** A text stated whole, for the situation it reaches. */
const stated = (text: string, feature: XsdPatternFeature): Gen<DrawnText> =>
	constant({ text, features: [feature] })

/**
 * The batches, aimed: a turn aimed at a situation is a drawn batch beside a text of the arm that reaches it, by
 * construction: nestings closed, two to nine deep or past a thousand; a `)` before any `(`; a category the tables do
 * not hold; a count of 2 to 1; a drawn pattern holding a code point outside XML's Char, in ASCII or past it; the reader admitting a pattern of every construct and refusing one outside it.
 */
export const batchGen = steeredAt(drawnBatch, {
	"a pattern of every construct": besides(ofEveryConstruct),
	"a construct outside the grammar": besides(outside),
	"a pattern one character off": besides(offByOne),
	"a run of the grammar's characters": besides(run),
	"nested groups": besides(nestedOf(int(1, 9), constant("groups"), constant(0))),
	"nested class subtractions": besides(nestedOf(int(2, 9), constant("subtractions"), constant(0))),
	"a class subtraction nested and closed": besides(
		nestedOf(int(2, 9), constant("subtractions"), constant(0))
	),
	"nesting past a thousand": besides(nestedOf(int(1000, 2000), constant("groups"), constant(0))),
	"a group closed before one opens": besides(stated("a)(b", "a group closed before one opens")),
	"a category name the grammar lacks": besides(
		stated("\\p{Foo}", "a category name the grammar lacks")
	),
	"a count whose greatest is below its least": besides(
		stated("a{2,1}", "a count whose greatest is below its least")
	),
	"an ASCII code point outside XML's Char": besides(asciiOutsideXml),
	"a code point past ASCII outside XML's Char": besides(pastAsciiOutsideXml),
	"a text the reader admits": besides(ofEveryConstruct),
	"a text the reader refuses": besides(outside)
})

const tested: ExprDesc = { kind: "compute", fn: "isXsdPattern", args: [{ kind: "var", var: "v" }] }

/** Xml.isPattern(v) as a check lowers it. */
const term = succeeded(
	lowerWith("check", tested, { v: textColumn }, false, baseParams),
	"Xml.isPattern lowers in a check over any text"
).root

/** The library function's CREATE in the session's pg_temp, where the term's SQL calls it (support.ts temporaryLibrary). */
export const createLibrary = printStatement(libraryCreate("pg_temp", "isXsdPattern"))

/** The term's SQL over a batch's texts, `$1` their JSON array, in their order: PostgreSQL's verdict on each. */
export const testedSql = `SELECT (${renderSql(term.expr, plainRender)})::text FROM jsonb_array_elements_text($1::text::jsonb) WITH ORDINALITY AS r0(v, ord) ORDER BY r0.ord`

/** The host evaluator's verdict on a text (scalar/compute/evaluate.ts), over the term the SQL holds. */
export const hostVerdict = (text: string): boolean => {
	const table = predicateTable(term.expr)
	const value = succeeded(
		compiledExpr(table)(
			{ value: noValueLeaf, column: () => text, closed: () => undefined, param: noParamLeaf },
			patternMatchers(tablePatterns(table))
		),
		"the host evaluates isXsdPattern"
	)
	return typeof value === "boolean"
		? value
		: assert.fail(`the host's verdict is a boolean, not ${Formatter.format(value)}`)
}
