/** A float4's or a float8's text as float4_out and float8_out print it (`NaN`, `Infinity` and `-Infinity` among them). */
export const readFloat = (cell: string): number => {
	if (!/^(?:NaN|-?Infinity|-?\d+(?:\.\d+)?(?:e[+-]\d+)?)$/.test(cell)) {
		throw new RangeError(`not a float: ${cell}`)
	}
	return Number(cell)
}
