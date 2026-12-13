/** A closed interval of code points, `lo` through `hi`. */
export type Interval = readonly [lo: number, hi: number]

/**
 * A set of code points: sorted, disjoint, non-adjacent closed intervals, so its list is its identity. Built by
 * `codePointSet` alone, which sorts and merges any intervals; read by `has`, a binary search.
 */
export type CodePointSet = ReadonlyArray<Interval>

/** The set the intervals cover: sorted, and merged where they overlap or touch. */
export const codePointSet = (intervals: Iterable<Interval>): CodePointSet => {
	const sorted = [...intervals].sort((x, y) => (x[0] !== y[0] ? x[0] - y[0] : x[1] - y[1]))
	const out: Array<[number, number]> = []
	for (const [lo, hi] of sorted) {
		const last = out.at(-1)
		if (last !== undefined && lo <= last[1] + 1) {
			last[1] = Math.max(last[1], hi)
		} else {
			out.push([lo, hi])
		}
	}
	return Object.freeze(out)
}

/** Whether the set holds the code point: a binary search over its intervals. */
export const has = (set: CodePointSet, point: number): boolean => {
	let lo = 0
	let hi = set.length - 1
	while (lo <= hi) {
		const mid = (lo + hi) >> 1
		const interval = set[mid]
		if (interval === undefined) {
			return false
		}
		if (point < interval[0]) {
			hi = mid - 1
		} else if (point > interval[1]) {
			lo = mid + 1
		} else {
			return true
		}
	}
	return false
}
