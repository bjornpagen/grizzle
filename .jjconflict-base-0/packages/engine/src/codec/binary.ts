/**
 * The binary format of every relation input's column, a hot path: each column of an input travels as one array in
 * PostgreSQL's array binary format (src/backend/utils/adt/arrayfuncs.c array_send, array_recv), one dimension, no NULL,
 * each element in its base type's binary format, written from the admitted host value (scalar/values/identity.ts
 * CarrierHost), never from its text. The statement reads it as `$n::<domain or column>[]` with no other cast
 * (sql/print.ts printArrayColumn), so PostgreSQL receives the whole array inside Bind (tcop/postgres.c
 * exec_bind_message, format 1: the parameter type's typreceive over the whole buffer): array_recv reads the header,
 * then each element by its element type's receive function (ReadArrayBinary); a refinement's domain's is domain_recv
 * (utils/adt/domains.c), the base's receive then domain_check_input, so every element is checked against the domain's
 * NOT NULL and CHECKs as the parameter is bound, whatever its base.
 *
 * The header names the base type's built-in OID (pg_type.dat). array_recv refuses a header OID other than the
 * parameter's element type only where both are built-in (42804), and otherwise reads every element as the parameter's
 * element type: a plain built-in column's array names exactly its type's OID, and a domain's, a set's, a variant's or a
 * vector's names its base's, which it accepts. The driver sends a Uint8Array parameter with format code 1 and every
 * other as text (pg-protocol's serializer, `writeValues`), so one statement mixes the two.
 *
 * Each array is measured before it is allocated, against the three bounds PostgreSQL 19 receives it under, and refused
 * past any as its column's bound (ir/products.ts LiteralBound) before a byte of it is written: its count of elements,
 * past which array_recv refuses it whatever its bytes (maxArrayElements); its bytes, past the longest message
 * PostgreSQL reads (messageMaxBytes), which no placeholder carries; and the bytes of the array array_recv builds of it,
 * each element as its receive function holds it (Held), aligned, past the largest allocation (maxArrayHeldBytes), which
 * an array of short elements passes under a message that fits.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { utf8Length, writeUtf8 } from "@bjornpagen/grizzle-text/utf8"
import { encodeFailure, slotPlace } from "#compiler/codec/fault.ts"
import { carrierSpecOf } from "#compiler/codec/scalar.ts"
import { nominal } from "#compiler/core/brand.ts"
import type { CodecFault, EncodingFailure } from "#compiler/core/errors.ts"
import { int4Max } from "#compiler/core/integers.ts"
import { sha256Hex } from "#compiler/core/sha256.ts"
import { wellFormed } from "#compiler/core/text.ts"
import {
	maxArrayElements,
	maxArrayHeldBytes,
	type ArrayMeasure,
	type BoundParam,
	type MeasuredArray,
	messageMaxBytes,
	type Param,
	type ParamBinary,
	type StagedColumn,
	type WireOut
} from "#compiler/core/wire.ts"
import { int8Exact } from "#compiler/ir/carriers.ts"
import { type Codebook, codeOf, variantLayout } from "#compiler/ir/codes.ts"
import { type CalendarDate, dayNumber } from "#compiler/ir/date.ts"
import type { ArrayExcess, LiteralBound, StageBound } from "#compiler/ir/products.ts"
import {
	baseOf,
	type Carrier,
	isFloatType,
	type PlainType,
	type ScalarType
} from "#compiler/ir/scalar.ts"
import type { AdmittedBytes } from "#compiler/scalar/values/bytes.ts"
import type { Numeric } from "#compiler/scalar/values/decimal.ts"
import {
	admitted,
	type CarrierHost,
	type CarrierSpec,
	type SpecOf,
	type VariantValue
} from "#compiler/scalar/values/identity.ts"
import type { Money } from "#compiler/scalar/values/money.ts"
import { netFamilyCode, netValueOf } from "#compiler/scalar/values/net.ts"
import type { RangeValue } from "#compiler/scalar/values/range.ts"

/** A binary parameter, minted by the array writer of this module alone. */
const binary = nominal<Uint8Array<ArrayBuffer>, ParamBinary>()

/**
 * The width of each Int32 field of the array binary format: the dimension count, the flags, the element type, each
 * dimension's length and lower bound, and each element's length (array_send); and of a record's column count, each
 * column's type and length (rowtypes.c record_send).
 *
 * @formatConstant an Int32 field of the array and record binary formats
 */
const int32Bytes = 4

/**
 * The width of an Int16 field: int2's value, a numeric's header and digit fields, a vector's dimension and unused field.
 *
 * @formatConstant an Int16 field of the binary formats
 */
const int16Bytes = 2

/**
 * The width of an Int64 field: int8's and money's value.
 *
 * @formatConstant an Int64 field of the binary formats
 */
const int64Bytes = 8

/**
 * The Int32 fields before a one-dimensional array's elements: its dimension count, its flags, its element type, and its
 * one dimension's length and lower bound.
 *
 * @formatConstant the header fields of a one-dimensional array in the array binary format
 */
const dimensionedFields = 5

/**
 * The Int32 fields of an empty array: its dimension count, its flags and its element type, as it has no dimension.
 *
 * @formatConstant the header fields of an empty array in the array binary format
 */
const emptyFields = 3

/**
 * The lower bound of every array grizzle sends, PostgreSQL's default.
 *
 * @formatConstant the array binary format's default lower bound
 */
const lowerBound = 1

/**
 * The bytes of an array's header in the array binary format: an empty array's, or a dimensioned one's of `count`
 * elements.
 */
export const arrayHeaderBytes = (count: number): number =>
	(count === 0 ? emptyFields : dimensionedFields) * int32Bytes

/** The bytes one element of `length` bytes adds to an array in the array binary format: its length, then itself. */
export const arrayElementBytes = (length: number): number => int32Bytes + length

/**
 * The bytes in front of a one-dimensional array's data in memory, an array of no NULL: ARR_OVERHEAD_NONULLS(1),
 * `MAXALIGN(sizeof(ArrayType) + 2 * sizeof(int) * (ndims))` (utils/array.h), its ArrayType header's four Int32 fields
 * and its one dimension's length and lower bound, 24 bytes, a multiple of MAXALIGN's 8.
 *
 * @formatConstant array.h ARR_OVERHEAD_NONULLS(1): an ArrayType's 16 bytes and one dimension's 8
 */
const arrayOverheadBytes = 24

/**
 * The alignment PostgreSQL gives a type's values, pg_type's typalign in bytes ('c' 1, 's' 2, 'i' 4, 'd' 8): an array's
 * element and a tuple's attribute start at a multiple of it.
 */
type Alignment = 1 | 2 | 4 | 8

/** `bytes` rounded up to a multiple of `align` (c.h TYPEALIGN). */
const aligned = (bytes: number, align: Alignment): number => Math.ceil(bytes / align) * align

/**
 * The header of a varlena held in memory, its 4-byte length word (VARHDRSZ): every varlena a receive function returns
 * has it, which a tuple converts to the 1-byte header (VARHDRSZ_SHORT) where its data fits one (VARATT_CAN_MAKE_SHORT).
 *
 * @formatConstant varatt.h VARHDRSZ and VARHDRSZ_SHORT
 */
const varlenaHeader = { long: 4, short: 1 } as const

/**
 * The longest varlena a 1-byte header holds, its header included (varatt.h VARATT_SHORT_MAX, 0x7F).
 *
 * @formatConstant varatt.h VARATT_SHORT_MAX
 */
const shortVarlenaMax = 0x7f

/**
 * How PostgreSQL holds one element it received, the datum its receive function returns, which array_recv's
 * ReadArrayBinary sums, each aligned to its type, and record_recv's heap_form_tuple places as an attribute:
 *
 * - fixed: a type of `bytes` bytes (typlen above 0), at its alignment;
 * - varlena: a type of variable length (typlen -1), its VARSIZE, its 4-byte header included, from the value and its
 *   element's length on the wire (`wire`), at its alignment. Every varlena type grizzle sends is packable (typstorage
 *   other than 'p'), so a tuple holds one that fits a 1-byte header under it, unaligned.
 */
type Held<V> = FixedHeld | VarlenaHeld<V>

interface FixedHeld {
	readonly kind: "fixed"
	readonly bytes: number
	readonly align: Alignment
}

interface VarlenaHeld<V> {
	readonly kind: "varlena"
	readonly align: Alignment
	readonly bytes: (value: V, wire: number) => number
}

/**
 * A varlena at `align` whose datum is its element's bytes on the wire and `more`: its 4-byte header, and any field its
 * wire form omits or adds.
 */
const wirePlus = (align: Alignment, more: number): VarlenaHeld<unknown> => ({
	kind: "varlena",
	align,
	bytes: (_, wire) => wire + more
})

/** A varlena at `align` whose every datum is `bytes` long, its header included. */
const varlenaOf = (align: Alignment, bytes: number): VarlenaHeld<unknown> => ({
	kind: "varlena",
	align,
	bytes: () => bytes
})

/** The bytes an element of `wire` bytes on the wire takes in its array's data: its datum, aligned (ReadArrayBinary). */
const heldElementBytes = <V>(held: Held<V>, value: V, wire: number): number => {
	switch (held.kind) {
		case "fixed":
			return aligned(held.bytes, held.align)
		case "varlena":
			return aligned(held.bytes(value, wire), held.align)
	}
}

/**
 * The offset after an attribute of a tuple's data at `offset`, of the datum `held` holds of `value` (heaptuple.c
 * heap_compute_data_size): a fixed one aligned, then its bytes; a varlena that fits a 1-byte header under it with no
 * alignment; any other aligned, then its bytes.
 */
const placedAttribute = <V>(offset: number, held: Held<V>, value: V, wire: number): number => {
	switch (held.kind) {
		case "fixed":
			return aligned(offset, held.align) + held.bytes
		case "varlena": {
			const bytes = held.bytes(value, wire)
			const short = bytes - varlenaHeader.long + varlenaHeader.short
			return short <= shortVarlenaMax ? offset + short : aligned(offset, held.align) + bytes
		}
	}
}

/** Where an element is written: the array's bytes, a view over them, and the offset the next field takes. */
class BinaryOut implements WireOut {
	readonly bytes: Uint8Array<ArrayBuffer>
	readonly #view: DataView
	at = 0

	constructor(length: number) {
		this.bytes = new Uint8Array(length)
		this.#view = new DataView(this.bytes.buffer)
	}

	byte(n: number): void {
		this.#view.setUint8(this.at, n)
		this.at += 1
	}

	int16(n: number): void {
		this.#view.setInt16(this.at, n)
		this.at += int16Bytes
	}

	int32(n: number): void {
		this.#view.setInt32(this.at, n)
		this.at += int32Bytes
	}

	int64(n: bigint): void {
		this.#view.setBigInt64(this.at, n)
		this.at += int64Bytes
	}

	float32(n: number): void {
		this.#view.setFloat32(this.at, n)
		this.at += int32Bytes
	}

	float64(n: number): void {
		this.#view.setFloat64(this.at, n)
		this.at += int64Bytes
	}

	raw(bytes: Uint8Array): void {
		this.bytes.set(bytes, this.at)
		this.at += bytes.length
	}
}

/** A write that refused nothing, the one value every element's write but a bytes value's answers. */
const written: Result.Result<void, CodecFault> = Object.freeze(Result.ok(undefined))

/** A staged element's write that refused nothing (core/wire.ts StagedColumn `write`). */
const elementWritten: Result.Result<void, EncodingFailure> = Object.freeze(Result.ok(undefined))

/**
 * One element type's binary format: `oid`, the built-in OID of the base type its array's header names (0, InvalidOid,
 * for an extension's type, which has none and whose array array_recv reads by its parameter's element type); `bytes`,
 * the length of a value's element, which `write` writes exactly; `held`, how PostgreSQL holds the element once its
 * receive function has read it (Held); and `write`, the value's bytes at `out`'s offset, which refuses only a bytes
 * value its caller changed since admission.
 */
export interface ElementSend<V> {
	readonly oid: number
	readonly bytes: (value: V) => number
	readonly held: Held<V>
	readonly write: (value: V, out: WireOut) => Result.Result<void, CodecFault>
	readonly stage: StagedSends<V>
}

/**
 * How a session's stage holds an element's values (write/program/stages.ts), a column of a pg_catalog type each: the
 * element's own bytes in one column (`whole`), or a variant's attributes, a column each, NULL where its arm holds none
 * (`attributes`, variantParts), which the stage's reader builds back into the variant's row.
 */
export type StagedSends<V> =
	| { readonly kind: "whole" }
	| { readonly kind: "attributes"; readonly attributes: NonEmptyReadonlyArray<AttributeSend<V>> }

/** The stage of an element held whole (StagedSends). */
const heldWhole = Object.freeze({ kind: "whole" } as const)

/** The element of a type of a fixed length, held as it is sent, whose write refuses nothing. */
type FixedSend<V> = ElementSend<V> & { readonly held: FixedHeld }

/** An element of a fixed length `length`, held at `align`, whose write refuses nothing. */
const fixed = <V>(
	oid: number,
	length: number,
	align: Alignment,
	write: (value: V, out: WireOut) => void
): FixedSend<V> => ({
	oid,
	stage: heldWhole,
	bytes: () => length,
	held: { kind: "fixed", bytes: length, align },
	write: (value, out) => {
		write(value, out)
		return written
	}
})

/**
 * The OIDs of the base types grizzle sends, each its pg_type.dat entry's: built-in, so array_recv and record_recv
 * compare them exactly against a built-in parameter or attribute type.
 *
 * @formatConstant pg_type.dat's OIDs of the base types the binary arrays name
 */
const oids = {
	bool: 16,
	bytea: 17,
	int8: 20,
	int2: 21,
	int4: 23,
	text: 25,
	float4: 700,
	float8: 701,
	money: 790,
	inet: 869,
	cidr: 650,
	date: 1082,
	bit: 1560,
	numeric: 1700,
	record: 2249,
	uuid: 2950,
	int4range: 3904,
	daterange: 3912,
	int8range: 3926,
	extension: 0
} as const

const boolSend = fixed<boolean>(oids.bool, 1, 1, (v, out) => out.byte(v ? 1 : 0))
const int2Send = fixed<number>(oids.int2, int16Bytes, 2, (v, out) => out.int16(v))
const int4Send = fixed<number>(oids.int4, int32Bytes, 4, (v, out) => out.int32(v))
const int8Send = fixed<bigint>(oids.int8, int64Bytes, 8, (v, out) => out.int64(v))

/**
 * The days before 2000-01-01 since 0001-01-01: PostgreSQL's date is its days after 2000-01-01 (POSTGRES_EPOCH_JDATE),
 * date_recv's Int32.
 */
const postgresEpochDay = dayNumber("2000-01-01")

const dateSend = fixed<CalendarDate>(oids.date, int32Bytes, 4, (v, out) =>
	out.int32(dayNumber(v) - postgresEpochDay)
)

/**
 * The flag of a range's inclusive lower bound (utils/rangetypes.h RANGE_LB_INC), the one flag every range grizzle
 * holds carries: each is half-open, `[start,end)`, both bounds finite, so range_recv reads both bounds after it.
 *
 * @formatConstant rangetypes.h RANGE_LB_INC
 */
const lowerInclusive = 0x02

/**
 * The bytes in front of a range's bounds in memory, its RangeType header: its varlena header and its range type's OID.
 *
 * @formatConstant rangetypes.h RangeType: vl_len_ and rangetypid, an Int32 each
 */
const rangeHeaderBytes = 8

/**
 * A range over endpoints of `endpoint`'s format (range_send): its flags, then each bound's length and bytes. It is held
 * as range_serialize lays it out, its RangeType header, each bound aligned to its endpoint's type, then its flags byte,
 * at the range type's own alignment `align` (pg_type.dat typalign).
 */
const rangeSend = <E>(
	oid: number,
	endpoint: FixedSend<E>,
	align: Alignment
): ElementSend<RangeValue<E>> => ({
	oid,
	stage: heldWhole,
	bytes: (v) => 1 + int32Bytes + endpoint.bytes(v.start) + int32Bytes + endpoint.bytes(v.end),
	held: varlenaOf(
		align,
		aligned(
			aligned(rangeHeaderBytes, endpoint.held.align) + endpoint.held.bytes,
			endpoint.held.align
		) +
			endpoint.held.bytes +
			1
	),
	write: (v, out) => {
		out.byte(lowerInclusive)
		out.int32(endpoint.bytes(v.start))
		endpoint.write(v.start, out)
		out.int32(endpoint.bytes(v.end))
		endpoint.write(v.end, out)
		return written
	}
})

/**
 * The sign words of numeric's binary format (utils/adt/numeric.c NUMERIC_POS, NUMERIC_NEG, NUMERIC_NAN, NUMERIC_PINF,
 * NUMERIC_NINF), which numeric_recv reads.
 *
 * @formatConstant numeric.c's sign words
 */
const numericSign = {
	positive: 0x0000,
	negative: 0x4000,
	nan: 0xc000,
	infinity: 0xd000,
	negativeInfinity: 0xf000
} as const

/**
 * numeric's digit base, NBASE, and its decimal digits, DEC_DIGITS: a numeric's digits are base-10000 digits, the first
 * of weight `weight`, each later one a power of NBASE lower.
 *
 * @formatConstant numeric.c NBASE and DEC_DIGITS
 */
const nbase = { value: 10_000n, digits: 4 } as const

/**
 * A finite decimal's base-NBASE digits and weight, `coefficient / 10^scale` (numeric_send's ndigits, weight and
 * digits): the coefficient scaled to whole NBASE digits past the point, then cut into digits most significant first,
 * the trailing zero digits dropped, which no value needs; zero is no digit and weight 0, as make_result stores it.
 */
const baseDigits = (
	coefficient: bigint,
	scale: number
): { readonly weight: number; readonly digits: ReadonlyArray<number> } => {
	const fractionDigits = Math.ceil(scale / nbase.digits)
	let rest = coefficient * 10n ** BigInt(fractionDigits * nbase.digits - scale)
	const digits: Array<number> = []
	while (rest > 0n) {
		digits.push(Number(rest % nbase.value))
		rest /= nbase.value
	}
	digits.reverse()
	const weight = digits.length === 0 ? 0 : digits.length - 1 - fractionDigits
	let end = digits.length
	while (end > 0 && digits[end - 1] === 0) {
		end--
	}
	return { weight, digits: digits.slice(0, end) }
}

/** The bytes of a numeric of `n` digits: its four Int16 header fields, then its digits. */
const numericBytes = (n: number): number => (4 + n) * int16Bytes

/**
 * The display scale and weights a numeric holds under its short header, NUMERIC_SHORT (numeric.c
 * NUMERIC_SHORT_DSCALE_MAX, NUMERIC_SHORT_WEIGHT_MIN and NUMERIC_SHORT_WEIGHT_MAX), and the bytes it saves against
 * the long one, NUMERIC_HDRSZ less NUMERIC_HDRSZ_SHORT: its Int16 weight word.
 *
 * @formatConstant numeric.c's short numeric header
 */
const shortNumeric = { scaleMax: 63, weightMin: -64, weightMax: 63, saved: int16Bytes } as const

/**
 * The weight of a finite numeric's first base-NBASE digit, `coefficient / 10^scale` (`baseDigits`' weight, worked out
 * from the coefficient's decimal digits alone): its leading decimal digit's power of ten, floored to NBASE's; zero's 0,
 * as make_result stores it.
 */
const numericWeight = (coefficient: bigint, scale: number): number =>
	coefficient === 0n ? 0 : Math.floor((coefficient.toString().length - scale - 1) / nbase.digits)

/**
 * How a numeric is held once numeric_recv reads it (make_result): its varlena header, then two Int16 header words where
 * the wire has four (its digit count, weight, sign and display scale), then its digits, one header word less under the
 * short header (`shortNumeric`), which a value of display scale `dscale` and weight `weight` takes, and NaN and the
 * infinities always.
 */
const numericHeld = (wire: number, dscale: number, weight: number): number =>
	wire +
	varlenaHeader.long -
	2 * int16Bytes -
	(dscale <= shortNumeric.scaleMax &&
	weight >= shortNumeric.weightMin &&
	weight <= shortNumeric.weightMax
		? shortNumeric.saved
		: 0)

/** A finite numeric's element (numeric_send): ndigits, weight, sign, dscale `scale`, then its base-NBASE digits. */
const writeFinite = (negative: boolean, coefficient: bigint, scale: number, out: WireOut): void => {
	const { weight, digits } = baseDigits(coefficient, scale)
	out.int16(digits.length)
	out.int16(weight)
	out.int16(negative ? numericSign.negative : numericSign.positive)
	out.int16(scale)
	for (const digit of digits) {
		out.int16(digit)
	}
}

/** A special numeric's element: no digit, weight 0, its sign word, dscale 0. */
const writeSpecial = (sign: number, out: WireOut): void => {
	out.int16(0)
	out.int16(0)
	out.int16(sign)
	out.int16(0)
}

/**
 * A Numeric's element: its parts' value at dscale its least scale, as numeric_in reads its one text (numeric_out of
 * trim_scale), so the value received is the one the text would give, NaN and the infinities among them; held at the
 * greater of its own scale and `leastScale` (`numericLeastScale`).
 */
const numericSend = (leastScale: number): ElementSend<Numeric> => ({
	oid: oids.numeric,
	stage: heldWhole,
	bytes: (v) =>
		numericBytes(
			v.parts.kind === "finite"
				? baseDigits(v.parts.coefficient, v.parts.minScale).digits.length
				: 0
		),
	held: {
		kind: "varlena",
		align: 4,
		bytes: (v, wire) =>
			v.parts.kind === "finite"
				? numericHeld(
						wire,
						Math.max(v.parts.minScale, leastScale),
						numericWeight(v.parts.coefficient, v.parts.minScale)
					)
				: numericHeld(wire, 0, 0)
	},
	write: (v, out) => {
		const parts = v.parts
		switch (parts.kind) {
			case "finite":
				writeFinite(parts.negative, parts.coefficient, parts.minScale, out)
				return written
			case "nan":
				writeSpecial(numericSign.nan, out)
				return written
			case "infinity":
				writeSpecial(numericSign.infinity, out)
				return written
			case "-infinity":
				writeSpecial(numericSign.negativeInfinity, out)
				return written
		}
	}
})

/** An integer's numeric element, at dscale 0: an integer numeric's, numeric(p, 0), and a wide exact integer's. */
const integerNumericSend: ElementSend<bigint> = {
	oid: oids.numeric,
	stage: heldWhole,
	bytes: (v) => numericBytes(baseDigits(v < 0n ? -v : v, 0).digits.length),
	held: {
		kind: "varlena",
		align: 4,
		bytes: (v, wire) => numericHeld(wire, 0, numericWeight(v < 0n ? -v : v, 0))
	},
	write: (v, out) => {
		writeFinite(v < 0n, v < 0n ? -v : v, 0, out)
		return written
	}
}

/**
 * The cents of money, its amount's scale: an exact money's numeric is its amount at scale 2, as its text writes it.
 *
 * @formatConstant money's minor units under lc_monetary C, which every grizzle session runs at
 */
const moneyScale = 2

/** An exact money's numeric element: its minor units at dscale 2. */
const exactMoneySend: ElementSend<Money> = {
	oid: oids.numeric,
	stage: heldWhole,
	bytes: (v) =>
		numericBytes(
			baseDigits(v.minorUnits < 0n ? -v.minorUnits : v.minorUnits, moneyScale).digits.length
		),
	held: {
		kind: "varlena",
		align: 4,
		bytes: (v, wire) =>
			numericHeld(
				wire,
				moneyScale,
				numericWeight(v.minorUnits < 0n ? -v.minorUnits : v.minorUnits, moneyScale)
			)
	},
	write: (v, out) => {
		const units = v.minorUnits
		writeFinite(units < 0n, units < 0n ? -units : units, moneyScale, out)
		return written
	}
}

/** A uuid's 16 bytes (uuid_recv) from its lowercase hyphenated text, the host's one form of it. */
const uuidSend = fixed<string>(oids.uuid, 16, 1, (v, out) =>
	out.raw(Uint8Array.fromHex(v.replaceAll("-", "")))
)

/**
 * What an inet or a cidr holds in memory beyond its element (utils/inet.h inet_struct, SET_INET_VARSIZE): its 4-byte
 * varlena header, its family and its mask length, then its address, against the wire's family, mask length, cidr flag
 * and address length, then its address.
 *
 * @formatConstant inet.h's in-memory inet against network_send's four header bytes
 */
const inetHeldMore = varlenaHeader.long + 2 - 4

/**
 * An inet's or a cidr's element (network_send): its family's code, its mask length, whether it is a cidr, its address's
 * length and its address, read from its one text by the one parser of that text (scalar/values/net.ts netValueOf).
 */
const netSend = (carrier: "inet" | "cidr"): ElementSend<string> => ({
	oid: oids[carrier],
	stage: heldWhole,
	bytes: (v) => 4 + netValueOf(v, carrier).address.length,
	held: wirePlus(4, inetHeldMore),
	write: (v, out) => {
		const net = netValueOf(v, carrier)
		out.byte(netFamilyCode[net.family])
		out.byte(net.bits)
		out.byte(carrier === "cidr" ? 1 : 0)
		out.byte(net.address.length)
		out.raw(net.address)
		return written
	}
})

/** A text's element: its UTF-8 bytes (textrecv), written in place by the one UTF-8 encoder (grizzle-text utf8.ts). */
const textSend: ElementSend<string> = {
	oid: oids.text,
	stage: heldWhole,
	bytes: (v) => utf8Length(v),
	held: wirePlus(4, varlenaHeader.long),
	write: (v, out) => {
		out.at = writeUtf8(out.bytes, out.at, wellFormed(v))
		return written
	}
}

/**
 * Whether a value's buffer is detached, which admission refuses (scalar/values/bytes.ts checkBytes), so its caller
 * detached it since.
 */
const detached = (value: Uint8Array): boolean => {
	const buffer: ArrayBufferLike = value.buffer
	return buffer instanceof ArrayBuffer && buffer.detached
}

/**
 * A bytes value's element (bytearecv): its bytes, copied from its caller's array (scalar/values/bytes.ts
 * AdmittedBytes), the one copy grizzle makes of it, and the copy checked against the value's digest: a value its
 * caller changed since admission, its bytes, its length (its admitted one, AdmittedBytes `length`, which every measure
 * read) or its buffer, detached since, is refused as byteaChanged before a byte is copied, so
 * the bytes sent are the bytes every identity of the write was worked out from.
 */
export const bytesSend: ElementSend<AdmittedBytes> = {
	oid: oids.bytea,
	stage: heldWhole,
	bytes: (v) => v.length,
	held: wirePlus(4, varlenaHeader.long),
	write: (v, out) => {
		const at = out.at
		if (detached(v.bytes) || v.bytes.length !== v.length) {
			return Result.err("byteaChanged")
		}
		out.raw(v.bytes)
		return sha256Hex(out.bytes.subarray(at, out.at)) === v.digest
			? written
			: Result.err("byteaChanged")
	}
}

/** A digest's element: its 32 bytes, a bytea's (bytearecv). */
const sha256Send: ElementSend<Uint8Array> = {
	oid: oids.bytea,
	stage: heldWhole,
	bytes: (v) => v.length,
	held: wirePlus(4, varlenaHeader.long),
	write: (v, out) => {
		out.raw(v)
		return written
	}
}

/** A vector's element (pgvector vector_recv): its dimensions, an unused 0, then each component's binary32, -0 as 0. */
const vectorSend: ElementSend<Float32Array> = {
	oid: oids.extension,
	stage: heldWhole,
	bytes: (v) => 2 * int16Bytes + v.length * int32Bytes,
	held: wirePlus(4, varlenaHeader.long),
	write: (v, out) => {
		out.int16(v.length)
		out.int16(0)
		for (const component of v) {
			out.float32(component === 0 ? 0 : component)
		}
		return written
	}
}

/**
 * The bits of one byte, which a bit string's bytes hold its positions in, position 0 a string's first byte's most
 * significant bit (utils/varbit.h).
 *
 * @formatConstant a byte: 8 bits
 */
const byteBits = 8

/**
 * A set's element (bit_recv): its roster's width, then whole bytes of its bits, bit c 1 exactly where the set holds the
 * handle of code c, every hole's and padding bit 0 (ir/codes.ts handlesHex), read under the roster's codes.
 */
const bitsSend = (spec: SpecOf<"bits">): ElementSend<ReadonlySet<string>> => {
	const length = int32Bytes + Math.ceil(spec.roster.width / byteBits)
	return {
		oid: oids.bit,
		stage: heldWhole,
		bytes: () => length,
		held: varlenaOf(4, length + varlenaHeader.long),
		write: (v, out) => {
			const start = out.at + int32Bytes
			out.int32(spec.roster.width)
			for (const handle of v) {
				const code = codeOf(spec.roster, handle)
				const at = start + Math.floor(code / byteBits)
				out.bytes[at] = defined(out.bytes[at], "a set's byte") | (0x80 >> (code % byteBits))
			}
			out.at = start + Math.ceil(spec.roster.width / byteBits)
			return written
		}
	}
}

/** A closed id's element: its handle's code, an int2. */
const codeSend = (spec: SpecOf<"code">): ElementSend<string> =>
	fixed(oids.int2, int16Bytes, 2, (v, out) => out.int16(codeOf(spec.roster, v)))

/**
 * The element of each carrier, by its admission spec and its declared base type (the column's, which a spec alone does
 * not tell for an exact integer), under an installation's codes: keyed by carrier, so a carrier has its element by
 * construction. A search document's is none: no relation input holds one, since no write states one and no parameter
 * carries one (scalar/search.ts; scalar/values/identity.ts admits none).
 */
type Sends = {
	readonly [C in Carrier]: (
		spec: SpecOf<C>,
		base: PlainType,
		codes: Codebook
	) => ElementSend<CarrierHost[C]>
}

/**
 * The least display scale a numeric is held at once received: under a typmod, its scale, which a domain's receive
 * applies (domain_recv passes its base's typmod, numeric_recv's apply_typmod sets the display scale to it), as a
 * variant's attribute's does (record_recv); of no typmod 0, so a value, its own scale never below 0, is held at its own
 * (Bind receives every parameter at typmod -1, a plain array's element among them).
 */
const numericLeastScale = (spec: SpecOf<"numeric">): number =>
	spec.typmod === undefined ? 0 : spec.typmod.scale

const sends: Sends = {
	int2: () => int2Send,
	int4: () => int4Send,
	int8: () => int8Send,
	numeric: (spec) => numericSend(numericLeastScale(spec)),
	float4: () => fixed(oids.float4, int32Bytes, 4, (v, out) => out.float32(v)),
	float8: () => fixed(oids.float8, int64Bytes, 8, (v, out) => out.float64(v)),
	money: () => fixed(oids.money, int64Bytes, 8, (v, out) => out.int64(v.minorUnits)),
	bool: () => boolSend,
	uuid: () => uuidSend,
	date: () => dateSend,
	inet: () => netSend("inet"),
	cidr: () => netSend("cidr"),
	text: () => textSend,
	bytes: () => bytesSend,
	sha256: () => sha256Send,
	code: (spec) => codeSend(spec),
	bits: (spec) => bitsSend(spec),
	range4: () => rangeSend(oids.int4range, int4Send, 4),
	range8: () => rangeSend(oids.int8range, int8Send, 8),
	rangeDate: () => rangeSend(oids.daterange, dateSend, 4),
	vector: () => vectorSend,
	tsvector: () => defect("a search document travels in no relation input"),
	exactInteger: (spec, base) =>
		spec.typmod !== undefined
			? integerNumericSend
			: base.carrier !== "exactInteger"
				? defect("an exact integer's spec of no typmod is of an exact integer type")
				: int8Exact(base.digits)
					? int8Send
					: integerNumericSend,
	exactMoney: () => exactMoneySend,
	variant: (spec, base, codes) =>
		base.carrier === "variant"
			? variantSend(spec, base.variant, codes)
			: defect("a variant's spec is of a variant type")
}

/** The element of one carrier's spec over its base, its values admitted by the spec as they are written. */
const sendOf = <C extends Carrier>(
	spec: SpecOf<C> & CarrierSpec,
	base: PlainType,
	codes: Codebook
): ElementSend<unknown> => {
	const own: SpecOf<C> = spec
	const make: (spec: SpecOf<C>, base: PlainType, codes: Codebook) => ElementSend<CarrierHost[C]> =
		sends[own.carrier]
	const send = make(own, base, codes)
	return {
		oid: send.oid,
		bytes: (value) => send.bytes(admitted(spec, value)),
		held: heldOver(send.held, (value) => admitted(spec, value)),
		write: (value, out) => send.write(admitted(spec, value), out),
		stage: stagedOver(send.stage, (value) => admitted(spec, value))
	}
}

/** How values of another host type are staged, each as `stage` stages its admitted value `admit` gives. */
const stagedOver = <A, V>(stage: StagedSends<A>, admit: (value: V) => A): StagedSends<V> => {
	switch (stage.kind) {
		case "whole":
			return heldWhole
		case "attributes":
			return {
				kind: "attributes",
				attributes: mapNonEmpty(stage.attributes, (attribute) => ({
					oid: attribute.oid,
					bytes: (value) => attribute.bytes(admit(value)),
					write: (value, out) => attribute.write(admit(value), out)
				}))
			}
	}
}

/** How values of another host type are held, each as `held` holds its admitted value `admit` gives. */
const heldOver = <A, V>(held: Held<A>, admit: (value: V) => A): Held<V> => {
	switch (held.kind) {
		case "fixed":
			return held
		case "varlena":
			return {
				kind: "varlena",
				align: held.align,
				bytes: (value, wire) => held.bytes(admit(value), wire)
			}
	}
}

/**
 * The element of a column of `type` under `codes`: its base type's binary format, its values admitted host values of
 * the type's carrier (scalar/values/identity.ts). A value of another carrier's host type is a defect: the column's
 * facts were admitted by its spec.
 */
export const columnSend = (type: ScalarType, codes: Codebook): ElementSend<unknown> =>
	sendOf(carrierSpecOf(type, codes), baseOf(type), codes)

/**
 * The bytes of a heap tuple's header in front of its null bitmap (htup_details.h SizeofHeapTupleHeader,
 * `offsetof(HeapTupleHeaderData, t_bits)`), and the alignment its data starts at, MAXALIGN's (MAXIMUM_ALIGNOF), which a
 * composite type's values are held at too (heap.c gives every composite type TYPALIGN_DOUBLE).
 *
 * @formatConstant htup_details.h SizeofHeapTupleHeader and pg_config.h MAXIMUM_ALIGNOF on every 64-bit platform
 */
const heapTuple = { headerBytes: 23, align: 8 } as const

/**
 * A variant's element (rowtypes.c record_recv over its composite, physical/ddl/variants.ts): the composite's attribute
 * count, then each attribute's type OID, its length, -1 for NULL, and its bytes; the tag's code an int2, the tagged
 * arm's fields each its base type's element, a float's -0 flag a bool, and every other arm's attributes NULL. Each
 * attribute names its own type's built-in OID, the base type the composite holds it at (ir/physical.ts
 * variantAttributeType), which record_recv compares exactly where both are built-in. It is held as the tuple
 * record_recv forms of it (heaptuple.c heap_form_tuple): its header and, where an attribute is NULL, its null bitmap,
 * aligned to MAXALIGN, then each attribute the arm holds, in order, placed as heap_compute_data_size places it.
 */
const variantSend = (
	spec: SpecOf<"variant">,
	variant: Extract<PlainType, { readonly carrier: "variant" }>["variant"],
	codes: Codebook
): ElementSend<VariantValue> => {
	const { attributes, tupleBytes } = variantParts(spec, variant, codes)
	return {
		oid: oids.record,
		stage: { kind: "attributes", attributes },
		held: { kind: "varlena", align: heapTuple.align, bytes: (v) => tupleBytes(v) },
		bytes: (v) => {
			let length = int32Bytes
			for (const attribute of attributes) {
				length += int32Bytes + int32Bytes + Math.max(attribute.bytes(v), 0)
			}
			return length
		},
		write: (v, out) => {
			out.int32(attributes.length)
			for (const attribute of attributes) {
				out.int32(attribute.oid)
				const length = attribute.bytes(v)
				out.int32(length)
				if (length >= 0) {
					const refused = attribute.write(v, out)
					if (!refused.ok) {
						return refused
					}
				}
			}
			return written
		}
	}
}

/**
 * One attribute of a variant's composite (variantParts): its type's built-in OID, its bytes in a value, -1 where the
 * value's arm holds none, its NULL, and its write, which writes nothing of a NULL.
 */
export interface AttributeSend<V> {
	readonly oid: number
	readonly bytes: (value: V) => number
	readonly write: (value: V, out: WireOut) => Result.Result<void, CodecFault>
}

/**
 * A variant's composite as its element writes it (variantSend) and a session's stage holds it, an attribute a column
 * (write/program/stages.ts): each attribute, the tag's code first, in the composite's order (`attributes`), and the
 * bytes of the tuple record_recv forms of a value (`tupleBytes`).
 */
const variantParts = (
	spec: SpecOf<"variant">,
	variant: Extract<PlainType, { readonly carrier: "variant" }>["variant"],
	codes: Codebook
): {
	readonly attributes: NonEmptyReadonlyArray<AttributeSend<VariantValue>>
	readonly tupleBytes: (value: VariantValue) => number
} => {
	const layout = variantLayout(variant.arms, spec.roster.names, (f) => isFloatType(f.type))
	const attributes: Array<number> = Array.from({ length: spec.attributes }, () => oids.int2)
	/** Each arm's attributes by position: a field's value, or a float field's zero sign beside it. */
	const arms = new Map(
		layout.map((arm) => {
			const at = new Map<number, ArmAttribute>()
			for (const place of arm.fields) {
				const field = { name: place.field.name, send: columnSend(place.field.type, codes) }
				attributes[place.at] = field.send.oid
				at.set(place.at, { kind: "value", field })
				if (place.kind === "float") {
					attributes[place.zero] = oids.bool
					at.set(place.zero, { kind: "zero", field })
				}
			}
			return [arm.handle, at] as const
		})
	)
	const armOf = (value: VariantValue) => defined(arms.get(value.tag), "an admitted variant's arm")
	const tagSend = codeSend({ carrier: "code", roster: spec.roster, only: undefined })
	/** The bytes of an attribute an arm holds of `value`. */
	const attributeBytes = (value: VariantValue, attribute: ArmAttribute): number => {
		switch (attribute.kind) {
			case "value":
				return attribute.field.send.bytes(value[attribute.field.name])
			case "zero":
				return 1
		}
	}
	/** The offset after the attribute `attribute` of `value`, placed at `offset` of the tuple's data. */
	const placedOf = (offset: number, value: VariantValue, attribute: ArmAttribute): number => {
		switch (attribute.kind) {
			case "value": {
				const field = value[attribute.field.name]
				return placedAttribute(
					offset,
					attribute.field.send.held,
					field,
					attribute.field.send.bytes(field)
				)
			}
			case "zero":
				return placedAttribute(offset, boolSend.held, false, 1)
		}
	}
	/** The bytes of the tuple record_recv forms of `value`: its header and null bitmap, then its data. */
	const tupleBytes = (value: VariantValue): number => {
		const arm = armOf(value)
		let data = placedAttribute(0, tagSend.held, value.tag, int16Bytes)
		for (let at = 1; at < attributes.length; at++) {
			const attribute = arm.get(at)
			if (attribute !== undefined) {
				data = placedOf(data, value, attribute)
			}
		}
		const bitmap = arm.size < attributes.length - 1 ? Math.ceil(attributes.length / byteBits) : 0
		return aligned(heapTuple.headerBytes + bitmap, heapTuple.align) + data
	}
	/** The attribute at `at`, past the tag: the arm's field or zero sign there, NULL in every other arm. */
	const attributeAt = (at: number, oid: number): AttributeSend<VariantValue> => ({
		oid,
		bytes: (v) => {
			const attribute = armOf(v).get(at)
			return attribute === undefined ? -1 : attributeBytes(v, attribute)
		},
		write: (v, out) => {
			const attribute = armOf(v).get(at)
			if (attribute === undefined) {
				return written
			}
			const value = v[attribute.field.name]
			switch (attribute.kind) {
				case "value":
					return attribute.field.send.write(value, out)
				case "zero":
					out.byte(Object.is(value, -0) ? 1 : 0)
					return written
			}
		}
	})
	const tag: AttributeSend<VariantValue> = {
		oid: oids.int2,
		bytes: () => int16Bytes,
		write: (v, out) => tagSend.write(v.tag, out)
	}
	return {
		attributes: [tag, ...attributes.slice(1).map((oid, i) => attributeAt(i + 1, oid))],
		tupleBytes
	}
}

/** An attribute an arm of a variant holds: a field's value, or a float field's zero sign beside it. */
type ArmAttribute =
	| { readonly kind: "value"; readonly field: ArmSend }
	| { readonly kind: "zero"; readonly field: ArmSend }

/** A field of an arm as its attributes are written: its name and its element. */
interface ArmSend {
	readonly name: string
	readonly send: ElementSend<unknown>
}

/**
 * The values of one column's array, as an array reads them: its count, and value `i` `at(i)`. An array is one, and so is
 * a column of facts (ir/products.ts ValuesColumn), whose values the host may hold as they are sent.
 */
export interface ArrayValues<V> {
	readonly length: number
	readonly at: (index: number) => V | undefined
}

/**
 * One column's array of `values`, measured and not yet written (core/wire.ts MeasuredArray): its elements' count, their
 * bytes each with its length, and their bytes as array_recv holds them (`heldElementBytes`), which a call's transport
 * reads against PostgreSQL's three bounds (`arrayExcess`); its `write`, the whole array once (`writeOnce`); and its
 * `column`, each element alone, as a stage's COPY carries it (`copyRows`). A bytes value its caller changed since
 * admission is refused as byteaChanged at `input` when it is written.
 */
export const measuredArray = <V>(
	send: ElementSend<V>,
	input: string,
	values: ArrayValues<V>
): MeasuredArray => {
	const lengths = new Uint32Array(values.length)
	let elementBytes = 0
	let elementHeld = 0
	for (let at = 0; at < values.length; at += 1) {
		const value = defined(values.at(at), "a column's value")
		const n = send.bytes(value)
		lengths[at] = n
		elementBytes += arrayElementBytes(n)
		elementHeld += heldElementBytes(send.held, value, n)
	}
	const measure: ArrayMeasure = { count: values.length, elementBytes, elementHeld }
	return {
		measure,
		write: writeOnce(() => writtenArray(send, input, values, lengths, arrayBytes(measure))),
		staged: stagedColumns(send, input, values, lengths)
	}
}

/**
 * The columns of a session's stage `values` fill (core/wire.ts MeasuredArray `staged`), as `send` stages them
 * (StagedSends): one column of each element's bytes, their `lengths` as measuredArray counted them, or a variant's
 * attributes, a column each, -1 where a value's arm holds none; a bytes value its caller changed since admission is
 * refused as byteaChanged at `input`.
 */
const stagedColumns = <V>(
	send: ElementSend<V>,
	input: string,
	values: ArrayValues<V>,
	lengths: Uint32Array
): NonEmptyReadonlyArray<StagedColumn> => {
	const valueAt = (at: number): V => defined(values.at(at), "a column's value")
	const refusedAt = (
		refused: Result.Result<void, CodecFault>
	): Result.Result<void, EncodingFailure> =>
		refused.ok ? elementWritten : Result.err(encodeFailure(refused.error, slotPlace(input)))
	switch (send.stage.kind) {
		case "whole":
			return [
				{
					length: (at) => defined(lengths[at], "each element's length counted"),
					write: (at, out) => refusedAt(send.write(valueAt(at), out))
				}
			]
		case "attributes":
			return mapNonEmpty(send.stage.attributes, (attribute) => ({
				length: (at) => attribute.bytes(valueAt(at)),
				write: (at, out) => refusedAt(attribute.write(valueAt(at), out))
			}))
	}
}

/**
 * A measured array a statement binds as one parameter whatever its call's transport, a read's: the array, or, before
 * a byte of it is allocated, `column`'s bound of `input`, the first it passes of PostgreSQL's three (`arrayExcess`).
 */
export const boundArray = (
	measured: MeasuredArray,
	input: string,
	column: string
): Result.Result<MeasuredArray, LiteralBound> => {
	const excess = arrayExcess(measured.measure)
	return excess === undefined
		? Result.ok(measured)
		: Result.err(literalBound(input, column, excess))
}

/** The LiteralBound of column `column` of `input`, its array past PostgreSQL's bound `excess`. */
const literalBound = (input: string, column: string, excess: ArrayExcess): LiteralBound => ({
	_tag: "LiteralBound",
	input,
	column,
	excess
})

/** The excess of an array of `count` elements past the most array_recv reads, none within it. */
const countExcess = (count: number): ArrayExcess | undefined =>
	count > maxArrayElements ? { kind: "elements", count, limit: maxArrayElements } : undefined

/** An array's bytes in a Bind message, its header's and every element's with its length. */
export const arrayBytes = (measure: ArrayMeasure): number =>
	arrayHeaderBytes(measure.count) + measure.elementBytes

/** An array's bytes as array_recv builds it, its own and every element's as its receive function holds it, aligned. */
export const arrayHeld = (measure: ArrayMeasure): number => arrayOverheadBytes + measure.elementHeld

/** The measure of an array of the elements of two arrays, `a`'s then `b`'s: each part summed. */
export const addedMeasures = (a: ArrayMeasure, b: ArrayMeasure): ArrayMeasure => ({
	count: a.count + b.count,
	elementBytes: a.elementBytes + b.elementBytes,
	elementHeld: a.elementHeld + b.elementHeld
})

/**
 * The first of PostgreSQL's three bounds an array of `measure` passes (see the header): its elements' count, past the
 * most array_recv reads; its bytes, past the longest message PostgreSQL reads, which no placeholder carries; its held
 * bytes, past the largest allocation. None where it passes none, so PostgreSQL receives it.
 */
export const arrayExcess = (measure: ArrayMeasure): ArrayExcess | undefined => {
	const counted = countExcess(measure.count)
	if (counted !== undefined) {
		return counted
	}
	if (arrayBytes(measure) > messageMaxBytes) {
		return { kind: "message", limit: messageMaxBytes }
	}
	const held = arrayHeld(measure)
	return held > maxArrayHeldBytes
		? { kind: "memory", bytes: held, limit: maxArrayHeldBytes }
		: undefined
}

/**
 * A writer that writes once (MeasuredArray `write`): its first call's answer, which every later call gives again, the
 * writer dropped once it ran, so a written array holds its bytes and nothing of the values it was written from.
 */
const writeOnce = (
	write: () => Result.Result<ParamBinary, EncodingFailure>
): (() => Result.Result<ParamBinary, EncodingFailure>) => {
	let pending: (() => Result.Result<ParamBinary, EncodingFailure>) | undefined = write
	let answer: Result.Result<ParamBinary, EncodingFailure> | undefined
	return () => {
		if (pending !== undefined) {
			answer = pending()
			pending = undefined
		}
		return defined(answer, "a written array's answer")
	}
}

/**
 * One column's array of `values` in the array binary format, each element `send`'s, its elements' `lengths` and its
 * `length` as `measuredArray` measured them (see the header): one dimension of `values.length` elements from 1, no
 * NULL, element type `send.oid`, then each element's length and bytes in order; an empty input is the array of no
 * dimension. A bytes value its caller changed since admission is refused as byteaChanged at `input`.
 */
const writtenArray = <V>(
	send: ElementSend<V>,
	input: string,
	values: ArrayValues<V>,
	lengths: Uint32Array,
	length: number
): Result.Result<ParamBinary, EncodingFailure> => {
	const out = new BinaryOut(length)
	out.int32(values.length === 0 ? 0 : 1)
	out.int32(0)
	out.int32(send.oid)
	if (values.length > 0) {
		out.int32(values.length)
		out.int32(lowerBound)
	}
	for (let i = 0; i < values.length; i += 1) {
		const value = defined(values.at(i), "a column's value")
		out.int32(defined(lengths[i], "each element's length counted"))
		const refused = send.write(value, out)
		if (!refused.ok) {
			return Result.err(encodeFailure(refused.error, slotPlace(input)))
		}
	}
	return Result.ok(binary(out.bytes))
}

/**
 * One column's array of `values` in the array binary format, measured (`measuredArray`) and written at once: an array
 * past a bound PostgreSQL receives arrays under is refused as `column`'s bound of `input`, and a bytes value its caller
 * changed since admission as byteaChanged at `input`.
 */
export const binaryArray = <V>(
	send: ElementSend<V>,
	input: string,
	column: string,
	values: ReadonlyArray<V>
): Result.Result<ParamBinary, LiteralBound | EncodingFailure> => {
	const measured = boundArray(measuredArray(send, input, values), input, column)
	return measured.ok ? measured.value.write() : measured
}

/** A bound placeholder's value as its flight sends it: a text as it is, a measured array written (MeasuredArray `write`). */
export const writtenParam = (param: BoundParam): Result.Result<Param, EncodingFailure> =>
	typeof param === "string" ? Result.ok(param) : param.write()

/**
 * The signature of PostgreSQL's binary COPY format, `PGCOPY\n\377\r\n\0` (src/backend/commands/copyfromparse.c
 * BinarySignature, read by ReceiveCopyBinaryHeader).
 *
 * @formatConstant binary COPY's 11-byte signature
 */
const copySignature = Uint8Array.of(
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
	0x00
)

/** A binary COPY stream's header: its signature, its Int32 flags (0) and its Int32 header extension length (0). */
const copyHeaderBytes = copySignature.length + int32Bytes + int32Bytes

/**
 * The Int16 field count that ends a binary COPY stream in place of a row's (copyfromparse.c CopyFromBinaryOneRow).
 *
 * @formatConstant binary COPY's file trailer
 */
const copyTrailer = -1

/** A piece of a binary COPY stream, in order, and whether it is the stream's last. */
export interface CopyChunk {
	readonly bytes: Uint8Array
	readonly last: boolean
}

/**
 * One reading of a binary COPY stream (CopyRows `open`): each `next` reads its following piece of at most `frame` bytes,
 * a row longer than `frame` read in pieces of its own, until the piece that is `last`; a bytes value its caller changed
 * since admission is refused as it is reached.
 */
export interface CopyStream {
	readonly next: (frame: number) => Result.Result<CopyChunk, EncodingFailure>
}

/**
 * The rows of one stage as a binary COPY carries them (copyRows): their count, and `open`, a new reading of their stream
 * from its first byte, so a flight sent again reads them again.
 */
export interface CopyRows {
	readonly count: number
	readonly open: () => CopyStream
}

/**
 * One document's rows of a stage (copyRows): its ordinal in its load (load/types.ts DocOrdinal), `count` rows, and each
 * of the stage's columns over them, the value at a row its place among the document's rows, from 0. A call is the load
 * of one document, ordinal 0.
 */
export interface StagedDocument {
	readonly document: number
	readonly count: number
	readonly columns: ReadonlyArray<StagedColumn>
}

/**
 * The binary COPY stream (copyfromparse.c CopyReadBinaryData) of `documents`' rows of `input`, document after document,
 * or, before any byte of it is written, its StageBound where their rows, or the documents' ordinals, pass the int4 a
 * stage numbers them by: each row its place among every row of the stream, from 1, as an int4, the type
 * generate_subscripts gives the ordinal the Bind form reads (sql/print.ts stageOrdinal), then its document's ordinal
 * as an int4 (stageDocument), then each column's value at the row's place in its document in its element's binary
 * format, NULL where a variant's arm holds no attribute there, the same bytes its array's element holds
 * (`writtenArray`). The stream's bytes do not depend on how it is cut: a COPY reads them as one stream, whatever its
 * CopyData messages' bounds (copyfromparse.c CopyGetData). A bytes value its caller changed since admission is refused
 * as its column's write refuses it (core/wire.ts StagedColumn).
 */
export const copyRows = (
	input: string,
	documents: ReadonlyArray<StagedDocument>
): Result.Result<CopyRows, StageBound> => {
	let count = 0
	let ordinals = 0
	for (const d of documents) {
		count += d.count
		ordinals = Math.max(ordinals, d.document + 1)
	}
	const past = Math.max(count, ordinals)
	return past > int4Max
		? Result.err({ _tag: "StageBound", input, count: past, limit: int4Max })
		: Result.ok({ count, open: () => copyStream(documents) })
}

/**
 * One document's rows of a stage written (encodedRows): their bytes in binary COPY's row format (copyStream's, no
 * header and no trailer), each row's ordinal numbered from 1 among them, and where each row's ordinal stands among the
 * bytes (`ordinals`), so a COPY of many documents' rows numbers them over its whole stream by rewriting those alone
 * (encodedCopyRows): what a worker thread hands back of a document it bound, its bytes transferred, never copied.
 */
export interface EncodedRows {
	readonly document: number
	readonly count: number
	readonly bytes: Uint8Array<ArrayBuffer>
	readonly ordinals: Int32Array<ArrayBuffer>
}

/** The bytes of a row before its ordinal's value: its field count and the ordinal's length. */
const ordinalAt = int16Bytes + int32Bytes

/**
 * `rows`, one document's rows of a stage, written as one COPY streams them (EncodedRows), measured first so its stream
 * is written once into a buffer of its length; or a bytes value its caller changed since admission refused as its
 * column's write refuses it.
 */
export const encodedRows = (rows: StagedDocument): Result.Result<EncodedRows, EncodingFailure> => {
	let length = copyHeaderBytes + int16Bytes
	for (let at = 0; at < rows.count; at += 1) {
		length += int16Bytes + ordinalFields * (int32Bytes + int32Bytes)
		for (const column of rows.columns) {
			length += int32Bytes + Math.max(column.length(at), 0)
		}
	}
	const piece = copyStream([rows]).next(length)
	if (!piece.ok) {
		return piece
	}
	const bytes = piece.value.bytes.slice(copyHeaderBytes, length - int16Bytes)
	const ordinals = new Int32Array(rows.count)
	const view = new DataView(bytes.buffer)
	for (let row = 0, offset = 0; row < rows.count; row += 1) {
		ordinals[row] = offset + ordinalAt
		const fields = view.getInt16(offset)
		offset += int16Bytes
		for (let f = 0; f < fields; f += 1) {
			offset += int32Bytes + Math.max(view.getInt32(offset), 0)
		}
	}
	return Result.ok({ document: rows.document, count: rows.count, bytes, ordinals })
}

/**
 * The binary COPY stream of `documents`' encoded rows of `input` (EncodedRows), document after document, each row's
 * ordinal rewritten to its place over the whole stream, from 1, as copyRows numbers it; or its StageBound where its rows,
 * or the documents' ordinals, pass the int4 a stage numbers them by. Its bytes are copyRows's of the same rows.
 */
export const encodedCopyRows = (
	input: string,
	documents: ReadonlyArray<EncodedRows>
): Result.Result<CopyRows, StageBound> => {
	let count = 0
	let ordinals = 0
	for (const d of documents) {
		count += d.count
		ordinals = Math.max(ordinals, d.document + 1)
	}
	const past = Math.max(count, ordinals)
	if (past > int4Max) {
		return Result.err({ _tag: "StageBound", input, count: past, limit: int4Max })
	}
	let base = 0
	for (const d of documents) {
		const view = new DataView(d.bytes.buffer, d.bytes.byteOffset, d.bytes.byteLength)
		for (let row = 0; row < d.count; row += 1) {
			view.setInt32(defined(d.ordinals[row], "a row's ordinal's place"), base + row + 1)
		}
		base += d.count
	}
	return Result.ok({ count, open: () => encodedStream(documents) })
}

/** One reading of encodedCopyRows's stream: the header, each document's bytes in pieces of at most a frame, the trailer. */
const encodedStream = (documents: ReadonlyArray<EncodedRows>): CopyStream => {
	let at = 0
	let offset = 0
	let started = false
	let ended = false
	/** The bytes the stream has yet to give: its header's while unread, every document's from the cursor, the trailer. */
	let left = copyHeaderBytes + int16Bytes
	for (const d of documents) {
		left += d.bytes.length
	}
	return {
		next: (frame) => {
			if (ended) {
				return defect("a binary COPY stream read past its last piece")
			}
			const out = new BinaryOut(Math.min(left, Math.max(frame, copyHeaderBytes + int16Bytes)))
			if (!started) {
				out.raw(copySignature)
				out.int32(0)
				out.int32(0)
				started = true
			}
			while (at < documents.length) {
				const d = defined(documents[at], "an encoded document")
				const room = out.bytes.length - out.at
				if (room === 0) {
					left -= out.at
					return Result.ok({ bytes: out.bytes, last: false })
				}
				const piece = d.bytes.subarray(offset, offset + room)
				out.raw(piece)
				offset += piece.length
				if (offset === d.bytes.length) {
					at += 1
					offset = 0
				}
			}
			if (out.at + int16Bytes > out.bytes.length) {
				left -= out.at
				return Result.ok({ bytes: out.bytes.subarray(0, out.at), last: false })
			}
			out.int16(copyTrailer)
			ended = true
			return Result.ok({ bytes: out.bytes.subarray(0, out.at), last: true })
		}
	}
}

/** A stage's rows of none: its stream the header and the trailer, which a COPY of any stage reads as no row. */
export const noCopyRows: CopyRows = { count: 0, open: () => copyStream([]) }

/** The fields of a stage's row before its columns: its ordinal and its document's (copyRows). */
const ordinalFields = 2

/** One reading of copyRows's stream (CopyStream), from its header on. */
const copyStream = (documents: ReadonlyArray<StagedDocument>): CopyStream => {
	/** The document being written, its place among `documents`, and the next row's place in it and in the stream. */
	let at = 0
	let row = 0
	let place = 0
	let started = false
	let ended = false
	/** Each column's element length at the row being measured, so a row's lengths are counted once. */
	let lengths = new Int32Array(0)
	/** A row longer than a frame, written whole, and how much of it has been read. */
	let long: { readonly bytes: Uint8Array; at: number } | undefined
	const rowBytes = (columns: ReadonlyArray<StagedColumn>): number => {
		if (lengths.length < columns.length) {
			lengths = new Int32Array(columns.length)
		}
		let n = int16Bytes + ordinalFields * (int32Bytes + int32Bytes)
		for (let c = 0; c < columns.length; c += 1) {
			const length = defined(columns[c], "a stage's column").length(row)
			lengths[c] = length
			n += int32Bytes + Math.max(length, 0)
		}
		return n
	}
	/** Writes document `d`'s row at `row`, its lengths the ones rowBytes just counted. */
	const writeRow = (d: StagedDocument, out: WireOut): Result.Result<void, EncodingFailure> => {
		out.int16(ordinalFields + d.columns.length)
		out.int32(int32Bytes)
		out.int32(place + 1)
		out.int32(int32Bytes)
		out.int32(d.document)
		for (let c = 0; c < d.columns.length; c += 1) {
			const length = defined(lengths[c], "each element's length counted")
			out.int32(length)
			if (length >= 0) {
				const refused = defined(d.columns[c], "a stage's column").write(row, out)
				if (!refused.ok) {
					return refused
				}
			}
		}
		return Result.ok(undefined)
	}
	/** Moves past the row just written, in its document and in the stream. */
	const advance = (): void => {
		row += 1
		place += 1
	}
	const fromLong = (held: { readonly bytes: Uint8Array; at: number }, frame: number): CopyChunk => {
		const bytes = held.bytes.subarray(held.at, held.at + frame)
		held.at += bytes.length
		if (held.at === held.bytes.length) {
			long = undefined
		}
		return { bytes, last: false }
	}
	return {
		next: (frame) => {
			if (ended) {
				return defect("a binary COPY stream read past its last piece")
			}
			if (long !== undefined) {
				return Result.ok(fromLong(long, frame))
			}
			const out = new BinaryOut(Math.max(frame, copyHeaderBytes + int16Bytes))
			if (!started) {
				out.raw(copySignature)
				out.int32(0)
				out.int32(0)
				started = true
			}
			while (at < documents.length) {
				const d = defined(documents[at], "a stage's document")
				if (row === d.count) {
					at += 1
					row = 0
					continue
				}
				const n = rowBytes(d.columns)
				if (out.at + n <= out.bytes.length) {
					const wrote = writeRow(d, out)
					if (!wrote.ok) {
						return wrote
					}
					advance()
					continue
				}
				if (out.at > 0) {
					return Result.ok({ bytes: out.bytes.subarray(0, out.at), last: false })
				}
				const whole = new BinaryOut(n)
				const wrote = writeRow(d, whole)
				if (!wrote.ok) {
					return wrote
				}
				advance()
				long = { bytes: whole.bytes, at: 0 }
				return Result.ok(fromLong(long, frame))
			}
			if (out.at + int16Bytes > out.bytes.length) {
				return Result.ok({ bytes: out.bytes.subarray(0, out.at), last: false })
			}
			out.int16(copyTrailer)
			ended = true
			return Result.ok({ bytes: out.bytes.subarray(0, out.at), last: true })
		}
	}
}
