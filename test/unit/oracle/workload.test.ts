/**
 * The oracle's workload draws (packages/oracle/src/workload/pattern.ts) and its canonical JSON
 * (packages/oracle/src/json.ts), which every comparison of the two sides' answers reads.
 *
 * - Property: over every pattern of the roster and drawn seeds, the text drawn for a pattern matches it. Oracle: a
 *   second implementation, V8's ECMAScript regular expressions with the `u` flag, which JSON Schema's patterns use.
 * - Property: over drawn JSON texts of objects whose members come in either order, canonical text is one text for
 *   both orders and reads back as itself. Oracle: the specification, RFC 8259's object as an unordered set of members.
 *
 * Features: an escaped code point, a negated class, alternatives, a shorthand class.
 */

import { choices } from "@bjornpagen/grizzle-oracle/choice"
import { canonical, parseJson } from "@bjornpagen/grizzle-oracle/json"
import { drawPattern } from "@bjornpagen/grizzle-oracle/pattern"
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Effect, Option, String as Str } from "effect"
import { type PatternSituation, patternGen } from "#test/unit/oracle/workload.fixtures.ts"

/** A pattern of the roster and a seed its draw is made from. */
const drawGen: Gen<{ readonly pattern: string; readonly seed: number }> = (source) => ({
	pattern: source.draw(patternGen),
	seed: source.draw(int(0, 2_147_483_647))
})

const situationsOf = (pattern: string): ReadonlyArray<PatternSituation> => [
	...(Str.includes("\\u{")(pattern) ? ["an escaped code point" as const] : []),
	...(Str.includes("[^")(pattern) ? ["a negated class" as const] : []),
	...(Str.includes("|")(pattern) ? ["alternatives" as const] : []),
	...(Str.includes("\\d")(pattern) ? ["a shorthand class" as const] : [])
]

/** The text drawn for a pattern matches the pattern, as ECMAScript reads it with the `u` flag. */
export const theTextDrawnForAPatternMatchesIt = property.explore(drawGen, {
	needs: {},
	situations: [
		"an escaped code point",
		"a negated class",
		"alternatives",
		"a shorthand class"
	] satisfies ReadonlyArray<Reached<PatternSituation>>,
	check: (_, c: Case<PatternSituation>) => (k) =>
		Effect.sync(() => {
			for (const note of situationsOf(k.pattern)) {
				c.note(note)
			}
			const text = drawPattern(k.pattern, choices(k.seed))
			assert.equal(regex.as(k.pattern, "u").test(text), true, `${k.pattern} drew ${text}`)
		}),
	oracle: {
		kind: "second-implementation",
		name: "V8's ECMAScript regular expressions with the u flag"
	},
	kept: [],
	kills: [
		{
			file: "packages/oracle/src/workload/pattern.ts",
			original: '\t\t\treturn [{ low: code, high: code }]\n\t\t}\n\t\tif (ch === "u") {',
			replacement: '\t\t\treturn [{ low: code + 1, high: code + 1 }]\n\t\t}\n\t\tif (ch === "u") {',
			why: "A \\u{...} escape draws the next code point, so a pattern's literal prefix is drawn wrong."
		},
		{
			file: "packages/oracle/src/workload/pattern.ts",
			original:
				"\t\t\tif (!Arr.some(ranges, (r) => Num.between({ minimum: r.low, maximum: r.high })(code))) {",
			replacement:
				"\t\t\tif (Arr.some(ranges, (r) => Num.between({ minimum: r.low, maximum: r.high })(code))) {",
			why: "A negated class draws a code point inside the class it excludes."
		}
	]
})

/** Two member orders of one object's JSON text, the second its members reversed. */
const orderGen: Gen<{ readonly a: string; readonly b: string; readonly n: number }> = (source) => ({
	a: String(source.draw(int(0, 999))),
	b: String(source.draw(int(0, 999))),
	n: source.draw(int(-5, 5))
})

/** Canonical text is one text for an object's members in either order, and reads back as itself. */
export const canonicalTextIsOneTextForEitherMemberOrder = property.explore(orderGen, {
	needs: {},
	situations: [],
	check: () => (k) =>
		Effect.sync(() => {
			const first = defined(
				Option.getOrUndefined(parseJson(`{"x${k.a}":${String(k.n)},"y${k.b}":[true,null,"t"]}`)),
				"the first order's text is JSON"
			)
			const second = defined(
				Option.getOrUndefined(parseJson(`{"y${k.b}":[true,null,"t"],"x${k.a}":${String(k.n)}}`)),
				"the second order's text is JSON"
			)
			assert.equal(canonical(first), canonical(second))
			const again = defined(
				Option.getOrUndefined(parseJson(canonical(first))),
				"canonical text is JSON"
			)
			assert.equal(canonical(again), canonical(first))
		}),
	oracle: { kind: "specification", name: "RFC 8259's object, an unordered set of members" },
	kept: [],
	kills: [
		{
			file: "packages/oracle/src/json.ts",
			original: "\t\t\tconst keys = Arr.sort([...value.members.keys()], Order.String)",
			replacement: "\t\t\tconst keys = [...value.members.keys()]",
			why: "Members print in the order they were built, so one object's two orders print as two texts."
		}
	]
})
