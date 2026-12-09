/** What the property of bounded-capture.test.ts reads: its answers, its programs and the session that sends them. */

import { array, element, type Gen, int, shuffled } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { emptyCodebook } from "#compiler/ir/codes.ts"
import { capabilitySet, type ScalarType } from "#compiler/ir/scalar.ts"
import type { PartDivision } from "#compiler/lower/parts.ts"
import type { DeliveredPart } from "#compiler/lower/shapes/index.ts"
import type { StatementRoots } from "#compiler/runtime/lower/tree.ts"
import { nativeCapabilities, plainType } from "#compiler/scalar/native.ts"
import type { Run } from "#test/support/oracle/compare.ts"
import type { QueryRunner } from "#test/support/oracle/install/capture.ts"
import type { Sent } from "#test/support/oracle/runner.ts"

/** A one-part program's one column: an int4, each delivered row one result row, or a bytes value, one per chunk. */
type Column = "int4" | "bytes"

/**
 * An answer a side's statement sends and the delivered rows its comparison admits: each delivered row `ord` carries
 * the value `ord`, in `chunks` result rows (one for an int4), the result rows sent in `order`.
 */
interface BoundedCapture {
	readonly column: Column
	readonly chunks: ReadonlyArray<number>
	readonly admitted: number
	/** The result rows in the order the session sends them, each its delivered row's ord and its chunk. */
	readonly order: ReadonlyArray<readonly [number, number]>
}

/** What the capture found: the whole answer, or a prefix past the admitted rows; and whether a value came in chunks. */
export type CaptureSituation =
	| "whole"
	| "past"
	| "chunked past the admitted count"
	| "chunked read whole"

/** The result rows of an answer, each its delivered row's ord and its chunk, in delivered order. */
const resultRows = (chunks: ReadonlyArray<number>): ReadonlyArray<readonly [number, number]> =>
	Arr.flatMap(chunks, (k, ord) => Array.from({ length: k }, (_, chunk) => [ord, chunk] as const))

/** An answer of up to four delivered rows, each in up to three chunks of a bytes column, under up to four admitted. */
export const boundedCaptureGen: Gen<BoundedCapture> = (source) => {
	const column = source.draw(element(["int4", "bytes"]))
	const delivered = source.draw(array(int(1, 3), { min: 0, max: 4 }))
	const chunks = column === "int4" ? Arr.map(delivered, () => 1) : delivered
	const rows = resultRows(chunks)
	return {
		column,
		chunks,
		admitted: source.draw(int(0, 4)),
		order: source.draw(shuffled(rows, { min: rows.length, max: rows.length }))
	}
}

/** The type of a column: an int4, or a bytes value of the storage capability alone. */
const columnType = (column: Column): ScalarType => {
	switch (column) {
		case "int4":
			return plainType("int4")
		case "bytes":
			return { carrier: "bytes", caps: capabilitySet(nativeCapabilities.bytes), domain: undefined }
	}
}

/** The program of one main part delivering `column`. */
export const programOf = (
	column: Column
): { readonly parts: PartDivision; readonly roots: StatementRoots<DeliveredPart> } => ({
	parts: { kind: "one" },
	roots: [
		{
			statement: {
				role: { kind: "main" },
				heading: [{ name: statedFieldName("v"), type: columnType(column) }],
				fused: [],
				answer: 0
			},
			attachments: []
		}
	]
})

/** The base64url text of the one byte `ord`, a chunked bytes value's chunk 0. */
const byteText = (ord: number): string => Buffer.from([ord]).toString("base64url")

/** A value as format('%L') quotes it. */
const quoted = (text: string): string => `'${text}'`

/**
 * The result row of delivered row `ord`'s chunk `chunk`, its cells as format('%L') quotes them: an int4's text, or a
 * chunked row's ord, chunk, value text and length, the value in chunk 0 and every later chunk's cells empty.
 */
const resultRow = (
	column: Column,
	ord: number,
	chunk: number
): Readonly<Record<string, string>> => {
	switch (column) {
		case "int4":
			return { c1: quoted(String(ord)) }
		case "bytes":
			return chunk === 0
				? { c1: quoted(String(ord)), c2: quoted("0"), c3: quoted(byteText(ord)), c4: quoted("1") }
				: { c1: quoted(String(ord)), c2: quoted(String(chunk)), c3: quoted(""), c4: quoted("") }
	}
}

/** The result width of a column's delivery: an int4's one cell, a chunked row's ord, chunk, value and length. */
const widthOf = (column: Column): number => {
	switch (column) {
		case "int4":
			return 1
		case "bytes":
			return 4
	}
}

/** The text a capture assembles of delivered row `ord`: the int4's text, or the bytes value's hex. */
export const deliveredText = (column: Column, ord: number): string => {
	switch (column) {
		case "int4":
			return String(ord)
		case "bytes":
			return `\\x${Buffer.from([ord]).toString("hex")}`
	}
}

/** The LIMIT a capture's query ends with: none for a query read whole. */
const limitOf = (sql: string): Option.Option<number> =>
	Option.map(Str.lastIndexOf(" LIMIT ")(sql), (at) => Number(Str.slice(at + 7)(sql)))

/** A session sending `capture`'s answer: its result rows in its order, as many as each query's LIMIT reads. */
export const answeringSession = (capture: BoundedCapture): QueryRunner => {
	const fields = Array.from({ length: widthOf(capture.column) }, (_, i) => ({
		name: `c${i + 1}`,
		dataTypeId: 25
	}))
	return {
		query: (sql) =>
			Effect.sync(() => {
				const sent = Arr.map(capture.order, ([ord, chunk]) => resultRow(capture.column, ord, chunk))
				const rows = Option.match(limitOf(sql), {
					onNone: () => sent,
					onSome: (limit) => Arr.take(sent, limit)
				})
				return { command: "SELECT", rowCount: rows.length, rows, fields }
			})
	}
}

/** A capture of a one-part program of `column` as a run of `name`, its extent the capture's. */
export const runOfSent = (name: string, column: Column, sent: Sent): Run => ({
	name,
	extent: sent.extent,
	statements: Arr.map(sent.parts, (part) => ({
		label: part.labeled.label,
		columns: ["v"],
		parentKeyWidth: 0,
		types: [columnType(column)],
		codes: emptyCodebook,
		unstated: { kind: "none" },
		rows: part.rows
	}))
})
