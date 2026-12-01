/** What the properties of consumers.test.ts read: its spaces, models and helpers. */

import type { Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Record as Rec } from "effect"
import { type ConsumerEdge } from "#compiler/analysis/physical/consumers.ts"
import type { RelNode } from "#compiler/ir/rel.ts"
import { defaultGenConfig, type QueryCase, queryCaseGen } from "#test/support/oracle/gen/case.ts"
import { defaultQueryConfig } from "#test/support/oracle/gen/query.ts"

/** The last steps of every observation path from `node`, by brute force over the paths. */
export const pathEnds = (
	node: RelNode,
	edges: ReadonlyArray<ConsumerEdge>
): ReadonlyArray<ConsumerEdge> => {
	const into = (at: RelNode) => Arr.filter(edges, (e) => e.input === at)
	const ends: Array<ConsumerEdge> = []
	const walk = (at: RelNode): void => {
		const out = into(at)
		for (const e of out) {
			if (e.sensitivity !== "preserves") {
				ends.push(e)
			} else if (into(e.consumer.node).length === 0) {
				ends.push(e)
			} else {
				walk(e.consumer.node)
			}
		}
	}
	walk(node)
	return ends
}

export type EndsFeature = "an end that observes" | "an end that ignores"

/** The property's space: the generator's own population. */
export const endsSpace: Gen<QueryCase> = queryCaseGen(defaultGenConfig)

/**
 * Queries whose one operator is an intersection of two leaf regions under a plain root, no swarm thinning it: each
 * side's edge into the intersection ignores its repeats, an end of its path.
 */
const intersections: Gen<QueryCase> = queryCaseGen({
	...defaultGenConfig,
	swarm: false,
	query: {
		...defaultQueryConfig,
		maxDepth: 1,
		weights: { ...Rec.map(defaultQueryConfig.weights, () => 0), intersect: 1 },
		roots: { plain: 1, attach: 0, hetero: 0 }
	}
})

/**
 * A case aimed at a feature by construction: any query for an end that observes, since a query's result observes its
 * every root; an intersection for one that ignores.
 */
export const endsAim = (feature: EndsFeature): Gen<QueryCase> => {
	switch (feature) {
		case "an end that observes":
			return endsSpace
		case "an end that ignores":
			return intersections
	}
}
