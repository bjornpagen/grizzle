import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	concatNonEmpty,
	isNonEmpty,
	lastNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { unwrap } from "#compiler/core/canonical.ts"
import { type DeliverySpine, deliverySpine } from "#compiler/ir/dag.ts"
import {
	type CompletedOrder,
	type GroupOrders,
	type Heading,
	type NodeOf,
	type RelNode,
	sameCompletedOrder,
	soleOrder
} from "#compiler/ir/rel.ts"
import { withAdmission } from "#compiler/lower/conservative/admission.ts"
import {
	columnIn,
	correlationEqualities,
	emptyEnv,
	type Env,
	envOf,
	factSetCore,
	headingFacts,
	headingTargets,
	type LowerContext,
	nodeLabel,
	refuseStep,
	StatementParams,
	targetFacts
} from "#compiler/lower/conservative/context.ts"
import { lowerExpr } from "#compiler/lower/conservative/expr/index.ts"
import { bindLaterally } from "#compiler/lower/conservative/expr/lateral.ts"
import { keySetCore, noRowKeys, type RowKeys } from "#compiler/lower/conservative/keys.ts"
import { refineConservative } from "#compiler/lower/conservative/refined.ts"
import {
	completedOrderItems,
	completedSegments,
	orderItemsIn,
	orderOver
} from "#compiler/lower/conservative/take/order.ts"
import type {
	ConservativeProgram,
	ConservativeStatement,
	DeclaredParamSlot,
	DeliveredBreach,
	GroupMerge,
	PageParamSlot,
	ProgramDelivery
} from "#compiler/lower/conservative/types.ts"
import { armCores, setOperation } from "#compiler/lower/conservative/union/arms.ts"
import { columnType } from "#compiler/runtime/lower/columns.ts"
import {
	type AttachedTree,
	type DeliveredOrder,
	deliveredHeading,
	type ParentKeyColumn,
	statementOutput,
	type StatementRole,
	type StatementRoots,
	unordered
} from "#compiler/runtime/lower/tree.ts"
import { searchedOnly, storedOnly } from "#compiler/scalar/registry.ts"
import type {
	CountStar,
	Cte,
	Expr,
	FromItem,
	FromSource,
	OperandSelect,
	EmittedSql,
	Select,
	Target
} from "#compiler/sql/ast.ts"

import {
	and,
	col,
	conjunction,
	countStar,
	cteRef,
	derived,
	distinctCore,
	gt,
	keyedSet,
	lit,
	notExists,
	provedSelect,
	select,
	simpleSelect,
	target,
	types,
	unitTargets,
	windowOf
} from "#compiler/sql/build.ts"
import { costChosen, emit } from "#compiler/sql/emit.ts"
import {
	namedQuery,
	type NameOrigin,
	type NameSupply,
	renameToPublicHeading
} from "#compiler/sql/naming.ts"

/**
 * A statement's query, its outermost output renamed to `names`, the public heading's, under `supply`'s names: the AST
 * the statement keeps (printedStatement), and a composed statement's, which nothing prints (shapes/index.ts
 * OptimizedDelivery, its text sql/emit.ts unprintedText).
 */
export const deliveredStatement = (
	query: Select,
	names: ReadonlyArray<string>,
	supply: NameSupply
): Select => unwrap(renameToPublicHeading(bindLaterally(query, supply), names))

/**
 * A statement's query, its outermost output renamed to `names`, the public heading's, and printed under `supply`'s
 * names: the AST the statement keeps and the SQL it runs.
 */
const printedStatement = (
	query: Select,
	names: ReadonlyArray<string>,
	supply: NameSupply
): { readonly ast: Select; readonly sql: EmittedSql } => {
	const ast = deliveredStatement(query, names, supply)
	return { ast, sql: unwrap(emit(ast, supply.map(), costChosen)) }
}

/** Whether two heading groups' orders are one: each group's the same. */
const sameOrders = (a: GroupOrders, b: GroupOrders): boolean =>
	a.length === b.length &&
	a.every((o, i) => sameCompletedOrder(o, defined(b[i], "a group's order")))

/**
 * How a plan bounds and orders its heading groups: not at all; in the ordered result's orders; by an uncorrelated
 * take, k per group in its group's completed order, the ordered result's when there is one, being the same; or by a
 * take and then in the ordered result's orders, which differ from the take's.
 */
type GroupBound =
	| { readonly kind: "none" }
	| { readonly kind: "order"; readonly orders: GroupOrders }
	| { readonly kind: "take"; readonly take: NodeOf<"Take"> }
	| {
			readonly kind: "takeThenOrder"
			readonly take: NodeOf<"Take">
			readonly orders: GroupOrders
	  }

/**
 * How the runtime merges the heading-group statements of a plan: as they come, in its order, by its take, or by its
 * take then in its order.
 */
const groupMerge = (plan: HeterogeneousPlan): GroupMerge => {
	const b = plan.bound
	switch (b.kind) {
		case "none":
			return { kind: "concat" }
		case "order":
			return { kind: "order", orders: b.orders }
		case "take":
			return { kind: "take", bound: b.take.bound, take: b.take.orders }
		case "takeThenOrder":
			hostOrdered(plan.union, b.orders, nodeLabel(b.take))
			return {
				kind: "takeThenOrder",
				bound: b.take.bound,
				take: b.take.orders,
				orders: b.orders
			}
	}
}

/**
 * Refuses a take ordered again over heading groups whose delivery order `orders` holds bytes or a search document: the
 * runtime orders the kept rows again itself (adapter/reader/run.ts mergedRows), two rows of one group by every key of
 * their group's order, and the host never reads such a field as an order's value (scalar/registry.ts breaksTies), which
 * only a keyless heading's completion appends, where the union's fields every group holds hold no key of it.
 */
const hostOrdered = (union: NodeOf<"Union">, orders: GroupOrders, at: string): void => {
	for (const [gi, order] of orders.entries()) {
		const heading = defined(union.groups[gi], "a heading group of the union").heading
		for (const k of order.keys) {
			const type = columnType(heading, k.column)
			if (storedOnly(type) || searchedOnly(type)) {
				refuseStep(
					"UnsupportedOperation",
					at,
					`ordering: a take over a union of several headings ordered again compares two rows of one heading group by ${k.column}, of a type the host never compares; retain a key of the union in each arm's find`
				)
			}
		}
	}
}

/**
 * How the runtime combines the heading-group statements of a heterogeneous union delivered per group.
 *
 * Statement scheduling: the statements a query's result is delivered by.
 *
 * - The root's set is one main statement: its query, read as a derived table, renamed to the public heading in the
 *   outermost SELECT only, with ORDER BY when the root is an ordered result.
 * - A heterogeneous union delivered to the host is one statement per heading group, each with the group's full
 *   heading, each a part of the program's one statement, never one relation of the union padded to every group's
 *   columns. A take over it takes k per group
 *   in the completed common order, and the runtime merges the groups on that order and keeps k; the
 *   program's `merge` says how, the take's order apart from the delivery order. Attachments and filters above the union
 *   apply per group (heterogeneousPlan); any other node over it, which would deliver only the common heading, is
 *   refused.
 * - Each attachment is one more statement, a part after its parent's of the program's one statement
 *   (shapes/index.ts partedConservative), so both read one snapshot. It
 *   computes the set of its parent key's values in its parent's rows again, as a derived table of its own
 *   (parentKeysSource), and selects, for every parent key, the child's facts correlated to it: the parent key columns
 *   first, then the child's heading. Attachments nest; a child's own attachments compute the child statement's key
 *   set the same way, from its parent key's set, so a statement computes no column of any statement above it but the
 *   keys that lead to its own.
 *
 * Why the recomputed key set is the delivered rows'. Each recomputation is the parent's own query, lowered again from
 * the same nodes and projected to the parent key: every take in it bounds by a completed total order, so it keeps the
 * same facts whatever the plan, and every scalar is immutable or stable, so its values are those of the parent
 * statement in the one snapshot and transaction both run in. The child reads only the parent key (parentColumnsOf:
 * its correlation and every parent column it reads), so the children of a parent row are those of its key, and the
 * statement's rows, each parent key with each of its children, are the same over the key set as over the parent's
 * rows. The key set holds each key once, so a DISTINCT the child statement omits on the facts' word omits nothing. A
 * parent that delivers no row gives the child statement no row, which is its answer.
 *
 * The attachments a statement delivers are those of its rows' spine (dag.ts deliverySpine): the chain of nodes whose
 * rows are their input's rows under the same heading (keptRowsOf, a page and a law's violation query included, and a
 * union of one arm). A valid DAG holds no delivery node off its root's spine, so every attachment a statement's rows
 * reach is on it. A union of several arms whose arms attach is refused: a fact of the union may come from several
 * arms, so which arm's attachments it carries is not determined.
 */
export const headingGroupsDelivery = (plan: HeterogeneousPlan): ProgramDelivery => ({
	kind: "headingGroups",
	discriminant: plan.union.discriminant,
	heading: plan.union.heading,
	merge: groupMerge(plan)
})

/** A heterogeneous union delivered per heading group, with the nodes above it that apply per group. */
export interface HeterogeneousPlan {
	readonly union: NodeOf<"Union">
	/** The nodes between the delivery and the union, outermost first; their rows are the union's. */
	readonly spineNodes: ReadonlyArray<RelNode>
	readonly attachments: ReadonlyArray<NodeOf<"Attach">>
	/** Outermost first. */
	readonly filters: ReadonlyArray<NodeOf<"Filter">>
	readonly bound: GroupBound
}

/**
 * The order the statement of heading group `gi` of a plan delivers its rows in: its group's of the ordered result's
 * orders, else of the take's, else none.
 */
export const groupOrder = (plan: HeterogeneousPlan, gi: number): CompletedOrder | undefined => {
	const b = plan.bound
	switch (b.kind) {
		case "none":
			return undefined
		case "order":
		case "takeThenOrder":
			return defined(b.orders[gi], "a heading group's order")
		case "take":
			return defined(b.take.orders[gi], "a heading group's order")
	}
}

/** The take that bounds every group of a plan by k, if any. */
export const groupTake = (plan: HeterogeneousPlan): NodeOf<"Take"> | undefined => {
	const b = plan.bound
	switch (b.kind) {
		case "none":
		case "order":
			return undefined
		case "take":
		case "takeThenOrder":
			return b.take
	}
}

interface Spine {
	/** The nodes whose rows are the delivered rows, under the delivered heading's column names. */
	readonly nodes: ReadonlyArray<RelNode>
	readonly attachments: ReadonlyArray<NodeOf<"Attach">>
}

/**
 * A heading group's rows `rel` of heading `heading` under the plan's filters, which apply per group, each read where the
 * spine and the union stand: `rows` of the group's targets from its rows, where every filter holds; `rel` itself where
 * the plan has none.
 */
export const filteredGroup = (
	cx: LowerContext,
	plan: HeterogeneousPlan,
	rel: Select,
	heading: Heading,
	rows: (targets: NonEmptyReadonlyArray<Target>, from: FromSource, where: Expr) => Select
): Select => {
	const filters = plan.filters
	if (!isNonEmpty(filters)) {
		return rel
	}
	const input = cx.wrap(rel, heading, { kind: "node", node: lastNonEmpty(filters).id })
	const scope: Env = envOf([...plan.spineNodes, plan.union].map((n) => [n.id, input.map] as const))
	return rows(
		headingTargets(heading, input.map),
		input.item,
		and(mapNonEmpty(filters, (f) => lowerExpr(cx, f.pred, scope)))
	)
}

/**
 * The union of several heading groups a spine ends at, whose rows under their heading are the spine's, or undefined
 * where the spine ends elsewhere.
 */
const heterogeneousUnion = (spine: DeliverySpine): NodeOf<"Union"> | undefined => {
	const union = spine.arms?.union
	return union !== undefined && union.groups.length > 1 ? union : undefined
}

/**
 * Delivered rows as a later statement reads them: their heading, and the set of values they hold of a few of its
 * columns, computed again in that statement.
 */
export interface ParentRows {
	/** The delivered relation's heading, whose columns an attachment correlates on. */
	readonly heading: Heading
	/**
	 * The distinct values of the columns `demand` of the delivered rows, lowered inside the statement being lowered: one
	 * output column per demanded one, in its order, the private unit column for none. Nothing else of the rows, nor
	 * of the rows they are attached to, is computed.
	 */
	readonly keys: (demand: Heading) => OperandSelect
}

/** The parent columns a child reads itself: its outer references to a node of the delivered rows' spine. */
const parentColumnsRead = (
	cx: LowerContext,
	attach: NodeOf<"Attach">,
	spine: ReadonlyArray<RelNode>
): ReadonlySet<string> => {
	const spineNodes = new Set(spine.map((n) => n.id))
	return new Set(
		[...cx.freeRefs(attach.child)].flatMap(([ref, columns]) =>
			spineNodes.has(ref) ? [...columns] : []
		)
	)
}

/**
 * The parent columns a child reads, an attachment statement's parent key: its correlation, and those it reads itself,
 * in the delivered heading's order, each at its position there. Each is a column of the delivered heading: every node
 * of the spine keeps the rows, and so the columns, of the node it reads (rel.ts keptRowsOf; a union of one arm has its
 * arm's), so the parent the correlation names and every spine node the child reads have the delivered heading's
 * columns (valid DAG).
 */
export const parentColumnsOf = (
	cx: LowerContext,
	attach: NodeOf<"Attach">,
	spine: ReadonlyArray<RelNode>,
	delivered: Heading
): ReadonlyArray<ParentKeyColumn> => {
	const needed = new Set([
		...attach.correlation.map((c) => c.parent),
		...parentColumnsRead(cx, attach, spine)
	])
	return delivered.flatMap((c, at) =>
		needed.has(c.name) ? [{ name: c.name, type: c.type, at }] : []
	)
}

/**
 * The parent key `parentKey`'s values in the parent's rows, a derived table of the statement being lowered (ParentRows
 * keys), and each parent key column's expression over it: the attachment reads its parents' keys in its own statement.
 */
export const parentKeysSource = (
	cx: LowerContext,
	rows: ParentRows,
	parentKey: Heading,
	origin: NameOrigin
): { readonly item: FromItem; readonly column: (name: string) => Expr } => {
	const source = cx.wrap(rows.keys(parentKey), parentKey, origin)
	return {
		item: source.item,
		/** A parent key column, which parentColumnsOf read from the delivered heading. */
		column: (name) => columnIn(source.map, name)
	}
}

/**
 * The distinct values of `demand`'s columns of the rows `query` delivers under `heading` (ParentRows keys): read as they
 * are where `keys` proves the rows a set over those columns (keys.ts DeliveredKey), so no value repeats, and through
 * DISTINCT where it proves nothing, under PostgreSQL's equality, as the host meets a parent and its children
 * (adapter/reader/execution.ts keyOf, a float's -0 and +0 one key): a key set, never delivered as facts.
 */
const keysOf = (
	cx: LowerContext,
	query: OperandSelect,
	heading: Heading,
	origin: NameOrigin,
	demand: Heading,
	keys: RowKeys
): Select => {
	const source = cx.wrap(query, heading, origin)
	const targets = headingTargets(demand, source.map)
	return select(keySetCore(keys(demand.map((c) => c.name)), targets, [source.item], undefined))
}

/**
 * The statement `query` of an attachment that delivers its child as a bare child or an option, in a read-back, which
 * checks that type itself (types.ts ReadBackLowering); any other statement as it is. Its output columns are the parent
 * key `parentKey`, then the child's of heading `child`, and `rows` are the parent's rows.
 *
 *   WITH "rv"("c7", "c8", "c9") AS MATERIALIZED (
 *     SELECT "r5"."c4", "r5"."c6", count(*) OVER (PARTITION BY "r5"."c4") FROM (<the statement>) AS "r5"("c4", "c6")
 *   ), "rw"(...) AS (
 *     SELECT 5, '21Z01', 'one', <DETAIL> FROM "rv" WHERE "rv"."c9" > 1
 *     UNION ALL SELECT 5, '21Z01', 'one', <DETAIL> FROM (<the parent's rows>) AS "r10"("c11", "c12")
 *       WHERE NOT EXISTS (SELECT 1 FROM "rv" WHERE "rv"."c7" = "r10"."c12")
 *     ORDER BY ... LIMIT 1
 *   )
 *   SELECT "rv"."c7", "rv"."c8" FROM "rv" WHERE NOT EXISTS (SELECT 1 FROM "rw" WHERE "s"."__refuse"(...))
 *
 * Each parent key's children are counted as the host groups the rows: the statement's rows after its DISTINCT, by the
 * parent key's native equality, which is the host's stitch identity, since every value has one form on the host and
 * no reading grizzle emits sees a display scale (packages/grizzle/src/adapter/reader/execution.ts stitches by each
 * carrier's cell text). More than one breaks either type; a bare child also needs one at every parent key
 * of the parent's rows, computed again, since a parent without a child has no row here. A bare child and an option
 * have no order, so the statement has no ORDER BY to keep.
 */
export const checkedAttachment = (
	cx: LowerContext,
	attach: NodeOf<"Attach">,
	query: Select,
	parentKey: Heading,
	child: Heading,
	rows: ParentRows
): Select => {
	const readBack = cx.options.subject
	if (readBack.kind !== "readBack" || attach.delivered === "array") {
		return query
	}
	const delivered = attach.delivered
	const origin = { kind: "node", node: attach.id } as const
	const inner = cx.relationAlias(origin)
	const rv = cx.relationAlias(origin)
	const column = (c: Heading[number]) => ({
		...c,
		inner: cx.supply.column(origin),
		kept: cx.supply.column(origin)
	})
	const keys = parentKey.map(column)
	const columns = [...keys, ...deliveredHeading(child).map(column)]
	const count = cx.supply.column(origin)
	const children: CountStar = {
		...countStar(),
		over: windowOf(
			keys.map((c) => col(inner, c.inner)),
			[]
		)
	}
	const kept: Cte = {
		name: rv,
		materialized: "MATERIALIZED",
		query: namedQuery(
			simpleSelect(
				[...columns.map((c) => target(col(inner, c.inner))), target(children)],
				[
					derived(
						namedQuery(
							query,
							columns.map((c) => c.inner)
						),
						inner,
						false
					)
				],
				undefined
			),
			[...columns.map((c) => c.kept), count]
		)
	}
	const many: DeliveredBreach = {
		from: cteRef(rv),
		when: gt(col(rv, count), lit.int(1, types.integer)),
		delivered,
		key: keys.map((c) => ({ field: c.name, expr: col(rv, c.kept), type: c.type }))
	}
	const none = (): DeliveredBreach => {
		const parent = parentKeysSource(cx, rows, parentKey, origin)
		const matches = keys.map((c) => cx.equal(c.type, col(rv, c.kept), parent.column(c.name)))
		return {
			from: parent.item,
			when: notExists(
				simpleSelect([target(lit.int(1, types.integer))], [cteRef(rv)], conjunction(matches))
			),
			delivered,
			key: keys.map((c) => ({ field: c.name, expr: parent.column(c.name), type: c.type }))
		}
	}
	const raised = readBack.breach(cx, delivered === "one" ? [many, none()] : [many])
	return {
		...provedSelect(
			"keyed",
			columns.map((c) => target(col(rv, c.kept))),
			[cteRef(rv)],
			raised.guard()
		),
		with: { ctes: [kept, raised.cte], recursive: false }
	}
}

/**
 * The parent rows of a rows statement delivering `origin`'s rows of heading `heading`, read by `rel` (lowered again in
 * the conservative baseline, read where the statement holds them in the optimized delivery, shapes/index.ts #held),
 * and what `keys` proves of their keys (keys.ts RowKeys).
 */
export const statementRows = (
	cx: LowerContext,
	heading: Heading,
	origin: RelNode,
	rel: () => OperandSelect,
	keys: RowKeys
): ParentRows => ({
	heading,
	keys: (demand) => keysOf(cx, rel(), heading, { kind: "node", node: origin.id }, demand, keys)
})

/** One heading group of a heterogeneous union. */
type HeadingGroup = NodeOf<"Union">["groups"][number]

/**
 * One attachment statement's rows in its delivery order, the parent key columns then the child's, and the key sets of
 * its rows, for a later statement that computes them again.
 */
interface AttachmentQuery {
	readonly delivered: Select
	/** The output columns its ORDER BY orders by: the parent key's, then the child's order (DeliveredOrder). */
	readonly order: DeliveredOrder
	readonly keys: (demand: Heading) => Select
	readonly parentKey: ReadonlyArray<ParentKeyColumn>
}

/** A delivery's order over `heading`: a completed order, completed by the heading (completedSegments), or none. */
const deliveryOrder = (order: CompletedOrder | undefined, heading: Heading): DeliveredOrder =>
	order === undefined ? unordered : completedSegments(order, heading)

/**
 * What every delivery over `cx` reads: each statement begun with placeholders of its own, a declared parameter's or one
 * of `Own` its caller allocates (a page's fills), which the statement it emits holds; a delivery's spine; the plan of a
 * heterogeneous union delivered per heading group; and the refusal of an attachment of several headings.
 */
export class Delivery<Own extends PageParamSlot = never> {
	readonly cx: LowerContext

	#params: StatementParams<Own>

	constructor(cx: LowerContext) {
		this.cx = cx
		this.#params = new StatementParams<Own>()
		cx.beginStatement(this.#params)
	}

	/** The placeholders of the statement being lowered. */
	get params(): StatementParams<Own> {
		return this.#params
	}

	/** The next statement, with fresh names and placeholders; names and placeholders never cross statements. */
	beginStatement(): void {
		this.#params = new StatementParams<Own>()
		this.cx.beginStatement(this.#params)
	}

	/**
	 * SELECT <columns> FROM (<rel>) AS r(...) ORDER BY <items>: a relation delivered as the statement's rows, in the order
	 * `order` names of its columns (DeliveredOrder); none for a heading of no column, whose one row has no order.
	 */
	deliveredSelect(
		rel: OperandSelect,
		heading: Heading,
		origin: RelNode,
		order: DeliveredOrder
	): Select {
		const source = this.cx.wrap(rel, heading, { kind: "node", node: origin.id })
		return {
			...select(
				keyedSet(headingTargets(heading, source.map), [source.item], undefined, "a delivery")
			),
			orderBy: heading.length === 0 ? [] : orderItemsIn(order, heading, source.map)
		}
	}

	/**
	 * The spines whose attachments heading group `group` of the plan's union carries: the union's, its attachments above
	 * it, then its one arm's where it has one. A group of several arms is refused where an arm carries an attachment.
	 */
	groupSpines(plan: HeterogeneousPlan, group: HeadingGroup): NonEmptyReadonlyArray<Spine> {
		const above: Spine = { nodes: [...plan.spineNodes, plan.union], attachments: plan.attachments }
		const [only, ...others] = group.arms
		if (others.length === 0) {
			return [above, this.spine(only)]
		}
		for (const arm of group.arms) {
			if (this.spine(arm).attachments.length > 0) {
				refuseStep(
					"UnsupportedOperation",
					nodeLabel(plan.union),
					`attachments on the arm ${arm.id} of a heading group of several arms`
				)
			}
		}
		return [above]
	}

	/** The delivered rows from `start` (dag.ts deliverySpine) and the attachments on them. */
	spine(start: RelNode): Spine {
		const s = deliverySpine(start)
		this.#refuseArmAttachments(s)
		return { nodes: s.nodes, attachments: s.attachments.map((a) => a.attach) }
	}

	/** Refuses an attachment on an arm of the union of several arms a spine ends at, an arm's own union first. */
	#refuseArmAttachments(s: DeliverySpine): void {
		if (s.arms === undefined) {
			return
		}
		const { union, spines } = s.arms
		for (const arm of spines) {
			this.#refuseArmAttachments(arm)
			if (arm.attachments.length > 0) {
				refuseStep(
					"UnsupportedOperation",
					nodeLabel(union),
					`attachments on the arm ${arm.nodes[0].id} of a union of several arms, whose facts may come from several arms`
				)
			}
		}
	}

	/**
	 * The heterogeneous union a delivered relation's rows come from, through the nodes that keep its rows' headings,
	 * or undefined when its rows do not come from one. Delivered to the host, each heading group is one statement,
	 * so the rows above the union must be computable per group:
	 *
	 * - an attachment, which never changes its parent's rows, runs against every group statement, reading the common
	 *   columns it correlates on;
	 * - a filter, whose predicate reads the common columns, applies to every group;
	 * - an uncorrelated take bounds every group by k in its completed order, and the runtime merges the groups on that
	 *   order and keeps k; a filter above the take would apply after the overall bound, which no group
	 *   can see, so it is refused;
	 * - an ordered result orders each group's rows and the merged delivery.
	 *
	 * Any other node between the delivery and the union (a semi-join, anti-join, intersection or difference over it, a
	 * correlated take, a second take or order) would deliver only the common heading, dropping each group's own columns,
	 * so it is refused.
	 *
	 * The spine's nodes above the union, outermost first.
	 */
	heterogeneousPlan(root: RelNode): HeterogeneousPlan | undefined {
		const spine = deliverySpine(root)
		const union = heterogeneousUnion(spine)
		if (union === undefined) {
			return undefined
		}
		const spineNodes = spine.nodes.slice(0, -1)
		const attachments: Array<NodeOf<"Attach">> = []
		const filters: Array<NodeOf<"Filter">> = []
		let bound: GroupBound = { kind: "none" }
		/** Whether `node` applies per group, recording it. */
		const below = (node: RelNode): boolean => {
			switch (node.kind) {
				case "Attach":
					attachments.push(node)
					return true
				case "Filter":
					filters.push(node)
					return true
				case "OrderedResult":
					if (bound.kind !== "none" || filters.length > 0) {
						return false
					}
					bound = { kind: "order", orders: node.orders }
					return true
				case "Take":
					if (
						node.correlation.length > 0 ||
						filters.length > 0 ||
						bound.kind === "take" ||
						bound.kind === "takeThenOrder"
					) {
						return false
					}
					bound =
						bound.kind === "none" || sameOrders(bound.orders, node.orders)
							? { kind: "take", take: node }
							: { kind: "takeThenOrder", take: node, orders: bound.orders }
					return true
				case "Base":
				case "Closed":
				case "Context":
				case "InputSet":
				case "Delta":
				case "MatchRegion":
				case "ProjectSet":
				case "SemiJoin":
				case "AntiJoin":
				case "MarkJoin":
				case "Union":
				case "Intersect":
				case "Difference":
				case "Group":
				case "Produce":
				case "Recursive":
				case "SelfRef":
				case "ApproximateNearest":
				case "Forbid":
				case "Window":
				case "Step":
				case "OrderedSetAggregate":
				case "Call":
					return false
			}
		}
		for (const node of spineNodes) {
			if (!below(node)) {
				refuseStep(
					"UnsupportedOperation",
					nodeLabel(node),
					`delivering the heterogeneous union ${union.id} through ${node.kind}: each heading group is one statement, and only attachments, filters below one uncorrelated take, and one ordered result above them apply per group`
				)
			}
		}
		return { union, spineNodes, attachments, filters, bound }
	}

	/**
	 * One attachment statement delivers one heading, so an attachment whose child's spine ends at a union of several
	 * heading groups is refused, whichever delivery lowers it.
	 */
	oneHeadingAttached(attach: NodeOf<"Attach">): void {
		const heterogeneous = heterogeneousUnion(deliverySpine(attach.child))
		if (heterogeneous !== undefined) {
			refuseStep(
				"UnsupportedOperation",
				nodeLabel(attach),
				`an attached heterogeneous union ${heterogeneous.id} delivered per heading group; one attachment statement delivers one heading`
			)
		}
	}
}

/**
 * A conservative delivery, the oracles' baseline: a statement per delivered relation, each attachment's computing its
 * parent key's set again itself, which shapes/index.ts partedConservative makes the parts of one statement. The
 * optimized delivery shares only Delivery's spine, heading-group plan and placeholders, and builds its own parts
 * (shapes/index.ts OptimizedDelivery).
 */
export class ConservativeDelivery<Own extends PageParamSlot = never> extends Delivery<Own> {
	/**
	 * One statement delivering a relation of heading `rows` after the columns its role puts first, printed by sql/emit
	 * after renaming the outermost output to the output's names (statementOutput). A zero-column relation delivers its
	 * private unit column.
	 */
	statement(
		query: Select,
		rows: Heading,
		role: StatementRole,
		order: DeliveredOrder
	): ConservativeStatement<DeclaredParamSlot | Own> {
		const output = statementOutput(role, rows, [])
		return {
			role,
			...printedStatement(
				withAdmission(
					this.cx,
					refineConservative(this.cx, query, { role, heading: rows, order }, rows.length === 0)
				),
				output.names,
				this.cx.supply
			),
			params: [...this.params.slots],
			heading: rows,
			order
		}
	}

	/**
	 * SELECT <columns> FROM (<rel>) AS r(...) [ORDER BY ...]: a relation delivered as the statement's rows, in the order
	 * `order` names (deliveryOrder).
	 */
	delivered(rel: OperandSelect, heading: Heading, origin: RelNode, order: DeliveredOrder): Select {
		return this.deliveredSelect(rel, heading, origin, order)
	}

	/** One statement per heading group, each with its attachments' statements (groupStatement, groupAttachments). */
	groups(plan: HeterogeneousPlan): StatementRoots<ConservativeStatement<DeclaredParamSlot | Own>> {
		return mapNonEmpty(plan.union.groups, (group, gi) => {
			const built = this.groupStatement(plan, gi, group)
			return {
				statement: built.statement,
				attachments: this.groupAttachments(
					plan,
					group,
					statementRows(this.cx, group.heading, plan.union, built.rel, noRowKeys)
				)
			}
		})
	}

	/**
	 * The statement of heading group `gi`, in a statement of its own: the group's arms, filtered by the plan's filters,
	 * bounded by k in the take's completed order, and delivered in the plan's order, or the take's when it has none; and
	 * the group's rows, which its attachments compute again.
	 */
	groupStatement(
		plan: HeterogeneousPlan,
		gi: number,
		group: HeadingGroup
	): {
		readonly statement: ConservativeStatement<DeclaredParamSlot | Own>
		readonly rel: () => Select
	} {
		const { union } = plan
		const take = groupTake(plan)
		this.beginStatement()
		/** The group's rows, lowered in the statement being lowered: its own, or an attachment's recomputing them. */
		const rel = (): Select => {
			let rows = filteredGroup(
				this.cx,
				plan,
				setOperation("UNION", armCores(this.cx, group.arms, group.heading, emptyEnv)),
				group.heading,
				(targets, from, where) =>
					select(factSetCore(targetFacts(group.heading, targets), [from], where))
			)
			if (take !== undefined) {
				const bounded = this.cx.wrap(rows, group.heading, { kind: "node", node: take.id })
				rows = {
					...select(
						factSetCore(headingFacts(group.heading, bounded.map), [bounded.item], undefined)
					),
					orderBy: completedOrderItems(
						defined(take.orders[gi], "a heading group's order"),
						group.heading,
						bounded.map
					),
					limit: this.cx.boundExpr(take.bound)
				}
			}
			return rows
		}
		const order = deliveryOrder(groupOrder(plan, gi), group.heading)
		const query = this.delivered(rel(), group.heading, union, order)
		const statement = this.statement(
			query,
			group.heading,
			{ kind: "headingGroup", group: gi },
			order
		)
		return { statement, rel }
	}

	/**
	 * The attachments of a placed heading group's statement: those above the union, then those of the group's single
	 * arm.
	 */
	groupAttachments(
		plan: HeterogeneousPlan,
		group: HeadingGroup,
		rows: ParentRows
	): ReadonlyArray<AttachedTree<ConservativeStatement<DeclaredParamSlot | Own>>> {
		return this.groupSpines(plan, group).flatMap((spine) => this.attachments(spine, rows))
	}

	attachments(
		spine: Spine,
		rows: ParentRows
	): ReadonlyArray<AttachedTree<ConservativeStatement<DeclaredParamSlot | Own>>> {
		return spine.attachments.map((attach) => this.attachment(attach, spine, rows))
	}

	/**
	 * The children of one attachment, for every parent row, as a statement of its own.
	 *
	 * The child's own attachments read this statement's rows, the child columns after the parent key, computing
	 * them again in their own statements.
	 */
	attachment(
		attach: NodeOf<"Attach">,
		spine: Spine,
		rows: ParentRows
	): AttachedTree<ConservativeStatement<DeclaredParamSlot | Own>> {
		const cx = this.cx
		const child = attach.child
		this.oneHeadingAttached(attach)
		this.beginStatement()
		const built = this.attachmentQuery(attach, spine, rows)
		const query = checkedAttachment(
			cx,
			attach,
			built.delivered,
			built.parentKey,
			child.heading,
			rows
		)
		const statement = this.statement(
			query,
			child.heading,
			{ kind: "attachment", parentKey: built.parentKey },
			built.order
		)
		const attachments = this.attachments(this.spine(attach.child), {
			heading: child.heading,
			keys: (demand) => this.attachmentQuery(attach, spine, rows).keys(demand)
		})
		return { statement, attach, attachments }
	}

	/**
	 * The query of one attachment statement in the statement being lowered: for every parent key of its parent's rows,
	 * whose set is computed again here (parentKeysSource), the child's facts correlated to it, the parent key columns
	 * first; and the key sets of its rows.
	 */
	attachmentQuery(attach: NodeOf<"Attach">, spine: Spine, rows: ParentRows): AttachmentQuery {
		const cx = this.cx
		const child = attach.child
		const parentKey = parentColumnsOf(cx, attach, spine.nodes, rows.heading)
		const parent = parentKeysSource(cx, rows, parentKey, { kind: "node", node: attach.id })
		const parentExprs = parentKey.map((c) => ({
			name: c.name,
			type: c.type,
			expr: parent.column(c.name)
		}))
		const parentMap = new Map<string, Expr>(parentExprs.map((p) => [p.name, p.expr]))
		const env: Env = envOf(spine.nodes.map((n) => [n.id, parentMap] as const))
		const source = cx.sourceAs(attach.child, env, true)
		const where = conjunction(
			correlationEqualities(cx, attach, child.heading, source.map, parentMap)
		)
		const from = [parent.item, source.item]
		const parentFacts = parentExprs.map((p) => ({ target: target(p.expr), type: p.type }))
		const order: DeliveredOrder =
			attach.order === undefined
				? unordered
				: [
						{
							by: "values",
							keys: parentKey.map((c) => ({ side: "key", column: c.name, direction: "asc" }))
						},
						...completedSegments(attach.order, child.heading)
					]
		const orderBy = orderOver(order, (key) =>
			key.side === "key"
				? { expr: columnIn(parentMap, key.column), type: columnType(parentKey, key.column) }
				: { expr: columnIn(source.map, key.column), type: columnType(child.heading, key.column) }
		).map((o) => o.item)
		/**
		 * The parent keys, one zero of each value as their key set holds them (keysOf), each with its child's facts, a set
		 * of them by their identity; a child of no column, the parent keys beside the unit relation's column.
		 */
		const delivered = isNonEmpty(child.heading)
			? factSetCore([...parentFacts, ...headingFacts(child.heading, source.map)], from, where)
			: distinctCore(
					concatNonEmpty(
						parentFacts.map((p) => p.target),
						unitTargets
					),
					from,
					where
				)
		return {
			delivered: { ...select(delivered), orderBy },
			order,
			keys: (demand) =>
				select(
					keySetCore(
						noRowKeys(demand.map((c) => c.name)),
						headingTargets(demand, source.map),
						from,
						where
					)
				),
			parentKey
		}
	}

	/** The program delivering `root`'s rows, its attachments' and its heading groups', a statement each. */
	program(root: RelNode): ConservativeProgram<DeclaredParamSlot | Own> {
		const plan = this.heterogeneousPlan(root)
		if (plan !== undefined) {
			return { roots: this.groups(plan), delivery: headingGroupsDelivery(plan) }
		}
		const order = root.kind === "OrderedResult" ? soleOrder(root.orders) : undefined
		const rows = root.kind === "OrderedResult" ? root.input : root
		this.beginStatement()
		const rel = (): OperandSelect => this.cx.lower(rows, emptyEnv)
		const delivered = deliveryOrder(order, rows.heading)
		const query = this.delivered(rel(), rows.heading, rows, delivered)
		const statement = this.statement(query, rows.heading, { kind: "main" }, delivered)
		const attachments = this.attachments(
			this.spine(rows),
			statementRows(this.cx, rows.heading, rows, rel, noRowKeys)
		)
		return { roots: [{ statement, attachments }], delivery: { kind: "rows" } }
	}
}
