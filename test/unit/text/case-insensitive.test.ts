import { callOnlyOutsideCall } from "@bjornpagen/grizzle-text/regex/ir"
/**
 * Patterns under the `i` flag (grizzle-text regex/parse.ts MatchFlags), against ECMAScript's /iu as the development
 * oracle.
 *
 * - Membership: over drawn patterns of an alphabet of cased letters whose folding classes are not their lower and
 *   upper case alone (k, K and the Kelvin sign; s, S and the long s; the three sigmas; a titlecase digraph and its two
 *   cases; the dotted and dotless i beside i and I; ß and ẞ) and characters no case maps, under "iu" and "isu", and
 *   texts drawn over the same alphabet, the host's automaton of the pattern's IR accepts a text exactly where
 *   `new RegExp(source, "iu")` (or "isu") finds a match, so each atom reads its set's closure under simple case folding
 *   and a class is negated after its members are closed.
 * - Closed IR: every set of an admitted pattern's IR is closed under the folding classes (casefold.ts caseClosure), so
 *   the ARE the IR prints, matched by PostgreSQL's `~` with no flag, reads the same language.
 *
 * Oracle: ECMAScript's RegExp test (test/support/regex.ts jsMatcher), whose Canonicalize under `u` is simple case
 * folding (ECMA-262 22.2.2.7.3), sharing no code with the parser's closure or the fold table.
 */

import { caseClosure } from "@bjornpagen/grizzle-text/regex/casefold"
import { sameCharSet } from "@bjornpagen/grizzle-text/regex/charset"
import { folded, type RegexNode } from "@bjornpagen/grizzle-text/regex/ir"
import { Matcher } from "@bjornpagen/grizzle-text/regex/match"
import { buildNfa } from "@bjornpagen/grizzle-text/regex/nfa"
import { type MatchFlags, parsePattern } from "@bjornpagen/grizzle-text/regex/parse"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { array, element, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, String as Str } from "effect"
import { jsMatcher } from "#test/support/regex.ts"
import { patternOver, stringsOver } from "#test/support/unit/text/generators.ts"

/**
 * The alphabet: cased letters whose folding classes hold more than their lower and upper case (k, K and the Kelvin sign
 * U+212A; s, S and the long s U+017F; σ, ς and Σ; the titlecase digraph ǅ beside Ǆ and ǆ), the Turkish i's beside i and I
 * (U+0130, U+0131), ß beside its capital U+1E9E, and a digit and a hyphen no case maps.
 */
const alphabet = [
	0x6b, 0x4b, 0x212a, 0x73, 0x53, 0x17f, 0x3c3, 0x3c2, 0x3a3, 0x1c4, 0x1c5, 0x1c6, 0x69, 0x49,
	0x130, 0x131, 0xdf, 0x1e9e, 0x30, 0x2d
] as const

/** The flags under `i`. */
const caseFlags = element<MatchFlags>(["iu", "isu"])

/** A drawn pattern, its flags and the texts it is matched against. */
interface CaseInsensitiveCase {
	readonly source: string
	readonly flags: MatchFlags
	readonly texts: ReadonlyArray<string>
}

const caseGen: Gen<CaseInsensitiveCase> = (source) => ({
	source: source.draw(patternOver(alphabet)),
	flags: source.draw(caseFlags),
	texts: source.draw(array(stringsOver(element(alphabet), 6), { min: 1, max: 16 }))
})

/** What a case reaches. */
type Feature =
	| "a text matched under i that case-sensitive matching refuses"
	| "a text refused under i"
	| "a negated class under i"

/** Every set of a node, each once per node. */
const setsOf = (node: RegexNode): ReadonlyArray<ReadonlyArray<readonly [number, number]>> =>
	folded(
		new Map<RegexNode, ReadonlyArray<ReadonlyArray<readonly [number, number]>>>(),
		node,
		(n, of) => {
			switch (n.kind) {
				case "set":
					return [n.set]
				case "seq":
					return Arr.flatMap(n.items, (item) => of(item))
				case "alt":
					return Arr.flatMap(n.arms, (arm) => of(arm))
				case "look":
				case "capture":
				case "backref":
					return callOnlyOutsideCall()
				case "repeat":
					return of(n.body)
				case "empty":
				case "start":
				case "end":
				case "never":
					return []
			}
		}
	)

/**
 * A pattern under `i` matches a text exactly where ECMAScript's /iu does, and every set of its IR is closed under case
 * folding.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aPatternUnderIMatchesATextExactlyWhereECMAScriptsIuDoes = property.explore(caseGen, {
	needs: {},
	situations: [
		"a text matched under i that case-sensitive matching refuses",
		"a text refused under i",
		"a negated class under i"
	] satisfies ReadonlyArray<Reached<Feature>>,
	check:
		(_, c: Case<Feature>) =>
		({ source, flags, texts }) =>
			Effect.sync(() => {
				const parsed = parsePattern(source, flags)
				if (!parsed.ok) {
					return
				}
				const ir = parsed.value
				for (const set of setsOf(ir)) {
					assert.ok(
						sameCharSet(caseClosure(set), set),
						`every set of /${source}/${flags}'s IR is closed under case folding`
					)
				}
				if (Str.includes("[^")(source)) {
					c.note("a negated class under i")
				}
				const host = Matcher.of(buildNfa(ir))
				const js = jsMatcher(source, flags)
				const sensitive = jsMatcher(source, flags === "isu" ? "su" : "u")
				for (const text of texts) {
					const expected = js(text)
					assert.equal(
						host.matches(text),
						expected,
						`/${source}/${flags} on ${Formatter.format(text)}`
					)
					if (expected && !sensitive(text)) {
						c.note("a text matched under i that case-sensitive matching refuses")
					}
					if (!expected) {
						c.note("a text refused under i")
					}
				}
			}),
	oracle: { kind: "second-implementation", name: "ECMAScript's RegExp test under iu (jsMatcher)" },
	kept: [],
	kills: [
		{
			file: "packages/text/src/regex/parse.ts",
			original: "? this.#cased(union([charSet(ranges), ...parts]))",
			replacement: "? union([charSet(ranges), ...parts])",
			why: "A class's members are not closed under case folding: [k] under i refuses K and the Kelvin sign, which /iu matches."
		},
		{
			file: "packages/text/src/regex/parse.ts",
			original:
				"return Ir.set(negated ? complement(union([members, this.#negatedStops])) : members)",
			replacement:
				"return Ir.set(negated ? this.#cased(complement(union([charSet(ranges), ...parts]))) : members)",
			why: "A negated class is complemented before its members are closed: [^k] under i holds K, which /iu refuses."
		}
	]
})
