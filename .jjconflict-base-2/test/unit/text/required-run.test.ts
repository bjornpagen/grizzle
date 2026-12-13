/**
 * A call pattern's seek (scalar/regex/admit.ts AdmittedCallPattern `seek`): the longest run of alphanumeric literal
 * positions every match of its language holds (packages/text/src/regex/runs.ts requiredRun), Seekable from three, the
 * trigram pg_trgm extracts of it every match then holds.
 *
 * - Property: over drawn patterns over letters of both cases, a digit, a space, a hyphen and a dot, and drawn texts
 *   over the same, every text a pattern matches holds a run of at least the pattern's required run of alphanumerics.
 *   Oracle: ECMAScript's RegExp under the pattern's flags (test/support/regex.ts jsMatcher), and the text's own longest
 *   run.
 * Timeback's own `query=` patterns are each held to their seek by test/pg/lower-shapes/trigram-count.test.ts.
 *
 * Features: a run of three or more, a run below three, a matched text.
 */

import { has } from "@bjornpagen/grizzle-text/regex/charset"
import { enUs } from "@bjornpagen/grizzle-text/regex/ctype"
import { parseCallPattern } from "@bjornpagen/grizzle-text/regex/parse"
import { requiredRun } from "@bjornpagen/grizzle-text/regex/runs"
import { codePointsText } from "@bjornpagen/grizzle-text/text"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { array, element, type Gen, map, weighted } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect, Formatter, Option, String as Str } from "effect"
import { jsMatcher } from "#test/support/regex.ts"
import { patternOver } from "#test/support/unit/text/generators.ts"

/** Letters of both cases, a digit, a space, a hyphen and a dot. */
const alphabet = [0x61, 0x62, 0x41, 0x42, 0x31, 0x20, 0x2d, 0x2e] as const

interface RunCase {
	readonly source: string
	readonly texts: ReadonlyArray<string>
}

/** A word of the alphabet's alphanumerics, three to six of them: a run a pattern holds literally. */
const word: Gen<string> = map(
	array(element([0x61, 0x62, 0x41, 0x42, 0x31]), { min: 3, max: 6 }),
	codePointsText
)

/**
 * A pattern over the alphabet (patternOver), or one that holds words: a word between two patterns, or an alternation or
 * a repetition of words, so runs of three or more are drawn as often as runs below three.
 */
const sourceGen: Gen<string> = weighted<string>([
	[3, patternOver(alphabet)],
	[2, (s) => `${s.draw(patternOver(alphabet))}${s.draw(word)}${s.draw(patternOver(alphabet))}`],
	[1, (s) => `(?:${s.draw(word)}|${s.draw(word)}${s.draw(element(["", "?", "+", "*"]))})`],
	[
		1,
		(s) =>
			`(?:${s.draw(word)}){${String(s.draw(element([1, 2, 3])))},${String(s.draw(element([3, 4])))}}`
	]
])

/** A pattern's literal words: its runs of the alphabet's alphanumerics. */
const literalWords = regex("[abAB1]+", "g")

/** A text over the alphabet, up to ten characters. */
const textGen: Gen<string> = map(array(element(alphabet), { min: 0, max: 10 }), codePointsText)

/**
 * A case: a pattern, and texts, each drawn over the alphabet or one of the pattern's literal words between two such,
 * so the texts the pattern matches are drawn as often as those it does not.
 */
const runGen: Gen<RunCase> = (s) => {
	const source = s.draw(sourceGen)
	const [w0, ...ws] = Option.getOrElse(Str.match(literalWords)(source), () => [])
	const around: Gen<string> = (t) =>
		w0 === undefined
			? t.draw(textGen)
			: `${t.draw(textGen)}${t.draw(element([w0, ...ws]))}${t.draw(textGen)}`
	return {
		source,
		texts: s.draw(
			array(
				weighted<string>([
					[1, textGen],
					[2, around]
				]),
				{ min: 1, max: 24 }
			)
		)
	}
}

type RunFeature = "a run of three or more" | "a run below three" | "a matched text"

/** The longest run of alphanumerics `text` holds, by en_US's alnum class, the one a call's pattern is read under. */
const longestRun = (text: string): number =>
	Arr.reduce(Array.from(text), { best: 0, at: 0 }, ({ best, at }, ch) => {
		const run = Option.exists(Str.codePointAt(0)(ch), (cp) => has(enUs.classes.alnum, cp))
			? at + 1
			: 0
		return { best: Math.max(best, run), at: run }
	}).best

/** Every text a pattern matches holds a run of at least its required run of alphanumerics. */
export const everyTextAPatternMatchesHoldsItsRequiredRun = property.explore(runGen, {
	needs: {},
	situations: [
		"a run of three or more",
		"a run below three",
		"a matched text"
	] as const satisfies ReadonlyArray<Reached<RunFeature>>,
	check: (_, k) => (c) =>
		Effect.sync(() => {
			const parsed = parseCallPattern(c.source, "isu")
			if (!parsed.ok) {
				return
			}
			const run = requiredRun(parsed.value, enUs.classes.alnum)
			const matches = jsMatcher(c.source, "isu")
			for (const text of c.texts) {
				if (matches(text)) {
					k.note("a matched text")
					assert.ok(
						longestRun(text) >= run,
						`${Formatter.format(c)}: ${Formatter.format(text)} matches, its longest run ${String(longestRun(text))} below the required ${String(run)}`
					)
				}
			}
			k.note(run >= 3 ? "a run of three or more" : "a run below three")
		}),
	oracle: {
		kind: "universal",
		name: "every text ECMAScript's RegExp finds a match of the pattern in holds a run of alphanumerics at least the pattern's required run"
	},
	kept: [],
	kills: [
		{
			file: "packages/text/src/regex/runs.ts",
			original: "Math.min(leastRun(a), leastRun(b))",
			replacement: "Math.max(leastRun(a), leastRun(b))",
			why: "An alternation's required run is its longest arm's, not its shortest's: a text that matches its shorter arm holds a shorter run."
		}
	]
})
