/** A float's parameter text: float8in's spellings of the non-finite values, JavaScript's shortest round trip otherwise. */
export const floatText = (value: number): string =>
	Number.isNaN(value)
		? "NaN"
		: value === Infinity
			? "Infinity"
			: value === -Infinity
				? "-Infinity"
				: String(value)
