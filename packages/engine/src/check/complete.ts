import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { canonicalMerges, mergeReads, type StatedMerge } from "#compiler/check/merge.ts"
import { completedOrders, orderReads, type StatedOrder } from "#compiler/check/order.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import type { DagBuilder } from "#compiler/ir/builder.ts"
import { relNode, topoOrder } from "#compiler/ir/dag.ts"
import { metaSpecOf, type NodeOf, type RelNode, type RootedDag } from "#compiler/ir/rel.ts"
import {
	analyzeLogical,
	keptNodes,
	type LogicalAnalysis,
	type LogicalEnv,
	type SharedAnalyses,
	withLogicalMeta
} from "#compiler/logical/annotate.ts"

/** A checked DAG completed (completeStated), with how a canonical relation's name reads it. */
export interface Completed {
	readonly dag: RootedDag
	/**
	 * Each projection of `dag` a stated merge restated (merge.ts canonicalMerges), by itself, read as its check stated
	 * it: the outputs the checker built, over its inputs as completed. A canonical zero is a spelling of a value its
	 * stated term already is under PostgreSQL's equality, never a row, so a canonical relation's name reads it so
	 * (check/session.ts CheckSession statedReading), and no change to how a merge settles a term renames a relation. A
	 * completed order is no such spelling: it decides the rows a take keeps, and stays in the name.
	 */
	readonly stated: ReadonlyMap<RelNode, RelNode>
}

/**
 * A checked DAG completed: what the checker states as it builds a node and settles only under the logical analysis of
 * the whole DAG, the total order of each stated order (order.ts completedOrders) and the canonical zero of each float a
 * stated merge may take one of two zeros of (merge.ts canonicalMerges), under one analysis, which only a DAG stating
 * either runs.
 *
 * Every node but those it keeps (`kept`, the closed imports a check shares, which their own completions settled) then
 * carries the analysis's logical metadata (logical/annotate.ts), so the relation an order rests on records the key that
 * makes it total, with its proof, here and after every rewrite that keeps a node's metadata. Only the metadata is
 * taken, and each union's telling columns as the analysis chose them (ir/rel.ts Telling), which the keys an order is
 * completed over rest on, so every later analysis reads that choice: other node bodies, such as an attachment's
 * delivered type, stay the checker's. The claims are the analysis's own and are checked again wherever they are read;
 * the conservative lowering reads no metadata. A merge settled proves every key the projection stated proves
 * (merge.ts canonicalMerges, its law), so the analysis of the DAG as stated holds of the DAG as completed, and every
 * order rests on a key every later analysis of it proves again.
 *
 * `dag`, built by `b`, completed under `evidence` (the checker's, logical/annotate.ts checkerEvidence, or a compile's
 * analyses under it, which a completion reads the shared closed imports' annotations from), or the first stated order
 * that has no correct completion.
 */
export const completeStated = (
	dag: RootedDag,
	b: DagBuilder,
	orders: ReadonlyMap<RelNode, StatedOrder>,
	merges: ReadonlyMap<RelNode, StatedMerge>,
	kept: ReadonlySet<RelNode>,
	evidence: LogicalEnv | SharedAnalyses
): Result.Result<Completed, CompileError> => {
	if (orders.size === 0 && merges.size === 0) {
		return Result.ok({ dag, stated: new Map() })
	}
	const analysis = analyzeLogical(
		dag,
		evidence,
		keptNodes([
			...[...orders.values()].flatMap(orderReads),
			...[...merges.values()].flatMap(mergeReads)
		])
	)
	if (!analysis.ok) {
		return Result.err(analysis.error)
	}
	const reachable = new Set<RelNode>(topoOrder(dag))
	const completed = completedOrders(analysis.value, reachable, orders)
	if (!completed.ok) {
		return Result.err(completed.error)
	}
	const merged = canonicalMerges(analysis.value, reachable, merges, b)
	const out = withLogicalMeta(
		dag,
		analysis.value,
		(node) => completed.value.get(node) ?? merged.get(node) ?? chosenIn(analysis.value, node),
		kept
	)
	/** Each stated projection a merge restated, by the label it keeps through its restatement. */
	const settled = new Map(
		[...merged.keys()].map(
			(node) =>
				[node.id, defined(merges.get(node), "a restated projection's merge").projection] as const
		)
	)
	return Result.ok({
		dag: out,
		stated: new Map(
			topoOrder(out).flatMap((node) => {
				const projection = settled.get(node.id)
				return projection === undefined ? [] : [[node, statedOutputs(node, projection)] as const]
			})
		)
	})
}

/** `node`, a projection a merge restated, with the outputs `projection`, its stated self, gave: its inputs, its heading
 * and its metadata its own. */
const statedOutputs = (node: RelNode, projection: NodeOf<"ProjectSet">): RelNode => {
	if (node.kind !== "ProjectSet") {
		return defect(`a merge restates a projection, not a ${node.kind}`)
	}
	return relNode(node.id, {
		kind: "ProjectSet",
		input: node.input,
		out: projection.out,
		heading: node.heading,
		loc: node.loc,
		meta: metaSpecOf(node.meta)
	})
}

/** `node`, a union with the telling columns `analysis` chose for it where it held none; else `node` itself. */
const chosenIn = (analysis: LogicalAnalysis, node: RelNode): RelNode => {
	const annotated = analysis.of(node).node
	return node.kind === "Union" && annotated.kind === "Union" && annotated.telling !== node.telling
		? relNode(node.id, { ...node, telling: annotated.telling, meta: metaSpecOf(node.meta) })
		: node
}
