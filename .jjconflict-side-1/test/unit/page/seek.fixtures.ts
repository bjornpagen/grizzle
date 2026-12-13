/** What the properties of seek.test.ts read: its spaces, models and helpers. */

import { Array as Arr, Formatter, type Order, String as Str } from "effect"
import { type Direction } from "#compiler/core/order.ts"
import {
	anchoredSeek,
	bothSides,
	noSides,
	type Seek,
	type SeekKey,
	type Side,
	type Sides
} from "#compiler/lower/shapes/page/seek.ts"
import { plainType } from "#compiler/scalar/native.ts"
import type { BinaryOperator, Expr } from "#compiler/sql/ast.ts"
import { col, param, types } from "#compiler/sql/build.ts"
import { testTypeSchema } from "#test/support/sql.ts"

/** What a case of the seeks' property reaches. */
export type SeekFeature =
	| `${0 | 1 | 2 | 3} keys`
	| "keys of mixed directions, several seeks"
	| "a key bounded on its seek's side leads no run of several"

/** The sides a key's values are bounded on beside its seek: none, from below, from above, or both, an equality's. */
const boundSets: Arr.NonEmptyReadonlyArray<Sides> = [
	noSides,
	new Set<Side>(["lower"]),
	new Set<Side>(["upper"]),
	bothSides
]

/** Every sequence of `m` keys' bounds. */
export const boundSequences = (m: number): ReadonlyArray<ReadonlyArray<Sides>> =>
	m === 0 ? [[]] : Arr.flatMap(boundSequences(m - 1), (b) => Arr.map(boundSets, (s) => [...b, s]))

/** The side a strict comparison `op` starts its range from: `>` from below, `<` from above. */
const startOf = (op: ">" | "<"): Side => (op === ">" ? "lower" : "upper")

/** The strict comparison a key of direction `d` reads past its boundary under `seek`. */
const strictOf = (seek: Seek, d: Direction): ">" | "<" =>
	(d === "asc") === (seek.side === "follows") ? ">" : "<"

/**
 * The fewest seeks of keys of `dirs`, bounded as `bounds` says, under `seek`: one a run of consecutive keys of one
 * direction, a run of several led by a key bounded on no side its comparison starts from; one for the empty tuple, the
 * zero-column relation's.
 */
export const runsOf = (
	dirs: ReadonlyArray<Direction>,
	bounds: ReadonlyArray<Sides>,
	seek: Seek
): number =>
	Math.max(
		1,
		Arr.reduce(dirs, { runs: 0, leader: -1 }, (at, d, i) => {
			const led = dirs[at.leader]
			const open =
				led !== undefined && !(bounds[at.leader] ?? noSides).has(startOf(strictOf(seek, led)))
			return led === d && open ? at : { runs: at.runs + 1, leader: i }
		}).runs
	)

/**
 * Whether a seek's strict comparison of several keys, a row comparison, is led by a key `bounds` leaves unbounded on
 * the side it starts from (seek.ts Seek); a comparison of one key, or no keys, is led by none.
 */
export const ledUnbounded = (e: Expr, bounds: ReadonlyArray<Sides>): boolean => {
	const last = (e.kind === "and" ? e.args : [e]).at(-1)
	const first = last?.kind === "rowCompare" ? last.pairs[0][0] : undefined
	return (
		first?.kind !== "column" ||
		last?.kind !== "rowCompare" ||
		(last.op !== ">" && last.op !== "<") ||
		!(bounds[Number(Str.slice(1)(first.column))] ?? noSides).has(startOf(last.op))
	)
}

/** A key's bounds as their sides, `-` for none. */
export const shownBounds = (bounds: ReadonlyArray<Sides>): string =>
	Arr.join(
		Arr.map(bounds, (b) => (b.size === 0 ? "-" : Arr.join([...b], "+"))),
		","
	)

/**
 * Whether a seek is an equality prefix and one strict comparison: the conjuncts of `e`, each but the last an equality,
 * the last a strict comparison of a value or a row; or the false of the zero-column relation's.
 */
export const seekShape = (e: Expr): boolean => {
	const conjuncts = e.kind === "and" ? e.args : [e]
	const last = conjuncts.at(-1)
	return (
		(e.kind === "literal" && e.value.kind === "bool" && !e.value.value) ||
		((last?.kind === "binary" || last?.kind === "rowCompare") &&
			(last.op === "<" || last.op === ">") &&
			Arr.every(
				conjuncts.slice(0, -1),
				(c) => c.kind === "binary" && c.op === "=" && c.left.kind === "column"
			))
	)
}

/**
 * The seek keys of `dirs`: integer key i reads column r.ki against placeholder $(i + 1), its values bounded on
 * `bounds[i]`.
 */
export const keysOf = (
	dirs: ReadonlyArray<Direction>,
	bounds: ReadonlyArray<Sides>
): ReadonlyArray<SeekKey> =>
	Arr.map(dirs, (direction, i) => ({
		kind: "value",
		direction,
		type: plainType("int4"),
		column: col("r", `k${i}`),
		boundary: param(i + 1, types.integer),
		bounds: bounds[i] ?? noSides
	}))

/** The installation's names a key's operators resolve through: the vector extension's schema; no key here is a
 * vector. */
export const names = Object.freeze({ vectorSchema: testTypeSchema("vector_ext") })

/**
 * A direct evaluation of the predicate subset the seek emits: columns and placeholders over integers, the comparison
 * operators on values and on rows (lexicographically, as PostgreSQL compares rows), AND, OR and Boolean literals.
 */
type Value = number | boolean

/** A value the seek compares as one integer; a missing column or placeholder is a defect of the predicate. */
const integer = (v: Value | undefined): number => {
	if (typeof v !== "number") {
		throw new Error(`an integer operand, not ${Formatter.format(v)}`)
	}
	return v
}

/** What a comparison operator says of a lexicographic comparison's sign. */
const comparison = (op: BinaryOperator, cmp: number): boolean => {
	switch (op) {
		case "=":
			return cmp === 0
		case "<":
			return cmp < 0
		case ">":
			return cmp > 0
		case "<=":
			return cmp <= 0
		case ">=":
			return cmp >= 0
		case "%":
		case "&":
		case "|":
		case "&&":
		case "&<":
		case "&>":
		case "*":
		case "+":
		case "-":
		case "-|-":
		case "/":
		case "<<":
		case "<<=":
		case ">>=":
		case "<=>":
		case "<>":
		case "<@":
		case ">>":
		case "@>":
		case "||":
		case "~":
		case "@@":
		case "?":
		case "->":
		case "->>":
			throw new Error(`no operator ${op} in a seek`)
	}
}

export const evaluate = (
	e: Expr,
	tuple: ReadonlyArray<number>,
	bound: ReadonlyArray<number>
): Value => {
	switch (e.kind) {
		case "column":
			return integer(tuple[Number(Str.slice(1)(e.column))])
		case "param":
			return integer(bound[e.slot.number - 1])
		case "literal":
			if (e.value.kind !== "bool") {
				throw new Error("a Boolean literal")
			}
			return e.value.value
		case "and":
			return Arr.every(e.args, (a) => evaluate(a, tuple, bound) === true)
		case "or":
			return Arr.some(e.args, (a) => evaluate(a, tuple, bound) === true)
		case "binary":
			return comparison(e.op, lexicographic([[e.left, e.right]], tuple, bound))
		case "rowCompare":
			return comparison(e.op, lexicographic(e.pairs, tuple, bound))
		case "attribute":
		case "array":
		case "between":
		case "call":
		case "case":
		case "simpleCase":
		case "exhaustiveCase":
		case "cast":
		case "clock":
		case "coalesce":
		case "access":
		case "collate":
		case "domainValue":
		case "excluded":
		case "exists":
		case "field":
		case "greatest":
		case "inList":
		case "equalsAny":
		case "among":
		case "isTrue":
		case "isNotNull":
		case "least":
		case "negate":
		case "not":
		case "plSpecial":
		case "plVar":
		case "returning":
		case "composite":
		case "imageDiffers":
		case "rowJson":
		case "subquery":
		case "user":
		case "regclass":
		case "complement":
		case "lowerAscii":
		case "nullif":
		case "subscript":
			throw new Error(`no ${e.kind} in a seek`)
	}
}

/** The sign of two rows' comparison, each of `pairs` one place's two integers: their first unequal pair's, else 0. */
const lexicographic = (
	pairs: ReadonlyArray<readonly [Expr, Expr]>,
	tuple: ReadonlyArray<number>,
	bound: ReadonlyArray<number>
): number => {
	for (const [l, r] of pairs) {
		const a = integer(evaluate(l, tuple, bound))
		const b = integer(evaluate(r, tuple, bound))
		if (a !== b) {
			return a < b ? -1 : 1
		}
	}
	return 0
}

/** The declared order: lexicographic with each key's direction. */
export const declared =
	(dirs: ReadonlyArray<Direction>): Order.Order<ReadonlyArray<number>> =>
	(a, b) => {
		for (let i = 0; i < dirs.length; i++) {
			if (a[i] !== b[i]) {
				const below = (a[i] ?? Number.NaN) < (b[i] ?? Number.NaN)
				return below === (dirs[i] === "asc") ? -1 : 1
			}
		}
		return 0
	}

export const tuples = (m: number): ReadonlyArray<ReadonlyArray<number>> =>
	m === 0 ? [[]] : Arr.flatMap(tuples(m - 1), (t) => Arr.map([0, 1, 2], (v) => [...t, v]))

export const directionSets = (m: number): ReadonlyArray<ReadonlyArray<Direction>> =>
	m === 0
		? [[]]
		: Arr.flatMap(directionSets(m - 1), (d) => [
				[...d, "asc" as const],
				[...d, "desc" as const]
			])

/** The strict seeks of the anchored window variants. */
export const seeks: Arr.NonEmptyReadonlyArray<Seek> = [
	anchoredSeek("before"),
	anchoredSeek("after")
]

export const expected = (seek: Seek, cmp: number): boolean =>
	seek.side === "follows" ? cmp > 0 : cmp < 0

/** A tuple as its values joined by commas, as an array prints. */
export const shownTuple = (tuple: ReadonlyArray<number>): string =>
	Arr.join(
		Arr.map(tuple, (x) => String(x)),
		","
	)
