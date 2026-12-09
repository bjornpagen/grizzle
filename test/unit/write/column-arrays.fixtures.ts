/** What the properties of column-arrays.test.ts read: its spaces, models and helpers. */

import { element, type Gen, int } from "@bjornpagen/testing/gen"
import { textParam } from "#compiler/codec/scalar.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { bytea, int8 } from "#compiler/public/fields.ts"
import { str } from "#compiler/public/text.ts"
import { typedColumnArray } from "#compiler/runtime/write/arrays.ts"
import type { MemberCell } from "#compiler/runtime/write/draw.ts"
import { describeFieldOrThrow } from "#compiler/scalar/registry.ts"
import { AdmittedBytes } from "#compiler/scalar/values/bytes.ts"

/** The types of a column a case sends. */
const types = ["bytea", "text", "bigint"] as const

type ColumnType = (typeof types)[number]

/** A case: a column's type and how many rows it holds. */
interface ArrayCase {
	readonly type: ColumnType
	readonly rows: number
}

export const caseGen: Gen<ArrayCase> = (source) => ({
	type: source.draw(element(types)),
	rows: source.draw(int(0, 2))
})

/** Each column type's field, its scalar type described once. */
const scalarOf = (type: ColumnType) => {
	switch (type) {
		case "bytea":
			return describeFieldOrThrow(bytea, SourceLoc("a bytea column", [])).scalar
		case "text":
			return describeFieldOrThrow(str.regex("^[a-z]{0,8}$"), SourceLoc("a text column", [])).scalar
		case "bigint":
			return describeFieldOrThrow(int8, SourceLoc("a bigint column", [])).scalar
	}
}

/** A row's cell of a column of the type: a bytes value, or a parameter text. */
const cellOf = (type: ColumnType, at: number): MemberCell =>
	type === "bytea"
		? new AdmittedBytes(Uint8Array.of(at, 1))
		: textParam(type === "text" ? "ab" : `${at}`)

/** A case's column as its placeholder carries it. */
export const columnOf = (c: ArrayCase) =>
	typedColumnArray(
		"Rows",
		"column 1",
		scalarOf(c.type),
		Array.from({ length: c.rows }, (_, at) => cellOf(c.type, at))
	)

/** Whether a column of the type is sent as a binary array: a bytes or a text column's. */
export const sentBinary = (type: ColumnType): boolean => type !== "bigint"

export type ArraySituation =
	| "a bytea column"
	| "a text column"
	| "a bigint column"
	| "a column of no row"

/** The situation of a column of the type. */
export const situationOf = (type: ColumnType): ArraySituation => {
	switch (type) {
		case "bytea":
			return "a bytea column"
		case "text":
			return "a text column"
		case "bigint":
			return "a bigint column"
	}
}
