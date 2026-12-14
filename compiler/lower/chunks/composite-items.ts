import { literalItems } from "./literal-items.ts"

/** A composite value's text (record_out): its fields in order, a NULL field (a sum's slot of another arm) as Null. */
export const compositeItems = (
	cell: string
): ReadonlyArray<{ readonly tag: "Text"; readonly text: string } | { readonly tag: "Null" }> => {
	if (!cell.startsWith("(") || !cell.endsWith(")") || cell.length < 2) {
		throw new RangeError(`a composite is in (...): ${cell}`)
	}
	return literalItems(cell.slice(1, -1), "")
}
