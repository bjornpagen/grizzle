/**
 * The Allen normal form of a query's checked DAG (lower/optimize/simplify/allen.ts allenNormalDag), which the workload
 * compiler reads every query's access extraction through (program/workload/compile.ts), builds an editor only over a
 * DAG one of whose filters states a pair predicate's leaf between two ranges (statesPair): an endpoint comparison or
 * membership, or a range operator or comparison, each a predicate a normalization rewrites, so a DAG that states none is
 * delivered as it stands, however many filters it holds, where its normal form built an editor over every query's DAG.
 * The work is counted, never timed (test/support/kernel/calls.ts): the calls of the DagEditor constructor.
 *
 * Oracle: the specification, no editor where no filter states a pair predicate and one where one does, at every number
 * of filters, and the DAG delivered as it stands where none does.
 *
 * Features: filters that state no pair predicate, filters that state an endpoint comparison and filters that state a
 * range operator; one filter and four.
 */

import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { rangeOp } from "#compiler/ir/expr.ts"
import type { RelNode } from "#compiler/ir/rel.ts"
import { allenNormalDag } from "#compiler/lower/optimize/simplify/allen.ts"
import { succeeded } from "#test/support/assert.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import { heading } from "#test/support/unit/ir/fixture.ts"
import { Q, T } from "#test/support/unit/lower/conservative/fixtures.ts"
import { queryOf } from "#test/support/unit/lower/rewrite/support.ts"

type Situation =
	| "no filter states a pair predicate"
	| "a filter states an endpoint comparison"
	| "a filter states a range operator"
	| "one filter"
	| "four filters"

/** The numbers of filters of the box. */
const sizes = [1, 2, 3, 4] as const

/** What each filter of a chain compares: the ranges' lower endpoints, the ranges by `<<`, or the two integers. */
const statements = ["an endpoint comparison", "a range operator", "no pair predicate"] as const

interface Shape {
	readonly filters: (typeof sizes)[number]
	readonly states: (typeof statements)[number]
}

/**
 * A chain of `filters` filters over a closed relation of two ranges and two integers, each stating what `states` names,
 * the rest of its shape alike.
 */
const chainOf = ({ filters, states }: Shape) => {
	const q = new Q()
	let node: RelNode = q.closed(
		"Ranges",
		heading(["a", T.range8], ["b", T.range8], ["x", T.int8], ["y", T.int8]),
		[]
	)
	for (let at = 0; at < filters; at++) {
		const lower = (column: string) =>
			q.op(rangeOp("lower(anyrange)", "range8"), [q.col(node, column)], T.int8)
		const pred = {
			"an endpoint comparison": () => q.op("int8lt", [lower("a"), lower("b")], T.bool),
			"a range operator": () =>
				q.op(rangeOp("range_before", "range8"), [q.col(node, "a"), q.col(node, "b")], T.bool),
			"no pair predicate": () => q.op("int8lt", [q.col(node, "x"), q.col(node, "y")], T.bool)
		}[states]()
		node = q.filter(node, pred)
	}
	return queryOf(q.build(node).dag, [])
}

/**
 * The DagEditor constructions the Allen normal form makes over `shape`'s chain, and whether it delivered the DAG as it
 * stands.
 */
const editors = (shape: Shape) => {
	const dag = chainOf(shape).dag
	return Effect.map(
		callCounts(
			Effect.sync(() => succeeded(allenNormalDag(dag))),
			{
				editors: {
					file: "packages/engine/src/lower/optimize/demand/editor.ts",
					name: "DagEditor"
				}
			}
		),
		([normal, counts]) => ({ made: counts.editors, asItStands: normal === dag })
	)
}

/** The Allen normal form of a query's DAG builds no editor over a DAG none of whose filters states a pair predicate,
 * delivering it as it stands, and one over a DAG one of whose filters does. */
export const theAllenNormalFormBuildsAnEditorOnlyOverADagWhoseFiltersStateAPairPredicate =
	property.exhaust(
		finite((s) => ({ filters: s.draw(element(sizes)), states: s.draw(element(statements)) })),
		{
			needs: { calls: callCounting },
			situations: [
				"no filter states a pair predicate",
				"a filter states an endpoint comparison",
				"a filter states a range operator",
				"one filter",
				"four filters"
			] satisfies ReadonlyArray<Reached<Situation>>,
			check: (_, c: Case<Situation>) => (shape) =>
				Effect.gen(function* () {
					const { made, asItStands } = yield* editors(shape)
					const states = shape.states !== "no pair predicate"
					assert.equal(
						made,
						states ? 1 : 0,
						`the normal form of ${shape.filters} filters stating ${shape.states} builds ${states ? "one editor" : "none"}`
					)
					if (!states) {
						assert.ok(asItStands, "a DAG stating no pair predicate is delivered as it stands")
					}
					c.note(
						shape.states === "no pair predicate"
							? "no filter states a pair predicate"
							: `a filter states ${shape.states}`
					)
					if (shape.filters === 1) {
						c.note("one filter")
					}
					if (shape.filters === 4) {
						c.note("four filters")
					}
				}),
			oracle: {
				kind: "specification",
				name: "no DagEditor where no filter states a pair predicate, the DAG delivered as it stands, and one where one does, at every number of filters"
			},
			box: "every chain of one to four filters over a closed relation of two ranges and two integers, each comparing the ranges' lower endpoints, the ranges by <<, or the integers",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/lower/optimize/simplify/allen.ts",
					original: "statesPair(dag) ? normalizedDag(dag) : Result.ok(dag)",
					replacement: "normalizedDag(dag)",
					why: "The normal form builds its editor over every DAG, as before statesPair: a DAG of filters stating no pair predicate builds one, and the property fails."
				},
				{
					file: "packages/engine/src/lower/optimize/simplify/allen.ts",
					original: "exprClosure([node.pred]).some((e) => reading.leaf(e) !== undefined)",
					replacement: "false",
					why: "No DAG states a pair predicate: the normal form never runs, a DAG of filters that state one builds no editor, and the property fails."
				}
			]
		}
	)
