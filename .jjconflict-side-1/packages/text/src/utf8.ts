/**
 * UTF-8, the one codec of text and its bytes for grizzle and every program beside it: a well-formed text's bytes
 * (`WellFormedText`, decode.ts's, which no lone surrogate is, so its UTF-8 is defined) and a text's byte length; the
 * one reader of bytes as text is decode.ts's. Its one encoder,
 * `writeUtf8`, writes a text's bytes in place, where its caller counted them (`utf8Length`, by the same rule), so a
 * text written into a larger array is copied from nowhere; its one writer of a text piece by piece as bytes,
 * `Utf8Writer`, writes each piece, a JSON value's text among them, by it into one buffer, so no text of the pieces is
 * built. It runs wherever JavaScript does, a browser included.
 */

import { isWellFormedText, proved, type WellFormedText } from "#text/decode.ts"
import { isHighSurrogate, isLowSurrogate } from "#text/text.ts"

/**
 * A JSON value (RFC 8259): what JSON text spells, and nothing it cannot. An object member that may be absent is
 * optional, never `undefined`, so a value of this type has exactly one text.
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export type Json =
	| null
	| boolean
	| number
	| string
	| ReadonlyArray<Json>
	| { readonly [member: string]: Json }

/**
 * The JSON text of a value, JSON.stringify's, compact, each object's members in the value's own order: the one writer
 * every JSON text grizzle and its packages write from a value of their own goes through. Well-formed, since
 * JSON.stringify writes a lone surrogate as its \u escape (ECMA-262 QuoteJSONString, well-formed JSON.stringify), and
 * every other text it writes as it is. Unchecked: JSON.stringify is the proof.
 */
export const jsonText = (value: Json): WellFormedText => {
	const text = JSON.stringify(value)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export type Json = null | boolean | number | string | ReadonlyArray<Json> | JsonMembers

/** A JSON object: its members by name, each a JSON value. */
export type JsonMembers = { readonly [member: string]: Json }

/** Whether a JSON value is an object, of members by name (no array, no null). */
export const isJsonMembers = (value: Json): value is JsonMembers =>
	typeof value === "object" && value !== null && !Array.isArray(value)

/**
 * JSON.parse's value is a JSON value: ECMA-262's JSON.parse, given no reviver, builds nothing else. Unchecked:
 * JSON.parse is the proof.
 */
const parsedJson: (value: unknown) => asserts value is Json = () => undefined

/** The value a JSON text spells, as JSON.parse reads it; a text that is no JSON throws its SyntaxError. */
export const jsonValue = (text: string): Json => {
	const value: unknown = JSON.parse(text)
	parsedJson(value)
	return value
}

/**
 * How a JSON text is laid out: compact, or a file a person reads, each member and element on its own line indented by
 * a tab per depth and the text ended by a newline.
 */
interface JsonLayout {
	/** The indent of one depth: none writes the value on one line (ECMA-262 SerializeJSONProperty's gap). */
	readonly indent: "" | "\t"
	/** What follows the value. */
	readonly end: "" | "\n"
}

/**
 * The JSON text of a value in a layout, JSON.stringify's, each object's members in the value's own order. Well-formed,
 * since JSON.stringify writes a lone surrogate as its \u escape (ECMA-262 QuoteJSONString, well-formed JSON.stringify),
 * and every other text it writes as it is. Unchecked: JSON.stringify is the proof.
 */
const laidOut = (value: Json, layout: JsonLayout): WellFormedText => {
	const text = `${JSON.stringify(value, null, layout.indent)}${layout.end}`
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	proved(text)
	return text
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * The JSON text of a value, compact: the one writer every JSON text grizzle and its packages write from a value of
 * their own goes through, a string's JSON literal among them (which is also its TypeScript, JavaScript and YAML
 * double-quoted literal).
 */
export const jsonText = (value: Json): WellFormedText => laidOut(value, { indent: "", end: "" })

/**
 * The text of a JSON file a person reads and edits (a package manifest), as pnpm and editors write one: tab-indented,
 * newline-terminated, its members in the value's own order.
 */
export const jsonFileText = (value: Json): WellFormedText =>
	laidOut(value, { indent: "\t", end: "\n" })

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** How many bytes UTF-8 writes one code point in: a code unit's sequence, or a surrogate pair's. */
type Width = 1 | 2 | 3 | 4

/**
 * How many bytes the code point at code unit `at` of `text` takes, the one rule `utf8Length` counts by and `writeUtf8`
 * writes by: one below U+0080, two below U+0800, four for a surrogate pair, which takes the unit after it too, and three
 * for any other unit, a lone surrogate's among them, the three bytes of the U+FFFD an encoder writes in its place.
 */
const widthAt = (text: string, at: number): Width => {
	const unit = text.charCodeAt(at)
	return unit < 0x80
		? 1
		: unit < 0x800
			? 2
			: isHighSurrogate(unit) && isLowSurrogate(text.charCodeAt(at + 1))
				? 4
				: 3
}

/** How many code units a code point of `width` bytes takes: a surrogate pair's two, any other one. */
const unitsOf = (width: Width): 1 | 2 => (width === 4 ? 2 : 1)

/**
 * The UTF-8 byte length of a text, as `writeUtf8` writes a well-formed one, counted from its code units without writing
 * it (`widthAt`), a lone surrogate counting three bytes.
 */
export const utf8Length = (text: string): number => {
	const length = text.length
	let bytes = 0
	for (let at = 0; at < length;) {
		if (text.charCodeAt(at) < 0x80) {
			bytes += 1
			at += 1
			continue
		}
		const width = widthAt(text, at)
		bytes += width
		at += unitsOf(width)
	}
	return bytes
}

/**
 * Writes the code point at code unit `i` of `text`, of `width` bytes (`widthAt`), into `out` from `to`: the one spelling
 * of a code point's UTF-8, which `writeUtf8` and the JSON writer (`Utf8Writer.jsonString`) write by.
 */
const writePoint = (out: Uint8Array, to: number, text: string, i: number, width: Width): void => {
	const unit = text.charCodeAt(i)
	switch (width) {
		case 1:
			out[to] = unit
			return
		case 2:
			out[to] = 0xc0 | (unit >> 6)
			out[to + 1] = 0x80 | (unit & 0x3f)
			return
		case 3:
			out[to] = 0xe0 | (unit >> 12)
			out[to + 1] = 0x80 | ((unit >> 6) & 0x3f)
			out[to + 2] = 0x80 | (unit & 0x3f)
			return
		case 4: {
			const point = ((unit - 0xd800) << 10) + (text.charCodeAt(i + 1) - 0xdc00) + 0x10000
			out[to] = 0xf0 | (point >> 18)
			out[to + 1] = 0x80 | ((point >> 12) & 0x3f)
			out[to + 2] = 0x80 | ((point >> 6) & 0x3f)
			out[to + 3] = 0x80 | (point & 0x3f)
			return
		}
	}
}

/**
 * The one encoder of text as bytes: writes a well-formed text's UTF-8 into `out` from `at`, each code point's bytes in
 * place, as many as `widthAt` gives it (writePoint), and answers the position past its last byte, `at` plus its
 * utf8Length, which `out` holds from `at` (its caller counted them): exactly the platform's UTF-8 (TextEncoder). A lone
 * surrogate, which has no UTF-8, is no WellFormedText, so it never reaches here.
 */
export const writeUtf8 = (out: Uint8Array, at: number, text: WellFormedText): number => {
	const length = text.length
	let to = at
	for (let i = 0; i < length;) {
		const unit = text.charCodeAt(i)
		if (unit < 0x80) {
			out[to] = unit
			to += 1
			i += 1
			continue
		}
		const width = widthAt(text, i)
		writePoint(out, to, text, i, width)
		to += width
		i += unitsOf(width)
	}
	return to
}

/** A well-formed text's bytes, the ones SHA-256 hashes for it: its UTF-8 (`writeUtf8`), in an array of their own. */
export const utf8 = (text: WellFormedText): Uint8Array => {
	const out = new Uint8Array(utf8Length(text))
	writeUtf8(out, 0, text)
	return out
}

/**
 * What a `Utf8Writer` does with a piece that does not fit in its buffer: `grow` the buffer, every byte kept until the
 * end (a text decoded whole); or `drain` it into `into` first, once it holds `chunk` bytes (a hash, which reads its
 * message in pieces), so the buffer holds no more than a chunk and the piece being written, whatever the length of all
 * it writes. A drained view is read at once: the writer writes over it next.
 */
export type Overflow =
	| { readonly kind: "grow" }
	| { readonly kind: "drain"; readonly chunk: number; readonly into: (bytes: Uint8Array) => void }

/**
 * The most bytes one code unit of a JSON string literal takes (`Utf8Writer.jsonString`): a control character's
 * escape, \u00XX, the longest of a unit above ASCII's three bytes, a pair's four for two units, and an ASCII unit's one
 * or two.
 *
 * @formatConstant a JSON \u escape: six characters, all ASCII
 */
const jsonUnitMaxBytes = 6

/**
 * The most bytes one code unit of a text's UTF-8 takes (`writeUtf8`): a unit of the Basic Multilingual Plane's three,
 * a surrogate pair's four for its two units.
 *
 * @formatConstant UTF-8: three bytes a code unit of the Basic Multilingual Plane
 */
const utf8UnitMaxBytes = 3

/**
 * The hex digits of a JSON `\u` escape, as ECMA-262's UnicodeEscape (https://tc39.es/ecma262/#sec-unicodeescape)
 * writes them: "Let hex be the String representation of n, formatted as a lowercase hexadecimal number", then "Return
 * the string-concatenation of the code unit 0x005C (REVERSE SOLIDUS), "u", and StringPad(hex, 4, "0", start)."
 *
 * @formatConstant a JSON \u escape: four lowercase hex digits
 */
const unicodeEscapeDigits = 4

/** A code unit's JSON `\u` escape (ECMA-262 UnicodeEscape): a control's, and a lone surrogate's. */
const unicodeEscape = (unit: number): string =>
	`\\u${unit.toString(16).padStart(unicodeEscapeDigits, "0")}`

/**
 * The escape JSON.stringify writes each unit it escapes by (ECMA-262 QuoteJSONString): the quotation mark's and the
 * reverse solidus's, the five controls' two-character escapes, and every other control's `\u` escape.
 */
const escapedUnit = (unit: number): string | undefined => {
	switch (unit) {
		case 0x22:
			return '\\"'
		case 0x5c:
			return "\\\\"
		case 0x08:
			return "\\b"
		case 0x09:
			return "\\t"
		case 0x0a:
			return "\\n"
		case 0x0c:
			return "\\f"
		case 0x0d:
			return "\\r"
		default:
			return unit < 0x20 ? unicodeEscape(unit) : undefined
	}
}

/** The escape of each ASCII code unit, by unit: none for a unit JSON writes as itself. */
const asciiEscapes: ReadonlyArray<string | undefined> = Array.from({ length: 0x80 }, (_, unit) =>
	escapedUnit(unit)
)

/**
 * The JSON escape of one UTF-16 code unit inside a string literal, as JSON.stringify writes it (escapedUnit), read from
 * the escapes made once as the module loads, so no escape is spelled again for each unit; none for a unit JSON writes
 * as itself, a surrogate among them, which is escaped only where it is lone (Utf8Writer.jsonString). The one spelling
 * of JSON's escapes.
 */
const jsonEscape = (unit: number): string | undefined =>
	unit < 0x80 ? asciiEscapes[unit] : undefined

/** An ASCII text's bytes written into `out` from `to`, one a code unit, and the position past them. */
const writeAscii = (out: Uint8Array, to: number, text: string): number => {
	for (let i = 0; i < text.length; i++) {
		out[to + i] = text.charCodeAt(i)
	}
	return to + text.length
}

/** Whether a byte is one JSON.stringify writes escaped, a control's, a quotation mark's or a reverse solidus's. */
const escapedByte = (byte: number): boolean => byte < 0x20 || byte === 0x22 || byte === 0x5c

/**
 * Whether a pair of bytes holds one JSON.stringify escapes (escapedByte), both tested at once by the subtraction tests
 * of a byte below a bound and of a zero byte (S. E. Anderson, "Bit Twiddling Hacks": hasless, exact for a bound up to
 * 0x80, and haszero), the quotation mark and the reverse solidus each made a zero byte by XOR. A pair, not a word of
 * four: every value of a pair is a small integer, which V8 holds unboxed in any tier, where a word past 2^30 is a heap
 * number its interpreter allocates for each one read.
 */
const escapedPair = (pair: number): boolean => {
	const quote = pair ^ 0x2222
	const solidus = pair ^ 0x5c5c
	return (
		((((pair - 0x2020) & ~pair) | ((quote - 0x0101) & ~quote) | ((solidus - 0x0101) & ~solidus)) &
			0x8080) !==
		0
	)
}

/**
 * Whether UTF-8 bytes `from` to `to` of `bytes`, a writer's own buffer from its first byte, whose pairs `pairs` are, hold
 * no byte JSON.stringify escapes, so the text they encode is its own literal's: a byte before the first aligned pair and
 * one after the last alone (escapedByte), and the pairs between two bytes at a time (escapedPair), every byte of a code point past
 * ASCII being 0x80 or more, so none of them is read as an escape. A place past the bytes, which no encoder wrote, is
 * read as an escape, so the bytes are never taken for a literal there.
 */
const plainJsonBytes = (
	bytes: Uint8Array,
	pairs: Uint16Array,
	from: number,
	to: number
): boolean => {
	const head = Math.min(to, (from + 1) & ~1)
	const tail = Math.max(head, to & ~1)
	for (let at = from; at < head; at++) {
		const byte = bytes[at]
		if (byte === undefined || escapedByte(byte)) {
			return false
		}
	}
	for (let pair = head >> 1; pair < tail >> 1; pair++) {
		const both = pairs[pair]
		if (both === undefined || escapedPair(both)) {
			return false
		}
	}
	for (let at = tail; at < to; at++) {
		const byte = bytes[at]
		if (byte === undefined || escapedByte(byte)) {
			return false
		}
	}
	return true
}

/** The platform's UTF-8 encoder, which a string past a draining writer's chunk is written by (Utf8Writer.jsonString). */
const platformUtf8 = new TextEncoder()

/** The buffer a writer begins with, which holds nothing, so its first piece grows it: one for every writer. */
const noBytes = new Uint8Array(0)

/**
 * Text written as UTF-8 into one byte buffer, piece by piece, each piece's bytes written in place once, with no string
 * built: a well-formed text's (`writeUtf8`), and a JSON value's as `jsonText` spells it, a string's literal escaped
 * and encoded in the one pass over its code units, a safe integer's digits written from its value. A full buffer
 * grows to twice what it must hold, its bytes copied whole, or is drained (`Overflow`). It counts the UTF-16 code
 * units of the text it has written (`units`), which is what V8's longest string bounds.
 */
export class Utf8Writer {
	#bytes = noBytes
	/** The buffer's bytes in pairs, read where a literal is scanned for an escape (plainJsonBytes). */
	#pairs = new Uint16Array(noBytes.buffer)
	/** Where the next byte goes: how many bytes the buffer holds since it was last drained. */
	#at = 0
	/** How many bytes were drained before. */
	#drained = 0
	/** How many UTF-16 code units the text written so far holds. */
	#units = 0
	readonly #overflow: Overflow

	constructor(overflow: Overflow) {
		this.#overflow = overflow
	}

	/** How many UTF-16 code units the text written so far holds. */
	get units(): number {
		return this.#units
	}

	/** How many bytes were written so far, drained or held. */
	get length(): number {
		return this.#drained + this.#at
	}

	/** How many bytes the buffer can hold: the most it ever held at once, since it never shrinks. */
	get capacity(): number {
		return this.#bytes.length
	}

	/** The bytes held since the buffer was last drained, a view the next write writes over: every byte, when it grows. */
	held(): Uint8Array {
		return this.#bytes.subarray(0, this.#at)
	}

	/** The bytes held passed to `into`, and the buffer emptied for what is written next, its capacity kept. */
	drain(into: (bytes: Uint8Array) => void): void {
		into(this.held())
		this.clear()
	}

	/**
	 * The buffer emptied for what is written next, its capacity kept, the bytes it held counted as drained: what `drain`
	 * leaves, for a caller that read them (`held`) before.
	 */
	clear(): void {
		this.#drained += this.#at
		this.#at = 0
	}

	/** A well-formed text's UTF-8 (`writeUtf8`). */
	text(text: WellFormedText): void {
		this.#reserve(text.length * utf8UnitMaxBytes)
		this.#at = writeUtf8(this.#bytes, this.#at, text)
		this.#units += text.length
	}

	/** An ASCII text's bytes, one a code unit: JSON's punctuation, literals and a number's text. */
	ascii(text: string): void {
		this.#reserve(text.length)
		this.#at = writeAscii(this.#bytes, this.#at, text)
		this.#units += text.length
	}

	/**
	 * The UTF-8 of `jsonText(text)`, a string's JSON literal, in one pass over its code units: each unit JSON escapes by
	 * its escape (`jsonEscape`), a lone surrogate by its `\u` escape, as JSON.stringify writes each (ECMA-262
	 * QuoteJSONString), and every other code point as its UTF-8 (`writePoint`).
	 */
	jsonString(text: string): void {
		if (this.#pastChunk(text.length) && this.#platformLiteral(text)) {
			return
		}
		const length = text.length
		this.#reserve(length * jsonUnitMaxBytes + 2)
		const out = this.#bytes
		let to = this.#at
		/** How many more UTF-16 code units the literal holds than the text and its quotation marks: its escapes'. */
		let escaped = 0
		out[to] = 0x22
		to += 1
		for (let i = 0; i < length; i++) {
			const unit = text.charCodeAt(i)
			if (unit < 0x80) {
				const escape = jsonEscape(unit)
				if (escape === undefined) {
					out[to] = unit
					to += 1
					continue
				}
				to = writeAscii(out, to, escape)
				escaped += escape.length - 1
				continue
			}
			const width = widthAt(text, i)
			if (width === 3 && (isHighSurrogate(unit) || isLowSurrogate(unit))) {
				const escape = unicodeEscape(unit)
				to = writeAscii(out, to, escape)
				escaped += escape.length - 1
				continue
			}
			writePoint(out, to, text, i, width)
			to += width
			i += unitsOf(width) - 1
		}
		out[to] = 0x22
		to += 1
		this.#at = to
		this.#units += length + 2 + escaped
	}

	/**
	 * The text of `jsonText(x)` of a number, a safe integer's digits written from its value (0 for -0, as JSON writes
	 * it), any other number's text, which is ASCII, written as it is.
	 */
	jsonNumber(x: number): void {
		if (!Number.isSafeInteger(x)) {
			this.ascii(jsonText(x))
			return
		}
		let magnitude = x < 0 ? -x : x
		let digits = 1
		for (let rest = magnitude; rest >= 10; rest = (rest - (rest % 10)) / 10) {
			digits += 1
		}
		const sign = x < 0 ? 1 : 0
		this.#reserve(sign + digits)
		const out = this.#bytes
		if (sign === 1) {
			out[this.#at] = 0x2d
		}
		const end = this.#at + sign + digits
		for (let to = end - 1; to >= this.#at + sign; to--) {
			const digit = magnitude % 10
			out[to] = 0x30 + digit
			magnitude = (magnitude - digit) / 10
		}
		this.#at = end
		this.#units += sign + digits
	}

	/**
	 * Whether a piece of `units` code units is longer than the chunk a draining writer passes on (`Overflow`): a piece
	 * the buffer holds past its chunk whatever writes it, a megabyte's string a digest's text holds, where one call of
	 * the platform's encoder is a vanishing part of its cost; any shorter string's literal is written by the loop, whose
	 * cost for a few code units is less than one call's.
	 */
	#pastChunk(units: number): boolean {
		return this.#overflow.kind === "drain" && units > this.#overflow.chunk
	}

	/**
	 * A well-formed string's literal written where its UTF-8 holds no byte JSON.stringify escapes (plainJsonBytes): its
	 * UTF-8 between quotation marks, written by the platform's encoder (TextEncoder.encodeInto), which writes a
	 * well-formed text's bytes as writeUtf8 does, and read once for an escape, each at the speed of memory, with no text
	 * built of it; whether it was, nothing written where it was not.
	 */
	#platformLiteral(text: string): boolean {
		if (!isWellFormedText(text)) {
			return false
		}
		const length = text.length
		this.#reserve(length * utf8UnitMaxBytes + 2)
		const out = this.#bytes
		const from = this.#at + 1
		const to = from + platformUtf8.encodeInto(text, out.subarray(from)).written
		if (!plainJsonBytes(out, this.#pairs, from, to)) {
			return false
		}
		out[this.#at] = 0x22
		out[to] = 0x22
		this.#at = to + 1
		this.#units += length + 2
		return true
	}

	/** Room for `bytes` more bytes: the buffer drained first where it holds a chunk, and grown where they still do not fit. */
	#reserve(bytes: number): void {
		if (this.#at + bytes <= this.#bytes.length) {
			return
		}
		const overflow = this.#overflow
		if (overflow.kind === "drain" && this.#at > 0 && this.#at + bytes > overflow.chunk) {
			this.drain(overflow.into)
			if (bytes <= this.#bytes.length) {
				return
			}
		}
		const doubled = 2 * Math.max(this.#bytes.length, this.#at + bytes)
		const buffer = new ArrayBuffer(
			Math.max(
				this.#at + bytes,
				overflow.kind === "drain" ? Math.min(doubled, overflow.chunk) : doubled
			)
		)
		const grown = new Uint8Array(buffer)
		grown.set(this.#bytes)
		this.#bytes = grown
		this.#pairs = new Uint16Array(buffer, 0, buffer.byteLength >> 1)
	}
}
