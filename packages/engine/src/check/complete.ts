import * as Result from "@bjornpagen/grizzle-text/base/result"
import { canonicalMerges, mergeReads, type StatedMerge } from "#compiler/check/merge.ts"
import { completedOrders, orderReads, type StatedOrder } from "#compiler/check/order.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import type { DagBuilder } from "#compiler/ir/builder.ts"
import { relNode, topoOrder } from "#compiler/ir/dag.ts"
import { metaSpecOf, type RelNode, type RootedDag } from "#compiler/ir/rel.ts"
import {
	analyzeLogical,
	keptNodes,
	type LogicalAnalysis,
	type LogicalEnv,
	type SharedAnalyses,
	withLogicalMeta
} from "#compiler/logical/annotate.ts"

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
): Result.Result<RootedDag, CompileError> => {
	if (orders.size === 0 && merges.size === 0) {
		return Result.ok(dag)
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
	return Result.ok(
		withLogicalMeta(
			dag,
			analysis.value,
			(node) => completed.value.get(node) ?? merged.get(node) ?? chosenIn(analysis.value, node),
			kept
		)
	)
}

/** `node`, a union with the telling columns `analysis` chose for it where it held none; else `node` itself. */
const chosenIn = (analysis: LogicalAnalysis, node: RelNode): RelNode => {
	const annotated = analysis.of(node).node
	return node.kind === "Union" && annotated.kind === "Union" && annotated.telling !== node.telling
		? relNode(node.id, { ...node, telling: annotated.telling, meta: metaSpecOf(node.meta) })
		: node
}
