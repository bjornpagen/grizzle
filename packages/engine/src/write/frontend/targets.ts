import { type NonEmptyReadonlyArray, isNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import type { LawField, RelationInfo, RangeField } from "#compiler/ir/law.ts"
import type { Via } from "#compiler/write/frontend/compile.ts"
import { isCarried } from "#compiler/write/insert/statement.ts"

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
const primaryOf = (relation: RelationInfo): ReadonlyArray<LawField> => relation.primaryFields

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

/** A relation's primary key: scalar, or holding a range field, which makes the key an exclusion constraint, PRIMARY KEY
 * (<scalars>, <range> WITHOUT OVERLAPS), which no inferred ON CONFLICT arbiter and no ON CONFLICT DO UPDATE accepts: its
 * insert is the named-arbiter insert, and its put is never ON CONFLICT DO UPDATE or MERGE. */
export type PrimaryKeyShape =
	| { readonly kind: "scalar" }
	| { readonly kind: "range"; readonly range: RangeField }

export const primaryKeyShape = (relation: RelationInfo): PrimaryKeyShape => {
	const { range } = relation.keyNames[0]
	return range === undefined ? { kind: "scalar" } : { kind: "range", range }
}
