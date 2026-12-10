import type * as Engine from "@bjornpagen/grizzle-text/base/result"
import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr } from "effect"
import type { AggregateFn } from "#compiler/ir/rel.ts"
import { baseOf, type ScalarType } from "#compiler/ir/scalar.ts"
import * as N from "#compiler/scalar/compute/numeric.ts"
import { Numeric } from "#compiler/scalar/values/decimal.ts"
import { decimalToBinary32 } from "#compiler/scalar/values/float.ts"
import { Money } from "#compiler/scalar/values/money.ts"
import { elementAt } from "#test/support/oracle/pick.ts"
import {
	asBigint,
	asDecimal,
	asMoney,
	asNumber,
	compare,
	referenceUnsupported,
	type Value
} from "#test/support/oracle/reference/values.ts"

const numeric = (r: N.NumericResult): Numeric => {
	if (!r.ok) {
		referenceUnsupported(`a numeric aggregate that fails with ${r.error}`)
	}
	return r.value
}

/** A Numeric of parts the reference holds, each within numeric's format: a double's exact value, a count. */
const made = <E>(r: Engine.Result<Numeric, E>): Numeric => {
	if (!r.ok) {
		throw new Error(`the reference made no Numeric: ${String(r.error)}`)
	}
	return r.value
}

/** The exact sum of Decimals, in any order: numeric addition is exact, so the order is unobservable. */
const exactSum = (values: Arr.NonEmptyReadonlyArray<Numeric>): Numeric =>
	Arr.reduce(Arr.tailNonEmpty(values), Arr.headNonEmpty(values), (total, x) =>
		numeric(N.add(total, x))
	)

/**
 * The exact value of a double, independently of the SQL that computes it (sql/build.ts exactNumericOfDouble): its IEEE
 * 754 bits read through a DataView, a sign, an exponent e and a significand M with the implicit bit when e > 0, and the
 * value M · 2^P, P = max(e, 1) - 1075, as a Numeric in its one form. NaN and the infinities are numeric's own.
 */
export const exactDouble = (x: number): Numeric => {
	if (Number.isNaN(x)) {
		return Numeric.nan
	}
	if (x === Number.POSITIVE_INFINITY) {
		return Numeric.infinity
	}
	if (x === Number.NEGATIVE_INFINITY) {
		return Numeric.negativeInfinity
	}
	const view = new DataView(new ArrayBuffer(8))
	view.setFloat64(0, x)
	const bits = view.getBigUint64(0)
	const negative = bits >> 63n === 1n
	const e = Number((bits >> 52n) & 0x7ffn)
	const fraction = bits & ((1n << 52n) - 1n)
	const m = e === 0 ? fraction : fraction | (1n << 52n)
	const p = Math.max(e, 1) - 1075
	return made(
		p >= 0
			? Numeric.fromParts(negative, m << BigInt(p), 0)
			: Numeric.fromParts(negative, m * 5n ** BigInt(-p), -p)
	)
}

/**
 * The sign IEEE 754 addition gives a zero total of `values`: -0 exactly when every one is -0, as float8pl and float4pl
 * add each to the last, -0 + -0 being -0 and any other sum of zero +0 (round to nearest); a nonzero total as it is.
 */
const signedTotal = (total: number, values: Arr.NonEmptyReadonlyArray<Value>): number =>
	total === 0 && Arr.every(values, (v) => Object.is(asNumber(v), -0)) ? -0 : total

/**
 * The IEEE 754 rounding of an exact total into a double: the double nearest it, ties to even, as Number reads a
 * decimal text, and an infinity where it lies past the double range. NaN and the infinities are their own.
 */
const roundedDouble = (total: Numeric): number => Number(total.text)

/**
 * The IEEE 754 rounding of an exact total into a real: the real nearest it, ties to even (values/float.ts
 * decimalToBinary32), and an infinity where it lies past the real range.
 */
const roundedReal = (total: Numeric): number => {
	const p = total.parts
	switch (p.kind) {
		case "nan":
			return Number.NaN
		case "infinity":
			return Number.POSITIVE_INFINITY
		case "-infinity":
			return Number.NEGATIVE_INFINITY
		case "finite": {
			const magnitude = decimalToBinary32(p.coefficient, -p.minScale)
			return p.negative ? -magnitude : magnitude
		}
	}
}

/** The arguments of a float aggregate, each its exact value. */
const exactDoubles = (
	values: Arr.NonEmptyReadonlyArray<Value>
): Arr.NonEmptyReadonlyArray<Numeric> => Arr.map(values, (v) => exactDouble(asNumber(v)))

/** The arguments of an exact aggregate as Decimals: a numeric as it is, an integer as its value. */
const decimals = (
	values: Arr.NonEmptyReadonlyArray<Value>,
	carrier: "int8" | "numeric" | "int2" | "int4" | "exactInteger"
): Arr.NonEmptyReadonlyArray<Numeric> =>
	Arr.map(values, (v) =>
		carrier === "numeric" ? asDecimal(v) : made(Numeric.fromBigInt(asBigint(v)))
	)

/**
 * The weight (in NBASE digits) and leading NBASE digit of a finite value, |v| = first * 10000^weight + rest; zero's
 * are 0 and 0, as select_div_scale reads a value of no digits.
 */
const weightAndFirst = (d: Numeric): { readonly weight: number; readonly first: bigint } => {
	const p = d.parts
	if (p.kind !== "finite" || p.coefficient === 0n) {
		return { weight: 0, first: 0n }
	}
	const exponent = p.coefficient.toString().length - 1 - p.minScale
	const weight = Math.floor(exponent / 4)
	const shift = weight * 4 + p.minScale
	const first =
		shift >= 0 ? p.coefficient / 10n ** BigInt(shift) : p.coefficient * 10n ** BigInt(-shift)
	return { weight, first }
}

/**
 * numeric_avg of arguments each through trim_scale (scalar/aggregate.ts "scaleFree"): the exact sum over the count by
 * numeric_div at select_div_scale, the sum's display scale being the largest argument's least scale (accum_sum_add
 * keeps the largest dscale), rounded half away from zero. Written here from numeric.c, apart from the engine's
 * division, because the dividend's display scale is not its value's.
 */
const numericMean = (args: Arr.NonEmptyReadonlyArray<Numeric>): Numeric => {
	const total = exactSum(args)
	const count = BigInt(args.length)
	const p = total.parts
	if (p.kind !== "finite") {
		return total
	}
	const scale = Arr.reduce(args, 0, (s, d) => (d.isFinite() ? Math.max(s, d.parts.minScale) : s))
	const x = weightAndFirst(total)
	const y = weightAndFirst(made(Numeric.fromBigInt(count)))
	const qweight = x.weight - y.weight - (x.first <= y.first ? 1 : 0)
	const rscale = Math.min(Math.max(16 - qweight * 4, scale, 0), 1000)
	const num = p.coefficient * 10n ** BigInt(rscale)
	const den = count * 10n ** BigInt(p.minScale)
	const q = num / den + ((num % den) * 2n >= den ? 1n : 0n)
	return numeric(N.fromUnits(p.negative ? -q : q, rscale))
}

const sum = (values: Arr.NonEmptyReadonlyArray<Value>, type: ScalarType): Value => {
	const carrier = baseOf(type).carrier
	switch (carrier) {
		case "exactInteger":
			return Arr.reduce<Value, bigint>(values, 0n, (acc, v) => acc + asBigint(v))
		case "int2":
		case "int4":
		case "int8":
		case "numeric":
			return exactSum(decimals(values, carrier))
		case "float4":
			return signedTotal(roundedReal(exactSum(exactDoubles(values))), values)
		case "float8":
			return signedTotal(roundedDouble(exactSum(exactDoubles(values))), values)
		case "money":
		case "exactMoney":
			return Money.exact(
				Arr.reduce<Value, bigint>(values, 0n, (acc, v) => acc + asMoney(v).minorUnits)
			)
		case "variant":
		case "bool":
		case "code":
		case "bits":
		case "range4":
		case "range8":
		case "rangeDate":
		case "bytes":
		case "sha256":
		case "text":
		case "uuid":
		case "date":
		case "inet":
		case "cidr":
		case "vector":
		case "tsvector":
			return assert.fail(`sum over ${carrier}, which no sum overload takes`)
	}
}

const avg = (values: Arr.NonEmptyReadonlyArray<Value>, type: ScalarType): Value => {
	const carrier = baseOf(type).carrier
	switch (carrier) {
		case "int2":
		case "int4":
		case "int8":
		case "numeric":
		case "exactInteger":
			return numericMean(decimals(values, carrier))
		case "float4":
		case "float8": {
			const total = exactSum(exactDoubles(values))
			return signedTotal(
				roundedDouble(numeric(N.div(total, made(Numeric.fromBigInt(BigInt(values.length)))))),
				values
			)
		}
		case "variant":
		case "bool":
		case "code":
		case "bits":
		case "money":
		case "exactMoney":
		case "range4":
		case "range8":
		case "rangeDate":
		case "bytes":
		case "sha256":
		case "text":
		case "uuid":
		case "date":
		case "inet":
		case "cidr":
		case "vector":
		case "tsvector":
			return assert.fail(`avg over ${carrier}, which no avg overload takes`)
	}
}

/**
 * The zero a float's least or greatest argument is when it is zero, IEEE 754-2019's minimum's and maximum's, where
 * -0 < +0: the least -0 when any argument is -0, the greatest +0 when any is +0, every zero argument one of the least or
 * greatest there.
 */
const extremeZero = (values: Arr.NonEmptyReadonlyArray<Value>, fn: "min" | "max"): number =>
	fn === "min"
		? Arr.some(values, (v) => Object.is(asNumber(v), -0))
			? -0
			: 0
		: Arr.some(values, (v) => Object.is(asNumber(v), 0))
			? 0
			: -0

/**
 * The least or greatest argument. PostgreSQL's <type>larger and <type>smaller keep one argument of a tie, and its input
 * order decides which; natively equal arguments are identical in their one form, so which one is unobservable, but a
 * float's two zeros, whose extreme is extremeZero's.
 */
const extreme = (
	values: Arr.NonEmptyReadonlyArray<Value>,
	type: ScalarType,
	fn: "min" | "max"
): Value => {
	const sign = fn === "min" ? -1 : 1
	const argument = (i: number): Value => elementAt(values, i, "the aggregate's arguments")
	const at = Arr.reduce<Value, number>(values, 0, (best, v, i) =>
		compare(argument(best), v, type) === sign ? best : i
	)
	const chosen = argument(at)
	const carrier = baseOf(type).carrier
	return (carrier === "float4" || carrier === "float8") && chosen === 0
		? extremeZero(values, fn)
		: chosen
}

/**
 * What one aggregate is asked: count(*) the number of contributions, at least one (a group is never empty); any other
 * its argument values, one per contribution and never none, at its argument's type.
 */
type AggregateRequest =
	| { readonly fn: "count"; readonly count: number }
	| {
			readonly fn: Exclude<AggregateFn, "count">
			readonly values: Arr.NonEmptyReadonlyArray<Value>
			readonly argType: ScalarType
	  }

/**
 * Aggregates of the reference evaluator: each a function of its contributions, one per distinct bound tuple, in any
 * order, as grizzle defines and lowers it (scalar/aggregate.ts), over one group's keyed rows.
 *
 * - count(*) is bigint;
 * - sum over smallint and integer is bigint; over bigint and numeric it is numeric, exact; over real and double
 *   precision it is the real or double nearest the exact sum of the arguments' values (exactDouble), ties to even,
 *   an infinity where that total lies past the range; over money it is the exact total, exact money;
 * - avg over the exact types is numeric_div of the exact sum by the count at select_div_scale (numericMean); over the
 *   floats it is the double nearest numeric_div of the exact sum, trimmed, by the count, a zero mean -0 exactly when
 *   every argument is -0, as a float sum's zero is (signedTotal);
 * - min and max keep the argument's type under its total order (NaN greatest, enums in roster order, text in code
 *   point order), a float's zero IEEE 754-2019's (extremeZero); over boolean they are bool_and and bool_or, as are the
 *   boolean folds themselves.
 *
 * Every one is stated for a group of any size, never declined: no sum's value depends on an order. The input is the
 * group's set of distinct complete bound tuples, never its rows: the caller passes one argument value per distinct
 * tuple, so equal values of different tuples each contribute. A group is never empty: an empty input creates no group.
 *
 * One aggregate over a group's distinct bound tuples (AggregateRequest): count(*) by how many contribute, every other
 * over their argument values, never none, at the argument's type.
 */
export const aggregate = (request: AggregateRequest): Value => {
	if (request.fn === "count") {
		return BigInt(request.count)
	}
	const { fn, values, argType } = request
	const isBool = baseOf(argType).carrier === "bool"
	switch (fn) {
		case "sum":
			return sum(values, argType)
		case "avg":
			return avg(values, argType)
		case "min":
		case "max":
			return isBool
				? fn === "min"
					? Arr.every(values, (v) => v === true)
					: Arr.some(values, (v) => v === true)
				: extreme(values, argType, fn)
		case "boolAnd":
			return Arr.every(values, (v) => v === true)
		case "boolOr":
			return Arr.some(values, (v) => v === true)
	}
}
