/**
 * The items of an array's or a composite's text form, its outer braces or parentheses already cut away, split at its
 * outermost commas and each unquoted (a quoted item's `\x` reads as `x`, its doubled `""` as `"`). An unquoted item
 * equal to `nullWord` (array_out's `NULL`, record_out's empty field) is NULL.
 */
export const literalItems = (
	body: string,
	nullWord: string
): ReadonlyArray<{ readonly tag: "Text"; readonly text: string } | { readonly tag: "Null" }> => {
	const out: Array<{ readonly tag: "Text"; readonly text: string } | { readonly tag: "Null" }> = []
	let item = ""
	let quoted = false
	let wasQuoted = false
	const end = (): void => {
		out.push(item === nullWord && !wasQuoted ? { tag: "Null" } : { tag: "Text", text: item })
		item = ""
		wasQuoted = false
	}
	for (let i = 0; i < body.length; i++) {
		const ch = body.charAt(i)
		if (quoted) {
			if (ch === "\\") {
				item += body.charAt(i + 1)
				i++
			} else if (ch === '"' && body.charAt(i + 1) === '"') {
				item += '"'
				i++
			} else if (ch === '"') {
				quoted = false
			} else {
				item += ch
			}
		} else if (ch === '"') {
			quoted = true
			wasQuoted = true
		} else if (ch === ",") {
			end()
		} else {
			item += ch
		}
	}
	if (quoted) {
		throw new RangeError(`an unclosed quote: ${body}`)
	}
	end()
	return out
}
