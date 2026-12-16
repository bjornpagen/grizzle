/**
 * A JSON value as grizzle's endpoints read and write it: a number kept as its text, so an exact integer or a numeric
 * crosses whole (grizzle's int8 and numeric are no float), an object's members in their order, each key once, and
 * JSON's null a value of its own arm, so `undefined` alone means "no such member". Tagged arms, so null, an array, a
 * number and an object are told apart by their tag, never by a prototype.
 */
export type Json = boolean | string | JsonNull | JsonNumber | JsonArray | JsonObject

/** JSON's null. */
export interface JsonNull {
	readonly tag: "JsonNull"
}

export const jsonNull: JsonNull = Object.freeze({ tag: "JsonNull" })

/** A JSON number, as its text in the RFC 8259 grammar. */
export interface JsonNumber {
	readonly tag: "JsonNumber"
	readonly text: string
}

/** A JSON array. */
export interface JsonArray {
	readonly tag: "JsonArray"
	readonly items: ReadonlyArray<Json>
}

/** A JSON object: its members by key, in order, no key twice. */
export interface JsonObject {
	readonly tag: "JsonObject"
	readonly members: ReadonlyMap<string, Json>
}

export const jsonNumber = (text: string): JsonNumber => ({ tag: "JsonNumber", text })
export const jsonArray = (items: ReadonlyArray<Json>): JsonArray => ({ tag: "JsonArray", items })
export const jsonObject = (members: Iterable<readonly [string, Json]>): JsonObject => ({
	tag: "JsonObject",
	members: new Map(members)
})

export const isObject = (value: Json): value is JsonObject =>
	typeof value === "object" && value.tag === "JsonObject"

export const isArray = (value: Json): value is JsonArray =>
	typeof value === "object" && value.tag === "JsonArray"

export const isNumber = (value: Json): value is JsonNumber =>
	typeof value === "object" && value.tag === "JsonNumber"

/** A JSON number that is an integer JavaScript holds exactly (a safe integer), or none. */
export const safeInteger = (value: Json): number | undefined => {
	if (!isNumber(value) || !isIntegerText(value.text)) {
		return undefined
	}
	const n = Number(value.text)
	return Number.isSafeInteger(n) ? n : undefined
}

/** Whether a number's text is an integer's: no fraction, no exponent. */
const isIntegerText = (text: string): boolean => {
	const start = text.startsWith("-") ? 1 : 0
	if (text.length === start) {
		return false
	}
	for (let i = start; i < text.length; i += 1) {
		if (!isDigit(text.charCodeAt(i))) {
			return false
		}
	}
	return true
}

const isHexDigit = (c: number): boolean =>
	isDigit(c) || (c >= 0x41 && c <= 0x46) || (c >= 0x61 && c <= 0x66)

const isHex = (text: string): boolean =>
	text.length === 4 &&
	isHexDigit(text.charCodeAt(0)) &&
	isHexDigit(text.charCodeAt(1)) &&
	isHexDigit(text.charCodeAt(2)) &&
	isHexDigit(text.charCodeAt(3))

/** Why a text is no JSON: where, in UTF-16 positions, and what was met. */
export interface JsonFault {
	readonly at: number
	readonly fault: string
}

/** A text read as JSON: its value, or why it is none. */
export type JsonRead =
	| { readonly tag: "Read"; readonly value: Json }
	| { readonly tag: "Refused"; readonly fault: JsonFault }

type Parse<A> =
	| { readonly tag: "Read"; readonly value: A }
	| { readonly tag: "Refused"; readonly fault: JsonFault }

const read = <A>(value: A): Parse<A> => ({ tag: "Read", value })

type Frame =
	| { readonly kind: "array"; readonly items: Array<Json> }
	| { readonly kind: "object"; readonly members: Map<string, Json>; key: string }

const isSpace = (c: number): boolean => c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d
const isDigit = (c: number): boolean => c >= 0x30 && c <= 0x39

/**
 * Reads one JSON text (RFC 8259) strictly: no leading or trailing text but whitespace, no duplicate key in any object
 * (RFC 8259 4 leaves duplicates' meaning open, so a reader that took the last or the first could disagree with the
 * writer), no lone surrogate escaped in a string, numbers kept as their text. Iterative, so nesting depth costs heap,
 * never stack: a body's bytes bound its work, and no nesting of its brackets overflows the Worker's stack.
 */
export const readJson = (text: string): JsonRead => {
	let at = 0
	const stack: Array<Frame> = []
	const fail = (fault: string): { readonly tag: "Refused"; readonly fault: JsonFault } => ({
		tag: "Refused",
		fault: { at, fault }
	})
	const skip = (): void => {
		while (at < text.length && isSpace(text.charCodeAt(at))) {
			at += 1
		}
	}
	const readString = (): Parse<string> => {
		at += 1
		let out = ""
		let start = at
		while (at < text.length) {
			const c = text.charCodeAt(at)
			if (c === 0x22) {
				out += text.slice(start, at)
				at += 1
				return out.isWellFormed() ? read(out) : fail("a string holds a lone surrogate")
			}
			if (c < 0x20) {
				return fail("a string holds a control character")
			}
			if (c === 0x5c) {
				out += text.slice(start, at)
				const e = text[at + 1]
				const simple: { readonly [escape: string]: string } = {
					'"': '"',
					"\\": "\\",
					"/": "/",
					b: "\b",
					f: "\f",
					n: "\n",
					r: "\r",
					t: "\t"
				}
				if (e === "u") {
					const hex = text.slice(at + 2, at + 6)
					if (!isHex(hex)) {
						return fail("a \\u escape holds no four hex digits")
					}
					out += String.fromCharCode(Number.parseInt(hex, 16))
					at += 6
				} else if (e !== undefined && simple[e] !== undefined) {
					out += simple[e]
					at += 2
				} else {
					return fail("a string holds an unknown escape")
				}
				start = at
				continue
			}
			at += 1
		}
		return fail("a string is not closed")
	}
	const readNumber = (): Parse<JsonNumber> => {
		const start = at
		if (text.charCodeAt(at) === 0x2d) {
			at += 1
		}
		if (text.charCodeAt(at) === 0x30) {
			at += 1
		} else if (isDigit(text.charCodeAt(at))) {
			while (isDigit(text.charCodeAt(at))) {
				at += 1
			}
		} else {
			return fail("a number holds no digit")
		}
		if (text.charCodeAt(at) === 0x2e) {
			at += 1
			if (!isDigit(text.charCodeAt(at))) {
				return fail("a fraction holds no digit")
			}
			while (isDigit(text.charCodeAt(at))) {
				at += 1
			}
		}
		if (text.charCodeAt(at) === 0x65 || text.charCodeAt(at) === 0x45) {
			at += 1
			if (text.charCodeAt(at) === 0x2b || text.charCodeAt(at) === 0x2d) {
				at += 1
			}
			if (!isDigit(text.charCodeAt(at))) {
				return fail("an exponent holds no digit")
			}
			while (isDigit(text.charCodeAt(at))) {
				at += 1
			}
		}
		return read(jsonNumber(text.slice(start, at)))
	}
	const literal = (word: string, value: Json): Parse<Json> => {
		if (text.startsWith(word, at)) {
			at += word.length
			return read(value)
		}
		return fail("no JSON value starts here")
	}
	/** A finished value, given to the frame that holds it: true when no frame does, so it is the whole text's value. */
	let done: Json | undefined
	const give = (value: Json): Parse<boolean> => {
		const top = stack.at(-1)
		if (top === undefined) {
			return read(true)
		}
		if (top.kind === "array") {
			top.items.push(value)
		} else {
			top.members.set(top.key, value)
		}
		return read(false)
	}
	/** After a value inside a frame: a comma and the next, or the frame's close. */
	let afterValue = false
	while (done === undefined) {
		skip()
		const frame = stack.at(-1)
		if (afterValue && frame !== undefined) {
			const c = text[at]
			const close = frame.kind === "array" ? "]" : "}"
			if (c === ",") {
				at += 1
				afterValue = false
				if (frame.kind === "object") {
					skip()
					if (text[at] !== '"') {
						return fail("an object's member holds no key")
					}
					const key = readString()
					if (key.tag === "Refused") {
						return key
					}
					if (frame.members.has(key.value)) {
						return fail(`an object holds the key ${key.value} twice`)
					}
					skip()
					if (text[at] !== ":") {
						return fail("a key is not followed by a colon")
					}
					at += 1
					frame.key = key.value
				}
				continue
			}
			if (c === close) {
				at += 1
				stack.pop()
				const closed: Json =
					frame.kind === "array"
						? jsonArray(frame.items)
						: { tag: "JsonObject", members: frame.members }
				const given = give(closed)
				if (given.tag === "Refused") {
					return given
				}
				if (given.value) {
					done = closed
				}
				continue
			}
			return fail(`a value is followed by neither a comma nor ${close}`)
		}
		const c = text[at]
		if (c === "[") {
			at += 1
			skip()
			if (text[at] === "]") {
				at += 1
				const given = give(jsonArray([]))
				if (given.tag === "Refused") {
					return given
				}
				if (given.value) {
					done = jsonArray([])
				}
				afterValue = true
				continue
			}
			stack.push({ kind: "array", items: [] })
			continue
		}
		if (c === "{") {
			at += 1
			skip()
			if (text[at] === "}") {
				at += 1
				const given = give(jsonObject([]))
				if (given.tag === "Refused") {
					return given
				}
				if (given.value) {
					done = jsonObject([])
				}
				afterValue = true
				continue
			}
			if (text[at] !== '"') {
				return fail("an object's member holds no key")
			}
			const key = readString()
			if (key.tag === "Refused") {
				return key
			}
			skip()
			if (text[at] !== ":") {
				return fail("a key is not followed by a colon")
			}
			at += 1
			stack.push({ kind: "object", members: new Map(), key: key.value })
			continue
		}
		const scalar: Parse<Json> =
			c === '"'
				? readString()
				: c === "t"
					? literal("true", true)
					: c === "f"
						? literal("false", false)
						: c === "n"
							? literal("null", jsonNull)
							: readNumber()
		if (scalar.tag === "Refused") {
			return scalar
		}
		const given = give(scalar.value)
		if (given.tag === "Refused") {
			return given
		}
		if (given.value) {
			done = scalar.value
		}
		afterValue = true
	}
	skip()
	return at === text.length ? read(done) : fail("text follows the JSON value")
}

/**
 * Code point order of two strings: the order of their UTF-8 bytes where both are well-formed (UTF-16 order differs past
 * U+FFFF); a lone surrogate orders as its own code unit.
 */
export const compareCodePoints = (a: string, b: string): number => {
	const n = Math.min(a.length, b.length)
	for (let i = 0; i < n; i++) {
		const x = a.codePointAt(i) ?? 0
		const y = b.codePointAt(i) ?? 0
		if (x !== y) {
			return x - y
		}
		if (x > 0xffff) {
			i++
		}
	}
	return a.length - b.length
}

/**
 * The JSON text of a value: strings escaped as JSON.stringify escapes them, numbers as their text. Iterative, so
 * nesting depth costs heap, never stack.
 */
export const writeJson = (value: Json): string => written(value, "built")

/**
 * A value's canonical text: writeJson's, with every object's members in code point order of their keys, so two equal
 * values print alike whatever order their members were built in, and two numbers that differ in any digit print
 * differently.
 */
export const canonicalJson = (value: Json): string => written(value, "codePoint")

/** The order a written object's members take: as the object holds them, or by their keys' code points. */
type MemberOrder = "built" | "codePoint"

type WriteStep =
	| { readonly kind: "value"; readonly value: Json }
	| { readonly kind: "token"; readonly token: string }

const written = (value: Json, order: MemberOrder): string => {
	const parts: Array<string> = []
	const stack: Array<WriteStep> = [{ kind: "value", value }]
	while (stack.length > 0) {
		const step = stack.pop()
		if (step === undefined) {
			break
		}
		if (step.kind === "token") {
			parts.push(step.token)
			continue
		}
		const v = step.value
		if (typeof v === "boolean") {
			parts.push(v ? "true" : "false")
			continue
		}
		if (typeof v === "string") {
			parts.push(quote(v))
			continue
		}
		switch (v.tag) {
			case "JsonNull":
				parts.push("null")
				break
			case "JsonNumber":
				parts.push(v.text)
				break
			case "JsonArray":
				parts.push("[")
				stack.push({ kind: "token", token: "]" })
				for (let i = v.items.length - 1; i >= 0; i -= 1) {
					const item = v.items[i]
					if (item !== undefined) {
						stack.push({ kind: "value", value: item })
					}
					if (i > 0) {
						stack.push({ kind: "token", token: "," })
					}
				}
				break
			case "JsonObject": {
				parts.push("{")
				stack.push({ kind: "token", token: "}" })
				const members =
					order === "built" ? v.members : [...v.members].sort(([a], [b]) => compareCodePoints(a, b))
				const entries = Array.isArray(members) ? members : Array.from(members)
				for (let i = entries.length - 1; i >= 0; i -= 1) {
					const entry = entries[i]
					if (entry !== undefined) {
						stack.push({ kind: "value", value: entry[1] })
						stack.push({ kind: "token", token: `${quote(entry[0])}:` })
					}
					if (i > 0) {
						stack.push({ kind: "token", token: "," })
					}
				}
				break
			}
		}
	}
	return parts.join("")
}

/** A string's JSON text: `"`, `\`, and every UTF-16 code point below U+0020 escaped, every other code unit as it is. */
/** The control characters JSON writes by a letter, as JSON.stringify writes them; every other one is a \\u escape. */
const shortEscapes: ReadonlyMap<number, string> = new Map([
	[0x08, "\\b"],
	[0x09, "\\t"],
	[0x0a, "\\n"],
	[0x0c, "\\f"],
	[0x0d, "\\r"]
])

const quote = (text: string): string => {
	let out = '"'
	for (let i = 0; i < text.length; i += 1) {
		const c = text.charCodeAt(i)
		if (c === 0x22) {
			out += '\\"'
		} else if (c === 0x5c) {
			out += "\\\\"
		} else if (c < 0x20) {
			out += shortEscapes.get(c) ?? `\\u${c.toString(16).padStart(4, "0")}`
		} else {
			out += text[i]
		}
	}
	return `${out}"`
}
