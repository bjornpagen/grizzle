/**
 * The wire library generated codecs call: readers of PostgreSQL's text output for results (node-postgres reads every
 * result cell as UTF-8 text, so results are text, never binary), writers of binary values for parameters and PGCOPY
 * streams, and the quoting of text-format array and composite literals. Each reader takes one cell's text.
 *
 * Formats: PostgreSQL 19's `*_out` functions (ISO DateStyle, bytea_output hex), its `*recv` functions and COPY's binary
 * format (docs, COPY, "Binary Format"). A reader throws WireUnreadable only on text the server cannot have sent for the
 * type, which the runtime reports as a defect.
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { Array as Arr, Data, Number as Num, Option, String as Str } from "effect"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { Decimal } from "@bjornpagen/grizzle-text/decimal"
import { Sha256 } from "@bjornpagen/grizzle-text/digest"
import { regex } from "arkregex"
import { Array as Arr, Data, Number as Num, Option, String as Str } from "effect"
import * as calendar from "#run/calendar.ts"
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

/** Bytes a reader cannot have been sent for its type: a defect of the generated module or of the server. */
export class WireUnreadable extends Data.TaggedError("WireUnreadable")<{
	readonly reason: string
}> {}

/** A WireUnreadable for `reason`. */
export const unreadable = (reason: string): WireUnreadable => new WireUnreadable({ reason })

/** Microseconds from the Unix epoch to PostgreSQL's (2000-01-01 00:00:00 UTC). */
const pgEpochMicros = 946_684_800_000_000n

/** Days from the Unix epoch to PostgreSQL's. */
const pgEpochDays = 10_957

const utf8Out = new TextEncoder()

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

/** An integer's text, refused unless it is an optional `-` and digits. */
const integerText = (cell: string, type: string): string => {
	const digits = Str.startsWith("-")(cell) ? Str.slice(1)(cell) : cell
	if (!isDigits(digits)) {
		throw unreadable(`${type} is no integer: ${cell}`)
	}
	return cell
}

/** A `bool` (`t` or `f`). */
export const bool = (cell: string): boolean => {
	if (cell !== "t" && cell !== "f") {
		throw unreadable(`bool is t or f, not ${cell}`)
	}
	return cell === "t"
}

/** An `int2`. */
export const int2 = (cell: string): number => Number(integerText(cell, "int2"))

/** An `int4`. */
export const int4 = (cell: string): number => Number(integerText(cell, "int4"))

/** An `int8`, exact. */
export const int8 = (cell: string): bigint => BigInt(integerText(cell, "int8"))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A natural: an `int8` of the column's CHECK, at least 0 (a negative cell is unreadable). */
export const natural = (cell: string): bigint => {
	const value = int8(cell)
	if (value < 0n) {
		throw unreadable(`a natural is at least 0, not ${cell}`)
	}
	return value
}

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
/** An integral `numeric` (scale 0), exact at any size. */
export const numericIntegral = (cell: string): bigint => BigInt(integerText(cell, "numeric"))

/** A `float8` (`NaN`, `Infinity` and `-Infinity` among them). */
export const float8 = (cell: string): number =>
	cell === "NaN"
		? Number.NaN
		: Option.getOrThrowWith(Num.parse(cell), () => unreadable(`float8 is no number: ${cell}`))

/** A `float4`, as float4_out prints it (`NaN`, `Infinity` and `-Infinity` among them). */
export const float4 = (cell: string): number => float8(cell)

/** An `inet`, its text as inet_out prints it. */
export const inet = (cell: string): string => cell

/** A `cidr`, its text as cidr_out prints it. */
export const cidr = (cell: string): string => cell

/** A `money`, its text as cash_out prints it under the installation's C.UTF-8 locale. */
export const money = (cell: string): string => cell

/** A `text` (or any type whose output is its text: `varchar`, a text domain, `uuid`). */
export const text = (cell: string): string => cell

/** A `uuid` in its canonical lower-case hyphenated text, as uuid_out prints it. */
export const uuid = (cell: string): string => cell

/** A `bytea` from its hex output (`\x` and two hex digits a byte; bytea_output = hex). */
export const bytea = (cell: string): Uint8Array => {
	if (!Str.startsWith("\\x")(cell)) {
		throw unreadable("bytea is in hex output, \\x and its digits")
	}
	return Uint8Array.fromHex(Str.slice(2)(cell))
}

/** A SHA-256 digest's `bytea` text: exactly 32 bytes. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export const sha256 = (cell: string): Uint8Array => {
	const bytes = bytea(cell)
	if (bytes.length !== 32) {
		throw unreadable(`a SHA-256 digest is 32 bytes, not ${bytes.length}`)
	}
	return bytes
}

/** A `numeric` as numeric_out prints it: its canonical decimal text, checked. */
export const numeric = (cell: string): string => {
	const unsigned = Str.startsWith("-")(cell) ? Str.slice(1)(cell) : cell
	const point = Str.indexOf(".")(unsigned)
	const whole = Option.match(point, {
		onNone: () => unsigned,
		onSome: (at) => Str.slice(0, at)(unsigned)
	})
	const fraction = Option.match(point, {
		onNone: () => "0",
		onSome: (at) => Str.slice(at + 1)(unsigned)
	})
	if (!isDigits(whole) || !isDigits(fraction)) {
		throw unreadable(`numeric is no finite decimal: ${cell}`)
	}
	return cell
}

/** A two-digit or four-digit field of a date or time text, at `from`. */
const field = (cell: string, from: number, width: number): number => {
	const part = Str.slice(from, from + width)(cell)
	if (part.length !== width || !isDigits(part)) {
		throw unreadable(`not an ISO date or time: ${cell}`)
	}
	return Number(part)
}

/**
 * Days since 1970-01-01 of a proleptic Gregorian civil date (Howard Hinnant's days-from-civil): exact for every year,
 * where Date.UTC reads years 0 to 99 as 1900 to 1999.
 */
const daysFromCivil = (year: bigint, month: bigint, day: bigint): bigint => {
	const y = month <= 2n ? year - 1n : year
	const era = (y >= 0n ? y : y - 399n) / 400n
	const yoe = y - era * 400n
	const doy = (153n * (month > 2n ? month - 3n : month + 9n) + 2n) / 5n + day - 1n
	const doe = yoe * 365n + yoe / 4n - yoe / 100n + doy
	return era * 146_097n + doe - 719_468n
}

const fieldOf = (cell: string, from: number, width: number): bigint =>
	BigInt(field(cell, from, width))

/** A `date` (ISO, `YYYY-MM-DD`) as days since the Unix epoch. */
export const date = (cell: string): number =>
	Number(daysFromCivil(fieldOf(cell, 0, 4), fieldOf(cell, 5, 2), fieldOf(cell, 8, 2)))

/**
 * A `timestamp` (ISO, `YYYY-MM-DD HH:MM:SS[.ffffff]`, no time zone) as microseconds since the Unix epoch: grizzle's
 * transaction-time timestamps.
 */
export const timestamp = (cell: string): bigint => {
	const days = daysFromCivil(fieldOf(cell, 0, 4), fieldOf(cell, 5, 2), fieldOf(cell, 8, 2))
	const seconds = fieldOf(cell, 11, 2) * 3600n + fieldOf(cell, 14, 2) * 60n + fieldOf(cell, 17, 2)
	const fraction = cell.length > 19 ? Str.padEnd(6, "0")(Str.slice(20)(cell)) : "0"
	if (!isDigits(fraction)) {
		throw unreadable(`not an ISO timestamp: ${cell}`)
	}
	return (days * 86_400n + seconds) * 1_000_000n + BigInt(fraction)
}
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export const sha256 = (cell: string): Sha256 => {
	const read = Sha256.fromBytes(bytea(cell))
	if (read.tag === "Refused") {
		throw unreadable("a SHA-256 digest is 32 bytes")
	}
	return read.value
}

/** A `numeric` as numeric_out prints it: a finite Decimal at its display scale. */
export const numeric = (cell: string): Decimal => {
	const read = Decimal.fromText(cell)
	if (read.tag === "Refused") {
		throw unreadable(`numeric is no finite decimal (${read.fault}): ${cell}`)
	}
	return read.value
}

/** A finite PostgreSQL date, in days since 1970-01-01. */
export const date = (cell: string): number =>
	Option.getOrThrowWith(calendar.dateFromText(cell), () => unreadable(`not an ISO date: ${cell}`))

/** A timestamptz result includes +00 under the login's UTC setting. Cursor text omits it. */
const utcSuffix = regex("([0-9])\\+00( BC)?$")

export const timestamp = (cell: string): bigint =>
	Option.getOrThrowWith(calendar.timestampFromText(Str.replace(utcSuffix, "$1$2")(cell)), () =>
		unreadable(`not a UTC timestamp: ${cell}`)
	)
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

/**
 * The items of a composite's or an array's text form between `open` and `close`, split at its outermost commas, each
 * unquoted (a quoted item's `\\` and `\"` and its doubled `""` read back). An empty unquoted item of a record is NULL,
 * which grizzle's values never hold.
 */
const items = (
	cell: string,
	open: string,
	close: string,
	what: string,
	nullWord: string
): ReadonlyArray<string> => {
	if (!Str.startsWith(open)(cell) || !Str.endsWith(close)(cell)) {
		throw unreadable(`${what} is in ${open}…${close}: ${cell}`)
	}
	const body = Str.slice(1, -1)(cell)
	const out: Array<string> = []
	if (body === "") {
		return out
	}
	let item = ""
	let quoted = false
	let wasQuoted = false
	for (let i = 0; i < body.length; i++) {
		const ch = body[i] ?? ""
		if (quoted) {
			if (ch === "\\") {
				item += body[i + 1] ?? ""
				i++
			} else if (ch === '"' && body[i + 1] === '"') {
				item += '"'
				i++
			} else if (ch === '"') {
				quoted = false
			} else {
				item += ch
			}
		} else if (ch === '"') {
			quoted = true
			wasQuoted = true
		} else if (ch === ",") {
			if (item === nullWord && !wasQuoted) {
				throw unreadable(`${what} holds NULL`)
			}
			out.push(item)
			item = ""
			wasQuoted = false
		} else {
			item += ch
		}
	}
	if (item === nullWord && !wasQuoted) {
		throw unreadable(`${what} holds NULL`)
	}
	out.push(item)
	return out
}

/** A composite value's text (`record_out`): its fields' texts in order. */
export const record = (cell: string): ReadonlyArray<string> =>
	items(cell, "(", ")", "a composite value", "")

/** A one-dimensional array's text (`array_out`): its elements' texts in order; an empty array has none. */
export const array = (cell: string): ReadonlyArray<string> =>
	items(cell, "{", "}", "an array", "NULL")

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

/** A `float4`'s binary form. */
export const writeFloat4 = (value: number): Uint8Array => fixed(4, (v) => v.setFloat32(0, value))

/** A `date`'s binary form from days since the Unix epoch. */
export const writeDate = (days: number): Uint8Array =>
	fixed(4, (v) => v.setInt32(0, days - pgEpochDays))

/** A `float8`'s binary form. */
export const writeFloat8 = (value: number): Uint8Array => fixed(8, (v) => v.setFloat64(0, value))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * A one-dimensional array's binary form (`array_send`): its dimension count (0 for the empty array, else 1), its flags
 * (0: no element is NULL), its element type's OID, then for one dimension its length and lower bound 1 and each element
 * as its length and its binary form. No element is NULL, so none is written as one.
 */
export const writeArray = (elements: ReadonlyArray<Uint8Array>, elementOid: number): Uint8Array => {
	const header = elements.length === 0 ? 12 : 20
	const out = new Uint8Array(Arr.reduce(elements, header, (n, e) => n + 4 + e.byteLength))
	const v = new DataView(out.buffer)
	v.setInt32(0, elements.length === 0 ? 0 : 1)
	v.setInt32(4, 0)
	v.setUint32(8, elementOid)
	if (elements.length > 0) {
		v.setInt32(12, elements.length)
		v.setInt32(16, 1)
	}
	let at = header
	for (const e of elements) {
		v.setInt32(at, e.byteLength)
		out.set(e, at + 4)
		at += 4 + e.byteLength
	}
	return out
}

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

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
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
