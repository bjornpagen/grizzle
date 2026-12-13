import { charSet } from "@bjornpagen/grizzle-text/regex/charset"
import { lookOutsideCall } from "@bjornpagen/grizzle-text/regex/ir"
import { RegexBuilder, type RegexNode, seq, set } from "@bjornpagen/grizzle-text/regex/ir"
import { codePointsText } from "@bjornpagen/grizzle-text/text"
import {
	array,
	boolean,
	constant,
	element,
	type Gen,
	int,
	map,
	oneOf,
	weighted
} from "@bjornpagen/testing/gen"
import { Array as Arr, Number as Num, Option, pipe, String as Str } from "effect"

/**
 * Generators for the regex differential tests: admitted patterns written in every spelling the grammar
 * accepts, and strings over alphabets chosen to probe one semantic edge each. ECMAScript RegExp appears only in the
 * tests that import these, as the development oracle; it never appears under src/.
 */
type Flags = "u" | "su"

/**
 * One family: an alphabet the strings and pattern literals draw from, and handwritten patterns that aim at the edge.
 */
interface Family {
	readonly name: string
	readonly alphabet: Arr.NonEmptyReadonlyArray<number>
	readonly patterns: ReadonlyArray<readonly [source: string, flags: Flags]>
}

/** A value the generator's own indexing guarantees: its absence is a bug in the generator. */
const defined = <T>(value: T | undefined, what: string): T => {
	if (value === undefined) {
		throw new Error(`expected ${what}`)
	}
	return value
}

const cps = (text: string): Arr.NonEmptyReadonlyArray<number> => {
	const chars = Arr.fromIterable(text)
	if (!Arr.isReadonlyArrayNonEmpty(chars)) {
		throw new Error("an alphabet holds at least one code point")
	}
	return Arr.map(chars, (ch) =>
		Option.getOrThrowWith(Str.codePointAt(ch, 0), () => new Error("a code point"))
	)
}

/**
 * ASCII digits, other decimal digits that ECMAScript's \d and \w exclude, and their neighbors: ARABIC-INDIC DIGIT ZERO
 * (U+0660), EXTENDED ARABIC-INDIC DIGIT FOUR (U+06F4), DEVANAGARI DIGIT ZERO (U+0966), THAI DIGIT ONE (U+0E51),
 * FULLWIDTH DIGIT ZERO (U+FF10), MATHEMATICAL BOLD DIGIT ZERO (U+1D7CE), SUPERSCRIPT TWO (U+00B2) and CIRCLED DIGIT ONE
 * (U+2460).
 */
const nonAsciiDigits = [
	0x0660, 0x0669, 0x06f4, 0x0966, 0x0e51, 0xff10, 0xff19, 0x1d7ce, 0x1d7ff, 0x00b2, 0x2460
] as const

/**
 * ECMAScript's four line terminators, and whitespace that is not one of them, each in NFC, as a storable text's
 * characters are (EN SPACE, U+2002, where EN QUAD, U+2000, would normalize to it).
 */
const lineTerminators = [0x0a, 0x0d, 0x2028, 0x2029] as const
const otherSpace = [
	0x09, 0x0b, 0x0c, 0x20, 0x85, 0xa0, 0x1680, 0x2002, 0x200b, 0x3000, 0xfeff
] as const

const supplementary = [0x10000, 0x1f600, 0x1f601, 0x20bb7, 0x10fffe, 0x10ffff] as const
const bmpHigh = [0xd7ff, 0xe000, 0xfffd, 0xffff] as const

export const families = [
	{
		name: "non-ASCII digits",
		alphabet: [...cps("0129-._aZ"), ...nonAsciiDigits],
		patterns: [
			["^\\d+$", "u"],
			["^\\d{2}-\\d{7}$", "u"],
			["\\d", "u"],
			["^\\D*$", "u"],
			["^[0-9]+(?:\\.[0-9]+)?$", "u"],
			["^\\w+$", "u"],
			["\\W", "u"],
			["^[\\d_]{1,3}$", "u"],
			["^[^\\d]$", "u"],
			["^(\\d*)\\.(\\d*)\\.(\\d*)$", "u"],
			["[\\u0660-\\u0669]", "u"],
			["^\\u{1D7CE}\\d$", "u"]
		]
	},
	{
		name: "line terminators",
		alphabet: [...cps("ab"), ...lineTerminators, ...otherSpace],
		patterns: [
			["^.*$", "u"],
			["^.*$", "su"],
			["^.+$", "u"],
			["a.b", "u"],
			["a.b", "su"],
			["^[^\\n]*$", "u"],
			["\\r\\n", "u"],
			["^[\\n\\r\\u2028\\u2029]+$", "u"],
			["^a$", "u"],
			["[\\t\\v\\f ]", "u"],
			["^(?:a|\\u2028)*$", "u"],
			["^.?$", "su"],
			["\\u0085", "u"]
		]
	},
	{
		name: "anchors",
		alphabet: cps("abc\n"),
		patterns: [
			["^a", "u"],
			["a$", "u"],
			["^$", "u"],
			["^a|b$", "u"],
			["(?:^|b)a", "u"],
			["a(?:$|b)", "u"],
			["^(?:a$)?", "u"],
			["a^", "u"],
			["$a", "u"],
			["(?:^)*a", "u"],
			["(^a)*b", "u"],
			["$^", "u"],
			["^(a|b)*$", "u"],
			["^[a-c]{2,3}$", "u"],
			["(?:a|^)(?:b|$)", "u"],
			["(?:a|$)*b", "u"],
			["(?:a?$)*", "u"],
			["^(?:(?:a|$|)b?)+c", "u"],
			["(?:(?:^|a)(?:b|$))*c", "u"],
			["(?:a$|b)+", "u"],
			["(?:(?:a|^)*b|$)*c", "u"],
			["(?:(?:.|$|){0,2})+b", "u"],
			["(?:(?:^){3}){2}a", "u"],
			["^^a$$", "u"],
			["(?:(?:^|b)(?:c|$)){2,}a?", "u"]
		]
	},
	{
		name: "negated classes",
		alphabet: [...cps("aAz-]^\\"), ...supplementary, ...bmpHigh],
		patterns: [
			["^[^a]$", "u"],
			["^[^a-z]+$", "u"],
			["[^\\u0001-\\uFFFF]", "u"],
			["^[^\\w]*$", "u"],
			["^\\W+$", "u"],
			["^[^]$", "u"],
			["^[^\\-\\]]$", "u"],
			["^[^\\^]+$", "u"],
			["^[\\uD7FF-\\uE000]$", "u"],
			["^[\\u{10000}-\\u{10FFFF}]+$", "u"],
			["^[^\\uD83D\\uDE00]$", "u"],
			["[^\\\\a]", "u"],
			["^[^\\D]$", "u"]
		]
	},
	{
		name: "empty string",
		alphabet: cps("ab"),
		patterns: [
			["", "u"],
			["^$", "u"],
			["^(?:)$", "u"],
			["^a?$", "u"],
			["^a*$", "u"],
			["^(a|)$", "u"],
			["^(?:a|b){0,2}$", "u"],
			["^a+$", "u"],
			["^(?:a{0})$", "u"],
			["^.+$", "su"],
			["()", "u"],
			["^(|a)b?$", "u"],
			["^(?:a?){12}$", "u"],
			["^(?:a|){6}b(?:|b){6}$", "u"],
			["^(?:(?:a|)b?){4}$", "u"]
		]
	},
	{
		name: "escapes and literals",
		alphabet: [...cps("a.*+?()[]{}|/\\$^-é"), 0x7f, 0x08, 0x01, 0x1f600],
		patterns: [
			["^\\.\\*\\+\\?$", "u"],
			["\\(\\)\\[\\]\\{\\}", "u"],
			["\\|\\/\\\\", "u"],
			["^[.*+?()]+$", "u"],
			["\\x7f", "u"],
			["[\\b]", "u"],
			["\\cA", "u"],
			["^\\u00e9$", "u"],
			["^é$", "u"],
			["\\u{1F600}", "u"],
			["\\uD83D\\uDE00", "u"],
			["😀", "u"],
			["^[\\-a]$", "u"],
			["^[a-]$", "u"],
			["^[\\$\\^]$", "u"]
		]
	}
] as const satisfies Arr.NonEmptyReadonlyArray<Family>

/**
 * A handwritten pattern's label: a family's name, a source and its flags, each of the roster `families` spells, so
 * the labels a property notes are a closed union, every one of which a family's name, source and flags could spell.
 */
/** Strings over a family's characters, plus arbitrary admitted scalars, empty included. */
export const stringsOver = (character: Gen<number>, maxLength: number): Gen<string> =>
	map(
		array(
			weighted([
				[8, character],
				[1, int(1, 0xd7ff)],
				[1, int(0xe000, 0x10ffff)]
			]),
			{ min: 0, max: maxLength }
		),
		(points) => codePointsText(points)
	)

const syntax = "^$\\.*+?()[]{}|/"

const hex = (c: number, width: number): string =>
	pipe(Str.toUpperCase(c.toString(16)), Str.padStart(width, "0"))

/**
 * One code point in one of the spellings the grammar admits outside a class: itself (a syntax character escaped, `\/`
 * among them), a hex, BMP or braced Unicode escape, a control escape (\cA-\cZ or \ca-\cz for U+0001-U+001A), or
 * \n, \r, \t, \v and \f.
 */
const spelled =
	(c: number): Gen<string> =>
	(source) => {
		const spelling = source.draw(int(0, 4))
		const lower = source.draw(boolean)
		const ch = String.fromCodePoint(c)
		if (spelling === 1 && c <= 0xff) {
			return `\\x${hex(c, 2)}`
		}
		if (spelling === 2 && c <= 0xffff && !Num.between(c, { minimum: 0xd800, maximum: 0xdfff })) {
			return `\\u${hex(c, 4)}`
		}
		if (spelling === 3) {
			return `\\u{${c.toString(16)}}`
		}
		if (spelling === 4 && c >= 0x01 && c <= 0x1a) {
			return `\\c${String.fromCharCode((lower ? 0x60 : 0x40) + c)}`
		}
		if (c === 0x0a) {
			return "\\n"
		}
		if (c === 0x0d) {
			return "\\r"
		}
		if (c === 0x09) {
			return "\\t"
		}
		if (c === 0x0b) {
			return "\\v"
		}
		if (c === 0x0c) {
			return "\\f"
		}
		return Str.includes(ch)(syntax) ? `\\${ch}` : ch
	}

/** A code point of the alphabet, spelled outside a class. */
const literal =
	(alphabet: Arr.NonEmptyReadonlyArray<number>): Gen<string> =>
	(source) =>
		source.draw(spelled(source.draw(element(alphabet))))

const classChar = (c: number): string => {
	const ch = String.fromCodePoint(c)
	if (Str.includes(ch)("\\]^-")) {
		return `\\${ch}`
	}
	if (c === 0x0a) {
		return "\\n"
	}
	return ch
}

const characterClass = (alphabet: Arr.NonEmptyReadonlyArray<number>): Gen<string> => {
	const item = oneOf<string>([
		map(element(alphabet), classChar),
		(source) => {
			const a = source.draw(element(alphabet))
			const b = source.draw(element(alphabet))
			return `${classChar(Math.min(a, b))}-${classChar(Math.max(a, b))}`
		},
		element(["\\d", "\\D", "\\w", "\\W"])
	])
	return (source) => {
		const negated = source.draw(boolean)
		const items = source.draw(array(item, { min: 0, max: 3 }))
		return `[${negated ? "^" : ""}${Arr.join(items, "")}]`
	}
}

const quantifier: Gen<string> = weighted<string>([
	[6, constant("")],
	[4, element(["?", "*", "+"])],
	[
		2,
		(source) => {
			const m = source.draw(int(0, 3))
			const extra = source.draw(int(0, 2))
			const form = source.draw(int(0, 2))
			return form === 0 ? `{${m}}` : form === 1 ? `{${m},}` : `{${m},${m + extra}}`
		}
	]
])

/**
 * The weight of a term's plain option by how many terms enclose it: a term inside two or more others weighs its plain
 * option more, by the options' total weight times ⌊1.5^depth⌋ − 1, so a pattern stays shallow, and a term past the
 * last depth offers only its plain options, so every pattern is finite. A term's options weigh 13 in all, a flat
 * term's 10.
 */
const TERM_FIRST = [8, 8, 21, 34, 60, 86] as const
const FLAT_FIRST = [8, 8, 18, 28, 48, 68] as const

/**
 * Admitted patterns of bounded depth over an alphabet. Every construct appears, groups nest, and anchors fall
 * anywhere, but a quantified group holds no quantifier itself (star height one): ECMAScript's backtracking matcher,
 * the development oracle, takes exponential time on nested quantifiers, which the host NFA and PostgreSQL do not.
 * Nested quantifiers are covered by the handwritten family patterns over short strings.
 */
export const patternOver = (alphabet: Arr.NonEmptyReadonlyArray<number>): Gen<string> => {
	const simple = weighted<string>([
		[6, literal(alphabet)],
		[1, constant(".")],
		[1, element(["\\d", "\\D", "\\w", "\\W"])],
		[2, characterClass(alphabet)]
	])
	const open = element(["(", "(?:"])
	const anchor = element(["^", "$"])
	const flatDisjunction = (depth: number): Gen<string> => {
		const term = flatTerm(depth)
		return map(
			array(
				map(array(term, { min: 0, max: 3 }), (terms) => Arr.join(terms, "")),
				{ min: 1, max: 3 }
			),
			(arms) => Arr.join(arms, "|")
		)
	}
	const flatTerm = (depth: number): Gen<string> => {
		const first = FLAT_FIRST[depth]
		if (first === undefined) {
			return weighted([
				[8, simple],
				[1, anchor]
			])
		}
		const inner = flatDisjunction(depth + 1)
		return weighted<string>([
			[first, simple],
			[1, anchor],
			[1, (source) => `${source.draw(open)}${source.draw(inner)})`]
		])
	}
	const disjunction = (depth: number): Gen<string> => {
		const term = termAt(depth)
		return map(
			array(
				map(array(term, { min: 0, max: 4 }), (terms) => Arr.join(terms, "")),
				{ min: 1, max: 3 }
			),
			(arms) => Arr.join(arms, "|")
		)
	}
	const quantified: Gen<string> = (source) => source.draw(simple) + source.draw(quantifier)
	const termAt = (depth: number): Gen<string> => {
		const first = TERM_FIRST[depth]
		if (first === undefined) {
			return weighted([
				[8, quantified],
				[1, anchor]
			])
		}
		const flat = flatDisjunction(0)
		const nested = disjunction(depth + 1)
		return weighted<string>([
			[first, quantified],
			[1, anchor],
			[
				2,
				(source) => {
					const o = source.draw(open)
					const body = source.draw(flat)
					const q = source.draw(quantifier)
					return `${o}${body})${q}`
				}
			],
			[2, (source) => `${source.draw(open)}${source.draw(nested)})`]
		])
	}
	return disjunction(0)
}

/**
 * A class no text value escapes: a positive class of one to three items (code points, ranges and class escapes), each
 * of which holds a code point, or a negated class of up to three code points alone, which leaves every other one. A
 * negated class escape could leave nothing beside its complement ([^\\d\\D]), so none stands in a negated class.
 */
const admittedClass = (alphabet: Arr.NonEmptyReadonlyArray<number>): Gen<string> => {
	const item = oneOf<string>([
		map(element(alphabet), classChar),
		(source) => {
			const a = source.draw(element(alphabet))
			const b = source.draw(element(alphabet))
			return `${classChar(Math.min(a, b))}-${classChar(Math.max(a, b))}`
		},
		element(["\\d", "\\D", "\\w", "\\W"])
	])
	return oneOf<string>([
		map(array(item, { min: 1, max: 3 }), (items) => `[${Arr.join(items, "")}]`),
		map(
			array(map(element(alphabet), classChar), { min: 0, max: 3 }),
			(points) => `[^${Arr.join(points, "")}]`
		)
	])
}

/** Whether an arm of an admitted pattern opens with `^` or closes with `$`: three arms in four do not. */
const armAnchor = (anchor: "^" | "$"): Gen<string> =>
	weighted([
		[3, constant("")],
		[1, constant(anchor)]
	])

/**
 * Admitted patterns of bounded depth over an alphabet: the grammar patternOver writes, every construct and every
 * nesting of groups, built so that each pattern matches some text and fits every compile limit, so the text analysis
 * and matchPattern admit it. Every atom matches a code point (a class as admittedClass builds one), so every sequence,
 * group and alternation does; `^` stands only at the head of a top-level arm and `$` only at its end, where no consumed
 * code point stands before one or after the other. So every anchor stands at an end of every path through it, which
 * constraint elimination never moves and regexMaxAnchors never counts, whatever the arms; and the
 * bounded depth and the quantifier's small counts keep its automaton within the other limits. A refused pattern is
 * patternOver's to draw.
 */
export const admittedPatternOver = (alphabet: Arr.NonEmptyReadonlyArray<number>): Gen<string> => {
	const simple = weighted<string>([
		[6, literal(alphabet)],
		[1, constant(".")],
		[1, element(["\\d", "\\D", "\\w", "\\W"])],
		[2, admittedClass(alphabet)]
	])
	const open = element(["(", "(?:"])
	const flatDisjunction = (depth: number): Gen<string> =>
		map(
			array(
				map(array(flatTerm(depth), { min: 0, max: 3 }), (terms) => Arr.join(terms, "")),
				{ min: 1, max: 3 }
			),
			(arms) => Arr.join(arms, "|")
		)
	const flatTerm = (depth: number): Gen<string> => {
		const first = FLAT_FIRST[depth]
		if (first === undefined) {
			return simple
		}
		const inner = flatDisjunction(depth + 1)
		return weighted<string>([
			[first, simple],
			[1, (source) => `${source.draw(open)}${source.draw(inner)})`]
		])
	}
	const disjunction = (depth: number): Gen<string> =>
		map(
			array(
				map(array(termAt(depth), { min: 0, max: 4 }), (terms) => Arr.join(terms, "")),
				{ min: 1, max: 3 }
			),
			(arms) => Arr.join(arms, "|")
		)
	const quantified: Gen<string> = (source) => source.draw(simple) + source.draw(quantifier)
	const termAt = (depth: number): Gen<string> => {
		const first = TERM_FIRST[depth]
		if (first === undefined) {
			return quantified
		}
		const flat = flatDisjunction(0)
		const nested = disjunction(depth + 1)
		return weighted<string>([
			[first, quantified],
			[
				2,
				(source) => {
					const o = source.draw(open)
					const body = source.draw(flat)
					const q = source.draw(quantifier)
					return `${o}${body})${q}`
				}
			],
			[2, (source) => `${source.draw(open)}${source.draw(nested)})`]
		])
	}
	const arm: Gen<string> = (source) =>
		`${source.draw(armAnchor("^"))}${Arr.join(source.draw(array(termAt(0), { min: 0, max: 4 })), "")}${source.draw(armAnchor("$"))}`
	return map(array(arm, { min: 1, max: 3 }), (arms) => Arr.join(arms, "|"))
}

/** The one string a sequence of no pieces matches. */
const emptySequence: ReadonlyArray<string> = [""]

/** Every string of `length` code points, each one of `points`. */
const stringsOf = (points: ReadonlyArray<string>, length: number): ReadonlyArray<string> =>
	length === 0
		? emptySequence
		: Arr.flatMap(stringsOf(points, length - 1), (prefix) => Arr.map(points, (p) => prefix + p))

/** A set of `alphabet`'s code points: one, or a few of them. */
const wholeSetGen =
	(alphabet: Arr.NonEmptyReadonlyArray<number>): Gen<RegexNode> =>
	(source) => {
		const picked = Arr.filter(alphabet, () => source.draw(int(0, 2)) === 0)
		const cps = picked.length > 0 ? picked : [source.draw(element(alphabet))]
		return set(charSet(Arr.map(cps, (cp): readonly [number, number] => [cp, cp])))
	}

/**
 * A language of whole texts over `alphabet`, a node of no assertion: sets in sequences, alternations and repetitions,
 * at most `depth` deep.
 */
export const wholeLanguageGen = (
	alphabet: Arr.NonEmptyReadonlyArray<number>,
	depth: number
): Gen<RegexNode> => {
	const builder = new RegexBuilder()
	if (depth === 0) {
		return wholeSetGen(alphabet)
	}
	const inner = wholeLanguageGen(alphabet, depth - 1)
	return weighted<RegexNode>([
		[3, wholeSetGen(alphabet)],
		[2, (source) => seq(source.draw(array(inner, { min: 1, max: 3 })))],
		[2, (source) => builder.alt(source.draw(array(inner, { min: 2, max: 3 })))],
		[
			2,
			(source) => {
				const min = source.draw(int(0, 2))
				const max = source.draw(element<number | "unbounded">(["unbounded", min, min + 1, min + 2]))
				return builder.repeat(source.draw(inner), min, max)
			}
		]
	])
}

/** A word of a node's language, drawn along its shape: a set's code point, a sequence's parts, an arm, some iterations. */
export const wordOf =
	(node: RegexNode): Gen<ReadonlyArray<number>> =>
	(source) => {
		switch (node.kind) {
			case "set": {
				const [lo, hi] = defined(
					node.set[source.draw(int(0, node.set.length - 1))],
					"a live set's interval"
				)
				return [source.draw(int(lo, hi))]
			}
			case "seq":
				return Arr.flatMap(node.items, (item) => source.draw(wordOf(item)))
			case "alt":
				return source.draw(
					wordOf(defined(node.arms[source.draw(int(0, node.arms.length - 1))], "an arm"))
				)
			case "look":
				return lookOutsideCall()
			case "repeat": {
				const most = node.max === "unbounded" ? node.min + 2 : node.max
				const count = source.draw(int(node.min, most))
				return Array.from({ length: count }, () => source.draw(wordOf(node.body))).flat()
			}
			case "empty":
			case "start":
			case "end":
			case "never":
				return []
		}
	}
