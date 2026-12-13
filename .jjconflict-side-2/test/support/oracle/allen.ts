import { Array as Arr, Order, type Ordering, String as Str } from "effect"
import {
	type AllenEntry,
	allenAtomCount,
	allenAtoms,
	atomIndexable,
	atomOperands,
	conjunctionHolds,
	literalAtom,
	literalNegated,
	type RangeFormula
} from "#compiler/allen/atoms.ts"
import {
	type KeyArm,
	type KeyComparison,
	type KeyLiteral,
	keyCodes,
	keyLiteral,
	keyLiteralMask
} from "#compiler/allen/endpoints.ts"
import {
	AllenMask,
	emptyAllenMask,
	fullAllenMask,
	intersectMasks,
	uniteMasks
} from "#compiler/allen/mask.ts"
import { type AllenRelation, allenRelations } from "#compiler/core/allen.ts"
import { integerRangeCarriers } from "#compiler/ir/scalar.ts"
import { elementAt } from "#test/support/oracle/pick.ts"

/** A stored range: the canonical half-open [lo, hi) with lo < hi. */
export interface HalfOpen {
	readonly lo: bigint
	readonly hi: bigint
}

export type RangeType = "int4range" | "int8range"

/** The range type of each range carrier over integer endpoints, whose canonicalization this oracle states. */
const rangeTypeOf: Readonly<Record<(typeof integerRangeCarriers)[number], RangeType>> = {
	range4: "int4range",
	range8: "int8range"
}

/** The range type of every range carrier over integer endpoints the engine declares, in its order. */
export const rangeTypes: Arr.NonEmptyReadonlyArray<RangeType> = Arr.map(
	integerRangeCarriers,
	(carrier) => rangeTypeOf[carrier]
)

/** The least lower bound and the greatest upper bound of a range's stored domain. */
export interface RangeLimits {
	readonly min: bigint
	readonly max: bigint
}

export const rangeLimits: Readonly<Record<RangeType, RangeLimits>> = {
	int4range: { min: -(2n ** 31n), max: 2n ** 31n - 1n },
	int8range: { min: -(2n ** 63n), max: 2n ** 63n - 1n }
}

export const rangeText = (range: HalfOpen): string => `[${range.lo},${range.hi})`

const converse = (f: (a: HalfOpen, b: HalfOpen) => boolean) => (a: HalfOpen, b: HalfOpen) => f(b, a)

const equals = (a: HalfOpen, b: HalfOpen) => a.lo === b.lo && a.hi === b.hi

const finishes = (a: HalfOpen, b: HalfOpen) => b.lo < a.lo && a.hi === b.hi

const during = (a: HalfOpen, b: HalfOpen) => b.lo < a.lo && a.hi < b.hi

const overlaps = (a: HalfOpen, b: HalfOpen) => a.lo < b.lo && b.lo < a.hi && a.hi < b.hi

const meets = (a: HalfOpen, b: HalfOpen) => a.hi === b.lo

const before = (a: HalfOpen, b: HalfOpen) => a.hi < b.lo

/**
 * The endpoint condition of each basic relation, A = [a0, a1) and B = [b0, b1). A converse swaps
 * the operands.
 */
const endpointConditions: ReadonlyArray<
	readonly [AllenRelation, (a: HalfOpen, b: HalfOpen) => boolean]
> = (() => {
	const starts = (a: HalfOpen, b: HalfOpen) => a.lo === b.lo && a.hi < b.hi
	return [
		["before", before],
		["meets", meets],
		["overlaps", overlaps],
		["starts", starts],
		["during", during],
		["finishes", finishes],
		["equals", equals],
		["after", converse(before)],
		["metBy", converse(meets)],
		["overlappedBy", converse(overlaps)],
		["startedBy", converse(starts)],
		["contains", converse(during)],
		["finishedBy", converse(finishes)]
	]
})()

/** Every relation whose endpoint condition holds for the pair. */
export const relationsHolding = (a: HalfOpen, b: HalfOpen): ReadonlyArray<AllenRelation> =>
	Arr.map(
		Arr.filter(endpointConditions, ([, holds]) => holds(a, b)),
		([relation]) => relation
	)

/**
 * The Allen oracle: a brute-force classifier, PostgreSQL's range operators evaluated from bounds, and the
 * verification universe that test/unit/allen checks over.
 *
 * Four independent pieces, none of which reads the compiler's atom or key literal sets:
 *
 * - `classify` computes the basic relation of a pair from its endpoints, by the endpoint conditions that define them,
 *   and refuses a pair that satisfies no condition or more than one, so the thirteen relations are checked to be
 *   pairwise disjoint and exhaustive on every pair it sees.
 * - `atomTruth` evaluates the eleven atoms as PostgreSQL does: each operator is transcribed from rangetypes.c
 *   (range_eq, range_contains, range_before, range_overleft, range_overlaps, range_adjacent, ...) over range bounds
 *   compared with range_cmp_bounds, so the result follows PostgreSQL's definitions rather than an atom table.
 * - `keyTruth` evaluates the twenty-five key literals as PostgreSQL does: lower() and upper() compared as the bounds'
 *   values, and two ranges compared by range_cmp, transcribed from rangetypes.c, so the result follows PostgreSQL's
 *   B-tree order rather than the literals' sets.
 * - `canonicalize` reads a range literal the way range_in, range_serialize and int4range_canonical /
 *   int8range_canonical do, so a spelling such as '(a, b]' enters the universe as the value PostgreSQL stores.
 *
 * The universe: every range with endpoints in [-3, 8]; ranges at the int4 and int8 limits, including a
 * start at the type's minimum and an exclusive end at its maximum; and every range supplied in the spellings [a, b],
 * (a, b] and (a, b) that normalize to it.
 *
 * The one basic relation of a valid pair. Throws when the conditions are not exactly one, which would mean the
 * relations are not disjoint and exhaustive or the pair is not two valid ranges.
 */
export const classify = (a: HalfOpen, b: HalfOpen): AllenRelation => {
	if (!(a.lo < a.hi && b.lo < b.hi)) {
		throw new Error(`not a pair of ranges: ${rangeText(a)}, ${rangeText(b)}`)
	}
	const holding = relationsHolding(a, b)
	if (holding.length !== 1) {
		throw new Error(
			`${rangeText(a)} vs ${rangeText(b)} satisfies ${holding.length} relations: ${Arr.join(holding, ", ")}`
		)
	}
	return elementAt(holding, 0, "the holding relations")
}

export const relationBit = (relation: AllenRelation): number => allenRelations.indexOf(relation)

/** A finite range bound (rangetypes.h RangeBound; ranges have no infinite bounds). */
interface Bound {
	readonly val: bigint
	readonly inclusive: boolean
	readonly lower: boolean
}

/** range_cmp_bounds for finite bounds. */
const cmpBounds = (b1: Bound, b2: Bound): Ordering.Ordering => {
	if (b1.val !== b2.val) {
		return b1.val < b2.val ? -1 : 1
	}
	if (!b1.inclusive && !b2.inclusive) {
		if (b1.lower === b2.lower) {
			return 0
		}
		return b1.lower ? 1 : -1
	}
	if (!b1.inclusive) {
		return b1.lower ? 1 : -1
	}
	if (!b2.inclusive) {
		return b2.lower ? -1 : 1
	}
	return 0
}

interface Range {
	readonly lower: Bound
	readonly upper: Bound
}

/** A stored range as PostgreSQL deserializes it: a canonical discrete range, '[' lower and ')' upper. */
const toRange = (range: HalfOpen): Range => ({
	lower: { val: range.lo, inclusive: true, lower: true },
	upper: { val: range.hi, inclusive: false, lower: false }
})

/**
 * bounds_adjacent for a discrete type with a canonical function: adjacent when equal with different inclusivity, or
 * when nothing lies strictly between, which for canonical integer bounds is the empty range [upper, lower).
 */
const boundsAdjacent = (upperA: Bound, lowerB: Bound): boolean => {
	const cmp = upperA.val === lowerB.val ? 0 : upperA.val < lowerB.val ? -1 : 1
	if (cmp < 0) {
		/**
		 * make_range(lower = upperA with inclusivity flipped, upper = lowerB with inclusivity flipped), canonicalized.
		 */
		const lo = upperA.inclusive ? upperA.val + 1n : upperA.val
		const hi = lowerB.inclusive ? lowerB.val : lowerB.val + 1n
		return lo >= hi
	}
	if (cmp === 0) {
		return upperA.inclusive !== lowerB.inclusive
	}
	return false
}

/** The PostgreSQL function behind each operator, for two nonempty finite ranges (rangetypes.c). */
const pgOperator: Readonly<Record<string, (r1: Range, r2: Range) => boolean>> = {
	/** range_overlaps_internal */
	"&&": (r1, r2) =>
		Order.isBetween(cmpBounds)(r1.lower, { minimum: r2.lower, maximum: r2.upper }) ||
		Order.isBetween(cmpBounds)(r2.lower, { minimum: r1.lower, maximum: r1.upper }),
	/** range_contains_internal */
	"@>": (r1, r2) =>
		Order.isLessThanOrEqualTo(cmpBounds)(r1.lower, r2.lower) &&
		Order.isGreaterThanOrEqualTo(cmpBounds)(r1.upper, r2.upper),
	/** range_contained_by_internal */
	"<@": (r1, r2) =>
		Order.isLessThanOrEqualTo(cmpBounds)(r2.lower, r1.lower) &&
		Order.isGreaterThanOrEqualTo(cmpBounds)(r2.upper, r1.upper),
	/** range_before_internal */
	"<<": (r1, r2) => cmpBounds(r1.upper, r2.lower) < 0,
	/** range_after_internal */
	">>": (r1, r2) => cmpBounds(r1.lower, r2.upper) > 0,
	/** range_overleft_internal */
	"&<": (r1, r2) => cmpBounds(r1.upper, r2.upper) <= 0,
	/** range_overright_internal */
	"&>": (r1, r2) => cmpBounds(r1.lower, r2.lower) >= 0,
	/** range_adjacent_internal */
	"-|-": (r1, r2) => boundsAdjacent(r1.upper, r2.lower) || boundsAdjacent(r2.upper, r1.lower),
	/** range_eq_internal */
	"=": (r1, r2) => cmpBounds(r1.lower, r2.lower) === 0 && cmpBounds(r1.upper, r2.upper) === 0
}

/** The truth of each of the eleven atoms for (A, B), as bit `atom`, evaluated as PostgreSQL evaluates the operator. */
const atomTruth = (a: HalfOpen, b: HalfOpen): number => {
	const ra = toRange(a)
	const rb = toRange(b)
	let bits = 0
	for (let atom = 0; atom < allenAtomCount; atom++) {
		const info = elementAt(allenAtoms, atom, "the Allen atoms")
		const fn = pgOperator[info.op]
		if (fn === undefined) {
			throw new Error(`no PostgreSQL operator model for ${info.op}`)
		}
		if (fn(...atomOperands(info, ra, rb))) {
			bits |= 1 << atom
		}
	}
	return bits
}

/** range_cmp for two nonempty ranges, range_ops' B-tree order: their lower bounds' order, then their upper bounds'. */
const rangeCmp = (r1: Range, r2: Range): number => {
	const lower = cmpBounds(r1.lower, r2.lower)
	return lower !== 0 ? lower : cmpBounds(r1.upper, r2.upper)
}

/** The order of two values of lower() or upper(), the bounds' values whatever their inclusivity. */
const valueOrder = (x: bigint, y: bigint): number => (x === y ? 0 : x < y ? -1 : 1)

/** Each key comparison over an order's sign, as PostgreSQL's B-tree operators answer it. */
const keyComparisonHolds: { readonly [C in KeyComparison]: (order: number) => boolean } = {
	lt: (order) => order < 0,
	le: (order) => order <= 0,
	eq: (order) => order === 0,
	ge: (order) => order >= 0,
	gt: (order) => order > 0
}

/**
 * The truth of a key literal for (A, B), evaluated as PostgreSQL evaluates it: lower() and upper() compared as values,
 * or the ranges compared by range_cmp. The literal gives only which keys and which comparison.
 */
const keyLiteralTruth = (literal: KeyLiteral, ra: Range, rb: Range): boolean =>
	keyComparisonHolds[literal.cmp](
		literal.x === "range" ? rangeCmp(ra, rb) : valueOrder(ra[literal.x].val, rb[literal.y].val)
	)

/** The truth of each of the twenty-five key literals for (A, B), as bit `code` (allen/endpoints.ts KeyCode). */
const keyTruth = (a: HalfOpen, b: HalfOpen): number => {
	const ra = toRange(a)
	const rb = toRange(b)
	return Arr.reduce(keyCodes, 0, (bits, code) =>
		keyLiteralTruth(keyLiteral(code), ra, rb) ? bits | (1 << code) : bits
	)
}

/** A range literal with explicit bound forms, '[' or '(' then lower, upper, then ']' or ')'. */
interface RangeSpelling {
	readonly lowerInc: boolean
	readonly lo: bigint
	readonly hi: bigint
	readonly upperInc: boolean
}

const spellingText = (s: RangeSpelling): string =>
	`${s.lowerInc ? "[" : "("}${s.lo},${s.hi}${s.upperInc ? "]" : ")"}`

/** What PostgreSQL makes of a literal: the stored range, the empty range, or the SQLSTATE it raises. */
type Canonical =
	| { readonly kind: "range"; readonly range: HalfOpen }
	| { readonly kind: "empty" }
	| { readonly kind: "error"; readonly sqlstate: "22000" | "22003" }

/**
 * range_in: range_serialize refuses lower > upper (22000) and makes equal bounds empty unless both are inclusive;
 * int4range_canonical / int8range_canonical then make the lower bound inclusive and the upper exclusive, raising
 * 22003 when the adjustment leaves the type, and serialize again, which can yield the empty range.
 */
const canonicalize = (type: RangeType, s: RangeSpelling): Canonical => {
	const { min, max } = rangeLimits[type]
	if (s.lo < min || s.lo > max || s.hi < min || s.hi > max) {
		return { kind: "error", sqlstate: "22003" }
	}
	if (s.lo > s.hi) {
		return { kind: "error", sqlstate: "22000" }
	}
	if (s.lo === s.hi && !(s.lowerInc && s.upperInc)) {
		return { kind: "empty" }
	}
	let lo = s.lo
	let hi = s.hi
	if (!s.lowerInc) {
		if (lo === max) {
			return { kind: "error", sqlstate: "22003" }
		}
		lo += 1n
	}
	if (s.upperInc) {
		if (hi === max) {
			return { kind: "error", sqlstate: "22003" }
		}
		hi += 1n
	}
	if (lo >= hi) {
		return { kind: "empty" }
	}
	return { kind: "range", range: { lo, hi } }
}

/**
 * The spellings of one range besides its canonical '[a,b)': '[a,b-1]', '(a-1,b-1]' and '(a-1,b)', each where it is a
 * valid literal of the type.
 */
const alternateSpellings = (type: RangeType, range: HalfOpen): ReadonlyArray<RangeSpelling> => {
	const { min } = rangeLimits[type]
	const out: Array<RangeSpelling> = [
		{ lowerInc: true, lo: range.lo, hi: range.hi, upperInc: false },
		{ lowerInc: true, lo: range.lo, hi: range.hi - 1n, upperInc: true }
	]
	if (range.lo > min) {
		out.push({ lowerInc: false, lo: range.lo - 1n, hi: range.hi - 1n, upperInc: true })
		out.push({ lowerInc: false, lo: range.lo - 1n, hi: range.hi, upperInc: false })
	}
	return out
}

const windowLow = -3n
const windowHigh = 8n

/** Every range [a, b) with -3 <= a < b <= 8. */
export const windowRanges = (): ReadonlyArray<HalfOpen> => {
	const out: Array<HalfOpen> = []
	for (let lo = windowLow; lo <= windowHigh; lo++) {
		for (let hi = lo + 1n; hi <= windowHigh; hi++) {
			out.push({ lo, hi })
		}
	}
	return out
}

/**
 * Ranges at a stored domain's limits: starting at the minimum, ending exclusively at the maximum, the whole domain, and
 * the narrowest ranges at each end, plus ranges reaching from each limit into the window, which the limits lie outside.
 */
export const limitRangesWithin = ({ min, max }: RangeLimits): ReadonlyArray<HalfOpen> => {
	const ends = [min + 1n, min + 2n, windowLow, 0n, windowHigh, max - 1n, max]
	const starts = [min, min + 1n, windowLow, 0n, windowHigh, max - 2n, max - 1n]
	const out: Array<HalfOpen> = []
	for (const hi of ends) {
		out.push({ lo: min, hi })
	}
	for (const lo of starts) {
		out.push({ lo, hi: max })
	}
	out.push(
		{ lo: min + 1n, hi: max - 1n },
		{ lo: max - 2n, hi: max - 1n },
		{ lo: min + 1n, hi: min + 2n }
	)
	return out
}

/** The limit ranges of a range type (limitRangesWithin). */
const limitRanges = (type: RangeType): ReadonlyArray<HalfOpen> =>
	limitRangesWithin(rangeLimits[type])

const compareRanges = (a: HalfOpen, b: HalfOpen): -1 | 0 | 1 =>
	a.lo !== b.lo ? (a.lo < b.lo ? -1 : 1) : a.hi === b.hi ? 0 : a.hi < b.hi ? -1 : 1

/**
 * The spellings the universe is read from: every range of the window and the type's limits (and, for int8range, the
 * int4 limits too, which are ordinary int8 values) in each of its spellings.
 */
const universeSpellings = (type: RangeType): ReadonlyArray<RangeSpelling> => {
	const ranges = [
		...windowRanges(),
		...limitRanges("int4range"),
		...(type === "int8range" ? limitRanges(type) : [])
	]
	return Arr.flatMap(ranges, (range) => alternateSpellings(type, range))
}

/** The stored values of the universe's spellings, deduplicated in range order. Every spelling must store a range. */
export const universe = (type: RangeType): ReadonlyArray<HalfOpen> => {
	const byText = new Map<string, HalfOpen>()
	for (const spelling of universeSpellings(type)) {
		const stored = canonicalize(type, spelling)
		if (stored.kind !== "range") {
			throw new Error(`universe spelling ${spellingText(spelling)} stores no range`)
		}
		byText.set(rangeText(stored.range), stored.range)
	}
	return Arr.sort(byText.values(), compareRanges)
}

export interface PairFacts {
	readonly a: HalfOpen
	readonly b: HalfOpen
	readonly relation: AllenRelation
	/** Bit `relation` of the thirteen-bit relation order. */
	readonly relationBit: number
	/** Bit `atom` holds where the atom holds for the pair. */
	readonly atoms: number
	/** Bit `code` holds where the key literal of that code holds for the pair. */
	readonly keys: number
}

/** Every ordered pair of the universe, classified and with its atom and key literal truths. */
export const universePairs = (ranges: ReadonlyArray<HalfOpen>): ReadonlyArray<PairFacts> => {
	const out: Array<PairFacts> = []
	for (const a of ranges) {
		for (const b of ranges) {
			const relation = classify(a, b)
			out.push({
				a,
				b,
				relation,
				relationBit: relationBit(relation),
				atoms: atomTruth(a, b),
				keys: keyTruth(a, b)
			})
		}
	}
	return out
}

/** The relations an arm of key literals holds for, computed from the literals' sets. The empty arm is true. */
const armHolds = (arm: KeyArm): AllenMask =>
	Arr.reduce(arm, fullAllenMask, (mask, code) =>
		intersectMasks(mask, keyLiteralMask(keyLiteral(code)))
	)

/**
 * The relations each disjunct of an entry holds for, in its order: each key arm's, from the key literals' sets, or each
 * range conjunction's, from the atoms' sets.
 */
export const disjunctHolds = (entry: AllenEntry): ReadonlyArray<AllenMask> =>
	"seeks" in entry ? Arr.map(entry.seeks, armHolds) : Arr.map(entry, conjunctionHolds)

/** The relations an entry holds for: its disjuncts' union. The empty entry is false. */
export const entryHolds = (entry: AllenEntry): AllenMask =>
	Arr.reduce(disjunctHolds(entry), emptyAllenMask, uniteMasks)

/** An entry's truth for one pair, given the truth of each atom and of each key literal for that pair. */
const evaluateEntry = (entry: AllenEntry, pair: PairFacts): boolean =>
	"seeks" in entry
		? Arr.some(entry.seeks, (arm) => Arr.every(arm, (code) => (pair.keys & (1 << code)) !== 0))
		: Arr.some(entry, (conjunction) =>
				Arr.every(
					conjunction,
					(literal) => ((pair.atoms & (1 << (literal >> 1))) !== 0) !== literalNegated(literal)
				)
			)

/** The number of atom occurrences in a formula: the generator's primary cost. */
export const formulaAtomCount = (formula: RangeFormula): number =>
	Arr.reduce(formula, 0, (count, conjunction) => count + conjunction.length)

/** Whether every disjunct carries an unnegated indexable atom. */
export const everyDisjunctIndexable = (formula: RangeFormula): boolean =>
	Arr.every(formula, (conjunction) =>
		Arr.some(
			conjunction,
			(literal) => !literalNegated(literal) && atomIndexable(literalAtom(literal))
		)
	)

const keyComparisonText: { readonly [C in KeyComparison]: string } = {
	lt: "<",
	le: "<=",
	eq: "=",
	ge: ">=",
	gt: ">"
}

/** A key literal as text: `upper(A) < lower(B)`, or `A < B` for the ranges themselves. */
export const keyLiteralText = (literal: KeyLiteral): string =>
	literal.x === "range"
		? `A ${keyComparisonText[literal.cmp]} B`
		: `${literal.x}(A) ${keyComparisonText[literal.cmp]} ${literal.y}(B)`

/**
 * The entry as text: `upper(A) < lower(B) OR ...` for a key cover, `A && B AND NOT A @> B OR ...` for a range formula.
 * A negated equality is written `A <> B`.
 */
const entryText = (entry: AllenEntry): string =>
	Arr.join(
		"seeks" in entry
			? Arr.map(entry.seeks, (arm) =>
					Arr.join(
						Arr.map(arm, (code) => keyLiteralText(keyLiteral(code))),
						" AND "
					)
				)
			: Arr.map(entry, (conjunction) =>
					Arr.join(
						Arr.map(conjunction, (literal) => {
							const atom = literalAtom(literal)
							if (!literalNegated(literal)) {
								return atom.text
							}
							return atom.op === "=" ? Str.replace("=", "<>")(atom.text) : `NOT ${atom.text}`
						}),
						" AND "
					)
				),
		" OR "
	)

interface Mismatch {
	readonly mask: number
	readonly entry: string
	readonly a: string
	readonly b: string
	readonly relation: AllenRelation
	readonly entryHolds: boolean
}

/** The most mismatches a verification returns beside their count. */
const mismatchLimit = 20

/**
 * For each mask in `masks` and each pair, whether the entry holds exactly when the pair's relation is in the mask.
 * Returns the number of checks and of mismatches, and the first mismatchLimit mismatches.
 */
export const verifyEntries = (
	entryOf: (mask: number) => AllenEntry,
	masks: Iterable<number>,
	pairs: ReadonlyArray<PairFacts>
): {
	readonly checks: number
	readonly mismatchCount: number
	readonly mismatches: ReadonlyArray<Mismatch>
} => {
	const mismatches: Array<Mismatch> = []
	let checks = 0
	let mismatchCount = 0
	for (const mask of masks) {
		const entry = entryOf(mask)
		for (const pair of pairs) {
			checks += 1
			const holds = evaluateEntry(entry, pair)
			const expected = (mask & (1 << pair.relationBit)) !== 0
			if (holds === expected) {
				continue
			}
			mismatchCount += 1
			if (mismatches.length < mismatchLimit) {
				mismatches.push({
					mask,
					entry: entryText(entry),
					a: rangeText(pair.a),
					b: rangeText(pair.b),
					relation: pair.relation,
					entryHolds: holds
				})
			}
		}
	}
	return { checks, mismatchCount, mismatches }
}
