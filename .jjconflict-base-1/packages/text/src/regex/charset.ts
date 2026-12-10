import { entry } from "#text/regex/table.ts"

export type Interval = readonly [lo: number, hi: number]

/**
 * Sets of admitted code points.
 *
 * The admitted text domain is every Unicode scalar value except U+0000: PostgreSQL text cannot hold NUL, and a lone
 * surrogate is no scalar. A CharSet is a sorted list of disjoint, non-adjacent closed intervals
 * inside that domain, so its canonical form is its identity: two sets are equal exactly when their interval lists are.
 * The surrogate block U+D800..U+DFFF is a gap in the domain, so a set that covers both U+D7FF and U+E000 holds two
 * intervals; printers may join them, because no admitted text contains a surrogate.
 *
 * A set's list is frozen, its intervals readonly by type: no operation writes into a set it was given, and each
 * builds and freezes a list of its own.
 *
 * Every class of the admitted grammar compiles to an explicit CharSet: `\d`, `\w`, dot and negated
 * classes never borrow a native shorthand, locale class or collation element.
 */
export type CharSet = ReadonlyArray<Interval>

/**
 * The admitted domain's first code point: U+0001, NUL excluded, which no admitted text holds.
 *
 * @formatConstant the first code point of admitted text
 */
const minScalar = 0x1
/**
 * Unicode's last code point, U+10FFFF, where its codespace ends (The Unicode Standard, §2.4 Code Points and
 * Characters).
 *
 * @formatConstant the last code point of Unicode's codespace
 */
const maxScalar = 0x10ffff
export const surrogateLo = 0xd800
export const surrogateHi = 0xdfff

/** The admitted domain itself. */
export const domain: CharSet = Object.freeze([
	Object.freeze([minScalar, surrogateLo - 1] as const),
	Object.freeze([surrogateHi + 1, maxScalar] as const)
])

/** Whether a code point is an admitted scalar: not NUL, not a surrogate, at most U+10FFFF. */
export const isAdmittedCodePoint = (cp: number): boolean =>
	Number.isInteger(cp) &&
	cp >= minScalar &&
	cp <= maxScalar &&
	(cp < surrogateLo || cp > surrogateHi)

const freezeSet = (intervals: ReadonlyArray<Interval>): CharSet => Object.freeze(intervals)

/** The empty set. */
const empty: CharSet = freezeSet([])

/** Normalizes any list of intervals: clipped to the domain, sorted, merged when overlapping or adjacent. */
export const charSet = (intervals: Iterable<Interval>): CharSet => {
	const clipped: Array<[number, number]> = []
	for (const [lo, hi] of intervals) {
		for (const [dlo, dhi] of domain) {
			const a = Math.max(lo, dlo)
			const b = Math.min(hi, dhi)
			if (a <= b) {
				clipped.push([a, b])
			}
		}
	}
	clipped.sort((x, y) => (x[0] !== y[0] ? x[0] - y[0] : x[1] - y[1]))
	const out: Array<[number, number]> = []
	for (const [lo, hi] of clipped) {
		const last = out[out.length - 1]
		if (last !== undefined && lo <= last[1] + 1) {
			last[1] = Math.max(last[1], hi)
		} else {
			out.push([lo, hi])
		}
	}
	return freezeSet(out)
}

/** The set of one code point, which needs neither clipping nor sorting: empty where the code point is not admitted. */
export const single = (cp: number): CharSet => freezeSet(isAdmittedCodePoint(cp) ? [[cp, cp]] : [])

/**
 * The union of canonical sets, merged in halves: each level of the merge walks every interval once (unionOfTwo), and
 * there are log k levels for k sets, so n intervals in all cost n log k steps and no sort.
 */
export const union = (sets: ReadonlyArray<CharSet>): CharSet =>
	sets.length === 0 ? empty : unionOf(sets, 0, sets.length)

/** The union of `sets` from `from` up to `to`, which hold at least one, merged in halves without copying the list. */
const unionOf = (sets: ReadonlyArray<CharSet>, from: number, to: number): CharSet => {
	if (to - from === 1) {
		return entry(sets, from)
	}
	const half = (from + to) >> 1
	return unionOfTwo(unionOf(sets, from, half), unionOf(sets, half, to))
}

/**
 * Two sets' union by one merge of their sorted intervals: each set is canonical, so the merge takes the interval that
 * starts first from either and joins it to the last one kept where they overlap or touch, n + m steps and no sort.
 */
const unionOfTwo = (a: CharSet, b: CharSet): CharSet => {
	const out: Array<[number, number]> = []
	let i = 0
	let j = 0
	while (i < a.length || j < b.length) {
		const fromA = j >= b.length || (i < a.length && entry(a, i)[0] <= entry(b, j)[0])
		const [lo, hi] = fromA ? entry(a, i++) : entry(b, j++)
		const last = out[out.length - 1]
		if (last !== undefined && lo <= last[1] + 1) {
			last[1] = Math.max(last[1], hi)
		} else {
			out.push([lo, hi])
		}
	}
	return freezeSet(out)
}

/**
 * The admitted code points not in the set: the gaps between its intervals, each split around the surrogate block, one
 * pass and no sort, since a canonical set's gaps are in order and lie apart.
 */
export const complement = (set: CharSet): CharSet => {
	const out: Array<[number, number]> = []
	const gap = (lo: number, hi: number): void => {
		if (lo <= surrogateLo - 1) {
			out.push([lo, Math.min(hi, surrogateLo - 1)])
		}
		if (hi >= surrogateHi + 1) {
			out.push([Math.max(lo, surrogateHi + 1), hi])
		}
	}
	let next = minScalar
	for (const [lo, hi] of set) {
		if (lo > next) {
			gap(next, lo - 1)
		}
		next = hi + 1
	}
	if (next <= maxScalar) {
		gap(next, maxScalar)
	}
	return freezeSet(out)
}

/**
 * Whether every code point of `a` is in `b`, by one walk of the two sorted lists that allocates nothing: each interval
 * of `a` must lie inside one of `b`'s, since `b`'s intervals are apart.
 */
export const within = (a: CharSet, b: CharSet): boolean => {
	let j = 0
	for (const [lo, hi] of a) {
		while (j < b.length && entry(b, j)[1] < lo) {
			j += 1
		}
		if (j >= b.length) {
			return false
		}
		const [blo, bhi] = entry(b, j)
		if (lo < blo || hi > bhi) {
			return false
		}
	}
	return true
}

/**
 * The admitted code points both sets hold, by one walk of the two sorted lists: each step keeps the overlap of the two
 * intervals it stands on and leaves the one that ends first, n + m steps. Two kept overlaps are apart, since a gap of
 * one set or the other lies between them, so the result is canonical as it is built.
 */
export const intersection = (a: CharSet, b: CharSet): CharSet => {
	if (within(a, b)) {
		return a
	}
	if (within(b, a)) {
		return b
	}
	const out: Array<[number, number]> = []
	let i = 0
	let j = 0
	while (i < a.length && j < b.length) {
		const [alo, ahi] = entry(a, i)
		const [blo, bhi] = entry(b, j)
		const lo = Math.max(alo, blo)
		const hi = Math.min(ahi, bhi)
		if (lo <= hi) {
			out.push([lo, hi])
		}
		if (ahi < bhi) {
			i += 1
		} else {
			j += 1
		}
	}
	return freezeSet(out)
}

export const isEmpty = (set: CharSet): boolean => set.length === 0

/** Whether two sets are one: a set's interval list is its canonical form (charSet), so they are one interval by interval. */
export const sameCharSet = (a: CharSet, b: CharSet): boolean =>
	a.length === b.length &&
	a.every(([lo, hi], i) => {
		const [otherLo, otherHi] = entry(b, i)
		return otherLo === lo && otherHi === hi
	})

export const has = (set: CharSet, cp: number): boolean => {
	let lo = 0
	let hi = set.length - 1
	while (lo <= hi) {
		const mid = (lo + hi) >> 1
		const interval = entry(set, mid)
		if (cp < interval[0]) {
			hi = mid - 1
		} else if (cp > interval[1]) {
			lo = mid + 1
		} else {
			return true
		}
	}
	return false
}

/** The number of code points in the set. */
export const size = (set: CharSet): number => set.reduce((n, [lo, hi]) => n + (hi - lo + 1), 0)

/** The UTF-8 width of one code point: at most four bytes. */
export const utf8Width = (cp: number): 1 | 2 | 3 | 4 =>
	cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4

/**
 * The admitted code points of each UTF-8 width, one byte to four, in width order: each class of utf8Width, U+0001 to
 * U+007F, U+0080 to U+07FF, U+0800 to U+FFFF without the surrogates, and U+10000 to U+10FFFF (RFC 3629 §3).
 */
export const utf8Classes: ReadonlyArray<{ readonly width: 1 | 2 | 3 | 4; readonly set: CharSet }> =
	Object.freeze([
		Object.freeze({ width: 1, set: charSet([[0x0, 0x7f]]) }),
		Object.freeze({ width: 2, set: charSet([[0x80, 0x7ff]]) }),
		Object.freeze({ width: 3, set: charSet([[0x800, 0xffff]]) }),
		Object.freeze({ width: 4, set: charSet([[0x10000, maxScalar]]) })
	])

/** The widest UTF-8 encoding of any member, 0 for the empty set. */
export const maxUtf8Width = (set: CharSet): number => {
	const last = set[set.length - 1]
	return last === undefined ? 0 : utf8Width(last[1])
}

/**
 * Named sets of the admitted grammar. ECMAScript's \d and \w are ASCII-only, with no `i` flag:
 * \d is [0-9], \w is [A-Za-z0-9_] (ECMA-262 CharacterClassEscape, WordCharacters without case folding).
 */
export const digit: CharSet = charSet([[0x30, 0x39]])
export const word: CharSet = charSet([
	[0x30, 0x39],
	[0x41, 0x5a],
	[0x5f, 0x5f],
	[0x61, 0x7a]
])

/** ECMAScript's LineTerminator: LF, CR, U+2028 and U+2029. Dot without the `s` flag excludes exactly these. */
const lineTerminators: CharSet = charSet([
	[0x0a, 0x0a],
	[0x0d, 0x0d],
	[0x2028, 0x2029]
])
export const dotU: CharSet = complement(lineTerminators)
