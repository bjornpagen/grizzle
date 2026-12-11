import {
	type AllenMask,
	allenMaskWhere,
	allenPlaces,
	intersectMasks,
	placeOrder,
	type RangeEndpoint
} from "#compiler/allen/mask.ts"

/** The comparisons of two endpoints, by the scalar catalogue's names. */
export type EndpointComparison = "eq" | "ne" | "lt" | "le" | "gt" | "ge"

const comparisons: { readonly [C in EndpointComparison]: (order: number) => boolean } = {
	eq: (order) => order === 0,
	ne: (order) => order !== 0,
	lt: (order) => order < 0,
	le: (order) => order <= 0,
	gt: (order) => order > 0,
	ge: (order) => order >= 0
}

/**
 * The relations of (A, B) under which `x(A) cmp y(B)` holds: each relation places A's x among B's endpoints, which
 * orders it against B's y.
 */
const comparisonMask = (x: RangeEndpoint, cmp: EndpointComparison, y: RangeEndpoint): AllenMask =>
	allenMaskWhere((relation) => comparisons[cmp](placeOrder(allenPlaces[relation][x], y)))

type ComparisonMasks = {
	readonly [C in EndpointComparison]: { readonly [E in RangeEndpoint]: AllenMask }
}

const comparisonMasksOf = (x: RangeEndpoint): ComparisonMasks => {
	const against = (cmp: EndpointComparison) => ({
		lower: comparisonMask(x, cmp, "lower"),
		upper: comparisonMask(x, cmp, "upper")
	})
	return {
		eq: against("eq"),
		ne: against("ne"),
		lt: against("lt"),
		le: against("le"),
		gt: against("gt"),
		ge: against("ge")
	}
}

/** Every endpoint comparison's mask, by A's endpoint, the comparison and B's endpoint. */
const endpointMasks: { readonly [E in RangeEndpoint]: ComparisonMasks } = {
	lower: comparisonMasksOf("lower"),
	upper: comparisonMasksOf("upper")
}

/**
 * The relations of (A, B) under which `x(A) cmp y(B)` holds: an endpoint predicate as an Allen mask.
 *
 * For two nonempty half-open ranges A = [a0, a1) and B = [b0, b1), the basic relation fixes the order of all four
 * endpoints (allenPlaces), so every comparison of an endpoint of A with an endpoint of B, and every membership of an
 * endpoint of A in B, holds for exactly a set of relations: a mask. A conjunction of such predicates over one ordered
 * pair is the intersection of their masks, a disjunction the union, a negation the complement, and swapping the
 * operands is the converse. Each mask is read off the relations' places, the one definition the range operators' masks
 * and so the offline table derive from too; none restates a relation.
 *
 * The masks hold only where neither range is empty or unbounded: lower() of an empty range is NULL where a range
 * operator answers it, and an unbounded endpoint is NULL. A grizzle range is neither, and no grizzle expression is NULL.
 */
export const endpointMask = (
	x: RangeEndpoint,
	cmp: EndpointComparison,
	y: RangeEndpoint
): AllenMask => endpointMasks[x][cmp][y]

/** The comparisons a B-tree orders its keys by: every comparison but `ne`, which no B-tree strategy states. */
export type KeyComparison = Exclude<EndpointComparison, "ne">

/** Every key comparison, in the key codes' order (KeyCode). */
export const keyComparisons = [
	"lt",
	"le",
	"eq",
	"ge",
	"gt"
] as const satisfies ReadonlyArray<KeyComparison>

/**
 * A key of a range a B-tree holds: one of its endpoints, or the range itself, which range_ops' B-tree class orders by
 * its lower endpoint and then by its upper (rangetypes.c range_cmp).
 */
export type RangeKey = RangeEndpoint | "range"

/**
 * A comparison `x(A) cmp y(B)` of a key of range A with a key of range B, both endpoints or both the ranges themselves:
 * what a B-tree of the key x of A, or of y of B, serves as an index condition, an equality of the key or a range of it.
 */
export type KeyLiteral =
	| { readonly x: RangeEndpoint; readonly cmp: KeyComparison; readonly y: RangeEndpoint }
	| { readonly x: "range"; readonly cmp: KeyComparison; readonly y: "range" }

/**
 * A key literal's code in the Allen table (allen/table.generated.ts): `x * 10 + cmp * 2 + y` for a comparison of
 * endpoints, the endpoints lower 0 and upper 1, the comparisons lt, le, eq, ge and gt 0 to 4; `20 + cmp` for a
 * comparison of the ranges.
 */
export type KeyCode =
	| 0
	| 1
	| 2
	| 3
	| 4
	| 5
	| 6
	| 7
	| 8
	| 9
	| 10
	| 11
	| 12
	| 13
	| 14
	| 15
	| 16
	| 17
	| 18
	| 19
	| 20
	| 21
	| 22
	| 23
	| 24

const endpoints = (x: RangeEndpoint, cmp: KeyComparison, y: RangeEndpoint): KeyLiteral => ({
	x,
	cmp,
	y
})

const ranges = (cmp: KeyComparison): KeyLiteral => ({ x: "range", cmp, y: "range" })

/** Each code's key literal (KeyCode). */
const keyLiterals: { readonly [C in KeyCode]: KeyLiteral } = {
	0: endpoints("lower", "lt", "lower"),
	1: endpoints("lower", "lt", "upper"),
	2: endpoints("lower", "le", "lower"),
	3: endpoints("lower", "le", "upper"),
	4: endpoints("lower", "eq", "lower"),
	5: endpoints("lower", "eq", "upper"),
	6: endpoints("lower", "ge", "lower"),
	7: endpoints("lower", "ge", "upper"),
	8: endpoints("lower", "gt", "lower"),
	9: endpoints("lower", "gt", "upper"),
	10: endpoints("upper", "lt", "lower"),
	11: endpoints("upper", "lt", "upper"),
	12: endpoints("upper", "le", "lower"),
	13: endpoints("upper", "le", "upper"),
	14: endpoints("upper", "eq", "lower"),
	15: endpoints("upper", "eq", "upper"),
	16: endpoints("upper", "ge", "lower"),
	17: endpoints("upper", "ge", "upper"),
	18: endpoints("upper", "gt", "lower"),
	19: endpoints("upper", "gt", "upper"),
	20: ranges("lt"),
	21: ranges("le"),
	22: ranges("eq"),
	23: ranges("ge"),
	24: ranges("gt")
}

/** Every key code, in code order. */
export const keyCodes: ReadonlyArray<KeyCode> = [
	0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24
]

export const keyLiteral = (code: KeyCode): KeyLiteral => keyLiterals[code]

/**
 * The relations of (A, B) under which `A cmp B` holds in range_ops' B-tree order: the order of their lower endpoints, and
 * where those are one, of their upper ones, each read off the relation's places.
 */
const rangeOrderMask = (cmp: KeyComparison): AllenMask =>
	allenMaskWhere((relation) => {
		const places = allenPlaces[relation]
		const lower = Math.sign(placeOrder(places.lower, "lower"))
		const upper = Math.sign(placeOrder(places.upper, "upper"))
		return comparisons[cmp](2 * lower + upper)
	})

/** The relations of (A, B) a key literal holds for. */
export const keyLiteralMask = (literal: KeyLiteral): AllenMask =>
	literal.x === "range"
		? rangeOrderMask(literal.cmp)
		: endpointMask(literal.x, literal.cmp, literal.y)

/**
 * A conjunction of key literals, in ascending code order: one arm of a key cover, which one B-tree of either range's keys
 * serves.
 */
export type KeyArm = ReadonlyArray<KeyCode>

/** A disjunction of key arms, ascending in code order: what the table spells a mask by where its arms cover it. */
export type KeyCover = ReadonlyArray<KeyArm>

/**
 * The relations of (A, B) under which B holds A's endpoint x as a point, `B @> x(A)` (r.pointIn(x(A), B)): b0 <= x(A)
 * and x(A) < b1, B being half-open.
 */
const pointInMasks: { readonly [E in RangeEndpoint]: AllenMask } = {
	lower: intersectMasks(endpointMask("lower", "ge", "lower"), endpointMask("lower", "lt", "upper")),
	upper: intersectMasks(endpointMask("upper", "ge", "lower"), endpointMask("upper", "lt", "upper"))
}

export const pointInMask = (x: RangeEndpoint): AllenMask => pointInMasks[x]
