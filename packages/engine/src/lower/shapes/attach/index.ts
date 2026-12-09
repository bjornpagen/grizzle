import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	concatNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { resultTextCasts } from "#compiler/codec/scalar.ts"
import type { Heading, NodeOf, RelNode } from "#compiler/ir/rel.ts"
import { sameScalarType } from "#compiler/ir/scalar.ts"
import {
	columnIn,
	type ColumnMap,
	correlationEqualities,
	type Env,
	equalitiesTo,
	equalTo,
	envOf,
	factSetCore,
	headingFacts,
	headingTargets,
	holdsInside,
	type LowerContext,
	withLeading
} from "#compiler/lower/conservative/context.ts"

import {
	type ParentRows,
	parentColumnsOf,
	parentKeysSource
} from "#compiler/lower/conservative/deliver.ts"
import {
	orderItemsIn,
	orderItemsOf,
	orderOver,
	orderSegmentsOf,
	type OrderTotality,
	partialOrder
} from "#compiler/lower/conservative/take/order.ts"
import type { DeliveredBreach } from "#compiler/lower/conservative/types.ts"
import { resultCast } from "#compiler/lower/delivery.ts"
import { attachmentPrefix, attachmentRead } from "#compiler/lower/optimize/cte-policy/index.ts"
import { atRowWalk } from "#compiler/lower/shapes/semi-join/index.ts"
import type { ShapeFacts } from "#compiler/lower/shapes/share/physical.ts"
import { orderIsTotal } from "#compiler/lower/shapes/take/order.ts"
import { columnType } from "#compiler/runtime/lower/columns.ts"
import { type FusedColumn, type FusedLayout, fusedElement } from "#compiler/runtime/lower/fused.ts"
import { type DeliveredOrder, unordered } from "#compiler/runtime/lower/tree.ts"
import type {
	Cte,
	Expr,
	FromItem,
	OperandSelect,
	OrderItem,
	Select,
	Target
} from "#compiler/sql/ast.ts"
import {
	col,
	cteRefAs,
	conjunction,
	derived,
	countStar,
	distinctCore,
	gt,
	keyedSet,
	lit,
	ne,
	provedCore,
	rowJson,
	select,
	simpleSelect,
	target,
	types
} from "#compiler/sql/build.ts"
import { namedQuery } from "#compiler/sql/naming.ts"

/**
 * What a fused array carries per child (decode.ts FusedLayout): each child column, from the element, or from the
 * parent row where the Attach correlates it to a parent column of the same type, which the parent row already
 * delivers (the first such). The correlation is native equality, and equal values decode to one host value (a
 * numeric's 1.0 and 1.00 are one Numeric, a float's -0 and 0 one zero), so the parent's cell delivers the child's
 * value whatever the type.
 */
export const fusedLayout = (
	attach: NodeOf<"Attach">,
	child: Heading,
	parent: Heading
): FusedLayout => ({
	columns: child.map((k): FusedColumn => {
		const carried = attach.correlation.find(
			(c) =>
				c.child === k.name &&
				parent.some((h) => h.name === c.parent && sameScalarType(h.type, k.type))
		)
		return {
			column: k,
			source:
				carried === undefined ? { from: "element" } : { from: "parent", parent: carried.parent }
		}
	})
})

/**
 * The child's rows for the parent bound in `parentMap`: SELECT [DISTINCT] <child heading> FROM (<child>) WHERE
 * <child column> = <parent column> ..., deduplicated unless the facts prove the child unique per parent binding, as a
 * set of facts (conservative/context.ts factSetCore).
 */
const childRows = (
	cx: LowerContext,
	attach: NodeOf<"Attach">,
	spine: ReadonlyArray<RelNode>,
	parentMap: ColumnMap,
	facts: ShapeFacts
): Select => {
	const child = attach.child
	const env: Env = envOf(spine.map((n) => [n.id, parentMap] as const))
	const source = cx.source(child, env)
	const where = correlationEqualities(cx, attach, child.heading, source.map, parentMap)
	return select(
		facts.childUniquePerParent(attach).kind === "unproved"
			? factSetCore(headingFacts(child.heading, source.map), [source.item], conjunction(where))
			: provedCore(
					"certified",
					headingTargets(child.heading, source.map),
					[source.item],
					conjunction(where)
				)
	)
}

/**
 * The fused attachment column: ARRAY(SELECT <text> FROM (<child rows>) AS r(...) [ORDER BY ...]). The
 * child reads the delivered parent row through `parentMap`, the columns of the parent statement's derived table, so the
 * subquery is correlated to exactly the delivered parents. One field travels as text[], several as jsonb[] of
 * to_jsonb(ROW(...)) objects (decode.ts).
 */
const fusedAttachment = (
	cx: LowerContext,
	attach: NodeOf<"Attach">,
	spine: ReadonlyArray<RelNode>,
	parentMap: ColumnMap,
	facts: ShapeFacts
): Expr => {
	const child = attach.child
	const rows = childRows(cx, attach, spine, parentMap, facts)
	const wrapped = cx.wrap(rows, child.heading, { kind: "node", node: attach.id })
	/** The element's fields are columns of the child's heading. */
	const fields = fusedElement(fusedLayout(attach, child.heading, attach.parent.heading))
	const texts: NonEmptyReadonlyArray<Expr> = isNonEmpty(fields)
		? mapNonEmpty(fields, (c) => resultCast(columnIn(wrapped.map, c.name), resultTextCasts(c.type)))
		: [resultCast(lit.bool(true), ["text"])]
	const element: Expr = texts.length === 1 ? texts[0] : rowJson(texts)
	const orderBy: ReadonlyArray<OrderItem> =
		attach.order === undefined || child.heading.length === 0
			? []
			: orderItemsOf(attach.order, child.heading, wrapped.map, {
					leading: [],
					total: orderIsTotal(facts, attach.child, attach.order, child.heading),
					fixed: []
				})
	return {
		kind: "array",
		query: {
			...select(keyedSet([target(element)], [wrapped.item], undefined, "an attachment's array")),
			orderBy
		}
	}
}

/**
 * The breach of a fused attachment's delivered type, a bare child or an option, in a read-back
 * (conservative/types.ts ReadBackLowering): the parent's rows computed again by `recompute`, each with another count of
 * children than the type allows, counted over the rows its ARRAY reads.
 */
const fusedBreach = (
	cx: LowerContext,
	attach: NodeOf<"Attach">,
	delivered: "one" | "option",
	spine: ReadonlyArray<RelNode>,
	recompute: () => OperandSelect,
	heading: Heading,
	origin: RelNode,
	facts: ShapeFacts
): DeliveredBreach => {
	const parent = cx.wrap(recompute(), heading, { kind: "node", node: origin.id })
	const rows = childRows(cx, attach, spine, parent.map, facts)
	const counted = cx.wrap(rows, attach.child.heading, { kind: "node", node: attach.id })
	const count: Expr = {
		kind: "subquery",
		query: simpleSelect([target(countStar())], [counted.item], undefined)
	}
	return {
		from: parent.item,
		when:
			delivered === "one"
				? ne(count, lit.int(1, types.integer))
				: gt(count, lit.int(1, types.integer)),
		delivered,
		key: parentColumnsOf(cx, attach, spine, heading).map((c) => ({
			field: c.name,
			expr: columnIn(parent.map, c.name),
			type: c.type
		}))
	}
}

/**
 * A parent statement with its fused attachments: the delivered parent rows read as a derived table, its
 * columns, then one array column per fused attachment, in order. The parent's own clauses stay inside its query, so a
 * page's seek, lookahead and order are those of the parent alone. PostgreSQL keeps no inner ORDER BY
 * through a derived table, so the outermost SELECT's ORDER BY is the delivery order: `order`, for an
 * ordered parent, is its compiler-completed order, re-applied with its keys' directions and completed by the heading
 * where the facts do not prove it total,
 * exactly as an unfused delivery orders it. An attachment never reorders its parents,
 * so the fused and pipelined forms deliver the same sequence (R36).
 *
 * In a read-back, the statement checks each fused child it delivers bare or as an option itself, over the parent's
 * rows `recompute` computes again (fusedBreach), and delivers its rows only when none breaks its type.
 */
export const withFusedAttachments = (
	cx: LowerContext,
	parent: OperandSelect,
	recompute: () => OperandSelect,
	heading: Heading,
	origin: RelNode,
	spine: ReadonlyArray<RelNode>,
	attachments: ReadonlyArray<NodeOf<"Attach">>,
	facts: ShapeFacts,
	/** The delivered rows' order (DeliveredOrder), of the heading's columns. */
	order: DeliveredOrder
): { readonly query: Select; readonly columns: ReadonlyArray<string> } => {
	const source = cx.wrap(parent, heading, { kind: "node", node: origin.id })
	const targets: Array<Target> = [...headingTargets(heading, source.map)]
	for (const attach of attachments) {
		targets.push(target(fusedAttachment(cx, attach, spine, source.map, facts)))
	}
	const orderBy = heading.length === 0 ? [] : orderItemsIn(order, heading, source.map)
	const subject = cx.options.subject
	const [first, ...rest] =
		subject.kind === "readBack"
			? attachments.flatMap((a) =>
					a.delivered === "array"
						? []
						: [fusedBreach(cx, a, a.delivered, spine, recompute, heading, origin, facts)]
				)
			: []
	const raised =
		first === undefined || subject.kind !== "readBack"
			? undefined
			: subject.breach(cx.supply, [first, ...rest])
	return {
		query: {
			...select(keyedSet(targets, [source.item], raised?.guard(), "a fused attachment's rows")),
			with: raised === undefined ? undefined : { recursive: false, ctes: [raised.cte] },
			orderBy
		},
		columns: attachments.map((a) => a.name)
	}
}

/**
 * An attachment's rows as its part delivers them, the parent key columns then the child's (deliveredHeading): its
 * query in its order; the same rows unordered, which a part with attachments of its own holds once; and that order
 * over rows of those columns, the parent key's read through `parent` and the child's through `child`.
 */
export interface PipelinedAttachment {
	readonly query: Select
	readonly rows: Select
	readonly order: DeliveredOrder
}

/**
 * An attachment's delivery order (DeliveredOrder): each parent key column ascending, by value, then the child's order,
 * completed by the child's heading unless `total` (take/order.ts orderSegmentsOf); none for an unordered attachment.
 */
export const attachmentOrder = (
	attach: NodeOf<"Attach">,
	parentColumns: Heading,
	total: OrderTotality
): DeliveredOrder =>
	attach.order === undefined
		? unordered
		: [
				{
					by: "values",
					keys: parentColumns.map((c) => ({ side: "key", column: c.name, direction: "asc" }))
				},
				...orderSegmentsOf(
					attach.order,
					attach.child.heading,
					{ leading: [], total, fixed: [] },
					"own"
				)
			]

/**
 * An attachment's ORDER BY items (attachmentOrder) over rows of its columns, the parent key's of `parentColumns` read
 * through `parent` and the child's of `childColumns` through `child`.
 */
export const attachmentItems = (
	order: DeliveredOrder,
	parentColumns: Heading,
	childColumns: Heading,
	parent: ColumnMap,
	child: ColumnMap
): ReadonlyArray<OrderItem> =>
	orderOver(order, (key) =>
		key.side === "key"
			? { expr: columnIn(parent, key.column), type: columnType(parentColumns, key.column) }
			: { expr: columnIn(child, key.column), type: columnType(childColumns, key.column) }
	).map((o) => o.item)

/**
 * The child's rows for one parent key, its values fixed inside: the child at the correlation, pair for pair
 * (context.ts equalitiesTo, the conservative lowering's equalities: a key the Attach pairs with two parent columns
 * is restricted to both), each value carried into the nodes under it that read it (share/keyed.ts restrictionWalk), a
 * fold's keys below its aggregate and a union's in each arm, read as a LATERAL derived table PostgreSQL never pulls up:
 * a fold grouped, any other child under DISTINCT. So it runs once per parent key, each relation it reads restricted by
 * the key's values, and never joins its child to the parents' keys, which PostgreSQL may plan as the child derived
 * whole again for each key, the key a filter above it, nor reads it from a CTE derived whole, which no index reads.
 */
const keyedRows = (
	cx: LowerContext,
	attach: NodeOf<"Attach">,
	env: Env,
	parentMap: ColumnMap,
	pairs: NodeOf<"Attach">["correlation"]
): OperandSelect => {
	const child = attach.child
	/** Each correlated child column, equal to its parent column's value, and its entry of the restriction. */
	const correlated = pairs.map((c) => {
		const value = columnIn(parentMap, c.parent)
		return {
			equality: { column: c.child, value },
			entry: { column: c.child, value: equalTo(value) }
		}
	})
	const restriction = correlated.map((c) => c.entry)
	const { env: within, held, ctes } = atRowWalk(child, env, restriction)
	/** Whether the child is a fold by every column the Attach correlates, which holds them below its aggregate. */
	const foldHolds = child.kind === "Group" && holdsInside(child, restriction)
	if (foldHolds) {
		return withLeading(cx.lower(child, within), ctes)
	}
	const source = cx.source(child, within)
	/**
	 * What the child holds itself (context.ts heldUnder) it is read at already, so its read restates none of it: a union
	 * in each arm, a region at the occurrence its chain leads with, a step's input inside its fence.
	 */
	const where = equalitiesTo(
		cx,
		child.heading,
		source.map,
		correlated.flatMap((c) => (held.includes(c.entry) ? [] : [c.equality]))
	)
	return withLeading(
		select(factSetCore(headingFacts(child.heading, source.map), [source.item], conjunction(where))),
		ctes
	)
}

/**
 * The pipelined attachment's part:
 *
 *   SELECT [DISTINCT] r1.c1, r3.c5, r3.c6 FROM (<the parent key's values>) AS r1(c1),
 *     LATERAL (<child, for r1's values>) AS r3(c4, c5, c6) [ORDER BY r1.c1, <child order>]
 *
 * The parent key columns `parentColumns` first (deliver.ts parentColumnsOf), then the child's heading. The parent's
 * rows are read as the set of their parent key values (ParentRows keys), each once, so DISTINCT is elided when the
 * facts prove the child unique per parent binding.
 *
 * The child is read as the CTE policy's attachmentRead decides, so no form derives it again for each parent row:
 *
 * - `perKey`: for each parent key, the child at its values (keyedRows), fixed inside a LATERAL derived table PostgreSQL
 *   never pulls up, each value carried into the nodes under it that read it (share/keyed.ts restrictionWalk): a child
 *   that folds by every column the Attach correlates (a Group whose keys hold them) is the fold of its parent's keys
 *   alone, `LATERAL (SELECT k, sum(…) FROM (<input>) WHERE k = r1.c2 GROUP BY k)` (aggregate/index.ts keyedGroup),
 *   where an index on the key reads its input per parent row; a grouped derived table is never flattened, so a
 *   correlation beside it is a join condition PostgreSQL keeps above the aggregate, which then reads every row of the
 *   child's relation (a grant's debited total folded every debit of every grant). A fold, a union or a join the child
 *   reads is read at the key too, the fold's keys below its aggregate, never a CTE of it derived whole for every
 *   parent at once and joined to each key beside (edullm's latest decision: the latest attempt of each session of its
 *   stage, a fold every attempt of the database fed). Any other child is its rows for the key under DISTINCT, which
 *   PostgreSQL never flattens either: flattened beside its parents' keys, the child was a join PostgreSQL planned as
 *   the child derived whole for each key, with every scan of a many-row table it estimates at one row (edullm's
 *   `versions`, every package's classifications derived for each of 183 heads).
 * - `take`: the take's one form, its probe per parent (R20, take/index.ts takeShape), LATERAL beside the parent keys'
 *   set and derived again for each of its rows, once a parent key by construction: the set holds each key once, and
 *   the take reads of its parents its correlation alone, every parent column the child reads (check/checker.ts take),
 *   each a column of the parent key. No cache of PostgreSQL's stands between them (a memoized loop, a bet on its
 *   statistics and its cache's size), which would meet every key new.
 */
export const pipelinedAttachment = (
	cx: LowerContext,
	attach: NodeOf<"Attach">,
	spine: ReadonlyArray<RelNode>,
	rows: ParentRows,
	facts: ShapeFacts,
	parentColumns: Heading
): PipelinedAttachment => {
	const child = attach.child
	const parent = parentKeysSource(cx, rows, parentColumns, { kind: "node", node: attach.id })
	/** Each parent key column with its expression over the parent's rows. */
	const keys = parentColumns.map((c) => ({ name: c.name, expr: parent.column(c.name) }))
	const parentMap: ColumnMap = new Map(keys.map((k) => [k.name, k.expr]))
	const env: Env = envOf(spine.map((n) => [n.id, parentMap] as const))
	const origin = { kind: "node", node: child.id } as const
	const read = attachmentRead(attach)
	/** The CTEs the part's query holds: the child's rows at each prefix value, where it is read so. */
	const ctes: Array<Cte> = []
	/**
	 * The part's rows: the parent keys beside the child at each (`perKey`), beside the take's form (`take`), or beside the
	 * child derived once, whole, and joined to them at its correlation (`whole`), its parent keys read through the parent's
	 * map and its child columns through its own.
	 */
	const part = ((): {
		readonly from: ReadonlyArray<FromItem>
		readonly child: ColumnMap
		readonly where: ReadonlyArray<Expr>
	} => {
		switch (read.kind) {
			case "perKey": {
				const prefix = attachmentPrefix(attach, (n) => cx.computedAt(n)) ?? []
				if (!isNonEmpty(prefix)) {
					const source = cx.wrapAs(
						keyedRows(cx, attach, env, parentMap, attach.correlation),
						child.heading,
						origin,
						true
					)
					return { from: [parent.item, source.item], child: source.map, where: [] }
				}
				/**
				 * The child at each distinct value of the prefix its parent keys hold whole (cte-policy attachmentPrefix), a
				 * range of its key read once a value, a MATERIALIZED CTE of the part's query, so its rows are derived once
				 * whatever join PostgreSQL places them in, where a derived table beside the parent keys was read again for
				 * each key on a nested loop's inner side; then joined to the parent keys on every column the attachment
				 * correlates.
				 */
				const keysAgain = parentKeysSource(cx, rows, parentColumns, {
					kind: "node",
					node: attach.id
				})
				const alias = cx.relationAlias(origin)
				const columns = mapNonEmpty(prefix, () => cx.supply.column(origin))
				const prefixRows = derived(
					namedQuery(
						select(
							distinctCore(
								mapNonEmpty(prefix, (c) => target(keysAgain.column(c.parent))),
								[keysAgain.item],
								undefined
							)
						),
						columns
					),
					alias,
					false
				)
				const prefixMap: ColumnMap = new Map(
					prefix.map(
						(c, i) => [c.parent, col(alias, defined(columns[i], "a prefix column"))] as const
					)
				)
				const source = cx.wrapAs(
					keyedRows(
						cx,
						attach,
						envOf(spine.map((n) => [n.id, prefixMap] as const)),
						prefixMap,
						prefix
					),
					child.heading,
					origin,
					true
				)
				const name = cx.relationAlias(origin)
				const cteColumns = cx.supply.columns(child.heading.map(() => origin))
				ctes.push({
					name,
					materialized: "MATERIALIZED",
					query: namedQuery(
						select(
							factSetCore(
								headingFacts(child.heading, source.map),
								[prefixRows, source.item],
								undefined
							)
						),
						cteColumns
					)
				})
				const childAlias = cx.relationAlias(origin)
				const childMap: ColumnMap = new Map(
					child.heading.map(
						(h, i) =>
							[
								h.name,
								col(childAlias, defined(cteColumns[i], "a child column's CTE column"))
							] as const
					)
				)
				return {
					from: [cteRefAs(name, childAlias), parent.item],
					child: childMap,
					where: correlationEqualities(cx, attach, child.heading, childMap, parentMap)
				}
			}
			case "take": {
				const source = cx.sourceAs(child, env, true)
				return {
					from: [parent.item, source.item],
					child: source.map,
					where: correlationEqualities(cx, attach, child.heading, source.map, parentMap)
				}
			}
			case "whole": {
				/**
				 * The child derived once for every parent, a derived table of its level no row before it correlates, read apart
				 * (LowerContext apart, its query fenced by OFFSET 0 where PostgreSQL would pull it up), joined to the parent
				 * keys at its correlation, which the binding decides alone (sql/bind.ts derivedEntry): a set join, the child
				 * the hash's inner read once (`#method`), so the join is O(N + P) whatever PostgreSQL estimates, where read per
				 * key it read every key's rows of an unkeyed range again for each; or the child read per parent where the
				 * parent rows bound the work (EntryRows): one row each, rows an index search reached where every stored read of
				 * the child's level reaches its rows through its own indexes (`#reaches` at `many`), or rows read whole where
				 * the correlation binds a whole key of each (`#reaches` at `key`), one row a key. Unfenced, a child as simple
				 * as a region's chain was pulled up into the parent keys' level, its stored reads joined to each key there:
				 * OnPs read whole, then again by its key at each row, was probed at every parent key on a column of three
				 * values, 4,444 rows for each of 13,333 keys (fuzz-c7b1-hang, 2026-12-08). Read through a level of its own, the
				 * child hid its stored reads from that rule.
				 */
				const source = cx.apart(child, env)
				return {
					from: [parent.item, source.item],
					child: source.map,
					where: correlationEqualities(cx, attach, child.heading, source.map, parentMap)
				}
			}
		}
	})()
	const childUnique = facts.childUniquePerParent(attach)
	const order = attachmentOrder(
		attach,
		parentColumns,
		childUnique.kind === "unproved" || attach.order === undefined
			? partialOrder
			: orderIsTotal(facts, attach.child, attach.order, child.heading)
	)
	const body =
		childUnique.kind === "unproved"
			? factSetCore(
					[...headingFacts(parentColumns, parentMap), ...headingFacts(child.heading, part.child)],
					part.from,
					conjunction(part.where)
				)
			: provedCore(
					"certified",
					concatNonEmpty(
						keys.map((k) => target(columnIn(parentMap, k.name))),
						headingTargets(child.heading, part.child)
					),
					part.from,
					conjunction(part.where)
				)
	return {
		query: withLeading(
			{
				...select(body),
				orderBy: attachmentItems(order, parentColumns, child.heading, parentMap, part.child)
			},
			ctes
		),
		rows: withLeading(select(body), ctes),
		order
	}
}
