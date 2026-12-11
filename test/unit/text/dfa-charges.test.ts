/**
 * The text analysis's construction of a pattern's minimal DFA (packages/text/src/regex/dfa.ts minimalDfa) is charged
 * every stage it runs against its bound on work (limits.ts regexDfaMaxWork), before the stage runs: the alphabet's
 * partition (partition.ts partitionWork), each state's row of atoms, and the canonical form's walk over every segment
 * for each state. So a pattern whose stages would cost past the bound is refused at the stage, within the bounded work,
 * where N-NUMBERS (2026-12-10) measured each run unbounded:
 *
 * - 4,000 classes each of every code point but one (16 KB): the partition took 2.0 s before the construction began.
 * - an alternation of 3,000 two-character words of distinct ideographs: a row of 6,000 atoms for each state, 2,048 of
 *   them (49 MB) before the bound on states stopped it.
 * - `([a-z]{0,255}){8}` beside a class of 10,000 scattered code points: 2,042 states over 20,000 segments, whose
 *   canonical form took 10.1 s and 870 MB of an admitted pattern.
 *
 * Each is refused past maxWork at its own stage, which the states it had built when the bound stopped it name, a count
 * no load moves: the partition before any state, the rows at the 347th state, the canonical form after the
 * construction's 2,043 states. A stage run uncharged is refused at another stage, or at the bound on states, or
 * admitted. What the bounded work costs in time is bench/dfa's to measure (`pnpm bench dfa`), never a run of this test's:
 * user-mode CPU grows with what contends for the caches, about 3.6 times at the shared host's load (the testing
 * library's cpu.ts), and a timed refusal failed under it.
 *
 * Oracle: the specification (the bound and what each stage costs).
 */

import { minimalDfa } from "@bjornpagen/grizzle-text/regex/dfa"
import { regexDfaLimits } from "@bjornpagen/grizzle-text/regex/limits"
import { buildNfa } from "@bjornpagen/grizzle-text/regex/nfa"
import { xsdPattern } from "@bjornpagen/grizzle-text/regex/xsd"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { succeeded } from "#test/support/assert.ts"

type ChargeFeature = "the partition" | "the rows" | "the canonical form"

/** The `i`th of 20,000 CJK ideographs, scattered. */
const ideograph = (i: number): string => String.fromCodePoint(0x4e00 + ((i * 7919) % 20_000))

/**
 * Each pattern, the stage its charge passes the bound at, and the states the construction had built there: none before
 * the partition, the rows' at the state whose row passes it, every state before the canonical form.
 */
const cases: Arr.NonEmptyReadonlyArray<{
	readonly stage: ChargeFeature
	readonly xsd: string
	readonly states: number
}> = [
	{
		stage: "the partition",
		xsd: Arr.join(
			Arr.makeBy(4000, (i) => `[^${ideograph(i)}]`),
			""
		),
		states: 0
	},
	{
		stage: "the rows",
		xsd: Arr.join(
			Arr.makeBy(3000, (i) => `${ideograph(2 * i)}${ideograph(2 * i + 1)}`),
			"|"
		),
		states: 347
	},
	{
		stage: "the canonical form",
		xsd: `([a-z]{0,255}){8}[${Arr.join(Arr.makeBy(10_000, ideograph), "")}]`,
		states: 2043
	}
]

/** Every stage of a pattern's minimal DFA is charged to the bound on work before it runs, so a stage past it is refused within the bounded work. */
export const everyStageOfAPatternsMinimalDfaIsChargedToTheBoundOnWorkBeforeItRunsSoAStagePastItIsRefusedWithinTheBoundedWork =
	property.exhaust(
		finite((source) => source.draw(element(cases))),
		{
			needs: {},
			situations: ["the partition", "the rows", "the canonical form"] satisfies ReadonlyArray<
				Reached<ChargeFeature>
			>,
			check: (_, k: Case<ChargeFeature>) => (c) =>
				Effect.sync(() => {
					const nfa = buildNfa(succeeded(xsdPattern(c.xsd), c.stage))
					const outcome = minimalDfa(nfa, regexDfaLimits)
					assert.equal(outcome.kind, "bounded", `${c.stage}: refused`)
					assert.ok(
						outcome.kind === "bounded" && outcome.limit === "maxWork",
						`${c.stage}: past the work`
					)
					assert.equal(
						outcome.spent.states,
						c.states,
						`${c.stage}: refused at its stage, after the states built before it`
					)
					k.note(c.stage)
				}),
			oracle: {
				kind: "specification",
				name: "the bound on work and what each stage of the construction costs"
			},
			box: "one pattern whose partition, one whose rows and one whose canonical form passes the bound",
			kept: [],
			kills: [
				{
					file: "packages/text/src/regex/dfa.ts",
					original: "\tconst cut = alphabetWork(nfa)\n",
					replacement: "\tconst cut = 0\n",
					why: "The partition uncharged: 4,000 negated classes are cut, quadratic in them, and the bound stops the construction at a later stage, past states it never builds charged."
				},
				{
					file: "packages/text/src/regex/dfa.ts",
					original: "\t\twork += atomCount\n",
					replacement: "",
					why: "The rows uncharged: 3,000 words of distinct ideographs stop at the bound on states, a row of 6,000 atoms allocated for each, not on work."
				},
				{
					file: "packages/text/src/regex/dfa.ts",
					original:
						"\t\t\tconst spent = { states, work: work + canonicalWork(construction.dfa) }\n",
					replacement: "\t\t\tconst spent = { states, work }\n",
					why: "The canonical form uncharged: `([a-z]{0,255}){8}` beside 10,000 scattered code points is admitted after its walk of every segment for every state."
				}
			]
		}
	)
