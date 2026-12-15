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

import { json, kit, wire } from "@bjornpagen/grizzle-run"
import { jsonNumber } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { array, boolean, element, finite, type Gen, int } from "@bjornpagen/testing/gen"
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
					kit.copy(
						[[text]],
						(doc) => doc,
						["n"],
						64,
						(t, k, p) => [k.numeric(t, d.precision, d.scale, p)]
					).tag,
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

const INT64_MAX = 9_223_372_036_854_775_807n
const INT64_MIN = -9_223_372_036_854_775_808n

type IntegralCase =
	| "zero (empty sum / cancellation)"
	| "int64 bounds"
	| "beyond int64 positive sum"
	| "beyond int64 negative sum"
	| "huge arbitrary precision"

const integralCases = [
	["zero (empty sum / cancellation)", 0n],
	["int64 bounds", INT64_MAX],
	["int64 bounds", INT64_MIN],
	["beyond int64 positive sum", INT64_MAX + 1n],
	["beyond int64 positive sum", INT64_MAX * 2n],
	["beyond int64 negative sum", INT64_MIN - 1n],
	["beyond int64 negative sum", INT64_MIN * 2n],
	["huge arbitrary precision", 10n ** 50n + 123456789n],
	["huge arbitrary precision", -(10n ** 50n) - 987654321n]
] as const satisfies readonly [
	readonly [IntegralCase, bigint],
	...ReadonlyArray<readonly [IntegralCase, bigint]>
]

const invalidIntegralTexts: ReadonlyArray<string> = [
	"1.5",
	"0.0",
	"-0.1",
	"1e5",
	"NaN",
	"Infinity",
	"-Infinity",
	""
]

/**
 * Integral numeric wire, encoder and JSON codecs (`wire.numericIntegral`, `kit.encode/copy/keyPart.numericIntegral`,
 * `json.of.numericIntegral`, `json.decode` `numericIntegral`): exact arbitrary-precision integers (including sums past
 * int64 bounds, signed negatives and cancellation-to-zero) round-trip as `bigint` and never silently narrow to int64,
 * while fractions and non-integers are refused.
 */
export const integralNumericRoundTripsArbitraryPrecisionBigintAndRefusesFractions =
	property.exhaust(
		finite((source) => source.draw(element(integralCases))),
		{
			needs: {},
			situations: [
				"zero (empty sum / cancellation)",
				"int64 bounds",
				"beyond int64 positive sum",
				"beyond int64 negative sum",
				"huge arbitrary precision"
			] satisfies ReadonlyArray<Reached<IntegralCase>>,
			check:
				(_, c: Case<IntegralCase>) =>
				([kind, value]) =>
					Effect.sync(() => {
						const text = value.toString()
						assert.equal(wire.numericIntegral(text), value, `wire.numericIntegral(${text})`)
						assert.equal(
							wire.numericIntegral(kit.keyPart.numericIntegral(value)),
							value,
							`kit.keyPart.numericIntegral(${text})`
						)
						const encoded = kit.encode(256, (k) => k.numericIntegral(value, ["seconds"]))
						assert.equal(encoded.tag, "Encoded", `kit.encode(${text})`)
						if (encoded.tag === "Encoded") {
							assert.equal(wire.numericIntegral(encoded.value), value, `encoded(${text})`)
						}
						const copied = kit.copy(
							[[value]],
							(doc) => doc,
							["seconds"],
							256,
							(v, k, p) => [k.numericIntegral(v, p)]
						)
						assert.equal(copied.tag, "Encoded", `kit.copy(${text})`)
						const written = json.of.numericIntegral(value)
						const decoded = json.decode(256, (j) => j.numericIntegral(written, ["seconds"]))
						assert.equal(decoded.tag, "Encoded", `json.decode(${text})`)
						if (decoded.tag === "Encoded") {
							assert.equal(decoded.value, value)
						}
						for (const bad of invalidIntegralTexts) {
							assert.throws(() => wire.numericIntegral(bad), wire.WireUnreadable)
							const badJson = json.decode(256, (j) =>
								j.numericIntegral(jsonNumber(bad), ["seconds"])
							)
							assert.equal(badJson.tag, "InputRefused", `json.decode refuses ${bad}`)
						}
						c.note(kind)
					}),
			oracle: {
				kind: "second-implementation",
				name: "BigInt decimal string serialization and exact equality"
			},
			box: "integral numeric wire, encoder, COPY and JSON codecs across zero, int64 bounds, beyond-int64 positive and negative sums, huge arbitrary precision integers and rejected fractional/non-integer strings",
			kept: [],
			kills: []
		}
	)
