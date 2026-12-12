/**
 * A stage's binary COPY stream (codec/binary.ts copyRows, CopyRows `open`) is the same bytes however a session cuts it
 * into CopyData, and those bytes are binary COPY's rows of the very elements a Bind array of the same values carries:
 *
 * - Framing: read at a drawn frame (one byte up, the frames that cut a 4-byte code point or a long value at every
 *   offset among them), the pieces join to the pieces read at a frame that takes the stream whole; each piece holds at
 *   least one byte and at most the frame's bytes (the header and the trailer never split, so a frame shorter than them
 *   takes them whole); the last piece alone says it is last.
 * - Bytes: the whole stream parses as PostgreSQL's binary COPY reads it (copyfromparse.c ReceiveCopyBinaryHeader,
 *   CopyFromBinaryOneRow): its signature, flags 0 and no header extension, then each row its field count, its int4
 *   ordinal from 1, and each column's length and bytes, those of the element at that place of the column's Bind array
 *   (codec/binary.ts binaryArray, read as array_recv reads it), then the trailer -1 and nothing after it.
 *
 * Carriers: every carrier the binary round trip sends (test/pg/codec/binary.fixtures.ts binaryCases, each drawn at its
 * edges: NaN, infinities, -0, U+10FFFF, combining marks), a bytea of every byte value, and a text of 4-byte code points
 * longer than a frame.
 *
 * Oracle: binary COPY's and the array binary format's layouts (PostgreSQL's protocol and arrayfuncs.c array_send),
 * restated as a parser here, over the Bind encoder's own element bytes.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { array, element, type Gen, int, oneOf } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import {
	binaryArray,
	type CopyRows,
	columnSend,
	copyRows,
	measuredArray
} from "#compiler/codec/binary.ts"
import { carrierSpecOf } from "#compiler/codec/scalar.ts"
import type { ParamBinary, StagedColumn } from "#compiler/core/wire.ts"
import { type ScalarType, wildcardText } from "#compiler/ir/scalar.ts"
import { parseValue } from "#compiler/scalar/values/identity.ts"
import { binaryCases, type BinaryLabel } from "#test/pg/codec/binary.fixtures.ts"
import { succeeded } from "#test/support/assert.ts"
import { kindRosterCodes } from "#test/support/pg/codec/scalar.fixtures.ts"
import { codecTypes } from "#test/support/unit/codec/support.ts"

/** What a stream case reached. */
type StreamFeature =
	| `${BinaryLabel} streamed`
	| "a bytea of every byte value"
	| "a value longer than a frame"
	| "a frame shorter than the header"
	| "no row"

/** One column of a drawn stream: its label, its type and its values, one per row, as a caller states them. */
interface DrawnColumn {
	readonly label: BinaryLabel | "bytea" | "long text"
	readonly type: ScalarType
	readonly values: ReadonlyArray<unknown>
}

/** A drawn stream: its rows' count, its columns and the frame a session reads it at. */
interface DrawnStream {
	readonly rows: number
	readonly columns: Arr.NonEmptyReadonlyArray<DrawnColumn>
	readonly frame: number
}

/** A bytea of the 256 byte values, in a drawn rotation. */
const everyByte: Gen<Uint8Array> = (source) => {
	const at = source.draw(int(0, 255))
	return Uint8Array.from({ length: 256 }, (_, i) => (i + at) & 0xff)
}

/** Byteas: empty, every byte value, or a few drawn bytes. */
const byteaGen: Gen<Uint8Array> = oneOf([
	everyByte,
	(source) => Uint8Array.from(source.draw(array(int(0, 255), { min: 0, max: 9 })))
])

/** A text of `n` copies of U+10FFFF, 4 UTF-8 bytes each, so a frame cuts it inside a code point at most offsets. */
const longText = (n: number): string => Str.repeat(n)("\u{10ffff}")

/** The header and the trailer of a binary COPY stream: signature, flags and extension length; the Int16 -1. */
const headerBytes = 11 + 4 + 4
const trailerBytes = 2

/**
 * One to three carriers' columns, a bytea column and a long text column, of no row, a few or a hundred, read at a frame
 * of one byte up to past a row: small frames cut every value, the header and long texts at every offset.
 */
const streamGen: Gen<DrawnStream> = (source) => {
	const rows = source.draw(oneOf([int(0, 0), int(1, 8), int(60, 120)]))
	const drawn = source.draw(array(element(binaryCases), { min: 1, max: 3 }))
	const columns: Array<DrawnColumn> = Arr.map(drawn, (c) => ({
		label: c.label,
		type: c.type,
		values: source.draw(array(c.values, { min: rows, max: rows }))
	}))
	if (source.draw(element([false, true]))) {
		columns.push({
			label: "bytea",
			type: codecTypes.bytes,
			values: source.draw(array(byteaGen, { min: rows, max: rows }))
		})
	}
	if (rows > 0 && source.draw(element([false, true]))) {
		const long = source.draw(int(0, rows - 1))
		const length = source.draw(int(5, 300))
		columns.push({
			label: "long text",
			type: wildcardText,
			values: Array.from({ length: rows }, (_, i) =>
				i === long ? longText(length) : `\u{1f600}${i}`
			)
		})
	}
	const frame = source.draw(oneOf([int(1, 32), int(33, 600), element([4_096, 65_536])]))
	const [first, ...rest] = columns
	if (first === undefined) {
		throw new Error("a drawn stream of no column")
	}
	return { rows, columns: [first, ...rest], frame }
}

/** Each column's values as its carrier's spec admits them, a bytea's held with its digest (AdmittedBytes). */
const admittedOf = (column: DrawnColumn): ReadonlyArray<unknown> =>
	Arr.map(column.values, (v) =>
		succeeded(parseValue(carrierSpecOf(column.type, kindRosterCodes), v))
	)

/**
 * The drawn stream's stage columns, each column's values admitted and measured as a call's are, its stage column the
 * measured array's (codec/binary.ts measuredArray `staged`): one column of each element's bytes, every carrier drawn here
 * being staged whole.
 */
const copyColumnsOf = (stream: DrawnStream): ReadonlyArray<StagedColumn> =>
	Arr.flatMap(
		stream.columns,
		(c) => measuredArray(columnSend(c.type, kindRosterCodes), "Case", admittedOf(c)).staged
	)

/** The pieces of `rows`' stream read at `frame`, every one until the last. */
const piecesOf = (
	rows: CopyRows,
	frame: number
): ReadonlyArray<{ bytes: Uint8Array; last: boolean }> => {
	const stream = rows.open()
	const pieces: Array<{ bytes: Uint8Array; last: boolean }> = []
	for (;;) {
		const piece = succeeded(stream.next(frame))
		pieces.push({ bytes: piece.bytes.slice(), last: piece.last })
		if (piece.last) {
			return pieces
		}
	}
}

/** The bytes of `parts`, joined. */
const joined = (parts: ReadonlyArray<Uint8Array>): Uint8Array => {
	const out = new Uint8Array(Arr.reduce(parts, 0, (n, p) => n + p.length))
	let at = 0
	for (const part of parts) {
		out.set(part, at)
		at += part.length
	}
	return out
}

/** A reader over bytes, in network order. */
class Reader {
	at = 0
	readonly #view: DataView
	readonly bytes: Uint8Array
	constructor(bytes: Uint8Array) {
		this.bytes = bytes
		this.#view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
	}
	int16(): number {
		const n = this.#view.getInt16(this.at)
		this.at += 2
		return n
	}
	int32(): number {
		const n = this.#view.getInt32(this.at)
		this.at += 4
		return n
	}
	take(n: number): Uint8Array {
		const out = this.bytes.slice(this.at, this.at + n)
		assert.equal(out.length, n, "a field's bytes are all there")
		this.at += n
		return out
	}
}

/** The elements of a one-dimensional binary array (array_send's layout), each its bytes; none for no dimension. */
const elementsOf = (param: ParamBinary): ReadonlyArray<Uint8Array> => {
	const r = new Reader(param)
	const dims = r.int32()
	r.int32()
	r.int32()
	if (dims === 0) {
		return []
	}
	const count = r.int32()
	r.int32()
	return Array.from({ length: count }, () => r.take(r.int32()))
}

/** The binary COPY signature, `PGCOPY\n\377\r\n\0`. */
const signature = Uint8Array.of(0x50, 0x47, 0x43, 0x4f, 0x50, 0x59, 0x0a, 0xff, 0x0d, 0x0a, 0x00)

/**
 * A stage's COPY stream joins to the same bytes at any frame, each piece one byte to a frame's bytes, and parses as
 * binary COPY's rows of the Bind arrays' own elements, ordinal first.
 */
export const aStagesCopyStreamIsTheSameBytesAtAnyFrameAndEachFieldIsItsBindArraysElement =
	property.explore(streamGen, {
		needs: {},
		situations: [
			...Arr.map(binaryCases, (c): StreamFeature => `${c.label} streamed`),
			"a bytea of every byte value",
			"a value longer than a frame",
			"a frame shorter than the header",
			"no row"
		] satisfies ReadonlyArray<Reached<StreamFeature>>,
		check: (_, c: Case<StreamFeature>) => (drawn) =>
			Effect.sync(() => {
				const columns = copyColumnsOf(drawn)
				const rows = succeeded(copyRows("Case", drawn.rows, columns))
				const pieces = piecesOf(rows, drawn.frame)
				const bytes = joined(Arr.map(pieces, (p) => p.bytes))
				const whole = piecesOf(rows, Math.max(bytes.length, headerBytes + trailerBytes))
				assert.equal(whole.length, 1, "a frame of the stream's length takes it whole")
				assert.deepEqual(
					bytes,
					whole[0]?.bytes ?? new Uint8Array(0),
					"the pieces join to the whole stream"
				)
				assert.deepEqual(
					Arr.map(pieces, (p) => p.last),
					Arr.map(pieces, (_, i) => i === pieces.length - 1),
					"the last piece alone is last"
				)
				const bound = Math.max(drawn.frame, headerBytes + trailerBytes)
				for (const [i, piece] of pieces.entries()) {
					assert.ok(piece.bytes.length > 0, `piece ${i} holds a byte`)
					assert.ok(
						piece.bytes.length <= bound,
						`piece ${i} of ${piece.bytes.length} bytes holds at most ${bound}`
					)
				}
				const elements = Arr.map(drawn.columns, (column) =>
					elementsOf(
						succeeded(
							binaryArray(columnSend(column.type, kindRosterCodes), "Case", "v", admittedOf(column))
						)
					)
				)
				const r = new Reader(bytes)
				assert.deepEqual(r.take(signature.length), signature, "the signature")
				assert.equal(r.int32(), 0, "no flag")
				assert.equal(r.int32(), 0, "no header extension")
				for (let row = 0; row < drawn.rows; row += 1) {
					assert.equal(r.int16(), 1 + drawn.columns.length, `row ${row}'s field count`)
					assert.equal(r.int32(), 4, `row ${row}'s ordinal is an int4`)
					assert.equal(r.int32(), row + 1, `row ${row}'s ordinal`)
					for (const [i, column] of elements.entries()) {
						const length = r.int32()
						assert.deepEqual(
							r.take(length),
							column[row] ?? new Uint8Array(0),
							`row ${row}'s column ${i} is its Bind array's element`
						)
					}
				}
				assert.equal(r.int16(), -1, "the trailer")
				assert.equal(r.at, bytes.length, "nothing after the trailer")
				for (const column of drawn.columns) {
					if (column.label === "bytea") {
						if (Arr.some(column.values, (v) => v instanceof Uint8Array && v.length === 256)) {
							c.note("a bytea of every byte value")
						}
					} else if (column.label === "long text") {
						if (
							Arr.some(column.values, (v) => typeof v === "string" && v.length * 2 > drawn.frame)
						) {
							c.note("a value longer than a frame")
						}
					} else {
						c.note(`${column.label} streamed`)
					}
				}
				if (drawn.frame < headerBytes) {
					c.note("a frame shorter than the header")
				}
				if (drawn.rows === 0) {
					c.note("no row")
				}
			}),
		oracle: {
			kind: "specification",
			name: "binary COPY's and the array binary format's layouts, over the Bind encoder's element bytes"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/codec/binary.ts",
				original: "\t\tout.int32(place + 1)",
				replacement: "\t\tout.int32(place)",
				why: "A stage's ordinals start at 0 where the Bind form's start at 1."
			}
		]
	})
