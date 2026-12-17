import { regex } from "arkregex"
import { Array as Arr, Number as Num, Option, String as Str } from "effect"

/**
 * The source of packages/text/src/regex/categories.generated.ts: every code point's Unicode General_Category,
 * as the running Node's regular expressions read it (`\p{General_Category=…}` under the `u` flag), written as the runs
 * the categories cut the code space into. A run is a category's two-letter value and its length, so the table states
 * a partition of U+0000 to U+10FFFF, each code point in exactly one category, which no list per category could hold
 * apart from its neighbours'. XML Schema's category escapes read the version Node ships, as its Appendix F invites
 * ("the version of the Unicode database in use"), so a Node that ships another Unicode regenerates the table, and the
 * unit test of the XSD reader holds the committed table to this one, run by run.
 */

/** The last code point. */
const lastCodePoint = 0x10ffff

/** The Unicode version the running Node's regular expressions read. */
const unicodeVersion = (): string =>
	Option.getOrThrowWith(
		Option.fromNullishOr(process.versions["unicode"]),
		() => new Error("the running Node reports no Unicode version")
	)

/** A code point the lowercase of no other is a surrogate, which no text holds. */
const isSurrogate = (point: number): boolean =>
	Num.between(point, { minimum: 0xd800, maximum: 0xdfff })

/** A code point's text, one code point. */
const textOf = (point: number): string => String.fromCodePoint(point)

/** A text's code points. */
const pointsOf = (text: string): ReadonlyArray<number> =>
	Arr.map(Array.from(text), (c) =>
		Option.getOrThrowWith(Str.codePointAt(0)(c), () => new Error("a code point of a text"))
	)

/**
 * U+0345, COMBINING GREEK YPOGEGRAMMENI, of canonical combining class 240, the greatest: a code point of any other
 * nonzero class after it is reordered before it by canonical ordering, and one of class 0 is not.
 */
const greatestClass = 0x345

/**
 * Whether a code point is of canonical combining class 0, read off the running Node's normalization: canonical ordering
 * moves it before U+0345 (greatestClass) exactly where its class is nonzero and below 240, and U+0345 is the only code
 * point of class 240.
 */
const isStarter = (point: number): boolean => {
	const probe = `${textOf(greatestClass)}${textOf(point)}`
	return (
		point !== greatestClass &&
		Str.normalize("NFD")(probe) === `${textOf(greatestClass)}${Str.normalize("NFD")(textOf(point))}`
	)
}

/**
 * The code points the running Node's canonical decompositions place after the first: every code point a canonical
 * composition may take as its second (each that follows the first of a decomposition of two or more code points), the
 * Hangul jamo among them through the syllables' decompositions.
 */
const compositionSeconds = (): ReadonlySet<number> => {
	const seconds = new Set<number>()
	for (let point = 0; point <= lastCodePoint; point++) {
		if (isSurrogate(point)) {
			continue
		}
		const [first, ...rest] = pointsOf(Str.normalize("NFD")(textOf(point)))
		if (first === undefined || rest.length === 0) {
			continue
		}
		for (const next of rest) {
			seconds.add(next)
		}
	}
	return seconds
}

/**
 * The code points a text has a normalization boundary before (UAX #15 section 9; ICU's hasCompBoundaryBefore, a code
 * point of NFC_Quick_Check Yes and canonical combining class 0), as the running Node normalizes: assigned (no
 * unassigned or surrogate code point, whose properties a later Unicode may set), in NFC itself, a starter whose
 * decomposition begins with a starter, and its decomposition's first (itself, where it decomposes to itself; a code
 * point that decomposes further is in no decomposition) no code point a canonical composition may take second. A text
 * of these alone is in NFC, and the NFC of a text joined before one is the NFCs of the two joined.
 */
const boundariesOfRunningNode = (): ReadonlyArray<boolean> => {
	const seconds = compositionSeconds()
	const unassigned = regex.as("^[\\p{Cn}\\p{Cs}]$", "u")
	const before: Array<boolean> = []
	for (let point = 0; point <= lastCodePoint; point++) {
		const text = textOf(point)
		if (isSurrogate(point) || unassigned.test(text)) {
			before.push(false)
			continue
		}
		const decomposed = pointsOf(Str.normalize("NFD")(text))
		const head = decomposed[0] ?? point
		before.push(
			Str.normalize("NFC")(text) === text &&
				isStarter(point) &&
				isStarter(head) &&
				!seconds.has(head)
		)
	}
	return before
}

/** A set of code points, each `true` at its index, as one text: runs `start:count` in base 36, joined by commas. */
const runsOf = (holds: ReadonlyArray<boolean>): string => {
	const runs: Array<string> = []
	let start = -1
	for (let point = 0; point <= holds.length; point++) {
		const held = holds[point] === true
		if (held && start < 0) {
			start = point
		} else if (!held && start >= 0) {
			runs.push(`${start.toString(36)}:${(point - start).toString(36)}`)
			start = -1
		}
	}
	return Arr.join(runs, ",")
}

/** The code points a text has a normalization boundary before, as the running Node normalizes, as runs (runsOf). */
export const nfcRunsOfRunningNode = (): string => runsOf(boundariesOfRunningNode())

/** The module packages/text/src/nfc.generated.ts holds. */
export const nfcSource = (): string => {
	const before = nfcRunsOfRunningNode()
	return Arr.join(
		[
			"/**",
			" * The code points a text has a normalization boundary before, generated by `node",
			` * scripts/gen/unicode/main.ts\` from the running Node's normalization (Unicode ${unicodeVersion()}; scripts/gen/unicode/`,
			" * generate.ts boundariesOfRunningNode): runs `start:count` in base 36, joined by commas in code point order. Do not",
			" * edit: regenerate it.",
			" */",
			"",
			"/** The code points a text has a normalization boundary before (see the header). */",
			"export const boundaryBeforeRuns =",
			`\t"${before}"`,
			""
		],
		"\n"
	)
}
