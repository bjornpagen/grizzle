import { isDecimal } from "./is-decimal.ts"

/** A numeric's text as numeric_out prints a finite one: its canonical decimal text, checked. */
export const readNumeric = (cell: string): string => {
	if (!isDecimal(cell)) {
		throw new RangeError(`not a finite decimal: ${cell}`)
	}
	return cell
}
