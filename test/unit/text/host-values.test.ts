/**
 * The host values of grizzle's `numeric` and `sha256` types (packages/text/src/decimal.ts and digest.ts).
 *
 * - Property: each kept spelling reads as the Decimal PostgreSQL 19's numeric_out prints for numeric_in of it (its
 *   display scale as written, less its exponent), and each text no exact finite decimal spells is refused with its
 *   fault; two Decimals compare by value, their display scales aside. Oracle: the specification, PostgreSQL 19.0's
 *   numeric_in and numeric_out, each expected text observed on stock 19.0 (`select '<text>'::numeric::text`).
 * - Property: a digest's hex reads back as the digest, a digest is the SHA-256 of its message (the FIPS 180-4 "abc"
 *   vector), equal digests in two arrays are equal, and a text or bytes of no digest are refused with their fault.
 *   Oracle: the specification, FIPS 180-4's example and PostgreSQL's `encode(sha256('abc'), 'hex')`.
 * - Property: two digests one byte apart, at each of the 32 positions, are two. Oracle: a digest is its 32 bytes.
 */

import { Decimal, type DecimalFault, type DecimalRead } from "@bjornpagen/grizzle-text/decimal"
import { Sha256, type Sha256Fault } from "@bjornpagen/grizzle-text/digest"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite, int } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect, String as Str } from "effect"

type Spelling =
	| { readonly text: string; readonly reads: string }
	| { readonly text: string; readonly refused: DecimalFault }

/** Each spelling with numeric_out's text of numeric_in's value, as stock PostgreSQL 19.0 prints it. */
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
	{ text: "1e131071", reads: `1${Str.repeat(131071)("0")}` }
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
				assert.equal<string>(Decimal.ofInteger(-42n), "-42", "an integer at display scale 0")
			}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL 19.0's numeric_in and numeric_out, each text observed on stock 19.0"
		},
		box: "every exact decimal spelling: sign, fraction, exponent, leading zeros; and each refused text",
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
				original: `negative && !zero ? \`-\${text}\` : text`,
				replacement: `negative ? \`-\${text}\` : text`,
				why: "A negative zero is kept: -0.0 reads as -0.0, which PostgreSQL never prints."
			}
		]
	}
)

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
