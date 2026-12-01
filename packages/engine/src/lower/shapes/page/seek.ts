import {
	appendNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { TypeRef } from "#compiler/core/literal.ts"
import { type Direction, opposite } from "#compiler/core/order.ts"
import { type OperatorNames, operatorSchemaOf, typedCompare } from "#compiler/ir/compare.ts"
import type { BoundaryFill, OffsetFill, PageFill, SizeFill } from "#compiler/ir/products.ts"
import type { CompletedOrder, Heading, OrderKey } from "#compiler/ir/rel.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import {
	type ColumnMap,
	columnIn,
	type StatementParams
} from "#compiler/lower/conservative/context.ts"
import type { PageParamSlot } from "#compiler/lower/conservative/types.ts"
import { columnType } from "#compiler/runtime/lower/columns.ts"
import type { Expr, OrderItem } from "#compiler/sql/ast.ts"
import { and, asc, binary, desc, lit, or, row, slotParam, types } from "#compiler/sql/build.ts"

/**
 * The five window templates, one per anchor kind: first (start), after (after a key), last (end), before (before a
 * key) and at (at a position). Each is its own compiled variant, so no variant has a nullable boundary or offset slot.
 */
const pageVariants = ["first", "after", "last", "before", "at"] as const
export type PageVariant = (typeof pageVariants)[number]

/** The windows of no anchor, whose statements seek nothing. */
export type PlainVariant = Extract<PageVariant, "first" | "last">

/** The windows anchored at a key, whose statements seek past it. */
export type AnchoredVariant = Extract<PageVariant, "after" | "before">

/** The window at a position of the completed order, whose statement skips the rows before it. */
export type PositionedVariant = Extract<PageVariant, "at">

/** The page fills an anchored window's statements hold: its size and its comparators' boundaries. */
export type AnchoredFill = SizeFill | BoundaryFill

/** The page fills a positioned window's statements hold: its size and its offset. */
export type PositionedFill = SizeFill | OffsetFill

/**
 * The page fills a variant's statements hold: a plain window's are its size alone, so no binding of one reads a
 * boundary or an offset; an anchored window's are its size and its comparators' boundaries; a positioned window's its
 * size and its offset.
 */
export interface VariantFill {
	readonly first: SizeFill
	readonly after: AnchoredFill
	readonly last: SizeFill
	readonly before: AnchoredFill
	readonly at: PositionedFill
}

/**
 * The order a variant fetches in: the declared order for first, after and at, every direction reversed for last and
 * before.
 */
export type PageDirection = "forward" | "backward"

export const variantDirection = (variant: PageVariant): PageDirection => {
	switch (variant) {
		case "first":
		case "after":
		case "at":
			return "forward"
		case "last":
		case "before":
			return "backward"
	}
}

/**
 * Which side of the boundary a predicate selects; the boundary tuple itself never qualifies.
 *
 * The seek of a keyset window.
 *
 * An anchor's key names a strict boundary in the completed total order (k1, ..., km) with directions d1, ..., dm.
 * "After c" is lexicographically later in the declared order:
 *
 *   (k1 follows c1) OR (k1 = c1 AND k2 follows c2) OR ... OR (k1 = c1 AND ... AND k(m-1) = c(m-1) AND km follows cm)
 *
 * where follows is native > for an ascending key and native < for a descending one; "before c" reverses every
 * inequality. Every comparison is between non-null values, so the predicate is a plain
 * Boolean with no NULL branch.
 *
 * The expansion is the window's seeks, one for each run of consecutive keys of one direction (`seekRanges`): the keys
 * before the run equal to their boundaries, and the run strictly past its own, its native row comparison `(ki, ..., kj)
 * > (ci, ..., cj)` for ascending keys and `<` for descending ones, the plain comparison of a run of one key. Each seek
 * is an index range of the index the window's order reads, its equality prefix and its one strict range the index
 * condition, so no seek reads an entry it discards; the seeks are disjoint, and every row of one precedes every row of
 * the next in the fetch order, the seek of the longest equality prefix first. A window whose keys share one direction
 * is one seek, the row comparison of all of them; a window of mixed directions takes each seek's first `size` rows in
 * order and concatenates them under its LIMIT (rows.ts pagedRows), at most one seek a key: AlphaTest's order of
 * (number DESC, status ASC) after (c1, c2) reads `number = c1 AND status > c2`, then `number < c1`. Its expansion read
 * as one predicate holds a key the index condition binds in a filter (Law 2), and its OR reads every entry of the
 * index's prefix before the boundary.
 *
 * Every comparison is at the operator its key's type resolves (ir/compare.ts typedCompare): over a vector the
 * extension's qualified operator, since a role's search_path never holds the extension schema. A row comparison
 * resolves each member's operator by name, so a key of a qualified operator is a run of its own.
 *
 * The zero-column relation orders by the empty comparison tuple: nothing is strictly after or before it.
 *
 * Each boundary value is one placeholder, cast to its comparator's base type: a comparison parameter casts to the base
 * type, so the indexed column is never cast, and a domain field compares as its base. The values are the anchor key's
 * values as their comparators' codecs write them (adapter/page/window.ts).
 */
export interface Seek {
	readonly side: "follows" | "precedes"
}

/** The seek of an anchored window: strictly past its anchor in its fetch direction. */
export const anchoredSeek = (variant: AnchoredVariant): Seek => {
	switch (variant) {
		case "after":
			return { side: "follows" }
		case "before":
			return { side: "precedes" }
	}
}

/**
 * One position of the completed order as a window's anchor compares it: a field of the delivered heading, its
 * direction, and its type, whose codec writes the anchor key's value at that position.
 */
export interface PageComparator {
	readonly field: string
	readonly direction: Direction
	readonly type: ScalarType
}

/**
 * The comparators of a completed order over a delivered heading: exactly its keys, in order. The completion made the
 * order total on the result (logical/order.ts), so these keys identify a tuple and are a row's whole key; ORDER BY
 * columns a lowering appends where the physical facts do not prove the keys total never break a tie among them.
 */
export const pageComparators = (
	order: CompletedOrder,
	heading: Heading
): ReadonlyArray<PageComparator> =>
	order.keys.map((k: OrderKey) => ({
		field: k.column,
		direction: k.dir,
		type: columnType(heading, k.column)
	}))

/** A new placeholder of `params` the window fills with `fill`, cast to `sqlType`. */
const pageParam = <F extends PageFill>(
	params: StatementParams<PageParamSlot<F>>,
	fill: F,
	sqlType: TypeRef
): Expr =>
	slotParam(
		params.own((number): PageParamSlot<F> => ({
			kind: "page",
			placeholder: "value",
			number,
			fill
		})),
		sqlType
	)

/**
 * One count placeholder of one statement, `$n::bigint`, allocated into that statement's parameter list (its delivery's
 * params once the statement began) at its first use, after the statement's own parameters, and read by every later
 * one:
 *
 * - a window's size, which every window's statement holds, a plain window's alone: the most rows the window delivers,
 *   its rows statement's LIMIT and its attachments' bound alike. A size is any safe integer of at least 1, a bigint
 *   value, which LIMIT takes;
 * - a positioned window's offset: the count of rows of the completed order before the window, which its rows
 *   statement's OFFSET skips. A position is any safe integer of at least 0, a bigint value, which OFFSET takes.
 */
class CountSlot {
	readonly #allocate: () => Expr
	#placeholder: Expr | undefined

	constructor(allocate: () => Expr) {
		this.#allocate = allocate
	}

	/** The placeholder, allocated at its first use. */
	value(): Expr {
		this.#placeholder ??= this.#allocate()
		return this.#placeholder
	}
}

/** The size placeholder of a statement whose parameter list is `params` (CountSlot). */
const sizeSlot = <F extends PageFill>(
	params: StatementParams<PageParamSlot<F | SizeFill>>
): CountSlot => new CountSlot(() => pageParam<F | SizeFill>(params, { kind: "size" }, types.bigint))

/**
 * The boundary placeholders of an anchored window's statement, one per comparator, each cast to its
 * comparator's base type: the first seek allocates them into the statement's parameter list, in comparator order, and
 * every later seek of the statement reads the same ones.
 */
class BoundarySlots {
	readonly #params: StatementParams<PageParamSlot<AnchoredFill>>
	readonly #typeRef: (t: ScalarType) => TypeRef
	readonly #comparators: ReadonlyArray<PageComparator>
	#boundaries:
		| ReadonlyArray<{ readonly comparator: PageComparator; readonly boundary: Expr }>
		| undefined

	constructor(
		params: StatementParams<PageParamSlot<AnchoredFill>>,
		typeRef: (t: ScalarType) => TypeRef,
		comparators: ReadonlyArray<PageComparator>
	) {
		this.#params = params
		this.#typeRef = typeRef
		this.#comparators = comparators
	}

	/** The seek keys over the delivered columns `map`: each comparator's column against its boundary value. */
	seekKeys(map: ColumnMap): ReadonlyArray<SeekKey> {
		this.#boundaries ??= this.#comparators.map((comparator, position) => ({
			comparator,
			boundary: pageParam(
				this.#params,
				{ kind: "boundary", position, field: comparator.field },
				this.#typeRef(comparator.type)
			)
		}))
		return this.#boundaries.map(({ comparator, boundary }) => ({
			direction: comparator.direction,
			type: comparator.type,
			column: comparatorColumn(map, comparator),
			boundary
		}))
	}
}

/** An anchored statement's seek and the boundary placeholders it compares against. */
export interface Anchor {
	readonly seek: Seek
	readonly boundaries: BoundarySlots
}

/**
 * Where a window statement's rows begin in its fetch order: at the order's first row (`edge`, a plain window's), strictly
 * past its anchor (`seek`, an anchored window's: its seek and boundaries), or past its offset's count of rows (`offset`,
 * a positioned window's).
 */
export type WindowStart =
	| { readonly kind: "edge" }
	| { readonly kind: "seek"; readonly anchor: Anchor }
	| { readonly kind: "offset"; readonly offset: CountSlot }

/** A window's rows from the order's first row: a plain window's, and each heading group's of a positioned one. */
export const edgeStart: WindowStart = Object.freeze({ kind: "edge" })

/** A window statement's page placeholders: its size, and where its rows begin. */
export interface RequestSlots {
	readonly size: CountSlot
	readonly start: WindowStart
}

/** A plain window's statement's page placeholders over its parameter list `params`: its size alone. */
export const plainSlots = (params: StatementParams<PageParamSlot<SizeFill>>): RequestSlots => ({
	size: sizeSlot(params),
	start: edgeStart
})

/**
 * An anchored window's statement's page placeholders over its parameter list `params`: its size, and its seek `seek`
 * against one boundary per comparator, typed by `typeRef`.
 */
export const anchoredSlots = (
	params: StatementParams<PageParamSlot<AnchoredFill>>,
	typeRef: (t: ScalarType) => TypeRef,
	comparators: ReadonlyArray<PageComparator>,
	seek: Seek
): RequestSlots => ({
	size: sizeSlot(params),
	start: {
		kind: "seek",
		anchor: { seek, boundaries: new BoundarySlots(params, typeRef, comparators) }
	}
})

/** A positioned window's statement's page placeholders over its parameter list `params`: its size and its offset. */
export const positionedSlots = (
	params: StatementParams<PageParamSlot<PositionedFill>>
): RequestSlots => ({
	size: sizeSlot(params),
	start: {
		kind: "offset",
		offset: new CountSlot(() => pageParam<PositionedFill>(params, { kind: "offset" }, types.bigint))
	}
})

/**
 * One position of a seek: its direction, its comparator's type, the delivered column it reads, and the boundary value
 * it compares that column against.
 */
export interface SeekKey {
	readonly direction: Direction
	readonly type: ScalarType
	readonly column: Expr
	readonly boundary: Expr
}

/** The delivered column of `map` a comparator reads. */
export const comparatorColumn = (map: ColumnMap, comparator: PageComparator): Expr =>
	columnIn(map, comparator.field)

/** Whether `next` extends a run of keys led by `run`: one direction, and both keys' operators builtin, which a row
 * comparison resolves by name. */
const sameRun = (run: SeekKey, next: SeekKey, names: OperatorNames): boolean =>
	run.direction === next.direction &&
	operatorSchemaOf(names, run.type) === undefined &&
	operatorSchemaOf(names, next.type) === undefined

/** The operator by which a key strictly on `side` of its boundary value compares. */
const operator = (direction: Direction, seek: Seek): ">" | "<" =>
	(direction === "asc") === (seek.side === "follows") ? ">" : "<"

/**
 * One seek of a window (see Seek): the keys before `from` equal to their boundaries, and the keys from `from` up to
 * `to`, one run of one direction, strictly past theirs.
 */
export interface SeekRange {
	readonly from: number
	readonly to: number
}

/**
 * The seeks of `keys` in the fetch order (see Seek): one for each run of consecutive keys of one direction and builtin
 * operators, the last run's first, which ties the boundary on every key before it; the one seek of no keys, which
 * nothing strictly follows or precedes, over the zero-column relation.
 */
export const seekRanges = (
	keys: ReadonlyArray<SeekKey>,
	names: OperatorNames
): NonEmptyReadonlyArray<SeekRange> => {
	const starts = keys.flatMap((k, i) => {
		const before = keys[i - 1]
		return before !== undefined && sameRun(before, k, names) ? [] : [i]
	})
	const ranges = starts.map((from, r) => ({ from, to: starts[r + 1] ?? keys.length })).toReversed()
	return isNonEmpty(ranges) ? ranges : [{ from: 0, to: 0 }]
}

/**
 * The predicate of one seek of `keys` against their boundary values: the keys before the range at their boundaries,
 * and the range's keys strictly past theirs, one native row comparison of several, the plain comparison of one; false
 * over the empty range of the zero-column relation.
 */
export const rangePredicate = (
	keys: ReadonlyArray<SeekKey>,
	range: SeekRange,
	seek: Seek,
	names: OperatorNames
): Expr => {
	const run = keys.slice(range.from, range.to)
	if (!isNonEmpty(run)) {
		return lit.bool(false)
	}
	const [first] = run
	const op = operator(first.direction, seek)
	const past =
		run.length === 1
			? typedCompare(op, first.type, first.column, first.boundary, names)
			: binary(op, row(mapNonEmpty(run, (k) => k.column)), row(mapNonEmpty(run, (k) => k.boundary)))
	return and(
		appendNonEmpty(
			keys.slice(0, range.from).map((k) => typedCompare("=", k.type, k.column, k.boundary, names)),
			past
		)
	)
}

/**
 * The seek predicate of `keys` against their boundary values, one predicate: the disjunction of the window's seeks, a
 * predicate over rows no index reads in order (rows.ts retainedGroupRows); false over the empty comparison tuple, which
 * no tuple strictly follows or precedes.
 */
export const seekPredicate = (
	keys: ReadonlyArray<SeekKey>,
	seek: Seek,
	names: OperatorNames
): Expr => or(mapNonEmpty(seekRanges(keys, names), (r) => rangePredicate(keys, r, seek, names)))

/** ORDER BY items with every direction reversed: last and before reverse every sort direction. */
export const reversedOrder = (items: ReadonlyArray<OrderItem>): ReadonlyArray<OrderItem> =>
	items.map((item) => (item.direction === "DESC" ? asc(item.expr) : desc(item.expr)))

/** The ORDER BY items a window of `direction` fetches in: `items` forward, reversed backward. */
export const fetchOrder = (
	direction: PageDirection,
	items: ReadonlyArray<OrderItem>
): ReadonlyArray<OrderItem> => (direction === "backward" ? reversedOrder(items) : items)

/**
 * A completed order with every direction reversed: the fetch order of a backward variant, which a heading-group merge
 * reads.
 */
export const reversedCompletedOrder = (order: CompletedOrder): CompletedOrder => ({
	keys: order.keys.map((k) => ({ column: k.column, dir: opposite(k.dir) }))
})
