/**
 * A stratum's family additions as one statement: every member its edits append, inserted with the values its families
 * draw, and every owner those appends recount, computed by PostgreSQL from the groups as the statement finds them, so
 * the write reads nothing back to the host and goes in the call's one flight.
 *
 * For each member relation the stratum appends to, its appended rows are those of each of its sources (`RowSource`) no
 * stored row repeats exactly (rule 0: no change): its insert and put slots' facts, and the rows its stratum's nested
 * writes fill, which the host's walk drew every sequence column of (write/family/nesting.ts). Each of its families draws
 * the rows of the sources it draws, every family its slots' and a counted family its nested rows', a union where it
 * draws both:
 *
 * - the groups they join, each with its kept count, the slots past its stored members, `max(index) + 1`, which the
 *   group's (group, index) key reads in one probe: a group's members hold its slots 0 … n − 1 at every statement of a
 *   write, its removals' statement (write/family/removals.ts) leaving them dense again;
 * - each group's seed, its stored member at the kept count's slot less one, which the first appended member's
 *   predecessor copies and accumulators continue;
 * - the appended members at the kept count's slots on, in key order (a counted family's order is hidden), each with
 *   its group's new count and its owner's columns: a stored owner's, else those of the owner a nested write of the
 *   stratum inserts in this statement, else the copy's base, so its insert meets the family's owner axis at the
 *   statement's end, as a member naming no owner does;
 * - its scan (write/family/scan.ts), which draws each appended member's index, successor, owner copies, predecessor
 *   copies and fold planes in slot order;
 * - each group's seam: its seed's successor set to the first appended slot (write/family/written.ts seamUpdate), the
 *   one stored member an append changes, so an append writes its owner, its appended members and that member,
 *   whatever the length of its group, and no member holds its owner's count for a cascade to rewrite.
 *
 * A counted family of a mutable owner whose drawn values read a settled copy, a copy along its own owner axis of an
 * owner column its own fill writes, its count or a generated field over it (ir/fill.ts GroupStart `whole`), draws each
 * group its scan draws whole instead: an append changes that copy on every member, so the scan runs from slot 0 over
 * the group's stored members, at their own slots, and its appended rows after them, each copy at the group's new count
 * as the host's fill draws a fresh group, and the statement updates the stored members in place at every column the
 * family draws beside inserting the appended ones (`wholeRows`, `redrawnUpdate`). Its owner's recount reads the scan's
 * last member as any other's, and its copy writes skip the family's own members, which the statement drew already.
 *
 * A counted family's fresh groups are no scan's: a group whose owner the stratum inserts and which holds no stored
 * member, its kept count 0, is the call's whole, which the host drew, its owner's counts and ends and every member's
 * columns (runtime/write/bind.ts freshOwners), and the statement takes the host's members of it in the scan's place
 * (`HostDrawn`), so each group is drawn by one engine. Whether the host drew a group is read beside its kept count with no
 * join, and an exact repeat of a stored owner whose group holds stored members is the scan's, past them. A closed
 * owner's family takes no member once inserted, so a member the stratum adds to a closed owner's group that holds stored
 * members, which its scan draws past them as any append to a stored group, breaks that family's law, and the member's
 * inserts refuse it in the statement, witnessed by the member's key, in the call's one flight (`joinedArms`); one it
 * adds to a stored closed owner's group of no member meets the owner's count, never recounted, at the commit, which
 * its deferred foreign key refuses and the shell diagnoses (adapter/apply/run.ts unmatchedWitness).
 *
 * The appended rows are inserted whole, each with every family's columns. Each mutable owner they join, and each the
 * stratum puts whose groups its edits touch, whose recount the removals leave to this statement after the put, is
 * recounted by one UPDATE of its relation, where its count or an end changes: each family's count, and each end from
 * its last member, which reaches no member but by a copy its owner axis carries and cascades; a stratum that
 * appends nothing still writes this statement for those puts. A put whose payload it folds (write/frontend/schedule.ts
 * FoldedPut) has that payload set by the same UPDATE, its owner's one write of the statement (removals.ts mergedWrite),
 * which refuses a put's target a concurrent commit took away. An owner the stratum inserts
 * carries its counts and ends in its own insert, which its appends meet (runtime/write/bind.ts freshOwners), and an immutable
 * owner's family is fixed when it is inserted, so no role holds UPDATE on it and this statement writes none.
 * Immediate foreign keys are checked at the statement's end, so a member and its owner's new count are judged together.
 *
 * The statement returns each recounted owner's count and ends after and before, and then the facts it inserted, each
 * part's rows behind its tag, which the outcome reads as a family statement's. PostgreSQL runs a data-modifying CTE as
 * the statement reads its rows, so every recount runs before any insert: a write appending to a stored group writes its
 * owner's row first. The owner's UPDATE is a write of its unit's rows, which the call holds exclusively from before its
 * first statement (analysis/isolation/borrows.ts), so two writes appending to one group never run at once: the later
 * reads the earlier's counts and ends, and never draws a (group, index) key the earlier drew.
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
import { domainLawIdentity } from "#compiler/analysis/theory/theory.ts"
import { grizzleFieldName } from "#compiler/core/field-name.ts"
import { identifierOf } from "#compiler/core/identity.ts"
import type { LawId, ParamId, StoredRelationName } from "#compiler/core/ids.ts"
import { typedEq } from "#compiler/ir/compare.ts"
import { baseLiteral, type Family, isSequence } from "#compiler/ir/family.ts"
import { type GroupStart, type FillColumn, settledOf } from "#compiler/ir/fill.ts"
import {
	type Computed,
	type Head,
	headStamped,
	headText,
	type Stamped,
	stampAt
} from "#compiler/ir/instant.ts"
import {
	familyKey,
	type LawField,
	type NativeColumn,
	type RelationInfo,
	type ColumnKey,
	columnKey,
	fieldColumnKey,
	fieldColumn
} from "#compiler/ir/law.ts"
import type { FilledRows } from "#compiler/ir/products.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import type { StratumAt } from "#compiler/ir/stratum.ts"
import { arraysSource, relationColumns, unchecked } from "#compiler/lower/conservative/context.ts"
import { lowerLiteral } from "#compiler/lower/conservative/expr/index.ts"
import type { LaidLayout } from "#compiler/runtime/write/nesting.ts"
import { drawnNarrowing } from "#compiler/scalar/natural.ts"
import type {
	Assignment,
	Cte,
	Expr,
	FromItem,
	JoinStep,
	Select,
	SetArm,
	Target
} from "#compiler/sql/ast.ts"
import {
	and,
	arrays,
	asc,
	binary,
	call,
	cast,
	col,
	core,
	cte,
	cteRef,
	cteRefAs,
	derived,
	distinctCore,
	eq,
	exists,
	firstNonNull,
	gt,
	join,
	le,
	lit,
	ne,
	not,
	notExists,
	operandSelect,
	operandUnionAll,
	or,
	provedCore,
	qualifiedCall,
	select,
	simpleSelect,
	subquery,
	target,
	targetAs,
	types,
	unionAll,
	windowOf
} from "#compiler/sql/build.ts"
import { internal, namedBody, namedQuery } from "#compiler/sql/naming.ts"
import { writtenSublink } from "#compiler/sql/written.ts"
import { fieldColumns } from "#compiler/write/defined.ts"
import { updateWithCopies } from "#compiler/write/family/copies.ts"
import { one, written } from "#compiler/write/family/keyset.ts"
import {
	type Deferring,
	type DrawIn,
	type EditedMember,
	type Last,
	mergingOf,
	riderWrites,
	type WholeRedraw,
	writtenApart
} from "#compiler/write/family/removals.ts"
import {
	type PerGroup,
	type Read,
	readAt,
	type ScanRows,
	type Scanned,
	scanGroup,
	scannedValue,
	sameGroupExprs,
	type Shaped
} from "#compiler/write/family/scan.ts"
import {
	candidateGate,
	endStart,
	familyEnds,
	layoutColumn,
	layoutColumns,
	type LaidRows,
	type RowColumn,
	type RowLayout
} from "#compiler/write/family/statements.ts"
import {
	fieldsEq,
	columnAt,
	drawnScan,
	countOver,
	type FamilyWriteSql,
	insertedResult,
	type OwnerReads,
	ownerReadsOf,
	type FamilyReturning,
	rowNumber,
	shapedCte,
	type FilledSlots,
	type SlotReader,
	slotReader,
	recountUpdate,
	type Seam,
	seamUpdate,
	taggedRows,
	updatedResult,
	updateReturning
} from "#compiler/write/family/written.ts"
import type { MemberSlot } from "#compiler/write/frontend/compile.ts"
import type { CopySource, OwnerCopy } from "#compiler/write/frontend/schedule.ts"
import { type FamilySource, familyInput, readInput } from "#compiler/write/insert/input.ts"
import {
	type CallValues,
	callColumn,
	callValuesCte,
	callValuesNames,
	type HeadStamps,
	headStampsCte,
	headStampsNames
} from "#compiler/write/insert/stamp.ts"
import {
	keyFirst,
	beginStatement,
	returnedColumn,
	startOf,
	type WriteContext
} from "#compiler/write/insert/statement.ts"
import {
	type ObjectRefusal,
	ownRefusal,
	type RelationUniques,
	unseenAt
} from "#compiler/write/insert/unique.ts"
import {
	atFields,
	bound,
	type Equal,
	type HeldKey,
	installed,
	keyedAmong,
	probeGroup,
	probeKey,
	storedAt
} from "#compiler/write/probe.ts"
import { raised, refusalRank, refusalRef, type SourcedArm } from "#compiler/write/refusal.ts"

/**
 * Where a member relation's appended rows come from:
 * - its slots: its insert slot, whose facts no stored row repeats exactly are appended, and its put slot, whose facts
 *   at no key a row stores are appended, a new member or one the stratum's removals deleted from its old groups
 *   (write/family/removals.ts); every family draws them;
 * - the rows a nested write of its stratum fills (write/family/nesting.ts), every column of its row layout but those
 *   its counted families fill after the walk (`sentLayout`), those no stored row repeats at every field the walk fills
 *   (`walked`), which they state: a nested owner's counts and ends of its counted families are drawn as its stratum's
 *   appends to it would leave a fresh owner (runtime/write/bind.ts freshOwners), and where it is stored, they are its
 *   stored group's, which its counted families' appends recount. Its counted families draw them, and the walk drew its
 *   sequences'.
 */
export type RowSource =
	| {
			readonly kind: "slots"
			readonly slots: NonEmptyReadonlyArray<{
				readonly as: "inserts" | "puts"
				readonly slot: MemberSlot
				/** The fields its facts leave out that this statement stamps: a stamped nesting's root's (write/family/
				 * nesting.ts Nesting `stamps`), and a member's insert's, the fields the call computes and every instant and
				 * place its rows leave out (write/frontend/instants.ts stampsOf); none for any other slot. */
				readonly stamps: ReadonlyArray<Stamped>
			}>
	  }
	| {
			readonly kind: "nestedRows"
			readonly stratum: StratumAt
			/** The slot of the nested write whose rows they are. */
			readonly input: ParamId
			/** The columns its rows hold, their sent layout's (runtime/write/nesting.ts sentLayout) and those this statement
			 * stamps, in their layout's order. */
			readonly layout: RowLayout
			readonly walked: ReadonlySet<ColumnKey>
			/** The fields its rows leave out that this statement stamps (write/family/nesting.ts Nesting `stamps`). */
			readonly stamps: ReadonlyArray<Stamped>
	  }
	| DescribedRows

/**
 * A query's rows of a relation the stratum inserts (RowSource `described`): the described source of its insert, every
 * member of that insert's operation unioned (frontend/compile.ts StratumEdit `described`), read inline by this
 * statement or from the carrier its plan fills where a statement before this one changes what the query reads
 * (write/schedule/plan.ts familyStepsOf); the fields its facts state, in its relation's order; and the fields they leave
 * out that this statement stamps (write/frontend/instants.ts stampsOf). The database computes them, so no host fill
 * draws a group they join: every family draws them by its scan, and every owner they name that the stratum inserts is
 * inserted by this statement, its counts and ends its scans' (`candidatesOf`).
 */
export interface DescribedRows {
	readonly kind: "described"
	readonly source: Exclude<FamilySource, { readonly kind: "slot" }>
	readonly stated: NonEmptyReadonlyArray<LawField>
	readonly stamps: ReadonlyArray<Stamped>
}

/** Whether the rows of `source` state the column `key`, at which an appended row repeats a stored one: a slot's stated
 * fields (insert/input.ts RelationInput), and a nested row's every column the walk fills, and the fields the call
 * computes for either; never a column a counted family draws, which its stored group holds. */
const statesColumn = (source: RowSource, key: ColumnKey): boolean => {
	switch (source.kind) {
		case "slots":
			return source.slots.some(
				({ slot, stamps }) =>
					slot.input.stated.some((c) => fieldColumnKey(c) === key) || computes(stamps, key)
			)
		case "nestedRows":
			return source.walked.has(key) || computes(source.stamps, key)
		case "described":
			return source.stated.some((f) => fieldColumnKey(f) === key) || computes(source.stamps, key)
	}
}

/** Whether `stamps` fill the column `key` with the call's value, a computed field, which the call states as its host
 * rows state their fields, one value for all of them (ir/instant.ts Stamp `call`). */
const computes = (stamps: ReadonlyArray<Stamped>, key: ColumnKey): boolean =>
	stamps.some((st) => st.stamp.kind === "call" && fieldColumnKey(st.field) === key)

/** A source of the rows of an owner relation the stratum inserts that an additions statement reads an owner copy from
 * (schedule.ts CopySource `held`): one of its slots' stated facts, the stratum's nested rows of it, or a query's rows of
 * it this statement inserts (`DescribedRows`). */
export type OwnerRows =
	| { readonly kind: "slot"; readonly slot: MemberSlot }
	| Extract<RowSource, { readonly kind: "nestedRows" }>
	| DescribedRows

/**
 * How a family's fresh groups reach its additions statement. A group is fresh where the stratum inserts its owner and
 * stores none of its members: the call holds it whole, so the host's fresh fill draws it, its owner and its members
 * (runtime/write/bind.ts freshOwners), and the statement inserts its members as drawn, where the family's scan draws
 * every group holding a stored member, each group by one engine of one rule (ir/fill.ts FillColumn).
 * - `none`: a sequence, whose members the nested walk draws and its own statement sends;
 * - `drawn`: a counted family, its fresh groups' members in their fresh layout (write/program/decide.ts freshLayoutOf),
 *   the stratum's (ir/products.ts FilledRows `fresh`), and the stamps of the key and group fields that layout leaves
 *   out, the call's one value of each, which the statement fills the host's members with as it fills its own rows
 *   (write/frontend/compile.ts FreshFill `stamps`, `stampedSources`).
 */
export type FreshGroups =
	| { readonly kind: "none" }
	| {
			readonly kind: "drawn"
			readonly stratum: StratumAt
			readonly layout: LaidLayout
			readonly stamps: ReadonlyArray<Stamped>
	  }

/**
 * What a conflict at a member relation's primary key is refused as: its own key's law (`own`); or, a sequence member
 * keyed by its owner's key and its drawn index alone (`owner`), its owner's primary key's law with the owner's key, read
 * from the member's group fields. Every owner a ChangeSet inserts is fresh and its members stand at slots 0 … n − 1
 * (write/family/nesting.ts), so such a member meets a stored row at its key only where its owner already stood with
 * members, whose value the inserted owner's differs from: the conflict is its owner's key's, never a slot the caller
 * named, since grizzle draws the index: a session opened at a key that stands with members is refused at the
 * session's primary key, never its member's. A group field that is a key generation is its owner's key too
 * (analysis/theory/fill.ts generatedAt), its key's CHECK refusing a member whose own reads generate another.
 */
export type MemberKey =
	| { readonly kind: "own" }
	| {
			readonly kind: "owner"
			readonly relation: string
			readonly law: LawId
			readonly group: NonEmptyReadonlyArray<{ readonly member: LawField; readonly owner: LawField }>
	  }

/** The key a conflict of `relation`'s primary key is refused at (MemberKey), among its families `families`, the owner's
 * primary key's law `ownerLaw` read for a sequence's owner. */
export const memberKeyOf = (
	relation: RelationInfo,
	families: ReadonlyArray<Family>,
	ownerLaw: (owner: string) => LawId
): MemberKey => {
	const sequence = families.find(
		(f) =>
			f.member.name === relation.name &&
			f.shape.kind === "ordered" &&
			relation.primary.fields.length === f.group.length + 1 &&
			relation.primary.fields.every(
				(k) =>
					(f.shape.kind === "ordered" && k.name === f.shape.index.field.name) ||
					f.group.some((g) => g.member.name === k.name)
			)
	)
	return sequence === undefined
		? { kind: "own" }
		: {
				kind: "owner",
				relation: sequence.owner.name,
				law: ownerLaw(sequence.owner.name),
				group: sequence.group
			}
}

/** What `member`'s inserts refuse a conflict at each unique object as (insert/unique.ts ObjectRefusal): its primary key's
 * by its key (MemberKey), every other object's its own. */
const memberRefusal = (member: AppendedMember): ObjectRefusal => {
	const own = ownRefusal(member.relation.name)
	const key = member.key
	return (u, value) =>
		u !== member.uniques.arbiter || key.kind === "own"
			? own(u, value)
			: {
					kind: "law",
					law: key.law,
					relation: key.relation,
					key: key.group.map((g) => ({
						field: g.owner.name,
						expr: value(g.member),
						type: g.member.type
					}))
				}
}

/** A member relation a stratum appends to, with where its rows come from and what draws them. */
export interface AppendedMember {
	readonly relation: RelationInfo
	/**
	 * Its unique objects (write/insert/unique.ts RelationUniques): its primary key, whose law a stored row at its key with
	 * other stated fields raises, and every other object its insert's probe checks.
	 */
	readonly uniques: RelationUniques
	/** Every column its rows are written with (statements.ts rowLayout). */
	readonly layout: RowLayout
	readonly sources: NonEmptyReadonlyArray<RowSource>
	/** Its families, each drawing the appended rows of the sources it draws (`RowSource`) by the columns its fill layout
	 * gives it at the member's position in the family, in fill order (ir/fill.ts FillLayout), each group that holds
	 * stored members from where its fill order starts it (ir/fill.ts GroupStart). */
	readonly families: ReadonlyArray<{
		readonly family: Family
		readonly drawn: ReadonlyArray<FillColumn>
		readonly start: GroupStart
		readonly fresh: FreshGroups
	}>
	/** The counted families it owns, in the law model's order, whose counts and ends its rows hold (`ownedColumns`). */
	readonly owns: ReadonlyArray<Family>
	/** What a conflict at its primary key is refused as (MemberKey). */
	readonly key: MemberKey
	/**
	 * The member relations whose rows an edit of it refills (FamilyAdditions `riders`), each drawn again from the rows
	 * this statement appends of it (write/family/removals.ts riderWrites): a stored row a put moves to another group is
	 * inserted again at its new slot, which no cascade follows, so its own members' copies of its columns follow it here.
	 */
	readonly riders: ReadonlyArray<EditedMember>
}

/**
 * A count or an end of one of a member relation's own counted families, as its row holds it: the owner's field, the
 * family, and what the family's last member holds of it: its index, one less than the count, or the column the
 * family's last axis carries into the end.
 */
interface OwnedColumn {
	readonly field: LawField
	readonly family: Family
	readonly held:
		| { readonly kind: "count" }
		| { readonly kind: "end"; readonly column: NativeColumn }
}

/** Each count and end of `member`'s own counted families (`OwnedColumn`), by its field's key, the first family that holds
 * it in the law model's order. */
const ownedColumns = (member: AppendedMember): ReadonlyMap<ColumnKey, OwnedColumn> => {
	const owned = new Map<ColumnKey, OwnedColumn>()
	const claim = (field: LawField, family: Family, held: OwnedColumn["held"]): void => {
		const key = fieldColumnKey(field)
		owned.getOrInsertComputed(key, () => ({ field, family, held }))
	}
	for (const family of member.owns) {
		claim(family.count, family, { kind: "count" })
		for (const e of familyEnds(family)) {
			claim(e.field, family, { kind: "end", column: e.to })
		}
	}
	return owned
}

/** Whether `family` draws the appended rows of `source`: every family draws its slots' and a query's, a counted one its
 * nested rows'. */
const draws = (family: Family, source: RowSource): boolean =>
	source.kind !== "nestedRows" || !isSequence(family)

/** An owner relation the stratum puts, whose groups of `families`, each a family of a member the stratum edits, its
 * additions recount after the put, as the removals leave them (write/family/removals.ts); and where its payload is
 * written: by the put's own statements, or by this statement, at the payload's `fields` (write/frontend/schedule.ts
 * FoldedPut). */
export interface PutOwner {
	readonly owner: RelationInfo
	readonly slot: MemberSlot
	readonly families: NonEmptyReadonlyArray<Family>
	readonly payload:
		| { readonly kind: "own" }
		| { readonly kind: "folded"; readonly fields: NonEmptyReadonlyArray<LawField> }
}

/** One source's appended rows of a member relation, drawn: its rows' CTE and the scan of each family that draws it. */
interface Drawn {
	readonly member: AppendedMember
	readonly source: RowSource
	readonly appended: Shaped
	readonly scans: ReadonlyArray<{ readonly family: Family; readonly scan: Scanned }>
}

/**
 * The riders of every member the additions append (AppendedMember `riders`), one per relation: each member lists every
 * rider of its stratum, each family with the refills rooted at its own appends, so a rider's families are each member's,
 * their refills together.
 */
const combinedRiders = (members: ReadonlyArray<AppendedMember>): ReadonlyArray<EditedMember> => {
	const out = new Map<string, EditedMember>()
	for (const rider of members.flatMap((m) => m.riders)) {
		const name = rider.relation.name
		const known = out.get(name)
		if (known === undefined) {
			out.set(name, rider)
			continue
		}
		if (known.families.length !== rider.families.length) {
			defect(`the riders of ${name} with other families`)
		}
		out.set(name, {
			...known,
			families: mapNonEmpty(known.families, (f, i) => {
				const other = defined(rider.families[i], `a family of the rider ${name}`)
				if (familyKey(other.family.id) !== familyKey(f.family.id)) {
					defect(`the riders of ${name} with other families`)
				}
				return { ...f, refills: [...f.refills, ...other.refills] }
			})
		})
	}
	return [...out.values()]
}

/**
 * The family additions of a stratum (see the header): its appended members' inserts and its mutable owners' recounts,
 * as one statement of the write's flight.
 */
export const additionsSql = (
	w: WriteContext,
	members: ReadonlyArray<AppendedMember>,
	putOwners: ReadonlyArray<PutOwner>,
	ownerCopies: ReadonlyArray<OwnerCopy>,
	ownerRows: ReadonlyMap<string, NonEmptyReadonlyArray<OwnerRows>>,
	deferring: ReadonlyArray<Deferring>,
	relations: ReadonlyMap<string, RelationInfo>,
	filled: FilledSlots
): FamilyWriteSql => {
	const params = beginStatement(w)
	const ctes: Array<Cte> = []
	const stated = slotReader(w, ctes, filled)
	/** Each nested write's rows of each relation, a CTE pushed at its first read and shared by every later one. */
	const nestedRead = new Map<string, Shaped>()
	const sent: NestedReader = (relation, source) =>
		nestedRead.getOrInsertComputed(nestedRowsKey(relation, source), () =>
			nestedRowsCte(w, ctes, relation, sentOf(source))
		)
	/** Every source's rows as the statement reads them, each source this statement stamps with its stamps beside them
	 * (`stampedSources`). */
	const { slots, nested, described, stamped } = stampedSources(w, ctes, members, stated, sent)
	/** Each of a member's families that draws the appended rows of one of its sources (`draws`). */
	const drawing = (member: AppendedMember) =>
		member.families.filter((f) => member.sources.some((source) => draws(f.family, source)))
	/** Each mutable owner's families whose groups an append joins. */
	const appending = (member: AppendedMember) =>
		drawing(member).filter((f) => f.family.owner.mutable)
	const riders = combinedRiders(members)
	/** The puts whose payload the statement writes (PutOwner `payload`), each with its facts. */
	const folded = putOwners.flatMap((p) =>
		p.payload.kind === "folded"
			? [{ relation: p.owner, facts: slots(p.owner.name, p.slot), fields: p.payload.fields }]
			: []
	)
	/** Whether the statement merges its writes of each relation (removals.ts mergingOf): its riders' and its own seams,
	 * recounts, redraws and folded puts, which then set none apart. */
	const merging = mergingOf(w, riders, relations, {
		puts: folded.map(({ relation, fields }) => ({ relation, fields })),
		seams: members
			.filter((m) => appending(m).some((f) => f.start.kind === "kept"))
			.map((m) => m.relation),
		recounts: [
			...new Map(
				[
					...members.flatMap((m) => appending(m).map((f) => f.family)),
					...putOwners.flatMap((p) => p.families)
				].map((f) => [familyKey(f.id), f] as const)
			).values()
		],
		redraws: members.flatMap((m) =>
			drawing(m)
				.filter((f) => f.start.kind === "whole")
				.map((f) => ({ relation: m.relation, columns: redrawnColumns(m, f.drawn) }))
		)
	})
	/** Each appended member relation's seams and redraws and each owner's recounted families' last members, by name,
	 * which the merged writes set where the statement merges. */
	const otherSeams = new Map<string, NonEmptyReadonlyArray<Seam>>()
	const otherLasts = new Map<string, NonEmptyReadonlyArray<Last>>()
	const otherRedraws = new Map<string, NonEmptyReadonlyArray<WholeRedraw>>()
	/** The rows of an owner relation the stratum inserts whose copied columns the parameters hold (schedule.ts
	 * CopySource `held`), each source as this statement reads it (schedule.ts HeldSource): a slot's facts or the
	 * stratum's nested rows, with the stamps it takes of them where it appends the owner (`stampedSources`). */
	const ownerShapes = (owner: string): ReadonlyArray<Shaped> =>
		defined(ownerRows.get(owner), `the rows of ${owner} a held copy reads`).map((rows) => {
			switch (rows.kind) {
				case "slot":
					return slots(owner, rows.slot)
				case "nestedRows":
					return nested(defined(relations.get(owner), `the owner relation ${owner}`), rows)
				case "described":
					return described(defined(relations.get(owner), `the owner relation ${owner}`), rows)
			}
		})
	/** Each member's scans, one per family, of the union of the sources the family draws. */
	const scanned: Array<{ readonly family: Family; readonly scan: Scanned }> = []
	/** The updates in place of the stored members of the groups a family's appends draw whole (ir/fill.ts GroupStart). */
	const redrawn: Array<FamilyReturning> = []
	/** Each kept family's seam (write/family/written.ts seamUpdate), written after every recount: PostgreSQL runs a
	 * data-modifying CTE no part reads once the statement's rows are read, after each recount, which takes its owner's
	 * row first, and the statement states them in that order. */
	const seams: Array<Cte> = []
	const drawn = members.flatMap((member): ReadonlyArray<Drawn> => {
		const sources = member.sources.map((source) => ({
			source,
			appended: appendedOf(w, ctes, member, source, { slots, nested, described }),
			scans: new Array<{ readonly family: Family; readonly scan: Scanned }>()
		}))
		/** Each source's rows with every column the families scanned so far drew. */
		const rows = new Map(sources.map((x) => [x, x.appended] as const))
		/** The seams of the member's families of mutable owners whose groups it draws from their kept counts, set by one
		 * UPDATE of the member's relation. */
		const memberSeams: Array<Seam> = []
		/** The redraws of the member's stored members of the groups its families' appends draw whole, which the merged
		 * write of the member's relation sets where the statement merges. */
		const memberRedraws: Array<WholeRedraw> = []
		/** The member's sequence first, each family after reading the rows with every column the families before it
		 * drew: a counted family's fold may step or select the copy a sequence's owner axis gives the member. */
		const ordered = member.families.toSorted(
			(a, b) => Number(!isSequence(a.family)) - Number(!isSequence(b.family))
		)
		for (const { family, drawn: columns, start, fresh } of ordered) {
			const read = sources.filter((x) => draws(family, x.source))
			const [first, ...rest] = read
			if (first === undefined) {
				continue
			}
			const input = unionOf(
				w,
				ctes,
				mapNonEmpty([first, ...rest], (x) => defined(rows.get(x), "a source's rows"))
			)
			const scan = appendScan(
				w,
				ctes,
				member,
				family,
				columns,
				input,
				(column) =>
					defined(
						ownerCopies.find((c) => c.family === familyKey(family.id) && c.column === column),
						`where ${member.relation.name}'s owner copy ${column} reads its owner`
					).source,
				() => ownerShapes(family.owner.name),
				(field) =>
					folded
						.filter(
							(p) =>
								p.relation.name === family.owner.name && p.fields.some((f) => f.name === field.name)
						)
						.map((p) => p.facts),
				stamped,
				start,
				fresh
			)
			scanned.push({ family, scan })
			switch (start.kind) {
				case "whole": {
					const redrawing = redrawnColumns(member, columns)
					if (merging === undefined) {
						redrawn.push(redrawnUpdate(w, ctes, member, redrawing, scan))
					} else {
						memberRedraws.push({ family, scan, columns: redrawing })
					}
					break
				}
				case "closed":
					break
				case "kept":
					memberSeams.push({
						family,
						groups: {
							name: scan.name,
							group: scanGroup(family, scan),
							first: scan.first,
							count: scan.count
						},
						where: (g) => eq(col(g, scan.slot), col(g, scan.first))
					})
					break
			}
			for (const x of read) {
				x.scans.push({ family, scan })
				rows.set(
					x,
					withDrawn(w, ctes, member, defined(rows.get(x), "a source's rows"), scan, columns)
				)
			}
		}
		if (isNonEmpty(memberSeams)) {
			if (merging === undefined) {
				seamUpdate(w, seams, memberSeams)
			} else {
				otherSeams.set(member.relation.name, memberSeams)
			}
		}
		if (isNonEmpty(memberRedraws)) {
			otherRedraws.set(member.relation.name, memberRedraws)
		}
		return sources.map((x) => ({ member, source: x.source, appended: x.appended, scans: x.scans }))
	})
	const inserts = members.flatMap((member) => {
		const [first, ...rest] = drawn.filter((d) => d.member === member)
		if (first === undefined) {
			return []
		}
		const candidates = mapNonEmpty([first, ...rest], (d) => ({
			d,
			rows: candidatesOf(
				w,
				ctes,
				d,
				scanned.filter((x) => x.family.owner.name === member.relation.name && !isSequence(x.family))
			)
		}))
		const gates = probeGates(
			w,
			ctes,
			member,
			mapNonEmpty(candidates, (c) => c.rows),
			joinedArms(
				w,
				member,
				scanned.filter((x) => x.family.member.name === member.relation.name)
			)
		)
		return candidates.map(({ d, rows }) => insertOf(w, ctes, d, rows, gates))
	})
	/** Each mutable owner relation's recounted families, each with its appends' scan and the facts of its put, by owner
	 * name. */
	const owners = new Map<string, Map<Family, Recounted>>()
	const recountedOf = (family: Family): Recounted => {
		const byFamily = owners.getOrInsertComputed(
			family.owner.name,
			() => new Map<Family, Recounted>()
		)
		const known = byFamily.get(family)
		if (known !== undefined) {
			return known
		}
		const fresh: Recounted = { family, scans: [], puts: [] }
		byFamily.set(family, fresh)
		return fresh
	}
	for (const s of scanned) {
		if (s.family.owner.mutable) {
			recountedOf(s.family).scans.push(s.scan)
		}
	}
	for (const put of putOwners) {
		const facts = slots(put.owner.name, put.slot)
		for (const family of put.families) {
			recountedOf(family).puts.push(facts)
		}
	}
	const recounts: Array<FamilyReturning> = []
	for (const [ownerName, byFamily] of owners) {
		const [first, ...rest] = [...byFamily.values()]
		if (first !== undefined) {
			const owner = defined(relations.get(ownerName), `the owner relation ${ownerName}`)
			if (merging === undefined) {
				recounts.push(recountOf(w, ctes, owner, [first, ...rest]))
			} else {
				otherLasts.set(ownerName, appendLasts(w, ctes, owner, [first, ...rest]))
			}
		}
	}
	if (merging === undefined && isNonEmpty(folded)) {
		defect("a family additions statement that writes a put's payload apart from its recount")
	}
	const drawIn = (): DrawIn => ({
		w,
		ctes,
		slots,
		deferred: deferring.map((d) => ({ ...d, facts: slots(d.relation, d.slot) }))
	})
	const rewritten = (relation: StoredRelationName, family: Family): Shaped =>
		defined(
			scanned.find(
				(x) => x.family.member.name === relation && familyKey(x.family.id) === familyKey(family.id)
			),
			`the appends of ${relation} a refill starts from`
		).scan
	/** The riders, drawn again from the rows the members' scans append, a moved row among them: each member's apart, or
	 * where the statement merges, every member's at once, whose merged writes set its seams, recounts and redraws too. */
	const riding =
		merging === undefined
			? members.flatMap((member): ReadonlyArray<FamilyReturning> =>
					isNonEmpty(member.riders)
						? riderWrites(drawIn(), member.riders, rewritten, relations, writtenApart)
						: []
				)
			: riderWrites(drawIn(), riders, rewritten, relations, {
					kind: "merged",
					merging,
					other: {
						seams: otherSeams,
						lasts: otherLasts,
						redraws: otherRedraws,
						puts: new Map(
							folded.map(({ relation, facts, fields }) => [
								relation.name,
								{ kind: "folded", facts, fields }
							])
						)
					}
				})
	appendAll(ctes, seams)
	const [firstReturning, ...restReturnings] = [...recounts, ...inserts, ...redrawn, ...riding]
	if (firstReturning === undefined) {
		defect("a family additions statement appends or recounts a put owner")
	}
	return taggedRows(w, ctes, [firstReturning, ...restReturnings], params)
}

/** `rows` with every column `scan` drew beside its own, by the member's key: what the next family's scan reads. */
const withDrawn = (
	w: WriteContext,
	ctes: Array<Cte>,
	member: AppendedMember,
	rows: Shaped,
	scan: Scanned,
	columns: ReadonlyArray<FillColumn>
): Shaped => {
	const added = columns.map((c) => columnKey(c.column)).filter((k) => !rows.columns.has(k))
	const next = shapedCte(w, "appended with drawn", [...rows.columns.keys(), ...added])
	const a = w.cx.supply.relation(internal("drawn row"))
	const s = w.cx.supply.relation(internal("drawn scan"))
	ctes.push(
		cte(
			next.name,
			select(
				provedCore(
					"keyed",
					[
						...[...rows.columns].map(([k, c]) => targetAs(col(a, c), columnAt(next, k))),
						...added.map((k) => targetAs(col(s, columnAt(scan, k)), columnAt(next, k)))
					],
					[
						join(
							cteRefAs(rows.name, a),
							cteRefAs(scan.name, s),
							fieldsEq(
								w,
								member.relation.primary.fields,
								(f) => col(s, columnAt(scan, fieldColumnKey(f))),
								(f) => col(a, columnAt(rows, fieldColumnKey(f)))
							)
						)
					],
					[]
				)
			)
		)
	)
	return next
}

/**
 * A member relation's appended rows of one source (`RowSource`): its insert slot's facts no stored row repeats exactly,
 * every field its fact carries equal (rule 0 makes such an insert no change), and its put slot's facts at no key a row
 * stores; or its nested rows no stored row repeats exactly, each with every column of its sent layout.
 *
 * A slot's rows hold every count and end of the member's own counted families (`ownedColumns`): an insert's row is a
 * fresh owner, by its key law, and holds them as its slot carries them, drawn from the stratum's appends to it
 * (runtime/write/bind.ts freshOwners), or at their starts. A put's row may be a stored one the stratum moves to another
 * group, which the removals deleted (write/family/removals.ts) and its families' members still name, so it holds each
 * as its group's last member holds it, the count one past its index and an end the column it is carried from, and as
 * an insert's row does where its group holds no member.
 */
const appendedOf = (
	w: WriteContext,
	ctes: Array<Cte>,
	member: AppendedMember,
	source: RowSource,
	readers: Pick<StampedReaders, "slots" | "nested" | "described">
): Shaped => {
	const { slots, nested } = readers
	const name = member.relation.name
	/** The arm of `facts`' rows no stored row repeats at `compared`, each of the appended CTE's columns, `value` read as
	 * `a`, read by the probe of the member at those columns (probe.ts storedAt). */
	const unstored = (
		facts: Shaped,
		compared: NonEmptyReadonlyArray<{
			readonly key: ColumnKey
			readonly column: NativeColumn
			readonly type: ScalarType
		}>,
		appended: Shaped,
		value: (a: string, key: ColumnKey) => Expr
	): SetArm => {
		const a = w.cx.supply.relation(internal("appended fact"))
		const pkKeys = new Set(member.relation.primary.fields.map((f) => fieldColumnKey(f)))
		/** The stored row at the fact's primary key, which reaches one row, equal to the fact at every other compared column,
		 * checked over that row (probe.ts Equal). */
		const repeated = (): Expr =>
			storedAt(
				w,
				name,
				atFields(w, name, member.relation.primary.fields, (f) =>
					col(a, columnAt(facts, fieldColumnKey(f)))
				),
				compared
					.filter((c) => !pkKeys.has(c.key))
					.map((c): Equal => ({
						column: installed(w, name, c.column),
						value: col(a, columnAt(facts, c.key)),
						type: c.type
					})),
				"arbiter"
			)
		return provedCore(
			"input",
			[...appended.columns.keys()].map((k) => targetAs(value(a, k), columnAt(appended, k))),
			[cteRefAs(facts.name, a)],
			[not(repeated())]
		)
	}
	const fieldOf = (field: { readonly name: string; readonly type: ScalarType }) => {
		const law = defined(
			member.relation.fields.find((f) => f.name === field.name),
			`the field ${field.name} of ${name}`
		)
		return {
			key: fieldColumnKey(field),
			column: { kind: "field" as const, field: law },
			type: field.type
		}
	}
	switch (source.kind) {
		case "slots": {
			const owned = ownedColumns(member)
			const keys = [
				...new Set([
					...source.slots[0].slot.heading.map((c) => fieldColumnKey(c)),
					...source.slots[0].stamps.map((st) => fieldColumnKey(st.field)),
					...owned.keys()
				])
			]
			const appended = shapedCte(w, "appended member", keys)
			const arms = mapNonEmpty(source.slots, ({ as, slot, stamps }) => {
				const compared =
					as === "inserts"
						? [
								...slot.input.stated.map(fieldOf),
								...stamps.flatMap((st) => (st.stamp.kind === "call" ? [fieldOf(st.field)] : []))
							]
						: member.relation.primary.fields.map(fieldOf)
				const [first, ...rest] = compared
				if (first === undefined) {
					defect(`the fields of ${name}'s slot, which holds its key`)
				}
				const facts = slots(name, slot)
				/** A count or end of the row's own counted family as an insert's row holds it: its slot's, or its start. */
				const fresh = (a: string, c: OwnedColumn): Expr =>
					facts.columns.has(fieldColumnKey(c.field))
						? col(a, columnAt(facts, fieldColumnKey(c.field)))
						: defined(startOf(w.names, c.field), `the start of ${name}'s ${c.field.name}`)
				/** A count or end of the row's own counted family as its group's last member holds it, read by the probe of
				 * that member at the row's key: its index plus one, or the column the end is carried from; none where the
				 * group holds no member. */
				const held = (a: string, c: OwnedColumn): Expr => {
					const of = c.family.member.name
					const column = installed(
						w,
						of,
						c.held.kind === "count" ? c.family.shape.index : c.held.column
					)
					const last = probeGroup(
						w,
						of,
						"last",
						mapNonEmpty(c.family.group, (g) =>
							bound(w, of, g.member, col(a, columnAt(facts, fieldColumnKey(g.owner))))
						),
						[installed(w, of, c.family.shape.index)],
						{ read: [column], filter: () => [] }
					)
					const value = last.at(column)
					return written(
						w,
						subquery(writtenSublink, () =>
							simpleSelect(
								[
									target(
										c.held.kind === "count" ? binary("+", value, lit.int(1, types.bigint)) : value
									)
								],
								[last.source],
								[]
							)
						),
						c.field.type
					)
				}
				return unstored(facts, [first, ...rest], appended, (a, k) => {
					const c = owned.get(k)
					if (c === undefined) {
						return col(a, columnAt(facts, k))
					}
					return as === "puts" ? firstNonNull([held(a, c), fresh(a, c)]) : fresh(a, c)
				})
			})
			ctes.push(cte(appended.name, select(unionAll("disjoint", arms))))
			return appended
		}
		case "described": {
			const owned = ownedColumns(member)
			const facts = readers.described(member.relation, source)
			const appended = shapedCte(w, "appended query row", [
				...new Set([...facts.columns.keys(), ...owned.keys()])
			])
			const [first, ...rest] = [
				...source.stated.map(fieldOf),
				...source.stamps.flatMap((st) => (st.stamp.kind === "call" ? [fieldOf(st.field)] : []))
			]
			if (first === undefined) {
				defect(`the fields of ${name}'s query rows, which hold its key`)
			}
			ctes.push(
				cte(
					appended.name,
					select(
						unstored(facts, [first, ...rest], appended, (a, k) => {
							const c = owned.get(k)
							return c === undefined
								? col(a, columnAt(facts, k))
								: defined(startOf(w.names, c.field), `the start of ${name}'s ${c.field.name}`)
						})
					)
				)
			)
			return appended
		}
		case "nestedRows": {
			const columns = layoutColumns(source.layout)
			const sent = nested(member.relation, source)
			const appended = shapedCte(
				w,
				"appended nested row",
				columns.map((c) => c.key)
			)
			const compared = columns.filter(
				(c) => c.column.kind === "field" && statesColumn(source, c.key)
			)
			const [first, ...rest] = compared
			if (first === undefined) {
				defect(`the fields of ${name}'s nested rows`)
			}
			ctes.push(
				cte(
					appended.name,
					select(unstored(sent, [first, ...rest], appended, (a, k) => col(a, columnAt(sent, k))))
				)
			)
			return appended
		}
	}
}

/** A nested write's rows of a relation as a family statement reads them (RowSource `nestedRows`). */
type NestedRows = Extract<RowSource, { readonly kind: "nestedRows" }>

/** The key of a nested write's rows of `relation`: the write's slot and the relation's name, a slot holding no NUL. */
const nestedRowsKey = (relation: RelationInfo, source: NestedRows): string =>
	`${source.input}\u0000${relation.name}`

/** A reader of a stratum's nested rows of a relation, each relation's CTE pushed once (`nestedRowsCte`), as the host
 * sends them (`sentOf`). */
type NestedReader = (relation: RelationInfo, source: NestedRows) => Shaped

/**
 * A stratum's nested rows as the host sends them: every column of their layout but those their stamps fill, which no
 * nested row sends (runtime/write/nesting.ts sentLayout), so every statement that reads them reads them alike, the one
 * that stamps them with each stamped field's column beside (`stampedSources`), and any other without it, since a stamp is
 * taken once in its stratum, by the statement that writes the rows carrying it (ir/instant.ts stampText).
 */
const sentOf = (source: NestedRows): NestedSent => {
	const stampedKeys = new Set(source.stamps.map((st) => fieldColumnKey(st.field)))
	const unstamped = (c: RowColumn): boolean => !stampedKeys.has(c.key)
	const [key, ...keys] = source.layout.key.filter(unstamped)
	if (key === undefined) {
		defect(`the key of ${source.layout.relation}'s nested rows beyond its stamps, their child`)
	}
	return {
		stratum: source.stratum,
		input: source.input,
		layout: {
			...source.layout,
			key: [key, ...keys],
			columns: source.layout.columns.filter(unstamped)
		}
	}
}

/** Rows this statement stamps: its rows as sent, stated or drawn on the host, and the fields they leave out, each
 * stamped. */
interface Stamping {
	readonly rows: Shaped
	readonly stamps: NonEmptyReadonlyArray<Stamped>
}

/** A source's rows this statement stamps (`Stamping`), and where its view is kept. */
interface StampingSource extends Stamping {
	/** Its rows with every stamped field's column beside the rest, set once its stamps are read. */
	readonly view: (stamped: Shaped) => void
}

/** The readers of an additions statement's rows as it holds them (`stampedSources`): its slots' facts, the stratum's
 * nested rows, the queries' rows it inserts, and any rows it stamps besides, a counted family's fresh members the host
 * drew (`hostDrawnOf`). */
interface StampedReaders {
	readonly slots: SlotReader
	readonly nested: NestedReader
	readonly described: DescribedReader
	readonly stamped: (x: Stamping) => Shaped
}

/** A reader of the queries' rows a family statement inserts (`DescribedRows`), each source's CTE pushed once
 * (`describedRowsCte`). */
type DescribedReader = (relation: RelationInfo, source: DescribedRows) => Shaped

/**
 * A query's rows of `relation` (`DescribedRows`) as a CTE: each field its facts state, read as a set of facts (insert/
 * input.ts readInput), so a fact the query yields twice is one fact (rule 0), cast into its column's type as a write
 * stores it, by key.
 */
const describedRowsCte = (
	w: WriteContext,
	ctes: Array<Cte>,
	relation: RelationInfo,
	source: DescribedRows
): Shaped => {
	const alias = w.cx.supply.relation(internal("described fact"))
	const keys = fieldColumns(source.stated, () =>
		w.cx.supply.column(internal("described fact column"))
	)
	const read = readInput(
		w,
		familyInput(source.source),
		{ kind: "input", fields: source.stated, alias, keys, into: { as: "write" } },
		`a family write of ${relation.name}`
	)
	const facts: Shaped = {
		name: w.cx.supply.relation(internal("described facts")),
		columns: new Map(keys.pairs.map((p) => [fieldColumnKey(p.field), p.column] as const))
	}
	ctes.push(cte(facts.name, namedBody(read.select, keys.columns)))
	return facts
}

/**
 * The readers of `members`' sources as this statement reads them: a source whose rows leave out a field this statement
 * stamps (RowSource `stamps`), a stamped nesting's root's slot and its members' nested rows, read with each stamped
 * field's column beside its own, and every other source as `stated` and `sent` read it.
 *
 * Each head its sources stamp is stamped once, by one CTE of its stamps at each child its rows hold, every source's
 * children read into one DISTINCT (write/insert/stamp.ts headStampsCte), so the head is advanced once at each child,
 * and every row that carries the head's stamp, the root's own and every member's paired with it, joins that one row: a
 * member carries exactly its owner's stamp, and two of a call's rows at one child carry one. A member's child is its
 * owner's, which the walk copied, so it joins the stamp its owner's row does.
 */
const stampedSources = (
	w: WriteContext,
	ctes: Array<Cte>,
	members: ReadonlyArray<AppendedMember>,
	stated: SlotReader,
	sent: NestedReader
): StampedReaders => {
	const bySlot = new Map<MemberSlot["slot"], Shaped>()
	/** Each nested write's stamped rows of each relation (`nestedRowsKey`). */
	const byNested = new Map<string, Shaped>()
	/** Each query's rows as the statement reads them, read once, and their stamped view where it stamps them. */
	const describedRead = new Map<DescribedRows, Shaped>()
	const describedView = new Map<DescribedRows, Shaped>()
	const queried: DescribedReader = (relation, source) =>
		describedRead.getOrInsertComputed(source, () => describedRowsCte(w, ctes, relation, source))
	const stamping: Array<StampingSource> = []
	for (const member of members) {
		for (const source of member.sources) {
			if (source.kind === "described") {
				const [first, ...rest] = source.stamps
				if (first !== undefined) {
					stamping.push({
						rows: queried(member.relation, source),
						stamps: [first, ...rest],
						view: (view) => {
							describedView.set(source, view)
						}
					})
				}
				continue
			}
			if (source.kind === "nestedRows") {
				const [first, ...rest] = source.stamps
				if (first !== undefined) {
					stamping.push({
						rows: sent(member.relation, source),
						stamps: [first, ...rest],
						view: (view) => {
							byNested.set(nestedRowsKey(member.relation, source), view)
						}
					})
				}
				continue
			}
			for (const { slot, stamps } of source.slots) {
				const [first, ...rest] = stamps
				if (first !== undefined) {
					stamping.push({
						rows: stated(member.relation.name, slot),
						stamps: [first, ...rest],
						view: (view) => {
							bySlot.set(slot.slot, view)
						}
					})
				}
			}
		}
	}
	/** Each computed record the sources' rows take a value of, once, its values' CTE named and pushed, evaluated once for
	 * the whole statement (write/insert/stamp.ts callValuesCte). */
	const calls = new Map<Computed, CallValues>()
	for (const x of stamping) {
		for (const { stamp } of x.stamps) {
			if (stamp.kind !== "call" || calls.has(stamp.computed)) {
				continue
			}
			const values = callValuesNames(w, stamp.computed)
			calls.set(stamp.computed, values)
			ctes.push(callValuesCte(w, values))
		}
	}
	/** The call's value of a field of `x`'s rows, read from its record's one row, none where the call computes no value of
	 * it. */
	const calledIn = (x: Stamping, field: string): Expr | undefined => {
		for (const { field: f, stamp } of x.stamps) {
			if (stamp.kind === "call" && f.name === field) {
				const values = defined(calls.get(stamp.computed), "a computed record's values")
				return col(values.name, callColumn(values, stamp.from))
			}
		}
		return undefined
	}
	/** A field of a row of `x`, read as `r`, before its heads stamp it: its row's, or the call's value. */
	const valueIn = (x: Stamping, r: string, field: string): Expr =>
		calledIn(x, field) ?? col(r, columnAt(x.rows, fieldColumnKey({ name: field })))
	/** The rows of `x`, read as `r`, beside the values of every record they take one of, its one row each. */
	const withCalls = (x: Stamping, r: string): FromItem => {
		const called = [
			...new Set(x.stamps.flatMap((st) => (st.stamp.kind === "call" ? [st.stamp.computed] : [])))
		]
		const [firstCall, ...moreCalls] = called
		return firstCall === undefined
			? cteRefAs(x.rows.name, r)
			: {
					kind: "joins",
					first: cteRefAs(x.rows.name, r),
					steps: mapNonEmpty([firstCall, ...moreCalls], (c): JoinStep => ({
						kind: "cross",
						source: cteRef(defined(calls.get(c), "a computed record's values").name)
					}))
				}
	}
	/** Each head the sources stamp, once, its stamps' CTE named, by its spelling (ir/instant.ts headText): a scope's,
	 * every clock of it alike, or a place's. */
	const heads = new Map<string, { readonly head: Head; readonly names: HeadStamps }>()
	for (const x of stamping) {
		for (const st of headStamped(x.stamps)) {
			const { head } = stampAt(st.stamp)
			heads.getOrInsertComputed(headText(head), () => ({
				head,
				names: headStampsNames(w, head)
			}))
		}
	}
	for (const [at, { head, names }] of heads) {
		const arms = stamping.flatMap((x) =>
			headStamped(x.stamps).flatMap((st) => {
				const { head: stamped, key } = stampAt(st.stamp)
				if (headText(stamped) !== at) {
					return []
				}
				const r = w.cx.supply.relation(internal("stamped source"))
				return [
					core(
						mapNonEmpty(key, (f) => target(valueIn(x, r, f.name))),
						[
							key.some((f) => calledIn(x, f.name) !== undefined)
								? withCalls(x, r)
								: cteRefAs(x.rows.name, r)
						],
						[]
					)
				]
			})
		)
		const [first, ...rest] = arms
		if (first === undefined) {
			defect(`a source that stamps ${at}`)
		}
		const u = w.cx.supply.relation(internal("stamped children"))
		const children = select(
			distinctCore(
				mapNonEmpty(names.child, (c) => target(col(u, c))),
				[
					derived(
						namedQuery(operandSelect(operandUnionAll([first, ...rest])), names.child),
						u,
						false
					)
				],
				[]
			)
		)
		ctes.push(headStampsCte(w, head, names, children))
	}
	/** The rows of `x` with each of its stamps' fields beside their own columns, one CTE: a call's value read from its
	 * record's one row, a head's stamp joined at the row's child. */
	const viewOf = (x: Stamping): Shaped => {
		const view = shapedCte(w, "stamped rows", [
			...x.rows.columns.keys(),
			...x.stamps.map((st) => fieldColumnKey(st.field))
		])
		const r = w.cx.supply.relation(internal("stamped row"))
		const joined = headStamped(x.stamps).map((st) => {
			const names = defined(
				heads.get(headText(stampAt(st.stamp).head)),
				"a stamped head's stamps"
			).names
			return { st, alias: w.cx.supply.relation(internal("stamp")), names }
		})
		const rowsWithCalls = withCalls(x, r)
		const [firstJoin, ...moreJoins] = joined
		const from: FromItem = ((): FromItem => {
			if (firstJoin === undefined) {
				return rowsWithCalls
			}
			const headJoins = mapNonEmpty(
				[firstJoin, ...moreJoins],
				({ st, alias, names }): JoinStep => ({
					kind: "on",
					source: cteRefAs(names.name, alias),
					on: and(
						mapNonEmpty(stampAt(st.stamp).key, (f, i) =>
							eq(
								valueIn(x, r, f.name),
								col(alias, defined(names.child[i], "a stamped child column"))
							)
						)
					)
				})
			)
			return rowsWithCalls.kind === "joins"
				? { ...rowsWithCalls, steps: concatNonEmpty(rowsWithCalls.steps, headJoins) }
				: { kind: "joins", first: rowsWithCalls, steps: headJoins }
		})()
		ctes.push(
			cte(
				view.name,
				select(
					provedCore(
						"input",
						[
							...[...x.rows.columns].map(([k, c]) => targetAs(col(r, c), columnAt(view, k))),
							...x.stamps.map((st) => {
								const at = columnAt(view, fieldColumnKey(st.field))
								if (st.stamp.kind === "call") {
									return targetAs(
										defined(calledIn(x, st.field.name), "a computed field's value"),
										at
									)
								}
								const { alias, names } = defined(
									joined.find((j) => j.st.field.name === st.field.name),
									"a stamped field's stamp"
								)
								return targetAs(col(alias, names.at), at)
							})
						],
						[from],
						[]
					)
				)
			)
		)
		return view
	}
	for (const x of stamping) {
		x.view(viewOf(x))
	}
	return {
		slots: (relation, slot) => bySlot.get(slot.slot) ?? stated(relation, slot),
		nested: (relation, source) =>
			byNested.get(nestedRowsKey(relation, source)) ?? sent(relation, source),
		described: (relation, source) => describedView.get(source) ?? queried(relation, source),
		stamped: viewOf
	}
}

/** A nested write's rows of a relation as its statements send them: its stratum, the write's slot and their sent
 * layout. */
interface NestedSent {
	readonly stratum: StratumAt
	readonly input: ParamId
	readonly layout: RowLayout
}

/** A stratum's nested rows of `relation` as a CTE: each column of their sent layout, read from their arrays and cast into
 * its column's type as a write stores it, by key (`filledRowsCte`). */
export const nestedRowsCte = (
	w: WriteContext,
	ctes: Array<Cte>,
	relation: RelationInfo,
	source: NestedSent
): Shaped =>
	filledRowsCte(w, ctes, relation, source.stratum, { kind: "walked", input: source.input }, [
		...source.layout.key,
		...source.layout.columns
	])

/**
 * A stratum's host-filled rows of `relation` (ir/products.ts FilledRows) as a CTE: each of `columns`, their layout's key
 * first, read from their arrays and cast into its column's type as a write stores it, by key.
 */
const filledRowsCte = (
	w: WriteContext,
	ctes: Array<Cte>,
	relation: RelationInfo,
	stratum: StratumAt,
	filled: FilledRows,
	columns: ReadonlyArray<{ readonly key: ColumnKey; readonly type: ScalarType }>
): Shaped => {
	const origin = internal(filled.kind === "walked" ? "nested rows" : "fresh members")
	const placeholders = w.cx.nestedRows(
		stratum,
		relation.name,
		filled,
		() => ({
			layout: relationColumns(
				columns.map((c) => ({ name: grizzleFieldName(c.key), type: c.type })),
				() => w.cx.supply.column(origin),
				(t) => w.cx.baseTypeRef(t),
				unchecked
			),
			through: columns.length
		}),
		`a family write of ${relation.name}'s ${filled.kind === "walked" ? "nested rows" : "fresh members"}`
	)
	const raw = w.cx.supply.relation(origin)
	const arrayColumn = new Map<string, string>(
		placeholders[0].columns.map((c) => [c.name, c.definition.name] as const)
	)
	const rows = shapedCte(
		w,
		filled.kind === "walked" ? "nested row" : "fresh member",
		columns.map((c) => c.key)
	)
	ctes.push(
		cte(
			rows.name,
			select(
				provedCore(
					"input",
					columns.map((c) =>
						targetAs(
							written(w, col(raw, defined(arrayColumn.get(c.key), "a filled rows' array")), c.type),
							columnAt(rows, c.key)
						)
					),
					[arrays(arraysSource(placeholders), raw)],
					[]
				)
			)
		)
	)
	return rows
}

/** The union of `shapes`, each a source's rows of one member relation, at the columns every one holds; the one shape
 * itself where there is one. */
const unionOf = (
	w: WriteContext,
	ctes: Array<Cte>,
	shapes: NonEmptyReadonlyArray<Shaped>
): Shaped => {
	const [first, ...rest] = shapes
	if (!isNonEmpty(rest)) {
		return first
	}
	const keys = [...first.columns.keys()].filter((k) => rest.every((x) => x.columns.has(k)))
	const union = shapedCte(w, "appended union", keys)
	ctes.push(
		cte(
			union.name,
			namedBody(
				select(
					unionAll(
						"disjoint",
						mapNonEmpty(shapes, (shape) => {
							const a = w.cx.supply.relation(internal("appended source"))
							return provedCore(
								"input",
								keys.map((k) => targetAs(col(a, columnAt(shape, k)), columnAt(union, k))),
								[cteRefAs(shape.name, a)],
								[]
							)
						})
					)
				),
				[...union.columns.values()]
			)
		)
	)
	return union
}

/**
 * What a family's group holds of its owner, an owner column a copy reads or a field a settled column's generation
 * reads (`appendScan`): the owner column and its type; whether the owner's rows the stratum inserts hold it, which the
 * group reads first (schedule.ts CopySource `held`); the owner's as the statement leaves it at a group's key, which it
 * reads where none of them holds it (`ownerLeft`); and a value a held source of the owner's rows that does not hold it
 * stands in with at its own key, which no group reads.
 */
interface GroupOwnerRead {
	readonly to: NativeColumn
	readonly type: ScalarType
	readonly held: boolean
	readonly left: (keys: NonEmptyReadonlyArray<Expr>) => Expr
	readonly standIn: (keys: NonEmptyReadonlyArray<Expr>) => Expr
}

/** The owner fields the generations of `family`'s settled columns `settled` read, but the family's count, whose new
 * value a group's rows hold: what a group holds of its owner beside its copies to draw them (`GroupOwnerRead`). */
const settledInputs = (family: Family, settled: OwnerReads): ReadonlyArray<LawField> => [
	...new Map(
		[...settled.values()]
			.flatMap((read) => (read.to.kind === "field" ? withGenerationInputs([read.to.field]) : []))
			.filter((f) => f.writing.kind !== "generated" && f.name !== family.count.name)
			.map((f) => [fieldColumnKey(f), f] as const)
	).values()
]

/**
 * The scan of `family` over a member relation's `appended` rows (see the header): the groups they join with their
 * kept counts, their seeds, the appended rows at their slots with their owners' columns, and the scan itself, each a
 * CTE pushed onto `ctes`. Where the family's appends draw its groups whole (`start`, ir/fill.ts GroupStart), each
 * group's stored members stand before its appended rows at their own slots, drawn from slot 0 (`wholeRows`).
 */
/**
 * A family's new count as its statement draws it, `count`, a bigint, for the group its member's `group` values name,
 * narrowed into its count field's carrier: where that carrier is below bigint, smallint or integer, a drawn
 * domain's (ir/desc.ts isDrawnType), a count past the carrier's greatest value refuses the statement on the
 * count's domain, the one law a count past the bound breaks, raised under the owner's key before PostgreSQL would
 * narrow the count into the column and raise 22003, as the domain's CHECK refuses a count past its bound within the
 * carrier. A count of a bigint carrier is drawn in its own carrier.
 */
const drawnCount = (
	w: WriteContext,
	family: Family,
	group: ReadonlyArray<Expr>,
	count: Expr
): Expr => {
	const narrowing = drawnNarrowing(family.count.type)
	if (narrowing === undefined) {
		return count
	}
	const law = identifierOf(domainLawIdentity(narrowing.domain))
	const refusal = raised({
		kind: "law",
		law,
		relation: family.owner.name,
		key: family.group.map((p, i) => ({
			field: p.owner.name,
			expr: defined(group[i], "a group value"),
			type: p.owner.type
		}))
	})
	const refuse = qualifiedCall(refusalRef(w.names.schema), [
		lit.text(refusal.state, types.text),
		lit.text(law, types.text),
		refusal.detail
	])
	return {
		kind: "case",
		whens: [
			{ when: le(count, lit.int(narrowing.greatest, types.bigint)), result: count },
			{ when: refuse, result: count }
		],
		else: count
	}
}

const appendScan = (
	w: WriteContext,
	ctes: Array<Cte>,
	member: AppendedMember,
	family: Family,
	drawnColumns: ReadonlyArray<FillColumn>,
	appended: Shaped,
	copySource: (column: ColumnKey) => CopySource,
	ownerShapes: () => ReadonlyArray<Shaped>,
	payload: (field: LawField) => ReadonlyArray<Shaped>,
	stamped: StampedReaders["stamped"],
	start: GroupStart,
	fresh: FreshGroups
): Scanned => {
	const bigint = types.bigint
	const name = member.relation.name
	const owner = family.owner
	const groupKeys = family.group.map((g) => fieldColumnKey(g.member))
	const memberGroup = (alias: string, shape: Shaped): ReadonlyArray<Expr> =>
		groupKeys.map((k) => col(alias, columnAt(shape, k)))
	const index = installed(w, name, family.shape.index)
	/** The member's group columns bound to `keys`, a group's values in order. */
	const groupAt = (keys: ReadonlyArray<Expr>) =>
		mapNonEmpty(family.group, (g, i) => bound(w, name, g.member, defined(keys[i], "a group key")))
	/** The base of an owner copy, an accumulated column's start or a fold's identity, as a literal of its type. */
	const baseOf = (read: { readonly from: NativeColumn; readonly type: LawField["type"] }): Expr =>
		lowerLiteral(
			w.names,
			defined(
				baseLiteral(family, read.from),
				`the base of ${name}'s owner copy ${columnKey(read.from)}, an accumulated column`
			),
			read.type
		)
	const ownerReads = ownerReadsOf(drawnColumns)
	const settled = settledOf(start)
	/** The owner columns the settled copies read (GroupStart `settled`), which the rows draw at the group's new count. */
	const settledReads: OwnerReads = new Map(
		settled.map(
			(k) => [k, defined(ownerReads.get(k), `the owner column ${k} a settled copy reads`)] as const
		)
	)
	/**
	 * What each group holds of its owner, by the owner column's key: each owner column a copy reads but a settled one,
	 * and each owner field a settled column's generation reads but the family's count, whose new value the rows hold
	 * (`settledInputs`). A settled copy is held (schedule.ts CopySource) where the owner's rows the stratum inserts hold
	 * those fields, so its inputs are read where it is; any other is the owner's as the statement leaves it.
	 */
	const groupReads: ReadonlyMap<ColumnKey, GroupOwnerRead> = new Map<ColumnKey, GroupOwnerRead>([
		...settledInputs(family, settledReads).map((f) => {
			const left = (keys: NonEmptyReadonlyArray<Expr>): Expr =>
				ownerLeft(w, family, payload, keys).field(f)
			return [
				fieldColumnKey(f),
				{
					to: fieldColumn(f),
					type: f.type,
					held: [...settledReads.values()].every(
						(read) => copySource(columnKey(read.from)) === "held"
					),
					left,
					standIn: left
				}
			] as const
		}),
		...[...ownerReads]
			.filter(([k]) => !settledReads.has(k))
			.map(
				([k, read]) =>
					[
						k,
						{
							to: read.to,
							type: read.type,
							held: copySource(columnKey(read.from)) === "held",
							left: (keys: NonEmptyReadonlyArray<Expr>) =>
								firstNonNull([
									ownerLeft(w, family, payload, keys).column(read.to, read.type),
									baseOf(read)
								]),
							standIn: () => baseOf(read)
						}
					] as const
			)
	])
	/** The group reads the owner's rows the stratum inserts hold (`GroupOwnerRead` held). */
	const heldReads = [...groupReads].filter(([, read]) => read.held)
	/**
	 * The owner's rows among those the stratum inserts, which the statement's parameters hold, one CTE per source
	 * (`ownerShapes`): each row at the owner's key, the family's group order, with every owner column a `held` copy reads,
	 * its column or a generated field's generation over the fields it reads (scan.ts scannedValue), every column at once,
	 * so the groups read their owners in one pass of each source however many columns they copy (`groups`); no source
	 * repeats a key (a slot's facts are host-normalized, insert/input.ts readInput, and a stratum's nested rows are one
	 * per key, runtime/write/nesting.ts nestedRows), so a group meets at most one row of each. None where no copy is held.
	 */
	const heldOwners = isNonEmpty(heldReads)
		? ownerShapes().map((owners): PerGroup => {
				const copies: PerGroup = {
					name: w.cx.supply.relation(internal("held owner")),
					group: mapNonEmpty(family.group, () => w.cx.supply.column(internal("held owner key"))),
					columns: new Map(
						heldReads.map(([k]) => [k, w.cx.supply.column(internal("held owner column"))] as const)
					)
				}
				const n = w.cx.supply.relation(internal("inserted owner"))
				const ownerKey = family.group.map((g) => col(n, columnAt(owners, fieldColumnKey(g.owner))))
				ctes.push(
					cte(
						copies.name,
						select(
							provedCore(
								"keyed",
								[
									...mapNonEmpty(copies.group, (c, i) =>
										targetAs(defined(ownerKey[i], "an owner key"), c)
									),
									...heldReads.map(([k, read]) =>
										targetAs(
											cast(
												scannedValue(w, owner, readAt(n, owners), read.to),
												w.cx.baseTypeRef(read.type)
											),
											columnAt(copies, k)
										)
									)
								],
								[cteRefAs(owners.name, n)],
								[]
							)
						)
					)
				)
				return copies
			})
		: []
	/**
	 * The groups the appends join, each with its kept count and its owner's columns. Its kept count: 0 at `base`; else its
	 * stored last member's slot plus one, read by the probe of its group's last member (probe.ts probeGroup `last`), 0
	 * where it holds none. Its owner's columns, each from where its copy reads it (schedule.ts CopySource): a `held`
	 * copy's the owner's row among those the stratum inserts (`heldOwners`), else the owner as the statement leaves it
	 * (`ownerFallback`); a `stored` or `drawn` copy's the owner as the statement leaves it alone.
	 */
	const groups = {
		name: w.cx.supply.relation(internal("appended group")),
		group: mapNonEmpty(family.group, () => w.cx.supply.column(internal("appended group key"))),
		kept: w.cx.supply.column(internal("kept count")),
		owner: new Map(
			[...groupReads.keys()].map(
				(k) => [k, w.cx.supply.column(internal("group owner column"))] as const
			)
		)
	}
	const g0 = w.cx.supply.relation(internal("appended group row"))
	/**
	 * Where the groups are read from (`GroupRead`): a sequence's appended rows, every group the scan's; a counted family's
	 * appended rows' group keys ranked beside the host's members' (`HostDrawn`), each with whether the host drew its group,
	 * which every group CTE carries beside its kept count (`drawn`).
	 */
	const groupRead: GroupRead =
		fresh.kind === "drawn"
			? {
					kind: "ranked",
					host: hostDrawnOf(w, ctes, member, family, fresh, appended, stamped),
					drawn: {
						fallen: w.cx.supply.column(internal("fallback drawn")),
						side: w.cx.supply.column(internal("group owner side drawn")),
						ranked: w.cx.supply.column(internal("group owners drawn")),
						groups: w.cx.supply.column(internal("group drawn"))
					}
				}
			: { kind: "appended" }
	const g0Keys: ReadonlyArray<Expr> =
		groupRead.kind === "ranked"
			? groupRead.host.keys.group.map((c) => col(g0, c))
			: memberGroup(g0, appended)
	/** The columns each group CTE holds the host's drawing of its groups in, beside their kept counts: one set where the
	 * host draws (`groupRead` ranked), none where it does not. */
	const drawnLane: ReadonlyArray<DrawnColumns> =
		groupRead.kind === "ranked" ? [groupRead.drawn] : []
	/** A group's kept count, its stored last member's slot plus one, read by the probe of its last member at `keys`, 0 where
	 * it holds none. */
	const storedKept = (keys: ReadonlyArray<Expr>): Expr => {
		const last = probeGroup(w, name, "last", groupAt(keys), [index], {
			read: [index],
			filter: () => []
		})
		return {
			kind: "greatest",
			args: [
				lit.int(0, bigint),
				subquery(writtenSublink, () =>
					simpleSelect([target(binary("+", last.at(index), lit.int(1, bigint)))], [last.source], [])
				)
			]
		}
	}
	/** The kept count of the group at `keys`, its stored one (`storedKept`). */
	const keptAt = (keys: ReadonlyArray<Expr>): Expr => cast(storedKept(keys), bigint)
	/** Each appended group once, with its kept count, the host's drawing of it where the host draws (`groupRead`), and each
	 * owner column's fallback (`ownerFallback`): the groups themselves where no copy is held. */
	const fallen: PerGroup & { readonly kept: string } = isNonEmpty(heldOwners)
		? {
				name: w.cx.supply.relation(internal("appended group fallback")),
				group: mapNonEmpty(family.group, () => w.cx.supply.column(internal("fallback group key"))),
				kept: w.cx.supply.column(internal("fallback kept count")),
				columns: new Map(
					[...groupReads.keys()].map(
						(k) => [k, w.cx.supply.column(internal("fallback owner column"))] as const
					)
				)
			}
		: { ...groups, columns: groups.owner }
	/** The column fallen holds the host's drawing of each group in: the groups' own where it is the groups (no copy held),
	 * else the one the held sides read it from. */
	const fallenDrawn = drawnLane.map((d) => (isNonEmpty(heldOwners) ? d.fallen : d.groups))
	/** Fallen's drawing of each group, read off its ranked key (`hostDrew`), where the host draws. */
	const fallenDrawnTargets =
		groupRead.kind === "ranked"
			? fallenDrawn.map((c) => targetAs(hostDrew(groupRead.host, g0), c))
			: []
	ctes.push(
		cte(
			fallen.name,
			select(
				distinctCore(
					[
						...mapNonEmpty(fallen.group, (c, i) => targetAs(defined(g0Keys[i], "a group key"), c)),
						targetAs(keptAt(g0Keys), fallen.kept),
						...fallenDrawnTargets,
						...[...groupReads].map(([k, read]) =>
							targetAs(
								read.left(mapNonEmpty(family.group, (_, i) => defined(g0Keys[i], "a group key"))),
								columnAt(fallen, k)
							)
						)
					],
					[
						groupRead.kind === "ranked"
							? cteRefAs(groupRead.host.keys.name, g0)
							: cteRefAs(appended.name, g0)
					],
					groupRead.kind === "ranked" ? [appendedSide(groupRead.host, g0)] : []
				)
			)
		)
	)
	const [firstHeld, ...restHeld] = heldOwners
	if (firstHeld !== undefined) {
		/**
		 * Each group's owner columns, a held copy's the first held source's row at the group's key, in `ownerShapes`'s
		 * order, else its fallback: the held sources' rows and the groups, each tagged with its place, those after the
		 * sources, are one UNION ALL, and first_value over each key's partition in tag order is the first that holds the
		 * key. No join pairs a group with an owner row, and no NULL stands for an absent one: a group no source holds
		 * reads its own fallback. It is the COALESCE of the held rows' values and the fallback, since no held value is
		 * NULL: each is a column of an owner row the stratum's own earlier statement inserted, NOT NULL in the owner's
		 * table (rule 0), or a generated field's generation, which that insert stored NOT NULL too.
		 */
		const sources: NonEmptyReadonlyArray<PerGroup> = [firstHeld, ...restHeld]
		const sides = {
			name: w.cx.supply.relation(internal("group owner sides")),
			group: mapNonEmpty(family.group, () => w.cx.supply.column(internal("group owner side key"))),
			tag: w.cx.supply.column(internal("group owner side tag")),
			kept: w.cx.supply.column(internal("group owner side kept count")),
			columns: new Map(
				[...groupReads.keys()].map(
					(k) => [k, w.cx.supply.column(internal("group owner side column"))] as const
				)
			)
		}
		/**
		 * A side's columns: its key, its tag, its kept count, the host's drawing of its group where the host draws, `drawn`
		 * (a held owner row's false, as its kept count is 0, which no group reads: a group reads its fallen row's), and its
		 * owner columns.
		 */
		const sideTargets = (
			key: NonEmptyReadonlyArray<Expr>,
			tag: number,
			kept: Expr,
			drawn: (d: DrawnColumns) => Expr,
			value: (k: ColumnKey) => Expr
		) => [
			...mapNonEmpty(sides.group, (c, i) => targetAs(defined(key[i], "a side key"), c)),
			targetAs(lit.int(tag, types.integer), sides.tag),
			targetAs(kept, sides.kept),
			...drawnLane.map((d) => targetAs(drawn(d), d.side)),
			...[...sides.columns].map(([k, c]) => targetAs(value(k), c))
		]
		const fallenRow = w.cx.supply.relation(internal("fallen group"))
		ctes.push(
			cte(
				sides.name,
				select(
					unionAll("disjoint", [
						...mapNonEmpty(sources, (copies, i) => {
							const h = w.cx.supply.relation(internal("held owner row"))
							return provedCore(
								"keyed",
								sideTargets(
									mapNonEmpty(copies.group, (c) => col(h, c)),
									i,
									lit.int(0, bigint),
									() => lit.bool(false),
									(k) => {
										const column = copies.columns.get(k)
										return column === undefined
											? defined(groupReads.get(k), "an owner read").standIn(
													mapNonEmpty(copies.group, (c) => col(h, c))
												)
											: col(h, column)
									}
								),
								[cteRefAs(copies.name, h)],
								[]
							)
						}),
						provedCore(
							"keyed",
							sideTargets(
								mapNonEmpty(fallen.group, (c) => col(fallenRow, c)),
								sources.length,
								col(fallenRow, fallen.kept),
								(d) => col(fallenRow, d.fallen),
								(k) => col(fallenRow, columnAt(fallen, k))
							),
							[cteRefAs(fallen.name, fallenRow)],
							[]
						)
					])
				)
			)
		)
		const ranked = w.cx.supply.relation(internal("group owners"))
		const rankedColumns = new Map(
			[...groupReads.keys()].map(
				(k) => [k, w.cx.supply.column(internal("group owner value"))] as const
			)
		)
		const rankedGroup = mapNonEmpty(family.group, () =>
			w.cx.supply.column(internal("group owners key"))
		)
		const rankedTag = w.cx.supply.column(internal("group owners tag"))
		const rankedKept = w.cx.supply.column(internal("group owners kept count"))
		const s = w.cx.supply.relation(internal("group owner side"))
		const sideKey = sides.group.map((c) => col(s, c))
		ctes.push(
			cte(
				ranked,
				select(
					provedCore(
						"keyed",
						[
							...mapNonEmpty(rankedGroup, (c, i) =>
								targetAs(col(s, defined(sides.group[i], "a side key")), c)
							),
							targetAs(col(s, sides.tag), rankedTag),
							targetAs(col(s, sides.kept), rankedKept),
							...drawnLane.map((d) => targetAs(col(s, d.side), d.ranked)),
							...[...rankedColumns].map(([k, c]) => {
								const side = col(s, defined(sides.columns.get(k), "a side column"))
								return targetAs(
									heldReads.some(([h]) => h === k)
										? {
												...call("first_value", [side]),
												over: windowOf(sideKey, [asc(col(s, sides.tag))])
											}
										: side,
									c
								)
							})
						],
						[cteRefAs(sides.name, s)],
						[]
					)
				)
			)
		)
		const r = w.cx.supply.relation(internal("group owners row"))
		ctes.push(
			cte(
				groups.name,
				select(
					provedCore(
						"keyed",
						[
							...mapNonEmpty(groups.group, (c, i) =>
								targetAs(col(r, defined(rankedGroup[i], "a ranked key")), c)
							),
							targetAs(col(r, rankedKept), groups.kept),
							...drawnLane.map((d) => targetAs(col(r, d.ranked), d.groups)),
							...[...groups.owner].map(([k, c]) =>
								targetAs(col(r, defined(rankedColumns.get(k), "a ranked column")), c)
							)
						],
						[cteRefAs(ranked, r)],
						[eq(col(r, rankedTag), lit.int(sources.length, types.integer))]
					)
				)
			)
		)
	}
	/** Whether the group read as `g` is one the scan draws: every group but a fresh one, which the host drew whole. */
	const scanDraws = (g: string): ReadonlyArray<Expr> =>
		groupRead.kind === "ranked"
			? [not(isFresh(col(g, groupRead.drawn.groups), col(g, groups.kept)))]
			: []
	/** The appended rows at their slots, each with its group's first drawn slot, its new count and its owner's columns,
	 * drawn from each group's kept count: its seed the stored member before it. */
	const countKey = fieldColumnKey(family.count)
	/** The owner column `k` of a row of the group read as `g`, whose new count is `count`: a settled one drawn at that
	 * count, the count itself or its generation over the owner's other fields as the group holds them (`settledReads`);
	 * every other the group's (`groups`). */
	const ownerAt: OwnerAt = (held, count, k) => {
		const settledRead = settledReads.get(k)
		if (settledRead === undefined) {
			return defined(held(k), "a group owner column")
		}
		const atRow: Read = (key) => (key === countKey ? count : held(key))
		return cast(scannedValue(w, owner, atRow, settledRead.to), w.cx.baseTypeRef(settledRead.type))
	}
	/** A group's columns as the row read as `g` holds them, by the groups' own names (`groups`). */
	const heldAt =
		(g: string): Read =>
		(key) => {
			const c = groups.owner.get(key)
			return c === undefined ? undefined : col(g, c)
		}
	const scanned =
		start.kind === "whole"
			? drawnScan(w, ctes, {
					family,
					member: member.relation,
					drawn: drawnColumns,
					start: { kind: "base" },
					owner: ownerReads,
					columns: [...appended.columns.keys()],
					rows: (rows) =>
						wholeRows(w, ctes, member, family, appended, groups, scanDraws, ownerAt, rows)
				})
			: drawnScan(w, ctes, {
					family,
					member: member.relation,
					drawn: drawnColumns,
					start: {
						kind: "stored",
						groups: { name: groups.name, group: groups.group, first: groups.kept }
					},
					owner: ownerReads,
					columns: [...appended.columns.keys()],
					rows: (rows) => {
						const a = w.cx.supply.relation(internal("appended row"))
						const g2 = w.cx.supply.relation(internal("row group"))
						const aGroup = memberGroup(a, appended)
						const aKey = member.relation.primary.fields.map((f) =>
							col(a, columnAt(appended, fieldColumnKey(f)))
						)
						const kept = col(g2, groups.kept)
						const count = drawnCount(
							w,
							family,
							aGroup,
							cast(binary("+", kept, countOver(aGroup)), bigint)
						)
						return select(
							provedCore(
								"keyed",
								[
									targetAs(
										cast(
											binary("-", binary("+", kept, rowNumber(aGroup, aKey)), lit.int(1, bigint)),
											bigint
										),
										rows.slot
									),
									targetAs(kept, rows.first),
									targetAs(count, rows.count),
									...[...appended.columns].map(([k, c]) => targetAs(col(a, c), columnAt(rows, k))),
									...[...rows.owner].map(([k, c]) => targetAs(ownerAt(heldAt(g2), count, k), c))
								],
								[
									join(
										cteRefAs(appended.name, a),
										cteRefAs(groups.name, g2),
										sameGroupExprs(w.names, family, aGroup, g2, groups.group)
									)
								],
								scanDraws(g2)
							)
						)
					}
				})
	switch (groupRead.kind) {
		case "appended":
			return scanned
		case "ranked":
			return withHostDrawn(w, ctes, family, groupRead.host, drawnColumns, scanned, keptAt)
	}
}

/** The owner of a family's group as a family additions statement leaves it (`ownerLeft`), each read of its base type. */
interface OwnerLeft {
	readonly field: (f: LawField) => Expr
	readonly column: (column: NativeColumn, type: LawField["type"]) => Expr
}

/**
 * The owner of `family`'s group whose key `keys` holds, in the group's order, as the additions statement leaves it: a
 * field the payload of a put the statement folds writes (schedule.ts FoldedPut), the first such put's fact at the
 * group's key where it names the group's owner (`payload`, in the puts' order), a slot's facts repeating no key
 * (insert/input.ts readInput), else the stored owner's; a generated field reading such a field, its generation over the
 * owner's fields so read; every other column the stored owner's, by the probe of the owner at the group's key. The
 * statement writes that payload over the stored owner, so the stored owner holds it as it was before the put, never as
 * the row a copy meets. Each read is the subquery of its own column.
 */
const ownerLeft = (
	w: WriteContext,
	family: Family,
	payload: (field: LawField) => ReadonlyArray<Shaped>,
	keys: NonEmptyReadonlyArray<Expr>
): OwnerLeft => {
	const owner = family.owner
	const stored = (column: NativeColumn, type: LawField["type"]): Expr => {
		const at = installed(w, owner.name, column)
		const ownerRow = probeKey(
			w,
			owner.name,
			{
				key: mapNonEmpty(family.group, (g, i) =>
					bound(w, owner.name, g.owner, defined(keys[i], "a group key"))
				),
				filter: () => [],
				placed: mapNonEmpty(family.group, (g) => w.names.column(owner.name, g.owner.name))
			},
			[at],
			"key"
		)
		return subquery(writtenSublink, () =>
			simpleSelect([target(cast(ownerRow.at(at), w.cx.baseTypeRef(type)))], [ownerRow.source], [])
		)
	}
	const field = (f: LawField): Expr => {
		const puts = payload(f)
		if (!isNonEmpty(puts)) {
			return stored(fieldColumn(f), f.type)
		}
		const base = w.cx.baseTypeRef(f.type)
		const fact = (facts: Shaped): Expr => {
			const p = w.cx.supply.relation(internal("folded put row"))
			return subquery(writtenSublink, () =>
				simpleSelect(
					[target(cast(col(p, columnAt(facts, fieldColumnKey(f))), base))],
					[cteRefAs(facts.name, p)],
					[
						sameGroupExprs(
							w.names,
							family,
							keys,
							p,
							mapNonEmpty(family.group, (g) => columnAt(facts, fieldColumnKey(g.owner)))
						)
					]
				)
			)
		}
		return firstNonNull([...mapNonEmpty(puts, fact), stored(fieldColumn(f), f.type)])
	}
	/** The owner's written fields by key, each read as the statement leaves it. */
	const asLeft: Read = (key) => {
		const f = owner.fields.find((x) => x.writing.kind !== "generated" && fieldColumnKey(x) === key)
		return f === undefined ? undefined : field(f)
	}
	const column = (c: NativeColumn, type: LawField["type"]): Expr => {
		if (c.kind !== "field") {
			return stored(c, type)
		}
		if (c.field.writing.kind !== "generated") {
			return field(c.field)
		}
		return withGenerationInputs([c.field]).some(
			(f) => f.writing.kind !== "generated" && isNonEmpty(payload(f))
		)
			? cast(scannedValue(w, owner, asLeft, c), w.cx.baseTypeRef(type))
			: stored(c, type)
	}
	return { field, column }
}

/** A family's groups as an append's scan reads them (`appendScan`): each one's key, its kept count, and the owner
 * columns its members copy, by the owner column's key. */
interface AppendedGroups {
	readonly name: string
	readonly group: NonEmptyReadonlyArray<string>
	readonly kept: string
	readonly owner: ReadonlyMap<ColumnKey, string>
}

/** A row's owner column `k`, as a group's row holds its owner's (`held`) at its group's new count `count`: a settled
 * one drawn at the count, every other the group's (`appendScan`). */
type OwnerAt = (held: Read, count: Expr, k: ColumnKey) => Expr

/**
 * The rows of a family's draw where its appends draw its groups whole (ir/fill.ts GroupStart `whole`), as `rows` shapes
 * them. In each group the scan draws (`scanDraws`), its stored members at their own slots, read by the probe of the
 * group's members in slot order, then its appended rows at the slots from its kept count on, in key order, as the kept
 * start places them; every row with each column of the member's the appended rows hold, its group's first drawn slot 0
 * and its new count, every member of the group in one window over both, a counted family's stored members being its
 * slots 0 … kept − 1. Its owner's columns as `ownerAt` draws them at the group's new count from what the group holds
 * of its owner, read once per group.
 */
const wholeRows = (
	w: WriteContext,
	ctes: Array<Cte>,
	member: AppendedMember,
	family: Family,
	appended: Shaped,
	groups: AppendedGroups,
	scanDraws: (g: string) => ReadonlyArray<Expr>,
	ownerAt: OwnerAt,
	rows: ScanRows
): Select => {
	const bigint = types.bigint
	const name = member.relation.name
	const index = installed(w, name, family.shape.index)
	const whole = {
		name: w.cx.supply.relation(internal("whole group")),
		group: mapNonEmpty(family.group, () => w.cx.supply.column(internal("whole group key"))),
		kept: w.cx.supply.column(internal("whole group kept count")),
		owner: new Map(
			[...groups.owner.keys()].map(
				(k) => [k, w.cx.supply.column(internal("whole group owner column"))] as const
			)
		)
	}
	const g0 = w.cx.supply.relation(internal("whole group row"))
	ctes.push(
		cte(
			whole.name,
			select(
				provedCore(
					"keyed",
					[
						...mapNonEmpty(whole.group, (c, i) =>
							targetAs(col(g0, defined(groups.group[i], "a group column")), c)
						),
						targetAs(col(g0, groups.kept), whole.kept),
						...[...whole.owner].map(([k, c]) =>
							targetAs(col(g0, defined(groups.owner.get(k), "a group owner column")), c)
						)
					],
					[cteRefAs(groups.name, g0)],
					scanDraws(g0)
				)
			)
		)
	)
	const columnOf = (key: ColumnKey): NativeColumn => layoutColumn(member.layout, key).column
	const keys = [...appended.columns.keys()]
	const u = {
		alias: w.cx.supply.relation(internal("whole member")),
		slot: w.cx.supply.column(internal("whole member slot")),
		columns: new Map(
			keys.map((k) => [k, w.cx.supply.column(internal("whole member column"))] as const)
		),
		owner: new Map(
			[...whole.owner.keys()].map(
				(k) => [k, w.cx.supply.column(internal("whole member owner column"))] as const
			)
		)
	}
	/** A group's columns beside a row of it read as `g`: what it holds of its owner. */
	const groupTargets = (g: string): ReadonlyArray<Target> =>
		[...whole.owner.values()].map((c) => target(col(g, c)))
	const g1 = w.cx.supply.relation(internal("whole stored group"))
	const read = [...new Set([index, ...keys.map((k) => installed(w, name, columnOf(k)))])]
	const stored = probeGroup(
		w,
		name,
		"group",
		mapNonEmpty(family.group, (g, i) =>
			bound(w, name, g.member, col(g1, defined(whole.group[i], "a group column")))
		),
		[index],
		{
			read: appendNonEmpty(
				read.filter((c) => c !== index),
				index
			),
			filter: () => []
		}
	)
	/** Each column of a stored member the stored arm states, by key: the stored row's, but each field of the family's group,
	 * the group's key itself, which the probe holds the stored row's equal to, so a read at it binds what the group binds
	 * and the union's rows hold their group in their group fields alone, as an appended row does. */
	const storedColumns = new Map([
		...keys.map((k) => [k, stored.at(installed(w, name, columnOf(k)))] as const),
		...family.group.map(
			(g, i) =>
				[fieldColumnKey(g.member), col(g1, defined(whole.group[i], "a group column"))] as const
		)
	])
	const storedArm = core(
		[
			target(cast(stored.at(index), bigint)),
			...keys.map((k) => target(defined(storedColumns.get(k), "a stored member column"))),
			...groupTargets(g1)
		],
		[cteRefAs(whole.name, g1), stored.source],
		[]
	)
	const a = w.cx.supply.relation(internal("whole appended row"))
	const g2 = w.cx.supply.relation(internal("whole appended group"))
	const aGroup = family.group.map((g) => col(a, columnAt(appended, fieldColumnKey(g.member))))
	const aKey = member.relation.primary.fields.map((f) =>
		col(a, columnAt(appended, fieldColumnKey(f)))
	)
	const appendedArm = core(
		[
			target(
				cast(
					binary(
						"-",
						binary("+", col(g2, whole.kept), rowNumber(aGroup, aKey)),
						lit.int(1, bigint)
					),
					bigint
				)
			),
			...keys.map((k) => target(col(a, columnAt(appended, k)))),
			...groupTargets(g2)
		],
		[
			join(
				cteRefAs(appended.name, a),
				cteRefAs(whole.name, g2),
				sameGroupExprs(w.names, family, aGroup, g2, whole.group)
			)
		],
		[]
	)
	const uGroup = mapNonEmpty(family.group, (g) =>
		col(u.alias, defined(u.columns.get(fieldColumnKey(g.member)), "a group field column"))
	)
	/** The group's new count: its stored members and its appended rows, within its count's carrier (drawnCount). */
	const count = (): Expr => drawnCount(w, family, uGroup, cast(countOver(uGroup), bigint))
	/** What the union's row holds of its group's owner. */
	const held: Read = (key) => {
		const c = u.owner.get(key)
		return c === undefined ? undefined : col(u.alias, c)
	}
	return select(
		provedCore(
			"keyed",
			[
				targetAs(col(u.alias, u.slot), rows.slot),
				targetAs(lit.int(0, bigint), rows.first),
				targetAs(count(), rows.count),
				...keys.map((k) =>
					targetAs(col(u.alias, defined(u.columns.get(k), "a member column")), columnAt(rows, k))
				),
				...[...rows.owner].map(([k, c]) => targetAs(ownerAt(held, count(), k), c))
			],
			[
				derived(
					namedQuery(operandSelect(operandUnionAll([storedArm, appendedArm])), [
						u.slot,
						...u.columns.values(),
						...u.owner.values()
					]),
					u.alias,
					false
				)
			],
			[]
		)
	)
}

/**
 * The columns a redraw of a member's stored members sets (`redrawnUpdate`, removals.ts WholeRedraw): each settable
 * column of its layout a family that draws their groups whole draws (`drawn`).
 */
const redrawnColumns = (
	member: AppendedMember,
	drawn: ReadonlyArray<FillColumn>
): NonEmptyReadonlyArray<RowColumn> => {
	const keys = new Set(drawn.map((c) => columnKey(c.column)))
	const [first, ...rest] = member.layout.columns.filter((c) => c.settable && keys.has(c.key))
	if (first === undefined) {
		defect(`the columns of ${member.relation.name} a family it is drawn whole by draws`)
	}
	return [first, ...rest]
}

/**
 * The update in place of the stored members of the groups a family's appends draw whole (ir/fill.ts GroupStart
 * `whole`): each stored row the family's scan drew again, at its key, every column it sets (`redrawnColumns`) set to
 * the scan's, where one changes. The scan's appended rows are none of the table's, which the statement's insert writes.
 * A merging statement sets them in its merged write instead (removals.ts WholeRedraw).
 */
const redrawnUpdate = (
	w: WriteContext,
	ctes: Array<Cte>,
	member: AppendedMember,
	columns: NonEmptyReadonlyArray<RowColumn>,
	scan: Scanned
): FamilyReturning => {
	const relation = member.relation
	const name = relation.name
	const fields = keyFirst(relation)
	const update = w.cx.supply.relation(internal("family redraw"))
	const returning = updateReturning(w, relation, fields, update)
	updateWithCopies(
		w,
		ctes,
		relation,
		{
			update,
			alias: w.cx.supply.relation(internal("redrawn table")),
			returning: returning.returning,
			region: { kind: "rows", of: `the stored members of ${name} its appends draw whole` }
		},
		(t) => {
			const s = w.cx.supply.relation(internal("redrawn member"))
			const value = (c: RowColumn): Expr => written(w, col(s, columnAt(scan, c.key)), c.type)
			return {
				from: [cteRefAs(scan.name, s)],
				where: and([
					...mapNonEmpty(relation.primary.fields, (f) =>
						typedEq(
							f.type,
							col(t, w.names.column(name, f.name)),
							col(s, columnAt(scan, fieldColumnKey(f))),
							w.names
						)
					),
					...keyedAmong(
						w,
						name,
						t,
						scan.name,
						mapNonEmpty(relation.primary.fields, (field) => ({
							field,
							column: columnAt(scan, fieldColumnKey(field))
						}))
					),
					or(
						mapNonEmpty(columns, (c) =>
							not(typedEq(c.type, col(t, installed(w, name, c.column)), value(c), w.names))
						)
					)
				]),
				set: mapNonEmpty(columns, (c): Assignment => ({
					column: installed(w, name, c.column),
					value: value(c)
				}))
			}
		},
		[]
	)
	return {
		cte: update,
		columns: returning.columns,
		relation: name,
		result: updatedResult(relation, fields)
	}
}

/**
 * Whether a group the host's drawing `drawn` says of is fresh (`FreshGroups`): the host drew it, its owner one the stratum
 * inserts, and it holds no stored member, its kept count 0, so the call holds it whole. The scan draws every other
 * group, an exact repeat's of a stored owner with stored members among them, past its stored members.
 */
const isFresh = (drawn: Expr, kept: Expr): Expr => and([drawn, eq(kept, lit.int(0, types.bigint))])

/** The tag of the host's side among the ranked keys of a family's groups (`HostDrawn`), before the appended rows'. */
const hostTag = 0

/** The tag of the appended rows' side among the ranked keys of a family's groups (`HostDrawn`). */
const appendedTag = 1

/** The columns of each group CTE of a family's scan that hold the host's drawing of the group (`GroupRead` ranked). */
interface DrawnColumns {
	/** Fallen's, where a copy is held: what the held sides read. */
	readonly fallen: string
	readonly side: string
	readonly ranked: string
	/** The groups', which the appended rows read. */
	readonly groups: string
}

/**
 * Where a family's scan reads its groups from (`appendScan`): a sequence's appended rows, each group the scan's
 * (`appended`); or a counted family's appended rows' group keys ranked beside the host's members' (`ranked`), each group
 * with whether the host drew it, which every group CTE carries in its `drawn` column.
 */
type GroupRead =
	| { readonly kind: "appended" }
	| { readonly kind: "ranked"; readonly host: HostDrawn; readonly drawn: DrawnColumns }

/**
 * The host's side of a counted family's fresh groups (`FreshGroups` drawn): the members the stratum's fresh fill drew
 * (ir/products.ts FilledRows `fresh`, in its fresh layout), and the groups of the appended rows ranked beside the host's,
 * each group's key once on each side it holds, tagged with its side, the host's first (`hostTag`), one UNION ALL, with
 * first_value over each key's partition in tag order: the host's tag exactly where the host drew the group. No join
 * pairs an appended row or a group with a member, so the statement reads each row once, whatever plan PostgreSQL picks.
 */
interface HostDrawn {
	readonly members: Shaped
	readonly keys: {
		readonly name: string
		readonly group: NonEmptyReadonlyArray<string>
		readonly tag: string
		readonly first: string
	}
}

/** The host's side of a counted family's fresh groups (`HostDrawn`) over the member's `appended` rows. */
const hostDrawnOf = (
	w: WriteContext,
	ctes: Array<Cte>,
	member: AppendedMember,
	family: Family,
	fresh: Extract<FreshGroups, { readonly kind: "drawn" }>,
	appended: Shaped,
	stamped: StampedReaders["stamped"]
): HostDrawn => {
	const drawn = filledRowsCte(
		w,
		ctes,
		member.relation,
		fresh.stratum,
		{ kind: "fresh", family: familyKey(family.id) },
		layoutColumns(fresh.layout)
	)
	/** The host's members with the key and group fields their fresh layout leaves out, the call's one value of each,
	 * stamped as the statement stamps its own rows (FreshGroups `drawn`). */
	const [first, ...rest] = fresh.stamps
	const members = first === undefined ? drawn : stamped({ rows: drawn, stamps: [first, ...rest] })
	const sides = {
		name: w.cx.supply.relation(internal("drawn group sides")),
		group: mapNonEmpty(family.group, () => w.cx.supply.column(internal("drawn group side key"))),
		tag: w.cx.supply.column(internal("drawn group side tag"))
	}
	/** Each group key of `shape`'s rows once, read as `alias`, tagged `tag`. */
	const side = (shape: Shaped, tag: number): SetArm => {
		const alias = w.cx.supply.relation(internal("drawn group side row"))
		return distinctCore(
			[
				...mapNonEmpty(family.group, (g, i) =>
					targetAs(
						col(alias, columnAt(shape, fieldColumnKey(g.member))),
						defined(sides.group[i], "a side key")
					)
				),
				targetAs(lit.int(tag, types.integer), sides.tag)
			],
			[cteRefAs(shape.name, alias)],
			[]
		)
	}
	ctes.push(
		cte(
			sides.name,
			select(unionAll("disjoint", [side(members, hostTag), side(appended, appendedTag)]))
		)
	)
	const keys = {
		name: w.cx.supply.relation(internal("drawn group keys")),
		group: mapNonEmpty(family.group, () => w.cx.supply.column(internal("drawn group key"))),
		tag: w.cx.supply.column(internal("drawn group key tag")),
		first: w.cx.supply.column(internal("drawn group key first tag"))
	}
	const s = w.cx.supply.relation(internal("drawn group side"))
	const sideKey = sides.group.map((c) => col(s, c))
	ctes.push(
		cte(
			keys.name,
			select(
				provedCore(
					"keyed",
					[
						...mapNonEmpty(keys.group, (c, i) =>
							targetAs(col(s, defined(sides.group[i], "a side key")), c)
						),
						targetAs(col(s, sides.tag), keys.tag),
						targetAs(
							{
								...call("first_value", [col(s, sides.tag)]),
								over: windowOf(sideKey, [asc(col(s, sides.tag))])
							},
							keys.first
						)
					],
					[cteRefAs(sides.name, s)],
					[]
				)
			)
		)
	)
	return { members, keys }
}

/** Whether the host drew the group of a ranked key read as `alias` (`HostDrawn`): its partition's first tag the host's. */
const hostDrew = (host: HostDrawn, alias: string): Expr =>
	eq(col(alias, host.keys.first), lit.int(hostTag, types.integer))

/** Whether a ranked key read as `alias` is an appended row's group (`HostDrawn`), not the host's. */
const appendedSide = (host: HostDrawn, alias: string): Expr =>
	eq(col(alias, host.keys.tag), lit.int(appendedTag, types.integer))

/**
 * A counted family's scanned rows and its fresh groups' members as the host drew them, as one CTE of the scan's shape
 * (`FreshGroups`): the scan's rows, every group but the fresh ones, and the host's members of each fresh group
 * (`isFresh`, the host's drawing of each true), each its group, the slot and count the host drew it at from slot 0, and
 * every column of the scan's the host's members hold: the member's key, its group's fields and every column the family
 * draws. Each fresh group's kept count is read at the member's own group key (`keptAt`), the probe the groups read, so a
 * group is the scan's or the host's whole, and its members are the appended rows of it: a group holding no stored member
 * holds no stored repeat of one, which the appended rows leave out.
 */
const withHostDrawn = (
	w: WriteContext,
	ctes: Array<Cte>,
	family: Family,
	host: HostDrawn,
	drawnColumns: ReadonlyArray<FillColumn>,
	scanned: Scanned,
	keptAt: (keys: ReadonlyArray<Expr>) => Expr
): Scanned => {
	const bigint = types.bigint
	const { members } = host
	const drawnType = new Map(drawnColumns.map((c) => [columnKey(c.column), c.type] as const))
	const union: Scanned = {
		...scanned,
		name: w.cx.supply.relation(internal("drawn family scan")),
		columns: new Map([...scanned.columns].filter(([k]) => members.columns.has(k)))
	}
	const sc = w.cx.supply.relation(internal("scanned row"))
	const h = w.cx.supply.relation(internal("host drawn member"))
	const hostAt = (key: ColumnKey): Expr => col(h, columnAt(members, key))
	/** A column the family draws as the host drew it, cast to its type's base as the scan casts it. */
	const drawnAt = (key: ColumnKey): Expr =>
		cast(hostAt(key), w.cx.baseTypeRef(defined(drawnType.get(key), "a drawn column's type")))
	const hostGroup = family.group.map((g) => hostAt(fieldColumnKey(g.member)))
	const columns = [union.slot, union.first, union.count, ...union.columns.values()]
	const fromScan = provedCore(
		"keyed",
		columns.map((c) => targetAs(col(sc, c), c)),
		[cteRefAs(scanned.name, sc)],
		[]
	)
	const fromHost = provedCore(
		"keyed",
		[
			targetAs(cast(drawnAt(columnKey(family.shape.index)), bigint), union.slot),
			targetAs(lit.int(0, bigint), union.first),
			targetAs(countOver(hostGroup), union.count),
			...[...union.columns].map(([k, c]) => targetAs(drawnType.has(k) ? drawnAt(k) : hostAt(k), c))
		],
		[cteRefAs(members.name, h)],
		[isFresh(lit.bool(true), keptAt(hostGroup))]
	)
	ctes.push(cte(union.name, select(unionAll("disjoint", [fromScan, fromHost]))))
	return union
}

/** Every column of a member's row layout, key first (statements.ts rowLayout): what its insert writes. */
/**
 * One source's appended rows of a member relation as its insert writes them, whole: each column its families draw from
 * their scans, each field its facts carry from them, and each count and end of a family the member owns at its start,
 * the family empty. A CTE of its own, which the member's probe (`probeGates`) and its insert (`insertOf`) read.
 */
const candidatesOf = (
	w: WriteContext,
	ctes: Array<Cte>,
	d: Drawn,
	owned: ReadonlyArray<{ readonly family: Family; readonly scan: Scanned }>
): LaidRows => {
	const relation = d.member.relation
	const name = relation.name
	const a = w.cx.supply.relation(internal("inserted fact"))
	const scans = d.scans.map((s) => ({
		...s,
		alias: w.cx.supply.relation(internal("inserted scan"))
	}))
	const appendedKey = relation.primary.fields.map((f) =>
		col(a, columnAt(d.appended, fieldColumnKey(f)))
	)
	const steps = scans.map((s): JoinStep => ({
		kind: "on",
		source: cteRefAs(s.scan.name, s.alias),
		on: and(
			mapNonEmpty(relation.primary.fields, (f, i) =>
				typedEq(
					f.type,
					col(s.alias, columnAt(s.scan, fieldColumnKey(f))),
					defined(appendedKey[i], "a key column"),
					w.names
				)
			)
		)
	}))

	/** The families' drawn columns, each from the scan of the family that draws it. */
	const drawnBy = new Map<ColumnKey, Expr>()
	for (const s of scans) {
		const family = defined(
			d.member.families.find((f) => f.family === s.family),
			"a scanned family"
		)
		for (const c of family.drawn) {
			drawnBy.set(columnKey(c.column), col(s.alias, columnAt(s.scan, columnKey(c.column))))
		}
	}
	/**
	 * Each count and end of a counted family `owned` scans, which the row's appended members draw: the group's new count
	 * and its last member's column, where the scan appends to the row's group, else the row's own. Each family's last
	 * appended member of each group is one row of its scan (`slot = count - 1`), joined to the rows at the row's key of
	 * the group by one LEFT JOIN, so the rows are read once, whatever the number of groups; a drawn value is never NULL,
	 * so a row whose group the scan appends nothing to keeps its own.
	 */
	const recounted = new Map<ColumnKey, Expr>()
	const ownedSteps: Array<JoinStep> = []
	for (const { family, scan } of owned) {
		const ends = familyEnds(family)
		const last: PerGroup & { readonly count: string } = {
			name: w.cx.supply.relation(internal("owned last member")),
			group: mapNonEmpty(family.group, () => w.cx.supply.column(internal("owned last group key"))),
			count: w.cx.supply.column(internal("owned last count")),
			columns: new Map(
				ends.map((e) => [e.key, w.cx.supply.column(internal("owned last column"))] as const)
			)
		}
		const sc = w.cx.supply.relation(internal("owned scan"))
		ctes.push(
			cte(
				last.name,
				select(
					provedCore(
						"keyed",
						[
							...mapNonEmpty(last.group, (c, i) =>
								targetAs(col(sc, defined(scanGroup(family, scan)[i], "a scan group column")), c)
							),
							targetAs(col(sc, scan.count), last.count),
							...ends.map((e) =>
								targetAs(
									scannedValue(w, family.member, readAt(sc, scan), e.to),
									columnAt(last, e.key)
								)
							)
						],
						[cteRefAs(scan.name, sc)],
						[eq(col(sc, scan.slot), binary("-", col(sc, scan.count), lit.int(1, types.bigint)))]
					)
				)
			)
		)
		const l = w.cx.supply.relation(internal("owned last"))
		ownedSteps.push({
			kind: "left",
			source: cteRefAs(last.name, l),
			on: sameGroupExprs(
				w.names,
				family,
				family.group.map((g) => col(a, columnAt(d.appended, fieldColumnKey(g.owner)))),
				l,
				last.group
			)
		})
		/** The scan's value where it appends to the row's group, else the row's own. */
		const fromLast = (key: ColumnKey, column: string): Expr =>
			firstNonNull([col(l, column), col(a, columnAt(d.appended, key))])
		recounted.set(fieldColumnKey(family.count), fromLast(fieldColumnKey(family.count), last.count))
		for (const e of ends) {
			recounted.set(e.key, fromLast(e.key, columnAt(last, e.key)))
		}
	}
	const valueOf = ({ key, column }: RowColumn): Expr => {
		const drawnValue = drawnBy.get(key) ?? recounted.get(key)
		if (drawnValue !== undefined) {
			return drawnValue
		}
		const own = readAt(a, d.appended)(key)
		if (own !== undefined) {
			return own
		}
		const start = column.kind === "field" ? startOf(w.names, column.field) : undefined
		if (start === undefined) {
			defect(`the column ${key} of ${name}, which an appended row is inserted with`)
		}
		return start
	}
	const joined = [...steps, ...ownedSteps]
	const from: FromItem = isNonEmpty(joined)
		? { kind: "joins", first: cteRefAs(d.appended.name, a), steps: joined }
		: cteRefAs(d.appended.name, a)
	const columns = layoutColumns(d.member.layout)
	const candidates = w.cx.supply.relation(internal("candidate member"))
	const out = mapNonEmpty(columns, () => w.cx.supply.column(internal("candidate member column")))
	ctes.push(
		cte(
			candidates,
			select(
				provedCore(
					"keyed",
					columns.map((c, i) =>
						targetAs(written(w, valueOf(c), c.type), defined(out[i], "a candidate column"))
					),
					[from],
					[]
				)
			)
		)
	)
	return { name: candidates, columns: out }
}

/**
 * The gates of a member relation's inserts (statements.ts candidateGate) over its candidate rows, every source's
 * (`candidatesOf`): the probe at every unique object, the primary key first, its inserts being plain INSERTs of rows no
 * stored row repeats (`appendedOf`), so a stated row that meets one is refused by its law with its own key there, a pair between two
 * sources' rows among them; and beside it the arms `joined` (`joinedArms`), ranked with the probe's in one guard.
 */
const probeGates = (
	w: WriteContext,
	ctes: Array<Cte>,
	member: AppendedMember,
	candidates: NonEmptyReadonlyArray<LaidRows>,
	joined: ReadonlyArray<SourcedArm>
): (() => ReadonlyArray<Expr>) => {
	const [first, ...rest] = candidates
	const gate = candidateGate(
		w,
		{
			relation: member.relation,
			layout: member.layout,
			uniques: member.uniques,
			refusing: memberRefusal(member),
			beside: joined
		},
		isNonEmpty(rest) ? candidatesUnion(w, ctes, [first, ...rest]) : first
	)
	appendAll(ctes, gate.ctes)
	return gate.guards
}

/**
 * The arms that refuse an appended member joining a stored closed owner's group, which its inserts' gate raises beside
 * its probe's (`probeGates`): one for each counted family of a closed owner among the member's scans (`scans`, in the
 * member's order of its families). A closed owner's family is fixed when the owner is inserted (docs/schema.md "A closed
 * owner's family is fixed when the owner is inserted"), so a member the stratum adds to a group of it that holds stored
 * members, which its scan draws past them (Scanned `first` over 0), breaks that family's own law, witnessed by the
 * member's key: the first such family in that order, each later arm leaving the members an earlier one refuses, so a
 * member is refused by one law whatever the plan. A group the host drew is a fresh one, its members drawn from slot 0
 * (`withHostDrawn`), and none is refused here; nor is a stored group that holds no member, whose new member's count
 * the closed owner's count, never recounted, refuses at the commit by its deferred foreign key (adapter/apply/run.ts
 * unmatchedWitness). Each arm ranks as a conflict, after every arm of the probe (write/refusal.ts refusalRank), so a
 * stated row at a stored key is refused by its key's law first.
 */
const joinedArms = (
	w: WriteContext,
	member: AppendedMember,
	scans: ReadonlyArray<{ readonly family: Family; readonly scan: Scanned }>
): ReadonlyArray<SourcedArm> => {
	const relation = member.relation
	const closed = scans.filter((s) => !isSequence(s.family) && !s.family.owner.mutable)
	/** Whether the scan's row read as `alias` joins a group that holds stored members. */
	const joins = (alias: string, scan: Scanned): Expr =>
		gt(col(alias, scan.first), lit.int(0, types.bigint))
	/** The member's key in the scan's row read as `alias`. */
	const keyAt = (alias: string, scan: Scanned) =>
		mapNonEmpty(relation.primary.fields, (field) => ({
			field,
			expr: col(alias, columnAt(scan, fieldColumnKey(field)))
		}))
	return closed.map(({ family, scan }, k): SourcedArm => {
		const alias = w.cx.supply.relation(internal("joined member"))
		const key = keyAt(alias, scan)
		/** The members an earlier family's arm refuses, left to it. */
		const earlier = closed.slice(0, k).map((e) => {
			const b = w.cx.supply.relation(internal("earlier joined member"))
			return notExists(writtenSublink, () =>
				simpleSelect(
					[target(lit.int(1, types.integer))],
					[cteRefAs(e.scan.name, b)],
					[
						joins(b, e.scan),
						...mapNonEmpty(keyAt(b, e.scan), (x, i) =>
							typedEq(x.field.type, x.expr, defined(key[i], "a key column").expr, w.names)
						)
					]
				)
			)
		})
		return {
			rank: refusalRank.conflict,
			from: cteRefAs(scan.name, alias),
			when: [and([joins(alias, scan), ...earlier])],
			refusal: {
				kind: "law",
				law: identifierOf(family.law),
				relation: relation.name,
				key: key.map((x) => ({ field: x.field.name, expr: x.expr, type: x.field.type }))
			}
		}
	})
}

/** The union of a member's sources' candidate rows, at every layout column, as its probe reads them. */
const candidatesUnion = (
	w: WriteContext,
	ctes: Array<Cte>,
	candidates: NonEmptyReadonlyArray<LaidRows>
): LaidRows => {
	const name = w.cx.supply.relation(internal("candidate union"))
	const columns = mapNonEmpty(candidates[0].columns, () =>
		w.cx.supply.column(internal("candidate union column"))
	)
	ctes.push(
		cte(
			name,
			select(
				unionAll(
					"disjoint",
					mapNonEmpty(candidates, (c) => {
						const a = w.cx.supply.relation(internal("candidate source"))
						return provedCore(
							"keyed",
							columns.map((out, i) =>
								targetAs(col(a, defined(c.columns[i], "a candidate column")), out)
							),
							[cteRefAs(c.name, a)],
							[]
						)
					})
				)
			)
		)
	)
	return { name, columns }
}

/**
 * The insert of one source's candidate rows of a member relation (`candidatesOf`), gated by the member's probe
 * (`probeGates`): a plain INSERT of the candidates the gates pass, which hold no row a stored row repeats
 * (`appendedOf`), so the probes refuse every conflict a stated row meets under the statement's snapshot, and a 23505
 * or 23P01 it still raises at an object the probes gate is an unseen occupant (insert/unique.ts unseenAt).
 */
const insertOf = (
	w: WriteContext,
	ctes: Array<Cte>,
	d: Drawn,
	candidates: LaidRows,
	gates: () => ReadonlyArray<Expr>
): FamilyReturning => {
	const relation = d.member.relation
	const name = relation.name
	const columns = layoutColumns(d.member.layout)
	const returned = keyFirst(relation).map((field) => ({
		field,
		alias: w.cx.supply.column(internal("inserted returned"))
	}))
	const into = w.cx.supply.relation(internal("inserted table"))
	const insert = w.cx.supply.relation(internal("family insert"))
	const inserted = columns.map((c) => installed(w, name, c.column))
	const returning = returned.map((r) =>
		targetAs(col(into, w.names.column(name, r.field.name)), r.alias)
	)
	/** The candidates the gates pass, every column of `from` in layout order. */
	const passed = (from: LaidRows): Select =>
		select(
			provedCore(
				"keyed",
				from.columns.map((c) => target(col(from.name, c))),
				[cteRef(from.name)],
				gates()
			)
		)
	ctes.push(
		cte(insert, {
			kind: "insert",
			with: { kind: "none" },
			table: w.names.relation(name),
			alias: { kind: "as", name: into },
			onConflict: { kind: "none" },
			columns: inserted,
			source: { kind: "query", query: passed(candidates) },
			returning
		})
	)
	return {
		cte: insert,
		columns: returned.map((r) => returnedColumn(col(insert, r.alias), r.field.type, r.alias)),
		relation: name,
		result: insertedResult(relation, unseenAt(d.member.uniques))
	}
}

/** A recounted family of an owner relation: the scans of its appends, and the facts of the owner's put. */
interface Recounted {
	readonly family: Family
	readonly scans: Array<Scanned>
	readonly puts: Array<Shaped>
}

/**
 * Each recounted family's last member of each group of `owner` its appends join or its put names (`Last`), a CTE each
 * pushed onto `ctes`, one row a group: an appended group's from its scan, its new count and its last appended member; a
 * put owner's other group's as the removals leave it, its kept count `max(index) + 1` and its stored last member, or the
 * end's start where it has none.
 */
const appendLasts = (
	w: WriteContext,
	ctes: Array<Cte>,
	owner: RelationInfo,
	recounted: NonEmptyReadonlyArray<Recounted>
): NonEmptyReadonlyArray<Last> => {
	const name = owner.name
	const bigint = types.bigint
	return mapNonEmpty(recounted, ({ family, scans, puts }): Last => {
		const memberName = family.member.name
		const ends = familyEnds(family)
		const last = {
			name: w.cx.supply.relation(internal("last member")),
			group: mapNonEmpty(family.group, () => w.cx.supply.column(internal("last group key"))),
			count: w.cx.supply.column(internal("last count")),
			columns: new Map(
				ends.map((e) => [e.key, w.cx.supply.column(internal("last column"))] as const)
			)
		}
		const index = installed(w, memberName, family.shape.index)
		const arms: Array<SetArm> = scans.map((scan) => {
			const sc = w.cx.supply.relation(internal("last scanned"))
			return provedCore(
				"keyed",
				[
					...mapNonEmpty(last.group, (c, i) =>
						targetAs(col(sc, defined(scanGroup(family, scan)[i], "a scan group column")), c)
					),
					targetAs(col(sc, scan.count), last.count),
					...ends.map((e) =>
						targetAs(scannedValue(w, family.member, readAt(sc, scan), e.to), columnAt(last, e.key))
					)
				],
				[cteRefAs(scan.name, sc)],
				[eq(col(sc, scan.slot), binary("-", col(sc, scan.count), lit.int(1, bigint)))]
			)
		})
		for (const facts of puts) {
			/**
			 * An arm over the put owners' rows, under an alias of the arm's own, as every read of a statement is
			 * (sql/scope.ts, the scope walk), with the group key each names there.
			 */
			const overPuts = (arm: (p: string, putKey: ReadonlyArray<Expr>) => SetArm): SetArm => {
				const p = w.cx.supply.relation(internal("put owner"))
				return arm(
					p,
					family.group.map((g) => col(p, columnAt(facts, fieldColumnKey(g.owner))))
				)
			}
			/**
			 * That no scan appended to the put owner's group, each arm's own: a subquery read in two places is two reads,
			 * each of its own (sql/scope.ts, the scope walk).
			 */
			const appended = (putKey: ReadonlyArray<Expr>) =>
				scans.map((scan) => {
					const sc = w.cx.supply.relation(internal("appended to"))
					return notExists(writtenSublink, () =>
						simpleSelect(
							[target(one)],
							[cteRefAs(scan.name, sc)],
							[sameGroupExprs(w.names, family, putKey, sc, scanGroup(family, scan))]
						)
					)
				})
			/** The put owner's group's stored last member, read by the probe of its group's last member. */
			const lastOf = (putKey: ReadonlyArray<Expr>) =>
				probeGroup(
					w,
					memberName,
					"last",
					mapNonEmpty(family.group, (g, i) =>
						bound(w, memberName, g.member, defined(putKey[i], "a group key"))
					),
					[index],
					{ read: [index, ...ends.map((e) => installed(w, memberName, e.to))], filter: () => [] }
				)
			arms.push(
				overPuts((p, putKey) => {
					const stored = lastOf(putKey)
					return provedCore(
						"keyed",
						[
							...mapNonEmpty(last.group, (c, i) => targetAs(defined(putKey[i], "a group key"), c)),
							targetAs(cast(binary("+", stored.at(index), lit.int(1, bigint)), bigint), last.count),
							...ends.map((e) =>
								targetAs(stored.at(installed(w, memberName, e.to)), columnAt(last, e.key))
							)
						],
						[cteRefAs(facts.name, p), stored.source],
						appended(putKey)
					)
				}),
				overPuts((p, putKey) =>
					provedCore(
						"keyed",
						[
							...mapNonEmpty(last.group, (c, i) => targetAs(defined(putKey[i], "a group key"), c)),
							targetAs(lit.int(0, bigint), last.count),
							...ends.map((e) => targetAs(endStart(w, family, e, name), columnAt(last, e.key)))
						],
						[cteRefAs(facts.name, p)],
						[
							not(
								exists(writtenSublink, () =>
									simpleSelect([target(one)], [lastOf(putKey).source], [])
								)
							),
							...appended(putKey)
						]
					)
				)
			)
		}
		const [firstArm, ...restArms] = arms
		if (firstArm === undefined) {
			defect(`a recount of ${name}'s family ${family.id.count} with nothing to recount`)
		}
		ctes.push(cte(last.name, select(unionAll("disjoint", [firstArm, ...restArms]))))
		return { family, last }
	})
}

/**
 * The recount of a mutable owner relation's groups its families' appends join, or its put names: each family's count,
 * and each end, its last member's column (`appendLasts`). One UPDATE of the relation's rows whose count or end changes,
 * every family keeping its stored values where it recounts no group of the row.
 */
const recountOf = (
	w: WriteContext,
	ctes: Array<Cte>,
	owner: RelationInfo,
	recounted: NonEmptyReadonlyArray<Recounted>
): FamilyReturning => {
	const name = owner.name
	const bigint = types.bigint
	const lasts = appendLasts(w, ctes, owner, recounted)
	/** The owner row `o`'s key of a family's groups. */
	const ownerKey = (family: Family, o: string): ReadonlyArray<Expr> =>
		family.group.map((g) => col(o, w.names.column(name, g.owner.name)))
	/**
	 * Every recounted owner key with each family's recounted columns beside it, one row per key, which the UPDATE joins
	 * at the owner row's key and reads every column of at once: the one family's recount source itself, whose rows are
	 * its groups, one each; else every family's source as one UNION ALL, each row tagged with its family and holding its
	 * own family's columns and the others' bases, and over each key's partition, for each family, whether a row of it
	 * stands there (bool_or) and its columns (first_value with its own family's rows first). Each source is read once,
	 * never once per owner row and recounted column, no join pairs two sources, and no NULL stands for a family that
	 * recounts no group of the key: its flag is false, and the owner keeps its stored column. Its row is read as `row`, at
	 * the owner row read as `o`, under the aliases each read of it names.
	 */
	const recount = ((): {
		readonly source: string
		/** The owner's key fields `source` holds, each with its column there. */
		readonly keys: NonEmptyReadonlyArray<HeldKey>
		readonly at: (o: string, row: string) => Expr
		readonly value: (
			row: string
		) => (
			x: { readonly family: Family; readonly last: PerGroup },
			column: string,
			stored: Expr
		) => Expr
	} => {
		const [only, ...others] = lasts
		if (!isNonEmpty(others)) {
			return {
				source: only.last.name,
				keys: mapNonEmpty(only.last.group, (column, i) => ({
					field: defined(only.family.group[i], "a group field").owner,
					column
				})),
				at: (o, row) =>
					sameGroupExprs(w.names, only.family, ownerKey(only.family, o), row, only.last.group),
				value: (row) => (_, column, stored) => firstNonNull([col(row, column), stored])
			}
		}
		/** Each family's source columns, its count and its ends, each with the base its family starts it at. */
		const sourced = lasts.map((x) => ({
			...x,
			columns: [
				{ column: x.last.count, base: lit.int(0, bigint) },
				...[...x.last.columns].map(([key, column]) => ({
					column,
					base: endStart(
						w,
						x.family,
						defined(
							familyEnds(x.family).find((e) => e.key === key),
							`the end ${key} of ${name}`
						),
						name
					)
				}))
			].map((c) => ({ ...c, side: w.cx.supply.column(internal("recount side column")) }))
		}))
		const sides = w.cx.supply.relation(internal("recount sides"))
		const sideKeys = mapNonEmpty(owner.primary.fields, () =>
			w.cx.supply.column(internal("recount side key"))
		)
		const sideTag = w.cx.supply.column(internal("recount side tag"))
		const arms = mapNonEmpty([only, ...others], (_, j): SetArm => {
			const x = defined(sourced[j], "a recounted family")
			const l = w.cx.supply.relation(internal("recount source row"))
			return provedCore(
				"keyed",
				[
					...mapNonEmpty(sideKeys, (c, i) =>
						targetAs(col(l, defined(x.last.group[i], "a recounted group column")), c)
					),
					targetAs(lit.int(j, types.integer), sideTag),
					...sourced.flatMap((y) =>
						y.columns.map((c) => targetAs(y === x ? col(l, c.column) : c.base, c.side))
					)
				],
				[cteRefAs(x.last.name, l)],
				[]
			)
		})
		ctes.push(cte(sides, select(unionAll("disjoint", arms))))
		const recounts = w.cx.supply.relation(internal("recounts"))
		const keys = mapNonEmpty(owner.primary.fields, () =>
			w.cx.supply.column(internal("recounted key"))
		)
		const s = w.cx.supply.relation(internal("recount side"))
		const partition = sideKeys.map((c) => col(s, c))
		const joined = sourced.map((x, j) => {
			const mine = eq(col(s, sideTag), lit.int(j, types.integer))
			return {
				family: x.family,
				present: w.cx.supply.column(internal("recounted family present")),
				presentValue: { ...call("bool_or", [mine]), over: windowOf(partition, []) },
				columns: new Map(
					x.columns.map((c) => [
						c.column,
						{
							as: w.cx.supply.column(internal("recounted column")),
							value: {
								...call("first_value", [col(s, c.side)]),
								over: windowOf(partition, [asc(ne(col(s, sideTag), lit.int(j, types.integer)))])
							}
						}
					])
				)
			}
		})
		ctes.push(
			cte(
				recounts,
				select(
					distinctCore(
						[
							...mapNonEmpty(keys, (c, i) =>
								targetAs(col(s, defined(sideKeys[i], "a side key")), c)
							),
							...joined.flatMap((x) => [
								targetAs(x.presentValue, x.present),
								...[...x.columns.values()].map((c) => targetAs(c.value, c.as))
							])
						],
						[cteRefAs(sides, s)],
						[]
					)
				)
			)
		)
		return {
			source: recounts,
			keys: mapNonEmpty(owner.primary.fields, (field, i) => ({
				field,
				column: defined(keys[i], "a recounted key")
			})),
			at: (o, row) =>
				and(
					mapNonEmpty(owner.primary.fields, (f, i) =>
						typedEq(
							f.type,
							col(o, w.names.column(name, f.name)),
							col(row, defined(keys[i], "a recounted key")),
							w.names
						)
					)
				),
			value: (row) => (x, column, stored) => {
				const j = defined(
					joined.find((y) => y.family === x.family),
					"a recounted family"
				)
				return {
					kind: "case",
					whens: [
						{
							when: col(row, j.present),
							result: col(row, defined(j.columns.get(column), "a recounted column").as)
						}
					],
					else: stored
				}
			}
		}
	})()
	return recountUpdate(w, ctes, owner, lasts, (o) => {
		const row = w.cx.supply.relation(internal("recount row"))
		return {
			from: [cteRefAs(recount.source, row)],
			at: and([recount.at(o, row), ...keyedAmong(w, name, o, recount.source, recount.keys)]),
			value: recount.value(row)
		}
	})
}
