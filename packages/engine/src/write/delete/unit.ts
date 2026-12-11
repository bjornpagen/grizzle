/**
 * A stratum's deletes of whole units as one statement. A delete of a relation that is a tree, or that owns a family and
 * is no family's member, names units: a tree by its root fields, an owner by its facts. Each unit is the named rows and
 * every row nested under them through the families: each member of a removed row's group, transitively, a tree's node
 * taking its whole tree. A unit goes whole, so no count, index, fold end or tree interval describes a partial group.
 *
 * The statement reads every doomed row first, top-down over the families, each relation's a materialized row keyset of
 * one snapshot, its primary keys with each row's tid (write/family/keyset.ts RowKeyset): a unit root's from its stated
 * rows at its primary key, or a tree's at its root; a member's as one keyed join per family that reaches it, from that
 * family's owner's doomed keys into the member's rows at their group, then, for a tree's relation, into the whole tree
 * of each node reached at its root, the joins one UNION:
 *
 *   WITH "r1"("c1") AS (<the stated rows>),
 *   "r2"("c2") AS MATERIALIZED (SELECT DISTINCT "r4"."id" FROM "r1" AS "r3" JOIN "s"."doc" AS "r4"
 *                               ON "r4"."id" = "r3"."c1"),
 *   "r5"("c3", "c4") AS MATERIALIZED (SELECT DISTINCT "r7"."doc", "r7"."name" FROM "r2" AS "r6"
 *                                     JOIN "s"."tag" AS "r7" ON "r7"."doc" = "r6"."c2"),
 *
 * so no read of a stored table is a condition over every row of it, which PostgreSQL plans as a sequential scan, a
 * member of two families included: an OR of an EXISTS per family can drive no index. Every other read of a stored
 * table, of the kept rows and of the groups and trees they are judged by, is a keyed read too, at a key, a group or a
 * root the statement binds.
 *
 * It then reads which of them the stratum keeps, and deletes each relation's doomed rows it does not keep, its removed
 * rows, each at its tid, each DELETE a data-modifying CTE returning the facts it removed:
 *
 *   "r8" AS (DELETE FROM "s"."tag" AS "r9" USING <tag's removed rows> AS "k" WHERE "r9"."ctid" = "k".<tid> RETURNING ...),
 *   "r10" AS (DELETE FROM "s"."doc" AS "r11" USING <doc's removed rows> AS "k" WHERE "r11"."ctid" = "k".<tid> ...)
 *   SELECT <each deletion's facts behind its tag>
 *
 * A DELETE meets each row it removes in one heap fetch, by a TID scan, and reads no index over the row's key: PostgreSQL
 * estimates a key's rows and those of a shallower index binding only a prefix of it alike, at a row, and may take the
 * shallower one, filtering the rest of the key over every row of that prefix (edullm's node delete through (package,
 * path, element_children), every node of a document read once for each node it deletes). The tid is sound: every CTE of
 * the statement reads its one snapshot, and the call holds the unit's exclusive borrow from before its first statement
 * until it commits (docs/schema.md "Units"), so no other transaction changes the unit's rows after that snapshot and the
 * version each tid names is the one the DELETE meets.
 *
 * A doomed row is kept, its row never written, where the stratum adds it again unchanged and what it references stays:
 * - it is equal to a row the stratum adds of its relation at every column the addition states (`AddedRows`): a nested
 *   write's rows at every column its walk draws, hidden counts, indexes and accumulators among them; an insert's facts at
 *   every field they carry, an owner's counts and ends among them;
 * - every owner of it in the unit is kept, and for a member of a counted family, its group is the stratum's whole: every
 *   stored member of it is added again, and every added member of it is stored, so its hidden slots are one valid
 *   placement of the same set; and no doomed row of its group is removed, since an insert again appends after a group's
 *   greatest kept slot and would leave a removed member's slot empty;
 * - for a sequence's member, every member before it in its group is kept, and for a tree's node, every node on its path
 *   from its root and every node before one of those among its siblings, since the predecessor and owner axes are
 *   immediate between this statement and the inserts after it.
 * The kept rows are the one fixpoint of every rule that applies to their relation, the most doomed rows each rule
 * holds of together: a row one rule removes takes the rows another ties to it, a counted group's, a sequence's or a
 * tree's, and those theirs, across the crossing the rules make (`wholeAcross`). The stratum's inserts then meet each
 * kept row as an exact repeat, which writes nothing, so a unit added again identically is never written, and a changed
 * one is written only from its first changed row on.
 *
 * Each rule is one set computation over the relation's rows, linear in them, never a read per row of its group, its
 * earlier members, its path or its siblings: the stored rows added again unchanged are found from the added rows, at
 * their keys; a group a kept row cannot be in, of an owner removed, a stored member changed or an added member stored
 * nowhere, is a keyset of owner keys whose members a keyed hop reaches; the base of kept rows, the doomed rows added
 * again outside every such group, and the removed rows are each one GROUP BY over keysets (write/family/keyset.ts
 * keysetWhere); and a sequence's or a tree's prefix is a window over the rows of the groups or trees concerned, each
 * flagged where it is in the base (`orderedKept`, `treeKept`). Each rule's own pass is its fixpoint, so a relation one
 * rule applies to is kept by that pass alone; where several apply, one recursive read walks from their passes what each
 * breaks of the others, visiting each broken group and row once (`wholeAcross`). A relation the stratum adds nothing of
 * keeps nothing.
 *
 * Every SELECT reads the snapshot the statement starts from, so a removed owner still finds its members, and PostgreSQL
 * checks every immediate foreign key at the statement's end, when no member of a removed group remains. The stratum's
 * schedule runs it before every other statement of its stratum (write/frontend/schedule.ts), so it reads the state
 * before the stratum, as every member does, and an insert of the stratum at a removed key meets no stored row there.
 * The outcome nets its removals against the stratum's additions by fact (runtime/write/net.ts), so the counts are the
 * difference of the two states.
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { factEq, factFieldEq, typedEq } from "#compiler/ir/compare.ts"
import { type Family, isSequence, type TreeMembers } from "#compiler/ir/family.ts"
import {
	type LawField,
	type RelationInfo,
	type ColumnKey,
	fieldColumnKey
} from "#compiler/ir/law.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import type { StratumAt } from "#compiler/ir/stratum.ts"
import type { Cte, Expr, JoinStep, Select } from "#compiler/sql/ast.ts"
import {
	and,
	asc,
	binary,
	call,
	col,
	core,
	cte,
	cteRefAs,
	derived,
	eq,
	le,
	lit,
	not,
	notExists,
	operandSelect,
	operandUnionAll,
	provedCore,
	select,
	setOperation,
	simpleSelect,
	target,
	targetAs,
	types,
	windowOf
} from "#compiler/sql/build.ts"
import { internal, namedBody, namedQuery } from "#compiler/sql/naming.ts"
import { writtenSublink } from "#compiler/sql/written.ts"
import { fieldColumns } from "#compiler/write/defined.ts"
import { nestedRowsCte } from "#compiler/write/family/additions.ts"
import {
	type Access,
	atKeyset,
	keysetHolds,
	type Flagged,
	flaggedRows,
	flaggedRowsAt,
	type Hop,
	type KeyArm,
	type Keyset,
	keysetColumn,
	keysetOf,
	keysetWhere,
	type RowArm,
	type RowKeyset,
	reachedRows,
	rowAt,
	rowKeysetOf,
	rowOf,
	rowsAmong,
	rowsWhere,
	statedKey,
	storedKey,
	lawTable
} from "#compiler/write/family/keyset.ts"
import type { Shaped } from "#compiler/write/family/scan.ts"
import type { RowLayout } from "#compiler/write/family/statements.ts"
import {
	columnAt,
	deletedResult,
	type FamilyReturning,
	type FamilyWriteSql,
	type FilledSlots,
	slotReader,
	taggedRows
} from "#compiler/write/family/written.ts"
import type { MemberSlot } from "#compiler/write/frontend/compile.ts"
import { type FamilySource, familyInput, readInput } from "#compiler/write/insert/input.ts"
import {
	keyFirst,
	beginStatement,
	returnedColumn,
	type WriteContext
} from "#compiler/write/insert/statement.ts"
import { installed } from "#compiler/write/probe.ts"
import {
	actionReach,
	heldAt,
	type Law,
	lawReach,
	type Reach,
	type Restricting,
	storedDelete
} from "#compiler/write/stored.ts"

/**
 * How a unit delete's rows name its root relation's rows: a tree's by its root fields (`tree`, its family, whose shape
 * its relation's primary key leads with), an owner's by its facts, every field they state, its primary key among them.
 */
export type UnitMatch =
	| { readonly kind: "tree"; readonly tree: Family; readonly shape: TreeMembers }
	| { readonly kind: "facts"; readonly fields: NonEmptyReadonlyArray<LawField> }

/**
 * A relation below a unit's root: its rows go where they are members of a removed row of the owner of one of
 * `families`, each family's owner above it in the unit; a tree's relation (`tree`, its own tree, `UnitTree`) with the
 * whole tree of each such node.
 */
export interface UnitBelow {
	readonly relation: RelationInfo
	readonly families: NonEmptyReadonlyArray<Family>
	readonly tree: UnitTree
}

/** Whether a unit's relation is a tree's, its own tree by the shape its nodes are drawn by (`TreeOf`), or of none. */
export type UnitTree = { readonly kind: "tree"; readonly tree: TreeOf } | { readonly kind: "none" }

/** A delete of one relation's units in a stratum: its rows by `match` from `source`. The relations below every unit
 * root of a stratum are its unit removal's, judged together. */
export interface UnitDelete {
	readonly relation: RelationInfo
	readonly match: UnitMatch
	readonly source: FamilySource
	/** What its root's rows are held to, its entry and its claims (write/stored.ts): it deletes only the units whose
	 * roots they hold, each with every row below it, which its role holds whole (write/frontend/compile.ts). */
	readonly restricting: Restricting
}

/**
 * Rows the stratum adds of a unit's relation, which a doomed row equal to one of them at every column it states is kept
 * as (see the header): a member slot's facts at every field of its heading, or the rows a nested write's walk fills
 * (runtime/write/nesting.ts sentLayout) at every column of the layout it sends.
 */
export type AddedRows =
	| { readonly kind: "slot"; readonly slot: MemberSlot }
	| {
			readonly kind: "nestedRows"
			readonly stratum: StratumAt
			readonly layout: RowLayout
	  }

/** The fields a unit delete's rows state: a tree's root fields, or an owner's compared fields. */
const matchFields = (match: UnitMatch): NonEmptyReadonlyArray<LawField> =>
	match.kind === "tree" ? match.shape.root : match.fields

/** A relation's doomed rows, and the doomed rows the stratum removes, those it does not keep: each a row keyset, its
 * primary keys with each row's tid, which the relation's DELETE meets each removed row at. */
interface Doomed {
	readonly doomed: RowKeyset
	readonly removed: RowKeyset
}

/** One source of the rows the stratum adds of a relation, read: its CTE and each column it states, by its key, with the
 * stored column and type it is compared at. */
interface AddedRead {
	readonly shape: Shaped
	readonly columns: NonEmptyReadonlyArray<{
		readonly key: ColumnKey
		readonly column: string
		readonly type: ScalarType
	}>
}

/** A tree's prefix the kept rows of its relation need unchanged: its family and the shape its nodes are drawn by. */
export interface TreeOf {
	readonly tree: Family
	readonly shape: TreeMembers
}

/**
 * The prefix rule a relation's kept rows hold (see the header), where one applies: a tree's relation's, its own tree
 * (`treeKept`), or a sequence's member's, its ordered family at its index field (`orderedKept`), a relation being a
 * member of at most one sequence.
 */
type Prefix =
	| { readonly kind: "tree"; readonly tree: TreeOf }
	| { readonly kind: "ordered"; readonly family: Family; readonly index: LawField }

/** The prefix rule a relation's kept rows hold (`Prefix`), or none where none applies. */
type PrefixRule = Prefix | { readonly kind: "none" }

/** The statement of a stratum's unit deletes (see the header): `added` gives each relation's rows the stratum adds, a
 * member slot `filled` holds read through its query entry's fill (write/family/written.ts slotReader). */
export const unitSql = (
	w: WriteContext,
	units: NonEmptyReadonlyArray<UnitDelete>,
	below: ReadonlyArray<UnitBelow>,
	added: (relation: RelationInfo) => ReadonlyArray<AddedRows>,
	filled: FilledSlots
): FamilyWriteSql => {
	const params = beginStatement(w)
	const ctes: Array<Cte> = []
	/** The law a statement reaches a relation of the units by: a root's, or a relation below one. */
	const lawOf = (relation: RelationInfo): Law => {
		const root = units.find((u) => u.relation.name === relation.name)
		return root === undefined
			? {
					kind: "below",
					below: defined(
						below.find((b) => b.relation.name === relation.name),
						`${relation.name}, a relation of the units`
					)
				}
			: { kind: "unit", unit: root }
	}
	const slots = slotReader(w, ctes, filled)
	const doomed = new Map<string, Doomed>()
	const stored = (alias: string, relation: RelationInfo, field: LawField): Expr =>
		col(alias, w.names.column(relation.name, field.name))
	/** The keyset of `arms` at `access`, materialized: each is one read of the snapshot the statement starts from. */
	const keysetFrom = (access: Access, arms: NonEmptyReadonlyArray<KeyArm>): Keyset =>
		keysetOf(w, ctes, access, arms, "MATERIALIZED")
	/** The row keyset of `arms`, stored rows of `relation`, materialized: each is one read of the snapshot the statement
	 * starts from, so each row's tid is the version the statement's DELETE meets. */
	const rowsFrom = (relation: RelationInfo, arms: NonEmptyReadonlyArray<RowArm>): RowKeyset =>
		rowKeysetOf(w, ctes, relation, arms, "MATERIALIZED")
	/** Each relation's added rows, read once. */
	const reads = new Map<string, ReadonlyArray<AddedRead>>()
	const addedReads = (relation: RelationInfo): ReadonlyArray<AddedRead> => {
		const known = reads.get(relation.name)
		if (known !== undefined) {
			return known
		}
		const read = added(relation).flatMap((rows): ReadonlyArray<AddedRead> => {
			if (rows.kind === "slot") {
				const shape = slots(relation.name, rows.slot)
				const columns = rows.slot.heading.map((c) => ({
					key: fieldColumnKey(c),
					column: w.names.column(relation.name, c.name),
					type: c.type
				}))
				return isNonEmpty(columns) ? [{ shape, columns }] : []
			}
			const shape = nestedRowsCte(w, ctes, relation, rows)
			const columns = [...rows.layout.key, ...rows.layout.columns].map((c) => ({
				key: c.key,
				column: installed(w, relation.name, c.column),
				type: c.type
			}))
			return isNonEmpty(columns) ? [{ shape, columns }] : []
		})
		reads.set(relation.name, read)
		return read
	}
	/** The stored row of `relation` under alias `m` at the key of the added row of `read` under alias `n`. */
	const atAdded = (relation: RelationInfo, read: AddedRead, n: string, m: string): Hop => ({
		kind: "key",
		relation,
		alias: m,
		at: (f) => col(n, columnAt(read.shape, fieldColumnKey(f)))
	})
	/** Whether the stored row under alias `m` equals the added row of `read` under alias `n` at every column the read states
	 * beside the key, which the hop to it binds. */
	const sameAsAdded = (
		relation: RelationInfo,
		read: AddedRead,
		n: string,
		m: string
	): ReadonlyArray<Expr> => {
		const key = new Set(relation.primary.fields.map((f) => fieldColumnKey(f)))
		return read.columns
			.filter((c) => !key.has(c.key))
			.map((c) =>
				factFieldEq(c.type, col(m, c.column), col(n, columnAt(read.shape, c.key)), w.names)
			)
	}
	/** `relation`'s stored rows the stratum adds again unchanged: each added row's stored row at its key, equal to it at
	 * every column its read states. */
	const againOf = (relation: RelationInfo, adds: NonEmptyReadonlyArray<AddedRead>): RowKeyset =>
		rowsFrom(
			relation,
			mapNonEmpty(adds, (read): RowArm => {
				const n = w.cx.supply.relation(internal(`added row of ${relation.name}`))
				const m = w.cx.supply.relation(internal(`stored again of ${relation.name}`))
				return {
					held: { cte: read.shape.name, alias: n },
					hops: [atAdded(relation, read, n, m)],
					where: sameAsAdded(relation, read, n, m),
					key: storedKey(w, { kind: "key", relation }, m),
					row: rowOf(m)
				}
			})
		)
	/** The member field of `family` that names the owner's primary field `field`. */
	const memberOf = (family: Family, field: LawField): LawField =>
		defined(
			family.group.find((g) => g.owner.name === field.name),
			`the member field of ${family.member.name} naming ${family.owner.name}.${field.name}`
		).member
	/** The owner key each row of `family`'s member under alias `alias` names, its group fields read through `at`. */
	const ownerKeyOf = (family: Family, at: (field: LawField) => Expr): NonEmptyReadonlyArray<Expr> =>
		mapNonEmpty(family.owner.primary.fields, (f) => at(memberOf(family, f)))
	/**
	 * The arm of the groups of `family` the rows of `keys`, rows of its member `relation`, are in, at the owner's key: read
	 * from the keyset's own columns where every member field of the group is a key field the keyset holds (keysetHolds),
	 * as a family whose group leads its member's key has it, with no read of a stored row; otherwise from the stored rows
	 * at its keys. A hop the keyset's own columns answer reads a stored row for a value the statement already holds, and
	 * PostgreSQL, holding no statistics, may reach that row through another index that binds only its group, reading the
	 * whole group for each row (test/pg/write/replace-cost: n / 2 rows a row through each family's predecessor key).
	 */
	const groupArm = (
		relation: RelationInfo,
		family: Family,
		keys: Keyset,
		alias: string
	): KeyArm => {
		if (family.group.every((g) => keysetHolds(keys, g.member))) {
			return {
				held: { cte: keys.name, alias },
				hops: [],
				where: [],
				key: ownerKeyOf(family, (f) => col(alias, keysetColumn(keys, f)))
			}
		}
		const s = w.cx.supply.relation(internal(`grouped row of ${relation.name}`))
		return {
			held: { cte: keys.name, alias },
			hops: [atKeyset(alias, keys, s)],
			where: [],
			key: ownerKeyOf(family, (f) => stored(s, relation, f))
		}
	}
	/** The groups of `family` the rows of `keys`, rows of its member `relation`, are in: a keyset at the owner's key. */
	const groupsOf = (relation: RelationInfo, family: Family, keys: Keyset): Keyset =>
		keysetFrom({ kind: "key", relation: family.owner }, [
			groupArm(
				relation,
				family,
				keys,
				w.cx.supply.relation(internal(`grouped keys of ${relation.name}`))
			)
		])
	/** The arm of the stored members of `family`, rows of `relation`, in each group `groups` holds, at their key. */
	const membersOf = (relation: RelationInfo, family: Family, groups: Keyset): RowArm => {
		const k = w.cx.supply.relation(internal(`member group of ${relation.name}`))
		const m = w.cx.supply.relation(internal(`group member of ${relation.name}`))
		return {
			held: { cte: groups.name, alias: k },
			hops: [{ kind: "group", family, alias: m, at: (g) => col(k, keysetColumn(groups, g.owner)) }],
			where: [],
			key: storedKey(w, { kind: "key", relation }, m),
			row: rowOf(m)
		}
	}
	/**
	 * The groups of `family`, a family whose member is `relation`, none of whose rows the stratum keeps (see the header):
	 * each owner the unit removes; and, for a counted family, each group of a doomed row a stored member of which is not
	 * added again unchanged, and each group an added member of which is stored nowhere unchanged. A keyset at the owner's
	 * key.
	 */
	const excludedGroups = (
		relation: RelationInfo,
		family: Family,
		doomedKeys: Keyset,
		again: Keyset,
		adds: NonEmptyReadonlyArray<AddedRead>
	): Keyset => {
		const owner = doomedOf(doomed, family.owner.name)
		if (isSequence(family)) {
			return owner.removed
		}
		const members = keysetFrom({ kind: "key", relation }, [
			membersOf(relation, family, groupsOf(relation, family, doomedKeys))
		])
		const changed = keysetWhere(w, ctes, { all: [members], none: [again] }, "MATERIALIZED")
		const r = w.cx.supply.relation(internal(`removed owner ${family.owner.name}`))
		return keysetFrom({ kind: "key", relation: family.owner }, [
			{
				held: { cte: owner.removed.name, alias: r },
				hops: [],
				where: [],
				key: mapNonEmpty(owner.removed.columns, (column) => col(r, column))
			},
			groupArm(
				relation,
				family,
				changed,
				w.cx.supply.relation(internal(`changed member of ${relation.name}`))
			),
			...mapNonEmpty(adds, (read): KeyArm => {
				const n = w.cx.supply.relation(internal(`added member of ${relation.name}`))
				const m = w.cx.supply.relation(internal(`stored added of ${relation.name}`))
				return {
					held: { cte: read.shape.name, alias: n },
					hops: [],
					where: [
						notExists(writtenSublink, () =>
							reachedRows(w, atAdded(relation, read, n, m), sameAsAdded(relation, read, n, m))
						)
					],
					key: ownerKeyOf(family, (f) => col(n, columnAt(read.shape, fieldColumnKey(f))))
				}
			})
		])
	}
	/** A row keyset of `relation`'s rows selected by `query`, whose targets are its primary fields in order, then the
	 * row's tid, materialized. */
	const rowsSelected = (
		relation: RelationInfo,
		columns: NonEmptyReadonlyArray<string>,
		row: string,
		query: Select
	): RowKeyset => {
		const name = w.cx.supply.relation(internal(`kept ${relation.name}`))
		ctes.push({ ...cte(name, namedBody(query, [...columns, row])), materialized: "MATERIALIZED" })
		return { name, access: { kind: "key", relation }, columns, row }
	}
	/**
	 * The rows of `flagged`, rows of `relation` each flagged where it is in the stratum's base of rows it would keep, at
	 * which `broken`, a window over them read with their stored rows (`s`), is false: `SELECT <key>, <tid> FROM (SELECT
	 * <key>, s.ctid, <broken> FROM <flagged> AS f JOIN <relation> AS s ON s.ctid = f.<tid>) AS o WHERE NOT o.<broken>`,
	 * each stored row fetched at its tid (keyset.ts flaggedRowsAt).
	 */
	const unbroken = (
		relation: RelationInfo,
		flagged: Flagged,
		broken: (inBase: Expr, s: string) => Expr
	): RowKeyset => {
		const f = w.cx.supply.relation(internal(`flagged row of ${relation.name}`))
		const s = w.cx.supply.relation(internal(`judged row of ${relation.name}`))
		const o = w.cx.supply.relation(internal(`broken row of ${relation.name}`))
		const keys = mapNonEmpty(relation.primary.fields, () =>
			w.cx.supply.column(internal("kept key"))
		)
		const tid = w.cx.supply.column(internal("kept row"))
		const at = w.cx.supply.column(internal("broken"))
		const inner = select(
			provedCore(
				"keyed",
				[
					...mapNonEmpty(storedKey(w, { kind: "key", relation }, s), (e, i) =>
						targetAs(e, defined(keys[i], "a kept key"))
					),
					targetAs(rowOf(s), tid),
					targetAs(broken(col(f, flagged.flag), s), at)
				],
				[flaggedRowsAt(w, flagged, f, s)],
				[]
			)
		)
		return rowsSelected(
			relation,
			mapNonEmpty(keys, () => w.cx.supply.column(internal("kept key"))),
			w.cx.supply.column(internal("kept row")),
			select(
				provedCore(
					"keyed",
					[...keys.map((c) => target(col(o, c))), target(col(o, tid))],
					[derived(inner, o, false)],
					[not(col(o, at))]
				)
			)
		)
	}
	/** `<aggregate>(<value>) OVER (PARTITION BY <partition> ORDER BY <order>)`, its default frame the rows up to the
	 * current one and its peers. */
	const over = (
		aggregate: "bool_or" | "max",
		value: Expr,
		partition: ReadonlyArray<Expr>,
		order: ReadonlyArray<Expr>
	): Expr => ({ ...call(aggregate, [value]), over: windowOf(partition, order.map(asc)) })
	/**
	 * The rows of `base` each member before which in its group of the ordered `family` is in `base` too: a window over
	 * the members of their groups in index order, a member broken where it or one before it is not in `base`.
	 */
	const orderedKept = (
		relation: RelationInfo,
		family: Family,
		index: LawField,
		base: RowKeyset
	): RowKeyset => {
		const touched = rowsFrom(relation, [
			membersOf(relation, family, groupsOf(relation, family, base))
		])
		return unbroken(relation, flaggedRows(w, ctes, touched, base), (inBase, s) =>
			over(
				"bool_or",
				not(inBase),
				family.group.map((g) => stored(s, relation, g.member)),
				[stored(s, relation, index)]
			)
		)
	}
	/**
	 * The nodes of `base`, doomed nodes of the trees `doomedKeys` holds whole, each node on whose path from its root, and
	 * each node before one of those among its siblings, is in `base` too. Two windows over the doomed nodes: a node is
	 * locally broken where it or a sibling before it (by index, then start) is not in `base`; a node is broken where it
	 * lies in the interval [start, end) of a locally broken node, an ancestor or itself, which the running maximum, in
	 * pre-order, of each node's end where it is locally broken and its start elsewhere finds past the node's start. The
	 * root's parent is its own start, 0, as its first child's is, and orders before that child by start, so a changed
	 * first child breaks no root.
	 */
	const treeKept = (
		relation: RelationInfo,
		{ shape }: TreeOf,
		doomedKeys: RowKeyset,
		base: RowKeyset
	): RowKeyset => {
		const index = shape.index.field
		const flagged = flaggedRows(w, ctes, doomedKeys, base)
		const f = w.cx.supply.relation(internal(`flagged node of ${relation.name}`))
		const x = w.cx.supply.relation(internal(`judged node of ${relation.name}`))
		const n = w.cx.supply.relation(internal(`locally broken node of ${relation.name}`))
		const o = w.cx.supply.relation(internal(`broken node of ${relation.name}`))
		const keys = mapNonEmpty(relation.primary.fields, () =>
			w.cx.supply.column(internal("kept key"))
		)
		const roots = mapNonEmpty(shape.root, () => w.cx.supply.column(internal("kept root")))
		const start = w.cx.supply.column(internal("kept start"))
		const end = w.cx.supply.column(internal("kept end"))
		const tid = w.cx.supply.column(internal("kept row"))
		const local = w.cx.supply.column(internal("locally broken"))
		const reach = w.cx.supply.column(internal("broken reach"))
		const inBase = col(f, flagged.flag)
		const rootOf = (alias: string) => shape.root.map((r) => stored(alias, relation, r))
		const locally = select(
			provedCore(
				"keyed",
				[
					...mapNonEmpty(storedKey(w, { kind: "key", relation }, x), (e, i) =>
						targetAs(e, defined(keys[i], "a kept key"))
					),
					...mapNonEmpty(shape.root, (r, i) =>
						targetAs(stored(x, relation, r), defined(roots[i], "a kept root"))
					),
					targetAs(stored(x, relation, shape.start), start),
					targetAs(stored(x, relation, shape.end), end),
					targetAs(rowOf(x), tid),
					targetAs(
						over(
							"bool_or",
							not(inBase),
							[...rootOf(x), stored(x, relation, shape.parent)],
							[stored(x, relation, index), stored(x, relation, shape.start)]
						),
						local
					)
				],
				[flaggedRowsAt(w, flagged, f, x)],
				[]
			)
		)
		const reached = select(
			provedCore(
				"keyed",
				[
					...keys.map((c) => targetAs(col(n, c), c)),
					targetAs(col(n, start), start),
					targetAs(col(n, tid), tid),
					targetAs(
						over(
							"max",
							{
								kind: "case",
								whens: [{ when: col(n, local), result: col(n, end) }],
								else: col(n, start)
							},
							roots.map((c) => col(n, c)),
							[col(n, start)]
						),
						reach
					)
				],
				[derived(locally, n, false)],
				[]
			)
		)
		return rowsSelected(
			relation,
			mapNonEmpty(keys, () => w.cx.supply.column(internal("kept key"))),
			w.cx.supply.column(internal("kept row")),
			select(
				provedCore(
					"keyed",
					[...keys.map((c) => target(col(o, c))), target(col(o, tid))],
					[derived(reached, o, false)],
					[le(col(o, reach), col(o, start))]
				)
			)
		)
	}
	/**
	 * How each row after the row under alias `n` in `prefix`, rows of `relation`, is found at alias `c` by its key: a
	 * sequence's next member, at its index plus one in its group; a tree's node's first child, starting one past its start
	 * under it (T3), and its next sibling, starting at its end beside it (T4). Every row after a row, each member after it
	 * in its group or each node of its subtree and of its later siblings', follows from it by these, transitively.
	 */
	const successors = (
		relation: RelationInfo,
		prefix: Prefix
	): NonEmptyReadonlyArray<(n: string, c: string) => Expr> => {
		/** The field `field` of the row at `c` equals `at` of the row at `n`. */
		const same = (field: LawField, c: string, n: string, at: LawField): Expr =>
			typedEq(field.type, stored(c, relation, field), stored(n, relation, at), w.names)
		/** The field `field` of the row at `c` is one past `at` of the row at `n`. */
		const past = (field: LawField, c: string, n: string, at: LawField): Expr =>
			typedEq(
				field.type,
				stored(c, relation, field),
				binary("+", stored(n, relation, at), lit.int(1, types.bigint)),
				w.names
			)
		if (prefix.kind === "ordered") {
			const { family, index } = prefix
			return [
				(n, c) =>
					and([
						...mapNonEmpty(family.group, (g) => same(g.member, c, n, g.member)),
						past(index, c, n, index)
					])
			]
		}
		const { shape } = prefix.tree
		const inTree = (n: string, c: string) => mapNonEmpty(shape.root, (r) => same(r, c, n, r))
		return [
			(n, c) =>
				and([
					...inTree(n, c),
					same(shape.parent, c, n, shape.start),
					past(shape.start, c, n, shape.start)
				]),
			(n, c) =>
				and([
					...inTree(n, c),
					same(shape.parent, c, n, shape.parent),
					same(shape.start, c, n, shape.end)
				])
		]
	}
	/**
	 * The rows of `kept`, the doomed rows of `relation` each rule that applies to it keeps by its own pass, that every
	 * one of them keeps together (see the header), the one fixpoint of them all: each group of each counted family of it,
	 * `counted`, the stratum's whole or none of it, and, where `prefix` applies, the prefix of each kept row kept. A row
	 * one rule removes takes the rows another ties to it, as far as doomed rows reach: a broken counted group each group
	 * of every other counted family its doomed members are in, and each of them in the prefix; a broken row of the
	 * prefix each row after it, and each counted group it is in. Each rule's own pass is its fixpoint, so where one rule
	 * applies `kept` is the kept set already (its base for a counted family, whose exclusion takes each group whole,
	 * `excludedGroups`; its prefix's pass, `treeKept` or `orderedKept`). Where rules cross, a row one rule removes would
	 * leave another's partial: a counted group a member left by another counted family's exclusion or by its prefix keeps
	 * its other members at their slots, and the stratum's insert of the excluded member again appends it after the
	 * group's greatest kept slot, leaving the excluded member's slot empty, which the family's predecessor key refuses at
	 * commit (CO-PG: qti-pie's crossing shape over mutable owners, a test replaced identically beside a new test placing
	 * one of its assemblies; reinsert's #88, a tree's node excluded by its root's counted group beside a node of its own
	 * group in another tree); and a row after a row a counted group takes stays without its predecessor, which the
	 * prefix's immediate predecessor key refuses at the delete.
	 *
	 * One recursive read over the broken ENTRIES of the rules, each its rule's place, the counted families in order and
	 * then the prefix, and a tid: a counted family's broken group's, its owner's row, and the prefix's broken row's own,
	 * UNION visiting each once. The seed is the groups of the doomed rows `kept` does not hold, each the owner its group
	 * fields name in each counted family; the prefix seeds none, since every row after a row `kept` does not hold is
	 * outside it too, and seeds its own groups. A step fetches a broken entry's row at its tid and reads, by its key, each
	 * entry it breaks: a counted group's doomed members once at the group's key, naming each member's owner in every
	 * other counted family, and each member `kept` holds as the prefix's, whose other groups those owners are; a broken
	 * row of the prefix, each row after it `kept` holds, as the prefix's and as its owner in each counted family: a
	 * sequence's next member, at its index plus one in its group, and a tree's node's first child, starting one past its
	 * start under it (T3), and its next sibling, starting at its end beside it (T4), from which the rest of its subtree
	 * and siblings follow. Each read past the broken entry's own row is named by `kept` or found at a key from it, so it
	 * binds what the doomed rows bind:
	 *
	 *   WITH RECURSIVE "b"("f", "t") AS (
	 *       SELECT <i>, o.ctid FROM <doomed> AS d JOIN <relation> AS r ON r.ctid = d.<tid>
	 *         JOIN <owner i> AS o ON o.<key> = r.<group i> WHERE NOT EXISTS (<kept at d's tid>) UNION ALL …
	 *     UNION SELECT s.f, s.t FROM "b" AS x CROSS JOIN LATERAL (
	 *       SELECT <j>, p.ctid FROM <owner i> AS o JOIN <relation> AS m ON m.<group i> = o.<key>
	 *         JOIN <doomed> AS e ON e.<tid> = m.ctid JOIN <owner j> AS p ON p.<key> = m.<group j>
	 *         WHERE x.f = <i> AND o.ctid = x.t UNION ALL …
	 *       SELECT <prefix>, m.ctid FROM <owner i> AS o JOIN <relation> AS m ON m.<group i> = o.<key>
	 *         JOIN <kept> AS k ON k.<tid> = m.ctid WHERE x.f = <i> AND o.ctid = x.t UNION ALL …
	 *       SELECT <prefix>, c.ctid FROM <relation> AS n JOIN <relation> AS c ON <c after n>
	 *         JOIN <kept> AS k ON k.<tid> = c.ctid WHERE x.f = <prefix> AND n.ctid = x.t UNION ALL …
	 *       SELECT <j>, p.ctid FROM <relation> AS n JOIN <relation> AS c ON <c after n>
	 *         JOIN <kept> AS k ON k.<tid> = c.ctid JOIN <owner j> AS p ON p.<key> = c.<group j>
	 *         WHERE x.f = <prefix> AND n.ctid = x.t UNION ALL …) AS s("f", "t"))
	 *   SELECT k.<key…>, k.<tid> FROM <kept> AS k JOIN <relation> AS r ON r.ctid = k.<tid>
	 *     JOIN <owner i> AS q ON q.<key> = r.<group i> …
	 *     WHERE NOT EXISTS (SELECT 1 FROM "b" AS y WHERE y.f = <i> AND y.t = q.ctid) AND …
	 *       AND NOT EXISTS (SELECT 1 FROM "b" AS y WHERE y.f = <prefix> AND y.t = r.ctid)
	 *
	 * Each group is read once and each doomed member once per group it is in, and each row of the prefix once with the
	 * rows after it, so the closure reads the crossing's rows a bounded number of times however large its groups, where
	 * a walk over the broken rows read each row's whole group again for every row of it (test/pg/write/replace-cost: n²
	 * rows for a group of n). Every stored member's owner stands, by its family's foreign key.
	 */
	const wholeAcross = (
		relation: RelationInfo,
		prefix: PrefixRule,
		counted: ReadonlyArray<Family>,
		doomedKeys: RowKeyset,
		kept: RowKeyset
	): RowKeyset => {
		if (!isNonEmpty(counted) || (prefix.kind === "none" && counted.length === 1)) {
			return kept
		}
		const broken = w.cx.supply.relation(internal(`broken groups of ${relation.name}`))
		const f = w.cx.supply.column(internal("broken family"))
		const t = w.cx.supply.column(internal("broken owner"))
		const tagOf = (i: number): Expr => lit.int(i, types.integer)
		/** The prefix's place among the rules, after every counted family's. */
		const prefixTag = counted.length
		/** The member at `m` in the group of `family` whose owner is at `o`, at the owner's key. */
		const inGroup = (family: Family, m: string, o: string): Expr =>
			and(
				mapNonEmpty(family.group, (g) =>
					typedEq(
						g.member.type,
						stored(o, family.owner, g.owner),
						stored(m, relation, g.member),
						w.names
					)
				)
			)
		const seeds = mapNonEmpty(counted, (family, i) => {
			const d = w.cx.supply.relation(internal(`unkept ${relation.name}`))
			const k = w.cx.supply.relation(internal(`kept ${relation.name}`))
			const r = w.cx.supply.relation(internal(`unkept stored ${relation.name}`))
			const o = w.cx.supply.relation(internal(`unkept owner ${family.owner.name}`))
			return core(
				[targetAs(tagOf(i), f), targetAs(rowOf(o), t)],
				[
					{
						kind: "joins",
						first: cteRefAs(doomedKeys.name, d),
						steps: [
							{
								kind: "on",
								source: lawTable(w, lawOf(relation), r),
								on: eq(rowOf(r), col(d, doomedKeys.row))
							},
							{
								kind: "on",
								source: lawTable(w, { kind: "owner", family: family }, o),
								on: inGroup(family, r, o)
							}
						]
					}
				],
				[
					notExists(writtenSublink, () =>
						simpleSelect(
							[target(lit.int(1, types.integer))],
							[cteRefAs(kept.name, k)],
							[eq(col(k, kept.row), col(d, doomedKeys.row))]
						)
					)
				]
			)
		})
		const x = w.cx.supply.relation(internal(`broken group of ${relation.name}`))
		/** Whether the step's broken entry is rule `tag`'s at the tid of the row under alias `at`. */
		const brokenAt = (tag: number, at: string): Expr =>
			and([eq(col(x, f), tagOf(tag)), eq(rowOf(at), col(x, t))])
		/** The row under alias `m` is one `kept` holds, under alias `k`. */
		const keptAt = (m: string, k: string): Expr => eq(col(k, kept.row), rowOf(m))
		const reaches = counted.flatMap((family, i) =>
			counted.flatMap((other, j) => {
				if (j === i) {
					return []
				}
				const o = w.cx.supply.relation(internal(`broken owner ${family.owner.name}`))
				const m = w.cx.supply.relation(internal(`broken member ${relation.name}`))
				const e = w.cx.supply.relation(internal(`doomed member ${relation.name}`))
				const p = w.cx.supply.relation(internal(`reached owner ${other.owner.name}`))
				return [
					core(
						[targetAs(tagOf(j), f), targetAs(rowOf(p), t)],
						[
							{
								kind: "joins",
								first: lawTable(w, { kind: "owner", family: family }, o),
								steps: [
									{
										kind: "on",
										source: lawTable(w, lawOf(relation), m),
										on: inGroup(family, m, o)
									},
									{
										kind: "on",
										source: cteRefAs(doomedKeys.name, e),
										on: eq(col(e, doomedKeys.row), rowOf(m))
									},
									{
										kind: "on",
										source: lawTable(w, { kind: "owner", family: other }, p),
										on: inGroup(other, m, p)
									}
								]
							}
						],
						[brokenAt(i, o)]
					)
				]
			})
		)
		/**
		 * The arm naming, for each row `after` finds after the step's broken row of the prefix that `kept` holds, an entry it
		 * breaks: the row itself in the prefix, or its group in counted family `family`, at its owner's row, `tag` its rule's
		 * place. The row after is found at its key from the broken row and named by `kept`, so each read binds what the
		 * doomed rows bind.
		 */
		const afterArm = (
			after: (n: string, c: string) => Expr,
			breaks: { readonly kind: "row" } | { readonly kind: "group"; readonly family: Family },
			tag: number
		) => {
			const n = w.cx.supply.relation(internal(`broken row ${relation.name}`))
			const c = w.cx.supply.relation(internal(`row after ${relation.name}`))
			const k = w.cx.supply.relation(internal(`kept after ${relation.name}`))
			/** The row the entry names, the row after's or its owner's, and the join that reaches its owner. */
			const named = ((): { readonly row: Expr; readonly steps: ReadonlyArray<JoinStep> } => {
				switch (breaks.kind) {
					case "row":
						return { row: rowOf(c), steps: [] }
					case "group": {
						const { family } = breaks
						const o = w.cx.supply.relation(internal(`reached owner ${family.owner.name}`))
						return {
							row: rowOf(o),
							steps: [
								{
									kind: "on",
									source: lawTable(w, { kind: "owner", family: family }, o),
									on: inGroup(family, c, o)
								}
							]
						}
					}
				}
			})()
			return core(
				[targetAs(tagOf(tag), f), targetAs(named.row, t)],
				[
					{
						kind: "joins",
						first: lawTable(w, lawOf(relation), n),
						steps: [
							{ kind: "on", source: lawTable(w, lawOf(relation), c), on: after(n, c) },
							{ kind: "on", source: cteRefAs(kept.name, k), on: keptAt(c, k) },
							...named.steps
						]
					}
				],
				[brokenAt(prefixTag, n)]
			)
		}
		const prefixReaches =
			prefix.kind === "none"
				? []
				: [
						...counted.map((family, i) => {
							const o = w.cx.supply.relation(internal(`broken owner ${family.owner.name}`))
							const m = w.cx.supply.relation(internal(`broken member ${relation.name}`))
							const k = w.cx.supply.relation(internal(`kept member ${relation.name}`))
							return core(
								[targetAs(tagOf(prefixTag), f), targetAs(rowOf(m), t)],
								[
									{
										kind: "joins",
										first: lawTable(w, { kind: "owner", family: family }, o),
										steps: [
											{
												kind: "on",
												source: lawTable(w, lawOf(relation), m),
												on: inGroup(family, m, o)
											},
											{ kind: "on", source: cteRefAs(kept.name, k), on: keptAt(m, k) }
										]
									}
								],
								[brokenAt(i, o)]
							)
						}),
						...successors(relation, prefix).flatMap((after) => [
							afterArm(after, { kind: "row" }, prefixTag),
							...counted.map((family, j) => afterArm(after, { kind: "group", family }, j))
						])
					]
		const [r0, ...rs] = [...reaches, ...prefixReaches]
		const s = w.cx.supply.relation(internal(`reached groups of ${relation.name}`))
		const step = core(
			[targetAs(col(s, f), f), targetAs(col(s, t), t)],
			[
				{
					kind: "joins",
					first: cteRefAs(broken, x),
					steps: [
						{
							kind: "on",
							source: derived(
								namedQuery(
									operandSelect(operandUnionAll([defined(r0, "a reach across two rules"), ...rs])),
									[f, t]
								),
								s,
								true
							),
							on: lit.bool(true)
						}
					]
				}
			],
			[]
		)
		const o = w.cx.supply.relation(internal(`whole kept ${relation.name}`))
		const r = w.cx.supply.relation(internal(`whole kept stored ${relation.name}`))
		const owners = mapNonEmpty(counted, (family) => ({
			family,
			alias: w.cx.supply.relation(internal(`whole kept owner ${family.owner.name}`))
		}))
		const name = w.cx.supply.relation(internal(`whole ${relation.name}`))
		const columns = mapNonEmpty(kept.columns, () => w.cx.supply.column(internal("whole key")))
		const row = w.cx.supply.column(internal("whole row"))
		/** No entry of rule `tag` is broken at the tid of the row under alias `at`. */
		const unbrokenAt = (tag: number, at: string): Expr => {
			const y = w.cx.supply.relation(internal(`broken kept ${relation.name}`))
			return notExists(writtenSublink, () =>
				simpleSelect(
					[target(lit.int(1, types.integer))],
					[cteRefAs(broken, y)],
					[eq(col(y, f), tagOf(tag)), eq(col(y, t), rowOf(at))]
				)
			)
		}
		ctes.push({
			...cte(name, {
				...select(
					provedCore(
						"keyed",
						[
							...mapNonEmpty(kept.columns, (c, i) =>
								targetAs(col(o, c), defined(columns[i], "a whole key"))
							),
							targetAs(col(o, kept.row), row)
						],
						[
							{
								kind: "joins",
								first: cteRefAs(kept.name, o),
								steps: [
									{
										kind: "on",
										source: lawTable(w, lawOf(relation), r),
										on: eq(rowOf(r), col(o, kept.row))
									},
									...owners.map(({ family, alias }) => ({
										kind: "on" as const,
										source: lawTable(w, { kind: "owner", family: family }, alias),
										on: inGroup(family, r, alias)
									}))
								]
							}
						],
						[
							...mapNonEmpty(owners, ({ alias }, i) => unbrokenAt(i, alias)),
							...(prefix.kind === "none" ? [] : [unbrokenAt(prefixTag, r)])
						]
					)
				),
				with: {
					kind: "ctes",
					recursive: true,
					ctes: [
						{
							name: broken,
							materialized: "planner",
							query: select(setOperation("UNION", [operandSelect(operandUnionAll(seeds)), step]))
						}
					]
				}
			}),
			materialized: "MATERIALIZED"
		})
		return { name, access: kept.access, columns, row }
	}
	/**
	 * The doomed rows of `relation`, the rows its arms reach (`reached`); and of them the ones the stratum removes, those
	 * it does not keep (see the header), each a materialized row keyset. The kept rows are the one fixpoint of every rule
	 * that applies to `relation`, each from its own pass: the doomed rows added again unchanged outside every excluded
	 * group of a family whose member `relation` is (`excludedGroups`), its base; less, for a tree's relation or an ordered
	 * family's member, those behind a row not so kept (`treeKept`, `orderedKept`), its prefix's pass; less what each rule
	 * breaks of the others across them (`wholeAcross`), none where one rule applies. Each set relation is one GROUP BY
	 * over row keysets and never a join of two (keyset.ts rowsWhere).
	 */
	const doom = (
		relation: RelationInfo,
		tree: UnitTree,
		families: ReadonlyArray<Family>,
		reached: NonEmptyReadonlyArray<RowArm>
	): void => {
		const doomedKeys = rowsFrom(relation, reached)
		const adds = addedReads(relation)
		if (!isNonEmpty(adds)) {
			doomed.set(relation.name, { doomed: doomedKeys, removed: doomedKeys })
			return
		}
		const again = againOf(relation, adds)
		const excluded = families.map((family) =>
			membersOf(relation, family, excludedGroups(relation, family, doomedKeys, again, adds))
		)
		const base = rowsWhere(
			w,
			ctes,
			{
				all: [doomedKeys, again],
				none: isNonEmpty(excluded) ? [rowsFrom(relation, excluded)] : []
			},
			"MATERIALIZED"
		)
		const sequence = families.find(isSequence)
		const index = sequence?.shape.index
		const prefix: PrefixRule =
			tree.kind === "tree"
				? tree
				: sequence !== undefined && index?.kind === "field"
					? { kind: "ordered", family: sequence, index: index.field }
					: { kind: "none" }
		const prefixed = ((): RowKeyset => {
			switch (prefix.kind) {
				case "none":
					return base
				case "tree":
					return treeKept(relation, prefix.tree, doomedKeys, base)
				case "ordered":
					return orderedKept(relation, prefix.family, prefix.index, base)
			}
		})()
		const kept = wholeAcross(
			relation,
			prefix,
			families.filter((f) => f.shape.kind === "counted"),
			doomedKeys,
			prefixed
		)
		doomed.set(relation.name, {
			doomed: doomedKeys,
			removed: rowsWhere(w, ctes, { all: [doomedKeys], none: [kept] }, "MATERIALIZED")
		})
	}
	for (const unit of units) {
		/** The root's rows the delete may reach: those its entry and its claims hold (write/stored.ts). */
		const reach = actionReach(w, unit.relation.name, unit.restricting)
		const fields = matchFields(unit.match)
		const scan = w.cx.supply.relation(internal("unit source scan"))
		const sourceKeys = fieldColumns(fields, () =>
			w.cx.supply.column(internal("unit source column"))
		)
		const read = readInput(
			w,
			familyInput(unit.source),
			{ kind: "input", fields, alias: scan, keys: sourceKeys, into: { as: "compare" } },
			`delete ${unit.relation.name}`
		)
		const source = w.cx.supply.relation(internal("unit source"))
		ctes.push(cte(source, namedBody(read.select, sourceKeys.columns)))
		const s = w.cx.supply.relation(internal("unit source row"))
		const t = w.cx.supply.relation(internal(`doomed ${unit.relation.name}`))
		const at = (f: LawField): Expr => col(s, sourceKeys.of(f))
		const held = { cte: source, alias: s }
		const key = storedKey(w, { kind: "key", relation: unit.relation }, t)
		const match = unit.match
		switch (match.kind) {
			case "tree":
				doom(
					unit.relation,
					{ kind: "tree", tree: match },
					[],
					[
						{
							held,
							hops: [{ kind: "root", relation: unit.relation, tree: match.shape, alias: t, at }],
							where: heldAt(w, reach, t),
							key,
							row: rowOf(t)
						}
					]
				)
				break
			case "facts": {
				/** The rows its facts name, reached at their stated key: the primary key but a place, whose every group a
				 * delete of a place's relation removes whole (write/frontend/instants.ts Removal). */
				const stated = statedKey(unit.relation)
				const rest = match.fields.filter((f) => !stated.includes(f))
				doom(
					unit.relation,
					{ kind: "none" },
					[],
					[
						{
							held,
							hops: [{ kind: "stated", relation: unit.relation, alias: t, at }],
							where: [
								...(isNonEmpty(rest)
									? [
											factEq(
												{
													fields: rest,
													typeOf: (f) => f.type,
													left: (f) => stored(t, unit.relation, f),
													right: at
												},
												w.names
											)
										]
									: []),
								...heldAt(w, reach, t)
							],
							key,
							row: rowOf(t)
						}
					]
				)
				break
			}
		}
	}
	for (const member of below) {
		const tree = member.tree
		const reached = mapNonEmpty(member.families, (family): RowArm => {
			const owner = doomedOf(doomed, family.owner.name).doomed
			const k = w.cx.supply.relation(internal(`doomed owner ${family.owner.name}`))
			const m = w.cx.supply.relation(internal(`doomed member of ${member.relation.name}`))
			return {
				held: { cte: owner.name, alias: k },
				hops: [
					{ kind: "group", family, alias: m, at: (g) => col(k, keysetColumn(owner, g.owner)) }
				],
				where: [],
				key: storedKey(
					w,
					tree.kind === "none"
						? { kind: "key", relation: member.relation }
						: { kind: "root", relation: member.relation, tree: tree.tree.shape },
					m
				),
				row: rowOf(m)
			}
		})
		if (tree.kind === "none") {
			doom(member.relation, tree, member.families, reached)
		} else {
			const roots = keysetFrom(
				{ kind: "root", relation: member.relation, tree: tree.tree.shape },
				reached
			)
			const r = w.cx.supply.relation(internal(`doomed root of ${member.relation.name}`))
			const t = w.cx.supply.relation(internal(`doomed tree of ${member.relation.name}`))
			doom(member.relation, tree, member.families, [
				{
					held: { cte: roots.name, alias: r },
					hops: [atKeyset(r, roots, t)],
					where: [],
					key: storedKey(w, { kind: "key", relation: member.relation }, t),
					row: rowOf(t)
				}
			])
		}
	}
	/** Each relation's rows as the delete reaches them: a root's through its action's reach, held to its entry and its
	 * claims, every relation below a root through the law's, the units' own rows (write/frontend/compile.ts refuses a
	 * relation below a root its role writes through a query entry). */
	const unitReach = (relation: RelationInfo): Reach => {
		const root = units.find((u) => u.relation.name === relation.name)
		return root === undefined
			? lawReach(w, lawOf(relation))
			: actionReach(w, relation.name, root.restricting)
	}
	const returnings = mapNonEmpty(unitRelations(units, below), (relation): FamilyReturning => {
		const found = doomedOf(doomed, relation.name)
		const t = w.cx.supply.relation(internal(`unit delete ${relation.name}`))
		const k = w.cx.supply.relation(internal("unit delete key"))
		const returned = keyFirst(relation).map((field) => ({
			field,
			alias: w.cx.supply.column(internal("unit deleted returned"))
		}))
		const del = w.cx.supply.relation(internal("unit delete"))
		ctes.push(
			cte(
				del,
				storedDelete(w, unitReach(relation), {
					with: { kind: "none" },
					alias: t,
					using: [cteRefAs(found.removed.name, k)],
					where: [rowAt(k, found.removed, t), rowsAmong(w, found.removed, t)],
					returning: returned.map((x) => targetAs(stored(t, relation, x.field), x.alias))
				})
			)
		)
		return {
			cte: del,
			columns: returned.map((x) => returnedColumn(col(del, x.alias), x.field.type, x.alias)),
			relation: relation.name,
			result: deletedResult(relation)
		}
	})
	return taggedRows(w, ctes, returnings, params)
}

/** Every relation a stratum's unit deletes remove rows of: each root, then the relations below them, in order. */
export const unitRelations = (
	units: NonEmptyReadonlyArray<UnitDelete>,
	below: ReadonlyArray<UnitBelow>
): NonEmptyReadonlyArray<RelationInfo> => {
	const [first, ...rest] = units
	return [first.relation, ...rest.map((u) => u.relation), ...below.map((m) => m.relation)]
}

/** The doomed keys a relation above a member pushed, which the unit's order put first. */
const doomedOf = (doomed: ReadonlyMap<string, Doomed>, relation: string): Doomed =>
	defined(
		doomed.get(relation),
		`the doomed keys of ${relation}, an owner above its members in the unit`
	)
