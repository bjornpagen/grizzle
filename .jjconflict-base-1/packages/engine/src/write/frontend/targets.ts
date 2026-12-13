import { type NonEmptyReadonlyArray, isNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { fieldReads } from "#compiler/ir/expr.ts"
import { generationOf, type LawField, type RelationInfo } from "#compiler/ir/law.ts"
import { readFields } from "#compiler/laws/model/uniques.ts"
import type { Via } from "#compiler/write/frontend/compile.ts"
import { isCarried } from "#compiler/write/insert/statement.ts"
import type { RelationUniques } from "#compiler/write/insert/unique.ts"

/** A relation's fields its facts carry outside its primary key, in heading order (insert/statement.ts isCarried): none
 * for a pure set, whose primary key is every field its facts carry. A generated field is no payload: PostgreSQL writes
 * it from the row's written fields, so no UPDATE assigns it and two facts equal at those are equal at it. Nor is a
 * drawn or accumulated field: grizzle draws it, so a put of an owner leaves its families as they
 * are. A pure set has no payload: its insert is ON CONFLICT DO NOTHING, and its put updates nothing in place and, keyed
 * by scalars alone, displaces nothing (write/put/choose.ts differingOf). */
export type Payload =
	| { readonly kind: "pureSet" }
	| { readonly kind: "keyed"; readonly fields: NonEmptyReadonlyArray<LawField> }

/** The handles of a relation's primary key, as a list of its fields. */
const primaryOf = (relation: RelationInfo): ReadonlyArray<LawField> => relation.primary.fields

export const payloadOf = (relation: RelationInfo): Payload => {
	const fields = relation.heading.filter((f) => !primaryOf(relation).includes(f) && isCarried(f))
	return isNonEmpty(fields) ? { kind: "keyed", fields } : { kind: "pureSet" }
}

/** The fields a put of an owner writes over a stored row, through `entry`: those its facts carry outside its key
 * (`payloadOf`), and through a query entry only its free head fields (schema/entry.ts HeadStanding), the ones the role
 * holds column UPDATE on: a fixed or claim-fixed field holds the entry's value in every row the role sees, so it never
 * differs there. */
export const inPlaceOf = (entry: Via, payload: Payload): ReadonlyArray<LawField> => {
	if (payload.kind === "pureSet") {
		return []
	}
	if (entry.kind === "whole") {
		return payload.fields
	}
	const free = [...entry.entry.head.values()].flatMap((h) => (h.kind === "free" ? [h.field] : []))
	return payload.fields.filter((f) => free.includes(f))
}

/** The fields of the payload `payload`, those an update in place sets, that decide a value of a non-deferrable unique
 * object of the relation outside its primary key, in payload order: each such field the object reads, and each a
 * generated field it reads is computed from (law.ts generationOf, fieldReads), which PostgreSQL computes again from the
 * row the update leaves. An update in place that changed one could move a unique value from one fact to another, or,
 * through a partial index's predicate, move one fact into the index while another of the same compared values still
 * occupies it, which PostgreSQL checks at each row of an UPDATE: two puts swapping two codes raise 23505 although the
 * final state is lawful. A field the update leaves as it stands, a key field or one grizzle draws, accumulates or
 * stamps, moves none. Each is a field a fact carries. The one decision of which fields a put's update may move a unique
 * value at: every put that updates in place reads it (write/put/choose.ts), and a family additions statement never
 * writes such a payload (frontend/compile.ts foldedIn), whose UPDATE of its owners would meet the same check. */
export const movingFields = (
	relation: { readonly uniques: Pick<RelationUniques, "others"> },
	payload: ReadonlyArray<LawField>
): ReadonlyArray<LawField> => {
	const decided = new Set(
		relation.uniques.others.flatMap((u) =>
			readFields(u).flatMap((f) => {
				const generation = generationOf(f)
				return generation === undefined ? [f.name] : fieldReads([generation])
			})
		)
	)
	return payload.filter((f) => decided.has(f.name))
}
