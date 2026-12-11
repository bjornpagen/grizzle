/**
 * A stratum's family removals as one statement: every member its edits remove or update in place, each group they
 * touch redrawn from its least changed slot, and every owner whose count or ends they change and no later statement
 * recounts, computed by PostgreSQL from the groups as the statement finds them, so the write reads nothing back to the
 * host and goes in the call's one flight. The stratum's appends follow in its additions (write/family/additions.ts).
 *
 * For each member relation the stratum edits by puts and deletes, its stored rows at their facts' keys are:
 *
 * - removed: a delete's, where it is the deleted fact, equal to it at every field a deletion matches (exact fact
 *   identity, write/delete/exact.ts isDeletedFact), and a put's that names another group in some family of the
 *   relation, which the additions insert again in its new groups: it leaves every family it is a member of, and keeps
 *   every counted family it owns, whose members still name it and whose counts and ends the additions read from them
 *   (write/family/additions.ts appendedOf), and whose members' copies of its columns, the ones its new groups draw and
 *   its counts, the additions' riders refill as they insert it again, whichever statement of the stratum recounted it
 *   while it was absent;
 * - updated in place: any other put's, its caller fields the put's; its families' values are drawn again from its slot
 *   where the put changes a field one of their values reads.
 *
 * Each family draws its touched groups again from their least changed slot `s`, as the host's fill once drew them:
 *
 * - counted: the kept count is the stored count less the group's removals; each slot a removal frees below it takes
 *   the highest kept member at or above it, the freed slots ascending and those members by slot descending, and every
 *   other kept member keeps its slot; `s` is the least freed slot or slot of a changed member, the kept count where the
 *   group has neither, its removals its last slots, and draws no member;
 * - ordered: the kept members from `s`, the least removed or changed slot, take the slots from `s` on in their order,
 *   re-placed, deleted and inserted again, since the family's predecessor axis is immediate.
 *
 * An immutable member relation, on which no role holds UPDATE, has every row the statement writes re-placed, its
 * put-updated rows as its puts are (write/put/choose.ts).
 *
 * The drawn rows are each group's members from `s` at their final slots, each drawn at the group's kept count, its
 * successor the slot after it below that count; the seed is the member at `s − 1`, whose successor the statement sets
 * where the group ends at it (write/family/written.ts seamUpdate), no member drawn at `s`; and the scan
 * (write/family/scan.ts) draws them in slot order. A group whose stratum appends to it, or whose owner the stratum puts
 * or deletes, is recounted by the additions, after the put that writes its owner, or not at all: between the two its
 * owner's count is the stored one, above every kept slot, and its closure and last axis wait for commit. Every other
 * touched group's mutable owner is recounted here: its count the kept count, each end its last member's.
 *
 * The statement deletes the removed and re-placed rows first; every insert and update reads the deletion's count, so
 * PostgreSQL finishes it before any slot it freed is taken again. Immediate foreign keys act at the statement's end. A
 * family with a settled copy (ir/fill.ts GroupStart `whole`) draws every touched group again from slot 0, each copy at
 * the group's kept count, and every update of a row whose columns an owner axis carries writes its members' copies in
 * the same statement (write/family/copies.ts).
 */
import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	appendNonEmpty,
	concatNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { withGenerationInputs } from "#compiler/analysis/theory/fill.ts"
import type { StoredRelationName } from "#compiler/core/ids.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { changedRow, factFieldEq, typedEq, updatedValues } from "#compiler/ir/compare.ts"
import { changesThrough } from "#compiler/ir/copies.ts"
import { fieldReads } from "#compiler/ir/expr.ts"
import { type Family, isSequence } from "#compiler/ir/family.ts"
import type { FillColumn, GroupStart } from "#compiler/ir/fill.ts"
import {
	type ColumnKey,
	columnKey,
	fieldColumnKey,
	familyKey,
	generationOf,
	type LawField,
	type NativeColumn,
	type RelationInfo
} from "#compiler/ir/law.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import {
	type Assignment,
	type Cte,
	type Expr,
	type FromItem,
	type FromSource,
	type Select,
	type SetArm,
	statedAlias,
	type Target,
	type UpdateRegion
} from "#compiler/sql/ast.ts"
import {
	and,
	binary,
	call,
	cast,
	col,
	core,
	countStar,
	cte,
	cteRef,
	cteRefAs,
	derived,
	eq,
	ge,
	grouped,
	join,
	lit,
	lt,
	not,
	exists,
	notExists,
	operandSelect,
	operandUnionAll,
	or,
	provedCore,
	select,
	simpleSelect,
	subquery,
	target,
	targetAs,
	types,
	unionAll
} from "#compiler/sql/build.ts"
import { assignments } from "#compiler/sql/generation.ts"
import { internal, namedQuery } from "#compiler/sql/naming.ts"
import { writtenSublink } from "#compiler/sql/written.ts"
import { isDeletedFact } from "#compiler/write/delete/exact.ts"
import {
	type CopyInto,
	type CopyNode,
	copyFlow,
	copyInto,
	copyOrder,
	copySource,
	type FiredHop,
	feeds,
	firedHops,
	firesInto,
	type OwnerLeft,
	ownerLeft,
	updateWithCopies
} from "#compiler/write/family/copies.ts"
import {
	atKeyset,
	firstByTag,
	firstOfTags,
	type Hop,
	type KeyArm,
	heldAmong,
	keyedAt,
	keysetAmong,
	keysetOf,
	type MergedCell,
	type MergedReplacing,
	type MergedSource,
	mergedSources,
	one,
	reachFrom,
	reachedSource,
	storedAtKeys,
	storedKey,
	lawTable,
	written
} from "#compiler/write/family/keyset.ts"
import {
	type PerGroup,
	type Read as ScanRead,
	readAt,
	type Scanned,
	scanGroup,
	scannedValue,
	sameGroupExprs,
	type Shaped
} from "#compiler/write/family/scan.ts"
import {
	endColumns,
	endStart,
	familyEnds,
	layoutColumn,
	layoutColumns,
	type RowColumn,
	type RowLayout
} from "#compiler/write/family/statements.ts"
import {
	fieldsEq,
	columnAt,
	drawnScan,
	deletedResult,
	type FamilyWriteSql,
	insertedResult,
	keyedSource,
	ownerReadsOf,
	type FamilyReturning,
	rowNumber,
	shapedCte,
	type FilledSlots,
	type SlotReader,
	slotReader,
	recountFields,
	recountedColumns,
	recountUpdate,
	type Seam,
	type SeamRows,
	seamParts,
	seamRows,
	seamSource,
	seamUpdate,
	taggedRows,
	updatedResult,
	updateReturning
} from "#compiler/write/family/written.ts"
import type { MemberSlot } from "#compiler/write/frontend/compile.ts"
import {
	keyFirst,
	beginStatement,
	returnedColumn,
	type WriteContext
} from "#compiler/write/insert/statement.ts"
import { type HeldKey, installed, joinedAtKey, keyedAmong } from "#compiler/write/probe.ts"
import { refusalRank, type SourcedArm, sourcedRefusalGuard } from "#compiler/write/refusal.ts"
import {
	type ActionReach,
	heldAt,
	lawReach,
	outsideOf,
	storedDelete,
	storedInsert,
	storedUpdate
} from "#compiler/write/stored.ts"

/** A member relation a stratum puts or deletes, with what draws its families again. */
export interface EditedMember {
	readonly relation: RelationInfo
	/** Every column its rows are written with (statements.ts rowLayout). */
	readonly layout: RowLayout
	/** Its puts and deletes (`MemberEdits`). */
	readonly edits: MemberEdits
	/** Its families, each with the columns its fill layout draws at the member's position in the family, in fill order,
	 * where its edits draw its groups (ir/fill.ts GroupStart), the member's fields those values read, a put of which draws
	 * the family again from the member's slot, and the ways the stratum's puts of plain relations reach its members
	 * (`RefillWay`), whose groups a refill draws again. */
	readonly families: NonEmptyReadonlyArray<{
		readonly family: Family
		readonly drawn: ReadonlyArray<FillColumn>
		readonly start: GroupStart
		readonly inputs: ReadonlyArray<LawField>
		readonly refills: ReadonlyArray<RefillWay>
	}>
}

/**
 * What a stratum edits of a member, each edit a slot: its puts, its deletes, or both; or neither, `refilled`, a member
 * only the stratum's refills rewrite, whose rows are updated in place (`Replacing`).
 */
export type MemberEdits =
	| { readonly kind: "refilled" }
	| { readonly kind: "puts"; readonly puts: MemberSlot }
	| { readonly kind: "deletes"; readonly deletes: MemberSlot }
	| { readonly kind: "both"; readonly puts: MemberSlot; readonly deletes: MemberSlot }

/** A member only the stratum's refills rewrite (`MemberEdits`). */
export const refilledOnly: MemberEdits = { kind: "refilled" }

/** The fields a member's puts state, its caller's, by column key: none where the stratum puts none of it. */
const putStated = (edits: MemberEdits): ReadonlySet<ColumnKey> => {
	switch (edits.kind) {
		case "refilled":
		case "deletes":
			return new Set()
		case "puts":
		case "both":
			return new Set(edits.puts.input.stated.map((c) => fieldColumnKey(c)))
	}
}

/**
 * A slot of the stratum that leaves a group's recount to its additions: a member relation's inserts, each fact no stored
 * row repeats exactly, and its puts, each fact at no key a row stores in the same groups, which append to the groups
 * their group fields name; or an owner's puts and deletes, whose groups the additions recount after the put or none
 * recounts.
 */
export interface Deferring {
	readonly relation: string
	readonly slot: MemberSlot
	readonly as: "inserts" | "puts" | "owners"
}

/**
 * The member fields a family's drawn values read: its folds' step values and selections, every member column its
 * predecessor and last axes carry, and every field a generated one among them reads (analysis/theory/fill.ts
 * withGenerationInputs): a put that changes one draws the family again from the member's slot.
 */
export const familyInputs = (family: Family, relation: RelationInfo): ReadonlyArray<LawField> => {
	const named = new Set<string>()
	for (const fold of family.folds) {
		if (fold.step.kind === "value") {
			named.add(fold.step.field.name)
		}
		for (const w of fold.where) {
			for (const name of fieldReads([w])) {
				named.add(name)
			}
		}
	}
	for (const pair of [...family.axes.predecessor, ...family.axes.last]) {
		if (pair.to.kind === "field") {
			named.add(pair.to.field.name)
		}
	}
	return withGenerationInputs(relation.fields.filter((f) => named.has(f.name))).filter(
		(f) => f.writing.kind !== "generated"
	)
}

/**
 * One member relation's edit, read: its puts and deletes, its stored rows at their keys, and what the edit does to them,
 * the rows it removes and the rows the stratum updates in place, each one CTE where the stratum can change such rows and
 * none where it cannot, so the statement reads no stored row for, and deletes from no relation by, a change it never
 * makes.
 */
interface Read {
	readonly member: EditedMember
	/** Every stored row the edit removes, with every column it holds: none for a member no put or delete names, which
	 * only refills rewrite. */
	readonly removed: ReadonlyArray<Shaped>
	/** Every stored row a put updates in place or a refill reaches, with every column as the stratum leaves it: none for
	 * a member the stratum only deletes from. */
	readonly updated: ReadonlyArray<Shaped>
}

/** A family's redrawn groups: the touched groups with their kept counts and least changed slots, and its scan. */
interface Redrawn {
	readonly family: Family
	readonly member: EditedMember
	readonly groups: PerGroup & {
		readonly kept: string
		readonly first: string
		/** Whether this statement recounts the group's owner: a mutable owner whose group the stratum neither appends to
		 * nor puts or deletes the owner of. */
		readonly recounted: string
	}
	readonly scan: Scanned
}

/** Every column of a member relation's rows, its key first, by key. */
const layoutKeys = (layout: RowLayout): ReadonlyArray<ColumnKey> =>
	layoutColumns(layout).map((c) => c.key)

/** The primary key of `relation` as the rows of `shaped` at alias `r` hold it, a field's column each. */
const shapedKey = (
	relation: RelationInfo,
	shaped: Shaped,
	r: string
): NonEmptyReadonlyArray<Expr> =>
	mapNonEmpty(relation.primary.fields, (f) => col(r, columnAt(shaped, fieldColumnKey(f))))

/** The primary key of `relation` as the CTE `shaped` holds it, a field and its column each, which a stored row's
 * restriction to the CTE's keys reads (write/probe.ts keyedAmong). */
const shapedHeld = (relation: RelationInfo, shaped: Shaped): NonEmptyReadonlyArray<HeldKey> =>
	mapNonEmpty(relation.primary.fields, (field) => ({
		field,
		column: columnAt(shaped, fieldColumnKey(field))
	}))

/** The arm of the rows of `shaped`, a CTE of stored rows of `relation` keyed by its primary key, at that key: it reads
 * no stored table. A deleted fact is no stored row, and reaches its own by its identity instead (readEdit `deleted`). */
const shapedArm = (w: WriteContext, relation: RelationInfo, shaped: Shaped): KeyArm => {
	const r = w.cx.supply.relation(internal("keyed source"))
	return {
		held: { cte: shaped.name, alias: r },
		hops: [],
		where: [],
		key: shapedKey(relation, shaped, r)
	}
}

/**
 * A column of rows others overlay (`overlaid`): its name and type, and its value at a row an overlay reaches (`R`),
 * which the overlay's rows hold where they do not set it: a value of its type, never a NULL, that no first of the
 * column's values is.
 */
interface OverlaidColumn<R> {
	readonly name: string
	readonly type: TypeRef
	readonly at: (reached: R) => Expr
}

/**
 * Rows that overlay others (`overlaid`): the rows they are read from and which of them overlay, the row each reaches
 * there (`OverlaidColumn`), and each row's value of each of the other's columns it sets, by name, the other's key among
 * them.
 */
interface Overlay<R> {
	readonly from: FromItem
	readonly where: ReadonlyArray<Expr>
	readonly reached: R
	readonly row: ReadonlyMap<string, Expr>
}

/** An updated member's row an overlay of a redraw's rows reaches: its value of each of the member's columns, by key. */
interface UpdatedRow {
	readonly at: (key: ColumnKey) => Expr
}

/**
 * The rows `base.query` selects, its `columns` each of its type and one row at each value of its `key` columns, every
 * row the first of `overlays` holds at its key taking that overlay's value of each column it sets, its own of every
 * other: `base.query` itself where nothing overlays it; else one GROUP BY of the key over the base's rows, a CTE pushed
 * onto `ctes`, and every overlay's, each key the base holds, each key column the value it groups by, which binds what
 * the base's rows' binds, each other column the first of its rows' values by where their tag stands, the overlays that
 * set it in their order and the base after them (keyset.ts firstOfTags), an overlay's rows each column it does not set
 * at the row it reaches (`OverlaidColumn`). PostgreSQL holds no statistics of a CTE and may pair every row of one with
 * every row of another in a join of two (keyset.ts tagged); the GROUP BY reads each row once, by one sort or hash,
 * whatever it estimates.
 */
const overlaid = <R>(
	w: WriteContext,
	ctes: Array<Cte>,
	base: {
		readonly query: Select
		readonly columns: NonEmptyReadonlyArray<OverlaidColumn<R>>
		readonly key: NonEmptyReadonlyArray<string>
	},
	overlays: ReadonlyArray<Overlay<R>>
): Select => {
	if (!isNonEmpty(overlays)) {
		return base.query
	}
	const name = w.cx.supply.relation(internal("overlaid rows"))
	ctes.push(cte(name, base.query))
	const u = w.cx.supply.relation(internal("overlay rows"))
	const values = new Map(
		base.columns.map((c) => [c.name, w.cx.supply.column(internal("overlay value"))] as const)
	)
	const valueOf = (column: string): Expr =>
		col(u, defined(values.get(column), "an overlaid column"))
	const tag = w.cx.supply.column(internal("tag"))
	const own = overlays.length
	/** The arm of the rows of `from` that `where` holds of, each column's value in `row`, tagged `i`. */
	const arm = (
		from: FromItem,
		where: ReadonlyArray<Expr>,
		row: (column: OverlaidColumn<R>) => Expr,
		i: number
	) =>
		core(
			[...base.columns.map((c) => target(row(c))), target(lit.int(i, types.integer))],
			[from],
			where
		)
	const b = w.cx.supply.relation(internal("overlaid row"))
	const key = mapNonEmpty(base.key, valueOf)
	return select({
		...grouped(
			core(
				base.columns.map((c) =>
					targetAs(
						base.key.includes(c.name)
							? valueOf(c.name)
							: cast(
									firstOfTags(
										valueOf(c.name),
										col(u, tag),
										appendNonEmpty(
											overlays.flatMap((o, j) => (o.row.has(c.name) ? [j] : [])),
											own
										)
									),
									c.type
								),
						c.name
					)
				),
				[
					derived(
						namedQuery(
							operandSelect(
								operandUnionAll(
									appendNonEmpty(
										overlays.map((o, j) =>
											arm(
												o.from,
												o.where,
												(column) => o.row.get(column.name) ?? column.at(o.reached),
												j
											)
										),
										arm(cteRefAs(name, b), [], (column) => col(b, column.name), own)
									)
								)
							),
							[...values.values(), tag]
						),
						u,
						false
					)
				],
				[]
			),
			[...key]
		),
		having: [call("bool_or", [eq(col(u, tag), lit.int(own, types.integer))])]
	})
}

/**
 * Where a family statement draws its member relations' rows: its statement's context and CTEs, its slots' facts, and
 * the slots of the stratum that leave a group's recount to its additions (`Deferring`), with their facts.
 */
export interface DrawIn {
	readonly w: WriteContext
	readonly ctes: Array<Cte>
	readonly slots: SlotReader
	readonly deferred: ReadonlyArray<Deferring & { readonly facts: Shaped }>
}

/** Member relations a family statement draws: each one's read (`Read`), its families' redraws (`Redrawn`), and, where
 * the statement merges each relation's writes into one (`Merging`), each member's seams by its relation's name, which
 * its one write sets. */
interface DrawnMembers {
	readonly reads: ReadonlyArray<Read>
	readonly redrawn: ReadonlyArray<Redrawn>
	readonly seams: ReadonlyMap<string, NonEmptyReadonlyArray<Seam>>
}

/** The ways a member relation's refilled families are reached (`RefillWay`). */
const waysOf = (member: EditedMember): ReadonlyArray<RefillWay> =>
	member.families.flatMap((f) => f.refills)

/**
 * Each member's read and its families' redraws, its refills' rows drawn from `rootFacts` (`refilled`), and the seams of
 * its families of mutable owners, each group's at its kept count: set by one UPDATE of the member's relation
 * (`seamUpdate`), or, where the statement is `merging` each relation's writes into one, by that write (`mergedWrite`).
 */
const drawnMembers = (
	at: DrawIn,
	of: ReadonlyArray<EditedMember>,
	rootFacts: ReadonlyMap<string, Shaped>,
	merging: boolean
): DrawnMembers => {
	const { w, ctes } = at
	const read = of.map((member): Read => {
		const edit = readEdit(w, ctes, member, at.slots)
		const ways = waysOf(member)
		return isNonEmpty(ways)
			? { ...edit, updated: [refilled(w, ctes, edit, ways, rootFacts)] }
			: edit
	})
	const seams = new Map<string, NonEmptyReadonlyArray<Seam>>()
	return {
		reads: read,
		redrawn: read.flatMap((r) => {
			const drawn = r.member.families.flatMap((f) =>
				redraw(w, ctes, r, f.family, f.drawn, f.start, f.inputs, at.deferred, rootFacts)
			)
			const memberSeams = drawn.flatMap((d): ReadonlyArray<Seam> =>
				d.family.owner.mutable
					? [
							{
								family: d.family,
								groups: {
									name: d.groups.name,
									group: d.groups.group,
									first: d.groups.first,
									count: d.groups.kept
								},
								where: () => undefined
							}
						]
					: []
			)
			if (isNonEmpty(memberSeams)) {
				if (merging) {
					seams.set(r.member.relation.name, memberSeams)
				} else {
					seamUpdate(w, ctes, memberSeams)
				}
			}
			return drawn
		}),
		seams
	}
}

/**
 * A family statement's riders (FamilyRemovals and FamilyAdditions `riders`), the member relations an edit's refills
 * rewrite, drawn again from the rows the statement writes again of the edit's relation by the edit's family
 * (`rewritten`), each a refill's root, beside the put roots' facts (`facts`): a re-placed row's dependants follow it. The
 * removals' rows are the members they redraw, the additions' the members they append, a stored one a put moves to
 * another group among them, which the removals deleted and no cascade follows.
 */
const ridersDrawn = (
	at: DrawIn,
	riders: ReadonlyArray<EditedMember>,
	facts: ReadonlyMap<string, Shaped>,
	rewritten: (relation: StoredRelationName, family: Family) => Shaped,
	merging: boolean
): DrawnMembers => {
	const editFacts = new Map(facts)
	for (const member of riders) {
		for (const way of waysOf(member)) {
			const root = way.root
			if (root.kind === "edit") {
				editFacts.set(root.relation, rewritten(root.relation, root.family))
			}
		}
	}
	return drawnMembers(at, riders, editFacts, merging)
}

/**
 * The writes of a family statement's drawn members: each member's deletion first, every insert and update after every
 * deletion (`barrierOf`), and the recount of each touched group's mutable owner no later statement recounts; where the
 * statement is `merged` (`mergingOf`), each relation's updates one write, the seams, recounts, redraws and folded puts of
 * the statement's other writes among them (`mergedWrite`), and the copies its owners' writes carry into it: each
 * relation that fires copy hops read as its write leaves it (`mergedLeft`) in its copies' order, after every relation
 * whose copies into it feed the columns its hops carry (copies.ts copyOrder), its copies' changed owners read from that
 * (copies.ts copyInto); then each relation written once, from every copy into it.
 */
const memberWrites = (
	at: DrawIn,
	drawn: DrawnMembers,
	relations: ReadonlyMap<string, RelationInfo>,
	merged: Merged
): ReadonlyArray<FamilyReturning> => {
	const { w, ctes } = at
	/** The deletions every insert and update of the statement waits on. */
	const deletions = drawn.reads.flatMap((read) => deleteOf(w, ctes, read, drawn.redrawn))
	const returnings: Array<FamilyReturning> = [...deletions]
	const barrier = barrierOf(
		w,
		ctes,
		deletions.map((d) => d.cte)
	)
	if (merged.kind === "merged") {
		/** Each relation the statement writes, in its copies' order, with the parts of its write built once. */
		const nodes = merged.merging.order.map((node) => {
			const name = node.relation.name
			const read = drawn.reads.find((r) => r.member.relation.name === name)
			return {
				...node,
				prep: mergedPrep(w, ctes, {
					relation: node.relation,
					edited:
						read === undefined
							? { kind: "unedited" }
							: {
									kind: "edited",
									read,
									own: drawn.redrawn.filter((x) => x.member === read.member)
								},
					seams: [...(drawn.seams.get(name) ?? []), ...(merged.other.seams.get(name) ?? [])],
					recounted: drawn.redrawn.filter(
						(x) => x.family.owner.name === name && x.family.owner.mutable && !isTree(x.family)
					),
					lasts: merged.other.lasts.get(name) ?? [],
					redraws: merged.other.redraws.get(name) ?? [],
					put: merged.other.puts.get(name) ?? { kind: "none" }
				})
			}
		})
		const writes = new Set<string>(nodes.map((n) => n.relation.name))
		for (const name of [
			...merged.other.seams.keys(),
			...merged.other.lasts.keys(),
			...merged.other.redraws.keys(),
			...merged.other.puts.keys()
		]) {
			if (!writes.has(name)) {
				defect(`a merged family statement that writes ${name} apart`)
			}
		}
		/** The copies into each relation the statement reads so far (copies.ts CopyInto), by the relation's name. */
		const copies = new Map<string, Array<CopyInto>>()
		/** Each relation's merged rows (`mergedRows`) over the copies into it known when the statement read them, by the
		 * relation's name: read again only where more copies reach it after. */
		const rows = new Map<
			string,
			{ readonly copies: number; readonly rows: MergedRows | { readonly kind: "noRow" } }
		>()
		const rowsOf = (node: (typeof nodes)[number]): MergedRows | { readonly kind: "noRow" } => {
			const into = copies.get(node.relation.name) ?? []
			const known = rows.get(node.relation.name)
			if (known?.copies === into.length) {
				return known.rows
			}
			const read = mergedRows(w, ctes, node.prep, into)
			rows.set(node.relation.name, { copies: into.length, rows: read })
			return read
		}
		/** The copy hops each relation read as its write leaves it fires, by the relation's name. */
		const left = new Map<string, NonEmptyReadonlyArray<FiredHop>>()
		for (const node of nodes) {
			const fired = node.fired
			if (!isNonEmpty(fired)) {
				continue
			}
			left.set(node.relation.name, fired)
			/** None where its write reaches no row yet, which changes no owner its copies read. */
			const read = rowsOf(node)
			if (read.kind === "noRow") {
				continue
			}
			const leaves = mergedLeft(w, ctes, node.prep, fired, read)
			for (const f of fired) {
				const into = f.hop.family.member
				const before = left.get(into.name)
				if (before !== undefined && feeds(into, before, f.copies)) {
					defect(`a copy into ${into.name} that feeds the copies it fires, read before the copy`)
				}
				copies.getOrInsertComputed(into.name, () => []).push(copyInto(w, ctes, leaves, f))
			}
		}
		for (const node of nodes) {
			const read = rowsOf(node)
			if (read.kind === "rows") {
				appendAll(returnings, mergedWrite(w, ctes, node.prep, read, barrier))
			}
		}
		return returnings
	}
	for (const read of drawn.reads) {
		appendAll(returnings, writesOf(w, ctes, read, drawn.redrawn, barrier))
	}
	const owners = new Map<string, Array<Redrawn>>()
	for (const r of drawn.redrawn) {
		if (!r.family.owner.mutable || isTree(r.family)) {
			continue
		}
		const list = owners.getOrInsertComputed(r.family.owner.name, () => [])
		list.push(r)
	}
	for (const [ownerName, list] of owners) {
		const [first, ...rest] = list
		if (first !== undefined) {
			const owner = defined(relations.get(ownerName), `the owner relation ${ownerName}`)
			returnings.push(recountOf(w, ctes, owner, [first, ...rest], barrier))
		}
	}
	return returnings
}

/**
 * The writes of a family statement's riders alone (`ridersDrawn`), drawn again from the rows it writes again by each
 * edit's family (`rewritten`), none of them a put root's: the additions' riders, whose roots are the rows the additions
 * append; where the additions are `merged` (`mergingOf`), their seams and recounts written by the riders' merged writes.
 */
export const riderWrites = (
	at: DrawIn,
	riders: ReadonlyArray<EditedMember>,
	rewritten: (relation: StoredRelationName, family: Family) => Shaped,
	relations: ReadonlyMap<string, RelationInfo>,
	merged: Merged
): ReadonlyArray<FamilyReturning> =>
	memberWrites(
		at,
		ridersDrawn(at, riders, new Map(), rewritten, merged.kind === "merged"),
		relations,
		merged
	)

/**
 * The family removals of a stratum (see the header): its edited members' deletions, re-placements and updates in place,
 * and the recounts of its touched groups' mutable owners no later statement recounts, as one statement of the write's
 * flight.
 */
export const removalsSql = (
	w: WriteContext,
	members: NonEmptyReadonlyArray<EditedMember>,
	roots: ReadonlyArray<RefillRoot>,
	deferring: ReadonlyArray<Deferring>,
	relations: ReadonlyMap<string, RelationInfo>,
	filled: FilledSlots
): FamilyWriteSql => {
	const params = beginStatement(w)
	const ctes: Array<Cte> = []
	const slots = slotReader(w, ctes, filled)
	const at: DrawIn = {
		w,
		ctes,
		slots,
		deferred: deferring.map((d) => ({ ...d, facts: slots(d.relation, d.slot) }))
	}
	/** Each put root's rows as the stratum leaves them (`leftByPut`), by relation. */
	const putFacts = new Map(
		roots.map(
			(r) =>
				[
					r.relation.name,
					leftByPut(w, ctes, r.relation, r.slot, slots(r.relation.name, r.slot))
				] as const
		)
	)
	/** The edited members first, and then the riders an edit's refills rewrite, whose rows start at the edited rows
	 * their families redraw. */
	const editedMembers = members.filter((m) => !waysOf(m).some((way) => way.root.kind === "edit"))
	const ridingMembers = members.filter((m) => waysOf(m).some((way) => way.root.kind === "edit"))
	const merging = mergingOf(w, [...editedMembers, ...ridingMembers], relations, {
		puts: [],
		seams: [],
		recounts: [],
		redraws: []
	})
	const edited = drawnMembers(at, editedMembers, putFacts, merging !== undefined)
	const riding = ridersDrawn(
		at,
		ridingMembers,
		putFacts,
		(relation, family) =>
			defined(
				edited.redrawn.find(
					(x) =>
						x.member.relation.name === relation && familyKey(x.family.id) === familyKey(family.id)
				),
				`the redraw of ${relation} a refill starts from`
			).scan,
		merging !== undefined
	)
	const [firstReturning, ...restReturnings] = memberWrites(
		at,
		{
			reads: [...edited.reads, ...riding.reads],
			redrawn: [...edited.redrawn, ...riding.redrawn],
			seams: new Map([...edited.seams, ...riding.seams])
		},
		relations,
		merging === undefined
			? writtenApart
			: {
					kind: "merged",
					merging,
					other: { seams: new Map(), lasts: new Map(), redraws: new Map(), puts: new Map() }
				}
	)
	if (firstReturning === undefined) {
		defect("a family removals statement that writes no row")
	}
	return taggedRows(w, ctes, [firstReturning, ...restReturnings], params)
}

/**
 * A put root's rows as the stratum leaves them: the fields its slot states (insert/input.ts RelationInput `stated`), its
 * key and its caller's, and every field of `relation` PostgreSQL generates as the put writes the row (scan.ts
 * scannedValue), which an owner axis cascades into the members' copies as it cascades a stated field. A refill reads a
 * copy's new value from these rows (`refilled`, a redraw's owner value), so a copy of a generated field takes the value
 * the put's cascade will write, and the folds and checks over it are drawn from that value, not the stored one. Every
 * other column is the row's as the put keeps it, each field grizzle draws or accumulates, the stored row's: a slot
 * carries an owner's counts and ends at their starts (RelationInput `family`), which a put leaves as stored on a row it
 * updates in place, and a refill reaches only stored rows, so these rows hold none of them, and a copy of one, or a
 * redraw's owner value of one, is the stored row's. A generated field reads them too, so where one does, the facts are
 * joined to the stored rows at their keys, and a fact of a new row, which no stored member names, is left out.
 */
const leftByPut = (
	w: WriteContext,
	ctes: Array<Cte>,
	relation: RelationInfo,
	slot: MemberSlot,
	slotFacts: Shaped
): Shaped => {
	const states = new Set(slot.input.stated.map((c) => fieldColumnKey(c)))
	/** The slot's facts at the fields it states. */
	const facts: Shaped = {
		name: slotFacts.name,
		columns: new Map([...slotFacts.columns].filter(([key]) => states.has(key)))
	}
	const generated = relation.fields.filter(
		(f) => generationOf(f) !== undefined && !facts.columns.has(fieldColumnKey(f))
	)
	if (!isNonEmpty(generated)) {
		return facts
	}
	const out = shapedCte(w, "put root", [
		...facts.columns.keys(),
		...generated.map((f) => fieldColumnKey(f))
	])
	const r = w.cx.supply.relation(internal("put fact"))
	/** The fields the generated fields read that the put keeps, by key: each one grizzle draws or accumulates. */
	const kept = new Map(
		withGenerationInputs(generated).flatMap((f) =>
			f.writing.kind === "drawn" || f.writing.kind === "accumulated"
				? [[fieldColumnKey(f), f] as const]
				: []
		)
	)
	const fact = readAt(r, facts)
	/** The row as the put leaves it, read from the facts alone, or, where a generated field reads a field the put keeps,
	 * from the facts joined to the stored rows at their keys, each kept field the stored row's. */
	const left = ((): {
		readonly hops: ReadonlyArray<Hop>
		readonly read: (key: ColumnKey) => Expr | undefined
	} => {
		if (kept.size === 0) {
			return { hops: [], read: fact }
		}
		const s = w.cx.supply.relation(internal("put stored root"))
		return {
			hops: [
				{ kind: "key", relation, alias: s, at: (f) => col(r, columnAt(facts, fieldColumnKey(f))) }
			],
			read: (key) => {
				const field = kept.get(key)
				return field === undefined ? fact(key) : col(s, w.names.column(relation.name, field.name))
			}
		}
	})()
	ctes.push(
		cte(
			out.name,
			select(
				provedCore(
					"input",
					[
						...[...facts.columns].map(([key, name]) => targetAs(col(r, name), columnAt(out, key))),
						...generated.map((field) =>
							targetAs(
								scannedValue(w, relation, left.read, { kind: "field", field }),
								columnAt(out, fieldColumnKey(field))
							)
						)
					],
					[reachFrom(w, { held: { cte: facts.name, alias: r }, hops: left.hops })],
					[]
				)
			)
		)
	)
	return out
}

/**
 * A put of the stratum whose changes a refill starts from: the relation it writes, which no family has as a member, and
 * its slot, whose facts' keys name the changed rows.
 */
export interface RefillRoot {
	readonly relation: RelationInfo
	readonly slot: MemberSlot
}

/**
 * One way a change reaches a refilled family's members: where it starts, a put of a plain relation (`RefillRoot`) or an
 * edit of a member relation whose rows this statement redraws by `family`; and the families whose owner axes carry the
 * changed columns on, in order from the root's rows, each into its members' copies, the last's member the refilled
 * family's member relation, whose rows it reaches: one for an edit, one or more for a put.
 */
export interface RefillWay {
	readonly root:
		| { readonly kind: "put"; readonly relation: StoredRelationName }
		| { readonly kind: "edit"; readonly relation: StoredRelationName; readonly family: Family }
	readonly hops: NonEmptyReadonlyArray<Family>
}

/**
 * Whether `key` is a field of the relation's primary key: a row a write reads at that key holds the stored row's value
 * there, its own, so the value is the stored row's column, which binds whatever the read of that row binds, never a
 * source's equal one read past it.
 */
const isKeyColumn = (relation: RelationInfo, key: ColumnKey): boolean =>
	relation.primary.fields.some((f) => fieldColumnKey(f) === key)

/**
 * A member relation's rows its refills reach (`RefillWay`), and its puts update in place, as the stratum leaves them:
 * every row a put updates in place or a way reaches but those its edit removes, each field a put states the put's, each
 * copy a hop's owner axis carries of a column a way's root's rows state, or of a copy the hop before it changes, the
 * root's value, as the axes' cascades would, and every other column the stored row's, each field of its key among them
 * (`isKeyColumn`). A way changes copies alone and a put states fields alone, so neither overwrites the other's. Every
 * source's rows are read at their stored rows by one GROUP BY (keyset.ts mergedSources), a way's row reaching a member
 * from the root's row through each hop's group, by index, so each column is read once whatever a way's length. A put's
 * refill writes them ahead of the put, so the cascades find them changed, and each row check over a copy meets its
 * redrawn values; an edit's, beside the edit's own rows, whose redraw the root's rows are. The redraw then runs from
 * the least changed slot over them.
 */
const refilled = (
	w: WriteContext,
	ctes: Array<Cte>,
	edit: Read,
	ways: NonEmptyReadonlyArray<RefillWay>,
	rootFacts: ReadonlyMap<string, Shaped>
): Shaped => {
	const member = edit.member
	const relation = member.relation
	const name = relation.name
	const columns = layoutColumns(member.layout)
	const factsOf = (way: RefillWay): Shaped =>
		defined(rootFacts.get(way.root.relation), `the rows of ${way.root.relation} a refill reads`)
	/** The hop at `level` of a way: the family whose owner axis carries the change into that level's rows. */
	const hopAt = (way: RefillWay, level: number): Family =>
		defined(way.hops[level], `hop ${level} of a refill's way`)
	/** The columns of a way's root's rows that hold the value its hops carry into `key` of the rows at `level`, its hop's
	 * members: the root's column a pair of the hop's owner axis copies into `key`, at the first level, else the ones that
	 * hold the value carried into the owner's column it copies; none where the way changes no value of `key`. */
	const carriedFrom = (way: RefillWay, level: number, key: ColumnKey): ReadonlyArray<string> =>
		hopAt(way, level).axes.owner.flatMap((pair): ReadonlyArray<string> => {
			if (columnKey(pair.from) !== key) {
				return []
			}
			const to = columnKey(pair.to)
			if (level > 0) {
				return carriedFrom(way, level - 1, to)
			}
			const put = factsOf(way).columns.get(to)
			return put === undefined ? [] : [put]
		})
	/**
	 * The arm of the rows a way reaches: its root's rows, each hop's members joined from the rows before them by the group
	 * naming them, by index, the last hop's members the relation's rows it reaches, at their primary key.
	 */
	const wayArm = (way: RefillWay): KeyArm => {
		const root = w.cx.supply.relation(internal("refill root"))
		const at = mapNonEmpty(way.hops, () => w.cx.supply.relation(internal("reached member")))
		const atLevel = (level: number): string => defined(at[level], "a hop's members")
		return {
			held: { cte: factsOf(way).name, alias: root },
			hops: way.hops.map((family, level): Hop => ({
				kind: "group",
				family,
				alias: atLevel(level),
				at: (g) =>
					level === 0
						? col(root, columnAt(factsOf(way), fieldColumnKey(g.owner)))
						: col(atLevel(level - 1), w.names.column(family.owner.name, g.owner.name))
			})),
			where: [],
			key: storedKey(w, { kind: "key", relation }, atLevel(way.hops.length - 1))
		}
	}
	const stated = putStated(member.edits)
	const sources = concatNonEmpty(
		edit.updated.map((u) =>
			keyedSource(
				w,
				relation,
				u,
				new Map(
					columns.flatMap((c) => (stated.has(c.key) ? [[c.key, columnAt(u, c.key)] as const] : []))
				)
			)
		),
		mapNonEmpty(ways, (way) =>
			reachedSource(
				wayArm(way),
				new Map(
					columns.flatMap((c) =>
						carriedFrom(way, way.hops.length - 1, c.key).map((held) => [c.key, held] as const)
					)
				)
			)
		)
	)
	/** Each column but the key's some source draws, by key. */
	const cells = new Map(
		columns.flatMap((c) => {
			const [first, ...rest] = sources.filter((source) => source.draws.has(c.key))
			return first === undefined || isKeyColumn(relation, c.key)
				? []
				: [
						[
							c.key,
							{
								key: c.key,
								stored: installed(w, name, c.column),
								type: c.type,
								by: [first, ...rest],
								value: w.cx.supply.column(internal("refilled source value")),
								column: w.cx.supply.column(internal("refilled value"))
							} satisfies MergedCell
						] as const
					]
		})
	)
	const keyset = mergedSources(
		w,
		ctes,
		relation,
		sources,
		edit.removed.map((r) => keyedSource(w, relation, r, new Map())),
		[...cells.values()],
		{ kind: "none" }
	)
	const out = shapedCte(
		w,
		"refilled member",
		columns.map((c) => c.key)
	)
	const k = w.cx.supply.relation(internal("refilled key"))
	const s = w.cx.supply.relation(internal("refilled stored row"))
	ctes.push(
		cte(
			out.name,
			select(
				provedCore(
					"keyed",
					columns.map((c) => {
						const cell = cells.get(c.key)
						return targetAs(
							cell === undefined ? col(s, installed(w, name, c.column)) : col(k, cell.column),
							columnAt(out, c.key)
						)
					}),
					[
						reachFrom(w, {
							held: { cte: keyset.name, alias: k },
							hops: [atKeyset(k, keyset, s)]
						})
					],
					[]
				)
			)
		)
	)
	return out
}

const isTree = (family: Family): boolean => family.shape.kind === "tree"

/** Whether a row's group fields of every family name the stored row's groups. */
const sameGroups = (
	w: WriteContext,
	member: EditedMember,
	fact: (field: string) => Expr,
	stored: (field: string) => Expr
): Expr | undefined => {
	const fields = new Map(
		member.families.flatMap((f) => f.family.group.map((g) => [g.member.name, g.member] as const))
	)
	const [first, ...rest] = [...fields.values()]
	return first === undefined
		? undefined
		: and(
				mapNonEmpty([first, ...rest], (field) =>
					typedEq(field.type, fact(field.name), stored(field.name), w.names)
				)
			)
}

/**
 * A member relation's edit read (see the header): its put and delete facts, its stored rows the edit removes, where a
 * delete or put names it, and its stored rows its puts update in place with every column as the put leaves it, where a
 * put names it.
 */
const readEdit = (
	w: WriteContext,
	ctes: Array<Cte>,
	member: EditedMember,
	slots: SlotReader
): Read => {
	const relation = member.relation
	const name = relation.name
	const keys = layoutKeys(member.layout)
	const columnOf = (key: ColumnKey): NativeColumn => layoutColumn(member.layout, key).column
	/** The put's facts, and the fields it states of a row it updates in place: its caller's, never the counts and ends
	 * its slot carries for the rows it inserts, which a stored owner's own members keep. */
	const edits = member.edits
	const put =
		edits.kind === "puts" || edits.kind === "both"
			? { facts: slots(name, edits.puts), stated: putStated(edits) }
			: undefined
	const deletes =
		edits.kind === "deletes" || edits.kind === "both" ? slots(name, edits.deletes) : undefined
	const keyFields = relation.primary.fields
	const at = (alias: string, facts: Shaped, s: string): Expr =>
		and(
			mapNonEmpty(keyFields, (f) =>
				typedEq(
					f.type,
					col(s, w.names.column(name, f.name)),
					col(alias, columnAt(facts, fieldColumnKey(f))),
					w.names
				)
			)
		)
	const s = w.cx.supply.relation(internal("edited stored row"))
	/** The arm of the puts that move their stored row out of a group of some family: each put's fact joined to its stored
	 * row by the primary key, their groups compared. */
	const moved = (): ReadonlyArray<KeyArm> => {
		if (put === undefined) {
			return []
		}
		const puts = put.facts
		const p = w.cx.supply.relation(internal("edited put"))
		const ps = w.cx.supply.relation(internal("moved stored row"))
		const groups = sameGroups(
			w,
			member,
			(field) => col(p, columnAt(puts, fieldColumnKey({ name: field }))),
			(field) => col(ps, w.names.column(name, field))
		)
		return [
			{
				held: { cte: puts.name, alias: p },
				hops: [
					{
						kind: "key",
						relation,
						alias: ps,
						at: (f) => col(p, columnAt(puts, fieldColumnKey(f)))
					}
				],
				where: groups === undefined ? [] : [not(groups)],
				key: shapedKey(relation, puts, p)
			}
		]
	}
	/** The arm of the deleted facts: each fact's stored row at its key, where it is that fact (write/delete/exact.ts
	 * isDeletedFact), so a fact at a stored row's key that differs from it elsewhere removes nothing, as a deletion of a
	 * relation in no family does. */
	const deleted = (facts: Shaped): KeyArm => {
		const d = w.cx.supply.relation(internal("deleted fact"))
		const ds = w.cx.supply.relation(internal("deleted stored row"))
		const fact = (f: LawField): Expr => col(d, columnAt(facts, fieldColumnKey(f)))
		return {
			held: { cte: facts.name, alias: d },
			hops: [{ kind: "key", relation, alias: ds, at: fact }],
			where: [isDeletedFact(w, relation, (f) => col(ds, w.names.column(name, f.name)), fact)],
			key: shapedKey(relation, facts, d)
		}
	}
	const removing: ReadonlyArray<KeyArm> = [
		...(deletes === undefined ? [] : [deleted(deletes)]),
		...moved()
	]
	/** The stored rows the edit removes, at the keys `arms` reach, every column as stored. */
	const removedAt = (arms: NonEmptyReadonlyArray<KeyArm>): Shaped => {
		const removed = shapedCte(w, "removed member", keys)
		ctes.push(
			cte(
				removed.name,
				select(
					provedCore(
						"keyed",
						keys.map((k) =>
							targetAs(col(s, installed(w, name, columnOf(k))), columnAt(removed, k))
						),
						[storedAtKeys(w, ctes, relation, s, arms)],
						[]
					)
				)
			)
		)
		return removed
	}
	/** The rows the put of `puts` updates in place, every field it states (`stated`) the put's and every other column as
	 * stored. */
	const updatedBy = (puts: Shaped, stated: ReadonlySet<ColumnKey>): Shaped => {
		const updated = shapedCte(w, "updated member", keys)
		const s2 = w.cx.supply.relation(internal("updated stored row"))
		const p2 = w.cx.supply.relation(internal("updated put"))
		const groups = sameGroups(
			w,
			member,
			(field) => col(p2, columnAt(puts, fieldColumnKey({ name: field }))),
			(field) => col(s2, w.names.column(name, field))
		)
		ctes.push(
			cte(
				updated.name,
				select(
					provedCore(
						"keyed",
						keys.map((k) => {
							const fromPut = stated.has(k) ? puts.columns.get(k) : undefined
							return targetAs(
								fromPut === undefined ? col(s2, installed(w, name, columnOf(k))) : col(p2, fromPut),
								columnAt(updated, k)
							)
						}),
						[
							join(
								lawTable(w, { kind: "edited", member }, s2),
								cteRefAs(puts.name, p2),
								and([
									at(p2, puts, s2),
									...keyedAmong(w, name, s2, puts.name, shapedHeld(relation, puts)),
									...(groups === undefined ? [] : [groups])
								])
							)
						],
						[]
					)
				)
			)
		)
		return updated
	}
	return {
		member,
		removed: isNonEmpty(removing) ? [removedAt(removing)] : [],
		updated: put === undefined ? [] : [updatedBy(put.facts, put.stated)]
	}
}

/** The facts of a slot that names groups whose recount the stratum leaves to its additions (`deferringFacts`). */
interface DeferringFacts {
	/** The facts, under an alias of their own. */
	readonly from: FromSource
	/** Which of them name such a group, or none where every one does. */
	readonly where: ReadonlyArray<Expr>
	/** The key of the group each names, a value of each of the family's group fields. */
	readonly keys: NonEmptyReadonlyArray<Expr>
}

/**
 * The facts naming the groups of `family` of `member` whose recount the stratum leaves to its additions, of each
 * deferring slot: each insert into the member relation no stored row repeats exactly, and each put at no key a row
 * stores in the same groups, naming its group; each put or delete of the owner, its own. Each slot's are read once,
 * whatever the groups touched (redraw, the groups' overlay). None where no slot of the stratum can defer a group.
 */
const deferringFacts = (
	w: WriteContext,
	member: EditedMember,
	family: Family,
	deferred: ReadonlyArray<Deferring & { readonly facts: Shaped }>
): ReadonlyArray<DeferringFacts> => {
	const memberName = member.relation.name
	const groupFields = [
		...new Map(
			member.families.flatMap((f) => f.family.group.map((g) => [g.member.name, g.member] as const))
		).values()
	]
	return deferred.flatMap((d): ReadonlyArray<DeferringFacts> => {
		const x = w.cx.supply.relation(internal("deferring fact"))
		if (d.as === "owners") {
			if (d.relation !== family.owner.name) {
				return []
			}
			const keys = mapNonEmpty(family.group, (g) =>
				col(x, columnAt(d.facts, fieldColumnKey(g.owner)))
			)
			return [{ from: cteRefAs(d.facts.name, x), where: [], keys }]
		}
		if (d.relation !== memberName) {
			return []
		}
		const y = w.cx.supply.relation(internal("deferring stored"))
		const keyAt = fieldsEq(
			w,
			member.relation.primary.fields,
			(f) => col(y, w.names.column(memberName, f.name)),
			(f) => col(x, columnAt(d.facts, fieldColumnKey(f)))
		)
		const compared = d.as === "inserts" ? d.slot.heading : groupFields
		const stored = notExists(writtenSublink, () =>
			simpleSelect(
				[target(one)],
				[lawTable(w, { kind: "member", family }, y)],
				[
					keyAt,
					...keyedAmong(w, memberName, y, d.facts.name, shapedHeld(member.relation, d.facts)),
					...compared.map((field) =>
						typedEq(
							field.type,
							col(y, w.names.column(memberName, field.name)),
							col(x, columnAt(d.facts, fieldColumnKey(field))),
							w.names
						)
					)
				]
			)
		)
		const keys = mapNonEmpty(family.group, (g) =>
			col(x, columnAt(d.facts, fieldColumnKey(g.member)))
		)
		return [{ from: cteRefAs(d.facts.name, x), where: [stored], keys }]
	})
}

/**
 * The rows a member relation's family update changes (sql/ast.ts UpdateRegion): of its one redrawn family, the rows it
 * draws from each touched group's first drawn slot on, its put-updated members among them, each a changed member at or
 * past its group's least changed slot, which the family's seam, the member just before that slot, never is; of several
 * families or none, rows no region proves apart.
 */
const drawnRegion = (own: ReadonlyArray<Redrawn>, name: string): UpdateRegion => {
	const [only, ...more] = own
	return only !== undefined && more.length === 0
		? { kind: "slots", family: familyKey(only.family.id), groups: only.groups.name, side: "drawn" }
		: { kind: "rows", of: `the redrawn and put rows of ${name}` }
}

/** A field a family's values read that a member's updated rows hold, and its column there. */
interface HeldInput {
	readonly field: LawField
	readonly column: string
}

/**
 * A family's touched groups drawn again (see the header): its removed and changed members' groups with their kept
 * counts and least changed slots, the members from that slot at their final slots, each group's seed, and the
 * scan, each a CTE pushed onto `ctes`; none where the edit touches no member of it, removing none and updating none in
 * a field its values read, so the statement draws, recounts and writes no group it cannot change.
 */
const redraw = (
	w: WriteContext,
	ctes: Array<Cte>,
	read: Read,
	family: Family,
	drawnColumns: ReadonlyArray<FillColumn>,
	start: GroupStart,
	inputs: ReadonlyArray<LawField>,
	deferred: ReadonlyArray<Deferring & { readonly facts: Shaped }>,
	rootFacts: ReadonlyMap<string, Shaped>
): ReadonlyArray<Redrawn> => {
	const member = read.member
	const name = member.relation.name
	const bigint = types.bigint
	const index = installed(w, name, family.shape.index)
	const owner = family.owner
	const keys = layoutKeys(member.layout)
	const groupOf = (alias: string, shape: Shaped): ReadonlyArray<Expr> =>
		family.group.map((g) => col(alias, columnAt(shape, fieldColumnKey(g.member))))

	const indexKey = columnKey(family.shape.index)
	const slotOf = (alias: string, shape: Shaped): Expr => col(alias, columnAt(shape, indexKey))
	/** Each removed or changed member's group and stored slot. */
	const touched = {
		name: w.cx.supply.relation(internal("touched slot")),
		group: mapNonEmpty(family.group, () => w.cx.supply.column(internal("touched group key"))),
		slot: w.cx.supply.column(internal("touched slot")),
		removed: w.cx.supply.column(internal("touched removed"))
	}
	const memberKeyOf = (alias: string, shape: Shaped): NonEmptyReadonlyArray<Expr> =>
		mapNonEmpty(member.relation.primary.fields, (f) =>
			col(alias, columnAt(shape, fieldColumnKey(f)))
		)
	const storedAtKey = (stored: string, keyExprs: NonEmptyReadonlyArray<Expr>): Expr =>
		and(
			mapNonEmpty(member.relation.primary.fields, (f, i) =>
				typedEq(
					f.type,
					col(stored, w.names.column(name, f.name)),
					defined(keyExprs[i], "a key column"),
					w.names
				)
			)
		)
	/** The touched slots of the rows of `removed`, each a removed member's. */
	const removedArm = (removed: Shaped): SetArm => {
		const r0 = w.cx.supply.relation(internal("removed row"))
		return provedCore(
			"keyed",
			[
				...mapNonEmpty(touched.group, (c, i) =>
					targetAs(defined(groupOf(r0, removed)[i], "a group key"), c)
				),
				targetAs(slotOf(r0, removed), touched.slot),
				targetAs(lit.bool(true), touched.removed)
			],
			[cteRefAs(removed.name, r0)],
			[]
		)
	}
	/** The fields the family's values read that the rows of `updated` hold, each with its column there: those an update
	 * of the rows can change. */
	const heldInputs = (updated: Shaped): ReadonlyArray<HeldInput> =>
		inputs.flatMap((field) => {
			const column = updated.columns.get(fieldColumnKey(field))
			return column === undefined ? [] : [{ field, column }]
		})
	/** The touched slots of the rows of `updated`, each a member the stratum changes one of `held` of, its stored row
	 * beside it. */
	const updatedArm = (updated: Shaped, held: NonEmptyReadonlyArray<HeldInput>): SetArm => {
		const u0 = w.cx.supply.relation(internal("updated row"))
		const s0 = w.cx.supply.relation(internal("updated stored"))
		return provedCore(
			"keyed",
			[
				...mapNonEmpty(touched.group, (c, i) =>
					targetAs(defined(groupOf(u0, updated)[i], "a group key"), c)
				),
				targetAs(slotOf(u0, updated), touched.slot),
				targetAs(lit.bool(false), touched.removed)
			],
			[
				join(
					cteRefAs(updated.name, u0),
					lawTable(w, { kind: "member", family }, s0),
					and([
						storedAtKey(s0, memberKeyOf(u0, updated)),
						...keyedAmong(w, name, s0, updated.name, shapedHeld(member.relation, updated))
					])
				)
			],
			[
				or(
					mapNonEmpty(held, ({ field, column }) =>
						not(
							factFieldEq(
								field.type,
								col(u0, column),
								col(s0, w.names.column(name, field.name)),
								w.names
							)
						)
					)
				)
			]
		)
	}
	/** Each removed member's touched slots, and each updated member's where the rows hold a field the family's values
	 * read: none where they hold none, whose change no update of them makes. */
	const [firstTouched, ...restTouched] = [
		...read.removed.map(removedArm),
		...read.updated.flatMap((updated) => {
			const held = heldInputs(updated)
			return isNonEmpty(held) ? [updatedArm(updated, held)] : []
		})
	]
	if (firstTouched === undefined) {
		return []
	}
	ctes.push(cte(touched.name, select(unionAll("disjoint", [firstTouched, ...restTouched]))))
	const ownerReads = ownerReadsOf(drawnColumns)
	const facts = rootFacts.get(owner.name)
	/**
	 * Whether the rows read the owner column `k` as the stratum leaves the owner, at its group (`leftAt`): where a settled
	 * copy draws it (ir/fill.ts GroupStart `whole`) or a refill's root puts it; else the member's stored copy holds it,
	 * which the rows' overlay of the updated members sets where the stratum updates the member, to a way's carried value
	 * where a refill carries the owner's change from further up its owner axes.
	 */
	const isLeft = (k: ColumnKey): boolean =>
		(start.kind === "whole" && start.settled.includes(k)) || facts?.columns.has(k) === true
	const left = [...ownerReads].filter(([k]) => isLeft(k))
	const copied = [...ownerReads].filter(([k]) => !isLeft(k))
	/**
	 * The touched groups, each one row with its kept count and least changed slot, whether this statement recounts its
	 * owner, and each field of its owner the left reads read (`left`, a generated one's inputs among them) but a generated
	 * one and the family's count, as the stratum leaves it: one GROUP BY over the touched rows, each joined to its group's
	 * owner at the owner's key, its counts and slots aggregates of the group's touched rows, so the statement reads each
	 * touched row once however many groups it touches, and its owner's fields the stored owner's but where the root's rows
	 * put the group's owner (`overlaid`).
	 */
	const groups = {
		name: w.cx.supply.relation(internal("touched group")),
		group: mapNonEmpty(family.group, () => w.cx.supply.column(internal("touched group column"))),
		kept: w.cx.supply.column(internal("kept count")),
		first: w.cx.supply.column(internal("first changed slot")),
		recounted: w.cx.supply.column(internal("recounted here")),
		fields: new Map(
			withGenerationInputs(owner.fields.filter((f) => left.some(([k]) => k === fieldColumnKey(f))))
				.filter((f) => f.writing.kind !== "generated" && f.name !== family.count.name)
				.map(
					(field) =>
						[
							fieldColumnKey(field),
							{ field, column: w.cx.supply.column(internal("left owner field")) }
						] as const
				)
		),
		columns: new Map<ColumnKey, string>()
	}
	const t0 = w.cx.supply.relation(internal("touched row"))
	const o0 = w.cx.supply.relation(internal("touched owner"))
	const tGroup = mapNonEmpty(touched.group, (c) => col(t0, c))
	const storedCount = cast(col(o0, w.names.column(owner.name, family.count.name)), bigint)
	/** The group's kept count: its stored count less its removals, counted over its touched rows. */
	const kept = binary("-", storedCount, { ...countStar(), filter: col(t0, touched.removed) })
	/** The group's least touched slot, removed or changed. */
	const leastTouched = call("min", [col(t0, touched.slot)])
	const counted = !isSequence(family)
	/**
	 * Where each touched group is drawn again from: slot 0 where the family has a settled copy (ir/fill.ts GroupStart
	 * `whole`), which the edit changes on every member; else its least touched slot, a counted family's no further than
	 * its kept count. Below the kept count, a counted family's least touched slot is its least removed slot there or its
	 * least changed slot, whichever is less; at or past it, every removed slot is at or past it, so its removals are its
	 * last slots and every member it keeps stands below it unchanged, and the group draws no member, its first slot its
	 * kept count, its seam's (written.ts seamParts).
	 */
	const first: Expr =
		start.kind === "whole"
			? lit.int(0, bigint)
			: counted
				? { kind: "least", args: [leastTouched, kept] }
				: leastTouched
	/** Whether the group is recounted here: its owner is mutable and the family no tree, unless a deferring fact names
	 * the group (`deferringFacts`), whose overlay of the groups sets it false. */
	const recounted = lit.bool(owner.mutable && !isTree(family))
	/** Each owner field of the groups (`groups.fields`) and its value at an owner row read as `o`. */
	const storedFields = [...groups.fields.values()].map((f) => ({
		column: f.column,
		type: f.field.type,
		at: (o: string): Expr => col(o, w.names.column(owner.name, f.field.name))
	}))
	/** That the stored owner read as `o` is the owner of the group at `key`, a value of each of the family's group fields. */
	const ownerOf = (o: string, key: NonEmptyReadonlyArray<Expr>): NonEmptyReadonlyArray<Expr> =>
		mapNonEmpty(family.group, (g, i) =>
			typedEq(
				g.owner.type,
				col(o, w.names.column(owner.name, g.owner.name)),
				defined(key[i], "a group key"),
				w.names
			)
		)
	/** The rows of `from` that name the group at `key` beside its stored owner, the row an overlay of the groups reaches
	 * (`OverlaidColumn`), and their value of each group column, the group's key. */
	const atGroup = (from: FromSource, key: NonEmptyReadonlyArray<Expr>) => {
		const o = w.cx.supply.relation(internal("overlay owner"))
		return {
			from: join(from, lawTable(w, { kind: "owner", family }, o), and(ownerOf(o, key))),
			reached: o,
			group: mapNonEmpty(groups.group, (c, i) => [c, defined(key[i], "a group key")] as const)
		}
	}
	/** The overlay of the put owners' rows: each its group's key and every owner field of the groups (`groups.fields`)
	 * the root's rows put; none where they put none. */
	const putOverlays = (): ReadonlyArray<Overlay<string>> => {
		if (facts === undefined) {
			return []
		}
		const puts = [...groups.fields].filter(([k]) => facts.columns.has(k))
		if (!isNonEmpty(puts)) {
			return []
		}
		const x = w.cx.supply.relation(internal("put owner row"))
		const { from, reached, group } = atGroup(
			cteRefAs(facts.name, x),
			mapNonEmpty(family.group, (g) => col(x, columnAt(facts, fieldColumnKey(g.owner))))
		)
		return [
			{
				from,
				where: [],
				reached,
				row: new Map([
					...group,
					...puts.map(([k, f]) => [f.column, col(x, columnAt(facts, k))] as const)
				])
			}
		]
	}
	/** The overlays of the deferring facts (`deferringFacts`), none where the group is never recounted here: each its
	 * group's key and that the group is not recounted here. */
	const deferralOverlays: ReadonlyArray<Overlay<string>> =
		!owner.mutable || isTree(family)
			? []
			: deferringFacts(w, member, family, deferred).map((d) => {
					const { from, reached, group } = atGroup(d.from, d.keys)
					return {
						from,
						where: d.where,
						reached,
						row: new Map([...group, [groups.recounted, lit.bool(false)] as const])
					}
				})
	ctes.push(
		cte(
			groups.name,
			overlaid(
				w,
				ctes,
				{
					query: select(
						grouped(
							core(
								[
									...mapNonEmpty(groups.group, (c, i) =>
										targetAs(defined(tGroup[i], "a group key"), c)
									),
									targetAs(kept, groups.kept),
									targetAs(cast(first, bigint), groups.first),
									targetAs(recounted, groups.recounted),
									...storedFields.map((f) => targetAs(f.at(o0), f.column))
								],
								[
									join(
										cteRefAs(touched.name, t0),
										lawTable(w, { kind: "owner", family }, o0),
										and([
											...ownerOf(o0, tGroup),
											...keyedAmong(
												w,
												owner.name,
												o0,
												touched.name,
												mapNonEmpty(family.group, (g, i) => ({
													field: g.owner,
													column: defined(touched.group[i], "a touched group column")
												}))
											)
										])
									)
								],
								[]
							),
							[...tGroup, storedCount, ...storedFields.map((f) => f.at(o0))]
						)
					),
					/** Each column of the groups and its value at a stored owner (`OverlaidColumn`): the owner's key and fields,
					 * and of the counts and slots and whether the group is recounted here, a value of each's type. */
					columns: [
						...mapNonEmpty(family.group, (g, i) => ({
							name: defined(groups.group[i], "a group column"),
							type: w.cx.typeRef(g.member.type),
							at: (o: string) => col(o, w.names.column(owner.name, g.owner.name))
						})),
						{ name: groups.kept, type: bigint, at: () => lit.int(0, bigint) },
						{ name: groups.first, type: bigint, at: () => lit.int(0, bigint) },
						{ name: groups.recounted, type: types.boolean, at: () => recounted },
						...storedFields.map((f) => ({ name: f.column, type: w.cx.typeRef(f.type), at: f.at }))
					],
					key: groups.group
				},
				[...putOverlays(), ...deferralOverlays]
			)
		)
	)
	/** A member's stored column of `k`, read as `m`. */
	const storedColumn = (m: string, k: ColumnKey): Expr =>
		col(m, installed(w, name, layoutColumn(member.layout, k).column))
	/** The owner as the stratum leaves it at the group read as `g`: its count the group's kept count, each owner field of
	 * the groups (`groups.fields`) the group's column of it, every generated field its generation over them. */
	const leftAt = (g: string): ScanRead => {
		const at = new Map([
			[fieldColumnKey(family.count), col(g, groups.kept)],
			...[...groups.fields].map(([k, f]) => [k, col(g, f.column)] as const)
		])
		return (key) => at.get(key)
	}
	/**
	 * That the stored member read as `m`, in the group read as `g`, is no row the edit removes: no removed row at its
	 * group and key, a conjunct of each CTE of them, none where it removes none. A removed row holds every column as
	 * stored, so its group is its member's; read at the group as well, the anti join's left side holds the group with the
	 * member, and PostgreSQL reads the removed rows once against every group's members, never again for each group.
	 */
	const notRemoved = (m: string, g: string): ReadonlyArray<Expr> =>
		read.removed.map((removed) => {
			const x = w.cx.supply.relation(internal("not removed"))
			return notExists(writtenSublink, () =>
				simpleSelect(
					[target(one)],
					[cteRefAs(removed.name, x)],
					[
						sameGroupExprs(w.names, family, groupOf(x, removed), g, groups.group),
						fieldsEq(
							w,
							member.relation.primary.fields,
							(f) => col(x, columnAt(removed, fieldColumnKey(f))),
							(f) => col(m, w.names.column(name, f.name))
						)
					]
				)
			)
		})
	/** The members from each group's least changed slot at their final slots, every column as the edit leaves it, drawn
	 * from that slot: its seed the stored member before it. */
	const scan = drawnScan(w, ctes, {
		family,
		member: member.relation,
		drawn: drawnColumns,
		start: {
			kind: "stored",
			groups: { name: groups.name, group: groups.group, first: groups.first }
		},
		owner: ownerReads,
		columns: keys,
		rows: (rows) => {
			/** The rows' column of the owner column `k`. */
			const ownerAt = (k: ColumnKey): string => defined(rows.owner.get(k), "an owner column")
			const rowTargets = (
				m: string,
				g: string,
				slot: Expr
			): ReadonlyArray<ReturnType<typeof targetAs>> => {
				const asLeft = leftAt(g)
				return [
					targetAs(cast(slot, bigint), rows.slot),
					targetAs(col(g, groups.first), rows.first),
					targetAs(col(g, groups.kept), rows.count),
					...keys.map((k) => targetAs(storedColumn(m, k), columnAt(rows, k))),
					...left.map(([k, owned]) =>
						targetAs(scannedValue(w, owner, asLeft, owned.to), ownerAt(k))
					),
					...copied.map(([k, owned]) =>
						targetAs(storedColumn(m, columnKey(owned.from)), ownerAt(k))
					)
				]
			}
			const m1 = w.cx.supply.relation(internal("kept member"))
			const g1 = w.cx.supply.relation(internal("kept group"))
			/** Whether the stored member read as `m` is in the group read as `g`, and among the groups' keys, so its group's
			 * index reaches it however many groups PostgreSQL estimates (write/family/keyset.ts heldAmong). */
			const memberInGroup = (m: string, g: string): Expr => {
				const at = (gr: (typeof family.group)[number]): Expr =>
					col(g, defined(groups.group[family.group.indexOf(gr)], "a group column"))
				return and([
					...mapNonEmpty(family.group, (gr) =>
						typedEq(gr.member.type, col(m, w.names.column(name, gr.member.name)), at(gr), w.names)
					),
					...heldAmong(w, { cte: groups.name, alias: g }, { kind: "group", family, alias: m, at })
				])
			}
			const arms: Array<SetArm> = []
			if (counted) {
				/** Every kept member at its own slot from the least changed one below the kept count. */
				const inPlace = provedCore(
					"keyed",
					rowTargets(m1, g1, col(m1, index)),
					[
						join(
							cteRefAs(groups.name, g1),
							lawTable(w, { kind: "member", family }, m1),
							memberInGroup(m1, g1)
						)
					],
					[
						ge(col(m1, index), col(g1, groups.first)),
						lt(col(m1, index), col(g1, groups.kept)),
						...notRemoved(m1, g1)
					]
				)
				arms.push(inPlace)
				/** Each kept member at or above the kept count, moved into a freed slot below it: the highest into the least. */
				const movers = {
					name: w.cx.supply.relation(internal("mover")),
					group: mapNonEmpty(family.group, () => w.cx.supply.column(internal("mover group key"))),
					slot: w.cx.supply.column(internal("mover slot")),
					rank: w.cx.supply.column(internal("mover rank")),
					key: mapNonEmpty(member.relation.primary.fields, () =>
						w.cx.supply.column(internal("mover key"))
					)
				}
				const m2 = w.cx.supply.relation(internal("moving member"))
				const g2 = w.cx.supply.relation(internal("moving group"))
				const mGroup = family.group.map((gr) => col(m2, w.names.column(name, gr.member.name)))
				ctes.push(
					cte(
						movers.name,
						select(
							provedCore(
								"keyed",
								[
									...mapNonEmpty(movers.group, (c, i) =>
										targetAs(defined(mGroup[i], "a group key"), c)
									),
									targetAs(col(m2, index), movers.slot),
									targetAs(
										rowNumber(mGroup, [binary("-", lit.int(0, bigint), col(m2, index))]),
										movers.rank
									),
									...mapNonEmpty(movers.key, (c, i) =>
										targetAs(
											col(
												m2,
												w.names.column(
													name,
													defined(member.relation.primary.fields[i], "a key field").name
												)
											),
											c
										)
									)
								],
								[
									join(
										cteRefAs(groups.name, g2),
										lawTable(w, { kind: "member", family }, m2),
										memberInGroup(m2, g2)
									)
								],
								[ge(col(m2, index), col(g2, groups.kept)), ...notRemoved(m2, g2)]
							)
						)
					)
				)
				const freed = {
					name: w.cx.supply.relation(internal("freed slot")),
					group: mapNonEmpty(family.group, () => w.cx.supply.column(internal("freed group key"))),
					slot: w.cx.supply.column(internal("freed slot")),
					rank: w.cx.supply.column(internal("freed rank"))
				}
				const t2 = w.cx.supply.relation(internal("freed touched"))
				const g3 = w.cx.supply.relation(internal("freed group"))
				const fGroup = touched.group.map((c) => col(t2, c))
				ctes.push(
					cte(
						freed.name,
						select(
							provedCore(
								"keyed",
								[
									...mapNonEmpty(freed.group, (c, i) =>
										targetAs(defined(fGroup[i], "a group key"), c)
									),
									targetAs(col(t2, touched.slot), freed.slot),
									targetAs(rowNumber(fGroup, [col(t2, touched.slot)]), freed.rank)
								],
								[
									join(
										cteRefAs(touched.name, t2),
										cteRefAs(groups.name, g3),
										sameGroupExprs(w.names, family, fGroup, g3, groups.group)
									)
								],
								[col(t2, touched.removed), lt(col(t2, touched.slot), col(g3, groups.kept))]
							)
						)
					)
				)
				const mv = w.cx.supply.relation(internal("moved"))
				const fr = w.cx.supply.relation(internal("freed"))
				const g4 = w.cx.supply.relation(internal("moved group"))
				const m3 = w.cx.supply.relation(internal("moved member"))
				arms.push(
					provedCore(
						"keyed",
						rowTargets(m3, g4, col(fr, freed.slot)),
						[
							{
								kind: "joins",
								first: cteRefAs(movers.name, mv),
								steps: [
									{
										kind: "on",
										source: cteRefAs(freed.name, fr),
										on: and([
											sameGroupExprs(
												w.names,
												family,
												movers.group.map((c) => col(mv, c)),
												fr,
												freed.group
											),
											eq(col(mv, movers.rank), col(fr, freed.rank))
										])
									},
									{
										kind: "on",
										source: cteRefAs(groups.name, g4),
										on: sameGroupExprs(
											w.names,
											family,
											movers.group.map((c) => col(mv, c)),
											g4,
											groups.group
										)
									},
									{
										kind: "on",
										source: lawTable(w, { kind: "member", family }, m3),
										on: and([
											...mapNonEmpty(member.relation.primary.fields, (f, i) =>
												typedEq(
													f.type,
													col(m3, w.names.column(name, f.name)),
													col(mv, defined(movers.key[i], "a mover key")),
													w.names
												)
											),
											...keyedAmong(
												w,
												name,
												m3,
												movers.name,
												mapNonEmpty(member.relation.primary.fields, (field, i) => ({
													field,
													column: defined(movers.key[i], "a mover key")
												}))
											)
										])
									}
								]
							}
						],
						[]
					)
				)
			} else {
				/** Every kept member from the least changed slot, renumbered from it in its order. */
				const mGroup = family.group.map((gr) => col(m1, w.names.column(name, gr.member.name)))
				arms.push(
					provedCore(
						"keyed",
						rowTargets(
							m1,
							g1,
							binary(
								"-",
								binary("+", col(g1, groups.first), rowNumber(mGroup, [col(m1, index)])),
								lit.int(1, bigint)
							)
						),
						[
							join(
								cteRefAs(groups.name, g1),
								lawTable(w, { kind: "member", family }, m1),
								memberInGroup(m1, g1)
							)
						],
						[ge(col(m1, index), col(g1, groups.first)), ...notRemoved(m1, g1)]
					)
				)
			}
			const [firstArm, ...restArms] = arms
			if (firstArm === undefined) {
				defect("a redraw of no rows")
			}
			return overlaid(
				w,
				ctes,
				{
					query: select(unionAll("disjoint", [firstArm, ...restArms])),
					/** Each column of the rows and its value at an updated member's row (`OverlaidColumn`): the member's key
					 * and every column as the stratum leaves it, its group's fields among them, and its copy of each owner
					 * column, and of its slot and its group's first slot and count, a value of each's type. */
					columns: [
						{ name: rows.slot, type: bigint, at: () => lit.int(0, bigint) },
						{ name: rows.first, type: bigint, at: () => lit.int(0, bigint) },
						{ name: rows.count, type: bigint, at: () => lit.int(0, bigint) },
						...keys.map((k) => ({
							name: columnAt(rows, k),
							type: w.cx.typeRef(layoutColumn(member.layout, k).type),
							at: (u: UpdatedRow) => u.at(k)
						})),
						...[...left, ...copied].map(([k, o]) => ({
							name: ownerAt(k),
							type: w.cx.typeRef(o.type),
							at: (u: UpdatedRow) => u.at(columnKey(o.from))
						}))
					],
					key: mapNonEmpty(member.relation.primary.fields, (f) => columnAt(rows, fieldColumnKey(f)))
				},
				read.updated.map((u): Overlay<UpdatedRow> => {
					const x = w.cx.supply.relation(internal("updated member row"))
					const reached: UpdatedRow = { at: (k) => col(x, columnAt(u, k)) }
					return {
						from: cteRefAs(u.name, x),
						where: [],
						reached,
						/** The updated member's row: its key and every column as the stratum leaves it, its copy of each owner
						 * column the rows read from the member's copies (`copied`). */
						row: new Map([
							...keys.map((k) => [columnAt(rows, k), reached.at(k)] as const),
							...copied.map(([k, o]) => [ownerAt(k), reached.at(columnKey(o.from))] as const)
						])
					}
				})
			)
		}
	})
	return [{ family, member, groups, scan }]
}

/**
 * The barrier of a statement's deletions, `barrier`, as one write after them reads it: under an alias of its own, as
 * every read of a statement is, however many of its writes read the barrier.
 */
const afterDeletions = (w: WriteContext, barrier: string): FromSource =>
	cteRefAs(barrier, w.cx.supply.relation(internal("after deletions")))

/**
 * Which of a member relation's written rows the statement re-places, deleting them and inserting them again, rather
 * than updating them in place: every one of an immutable relation, on which no role holds UPDATE, as its puts are
 * (write/put/choose.ts); a mutable relation's redrawn members of its sequence, since the sequence's predecessor axis is
 * immediate; or none, a member only refills rewrite, whose rows are updated in place under the axes a refill defers
 * (analysis/theory/refill.ts refillDeferral).
 */
type Replacing =
	| { readonly kind: "every" }
	| { readonly kind: "sequence"; readonly scan: Shaped }
	| { readonly kind: "none" }

/** Which of a member relation's written rows the statement re-places (`Replacing`), by its edits and families alone. */
const replacingKind = (member: EditedMember): Replacing["kind"] =>
	member.edits.kind === "refilled"
		? "none"
		: !member.relation.mutable
			? "every"
			: member.families.some((f) => isSequence(f.family))
				? "sequence"
				: "none"

const replacingOf = (read: Read, redrawn: ReadonlyArray<Redrawn>): Replacing => {
	const kind = replacingKind(read.member)
	if (kind === "sequence") {
		const sequence = defined(
			redrawn.find((x) => x.member === read.member && isSequence(x.family)),
			"the redraw of a member's sequence"
		)
		return { kind, scan: sequence.scan }
	}
	return kind === "every" ? { kind: "every" } : { kind: "none" }
}

/** The deletion of a member relation's removed rows and the written rows it re-places (`Replacing`): none where it
 * removes and re-places none, a member only refills rewrite, so the statement deletes from no relation it only updates. */
const deleteOf = (
	w: WriteContext,
	ctes: Array<Cte>,
	read: Read,
	redrawn: ReadonlyArray<Redrawn>
): ReadonlyArray<FamilyReturning> => {
	const relation = read.member.relation
	const name = relation.name
	const replacing = replacingOf(read, redrawn)
	const replaced: ReadonlyArray<Shaped> =
		replacing.kind === "every"
			? [...redrawn.filter((x) => x.member === read.member).map((x) => x.scan), ...read.updated]
			: replacing.kind === "sequence"
				? [replacing.scan]
				: []
	const deleted = [...read.removed, ...replaced]
	if (!isNonEmpty(deleted)) {
		return []
	}
	const t = w.cx.supply.relation(internal("deleted row"))
	const keyset = keysetOf(
		w,
		ctes,
		{ kind: "key", relation },
		mapNonEmpty(deleted, (shape) => shapedArm(w, relation, shape)),
		"planner"
	)
	const k = w.cx.supply.relation(internal("deleted key"))
	const returned = keyFirst(relation).map((field) => ({
		field,
		alias: w.cx.supply.column(internal("deleted returned"))
	}))
	const del = w.cx.supply.relation(internal("family delete"))
	ctes.push(
		cte(
			del,
			storedDelete(w, lawReach(w, { kind: "edited", member: read.member }), {
				with: { kind: "none" },
				alias: t,
				using: [cteRefAs(keyset.name, k)],
				where: [keyedAt(w, k, keyset, t), ...keysetAmong(w, keyset, t)],
				returning: returned.map((x) =>
					targetAs(col(t, w.names.column(name, x.field.name)), x.alias)
				)
			})
		)
	)
	return [
		{
			cte: del,
			columns: returned.map((x) => returnedColumn(col(del, x.alias), x.field.type, x.alias)),
			relation: name,
			result: deletedResult(relation)
		}
	]
}

/** One row of the deletions' total count, which every insert and update of the statement joins, so PostgreSQL finishes
 * every deletion before any of them writes a row; 0 for a statement that deletes none. */
const barrierOf = (w: WriteContext, ctes: Array<Cte>, deletions: ReadonlyArray<string>): string => {
	const name = w.cx.supply.relation(internal("deletions finished"))
	const column = w.cx.supply.column(internal("deletions"))
	const [first, ...rest] = deletions.map((d): Expr =>
		subquery(writtenSublink, () => simpleSelect([target(countStar())], [cteRef(d)], []))
	)
	const total =
		first === undefined ? lit.int(0, types.bigint) : rest.reduce((a, b) => binary("+", a, b), first)
	ctes.push(cte(name, select(provedCore("oneRow", [targetAs(total, column)], [], []))))
	return name
}

/**
 * A member relation's written rows (`writtenOf`): every redrawn member and every put-updated one, each key once, at each
 * column's final value, a CTE: updated in place, or, where the statement re-places some of them (`Replacing`), with
 * the CTE's column of whether it re-places the row and the layout the re-insert writes it at.
 */
type WrittenRows =
	| { readonly kind: "inPlace"; readonly written: Shaped }
	| {
			readonly kind: "replacing"
			readonly written: Shaped
			readonly replaced: string
			readonly layout: RowLayout
	  }

/**
 * The rows a member's edit writes, its own redraws `own` and its put-updated rows (`WrittenRows`): one GROUP BY of every
 * source's rows at their key, each tagged by its source, the redraws' scans first, so the statement reads each row once
 * however many sources hold it, never a source again for each row another holds. A column's final value is the one the
 * scan of the family that draws it holds, where that scan redrew the row, else the first source's that holds it
 * (keyset.ts firstByTag), a drawn value never NULL; a row is re-placed where the statement re-places every written row,
 * or where the sequence's scan holds it.
 */
const writtenOf = (
	w: WriteContext,
	ctes: Array<Cte>,
	read: Read,
	own: ReadonlyArray<Redrawn>,
	replacing: Replacing
): WrittenRows => {
	const member = read.member
	const columns = layoutColumns(member.layout)
	const sources = [...own.map((x) => x.scan), ...read.updated]
	if (!isNonEmpty(sources)) {
		defect("a member's writes read its updates")
	}
	const written_ = shapedCte(
		w,
		"written member",
		columns.map((c) => c.key)
	)
	const replaced =
		replacing.kind === "none" ? undefined : w.cx.supply.column(internal("written re-placed"))
	const d = w.cx.supply.relation(internal("written source rows"))
	const tag = w.cx.supply.column(internal("written tag"))
	const values = mapNonEmpty(columns, () => w.cx.supply.column(internal("written source value")))
	const arms = mapNonEmpty(sources, (src, i) => {
		const a = w.cx.supply.relation(internal("written source"))
		return core(
			[
				...columns.map((c) => target(col(a, columnAt(src, c.key)))),
				target(lit.int(i, types.integer))
			],
			[cteRefAs(src.name, a)],
			[]
		)
	})
	/** The source whose value of a column a written row takes: the scan of the family that draws it, else none. */
	const drawerOf = (key: ColumnKey): number =>
		own.findIndex((x) =>
			defined(
				member.families.find((f) => f.family === x.family),
				"a redrawn family"
			).drawn.some((c) => columnKey(c.column) === key)
		)
	/** The sources in the order a written row takes its value of a column from them, its drawer's first. */
	const orderOf = (key: ColumnKey): NonEmptyReadonlyArray<number> => {
		const drawer = drawerOf(key)
		const all = mapNonEmpty(sources, (_, i) => i)
		return drawer < 0 ? all : [drawer, ...all.filter((i) => i !== drawer)]
	}
	const valueAt = (i: number): Expr => col(d, defined(values[i], "a written source value"))
	const keyCount = member.layout.key.length
	ctes.push(
		cte(
			written_.name,
			select(
				grouped(
					core(
						[
							...columns.map((c, i) =>
								targetAs(
									i < keyCount
										? valueAt(i)
										: firstByTag(w, valueAt(i), col(d, tag), orderOf(c.key), c.type),
									columnAt(written_, c.key)
								)
							),
							...(replaced === undefined
								? []
								: [
										targetAs(
											replacing.kind === "sequence"
												? call("bool_or", [
														eq(col(d, tag), lit.int(sources.indexOf(replacing.scan), types.integer))
													])
												: lit.bool(true),
											replaced
										)
									])
						],
						[derived(namedQuery(operandSelect(operandUnionAll(arms)), [...values, tag]), d, false)],
						[]
					),
					member.layout.key.map((_, i) => valueAt(i))
				)
			)
		)
	)
	return replaced === undefined
		? { kind: "inPlace", written: written_ }
		: { kind: "replacing", written: written_, replaced, layout: member.layout }
}

/**
 * A member relation's inserts and updates after its deletions: each written row it re-places inserted again
 * (`Replacing`), and each other redrawn or put-updated row updated in place where any column changes, every column from
 * the family that draws it, else the put, else stored.
 */
const writesOf = (
	w: WriteContext,
	ctes: Array<Cte>,
	read: Read,
	redrawn: ReadonlyArray<Redrawn>,
	barrier: string
): ReadonlyArray<FamilyReturning> => {
	const member = read.member
	const relation = member.relation
	const name = relation.name
	const own = redrawn.filter((x) => x.member === member)
	const replacing = replacingOf(read, redrawn)
	const columns = layoutColumns(member.layout)
	const rows = writtenOf(w, ctes, read, own, replacing)
	const written_ = rows.written
	/** A written row's final value of a column. */
	const finalOf = (a: string, key: ColumnKey): Expr => col(a, columnAt(written_, key))
	/** Whether the statement re-places the written row `a`, where it re-places some. */
	const replacedAt = (a: string): Expr =>
		col(a, rows.kind === "replacing" ? rows.replaced : defect("a written row's re-placing"))
	const out: Array<FamilyReturning> = []
	if (replacing.kind !== "none") {
		const a = w.cx.supply.relation(internal("re-inserted row"))
		const returned = keyFirst(relation).map((field) => ({
			field,
			alias: w.cx.supply.column(internal("re-inserted returned"))
		}))
		const into = w.cx.supply.relation(internal("re-inserted table"))
		const insert = w.cx.supply.relation(internal("family re-insert"))
		ctes.push(
			cte(
				insert,
				storedInsert(lawReach(w, { kind: "edited", member }), {
					with: { kind: "none" },
					alias: { kind: "as", name: into },
					onConflict: { kind: "none" },
					columns: columns.map((c) => installed(w, name, c.column)),
					source: {
						kind: "query",
						query: select(
							provedCore(
								"keyed",
								columns.map((c) =>
									targetAs(
										written(w, finalOf(a, c.key), c.type),
										w.cx.supply.column(internal("re-inserted column"))
									)
								),
								[
									{
										kind: "joins",
										first: cteRefAs(written_.name, a),
										steps: [{ kind: "cross", source: afterDeletions(w, barrier) }]
									}
								],
								replacing.kind === "sequence" ? [replacedAt(a)] : []
							)
						)
					},
					returning: returned.map((x) =>
						targetAs(col(into, w.names.column(name, x.field.name)), x.alias)
					)
				})
			)
		)
		out.push({
			cte: insert,
			columns: returned.map((x) => returnedColumn(col(insert, x.alias), x.field.type, x.alias)),
			relation: name,
			result: insertedResult(relation, [])
		})
	}
	const settable = member.layout.columns.filter((c) => c.settable)
	const [firstSettable, ...restSettable] = settable
	if (firstSettable !== undefined && replacing.kind !== "every") {
		const fields = keyFirst(relation)
		const update = w.cx.supply.relation(internal("family update"))
		const returning = updateReturning(w, relation, fields, update)
		updateWithCopies(
			w,
			ctes,
			lawReach(w, { kind: "edited", member }),
			relation,
			{
				update,
				alias: w.cx.supply.relation(internal("updated table")),
				returning: returning.returning,
				region: drawnRegion(own, name)
			},
			(t) => {
				const a = w.cx.supply.relation(internal("updated row"))
				const value = (c: RowColumn): Expr => written(w, finalOf(a, c.key), c.type)
				return {
					from: [
						{
							kind: "joins",
							first: cteRefAs(written_.name, a),
							steps: [{ kind: "cross", source: afterDeletions(w, barrier) }]
						}
					],
					where: and([
						...mapNonEmpty(relation.primary.fields, (f) =>
							typedEq(
								f.type,
								col(t, w.names.column(name, f.name)),
								col(a, columnAt(written_, fieldColumnKey(f))),
								w.names
							)
						),
						...keyedAmong(w, name, t, written_.name, shapedHeld(relation, written_)),
						...(replacing.kind === "sequence" ? [not(replacedAt(a))] : []),
						or(
							mapNonEmpty([firstSettable, ...restSettable], (c) =>
								not(typedEq(c.type, col(t, installed(w, name, c.column)), value(c), w.names))
							)
						)
					]),
					set: mapNonEmpty([firstSettable, ...restSettable], (c): Assignment => ({
						column: installed(w, name, c.column),
						value: value(c)
					}))
				}
			},
			[]
		)
		out.push({
			cte: update,
			columns: returning.columns,
			relation: name,
			result: updatedResult(relation, fields)
		})
	}
	return out
}

/** A recounted family's last member of each group its owner's recount recounts (`recountLasts`), a row per group: the
 * group's key, its kept count, and the column of each end the family's last axis carries, by the owner field's key. */
export interface Last {
	readonly family: Family
	readonly last: PerGroup & { readonly count: string }
}

/**
 * Each family's last members of the groups of `owner` the statement recounts (`recountOf`), a CTE each pushed onto
 * `ctes`: each group's kept count, and each end, its last member's column at the kept count less one, the scan's where
 * it redrew that slot, else the stored member's, else the end's start for an empty family.
 */
const recountLasts = (
	w: WriteContext,
	ctes: Array<Cte>,
	owner: string,
	list: NonEmptyReadonlyArray<Redrawn>
): NonEmptyReadonlyArray<Last> => {
	const bigint = types.bigint
	return mapNonEmpty(list, (r): Last => {
		const family = r.family
		const memberName = r.member.relation.name
		const ends = familyEnds(family)
		const last = {
			name: w.cx.supply.relation(internal("recount last")),
			group: mapNonEmpty(family.group, () => w.cx.supply.column(internal("recount group"))),
			count: w.cx.supply.column(internal("recount count")),
			columns: new Map(
				ends.map((e) => [e.key, w.cx.supply.column(internal("recount end"))] as const)
			)
		}
		const groupTargets = (alias: string) =>
			mapNonEmpty(last.group, (c, i) =>
				targetAs(col(alias, defined(r.groups.group[i], "a group column")), c)
			)
		/** Whether the group read as `g` is recounted here. */
		const here = (g: string): Expr => col(g, r.groups.recounted)
		/** Whether the stored member read as `m` is in the group read as `g`. */
		const memberInGroup = (m: string, g: string): Expr => {
			const at = (gr: (typeof family.group)[number]): Expr =>
				col(g, defined(r.groups.group[family.group.indexOf(gr)], "a group column"))
			return and([
				...mapNonEmpty(family.group, (gr) =>
					typedEq(
						gr.member.type,
						col(m, w.names.column(memberName, gr.member.name)),
						at(gr),
						w.names
					)
				),
				...heldAmong(w, { cte: r.groups.name, alias: g }, { kind: "group", family, alias: m, at })
			])
		}
		const indexColumn = installed(w, memberName, family.shape.index)
		/** Each arm reads the groups under an alias of its own. */
		const g1 = w.cx.supply.relation(internal("recount group row"))
		const s = w.cx.supply.relation(internal("recount scanned"))
		const g2 = w.cx.supply.relation(internal("recount stored group"))
		const m = w.cx.supply.relation(internal("recount stored last"))
		const g3 = w.cx.supply.relation(internal("recount empty group"))
		const arms: NonEmptyReadonlyArray<SetArm> = [
			provedCore(
				"keyed",
				[
					...groupTargets(g1),
					targetAs(col(g1, r.groups.kept), last.count),
					...ends.map((e) =>
						targetAs(scannedValue(w, family.member, readAt(s, r.scan), e.to), columnAt(last, e.key))
					)
				],
				[
					join(
						cteRefAs(r.groups.name, g1),
						cteRefAs(r.scan.name, s),
						and([
							sameGroupExprs(
								w.names,
								family,
								scanGroup(family, r.scan).map((c) => col(s, c)),
								g1,
								r.groups.group
							),
							eq(col(s, r.scan.slot), binary("-", col(g1, r.groups.kept), lit.int(1, bigint)))
						])
					)
				],
				[here(g1)]
			),
			provedCore(
				"keyed",
				[
					...groupTargets(g2),
					targetAs(col(g2, r.groups.kept), last.count),
					...ends.map((e) =>
						targetAs(col(m, installed(w, memberName, e.to)), columnAt(last, e.key))
					)
				],
				[
					join(
						cteRefAs(r.groups.name, g2),
						lawTable(w, { kind: "member", family }, m),
						and([
							memberInGroup(m, g2),
							eq(col(m, indexColumn), binary("-", col(g2, r.groups.kept), lit.int(1, bigint)))
						])
					)
				],
				[
					here(g2),
					not({
						kind: "isTrue",
						expr: ge(
							binary("-", col(g2, r.groups.kept), lit.int(1, bigint)),
							col(g2, r.groups.first)
						)
					})
				]
			),
			provedCore(
				"keyed",
				[
					...groupTargets(g3),
					targetAs(col(g3, r.groups.kept), last.count),
					...ends.map((e) => targetAs(endStart(w, family, e, owner), columnAt(last, e.key)))
				],
				[cteRefAs(r.groups.name, g3)],
				[here(g3), eq(col(g3, r.groups.kept), lit.int(0, bigint))]
			)
		]
		ctes.push(cte(last.name, select(unionAll("disjoint", arms))))
		return { family, last }
	})
}

/** The arm of a family's recounted groups (`Last`): each group's owner row joined by the key its group names, by index. */
const recountArm = (w: WriteContext, owner: RelationInfo, x: Last): KeyArm => {
	const l = w.cx.supply.relation(internal("recount source"))
	const owned = w.cx.supply.relation(internal("recounted owner key"))
	return {
		held: { cte: x.last.name, alias: l },
		hops: [
			{
				kind: "key",
				relation: owner,
				alias: owned,
				at: (f) =>
					col(
						l,
						defined(
							x.last.group[x.family.group.findIndex((g) => g.owner.name === f.name)],
							`the recount source's column of ${f.name}`
						)
					)
			}
		],
		where: [],
		key: storedKey(w, { kind: "key", relation: owner }, owned)
	}
}

/** The source of a family's last members (`Last`) at their owner rows (keyset.ts MergedSource), drawing its count and
 * each end its last axis carries. */
const lastSource = (w: WriteContext, owner: RelationInfo, l: Last): MergedSource =>
	reachedSource(
		recountArm(w, owner, l),
		new Map([[fieldColumnKey(l.family.count), l.last.count], ...l.last.columns])
	)

/**
 * The recount of a mutable owner relation's touched groups no later statement recounts (see the header): each
 * family's count, the kept count, and each end, its last member's column at the kept count less one (`recountLasts`);
 * one UPDATE of the owner rows whose count or an end changes, each row's every recounted column read once from one
 * GROUP BY of every family's last members at their owner rows (keyset.ts mergedSources), as a merged write reads them
 * (`mergedWrite`): a family's own where it recounts a group of the row, else the stored column.
 */
const recountOf = (
	w: WriteContext,
	ctes: Array<Cte>,
	owner: RelationInfo,
	list: NonEmptyReadonlyArray<Redrawn>,
	barrier: string
): FamilyReturning => {
	const name = owner.name
	const lasts = recountLasts(w, ctes, name, list)
	const sources = mapNonEmpty(lasts, (l) => lastSource(w, owner, l))
	/** Each owner column a family's last members set, a cell of their source, by the last members' column of it. */
	const cells = new Map(
		lasts.flatMap((l, i) =>
			recountedColumns(name, l).map(
				({ field, column }) =>
					[
						column,
						{
							key: fieldColumnKey(field),
							stored: w.names.column(name, field.name),
							type: field.type,
							by: [defined(sources[i], "a recounted family's source")],
							value: w.cx.supply.column(internal("merged source value")),
							column: w.cx.supply.column(internal("merged value"))
						} satisfies MergedCell
					] as const
			)
		)
	)
	const keyset = mergedSources(w, ctes, owner, sources, [], [...cells.values()], { kind: "none" })
	return recountUpdate(w, ctes, owner, lasts, (o) => {
		const b = w.cx.supply.relation(internal("recount after deletions"))
		const k = w.cx.supply.relation(internal("recounted key"))
		return {
			from: [cteRefAs(barrier, b), cteRefAs(keyset.name, k)],
			at: and([keyedAt(w, k, keyset, o), ...keysetAmong(w, keyset, o)]),
			value: (_, column) => col(k, defined(cells.get(column), "a recounted column's cell").column)
		}
	})
}

/**
 * A family statement whose writes of one relation would otherwise be several updates that may meet at a row, which
 * PostgreSQL updates once (sql/regions.ts), its updates of each relation merged into one (`mergedWrite`): each relation
 * it updates, its writes' relations in the order the statement reads them as their writes leave them, each after every
 * relation whose copies into it feed a column its own copy hops carry (copies.ts copyOrder), with the copy hops its one
 * write fires (copies.ts CopyNode).
 */
interface Merging {
	readonly order: ReadonlyArray<CopyNode>
}

/**
 * The writes a family statement makes beside its members' (`EditedMember`) that its merged writes set too (`Merging`),
 * as `mergingOf` reads them, naming nothing: the owner relations whose put's payload it writes, at the payload's fields
 * (write/frontend/schedule.ts FoldedPut), the member relations whose families' seams it sets, the families whose owners'
 * groups it recounts, and each redraw of the stored members of the groups a family's appends draw whole, by its relation
 * and the columns it sets (write/family/additions.ts, its folded puts and its appends' seams, recounts and redraws).
 */
export interface OtherWriters {
	readonly puts: ReadonlyArray<{
		readonly relation: RelationInfo
		readonly fields: NonEmptyReadonlyArray<LawField>
	}>
	readonly seams: ReadonlyArray<RelationInfo>
	readonly recounts: ReadonlyArray<Family>
	readonly redraws: ReadonlyArray<{
		readonly relation: RelationInfo
		readonly columns: NonEmptyReadonlyArray<RowColumn>
	}>
}

/**
 * A redraw of a member relation's stored members, those of the groups one of its families' appends draw whole
 * (write/family/additions.ts redrawnUpdate): the family, its scan, which holds each stored member it draws again at its
 * group and its own slot, and the columns the redraw sets, each settable one the family draws.
 */
export interface WholeRedraw {
	readonly family: Family
	readonly scan: Scanned
	readonly columns: NonEmptyReadonlyArray<RowColumn>
}

/**
 * The statement's other writes (`OtherWriters`) as it names them, which a merged write sets: each member relation's
 * seams (written.ts Seam) and redraws (`WholeRedraw`), each owner relation's recounted families' last members (`Last`),
 * and each owner relation's folded put (`FoldedFacts`), by the relation's name.
 */
interface OtherWrites {
	readonly seams: ReadonlyMap<string, NonEmptyReadonlyArray<Seam>>
	readonly lasts: ReadonlyMap<string, NonEmptyReadonlyArray<Last>>
	readonly redraws: ReadonlyMap<string, NonEmptyReadonlyArray<WholeRedraw>>
	readonly puts: ReadonlyMap<string, FoldedFacts>
}

/** A put whose payload a family statement's merged write of its owner sets (write/frontend/schedule.ts FoldedPut): the
 * put's facts, keyed by the owner's primary key, and the payload's fields, which the write sets from them at the stored
 * row at each fact's key. */
interface FoldedFacts {
	readonly kind: "folded"
	readonly facts: Shaped
	readonly fields: NonEmptyReadonlyArray<LawField>
	/** The put's own reach (write/stored.ts): the write sets its payload only over a stored owner it holds, and its
	 * target guard refuses each fact whose stored owner lies outside it. */
	readonly reach: ActionReach
}

/** `source` held to `reach` at the stored row it reaches (write/stored.ts heldAt): a folded put's payload set only over
 * the owners its entry and its claims hold. */
const heldSource = (w: WriteContext, reach: ActionReach, source: MergedSource): MergedSource => ({
	...source,
	arm: { ...source.arm, where: [...source.arm.where, ...heldAt(w, reach, source.row)] }
})

/** A relation's folded put (`FoldedFacts`) as its merged write reads it, or none where no put of it is folded into the statement. */
type MergedPut = FoldedFacts | { readonly kind: "none" }

/** The payload fields a merged write sets of its relation's folded put (`MergedPut`): the put's, none where none is. */
const putFields = (put: MergedPut): ReadonlyArray<LawField> => {
	switch (put.kind) {
		case "folded":
			return put.fields
		case "none":
			return []
	}
}

/**
 * How a family statement writes each relation: merged, its merge (`Merging`) and the other writes it sets
 * (`OtherWrites`); or apart, each write a statement of its own (`mergingOf`).
 */
export type Merged =
	| { readonly kind: "merged"; readonly merging: Merging; readonly other: OtherWrites }
	| { readonly kind: "apart" }

/** A family statement that writes each relation apart (`Merged`). */
export const writtenApart: Merged = { kind: "apart" }

/** The columns a member's own update in place sets (`writesOf`): every settable column, none where the statement
 * re-places every row it writes. */
const ownSettable = (member: EditedMember): ReadonlyArray<RowColumn> =>
	replacingKind(member) === "every" ? [] : member.layout.columns.filter((c) => c.settable)

/**
 * The columns a member's own update in place may change (`ownSettable`): a caller's or an instant field only where its
 * puts state it, since a refill changes copies alone and a redraw drawn and accumulated columns alone (`refilled`).
 */
const ownChanging = (member: EditedMember): ReadonlyArray<RowColumn> => {
	const stated = putStated(member.edits)
	return ownSettable(member).filter(
		(c) =>
			c.column.kind === "law" ||
			(c.column.field.writing.kind !== "caller" && c.column.field.writing.kind !== "instant") ||
			stated.has(c.key)
	)
}

/**
 * Whether a family statement over `members` merges its writes of each relation (`Merging`), and their order, by its
 * members' edits and families, the statement's `other` writers and the schema's copy hops alone, naming nothing. A
 * relation's writes are its members' own update in place (`writesOf`), its families' seams (written.ts seamUpdate), its
 * recount as an owner (`recountOf`), the seams, the recount, each redraw and the put's payload the statement's other
 * writes set (`OtherWriters`), and the copies its owners' writes carry into it (copies.ts copyWrites), each a write of the
 * relation's own, the copy updates each of the statement's writes fires unmerged one write of each relation they reach,
 * however many of their hops reach it (copies.ts copyFlow); it is merged where it has two of them, but a lone family's
 * own update and its seams where its rows are only the ones its deletes redraw, which its drawn rows' region holds apart
 * from its seams' (`drawnRegion`), or where it re-places rows and its seams, recount, redraws or copies may write one of
 * them, which its re-insert must then read (`mergedWrite`). A statement merges every relation where any one is merged,
 * in its copies' order (copies.ts copyOrder).
 */
export const mergingOf = (
	w: WriteContext,
	members: ReadonlyArray<EditedMember>,
	relations: ReadonlyMap<string, RelationInfo>,
	other: OtherWriters
): Merging | undefined => {
	interface Entry {
		readonly relation: RelationInfo
		/** The member the statement edits of the relation, or none, a relation only its other writes reach. */
		readonly edited:
			| { readonly kind: "edited"; readonly member: EditedMember }
			| { readonly kind: "unedited" }
		/** The families whose groups of the relation's rows the statement recounts, its members' (`recountOf`) and its
		 * other writes' (`OtherWriters`). */
		readonly recount: Array<Family>
		readonly otherRecount: Array<Family>
		/** The copy hops the relation's writes fire. */
		readonly fired: Array<FiredHop>
	}
	const entries = new Map<string, Entry>()
	const entryOf = (relation: RelationInfo): Entry =>
		entries.getOrInsertComputed(relation.name, () => ({
			relation,
			edited: { kind: "unedited" },
			recount: [],
			otherRecount: [],
			fired: []
		}))
	for (const member of members) {
		if (entries.has(member.relation.name)) {
			defect(`a family statement that edits ${member.relation.name} twice`)
		}
		entries.set(member.relation.name, {
			relation: member.relation,
			edited: { kind: "edited", member },
			recount: [],
			otherRecount: [],
			fired: []
		})
	}
	const ownerOf = (family: Family): RelationInfo =>
		defined(relations.get(family.owner.name), `the owner relation ${family.owner.name}`)
	for (const member of members) {
		for (const { family } of member.families) {
			if (family.owner.mutable && !isTree(family)) {
				entryOf(ownerOf(family)).recount.push(family)
			}
		}
	}
	for (const p of other.puts) {
		entryOf(p.relation)
	}
	for (const relation of other.seams) {
		entryOf(relation)
	}
	for (const r of other.redraws) {
		entryOf(r.relation)
	}
	for (const family of other.recounts) {
		entryOf(ownerOf(family)).otherRecount.push(family)
	}
	/** Which columns of `relation` a write that sets `columns` may change, a generated one whose inputs it sets among them
	 * (ir/copies.ts changesThrough). */
	const changesOf = (
		relation: RelationInfo,
		columns: ReadonlyArray<NativeColumn>
	): ((column: NativeColumn) => boolean) => {
		const set = new Set(columns.map((c) => installed(w, relation.name, c)))
		return changesThrough(relation, (c) => set.has(installed(w, relation.name, c)))
	}
	/** Adds the copy hops a write of the entry's relation that may change `changes` fires, but `drawn`'s. */
	const fire = (
		entry: Entry,
		changes: (column: NativeColumn) => boolean,
		drawn: ReadonlyArray<Family>
	): void => {
		appendAll(entry.fired, firedHops(w, entry.relation.name, changes, drawn))
	}
	/** The copy updates the statement's writes would fire unmerged, each write's one UPDATE of each relation its copies
	 * reach (copies.ts copyWrites), counted by the relation's name. */
	const unmerged = new Map<string, number>()
	const cascade = (
		relation: RelationInfo,
		changes: (column: NativeColumn) => boolean,
		drawn: ReadonlyArray<Family>
	): void => {
		const flow = copyFlow(w, [{ relation, fired: firedHops(w, relation.name, changes, drawn) }])
		for (const node of flow) {
			const into = node.relation.name
			if (flow.some((n) => firesInto(n, into))) {
				unmerged.set(into, (unmerged.get(into) ?? 0) + 1)
			}
		}
	}
	for (const entry of entries.values()) {
		const name = entry.relation.name
		const edited = entry.edited
		if (edited.kind === "edited" && isNonEmpty(ownSettable(edited.member))) {
			cascade(
				entry.relation,
				changesOf(
					entry.relation,
					ownSettable(edited.member).map((c) => c.column)
				),
				[]
			)
			fire(
				entry,
				changesOf(
					entry.relation,
					ownChanging(edited.member).map((c) => c.column)
				),
				[]
			)
		}
		/** Its other writes' redraws (`OtherWriters`), each one update unmerged, each firing the copies of every column it
		 * sets (write/family/additions.ts redrawnUpdate). */
		const redraws = other.redraws.filter((r) => r.relation.name === name)
		for (const r of redraws) {
			const changes = changesOf(
				entry.relation,
				r.columns.map((c) => c.column)
			)
			cascade(entry.relation, changes, [])
			fire(entry, changes, [])
		}
		for (const p of other.puts.filter((q) => q.relation.name === name)) {
			const changes = changesOf(
				entry.relation,
				p.fields.map((field) => ({ kind: "field", field }) as const)
			)
			cascade(entry.relation, changes, [])
			fire(entry, changes, [])
		}
		/** Its members' recount and its other writes' (`OtherWriters`), each one update unmerged, each firing the copies of
		 * its own counts and ends but along its own families. */
		const recounts = [entry.recount, entry.otherRecount]
		for (const recount of recounts) {
			if (!isNonEmpty(recount)) {
				continue
			}
			const counted = new Set(
				recount.flatMap((f) =>
					[f.count, ...endColumns(f)].map((field) => installed(w, name, { kind: "field", field }))
				)
			)
			const changes = changesThrough(entry.relation, (c) => counted.has(installed(w, name, c)))
			fire(entry, changes, recount)
			cascade(entry.relation, changes, recount)
		}
	}
	/** The relations the statement's writes write, each once with the copy hops it fires, and the ones their copies
	 * reach. */
	const flow = copyFlow(
		w,
		[...entries.values()].map((e) => ({ relation: e.relation, fired: e.fired }))
	)
	for (const node of flow) {
		entryOf(node.relation)
	}
	const merges = [...entries.values()].some((entry) => {
		const edited = entry.edited
		const own = edited.kind === "edited" && isNonEmpty(ownSettable(edited.member))
		const seam =
			edited.kind === "edited" && edited.member.families.some((f) => f.family.owner.mutable)
		const recount = isNonEmpty(entry.recount)
		const otherSeam = other.seams.some((r) => r.name === entry.relation.name)
		const otherRecount = isNonEmpty(entry.otherRecount)
		const otherRedraws = other.redraws.filter((r) => r.relation.name === entry.relation.name).length
		const put = other.puts.some((p) => p.relation.name === entry.relation.name)
		const copies = unmerged.get(entry.relation.name) ?? 0
		const writes =
			[own, seam, recount, otherSeam, otherRecount, put].filter((x) => x).length +
			otherRedraws +
			copies
		/** A lone family's seams, which no row its update in place writes may be: its written rows are only the ones its
		 * deletes redraw, from the slot after each seam on. */
		const seamApart =
			edited.kind === "edited" &&
			edited.member.families.length === 1 &&
			(edited.member.edits.kind === "refilled" || edited.member.edits.kind === "deletes") &&
			waysOf(edited.member).length === 0
		const reinserts = edited.kind === "edited" && replacingKind(edited.member) !== "none"
		return (
			(writes >= 2 && !(writes === 2 && own && seam && seamApart)) ||
			(reinserts &&
				(recount ||
					otherRecount ||
					otherSeam ||
					put ||
					otherRedraws > 0 ||
					copies > 0 ||
					(seam && !seamApart)))
		)
	})
	if (!merges) {
		return undefined
	}
	return { order: copyOrder(flow) }
}

/**
 * The arm of the stored members a redraw draws again (`WholeRedraw`), at their keys: each member of a group its scan
 * draws at the slot the scan drew it at, its own, by its family's group, as every other reach of a family's members is,
 * none an appended row's. A scan's rows are its union of stored and appended members, whose keys bind none of the
 * stored rows' fields.
 */
const redrawArm = (w: WriteContext, relation: RelationInfo, r: WholeRedraw): KeyArm => {
	const family = r.family
	const h = w.cx.supply.relation(internal("redrawn scan row"))
	const m = w.cx.supply.relation(internal("redrawn stored member"))
	return {
		held: { cte: r.scan.name, alias: h },
		hops: [
			{
				kind: "group",
				family,
				alias: m,
				at: (pair) =>
					col(h, defined(scanGroup(family, r.scan)[family.group.indexOf(pair)], "a redrawn group"))
			}
		],
		where: [eq(col(m, installed(w, relation.name, family.shape.index)), col(h, r.scan.slot))],
		key: storedKey(w, { kind: "key", relation }, m)
	}
}

/**
 * What a relation's merged write sets (`mergedWrite`) beside the copies its owners' writes carry into it (`CopyInto`):
 * where the statement edits it, its member's read and own redraws (`writesOf`); its families' seams (written.ts
 * seamUpdate), its members' and its other writes' (`OtherWrites`); its redrawn families of mutable owners it owns, which
 * the statement recounts (`recountOf`); and the last members of the groups its other writes recount, the stored members
 * its other writes draw whole and the put whose payload they write (`OtherWrites`).
 */
interface MergedSources {
	readonly relation: RelationInfo
	readonly edited:
		| { readonly kind: "edited"; readonly read: Read; readonly own: ReadonlyArray<Redrawn> }
		| { readonly kind: "unedited" }
	readonly seams: ReadonlyArray<Seam>
	readonly recounted: ReadonlyArray<Redrawn>
	readonly lasts: ReadonlyArray<Last>
	readonly redraws: ReadonlyArray<WholeRedraw>
	readonly put: MergedPut
}

/** A column a merged write sets: its installed name and its type. */
interface MergedColumn {
	readonly column: string
	readonly type: ScalarType
}

/**
 * The parts of a relation's merged write (`MergedSources`) its statement builds once, however often it reads the rows
 * they reach (`mergedRows`): the columns its member's own update in place sets (`ownSettable`); its member's written rows
 * where it writes some (`writtenOf`), and their layout where it re-places some; each family's seams whose successor
 * changes (written.ts seamRows); each recounted family's last members (`Last`), its own (`recountLasts`) and its other
 * writes'; and its other writes' redraws and folded put.
 */
export interface MergedPrep {
	readonly relation: RelationInfo
	readonly settable: ReadonlyArray<RowColumn>
	readonly own: WrittenRows | { readonly kind: "none" }
	readonly seams: ReadonlyArray<SeamRows>
	readonly lasts: ReadonlyArray<Last>
	readonly redraws: ReadonlyArray<WholeRedraw>
	readonly put: MergedPut
}

/** The parts of a relation's merged write its statement builds once (`MergedPrep`), each a CTE pushed onto `ctes`. */
const mergedPrep = (w: WriteContext, ctes: Array<Cte>, x: MergedSources): MergedPrep => {
	const relation = x.relation
	const name = relation.name
	const edited = x.edited
	const replacing: Replacing =
		edited.kind === "unedited" ? { kind: "none" } : replacingOf(edited.read, edited.own)
	const settable = edited.kind === "unedited" ? [] : ownSettable(edited.read.member)
	const own =
		edited.kind === "edited" && (isNonEmpty(settable) || replacing.kind !== "none")
			? writtenOf(w, ctes, edited.read, edited.own, replacing)
			: ({ kind: "none" } as const)
	/** Each family's seams whose successor changes, a CTE each at the member's key and successor. */
	const seams = isNonEmpty(x.seams)
		? seamParts(w, x.seams).map((p) => seamRows(w, ctes, relation, p))
		: []
	const lasts: ReadonlyArray<Last> = [
		...(isNonEmpty(x.recounted) ? recountLasts(w, ctes, name, x.recounted) : []),
		...x.lasts
	]
	if (new Set(lasts.map((l) => familyKey(l.family.id))).size !== lasts.length) {
		defect(`a merged write of ${name} that recounts a family twice`)
	}
	return {
		relation,
		settable,
		own,
		seams,
		lasts,
		redraws: x.redraws,
		put: x.put
	}
}

/**
 * The rows a relation's merged write writes (`mergedRows`): a CTE of a row for each row any of its sources reaches, at
 * each of its columns the row's value (`rows`); the columns the write may set, each once, by key (`set`); and the
 * columns of the row's flags, where the write reads them: whether the statement re-places it (`replaced`), whether its
 * facts change (`factsChange`), whether a recount changes its count or an end, its facts aside (`countChange`), and,
 * where the write sets a folded put's payload, whether the write updates it (`updates`).
 */
interface MergedRows {
	readonly kind: "rows"
	readonly rows: Shaped
	readonly set: ReadonlyMap<ColumnKey, MergedColumn>
	readonly replaced: RowFlag
	readonly factsChange: RowFlag
	readonly countChange: RowFlag
	readonly updates: RowFlag
}

/** A flag of a merged write's rows (`MergedRows`): its column, where the write reads it, or none. */
type RowFlag =
	| { readonly kind: "flagged"; readonly column: string }
	| { readonly kind: "unflagged" }

/** A flag the write does not read (`RowFlag`). */
const unflagged: RowFlag = { kind: "unflagged" }

/**
 * The rows of a relation the parts of its merged write (`MergedPrep`) and the copies into it `copies` reach, as the write
 * writes them (`MergedRows`), a CTE pushed onto `ctes`; none where no source reaches a row: its member's written rows,
 * each family's seam whose successor changes, each recounted group's owner, each stored member a family's appends draw
 * whole, each member whose copy an owner write changed (`CopyInto`), and each row a folded put writes, every source's
 * rows read once at their stored rows' keys by one GROUP BY (`mergedSources`) and each key joined to its stored row,
 * each column at its final value: the first of a changed copy, a seam's successor, a recount's count or end, a redraw's
 * drawn value, a folded put's payload, the member's own final value where the statement writes the row, and the stored
 * one (`merged row`).
 */
const mergedRows = (
	w: WriteContext,
	ctes: Array<Cte>,
	prep: MergedPrep,
	copies: ReadonlyArray<CopyInto>
): MergedRows | { readonly kind: "noRow" } => {
	const { relation, settable, own, seams, lasts, put } = prep
	const name = relation.name
	const pkKeys = mapNonEmpty(relation.primary.fields, (f) => fieldColumnKey(f))
	const ownSources =
		own.kind === "none" ? [] : [keyedSource(w, relation, own.written, own.written.columns)]
	const seamSources = seams.map((s) => seamSource(w, relation, s))
	const lastSources = lasts.map((l) => lastSource(w, relation, l))
	const copySources = copies.map((c) => copySource(w, relation, c))
	const redraws = prep.redraws.map((r) => ({
		columns: r.columns,
		source: reachedSource(
			redrawArm(w, relation, r),
			new Map(r.columns.map((c) => [c.key, columnAt(r.scan, c.key)] as const))
		)
	}))
	const redrawSources = redraws.map((r) => r.source)
	/** The folded put's facts at the stored rows at their keys, drawing its payload (`FoldedFacts`). */
	const putSources =
		put.kind === "none"
			? []
			: [
					heldSource(
						w,
						put.reach,
						keyedSource(
							w,
							relation,
							put.facts,
							new Map(
								put.fields.map(
									(f) => [fieldColumnKey(f), columnAt(put.facts, fieldColumnKey(f))] as const
								)
							)
						)
					)
				]
	const sources = [
		...ownSources,
		...seamSources,
		...lastSources,
		...copySources,
		...redrawSources,
		...putSources
	]
	if (!isNonEmpty(sources)) {
		return { kind: "noRow" }
	}
	/** The columns the write may set, each once, by key. */
	const set = new Map<ColumnKey, MergedColumn>()
	const setAt = (key: ColumnKey, column: string, type: ScalarType): void => {
		if (!set.has(key)) {
			set.set(key, { column, type })
		}
	}
	for (const c of settable) {
		setAt(c.key, installed(w, name, c.column), c.type)
	}
	for (const s of seams) {
		setAt(s.key, s.part.next, s.part.f.count.type)
	}
	/** The owner columns the recounts set: each family's count and ends. */
	const counted: Array<MergedColumn & { readonly key: ColumnKey }> = []
	for (const l of lasts) {
		for (const { field: f } of recountedColumns(name, l)) {
			const key = fieldColumnKey(f)
			setAt(key, w.names.column(name, f.name), f.type)
			if (!counted.some((c) => c.key === key)) {
				counted.push({ key, column: w.names.column(name, f.name), type: f.type })
			}
		}
	}
	for (const c of copies) {
		for (const copy of c.fired.copies) {
			setAt(columnKey(copy.from), installed(w, name, copy.from), copy.type)
		}
	}
	for (const r of redraws) {
		for (const c of r.columns) {
			setAt(c.key, installed(w, name, c.column), c.type)
		}
	}
	for (const f of putFields(put)) {
		setAt(fieldColumnKey(f), w.names.column(name, f.name), f.type)
	}
	if (pkKeys.some((key) => set.has(key))) {
		defect(`a merged write of ${name} that sets its key`)
	}
	const k = w.cx.supply.relation(internal("merged key"))
	const t = w.cx.supply.relation(internal("merged stored row"))
	/** The cells the write reads of its sources (`MergedCell`), each once by its column and the sources that draw it. */
	const cells = new Map<string, MergedCell>()
	/**
	 * A column's value at the row as the first of `by` that reaches it draws it, else the stored row's column `stored`,
	 * a cell of the sources (`mergedSources`); the stored row's column itself where none of `by` draws it.
	 */
	const sourced = (
		key: ColumnKey,
		stored: string,
		type: ScalarType,
		by: ReadonlyArray<MergedSource>
	): Expr => {
		if (!isNonEmpty(by)) {
			return col(t, stored)
		}
		const id = [key, ...by.map((s) => sources.indexOf(s))].join(" ")
		const cell = cells.getOrInsertComputed(id, () => ({
			key,
			stored,
			type,
			by,
			value: w.cx.supply.column(internal("merged source value")),
			column: w.cx.supply.column(internal("merged value"))
		}))
		return col(k, cell.column)
	}
	/** A column's final value: the first value another write draws of it, a changed copy, a seam's successor, a recount's
	 * count or end, a redraw's drawn value, a folded put's payload, else the member's own final value where the statement
	 * writes the row, else the stored one. */
	const finalOf = (key: ColumnKey, s: MergedColumn): Expr =>
		sourced(
			key,
			s.column,
			s.type,
			[
				...copySources,
				...seamSources,
				...lastSources,
				...redrawSources,
				...putSources,
				...ownSources
			].filter((source) => source.draws.has(key))
		)
	/** A column's value as the member's written row holds it where the statement writes the row, else the stored one. */
	const ownOf = (key: ColumnKey, stored: string, type: ScalarType): Expr =>
		sourced(
			key,
			stored,
			type,
			ownSources.filter((source) => source.draws.has(key))
		)
	const storedAt = (field: LawField): Expr => col(t, w.names.column(name, field.name))
	const keys: Array<ColumnKey> = []
	for (const key of [
		...(own.kind === "replacing" ? layoutKeys(own.layout) : pkKeys),
		...set.keys()
	]) {
		if (!keys.includes(key)) {
			keys.push(key)
		}
	}
	const rows = shapedCte(w, "merged row", keys)
	const layoutAt = new Map(
		(own.kind === "replacing" ? layoutColumns(own.layout) : []).map((c) => [c.key, c] as const)
	)
	/**
	 * A column's value in the merged row: a field of the key the stored row's own, which binds whatever the read of that
	 * row binds, the written row's being equal by their join; a column the write sets its final value; any other the
	 * written row's.
	 */
	const valueAt = (key: ColumnKey): Expr => {
		const keyField = relation.primary.fields.find((f) => fieldColumnKey(f) === key)
		if (keyField !== undefined) {
			return storedAt(keyField)
		}
		const s = set.get(key)
		if (s !== undefined) {
			return finalOf(key, s)
		}
		const c = defined(layoutAt.get(key), `the written rows of ${name} at ${key}`)
		return ownOf(key, installed(w, name, c.column), c.type)
	}
	/** Whether the row is one the statement re-places, false for every other. */
	const replaced: MergedReplacing =
		own.kind !== "replacing"
			? { kind: "none" }
			: {
					kind: "replacing",
					source: defined(ownSources[0], `the written rows of ${name}`),
					held: own.replaced,
					value: w.cx.supply.column(internal("merged source re-placed")),
					column: w.cx.supply.column(internal("merged re-placed"))
				}
	const replacedFlag =
		replaced.kind === "none"
			? undefined
			: {
					alias: w.cx.supply.column(internal("merged re-placed row")),
					value: col(k, replaced.column)
				}
	/** A column a write sets at `value` changes from the stored row's. */
	const changes = (c: RowColumn, value: (column: string) => Expr): Expr => {
		const column = installed(w, name, c.column)
		return not(factFieldEq(c.type, col(t, column), value(column), w.names))
	}
	/** Whether the row's facts change: a column the member's own final value sets, as its own update in place tests
	 * (`writesOf`), one a redraw sets at the value it draws, as its update in place tests (write/family/additions.ts
	 * redrawnUpdate), or a field of a folded put's payload, as the put's own UPDATE would test (write/put/choose.ts
	 * OwnerPayload); none where the write sets none of them. */
	const factsChanges = (): Expr | undefined => {
		const changed = [
			...settable.map((c) => changes(c, (column) => ownOf(c.key, column, c.type))),
			...redraws.flatMap((r) =>
				r.columns.map((c) => changes(c, (column) => sourced(c.key, column, c.type, [r.source])))
			),
			...putFields(put).map((field) => {
				const column = w.names.column(name, field.name)
				return not(
					factFieldEq(
						field.type,
						col(t, column),
						sourced(fieldColumnKey(field), column, field.type, putSources),
						w.names
					)
				)
			})
		]
		return isNonEmpty(changed) ? or(changed) : undefined
	}
	const factsChanged = factsChanges()
	const factsChange =
		factsChanged === undefined
			? undefined
			: { alias: w.cx.supply.column(internal("merged facts change")), value: factsChanged }
	/** Whether a recount changes the row's count or an end, a row whose facts change aside. */
	const countChange = isNonEmpty(counted)
		? {
				alias: w.cx.supply.column(internal("merged count change")),
				value: (): Expr => {
					const counts = or(
						mapNonEmpty(counted, (c) =>
							not(factFieldEq(c.type, col(t, c.column), finalOf(c.key, c), w.names))
						)
					)
					const facts = factsChanges()
					return facts === undefined ? counts : and([counts, not(facts)])
				}
			}
		: undefined
	/** Where the write sets a folded put's payload, whether it updates the row: a column it sets changes from the stored
	 * row's, as its UPDATE tests; the guard of the put's targets reads it (`mergedWrite`). */
	const updates =
		put.kind === "none"
			? undefined
			: {
					alias: w.cx.supply.column(internal("merged row updated")),
					value: (): Expr => {
						const [first, ...rest] = [...set]
						if (first === undefined) {
							return defect(`a merged write of ${name} that sets a put's payload and no column`)
						}
						return or(
							mapNonEmpty([first, ...rest], ([key, s]) =>
								not(factFieldEq(s.type, col(t, s.column), finalOf(key, s), w.names))
							)
						)
					}
				}
	const targets = [
		...keys.map((key) => targetAs(valueAt(key), columnAt(rows, key))),
		...(replacedFlag === undefined ? [] : [targetAs(replacedFlag.value, replacedFlag.alias)]),
		...(factsChange === undefined ? [] : [targetAs(factsChange.value, factsChange.alias)]),
		...(countChange === undefined ? [] : [targetAs(countChange.value(), countChange.alias)]),
		...(updates === undefined ? [] : [targetAs(updates.value(), updates.alias)])
	]
	const keyset = mergedSources(w, ctes, relation, sources, [], [...cells.values()], replaced)
	ctes.push(
		cte(
			rows.name,
			select(
				provedCore(
					"keyed",
					targets,
					[
						{
							kind: "joins",
							first: cteRefAs(keyset.name, k),
							steps: [
								{
									kind: "on",
									source: lawTable(w, { kind: "merged", prep }, t),
									on: and([keyedAt(w, k, keyset, t), ...keysetAmong(w, keyset, t)])
								}
							]
						}
					],
					[]
				)
			)
		)
	)
	return {
		kind: "rows",
		rows,
		set,
		replaced:
			replacedFlag === undefined ? unflagged : { kind: "flagged", column: replacedFlag.alias },
		factsChange:
			factsChange === undefined ? unflagged : { kind: "flagged", column: factsChange.alias },
		countChange:
			countChange === undefined ? unflagged : { kind: "flagged", column: countChange.alias },
		updates: updates === undefined ? unflagged : { kind: "flagged", column: updates.alias }
	}
}

/**
 * The rows of `relation` its merged write leaves, as the copy hops `fired` it fires read them (copies.ts OwnerLeft): each
 * of its merged rows (`MergedRows`) the statement does not re-place, joined to its stored row at its key, each column the
 * write sets at its merged value. A re-placed row is inserted again, which no copy write reads.
 */
const mergedLeft = (
	w: WriteContext,
	ctes: Array<Cte>,
	prep: MergedPrep,
	fired: NonEmptyReadonlyArray<FiredHop>,
	merged: MergedRows
): OwnerLeft =>
	ownerLeft(w, ctes, lawReach(w, { kind: "merged", prep }), prep.relation, fired, (t) => {
		const r = w.cx.supply.relation(internal("merged left row"))
		return {
			at: (key) => (merged.set.has(key) ? col(r, columnAt(merged.rows, key)) : undefined),
			reach: () => ({
				from: [cteRefAs(merged.rows.name, r)],
				where: [
					...joinedAtKey(
						w,
						prep.relation.name,
						t,
						{ name: merged.rows.name, at: r },
						shapedHeld(prep.relation, merged.rows)
					),
					...(merged.replaced.kind === "unflagged" ? [] : [not(col(r, merged.replaced.column))])
				]
			})
		}
	})

/**
 * The writes of one relation of a merging statement (`Merging`), after its deletions, each row the statement writes
 * written once, at its merged row (`MergedRows`): each written row the statement re-places inserted again at those
 * values, and each other row updated in place by one UPDATE where any column changes, which returns the rows whose own
 * or redrawn columns change as the facts of its own update and its redraws (`writesOf`, write/family/additions.ts
 * redrawnUpdate), and each other row whose count or an end changes as a recount's counts (`recountOf`).
 */
const mergedWrite = (
	w: WriteContext,
	ctes: Array<Cte>,
	prep: MergedPrep,
	merged: MergedRows,
	barrier: string
): ReadonlyArray<FamilyReturning> => {
	const { relation, own, lasts, put } = prep
	const name = relation.name
	const rows = merged.rows
	const returnings: Array<FamilyReturning> = []
	if (own.kind === "replacing") {
		const flag =
			merged.replaced.kind === "flagged"
				? merged.replaced.column
				: defect(`the re-placed rows of ${name}`)
		const columns = layoutColumns(own.layout)
		const a = w.cx.supply.relation(internal("re-inserted row"))
		const returned = keyFirst(relation).map((field) => ({
			field,
			alias: w.cx.supply.column(internal("re-inserted returned"))
		}))
		const into = w.cx.supply.relation(internal("re-inserted table"))
		const insert = w.cx.supply.relation(internal("family re-insert"))
		ctes.push(
			cte(
				insert,
				storedInsert(lawReach(w, { kind: "merged", prep }), {
					with: { kind: "none" },
					alias: { kind: "as", name: into },
					onConflict: { kind: "none" },
					columns: columns.map((c) => installed(w, name, c.column)),
					source: {
						kind: "query",
						query: select(
							provedCore(
								"keyed",
								columns.map((c) =>
									targetAs(
										col(a, columnAt(rows, c.key)),
										w.cx.supply.column(internal("re-inserted column"))
									)
								),
								[
									{
										kind: "joins",
										first: cteRefAs(rows.name, a),
										steps: [{ kind: "cross", source: afterDeletions(w, barrier) }]
									}
								],
								[col(a, flag)]
							)
						)
					},
					returning: returned.map((r) =>
						targetAs(col(into, w.names.column(name, r.field.name)), r.alias)
					)
				})
			)
		)
		returnings.push({
			cte: insert,
			columns: returned.map((r) => returnedColumn(col(insert, r.alias), r.field.type, r.alias)),
			relation: name,
			result: insertedResult(relation, [])
		})
	}
	const [firstSet, ...restSet] = [...merged.set]
	if (firstSet === undefined) {
		return returnings
	}
	const t2 = w.cx.supply.relation(internal("updated table"))
	const a2 = w.cx.supply.relation(internal("updated row"))
	const update = w.cx.supply.relation(internal("family update"))
	const parts = [
		...(merged.factsChange.kind === "unflagged"
			? []
			: [{ flag: merged.factsChange.column, fields: keyFirst(relation), rows: "facts" as const }]),
		...(merged.countChange.kind === "unflagged"
			? []
			: [
					{
						flag: merged.countChange.column,
						fields: recountFields(
							relation,
							lasts.map((l) => l.family)
						),
						rows: "counts" as const
					}
				])
	].map((p) => {
		const part = w.cx.supply.relation(
			internal(p.rows === "facts" ? "family update facts" : "family update counts")
		)
		return {
			...p,
			part,
			returned: updateReturning(w, relation, p.fields, part),
			alias: w.cx.supply.column(internal("updated flag"))
		}
	})
	const setList = mapNonEmpty([firstSet, ...restSet], ([key, s]) => ({ key, ...s }))
	/**
	 * Where the write sets a folded put's payload, the refusal of each of the put's targets it does not write: a fact
	 * whose key no updated row holds, though its stored row was to change or no stored row was at its key under the
	 * statement's snapshot. The put's insert half left the stored row at that key to this write (insert/statement.ts
	 * PutPayload `recount`), so a row a concurrent commit deleted before this write met it is a put's target a concurrent
	 * write changed, PutTargetConflict at its key, as the put's own UPDATE would have met it; a row the write left as it
	 * stood, whose final value is its stored one, is not refused. Its guard is the facts part's (`parts`), one filter the
	 * part evaluates once, whether the UPDATE returns rows or none.
	 */
	const targetGuard = (
		folded: FoldedFacts,
		updated: string,
		facts: ReadonlyArray<Target>
	): { readonly cte: Cte; readonly guard: () => Expr } => {
		const fa = w.cx.supply.relation(internal("folded put fact"))
		const u = w.cx.supply.relation(internal("folded put updated"))
		const r = w.cx.supply.relation(internal("folded put row"))
		const fo = w.cx.supply.relation(internal("folded put fact outside"))
		const o = w.cx.supply.relation(internal("folded put stored owner"))
		const keyFields = keyFirst(relation)
		const factKey = (f: LawField): Expr => col(fa, columnAt(folded.facts, fieldColumnKey(f)))
		const updatedKey = (f: LawField): string =>
			statedAlias(
				defined(
					facts[keyFields.findIndex((g) => g.name === f.name)],
					`the updated key ${name}.${f.name}`
				),
				`the updated key ${name}.${f.name}`
			)
		/** Each fact whose stored owner at its key lies outside the put's entry or claims (write/stored.ts outsideOf):
		 * the put's insert half met it inside, so a concurrent commit moved it out, a put's target a concurrent write
		 * changed. The write sets no payload over it (`putSources`), and this arm refuses it; its membership stands under
		 * the guard's NOT EXISTS, read positive, as an insert's outside arm's (write/insert/protocol.ts). */
		const outsideArms: ReadonlyArray<SourcedArm> = outsideOf(folded.reach, {
			requested: relation.primary.fields,
			value: (f) => col(o, w.names.column(name, f.name))
		}).map((outside) => ({
			from: cteRefAs(folded.facts.name, fo),
			rank: refusalRank.change,
			when: [
				exists(writtenSublink, () =>
					simpleSelect(
						[target(one)],
						[lawTable(w, { kind: "merged", prep }, o)],
						[
							...mapNonEmpty(relation.primary.fields, (f) =>
								typedEq(
									f.type,
									col(o, w.names.column(name, f.name)),
									col(fo, columnAt(folded.facts, fieldColumnKey(f))),
									w.names
								)
							),
							outside
						]
					)
				)
			],
			refusal: {
				kind: "putTargetConflict" as const,
				relation: name,
				constraint: w.names.primaryKey(name),
				key: relation.primary.fields.map((f) => ({
					field: f.name,
					expr: col(fo, columnAt(folded.facts, fieldColumnKey(f))),
					type: f.type
				}))
			}
		}))
		return sourcedRefusalGuard(w.cx, w.names.schema, [
			{
				from: cteRefAs(folded.facts.name, fa),
				rank: refusalRank.change,
				when: [
					and([
						notExists(writtenSublink, () =>
							simpleSelect(
								[target(one)],
								[cteRefAs(update, u)],
								[
									and(
										mapNonEmpty(relation.primary.fields, (f) =>
											typedEq(f.type, col(u, updatedKey(f)), factKey(f), w.names)
										)
									)
								]
							)
						),
						notExists(writtenSublink, () =>
							simpleSelect(
								[target(one)],
								[cteRefAs(rows.name, r)],
								[
									...mapNonEmpty(relation.primary.fields, (f) =>
										typedEq(f.type, col(r, columnAt(rows, fieldColumnKey(f))), factKey(f), w.names)
									),
									not(col(r, updated))
								]
							)
						)
					])
				],
				refusal: {
					kind: "putTargetConflict",
					relation: name,
					constraint: w.names.primaryKey(name),
					key: relation.primary.fields.map((f) => ({
						field: f.name,
						expr: factKey(f),
						type: f.type
					}))
				}
			},
			...outsideArms
		])
	}
	/** Each set column's value over the owner it updates: its own stored datum where unchanged (compare.ts updatedValues). */
	const updated = updatedValues(
		{
			fields: setList,
			typeOf: (s) => s.type,
			left: (s) => col(t2, s.column),
			right: (s) => col(a2, columnAt(rows, s.key))
		},
		w.names
	)
	ctes.push(
		cte(
			update,
			storedUpdate(w, lawReach(w, { kind: "merged", prep }), {
				with: { kind: "none" },
				alias: t2,
				set: assignments(
					w.generation(name),
					t2,
					mapNonEmpty(setList, (s): Assignment => ({ column: s.column, value: updated(s) }))
				),
				from: [
					{
						kind: "joins",
						first: cteRefAs(rows.name, a2),
						steps: [{ kind: "cross", source: afterDeletions(w, barrier) }]
					}
				],
				where: [
					...mapNonEmpty(relation.primary.fields, (f) =>
						typedEq(
							f.type,
							col(t2, w.names.column(name, f.name)),
							col(a2, columnAt(rows, fieldColumnKey(f))),
							w.names
						)
					),
					...keyedAmong(w, name, t2, rows.name, shapedHeld(relation, rows)),
					...(merged.replaced.kind === "unflagged" ? [] : [not(col(a2, merged.replaced.column))]),
					changedRow(
						{
							fields: setList,
							typeOf: (s) => s.type,
							left: (s) => col(t2, s.column),
							right: (s) => col(a2, columnAt(rows, s.key))
						},
						w.names
					)
				],
				returning: parts.flatMap((p) => [
					...p.returned.returning,
					targetAs(col(a2, p.flag), p.alias)
				]),
				region: { kind: "rows", of: `the written rows of ${name}` }
			})
		)
	)
	const factsPart = parts.find((p) => p.rows === "facts")
	const guarded =
		put.kind === "none" || merged.updates.kind === "unflagged"
			? undefined
			: targetGuard(
					put,
					merged.updates.column,
					defined(factsPart, `the facts part of ${name}'s merged write, which sets a put's payload`)
						.returned.returning
				)
	if (guarded !== undefined) {
		ctes.push(guarded.cte)
	}
	for (const p of parts) {
		const u = w.cx.supply.relation(internal("updated part row"))
		ctes.push(
			cte(
				p.part,
				select(
					provedCore(
						"keyed",
						p.returned.returning.map((r) => {
							const alias = statedAlias(r, "a returned column's alias")
							return targetAs(col(u, alias), alias)
						}),
						[cteRefAs(update, u)],
						[
							guarded === undefined || p !== factsPart
								? col(u, p.alias)
								: and([col(u, p.alias), guarded.guard()])
						]
					)
				)
			)
		)
		returnings.push({
			cte: p.part,
			columns: p.returned.columns,
			relation: name,
			result: updatedResult(relation, p.fields)
		})
	}
	return returnings
}
