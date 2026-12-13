import * as Result from "@bjornpagen/grizzle-text/base/result"
import { utf8Text } from "@bjornpagen/grizzle-text/decode"
import { regex } from "arkregex"
import { Array as Arr, String as Str } from "effect"
import { writtenParam } from "#compiler/codec/binary.ts"
import type { CopyRows } from "#compiler/codec/binary.ts"
import { normalArray, parameterNormalizer, type RelationSpec } from "#compiler/codec/recordset.ts"
import type { EncodingFailure } from "#compiler/core/errors.ts"
import { FactTally } from "#compiler/core/text.ts"
import type { BoundParam, Param } from "#compiler/core/wire.ts"
import { dateOfDayNumber, dayNumber } from "#compiler/ir/date.ts"
import type { FactsBound, NormalFacts } from "#compiler/ir/products.ts"
import type { Execution } from "#compiler/runtime/write/executions.ts"
import type { StageStep } from "#compiler/runtime/write/flight.ts"
import { Money } from "#compiler/scalar/values/money.ts"
import { convertCidr, convertInet } from "#compiler/scalar/values/net.ts"
import { nullAttribute, recordAttribute, recordText } from "#compiler/scalar/values/record.ts"

/** A relation parameter's input as its statement's placeholders carry it: its arrays in column order, and its count. */
interface EncodedArrays {
	readonly arrays: ReadonlyArray<Param>
	readonly count: number
}

/**
 * The arrays encoder of one relation parameter's input: its normal facts as a relation parameter's (codec/recordset.ts
 * parameterNormalizer), written as its arrays, one per column in the spec's order (normalArray), or, of no column, its
 * count.
 */
export const arraysEncoder = (
	spec: RelationSpec
): ((facts: Iterable<unknown>) => Result.Result<EncodedArrays, EncodingFailure | FactsBound>) => {
	const normalize = parameterNormalizer(spec)
	const write = normalArray(spec)
	const parts = Array.from({ length: Math.max(spec.columns.length, 1) }, (_, part) => part)
	return (facts) =>
		Result.flatMap(normalize(facts, new FactTally()), (normalized: NormalFacts) =>
			Result.ok({
				arrays: Arr.map(parts, (part) => sentParam(write(normalized, part))),
				count: normalized.count
			})
		)
}

/** A one-dimensional array in the array binary format: its header's flags, element type and lower bound, and its elements. */
interface BinaryArray {
	readonly flags: number
	readonly elementType: number
	readonly lowerBound: number
	readonly elements: ReadonlyArray<Uint8Array | null>
}

/**
 * An array in the array binary format read as PostgreSQL's array_recv reads it (src/backend/utils/adt/arrayfuncs.c), the
 * reference the binary arrays' writer (codec/binary.ts) is checked against: its dimension count, its flags, its element
 * type, then each dimension's length and lower bound, then each element's length and bytes, a length of -1 being NULL.
 * An array of no dimension is empty. One of more than one dimension, of flags other than 0 or 1, or of bytes after its
 * last element throws.
 */
export const readArrayBinary = (bytes: Uint8Array): BinaryArray => {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
	let at = 0
	const field = (): number => {
		const n = view.getInt32(at)
		at += 4
		return n
	}
	const dimensions = field()
	const flags = field()
	const elementType = field()
	if (flags !== 0 && flags !== 1) {
		throw new Error(`malformed binary array: flags ${flags}`)
	}
	if (dimensions === 0) {
		if (at !== bytes.length) {
			throw new Error("malformed binary array: bytes after an empty array's header")
		}
		return { flags, elementType, lowerBound: 1, elements: [] }
	}
	if (dimensions !== 1) {
		throw new Error(`malformed binary array: ${dimensions} dimensions`)
	}
	const count = field()
	const lowerBound = field()
	const elements: Array<Uint8Array | null> = []
	for (let i = 0; i < count; i += 1) {
		const n = field()
		if (n === -1) {
			elements.push(null)
			continue
		}
		elements.push(bytes.subarray(at, at + n))
		at += n
	}
	if (at !== bytes.length) {
		throw new Error("malformed binary array: bytes after its last element")
	}
	return { flags, elementType, lowerBound, elements }
}

/**
 * The built-in OIDs of the element types grizzle's binary arrays name (codec/binary.ts), each its pg_type.dat entry's,
 * and 0 for an extension's type, a vector's.
 *
 * @formatConstant pg_type.dat's OIDs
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
	vector: 0
} as const

/** The days from 0001-01-01 to 2000-01-01, PostgreSQL's date epoch. */
const postgresEpochDay = dayNumber("2000-01-01")

/** A float's text as the host writes one, -0 apart from 0 (scalar/values/float.ts floatText). */
const floatText = (x: number): string => (Object.is(x, -0) ? "-0" : String(x))

/** numeric_out of a numeric's binary element (numeric.c numeric_recv's fields): its digits at its display scale. */
const numericText = (view: DataView): string => {
	const ndigits = view.getInt16(0)
	const weight = view.getInt16(2)
	const sign = view.getUint16(4)
	const dscale = view.getInt16(6)
	if (sign === 0xc000) {
		return "NaN"
	}
	if (sign === 0xd000) {
		return "Infinity"
	}
	if (sign === 0xf000) {
		return "-Infinity"
	}
	let digits = 0n
	for (let i = 0; i < ndigits; i++) {
		digits = digits * 10_000n + BigInt(view.getInt16(8 + 2 * i))
	}
	const shift = 4 * (weight - (ndigits - 1)) + dscale
	const scaled = shift >= 0 ? digits * 10n ** BigInt(shift) : digits / 10n ** BigInt(-shift)
	const text = Str.padStart(dscale + 1, "0")(scaled.toString())
	const point = text.length - dscale
	const body = dscale === 0 ? text : `${Str.slice(0, point)(text)}.${Str.slice(point)(text)}`
	return sign === 0x4000 ? `-${body}` : body
}

/** A network value's element (network_send) as its type's canonical text (scalar/values/net.ts). */
const netText = (bytes: Uint8Array, cidr: boolean): string => {
	const [family = 0, bits = 0] = bytes
	const address = bytes.subarray(4)
	const text =
		family === 2
			? Arr.join(Arr.map(Array.from(address), String), ".")
			: Arr.join(
					Array.from({ length: 8 }, (_, i) =>
						((address[2 * i] ?? 0) * 256 + (address[2 * i + 1] ?? 0)).toString(16)
					),
					":"
				)
	return cidr ? convertCidr(`${text}/${bits}`) : convertInet(`${text}/${bits}`)
}

/**
 * One element of a binary array as the canonical text of its value (scalar/values/identity.ts canonicalText), read by
 * its element type's OID as PostgreSQL's receive function of that type reads it: the reference the binary writer
 * (codec/binary.ts) is checked against; a bytea's its `\x` and hex digits, bytea's input text, and a record's its
 * attributes' texts, record_in's, a bool attribute `t` or `f` as record_out writes it.
 */
const elementText = (oid: number, bytes: Uint8Array): string => {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
	switch (oid) {
		case oids.bool:
			return bytes[0] === 1 ? "true" : "false"
		case oids.bytea:
			return `\\x${bytes.toHex()}`
		case oids.int8:
			return String(view.getBigInt64(0))
		case oids.int2:
			return String(view.getInt16(0))
		case oids.int4:
			return String(view.getInt32(0))
		case oids.text:
			return utf8Text(bytes) ?? fail("a text element of no UTF-8")
		case oids.float4:
			return floatText(view.getFloat32(0))
		case oids.float8:
			return floatText(view.getFloat64(0))
		case oids.money: {
			const money = Money.make(view.getBigInt64(0))
			return money.ok ? money.value.toString() : fail("a money element out of range")
		}
		case oids.inet:
			return netText(bytes, false)
		case oids.cidr:
			return netText(bytes, true)
		case oids.date:
			return dateOfDayNumber(BigInt(view.getInt32(0) + postgresEpochDay))
		case oids.bit: {
			const width = view.getInt32(0)
			return `X${Str.slice(0, Math.ceil(width / 4))(Str.toUpperCase(bytes.subarray(4).toHex()))}`
		}
		case oids.numeric:
			return numericText(view)
		case oids.uuid: {
			const hex = bytes.toHex()
			const part = (from: number, to: number): string => Str.slice(from, to)(hex)
			return `${part(0, 8)}-${part(8, 12)}-${part(12, 16)}-${part(16, 20)}-${part(20, 32)}`
		}
		case oids.int4range:
		case oids.int8range:
		case oids.daterange: {
			const endpoint =
				oid === oids.int4range ? oids.int4 : oid === oids.int8range ? oids.int8 : oids.date
			const lower = view.getInt32(1)
			const start = elementText(endpoint, bytes.subarray(5, 5 + lower))
			const end = elementText(
				endpoint,
				bytes.subarray(9 + lower, 9 + lower + view.getInt32(5 + lower))
			)
			return `[${start},${end})`
		}
		case oids.vector: {
			const dims = view.getInt16(0)
			return `[${Arr.join(
				Array.from({ length: dims }, (_, i) => {
					const x = view.getFloat32(4 + 4 * i)
					return x === 0 ? "0" : String(x)
				}),
				","
			)}]`
		}
		case oids.record: {
			const columns = view.getInt32(0)
			let at = 4
			const attributes: Array<string> = []
			for (let i = 0; i < columns; i++) {
				const type = view.getInt32(at)
				const length = view.getInt32(at + 4)
				at += 8
				if (length < 0) {
					attributes.push(nullAttribute)
					continue
				}
				const attribute = bytes.subarray(at, at + length)
				at += length
				attributes.push(
					recordAttribute(
						type === oids.bool ? (attribute[0] === 1 ? "t" : "f") : elementText(type, attribute)
					)
				)
			}
			return recordText(attributes)
		}
		default:
			return fail(`an element of type ${oid}, which grizzle sends none of`)
	}
}

/** A malformed binary value, the test's own error. */
const fail = (why: string): never => {
	throw new Error(`malformed binary element: ${why}`)
}

/**
 * A placeholder's value as its flight sends it: a sent one as it is, a bound one's measured array written
 * (codec/binary.ts writtenParam). A test's array refuses no value it writes, so a refusal is the test's own error, and
 * throws.
 */
export const sentParam = (param: Param | BoundParam): Param => {
	if (param instanceof Uint8Array) {
		return param
	}
	const written = writtenParam(param)
	if (!written.ok) {
		throw new Error(`a test's array refused as it is written: ${written.error.message}`)
	}
	return written.value
}

/**
 * An execution's result with its placeholders' values as its flight sends them (`sentParam`), which a test compares by
 * value: a measured array's writer is a function, its bytes the value.
 */
export const sentExecution = <E>(
	executed: Result.Result<Execution, E>
): Result.Result<Omit<Execution, "params"> & { readonly params: ReadonlyArray<Param> }, E> =>
	Result.map(executed, (e) => ({ ...e, params: Arr.map(e.params, sentParam) }))

/**
 * The elements of the binary array a placeholder carries, each its value's text (elementText), as its statement binds
 * it: a relation input's column. A text parameter carries no array, so reading one is the test's own error, and throws.
 */
export const paramArrayTexts = (param: Param | BoundParam): ReadonlyArray<string> => {
	const sent = sentParam(param)
	if (typeof sent === "string") {
		throw new Error("a text parameter where the test reads a column's binary array")
	}
	const array = readArrayBinary(sent)
	return Arr.map(array.elements, (element) =>
		element === null ? fail("a NULL element") : elementText(array.elementType, element)
	)
}

/** The OID of a stage column's pg_catalog type as its CREATE TABLE spells it (sql/print.ts printStageKind), by name. */
const stageTypeOids: Readonly<Record<string, number>> = {
	boolean: oids.bool,
	bool: oids.bool,
	bytea: oids.bytea,
	bigint: oids.int8,
	int8: oids.int8,
	smallint: oids.int2,
	int2: oids.int2,
	integer: oids.int4,
	int4: oids.int4,
	text: oids.text,
	real: oids.float4,
	float4: oids.float4,
	"double precision": oids.float8,
	float8: oids.float8,
	money: oids.money,
	inet: oids.inet,
	cidr: oids.cidr,
	date: oids.date,
	numeric: oids.numeric,
	uuid: oids.uuid
}

/** A stage column's declaration in its CREATE TABLE (sql/print.ts printStageColumns): `"c<n>" <type>`. */
const stageColumnDeclaration = regex('"c(\\d+)" ((?:"[^"]*"|[^,()"])+(?:\\([^)]*\\))?)', "g")

/** A declared type's collation, its modifier and its schema, which name no type of their own. */
const columnCollation = regex(" COLLATE .*")
const typeModifier = regex("\\(.*\\)")
const typeSchema = regex("^.*\\.")

/**
 * Column `column` (from 0, past the ordinal and the document) of a stage's rows as its COPY streams them (codec/binary.ts
 * copyRows), each value the canonical text of its element read by the column's type as the stage's CREATE TABLE states
 * it: the reference a test reads a staged input's values by, as it reads a Bind array's (`paramArrayTexts`).
 */
export const stageColumnTexts = (step: StageStep, column: number): ReadonlyArray<string> => {
	const declared = Arr.fromIterable(Str.matchAll(stageColumnDeclaration)(step.stage.create))
	const spelled = Arr.findFirst(declared, (m) => Number(m[1]) === column + 1).pipe((found) =>
		found._tag === "Some" ? found.value[2] : undefined
	)
	if (spelled === undefined) {
		return fail(`stage column c${column + 1} is declared`)
	}
	const name = Str.trim(
		Str.replaceAll(
			'"',
			""
		)(
			Str.replace(
				typeSchema,
				""
			)(Str.replace(typeModifier, "")(Str.replace(columnCollation, "")(spelled)))
		)
	)
	const oid = stageTypeOids[name] ?? fail(`a stage column of a type the test reads: ${spelled}`)
	const stream = step.rows.open()
	const pieces: Array<Uint8Array> = []
	let last = false
	while (!last) {
		const piece = stream.next(1 << 20)
		if (!piece.ok) {
			return fail(`the stage's stream is read: ${piece.error._tag}`)
		}
		pieces.push(piece.value.bytes)
		last = piece.value.last
	}
	const bytes = new Uint8Array(Arr.reduce(pieces, 0, (n, p) => n + p.length))
	let at = 0
	for (const p of pieces) {
		bytes.set(p, at)
		at += p.length
	}
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
	let offset = 11 + 4 + 4
	const texts: Array<string> = []
	for (let row = 0; row < step.rows.count; row++) {
		const fields = view.getInt16(offset)
		offset += 2
		for (let field = 0; field < fields; field++) {
			const length = view.getInt32(offset)
			offset += 4
			const value = length < 0 ? undefined : bytes.subarray(offset, offset + length)
			offset += Math.max(length, 0)
			if (field === column + 2) {
				texts.push(value === undefined ? fail("a NULL stage value") : elementText(oid, value))
			}
		}
	}
	return texts
}

/** The bytes a stage's COPY streams (codec/binary.ts copyRows), read whole: what a flight sends of the stage's rows. */
export const copyStreamBytes = (rows: CopyRows): number => {
	const stream = rows.open()
	let bytes = 0
	let last = false
	while (!last) {
		const piece = stream.next(1 << 20)
		if (!piece.ok) {
			return fail(`the stage's stream is read: ${piece.error.message}`)
		}
		bytes += piece.value.bytes.length
		last = piece.value.last
	}
	return bytes
}
