/**
 * A key set read past the nodes that hold its share (lower/shapes/share/keys.ts keysPast) follows each read's columns
 * down through the inputs that hold its rows at them (columnsWithin), each node at each list of columns once however
 * many paths reach it (`stops`, by node and columns): a region that reads the region below it twice reaches it by two
 * paths, a nest of d such regions the innermost by 2^d, and a walk that followed every path afresh would take
 * exponentially many steps in a DAG of linearly many nodes. The work is counted, never timed (test/support/kernel/calls.ts):
 * the calls of `stops`.
 *
 * The box: a nest of 1 to 4 regions, measured at that depth, at twice it and at three times it, each region one
 * Posting at its first variable beside two reads of the region below it at the same variable, the innermost the Posting
 * alone; the key set read at the outermost region's first variable, every region read past. Oracle: the specification,
 * `stops` called a fixed number of times for each region, so its calls are affine in the depth (test/support/growth.ts
 * affine).
 *
 * Features: a nest of one region; a nest of four.
 */

import { callCounting } from "@bjornpagen/testing/calls"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { conservativeMeta, type RelNode } from "#compiler/ir/rel.ts"
import { type Keys, keysPast } from "#compiler/lower/shapes/share/keys.ts"
import { affine } from "#test/support/growth.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import { Posting, Q } from "#test/support/unit/lower/conservative/fixtures.ts"

type Situation = "a nest of one region" | "a nest of four regions"

/**
 * A nest of `depth` regions, each a Posting at its first variable, x<n>, beside two reads of the region below it, one
 * node the DAG shares, each at that region's first variable bound to x<n>: the innermost, x<depth>'s, the Posting alone.
 */
const nestOf = (depth: number): RelNode => {
	const q = new Q()
	const level = (at: number): RelNode => {
		const posting = {
			source: q.base(Posting, conservativeMeta),
			bind: { id: `x${at}` },
			constants: {}
		}
		if (at === depth) {
			return q.region([posting])
		}
		const below = level(at + 1)
		const read = { source: below, bind: { [`x${at + 1}`]: `x${at}` }, constants: {} }
		return q.region([posting, read, read])
	}
	return level(0)
}

/** The key set that reads `top` at its first variable: one source, `top` its one seed. */
const keysOver = (top: RelNode): Keys => ({
	kind: "keys",
	columns: [statedFieldName("x0")],
	sources: [
		{
			seeds: [
				{
					kind: "read",
					node: top,
					bindings: [{ column: statedFieldName("x0"), slot: "x" }],
					constants: []
				}
			],
			steps: [],
			fixed: [],
			keys: [{ column: statedFieldName("x0"), slot: "x" }]
		}
	]
})

/** The calls of `stops` the key set over a nest of `depth` regions makes, read past every region. */
const walkOf = (depth: number) =>
	Effect.map(
		callCounts(
			Effect.sync(() => keysPast(keysOver(nestOf(depth)), (node) => node.kind === "MatchRegion")),
			{ stops: { file: "packages/engine/src/lower/shapes/share/keys.ts", name: "stops" } }
		),
		([, counts]) => counts.stops
	)

/** A key set read past a nest of regions takes steps affine in the nest's depth, each region followed once. */
export const aKeySetReadPastANestOfRegionsFollowsEachRegionOnceAffineInItsDepth = property.exhaust(
	finite((s) => s.draw(element([1, 2, 3, 4] as const))),
	{
		needs: { calls: callCounting },
		situations: ["a nest of one region", "a nest of four regions"] satisfies ReadonlyArray<
			Reached<Situation>
		>,
		check: (_, c: Case<Situation>) => (depth) =>
			Effect.gen(function* () {
				const steps = new Map<number, number>()
				for (const d of [depth, 2 * depth, 3 * depth]) {
					const walked = yield* walkOf(d)
					steps.set(d, walked)
				}
				affine(
					(d) => steps.get(d) ?? Number.NaN,
					depth,
					"the steps of a key set read past a nest of regions"
				)
				if (depth === 1) {
					c.note("a nest of one region")
				}
				if (depth === 4) {
					c.note("a nest of four regions")
				}
			}),
		oracle: {
			kind: "specification",
			name: "stops called a fixed number of times for each region, affine in the depth"
		},
		box: "every nest of one to four regions, at its depth, twice it and three times it, each region a Posting beside two reads of the region below it at its first variable",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: "\t\tseen.set(key, found)\n",
				replacement: "",
				why: "Each node is followed again at each path that reaches it, as before the memo: a nest of d regions reaches its innermost by 2^d paths, and the steps at depths 1, 2 and 3 are 6, 14 and 30, 2^(d+2) - 2, where followed once they are 5, 8 and 11, 3d + 2."
			}
		]
	}
)
