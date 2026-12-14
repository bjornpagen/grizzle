/** An int2's or an int4's text as a number. */
export const readInteger = (cell: string): number => {
	if (!/^-?\d+$/.test(cell)) {
		throw new RangeError(`not an integer: ${cell}`)
	}
	return Number(cell)
}
