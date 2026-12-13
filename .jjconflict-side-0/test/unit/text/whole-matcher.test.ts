/**
 * An application's own pattern is matched by its whole search automaton, admitted only within the text analysis's
 * bounds (packages/text/src/regex/whole.ts WholeMatcher, limits.ts regexDfaLimits), every stage of its construction
 * charged to them as it runs: a pattern whose nested or ambiguous counts would make a lazily determinized matcher spend
 * time and memory exponential in its nesting is refused where it is made, with the bound it passes and what its
 * construction spent; an admitted one reads a text of one MiB in code points, 1,048,576, the most a 1 MiB UTF-8 answer
 * holds, in one pass of one table cell a code point, whatever its states, which bench/whole times against the cold
 * submit budget of 250 ms (`pnpm bench whole`).
 *
 * A flat count costs the automaton a register, never a subset for each count: QTI's word minimums of 1,000, 5,000 and
 * 50,000 words, as qti-pie's plate writes them (words.ts wordPatternOf, plain and rich) and as an uncapped `{least-1,}`
 * after the first word, and caps of 2,047 and 5,000 code points, are admitted, those the subset construction holds
 * past its states (plate's plain word minimum of 1,000 it holds at 2,003) at a handful. A count the
 * subset construction holds as its copies is admitted as such, `(a|b)*a(a|b){9}` at 1,026 states, and one past both,
 * `(a|b)*a(a|b){10}`, whose subsets are the 2^11 suffixes a text may end in, is refused.
 *
 * The refused patterns are the ones whose lazy matcher exhausted a worker (lane MATCHER-DOS, grizzle b5fb7c1a, each over
 * an answer of 1,001 code points): `((\S+\s+){1,50}){1,50}`, 22 code points, out of V8's heap over 5,000;
 * `((a|aa){1,100}){1,100}` 19 s and 1.8 GB; `((a{1,100}){1,100}){1,100}` past 90 s; and the costs a construction ran
 * before any bound (N-NUMBERS, 2026-12-10): 4,000 classes `[^c]` each one code point (16 KB), whose alphabet's partition
 * took 2.0 s; `(a?){0,2}` nested 100 deep (702 code points), whose initial closure exhausted the heap; and
 * `([a-z]{0,255}){8}` beside a class of 10,000 scattered code points, which took 10.1 s and 870 MB. Each is refused
 * with exactly what its making spent (test/support/text/whole-cases.ts wholeCases `spent`): the states the last construction
 * built and the work of both constructions, which one meter charges (whole.ts Meter), counts no load moves, so a stage
 * run uncharged spends otherwise and fails here. What a refusal and a read cost in time is bench/whole's to measure,
 * never a run of this test's: user-mode CPU grows with what contends for the caches, about 3.6 times at the shared
 * host's load (the testing library's cpu.ts), and a timed refusal failed under it: `(a?){0,2}` nested 100 deep, refused
 * past the work only after 1.5 s alone, its configurations' pruning uncharged (whole.ts #pruned) and each construction
 * charged to a meter of its own.
 *
 * And over the real patterns (test/support/text/whole-cases.ts realPatterns), every one is admitted and its membership is the
 * lazy matcher's over texts drawn of its own code points.
 *
 * Oracle: the specification (the bounds and the budget), and the lazy matcher (match.ts Matcher) of the same automaton,
 * whose membership the whole one's agrees with on every text.
 */

import { regexDfaLimits } from "@bjornpagen/grizzle-text/regex/limits"
import { Matcher } from "@bjornpagen/grizzle-text/regex/match"
import { buildNfa } from "@bjornpagen/grizzle-text/regex/nfa"
import { WholeMatcher } from "@bjornpagen/grizzle-text/regex/whole"
import { xsdPattern } from "@bjornpagen/grizzle-text/regex/xsd"
import { codePoints } from "@bjornpagen/grizzle-text/text"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { succeeded } from "#test/support/assert.ts"
import { realPatterns, wholeCases } from "#test/support/text/whole-cases.ts"

type WholeFeature =
	| "refused past the visits"
	| "refused past the states"
	| "a text the pattern holds"
	| "a text it does not hold"
	| "a flat count past the states"

/** What a real pattern's texts reach. */
type RealFeature = Extract<WholeFeature, "a text the pattern holds" | "a text it does not hold">

/** The code points the lazy matcher is checked against an admitted pattern over, from the text's start. */
const agreed = 65_536

/** A pattern's whole automaton is refused past the text analysis's bounds with its measure, and an admitted one, a flat count's at a handful of states, reads one MiB within the cold submit budget, agreeing with the lazy matcher. */
export const aPatternsWholeAutomatonIsRefusedPastTheTextAnalysissBoundsWithItsMeasureAndAnAdmittedOneAFlatCountsAtAHandfulOfStatesReadsOneMibWithinTheColdSubmitBudgetAgreeingWithTheLazyMatcher =
	property.exhaust(
		finite((source) => source.draw(element(wholeCases))),
		{
			needs: {},
			situations: [
				"refused past the visits",
				"refused past the states",
				"a text the pattern holds",
				"a text it does not hold",
				"a flat count past the states"
			] satisfies ReadonlyArray<Reached<WholeFeature>>,
			check: (_, k: Case<WholeFeature>) => (c) =>
				Effect.sync(() => {
					const nfa = buildNfa(succeeded(xsdPattern(c.xsd), c.label))
					const made = WholeMatcher.of(nfa)
					switch (c.kind) {
						case "refused": {
							assert.ok(!made.ok, `${c.label}: refused`)
							const { limit, spent } = made.error
							assert.equal(limit, c.limit, `${c.label}: the bound it passes`)
							assert.ok(
								limit === "maxWork"
									? spent.work > regexDfaLimits.maxWork && spent.states <= regexDfaLimits.maxStates
									: spent.states === regexDfaLimits.maxStates &&
											spent.work <= regexDfaLimits.maxWork,
								`${c.label}: its measure, ${spent.states} states and ${spent.work} visits, at the ${limit} it passes and within the other`
							)
							assert.deepEqual(
								spent,
								c.spent,
								`${c.label}: refused at its stage, after the states and the work spent before it`
							)
							k.note(limit === "maxWork" ? "refused past the visits" : "refused past the states")
							return
						}
						case "admitted": {
							assert.ok(made.ok, `${c.label}: admitted`)
							const matcher = made.value
							if (c.flat) {
								assert.ok(
									matcher.states < 64,
									`${c.label}: ${matcher.states} states, a handful whatever its count`
								)
								k.note("a flat count past the states")
							}
							const held = matcher.matches(c.text)
							assert.equal(held, c.held, `${c.label}: membership over ${c.text.length} code points`)
							const prefix = Str.slice(0, agreed)(c.text)
							assert.equal(
								matcher.matches(prefix),
								Matcher.of(nfa).matches(prefix),
								`${c.label}: the lazy matcher's membership of its first ${prefix.length} code points`
							)
							k.note(held ? "a text the pattern holds" : "a text it does not hold")
						}
					}
				}),
			oracle: {
				kind: "specification",
				name: "the text analysis's bounds and the cold submit budget, and the lazy matcher's membership of the same automaton"
			},
			box: "seven patterns past the bounds, and the word minimums, caps and edges admitted over texts of up to one MiB",
			kept: [],
			kills: [
				{
					file: "packages/text/src/regex/whole.ts",
					original: '\t\tif (Result.isErr(concrete) && concrete.error.limit === "maxStates") {\n',
					replacement: "\t\tif (false) {\n",
					why: "No counted construction: a word minimum of 1,000 words is a subset for each count, past the states, and refused."
				},
				{
					file: "packages/text/src/regex/whole.ts",
					original: '\t\tconst concrete = WholeMatcher.#attempt(nfa, "concrete", meter)\n',
					replacement: '\t\tconst concrete = WholeMatcher.#attempt(nfa, "counted", meter)\n',
					why: "No concrete construction: `(a|b)*a(a|b){9}`, whose counted subsets each class its register past the states, is refused."
				},
				{
					file: "packages/text/src/regex/whole.ts",
					original: "\t\tthis.charge(partitionWork(sets, domain))\n",
					replacement: "",
					why: "The alphabet's partition charged nothing: 4,000 negated classes are cut, quadratic in them, and the construction is stopped at a later stage, past states it never builds charged."
				},
				{
					file: "packages/text/src/regex/whole.ts",
					original: '\t\t\treturn WholeMatcher.#attempt(nfa, "counted", meter)\n',
					replacement: '\t\t\treturn WholeMatcher.#attempt(nfa, "counted", { work: 0 })\n',
					why: "Each construction charged to a meter of its own: the counted one spends past what the concrete one left, and a refusal spends past the bound."
				},
				{
					file: "packages/text/src/regex/whole.ts",
					original: '\t\tif (Result.isErr(concrete) && concrete.error.limit === "maxStates") {\n',
					replacement: "\t\tif (Result.isErr(concrete)) {\n",
					why: "The counted construction begun after the concrete one was refused past the work: it reads the NFA again and charges its partition again before the bound stops it, and the refusal reports none of the concrete one's states."
				},
				{
					file: "packages/text/src/regex/whole.ts",
					original:
						"\t\t\t\t\t(1 + ranges.length) * ranges.reduce((n, [first, last]) => n * (last - first + 1), 1)\n",
					replacement: "\t\t\t\t\t0\n",
					why: "Each transition's target nodes found or made uncharged, every class its registers may reach: a construction spends past its charge on the nodes it finds again."
				},
				{
					file: "packages/text/src/regex/whole.ts",
					original:
						'\t\t\t\t\tn + 1 + edges.reduce((m, e) => m + 1 + (e.kind === "set" ? e.set.length : 0), 0),\n',
					replacement: "\t\t\t\t\tn,\n",
					why: "The NFA's edges read uncharged, each set serialized by its ranges before the partition's charge."
				},
				{
					file: "packages/text/src/regex/whole.ts",
					original:
						"\t\t\t\tthis.charge(1 + terms.length + e.counts.length)\n\t\t\t\tconst moved = this.#follow(terms, e.counts, registers)\n\t\t\t\tif (moved !== undefined) {\n\t\t\t\t\tvisit(",
					replacement:
						"\t\t\t\tconst moved = this.#follow(terms, e.counts, registers)\n\t\t\t\tif (moved !== undefined) {\n\t\t\t\t\tvisit(",
					why: "The edges a closure follows uncharged, each a copy of its counters and a key of them: a pattern of many edges a visit spends past its charge."
				},
				{
					file: "packages/text/src/regex/whole.ts",
					original: "\t\tthis.charge(\n\t\t\tconfigs.reduce((n, c) => {\n",
					replacement: "\t\tthis.charge(\n\t\t\t0 * configs.reduce((n, c) => {\n",
					why: "The pruning uncharged: `(a?){0,2}` nested 100 deep keys each of its configurations once for each of its hundred counters, every counter in each key, for 1.5 s before the bound stops it."
				},
				{
					file: "packages/text/src/regex/whole.ts",
					original: "\t\t\t\t\tfor (let e = -2; e <= 1; e++) {\n",
					replacement: "\t\t\t\t\tfor (let e = 0; e <= 0; e++) {\n",
					why: "A register's classes cut only at each bound less each offset: a counted construction's transitions differ within a class, and a word minimum's edge is misread."
				}
			]
		}
	)

/** Draws `count` texts of up to 40 code points from `alphabet`, the same for every run (a linear congruential stream). */
const textsOver = (alphabet: ReadonlyArray<string>, count: number): ReadonlyArray<string> => {
	let state = 12_345
	const next = (bound: number): number => {
		state = (state * 1_103_515_245 + 12_345) % 2_147_483_648
		return state % bound
	}
	return Array.from({ length: count }, () =>
		Arr.join(
			Array.from({ length: next(41) }, () => alphabet[next(alphabet.length)] ?? "a"),
			""
		)
	)
}

/** Every real pattern is admitted, and its whole automaton's membership is the lazy matcher's over texts of its own code points. */
export const everyRealPatternIsAdmittedAndItsWholeAutomatonsMembershipIsTheLazyMatchersOverTextsOfItsOwnCodePoints =
	property.exhaust(
		finite((source) => source.draw(element(realPatterns))),
		{
			needs: {},
			situations: ["a text the pattern holds", "a text it does not hold"] satisfies ReadonlyArray<
				Reached<RealFeature>
			>,
			check: (_, k: Case<RealFeature>) => (p) =>
				Effect.sync(() => {
					const nfa = buildNfa(succeeded(xsdPattern(p.xsd), p.from))
					const made = WholeMatcher.of(nfa)
					assert.ok(made.ok, `${p.from}: ${p.xsd} admitted`)
					const lazy = Matcher.of(nfa)
					const alphabet = Arr.dedupe([
						...Arr.map(codePoints(p.xsd), (c) => String.fromCodePoint(c)),
						...Str.split("")("ab xyzAZ09.,-%\n\t")
					])
					for (const text of textsOver(alphabet, 200)) {
						const held = made.value.matches(text)
						assert.equal(held, lazy.matches(text), `${p.from}: ${p.xsd} over [${text}]`)
						k.note(held ? "a text the pattern holds" : "a text it does not hold")
					}
				}),
			oracle: {
				kind: "second-implementation",
				name: "the lazy matcher (match.ts Matcher) of the same automaton"
			},
			box: "the real patterns, each over 200 texts of up to 40 of its own code points and a few others",
			kept: [],
			kills: [
				{
					file: "packages/text/src/regex/whole.ts",
					original:
						'\te.kind === "eps" || (e.kind === "start" && atStart) || (e.kind === "end" && atEnd)\n',
					replacement: '\te.kind === "eps" || e.kind === "start" || (e.kind === "end" && atEnd)\n',
					why: "The start assertion followed at every position: a pattern XML Schema anchors at the text's start matches a text whose suffix it holds."
				}
			]
		}
	)
