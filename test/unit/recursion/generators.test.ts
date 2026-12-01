/**
 * The graph-shaped recursive generators themselves (test/support/oracle/gen/recursive.ts), whose features every
 * recursion suite's coverage rests on. Host only: these checks need no database.
 *
 * - Each graph shape is the shape it names: a chain is the path 0 -> 1 -> ... -> n-1, a tree n-1 edges into distinct
 *   vertices with no cycle, a diamond holds its four edges and no cycle, a self-loop graph a loop, a dense cycle every
 *   edge i -> i+1 around and a cycle, and parallel edges each an edge of its own id beside its repeats.
 * - terminatesAsBag holds exactly when every recursion's derivations stay finite without deduplication: a walk, or a
 *   traversal of edges with no cycle in the direction it runs.
 *
 * Oracle: each shape's definition as a checker, and a cycle search over the traversed edges (a second implementation).
 * Features: each form, direction and termination the bag search must reach.
 */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { assert, containsEqual, like, matchers } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	defaultRecursiveLimits,
	edgePairs,
	graphSketchGen,
	isAcyclic,
	resolveGraph,
	resolveRecursiveCase
} from "#test/support/oracle/gen/recursive.ts"
import {
	type BagFeature,
	bagSituations,
	bagSpace,
	cyclic,
	pairsOf,
	plainNeed
} from "#test/unit/recursion/generators.fixtures.ts"

/** The graph-shape property requires no situation: every case checks every shape it names. */
const graphSituations = [] as const satisfies ReadonlyArray<Reached<never>>

/**
 * Graph-shaped recursive generators build each graph shape as named.
 *
 * @limitKind derived
 * @owner test/unit/recursion/generators.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 150, a quarter of 600, what its suite stated before it became a property
 *   (test/unit/recursion/generators.test.ts:39 at 8cad5bce); steered, one case per situation, and it requires none, so
 *   its steered phase runs no case
 */
export const graphShapedRecursiveGeneratorsBuildEachGraphShapeAsNamed = property.explore(
	graphSketchGen,
	{
		needs: { plainNeed },
		budget: { floor: 150, steered: graphSituations.length },
		situations: graphSituations,
		check:
			({ plainNeed }) =>
			(sketch) =>
				Effect.gen(function* () {
					const plain = yield* plainNeed
					return yield* Effect.sync(() => {
						const chain = resolveGraph(sketch, {
							...defaultRecursiveLimits.graph,
							...plain,
							shapes: ["chain"]
						})
						assert.deepEqual(
							edgePairs(chain),
							Arr.map(indices(chain.n - 1), (i) => [i, i + 1])
						)
						const tree = resolveGraph(sketch, {
							...defaultRecursiveLimits.graph,
							...plain,
							shapes: ["tree"]
						})
						assert.equal(pairsOf(tree).length, tree.n - 1)
						assert.equal(new Set(Arr.map(pairsOf(tree), ([, b]) => b)).size, tree.n - 1)
						assert.equal(isAcyclic(edgePairs(tree), tree.n), true)
						const diamond = resolveGraph(sketch, {
							...defaultRecursiveLimits.graph,
							...plain,
							shapes: ["diamond"],
							minVertices: 4
						})
						like(
							edgePairs(diamond),
							matchers.arrayContaining([
								[0, 1],
								[0, 2],
								[1, 3],
								[2, 3]
							])
						)
						assert.equal(isAcyclic(edgePairs(diamond), diamond.n), true)
						const loop = resolveGraph(sketch, {
							...defaultRecursiveLimits.graph,
							...plain,
							shapes: ["selfLoop"]
						})
						assert.equal(
							Arr.some(edgePairs(loop), ([a, b]) => a === b),
							true
						)
						const dense = resolveGraph(sketch, {
							...defaultRecursiveLimits.graph,
							...plain,
							shapes: ["denseCycle"]
						})
						for (let i = 0; i < dense.n; i++) {
							containsEqual(edgePairs(dense), [i, (i + 1) % dense.n])
						}
						assert.equal(isAcyclic(edgePairs(dense), dense.n), false)
						const parallel = resolveGraph(sketch, {
							...defaultRecursiveLimits.graph,
							parallel: "always"
						})
						assert.equal(parallel.keyed, true)
						assert.ok(parallel.edges.length > edgePairs(parallel).length)
						assert.equal(new Set(Arr.map(parallel.edges, (e) => e.id)).size, parallel.edges.length)
					})
				}),
		oracle: { kind: "specification", name: "each graph shape's definition" },
		kept: [],
		kills: [
			{
				file: "packages/text/src/base/array.ts",
				original: "\t\tout.push(i)",
				replacement: "\t\t{}",
				why: "Operator mutant (statement) at packages/engine/src/core/array.ts:26 in indices: `out.push(i)` becomes `{}`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	}
)

/**
 * Graph-shaped recursive generators mark the cases whose recursions terminate without feedback deduplication.
 *
 * @limitKind derived
 * @owner test/unit/recursion/generators.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 75, a quarter of 300, what its suite stated before it became a property
 *   (test/unit/recursion/generators.test.ts:126 at 8cad5bce); steered, one case per situation: each steered case
 *   reaches the situation its turn aims at by construction (generators.fixtures.ts bagSpace, a case resolved under its
 *   situation's form, direction and graph shape, bagLimitsOf), and the runner's turns aim a window's cases at distinct
 *   pending situations (the toolchain's features.ts Turns), so no situation is pending after as many steered cases as
 *   there are situations
 */
export const graphShapedRecursiveGeneratorsMarkTheCasesWhoseRecursionsTerminateWithoutFeedbackDeduplication =
	property.explore(bagSpace, {
		needs: {},
		budget: { floor: 75, steered: bagSituations.length },
		situations: bagSituations,
		check: (_, n: Case<BagFeature>) => (bag) =>
			Effect.gen(function* () {
				const c = resolveRecursiveCase(bag.sketch, bag.limits, "unmutated")
				return yield* Effect.sync(() => {
					const forward = edgePairs(c.graph)
					const traversed =
						c.parts.direction === "forward"
							? forward
							: c.parts.direction === "reverse"
								? Arr.map(forward, ([a, b]) => [b, a] as const)
								: [...forward, ...Arr.map(forward, ([a, b]) => [b, a] as const)]
					const terminates = c.parts.form === "walks" || !cyclic(traversed, c.graph.n)
					n.note(`${c.parts.form} ${c.parts.direction} ${terminates ? "terminates" : "loops"}`)
					assert.equal(c.terminatesAsBag, terminates, c.label)
				})
			}),
		oracle: {
			kind: "second-implementation",
			name: "a cycle search over the edges each recursion traverses"
		},
		kept: [],
		kills: [
			{
				file: "packages/text/src/base/array.ts",
				original: "\ta === b || (a.length === b.length && a.every((x, i) => x === b[i]))",
				replacement: "\ta === b || (a.length !== b.length && a.every((x, i) => x === b[i]))",
				why: "Operator mutant (comparison) at packages/engine/src/core/array.ts:16 in sameOrder: `===` becomes `!==`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	})
