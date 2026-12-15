/**
 * XML Schema 1.0's pattern reader (Part 2, Appendix F) as a decision: whether a text is a string of its regExp
 * production. The reader of packages/text/src/regex/xsd.ts (grizzle v1, main), copied with the tables it reads
 * (regex/xml.ts xmlChar and xmlSchemaBlocks' names, xsd.ts xsdCategoryNames) and trimmed to the reader: every step and
 * every refusal as it reads them, each refusal `false` in place of its diagnostic, and no language built, since what a
 * pattern matches is not what is asked of it here. The second implementation xsd-pattern.test.ts holds
 * is_xsd_pattern's SQL (Scalar.Helpers.Xsd) to.
 */

import { Array as Arr, Number as Num, Option, String as Str } from "effect"

/** XML 1.0's Char: `#x9 | #xA | #xD | [#x20-#xD7FF] | [#xE000-#xFFFD] | [#x10000-#x10FFFF]`. */
export const isXmlChar = (c: number): boolean =>
	c === 0x9 ||
	c === 0xa ||
	c === 0xd ||
	Num.between({ minimum: 0x20, maximum: 0xd7ff })(c) ||
	Num.between({ minimum: 0xe000, maximum: 0xfffd })(c) ||
	Num.between({ minimum: 0x10000, maximum: 0x10ffff })(c)

/** The General_Category values a category escape may name (xsd.ts xsdCategoryNames). */
export const xsdCategoryNames = [
	"L",
	"Lu",
	"Ll",
	"Lt",
	"Lm",
	"Lo",
	"M",
	"Mn",
	"Mc",
	"Me",
	"N",
	"Nd",
	"Nl",
	"No",
	"P",
	"Pc",
	"Pd",
	"Ps",
	"Pe",
	"Pi",
	"Pf",
	"Po",
	"Z",
	"Zs",
	"Zl",
	"Zp",
	"S",
	"Sm",
	"Sc",
	"Sk",
	"So",
	"C",
	"Cc",
	"Cf",
	"Co",
	"Cn"
] as const

/** The block names of XML Schema's table (xml.ts xmlSchemaBlocks' keys), each `Is` and the name in an escape. */
export const xmlSchemaBlockNames = [
	"BasicLatin",
	"Latin-1Supplement",
	"LatinExtended-A",
	"LatinExtended-B",
	"IPAExtensions",
	"SpacingModifierLetters",
	"CombiningDiacriticalMarks",
	"Greek",
	"Cyrillic",
	"Armenian",
	"Hebrew",
	"Arabic",
	"Syriac",
	"Thaana",
	"Devanagari",
	"Bengali",
	"Gurmukhi",
	"Gujarati",
	"Oriya",
	"Tamil",
	"Telugu",
	"Kannada",
	"Malayalam",
	"Sinhala",
	"Thai",
	"Lao",
	"Tibetan",
	"Myanmar",
	"Georgian",
	"HangulJamo",
	"Ethiopic",
	"Cherokee",
	"UnifiedCanadianAboriginalSyllabics",
	"Ogham",
	"Runic",
	"Khmer",
	"Mongolian",
	"LatinExtendedAdditional",
	"GreekExtended",
	"GeneralPunctuation",
	"SuperscriptsandSubscripts",
	"CurrencySymbols",
	"CombiningMarksforSymbols",
	"LetterlikeSymbols",
	"NumberForms",
	"Arrows",
	"MathematicalOperators",
	"MiscellaneousTechnical",
	"ControlPictures",
	"OpticalCharacterRecognition",
	"EnclosedAlphanumerics",
	"BoxDrawing",
	"BlockElements",
	"GeometricShapes",
	"MiscellaneousSymbols",
	"Dingbats",
	"BraillePatterns",
	"CJKRadicalsSupplement",
	"KangxiRadicals",
	"IdeographicDescriptionCharacters",
	"CJKSymbolsandPunctuation",
	"Hiragana",
	"Katakana",
	"Bopomofo",
	"HangulCompatibilityJamo",
	"Kanbun",
	"BopomofoExtended",
	"EnclosedCJKLettersandMonths",
	"CJKCompatibility",
	"CJKUnifiedIdeographsExtensionA",
	"CJKUnifiedIdeographs",
	"YiSyllables",
	"YiRadicals",
	"HangulSyllables",
	"PrivateUse",
	"CJKCompatibilityIdeographs",
	"AlphabeticPresentationForms",
	"ArabicPresentationForms-A",
	"CombiningHalfMarks",
	"CJKCompatibilityForms",
	"SmallFormVariants",
	"ArabicPresentationForms-B",
	"Specials",
	"HalfwidthandFullwidthForms"
] as const

const categories: ReadonlySet<string> = new Set(xsdCategoryNames)
const blocks: ReadonlySet<string> = new Set(xmlSchemaBlockNames)

/** The code point of a one-unit ASCII character of the grammar. */
const cp = (ch: string): number => Option.getOrElse(Str.codePointAt(0)(ch), () => 0)

/** The single-character escapes, by the character after the backslash, and the code point each names (F.1.1, [24]). */
const singleCharacterEscapes: ReadonlyMap<number, number> = new Map([
	[cp("n"), 0x0a],
	[cp("r"), 0x0d],
	[cp("t"), 0x09],
	...Array.from("\\|.?*+(){}-[]^", (c): readonly [number, number] => [cp(c), cp(c)])
])

/** The letters of the multi-character escapes (F.1.1, [37a]). */
const multiCharacterEscapes: ReadonlySet<number> = new Set(Array.from("sSiIcCdDwW", cp))

/** What an escape names: one character, which can end a range, or a class, which cannot. */
type Escape = { readonly kind: "character"; readonly point: number } | { readonly kind: "class" }

/** A refusal: the reader's Failure, here only that the text is no pattern. */
const refused: unique symbol = Symbol("refused")
type Refused = typeof refused

/** A disjunction being read: the root, or an open group and the disjunction around it. */
type Group = { readonly kind: "pattern" } | { readonly kind: "group"; readonly outer: Group }

/** A character group being read: whether it holds a member yet, and where it stands. */
interface CharGroup {
	members: number
	readonly stands:
		| { readonly kind: "subtrahend"; readonly of: CharGroup }
		| { readonly kind: "atom" }
}

/** A count's greatest as written: a numeral, or none, `{n,}` (xsd.ts Most). */
type Most = { readonly kind: "bounded"; readonly numeral: string } | { readonly kind: "unbounded" }

/** Whether a code point is an ASCII digit. */
const isAsciiDigit = (c: number): boolean => Num.between({ minimum: cp("0"), maximum: cp("9") })(c)

/** Whether the numeral `a` names a smaller number than `b` (parse.ts numeralBelow). */
const numeralBelow = (a: string, b: string): boolean =>
	a.length === b.length ? a < b : a.length < b.length

/**
 * Whether `source` is an XML Schema 1.0 pattern: xsd.ts's Reader, one loop over its code points, every refusal `false`.
 */
export const isXsdPattern = (source: string): boolean => {
	const cps: ReadonlyArray<number> = Array.from(source, cp)
	let pos = 0
	const peek = (ahead: number): number | undefined => cps[pos + ahead]
	const is = (ch: string, ahead: number): boolean => peek(ahead) === cp(ch)
	const text = (from: number, to: number): string =>
		Arr.join(
			Arr.map(cps.slice(from, to), (c) => String.fromCodePoint(c)),
			""
		)

	const property = (): Refused | undefined => {
		if (!is("{", 2)) {
			return refused
		}
		const close = cps.indexOf(cp("}"), pos + 3)
		if (close < 0) {
			return refused
		}
		const name = text(pos + 3, close)
		const named =
			categories.has(name) || (Str.startsWith("Is")(name) && blocks.has(Str.slice(2)(name)))
		if (!named) {
			return refused
		}
		pos = close + 1
		return undefined
	}

	const escape = (): Escape | Refused => {
		const letter = peek(1)
		if (letter === undefined) {
			return refused
		}
		const point = singleCharacterEscapes.get(letter)
		if (point !== undefined) {
			pos += 2
			return { kind: "character", point }
		}
		if (multiCharacterEscapes.has(letter)) {
			pos += 2
			return { kind: "class" }
		}
		if (letter === cp("p") || letter === cp("P")) {
			return property() === refused ? refused : { kind: "class" }
		}
		return refused
	}

	const classCharacter = (): Escape | Refused => {
		const c = peek(0) ?? 0
		if (c === cp("\\")) {
			return escape()
		}
		pos += 1
		return { kind: "character", point: c }
	}

	const classMember = (): Refused | undefined => {
		const first = classCharacter()
		if (first === refused) {
			return refused
		}
		if (first.kind === "class") {
			return undefined
		}
		const end = peek(1)
		if (!is("-", 0) || end === undefined || end === cp("]") || end === cp("[")) {
			return undefined
		}
		if (end === cp("-")) {
			return refused
		}
		pos += 1
		const last = classCharacter()
		if (last === refused || last.kind === "class") {
			return refused
		}
		if (last.point < first.point) {
			return refused
		}
		return undefined
	}

	const openGroup = (stands: CharGroup["stands"]): CharGroup => {
		pos += 1
		if (is("^", 0)) {
			pos += 1
		}
		return { members: 0, stands }
	}

	const classExpression = (): Refused | undefined => {
		let group: CharGroup = openGroup({ kind: "atom" })
		for (;;) {
			const c = peek(0)
			if (c === undefined) {
				return refused
			}
			if (c === cp("]")) {
				if (group.members === 0) {
					return refused
				}
				pos += 1
				for (let stands = group.stands; stands.kind === "subtrahend"; stands = group.stands) {
					if (!is("]", 0)) {
						return refused
					}
					pos += 1
					group = stands.of
				}
				return undefined
			}
			if (c === cp("[")) {
				return refused
			}
			if (c === cp("-") && is("[", 1)) {
				if (group.members === 0) {
					return refused
				}
				pos += 1
				group = openGroup({ kind: "subtrahend", of: group })
				continue
			}
			if (c === cp("-")) {
				if (group.members > 0 && !is("]", 1)) {
					return refused
				}
				pos += 1
				group.members += 1
				continue
			}
			if (classMember() === refused) {
				return refused
			}
			group.members += 1
		}
	}

	const atom = (c: number): Refused | undefined => {
		if (c === cp("\\")) {
			return escape() === refused ? refused : undefined
		}
		if (c === cp(".")) {
			pos += 1
			return undefined
		}
		if (c === cp("[")) {
			return classExpression()
		}
		if (c === cp("?") || c === cp("*") || c === cp("+") || c === cp("{")) {
			return refused
		}
		if (c === cp("]") || c === cp("}")) {
			return refused
		}
		pos += 1
		return undefined
	}

	const numeral = (): string | undefined => {
		const from = pos
		let first = from
		for (let c = peek(0); c !== undefined && isAsciiDigit(c); c = peek(0)) {
			if (c === cp("0") && first === pos) {
				first += 1
			}
			pos += 1
		}
		if (pos === from) {
			return undefined
		}
		return first === pos ? "0" : text(first, pos)
	}

	const counts = (): Refused | undefined => {
		pos += 1
		const min = numeral()
		if (min === undefined) {
			return refused
		}
		let most: Most = { kind: "bounded", numeral: min }
		if (is(",", 0)) {
			pos += 1
			const greatest = numeral()
			most = greatest === undefined ? { kind: "unbounded" } : { kind: "bounded", numeral: greatest }
		}
		if (!is("}", 0)) {
			return refused
		}
		pos += 1
		if (most.kind === "bounded" && numeralBelow(most.numeral, min)) {
			return refused
		}
		return undefined
	}

	const quantified = (): Refused | undefined => {
		const c = peek(0)
		const quantifier = c === cp("?") || c === cp("*") || c === cp("+") || c === cp("{")
		if (!quantifier) {
			return undefined
		}
		if (c === cp("{")) {
			if (counts() === refused) {
				return refused
			}
		} else {
			pos += 1
		}
		const next = peek(0)
		if (next === cp("?") || next === cp("+") || next === cp("*") || next === cp("{")) {
			return refused
		}
		return undefined
	}

	if (!Arr.every(cps, isXmlChar)) {
		return false
	}
	let open: Group = { kind: "pattern" }
	for (let c = peek(0); c !== undefined; c = peek(0)) {
		if (c === cp("|")) {
			pos += 1
		} else if (c === cp("(")) {
			if (is("?", 1)) {
				return false
			}
			open = { kind: "group", outer: open }
			pos += 1
		} else if (c === cp(")")) {
			if (open.kind === "pattern") {
				return false
			}
			pos += 1
			if (quantified() === refused) {
				return false
			}
			open = open.outer
		} else {
			if (atom(c) === refused || quantified() === refused) {
				return false
			}
		}
	}
	return open.kind === "pattern"
}
