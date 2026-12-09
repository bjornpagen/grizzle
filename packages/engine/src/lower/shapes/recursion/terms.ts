import type { TypeRef } from "#compiler/core/literal.ts"
import type { Heading, NodeOf, RelNode } from "#compiler/ir/rel.ts"
import {
	type ColumnMap,
	columnIn,
	type Env,
	headingTargets,
	type LowerContext,
	type NamedColumn,
	outputNames
} from "#compiler/lower/conservative/context.ts"
import type { Expr, OperandSelect, SelectCore, Target } from "#compiler/sql/ast.ts"
import { asColumn, cast, core, sameTypeRef, target } from "#compiler/sql/build.ts"

/**
 * An expression cast to a state column's type, collated as a column of it (asColumn): uncast when it is already a
 * literal or a cast of exactly that type, whose printed form carries the cast. A seed's text may be a parameter, of the
 * database's default collation, where the step's is a stored column's.
 */
const castTo = (e: Expr, type: TypeRef): Expr =>
	asColumn(
		(e.kind === "cast" || e.kind === "literal") && sameTypeRef(e.type, type) ? e : cast(e, type),
		type
	)

/**
 * The targets of a term of the recursion `rec` whose state columns `map` reads, in the state heading's order, each cast
 * to its column's base type and collated as a column of it (castTo): every term of every recursion's lowering, the
 * recursive CTE's and an attachment's seeded from its parent keys alike, so PostgreSQL's recursive type and collation
 * agreement holds of each.
 */
export const stateTargets = (
	cx: LowerContext,
	rec: NodeOf<"Recursive">,
	map: ColumnMap
): ReadonlyArray<Target> =>
	rec.heading.map((c) => target(castTo(columnIn(map, c.name), cx.baseTypeRef(c.type))))

/** A core of no DISTINCT. */
type PlainCore = Extract<SelectCore, { readonly distinct: false }>

/** The query's single plain core, when it has one: no DISTINCT, grouping, ordering, bound or WITH. */
const plainCore = (query: OperandSelect): PlainCore | undefined => {
	if (
		query.with !== undefined ||
		query.orderBy.length > 0 ||
		query.limit !== undefined ||
		query.offset !== undefined
	) {
		return undefined
	}
	const body = query.body
	if (body.kind !== "core") {
		return undefined
	}
	if (body.distinct !== false || body.groupBy.length > 0 || body.having !== undefined) {
		return undefined
	}
	return body
}

/**
 * The term's targets in the state heading's order, each cast in place, when the query is one plain core: the term's
 * heading has the state's columns (valid DAG), and its query's targets are its heading's, position by position.
 */
const castInPlace = (
	cx: LowerContext,
	rec: NodeOf<"Recursive">,
	heading: Heading,
	query: OperandSelect
): PlainCore | undefined => {
	const body = plainCore(query)
	if (body === undefined || rec.heading.length === 0) {
		return undefined
	}
	/** The term's values by its heading's columns, position by position; a query of another width is not cast here. */
	const termTargets = body.targets.values()
	const valueOf = new Map<string, Expr>()
	for (const h of heading) {
		const t = termTargets.next()
		if (t.done === true) {
			return undefined
		}
		valueOf.set(h.name, t.value.expr)
	}
	if (termTargets.next().done !== true) {
		return undefined
	}
	return { ...body, targets: stateTargets(cx, rec, valueOf) }
}

/**
 * One term of a recursion over `node`, in the recursion's state heading order.
 *
 * The seed and step terms of a recursion's lowering: plain SELECTs of the complete state, cast column by column to the
 * declared state type's representation.
 *
 * "Cast seed and step outputs to the declared representation": each term's targets are cast to the state column's
 * base type, a text collated pg_c_utf8, so PostgreSQL's recursive type and collation agreement never rests on a seed
 * literal's inferred type or a seed parameter's default collation, and no column silently widens. A term whose rows
 * feed the recursive UNION directly needs no DISTINCT of its own: the placement realized it plain, and its query is
 * used as the term itself, its targets cast in place, which is the native shape:
 *
 *   SELECT p.id::uuid, 0::integer FROM network.person AS p WHERE p.id = $1::uuid
 *
 * A term whose query is not one plain SELECT core (a set union of several arms, a grouped or bounded query, a query
 * with its own WITH, or a zero-column heading) is read as a derived table under a SELECT of the cast columns, which
 * PostgreSQL pulls up when it is simple.
 */
export const stateTerm = (
	cx: LowerContext,
	rec: NodeOf<"Recursive">,
	node: RelNode,
	env: Env
): SelectCore => {
	const query = cx.lower(node, env)
	const inPlace = castInPlace(cx, rec, node.heading, query)
	if (inPlace !== undefined) {
		return inPlace
	}
	const source = cx.wrap(query, node.heading, { kind: "node", node: node.id })
	const targets =
		rec.heading.length === 0
			? headingTargets(rec.heading, source.map)
			: stateTargets(cx, rec, source.map)
	return core(targets, [source.item], undefined)
}

/** The column list of a recursion's CTE: one fresh c<n> per state column, or the unit marker. */
export const stateColumns = (
	cx: LowerContext,
	rec: NodeOf<"Recursive">
): ReadonlyArray<NamedColumn> =>
	cx.freshColumns(outputNames(rec.heading), { kind: "node", node: rec.id })
