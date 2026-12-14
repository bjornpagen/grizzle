import { literalItems } from "./literal-items.ts"

/** A one-dimensional array's text (array_out, or a literal arrayLiteral wrote): its elements' texts in order; none is NULL. */
export const arrayElements = (cell: string): ReadonlyArray<string> => {
	if (!cell.startsWith("{") || !cell.endsWith("}") || cell.length < 2) {
		throw new RangeError(`an array is in {...}: ${cell}`)
	}
	if (cell === "{}") {
		return []
	}
	return literalItems(cell.slice(1, -1), "NULL").map((item) => {
		if (item.tag === "Null") {
			throw new RangeError(`an array holds NULL: ${cell}`)
		}
		return item.text
	})
}
