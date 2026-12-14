import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"

/** A closed range of byte values, its least and its greatest. */
type ByteRange = readonly [low: number, high: number]

/**
 * The byte strings PostgreSQL 19 accepts as text in its UTF8 server encoding, each a sequence of characters, each
 * character one row here: its bytes, each within its range. It is Unicode's well-formed UTF-8 (The Unicode Standard,
 * Table 3-7), the shortest form of each scalar value, no surrogate and nothing past U+10FFFF, less U+0000, which
 * pg_utf8_verifychar refuses since no text holds NUL (common/wchar.c pg_utf8_verifychar, pg_utf8_islegal). The rows' first
 * ranges are disjoint, so a string's characters are read one way. It is the one statement of the set: the host's
 * admission (utf8Fault) and the column CHECK's pattern (utf8HexPattern) are both printed from it, so they hold one set
 * by construction, and test/pg/fields/utf8-bytea.test.ts holds both to convert_from.
 */
const utf8Characters: NonEmptyReadonlyArray<NonEmptyReadonlyArray<ByteRange>> = [
	[[0x01, 0x7f]],
	[
		[0xc2, 0xdf],
		[0x80, 0xbf]
	],
	[
		[0xe0, 0xe0],
		[0xa0, 0xbf],
		[0x80, 0xbf]
	],
	[
		[0xe1, 0xec],
		[0x80, 0xbf],
		[0x80, 0xbf]
	],
	[
		[0xed, 0xed],
		[0x80, 0x9f],
		[0x80, 0xbf]
	],
	[
		[0xee, 0xef],
		[0x80, 0xbf],
		[0x80, 0xbf]
	],
	[
		[0xf0, 0xf0],
		[0x90, 0xbf],
		[0x80, 0xbf],
		[0x80, 0xbf]
	],
	[
		[0xf1, 0xf3],
		[0x80, 0xbf],
		[0x80, 0xbf],
		[0x80, 0xbf]
	],
	[
		[0xf4, 0xf4],
		[0x80, 0x8f],
		[0x80, 0xbf],
		[0x80, 0xbf]
	]
]

/** The character row each byte value leads, by the byte: none for a byte that leads no character. */
const leading: ReadonlyArray<NonEmptyReadonlyArray<ByteRange> | undefined> = Array.from(
	{ length: 256 },
	(_, byte) => utf8Characters.find(([[low, high]]) => byte >= low && byte <= high)
)

/** Whether `byte` lies in `range`. */
const within = (byte: number, [low, high]: ByteRange): boolean => byte >= low && byte <= high

/**
 * Where `bytes` stop being text of PostgreSQL's UTF8 encoding (utf8Characters): the offset of the first character that is
 * none, a byte that leads none, a sequence cut short or a following byte out of its range; none for bytes that are.
 * It reads each byte once.
 */
export const utf8Fault = (bytes: Uint8Array): number | undefined => {
	let at = 0
	while (at < bytes.length) {
		const row = leading[bytes[at] ?? 0]
		if (row === undefined || at + row.length > bytes.length) {
			return at
		}
		for (let k = 1; k < row.length; k++) {
			const range = row[k]
			if (range === undefined || !within(bytes[at + k] ?? 0, range)) {
				return at
			}
		}
		at += row.length
	}
	return undefined
}

const hexDigits = "0123456789abcdef"

/** The class of the hex digits from `low` to `high`, both nibbles, the digit itself where they are one. */
const nibbleClass = (low: number, high: number): string => {
	if (low === high) {
		return hexDigits[low] ?? ""
	}
	const run = (a: number, b: number): string =>
		a === b
			? (hexDigits[a] ?? "")
			: `${hexDigits[a] ?? ""}${b === a + 1 ? "" : "-"}${hexDigits[b] ?? ""}`
	const digits = low <= 9 ? [run(low, Math.min(high, 9))] : []
	const letters = high >= 10 ? [run(Math.max(low, 10), high)] : []
	return `[${[...digits, ...letters].join("")}]`
}

/**
 * The pattern of a byte range's values as `encode(x, 'hex')` writes each, two lowercase hex digits: the range split by
 * its high nibble, each run of high nibbles whose low nibbles run alike one alternative.
 */
const rangePattern = ([low, high]: ByteRange): string => {
	const parts: Array<{ from: number; to: number; low: number; high: number }> = []
	for (let nibble = low >> 4; nibble <= high >> 4; nibble++) {
		const a = Math.max(low, nibble << 4) & 15
		const b = Math.min(high, (nibble << 4) | 15) & 15
		const last = parts.at(-1)
		if (last?.to === nibble - 1 && last.low === a && last.high === b) {
			last.to = nibble
		} else {
			parts.push({ from: nibble, to: nibble, low: a, high: b })
		}
	}
	const alternatives = parts.map((p) => nibbleClass(p.from, p.to) + nibbleClass(p.low, p.high))
	return alternatives.length === 1 ? (alternatives[0] ?? "") : `(?:${alternatives.join("|")})`
}

/**
 * The ARE PostgreSQL's `~` reads `encode(x, 'hex')` by, matching exactly the hex of the byte strings that are text of
 * its UTF8 encoding (utf8Characters): `^(?:c1|c2|...)*$`, each ci one character's bytes, each byte two hex digits, so
 * every alternative reads an even count of digits and the string's pairs are read from its start. Its classes name hex
 * digits alone, which is all encode writes.
 */
export const utf8HexPattern = `^(?:${utf8Characters
	.map((row) => row.map(rangePattern).join(""))
	.join("|")})*$`
