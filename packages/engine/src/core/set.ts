import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	mapNonEmpty,
	type NonEmptyReadonlyArray,
	sortNonEmpty
} from "@bjornpagen/grizzle-text/base/nonempty"
import { nominal } from "#compiler/core/brand.ts"
import { type Comparator, compareStrings } from "#compiler/core/order.ts"
import { compareQuoted } from "#compiler/core/text.ts"

declare const setBrand: unique symbol

/**
 * A set: each member once, in canonical order, the order of its members' identities' canonical texts. Only the mints
 * below make one, so a set's order is a function of its members alone, never of the order they were given in. A
 * member's identity is the key its set's members are told apart by; two members of one identity are one member, the
 * first one given. A set is a frozen array, which the canonical encoder writes as one, in that order.
 */
export type CanonicalSet<A> = ReadonlyArray<A> & { readonly [setBrand]: true }

/** A set of at least one member (CanonicalSet). */
export type NonEmptyCanonicalSet<A> = NonEmptyReadonlyArray<A> & { readonly [setBrand]: true }

/** A member with its identity, read once before the members are ordered. */
interface Identified<A, K> {
	readonly member: A
	readonly identity: K
}

/** Texts in the order of their canonical texts, JSON string literals: a name's, a handle's. */
const byQuotedText: Comparator<string> = compareQuoted(compareStrings)

/** Members each with its identity, ordered by them, stably: the first given of one identity first among them. */
const ordered = <A, K>(
	members: ReadonlyArray<A>,
	identity: (member: A) => K,
	order: Comparator<K>
): ReadonlyArray<Identified<A, K>> =>
	members
		.map((member): Identified<A, K> => ({ member, identity: identity(member) }))
		.toSorted((x, y) => order(x.identity, y.identity))

/**
 * The first member of each identity of members ordered by their identities: each member kept where the one before it
 * is of another identity, in one pass that makes no list but the members kept.
 */
const firstOfEach = <A, K>(
	sorted: ReadonlyArray<Identified<A, K>>,
	order: Comparator<K>
): ReadonlyArray<A> => {
	const kept: Array<A> = []
	let before: Identified<A, K> | undefined = undefined
	for (const m of sorted) {
		if (before === undefined || order(before.identity, m.identity) !== 0) {
			kept.push(m.member)
		}
		before = m
	}
	return kept
}

const mintSet = <A>(members: ReadonlyArray<A>): CanonicalSet<A> =>
	nominal<ReadonlyArray<A>, CanonicalSet<A>>()(Object.freeze(members))

/** The set of `members` under `identity`, in `order`. */
const setOf = <A, K>(
	members: ReadonlyArray<A>,
	identity: (member: A) => K,
	order: Comparator<K>
): CanonicalSet<A> => mintSet(firstOfEach(ordered(members, identity, order), order))

/** The set of `members` under `identity`, in `order`, at least one member, as at least one was given. */
const nonEmptySetOf = <A, K>(
	members: NonEmptyReadonlyArray<A>,
	identity: (member: A) => K,
	order: Comparator<K>
): NonEmptyCanonicalSet<A> => {
	const [first, ...rest] = sortNonEmpty(
		mapNonEmpty(members, (member): Identified<A, K> => ({ member, identity: identity(member) })),
		(x, y) => order(x.identity, y.identity)
	)
	const kept: NonEmptyReadonlyArray<A> = [
		first.member,
		...firstOfEach([first, ...rest], order).slice(1)
	]
	return nominal<NonEmptyReadonlyArray<A>, NonEmptyCanonicalSet<A>>()(Object.freeze(kept))
}

/** A set of names or handles, each its own identity. */
export const nameSet = <N extends string>(names: ReadonlyArray<N>): CanonicalSet<N> =>
	setOf(names, (name): string => name, byQuotedText)

/** A set of at least one name or handle (nameSet). */
export const nonEmptyNameSet = <N extends string>(
	names: NonEmptyReadonlyArray<N>
): NonEmptyCanonicalSet<N> => nonEmptySetOf(names, (name): string => name, byQuotedText)

/**
 * Each of `names` by its place among them in the order of their canonical texts (nameSet), by the list: made where a
 * set first reads the list and read after, so a roster's handles, which its Roster holds in one frozen list, are
 * placed once for every closed relation keyed by it.
 */
const placesOf = new WeakMap<ReadonlyArray<string>, ReadonlyMap<string, number>>()

const places = (names: ReadonlyArray<string>): ReadonlyMap<string, number> =>
	placesOf.getOrInsertComputed(
		names,
		() => new Map(nameSet(names).map((name, at) => [name, at] as const))
	)

/**
 * Members' positions in the order of their places in one list, `placeOf` each member's, below `size`, from `order`,
 * the positions as the pass before left them: a counting sort's pass, each place's count of members, then each member
 * after every member of an earlier place and every one `order` puts before it of its own, so the pass is stable and
 * compares no two members.
 */
const byPlace = (
	order: Int32Array,
	placeOf: (member: number) => number,
	size: number
): Int32Array => {
	/** Each place's count, then, summed, its first position: one past every member of an earlier place. */
	const starts = new Int32Array(size + 1)
	for (const member of order) {
		const after = placeOf(member) + 1
		starts[after] = (starts[after] ?? 0) + 1
	}
	for (let p = 1; p <= size; p += 1) {
		starts[p] = (starts[p] ?? 0) + (starts[p - 1] ?? 0)
	}
	const next = new Int32Array(order.length)
	for (const member of order) {
		const p = placeOf(member)
		const at = starts[p] ?? 0
		next[at] = member
		starts[p] = at + 1
	}
	return next
}

/**
 * A set of members told apart by a key, one name of each of `among`'s lists in turn, `name(member, at)` its name of the
 * list at `at` (a key field's roster's handles), as a closed relation's rows are by their key's handles: one member of
 * each key, the first given. Two keys' canonical texts, JSON arrays of string literals, are in the order of their
 * names' places among their own lists' names (places), name by name, so the members are put in that order by their
 * places alone, a pass per list from the last, each a counting sort (byPlace) that keeps the order the pass before
 * left (a radix sort): no two members are compared, and each key's members stay in the order given. Whoever builds
 * the members refuses two of one key that differ, as a closed relation refuses two rows of one key and other payloads,
 * and holds each name its own list's, so a name off its list is a defect.
 */
export const tupleKeyedSet = <A>(
	members: ReadonlyArray<A>,
	name: (member: A, at: number) => string,
	among: NonEmptyReadonlyArray<ReadonlyArray<string>>
): CanonicalSet<A> => {
	const placed = mapNonEmpty(among, places)
	const width = placed.length
	/** Each member's places, member m's in the list at `at` at m · width + at. */
	const keys = new Int32Array(members.length * width)
	/** The members' positions in the order given, which the passes put in their keys' order. */
	const given = new Int32Array(members.length)
	for (const [m, member] of members.entries()) {
		given[m] = m
		for (const [at, names] of placed.entries()) {
			keys[m * width + at] = defined(
				names.get(name(member, at)),
				"a key's name is one of its own list's names"
			)
		}
	}
	const order = placed.reduceRight<Int32Array>(
		(sofar, names, at) => byPlace(sofar, (m) => keys[m * width + at] ?? 0, names.size),
		given
	)
	const kept: Array<A> = []
	let before: number | undefined = undefined
	for (const m of order) {
		const previous = before
		if (
			previous === undefined ||
			placed.some((_, at) => keys[previous * width + at] !== keys[m * width + at])
		) {
			kept.push(defined(members[m], "a member at each of its positions"))
		}
		before = m
	}
	return mintSet(kept)
}

declare const nonEmptySetBrand: unique symbol

/** A Set of at least one member: only groupedSets makes one, from the pairs that gave each of its members. */
export type NonEmptyReadonlySet<A> = ReadonlySet<A> & { readonly [nonEmptySetBrand]: true }

/**
 * The members of `pairs` by their keys, compared as a Map compares its keys: each key given, to the set of every member
 * given with it, so at least one, the keys in the order their first pairs come. A key given twice holds both members,
 * where a Map built from the pairs would hold only the last.
 */
export const groupedSets = <K, V>(
	pairs: Iterable<readonly [K, V]>
): ReadonlyMap<K, NonEmptyReadonlySet<V>> => {
	const groups = new Map<K, Set<V>>()
	for (const [key, member] of pairs) {
		groups.getOrInsertComputed(key, () => new Set()).add(member)
	}
	return nominal<ReadonlyMap<K, ReadonlySet<V>>, ReadonlyMap<K, NonEmptyReadonlySet<V>>>()(groups)
}

/** A nonempty set's members (NonEmptyReadonlySet), in the order they were given: at least one. */
export const membersOf = <A>(set: NonEmptyReadonlySet<A>): NonEmptyReadonlyArray<A> =>
	nominal<ReadonlyArray<A>, NonEmptyReadonlyArray<A>>()([...set])
