import { isNonEmpty, mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import {
	distinctSelect,
	type Lowerers,
	type NodeLowerer
} from "#compiler/lower/conservative/context.ts"
import { col, table, target, unitTargets } from "#compiler/sql/build.ts"

/**
 * Base: a scan of a stored relation's table, an authored or a stored derived relation's.
 *
 *   SELECT DISTINCT r1.<column>, ... FROM <schema>.<table> AS r1
 *
 * It reads the columns its statement reads of the relation (LowerContext narrowing), each by its physical name and
 * never cast. The conservative lowering trusts no key, the declared primary key included, so even the full scan is
 * deduplicated: a key that is not valid in the reading context, such as a deferred unique key inside its transaction,
 * can never make the baseline repeat a fact.
 */
const lowerBase: NodeLowerer<"Base"> = (node, cx) => {
	const name = cx.names.relation(node.relation)
	const alias = cx.relationAlias({
		kind: "occurrence",
		occurrence: node.occurrence,
		relation: node.relation
	})
	const heading = cx.narrowing.heading(node)
	const targets = isNonEmpty(heading)
		? mapNonEmpty(heading, (c) => target(col(alias, cx.names.column(node.relation, c.name))))
		: unitTargets
	return distinctSelect(targets, [table(name.schema, name.name, alias)], [])
}

/** This kind's entry of the conservative kind table (dispatch.ts). */
export const baseLowering: Lowerers<"Base"> = { Base: lowerBase }
