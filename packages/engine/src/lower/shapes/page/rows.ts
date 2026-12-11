import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { FieldName } from "#compiler/core/field-name.ts"
import { factFieldEq } from "#compiler/ir/compare.ts"
import type { Heading } from "#compiler/ir/rel.ts"
import {
	type ColumnMap,
	columnIn,
	headingTargets,
	type InputSource,
	type LowerContext,
	type CorrelatedContext
} from "#compiler/lower/conservative/context.ts"

import { completedOrderItems, orderItemsIn } from "#compiler/lower/conservative/take/order.ts"
import {
	comparatorColumn,
	edgeStart,
	type FieldBounds,
	noSides,
	type PageComparator,
	type PageDirection,
	rangePredicate,
	fetchOrder,
	seekKeysOf,
	seekPredicate,
	seekRanges,
	type WindowStart
} from "#compiler/lower/shapes/page/seek.ts"
import type { DeliveredOrder } from "#compiler/runtime/lower/tree.ts"
import type { Expr, FromItem, OperandSelect, OrderItem, Select, Offset } from "#compiler/sql/ast.ts"
import {
	binary,
	countStar,
	exists,
	keyedSet,
	lit,
	lt,
	orderedLimit,
	provedCore,
	rowCount,
	select,
	setOperation,
	simpleSelect,
	subquery,
	target,
	types,
	unionAll
} from "#compiler/sql/build.ts"
import type { NameOrigin } from "#compiler/sql/naming.ts"

/**
 * An arm of D a window bounds (PagedRowsSpec `arms`): its rows, lowered afresh by `cx`, the set the arm holds; and its
 * order over its columns as read: the window's order where it is total over the arm, else the window's own.
 */
interface PageArm {
	readonly rel: (cx: LowerContext) => OperandSelect
	readonly order: (map: ColumnMap) => ReadonlyArray<OrderItem>
}

interface PagedRowsSpec {
	/**
	 * The distinct rows D, already deduplicated unless their uniqueness is proved, lowered afresh at each read, so no name
	 * is defined twice in the statement: once a seek. Lowered by `cx`, the context of the query that reads them.
	 */
	readonly rel: (cx: LowerContext) => OperandSelect
	/**
	 * D's arms where D is a union of one heading group of two arms or more, each lowered afresh by `cx` as `rel` is, the
	 * set its arm holds; none where D is no such union. A window from an edge or an anchor over the arms bounds each by
	 * the window's own order and size (`pagedRows`).
	 */
	readonly arms: ReadonlyArray<PageArm>
	readonly heading: Heading
	readonly origin: NameOrigin
	/** Where the window's rows begin: the order's first row, strictly past an anchor, or past an offset. */
	readonly start: WindowStart
	/** The sides of D's fields its own conditions bound, which no seek's run of several keys is led by (seek.ts Seek). */
	readonly bounds: FieldBounds
	readonly direction: PageDirection
	/** The ORDER BY of D in the declared order, over its columns as read. */
	readonly order: (map: ColumnMap) => ReadonlyArray<OrderItem>
	/** The window's size, allocated after D's own placeholders and before the seek's or the offset's. */
	readonly limit: () => Expr
}

/** The OFFSET of a window that skips no row: one that starts at the order's first row or past an anchor. */
const unskipped: Offset = { kind: "none" }

/**
 * SELECT <heading> FROM (D) AS r(...) [WHERE seek] ORDER BY <order, reversed when backward> LIMIT <size>
 * [OFFSET <offset>].
 *
 * The statement shape of a window.
 *
 * A keyset window is take(k) over the completed order plus the seek predicate: the distinct result D read as a derived
 * table, the seek on its delivered columns, ORDER BY the completed order (every direction reversed for a backward
 * variant), and LIMIT the window's size. Whether rows lie beyond it is the adjacent window's to answer, so no row is
 * fetched past the size. The seek and the bound apply to the final distinct result, never to an earlier stage: D is
 * deduplicated before the limit unless its uniqueness is proved, so no hidden source key manufactures distinct answers
 * (R17). PostgreSQL pulls a plain derived table up into the statement, so over a retained key the seek reaches the base
 * scan as an index condition and no Unique node appears.
 *
 * A keyset of mixed directions is several seeks (seek.ts seekRanges), each its own take, in the fetch order, under the
 * window's LIMIT:
 *
 *   SELECT <heading> FROM ((SELECT <heading> FROM (D) AS r1(...) WHERE seek1 ORDER BY <order> LIMIT <size>)
 *                          UNION ALL ... UNION ALL
 *                          (SELECT <heading> FROM (D) AS rn(...) WHERE seekn ORDER BY <order> LIMIT <size>)) AS u(...)
 *   ORDER BY <order> LIMIT <size>
 *
 * Each seek is an index range read in the order, its first `size` rows, and every row of a seek precedes every row of
 * the next, so the window is the concatenation's first `size`: its rows read at most one descent and `size` entries a
 * seek, whichever of the seeks' merge or their sort PostgreSQL runs.
 *
 * A positioned window is PostgreSQL's own OFFSET over the same order: no seek, and OFFSET the window's position, the
 * count of D's rows before it, which the completed order, total over D, makes exact for the statement's snapshot. Its
 * executor reads and discards those rows, through the same index scan a keyset window's order reads, so its cost grows
 * with its position, where a keyset window's does not.
 *
 * A window over a union of arms (`arms`) bounds each arm by the window: each arm its own take in its order (PageArm),
 * past the window's anchor and LIMIT its size, or, positioned, from the order's first row and LIMIT its position plus
 * its size; the window the UNION's first rows under the window's order, past its OFFSET for a positioned one. Under a
 * total order the first n of a union lie among each arm's first n, so no arm walks past n rows of its own, n the size
 * or the position plus the size, where read whole each arm read every row of its kind and the union sorted them.
 *
 * A window's attachment part reads the rows the window delivers: take(k), as its rows part. Over a heterogeneous union
 * each group's part takes k and the runtime keeps the first k of their merge, so the group rows an attachment reads are
 * the group's first k whose place in the merge is within k (retainedGroupRows): fewer than k tuples of every group's
 * first k precede them in the fetch order. The first k of the union lie among the first k of each group, so a kept
 * tuple's predecessors are all counted, and an unkept one has at least k.
 */
export const pagedRows = (cx: LowerContext, spec: PagedRowsSpec): Select => {
	const [a0, a1, ...as] = spec.arms
	if (a0 === undefined || a1 === undefined) {
		return windowOf(cx, spec, spec.rel)
	}
	const limit = spec.limit()
	/**
	 * Each arm's rows the window may hold: its first `limit` past the window's anchor; a positioned window's, its first
	 * `offset` + `limit` from the order's first row, the window's own rows among the union's first that many.
	 */
	const reach =
		spec.start.kind === "offset"
			? {
					start: edgeStart,
					limit: binary("+", limit, spec.start.offset.value()),
					offset: rowCount(spec.start.offset.value())
				}
			: { start: spec.start, limit, offset: unskipped }
	const bounded = (arm: PageArm): Select =>
		windowOf(
			cx,
			{ ...spec, start: reach.start, order: arm.order, limit: () => reach.limit },
			arm.rel
		)
	const all = cx.wrap(
		select(setOperation("UNION", [bounded(a0), bounded(a1), ...as.map(bounded)])),
		spec.heading,
		spec.origin
	)
	return {
		...select(
			keyedSet(headingTargets(spec.heading, all.map), [all.item], [], "a page's bounded arms")
		),
		orderBy: fetchOrder(spec.direction, spec.order(all.map)),
		limit: rowCount(limit),
		offset: reach.offset
	}
}

/** The window of `spec` over the rows `rel` lowers (`pagedRows`): D's, or one arm's of D under the arm's order. */
const windowOf = (
	cx: LowerContext,
	spec: PagedRowsSpec,
	rel: (cx: LowerContext) => OperandSelect
): Select => {
	const ordered = (map: ColumnMap): ReadonlyArray<OrderItem> => {
		const declared = spec.order(map)
		return fetchOrder(spec.direction, declared)
	}
	/** D's rows `source` holds where `where` holds, in the fetch order, the window's size of them past `offset`. */
	const take = (
		source: InputSource,
		limit: Expr,
		where: Expr | undefined,
		offset: Offset
	): Select => {
		const orderBy = ordered(source.map)
		return {
			...select(
				keyedSet(
					headingTargets(spec.heading, source.map),
					[source.item],
					where === undefined ? [] : [where],
					"a page's rows"
				)
			),
			orderBy,
			limit: orderedLimit("page seek", orderBy, limit),
			offset
		}
	}
	const source = cx.wrap(rel(cx), spec.heading, spec.origin)
	const limit = spec.limit()
	const start = spec.start
	switch (start.kind) {
		case "edge":
			return take(source, limit, undefined, unskipped)
		case "offset":
			return take(source, limit, undefined, rowCount(start.offset.value()))
		case "seek": {
			const { seek, boundaries } = start.anchor
			const keys = boundaries.seekKeys(source.map, spec.bounds)
			const [first, ...rest] = seekRanges(keys, seek, cx.names)
			const head = take(source, limit, rangePredicate(keys, first, seek, cx.names), unskipped)
			if (!isNonEmpty(rest)) {
				return head
			}
			const seeks = unionAll("disjoint", [
				head,
				...rest.map((range) => {
					const own = cx.wrap(rel(cx), spec.heading, spec.origin)
					const ownKeys = boundaries.seekKeys(own.map, spec.bounds)
					return take(own, limit, rangePredicate(ownKeys, range, seek, cx.names), unskipped)
				})
			])
			const all = cx.wrap(select(seeks), spec.heading, spec.origin)
			return {
				...select(
					keyedSet(headingTargets(spec.heading, all.map), [all.item], [], "a page's seeks")
				),
				orderBy: ordered(all.map),
				limit: rowCount(limit)
			}
		}
	}
}

interface DrivenRowsSpec {
	/**
	 * S (driver.ts DriverValues): the rows of the prefix's columns the call reads, as a FROM item and its columns by the
	 * driver's names; the unit row where the call's points fix the whole prefix.
	 */
	readonly values: { readonly item: FromItem; readonly map: ColumnMap }
	/** One part's driver rows at S's row `values`, the prefix and the interval its filter, its columns named as D's. */
	readonly driver: (cx: LowerContext, values: ColumnMap) => OperandSelect
	readonly driverHeading: Heading
	/** D's heading, which the window delivers. */
	readonly heading: Heading
	readonly origin: NameOrigin
	readonly start: WindowStart
	/**
	 * The sides of the driver's fields, by D's names, each part's own conditions bound: its prefix and its interval
	 * (driver.ts driverBounds), which no seek's run of several keys is led by (seek.ts Seek).
	 */
	readonly bounds: FieldBounds
	readonly direction: PageDirection
	/** The ORDER BY in the declared order, over a map holding the order's columns: the driver rows' or D's. */
	readonly order: (map: ColumnMap, heading: Heading) => ReadonlyArray<OrderItem>
	/**
	 * The window's size, allocated after the rows' own placeholders and before the seek's or the offset's, at its first
	 * call, and read by every later one (seek.ts CountSlot).
	 */
	readonly limit: () => Expr
	/** D read at each driver row's key, its key columns read through `keys`, the driver row's (semi-join readPerDrivingRow). */
	readonly rows: (keys: ColumnMap) => { readonly item: FromItem; readonly map: ColumnMap }
	/**
	 * D's heading columns the window reads from the merged driver rows, each the driver row's own value, its bytes and its
	 * PostgreSQL type (driver.ts DriverColumn `spelled`); every other column is D's own.
	 */
	readonly driverSpelled: ReadonlyArray<FieldName>
}

/**
 * SELECT <D's heading> FROM (SELECT <the driver's columns> FROM <S> AS s, LATERAL (<one part: pagedRows over the
 * driver's rows at s>) AS w ORDER BY <the order> LIMIT <size> [OFFSET <offset>]) AS m, LATERAL (<D at m's key>) AS d
 * ORDER BY <the order, reversed when backward>, each of the driver's columns D holds at the driver row's own value
 * read from m (DrivenRowsSpec `driverSpelled`), the rest from d.
 *
 * A driven window (lower/shapes/page/driver.ts): for each row of S, the take of its driver alone at that row's prefix,
 * at most the window's size of its rows from the window's start (from the order's first row, o + k of them, past an
 * offset o), each seek and the order reading the driver's columns, which an index on the prefix's columns then the order
 * reads in order, the interval bounding its scan; then the parts' driver rows merged in the order and cut at the
 * window's size, past the offset; then D read once per kept row at its key, a LATERAL PostgreSQL never pulls up, whose
 * region's chain leads with the driver's whole key, so no row the offset skips is read past its driver's index entry.
 * Each driver row meets exactly one row of D, and the parts are disjoint
 * (driver.ts, the rule and its proof), so the window's rows are D's first `size` from its start: the first k of a
 * disjoint union lie among each part's first k. No row of D beyond the parts' takes is read, whatever the statistics
 * state; where the call's points fix the whole prefix, S is one row and the window one part.
 *
 * Every order column is one of the driver's (driver.ts (iii)), and D's row at a driver row's key holds it at the
 * driver row's value. Where that value is the driver row's own, its bytes and its type (driver.ts DriverColumn
 * `spelled`), the window reads it from m, which PostgreSQL reads first and delivers in the fetch order, forward or
 * backward (its ORDER BY and LIMIT), and the nested loop reading D at m's rows keeps that order, so neither the
 * window's ORDER BY nor any reader's order over its columns (a part's, pulled up through these targets, sql/pull-up.ts)
 * sorts above it. A copy read from d, behind the LATERAL's OFFSET, PostgreSQL cannot equate with m's, and the binding
 * writes an equality of the two into d (sql/bind.ts derivedEntry), never beside it, so an order over such a copy is
 * sorted again.
 */
export const drivenRows = (cx: LowerContext, spec: DrivenRowsSpec): Select => {
	const start = spec.start
	/** The window's offset, which each part reads past from the order's first row and the merge skips. */
	const skipped = (): Offset =>
		start.kind === "offset" ? rowCount(start.offset.value()) : unskipped
	const part = cx.lateralQuery((inside) =>
		pagedRows(inside, {
			rel: (within) => spec.driver(within, spec.values.map),
			arms: [],
			heading: spec.driverHeading,
			origin: spec.origin,
			start: start.kind === "offset" ? edgeStart : start,
			bounds: spec.bounds,
			direction: spec.direction,
			order: (map) => spec.order(map, spec.driverHeading),
			limit: () => {
				const size = spec.limit()
				const offset = skipped()
				return offset.kind === "none" ? size : binary("+", offset.count, size)
			}
		})
	)
	const limit = spec.limit()
	const offset = skipped()
	const w = cx.wrapLateral(part, spec.driverHeading, spec.origin, true)
	const parts = spec.order(w.map, spec.driverHeading)
	const merged: Select = {
		...select(
			keyedSet(
				headingTargets(spec.driverHeading, w.map),
				[spec.values.item, w.item],
				[],
				"a driven window's merged parts"
			)
		),
		orderBy: fetchOrder(spec.direction, parts),
		limit: rowCount(limit),
		offset
	}
	const m = cx.wrap(merged, spec.driverHeading, spec.origin)
	const d = spec.rows(m.map)
	const read: ColumnMap = new Map([
		...d.map,
		...spec.driverSpelled.map((c) => [c, columnIn(m.map, c)] as const)
	])
	return {
		...select(
			keyedSet(headingTargets(spec.heading, read), [m.item, d.item], [], "a driven window's rows")
		),
		orderBy: fetchOrder(spec.direction, spec.order(read, spec.heading))
	}
}

interface PagedGroup {
	/** Its rows, lowered by `cx`, the context of the query that reads them. */
	readonly rows: (cx: LowerContext) => Select
	readonly heading: Heading
}

/**
 * Every group's rows read through the comparators, which each group's completed order makes a key of its rows, and the
 * discriminant among them tells the groups apart, so the arms are pairwise disjoint, under the comparators' heading
 * (`heading`): what a window of a union of heading groups compares its own group's rows with (retainedGroupRows,
 * positionedGroupRows), lowered by `inside`, the scope inside the sub-link that reads them.
 */
const groupsByComparators = (
	inside: CorrelatedContext,
	spec: Pick<RetainedGroupSpec, "groups" | "origin" | "comparators">
): { readonly heading: Heading; readonly all: InputSource } => {
	const union = unionAll(
		"disjoint",
		mapNonEmpty(spec.groups, (g) => {
			const source = inside.wrap(g.rows(inside), g.heading, spec.origin)
			return keyedSet(
				spec.comparators.map((c) => target(comparatorColumn(source.map, c))),
				[source.item],
				[],
				"a page group's first rows"
			)
		})
	)
	const heading: Heading = spec.comparators.map((c) => ({ name: c.field, type: c.type }))
	return { heading, all: inside.wrap(select(union), heading, spec.origin) }
}

interface RetainedGroupSpec {
	/**
	 * Every heading group's paged rows, each lowered by pagedRows bounded by the window's size at every call, so no name is
	 * defined twice in the statement, and its heading.
	 */
	readonly groups: NonEmptyReadonlyArray<PagedGroup>
	/** The group whose kept rows these are. */
	readonly own: PagedGroup
	readonly origin: NameOrigin
	readonly comparators: ReadonlyArray<PageComparator>
	readonly direction: PageDirection
	readonly size: Expr
}

/**
 * The rows of one heading group that a window of the union keeps (see the header):
 *
 *   SELECT <heading> FROM (<the group's first k>) AS r1(...)
 *   WHERE (SELECT count(*) FROM (<each group's first k, its comparators> UNION ALL ...) AS r2(...)
 *          WHERE <r2 precedes r1 in the fetch order>) < k
 */
export const retainedGroupRows = (cx: LowerContext, spec: RetainedGroupSpec): Select => {
	const kept = cx.wrap(spec.own.rows(cx), spec.own.heading, spec.origin)
	const predecessors = subquery(cx.inSublink(), (inside) => {
		const { all } = groupsByComparators(inside, spec)
		/**
		 * Strictly before in the fetch order: before in the declared order for a forward page, after it for a backward
		 * one, a predicate over rows no index reads in order, so no side of a key's values starts a range of it.
		 */
		const precedes = seekPredicate(
			seekKeysOf(
				spec.comparators.map((comparator) => ({
					comparator,
					column: comparatorColumn(all.map, comparator),
					boundary: comparatorColumn(kept.map, comparator),
					bounds: noSides
				}))
			),
			{ side: spec.direction === "forward" ? "precedes" : "follows" },
			inside.names
		)
		return select(provedCore("oneRow", [target(countStar())], [all.item], [precedes]))
	})
	return select(
		provedCore(
			"keyed",
			headingTargets(spec.own.heading, kept.map),
			[kept.item],
			[lt(predecessors, spec.size)]
		)
	)
}

interface PositionedGroupSpec {
	/**
	 * Every heading group's first rows, each lowered by pagedRows from the order's first row and bounded by the
	 * window's reach, its offset plus its size, at every call, so no name is defined twice in the statement, and its
	 * heading.
	 */
	readonly groups: NonEmptyReadonlyArray<PagedGroup>
	/** The group whose rows of the window these are. */
	readonly own: PagedGroup
	readonly origin: NameOrigin
	readonly comparators: ReadonlyArray<PageComparator>
	readonly offset: Expr
	readonly size: Expr
	/**
	 * The order the group's rows are read in, over its own heading: the fetch order where its rows part delivers them,
	 * which the runtime merges with the other groups' as lists already in that order (runtime/lower/union.ts
	 * mergeHeadingGroups), and none where its attachments read them.
	 */
	readonly order: DeliveredOrder
}

/**
 * The rows of one heading group that a positioned window of the union holds, its rows part's and its attachments'
 * alike, in `order`:
 *
 *   SELECT <heading> FROM (<the group's first o+k>) AS r1(...)
 *   WHERE EXISTS (SELECT 1 FROM (SELECT <comparators> FROM (<each group's first o+k, its comparators> UNION ALL ...)
 *                                AS r2(...) ORDER BY <the order> LIMIT k OFFSET o) AS w(...)
 *                 WHERE w.c1 = r1.c1 AND ...)
 *
 * The first n tuples of the union lie among the first n of each group, so the window's tuples, the union's [o, o+k),
 * are the [o, o+k) of the union of each group's first o+k comparator tuples, ordered by the completed order, which those
 * tuples are a key of and the discriminant among them tells the groups apart: the subquery `w`, PostgreSQL's own OFFSET
 * over that union. A group's rows of the window are its first o+k rows whose tuple `w` holds, compared as facts' fields
 * (ir/compare.ts factFieldEq): each comparator's own equality, and a float's zero of one sign, since the order tells -0
 * and +0 apart (seek.ts Seek), so the zero `w` holds is no other's. Each group's part
 * delivers exactly its rows of the window, so a positioned window's groups, merged on the order, are the window, which
 * the runtime's merge and cut keep whole (union/index.ts mergeHeadingGroups). Its cost grows with its position, each
 * group's first o+k read and the union's sorted, as a positioned window's OFFSET does over one relation.
 */
export const positionedGroupRows = (cx: LowerContext, spec: PositionedGroupSpec): Select => {
	const kept = cx.wrap(spec.own.rows(cx), spec.own.heading, spec.origin)
	const order = { keys: spec.comparators.map((c) => ({ column: c.field, dir: c.direction })) }
	const held = exists(cx.inSublink(), (inside) => {
		const { heading, all } = groupsByComparators(inside, spec)
		const windowTuples: Select = {
			...select(
				provedCore(
					"keyed",
					spec.comparators.map((c) => target(comparatorColumn(all.map, c))),
					[all.item],
					[]
				)
			),
			orderBy: completedOrderItems(order, heading, all.map),
			limit: rowCount(spec.size),
			offset: rowCount(spec.offset)
		}
		const w = inside.wrap(windowTuples, heading, spec.origin)
		return simpleSelect(
			[target(lit.int(1, types.integer))],
			[w.item],
			spec.comparators.map((c) =>
				factFieldEq(c.type, comparatorColumn(w.map, c), comparatorColumn(kept.map, c), inside.names)
			)
		)
	})
	return {
		...select(provedCore("keyed", headingTargets(spec.own.heading, kept.map), [kept.item], [held])),
		orderBy: orderItemsIn(spec.order, spec.own.heading, kept.map)
	}
}
