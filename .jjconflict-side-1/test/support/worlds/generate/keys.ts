/**
 * The keys a read of a world entry is drawn at: an entry's key as `get` reads it, and a key with one of its fields left
 * out. They stand apart from the reads a role declares (generate/reads.ts), which read the worlds model's step, so the
 * executor's session reads them without importing the model it is checked against.
 */
import { Array as Arr, Option, Record as Rec } from "effect"
import { headingOf } from "#test/support/worlds/generate/entries.ts"
import { classifyEntry } from "#test/support/worlds/model/host.ts"
import { committedEntry, entryKeyed } from "#test/support/worlds/model/session/keys.ts"
import type { BaseSpec, EntrySpec, FieldSpec, HostFact } from "#test/support/worlds/model/types.ts"

/**
 * The key fields of an entry as `get` reads them: a writable entry's target primary key in its head's terms (a whole
 * entry's primary key), the fields its query fixes left out, when grizzle proves it a key of the entry, which for a
 * query entry needs it to determine every variable its filters bind and its entry to be of the class of keys grizzle
 * commits to prove (session/keys.ts committedEntry); otherwise every field of its heading, always a key.
 */
export const entryKey = (base: BaseSpec, spec: EntrySpec): ReadonlyArray<FieldSpec> => {
	const heading = headingOf(base, spec)
	const target = classifyEntry(base, spec)
	if (target.kind !== "writable") {
		return heading
	}
	const byTarget = new Map(
		Arr.map(Rec.toEntries(target.head), ([head, { field }]) => [field, head] as const)
	)
	return Option.match(
		Arr.findFirst(base.relations, (r) => r.name === target.target),
		{
			onNone: () => heading,
			onSome: (relation) => {
				const names = Arr.flatMap(relation.key, (k) => {
					const head = byTarget.get(k)
					return head === undefined ? [] : [head]
				})
				return names.length > 0 &&
					Option.exists(committedEntry(base, spec), (entry) => entryKeyed(entry, names))
					? Arr.filter(heading, (f) => names.includes(f.name))
					: heading
			}
		}
	)
}

/** A key's values with one of its fields, `field`, left out: a get by part of the key. */
export const keyWithout = (key: HostFact, field: string): HostFact =>
	Rec.fromEntries(Arr.filter(Rec.toEntries(key), ([name]) => name !== field))
