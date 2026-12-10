/**
 * An application's own pattern is matched by its whole search automaton, admitted only within the text analysis's
 * bounds (packages/text/src/regex/whole.ts WholeMatcher, limits.ts regexDfaLimits), every stage of its construction
 * charged to them as it runs: a pattern whose nested or ambiguous counts would make a lazily determinized matcher spend
 * time and memory exponential in its nesting is refused where it is made, with the bound it passes and what its
 * construction spent; an admitted one reads a text of one MiB in code points, 1,048,576, the most a 1 MiB UTF-8 answer
 * holds, within 250 ms of user-mode CPU, the cold submit budget, whatever its states.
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
 * within 2 s of user-mode CPU, its construction's own bounded cost.
 *
 * And over the real patterns (whole-matcher.fixtures.ts realPatterns), every one is admitted and its membership is the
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
import { realPatterns } from "#test/unit/text/whole-matcher.fixtures.ts"

type WholeFeature =
	| "refused past the visits"
	| "refused past the states"
	| "a text the pattern holds"
	| "a text it does not hold"
	| "a flat count past the states"

/** What a real pattern's texts reach. */
type RealFeature = Extract<WholeFeature, "a text the pattern holds" | "a text it does not hold">

/** The cold submit budget a text's membership is held to, in user-mode CPU microseconds. */
const budgetMicros = 250_000

/** The user-mode CPU a refusal may take, the bounded construction it stops: about twice the slowest measured. */
const refusalMicros = 2_000_000

/** One MiB in code points: the most a 1 MiB UTF-8 answer holds, one byte for each ASCII code point. */
const mebibyte = 1_048_576

/** The code points the lazy matcher is checked against an admitted pattern over, from the text's start. */
const agreed = 65_536

/** A pattern its whole automaton passes a bound of, and the bound. */
interface Refused {
	readonly kind: "refused"
	readonly label: string
	readonly xsd: string
	readonly limit: "maxStates" | "maxWork"
}

/** An admitted pattern, a text, whether the pattern holds it, and whether its count is past the states. */
interface Admitted {
	readonly kind: "admitted"
	readonly label: string
	readonly xsd: string
	readonly text: string
	readonly held: boolean
	readonly flat: boolean
}

/** XML Schema's space, as plate's word minimum reads it (qti-pie plate/src/words.ts SPACE and INVISIBLE). */
const space = String.raw`\t-\r\p{Z}`
const invisible = "\u{200B}-\u{200D}\u{FEFF}"

/** A word minimum of `least` words, as plate writes it of a plain answer or a rich one (words.ts wordPatternOf). */
const wordMinimum = (least: number, text: "plain" | "rich"): string => {
	const more = `{${least - 1},}`
	return text === "plain"
		? `[${space}\u{FEFF}]*[^${space}\u{FEFF}]+([${space}\u{FEFF}]+[^${space}\u{FEFF}]+)${more}[${space}\u{FEFF}]*`
		: `[${space}${invisible}]*[^${space}${invisible}][^${space}]*([${space}][${space}${invisible}]*[^${space}${invisible}][^${space}]*)${more}[${space}${invisible}]*`
}

/** One MiB of words, 524,288 of them. */
const words = `${Str.repeat(mebibyte / 2 - 1)("w ")}ww`

/** `n` classes each of every code point but one, scattered among the CJK ideographs. */
const negatedClasses = (n: number): string =>
	Arr.join(
		Array.from(
			{ length: n },
			(_, i) => `[^${String.fromCodePoint(0x4e00 + ((i * 7919) % 20_000))}]`
		),
		""
	)

const nestedOptional = (depth: number): string =>
	Arr.reduce(Array.from({ length: depth - 1 }), "a?", (inner) => `(${inner}){0,2}`)

const scattered = Arr.join(
	Arr.makeBy(10_000, (i) => String.fromCodePoint(0x4e00 + ((i * 7919) % 20_000))),
	""
)

const cases: Arr.NonEmptyReadonlyArray<Refused | Admitted> = [
	{
		kind: "refused",
		label: "((\\S+\\s+){1,50}){1,50}",
		xsd: String.raw`((\S+\s+){1,50}){1,50}`,
		limit: "maxWork"
	},
	{
		kind: "refused",
		label: "((a|aa){1,100}){1,100}",
		xsd: "((a|aa){1,100}){1,100}",
		limit: "maxWork"
	},
	{
		kind: "refused",
		label: "((a{1,100}){1,100}){1,100}",
		xsd: "((a{1,100}){1,100}){1,100}",
		limit: "maxWork"
	},
	{ kind: "refused", label: "(a|b)*a(a|b){10}", xsd: "(a|b)*a(a|b){10}", limit: "maxStates" },
	{ kind: "refused", label: "4,000 negated classes", xsd: negatedClasses(4000), limit: "maxWork" },
	{
		kind: "refused",
		label: "(a?){0,2} nested 100 deep",
		xsd: nestedOptional(100),
		limit: "maxWork"
	},
	{
		kind: "refused",
		label: "([a-z]{0,255}){8} beside 10,000 scattered code points",
		xsd: `([a-z]{0,255}){8}[${scattered}]`,
		limit: "maxStates"
	},
	{
		kind: "admitted",
		label: "the word minimum of 50",
		xsd: String.raw`(\S+\s+){49}\S+(\s+\S+)*`,
		text: words,
		held: true,
		flat: false
	},
	{
		kind: "admitted",
		label: "the word minimum of 50, one word",
		xsd: String.raw`(\S+\s+){49}\S+(\s+\S+)*`,
		text: Str.repeat(mebibyte)("w"),
		held: false,
		flat: false
	},
	{
		kind: "admitted",
		label: "plate's rich word minimum of 1,000",
		xsd: wordMinimum(1000, "rich"),
		text: words,
		held: true,
		flat: true
	},
	{
		kind: "admitted",
		label: "plate's plain word minimum of 1,000",
		xsd: wordMinimum(1000, "plain"),
		text: words,
		held: true,
		flat: false
	},
	{
		kind: "admitted",
		label: "plate's rich word minimum of 5,000",
		xsd: wordMinimum(5000, "rich"),
		text: words,
		held: true,
		flat: true
	},
	{
		kind: "admitted",
		label: "plate's plain word minimum of 50,000",
		xsd: wordMinimum(50_000, "plain"),
		text: words,
		held: true,
		flat: true
	},
	{
		kind: "admitted",
		label: "an uncapped word minimum of 5,000 over 4,999 words",
		xsd: String.raw`\s*\S+(\s+\S+){4999,}\s*`,
		text: `${Str.repeat(4998)("w ")}w`,
		held: false,
		flat: true
	},
	{
		kind: "admitted",
		label: "an uncapped word minimum of 5,000",
		xsd: String.raw`\s*\S+(\s+\S+){4999,}\s*`,
		text: words,
		held: true,
		flat: true
	},
	{
		kind: "admitted",
		label: ".{0,2047}, at its cap",
		xsd: ".{0,2047}",
		text: Str.repeat(2047)("a"),
		held: true,
		flat: true
	},
	{
		kind: "admitted",
		label: ".{0,2047}, past it",
		xsd: ".{0,2047}",
		text: Str.repeat(2048)("a"),
		held: false,
		flat: true
	},
	{
		kind: "admitted",
		label: "[\\s\\S]{0,5000} over one MiB",
		xsd: String.raw`[\s\S]{0,5000}`,
		text: Str.repeat(mebibyte)("a"),
		held: false,
		flat: true
	},
	{
		kind: "admitted",
		label: "(a|b)*a(a|b){9}",
		xsd: "(a|b)*a(a|b){9}",
		text: Str.repeat(mebibyte / 2)("ab"),
		held: true,
		flat: false
	}
]

/** The user-mode CPU microseconds `run` takes, and its value. */
const userMicros = <A>(run: () => A): readonly [A, number] => {
	const before = process.cpuUsage()
	const value = run()
	return [value, process.cpuUsage(before).user]
}

/** A pattern's whole automaton is refused past the text analysis's bounds with its measure, and an admitted one, a flat count's at a handful of states, reads one MiB within the cold submit budget, agreeing with the lazy matcher. */
export const aPatternsWholeAutomatonIsRefusedPastTheTextAnalysissBoundsWithItsMeasureAndAnAdmittedOneAFlatCountsAtAHandfulOfStatesReadsOneMibWithinTheColdSubmitBudgetAgreeingWithTheLazyMatcher =
	property.exhaust(
		finite((source) => source.draw(element(cases))),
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
					const [made, micros] = userMicros(() => WholeMatcher.of(nfa))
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
							assert.ok(
								micros <= refusalMicros,
								`${c.label}: refused in ${micros} µs of user-mode CPU, past ${refusalMicros} µs`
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
							const [held, matched] = userMicros(() => matcher.matches(c.text))
							assert.equal(held, c.held, `${c.label}: membership over ${c.text.length} code points`)
							assert.ok(
								matched <= budgetMicros,
								`${c.label}: ${matched} µs of user-mode CPU over ${c.text.length} code points, past the ${budgetMicros} µs budget`
							)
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
					original: '\t\treturn concrete.ok ? concrete : WholeMatcher.#attempt(nfa, "counted")\n',
					replacement: "\t\treturn concrete\n",
					why: "No counted construction: a word minimum of 1,000 words is a subset for each count, past the states, and refused."
				},
				{
					file: "packages/text/src/regex/whole.ts",
					original: '\t\tconst concrete = WholeMatcher.#attempt(nfa, "concrete")\n',
					replacement: '\t\tconst concrete = WholeMatcher.#attempt(nfa, "counted")\n',
					why: "No concrete construction: `(a|b)*a(a|b){9}`, whose counted subsets each class its register past the states, is refused."
				},
				{
					file: "packages/text/src/regex/whole.ts",
					original: "\t\tthis.charge(partitionWork(sets, domain))\n",
					replacement: "",
					why: "The alphabet's partition charged nothing: 4,000 negated classes are cut, quadratic in them, before any bound stops the construction, past the refusal's CPU."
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
