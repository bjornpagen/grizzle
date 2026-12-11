/**
 * The borrow rules a change member is proven by at READ COMMITTED, one member at a time (memberBorrows), and the one
 * order every call takes its locks in, over every member of an installation (lockOrder). No member's proof reads
 * another's: an installation's facts (BorrowInstallation, built once from the IR) say which unit each relation's rows
 * sit under and what any role may do to each relation, and a member's own facts (analysis/isolation/facts.ts) say what
 * it reads and writes. One verdict reads them all, once: a read of a sealed unit's rows at no key (a sweep) is admitted
 * where no member founding the unit reads a relation the reader writes (sweepFaults).
 *
 * The rules:
 *
 * - A write. An update or a delete of a declared unit's relation is admitted only inside it: the statement reads the rows it
 *   changes at the unit's whole key, bound to the call (KeySource), so the call borrows the unit exclusively there. An
 *   insert into a unit's relation borrows the unit exclusively at the key its arbitration binds. A family member
 *   outside every unit is written as a relation of its owner's unit at its group (ownerPlaces): every write of a member
 *   at a group writes its owner there, so the member's rows there change under the owner's unit alone, and the
 *   arbitration of its insert held there meets at another group only a row that differs at the group's fields. Any
 *   other insert into a relation outside every unit takes no lock, and its
 *   arbitration, a read of mode `arbiter` sealed at a whole declared key, is decided by PostgreSQL's unique check, or
 *   at a primary key holding a range by its exclusion constraint, whose 23P01 at a row another call commits after the
 *   statement's snapshot is an unseen occupant the call run again reads (write/insert/protocol.ts buildInsert). A
 *   relation outside every declared unit is closed (schema/own.ts refuses `mutable` over one), so no role updates or
 *   deletes its rows.
 * - A group. A read of a relation's rows at a group no unit key or family owner holds, at a foreign key into the whole
 *   key of the referenced row's place (parentPlace), is held under that place shared at the group, where every served
 *   write of the relation's rows borrows it exclusively, at the group of each row it makes (groupPlaces): the
 *   referenced relation's declared unit, or, where it sits in none, its derived unit (core/certificate.ts BorrowLock
 *   `rows`, rowsPlace), an advisory lock at each key of its primary key.
 * - A read. A read whose seal is proven whatever lock the call holds (proven) takes no borrow, in a unit or outside
 *   every one, and no key of it is planned: a read of a relation no role writes, which changes under no call; an
 *   arbitration of a whole declared key, decided by PostgreSQL's unique check whatever unit a writer holds, a key across
 *   units such as a UNIQUE over no unit field among them; a read of a row an arbitration fixed; and a read of the row a
 *   containment fixes at a key the row another read finds carries, or of a sealed unit's rows at the key such a row
 *   proves founded, one a containment of it carries into the unit (containedSeal), each sealed (seals.ts ReadSeal). Any
 *   other read of a unit's rows binding the unit's whole key is held, whatever its shape: negated, counted, one group
 *   per own row, the call borrowing the unit shared there (or exclusively, where it writes it at that key); one binding
 *   no unit key is sealed as a read outside every unit is, or a fault. It
 *   binds the key by bindings the call holds before its first snapshot (core/certificate.ts KeySite `bound`), a stored
 *   row's field bound to one among them; or by the fields of the row one other read finds, in its body or a query CTE's
 *   its body reads (facts.ts Binding `stored` `uses`), a positive point lookup at a whole declared key bound so, or by
 *   the columns of rows such lookups find in turn (a chain, core/certificate.ts FoundKey): of an immutable fact or a
 *   relation no role writes, in a unit or outside every one (`learned`), or of a unit's rows at that unit's whole key
 *   (`held`), the call borrowing that unit shared there too, before the unit the lookup keys; or, where its bindings bind none, as the fields it binds
 *   determine it, a whole declared key of an insert-only relation, its own or one its declared containments reach,
 *   holding the unit's key of every row it reads (determinedSites, `learned`). A read of a family's members at its group, binding the
 *   owner's unit key there (ownerPlaces), is held under the owner's unit shared, whatever unit the members sit in:
 *   every write of a member at a group writes its owner there, under the owner's unit borrowed exclusively. A
 *   read of the call's own rows is sealed too (seals.ts ReadSeal). Outside every unit, a positive whole-key read of an
 *   insert-only relation and a positive read of a family's counted members are immutable facts, gated (below), their
 *   keys bound to values the call holds once before its first snapshot: parameters, context fields, constants, or the
 *   fields of a learned lookup's row (factSeal). A read of a closed owner's family members, or of the owner, at the
 *   group of each member row its statement appends or owner the call inserts, reads what the owner's founding call
 *   wrote whole, in any mode (foundedGroups). A negated read, a count, at a whole key too, or an arbitration of no
 *   whole key, of a relation a role inserts reads an absence no lock holds: a count joins no write, so the gate judges
 *   none (immutableFact); and any other read of rows another call can write reads them without a borrow. Where such a
 *   read binds a group of its rows (groupOf), whose lock every served write of them would borrow, but roles write them
 *   by direct SQL (WrittenBy `direct`), which borrows nothing, it is those roles' fault (BorrowFault `direct`): their
 *   writes run through a ChangeSet would hold it.
 * - A series. A member that writes a relation a series is declared over borrows the series' one lock exclusively in
 *   flight, at no key, before its first statement (docs/schema.md "Units", its series), and every read it makes of the
 *   relation, positive, negated or counted, at any key or none, is held: no other call writes the relation while it
 *   holds the lock. A member that only reads it takes no lock, its reads judged as any read outside every unit is.
 * - The gate, for the immutable facts a member reads outside every unit: every row a write writes is joined with each
 *   such fact its statement reads, and, after a statement that read one, with a row its call wrote, which a row of a
 *   unit or a series it holds is not, perhaps committed before it; and no such fact is first read after a write. A
 *   fact it misses then makes it write nothing, so its history is the one where it ran before the fact's writer,
 *   whatever later statement saw that writer's commit.
 * - A law a trigger holds. Of every witness a write breaks (seals.ts breaksAt), every occurrence but the written row
 *   is one no role's write can make true (seals.ts madeBy), one no writer's whole write can make the law's view gain a
 *   row through (lawFaults' exposed: its net effect on the view, core/certificate.ts WrittenBy), a row of the call's own
 *   (ownRows), or one the write holds (lawFaults' WitnessAt): a row of a
 *   unit the write borrows exclusively at the key the witness ties to the written row's (a whole rule's declared unit,
 *   facts.ts LawHolding `unit`, or a unit the write holds at the written row's fields, its own or a family owner's,
 *   writtenPlaces, analysis/theory/query.ts WitnessOccurrence `fields`), which
 *   every other write of it there borrows too, so the judge's read at COMMIT sees every write of it that committed
 *   before and none can commit until it ends; or an insert-only row such a row references by a foreign key, which every write checks before its
 *   judge (runtime/write/flight.ts WriteImmediate), present before it was written and never changed; or any row of a sealed unit at the
 *   unit key such a row's fields hold, or the key of a row of it such a row references, every row of which its founding
 *   committed at once and none of which changes after (founds); or else a row of a unit at the key the written row's
 *   fields bind, a value the call holds or a held or learned lookup's row, which the write borrows shared there as a
 *   foreign key check does (memberBorrows' borrowedAt), every other write of it there borrowing it exclusively. A
 *   witness one of whose other occurrences references an inserted
 *   row so is that occurrence's writer's to judge: it writes only after the row is committed, held by these rules.
 * - Foreign keys are PostgreSQL's own, checked at READ COMMITTED by row locks on both sides: a referencing check finds
 *   its row and holds it, or refuses its call. A check of a unit's row some role updates or deletes, where a delete and
 *   an insert at one key in one transaction refuse a check that waited on the old row, is a read of the unit, held where
 *   the write holds that unit at the key the foreign key carries from the written row (writtenPlaces), its own unit or a
 *   family owner's, which the write borrows exclusively; else borrowed shared at that key, or at the constants a
 *   selected target's guards pin it at (pinnedSites).
 *
 * - A sealed unit's founding. Whatever rule asks for a shared borrow of a sealed unit, none is taken at a key a lookup
 *   the call's borrow statement reads finds a row proving the unit founded at, one a declared containment carries
 *   into it (foundedAt): that row is another call's, committed before the call began, and so is
 *   the founding, every row of it there at once, none of which changes after. A key the call holds by its own values
 *   proves no founding, which may commit while it runs, and is borrowed as the rule asks.
 *
 * Every site a member reads, writes or checks takes a borrow, needs none, or is a fault (BorrowFault): memberBorrows
 * is total, so a write's compile places the borrows it proves and certification reports every fault, grouped by cause.
 * The order every call takes its locks in, over every member's borrows (core/certificate.ts LockOrder), is the least
 * by name of those that rank each lock a call borrows in flight before each it borrows at the judge (lockOrder); an
 * installation whose members need a cycle has none. A call takes every lock it borrows in flight in one borrow
 * statement, so the `under` of a held lookup a site reads, its own and each its key is found by in turn, is ranked
 * before no lock, the very unit the site keys among them, and its guard reads each such lookup again once every lock
 * is taken (write/borrow/plan.ts guardedSites).
 */
import { appendAll, maxOf, sameMembers } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	appendNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray,
	sortNonEmpty
} from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import {
	type Arms,
	bindingText,
	armsOf,
	type CteUse,
	type FieldBinding,
	type MemberFacts,
	type ReadBinding,
	type ReadFact,
	type FamilyGroup,
	type FieldAssigned,
	type GeneratedLawColumn,
	type PinnedField,
	type Reference,
	type ReferencePair,
	type RelationFacts,
	type StoredField,
	storedFields,
	type UnionBinding,
	type StatementFacts,
	type TriggerLaw,
	type WriteFact,
	mapArms,
	type UnionRows
} from "#compiler/analysis/isolation/facts.ts"
import {
	bodyAt,
	breaksAt,
	containedColumns,
	type Fed,
	fixedKey,
	keyIn,
	madeBy,
	type Made,
	type MemberReads,
	type PlacedRead,
	permitted,
	type ReadSeal,
	readsUnder,
	type SealOfRead,
	type SealView,
	sealOf
} from "#compiler/analysis/isolation/seals.ts"
import type { Witness, WitnessOccurrence } from "#compiler/analysis/theory/query.ts"
import type { HolderSide, Lineage } from "#compiler/analysis/theory/unit.ts"
import { canonicalTextOf } from "#compiler/core/canonical.ts"
import type {
	Borrow,
	BorrowFault,
	BorrowLock,
	FoundKey,
	GeneratedInput,
	GeneratedKey,
	GroupRead,
	JoinedField,
	KeyField,
	KeySite,
	KeyMissing,
	KeySource,
	KeyTuples,
	KeyValue,
	LockClasses,
	LockOrder,
	LookupSite,
	BorrowsAt,
	MemberAt,
	OrderEdge,
	RelationWrite,
	SealedSweep,
	ServedDeletion,
	SweepFacts,
	WrittenBy
} from "#compiler/core/certificate.ts"
import {
	arbitrating,
	classBits,
	keyPrefix,
	type LockFact,
	sameLock,
	siteTuples
} from "#compiler/core/certificate.ts"
import { CompileError, unsupportedBy } from "#compiler/core/errors.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { compareStrings } from "#compiler/core/order.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"
import { rosterCodes } from "#compiler/ir/cells.ts"
import type { UnitBorrows } from "#compiler/ir/desc.ts"
import type { StatedStatement } from "#compiler/schema/own.ts"

/**
 * Which unit a relation's rows sit under: the unit, and each field of its key in the key's order (UnitField).
 */
export interface UnitPlace {
	readonly unit: string
	readonly fields: NonEmptyReadonlyArray<UnitField>
}

/** One field of a unit's key as a relation under it holds it: the key's field (`key`, its heading's) and the relation's. */
export interface UnitField {
	readonly key: string
	readonly field: string
}

/**
 * The units a write of `relation`'s rows holds besides its own (UnitPlace, its fields `relation`'s): for each family
 * it is the member of (facts.ts FamilyGroup) whose owner sits in a declared unit, the owner's unit, each of its key
 * fields at the member field the group carries the owner field holding it to, where the group carries each. Every
 * write of a member at a group writes its owner there, which borrows the owner's unit exclusively at the owner's key,
 * so a read of the members at the group, a check of the owner's row, and a law's row of that unit at that key are
 * each held by it.
 */
const ownerPlaces = (at: BorrowInstallation, relation: string): ReadonlyArray<UnitPlace> =>
	(at.relations.get(relation)?.families ?? []).flatMap((family) => ownerPlace(at, family))

/** One family's owner place (ownerPlaces): none where its owner sits in no unit or its group carries no whole key of it. */
const ownerPlace = (at: BorrowInstallation, family: FamilyGroup): ReadonlyArray<UnitPlace> => {
	const owner = at.units.get(family.owner)
	if (owner === undefined) {
		return []
	}
	const fields = owner.fields.flatMap((f): ReadonlyArray<UnitField> => {
		const carried = family.group.find((g) => g.owner === f.field)
		return carried === undefined ? [] : [{ key: f.key, field: carried.field }]
	})
	return isNonEmpty(fields) && fields.length === owner.fields.length
		? [{ unit: owner.unit, fields }]
		: []
}

/**
 * The places a served write of `relation`'s rows holds exclusively at the written row's fields (KeyPlace): its own
 * unit's, each owner's (ownerPlaces) and each group's (groupPlaces), a declared unit's or a derived unit's, every one a
 * lock each writer of those rows takes there, so a law's row held at one is held at any.
 */
const writtenPlaces = (at: BorrowInstallation, relation: string): ReadonlyArray<KeyPlace> => {
	const own = at.units.get(relation)
	return [
		...(own === undefined ? [] : [unitKey(own)]),
		...ownerPlaces(at, relation).map(unitKey),
		...groupPlaces(at, relation)
	]
}

/**
 * Where a write of `relation`'s rows locks each group some served member reads them at (core/certificate.ts WrittenBy
 * `grouped`): for each such foreign key, the referenced row's place (parentPlace), its declared unit's or, where it sits
 * in none, its derived unit's (BorrowLock `rows`), as the key carries it to `relation`'s fields. Every served write of the relation's rows borrows it exclusively at the group its rows hold (memberBorrows),
 * so a read of the group under it shared, a check of the referenced row, and a law's row of that unit at that key are
 * each held by it. A relation a role with no change member writes has none: its writes take no borrow, so no read of
 * its groups is held by one.
 */
const groupPlaces = (at: BorrowInstallation, relation: string): ReadonlyArray<KeyPlace> => {
	const by = at.by(relation)
	return by?.kind === "served"
		? by.grouped.flatMap((g): ReadonlyArray<KeyPlace> => {
				const place = parentPlace(
					at,
					carryReference(
						at,
						relation,
						g.relation,
						mapNonEmpty(g.fields, (from, i) => ({
							from,
							to: defined(g.columns[i], "a grouped reference's column for each of its fields")
						}))
					)
				)
				return place === undefined ? [] : [place]
			})
		: []
}

/**
 * The place of the row a foreign key `stated` of `relation` references, as the key carries it to `relation`'s fields
 * (referencingPlace): the referenced relation's declared unit's (unitKey), or, where it sits in none, its derived
 * unit's (rowsPlace), at its primary key. None where the key references a column
 * of no field of that unit's key, a unique key other than a derived unit's primary one among them: such a group has no
 * one row whose lock holds it.
 */
const parentPlace = (at: BorrowInstallation, carried: CarriedReference): KeyPlace | undefined => {
	const unit = at.units.get(carried.relation)
	const place = unit === undefined ? rowsPlace(at, carried.relation) : unitKey(unit)
	return place === undefined ? undefined : referencingPlace(place, carried)
}

/**
 * The group of `relation`'s rows a read binds (GroupRead): its own row at the whole key of its derived unit (rowsPlace),
 * the relation referencing itself there, where it binds that key; else at one of its foreign keys (facts.ts Reference)
 * into a whole declared key of the relation it references, the first in its references' order whose referencing fields
 * at the referenced row's place (parentPlace) the read binds; none where it binds no such key. What a read no unit key
 * or family owner holds needs, so that every write of the rows at that group borrows that place there (WrittenBy
 * `grouped`): a read of a team's row, which another call's insert of it may make present, and a count of its seats,
 * each under the team's lock.
 */
const groupOf = (at: BorrowInstallation, reach: Reach, site: SiteRead): GroupRead | undefined => {
	const relation = site.read.relation
	const own = rowsPlace(at, relation)
	if (own !== undefined && keyOf(at, reach, site, own).kind === "site") {
		const key = heldBy(own)
		return { child: relation, relation, fields: key, columns: key }
	}
	return referencedGroups(at, relation).find(
		({ place }) => keyOf(at, reach, site, place).kind === "site"
	)?.group
}

/**
 * The groups of `relation`'s rows at each of its foreign keys (facts.ts Reference) and each declared containment of its
 * fields in another relation's (RelationFacts `containments`), a law the judge checks at COMMIT where no foreign key
 * installs it, into a whole declared key of the relation it references, each once, its foreign keys first in their
 * order, each with the referenced row's place as the key carries it to `relation`'s fields (parentPlace); none at a key
 * whose place no field of `relation` holds whole. A containment's rows reference a row of its target as a foreign
 * key's do: the rows at a group are the rows a judge of the law reads beside the referenced row.
 */
const referencedGroups = (
	at: BorrowInstallation,
	relation: string
): ReadonlyArray<{ readonly group: GroupRead; readonly place: KeyPlace }> => {
	const facts = at.relations.get(relation)
	const keyed = new Map<string, Pick<Reference, "relation" | "pairs">>()
	for (const r of [
		...(facts?.references ?? []),
		...(facts?.containments ?? []).map((c) => ({ relation: c.to, pairs: c.pairs }))
	]) {
		keyed.getOrInsert(JSON.stringify([r.relation, r.pairs]), r)
	}
	return [...keyed.values()].flatMap((stated) => {
		const target = at.relations.get(stated.relation)
		const pairs = stated.pairs
		if (target === undefined || !isNonEmpty(pairs)) {
			return []
		}
		const carried = carryReference(at, relation, stated.relation, pairs)
		const place = parentPlace(at, carried)
		return keyIn(
			target,
			carried.pairs.map((p) => p.to)
		) === undefined || place === undefined
			? []
			: [
					{
						group: {
							child: relation,
							relation: stated.relation,
							fields: mapNonEmpty(pairs, (p) => p.from),
							columns: mapNonEmpty(pairs, (p) => p.to)
						},
						place
					}
				]
	})
}

/**
 * A family a write of only kept columns sets columns of (keptWrites): its owner's place (ownerPlace), and the sets of
 * the columns it keeps.
 */
interface KeptWrite {
	readonly owner: UnitPlace
	readonly sets: NonEmptyReadonlyArray<FieldAssigned>
}

/**
 * The families of a write's relation whose kept columns it sets, where every field it sets is a column some family
 * whose owner sits in a unit keeps (WriteFact `sets`, FamilyGroup `kept`, ownerPlace): an UPDATE of members'
 * successors, indexes or drawn running values alone, which an append writes of the member it follows or a re-index of
 * the groups a write grows or shrinks, a family's or several's, is a write of each family at its groups, which only the
 * family reads, there, under its owner's unit. So it borrows each owner's unit exclusively at the groups whose kept
 * columns it changes (keptSites), and no key of the member's own unit, which holds the member's fields, none of which
 * it changes. None for any other write, an update that sets a field no such family keeps.
 */
const keptWrites = (at: BorrowInstallation, w: WriteFact): ReadonlyArray<KeptWrite> => {
	if (w.op !== "update" || !isNonEmpty(w.sets)) {
		return []
	}
	const kept = (at.relations.get(w.relation)?.families ?? []).flatMap((family) => {
		const sets = w.sets.filter((set) => family.kept.includes(set.field))
		return isNonEmpty(sets) ? ownerPlace(at, family).map((owner) => ({ owner, sets })) : []
	})
	return w.sets.every((set) => kept.some((k) => k.sets.includes(set))) ? kept : []
}

/**
 * Whether a placed read finds the rows of writes of the columns families keep alone (keptWrites): every write of
 * its statement it feeds, a clause of what the write's rows are joined with being it alone (WriteFact `joined`), is
 * one, of its own relation, the UPDATE whose target it is, and it feeds one. Those rows are the write's, which borrows
 * the owner's unit exclusively at their group, where every write of their family's columns borrows it, so the read
 * needs no borrow of its own, at their own unit's key or any other.
 */
const findsKeptRows = (member: MemberFacts, at: BorrowInstallation, p: PlacedRead): boolean => {
	const fed = (member.statements[p.statement]?.writes ?? []).filter((w) =>
		w.joined.some(
			([only, ...others]) =>
				others.length === 0 &&
				only.kind === "read" &&
				only.at.cte === p.at.cte &&
				only.at.read === p.at.read
		)
	)
	return (
		isNonEmpty(fed) &&
		fed.every((w) => w.relation === p.read.relation && isNonEmpty(keptWrites(at, w)))
	)
}

/** The relation's fields that hold a unit's key, in the key's order. */
const heldBy = (place: {
	readonly fields: NonEmptyReadonlyArray<UnitField>
}): NonEmptyReadonlyArray<string> => mapNonEmpty(place.fields, (f) => f.field)

/**
 * Where a relation's rows are locked at a key: the lock, a declared unit's (unitKey) or the relation's derived unit's
 * (rowsPlace), and each of its key fields at the relation's field that holds it, in the key's order.
 */
interface KeyPlace {
	readonly lock: BorrowLock
	readonly fields: NonEmptyReadonlyArray<UnitField>
}

/** A relation's place in a declared unit as the place its rows are locked at: the unit's advisory lock. */
const unitKey = (place: UnitPlace): KeyPlace => ({
	lock: { kind: "unit", unit: place.unit },
	fields: place.fields
})

/**
 * The derived unit of a relation no declared unit holds (core/certificate.ts BorrowLock `rows`), keyed by its primary
 * key (facts.ts RelationFacts `primary`), each field its own key's; none for a relation in a declared unit, or keyed by
 * a range (WITHOUT OVERLAPS), whose primary key states no fields.
 */
const rowsPlace = (at: BorrowInstallation, relation: string): KeyPlace | undefined => {
	if (at.units.has(relation)) {
		return undefined
	}
	const fields = (at.relations.get(relation)?.primary ?? []).map((field): UnitField => ({
		key: field,
		field
	}))
	return isNonEmpty(fields) ? { lock: { kind: "rows", relation }, fields } : undefined
}

/**
 * An installation as the borrow rules read it, built once from the IR (borrowInstallation): every relation's facts; the
 * unit each relation that sits in one sits under, a stored relation's by its theory's unit as a stored one's (D11), one
 * map every reader reads membership from; and what roles may make of each relation (Made), by their grants, a role's
 * grant of the copies its owner's writes carry into a family's members among them (physical/ddl/roles.ts copyHolds),
 * and a stored relation's rows as its holders' writers make them: present, and absent too where some role writes a side
 * of a holder that can withdraw one of its rows (StoredUpkeep `withdrawing`), a stored holder's as its own holders'
 * writers make it, but never under a sealed unit, whose holders' rows at a key never change once its founding commits,
 * so the upkeep there only ever inserts.
 */
export interface BorrowInstallation {
	readonly relations: ReadonlyMap<string, RelationFacts>
	/** Each relation's law columns generated from one of its fields (RelationFacts `generated`), by column. */
	readonly generated: ReadonlyMap<string, ReadonlyMap<string, GeneratedLawColumn>>
	readonly units: ReadonlyMap<string, UnitPlace>
	readonly made: ReadonlyMap<string, ReadonlySet<Made>>
	/** Whether some role, or the judge's upkeep of a stored relation, updates or deletes the relation, so a row of it,
	 * once committed, may change. */
	readonly changed: ReadonlySet<string>
	/**
	 * The units sealed at founding (schema/own.ts SealedUnit), by name: every row of each at a key is inserted by the one
	 * transaction that founds it there, so once any row of it at a key is committed every row there is, and none changes.
	 */
	readonly sealed: ReadonlySet<string>
	/**
	 * The sealed units a role founds by direct SQL: a relation under one, no stored relation its founding's upkeep writes,
	 * that a role writes as `by` says, by direct SQL (WrittenBy `direct`, as for one `by` names none of), so no member's
	 * facts say what its founding reads.
	 */
	readonly foundedDirectly: ReadonlySet<string>
	/**
	 * The relations a series is declared over (docs/schema.md "Units", its series), by name: every ChangeSet that writes
	 * one holds the series' one lock exclusively from before its first statement, so each read of it there is exact.
	 */
	readonly series: ReadonlySet<string>
	/**
	 * How the installation's calls write each relation (core/certificate.ts WrittenBy), by name: `direct` for one a role
	 * with no change member writes, naming those roles; none for a stored relation, which the judge's upkeep writes, or
	 * for one it names no fact of, each judged as one written by direct SQL. What a law's occurrence is judged by where
	 * no borrow holds it (lawFaults' exposed).
	 */
	readonly by: (relation: string) => WrittenBy | undefined
	/**
	 * Each stored relation's holders, by the stored relation's name, each with the field of it that holds each of the
	 * stored relation's fields in every derivation (analysis/theory/unit.ts StoredUpkeep `lineage`): the field a served
	 * write of the holder binds a law's unit at (upkeptPlaces).
	 */
	readonly lineage: ReadonlyMap<string, Lineage>
}

/**
 * The installation's borrow facts (BorrowInstallation) from each relation's facts, every role's privileges, the units
 * the IR declares by relation, and the stored relations (D11) with the sides of their holders' writes that can withdraw
 * a row of each (`stored`, StoredUpkeep `withdrawing`), whose rows the judge's upkeep inserts and deletes as its holders
 * change, whatever the grants say: each is made present, and absent and changed where a role writes such a side (a
 * holder's removed rows where it makes a row of it absent, its added rows where present), to a fixpoint over the stored
 * holders, but one under a sealed unit (`sealed`), which its founding's upkeep alone writes, once, by inserts. The
 * upkeep deletes only the stored rows its definition no longer derives (physical/ddl/rules.ts), so a stored relation no
 * such side reaches keeps every row it commits, and a witness's need of one absent no other call can meet. Then the
 * relations a series is declared over (`series`); how the installation's calls write each relation (`by`), none of a
 * stored one or one it names no fact of; and each stored relation's lineage (`lineage`, StoredUpkeep `lineage`), none
 * where it names none.
 */
export const borrowInstallation = (
	relations: ReadonlyMap<string, RelationFacts>,
	privileges: ReadonlyArray<ReadonlyMap<string, ReadonlySet<TablePrivilege>>>,
	units: ReadonlyMap<string, UnitPlace>,
	stored: ReadonlyMap<string, ReadonlyArray<HolderSide>>,
	sealed: ReadonlySet<string>,
	series: ReadonlySet<string>,
	by: ReadonlyMap<string, WrittenBy>,
	lineage: ReadonlyMap<string, Lineage>
): BorrowInstallation => {
	const made = new Map<string, Set<Made>>()
	const changed = new Set<string>()
	const note = (relation: string, op: WriteFact["op"]): void => {
		const at = made.getOrInsertComputed(relation, () => new Set<Made>())
		for (const m of madeBy(op)) {
			at.add(m)
		}
		if (op !== "insert") {
			changed.add(relation)
		}
	}
	for (const grants of privileges) {
		for (const [relation, held] of grants) {
			for (const p of held) {
				const op = permitted(p)
				if (op !== undefined) {
					note(relation, op)
				}
			}
		}
	}
	for (const relation of stored.keys()) {
		note(relation, "insert")
	}
	const withdrawn = (side: HolderSide): boolean =>
		made.get(side.relation)?.has(side.side === "removed" ? "absent" : "present") ?? false
	for (let grew = true; grew;) {
		grew = false
		for (const [relation, withdrawing] of stored) {
			const unit = units.get(relation)?.unit
			if (
				!(made.get(relation)?.has("absent") ?? false) &&
				(unit === undefined || !sealed.has(unit)) &&
				withdrawing.some(withdrawn)
			) {
				note(relation, "delete")
				grew = true
			}
		}
	}
	const foundedDirectly = new Set(
		[...units].flatMap(([relation, place]) =>
			sealed.has(place.unit) &&
			!stored.has(relation) &&
			made.has(relation) &&
			by.get(relation)?.kind !== "served"
				? [place.unit]
				: []
		)
	)
	return {
		relations,
		generated: new Map(
			[...relations].map(([relation, facts]) => [
				relation,
				new Map(facts.generated.map((g) => [g.column, g] as const))
			])
		),
		units,
		made,
		changed,
		sealed,
		foundedDirectly,
		series,
		by: (relation) => (stored.has(relation) ? undefined : by.get(relation)),
		lineage
	}
}

/** The installation as seals.ts's seals read it: a relation no role writes is unwritten, one no role changes insert-only. */
const sealView = (at: BorrowInstallation): SealView => ({
	relations: at.relations,
	writers: {
		unwritten: (relation) => !at.made.has(relation),
		insertOnly: (relation) => !at.changed.has(relation),
		inUnit: (relation) => at.units.has(relation)
	}
})

/**
 * A member's proof: the borrows every site it proves takes, every site it does not prove, its groups, and what
 * certification judges its reads of sealed units at no key by (SweepFacts, but `written`, its compile's).
 */
export interface MemberBorrows extends Omit<SweepFacts, "written"> {
	readonly borrows: ReadonlyArray<Borrow>
	readonly faults: ReadonlyArray<BorrowFault>
	/**
	 * Each group of a relation's rows a read of it reads that no unit key or family owner holds, at a foreign key into
	 * a whole declared key of another (groupOf): what the installation's served writes of the relation borrow the
	 * referenced row's unit at (WrittenBy `grouped`), gathered over every member before any is proved
	 * (program/isolation/borrows.ts groupedWrites). Each once, in the order the reads are placed.
	 */
	readonly groups: ReadonlyArray<GroupRead>
	/**
	 * Each relation whose immutable facts its reads read outside every unit (immutableFact), each once in code point
	 * order: where a group's lock holds such a fact the call borrows it there (groupPlaces), and where none does the gate
	 * judges it (gateFaults), so a regrouping that groups the relation anew may hold it, and the member is compiled again
	 * over it (program/isolation/borrows.ts regroupedChanges). A count names none, at a whole key too: its group is
	 * gathered in `groups`, as a negated read's is.
	 */
	readonly facts: ReadonlyArray<string>
}

/** Each relation of `names` once, in code point order. */
const relationSet = (names: Iterable<string>): ReadonlyArray<string> =>
	[...new Set(names)].toSorted(compareStrings)

/**
 * A member's facts as certification judges its sweeps by (SweepFacts) beside `sweeps`: the sealed units it founds, each a
 * unit some relation it writes sits in, and every relation its statements read and write.
 */
const sweepFactsOf = (
	member: MemberFacts,
	at: BorrowInstallation,
	sweeps: ReadonlyArray<SealedSweep>
): Omit<SweepFacts, "written"> => {
	const writes = relationSet(member.statements.flatMap((s) => s.writes.map((w) => w.relation)))
	return {
		sweeps,
		founds: relationSet(
			writes.flatMap((w) => {
				const unit = at.units.get(w)?.unit
				return unit !== undefined && at.sealed.has(unit) ? [unit] : []
			})
		),
		reads: relationSet(member.statements.flatMap((s) => s.reads.map((r) => r.relation)))
	}
}

/**
 * The faults of each member's sealed sweeps (SweepFacts), by its place in `members`: a sweep of unit U is refused where a
 * member founding U reads a relation the sweep's member writes (BorrowFault `sweep`, the first such relation in code
 * point order, by the first founder in `members` order that reads it), and admitted where none does. A founding the
 * sweep's statement misses commits after its snapshot and never changes, and the call wrote nothing the founding read,
 * so the founding follows the call in a serial order; a founder that reads what the call writes may precede it as well,
 * a cycle no serial order holds. Linear in the members' facts: each founder's reads are entered once, by unit, and each
 * sweep looks up its member's writes there.
 */
export const sweepFaults = (
	members: ReadonlyArray<{ readonly at: MemberAt; readonly facts: SweepFacts }>
): ReadonlyArray<ReadonlyArray<BorrowFault>> => {
	const foundersRead = new Map<string, Map<string, MemberAt>>()
	for (const m of members) {
		for (const unit of m.facts.founds) {
			const read = foundersRead.getOrInsertComputed(unit, () => new Map())
			for (const relation of m.facts.reads) {
				if (!read.has(relation)) {
					read.set(relation, m.at)
				}
			}
		}
	}
	return members.map((m) =>
		m.facts.sweeps.flatMap((sweep): ReadonlyArray<BorrowFault> => {
			const read = foundersRead.get(sweep.unit)
			const edge = read === undefined ? undefined : m.facts.written.find((w) => read.has(w))
			const founder = edge === undefined ? undefined : read?.get(edge)
			return edge === undefined || founder === undefined
				? []
				: [
						{
							kind: "sweep",
							statement: sweep.statement,
							relation: sweep.relation,
							unit: sweep.unit,
							founder,
							edge
						}
					]
		})
	)
}

/** A sweep as the `key` fault it is where no certification sees its unit's founders (SealedSweep `missing`). */
export const sweepKeyFault = (sweep: SealedSweep): BorrowFault => ({
	kind: "key",
	statement: sweep.statement,
	relation: sweep.relation,
	unit: sweep.unit,
	missing: sweep.missing,
	binds: sweep.binds,
	why: unbound
})

/** A key the fields a read binds determine in no row (KeyMissing `unbound`). */
const unbound: KeyMissing = { kind: "unbound" }

/** What the first of `keys` that binds none binds and why (KeyBinding `missing`); none bound where none misses. */
const missingOf = (
	keys: ReadonlyArray<KeyBinding>
): { readonly binds: ReadonlyArray<string>; readonly why: KeyMissing } => {
	const missed = keys.find((key) => key.kind === "missing")
	return missed?.kind === "missing"
		? { binds: missed.binds, why: missed.why }
		: { binds: [], why: unbound }
}

/**
 * A unit key as a read binds it: a place the call holds whole keys of the unit (KeySite), or the fields it leaves
 * (`missing`), with the fields it binds to values the call holds (`binds`, determinedSites'), which a declared key
 * would have to determine them from.
 */
type KeyBinding =
	| { readonly kind: "site"; readonly sites: NonEmptyReadonlyArray<KeySite> }
	| {
			readonly kind: "missing"
			readonly fields: NonEmptyReadonlyArray<string>
			readonly binds: ReadonlyArray<string>
			readonly why: KeyMissing
	  }

/** A unit key as one choice of a read's bindings binds it (keyAt): its sites, or the fields it leaves. */
type ChoiceKey =
	| { readonly kind: "site"; readonly sites: NonEmptyReadonlyArray<KeySite> }
	| { readonly kind: "missing"; readonly fields: NonEmptyReadonlyArray<string> }

/**
 * How a body's stored bindings reach the reads they name (Binding `stored`): the reads of the body that use `use` of
 * the body whose reads are `reads` reads, an instance of a query CTE of its statement; none for a body of no statement of
 * the member, or a use it does not make. Every instance of one query CTE's walk holds one list of reads (facts.ts
 * CteFacts), and each of its uses reaches an instance of one walk whichever instance reads it, so a body's reads name it.
 */
interface Reach {
	readonly use: (reads: ReadonlyArray<ReadFact>, use: number) => ReadonlyArray<ReadFact> | undefined
	/** The reads of the member's statement at `place` itself, the body a `placed` binding's fields stand in. */
	readonly statement: (place: number) => ReadonlyArray<ReadFact> | undefined
	/** The member's statements before the one whose body, its own or a query CTE instance's, reads `reads`; none for a
	 * body of no statement of the member. */
	readonly before: (reads: ReadonlyArray<ReadFact>) => ReadonlyArray<StatementFacts> | undefined
}

/** The bodies of a member's statements, each by its reads (Reach). */
const reachOf = (member: MemberFacts): Reach => {
	const bodies = new Map<
		ReadonlyArray<ReadFact>,
		{
			readonly uses: ReadonlyArray<CteUse>
			readonly statement: StatementFacts
			readonly place: number
		}
	>()
	for (const [place, statement] of member.statements.entries()) {
		for (const body of [statement, ...statement.ctes]) {
			bodies.getOrInsert(body.reads, { uses: body.uses, statement, place })
		}
	}
	return {
		use: (reads, use) => {
			const body = bodies.get(reads)
			const cte = body?.uses[use]?.cte
			return body === undefined || cte === undefined ? undefined : body.statement.ctes[cte]?.reads
		},
		statement: (place) => member.statements[place]?.reads,
		before: (reads) => {
			const body = bodies.get(reads)
			return body === undefined ? undefined : member.statements.slice(0, body.place)
		}
	}
}

/** The read a stored binding names from the body whose reads are `reads` (Binding `stored`), with its own body's reads;
 * none where its uses reach no body. */
const storedRead = (
	reach: Reach,
	reads: ReadonlyArray<ReadFact>,
	by: StoredField
): SiteRead | undefined => {
	const body = by.uses.reduce<ReadonlyArray<ReadFact> | undefined>(
		(at, use) => (at === undefined ? undefined : reach.use(at, use)),
		reads
	)
	const read = body?.[by.read]
	return body === undefined || read === undefined ? undefined : { read, reads: body }
}

/**
 * A binding as it stands in the body whose reads are `reads` (FieldBinding `by`), what a search of its value reaches no
 * more apart (`apart`, Apart); the field of the search it stands for (`lane`), and where its body is reached from
 * (`frame`).
 */
interface Standing {
	readonly reads: ReadonlyArray<ReadFact>
	readonly by: FieldBinding["by"]
	readonly apart: Apart
	readonly lane: string
	readonly frame: Frame
}

/**
 * What a search of a field's values stands apart from (Standing `apart`), by read: a read whole, the read whose site
 * the search keys, whose own row keys nothing of it (`whole`); or the fields of a read the chain of stored bindings to
 * the search passed, each by its name, whose values that chain's walk holds already (fieldAts). A read is apart field
 * by field, so a chain that passed one field of a read reaches another field of it still.
 */
type Apart = ReadonlyMap<ReadFact, "whole" | ReadonlySet<string>>

/** A search apart from nothing (Apart). */
const apartFromNone: Apart = new Map()

/** A search apart from the read `read` whole (Apart `whole`): the read whose site it keys. */
const apartFrom = (read: ReadFact): Apart => new Map([[read, "whole"]])

/** Whether a search apart from `apart` reaches the field `field` of the read `read` no more. */
const isApart = (apart: Apart, read: ReadFact, field: string): boolean => {
	const fields = apart.get(read)
	return fields === "whole" || fields?.has(field) === true
}

/** `apart` and the field `field` of the read `read` (Apart). */
const apartAlso = (apart: Apart, read: ReadFact, field: string): Apart => {
	const fields = apart.get(read)
	return fields === "whole"
		? apart
		: new Map([...apart, [read, new Set([...(fields ?? []), field])]])
}

/**
 * Where the body a binding stands in is reached from (Standing `frame`): the query CTE uses `uses`, from the body the
 * search starts in (`base` "site"), or, past a field of a statement's row (FieldBinding `placed`), from that statement's
 * own body, apart for each field the search starts from (Standing `lane`): two carrier rows a later statement joins are
 * each a row that statement's read found, and may be two of them, so only one field's chain is at one of its rows.
 */
interface Frame {
	readonly base: string
	readonly uses: ReadonlyArray<number>
}

/** The binding `by` of the field `lane` of a search, as it stands in the body the search starts in, `apart` apart. */
const standingAt = (
	reads: ReadonlyArray<ReadFact>,
	by: FieldBinding["by"],
	apart: Apart,
	lane: string
): Standing => ({ reads, by, apart, lane, frame: { base: "site", uses: [] } })

/** A key field's binding as it stands (Standing), or `unbound` where the field is bound to nothing, which holds no value. */
type KeyStanding = Standing | "unbound"

/**
 * The value a stored generated field's binding holds (facts.ts ReadBinding `computed`) as a key field's (GeneratedKey):
 * its generation over each input the call holds by itself, a binding before its first snapshot (KeySource) or such a
 * generated value in turn; none where an input is any other, a stored row's field or a UNION's column among them.
 */
const generatedKey = (
	b: Extract<ReadBinding, { readonly kind: "computed" }>
): GeneratedKey | undefined => {
	const inputs = b.inputs.flatMap((i): ReadonlyArray<GeneratedInput> => {
		const value = heldValue(i.by)
		return value === undefined ? [] : [{ field: i.field, value }]
	})
	return isNonEmpty(inputs) && inputs.length === b.inputs.length
		? { kind: "generated", relation: b.relation, field: b.field, inputs }
		: undefined
}

/** A binding as a value the call holds by itself (GeneratedInput `value`): a source, or a generated value over such;
 * none for any other. */
const heldValue = (by: ReadBinding): KeySource | GeneratedKey | undefined => {
	switch (by.kind) {
		case "param":
		case "context":
		case "input":
		case "constant":
			return by
		case "computed":
			return generatedKey(by)
		case "union":
		case "own":
		case "proposed":
		case "stored":
		case "placed":
		case "class":
			return undefined
	}
}

/**
 * What one field a read binds holds the unit key field at, from the body the read stands in (`reads`): a binding the call
 * holds before its first snapshot (KeySource) or a constant, a stored row's field bound to one included, as the
 * equality makes it the same value; the field of the row another read of the statement finds (`lookup`), in its body
 * or a query CTE's it reaches (storedRead); or a UNION's column (facts.ts ReadBinding `union`, UnionAt), the read's own
 * or the one a lookup's field is bound to. A constant is a source, one value the statement spells, which keys its lock
 * as a parameter's value does.
 */
type FieldAt =
	| { readonly kind: "source"; readonly source: KeySource | GeneratedKey }
	| { readonly kind: "lookup"; readonly lookup: SiteRead; readonly field: string }
	| UnionAt

/**
 * A UNION's column a field holds (FieldAt `union`): its rows (`rows`, facts.ts UnionRows) by the body its search starts
 * in (Standing `frame`), and its arms' bindings, each as it stands in the body the union's binding does. Each row is one
 * arm's, so the field holds one arm's value in every row, not each one's, and every field at the same `rows` holds that
 * same arm's (Choice).
 */
interface UnionAt {
	readonly kind: "union"
	readonly rows: string
	/** The UNION's column, by its arms' bindings (bindingText), each in its order: two columns of one UNION's rows are
	 * two places, each arm binding them apart. */
	readonly column: string
	readonly arms: Arms<Standing>
}

/**
 * A choice of one arm of each of some UNIONs (UnionAt), by their rows: the arm each row a key is read from is one of,
 * at those rows, so every field bound at them holds that arm's binding.
 */
type Choice = ReadonlyMap<string, number>

/** The arm a choice takes of a UNION (Choice), as it stands (UnionAt `arms`). */
const armAt = (union: UnionAt, arm: number): Standing =>
	defined(union.arms[arm], "an arm of a UNION its every binding at its rows holds")

/**
 * The lookups a chain of stored bindings passed through to a binding (fieldAts), the last first: none at the chain's
 * start (`start`), else the last one's read and the lookups before it (`through`).
 */
type Via =
	| { readonly kind: "start" }
	| { readonly kind: "through"; readonly read: ReadFact; readonly field: string; readonly up: Via }

/** A chain that passed through no lookup (Via `start`). */
const viaStart: Via = Object.freeze({ kind: "start" })

/**
 * Every value a field a read binds holds (FieldAt), through every chain of stored bindings: each member of its class
 * (ReadBinding `class`), in its order, a field of a row another read finds (`stored`, `placed`) or a UNION's column, and
 * in turn whatever that read binds its field to, each field of a read once, what the search stands apart from
 * (Standing `apart`) apart. Every one of them holds the field's one value, as each equality makes it the same, so a
 * rule that can prove any one of them reads that one: the sources first, then the lookups, each read's chain before it,
 * so the first is the end of the first chain, then the UNIONs a chain ends at (FieldAt `union`), each arm standing in
 * the UNION's body apart from the fields the chain to it passed through, since a UNION holds one of its arms in each
 * row and no one value: a chain through a lookup whose field is bound to a UNION goes on at every arm, where it ended at
 * the lookup, which keys no site at a UNION. Each UNION's rows are named by the body the search starts in (Frame): the
 * uses of every stored field the chain passed through, then the UNION's own (facts.ts UnionRows). Each field of a read
 * is visited once, so the walk is linear in the reads' fields, however the classes join them, where a chain followed
 * only the first field of each class it met, which in a class whose reads are bound to one another (a LATERAL's driver
 * and its correlated reads) ended at a read no rule can key and never reached the one that holds the key. No order of a
 * class's members changes what is reached: a UNION's column reached at two places stands at each apart from the fields
 * its chain passed (Standing `apart`), and its arms stop at those; each such field is one this walk visited, by its
 * read and its name, so its lookup and whatever its binding holds stand among this walk's own values, beside the arms
 * chosenAts and keyValues take at the column's first place. A read apart whole is the site the search keys, apart at
 * every place alike.
 */
const fieldAts = (reach: Reach, standing: Standing): ReadonlyArray<FieldAt> => {
	const visited = new Map(
		Array.from(
			standing.apart,
			([read, fields]) => [read, fields === "whole" ? fields : new Set(fields)] as const
		)
	)
	const sources: Array<FieldAt> = []
	const lookups: Array<FieldAt> = []
	const unions: Array<FieldAt> = []
	const visitStored = (
		body: ReadonlyArray<ReadFact>,
		frame: Frame,
		stored: StoredField,
		via: Via
	): void => {
		const lookup = storedRead(reach, body, stored)
		if (lookup === undefined || isApart(visited, lookup.read, stored.field)) {
			return
		}
		const passed = visited.get(lookup.read)
		if (passed === undefined) {
			visited.set(lookup.read, new Set([stored.field]))
		} else if (passed !== "whole") {
			passed.add(stored.field)
		}
		const learned = lookup.read.bound.find((b) => b.field === stored.field)?.by
		if (learned !== undefined) {
			visit(lookup.reads, { base: frame.base, uses: [...frame.uses, ...stored.uses] }, learned, {
				kind: "through",
				read: lookup.read,
				field: stored.field,
				up: via
			})
		}
		lookups.push({ kind: "lookup", lookup, field: stored.field })
	}
	const visit = (
		body: ReadonlyArray<ReadFact>,
		frame: Frame,
		one: FieldBinding["by"],
		via: Via
	): void => {
		switch (one.kind) {
			case "param":
			case "context":
			case "input":
			case "constant":
				sources.push({ kind: "source", source: one })
				return
			case "stored":
				visitStored(body, frame, one.at, via)
				return
			case "placed": {
				const from = reach.statement(one.statement)
				if (from !== undefined) {
					visitStored(
						from,
						{ base: JSON.stringify([standing.lane, one.statement]), uses: [] },
						one.at,
						via
					)
				}
				return
			}
			case "class":
				for (const m of one.members) {
					visit(body, frame, m, via)
				}
				return
			case "union": {
				let path = standing.apart
				for (let on = via; on.kind === "through"; on = on.up) {
					path = apartAlso(path, on.read, on.field)
				}
				unions.push({
					kind: "union",
					rows: JSON.stringify([frame.base, [...frame.uses, ...one.rows.uses], one.rows.union]),
					column: JSON.stringify(one.arms.map(bindingText)),
					arms: mapArms(one.arms, (arm) => ({
						reads: body,
						by: arm,
						apart: path,
						lane: standing.lane,
						frame
					}))
				})
				return
			}
			case "computed": {
				const generated = generatedKey(one)
				if (generated !== undefined) {
					sources.push({ kind: "source", source: generated })
				}
				return
			}
			case "own":
			case "proposed":
				return
		}
	}
	visit(standing.reads, standing.frame, standing.by, viaStart)
	return [...sources, ...lookups, ...unions]
}

/**
 * What a field holds (fieldAts) where every UNION a choice takes an arm of holds that arm's (Choice): a field with no
 * source that holds such a UNION's column holds what that arm's binding holds, in turn, each column of it once (UnionAt
 * `column`), at the first place fieldAts reached it, and beside it every lookup and UNION of its own, the arms' first of
 * each kind. Each holds the field's one value, the chosen UNION the arm's, so none is dropped for it: a field that held
 * that arm alone held nothing, a part both Clock and Budget are probed at, each at a row of the parts a learned
 * sitting's Clock or Budget holds (test/unit/write/union-part-keys). A later place of the same column reaches nothing
 * more (fieldAts); two columns of one UNION's rows are two places, each arm binding them apart.
 */
const chosenAts = (reach: Reach, standing: KeyStanding, choice: Choice): ReadonlyArray<FieldAt> => {
	if (standing === "unbound") {
		return []
	}
	const ats = fieldAts(reach, standing)
	if (ats.some((a) => a.kind === "source")) {
		return ats
	}
	const chosen = new Set<string>()
	const arms = ats.flatMap((a): ReadonlyArray<FieldAt> => {
		const arm = a.kind === "union" ? choice.get(a.rows) : undefined
		if (a.kind !== "union" || arm === undefined || chosen.has(placeOf(a))) {
			return []
		}
		chosen.add(placeOf(a))
		return chosenAts(reach, armAt(a, arm), choice)
	})
	const all = [...arms, ...ats.filter((a) => a.kind !== "union" || !choice.has(a.rows))]
	return [
		...all.filter((a) => a.kind === "source"),
		...all.filter((a) => a.kind === "lookup"),
		...all.filter((a) => a.kind === "union")
	]
}

/** A UNION's column at its rows (UnionAt `rows`, `column`), which chosenAts and keyValues take once. */
const placeOf = (u: UnionAt): string => JSON.stringify([u.rows, u.column])

/**
 * Whether a field a read binds takes one value for the call before its first snapshot (fieldAts): a parameter, a
 * context's field, a constant, or the field of a row a learned point lookup finds (lookupSite `learned`),
 * which is the call's before any write; never an input's field, one per row.
 */
const onceAt = (
	at: BorrowInstallation,
	reach: Reach,
	reads: ReadonlyArray<ReadFact>,
	by: FieldBinding["by"]
): boolean => {
	return fieldAts(reach, standingAt(reads, by, apartFromNone, "")).some((field) =>
		field.kind === "source"
			? field.source.kind !== "input"
			: field.kind === "lookup" && learnedAlone(lookupSite(at, reach, field.lookup, [field.field]))
	)
}

/**
 * A read as the borrow rules seal it before its unit's key is asked for (placementSeal), as they seal a read outside
 * every unit (seals.ts ReadSeal): its seal over the call's own values
 * (sealOf); and, where that leaves it unsealed, a point where it binds every field to one value for the call before
 * its first snapshot (onceAt), a learned lookup's field or a constant among them, and those fields hold a whole declared
 * key of an insert-only relation: its row there is an immutable fact, as at a key its parameters bind; else the row a
 * containment fixes where the fields of the row another read finds carry such a key (containedSeal).
 */
const factSeal = (
	at: BorrowInstallation,
	reach: Reach,
	view: SealView,
	read: ReadFact,
	reads: ReadonlyArray<ReadFact>
): ReadSeal => {
	const seal = sealOf(view, read)
	if (seal.kind !== "unsealed" || arbitrating(read.mode)) {
		return seal
	}
	const bound = read.bound
	const facts = at.relations.get(read.relation)
	const key =
		at.changed.has(read.relation) ||
		facts === undefined ||
		!bound.every((b) => onceAt(at, reach, reads, b.by))
			? undefined
			: keyIn(
					facts,
					bound.map((b) => b.field)
				)
	return key === undefined
		? (containedSeal(at, reach, view, read, reads) ?? seal)
		: { kind: "point", key }
}

/**
 * The seal of a read no arbitration makes, of a relation T, where the rows another read of its statement finds fix it
 * (seals.ts ReadSeal `contained`): that other read, F, of a relation A, is no arbitration, and no statement of the member
 * before its own writes A, so every row it finds is one another call committed; some declared containment of A's fields
 * in T's (RelationFacts `containments`) pairs, for each field of a whole declared key of insert-only T (fixedKey), the
 * field of F's row the read binds that field to (facts.ts ReadBinding `stored`, storedRead) with that very field of T.
 * The law held at that row's commit, its check finding T's row at the key before it, so the snapshot that holds F's row
 * holds T's there, the one row at the key, which never changes. One containment's pairs, since two containments each
 * fix a row of T, not one row holding both; and the field the containment carries a binding to, not another of T's.
 * Or, where T sits in a sealed unit, insert-only, that no role founds by direct SQL, the read binds each field of T
 * holding the unit's key to a column of F's row that proves the unit founded there (foundedKey): F's row committed only
 * after the unit's founding there did, and the founding inserted every row of the unit there in its one transaction,
 * which no later write changes or adds to, so the snapshot that holds F's row holds every row of T there, and so does
 * every later one: the read finds exactly them, in any mode, positive, negated or counted, whatever another call
 * writes, and no founding can commit between two of the call's reads there. A founding the call races is no such row's:
 * a read at a key the call's parameters bind, or a row its own earlier statement wrote, or a read at no key, proves
 * nothing founded, and is held or swept as before. None where no such read and containment or unit are. It reads every
 * row a binding names, where the borrow's key site keys by one of them (keyOf, take's foundedAt): a read whose site
 * keys it by a row that proves nothing, a Bookmarking contained only in its TestSession, is sealed here by the
 * TestSession row the same binding names.
 */
const containedSeal = (
	at: BorrowInstallation,
	reach: Reach,
	view: SealView,
	read: ReadFact,
	reads: ReadonlyArray<ReadFact>
): ReadSeal | undefined => {
	const rows = new Map<
		ReadFact,
		{ readonly row: SiteRead; readonly carried: Array<{ field: string; column: string }> }
	>()
	for (const b of read.bound) {
		for (const stored of storedFields(b.by)) {
			const row = storedRead(reach, reads, stored)
			if (row !== undefined) {
				rows
					.getOrInsertComputed(row.read, () => ({ row, carried: [] }))
					.carried.push({ field: b.field, column: stored.field })
			}
		}
	}
	for (const { row, carried } of rows.values()) {
		const before = reach.before(row.reads)
		if (
			row.read.mode === "arbiter" ||
			before === undefined ||
			before.some((s) => s.writes.some((w) => w.relation === row.read.relation))
		) {
			continue
		}
		for (const c of at.relations.get(row.read.relation)?.containments ?? []) {
			if (c.to !== read.relation) {
				continue
			}
			const key = fixedKey(
				view,
				read.relation,
				carried.flatMap(({ field, column }) =>
					c.pairs.some((p) => p.from === column && p.to === field) ? [field] : []
				)
			)
			if (key !== undefined) {
				return { kind: "contained", key }
			}
		}
		const founded = foundedKey(at, read.relation, row.read.relation, carried)
		if (founded !== undefined) {
			return { kind: "contained", key: founded }
		}
	}
	return undefined
}

/**
 * The fields of `relation` that hold the key of the sealed unit it sits in, where a committed row of `found` proves the
 * unit founded at the values a read binds them to (containedSeal): `carried` binds each of them to the column of that
 * row that holds, in some way the row proves a founding (foundings), the unit's key field it holds. None where
 * `relation` sits in no sealed unit, a role founds its unit by direct SQL, whose foundings no borrow serializes, so two
 * may each insert rows there, or a role updates or deletes `relation`, whose rows there may then change.
 */
const foundedKey = (
	at: BorrowInstallation,
	relation: string,
	found: string,
	carried: ReadonlyArray<{ readonly field: string; readonly column: string }>
): NonEmptyReadonlyArray<string> | undefined => {
	const place = at.units.get(relation)
	return place !== undefined &&
		at.sealed.has(place.unit) &&
		!at.foundedDirectly.has(place.unit) &&
		!at.changed.has(relation) &&
		foundings(at, found, place.unit).some((columns) =>
			place.fields.every((f) =>
				carried.some((c) => c.field === f.field && c.column === columns.get(f.key))
			)
		)
		? heldBy(place)
		: undefined
}

/**
 * Whether `site`, a site of `lock`, is a lookup (KeySite `learned` or `held`) whose rows prove `lock`'s sealed unit
 * founded at the key each holds, so no borrow of the unit shared there is needed, by a read or a law alike: one way the
 * looked-up relation proves the unit founded (foundings) holds each key field of the unit at the column of the row the
 * site keys it by (its `columns`, in the key's order). The call's borrow statement reads each such row at its first
 * snapshot, before any statement of its writes, so the row is another call's, committed, and the unit's founding
 * there committed before it, every row of the unit there at once, none of which changes after: the founding is no
 * call's to race, and every snapshot of the call holds the unit's rows there whole. None for a unit some role founds
 * by direct SQL, whose foundings no borrow serializes, or a relation of which some role updates or deletes, whose rows
 * there may change under a writer's exclusive borrow, nor for a key the call holds by its own values, a parameter's,
 * an input's or a context's, whose founding may yet commit while the call runs (the publisher's borrow of the package
 * an item it references sits in).
 */
const foundedAt = (at: BorrowInstallation, lock: BorrowLock, site: KeySite): boolean => {
	if (
		lock.kind !== "unit" ||
		!at.sealed.has(lock.unit) ||
		at.foundedDirectly.has(lock.unit) ||
		[...at.units].some(
			([relation, place]) => place.unit === lock.unit && at.changed.has(relation)
		) ||
		(site.kind !== "learned" && site.kind !== "held")
	) {
		return false
	}
	const unit = lock.unit
	const fields = [...at.units.values()].find((p) => p.unit === unit)?.fields ?? []
	return foundings(at, site.relation, unit).some(
		(columns) =>
			fields.length === site.columns.length &&
			fields.every((f, i) => columns.get(f.key) === site.columns[i])
	)
}

/**
 * Each way a committed row of `relation` proves the sealed unit `unit` founded, as the column of the row that holds each
 * key field of the unit there, by the key field: each declared containment of every fact of it in a relation that sits
 * in the unit (RelationFacts `containments`), at the column it pairs with the target's field holding each key field,
 * since the law held at the row's commit, its check finding the target's row, which the founding inserted, before it.
 * A lookup of a row of the unit itself binds the unit's key already, by values the call holds, so it proves nothing
 * more.
 */
const foundings = (
	at: BorrowInstallation,
	relation: string,
	unit: string
): ReadonlyArray<ReadonlyMap<string, string>> => {
	return (at.relations.get(relation)?.containments ?? []).flatMap((c) => {
		const target = at.units.get(c.to)
		return target?.unit === unit
			? [
					new Map(
						target.fields.flatMap((f) => {
							const from = c.pairs.find((p) => p.to === f.field)?.from
							return from === undefined ? [] : [[f.key, from] as const]
						})
					)
				]
			: []
	})
}

/**
 * The text that names the group a read reads under the borrow rules (seals.ts GroupOfRead): its relation and each
 * field it binds with what binds it (bindingText), a stored row's field by the group of the read that finds it
 * (storedRead) and the field, so two reads of one learned key, in one body or two, name one group, and reads of two keys
 * two.
 */
const factGroup =
	(reach: Reach) =>
	(read: ReadFact, reads: ReadonlyArray<ReadFact>): string =>
		groupText(reach, read, reads, new Set())

/** factGroup's text, each read of `seen` named again by its relation alone, which closes a cycle of stored bindings. */
const groupText = (
	reach: Reach,
	read: ReadFact,
	reads: ReadonlyArray<ReadFact>,
	seen: ReadonlySet<ReadFact>
): string => {
	if (seen.has(read)) {
		return `again ${read.relation}`
	}
	const within = new Set([...seen, read])
	const bound = read.bound.map(({ field, by }) => {
		const stored = storedFields(by)
		if (!isNonEmpty(stored)) {
			return `${field}=${bindingText(by)}`
		}
		return `${field}=${stored
			.map((at) => {
				const lookup = storedRead(reach, reads, at)
				return lookup === undefined
					? bindingText({ kind: "stored", at })
					: `${groupText(reach, lookup.read, lookup.reads, within)}.${at.field}`
			})
			.join(" = ")}`
	})
	return `${read.relation}(${bound.join(",")})`
}

/**
 * What a search holds of the sites of a lookup a key's values reach (SitesOf): the sites it decided, none where it
 * found none (`decided`), or none yet, the lookup still under way, its sites a later round's (`underWay`,
 * searchedSites), which no value of it stands for.
 */
type Sought =
	| { readonly kind: "decided"; readonly sites: ReadonlyArray<LookupSite> }
	| { readonly kind: "underWay" }

/**
 * The sites of a lookup a key's values reach (keyValues), at `columns`: lookupSite's, each decided, or, within a search,
 * the sites the search has decided and the lookups still under way (searchedSites).
 */
type SitesOf = (lookup: SiteRead, columns: NonEmptyReadonlyArray<string>) => Sought

/**
 * The values the call holds a field at (keyValues), none where it holds none, and the lookups still under way they met
 * (`waits`, Sought `underWay`), each of which, once decided, could add a value fewer held lookups stand under, or one
 * where there is none: none for a source, which no lookup's value betters, so the values are final where it is none.
 */
interface Keyed {
	readonly values: ReadonlyArray<Chosen>
	readonly waits: number
}

/**
 * What the call holds a field a lookup binds at, from the body the lookup stands in (`reads`), as the values one of
 * which each row holds there: a binding it holds before its first snapshot (KeySource), a stored row's field bound to
 * one included (fieldAts); or the column of the row another point lookup finds at each of its key sites (FoundKey), as
 * the search asking holds them (`sitesOf`: lookupSite's, or a search's own under way, searchedSites), under whatever
 * unit that lookup is held, the very unit the asking lookup is held under among them: the call takes every lock in one
 * borrow statement, and its guard reads each held lookup again once they are taken, refusing the call where the row it
 * finds moved (write/borrow/plan.ts guardedSites, core/errors.ts TransientReason `LookupMoved`); of several such, the
 * one read under the fewest held lookups (leastHeldOf); else, a field held by neither that a UNION holds (FieldAt
 * `union`), the values of the arm `choice` takes of it where it takes one (Choice), the rows the field is read at being
 * of that arm, the first such place that holds some; else, of the first UNION no choice takes whose every arm holds
 * some, each arm's, each with the choice of that arm, each row holding one arm's, every arm's lookups met (`sitesOf`)
 * though one before it holds none, so a search meets them all in one round (searchedSites): each column fieldAts
 * reached is tried, at its first place (UnionAt `column`), since each holds the field's one value and the first may
 * hold none where a later one does (a class of two UNIONs, or two columns of one UNION's rows). An arm's chain stands apart from the fields the chain to its UNION passed through (Standing
 * `apart`), which it walks no further, so the arms end. None for a constant, which keys no lock, or any other. Each
 * lookup under way it meets a wait (Keyed `waits`), none past a source.
 */
const keyValues = (reach: Reach, standing: Standing, choice: Choice, sitesOf: SitesOf): Keyed => {
	const found: Array<NonEmptyReadonlyArray<FoundKey>> = []
	const unions: Array<UnionAt> = []
	let waits = 0
	for (const field of fieldAts(reach, standing)) {
		switch (field.kind) {
			case "source":
				return { values: [{ value: field.source, choice }], waits: 0 }
			case "union":
				unions.push(field)
				break
			case "lookup": {
				const sought = sitesOf(field.lookup, [field.field])
				switch (sought.kind) {
					case "decided":
						if (isNonEmpty(sought.sites)) {
							found.push(
								mapNonEmpty(sought.sites, (site): FoundKey => ({
									kind: "found",
									site,
									column: field.field
								}))
							)
						}
						break
					case "underWay":
						waits += 1
						break
				}
				break
			}
		}
	}
	const least = leastHeldOf(found, (f) => f.site)
	if (least !== undefined) {
		return { values: mapNonEmpty(least, (value) => ({ value, choice })), waits }
	}
	const firsts = new Map<string, UnionAt>()
	for (const u of unions) {
		firsts.getOrInsert(placeOf(u), u)
	}
	const columns = [...firsts.values()]
	let met = waits
	for (const union of columns) {
		const arm = choice.get(union.rows)
		if (arm === undefined) {
			continue
		}
		const chosen = keyValues(reach, armAt(union, arm), choice, sitesOf)
		met += chosen.waits
		if (isNonEmpty(chosen.values)) {
			return { values: chosen.values, waits: met }
		}
	}
	for (const union of columns) {
		if (choice.has(union.rows)) {
			continue
		}
		const each = union.arms.map((arm, i) =>
			keyValues(reach, arm, new Map([...choice, [union.rows, i]]), sitesOf)
		)
		met = each.reduce((n, e) => n + e.waits, met)
		if (each.every((e) => isNonEmpty(e.values))) {
			return { values: each.flatMap((e) => e.values), waits: met }
		}
	}
	return { values: [], waits: met }
}

/** A value the call holds a field at (keyValues), and the choice of arms (Choice) of the rows it is read from. */
interface Chosen {
	readonly value: KeyValue
	readonly choice: Choice
}

/**
 * The one value the call holds a field a lookup binds at (keyValues), none where its rows hold several, `path`
 * apart (Apart), each lookup's sites lookupSite's: several alternatives, or the column of rows a lookup finds at several
 * keys (oneValue).
 */
const keyValue = (
	at: BorrowInstallation,
	reach: Reach,
	reads: ReadonlyArray<ReadFact>,
	by: FieldBinding["by"],
	path: Apart
): KeyValue | undefined => {
	const [one, ...more] = keyValues(
		reach,
		standingAt(reads, by, path, ""),
		new Map(),
		(lookup, columns) => ({
			kind: "decided",
			sites: lookupSite(at, reach, lookup, columns)
		})
	).values
	return isNonEmpty(more) || one === undefined || !oneValue(one.value) ? undefined : one.value
}

/** Whether a value the call holds is one: a source, a generated field's over sources, or the column of the rows a
 * lookup finds at one key of such. */
const oneValue = (value: KeyValue): boolean =>
	value.kind !== "found" ||
	(value.site.keys.length === 1 && value.site.keys[0].every((k) => oneValue(k.source)))

/**
 * Of the alternatives of one value, each the sites every one of which it needs (keyValues, lookupSite), the one read
 * under the fewest held lookups at its most held site (heldWithin), the first of those: every field of
 * one class holds the class's one value, so any of its sites finds it, and the one the fewest borrows stand under
 * keys it with no lock it need not take. A site found through another of the same value (metis's read-aloud stamp:
 * ReadAloudNeed's person, found at the person the session's ClerkAccount holds, beside that ClerkAccount itself) needs
 * every borrow the other does and its own, so it is never chosen over it. None where there is none.
 */
const leastHeldOf = <T>(
	alternatives: ReadonlyArray<NonEmptyReadonlyArray<T>>,
	site: (t: T) => KeySite
): NonEmptyReadonlyArray<T> | undefined =>
	alternatives.reduce<NonEmptyReadonlyArray<T> | undefined>((best, each) => {
		const held = (all: NonEmptyReadonlyArray<T>): number =>
			maxOf(
				all.map((t) => heldWithin(site(t)).length),
				0
			)
		return best === undefined || held(each) < held(best) ? each : best
	}, undefined)

/** A read of a stored relation, and the reads of the body it stands in. */
interface SiteRead {
	readonly read: ReadFact
	readonly reads: ReadonlyArray<ReadFact>
}

/**
 * A placed read as a SiteRead (siteOf), with its place among its body's reads (`index`, facts.ts ReadAt `read`),
 * which a stored binding of the row it finds names (writtenRow). A SiteRead writtenRow builds stands at no place of
 * its own.
 */
interface PlacedSite extends SiteRead {
	readonly index: number
}

/**
 * The binding a read's field holds where the read binds none of its own: what the row another read of its relation
 * finds holds there, where the read binds each field of a whole declared key to that row's same field (a stored binding
 * at it, facts.ts ReadBinding `stored`). The key holds at most one row at those values, the very row that read finds,
 * so the read finds that row, and each of its fields holds what that row holds: the binding that read states of the
 * field, each stored row it names reached from the read's own body (rebased), or else that row's field itself. None
 * where no key is so bound.
 */
const sameRowBinding = (
	at: BorrowInstallation,
	reach: Reach,
	site: SiteRead,
	field: string
): FieldBinding["by"] | undefined => {
	const bound = site.read.bound
	const storedAt = (key: string): ReadonlyArray<StoredField> => {
		const by = bound.find((b) => b.field === key)?.by
		return by === undefined ? [] : storedFields(by).filter((s) => s.field === key)
	}
	for (const key of at.relations.get(site.read.relation)?.keys ?? []) {
		const [first, ...rest] = key
		if (first === undefined) {
			continue
		}
		for (const candidate of storedAt(first)) {
			const same = (s: StoredField): boolean =>
				s.read === candidate.read &&
				s.uses.length === candidate.uses.length &&
				s.uses.every((u, i) => u === candidate.uses[i])
			const row = storedRead(reach, site.reads, candidate)
			if (
				row !== undefined &&
				row.read !== site.read &&
				row.read.relation === site.read.relation &&
				rest.every((k) => storedAt(k).some(same))
			) {
				const held = fieldBinding(at, row.read, field)
				return (
					(held === undefined ? undefined : rebased(held, candidate.uses)) ?? {
						kind: "stored",
						at: { uses: candidate.uses, read: candidate.read, field }
					}
				)
			}
		}
	}
	return undefined
}

/**
 * A binding a read of the body the query CTE uses `uses` reach states, as the body they are reached from states it:
 * each stored row's field it names reached through `uses` first, and a UNION's rows (facts.ts UnionRows) and each of
 * its arms so; a value the call holds, and a field of a statement's row (`placed`), as it is. None for an own column, a
 * proposed one or a computed value, which name their body's own sources, or a UNION one of whose arms names one.
 */
const rebased = (
	by: FieldBinding["by"],
	uses: ReadonlyArray<number>
): FieldBinding["by"] | undefined => {
	switch (by.kind) {
		case "param":
		case "context":
		case "input":
		case "constant":
		case "placed":
			return by
		case "stored":
			return { kind: "stored", at: { ...by.at, uses: [...uses, ...by.at.uses] } }
		case "class": {
			const members = by.members.flatMap((m) => {
				const one = rebased(m, uses)
				return one?.kind === "stored" || one?.kind === "placed" || one?.kind === "union"
					? [one]
					: []
			})
			const all = members.length === by.members.length ? armsOf(members) : undefined
			return all === undefined ? undefined : { kind: "class", members: all }
		}
		case "union": {
			const arms = by.arms.flatMap((arm) => {
				const one = rebased(arm, uses)
				return one === undefined ? [] : [one]
			})
			const all = arms.length === by.arms.length ? armsOf(arms) : undefined
			return all === undefined
				? undefined
				: {
						kind: "union",
						rows: { uses: [...uses, ...by.rows.uses], union: by.rows.union },
						arms: all
					}
		}
		case "own":
		case "proposed":
		case "computed":
			return undefined
	}
}

/** A placed read as a PlacedSite: its fact, its body's reads, and its place among them. */
const siteOf = (member: MemberFacts, p: PlacedRead): PlacedSite => {
	const s = member.statements[p.statement]
	const body = s === undefined ? undefined : bodyAt(s, p.at.cte)
	if (body === undefined) {
		defect("a placed read stands in a body of its member's statement")
	}
	return { read: p.read, reads: body.reads, index: p.at.read }
}

/**
 * The unit key a read binds at its relation's place in a unit (KeySite): each key field bound to a binding the call
 * holds (`bound`); or each bound to the field of the row one other read finds (storedRead) at a whole declared key it
 * binds to such bindings alone, a point lookup, `learned` where that row is an immutable fact or of a relation no role
 * writes, `held` where it is a unit's row the lookup binds the unit's whole key of, which the call so borrows, of
 * several such the one read under the fewest held lookups (leastHeldOf); else the key fields it leaves. A lookup read
 * under the very unit it keys, its own or one its key is found by (heldWithin), is a site as any other is: the call
 * takes that unit at both keys in its one borrow statement, and its guard reads the lookup again once every lock is
 * taken (write/borrow/plan.ts guardedSites), so the row it keys by is one the call holds, or the call is refused as
 * transient (core/errors.ts TransientReason `LookupMoved`) and runs again. A field bound to a UNION's column (facts.ts
 * ReadBinding `union`), its own or the one a chain of stored bindings reaches (fieldAts, FieldAt `union`), is bound at
 * each of its arms' keys, every choice of an arm of each UNION its fields are at one key the read's rows may lie at,
 * the fields at one UNION's rows holding one arm's together (Choice), so the read binds its key where every choice
 * does, at each choice's sites (keyAt).
 */
const keyOf = (at: BorrowInstallation, reach: Reach, site: SiteRead, place: KeyPlace): KeyBinding =>
	keyFrom(at, reach, site, place, "itself")

/**
 * The unit key a read binds at `place` (keyOf), where its bindings bind none the ones determinedSites finds from the
 * read's relation: through a point lookup of the relation itself or a chain of its containments (`itself`), or through
 * such a chain alone (`contained`), as a write's probe of the relation it writes keys the rows its insert proposes
 * (memberBorrows looksUpWritten).
 */
const keyFrom = (
	at: BorrowInstallation,
	reach: Reach,
	site: SiteRead,
	place: KeyPlace,
	from: "itself" | "contained"
): KeyBinding => {
	const key = choicesKey(at, reach, site, place)
	if (key.kind === "site") {
		return key
	}
	const determined = determinedSites(at, reach, site, place, from)
	return determined.kind === "site"
		? determined
		: { kind: "missing", fields: key.fields, binds: determined.binds, why: determined.why }
}

/** The unit key a read binds at its place through its bindings alone, every choice of a UNION's arm (keyOf, keyAt). */
const choicesKey = (
	at: BorrowInstallation,
	reach: Reach,
	site: SiteRead,
	place: KeyPlace
): ChoiceKey =>
	keyAt(
		at,
		reach,
		place,
		mapNonEmpty(place.fields, (f) => {
			const by = fieldBinding(at, site.read, f.field) ?? sameRowBinding(at, reach, site, f.field)
			return by === undefined
				? "unbound"
				: standingAt(site.reads, by, apartFrom(site.read), f.field)
		})
	)

/** A UNION's rows' text (facts.ts UnionRows): two bindings at one UNION's rows share it, every row one arm's. */
const rowsText = (rows: UnionRows): string => JSON.stringify([rows.uses, rows.union])

/** The arm each UNION's rows a condition takes (by rowsText): every binding at those rows holds that arm's. */
type Picked = ReadonlyMap<string, number>

/**
 * Each UNION a binding holds, at any depth, in its order (itself, then its arms', a generation's inputs', a class's
 * members'), into `into`: every place a UNION's rows are bound at.
 */
const unionsIn = (by: FieldBinding["by"], into: Array<UnionBinding>): void => {
	switch (by.kind) {
		case "union":
			into.push(by)
			for (const arm of by.arms) {
				unionsIn(arm, into)
			}
			return
		case "computed":
			for (const i of by.inputs) {
				unionsIn(i.by, into)
			}
			return
		case "class":
			for (const m of by.members) {
				unionsIn(m, into)
			}
			return
		case "param":
		case "context":
		case "input":
		case "constant":
		case "own":
		case "proposed":
		case "stored":
		case "placed":
			return
	}
}

/**
 * The values a binding holds at every choice of an arm of each UNION it holds that a condition (`picked`) leaves open,
 * each once by its text, and whether some such choice holds none (`absent`), taken arm by arm and member by member,
 * never choice by choice: a UNION holds what each arm does, none where an arm may; a class holds what each member does,
 * every member being equal to it in every row, none only where every member may hold none; a generation holds its
 * generation over each input's values, none where an input may hold none. Each value is one the binding holds in some
 * row, so a key at it is sound; an absence is claimed wherever one may occur, so a key the fields held at every choice
 * determine is held at every row. The values are taken only when asked (a determined key's fields), since a
 * generation's are the product of its inputs'.
 */
interface Held<V> {
	readonly absent: boolean
	readonly values: () => ReadonlyArray<V>
}

/** The value a binding with no UNION holds, by the reader `exact` (keyValue, or heldValue for a generation's input). */
type Exact<V> = (by: FieldBinding["by"]) => V | undefined

/** Held values from `values`, each once by `text`, taken when asked and then kept. */
const heldOnce = <V>(
	absent: boolean,
	values: () => ReadonlyArray<V>,
	text: (v: V) => string
): Held<V> => {
	let taken: ReadonlyArray<V> | undefined
	return {
		absent,
		values: () => {
			if (taken === undefined) {
				const once = new Map<string, V>()
				for (const v of values()) {
					once.getOrInsert(text(v), v)
				}
				taken = [...once.values()]
			}
			return taken
		}
	}
}

/**
 * What `by` holds under `picked` (Held): a binding that holds no UNION, the one value `exact` reads of it, as today's
 * one choice holds; a UNION `picked` takes an arm of, that arm's; one it leaves open, each arm's; a class holding a
 * UNION, each member's; a generation holding one, its generation over its inputs' held values (heldValue).
 */
const heldUnder = <V>(
	by: FieldBinding["by"],
	picked: Picked,
	exact: Exact<V>,
	text: (v: V) => string,
	holdsUnion: (by: FieldBinding["by"]) => boolean,
	generation: (
		by: Extract<FieldBinding["by"], { readonly kind: "computed" }>,
		picked: Picked
	) => Held<V>
): Held<V> => {
	if (!holdsUnion(by)) {
		const one = exact(by)
		return { absent: one === undefined, values: () => (one === undefined ? [] : [one]) }
	}
	const at = (each: FieldBinding["by"]): Held<V> =>
		heldUnder(each, picked, exact, text, holdsUnion, generation)
	switch (by.kind) {
		case "union": {
			const arm = picked.get(rowsText(by.rows))
			if (arm !== undefined) {
				return at(defined(by.arms[arm], "an arm of a UNION its every binding at its rows holds"))
			}
			const arms = by.arms.map(at)
			return heldOnce(
				arms.some((h) => h.absent),
				() => arms.flatMap((h) => h.values()),
				text
			)
		}
		case "class": {
			const members = by.members.map(at)
			return heldOnce(
				members.every((h) => h.absent),
				() => members.flatMap((h) => h.values()),
				text
			)
		}
		case "computed":
			return generation(by, picked)
		case "param":
		case "context":
		case "input":
		case "constant":
		case "own":
		case "proposed":
		case "stored":
		case "placed":
			return defect("a binding holding a UNION is a UNION, a class or a generation")
	}
}

/**
 * The key a chain of declared keys and containments determines from the fields a read binds to values the call holds
 * (determinedKey): the relation it ends at, each of that relation's key columns with the read's field carried to it,
 * and the unit's key columns there.
 */
interface DeterminedKey {
	readonly relation: string
	readonly fields: NonEmptyReadonlyArray<{ readonly column: string; readonly field: string }>
	readonly columns: NonEmptyReadonlyArray<string>
}

/** The sites a read's rows lie at where its bindings bind its unit's key through none (determinedSites), or the
 * fields it binds at every choice, which determine no key (`missing`). */
type DeterminedSites =
	| { readonly kind: "site"; readonly sites: NonEmptyReadonlyArray<KeySite> }
	| { readonly kind: "missing"; readonly binds: ReadonlyArray<string>; readonly why: KeyMissing }

/**
 * The unit key a read's rows hold where its bindings bind none at `place` (keyFrom), keyed by a condition on the arms
 * of the UNIONs its bindings share, never by a choice of every UNION: a condition's fields held at every choice it
 * leaves open (Held, each field arm by arm and member by member) determine a key (determinedKey), which every row the
 * condition holds lies at, at its fields' values, so the read takes that key at the product of those values. The
 * conditions are a tree: none first; else, rooted at each UNION whose rows two places of the read's bindings hold (a
 * row is one arm's at both, so only such a UNION ties two fields' values together), in its order, each arm, and under
 * an arm whose held fields determine no key, each arm of the first such UNION within that arm's own binding, so every
 * row lies under exactly one leaf; the read is keyed by the first tree whose every leaf determines a key, and missing,
 * at the fields held at every choice, where none does. determinedKey is monotone in the fields held (a superset
 * determines a key wherever a set does), so a leaf's held fields, a subset of every row's under it, decide for all of
 * them.
 *
 * The bound: a tree splits a UNION only within the arm it was split under, so its nodes are at most the UNIONs' places
 * times their arms, and the trees at most the shared UNIONs; each node reads each binding once (heldUnder, each binding
 * without a UNION read once by keyValue and kept) and runs determinedKey once a set of fields (kept): work in the
 * read's shared UNIONs times their places and arms times its bindings' size, never a product over the fields or the
 * UNIONs. Exactness has no such bound: whether some choice of every UNION's arm leaves the held fields without a key
 * is NP-hard (3-SAT: a UNION per variable, a field held at each of its arms, a key through a containment per clause
 * whose columns the clause's negated literals' fields feed), so a read that keys only through two UNIONs chosen
 * together, neither within the other's arm, is refused, naming both (core/certificate.ts KeyMissing `correlated`; a
 * refusal is `unbound` only where some row's held fields determine no key), and a key at a member or an arm's value the exact choice would
 * not take is taken beside it (a lock no row needs, never a row unlocked).
 */
const determinedSites = (
	at: BorrowInstallation,
	reach: Reach,
	site: SiteRead,
	place: KeyPlace,
	from: "itself" | "contained"
): DeterminedSites => {
	const places: Array<UnionBinding> = []
	for (const b of site.read.bound) {
		unionsIn(b.by, places)
	}
	const counts = new Map<string, number>()
	for (const u of places) {
		counts.set(rowsText(u.rows), (counts.get(rowsText(u.rows)) ?? 0) + 1)
	}
	const shared = new Map<string, UnionBinding>()
	for (const u of places) {
		if ((counts.get(rowsText(u.rows)) ?? 0) > 1) {
			shared.getOrInsert(rowsText(u.rows), u)
		}
	}
	const unionsOf = new Map<FieldBinding["by"], boolean>()
	const holdsUnion = (by: FieldBinding["by"]): boolean =>
		unionsOf.getOrInsertComputed(by, () => {
			const inside: Array<UnionBinding> = []
			unionsIn(by, inside)
			return isNonEmpty(inside)
		})
	const keyed = new Map<FieldBinding["by"], KeyValue | undefined>()
	const exactKey: Exact<KeyValue> = (by) =>
		keyed.getOrInsertComputed(by, () => keyValue(at, reach, site.reads, by, apartFrom(site.read)))
	const sourceText = (v: KeySource | GeneratedKey): string => keyValueText(v)
	const generation = (
		by: Extract<FieldBinding["by"], { readonly kind: "computed" }>,
		picked: Picked
	): Held<GeneratedKey> => {
		const inputs = by.inputs.map((i) => ({
			field: i.field,
			held: heldUnder(i.by, picked, heldValue, sourceText, holdsUnion, generation)
		}))
		return heldOnce(
			inputs.some((i) => i.held.absent),
			() =>
				inputs
					.reduce<ReadonlyArray<ReadonlyArray<GeneratedInput>>>(
						(partial, i) =>
							partial.flatMap((tuple) =>
								i.held.values().map((value) => [...tuple, { field: i.field, value }])
							),
						[[]]
					)
					.flatMap((tuple): ReadonlyArray<GeneratedKey> => {
						const [first, ...rest] = tuple
						return first === undefined
							? []
							: [
									{
										kind: "generated",
										relation: by.relation,
										field: by.field,
										inputs: [first, ...rest]
									}
								]
					}),
			keyValueText
		)
	}
	const keys = new Map<string, DeterminedKey | undefined>()
	const heldFieldsAt = (picked: Picked) =>
		site.read.bound.flatMap((b) => {
			const held = heldUnder<KeyValue>(b.by, picked, exactKey, keyValueText, holdsUnion, generation)
			return held.absent ? [] : [{ field: b.field, held }]
		})
	const leaf = (picked: Picked): ReadonlyArray<KeySite> | undefined => {
		const held = heldFieldsAt(picked)
		const names = held.map((f) => f.field)
		const key = keys.getOrInsertComputed(JSON.stringify(names), () =>
			determinedKey(at, site.read.relation, names, place, from)
		)
		if (key === undefined) {
			return undefined
		}
		const tuples = key.fields.reduce<ReadonlyArray<ReadonlyArray<KeyField>>>(
			(partial, k) => {
				const values = defined(
					held.find((f) => f.field === k.field),
					"a determined key's field among the fields held"
				).held.values()
				return partial.flatMap((tuple) =>
					values.map((source) => [...tuple, { field: k.column, source }])
				)
			},
			[[]]
		)
		return tuples.flatMap((tuple): ReadonlyArray<KeySite> =>
			isNonEmpty(tuple)
				? [{ kind: "learned", relation: key.relation, keys: [tuple], columns: key.columns }]
				: []
		)
	}
	/** The first shared UNION within the arm `picked` takes of the UNION at `last`, at any of that UNION's places. */
	const within = (picked: Picked, last: string): UnionBinding | undefined => {
		const arm = picked.get(last)
		const inArm = (by: FieldBinding["by"], inside: boolean): UnionBinding | undefined => {
			switch (by.kind) {
				case "union": {
					const rows = rowsText(by.rows)
					if (inside && rows !== last && shared.has(rows) && !picked.has(rows)) {
						return by
					}
					const taken = picked.get(rows)
					return taken === undefined
						? inside
							? by.arms.map((each) => inArm(each, true)).find((u) => u !== undefined)
							: by.arms.map((each) => inArm(each, false)).find((u) => u !== undefined)
						: inArm(
								defined(by.arms[taken], "an arm of a UNION its every binding at its rows holds"),
								inside || rows === last
							)
				}
				case "computed":
					return by.inputs.map((i) => inArm(i.by, inside)).find((u) => u !== undefined)
				case "class":
					return by.members.map((m) => inArm(m, inside)).find((u) => u !== undefined)
				case "param":
				case "context":
				case "input":
				case "constant":
				case "own":
				case "proposed":
				case "stored":
				case "placed":
					return undefined
			}
		}
		return arm === undefined
			? undefined
			: site.read.bound.map((b) => inArm(b.by, false)).find((u) => u !== undefined)
	}
	/**
	 * The first shared UNION a failed leaf leaves open that its rows can reach (through the arms it takes): one beside
	 * the tree's, which only a choice of both together could key; none where every UNION it reaches is chosen or the
	 * read's alone, so the leaf's held fields are a row's own and its key is missing in that row.
	 */
	const outside = (picked: Picked): UnionBinding | undefined => {
		const open = (by: FieldBinding["by"]): UnionBinding | undefined => {
			switch (by.kind) {
				case "union": {
					const rows = rowsText(by.rows)
					const taken = picked.get(rows)
					if (taken !== undefined) {
						return open(
							defined(by.arms[taken], "an arm of a UNION its every binding at its rows holds")
						)
					}
					return shared.has(rows) ? by : by.arms.map(open).find((u) => u !== undefined)
				}
				case "computed":
					return by.inputs.map((i) => open(i.by)).find((u) => u !== undefined)
				case "class":
					return by.members.map(open).find((u) => u !== undefined)
				case "param":
				case "context":
				case "input":
				case "constant":
				case "own":
				case "proposed":
				case "stored":
				case "placed":
					return undefined
			}
		}
		return site.read.bound.map((b) => open(b.by)).find((u) => u !== undefined)
	}
	/** The fields whose bindings hold `union`'s rows, in field order. */
	const fieldsHolding = (union: UnionBinding): NonEmptyReadonlyArray<string> => {
		const rows = rowsText(union.rows)
		const holding = site.read.bound.flatMap((b) => {
			const inside: Array<UnionBinding> = []
			unionsIn(b.by, inside)
			return inside.some((u) => rowsText(u.rows) === rows) ? [b.field] : []
		})
		const [one, ...more] = holding
		return one === undefined
			? defect("a shared UNION is held by a field's binding")
			: [one, ...more]
	}
	const tree = (union: UnionBinding, picked: Picked): TreeKeyed => {
		const rows = rowsText(union.rows)
		const each: Array<KeySite> = []
		for (const [arm] of union.arms.entries()) {
			const under = new Map([...picked, [rows, arm]])
			const keyedHere = leaf(under)
			if (keyedHere !== undefined) {
				appendAll(each, keyedHere)
				continue
			}
			const next = within(under, rows)
			const below: TreeKeyed =
				next === undefined ? { kind: "failed", at: under } : tree(next, under)
			if (below.kind === "failed") {
				return below
			}
			appendAll(each, below.sites)
		}
		return { kind: "keyed", sites: each }
	}
	const sitesOf = (all: ReadonlyArray<KeySite>): DeterminedSites => {
		const once = new Map<string, KeySite>()
		for (const one of all) {
			once.getOrInsert(siteText(one), one)
		}
		const [first, ...rest] = once.values()
		return first === undefined
			? defect("a determined key holds a site at its fields' values")
			: { kind: "site", sites: [first, ...rest] }
	}
	const none = leaf(new Map())
	if (none !== undefined) {
		return sitesOf(none)
	}
	const binds = heldFieldsAt(new Map())
		.map((f) => f.field)
		.toSorted(compareStrings)
	const [root, ...roots] = shared.values()
	if (root === undefined) {
		return { kind: "missing", binds, why: unbound }
	}
	const first = tree(root, new Map())
	if (first.kind === "keyed") {
		return sitesOf(first.sites)
	}
	for (const other of roots) {
		const rooted = tree(other, new Map())
		if (rooted.kind === "keyed") {
			return sitesOf(rooted.sites)
		}
	}
	const beside = outside(first.at)
	const possible = site.read.bound.flatMap((b) =>
		isNonEmpty(
			heldUnder<KeyValue>(b.by, first.at, exactKey, keyValueText, holdsUnion, generation).values()
		)
			? [b.field]
			: []
	)
	const anyKey = keys.getOrInsertComputed(JSON.stringify(possible), () =>
		determinedKey(at, site.read.relation, possible, place, from)
	)
	return {
		kind: "missing",
		binds,
		why:
			beside === undefined || anyKey === undefined
				? unbound
				: { kind: "correlated", unions: [fieldsHolding(root), fieldsHolding(beside)] }
	}
}

/** A condition tree's outcome (determinedSites): the sites of its every leaf, or the first leaf whose held fields
 * determine no key and within whose last arm no shared UNION lies (`failed`). */
type TreeKeyed =
	| { readonly kind: "keyed"; readonly sites: ReadonlyArray<KeySite> }
	| { readonly kind: "failed"; readonly at: Picked }

/**
 * The unit key a read's rows hold where its bindings bind none, as the fields it binds to values the call holds
 * (`heldFields`, in field order) determine it through declared keys and containments (a functional dependency), which
 * fields alone decide, whatever values they hold: of `relation` itself, where `from` is `itself`, or of another
 * relation a chain of its declared containments reaches (facts.ts RelationFacts `containments`, a foreign key's or a
 * law's alike), each through the fields the one before it carries, one insert-only (no role updates or deletes it),
 * whose whole declared key the held fields are carried onto, and which holds every
 * one of the unit's key fields at a field the chain carries it to. Every committed row's contained fields are one of
 * the target's rows', so each row the read finds holds, through the chain, a row of that relation at the key its bound
 * fields carry, the one row there, which no call changes once committed: its fields are the unit's key of every such
 * row. So the read's rows lie at the key a point lookup of that relation finds (`learned`, core/certificate.ts
 * KeySite; determinedSites, at each choice's values), whatever else the read binds them by: metis's sitting facts, each contained in Assignment(child, number),
 * read at `number` alone are Learner's rows at the child Assignment's key(number) holds. A containment that selects its
 * contained side reads some facts alone and carries nothing. None where no chain reaches such a relation.
 */
const determinedKey = (
	at: BorrowInstallation,
	relation: string,
	heldFields: ReadonlyArray<string>,
	place: KeyPlace,
	from: "itself" | "contained"
): DeterminedKey | undefined => {
	const start = new Map<string, string>(
		[...place.fields.map((f) => f.field), ...heldFields].map((f) => [f, f])
	)
	const view = sealView(at)
	const seen = new Set<string>()
	let level: ReadonlyArray<{
		readonly relation: string
		readonly carried: ReadonlyMap<string, string>
	}> = [{ relation, carried: start }]
	while (isNonEmpty(level)) {
		const next: Array<{
			readonly relation: string
			readonly carried: ReadonlyMap<string, string>
		}> = []
		for (const one of level) {
			const state = JSON.stringify([
				one.relation,
				[...one.carried].toSorted(([a], [b]) => compareStrings(a, b))
			])
			if (seen.has(state)) {
				continue
			}
			seen.add(state)
			const facts = at.relations.get(one.relation)
			if (facts === undefined) {
				continue
			}
			const columns = mapNonEmpty(place.fields, (f) => one.carried.get(f.field))
			const held = heldFields.flatMap((field) => {
				const column = one.carried.get(field)
				return column === undefined ? [] : [{ column, field }]
			})
			const key = fixedKey(
				view,
				one.relation,
				held.map((h) => h.column)
			)
			const unitColumns = columns.flatMap((c) => (c === undefined ? [] : [c]))
			if (
				key !== undefined &&
				(from === "itself" || one.relation !== relation) &&
				unitColumns.length === columns.length &&
				isNonEmpty(unitColumns)
			) {
				const fields = key.flatMap((k) => held.filter((h) => h.column === k).slice(0, 1))
				if (isNonEmpty(fields)) {
					return { relation: one.relation, fields, columns: unitColumns }
				}
			}
			for (const c of facts.containments) {
				const carried = containedColumns(c, one.carried)
				if (place.fields.every((f) => carried.has(f.field))) {
					next.push({ relation: c.to, carried })
				}
			}
		}
		level = next
	}
	return undefined
}

/**
 * The unit key a read binds at its place where each of the place's fields is bound as `bys` stand, in field order
 * (keyOf), as the key at a choice of an arm of some UNIONs, each holding that arm's (chosenAts), keys it from none,
 * each choice keyed once: every field a source, a bound site; else, at the first UNION an arm of which binds some field
 * a source (bindsSource), the key at each such arm, every field at that UNION's rows (UnionAt `rows`) holding the same
 * arm's binding, so a key is never one arm's field beside another's, and the key at all its other arms at once, the
 * UNION spent at them (Spent); else, at the first UNION an arm of which binds none, of those the arm the choice was
 * last split at reaches (`level`), the key at each of its arms, a spent one's those it was spent at, an unspent one's
 * every arm, those that bind a key too, since the key at a choice keys the rows at every arm of a UNION it has not
 * spent; else a lookup every field finds a column of; else the key the first split missed, or the key at each arm of
 * the first UNION. The read binds its key where every arm does, at all their sites: the key at a choice keys every row
 * the choice holds that is at an arm each spent UNION was spent at, a row at an arm that binds a key keyed at that arm
 * and one at another at the arms it was spent at, so every row is keyed. Each arm's chain stands apart from the reads
 * the chain to its UNION passed through, so each UNION is chosen at once on any path and the choices end. The arms
 * that bind no key are keyed together, and an arm a UNION is split at for its arms that bind none splits only the
 * UNIONs it reaches, so the arms of a later UNION are not split under such an arm a lookup keys, though one of them
 * finds a lookup under fewer held lookups (leastHeldOf), and the rows are keyed all the same. A key at every choice of
 * every UNION's arm was the product of them all, and a put through UNIONs of a relation whose unit counts the rows of
 * the one before never compiled. No bound on the choices a keying keys is proven: at sibling UNIONs nested in an arm of
 * another they are at most the product over the site's fields of one more than the arms of every UNION each reaches,
 * which splitting every UNION under such an arm passes (test/unit/analysis/isolation/arm-keys), but a keying that
 * misses keys a UNION's arms again under each level a choice meets it at. A UNION a lookup's field is bound to holds
 * that lookup's value, so its arms' sites key the rows with no read of the lookup, which a lookup at each arm would
 * make.
 */
const keyAt = (
	at: BorrowInstallation,
	reach: Reach,
	place: KeyPlace,
	bys: NonEmptyReadonlyArray<KeyStanding>
): ChoiceKey => {
	const keyed = new Map<string, ChoiceKey>()
	const keyUnder = (choice: Choice, spent: Spent, level: Level): ChoiceKey => {
		const text = JSON.stringify([
			[...choice].toSorted(([a], [b]) => compareStrings(a, b)),
			[...spent].toSorted(([a], [b]) => compareStrings(a, b)),
			level === "every" ? null : [...level].toSorted(compareStrings)
		])
		return keyed.getOrInsertComputed(text, () => {
			const fields = mapNonEmpty(place.fields, (f, i) => {
				const ats = chosenAts(reach, bys[i] ?? "unbound", choice)
				const source = ats.find((a) => a.kind === "source")
				return { ...f, ats, at: source ?? ats.find((a) => a.kind === "lookup") }
			})
			const bare = fields.flatMap((f) => (isNonEmpty(f.ats) ? [] : [f.field]))
			if (isNonEmpty(bare)) {
				return { kind: "missing", fields: bare }
			}
			const sources = fields.flatMap((f): ReadonlyArray<KeyField> =>
				f.at?.kind === "source" ? [{ field: f.key, source: f.at.source }] : []
			)
			if (isNonEmpty(sources) && sources.length === fields.length) {
				return { kind: "site", sites: [{ kind: "bound", keys: [sources] }] }
			}
			const unions = fields.flatMap((f) =>
				f.at?.kind === "source" ? [] : f.ats.flatMap((a) => (a.kind === "union" ? [a] : []))
			)
			const binds = (rows: string, arm: number): boolean =>
				unions.some(
					(u) =>
						u.rows === rows &&
						arm < u.arms.length &&
						bindsSource(reach, armAt(u, arm), choice, spent)
				)
			const union = unions.find(
				(u) => !spent.has(u.rows) && u.arms.some((_, arm) => binds(u.rows, arm))
			)
			const rest = union?.arms.flatMap((_, i) => (binds(union.rows, i) ? [] : [i])) ?? []
			const bound =
				union === undefined
					? undefined
					: everyKey(
							union.arms.flatMap((_, i) =>
								binds(union.rows, i)
									? [() => keyUnder(new Map([...choice, [union.rows, i]]), spent, level)]
									: i === rest[0]
										? [() => keyUnder(choice, new Map([...spent, [union.rows, rest]]), level)]
										: []
							)
						)
			if (bound?.kind === "site") {
				return bound
			}
			const residual = unions.find(
				(u) => (level === "every" || level.has(u.rows)) && u.arms.some((_, i) => !binds(u.rows, i))
			)
			const residuals =
				residual === undefined
					? undefined
					: everyKey(
							(spent.get(residual.rows) ?? residual.arms.map((_, i) => i)).map((i) => {
								const chosen = new Map([...choice, [residual.rows, i]])
								const nested = new Set(
									unions.flatMap((u) =>
										u.rows === residual.rows && i < u.arms.length
											? chosenAts(reach, armAt(u, i), chosen).flatMap((a) =>
													a.kind === "union" ? [a.rows] : []
												)
											: []
									)
								)
								return () => keyUnder(chosen, spent, nested)
							})
						)
			if (residuals?.kind === "site") {
				return residuals
			}
			const [first, ...others] = fields
			const learned = leastHeldOf(
				first.ats.flatMap((one): ReadonlyArray<NonEmptyReadonlyArray<LookupSite>> => {
					if (one.kind !== "lookup") {
						return []
					}
					const found = others.flatMap((f) => {
						const o = f.ats.find((a) => a.kind === "lookup" && a.lookup.read === one.lookup.read)
						return o?.kind === "lookup" ? [o.field] : []
					})
					const sites =
						found.length === others.length
							? lookupSite(at, reach, one.lookup, [one.field, ...found])
							: []
					return isNonEmpty(sites) ? [sites] : []
				}),
				(l) => l
			)
			if (learned !== undefined) {
				return { kind: "site", sites: learned }
			}
			const [any] = unions
			const each =
				bound ??
				(any === undefined
					? undefined
					: everyKey(
							any.arms.map(
								(_, i) => () => keyUnder(new Map([...choice, [any.rows, i]]), spent, level)
							)
						))
			if (each !== undefined) {
				return each
			}
			const missing = fields.flatMap((f) => (f.at === undefined ? [f.field] : []))
			return { kind: "missing", fields: isNonEmpty(missing) ? missing : heldBy(place) }
		})
	}
	return keyUnder(new Map(), new Map(), "every")
}

/**
 * The UNIONs a keying may split a residual at (keyAt): every one (`every`), or, below an arm of one it split, those
 * nested under that arm, by their rows (UnionAt `rows`).
 */
type Level = ReadonlySet<string> | "every"

/**
 * The UNIONs a key is split at by their arms that bind a key (keyAt), each by its rows (UnionAt `rows`) with the arms
 * that bound none where it was split, ascending: the key at those arms together keys the rows at them alone, each row
 * at another arm keyed at that arm.
 */
type Spent = ReadonlyMap<string, ReadonlyArray<number>>

/**
 * The key at each of some arms of a UNION (keyAt), each keyed in turn: all their sites, else the first one's that binds
 * none, the arms after it unkeyed; none for no arm.
 */
const everyKey = (arms: ReadonlyArray<() => ChoiceKey>): ChoiceKey | undefined => {
	const sites: Array<KeySite> = []
	for (const arm of arms) {
		const key = arm()
		if (key.kind === "missing") {
			return key
		}
		appendAll(sites, key.sites)
	}
	return isNonEmpty(sites) ? { kind: "site", sites } : undefined
}

/**
 * Whether a field holds a source (fieldAts) where every UNION `choice` takes an arm of holds that arm's, and some arm
 * of each other, none of one spent (Spent), whose arms that bind a key are keyed apart: a key a UNION's arms bind,
 * which its rows read.
 */
const bindsSource = (reach: Reach, standing: Standing, choice: Choice, spent: Spent): boolean =>
	fieldAts(reach, standing).some((a) => {
		if (a.kind !== "union") {
			return a.kind === "source"
		}
		const arm = choice.get(a.rows)
		return arm !== undefined
			? bindsSource(reach, armAt(a, arm), choice, spent)
			: !spent.has(a.rows) && a.arms.some((each) => bindsSource(reach, each, choice, spent))
	})

/**
 * What a read binds its relation's field `field` to: its group's binding of the field; else the binding of a law column
 * generated from the field (facts.ts GeneratedLawColumn): where the column holds a value the row's field holds it, so a
 * read at `CASE WHEN φ THEN f END = :v` reads rows at f = :v alone. Only a value that is never NULL keys a unit there
 * (fieldAts): a value the call holds, a UNION's of such, or a field of a row another read finds; a proposed row's
 * column and an own source's, which may be NULL where φ fails, key none. None where it binds neither.
 */
const fieldBinding = (
	at: BorrowInstallation,
	read: ReadFact,
	field: string
): FieldBinding["by"] | undefined => {
	const bound = read.bound
	const own = bound.find((b) => b.field === field)?.by
	if (own !== undefined) {
		return own
	}
	const columns = new Set(
		(at.relations.get(read.relation)?.generated ?? []).flatMap((g) =>
			g.field === field ? [g.column] : []
		)
	)
	return bound.find((b) => columns.has(b.field))?.by
}

/**
 * The lookup of `lookup` as a key site, its rows' `columns` the unit key's: `held` of a unit's rows it binds the
 * unit's whole key of, or of such a unit's family member rows it binds the whole key of its owner's unit at
 * (writtenPlaces, its own unit's place first), whatever its mode, since every write of a unit's rows borrows the unit
 * exclusively, and every write of a member writes its owner's row at its group, so no other call inserts, changes or
 * deletes one while the call holds it: one row at a whole declared key that covers the unit's key, else the set of
 * rows its fixed fields read there, each value found a key of its own, as an input's rows are; `learned` of an
 * immutable fact or a relation no role writes, in a unit or outside every one where it is held at no unit key, read
 * positively where every probe above it is neutral (its base mode), as the gate holds such a fact, the lookup's own
 * placement judging whether they are; none where it binds no whole declared key to what the call holds (keyValues:
 * bindings, or the columns of rows other lookups find at key sites of their own, a chain of lookups under any unit,
 * the unit at that key among them, each read again by the call's guard once every lock is taken; its keys each choice
 * of its fields' values whose arms agree, keyChoices), or its row may change while the call holds no borrow of it.
 * Each read's sites are searched once, by the search that first reaches it (searchedSites), and kept (lookupSites).
 */
const lookupSite = (
	at: BorrowInstallation,
	reach: Reach,
	lookup: SiteRead,
	columns: NonEmptyReadonlyArray<string>
): ReadonlyArray<LookupSite> => {
	const kept = lookupSites.getOrInsertComputed(at, () => new WeakMap())
	const known = kept.get(lookup.read) ?? { site: searchedSites(at, reach, lookup, columns, kept) }
	return atColumns(known.site, columns)
}

/** A lookup's sites (lookupSite), each at `columns`, the columns of the rows it finds the unit key at. */
const atColumns = (
	sites: ReadonlyArray<LookupSite>,
	columns: NonEmptyReadonlyArray<string>
): ReadonlyArray<LookupSite> => sites.map((site) => ({ ...site, columns }))

/** Whether a lookup's sites are some and each learned (LookupSite `learned`). */
const learnedAlone = (sites: ReadonlyArray<LookupSite>): boolean =>
	isNonEmpty(sites) && sites.every((site) => site.kind === "learned")

/** A read's sites as a search decided them (searchedSites), none where it found none. */
interface Kept {
	readonly site: ReadonlyArray<LookupSite>
}

/** Each read's sites as a search decided them (Kept). */
type KeptSites = WeakMap<ReadFact, Kept>

/**
 * Each lookup's sites, by the installation and the read (lookupSite), as the search that first reached the read decided
 * them (searchedSites). A site is a chain of lookups each at a key the call holds, whatever search found it, so it holds
 * wherever the read is looked up again; a none is kept only once its search has decided every read it reaches, none
 * left under way that could yet find a site, so a later search would find none either.
 */
const lookupSites = new WeakMap<BorrowInstallation, KeptSites>()

/**
 * The sites of `start` (lookupSite), every lookup its search reaches decided and kept (`kept`): the lookups a key's values
 * reach (keyValues `sitesOf`) are met breadth first and searched in rounds, each read once a round (siteOfLookup)
 * against the sites the rounds before decided, a read still under way holding none (Sought `underWay`), which cuts each
 * cycle among the reads under way. A read is decided where no read under way its search met can change its sites
 * (Searched `final`): each site its key reads is final, so its own are those a search of every path to it finds, the
 * least held of them (leastHeldOf), and no field that waits on a read under way enters its key or the place it is read
 * at, were each such field bound: a field bound back to the read by a row its key finds (`FROM current AS c, session
 * AS s WHERE c.child = $1 AND s.child = $1 AND s.stage = c.stage`, c's stage bound to s's) keys none of c's rows, so c
 * is decided before s, which its stage waits on. Where a round decides none so, the reads under way are bound around a
 * cycle, and each that finds a site with those under way cut is decided at it, a key the call holds whatever it lacks;
 * where none does, none under way can find one, and each is decided at none.
 * Each round decides a read, so the rounds are at most the reads, and each read is searched at most once a round:
 * linear in the reads and the rounds, where a search of every path to each read, cut at the reads of its path and kept
 * by the cuts it took (lane M-ALLOC), searched each read again for every set of reads its paths cut it at, exponential
 * in the reads a class or a UNION joins (metis's showItem, a sequence of resumeActing and a union of its two arms,
 * whose lookups each arm's chain reached by many paths: 99 million searches in two minutes).
 */
const searchedSites = (
	at: BorrowInstallation,
	reach: Reach,
	start: SiteRead,
	columns: NonEmptyReadonlyArray<string>,
	kept: KeptSites
): ReadonlyArray<LookupSite> => {
	const searched = new Map([[start.read, { lookup: start, columns }]])
	const decided = new Map<ReadFact, Kept>()
	while (decided.size < searched.size) {
		const round = new Map(decided)
		const cut = new Map<ReadFact, NonEmptyReadonlyArray<LookupSite>>()
		for (const [read, one] of searched) {
			if (round.has(read)) {
				continue
			}
			const site = siteOfLookup(at, reach, one.lookup, one.columns, (lookup, its): Sought => {
				const known = kept.get(lookup.read) ?? round.get(lookup.read)
				if (known !== undefined) {
					return { kind: "decided", sites: atColumns(known.site, its) }
				}
				searched.getOrInsert(lookup.read, { lookup, columns: its })
				return { kind: "underWay" }
			})
			if (site.final) {
				decided.set(read, { site: site.sites })
			} else if (isNonEmpty(site.sites)) {
				cut.set(read, site.sites)
			}
		}
		if (decided.size === round.size) {
			for (const read of searched.keys()) {
				if (!decided.has(read) && (cut.size === 0 || cut.has(read))) {
					decided.set(read, { site: cut.get(read) ?? [] })
				}
			}
		}
	}
	for (const [read, known] of decided) {
		kept.set(read, known)
	}
	return defined(decided.get(start.read), "a search's start, decided once its search ends").site
}

/**
 * A lookup's sites as one round of a search finds them (siteOfLookup), and whether they are `final`, no later round's
 * able to change them: no field its key or the place it is read at takes, were every field that waits on a lookup
 * under way (Keyed `waits`) bound besides (KeyShape), waits on one, so whichever values those lookups come to hold, the
 * fields it binds take the shape they take now, at the values they hold now.
 */
interface Searched {
	readonly sites: ReadonlyArray<LookupSite>
	readonly final: boolean
}

/**
 * Where a lookup's rows are read as a key site, by which of the fields it binds the call holds (lookupSite): the
 * `fields` of its key, and its `site` at the keys the call holds them at: held under the first unit place they cover
 * (writtenPlaces), at its declared key where that covers the place, else at every one of them, in that order; else
 * learned at its declared key, where its relation is unchanged and it is read positively; none for any other. Binding
 * more fields moves it to the same place or one before, at the same declared key or one before, so the shape a lookup
 * takes with more fields bound, its key's fields all among those it binds already, is the one it takes now.
 */
interface KeyShape {
	readonly fields: NonEmptyReadonlyArray<string>
	readonly site: (keys: KeyTuples) => LookupSite
}

/** The shape of a lookup's key site (KeyShape) where it binds `fields`, in its group's order, read at `columns`. */
const keyShape = (
	at: BorrowInstallation,
	read: ReadFact,
	columns: NonEmptyReadonlyArray<string>,
	fields: ReadonlyArray<string>
): KeyShape | undefined => {
	const relation = read.relation
	const facts = at.relations.get(relation)
	const declared = facts === undefined ? undefined : keyIn(facts, fields)
	const places = at.units.has(relation) ? writtenPlaces(at, relation) : []
	for (const place of places) {
		const covers = (key: ReadonlyArray<string>): boolean =>
			place.fields.every((f) => key.includes(f.field))
		const key =
			declared !== undefined && covers(declared) ? declared : covers(fields) ? fields : undefined
		if (key !== undefined && isNonEmpty(key)) {
			return {
				fields: key,
				site: (keys) => ({
					kind: "held",
					relation,
					keys,
					columns,
					under: place.lock
				})
			}
		}
	}
	return declared === undefined ||
		!isNonEmpty(declared) ||
		at.changed.has(relation) ||
		read.base !== "positive"
		? undefined
		: { fields: declared, site: (keys) => ({ kind: "learned", relation, keys, columns }) }
}

/**
 * A lookup's sites (lookupSite), searched once a round (searchedSites), the sites of each lookup its key's values reach
 * as `sitesOf` holds them: the shape (keyShape) the fields it binds to what the call holds take (keyValues), each
 * field's values in the key's order; final (Searched) where the shape they take with every field a lookup under way
 * meets bound besides (`open`) takes no field that meets one.
 */
const siteOfLookup = (
	at: BorrowInstallation,
	reach: Reach,
	lookup: SiteRead,
	columns: NonEmptyReadonlyArray<string>,
	sitesOf: SitesOf
): Searched => {
	const within = apartFrom(lookup.read)
	const fields = lookup.read.bound.map((b) => ({
		field: b.field,
		keyed: keyValues(reach, standingAt(lookup.reads, b.by, within, b.field), new Map(), sitesOf)
	}))
	const bound = fields.flatMap(({ field, keyed }): ReadonlyArray<KeyChoices> =>
		isNonEmpty(keyed.values) ? [{ field, values: keyed.values }] : []
	)
	const waiting = new Set(fields.filter((f) => f.keyed.waits > 0).map((f) => f.field))
	const open = keyShape(
		at,
		lookup.read,
		columns,
		fields.filter((f) => isNonEmpty(f.keyed.values) || waiting.has(f.field)).map((f) => f.field)
	)
	const shape = keyShape(
		at,
		lookup.read,
		columns,
		bound.map((b) => b.field)
	)
	return {
		sites:
			shape === undefined
				? []
				: [
						shape.site(
							keyChoices(
								mapNonEmpty(shape.fields, (field) =>
									defined(
										bound.find((b) => b.field === field),
										"a field of a lookup's key shape it binds"
									)
								)
							)
						)
					],
		final: (open?.fields ?? []).every((field) => !waiting.has(field))
	}
}

/** A field a lookup binds with the values one of which each row holds there, each with its choice of arms (keyValues). */
interface KeyChoices {
	readonly field: string
	readonly values: NonEmptyReadonlyArray<Chosen>
}

/**
 * Each key of a lookup's rows (KeyField, in `fields`' order), one for every choice of a value of each field whose
 * choices of arms agree (Choice): a row of a UNION's is one arm's, so two fields at its rows hold one arm's values
 * together, never one arm's beside another's. The lookup finds its rows at one of them, so a site at each keys every row
 * it finds. Each field's values take every arm of each UNION they split (keyValues), so some value of each agrees with
 * any choice the fields before it make; the keys, each once by its text and in text order (keyText), are linear in the
 * arms of the UNIONs their fields share, not a product of each field's.
 */
const keyChoices = (fields: NonEmptyReadonlyArray<KeyChoices>): KeyTuples => {
	const [first, ...rest] = fields
	const joined = rest.reduce<
		ReadonlyArray<{ readonly key: NonEmptyReadonlyArray<KeyField>; readonly choice: Choice }>
	>(
		(keys, f) => {
			const next = new Map<
				string,
				{ readonly key: NonEmptyReadonlyArray<KeyField>; readonly choice: Choice }
			>()
			for (const one of keys) {
				for (const value of f.values) {
					const choice = agreeing(one.choice, value.choice)
					if (choice !== undefined) {
						const key = appendNonEmpty(one.key, { field: f.field, source: value.value })
						next.getOrInsert(JSON.stringify([keyText(key), choiceText(choice)]), { key, choice })
					}
				}
			}
			return [...next.values()]
		},
		first.values.map((value) => ({
			key: [{ field: first.field, source: value.value }],
			choice: value.choice
		}))
	)
	const keys = joined.map((j) => j.key)
	return isNonEmpty(keys)
		? distinctKeys(keys)
		: defect("a key of a lookup's fields some choice of each agrees at")
}

/** Two choices of arms as one (Choice), none where they take two arms of one UNION. */
const agreeing = (one: Choice, other: Choice): Choice | undefined => {
	const both = new Map(one)
	for (const [rows, arm] of other) {
		if (both.getOrInsert(rows, arm) !== arm) {
			return undefined
		}
	}
	return both
}

/** A choice of arms as text, by its UNIONs' rows in order (Choice). */
const choiceText = (choice: Choice): string =>
	JSON.stringify([...choice].toSorted(([a], [b]) => compareStrings(a, b)))

/** A borrow being gathered: its lock, its mode, and its key sites, each once by its text, a bound site at one key. */
interface Gathered {
	readonly lock: BorrowLock
	mode: Borrow["mode"]
	readonly keys: Map<string, KeySite>
}

/**
 * Whether a read's seal is proven whatever lock the call holds: a relation no role writes, an arbitration, a row an
 * arbitration fixed, or a row a containment fixed (seals.ts ReadSeal). Such a read takes no borrow, in a unit or
 * outside every one, of its own rows, a family owner's or a group's, and no key of it is planned (memberBorrows'
 * placementSeal): a borrow over it would hold nothing its seal does not, and would key the read by lookups its role may
 * not make. memberBorrows passes it over before it plans any such borrow, so a read it plans one for is `held` or
 * unsealed. `held` is no proven seal: it is the one a read's own borrow makes.
 */
const proven = (seal: ReadSeal): boolean =>
	seal.kind === "unwritten" ||
	seal.kind === "arbiter" ||
	seal.kind === "arbitrated" ||
	seal.kind === "contained"

/**
 * Whether a placed read is an immutable fact outside every unit: a whole-key group of an insert-only relation, or a
 * family's counted group, read positively. Its row, once committed, never changes, and every row a write of its
 * statement makes is joined with it (program/isolation/extract.ts joinedOf), so the gate (gateFaults) judges it. A
 * count is none, at a whole key too: it joins no write, joinedOf taking positive reads alone, so the gate could pass a
 * statement that reads it only beside a positive read of its group. It is read as an absence is: held where its
 * group's lock holds it (groupPlaces), borrowed shared there, which every insert of its rows there borrows
 * exclusively, and refused `absence` where none does (test/unit/write/put-admission.test.ts
 * aWholeKeyCountInAnEntrysFilterIsReadAsTheVisitsAbsenceIsServedWhereItsRowsLockHoldsItAndJudgedByNoGate).
 */
const immutableFact = (p: PlacedRead): boolean =>
	p.mode === "positive" && (p.seal.kind === "point" || p.seal.kind === "counted")

/**
 * Whether a read outside every unit reads only what a family append's founding fixes: in a statement that inserts a
 * member of a family whose owner is closed (RelationFacts `countedGroups`), a read of those members at a group, or of
 * the owner at its key, where each field the family's group carries is bound to the field holding it of rows the call
 * states (core/certificate.ts InputRows `relation`) of the member relation or of the owner, one at least, each other to
 * a value the call holds once: the family append's reads of the stored group, and of the owner, at the group of each
 * row it appends or each owner it inserts (write/family). Only that lowering reads by the rows a member states, each
 * read at that row's own group. Such a group is founded whole: a closed owner's members are inserted beside the owner
 * alone, and its count law refuses a call that commits a member at a group whose owner it did not insert, or an owner
 * restated with members other than the stored ones (docs/schema.md, "A closed owner's family is fixed when the owner is
 * inserted"), so the founding call commits the owner and every member there at once and none changes after. Whatever
 * mode the read takes, whatever else its statement writes and whichever statement of the call inserts the owner, the
 * read sees exactly what a serial history gives the call where the call commits, since the call commits a member at
 * each group read, or an owner there: at a group the call founds, no other call's member or owner there commits before
 * it, and the read sees the call's own rows alone; at a group committed before the read's snapshot, the whole group,
 * fixed, which the statement's own insert of the members meets at that snapshot too; and at a group whose founder
 * commits after that snapshot the call commits nothing there, every member it states met by that founder's at the
 * member's key and every owner by that founder's at the owner's, or refused by the count law, so the call is refused,
 * as a racing insertion is by the unique check that decides its arbitration.
 */
const foundedGroups = (member: MemberFacts, p: PlacedRead, at: BorrowInstallation): boolean => {
	const bound = p.read.bound
	return (member.statements[p.statement]?.writes ?? []).some((w) => {
		const facts = w.op === "insert" ? at.relations.get(w.relation) : undefined
		return (facts?.families ?? []).some((family) => {
			const reads =
				p.read.relation === w.relation
					? "members"
					: p.read.relation === family.owner
						? "owner"
						: undefined
			if (
				reads === undefined ||
				!(facts?.countedGroups ?? []).some((k) =>
					sameMembers(
						k,
						family.group.map((g) => g.field)
					)
				)
			) {
				return false
			}
			const fields = family.group.map((g) => {
				const by = bound.find((b) => b.field === (reads === "members" ? g.field : g.owner))?.by
				return by === undefined
					? "unbound"
					: statedAt(by, [
								{ relation: w.relation, field: g.field },
								{ relation: family.owner, field: g.owner }
						  ])
						? "stated"
						: by.kind === "param" || by.kind === "context" || by.kind === "constant"
							? "once"
							: "unbound"
			})
			return !fields.includes("unbound") && fields.includes("stated")
		})
	})
}

/** Whether a binding is a field of rows the call states (InputKey `member` or `filled`) of one of `at`'s relations, its
 * field there, a union's every arm so. */
const statedAt = (
	by: FieldBinding["by"],
	at: ReadonlyArray<{ readonly relation: string; readonly field: string }>
): boolean => {
	switch (by.kind) {
		case "input": {
			const { input, field } = by
			switch (input.kind) {
				case "parameter":
					return false
				case "member":
				case "filled":
					return at.some((a) => a.relation === input.relation && a.field === field)
			}
		}
		case "union":
			return by.arms.every((arm) => statedAt(arm, at))
		case "param":
		case "context":
		case "constant":
		case "own":
		case "proposed":
		case "computed":
		case "stored":
		case "placed":
		case "class":
			return false
	}
}

/**
 * Whether a statement makes rows of its call: it writes, its laws judging what it writes, or it sets a setting a later
 * statement may read (StatementFacts `stashes`). The gate judges the facts such statements read (gateFaults): a
 * statement that makes none, a precheck among them, decides no row a later statement makes.
 */
const makesRows = (s: StatementFacts): boolean => s.writes.length > 0 || s.stashes

/**
 * The last statement of a member that makes rows (makesRows), -1 where none does. It and every statement before it
 * decide the call: a statement before one that makes rows decides whether that one runs and over what, a refusal it
 * raises over the rows it finds (an entry's precheck) rolling the call back where they are absent and letting the
 * write run where they are present, so its reads are borrowed as the write's own are. Each statement after it is an
 * observation, which feeds no write, no law and no later statement: its rows leave the call as one statement read
 * them, at one snapshot with the call's own writes, a consistent answer whatever another call does, so its reads need
 * no borrow, a read-back of what the call wrote among them. Once anything reads its rows it decides again, and every
 * borrow rule applies to its reads.
 */
const lastDecision = (member: MemberFacts): number => member.statements.findLastIndex(makesRows)

/**
 * One member's proof under the borrow rules (the module's doc), over its facts and the installation's. Total: every
 * site is a borrow, needs none, or is a fault. The reads of a statement after its member's last decision
 * (lastDecision) need no borrow, and a member with no decision needs none at all.
 */
export const memberBorrows = (member: MemberFacts, at: BorrowInstallation): MemberBorrows => {
	const decided = lastDecision(member)
	if (decided < 0) {
		return { borrows: [], faults: [], groups: [], facts: [], ...sweepFactsOf(member, at, []) }
	}
	const view = sealView(at)
	const reach = reachOf(member)
	/**
	 * The series relations the member writes, each of whose one lock it so holds exclusively from before its first
	 * statement (docs/schema.md "Units", its series): no other call writes the relation while it holds the lock, so
	 * every read of it, positive, negated or counted, at any key or none, is exact and held.
	 */
	const serieses = new Set(
		member.statements.flatMap((s) =>
			s.writes.flatMap((w) => (at.series.has(w.relation) ? [w.relation] : []))
		)
	)
	/**
	 * A read of a series the member holds, or of a unit's rows at a key site that no seal proves (proven), seals as held
	 * (seals.ts ReadSeal `held`): no other call writes them while the call holds the lock, so no probe above it reads a
	 * write another call may make. A series' read so needs no borrow but its lock, and is no fact the gate judges. Yet
	 * the rows may have been committed before the call, so a write joined with them is joined with no row its call wrote
	 * (gateFaults). A proven read is sealed before its key is asked for: it takes no borrow, so its key is never planned.
	 */
	const placementSeal: SealOfRead = (read, reads) => {
		if (serieses.has(read.relation)) {
			return { kind: "held" }
		}
		const seal = factSeal(at, reach, view, read, reads)
		const place = at.units.get(read.relation)
		return proven(seal) ||
			place === undefined ||
			keyOf(at, reach, { read, reads }, unitKey(place)).kind !== "site"
			? seal
			: { kind: "held" }
	}
	const read = readsUnder({ seal: placementSeal, group: factGroup(reach) }, at.relations, member)
	const placed = read.placed.filter((p) => p.statement <= decided)
	/** The member's faults, each once whatever order its record's keys were written in: by its canonical text. */
	const faults = new Map<string, BorrowFault>()
	const fault = (f: BorrowFault): void => {
		faults.getOrInsert(canonicalTextOf(f), f)
	}
	const sweeps: Array<SealedSweep> = []
	const gathered = new Map<string, Gathered>()
	/** The bound sites each write of a unit's relation keys its written rows at, by the write. */
	const writeSites = new Map<WriteFact, NonEmptyReadonlyArray<KeySite>>()
	/** The statement each write of the member stands in. */
	const writtenIn = new Map<WriteFact, number>()
	/**
	 * The keys of a family owner's unit at which a write of only kept columns changes the columns that family keeps
	 * (keptWrites): where every one of them is set only in rows whose group fields its correlated read binds
	 * (AssignedValue `keyed`), each one's key of the owner there (keyAt), the groups whose rows it changes, which no
	 * row its UNION of groups finds elsewhere reaches; else the key the rows it writes hold (writtenKeys, keyOf).
	 */
	const keptSites = (
		owner: UnitPlace,
		sets: NonEmptyReadonlyArray<FieldAssigned>,
		statement: number,
		w: WriteFact
	): ReadonlyArray<KeySite> => {
		const reads = member.statements[statement]?.reads ?? []
		const keyed = sets.map((set) => {
			if (set.by.kind !== "keyed") {
				return undefined
			}
			const changed = set.by.at
			const key = keyAt(
				at,
				reach,
				unitKey(owner),
				mapNonEmpty(owner.fields, (f) => {
					const by = changed.find((b) => b.field === f.field)?.by
					return by === undefined ? "unbound" : standingAt(reads, by, apartFromNone, f.field)
				})
			)
			return key.kind === "site" ? key.sites : undefined
		})
		if (keyed.every((sites) => sites !== undefined)) {
			return keyed.flat()
		}
		return writtenKeys(statement, w.relation, w.keyedBy).flatMap((p) => {
			const key = keyOf(at, reach, siteOf(member, p), unitKey(owner))
			return key.kind === "site" ? key.sites : []
		})
	}
	/** The held lookups take has taken under their units (heldWithin): a lookup many sites read is taken once. */
	const taken = new Set<HeldSite>()
	/**
	 * Takes `lock` at `site` (Gathered `keys`), shared at none of its keys a committed row proves its sealed unit founded
	 * at (foundedAt): a bound site at each of its keys as a site of its own, as keyAt keys a
	 * UNION's arms, each arm's bound site at its one key, so the borrow holds a key once however many sites bind it, of
	 * one key or of several (siteUnder); and each lookup the site reads, under its unit at the key it holds the row at
	 * (heldWithin, siteUnder), each once (`taken`).
	 */
	const take = (lock: BorrowLock, mode: Borrow["mode"], site: KeySite): void => {
		const each = (
			site.kind === "bound"
				? mapNonEmpty(site.keys, (key): KeySite => ({ kind: "bound", keys: [key] }))
				: [site]
		).filter((one) => mode === "exclusive" || !foundedAt(at, lock, one))
		if (!isNonEmpty(each)) {
			return
		}
		const held = gathered.getOrInsertComputed(lockName(lock), () => ({
			lock,
			mode,
			keys: new Map()
		}))
		if (mode === "exclusive") {
			held.mode = "exclusive"
		}
		for (const one of each) {
			held.keys.set(siteText(one), one)
		}
		for (const lookup of heldWithin(site)) {
			if (taken.has(lookup)) {
				continue
			}
			taken.add(lookup)
			const under = heldPlace(at, lookup)
			take(under.lock, "shared", { kind: "bound", keys: siteUnder(lookup, under) })
		}
	}
	/** The unit keys a statement's reads of a relation bind, for its writes of that relation. */
	const writtenKeys = (statement: number, relation: string, keyedBy: WriteFact["keyedBy"]) =>
		placed.filter(
			(p) =>
				p.statement === statement &&
				p.read.relation === relation &&
				(keyedBy === "arbiter") === arbitrating(p.mode)
		)
	/**
	 * Whether a path to the keys of the rows a write writes looks the written relation itself up at what its statement's
	 * read `p` binds: a point lookup where the read's bindings bind no key (writtenKey), or a held lookup at a whole key
	 * where no read binds one (writtenLookup). Never at a probe: a probe binds what its statement's INSERTs propose
	 * (facts.ts ReadFact `probe`), and a lookup of the relation at a key it binds there finds the committed row at that
	 * key, an occupant the write never writes: one at another key of the unit refuses the call or drops the row the
	 * insert proposes (seals.ts ReadSeal `arbiter`), and one at the proposed row's own key is the row the arbitration
	 * meets, which the arbitration's own key holds. A probe keys the rows it proposes through its bindings and chains of
	 * containments into other relations alone, which pair fields (keyFrom `contained`), so no such lookup reads a law
	 * column, which a probe binds where the key it probes is over one (program/isolation/extract.ts lawColumnsBound).
	 */
	const looksUpWritten = (p: PlacedRead): boolean => p.mode !== "probe"
	/**
	 * The key at `place` of the rows a write writes as `site` holds them, its statement's read `p` that finds them
	 * (writtenKeys) or the row it makes there (writtenRow): the key the read binds (keyOf), through a point lookup of the
	 * written relation itself where the path looks it up (looksUpWritten), else through its bindings and chains of
	 * containments into other relations alone (keyFrom `contained`).
	 */
	const writtenKey = (p: PlacedRead, site: SiteRead, place: KeyPlace): KeyBinding =>
		keyFrom(at, reach, site, place, looksUpWritten(p) ? "itself" : "contained")
	/**
	 * The held lookups of the written relation itself at a whole key its statement's read `p` binds, which find the keys
	 * at `columns` of the rows a write writes where no read binds them (lookupSite), none where the path does not look it
	 * up (looksUpWritten).
	 */
	const writtenLookup = (
		p: PlacedRead,
		columns: NonEmptyReadonlyArray<string>
	): ReadonlyArray<LookupSite> =>
		looksUpWritten(p) ? lookupSite(at, reach, siteOf(member, p), columns) : []
	/**
	 * The key at the place `place` of the rows the insert `w` of statement `statement` makes (keyAt): each of the
	 * place's fields at the value the insert sets it to (WriteFact `sets`), read in the statement's own body, where it
	 * sets it to a binding.
	 */
	const madeKey = (statement: number, w: WriteFact, place: KeyPlace): ChoiceKey => {
		const reads = member.statements[statement]?.reads ?? []
		return keyAt(
			at,
			reach,
			place,
			mapNonEmpty(place.fields, (f) => {
				const set = w.sets.find((one) => one.field === f.field)
				return set?.by.kind === "bound"
					? standingAt(reads, set.by.binding, apartFromNone, f.field)
					: "unbound"
			})
		)
	}
	/**
	 * The keys write `w` of statement `statement` binds at `through`, a place as its row `row` (WrittenRow) holds it in
	 * its own fields (writtenRow): at each read that finds the rows it writes (writtenKeys), the key that row's fields
	 * bind there (writtenKey), but at a read of a CTE where the row is one it makes, which finds no row it inserts.
	 */
	const rowSites = (
		statement: number,
		w: WriteFact,
		row: WrittenRow,
		through: KeyPlace
	): ReadonlyArray<KeySite> =>
		writtenKeys(statement, w.relation, w.keyedBy).flatMap((p) => {
			if (row.kind !== "removed" && p.at.cte !== "statement") {
				return []
			}
			const key = writtenKey(p, writtenRow(at, row, siteOf(member, p), heldBy(through)), through)
			return key.kind === "site" ? key.sites : []
		})
	for (const [statement, s] of member.statements.entries()) {
		for (const w of s.writes) {
			writtenIn.set(w, statement)
			/** Its rows' place: its own unit's, else its family owner's (ownerPlaces), under which every write of a
			 * member at a group writes the owner there, exclusively, so the member's rows there change under it alone.
			 * None outside every declared unit, where an insert takes no lock of its own, its key's unique or exclusion
			 * index arbitrating it, and an update or a delete changes rows no unit holds. */
			const place = at.units.get(w.relation) ?? ownerPlaces(at, w.relation)[0]
			if (!at.relations.has(w.relation)) {
				fault({ kind: "facts", statement, relation: w.relation })
				continue
			}
			/**
			 * Each group its rows hold that a served member reads (groupPlaces), the referenced row's place, borrowed
			 * exclusively at the group of each row the write makes or changes: an insert's rows at the fields it sets them
			 * to (madeKey); the rows its reads find, at the key its reads bind there (writtenKey), or the keys the rows
			 * its reads find hold, each such read a held lookup of the written relation at a whole key (lookupSite), as
			 * a write of a unit's rows finds them below, for an update, a delete, or an insert of a relation a role
			 * changes, whose arbitration's occupant an upsert changes; and an update's rows at the group of the row it
			 * makes (rowSites over madeRow, writtenRow), which an update setting a group field, or a field a stored
			 * generated one reads, moves the row into. An insert whose row binds no group key, or a write whose reads bind
			 * none, is a fault.
			 */
			const groupedPlaces = groupPlaces(at, w.relation)
			for (const grouped of groupedPlaces) {
				const made = w.op === "insert" ? madeKey(statement, w, grouped) : undefined
				const reads =
					made === undefined || at.changed.has(w.relation)
						? writtenKeys(statement, w.relation, w.keyedBy)
						: []
				const keys = reads.map((p) => writtenKey(p, siteOf(member, p), grouped))
				const stated = keys.flatMap((key) => (key.kind === "site" ? key.sites : []))
				const found = isNonEmpty(stated)
					? stated
					: reads.flatMap((p) => writtenLookup(p, heldBy(grouped)))
				const remade = w.op === "update" ? madeRow(w) : undefined
				const moved = remade === undefined ? [] : rowSites(statement, w, remade, grouped)
				const sites = [...(made?.kind === "site" ? made.sites : []), ...found, ...moved]
				if (made?.kind !== "missing" && isNonEmpty(sites)) {
					for (const site of sites) {
						take(grouped.lock, "exclusive", site)
					}
				} else {
					fault({
						kind: "key",
						statement,
						relation: w.relation,
						unit: grouped.lock.kind === "unit" ? grouped.lock.unit : grouped.lock.relation,
						missing: made?.kind === "missing" ? made.fields : heldBy(grouped),
						...missingOf(keys)
					})
				}
			}
			const kept = keptWrites(at, w)
			if (isNonEmpty(kept)) {
				for (const { owner, sets } of kept) {
					const sites = keptSites(owner, sets, statement, w)
					if (!isNonEmpty(sites)) {
						fault({
							kind: "key",
							statement,
							relation: w.relation,
							unit: owner.unit,
							missing: heldBy(owner),
							...missingOf(
								writtenKeys(statement, w.relation, w.keyedBy).map((p) =>
									keyOf(at, reach, siteOf(member, p), unitKey(owner))
								)
							)
						})
					}
					for (const site of sites) {
						take(unitKey(owner).lock, "exclusive", site)
					}
				}
				continue
			}
			if (place === undefined) {
				if (w.op !== "insert") {
					fault({
						kind: w.op === "update" ? "update" : "delete",
						statement,
						relation: w.relation
					})
				}
				continue
			}
			const keys = writtenKeys(statement, w.relation, w.keyedBy).map((p) =>
				writtenKey(p, siteOf(member, p), unitKey(place))
			)
			const stated = keys.flatMap((k) => (k.kind === "site" ? k.sites : []))
			/**
			 * Where its reads bind no key of the unit, the unit's keys their rows hold, each read a held lookup of the
			 * written relation itself at a whole key (lookupSite), of its own unit or of another every writer of its rows
			 * borrows exclusively there (its family owner's): those rows change under that unit alone, so the keys the
			 * lookup finds are every key of the unit the write's rows sit at.
			 */
			const bound = isNonEmpty(stated)
				? stated
				: writtenKeys(statement, w.relation, w.keyedBy).flatMap((p) => {
						const found = writtenLookup(p, heldBy(place))
						return found.some((site) => site.kind !== "held") ? [] : found
					})
			if (!isNonEmpty(bound)) {
				const [first] = keys
				fault({
					kind: "key",
					statement,
					relation: w.relation,
					unit: place.unit,
					missing: first?.kind === "missing" ? first.fields : heldBy(place),
					binds: first?.kind === "missing" ? first.binds : [],
					why: first?.kind === "missing" ? first.why : unbound
				})
				continue
			}
			writeSites.set(w, bound)
			for (const site of bound) {
				take(unitKey(place).lock, "exclusive", site)
			}
		}
	}
	/** A read of a family's members at the group, held under its owner's unit there (ownerPlaces), or of a relation's
	 * rows at a group a served member reads, under the referenced row's place there (groupPlaces): the lock and its
	 * sites, the first of `places` whose key the read binds whole; none where it binds none. */
	const ownerHeld = (p: PlacedRead, places: ReadonlyArray<KeyPlace>) =>
		places.flatMap((owner) => {
			const key = keyOf(at, reach, siteOf(member, p), owner)
			return key.kind === "site" ? [{ lock: owner.lock, sites: key.sites }] : []
		})[0]
	/** The groups the member's reads read that nothing else holds (MemberBorrows `groups`), by their texts. */
	const groups = new Map<string, GroupRead>()
	/** The immutable facts the member reads that a group's lock holds, which the gate does not judge. */
	const heldFacts = new Set<PlacedRead>()
	/** The relations of the immutable facts it reads outside every unit (MemberBorrows `facts`). */
	const facts = new Set<string>()
	/**
	 * An arbitration of a family member outside every unit, by an insert of its statement held under the owner's unit at
	 * the group its row states (writeSites): an occupant it meets at that group is the call's to change alone, and one at
	 * another group differs from the request at the group's fields, a conflict whatever else another call changes of it,
	 * which moves it to the group only by writing the owner there too, under the unit the call holds.
	 */
	const ownerArbitrated = (p: PlacedRead): boolean =>
		arbitrating(p.mode) &&
		(member.statements[p.statement]?.writes ?? []).some(
			(w) =>
				w.op === "insert" &&
				w.relation === p.read.relation &&
				!at.units.has(w.relation) &&
				writeSites.has(w)
		)
	/**
	 * The sites of `owner`'s unit a read of its family's owner data (FamilyGroup `kept`) borrows it at: the group the read
	 * binds (keyOf); else the group fields of the row it finds, a held lookup of its own (lookupSite); else, at each site
	 * of its own unit's key its bindings bind (choicesKey), the group of the rows there: the site itself where the two
	 * units share a lock; where the site is a lookup of the relation itself at the very fields the read binds, held under
	 * the owner's unit at the owner's place (KeySite `held`, heldAt), the owner's unit at the key the lookup holds its row
	 * at (siteUnder), the row the read reads, a member at that group, which every write of a member moves only by writing
	 * its owner there, under the owner's unit the call holds; or, at a bound site, the group fields of the row at that key
	 * of the member's own unit, read under it (KeySite `held`), which every mover of the row holds. None where some site
	 * holds none of these. A read of the owner data, the columns the family alone writes, borrows the owner's unit shared
	 * there whatever unit the member sits in: holding the member's own unit is not enough, since a write of those columns
	 * alone, a re-index of a group a write grows or shrinks among them, writes them under the owner's unit alone
	 * (keptWrites).
	 */
	const ownerDataSites = (p: PlacedRead, owner: UnitPlace): ReadonlyArray<KeySite> | undefined => {
		const site = siteOf(member, p)
		const lock = unitKey(owner).lock
		const key = keyOf(at, reach, site, unitKey(owner))
		if (key.kind === "site") {
			return key.sites
		}
		const found = lookupSite(at, reach, site, heldBy(owner))
		if (isNonEmpty(found)) {
			return found
		}
		const own = at.units.get(p.read.relation)
		const keyed = own === undefined ? undefined : choicesKey(at, reach, site, unitKey(own))
		if (own === undefined || keyed?.kind !== "site") {
			return undefined
		}
		const ownLock = unitKey(own).lock
		const sites = keyed.sites.flatMap((s): ReadonlyArray<KeySite> => {
			if (sameLock(ownLock, lock)) {
				return [s]
			}
			if (s.kind === "held") {
				const itself =
					s.relation === p.read.relation &&
					sameLock(s.under, lock) &&
					s.columns.length === own.fields.length &&
					s.columns.every((c, i) => c === own.fields[i]?.field)
				return itself && heldAt(s, unitKey(owner))
					? [{ kind: "bound", keys: siteUnder(s, unitKey(owner)) }]
					: []
			}
			if (s.kind !== "bound") {
				return []
			}
			const keys = s.keys.flatMap((one) => {
				const fields = one.flatMap((k): ReadonlyArray<KeyField> => {
					const field = own.fields.find((f) => f.key === k.field)?.field
					return field === undefined ? [] : [{ field, source: k.source }]
				})
				return isNonEmpty(fields) ? [fields] : []
			})
			return isNonEmpty(keys)
				? [
						{
							kind: "held",
							relation: p.read.relation,
							keys,
							columns: heldBy(owner),
							under: ownLock
						}
					]
				: []
		})
		return sites.length === keyed.sites.length ? sites : undefined
	}
	for (const p of placed) {
		if (findsKeptRows(member, at, p)) {
			continue
		}
		if (p.seal.kind !== "unwritten" && p.seal.kind !== "arbiter" && p.seal.kind !== "arbitrated") {
			for (const family of at.relations.get(p.read.relation)?.families ?? []) {
				if (!p.read.columns.some((c) => family.kept.includes(c))) {
					continue
				}
				for (const owner of ownerPlace(at, family)) {
					const sites = ownerDataSites(p, owner)
					if (sites === undefined) {
						fault({
							kind: "key",
							statement: p.statement,
							relation: p.read.relation,
							unit: owner.unit,
							missing: mapNonEmpty(owner.fields, (f) => f.key),
							binds: [],
							why: unbound
						})
						continue
					}
					for (const site of sites) {
						take(unitKey(owner).lock, "shared", site)
					}
				}
			}
		}
		if (proven(p.seal)) {
			continue
		}
		const place = at.units.get(p.read.relation)
		const family = ownerHeld(p, ownerPlaces(at, p.read.relation).map(unitKey))
		/** Where no unit key, family owner or seal holds the read: its group gathered (groupOf), and the group lock
		 * that holds it there, none where no served member's read of that group is the installation's. */
		const grouped = () => {
			const groupRead = groupOf(at, reach, siteOf(member, p))
			if (groupRead !== undefined) {
				groups.set(groupReadText(groupRead), groupRead)
			}
			return ownerHeld(p, groupPlaces(at, p.read.relation))
		}
		if (place !== undefined) {
			const key = keyOf(at, reach, siteOf(member, p), unitKey(place))
			const owner =
				key.kind === "site"
					? undefined
					: (family ?? (p.seal.kind === "held" ? undefined : grouped()))
			if (key.kind === "site") {
				for (const site of key.sites) {
					take(unitKey(place).lock, "shared", site)
				}
			} else if (owner !== undefined) {
				for (const site of owner.sites) {
					take(owner.lock, "shared", site)
				}
			} else if (p.seal.kind !== "held") {
				const site = { statement: p.statement, relation: p.read.relation, unit: place.unit }
				if (!at.sealed.has(place.unit) || at.foundedDirectly.has(place.unit)) {
					fault({ ...site, kind: "key", missing: key.fields, binds: key.binds, why: key.why })
				} else if (
					!sweeps.some((x) => x.statement === site.statement && x.relation === site.relation)
				) {
					sweeps.push({ ...site, missing: key.fields, binds: key.binds })
				}
			}
			continue
		}
		if (p.seal.kind === "held" || ownerArbitrated(p)) {
			continue
		}
		if (immutableFact(p)) {
			facts.add(p.read.relation)
			/** An immutable fact needs no borrow, the gate judging it (gateFaults), but where its group's lock holds it,
			 * which every write of its rows there borrows exclusively since another read needs it (groupPlaces), the call
			 * borrows the lock shared there and the fact is held: no row of it appears there while the call runs. */
			const held = ownerHeld(p, groupPlaces(at, p.read.relation))
			if (held !== undefined) {
				for (const site of held.sites) {
					take(held.lock, "shared", site)
				}
				heldFacts.add(p)
			}
			continue
		}
		const owner = family ?? grouped()
		if (owner !== undefined) {
			for (const site of owner.sites) {
				take(owner.lock, "shared", site)
			}
			continue
		}
		const site = { statement: p.statement, relation: p.read.relation }
		if (p.seal.kind === "factless") {
			fault({ ...site, kind: "facts" })
		} else if (at.changed.has(p.read.relation)) {
			fault({
				...site,
				kind: "borrow",
				detail: "a role updates or deletes it outside every unit"
			})
		} else if (!foundedGroups(member, p, at)) {
			const by = at.by(p.read.relation)
			fault(
				by?.kind === "direct" && groupOf(at, reach, siteOf(member, p)) !== undefined
					? { ...site, kind: "direct", mode: p.mode, roles: by.roles }
					: p.mode === "negated" || p.mode === "counted" || arbitrating(p.mode)
						? { ...site, kind: "absence", mode: p.mode }
						: {
								...site,
								kind: "borrow",
								detail:
									p.seal.kind === "unsealed" ? p.seal.detail : `it reads the relation ${p.mode}`
							}
			)
		}
	}
	for (const f of gateFaults(
		member,
		reach,
		placed.filter((p) => !heldFacts.has(p)),
		read,
		at
	)) {
		fault(f)
	}
	/**
	 * Whether the call holds the unit `o` sits in at `o`'s key from the row `row` of write `w`, the occurrence `written`,
	 * borrowing it shared there (WitnessAt `borrowed`), as a foreign key check of a changed unit's row borrows its unit:
	 * each of the unit's key fields of one class with a field of the written row, at each key that field binds at a read
	 * that finds the rows `w` writes (`keyedBy`), as the write borrows its own unit (keyOf's sites), a value the call
	 * holds or the row a held or learned lookup finds. Every writer of `o`'s row there borrows the unit exclusively, so
	 * while the call holds it no other call makes `o` true there, and the judge's read at COMMIT sees every write of it
	 * that committed before. The written row is the row the write makes or removes, as its read binds it (writtenRow). So
	 * a write of one relation of a mirror holds the other's row through the written row's fields, in whatever unit each
	 * sits (metis admitStudent: EmailHolder under EmailFold(folded), PersonEmail under Person(person), PersonEmail's put
	 * moving `folded` from the stored row's to :folded; loadPeople: each at its own input's fields). None where no read
	 * binds the key at a site: a fault, and where the witness ties a reference of `o`'s relation (referencedGroups) whole
	 * to fields the write binds, the group there is gathered (MemberBorrows `groups`), so the installation's writes of
	 * `o`'s relation borrow the referenced row's place at the group of each row they make, and the member, compiled again
	 * over it, holds the law's rows there under the unit it writes (witnessAt's sameUnit over writtenPlaces): races'
	 * Ref(item) ⊆ Item(id), judged at COMMIT, at a delete of an Item.
	 */
	const borrowedAt = (
		w: WriteFact,
		row: WrittenRow,
		written: WitnessOccurrence,
		o: WitnessOccurrence
	): boolean => {
		const statement = writtenIn.get(w)
		if (statement === undefined) {
			return false
		}
		/** The place `place` of `o`'s relation as the witness ties it to the written row: each key field at the written
		 * row's field of one class with `o`'s field holding it; none where one is of no such class. */
		const tied = (place: KeyPlace): KeyPlace | undefined => {
			const fields = wholeOf(place.fields, (f): UnitField | undefined => {
				const c = o.fields.get(f.field)
				const field = [...written.fields].find(([, k]) => k === c)?.[0]
				return c === undefined || field === undefined ? undefined : { key: f.key, field }
			})
			return fields === undefined ? undefined : { lock: place.lock, fields }
		}
		/** The keys the write binds at `through`, a place as the written row's fields hold it. */
		const sitesAt = (through: KeyPlace): ReadonlyArray<KeySite> =>
			rowSites(statement, w, row, through)
		const own = at.units.get(o.relation)
		const through = own === undefined ? undefined : tied(unitKey(own))
		const sites = through === undefined ? [] : sitesAt(through)
		if (own !== undefined && isNonEmpty(sites)) {
			for (const site of sites) {
				take(unitKey(own).lock, "shared", site)
			}
			return true
		}
		for (const { group, place } of referencedGroups(at, o.relation)) {
			const referenced = tied(place)
			if (referenced !== undefined && isNonEmpty(sitesAt(referenced))) {
				groups.set(groupReadText(group), group)
			}
		}
		return false
	}
	/**
	 * The keys at which the check of a foreign key of the rows `made` write `w` of statement `statement` makes finds its
	 * referenced row, at `through`, its place as the written row's fields hold it (checkedPlace): at each read that finds
	 * the rows `w` writes (writtenKeys), the key the row it makes (writtenRow) binds there, holding each pinned key field
	 * at its constant (`pinned`) as an assigned value.
	 */
	const checkedSites = (
		statement: number,
		w: WriteFact,
		made: MadeRow,
		through: KeyPlace,
		pinned: ReadonlyArray<FieldAssigned>
	): ReadonlyArray<KeySite> =>
		writtenKeys(statement, w.relation, w.keyedBy).flatMap((p) => {
			const row = writtenRow(
				at,
				{ kind: made.kind, sets: [...made.sets, ...pinned] },
				siteOf(member, p),
				heldBy(through)
			)
			const key = writtenKey(p, row, through)
			return key.kind === "site" ? key.sites : []
		})
	for (const [statement, s] of member.statements.entries()) {
		for (const w of s.writes) {
			const made = madeRow(w)
			if (made === undefined) {
				continue
			}
			for (const stated of at.relations.get(w.relation)?.references ?? []) {
				const r = carryReference(at, w.relation, stated.relation, stated.pairs)
				const place = at.units.get(r.relation)
				if (
					place === undefined ||
					!at.changed.has(r.relation) ||
					writtenPlaces(at, w.relation).some((from) =>
						writtenPlaces(at, r.relation).some((to) => heldCheck(from, r, to))
					)
				) {
					continue
				}
				const checked = checkedPlace(unitKey(place), r)
				const sites =
					checked === undefined
						? []
						: checkedSites(
								statement,
								w,
								made,
								{
									lock: checked.lock,
									fields: mapNonEmpty(checked.fields, (f): UnitField => ({
										key: f.key,
										field: f.kind === "carried" ? f.field : pinnedField(f.key)
									}))
								},
								checked.fields.flatMap((f): ReadonlyArray<FieldAssigned> =>
									f.kind === "pinned"
										? [{ field: pinnedField(f.key), by: { kind: "bound", binding: f.constant } }]
										: []
								)
							)
				if (isNonEmpty(sites)) {
					for (const site of sites) {
						take(unitKey(place).lock, "shared", site)
					}
				} else {
					fault({ kind: "check", statement, relation: r.relation, unit: place.unit })
				}
			}
		}
	}
	/**
	 * What write `w` of statement `statement` borrows as a write of a holder of a relation that holds a law's row for a
	 * write of a unit's row (upkeptPlaces), a stored relation's holder or a served relation itself (upheldBy): of each
	 * witness of a law of the held relation, each occurrence of it some write makes as the witness needs and its writers
	 * may expose, and each other occurrence of a relation in a declared unit some write makes so, exposed where it needs
	 * it absent, that a write of it holds by no rule but its holders' borrows (upkeepRelied), the write borrows that unit
	 * shared at the key of each row it makes or removes, as the holder's fields hold it (rowSites), of its own relation
	 * each row it makes as the occurrence needs; a fault where it binds none there.
	 */
	const takeUpkept = (statement: number, w: WriteFact): void => {
		for (const stored of upheldBy(at, w.relation)) {
			for (const law of at.relations.get(stored)?.triggerLaws ?? []) {
				for (const witness of law.witnesses) {
					const needs = needsOf(witness)
					for (const [mine, n] of needs.entries()) {
						if (n.occurrence.relation !== stored) {
							continue
						}
						for (const [i, other] of needs.entries()) {
							const place = at.units.get(other.occurrence.relation)
							const through =
								i === mine || place === undefined || !upkeepRelied(at, law, needs, i, mine)
									? undefined
									: upkeptPlaces(at, other.occurrence, n.occurrence)?.get(w.relation)
							if (place === undefined || through === undefined) {
								continue
							}
							for (const { row } of writtenRows(w).filter(
								(r) => stored !== w.relation || r.makes === n.makes
							)) {
								const sites = rowSites(statement, w, row, through)
								if (isNonEmpty(sites)) {
									for (const site of sites) {
										take(through.lock, "shared", site)
									}
								} else {
									fault({
										kind: "law",
										statement,
										relation: w.relation,
										law: law.law,
										occurrence: other.occurrence.relation,
										joined: through.fields
											.map((f, k): JoinedField => ({
												field: f.field,
												occurrence: defined(place.fields[k], "a key field of the unit").field
											}))
											.toSorted(
												(a, b) =>
													compareStrings(a.field, b.field) ||
													compareStrings(a.occurrence, b.occurrence)
											)
									})
								}
							}
						}
					}
				}
			}
		}
	}
	for (const [statement, s] of member.statements.entries()) {
		for (const w of s.writes) {
			takeUpkept(statement, w)
		}
	}
	for (const f of lawFaults(member, at, borrowedAt, (w) => writeSites.has(w))) {
		fault(f)
	}
	const series = [...serieses].map((relation): Gathered => ({
		lock: { kind: "series", relation },
		mode: "exclusive",
		keys: new Map()
	}))
	const borrows = [...gathered.values(), ...series]
		.toSorted((a, b) => compareStrings(lockName(a.lock), lockName(b.lock)))
		.map((g): Borrow => ({
			lock: g.lock,
			mode: g.mode,
			at: "flight",
			keys: [...g.keys].toSorted(([a], [b]) => compareStrings(a, b)).map(([, site]) => site)
		}))
	return {
		borrows,
		faults: [...faults.values()],
		groups: [...groups.values()],
		facts: relationSet(facts),
		...sweepFactsOf(member, at, sweeps)
	}
}

/** A group read's text (GroupRead): its relation, its referencing fields, the referenced relation and its columns. */
const groupReadText = (g: GroupRead): string =>
	`${g.child}(${g.fields.join(",")}) -> ${g.relation}(${g.columns.join(",")})`

/**
 * The held lookups a key site reads (KeySite `held`): itself where it is one, and each a lookup its key's found columns
 * are read from (FoundKey) reads, in turn; each is read under its own unit's borrow, which the call so takes too.
 */
const heldWithin = (site: KeySite): ReadonlyArray<HeldSite> =>
	heldSites.getOrInsertComputed(site, () => [
		...(site.kind === "held" ? [site] : []),
		...siteTuples(site).flatMap((key) =>
			key.flatMap((k) => (k.source.kind === "found" ? heldWithin(k.source.site) : []))
		)
	])

/** Each key site's held lookups (heldWithin), once a site: the found keys of many sites are found at one site. */
const heldSites = new WeakMap<KeySite, ReadonlyArray<HeldSite>>()

/** A held key site (KeySite `held`). */
type HeldSite = Extract<KeySite, { readonly kind: "held" }>

/**
 * Whether a held site's lookup holds its row at `place`, a place of the unit it is held under: its key binds each of
 * the place's fields, every key of it the same fields (KeySite `keys`). Two families of one owner put the owner's unit
 * at two places of their member, each at its own group, and the lookup holds the row at the one whose group it binds,
 * or at each where it binds both.
 */
const heldAt = (site: HeldSite, place: KeyPlace): boolean =>
	place.fields.every((f) => site.keys[0].some((k) => k.field === f.field))

/**
 * The place a held site's lookup holds its row at among its relation's (writtenPlaces) in the unit it is held under:
 * the first it holds the row at (heldAt), every writer of the row borrowing the unit exclusively at each, so any one
 * holds it. A lookup is held under a unit only at a place whose whole key it binds (lookupSite; a read of a family's
 * owner data at its own unit's place, ownerDataSites), so there is one.
 */
const heldPlace = (at: BorrowInstallation, site: HeldSite): KeyPlace => {
	const place = writtenPlaces(at, site.relation).find(
		(p) => sameLock(p.lock, site.under) && heldAt(site, p)
	)
	if (place === undefined) {
		return defect(
			"a held site's lookup binds the whole key of a place of the unit it is held under"
		)
	}
	return place
}

/**
 * The keys of `under` a held site's lookup binds (distinctKeys): at each of its keys, each of its unit's key fields with
 * the lookup's source for it.
 */
const siteUnder = (site: HeldSite, under: KeyPlace): KeyTuples =>
	distinctKeys(
		mapNonEmpty(site.keys, (key) =>
			mapNonEmpty(under.fields, (f) => {
				const source = key.find((k) => k.field === f.field)?.source
				if (source === undefined) {
					defect("a held site's lookup binds its unit's whole key")
				}
				return { field: f.key, source }
			})
		)
	)

/** Keys each once by its text, in text order (keyText): the one form of a site's keys (KeySite `keys`). */
const distinctKeys = (keys: KeyTuples): KeyTuples => {
	const texted = sortNonEmpty(
		mapNonEmpty(keys, (key) => ({ text: keyText(key), key })),
		(a, b) => compareStrings(a.text, b.text)
	)
	const [first, ...rest] = texted
	return [first.key, ...rest.filter((k, i) => k.text !== texted[i]?.text).map((k) => k.key)]
}

/** A key site's canonical text, by which the sites of one borrow are each kept once. */
const siteText = (site: KeySite): string =>
	siteTexts.getOrInsertComputed(site, () => {
		switch (site.kind) {
			case "bound":
				return `bound ${keysText(site.keys)}`
			case "learned":
				return `learned ${site.relation}(${keysText(site.keys)}).${site.columns.join(",")}`
			case "held":
				return `held ${site.relation}(${keysText(site.keys)}).${site.columns.join(",")} under ${lockName(site.under)}`
			case "delta":
				return `delta ${site.relation}`
		}
	})

/** Each key site's text (siteText), once a site: a found key's text holds the text of the site it is found at. */
const siteTexts = new WeakMap<KeySite, string>()

/** A site's keys' canonical text (KeySite `keys`): each key's, one key's alone. */
const keysText = (keys: KeyTuples): string => keys.map(keyText).join(" | ")

/** A key's canonical text. */
const keyText = (key: ReadonlyArray<KeyField>): string =>
	key.map(({ field, source }) => `${field}=${keyValueText(source)}`).join(",")

/**
 * A key field's value's canonical text (KeyValue): a binding's (facts.ts bindingText), a found column's by its site's,
 * a generated field's by its relation's field and each input's.
 */
export const keyValueText = (value: KeyValue): string => {
	switch (value.kind) {
		case "found":
			return `found ${siteText(value.site)}.${value.column}`
		case "generated":
			return `generated ${value.relation}.${value.field} [${value.inputs.map((i) => `${i.field} ${keyValueText(i.value)}`).join(", ")}]`
		case "param":
		case "context":
		case "input":
		case "constant":
			return bindingText(value)
	}
}

/** A lock's name, which orders the locks of a member and breaks the ties of LockOrder. */
export const lockName = (lock: BorrowLock): string => {
	switch (lock.kind) {
		case "unit":
			return `unit ${lock.unit}`
		case "series":
			return `series ${lock.relation}`
		case "rows":
			return `rows ${lock.relation}`
	}
}

/** The edges one member's borrows need (OrderEdge): each flight lock before each judge lock. Its flight's locks are
 * taken in one statement, ordered by rank, then id, so none is ordered before another (core/certificate.ts LockOrder). */
const edgesOf = (by: MemberAt, borrows: ReadonlyArray<Borrow>): ReadonlyArray<OrderEdge> =>
	borrows.flatMap((first) =>
		first.at === "flight"
			? borrows.flatMap((then): ReadonlyArray<OrderEdge> =>
					then.at === "judge" ? [{ from: first.lock, to: then.lock, by }] : []
				)
			: []
	)

/**
 * The order every call takes its locks in (core/certificate.ts LockOrder `ranked`), over every change member's borrows and the
 * lock kinds `kinds` the judge borrows, which no edge of its own constrains: each lock any of them borrows, in a
 * topological order of the edges their borrows need (OrderEdge), the least lock by name (lockName) first wherever
 * several may come next, so the order is the least such by name;
 * or, where the edges cycle, so no order meets them all, the edges of one cycle in its order, each as the first member
 * that needs it states it (error `order`). An edge from a lock to itself, one lock in flight and at the judge, is a
 * cycle of one.
 */
export const lockOrder = (
	members: ReadonlyArray<BorrowsAt>,
	kinds: ReadonlyArray<BorrowLock>
): Result.Result<ReadonlyArray<BorrowLock>, NonEmptyReadonlyArray<OrderEdge>> => {
	const locks = new Map<string, BorrowLock>(kinds.map((k) => [lockName(k), k] as const))
	const edges = new Map<string, OrderEdge>()
	for (const { at, borrows } of members) {
		for (const b of borrows) {
			locks.getOrInsert(lockName(b.lock), b.lock)
		}
		for (const e of edgesOf(at, borrows)) {
			edges.getOrInsert(JSON.stringify([lockName(e.from), lockName(e.to)]), e)
		}
	}
	/** The edges into each lock, by its name, each by the name of the lock it comes from. */
	const into = new Map<string, Map<string, OrderEdge>>()
	for (const e of edges.values()) {
		into.getOrInsertComputed(lockName(e.to), () => new Map()).set(lockName(e.from), e)
	}
	const order: Array<BorrowLock> = []
	const placed = new Set<string>()
	const ready = (name: string): boolean =>
		!placed.has(name) && [...(into.get(name)?.keys() ?? [])].every((from) => placed.has(from))
	const names = [...locks.keys()].toSorted(compareStrings)
	for (let next = names.find(ready); next !== undefined; next = names.find(ready)) {
		placed.add(next)
		order.push(defined(locks.get(next), "a lock of the order"))
	}
	if (order.length === names.length) {
		return Result.ok(order)
	}
	return Result.err(
		cycleAmong(
			names.filter((name) => !placed.has(name)),
			into
		)
	)
}

/**
 * One cycle among `left`, locks no order can place, each with an edge into it from another of them (lockOrder's
 * `into`, the first lock by name first): from the least, back along those edges until a lock comes again, its edges
 * in the cycle's order.
 */
const cycleAmong = (
	left: ReadonlyArray<string>,
	into: ReadonlyMap<string, ReadonlyMap<string, OrderEdge>>
): NonEmptyReadonlyArray<OrderEdge> => {
	const unplaced = new Set(left)
	const walked: Array<string> = []
	const back: Array<OrderEdge> = []
	for (let at = left[0]; at !== undefined;) {
		const seen = walked.indexOf(at)
		if (seen >= 0) {
			const cycle = back.slice(seen).toReversed()
			if (!isNonEmpty(cycle)) {
				defect("a lock met again closes a cycle of one edge at least")
			}
			return cycle
		}
		walked.push(at)
		const from = [...(into.get(at) ?? [])]
			.filter(([name]) => unplaced.has(name))
			.toSorted(([a], [b]) => compareStrings(a, b))[0]
		if (from === undefined) {
			defect("a lock no order places has an edge from another such lock")
		}
		back.push(from[1])
		at = from[0]
	}
	defect("the locks no order places are some")
}

/** Why the gate refuses a write (BorrowFault `gate`). */
type GateWhy = Extract<BorrowFault, { readonly kind: "gate" }>["why"]

/**
 * The gate's faults (the module's doc), over the immutable facts outside every unit that a member's statements making
 * rows read (makesRows): each write not joined with such a fact its statement reads (`unjoined`), each after a
 * statement that read one joined with no row its call wrote (`unowned`), and each before a statement that first reads
 * one (`early`). A carrier's rows are the call's own where the fill that last filled it before met none of the three,
 * as a write would: its rows then exist only where every such fact was found, so a write joined with them is joined
 * with a row its call wrote. A row the call holds, a unit's at a key it borrows or a series' it holds (seals.ts
 * ReadSeal `held`), is none: it may have been committed before the call, so a write joined with it alone lands where
 * an earlier statement missed a fact that a later one sees (test/unit/analysis/isolation/held-rows.test.ts). A
 * statement that makes no row reads no fact the gate judges: an immutable fact it finds stands at every later
 * statement, and one it misses decides no row, at most refusing the call.
 */
const gateFaults = (
	member: MemberFacts,
	reach: Reach,
	placed: ReadonlyArray<PlacedRead>,
	read: MemberReads,
	at: BorrowInstallation
): ReadonlyArray<BorrowFault> => {
	const facts = placed.filter(
		(p) =>
			!at.units.has(p.read.relation) &&
			immutableFact(p) &&
			makesRows(defined(member.statements[p.statement], "a placed read's statement"))
	)
	if (!isNonEmpty(facts)) {
		return []
	}
	const groupAt = (p: PlacedRead): string => factGroup(reach)(p.read, siteOf(member, p).reads)
	const first = new Map<string, number>()
	for (const p of facts) {
		const g = groupAt(p)
		first.set(g, Math.min(first.get(g) ?? p.statement, p.statement))
	}
	const firsts = [...first.values()]
	const firstFact = firsts.reduce((least, s) => Math.min(least, s), Number.POSITIVE_INFINITY)
	const lastFirst = firsts.reduce((most, s) => Math.max(most, s), Number.NEGATIVE_INFINITY)
	/** Whether each carrier's last fill so far met none of the gate's faults: its rows are the call's own. */
	const gated = new Map<string, boolean>()
	/** The gate's faults of rows a statement makes joined as `fed` (Fed), by the faults' `why`. */
	const gateOf = (statement: number, fed: Fed): ReadonlyArray<GateWhy> => [
		...(facts.some((p) => p.statement === statement && !fed.joined.has(groupAt(p)))
			? (["unjoined"] as const)
			: []),
		...(statement > firstFact && ![...fed.carriers].some((c) => gated.get(c) === true)
			? (["unowned"] as const)
			: []),
		...(lastFirst > statement ? (["early"] as const) : [])
	]
	return member.statements.flatMap((s, statement) => {
		const faults = s.writes.flatMap((w, place): ReadonlyArray<BorrowFault> =>
			gateOf(
				statement,
				defined(
					read.fed[statement]?.[place],
					"what each write of each statement is joined with (readsUnder)"
				)
			).map((why) => ({
				statement,
				relation: w.relation,
				kind: "gate" as const,
				why
			}))
		)
		for (const fill of read.filled[statement] ?? []) {
			gated.set(fill.carrier, gateOf(statement, fill.fed).length === 0)
		}
		return faults
	})
}

/**
 * The laws' faults: of each witness a write of a relation breaks, for each occurrence of the written relation the
 * written row may be (`mine`) whose read of the row the write changes (updateMoves), every other occurrence some role's
 * write can make true that the write's borrows do not hold (WitnessAt `held`, ownRows) and whose writers' writes may
 * expose (exposed), none where another occurrence takes the witness over (WitnessAt `passed`), and none where the
 * written row is a deletion no served write of its relation makes a witness by (exposed, its deletions each covered).
 */
const lawFaults = (
	member: MemberFacts,
	at: BorrowInstallation,
	borrowedAt: (
		w: WriteFact,
		row: WrittenRow,
		written: WitnessOccurrence,
		o: WitnessOccurrence
	) => boolean,
	unitBorrowed: (w: WriteFact) => boolean
): ReadonlyArray<BorrowFault> => {
	const writes = member.statements.flatMap((s) => s.writes)
	/** Whether every insert of `q`'s relation the member writes borrows the unit `o` sits in at `o`'s key from `q`'s fields, one at least. */
	const ownBorrowed = (q: WitnessOccurrence, o: WitnessOccurrence): boolean => {
		const inserts = writes.filter((w) => w.op === "insert" && w.relation === q.relation)
		return (
			isNonEmpty(inserts) &&
			inserts.every((w) => writtenRows(w).every(({ row }) => borrowedAt(w, row, q, o)))
		)
	}
	return member.statements.flatMap((s, statement) =>
		s.writes.flatMap((w) => {
			const made = new Set(madeBy(w.op))
			return (at.relations.get(w.relation)?.triggerLaws ?? []).flatMap((law) =>
				law.witnesses
					.filter((witness) => breaksAt(made, witness, w.relation))
					.flatMap((witness) => {
						const occurrences = needsOf(witness)
						const unheld = new Map<string, Map<string, JoinedField>>()
						for (const [mine, o] of occurrences.entries()) {
							const row = writtenRows(w).find((r) => r.makes === o.makes)?.row
							if (
								o.occurrence.relation !== w.relation ||
								row === undefined ||
								(w.op === "update" && !updateMoves(o.occurrence, setBy(w)))
							) {
								continue
							}
							if (
								(o.makes === "absent" && !exposed(at, occurrences, mine)) ||
								(w.op === "insert" && foundingBars(at, law, occurrences, mine))
							) {
								continue
							}
							const view = witnessAt(at, law, occurrences, mine, w.op, (other) =>
								borrowedAt(w, row, o.occurrence, other)
							)
							if (view.passed) {
								continue
							}
							const own = ownRows(at, occurrences, mine, w.op)
							const held = (i: number): boolean => {
								const n = defined(occurrences[i], "an occurrence of the witness")
								return (
									own.has(i) ||
									view.held(i) ||
									[...own].some((j) =>
										ownBorrowed(defined(occurrences[j], "an own row").occurrence, n.occurrence)
									) ||
									(unitBorrowed(w) && upkeptPlaces(at, o.occurrence, n.occurrence) !== undefined)
								)
							}
							for (const [i, other] of occurrences.entries()) {
								if (
									i !== mine &&
									(at.made.get(other.occurrence.relation)?.has(other.makes) ?? false) &&
									exposed(at, occurrences, i) &&
									!held(i)
								) {
									const joined = unheld.getOrInsertComputed(
										other.occurrence.relation,
										() => new Map()
									)
									for (const j of joinedFields(
										defined(occurrences[mine], "the written row's occurrence").occurrence,
										other.occurrence
									)) {
										joined.set(`${j.field}\u0000${j.occurrence}`, j)
									}
								}
							}
						}
						return [...unheld].map(([occurrence, joined]): BorrowFault => ({
							kind: "law",
							statement,
							relation: w.relation,
							law: law.law,
							occurrence,
							joined: [...joined.values()].toSorted(
								(a, b) =>
									compareStrings(a.field, b.field) || compareStrings(a.occurrence, b.occurrence)
							)
						}))
					})
			)
		})
	)
}

/**
 * Whether an update that may set the fields `sets` holds may change what occurrence `q` of its relation reads of a row
 * (WitnessOccurrence `reads`), so make a row there present or absent: where it sets a field `q` reads, the row it
 * makes keeping the updated row's every other field. One that keeps every field `q` reads leaves the witness's view of
 * its relation as it found it: its row probe probes nothing where it keeps every column the probes read
 * (physical/ddl/rules.ts addRowProbes). The fields are a judged write's own (setBy), or, for a role's served updates,
 * every field outside the relation's primary key (exposed), which a served update keeps.
 */
const updateMoves = (q: WitnessOccurrence, sets: (field: string) => boolean): boolean =>
	[...q.reads].some(sets)

/** The fields update `w` may set (updateMoves): those its facts name (WriteFact `sets`), or any where they name none. */
const setBy =
	(w: WriteFact) =>
	(field: string): boolean =>
		!isNonEmpty(w.sets) || w.sets.some((s) => s.field === field)

/**
 * The fields of the written row `written` each of one class with a field of the occurrence `o` (JoinedField): where the
 * witness joins them, the group of `o`'s rows a write of `written` reads there.
 */
const joinedFields = (
	written: WitnessOccurrence,
	o: WitnessOccurrence
): ReadonlyArray<JoinedField> =>
	[...written.fields].flatMap(([field, c]) =>
		[...o.fields].flatMap(([occurrence, d]) => (c === d ? [{ field, occurrence }] : []))
	)

/**
 * Whether the installation holds a row of `member`, a member relation of `family`, only where its owner holds a row at
 * the member's group: a foreign key from the group's fields to the owner's, or a rule (TriggerLaw) one of whose
 * witnesses is a member's row with no owner's row at its group, each group field of one class with the owner's field.
 */
const ownedOnly = (at: BorrowInstallation, member: string, family: FamilyGroup): boolean => {
	const facts = at.relations.get(member)
	return (
		(facts?.references ?? []).some(
			(r) =>
				r.relation === family.owner &&
				family.group.every((g) => r.pairs.some((p) => p.to === g.owner && p.from === g.field))
		) ||
		(facts?.triggerLaws ?? []).some((law) =>
			law.witnesses.some((w) => {
				const [row] = w.rows
				const [owner] = w.absent
				return (
					w.rows.length === 1 &&
					w.present.length === 0 &&
					w.absent.length === 1 &&
					row.relation === member &&
					owner?.relation === family.owner &&
					family.group.every((g) => {
						const c = row.fields.get(g.field)
						return c !== undefined && c === owner.fields.get(g.owner)
					})
				)
			})
		)
	)
}

/** Whether occurrence `q`, a row of a member of `family` (ownedOnly), sits at the group of the owner's occurrence `o`. */
const atGroupOf = (q: WitnessOccurrence, family: FamilyGroup, o: WitnessOccurrence): boolean =>
	family.owner === o.relation &&
	family.group.every((g) => {
		const c = q.fields.get(g.field)
		return c !== undefined && c === o.fields.get(g.owner)
	})

/**
 * The occurrences of a witness that are rows of the call's own, where its write inserts the written row `mine`: each
 * row it needs present of a member relation held only at its owner's row (ownedOnly) whose owner is the written row, at
 * its group. Where the insert is the row's first, no committed member row is at its group, and every other call that
 * writes one there writes the owner's row and borrows its unit exclusively (ownerPlaces), after this call, so every
 * member row the judge finds there is the call's own; where it repeats a committed row, the call changes nothing the
 * witness reads.
 */
const ownRows = (
	at: BorrowInstallation,
	needs: ReadonlyArray<Need>,
	mine: number,
	op: WriteFact["op"]
): ReadonlySet<number> => {
	const written = defined(needs[mine], "the written row's occurrence").occurrence
	if (op !== "insert") {
		return new Set()
	}
	return new Set(
		needs.flatMap((n, i) =>
			i !== mine &&
			n.makes === "present" &&
			(at.relations.get(n.occurrence.relation)?.families ?? []).some(
				(f) => atGroupOf(n.occurrence, f, written) && ownedOnly(at, n.occurrence.relation, f)
			)
				? [i]
				: []
		)
	)
}

/**
 * Whether a write the borrows do not hold may make occurrence `i` of a witness true with the rest of it (the net view
 * delta of each writer of its relation, WrittenBy): any `direct` write; an update where the occurrence reads a field
 * outside its relation's primary key (RelationFacts `primary`), which may move a row there (updateMoves), where one that
 * reads only fields of the key reads nothing a served update changes, so the update makes its row neither present nor
 * absent; for a row it needs absent, a deletion but a covered one: a whole deletion whose call deletes, as wholly, a
 * relation of a row it needs present at values of one class with the deleted row's, under that relation's unit at
 * those values, so the row it needs present does not survive the write that exposes it; for a row it needs present, an
 * insert, but where it is the owner of another row it needs present of a member held only at its owner's row
 * (ownedOnly), at its group: an insert that is the owner's first finds no member row there but the ones its own call
 * writes, each a write of that other row, which its own occurrence judges, and one that repeats a committed row changes
 * nothing.
 */
const exposed = (at: BorrowInstallation, needs: ReadonlyArray<Need>, i: number): boolean => {
	const n = defined(needs[i], "an occurrence of the witness")
	const by = at.by(n.occurrence.relation)
	if (by === undefined || by.kind === "direct") {
		return true
	}
	const primary = at.relations.get(n.occurrence.relation)?.primary ?? []
	if (by.updates && updateMoves(n.occurrence, (f) => !primary.includes(f))) {
		return true
	}
	if (n.makes === "absent") {
		return !by.deletes.every((d) => covered(at, needs, n.occurrence, d))
	}
	return (
		by.inserts &&
		!needs.some(
			(q, j) =>
				j !== i &&
				q.makes === "present" &&
				(at.relations.get(q.occurrence.relation)?.families ?? []).some(
					(f) => atGroupOf(q.occurrence, f, n.occurrence) && ownedOnly(at, q.occurrence.relation, f)
				)
		)
	)
}

/**
 * Whether deletion `d` of the relation of `n`, a row a witness needs absent, also deletes a row it needs present: `d`
 * is whole, and one of the relations its call deletes as wholly (`with`) is that row's, each of its equated fields of
 * one class there with the field of `n` equated to the same value, under a unit of that relation whose key fields it
 * equates, which every writer of that relation there borrows exclusively, so no row of it is left there when the
 * deletion commits.
 */
const covered = (
	at: BorrowInstallation,
	needs: ReadonlyArray<Need>,
	n: WitnessOccurrence,
	d: ServedDeletion
): boolean =>
	d.kind === "whole" &&
	d.with.some((other) => {
		const place = at.units.get(other.relation)
		return (
			place !== undefined &&
			place.fields.every((f) => other.fields.some((e) => e.field === f.field)) &&
			needs.some(
				(p) =>
					p.makes === "present" &&
					p.occurrence.relation === other.relation &&
					other.fields.every((e) => {
						const equal = d.fields.find((f) => f.value === e.value)
						const c = p.occurrence.fields.get(e.field)
						return equal !== undefined && c !== undefined && c === n.fields.get(equal.field)
					})
			)
		)
	})

/**
 * Each of `writes`, writes of `relation` some call makes, that the installation `at`'s writes of it (BorrowInstallation
 * `by`) do not already hold: the ones whose addition to them changes whether a write the borrows do not hold may make
 * an occurrence of `relation` in some witness of a law a trigger holds true with the rest of it (`exposed`), the one
 * verdict any proof reads of how calls write a relation but whether they write it served. A relation written by direct
 * SQL holds every write, as every proof read it; one `at` holds no write of, none. So each write it holds is one every
 * member proved over `at` was proved against: `at` with it added is, to every proof, `at`.
 */
export const unheldWrites = (
	at: BorrowInstallation,
	relation: string,
	writes: ReadonlyArray<RelationWrite>
): ReadonlyArray<RelationWrite> => {
	const by = at.by(relation)
	if (by === undefined) {
		return writes
	}
	if (by.kind === "direct") {
		return []
	}
	const witnesses = [...at.relations.values()].flatMap((facts) =>
		facts.triggerLaws.flatMap((law) =>
			law.witnesses
				.map(needsOf)
				.filter((needs) => needs.some((n) => n.occurrence.relation === relation))
		)
	)
	return writes.filter((w) => {
		const added: WrittenBy = {
			...by,
			inserts: by.inserts || w.kind === "insert",
			updates: by.updates || w.kind === "update",
			deletes: w.kind === "delete" ? [...by.deletes, w.deletion] : by.deletes
		}
		const after: BorrowInstallation = { ...at, by: (r) => (r === relation ? added : at.by(r)) }
		return witnesses.some((needs) =>
			needs.some(
				(n, i) =>
					n.occurrence.relation === relation && exposed(at, needs, i) !== exposed(after, needs, i)
			)
		)
	})
}

/** One occurrence of a witness with what it needs of its row: present (`rows`, `present`) or absent (`absent`). */
interface Need {
	readonly occurrence: WitnessOccurrence
	readonly makes: Made
}

const needsOf = (witness: Witness): ReadonlyArray<Need> => [
	...witness.rows.map((occurrence): Need => ({ occurrence, makes: "present" })),
	...witness.present.map((occurrence): Need => ({ occurrence, makes: "present" })),
	...witness.absent.map((occurrence): Need => ({ occurrence, makes: "absent" }))
]

/**
 * A witness as one write reads it, its written row the occurrence `mine`:
 *
 * - `held`, of each other occurrence by its place, whether no other call makes it true unseen by the write's judge: a
 *   row of the declared unit that holds a whole rule (facts.ts LawHolding `unit`); a row whose writes hold a unit the
 *   written row's write holds (writtenPlaces, each its own unit's or a family owner's) at one key, each of the unit's key
 *   fields of one class in both (WitnessOccurrence `fields`), which the write borrows exclusively and every other writer
 *   of that row there too; a row of a unit the call borrows at that row's key, each of the
 *   unit's key fields of one class with a field of the written row the call holds at the borrow's binding (`borrowed`),
 *   which every writer of it there borrows exclusively; or a row it needs present of an insert-only relation that the
 *   written row, or such a held row it needs present, references by a foreign key at a whole declared key
 *   of it, each referenced column of one class with the referencing column, which PostgreSQL found committed when that
 *   row was written and no write changes or removes since;
 * - `passed`, whether the witness is another call's to judge: the write inserts its row, and another occurrence it
 *   needs present references it by such a foreign key, so that row is written only once the written row is committed,
 *   by a call whose judge sees it, its own write held to this witness by these rules in turn.
 */
interface WitnessAt {
	readonly held: (i: number) => boolean
	readonly passed: boolean
}

const witnessAt = (
	at: BorrowInstallation,
	law: TriggerLaw,
	needs: ReadonlyArray<Need>,
	mine: number,
	op: WriteFact["op"],
	borrowed: (o: WitnessOccurrence) => boolean
): WitnessAt => {
	const written = defined(needs[mine], "the written row's occurrence").occurrence
	const homes = writtenPlaces(at, written.relation)
	const sameUnit = (o: WitnessOccurrence): boolean =>
		writtenPlaces(at, o.relation).some((place) =>
			homes.some(
				(home) =>
					sameLock(place.lock, home.lock) &&
					place.fields.every((f, i) => {
						const c = o.fields.get(f.field)
						const w = home.fields[i]
						return c !== undefined && w !== undefined && c === written.fields.get(w.field)
					})
			)
		)
	const unitHeld = (o: WitnessOccurrence): boolean =>
		(law.held.kind === "unit" && at.units.get(o.relation)?.unit === law.held.unit) || sameUnit(o)
	const anchors = [
		...(defined(needs[mine], "the written row's occurrence").makes === "present" ? [written] : []),
		...needs.flatMap((n, i) =>
			i !== mine && n.makes === "present" && unitHeld(n.occurrence) ? [n.occurrence] : []
		)
	]
	const implied = (n: Need): boolean =>
		n.makes === "present" &&
		!at.changed.has(n.occurrence.relation) &&
		anchors.some((h) => refersTo(at, h, n.occurrence))
	return {
		held: (i) => {
			const n = needs[i]
			return (
				n !== undefined &&
				(unitHeld(n.occurrence) ||
					implied(n) ||
					anchors.some((h) => founds(at, h, n.occurrence)) ||
					borrowed(n.occurrence))
			)
		},
		passed:
			op === "insert" &&
			needs.some(
				(n, i) => i !== mine && n.makes === "present" && refersTo(at, n.occurrence, written)
			)
	}
}

/**
 * The holders of occurrence `o`'s relation, each with the field of it that holds each of `o`'s fields (Lineage): a
 * stored relation's (BorrowInstallation `lineage`); or, of a relation every call writes served, which no stored one is
 * (BorrowInstallation `by`), the relation itself, each field held by itself, as its own served writes make its rows.
 * None of a relation a call writes by direct SQL.
 */
const lineageAt = (at: BorrowInstallation, o: WitnessOccurrence): Lineage | undefined =>
	at.lineage.get(o.relation) ??
	(at.by(o.relation)?.kind !== "served"
		? undefined
		: new Map([[o.relation, new Map([...o.fields.keys()].map((f) => [f, f] as const))]]))

/**
 * The relations whose rows a served write of `relation` holds as upkeptPlaces reads them (lineageAt): each stored
 * relation it is a holder of, and the relation itself where every call writes it served.
 */
const upheldBy = (at: BorrowInstallation, relation: string): ReadonlyArray<string> => [
	...[...at.lineage].flatMap(([stored, lineage]) => (lineage.has(relation) ? [stored] : [])),
	...(at.lineage.has(relation) || at.by(relation)?.kind !== "served" ? [] : [relation])
]

/**
 * Whether a write of occurrence `written` of a witness of `law`, some write making it as the witness needs and its
 * writers exposing it where it needs it absent, may hold occurrence `held` by its holders' borrows alone (lawFaults'
 * upkept arm): some write makes `held` as the witness needs, its writers may expose it (exposed), and no rule of the
 * witness as the installation reads it holds it at the write of `written` (WitnessAt `held`, every borrow of the
 * write's own call aside, which reads no op of it). A superset of the writes whose verdict reads the holders' borrows,
 * so each holder's served write borrows wherever one might.
 */
const upkeepRelied = (
	at: BorrowInstallation,
	law: TriggerLaw,
	needs: ReadonlyArray<Need>,
	written: number,
	held: number
): boolean => {
	const w = defined(needs[written], "the written row's occurrence")
	const h = defined(needs[held], "the held occurrence")
	return (
		(at.made.get(w.occurrence.relation)?.has(w.makes) ?? false) &&
		(w.makes !== "absent" || exposed(at, needs, written)) &&
		(at.made.get(h.occurrence.relation)?.has(h.makes) ?? false) &&
		exposed(at, needs, held) &&
		!witnessAt(at, law, needs, written, "update", () => false).held(held)
	)
}

/**
 * Where the served writes of the holders of the relation `o` reads (lineageAt) borrow the unit of the witness's written
 * row `written` (memberBorrows' upkept writes), where they hold `o` for a write of `written` that borrows that unit
 * exclusively at its key (MemberBorrows writeSites): for each holder, by name, the unit's place as the holder's fields
 * hold it, each key field at the holder's field that holds, in every derivation of `o`'s rows, the field of `o` of one
 * class with `written`'s field there. None where `written`'s relation sits in no declared unit, where `o`'s relation has
 * no lineage, where a call writes a holder by direct SQL, none of whose writes the borrow rules see, or where a key
 * field is of no class with a field of `o` every holder holds. A row of `o` the witness reads there, at `written`'s key,
 * then changes only by a served write of a holder at a row whose fields hold that key, which borrows the unit shared
 * there: while the write of `written` holds it, no other call changes that row, and the judge's read at COMMIT sees
 * every change of it that committed before.
 */
const upkeptPlaces = (
	at: BorrowInstallation,
	written: WitnessOccurrence,
	o: WitnessOccurrence
): ReadonlyMap<string, KeyPlace> | undefined => {
	const place = at.units.get(written.relation)
	const lineage = lineageAt(at, o)
	if (
		place === undefined ||
		lineage === undefined ||
		lineage.size === 0 ||
		![...lineage.keys()].every((h) => !at.made.has(h) || at.by(h)?.kind === "served")
	) {
		return undefined
	}
	const stored = place.fields.map((f) => {
		const c = written.fields.get(f.field)
		return c === undefined
			? undefined
			: [...o.fields].find(
					([field, d]) => d === c && [...lineage.values()].every((held) => held.has(field))
				)?.[0]
	})
	const places = new Map<string, KeyPlace>()
	for (const [holder, held] of lineage) {
		const fields = place.fields.flatMap((f, i): ReadonlyArray<UnitField> => {
			const field = stored[i]
			const by = field === undefined ? undefined : held.get(field)
			return by === undefined ? [] : [{ key: f.key, field: by }]
		})
		if (!isNonEmpty(fields) || fields.length !== place.fields.length) {
			return undefined
		}
		places.set(holder, { lock: unitKey(place).lock, fields })
	}
	return places
}

/**
 * Whether the witness `needs` of `law` holds at no write of its occurrence `mine`, by the founding of the sealed unit U
 * that occurrence's row sits in: `mine` is a row the write makes present of a relation under U, and another occurrence
 * `n` the witness needs present is of a relation C that references or contains a relation T under U, each of U's key
 * fields at T's column paired with a column of C of one class with `mine`'s field holding that key field. Every served
 * write of a row under U at a key is the transaction that founds U there, which the seal refuses where any row under U at
 * the key is committed (physical/ddl/seal.ts), so no row of T at the key is committed before the founding commits, and
 * another call's row of C there follows the founding, in one of two ways. An immediate foreign key of C (facts.ts
 * Reference `checked`) passes only once the founding has committed, at the end of the statement that writes the row,
 * before that call's judge runs, so its judge sees the founding's rows. A whole declared containment (facts.ts
 * WholeContainment) checked at COMMIT alone proves nothing by itself, since the judge, armed by the call's first capture
 * (physical/ddl/rules.ts), may run before it at a snapshot that misses a founding then committed; it holds where every
 * served write of C borrows U shared at the key, the upkept arm's borrow (takeUpkept, upkeepRelied, upkeptPlaces), read
 * here by the same predicates that take it: a call that borrows after the founding waits for its COMMIT, so its judge
 * sees the founding's rows, and one that borrows before it holds the founding off until it ends, finding no row of T at
 * the key at its COMMIT, so the containment refuses it. The call's own rows of C at this write are judged by its write of
 * C in turn (lawFaults judges each written relation's occurrence). One proof for every insert of a row under U a
 * statement makes, of a base fact and of a relation read as another's copy alike (lawFaults): a sealed unit's relations
 * are closed, so its founding only inserts.
 */
const foundingBars = (
	at: BorrowInstallation,
	law: TriggerLaw,
	needs: ReadonlyArray<Need>,
	mine: number
): boolean => {
	const written = defined(needs[mine], "the written row's occurrence")
	const place = at.units.get(written.occurrence.relation)
	if (written.makes !== "present" || place === undefined || !at.sealed.has(place.unit)) {
		return false
	}
	const classOf = new Map(
		place.fields.map((f) => [f.key, written.occurrence.fields.get(f.field)] as const)
	)
	/** Whether pairs `pairs` of occurrence `n`'s relation into `target` hold U's founded key at `mine`'s classes. */
	const founds = (n: Need, target: string, pairs: ReadonlyArray<ReferencePair>): boolean => {
		const to = at.units.get(target)
		return (
			to?.unit === place.unit &&
			to.fields.every((f) => {
				const k = classOf.get(f.key)
				const pair = pairs.find((p) => p.to === f.field)
				return k !== undefined && pair !== undefined && n.occurrence.fields.get(pair.from) === k
			})
		)
	}
	return needs.some((n, i) => {
		if (i === mine || n.makes !== "present") {
			return false
		}
		const facts = at.relations.get(n.occurrence.relation)
		return (
			(facts?.references ?? []).some(
				(r) => r.checked === "immediate" && founds(n, r.relation, r.pairs)
			) ||
			((facts?.containments ?? []).some((c) => founds(n, c.to, c.pairs)) &&
				at.by(n.occurrence.relation)?.kind === "served" &&
				upkeepRelied(at, law, needs, mine, i) &&
				upkeptPlaces(at, written.occurrence, n.occurrence)?.has(n.occurrence.relation) === true)
		)
	})
}

/**
 * Whether occurrence `h`, a row present at the write's judge, the written row or one the write holds, reads the sealed
 * unit `o` sits in at `o`'s key: `h` holding each of the unit's key fields' classes of `o` in a field of its own, so the
 * law reads `o` at the unit key bound to `h`'s fields, or `h` referencing a row of it there by a foreign key whose
 * columns hold the unit's key fields, each of one class with `o`'s. A sealed unit's rows at a key are every row its
 * founding inserted, in one transaction that holds the unit there exclusively, and none changes after: the judge's read
 * finds them all or, before the founding commits, none, so `o`'s row is there or not, whichever call writes.
 */
const founds = (at: BorrowInstallation, h: WitnessOccurrence, o: WitnessOccurrence): boolean => {
	const place = at.units.get(o.relation)
	if (place === undefined || !at.sealed.has(place.unit)) {
		return false
	}
	const key = new Map(place.fields.map((f) => [f.key, o.fields.get(f.field)] as const))
	const held = new Set(h.fields.values())
	if ([...key.values()].every((c) => c !== undefined && held.has(c))) {
		return true
	}
	return (at.relations.get(h.relation)?.references ?? []).some((r) => {
		const target = at.units.get(r.relation)
		return (
			target?.unit === place.unit &&
			target.fields.every((f) => {
				const c = key.get(f.key)
				return (
					c !== undefined && r.pairs.some((p) => p.to === f.field && h.fields.get(p.from) === c)
				)
			})
		)
	})
}

/**
 * Whether a row of occurrence `from` references the row of occurrence `to` by a foreign key at a whole
 * declared key of `to`'s relation, each column it references of one class with the column that references it.
 */
const refersTo = (
	at: BorrowInstallation,
	from: WitnessOccurrence,
	to: WitnessOccurrence
): boolean =>
	(at.relations.get(from.relation)?.references ?? []).some((r) => {
		const target = at.relations.get(to.relation)
		return (
			r.relation === to.relation &&
			target !== undefined &&
			keyIn(
				target,
				r.pairs.map((p) => p.to)
			) !== undefined &&
			r.pairs.every((p) => {
				const c = from.fields.get(p.from)
				return c !== undefined && c === to.fields.get(p.to)
			})
		)
	})

/**
 * A foreign key as its rows carry it (carryReference), apart from the key as stated (facts.ts Reference): its
 * referenced relation; each pair with each side read as the field it carries (`pairs`); and each field of the
 * referenced relation its referenced columns' guards pin (`pins`). A stated key is never read as a carried one, nor a
 * carried one as stated: neither has the other's fields.
 */
interface CarriedReference {
	readonly relation: string
	readonly pairs: ReadonlyArray<ReferencePair>
	readonly pins: ReadonlyMap<string, TargetPin>
}

/**
 * What the guards of a carried foreign key's referenced law columns hold a field of its target at (CarriedReference
 * `pins`): `constant`, one constant every guard that pins it pins it at (facts.ts PinnedField), so every row the key
 * references holds the field there; or `conflict`, two guards pinning it at different constants, which no row holds
 * both of, so the key references no row and its check binds the field only where a referencing field carries it.
 */
type TargetPin =
	| { readonly kind: "constant"; readonly constant: PinnedField["constant"] }
	| { readonly kind: "conflict" }

/**
 * The foreign key from `relation` into `target` at `pairs` as its rows carry it (CarriedReference): each referencing
 * column, and each column of the target it references, a law column PostgreSQL generates from one field of its row
 * (facts.ts GeneratedLawColumn), a selected side's `CASE WHEN φ THEN f END` or `f` itself, read as that field, which it
 * equals wherever PostgreSQL checks the key: a NULL referencing column checks nothing (a selected side's key references
 * its target only where its row is selected), and a referenced row whose law column equals a value holds its field at
 * that value (a selected target's key, a tagged PERIOD foreign key's, is referenced only where its row is selected).
 * And each field the referenced law columns' guards pin, at the constant they pin it at: a referenced row holds a value
 * there only where its guard holds.
 */
const carryReference = (
	at: BorrowInstallation,
	relation: string,
	target: string,
	pairs: ReadonlyArray<ReferencePair>
): CarriedReference => {
	const from = at.generated.get(relation)
	const to = at.generated.get(target)
	const pins = new Map<string, TargetPin>()
	for (const p of pairs) {
		for (const pin of to?.get(p.to)?.pins ?? []) {
			const prev = pins.get(pin.field)
			pins.set(
				pin.field,
				prev === undefined ||
					(prev.kind === "constant" &&
						canonicalTextOf(prev.constant) === canonicalTextOf(pin.constant))
					? { kind: "constant", constant: pin.constant }
					: { kind: "conflict" }
			)
		}
	}
	return {
		relation: target,
		pairs: pairs.map((p) => ({
			from: from?.get(p.from)?.field ?? p.from,
			to: to?.get(p.to)?.field ?? p.to
		})),
		pins
	}
}

/**
 * A row a write writes, as writtenRow reads it: `inserted`, the row an INSERT makes, which no read finds, holding what
 * it assigns (`sets`, WriteFact `sets`) and what its arbitration binds; `updated`, the row an update makes of each row
 * its read finds, that row with what it assigns; or `removed`, the row its read finds as it finds it, which a delete
 * removes and an update replaces.
 */
type WrittenRow = MadeRow | { readonly kind: "removed" }

/** A row a write makes present (WrittenRow `inserted` or `updated`), with what it assigns there. */
interface MadeRow {
	readonly kind: "inserted" | "updated"
	readonly sets: ReadonlyArray<FieldAssigned>
}

/**
 * Each row write `w` writes (WrittenRow) with what it makes of it (seals.ts Made): an insert's row present, a delete's
 * absent, and an update's both, the row it makes present and the row it finds absent.
 */
const writtenRows = (
	w: WriteFact
): ReadonlyArray<{ readonly makes: Made; readonly row: WrittenRow }> => {
	switch (w.op) {
		case "insert":
			return [{ makes: "present", row: { kind: "inserted", sets: w.sets } }]
		case "update":
			return [
				{ makes: "present", row: { kind: "updated", sets: w.sets } },
				{ makes: "absent", row: { kind: "removed" } }
			]
		case "delete":
			return [{ makes: "absent", row: { kind: "removed" } }]
	}
}

/** The row write `w` makes present (writtenRows), none for a delete, which makes none. */
const madeRow = (w: WriteFact): MadeRow | undefined =>
	writtenRows(w).flatMap(({ row }) => (row.kind === "removed" ? [] : [row]))[0]

/**
 * The row `row` of a write, as the read `site` that finds its rows binds it at `fields` and the fields it binds
 * (memberBorrows' foreign key checks and borrowedAt). The row it removes is the row the read finds. The row it makes
 * holds each field it assigns (MadeRow `sets`) at its assigned value, none where that value is `unbound`, with no law
 * column whose value reads an assigned field (facts.ts GeneratedLawColumn `reads`, its guard's among them) bound to
 * what the read bound it to, since PostgreSQL computes it again from the row the write makes; every other field as the
 * row the read finds holds it. Of the row the read finds, each of
 * `fields` the read does not bind is that row's own (ReadBinding `stored` at the read itself, at its place `index`),
 * which the read fixes where it is a point lookup at a key the call holds, a held or learned site; an INSERT finds no
 * row, so the row it makes holds only what it assigns and what its arbitration binds. The read itself, where neither
 * changes a field.
 */
const writtenRow = (
	at: BorrowInstallation,
	row: WrittenRow,
	site: PlacedSite,
	fields: ReadonlyArray<string>
): SiteRead => {
	const sets = row.kind === "removed" ? [] : row.sets
	const setFields = new Set(sets.map((s) => s.field))
	const assigned = new Set([
		...setFields,
		...(at.relations.get(site.read.relation)?.generated ?? []).flatMap((g) =>
			g.reads.some((f) => setFields.has(f)) ? [g.column] : []
		)
	])
	const kept = site.read.bound.filter((b) => !assigned.has(b.field))
	const held = new Set([...assigned, ...kept.map((b) => b.field)])
	const found =
		row.kind === "inserted"
			? []
			: [...new Set(fields)].flatMap((field): ReadonlyArray<FieldBinding> =>
					held.has(field)
						? []
						: [{ field, by: { kind: "stored", at: { uses: [], read: site.index, field } } }]
				)
	if (!isNonEmpty(sets) && !isNonEmpty(found)) {
		return site
	}
	const bound = [
		...sets.flatMap((s): ReadonlyArray<FieldBinding> =>
			s.by.kind === "bound" ? [{ field: s.field, by: s.by.binding }] : []
		),
		...kept,
		...found
	].toSorted((a, b) => compareStrings(a.field, b.field))
	return {
		read: { ...site.read, bound },
		reads: site.reads
	}
}

/**
 * The place `place`, a referenced relation's in its unit, declared or derived (KeyPlace), as a carried foreign key `r`
 * into it carries it to the referencing relation: each of the unit's key fields at the first referencing field that
 * references the field holding it; none where some key field is held at a field the key references from none. The
 * groups of the referencing rows (parentPlace) lie there.
 */
const referencingPlace = (place: KeyPlace, r: CarriedReference): KeyPlace | undefined => {
	const fields = wholeOf(place.fields, (f): UnitField | undefined => {
		const pair = r.pairs.find((p) => p.to === f.field)
		return pair === undefined ? undefined : { key: f.key, field: pair.from }
	})
	return fields === undefined ? undefined : { lock: place.lock, fields }
}

/**
 * One key field of the place a foreign key's check finds its referenced row at (checkedPlace): `carried`, at the
 * referencing field that references the field holding it; or `pinned`, at the constant the referenced columns' guards
 * pin the field holding it at (CarriedReference `pins`), the one value a row the key references holds there.
 */
type CheckedField =
	| { readonly kind: "carried"; readonly key: string; readonly field: string }
	| {
			readonly kind: "pinned"
			readonly key: string
			readonly constant: PinnedField["constant"]
	  }

/**
 * Where the check of a carried foreign key `r` into the place `place` of its referenced relation's unit finds its
 * referenced row (CheckedField): each of the unit's key fields at the first referencing field that references the
 * field holding it, else where the referenced columns' guards pin that field, at the constant; none where a key field
 * is neither, or pinned at two constants and carried by no field. A foreign key check of a changed unit's row, which a delete and an insert at one
 * key in one transaction refuse where it waited on the old row, is held where the write holds that unit at its written
 * row's fields (heldCheck); else the call borrows the unit shared at the key the written row binds there, its pinned
 * fields at their constants (memberBorrows), so no other call changes the row while the check reads it, and it is a
 * fault only where that binds no key: a composite key one of whose fields the referencing row carries and another a
 * selected target's guard pins is bound at both.
 */
const checkedPlace = (
	place: KeyPlace,
	r: CarriedReference
):
	| { readonly lock: BorrowLock; readonly fields: NonEmptyReadonlyArray<CheckedField> }
	| undefined => {
	const fields = wholeOf(place.fields, (f): CheckedField | undefined => {
		const pair = r.pairs.find((p) => p.to === f.field)
		if (pair !== undefined) {
			return { kind: "carried", key: f.key, field: pair.from }
		}
		const pin = r.pins.get(f.field)
		return pin?.kind === "constant"
			? { kind: "pinned", key: f.key, constant: pin.constant }
			: undefined
	})
	return fields === undefined ? undefined : { lock: place.lock, fields }
}

/**
 * The field of the row a write makes that holds a pinned key field `key` of a check's place (CheckedField `pinned`):
 * a name no relation's field or law column takes, a space standing in neither a declared name (core/identity.ts
 * parseNameCharacters) nor a law column's identifier, which the row holds at the pinned constant, so the place binds it
 * as it binds any field the write assigns.
 */
const pinnedField = (key: string): string => `pinned ${key}`

/**
 * Whether a carried foreign key `r` of a relation that holds the unit `from` at its fields (writtenPlaces) references
 * `to`, its target's place, at the key the write holds: both of one unit, and each of the unit's key fields the target
 * holds at a field the key references from the field the written relation holds that same key field at.
 */
const heldCheck = (from: KeyPlace, r: CarriedReference, to: KeyPlace): boolean =>
	sameLock(from.lock, to.lock) &&
	to.fields.every((f) => {
		const held = from.fields.find((e) => e.key === f.key)
		return held !== undefined && r.pairs.some((p) => p.to === f.field && p.from === held.field)
	})

/**
 * Each of `xs` as `f` maps it, none where `f` maps one to none: a place whose every key field a mapping holds, or no
 * place.
 */
const wholeOf = <A, B>(
	xs: NonEmptyReadonlyArray<A>,
	f: (x: A) => B | undefined
): NonEmptyReadonlyArray<B> | undefined => {
	const ys = xs.flatMap((x) => {
		const y = f(x)
		return y === undefined ? [] : [y]
	})
	return ys.length === xs.length && isNonEmpty(ys) ? ys : undefined
}

/**
 * The lock kinds the judge borrows at COMMIT (physical/ddl/rules.ts judgeBorrows): each declared unit a stored relation
 * of `upkeeps` is kept under (analysis/theory/theory.ts upkeeps), by name, which every write of one of its holders' rows
 * borrows there exclusively.
 */
const judgeLocks = (
	upkeeps: ReadonlyArray<{ readonly stored: { readonly declared: { readonly unit: string } } }>
): ReadonlyArray<BorrowLock> =>
	[...new Set(upkeeps.map((u) => u.stored.declared.unit))]
		.toSorted(compareStrings)
		.map((unit): BorrowLock => ({ kind: "unit", unit }))

/**
 * The classes of the lock kinds `ranked`, in their order's rank order (core/certificate.ts LockOrder `ranked`), drafted
 * from `history`, the previous installation's (LockClasses): each kind `history` numbers keeps its class, each other
 * takes the next class past every class minted before, in rank order, and a class no kind of `ranked` keeps is a hole,
 * as an unordered roster's codes are drafted (ir/cells.ts rosterCodes). So a kept kind's class depends on no other kind
 * and on no order, and a fresh installation's classes are its ranks, the numbers an installation named its ids by
 * before classes were recorded (core/crossing.ts classesFromRanks); or, where the history would pass the classes a lock
 * id holds (write/borrow/lock.ts classBits), its refusal.
 */
export const lockClasses = (
	history: LockClasses,
	ranked: ReadonlyArray<BorrowLock>
): Result.Result<LockClasses, CompileError> => {
	const drafted = rosterCodes(history, new Map(), {
		order: "unordered",
		handles: ranked.map(lockName)
	})
	if (!drafted.ok) {
		return defect("an unordered roster's codes hold any order of its handles")
	}
	return drafted.value.length <= 2 ** classBits
		? Result.ok(drafted.value)
		: Result.err(
				unsupportedBy(SourceLoc("the installation's lock classes", []), {
					kind: "analysis",
					gap: { kind: "lockClasses", minted: drafted.value.length, holds: 2 ** classBits }
				})
			)
}

/**
 * The class of `lock` among `classes` (core/certificate.ts LockClasses), or none where they number no such kind.
 */
const classOf = (classes: LockClasses, lock: BorrowLock): number | undefined => {
	const name = lockName(lock)
	const at = classes.findIndex((slot) => slot.kind === "live" && slot.handle === name)
	return at < 0 ? undefined : at
}

/**
 * The facts of `lock` under `order` (core/certificate.ts LockOrder), each as the int8 a statement reads of it
 * (lower/conservative/types.ts LockFact): its key prefix (core/certificate.ts keyPrefix) and its rank; none where
 * the order does not hold it.
 */
export const lockFacts = (
	order: LockOrder,
	lock: BorrowLock
): { readonly [F in LockFact]: bigint } | undefined => {
	const name = lockName(lock)
	const rank = order.ranked.findIndex((l) => lockName(l) === name)
	const lockClass = classOf(order.classes, lock)
	return rank < 0 || lockClass === undefined
		? undefined
		: {
				prefix: keyPrefix(lockClass),
				rank: BigInt(rank)
			}
}

/**
 * Each class's rank under `order` (core/certificate.ts LockOrder), by class: a live class's kind's place in `ranked`,
 * which holds every kind the classes number, and a hole's `ranked.length`, past every rank, which no lock is of.
 */
export const ranksByClass = (order: LockOrder): ReadonlyArray<number> => {
	const rank = new Map(order.ranked.map((l, at) => [lockName(l), at] as const))
	return order.classes.map((slot) =>
		slot.kind === "live"
			? defined(rank.get(slot.handle), "a rank of every kind the classes number")
			: order.ranked.length
	)
}

/**
 * The lock kinds a call may escalate, in name order: each unit of `units` declared bulk (unit(name, heading, "bulk"), ir/desc.ts
 * UnitBorrows `bulk`), by its name (lockName). A call borrowing such a kind takes its kind's own lock
 * (write/borrow/lock.ts kindOfId) shared before its keys, or exclusive in their place where its keys pass its budget
 * (write/borrow/function.ts), so no call holds more of the server's lock table than max_locks_per_transaction however
 * many keys it borrows. Every other unit, a derived unit and a series take their keys alone, as many as the call
 * states or finds.
 */
export const escalableKinds = (
	units: ReadonlyMap<string, { readonly borrows: UnitBorrows }>
): ReadonlyArray<BorrowLock> =>
	[...units.entries()]
		.filter(([, u]) => u.borrows === "bulk")
		.map(([unit]) => unit)
		.toSorted(compareStrings)
		.map((unit): BorrowLock => ({ kind: "unit", unit }))

/**
 * The one order every call of an installation takes its locks in (core/certificate.ts LockOrder): over `members`, every
 * served write's borrows, each by its login, role and member, and the judge's kinds of the model's `upkeeps`
 * (judgeLocks), which no edge of the judge's own constrains (lockOrder); then every declared unit and every declared
 * series of the model's owned schema, and every derived unit of `derived`'s relations (program/isolation/input.ts
 * derivedUnitRelations), it does not place yet, by name, after them: a kind no member borrows has no edge, so any place
 * keeps the order acyclic, and after the ordered kinds by name is one place, so a write compiled beside the served
 * ones, a test's ChangeSet or an ad-hoc one, borrows any declared unit, series or derived unit at a rank. Or the cycle its edges need
 * (LockOrderCycle). Every kind it ranks has its class, drafted from `history`, the previous installation's classes
 * (lockClasses), which no rank reads. Certification ranks the served writes under it, and the installation its judge's
 * locks.
 */
export const installationOrder = (
	model: {
		readonly theory: {
			readonly upkeeps: ReadonlyArray<{
				readonly stored: { readonly declared: { readonly unit: string } }
			}>
		}
		readonly owned: {
			readonly units: ReadonlyMap<string, { readonly borrows: UnitBorrows }>
			readonly statements: ReadonlyArray<StatedStatement>
		}
	},
	members: ReadonlyArray<BorrowsAt>,
	derived: ReadonlyArray<string>,
	history: LockClasses
): Result.Result<LockOrder, CompileError> =>
	Result.flatMap(
		Result.mapError(lockOrder(members, judgeLocks(model.theory.upkeeps)), (cycle) =>
			CompileError.make({
				_tag: "LockOrderCycle",
				at: SourceLoc("the installation's served writes", []),
				cycle
			})
		),
		(order): Result.Result<LockOrder, CompileError> => {
			const placed = new Set(order.map(lockName))
			const declared = [
				...[...model.owned.units.keys()].map((unit): BorrowLock => ({ kind: "unit", unit })),
				...model.owned.statements.flatMap(({ statement: s }): ReadonlyArray<BorrowLock> =>
					s.kind === "series" ? [{ kind: "series", relation: s.relation }] : []
				)
			]
			const ranked = [
				...order,
				...[...declared, ...derived.map((relation): BorrowLock => ({ kind: "rows", relation }))]
					.filter((lock) => !placed.has(lockName(lock)))
					.toSorted((a, b) => compareStrings(lockName(a), lockName(b)))
			]
			return Result.map(lockClasses(history, ranked), (classes) => ({
				ranked,
				classes,
				escalable: escalableKinds(model.owned.units)
			}))
		}
	)
