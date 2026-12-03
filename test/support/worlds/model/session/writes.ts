import { Array as Arr, Option, Record as Rec } from "effect"
import { classifyEntry, writableSupplier } from "#test/support/worlds/model/host.ts"
import { relationSpecOf } from "#test/support/worlds/model/session/state.ts"
import type {
	BaseSpec,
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
 * A read a put or a delete through a role's written query entry makes, beside the entry's supplying occurrence, matched
 * or negated, of a relation some role of the installation writes, and whether grizzle's borrow rules hold it
 * (analysis/isolation/borrows.ts memberBorrows): `held` where it binds every field of one of its relation's lock keys
 * (lockKeys) to a value the call holds before it reads (heldBy), so the call borrows the rows it reads there; else
 * grizzle refuses the installation, BorrowRefused at that relation, and `missing` is the fields of its unit's key the
 * read leaves unheld, an open relation's, which the refusal's `key` fault names; none of an immutable relation's, whose
 * rows a refusal names by a key or by none.
 */
export interface BorrowSite {
	readonly role: string
	readonly entry: string
	readonly relation: string
	readonly held: boolean
	readonly missing: ReadonlyArray<string>
}

/** Whether a term is a value a call holds before it reads: a literal, a handle, a claim, or a variable `held` holds. */
const heldTerm = (term: Term, held: ReadonlySet<string>): boolean =>
	term.kind !== "var" || held.has(term.name)

/** Whether an occurrence binds every field of `key` to a value the call holds (heldTerm). */
const bindsHeld = (o: Occurrence, key: ReadonlyArray<string>, held: ReadonlySet<string>): boolean =>
	Arr.every(key, (field) => {
		const term = Rec.has(o.fields, field) ? o.fields[field] : undefined
		return term !== undefined && heldTerm(term, held)
	})

/** Whether two lists of fields are one set. */
const sameFields = (a: ReadonlyArray<string>, b: ReadonlyArray<string>): boolean =>
	a.length === b.length && Arr.every(a, (f) => b.includes(f))

/**
 * The sets of a relation's fields a borrow holds its rows by, as a write through a written entry reads them
 * (borrows.ts keyAt, groupOf): an open relation's unit's key, the first field of its primary key (test/support/open.ts
 * leadingHeadings); an immutable relation's whole primary key, its rows' own lock; and the source fields of each
 * containment out of it into another relation's whole primary key, both sides unselected, the group of its rows every
 * write of them borrows the referenced row's lock at.
 */
const lockKeys = (base: BaseSpec, relation: RelationSpec): ReadonlyArray<ReadonlyArray<string>> => [
	relation.mutability === "mutable" ? relation.key.slice(0, 1) : relation.key,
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
 * (borrows.ts lookupSite): its unit's key, an open relation's, under which every write of its rows borrows the unit
 * exclusively; and, where no role puts or deletes its rows (`changed`), so a row found at a key never changes, its
 * primary key and each of its key laws' fields, an immutable relation's or an open one no role writes.
 */
const lookupKeys = (
	base: BaseSpec,
	relation: RelationSpec,
	changed: boolean
): ReadonlyArray<ReadonlyArray<string>> => [
	...(relation.mutability === "mutable" ? [relation.key.slice(0, 1)] : []),
	...(changed
		? []
		: [
				relation.key,
				...Arr.flatMap(base.laws, (l) =>
					l.kind === "key" && l.relation === relation.name ? [l.fields] : []
				)
			])
]

/**
 * The variables a put or a delete through a written rule holds before it reads (heldTerm): each its head binds, which
 * the call's rows carry; each a context's match binds, a claim; each a comparison equates to a value it holds; and each
 * of a positive match of an ordinary relation that binds one of the relation's lookup keys (lookupKeys) to values it
 * holds, the row found there fixed, so its every field is one the call holds: the least set closed under all four. A
 * variable bound by a held read is held, and any other is unheld.
 */
const heldBy = (base: BaseSpec, rule: Rule, changed: ReadonlySet<string>): ReadonlySet<string> => {
	const held = new Set(
		Arr.flatMap(
			[
				...Rec.values(rule.head),
				...Arr.flatMap(rule.matches, (m) =>
					m.source.kind === "context" ? Rec.values(m.fields) : []
				)
			],
			(t: Term) => (t.kind === "var" ? [t.name] : [])
		)
	)
	const found = Arr.flatMap(rule.matches, (o) => {
		const relation = o.source.kind === "ordinary" ? relationSpecOf(base, o.source.name) : undefined
		return relation === undefined
			? []
			: [{ o, keys: lookupKeys(base, relation, changed.has(relation.name)) }]
	})
	const hold = (terms: ReadonlyArray<Term>): boolean =>
		Arr.reduce(terms, false, (grew, t) => {
			if (t.kind !== "var" || held.has(t.name)) {
				return grew
			}
			held.add(t.name)
			return true
		})
	let grew = true
	while (grew) {
		const equated = Arr.map(rule.comparisons, (c) =>
			c.op !== "="
				? false
				: heldTerm(c.left, held)
					? hold([c.right])
					: heldTerm(c.right, held) && hold([c.left])
		)
		const looked = Arr.map(found, ({ o, keys }) =>
			Arr.some(keys, (key) => bindsHeld(o, key, held)) ? hold(Rec.values(o.fields)) : false
		)
		grew = Arr.some([...equated, ...looked], (g) => g)
	}
	return held
}

/**
 * The borrow sites of roles' writes over a base (BorrowSite): for each written query entry over an open relation, each
 * occurrence of its one rule beside its supplying occurrence (host.ts writableSupplier), matched or negated, of a
 * relation some role writes, held where it binds one of the relation's lock keys (lockKeys) to values the call holds
 * (heldBy). A whole entry reads nothing but its target, and nor does an entry over an immutable relation, written by
 * inserts alone; a relation no role writes changes under no call, so no read of it needs a borrow.
 */
export const borrowSites = (
	base: BaseSpec,
	roles: ReadonlyArray<WritingRole>
): ReadonlyArray<BorrowSite> => {
	const writes = Arr.map(roles, (role) => ({ role: role.name, written: writtenOf(base, role) }))
	const written = new Set(Arr.flatMap(writes, (r) => Arr.map(r.written, (w) => w.target)))
	const changed = new Set(
		Arr.filter([...written], (r) => relationSpecOf(base, r)?.mutability === "mutable")
	)
	return Arr.flatMap(writes, ({ role, written: ws }) =>
		Arr.flatMap(ws, (w): ReadonlyArray<BorrowSite> => {
			const supply =
				w.kind === "query" && changed.has(w.target) ? writableSupplier(base, w.rules) : undefined
			if (supply === undefined) {
				return []
			}
			const held = heldBy(base, supply.rule, changed)
			const reads = [
				...Arr.filter(supply.rule.matches, (_, i) => i !== supply.supplier),
				...supply.rule.negations.flat()
			]
			return Arr.flatMap(reads, (o): ReadonlyArray<BorrowSite> => {
				const relation =
					o.source.kind === "ordinary" ? relationSpecOf(base, o.source.name) : undefined
				if (relation === undefined || !written.has(relation.name)) {
					return []
				}
				const isHeld = Arr.some(lockKeys(base, relation), (key) => bindsHeld(o, key, held))
				const unit = relation.mutability === "mutable" ? relation.key.slice(0, 1) : []
				return [
					{
						role,
						entry: w.entry,
						relation: relation.name,
						held: isHeld,
						missing: isHeld ? [] : Arr.filter(unit, (f) => !bindsHeld(o, [f], held))
					}
				]
			})
		})
	)
}

/**
 * The reads an installation's writes make at no lock key the call holds (BorrowSite `held`), at each of which grizzle
 * refuses to build it, BorrowRefused: none where every read is held.
 */
export const unborrowedSites = (install: InstallSpec): ReadonlyArray<BorrowSite> =>
	Arr.filter(borrowSites(install.base, install.roles), (s) => !s.held)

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
