import type { ApproximateGap } from "#compiler/core/causes.ts"
import type { NodeOf } from "#compiler/ir/rel.ts"
import { type Env, type LowerContext, refuseSearch } from "#compiler/lower/conservative/context.ts"
import type { OperandSelect } from "#compiler/sql/ast.ts"

/**
 * A searched occurrence's scan as its region reads it, the core a fence over it extends (lower/shapes/vector fenceOf):
 * one plain core over its one table, with no order and no bound of its own, and the alias it reads the table under. A
 * scan the lowering spells otherwise is refused with `capability`.
 */
export const fencedScan = (
	cx: LowerContext,
	base: NodeOf<"Base">,
	env: Env,
	at: string,
	unfenced: ApproximateGap
): {
	readonly scan: OperandSelect
	readonly body: Extract<OperandSelect["body"], { readonly kind: "core"; readonly distinct: false }>
	readonly alias: string
} => {
	const scan = cx.lower(base, env)
	const body = scan.body
	const [table, ...more] = body.kind === "core" ? body.from : []
	if (
		body.kind !== "core" ||
		body.distinct !== false ||
		scan.orderBy.length > 0 ||
		scan.limit.kind !== "all" ||
		scan.offset.kind !== "none" ||
		scan.fence !== "none" ||
		table?.kind !== "table" ||
		more.length > 0
	) {
		return refuseSearch(at, unfenced)
	}
	return { scan, body, alias: table.alias }
}
