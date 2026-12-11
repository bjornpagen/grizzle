import { Array as Arr, String as Str } from "effect"

/**
 * The real patterns lane MATCHER-DOS's census read (2026-12-10): every well-formed pattern-mask and qti-pattern-match
 * pattern of the 1EdTech QTI 3 examples (qti-examples-0a92fbb), qti-pie's and metis's fixtures and qti-service's
 * examples, and TimeBack's seven qti-pattern-match patterns of response processing carried by 67,330 to 226,133 items
 * each (QTI-service's census). Each is a value an author wrote, read as XML Schema's pattern (regex/xsd.ts).
 */
export const realPatterns: Arr.NonEmptyReadonlyArray<{
	readonly xsd: string
	readonly from: string
}> = [
	{
		xsd: " a",
		from: "qti-pie packages/pantry/src/test/fixtures/processing/guards/padded-processing.xml"
	},
	{
		xsd: "(.|\\n|\\r)*(\\\\|frac|left|right)(.|\\n|\\r)*",
		from: "metis packages/database/integration/browser/fixtures/interactions/items/_fecaeaee-0440-42fe-a0e7-4cff2a026e64.xml"
	},
	{ xsd: "([0-9.\\\\-]{0,10})", from: "1EdTech qti-examples-0a92fbb" },
	{ xsd: "(\\S+\\s+){49}\\S+(\\s+\\S+)*", from: "qti-pie packages/processing/src/grade.test.ts" },
	{
		xsd: ".*\\([^)]*[\\d+\\-*/][^)]*\\).*",
		from: "metis packages/database/integration/browser/fixtures/interactions/items/_fecaeaee-0440-42fe-a0e7-4cff2a026e64.xml"
	},
	{
		xsd: ".*\\d\\.\\d.*",
		from: "metis packages/database/integration/browser/fixtures/interactions/items/_fecaeaee-0440-42fe-a0e7-4cff2a026e64.xml"
	},
	{
		xsd: ".*\\d\\s*%.*",
		from: "metis packages/database/integration/browser/fixtures/interactions/items/_fecaeaee-0440-42fe-a0e7-4cff2a026e64.xml"
	},
	{ xsd: "LETTERS", from: "qti-service conformance/pattern-match/pattern-from-variable.xml" },
	{ xsd: "Paris", from: "qti-service conformance/pattern-match/pattern.xml" },
	{ xsd: "[0-9\\.]+", from: "1EdTech qti-examples-0a92fbb" },
	{ xsd: "[0-9]+", from: "qti-pie packages/plate/src/model/item.test.ts" },
	{ xsd: "[0-9]+\\.[0-9]", from: "qti-pie packages/processing/src/admission.test.ts" },
	{ xsd: "[0-9]{1,3}(,[0-9]{3})*", from: "qti-service conformance/pattern-match/pattern.xml" },
	{ xsd: "[0-9]{2,}", from: "qti-service conformance/pattern-match/escapes.xml" },
	{
		xsd: "[A-Za-z]+",
		from: "qti-service src/routes/openapi/examples/assessment-item-text-entry.xml"
	},
	{ xsd: "[\\d.]+", from: "qti-service conformance/pattern-match/escapes.xml" },
	{
		xsd: "[^\\\\\\^*/+=<>]*",
		from: "metis packages/database/integration/browser/fixtures/interactions/items/_fecaeaee-0440-42fe-a0e7-4cff2a026e64.xml"
	},
	{
		xsd: "[^\\p{L}\\[\\]]*[0-9][^\\p{L}\\[\\]]*",
		from: "metis packages/database/integration/browser/fixtures/interactions/items/_fecaeaee-0440-42fe-a0e7-4cff2a026e64.xml"
	},
	{ xsd: "[a-z ]*", from: "metis packages/alphatest-import/src/rules/words.fixtures.ts" },
	{ xsd: "[a-z-[aeiou]]+", from: "qti-service conformance/pattern-match/pattern.xml" },
	{
		xsd: "[a-zA-Z0-9\\s\\p{P}]*",
		from: "qti-service src/routes/openapi/examples/assessment-item-extended-text.xml"
	},
	{ xsd: "[a-z]+", from: "qti-pie packages/processing/src/admission.test.ts" },
	{ xsd: "\\P{Lu}+", from: "qti-service conformance/pattern-match/escapes.xml" },
	{ xsd: "\\\\s*13\\\\s*", from: "qti-pie packages/processing/src/parts.test.ts" },
	{ xsd: "\\d+", from: "qti-service conformance/pattern-match/escapes.xml" },
	{ xsd: "\\i", from: "qti-service conformance/pattern-match/escapes.xml" },
	{ xsd: "\\p{IsGreek}+", from: "qti-service conformance/pattern-match/block-escape.xml" },
	{ xsd: "\\p{L}+", from: "qti-service conformance/pattern-match/escapes.xml" },
	{
		xsd: "\\s(.|\\n|\\r)*|(.|\\n|\\r)*\\s",
		from: "metis packages/database/integration/browser/fixtures/interactions/items/_fecaeaee-0440-42fe-a0e7-4cff2a026e64.xml"
	},
	{ xsd: "\\w+", from: "qti-service conformance/pattern-match/escapes.xml" },
	{
		xsd: "\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w\\w",
		from: "qti-service conformance/pattern-match/escapes.xml"
	},
	{ xsd: "^[0-9]+$", from: "qti-service conformance/pattern-match/pattern.xml" },
	{ xsd: "\\s(.|\\n|\r)*|(.|\\n|\r)*\\s", from: "TimeBack (QTI-service census)" },
	{ xsd: "[^A-Za-z\\[\\]]*[0-9][^A-Za-z\\[\\]]*", from: "TimeBack (QTI-service census)" },
	{ xsd: "(.|\\n|\r)*(\\\\|frac|left|right)(.|\\n|\r)*", from: "TimeBack (QTI-service census)" }
]

/** One MiB in code points: the most a 1 MiB UTF-8 answer holds, one byte for each ASCII code point. */
const mebibyte = 1_048_576

/** A pattern its whole automaton passes a bound of, and the bound. */
export interface Refused {
	readonly kind: "refused"
	readonly label: string
	readonly xsd: string
	readonly limit: "maxStates" | "maxWork"
	/**
	 * What its making had spent when the bound stopped it, both constructions charged to one meter: the states the last
	 * built and the work of both, counts no load moves, which name the stage it stopped at.
	 */
	readonly spent: { readonly states: number; readonly work: number }
}

/** An admitted pattern, a text, whether the pattern holds it, and whether its count is past the states. */
export interface Admitted {
	readonly kind: "admitted"
	readonly label: string
	readonly xsd: string
	readonly text: string
	readonly held: boolean
	readonly flat: boolean
}

/** XML Schema's space, as plate's word minimum reads it (qti-pie plate/src/words.ts SPACE and INVISIBLE). */
const space = String.raw`\t-\r\p{Z}`
const invisible = "\u{200B}-\u{200D}\u{FEFF}"

/** A word minimum of `least` words, as plate writes it of a plain answer or a rich one (words.ts wordPatternOf). */
const wordMinimum = (least: number, text: "plain" | "rich"): string => {
	const more = `{${least - 1},}`
	return text === "plain"
		? `[${space}\u{FEFF}]*[^${space}\u{FEFF}]+([${space}\u{FEFF}]+[^${space}\u{FEFF}]+)${more}[${space}\u{FEFF}]*`
		: `[${space}${invisible}]*[^${space}${invisible}][^${space}]*([${space}][${space}${invisible}]*[^${space}${invisible}][^${space}]*)${more}[${space}${invisible}]*`
}

/** One MiB of words, 524,288 of them. */
const words = `${Str.repeat(mebibyte / 2 - 1)("w ")}ww`

/** `n` classes each of every code point but one, scattered among the CJK ideographs. */
const negatedClasses = (n: number): string =>
	Arr.join(
		Array.from(
			{ length: n },
			(_, i) => `[^${String.fromCodePoint(0x4e00 + ((i * 7919) % 20_000))}]`
		),
		""
	)

const nestedOptional = (depth: number): string =>
	Arr.reduce(Array.from({ length: depth - 1 }), "a?", (inner) => `(${inner}){0,2}`)

const scattered = Arr.join(
	Arr.makeBy(10_000, (i) => String.fromCodePoint(0x4e00 + ((i * 7919) % 20_000))),
	""
)

/**
 * The whole matcher's cases (whole-matcher.test.ts, bench/whole): the patterns its construction refuses, each with the
 * bound it passes and the states it had built there, and the patterns it admits, each over a text of up to one MiB.
 */
export const wholeCases: Arr.NonEmptyReadonlyArray<Refused | Admitted> = [
	{
		kind: "refused",
		label: "((\\S+\\s+){1,50}){1,50}",
		xsd: String.raw`((\S+\s+){1,50}){1,50}`,
		limit: "maxWork",
		spent: { states: 56, work: 2_097_154 }
	},
	{
		kind: "refused",
		label: "((a|aa){1,100}){1,100}",
		xsd: "((a|aa){1,100}){1,100}",
		limit: "maxWork",
		spent: { states: 60, work: 2_097_153 }
	},
	{
		kind: "refused",
		label: "((a{1,100}){1,100}){1,100}",
		xsd: "((a{1,100}){1,100}){1,100}",
		limit: "maxWork",
		spent: { states: 31, work: 2_167_702 }
	},
	{
		kind: "refused",
		label: "(a|b)*a(a|b){10}",
		xsd: "(a|b)*a(a|b){10}",
		limit: "maxStates",
		spent: { states: 2048, work: 568_368 }
	},
	{
		kind: "refused",
		label: "4,000 negated classes",
		xsd: negatedClasses(4000),
		limit: "maxWork",
		spent: { states: 0, work: 25_342_338 }
	},
	{
		kind: "refused",
		label: "(a?){0,2} nested 100 deep",
		xsd: nestedOptional(100),
		limit: "maxWork",
		spent: { states: 2, work: 26_554_031 }
	},
	{
		kind: "refused",
		label: "([a-z]{0,255}){8} beside 10,000 scattered code points",
		xsd: `([a-z]{0,255}){8}[${scattered}]`,
		limit: "maxWork",
		spent: { states: 359, work: 2_097_157 }
	},
	{
		kind: "admitted",
		label: "the word minimum of 50",
		xsd: String.raw`(\S+\s+){49}\S+(\s+\S+)*`,
		text: words,
		held: true,
		flat: false
	},
	{
		kind: "admitted",
		label: "the word minimum of 50, one word",
		xsd: String.raw`(\S+\s+){49}\S+(\s+\S+)*`,
		text: Str.repeat(mebibyte)("w"),
		held: false,
		flat: false
	},
	{
		kind: "admitted",
		label: "plate's rich word minimum of 1,000",
		xsd: wordMinimum(1000, "rich"),
		text: words,
		held: true,
		flat: true
	},
	{
		kind: "admitted",
		label: "plate's plain word minimum of 1,000",
		xsd: wordMinimum(1000, "plain"),
		text: words,
		held: true,
		flat: false
	},
	{
		kind: "admitted",
		label: "plate's rich word minimum of 5,000",
		xsd: wordMinimum(5000, "rich"),
		text: words,
		held: true,
		flat: true
	},
	{
		kind: "admitted",
		label: "plate's plain word minimum of 50,000",
		xsd: wordMinimum(50_000, "plain"),
		text: words,
		held: true,
		flat: true
	},
	{
		kind: "admitted",
		label: "an uncapped word minimum of 5,000 over 4,999 words",
		xsd: String.raw`\s*\S+(\s+\S+){4999,}\s*`,
		text: `${Str.repeat(4998)("w ")}w`,
		held: false,
		flat: true
	},
	{
		kind: "admitted",
		label: "an uncapped word minimum of 5,000",
		xsd: String.raw`\s*\S+(\s+\S+){4999,}\s*`,
		text: words,
		held: true,
		flat: true
	},
	{
		kind: "admitted",
		label: ".{0,2047}, at its cap",
		xsd: ".{0,2047}",
		text: Str.repeat(2047)("a"),
		held: true,
		flat: true
	},
	{
		kind: "admitted",
		label: ".{0,2047}, past it",
		xsd: ".{0,2047}",
		text: Str.repeat(2048)("a"),
		held: false,
		flat: true
	},
	{
		kind: "admitted",
		label: "[\\s\\S]{0,5000} over one MiB",
		xsd: String.raw`[\s\S]{0,5000}`,
		text: Str.repeat(mebibyte)("a"),
		held: false,
		flat: true
	},
	{
		kind: "admitted",
		label: "(a|b)*a(a|b){9}",
		xsd: "(a|b)*a(a|b){9}",
		text: Str.repeat(mebibyte / 2)("ab"),
		held: true,
		flat: false
	}
]
