/**
 * An application's own pattern is matched by its whole search automaton, admitted only within the text analysis's
 * bounds (packages/text/src/regex/whole.ts WholeMatcher, limits.ts regexDfaLimits): a pattern whose nested or
 * ambiguous counts would make a lazily determinized matcher spend time and memory exponential in its nesting is refused
 * where it is made, with the bound it would pass and what its construction spent up to there; an admitted one reads a
 * text of one MiB in code points, 1,048,576, the most a 1 MiB UTF-8 answer holds, within 250 ms of user-mode CPU, the
 * cold submit budget, whatever its states, as one lookup a code point.
 *
 * The refused patterns are the ones whose lazy matcher exhausted a worker (lane MATCHER-DOS, grizzle b5fb7c1a, each over
 * an answer of 1,001 code points): `((\S+\s+){1,50}){1,50}`, 22 code points, out of V8's heap over 5,000;
 * `((a|aa){1,100}){1,100}` 19 s and 1.8 GB; `((a{1,100}){1,100}){1,100}` past 90 s; and `.{0,2047}`, one past the most
 * states a construction may create. The admitted ones: the word minimum a QTI essay writes, `(\S+\s+){49}\S+(\s+\S+)*`;
 * `.{0,2046}`, the edge `.{0,2047}` passes; `(a{2046})*`, a cycle of 2,046 states read around 512 times; and
 * `(a|b)*a(a|b){9}`, 1,024 states that the text keeps alive to its end.
 *
 * Oracle: the specification (the bounds and the budget), and the lazy matcher (match.ts Matcher) of the same automaton,
 * whose membership the whole one's agrees with on every text.
 */

import { regexDfaLimits } from "@bjornpagen/grizzle-text/regex/limits"
import { Matcher } from "@bjornpagen/grizzle-text/regex/match"
import { buildNfa } from "@bjornpagen/grizzle-text/regex/nfa"
import { WholeMatcher } from "@bjornpagen/grizzle-text/regex/whole"
import { xsdPattern } from "@bjornpagen/grizzle-text/regex/xsd"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { succeeded } from "#test/support/assert.ts"

type WholeFeature =
	| "refused past the visits"
	| "refused past the states"
	| "a text the pattern holds"
	| "a text it does not hold"

/** The cold submit budget a text's membership is held to, in user-mode CPU microseconds. */
const budgetMicros = 250_000

/** One MiB in code points: the most a 1 MiB UTF-8 answer holds, one byte for each ASCII code point. */
const mebibyte = 1_048_576

/** A pattern its whole automaton passes a bound of, and the bound. */
interface Refused {
	readonly kind: "refused"
	readonly xsd: string
	readonly limit: "maxStates" | "maxWork"
}

/** An admitted pattern, a text, and whether the pattern holds it. */
interface Admitted {
	readonly kind: "admitted"
	readonly xsd: string
	readonly text: string
	readonly held: boolean
}

const words = `${Str.repeat(mebibyte / 2 - 1)("w ")}ww`

const cases: Arr.NonEmptyReadonlyArray<Refused | Admitted> = [
	{ kind: "refused", xsd: String.raw`((\S+\s+){1,50}){1,50}`, limit: "maxWork" },
	{ kind: "refused", xsd: "((a|aa){1,100}){1,100}", limit: "maxWork" },
	{ kind: "refused", xsd: "((a{1,100}){1,100}){1,100}", limit: "maxWork" },
	{ kind: "refused", xsd: ".{0,2047}", limit: "maxStates" },
	{ kind: "admitted", xsd: String.raw`(\S+\s+){49}\S+(\s+\S+)*`, text: words, held: true },
	{
		kind: "admitted",
		xsd: String.raw`(\S+\s+){49}\S+(\s+\S+)*`,
		text: Str.repeat(mebibyte)("w"),
		held: false
	},
	{ kind: "admitted", xsd: ".{0,2046}", text: Str.repeat(2046)("a"), held: true },
	{ kind: "admitted", xsd: "(a{2046})*", text: Str.repeat(2046 * 512)("a"), held: true },
	{ kind: "admitted", xsd: "(a{2046})*", text: Str.repeat(mebibyte)("a"), held: false },
	{ kind: "admitted", xsd: "(a|b)*a(a|b){9}", text: Str.repeat(mebibyte / 2)("ab"), held: true }
]

/** The user-mode CPU microseconds `run` takes, and its value. */
const userMicros = <A>(run: () => A): readonly [A, number] => {
	const before = process.cpuUsage()
	const value = run()
	return [value, process.cpuUsage(before).user]
}

/** A pattern's whole automaton is refused past the text analysis's bounds with its measure, and an admitted one reads one MiB within the cold submit budget, agreeing with the lazy matcher. */
export const aPatternsWholeAutomatonIsRefusedPastTheTextAnalysissBoundsWithItsMeasureAndAnAdmittedOneReadsOneMibWithinTheColdSubmitBudgetAgreeingWithTheLazyMatcher =
	property.exhaust(
		finite((source) => source.draw(element(cases))),
		{
			needs: {},
			situations: [
				"refused past the visits",
				"refused past the states",
				"a text the pattern holds",
				"a text it does not hold"
			] satisfies ReadonlyArray<Reached<WholeFeature>>,
			check: (_, k: Case<WholeFeature>) => (c) =>
				Effect.sync(() => {
					const nfa = buildNfa(succeeded(xsdPattern(c.xsd), c.xsd))
					const made = WholeMatcher.of(nfa)
					switch (c.kind) {
						case "refused": {
							assert.ok(!made.ok, `${c.xsd}: refused`)
							const { limit, spent } = made.error
							assert.equal(limit, c.limit, `${c.xsd}: the bound it passes`)
							assert.ok(
								limit === "maxWork"
									? spent.work > regexDfaLimits.maxWork && spent.states <= regexDfaLimits.maxStates
									: spent.states === regexDfaLimits.maxStates &&
											spent.work <= regexDfaLimits.maxWork,
								`${c.xsd}: its measure, ${spent.states} states and ${spent.work} visits, at the ${limit} it passes and within the other`
							)
							k.note(limit === "maxWork" ? "refused past the visits" : "refused past the states")
							return
						}
						case "admitted": {
							assert.ok(made.ok, `${c.xsd}: admitted`)
							const label = `${c.xsd} over ${c.text.length} code points`
							const [held, micros] = userMicros(() => made.value.matches(c.text))
							assert.equal(held, c.held, `${label}: membership`)
							assert.equal(
								held,
								Matcher.of(nfa).matches(c.text),
								`${label}: the lazy matcher's membership`
							)
							assert.ok(
								micros <= budgetMicros,
								`${label}: ${micros} µs of user-mode CPU, past the ${budgetMicros} µs budget`
							)
							k.note(held ? "a text the pattern holds" : "a text it does not hold")
						}
					}
				}),
			oracle: {
				kind: "specification",
				name: "the text analysis's bounds and the cold submit budget, and the lazy matcher's membership of the same automaton"
			},
			box: "four patterns past the bounds, and four admitted ones over six texts of up to one MiB",
			kept: [],
			kills: [
				{
					file: "packages/text/src/regex/whole.ts",
					original: "\t\tconst built = minimalDfa(nfa, regexDfaLimits)\n",
					replacement:
						"\t\tconst built = minimalDfa(nfa, { ...regexDfaLimits, maxStates: 2 * regexDfaLimits.maxStates })\n",
					why: "The admission's bound on states doubled: `.{0,2047}`, past the states a construction may create, is admitted."
				},
				{
					file: "packages/text/src/regex/whole.ts",
					original: "\t\t\t\t\tthis.#next[s * this.atoms + atom] = e.to\n",
					replacement: "",
					why: "No transition laid out in the table: every text of a code point or more is refused, so the word minimum's 50 words are not held."
				}
			]
		}
	)
