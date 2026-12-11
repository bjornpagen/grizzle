/**
 * What test/unit/write/counted-query.test.ts and test/pg/write/counted-query read: qti-pie Timeback's numbered change (grizzle-findings row 74, the repro of lane
 * TIMEBACK-PERF): a key's next change numbered from its stored one inside the statement, its tag set's owner and members
 * keyed by that number, so no host knows them before the write.
 */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic, Num, Type } from "#compiler/public/compute.ts"
import { accumulated, drawn, natural } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import {
	contained,
	counted,
	fin,
	mutable,
	on,
	relation,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import type { AnySchema } from "#compiler/types/schema/schema.ts"

const Key = str.and(str.bytes(64), str.regex("^[a-z0-9]+$", "u"))

/** A key's changes, gapless; its current one is the change no change follows. */
export const Change = relation("Change", { k: Key, seq: natural }, ["k", "seq"])

/** A change's tag set: its count drawn from its members. */
export const Tags = relation("Tags", { k: Key, seq: natural, tags: drawn(natural) }, ["k", "seq"])

/** A tag of a change, counted by Tags.tags. */
export const Tag = relation("Tag", { k: Key, seq: natural, tag: Key }, ["k", "seq", "tag"])

/** A tag of a change that copies its tag set's count, `of`, along the family's owner axis: a settled copy, which every
 * append to the set changes on each of its tags (ir/fill.ts GroupStart `settled`), open with its set where the set is,
 * so the copy may change. */
export const CopyingTag = relation(
	"Tag",
	{ k: Key, seq: natural, tag: Key, of: accumulated(natural, 0n) },
	["k", "seq", "tag"]
)

/** How a case writes the tag set's owner: by the numbering query, or from an array of its call's facts; closed or
 * mutable; and whether its tags copy its count. Its members are always the numbering query's, joined to a relation
 * parameter of tags. */
export interface Owner {
	readonly source: "query" | "array"
	readonly mutability: "closed" | "mutable"
	readonly copies: "none" | "count"
}

/** Every way a case writes the tag set's owner. */
export const ownerGen: Gen<Owner> = (source) => ({
	source: source.draw(element(["query", "array"] as const)),
	mutability: source.draw(element(["closed", "mutable"] as const)),
	copies: source.draw(element(["none", "count"] as const))
})

/** The rules of a case's schema: the tag set's family over `tag`, the unit over a key, and Tags open where the case's
 * owner is mutable. */
const rulesOf = <R>(owner: Owner, family: ReadonlyArray<R>) =>
	owner.mutability === "closed"
		? [...family, unit("Key", { k: Key }, "keyed")]
		: [...family, unit("Key", { k: Key }, "keyed"), mutable(Tags)]

/** The case's schema, named `name`, its write, the next change from the stored one, its tag set, and each of its tags,
 * and its seed, a key's first change stated: its tags copying their set's count where the case's do (`CopyingTag`). */
export const numberedOf = (
	owner: Owner,
	name: string
): {
	readonly schema: AnySchema
	readonly changeSet: () => unknown
	readonly seed: () => unknown
} => {
	const top = 9_223_372_036_854_775_807n
	if (owner.copies === "count") {
		const s = schema(
			name,
			[Change, Tags, CopyingTag],
			rulesOf(owner, [
				counted(on(CopyingTag, "k", "seq"), fin(Tags, "tags")),
				contained(on(CopyingTag, "k", "seq", "of"), on(Tags, "k", "seq", "tags")),
				...(owner.mutability === "mutable" ? [mutable(CopyingTag)] : [])
			])
		)
		const next = query(s).rule((r) => {
			const { seq } = v(Change, "current")
			const k = param("k", Change.fields.k)
			const after = Logic.when(
				Num.within(Num.add(Type.base(seq), 1n), 0n, top),
				(y) => Type.cast(y, natural),
				seq
			)
			return r
				.match(Change, { k, seq })
				.where(r.not(Change, { k, seq: after }))
				.find({ k, seq: after })
		})
		const tags = query(s).rule((r) => {
			const bound = next.bind({ k: param("k", Change.fields.k) })
			const { k, seq } = v(bound, "n")
			const given = r.relation("tags", { tag: CopyingTag.fields.tag })
			const { tag } = v(given, "t")
			return r.match(bound, { k, seq }).match(given, { tag }).find({ k, seq, tag })
		})
		const owned = query(s).rule((r) => {
			const bound = next.bind({ k: param("k", Change.fields.k) })
			const { k, seq } = v(bound, "o")
			return r.match(bound, { k, seq }).find({ k, seq })
		})
		return {
			schema: s,
			seed: () => ChangeSet.empty(s).insert(Change, []),
			changeSet: () => {
				const numbered = ChangeSet.empty(s).insert(Change, next)
				switch (owner.source) {
					case "query":
						return numbered.insert(Tags, owned).insert(CopyingTag, tags)
					case "array":
						return numbered.insert(Tags, []).insert(CopyingTag, tags)
				}
			}
		}
	}
	const s = schema(
		name,
		[Change, Tags, Tag],
		rulesOf(owner, [counted(on(Tag, "k", "seq"), fin(Tags, "tags"))])
	)
	const next = query(s).rule((r) => {
		const { seq } = v(Change, "current")
		const k = param("k", Change.fields.k)
		const after = Logic.when(
			Num.within(Num.add(Type.base(seq), 1n), 0n, top),
			(y) => Type.cast(y, natural),
			seq
		)
		return r
			.match(Change, { k, seq })
			.where(r.not(Change, { k, seq: after }))
			.find({ k, seq: after })
	})
	const tags = query(s).rule((r) => {
		const bound = next.bind({ k: param("k", Change.fields.k) })
		const { k, seq } = v(bound, "n")
		const given = r.relation("tags", { tag: Tag.fields.tag })
		const { tag } = v(given, "t")
		return r.match(bound, { k, seq }).match(given, { tag }).find({ k, seq, tag })
	})
	const owned = query(s).rule((r) => {
		const bound = next.bind({ k: param("k", Change.fields.k) })
		const { k, seq } = v(bound, "o")
		return r.match(bound, { k, seq }).find({ k, seq })
	})
	return {
		schema: s,
		seed: () => ChangeSet.empty(s).insert(Change, []),
		changeSet: () => {
			const numbered = ChangeSet.empty(s).insert(Change, next)
			switch (owner.source) {
				case "query":
					return numbered.insert(Tags, owned).insert(Tag, tags)
				case "array":
					return numbered.insert(Tags, []).insert(Tag, tags)
			}
		}
	}
}
