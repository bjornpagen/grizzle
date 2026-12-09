import type { Exact, Fact, FactSource, OperandPremise } from "#compiler/ir/proof.ts"
import { doubleAtLeast, doubleParts, log2Of, toFloat } from "#compiler/scalar/compute/cast.ts"
import { type Numeric, pow10 } from "#compiler/scalar/values/decimal.ts"
import {
	numericMaxFractionDigits,
	numericMaxIntegerDigits,
	resultDigits
} from "#compiler/scalar/values/fault.ts"

/** units · 10^-scale as an exact value; a negative scale multiplies out. */
export const exactOf = (units: bigint, scale: number): Exact =>
	scale >= 0 ? { units, scale } : { units: units * pow10(-scale), scale: 0 }

const zeroExact: Exact = { units: 0n, scale: 0 }

/** Two exact values at one scale, their units comparable. */
const aligned = (a: Exact, b: Exact): readonly [bigint, bigint, number] => {
	const scale = Math.max(a.scale, b.scale)
	return [a.units * pow10(scale - a.scale), b.units * pow10(scale - b.scale), scale]
}

export const compareExact = (a: Exact, b: Exact): -1 | 0 | 1 => {
	const [x, y] = aligned(a, b)
	return x < y ? -1 : x > y ? 1 : 0
}

const addExact = (a: Exact, b: Exact): Exact => {
	const [x, y, scale] = aligned(a, b)
	return { units: x + y, scale }
}

export const negExact = (a: Exact): Exact => ({ units: -a.units, scale: a.scale })

const mulExact = (a: Exact, b: Exact): Exact => ({
	units: a.units * b.units,
	scale: a.scale + b.scale
})

const absExact = (a: Exact): Exact => (a.units < 0n ? negExact(a) : a)

const minExact = (a: Exact, b: Exact): Exact => (compareExact(a, b) <= 0 ? a : b)

const maxExact = (a: Exact, b: Exact): Exact => (compareExact(a, b) >= 0 ? a : b)

/** x - y, exactly. */
export const minus = (x: Exact, y: Exact): Exact => addExact(x, negExact(y))

/** The greatest integer at most `x`. */
export const floorOfExact = (x: Exact): bigint => {
	const unit = pow10(x.scale)
	const quotient = x.units / unit
	return x.units < 0n && quotient * unit !== x.units ? quotient - 1n : quotient
}

/**
 * 10^n for each count of digits PostgreSQL's numeric limits name (numericMaxIntegerDigits, numericMaxFractionDigits),
 * greatest first, made once as the module loads: every term typed over a type of numeric's own limit reads them for
 * its bounds, where each made 10^131072 again (about 54 KB and 2 ms a power; metis's installation import: ~0.3 s).
 */
const limitPowers: ReadonlyArray<readonly [number, bigint]> = [
	[numericMaxIntegerDigits, pow10(numericMaxIntegerDigits)],
	[numericMaxFractionDigits, pow10(numericMaxFractionDigits)]
]

/** 10^n, n at least zero, made outright: below every limit, where a power is a few kilobytes at most (powerOfTen). */
const madePower = (n: number): bigint => pow10(n)

/**
 * 10^n, n at least zero: a limit's own power where n is a limit; else the power of the greatest limit below n
 * (`limitPowers`) times 10 to the digits past it, each made the same way, so no power a limit names is made again;
 * made outright below every limit.
 */
const powerOfTen = (n: number): bigint => {
	const below = limitPowers.find(([digits]) => digits <= n)
	if (below === undefined) {
		return madePower(n)
	}
	const [digits, power] = below
	return digits === n ? power : power * powerOfTen(n - digits)
}

/** 10^digits, exactly, a negative count of digits a fraction: 10^-3 is 1 at scale 3. */
export const tenTo = (digits: number): Exact =>
	digits >= 0 ? { units: powerOfTen(digits), scale: 0 } : { units: 1n, scale: -digits }

/**
 * The decimal digits of `n`, at least one, never read off its decimal text, whose making is superlinear in its digits
 * (10^131072's: about 10 ms): counted up, by comparison with powers of ten (`powerOfTen`), from a count it has at least,
 * read off its bit length b as the digits of 2^(b-1) at most, 1 + floor((b - 1) · 1233 / 4096), since 1233 / 4096 lies
 * below log10 2 (0.30102...), and within a few digits of its own for any bigint grizzle bounds.
 */
const decimalDigits = (n: bigint): number => {
	const magnitude = n < 0n ? -n : n
	const hex = magnitude.toString(16)
	const bits = (hex.length - 1) * 4 + Number.parseInt(hex.charAt(0), 16).toString(2).length
	let digits = 1 + Math.floor(((bits - 1) * 1233) / 4096)
	while (magnitude >= powerOfTen(digits)) {
		digits++
	}
	return digits
}

/**
 * `x` rounded to `digits` significant digits, to nearest, ties to even: what float4_numeric and float8_numeric do to a
 * float's value (%.*g). The rounding is monotone, so it takes every value of [low, high] into
 * [significantRound(low, d), significantRound(high, d)].
 */
export const significantRound = (x: Exact, digits: number): Exact => {
	const dropped = decimalDigits(x.units) - digits
	if (dropped <= 0) {
		return x
	}
	const unit = pow10(dropped)
	const magnitude = absExact(x).units
	const kept = magnitude / unit
	const twice = (magnitude % unit) * 2n
	const up = twice > unit || (twice === unit && kept % 2n === 1n)
	const rounded = up ? kept + 1n : kept
	return exactOf(x.units < 0n ? -rounded : rounded, x.scale - dropped)
}

/**
 * |x| as the least double at or above it (cast.ts doubleAtLeast): exact where |x| is a double, Infinity past the
 * doubles, and never below |x| however small, so a bound read from it holds of x itself.
 */
export const magnitudeAtLeast = (x: Exact): number =>
	doubleAtLeast(absExact(x).units, pow10(x.scale))

/** log2 |x|, read from x's digits (cast.ts log2Of), never through a double of x: -Infinity at zero. */
export const log2Magnitude = (x: Exact): number => log2Of(absExact(x).units, pow10(x.scale))

/**
 * The integer digits of a finite exact value: the least d of at least zero with |x| < 10^d, so a fraction's are none.
 */
export const digitsOfExact = (a: Exact): number => {
	const whole = absExact(a).units / pow10(a.scale)
	return whole === 0n ? 0 : decimalDigits(whole)
}

/** The fractional digits a finite exact value is written with at least. */
export const scaleOfExact = (a: Exact): number => {
	let units = absExact(a).units
	let scale = a.scale
	while (scale > 0 && units % 10n === 0n) {
		units /= 10n
		scale--
	}
	return scale
}

/** A finite Numeric's exact value; undefined for NaN and the infinities. */
export const exactOfDecimal = (d: Numeric): Exact | undefined => {
	const p = d.parts
	return p.kind === "finite"
		? { units: p.negative ? -p.coefficient : p.coefficient, scale: p.minScale }
		: undefined
}

/** A finite double's exact value: its binary fraction num / 2^k written as num · 5^k / 10^k. */
export const exactOfDouble = (x: number): Exact => {
	const { negative, num, den } = doubleParts(x)
	const k = den.toString(2).length - 1
	const units = num * 5n ** BigInt(k)
	return { units: negative ? -units : units, scale: k }
}

/**
 * An end of an interval: a finite exact value, reached or not, or the infinity on its side, which is then a possible
 * value. NaN lies above Infinity in PostgreSQL's order of numeric and the floats, and is its own flag (Bounds.nan).
 */
export type Edge =
	| { readonly kind: "at"; readonly value: Exact; readonly open: boolean }
	| { readonly kind: "infinite" }

const at = (value: Exact, open: boolean): Edge => ({ kind: "at", value, open })
const infinite: Edge = { kind: "infinite" }

/**
 * The bound domain: what the lowering knows of a numeric value that no TypeScript type can state, because it is a
 * number. An interval holding every value in the order -Infinity < finite < Infinity, whether NaN is possible, and
 * bounds on the integer digits (|x| < 10^digits) and fractional digits of its finite values. It proves what rests on
 * magnitudes: that a numeric expression stays inside numeric's numericMaxIntegerDigits, that a narrowing cast's value fits, that
 * a domain cast's value satisfies a domain's atoms, power's range and width_bucket's bounds. A guard narrows it
 * inside Logic.when's branch. An interval whose low end lies above its high end, and that is not NaN, holds no
 * value: the branch of a guard that cannot hold. The integer digits are negative for a value below one by an order of
 * magnitude or more, as numeric(p, s) with s above p holds: |x| < 10^(p - s). They are never fewer than
 * -numericMaxFractionDigits, below which no numeric value but zero lies, nor more than one past
 * numericMaxIntegerDigits, which a compilation refuses as ResourceBound where the operands' bounds were proved within
 * it (ownLimited).
 */
export interface Bounds {
	readonly low: Edge
	readonly high: Edge
	readonly nan: boolean
	readonly digits: number
	readonly scale: number
}

const bounds = (low: Edge, high: Edge, nan: boolean, digits: number, scale: number): Bounds =>
	Object.freeze({
		low,
		high,
		nan,
		digits: Math.max(Math.min(digits, numericMaxIntegerDigits + 1), -numericMaxFractionDigits),
		scale: Math.min(scale, numericMaxFractionDigits)
	})

/**
 * A numeric result's bounds over its operands' (scalar/values/fault.ts resultDigits): its own, but at numeric's own
 * limit where they pass it over an operand bounded by nothing but that limit, whose overflow PostgreSQL refuses (22003).
 */
export const ownLimited = (result: Bounds, operands: ReadonlyArray<Bounds | undefined>): Bounds => {
	const digits = resultDigits(
		result.digits,
		operands.flatMap((b) => (b === undefined ? [] : [b.digits]))
	)
	return digits === result.digits
		? result
		: bounds(result.low, result.high, result.nan, digits, result.scale)
}

/** Every finite value of `digits` integer digits and `scale` fractional ones, with the infinities and NaN as given. */
export const ofDigits = (
	digits: number,
	scale: number,
	special: { readonly infinite: boolean; readonly nan: boolean }
): Bounds =>
	bounds(
		special.infinite ? infinite : at(negExact(tenTo(digits)), true),
		special.infinite ? infinite : at(tenTo(digits), true),
		special.nan,
		digits,
		scale
	)

/** The closed interval [low, high] of an integer carrier, below 10^digits. */
export const ofRange = (low: bigint, high: bigint, digits: number): Bounds =>
	bounds(at(exactOf(low, 0), false), at(exactOf(high, 0), false), false, digits, 0)

/** One finite value, a literal's. */
export const ofPoint = (value: Exact): Bounds =>
	bounds(at(value, false), at(value, false), false, digitsOfExact(value), scaleOfExact(value))

/** A special value alone: NaN, or an infinity, which an interval of no finite value holds. */
export const ofSpecial = (special: "nan" | "infinity" | "-infinity"): Bounds => {
	switch (special) {
		case "nan":
			return bounds(at(tenTo(0), false), at(zeroExact, false), true, 0, 0)
		case "infinity":
			return bounds(at(tenTo(0), false), infinite, false, 0, 0)
		case "-infinity":
			return bounds(infinite, at(negExact(tenTo(0)), false), false, 0, 0)
	}
}

const addEdges = (a: Edge, b: Edge): Edge =>
	a.kind === "infinite" || b.kind === "infinite"
		? infinite
		: at(addExact(a.value, b.value), a.open || b.open)

const negEdge = (e: Edge): Edge => (e.kind === "infinite" ? e : at(negExact(e.value), e.open))

const mayBeInfinite = (b: Bounds): boolean =>
	b.low.kind === "infinite" || b.high.kind === "infinite"

/** Whether an interval holds zero. */
const holdsZero = (b: Bounds): boolean =>
	(b.low.kind === "infinite" || compareExact(b.low.value, zeroExact) < (b.low.open ? 0 : 1)) &&
	(b.high.kind === "infinite" || compareExact(b.high.value, zeroExact) > (b.high.open ? 0 : -1))

export const addBounds = (a: Bounds, b: Bounds): Bounds =>
	bounds(
		addEdges(a.low, b.low),
		addEdges(a.high, b.high),
		a.nan ||
			b.nan ||
			(a.high.kind === "infinite" && b.low.kind === "infinite") ||
			(a.low.kind === "infinite" && b.high.kind === "infinite"),
		Math.max(a.digits, b.digits) + 1,
		Math.max(a.scale, b.scale)
	)

export const negBounds = (a: Bounds): Bounds =>
	bounds(negEdge(a.high), negEdge(a.low), a.nan, a.digits, a.scale)

export const subBounds = (a: Bounds, b: Bounds): Bounds => addBounds(a, negBounds(b))

/** The product's interval: its corners, closed, when both operands are finite, and every value but NaN otherwise. */
export const mulBounds = (a: Bounds, b: Bounds): Bounds => {
	const nan =
		a.nan || b.nan || (mayBeInfinite(a) && holdsZero(b)) || (mayBeInfinite(b) && holdsZero(a))
	const digits = a.digits + b.digits
	const scale = a.scale + b.scale
	if (
		a.low.kind === "infinite" ||
		a.high.kind === "infinite" ||
		b.low.kind === "infinite" ||
		b.high.kind === "infinite"
	) {
		return bounds(infinite, infinite, nan, digits, scale)
	}
	const corners = [
		mulExact(a.low.value, b.low.value),
		mulExact(a.low.value, b.high.value),
		mulExact(a.high.value, b.low.value),
		mulExact(a.high.value, b.high.value)
	] as const
	const [first, ...rest] = corners
	return bounds(
		at(rest.reduce(minExact, first), false),
		at(rest.reduce(maxExact, first), false),
		nan,
		digits,
		scale
	)
}

export const absBounds = (a: Bounds): Bounds => {
	if (a.low.kind === "at" && compareExact(a.low.value, zeroExact) >= 0) {
		return a
	}
	if (a.high.kind === "at" && compareExact(a.high.value, zeroExact) <= 0) {
		return negBounds(a)
	}
	const high =
		a.low.kind === "infinite" || a.high.kind === "infinite"
			? infinite
			: at(maxExact(absExact(a.low.value), absExact(a.high.value)), false)
	return bounds(at(zeroExact, false), high, a.nan, a.digits, a.scale)
}

const lowest = (a: Edge & { readonly kind: "at" }, b: Edge & { readonly kind: "at" }): Edge => {
	const c = compareExact(a.value, b.value)
	return c < 0 ? a : c > 0 ? b : at(a.value, a.open && b.open)
}

const highest = (a: Edge & { readonly kind: "at" }, b: Edge & { readonly kind: "at" }): Edge => {
	const c = compareExact(a.value, b.value)
	return c > 0 ? a : c < 0 ? b : at(a.value, a.open && b.open)
}

/**
 * The values of GREATEST over operands of bounds `a` and `b`: at least the higher of their least values and at most the
 * higher of their greatest, NaN where either may be NaN, which PostgreSQL orders above every other value. Its low end is
 * open where either operand's is open at it, since the greater operand then lies above it; its high end only where both
 * are.
 */
export const greatestBounds = (a: Bounds, b: Bounds): Bounds =>
	bounds(
		tighterLow(a.low, b.low),
		a.high.kind === "infinite" || b.high.kind === "infinite" ? infinite : highest(a.high, b.high),
		a.nan || b.nan,
		Math.max(a.digits, b.digits),
		Math.max(a.scale, b.scale)
	)

/**
 * The values of LEAST over operands of bounds `a` and `b`: at least the lower of their least values and at most the
 * lower of their greatest, an operand that may be NaN read as unbounded above, since NaN lies above every other value
 * and LEAST then takes the other; NaN only where both may be. Its high end is open where either operand's is open at it,
 * its low end only where both are.
 */
export const leastBounds = (a: Bounds, b: Bounds): Bounds =>
	bounds(
		a.low.kind === "infinite" || b.low.kind === "infinite" ? infinite : lowest(a.low, b.low),
		tighterHigh(a.nan ? infinite : a.high, b.nan ? infinite : b.high),
		a.nan && b.nan,
		Math.max(a.digits, b.digits),
		Math.max(a.scale, b.scale)
	)

/**
 * The one-sided refinements that cut an interval to `b`'s ends: at least its low end and at most its high end, each where
 * it is finite, an infinite end cutting nothing.
 */
export const refinementsOf = (b: Bounds): ReadonlyArray<Refinement> => [
	...(b.low.kind === "at"
		? [{ kind: "atLeast", value: b.low.value, open: b.low.open } as const]
		: []),
	...(b.high.kind === "at"
		? [{ kind: "atMost", value: b.high.value, open: b.high.open } as const]
		: [])
]

/**
 * The values of a series from an end of bounds `low` to one of `high` (r.series): every element lies between the ends
 * of its own row, so at least the least value the low end takes and at most the greatest the high end takes; the low
 * end's greatest value and the high end's least bound nothing, where an element lies between them or there is none. An
 * integer, so never NaN, its digits the wider end's.
 */
export const seriesBounds = (low: Bounds, high: Bounds): Bounds =>
	bounds(low.low, high.high, false, Math.max(low.digits, high.digits), 0)

/** The least integer an interval's low edge admits: its value rounded up, past it where the edge is open there. */
const leastInteger = (e: Edge & { readonly kind: "at" }): bigint => {
	const up = -floorOfExact(negExact(e.value))
	return e.open && compareExact(exactOf(up, 0), e.value) === 0 ? up + 1n : up
}

/** The greatest integer an interval's high edge admits: its value rounded down, below it where the edge is open there. */
const greatestInteger = (e: Edge & { readonly kind: "at" }): bigint => {
	const down = floorOfExact(e.value)
	return e.open && compareExact(exactOf(down, 0), e.value) === 0 ? down - 1n : down
}

/**
 * The values of an integer quotient truncated toward zero (an exact integer's division, PostgreSQL's div over numeric)
 * of a dividend of bounds `a` by a divisor of bounds `b` whose every value lies on one side of zero: between the least
 * and the greatest of the quotients of their ends, since for a divisor of one sign the quotient moves monotonically
 * with each operand and truncation toward zero keeps that order. Undefined where an end is infinite, where either may be
 * NaN, or where the divisor's values reach zero, which leaves the quotient as large as the dividend.
 */
export const quotientBounds = (a: Bounds, b: Bounds): Bounds | undefined => {
	if (
		a.low.kind === "infinite" ||
		a.high.kind === "infinite" ||
		b.low.kind === "infinite" ||
		b.high.kind === "infinite" ||
		a.nan ||
		b.nan
	) {
		return undefined
	}
	const [x0, x1] = [leastInteger(a.low), greatestInteger(a.high)]
	const [y0, y1] = [leastInteger(b.low), greatestInteger(b.high)]
	if (x0 > x1 || y0 > y1 || (y0 <= 0n && y1 >= 0n)) {
		return undefined
	}
	const corners = [x0 / y0, x0 / y1, x1 / y0, x1 / y1]
	const low = corners.reduce((m, q) => (q < m ? q : m))
	const high = corners.reduce((m, q) => (q > m ? q : m))
	const digits = Math.max(digitsOfExact(exactOf(low, 0)), digitsOfExact(exactOf(high, 0)))
	return ofRange(low, high, digits)
}

/**
 * The bounds of `a`'s values rounded to the nearest float of `width`, as a conversion into a float rounds them (cast.ts
 * toFloat): rounding to the nearest keeps every value's order, so each finite end rounds to an end of the image, closed,
 * or to an infinity past the largest finite float; an infinite end and NaN as `a` holds them, at the float type's
 * digits and scale, `within`'s.
 */
export const floatRounded = (a: Bounds, width: "float4" | "float8", within: Bounds): Bounds => {
	const rounded = (e: Edge): Edge => {
		if (e.kind === "infinite") {
			return e
		}
		const { units, scale } = e.value
		const f = toFloat(units < 0n, units < 0n ? -units : units, pow10(scale), width)
		return Number.isFinite(f) ? at(exactOfDouble(f), false) : infinite
	}
	return bounds(rounded(a.low), rounded(a.high), a.nan, within.digits, within.scale)
}

/**
 * The special values of a quotient of a dividend of bounds `a` by a nonzero divisor of bounds `b`, numeric_div's and
 * numeric_div_trunc's as IEEE 754 division's: an infinity where the dividend may be one (Inf / y is an infinity of the
 * signs' product), NaN where either may be NaN or both may be infinite (Inf / Inf); a finite dividend over an infinite
 * divisor is zero.
 */
export const quotientSpecials = (
	a: Bounds,
	b: Bounds
): { readonly infinite: boolean; readonly nan: boolean } => ({
	infinite: mayBeInfinite(a),
	nan: a.nan || b.nan || (mayBeInfinite(a) && mayBeInfinite(b))
})

/**
 * The values of PostgreSQL's numeric_mod (`%` over numeric and the integers, and mod(numeric, numeric)) of a dividend of
 * bounds `a` by a nonzero divisor of bounds `b`: a finite remainder of the dividend's sign or zero, no larger than the
 * dividend and smaller than the divisor, |x % y| <= |x| and |x % y| < |y|, at the finer of their scales; an infinite
 * divisor's the dividend itself, so as large as it; and NaN where either is NaN or the dividend is infinite (Inf % y is
 * NaN), never an infinity. So a remainder lies within its dividend's type, whatever its divisor's.
 */
export const remainderBounds = (a: Bounds, b: Bounds): Bounds => {
	const digits = mayBeInfinite(b) ? a.digits : Math.min(a.digits, b.digits)
	const zero = { kind: "at", value: zeroExact, open: false } as const
	return bounds(
		tighterLow(
			at(negExact(tenTo(digits)), true),
			a.low.kind === "infinite" ? infinite : lowest(a.low, zero)
		),
		tighterHigh(
			at(tenTo(digits), true),
			a.high.kind === "infinite" ? infinite : highest(a.high, zero)
		),
		a.nan || b.nan || mayBeInfinite(a),
		digits,
		Math.max(a.scale, b.scale)
	)
}

/** The values of either branch of a conditional: their hull. */
export const hullBounds = (a: Bounds, b: Bounds): Bounds =>
	bounds(
		a.low.kind === "infinite" || b.low.kind === "infinite" ? infinite : lowest(a.low, b.low),
		a.high.kind === "infinite" || b.high.kind === "infinite" ? infinite : highest(a.high, b.high),
		a.nan || b.nan,
		Math.max(a.digits, b.digits),
		Math.max(a.scale, b.scale)
	)

/** The tighter of two low edges, the higher; of two at one value, the open one, which admits less. */
const tighterLow = (a: Edge, b: Edge): Edge =>
	a.kind === "infinite" ? b : b.kind === "infinite" ? a : inner(a, b, 1)

/** The tighter of two high edges, the lower; of two at one value, the open one. */
const tighterHigh = (a: Edge, b: Edge): Edge =>
	a.kind === "infinite" ? b : b.kind === "infinite" ? a : inner(a, b, -1)

/**
 * Of two finite edges, the one further inward, `inward` 1 for a low edge and -1 for a high one: an intersection's end,
 * open where either edge at that value is.
 */
const inner = (
	a: Edge & { readonly kind: "at" },
	b: Edge & { readonly kind: "at" },
	inward: 1 | -1
): Edge => {
	const c = compareExact(a.value, b.value) * inward
	return c > 0 ? a : c < 0 ? b : at(a.value, a.open || b.open)
}

/**
 * What a Logic.when guard leaves its subject inside the guarded branch (Guard), or a domain predicate's comparison
 * of VALUE with a literal leaves every value of the domain: never zero leaves the interval as it is (a fact, not an
 * interval, says it), never below zero cuts it at zero, above zero cuts it open at zero, finite drops the infinities and
 * NaN, and within [low, high] cuts it to that closed interval. A one-sided comparison cuts one side as PostgreSQL orders
 * numeric and float values, NaN above every other: at least a value keeps the infinite high edge and NaN, at most a
 * value keeps the infinite low edge and drops NaN.
 */
export type Refinement =
	| { readonly kind: "nonzero" }
	| { readonly kind: "nonnegative" }
	| { readonly kind: "positive" }
	| { readonly kind: "finite" }
	| { readonly kind: "within"; readonly low: Exact; readonly high: Exact }
	| { readonly kind: "atLeast"; readonly value: Exact; readonly open: boolean }
	| { readonly kind: "atMost"; readonly value: Exact; readonly open: boolean }

/** `b` inside the branch of a guard that refines it by `r`. */
export const refine = (b: Bounds, r: Refinement): Bounds => {
	switch (r.kind) {
		case "nonzero":
			return b
		case "nonnegative":
			return bounds(tighterLow(b.low, at(zeroExact, false)), b.high, b.nan, b.digits, b.scale)
		case "positive":
			return bounds(tighterLow(b.low, at(zeroExact, true)), b.high, b.nan, b.digits, b.scale)
		case "finite":
			return bounds(
				b.low.kind === "infinite" ? at(negExact(tenTo(b.digits)), true) : b.low,
				b.high.kind === "infinite" ? at(tenTo(b.digits), true) : b.high,
				false,
				b.digits,
				b.scale
			)
		case "within":
			return bounds(
				tighterLow(b.low, at(r.low, false)),
				tighterHigh(b.high, at(r.high, false)),
				false,
				Math.min(b.digits, Math.max(digitsOfExact(r.low), digitsOfExact(r.high))),
				b.scale
			)
		case "atLeast":
			return bounds(tighterLow(b.low, at(r.value, r.open)), b.high, b.nan, b.digits, b.scale)
		case "atMost":
			return bounds(b.low, tighterHigh(b.high, at(r.value, r.open)), false, b.digits, b.scale)
	}
}

/**
 * Whether every value of `b` has the fact `f`, read off the interval: finite with no infinite edge and no NaN; never
 * below zero with its low edge at or above zero (NaN, above every value, among them); never zero with zero outside it.
 */
export const boundsHave = (b: Bounds, f: Fact): boolean => {
	switch (f) {
		case "finite":
			return b.low.kind === "at" && b.high.kind === "at" && !b.nan
		case "nonnegative":
			return b.low.kind === "at" && compareExact(b.low.value, zeroExact) >= 0
		case "nonzero":
			return (
				(b.low.kind === "at" &&
					(compareExact(b.low.value, zeroExact) > 0 ||
						(b.low.open && compareExact(b.low.value, zeroExact) === 0))) ||
				(b.high.kind === "at" &&
					(compareExact(b.high.value, zeroExact) < 0 ||
						(b.high.open && compareExact(b.high.value, zeroExact) === 0)))
			)
	}
}

/** The closed finite interval [low, high] every value of `b` lies in, when it has one: no infinity and no NaN. */
export const finiteEnds = (b: Bounds): readonly [Exact, Exact] | undefined =>
	b.low.kind === "at" && b.high.kind === "at" && !b.nan ? [b.low.value, b.high.value] : undefined

/** The single value of a point interval, a literal's. */
export const pointOf = (b: Bounds): Exact | undefined => {
	const ends = finiteEnds(b)
	return ends !== undefined &&
		b.low.kind === "at" &&
		b.high.kind === "at" &&
		!b.low.open &&
		!b.high.open &&
		compareExact(ends[0], ends[1]) === 0
		? ends[0]
		: undefined
}

/** An interval premise: what it says of its operand, every value but NaN within [low, high], NaN where `nan`. */
export type IntervalPremise = Extract<OperandPremise, { readonly kind: "interval" }>

/**
 * The interval premise of operand `operand`: the closed finite ends of its values other than NaN, where they have them
 * (no infinity), and whether NaN is among them.
 */
export const intervalPremise = (
	operand: OperandPremise["operand"],
	b: Bounds
): IntervalPremise | undefined =>
	b.low.kind === "at" && b.high.kind === "at"
		? { kind: "interval", operand, low: b.low.value, high: b.high.value, nan: b.nan }
		: undefined

/** The interval premise of operand `operand` where its every value lies in it: no infinity and no NaN. */
export const finitePremise = (
	operand: OperandPremise["operand"],
	b: Bounds
): IntervalPremise | undefined => {
	const p = intervalPremise(operand, b)
	return p === undefined || p.nan ? undefined : p
}

/**
 * Whether every value an interval premise admits has `fact`: none when NaN is among them; else finite always, never
 * below zero from a low end at or above zero, never zero with zero outside it.
 */
export const premiseHas = (p: IntervalPremise, fact: Fact): boolean => {
	if (p.nan) {
		return false
	}
	switch (fact) {
		case "finite":
			return true
		case "nonnegative":
			return compareExact(p.low, zeroExact) >= 0
		case "nonzero":
			return compareExact(p.low, zeroExact) > 0 || compareExact(p.high, zeroExact) < 0
	}
}

/** Whether [low, high] lies within [min, max]. */
export const insideRange = (low: Exact, high: Exact, min: Exact, max: Exact): boolean =>
	compareExact(low, min) >= 0 && compareExact(high, max) <= 0

/**
 * The facts a value is known to have, each with where it comes from (ir/proof.ts FactSource): exactly the facts its
 * TypeScript type states (types/core/phantom.ts Facts), a literal's from its value, a domain's from its declaration,
 * a guarded subject's from its guard, and an integer's, money's and an exact value's finiteness from its type. An
 * operation's result has its type's finiteness alone, a conditional's, LEAST's and GREATEST's whatever their operands'.
 */
export type FactSet = ReadonlyMap<Fact, FactSource>

export const noFacts: FactSet = new Map()

/** The fact premise of `fact` on operand `operand`, where its facts hold it. */
export const factPremise = (
	operand: OperandPremise["operand"],
	fact: Fact,
	facts: FactSet
): Extract<OperandPremise, { readonly kind: "fact" }> | undefined => {
	const source = facts.get(fact)
	return source === undefined ? undefined : { kind: "fact", operand, fact, source }
}
