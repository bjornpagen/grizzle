/**
 * A numeric value as the host holds it, the host value of grizzle's `numeric` type: its finite decimal text exactly as
 * PostgreSQL's numeric_out prints it (an optional `-`, the integer digits with no leading zero but a lone `0`, then a
 * point and the fraction digits where its display scale is positive), branded, so a text is a Decimal only once it is
 * read as one. Its display scale is kept as written: PostgreSQL's 1.50 and 1.5 are one value that print differently, so
 * they are two texts and one value (`Decimal.equals`); a numeric(p,s) column admits a value only at a display scale it
 * holds. NaN and the infinities are no Decimal: grizzle's codecs refuse them, and numeric(p,s) refuses an infinity.
 */

declare const decimalBrand: unique symbol

export type Decimal = string & { readonly [decimalBrand]: true }

/**
 * The most digits a numeric holds before its point, and after it (NUMERIC_DSCALE_MAX): its format's bounds.
 *
 * @limitKind published
 * @owner PostgreSQL 19.0 numeric.c
 * @unit decimal digits
 * @scope the integer and fraction digits of every Decimal
 * @source https://www.postgresql.org/docs/19/datatype-numeric.html
 * @quote up to 131072 digits before the decimal point; up to 16383 digits after the decimal point
 */
const maxIntegerDigits = 131072
const maxFractionDigits = 16383

/** Why a text or parts are no Decimal: no finite decimal's spelling, or a value outside numeric's format. */
export type DecimalFault = "decimalSyntax" | "numericRange"

/** A text or parts read as a Decimal: the value, or why they are none. */
export type DecimalRead =
	| { readonly tag: "Read"; readonly value: Decimal }
	| { readonly tag: "Refused"; readonly fault: DecimalFault }

const refused = (fault: DecimalFault): DecimalRead => ({ tag: "Refused", fault })

const isDigit = (c: number): boolean => c >= 0x30 && c <= 0x39

/** The index after the digits of `text` from `at`. */
const digitsEnd = (text: string, at: number): number => {
	let end = at
	while (end < text.length && isDigit(text.charCodeAt(end))) {
		end++
	}
	return end
}

/** The exact form written by numeric_out, including a preserved display scale and unsigned zero. */
const isPrinted = (text: string): text is Decimal => {
	const start = text.startsWith("-") ? 1 : 0
	const end = digitsEnd(text, start)
	if (end === start || (text[start] === "0" && end > start + 1)) {
		return false
	}
	if (
		end !== text.length &&
		(text[end] !== "." || end + 1 === text.length || digitsEnd(text, end + 1) !== text.length)
	) {
		return false
	}
	if (start === 0) {
		return true
	}
	for (let i = start; i < text.length; i++) {
		if (text[i] !== "0" && text[i] !== ".") {
			return true
		}
	}
	return false
}

class InvalidDecimalOutput extends RangeError {}

const minted = (text: string): Decimal => {
	if (!isPrinted(text)) {
		throw new InvalidDecimalOutput("Malformed decimal output")
	}
	return text
}

/**
 * The Decimal of a sign, its digits and the position of its point among them (`point` digits before it, which may be
 * negative or past the digits), at display scale `scale`: numeric_out's text, or numericRange where it passes the
 * format's bounds. Zero is never negative.
 */
const written = (negative: boolean, digits: string, point: number, scale: number): DecimalRead => {
	let first = 0
	while (first < digits.length && digits.charCodeAt(first) === 0x30) {
		first++
	}
	const zero = first === digits.length
	if (scale > maxFractionDigits || (!zero && point - first > maxIntegerDigits)) {
		return refused("numericRange")
	}
	/** the digits padded with zeros so the point falls among them: before them where it is negative, after where past */
	const padded =
		"0".repeat(Math.max(0, -point)) + digits + "0".repeat(Math.max(0, point - digits.length))
	const at = Math.max(0, point)
	let lead = 0
	while (lead < at - 1 && padded.charCodeAt(lead) === 0x30) {
		lead++
	}
	const integer = at === 0 ? "0" : padded.slice(lead, at)
	const text = scale > 0 ? `${integer}.${padded.slice(at).padEnd(scale, "0")}` : integer
	return { tag: "Read", value: minted(negative && !zero ? `-${text}` : text) }
}

/** Zero, at display scale 0. */
const zero: Decimal = minted("0")

/** An integer's Decimal, exactly, at display scale 0. */
const ofInteger = (value: bigint): Decimal => minted(value.toString())

/**
 * The Decimal of `units` × 10^-scale, at display scale `scale` (a count of minor units: 150n at scale 2 is 1.50), or
 * numericRange where the scale is no whole number from 0 to numeric's most fraction digits, or the value passes its
 * format.
 */
const fromUnits = (units: bigint, scale: number): DecimalRead => {
	if (!Number.isInteger(scale) || scale < 0) {
		return refused("numericRange")
	}
	const negative = units < 0n
	const digits = (negative ? -units : units).toString()
	return written(negative, digits, digits.length - scale, scale)
}

/**
 * The Decimal a text spells, as PostgreSQL's numeric input reads an exact decimal: an optional sign, digits with an
 * optional fraction (`.5` and `5.` included), and an optional exponent; the display scale the fraction digits less the
 * exponent, at least 0 (`1.50` is 1.50, `15e-1` is 1.5, `1.5e1` is 15). Whitespace, NaN, the infinities and any other
 * text are refused decimalSyntax.
 */
const fromText = (text: string): DecimalRead => {
	const negative = text.startsWith("-")
	const intStart = negative || text.startsWith("+") ? 1 : 0
	const intEnd = digitsEnd(text, intStart)
	const point = text.startsWith(".", intEnd)
	const fracEnd = point ? digitsEnd(text, intEnd + 1) : intEnd
	if (intEnd === intStart && fracEnd === intEnd + (point ? 1 : 0)) {
		return refused("decimalSyntax")
	}
	let exponent = 0
	let end = fracEnd
	if (text.startsWith("e", end) || text.startsWith("E", end)) {
		const expNegative = text.startsWith("-", end + 1)
		const expStart = expNegative || text.startsWith("+", end + 1) ? end + 2 : end + 1
		const expEnd = digitsEnd(text, expStart)
		if (expEnd === expStart || expEnd - expStart > 10) {
			return refused(expEnd === expStart ? "decimalSyntax" : "numericRange")
		}
		const magnitude = Number(text.slice(expStart, expEnd))
		if (magnitude > maxIntegerDigits + maxFractionDigits) {
			return refused("numericRange")
		}
		exponent = expNegative ? -magnitude : magnitude
		end = expEnd
	}
	if (end !== text.length) {
		return refused("decimalSyntax")
	}
	const integer = text.slice(intStart, intEnd)
	const fraction = point ? text.slice(intEnd + 1, fracEnd) : ""
	return written(
		negative,
		integer + fraction,
		integer.length + exponent,
		Math.max(0, fraction.length - exponent)
	)
}

/** A Decimal's sign, integer digits (no leading zero but a lone 0) and fraction digits with no trailing zero. */
const partsOf = (
	d: Decimal
): { readonly negative: boolean; readonly integer: string; readonly fraction: string } => {
	const negative = d.startsWith("-")
	const unsigned = negative ? d.slice(1) : d
	const at = unsigned.indexOf(".")
	const integer = at < 0 ? unsigned : unsigned.slice(0, at)
	let fraction = at < 0 ? "" : unsigned.slice(at + 1)
	let last = fraction.length
	while (last > 0 && fraction.charCodeAt(last - 1) === 0x30) {
		last--
	}
	fraction = fraction.slice(0, last)
	return { negative, integer, fraction }
}

/** Two Decimals by value, their display scales aside: -1, 0 or 1, as PostgreSQL's numeric_cmp orders them. */
const compare = (a: Decimal, b: Decimal): -1 | 0 | 1 => {
	const x = partsOf(a)
	const y = partsOf(b)
	if (x.negative !== y.negative) {
		return x.negative ? -1 : 1
	}
	const magnitude = (): -1 | 0 | 1 => {
		if (x.integer.length !== y.integer.length) {
			return x.integer.length < y.integer.length ? -1 : 1
		}
		if (x.integer !== y.integer) {
			return x.integer < y.integer ? -1 : 1
		}
		const width = Math.max(x.fraction.length, y.fraction.length)
		const xf = x.fraction.padEnd(width, "0")
		const yf = y.fraction.padEnd(width, "0")
		return xf === yf ? 0 : xf < yf ? -1 : 1
	}
	const m = magnitude()
	return x.negative ? (m === 0 ? 0 : m === 1 ? -1 : 1) : m
}

/** Whether two Decimals are one value, their display scales aside: 1.50 equals 1.5. */
const equals = (a: Decimal, b: Decimal): boolean => compare(a, b) === 0

/** The Decimal operations, beside the Decimal type of the same name. */
export const Decimal = Object.freeze({ zero, ofInteger, fromUnits, fromText, compare, equals })
