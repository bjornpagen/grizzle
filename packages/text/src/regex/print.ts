import { isAsciiDigit } from "@bjornpagen/grizzle-text/text"
import { type AreAtom, isAlternation, piecesOf, printableIntervals } from "#text/regex/are.ts"
import type { CharSet, Interval } from "#text/regex/charset.ts"
import {
	callOnlyOutsideCall,
	capturesIn,
	folded,
	type LiveNode,
	type RegexNode
} from "#text/regex/ir.ts"

/**
 * The one printer of the regex IR, in three dialects: PostgreSQL's ARE (toAre), which a domain's CHECK and a query's
 * `~` read; ECMA-262 under the `u` flag (toEcma), which an OpenAPI document's `pattern` states; and grizzle's own
 * grammar (printSource), which its parser reads back and a computed text type's language is keyed by.
 *
 * Every dialect reads the IR's structure alike (are.ts piecesOf): a node is an alternation of branches or one branch of
 * quantified atoms, an atom a set, an anchor or a non-capturing group `(?:...)` of branches (in a call's ARE also a
 * lookaround, a capture `(...)` and a backreference `(?:\\N)`), and an alternation with
 * the empty string an optional atom, so no empty branch is ever printed; and every dialect writes a piece's quantifier
 * alike, greedy and with its bounds. A dialect is what differs (Dialect): how it spells one code point, a class's run of
 * code points, the intervals it prints a set's class as, and its anchors. None forwards source syntax: every construct
 * is respelled from the IR, so nothing in the output depends on a native shorthand, locale class, collation element or
 * newline mode, and `\d`, `\w`, dot and negated classes were already expanded to explicit sets by the parser.
 *
 * The printer folds the IR children first (ir.ts folded), so a pattern of any depth prints without recursing. The
 * translation is total over the IR: every pattern grizzle admits has each dialect's spelling by construction. The empty
 * language, which a Text.matches pattern may be (admit.ts admitMatch) and a computed text type's image may come to,
 * has an ARE (toAre) and a spelling in grizzle's own grammar (printSource), and no ECMA-262 one, since a refinement,
 * which an OpenAPI document states, holds a language with a member (text/refinement.ts languageOf).
 */
interface Dialect {
	/** One code point, spelled so that it means itself both outside and inside a class. */
	readonly char: (c: number) => string
	/** A class's run of more than one code point, lo to hi. */
	readonly run: (lo: number, hi: number) => string
	/** The intervals a set's class is printed as. */
	readonly intervals: (set: CharSet) => ReadonlyArray<Interval>
	/** The dialect's spelling of the value's start and end. */
	readonly anchors: { readonly start: string; readonly end: string }
	/** The most a count in braces may say, a repetition past it spelled as several (`quantified`). */
	readonly mostCount: number | "unbounded"
}

const isAsciiAlnum = (c: number): boolean =>
	isAsciiDigit(c) || (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a)

/**
 * One code point as ECMA-262 and grizzle's grammar both spell it under the `u` flag, meaning itself inside a class and
 * out: an ASCII letter or digit as itself, every other code point as the braced escape `\u{...}`
 * (RegExpUnicodeEscapeSequence, `u{ CodePoint }`), which the `u` flag reads anywhere and no following character
 * extends.
 */
const bracedChar = (c: number): string =>
	isAsciiAlnum(c) ? String.fromCodePoint(c) : `\\u{${c.toString(16).toUpperCase()}}`

/**
 * ARE's fixed-width character-entry escapes, each a prefix and its exact count of hexadecimal digits: `\u` and four for
 * a code point up to U+FFFF, `\U` and eight for any other. PostgreSQL 19's table of Regular Expression
 * Character-Entry Escapes states both widths: "\uwxyz (where wxyz is exactly four hexadecimal digits)" and "\Ustuvwxyz
 * (where stuvwxyz is exactly eight hexadecimal digits)"
 * (https://github.com/postgres/postgres/blob/REL_19_0/doc/src/sgml/func/func-matching.sgml#L1616-L1628, verified
 * 2026-11-20).
 *
 * @formatConstant the hexadecimal digits of ARE's \u and \U character-entry escapes
 */
const entryEscapes = {
	basic: { prefix: "\\u", digits: 4 },
	supplementary: { prefix: "\\U", digits: 8 }
} as const

type EntryEscape = (typeof entryEscapes)[keyof typeof entryEscapes]

/** A code point as the character-entry escape `escape`: its prefix and the code point in exactly its digits. */
const entry = (c: number, escape: EntryEscape): string =>
	`${escape.prefix}${c.toString(16).toUpperCase().padStart(escape.digits, "0")}`

/**
 * One code point as an ARE spells it, meaning itself both outside and inside a bracket expression: ASCII letters, digits
 * and space as themselves, other printable ASCII after a backslash, which in an ARE means the character itself, and
 * every other code point as the fixed-width character-entry escape \uXXXX or \UXXXXXXXX, so no escape can absorb a
 * following literal digit.
 */
const areChar = (c: number): string => {
	if (isAsciiAlnum(c) || c === 0x20) {
		return String.fromCodePoint(c)
	}
	if (c > 0x20 && c < 0x7f) {
		return `\\${String.fromCodePoint(c)}`
	}
	return entry(c, c <= 0xffff ? entryEscapes.basic : entryEscapes.supplementary)
}

/** A class's run as `lo-hi`. */
const rangeOf =
	(char: (c: number) => string) =>
	(lo: number, hi: number): string =>
		`${char(lo)}-${char(hi)}`

/** A class's run as `lo-hi`, or as its two code points where they are adjacent. */
const pairOrRangeOf =
	(char: (c: number) => string) =>
	(lo: number, hi: number): string =>
		hi === lo + 1 ? `${char(lo)}${char(hi)}` : `${char(lo)}-${char(hi)}`

/**
 * PostgreSQL's explicit repetition limit: its regex compiler refuses a `{m}`, `{m,}` or `{m,n}` whose bound is above it
 * (regcomp.c scannum, against DUPMAX, which is _POSIX2_RE_DUP_MAX). regguts.h defines it only where <limits.h> does
 * not, and POSIX fixes it at the same value (https://pubs.opengroup.org/onlinepubs/9799919799/basedefs/limits.h.html,
 * "{_POSIX2_RE_DUP_MAX} Maximum number of repeated occurrences of a BRE or ERE interval expression; [...] Value:
 * 255"), so every platform's build has it. It binds the ARE alone, which spells a count past it as pieces within it
 * (quantified); grizzle's grammar and XML Schema's read any count.
 *
 * @limitKind published
 * @owner PostgreSQL 19.0's regex compiler
 * @unit repetitions
 * @scope each bound of a counted repetition in one ARE grizzle prints
 * @constraint compile-time constant
 * @source https://github.com/postgres/postgres/blob/REL_19_0/src/include/regex/regguts.h#L95
 * @quote #define _POSIX2_RE_DUP_MAX 255
 * @verified 2026-11-20
 */
export const areMaxRepeat = 255

/**
 * PostgreSQL's ARE: each class a bracket expression of code point ranges, which PostgreSQL compares by code point, the
 * surrogate gap closed (are.ts printableIntervals), and `^` and `$` as ARE's absolute `\A` and `\Z`, so the ARE newline
 * mode never matters.
 */
const areDialect: Dialect = {
	char: areChar,
	run: pairOrRangeOf(areChar),
	intervals: printableIntervals,
	anchors: { start: "\\A", end: "\\Z" },
	mostCount: areMaxRepeat
}

/**
 * ECMA-262 read under the `u` flag, as a JSON Schema `pattern` is (JSON Schema 2020-12 §6.4): each class of the set's
 * own code point ranges, and `^` and `$`, which without the `m` flag hold only at the value's start and end. The
 * surrogate gap stays open: a JSON string may hold a lone surrogate (RFC 8259 §8.2 lets `\ud800` stand alone), which the
 * `u` flag reads as a code point of its own, so a class that closed the gap would admit a string no admitted text is,
 * and a schema the whole of whose language is a pattern (the wire's text, live/pattern.ts) would admit it.
 */
const ecmaDialect: Dialect = {
	char: bracedChar,
	run: rangeOf(bracedChar),
	intervals: (set) => set,
	anchors: { start: "^", end: "$" },
	mostCount: "unbounded"
}

/**
 * grizzle's own grammar under sourceFlags (source.ts), ECMA-262's syntax, which grizzle's parser reads back: each set as
 * `setOf` gives it, its intervals as they stand, adjacent code points as a pair.
 */
const sourceDialect = (setOf: (s: CharSet) => CharSet): Dialect => ({
	...ecmaDialect,
	run: pairOrRangeOf(bracedChar),
	intervals: setOf
})

/** A set in a dialect: its one code point as itself, else a class of the intervals the dialect prints it as. */
const setText = (dialect: Dialect, set: CharSet): string => {
	const intervals = dialect.intervals(set)
	const only = intervals[0]
	if (intervals.length === 1 && only !== undefined && only[0] === only[1]) {
		return dialect.char(only[0])
	}
	const items = intervals.map(([lo, hi]) => (lo === hi ? dialect.char(lo) : dialect.run(lo, hi)))
	return `[${items.join("")}]`
}

/**
 * A piece's quantifier, as every dialect spells one: none for once, `?`, `*`, `+`, or its counts in braces, which ARE
 * accepts up to areMaxRepeat. The builder makes no repetition of exactly one count or of none and one (ir.ts RegexBuilder.repeat
 * writes them out as their body and an optional), so `?` is an optional's and every counted repetition's braces read
 * back as the repetition.
 */
const quantifier = (min: number, max: number | "unbounded"): string => {
	if (max === "unbounded") {
		return min === 0 ? "*" : min === 1 ? "+" : `{${min},}`
	}
	if (min === max) {
		return min === 1 ? "" : `{${min}}`
	}
	return min === 0 && max === 1 ? "?" : `{${min},${max}}`
}

/**
 * An atom repeated `min` to `max` times in a dialect whose counts say at most `most`: the atom and its quantifier, or,
 * past `most`, the atom `most` times, as often as the least count holds that many, then optional runs of at most `most`
 * copies up to the greatest, each its own piece, as PostgreSQL's `RE_DUP_MAX` (areMaxRepeat) takes no count above
 * 255: a repetition past it, a declared one's or a facet's length among them, prints in the ARE as pieces whose counts
 * each PostgreSQL reads, `x{0,300}` as `x{0,255}x{0,45}`.
 */
const quantified = (
	atom: string,
	min: number,
	max: number | "unbounded",
	most: number | "unbounded"
): string => {
	if (most === "unbounded") {
		return `${atom}${quantifier(min, max)}`
	}
	let out = ""
	let least = min
	let greatest = max
	while (least > most) {
		out += `${atom}${quantifier(most, most)}`
		least -= most
		greatest = greatest === "unbounded" ? greatest : greatest - most
	}
	while (greatest !== "unbounded" && greatest > most) {
		out += `${atom}${quantifier(least, most)}`
		greatest -= most
		least = 0
	}
	return `${out}${atom}${quantifier(least, greatest)}`
}

/**
 * Where the capture of a group stands in the printed ARE: the number PostgreSQL gives it there, the order of its `(`
 * among the printed captures, or none, where no capture of it is printed (its body matched no text, ir.ts capture).
 */
type CaptureNumber =
	| { readonly kind: "printed"; readonly number: number }
	| { readonly kind: "unprinted" }

/**
 * The printed number of each group's capture in `node`: its place among the captures the ARE opens, in the order it
 * opens them (ir.ts capturesIn).
 */
const captureNumbers = (node: LiveNode): ((index: number) => CaptureNumber) => {
	const numbers = new Map(capturesIn(node).map((c, i) => [c.index, i + 1] as const))
	return (index) => {
		const number = numbers.get(index)
		return number === undefined ? { kind: "unprinted" } : { kind: "printed", number }
	}
}

/** A capture or a backreference met by a dialect other than the ARE's: only a call's pattern holds one, printed as an ARE. */
const noCaptures = (): CaptureNumber => callOnlyOutsideCall()

/**
 * A node's text in a dialect, from the texts of the nodes below it (`of`): its branches, `|` between them; a capture
 * `(…)`, and a backreference `(?:\N)` of its capture's printed number (`numberOf`), grouped so no digit after it reads as
 * one of its own, or the empty language where its capture is unprinted.
 */
const printedIn =
	(dialect: Dialect, numberOf: (index: number) => CaptureNumber) =>
	(node: LiveNode, of: (child: LiveNode) => string): string => {
		const atomText = (atom: AreAtom): string => {
			switch (atom.kind) {
				case "set":
					return setText(dialect, atom.node.set)
				case "anchor":
					return dialect.anchors[atom.anchor]
				case "group":
					return `(?:${atom.branches.map(of).join("|")})`
				case "look":
					return `(?${atom.direction === "behind" ? "<" : ""}${atom.sense === "holds" ? "=" : "!"}${atom.branches.map(of).join("|")})`
				case "capture":
					return `(${atom.branches.map(of).join("|")})`
				case "backref": {
					const number = numberOf(atom.index)
					return number.kind === "printed" ? `(?:\\${number.number})` : "(?!)"
				}
			}
		}
		const branchText = (branch: LiveNode): string =>
			piecesOf(branch)
				.map((piece) => quantified(atomText(piece.atom), piece.min, piece.max, dialect.mostCount))
				.join("")
		return isAlternation(node) ? node.arms.map(of).join("|") : branchText(node)
	}

/** A node's text in a dialect, its children folded first (ir.ts folded). */
const printIn = (
	dialect: Dialect,
	node: LiveNode,
	numberOf: (index: number) => CaptureNumber
): string => folded(new Map<RegexNode, string>(), node, printedIn(dialect, numberOf))

/**
 * The ARE of the empty language: ARE's `\Z` holds only at the value's end, after which no character stands for `.` to
 * match, so it matches no text.
 */
export const emptyLanguageAre = "\\Z."

/**
 * The ARE spelling of a pattern's IR, the same Boolean membership over admitted text, the one question either engine is
 * asked: a pattern string, which text/refinement.ts places in a typed text literal, `VALUE ~ '<pattern>'::text`, and
 * a query's or a check's `~` reads (admit.ts matchAre). The empty language, a Text.matches pattern no text matches,
 * is {@link emptyLanguageAre}.
 */
export const toAre = (node: RegexNode): string =>
	node.kind === "never" ? emptyLanguageAre : printIn(areDialect, node, captureNumbers(node))

/** Whether every match of a node starts at the value's start: a `^`, or a sequence that begins with one. */
const startsAtStart = (node: LiveNode): boolean =>
	node.kind === "start" || (node.kind === "seq" && node.items[0]?.kind === "start")

/**
 * The ECMA-262 spelling of a pattern's IR under the `u` flag: the same Boolean membership over admitted text, for both
 * ask whether a match exists anywhere in the value (ir.ts). A pattern whose matches do not all start at the value's
 * start is printed from it, `^[^]*?(?:...)`: the same language, for some match exists anywhere exactly when one exists
 * after some prefix, so the document stays exact. The spelling is a workaround: V8 14.6 (Node 26.13.0's) answers `test`
 * wrongly for a pattern that ends in `$` and starts unanchored over a class naming an astral code point,
 * `/[\u{10000}-\u{10FFFF}]$/u.test("\u{1F600}")` false, and a start anchor keeps it from that path. V8 fixed it on main
 * in 7d259d7c (issue 571871980); grizzle's upstream/v8-unicode-end-anchor-astral-class holds the reproduction and Node's
 * backport. Once Node carries the fix, `node repro.js` there exits 0, and the body is printed as it is, without
 * startsAtStart.
 */
export const toEcma = (node: LiveNode): string => {
	const body = printIn(ecmaDialect, node, noCaptures)
	return startsAtStart(node) ? body : `^[^]*?(?:${body})`
}

/**
 * The empty language in grizzle's own grammar: the class of no code point, `[]`, which ECMA-262's grammar reads as a
 * class no character is a member of (CharacterClass `[` ClassContents `]` with empty ClassContents), so it matches no
 * text, and which grizzle's parser reads back as the empty language.
 */
const emptyLanguageSource = "[]"

/**
 * A node's source in grizzle's own grammar under sourceFlags, which its parser reads back as the same language, each of
 * its sets printed as `setOf` gives it: what a computed text type states its language by, the image of a translation's
 * or a collapse's operand, so the text analysis admits and keys it as it does a declared str.regex. The empty language
 * is `[]` (emptyLanguageSource), so every node has its source, an image no text reaches among them.
 */
export const printSource = (node: RegexNode, setOf: (s: CharSet) => CharSet): string =>
	node.kind === "never" ? emptyLanguageSource : printIn(sourceDialect(setOf), node, noCaptures)

/** A set as grizzle's grammar spells it: one code point, or a class of its intervals, each a code point, a pair or a range. */
export const sourceSet = (s: CharSet): string =>
	setText(
		sourceDialect((x) => x),
		s
	)
