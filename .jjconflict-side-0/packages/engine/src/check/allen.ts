import { rangeOperatorCodes, rangeOperatorMasks } from "#compiler/allen/atoms.ts"
import {
	type EndpointComparison,
	endpointMask,
	type KeyComparison,
	keyComparisons,
	keyLiteralMask,
	pointInMask,
	type RangeKey
} from "#compiler/allen/endpoints.ts"
import { buildAllen } from "#compiler/allen/lower.ts"
import {
	type AllenMask,
	complementMask,
	converseMask,
	intersectMasks,
	type RangeEndpoint,
	uniteMasks
} from "#compiler/allen/mask.ts"
import type { NodeId, ParamId } from "#compiler/core/ids.ts"
import type { DefinedOp, ExprSpec, RangeOpCode, ScalarExpr } from "#compiler/ir/expr.ts"
import { type ScalarType, type RangeCarrier, rangeOf } from "#compiler/ir/scalar.ts"
import {
	connectiveOps,
	definedRangeOp,
	endpointComparison,
	nativeOp,
	rangeEndpointCarrier
} from "#compiler/scalar/compute/registry.ts"
import { plainType } from "#compiler/scalar/native.ts"

/**
 * What a range operand denotes: a column of a node, a parameter, a literal range, or any other range expression by its
 * own label.
 */
type RangeOperand =
	| { readonly kind: "column"; readonly node: NodeId; readonly name: string }
	| { readonly kind: "param"; readonly param: ParamId }
	| { readonly kind: "literal"; readonly start: bigint; readonly end: bigint }
	| { readonly kind: "expr"; readonly expr: ScalarExpr }

const operandOf = (e: ScalarExpr): RangeOperand => {
	switch (e.kind) {
		case "column":
			return { kind: "column", node: e.column.node, name: e.column.name }
		case "param":
			return { kind: "param", param: e.param }
		case "literal":
			return e.value.kind === "range"
				? { kind: "literal", start: e.value.start, end: e.value.end }
				: { kind: "expr", expr: e }
		case "value":
		case "op":
		case "cast":
		case "domainCast":
		case "cond":
		case "cases":
		case "variant":
		case "closedAt":
		case "closedRow":
		case "closedHas":
		case "call":
			return { kind: "expr", expr: e }
	}
}

const sameOperand = (x: RangeOperand, y: RangeOperand): boolean => {
	switch (x.kind) {
		case "column":
			return y.kind === "column" && x.node === y.node && x.name === y.name
		case "param":
			return y.kind === "param" && x.param === y.param
		case "literal":
			return y.kind === "literal" && x.start === y.start && x.end === y.end
		case "expr":
			return y.kind === "expr" && x.expr.id === y.expr.id
	}
}

/** A range-valued expression: the expression, what it denotes, and its range carrier. */
export interface Range {
	readonly expr: ScalarExpr
	readonly operand: RangeOperand
	readonly carrier: RangeCarrier
}

/** A predicate over one pair of distinct ranges of one carrier: the relations of (a, b) it holds for. */
export interface PairPredicate {
	readonly a: Range
	readonly b: Range
	readonly mask: AllenMask
}

/** Whether two predicates are over one unordered pair. */
export const samePair = (p: PairPredicate, q: PairPredicate): boolean =>
	(sameOperand(p.a.operand, q.a.operand) && sameOperand(p.b.operand, q.b.operand)) ||
	(sameOperand(p.a.operand, q.b.operand) && sameOperand(p.b.operand, q.a.operand))

/** The predicate over (a, b), or undefined where the two are one range or of two carriers. */
const pairOver = (a: Range, b: Range, mask: AllenMask): PairPredicate | undefined =>
	sameOperand(a.operand, b.operand) || a.carrier !== b.carrier ? undefined : { a, b, mask }

/** How a connective joins the masks of its operands over one pair. */
export type PairJoin = "and" | "or"

const joins: { readonly [J in PairJoin]: (x: AllenMask, y: AllenMask) => AllenMask } = {
	and: intersectMasks,
	or: uniteMasks
}

/**
 * Two predicates over one pair (samePair) as the one predicate their conjunction or disjunction is, the second joined
 * under its mask over the first one's orientation.
 */
export const joinedPair = (p: PairPredicate, q: PairPredicate, join: PairJoin): PairPredicate => ({
	a: p.a,
	b: p.b,
	mask: joins[join](p.mask, sameOperand(p.a.operand, q.a.operand) ? q.mask : converseMask(q.mask))
})

/**
 * Predicates over one pair as the one predicate their conjunction or disjunction is, each joined under its mask over
 * the first one's orientation (joinedPair); undefined unless every part is over the first one's pair.
 */
export const joinedPairs = (
	parts: ReadonlyArray<PairPredicate>,
	join: PairJoin
): PairPredicate | undefined => {
	const [first, ...rest] = parts
	if (first === undefined) {
		return undefined
	}
	let joined = first
	for (const part of rest) {
		if (!samePair(first, part)) {
			return undefined
		}
		joined = joinedPair(joined, part, join)
	}
	return joined
}

/** The scalar catalogue's comparisons, by their native function. */
const endpointComparisons: ReadonlyMap<string, EndpointComparison> = new Map(
	(["eq", "ne", "lt", "le", "gt", "ge"] as const).map((c) => [c, c])
)

/** The range comparison of each key comparison, by its code: two ranges in range_ops' B-tree order. */
const rangeComparisonCodes = {
	lt: "range_lt",
	le: "range_le",
	eq: "range_eq",
	ge: "range_ge",
	gt: "range_gt"
} as const satisfies { readonly [C in KeyComparison]: RangeOpCode }

/**
 * The relations each range operator of an Allen formula and each range comparison holds for with its first operand as
 * A, by its code: what reads a range-valued pair predicate's leaf as a mask. range_eq is both, under one mask.
 */
const pairMasks: ReadonlyMap<string, AllenMask> = new Map([
	...rangeOperatorMasks,
	...keyComparisons.map(
		(cmp) => [rangeComparisonCodes[cmp], keyLiteralMask({ x: "range", cmp, y: "range" })] as const
	)
])

/**
 * The Allen reading of expressions: each predicate read once, its reading kept for the life of the reading, keyed by the
 * expression itself (traversal state of one reader, as a walk's seen-set is).
 */
export class AllenReading {
	readonly #pairs = new Map<ScalarExpr, PairPredicate>()
	/** The expressions read as no predicate over one pair, each read once as #pairs' are. */
	readonly #unpaired = new Set<ScalarExpr>()

	#range(e: ScalarExpr): Range | undefined {
		const range = rangeOf(e.type)
		return range === undefined
			? undefined
			: { expr: e, operand: operandOf(e), carrier: range.carrier }
	}

	/** The range and endpoint `Range.lower(s)` or `Range.upper(s)` reads, or undefined for any other expression. */
	#endpoint(
		e: ScalarExpr
	): { readonly range: Range; readonly endpoint: RangeEndpoint } | undefined {
		if (e.kind !== "op" || typeof e.op === "string") {
			return undefined
		}
		const endpoint: RangeEndpoint | undefined =
			e.op.code === "lower(anyrange)"
				? "lower"
				: e.op.code === "upper(anyrange)"
					? "upper"
					: undefined
		const [arg] = e.args
		if (endpoint === undefined || arg === undefined) {
			return undefined
		}
		const range = this.#range(arg)
		return range === undefined ? undefined : { range, endpoint }
	}

	/**
	 * A predicate that compares endpoints of two ranges, tests one range's endpoint as a point of another, is a range
	 * operator of an Allen formula between two ranges or compares them in range_ops' B-tree order; undefined for any
	 * other expression.
	 */
	leaf(e: ScalarExpr): PairPredicate | undefined {
		if (e.kind !== "op") {
			return undefined
		}
		const [l, r] = e.args
		if (l === undefined || r === undefined) {
			return undefined
		}
		if (typeof e.op !== "string") {
			if (e.op.code === "range_contains_elem") {
				const range = this.#range(l)
				const point = this.#endpoint(r)
				return range === undefined || point === undefined
					? undefined
					: pairOver(point.range, range, pointInMask(point.endpoint))
			}
			const holds = pairMasks.get(e.op.code)
			const a = this.#range(l)
			const b = this.#range(r)
			return holds === undefined || a === undefined || b === undefined
				? undefined
				: pairOver(a, b, holds)
		}
		const fn = nativeOp(e.op)?.fn
		const comparison = fn === undefined ? undefined : endpointComparisons.get(fn)
		if (comparison === undefined) {
			return undefined
		}
		const x = this.#endpoint(l)
		const y = this.#endpoint(r)
		return x === undefined || y === undefined
			? undefined
			: pairOver(x.range, y.range, endpointMask(x.endpoint, comparison, y.endpoint))
	}

	/**
	 * What predicate `e` is over one pair: a leaf, or a negation, conjunction or disjunction of predicates over one
	 * pair; undefined for any other expression.
	 */
	pair(e: ScalarExpr): PairPredicate | undefined {
		const read = this.#pairs.get(e)
		if (read !== undefined || this.#unpaired.has(e)) {
			return read
		}
		const out = this.#pairOf(e)
		if (out === undefined) {
			this.#unpaired.add(e)
		} else {
			this.#pairs.set(e, out)
		}
		return out
	}

	#pairOf(e: ScalarExpr): PairPredicate | undefined {
		if (e.kind !== "op") {
			return undefined
		}
		const fn = nativeOp(e.op)?.fn
		if (fn === "not") {
			const [arg] = e.args
			const inner = arg === undefined ? undefined : this.pair(arg)
			return inner === undefined ? undefined : { ...inner, mask: complementMask(inner.mask) }
		}
		if (fn === "and" || fn === "or") {
			const parts: Array<PairPredicate> = []
			for (const a of e.args) {
				const part = this.pair(a)
				if (part === undefined) {
					return undefined
				}
				parts.push(part)
			}
			return joinedPairs(parts, fn)
		}
		return this.leaf(e)
	}
}

/** Whether B holds A's lower or upper endpoint under every relation of `mask`. */
const holds = (mask: AllenMask): boolean =>
	(mask & ~pointInMask("lower")) === 0 || (mask & ~pointInMask("upper")) === 0

/**
 * The range of the pair that holds a point the other range gives, where the mask says so: B holds A's lower or upper
 * endpoint under every relation of the mask, or A holds one of B's. Undefined where neither does.
 */
export const pointHolder = (
	p: PairPredicate
): { readonly range: Range; readonly by: Range } | undefined => {
	if (holds(p.mask)) {
		return { range: p.b, by: p.a }
	}
	if (holds(converseMask(p.mask))) {
		return { range: p.a, by: p.b }
	}
	return undefined
}

/** How one reading of the IR's spelling of a mask makes its nodes: an operator node of a type, and a truth value. */
interface SpellingNodes<T> {
	readonly node: (op: DefinedOp, args: ReadonlyArray<T>, type: ScalarType) => T
	readonly truth: (value: boolean) => T
}

/**
 * The IR's spelling of a mask of (a, b) over ranges of `carrier`, its predicates of type `bool`, through `nodes`: the
 * mask's spelling (allen/lower.ts buildAllen) with each range literal one range operator node, negated by NOT; each key
 * literal the comparison of its two keys, an endpoint `lower(a)` or `upper(a)` by the endpoint carrier's native
 * comparison, a range by range_ops' B-tree comparison of the two (`a < b`, range_lt); and the connectives `and` and `or`.
 */
const spelled = <T>(
	mask: AllenMask,
	a: T,
	b: T,
	carrier: RangeCarrier,
	bool: ScalarType,
	nodes: SpellingNodes<T>
): T => {
	const point = plainType(rangeEndpointCarrier[carrier])
	const keys: { readonly [K in RangeKey]: (range: T) => T } = {
		lower: (range) => nodes.node(definedRangeOp("lower(anyrange)", carrier), [range], point),
		upper: (range) => nodes.node(definedRangeOp("upper(anyrange)", carrier), [range], point),
		range: (range) => range
	}
	const comparisons: { readonly [K in RangeKey]: (cmp: KeyComparison) => DefinedOp } = {
		lower: (cmp) => endpointComparison(carrier, cmp),
		upper: (cmp) => endpointComparison(carrier, cmp),
		range: (cmp) => definedRangeOp(rangeComparisonCodes[cmp], carrier)
	}
	const predicate = (op: DefinedOp, args: ReadonlyArray<T>): T => nodes.node(op, args, bool)
	return buildAllen(mask, a, b, {
		constant: nodes.truth,
		range: (op, negated, first, second) => {
			const positive = predicate(definedRangeOp(rangeOperatorCodes[op], carrier), [first, second])
			return negated ? predicate(connectiveOps.not, [positive]) : positive
		},
		key: (literal, x, y) =>
			predicate(comparisons[literal.x](literal.cmp), [keys[literal.x](x), keys[literal.y](y)]),
		and: (parts) => predicate(connectiveOps.and, parts),
		or: (parts) => predicate(connectiveOps.or, parts)
	})
}

/**
 * The Allen reading of the IR's range predicates, and the IR's one spelling of an Allen mask.
 *
 * For two nonempty half-open ranges the thirteen basic relations fix the order of all four endpoints, so a comparison of
 * an endpoint of A with an endpoint of B (eq, ne, lt, le, gt, ge) and the membership of an endpoint of A in B
 * (r.pointIn(Range.lower(a), b)) each hold for exactly a mask of relations (allen/endpoints.ts), as do each range
 * operator of an Allen formula between A and B (allen/atoms.ts) and each comparison of A with B in range_ops' B-tree
 * order, which orders them by their lower endpoints and then by their upper ones. Over one pair a conjunction is the
 * intersection of its parts' masks, a disjunction their union and a negation the complement, and a part that states the
 * pair B first joins under its mask's converse. A predicate over one pair of ranges is its mask, whichever way it was
 * written: the optimizer writes it as its mask's spelling (lower/optimize/simplify/allen.ts), and the physical analysis
 * reads from the mask whether one range holds a point of the other (analysis/physical/rules.ts).
 *
 * The reading rests on the range types' invariant: every value of a range type is a nonempty bounded half-open range
 * (ir/scalar.ts RangeType), and no grizzle expression is NULL (each carries its non-null proof), so on every row a
 * predicate and its mask's spelling agree. lower() of an empty range is NULL where a range operator answers it, and an
 * unbounded endpoint is NULL; neither is a grizzle value.
 *
 * A pair's two ranges are distinct operands of one carrier: two references to one column of one node, to one parameter
 * or to one literal range are one operand, and any other range expression is itself. A predicate over one range
 * (lower(a) < upper(a)) is over no pair. An r.allen of a range with itself is refused before it is spelled (core/causes.ts
 * Malformation selfComparison, query/build/walk.ts spellExpr, where r.find spells its rule): a
 * nonempty range relates to itself as equals alone, so its mask decides it on every row.
 *
 * It lives with the checker, which spells r.allen through allenExpr first; the physical analysis and the optimizer,
 * the layers above it, read the spelling back.
 *
 * The IR's spelling of a mask of (a, b) as a predicate of type `bool` (`spelled`), each node made by `emit`: the false
 * literal for the empty mask, the true literal for the full one. The checker's r.allen and the optimizer's normal form
 * both spell masks so, and the optimizer reads a spelling back by the same nodes (spellingOf).
 */
export const allenExpr = (
	mask: AllenMask,
	a: ScalarExpr,
	b: ScalarExpr,
	carrier: RangeCarrier,
	bool: ScalarType,
	emit: (spec: ExprSpec) => ScalarExpr
): ScalarExpr =>
	spelled(mask, a, b, carrier, bool, {
		node: (op, args, type) =>
			emit({
				kind: "op",
				form: "fixed",
				op,
				args,
				type,
				nonNull: "strict",
				volatility: "immutable"
			}),
		truth: (value) =>
			emit({
				kind: "literal",
				value: { kind: "bool", value },
				args: [],
				type: bool,
				nonNull: "literal"
			})
	})

/**
 * One node of a mask's spelling, read back: whether an expression is that node; an operator node's also carries its
 * operator and the matchers of its operands, where a leaf (a truth value's literal, a range operand) has neither.
 */
export type SpelledNode =
	| {
			readonly kind: "node"
			readonly is: (e: ScalarExpr) => boolean
			readonly op: DefinedOp
			readonly parts: ReadonlyArray<SpelledNode>
	  }
	| { readonly kind: "leaf"; readonly is: (e: ScalarExpr) => boolean }

/** Whether `args` are the nodes `parts` match, one for one in their order. */
const spells = (parts: ReadonlyArray<SpelledNode>, args: ReadonlyArray<ScalarExpr>): boolean =>
	parts.length === args.length && args.every((arg, at) => parts[at]?.is(arg) === true)

/** The spelling's nodes as matchers: an operator node of the operator over its operands, a truth value's literal. */
const matchers: SpellingNodes<SpelledNode> = {
	node: (op, parts) => ({
		kind: "node",
		is: (e) => e.kind === "op" && e.op === op && spells(parts, e.args),
		op,
		parts
	}),
	truth: (value) => ({
		kind: "leaf",
		is: (e) => e.kind === "literal" && e.value.kind === "bool" && e.value.value === value
	})
}

/** The matcher of a range operand: any expression that denotes it (`sameOperand`). */
const operandMatcher = (range: Range): SpelledNode => ({
	kind: "leaf",
	is: (e) => sameOperand(operandOf(e), range.operand)
})

/** A pair predicate's mask's spelling over its pair, as a matcher: what allenExpr writes of it, read back. */
export const spellingOf = (p: PairPredicate): SpelledNode =>
	spelled(
		p.mask,
		operandMatcher(p.a),
		operandMatcher(p.b),
		p.a.carrier,
		plainType("bool"),
		matchers
	)

/**
 * Whether `members`, the operands of a connective `join` over one pair, are its mask's spelling (spellingOf): one member
 * is the spelling itself, several are the operands of a spelling that is `join` of them, in their order.
 */
export const spelledBy = (
	spelling: SpelledNode,
	members: ReadonlyArray<ScalarExpr>,
	join: PairJoin
): boolean => {
	const [only, ...rest] = members
	return only !== undefined && rest.length === 0
		? spelling.is(only)
		: spelling.kind === "node" &&
				spelling.op === connectiveOps[join] &&
				spells(spelling.parts, members)
}
