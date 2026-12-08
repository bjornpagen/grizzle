/**
 * The binding's work, counted and never timed: what it asks of a conjunct, the qualifiers of its column references,
 * those no sublink of it binds itself, whether it holds a sublink or a VOLATILE call (sql/bind.ts ExprFacts), it reads off
 * one walk of the conjunct, made at its first question and kept by it (walkedFacts), whatever level, candidate alias or
 * join step asks again; and a Transform is made for a rewrite alone, each level's renamer once (Binder renamer). The
 * bound: one walk an expression, so a level of n entries and about 3n conjuncts, each asked of every alias the binding
 * weighs, walks O(n) times, where a walk a question walked each conjunct again at every alias, O(n²), through a Transform
 * of its own: the page_keys draft's 88 bound statements made 150,600 Transforms, 1,700 a statement, now 75,000, and its
 * draft spent 11.2 s of user CPU warm, now 8.0 s. A read of a chain is offered none of the comparisons its level's
 * order implies past the read before it, a term bound before its scan ending each path of the order (sql/bind.ts
 * orderingOf `implied`); offered one with every earlier read's b, a walk each, the level's walks were 32, 81 and 134 at
 * 2, 4 and 6 entries, the second increment past the first.
 *
 * Property: over levels of 2, 4 and 6 reads of T, each joined to the one before by an equality and a comparison and each
 * bounded by a parameter (bind-work.fixtures.ts levelOf), the binding's fact walks and its Transforms each grow no faster
 * than linearly in the entries (test/support/growth.ts incrementsDoNotGrow), V8's call counts of the two
 * (test/support/kernel/calls.ts). Oracle: the specification, the linear law. The box is exhausted: one size, read at
 * three.
 */
import { defined } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { incrementsDoNotGrow } from "#test/support/growth.ts"
import { bindingWork, siteNames } from "#test/unit/sql/bind-work.fixtures.ts"

/** What the property reaches: its one level, at three sizes. */
const features = ["a level of joined, bounded reads at three sizes"] as const
type Feature = (typeof features)[number]

/** The binding walks each conjunct once and makes a Transform for a rewrite alone, its work linear in a level's size. */
export const theBindingWalksEachConjunctOnceAndItsWorkGrowsLinearly = property.exhaust(
	finite(() => 1),
	{
		needs: { calls: callCounting },
		situations: features satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (half) =>
			Effect.gen(function* () {
				const measured = new Map<number, Readonly<Record<(typeof siteNames)[number], number>>>()
				for (const n of [2 * half, 4 * half, 6 * half]) {
					const counts = yield* bindingWork(n)
					measured.set(n, counts)
				}
				for (const site of siteNames) {
					incrementsDoNotGrow(
						(n) => defined(measured.get(n), `the counts at ${n}`)[site],
						half,
						`the binding's ${site} over a level of 2, 4 and 6 entries`
					)
				}
				c.note("a level of joined, bounded reads at three sizes")
			}),
		oracle: {
			kind: "specification",
			name: "the linear law: each count's second increment over the entries at most its first"
		},
		box: "a level of joined, bounded reads of T at 2, 4 and 6 entries",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"const exprFacts = (e: Expr): ExprFacts => factsOf.getOrInsertComputed(e, walkedFacts)\n",
				replacement: "const exprFacts = (e: Expr): ExprFacts => walkedFacts(e)\n",
				why: "Each question walks its conjunct again: every conjunct is walked at every alias the binding weighs it at, so a level's walks grow with its entries times its conjuncts, the second increment past the first."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\t\tif (typed(e.to) !== undefined && !ends(e.to)) {\n",
				replacement: "\t\t\t\t\tif (typed(e.to) !== undefined) {\n",
				why: "A term bound before a read's scan ends no path of its level's order (sql/bind.ts orderingOf `implied`): each read of the chain is offered a comparison of its b with every earlier read's, each walked as a range of its key, the level's offered comparisons the square of its entries, the second increment past the first."
			}
		]
	}
)
