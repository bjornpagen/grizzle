/**
 * What is computed over a copy of a sub-query computed once (lower/shapes/share/keys.ts KeyAnalysis #over) is computed
 * once for the sub-query, every copy's the same set, each node met once (`meet`, its copies added) however many copies
 * reach it: its work is at most the nodes and the copies it meets and the reads of each, where computed afresh for each
 * copy it would be the copies times the nodes over them, quadratic in a share read at each of its copies. The copy
 * groups are read once, when the analysis is made, never per read. The work is counted, never timed
 * (test/support/kernel/calls.ts): the calls of `meet`.
 *
 * The box: a share of 1 to 4 copies, measured at that many, at twice it and at three times it, each copy a posting
 * region read by a region of its own, every such region joined in the root at its id beside one account's tasks, the
 * account a parameter names; the share's key set, every copy's (keysOfAll). Oracle: the specification, `meet` called a
 * fixed number of times for each copy, so its calls are affine in the copies (test/support/growth.ts affine).
 *
 * Features: a share of one copy; a share of four.
 */

import { callCounting } from "@bjornpagen/testing/calls"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { topoOrder } from "#compiler/ir/dag.ts"
import { conservativeMeta } from "#compiler/ir/rel.ts"
import { KeyAnalysis, Lookups, noPagedReads, whole } from "#compiler/lower/shapes/share/keys.ts"
import { affine } from "#test/support/growth.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import { Posting, Q, T, Task } from "#test/support/unit/lower/conservative/fixtures.ts"

type Situation = "a share of one copy" | "a share of four copies"

/** The calls of `meet` the key set of a share of `copies` copies makes, each read by a region the root joins. */
const meetsOf = (copies: number) =>
	Effect.map(
		callCounts(
			Effect.sync(() => {
				const q = new Q()
				const tasks = q.region([
					{
						source: q.base(Task, conservativeMeta),
						bind: { id: "id", account: "account" },
						constants: { account: q.param("account", T.uuid, "compare") }
					}
				])
				const share = Array.from({ length: copies }, () =>
					q.region([
						{
							source: q.base(Posting, conservativeMeta),
							bind: { id: "id", amount: "amount" },
							constants: {}
						}
					])
				)
				const root = q.region([
					{ source: tasks, bind: { id: "x" }, constants: {} },
					...Arr.map(share, (copy, i) => ({
						source: q.region([
							{ source: copy, bind: { id: "x", amount: `amount${i}` }, constants: {} }
						]),
						bind: { x: "x", [`amount${i}`]: `amount${i}` },
						constants: {}
					}))
				])
				const dag = q.build(root).dag
				return new KeyAnalysis(
					topoOrder(dag),
					new Map(Arr.map(dag.roots, (r) => [r, whole] as const)),
					[share],
					() => new Map(),
					new Lookups(() => false),
					noPagedReads
				).keysOfAll(share)
			}),
			{ meet: { file: "packages/engine/src/lower/shapes/share/keys.ts", name: "meet" } }
		),
		([, counts]) => counts.meet
	)

/** The nodes over a share's copies are met once for the share, affine in its copies. */
export const theNodesOverAShareAreMetOnceForItsEveryCopyAffineInItsCopies = property.exhaust(
	finite((s) => s.draw(element([1, 2, 3, 4] as const))),
	{
		needs: { calls: callCounting },
		situations: ["a share of one copy", "a share of four copies"] satisfies ReadonlyArray<
			Reached<Situation>
		>,
		check: (_, c: Case<Situation>) => (copies) =>
			Effect.gen(function* () {
				const meets = new Map<number, number>()
				for (const n of [copies, 2 * copies, 3 * copies]) {
					const met = yield* meetsOf(n)
					meets.set(n, met)
				}
				affine((n) => meets.get(n) ?? Number.NaN, copies, "the nodes met over a share's copies")
				if (copies === 1) {
					c.note("a share of one copy")
				}
				if (copies === 4) {
					c.note("a share of four copies")
				}
			}),
		oracle: {
			kind: "specification",
			name: "meet called a fixed number of times for each copy, affine in the copies"
		},
		box: "every share of one to four copies, at that many, twice it and three times it, each copy read by a region the root joins at its id beside one account's tasks",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original:
					"\t\tfor (const copy of this.#copiesOf.get(node) ?? [node]) {\n\t\t\tthis.#overOf.set(copy, over)\n\t\t}\n",
				replacement: "\t\tthis.#overOf.set(node, over)\n",
				why: "What is over a copy is computed afresh for each copy: a share of c copies, each read by a region the root joins, meets c + 2 nodes for each, c² + 4c in all, at 1, 2 and 3 copies 5, 12 and 21, where met once for the share it is 3c + 2, 5, 8 and 11."
			}
		]
	}
)
