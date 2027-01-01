/**
 * The wire library generated codecs call: readers of PostgreSQL's text output for results (node-postgres reads every
 * result cell as UTF-8 text, so results are text, never binary), writers of binary values for parameters and PGCOPY
 * streams, and the quoting of text-format array and composite literals. Each reader takes one cell's text.
 *
 * Formats: PostgreSQL 19's `*_out` functions (ISO DateStyle, bytea_output hex), its `*recv` functions and COPY's binary
 * format (docs, COPY, "Binary Format"). A reader throws WireUnreadable only on text the server cannot have sent for the
 * type, which the runtime reports as a defect.
 */
import { Buffer } from "node:buffer"
import { Decimal } from "@bjornpagen/grizzle-text/decimal"
import { Sha256 } from "@bjornpagen/grizzle-text/digest"
import { regex } from "arkregex"
import { Array as Arr, Data, Number as Num, Option, String as Str } from "effect"
import * as calendar from "#run/calendar.ts"
import * as network from "#run/network.ts"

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

/** A natural: an `int8` of the column's CHECK, at least 0 (a negative cell is unreadable). */
export const natural = (cell: string): bigint => {
	const value = int8(cell)
	if (value < 0n) {
		throw unreadable(`a natural is at least 0, not ${cell}`)
	}
	return value
}

/** An integral `numeric` (scale 0), exact at any size. */
export const numericIntegral = (cell: string): bigint => BigInt(integerText(cell, "numeric"))

/**
 * Maximum number of dimensions pgvector's `vector` type accepts.
 *
 * @limitKind published
 * @owner pgvector 0.8.7, src/vector.h VECTOR_MAX_DIM
 * @unit dimensions
 * @scope one `vector(dimensions)` value encoded or decoded over the wire
 * @constraint hard quota
 * @source https://github.com/pgvector/pgvector/blob/v0.8.7/src/vector.h
 * @quote #define VECTOR_MAX_DIM 16000
 * @verified 2026-12-15
 */
export const maxVectorDimensions = 16_000

/** A pgvector vector handed to a writer or encoder: either a `Float32Array` or a readonly array of numbers. */
export type VectorInput = Float32Array | ReadonlyArray<number>

const finiteFloatPattern = regex("^[+-]?(?:[0-9]+(?:\\.[0-9]*)?|\\.[0-9]+)(?:[eE][+-]?[0-9]+)?$")

/** A finite IEEE-754 binary32 component, canonicalizing `-0` to `0`, else WireUnreadable. */
const binary32Component = (value: number, context: string): number => {
	if (!Number.isFinite(value)) {
		throw unreadable(`${context} is non-finite: ${String(value)}`)
	}
	const rounded = Math.fround(value)
	if (!Number.isFinite(rounded) || (value !== 0 && rounded === 0)) {
		throw unreadable(`${context} out of binary32 range: ${String(value)}`)
	}
	return rounded === 0 ? 0 : rounded
}

/** Validates a vector's dimensions and components into canonical finite binary32 numbers (`-0` -> `0`). */
export const vectorValues = (values: VectorInput): ReadonlyArray<number> => {
	if (!Num.between({ minimum: 1, maximum: maxVectorDimensions })(values.length)) {
		throw unreadable(`vector dimensions out of range 1..${maxVectorDimensions}: ${values.length}`)
	}
	const out: Array<number> = []
	for (let i = 0; i < values.length; i++) {
		const raw = values[i]
		if (raw === undefined) {
			throw unreadable(`vector element ${i} is absent`)
		}
		out.push(binary32Component(raw, `vector[${i}]`))
	}
	return out
}

/** A pgvector `vector` from its text output (`[x1,x2,...]`, no spaces, finite binary32 components). */
export const vector = (cell: string): ReadonlyArray<number> => {
	if (!Str.startsWith("[")(cell) || !Str.endsWith("]")(cell)) {
		throw unreadable(`vector is in […] : ${cell}`)
	}
	const inner = Str.slice(1, -1)(cell)
	if (inner === "") {
		throw unreadable("vector cannot be empty")
	}
	const parts = Str.split(inner, ",")
	if (parts.length > maxVectorDimensions) {
		throw unreadable(`vector dimensions exceed ${maxVectorDimensions}: ${parts.length}`)
	}
	return Arr.map(parts, (part, i) => {
		if (!finiteFloatPattern.test(part)) {
			throw unreadable(`vector[${i}] is no finite number: ${part}`)
		}
		const parsed = Num.parse(part)
		return binary32Component(
			Option.getOrThrowWith(parsed, () => unreadable(`vector[${i}] is no number: ${part}`)),
			`vector[${i}]`
		)
	})
}

/** A pgvector `vector` text literal (`[x1,x2,...]`, no spaces, `-0` canonicalized to `0`). */
export const vectorLiteral = (values: VectorInput): string =>
	`[${Arr.join(Arr.map(vectorValues(values), String), ",")}]`

/**
 * A pgvector `vector`'s binary form (`vector_recv` / `vector_send`): 2-byte big-endian `dim`, 2-byte big-endian
 * `unused` (`0`), then `dim` big-endian IEEE-754 binary32 floats (`4 + dim * 4` bytes).
 */
export const writeVector = (values: VectorInput): Uint8Array => {
	const checked = vectorValues(values)
	return fixed(4 + checked.length * 4, (v) => {
		v.setUint16(0, checked.length)
		v.setUint16(2, 0)
		Arr.forEach(checked, (x, i) => v.setFloat32(4 + i * 4, x))
	})
}

/** Reads a pgvector `vector`'s binary form (`vector_send` / `vector_recv`) into finite binary32 numbers. */
export const readVectorBinary = (bytes: Uint8Array): ReadonlyArray<number> => {
	if (bytes.byteLength < 4) {
		throw unreadable(`binary vector shorter than 4-byte header: ${bytes.byteLength}`)
	}
	const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
	const dim = v.getUint16(0)
	const unused = v.getUint16(2)
	if (!Num.between({ minimum: 1, maximum: maxVectorDimensions })(dim)) {
		throw unreadable(`binary vector dimensions out of range 1..${maxVectorDimensions}: ${dim}`)
	}
	if (unused !== 0) {
		throw unreadable(`binary vector unused header field must be 0, not ${unused}`)
	}
	const expectedBytes = 4 + dim * 4
	if (bytes.byteLength !== expectedBytes) {
		throw unreadable(`binary vector length ${bytes.byteLength} does not match ${expectedBytes}`)
	}
	const out: Array<number> = []
	for (let i = 0; i < dim; i++) {
		out.push(binary32Component(v.getFloat32(4 + i * 4), `binary vector[${i}]`))
	}
	return out
}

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
	const hex = Str.slice(2)(cell)
	if (hex.length % 2 !== 0) {
		throw unreadable("bytea is in hex output, \\x and even hex digits")
	}
	const byteLength = hex.length / 2
	if (byteLength === 0) {
		return new Uint8Array(0)
	}
	const out = new Uint8Array(byteLength)
	if (Buffer.from(out.buffer).write(hex, 0, byteLength, "hex") !== byteLength) {
		throw unreadable("bytea is in hex output, \\x and even hex digits")
	}
	return out
}

/** A SHA-256 digest's `bytea` text: exactly 32 bytes. */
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

const endpoint = (bound: string): number =>
	date(Str.startsWith('"')(bound) && Str.endsWith('"')(bound) ? Str.slice(1, -1)(bound) : bound)

/** PostgreSQL emits the discrete canonical [start,end) range. Compare its complete spelling
 * to reject a missing bound, an invalid flag, an out-of-range integer or noncanonical formatting. */
export const int4Range = (cell: string): calendar.Int4Range => {
	const bounds = Str.split(",")(Str.slice(1, -1)(cell))
	if (bounds.length !== 2 || bounds[1] === undefined) {
		throw unreadable("expected two int4 bounds")
	}
	const value = { start: int4(bounds[0]), end: int4(bounds[1]) }
	if (
		!Num.between({ minimum: -2_147_483_648, maximum: 2_147_483_647 })(value.start) ||
		!Num.between({ minimum: -2_147_483_648, maximum: 2_147_483_647 })(value.end) ||
		value.start >= value.end ||
		cell !== calendar.int4RangeOf(value)
	) {
		throw unreadable("expected a finite, nonempty, half-open int4 range")
	}
	return value
}

/** PostgreSQL emits the discrete canonical [start,end) range. Compare its complete spelling
 * to reject a missing bound, an invalid flag, an out-of-range integer or noncanonical formatting. */
export const int8Range = (cell: string): calendar.Int8Range => {
	const bounds = Str.split(",")(Str.slice(1, -1)(cell))
	if (bounds.length !== 2 || bounds[1] === undefined) {
		throw unreadable("expected two int8 bounds")
	}
	const value = { start: int8(bounds[0]), end: int8(bounds[1]) }
	if (
		value.start < -(2n ** 63n) ||
		value.end >= 2n ** 63n ||
		value.start >= value.end ||
		cell !== calendar.int8RangeOf(value)
	) {
		throw unreadable("expected a finite, nonempty, half-open int8 range")
	}
	return value
}

/** PostgreSQL emits the discrete canonical [start,end) range. Compare its complete spelling
 * to reject a missing bound, an invalid flag or noncanonical quoting. */
export const dateRange = (cell: string): calendar.DateRange => {
	const bounds = Str.split(",")(Str.slice(1, -1)(cell))
	if (bounds.length !== 2 || bounds[1] === undefined) {
		throw unreadable("expected two date bounds")
	}
	const value = { start: endpoint(bounds[0]), end: endpoint(bounds[1]) }
	if (value.start >= value.end || cell !== calendar.dateRangeOf(value)) {
		throw unreadable("expected a finite, nonempty, half-open date range")
	}
	return value
}

/** A timestamptz result includes +00 under the login's UTC setting. Cursor text omits it. */
const utcSuffix = regex("([0-9])\\+00( BC)?$")

export const timestamp = (cell: string): bigint =>
	Option.getOrThrowWith(calendar.timestampFromText(Str.replace(utcSuffix, "$1$2")(cell)), () =>
		unreadable(`not a UTC timestamp: ${cell}`)
	)

const quotedTimestamp = (bound: string): bigint => {
	if (bound.length < 2 || !Str.startsWith('"')(bound) || !Str.endsWith('"')(bound)) {
		throw unreadable("expected a quoted UTC timestamp bound")
	}
	return timestamp(Str.slice(1, -1)(bound))
}

/** PostgreSQL emits `["start","end")` for a finite half-open `tstzrange` under ISO/UTC. Compare the
 * complete spelling against PostgreSQL's output and cursor text to reject non-half-open or malformed ranges. */
export const timestampRange = (cell: string): calendar.TimestampRange => {
	const bounds = Str.split(",")(Str.slice(1, -1)(cell))
	if (bounds.length !== 2 || bounds[1] === undefined) {
		throw unreadable("expected two timestamp bounds")
	}
	const value = { start: quotedTimestamp(bounds[0]), end: quotedTimestamp(bounds[1]) }
	if (
		value.start >= value.end ||
		(cell !== calendar.pgTimestampRangeOf(value) && cell !== calendar.timestampRangeOf(value))
	) {
		throw unreadable("expected a finite, nonempty, half-open timestamp range")
	}
	return value
}

const findNext = (cell: string, needle: string, from: number, end: number): number => {
	const found = Str.indexOf(cell, needle, from)
	return Option.isSome(found) && found.value < end ? found.value : end
}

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
	const end = cell.length - 1
	const out: Array<string> = []
	if (end <= 1) {
		return out
	}
	let item = ""
	const chunks: Array<string> = []
	const append = (part: string): void => {
		if (part.length === 0) {
			return
		}
		if (chunks.length > 0) {
			chunks.push(part)
		} else if (item.length === 0) {
			item = part
		} else {
			chunks.push(item, part)
		}
	}
	const finishItem = (wasQuoted: boolean): void => {
		const value = chunks.length === 0 ? item : Arr.join(chunks, "")
		if (value === nullWord && !wasQuoted) {
			throw unreadable(`${what} holds NULL`)
		}
		out.push(value)
		item = ""
		chunks.length = 0
	}
	let i = 1
	let quoted = false
	let wasQuoted = false
	let nextQuote = -1
	let nextComma = -1
	let nextBackslash = -1
	while (i < end) {
		if (quoted) {
			if (nextBackslash < i) {
				nextBackslash = findNext(cell, "\\", i, end)
			}
			if (nextQuote < i) {
				nextQuote = findNext(cell, '"', i, end)
			}
			const stop = nextBackslash < nextQuote ? nextBackslash : nextQuote
			if (stop > i) {
				append(Str.slice(cell, i, stop))
			}
			if (stop >= end) {
				i = end
				break
			}
			if (stop === nextBackslash) {
				if (stop + 1 < end) {
					append(Str.slice(cell, stop + 1, stop + 2))
					i = stop + 2
				} else {
					i = end
				}
			} else if (stop + 1 < end && cell[stop + 1] === '"') {
				append('"')
				i = stop + 2
			} else {
				quoted = false
				i = stop + 1
			}
		} else {
			if (nextQuote < i) {
				nextQuote = findNext(cell, '"', i, end)
			}
			if (nextComma < i) {
				nextComma = findNext(cell, ",", i, end)
			}
			const stop = nextQuote < nextComma ? nextQuote : nextComma
			if (stop > i) {
				append(Str.slice(cell, i, stop))
			}
			if (stop >= end) {
				i = end
				break
			}
			if (stop === nextQuote) {
				quoted = true
				wasQuoted = true
				i = stop + 1
			} else {
				finishItem(wasQuoted)
				wasQuoted = false
				i = stop + 1
			}
		}
	}
	if (quoted) {
		throw unreadable(`${what} has an unclosed quote`)
	}
	finishItem(wasQuoted)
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
export const writeFloat4 = (value: number): Uint8Array => {
	const rounded = Math.fround(value)
	if ((Number.isFinite(value) && !Number.isFinite(rounded)) || (value !== 0 && rounded === 0)) {
		throw unreadable(`float4 out of binary32 range: ${value}`)
	}
	return fixed(4, (v) => v.setFloat32(0, rounded === 0 ? 0 : rounded))
}

/** A `date`'s binary form from days since the Unix epoch. */
export const writeDate = (days: number): Uint8Array =>
	fixed(4, (v) => v.setInt32(0, days - pgEpochDays))

/** PostgreSQL range_send writes the inclusive-lower flag, then two length-prefixed int4send values. */
export const writeInt4Range = (value: calendar.Int4Range): Uint8Array =>
	fixed(17, (v) => {
		v.setUint8(0, 2)
		v.setInt32(1, 4)
		v.setInt32(5, value.start)
		v.setInt32(9, 4)
		v.setInt32(13, value.end)
	})

/** PostgreSQL range_send writes the inclusive-lower flag, then two length-prefixed int8send values. */
export const writeInt8Range = (value: calendar.Int8Range): Uint8Array =>
	fixed(25, (v) => {
		v.setUint8(0, 2)
		v.setInt32(1, 8)
		v.setBigInt64(5, value.start)
		v.setInt32(13, 8)
		v.setBigInt64(17, value.end)
	})

/** PostgreSQL range_send writes the inclusive-lower flag, then two length-prefixed date_send values. */
export const writeDateRange = (value: calendar.DateRange): Uint8Array =>
	fixed(17, (v) => {
		v.setUint8(0, 2)
		v.setInt32(1, 4)
		v.setInt32(5, value.start - pgEpochDays)
		v.setInt32(9, 4)
		v.setInt32(13, value.end - pgEpochDays)
	})

/** PostgreSQL range_send writes the inclusive-lower flag, then two length-prefixed timestamptz_send values. */
export const writeTimestampRange = (value: calendar.TimestampRange): Uint8Array =>
	fixed(25, (v) => {
		v.setUint8(0, 2)
		v.setInt32(1, 8)
		v.setBigInt64(5, value.start - pgEpochMicros)
		v.setInt32(13, 8)
		v.setBigInt64(17, value.end - pgEpochMicros)
	})

/** A `float8`'s binary form. */
export const writeFloat8 = (value: number): Uint8Array =>
	fixed(8, (v) => v.setFloat64(0, value === 0 ? 0 : value))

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

/** A `text`'s binary form: its UTF-8 bytes. */
export const writeText = (value: string): Uint8Array => utf8Out.encode(value)

/** A `timestamp`'s binary form from microseconds since the Unix epoch. */
export const writeTimestamp = (epochMicros: bigint): Uint8Array =>
	fixed(8, (v) => v.setBigInt64(0, epochMicros - pgEpochMicros))

/** A `uuid`'s binary form from its hyphenated text. */
export const writeUuid = (value: string): Uint8Array =>
	Uint8Array.fromHex(Str.replaceAll("-", "")(value))

/** An `inet`'s binary form (`network_recv` / `inet_send`). */
export const writeInet = (value: string): Uint8Array => {
	const read = network.parseInet(value)
	if (read.tag === "Refused") {
		throw unreadable(`not an inet: ${value}`)
	}
	return network.encodeNetwork(read.value)
}

/** A `cidr`'s binary form (`network_recv` / `cidr_send`), requiring zero host bits past the prefix length. */
export const writeCidr = (value: string): Uint8Array => {
	const read = network.parseCidr(value)
	if (read.tag === "Refused") {
		throw unreadable(`not a cidr (${read.fault}): ${value}`)
	}
	return network.encodeNetwork(read.value)
}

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
