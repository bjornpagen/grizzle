import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { steeredAt } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { unplaced } from "#compiler/analysis/physical/analyze.ts"
import { observedNodes } from "#compiler/analysis/physical/consumers.ts"
import { genCatalog } from "#test/support/evidence.ts"
import { physical } from "#test/support/unit/analysis/physical/support.ts"
import {
	endsAim,
	type EndsFeature,
	endsSpace,
	pathEnds
} from "#test/unit/analysis/physical/consumers.fixtures.ts"

const situations = ["an end that observes", "an end that ignores"] as const satisfies ReadonlyArray<
	Reached<EndsFeature>
>

/**
 * The observed nodes are those an observation path's last step observes.
 *
 * @limitKind derived
 * @owner test/unit/analysis/physical/consumers.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 50, a quarter of 200, what its suite stated before it became a property
 *   (test/unit/analysis/physical/consumers.test.ts:53 at 8cad5bce); steered, one case per situation: its space is aimed
 *   (consumers.fixtures.ts endsAim), each steered case reaching the situation its turn aims at by construction, and the
 *   runner's turns aim a window's cases at distinct pending situations (the toolchain's features.ts Turns), so no
 *   situation is pending after as many steered cases as there are situations
 */
export const theObservedNodesAreThoseAnObservationPathsLastStepObserves = property.explore(
	steeredAt(endsSpace, {
		"an end that observes": endsAim("an end that observes"),
		"an end that ignores": endsAim("an end that ignores")
	}),
	{
		needs: {},
		budget: { floor: 50, steered: situations.length },
		situations,
		check: (_, c: Case<EndsFeature>) => (q) =>
			Effect.sync(() => {
				const analysis = physical(q.query.dag, {
					context: "snapshot",
					catalog: genCatalog(q.schema),
					realization: unplaced,
					roots: "result"
				})
				const observed = observedNodes(analysis.order, analysis.edges)
				for (const node of analysis.order) {
					const ends = pathEnds(node, analysis.edges)
					assert.equal(
						observed.has(node),
						Arr.some(ends, (e) => e.sensitivity === "observes"),
						`whether ${node.id} is observed`
					)
					for (const e of ends) {
						c.note(e.sensitivity === "observes" ? "an end that observes" : "an end that ignores")
					}
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "every observation path of each node enumerated by brute force"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/physical/consumers.ts",
				original:
					'\t\t\t(into.get(node) ?? []).some(\n\t\t\t\t(e) =>\n\t\t\t\t\te.sensitivity === "observes" ||\n\t\t\t\t\t(e.sensitivity === "preserves" && observed.has(e.consumer.node))\n\t\t\t)',
				replacement: '\t\t\t(into.get(node) ?? []).some((e) => e.sensitivity === "observes")',
				why: "A node is observed only by an edge into it that observes, never through a preserving edge (analysis/physical/consumers.ts observedNodes); the property fails."
			}
		]
	}
)
