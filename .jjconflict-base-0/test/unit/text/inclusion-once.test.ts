/**
 * An inclusion judgment of two texts' languages is made once for the compile that asks it (scalar/regex/inclusion.ts
 * languageIncludes, PatternAutomata `judgments`): every guarantee of one text type of another, every cast's and every
 * parse's language premise a compile asks again reads the verdict its pattern table holds, where each one built the
 * inner conjunction's intersection and walked it for its longest value within its bound again (metis's suite
 * generate at grizzle 01f9ce8f: 47 s of the change members' 114 s of front end in dfa.ts longestWithin, under the
 * checker's guarantees, the same few domains judged inside one another in every member).
 *
 * The count is work, never time: V8's precise coverage counts the text package's regex functions while the judgments
 * run (kernel/calls.ts everyCallCount), so the guard does not depend on the machine.
 *
 * Oracle: the specification, the regex work of a judgment asked once and asked many times alike, counted by V8's
 * coverage.
 */

import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { type BoundedLanguage, languageIncludes } from "#compiler/scalar/regex/inclusion.ts"
import { AnalyzedPatterns } from "#compiler/text/refinement.ts"
import { everyCallCount } from "#test/support/kernel/calls.ts"

/** Whether a module is the text package's regex construction's, whose calls a judgment's work is. */
const isRegexModule = (file: string): boolean => Str.includes("packages/text/src/regex/")(file)

/** A language of one admitted pattern within `octets` UTF-8 bytes, or of no bound. */
const language = (source: string, octets: number | undefined): BoundedLanguage => ({
	patterns: [{ source, flags: "u" }],
	octets
})

/**
 * The pairs judged, one for each path of the judgment: a bounded language inside a bounded one whose bound is below
 * its own (LearnerId's 69 bytes of `^.+$` inside 64 bytes of `^.{1,255}$`, its longest value within its bound walked),
 * an unbounded one inside a bounded one (its values past the bound searched), and an inclusion refuted.
 */
const pairs = {
	"a bound walked": [language("^.+$", 69), language("^.{1,255}$", 64)],
	"a bound exceeded": [language("^[a-z]+$", undefined), language("^.+$", 16)],
	"a refutation": [language("^[a-z]+$", 32), language("^[0-9]+$", 32)]
} as const satisfies Record<string, readonly [BoundedLanguage, BoundedLanguage]>

/**
 * A judgment asked 1, 8 or 64 times of one compile's pattern table does the regex work of one: the calls of the text
 * package's regex modules, counted over a fresh table each time, are the same, once a first judgment has warmed what
 * those modules build once in a process.
 */
export const anInclusionJudgmentIsMadeOnceHoweverOftenItsCompileAsksIt = property.exhaust(
	finite((s) => ({
		pair: s.draw(element(["a bound walked", "a bound exceeded", "a refutation"] as const)),
		asked: s.draw(element([8, 64]))
	})),
	{
		needs: { calls: callCounting },
		box: "three pairs of languages, one for each path of the judgment, each judged 8 or 64 times against once",
		situations: [],
		check:
			() =>
			({ pair, asked }) =>
				Effect.gen(function* () {
					const [inner, outer] = pairs[pair]
					const work = (times: number) =>
						Effect.map(
							everyCallCount(
								Effect.sync(() => {
									const patterns = new AnalyzedPatterns()
									return Array.from({ length: times }, () =>
										languageIncludes(inner, outer, patterns)
									)
								}),
								isRegexModule
							),
							([judged, counts]) =>
								[judged, Arr.reduce([...counts.values()], 0, (n, k) => n + k)] as const
						)
					yield* work(1)
					const [once, one] = yield* work(1)
					const [again, many] = yield* work(asked)
					assert.ok(
						Arr.every(again, (j) => j === once[0]),
						`${pair}: every judgment asked again is the first's`
					)
					assert.equal(many, one, `${pair} judged ${String(asked)} times works as judged once`)
				}),
		oracle: {
			kind: "specification",
			name: "the text package's regex calls, counted (kernel/calls.ts everyCallCount), alike for a judgment asked once and many times"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/regex/inclusion.ts",
				original:
					"\tpatterns.judgments.getOrInsertComputed(judgmentKey(inner, outer), () =>\n\t\tjudgedInclusion(inner, outer, patterns)\n\t)\n",
				replacement:
					'\tjudgmentKey(inner, outer).length >= 0 ? judgedInclusion(inner, outer, patterns) : "bounded"\n',
				why: "Each judgment is made again: the intersection of the inner conjunction is built and walked for every ask, and the work of many asks is many times one's."
			}
		]
	}
)
