import { appendNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import type { ProducerNode } from "#compiler/ir/rel.ts"
import {
	type Env,
	extendEnv,
	type LowerContext,
	nodeLabel
} from "#compiler/lower/conservative/context.ts"

import {
	carriedTargets,
	type ProducerForm,
	producedQuery,
	rangeArguments
} from "#compiler/lower/conservative/producers/shared.ts"
import type { OperandSelect } from "#compiler/sql/ast.ts"
import { binary, target } from "#compiler/sql/build.ts"

/**
 * r.intersection(a, b): the common points of two ranges, zero or one range per binding.
 *
 *   SELECT DISTINCT r2.c1, (r2.c2 * r2.c3) FROM (<input>) AS r2(c1, c2, c3) WHERE r2.c2 && r2.c3
 *
 * `a * b` is PostgreSQL's range intersection, and `a && b` holds exactly when the ranges share a point, so every
 * produced range is nonempty and a disjoint or merely adjacent pair yields no fact rather than an empty or NULL
 * pseudo-range. The guard is the GiST-indexable `&&` atom, never a widened test on lower()
 * and upper(). One binding yields at most one fact, so the produced heading is keyed by any input key
 * among the carried columns (analysis/physical produceProps); distinct bindings that agree on the carried columns and
 * intersect to one range collapse at the outer DISTINCT, or at the consumer that makes a plain producer's rows a set.
 */
export const intersectionQuery = (
	node: ProducerNode<"rangeIntersection" | "rangeDifference">,
	cx: LowerContext,
	env: Env,
	form: ProducerForm
): OperandSelect => {
	const at = nodeLabel(node)
	const input = cx.source(node.input, env)
	const scope = extendEnv(env, [[node.input.id, input.map]])
	const {
		args: [a, b]
	} = rangeArguments(cx, node, scope, at)
	return producedQuery(
		form.produced,
		node.heading,
		appendNonEmpty(carriedTargets(node, input.map), target(binary("*", a, b))),
		[input.item],
		binary("&&", a, b)
	)
}
