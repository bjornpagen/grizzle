/**
 * The one Family IR: every family, ordered, counted or a tree, by its owner, its count, its members, its index and the
 * three axes every lemma, fold copy and tree law rides.
 *
 * A family Φ has a member relation F, an owner O with primary key k…, a group g… on F paired with k… in order, a count
 * n (a drawn field of O: a natural for a counted family and a tree, any drawn type for an ordered family, whose index
 * is of its count's type), an index i (a drawn field when ordered, a drawn law column when counted), and ‹s›, each
 * member's successor: the slot after its own where a member follows it, its own slot where none does, at its group's
 * last. Its three axes are foreign keys: owner (member to an owner that holds a member, its count above 0, deferred,
 * its holding reference), predecessor (each member to the one before it, whose successor it is) and last (the owner to
 * its last member, which no member follows). A containment of an axis's shape rides it, its pairs joining the axis's,
 * so a family adds one foreign key per axis whatever its laws, and one more where its owner axis carries copies, which
 * cascades them. Where its edits draw its groups is a fact of its fill (ir/fill.ts GroupStart): from each group's kept
 * count where no member holds a value of its owner that an edit of the family changes, an append then writing its
 * owner's row, its appended members' and the one member it follows, whatever the length of its group; whole, from slot
 * 0, where the family has a settled copy, a copy along its own owner axis of an owner column every edit of a group
 * changes (its count, a last copy or a generated field over one), each stored member of an edited group drawn again
 * and updated in place, at the cost of the group's length.
 */
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { FamilyName } from "#compiler/core/causes.ts"
import type { Identity } from "#compiler/core/identity.ts"
import type { ColumnIdent, LawId } from "#compiler/core/ids.ts"
import {
	combineAll,
	compareBooleans,
	compareStrings,
	type Comparator,
	mapInput
} from "#compiler/core/order.ts"
import type { MonoidName } from "#compiler/core/writings.ts"
import type { ScalarExpr, TypedLiteral } from "#compiler/ir/expr.ts"
import {
	type LawField,
	type NativeColumn,
	type RelationInfo,
	sameNativeColumn,
	type FieldColumn
} from "#compiler/ir/law.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"

/** One family: each owner's members indexed by exactly 0 … n − 1. */
export interface Family {
	readonly id: FamilyName
	/** The family's own law, which names its drawn law columns by its identity (core/identity.ts LawColumnStatement). */
	readonly law: Identity<"law">
	/** O: an ordinary relation of the schema, as its member is. */
	readonly owner: RelationInfo
	/**
	 * n: a drawn field of the owner, of a type grizzle draws (ir/desc.ts isDrawnType): a natural for a counted family and
	 * a tree, whose hidden index and interval are naturals; any drawn type for an ordered family, its index of the same.
	 */
	readonly count: LawField
	readonly member: RelationInfo
	/** g…: each member field with the owner primary-key field it pairs with, in key order. */
	readonly group: NonEmptyReadonlyArray<{ readonly member: LawField; readonly owner: LawField }>
	/** Which facts are its members and what indexes them (MemberShape). */
	readonly shape: MemberShape
	/**
	 * ‹s›, each member's successor: a drawn law column of the count's type holding the slot after the member's where a
	 * member follows it, and the member's own slot at its group's last, which its predecessor axis pairs with each
	 * member's index and its last axis with the owner's last slot.
	 */
	readonly next: ColumnIdent
	/** What each axis carries beyond its key: the formers' pairs and every containment merged into it. */
	readonly axes: { readonly [A in AxisKind]: ReadonlyArray<AxisPair> }
	readonly folds: ReadonlyArray<FamilyFold>
}

/**
 * Which facts are a family's members and what indexes them: an ordered family's every fact, by its drawn index field;
 * a counted family's every fact, by its drawn law column ‹i›, which hides the order; a tree's every row but its roots,
 * whose start is 0, by its drawn `at` field, with the tree's own fields. Deferral, delete plans and folds read the index.
 */
export type MemberShape =
	| { readonly kind: "ordered"; readonly index: FieldColumn }
	| { readonly kind: "counted"; readonly index: LawIndex }
	| TreeMembers

/** A tree's members (MemberShape `tree`): its index, its `at`, and its own fields. */
export type TreeMembers = { readonly kind: "tree"; readonly index: FieldColumn } & TreeShape

/** A counted family's index, its drawn law column ‹i›. */
export type LawIndex = Extract<NativeColumn, { readonly kind: "law" }>

/**
 * A tree's own fields: its root fields r…, which its relation's primary key (r…, start) leads with and each tree's rows
 * share; its drawn `parent`, the parent's start in its own tree; and its drawn interval. Its family's group is r…, then
 * parent, paired with the primary key r…, then start: each root field with itself, the parent with its parent's start.
 */
export interface TreeShape {
	readonly root: NonEmptyReadonlyArray<LawField>
	readonly parent: LawField
	readonly start: LawField
	readonly end: LawField
}

/** A family's three foreign keys: member to owner, member to its predecessor, owner to its last member. */
export type AxisKind = "owner" | "predecessor" | "last"

/**
 * A column an axis carries: `from` on its source row, `to` on its target row. A drawn or accumulated `from` is filled
 * by the host with `to`'s value, which the axis's foreign key proves.
 */
export interface AxisPair {
	readonly from: NativeColumn
	readonly to: NativeColumn
	/** The laws this pair states: a former's, or a merged containment's. */
	readonly laws: NonEmptyReadonlyArray<LawId>
	/** Whose pair it is (PairCarrier). */
	readonly carrier: PairCarrier
}

/**
 * Whose pair an axis carries, decided where the theory carries it (analysis/theory/families.ts): a former's (`former`),
 * the family's or tree's own pair or a fold's, whose `from` its former fills (a slot, a tree's start, a fold's before or
 * end); or a riding containment's copy alone (`copy`), whose accumulated `from` the axis fills with its target's
 * value (laws/model/fillers.ts Filler `carried`). A pair a former and a riding containment both state is the former's.
 */
export type PairCarrier = "former" | "copy"

/** A fold over a family: its monoid, the members it steps over, its step, and its planes. */
export interface FamilyFold {
	/** The fold's own law, which names its hidden accumulators by its identity (core/identity.ts LawColumnStatement). */
	readonly law: Identity<"law">
	readonly monoid: MonoidName
	/** The step side's selection over the member's row, each a conjunct: none steps over every member. */
	readonly where: ReadonlyArray<ScalarExpr>
	readonly step: { readonly kind: "one" } | { readonly kind: "value"; readonly field: LawField }
	readonly planes: NonEmptyReadonlyArray<FoldPlane>
}

/**
 * One plane of a fold: its accumulator before and after a member's step, its end on the owner, its identity, and what
 * its family's predecessor and last axes carry of it (FoldCarrier).
 */
export interface FoldPlane {
	/** A field when the step side names it, else a drawn law column. */
	readonly before: NativeColumn
	/** A field when named, else a drawn law column: either way the host draws it and a CHECK proves it. */
	readonly after: NativeColumn
	readonly end: LawField
	readonly identity: TypedLiteral
	readonly carrier: FoldCarrier
}

/**
 * What a fold plane's axes carry of its running values: the values themselves, its predecessor axis each member's
 * before to its predecessor's after and its last axis the owner's end to its last member's after; or each value's
 * SHA-256 digest, a generated field `Crypto.sha256(row.v)` over it that PostgreSQL stores beside it, where the fold's
 * sides name those digests in the values' places: the axes then pair the digests, so a running text of any length
 * rides a UNIQUE of 32-byte digests, and the values are equal where their digests are, short of a SHA-256 collision.
 * Either way the host fills the values, and the fold's CHECK and its base pins read them.
 */
export type FoldCarrier =
	| { readonly kind: "values" }
	| {
			readonly kind: "digests"
			readonly before: LawField
			readonly after: LawField
			readonly end: LawField
	  }

/** A plane whose axes carry its running values themselves (FoldCarrier `values`). */
export const valuesCarried: FoldCarrier = Object.freeze({ kind: "values" })

/** Whether a family's order is a field, an ordered family's or a tree's, or hidden, a counted family's. */
export const orderOf = (f: { readonly shape: Pick<MemberShape, "kind"> }): "ordered" | "counted" =>
	f.shape.kind === "counted" ? "counted" : "ordered"

/** Whether a family is a sequence, ordered or a tree, whose members a write nests in order under their owner. */
export const isSequence = (f: { readonly shape: Pick<MemberShape, "kind"> }): boolean =>
	orderOf(f) === "ordered"

/** A family as the relations it links read it: its owner, its member and its shape's kind. */
export interface FamilyLink<N extends string = string> {
	readonly owner: { readonly name: string }
	readonly member: { readonly name: N }
	readonly shape: Pick<MemberShape, "kind">
}

/**
 * The relations an insert into `relation` writes rows of: its own, and the members of every sequence (isSequence) its
 * nesting reaches, at any depth, whose rows travel nested in order under their owner's. A counted family's members
 * never travel with their owner: its count's upkeep writes the owner's own row. The one reading of what an insert
 * writes, the write compiler's (write/frontend/compile.ts) and the served writes' an installation records
 * (program/isolation/borrows.ts ServedWrites).
 */
export const insertedBy = <N extends string>(
	families: ReadonlyArray<FamilyLink<N>>,
	relation: N
): ReadonlySet<N> => {
	const written = new Set<N>([relation])
	for (const owner of written) {
		for (const f of families) {
			if (f.owner.name === owner && isSequence(f)) {
				written.add(f.member.name)
			}
		}
	}
	return written
}

/**
 * Families in one order of what they are, a function of the families alone, never of the order a schema or its law
 * model states them in, which moves whenever the statements' canonical order is defined anew: a sequence, ordered or a
 * tree, before a counted family, then by key, owner then count, by code unit, one count counting one family. Among one
 * relation's families as their member (write/family/statements.ts memberFamilies), the first is the sequence that nests
 * its rows, a relation being a member of at most one (analysis/theory/laws.ts families).
 */
export const familyOrder: Comparator<Family> = combineAll([
	mapInput(compareBooleans, (f: Family) => !isSequence(f)),
	mapInput(compareStrings, (f: Family) => f.id.owner),
	mapInput(compareStrings, (f: Family) => f.id.count)
])

/** A family whose members are a tree's (MemberShape `tree`). */
export type TreeFamily = Family & { readonly shape: TreeMembers }

/**
 * Whether a family is the tree of the relation `relation`: its family over itself whose members are a tree's, read
 * back as one (TreeFamily).
 */
export const isTreeOf = (f: Family, relation: string): f is TreeFamily =>
	f.shape.kind === "tree" && f.member.name === relation && f.owner.name === relation

/** Whether `column` is a before or an after of a plane of one of `family`'s folds, a law column when hidden. */
const accumulatorOf = (family: Family, column: NativeColumn): FoldPlane | undefined => {
	for (const fold of family.folds) {
		for (const plane of fold.planes) {
			if (sameNativeColumn(plane.before, column) || sameNativeColumn(plane.after, column)) {
				return plane
			}
		}
	}
	return undefined
}

/**
 * The type of a column of a family's member or owner the family fills: a field's own; ‹s› and ‹i› the count's
 * type, a hidden accumulator its plane's end's; none for a law column the family does not draw.
 */
export const familyColumnType = (family: Family, column: NativeColumn): ScalarType | undefined => {
	if (column.kind === "field") {
		return column.field.type
	}
	if (column.column === family.next) {
		return family.count.type
	}
	if (family.shape.kind === "counted" && family.shape.index.column === column.column) {
		return family.count.type
	}
	return accumulatorOf(family, column)?.end.type
}

/**
 * Whether the host fills a column carried along an axis of `family` as a copy of its target: an accumulated field, or
 * a fold's hidden accumulator. The drawn columns an axis carries (‹s› → i, a tree's interval) are drawn where the row
 * stands, and a caller's column its row supplies.
 */
export const isCopy = (family: Family, column: NativeColumn): boolean =>
	column.kind === "field"
		? column.field.writing.kind === "accumulated"
		: accumulatorOf(family, column) !== undefined

/**
 * The base of a copy carried along an axis of `family`: an accumulated field's start, a hidden before's plane
 * identity; none for a column that is neither.
 */
export const baseLiteral = (family: Family, column: NativeColumn): TypedLiteral | undefined => {
	if (column.kind === "field") {
		return column.field.writing.kind === "accumulated" ? column.field.writing.start : undefined
	}
	const plane = accumulatorOf(family, column)
	return plane !== undefined && sameNativeColumn(plane.before, column) ? plane.identity : undefined
}
