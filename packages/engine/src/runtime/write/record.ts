/**
 * A flight function's row of one statement as the host reads it (write/program/flight-function.ts): the statement's
 * cells as one record text, `ROW(...)::text`, each cell its type's output text as PostgreSQL's record_out writes it
 * (REL_19_0 src/backend/utils/adt/rowtypes.c record_out): the cells between parentheses, separated by commas, a cell
 * that is empty or holds a double quote, a backslash, a parenthesis, a comma or white space double-quoted, each double
 * quote and backslash inside doubled, and a NULL cell nothing at all. A flight's rows hold no NULL (the session admits
 * none), so a cell with nothing in it is a defect, never a value.
 *
 * Each cell read back is the text a statement sent alone would have delivered for it on the wire, so a step reads a
 * flight's rows as it read the statement's.
 */
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { nominal } from "#compiler/core/brand.ts"
import type { OutputText } from "#compiler/core/wire.ts"

const cellText = nominal<string, OutputText>()

/** The cells of `record`, one record text record_out wrote (see the header), each the output text of its column. */
export const recordCells = (record: string): ReadonlyArray<OutputText> => {
	if (record[0] !== "(" || record[record.length - 1] !== ")") {
		return defect("a flight's row is one record text, between parentheses")
	}
	const cells: Array<OutputText> = []
	const end = record.length - 1
	let at = 1
	for (;;) {
		let cell = ""
		let quoted = false
		if (record[at] === '"') {
			quoted = true
			at += 1
			for (;;) {
				const ch = record[at] ?? defect("a quoted cell of a flight's row ends in a double quote")
				if (ch === '"' || ch === "\\") {
					if (ch === '"' && record[at + 1] !== '"') {
						at += 1
						break
					}
					cell += record[at + 1] ?? defect("a doubled character of a flight's row is whole")
					at += 2
				} else {
					cell += ch
					at += 1
				}
			}
		} else {
			while (at < end && record[at] !== ",") {
				cell += record[at]
				at += 1
			}
		}
		if (!quoted && cell === "") {
			return defect("a flight's row holds no NULL cell")
		}
		cells.push(cellText(cell))
		if (at === end) {
			return cells
		}
		if (record[at] !== ",") {
			return defect("the cells of a flight's row are separated by commas")
		}
		at += 1
	}
}
