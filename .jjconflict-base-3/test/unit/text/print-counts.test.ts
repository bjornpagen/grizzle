/**
 * A repetition whose counts pass 255, as a builder or a source makes one (a facet's lengths, regex/words.ts, or a count
 * in braces), printed in grizzle's grammar and as an ARE (packages/text/src/regex/print.ts quantified): grizzle's grammar
 * reads any count, so its source spells the repetition, and the ARE prints as pieces whose every count is at most
 * PostgreSQL's RE_DUP_MAX (print.ts areMaxRepeat); each, read back, holds exactly the texts of the repetition's counts.
 *
 * Oracle: grizzle's parse of the printed source and of the ARE read back into grizzle's grammar (lowering.fixtures.ts
 * areSource), membership by match.ts Matcher, against the counts restated over the text's length.
 *
 * A repetition whose least count passes its most is the empty language, whatever its most, 0 among them.
 *
 * Features: a least count past 255, a greatest past it, an unbounded greatest, counts within it, and counts crossed.
 */

import { charSet } from "@bjornpagen/grizzle-text/regex/charset"
import { end, RegexBuilder, seq, set, start } from "@bjornpagen/grizzle-text/regex/ir"
import { Matcher } from "@bjornpagen/grizzle-text/regex/match"
import { buildNfa } from "@bjornpagen/grizzle-text/regex/nfa"
import { parsePattern } from "@bjornpagen/grizzle-text/regex/parse"
import { areMaxRepeat, printSource, toAre } from "@bjornpagen/grizzle-text/regex/print"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { boolean, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { areSource } from "#test/unit/text/lowering.fixtures.ts"

type CountsFeature =
	| "a least count past 255"
	| "a greatest count past 255"
	| "an unbounded greatest"
	| "counts within 255"
	| "counts crossed"

interface CountsCase {
	readonly min: number
	readonly max: number | "unbounded"
}

const countsCaseGen: Gen<CountsCase> = (source) => {
	const min = source.draw(int(0, 700))
	return {
		min,
		max: source.draw(boolean) ? "unbounded" : min + source.draw(int(0, 700))
	}
}

/** Every count a braced quantifier of a text states. */
const countsOf = (text: string): ReadonlyArray<number> =>
	Arr.flatMap(Str.split(text, "{"), (part, at) =>
		at === 0
			? []
			: Arr.map(Str.split(Str.split(part, "}")[0], ","), (n) => (n === "" ? 0 : Number(n)))
	)

/**
 * A repetition past 255 prints in grizzle's grammar as it stands and as an ARE of pieces of counts each at most 255,
 * each of which reads back as its counts.
 */
export const aRepetitionPast255PrintsAsItStandsInGrizzlesGrammarAndAsPiecesOfAtMost255InTheAREEachReadBackAsItsCounts =
	property.explore(countsCaseGen, {
		needs: {},
		situations: [
			"a least count past 255",
			"a greatest count past 255",
			"an unbounded greatest",
			"counts within 255",
			"counts crossed"
		] satisfies ReadonlyArray<Reached<CountsFeature>>,
		check: (_, c: Case<CountsFeature>) => (k) =>
			Effect.sync(() => {
				const crossed = new RegexBuilder().repeat(
					set(charSet([[0x61, 0x61]])),
					k.min + 1,
					Math.min(k.min, k.max === "unbounded" ? k.min : k.max)
				)
				assert.equal(
					crossed.kind,
					"never",
					"a repetition whose least count passes its most is the empty language"
				)
				c.note("counts crossed")
				c.note(k.min > areMaxRepeat ? "a least count past 255" : "counts within 255")
				c.note(
					k.max === "unbounded"
						? "an unbounded greatest"
						: k.max > areMaxRepeat
							? "a greatest count past 255"
							: "counts within 255"
				)
				const node = seq([
					start,
					new RegexBuilder().repeat(set(charSet([[0x61, 0x61]])), k.min, k.max),
					end
				])
				assert.ok(node.kind !== "never", "a repetition of a code point holds a text")
				const are = toAre(node)
				for (const count of countsOf(are)) {
					assert.ok(count <= areMaxRepeat, `${are}: a count of at most ${areMaxRepeat}`)
				}
				const readBack = areSource(are)
				assert.ok(readBack !== undefined, `${are} reads back into grizzle's grammar`)
				for (const source of [printSource(node, (s) => s), readBack]) {
					const parsed = parsePattern(source, "u")
					assert.ok(parsed.ok, `${source} parses`)
					const matcher = Matcher.of(buildNfa(parsed.value))
					const top = (k.max === "unbounded" ? k.min : k.max) + 2
					for (const length of [0, k.min - 1, k.min, k.min + 1, top - 2, top - 1, top]) {
						if (length >= 0) {
							const held = length >= k.min && (k.max === "unbounded" || length <= k.max)
							assert.equal(
								matcher.matches(Str.repeat(length)("a")),
								held,
								`${source}: a text of ${length} code points`
							)
						}
					}
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "grizzle's parse of the printed source matched over texts of the counts' lengths, against the counts"
		},
		budget: { floor: 50, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/text/src/regex/ir.ts",
				original: '\t\tif (max !== "unbounded" && max < min) {\n\t\t\treturn never\n\t\t}\n',
				replacement: "",
				why: "A repetition of crossed counts whose most is 0 is the empty string: a facet's minLength 1 and maxLength 0 admit the empty text."
			},
			{
				file: "packages/text/src/regex/print.ts",
				original: '\tanchors: { start: "\\\\A", end: "\\\\Z" },\n\tmostCount: areMaxRepeat',
				replacement: '\tanchors: { start: "\\\\A", end: "\\\\Z" },\n\tmostCount: "unbounded"',
				why: "The ARE prints a count past 255 in braces, which PostgreSQL's regex compiler refuses."
			},
			{
				file: "packages/text/src/regex/print.ts",
				original: "\t\tleast -= most\n",
				replacement: "\t\tleast -= most + 1\n",
				why: "A least count past 255 loses one copy for each piece of 255 the ARE spells: read back, a text of the least length is refused."
			}
		]
	})
