/**
 * The Allen normal form of a query's checked DAG (lower/optimize/simplify/allen.ts allenNormalDag), which the workload
 * compiler reads every query's access extraction through (program/workload/compile.ts), builds an editor only over a
 * DAG one of whose filters states an endpoint comparison or membership between two ranges (statesEndpoint), the one
 * predicate a normalization rewrites, so a DAG that states none is delivered as it stands, however many filters it
 * holds, where its normal form built an editor over every query's DAG. The work is counted, never timed
 * (test/support/kernel/calls.ts): the calls of the DagEditor constructor.
 *
 * Oracle: the specification, no editor where no filter states an endpoint predicate and one where one does, at every
 * number of filters, and the DAG delivered as it stands where none does.
 *
 * Features: filters that state no endpoint predicate and filters that do; one filter and four.
 */

import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { type Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite } from "@bjornpagen/testing/gen"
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
	| "no filter states an endpoint predicate"
	| "a filter states an endpoint predicate"
	| "one filter"
	| "four filters"

/** The numbers of filters of the box. */
const sizes = [1, 2, 3, 4] as const

interface Shape {
	readonly filters: (typeof sizes)[number]
	readonly endpoint: boolean
}

/**
 * A chain of `filters` filters over a closed relation of two ranges and two integers, each comparing the ranges' lower
 * endpoints where `endpoint` holds and the two integers where it does not, the rest of its shape alike.
 */
const chainOf = ({ filters, endpoint }: Shape) => {
	const q = new Q()
	let node: RelNode = q.closed(
		"Ranges",
		heading(["a", T.range8], ["b", T.range8], ["x", T.int8], ["y", T.int8]),
		[]
	)
	for (let at = 0; at < filters; at++) {
		const lower = (column: string) =>
			q.op(rangeOp("lower(anyrange)", "range8"), [q.col(node, column)], T.int8)
		const [l, r] = endpoint ? [lower("a"), lower("b")] : [q.col(node, "x"), q.col(node, "y")]
		node = q.filter(node, q.op("int8lt", [l, r], T.bool))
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

/** The Allen normal form of a query's DAG builds no editor over a DAG none of whose filters states an endpoint
 * predicate, delivering it as it stands, and one over a DAG one of whose filters does. */
export const theAllenNormalFormBuildsAnEditorOnlyOverADagWhoseFiltersStateAnEndpointPredicate =
	property.exhaust(
		finite((s) => ({ filters: s.draw(element(sizes)), endpoint: s.draw(boolean) })),
		{
			needs: { calls: callCounting },
			situations: [
				"no filter states an endpoint predicate",
				"a filter states an endpoint predicate",
				"one filter",
				"four filters"
			] satisfies ReadonlyArray<Reached<Situation>>,
			check: (_, c: Case<Situation>) => (shape) =>
				Effect.gen(function* () {
					const { made, asItStands } = yield* editors(shape)
					assert.equal(
						made,
						shape.endpoint ? 1 : 0,
						`the normal form of ${shape.filters} filters ${shape.endpoint ? "stating" : "stating no"} endpoint predicate builds ${shape.endpoint ? "one editor" : "none"}`
					)
					if (!shape.endpoint) {
						assert.ok(asItStands, "a DAG stating no endpoint predicate is delivered as it stands")
					}
					c.note(
						shape.endpoint
							? "a filter states an endpoint predicate"
							: "no filter states an endpoint predicate"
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
				name: "no DagEditor where no filter states an endpoint predicate, the DAG delivered as it stands, and one where one does, at every number of filters"
			},
			box: "every chain of one to four filters over a closed relation of two ranges and two integers, each comparing the ranges' lower endpoints or the integers",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/lower/optimize/simplify/allen.ts",
					original: "statesEndpoint(dag) ? normalizedDag(dag) : Result.ok(dag)",
					replacement: "normalizedDag(dag)",
					why: "The normal form builds its editor over every DAG, as before statesEndpoint: a DAG of filters stating no endpoint predicate builds one, and the property fails."
				},
				{
					file: "packages/engine/src/lower/optimize/simplify/allen.ts",
					original: "exprClosure([node.pred]).some((e) => reading.leaf(e)?.endpoint === true)",
					replacement: "false",
					why: "No DAG states an endpoint predicate: the normal form never runs, a DAG of filters that state one builds no editor, and the property fails."
				}
			]
		}
	)
