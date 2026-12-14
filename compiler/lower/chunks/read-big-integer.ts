/** An int8's or an integral numeric's text as a bigint, exact at any size. */
export const readBigInteger = (cell: string): bigint => {
	if (!/^-?\d+$/.test(cell)) {
		throw new RangeError(`not an integer: ${cell}`)
	}
	return BigInt(cell)
}
