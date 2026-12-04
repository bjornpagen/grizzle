import { Array as Arr, Option, Record as Rec } from "effect"
import { sameDomain } from "#test/support/worlds/generate/domain.ts"
import { classifyEntry, writableSupplier } from "#test/support/worlds/model/host.ts"
import { relationSpecOf } from "#test/support/worlds/model/session/state.ts"
import type {
	BaseSpec,
	FieldDomain,
	Fill,
	HeadField,
	InstalledRole,
	InstallSpec,
	ModelState,
	Occurrence,
	RelationSpec,
	RoleSpec,
	Rule,
	Term,
	WorldFunction
} from "#test/support/worlds/model/types.ts"

/**
 * A role relation in the role's write list, as docs/access.md "Writing through a role" defines it: a whole entry, written as
 * its relation itself, or a writable query entry, whose one rule's supplier carries the head fields and whose fixed
 * fields are filled from literals and claims. An entry the writable-entry rule refuses writes nothing.
 */
export type Written =
	| { readonly kind: "whole"; readonly entry: string; readonly target: string }
	| {
			readonly kind: "query"
			readonly entry: string
			readonly target: string
			readonly rules: Arr.NonEmptyReadonlyArray<Rule>
			/** Each head field, the target field it supplies and its standing. */
			readonly head: Readonly<Record<string, HeadField>>
			readonly fills: Readonly<Record<string, Fill>>
	  }

/**
 * Whether a written query entry's membership reads a stored relation besides its target's row, so a SECURITY DEFINER
 * filter function serves its policy: a match or a negation of an ordinary relation beside the supplying occurrence (a roster is inlined as literals, a context is the session's).
 */
export const filterReadsStored = (rules: Arr.NonEmptyReadonlyArray<Rule>): boolean => {
	const [rule] = rules
	return (
		Arr.filter([...rule.matches, ...rule.negations.flat()], (o) => o.source.kind === "ordinary")
			.length > 1
	)
}

/** A role as its entries and its write list state it, drawn (DrawnRole) or installed. */
type WritingRole = Pick<RoleSpec, "name" | "entries" | "write">

/** Every relation a role writes, in its write list's order. */
export const writtenOf = (base: BaseSpec, role: WritingRole): ReadonlyArray<Written> =>
	Arr.flatMap(role.write, (name): ReadonlyArray<Written> => {
		const entry = Rec.has(role.entries, name) ? role.entries[name] : undefined
		if (entry === undefined) {
			return []
		}
		if (entry.kind === "whole") {
			return relationSpecOf(base, entry.relation) === undefined
				? []
				: [{ kind: "whole", entry: name, target: entry.relation }]
		}
		const classified = classifyEntry(base, entry)
		return classified.kind === "writable"
			? [
					{
						kind: "query",
						entry: name,
						target: classified.target,
						rules: entry.rules,
						head: classified.head,
						fills: classified.fills
					}
				]
			: []
	})

/**
 * Each role of an installation as its base classes it (InstalledRole): its entries classed and its writes, computed once
 * for the installation a state holds, so no call classes an entry again.
 */
export const installedRoles = (install: InstallSpec): Readonly<Record<string, InstalledRole>> =>
	Rec.fromEntries(
		Arr.map(install.roles, (role) => [
			role.name,
			{
				entries: Arr.map(Rec.toEntries(role.entries), ([name, entry]) => ({
					name,
					entry,
					classified: classifyEntry(install.base, entry),
					supply: entry.kind === "query" ? writableSupplier(install.base, entry.rules) : undefined
				})),
				written: writtenOf(install.base, role)
			}
		])
	)

/** A role of the state's installation as its base classes it; a role the installation does not hold is the caller's defect. */
export const installedRole = (state: ModelState, role: string): InstalledRole => {
	const found = state.roles[role]
	if (found === undefined) {
		throw new Error(`the installation holds no role ${role}`)
	}
	return found
}

/** The installed role's write of a base relation, or undefined when the role writes none of it (writtenAt). */
export const installedWrite = (
	state: ModelState,
	role: string,
	relation: string
): Written | undefined =>
	Option.getOrUndefined(
		Arr.findFirst(installedRole(state, role).written, (w) => w.target === relation)
	)

/**
 * Whether grizzle refuses to build an installation (docs/access.md "Writing through a role"): a role's write list names a
 * relation the role does not hold, a whole entry over no ordinary relation, an entry the writable-entry rule refuses, or
 * two entries over one relation. The role's definition throws as it is built, before anything reaches the database.
 */
export const refusedAtBuild = (install: InstallSpec): boolean =>
	Arr.some(install.roles, (role) => {
		const written = writtenOf(install.base, role)
		return (
			written.length < role.write.length ||
			new Set(Arr.map(written, (w) => w.target)).size < written.length
		)
	})

/**
 * A read a write through a role's written query entry makes, beside the entry's supplying occurrence, matched or
 * negated, of a relation some role of the installation writes, and whether grizzle's borrow rules hold it
 * (analysis/isolation/borrows.ts memberBorrows): `held` where, at every row a statement deciding the write reads the
 * entry's rule over (rowsRead), it binds every field of one of its relation's lock keys (lockKeys) to a value the call
 * holds there before it reads (heldBy), so the call borrows the rows it reads there, or reads the one row a containment
 * fixes at a key the row another read finds carries (containedAt), sealed; else grizzle refuses the
 * installation, BorrowRefused at that relation, and `missing` is the fields of its declared unit's key (unitKeyOf) the
 * read leaves unheld at some such row, which the refusal's `key` faults name; none of a relation outside every
 * declared unit, whose rows a refusal names by a key of no unit's or by none.
 */
export interface BorrowSite {
	readonly role: string
	readonly entry: string
	readonly relation: string
	readonly held: boolean
	readonly missing: ReadonlyArray<string>
}

/**
 * A relation a write's borrow statement looks up, every row of it at a key, to find the keys it locks (write/borrow/
 * plan.ts lookupIn), which the writing role does not hold whole, through a whole entry of it: a query entry's view
 * holds the rows its filter admits, not every row there, so grizzle refuses the installation as it compiles the write,
 * OutsideRole (core/errors.ts RoleAccess `lookup`), before it certifies any borrow.
 */
export interface OutsideLookup {
	readonly role: string
	readonly entry: string
	readonly relation: string
}

/**
 * The values a call holds at a row before it reads, by variable, each with the relations its borrow statement looks up
 * to hold it: none for a value it is given, a claim or one equated to such a value.
 */
type Holding = ReadonlyMap<string, ReadonlySet<string>>

const noLookups: ReadonlySet<string> = new Set()

/** Whether a term is a value a call holds before it reads: a literal, a handle, a claim, or a variable `held` holds. */
const heldTerm = (term: Term, held: Holding): boolean => term.kind !== "var" || held.has(term.name)

/** The term an occurrence binds a field to, or undefined where it binds none. */
const termAt = (o: Occurrence, field: string): Term | undefined =>
	Rec.has(o.fields, field) ? o.fields[field] : undefined

/** Whether an occurrence binds every field of `key` to a value the call holds (heldTerm). */
const bindsHeld = (o: Occurrence, key: ReadonlyArray<string>, held: Holding): boolean =>
	Arr.every(key, (field) => {
		const term = termAt(o, field)
		return term !== undefined && heldTerm(term, held)
	})

/** The relations the call looks up to hold the values an occurrence binds at `fields` (Holding). */
const lookupsAt = (
	o: Occurrence,
	fields: ReadonlyArray<string>,
	held: Holding
): ReadonlySet<string> =>
	new Set(
		Arr.flatMap(fields, (field) => {
			const term = termAt(o, field)
			return term?.kind === "var" ? [...(held.get(term.name) ?? noLookups)] : []
		})
	)

/** Whether two lists of fields are one set. */
const sameFields = (a: ReadonlyArray<string>, b: ReadonlyArray<string>): boolean =>
	a.length === b.length && Arr.every(a, (f) => b.includes(f))

/** Whether `key` holds every field of `fields`. */
const covers = (key: ReadonlyArray<string>, fields: ReadonlyArray<string>): boolean =>
	Arr.every(fields, (f) => key.includes(f))

/** The domain of the first field of a relation's primary key. */
const leadingDomain = (relation: RelationSpec): FieldDomain | undefined =>
	Option.getOrUndefined(Arr.findFirst(relation.fields, (f) => f.name === relation.key[0]))?.domain

/**
 * The key of the declared unit a relation's rows sit in (schema/own.ts ownUnits, leadingFields), the first field of its
 * primary key: the installation declares a unit over the first field of each open relation's primary key, by its name
 * and type (test/support/open.ts leadingHeadings), and every relation whose primary key leads with one of them, by name
 * and type, sits in it, an immutable relation among them. Undefined for a relation that sits in none, an immutable one
 * whose primary key leads with no open relation's field, whose rows each sit in a unit of their own, at the whole
 * primary key (borrows.ts rowsPlace).
 */
const unitKeyOf = (base: BaseSpec, relation: RelationSpec): ReadonlyArray<string> | undefined => {
	const domain = leadingDomain(relation)
	const declared = Arr.some(base.relations, (r) => {
		const leading = leadingDomain(r)
		return (
			r.mutability === "mutable" &&
			r.key[0] === relation.key[0] &&
			leading !== undefined &&
			domain !== undefined &&
			sameDomain(leading, domain)
		)
	})
	return declared ? relation.key.slice(0, 1) : undefined
}

/**
 * The fields a relation's rows are locked by: its declared unit's key (unitKeyOf), or, outside every declared unit, its
 * whole primary key, its rows' own lock (borrows.ts rowsPlace).
 */
const ownKey = (base: BaseSpec, relation: RelationSpec): ReadonlyArray<string> =>
	unitKeyOf(base, relation) ?? relation.key

/**
 * The sets of a relation's fields a borrow holds its rows by, as a write through a written entry reads them
 * (borrows.ts keyAt, groupOf), in the order the borrow takes them: its own key (ownKey); and the source fields of each
 * containment out of it into another relation's whole primary key, both sides unselected, the group of its rows every
 * write of them borrows the referenced row's lock at.
 */
const lockKeys = (base: BaseSpec, relation: RelationSpec): ReadonlyArray<ReadonlyArray<string>> => [
	ownKey(base, relation),
	...Arr.flatMap(base.laws, (l): ReadonlyArray<ReadonlyArray<string>> => {
		const target = l.kind === "contained" ? relationSpecOf(base, l.target.relation) : undefined
		return l.kind === "contained" &&
			l.source.relation === relation.name &&
			target !== undefined &&
			Rec.isEmptyRecord(l.source.where) &&
			Rec.isEmptyRecord(l.target.where) &&
			sameFields(l.target.fields, target.key)
			? [l.source.fields]
			: []
	})
]

/**
 * The sets of a relation's fields at which a read of it finds rows whose every field the call then holds
 * (borrows.ts lookupSite): its declared unit's key (unitKeyOf), under which every write of its rows borrows the unit
 * exclusively; and, where no role puts or deletes its rows (`changed`), so a row found at a key never changes, its
 * primary key and each of its key laws' fields, an immutable relation's or an open one no role writes.
 */
const lookupKeys = (
	base: BaseSpec,
	relation: RelationSpec,
	changed: boolean
): ReadonlyArray<ReadonlyArray<string>> => {
	const unit = unitKeyOf(base, relation)
	return [
		...(unit === undefined ? [] : [unit]),
		...(changed
			? []
			: [
					relation.key,
					...Arr.flatMap(base.laws, (l) =>
						l.kind === "key" && l.relation === relation.name ? [l.fields] : []
					)
				])
	]
}

/** The variables an occurrence binds at `fields`. */
const variablesAt = (o: Occurrence, fields: ReadonlyArray<string>): ReadonlySet<string> =>
	new Set(
		Arr.flatMap(fields, (field) => {
			const term = termAt(o, field)
			return term?.kind === "var" ? [term.name] : []
		})
	)

/**
 * The fields at which each candidate key and range key a law declares on a relation finds its rows by equality: a
 * candidate key's every field, a range key's scalars, its range meeting rows by overlap.
 */
const lawKeys = (base: BaseSpec, relation: string): ReadonlyArray<ReadonlyArray<string>> =>
	Arr.flatMap(base.laws, (l) =>
		l.kind === "key" && l.relation === relation
			? [l.fields]
			: l.kind === "rangeKey" && l.relation === relation
				? [l.scalars]
				: []
	)

/**
 * Whether an insert into `target` looks it up to arbitrate a law's key: an immutable relation in a declared unit
 * (unitKeyOf) whose candidate or range key leaves out the unit's key, so a row the key meets may sit in another unit,
 * which the insert locks at the key every such row holds, found by a lookup of the target at the law's key, each found
 * row an immutable fact. An open relation's key across units is arbitrated by its index, and a relation outside every
 * declared unit locks the row it writes alone (borrows.ts memberBorrows).
 */
const arbitratedByLookup = (base: BaseSpec, target: RelationSpec): boolean => {
	const unit = unitKeyOf(base, target)
	return (
		target.mutability === "immutable" &&
		unit !== undefined &&
		Arr.some(lawKeys(base, target.name), (key) => !covers(key, unit))
	)
}

/**
 * Each row a statement that decides a write through a written query entry (borrows.ts decides) reads the entry's rule
 * over, as the variables of the rule's supplying occurrence the call holds there before it reads (Holding):
 *
 * - the row it writes, every one the call's own values: an open target's; an immutable target's one write, an insert
 *   (deletable, updatableFields), reads the rule there only in its precheck, which refuses a fact outside the entry and
 *   decides nothing (write/entry/precheck.ts buildEntryCheck);
 * - the row its primary key finds, which a put replaces and a delete removes, and the row each candidate or range key a
 *   law declares finds (lawKeys), which the write's key probe there meets (keysOf, borrows.ts keyOf): an open
 *   target's, and an immutable target's under such a key, whose INSERT then probes the target, through the entry, at
 *   its primary key and at each such key; under none, its INSERT reads the target alone, at its arbitration, and no
 *   rule. At each, those at the key's fields are the call's values. Where the key covers the target's declared unit's
 *   key (unitKeyOf), as an open relation's primary key covers its own unit's, every other one is the found row's, by a
 *   lookup of the target under the unit's lock the call holds exclusively, whatever the probe's mode (borrows.ts
 *   lookupSite `held`); elsewhere none other is, the found row's other fields another lock's or none's, and a probe no
 *   positive read, by which a lookup learns an immutable row (lookupSite `learned`). The lookup by which an immutable
 *   target's insert arbitrates a key across units (arbitratedByLookup) finds the units it locks and keys no read.
 */
const rowsRead = (
	base: BaseSpec,
	target: RelationSpec,
	supplier: Occurrence
): ReadonlyArray<Holding> => {
	const laws = lawKeys(base, target.name)
	const open = target.mutability === "mutable"
	if (!open && laws.length === 0) {
		return []
	}
	const every = variablesAt(supplier, Rec.keys(supplier.fields))
	const at = (key: ReadonlyArray<string>, found: boolean): Holding => {
		const given = variablesAt(supplier, key)
		const looked: ReadonlySet<string> = new Set([target.name])
		return new Map(
			Arr.flatMap([...every], (v): ReadonlyArray<readonly [string, ReadonlySet<string>]> =>
				given.has(v) ? [[v, noLookups]] : found ? [[v, looked]] : []
			)
		)
	}
	const unit = unitKeyOf(base, target)
	const held = (key: ReadonlyArray<string>): boolean => unit !== undefined && covers(key, unit)
	return [
		...(open ? [at(Rec.keys(supplier.fields), false)] : []),
		at(target.key, held(target.key)),
		...Arr.map(laws, (key) => at(key, held(key)))
	]
}

/**
 * The variables a write through a written rule holds before it reads (heldTerm) at a row it reads the rule over, whose
 * supplying occurrence binds `at` to values the call holds (rowsRead), each with the relations the call looks up to
 * hold it (Holding): those `at` gives it; each a context's match binds, a claim; each a comparison equates to a value it
 * holds; and each of another positive match of an ordinary relation that binds one of the relation's lookup keys
 * (lookupKeys) to values it holds, the row found there fixed, so its every field is one the call holds, by a lookup of
 * that relation beside those the key's values take: the least set closed under all four. A value is held as it is
 * given before any lookup is made for it, and through the fewest lookups after (borrows.ts keyAt, a source before a
 * lookup). A variable bound by a held read is held, and any other is unheld.
 */
const heldBy = (
	base: BaseSpec,
	supply: { readonly rule: Rule; readonly supplier: number },
	changed: ReadonlySet<string>,
	at: Holding
): Holding => {
	const { rule } = supply
	const held = new Map<string, ReadonlySet<string>>()
	const hold = (name: string, lookups: ReadonlySet<string>): boolean => {
		if (held.has(name)) {
			return false
		}
		held.set(name, lookups)
		return true
	}
	const found = Arr.flatMap(rule.matches, (o, i) => {
		const relation =
			o.source.kind === "ordinary" && i !== supply.supplier
				? relationSpecOf(base, o.source.name)
				: undefined
		return relation === undefined
			? []
			: [
					{
						o,
						relation: relation.name,
						keys: lookupKeys(base, relation, changed.has(relation.name))
					}
				]
	})
	const equate = (): boolean =>
		Arr.reduce(rule.comparisons, false, (grew, c) => {
			if (c.op !== "=") {
				return grew
			}
			const [from, to] = heldTerm(c.left, held)
				? ([c.left, c.right] as const)
				: ([c.right, c.left] as const)
			return (
				(heldTerm(from, held) &&
					to.kind === "var" &&
					hold(to.name, from.kind === "var" ? (held.get(from.name) ?? noLookups) : noLookups)) ||
				grew
			)
		})
	const look = (): boolean =>
		Arr.reduce(found, false, (grew, { o, relation, keys }) => {
			const key = Option.getOrUndefined(Arr.findFirst(keys, (k) => bindsHeld(o, k, held)))
			if (key === undefined) {
				return grew
			}
			const lookups: ReadonlySet<string> = new Set([relation, ...lookupsAt(o, key, held)])
			return Arr.reduce(
				Rec.values(o.fields),
				grew,
				(g, t: Term) => (t.kind === "var" && hold(t.name, lookups)) || g
			)
		})
	const close = (steps: ReadonlyArray<() => boolean>): void => {
		let grew = true
		while (grew) {
			grew = Arr.reduce(steps, false, (g, step) => step() || g)
		}
	}
	for (const [name, lookups] of at) {
		if (lookups.size === 0) {
			hold(name, noLookups)
		}
	}
	for (const m of rule.matches) {
		if (m.source.kind === "context") {
			for (const t of Rec.values(m.fields)) {
				if (t.kind === "var") {
					hold(t.name, noLookups)
				}
			}
		}
	}
	close([equate])
	close([equate, look])
	for (const [name, lookups] of at) {
		hold(name, lookups)
	}
	close([equate, look])
	return held
}

/**
 * Each written query entry's borrow (writeBorrows): the reads its writes make beside the entry's supplier (BorrowSite),
 * and the relations its borrow statement looks up that the writing role does not hold whole (OutsideLookup).
 */
interface WriteBorrow {
	readonly role: string
	readonly entry: string
	readonly sites: ReadonlyArray<BorrowSite>
	readonly outside: ReadonlyArray<string>
}

/**
 * The keys at which a write's read of `relation` is held, the call borrowing the rows it reads there, in the order its
 * borrow takes them: a relation some role writes (`written`), its lock keys (lockKeys); one no role writes, its declared
 * unit's key alone (unitKeyOf), where grizzle borrows the unit shared whoever writes the relation, as it borrows any read
 * binding a unit's whole key, and outside every declared unit none, the read sealed, as nothing changes its rows under
 * the call (analysis/isolation/borrows.ts memberBorrows).
 */
const borrowKeys = (
	base: BaseSpec,
	relation: RelationSpec,
	written: boolean
): ReadonlyArray<ReadonlyArray<string>> => {
	if (written) {
		return lockKeys(base, relation)
	}
	const unit = unitKeyOf(base, relation)
	return unit === undefined ? [] : [unit]
}

/**
 * The declared keys at which a read of a relation finds one row at most (analysis/isolation/seals.ts keyIn, program/
 * isolation/input.ts nativeKeys): its primary key where no field of it is a range, a PRIMARY KEY, and each key law's
 * fields, a UNIQUE. A no-overlap key is an exclusion constraint, at which rows meet by overlap.
 */
const declaredKeys = (
	base: BaseSpec,
	relation: RelationSpec
): ReadonlyArray<ReadonlyArray<string>> => [
	...(Arr.some(relation.fields, (f) => relation.key.includes(f.name) && f.domain.kind === "range")
		? []
		: [relation.key]),
	...Arr.flatMap(base.laws, (l) =>
		l.kind === "key" && l.relation === relation.name ? [l.fields] : []
	)
]

/**
 * Whether a write's read `o` of an immutable relation, whose rows every role only inserts, is sealed at a row it reads
 * the rule over (rowsRead), whatever lock the call holds there (analysis/isolation/borrows.ts containedSeal): another
 * positive match of the rule, F, of an ordinary relation, finds a row whose fields carry a declared key of `o`'s relation
 * (declaredKeys) through one whole containment of F's relation in it, its source side unselected, its target's any: at
 * each of the key's fields, `o` binds a variable that F binds at the field the containment pairs with it, a value of
 * F's row, not one the call holds before it reads (Holding, a value held through no lookup). The law held as F's row
 * committed, its check finding the contained row at the key, so the snapshot holding F's row holds that one row there,
 * which no call changes. F reads rows no earlier statement of the write writes: of a relation beside the target, which
 * the write does not write; or, where the target is immutable, whose one write is its insert, no statement before it
 * writing the target, the supplier or another read of the target too. Of an open target, whose put writes it as well as
 * reading its rule, the model takes neither as F.
 */
const containedAt = (
	base: BaseSpec,
	supply: { readonly rule: Rule; readonly supplier: number },
	target: RelationSpec,
	o: Occurrence,
	relation: RelationSpec,
	held: Holding
): boolean => {
	if (relation.mutability !== "immutable") {
		return false
	}
	const keys = declaredKeys(base, relation)
	const stored = (term: Term | undefined): string | undefined =>
		term?.kind === "var" && (held.get(term.name)?.size ?? 1) > 0 ? term.name : undefined
	return Arr.some(supply.rule.matches, (f, i) => {
		if (
			f === o ||
			f.source.kind !== "ordinary" ||
			(target.mutability === "mutable" && (i === supply.supplier || f.source.name === target.name))
		) {
			return false
		}
		const from = f.source.name
		return Arr.some(base.laws, (l) => {
			if (
				l.kind !== "contained" ||
				l.source.relation !== from ||
				l.target.relation !== relation.name ||
				!Rec.isEmptyRecord(l.source.where)
			) {
				return false
			}
			const carried = Arr.flatMap(l.target.fields, (field, j) => {
				const v = stored(termAt(o, field))
				const column = l.source.fields[j]
				return v !== undefined && column !== undefined && stored(termAt(f, column)) === v
					? [field]
					: []
			})
			return Arr.some(keys, (key) => covers(carried, key))
		})
	})
}

/** Whether a role holds a relation whole: through a whole entry of it, named by the relation (write/program/compile.ts). */
const holdsWhole = (role: WritingRole, relation: string): boolean => {
	const entry = Rec.has(role.entries, relation) ? role.entries[relation] : undefined
	return entry?.kind === "whole" && entry.relation === relation
}

/**
 * The borrows of roles' writes over a base (WriteBorrow): for each written query entry, each occurrence of its one
 * rule beside its supplying occurrence (host.ts writableSupplier), matched or negated, of a relation some role writes,
 * held where, at every row a statement deciding the write reads the rule over (rowsRead), it binds one of the
 * relation's lock keys (lockKeys) to values the call holds there (heldBy), the first such key in their order, each of
 * its fields a value the call is given where it is, else one it looks up, or reads a row a containment seals there
 * (containedAt), which it borrows at no key and looks nothing up for; and the relations it looks up so, at each row
 * it holds the read at, with the target where its inserts arbitrate a key by a lookup (arbitratedByLookup), that the
 * role does not hold whole (holdsWhole). A read of a relation no role writes is no site, no call changing its rows, but
 * grizzle holds it where it binds its declared unit's key all the same (borrowKeys), so the relations it looks up there
 * are the write's lookups too. A whole entry reads nothing but its target, which the role holds whole; and an immutable
 * target's write under no law's key reads its rule at no such row, so none of its reads does.
 */
const writeBorrows = (
	base: BaseSpec,
	roles: ReadonlyArray<WritingRole>
): ReadonlyArray<WriteBorrow> => {
	const writes = Arr.map(roles, (role) => ({ role, written: writtenOf(base, role) }))
	const written = new Set(Arr.flatMap(writes, (r) => Arr.map(r.written, (w) => w.target)))
	const changed = new Set(
		Arr.filter([...written], (r) => relationSpecOf(base, r)?.mutability === "mutable")
	)
	return Arr.flatMap(writes, ({ role, written: ws }) =>
		Arr.flatMap(ws, (w): ReadonlyArray<WriteBorrow> => {
			const supply = w.kind === "query" ? writableSupplier(base, w.rules) : undefined
			const target = relationSpecOf(base, w.target)
			const supplier = supply?.rule.matches[supply.supplier]
			if (supply === undefined || target === undefined || supplier === undefined) {
				return []
			}
			const rows = Arr.map(rowsRead(base, target, supplier), (at) =>
				heldBy(base, supply, changed, at)
			)
			const reads = [
				...Arr.filter(supply.rule.matches, (_, i) => i !== supply.supplier),
				...supply.rule.negations.flat()
			]
			const judged = Arr.flatMap(reads, (o) => {
				const relation =
					o.source.kind === "ordinary" ? relationSpecOf(base, o.source.name) : undefined
				if (relation === undefined) {
					return []
				}
				const site = written.has(relation.name)
				const keys = borrowKeys(base, relation, site)
				const at = Arr.map(rows, (held) => ({
					held,
					key: Option.getOrUndefined(Arr.findFirst(keys, (key) => bindsHeld(o, key, held)))
				}))
				const unheld = Arr.filter(
					at,
					(row) =>
						row.key === undefined && !containedAt(base, supply, target, o, relation, row.held)
				)
				const unit = unitKeyOf(base, relation) ?? []
				return [
					{
						sites: site
							? [
									{
										role: role.name,
										entry: w.entry,
										relation: relation.name,
										held: unheld.length === 0,
										missing: Arr.filter(unit, (f) =>
											Arr.some(unheld, (row) => !bindsHeld(o, [f], row.held))
										)
									}
								]
							: [],
						lookups: Arr.flatMap(at, ({ held, key }) =>
							key === undefined ? [] : [...lookupsAt(o, key, held)]
						)
					}
				]
			})
			const lookups = new Set([
				...(arbitratedByLookup(base, target) ? [target.name] : []),
				...Arr.flatMap(judged, (j) => j.lookups)
			])
			return [
				{
					role: role.name,
					entry: w.entry,
					sites: Arr.flatMap(judged, (j) => j.sites),
					outside: Arr.filter([...lookups], (relation) => !holdsWhole(role, relation))
				}
			]
		})
	)
}

/** The borrow sites of roles' writes over a base (BorrowSite, writeBorrows). */
export const borrowSites = (
	base: BaseSpec,
	roles: ReadonlyArray<WritingRole>
): ReadonlyArray<BorrowSite> => Arr.flatMap(writeBorrows(base, roles), (w) => w.sites)

/**
 * The writes of roles over a base grizzle refuses as it compiles them (writeBorrows): each whose borrow statement looks
 * up a relation its role does not hold whole (OutsideLookup), or one of whose reads it cannot borrow (BorrowSite
 * `held`). The others compile.
 */
export const refusedWrites = (
	base: BaseSpec,
	roles: ReadonlyArray<WritingRole>
): ReadonlyArray<{ readonly role: string; readonly entry: string }> =>
	Arr.filter(
		writeBorrows(base, roles),
		(w) => w.outside.length > 0 || Arr.some(w.sites, (s) => !s.held)
	)

/**
 * The lookups an installation's writes' borrow statements make outside their roles (OutsideLookup), at the first of
 * which grizzle refuses to compile it, OutsideRole: none where each role holds whole every relation it looks up.
 */
export const outsideLookups = (install: InstallSpec): ReadonlyArray<OutsideLookup> =>
	Arr.flatMap(writeBorrows(install.base, install.roles), (w) =>
		Arr.map(w.outside, (relation) => ({ role: w.role, entry: w.entry, relation }))
	)

/**
 * The reads an installation's writes make at no lock key the call holds (BorrowSite `held`), at each of which grizzle
 * refuses to build it, BorrowRefused: none where every read is held.
 */
export const unborrowedSites = (install: InstallSpec): ReadonlyArray<BorrowSite> =>
	Arr.filter(borrowSites(install.base, install.roles), (s) => !s.held)

/**
 * Whether grizzle compiles an installation: no role's write list refuses it as it is built (refusedAtBuild), no write's
 * borrow statement looks up a relation outside its role (outsideLookups), and its compile borrows every read its writes
 * make (unborrowedSites). It refuses any other before drafting anything of it.
 */
export const compiledByGrizzle = (install: InstallSpec): boolean =>
	!refusedAtBuild(install) &&
	outsideLookups(install).length === 0 &&
	unborrowedSites(install).length === 0

/** The role relation a role writes a base relation through, or undefined when it writes none of it. */
export const writtenAt = (base: BaseSpec, role: RoleSpec, relation: string): Written | undefined =>
	Option.getOrUndefined(Arr.findFirst(writtenOf(base, role), (w) => w.target === relation))

/** The written role relation of that name, or undefined when the write list has no such writable entry. */
export const writtenNamed = (base: BaseSpec, role: RoleSpec, entry: string): Written | undefined =>
	Option.getOrUndefined(Arr.findFirst(writtenOf(base, role), (w) => w.entry === entry))

/** A relation's keys: its primary key, then every candidate key and range key a law declares on it, in declared field order. */
export const keysOf = (
	base: BaseSpec,
	relation: string
): ReadonlyArray<Arr.NonEmptyReadonlyArray<string>> => {
	const spec = relationSpecOf(base, relation)
	return [
		...(spec === undefined ? [] : [spec.key]),
		...Arr.flatMap(base.laws, (l): ReadonlyArray<Arr.NonEmptyReadonlyArray<string>> => {
			if (l.kind === "key" && l.relation === relation) {
				return [l.fields]
			}
			if (l.kind === "rangeKey" && l.relation === relation) {
				return [Arr.append(l.scalars, l.range)]
			}
			return []
		})
	]
}

/** A key probe the installation defines: the relation it scans, and the key it tests there. */
interface Probe {
	readonly target: string
	readonly key: Arr.NonEmptyReadonlyArray<string>
}

type KeyProbe = Extract<WorldFunction, { readonly kind: "key-probe" }>

/**
 * A role's key probe as the installation defines it (invalid/catalog.ts installedFunctionsOf): over the target of the role's
 * written query entry, testing the target's key at the probe's index in keysOf order. Undefined where the installation
 * defines no such probe: the entry is no written query entry, or its target has no key at that index.
 */
export const probeOf = (base: BaseSpec, role: RoleSpec, fn: KeyProbe): Probe | undefined => {
	const w = writtenNamed(base, role, fn.entry)
	const key = w?.kind === "query" ? keysOf(base, w.target)[fn.key] : undefined
	return w === undefined || key === undefined ? undefined : { target: w.target, key }
}

/** The target fields a written relation's claims fix: a query entry's claim-fixed head fields (HeadField). */
export const claimFixedFields = (w: Written): ReadonlyArray<string> =>
	w.kind === "query"
		? Arr.flatMap(Rec.values(w.head), (h) => (h.kind === "claimFixed" ? [h.field] : []))
		: []

/**
 * Whether a writer may DELETE a written relation's rows: only an open relation's, mutable inside its unit, since a
 * closed relation's facts are inserted, never changed or deleted, and grizzle grants DELETE on it to no role
 * (physical/ddl/roles.ts entryPrivileges).
 */
export const deletable = (base: BaseSpec, w: Written): boolean =>
	relationSpecOf(base, w.target)?.mutability === "mutable"

/**
 * The target fields a writer may UPDATE in place: none of an immutable relation; every field through a whole entry of a
 * mutable one; through a query entry, its free head fields, never a fixed one, one in a key, or one a claim fixes.
 */
export const updatableFields = (base: BaseSpec, w: Written): ReadonlyArray<string> => {
	const relation = relationSpecOf(base, w.target)
	if (relation === undefined || relation.mutability === "immutable") {
		return []
	}
	if (w.kind === "whole") {
		return Arr.map(relation.fields, (f) => f.name)
	}
	return Arr.flatMap(Rec.values(w.head), (h) => (h.kind === "free" ? [h.field] : []))
}
