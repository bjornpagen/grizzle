/**
 * Native comparators, `(a, b) => number` as Array.prototype.sort takes them: negative when `a` comes first, zero when
 * the two tie, positive when `b` comes first. Strings compare by UTF-16 code unit, never by locale.
 */
export type Comparator<A> = (a: A, b: A) => number

/** The directions an order reads a key in: ascending, then descending. */
export const directions = ["asc", "desc"] as const
export type Direction = (typeof directions)[number]

/** The other direction: a key read backwards. */
export const opposite = (direction: Direction): Direction => (direction === "asc" ? "desc" : "asc")

/** Strings by UTF-16 code unit. */
export const compareStrings: Comparator<string> = (a, b) => (a === b ? 0 : a < b ? -1 : 1)

/** Numbers ascending. */
export const compareNumbers: Comparator<number> = (a, b) => (a === b ? 0 : a < b ? -1 : 1)

/** Booleans, false before true. */
export const compareBooleans: Comparator<boolean> = (a, b) => (a === b ? 0 : a ? 1 : -1)

/** `compare` applied to what `f` reads of each value. */
export const mapInput =
	<A, B>(compare: Comparator<B>, f: (a: A) => B): Comparator<A> =>
	(a, b) =>
		compare(f(a), f(b))

/** `first`, and `second` where `first` ties. */
export const thenBy =
	<A>(first: Comparator<A>, second: Comparator<A>): Comparator<A> =>
	(a, b) => {
		const order = first(a, b)
		return order === 0 ? second(a, b) : order
	}

/** Each comparator in turn, the next one deciding where every one before it ties. */
export const combineAll =
	<A>(comparators: ReadonlyArray<Comparator<A>>): Comparator<A> =>
	(a, b) => {
		for (const compare of comparators) {
			const order = compare(a, b)
			if (order !== 0) {
				return order
			}
		}
		return 0
	}

export const flip =
	<A>(compare: Comparator<A>): Comparator<A> =>
	(a, b) =>
		compare(b, a)

/** Lists element by element by `item`, and of two lists one of which begins the other, the longer first. */
export const listOrder =
	<A>(item: Comparator<A>): Comparator<ReadonlyArray<A>> =>
	(a, b) => {
		for (const [i, x] of a.entries()) {
			const y = b[i]
			if (y === undefined) {
				break
			}
			const order = item(x, y)
			if (order !== 0) {
				return order
			}
		}
		return compareNumbers(b.length, a.length)
	}

/** Whether `items` already stand in `compare`'s order: no item after one it comes before. */
export const inOrder = <A>(items: ReadonlyArray<A>, compare: Comparator<A>): boolean => {
	for (let i = 1; i < items.length; i += 1) {
		const previous = items[i - 1]
		const item = items[i]
		if (previous !== undefined && item !== undefined && compare(previous, item) > 0) {
			return false
		}
	}
	return true
}

/**
 * `items` in `compare`'s order, as a stable sort leaves them: sorted in place, unless they already stand in it, which
 * one pass of n - 1 comparisons finds, so a list that arrives in order, as normal facts do when they are normalized
 * again, costs no sort. A list already in order is the order a stable sort would leave it in, ties included.
 */
export const sortInPlace = <A>(items: Array<A>, compare: Comparator<A>): Array<A> => {
	if (!inOrder(items, compare)) {
		items.sort(compare)
	}
	return items
}

/**
 * Below this many places a run is sorted by insertion, which compares fewer pairs than partitioning a run that short.
 * @limitKind algorithmic: insertion sort's n²/4 expected comparisons fall below quicksort's 2n·ln n at about n = 16, the
 * crossover every introsort takes (Musser 1997).
 */
const insertionRun = 16

/**
 * `places` sorted in place by `order`, which must be a total order of distinct places (ties broken by place, as `order(i,
 * j) || i - j` breaks them), so the one ordering it admits is the one every sort leaves, a stable sort's among them: an
 * introsort (median-of-three quicksort, insertion sort on short runs, heapsort past 2·log₂ n levels), O(n log n)
 * comparisons, and no memory past its stack of O(log n) frames. Array.prototype.sort with a comparator copies a typed
 * array into two work arrays of tagged slots first, 8 B a place held while it sorts (V8's TypedArrayPrototypeSort); this
 * sorts the places where they are.
 */
export const sortPlaces = (places: Uint32Array, order: (i: number, j: number) => number): void => {
	const at = (k: number): number => places[k] ?? 0
	const swap = (a: number, b: number): void => {
		const t = at(a)
		places[a] = at(b)
		places[b] = t
	}
	const insertion = (lo: number, hi: number): void => {
		for (let i = lo + 1; i < hi; i += 1) {
			const p = at(i)
			let j = i
			while (j > lo && order(at(j - 1), p) > 0) {
				places[j] = at(j - 1)
				j -= 1
			}
			places[j] = p
		}
	}
	const sift = (lo: number, root: number, size: number): void => {
		let parent = root
		for (let child = 2 * parent + 1; child < size; child = 2 * parent + 1) {
			if (child + 1 < size && order(at(lo + child), at(lo + child + 1)) < 0) {
				child += 1
			}
			if (order(at(lo + parent), at(lo + child)) >= 0) {
				return
			}
			swap(lo + parent, lo + child)
			parent = child
		}
	}
	const heapsort = (lo: number, hi: number): void => {
		const size = hi - lo
		for (let root = (size >>> 1) - 1; root >= 0; root -= 1) {
			sift(lo, root, size)
		}
		for (let end = size - 1; end > 0; end -= 1) {
			swap(lo, lo + end)
			sift(lo, 0, end)
		}
	}
	const sorted = (lo: number, end: number, depth: number): void => {
		let from = lo
		let hi = end
		let levels = depth
		while (hi - from > insertionRun) {
			if (levels === 0) {
				heapsort(from, hi)
				return
			}
			levels -= 1
			const mid = from + ((hi - from) >>> 1)
			if (order(at(mid), at(from)) < 0) {
				swap(mid, from)
			}
			if (order(at(hi - 1), at(from)) < 0) {
				swap(hi - 1, from)
			}
			if (order(at(hi - 1), at(mid)) < 0) {
				swap(hi - 1, mid)
			}
			const pivot = at(mid)
			let i = from
			let j = hi - 1
			while (i <= j) {
				while (order(at(i), pivot) < 0) {
					i += 1
				}
				while (order(at(j), pivot) > 0) {
					j -= 1
				}
				if (i <= j) {
					swap(i, j)
					i += 1
					j -= 1
				}
			}
			if (j + 1 - from < hi - i) {
				sorted(from, j + 1, levels)
				from = i
			} else {
				sorted(i, hi, levels)
				hi = j + 1
			}
		}
		insertion(from, hi)
	}
	sorted(0, places.length, 2 * Math.ceil(Math.log2(places.length + 1)))
}
