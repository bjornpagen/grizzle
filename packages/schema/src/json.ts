/**
 * The JSON text a compile input may be: JSON with no insignificant whitespace and integers only (desc.ts, wire rules 1 to 6),
 * read into plain values, or refused where it is not. A canonical text is always such a text; anything wider (spaces,
 * fractions, exponents) is no compile input, so the reader refuses it here rather than reading it and refusing it as
 * non-canonical after. Strings are read with JSON's escapes; a repeated member name is kept, last value wins, so the
 * canonical check after refuses it.
 */

export type JsonRead =
	| { readonly kind: "value"; readonly value: unknown }
	| { readonly kind: "refused"; readonly at: number }

interface Cursor {
	readonly text: string
	at: number
}

const refusedAt = (at: number): JsonRead => ({ kind: "refused", at })

const valueRead = (value: unknown): JsonRead => ({ kind: "value", value })

const literal = (c: Cursor, word: string, value: unknown): JsonRead => {
	if (c.text.startsWith(word, c.at)) {
		c.at += word.length
		return valueRead(value)
	}
	return refusedAt(c.at)
}

const isDigit = (code: number): boolean => code >= 0x30 && code <= 0x39

const integer = (c: Cursor): JsonRead => {
	const start = c.at
	if (c.text.charCodeAt(c.at) === 0x2d) {
		c.at++
	}
	const first = c.at
	while (isDigit(c.text.charCodeAt(c.at))) {
		c.at++
	}
	const digits = c.at - first
	if (digits === 0 || (digits > 1 && c.text.charCodeAt(first) === 0x30)) {
		return refusedAt(start)
	}
	return valueRead(Number(c.text.slice(start, c.at)))
}

const escapes: Readonly<Record<string, string>> = {
	'"': '"',
	"\\": "\\",
	"/": "/",
	b: "\b",
	f: "\f",
	n: "\n",
	r: "\r",
	t: "\t"
}

const isHex = (t: string): boolean =>
	t.length === 4 &&
	Array.from({ length: 4 }, (_, i) => t.charCodeAt(i)).every(
		(u) => isDigit(u) || (u >= 0x61 && u <= 0x66) || (u >= 0x41 && u <= 0x46)
	)

const string = (c: Cursor): JsonRead => {
	const start = c.at
	c.at++
	const parts: Array<string> = []
	let from = c.at
	for (;;) {
		const code = c.text.charCodeAt(c.at)
		if (Number.isNaN(code) || code < 0x20) {
			return refusedAt(c.at)
		}
		if (code === 0x22) {
			parts.push(c.text.slice(from, c.at))
			c.at++
			return valueRead(parts.join(""))
		}
		if (code !== 0x5c) {
			c.at++
			continue
		}
		parts.push(c.text.slice(from, c.at))
		const e = c.text.charAt(c.at + 1)
		const simple = escapes[e]
		if (simple !== undefined) {
			parts.push(simple)
			c.at += 2
		} else if (e === "u" && isHex(c.text.slice(c.at + 2, c.at + 6))) {
			parts.push(String.fromCharCode(Number.parseInt(c.text.slice(c.at + 2, c.at + 6), 16)))
			c.at += 6
		} else {
			return refusedAt(start)
		}
		from = c.at
	}
}

const array = (c: Cursor): JsonRead => {
	c.at++
	const items: Array<unknown> = []
	if (c.text.charCodeAt(c.at) === 0x5d) {
		c.at++
		return valueRead(items)
	}
	for (;;) {
		const item = value(c)
		if (item.kind === "refused") {
			return item
		}
		items.push(item.value)
		const next = c.text.charCodeAt(c.at)
		c.at++
		if (next === 0x5d) {
			return valueRead(items)
		}
		if (next !== 0x2c) {
			return refusedAt(c.at - 1)
		}
	}
}

const object = (c: Cursor): JsonRead => {
	c.at++
	const members: Record<string, unknown> = {}
	if (c.text.charCodeAt(c.at) === 0x7d) {
		c.at++
		return valueRead(members)
	}
	for (;;) {
		if (c.text.charCodeAt(c.at) !== 0x22) {
			return refusedAt(c.at)
		}
		const key = string(c)
		if (key.kind === "refused" || c.text.charCodeAt(c.at) !== 0x3a) {
			return refusedAt(c.at)
		}
		c.at++
		const v = value(c)
		if (v.kind === "refused") {
			return v
		}
		Object.defineProperty(members, String(key.value), {
			value: v.value,
			enumerable: true,
			writable: true,
			configurable: true
		})
		const next = c.text.charCodeAt(c.at)
		c.at++
		if (next === 0x7d) {
			return valueRead(members)
		}
		if (next !== 0x2c) {
			return refusedAt(c.at - 1)
		}
	}
}

const value = (c: Cursor): JsonRead => {
	switch (c.text.charAt(c.at)) {
		case "{":
			return object(c)
		case "[":
			return array(c)
		case '"':
			return string(c)
		case "t":
			return literal(c, "true", true)
		case "f":
			return literal(c, "false", false)
		default:
			return integer(c)
	}
}

/** The value of `text`, a JSON text of the compile input's form, or where it first is not one. */
export const readJson = (text: string): JsonRead => {
	const c: Cursor = { text, at: 0 }
	const v = value(c)
	return v.kind === "refused" || c.at === text.length ? v : refusedAt(c.at)
}
