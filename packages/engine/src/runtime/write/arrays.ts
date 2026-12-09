/**
 * A column of a write's rows as its placeholder carries it: an array of its cells' texts, or of its bytes values, as
 * the columnar transport writes it.
 */
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import type * as Result from "@bjornpagen/grizzle-text/base/result"
import { byteaArray, textArray } from "#compiler/codec/bytea.ts"
import { columnLiteral } from "#compiler/codec/recordset.ts"
import { maxStringLength } from "#compiler/core/canonical.ts"
import type { EncodingFailure } from "#compiler/core/errors.ts"
import type { Param, ParamText } from "#compiler/core/wire.ts"
import type { LiteralBound } from "#compiler/ir/products.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import type { MemberCell } from "#compiler/runtime/write/draw.ts"
import type { AdmittedBytes } from "#compiler/scalar/values/bytes.ts"

/**
 * A column's array of nested rows' cells (write/family/additions.ts RowSource), its encoding chosen by its type alone,
 * never by its cells or their count (core/wire.ts Param): a bytes column's binary bytea[] (codec/bytea.ts byteaArray), a
 * text column's binary text[] (codec/bytea.ts textArray), any other's text array literal within the longest string
 * (codec/recordset.ts columnLiteral). Every row of a statement is in its relation's row layout, whose column holds a
 * bytes value in every row where its type is bytes and in none elsewhere (codec/scalar.ts cellOfText), so a cell of the
 * other kind is a defect.
 */
export const typedColumnArray = (
	input: string,
	column: string,
	type: ScalarType,
	cells: ReadonlyArray<MemberCell>
): Result.Result<Param, LiteralBound | EncodingFailure> => {
	if (type.carrier === "bytes") {
		return byteaArray(
			input,
			column,
			cells.map((cell) => bytesCell(input, column, cell))
		)
	}
	const texts = cells.map((cell) => textCell(input, column, cell))
	return type.carrier === "text"
		? textArray(input, column, texts)
		: columnLiteral(input, column, texts, (text) => text, maxStringLength)
}

/** A bytes column's cell: its admitted value. */
const bytesCell = (input: string, column: string, cell: MemberCell): AdmittedBytes =>
	typeof cell === "string" ? defect(`a bytes column ${column} of ${input} carrying a text`) : cell

/** A cell of a column of any other type: its parameter text. */
const textCell = (input: string, column: string, cell: MemberCell): ParamText =>
	typeof cell === "string" ? cell : defect(`a column ${column} of ${input} carrying bytes`)
