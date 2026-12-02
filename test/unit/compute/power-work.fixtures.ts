import { assert } from "@bjornpagen/testing/assert"
import {
	aimed,
	type Aimed,
	boolean,
	element,
	finite,
	type FiniteSpace,
	type Gen,
	int
} from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { computeCore } from "#compiler/scalar/compute/builders.ts"
import { Numeric } from "#compiler/scalar/values/decimal.ts"
import { numericMaxPrecision, numericMaxScale } from "#compiler/scalar/values/fault.ts"
import { powerWork } from "#test/support/oracle/evaluate/power.ts"
import {
	costliest,
	digitString,
	edges,
	type Pair,
	powerWorkLimit,
	powerBatch,
	type PowerBatch
} from "#test/support/power-pairs.ts"
import {
	baseParams,
	lowerWith,
	spelledExpr,
	type TestField,
	testPg,
	v
} from "#test/support/unit/compute/support.ts"

/** What a case reached: a power the proof admits, evaluated, and one next to exp(6000) among them. */
export type WorkFeature = "an admitted power evaluated" | "a power next to exp(6000) evaluated"

/**
 * The field a literal base is typed by, as computeCore.literal types one: a numeric whose typmod holds its value exactly, or
 * numeric(1, 0) for NaN; none for an infinity or a value no declared field holds.
 */
const baseField = (base: Numeric): TestField | undefined => {
	if (base.isNaN()) {
		return testPg.numericOf(1, 0)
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

const expr = spelledExpr(
	computeCore.power(v("a", testPg.computedNumeric), v("b", testPg.computedNumeric)).expr
)

/** Whether the proof admits power(a, b) over a literal base, as the power suite compiles it. */
const admitted = ([a, b]: Pair): boolean => {
	const base = Numeric.of(a)
	const field = baseField(base)
	return (
		field !== undefined &&
		lowerWith(
			"query",
			expr,
			{ a: { kind: "literal", field, value: base }, b: { kind: "bare", value: Numeric.of(b) } },
			false,
			baseParams
		).ok
	)
}

/** The property's situations: an admitted power evaluated, and one next to exp(6000) among them. */
export const situations = [
	"an admitted power evaluated",
	"a power next to exp(6000) evaluated"
] as const satisfies ReadonlyArray<WorkFeature>

/** exp(6000)'s decimal weight, the bound power_var's exponential path meets PostgreSQL's limit at. */
const expLimitWeight = 6000 / Math.LN10

/**
 * A pair next to exp(6000) on the admitted side: a base of nine and a long significand at a drawn power of ten, or a
 * base below one at a negative exponent, raised so log10 x^y lies half a percent to one percent below the bound, as
 * power-pairs.ts nearLimit draws its pairs on that side.
 */
const nearBelow: Gen<Pair> = (source) => {
	const k = source.draw(int(0, 400))
	const significand = `9.${source.draw(digitString(1, 12))}`
	const below = source.draw(boolean)
	const exponent = below ? -k - 1 : k
	const weight = Math.abs(Math.log10(Number(significand)) + exponent)
	const y = (expLimitWeight / weight) * (1 - source.draw(int(50, 100)) / 10000)
	return [`${significand}e${exponent}`, (below ? -y : y).toFixed(9)]
}

/**
 * A batch that reaches `feature` on every draw: a power of a one-digit integer to a one-digit exponent, which the proof
 * admits, its result at most 9^9; and a pair just below exp(6000).
 */
const aimOf = (feature: WorkFeature): Gen<PowerBatch> => {
	switch (feature) {
		case "an admitted power evaluated":
			return (source) => ({
				ordinary: [[String(source.draw(int(1, 9))), String(source.draw(int(0, 9)))]],
				near: []
			})
		case "a power next to exp(6000) evaluated":
			return (source) => ({ ordinary: [], near: [source.draw(nearBelow)] })
	}
}

/**
 * The work property's space: power-pairs.ts powerBatch, and a steered case whose turn aims at a pending situation drawn
 * at it (aimOf), so the steered phase reaches every situation in at most as many cases as there are.
 */
export const batchSpace: Aimed<PowerBatch, WorkFeature> = aimed(
	powerBatch,
	Arr.map(situations, (feature) => [feature, aimOf(feature)] as const)
)

/**
 * The suites' fixed powers: the costliest power the proof admits that they know, and their edges, each a point of the
 * fixed-work property's box, evaluated once per run.
 */
export const fixedPowers: FiniteSpace<Pair> = finite((source) =>
	source.draw(element([costliest, ...edges]))
)

/**
 * Whether the proof admits `pair`; an admitted one is evaluated by the oracle's port of numeric.c, and its digit work
 * held within powerWorkLimit.
 */
export const evaluatedWithinLimit = (pair: Pair): boolean => {
	if (!admitted(pair)) {
		return false
	}
	const [a, b] = pair
	const { work } = powerWork(Numeric.of(a), Numeric.of(b))
	assert.ok(
		work <= powerWorkLimit,
		`power(${a}, ${b}) does ${work} digit operations, past ${powerWorkLimit}`
	)
	return true
}
