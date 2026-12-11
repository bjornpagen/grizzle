/** What the property of xsd-counts.test.ts reads: its space of XML Schema patterns of counts past 255, and their texts. */

import { xsdPattern } from "@bjornpagen/grizzle-text/regex/xsd"
import {
	array,
	constant,
	element,
	type Gen,
	int,
	type Steered,
	steeredAt
} from "@bjornpagen/testing/gen"
import { Array as Arr, Formatter, String as Str } from "effect"
import type { RegexSpaceMeasure } from "#compiler/core/errors.ts"
import { pastRawSpace } from "#compiler/ir/pattern-space.ts"
import { succeeded } from "#test/support/assert.ts"

/**
 * What a case reached: which count passes 255, a nested count, which side of PostgreSQL's regex compile space as
 * grizzle measures it (ir/pattern-space.ts pastRawSpace) its pattern stands, and texts the pattern holds and does not.
 */
export type CountsFeature =
	| "a least count past 255"
	| "a greatest count past 255"
	| "an unbounded greatest"
	| "a nested count"
	| "a pattern within the compile space"
	| "a pattern past the compile space"
	| "a text the pattern holds"
	| "a text the pattern does not hold"

/** The body a count repeats: a character, a class of two, or a group of two characters, and a word of it. */
interface Body {
	readonly xsd: string
	readonly word: Gen<string>
}

const bodies: Arr.NonEmptyReadonlyArray<Body> = [
	{ xsd: "a", word: () => "a" },
	{ xsd: "[ab]", word: element(["a", "b"]) },
	{ xsd: "(ab)", word: () => "ab" }
]

/**
 * An XML Schema pattern of a body repeated `x{m,n}`, `x{m}` or `x{m,}` with a count past 255, as a whole or inside a
 * group repeated, which multiplies its counts: two or three times, or the fewest times from two that put the pattern
 * past the compile space (ir/pattern-space.ts pastRawSpace), its first group count past it, so both sides of the
 * bound are drawn; and the side of the bound it stands on: within it, texts of whole words of the body at the counts'
 * edges, each word count the least's, the greatest's, and one either side, with a text one code point off a word;
 * past it, the measure that passes it, which Xml.pattern refuses.
 */
interface CountsCase {
	readonly pattern: string
	/** The count past 255 a raw ARE states, which PostgreSQL refuses. */
	readonly past: number
	readonly space: CountsSpace
	readonly features: ReadonlyArray<CountsFeature>
}

/** Which side of the compile space a case's pattern stands on, and what the property checks there. */
type CountsSpace =
	| { readonly kind: "within"; readonly texts: Arr.NonEmptyReadonlyArray<string> }
	| { readonly kind: "past"; readonly measure: RegexSpaceMeasure }

/**
 * The fewest times from two a group of `piece` repeats to put its pattern past PostgreSQL's regex compile space as
 * grizzle measures it (ir/pattern-space.ts pastRawSpace): each time adds the piece's raw NFA again, its longest path
 * among it, so some count passes.
 */
const firstPast = (piece: string): number => {
	for (let times = 2; ; times++) {
		const pattern = `(${piece}){${times}}`
		if (pastRawSpace(succeeded(xsdPattern(pattern), pattern)) !== undefined) {
			return times
		}
	}
}

/** Which count passes 255: the least, the greatest, or the least of an unbounded greatest. */
type Which = "least" | "greatest" | "unbounded"

const whiches = element<Which>(["least", "greatest", "unbounded"])

/** How the piece stands: alone, in a group repeated two or three times, or in one repeated past the compile space. */
type Nesting = "alone" | "nested" | "past the compile space"

const nestings = element<Nesting>(["alone", "nested", "past the compile space"])

/** A case whose count past 255 is drawn from `whichOf` and its nesting from `nestingOf`. */
const countsCaseOf =
	(whichOf: Gen<Which>, nestingOf: Gen<Nesting>): Gen<CountsCase> =>
	(source) => {
		const body = source.draw(element(bodies))
		const which = source.draw(whichOf)
		const min = which === "greatest" ? source.draw(int(0, 255)) : source.draw(int(256, 600))
		const max: number | "unbounded" =
			which === "unbounded"
				? "unbounded"
				: which === "greatest"
					? source.draw(int(256, 600))
					: min + source.draw(int(0, 300))
		const quantifier =
			max === "unbounded" ? `{${min},}` : max === min ? `{${min}}` : `{${min},${max}}`
		const piece = `${body.xsd}${quantifier}`
		const nesting = source.draw(nestingOf)
		const outer =
			nesting === "alone" ? 1 : nesting === "nested" ? source.draw(int(2, 3)) : firstPast(piece)
		const pattern = outer === 1 ? piece : `(${piece}){${outer}}`
		const least = outer * min
		const greatest = max === "unbounded" ? least + outer : outer * max
		const words = (count: number): string =>
			Arr.join(source.draw(array(body.word, { min: count, max: count })), "")
		const counts = Arr.dedupe(
			Arr.filter([least - 1, least, least + 1, greatest, greatest + 1], (c) => c >= 0)
		)
		const measure = pastRawSpace(succeeded(xsdPattern(pattern), pattern))
		const space: CountsSpace =
			measure === undefined
				? { kind: "within", texts: [`${words(least)}c`, ...Arr.map(counts, words)] }
				: { kind: "past", measure }
		return {
			pattern,
			past: max === "unbounded" || which === "least" ? min : max,
			space,
			features: [
				space.kind === "within"
					? "a pattern within the compile space"
					: "a pattern past the compile space",
				which === "least"
					? "a least count past 255"
					: which === "greatest"
						? "a greatest count past 255"
						: "an unbounded greatest",
				...(outer === 1 ? [] : ["a nested count" as const])
			]
		}
	}

/**
 * The property's space: every count and nesting drawn alike, and a case aimed at a pending situation drawn with the
 * count or the nesting that reaches it.
 */
export const countsSpace: Steered<CountsCase, CountsFeature> = steeredAt(
	countsCaseOf(whiches, nestings),
	{
		"a least count past 255": countsCaseOf(constant("least"), nestings),
		"a greatest count past 255": countsCaseOf(constant("greatest"), nestings),
		"an unbounded greatest": countsCaseOf(constant("unbounded"), nestings),
		"a nested count": countsCaseOf(whiches, constant("nested")),
		"a pattern past the compile space": countsCaseOf(whiches, constant("past the compile space"))
	}
)

/** A case as it prints: its pattern, and its texts' lengths within the compile space or the measure past it. */
export const showCounts = (c: CountsCase): string =>
	c.space.kind === "within"
		? `${c.pattern} over texts of ${Arr.join(
				Arr.map(c.space.texts, (t) => `${Str.length(t)}`),
				", "
			)} code units`
		: `${c.pattern}, past the compile space: ${Formatter.format(c.space.measure)}`
