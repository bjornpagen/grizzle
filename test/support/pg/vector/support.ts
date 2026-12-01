import { eq, type Matcher, oneOf } from "@bjornpagen/testing/matcher"
import { Array as Arr, Option, pipe, String as Str } from "effect"
import { vectorMaxDimensions } from "#compiler/ir/carriers.ts"

/**
 * The exact decimal text of a binary64 value, every digit of it, so a reader that rounds correctly rounds the value
 * itself and never a shorter text beside it; NaN and the infinities as PostgreSQL spells them.
 */
const exactDecimal = (x: number): string => {
	if (Number.isNaN(x)) {
		return "NaN"
	}
	if (!Number.isFinite(x)) {
		return x > 0 ? "Infinity" : "-Infinity"
	}
	if (x === 0) {
		return Object.is(x, -0) ? "-0" : "0"
	}
	const view = new DataView(new ArrayBuffer(8))
	view.setFloat64(0, x)
	const bits = view.getBigUint64(0)
	const sign = bits >> 63n === 1n ? "-" : ""
	const biased = Number((bits >> 52n) & 0x7ffn)
	const fraction = bits & ((1n << 52n) - 1n)
	const significand = biased === 0 ? fraction : fraction | (1n << 52n)
	const exponent = (biased === 0 ? 1 : biased) - 1075
	if (exponent >= 0) {
		return `${sign}${String(significand << BigInt(exponent))}`
	}
	const places = -exponent
	const digits = pipe(String(significand * 5n ** BigInt(places)), Str.padStart(places + 1, "0"))
	const point = digits.length - places
	return `${sign}${pipe(digits, Str.slice(0, point))}.${pipe(digits, Str.slice(point))}`
}

/** A vector's text of every component's exact decimal. */
export const exactVectorText = (xs: ReadonlyArray<number>): string =>
	`[${Arr.join(Arr.map(xs, exactDecimal), ",")}]`

/** What PostgreSQL answers a vector input: the vector, or the SQLSTATE it refuses it with. */
type InputVerdict = "admitted" | "22000" | "22003" | "54000"

/** A SQLSTATE PostgreSQL refuses a vector input with. */
export type InputRefusal = Exclude<InputVerdict, "admitted">

/**
 * Every SQLSTATE pgvector's vector_in may refuse a text of exact decimals with, under the column's dimension count when
 * it has one: one for each fault the input holds, a length past the storage limit (54000), a component whose binary32
 * rounding overflows (22003), a non-finite component or a count other than the column's (22000); a component that
 * underflows reads as zero. It admits the input exactly where the set is empty, and otherwise refuses it with one of
 * them: which one is the order pgvector checks them in, which it leaves its own.
 */
export const vectorInFaults = (
	xs: ReadonlyArray<number>,
	dimensions: Option.Option<number>
): ReadonlySet<InputRefusal> =>
	new Set<InputRefusal>([
		...(xs.length > vectorMaxDimensions ? (["54000"] as const) : []),
		...(Arr.some(xs, (x) => Number.isFinite(x) && !Number.isFinite(Math.fround(x)))
			? (["22003"] as const)
			: []),
		...(Arr.some(xs, (x) => !Number.isFinite(x)) ||
		Option.exists(dimensions, (n) => n !== xs.length)
			? (["22000"] as const)
			: [])
	])

/** PostgreSQL's verdict on an input its faults allow: admitted where it holds none, else refused for one of them. */
export const verdictOf = (faults: ReadonlySet<InputRefusal>): Matcher<string> =>
	faults.size === 0 ? eq<string>("admitted") : oneOf<string>([...faults])
