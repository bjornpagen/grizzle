/** Field `at` of a composite's items: its text, or a defect where the field is NULL or absent. */
export const itemText = (
	items: ReadonlyArray<{ readonly tag: "Text"; readonly text: string } | { readonly tag: "Null" }>,
	at: number
): string => {
	const item = items[at]
	if (item === undefined || item.tag === "Null") {
		throw new RangeError(`a composite of ${items.length} fields has no text at field ${at}`)
	}
	return item.text
}
