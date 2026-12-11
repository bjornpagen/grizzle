/**
 * A statement's execution in the call's one flight: its text and its placeholders' values, the columns of a stratum's
 * nested rows among them, each written once for every statement that sends it (`NestedSource`).
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import type * as Result from "@bjornpagen/grizzle-text/base/result"
import { type ElementSend, measuredArray } from "#compiler/codec/binary.ts"
import type { StoredRelationName } from "#compiler/core/ids.ts"
import type { Prepared } from "#compiler/core/prepared.ts"
import type { BoundParam } from "#compiler/core/wire.ts"
import type { LiteralBound, ValuesColumn } from "#compiler/ir/products.ts"
import type { WriteText } from "#compiler/runtime/write/parted.ts"

/**
 * What one execution of an artifact statement does: `fill`, a carrier's fill (write/carriers/carriers.ts carrierStash);
 * or `statement`, any other.
 */
export type ExecutionPart = "statement" | "fill"

/**
 * One execution of an artifact statement: its prepared text, its placeholders' values, each array measured and written
 * before its flight (core/wire.ts BoundParam), and what it is.
 */
export interface Execution {
	readonly text: Prepared<WriteText>
	readonly params: ReadonlyArray<BoundParam>
	readonly part: ExecutionPart
}

/**
 * A stratum's host-filled rows of one relation as their placeholders carry them: their sent layout's columns' elements in
 * the array binary format (codec/binary.ts columnSend), and each column's values row by row in the same order, its
 * key's first: a walk's nested rows' cells read through the rows, a fresh family's members' columns as its fill kept
 * them (runtime/write/fresh.ts FreshMembers).
 */
export interface NestedCells {
	readonly relation: StoredRelationName
	readonly sends: ReadonlyArray<ElementSend<unknown>>
	readonly columns: ReadonlyArray<ValuesColumn>
}

/**
 * The array of column `part` of `rows` as a nested rows placeholder carries it: one array in the array binary format
 * of the column's cells, each its column's element, measured (codec/binary.ts measuredArray).
 */
const nestedColumn = (
	cells: NestedCells,
	send: ElementSend<unknown>,
	part: number
): Result.Result<BoundParam, LiteralBound> =>
	measuredArray(
		send,
		cells.relation,
		`column ${part + 1}`,
		defined(cells.columns[part], "a column of the sent layout")
	)

/**
 * A stratum's nested rows of one relation as every statement that sends them reads them: their cells, and each column
 * of their sent layout, by its part, written whole once, so no statement writes a column of a source another statement
 * sends. A write builds each of its sources once (runtime/write/bind.ts).
 */
export interface NestedSource {
	readonly cells: NestedCells
	readonly columns: ReadonlyArray<Result.Result<BoundParam, LiteralBound>>
}

/** The source of `cells` (`NestedSource`): each column of their sent layout written over every row. */
export const nestedSource = (cells: NestedCells): NestedSource => ({
	cells,
	columns: cells.sends.map((send, part) => nestedColumn(cells, send, part))
})
