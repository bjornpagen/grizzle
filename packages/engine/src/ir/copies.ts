/**
 * The copy hops of a schema (`CopyHops`): each family's owner axis that carries copies of a column of an owner a write
 * changes into its members, which the statement that changes the owner writes itself (write/family/copies.ts), decided
 * once from the schema's fill order, a derived fact every write reads.
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { fieldReads } from "#compiler/ir/expr.ts"
import type { Family } from "#compiler/ir/family.ts"
import { familyDrawn, type FillOrder } from "#compiler/ir/fill.ts"
import { columnKey, type NativeColumn, type RelationInfo } from "#compiler/ir/law.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"

/** One copy an owner axis carries: its owner's column, its member's, and the copy's type. */
interface Copy {
	readonly to: NativeColumn
	readonly from: NativeColumn
	readonly type: ScalarType
}

/** One family's owner axis that carries copies into the members of an owner a write changes: the family and its copies. */
export interface CopyHop {
	readonly family: Family
	readonly copies: NonEmptyReadonlyArray<Copy>
}

/** A schema's copy hops (`CopyHop`), by the name of the owner relation whose changes they carry. */
export type CopyHops = ReadonlyMap<string, NonEmptyReadonlyArray<CopyHop>>

/**
 * The copy hops of a schema's fill order: each family, no tree's, whose owner a write changes in place (a mutable
 * owner, or one whose own copies an owner axis rewrites, RelationInfo `inPlace`) and whose owner axis carries copies,
 * each copy typed as the family's fill draws it (ir/fill.ts familyDrawn, its `ownerCopy` column). A tree's copies of its parent's
 * are drawn as its nodes are (analysis/theory/refill.ts), and an owner no write changes never has a copy to rewrite.
 */
export const copyHopsOf = (fill: FillOrder): CopyHops => {
	const out = new Map<string, [CopyHop, ...Array<CopyHop>]>()
	for (const family of fill.families) {
		const owner = family.owner
		if (
			family.shape.kind === "tree" ||
			!(owner.mutable || isNonEmpty(owner.inPlace)) ||
			!isNonEmpty(family.axes.owner)
		) {
			continue
		}
		const drawn = familyDrawn(fill, family.member.name, family)
		const copies = mapNonEmpty(family.axes.owner, (p): Copy => {
			const read = defined(
				drawn.find((c) => c.rule.kind === "ownerCopy" && columnKey(c.rule.to) === columnKey(p.to)),
				`the owner copy ${columnKey(p.from)} of ${family.member.name}, which its fill draws`
			)
			return { to: p.to, from: p.from, type: read.type }
		})
		const hop: CopyHop = { family, copies }
		const known = out.get(owner.name)
		if (known === undefined) {
			out.set(owner.name, [hop])
		} else {
			known.push(hop)
		}
	}
	return out
}

/** The relations a write of `written` changes through copy hops: they, and each member a hop from one of them reaches. */
export const copiedInto = (hops: CopyHops, written: Iterable<string>): ReadonlySet<string> => {
	const out = new Set(written)
	for (const relation of out) {
		for (const hop of hops.get(relation) ?? []) {
			out.add(hop.family.member.name)
		}
	}
	return out
}

/**
 * Whether a write that changes the columns `changed` of `relation` may change `column` there: one of them, or a field
 * PostgreSQL generates from a field it may change. The rows whose value it leaves as it was are no copy write's
 * (write/family/copies.ts copyWrites, its `changed` rows).
 */
export const changesThrough = (
	relation: RelationInfo,
	changed: (column: NativeColumn) => boolean
): ((column: NativeColumn) => boolean) => {
	const fields = new Set(
		relation.fields.flatMap((f) => (changed({ kind: "field", field: f }) ? [f.name] : []))
	)
	for (let grown = true; grown;) {
		grown = false
		for (const f of relation.fields) {
			if (
				!fields.has(f.name) &&
				f.writing.kind === "generated" &&
				fieldReads([f.writing.expr]).some((r) => fields.has(r))
			) {
				fields.add(f.name)
				grown = true
			}
		}
	}
	return (column) => (column.kind === "law" ? changed(column) : fields.has(column.field.name))
}
