import { utf8Text } from "@bjornpagen/grizzle-text/decode"
import { Array as Arr, Option } from "effect"

/**
 * The bytes a Go heap profile counts live: the sum of its samples' inuse_space, read from the profile's protobuf
 * (github.com/google/pprof/proto/profile.proto: a Profile's field 1 holds its ValueTypes, each a type named by an index
 * into the string table, field 6; field 2 its Samples, each with its values in field 2, one per ValueType). The profile
 * is the one runtime/pprof writes, gunzipped. None where it has no inuse_space value or is no profile. A string that
 * is no UTF-8 names no value type, so it reads as none.
 */
export const inuseBytes = (profile: Uint8Array): Option.Option<number> => {
	const types: Array<number> = []
	const samples: Array<ReadonlyArray<bigint>> = []
	const strings: Array<string | undefined> = []
	for (const field of fieldsOf(profile)) {
		if (field.number === 1 && field.kind === "bytes") {
			for (const inner of fieldsOf(field.bytes)) {
				if (inner.number === 1 && inner.kind === "varint") {
					types.push(Number(inner.value))
				}
			}
		} else if (field.number === 2 && field.kind === "bytes") {
			const values: Array<bigint> = []
			for (const inner of fieldsOf(field.bytes)) {
				if (inner.number === 2) {
					for (const value of inner.kind === "varint" ? [inner.value] : packedOf(inner.bytes)) {
						values.push(value)
					}
				}
			}
			samples.push(values)
		} else if (field.number === 6 && field.kind === "bytes") {
			strings.push(utf8Text(field.bytes))
		}
	}
	return Option.map(
		Arr.findFirstIndex(types, (type) => strings[type] === "inuse_space"),
		(at) => Number(Arr.reduce(samples, 0n, (total, values) => total + (values[at] ?? 0n)))
	)
}

/** A protobuf field as its wire type carries it: a varint, or a length-delimited run of bytes. */
type Field =
	| Readonly<{ number: number; kind: "varint"; value: bigint }>
	| Readonly<{ number: number; kind: "bytes"; bytes: Uint8Array }>

/** A varint at `at` of `bytes`, and where the next value starts. */
const varintAt = (bytes: Uint8Array, at: number): readonly [bigint, number] => {
	let value = 0n
	let shift = 0n
	let next = at
	for (;;) {
		const byte = bytes[next] ?? 0
		next += 1
		value |= BigInt(byte & 0x7f) << shift
		shift += 7n
		if (byte < 0x80 || next >= bytes.length) {
			return [value, next]
		}
	}
}

/** The fields of a protobuf message, in order; fixed-width ones (wire types 1 and 5) skipped, as a profile has none it reads. */
const fieldsOf = (bytes: Uint8Array): ReadonlyArray<Field> => {
	const fields: Array<Field> = []
	let at = 0
	while (at < bytes.length) {
		const [key, afterKey] = varintAt(bytes, at)
		const number = Number(key >> 3n)
		const wire = Number(key & 7n)
		if (wire === 0) {
			const [value, next] = varintAt(bytes, afterKey)
			at = next
			fields.push({ number, kind: "varint", value })
		} else if (wire === 2) {
			const [length, start] = varintAt(bytes, afterKey)
			at = start + Number(length)
			fields.push({ number, kind: "bytes", bytes: bytes.subarray(start, at) })
		} else {
			at = afterKey + (wire === 1 ? 8 : 4)
		}
	}
	return fields
}

/** The varints of a packed repeated field. */
const packedOf = (bytes: Uint8Array): ReadonlyArray<bigint> => {
	const values: Array<bigint> = []
	for (let at = 0; at < bytes.length;) {
		const [value, next] = varintAt(bytes, at)
		values.push(value)
		at = next
	}
	return values
}
