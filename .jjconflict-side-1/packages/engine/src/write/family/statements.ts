/**
 * A family member relation's rows as the family statements write them (write/family/additions.ts, removals.ts): its
 * row layout (`rowLayout`), the families it is a member of, an owner's end fields, and an INSERT's gate of the rows it
 * places (`candidateGate`).
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	extendNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { StoredRelationName } from "#compiler/core/ids.ts"
import { baseLiteral, type Family, familyOrder } from "#compiler/ir/family.ts"
import {
	type LawField,
	type NativeColumn,
	type RelationInfo,
	type ColumnKey,
	columnKey,
	fieldColumnKey
} from "#compiler/ir/law.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import { lowerLiteral } from "#compiler/lower/conservative/expr/index.ts"
import type { LaidColumn, LaidLayout } from "#compiler/runtime/write/nesting.ts"
import type { Cte, Expr } from "#compiler/sql/ast.ts"
import { cteRef } from "#compiler/sql/build.ts"
import type { NameSupply } from "#compiler/sql/naming.ts"
import { fieldColumns } from "#compiler/write/defined.ts"
import type { WriteContext } from "#compiler/write/insert/statement.ts"
import {
	buildProbe,
	type ObjectRefusal,
	type Probed,
	probeArms,
	type RelationUniques,
	type Requested,
	unnormalized
} from "#compiler/write/insert/unique.ts"
import { type SourcedArm, sourcedRefusalGuard } from "#compiler/write/refusal.ts"

/**
 * A column of a member relation's row layout: its native column, its key, its type, and whether a redraw's update in
 * place sets it (write/family/removals.ts writesOf): every column but the key and a group field, since a move between
 * groups is a delete and an insert, a copy of an owner's count among them, which the redraw draws again.
 */
export interface RowColumn {
	readonly column: NativeColumn
	readonly key: ColumnKey
	readonly type: ScalarType
	readonly settable: boolean
}

/**
 * A member relation's rows as every family statement writes them (runtime/write/fill.ts Row): its key fields, in key order; then
 * every other column the host writes, its caller's, drawn and accumulated fields in its field order, and then,
 * for each family it is a member of, in their order as members (`memberFamilies`), its drawn law columns: a counted
 * index ‹i›, ‹s›, a tree's ‹ps›, and each fold's hidden accumulators, by fold and plane, the before then the after. A
 * generated field is PostgreSQL's, so none is listed.
 */
export interface RowLayout {
	readonly relation: StoredRelationName
	readonly key: NonEmptyReadonlyArray<RowColumn>
	readonly columns: ReadonlyArray<RowColumn>
}

/** Every column of a row layout, its key's first. */
export const layoutColumns = <C>(layout: {
	readonly key: NonEmptyReadonlyArray<C>
	readonly columns: ReadonlyArray<C>
}): NonEmptyReadonlyArray<C> => extendNonEmpty(layout.key, layout.columns)

/** The column of `layout` at `key`, a column the layout holds. */
export const layoutColumn = (layout: RowLayout, key: ColumnKey): RowColumn =>
	defined(
		layoutColumns(layout).find((c) => c.key === key),
		`the column ${key} of ${layout.relation}`
	)

/** A row layout as a binding holds it (`LaidLayout`), each column projected to what binding reads of it. */
export const laidLayout = (layout: LaidLayout): LaidLayout => {
	const laid = (c: LaidColumn): LaidColumn => ({
		key: c.key,
		type: c.type,
		column:
			c.column.kind === "field"
				? { kind: "field", field: { name: c.column.field.name } }
				: { kind: "law", column: c.column.column }
	})
	return {
		relation: layout.relation,
		key: mapNonEmpty(layout.key, laid),
		columns: layout.columns.map(laid)
	}
}

/**
 * The families `relation` is a member of, in their order by what they are (ir/family.ts familyOrder): the sequence that
 * nests its rows first, a relation being a member of at most one, then its counted families by key. The one spelling of
 * a member's families every reader of them goes through, so its layout (`rowLayout`) and every pick among them is the
 * same whatever order the law model states its families in.
 */
export const memberFamilies = (
	relation: string,
	families: ReadonlyArray<Family>
): ReadonlyArray<Family> => families.filter((f) => f.member.name === relation).toSorted(familyOrder)

/**
 * The row layout of `relation` over the law model's `families` (`RowLayout`): its primary key's fields, its other
 * written fields, and each law column its families draw on it, each of the type its family gives it: a counted index
 * and ‹s› the count's, a tree's ‹ps› its start's, a hidden accumulator its plane's end's.
 */
export const rowLayout = (relation: RelationInfo, families: ReadonlyArray<Family>): RowLayout => {
	const mine = memberFamilies(relation.name, families)
	const groups = new Set(mine.flatMap((f) => f.group.map((g) => fieldColumnKey(g.member))))
	const of = (column: NativeColumn, type: ScalarType): RowColumn => {
		const key = columnKey(column)
		return { column, key, type, settable: !groups.has(key) }
	}
	const keyNames = new Set(relation.primary.fields.map((f) => f.name))
	const fields = relation.fields.flatMap((f) =>
		f.writing.kind === "generated" || keyNames.has(f.name)
			? []
			: [of({ kind: "field", field: f }, f.type)]
	)
	const law = mine.flatMap((f): ReadonlyArray<RowColumn> => [
		...(f.shape.kind === "counted" ? [of(f.shape.index, f.count.type)] : []),
		of({ kind: "law", column: f.next }, f.count.type),
		...f.folds.flatMap((fold) =>
			fold.planes.flatMap((plane) =>
				[plane.before, plane.after].flatMap((c) =>
					c.kind === "law" ? [of(c, plane.end.type)] : []
				)
			)
		)
	])
	const keyColumns = mapNonEmpty(relation.primary.fields, (f) => ({
		column: { kind: "field", field: f } as const,
		key: columnKey({ kind: "field", field: f }),
		type: f.type,
		settable: false
	}))
	return Object.freeze({ relation: relation.name, key: keyColumns, columns: [...fields, ...law] })
}

/**
 * One end of a family: a pair of its last axis whose `from` is an accumulated field of the owner, the field, its key and
 * the member's column `to` it is drawn from, the last member's.
 */
export interface FamilyEnd {
	readonly from: NativeColumn
	readonly field: LawField
	readonly key: ColumnKey
	readonly to: NativeColumn
}

/** The ends of `family`, in the order its last axis carries them (`FamilyEnd`). */
export const familyEnds = (family: Family): ReadonlyArray<FamilyEnd> =>
	family.axes.last.flatMap((p) =>
		p.from.kind === "field" && p.from.field.writing.kind === "accumulated"
			? [{ from: p.from, field: p.from.field, key: columnKey(p.from), to: p.to }]
			: []
	)

/**
 * The owner's end fields a family's recount sets beside its count: every accumulated field of the owner its family's
 * last axis carries, a fold's ends among them, each once, in the order the axis carries them.
 */
export const endColumns = (family: Family): ReadonlyArray<LawField> => {
	const out: Array<LawField> = []
	for (const { field } of familyEnds(family)) {
		if (!out.some((f) => f.name === field.name)) {
			out.push(field)
		}
	}
	return out
}

/** The value an end of `family` starts at, an empty group's, in its field's type (ir/family.ts baseLiteral). */
export const endStart = (w: WriteContext, family: Family, end: FamilyEnd, owner: string): Expr =>
	lowerLiteral(
		w.names,
		defined(baseLiteral(family, end.from), `the start of ${owner}'s end ${end.key}`),
		end.field.type
	)

/** A member relation's rows as a CTE of each column of its row layout, key first, in layout order (`RowLayout`). */
export interface LaidRows {
	readonly name: string
	readonly columns: NonEmptyReadonlyArray<string>
}

/**
 * A member relation's INSERT as its gate reads it: its relation, its row layout, its unique objects, what it refuses
 * a conflict at each object as (write/family/additions.ts memberRefusal), and the arms it refuses its rows by beside its
 * probe's, each over rows of its own (write/family/additions.ts joinedArms). It is a plain INSERT of rows no stored row
 * repeats: its probes find every stored repeat and conflict, and its groups are drawn past their stored members (scan.ts
 * GroupState `stored`), so the only row its INSERT can meet is a racer's, committed after the statement's snapshot,
 * whose 23505 names the object and the key the racer took, which its classifier reads (adapter/witness/classify.ts).
 */
interface GatedInsert {
	readonly relation: RelationInfo
	readonly layout: RowLayout
	readonly uniques: RelationUniques
	readonly refusing: ObjectRefusal
	readonly beside: ReadonlyArray<SourcedArm>
}

/**
 * The gate of a member relation's INSERT of `candidates`: the probe (write/insert/unique.ts buildProbe) of the
 * candidates under the statement's snapshot at every unique object, the primary key first (Requested `none`); and the
 * refusal guard that raises the probe's refusal (probeArms) or one of the insert's arms beside it (GatedInsert
 * `beside`), ranked together as one guard's (write/refusal.ts sourcedRefusalGuard), none where it probes nothing and
 * holds no arm beside, built anew for each INSERT it gates (Guarded). As every insert of the insert protocol probes each unique object
 * besides its arbiter, a stated row that meets one, a stored occupant or another candidate, is refused by the object's
 * law, its witness the row's values at the object's fields (witnessFields), never by PostgreSQL's 23505, which names no
 * row. The candidates are drawn on the host and in the statement (a tree's starts, a sequence's indexes), which no host
 * check of a pair within an input reads, so a pair is the statement's at every object. A 23505 or 23P01 the INSERT still
 * raises at a probed object is an occupant its snapshot did not see; one at an object over a drawn law column, which no
 * field names and the scans draw apart, is no stated row's.
 */
export const candidateGate = (
	w: WriteContext,
	supply: NameSupply,
	insert: GatedInsert,
	candidates: LaidRows
): { readonly ctes: ReadonlyArray<Cte>; readonly guards: () => ReadonlyArray<Expr> } => {
	const { relation, layout, uniques } = insert
	const columns = layoutColumns(layout)
	const fields = relation.fields.filter((f) => f.writing.kind !== "generated")
	const inputs = fieldColumns(fields, (f) =>
		defined(
			candidates.columns[
				columns.findIndex((c) => c.column.kind === "field" && c.column.field.name === f.name)
			],
			`the candidate column of ${relation.name}.${f.name}`
		)
	)
	const probed: { readonly requested: Requested; readonly checks: ReadonlyArray<Probed> } = {
		requested: { kind: "none", fields },
		checks: [{ object: uniques.arbiter, pairs: "statement", witness: "every" }, ...uniques.checks]
	}
	const probe = buildProbe(w, supply, {
		relation,
		...probed,
		checks: unnormalized(probed.checks),
		input: candidates.name,
		inputs,
		rows: "rows"
	})
	const arms = [
		...(probe === undefined
			? []
			: probeArms(insert.refusing, probe.checks, probe.ordinal, probe.refusalValue).map(
					(a): SourcedArm => ({ ...a, from: cteRef(probe.refusal) })
				)),
		...insert.beside
	]
	if (!isNonEmpty(arms)) {
		return { ctes: [], guards: () => [] }
	}
	const guarded = sourcedRefusalGuard(supply, w.names.schema, arms)
	return { ctes: [...(probe?.ctes ?? []), guarded.cte], guards: () => [guarded.guard()] }
}
