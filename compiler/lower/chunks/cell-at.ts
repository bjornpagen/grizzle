/** Cell `at` of a result row: the module's own column count, so an absent cell is a defect of the module or the server. */
export const cellAt = (row: ReadonlyArray<string>, at: number): string => {
	const cell = row[at]
	if (cell === undefined) {
		throw new RangeError(`a row of ${row.length} cells has no cell ${at}`)
	}
	return cell
}
