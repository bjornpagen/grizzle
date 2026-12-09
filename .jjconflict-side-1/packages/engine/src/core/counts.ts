/**
 * A write's counts: each stored relation it writes, by name, with the facts it added, deleted and put. Both the runtime
 * that counts a write's rows (runtime/write/net.ts) and the wire that carries its outcome (live/codec.ts) build them
 * here, so a counts record has one constructor.
 */
import { compareCodePoints } from "@bjornpagen/grizzle-text/text"

/** The counts of one stored relation a write changed: the facts it added, deleted and put, each net of the others. */
export interface RelationCounts {
	readonly added: bigint
	readonly deleted: bigint
	readonly put: bigint
}

/**
 * The counts of every stored relation a write writes, by its name (core/ids.ts StoredRelationName): the relations the
 * ChangeSet's members write, each query entry's the one relation of its base it writes through, and every relation
 * nested under them, zero counts included. A record whose keys are the written relations, never a list searched by
 * name.
 */
export type WrittenCounts<W extends string> = { readonly [R in W]: RelationCounts }

/**
 * The counts record of `entries`, one per written relation by its name: its own keys in code point order of the names,
 * each a data property, frozen. A name is a stored relation's identifier, read only by the keys its outcome's type
 * states (WrittenCounts).
 */
export const writtenCounts = (
	entries: Iterable<readonly [string, RelationCounts]>
): WrittenCounts<string> =>
	Object.freeze(
		Object.fromEntries(
			[...entries]
				.toSorted(([a], [b]) => compareCodePoints(a, b))
				.map(([relation, c]) => [
					relation,
					Object.freeze({ added: c.added, deleted: c.deleted, put: c.put })
				])
		)
	)
