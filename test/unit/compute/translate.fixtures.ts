/** What the properties of translate.test.ts read: its spaces, models and helpers. */

import * as Engine from "@bjornpagen/grizzle-text/base/result"
import { complement, intersection, isEmpty } from "@bjornpagen/grizzle-text/regex/charset"
import { parsePattern } from "@bjornpagen/grizzle-text/regex/parse"
import { alphabetOf } from "@bjornpagen/grizzle-text/regex/source"
import { xmlSpaces } from "@bjornpagen/grizzle-text/regex/xml"
import { codePoints, codePointsText, collapsed } from "@bjornpagen/grizzle-text/text"
import { assert, assertNot, defined } from "@bjornpagen/testing/assert"
import {
	aimed,
	type Aimed,
	array,
	boolean,
	constant,
	element,
	type Gen,
	int,
	map,
	proportional,
	shuffled,
	weighted,
	steeredAt,
	type Steered
} from "@bjornpagen/testing/gen"
import { Array as Arr, Formatter, Number as Num, Record as Rec, String as Str } from "effect"
import type { ExprDesc } from "#compiler/ir/desc.ts"
import { predicateTable, type ScalarExpr } from "#compiler/ir/expr.ts"
import {
	compiledExpr,
	sqlNull,
	noParamLeaf,
	noValueLeaf
} from "#compiler/scalar/compute/evaluate.ts"
import { patternMatchers, tablePatterns } from "#compiler/scalar/regex/patterns.ts"
import type { HostValue } from "#compiler/scalar/values/identity.ts"
import { succeeded } from "#test/support/assert.ts"
import type { ModelValue } from "#test/support/oracle/evaluate/catalog.ts"
import { evaluate } from "#test/support/oracle/evaluate/catalog.ts"
import { patternMember } from "#test/support/oracle/reference/evaluate.ts"
import { type LeafBinding, testPg } from "#test/support/unit/compute/support.ts"
import {
	families,
	type Family,
	type FiniteLanguage,
	finiteLanguageOver,
	type Flags,
	patternOver,
	stringsOver
} from "#test/support/unit/text/generators.ts"

export const textColumn: LeafBinding = { kind: "column", type: testPg.text.scalar }

export const variable = (name: string): ExprDesc => ({ kind: "var", var: name })

export const text = (value: string): ExprDesc => ({ kind: "literal", value })

export const collapsing = (subject: ExprDesc): ExprDesc => ({
	kind: "compute",
	fn: "collapse",
	args: [subject]
})

export const translation = (subject: ExprDesc, from: ExprDesc, to: ExprDesc): ExprDesc => ({
	kind: "compute",
	fn: "translate",
	args: [subject, from, to]
})

/** A lowered term's value over a row, on the host and by the reference evaluator. */
export const values = (
	root: ScalarExpr,
	row: ReadonlyMap<string, string>
): { readonly host: HostValue; readonly reference: ModelValue } => {
	const table = predicateTable(root)
	const host = succeeded(
		Engine.mapError(
			compiledExpr(table)(
				{
					value: noValueLeaf,
					column: (ref) => row.get(ref.name),
					closed: () => undefined,
					param: noParamLeaf
				},
				patternMatchers(tablePatterns(table))
			),
			(stop) => new Error(Formatter.format(stop))
		),
		"the host evaluates it"
	)
	assertNot(host, sqlNull, "the host's value is a value, no operand being NULL")
	const reference = evaluate(root, {
		kind: "row",
		column: (ref) => row.get(ref.name),
		param: () => undefined,
		regexMember: patternMember
	})
	if (reference._tag !== "Success") {
		return assert.fail(`the reference evaluates it: ${Formatter.format(reference.failure)}`)
	}
	return { host, reference: reference.success }
}

/** The map applied by hand: each character of from, by its position, to to's; every other character itself. */
export const mapped = (
	value: string,
	from: ReadonlyArray<number>,
	to: ReadonlyArray<number>
): string =>
	codePointsText(
		Arr.map(codePoints(value), (c) => {
			const at = from.indexOf(c)
			return at < 0 ? c : defined(to[at])
		})
	)

/** A map over an alphabet: from distinct code points, to any of the alphabet's, position for position. */
interface MapCase {
	readonly from: ReadonlyArray<number>
	readonly to: ReadonlyArray<number>
}

const mapOver =
	(alphabet: Arr.NonEmptyReadonlyArray<number>): Gen<MapCase> =>
	(source) => {
		const from = Arr.dedupe(source.draw(array(element(alphabet), { min: 0, max: 4 })))
		const to = Arr.map(from, () => source.draw(element(alphabet)))
		return { from, to }
	}

/**
 * Tab, LF and CR beside the space they become in xs:normalizedString, the ASCII letters lowerAscii's edges are, their
 * neighbours @, [, ` and {, Latin-1 capital and small E acute, which lowerAscii keeps, and BMP's last and a
 * supplementary code point, where UTF-16 and code points part.
 */
const translationAlphabet: Arr.NonEmptyReadonlyArray<number> = [
	0x09, 0x0a, 0x0d, 0x20, 0x40, 0x41, 0x42, 0x5a, 0x5b, 0x60, 0x61, 0x7a, 0x7b, 0xc9, 0xe9, 0xffff,
	0x1f600
]

interface TranslationCase {
	readonly map: MapCase
	readonly texts: ReadonlyArray<string>
}

export type TranslationFeature =
	| "a character replaced"
	| "a character kept"
	| "a supplementary character replaced"
	| "a capital lowered"
	| "a non-ASCII letter kept"

const translationCase: Gen<TranslationCase> = (source) => ({
	map: source.draw(mapOver(translationAlphabet)),
	texts: source.draw(array(stringsOver(element(translationAlphabet), 8), { min: 1, max: 16 }))
})

/** The ASCII capitals, which lowerAscii lowers, and nothing else. */
export const isAsciiCapital = (c: number): boolean =>
	Num.between(c, { minimum: 0x41, maximum: 0x5a })

/** One case of the image search: a family, its pattern and flags, a map over its alphabet, and the texts probed. */
interface ImageCase {
	readonly family: number
	readonly source: string
	readonly flags: Flags
	readonly map: MapCase
	readonly texts: ReadonlyArray<string>
}

export type ImageFeature =
	| "an image member"
	| "a non-member"
	| "a member through a moved character"
	| "a match of the operand outside the image"
	| "a bounded operand"
	| "a wildcard operand"
	| "an exact image past the measures"

/**
 * A code point and a chain of plain code points at the edge of the depth grizzle holds a pattern to (
 * regexMaxDepth): the pattern and its own image fit the measure for every last run up to 196, and the exact image,
 * eight arcs deeper for the prefix and the suffix of any text it writes out around a pattern unanchored at either
 * end, passes it from a last run of 189. Each such case compiles a pattern of some 16,000 positions, so the arm is
 * drawn rarely.
 */
const deep =
	(alphabet: Arr.NonEmptyReadonlyArray<number>): Gen<readonly [string, Flags]> =>
	(s) => [
		`\\u{${s.draw(element(alphabet)).toString(16)}}(?:a{255}){61}b{${s.draw(int(189, 196))}}`,
		"u"
	]

const imageCase: Gen<ImageCase> = (source) => {
	const family = source.draw(int(0, families.length - 1))
	const f: Family = defined(families[family], "a family")
	const declared: Gen<readonly [string, Flags]> = weighted([
		[4, element(Arr.isReadonlyArrayNonEmpty(f.patterns) ? f.patterns : [["^$", "u"] as const])],
		[8, map(patternOver(f.alphabet), (p): readonly [string, Flags] => [p, "u"])],
		[4, (s): readonly [string, Flags] => ["^.*$", s.draw(boolean) ? "su" : "u"]],
		[1, deep(f.alphabet)]
	])
	const [pattern, flags] = source.draw(declared)
	return {
		family,
		source: pattern,
		flags,
		map: source.draw(mapOver(f.alphabet)),
		texts: source.draw(array(stringsOver(element(f.alphabet), 5), { min: 1, max: 12 }))
	}
}

/**
 * Every text the map takes to `value`: at each character, the character itself where the map does not move it, and
 * each character of from the map takes to it.
 */
export const preimages = (value: string, c: MapCase): ReadonlyArray<string> =>
	Arr.reduce(codePoints(value), [""], (prefixes: ReadonlyArray<string>, cp) => {
		const own = c.from.includes(cp) ? [] : [String.fromCodePoint(cp)]
		const moved = Arr.flatMap(c.from, (f, i) => (c.to[i] === cp ? [String.fromCodePoint(f)] : []))
		return Arr.flatMap(prefixes, (p) => Arr.map([...own, ...moved], (x) => `${p}${x}`))
	})

/** A fault planted in a valid translation or collapse, one for each refusal of the two. */
export type Fault =
	| "a to shorter than from"
	| "a to longer than from"
	| "a repeated character of from"
	| "a character no text holds"
	| "a term as from"
	| "a term as to"
	| "a subject that is no text"
	| "an unbounded subject in a query"
	| "a map of two lengths at the builder"
	| "a repeated character at the builder"
	| "a term as from at the builder"
	| "a subject that is no text at the builder"

const faults: Arr.NonEmptyReadonlyArray<Fault> = [
	"a to shorter than from",
	"a to longer than from",
	"a repeated character of from",
	"a character no text holds",
	"a term as from",
	"a term as to",
	"a subject that is no text",
	"an unbounded subject in a query",
	"a map of two lengths at the builder",
	"a repeated character at the builder",
	"a term as from at the builder",
	"a subject that is no text at the builder"
]

/**
 * The faults only a translation meets: its map's, and a subject unbounded in a query, which a collapse reads by
 * replace alone.
 */
const translateFaults: ReadonlySet<Fault> = new Set<Fault>([
	"an unbounded subject in a query",
	"a to shorter than from",
	"a to longer than from",
	"a repeated character of from",
	"a character no text holds",
	"a term as from",
	"a term as to",
	"a map of two lengths at the builder",
	"a repeated character at the builder",
	"a term as from at the builder"
])

/**
 * A valid term and the fault planted in it: a translation by a map Text.translate admits, or a collapse, lowered as
 * a check or a query, and two code points a fault is built from beside a code point no text holds, NUL or a lone
 * surrogate.
 */
interface Planted {
	readonly fault: Fault
	readonly term: "translate" | "collapse"
	readonly mode: "check" | "query"
	readonly map: MapCase
	readonly point: number
	readonly other: number
	readonly unheld: number
}

/** The planted case of `fault`, the rest of its parts drawn. */
const plantedOf =
	(fault: Fault): Gen<Planted> =>
	(source) => ({
		fault,
		term: translateFaults.has(fault)
			? "translate"
			: source.draw(element(["translate", "collapse"] as const)),
		mode: source.draw(element(["check", "query"] as const)),
		map: source.draw(mapOver(translationAlphabet)),
		point: source.draw(element(translationAlphabet)),
		other: source.draw(element(translationAlphabet)),
		unheld: source.draw(element([0x0, 0xd800, 0xdfff]))
	})

/**
 * The planted faults' space: each fault drawn, and a steered case whose turn aims at a pending fault planted with it
 * (plantedOf), which the property notes on every draw, so the steered phase reaches every situation in at most as many
 * cases as there are.
 */
export const plantedSpace: Aimed<Planted, Fault> = aimed(
	(source) => source.draw(plantedOf(source.draw(element(faults)))),
	{
		"a to shorter than from": plantedOf("a to shorter than from"),
		"a to longer than from": plantedOf("a to longer than from"),
		"a repeated character of from": plantedOf("a repeated character of from"),
		"a character no text holds": plantedOf("a character no text holds"),
		"a term as from": plantedOf("a term as from"),
		"a term as to": plantedOf("a term as to"),
		"a subject that is no text": plantedOf("a subject that is no text"),
		"an unbounded subject in a query": plantedOf("an unbounded subject in a query"),
		"a map of two lengths at the builder": plantedOf("a map of two lengths at the builder"),
		"a repeated character at the builder": plantedOf("a repeated character at the builder"),
		"a term as from at the builder": plantedOf("a term as from at the builder"),
		"a subject that is no text at the builder": plantedOf(
			"a subject that is no text at the builder"
		)
	}
)

export const vars: Readonly<Record<string, LeafBinding>> = {
	v: textColumn,
	w: textColumn,
	b: {
		kind: "column",
		type: testPg.regex("^[A-Za-z]{1,8}(?:-[A-Za-z0-9]{1,8}){0,3}$", "u").scalar
	},
	n: { kind: "column", type: testPg.integer.scalar }
}

/**
 * The operand of a cast: the image of a finite language under a drawn map (its members mapped, which its exact image
 * type holds and nothing else), a collapse of a finite language or of any text, any text, a language whose own
 * automaton passes the analysis bounds, `^[xy]*x[xy]{n}$`, x and y two code points, or a periodic language of no
 * bound, `^(?:xy)*x$`, whose every value reads `^(?:xy)*$`'s automaton along live states and ends one short of
 * accepting: an inclusion over a language of no byte bound (regex/inclusion.ts included) that took a live state for an
 * accepting one would never refute it.
 */
type Operand =
	| {
			readonly kind: "a translated language"
			readonly language: FiniteLanguage
			readonly map: MapCase
	  }
	| { readonly kind: "a collapsed language"; readonly language: FiniteLanguage }
	| { readonly kind: "a collapse of any text" }
	| { readonly kind: "any text" }
	| {
			readonly kind: "a language past the bounds"
			readonly x: number
			readonly y: number
			readonly count: number
	  }
	| { readonly kind: "a periodic language"; readonly x: number; readonly y: number }

/** A periodic language's pattern, `^(?:xy)*x$`, and the target it falls outside of by one character, `^(?:xy)*$`. */
export const periodicSources = (x: number, y: number): readonly [string, string] => [
	`^(?:${escapedPoint(x)}${escapedPoint(y)})*${escapedPoint(x)}$`,
	`^(?:${escapedPoint(x)}${escapedPoint(y)})*$`
]

/**
 * What it is cast to: a text type, a domain over one whose predicate bounds the length below the image's longest
 * member, so nothing proves it, the collapsed texts, every text with no tab, LF or CR and a space only between two
 * other characters, or a numeric, whose lexical form the operand is parsed into.
 */
type Target =
	| { readonly kind: "a text type"; readonly source: string }
	| {
			readonly kind: "a domain over a text type"
			readonly source: string
			readonly below: number
	  }
	| { readonly kind: "the collapsed texts" }
	| { readonly kind: "a numeric"; readonly precision: number; readonly scale: number }

/** The members of an operand's image, where a finite language's image has them. */
export const imageMembers = (operand: Operand): ReadonlyArray<string> | undefined => {
	switch (operand.kind) {
		case "a translated language":
			return Arr.map(operand.language.members, (m) => mapped(m, operand.map.from, operand.map.to))
		case "a collapsed language":
			return Arr.map(operand.language.members, collapsed)
		case "a collapse of any text":
		case "any text":
		case "a language past the bounds":
		case "a periodic language":
			return undefined
	}
}

/** A code point as its braced escape, which means itself inside a class and out. */
export const escapedPoint = (c: number): string => `\\u{${c.toString(16)}}`

/** A text as the alternation arm that spells it, each code point its braced escape. */
const spelled = (value: string): string => Arr.join(Arr.map(codePoints(value), escapedPoint), "")

/**
 * A text type a drawn image is or is not inside: every text over its code points, or exactly its members, each with
 * one of them dropped half the time and more of the alphabet's added.
 */
const textTarget =
	(image: ReadonlyArray<string>): Gen<string> =>
	(source) => {
		const drop = source.draw(boolean)
		if (source.draw(boolean)) {
			const points = Arr.dedupe(Arr.flatMap(image, codePoints))
			const kept = drop ? points.slice(1) : points
			const more = source.draw(array(element(translationAlphabet), { min: 0, max: 3 }))
			return `^[${Arr.join(Arr.map([...kept, ...more], escapedPoint), "")}]*$`
		}
		const members = Arr.dedupe(image)
		const kept = drop ? members.slice(1) : members
		const more = source.draw(
			array(stringsOver(element(translationAlphabet), 3), { min: 0, max: 3 })
		)
		return `^(?:${Arr.join(Arr.map([...kept, ...more], spelled), "|")})$`
	}

/**
 * The collapsed texts, every text with no tab, LF or CR and a space only between two other characters, the collapse of
 * any text a member; within `length` characters where a bound is given, which the collapse of a text that long keeps.
 */
export const collapsedTexts = (length: number | undefined): string =>
	length === undefined
		? "^(?:[^ \\t\\n\\r]+(?: [^ \\t\\n\\r]+)*)?$"
		: length === 0
			? "^$"
			: length === 1
				? "^[^ \\t\\n\\r]?$"
				: `^(?:[^ \\t\\n\\r](?:[^\\t\\n\\r]{0,${length - 2}}[^ \\t\\n\\r])?)?$`

/** The longest member of a finite language, in code points. */
export const longestOf = (members: ReadonlyArray<string>): number =>
	Arr.reduce(members, 0, (most, m) => Math.max(most, codePoints(m).length))

/**
 * The most members a cast's finite language holds: a search budget, no claim. A target is spelled from the image's
 * members, so a larger language mostly passes the analysis bounds, where the property sees only the refusal that
 * names them, and a case past it costs much and judges little.
 */
const castMembers = 64

const castGen: Gen<readonly [Operand, Target]> = (source) => {
	const language = source.draw(finiteLanguageOver(translationAlphabet, castMembers))
	const operand = source.draw(
		weighted<Operand>([
			[
				4,
				(s) => ({
					kind: "a translated language",
					language,
					map: s.draw(mapOver(translationAlphabet))
				})
			],
			[2, () => ({ kind: "a collapsed language", language })],
			[1, () => ({ kind: "a collapse of any text" })],
			[1, () => ({ kind: "any text" })],
			[
				1,
				(s) => {
					const [x, y] = s.draw(shuffled(translationAlphabet, { min: 2, max: 2 }))
					return {
						kind: "a language past the bounds",
						x: defined(x, "a first code point"),
						y: defined(y, "a second code point"),
						count: s.draw(int(11, 13))
					}
				}
			]
		])
	)
	const image = imageMembers(operand) ?? language.members
	const longest = longestOf(image)
	const target = source.draw(
		weighted<Target>([
			[4, (s) => ({ kind: "a text type", source: s.draw(textTarget(image)) })],
			[
				1,
				(s) => ({
					kind: "a domain over a text type",
					source: s.draw(textTarget(image)),
					below: longest - 1
				})
			],
			[1, () => ({ kind: "the collapsed texts" })],
			[1, (s) => ({ kind: "a numeric", precision: s.draw(int(20, 60)), scale: s.draw(int(0, 10)) })]
		])
	)
	return [operand, target] as const
}

export type TranslatedInclusion =
	| "an image inside the target"
	| "an image outside the target"
	| "a domain's predicate unproved"
	| "any text outside the target"
	| "a collapse inside the collapsed texts"
	| "a refinement past the analysis bounds"
	| "a parse past the analysis bounds"
	| "a periodic language outside the target"

/** XML's four white space characters beside no-break space and line separator, which XML does not count, and letters. */
const spaceAlphabet: Arr.NonEmptyReadonlyArray<number> = [
	0x09, 0x0a, 0x0d, 0x20, 0x61, 0x62, 0xa0, 0x2028, 0xe9, 0x1f600
]

/** A character of the alphabet, the space twice as often as each other one. */
const spaceCharacter: Gen<number> = proportional(
	Arr.map(spaceAlphabet, (point) => [point === 0x20 ? 2 : 1, constant(point)] as const)
)

/** XML Schema's collapse as its definition reads: pieces cut at every run of white space, the empty ones dropped. */
export const byDefinition = (value: string): string =>
	Arr.join(
		Arr.filter(
			Arr.reduce(codePoints(value), [""], (pieces: ReadonlyArray<string>, c) =>
				isXmlSpace(c)
					? [...pieces, ""]
					: [...pieces.slice(0, -1), `${pieces.at(-1) ?? ""}${String.fromCodePoint(c)}`]
			),
			(piece) => piece.length > 0
		),
		" "
	)

export const isXmlSpace = (c: number): boolean =>
	c === 0x09 || c === 0x0a || c === 0x0d || c === 0x20

export type CollapseFeature =
	| "a run folded"
	| "an end trimmed"
	| "a no-break space kept"
	| "a character replaced"

/** One case of the collapse image: a pattern over an alphabet dense in white space, and the texts probed. */
interface CollapseCase {
	readonly source: string
	readonly flags: Flags
	readonly texts: ReadonlyArray<string>
}

/**
 * Whether the collapse of a case's language is stated exactly, by what XML Schema's collapse makes of it: a language
 * whose alphabet holds no white space is its own image; one whose alphabet holds nothing else collapses to the empty
 * text alone; and the texts over a class, `^[A]*$` or `^.*$`, collapse to every collapsed text over A's other
 * characters. Any other language's image is held more loosely, and "none" says so.
 */
export const exactImage = (
	c: CollapseCase
): "none" | "the language itself" | "the empty text" | "every collapsed text" => {
	const parsed = parsePattern(c.source, c.flags)
	if (!parsed.ok || parsed.value.kind === "never") {
		return "none"
	}
	const alphabet = alphabetOf(parsed.value)
	if (isEmpty(intersection(alphabet, xmlSpaces))) {
		return "the language itself"
	}
	if (isEmpty(intersection(alphabet, complement(xmlSpaces)))) {
		return "the empty text"
	}
	const overClass =
		c.source === "^.*$" ||
		(Str.startsWith("^[")(c.source) &&
			Str.endsWith("]*$")(c.source) &&
			!Str.includes("]")(Str.slice(2, -3)(c.source)))
	return overClass ? "every collapsed text" : "none"
}

export type CollapseImageFeature =
	| "an image member"
	| "an image non-member"
	| "an exact image"
	| "a bounded image"
	| "an image with no white space"

const collapseCase: Gen<CollapseCase> = (source) => {
	const declared: Gen<readonly [string, Flags]> = weighted([
		[4, map(patternOver(spaceAlphabet), (p): readonly [string, Flags] => [p, "u"])],
		[1, (s): readonly [string, Flags] => ["^.*$", s.draw(boolean) ? "su" : "u"]],
		[1, (s): readonly [string, Flags] => [`^.{0,${s.draw(int(0, 12))}}$`, "su"]],
		[
			1,
			element([
				["^[ab]{1,6}$", "u"],
				["^[ \\ta]*$", "u"],
				["^ *$", "u"]
			] as const)
		]
	])
	const [pattern, flags] = source.draw(declared)
	return {
		source: pattern,
		flags,
		texts: source.draw(array(stringsOver(spaceCharacter, 8), { min: 1, max: 16 }))
	}
}

/** A translation case of the map `from` to `to` over the texts `texts`. */
const translationOf = (
	from: ReadonlyArray<number>,
	to: ReadonlyArray<number>,
	texts: ReadonlyArray<string>
): Gen<TranslationCase> => constant<TranslationCase>({ map: { from, to }, texts })

/**
 * Each situation of the translation property beside the case that reaches it on every draw: `a` mapped to `z` over
 * `a`, no map over `a`, U+1F600 mapped to `a` over itself, a capital, and É; the situations are read off it, so none
 * lacks its aim.
 */
const translationAims = {
	"a character replaced": translationOf([0x61], [0x7a], ["a"]),
	"a character kept": translationOf([], [], ["a"]),
	"a supplementary character replaced": translationOf([0x1f600], [0x61], ["\u{1f600}"]),
	"a capital lowered": translationOf([], [], ["A"]),
	"a non-ASCII letter kept": translationOf([], [], ["\u00c9"])
} as const satisfies { readonly [S in TranslationFeature]?: Gen<TranslationCase> }

/** The translation property's situations, one per aim. */
export const translationSituations: ReadonlyArray<TranslationFeature> = Rec.keys(translationAims)

/**
 * The translation property's space: translationCase, and a steered case whose turn aims at a pending situation drawn
 * at it (translationAims), so the steered phase reaches every situation in at most as many cases as there are.
 */
export const translationSpace: Steered<TranslationCase, TranslationFeature> = steeredAt(
	translationCase,
	translationAims
)

/** An image case of the first family over `source` under `flags`, the map `from` to `to`, probed at `texts`. */
const imageCaseOf = (
	source: string,
	flags: Flags,
	from: ReadonlyArray<number>,
	to: ReadonlyArray<number>,
	texts: ReadonlyArray<string>
): Gen<ImageCase> => constant<ImageCase>({ family: 0, source, flags, map: { from, to }, texts })

/**
 * Each situation of the image property beside the case that reaches it on every draw: every text over `a`, a member;
 * `a` alone over `b`, a non-member of a bounded operand; `a` mapped to `b` over `b`, a member through the moved `a`,
 * and over `a`, which the operand matches and the image does not hold; every text under the flags su, a wildcard; and
 * the deep chain with `a` moved to `b`, whose exact image, written out around the moved character, passes the measures.
 * The situations are read off it, so none lacks its aim.
 */
const imageAims = {
	"an image member": imageCaseOf("^.*$", "u", [], [], ["a"]),
	"a non-member": imageCaseOf("^a$", "u", [], [], ["b"]),
	"a member through a moved character": imageCaseOf("^a$", "u", [0x61], [0x62], ["b"]),
	"a match of the operand outside the image": imageCaseOf("^a$", "u", [0x61], [0x62], ["a"]),
	"a bounded operand": imageCaseOf("^a$", "u", [], [], ["a"]),
	"a wildcard operand": imageCaseOf("^.*$", "su", [], [], ["a"]),
	"an exact image past the measures": (source) => {
		const f = defined(families[0], "a family")
		const [pattern, flags] = source.draw(deep(f.alphabet))
		return { family: 0, source: pattern, flags, map: { from: [0x61], to: [0x62] }, texts: ["a"] }
	}
} as const satisfies { readonly [S in ImageFeature]?: Gen<ImageCase> }

/** The image property's situations, one per aim. */
export const imageSituations: ReadonlyArray<ImageFeature> = Rec.keys(imageAims)

/**
 * The image property's space: imageCase, and a steered case whose turn aims at a pending situation drawn at it
 * (imageAims), so the steered phase reaches every situation in at most as many cases as there are.
 */
export const imageSpace: Steered<ImageCase, ImageFeature> = steeredAt(imageCase, imageAims)

/** A one-member language of a drawn code point, its member a text of one character. */
const oneCharacter: Gen<FiniteLanguage> = (source) => {
	const point = source.draw(element(translationAlphabet))
	return { source: `^${escapedPoint(point)}$`, members: [String.fromCodePoint(point)] }
}

/**
 * A drawn map's image of a one-character language, cast into every text over the image's characters, which holds it,
 * or into the one text of its member and a drawn character more, which does not.
 */
const translatedOne =
	(inside: boolean): Gen<readonly [Operand, Target]> =>
	(source) => {
		const operand: Operand = {
			kind: "a translated language",
			language: source.draw(oneCharacter),
			map: source.draw(mapOver(translationAlphabet))
		}
		const image = imageMembers(operand) ?? []
		const points = Arr.flatMap(image, codePoints)
		const more = source.draw(element(translationAlphabet))
		return [
			operand,
			{
				kind: "a text type",
				source: inside
					? `^[${Arr.join(Arr.map(points, escapedPoint), "")}]*$`
					: `^${Arr.join(Arr.map(image, spelled), "")}${escapedPoint(more)}$`
			}
		] as const
	}

/** The language past the analysis bounds over two drawn code points, cast into `target`. */
const pastBounds =
	(target: Target): Gen<readonly [Operand, Target]> =>
	(source) => {
		const [x, y] = source.draw(shuffled(translationAlphabet, { min: 2, max: 2 }))
		return [
			{
				kind: "a language past the bounds",
				x: defined(x, "a first code point"),
				y: defined(y, "a second code point"),
				count: source.draw(int(11, 13))
			},
			target
		] as const
	}

/**
 * Each situation of the cast property beside the case that reaches it on every draw: one character's image cast into
 * every text over its characters, and into the one text of it and a character more; any text cast into a domain whose
 * predicate nothing proves, and into the texts of `a`; the collapse of any text into the collapsed texts; and the
 * language past the bounds cast into a text type and into a numeric. The situations are read off it, so none lacks its
 * aim.
 */
const castAims = {
	"an image inside the target": translatedOne(true),
	"an image outside the target": translatedOne(false),
	"a domain's predicate unproved": constant<readonly [Operand, Target]>([
		{ kind: "any text" },
		{ kind: "a domain over a text type", source: "^a*$", below: 0 }
	]),
	"any text outside the target": constant<readonly [Operand, Target]>([
		{ kind: "any text" },
		{ kind: "a text type", source: "^a*$" }
	]),
	"a collapse inside the collapsed texts": constant<readonly [Operand, Target]>([
		{ kind: "a collapse of any text" },
		{ kind: "the collapsed texts" }
	]),
	"a refinement past the analysis bounds": pastBounds({ kind: "a text type", source: "^a*$" }),
	"a parse past the analysis bounds": pastBounds({ kind: "a numeric", precision: 20, scale: 0 }),
	"a periodic language outside the target": (source) => {
		const [x, y] = source.draw(shuffled(translationAlphabet, { min: 2, max: 2 }))
		const operand: Operand = {
			kind: "a periodic language",
			x: defined(x, "a first code point"),
			y: defined(y, "a second code point")
		}
		return [
			operand,
			{ kind: "a text type", source: periodicSources(operand.x, operand.y)[1] }
		] as const
	}
} as const satisfies { readonly [S in TranslatedInclusion]?: Gen<readonly [Operand, Target]> }

/** The cast property's situations, one per aim. */
export const castSituations: ReadonlyArray<TranslatedInclusion> = Rec.keys(castAims)

/**
 * The cast property's space: castGen, and a steered case whose turn aims at a pending situation drawn at it
 * (castAims), so the steered phase reaches every situation in at most as many cases as there are.
 */
export const castSpace: Steered<readonly [Operand, Target], TranslatedInclusion> = steeredAt(
	castGen,
	castAims
)

/**
 * Each situation of the XML white space property beside the texts that reach it on every draw: a run of two spaces, a
 * leading space, a no-break space between letters, and a tab; the situations are read off it, so none lacks its aim.
 */
const spaceAims = {
	"a run folded": constant(["a  b"]),
	"an end trimmed": constant([" a"]),
	"a no-break space kept": constant(["a\u00a0b"]),
	"a character replaced": constant(["a\tb"])
} as const satisfies { readonly [S in CollapseFeature]?: Gen<ReadonlyArray<string>> }

/** The XML white space property's situations, one per aim. */
export const spaceSituations: ReadonlyArray<CollapseFeature> = Rec.keys(spaceAims)

/**
 * The XML white space property's space: up to 24 texts of up to 10 characters dense in white space, and a steered case
 * whose turn aims at a pending situation drawn at it (spaceAims), so the steered phase reaches every situation in at
 * most as many cases as there are.
 */
export const spaceTexts: Steered<ReadonlyArray<string>, CollapseFeature> = steeredAt(
	array(stringsOver(spaceCharacter, 10), { min: 1, max: 24 }),
	spaceAims
)

/**
 * One to six of `a` and `b`, a bounded language of no white space whose collapse is itself, its image exact, probed at
 * `a`, a member, and at é, which it does not hold.
 */
const lettersCase = constant<CollapseCase>({
	source: "^[ab]{1,6}$",
	flags: "u",
	texts: ["a", "\u00e9"]
})

/**
 * Each situation of the collapse image property beside the case that reaches it on every draw (lettersCase, which
 * reaches all five); the situations are read off it, so none lacks its aim.
 */
const collapseAims = {
	"an image member": lettersCase,
	"an image non-member": lettersCase,
	"an exact image": lettersCase,
	"a bounded image": lettersCase,
	"an image with no white space": lettersCase
} as const satisfies { readonly [S in CollapseImageFeature]?: Gen<CollapseCase> }

/** The collapse image property's situations, one per aim. */
export const collapseSituations: ReadonlyArray<CollapseImageFeature> = Rec.keys(collapseAims)

/**
 * The collapse image property's space: collapseCase, and a steered case whose turn aims at a pending situation drawn
 * at it (collapseAims), so the steered phase reaches every situation in at most as many cases as there are.
 */
export const collapseSpace: Steered<CollapseCase, CollapseImageFeature> = steeredAt(
	collapseCase,
	collapseAims
)
