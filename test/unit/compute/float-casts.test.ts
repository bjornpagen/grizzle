/**
 * A conversion into a float states its operand's interval rounded to the float, each end to its nearest float
 * (scalar/compute/bounds.ts floatRounded): rounding to the nearest keeps every value's order, so a bigint within [a, b]
 * cast into real or double precision lies within [rn(a), rn(b)] and is never NaN or infinite, and the sign of a real,
 * computed as the sign of its double precision and rounded back, is -1, 0 or 1, never any real.
 *
 * The box, exhausted: Type.cast of Type.base of a bigint domain within [a, b] into real and into double precision, a and
 * b in order from -(2^24 + 1), -3, 0, 1, 2^24 + 1 and 2^40 + 1, two of which no real holds; and Num.sign of a real
 * column. The oracle is the platform's own rounding of each end: Math.fround of it for real, the double itself for
 * double precision (each end an integer below 2^53, exactly a double), and [-1, 1] for a sign.
 *
 * Features: into real, into double precision, an end no real holds, the sign of a real.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, int, oneOf } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import type { Bounds } from "#compiler/scalar/compute/bounds.ts"
import { computeCore } from "#compiler/scalar/compute/builders.ts"
import type { ScalarTerm } from "#compiler/scalar/compute/term.ts"
import { succeeded } from "#test/support/assert.ts"
import {
	baseParams,
	spelledExpr,
	testDomain,
	testPg,
	type TestField,
	typeWith,
	v
} from "#test/support/unit/compute/support.ts"

type Feature = "into real" | "into double precision" | "an end no real holds" | "the sign of a real"

/** The ends an interval is drawn from, in order: two of them, ±(2^24 + 1), no real holds. */
const ends = [-16777217, -3, 0, 1, 16777217, 1099511627777] as const

type FloatCase =
	| {
			readonly kind: "cast"
			readonly into: "float4" | "float8"
			readonly low: number
			readonly high: number
	  }
	| { readonly kind: "sign" }

const box = finite(
	oneOf<FloatCase>([
		(source) => {
			const i = source.draw(int(0, ends.length - 1))
			const j = source.draw(int(i, ends.length - 1))
			return {
				kind: "cast",
				into: source.draw(element(["float4", "float8"] as const)),
				low: ends[i] ?? 0,
				high: ends[j] ?? 0
			}
		},
		() => ({ kind: "sign" })
	])
)

/** A bigint domain within [low, high], whose predicate's atoms are its bounds (typing.ts boundsOfType). */
const within = (low: number, high: number): TestField =>
	testDomain("Within", testPg.bigint, (x) =>
		computeCore.and([computeCore.ge(x, BigInt(low)), computeCore.le(x, BigInt(high))])
	)

/** The typed bounds of a term over the variable x of `x`'s type. */
const boundsOf = (term: ScalarTerm, x: TestField): Bounds | undefined =>
	succeeded(
		typeWith(spelledExpr(term.expr), { x: { kind: "column", type: x.scalar } }, false, baseParams)
	).root.bounds

/** An end's value as a number: its exact value, which every end the box states is, an integer or a float's. */
const valueOf = (edge: Bounds["low"]): number | undefined =>
	edge.kind === "at" ? Number(edge.value.units) / 10 ** edge.value.scale : undefined

/** A conversion into a float states its operand's interval rounded to the float at each end. */
export const aConversionIntoAFloatStatesItsOperandsIntervalRoundedToTheFloatAtEachEnd =
	property.exhaust(box, {
		box: "Type.cast of a bigint domain within [a, b] into real and double precision, a and b from ±(2^24 + 1), -3, 0, 1 and 2^40 + 1, and Num.sign of a real",
		needs: {},
		situations: [
			"into real",
			"into double precision",
			"an end no real holds",
			"the sign of a real"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (drawn) =>
			Effect.sync(() => {
				if (drawn.kind === "sign") {
					c.note("the sign of a real")
					const b = defined(
						boundsOf(computeCore.sign(v("x", testPg.real)), testPg.real),
						"the sign of a real's bounds"
					)
					assert.ok(!b.nan, "the sign of a real is never NaN")
					assert.deepEqual(
						[valueOf(b.low), valueOf(b.high)],
						[-1, 1],
						"the sign of a real is within [-1, 1]"
					)
					return
				}
				c.note(drawn.into === "float4" ? "into real" : "into double precision")
				const round = drawn.into === "float4" ? Math.fround : (x: number) => x
				if (round(drawn.low) !== drawn.low || round(drawn.high) !== drawn.high) {
					c.note("an end no real holds")
				}
				const x = within(drawn.low, drawn.high)
				const target = drawn.into === "float4" ? testPg.real : testPg.double
				const b = defined(
					boundsOf(computeCore.cast(computeCore.base(v("x", x)), target), x),
					"a bigint's float's bounds"
				)
				assert.ok(!b.nan, "a bigint's float is never NaN")
				assert.deepEqual(
					[valueOf(b.low), valueOf(b.high)],
					[round(drawn.low), round(drawn.high)],
					`a bigint within [${drawn.low}, ${drawn.high}] into ${drawn.into} is stated within its ends' nearest floats`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the platform's rounding of each end, Math.fround for real, the double itself for double precision"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original:
					"\t\treturn refinementsOf(target).reduce(refine, floatRounded(a, conversion.width, target))\n",
				replacement: "\t\treturn target\n",
				why: "A conversion into a float states every value of the float, NaN and the infinities among them, so the sign of a real is any real and a cast of a bounded bigint into a float is not proved finite."
			}
		]
	})
