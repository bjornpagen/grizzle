import type { NodeLowerer } from "#compiler/lower/conservative/context.ts"
import { produceQuery } from "#compiler/lower/conservative/producers/index.ts"
import { optimizedProducedRows } from "#compiler/lower/shapes/ranges/forms.ts"
import type { ShapeFacts } from "#compiler/lower/shapes/share/physical.ts"

/**
 * Range producers in the optimized lowering.
 *
 * A Produce node lowers through the conservative builders (lower/conservative/producers) in its optimized form
 * (forms.ts): each keeps its outer DISTINCT only where the placement realized the node `distinct`, as every plain node
 * does. The shape dispatch (../index.ts)
 * reads `producerLowerer` at this fixed path and never edits it. A point lookup against a range-keyed relation is the
 * ordinary `s @> t` the Filter lowers to, which the range key's GiST index serves.
 */
export const producerLowerer =
	(facts: ShapeFacts): NodeLowerer<"Produce"> =>
	(node, cx, env) =>
		produceQuery(optimizedProducedRows(node, facts))(node, cx, env)
