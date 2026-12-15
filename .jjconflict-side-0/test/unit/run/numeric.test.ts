/**
 * numeric(p,s) admission (packages/run/src/kit.ts checkedWithin, through an encoder, a COPY row and the JSON reader):
 * a decimal is admitted exactly when it is an integer N times 10^-s with N of at most p digits, written with no more
 * fraction digits than s (none under a negative s); any other is refused at its path before any I/O, never rounded to
 * fit. 1.005 and 1000 into numeric(5,2) are refused, 1.00 admitted. A bare numeric (numericAny) admits every one.
 *
 * Oracle: a model, N computed in bigint arithmetic and its digits counted.
 *
 * Features: admitted, too many fraction digits, too many integer digits, a leading zero, a negative, a negative scale.
 */

import { json, kit } from "@bjornpagen/grizzle-run"
import { jsonNumber } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { array, boolean, element, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"

type Feature =
	| "admitted"
	| "too many fraction digits"
	| "too many integer digits"
	| "a leading zero"
	| "a negative"
	| "a negative scale"

interface Decimal {
	readonly precision: number
	readonly scale: number
	readonly negative: boolean
	readonly leadingZero: boolean
	readonly whole: ReadonlyArray<number>
	readonly fraction: ReadonlyArray<number>
}

const digit = int(0, 9)

const decimalGen: Gen<Decimal> = (source) => {
	const precision = source.draw(int(1, 8))
	const scale = source.draw(int(-3, precision + 2))
	const first = source.draw(int(1, 9))
	return {
		precision,
		scale,
		negative: source.draw(boolean),
		leadingZero: source.draw(boolean),
		whole: Arr.appendAll(
			Arr.prepend(source.draw(array(digit, { min: 0, max: 7 })), first),
			Array.from({ length: source.draw(int(0, 3)) }, () => 0)
		),
		fraction: source.draw(array(digit, { min: 0, max: 5 }))
	}
}

const digitText = (digits: ReadonlyArray<number>): string => Arr.join(Arr.map(digits, String), "")

const textOf = (d: Decimal): string =>
	`${d.negative ? "-" : ""}${d.leadingZero ? "0" : ""}${digitText(d.whole)}${
		d.fraction.length > 0 ? `.${digitText(d.fraction)}` : ""
	}`

const digitCount = (n: bigint): number => (n === 0n ? 0 : n.toString().length)

/** The model: N = |value| * 10^s in bigint arithmetic, an integer of at most p digits, written within s's fraction. */
const fits = (d: Decimal): boolean => {
	const digits = BigInt(`${digitText(d.whole)}${digitText(d.fraction)}`)
	const f = d.fraction.length
	if (d.scale >= 0) {
		return f <= d.scale && digitCount(digits * 10n ** BigInt(d.scale - f)) <= d.precision
	}
	const power = 10n ** BigInt(-d.scale)
	return f === 0 && digits % power === 0n && digitCount(digits / power) <= d.precision
}

/** The examples the ruling names, each with its verdict: 1.005 and 1000 refused, 1.00 admitted, into numeric(5,2). */
const named = element([
	{ text: "1.005", admitted: false },
	{ text: "1000", admitted: false },
	{ text: "1.00", admitted: true }
] as const)

/** A decimal is admitted into numeric(p,s) exactly when it fits, by every path a value enters. */
export const aDecimalIsAdmittedIntoNumericPSExactlyWhenItFitsByEveryPathAValueEnters =
	property.explore((source) => ({ decimal: source.draw(decimalGen), named: source.draw(named) }), {
		needs: {},
		situations: [
			"admitted",
			"too many fraction digits",
			"too many integer digits",
			"a leading zero",
			"a negative",
			"a negative scale"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (sample) =>
			Effect.sync(() => {
				const d = sample.decimal
				const text = textOf(d)
				const admitted = fits(d)
				const tags = [
					kit.encode(64, (k) => k.numeric(text, d.precision, d.scale, ["n"])).tag,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					kit.copy([text], 64, (t, k) => [k.numeric(t, d.precision, d.scale, ["n"])]).tag,
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					kit.copy(
						[[text]],
						(doc) => doc,
						["n"],
						64,
						(t, k, p) => [k.numeric(t, d.precision, d.scale, p)]
					).tag,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					json.decode(64, (j) => j.numeric(jsonNumber(text), d.precision, d.scale, ["n"])).tag
				]
				for (const tag of tags) {
					assert.equal(
						tag,
						admitted ? "Encoded" : "InputRefused",
						`${text} into numeric(${d.precision},${d.scale})`
					)
				}
				assert.equal(
					kit.encode(64, (k) => k.numericAny(text, ["n"])).tag,
					"Encoded",
					`${text} into a bare numeric`
				)
				const example = kit.encode(64, (k) => k.numeric(sample.named.text, 5, 2, ["n"]))
				assert.equal(example.tag === "Encoded", sample.named.admitted, sample.named.text)
				c.note(
					admitted
						? "admitted"
						: d.fraction.length > Math.max(d.scale, 0)
							? "too many fraction digits"
							: "too many integer digits"
				)
				if (d.leadingZero) {
					c.note("a leading zero")
				}
				if (d.negative) {
					c.note("a negative")
				}
				if (d.scale < 0) {
					c.note("a negative scale")
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "N in bigint arithmetic and its digits counted"
		},
		kept: [],
		kills: []
	})
