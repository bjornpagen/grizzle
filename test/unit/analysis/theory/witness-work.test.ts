/**
 * A containment's witnesses read its target as the negation it is beside the source's arm (analysis/theory/query.ts
 * witnesses, targetNegation): each target arm once, and every arm of every union it matches once, so the work of a
 * witness is its source alternative and the target's arms unfolded once, never one copy of the target for each choice
 * of a rule at every union it matches. Distributed, a target arm matching k unions of two rules each was 2^k
 * alternatives, each built again for each source alternative: a containment whose source matched a definition of 42
 * alternatives and whose target held 1806 built 42 x 1806 target copies, each with its links and union-find, past the
 * test runner's 60 s CPU watchdog (judge-size.test.ts's containment two levels up, negated; rule-whole.test.ts's probed
 * judges).
 *
 * The box: Node(doc, start, kind); From, every node at its document and start; To, one rule matching k unions, each of
 * two rules reading Node at kinds of its own, at the fact's terms; the containment From in To, judged by its probes;
 * k = 3, 4 and 5, each beside k - 1.
 *
 * Oracle: the specification. The compile installs, and its witnesses' work, the links tied between an instance of an
 * arm and the scope that reads it (tiedLinks calls), at k unions is at most k / (k - 1) times that at k - 1: growth
 * linear in k, each union adding its two arms. The enumeration grew by twice that a union, 2^k target alternatives.
 *
 * Features: three, four and five unions.
 */

import { callCounting } from "@bjornpagen/testing/calls"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { linearInUnions } from "#test/unit/analysis/theory/witness-work.fixtures.ts"

type Feature = "three unions" | "four unions" | "five unions"

const features: ReadonlyArray<Feature> = ["three unions", "four unions", "five unions"]

/**
 * A containment whose target matches k unions compiles with witness work linear in k, where one copy of the target
 * for each choice of a rule at every union was 2^k copies.
 */
export const aContainmentsWitnessesReadItsTargetOnceAsANegationWhateverTheChoicesOfItsUnions =
	property.exhaust(
		finite((s) => s.draw(element([3, 4, 5] as const))),
		{
			box: "Node; From, every node; To, one rule matching k = 3, 4, 5 unions of two rules over Node, each beside k - 1; the containment From in To, probed",
			needs: { calls: callCounting },
			situations: features satisfies ReadonlyArray<Reached<Feature>>,
			check: (_, c: Case<Feature>) => (k) =>
				Effect.gen(function* () {
					c.note(features[k - 3] ?? "five unions")
					yield* linearInUnions(k)
				}),
			oracle: {
				kind: "specification",
				name: "the target read once as a negation: links tied at most k / (k - 1) times those at k - 1 unions"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/analysis/theory/query.ts",
					original:
						'\t\tcase "contained":\n\t\t\treturn breakingWitnesses(\n\t\t\t\trule.from.arms,\n\t\t\t\t(from) => [targetNegation(from.terms, rule.to.arms, from.scope)],\n\t\t\t\tscopes\n\t\t\t)\n',
					replacement:
						'\t\tcase "contained":\n\t\t\treturn mapNonEmpty(armsAt(rule.from.arms, scopes), (from) => {\n\t\t\t\tconst b = new WitnessBuilder(scopes)\n\t\t\t\tb.equate(from.alt.equal)\n\t\t\t\tconst target = armsAt(rule.to.arms, scopes).map((t) => {\n\t\t\t\t\tb.equate(t.alt.equal)\n\t\t\t\t\tb.equate(tiedLinks(from.scope, t.scope, termTies(from.terms, t.terms)))\n\t\t\t\t\treturn {\n\t\t\t\t\t\tpresent: readOccurrences(b, alternativeReads(t.alt, "negative", scopes)),\n\t\t\t\t\t\tabsent: readOccurrences(b, alternativeReads(t.alt, "positive", scopes)),\n\t\t\t\t\t\tgrouped: groupedAt(b, t.alt)\n\t\t\t\t\t}\n\t\t\t\t})\n\t\t\t\tconst grouped = target.flatMap((t) => t.grouped)\n\t\t\t\treturn b.built({\n\t\t\t\t\trows: matched(b, from.alt.matches),\n\t\t\t\t\tpresent: [\n\t\t\t\t\t\t...target.flatMap((t) => t.present),\n\t\t\t\t\t\t...grouped,\n\t\t\t\t\t\t...readOccurrences(b, alternativeNegated(from.alt, "positive", scopes)),\n\t\t\t\t\t\t...groupedAt(b, from.alt)\n\t\t\t\t\t],\n\t\t\t\t\tabsent: [\n\t\t\t\t\t\t...readOccurrences(b, alternativeReads(from.alt, "negative", scopes)),\n\t\t\t\t\t\t...groupedAt(b, from.alt),\n\t\t\t\t\t\t...target.flatMap((t) => t.absent),\n\t\t\t\t\t\t...grouped\n\t\t\t\t\t]\n\t\t\t\t})\n\t\t\t})\n',
					why: "The target built once for each of its alternatives, one choice of a rule at every union it matches, beside each source alternative: 2^k copies, each tying its arms again, twice the links a union, past the bound at three unions."
				}
			]
		}
	)
