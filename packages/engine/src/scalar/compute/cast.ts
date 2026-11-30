import * as Result from "@bjornpagen/grizzle-text/base/result"
import { integerRanges } from "#compiler/ir/carriers.ts"
import type { NumericTypmod, ScalarType } from "#compiler/ir/scalar.ts"
import { fromUnits, toInteger } from "#compiler/scalar/compute/numeric.ts"
import type { Undefined } from "#compiler/scalar/compute/registry.ts"
import {
	binary64DecimalDigits,
	binary64MaxExponent,
	binary64Precision
} from "#compiler/scalar/lexical.ts"
import {
	type LexicalTarget,
	type LexicalValue,
	lexicalTargetOf,
	lexicalValue
} from "#compiler/scalar/lexical.ts"
import { decimalDigitsOf } from "#compiler/scalar/lexical.ts"
import {
	compareDecimal,
	moneyFractionDigits,
	Numeric,
	normalizeNumeric,
	roundedUnits
} from "#compiler/scalar/values/decimal.ts"
import {
	binary32MaxExponent,
	binary32MinExponent,
	binary32Precision
} from "#compiler/scalar/values/float.ts"
import { compareFloat, fround } from "#compiler/scalar/values/float.ts"
import { Money } from "#compiler/scalar/values/money.ts"

/**
 * binary64's least normal exponent, emin.
 *
 * @limitKind published
 * @owner IEEE 754-2019 binary64
 * @unit a binary exponent
 * @scope the exponent of every normal double precision value
 * @constraint protocol constant
 * @source https://docs.oracle.com/javase/specs/jls/se21/html/jls-4.html#jls-4.2.3
 * @quote Table 4.2.3-A. Floating-point parameters. Emin: float -126, double -1022
 * @verified 2026-11-05
 */
export const binary64MinExponent = -1022

/**
 * FLT_DIG: the significant digits a real keeps cast to numeric.
 *
 * @limitKind derived
 * @owner PostgreSQL 19.0 float4_numeric over C's FLT_DIG
 * @unit decimal digits
 * @scope the significant digits of a real cast to numeric
 * @derivation floor((p - 1) * log10(2)), C's FLT_DIG for binary32, the precision float4_numeric prints with:
 *   "snprintf(buf, sizeof(buf), "%.*g", FLT_DIG, val);"
 *   (https://github.com/postgres/postgres/blob/REL_19_0/src/backend/utils/adt/numeric.c#L4662)
 * @from {@link binary32Precision}
 */
const binary32DecimalDigits = decimalDigitsOf(binary32Precision)

export type IntCarrier = "int2" | "int4" | "int8"

/** Money's minor units to the unit, 10^moneyFractionDigits: what numeric to money multiplies by. */
const minorUnitsPerUnit = 10n ** BigInt(moneyFractionDigits)

type IntResult = Result.Result<bigint, Undefined>

/** An exact integer narrowed into an integer carrier: defined where it fits. */
const inIntRange = (value: bigint, c: IntCarrier): IntResult => {
	const [lo, hi] = integerRanges[c]
	return value < lo || value > hi ? Result.err("fits") : Result.ok(value)
}

const pow2 = (n: number): bigint => 1n << BigInt(n)

const bitLength = (n: bigint): number => (n === 0n ? 0 : n.toString(2).length)

/** Each float carrier's IEEE 754 format: its precision and its least normal and greatest exponents. */
const floatFormat: {
	readonly [C in "float4" | "float8"]: {
		readonly bits: number
		readonly minExp: number
		readonly maxExp: number
	}
} = {
	float4: {
		bits: binary32Precision,
		minExp: binary32MinExponent,
		maxExp: binary32MaxExponent
	},
	float8: {
		bits: binary64Precision,
		minExp: binary64MinExponent,
		maxExp: binary64MaxExponent
	}
}

/** The binary exponent of the positive rational num / den: the e with 2^e <= num / den < 2^(e + 1), exactly. */
const binaryExponent = (num: bigint, den: bigint): number => {
	const e = bitLength(num) - bitLength(den)
	return (e >= 0 ? num < den << BigInt(e) : num << BigInt(-e) < den) ? e - 1 : e
}

/**
 * How a rational rounds to a binary value: to the nearest, ties to even, as IEEE 754 and PostgreSQL round; or up, to
 * the least binary value at or above it, a bound never below the rational.
 */
type Rounding = "nearest" | "up"

/**
 * The binary value of `width` the positive rational num / den rounds to, subnormals included; Infinity past the largest
 * finite value. To nearest, 0 below half the smallest subnormal; up, the smallest subnormal at least.
 */
const roundRational = (
	num: bigint,
	den: bigint,
	width: "float4" | "float8",
	rounding: Rounding
): number => {
	if (num === 0n) {
		return 0
	}
	const { bits, minExp, maxExp } = floatFormat[width]
	const e = binaryExponent(num, den)
	/** The exponent of the last kept bit: normal values keep `bits` bits, subnormals stop at minExp - bits + 1. */
	const lsb = Math.max(e, minExp) - (bits - 1)
	/** q = num / den / 2^lsb, rounded as `rounding` says. */
	const n = lsb >= 0 ? num : num << BigInt(-lsb)
	const d = lsb >= 0 ? den << BigInt(lsb) : den
	let q = n / d
	const r = n % d
	const up = rounding === "up" ? r > 0n : r * 2n > d || (r * 2n === d && (q & 1n) === 1n)
	if (up) {
		q += 1n
	}
	/** Rounding can carry into the next binade. */
	const top = lsb + bitLength(q) - 1
	if (top > maxExp) {
		return Number.POSITIVE_INFINITY
	}
	/** q and 2^lsb are both exact doubles here, and so is their product, the target value. */
	const value = lsb >= 0 ? Number(q * pow2(lsb)) : Number(q) * 2 ** lsb
	return width === "float4" ? Math.fround(value) : value
}

/**
 * An exact signed rational as a float of `width`, rounded once as IEEE 754 rounds: ±Infinity past the largest finite
 * value, the correctly rounded subnormal, and a zero of its sign at zero and below half the least subnormal, so a
 * negative zero's text, `-0`, is -0, as PostgreSQL's float8in reads it.
 */
export const toFloat = (
	negative: boolean,
	num: bigint,
	den: bigint,
	width: "float4" | "float8"
): number => {
	const magnitude = roundRational(num, den, width, "nearest")
	return negative ? -magnitude : magnitude
}

/**
 * The least double at or above the rational num / den of no sign: exact where it is a double, Infinity past the largest
 * finite one, and never below it however small, so a bound read from it holds of the rational itself.
 */
export const doubleAtLeast = (num: bigint, den: bigint): number =>
	roundRational(num, den, "float8", "up")

/**
 * log2 of the rational num / den of no sign, -Infinity at zero, read from its digits alone: its binary exponent,
 * exactly, plus the log2 of its leading binary64Precision bits, a significand in [1, 2), so it is within an ulp of the
 * true log2 wherever the rational lies, never through a double of the rational itself, which overflows past 2^1024 and
 * rounds to zero below 2^-1074.
 */
export const log2Of = (num: bigint, den: bigint): number => {
	if (num === 0n) {
		return Number.NEGATIVE_INFINITY
	}
	const e = binaryExponent(num, den)
	const shift = binary64Precision - 1 - e
	const significand = shift >= 0 ? (num << BigInt(shift)) / den : num / (den << BigInt(-shift))
	return e + Math.log2(Number(significand) / 2 ** (binary64Precision - 1))
}

/** binary64's trailing significand field, p - 1 bits: the significand's bits below its leading one, left implicit. */
const binary64TrailingBits = BigInt(binary64Precision - 1)

/**
 * The exact rational value of a finite double: sign, numerator, denominator (a power of two). A magnitude's encoding
 * is its biased exponent E above its trailing significand field f: a normal double (E > 0) is 1.f · 2^(E + emin - 1)
 * and a subnormal (E = 0) is 0.f · 2^emin, so the significand's last bit weighs 2^(max(E, 1) + emin - p).
 */
export const doubleParts = (
	x: number
): { readonly negative: boolean; readonly num: bigint; readonly den: bigint } => {
	const view = new DataView(new ArrayBuffer(Float64Array.BYTES_PER_ELEMENT))
	view.setFloat64(0, Math.abs(x))
	const bits = view.getBigUint64(0)
	const negative = x < 0 || Object.is(x, -0)
	const exponent = Number(bits >> binary64TrailingBits)
	const fraction = bits & ((1n << binary64TrailingBits) - 1n)
	const significand = exponent === 0 ? fraction : fraction | (1n << binary64TrailingBits)
	const e = (exponent === 0 ? 1 : exponent) + binary64MinExponent - binary64Precision
	return e >= 0
		? { negative, num: significand << BigInt(e), den: 1n }
		: { negative, num: significand, den: pow2(-e) }
}

/** Whether a >= b * 10^p, for any integer p. */
const ge = (a: bigint, b: bigint, p: number): boolean =>
	p >= 0 ? a >= b * 10n ** BigInt(p) : a * 10n ** BigInt(-p) >= b

/**
 * %.*g of a finite double as an exact Numeric: `digits` significant digits rounded half to even on the exact binary
 * value, read back by numeric_in, in the Numeric's one form.
 */
const gDecimal = (x: number, digits: number): Result.Result<Numeric, Undefined> => {
	if (x === 0) {
		return fromUnits(0n, 0)
	}
	const { negative, num, den } = doubleParts(x)
	/** k = floor(log10(num / den)). */
	let k = num.toString().length - den.toString().length
	if (!ge(num, den, k)) {
		k--
	} else if (ge(num, den, k + 1)) {
		k++
	}
	/** Scale so that the kept digits are the integer part: q = num / den * 10^(digits - 1 - k). */
	const p = digits - 1 - k
	const n = p >= 0 ? num * 10n ** BigInt(p) : num
	const d = p >= 0 ? den : den * 10n ** BigInt(-p)
	let q = n / d
	const r = n % d
	if (r * 2n > d || (r * 2n === d && (q & 1n) === 1n)) {
		q += 1n
	}
	return p >= 0
		? fromUnits(negative ? -q : q, p)
		: fromUnits((negative ? -q : q) * 10n ** BigInt(-p), 0)
}

/**
 * A host value for a cast's operand and result: integers as bigint, numeric as Numeric, floats as number, money as
 * Money, and a parse's booleans and dates as boolean and CalendarDate.
 */
export type CastValue = bigint | Numeric | number | Money | LexicalValue

type CastResult = Result.Result<CastValue, Undefined>

type FloatCarrier = "float4" | "float8"

/**
 * The significant digits a float keeps cast to numeric: the %.*g precision of float4_numeric and float8_numeric,
 * FLT_DIG and DBL_DIG (ir/carriers.ts).
 */
export const floatNumericDigits: { readonly [C in FloatCarrier]: number } = {
	float4: binary32DecimalDigits,
	float8: binary64DecimalDigits
}

/**
 * PostgreSQL's casts among the numeric family, money and the exact carriers, each defined on every value or where its
 * precondition holds (registry.ts castOverloads), the precondition a value fails named:
 *
 * - integer narrowing, an exact integer and numeric to an integer are defined where the value fits ("fits"); numeric
 *   rounds half away from zero (numeric_int4) and is defined on finite values only ("finite"), a float rounds half to
 *   even (rint in dtoi4) and likewise;
 * - an integer, an exact integer, numeric or float8 to a float rounds the exact value once to the target's binary
 *   precision as IEEE 754 does, half to even: past the largest finite value it is ±Infinity, below half the least
 *   subnormal the one zero, and NaN and the infinities are themselves;
 * - a float to numeric is the decimal its %.*g text names, FLT_DIG or DBL_DIG significant digits rounded half to
 *   even, NaN and the infinities kept (float4_numeric, float8_numeric);
 * - money is the signed 64-bit count of minor units in the fixed C.UTF-8 monetary context, moneyFractionDigits fraction
 *   digits: numeric to money rounds amount * 10^moneyFractionDigits half away from zero, money to numeric is the
 *   amount exactly, and an exact
 *   integer or an exact amount into money is defined where it fits the count;
 * - an integer into an exact integer, and money into exact money, is the value itself, and so is a numeric into an
 *   exact integer, defined where it is finite and has no fraction digits ("integral"), since nothing rounds into one;
 * - a text into a type with a lexical form is a parse, defined where the text is a member of the form ("lexical"),
 *   whose value is XML Schema's lexical mapping of it (scalar/lexical.ts lexicalValue), read at the cast's own target,
 *   a numeric's typmod included, since the form depends on it.
 *
 * A cast's host conversion, over the host value of its source's family, an integer widened to a bigint
 * (compute/evaluate.ts castOperand), its result an integer's bigint, narrowed to its target's (castHost): each registered
 * cast carries its own (registry.ts castOverloads), and the evaluator calls it on the operand's value of that family.
 */
export type HostCast =
	| { readonly from: "integer"; readonly convert: (x: bigint) => CastResult }
	| { readonly from: "numeric"; readonly convert: (d: Numeric) => CastResult }
	| { readonly from: "float"; readonly convert: (x: number) => CastResult }
	| { readonly from: "money"; readonly convert: (m: Money) => CastResult }
	| { readonly from: "text"; readonly convert: (text: string, to: ScalarType) => CastResult }

/** rint: round half to even, to the nearer of the integers around x, the even one at a tie. */
const rint = (x: number): number => {
	const below = Math.floor(x)
	const above = below + 1
	const order = Math.sign(x - below - (above - x))
	return order < 0 ? below : order > 0 ? above : below % 2 === 0 ? below : above
}

/**
 * FLOAT8_FITS_IN_INT: lo <= r < -lo, compared in binary64.
 */
const floatToInt = (x: number, c: IntCarrier): IntResult => {
	if (!Number.isFinite(x)) {
		return Result.err("finite")
	}
	const r = rint(x)
	const [lo, hi] = integerRanges[c]
	if (r < Number(lo) || r >= -Number(lo)) {
		return Result.err("fits")
	}
	const value = BigInt(r)
	return value < lo || value > hi ? Result.err("fits") : Result.ok(value)
}

/** A numeric as a float of `width`, rounded once as IEEE 754 rounds; NaN and the infinities are themselves. */
const decimalToFloat = (d: Numeric, width: FloatCarrier): number => {
	const p = d.parts
	switch (p.kind) {
		case "nan":
			return Number.NaN
		case "infinity":
			return Number.POSITIVE_INFINITY
		case "-infinity":
			return Number.NEGATIVE_INFINITY
		case "finite":
			return toFloat(p.negative, p.coefficient, 10n ** BigInt(p.minScale), width)
	}
}

const floatToDecimal = (x: number, width: FloatCarrier): Result.Result<Numeric, Undefined> => {
	if (Number.isNaN(x)) {
		return Result.ok(Numeric.nan)
	}
	if (x === Number.POSITIVE_INFINITY) {
		return Result.ok(Numeric.infinity)
	}
	if (x === Number.NEGATIVE_INFINITY) {
		return Result.ok(Numeric.negativeInfinity)
	}
	return gDecimal(x, floatNumericDigits[width])
}

/** An integer as a float of `width`, rounded once as IEEE 754 rounds. */
const integerToFloat = (x: bigint, width: FloatCarrier): number =>
	toFloat(x < 0n, x < 0n ? -x : x, 1n, width)

/** A numeric narrowed into an integer carrier: rounded half away from zero, defined where finite and it fits. */
const numericToInt = (d: Numeric, c: IntCarrier): IntResult => {
	const [lo, hi] = integerRanges[c]
	return toInteger(d, lo, hi)
}

/** A float as a float of `width`: float8 is the value itself, float4 its binary32 rounding (dtof's IEEE result). */
const floatToFloat = (x: number, width: FloatCarrier): number =>
	width === "float4" ? fround(x) : x

/** A count of minor units as money: defined where it fits the signed 64-bit count. */
const storedMoney = (minor: bigint): CastResult =>
	minor < integerRanges.int8[0] || minor > integerRanges.int8[1]
		? Result.err("fits")
		: Result.ok(Money.of(minor))

/** The cast of an integer or an exact integer to `target`. */
export const integerCast = (
	target: IntCarrier | "numeric" | FloatCarrier | "money" | "exactInteger"
): HostCast => {
	switch (target) {
		case "int2":
		case "int4":
		case "int8":
			return { from: "integer", convert: (x) => inIntRange(x, target) }
		case "exactInteger":
			return { from: "integer", convert: Result.ok }
		case "numeric":
			return { from: "integer", convert: (x) => fromUnits(x, 0) }
		case "float4":
		case "float8":
			return { from: "integer", convert: (x) => Result.ok(integerToFloat(x, target)) }
		case "money":
			return { from: "integer", convert: (x) => storedMoney(x * minorUnitsPerUnit) }
	}
}

/**
 * A numeric as an exact integer, the value itself: defined where it is finite ("finite") and has no fraction digits
 * ("integral"), since nothing rounds into an exact integer; its digits are the cast's fits, which its bounds proved.
 */
const exactIntegerOf = (d: Numeric): CastResult => {
	if (!d.isFinite()) {
		return Result.err("finite")
	}
	return d.parts.minScale > 0 ? Result.err("integral") : Result.ok(roundedUnits(d, 0))
}

/**
 * The cast of a numeric to `target`. Numeric to numeric is the length coercion, the value itself: the target's typmod
 * rounds it to its scale and refuses what overflows its precision. Numeric to an exact integer is the value itself
 * (exactIntegerOf).
 */
export const numericCast = (
	target: IntCarrier | "numeric" | FloatCarrier | "money" | "exactInteger"
): HostCast => {
	switch (target) {
		case "exactInteger":
			return { from: "numeric", convert: exactIntegerOf }
		case "int2":
		case "int4":
		case "int8":
			return { from: "numeric", convert: (d) => numericToInt(d, target) }
		case "numeric":
			return { from: "numeric", convert: Result.ok }
		case "float4":
		case "float8":
			return { from: "numeric", convert: (d) => Result.ok(decimalToFloat(d, target)) }
		case "money":
			return {
				from: "numeric",
				convert: (d) => {
					const scaled = d.isFinite()
						? Numeric.fromParts(
								d.parts.negative,
								d.parts.coefficient * minorUnitsPerUnit,
								d.parts.minScale
							)
						: Result.ok(d)
					if (!scaled.ok) {
						return Result.err("fits")
					}
					const minor = toInteger(scaled.value, integerRanges.int8[0], integerRanges.int8[1])
					return Result.map(minor, (m) => Money.of(m))
				}
			}
	}
}

/** The cast of a float of `source` to `target`. */
export const floatCast = (
	source: FloatCarrier,
	target: IntCarrier | "numeric" | FloatCarrier
): HostCast => {
	switch (target) {
		case "int2":
		case "int4":
		case "int8":
			return { from: "float", convert: (x) => floatToInt(x, target) }
		case "numeric":
			return { from: "float", convert: (x) => floatToDecimal(x, source) }
		case "float4":
		case "float8":
			return { from: "float", convert: (x) => Result.ok(floatToFloat(x, target)) }
	}
}

/**
 * The cast of money or exact money to `target`: numeric, the amount exactly, in its one form; exact money, the amount
 * itself; money, the amount where it fits the signed 64-bit count.
 */
export const moneyCast = (target: "numeric" | "money" | "exactMoney"): HostCast => {
	switch (target) {
		case "numeric":
			return { from: "money", convert: (m) => fromUnits(m.minorUnits, moneyFractionDigits) }
		case "exactMoney":
			return { from: "money", convert: Result.ok }
		case "money":
			return { from: "money", convert: (m) => storedMoney(m.minorUnits) }
	}
}

/** A double precision value rounded once, half to even, from an exact rational: a parse's xs:double. */
const roundDouble = (negative: boolean, num: bigint, den: bigint): number =>
	toFloat(negative, num, den, "float8")

/**
 * A text's parse by a lexical target's form: defined where the text is a member of the form, its value the one the
 * form's lexical mapping gives it (scalar/lexical.ts).
 */
export const parseBy = (target: LexicalTarget, text: string): CastResult => {
	const value = lexicalValue(target, text, roundDouble)
	return value === undefined ? Result.err("lexical") : Result.ok(value)
}

/** A text's parse into `to`, by `to`'s lexical form (parseBy); a target with no form has no parse. */
const parseText = (text: string, to: ScalarType): CastResult => {
	const target = lexicalTargetOf(to)
	return target === undefined ? Result.err("lexical") : parseBy(target, text)
}

/** The parse as a registered cast's host conversion. */
export const textCast: HostCast = { from: "text", convert: parseText }

/**
 * A constant of the numeric family as PostgreSQL's planner folds one (clauses.c eval_const_expressions), by its carrier:
 * an integer's bigint, a numeric's Numeric, a float's number. Each value is its carrier's, so no carrier reads another's.
 */
export type FoldedNumber =
	| { readonly carrier: IntCarrier; readonly value: bigint }
	| { readonly carrier: "numeric"; readonly value: Numeric }
	| { readonly carrier: FloatCarrier; readonly value: number }

/** The carrier a folded constant is cast to, a numeric's with the typmod its cast coerces to (none: numeric's own). */
export type FoldTarget =
	| { readonly carrier: IntCarrier | FloatCarrier }
	| { readonly carrier: "numeric"; readonly typmod: NumericTypmod | undefined }

/** A folded constant as an integer of carrier `c`, by the cast from its own carrier. */
const foldedInteger = (v: FoldedNumber, c: IntCarrier): IntResult => {
	switch (v.carrier) {
		case "int2":
		case "int4":
		case "int8":
			return inIntRange(v.value, c)
		case "numeric":
			return numericToInt(v.value, c)
		case "float4":
		case "float8":
			return floatToInt(v.value, c)
	}
}

/** A folded constant as a numeric of no typmod, by the cast from its own carrier. */
const foldedNumeric = (v: FoldedNumber): Result.Result<Numeric, Undefined> => {
	switch (v.carrier) {
		case "int2":
		case "int4":
		case "int8":
			return fromUnits(v.value, 0)
		case "numeric":
			return Result.ok(v.value)
		case "float4":
		case "float8":
			return floatToDecimal(v.value, v.carrier)
	}
}

/**
 * A folded constant as a float of `width`, by the cast from its own carrier, held to the range PostgreSQL's cast checks
 * where it computes the value: a finite value that rounds to an infinity, or a nonzero one that rounds to zero, is
 * refused ("fits"), as dtof's float_overflow_error and float_underflow_error, and float8in's and float4in's ERANGE under
 * numeric_float8 and numeric_float4, raise 22003; NaN and the infinities are themselves.
 */
const foldedFloat = (v: FoldedNumber, width: FloatCarrier): Result.Result<number, Undefined> => {
	const [x, finite, zero] = ((): readonly [number, boolean, boolean] => {
		switch (v.carrier) {
			case "int2":
			case "int4":
			case "int8":
				return [integerToFloat(v.value, width), true, v.value === 0n]
			case "numeric":
				return [decimalToFloat(v.value, width), v.value.isFinite(), v.value.isZero()]
			case "float4":
			case "float8":
				return [floatToFloat(v.value, width), Number.isFinite(v.value), v.value === 0]
		}
	})()
	return (finite && !Number.isFinite(x)) || (!zero && x === 0) ? Result.err("fits") : Result.ok(x)
}

/**
 * The cast of a folded constant to `to` as PostgreSQL computes it at planning (the registered casts' conversions,
 * castOverloads): an integer narrowed where it fits; a numeric rounded half away from zero to an integer, and a float
 * half to even, each defined where finite and fitting; an integer, a numeric or a float to a float rounded once, held to
 * PostgreSQL's float range (foldedFloat); an integer or a float to a numeric exactly, a float by its %.*g text; and a
 * numeric then coerced to the target's typmod as apply_typmod coerces it: rounded to its scale and refused past its
 * precision or infinite ("fits"), NaN itself. Why a cast PostgreSQL raises an error on has no value is its Undefined.
 */
export const foldCast = (
	v: FoldedNumber,
	to: FoldTarget
): Result.Result<FoldedNumber, Undefined> => {
	switch (to.carrier) {
		case "int2":
		case "int4":
		case "int8": {
			const carrier = to.carrier
			return Result.map(foldedInteger(v, carrier), (value) => ({ carrier, value }))
		}
		case "numeric": {
			const { typmod } = to
			return Result.flatMap(foldedNumeric(v), (d): Result.Result<FoldedNumber, Undefined> => {
				/** NaN passes any typmod, as apply_typmod_special passes it, though no grizzle column of scale 0 holds it. */
				const coerced = d.isNaN() ? Result.ok(d) : normalizeNumeric(d, typmod)
				return coerced.ok
					? Result.ok({ carrier: "numeric", value: coerced.value })
					: Result.err("fits")
			})
		}
		case "float4":
		case "float8": {
			const carrier = to.carrier
			return Result.map(foldedFloat(v, carrier), (value) => ({ carrier, value }))
		}
	}
}

/**
 * How two folded constants compare, as PostgreSQL's operator for their carriers compares them: two of integers and
 * numerics exactly, each read as a numeric; any pair with a float as two float8s, the other side cast to
 * float8 (foldCast), as PostgreSQL resolves the mixed comparison to float8's operator, so the comparison is undefined
 * where that cast is; each type's total order, NaN equal to itself and above every other value.
 */
export const foldCompare = (
	l: FoldedNumber,
	r: FoldedNumber
): Result.Result<-1 | 0 | 1, Undefined> => {
	const exact = !isFloatFolded(l) && !isFloatFolded(r)
	return exact
		? Result.flatMap(foldedNumeric(l), (a) =>
				Result.map(foldedNumeric(r), (b) => compareDecimal(a, b))
			)
		: Result.flatMap(foldedFloat(l, "float8"), (a) =>
				Result.map(foldedFloat(r, "float8"), (b) => compareFloat(a, b))
			)
}

/** Whether a folded constant is a float's. */
const isFloatFolded = (v: FoldedNumber): boolean => v.carrier === "float4" || v.carrier === "float8"
