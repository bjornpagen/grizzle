/** What the properties of bits.test.ts read: its spaces, models and helpers. */

import { assert } from "@bjornpagen/testing/assert"
import {
	boolean,
	constant,
	element,
	type Gen,
	int,
	string,
	weighted
} from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import {
	type Accumulator,
	add,
	and,
	andNot,
	type BitString,
	cell,
	copy,
	count,
	empty,
	fromText,
	has,
	members,
	or,
	toText
} from "#compiler/codec/bits.ts"
import { throwsDefect } from "#test/support/assert.ts"

/** The naive model of a bit string. */
interface Model {
	readonly length: number
	readonly ones: ReadonlySet<number>
}

/** The model of a string's text: position k holds a 1 where its (k + 1)th character is `1`. */
const modelOf = (text: string): Model => ({
	length: text.length,
	ones: new Set(Arr.flatMap(Str.split("")(text), (character, k) => (character === "1" ? [k] : [])))
})

/** The model's text, one character per position. */
const textOf = (model: Model): string =>
	Arr.join(
		Array.from({ length: model.length }, (_, k) => (model.ones.has(k) ? "1" : "0")),
		""
	)

/** The model's positions, ascending. */
const ascending = (model: Model): ReadonlyArray<number> =>
	Arr.filter(
		Array.from({ length: model.length }, (_, k) => k),
		(k) => model.ones.has(k)
	)

/** The bits of a word. */
const wordBits = 32

/**
 * A string checked whole against its model: its text written back, its positions enumerated ascending, its count, and
 * every position's membership from a word before it to a word past it.
 */
const agrees = (bits: BitString, model: Model): void => {
	assert.equal(bits.length, model.length)
	assert.equal(bits.words.length, Math.ceil(model.length / wordBits))
	assert.equal(toText(bits), textOf(model))
	assert.deepEqual(members(bits), ascending(model))
	assert.equal(count(bits), model.ones.size)
	for (let k = -wordBits - 1; k < model.length + wordBits + 1; k++) {
		assert.equal(has(bits, k), model.ones.has(k), `position ${k}`)
	}
}

/** The text of a string of `length` positions whose ones are `ones`, or whose zeros are when `dense`. */
const marked = (length: number, marks: ReadonlyArray<number>, dense: boolean): string =>
	Arr.join(
		Array.from({ length }, (_, k) => (marks.includes(k) === dense ? "0" : "1")),
		""
	)

export type Edge =
	| "no bits"
	| "a partial last word"
	| "whole words"
	| "a bit at a word's last position"
	| "a dense string"

interface Marked {
	readonly length: number
	readonly marks: ReadonlyArray<number>
	readonly dense: boolean
}

/**
 * Every string with at most two ones, and every string with at most two zeros, at each length beside a word's edges:
 * 0, 1, 31, 32, 33, 63, 64 and 65 positions, 15,670 strings.
 */
export const edges: Gen<Marked> = (s) => {
	const length = s.draw(element([0, 1, 31, 32, 33, 63, 64, 65]))
	const marked = s.draw(int(0, Math.min(2, length)))
	const first = marked >= 1 ? s.draw(int(0, length - marked)) : 0
	const marks =
		marked === 0 ? [] : marked === 1 ? [first] : [first, s.draw(int(first + 1, length - 1))]
	return { length, marks, dense: s.draw(boolean) }
}

/**
 * Reading PostgreSQL's text, writing it back, enumerating, counting and testing membership agree with the model
 * wherever a word begins or ends. Oracle: the Set model.
 */
export const read = ({ length, marks, dense }: Marked, c: Case<Edge>) =>
	Effect.sync(() => {
		const text = marked(length, marks, dense)
		agrees(fromText(text), modelOf(text))
		c.note(
			length === 0 ? "no bits" : length % wordBits === 0 ? "whole words" : "a partial last word"
		)
		if (!dense && Arr.some(marks, (k) => k % wordBits === wordBits - 1)) {
			c.note("a bit at a word's last position")
		}
		if (dense && length > 0) {
			c.note("a dense string")
		}
	})

export type Block = "one one" | "one zero" | "past one block" | "past two blocks"

/**
 * Every string with exactly one one, and every string with exactly one zero, at each length beside a Harley–Seal
 * block's edges (255 to 257, 511 to 513 and 543 to 545 positions, blocks of eight words), 7,872 strings: the count
 * carries through every counter plane.
 */
export const blocks: Gen<Marked> = (s) => {
	const length = s.draw(element([255, 256, 257, 511, 512, 513, 543, 544, 545]))
	return { length, marks: [s.draw(int(0, length - 1))], dense: s.draw(boolean) }
}

/** The Harley–Seal count and the enumeration agree with the model's count at every block edge. Oracle: the Set model. */
export const counted = ({ length, marks, dense }: Marked, c: Case<Block>) =>
	Effect.sync(() => {
		const text = marked(length, marks, dense)
		const model = modelOf(text)
		const bits = fromText(text)
		assert.equal(count(bits), model.ones.size)
		assert.deepEqual(members(bits), ascending(model))
		c.note(dense ? "one zero" : "one one")
		c.note(length > 16 * wordBits ? "past two blocks" : "past one block")
	})

/** How densely a drawn string's positions hold a 1: counts and enumerations differ most at none and at every one. */
type Density = "none" | "every" | "sparse" | "half" | "dense"

export const densities: Gen<Density> = element<Density>([
	"none",
	"every",
	"sparse",
	"half",
	"dense"
])

const bitAt: { readonly [D in Density]: Gen<string> } = {
	none: constant("0"),
	every: constant("1"),
	sparse: weighted([
		[1, constant("1")],
		[15, constant("0")]
	]),
	half: element(["0", "1"]),
	dense: weighted([
		[15, constant("1")],
		[1, constant("0")]
	])
}

/**
 * Lengths at and beside the boundaries where a word or a Harley–Seal block of eight words starts or ends, or any up to
 * four blocks and a word.
 */
export const lengths: Gen<number> = weighted([
	[1, element([0, 1, 31, 32, 33, 63, 64, 65, 255, 256, 257, 511, 512, 513, 543, 544, 545])],
	[1, int(0, 1056)]
])

/** The text of a string of `length` positions, each drawn at `density`. */
export const textAt = (length: number, density: Density): Gen<string> =>
	string(bitAt[density], { min: length, max: length })

/** The text of a string of a drawn length and density. */
export const texts: Gen<string> = (source) =>
	source.draw(textAt(source.draw(lengths), source.draw(densities)))

export type Read =
	| "no bits"
	| "a partial last word"
	| "whole words"
	| "past two blocks"
	| "every bit"
	| "some bits"

/** Any density at any length up to four blocks and a word agrees with the model throughout. Oracle: the Set model. */
export const readAny = (text: string, c: Case<Read>) =>
	Effect.sync(() => {
		const model = modelOf(text)
		c.note(
			model.length === 0
				? "no bits"
				: model.length % wordBits === 0
					? "whole words"
					: "a partial last word"
		)
		if (model.length > 16 * wordBits) {
			c.pair("past two blocks", model.ones.size === model.length ? "every bit" : "some bits")
		}
		agrees(fromText(text), model)
	})

export type Added = "new" | "already there" | "outside" | "from nothing"

export interface Additions {
	readonly text: string
	readonly fresh: boolean
	readonly positions: ReadonlyArray<number>
}

/**
 * Adding a code is set union with it, in place: the string holds exactly the model's set after every add, an add of a
 * code already there changes nothing, and a position outside the string is a defect. Oracle: the Set model.
 */
export const setMembers = ({ text, fresh, positions }: Additions, c: Case<Added>) =>
	Effect.sync(() => {
		const bits = fresh ? empty(text.length) : copy(fromText(text))
		const ones = new Set<number>(fresh ? [] : modelOf(text).ones)
		for (const k of positions) {
			if (k >= 0 && k < text.length) {
				c.note(ones.has(k) ? "already there" : "new")
				if (fresh && ones.has(k)) {
					c.pair("from nothing", "already there")
				}
				add(bits, k)
				ones.add(k)
				assert.equal(toText(bits), textOf({ length: text.length, ones }), `position ${k}`)
			} else {
				c.note("outside")
				throwsDefect(() => add(bits, k), `position ${k}`)
			}
		}
		assert.equal(count(bits), ones.size)
	})

export type Combination = "or" | "and" | "andNot"

export type Combined = Combination | "lengths differ"

const combinations: {
	readonly [C in Combination]: readonly [
		host: (target: Accumulator, source: BitString) => void,
		model: (target: ReadonlySet<number>, source: ReadonlySet<number>) => ReadonlySet<number>
	]
} = {
	or: [or, (target, source) => target.union(source)],
	and: [and, (target, source) => target.intersection(source)],
	andNot: [andNot, (target, source) => target.difference(source)]
}

export interface Combining {
	readonly combination: Combination
	readonly target: string
	readonly operand: string
}

/**
 * or, and and andNot change their first string into the model's union, intersection and difference, and leave their
 * second as it was; strings of two lengths are a defect, the first left as it was. Oracle: the Set model's algebra.
 */
export const algebra = ({ combination, target, operand }: Combining, c: Case<Combined>) =>
	Effect.sync(() => {
		const [host, model] = combinations[combination]
		const bits = copy(fromText(target))
		const by = fromText(operand)
		if (target.length === operand.length) {
			c.note(combination)
			host(bits, by)
			const ones = model(modelOf(target).ones, modelOf(operand).ones)
			assert.equal(toText(bits), textOf({ length: target.length, ones }))
			assert.equal(count(bits), ones.size)
		} else {
			c.note("lengths differ")
			throwsDefect(() => host(bits, by))
			assert.equal(toText(bits), target)
		}
		assert.equal(toText(by), operand)
	})

export type CellRead =
	| "inside one word"
	| "across two words"
	| "before the start"
	| "past the end"
	| "a negative int4"

/**
 * PostgreSQL's `substring(S FROM from FOR range)` of a bit string's text: the positions from `from`, 1-based, for
 * `range`, cut to those inside S, so empty past either end.
 */
const substring = (text: string, from: number, range: number): string =>
	Str.slice(Math.max(from - 1, 0), Math.max(from - 1 + range, 0))(text)

/** PostgreSQL's cast of a bit string to int4: one binary numeral, its 32 bits read signed, and 0 when empty. */
const int4 = (text: string): number => (text === "" ? 0 : Number.parseInt(text, 2) | 0)

/** One cell read against the model, its situation noted. */
const readsAs = (
	bits: BitString,
	text: string,
	index: number,
	width: number,
	c: Case<CellRead>
): void => {
	const at = index * width
	if (at < 0) {
		c.note("before the start")
	} else if (at >= text.length) {
		c.note("past the end")
	} else {
		c.note(
			Math.floor(at / wordBits) === Math.floor((at + width - 1) / wordBits)
				? "inside one word"
				: "across two words"
		)
	}
	const expected = int4(substring(text, at + 1, width))
	if (expected < 0) {
		c.note("a negative int4")
	}
	assert.equal(cell(bits, index, width), expected, `cell ${index} of ${width} bits`)
}

/** The one-hot strings of three words, a 1 at each of positions 0 to 95, and the string of none: 97. */
export const oneHots: Gen<Option.Option<number>> = (s) =>
	s.draw(boolean) ? Option.some(s.draw(int(0, 3 * wordBits - 1))) : Option.none()

/**
 * A cell's read places each bit of the string where PostgreSQL's substring and int4 cast place it: on every one-hot
 * string of three words, at every width from 1 to 32, the string's length rounded up to whole cells of that width
 * (the specification's strings: a constant is exactly its cells times w bits), and every index from before the start to
 * past the end. A read copies each bit of its window to one place, so the one-hot strings determine it on every
 * string. Oracle: PostgreSQL's substring and int4 restated on the text.
 */
export const placement = (hot: Option.Option<number>, c: Case<CellRead>) =>
	Effect.sync(() => {
		for (let width = 1; width <= wordBits; width++) {
			const length = Math.ceil((3 * wordBits) / width) * width
			const text = marked(length, Option.isSome(hot) ? [hot.value] : [], false)
			const bits = fromText(text)
			for (let index = -2; index * width < length + 2 * width; index++) {
				readsAs(bits, text, index, width, c)
			}
		}
	})

export interface Cells {
	readonly width: number
	readonly text: string
	readonly indices: ReadonlyArray<number>
}

/** Any density's cells read as PostgreSQL reads them, 0 past either end. Oracle: PostgreSQL's substring and int4 cast. */
export const anyCells = ({ width, text, indices }: Cells, c: Case<CellRead>) =>
	Effect.sync(() => {
		const bits = fromText(text)
		for (const index of indices) {
			readsAs(bits, text, index, width, c)
		}
	})
