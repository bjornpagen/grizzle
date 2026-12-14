/**
 * How many bytes a text's UTF-8 takes: one below U+0080, two below U+0800, four for a surrogate pair, three for any
 * other UTF-16 element (a lone surrogate's among them, which isNfc refuses first).
 */
export const utf8Length = (text: string): number => {
	let bytes = 0
	for (let i = 0; i < text.length; i++) {
		const code = text.charCodeAt(i)
		if (code < 0x80) {
			bytes += 1
		} else if (code < 0x800) {
			bytes += 2
		} else if (
			code >= 0xd800 &&
			code <= 0xdbff &&
			i + 1 < text.length &&
			text.charCodeAt(i + 1) >= 0xdc00 &&
			text.charCodeAt(i + 1) <= 0xdfff
		) {
			bytes += 4
			i++
		} else {
			bytes += 3
		}
	}
	return bytes
}
