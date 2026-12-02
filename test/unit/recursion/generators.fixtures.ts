/** What the properties of generators.test.ts read: its spaces, models and helpers. */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { defined } from "@bjornpagen/testing/assert"
import { aimed, type Aimed, type GenValue, map } from "@bjornpagen/testing/gen"
import type { Need } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { fixtureNeedBudget } from "#test/support/budgets.ts"
import {
	defaultRecursiveLimits,
	edgePairs,
	type GenGraph,
	type RecursiveLimits,
	recursiveCaseSketchGen,
	type RecursionForm
} from "#test/support/oracle/gen/recursive.ts"

/** A graph's edges as pairs, without its self-loops. */
export const pairsOf = (graph: GenGraph) => Arr.filter(edgePairs(graph), ([a, b]) => a !== b)

/**
 * The bag search's cases: every graph, form and direction, without the second relation, blocking or a step filter, and
 * one consumer, so a recursion's termination is its edges' alone.
 */
const limits: RecursiveLimits = {
	...defaultRecursiveLimits,
	graph: { ...defaultRecursiveLimits.graph, second: false, blocked: false },
	viaSecond: false,
	stepFilters: ["none"],
	blockings: ["none"],
	consumers: ["state"]
}

/** Whether the edges hold a cycle: a depth-first search that meets a vertex on its current path. */
export const cyclic = (pairs: ReadonlyArray<readonly [number, number]>, n: number): boolean => {
	const next = Arr.map(indices(n), (v) =>
		Arr.map(
			Arr.filter(pairs, ([a]) => a === v),
			([, b]) => b
		)
	)
	/** 0 unvisited, 1 on the current path, 2 done. */
	const state: Array<number> = Array.from({ length: n }, () => 0)
	const visit = (v: number): boolean => {
		state[v] = 1
		for (const w of defined(next[v])) {
			if (state[w] === 1) {
				return true
			}
			if (state[w] === 0 && visit(w)) {
				return true
			}
		}
		state[v] = 2
		return false
	}
	return Arr.some([...indices(n)], (v) => state[v] === 0 && visit(v))
}

/** A recursion's form and direction, and whether its derivations stay finite without deduplication. */
export type BagFeature =
	`${"reach" | "walks" | "pairs"} ${"forward" | "reverse" | "both"} ${"terminates" | "loops"}`

/** What the search built once before its cases (plain), now once per worker: every case on it reads them. */
export const plainNeed = {
	key: "test/unit/recursion/generators.fixtures.ts plainNeed",
	budget: fixtureNeedBudget,
	runNeeds: [],
	open: Effect.sync(() => {
		const plain = { loops: false, parallel: "never" as const, edges: "set" as const }
		return Effect.succeed(plain)
	})
} as const satisfies Need<unknown>

/** The bag search's situations: a form, a direction and whether its derivations stay finite without deduplication. */
export const bagSituations = [
	"reach forward terminates",
	"reach forward loops",
	"reach reverse loops",
	"reach both loops",
	"walks both terminates",
	"pairs forward terminates",
	"pairs forward loops"
] as const satisfies ReadonlyArray<BagFeature>

/** A case of the bag search: a recursive case's sketch, and the limits it is resolved under. */
export interface BagCase {
	readonly sketch: GenValue<typeof recursiveCaseSketchGen>
	readonly limits: RecursiveLimits
}

/**
 * The bag search's limits narrowed to one form and direction over one graph shape, without self-loops beyond the
 * shape's own: a chain is acyclic, so a traversal of it in one direction terminates, and in both directions runs each
 * edge back and forth, a cycle; a dense cycle is a cycle in either direction.
 */
const narrowed = (
	form: RecursionForm,
	direction: "forward" | "reverse" | "both",
	shape: "chain" | "denseCycle"
): RecursiveLimits => ({
	...limits,
	graph: { ...limits.graph, shapes: [shape], loops: false },
	forms: [form],
	directions: [direction]
})

/** Each situation's limits: a form and direction over a graph whose traversal terminates or loops as it names. */
const bagLimitsOf: { readonly [S in (typeof bagSituations)[number]]: RecursiveLimits } = {
	"reach forward terminates": narrowed("reach", "forward", "chain"),
	"reach forward loops": narrowed("reach", "forward", "denseCycle"),
	"reach reverse loops": narrowed("reach", "reverse", "denseCycle"),
	"reach both loops": narrowed("reach", "both", "chain"),
	"walks both terminates": narrowed("walks", "both", "chain"),
	"pairs forward terminates": narrowed("pairs", "forward", "chain"),
	"pairs forward loops": narrowed("pairs", "forward", "denseCycle")
}

/**
 * The bag search's space: sketches resolved under its limits, and a steered case whose turn aims at a pending situation
 * resolved under the limits that reach it (bagLimitsOf), so the steered phase reaches every situation in at most as
 * many cases as there are.
 */
export const bagSpace: Aimed<BagCase, BagFeature> = aimed(
	map(recursiveCaseSketchGen, (sketch): BagCase => ({ sketch, limits })),
	{
		"reach forward terminates": map(recursiveCaseSketchGen, (sketch): BagCase => ({
			sketch,
			limits: bagLimitsOf["reach forward terminates"]
		})),
		"reach forward loops": map(recursiveCaseSketchGen, (sketch): BagCase => ({
			sketch,
			limits: bagLimitsOf["reach forward loops"]
		})),
		"reach reverse loops": map(recursiveCaseSketchGen, (sketch): BagCase => ({
			sketch,
			limits: bagLimitsOf["reach reverse loops"]
		})),
		"reach both loops": map(recursiveCaseSketchGen, (sketch): BagCase => ({
			sketch,
			limits: bagLimitsOf["reach both loops"]
		})),
		"walks both terminates": map(recursiveCaseSketchGen, (sketch): BagCase => ({
			sketch,
			limits: bagLimitsOf["walks both terminates"]
		})),
		"pairs forward terminates": map(recursiveCaseSketchGen, (sketch): BagCase => ({
			sketch,
			limits: bagLimitsOf["pairs forward terminates"]
		})),
		"pairs forward loops": map(recursiveCaseSketchGen, (sketch): BagCase => ({
			sketch,
			limits: bagLimitsOf["pairs forward loops"]
		}))
	}
)
