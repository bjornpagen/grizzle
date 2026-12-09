/**
 * The bounds a quotient's and a remainder's typing states hold every value PostgreSQL's numeric_div, numeric_div_trunc
 * and numeric_mod take, NaN and the infinities among them (scalar/compute/bounds.ts quotientSpecials, remainderBounds):
 * Inf / y and Inf div y are an infinity, Inf / Inf and Inf div Inf NaN, Inf % y NaN, and x % Inf is x itself. One rule
 * each states them for Num.div and Num.quot, and for Num.mod over numeric and Num.rem.
 *
 * The box, exhausted: Num.div, Num.quot, Num.mod and Num.rem of the numeric conversion of a double precision column x
 * (Num.numeric, whose values are every double's, NaN and both infinities among them), by a numeric literal divisor,
 * finite and nonzero or infinite; x one of NaN, Infinity, -Infinity, zero and a finite value of either sign. The oracle
 * is the host's numeric arithmetic (scalar/compute/numeric.ts), PostgreSQL's numeric.c: the stated bounds of the term
 * hold its value, and so does each rule over the operands' own points, which no typing states today of a dividend
 * that may be infinite and is never NaN.
 *
 * Features: each operation, an infinite dividend, an infinite divisor.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type Bounds,
	compareExact,
	type Edge,
	exactOfDecimal,
	exactOf,
	ofPoint,
	ofSpecial,
	quotientSpecials,
	remainderBounds,
	tenTo
} from "#compiler/scalar/compute/bounds.ts"
import { computeCore } from "#compiler/scalar/compute/builders.ts"
import * as N from "#compiler/scalar/compute/numeric.ts"
import { Numeric } from "#compiler/scalar/values/decimal.ts"
import { succeeded } from "#test/support/assert.ts"
import { baseParams, spelledExpr, testPg, typeWith, v } from "#test/support/unit/compute/support.ts"

/** The operations over numeric whose quotient or remainder may be special: /, div, % and mod. */
const operations = ["div", "quot", "mod", "rem"] as const
type Operation = (typeof operations)[number]

type Feature = Operation | "an infinite dividend" | "an infinite divisor"

/** The dividends: NaN, both infinities, zero and a finite value of either sign. */
const dividends = ["NaN", "Infinity", "-Infinity", "0", "7.25", "-12"] as const

/** The divisors a literal states: finite and nonzero of either sign, or infinite. */
const divisors = ["3", "-2.5", "Infinity", "-Infinity"] as const

const box = finite((source) => ({
	operation: source.draw(element(operations)),
	dividend: source.draw(element(dividends)),
	divisor: source.draw(element(divisors))
}))

/** PostgreSQL's value of each operation over two numerics (numeric.c), the host's. */
const hostOf: { readonly [O in Operation]: (a: Numeric, b: Numeric) => N.NumericResult } = {
	div: N.div,
	quot: N.divTrunc,
	mod: N.mod,
	rem: N.mod
}

/** An exact value, as the bound domain holds one. */
type Exact = ReturnType<typeof exactOf>

/** Whether an exact value lies on the inside of a low end. */
const aboveLow = (edge: Edge, x: Exact): boolean => {
	if (edge.kind === "infinite") {
		return true
	}
	const c = compareExact(x, edge.value)
	return edge.open ? c > 0 : c >= 0
}

/** Whether an exact value lies on the inside of a high end. */
const belowHigh = (edge: Edge, x: Exact): boolean => {
	if (edge.kind === "infinite") {
		return true
	}
	const c = compareExact(x, edge.value)
	return edge.open ? c < 0 : c <= 0
}

/**
 * Whether bounds hold a value: NaN where they hold NaN, an infinity where its end is infinite, a finite value between
 * the ends, below 10^digits in magnitude.
 */
const holds = (b: Bounds, x: Numeric): boolean => {
	switch (x.parts.kind) {
		case "nan":
			return b.nan
		case "infinity":
			return b.high.kind === "infinite"
		case "-infinity":
			return b.low.kind === "infinite"
		case "finite": {
			const e = exactOfDecimal(x)
			if (e === undefined) {
				return false
			}
			const magnitude = e.units < 0n ? { units: -e.units, scale: e.scale } : e
			return (
				aboveLow(b.low, e) && belowHigh(b.high, e) && compareExact(magnitude, tenTo(b.digits)) < 0
			)
		}
	}
}

/** The bounds of one value: a special's, or a finite value's point. */
const pointOf = (x: Numeric): Bounds => {
	switch (x.parts.kind) {
		case "nan":
			return ofSpecial("nan")
		case "infinity":
			return ofSpecial("infinity")
		case "-infinity":
			return ofSpecial("-infinity")
		case "finite":
			return ofPoint(defined(exactOfDecimal(x), "a finite value's exact value"))
	}
}

/**
 * Whether the rule of an operation over its operands' own points holds its value: a remainder's bounds, or a
 * quotient's special values, an infinity where it is one and NaN where it is NaN.
 */
const ruleHolds = (operation: Operation, a: Numeric, b: Numeric, value: Numeric): boolean => {
	switch (operation) {
		case "mod":
		case "rem":
			return holds(remainderBounds(pointOf(a), pointOf(b)), value)
		case "div":
		case "quot": {
			const special = quotientSpecials(pointOf(a), pointOf(b))
			switch (value.parts.kind) {
				case "nan":
					return special.nan
				case "infinity":
				case "-infinity":
					return special.infinite
				case "finite":
					return true
			}
		}
	}
}

/** The term of a case, over the numeric conversion of x and the literal divisor. */
const termOf = (operation: Operation, divisor: Numeric) => {
	const x = computeCore.numeric(v("x", testPg.double))
	switch (operation) {
		case "div":
			return computeCore.div(x, divisor)
		case "quot":
			return computeCore.quot(x, divisor)
		case "mod":
			return computeCore.mod(x, divisor)
		case "rem":
			return computeCore.rem(x, divisor)
	}
}

/** The stated bounds of a quotient and a remainder hold every value numeric_div, numeric_div_trunc and numeric_mod take. */
export const aQuotientsAndARemaindersStatedBoundsHoldEveryValueNumericDivisionTakesNaNAndTheInfinitiesAmongThem =
	property.exhaust(box, {
		box: "Num.div, Num.quot, Num.mod and Num.rem of Num.numeric of a double precision column, by 3, -2.5 and both infinities, over NaN, both infinities, zero, 7.25 and -12",
		needs: {},
		situations: [
			...operations,
			"an infinite dividend",
			"an infinite divisor"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (drawn) =>
			Effect.sync(() => {
				c.note(drawn.operation)
				const a = Numeric.of(drawn.dividend)
				const b = Numeric.of(drawn.divisor)
				if (a.parts.kind === "infinity" || a.parts.kind === "-infinity") {
					c.note("an infinite dividend")
				}
				if (b.parts.kind === "infinity" || b.parts.kind === "-infinity") {
					c.note("an infinite divisor")
				}
				const typed = succeeded(
					typeWith(
						spelledExpr(termOf(drawn.operation, b).expr),
						{ x: { kind: "column", type: testPg.double.scalar } },
						false,
						baseParams
					)
				)
				const bounds = typed.root.bounds
				const value = hostOf[drawn.operation](a, b)
				if (!value.ok) {
					return assert.fail("a nonzero divisor's quotient and remainder are defined")
				}
				assert.ok(
					bounds !== undefined && holds(bounds, value.value),
					`${drawn.operation}(${drawn.dividend}, ${drawn.divisor}) is ${value.value.toString()}, which its stated bounds hold`
				)
				assert.ok(
					ruleHolds(drawn.operation, a, b, value.value),
					`${drawn.operation}(${drawn.dividend}, ${drawn.divisor}) is ${value.value.toString()}, which its rule over the operands' points holds`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the host's numeric arithmetic, numeric.c's numeric_div, numeric_div_trunc and numeric_mod"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/bounds.ts",
				original: "\tinfinite: mayBeInfinite(a),\n",
				replacement: "\tinfinite: false,\n",
				why: "Inf div y is stated finite, though numeric_div_trunc answers an infinity of the signs' product."
			},
			{
				file: "packages/engine/src/scalar/compute/bounds.ts",
				original: "\tnan: a.nan || b.nan || (mayBeInfinite(a) && mayBeInfinite(b))\n",
				replacement: "\tnan: a.nan || b.nan\n",
				why: "Inf / Inf and Inf div Inf are stated never NaN, though numeric_div and numeric_div_trunc answer NaN."
			},
			{
				file: "packages/engine/src/scalar/compute/bounds.ts",
				original: "\t\ta.nan || b.nan || mayBeInfinite(a),\n",
				replacement: "\t\ta.nan || b.nan,\n",
				why: "Inf % y is stated never NaN where the dividend is never NaN, though numeric_mod answers NaN (Inf % any nonzero = NaN)."
			},
			{
				file: "packages/engine/src/scalar/compute/bounds.ts",
				original: "\tconst digits = mayBeInfinite(b) ? a.digits : Math.min(a.digits, b.digits)\n",
				replacement: "\tconst digits = Math.min(a.digits, b.digits)\n",
				why: "x % Inf, which is x, is stated below the infinite divisor's no finite digits, so 7.25 % Infinity is stated within (-1, 1)."
			}
		]
	})
