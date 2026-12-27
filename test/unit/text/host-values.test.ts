/**
 * The host values of grizzle's `numeric` and `sha256` types (packages/text/src/decimal.ts and digest.ts).
 *
 * - Property: each kept spelling in `spellings` reads as the Decimal stock PostgreSQL 19.0 (Ubuntu 19.0-2.pgdg26.04+1)
 *   prints for `numeric_in` of it (its display scale as written, less its exponent), and each refused spelling matches
 *   PostgreSQL 19.0's refusal (or `Decimal`'s finite-exact-decimal scope for whitespace/NaN/Infinity).
 * - Property: texts outside `Decimal.fromText`'s exact base-10 decimal grammar (`nonGrammarSpellings`), including
 *   trailing non-digits after an overflowing exponent (`1e1073741824x`, where PostgreSQL 19.0's `set_var_from_str`
 *   exits early with SQLSTATE 22003 before `numeric_in` checks trailing bytes) and PG16 underscores/non-decimal
 *   integers (`1_000`, `0x10`), are refused `decimalSyntax` before any range check.
 * - Property: `Decimal.ofInteger` enforces PostgreSQL 19's 131,072 integer-digit bound by construction.
 * - Property: over generated exact decimal spellings (including leading-zero exponents of 11+ digits, zero mantissas
 *   with huge positive and negative exponents up to and past PG_INT32_MAX / 2 and NUMERIC_DSCALE_MAX, small mantissas
 *   cancelling large positive exponents, large mantissas cancelling negative exponents, dense significant mantissas at
 *   both limits at once, long integer and long fraction parts together, `fromUnits` near 131,072 integer digits,
 *   `compare`/`equals` on long values, and malformed syntax strings), `Decimal.fromText` matches an independent
 *   base-10000 `NumericVar` model translated from PostgreSQL 19.0 `numeric.c` (`set_var_from_str` + `strip_var` +
 *   `make_result_safe` + `get_str_from_var`), `Decimal.compare`/`Decimal.equals` match exact BigInt rational ordering,
 *   and `Decimal.fromUnits` matches exact scaled integers.
 * - Property: a digest's hex reads back as the digest, a digest is the SHA-256 of its message (the FIPS 180-4 "abc"
 *   vector), equal digests in two arrays are equal, and a text or bytes of no digest are refused with their fault.
 *   Oracle: the specification, FIPS 180-4's example and PostgreSQL's `encode(sha256('abc'), 'hex')`.
 * - Property `aGeneratedMessageDigestsToNodeCryptosSha256`: over generated `0..256`-byte messages, `Sha256.ofBytes`
 *   matches Node's `crypto.createHash("sha256")`, round-trips through `toHex`/`fromHex` and `fromBytes` as a fresh
 *   array, distinguishes single-byte mutations, and refuses uppercase hex, wrong hex lengths, non-hex characters, and
 *   wrong byte lengths with their exact faults.
 * - Property: two digests one byte apart, at each of the 32 positions, are two. Oracle: a digest is its 32 bytes.
 */

import { Decimal, type DecimalFault, type DecimalRead } from "@bjornpagen/grizzle-text/decimal"
import { Sha256, type Sha256Fault } from "@bjornpagen/grizzle-text/digest"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import {
	aimed,
	boolean,
	bytes,
	element,
	finite,
	type Gen,
	int,
	oneOf,
	string as genString,
	weighted
} from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Number as Num, Option, String as Str } from "effect"

type Spelling =
	| { readonly text: string; readonly reads: string }
	| { readonly text: string; readonly refused: DecimalFault }

/**
 * Each spelling with numeric_out's text of numeric_in's value, as stock PostgreSQL 19.0 (Ubuntu 19.0-2.pgdg26.04+1)
 * prints it, alongside the original finite-exact-decimal refusals pinned on main (whitespace, NaN, Infinity, malformed
 * syntax, and numericRange past PostgreSQL 19's bounds).
 */
const spellings: ReadonlyArray<Spelling> & { readonly 0: Spelling } = [
	{ text: "1.50", reads: "1.50" },
	{ text: "-0.0", reads: "0.0" },
	{ text: ".5", reads: "0.5" },
	{ text: "5.", reads: "5" },
	{ text: "+007.10", reads: "7.10" },
	{ text: "15e-1", reads: "1.5" },
	{ text: "1.5e1", reads: "15" },
	{ text: "1e-7", reads: "0.0000001" },
	{ text: "-12.3400", reads: "-12.3400" },
	{ text: "0e5", reads: "0" },
	{ text: "1.20E+2", reads: "120" },
	{ text: "00000", reads: "0" },
	{ text: "-000.00100", reads: "-0.00100" },
	{ text: "", refused: "decimalSyntax" },
	{ text: "-", refused: "decimalSyntax" },
	{ text: ".", refused: "decimalSyntax" },
	{ text: "NaN", refused: "decimalSyntax" },
	{ text: "Infinity", refused: "decimalSyntax" },
	{ text: " 1", refused: "decimalSyntax" },
	{ text: "1e", refused: "decimalSyntax" },
	{ text: "1x", refused: "decimalSyntax" },
	{ text: "1e99999999999", refused: "numericRange" },
	{ text: "1e-20000", refused: "numericRange" },
	{ text: "1e131072", refused: "numericRange" },
	{ text: "1e131071", reads: `1${Str.repeat(131071)("0")}` },
	{ text: "1e00000000001", reads: "10" },
	{ text: "1e+00000000001", reads: "10" },
	{ text: "1e-00000000001", reads: "0.1" },
	{ text: "1e00000000000000000000000", reads: "1" },
	{ text: "0e147456", reads: "0" },
	{ text: "-0e147456", reads: "0" },
	{ text: "0.0e147456", reads: "0" },
	{ text: "0e1073741823", reads: "0" },
	{ text: "0e0000000001073741823", reads: "0" },
	{ text: "-0e1073741823", reads: "0" },
	{ text: "0e1073741824", refused: "numericRange" },
	{ text: "0e0000000001073741824", refused: "numericRange" },
	{ text: "-0e1073741824", refused: "numericRange" },
	{ text: "0e-16383", reads: `0.${Str.repeat(16383)("0")}` },
	{ text: "-0e-16383", reads: `0.${Str.repeat(16383)("0")}` },
	{ text: "0e-16384", refused: "numericRange" },
	{ text: `0.${Str.repeat(16384)("0")}e1`, reads: `0.${Str.repeat(16383)("0")}` },
	{ text: `0.${Str.repeat(16384)("0")}`, refused: "numericRange" },
	{ text: `0.${Str.repeat(20000)("0")}1e20000`, reads: "0.1" },
	{ text: `0.${Str.repeat(20000)("0")}1e20001`, reads: "1" },
	{ text: `0.${Str.repeat(20000)("0")}1e3618`, reads: `0.${Str.repeat(16382)("0")}1` },
	{ text: `0.${Str.repeat(20000)("0")}1e3617`, refused: "numericRange" },
	{ text: `0.${Str.repeat(16384)("0")}1e147456`, reads: `1${Str.repeat(131071)("0")}` },
	{ text: `0.${Str.repeat(16384)("0")}1e147457`, refused: "numericRange" },
	{ text: `1${Str.repeat(131072)("0")}e-1`, reads: `1${Str.repeat(131071)("0")}.0` },
	{
		text: `1${Str.repeat(147454)("0")}e-16383`,
		reads: `1${Str.repeat(131071)("0")}.${Str.repeat(16383)("0")}`
	},
	{ text: `1${Str.repeat(147455)("0")}e-16383`, refused: "numericRange" },
	{ text: `1${Str.repeat(147455)("0")}e-16384`, refused: "numericRange" },
	{ text: "1e-16383", reads: `0.${Str.repeat(16382)("0")}1` },
	{ text: "1e-16384", refused: "numericRange" },
	{ text: "1.0e-16382", reads: `0.${Str.repeat(16381)("0")}10` },
	{ text: "1.0e-16383", refused: "numericRange" },
	{ text: "0.1e131072", reads: `1${Str.repeat(131071)("0")}` },
	{ text: "0.1e131073", refused: "numericRange" },
	{ text: "10e131070", reads: `1${Str.repeat(131071)("0")}` },
	{ text: "10e131071", refused: "numericRange" },
	{ text: "00001e131071", reads: `1${Str.repeat(131071)("0")}` },
	{ text: "00001e131072", refused: "numericRange" },
	{ text: "1e+", refused: "decimalSyntax" },
	{ text: "1e-", refused: "decimalSyntax" }
]

/** A read's outcome as a text: the Decimal's, or its fault named. */
const outcome = (r: DecimalRead): string => (r.tag === "Read" ? r.value : `refused ${r.fault}`)

const read = (text: string): Decimal => {
	const r = Decimal.fromText(text)
	return r.tag === "Read" ? r.value : assert.fail(`${text} reads`)
}

export const aDecimalIsNumericOutOfNumericInOfItsSpelling = property.exhaust(
	finite((source) => source.draw(element(spellings))),
	{
		needs: {},
		situations: [],
		check: () => (s: Spelling) =>
			Effect.sync(() => {
				const r = Decimal.fromText(s.text)
				if ("reads" in s) {
					assert.equal(outcome(r), s.reads, `${s.text} reads as numeric_out prints it`)
				} else {
					assert.equal(outcome(r), `refused ${s.refused}`, `${s.text} is refused`)
				}
				assert.ok(Decimal.equals(read("1.50"), read("1.5")), "1.50 and 1.5 are one value")
				assert.equal(Decimal.compare(read("-2"), read("-10")), 1, "-2 is greater than -10")
				assert.equal(Decimal.compare(read("0.09"), read("0.1")), -1, "0.09 is less than 0.1")
				assert.equal(outcome(Decimal.fromUnits(150n, 2)), "1.50", "150 hundredths")
				assert.equal(outcome(Decimal.fromUnits(-5n, 3)), "-0.005", "-5 thousandths")
				assert.equal(outcome(Decimal.ofInteger(-42n)), "-42", "an integer at display scale 0")
			}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL 19.0's numeric_in and numeric_out, each text observed on stock 19.0"
		},
		box: "every exact decimal spelling: sign, fraction, exponent, leading zeros, zero mantissas with huge exponents, cancelling mantissa and exponent, and each refused text",
		kept: [],
		kills: [
			{
				file: "packages/text/src/decimal.ts",
				original: "Math.max(0, fraction.length - exponent)",
				replacement: "fraction.length",
				why: "An exponent leaves the display scale as written: 15e-1 reads as 15.0."
			},
			{
				file: "packages/text/src/decimal.ts",
				original:
					'\t\treturn { tag: "Read", value: minted(scale > 0 ? `0.${"0".repeat(scale)}` : "0") }',
				replacement:
					'\t\treturn { tag: "Read", value: minted(negative ? (scale > 0 ? `-0.${"0".repeat(scale)}` : "-0") : scale > 0 ? `0.${"0".repeat(scale)}` : "0") }',
				why: "A negative zero is kept: -0.0 reads as -0.0, which PostgreSQL never prints."
			},
			{
				file: "packages/text/src/decimal.ts",
				original: 'minted(scale > 0 ? `0.${"0".repeat(scale)}` : "0")',
				replacement: 'minted("0")',
				why: "A zero's display scale is dropped: -0.0 and 0e-16383 read as 0."
			},
			{
				file: "packages/text/src/decimal.ts",
				original: "const maxExponent = 1_073_741_823",
				replacement: "const maxExponent = 147_455",
				why: "Exponents above 147455 are refused before inspecting the mantissa: 0e147456 and 0.<16384 zeros>1e147456 fail."
			},
			{
				file: "packages/text/src/decimal.ts",
				original: "if (magnitude > maxExponent) {",
				replacement: "if (magnitude >= maxExponent) {",
				why: "An off-by-one on PG_INT32_MAX / 2 refuses 0e1073741823."
			},
			{
				file: "packages/text/src/decimal.ts",
				original: '\t\tif (magnitude > maxExponent) {\n\t\t\treturn refused("numericRange")\n\t\t}',
				replacement:
					'\t\tif (magnitude > maxExponent * 10) {\n\t\t\treturn refused("numericRange")\n\t\t}',
				why: "Exponents past PG_INT32_MAX / 2 are accepted on zero mantissas: 0e1073741824 reads as 0 instead of numericRange."
			},
			{
				file: "packages/text/src/decimal.ts",
				original: '\t\tif (end === expStart) {\n\t\t\treturn refused("decimalSyntax")\n\t\t}',
				replacement:
					'\t\tif (end === expStart || end - expStart > 10) {\n\t\t\treturn refused(end === expStart ? "decimalSyntax" : "numericRange")\n\t\t}',
				why: "An exponent with more than 10 digits is refused even with leading zeros: 1e00000000001 fails."
			},
			{
				file: "packages/text/src/decimal.ts",
				original: "if (scale > maxFractionDigits || (!zero && sigPoint > maxIntegerDigits)) {",
				replacement: "if (scale > maxFractionDigits || sigPoint > maxIntegerDigits) {",
				why: "Integer-digit bounds are applied to zero mantissas: 0e147456 is refused numericRange."
			},
			{
				file: "packages/text/src/decimal.ts",
				original: "const sigPoint = point - first",
				replacement: "const sigPoint = point",
				why: "Leading zeros in the mantissa are counted against maxIntegerDigits: 0.1e131072 and 00001e131071 fail."
			},
			{
				file: "packages/text/src/decimal.ts",
				original: "if (scale > maxFractionDigits || (!zero && sigPoint > maxIntegerDigits)) {",
				replacement: "if (scale >= maxFractionDigits || (!zero && sigPoint > maxIntegerDigits)) {",
				why: "An off-by-one on NUMERIC_DSCALE_MAX refuses 1e-16383 and 0e-16383."
			},
			{
				file: "packages/text/src/decimal.ts",
				original: "if (scale > maxFractionDigits || (!zero && sigPoint > maxIntegerDigits)) {",
				replacement: "if (scale > maxFractionDigits || (!zero && sigPoint >= maxIntegerDigits)) {",
				why: "An off-by-one on maxIntegerDigits refuses 1e131071."
			},
			{
				file: "packages/text/src/decimal.ts",
				original: "\t\t\t: sigPoint > 0",
				replacement: "\t\t\t: sigPoint >= 0",
				why: "A zero-integer fraction with sigPoint === 0 omits its leading 0: .5 fails minted."
			},
			{
				file: "packages/text/src/decimal.ts",
				original: '\treturn { tag: "Read", value: minted(negative ? `-${text}` : text) }',
				replacement: '\treturn { tag: "Read", value: minted(text) }',
				why: "Negative nonzero numbers drop their sign: -12.3400 reads as 12.3400."
			}
		]
	}
)

interface NonGrammarCase {
	readonly text: string
	readonly whyPgDiffers: string
}

/**
 * Texts outside `Decimal.fromText`'s exact base-10 decimal grammar (`[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?`) where
 * PostgreSQL 19.0 `numeric_in` does not answer 22P02: `set_var_from_str` exits early with 22003 on an overflowing
 * exponent before `numeric_in` inspects trailing junk, and PostgreSQL 16+ accepts underscores and non-decimal prefixes.
 * `Decimal.fromText` enforces the full grammar before any range check so every non-grammar input is `decimalSyntax`.
 */
const nonGrammarSpellings: ReadonlyArray<NonGrammarCase> & { readonly 0: NonGrammarCase } = [
	{
		text: "1e1073741824x",
		whyPgDiffers: "PG 19.0 exits set_var_from_str with 22003 before seeing trailing 'x'"
	},
	{
		text: "1e99999999999x",
		whyPgDiffers: "PG 19.0 exits set_var_from_str with 22003 before seeing trailing 'x'"
	},
	{
		text: "1e1073741824e1",
		whyPgDiffers: "PG 19.0 exits set_var_from_str with 22003 before seeing second exponent 'e1'"
	},
	{
		text: "1e1073741824 ",
		whyPgDiffers: "PG 19.0 ignores trailing whitespace and exits with 22003"
	},
	{
		text: "1_000",
		whyPgDiffers: "PG 16+ numeric_in accepts digit-separator underscores; Decimal is plain base-10"
	},
	{
		text: "0x10",
		whyPgDiffers: "PG 16+ numeric_in accepts hex integer literals; Decimal is plain base-10"
	}
]

/**
 * Texts outside `Decimal`'s exact base-10 grammar are refused `decimalSyntax` before range checks, even where
 * PostgreSQL 19.0's `set_var_from_str` exits early with 22003 or accepts PG16 non-decimal/underscore extensions.
 */
export const nonGrammarTextsAreRefusedDecimalSyntaxBeforeRangeChecks = property.exhaust(
	finite((source) => source.draw(element(nonGrammarSpellings))),
	{
		needs: {},
		situations: [],
		check: () => (c: NonGrammarCase) =>
			Effect.sync(() => {
				assert.equal(
					outcome(Decimal.fromText(c.text)),
					"refused decimalSyntax",
					`${c.text}: ${c.whyPgDiffers}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "Decimal.fromText exact base-10 decimal grammar checked before range bounds"
		},
		box: "trailing junk after overflowing exponents and PG16 underscore/hex forms",
		kept: [],
		kills: [
			{
				file: "packages/text/src/decimal.ts",
				original:
					'\tif (end !== text.length) {\n\t\treturn refused("decimalSyntax")\n\t}\n\tlet magnitude = 0\n\tfor (let i = expStart; i < end; i++) {\n\t\tmagnitude = magnitude * 10 + (text.charCodeAt(i) - 0x30)\n\t\tif (magnitude > maxExponent) {\n\t\t\treturn refused("numericRange")\n\t\t}\n\t}',
				replacement:
					'\tlet magnitude = 0\n\tfor (let i = expStart; i < end; i++) {\n\t\tmagnitude = magnitude * 10 + (text.charCodeAt(i) - 0x30)\n\t\tif (magnitude > maxExponent) {\n\t\t\treturn refused("numericRange")\n\t\t}\n\t}\n\tif (end !== text.length) {\n\t\treturn refused("decimalSyntax")\n\t}',
				why: "Trailing non-digits after an overflowing exponent are refused numericRange instead of decimalSyntax: 1e1073741824x fails."
			}
		]
	}
)

type IntegerBoundary =
	| { readonly label: string; readonly value: bigint; readonly reads: string }
	| { readonly label: string; readonly value: bigint; readonly refused: DecimalFault }

const tenTo131071 = 10n ** 131_071n
const tenTo131072 = tenTo131071 * 10n

/** Integers at and past PostgreSQL 19.0's 131,072 integer-digit limit (NUMERIC_WEIGHT_MAX = 32767). */
const integerBoundaries: ReadonlyArray<IntegerBoundary> & { readonly 0: IntegerBoundary } = [
	{ label: "0n", value: 0n, reads: "0" },
	{ label: "-42n", value: -42n, reads: "-42" },
	{ label: "10^131071", value: tenTo131071, reads: `1${Str.repeat(131_071)("0")}` },
	{ label: "-10^131071", value: -tenTo131071, reads: `-1${Str.repeat(131_071)("0")}` },
	{ label: "10^131072 - 1", value: tenTo131072 - 1n, reads: Str.repeat(131_072)("9") },
	{ label: "-(10^131072 - 1)", value: -(tenTo131072 - 1n), reads: `-${Str.repeat(131_072)("9")}` },
	{ label: "10^131072", value: tenTo131072, refused: "numericRange" },
	{ label: "-10^131072", value: -tenTo131072, refused: "numericRange" }
]

/**
 * `Decimal.ofInteger` enforces PostgreSQL 19's 131,072 integer-digit bound by construction and returns a `DecimalRead`,
 * never minting an out-of-range branded `Decimal`.
 */
export const ofIntegerChecksNumericBoundsAndNeverMintsPastPostgresLimit = property.exhaust(
	finite((source) => source.draw(element(integerBoundaries))),
	{
		needs: {},
		situations: [],
		check: () => (c: IntegerBoundary) =>
			Effect.sync(() => {
				const r = Decimal.ofInteger(c.value)
				if ("reads" in c) {
					assert.equal(r.tag, "Read", `${c.label} reads`)
					assert.equal(outcome(r), c.reads, `${c.label} prints as PostgreSQL numeric_out`)
				} else {
					assert.deepEqual(
						r,
						{ tag: "Refused", fault: c.refused },
						`${c.label} is refused ${c.refused}`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL 19.0 numeric.c NUMERIC_WEIGHT_MAX (int16 weight <= 32767, at most 131,072 integer digits)"
		},
		box: "zero, negative, and positive/negative integers at 10^131071, 10^131072 - 1, and 10^131072",
		kept: [],
		kills: [
			{
				file: "packages/text/src/decimal.ts",
				original: "const ofInteger = (value: bigint): DecimalRead => fromUnits(value, 0)",
				replacement:
					'const ofInteger = (value: bigint): DecimalRead => ({ tag: "Read", value: minted(value.toString()) })',
				why: "ofInteger skips the bound refusal on 10^131072 instead of returning Refused numericRange."
			},
			{
				file: "packages/text/src/decimal.ts",
				original: "const ofInteger = (value: bigint): DecimalRead => fromUnits(value, 0)",
				replacement: "const ofInteger = (value: bigint): DecimalRead => fromUnits(value, 1)",
				why: "ofInteger writes at display scale 1 instead of 0: -42n reads as -4.2."
			}
		]
	}
)

/** PostgreSQL 19.0 numeric.c constants for the independent base-10000 NumericVar model. */
const pgDecDigits = 4
const pgDscaleMask = 0x3fff
const pgExponentMax = 1_073_741_823

type DecimalSituation =
	| "leading-zero exponent (11+ digits) admitted"
	| "zero mantissa with exponent past 147455 admitted"
	| "zero mantissa with exponent past PG_INT32_MAX/2 refused"
	| "zero mantissa with negative exponent near dscale limit"
	| "small mantissa cancelling large positive exponent"
	| "large mantissa cancelling negative exponent"
	| "dense significant digits at both limits"
	| "long integer and long fraction together"
	| "fromUnits near 131072 integer-digit limit"
	| "compare/equals on long values"
	| "weight boundary admitted"
	| "weight overflow refused"
	| "dscale boundary admitted"
	| "dscale overflow refused"
	| "syntax refused"

type Sign = "" | "+" | "-"

interface GeneratedSpelling {
	readonly text: string
	readonly kind:
		| "zero-exp"
		| "small-cancel"
		| "large-cancel"
		| "leading-zero-exp"
		| "dense-both-limits"
		| "long-both"
		| "ordinary"
		| "syntax"
}

interface ComparePair {
	readonly a: string
	readonly b: string
	readonly isLong: boolean
}

interface GeneratedCase {
	readonly spelling: GeneratedSpelling
	readonly pair: ComparePair
	readonly units: bigint
	readonly unitScale: number
	readonly unitsNearLimit: boolean
}

const signGen: Gen<Sign> = element(["", "+", "-"] as const)
const expMarkerGen: Gen<"e" | "E"> = element(["e", "E"] as const)
const digitCharGen: Gen<string> = (s) => String(s.draw(int(0, 9)))
const nonZeroDigitGen: Gen<string> = (s) => String(s.draw(int(1, 9)))

const nonZeroDigitsGen =
	(maxTail: number): Gen<string> =>
	(s) =>
		`${s.draw(nonZeroDigitGen)}${s.draw(genString(digitCharGen, { min: 0, max: maxTail }))}`

/** A dense `len`-digit run (leading and trailing digits nonzero) tiled from a drawn multi-digit seed block. */
const denseDigitsGen =
	(len: number): Gen<string> =>
	(s) => {
		if (len <= 0) {
			return ""
		}
		if (len === 1) {
			return s.draw(nonZeroDigitGen)
		}
		const head = s.draw(nonZeroDigitGen)
		const tail = s.draw(nonZeroDigitGen)
		const middleLen = len - 2
		if (middleLen === 0) {
			return `${head}${tail}`
		}
		const block = s.draw(genString(digitCharGen, { min: 13, max: 23 }))
		const repeats = Math.ceil(middleLen / block.length)
		const middle = Str.slice(0, middleLen)(Str.repeat(repeats)(block))
		return `${head}${middle}${tail}`
	}

/** A zero mantissa in any exact decimal spelling: 0, 000, 0., .0, 0.000, up to past dscale max. */
const zeroMantissaGen: Gen<{
	readonly intPart: string
	readonly hasDot: boolean
	readonly fracPart: string
}> = weighted([
	[
		3,
		(s) => ({
			intPart: Str.repeat(s.draw(int(1, 6)))("0"),
			hasDot: s.draw(boolean),
			fracPart: ""
		})
	],
	[
		3,
		(s) => ({
			intPart: s.draw(boolean) ? Str.repeat(s.draw(int(1, 4)))("0") : "",
			hasDot: true,
			fracPart: Str.repeat(s.draw(int(1, 6)))("0")
		})
	],
	[
		1,
		(s) => ({
			intPart: "0",
			hasDot: true,
			fracPart: Str.repeat(s.draw(int(16_380, 16_388)))("0")
		})
	]
])

/** An exponent magnitude spanning small values, 16383, 131072, 147455, PG_INT32_MAX/2, and huge multi-digit runs. */
const expMagnitudeGen: Gen<string> = weighted([
	[3, (s) => String(s.draw(int(0, 30)))],
	[2, (s) => String(s.draw(int(16_380, 16_388)))],
	[2, (s) => String(s.draw(int(131_068, 131_076)))],
	[2, (s) => String(s.draw(int(147_452, 147_462)))],
	[2, (s) => String(s.draw(int(147_456, 1_073_741_823)))],
	[2, (s) => String(s.draw(int(1_073_741_821, 1_073_741_826)))],
	[
		2,
		(s) =>
			`${s.draw(int(1_073_741_824, 2_147_483_647))}${s.draw(genString(digitCharGen, { min: 0, max: 6 }))}`
	]
])

const formatExp = (
	marker: "e" | "E",
	expSign: Sign,
	leadZeros: number,
	magnitude: string
): string => `${marker}${expSign}${Str.repeat(leadZeros)("0")}${magnitude}`

const spellingGen: Gen<GeneratedSpelling> = weighted([
	[
		4,
		(s): GeneratedSpelling => {
			const sign = s.draw(signGen)
			const m = s.draw(zeroMantissaGen)
			const marker = s.draw(expMarkerGen)
			const expSign = s.draw(signGen)
			const leadZeros = s.draw(
				weighted([
					[2, () => 0],
					[3, (t) => t.draw(int(1, 16))]
				])
			)
			const mag = s.draw(expMagnitudeGen)
			return {
				kind: "zero-exp",
				text: `${sign}${m.intPart}${m.hasDot ? "." : ""}${m.fracPart}${formatExp(marker, expSign, leadZeros, mag)}`
			}
		}
	],
	[
		4,
		(s): GeneratedSpelling => {
			const sign = s.draw(signGen)
			const intPart = s.draw(boolean)
				? `${Str.repeat(s.draw(int(0, 4)))("0")}${s.draw(nonZeroDigitsGen(4))}`
				: ""
			const hasDot = intPart === "" || s.draw(boolean)
			const fracPart = hasDot
				? s.draw(genString(digitCharGen, { min: intPart === "" ? 1 : 0, max: 5 }))
				: ""
			const marker = s.draw(expMarkerGen)
			const expSign = s.draw(signGen)
			const leadZeros = s.draw(int(10, 20))
			const mag = s.draw(
				weighted([
					[4, (t) => String(t.draw(int(0, 20)))],
					[2, (t) => String(t.draw(int(16_380, 16_386)))],
					[2, (t) => String(t.draw(int(131_069, 131_075)))],
					[1, (t) => String(t.draw(int(1_073_741_822, 1_073_741_825)))]
				])
			)
			return {
				kind: "leading-zero-exp",
				text: `${sign}${intPart}${hasDot ? "." : ""}${fracPart}${formatExp(marker, expSign, leadZeros, mag)}`
			}
		}
	],
	[
		3,
		(s): GeneratedSpelling => {
			const sign = s.draw(signGen)
			const fracZeros = s.draw(int(16_382, 20_005))
			const tail = s.draw(nonZeroDigitsGen(2))
			const fracLen = fracZeros + tail.length
			const target = s.draw(
				weighted([
					[2, (t) => fracLen - 16_383 + t.draw(int(-2, 2))],
					[2, (t) => fracLen + t.draw(int(-2, 2))],
					[2, (t) => fracZeros + 131_072 + t.draw(int(-2, 2))]
				])
			)
			const expSign: Sign = target < 0 ? "-" : s.draw(element(["", "+"] as const))
			const leadZeros = s.draw(
				weighted([
					[2, () => 0],
					[2, (t) => t.draw(int(1, 14))]
				])
			)
			return {
				kind: "small-cancel",
				text: `${sign}0.${Str.repeat(fracZeros)("0")}${tail}${formatExp(s.draw(expMarkerGen), expSign, leadZeros, String(Math.abs(target)))}`
			}
		}
	],
	[
		3,
		(s): GeneratedSpelling => {
			const sign = s.draw(signGen)
			const intZeros = s.draw(int(131_071, 147_456))
			const lead = s.draw(nonZeroDigitGen)
			const intLen = 1 + intZeros
			const negExp = s.draw(
				weighted([
					[2, (t) => intLen - 131_072 + t.draw(int(-2, 2))],
					[2, (t) => 16_383 + t.draw(int(-2, 2))]
				])
			)
			const clamped = Math.max(0, negExp)
			const leadZeros = s.draw(
				weighted([
					[2, () => 0],
					[2, (t) => t.draw(int(1, 14))]
				])
			)
			return {
				kind: "large-cancel",
				text: `${sign}${lead}${Str.repeat(intZeros)("0")}${formatExp(s.draw(expMarkerGen), "-", leadZeros, String(clamped))}`
			}
		}
	],
	[
		3,
		(s): GeneratedSpelling => {
			const sign = s.draw(signGen)
			const intLen = s.draw(int(131_069, 131_074))
			const fracLen = s.draw(int(16_381, 16_385))
			const intPart = s.draw(denseDigitsGen(intLen))
			const fracPart = s.draw(denseDigitsGen(fracLen))
			const hasExp = s.draw(boolean)
			const expPart = hasExp
				? formatExp(
						s.draw(expMarkerGen),
						s.draw(signGen),
						s.draw(int(0, 12)),
						String(s.draw(int(0, 3)))
					)
				: ""
			return {
				kind: "dense-both-limits",
				text: `${sign}${intPart}.${fracPart}${expPart}`
			}
		}
	],
	[
		3,
		(s): GeneratedSpelling => {
			const sign = s.draw(signGen)
			const intLen = s.draw(int(2_000, 30_000))
			const fracLen = s.draw(int(2_000, 16_386))
			const intPart = s.draw(denseDigitsGen(intLen))
			const fracPart = s.draw(denseDigitsGen(fracLen))
			const expMag = s.draw(
				weighted([
					[2, (t) => t.draw(int(0, 10))],
					[2, (t) => Math.max(0, fracLen - 16_383 + t.draw(int(-2, 2)))]
				])
			)
			const expPart = s.draw(boolean)
				? formatExp(s.draw(expMarkerGen), s.draw(signGen), s.draw(int(0, 12)), String(expMag))
				: ""
			return {
				kind: "long-both",
				text: `${sign}${intPart}.${fracPart}${expPart}`
			}
		}
	],
	[
		4,
		(s): GeneratedSpelling => {
			const sign = s.draw(signGen)
			const intLead = Str.repeat(s.draw(int(0, 4)))("0")
			const hasInt = s.draw(boolean)
			const intCore = hasInt ? (s.draw(boolean) ? s.draw(nonZeroDigitsGen(5)) : "0") : ""
			const intPart = `${intLead}${intCore}`
			const hasDot = intPart === "" || s.draw(boolean)
			const fracPart = hasDot
				? s.draw(genString(digitCharGen, { min: intPart === "" ? 1 : 0, max: 6 }))
				: ""
			const hasExp = s.draw(boolean)
			const expPart = hasExp
				? formatExp(
						s.draw(expMarkerGen),
						s.draw(signGen),
						s.draw(
							weighted([
								[3, () => 0],
								[2, (t) => t.draw(int(1, 14))]
							])
						),
						s.draw(expMagnitudeGen)
					)
				: ""
			return {
				kind: "ordinary",
				text: `${sign}${intPart}${hasDot ? "." : ""}${fracPart}${expPart}`
			}
		}
	],
	[
		3,
		(s): GeneratedSpelling => {
			const text = s.draw(
				weighted([
					[1, () => ""],
					[1, (t) => t.draw(element(["+", "-", ".", "+.", "-.", "..1", "1..2", "1.2.3"] as const))],
					[
						1,
						(t) =>
							`${t.draw(nonZeroDigitsGen(2))}${t.draw(element(["e", "E", "e+", "e-", "E+", "E-"] as const))}`
					],
					[
						1,
						(t) => `${t.draw(element([" ", "\t", "\n"] as const))}${t.draw(nonZeroDigitsGen(2))}`
					],
					[
						1,
						(t) =>
							`${t.draw(nonZeroDigitsGen(2))}${t.draw(element([" ", "x", "e1x", "e1073741824x", "e99999999999e1"] as const))}`
					],
					[
						1,
						(t) =>
							t.draw(
								element([
									"NaN",
									"Infinity",
									"-Infinity",
									"inf",
									"1_000",
									"0x10",
									"++1",
									"--1",
									"1e+-1"
								] as const)
							)
					]
				])
			)
			return { kind: "syntax", text }
		}
	]
])

const smallDecimalGen: Gen<string> = (s) => {
	const sign = s.draw(signGen)
	const leadZeros = Str.repeat(s.draw(int(0, 3)))("0")
	const intPart = s.draw(boolean)
		? `${leadZeros}${s.draw(genString(digitCharGen, { min: 1, max: 6 }))}`
		: ""
	const hasDot = intPart === "" || s.draw(boolean)
	const fracPart = hasDot
		? s.draw(genString(digitCharGen, { min: intPart === "" ? 1 : 0, max: 6 }))
		: ""
	const hasExp = s.draw(boolean)
	const expPart = hasExp
		? formatExp(
				s.draw(expMarkerGen),
				s.draw(signGen),
				s.draw(int(0, 12)),
				String(s.draw(int(0, 8)))
			)
		: ""
	return `${sign}${intPart}${hasDot ? "." : ""}${fracPart}${expPart}`
}

const mutateLateDigit = (digits: string, delta: number): string => {
	const at = Math.max(0, digits.length - 1 - delta)
	const next = Option.match(Str.charCodeAt(at)(digits), {
		onNone: () => "0",
		onSome: (code) => (code === 0x39 ? "0" : String(code - 0x30 + 1))
	})
	return `${Str.slice(0, at)(digits)}${next}${Str.slice(at + 1)(digits)}`
}

const comparePairGen: Gen<ComparePair> = weighted([
	[
		4,
		(s): ComparePair => ({ a: s.draw(smallDecimalGen), b: s.draw(smallDecimalGen), isLong: false })
	],
	[
		2,
		(s): ComparePair => {
			const sign = s.draw(boolean) ? "-" : ""
			const intLen = s.draw(
				weighted([
					[2, (t) => t.draw(int(5_000, 20_000))],
					[1, (t) => t.draw(int(131_068, 131_072))]
				])
			)
			const fracLen = s.draw(
				weighted([
					[2, (t) => t.draw(int(1_000, 6_000))],
					[1, (t) => t.draw(int(16_378, 16_382))]
				])
			)
			const baseInt = s.draw(denseDigitsGen(intLen))
			const baseFrac = s.draw(denseDigitsGen(fracLen))
			const variant = s.draw(int(0, 3))
			if (variant === 0) {
				const extraZeros = Str.repeat(Math.min(16_383 - fracLen, s.draw(int(1, 4))))("0")
				return {
					a: `${sign}${baseInt}.${baseFrac}`,
					b: `${sign}${baseInt}.${baseFrac}${extraZeros}`,
					isLong: true
				}
			}
			if (variant === 1) {
				const altFrac = mutateLateDigit(baseFrac, s.draw(int(0, 8)))
				return {
					a: `${sign}${baseInt}.${baseFrac}`,
					b: `${sign}${baseInt}.${altFrac}`,
					isLong: true
				}
			}
			if (variant === 2) {
				const altInt = mutateLateDigit(baseInt, s.draw(int(0, 8)))
				return {
					a: `${sign}${baseInt}.${baseFrac}`,
					b: `${sign}${altInt}.${baseFrac}`,
					isLong: true
				}
			}
			const otherSign = sign === "-" ? "" : "-"
			return {
				a: `${sign}${baseInt}.${baseFrac}`,
				b: `${otherSign}${baseInt}.${baseFrac}`,
				isLong: true
			}
		}
	]
])

const generatedCaseGen: Gen<GeneratedCase> = (s) => {
	const unitsNearLimit = s.draw(
		weighted([
			[4, () => false],
			[2, () => true]
		])
	)
	const unitMag = unitsNearLimit
		? BigInt(s.draw(denseDigitsGen(s.draw(int(131_070, 131_074)))))
		: BigInt(s.draw(int(0, 1_000_000)))
	const units = s.draw(boolean) ? -unitMag : unitMag
	const unitScale = unitsNearLimit
		? s.draw(
				weighted([
					[3, (t) => t.draw(int(0, 4))],
					[1, (t) => t.draw(int(16_382, 16_385))]
				])
			)
		: s.draw(
				weighted([
					[4, (t) => t.draw(int(0, 12))],
					[1, (t) => t.draw(int(-2, -1))],
					[1, (t) => t.draw(int(16_382, 16_385))]
				])
			)
	return {
		spelling: s.draw(spellingGen),
		pair: s.draw(comparePairGen),
		units,
		unitScale,
		unitsNearLimit
	}
}

/** An independent oracle's outcome: either the canonical printed text or its fault. */
type OracleRead =
	| { readonly tag: "Read"; readonly value: string }
	| { readonly tag: "Refused"; readonly fault: DecimalFault }

const oracleOutcome = (r: OracleRead): string => (r.tag === "Read" ? r.value : `refused ${r.fault}`)

const charAt = (text: string, at: number): number | undefined =>
	Option.getOrUndefined(Str.charCodeAt(at)(text))

const isAscDigitAt = (text: string, at: number): boolean => {
	const c = charAt(text, at)
	return c !== undefined && Num.between({ minimum: 0x30, maximum: 0x39 })(c)
}

const indexOfExponent = (text: string): Option.Option<number> =>
	Option.orElse(Str.indexOf("e")(text), () => Str.indexOf("E")(text))

const nbaseGroup4 = (dig: number): string => {
	const d1 = Math.trunc(dig / 1000)
	const r1 = dig - d1 * 1000
	const d2 = Math.trunc(r1 / 100)
	const r2 = r1 - d2 * 100
	const d3 = Math.trunc(r2 / 10)
	const d4 = r2 - d3 * 10
	return String.fromCharCode(0x30 + d1, 0x30 + d2, 0x30 + d3, 0x30 + d4)
}

/**
 * Independent base-10000 `NumericVar` model translated directly from PostgreSQL 19.0 `numeric.c` (`numeric_in` sign
 * handling, `set_var_from_str` `decdigits` padding, `dweight`/`dscale`, exponent loop capped at `PG_INT32_MAX / 2`,
 * base-10000 `digits[]` packing via `weight`/`offset`/`ndigits`, `strip_var`, `make_result_safe` int16 weight and
 * `NUMERIC_DSCALE_MASK` checks, and `get_str_from_var` base-10000 digit-group printing). Exact base-10 grammar is
 * checked before range bounds per `Decimal.fromText`'s specification.
 */
const pgNumericOracle = (text: string): OracleRead => {
	let at = 0
	let sign = 1
	if (charAt(text, at) === 0x2d) {
		sign = -1
		at++
	} else if (charAt(text, at) === 0x2b) {
		at++
	}
	const intStart = at
	while (isAscDigitAt(text, at)) {
		at++
	}
	const intEnd = at
	let fracStart = at
	let fracEnd = at
	if (charAt(text, at) === 0x2e) {
		at++
		fracStart = at
		while (isAscDigitAt(text, at)) {
			at++
		}
		fracEnd = at
	}
	const intLen = intEnd - intStart
	const fracLen = fracEnd - fracStart
	if (intLen === 0 && fracLen === 0) {
		return { tag: "Refused", fault: "decimalSyntax" }
	}
	let expNeg = false
	let expStart = at
	let expEnd = at
	if (charAt(text, at) === 0x65 || charAt(text, at) === 0x45) {
		at++
		if (charAt(text, at) === 0x2d) {
			expNeg = true
			at++
		} else if (charAt(text, at) === 0x2b) {
			at++
		}
		expStart = at
		while (isAscDigitAt(text, at)) {
			at++
		}
		expEnd = at
		if (expEnd === expStart) {
			return { tag: "Refused", fault: "decimalSyntax" }
		}
	}
	if (at !== text.length) {
		return { tag: "Refused", fault: "decimalSyntax" }
	}

	const decDigitsBuf = new Uint8Array(intLen + fracLen + pgDecDigits * 2)
	let bufIdx = pgDecDigits
	let dweight = -1
	let dscale = 0
	for (let i = intStart; i < intEnd; i++) {
		decDigitsBuf[bufIdx++] = (charAt(text, i) ?? 0x30) - 0x30
		dweight++
	}
	for (let i = fracStart; i < fracEnd; i++) {
		decDigitsBuf[bufIdx++] = (charAt(text, i) ?? 0x30) - 0x30
		dscale++
	}
	const ddigits = bufIdx - pgDecDigits

	if (expEnd > expStart) {
		let expMag = 0
		for (let i = expStart; i < expEnd; i++) {
			expMag = expMag * 10 + ((charAt(text, i) ?? 0x30) - 0x30)
			if (expMag > pgExponentMax) {
				return { tag: "Refused", fault: "numericRange" }
			}
		}
		const expVal = expNeg ? -expMag : expMag
		dweight += expVal
		dscale -= expVal
		if (dscale < 0) {
			dscale = 0
		}
	}

	let weight =
		dweight >= 0
			? Math.trunc((dweight + 1 + pgDecDigits - 1) / pgDecDigits) - 1
			: -(Math.trunc((-dweight - 1) / pgDecDigits) + 1)
	const offset = (weight + 1) * pgDecDigits - (dweight + 1)
	const ndigits = Math.trunc((ddigits + offset + pgDecDigits - 1) / pgDecDigits)
	const digits = new Int16Array(ndigits)
	let decPos = pgDecDigits - offset
	for (let k = 0; k < ndigits; k++) {
		const d0 = decDigitsBuf[decPos] ?? 0
		const d1 = decDigitsBuf[decPos + 1] ?? 0
		const d2 = decDigitsBuf[decPos + 2] ?? 0
		const d3 = decDigitsBuf[decPos + 3] ?? 0
		digits[k] = ((d0 * 10 + d1) * 10 + d2) * 10 + d3
		decPos += pgDecDigits
	}

	let start = 0
	let n = ndigits
	while (n > 0 && digits[start] === 0) {
		start++
		weight--
		n--
	}
	while (n > 0 && digits[start + n - 1] === 0) {
		n--
	}
	if (n === 0) {
		weight = 0
		sign = 1
	}

	const storedWeight = (weight << 16) >> 16
	const storedDscale = dscale & pgDscaleMask
	if (storedWeight !== weight || storedDscale !== dscale) {
		return { tag: "Refused", fault: "numericRange" }
	}

	const chunks: Array<string> = []
	if (sign < 0) {
		chunks.push("-")
	}
	let d = 0
	if (weight < 0) {
		d = weight + 1
		chunks.push("0")
	} else {
		for (d = 0; d <= weight; d++) {
			const dig = d < n ? (digits[start + d] ?? 0) : 0
			chunks.push(d === 0 ? String(dig) : nbaseGroup4(dig))
		}
	}
	if (dscale > 0) {
		chunks.push(".")
		const fracChunks: Array<string> = []
		for (let printed = 0; printed < dscale; d++, printed += pgDecDigits) {
			const dig = d >= 0 && d < n ? (digits[start + d] ?? 0) : 0
			fracChunks.push(nbaseGroup4(dig))
		}
		chunks.push(Str.slice(0, dscale)(Arr.join(fracChunks, "")))
	}
	return { tag: "Read", value: Arr.join(chunks, "") }
}

/** Exact rational (numerator, scale) for BigInt comparison of canonical Decimals. */
const rationalOf = (d: Decimal): { readonly num: bigint; readonly scale: number } =>
	Option.match(Str.indexOf(".")(d), {
		onNone: () => ({ num: BigInt(d), scale: 0 }),
		onSome: (dot) => ({
			num: BigInt(`${Str.slice(0, dot)(d)}${Str.slice(dot + 1)(d)}`),
			scale: d.length - dot - 1
		})
	})

const compareRational = (a: Decimal, b: Decimal): -1 | 0 | 1 => {
	const ra = rationalOf(a)
	const rb = rationalOf(b)
	const maxScale = Math.max(ra.scale, rb.scale)
	const lhs = ra.num * 10n ** BigInt(maxScale - ra.scale)
	const rhs = rb.num * 10n ** BigInt(maxScale - rb.scale)
	return lhs < rhs ? -1 : lhs > rhs ? 1 : 0
}

export const generatedDecimalSpellingsMatchPostgresNumericIn = property.explore(generatedCaseGen, {
	needs: {},
	situations: [
		"leading-zero exponent (11+ digits) admitted",
		"zero mantissa with exponent past 147455 admitted",
		"zero mantissa with exponent past PG_INT32_MAX/2 refused",
		"zero mantissa with negative exponent near dscale limit",
		"small mantissa cancelling large positive exponent",
		"large mantissa cancelling negative exponent",
		"dense significant digits at both limits",
		"long integer and long fraction together",
		"fromUnits near 131072 integer-digit limit",
		"compare/equals on long values",
		"weight boundary admitted",
		"weight overflow refused",
		"dscale boundary admitted",
		"dscale overflow refused",
		"syntax refused"
	] satisfies ReadonlyArray<Reached<DecimalSituation>>,
	check: (_, c: Case<DecimalSituation>) => (sample: GeneratedCase) =>
		Effect.sync(() => {
			const actual = Decimal.fromText(sample.spelling.text)
			const expected = pgNumericOracle(sample.spelling.text)
			const shown =
				sample.spelling.text.length > 64
					? `${Str.slice(0, 32)(sample.spelling.text)}...${Str.slice(-24)(sample.spelling.text)}`
					: sample.spelling.text
			assert.equal(outcome(actual), oracleOutcome(expected), `Decimal.fromText('${shown}')`)

			if (expected.tag === "Refused" && expected.fault === "decimalSyntax") {
				c.note("syntax refused")
			} else if (sample.spelling.kind === "leading-zero-exp" && expected.tag === "Read") {
				c.note("leading-zero exponent (11+ digits) admitted")
			} else if (sample.spelling.kind === "zero-exp") {
				const expVal = Option.match(indexOfExponent(sample.spelling.text), {
					onNone: () => 0n,
					onSome: (at) => BigInt(Str.slice(at + 1)(sample.spelling.text))
				})
				if (expected.tag === "Read" && expected.value === "0") {
					if (expVal > 147_455n) {
						c.note("zero mantissa with exponent past 147455 admitted")
					}
				} else if (expected.tag === "Refused") {
					if (expVal > BigInt(pgExponentMax)) {
						c.note("zero mantissa with exponent past PG_INT32_MAX/2 refused")
					} else {
						c.note("zero mantissa with negative exponent near dscale limit")
					}
				} else {
					c.note("zero mantissa with negative exponent near dscale limit")
				}
			} else if (sample.spelling.kind === "small-cancel" && expected.tag === "Read") {
				c.note("small mantissa cancelling large positive exponent")
			} else if (sample.spelling.kind === "large-cancel" && expected.tag === "Read") {
				c.note("large mantissa cancelling negative exponent")
			} else if (sample.spelling.kind === "dense-both-limits" && expected.tag === "Read") {
				c.note("dense significant digits at both limits")
			} else if (sample.spelling.kind === "long-both" && expected.tag === "Read") {
				c.note("long integer and long fraction together")
			}

			if (expected.tag === "Read") {
				const unsigned = Str.startsWith("-")(expected.value)
					? Str.slice(1)(expected.value)
					: expected.value
				const [intLen, fracLen] = Option.match(Str.indexOf(".")(unsigned), {
					onNone: () => [unsigned.length, 0] as const,
					onSome: (dot) => [dot, unsigned.length - dot - 1] as const
				})
				if (intLen === 131_072) {
					c.note("weight boundary admitted")
				}
				if (fracLen === 16_383) {
					c.note("dscale boundary admitted")
				}
			} else if (expected.fault === "numericRange") {
				const [mant, expVal] = Option.match(indexOfExponent(sample.spelling.text), {
					onNone: () => [sample.spelling.text, 0n] as const,
					onSome: (at) =>
						[
							Str.slice(0, at)(sample.spelling.text),
							BigInt(Str.slice(at + 1)(sample.spelling.text))
						] as const
				})
				const fracLen = Option.match(Str.indexOf(".")(mant), {
					onNone: () => 0,
					onSome: (dot) => mant.length - dot - 1
				})
				const maxExpBig = BigInt(pgExponentMax)
				if (expVal <= maxExpBig && expVal >= -maxExpBig) {
					if (BigInt(fracLen) - expVal > BigInt(pgDscaleMask)) {
						c.note("dscale overflow refused")
					} else {
						c.note("weight overflow refused")
					}
				}
			}

			const ra = Decimal.fromText(sample.pair.a)
			const rb = Decimal.fromText(sample.pair.b)
			if (ra.tag === "Read" && rb.tag === "Read") {
				const wantCmp = compareRational(ra.value, rb.value)
				assert.equal(Decimal.compare(ra.value, rb.value), wantCmp, "compare matches exact rational")
				assert.equal(
					Decimal.equals(ra.value, rb.value),
					wantCmp === 0,
					"equals matches exact rational"
				)
				if (sample.pair.isLong) {
					c.note("compare/equals on long values")
				}
			}

			const fromUnitsActual = Decimal.fromUnits(sample.units, sample.unitScale)
			if (!Num.between({ minimum: 0, maximum: pgDscaleMask })(sample.unitScale)) {
				assert.equal(outcome(fromUnitsActual), "refused numericRange", "fromUnits range refusal")
			} else {
				const unitsText = `${sample.units.toString()}e-${sample.unitScale}`
				const unitsExpected = pgNumericOracle(unitsText)
				assert.equal(
					outcome(fromUnitsActual),
					oracleOutcome(unitsExpected),
					`fromUnits(scale=${String(sample.unitScale)})`
				)
			}
			if (sample.unitsNearLimit) {
				c.note("fromUnits near 131072 integer-digit limit")
				assert.equal(
					outcome(Decimal.ofInteger(sample.units)),
					oracleOutcome(pgNumericOracle(sample.units.toString())),
					"ofInteger near 131072 integer-digit limit"
				)
			}
		}),
	oracle: {
		kind: "second-implementation",
		name: "base-10000 NumericVar model translated from PostgreSQL 19.0 numeric.c and BigInt rational comparison"
	},
	kept: [],
	kills: [
		{
			file: "packages/text/src/decimal.ts",
			original: '\t\tif (end === expStart) {\n\t\t\treturn refused("decimalSyntax")\n\t\t}',
			replacement:
				'\t\tif (end === expStart || end - expStart > 10) {\n\t\t\treturn refused(end === expStart ? "decimalSyntax" : "numericRange")\n\t\t}',
			why: "Leading-zero exponents of 11+ digits are refused numericRange."
		},
		{
			file: "packages/text/src/decimal.ts",
			original: "const maxExponent = 1_073_741_823",
			replacement: "const maxExponent = 147_455",
			why: "Zero mantissas and cancelling mantissas with exponent > 147455 are refused."
		},
		{
			file: "packages/text/src/decimal.ts",
			original: "if (scale > maxFractionDigits || (!zero && sigPoint > maxIntegerDigits)) {",
			replacement: "if (scale > maxFractionDigits || sigPoint > maxIntegerDigits) {",
			why: "Zero mantissas with large positive exponents are refused on weight."
		},
		{
			file: "packages/text/src/decimal.ts",
			original: "const sigPoint = point - first",
			replacement: "const sigPoint = point",
			why: "Leading zeros in the mantissa are not subtracted from weight."
		},
		{
			file: "packages/text/src/decimal.ts",
			original: '\t\tif (magnitude > maxExponent) {\n\t\t\treturn refused("numericRange")\n\t\t}',
			replacement:
				'\t\tif (magnitude > maxExponent * 10) {\n\t\t\treturn refused("numericRange")\n\t\t}',
			why: "Zero mantissas with exponents past PG_INT32_MAX / 2 are accepted."
		}
	]
})

/** The FIPS 180-4 example: SHA-256 of "abc". */
const abcHex = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"

const faults: ReadonlyArray<readonly [string, Sha256Fault]> = [
	[Str.toUpperCase(abcHex), "notDigestHex"],
	[Str.slice(2)(abcHex), "notDigestHex"],
	[`${Str.slice(1)(abcHex)}g`, "notDigestHex"]
]

const digestCases = ["round trip", "faults"] as const

export const aDigestIsItsHexAndTheSha256OfItsMessage = property.exhaust(
	finite((source) => source.draw(element(digestCases))),
	{
		needs: {},
		situations: [],
		check: () => (c: (typeof digestCases)[number]) =>
			Effect.sync(() => {
				const abc = Sha256.ofBytes(new TextEncoder().encode("abc"))
				if (c === "round trip") {
					assert.equal(Sha256.toHex(abc), abcHex, "the FIPS 180-4 vector")
					const back = Sha256.fromHex(abcHex)
					assert.ok(back.tag === "Read" && Sha256.equals(back.value, abc), "its hex reads back")
					assert.ok(back.value !== abc, "a fresh array")
					const copied = Sha256.fromBytes(Uint8Array.from(abc))
					assert.ok(copied.tag === "Read" && Sha256.equals(copied.value, abc), "32 bytes read")
					assert.ok(
						!Sha256.equals(Sha256.ofBytes(new Uint8Array(0)), abc),
						"two messages, two digests"
					)
					return
				}
				for (const [text, fault] of faults) {
					assert.deepEqual(
						Sha256.fromHex(text),
						{ tag: "Refused", fault },
						`${text} is no digest hex`
					)
				}
				assert.deepEqual(
					Sha256.fromBytes(new Uint8Array(31)),
					{ tag: "Refused", fault: "notDigestLength" },
					"31 bytes are no digest"
				)
			}),
		oracle: {
			kind: "specification",
			name: "FIPS 180-4's example, PostgreSQL's encode(sha256('abc'), 'hex')"
		},
		box: "a digest's hex, its bytes, its equality, and each refused text and length",
		kept: [],
		kills: [
			{
				file: "packages/text/src/digest.ts",
				original:
					"const isLowerHex = (c: number): boolean => (c >= 0x30 && c <= 0x39) || (c >= 0x61 && c <= 0x66)",
				replacement:
					"const isLowerHex = (c: number): boolean => (c >= 0x30 && c <= 0x39) || (c >= 0x61 && c <= 0x66) || (c >= 0x41 && c <= 0x46)",
				why: "An uppercase hex reads: one digest has two hexes."
			}
		]
	}
)

/** The FIPS 180-4 vector's digest with the byte at `at` changed (its low bit flipped), every other byte its own. */
const oneByteApart = (digest: Sha256, at: number): Sha256 => {
	const bytes = Uint8Array.from(digest)
	bytes[at] = (bytes[at] ?? 0) ^ 0x01
	const read = Sha256.fromBytes(bytes)
	return read.tag === "Read" ? read.value : assert.fail(`32 bytes read as a digest`)
}

/**
 * Equality reads every byte of a digest: two digests one byte apart, at each of the 32 positions, are two, and each
 * equals itself. Oracle: the specification, a digest is its 32 bytes (FIPS 180-4).
 */
export const twoDigestsOneByteApartAreTwo = property.exhaust(
	finite((source) => source.draw(int(0, 31))),
	{
		needs: {},
		situations: [],
		check: () => (at: number) =>
			Effect.sync(() => {
				const abc = Sha256.ofBytes(new TextEncoder().encode("abc"))
				const apart = oneByteApart(abc, at)
				assert.ok(!Sha256.equals(abc, apart), `digests apart at byte ${String(at)} are two`)
				assert.ok(!Sha256.equals(apart, abc), `and two either way round at byte ${String(at)}`)
				assert.ok(Sha256.equals(apart, oneByteApart(abc, at)), "a digest equals its own bytes")
			}),
		oracle: { kind: "specification", name: "a SHA-256 digest is its 32 bytes (FIPS 180-4)" },
		box: "the FIPS 180-4 vector's digest against itself one byte apart, at each of its 32 positions",
		kept: [],
		kills: [
			{
				file: "packages/text/src/digest.ts",
				original: "\tfor (let at = 0; at < digestBytes; at++) {\n\t\tif (a[at] !== b[at]) {",
				replacement: "\tfor (let at = 0; at < 1; at++) {\n\t\tif (a[at] !== b[at]) {",
				why: "Two digests sharing their first byte are taken for one."
			},
			{
				file: "packages/text/src/digest.ts",
				original: "\tfor (let at = 0; at < digestBytes; at++) {\n\t\tif (a[at] !== b[at]) {",
				replacement: "\tfor (let at = 0; at < digestBytes - 1; at++) {\n\t\tif (a[at] !== b[at]) {",
				why: "Two digests apart only at their last byte are taken for one."
			}
		]
	}
)

/** node:crypto, OpenSSL's SHA-256 implementation. */
const nodeCrypto = process.getBuiltinModule("node:crypto")

const opensslSha256Hex = (message: Uint8Array): string =>
	nodeCrypto.createHash("sha256").update(message).digest("hex")

type DigestSituation =
	| "empty message"
	| "multi-block message"
	| "uppercase hex refused"
	| "wrong hex length refused"
	| "non-hex character refused"
	| "wrong byte length refused"

type BadHexKind = "uppercase" | "short" | "long" | "nonHex"

interface DigestCase {
	readonly message: Uint8Array
	readonly flipAt: number
	readonly flipMask: number
	readonly appendByte: number
	readonly badHexKind: BadHexKind
	readonly badHexAt: number
	readonly badUpperChar: string
	readonly badNonHexChar: string
	readonly trimTo: number
	readonly extraHex: string
	readonly wrongByteLength: number
}

const upperHexChars = ["A", "B", "C", "D", "E", "F"] as const
const nonHexChars = ["g", "z", "G", "/", ":", " ", "-", "_", "!"] as const
const lowerHexChars = [
	"0",
	"1",
	"2",
	"3",
	"4",
	"5",
	"6",
	"7",
	"8",
	"9",
	"a",
	"b",
	"c",
	"d",
	"e",
	"f"
] as const

const digestCaseOf =
	(msgLenGen: Gen<number>, badKindGen: Gen<BadHexKind>): Gen<DigestCase> =>
	(source) => {
		const len = source.draw(msgLenGen)
		return {
			message: source.draw(bytes({ min: len, max: len })),
			flipAt: source.draw(int(0, Math.max(0, len - 1))),
			flipMask: source.draw(int(1, 255)),
			appendByte: source.draw(int(0, 255)),
			badHexKind: source.draw(badKindGen),
			badHexAt: source.draw(int(0, 63)),
			badUpperChar: source.draw(element(upperHexChars)),
			badNonHexChar: source.draw(element(nonHexChars)),
			trimTo: source.draw(int(0, 63)),
			extraHex: source.draw(genString(element(lowerHexChars), { min: 1, max: 8 })),
			wrongByteLength: source.draw(oneOf([int(0, 31), int(33, 64)]))
		}
	}

const allBadHexKinds = element(["uppercase", "short", "long", "nonHex"] as const)

const digestCaseSpace = aimed<DigestCase, DigestSituation>(
	digestCaseOf(
		weighted([
			[1, int(0, 0)],
			[5, int(1, 64)],
			[3, int(65, 256)]
		]),
		allBadHexKinds
	),
	{
		"empty message": digestCaseOf(int(0, 0), allBadHexKinds),
		"multi-block message": digestCaseOf(int(65, 256), allBadHexKinds),
		"uppercase hex refused": digestCaseOf(int(1, 64), element(["uppercase"] as const)),
		"wrong hex length refused": digestCaseOf(int(1, 64), element(["short", "long"] as const)),
		"non-hex character refused": digestCaseOf(int(1, 64), element(["nonHex"] as const)),
		"wrong byte length refused": digestCaseOf(int(1, 64), allBadHexKinds)
	}
)

const replaceAt = (text: string, index: number, ch: string): string =>
	`${Str.slice(0, index)(text)}${ch}${Str.slice(index + 1)(text)}`

export const aGeneratedMessageDigestsToNodeCryptosSha256 = property.explore(digestCaseSpace, {
	needs: {},
	check: (_, c: Case<DigestSituation>) => (k: DigestCase) =>
		Effect.sync(() => {
			const digest = Sha256.ofBytes(k.message)
			const expectedHex = opensslSha256Hex(k.message)
			assert.equal(
				Sha256.toHex(digest),
				expectedHex,
				`Sha256.ofBytes(${String(k.message.length)} bytes) matches OpenSSL SHA-256`
			)

			const fromHex = Sha256.fromHex(expectedHex)
			assert.equal(fromHex.tag, "Read", "digest hex reads back")
			if (fromHex.tag === "Read") {
				assert.equal(Sha256.equals(fromHex.value, digest), true, "fromHex equals original digest")
				assert.notEqual(fromHex.value, digest, "fromHex allocates a fresh array")
			}

			const fromBytes = Sha256.fromBytes(Uint8Array.from(digest))
			assert.equal(fromBytes.tag, "Read", "32 digest bytes read back")
			if (fromBytes.tag === "Read") {
				assert.equal(Sha256.equals(fromBytes.value, digest), true, "fromBytes equals original")
				assert.notEqual(fromBytes.value, digest, "fromBytes allocates a fresh array")
			}

			const otherMessage =
				k.message.length === 0
					? Uint8Array.from([k.appendByte])
					: (() => {
							const copy = Uint8Array.from(k.message)
							copy[k.flipAt] = (copy[k.flipAt] ?? 0) ^ k.flipMask
							return copy
						})()
			assert.equal(
				Sha256.equals(Sha256.ofBytes(otherMessage), digest),
				false,
				"distinct messages produce distinct digests"
			)

			const badHex =
				k.badHexKind === "uppercase"
					? replaceAt(expectedHex, k.badHexAt, k.badUpperChar)
					: k.badHexKind === "short"
						? Str.slice(0, k.trimTo)(expectedHex)
						: k.badHexKind === "long"
							? `${expectedHex}${k.extraHex}`
							: replaceAt(expectedHex, k.badHexAt, k.badNonHexChar)
			assert.deepEqual(
				Sha256.fromHex(badHex),
				{ tag: "Refused", fault: "notDigestHex" },
				`corrupted hex (${k.badHexKind}) is refused`
			)

			assert.deepEqual(
				Sha256.fromBytes(new Uint8Array(k.wrongByteLength)),
				{ tag: "Refused", fault: "notDigestLength" },
				`${String(k.wrongByteLength)} bytes are refused as notDigestLength`
			)

			if (k.message.length === 0) {
				c.note("empty message")
			}
			if (k.message.length > 64) {
				c.note("multi-block message")
			}
			if (k.badHexKind === "uppercase") {
				c.note("uppercase hex refused")
			} else if (k.badHexKind === "short" || k.badHexKind === "long") {
				c.note("wrong hex length refused")
			} else {
				c.note("non-hex character refused")
			}
			c.note("wrong byte length refused")
		}),
	oracle: {
		kind: "second-implementation",
		name: "node:crypto (OpenSSL) SHA-256 and FIPS 180-4 lowercase 64-hex canonical encoding"
	},
	kept: [],
	kills: [
		{
			file: "packages/text/src/digest.ts",
			original:
				"const isLowerHex = (c: number): boolean => (c >= 0x30 && c <= 0x39) || (c >= 0x61 && c <= 0x66)",
			replacement:
				"const isLowerHex = (c: number): boolean => (c >= 0x30 && c <= 0x39) || (c >= 0x61 && c <= 0x66) || (c >= 0x41 && c <= 0x46)",
			why: "An uppercase hex reads: one digest has two hexes."
		}
	]
})
