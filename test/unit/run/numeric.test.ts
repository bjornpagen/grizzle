/**
 * The runtime's binary `numeric` (packages/run/src/wire.ts writeNumeric, numeric): a finite decimal text written in
 * numeric_recv's format and read back in numeric_send's is the text numeric_out prints for it: its sign only when it is
 * not zero, its integer digits without leading zeros (`0` when none), and exactly its fraction's digits.
 *
 * Oracle: a second implementation, the canonical text computed over the decimal as a scaled bigint.
 *
 * Features: zero, negative zero, a negative value, a fraction, leading zeros, trailing fraction zeros, a value past
 * 2^53, a value below one.
 */

import { wire } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { array, boolean, constant, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"

type Feature =
	| "zero"
	| "negative zero"
	| "a negative value"
	| "a fraction"
	| "leading zeros"
	| "trailing fraction zeros"
	| "past 2^53"
	| "below one"

const features: ReadonlyArray<Feature> = [
	"zero",
	"negative zero",
	"a negative value",
	"a fraction",
	"leading zeros",
	"trailing fraction zeros",
	"past 2^53",
	"below one"
]

const digits =
	(min: number, max: number): Gen<string> =>
	(source) =>
		Arr.join(Arr.map(source.draw(array(int(0, 9), { min, max })), String), "")

interface Decimal {
	readonly negative: boolean
	readonly integer: string
	readonly fraction: string
}

/** One to three zeros: a zero integer part, or a fraction of zeros. */
const zeros: Gen<string> = (source) => Str.repeat(source.draw(int(1, 3)))("0")

const decimalGen: Gen<Decimal> = (source) => ({
	negative: source.draw(boolean),
	integer: source.draw(
		weighted([
			[1, zeros],
			[3, digits(1, 40)]
		])
	),
	fraction: source.draw(
		weighted([
			[1, constant("")],
			[1, zeros],
			[3, digits(1, 20)]
		])
	)
})

const textOf = (d: Decimal): string =>
	`${d.negative ? "-" : ""}${d.integer}${d.fraction === "" ? "" : `.${d.fraction}`}`

/** numeric_out's text of `d`, computed over the value as a bigint scaled by its fraction's digits. */
const canonical = (d: Decimal): string => {
	const scale = d.fraction.length
	const scaled = BigInt(`${d.integer}${d.fraction}`)
	const factor = 10n ** BigInt(scale)
	const integer = (scaled / factor).toString()
	const fraction = Str.padStart(scale, "0")((scaled % factor).toString())
	const body = scale === 0 ? integer : `${integer}.${fraction}`
	return d.negative && scaled !== 0n ? `-${body}` : body
}

const noted = (d: Decimal, c: Case<Feature>): void => {
	const scaled = BigInt(`${d.integer}${d.fraction}`)
	if (scaled === 0n) {
		c.note(d.negative ? "negative zero" : "zero")
	} else if (d.negative) {
		c.note("a negative value")
	}
	if (d.fraction !== "") {
		c.note("a fraction")
	}
	if (d.integer.length > 1 && Str.startsWith("0")(d.integer)) {
		c.note("leading zeros")
	}
	if (Str.endsWith("0")(d.fraction)) {
		c.note("trailing fraction zeros")
	}
	if (BigInt(d.integer) > 2n ** 53n) {
		c.note("past 2^53")
	}
	if (BigInt(d.integer) === 0n && scaled !== 0n) {
		c.note("below one")
	}
}

/** A decimal written as a binary numeric and read back is numeric_out's text of it. */
export const aDecimalWrittenAsABinaryNumericAndReadBackIsNumericOutsTextOfIt = property.explore(
	decimalGen,
	{
		needs: {},
		situations: features satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (d) =>
			Effect.sync(() => {
				noted(d, c)
				assert.equal(wire.numeric(wire.writeNumeric(textOf(d))), canonical(d), textOf(d))
			}),
		oracle: {
			kind: "second-implementation",
			name: "the canonical text over the decimal as a scaled bigint"
		},
		kept: [],
		kills: [
			{
				file: "packages/run/src/wire.ts",
				original: "\t\tv.setInt16(6, parts.fraction.length)",
				replacement: "\t\tv.setInt16(6, 0)",
				why: "A numeric written with no display scale reads back without its fraction."
			},
			{
				file: "packages/run/src/wire.ts",
				original: "\t\tweight--",
				replacement: "",
				why: "A value below one, its leading zero groups skipped, reads back thousands of times too large."
			}
		]
	}
)
