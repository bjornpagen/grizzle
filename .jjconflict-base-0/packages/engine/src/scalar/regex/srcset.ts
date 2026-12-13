import {
	type CharSet,
	charSet,
	complement,
	domain,
	intersection,
	single,
	union
} from "@bjornpagen/grizzle-text/regex/charset"
import { RegexBuilder, type RegexNode, seq, set } from "@bjornpagen/grizzle-text/regex/ir"
import type { Patterns, PatternSource } from "@bjornpagen/grizzle-text/regex/parse"
import { toAre } from "@bjornpagen/grizzle-text/regex/print"
import { alphabetOf, anchoredSource } from "@bjornpagen/grizzle-text/regex/source"
import { memberNode, type PatternAutomata } from "#compiler/scalar/regex/patterns.ts"

/**
 * The grammar of a `srcset` attribute's image candidates as the HTML Standard's "parse a srcset attribute" reads them
 * (§4.8.4.3.10), the one statement of it that the builder's and the checker's types of a srcset split (ir/rel.ts
 * TextSplit `srcset`, `srcsetTrail`) and its lowering (lower/conservative/call lowerSrcset) are each made of.
 *
 * The algorithm, from a position at the text's start, repeats: it skips ASCII whitespace and commas, which is the
 * candidate's `lead`; where the text is done, what it skipped is the `trail` and the candidates are all read;
 * otherwise it collects a run of no ASCII whitespace, and the run's trailing commas are dropped from it, which is the
 * candidate's `url`, never empty, since the run starts with no comma. A url whose run ended with a comma has no
 * descriptors, and the dropped commas are skipped as the next candidate's lead; any other is followed by ASCII
 * whitespace or the text's end, and its `descriptor` is every character from there to the first comma outside
 * parentheses, which ends it and is skipped as the next lead, or to the text's end: a `(` opens parentheses and the
 * first `)` after it closes them, with no nesting, and a `(` never closed holds to the end. So each candidate's lead,
 * url and descriptor, in order, then the trail, are the text, every character in one of them.
 */

/** HTML's ASCII whitespace (Infra, "ASCII whitespace"): U+0009 TAB, U+000A LF, U+000C FF, U+000D CR and U+0020 SPACE. */
const asciiWhitespace: CharSet = charSet([
	[0x09, 0x0a],
	[0x0c, 0x0d],
	[0x20, 0x20]
])

/** The comma that separates image candidates. */
const comma: CharSet = single(0x2c)

/** The parentheses a descriptor's commas are read inside of. */
const opening: CharSet = single(0x28)
const closing: CharSet = single(0x29)

/** What a lead and a trail are runs of: ASCII whitespace and commas, which the algorithm skips. */
const gap: CharSet = union([asciiWhitespace, comma])

/** The code points of `a` that `b` does not hold. */
const without = (a: CharSet, b: CharSet): CharSet => intersection(a, complement(b))

/**
 * A candidate's three pieces over a text whose characters are `alphabet`'s, unanchored, each exactly the texts the
 * algorithm reads as one, the one statement of the grammar every other form prints:
 *
 * - `lead` (and the trail), `[G]*`, G the alphabet's ASCII whitespace and comma;
 * - `url`, `U(?:[N]*U)?`, N the alphabet's characters but ASCII whitespace and U those but the comma too: a run of no
 *   whitespace that starts and ends with no comma;
 * - `descriptor`, `(?:W(?:[C]|\((?:[P])*\)?)*)?`, W the alphabet's ASCII whitespace, C its characters but the comma and
 *   `(`, and P those but `)`: empty, or a whitespace, since a url with descriptors is followed by whitespace or the
 *   text's end, then every character to the first comma outside parentheses, a `(` holding every character to the first
 *   `)` after it, or to the text's end where none closes it.
 */
const piecesOver = (
	alphabet: CharSet
): { readonly lead: RegexNode; readonly url: RegexNode; readonly descriptor: RegexNode } => {
	const b = new RegexBuilder()
	const urlEnd = set(without(alphabet, gap))
	const urlBody = set(without(alphabet, asciiWhitespace))
	const parenthesized = seq([
		set(intersection(alphabet, opening)),
		b.repeat(set(without(alphabet, closing)), 0, "unbounded"),
		b.repeat(set(intersection(alphabet, closing)), 0, 1)
	])
	return {
		lead: b.repeat(set(intersection(alphabet, gap)), 0, "unbounded"),
		url: seq([urlEnd, b.repeat(seq([b.repeat(urlBody, 0, "unbounded"), urlEnd]), 0, 1)]),
		descriptor: b.repeat(
			seq([
				set(intersection(alphabet, asciiWhitespace)),
				b.repeat(
					b.alt([set(without(alphabet, union([comma, opening]))), parenthesized]),
					0,
					"unbounded"
				)
			]),
			0,
			1
		)
	}
}

/**
 * The patterns of a srcset split's pieces over a text whose characters are `alphabet`'s, each a piece of piecesOver
 * anchored at both ends, so each holds every such piece of every such text and only text the algorithm reads as one;
 * the trail is a lead's.
 */
const srcsetOver = (
	alphabet: CharSet
): {
	readonly lead: PatternSource
	readonly url: PatternSource
	readonly descriptor: PatternSource
	readonly trail: PatternSource
} => {
	const pieces = piecesOver(alphabet)
	const lead = anchoredSource(pieces.lead)
	return {
		lead,
		url: anchoredSource(pieces.url),
		descriptor: anchoredSource(pieces.descriptor),
		trail: lead
	}
}

/** A srcset split's patterns as the builder types them: over every character (srcsetOver). */
export const srcsetPatterns = srcsetOver(domain)

/**
 * A srcset split's patterns over a text of `patterns`' conjunction: over the characters every pattern's alphabet holds
 * (grizzle-text source.ts alphabetOf, srcsetOver), each piece a stretch of the text.
 */
export const srcsetSources = (patterns: Patterns, automata: PatternAutomata) =>
	srcsetOver(
		patterns.reduce(
			(a, pattern) => intersection(a, alphabetOf(memberNode(pattern, automata))),
			domain
		)
	)

/**
 * One image candidate as a PostgreSQL advanced regular expression matches it, its lead, url and descriptor captured in
 * that order, each the ARE of piecesOver's piece over every character (print.ts toAre), the descriptor empty where the
 * url has none:
 *
 *   ([ws,]*)([^ws,](?:[^ws]*[^ws,])?)((?:[ws](?:[^,(]|\([^)]*\)?)*)?)
 *
 * Every quantifier is greedy, so the expression is, and PostgreSQL takes the longest match at the leftmost place one
 * starts (§9.7.3.5): from the end of the candidate before, the lead is the whitespace and commas there, the url the
 * longest run of no whitespace that ends with no comma, which is the algorithm's run less its trailing commas, and the
 * descriptor, which only whitespace after the url starts, so none after a url its commas end, every character to the
 * first comma outside parentheses: `(` is no character outside them, and a run inside them is every character to the
 * first `)`, so a comma outside them is one the algorithm stops at, and the longest match stops there. No match starts
 * past the end of the one before, a lead taking any gap, so the matches in order, the global flag's, are the
 * candidates, and what follows the last is the trail.
 */
export const srcsetCandidateRegex = ((): string => {
	const { lead, url, descriptor } = piecesOver(domain)
	return `(${toAre(lead)})(${toAre(url)})(${toAre(descriptor)})`
})()
