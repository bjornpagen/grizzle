/**
 * A stratum's family removals as one statement: every member its edits remove or update in place, each group they
 * touch redrawn from its least changed slot, and every owner whose count or ends they change and no later statement
 * recounts, computed by PostgreSQL from the groups as the statement finds them, so the write reads nothing back to the
 * host and goes in the call's one flight. The stratum's appends follow in its additions (write/family/additions.ts).
 *
 * For each member relation the stratum edits by puts and deletes, its stored rows at their facts' keys are:
 *
 * - removed: a delete's, and a put's that names another group in some family of the relation, which the additions
 *   insert again in its new groups: it leaves every family it is a member of, and keeps every counted family it owns,
 *   whose members still name it and whose counts and ends the additions read from them (write/family/additions.ts
 *   appendedOf), and whose members' copies of its columns, the ones its new groups draw and its counts, the additions'
 *   riders refill as they insert it again, whichever statement of the stratum recounted it while it was absent;
 * - updated in place: any other put's, its caller fields the put's; its families' values are drawn again from its slot
 *   where the put changes a field one of their values reads.
 *
 * Each family draws its touched groups again from their least changed slot `s`, as the host's fill once drew them:
 *
 * - counted: the kept count is the stored count less the group's removals; each slot a removal frees below it takes
 *   the highest kept member at or above it, the freed slots ascending and those members by slot descending, and every
 *   other kept member keeps its slot; `s` is the least freed slot or slot of a changed member;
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
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { withGenerationInputs } from "#compiler/analysis/theory/fill.ts"
import type { StoredRelationName } from "#compiler/core/ids.ts"
import { factFieldEq, typedEq } from "#compiler/ir/compare.ts"
import { changesThrough, type CopyHop } from "#compiler/ir/copies.ts"
import { fieldReads } from "#compiler/ir/expr.ts"
import { type Family, isSequence } from "#compiler/ir/family.ts"
import type { FillColumn, GroupStart } from "#compiler/ir/fill.ts"
import {
	type ColumnKey,
	columnKey,
	columnKeyOf,
	familyKey,
	generationOf,
	type LawField,
	type NativeColumn,
	type RelationInfo
} from "#compiler/ir/law.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import { WriteParams } from "#compiler/lower/conservative/context.ts"
import type { Assignment, Cte, Expr, SetArm, UpdateRegion } from "#compiler/sql/ast.ts"
import {
	and,
	asc,
	binary,
	call,
	cast,
	col,
	conjunction,
	core,
	countStar,
	cte,
	cteRef,
	cteRefAs,
	derived,
	distinctCore,
	eq,
	exists,
	firstNonNull,
	ge,
	grouped,
	join,
	lit,
	lt,
	not,
	notExists,
	operandSelect,
	operandUnionAll,
	or,
	provedCore,
	select,
	simpleSelect,
	target,
	targetAs,
	types,
	unionAll
} from "#compiler/sql/build.ts"
import { assignments } from "#compiler/sql/generation.ts"
import { internal, NameSupply, namedBody, namedQuery } from "#compiler/sql/naming.ts"
import {
	type CopyInto,
	copyInto,
	copyWrites,
	type FiredHop,
	firedHops,
	firedReturning,
	memberCopies
} from "#compiler/write/family/copies.ts"
import {
	type Hop,
	type KeyArm,
	type Keyset,
	heldAmong,
	keyedAt,
	keysetAmong,
	keysetOf,
	reachFrom,
	storedAtKeys,
	storedKey
} from "#compiler/write/family/keyset.ts"
import {
	type PerGroup,
	type Read as ScanRead,
	readAt,
	type Scanned,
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
	groupAggregate,
	insertedResult,
	one,
	ownerReadsOf,
	type FamilyReturning,
	rowNumber,
	shapedCte,
	type SlotReader,
	slotReader,
	tableAs,
	recountFields,
	recountUpdate,
	type Seam,
	seamParts,
	seamUpdate,
	taggedRows,
	updatedResult,
	updateReturning,
	written
} from "#compiler/write/family/written.ts"
import type { MemberSlot } from "#compiler/write/frontend/compile.ts"
import { keyFirst, returnedColumn, type WriteContext } from "#compiler/write/insert/statement.ts"
import { type HeldKey, installed, keyedAmong } from "#compiler/write/probe.ts"

/** A member relation a stratum puts or deletes, with what draws its families again. */
export interface EditedMember {
	readonly relation: RelationInfo
	/** Every column its rows are written with (statements.ts rowLayout). */
	readonly layout: RowLayout
	/** Its puts and deletes, none of either for a member only the stratum's refills rewrite, whose rows are updated in
	 * place (`Replacing`). */
	readonly puts: MemberSlot | undefined
	readonly deletes: MemberSlot | undefined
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
	return withGenerationInputs(
		relation,
		relation.fields.filter((f) => named.has(f.name))
	).filter((f) => f.writing.kind !== "generated")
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

/** COALESCE(value, …, otherwise), or `otherwise` itself where there is no value before it. */
const firstNonNullOr = (values: ReadonlyArray<Expr>, otherwise: Expr): Expr =>
	isNonEmpty(values) ? firstNonNull(appendNonEmpty(values, otherwise)) : otherwise

/** A family's redrawn groups: the touched groups with their counts and least changed slots, and its scan. */
interface Redrawn {
	readonly family: Family
	readonly member: EditedMember
	readonly groups: PerGroup & {
		readonly stored: string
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
	mapNonEmpty(relation.primaryFields, (f) => col(r, columnAt(shaped, columnKeyOf(f.name))))

/** The primary key of `relation` as the CTE `shaped` holds it, a field and its column each, which a stored row's
 * restriction to the CTE's keys reads (write/probe.ts keyedAmong). */
const shapedHeld = (relation: RelationInfo, shaped: Shaped): NonEmptyReadonlyArray<HeldKey> =>
	mapNonEmpty(relation.primaryFields, (field) => ({
		field,
		column: columnAt(shaped, columnKeyOf(field.name))
	}))

/** The arm of the rows of `shaped`, a CTE keyed by `relation`'s primary key, at that key: it reads no stored table. */
const shapedArm = (supply: NameSupply, relation: RelationInfo, shaped: Shaped): KeyArm => {
	const r = supply.relation(internal("keyed source"))
	return {
		held: { cte: shaped.name, alias: r },
		hops: [],
		where: undefined,
		key: shapedKey(relation, shaped, r)
	}
}

/**
 * Where a family statement draws its member relations' rows: its statement's context and CTEs, its slots' facts, and
 * the slots of the stratum that leave a group's recount to its additions (`Deferring`), with their facts.
 */
export interface DrawIn {
	readonly w: WriteContext
	readonly supply: NameSupply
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
 * Each member's read and its families' redraws, its refills' rows cascaded from `rootFacts`, and the seams of its
 * families of mutable owners, each group's at its kept count: set by one UPDATE of the member's relation (`seamUpdate`),
 * or, where the statement is `merging` each relation's writes into one, by that write (`mergedWrite`).
 */
const drawnMembers = (
	at: DrawIn,
	of: ReadonlyArray<EditedMember>,
	rootFacts: ReadonlyMap<string, Shaped>,
	merging: boolean
): DrawnMembers => {
	const { w, supply, ctes } = at
	const read = of.map((member): Read => {
		const edit = readEdit(w, supply, ctes, member, at.slots)
		const ways = waysOf(member)
		if (!isNonEmpty(ways)) {
			return edit
		}
		const reached = cascaded(w, supply, ctes, member, ways, rootFacts)
		return {
			...edit,
			updated: [
				member.puts === undefined && member.deletes === undefined
					? reached
					: merged(w, supply, ctes, member, edit, reached)
			]
		}
	})
	const seams = new Map<string, NonEmptyReadonlyArray<Seam>>()
	return {
		reads: read,
		redrawn: read.flatMap((r) => {
			const drawn = r.member.families.flatMap((f) =>
				redraw(w, supply, ctes, r, f.family, f.drawn, f.start, f.inputs, at.deferred, rootFacts)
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
					seamUpdate(w, supply, ctes, memberSeams)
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
 * statement is `merged` (`mergingOf`), each relation's updates one write, in the order its copies flow, the seams,
 * recounts and redraws of the statement's other writes among them (`mergedWrite`).
 */
const memberWrites = (
	at: DrawIn,
	drawn: DrawnMembers,
	relations: ReadonlyMap<string, RelationInfo>,
	merged: Merged | undefined
): ReadonlyArray<FamilyReturning> => {
	const { w, supply, ctes } = at
	/** The deletions every insert and update of the statement waits on. */
	const deletions = drawn.reads.flatMap((read) => deleteOf(w, supply, ctes, read, drawn.redrawn))
	const returnings: Array<FamilyReturning> = [...deletions]
	const barrier = barrierOf(
		supply,
		ctes,
		deletions.map((d) => d.cte)
	)
	if (merged !== undefined) {
		/** The copies each relation's write reads, by the relation's name, of the writes before it. */
		const copiesInto = new Map<string, Array<CopyInto>>()
		const done = new Set<string>()
		for (const { relation, fired } of merged.merging.order) {
			const name = relation.name
			const read = drawn.reads.find((r) => r.member.relation.name === name)
			const out = mergedWrite(
				w,
				supply,
				ctes,
				{
					relation,
					read,
					own: read === undefined ? [] : drawn.redrawn.filter((x) => x.member === read.member),
					seams: [...(drawn.seams.get(name) ?? []), ...(merged.other.seams.get(name) ?? [])],
					recounted: drawn.redrawn.filter(
						(x) => x.family.owner.name === name && x.family.owner.mutable && !isTree(x.family)
					),
					lasts: merged.other.lasts.get(name) ?? [],
					redraws: merged.other.redraws.get(name) ?? [],
					copies: copiesInto.get(name) ?? [],
					fired
				},
				barrier
			)
			done.add(name)
			appendAll(returnings, out.returnings)
			for (const c of out.copies) {
				const into = c.fired.hop.family.member.name
				if (done.has(into)) {
					defect(`a copy into ${into}, whose write is before its owner's`)
				}
				copiesInto.getOrInsertComputed(into, () => []).push(c)
			}
		}
		for (const name of [
			...merged.other.seams.keys(),
			...merged.other.lasts.keys(),
			...merged.other.redraws.keys()
		]) {
			if (!done.has(name)) {
				defect(`a merged family statement that writes ${name} apart`)
			}
		}
		return returnings
	}
	for (const read of drawn.reads) {
		appendAll(returnings, writesOf(w, supply, ctes, read, drawn.redrawn, barrier))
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
			returnings.push(recountOf(w, supply, ctes, owner, [first, ...rest], barrier))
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
	merged: Merged | undefined
): ReadonlyArray<FamilyReturning> =>
	memberWrites(
		at,
		ridersDrawn(at, riders, new Map(), rewritten, merged !== undefined),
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
	relations: ReadonlyMap<string, RelationInfo>
): FamilyWriteSql => {
	const supply = new NameSupply(w.start)
	const params = new WriteParams()
	w.cx.beginWriteStatement(supply, params)
	const ctes: Array<Cte> = []
	const slots = slotReader(w, supply, ctes)
	const at: DrawIn = {
		w,
		supply,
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
					leftByPut(w, supply, ctes, r.relation, slots(r.relation.name, r.slot))
				] as const
		)
	)
	/** The edited members first, and then the riders an edit's refills rewrite, whose rows start at the edited rows
	 * their families redraw. */
	const editedMembers = members.filter((m) => !waysOf(m).some((way) => way.root.kind === "edit"))
	const ridingMembers = members.filter((m) => waysOf(m).some((way) => way.root.kind === "edit"))
	const merging = mergingOf(w, [...editedMembers, ...ridingMembers], relations, {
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
			? undefined
			: { merging, other: { seams: new Map(), lasts: new Map(), redraws: new Map() } }
	)
	if (firstReturning === undefined) {
		defect("a family removals statement that writes no row")
	}
	return taggedRows(supply, ctes, [firstReturning, ...restReturnings], params, w.binding)
}

/**
 * A put root's rows as the stratum leaves them: its facts, every caller field it states, and every field of `relation`
 * PostgreSQL generates as the put writes the row (scan.ts scannedValue), which an owner axis cascades into the members'
 * copies as it cascades a stated field. A refill reads a copy's new value from these rows (`cascaded`, a redraw's owner
 * value), so a copy of a generated field takes the value the put's cascade will write, and the folds and checks over it
 * are drawn from that value, not the stored one. A generated field reads the put's caller fields and the row's every
 * other column as the put keeps it, each field grizzle draws or accumulates, the stored row's: a slot carries an
 * owner's counts and ends at their starts, which a put leaves as stored on a row it updates in place, and a refill
 * reaches only stored rows. So where one reads such a field, the facts are joined to the stored rows at their keys,
 * and a fact of a new row, which no stored member names, is left out.
 */
const leftByPut = (
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	relation: RelationInfo,
	facts: Shaped
): Shaped => {
	const generated = relation.fields.filter(
		(f) => generationOf(f) !== undefined && !facts.columns.has(columnKeyOf(f.name))
	)
	if (!isNonEmpty(generated)) {
		return facts
	}
	const out = shapedCte(supply, "put root", [
		...facts.columns.keys(),
		...generated.map((f) => columnKeyOf(f.name))
	])
	const r = supply.relation(internal("put fact"))
	/** The fields the generated fields read that the put keeps, by key: each one grizzle draws or accumulates. */
	const kept = new Map(
		withGenerationInputs(relation, generated).flatMap((f) =>
			f.writing.kind === "drawn" || f.writing.kind === "accumulated"
				? [[columnKeyOf(f.name), f] as const]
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
		const s = supply.relation(internal("put stored root"))
		return {
			hops: [
				{ kind: "key", relation, alias: s, at: (f) => col(r, columnAt(facts, columnKeyOf(f.name))) }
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
								columnAt(out, columnKeyOf(field.name))
							)
						)
					],
					[reachFrom(w, supply, { held: { cte: facts.name, alias: r }, hops: left.hops })],
					undefined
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
 * A member relation's rows a refill reaches as the stratum's changes leave them (`RefillWay`): each row whose group a
 * row of the last hop's owner names, and so on back along the hops to a group a root's rows name, every column as
 * stored but each copy a hop's owner axis carries of a column the root's rows state, or of a copy the hop before it
 * changes, which takes that value, as the axes' cascades would. A put's refill writes them ahead of the put, so the
 * cascades find them changed, and each row check over a copy meets its redrawn values; an edit's, beside the edit's own
 * rows, whose redraw the root's rows are.
 */
const cascaded = (
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	member: EditedMember,
	ways: NonEmptyReadonlyArray<RefillWay>,
	rootFacts: ReadonlyMap<string, Shaped>
): Shaped => {
	const name = member.relation.name
	const keys = layoutKeys(member.layout)
	const columnOf = (key: ColumnKey): NativeColumn => layoutColumn(member.layout, key).column
	const out = shapedCte(supply, "cascaded member", keys)
	const s = supply.relation(internal("cascaded stored"))
	const factsOf = (way: RefillWay): Shaped =>
		defined(rootFacts.get(way.root.relation), `the rows of ${way.root.relation} a refill reads`)
	/** The hop at `level` of a way: the family whose owner axis carries the change into that level's rows. */
	const hopAt = (way: RefillWay, level: number): Family =>
		defined(way.hops[level], `hop ${level} of a refill's way`)
	/** Whether the rows at `level` of a way, its hop's members, hold `key` changed: a copy the hop's owner axis carries of
	 * a column the root's rows state, at the first level, or of a column the level before it changes. */
	/** The columns the owner axis of the way's hop at `level` carries from each owner row into its members: its pairs. */
	const carried = (
		way: RefillWay,
		level: number
	): ReadonlyArray<{ readonly from: NativeColumn; readonly to: NativeColumn }> =>
		hopAt(way, level).axes.owner
	const changes = (way: RefillWay, level: number, key: ColumnKey): boolean =>
		carried(way, level).some(
			(pair) =>
				columnKey(pair.from) === key &&
				(level === 0
					? factsOf(way).columns.has(columnKey(pair.to))
					: changes(way, level - 1, columnKey(pair.to)))
		)
	/** Whether the row at alias `at`, of the members of the way's hop at `level`, names in its group the owner row at
	 * alias `o`: a root's row read from its facts, at the first level, or a stored row of the hop's owner. */
	const naming = (way: RefillWay, level: number, at: string, o: string): Expr => {
		const hop = hopAt(way, level)
		return and(
			mapNonEmpty(hop.group, (g) =>
				typedEq(
					g.member.type,
					col(at, w.names.column(hop.member.name, g.member.name)),
					level === 0
						? col(o, columnAt(factsOf(way), columnKeyOf(g.owner.name)))
						: col(o, w.names.column(hop.owner.name, g.owner.name)),
					w.names
				)
			)
		)
	}
	/** The rows of the owner of the way's hop at `level`, under alias `o`: the root's facts, or the owner's table. */
	const ownerRows = (way: RefillWay, level: number, o: string) =>
		level === 0 ? cteRefAs(factsOf(way).name, o) : tableAs(w, hopAt(way, level).owner.name, o)
	/**
	 * The arm of the rows a way reaches: its root's rows, each hop's members joined from the rows before them by the group
	 * naming them, by index, the last hop's members the relation's rows it reaches, at their primary key.
	 */
	const wayArm = (way: RefillWay): KeyArm => {
		const root = supply.relation(internal("refill root"))
		const at = mapNonEmpty(way.hops, () => supply.relation(internal("reached member")))
		const atLevel = (level: number): string => defined(at[level], "a hop's members")
		return {
			held: { cte: factsOf(way).name, alias: root },
			hops: way.hops.map((family, level): Hop => ({
				kind: "group",
				family,
				alias: atLevel(level),
				at: (g) =>
					level === 0
						? col(root, columnAt(factsOf(way), columnKeyOf(g.owner.name)))
						: col(atLevel(level - 1), w.names.column(family.owner.name, g.owner.name))
			})),
			where: undefined,
			key: storedKey(w, { kind: "key", relation: member.relation }, atLevel(way.hops.length - 1))
		}
	}
	/** The value at `key` of a row of `level`'s members at alias `at` as the way leaves it: the value its owner holds at
	 * the column a hop's pair copies into `key`, where `key` changes, else none. */
	const leftAt = (way: RefillWay, level: number, at: string, key: ColumnKey): ReadonlyArray<Expr> =>
		carried(way, level).flatMap((pair): ReadonlyArray<Expr> => {
			const to = columnKey(pair.to)
			if (columnKey(pair.from) !== key) {
				return []
			}
			const o = supply.relation(internal("cascading owner"))
			if (level === 0) {
				const put = factsOf(way).columns.get(to)
				return put === undefined
					? []
					: [
							{
								kind: "subquery",
								query: simpleSelect(
									[target(col(o, put))],
									[ownerRows(way, 0, o)],
									naming(way, 0, at, o)
								)
							}
						]
			}
			if (!changes(way, level - 1, to)) {
				return []
			}
			const owner = hopAt(way, level).owner.name
			const [first, ...rest] = leftAt(way, level - 1, o, to)
			if (first === undefined) {
				return []
			}
			return [
				{
					kind: "subquery",
					query: simpleSelect(
						[target(firstNonNull([first, ...rest, col(o, installed(w, owner, pair.to))]))],
						[ownerRows(way, level, o)],
						naming(way, level, at, o)
					)
				}
			]
		})
	/** A column's value: what a way leaves it at, else the stored one. */
	const valueOf = (key: ColumnKey): Expr =>
		firstNonNullOr(
			ways.flatMap((way) => leftAt(way, way.hops.length - 1, s, key)),
			col(s, installed(w, name, columnOf(key)))
		)
	ctes.push(
		cte(
			out.name,
			select(
				provedCore(
					"keyed",
					keys.map((k) => targetAs(valueOf(k), columnAt(out, k))),
					[storedAtKeys(w, supply, ctes, member.relation, s, mapNonEmpty(ways, wayArm))],
					undefined
				)
			)
		)
	)
	return out
}

/**
 * Whether `key` is a field of the relation's primary key: a row a write reads at that key holds the stored row's value
 * there, its own, so the value is the stored row's column, which binds whatever the read of that row binds, never a
 * source's equal one read past it.
 */
const isKeyColumn = (relation: RelationInfo, key: ColumnKey): boolean =>
	relation.primaryFields.some((f) => columnKeyOf(f.name) === key)

/**
 * A member relation's rows both its edit and a refill reach, as the stratum leaves them: every row its puts update in
 * place or a refill's way reaches, but those the edit removes, each field of its key the stored row's own
 * (`isKeyColumn`), each field a put states the put's and every other column the way's, which is the stored one but a
 * copy a way changes. A way changes copies alone and a put states fields alone, so neither overwrites the other's. The
 * redraw then runs from the least changed slot over both.
 */
const merged = (
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	member: EditedMember,
	edit: Read,
	reached: Shaped
): Shaped => {
	const name = member.relation.name
	const keys = layoutKeys(member.layout)
	const columnOf = (key: ColumnKey): NativeColumn => layoutColumn(member.layout, key).column
	const stated = new Set(
		member.puts === undefined ? [] : member.puts.input.stated.map((c) => columnKeyOf(c.name))
	)
	const out = shapedCte(supply, "edited and refilled member", keys)
	const s = supply.relation(internal("edited and refilled stored row"))
	/** Whether a row of `shaped`, read as `r`, is the stored row read as `s`, by its primary key. */
	const atKey = (shaped: Shaped, r: string): Expr =>
		fieldsEq(
			w,
			member.relation.primaryFields,
			(f) => col(r, columnAt(shaped, columnKeyOf(f.name))),
			(f) => col(s, w.names.column(name, f.name))
		)
	const holds = (shaped: Shaped): Expr => {
		const r = supply.relation(internal("edited and refilled source"))
		return exists(simpleSelect([target(one)], [cteRefAs(shaped.name, r)], atKey(shaped, r)))
	}
	const valueIn = (shaped: Shaped, key: ColumnKey): Expr => {
		const r = supply.relation(internal("edited and refilled source"))
		return {
			kind: "subquery",
			query: simpleSelect(
				[target(col(r, columnAt(shaped, key)))],
				[cteRefAs(shaped.name, r)],
				atKey(shaped, r)
			)
		}
	}
	const stored = (key: ColumnKey): Expr => col(s, installed(w, name, columnOf(key)))
	ctes.push(
		cte(
			out.name,
			select(
				provedCore(
					"keyed",
					keys.map((k) =>
						targetAs(
							isKeyColumn(member.relation, k)
								? stored(k)
								: firstNonNullOr(
										(stated.has(k) ? edit.updated : [reached]).map((u) => valueIn(u, k)),
										stored(k)
									),
							columnAt(out, k)
						)
					),
					[
						storedAtKeys(
							w,
							supply,
							ctes,
							member.relation,
							s,
							mapNonEmpty(appendNonEmpty(edit.updated, reached), (u) =>
								shapedArm(supply, member.relation, u)
							)
						)
					],
					conjunction(edit.removed.map((r) => not(holds(r))))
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
	supply: NameSupply,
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
	const put =
		member.puts === undefined
			? undefined
			: {
					facts: slots(name, member.puts),
					stated: new Set(member.puts.input.stated.map((c) => columnKeyOf(c.name)))
				}
	const deletes = member.deletes === undefined ? undefined : slots(name, member.deletes)
	const keyFields = relation.primaryFields
	const at = (alias: string, facts: Shaped, s: string): Expr =>
		and(
			mapNonEmpty(keyFields, (f) =>
				typedEq(
					f.type,
					col(s, w.names.column(name, f.name)),
					col(alias, columnAt(facts, columnKeyOf(f.name))),
					w.names
				)
			)
		)
	const s = supply.relation(internal("edited stored row"))
	/** The arm of the puts that move their stored row out of a group of some family: each put's fact joined to its stored
	 * row by the primary key, their groups compared. */
	const moved = (): ReadonlyArray<KeyArm> => {
		if (put === undefined) {
			return []
		}
		const puts = put.facts
		const p = supply.relation(internal("edited put"))
		const ps = supply.relation(internal("moved stored row"))
		const groups = sameGroups(
			w,
			member,
			(field) => col(p, columnAt(puts, columnKeyOf(field))),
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
						at: (f) => col(p, columnAt(puts, columnKeyOf(f.name)))
					}
				],
				where: groups === undefined ? undefined : not(groups),
				key: shapedKey(relation, puts, p)
			}
		]
	}
	const removing: ReadonlyArray<KeyArm> = [
		...(deletes === undefined ? [] : [shapedArm(supply, relation, deletes)]),
		...moved()
	]
	/** The stored rows the edit removes, at the keys `arms` reach, every column as stored. */
	const removedAt = (arms: NonEmptyReadonlyArray<KeyArm>): Shaped => {
		const removed = shapedCte(supply, "removed member", keys)
		ctes.push(
			cte(
				removed.name,
				select(
					provedCore(
						"keyed",
						keys.map((k) =>
							targetAs(col(s, installed(w, name, columnOf(k))), columnAt(removed, k))
						),
						[storedAtKeys(w, supply, ctes, relation, s, arms)],
						undefined
					)
				)
			)
		)
		return removed
	}
	/** The rows the put of `puts` updates in place, every field it states (`stated`) the put's and every other column as
	 * stored. */
	const updatedBy = (puts: Shaped, stated: ReadonlySet<ColumnKey>): Shaped => {
		const updated = shapedCte(supply, "updated member", keys)
		const s2 = supply.relation(internal("updated stored row"))
		const p2 = supply.relation(internal("updated put"))
		const groups = sameGroups(
			w,
			member,
			(field) => col(p2, columnAt(puts, columnKeyOf(field))),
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
								tableAs(w, name, s2),
								cteRefAs(puts.name, p2),
								and([
									at(p2, puts, s2),
									...keyedAmong(w, supply, name, s2, puts.name, shapedHeld(relation, puts)),
									...(groups === undefined ? [] : [groups])
								])
							)
						],
						undefined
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

/**
 * Whether the stratum leaves the recount of the group `groupKeys` names, in `family` of `member`, to its additions: some
 * insert into the member relation no stored row repeats exactly, or some put at no key a row stores in the same groups,
 * names the group; or the stratum puts or deletes its owner. None where no slot of the stratum can.
 */
const deferralOf = (
	w: WriteContext,
	supply: NameSupply,
	member: EditedMember,
	family: Family,
	deferred: ReadonlyArray<Deferring & { readonly facts: Shaped }>,
	groupKeys: ReadonlyArray<Expr>
): Expr | undefined => {
	const memberName = member.relation.name
	const groupFields = [
		...new Map(
			member.families.flatMap((f) => f.family.group.map((g) => [g.member.name, g.member] as const))
		).values()
	]
	const names = (keys: ReadonlyArray<Expr>): Expr =>
		and(
			mapNonEmpty(family.group, (g, i) =>
				typedEq(
					g.member.type,
					defined(keys[i], "a fact's group key"),
					defined(groupKeys[i], "a group key"),
					w.names
				)
			)
		)
	const ways = deferred.flatMap((d): ReadonlyArray<Expr> => {
		const x = supply.relation(internal("deferring fact"))
		if (d.as === "owners") {
			if (d.relation !== family.owner.name) {
				return []
			}
			const keys = family.group.map((g) => col(x, columnAt(d.facts, columnKeyOf(g.owner.name))))
			return [exists(simpleSelect([target(one)], [cteRefAs(d.facts.name, x)], names(keys)))]
		}
		if (d.relation !== memberName) {
			return []
		}
		const y = supply.relation(internal("deferring stored"))
		const keyAt = fieldsEq(
			w,
			member.relation.primaryFields,
			(f) => col(y, w.names.column(memberName, f.name)),
			(f) => col(x, columnAt(d.facts, columnKeyOf(f.name)))
		)
		const compared = d.as === "inserts" ? d.slot.heading : groupFields
		const stored = notExists(
			simpleSelect(
				[target(one)],
				[tableAs(w, memberName, y)],
				and([
					keyAt,
					...keyedAmong(
						w,
						supply,
						memberName,
						y,
						d.facts.name,
						shapedHeld(member.relation, d.facts)
					),
					...compared.map((field) =>
						typedEq(
							field.type,
							col(y, w.names.column(memberName, field.name)),
							col(x, columnAt(d.facts, columnKeyOf(field.name))),
							w.names
						)
					)
				])
			)
		)
		const keys = family.group.map((g) => col(x, columnAt(d.facts, columnKeyOf(g.member.name))))
		return [
			exists(simpleSelect([target(one)], [cteRefAs(d.facts.name, x)], and([names(keys), stored])))
		]
	})
	return isNonEmpty(ways) ? or(ways) : undefined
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

/**
 * A family's touched groups drawn again (see the header): its removed and changed members' groups with their stored and
 * kept counts and least changed slots, the members from that slot at their final slots, each group's seed, and the
 * scan, each a CTE pushed onto `ctes`; none where the edit touches no member of it, removing none and updating none in
 * a field its values read, so the statement draws, recounts and writes no group it cannot change.
 */
const redraw = (
	w: WriteContext,
	supply: NameSupply,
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
		family.group.map((g) => col(alias, columnAt(shape, columnKeyOf(g.member.name))))

	const indexKey = columnKey(family.shape.index)
	const slotOf = (alias: string, shape: Shaped): Expr => col(alias, columnAt(shape, indexKey))
	/** Each removed or changed member's group and stored slot. */
	const touched = {
		name: supply.relation(internal("touched slot")),
		group: mapNonEmpty(family.group, () => supply.column(internal("touched group key"))),
		slot: supply.column(internal("touched slot")),
		removed: supply.column(internal("touched removed"))
	}
	const memberKeyOf = (alias: string, shape: Shaped): NonEmptyReadonlyArray<Expr> =>
		mapNonEmpty(member.relation.primaryFields, (f) =>
			col(alias, columnAt(shape, columnKeyOf(f.name)))
		)
	const storedAtKey = (stored: string, keyExprs: NonEmptyReadonlyArray<Expr>): Expr =>
		and(
			mapNonEmpty(member.relation.primaryFields, (f, i) =>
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
		const r0 = supply.relation(internal("removed row"))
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
			undefined
		)
	}
	/** The touched slots of the rows of `updated`, each a member the stratum changes a field of that the family's values
	 * read, its stored row beside it: none where the rows hold no such field, whose change no update of them makes. */
	const updatedArm = (updated: Shaped): ReadonlyArray<SetArm> => {
		const u0 = supply.relation(internal("updated row"))
		const s0 = supply.relation(internal("updated stored"))
		const changes = inputs.flatMap((f) => {
			const column = updated.columns.get(columnKeyOf(f.name))
			return column === undefined
				? []
				: [
						not(
							factFieldEq(f.type, col(u0, column), col(s0, w.names.column(name, f.name)), w.names)
						)
					]
		})
		/** The arm of the rows `changed` holds of. */
		const arm = (changed: Expr): SetArm =>
			provedCore(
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
						tableAs(w, name, s0),
						and([
							storedAtKey(s0, memberKeyOf(u0, updated)),
							...keyedAmong(w, supply, name, s0, updated.name, shapedHeld(member.relation, updated))
						])
					)
				],
				changed
			)
		return isNonEmpty(changes) ? [arm(or(changes))] : []
	}
	const [firstTouched, ...restTouched] = [
		...read.removed.map(removedArm),
		...read.updated.flatMap(updatedArm)
	]
	if (firstTouched === undefined) {
		return []
	}
	ctes.push(cte(touched.name, select(unionAll("disjoint", [firstTouched, ...restTouched]))))
	/** The touched groups: each one's stored count, kept count and least changed slot. */
	const groups = {
		name: supply.relation(internal("touched group")),
		group: mapNonEmpty(family.group, () => supply.column(internal("touched group column"))),
		stored: supply.column(internal("stored count")),
		kept: supply.column(internal("kept count")),
		first: supply.column(internal("first changed slot")),
		recounted: supply.column(internal("recounted here")),
		columns: new Map<ColumnKey, string>()
	}
	const t0 = supply.relation(internal("touched row"))
	const o0 = supply.relation(internal("touched owner"))
	const tGroup = touched.group.map((c) => col(t0, c))
	/** The touched rows of the row's group, read as `t1`. */
	const inGroup = (t1: string): Expr => sameGroupExprs(w.names, family, tGroup, t1, touched.group)
	const storedCount = col(o0, w.names.column(owner.name, family.count.name))
	/** The group's kept count, its stored count less its removals, built apart wherever it is read. */
	const keptCount = (): Expr => {
		const t1 = supply.relation(internal("touched removed"))
		return binary("-", storedCount, {
			kind: "subquery",
			query: simpleSelect(
				[target(countStar())],
				[cteRefAs(touched.name, t1)],
				and([inGroup(t1), col(t1, touched.removed)])
			)
		})
	}
	/** The group's least touched slot among the rows `where` reads as `t1`. */
	const leastOf = (where: (t1: string) => Expr): Expr => {
		const t1 = supply.relation(internal("touched in group"))
		return groupAggregate(
			call("min", [col(t1, touched.slot)]),
			[cteRefAs(touched.name, t1)],
			and([inGroup(t1), where(t1)]),
			mapNonEmpty(touched.group, (c) => col(t1, c))
		)
	}
	const counted = !isSequence(family)
	/** Where each touched group is drawn again from: slot 0 where the family has a settled copy (ir/fill.ts GroupStart
	 * `whole`), which the edit changes on every member, else its least changed slot. */
	const first: Expr =
		start.kind === "whole"
			? lit.int(0, bigint)
			: counted
				? {
						kind: "least",
						args: [
							leastOf((t1) =>
								and([col(t1, touched.removed), lt(col(t1, touched.slot), keptCount())])
							),
							leastOf((t1) => not(col(t1, touched.removed)))
						]
					}
				: leastOf(() => lit.bool(true))
	const deferredHere = deferralOf(w, supply, member, family, deferred, tGroup)
	const recounted: Expr =
		!owner.mutable || isTree(family)
			? lit.bool(false)
			: deferredHere === undefined
				? lit.bool(true)
				: not(deferredHere)
	ctes.push(
		cte(
			groups.name,
			select(
				distinctCore(
					[
						...mapNonEmpty(groups.group, (c, i) => targetAs(defined(tGroup[i], "a group key"), c)),
						targetAs(cast(storedCount, bigint), groups.stored),
						targetAs(cast(keptCount(), bigint), groups.kept),
						targetAs(cast(first, bigint), groups.first),
						targetAs(recounted, groups.recounted)
					],
					[
						join(
							cteRefAs(touched.name, t0),
							tableAs(w, owner.name, o0),
							and([
								...mapNonEmpty(family.group, (g, i) =>
									typedEq(
										g.owner.type,
										col(o0, w.names.column(owner.name, g.owner.name)),
										defined(tGroup[i], "a group key"),
										w.names
									)
								),
								...keyedAmong(
									w,
									supply,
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
					undefined
				)
			)
		)
	)
	const ownerReads = ownerReadsOf(drawnColumns)
	/**
	 * A member's value of each column as the edit leaves it: the updated row's where the stratum updates the member, else
	 * stored, read as COALESCE since a column is never NULL (rule 0). A field of its primary key is the stored one itself
	 * (`isKeyColumn`): the update writes the member it holds at that key.
	 */
	const memberColumn = (m: string, k: ColumnKey): Expr => {
		const stored = col(m, installed(w, name, layoutColumn(member.layout, k).column))
		if (isKeyColumn(member.relation, k)) {
			return stored
		}
		return firstNonNullOr(
			read.updated.map((updated): Expr => {
				const u = supply.relation(internal("put overlay"))
				return {
					kind: "subquery",
					query: simpleSelect(
						[target(col(u, columnAt(updated, k)))],
						[cteRefAs(updated.name, u)],
						fieldsEq(
							w,
							member.relation.primaryFields,
							(f) => col(u, columnAt(updated, columnKeyOf(f.name))),
							(f) => col(m, w.names.column(name, f.name))
						)
					)
				}
			}),
			stored
		)
	}
	/**
	 * An owner's column `to` as the stratum leaves it, read for the member row `m` of the group `g`, which copies it into
	 * `from`: a settled copy's at the group's kept count, its generation over the owner's stored fields (ir/fill.ts
	 * GroupStart `whole`); a refill's root's put field where the put names the owner; else the member's copy as the edit
	 * leaves it, a way's carried value where a refill carries the owner's change from further up its owner axes, and the
	 * stored copy, the owner's stored column, otherwise.
	 */
	const ownerColumn = (m: string, g: string, to: NativeColumn, from: ColumnKey): Expr => {
		const o = supply.relation(internal("redrawn owner"))
		const atGroup = (alias: string, key: (field: string) => string): Expr =>
			and(
				mapNonEmpty(family.group, (gr, i) =>
					typedEq(
						gr.owner.type,
						col(alias, key(gr.owner.name)),
						col(g, defined(groups.group[i], "a group column")),
						w.names
					)
				)
			)
		const stored: Expr = {
			kind: "subquery",
			query: simpleSelect(
				[target(col(o, installed(w, owner.name, to)))],
				[tableAs(w, owner.name, o)],
				atGroup(o, (field) => w.names.column(owner.name, field))
			)
		}
		if (start.kind === "whole" && start.settled.includes(columnKey(to))) {
			/** The owner's fields as the stored row holds them, but its count, which the group's kept count is. */
			const atRow: ScanRead = (key) => {
				if (key === columnKeyOf(family.count.name)) {
					return col(g, groups.kept)
				}
				const field = owner.fields.find(
					(f) => columnKeyOf(f.name) === key && f.writing.kind !== "generated"
				)
				if (field === undefined) {
					return undefined
				}
				const r = supply.relation(internal("redrawn owner field"))
				return {
					kind: "subquery",
					query: simpleSelect(
						[target(col(r, w.names.column(owner.name, field.name)))],
						[tableAs(w, owner.name, r)],
						atGroup(r, (f) => w.names.column(owner.name, f))
					)
				}
			}
			return scannedValue(w, owner, atRow, to)
		}
		const facts = rootFacts.get(owner.name)
		const put = facts?.columns.get(columnKey(to))
		if (facts === undefined || put === undefined) {
			return memberColumn(m, from)
		}
		const p = supply.relation(internal("redrawn owner put"))
		return firstNonNull([
			{
				kind: "subquery",
				query: simpleSelect(
					[target(col(p, put))],
					[cteRefAs(facts.name, p)],
					atGroup(p, (field) => columnAt(facts, columnKeyOf(field)))
				)
			},
			stored
		])
	}
	/** That the stored member read as `m` is no row the edit removes: a conjunct of each CTE of them, none where it
	 * removes none. */
	const notRemoved = (m: string): ReadonlyArray<Expr> =>
		read.removed.map((removed) => {
			const x = supply.relation(internal("not removed"))
			return notExists(
				simpleSelect(
					[target(one)],
					[cteRefAs(removed.name, x)],
					fieldsEq(
						w,
						member.relation.primaryFields,
						(f) => col(x, columnAt(removed, columnKeyOf(f.name))),
						(f) => col(m, w.names.column(name, f.name))
					)
				)
			)
		})
	/** The members from each group's least changed slot at their final slots, every column as the edit leaves it, drawn
	 * from that slot: its seed the stored member before it. */
	const scan = drawnScan(w, supply, ctes, {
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
			const rowTargets = (
				m: string,
				g: string,
				slot: Expr
			): ReadonlyArray<ReturnType<typeof targetAs>> => [
				...mapNonEmpty(rows.group, (c, i) =>
					targetAs(col(g, defined(groups.group[i], "a group column")), c)
				),
				targetAs(cast(slot, bigint), rows.slot),
				targetAs(col(g, groups.first), rows.first),
				targetAs(col(g, groups.kept), rows.count),
				...keys.map((k) => targetAs(memberColumn(m, k), columnAt(rows, k))),
				...[...ownerReads].map(([k, owned]) =>
					targetAs(
						ownerColumn(m, g, owned.to, columnKey(owned.from)),
						defined(rows.owner.get(k), "an owner column")
					)
				)
			]
			const m1 = supply.relation(internal("kept member"))
			const g1 = supply.relation(internal("kept group"))
			/** Whether the stored member read as `m` is in the group read as `g`, and among the groups' keys, so its group's
			 * index reaches it however many groups PostgreSQL estimates (write/family/keyset.ts heldAmong). */
			const memberInGroup = (m: string, g: string): Expr => {
				const at = (gr: (typeof family.group)[number]): Expr =>
					col(g, defined(groups.group[family.group.indexOf(gr)], "a group column"))
				return and([
					...mapNonEmpty(family.group, (gr) =>
						typedEq(gr.member.type, col(m, w.names.column(name, gr.member.name)), at(gr), w.names)
					),
					...heldAmong(
						w,
						supply,
						{ cte: groups.name, alias: g },
						{ kind: "group", family, alias: m, at }
					)
				])
			}
			const arms: Array<SetArm> = []
			if (counted) {
				/** Every kept member at its own slot from the least changed one below the kept count. */
				const inPlace = provedCore(
					"keyed",
					rowTargets(m1, g1, col(m1, index)),
					[join(cteRefAs(groups.name, g1), tableAs(w, name, m1), memberInGroup(m1, g1))],
					and([
						ge(col(m1, index), col(g1, groups.first)),
						lt(col(m1, index), col(g1, groups.kept)),
						...notRemoved(m1)
					])
				)
				arms.push(inPlace)
				/** Each kept member at or above the kept count, moved into a freed slot below it: the highest into the least. */
				const movers = {
					name: supply.relation(internal("mover")),
					group: mapNonEmpty(family.group, () => supply.column(internal("mover group key"))),
					slot: supply.column(internal("mover slot")),
					rank: supply.column(internal("mover rank")),
					key: mapNonEmpty(member.relation.primaryFields, () =>
						supply.column(internal("mover key"))
					)
				}
				const m2 = supply.relation(internal("moving member"))
				const g2 = supply.relation(internal("moving group"))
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
													defined(member.relation.primaryFields[i], "a key field").name
												)
											),
											c
										)
									)
								],
								[join(cteRefAs(groups.name, g2), tableAs(w, name, m2), memberInGroup(m2, g2))],
								and([ge(col(m2, index), col(g2, groups.kept)), ...notRemoved(m2)])
							)
						)
					)
				)
				const freed = {
					name: supply.relation(internal("freed slot")),
					group: mapNonEmpty(family.group, () => supply.column(internal("freed group key"))),
					slot: supply.column(internal("freed slot")),
					rank: supply.column(internal("freed rank"))
				}
				const t2 = supply.relation(internal("freed touched"))
				const g3 = supply.relation(internal("freed group"))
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
								and([col(t2, touched.removed), lt(col(t2, touched.slot), col(g3, groups.kept))])
							)
						)
					)
				)
				const mv = supply.relation(internal("moved"))
				const fr = supply.relation(internal("freed"))
				const g4 = supply.relation(internal("moved group"))
				const m3 = supply.relation(internal("moved member"))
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
										source: tableAs(w, name, m3),
										on: and([
											...mapNonEmpty(member.relation.primaryFields, (f, i) =>
												typedEq(
													f.type,
													col(m3, w.names.column(name, f.name)),
													col(mv, defined(movers.key[i], "a mover key")),
													w.names
												)
											),
											...keyedAmong(
												w,
												supply,
												name,
												m3,
												movers.name,
												mapNonEmpty(member.relation.primaryFields, (field, i) => ({
													field,
													column: defined(movers.key[i], "a mover key")
												}))
											)
										])
									}
								]
							}
						],
						undefined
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
						[join(cteRefAs(groups.name, g1), tableAs(w, name, m1), memberInGroup(m1, g1))],
						and([ge(col(m1, index), col(g1, groups.first)), ...notRemoved(m1)])
					)
				)
			}
			const [firstArm, ...restArms] = arms
			if (firstArm === undefined) {
				defect("a redraw of no rows")
			}
			return select(unionAll("disjoint", [firstArm, ...restArms]))
		}
	})
	return [{ family, member, groups, scan }]
}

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
	member.puts === undefined && member.deletes === undefined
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
	supply: NameSupply,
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
	const t = supply.relation(internal("deleted row"))
	const keyset = keysetOf(
		w,
		supply,
		ctes,
		{ kind: "key", relation },
		mapNonEmpty(deleted, (shape) => shapedArm(supply, relation, shape)),
		undefined
	)
	const k = supply.relation(internal("deleted key"))
	const returned = keyFirst(relation).map((field) => ({
		field,
		alias: supply.column(internal("deleted returned"))
	}))
	const del = supply.relation(internal("family delete"))
	ctes.push(
		cte(del, {
			kind: "delete",
			with: undefined,
			table: w.names.relation(name),
			alias: t,
			using: [cteRefAs(keyset.name, k)],
			where: and([keyedAt(w, k, keyset, t), ...keysetAmong(w, supply, keyset, t)]),
			returning: returned.map((x) => targetAs(col(t, w.names.column(name, x.field.name)), x.alias))
		})
	)
	return [
		{
			cte: del,
			columns: returned.map((x) => returnedColumn(col(del, x.alias), x.field.type, x.alias)),
			relation: name,
			result: deletedResult(relation),
			rows: "facts"
		}
	]
}

/** One row of the deletions' total count, which every insert and update of the statement joins, so PostgreSQL finishes
 * every deletion before any of them writes a row; 0 for a statement that deletes none. */
const barrierOf = (
	supply: NameSupply,
	ctes: Array<Cte>,
	deletions: ReadonlyArray<string>
): string => {
	const name = supply.relation(internal("deletions finished"))
	const column = supply.column(internal("deletions"))
	const [first, ...rest] = deletions.map((d): Expr => ({
		kind: "subquery",
		query: simpleSelect([target(countStar())], [cteRef(d)], undefined)
	}))
	const total =
		first === undefined ? lit.int(0, types.bigint) : rest.reduce((a, b) => binary("+", a, b), first)
	ctes.push(cte(name, select(provedCore("oneRow", [targetAs(total, column)], [], undefined))))
	return name
}

/**
 * A member relation's written rows (`writesOf`): every redrawn member and every put-updated one, each key once, a CTE
 * pushed onto `ctes`; each one's final value of a column; and whether the statement re-places it.
 */
interface WrittenRows {
	readonly written: Shaped
	readonly finalOf: (a: string, key: ColumnKey) => Expr
	readonly replacedAt: (a: string, scan: Shaped) => Expr
}

/** The rows a member's edit writes, its own redraws `own` and its put-updated rows (`WrittenRows`). */
const writtenOf = (
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	read: Read,
	own: ReadonlyArray<Redrawn>
): WrittenRows => {
	const member = read.member
	const relation = member.relation
	const keys = layoutKeys(member.layout)
	/** Whether the row `x` of `xs` and the row `y` of `ys` hold one key, each key field at its type. */
	const sameKey = (x: string, xs: Shaped, y: string, ys: Shaped): Expr =>
		fieldsEq(
			w,
			relation.primaryFields,
			(f) => col(x, columnAt(xs, columnKeyOf(f.name))),
			(f) => col(y, columnAt(ys, columnKeyOf(f.name)))
		)
	/** The rows written: every redrawn member and every put-updated one, each key once. */
	const written_ = shapedCte(supply, "written member", keys)
	const sources: ReadonlyArray<Shaped> = [...own.map((x) => x.scan), ...read.updated]
	const keyed = sources.map((src, i) => {
		const a = supply.relation(internal("written source"))
		const earlier = sources.slice(0, i).map((e) => {
			const b = supply.relation(internal("written earlier"))
			return notExists(simpleSelect([target(one)], [cteRefAs(e.name, b)], sameKey(b, e, a, src)))
		})
		return provedCore(
			"keyed",
			keys.map((k) => targetAs(col(a, columnAt(src, k)), columnAt(written_, k))),
			[cteRefAs(src.name, a)],
			isNonEmpty(earlier) ? and(earlier) : undefined
		)
	})
	const [firstKeyed, ...restKeyed] = keyed
	if (firstKeyed === undefined) {
		defect("a member's writes read its updates")
	}
	ctes.push(cte(written_.name, select(unionAll("disjoint", [firstKeyed, ...restKeyed]))))
	/** A written row's final value of a column: the scan of the family that draws it where it redrew the row, else the
	 * row's own as the edit leaves it, read as COALESCE since a drawn value is never NULL. */
	const finalOf = (a: string, key: ColumnKey): Expr => {
		const drawer = own.find((x) => {
			const family = defined(
				member.families.find((f) => f.family === x.family),
				"a redrawn family"
			)
			return family.drawn.some((c) => columnKey(c.column) === key)
		})
		const ownValue = col(a, columnAt(written_, key))
		if (drawer === undefined) {
			return ownValue
		}
		/** The drawer's scan row of the written row, read as `s`. */
		const at = (s: string): Expr => sameKey(s, drawer.scan, a, written_)
		const s = supply.relation(internal("final drawn"))
		return firstNonNull([
			{
				kind: "subquery",
				query: simpleSelect(
					[target(col(s, columnAt(drawer.scan, key)))],
					[cteRefAs(drawer.scan.name, s)],
					at(s)
				)
			},
			ownValue
		])
	}
	/** Whether the written row `a` is one the statement re-places, where its relation re-places only some. */
	const replacedAt = (a: string, scan: Shaped): Expr => {
		const s = supply.relation(internal("re-placed"))
		return exists(
			simpleSelect([target(one)], [cteRefAs(scan.name, s)], sameKey(s, scan, a, written_))
		)
	}
	return { written: written_, finalOf, replacedAt }
}

/**
 * A member relation's inserts and updates after its deletions: each written row it re-places inserted again
 * (`Replacing`), and each other redrawn or put-updated row updated in place where any column changes, every column from
 * the family that draws it, else the put, else stored.
 */
const writesOf = (
	w: WriteContext,
	supply: NameSupply,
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
	const { written: written_, finalOf, replacedAt } = writtenOf(w, supply, ctes, read, own)
	const out: Array<FamilyReturning> = []
	const b = supply.relation(internal("after deletions"))
	if (replacing.kind !== "none") {
		const a = supply.relation(internal("re-inserted row"))
		const returned = keyFirst(relation).map((field) => ({
			field,
			alias: supply.column(internal("re-inserted returned"))
		}))
		const into = supply.relation(internal("re-inserted table"))
		const insert = supply.relation(internal("family re-insert"))
		ctes.push(
			cte(insert, {
				kind: "insert",
				with: undefined,
				table: w.names.relation(name),
				alias: into,
				onConflict: undefined,
				columns: columns.map((c) => installed(w, name, c.column)),
				source: {
					kind: "query",
					query: select(
						provedCore(
							"keyed",
							columns.map((c) =>
								targetAs(
									written(w, finalOf(a, c.key), c.type),
									supply.column(internal("re-inserted column"))
								)
							),
							[
								{
									kind: "joins",
									first: cteRefAs(written_.name, a),
									steps: [{ kind: "cross", source: cteRefAs(barrier, b) }]
								}
							],
							replacing.kind === "sequence" ? replacedAt(a, replacing.scan) : undefined
						)
					)
				},
				returning: returned.map((x) =>
					targetAs(col(into, w.names.column(name, x.field.name)), x.alias)
				)
			})
		)
		out.push({
			cte: insert,
			columns: returned.map((x) => returnedColumn(col(insert, x.alias), x.field.type, x.alias)),
			relation: name,
			result: insertedResult(relation, []),
			rows: "facts"
		})
	}
	const settable = member.layout.columns.filter((c) => c.settable)
	const [firstSettable, ...restSettable] = settable
	if (firstSettable !== undefined && replacing.kind !== "every") {
		const t = supply.relation(internal("updated table"))
		const a = supply.relation(internal("updated row"))
		const set = mapNonEmpty([firstSettable, ...restSettable], (c): Assignment => ({
			column: installed(w, name, c.column),
			value: written(w, finalOf(a, c.key), c.type)
		}))
		const changed = mapNonEmpty([firstSettable, ...restSettable], (c) =>
			not(
				typedEq(
					c.type,
					col(t, installed(w, name, c.column)),
					written(w, finalOf(a, c.key), c.type),
					w.names
				)
			)
		)
		const fields = keyFirst(relation)
		const update = supply.relation(internal("family update"))
		const returning = updateReturning(w, supply, relation, fields, update)
		const copied = memberCopies(w, supply, relation, set)
		ctes.push(
			cte(update, {
				kind: "update",
				with: undefined,
				table: w.names.relation(name),
				alias: t,
				set: assignments(w.generation(name), t, set),
				from: [
					{
						kind: "joins",
						first: cteRefAs(written_.name, a),
						steps: [{ kind: "cross", source: cteRefAs(barrier, b) }]
					}
				],
				where: and([
					...mapNonEmpty(relation.primaryFields, (f) =>
						typedEq(
							f.type,
							col(t, w.names.column(name, f.name)),
							col(a, columnAt(written_, columnKeyOf(f.name))),
							w.names
						)
					),
					...keyedAmong(w, supply, name, t, written_.name, shapedHeld(relation, written_)),
					...(replacing.kind === "sequence" ? [not(replacedAt(a, replacing.scan))] : []),
					or(changed)
				]),
				returning: [...returning.returning, ...(copied?.returning ?? [])],
				region: drawnRegion(own, name)
			})
		)
		if (copied !== undefined) {
			copyWrites(w, supply, ctes, copied.write(update), [])
		}
		out.push({
			cte: update,
			columns: returning.columns,
			relation: name,
			result: updatedResult(relation, fields),
			rows: "facts"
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
	supply: NameSupply,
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
			name: supply.relation(internal("recount last")),
			group: mapNonEmpty(family.group, () => supply.column(internal("recount group"))),
			count: supply.column(internal("recount count")),
			columns: new Map(ends.map((e) => [e.key, supply.column(internal("recount end"))] as const))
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
				...heldAmong(
					w,
					supply,
					{ cte: r.groups.name, alias: g },
					{ kind: "group", family, alias: m, at }
				)
			])
		}
		const indexColumn = installed(w, memberName, family.shape.index)
		/** Each arm reads the groups under an alias of its own. */
		const g1 = supply.relation(internal("recount group row"))
		const s = supply.relation(internal("recount scanned"))
		const g2 = supply.relation(internal("recount stored group"))
		const m = supply.relation(internal("recount stored last"))
		const g3 = supply.relation(internal("recount empty group"))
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
								r.scan.group.map((c) => col(s, c)),
								g1,
								r.groups.group
							),
							eq(col(s, r.scan.slot), binary("-", col(g1, r.groups.kept), lit.int(1, bigint)))
						])
					)
				],
				here(g1)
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
						tableAs(w, memberName, m),
						and([
							memberInGroup(m, g2),
							eq(col(m, indexColumn), binary("-", col(g2, r.groups.kept), lit.int(1, bigint)))
						])
					)
				],
				and([
					here(g2),
					not({
						kind: "isTrue",
						expr: ge(
							binary("-", col(g2, r.groups.kept), lit.int(1, bigint)),
							col(g2, r.groups.first)
						)
					})
				])
			),
			provedCore(
				"keyed",
				[
					...groupTargets(g3),
					targetAs(col(g3, r.groups.kept), last.count),
					...ends.map((e) => targetAs(endStart(w, family, e, owner), columnAt(last, e.key)))
				],
				[cteRefAs(r.groups.name, g3)],
				and([here(g3), eq(col(g3, r.groups.kept), lit.int(0, bigint))])
			)
		]
		ctes.push(cte(last.name, select(unionAll("disjoint", arms))))
		return { family, last }
	})
}

/** The columns of the row of the owner relation `owner` at alias `alias` a family's group names. */
const ownerKeyAt = (
	w: WriteContext,
	owner: string,
	family: Family,
	alias: string
): ReadonlyArray<Expr> => family.group.map((gr) => col(alias, w.names.column(owner, gr.owner.name)))

/** The arm of a family's recounted groups (`Last`): each group's owner row joined by the key its group names, by index. */
const recountArm = (w: WriteContext, supply: NameSupply, owner: RelationInfo, x: Last): KeyArm => {
	const l = supply.relation(internal("recount source"))
	const owned = supply.relation(internal("recounted owner key"))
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
		where: undefined,
		key: storedKey(w, { kind: "key", relation: owner }, owned)
	}
}

/**
 * The recount of a mutable owner relation's touched groups no later statement recounts (see the header): each
 * family's count, the kept count, and each end, its last member's column at the kept count less one (`recountLasts`);
 * one UPDATE of the owner rows whose count or an end changes.
 */
const recountOf = (
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	owner: RelationInfo,
	list: NonEmptyReadonlyArray<Redrawn>,
	barrier: string
): FamilyReturning => {
	const name = owner.name
	const lasts = recountLasts(w, supply, ctes, name, list)
	const o = supply.relation(internal("recounted owner"))
	/** The recount source's row of the owner row's group, read as `l`. */
	const at = (family: Family, last: PerGroup, l: string) =>
		sameGroupExprs(w.names, family, ownerKeyAt(w, name, family, o), l, last.group)
	const keyset = keysetOf(
		w,
		supply,
		ctes,
		{ kind: "key", relation: owner },
		mapNonEmpty(lasts, (x) => recountArm(w, supply, owner, x)),
		undefined
	)
	const k = supply.relation(internal("recounted key"))
	/** A family's recounted value of an owner column, else its stored one: a recounted count or end is never NULL. */
	const recounted = (family: Family, last: PerGroup, column: string, stored: Expr): Expr => {
		const l = supply.relation(internal("recount value"))
		return firstNonNull([
			{
				kind: "subquery",
				query: simpleSelect([target(col(l, column))], [cteRefAs(last.name, l)], at(family, last, l))
			},
			stored
		])
	}
	return recountUpdate(
		w,
		supply,
		ctes,
		owner,
		o,
		lasts,
		(x, column, stored) => recounted(x.family, x.last, column, stored),
		() => {
			const b = supply.relation(internal("recount after deletions"))
			return {
				from: [cteRefAs(barrier, b), cteRefAs(keyset.name, k)],
				at: and([keyedAt(w, k, keyset, o), ...keysetAmong(w, supply, keyset, o)])
			}
		}
	)
}

/** One copy an owner axis carries (ir/copies.ts). */
type Copy = CopyHop["copies"][number]

/**
 * A family statement whose writes of one relation would otherwise be several updates that may meet at a row, which
 * PostgreSQL updates once (sql/regions.ts), its updates of each relation merged into one (`mergedWrite`): each relation
 * it updates, its writes' relations in the order their copies flow, each before every relation it copies into, with the
 * copy hops its one write fires (`FiredHop`).
 */
interface Merging {
	readonly order: ReadonlyArray<{
		readonly relation: RelationInfo
		readonly fired: ReadonlyArray<FiredHop>
	}>
}

/**
 * The writes a family statement makes beside its members' (`EditedMember`) that its merged writes set too (`Merging`),
 * as `mergingOf` reads them, naming nothing: the member relations whose families' seams it sets, the families whose
 * owners' groups it recounts, and each redraw of the stored members of the groups a family's appends draw whole, by its
 * relation and the columns it sets (write/family/additions.ts, its appends' seams, recounts and redraws).
 */
export interface OtherWriters {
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
 * seams (written.ts Seam) and redraws (`WholeRedraw`) and each owner relation's recounted families' last members
 * (`Last`), by the relation's name.
 */
interface OtherWrites {
	readonly seams: ReadonlyMap<string, NonEmptyReadonlyArray<Seam>>
	readonly lasts: ReadonlyMap<string, NonEmptyReadonlyArray<Last>>
	readonly redraws: ReadonlyMap<string, NonEmptyReadonlyArray<WholeRedraw>>
}

/** A merging statement's merge (`Merging`) and the other writes it sets (`OtherWrites`). */
export interface Merged {
	readonly merging: Merging
	readonly other: OtherWrites
}

/** The columns a member's own update in place sets (`writesOf`): every settable column, none where the statement
 * re-places every row it writes. */
const ownSettable = (member: EditedMember): ReadonlyArray<RowColumn> =>
	replacingKind(member) === "every" ? [] : member.layout.columns.filter((c) => c.settable)

/**
 * The columns a member's own update in place may change (`ownSettable`): a caller's or an instant field only where its
 * puts state it, since a refill changes copies alone and a redraw drawn and accumulated columns alone (`merged`).
 */
const ownChanging = (member: EditedMember): ReadonlyArray<RowColumn> => {
	const stated = new Set(
		member.puts === undefined ? [] : member.puts.input.stated.map((c) => columnKeyOf(c.name))
	)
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
 * recount as an owner (`recountOf`), the seams, the recount and each redraw the statement's other writes set
 * (`OtherWriters`), and the copies its owners' writes carry into it (copies.ts copyWrites), each a write of the
 * relation's own, each copy update the statement's writes fire unmerged one write, a copy update's own copy updates
 * too; it is merged where it has two of them, but a lone family's own update and its seams where its rows are only the
 * ones its deletes redraw, which its drawn rows' region holds apart from its seams' (`drawnRegion`), or where it
 * re-places rows and its seams, recount, redraws or copies may write one of them, which its re-insert must then read
 * (`mergedWrite`). A statement merges every relation where any one is merged, the copies' order then the order of its
 * writes.
 */
export const mergingOf = (
	w: WriteContext,
	members: ReadonlyArray<EditedMember>,
	relations: ReadonlyMap<string, RelationInfo>,
	other: OtherWriters
): Merging | undefined => {
	interface Entry {
		readonly relation: RelationInfo
		readonly member: EditedMember | undefined
		/** The families whose groups of the relation's rows the statement recounts, its members' (`recountOf`) and its
		 * other writes' (`OtherWriters`). */
		readonly recount: Array<Family>
		readonly otherRecount: Array<Family>
		readonly fired: Map<CopyHop, Set<Copy>>
	}
	const entries = new Map<string, Entry>()
	const entryOf = (relation: RelationInfo): Entry =>
		entries.getOrInsertComputed(relation.name, () => ({
			relation,
			member: undefined,
			recount: [],
			otherRecount: [],
			fired: new Map()
		}))
	for (const member of members) {
		if (entries.has(member.relation.name)) {
			defect(`a family statement that edits ${member.relation.name} twice`)
		}
		entries.set(member.relation.name, {
			relation: member.relation,
			member,
			recount: [],
			otherRecount: [],
			fired: new Map()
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
		columns: ReadonlyArray<RowColumn>
	): ((column: NativeColumn) => boolean) => {
		const set = new Set(columns.map((c) => installed(w, relation.name, c.column)))
		return changesThrough(relation, (c) => set.has(installed(w, relation.name, c)))
	}
	/** Adds the copy hops a write of the entry's relation that may change `changes` fires, but `drawn`'s. */
	const fire = (
		entry: Entry,
		changes: (column: NativeColumn) => boolean,
		drawn: ReadonlyArray<Family>
	): void => {
		for (const f of firedHops(w, entry.relation.name, changes, drawn)) {
			const copies = entry.fired.getOrInsertComputed(f.hop, () => new Set())
			for (const c of f.copies) {
				copies.add(c)
			}
		}
	}
	/** The copy updates the statement's writes would fire unmerged, each its own UPDATE of its member relation, a copy
	 * update's in turn (copies.ts copyWrites), counted by the relation's name. */
	const unmerged = new Map<string, number>()
	const cascade = (
		relation: RelationInfo,
		changes: (column: NativeColumn) => boolean,
		drawn: ReadonlyArray<Family>
	): void => {
		for (const f of firedHops(w, relation.name, changes, drawn)) {
			const into = f.hop.family.member
			unmerged.set(into.name, (unmerged.get(into.name) ?? 0) + 1)
			cascade(
				into,
				changesThrough(into, (c) => f.copies.some((x) => columnKey(x.from) === columnKey(c))),
				[]
			)
		}
	}
	for (const entry of entries.values()) {
		const name = entry.relation.name
		if (entry.member !== undefined && isNonEmpty(ownSettable(entry.member))) {
			cascade(entry.relation, changesOf(entry.relation, ownSettable(entry.member)), [])
			fire(entry, changesOf(entry.relation, ownChanging(entry.member)), [])
		}
		/** Its other writes' redraws (`OtherWriters`), each one update unmerged, each firing the copies of every column it
		 * sets (write/family/additions.ts redrawnUpdate). */
		const redraws = other.redraws.filter((r) => r.relation.name === name)
		for (const r of redraws) {
			const changes = changesOf(entry.relation, r.columns)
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
	/** The member relations the fired hops copy into, by name, each with the columns they copy into it. */
	const intoOf = (): ReadonlyMap<
		string,
		{ readonly relation: RelationInfo; readonly from: ReadonlySet<ColumnKey> }
	> => {
		const out = new Map<
			string,
			{ readonly relation: RelationInfo; readonly from: Set<ColumnKey> }
		>()
		for (const entry of entries.values()) {
			for (const [hop, copies] of entry.fired) {
				const into = out.getOrInsertComputed(hop.family.member.name, () => ({
					relation: hop.family.member,
					from: new Set()
				}))
				for (const c of copies) {
					into.from.add(columnKey(c.from))
				}
			}
		}
		return out
	}
	const size = (): number =>
		[...entries.values()].reduce(
			(n, e) => n + 1 + [...e.fired.values()].reduce((m, copies) => m + copies.size, 0),
			0
		)
	for (let grown = true; grown;) {
		const before = size()
		for (const into of intoOf().values()) {
			fire(
				entryOf(into.relation),
				changesThrough(into.relation, (c) => into.from.has(columnKey(c))),
				[]
			)
		}
		grown = size() !== before
	}
	const merges = [...entries.values()].some((entry) => {
		const member = entry.member
		const own = member !== undefined && isNonEmpty(ownSettable(member))
		const seam = member?.families.some((f) => f.family.owner.mutable) ?? false
		const recount = isNonEmpty(entry.recount)
		const otherSeam = other.seams.some((r) => r.name === entry.relation.name)
		const otherRecount = isNonEmpty(entry.otherRecount)
		const otherRedraws = other.redraws.filter((r) => r.relation.name === entry.relation.name).length
		const copies = unmerged.get(entry.relation.name) ?? 0
		const writes =
			[own, seam, recount, otherSeam, otherRecount].filter((x) => x).length + otherRedraws + copies
		/** A lone family's seams, which no row its update in place writes may be: its written rows are only the ones its
		 * deletes redraw, from the slot after each seam on. */
		const seamApart =
			member?.families.length === 1 && member.puts === undefined && waysOf(member).length === 0
		const reinserts = member !== undefined && replacingKind(member) !== "none"
		return (
			(writes >= 2 && !(writes === 2 && own && seam && seamApart)) ||
			(reinserts &&
				(recount ||
					otherRecount ||
					otherSeam ||
					otherRedraws > 0 ||
					copies > 0 ||
					(seam && !seamApart)))
		)
	})
	if (!merges) {
		return undefined
	}
	const order: Array<Merging["order"][number]> = []
	const pending = [...entries.values()]
	while (isNonEmpty(pending)) {
		/** The first pending relation no other pending relation's write copies into; none where copy writes' relations
		 * copy into each other, which no order of one write a relation runs: the statement's writes then go unmerged,
		 * which its emission holds apart or refuses (sql/regions.ts). */
		const at = pending.findIndex(
			(e) =>
				!pending.some(
					(p) =>
						p !== e && [...p.fired.keys()].some((hop) => hop.family.member.name === e.relation.name)
				)
		)
		const [next] = at < 0 ? [] : pending.splice(at, 1)
		if (next === undefined) {
			return undefined
		}
		order.push({
			relation: next.relation,
			fired: (w.copies.get(next.relation.name) ?? []).flatMap((hop): ReadonlyArray<FiredHop> => {
				const fired = next.fired.get(hop)
				const copies = fired === undefined ? [] : hop.copies.filter((c) => fired.has(c))
				return isNonEmpty(copies) ? [{ hop, copies }] : []
			})
		})
	}
	return { order }
}

/**
 * A member's written rows as its relation's merged write reads them (`mergedWrite`): every row its edit writes
 * (`writtenOf`), each column at its final value, and, where the statement re-places some of its written rows, whether
 * it re-places the row.
 */
interface OwnRows {
	readonly shaped: Shaped
	readonly replaced: string | undefined
}

/** A member's written rows (`OwnRows`), a CTE pushed onto `ctes`. */
const ownRows = (
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	read: Read,
	own: ReadonlyArray<Redrawn>,
	replacing: Replacing
): OwnRows => {
	const layout = read.member.layout
	const rows = writtenOf(w, supply, ctes, read, own)
	const shaped = shapedCte(supply, "merged own", layoutKeys(layout))
	const replaced =
		replacing.kind === "none" ? undefined : supply.column(internal("merged re-placed"))
	const a = supply.relation(internal("merged written"))
	ctes.push(
		cte(
			shaped.name,
			select(
				provedCore(
					"keyed",
					[
						...layoutColumns(layout).map((c) =>
							targetAs(written(w, rows.finalOf(a, c.key), c.type), columnAt(shaped, c.key))
						),
						...(replaced === undefined
							? []
							: [
									targetAs(
										replacing.kind === "sequence"
											? rows.replacedAt(a, replacing.scan)
											: lit.bool(true),
										replaced
									)
								])
					],
					[cteRefAs(rows.written.name, a)],
					undefined
				)
			)
		)
	)
	return { shaped, replaced }
}

/** The arm of the members of the owners a fired copy hop's owner write changed (`CopyInto`) whose copies differ from the
 * owners' new values, at their keys. */
const copyArm = (
	w: WriteContext,
	supply: NameSupply,
	relation: RelationInfo,
	c: CopyInto
): KeyArm => {
	const name = relation.name
	const family = c.fired.hop.family
	const h = supply.relation(internal("copied owner source"))
	const m = supply.relation(internal("copied member"))
	return {
		held: { cte: c.changed.name, alias: h },
		hops: [
			{
				kind: "group",
				family,
				alias: m,
				at: (pair) => col(h, defined(c.changed.group[family.group.indexOf(pair)], "a copied key"))
			}
		],
		where: or(
			mapNonEmpty(c.fired.copies, (copy, i) =>
				not(
					factFieldEq(
						copy.type,
						col(m, installed(w, name, copy.from)),
						col(h, defined(c.changed.copies[i], "a copied value")),
						w.names
					)
				)
			)
		),
		key: storedKey(w, { kind: "key", relation }, m)
	}
}

/**
 * The arm of the stored members a redraw draws again (`WholeRedraw`), at their keys: each member of a group its scan
 * draws at the slot the scan drew it at, its own, by its family's group, as every other reach of a family's members is,
 * none an appended row's. A scan's rows are its union of stored and appended members, whose keys bind none of the
 * stored rows' fields.
 */
const redrawArm = (
	w: WriteContext,
	supply: NameSupply,
	relation: RelationInfo,
	r: WholeRedraw
): KeyArm => {
	const family = r.family
	const h = supply.relation(internal("redrawn scan row"))
	const m = supply.relation(internal("redrawn stored member"))
	return {
		held: { cte: r.scan.name, alias: h },
		hops: [
			{
				kind: "group",
				family,
				alias: m,
				at: (pair) => col(h, defined(r.scan.group[family.group.indexOf(pair)], "a redrawn group"))
			}
		],
		where: eq(col(m, installed(w, relation.name, family.shape.index)), col(h, r.scan.slot)),
		key: storedKey(w, { kind: "key", relation }, m)
	}
}

/**
 * A source of the rows a relation's merged write writes (`mergedWrite`): its arm, which reaches each stored row it
 * writes, read as `row`, from a row of its CTE, read as the arm's held alias, at most one of which reaches a stored row;
 * and each column it draws there, by key, the column of its CTE that holds its value.
 */
interface MergedSource {
	readonly arm: KeyArm
	readonly row: string
	readonly draws: ReadonlyMap<ColumnKey, string>
}

/** The source of the rows of `shaped`, a CTE keyed by `relation`'s primary key, at the stored rows at that key. */
const keyedSource = (
	w: WriteContext,
	supply: NameSupply,
	relation: RelationInfo,
	shaped: Shaped,
	draws: ReadonlyMap<ColumnKey, string>
): MergedSource => {
	const r = supply.relation(internal("merged source"))
	const s = supply.relation(internal("merged source row"))
	return {
		arm: {
			held: { cte: shaped.name, alias: r },
			hops: [
				{
					kind: "key",
					relation,
					alias: s,
					at: (f) => col(r, columnAt(shaped, columnKeyOf(f.name)))
				}
			],
			where: undefined,
			key: storedKey(w, { kind: "key", relation }, s)
		},
		row: s,
		draws
	}
}

/** The source of an arm whose last hop reaches the stored rows a merged write writes. */
const reachedSource = (arm: KeyArm, draws: ReadonlyMap<ColumnKey, string>): MergedSource => {
	const last = arm.hops.at(-1)
	if (last === undefined) {
		defect("a merged write's source that reaches no stored row")
	}
	return { arm, row: last.alias, draws }
}

/**
 * A column of a merged write's sources (`mergedSources`): at each stored row, the value of `key` the first of `by` that
 * draws it there holds, the stored row's column `stored` where none does, of `type`; `value` the column each source's
 * row holds its own value under, `column` the one the sources' CTE holds the first under.
 */
interface MergedCell {
	readonly key: ColumnKey
	readonly stored: string
	readonly type: ScalarType
	readonly by: NonEmptyReadonlyArray<MergedSource>
	readonly value: string
	readonly column: string
}

/** Whether a merged write re-places a row: the column of the source of the member's written rows (`OwnRows`) that says
 * it, and the columns the sources' rows and their CTE hold it under (`mergedSources`). */
interface MergedReplaced {
	readonly source: MergedSource
	readonly held: string
	readonly value: string
	readonly column: string
}

/**
 * The sources of a relation's merged write (`MergedSource`) at the stored rows they reach, a CTE pushed onto `ctes`:
 * each row once at its key, by one GROUP BY over every source's rows (keyset.ts tagged), with each cell's value
 * (`MergedCell`) and, where the write re-places some rows, whether it re-places the row. Each source's row holds its own
 * value of each column it draws and the stored row's of every other, so the first of a cell's values ordered by its
 * sources, the stored one last, is the value it takes: one a source supplies, NULL as any other, never a NULL that
 * stands for a source that does not reach the row, as an outer join's would. A row of each source joins the stored row
 * it reaches at its key, and the GROUP BY reads each once, by one sort or hash, whatever PostgreSQL estimates the
 * sources at.
 */
const mergedSources = (
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	relation: RelationInfo,
	sources: NonEmptyReadonlyArray<MergedSource>,
	cells: ReadonlyArray<MergedCell>,
	replaced: MergedReplaced | undefined
): Keyset => {
	const name = supply.relation(internal("merged sources"))
	const columns = mapNonEmpty(relation.primaryFields, () =>
		supply.column(internal("merged sources key"))
	)
	const d = supply.relation(internal("merged source rows"))
	const key = mapNonEmpty(relation.primaryFields, () =>
		supply.column(internal("merged source key"))
	)
	const tag = supply.column(internal("tag"))
	const tagOf = (s: MergedSource): Expr => {
		const i = sources.indexOf(s)
		if (i < 0) {
			defect("a merged write's cell drawn by none of its sources")
		}
		return lit.int(i, types.integer)
	}
	const arm = (s: MergedSource, i: number) =>
		core(
			[
				...s.arm.key.map((e) => target(e)),
				target(lit.int(i, types.integer)),
				...cells.map((c) => {
					const drawn = c.by.includes(s) ? s.draws.get(c.key) : undefined
					return target(
						written(
							w,
							drawn === undefined ? col(s.row, c.stored) : col(s.arm.held.alias, drawn),
							c.type
						)
					)
				}),
				...(replaced === undefined
					? []
					: [
							target(s === replaced.source ? col(s.arm.held.alias, replaced.held) : lit.bool(false))
						])
			],
			[reachFrom(w, supply, s.arm)],
			s.arm.where
		)
	const keyExprs = mapNonEmpty(key, (c) => col(d, c))
	/** A cell's value of the row: its sources' values ordered by their order in the cell, the stored one last, the first. */
	const first = (c: MergedCell): Expr =>
		written(
			w,
			{
				kind: "subscript",
				array: {
					...call("array_agg", [col(d, c.value)]),
					orderBy: [
						asc({
							kind: "case",
							operand: undefined,
							whens: mapNonEmpty(c.by, (s, j) => ({
								when: eq(col(d, tag), tagOf(s)),
								result: lit.int(j, types.integer)
							})),
							else: lit.int(c.by.length, types.integer)
						})
					]
				},
				index: lit.int(1, types.integer)
			},
			c.type
		)
	ctes.push(
		cte(
			name,
			namedBody(
				select(
					grouped(
						core(
							[
								...keyExprs.map((e) => target(e)),
								...cells.map((c) => target(first(c))),
								...(replaced === undefined
									? []
									: [target(call("bool_or", [col(d, replaced.value)]))])
							],
							[
								derived(
									namedQuery(operandSelect(operandUnionAll(mapNonEmpty(sources, arm))), [
										...key,
										tag,
										...cells.map((c) => c.value),
										...(replaced === undefined ? [] : [replaced.value])
									]),
									d,
									false
								)
							],
							undefined
						),
						[...keyExprs]
					)
				),
				[
					...columns,
					...cells.map((c) => c.column),
					...(replaced === undefined ? [] : [replaced.column])
				]
			)
		)
	)
	return { name, access: { kind: "key", relation }, columns }
}

/**
 * What a relation's merged write sets (`mergedWrite`): where the statement edits it, its member's read and own redraws
 * (`writesOf`); its families' seams (written.ts seamUpdate), its members' and its other writes' (`OtherWrites`); its
 * redrawn families of mutable owners it owns, which the statement recounts (`recountOf`); the last members of the groups
 * its other writes recount and the stored members its other writes draw whole (`OtherWrites`); the copies its owners'
 * writes before it carry into it (`CopyInto`); and the copy hops its write fires (`FiredHop`).
 */
interface MergedSources {
	readonly relation: RelationInfo
	readonly read: Read | undefined
	readonly own: ReadonlyArray<Redrawn>
	readonly seams: ReadonlyArray<Seam>
	readonly recounted: ReadonlyArray<Redrawn>
	readonly lasts: ReadonlyArray<Last>
	readonly redraws: ReadonlyArray<WholeRedraw>
	readonly copies: ReadonlyArray<CopyInto>
	readonly fired: ReadonlyArray<FiredHop>
}

/** A column a merged write sets: its installed name and its type. */
interface MergedColumn {
	readonly column: string
	readonly type: ScalarType
}

/**
 * The writes of one relation of a merging statement (`Merging`), after its deletions, each row the statement writes
 * written once: every row any of its writes reaches (`MergedSources`), its member's written rows, each family's seam
 * whose successor changes, each recounted group's owner, each stored member a family's appends draw whole and each
 * member whose copy an owner write before it changed, every source's rows read once at their stored rows' keys by one
 * GROUP BY (`mergedSources`) and each key joined to its stored row, each column at its final value: the first of a
 * changed copy, a seam's successor, a recount's count or end, a redraw's drawn value, the member's own final value
 * where the statement writes the row, and the stored one (`merged row`). Each written row the statement re-places is
 * inserted again at those values, and each other row updated in place by one UPDATE where any column changes, which
 * returns the rows whose own or redrawn columns change as the facts of its own update and its redraws (`writesOf`,
 * write/family/additions.ts redrawnUpdate), each other row whose count or an end changes as a recount's counts
 * (`recountOf`), and the columns the copy hops it fires carry, whose changed owners its members' writes read
 * (`CopyInto`).
 */
const mergedWrite = (
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	x: MergedSources,
	barrier: string
): {
	readonly returnings: ReadonlyArray<FamilyReturning>
	readonly copies: ReadonlyArray<CopyInto>
} => {
	const relation = x.relation
	const name = relation.name
	const read = x.read
	const replacing: Replacing = read === undefined ? { kind: "none" } : replacingOf(read, x.own)
	const settable = read === undefined ? [] : ownSettable(read.member)
	const own =
		read !== undefined && (isNonEmpty(settable) || replacing.kind !== "none")
			? ownRows(w, supply, ctes, read, x.own, replacing)
			: undefined
	const reinserted =
		read !== undefined && replacing.kind !== "none" ? read.member.layout : undefined
	const pkKeys = mapNonEmpty(relation.primaryFields, (f) => columnKeyOf(f.name))
	/** Each family's seams whose successor changes, a CTE each at the member's key and successor. */
	const seams = isNonEmpty(x.seams)
		? seamParts(w, x.seams).map((p) => {
				const key = columnKey({ kind: "law", column: p.f.next })
				const shaped = shapedCte(supply, "merged seam", [...pkKeys, key])
				const m = supply.relation(internal("merged seam member"))
				const g = supply.relation(internal("merged seam group"))
				ctes.push(
					cte(
						shaped.name,
						select(
							provedCore(
								"keyed",
								[
									...relation.primaryFields.map((f) =>
										targetAs(
											col(m, w.names.column(name, f.name)),
											columnAt(shaped, columnKeyOf(f.name))
										)
									),
									targetAs(p.successor(m, g), columnAt(shaped, key))
								],
								[cteRefAs(p.s.groups.name, g), tableAs(w, name, m)],
								and([
									...p.isSeam(m, g),
									not(typedEq(p.f.count.type, col(m, p.next), p.successor(m, g), w.names))
								])
							)
						)
					)
				)
				return { part: p, key, shaped }
			})
		: []
	const lasts: ReadonlyArray<Last> = [
		...(isNonEmpty(x.recounted) ? recountLasts(w, supply, ctes, name, x.recounted) : []),
		...x.lasts
	]
	if (new Set(lasts.map((l) => familyKey(l.family.id))).size !== lasts.length) {
		defect(`a merged write of ${name} that recounts a family twice`)
	}
	const ownSources =
		own === undefined ? [] : [keyedSource(w, supply, relation, own.shaped, own.shaped.columns)]
	const seamSources = seams.map((s) =>
		keyedSource(w, supply, relation, s.shaped, new Map([[s.key, columnAt(s.shaped, s.key)]]))
	)
	const lastSources = lasts.map((l) =>
		reachedSource(
			recountArm(w, supply, relation, l),
			new Map([[columnKeyOf(l.family.count.name), l.last.count], ...l.last.columns])
		)
	)
	const copySources = x.copies.map((c) =>
		reachedSource(
			copyArm(w, supply, relation, c),
			new Map(
				c.fired.copies.map(
					(copy, i) =>
						[columnKey(copy.from), defined(c.changed.copies[i], "a copied value")] as const
				)
			)
		)
	)
	const redraws = x.redraws.map((r) => ({
		columns: r.columns,
		source: reachedSource(
			redrawArm(w, supply, relation, r),
			new Map(r.columns.map((c) => [c.key, columnAt(r.scan, c.key)] as const))
		)
	}))
	const redrawSources = redraws.map((r) => r.source)
	const sources = [...ownSources, ...seamSources, ...lastSources, ...copySources, ...redrawSources]
	if (!isNonEmpty(sources)) {
		if (isNonEmpty(x.fired)) {
			defect(`a merged write of ${name} that fires copies and writes no row`)
		}
		return { returnings: [], copies: [] }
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
		const fields = [
			l.family.count,
			...[...l.last.columns.keys()].map((key) =>
				defined(
					endColumns(l.family).find((f) => columnKeyOf(f.name) === key),
					`the end ${key} of ${name}`
				)
			)
		]
		for (const f of fields) {
			const key = columnKeyOf(f.name)
			setAt(key, w.names.column(name, f.name), f.type)
			if (!counted.some((c) => c.key === key)) {
				counted.push({ key, column: w.names.column(name, f.name), type: f.type })
			}
		}
	}
	for (const c of x.copies) {
		for (const copy of c.fired.copies) {
			setAt(columnKey(copy.from), installed(w, name, copy.from), copy.type)
		}
	}
	for (const r of redraws) {
		for (const c of r.columns) {
			setAt(c.key, installed(w, name, c.column), c.type)
		}
	}
	if (pkKeys.some((key) => set.has(key))) {
		defect(`a merged write of ${name} that sets its key`)
	}
	const k = supply.relation(internal("merged key"))
	const t = supply.relation(internal("merged stored row"))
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
			value: supply.column(internal("merged source value")),
			column: supply.column(internal("merged value"))
		}))
		return col(k, cell.column)
	}
	/** A column's final value: the first value another write draws of it, a changed copy, a seam's successor, a recount's
	 * count or end, a redraw's drawn value, else the member's own final value where the statement writes the row, else
	 * the stored one. */
	const finalOf = (key: ColumnKey, s: MergedColumn): Expr =>
		sourced(
			key,
			s.column,
			s.type,
			[...copySources, ...seamSources, ...lastSources, ...redrawSources, ...ownSources].filter(
				(source) => source.draws.has(key)
			)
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
		...(reinserted === undefined ? pkKeys : layoutKeys(reinserted)),
		...set.keys()
	]) {
		if (!keys.includes(key)) {
			keys.push(key)
		}
	}
	const rows = shapedCte(supply, "merged row", keys)
	const layoutAt = new Map(
		(reinserted === undefined ? [] : layoutColumns(reinserted)).map((c) => [c.key, c] as const)
	)
	/**
	 * A column's value in the merged row: a field of the key the stored row's own, which binds whatever the read of that
	 * row binds, the written row's being equal by their join; a column the write sets its final value; any other the
	 * written row's.
	 */
	const valueAt = (key: ColumnKey): Expr => {
		const keyField = relation.primaryFields.find((f) => columnKeyOf(f.name) === key)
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
	const replaced: MergedReplaced | undefined =
		own?.replaced === undefined
			? undefined
			: {
					source: defined(ownSources[0], `the written rows of ${name}`),
					held: own.replaced,
					value: supply.column(internal("merged source re-placed")),
					column: supply.column(internal("merged re-placed"))
				}
	const replacedFlag =
		replaced === undefined
			? undefined
			: { alias: supply.column(internal("merged re-placed row")), value: col(k, replaced.column) }
	/** A column a write sets at `value` changes from the stored row's. */
	const changes = (c: RowColumn, value: (column: string) => Expr): Expr => {
		const column = installed(w, name, c.column)
		return not(factFieldEq(c.type, col(t, column), value(column), w.names))
	}
	/** Whether the row's facts change: a column the member's own final value sets, as its own update in place tests
	 * (`writesOf`), or one a redraw sets at the value it draws, as its update in place tests (write/family/additions.ts
	 * redrawnUpdate). */
	const factsChanges = (): Expr | undefined => {
		const changed = [
			...settable.map((c) => changes(c, (column) => ownOf(c.key, column, c.type))),
			...redraws.flatMap((r) =>
				r.columns.map((c) => changes(c, (column) => sourced(c.key, column, c.type, [r.source])))
			)
		]
		return isNonEmpty(changed) ? or(changed) : undefined
	}
	const factsChange =
		isNonEmpty(settable) || isNonEmpty(redraws)
			? { alias: supply.column(internal("merged facts change")) }
			: undefined
	/** Whether a recount changes the row's count or an end, a row whose facts change aside. */
	const countChange = isNonEmpty(counted)
		? {
				alias: supply.column(internal("merged count change")),
				value: (): Expr => {
					const counts = or(
						mapNonEmpty(counted, (c) =>
							not(factFieldEq(c.type, col(t, c.column), finalOf(c.key, c), w.names))
						)
					)
					const factsChanged = factsChanges()
					return factsChanged === undefined ? counts : and([counts, not(factsChanged)])
				}
			}
		: undefined
	const factsChanged = factsChanges()
	const targets = [
		...keys.map((key) => targetAs(valueAt(key), columnAt(rows, key))),
		...(replacedFlag === undefined ? [] : [targetAs(replacedFlag.value, replacedFlag.alias)]),
		...(factsChange === undefined || factsChanged === undefined
			? []
			: [targetAs(factsChanged, factsChange.alias)]),
		...(countChange === undefined ? [] : [targetAs(countChange.value(), countChange.alias)])
	]
	const keyset = mergedSources(w, supply, ctes, relation, sources, [...cells.values()], replaced)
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
									source: tableAs(w, name, t),
									on: and([keyedAt(w, k, keyset, t), ...keysetAmong(w, supply, keyset, t)])
								}
							]
						}
					],
					undefined
				)
			)
		)
	)
	const returnings: Array<FamilyReturning> = []
	const b = supply.relation(internal("after deletions"))
	if (reinserted !== undefined) {
		const flag = defined(replacedFlag, `the re-placed rows of ${name}`)
		const columns = layoutColumns(reinserted)
		const a = supply.relation(internal("re-inserted row"))
		const returned = keyFirst(relation).map((field) => ({
			field,
			alias: supply.column(internal("re-inserted returned"))
		}))
		const into = supply.relation(internal("re-inserted table"))
		const insert = supply.relation(internal("family re-insert"))
		ctes.push(
			cte(insert, {
				kind: "insert",
				with: undefined,
				table: w.names.relation(name),
				alias: into,
				onConflict: undefined,
				columns: columns.map((c) => installed(w, name, c.column)),
				source: {
					kind: "query",
					query: select(
						provedCore(
							"keyed",
							columns.map((c) =>
								targetAs(
									col(a, columnAt(rows, c.key)),
									supply.column(internal("re-inserted column"))
								)
							),
							[
								{
									kind: "joins",
									first: cteRefAs(rows.name, a),
									steps: [{ kind: "cross", source: cteRefAs(barrier, b) }]
								}
							],
							col(a, flag.alias)
						)
					)
				},
				returning: returned.map((r) =>
					targetAs(col(into, w.names.column(name, r.field.name)), r.alias)
				)
			})
		)
		returnings.push({
			cte: insert,
			columns: returned.map((r) => returnedColumn(col(insert, r.alias), r.field.type, r.alias)),
			relation: name,
			result: insertedResult(relation, []),
			rows: "facts"
		})
	}
	const [firstSet, ...restSet] = [...set]
	if (firstSet === undefined) {
		if (isNonEmpty(x.fired)) {
			defect(`a merged write of ${name} that fires copies and updates no row`)
		}
		return { returnings, copies: [] }
	}
	const t2 = supply.relation(internal("updated table"))
	const a2 = supply.relation(internal("updated row"))
	const update = supply.relation(internal("family update"))
	const parts = [
		...(factsChange === undefined
			? []
			: [{ flag: factsChange.alias, fields: keyFirst(relation), rows: "facts" as const }]),
		...(countChange === undefined
			? []
			: [
					{
						flag: countChange.alias,
						fields: recountFields(
							relation,
							lasts.map((l) => l.family)
						),
						rows: "counts" as const
					}
				])
	].map((p) => {
		const part = supply.relation(
			internal(p.rows === "facts" ? "family update facts" : "family update counts")
		)
		return {
			...p,
			part,
			returned: updateReturning(w, supply, relation, p.fields, part),
			alias: supply.column(internal("updated flag"))
		}
	})
	const fired = isNonEmpty(x.fired) ? firedReturning(w, supply, relation, x.fired) : undefined
	const setList = mapNonEmpty([firstSet, ...restSet], ([key, s]) => ({ key, ...s }))
	ctes.push(
		cte(update, {
			kind: "update",
			with: undefined,
			table: w.names.relation(name),
			alias: t2,
			set: assignments(
				w.generation(name),
				t2,
				mapNonEmpty(setList, (s): Assignment => ({
					column: s.column,
					value: col(a2, columnAt(rows, s.key))
				}))
			),
			from: [
				{
					kind: "joins",
					first: cteRefAs(rows.name, a2),
					steps: [{ kind: "cross", source: cteRefAs(barrier, b) }]
				}
			],
			where: and([
				...mapNonEmpty(relation.primaryFields, (f) =>
					typedEq(
						f.type,
						col(t2, w.names.column(name, f.name)),
						col(a2, columnAt(rows, columnKeyOf(f.name))),
						w.names
					)
				),
				...keyedAmong(w, supply, name, t2, rows.name, shapedHeld(relation, rows)),
				...(replacedFlag === undefined ? [] : [not(col(a2, replacedFlag.alias))]),
				or(
					mapNonEmpty(setList, (s) =>
						not(factFieldEq(s.type, col(t2, s.column), col(a2, columnAt(rows, s.key)), w.names))
					)
				)
			]),
			returning: [
				...parts.flatMap((p) => [...p.returned.returning, targetAs(col(a2, p.flag), p.alias)]),
				...(fired?.returning ?? [])
			],
			region: { kind: "rows", of: `the written rows of ${name}` }
		})
	)
	for (const p of parts) {
		const u = supply.relation(internal("updated part row"))
		ctes.push(
			cte(
				p.part,
				select(
					provedCore(
						"keyed",
						p.returned.returning.map((r) => {
							const alias = defined(r.alias, "a returned column's alias")
							return targetAs(col(u, alias), alias)
						}),
						[cteRefAs(update, u)],
						col(u, p.alias)
					)
				)
			)
		)
		returnings.push({
			cte: p.part,
			columns: p.returned.columns,
			relation: name,
			result: updatedResult(relation, p.fields),
			rows: p.rows
		})
	}
	return {
		returnings,
		copies:
			fired === undefined
				? []
				: x.fired.map((f) => copyInto(w, supply, ctes, fired.write(update), f))
	}
}
