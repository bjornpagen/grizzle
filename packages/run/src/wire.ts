/**
 * The wire codec library generated codecs call: monomorphic readers of PostgreSQL's binary send formats (results,
 * records, arrays), writers of binary values for parameters and PGCOPY streams, and the quoting of text-format array
 * and record literals. Each reader takes one cell's bytes and returns its value; none allocates beyond its result.
 *
 * Formats: PostgreSQL 19 `*send` / `*recv` functions (src/backend/utils/adt), COPY's binary format (docs, COPY,
 * "Binary Format"). A reader throws WireUnreadable only on bytes the server cannot have sent for the type, which the
 * runtime reports as a defect.
 */

/** Bytes a reader cannot have been sent for its type: a defect of the generated module or of the server. */
export class WireUnreadable extends Error {
	override readonly name = "WireUnreadable"
}

const view = (cell: Uint8Array): DataView => new DataView(cell.buffer, cell.byteOffset, cell.byteLength)

const sized = (cell: Uint8Array, bytes: number, type: string): DataView => {
	if (cell.byteLength !== bytes) throw new WireUnreadable(`${type} is ${bytes} bytes, not ${cell.byteLength}`)
	return view(cell)
}

const utf8 = new TextDecoder("utf-8", { fatal: true })
const utf8Out = new TextEncoder()

/** Microseconds from the Unix epoch to PostgreSQL's (2000-01-01 00:00:00 UTC). */
const pgEpochMicros = 946_684_800_000_000n

// --- readers ----------------------------------------------------------------------------------------------------

export const bool = (cell: Uint8Array): boolean => sized(cell, 1, "bool").getUint8(0) !== 0
export const int2 = (cell: Uint8Array): number => sized(cell, 2, "int2").getInt16(0)
export const int4 = (cell: Uint8Array): number => sized(cell, 4, "int4").getInt32(0)
export const int8 = (cell: Uint8Array): bigint => sized(cell, 8, "int8").getBigInt64(0)
export const float8 = (cell: Uint8Array): number => sized(cell, 8, "float8").getFloat64(0)
export const text = (cell: Uint8Array): string => utf8.decode(cell)
export const bytea = (cell: Uint8Array): Uint8Array => cell.slice()

/** A `timestamp` as microseconds since the Unix epoch (grizzle's instants; no time zone is ever involved). */
export const timestamp = (cell: Uint8Array): bigint => sized(cell, 8, "timestamp").getBigInt64(0) + pgEpochMicros

/** A `date` as days since the Unix epoch. */
export const date = (cell: Uint8Array): number => sized(cell, 4, "date").getInt32(0) + 10_957

/** A `uuid` in its canonical lower-case hyphenated text. */
export const uuid = (cell: Uint8Array): string => {
	sized(cell, 16, "uuid")
	const hex = cell.toHex()
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

const numericPositive = 0x0000
const numericNegative = 0x4000

/**
 * A `numeric` as its canonical decimal text: optional `-`, integer digits without leading zeros (`0` when none), and
 * exactly `dscale` fraction digits, as PostgreSQL's numeric_out prints it. NaN and the infinities are refused: grizzle's
 * numerics are finite by their domain.
 */
export const numeric = (cell: Uint8Array): string => {
	if (cell.byteLength < 8) throw new WireUnreadable("numeric is at least 8 bytes")
	const v = view(cell)
	const ndigits = v.getInt16(0)
	const weight = v.getInt16(2)
	const sign = v.getUint16(4)
	const dscale = v.getInt16(6)
	if (cell.byteLength !== 8 + ndigits * 2) throw new WireUnreadable("numeric's digits do not fill its cell")
	if (sign !== numericPositive && sign !== numericNegative) throw new WireUnreadable("numeric is NaN or infinite")
	let integer = ""
	for (let i = 0; i <= weight; i++) {
		const digit = i < ndigits ? v.getInt16(8 + i * 2) : 0
		integer += i === 0 ? String(digit) : String(digit).padStart(4, "0")
	}
	if (integer === "") integer = "0"
	let fraction = ""
	for (let i = weight + 1; fraction.length < dscale; i++) {
		const digit = i >= 0 && i < ndigits ? v.getInt16(8 + i * 2) : 0
		fraction += i < 0 ? "0000" : String(digit).padStart(4, "0")
	}
	fraction = fraction.slice(0, dscale)
	const body = dscale > 0 ? `${integer}.${fraction}` : integer
	return sign === numericNegative && /[1-9]/.test(body) ? `-${body}` : body
}

/** A binary record (`record_send`): its fields' cells in order. A NULL field is a defect: grizzle's records hold none. */
export const record = (cell: Uint8Array): ReadonlyArray<Uint8Array> => {
	const v = view(cell)
	const count = v.getInt32(0)
	const fields: Array<Uint8Array> = []
	let at = 4
	for (let i = 0; i < count; i++) {
		const length = v.getInt32(at + 4)
		if (length < 0) throw new WireUnreadable("a record field is NULL")
		at += 8
		fields.push(cell.subarray(at, at + length))
		at += length
	}
	if (at !== cell.byteLength) throw new WireUnreadable("a record's fields do not fill its cell")
	return fields
}

/** A binary one-dimensional array (`array_send`): its elements' cells in order; an empty array has none. */
export const array = (cell: Uint8Array): ReadonlyArray<Uint8Array> => {
	const v = view(cell)
	const dimensions = v.getInt32(0)
	if (dimensions === 0) return []
	if (dimensions !== 1) throw new WireUnreadable(`an array of ${dimensions} dimensions`)
	if (v.getInt32(4) !== 0) throw new WireUnreadable("an array holds NULL")
	const count = v.getInt32(12)
	const elements: Array<Uint8Array> = []
	let at = 20
	for (let i = 0; i < count; i++) {
		const length = v.getInt32(at)
		if (length < 0) throw new WireUnreadable("an array element is NULL")
		at += 4
		elements.push(cell.subarray(at, at + length))
		at += length
	}
	if (at !== cell.byteLength) throw new WireUnreadable("an array's elements do not fill its cell")
	return elements
}

// --- binary writers (parameters and PGCOPY fields) --------------------------------------------------------------

const fixed = (bytes: number, write: (v: DataView) => void): Uint8Array => {
	const out = new Uint8Array(bytes)
	write(new DataView(out.buffer))
	return out
}

export const writeBool = (value: boolean): Uint8Array => Uint8Array.of(value ? 1 : 0)
export const writeInt2 = (value: number): Uint8Array => fixed(2, (v) => v.setInt16(0, value))
export const writeInt4 = (value: number): Uint8Array => fixed(4, (v) => v.setInt32(0, value))
export const writeInt8 = (value: bigint): Uint8Array => fixed(8, (v) => v.setBigInt64(0, value))
export const writeFloat8 = (value: number): Uint8Array => fixed(8, (v) => v.setFloat64(0, value))
export const writeText = (value: string): Uint8Array => utf8Out.encode(value)
export const writeTimestamp = (epochMicros: bigint): Uint8Array =>
	fixed(8, (v) => v.setBigInt64(0, epochMicros - pgEpochMicros))
export const writeUuid = (value: string): Uint8Array => Uint8Array.fromHex(value.replaceAll("-", ""))

const decimal = /^(-?)(\d+)(?:\.(\d+))?$/

/** A finite decimal text as a binary `numeric` (`numeric_recv`'s input), its dscale the text's fraction digits. */
export const writeNumeric = (value: string): Uint8Array => {
	const parts = decimal.exec(value)
	if (parts === null) throw new WireUnreadable(`not a decimal: ${value}`)
	const [, minus = "", integerText = "0", fractionText = ""] = parts
	const integer = integerText.replace(/^0+/, "")
	const intPadded = integer.padStart(Math.ceil(integer.length / 4) * 4, "0")
	const fracPadded = fractionText.padEnd(Math.ceil(fractionText.length / 4) * 4, "0")
	const groups: Array<number> = []
	for (let i = 0; i < intPadded.length; i += 4) groups.push(Number(intPadded.slice(i, i + 4)))
	for (let i = 0; i < fracPadded.length; i += 4) groups.push(Number(fracPadded.slice(i, i + 4)))
	let weight = intPadded.length / 4 - 1
	let first = 0
	while (first < groups.length && groups[first] === 0) {
		first++
		weight--
	}
	let last = groups.length
	while (last > first && groups[last - 1] === 0) last--
	const digits = groups.slice(first, last)
	if (digits.length === 0) weight = 0
	const negative = minus === "-" && digits.length > 0
	return fixed(8 + digits.length * 2, (v) => {
		v.setInt16(0, digits.length)
		v.setInt16(2, weight)
		v.setUint16(4, negative ? numericNegative : numericPositive)
		v.setInt16(6, fractionText.length)
		digits.forEach((d, i) => v.setInt16(8 + i * 2, d))
	})
}

// --- text-format literals ---------------------------------------------------------------------------------------

const quoted = (element: string): string => `"${element.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`

/** A one-dimensional array literal of text-format elements, every element quoted (so none reads as NULL). */
export const arrayLiteral = (elements: ReadonlyArray<string>): string => `{${elements.map(quoted).join(",")}}`

/** A record literal of text-format fields, every field quoted (so none reads as NULL). */
export const recordLiteral = (fields: ReadonlyArray<string>): string => `(${fields.map(quoted).join(",")})`

// --- PGCOPY binary streams --------------------------------------------------------------------------------------

/** The signature, flags and header-extension length that open a PGCOPY binary stream. */
export const copyHeader: Uint8Array = Uint8Array.of(
	0x50, 0x47, 0x43, 0x4f, 0x50, 0x59, 0x0a, 0xff, 0x0d, 0x0a, 0x00,
	0, 0, 0, 0,
	0, 0, 0, 0
)

/** The trailer that closes a PGCOPY binary stream: a field count of -1. */
export const copyTrailer: Uint8Array = Uint8Array.of(0xff, 0xff)

/** One PGCOPY tuple of binary fields (no field is NULL). */
export const copyTuple = (fields: ReadonlyArray<Uint8Array>): Uint8Array => {
	let bytes = 2
	for (const f of fields) bytes += 4 + f.byteLength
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

/** A whole PGCOPY stream of tuples: header, each tuple, trailer. */
export function* copyStream<Row>(rows: Iterable<Row>, fields: (row: Row) => ReadonlyArray<Uint8Array>): Iterable<Uint8Array> {
	yield copyHeader
	for (const row of rows) yield copyTuple(fields(row))
	yield copyTrailer
}
