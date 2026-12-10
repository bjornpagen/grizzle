import type { NodeOf } from "#compiler/ir/rel.ts"
import type { ProducedRows } from "#compiler/lower/conservative/producers/shared.ts"
import type { ShapeFacts } from "#compiler/lower/shapes/share/physical.ts"

/**
 * The optimized form of a range producer.
 *
 * The SQL of each producer is the conservative builder's (lower/conservative/producers); the optimized lowering only
 * decides whether its produced heading's set boundary remains, from the physical facts (shapes/share/physical.ts),
 * never from logical keys or the node's kind: every producer, intersection, difference, pack and a range from its ends,
 * is realized as the placement decided, as every plain node is (shapes/index.ts realized), its outer DISTINCT where it
 * realized the node `distinct`, and otherwise a plain core, under the analysis's proof where it proved the produced
 * heading unique and an operand its consumers make a set where it did not. The proofs are analysis/physical
 * produceProps: the pieces of one invocation of an intersection, a difference or a range from its ends are distinct
 * (one intersection, disjoint differences, one range), so the produced heading is unique when an input key lies among
 * the carried columns, the correlation identity; a pack's (carried, component) is unique by its grouped key, the
 * components of one multirange disjoint.
 */
export const optimizedProducedRows = (node: NodeOf<"Produce">, facts: ShapeFacts): ProducedRows =>
	facts.realization(node) === "distinct"
		? "distinct"
		: facts.unique(node) === undefined
			? "operand"
			: "certified"
