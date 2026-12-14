/** A bool's text as bool_out prints it (`t` or `f`). */
export const readBool = (cell: string): boolean => {
	if (cell !== "t" && cell !== "f") {
		throw new RangeError(`bool is t or f, not ${cell}`)
	}
	return cell === "t"
}
