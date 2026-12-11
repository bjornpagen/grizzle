/**
 * A flight function's row read back (runtime/write/record.ts recordCells), without a database: each cell of a row of
 * any texts, written as PostgreSQL 19's record_out writes a record (src/backend/utils/adt/rowtypes.c: a cell that is
 * empty or holds a double quote, a backslash, a parenthesis, a comma or white space double-quoted, each double quote
 * and backslash inside doubled), reads back as the text it was.
 *
 * Oracle: a round trip, recordCells ∘ record_out = id, record_out written here from rowtypes.c.
 *
 * Features: a cell written bare, a cell quoted, an empty cell, a doubled quote, a doubled backslash.
 */
import { assert } from "@bjornpagen/testing/assert"
import { array, characterOf, string } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { recordCells } from "#compiler/runtime/write/record.ts"

type Feature = "bare" | "quoted" | "empty" | "doubled quote" | "doubled backslash"

/** The characters a cell holds, the ones record_out quotes among them. */
const cellChar = characterOf(Str.split('ab1 ,()"\\\té', ""))

/** Whether record_out double-quotes `cell` (rowtypes.c: empty, or a special character or white space). */
const quotes = (cell: string): boolean =>
	cell === "" || Arr.some(Str.split(cell, ""), (ch) => Str.includes(ch)('"\\(), \t\n\r\v\f'))

/** `cells` as record_out writes them, each feature it meets noted. */
const recordOut = (cells: ReadonlyArray<string>, note: (f: Feature) => void): string =>
	`(${Arr.join(
		Arr.map(cells, (cell) => {
			if (!quotes(cell)) {
				note("bare")
				return cell
			}
			note(cell === "" ? "empty" : "quoted")
			if (Str.includes('"')(cell)) {
				note("doubled quote")
			}
			if (Str.includes("\\")(cell)) {
				note("doubled backslash")
			}
			return `"${Arr.join(
				Arr.map(Str.split(cell, ""), (ch) => (ch === '"' || ch === "\\" ? ch + ch : ch)),
				""
			)}"`
		}),
		","
	)})`

/** A flight's row reads back each cell as record_out wrote it, whatever the cells hold. */
export const aFlightsRowReadsBackEachCellAsRecordOutWroteIt = property.explore(
	array(string(cellChar, { min: 0, max: 6 }), { min: 1, max: 5 }),
	{
		needs: {},
		check: (_, c: Case<Feature>) => (cells: ReadonlyArray<string>) =>
			Effect.sync(() => {
				const written = recordOut(cells, (f) => c.note(f))
				assert.deepEqual(
					Arr.map(recordCells(written), (cell): string => cell),
					[...cells],
					`the record ${written}`
				)
			}),
		oracle: { kind: "specification", name: "record_out as rowtypes.c writes a record, read back" },
		situations: ["bare", "quoted", "empty", "doubled quote", "doubled backslash"],
		kept: [],
		kills: [
			{
				file: "packages/engine/src/runtime/write/record.ts",
				original: "\t\t\t\t\tif (ch === '\"' && record[at + 1] !== '\"') {\n",
				replacement: "\t\t\t\t\tif (ch === '\"') {\n",
				why: "A quoted cell ended at the first quote of a doubled pair loses the rest of its text, and the row's next cell starts inside it."
			}
		]
	}
)
