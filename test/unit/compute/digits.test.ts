/**
 * The digits a bound reads off an exact value (scalar/compute/bounds.ts digitsOfExact, significantRound) are counted
 * from the value's bit length and powers of ten, never its decimal text, and a power of ten a type's bounds hold is
 * made once (tenTo), so a type at numeric's own limit, 10^131072, costs its bounds no 10 ms decimal text and no 2 ms
 * power each time a term is typed over it (metis's installation import: ~0.5 s of both).
 *
 * The box, exhausted: a value of `digits` integer digits, from 0 to 40 and numeric's own limit and the count below it,
 * one below, at and one above a power of ten, of either sign, at scale 0 or 2. The oracle is the value's decimal text:
 * its integer digits are its whole part's text's length, none where its whole part is zero.
 */

import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { digitsOfExact, exactOf } from "#compiler/scalar/compute/bounds.ts"
import { exactType } from "#compiler/scalar/compute/types.ts"
import { boundsOfType } from "#compiler/scalar/compute/typing.ts"
import { numericMaxIntegerDigits } from "#compiler/scalar/values/fault.ts"
import { callCounts } from "#test/support/kernel/calls.ts"

/** Where a value stands against the power of ten it is drawn by: one below it, at it, or one above it. */
const offsets = [-1n, 0n, 1n] as const

/** What the box reaches: a value one below a power of ten, one at numeric's own limit, a fraction and a negative. */
type Feature =
	| "one below a power of ten"
	| "numeric's own limit"
	| "a fraction"
	| "a negative value"

/** Every count of digits drawn: 0 to 40, and numeric's own limit and the count below it. */
const digitCounts = [
	...Arr.makeBy(41, (i) => i),
	numericMaxIntegerDigits - 1,
	numericMaxIntegerDigits
] as const

const box = finite((source) => ({
	digits: source.draw(element(digitCounts)),
	offset: source.draw(element(offsets)),
	negative: source.draw(element([false, true] as const)),
	scale: source.draw(element([0, 2] as const))
}))

/** An exact value's integer digits are its whole part's decimal digits, none where its whole part is zero. */
export const anExactValuesIntegerDigitsAreItsWholePartsDecimalDigits = property.exhaust(box, {
	box: "10^d - 1, 10^d and 10^d + 1 for every d from 0 to 40 and numeric's own limit and the count below it, of either sign, at scale 0 or 2",
	needs: {},
	situations: [
		"one below a power of ten",
		"numeric's own limit",
		"a fraction",
		"a negative value"
	] satisfies ReadonlyArray<Reached<Feature>>,
	check: (_, c: Case<Feature>) => (drawn) =>
		Effect.sync(() => {
			const magnitude = 10n ** BigInt(drawn.digits + drawn.scale) + drawn.offset
			const value = exactOf(drawn.negative ? -magnitude : magnitude, drawn.scale)
			const whole = magnitude / 10n ** BigInt(drawn.scale)
			if (drawn.offset < 0n) {
				c.note("one below a power of ten")
			}
			if (drawn.digits === numericMaxIntegerDigits) {
				c.note("numeric's own limit")
			}
			if (drawn.scale > 0) {
				c.note("a fraction")
			}
			if (drawn.negative) {
				c.note("a negative value")
			}
			assert.equal(
				digitsOfExact(value),
				whole === 0n ? 0 : whole.toString().length,
				`the integer digits of ${drawn.negative ? "-" : ""}(10^${drawn.digits + drawn.scale} + ${drawn.offset}) at scale ${drawn.scale}`
			)
		}),
	oracle: { kind: "specification", name: "the decimal text of the value's whole part" },
	kept: [],
	kills: [
		{
			file: "packages/engine/src/scalar/compute/bounds.ts",
			original: "\twhile (magnitude >= powerOfTen(digits)) {\n",
			replacement: "\tif (magnitude >= powerOfTen(digits)) {\n",
			why: "The digits are counted up from their bit length's least count at most once, so a value whose count lies two or more past it (10^131072, of 435,412 bits: 131,070 read off them, 131,073 its own) is short of its digits."
		}
	]
})

/** The calls a type's bounds are counted by: each power of ten tenTo makes outright (scalar/compute/bounds.ts madePower). */
const powerWork = Object.freeze({
	powers: { file: "packages/engine/src/scalar/compute/bounds.ts", name: "madePower" }
})

/**
 * The bounds of a type at numeric's own limit make no power of ten, however many terms are typed over it (tenTo): the
 * limit's power is made once, as bounds.ts loads (limitPowers), so an exact integer's bounds of numeric's own limit
 * read twice make none, where each read made 10^131072 for each of its two ends.
 */
export const aTypesBoundsAtALimitMakeNoPowerOfTenHoweverOftenTheyAreRead = property.exhaust(
	finite((source) => source.draw(int(1, 1))),
	{
		box: "an exact integer of numeric's own limit, its bounds read twice",
		needs: { calls: callCounting },
		situations: [],
		check: () => () =>
			Effect.gen(function* () {
				const type = exactType("exactInteger", numericMaxIntegerDigits)
				const [, work] = yield* callCounts(
					Effect.sync(() => [boundsOfType(type), boundsOfType(type)]),
					powerWork
				)
				assert.equal(
					work.powers,
					0,
					`powers of ten made reading 10^${numericMaxIntegerDigits}'s bounds`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the powers of ten two reads of a type's bounds make, counted (kernel/calls.ts callCounts): none"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/bounds.ts",
				original: "\tconst below = limitPowers.find(([digits]) => digits <= n)\n",
				replacement: "\tconst below = limitPowers.find(([digits]) => digits > n)\n",
				why: "No limit's power is read at the limit, so each read of a type's bounds makes 10^131072 again for each of its ends."
			}
		]
	}
)
