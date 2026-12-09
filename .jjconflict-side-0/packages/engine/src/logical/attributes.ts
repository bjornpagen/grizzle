import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { nominal } from "#compiler/core/brand.ts"
import type { FieldName } from "#compiler/core/field-name.ts"

/**
 * A node's attributes interned, and sets of them as bitsets.
 *
 * The logical analysis reads a node's attributes, its heading's columns and then its hidden attributes (ir/keys.ts
 * hiddenAttribute), by position, interned once when the node's properties are built (logical/props.ts finish). A set of
 * them is a Bits, one bit a position, so whether a dependency's determinants are reached is a word-wise test and a step
 * of a closure an OR, never a lookup by name. Positions follow the attributes' order, so a set's positions read in
 * ascending order are its columns in heading order, then its hidden attributes in theirs: a set read out is in heading
 * order with no sort.
 */

/**
 * The width of a word: the low 30 bits of a small integer, so every word of a set is one, which V8 holds unboxed in a
 * plain array (a Smi: 31 bits signed under pointer compression), and a set of a few words is an array of a few small
 * integers, where a typed array's view and buffer took several times its words.
 *
 * @formatConstant a word: the 30 low bits of a small integer, every bitwise operator's result on them one again
 */
const wordBits = 30

/**
 * The highest bit of a 32-bit integer, the width Math.clz32 counts leading zeros in.
 *
 * @formatConstant a 32-bit integer: bits 0 to 31
 */
const highestBit = 31

declare const bitsBrand: unique symbol

/**
 * A set of a node's attributes: position p is bit p mod 30 of word ⌊p / 30⌋, in as many words as the node's attributes
 * take (Attributes words), every bit past the last attribute 0, minted only here, so no other array of words stands for
 * one. Only the analysis that interned the attributes reads it.
 */
export type Bits = Array<number> & { readonly [bitsBrand]: true }

const asBits = nominal<Array<number>, Bits>()

/**
 * A set of `words` words, none of them holding a bit: pushed one at a time, so the array is of small integers with no
 * holes, as every set's is, and made with no callback a word.
 */
export const emptyWords = (words: number): Bits => {
	const out: Array<number> = []
	for (let w = 0; w < words; w++) {
		out.push(0)
	}
	return asBits(out)
}

/** The word of position `p`. */
const wordOf = (p: number): number => Math.floor(p / wordBits)

/** Position `p`'s bit in its word. */
const bitOf = (p: number): number => 1 << (p % wordBits)

/** A node's attributes, each at its position, and the words a set of them takes. */
export interface Attributes {
	/** Every attribute, the heading's columns and then the hidden attributes, each once, at its position. */
	readonly names: ReadonlyArray<FieldName>
	/** The hidden attributes, in their order: the positions past the heading's. */
	readonly hidden: ReadonlyArray<FieldName>
	/** Each attribute's position. */
	readonly at: ReadonlyMap<FieldName, number>
	/** The words a set of them takes. */
	readonly words: number
	/** The heading's columns: the positions below the heading's length. */
	readonly heading: Bits
	/** The heading's positions, in order. */
	readonly headingAt: ReadonlyArray<number>
}

/** The word at `w`, and 0 past either end: a set holds nothing outside its words. */
const wordAt = (bits: Bits, w: number): number => bits[w] ?? 0

/** The ones of a 32-bit word (Hacker's Delight 5-2). */
const onesOf = (word: number): number => {
	const a = word - ((word >>> 1) & 0x5555_5555)
	const b = (a & 0x3333_3333) + ((a >>> 2) & 0x3333_3333)
	return (Math.imul((b + (b >>> 4)) & 0x0f0f_0f0f, 0x0101_0101) >>> 24) & 0xff
}

/** The position of a word's lowest one, which `word` holds. */
const lowestOf = (word: number): number => highestBit - Math.clz32(word & -word)

/**
 * A node's attributes: its heading's columns, then each hidden attribute not already one, at the positions they take
 * in that order.
 */
export const attributesOver = (
	columns: ReadonlyArray<FieldName>,
	hidden: ReadonlyArray<FieldName>
): Attributes => {
	const names: Array<FieldName> = []
	const at = new Map<FieldName, number>()
	for (const c of columns) {
		at.set(c, names.length)
		names.push(c)
	}
	const headingAt = [...at.values()]
	const kept: Array<FieldName> = []
	for (const h of hidden) {
		if (at.has(h)) {
			continue
		}
		at.set(h, names.length)
		names.push(h)
		kept.push(h)
	}
	const words = Math.ceil(names.length / wordBits)
	const heading = emptyWords(words)
	for (const p of headingAt) {
		addTo(heading, p)
	}
	return { names, hidden: kept, at, words, heading, headingAt }
}

/** The empty set of a node's attributes. */
export const noBits = (attributes: Attributes): Bits => emptyWords(attributes.words)

/** The empty set of the attributes `like` is a set of. */
export const emptyLike = (like: Bits): Bits => emptyWords(like.length)

/** How many positions a set of the words of `like` has room for: its node's, and the rest of its last word. */
export const capacityOf = (like: Bits): number => like.length * wordBits

/** A set holding what `of` holds, its holder's own to change. */
export const copyBits = (of: Bits): Bits => asBits(of.slice())

/** The attributes among `names` a node has, as a set; any other name is none of them. */
export const bitsOf = (attributes: Attributes, names: Iterable<FieldName>): Bits => {
	const out = noBits(attributes)
	for (const n of names) {
		const p = attributes.at.get(n)
		if (p !== undefined) {
			addTo(out, p)
		}
	}
	return out
}

/** The positions of the attributes among `names` a node has, in their order; any other name has none. */
export const positionsOf = (
	attributes: Attributes,
	names: Iterable<FieldName>
): ReadonlyArray<number> => {
	const out: Array<number> = []
	for (const n of names) {
		const p = attributes.at.get(n)
		if (p !== undefined) {
			out.push(p)
		}
	}
	return out
}

/** The set of the positions `positions` of a node's attributes. */
export const bitsAt = (attributes: Attributes, positions: Iterable<number>): Bits => {
	const out = noBits(attributes)
	for (const p of positions) {
		addTo(out, p)
	}
	return out
}

/** Whether a set holds the attribute at `p`. */
export const holdsAt = (bits: Bits, p: number): boolean =>
	(wordAt(bits, wordOf(p)) & bitOf(p)) !== 0

/** Whether a set holds the attribute named `name` (Attributes at); never one the node lacks. */
export const holdsName = (attributes: Attributes, bits: Bits, name: FieldName): boolean => {
	const p = attributes.at.get(name)
	return p !== undefined && holdsAt(bits, p)
}

/** The attribute at `p` added to a set its holder owns. */
export const addTo = (bits: Bits, p: number): void => {
	const w = wordOf(p)
	bits[w] = wordAt(bits, w) | bitOf(p)
}

/** The attribute at `p` taken from a set its holder owns. */
export const dropFrom = (bits: Bits, p: number): void => {
	const w = wordOf(p)
	bits[w] = wordAt(bits, w) & ~bitOf(p)
}

/** Every attribute of `source` added to `target`, a set its holder owns. */
export const orInto = (target: Bits, source: Bits): void => {
	for (let w = 0; w < target.length; w++) {
		target[w] = wordAt(target, w) | wordAt(source, w)
	}
}

/** Whether every attribute of `a` is one of `b`. */
export const subsetOf = (a: Bits, b: Bits): boolean => {
	for (let w = 0; w < a.length; w++) {
		if ((wordAt(a, w) & ~wordAt(b, w)) !== 0) {
			return false
		}
	}
	return true
}

/**
 * A level of a BitsSet: the level each word a held set has here leads to, its next word's, and the last word of each
 * held set whose words before it lead here.
 */
interface WordLevel {
	readonly next: Map<number, WordLevel>
	readonly last: Set<number>
}

const wordLevel = (): WordLevel => ({ next: new Map(), last: new Set() })

/**
 * Sets of one node's attributes, each of the node's words (Attributes words), each held once: a trie over their words
 * in order, so whether a set is held is one lookup a word, its own words read once, never a comparison with the sets
 * held. Adding n sets of w words costs n·w lookups, where comparing each with every set before it read n²·w words.
 * Exact: two sets are one where every word is, nothing hashed by the trie itself. A node of one word, as almost every
 * node is, holds its sets in its root's last words alone.
 */
export class BitsSet {
	readonly #root: WordLevel = wordLevel()

	/** Holds `bits`, a set of the node's attributes: whether it was not already held. */
	add(bits: Bits): boolean {
		let level = this.#root
		for (let w = 0; w < bits.length - 1; w++) {
			const word = wordAt(bits, w)
			let next = level.next.get(word)
			if (next === undefined) {
				next = wordLevel()
				level.next.set(word, next)
			}
			level = next
		}
		const last = wordAt(bits, bits.length - 1)
		if (level.last.has(last)) {
			return false
		}
		level.last.add(last)
		return true
	}
}

/** Whether a set holds no attribute. */
export const isEmpty = (bits: Bits): boolean => {
	for (let w = 0; w < bits.length; w++) {
		if (wordAt(bits, w) !== 0) {
			return false
		}
	}
	return true
}

/** The attributes of `a` or `b`, a new set. */
export const union = (a: Bits, b: Bits): Bits => {
	const out = copyBits(a)
	orInto(out, b)
	return out
}

/** The attributes of both `a` and `b`, a new set. */
export const intersect = (a: Bits, b: Bits): Bits => {
	const out = emptyLike(a)
	for (let w = 0; w < out.length; w++) {
		out[w] = wordAt(a, w) & wordAt(b, w)
	}
	return out
}

/** The attributes of `a` that are not of `b`, a new set. */
export const minus = (a: Bits, b: Bits): Bits => {
	const out = emptyLike(a)
	for (let w = 0; w < out.length; w++) {
		out[w] = wordAt(a, w) & ~wordAt(b, w)
	}
	return out
}

/** How many attributes a set holds. */
export const sizeOf = (bits: Bits): number => {
	let n = 0
	for (let w = 0; w < bits.length; w++) {
		n += onesOf(wordAt(bits, w))
	}
	return n
}

/** The lowest position of a set that holds one. */
export const lowest = (bits: Bits): number | undefined => {
	for (let w = 0; w < bits.length; w++) {
		const word = wordAt(bits, w)
		if (word !== 0) {
			return w * wordBits + lowestOf(word)
		}
	}
	return undefined
}

/**
 * A set's positions, ascending, written into `out` from index `at`, which has room for them: the index past the last
 * written.
 */
export const positionsInto = (out: Int32Array, at: number, bits: Bits): number => {
	let end = at
	for (let w = 0; w < bits.length; w++) {
		for (let word = wordAt(bits, w); word !== 0; word &= word - 1) {
			out[end] = w * wordBits + lowestOf(word)
			end++
		}
	}
	return end
}

/** A set's positions, ascending, each pushed onto `out`, a list its holder owns. */
export const pushPositions = (out: Array<number>, bits: Bits): void => {
	for (let w = 0; w < bits.length; w++) {
		for (let word = wordAt(bits, w); word !== 0; word &= word - 1) {
			out.push(w * wordBits + lowestOf(word))
		}
	}
}

/** A set's positions, ascending. */
export const positions = (bits: Bits): Array<number> => {
	const out: Array<number> = []
	pushPositions(out, bits)
	return out
}

/** The image of a set under `image`, a position of the node's attributes for each of them: a new set. */
export const imageOf = (attributes: Attributes, bits: Bits, image: ReadonlyArray<number>): Bits => {
	const out = noBits(attributes)
	for (let w = 0; w < bits.length; w++) {
		for (let word = wordAt(bits, w); word !== 0; word &= word - 1) {
			addTo(
				out,
				defined(image[w * wordBits + lowestOf(word)], "a position is one of the node's attributes")
			)
		}
	}
	return out
}

/** The name of the attribute at `p`, which the node has. */
export const nameAt = (attributes: Attributes, p: number): FieldName =>
	defined(attributes.names[p], "a set's position is one of its node's attributes")

/** A set's attributes by name, in their order: the heading's columns in heading order, then the hidden attributes. */
export const namesOf = (attributes: Attributes, bits: Bits): Array<FieldName> => {
	const out: Array<FieldName> = []
	for (let w = 0; w < bits.length; w++) {
		for (let word = wordAt(bits, w); word !== 0; word &= word - 1) {
			out.push(nameAt(attributes, w * wordBits + lowestOf(word)))
		}
	}
	return out
}
