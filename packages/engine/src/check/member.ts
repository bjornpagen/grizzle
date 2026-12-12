import type { MemberRelation } from "#compiler/check/schema.ts"
import { refuseWith } from "#compiler/core/canonical.ts"
import type { MemberWriting } from "#compiler/core/causes.ts"
import type { SourceLoc } from "#compiler/core/loc.ts"
import { memberWrites } from "#compiler/core/writings.ts"
import type { LogicalQuery } from "#compiler/ir/products.ts"
import {
	isExactValue,
	isNumericValue,
	type ScalarType,
	entersColumn,
	typeLabel
} from "#compiler/ir/scalar.ts"

/** What a member's expected heading is of its relation's: the whole of it, or its written fields, the fields grizzle or
 * PostgreSQL writes omitted. */
const expectedHeading = (relation: MemberRelation): "whole" | "written" =>
	relation.heading.some((c) => !memberWrites(c.writing.kind)) ? "written" : "whole"

/**
 * The one way a member column of type `value` is written into a field of another type `field`: an exact value as it is
 * into an exact field of its carrier (exactInteger, exactMoney), and into any other, as a computed numeric into any
 * field, by Type.cast under a guard that proves it fits; a value into or out of a domain by Type.cast; any other
 * value, of another numeric typmod or range width among them, by Type.cast into the field's type.
 */
const writtenOnly = (value: ScalarType, field: ScalarType): MemberWriting => {
	if (isExactValue(value)) {
		return { kind: "exact", carrier: value.carrier }
	}
	if (isNumericValue(value)) {
		return { kind: "computedNumeric" }
	}
	if (value.domain !== undefined || field.domain !== undefined) {
		return { kind: "domain" }
	}
	return { kind: "cast" }
}

/**
 * ChangeSet members described by queries.
 *
 * A member is a set of facts of one ordinary relation. An array member is the query over a relation
 * parameter its input binds, whose shape the codec checks; a query member is checked here. A delete's head is the
 * relation's heading; an insert's and a put's is the fields a member writes, no field PostgreSQL generates or grizzle
 * draws or accumulates, an instant left out or stated (write/frontend/instants.ts). Each head column enters the field it is
 * written into at the field's own type (ir/scalar.ts entersColumn), as a generated field's term and a fold's
 * accumulator do: the same carrier, domain, roster, numeric typmod, range endpoint and width, and vector dimensions,
 * an exact value only into an exact field of its carrier, never a computed numeric, which no field stores, and a closed
 * id's subset within the field's; a
 * text's pattern and byte bound alone are the column's domain's, which PostgreSQL validates where the value is written. Anything else is
 * DescribedHeadingMismatch, located at the member. An attachment on the member's result is a field too,
 * one an Attach node's heading does not list: the checker refuses it where it is attached (checker.ts attach).
 *
 * A literal or parameter the head writes takes the type of its field and is cast to the field's domain where it is
 * written: the checker types the member's own rules against the target relation (checker.ts
 * MemberTarget). The relation is what a member is checked against (check/schema.ts MemberRelation): an ordinary
 * relation's, or a role's writable query entry's, which the write front end resolves by the member's name, refusing a
 * closed or derived relation, which no ChangeSet writes.
 *
 * A query entry's fill carries beside them the fields `filled` names, which the host filled into its slot: a fresh
 * owner's counts and ends it drew, and key generations it computed (check/index.ts DescribedMember `filled`).
 *
 * Refuses a member query whose result is not the relation's heading (DescribedHeadingMismatch).
 */
export const checkMemberHeading = (
	query: LogicalQuery,
	relation: MemberRelation,
	filled: ReadonlySet<string>,
	loc: SourceLoc
): void => {
	const root = query.dag.root
	if (root.kind === "Union" && root.groups.length > 1) {
		refuseWith({
			_tag: "DescribedHeadingMismatch",
			at: loc,
			mismatch: { kind: "headings", relation: relation.name, headings: root.groups.length }
		})
	}
	const delivered = root.heading
	const expected = relation.heading.filter(
		(c) => memberWrites(c.writing.kind) || filled.has(c.name)
	)
	/** An instant a head leaves out is the write's to stamp or to refuse, by its op and its role (write/frontend/
	 * instants.ts stampsOf); one it states is held to the instant's type, which only a stored instant is. */
	const instants = new Set(
		relation.heading.flatMap((c) => (c.writing.kind === "instant" ? [c.name] : []))
	)
	const missing = expected.filter(
		(c) => !instants.has(c.name) && !delivered.some((d) => d.name === c.name)
	)
	const extra = delivered.filter((c) => !expected.some((d) => d.name === c.name))
	if (missing.length > 0 || extra.length > 0) {
		refuseWith({
			_tag: "DescribedHeadingMismatch",
			at: loc,
			mismatch: {
				kind: "fields",
				relation: relation.name,
				expected: expected.map((c) => c.name),
				heading: expectedHeading(relation),
				delivered: delivered.map((c) => c.name)
			}
		})
	}
	for (const c of expected) {
		const d = delivered.find((x) => x.name === c.name)
		if (d !== undefined && !entersColumn(c.type, d.type)) {
			refuseWith({
				_tag: "DescribedHeadingMismatch",
				at: loc,
				mismatch: {
					kind: "type",
					relation: relation.name,
					column: c.name,
					declared: typeLabel(c.type),
					delivered: typeLabel(d.type),
					writing: writtenOnly(d.type, c.type)
				}
			})
		}
	}
}
