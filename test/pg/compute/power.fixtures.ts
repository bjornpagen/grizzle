/** What the properties of power.test.ts read: its spaces, models and helpers. */
import {
	aimed,
	array,
	type Gen,
	int,
	map,
	oneOf,
	recorded,
	weighted
} from "@bjornpagen/testing/gen"
import { bigint } from "@bjornpagen/testing/values"
import { type Array as Arr } from "effect"
import { type PreconditionKind } from "#compiler/core/errors.ts"
import { type ExprDesc } from "#compiler/ir/desc.ts"
import { computeCore } from "#compiler/scalar/compute/builders.ts"
import { binary64MinExponent } from "#compiler/scalar/compute/cast.ts"
import { binary64MaxExponent, binary64Precision } from "#compiler/scalar/lexical.ts"
import { Numeric } from "#compiler/scalar/values/decimal.ts"
import {
	numericMaxFractionDigits,
	numericMaxPrecision,
	numericMaxScale
} from "#compiler/scalar/values/fault.ts"
import { evaluatorTemplate } from "#test/support/pg/compute/support.ts"
import {
	digitString,
	nearExpLimit,
	powerBatch,
	type PowerBatch
} from "#test/support/power-pairs.ts"
import { spelledExpr, type TestField, testPg, v } from "#test/support/unit/compute/support.ts"

/**
 * The field a literal base is typed by, as computeCore.literal types one: a literal never stands first, so the base is a
 * literal of a numeric field, whose typmod holds its value exactly, (its digits, its least scale), or NaN, which every
 * typmod of a scale admits, at numeric(1, 1), numeric(p, 0) being an integer type that holds no NaN (4da9792ba). None
 * for an infinity, which no typmod admits, or a value whose digits or scale pass
 * numeric's declarable ones: no declared field holds it, so no literal base is it. The exponent stays a bare literal,
 * typed by the base it meets.
 */
export const baseField = (base: Numeric): TestField | undefined => {
	if (base.isNaN()) {
		return testPg.numericOf(1, 1)
	}
	if (!base.isFinite()) {
		return undefined
	}
	const scale = base.parts.minScale
	const digits = base.parts.coefficient === 0n ? 1 : String(base.parts.coefficient).length
	const precision = Math.max(digits, scale, 1)
	return precision > numericMaxPrecision || scale > numericMaxScale
		? undefined
		: testPg.numericOf(precision, scale)
}

/** Whether a refusal's precondition is power's: its base's sign (powerDomain) or its result's range (powerRange). */
export const powerPrecondition = (kind: PreconditionKind): boolean =>
	kind === "powerDomain" || kind === "powerRange"

/**
 * What a case reached: a value both sides agree on; a power compilation refuses, its literal operands outside the
 * domain and range it proves (PartialOperation, precondition powerDomain: zero to a negative power, a negative base;
 * powerRange: a result past numeric's digits); a result that underflows to zero at its display scale, on both sides;
 * and a pair next to power_var's exp(6000) bound on each side of the proof's.
 */
export type PowerFeature =
	| "value agreement"
	| "refused at compilation"
	| "underflow to zero"
	| "next to exp(6000), admitted"
	| "next to exp(6000), refused"

/** What a guarded power over a base column reached: refused at compilation, or proved and computed at its ends. */
export type GuardedFeature = "guarded power refused" | "guarded power proved"

/**
 * A guard over a base column of a computed numeric at numeric's own limits (testPg.computedNumeric): above zero and
 * within [0, high], whose least value is numeric's least positive one, 10^-16383; or within [low, high] with low a power
 * of ten at most one. And the exponent a power raises the guarded base to: a negative integer or fraction, or a positive
 * one.
 */
interface GuardedPower {
	readonly guard:
		| Readonly<{ kind: "positive"; high: string }>
		| Readonly<{ kind: "within"; low: string; high: string }>
	readonly exponent: string
}

/** The least positive value of a numeric of no typmod: 10^-numericMaxFractionDigits, 10^-16383. */
export const leastPositive = `1e-${numericMaxFractionDigits}`

const guardedPowerGen: Gen<GuardedPower> = (source) => ({
	guard: source.draw(
		weighted<GuardedPower["guard"]>([
			[1, (g) => ({ kind: "positive", high: `${g.draw(int(1, 9))}e${g.draw(int(0, 40))}` })],
			[
				3,
				(g) => ({
					kind: "within",
					low: `1e-${g.draw(int(0, 400))}`,
					high: `${g.draw(int(1, 9))}e${g.draw(int(0, 40))}`
				})
			]
		])
	),
	exponent: source.draw(
		oneOf([
			map(int(-40, -1), String),
			(g) => `-${g.draw(int(0, 60))}.${g.draw(digitString(1, 6))}`,
			map(int(1, 40), String),
			(g) => `${g.draw(int(0, 60))}.${g.draw(digitString(1, 6))}`
		])
	)
})

/**
 * What a float power reached: an admitted power PostgreSQL computes, one over a subnormal base, and a refusal where
 * dpow raises 22003 on each side, its result rounding to zero from a nonzero base or to an infinity.
 */
export type FloatFeature =
	| "admitted"
	| "admitted over a subnormal base"
	| "refused where dpow underflows"
	| "refused where dpow overflows"

/** A float power's operands: a base of any binary exponent, subnormals among them, and an exponent of either sign. */
export interface FloatPower {
	readonly base: number
	readonly exponent: number
}

/** binary64's trailing significand field's width, p - 1 bits. */
const trailingBits = BigInt(binary64Precision - 1)

/** The binary64 exponent bias, emax: a biased exponent of 1 is emin. */
const bias = binary64MaxExponent

/** The positive double of biased exponent `biased`, 0 for a subnormal or zero, and trailing significand `fraction`. */
const doubleOfFields = (biased: number, fraction: bigint): number => {
	const view = new DataView(new ArrayBuffer(Float64Array.BYTES_PER_ELEMENT))
	view.setBigUint64(0, (BigInt(biased) << trailingBits) | fraction)
	return view.getFloat64(0)
}

const fractionGen: Gen<bigint> = bigint(0n, (1n << trailingBits) - 1n)

/** A base of every finite binary exponent alike, from the subnormals to the largest. */
const floatBaseGen: Gen<number> = (source) =>
	doubleOfFields(source.draw(int(0, 2 * bias)), source.draw(fractionGen))

/**
 * An exponent: a small integer, or a value of either sign between 2^-20 and 2^31, so |e · log2 b| reaches either side
 * of binary64's greatest exponent from every base.
 */
const floatExponentGen: Gen<number> = weighted<number>([
	[1, int(-40, 40)],
	[
		3,
		(source) =>
			(source.draw(int(0, 1)) === 0 ? 1 : -1) *
			doubleOfFields(source.draw(int(bias - 20, bias + 31)), source.draw(fractionGen))
	]
])

/** The least normal double, 2^emin: below it a nonzero double is subnormal. */
export const leastNormal = 2 ** binary64MinExponent

export const expr: ExprDesc = spelledExpr(
	computeCore.power(v("a", testPg.computedNumeric), v("b", testPg.computedNumeric)).expr
)

/** The float power, power(a, b) over doubles, which every case of the float property lowers. */
export const floatPowerExpr: ExprDesc = spelledExpr(
	computeCore.power(v("a", testPg.double), v("b", testPg.double)).expr
)

/** The evaluator's schema each case's transaction evaluates over (compute/support.ts evaluatorTemplate). */
export const powerEvaluator = evaluatorTemplate(import.meta, "power evaluator")

/**
 * The powers e7fd8b323 fixed, kept by value since the space draws neither their bases nor their exponents (toolchain-test
 * keep found none): a fractional exponent past power_var's exp(6000), power(9.5e400, 60.123456789) and
 * power(5.5e10, 1000.123), which the proofs once admitted and PostgreSQL fails.
 */
const pastExpPowers: Arr.NonEmptyReadonlyArray<PowerBatch> = [
	{
		ordinary: [
			["9.5e400", "60.123456789"],
			["5.5e10", "1000.123"]
		],
		near: []
	}
]

/**
 * A guarded power e7fd8b323 fixed, kept by value (toolchain-test keep found none): a base above zero and within
 * [0, 10] raised to -10, whose least value 10^-16383 overflows.
 */
const overflowingGuardedPowers: Arr.NonEmptyReadonlyArray<ReadonlyArray<GuardedPower>> = [
	[{ guard: { kind: "positive", high: "10" }, exponent: "-10" }]
]

/**
 * The float powers 73360caa6 fixed, kept by value (toolchain-test keep found none): power(1.6466997816706438e-110, 9.5)
 * and power(1.6466997816706438e-110, 527076835), which underflow to zero and dpow fails.
 */
const underflowingFloatPowers: Arr.NonEmptyReadonlyArray<ReadonlyArray<FloatPower>> = [
	[
		{ base: 1.6466997816706438e-110, exponent: 9.5 },
		{ base: 1.6466997816706438e-110, exponent: 527076835 }
	]
]

/**
 * A drawn batch beside a pair next to power_var's exp(6000) at `ratio` of its bound in decimal weight: a base of nine
 * and a long significand at a power of ten from 50 to 400, whose digits count its weight within a five-thousandth, so
 * the generator's own extremes, one percent either side, fall on the bound's sides by construction.
 */
const besideNear =
	(ratio: number): Gen<PowerBatch> =>
	(s) => {
		const drawn = s.draw(powerBatch)
		const near = nearExpLimit(`9.${s.draw(digitString(1, 12))}`, s.draw(int(50, 400)), ratio)
		return { ...drawn, near: [...drawn.near, near] }
	}

/**
 * The numeric powers' batches beside the recorded ones (pastExpPowers), aimed: a turn aimed at a side of exp(6000) is
 * a drawn batch beside a pair one percent within the bound, which the proof admits, or one percent past it, which it
 * refuses. Every batch runs the edges (power-pairs.ts edges), which reach the other situations.
 */
export const powerBatches = aimed(recorded(powerBatch, pastExpPowers), [
	["next to exp(6000), admitted", besideNear(0.99)],
	["next to exp(6000), refused", besideNear(1.01)]
])

/** A batch of drawn guarded powers beside `aim`'s. */
const besideGuarded =
	(aim: GuardedPower): Gen<ReadonlyArray<GuardedPower>> =>
	(s) => [...s.draw(array(guardedPowerGen, { min: 1, max: 200 })), aim]

/**
 * The guarded powers beside the recorded one (overflowingGuardedPowers), aimed: a turn aimed at a refusal is a batch
 * beside that recorded power, a base above zero within [0, 10] raised to -10, whose least value overflows; one aimed at
 * a proof is a batch beside a base within [1, 2] squared, at most 4.
 */
export const guardedBatches = aimed(
	recorded(array(guardedPowerGen, { min: 1, max: 200 }), overflowingGuardedPowers),
	[
		[
			"guarded power refused",
			besideGuarded({ guard: { kind: "positive", high: "10" }, exponent: "-10" })
		],
		[
			"guarded power proved",
			besideGuarded({ guard: { kind: "within", low: "1", high: "2" }, exponent: "2" })
		]
	]
)

/** A float power of a base of any binary exponent and an exponent of either sign. */
const floatPowerGen: Gen<FloatPower> = (source) => ({
	base: source.draw(floatBaseGen),
	exponent: source.draw(floatExponentGen)
})

/** A batch of drawn float powers beside `aim`. */
const besideFloat =
	(aim: FloatPower): Gen<ReadonlyArray<FloatPower>> =>
	(s) => [...s.draw(array(floatPowerGen, { min: 1, max: 200 })), aim]

/**
 * The float powers beside the recorded ones (underflowingFloatPowers), aimed: a turn aimed at a situation is a batch
 * beside the power that reaches it, 2 squared; the least subnormal's square root, about 2.2e-162; the recorded power
 * whose zero result dpow refuses; and 2 to the 2000th, past binary64's greatest exponent.
 */
export const floatBatches = aimed(
	recorded(array(floatPowerGen, { min: 1, max: 200 }), underflowingFloatPowers),
	[
		["admitted", besideFloat({ base: 2, exponent: 2 })],
		["admitted over a subnormal base", besideFloat({ base: Number.MIN_VALUE, exponent: 0.5 })],
		[
			"refused where dpow underflows",
			besideFloat({ base: 1.6466997816706438e-110, exponent: 527076835 })
		],
		["refused where dpow overflows", besideFloat({ base: 2, exponent: 2000 })]
	]
)
