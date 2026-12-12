import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { approximatePageMisuse, misuseGap } from "#compiler/check/approximate/provenance.ts"
import { canonicalEquals, catchRefusal, unwrap } from "#compiler/core/canonical.ts"
import { type CompileError, malformedBy, reportedAt } from "#compiler/core/errors.ts"
import { type FieldName, statedFieldName } from "#compiler/core/field-name.ts"
import { childLoc, SourceLoc } from "#compiler/core/loc.ts"
import { opposite } from "#compiler/core/order.ts"
import type { QueryDesc } from "#compiler/ir/desc.ts"
import { contextAdmits } from "#compiler/ir/evidence.ts"
import { type Narrowing, unnarrowed } from "#compiler/ir/narrowing.ts"
import type { PhysicalNames } from "#compiler/ir/physical.ts"
import type { LogicalQuery, PageFill, SizeFill } from "#compiler/ir/products.ts"
import {
	type CompletedOrder,
	type GroupOrders,
	type Heading,
	type HeadingGroup,
	type NodeOf,
	type OrderKey,
	type RelNode,
	soleOrder
} from "#compiler/ir/rel.ts"
import {
	analyzeLogical,
	keptNodes,
	type LogicalEnv,
	orderSubjectOf,
	queryEvidence
} from "#compiler/logical/annotate.ts"
import { completeGroups } from "#compiler/logical/order.ts"
import {
	carriesNothing,
	columnIn,
	type ColumnMap,
	emptyEnv,
	equalTo,
	evaluatedAsItStands,
	factSetCore,
	headingTargets,
	keptEnv,
	LowerContext,
	nodeLabel,
	refuseSearch,
	refuseFault,
	refuseGap,
	restrictedEnv,
	type StatementParams,
	targetFacts
} from "#compiler/lower/conservative/context.ts"

import {
	ConservativeDelivery,
	type Delivery,
	filteredGroup,
	type ParentRows,
	statementRows
} from "#compiler/lower/conservative/deliver.ts"
import { dispatchNode } from "#compiler/lower/conservative/dispatch.ts"
import { lowerExpr } from "#compiler/lower/conservative/expr/index.ts"
import { noRowKeys } from "#compiler/lower/conservative/keys.ts"
import {
	completedSegments,
	orderItemsIn,
	orderSegmentsOf,
	sharedOrder
} from "#compiler/lower/conservative/take/order.ts"
import type {
	ConservativeOptions,
	ConservativeStatement,
	PageParamSlot,
	PageStatementSlot
} from "#compiler/lower/conservative/types.ts"
import { armCores, setOperation } from "#compiler/lower/conservative/union/arms.ts"
import type { CtePlan } from "#compiler/lower/optimize/cte-policy/index.ts"
import type { DedupPlan } from "#compiler/lower/optimize/dedup/plan.ts"
import {
	type DeliveredPart,
	OptimizedDelivery,
	optimizedDispatch,
	type PartedStatement,
	partedConservative,
	ShapeState,
	withBoundary
} from "#compiler/lower/shapes/index.ts"
import {
	asItStands,
	type Drive,
	driverBounds,
	type PageWindow,
	type WindowDriver
} from "#compiler/lower/shapes/page/driver.ts"
import {
	drivenRows,
	gatedRows,
	pagedRows,
	positionedGroupRows,
	retainedGroupRows
} from "#compiler/lower/shapes/page/rows.ts"
import {
	type AnchoredFill,
	type AnchoredVariant,
	anchoredSeek,
	anchoredSlots,
	edgeStart,
	type PageComparator,
	type PageDirection,
	type PageVariant,
	type PlainVariant,
	type PositionedFill,
	type PositionedVariant,
	pageComparators,
	plainSlots,
	positionedSlots,
	type RequestSlots,
	reversedCompletedOrder,
	unbounded,
	type VariantFill,
	variantDirection,
	type WindowStart
} from "#compiler/lower/shapes/page/seek.ts"

import { chainSelect } from "#compiler/lower/shapes/region/index.ts"
import { readPerDrivingRow } from "#compiler/lower/shapes/semi-join/index.ts"
import type { StatementKeys } from "#compiler/lower/shapes/share/keyed.ts"
import {
	discardCertificates,
	type ShapeFacts,
	shapeFactsFromPlan
} from "#compiler/lower/shapes/share/physical.ts"
import { orderIsTotal } from "#compiler/lower/shapes/take/order.ts"
import { groupRows } from "#compiler/lower/shapes/union/index.ts"
import {
	type AttachedTree,
	type DeliveredOrder,
	type RowsRole,
	type StatementRoots,
	unordered
} from "#compiler/runtime/lower/tree.ts"
import { searchedOnly, storedOnly } from "#compiler/scalar/registry.ts"
import type {
	EmittedSql,
	Expr,
	FromItem,
	OperandSelect,
	OrderItem,
	Select
} from "#compiler/sql/ast.ts"
import {
	binary,
	call,
	cast,
	col,
	core,
	countStar,
	derived,
	keyedSet,
	lit,
	operandSelect,
	provedCore,
	rowCount,
	select,
	subquery,
	table,
	target,
	targetAs,
	types,
	unitRow
} from "#compiler/sql/build.ts"
import { type Emitting, sentText } from "#compiler/sql/emit.ts"

/**
 * A page's program in its optimized artifact: one statement of parts, its page placeholders each filled by one of `F`.
 */
export type PageProgram<F extends PageFill = PageFill> = PartedStatement<PageStatementSlot<F>>

/**
 * One window variant: the direction it fetches in, how it delivers its rows, and its program, the rows parts (one, or
 * one per heading group) with their attachments' after each; for a heterogeneous union the runtime merges its heading
 * groups' rows in `order`, the fetch order, and keeps the size of them.
 * A mapped type indexed by its own keys, so a union of variants is the union of their programs, and the program of a
 * generic variant is the one an implementation over that variant builds.
 */
export type PageRequestProgram<V extends PageVariant = PageVariant> = {
	readonly [P in V]: {
		readonly variant: P
		readonly direction: PageDirection
		readonly delivery: PageRequestDelivery
		readonly program: PageProgram<VariantFill[P]>
	}
}[V]

/**
 * How the runtime delivers a request's rows: its one rows part's, or a heterogeneous union's heading-group parts,
 * which it merges in `order`, the fetch order.
 */
type PageRequestDelivery =
	| { readonly kind: "rows" }
	| {
			readonly kind: "headingGroups"
			readonly discriminant: ReadonlyArray<string>
			readonly order: CompletedOrder
	  }

/** A page's artifact: every window variant's program. */
export interface PageArtifact {
	readonly requests: { readonly [V in PageVariant]: PageRequestProgram<V> }
}

export interface PageTemplate {
	/**
	 * The presentation order: the user's stated order completed into a total order of the result by the order
	 * completion policy (pageOrderOf).
	 */
	readonly order: CompletedOrder
	/** A row's comparison tuple, its key, read from each delivered row by field name. */
	readonly comparators: ReadonlyArray<PageComparator>
	/**
	 * The delivered heading: the rows' heading, or a heterogeneous union's common heading, which every group carries.
	 * A heterogeneous union's requests deliver per heading group, each request's delivery naming the discriminant.
	 */
	readonly heading: Heading
	/** The optimized artifact: every window variant's statements, as the runtime sends them. */
	readonly artifact: PageArtifact
}

export interface PageCompileInput {
	/** The template's checked query, which its conservative artifact lowers (program/compile.ts programs.checked). */
	readonly checked: LogicalQuery
	/**
	 * The page `checked` completes (completedPage): its ordered result, the shape its conservative artifact delivers and
	 * the order its pages compare by, completed once, where the template was compiled for pages (program/compile.ts
	 * QueryTemplate reading).
	 */
	readonly completed: CompletedPage
	/**
	 * The template's optimized lowering: the rewritten query, the narrowing of its sources the last prune left beside
	 * it, its duplicate-elimination placement, its CTE plan and its key sets (lower/optimize/pipeline.ts
	 * OptimizedProgram).
	 */
	readonly optimized: {
		readonly query: LogicalQuery
		readonly narrowing: Narrowing
		readonly plan: DedupPlan
		readonly cte: CtePlan
		readonly keys: StatementKeys
		readonly window: PageWindow
	}
	readonly names: PhysicalNames
	/** What its optimized statements are bound under (sql/emit.ts Emitting): its read's transaction's. */
	readonly binding: Emitting
}

/**
 * The order a user stated for a page: the outermost orderBy's fields and directions, located where the checker
 * locates the stated order (check/checker.ts), so a refusal to complete it names the caller's orderBy.
 */
export interface StatedOrder {
	readonly keys: ReadonlyArray<OrderKey>
	readonly at: SourceLoc
}

/**
 * A page of a checked query, completed (completedPage): the query's ordered result, the shape its conservative artifact
 * delivers, and the order its pages compare by, the user's stated keys completed by the policy the checker's completion
 * uses (check/order.ts) under the schema's query evidence, a heterogeneous union's the union's own order, every heading
 * group's (pagedGroupsOrder). What the page compiler pages by, and what the query's optimized lowering reads a window's
 * driver in (program/compile.ts, read "page"; lower/shapes/page/driver.ts).
 */
export interface CompletedPage {
	readonly root: NodeOf<"OrderedResult">
	readonly shape: PageShape
	readonly order: CompletedOrder
}

/**
 * How a query template is read (program/compile.ts QueryTemplate reading): as rows, or as pages, with the page its
 * compile completed, so the page compiler reads the one completion and never derives it again.
 */
export type TemplateRead =
	| { readonly kind: "rows" }
	| { readonly kind: "page"; readonly completed: CompletedPage }

/** What a page delivers in one artifact: one relation, or one per heading group. */
type PageShape =
	| {
			readonly kind: "rows"
			readonly order: CompletedOrder
			readonly rows: RelNode
			readonly heading: Heading
			readonly spine: ReturnType<Delivery["spine"]>
	  }
	| {
			readonly kind: "groups"
			readonly order: CompletedOrder
			readonly heading: Heading
			readonly plan: NonNullable<ReturnType<Delivery["heterogeneousPlan"]>>
	  }

/**
 * One artifact's lowering: a fresh context and delivery, whose statements' page placeholders are each filled by one of
 * `F`, its parts of kind `S` and programs of kind `P`, and the artifact's own forms of D's rows, a heading group's
 * rows, the delivery order and the attachments.
 */
interface Kit<F extends PageFill, S, P> {
	readonly cx: LowerContext
	readonly delivery: Delivery<PageParamSlot<F>>
	/**
	 * How the artifact's windows read the page's rows (driver.ts): the conservative artifact's as they stand, the
	 * optimized artifact's as its lowering decided, driven by the window's driver where one meets the rule.
	 */
	readonly window: PageWindow
	/** The program of the parts `place` places: one statement of them all, or a statement each. */
	readonly program: (place: () => StatementRoots<S>) => P
	/**
	 * The request slots `slotsOf` allocates as each part reads them: once for the statement every part is a part of,
	 * or once for each part's own statement, after it begins.
	 */
	readonly slots: (slotsOf: () => RequestSlots) => () => RequestSlots
	/** The part delivering the query `lower` lowers in its order, rows of heading `rows`, of role `role`. */
	readonly part: (lower: () => OrderedRows, rows: Heading, role: RowsRole) => S
	/** D's rows of `node`, and a heading group's rows, lowered by `cx`, the context of the query that reads them. */
	readonly rows: (cx: LowerContext, node: RelNode) => OperandSelect
	readonly group: (
		cx: LowerContext,
		plan: Extract<PageShape, { kind: "groups" }>["plan"],
		group: HeadingGroup
	) => Select
	/** A completed order over `heading` as the order a window delivers (DeliveredOrder), forward. */
	readonly order: (
		order: CompletedOrder,
		heading: Heading,
		origin: RelNode,
		originHeading: Heading
	) => DeliveredOrder
	/**
	 * The shortest prefix of `order` total over the rows of `origin`, of heading `heading`: where the facts prove a prefix
	 * of its keys a key of them, that prefix, so the rows' first k under it are their first k under `order`; else `order`.
	 */
	readonly totalPrefix: (order: CompletedOrder, origin: RelNode, heading: Heading) => CompletedOrder
	/**
	 * The page's rows of `origin`, of heading `heading`, that its attachments read, which `retained` lowers: at most the
	 * requested size of them, held once by the statement or computed again in each attachment's own.
	 */
	readonly retained: (retained: () => Select, heading: Heading, origin: RelNode) => Retained
	/** The parts of `attachments` over the page's rows `rows`. */
	readonly attach: (
		rows: ParentRows,
		spine: ReadonlyArray<RelNode>,
		attachments: ReadonlyArray<NodeOf<"Attach">>
	) => ReadonlyArray<AttachedTree<S>>
}

/**
 * A window's rows as its attachments read them (`rows`), and how its rows part reads them: the rows the statement holds
 * once for its attachments (`held`, the optimized artifact's), so no part computes the window twice, or computed again
 * in its own statement (`own`, the conservative artifact's, each part a statement of its own).
 */
interface Retained {
	readonly rows: ParentRows
	readonly part:
		| { readonly kind: "held"; readonly read: () => OperandSelect }
		| { readonly kind: "own" }
}

/**
 * The conservative artifact's kit, the page oracle's baseline: each part lowered as a statement of its own, which
 * computes the page's rows again for each attachment, and the program those statements' parts are of
 * (shapes/index.ts partedConservative).
 */
const conservativeKit = <F extends PageFill>(
	input: Pick<PageCompileInput, "checked" | "names">
): Kit<F, ConservativeStatement<PageStatementSlot<F>>, PageProgram<F>> => {
	const options: ConservativeOptions = {
		names: input.names,
		params: input.checked.params,
		subject: { kind: "query" }
	}
	const cx = new LowerContext(
		input.checked.dag,
		unnarrowed,
		options,
		dispatchNode,
		evaluatedAsItStands,
		carriesNothing
	)
	const delivery = new ConservativeDelivery<PageParamSlot<F>>(cx)
	return {
		cx,
		delivery,
		window: asItStands,
		program: (place) => partedConservative(place()),
		slots: (slotsOf) => slotsOf,
		part: (lower, rows, role) => {
			delivery.beginStatement()
			const lowered = lower()
			return delivery.statement(lowered.query, rows, role, lowered.order)
		},
		rows: (lowering, node) => lowering.lower(node, emptyEnv),
		group: (lowering, plan, g) => {
			const rel = setOperation("UNION", armCores(lowering, g.arms, g.heading, emptyEnv))
			return filteredGroup(lowering, plan, rel, g.heading, (targets, from, where) =>
				select(factSetCore(targetFacts(g.heading, targets), [from], [where]))
			)
		},
		order: (order, heading) => completedSegments(order, heading),
		totalPrefix: (order) => order,
		retained: (retained, heading, origin) => ({
			rows: statementRows(cx, heading, origin, retained, noRowKeys),
			part: { kind: "own" }
		}),
		attach: (rows, spine, attachments) => delivery.attachments({ nodes: spine, attachments }, rows)
	}
}

const optimizedKit = <F extends PageFill>(
	input: PageCompileInput,
	facts: ShapeFacts
): Kit<F, DeliveredPart, PageProgram<F>> => {
	const query = input.optimized.query
	const state = new ShapeState(input.optimized.cte, input.optimized.keys)
	const options: ConservativeOptions = {
		names: input.names,
		params: query.params,
		subject: { kind: "query" }
	}
	const dispatching = optimizedDispatch(facts, state)
	const cx = new LowerContext(
		query.dag,
		input.optimized.narrowing,
		options,
		dispatching.dispatch,
		state.evaluationHolding,
		dispatching.carrying
	)
	const delivery = new OptimizedDelivery<PageParamSlot<F>, EmittedSql>(
		cx,
		facts,
		state,
		sentText(input.binding)
	)
	return {
		cx,
		delivery,
		window: input.optimized.window,
		program: (place) => delivery.pageProgram(place),
		slots: (slotsOf) => {
			const slots = slotsOf()
			return () => slots
		},
		part: (lower, rows, role) => {
			const lowered = lower()
			return delivery.placedRows(lowered.query, rows, role, lowered.order)
		},
		/**
		 * The page's rows are lowered outside any attachment's context, in their part and in the rows its attachments
		 * read alike.
		 */
		rows: (lowering, node) => {
			const lowered = lowering.lower(node, emptyEnv)
			return facts.unique(node) === undefined ? withBoundary(lowering, node, lowered) : lowered
		},
		group: (lowering, plan, g) =>
			filteredGroup(
				lowering,
				plan,
				groupRows(lowering, plan.union, g, emptyEnv, facts),
				g.heading,
				(targets, from, where) =>
					select(keyedSet(targets, [from], [where], "a page group's filtered rows"))
			),
		order: (order, heading, origin, originHeading) =>
			orderSegmentsOf(
				order,
				heading,
				{ leading: [], total: orderIsTotal(facts, origin, order, originHeading), fixed: [] },
				"own"
			),
		totalPrefix: (order, origin, heading) => {
			const length = order.keys.findIndex(
				(_, at) =>
					orderIsTotal(facts, origin, { keys: order.keys.slice(0, at + 1) }, heading).kind ===
					"total"
			)
			return length === -1 ? order : { keys: order.keys.slice(0, length + 1) }
		},
		retained: (retained, heading, origin) => {
			const held = delivery.heldRows(retained(), heading, origin)
			return { rows: held.rows, part: { kind: "held", read: held.read } }
		},
		attach: (rows, spine, attachments) =>
			attachments.map((attach) => delivery.pipelinedPart(attach, spine, rows))
	}
}

/**
 * The page shape of an artifact's DAG: its root an ordered result over D, or over a heterogeneous union delivered per
 * heading group.
 */
const pageShapeOf = <F extends PageFill>(
	delivery: Delivery<PageParamSlot<F>>,
	root: NodeOf<"OrderedResult">
): PageShape => {
	const plan = delivery.heterogeneousPlan(root)
	if (plan !== undefined) {
		const bound = plan.bound
		switch (bound.kind) {
			case "take":
			case "takeThenOrder":
				return refuseGap(nodeLabel(bound.take), { kind: "pageUnion" })
			case "none":
			case "order":
				return {
					kind: "groups",
					order: pagedGroupsOrder(plan.union, root.orders),
					heading: plan.union.heading,
					plan
				}
		}
	}
	const rows = root.input
	return {
		kind: "rows",
		order: soleOrder(root.orders),
		rows,
		heading: rows.heading,
		spine: delivery.spine(rows)
	}
}

/** One delivered relation of a page: its rows, heading, role and attachments. */
interface PageSource<S> {
	/** Its rows, lowered by `cx`, the context of the query that reads them. */
	readonly rel: (cx: LowerContext) => OperandSelect
	/**
	 * Its arms where its rows are a union of one heading group of two arms or more, each lowered by `cx` as `rel` is, a
	 * window over them bounding each arm by its own order and size (rows.ts pagedRows); none for any other rows.
	 */
	readonly arms: ReadonlyArray<{
		readonly rel: (cx: LowerContext) => OperandSelect
		readonly node: RelNode
	}>
	readonly heading: Heading
	/** The node whose rows these are, for names and facts, which the order's totality is proved on. */
	readonly origin: RelNode
	/** The heading the order's totality is proved on. */
	readonly orderHeading: Heading
	readonly role: RowsRole
	/** Whether attachments read its rows, which the statement then holds once (Retained). */
	readonly attached: boolean
	/** The parts of its attachments, over the page's rows they read. */
	readonly attachments: (rows: ParentRows) => ReadonlyArray<AttachedTree<S>>
}

/**
 * The arms of a page's rows where they are a union of one heading group of two arms or more, each arm's rows lowered
 * as the page's are (Kit `rows`): a search's rules, each reading its kind's rows by its own term. None for any other rows.
 */
const armsOf = <F extends PageFill, S, P>(
	kit: Kit<F, S, P>,
	rows: RelNode
): ReadonlyArray<{ readonly rel: (cx: LowerContext) => OperandSelect; readonly node: RelNode }> => {
	if (rows.kind !== "Union") {
		return []
	}
	const [group, ...others] = rows.groups
	const [first, second, ...rest] = group.arms
	return others.length > 0 || second === undefined
		? []
		: [first, second, ...rest].map((arm) => ({
				rel: (lowering: LowerContext): OperandSelect => kit.rows(lowering, arm),
				node: arm
			}))
}

const sourcesOf = <F extends PageFill, S, P>(
	kit: Kit<F, S, P>,
	shape: PageShape
): NonEmptyReadonlyArray<PageSource<S>> => {
	if (shape.kind === "rows") {
		return [
			{
				rel: (lowering) => kit.rows(lowering, shape.rows),
				arms: armsOf(kit, shape.rows),
				heading: shape.heading,
				origin: shape.rows,
				orderHeading: shape.heading,
				role: { kind: "main" },
				attached: shape.spine.attachments.length > 0,
				attachments: (rows) => kit.attach(rows, shape.spine.nodes, shape.spine.attachments)
			}
		]
	}
	const { plan } = shape
	const union = plan.union
	return mapNonEmpty(union.groups, (g, gi) => ({
		rel: (lowering) => kit.group(lowering, plan, g),
		arms: [],
		heading: g.heading,
		origin: union,
		orderHeading: union.heading,
		role: { kind: "headingGroup", group: gi },
		attached: true,
		attachments: (rows: ParentRows) =>
			kit.delivery
				.groupSpines(plan, g)
				.flatMap((spine) => kit.attach(rows, spine.nodes, spine.attachments))
	}))
}

/** A window's rows as its part delivers them: its query, and the order its ORDER BY names (DeliveredOrder). */
interface OrderedRows {
	readonly query: Select
	readonly order: DeliveredOrder
}

/** Rows a part delivers in no order: a heading group's, which the runtime merges in the fetch order. */
const unorderedRows = (query: Select): OrderedRows => ({ query, order: unordered })

/** `order` as a window of `direction` fetches it: forward as it is, backward every key's direction reversed. */
const fetchSegments = (direction: PageDirection, order: DeliveredOrder): DeliveredOrder =>
	direction === "backward"
		? order.map((segment) => ({
				...segment,
				keys: segment.keys.map((k) => ({ ...k, direction: opposite(k.direction) }))
			}))
		: order

/**
 * A window's rows part over the rows its statement holds for its attachments (Retained `held`): those rows in the fetch
 * order, which the runtime reverses for a backward window as it reverses any.
 */
const heldWindow = (
	cx: LowerContext,
	held: OperandSelect,
	source: { readonly heading: Heading; readonly origin: RelNode },
	order: (map: ColumnMap) => ReadonlyArray<OrderItem>
): Select => {
	const rows = cx.wrap(held, source.heading, { kind: "node", node: source.origin.id })
	return {
		...select(
			keyedSet(headingTargets(source.heading, rows.map), [rows.item], [], "a window's held rows")
		),
		orderBy: order(rows.map)
	}
}

/** The type of a column of a window driver's relation. */
const typeOfColumn = (driver: WindowDriver, column: string) =>
	defined(
		driver.base.heading.find((h) => h.name === column),
		"a window driver's column, its relation's"
	).type

/** The heading of a window driver's rows: its columns the take reads, by D's names, each its driver column's type. */
const driverHeading = (driver: WindowDriver): Heading =>
	driver.columns.map((c) => ({ name: c.heading, type: typeOfColumn(driver, c.column) }))

/**
 * One part of a driven window (driver.ts): its driver's relation read at one row of S, `values`, by the driver's
 * names: each point the call fixes, each column of c̄ at S's row, and each end of the interval, the filter's own
 * comparison read at the driver's column, so the part's rows are the filter's; its key's and order's columns named as
 * D's, which the part's take reads (rows.ts drivenRows).
 */
const driverRows = (cx: LowerContext, driver: WindowDriver, values: ColumnMap): Select => {
	const base = cx.wrap(cx.lower(driver.base, emptyEnv), cx.narrowing.heading(driver.base), {
		kind: "node",
		node: driver.base.id
	})
	const ends = [driver.interval.lower, driver.interval.upper].flatMap((end) =>
		end.kind === "open"
			? []
			: [
					lowerExpr(cx, end.comparison.expr, {
						...emptyEnv,
						columns: new Map([
							[
								end.comparison.node,
								new Map([[end.comparison.column, columnIn(base.map, end.column)]])
							]
						])
					})
				]
	)
	const where = [
		...driver.values.points.map((f) =>
			cx.equal(
				typeOfColumn(driver, f.column),
				columnIn(base.map, f.column),
				lowerExpr(cx, f.value, emptyEnv)
			)
		),
		...driver.values.read.map((r) =>
			cx.equal(
				typeOfColumn(driver, r.column),
				columnIn(base.map, r.column),
				columnIn(values, r.column)
			)
		),
		...ends
	]
	const named: ColumnMap = new Map(
		driver.columns.map((c) => [c.heading, columnIn(base.map, c.column)])
	)
	return select(
		keyedSet(headingTargets(driverHeading(driver), named), [base.item], where, "a window's driver")
	)
}

/**
 * S, the rows of a window driver's prefix the call reads (driver.ts DriverValues), as each part of the window reads
 * them (rows.ts drivenRows), its columns by the driver's names: the unit row where the call's points fix the whole
 * prefix; else P's chain from the call's values, DISTINCT over c̄, printed as every chain is (lower/shapes/region
 * chainSelect), the region held at the call's values of P's classes, its restriction (restrictedEnv), as a region read
 * at a restriction it holds is, for the one read its rows serve, the filter over it on its spine (DriverValues `kept`,
 * keptEnv).
 */
const driverValues = (
	cx: LowerContext,
	driver: WindowDriver
): { readonly item: FromItem; readonly map: ColumnMap } => {
	const { region, steps, read } = driver.values
	const origin = { kind: "node", node: driver.base.id } as const
	if (!isNonEmpty(steps)) {
		return { item: unitRow(cx.relationAlias(origin)), map: new Map() }
	}
	const targets = defined(
		isNonEmpty(read) ? read : undefined,
		"a window's value set, a column of the driver its chain reads"
	)
	const env = keptEnv(
		restrictedEnv(
			emptyEnv,
			new Map([
				[
					region,
					driver.values.restriction.map((r) => ({
						column: r.column,
						value: equalTo(lowerExpr(cx, r.value, emptyEnv))
					}))
				]
			])
		),
		region,
		driver.values.kept
	)
	const chain = defined(
		chainSelect(
			cx,
			env,
			region,
			steps,
			mapNonEmpty(targets, (r) => ({ name: r.column, var: r.var }))
		),
		"a window's value set, its chain's read"
	)
	return cx.wrap(
		chain,
		read.map((r) => ({ name: r.column, type: typeOfColumn(driver, r.column) })),
		origin
	)
}

/**
 * The share of its drive's rows a gated window's walk may read (walkBudget): one in 16, so a call whose walk falls short
 * reads at most 1/16 more than its drive answers with alone.
 *
 * @limitKind ruled
 * @owner QTI-service's T1 rule for MasteryTrack's pages (2026-12-12): no page slower than its driven read by more than
 *   this share
 * @unit walked rows per row of the drive
 * @scope every gated window (rows.ts gatedRows)
 * @evidence a walked key and a row of the drive each pay one keyed probe (qti-pie on Timeback items: 13 and 14.3 blocks),
 *   so a walk of h/16 rows costs about 1/16 of the drive's h; MasteryTrack's Language and grade 5 page 0 fills at
 *   ~2.2k walked keys, under 67,253/16 ≈ 4.2k, so the share still lets the first pages fill from the walk
 */
const walkShare = 16

/**
 * The rows a gated window's walk reads of its driver for a window reaching `reach` rows of D (rows.ts gatedRows): the
 * lesser of B = ⌈√(reach · N)⌉ and h / 16 (walkShare), h the rows of its drive, D's other read (driver.ts Drive),
 * counted index-only at most 16 · B of them, never the drive whole; N the driver's table's rows as PostgreSQL last
 * counted them (pg_class `reltuples`, read at the call), none (0) where it never counted them (-1). Where the walk's
 * first rows fill the window, it reads at most B, √(reach · N), against the walk's N alone; where they do not, D as it
 * stands answers after it, its drive h rows, so a call reads at most (1 + 1/16) of what the drive reads alone and its
 * count. N and h place the gate and decide no row: the window is exact at every budget (gatedRows), 0 and N included.
 */
const walkBudget = (cx: LowerContext, base: NodeOf<"Base">, drive: Drive, reach: Expr): Expr => {
	/** B, read afresh at each place that reads it, so each is a read of its own (rows.ts windowOf). */
	const sqrtBudget = (): Expr =>
		subquery(cx.inSublink(), () => {
			const alias = cx.relationAlias({ kind: "node", node: base.id })
			const counted: Expr = {
				kind: "greatest",
				args: [cast(col(alias, "reltuples"), types.double), lit.float(0, types.double)]
			}
			const budget = call("ceil", [call("sqrt", [binary("*", cast(reach, types.double), counted)])])
			return select(
				provedCore(
					"keyed",
					[target(cast(budget, types.bigint))],
					[table("pg_catalog", "pg_class", alias)],
					[
						binary("=", col(alias, "oid"), {
							kind: "regclass",
							relation: cx.names.relation(base.relation)
						})
					]
				)
			)
		})
	return subquery(cx.inSublink(), () => {
		const origin = { kind: "node", node: drive.base.id } as const
		const alias = cx.relationAlias(origin)
		const name = cx.names.relation(drive.base.relation)
		const column = (c: FieldName): Expr => col(alias, cx.names.column(drive.base.relation, c))
		const typeOf = (c: FieldName) =>
			defined(
				drive.base.heading.find((h) => h.name === c),
				"a gated window's drive column, its relation's"
			).type
		const where = drive.equal.map((e) =>
			cx.equal(typeOf(e.column), column(e.column), lowerExpr(cx, e.value, emptyEnv))
		)
		const rows: OperandSelect = {
			...operandSelect(
				core(
					[targetAs(lit.int(1, types.integer), "one")],
					[table(name.schema, name.name, alias)],
					where
				)
			),
			limit: rowCount(binary("*", lit.int(walkShare, types.bigint), sqrtBudget()))
		}
		const budget: Expr = {
			kind: "least",
			args: [sqrtBudget(), binary("/", countStar(), lit.int(walkShare, types.bigint))]
		}
		return select(
			provedCore("oneRow", [target(budget)], [derived(rows, cx.relationAlias(origin), false)], [])
		)
	})
}

/**
 * One window variant's program, its page placeholders those `slotsOf` allocates into its parameter list: a plain
 * window's size, an anchored one's size and boundaries, a positioned one's size and offset.
 */
const requestProgram = <F extends PageFill, S, P>(
	kit: Kit<F, S, P>,
	shape: PageShape,
	comparators: ReadonlyArray<PageComparator>,
	variant: PageVariant,
	slotsOf: (params: StatementParams<PageParamSlot<F>>) => RequestSlots
): P => {
	const cx = kit.cx
	const direction = variantDirection(variant)
	const sources = sourcesOf(kit, shape)
	/** A source's rows' order as a window delivers them, in its fetch order (fetchSegments). */
	const fetchedOrder = (source: PageSource<S>): DeliveredOrder =>
		fetchSegments(
			direction,
			kit.order(shape.order, source.heading, source.origin, source.orderHeading)
		)
	/**
	 * One source's rows from `start` in the fetch order, bounded by `limit`, which is allocated after the rows' own
	 * placeholders and before the seek's or the offset's.
	 */
	const paged = (
		lowering: LowerContext,
		source: PageSource<S>,
		start: WindowStart,
		limit: () => Expr
	): Select => {
		const origin = { kind: "node", node: source.origin.id } as const
		const order = (map: ColumnMap, heading: Heading) =>
			orderItemsIn(
				kit.order(shape.order, heading, source.origin, source.orderHeading),
				heading,
				map
			)
		const window = kit.window
		if (window.kind === "driven" && sources.length === 1) {
			const driver = window.driver
			return drivenRows(lowering, {
				values: driverValues(lowering, driver),
				driver: (within, values) => driverRows(within, driver, values),
				driverHeading: driverHeading(driver),
				heading: source.heading,
				origin,
				start,
				bounds: driverBounds(driver),
				direction,
				order,
				limit,
				driverSpelled: driver.columns.flatMap((c) => (c.spelled === "driver" ? [c.heading] : [])),
				rows: (keys) =>
					readPerDrivingRow(
						lowering,
						emptyEnv,
						driver.rows,
						driver.key.map((column) => ({ column, value: equalTo(columnIn(keys, column)) })),
						{ kind: "node", node: driver.rows.id }
					)
			})
		}
		if (window.kind === "gated" && sources.length === 1) {
			const driver = window.driver
			return gatedRows(lowering, {
				driver: (within) => driverRows(within, driver, new Map()),
				driverHeading: driverHeading(driver),
				stands: source.rel,
				heading: source.heading,
				origin,
				start,
				bounds: driverBounds(driver),
				direction,
				order,
				limit,
				rows: (keys) =>
					readPerDrivingRow(
						lowering,
						emptyEnv,
						driver.rows,
						driver.key.map((column) => ({ column, value: equalTo(columnIn(keys, column)) })),
						{ kind: "node", node: driver.rows.id }
					),
				driverSpelled: driver.columns.flatMap((c) => (c.spelled === "driver" ? [c.heading] : [])),
				budget: (reach) => walkBudget(lowering, driver.base, window.drive, reach)
			})
		}
		/**
		 * Each arm's order: the shortest prefix of the window's completed order total over the arm (Kit `totalPrefix`). The
		 * window's order refines it and it decides every pair of the arm's rows, so the two order the arm alike and its
		 * first k under either are the same rows, its index the declared order and the arm's own key, never the window's
		 * every column.
		 */
		const armOrder =
			(arm: RelNode) =>
			(map: ColumnMap): ReadonlyArray<OrderItem> =>
				orderItemsIn(
					kit.order(
						kit.totalPrefix(shape.order, arm, source.heading),
						source.heading,
						arm,
						source.heading
					),
					source.heading,
					map
				)
		return pagedRows(lowering, {
			rel: source.rel,
			arms: source.arms.map((arm) => ({ rel: arm.rel, order: armOrder(arm.node) })),
			heading: source.heading,
			origin,
			start,
			bounds: unbounded,
			direction,
			order: (map) => order(map, source.heading),
			limit
		})
	}
	return kit.program(() => {
		const slots = kit.slots(() => slotsOf(kit.delivery.params))
		/**
		 * The window's rows of a source, as its rows part delivers them (`delivered`) and as its attachments read them
		 * (`retained`). One source's are its rows from the window's start, at most its size of them, delivered and
		 * read alike. A heading group's, from an edge or a seek, are delivered as the group's first k, which the runtime
		 * merges and cuts, and read as those of them the merge keeps (rows.ts retainedGroupRows); from an offset, they
		 * are the group's rows of the window, delivered and read alike (rows.ts positionedGroupRows), each group's first
		 * o+k read from the order's first row.
		 */
		const windowRows = (source: PageSource<S>, read: "delivered" | "retained"): OrderedRows => {
			const own = slots()
			const size = (): Expr => own.size.value()
			const fetched = (query: Select): OrderedRows => ({ query, order: fetchedOrder(source) })
			if (sources.length === 1) {
				return fetched(paged(cx, source, own.start, size))
			}
			const origin = { kind: "node", node: source.origin.id } as const
			const start = own.start
			switch (start.kind) {
				case "edge":
				case "seek":
					return read === "delivered"
						? fetched(paged(cx, source, start, size))
						: unorderedRows(
								retainedGroupRows(cx, {
									groups: mapNonEmpty(sources, (g) => ({
										rows: (within) => paged(within, g, start, size),
										heading: g.heading
									})),
									own: {
										rows: (within) => paged(within, source, start, size),
										heading: source.heading
									},
									origin,
									comparators,
									direction,
									size: size()
								})
							)
				case "offset": {
					const reach = (): Expr => binary("+", start.offset.value(), size())
					/** Delivered, the group's rows of the window come in the fetch order the runtime merges in. */
					const order = read === "delivered" ? fetchedOrder(source) : unordered
					return {
						query: positionedGroupRows(cx, {
							groups: mapNonEmpty(sources, (g) => ({
								rows: (within) => paged(within, g, edgeStart, reach),
								heading: g.heading
							})),
							own: {
								rows: (within) => paged(within, source, edgeStart, reach),
								heading: source.heading
							},
							origin,
							comparators,
							size: size(),
							offset: start.offset.value(),
							order
						}),
						order
					}
				}
			}
		}
		return mapNonEmpty(sources, (source) => {
			if (sources.length > 1 || !source.attached) {
				const statement = kit.part(
					() => windowRows(source, "delivered"),
					source.heading,
					source.role
				)
				/** A source no attachment reads holds no rows for one: its window is its rows part alone. */
				const attachments = source.attached
					? source.attachments(
							kit.retained(
								() => windowRows(source, "retained").query,
								source.heading,
								source.origin
							).rows
						)
					: []
				return { statement, attachments }
			}
			/**
			 * One source's window, which its attachments read: held once by the statement, its rows part delivering the
			 * held rows in the fetch order, so the window is computed once (Retained).
			 */
			const retained = kit.retained(
				() => windowRows(source, "retained").query,
				source.heading,
				source.origin
			)
			const part = retained.part
			const statement = kit.part(
				() =>
					part.kind === "held"
						? {
								query: heldWindow(cx, part.read(), source, (map) =>
									orderItemsIn(fetchedOrder(source), source.heading, map)
								),
								order: fetchedOrder(source)
							}
						: windowRows(source, "delivered"),
				source.heading,
				source.role
			)
			return { statement, attachments: source.attachments(retained.rows) }
		})
	})
}

/**
 * How a window variant delivers its rows: its one rows part's, or a heterogeneous union's heading groups', which the
 * runtime merges in the fetch order.
 */
const requestDelivery = (shape: PageShape, variant: PageVariant): PageRequestDelivery => {
	if (shape.kind !== "groups") {
		return { kind: "rows" }
	}
	return {
		kind: "headingGroups",
		discriminant: shape.plan.union.discriminant,
		order:
			variantDirection(variant) === "backward" ? reversedCompletedOrder(shape.order) : shape.order
	}
}

/**
 * The kits of one artifact, each call a fresh one: a plain window's, whose statement holds its size fill alone, an
 * anchored window's, which holds boundaries too, and a positioned window's, which holds its offset too.
 */
interface ArtifactKits<SP, SA, SO> {
	readonly plain: () => Kit<SizeFill, SP, PageProgram<SizeFill>>
	readonly anchored: () => Kit<AnchoredFill, SA, PageProgram<AnchoredFill>>
	readonly positioned: () => Kit<PositionedFill, SO, PageProgram<PositionedFill>>
}

/**
 * Every window variant of a page's artifact over the ordered result `root`, each lowered with a fresh kit of `kits`, in
 * the page's order.
 */
const artifactOf = <SP, SA, SO>(
	kits: ArtifactKits<SP, SA, SO>,
	root: NodeOf<"OrderedResult">,
	order: CompletedOrder,
	comparators: ReadonlyArray<PageComparator>
): PageArtifact => {
	const shapeIn = <F extends PageFill, S>(kit: Kit<F, S, PageProgram<F>>): PageShape => ({
		...pageShapeOf(kit.delivery, root),
		order
	})
	const plainOf = <V extends PlainVariant>(variant: V): PageRequestProgram<V> => {
		const kit = kits.plain()
		const shape = shapeIn(kit)
		return {
			variant,
			direction: variantDirection(variant),
			delivery: requestDelivery(shape, variant),
			program: requestProgram(kit, shape, comparators, variant, plainSlots)
		}
	}
	const anchoredOf = <V extends AnchoredVariant>(variant: V): PageRequestProgram<V> => {
		const kit = kits.anchored()
		const shape = shapeIn(kit)
		return {
			variant,
			direction: variantDirection(variant),
			delivery: requestDelivery(shape, variant),
			program: requestProgram(kit, shape, comparators, variant, (params) =>
				anchoredSlots(params, (t) => kit.cx.baseTypeRef(t), comparators, anchoredSeek(variant))
			)
		}
	}
	const positionedOf = <V extends PositionedVariant>(variant: V): PageRequestProgram<V> => {
		const kit = kits.positioned()
		const shape = shapeIn(kit)
		return {
			variant,
			direction: variantDirection(variant),
			delivery: requestDelivery(shape, variant),
			program: requestProgram(kit, shape, comparators, variant, positionedSlots)
		}
	}
	/** The variants, lowered in the order of pageVariants, each with a fresh kit. */
	const requests: PageArtifact["requests"] = {
		first: plainOf("first"),
		after: anchoredOf("after"),
		last: plainOf("last"),
		before: anchoredOf("before"),
		at: positionedOf("at")
	}
	return { requests }
}

/**
 * The page oracle's baseline artifact over the checked query's ordered result (its completed page's root), in `order`
 * and `comparators`:
 * every window variant lowered by the conservative kit (conservativeKit), which no page compiles
 * (test/support/conservative.ts conservativePage).
 */
export const conservativePageArtifact = (
	input: PageCompileInput,
	order: CompletedOrder,
	comparators: ReadonlyArray<PageComparator>
): PageArtifact =>
	artifactOf(
		{
			plain: () => conservativeKit<SizeFill>(input),
			anchored: () => conservativeKit<AnchoredFill>(input),
			positioned: () => conservativeKit<PositionedFill>(input)
		},
		input.completed.root,
		order,
		comparators
	)

/**
 * The user's stated order of an ordered query's Description: the fields and directions of its outermost orderBy, in
 * their sequence, located at the orderBy stage's own location. A query whose last stage is not an orderBy is no
 * Ordered, and a page refuses it, located at `root`, the location the Description is checked at.
 */
export const statedOrderOf = (
	desc: QueryDesc,
	root: SourceLoc
): Result.Result<StatedOrder, CompileError> =>
	desc.stage.kind === "order"
		? Result.ok({
				keys: desc.stage.order.map((o) => ({ column: statedFieldName(o.column), dir: o.dir })),
				at: childLoc(desc.stage.loc, "order")
			})
		: Result.err(malformedBy(root, { kind: "check", fault: { kind: "orderedPage" } }))

/**
 * The order a page compares by: the user's stated keys completed into a total order of the delivered relation `origin`
 * by the order completion policy (logical/order.ts completeOrder), under `evidence` (the schema's query evidence) in
 * the transaction context: evidence that holds in every execution context and at every statement, immediate keys and
 * query-local facts, so one row's key anchors a window of the template in either context. The stated fields keep their sequence and
 * directions; if they are not total, a heterogeneous union's discriminant follows them, ascending, then the narrowest
 * proved retained key's other fields, ascending, or without one the rest of the heading. For the paging example's
 * orderedTasks that is priority DESC, id ASC. A relation of at most one tuple compares by the empty tuple. A union
 * whose common fields hold no proved key is refused with UnsupportedOperation.
 *
 * Keys resting on evidence a transaction-context read may not use prove no tie broken. A refusal names the caller's
 * orderBy, never the node the order completes over.
 */
const pageOrderOf = (
	query: LogicalQuery,
	origin: RelNode,
	stated: StatedOrder,
	evidence: LogicalEnv
): Result.Result<GroupOrders, CompileError> => {
	const analysis = analyzeLogical(
		query.dag,
		{ ...evidence, context: "transaction" },
		keptNodes([origin])
	)
	if (!analysis.ok) {
		return Result.err(analysis.error)
	}
	const analyzed = analysis.value.of(origin)
	const props = defined(analysis.value.props.get(origin), "the page's origin, kept")
	const subject = orderSubjectOf(analyzed.node, props, [], (k) =>
		contextAdmits("transaction", k.context)
	)
	return Result.mapError(completeGroups(subject, stated.keys), (e) => reportedAt(e, stated.at))
}

/**
 * The one order a page over a heterogeneous union pages by (take/order.ts sharedOrder): one row's key, of the fields
 * every group holds, seeks every group's part, and the order's run tells rows of two groups apart (ir/rel.ts
 * GroupOrders).
 */
const pagedGroupsOrder = (union: NodeOf<"Union">, orders: GroupOrders): CompletedOrder =>
	sharedOrder(orders, union.heading, nodeLabel(union), "a page over a heterogeneous union")

/**
 * The page of `checked` stated in `stated`, completed (CompletedPage): the order a page over the checked query's
 * ordered result compares by (pageOrderOf, or pagedGroupsOrder for a heterogeneous union delivered per heading group),
 * with the shape its conservative artifact delivers. Refused where the checked root is no ordered result, or where the
 * stated order does not begin the query's completed order. The one completion of a page: a query template compiled for
 * pages carries it (program/compile.ts QueryTemplate reading), and the page compiler reads it there.
 */
export const completedPage = (
	input: Pick<PageCompileInput, "checked" | "names"> & { readonly stated: StatedOrder }
): Result.Result<CompletedPage, CompileError> => {
	const root = input.checked.dag.root
	if (root.kind !== "OrderedResult") {
		return Result.err(
			malformedBy(SourceLoc("page compiler", []), { kind: "lowering", fault: { kind: "pageRoot" } })
		)
	}
	return catchRefusal(() => {
		const shape = pageShapeOf(conservativeKit<PageFill>(input).delivery, root)
		/**
		 * The checker's completion begins with the stated keys up to their first prefix that holds a key, after which a
		 * stated key orders nothing and is cut (check/checker.ts complete, logical/order.ts keyedPrefix): the two agree on
		 * the keys both hold.
		 */
		const shared = Math.min(shape.order.keys.length, input.stated.keys.length)
		if (
			!canonicalEquals(
				shape.order.keys.slice(0, shared),
				input.stated.keys.slice(0, shared).map((k) => ({ column: k.column, dir: k.dir }))
			)
		) {
			return refuseFault("page compiler", { kind: "pageOrder" })
		}
		const order =
			shape.kind === "rows"
				? soleOrder(unwrap(pageOrderOf(input.checked, shape.rows, input.stated, queryEvidence)))
				: pagedGroupsOrder(
						shape.plan.union,
						unwrap(pageOrderOf(input.checked, shape.plan.union, input.stated, queryEvidence))
					)
		return { root, shape, order }
	})
}

/**
 * The page template of a compiled ordered query: every window variant of its optimized artifact.
 *
 * The page compiler.
 *
 * A compiled ordered query becomes the statements of every window, one per anchor kind:
 *
 * - five window variants, first (from the start), after (a key), last (from the end), before (a key) and at (a
 *   position), each one statement of its own parts with no nullable boundary or offset slot. A variant's rows part is
 *   take(k) of the distinct result D in its fetch order after its seek, or after its offset's count of rows (rows.ts):
 *   the declared order for first, after and at, every direction reversed for last and before, whose rows the runtime
 *   reverses back to the presentation order. The limit is a placeholder the runtime fills with the window's size
 *   (seek.ts CountSlot), an anchored variant's boundary values are placeholders it fills from the anchor's key, one
 *   per comparator, each written by its comparator's codec (seek.ts BoundarySlots), and a positioned variant's offset
 *   is a placeholder it fills with the window's position (seek.ts CountSlot); a plain variant's statement holds no
 *   boundary or offset placeholder, by its type (seek.ts VariantFill). Whether rows lie beyond a window is no flag of
 *   it: the adjacent window, anchored at its first or last row's key, answers them, so no statement fetches past the
 *   size and no second statement asks;
 * - a heterogeneous union delivered per heading group (R21) pages each group: every group part takes k in the common
 *   fetch order after the same seek on the common comparators, the discriminant among them, and the runtime merges the
 *   groups on that order and keeps k (union/index.ts mergeHeadingGroups), because the first n of the union lie among
 *   the first n of each group. A positioned window's group part delivers exactly the group's rows of the window, its
 *   first o+k whose tuples are among the union's [o, o+k) (rows.ts positionedGroupRows), so its merge keeps them all.
 *   A bounded union (a take under the order) is refused: its members depend on the merge across groups, which no group
 *   part sees;
 * - attachments are evaluated over the delivered window only: each is a part of the window's statement over the
 *   delivered rows, which the statement holds once (OptimizedDelivery heldRows), a heading group's rows cut by the
 *   merge (rows.ts retainedGroupRows) or, in a positioned window, its rows of the window (rows.ts
 *   positionedGroupRows), so the parent's plan is the plan the window would have alone. A window never
 *   fuses an attachment into its rows part (R36).
 *
 * The optimized artifact lowers the rewritten query under its duplicate-elimination placement and CTE plan through the
 * shape dispatch (../index.ts); the page oracle's conservative one (test/support/conservative.ts conservativePage)
 * lowers the checked query through the baseline plug-ins, which deduplicate at every set boundary. Both deliver D as a
 * set before the bound: the optimized rows are deduplicated unless the facts prove them unique, so a retained-key
 * window is a plain SELECT with no Unique node, and no hidden key manufactures distinct answers (R17).
 *
 * The comparators are the page order's keys over the delivered heading: the user's stated order completed by the order
 * completion policy under evidence valid in every execution context (pageOrderOf), the same in both artifacts, so one
 * row's key anchors either. A shape choice per execution (R20), such as an attached take over the delivered window,
 * chosen by the window's size, yields each statement's other form as a variant, as the template does.
 *
 * Keyset windows in the optimized lowering.
 *
 * seek.ts: the window variants, the comparators, the strict seeks (one native row comparison for one direction, a seek
 * for each run of one direction for mixed directions) and the page placeholders. rows.ts: the paged statement shape.
 * compile.ts: the page compiler, which turns a compiled ordered query into the statements of every window variant; it
 * reads the shape dispatch (../index.ts), so it is imported from its own path rather than re-exported here.
 *
 * A page is no node of the IR: it is compiled from the ordered query's template by compile.ts, which lowers the paged
 * statements directly.
 */
export const compilePage = (input: PageCompileInput): Result.Result<PageTemplate, CompileError> =>
	catchRefusal(() => {
		const at = "page compiler"
		const { root: checkedRoot, shape: conservativeShape, order } = input.completed
		const optimizedRoot = input.optimized.query.dag.root
		if (optimizedRoot.kind !== "OrderedResult") {
			return refuseFault(at, { kind: "pageRoot" })
		}
		/** Exact page membership never rests on approximate retrieval. */
		const misuse = approximatePageMisuse(checkedRoot)
		if (misuse !== undefined) {
			refuseSearch(at, misuseGap(misuse))
		}
		/**
		 * The page records no shape certificate, and can rely on no premise its cache entry lacks: a shape's certificate
		 * names only the node it shaped, in a query-local context, so it carries no constraint premise and no context
		 * requirement a cache entry keys on. Every fact the page's shapes read is its query template's (the same
		 * placement analysis), whose certificates record the premises it rests on, and the page template lives exactly
		 * as long as that query template (adapter/page/template.ts).
		 */
		const facts = shapeFactsFromPlan(input.optimized.plan, {
			derivedDefinition: false,
			certify: discardCertificates
		})
		const comparators = pageComparators(order, conservativeShape.heading)
		/**
		 * A window's anchor binds each comparator's value as a parameter, and no parameter carries bytes or a search
		 * document (scalar/registry.ts storedOnly, searchedOnly), which only a keyless heading's completion appends.
		 */
		const unbound = comparators.find((c) => storedOnly(c.type) || searchedOnly(c.type))
		if (unbound !== undefined) {
			return refuseGap(at, { kind: "pageSeek", field: unbound.field })
		}
		return {
			order,
			comparators,
			heading: conservativeShape.heading,
			artifact: artifactOf(
				{
					plain: () => optimizedKit<SizeFill>(input, facts),
					anchored: () => optimizedKit<AnchoredFill>(input, facts),
					positioned: () => optimizedKit<PositionedFill>(input, facts)
				},
				optimizedRoot,
				order,
				comparators
			)
		}
	})

/** What the page compiler reads of a query template (program/compile.ts QueryTemplate): how it is read, and its programs. */
interface PagedPrograms {
	readonly reading: TemplateRead
	readonly programs: {
		readonly checked: LogicalQuery
		readonly optimized: PageCompileInput["optimized"]
	}
}

/**
 * The page compiler's input of a query template (program/compile.ts QueryTemplate): its programs and the page its
 * reading completed, under `options`. A template compiled as rows is refused here, the one place a page meets one.
 */
export const pageInputOf = (
	template: PagedPrograms,
	options: Pick<PageCompileInput, "names" | "binding">
): Result.Result<PageCompileInput, CompileError> => {
	switch (template.reading.kind) {
		case "rows":
			return Result.err(
				malformedBy(SourceLoc("page compiler", []), {
					kind: "lowering",
					fault: { kind: "pageTemplate" }
				})
			)
		case "page":
			return Result.ok({
				checked: template.programs.checked,
				completed: template.reading.completed,
				optimized: template.programs.optimized,
				...options
			})
	}
}

/** The page template of a query template compiled for pages (pageInputOf), under `options`. */
export const compilePageOf = (
	template: PagedPrograms,
	options: Pick<PageCompileInput, "names" | "binding">
): Result.Result<PageTemplate, CompileError> =>
	Result.flatMap(pageInputOf(template, options), compilePage)
