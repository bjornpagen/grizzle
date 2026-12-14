/** The one row of a read of cardinality One: no row or more than one is a defect of the module or the server. */
export const onlyRow = (rows: ReadonlyArray<ReadonlyArray<string>>): ReadonlyArray<string> => {
	const [first, ...rest] = rows
	if (first === undefined || rest.length > 0) {
		throw new RangeError(`a read of One answered ${rows.length} rows`)
	}
	return first
}
