/** What the properties of fold.test.ts read: its spaces, models and helpers. */

import {
	array,
	boolean,
	characterOf,
	constant,
	element,
	type Gen,
	int,
	map,
	oneOf,
	string,
	weighted
} from "@bjornpagen/testing/gen"
import { bigint, double } from "@bjornpagen/testing/values"
import { Array as Arr, pipe, String as Str } from "effect"
import { integerRanges } from "#compiler/ir/carriers.ts"
import type { NumericTypmod } from "#compiler/ir/scalar.ts"
import type { FoldedNumber, FoldTarget } from "#compiler/scalar/compute/cast.ts"
import { Numeric } from "#compiler/scalar/values/decimal.ts"
import { convertDouble, convertReal } from "#compiler/scalar/values/float.ts"
import { uuidIn } from "#compiler/scalar/values/uuid.ts"
import { succeeded } from "#test/support/assert.ts"

/**
 * What a uuid text reached: uuid_in's spellings it reads, and its refusals: a hyphen where uuid_in reads none, a brace
 * left open, and any other.
 */
export type UuidFeature =
	| "hyphenated"
	| "regrouped"
	| "braced"
	| "a hyphen between bytes"
	| "a misplaced hyphen"
	| "a brace left open"
	| "refused otherwise"

const hexDigit = characterOf([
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
	"f",
	"A",
	"B",
	"C",
	"D",
	"E",
	"F"
])

/** A character uuid_in reads beside the digits, or refuses anywhere. */
const strayCharacter = characterOf(["-", "-", "{", "}", " ", "g"])

/**
 * A uuid text: 32 hexadecimal digits in either case, hyphenated as the 8-4-4-4-12 spelling, after each group of four
 * digits, at none, or after some of the bytes drawn, braced or not, and then corrupted or not: a brace left open, a
 * hyphen inside a byte's two digits, or up to three edits that insert a stray character or delete one anywhere, so
 * uuid_in's every rule meets texts on both of its sides.
 */
export const uuidTextGen: Gen<string> = (source) => {
	const digits = source.draw(array(hexDigit, { min: 32, max: 32 }))
	const hyphens = source.draw(int(0, 3))
	const chars: Array<string> = []
	for (const [i, digit] of digits.entries()) {
		chars.push(digit)
		const byteEnd = i % 2 === 1
		const quad = (i + 1) % 4 === 0 && i < digits.length - 1
		const hyphenated = i === 7 || i === 11 || i === 15 || i === 19
		const hyphen =
			hyphens === 0
				? false
				: hyphens === 1
					? hyphenated
					: hyphens === 2
						? quad
						: byteEnd && source.draw(int(0, 3)) === 0
		if (hyphen) {
			chars.push("-")
		}
	}
	const braced = source.draw(boolean)
	const enclosed = (inner: ReadonlyArray<string>): ReadonlyArray<string> =>
		braced ? ["{", ...inner, "}"] : inner
	const text = ((): ReadonlyArray<string> => {
		switch (source.draw(int(0, 3))) {
			case 0:
				return enclosed(chars)
			case 1:
				return source.draw(boolean) ? ["{", ...chars] : [...chars, "}"]
			case 2: {
				/** Past the first digit of a drawn byte, before its second. */
				const byte = source.draw(int(0, 15))
				let seen = 0
				let at = 0
				while (seen < byte * 2 + 1) {
					seen += chars[at] === "-" ? 0 : 1
					at++
				}
				return enclosed([...chars.slice(0, at), "-", ...chars.slice(at)])
			}
			default: {
				let edited = enclosed(chars)
				const edits = source.draw(int(1, 3))
				for (let e = 0; e < edits; e++) {
					const at = source.draw(int(0, edited.length))
					edited = source.draw(boolean)
						? [...edited.slice(0, at), source.draw(strayCharacter), ...edited.slice(at)]
						: [...edited.slice(0, at), ...edited.slice(at + 1)]
				}
				return edited
			}
		}
	})()
	return Arr.join(text, "")
}

/** Whether every hyphen of a text follows a whole count of bytes' digits, two per byte, as uuid_in reads digits. */
const hyphensBetweenBytes = (text: string): boolean => {
	let digits = 0
	for (const ch of text) {
		if (ch === "-") {
			if (digits === 0 || digits % 2 === 1) {
				return false
			}
		} else if (ch !== "{" && ch !== "}") {
			digits++
		}
	}
	return true
}

/**
 * What a uuid text reached: where uuid_in reads it, braced, regrouped (hyphens elsewhere than the 8-4-4-4-12
 * spelling's) or that; where it refuses it, the refusal its every hyphen dropped would undo, the hyphens each after a
 * byte's digits or not, or a brace closed would undo.
 */
export const uuidFeature = (text: string, read: boolean): UuidFeature =>
	read
		? pipe(text, Str.startsWith("{"))
			? "braced"
			: text.length === 36 && Arr.every([8, 13, 18, 23], (i) => text[i] === "-")
				? "hyphenated"
				: "regrouped"
		: uuidIn(pipe(text, Str.replaceAll("-", ""))).ok
			? hyphensBetweenBytes(text)
				? "a hyphen between bytes"
				: "a misplaced hyphen"
			: uuidIn(`${text}}`).ok || uuidIn(`{${text}`).ok
				? "a brace left open"
				: "refused otherwise"

/** What a folded cast or comparison reached. */
export type FoldFeature =
	| "an integer cast"
	| "a numeric cast"
	| "a float cast"
	| "a cast PostgreSQL refuses"
	| "an underflow PostgreSQL refuses"
	| "a typmod's coercion"
	| "NaN at a typmod of scale 0"
	| "an exact comparison"
	| "a float comparison"
	| "an integer beside its float8 rounding"
	| "a comparison PostgreSQL refuses"

const integerCarrier = element(["int2", "int4", "int8"] as const)

/** An integer of carrier `c`: near its range's ends, near zero, or anywhere in it. */
const integerOf = (c: "int2" | "int4" | "int8"): Gen<bigint> => {
	const [lo, hi] = integerRanges[c]
	return oneOf([bigint(lo, lo + 3n), bigint(hi - 3n, hi), bigint(-300n, 300n), bigint(lo, hi)])
}

/** A finite numeric: up to 24 significant digits at an exponent across numeric's range, a half among them. */
const finiteNumeric: Gen<Numeric> = (source) => {
	const negative = source.draw(boolean) ? "-" : ""
	const digits = source.draw(string(characterOf(["0", "1", "4", "5", "9"]), { min: 1, max: 24 }))
	const exponent = source.draw(
		weighted([
			[4, int(-6, 6)],
			[1, int(-420, 420)]
		])
	)
	return succeeded(Numeric.fromString(`${negative}${digits}e${exponent}`))
}

/** A numeric: finite (finiteNumeric), or NaN or an infinity. */
const numericValue: Gen<Numeric> = weighted([
	[12, finiteNumeric],
	[1, constant(Numeric.nan)],
	[1, constant(Numeric.infinity)],
	[1, constant(Numeric.negativeInfinity)]
])

/**
 * A double: any finite one across binary64's binades, a half or a tie to even among the small ones, subnormals, the
 * zeros, NaN and the infinities.
 */
const doubleValue: Gen<number> = weighted([
	[6, (source) => source.draw(double(1, 2 - 2 ** -52)) * 2 ** source.draw(int(-1074, 1023))],
	[3, map(int(-12, 12), (n) => n / 2)],
	[2, double(-1e20, 1e20)],
	[1, constant(-0)],
	[1, constant(Number.NaN)],
	[1, constant(Number.POSITIVE_INFINITY)],
	[1, constant(Number.NEGATIVE_INFINITY)]
])

/** A folded constant of any carrier the fold reads: a float4's a double's binary32 rounding. */
const foldedGen: Gen<FoldedNumber> = oneOf([
	(source): FoldedNumber => {
		const carrier = source.draw(integerCarrier)
		return { carrier, value: source.draw(integerOf(carrier)) }
	},
	map(numericValue, (value): FoldedNumber => ({ carrier: "numeric", value })),
	map(doubleValue, (value): FoldedNumber => ({ carrier: "float8", value })),
	map(doubleValue, (value): FoldedNumber => ({ carrier: "float4", value: Math.fround(value) }))
])

/** A numeric typmod: precision 1..12, scale -3..precision + 2, an integer's scale 0 a quarter of them. */
const typmodGen: Gen<NumericTypmod> = (source) => {
	const precision = source.draw(int(1, 12))
	const scale = source.draw(
		weighted([
			[1, constant(0)],
			[3, int(-3, precision + 2)]
		])
	)
	return { precision, scale }
}

/** A cast's target: an integer or a float carrier, or numeric with a typmod or none. */
const targetGen: Gen<FoldTarget> = weighted([
	[1, map(integerCarrier, (carrier): FoldTarget => ({ carrier }))],
	[1, map(element(["float4", "float8"] as const), (carrier): FoldTarget => ({ carrier }))],
	[2, map(typmodGen, (typmod): FoldTarget => ({ carrier: "numeric", typmod }))],
	[1, constant<FoldTarget>({ carrier: "numeric", typmod: undefined })]
])

/** One case: a constant cast to a target, and two constants compared. */
export interface FoldCase {
	readonly value: FoldedNumber
	readonly target: FoldTarget
	readonly left: FoldedNumber
	readonly right: FoldedNumber
}

/** A constant no finite value is: NaN, a numeric's half of them, or an infinity, of numeric or a float. */
const specialGen: Gen<FoldedNumber> = weighted([
	[3, constant<FoldedNumber>({ carrier: "numeric", value: Numeric.nan })],
	[1, constant<FoldedNumber>({ carrier: "numeric", value: Numeric.infinity })],
	[1, constant<FoldedNumber>({ carrier: "float8", value: Number.NaN })],
	[1, constant<FoldedNumber>({ carrier: "float4", value: Number.NEGATIVE_INFINITY })]
])

/**
 * Two constants to compare: drawn apart, a numeric past float8's range or below its least subnormal beside a float,
 * or a bigint past 2^53 beside its own float8 rounding, which an exact comparison
 * orders apart and float8's, PostgreSQL's for the pair, holds equal.
 */
const comparedGen: Gen<readonly [FoldedNumber, FoldedNumber]> = weighted([
	[3, (source) => [source.draw(foldedGen), source.draw(foldedGen)] as const],
	[
		1,
		(source) => {
			const exponent = source.draw(int(309, 420))
			const huge = succeeded(
				Numeric.fromString(
					`${source.draw(boolean) ? "-" : ""}1e${source.draw(boolean) ? exponent : -exponent}`
				)
			)
			const left: FoldedNumber = { carrier: "numeric", value: huge }
			const right: FoldedNumber = { carrier: "float8", value: source.draw(doubleValue) }
			return source.draw(boolean) ? ([left, right] as const) : ([right, left] as const)
		}
	],
	[
		1,
		(source) => {
			const value = source.draw(bigint(2n ** 53n, integerRanges.int8[1]))
			const left: FoldedNumber = { carrier: "int8", value }
			const right: FoldedNumber = { carrier: "float8", value: Number(value) }
			return source.draw(boolean) ? ([left, right] as const) : ([right, left] as const)
		}
	]
])

export const foldCaseGen: Gen<FoldCase> = (source) => ({
	value: source.draw(
		weighted([
			[3, foldedGen],
			[1, specialGen]
		])
	),
	target: source.draw(targetGen),
	...((): Pick<FoldCase, "left" | "right"> => {
		const [left, right] = source.draw(comparedGen)
		return { left, right }
	})()
})

/** A double's text that float8in reads as exactly it: JavaScript's shortest round trip, -0 with its sign. */
const doubleText = (x: number): string => (Object.is(x, -0) ? "-0" : String(x))

/** A carrier's SQL type. */
const sqlType = (target: FoldTarget): string => {
	switch (target.carrier) {
		case "int2":
			return "smallint"
		case "int4":
			return "integer"
		case "int8":
			return "bigint"
		case "float4":
			return "real"
		case "float8":
			return "double precision"
		case "numeric":
			return target.typmod === undefined
				? "numeric"
				: `numeric(${target.typmod.precision}, ${target.typmod.scale})`
	}
}

/**
 * The SQL of a folded constant, a literal of its carrier read as exactly its value: a float4's through float8, whose
 * text names its binary32 value exactly.
 */
const constantSql = (v: FoldedNumber): string => {
	switch (v.carrier) {
		case "int2":
		case "int4":
		case "int8":
			return `'${v.value}'::${sqlType(v)}`
		case "numeric":
			return `'${v.value.toString()}'::numeric`
		case "float8":
			return `'${doubleText(v.value)}'::double precision`
		case "float4":
			return `'${doubleText(v.value)}'::double precision::real`
	}
}

/** The SQL of a constant cast to a target, as text. */
export const castSql = (v: FoldedNumber, target: FoldTarget): string =>
	`SELECT ((${constantSql(v)})::${sqlType(target)})::text`

/** The SQL of two constants compared by <, = and >, each as text. */
export const compareSql = (l: FoldedNumber, r: FoldedNumber): string =>
	`SELECT ((${constantSql(l)}) < (${constantSql(r)}))::text, ((${constantSql(l)}) = (${constantSql(r)}))::text, ((${constantSql(l)}) > (${constantSql(r)}))::text`

/** Whether PostgreSQL's text of a cast's value is the host's folded constant. */
export const castAgrees = (text: string, v: FoldedNumber): boolean => {
	switch (v.carrier) {
		case "int2":
		case "int4":
		case "int8":
			return BigInt(text) === v.value
		case "numeric":
			return Numeric.fromOutput(text).equals(v.value)
		case "float8":
			return Object.is(convertDouble(text), v.value)
		case "float4":
			return Object.is(convertReal(text), v.value)
	}
}

/** Whether a folded constant is finite, nonzero and below 1 in magnitude: one a float's cast may underflow. */
export const isSmall = (v: FoldedNumber): boolean => {
	switch (v.carrier) {
		case "int2":
		case "int4":
		case "int8":
			return false
		case "numeric":
			return (
				v.value.isFinite() &&
				!v.value.isZero() &&
				v.value.parts.coefficient.toString().length <= v.value.parts.minScale
			)
		case "float4":
		case "float8":
			return v.value !== 0 && Math.abs(v.value) < 1
	}
}

/** The comparison PostgreSQL's three texts state, -1, 0 or 1. */
export const comparedOf = (lt: string, eq: string): -1 | 0 | 1 =>
	lt === "true" ? -1 : eq === "true" ? 0 : 1
