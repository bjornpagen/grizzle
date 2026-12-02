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
import { type Family, familyColumnType } from "#compiler/ir/family.ts"
import type { FillOrder } from "#compiler/ir/fill.ts"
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
 * The copy hops of a schema's fill order: each family, no tree's, whose owner is mutable, whose rows a write changes in
 * place, and whose owner axis carries copies, its member then mutable too (laws/model/plan.ts `#ownerCopies`),
 * each copy typed as its member's column (ir/family.ts familyColumnType): an accumulated field or hidden accumulator the
 * fill draws, or a caller's field a containment rides the axis with, which its row states and a change of its owner's
 * rewrites alike. A tree's copies of its parent's are drawn as its nodes are (analysis/theory/refill.ts), and an owner
 * no write changes never has a copy to rewrite.
 */
export const copyHopsOf = (fill: FillOrder): CopyHops => {
	const out = new Map<string, [CopyHop, ...Array<CopyHop>]>()
	for (const family of fill.families) {
		const owner = family.owner
		if (family.shape.kind === "tree" || !owner.mutable || !isNonEmpty(family.axes.owner)) {
			continue
		}
		const copies = mapNonEmpty(family.axes.owner, (p): Copy => ({
			to: p.to,
			from: p.from,
			type: defined(
				familyColumnType(family, p.from),
				`the type of ${columnKey(p.from)}, the copy of ${family.member.name} its owner axis carries`
			)
		}))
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
