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
 *   ordinal from 1 over the whole stream, its document's int4 ordinal, and each column's length and bytes, those of the
 *   element at that place of the column's Bind array (codec/binary.ts binaryArray, read as array_recv reads it), then the
 *   trailer -1 and nothing after it. The rows are cut into drawn documents, each its own columns (codec/binary.ts
 *   StagedDocument), some of no row and ordinals skipped, as a load's are; a call is one, ordinal 0.
 *
 * Carriers: every carrier the binary round trip sends (test/pg/codec/binary.fixtures.ts binaryCases, each drawn at its
 * edges: NaN, infinities, -0, U+10FFFF, combining marks), a bytea of every byte value, and a text of 4-byte code points
 * longer than a frame.
 *
 * Oracle: binary COPY's and the array binary format's layouts (PostgreSQL's protocol and arrayfuncs.c array_send),
 * restated as a parser here, over the Bind encoder's own element bytes.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { array, constant, element, type Gen, int, oneOf } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import {
	binaryArray,
	type CopyRows,
	columnSend,
	copyRows,
	encodedCopyRows,
	encodedRows,
	measuredArray,
	type StagedDocument
} from "#compiler/codec/binary.ts"
import { carrierSpecOf } from "#compiler/codec/scalar.ts"
import type { ParamBinary, StagedColumn } from "#compiler/core/wire.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { rosterOf, type ScalarType, wildcardText } from "#compiler/ir/scalar.ts"
import { parseValue } from "#compiler/scalar/values/identity.ts"
import { binaryCases, type BinaryLabel } from "#test/pg/codec/binary.fixtures.ts"
import { succeeded } from "#test/support/assert.ts"
import { f } from "#test/support/fixtures/ir/desc.ts"
import { scalarOf } from "#test/support/fixtures/ir/scalar.ts"
import { kindRosterCodes } from "#test/support/pg/codec/scalar.fixtures.ts"
import { codecTypes } from "#test/support/unit/codec/support.ts"

/** What a stream case reached. */
type StreamFeature =
	| `${BinaryLabel} streamed`
	| "a bytea of every byte value"
	| "a value longer than a frame"
	| "a frame shorter than the header"
	| "no row"
	| "rows of several documents"
	| "a document of no row"

/** One column of a drawn stream: its label, its type and its values, one per row, as a caller states them. */
interface DrawnColumn {
	readonly label: BinaryLabel | "bytea" | "long text"
	readonly type: ScalarType
	readonly values: ReadonlyArray<unknown>
}

/** A drawn stream: its rows' count, its columns, its documents and the frame a session reads it at. */
interface DrawnStream {
	readonly rows: number
	readonly columns: Arr.NonEmptyReadonlyArray<DrawnColumn>
	readonly documents: ReadonlyArray<DrawnDocument>
	readonly frame: number
}

/** A drawn document of a stream: its ordinal, and its rows', `count` of them from the stream's row `start`. */
interface DrawnDocument {
	readonly document: number
	readonly start: number
	readonly count: number
}

/**
 * The stream's `rows` cut into documents in order: one, ordinal 0, as a call is, or several, each of a drawn count,
 * none among them, and each ordinal past the one before by one or more, as a load's documents of no row of a stage
 * are skipped.
 */
const documentsGen =
	(rows: number): Gen<ReadonlyArray<DrawnDocument>> =>
	(source) => {
		if (source.draw(element([false, true]))) {
			return [{ document: 0, start: 0, count: rows }]
		}
		const documents: Array<DrawnDocument> = []
		let start = 0
		let document = source.draw(int(0, 3))
		while (start < rows || documents.length === 0) {
			const count = source.draw(int(0, Math.max(0, rows - start)))
			documents.push({ document, start, count })
			start += count
			document += source.draw(int(1, 3))
		}
		return documents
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
	return { rows, columns: [first, ...rest], documents: source.draw(documentsGen(rows)), frame }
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

/**
 * The drawn stream's documents as copyRows reads them (codec/binary.ts StagedDocument): each its ordinal, its count and
 * the stream's columns read from its first row, so the value at a document's place is the column's at the stream's.
 */
const stagedDocumentsOf = (
	stream: DrawnStream,
	columns: ReadonlyArray<StagedColumn>
): ReadonlyArray<StagedDocument> =>
	Arr.map(stream.documents, (d) => ({
		document: d.document,
		count: d.count,
		columns: Arr.map(columns, (c): StagedColumn => ({
			length: (at) => c.length(d.start + at),
			write: (at, out) => c.write(d.start + at, out)
		}))
	}))

/** The document ordinal of the stream's row `row`, as its drawn documents cut it. */
const documentOfRow = (stream: DrawnStream, row: number): number => {
	for (const d of stream.documents) {
		if (row >= d.start && row < d.start + d.count) {
			return d.document
		}
	}
	throw new Error(`row ${row} of no document`)
}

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
			"no row",
			"rows of several documents",
			"a document of no row"
		] satisfies ReadonlyArray<Reached<StreamFeature>>,
		check: (_, c: Case<StreamFeature>) => (drawn) =>
			Effect.sync(() => {
				const columns = copyColumnsOf(drawn)
				const rows = succeeded(copyRows("Case", stagedDocumentsOf(drawn, columns)))
				assert.equal(rows.count, drawn.rows, "the stream counts every document's rows")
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
					assert.equal(r.int16(), 2 + drawn.columns.length, `row ${row}'s field count`)
					assert.equal(r.int32(), 4, `row ${row}'s ordinal is an int4`)
					assert.equal(r.int32(), row + 1, `row ${row}'s ordinal`)
					assert.equal(r.int32(), 4, `row ${row}'s document is an int4`)
					assert.equal(r.int32(), documentOfRow(drawn, row), `row ${row}'s document`)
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
				if (Arr.filter(drawn.documents, (d) => d.count > 0).length > 1) {
					c.note("rows of several documents")
				}
				if (drawn.documents.length > 1 && Arr.some(drawn.documents, (d) => d.count === 0)) {
					c.note("a document of no row")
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
			},
			{
				file: "packages/engine/src/codec/binary.ts",
				original: "\t\tout.int32(d.document)",
				replacement: "\t\tout.int32(at)",
				why: "A row carries its document's place among the stream's documents, not its ordinal: a load's documents of no row skip ordinals."
			},
			{
				file: "packages/engine/src/codec/binary.ts",
				original: "\t\trow += 1\n\t\tplace += 1",
				replacement: "\t\trow += 1\n\t\tplace = row",
				why: "A row's ordinal restarts at each document, so two rows of one stage share an ordinal."
			}
		]
	})

/**
 * A document's rows written apart (codec/binary.ts encodedRows, as a load's worker thread writes them) and streamed
 * together (encodedCopyRows) are copyRows's stream of the same documents, byte for byte, read at any frame: each row's
 * ordinal rewritten to its place over the whole stream.
 */
export const aStagesRowsWrittenPerDocumentStreamAsCopyRowsStreamsThem = property.explore(
	streamGen,
	{
		needs: {},
		situations: [
			"rows of several documents",
			"a document of no row",
			"a frame shorter than the header"
		] satisfies ReadonlyArray<Reached<StreamFeature>>,
		check: (_, c: Case<StreamFeature>) => (drawn) =>
			Effect.sync(() => {
				const columns = copyColumnsOf(drawn)
				const documents = stagedDocumentsOf(drawn, columns)
				const whole = joined(
					Arr.map(piecesOf(succeeded(copyRows("Case", documents)), drawn.frame), (p) => p.bytes)
				)
				const encoded = Arr.map(documents, (d) => succeeded(encodedRows(d)))
				const rows = succeeded(encodedCopyRows("Case", encoded))
				assert.equal(rows.count, drawn.rows, "the encoded stream counts every document's rows")
				const pieces = piecesOf(rows, drawn.frame)
				const bound = Math.max(drawn.frame, headerBytes + trailerBytes)
				for (const [i, piece] of pieces.entries()) {
					assert.ok(
						piece.bytes.length > 0 && piece.bytes.length <= bound,
						`piece ${i} holds one byte to a frame`
					)
				}
				assert.deepEqual(
					joined(Arr.map(pieces, (p) => p.bytes)),
					whole,
					"the encoded stream is copyRows's"
				)
				if (Arr.filter(drawn.documents, (d) => d.count > 0).length > 1) {
					c.note("rows of several documents")
				}
				if (drawn.documents.length > 1 && Arr.some(drawn.documents, (d) => d.count === 0)) {
					c.note("a document of no row")
				}
				if (drawn.frame < headerBytes) {
					c.note("a frame shorter than the header")
				}
			}),
		oracle: { kind: "second-implementation", name: "copyRows's stream of the same documents" },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/codec/binary.ts",
				original:
					"\t\t\tview.setInt32(defined(d.ordinals[row], \"a row's ordinal's place\"), base + row + 1)",
				replacement:
					"\t\t\tview.setInt32(defined(d.ordinals[row], \"a row's ordinal's place\"), row + 1)",
				why: "Each document's rows keep their ordinals from 1, so two rows of one stage share an ordinal."
			}
		]
	}
)

/** A variant of four arms: none, an int4, a float8 (its zero sign an attribute beside it), and a text and a bigint domain. */
const variantType = scalarOf(
	{
		kind: "variant",
		name: "Mixed",
		roster: "MixedKind",
		arms: [
			{ handle: "none", fields: [], check: undefined },
			{ handle: "count", fields: [{ name: "n", desc: f.integer }], check: undefined },
			{ handle: "score", fields: [{ name: "s", desc: f.pg("float8") }], check: undefined },
			{
				handle: "word",
				fields: [
					{ name: "w", desc: f.wildcard },
					{ name: "c", desc: f.domain("Cents", f.bigint, undefined) }
				],
				check: undefined
			}
		]
	},
	{ MixedKind: ["none", "count", "score", "word"] }
)

/** The codes a fresh installation gives the variant's roster. */
const variantCodes = firstCodebook([
	defined(
		rosterOf(scalarOf(f.closedId("MixedKind"), { MixedKind: ["none", "count", "score", "word"] })),
		"the variant's roster"
	)
])

/** A variant's value of a drawn arm, -0, NaN and long texts among its fields. */
type MixedTag = "none" | "count" | "score" | "word"

/** A drawn variant value, its tag typed for the case's note. */
type MixedValue = { readonly tag: MixedTag } & Readonly<Record<string, unknown>>

const variantValueGen: Gen<MixedValue> = oneOf<MixedValue>([
	constant<MixedValue>({ tag: "none" }),
	(source) => ({ tag: "count", n: source.draw(int(-2_147_483_648, 2_147_483_647)) }),
	(source) => ({
		tag: "score",
		s: source.draw(element([0, -0, 1.5, -1e308, Number.NaN, Number.POSITIVE_INFINITY]))
	}),
	(source) => ({
		tag: "word",
		w: source.draw(element(["", "é", "\u{10ffff}", longText(40)])),
		c: BigInt(source.draw(int(-1_000_000, 1_000_000)))
	})
])

/** How many attributes a record of each arm holds, the rest NULL: its tag, its fields, and a float's zero sign. */
const heldAttributes: Readonly<Record<MixedTag, number>> = { none: 1, count: 2, score: 3, word: 3 }

/** The attributes of each record of a binary array of a composite (record_send's layout), each its bytes or NULL. */
const recordsOf = (param: ParamBinary): ReadonlyArray<ReadonlyArray<Uint8Array | "null">> =>
	Arr.map(elementsOf(param), (record) => {
		const r = new Reader(record)
		const attributes = r.int32()
		return Array.from({ length: attributes }, () => {
			r.int32()
			const length = r.int32()
			return length < 0 ? "null" : r.take(length)
		})
	})

/**
 * A variant staged for a COPY is its attributes, one stage column each (codec/binary.ts StagedSends `attributes`), and
 * every row's columns are the attributes of the record its Bind array's element carries, byte for byte: its tag, each
 * field of its arm, a float's zero sign beside it, and NULL for every attribute of every other arm.
 */
export const aStagedVariantsColumnsAreItsBindRecordsAttributes = property.explore(
	array(variantValueGen, { min: 1, max: 40 }),
	{
		needs: {},
		situations: ["none", "count", "score", "word"] satisfies ReadonlyArray<
			Reached<"none" | "count" | "score" | "word">
		>,
		check: (_, c: Case<"none" | "count" | "score" | "word">) => (values) =>
			Effect.sync(() => {
				const spec = carrierSpecOf(variantType, variantCodes)
				const admitted = Arr.map(values, (v) => succeeded(parseValue(spec, v)))
				const send = columnSend(variantType, variantCodes)
				const columns = measuredArray(send, "Case", admitted).staged
				const rows = succeeded(copyRows("Case", [{ document: 0, count: admitted.length, columns }]))
				const bytes = joined(Arr.map(piecesOf(rows, 7), (p) => p.bytes))
				const records = recordsOf(succeeded(binaryArray(send, "Case", "v", admitted)))
				const r = new Reader(bytes)
				r.take(signature.length)
				r.int32()
				r.int32()
				for (const [row, record] of records.entries()) {
					const tag = defined(values[row], "the row's value").tag
					assert.equal(
						Arr.filter(record, (a) => a !== "null").length,
						heldAttributes[tag],
						`row ${row}'s record holds its tag and its arm's attributes alone, every other NULL`
					)
					assert.equal(
						r.int16(),
						2 + record.length,
						`row ${row}'s fields are the ordinals and each attribute`
					)
					r.int32()
					assert.equal(r.int32(), row + 1, `row ${row}'s ordinal`)
					r.int32()
					assert.equal(r.int32(), 0, `row ${row}'s document, a call's one`)
					for (const [i, attribute] of record.entries()) {
						const length = r.int32()
						assert.deepEqual(
							length < 0 ? "null" : r.take(length),
							attribute,
							`row ${row}'s attribute ${i} is its Bind record's`
						)
					}
				}
				assert.equal(r.int16(), -1, "the trailer")
				for (const v of values) {
					c.note(v.tag)
				}
			}),
		oracle: {
			kind: "specification",
			name: "record_send's layout of each Bind element, attribute by attribute, against binary COPY's fields"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/codec/binary.ts",
				original: "\t\t\treturn attribute === undefined ? -1 : attributeBytes(v, attribute)",
				replacement: "\t\t\treturn attribute === undefined ? 0 : attributeBytes(v, attribute)",
				why: "Another arm's attribute is staged as an empty value, not NULL, so the reader builds a record no Bind delivers."
			}
		]
	}
)
