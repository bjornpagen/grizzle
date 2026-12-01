/**
 * The borrow rules a change member is proven by at READ COMMITTED, one member at a time (memberBorrows), and the one
 * order every call takes its locks in, over every member of an installation (lockOrder). No member's verdict reads
 * another's: an installation's facts (BorrowInstallation, built once from the IR) say which unit each relation's rows
 * sit under and what any role may do to each relation, and a member's own facts (analysis/isolation/facts.ts) say what
 * it reads and writes.
 *
 * The rules:
 *
 * - A write. An update or a delete of a relation is admitted only inside a unit: the statement reads the rows it
 *   changes at the unit's whole key, bound to the call (KeySource), so the call borrows the unit exclusively there. An
 *   insert into a unit's relation borrows the unit exclusively at the key its arbitration binds. An insert into a
 *   relation outside every unit is an insert-only append: no role updates or deletes the relation, and its
 *   arbitration, a read of mode `arbiter` sealed at a whole declared key, is decided by PostgreSQL's unique check.
 * - A read. A read of a unit's rows binding the unit's whole key is held, whatever its shape: negated, counted, one
 *   group per own row, the call borrowing the unit shared there (or exclusively, where it writes it at that key); one
 *   binding no unit key is sealed as a read outside every unit is, or a fault: an arbitration of a whole declared key of
 *   an insert-only relation, a key across units such as a UNIQUE over no unit field, is decided by PostgreSQL's unique
 *   check whatever unit a writer holds, and a relation no role writes changes under no call. It
 *   binds the key by bindings the call holds before its first snapshot (core/certificate.ts KeySite `bound`), a stored
 *   row's field bound to one among them; or by the fields of the row one other read finds, in its body or a query CTE's
 *   its body reads (facts.ts Binding `stored` `uses`), a positive point lookup at a whole declared key bound so, or by
 *   the columns of rows such lookups find in turn (a chain, core/certificate.ts FoundKey): of an immutable fact or a
 *   relation no role writes (`learned`), or of a unit's rows at that unit's whole key (`held`), the call borrowing that
 *   unit shared there too, before the unit the lookup keys. A
 *   read of the call's own rows, of a relation no role writes, an arbitration and a read of a row an arbitration
 *   fixed are sealed (certify.ts ReadSeal). Outside every unit, a positive whole-key or counted read of an
 *   insert-only relation is an immutable fact, gated (below), its key bound to values the call holds once before its
 *   first snapshot: parameters, context fields, constants, or the fields of a learned lookup's row (factSeal); a negated or counted read, or an arbitration of no whole
 *   key, of a relation a role inserts reads an absence no lock holds; and any other read of rows another call can
 *   write reads them without a borrow.
 * - The gate, for the immutable facts a member reads outside every unit: every row a write writes is joined with each
 *   such fact its statement reads, and, after a statement that read one, with a row its call wrote; and no such fact is
 *   first read after a write. A fact it misses then makes it write nothing, so its history is the one where it ran
 *   before the fact's writer, whatever later statement saw that writer's commit.
 * - A law a trigger holds. Of every witness a write breaks (certify.ts breaksAt), every occurrence but the written row
 *   is one no role's write can make true (certify.ts madeBy), or one the write holds (lawFaults' WitnessAt): a row of a
 *   unit the write borrows exclusively at the key the witness ties to the written row's (a whole rule's declared unit,
 *   facts.ts LawHolding `unit`, or the written row's own unit, analysis/theory/query.ts WitnessOccurrence `fields`), which
 *   every other write of it there borrows too, so the judge's read at COMMIT sees every write of it that committed
 *   before and none can commit until it ends; or an insert-only row such a row references by an immediate foreign key,
 *   present before it was written and never changed; or any row of a sealed unit such a row shows founded at the
 *   key the witness ties to it, every row of which its founding committed at once. A witness one of whose other occurrences references an inserted
 *   row so is that occurrence's writer's to judge: it writes only after the row is committed, held by these rules.
 * - Foreign keys are PostgreSQL's own, checked at READ COMMITTED by row locks on both sides: a referencing check finds
 *   its row and holds it, or refuses its call. A check of a unit's row some role updates or deletes, where a delete and
 *   an insert at one key in one transaction refuse a check that waited on the old row, is a read of the unit, held where
 *   the written row sits in that unit and its key references the unit key it holds, which the write borrows exclusively.
 *
 * Every site a member reads, writes or checks takes a borrow, needs none, or is a fault (BorrowFault): memberBorrows
 * is total, so a write's compile places the borrows it proves and certification reports every fault, grouped by cause.
 * The order every call takes its locks in, over every member's borrows (core/certificate.ts LockOrder), is the least
 * by name of those that rank each lock a call borrows in flight before each it borrows at the judge, and the `under`
 * of each held lookup a site reads, its own and each its key is found by in turn, before the lock it keys
 * (lockOrder); an installation whose members need a cycle has none.
 */
import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import {
	bodyAt,
	breaksAt,
	cascaded,
	keyIn,
	madeBy,
	type Made,
	type PlacedRead,
	permitted,
	type ReadSeal,
	readsUnder,
	type SealOfRead,
	type SealView,
	sealOf
} from "#compiler/analysis/isolation/certify.ts"
import {
	bindingText,
	type CteUse,
	type FieldBinding,
	type MemberFacts,
	type ReadFact,
	type Reference,
	type RelationFacts,
	type StatementFacts,
	type TriggerLaw,
	type WriteFact
} from "#compiler/analysis/isolation/facts.ts"
import type { Witness, WitnessOccurrence } from "#compiler/analysis/theory/query.ts"
import type {
	Borrow,
	BorrowLock,
	FoundKey,
	KeyField,
	KeySite,
	KeySource,
	LockOrder,
	LookupSite
} from "#compiler/core/certificate.ts"
import { compareStrings } from "#compiler/core/order.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"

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

/** The relation's fields that hold a unit's key, in the key's order. */
const heldBy = (place: UnitPlace): NonEmptyReadonlyArray<string> =>
	mapNonEmpty(place.fields, (f) => f.field)

/**
 * An installation as the borrow rules read it, built once from the IR (borrowInstallation): every relation's facts; the
 * unit each relation that sits in one sits under, a stored relation's by its theory's unit as a stored one's (D11), one
 * map every reader reads membership from; and what roles may make of each relation (Made), by their grants and the
 * updates those grants carry by ON UPDATE CASCADE, and a stored relation's rows as its holders' writers make them, none
 * for a relation no role writes: present, and absent too unless its unit is sealed, whose holders' rows at a key never
 * change once its founding commits, so the upkeep there only ever inserts.
 */
export interface BorrowInstallation {
	readonly relations: ReadonlyMap<string, RelationFacts>
	readonly units: ReadonlyMap<string, UnitPlace>
	readonly made: ReadonlyMap<string, ReadonlySet<Made>>
	/** Whether some role updates or deletes the relation, so a row of it, once committed, may change. */
	readonly changed: ReadonlySet<string>
	/**
	 * The units sealed at founding (schema/own.ts SealedUnit), by name: every row of each at a key is inserted by the one
	 * transaction that founds it there, so once any row of it at a key is committed every row there is, and none changes.
	 */
	readonly sealed: ReadonlySet<string>
}

/**
 * The installation's borrow facts (BorrowInstallation) from each relation's facts, every role's privileges, the units
 * the IR declares by relation, and the stored relations (D11), whose rows the judge deletes and inserts again at a unit
 * as its holders change, so each is changed and made present and absent by its writers whatever the grants say, but
 * one under a sealed unit (`sealed`), which its founding's upkeep alone writes, once, by inserts.
 */
export const borrowInstallation = (
	relations: ReadonlyMap<string, RelationFacts>,
	privileges: ReadonlyArray<ReadonlyMap<string, ReadonlySet<TablePrivilege>>>,
	units: ReadonlyMap<string, UnitPlace>,
	stored: ReadonlySet<string>,
	sealed: ReadonlySet<string>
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
	const updated = new Set<string>()
	for (const grants of privileges) {
		for (const [relation, held] of grants) {
			for (const p of held) {
				const op = permitted(p)
				if (op !== undefined) {
					note(relation, op)
				}
				if (op === "update") {
					updated.add(relation)
				}
			}
		}
	}
	for (const relation of cascaded(relations, updated)) {
		note(relation, "update")
	}
	for (const relation of stored) {
		note(relation, "insert")
		const unit = units.get(relation)?.unit
		if (unit === undefined || !sealed.has(unit)) {
			note(relation, "delete")
		}
	}
	return { relations, units, made, changed, sealed }
}

/** The installation as certify.ts's seals read it: a relation no role writes is unwritten, one no role changes insert-only. */
const sealView = (at: BorrowInstallation): SealView => ({
	relations: at.relations,
	writers: {
		unwritten: (relation) => !at.made.has(relation),
		insertOnly: (relation) => !at.changed.has(relation)
	}
})

/** The site of a fault in a member's flight: a statement by its place, and the relation it reads, writes or checks. */
export interface FaultSite {
	readonly statement: number
	readonly relation: string
}

/**
 * Why a site of a member is not proven:
 *
 * - `update`, `delete`: it changes rows of a relation outside every unit;
 * - `insert`: it inserts into a relation outside every unit that some role updates or deletes, so no append there is
 *   decided by its key alone;
 * - `key`: it reads or writes a unit's rows at no key it can borrow: the unit's key fields are not all bound to the
 *   call's bindings (`missing`, the unit's fields it does not bind);
 * - `borrow`: it reads rows another call can write, outside every unit, by no whole key of an immutable fact;
 * - `absence`: it reads the absence or a count of a relation a role inserts, outside every unit, or arbitrates no
 *   whole declared key of it (`mode`);
 * - `gate`: a write of it is not joined with an immutable fact its statement reads, or follows a statement that read
 *   one without a row its call wrote, or comes before a fact the member reads only later (`why`);
 * - `law`: a law a trigger holds over a relation it writes reads another occurrence some role can make true;
 * - `check`: its foreign key check reads a unit's row some role changes at no key it borrows.
 */
export type BorrowFault = FaultSite &
	(
		| { readonly kind: "update" | "delete" | "insert" }
		| {
				readonly kind: "key"
				readonly unit: string
				readonly missing: NonEmptyReadonlyArray<string>
		  }
		| { readonly kind: "borrow"; readonly detail: string }
		| { readonly kind: "absence"; readonly mode: ReadFact["mode"] }
		| { readonly kind: "gate"; readonly why: "unjoined" | "unowned" | "early" }
		| { readonly kind: "law"; readonly law: string; readonly occurrence: string }
		| { readonly kind: "check"; readonly unit: string }
	)

/** A member's proof: the borrows every site it proves takes, and every site it does not prove. */
export interface MemberBorrows {
	readonly borrows: ReadonlyArray<Borrow>
	readonly faults: ReadonlyArray<BorrowFault>
}

/** A unit key as a read binds it: a place the call holds whole keys of the unit (KeySite), or the fields it leaves. */
type KeyBinding =
	| { readonly kind: "site"; readonly site: KeySite }
	| { readonly kind: "missing"; readonly fields: NonEmptyReadonlyArray<string> }

/**
 * How a body's stored bindings reach the reads they name (Binding `stored`): the reads of the body that use `use` of
 * the body whose reads are `reads` reads, an instance of a query CTE of its statement; none for a body of no statement of
 * the member, or a use it does not make. Every instance of one query CTE's walk holds one list of reads (facts.ts
 * CteFacts), and each of its uses reaches an instance of one walk whichever instance reads it, so a body's reads name it.
 */
type Reach = (reads: ReadonlyArray<ReadFact>, use: number) => ReadonlyArray<ReadFact> | undefined

/** The bodies of a member's statements, each by its reads (Reach). */
const reachOf = (member: MemberFacts): Reach => {
	const bodies = new Map<
		ReadonlyArray<ReadFact>,
		{ readonly uses: ReadonlyArray<CteUse>; readonly statement: StatementFacts }
	>()
	for (const statement of member.statements) {
		for (const body of [statement, ...statement.ctes]) {
			bodies.getOrInsert(body.reads, { uses: body.uses, statement })
		}
	}
	return (reads, use) => {
		const body = bodies.get(reads)
		const cte = body?.uses[use]?.cte
		return body === undefined || cte === undefined ? undefined : body.statement.ctes[cte]?.reads
	}
}

/** The read a stored binding names from the body whose reads are `reads` (Binding `stored`), with its own body's reads;
 * none where its uses reach no body. */
const storedRead = (
	reach: Reach,
	reads: ReadonlyArray<ReadFact>,
	by: Extract<FieldBinding["by"], { readonly kind: "stored" }>
): SiteRead | undefined => {
	const body = by.uses.reduce<ReadonlyArray<ReadFact> | undefined>(
		(at, use) => (at === undefined ? undefined : reach(at, use)),
		reads
	)
	const read = body?.[by.read]
	return body === undefined || read === undefined ? undefined : { read, reads: body }
}

/**
 * What one field a read binds holds the unit key field at, from the body the read stands in (`reads`): a binding the call
 * holds before its first snapshot (KeySource) or a constant, a stored row's field bound to one included, as the
 * equality makes it the same value; or the field of the row another read of the statement finds (`lookup`), in its body
 * or a query CTE's it reaches (storedRead), the earliest such: where that row's field is bound in turn to another row's,
 * that row's, as the equality makes it the same value, the reads `seen` on the way apart, which closes a cycle of stored
 * bindings; none for any other. A constant keys no lock (KeySource holds none), so a unit key it binds is a key no site
 * holds.
 */
type FieldAt =
	| { readonly kind: "source"; readonly source: KeySource }
	| { readonly kind: "constant" }
	| { readonly kind: "lookup"; readonly lookup: SiteRead; readonly field: string }

const fieldAt = (
	reach: Reach,
	reads: ReadonlyArray<ReadFact>,
	by: FieldBinding["by"],
	seen: ReadonlySet<ReadFact>
): FieldAt | undefined => {
	switch (by.kind) {
		case "param":
		case "context":
		case "input":
			return { kind: "source", source: by }
		case "constant":
			return { kind: "constant" }
		case "stored": {
			const lookup = storedRead(reach, reads, by)
			if (lookup === undefined || seen.has(lookup.read)) {
				return undefined
			}
			const learned = lookup.read.group?.bound.find((b) => b.field === by.field)?.by
			const earlier =
				learned === undefined
					? undefined
					: fieldAt(reach, lookup.reads, learned, new Set([...seen, lookup.read]))
			return earlier ?? { kind: "lookup", lookup, field: by.field }
		}
		case "own":
		case "proposed":
			return undefined
	}
}

/**
 * Whether a field a read binds takes one value for the call before its first snapshot (fieldAt): a parameter, a
 * context's field, a constant, or the field of a row a learned point lookup finds (lookupSite `learned`),
 * which is the call's before any write; never an input's field, one per row.
 */
const onceAt = (
	at: BorrowInstallation,
	reach: Reach,
	reads: ReadonlyArray<ReadFact>,
	by: FieldBinding["by"]
): boolean => {
	const field = fieldAt(reach, reads, by, new Set())
	if (field === undefined) {
		return false
	}
	if (field.kind === "constant") {
		return true
	}
	if (field.kind === "source") {
		return field.source.kind !== "input"
	}
	return lookupSite(at, reach, field.lookup, [field.field], new Set())?.kind === "learned"
}

/**
 * A read outside every unit as the borrow rules seal it (certify.ts ReadSeal): its seal over the call's own values
 * (sealOf); and, where that leaves it unsealed, a point where it binds every field to one value for the call before
 * its first snapshot (onceAt), a learned lookup's field or a constant among them, and those fields hold a whole declared
 * key of an insert-only relation: its row there is an immutable fact, as at a key its parameters bind.
 */
const factSeal = (
	at: BorrowInstallation,
	reach: Reach,
	view: SealView,
	read: ReadFact,
	reads: ReadonlyArray<ReadFact>
): ReadSeal => {
	const seal = sealOf(view, read)
	const bound = read.group?.bound ?? []
	const facts = at.relations.get(read.relation)
	if (
		seal.kind !== "unsealed" ||
		read.mode === "arbiter" ||
		at.changed.has(read.relation) ||
		facts === undefined ||
		!bound.every((b) => onceAt(at, reach, reads, b.by))
	) {
		return seal
	}
	const key = keyIn(
		facts,
		bound.map((b) => b.field)
	)
	return key === undefined ? seal : { kind: "point", key }
}

/**
 * The text that names the group a read reads under the borrow rules (certify.ts GroupOfRead): its relation and each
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
	const bound = (read.group?.bound ?? []).map(({ field, by }) => {
		if (by.kind !== "stored") {
			return `${field}=${bindingText(by)}`
		}
		const lookup = storedRead(reach, reads, by)
		return `${field}=${
			lookup === undefined
				? bindingText(by)
				: `${groupText(reach, lookup.read, lookup.reads, within)}.${by.field}`
		}`
	})
	return `${read.relation}(${bound.join(",")})`
}

/**
 * What the call holds a field a lookup binds at, from the body the lookup stands in (`reads`): a binding it holds
 * before its first snapshot (KeySource), a stored row's field bound to one included (fieldAt); or the column of the row
 * another point lookup finds at a key site of its own (FoundKey), in turn (lookupSite), the lookups `seen` on the way
 * to it apart, which closes a cycle of stored bindings; none for a constant, which keys no lock, or any other.
 */
const keyValue = (
	at: BorrowInstallation,
	reach: Reach,
	reads: ReadonlyArray<ReadFact>,
	by: FieldBinding["by"],
	seen: ReadonlySet<ReadFact>
): KeySource | FoundKey | undefined => {
	const field = fieldAt(reach, reads, by, seen)
	if (field === undefined || field.kind === "constant") {
		return undefined
	}
	if (field.kind === "source") {
		return field.source
	}
	const site = lookupSite(at, reach, field.lookup, [field.field], seen)
	return site === undefined ? undefined : { kind: "found", site, column: field.field }
}

/** A read of a stored relation, and the reads of the body it stands in. */
interface SiteRead {
	readonly read: ReadFact
	readonly reads: ReadonlyArray<ReadFact>
}

/** A placed read as a SiteRead: its fact, and its body's reads. */
const siteOf = (member: MemberFacts, p: PlacedRead): SiteRead => {
	const s = member.statements[p.statement]
	const body = s === undefined ? undefined : bodyAt(s, p.at.cte)
	if (body === undefined) {
		defect("a placed read stands in a body of its member's statement")
	}
	return { read: p.read, reads: body.reads }
}

/**
 * The unit key a read binds at its relation's place in a unit (KeySite): each key field bound to a binding the call
 * holds (`bound`); or each bound to the field of the row one other read finds (storedRead) at a whole declared key it
 * binds to such bindings alone, a point lookup, `learned` where that row is an immutable fact or of a relation no role
 * writes, `held` where it is a unit's row the lookup binds the unit's whole key of, which the call so borrows; else the
 * key fields it leaves. A lookup read under the very unit it keys, its own or one its key is found by (heldWithin), is
 * no site: the call would take that unit at a key it learns only under the unit at another, an order no call can keep
 * (lockOrder's cycle of one), so the read leaves its key.
 */
const keyOf = (
	at: BorrowInstallation,
	reach: Reach,
	site: SiteRead,
	place: UnitPlace
): KeyBinding => {
	const fields = mapNonEmpty(place.fields, (f) => {
		const bound = site.read.group?.bound.find((b) => b.field === f.field)
		return {
			...f,
			at: bound === undefined ? undefined : fieldAt(reach, site.reads, bound.by, new Set())
		}
	})
	const missing = fields.flatMap((f) => (f.at === undefined ? [f.field] : []))
	if (isNonEmpty(missing)) {
		return { kind: "missing", fields: missing }
	}
	const sources = fields.flatMap((f) =>
		f.at?.kind === "source" ? [{ field: f.key, source: f.at.source }] : []
	)
	if (isNonEmpty(sources) && sources.length === fields.length) {
		return { kind: "site", site: { kind: "bound", fields: sources } }
	}
	const lookups = fields.flatMap((f) => (f.at?.kind === "lookup" ? [f.at] : []))
	const learned =
		isNonEmpty(lookups) &&
		lookups.length === fields.length &&
		lookups.every((l) => l.lookup.read === lookups[0].lookup.read)
			? lookupSite(
					at,
					reach,
					lookups[0].lookup,
					mapNonEmpty(lookups, (l) => l.field),
					new Set()
				)
			: undefined
	return learned === undefined ||
		heldWithin(learned).some((h) => h.under.kind === "unit" && h.under.unit === place.unit)
		? { kind: "missing", fields: heldBy(place) }
		: { kind: "site", site: learned }
}

/**
 * The lookup of `lookup` as a key site, its rows' `columns` the unit key's: `held` of a unit's rows it binds the
 * unit's whole key of, whatever its mode, since every write of a unit's rows borrows the unit exclusively, so no other
 * call inserts, changes or deletes one while the call holds it: one row at a whole declared key that covers the unit's
 * key, else the set of rows its fixed fields read there, each value found a key of its own, as an input's rows are;
 * `learned`
 * of an immutable fact or a relation no role writes, read positively where every probe above it is neutral (its base
 * mode), as the gate holds such a fact, the lookup's own placement judging whether they are; none where it binds no
 * whole declared key to what the call holds (keyValue: bindings, or the columns of rows other lookups find at key sites
 * of their own, a chain of lookups, each row fixed once the borrows before it are taken), or its row may change while
 * the call holds no borrow of it. `seen` are the lookups a chain has passed through to it, none of which it reads again.
 */
const lookupSite = (
	at: BorrowInstallation,
	reach: Reach,
	lookup: SiteRead,
	columns: NonEmptyReadonlyArray<string>,
	seen: ReadonlySet<ReadFact>
): LookupSite | undefined => {
	if (seen.has(lookup.read)) {
		return undefined
	}
	const within = new Set([...seen, lookup.read])
	const relation = lookup.read.relation
	const facts = at.relations.get(relation)
	const bound = (lookup.read.group?.bound ?? []).flatMap((b): ReadonlyArray<KeyField> => {
		const source = keyValue(at, reach, lookup.reads, b.by, within)
		return source === undefined ? [] : [{ field: b.field, source }]
	})
	const declared =
		facts === undefined
			? undefined
			: keyIn(
					facts,
					bound.map((b) => b.field)
				)
	const point = declared?.flatMap((field) => bound.filter((b) => b.field === field))
	const place = at.units.get(relation)
	if (place !== undefined) {
		const covers = (key: ReadonlyArray<KeyField>): boolean =>
			place.fields.every((f) => key.some((k) => k.field === f.field))
		const key = point !== undefined && covers(point) ? point : covers(bound) ? bound : undefined
		return key !== undefined && isNonEmpty(key)
			? { kind: "held", relation, key, columns, under: { kind: "unit", unit: place.unit } }
			: undefined
	}
	return point === undefined ||
		!isNonEmpty(point) ||
		at.changed.has(relation) ||
		lookup.read.base !== "positive"
		? undefined
		: { kind: "learned", relation, key: point, columns }
}

/** A borrow being gathered: its lock, its mode, and its key sites, each once by its text. */
interface Gathered {
	readonly lock: BorrowLock
	mode: Borrow["mode"]
	readonly keys: Map<string, KeySite>
}

/** Whether a placed read's seal needs no borrow: the call's own rows, a relation no role writes, an arbitration, or a
 * row an arbitration fixed. */
const sealed = (seal: ReadSeal): boolean =>
	seal.kind === "own" ||
	seal.kind === "unwritten" ||
	seal.kind === "arbiter" ||
	seal.kind === "arbitrated"

/** Whether a placed read is an immutable fact outside every unit: a whole-key or counted group of an insert-only
 * relation, read positively. */
const immutableFact = (p: PlacedRead): boolean =>
	p.mode === "positive" && (p.seal.kind === "point" || p.seal.kind === "counted")

/**
 * One member's proof under the borrow rules (the module's doc), over its facts and the installation's. Total: every
 * site is a borrow, needs none, or is a fault.
 */
export const memberBorrows = (member: MemberFacts, at: BorrowInstallation): MemberBorrows => {
	const view = sealView(at)
	const reach = reachOf(member)
	/** A read of a unit's rows at a key site seals as the call's own for placement: no other call writes them while
	 * the call holds the unit, so no probe above it reads a write another call may make. */
	const placementSeal: SealOfRead = (read, reads) => {
		const place = at.units.get(read.relation)
		return place !== undefined && keyOf(at, reach, { read, reads }, place).kind === "site"
			? { kind: "own" }
			: factSeal(at, reach, view, read, reads)
	}
	const { placed, fed } = readsUnder(
		{ seal: placementSeal, group: factGroup(reach) },
		at.relations,
		member
	)
	const faults: Array<BorrowFault> = []
	const gathered = new Map<string, Gathered>()
	const take = (unit: string, mode: Borrow["mode"], site: KeySite): void => {
		const held = gathered.getOrInsertComputed(unit, () => ({
			lock: { kind: "unit", unit },
			mode,
			keys: new Map()
		}))
		if (mode === "exclusive") {
			held.mode = "exclusive"
		}
		held.keys.set(siteText(site), site)
		for (const lookup of heldWithin(site)) {
			const under = at.units.get(lookup.relation)
			if (under !== undefined) {
				take(under.unit, "shared", { kind: "bound", fields: siteUnder(lookup, under) })
			}
		}
	}
	/** The unit keys a statement's reads of a relation bind, for its writes of that relation. */
	const writtenKeys = (statement: number, relation: string, op: WriteFact["op"]) =>
		placed.filter(
			(p) =>
				p.statement === statement &&
				p.read.relation === relation &&
				(op === "insert" ? p.mode === "arbiter" : p.mode !== "arbiter")
		)
	for (const [statement, s] of member.statements.entries()) {
		for (const w of s.writes) {
			const place = at.units.get(w.relation)
			if (place === undefined) {
				if (w.op === "update" || w.op === "delete") {
					faults.push({
						kind: w.op === "update" ? "update" : "delete",
						statement,
						relation: w.relation
					})
				} else if (at.changed.has(w.relation)) {
					faults.push({ kind: "insert", statement, relation: w.relation })
				}
				continue
			}
			const keys = writtenKeys(statement, w.relation, w.op).map((p) =>
				keyOf(at, reach, siteOf(member, p), place)
			)
			const bound = keys.flatMap((k) => (k.kind === "site" ? [k.site] : []))
			if (!isNonEmpty(bound)) {
				const [first] = keys
				faults.push({
					kind: "key",
					statement,
					relation: w.relation,
					unit: place.unit,
					missing: first?.kind === "missing" ? first.fields : heldBy(place)
				})
				continue
			}
			for (const site of bound) {
				take(place.unit, "exclusive", site)
			}
		}
	}
	for (const p of placed) {
		const place = at.units.get(p.read.relation)
		if (place !== undefined) {
			if (p.read.own) {
				continue
			}
			const key = keyOf(at, reach, siteOf(member, p), place)
			if (key.kind === "site") {
				take(place.unit, "shared", key.site)
			} else if (!sealed(p.seal)) {
				faults.push({
					kind: "key",
					statement: p.statement,
					relation: p.read.relation,
					unit: place.unit,
					missing: key.fields
				})
			}
			continue
		}
		if (sealed(p.seal) || immutableFact(p)) {
			continue
		}
		const site = { statement: p.statement, relation: p.read.relation }
		if (at.changed.has(p.read.relation)) {
			faults.push({
				...site,
				kind: "borrow",
				detail: "a role updates or deletes it outside every unit"
			})
		} else if (p.mode === "negated" || p.mode === "counted" || p.mode === "arbiter") {
			faults.push({ ...site, kind: "absence", mode: p.mode })
		} else {
			faults.push({
				...site,
				kind: "borrow",
				detail: p.seal.kind === "unsealed" ? p.seal.detail : `it reads the relation ${p.mode}`
			})
		}
	}
	appendAll(faults, gateFaults(member, reach, placed, fed, at))
	appendAll(faults, lawFaults(member, at))
	appendAll(faults, checkFaults(member, at))
	const borrows = [...gathered.values()]
		.toSorted((a, b) => compareStrings(lockName(a.lock), lockName(b.lock)))
		.map((g): Borrow => ({
			lock: g.lock,
			mode: g.mode,
			at: "flight",
			keys: [...g.keys].toSorted(([a], [b]) => compareStrings(a, b)).map(([, site]) => site)
		}))
	return { borrows, faults: distinctFaults(faults) }
}

/**
 * The held lookups a key site reads (KeySite `held`): itself where it is one, and each a lookup its key's found columns
 * are read from (FoundKey) reads, in turn; each is read under its own unit's borrow, which the call so takes too.
 */
const heldWithin = (site: KeySite): ReadonlyArray<HeldSite> => {
	const key = site.kind === "bound" ? site.fields : site.kind === "delta" ? [] : site.key
	return [
		...(site.kind === "held" ? [site] : []),
		...key.flatMap((k) => (k.source.kind === "found" ? heldWithin(k.source.site) : []))
	]
}

/** A held key site (KeySite `held`). */
type HeldSite = Extract<KeySite, { readonly kind: "held" }>

/** The key of `under` a held site's lookup binds: each of its unit's key fields with the lookup's source for it. */
const siteUnder = (site: HeldSite, under: UnitPlace): NonEmptyReadonlyArray<KeyField> =>
	mapNonEmpty(under.fields, (f) => {
		const source = site.key.find((k) => k.field === f.field)?.source
		if (source === undefined) {
			defect("a held site's lookup binds its unit's whole key")
		}
		return { field: f.key, source }
	})

/** A key site's canonical text, by which the sites of one borrow are each kept once. */
const siteText = (site: KeySite): string => {
	switch (site.kind) {
		case "bound":
			return `bound ${keyText(site.fields)}`
		case "learned":
			return `learned ${site.relation}(${keyText(site.key)}).${site.columns.join(",")}`
		case "held":
			return `held ${site.relation}(${keyText(site.key)}).${site.columns.join(",")} under ${lockName(site.under)}`
		case "delta":
			return `delta ${site.relation}`
	}
}

/** A key's canonical text. */
const keyText = (key: ReadonlyArray<KeyField>): string =>
	key
		.map(
			({ field, source }) =>
				`${field}=${source.kind === "found" ? `found ${siteText(source.site)}.${source.column}` : bindingText(source)}`
		)
		.join(",")

/** A lock's name, which orders the locks of a member and breaks the ties of LockOrder. */
export const lockName = (lock: BorrowLock): string =>
	lock.kind === "unit" ? `unit ${lock.unit}` : `series ${lock.relation}`

/** A change member by its place in the installation: its login's name, its role's, and its own, as an error names it. */
export interface MemberAt {
	readonly login: string
	readonly role: string
	readonly member: string
}

/**
 * One edge of the lock order (core/certificate.ts LockOrder), as a member's borrows need it: `from` ranks before `to`,
 * a lock `by` borrows in flight before one it borrows at the judge (`flight`), or a held site's `under` before the lock
 * that site keys (`under`), whose key the call reads only once it holds `under`.
 */
export interface OrderEdge {
	readonly from: BorrowLock
	readonly to: BorrowLock
	readonly by: MemberAt
	readonly why: "flight" | "under"
}

/** The edges one member's borrows need (OrderEdge): each flight lock before each judge lock, each held site's `under`
 * before the lock it keys. */
const edgesOf = (by: MemberAt, borrows: ReadonlyArray<Borrow>): ReadonlyArray<OrderEdge> => [
	...borrows.flatMap((first) =>
		first.at === "flight"
			? borrows.flatMap((then): ReadonlyArray<OrderEdge> =>
					then.at === "judge" ? [{ from: first.lock, to: then.lock, by, why: "flight" }] : []
				)
			: []
	),
	...borrows.flatMap((b) =>
		b.keys.flatMap((site): ReadonlyArray<OrderEdge> =>
			heldWithin(site).map((held) => ({ from: held.under, to: b.lock, by, why: "under" }))
		)
	)
]

/**
 * The order every call takes its locks in (core/certificate.ts LockOrder), over every change member's borrows: each
 * lock any of them borrows or holds a site under, in a topological order of the edges their borrows need (OrderEdge),
 * the least lock by name (lockName) first wherever several may come next, so the order is the least such by name;
 * or, where the edges cycle, so no order meets them all, the edges of one cycle in its order, each as the first member
 * that needs it states it (error `order`). An edge from a lock to itself, a held site under the lock it keys or one
 * lock in flight and at the judge, is a cycle of one.
 */
export const lockOrder = (
	members: ReadonlyArray<{ readonly at: MemberAt; readonly borrows: ReadonlyArray<Borrow> }>
): Result.Result<LockOrder, NonEmptyReadonlyArray<OrderEdge>> => {
	const locks = new Map<string, BorrowLock>()
	const edges = new Map<string, OrderEdge>()
	for (const { at, borrows } of members) {
		for (const b of borrows) {
			locks.getOrInsert(lockName(b.lock), b.lock)
		}
		for (const e of edgesOf(at, borrows)) {
			locks.getOrInsert(lockName(e.from), e.from)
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

/** Faults each once, in their order. */
const distinctFaults = (faults: ReadonlyArray<BorrowFault>): ReadonlyArray<BorrowFault> => {
	const seen = new Set<string>()
	return faults.filter((f) => {
		const key = JSON.stringify(f)
		const fresh = !seen.has(key)
		seen.add(key)
		return fresh
	})
}

/**
 * The gate's faults (the module's doc), over the immutable facts outside every unit a member reads: each write not
 * joined with such a fact its statement reads (`unjoined`), each after a statement that read one not joined with a
 * row its call wrote (`unowned`), and each before a statement that first reads one (`early`).
 */
const gateFaults = (
	member: MemberFacts,
	reach: Reach,
	placed: ReadonlyArray<PlacedRead>,
	fed: ReadonlyArray<
		ReadonlyArray<{ readonly joined: ReadonlySet<string>; readonly own: boolean }>
	>,
	at: BorrowInstallation
): ReadonlyArray<BorrowFault> => {
	const facts = placed.filter(
		(p) => !at.units.has(p.read.relation) && !sealed(p.seal) && immutableFact(p)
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
	return member.statements.flatMap((s, statement) =>
		s.writes.flatMap((w, place): ReadonlyArray<BorrowFault> => {
			const joined = fed[statement]?.[place]
			const site = { statement, relation: w.relation }
			const unjoined = facts.some(
				(p) => p.statement === statement && !(joined?.joined.has(groupAt(p)) ?? false)
			)
			return [
				...(unjoined ? [{ ...site, kind: "gate" as const, why: "unjoined" as const }] : []),
				...(statement > firstFact && !(joined?.own ?? false)
					? [{ ...site, kind: "gate" as const, why: "unowned" as const }]
					: []),
				...(lastFirst > statement
					? [{ ...site, kind: "gate" as const, why: "early" as const }]
					: [])
			]
		})
	)
}

/**
 * The laws' faults: of each witness a write of a relation breaks, for each occurrence of the written relation the
 * written row may be (`mine`), every other occurrence some role's write can make true that the write's borrows do not
 * hold (WitnessAt `held`), none where another occurrence takes the witness over (WitnessAt `passed`).
 */
const lawFaults = (member: MemberFacts, at: BorrowInstallation): ReadonlyArray<BorrowFault> =>
	member.statements.flatMap((s, statement) =>
		s.writes.flatMap((w) => {
			const made = new Set(madeBy(w.op))
			return (at.relations.get(w.relation)?.triggerLaws ?? []).flatMap((law) =>
				law.witnesses
					.filter((witness) => breaksAt(made, witness, w.relation))
					.flatMap((witness) => {
						const occurrences = needsOf(witness)
						const unheld = new Set<string>()
						for (const [mine, o] of occurrences.entries()) {
							if (o.occurrence.relation !== w.relation || !made.has(o.makes)) {
								continue
							}
							const view = witnessAt(at, law, occurrences, mine, w.op)
							if (view.passed) {
								continue
							}
							for (const [i, other] of occurrences.entries()) {
								if (
									i !== mine &&
									(at.made.get(other.occurrence.relation)?.has(other.makes) ?? false) &&
									!view.held(i)
								) {
									unheld.add(other.occurrence.relation)
								}
							}
						}
						return [...unheld].map((occurrence): BorrowFault => ({
							kind: "law",
							statement,
							relation: w.relation,
							law: law.law,
							occurrence
						}))
					})
			)
		})
	)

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
 *   row of the declared unit that holds a whole rule (facts.ts LawHolding `unit`); a row of the written row's own unit
 *   at its key, each of the unit's key fields of one class in both (WitnessOccurrence `fields`), which the write borrows
 *   exclusively and every other writer of it there too; or a row it needs present of an insert-only relation that the
 *   written row, or such a held row it needs present, references by an immediate foreign key at a whole declared key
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
	op: WriteFact["op"]
): WitnessAt => {
	const written = defined(needs[mine], "the written row's occurrence").occurrence
	const home = at.units.get(written.relation)
	const sameUnit = (o: WitnessOccurrence): boolean => {
		const place = at.units.get(o.relation)
		return (
			home !== undefined &&
			place?.unit === home.unit &&
			place.fields.every((f, i) => {
				const c = o.fields.get(f.field)
				const w = home.fields[i]
				return c !== undefined && w !== undefined && c === written.fields.get(w.field)
			})
		)
	}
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
				(unitHeld(n.occurrence) || implied(n) || anchors.some((h) => founds(at, h, n.occurrence)))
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
 * Whether occurrence `h`, a row present at the write's judge, shows the sealed unit `o` sits in founded at `o`'s key:
 * `h` a row of that unit at it, each of the unit's key fields of one class in both, or `h` referencing a row of it there
 * by an immediate foreign key whose columns hold the unit's key fields, each of one class with `o`'s. A sealed unit's
 * rows at a founded key are every row its founding inserted, committed before `h` was, or written by the write's own
 * call, which then founds it under its exclusive borrow; none changes after, so `o`'s row is there or not, whichever
 * call writes.
 */
const founds = (at: BorrowInstallation, h: WitnessOccurrence, o: WitnessOccurrence): boolean => {
	const place = at.units.get(o.relation)
	if (place === undefined || !at.sealed.has(place.unit)) {
		return false
	}
	const key = place.fields.map((f) => o.fields.get(f.field))
	const sameKey = (classes: ReadonlyArray<number | undefined>): boolean =>
		classes.length === key.length && key.every((c, i) => c !== undefined && c === classes[i])
	const home = at.units.get(h.relation)
	if (home?.unit === place.unit && sameKey(home.fields.map((f) => h.fields.get(f.field)))) {
		return true
	}
	return (at.relations.get(h.relation)?.references ?? []).some((r) => {
		const target = at.units.get(r.relation)
		return (
			r.checked === "immediate" &&
			target?.unit === place.unit &&
			sameKey(
				target.fields.map((f) => {
					const k = r.columns.indexOf(f.field)
					const field = k < 0 ? undefined : r.fields[k]
					return field === undefined ? undefined : h.fields.get(field)
				})
			)
		)
	})
}

/**
 * Whether a row of occurrence `from` references the row of occurrence `to` by an immediate foreign key at a whole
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
			r.checked === "immediate" &&
			target !== undefined &&
			keyIn(target, r.columns) !== undefined &&
			r.columns.every((column, k) => {
				const field = r.fields[k]
				const c = field === undefined ? undefined : from.fields.get(field)
				return c !== undefined && c === to.fields.get(column)
			})
		)
	})

/**
 * The foreign key checks' faults: each insert or update of a relation referencing a unit's relation some role changes,
 * where a delete and an insert at one key in one transaction refuse a check that waited on the old row, is a read of
 * that unit at the referencing columns, held only where the written relation sits in the same unit and the foreign key
 * carries its key to the referenced one (heldCheck): the check then reads a row at the unit key the write itself
 * borrows exclusively, which no other call changes until it ends; any other is a fault.
 */
const checkFaults = (member: MemberFacts, at: BorrowInstallation): ReadonlyArray<BorrowFault> =>
	member.statements.flatMap((s, statement) =>
		s.writes.flatMap((w) =>
			w.op === "insert" || w.op === "update"
				? (at.relations.get(w.relation)?.references ?? []).flatMap(
						(r): ReadonlyArray<BorrowFault> => {
							const place = at.units.get(r.relation)
							return place !== undefined &&
								at.changed.has(r.relation) &&
								!heldCheck(at.units.get(w.relation), r, place)
								? [{ kind: "check", statement, relation: r.relation, unit: place.unit }]
								: []
						}
					)
				: []
		)
	)

/**
 * Whether a foreign key `r` of a relation at `from` in a unit references `to`, its target's place, at the written row's
 * own unit key: both in one unit, and each of the unit's key fields the target holds at a column the key references
 * from the column the referencing relation holds that field at.
 */
const heldCheck = (from: UnitPlace | undefined, r: Reference, to: UnitPlace): boolean =>
	from !== undefined &&
	from.unit === to.unit &&
	to.fields.every((f, i) => {
		const at = r.columns.indexOf(f.field)
		return at >= 0 && r.fields[at] === from.fields[i]?.field
	})
