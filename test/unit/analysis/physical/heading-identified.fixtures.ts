/** What heading-identified.test.ts reads: its chains of filters over one row, and the key reductions their analysis runs. */

import type { CallCounter } from "@bjornpagen/testing/calls"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Effect } from "effect"
import { analyzePhysical, unplaced } from "#compiler/analysis/physical/analyze.ts"
import { conservativeMeta, type RelNode } from "#compiler/ir/rel.ts"
import { asc, Ir } from "#test/support/fixtures/ir/build.ts"
import { workModel } from "#test/support/fixtures/ir/work.ts"
import { callCounts } from "#test/support/kernel/calls.ts"

/** The depths of the box, one to sixteen filters over the row. */
const depths = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16] as const

/** One case: a chain of filters `depth` deep over the first row of Account, every node's heading a key of its rows. */
export type Depth = (typeof depths)[number]

export const depthGen: Gen<Depth> = (s) => s.draw(element(depths))

/** A chain of `depth` filters over the first row of Account, built afresh over the Work schema. */
const chainOf = (depth: number) => {
	const q = new Ir(workModel())
	let top: RelNode = q.take(
		q.base("Account"),
		asc("id"),
		{ kind: "literal", k: 1n },
		conservativeMeta
	)
	for (let at = 0; at < depth; at++) {
		top = q.filter(top, q.eq(q.col(top, "name"), q.col(top, "name")))
	}
	return q.build(top)
}

/** The physical analysis of a chain `depth` deep over the Work schema's catalog. */
const analyzed = (depth: number) =>
	analyzePhysical(chainOf(depth).dag, {
		context: "snapshot",
		catalog: workModel().fixture.catalog,
		realization: unplaced,
		roots: "result"
	})

/**
 * The key reductions analyzing a chain `depth` deep runs (analysis/physical/fds.ts Questioning `minimized`), counted,
 * never timed, after a chain one deep is analyzed uncounted: the Work schema's fixture, made at its first read, reduces
 * keys of its own.
 */
export const reductionsOf = (depth: number): Effect.Effect<number, never, CallCounter> =>
	Effect.flatMap(
		Effect.sync(() => analyzed(1)),
		() =>
			Effect.map(
				callCounts(
					Effect.sync(() => analyzed(depth)),
					{
						minimized: { file: "packages/engine/src/analysis/physical/fds.ts", name: "minimized" }
					}
				),
				([, counts]) => counts.minimized
			)
	)
