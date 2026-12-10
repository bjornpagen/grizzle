/**
 * A region's chain (lower/optimize/cte-policy chainSteps) is searched in time linear in the region: each step asks how
 * each pending occurrence is bound (`boundOf`) only where the step bound a class of a variable it binds, and a source
 * that is itself a region is chained, at each set of columns it is read at, once (`keyPrefixLength`, by node and
 * columns). The search asked every pending occurrence at every step, k(k+1)/2 asks over k occurrences, and chained a
 * region source again at each read of it, exponential in how deep regions nest: 490 ms of the 1.47 s of CPU metis's
 * suite definition ForwardBranchRule, regions nested in regions, took to lower (grizzle 0a6e28ed; 25 ms after). The
 * work is counted, never timed (test/support/kernel/calls.ts): the calls of boundOf.
 *
 * The box: a chain of 2 to 8 occurrences of Posting, each after the first bound at its key, its id, to the account of
 * the one before it, started at the first's id; and a nest of 1 to 5 regions, each two such Postings beside two reads of
 * the region below it at its first variable, started at the first Posting's id. Oracle: the specification, a bound counted
 * off the box: over a chain, boundOf asked at most once per occurrence and once per variable it binds; over a nest, each
 * level adds at most the asks of one level.
 *
 * Features: a chain of two steps and of eight; a nest of one region and of five.
 */

import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { conservativeMeta, type NodeOf, type RelNode } from "#compiler/ir/rel.ts"
import { chainSteps } from "#compiler/lower/optimize/cte-policy/index.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import { Posting, Q } from "#test/support/unit/lower/conservative/fixtures.ts"

type Situation =
	| "a chain of two steps"
	| "a chain of eight steps"
	| "a nest of one region"
	| "a nest of five regions"

const policy = "packages/engine/src/lower/optimize/cte-policy/index.ts"

/** The region `root` names, as its builder made it. */
const regionAt = (root: RelNode): NodeOf<"MatchRegion"> => {
	if (root.kind !== "MatchRegion") {
		throw new Error("the box's root is a region")
	}
	return root
}

/**
 * A region of `steps` occurrences of Posting, each after the first bound at its key, its id, to the account of the one
 * before it: v0 is the first's id, v<n+1> the n-th's account and the next one's id.
 */
const chainOf = (steps: number): NodeOf<"MatchRegion"> => {
	const q = new Q()
	return regionAt(
		q.region(
			Array.from({ length: steps }, (_, at) => ({
				source: q.base(Posting, conservativeMeta),
				bind: { id: `v${at}`, account: `v${at + 1}` },
				constants: {}
			}))
		)
	)
}

/**
 * A nest of `depth` regions, each two occurrences of Posting chained as in `chainOf` beside two occurrences of the region
 * below it, one node the DAG shares, each read at that region's first variable, bound to the first Posting's account
 * and to the second's: the innermost holds two Postings alone.
 */
const nestOf = (depth: number): NodeOf<"MatchRegion"> => {
	const q = new Q()
	const level = (at: number): RelNode => {
		const postings = [
			{
				source: q.base(Posting, conservativeMeta),
				bind: { id: `a${at}`, account: `b${at}` },
				constants: {}
			},
			{
				source: q.base(Posting, conservativeMeta),
				bind: { id: `b${at}`, account: `c${at}` },
				constants: {}
			}
		]
		if (at === depth - 1) {
			return q.region(postings)
		}
		const below = level(at + 1)
		return q.region([
			...postings,
			{ source: below, bind: { [`a${at + 1}`]: `b${at}` }, constants: {} },
			{ source: below, bind: { [`a${at + 1}`]: `c${at}` }, constants: {} }
		])
	}
	return regionAt(level(0))
}

/** The calls of boundOf the chain of `region` started at `columns` makes, with its steps. */
const chainWork = (region: NodeOf<"MatchRegion">, columns: ReadonlyArray<string>) => {
	const bound = Arr.map(columns, (c) => statedFieldName(c))
	return callCounts(
		Effect.sync(() => chainSteps(region, region.occurrences, bound)),
		{ asks: { file: policy, name: "boundOf" } }
	)
}

/** A region's chain asks each occurrence's bound at most once per occurrence and once per variable it binds. */
export const aRegionsChainAsksEachOccurrencesBoundOnceAndOncePerVariableItBinds = property.exhaust(
	finite((s) => s.draw(element([2, 3, 4, 5, 6, 7, 8] as const))),
	{
		needs: { calls: callCounting },
		situations: ["a chain of two steps", "a chain of eight steps"] satisfies ReadonlyArray<
			Reached<Situation>
		>,
		check: (_, c: Case<Situation>) => (steps) =>
			Effect.map(chainWork(chainOf(steps), ["v0"]), ([chain, counts]) => {
				assert.equal(chain.length, steps, `a chain of ${steps} Postings reads every one`)
				const region = chainOf(steps)
				const bindings = Arr.reduce(region.occurrences, 0, (n, o) => n + o.bindings.length)
				assert.ok(
					counts.asks <= region.occurrences.length + bindings,
					`a chain of ${steps} Postings asks ${counts.asks} bounds, past ${steps} occurrences and ${bindings} bindings`
				)
				if (steps === 2) {
					c.note("a chain of two steps")
				}
				if (steps === 8) {
					c.note("a chain of eight steps")
				}
			}),
		oracle: {
			kind: "specification",
			name: "boundOf asked at most once per occurrence and once per variable it binds"
		},
		box: "every chain of two to eight occurrences of Posting, each after the first bound at its key to the account of the one before it, started at the first's id",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original: "\t\t\tconst b = bounds.getOrInsertComputed(o, boundOf)\n",
				replacement: "\t\t\tconst b = boundOf(o)\n",
				why: "Every pending occurrence is asked at every step, as before: a chain of eight asks 36 bounds, past its 8 occurrences and 16 bindings, and the property fails."
			}
		]
	}
)

/** A nest of regions is chained in work linear in its depth: each level adds at most one level's asks. */
export const aNestOfRegionsIsChainedInWorkLinearInItsDepth = property.exhaust(
	finite((s) => s.draw(element([1, 2, 3, 4, 5] as const))),
	{
		needs: { calls: callCounting },
		situations: ["a nest of one region", "a nest of five regions"] satisfies ReadonlyArray<
			Reached<Situation>
		>,
		check: (_, c: Case<Situation>) => (depth) =>
			Effect.gen(function* () {
				const [, one] = yield* chainWork(nestOf(1), ["a0"])
				const [, two] = yield* chainWork(nestOf(2), ["a0"])
				const [chain, deep] = yield* chainWork(nestOf(depth), ["a0"])
				assert.equal(
					chain.length,
					depth === 1 ? 2 : 4,
					`a nest of ${depth} reads every occurrence of its outer region`
				)
				const level = two.asks - one.asks
				assert.ok(
					deep.asks <= one.asks + (depth - 1) * level,
					`a nest of ${depth} regions asks ${deep.asks} bounds, past ${one.asks} and ${level} for each level below the first`
				)
				if (depth === 1) {
					c.note("a nest of one region")
				}
				if (depth === 5) {
					c.note("a nest of five regions")
				}
			}),
		oracle: {
			kind: "specification",
			name: "the asks of a nest of d regions are at most one region's and d - 1 times one level's"
		},
		box: "every nest of one to five regions, each two chained Postings beside two reads of the region below it at its first variable",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original:
					"\treturn known.getOrInsertComputed(at, () => keyPrefixLengthOf(node, columns))\n",
				replacement: "\treturn keyPrefixLengthOf(node, columns)\n",
				why: "A region source is chained again at each read of it, as before: each level chains the one below it twice, so a nest of five asks 2^4 times the innermost's, past one level's asks for each level, and the property fails."
			}
		]
	}
)
