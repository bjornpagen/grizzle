/**
 * The wire library generated codecs call: monomorphic readers of PostgreSQL's binary send formats (results, composite values,
 * arrays), writers of binary values for parameters and PGCOPY streams, and the quoting of text-format array and record
 * literals. Each reader takes one cell's bytes and returns its value.
 *
 * Formats: PostgreSQL 19's `*send` and `*recv` functions (src/backend/utils/adt) and COPY's binary format (docs, COPY,
 * "Binary Format"). A reader throws WireUnreadable only on bytes the server cannot have sent for the type, which the
 * runtime reports as a defect.
 */
import { utf8Text } from "@bjornpagen/grizzle-text/decode"
import { Array as Arr, Data, Option, String as Str } from "effect"

/** Bytes a reader cannot have been sent for its type: a defect of the generated module or of the server. */
export class WireUnreadable extends Data.TaggedError("WireUnreadable")<{
	readonly reason: string
}> {}

/** A WireUnreadable for `reason`. */
export const unreadable = (reason: string): WireUnreadable => new WireUnreadable({ reason })

const view = (cell: Uint8Array): DataView =>
	new DataView(cell.buffer, cell.byteOffset, cell.byteLength)

const sized = (cell: Uint8Array, bytes: number, type: string): DataView => {
	if (cell.byteLength !== bytes) {
		throw unreadable(`${type} is ${bytes} bytes, not ${cell.byteLength}`)
	}
	return view(cell)
}

const utf8Out = new TextEncoder()

/** Microseconds from the Unix epoch to PostgreSQL's (2000-01-01 00:00:00 UTC). */
const pgEpochMicros = 946_684_800_000_000n

/** Days from the Unix epoch to PostgreSQL's. */
const pgEpochDays = 10_957

/** A `bool`. */
export const bool = (cell: Uint8Array): boolean => sized(cell, 1, "bool").getUint8(0) !== 0

/** An `int2`. */
export const int2 = (cell: Uint8Array): number => sized(cell, 2, "int2").getInt16(0)

/** An `int4`. */
export const int4 = (cell: Uint8Array): number => sized(cell, 4, "int4").getInt32(0)

/** An `int8`, exact. */
export const int8 = (cell: Uint8Array): bigint => sized(cell, 8, "int8").getBigInt64(0)

/** A `float8`. */
export const float8 = (cell: Uint8Array): number => sized(cell, 8, "float8").getFloat64(0)

/** A `text` (or any type whose binary form is its UTF-8 text: `varchar`, `json`, a text domain). */
export const text = (cell: Uint8Array): string => {
	const decoded = utf8Text(cell)
	if (decoded === undefined) {
		throw unreadable("a text cell is not UTF-8")
	}
	return decoded
}

/** A `bytea`, copied out of pg's buffer. */
export const bytea = (cell: Uint8Array): Uint8Array => cell.slice()

/** A `timestamp` as microseconds since the Unix epoch (grizzle's transaction-time timestamps; no time zone is ever involved). */
export const timestamp = (cell: Uint8Array): bigint =>
	sized(cell, 8, "timestamp").getBigInt64(0) + pgEpochMicros

/** A `date` as days since the Unix epoch. */
export const date = (cell: Uint8Array): number => sized(cell, 4, "date").getInt32(0) + pgEpochDays

/** A `uuid` in its canonical lower-case hyphenated text. */
export const uuid = (cell: Uint8Array): string => {
	sized(cell, 16, "uuid")
	const hex = cell.toHex()
	const part = (start: number, end: number): string => Str.slice(start, end)(hex)
	return `${part(0, 8)}-${part(8, 12)}-${part(12, 16)}-${part(16, 20)}-${part(20, 32)}`
}

const numericPositive = 0x0000
const numericNegative = 0x4000

/** `digits` without leading zeros, keeping one digit (`""` stays `""`). */
const unpadded = (digits: string): string => {
	let i = 0
	while (i < digits.length - 1 && digits[i] === "0") {
		i++
	}
	return Str.slice(i)(digits)
}

/** Whether every UTF-16 element of `s` lies in `low..high` or is `also` (ASCII scans only). */
const allIn = (s: string, low: string, high: string, also: string): boolean => {
	for (let i = 0; i < s.length; i++) {
		const ch = s[i] ?? ""
		if ((ch < low || ch > high) && ch !== also) {
			return false
		}
	}
	return true
}

const isZeroDigits = (digits: string): boolean => allIn(digits, "0", "0", ".")

/**
 * A `numeric` as its canonical decimal text, as PostgreSQL's numeric_out prints it: `-` when negative and not zero,
 * the integer digits without leading zeros (`0` when none), and exactly `dscale` fraction digits. NaN and the
 * infinities are refused: grizzle's numerics are finite by their domain.
 */
export const numeric = (cell: Uint8Array): string => {
	if (cell.byteLength < 8) {
		throw unreadable("numeric is at least 8 bytes")
	}
	const v = view(cell)
	const ndigits = v.getInt16(0)
	const weight = v.getInt16(2)
	const sign = v.getUint16(4)
	const dscale = v.getInt16(6)
	if (ndigits < 0 || cell.byteLength !== 8 + ndigits * 2) {
		throw unreadable("numeric's digits do not fill its cell")
	}
	if (sign !== numericPositive && sign !== numericNegative) {
		throw unreadable("numeric is NaN or infinite")
	}
	const digit = (i: number): number => (i >= 0 && i < ndigits ? v.getInt16(8 + i * 2) : 0)
	let integer = ""
	for (let i = 0; i <= weight; i++) {
		integer += integer === "" ? String(digit(i)) : Str.padStart(4, "0")(String(digit(i)))
	}
	integer = integer === "" ? "0" : unpadded(integer)
	let fraction = ""
	for (let i = weight + 1; fraction.length < dscale; i++) {
		fraction += Str.padStart(4, "0")(String(digit(i)))
	}
	const body = dscale > 0 ? `${integer}.${Str.slice(0, dscale)(fraction)}` : integer
	return sign === numericNegative && !isZeroDigits(body) ? `-${body}` : body
}

/** A binary record (`record_send`): its fields' cells in order. A NULL field is a defect: grizzle's composite values hold none. */
export const record = (cell: Uint8Array): ReadonlyArray<Uint8Array> => {
	const v = view(cell)
	const count = v.getInt32(0)
	const fields: Array<Uint8Array> = []
	let at = 4
	for (let i = 0; i < count; i++) {
		const length = v.getInt32(at + 4)
		if (length < 0) {
			throw unreadable("a record field is NULL")
		}
		at += 8
		fields.push(cell.subarray(at, at + length))
		at += length
	}
	if (at !== cell.byteLength) {
		throw unreadable("a record's fields do not fill its cell")
	}
	return fields
}

/** A binary one-dimensional array (`array_send`): its elements' cells in order; an empty array has none. */
export const array = (cell: Uint8Array): ReadonlyArray<Uint8Array> => {
	const v = view(cell)
	const dimensions = v.getInt32(0)
	if (dimensions === 0) {
		return []
	}
	if (dimensions !== 1) {
		throw unreadable(`an array of ${dimensions} dimensions`)
	}
	if (v.getInt32(4) !== 0) {
		throw unreadable("an array holds NULL")
	}
	const count = v.getInt32(12)
	const elements: Array<Uint8Array> = []
	let at = 20
	for (let i = 0; i < count; i++) {
		const length = v.getInt32(at)
		if (length < 0) {
			throw unreadable("an array element is NULL")
		}
		at += 4
		elements.push(cell.subarray(at, at + length))
		at += length
	}
	if (at !== cell.byteLength) {
		throw unreadable("an array's elements do not fill its cell")
	}
	return elements
}

const fixed = (bytes: number, write: (v: DataView) => void): Uint8Array => {
	const out = new Uint8Array(bytes)
	write(new DataView(out.buffer))
	return out
}

/** A `bool`'s binary form. */
export const writeBool = (value: boolean): Uint8Array => Uint8Array.of(value ? 1 : 0)

/** An `int2`'s binary form. */
export const writeInt2 = (value: number): Uint8Array => fixed(2, (v) => v.setInt16(0, value))

/** An `int4`'s binary form. */
export const writeInt4 = (value: number): Uint8Array => fixed(4, (v) => v.setInt32(0, value))

/** An `int8`'s binary form. */
export const writeInt8 = (value: bigint): Uint8Array => fixed(8, (v) => v.setBigInt64(0, value))

/** A `float8`'s binary form. */
export const writeFloat8 = (value: number): Uint8Array => fixed(8, (v) => v.setFloat64(0, value))

/** A `text`'s binary form: its UTF-8 bytes. */
export const writeText = (value: string): Uint8Array => utf8Out.encode(value)

/** A `timestamp`'s binary form from microseconds since the Unix epoch. */
export const writeTimestamp = (epochMicros: bigint): Uint8Array =>
	fixed(8, (v) => v.setBigInt64(0, epochMicros - pgEpochMicros))

/** A `uuid`'s binary form from its hyphenated text. */
export const writeUuid = (value: string): Uint8Array =>
	Uint8Array.fromHex(Str.replaceAll("-", "")(value))

const isDigits = (s: string): boolean => s.length > 0 && allIn(s, "0", "9", "0")

/** A finite decimal text (`-`? digits, then `.` digits or nothing) split into sign, integer and fraction digits. */
const decimalParts = (
	value: string
): { readonly negative: boolean; readonly integer: string; readonly fraction: string } => {
	const negative = Str.startsWith("-")(value)
	const unsigned = negative ? Str.slice(1)(value) : value
	const point = Str.indexOf(".")(unsigned)
	const integer = Option.match(point, {
		onNone: () => unsigned,
		onSome: (at) => Str.slice(0, at)(unsigned)
	})
	const fraction = Option.match(point, {
		onNone: () => "",
		onSome: (at) => Str.slice(at + 1)(unsigned)
	})
	if (!isDigits(integer) || (Option.isSome(point) && !isDigits(fraction))) {
		throw unreadable(`not a decimal: ${value}`)
	}
	return { negative, integer, fraction }
}

/** A finite decimal text as a binary `numeric` (`numeric_recv`'s input), its dscale the text's fraction digits. */
export const writeNumeric = (value: string): Uint8Array => {
	const parts = decimalParts(value)
	const integer = unpadded(parts.integer) === "0" ? "" : unpadded(parts.integer)
	const intPadded = Str.padStart(Math.ceil(integer.length / 4) * 4, "0")(integer)
	const fracPadded = Str.padEnd(Math.ceil(parts.fraction.length / 4) * 4, "0")(parts.fraction)
	const groups: Array<number> = []
	for (let i = 0; i < intPadded.length; i += 4) {
		groups.push(Number(Str.slice(i, i + 4)(intPadded)))
	}
	for (let i = 0; i < fracPadded.length; i += 4) {
		groups.push(Number(Str.slice(i, i + 4)(fracPadded)))
	}
	let weight = intPadded.length / 4 - 1
	let first = 0
	while (first < groups.length && groups[first] === 0) {
		first++
		weight--
	}
	let last = groups.length
	while (last > first && groups[last - 1] === 0) {
		last--
	}
	const digits = groups.slice(first, last)
	const negative = parts.negative && digits.length > 0
	return fixed(8 + digits.length * 2, (v) => {
		v.setInt16(0, digits.length)
		v.setInt16(2, digits.length === 0 ? 0 : weight)
		v.setUint16(4, negative ? numericNegative : numericPositive)
		v.setInt16(6, parts.fraction.length)
		Arr.forEach(digits, (d, i) => v.setInt16(8 + i * 2, d))
	})
}

const quoted = (element: string): string =>
	`"${Str.replaceAll('"', '\\"')(Str.replaceAll("\\", "\\\\")(element))}"`

/** A one-dimensional array literal of text-format elements, every element quoted (so none reads as NULL). */
export const arrayLiteral = (elements: ReadonlyArray<string>): string =>
	`{${Arr.join(Arr.map(elements, quoted), ",")}}`

/** A record literal of text-format fields, every field quoted (so none reads as NULL). */
export const recordLiteral = (fields: ReadonlyArray<string>): string =>
	`(${Arr.join(Arr.map(fields, quoted), ",")})`

/** The signature, flags and header-extension length that open a PGCOPY binary stream. */
export const copyHeader: Uint8Array = Uint8Array.of(
	0x50,
	0x47,
	0x43,
	0x4f,
	0x50,
	0x59,
	0x0a,
	0xff,
	0x0d,
	0x0a,
	0x00,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0
)

/** The trailer that closes a PGCOPY binary stream: a field count of -1. */
export const copyTrailer: Uint8Array = Uint8Array.of(0xff, 0xff)

/** One PGCOPY tuple of binary fields (no field is NULL). */
export const copyTuple = (fields: ReadonlyArray<Uint8Array>): Uint8Array => {
	const bytes = Arr.reduce(fields, 2, (n, f) => n + 4 + f.byteLength)
	const out = new Uint8Array(bytes)
	const v = new DataView(out.buffer)
	v.setInt16(0, fields.length)
	let at = 2
	for (const f of fields) {
		v.setInt32(at, f.byteLength)
		out.set(f, at + 4)
		at += 4 + f.byteLength
	}
	return out
}

/** A whole PGCOPY stream of rows: the header, one tuple per row, the trailer. */
export const copyStream = <Row>(
	rows: Iterable<Row>,
	fields: (row: Row) => ReadonlyArray<Uint8Array>
): Iterable<Uint8Array> =>
	Iterator.concat(
		[copyHeader],
		Iterator.from(rows).map((row) => copyTuple(fields(row))),
		[copyTrailer]
	)
