import {
	mapNonEmpty,
	type NonEmptyReadonlyArray,
	sortNonEmpty
} from "@bjornpagen/grizzle-text/base/nonempty"
import { nominal } from "#compiler/core/brand.ts"
import { type Comparator, compareStrings } from "#compiler/core/order.ts"
import { compareQuoted, compareQuotedTuples } from "#compiler/core/text.ts"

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

/** Lists of texts in the order of their canonical texts, JSON arrays of string literals: a closed row's key's. */
const byQuotedTuple: Comparator<ReadonlyArray<string>> = compareQuotedTuples(compareStrings)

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
 * A set of members told apart by a list of names, `key`, its identity, as a closed relation's rows are by their key's
 * handles: one member of each list, the first given. Whoever builds the members refuses two of one key that differ, as
 * a closed relation refuses two rows of one key and other payloads.
 */
export const tupleKeyedSet = <A>(
	members: ReadonlyArray<A>,
	key: (member: A) => ReadonlyArray<string>
): CanonicalSet<A> => setOf(members, key, byQuotedTuple)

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
