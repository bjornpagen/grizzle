import { Array as Arr, Option, Order, Record as Rec } from "effect"
import { sameDomain } from "#test/support/worlds/generate/domain.ts"
import {
	classifyEntry,
	fieldDomain,
	ruleFaults,
	writableSupplier
} from "#test/support/worlds/model/host.ts"
import { rosterMembers } from "#test/support/worlds/model/rosters.ts"
import { relationSpecOf } from "#test/support/worlds/model/session/state.ts"
import type {
	BaseSpec,
	EntryOp,
	FieldDomain,
	Fill,
	HeadField,
	InstalledRole,
	InstallSpec,
	LawSpec,
	ModelState,
	Occurrence,
	RelationSpec,
	RoleSpec,
	Rule,
	SideSpec,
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

/** The variables a term names. */
const varsOf = (t: Term): ReadonlyArray<string> => (t.kind === "var" ? [t.name] : [])

/**
 * The fields of a written query entry's target its membership reads, in the target's canonical order: a filter
 * function's parameters (writes.ts filterReadsStored says when there is one).
 */
export const membershipOf = (
	base: BaseSpec,
	rules: Arr.NonEmptyReadonlyArray<Rule>,
	target: RelationSpec
): ReadonlyArray<string> | undefined => {
	const supplied = writableSupplier(base, rules)
	if (supplied === undefined) {
		return undefined
	}
	const { rule, supplier } = supplied
	const occurrence = rule.matches[supplier]
	if (occurrence === undefined) {
		return undefined
	}
	const others = [...Arr.remove(rule.matches, supplier), ...rule.negations.flat()]
	const read = new Set([
		...Arr.flatMap(others, (o) => Arr.flatMap(Rec.values(o.fields), varsOf)),
		...Arr.flatMap(rule.comparisons, (c) => [...varsOf(c.left), ...varsOf(c.right)])
	])
	return Arr.filter(
		Arr.sort(
			Arr.map(target.fields, (f) => f.name),
			Order.String
		),
		(f) => {
			const t = occurrence.fields[f]
			return t !== undefined && (t.kind !== "var" || read.has(t.name))
		}
	)
}

/**
 * Whether a written entry narrows its target (packages/engine/src/schema/entry.ts EntryFilter): a query entry whose
 * rule reads a field of its target (membershipOf), or holds a match, a negation or a comparison beside its target's
 * occurrence. A whole entry, and a query entry that filters nothing, holds every row of its target, which its grants
 * alone decide.
 */
export const narrows = (base: BaseSpec, w: Written): boolean => {
	if (w.kind === "whole") {
		return false
	}
	const target = relationSpecOf(base, w.target)
	const supplied = writableSupplier(base, w.rules)
	if (target === undefined || supplied === undefined) {
		return false
	}
	const { rule } = supplied
	return (
		(membershipOf(base, w.rules, target) ?? []).length > 0 ||
		rule.matches.length > 1 ||
		rule.negations.length > 0 ||
		rule.comparisons.length > 0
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
 * Whether grizzle refuses to build an installation, before anything reaches the database: a role's write list names a
 * relation the role does not hold, a whole entry over no ordinary relation, an entry the writable-entry rule refuses,
 * or two entries over one relation (docs/access.md "Writing through a role"), which the role's definition throws as it
 * is built; or a value the installation states is no value of its field's domain, a term of a query entry's rule
 * (host.ts ruleFaults) or a law side's selector at a field of a roster, which grizzle refuses as it compiles it
 * (codeHandle, MalformedDescription), as it does each value naming a handle a migration removed from its roster.
 */
export const refusedAtBuild = (install: InstallSpec): boolean =>
	Arr.some(install.roles, (role) => {
		const written = writtenOf(install.base, role)
		const short = written.length < role.write.length
		const repeated = new Set(Arr.map(written, (w) => w.target)).size < written.length
		return (
			short ||
			repeated ||
			Arr.some(
				Rec.values(role.entries),
				(e) => e.kind === "query" && ruleFaults(install.base, e.rules).length > 0
			)
		)
	}) ||
	Arr.some(install.base.laws, (law) =>
		Arr.some(sidesOf(law), (side) => strayAt(install.base, side))
	)

/** A law's sides: a containment's and a coverage's two; a key and a check have none. */
const sidesOf = (law: LawSpec): ReadonlyArray<SideSpec> =>
	law.kind === "contained" || law.kind === "covered" ? [law.source, law.target] : []

/** Whether a side's selector holds a field of a roster at a value no handle of the roster's. */
const strayAt = (base: BaseSpec, side: SideSpec): boolean =>
	Arr.some(Rec.toEntries(side.where), ([field, value]) => {
		const domain = fieldDomain(base, { kind: "ordinary", name: side.relation }, field)
		return (
			domain?.kind === "handle" &&
			!Arr.some(rosterMembers(base, domain.closed), (member) => member === value)
		)
	})

/**
 * A read a write through a role's written query entry makes, beside the entry's supplying occurrence, matched or
 * negated, of a relation some role of the installation writes, and whether grizzle's borrow rules hold it
 * (analysis/isolation/borrows.ts memberBorrows): `held` where, at every row a statement deciding the write reads the
 * entry's rule over (rowsRead), it reads the one row a containment fixes at a key the row another read finds carries
 * (containedAt), sealed, unless it is a point there (pointAt), which grizzle asks first and holds at its key; or is
 * held at one of its ways (holdWays), its own key, a key a lookup of its relation itself finds its one row at, or a
 * group, whose every field it binds to a value the call holds there before it reads (heldBy), so the call borrows the
 * rows it reads there (readHold); else grizzle refuses the installation, BorrowRefused at that relation, and `missing` is the fields of its declared unit's key (unitKeyOf) the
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

/** The relations the call looks up to hold a term's value (Holding): none for a value it is given or one unheld. */
const termLookups = (term: Term | undefined, held: Holding): ReadonlySet<string> =>
	(term?.kind === "var" ? held.get(term.name) : undefined) ?? noLookups

/** The relations the call looks up to hold the values an occurrence binds at `fields` (Holding). */
const lookupsAt = (
	o: Occurrence,
	fields: ReadonlyArray<string>,
	held: Holding
): ReadonlySet<string> =>
	new Set(Arr.flatMap(fields, (field) => [...termLookups(termAt(o, field), held)]))

/** The variable a term names, none for a literal, a handle or a claim. */
const termVariables = (term: Term): ReadonlyArray<string> =>
	term.kind === "var" ? [term.name] : []

/** Each equality of a rule as its two directed pairs, each side's value the other's. */
const equalities = (rule: Rule): ReadonlyArray<readonly [Term, Term]> =>
	Arr.flatMap(rule.comparisons, (c): ReadonlyArray<readonly [Term, Term]> =>
		c.op === "="
			? [
					[c.left, c.right],
					[c.right, c.left]
				]
			: []
	)

/** The base relation an occurrence reads, none for a context's match. */
const readRelation = (base: BaseSpec, o: Occurrence): RelationSpec | undefined =>
	o.source.kind === "ordinary" ? relationSpecOf(base, o.source.name) : undefined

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
 * whole primary key, its rows' own lock (borrows.ts rowsPlace). A read at such a key the call holds is held whatever its
 * polarity: every role's writes are served (execute/build.ts Built `drafting`), so a unit's rows change under its lock,
 * and outside every unit a matched read is an immutable fact the gate judges and a negated one is held by the rows lock
 * every served insert of its rows borrows at the group (borrows.ts groupOf); a read at no such key is refused either way.
 */
const ownKey = (base: BaseSpec, relation: RelationSpec): ReadonlyArray<string> =>
	unitKeyOf(base, relation) ?? relation.key

/**
 * The groups of a relation's rows a borrow holds them by beside its own key (borrows.ts groupOf): the source fields of
 * each containment out of it into another relation's whole primary key, both sides unselected, at which every write of
 * them borrows the referenced row's lock.
 */
const groupKeys = (base: BaseSpec, relation: RelationSpec): ReadonlyArray<ReadonlyArray<string>> =>
	Arr.flatMap(base.laws, (l): ReadonlyArray<ReadonlyArray<string>> => {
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
 * How an installation's writes write its relations (core/certificate.ts WrittenBy `served`): `changed`, those a role
 * updates or deletes; `grouped`, by relation, each group (groupKeys) at which some write's read of its rows is held by
 * the group's lock and nothing else (writeBorrows; analysis/isolation/borrows.ts MemberBorrows `groups`), whose lock
 * every write of its rows then borrows exclusively at the group they hold (WrittenBy `grouped`).
 */
interface Writers {
	readonly changed: ReadonlySet<string>
	readonly grouped: ReadonlyMap<string, ReadonlyArray<ReadonlyArray<string>>>
}

/**
 * The keys at which every write of a relation's rows borrows a lock exclusively, so the rows of it there change only
 * under that lock (borrows.ts writtenPlaces): its declared unit's key (unitKeyOf), then each group some write reads its
 * rows at (Writers `grouped`), the referenced row's place.
 */
const lockedKeys = (
	base: BaseSpec,
	writers: Writers,
	relation: RelationSpec
): ReadonlyArray<ReadonlyArray<string>> => [
	...Arr.fromNullishOr(unitKeyOf(base, relation)),
	...(writers.grouped.get(relation.name) ?? [])
]

/**
 * The keys at which a lookup of a relation learns the one row it finds, an immutable fact (borrows.ts keyShape
 * `learned`, determinedSite): each of its declared keys (declaredKeys) where no role updates or deletes its rows
 * (Writers `changed`), none of a relation a role changes.
 */
const learnedKeys = (
	base: BaseSpec,
	writers: Writers,
	relation: RelationSpec
): ReadonlyArray<ReadonlyArray<string>> =>
	writers.changed.has(relation.name) ? [] : declaredKeys(base, relation)

/**
 * A key at which a lookup finds a read's rows, whose every field the call holds once it holds the key's values
 * (analysis/isolation/borrows.ts LookupSite): `held` at a key every write of its rows locks exclusively (lockedKeys),
 * the one row at its unit's key or the set of rows at a group, under the lock the call holds there; `learned` at a
 * declared key of a relation no role updates or deletes (learnedKeys), an immutable fact, the row found there never
 * changing.
 */
interface RowKey {
	readonly fields: ReadonlyArray<string>
	readonly site: "held" | "learned"
}

/**
 * The keys at which a lookup of `relation` finds its rows (RowKey), in the order a lookup seeks them (borrows.ts
 * keyShape over writtenPlaces): each key its writes lock (lockedKeys), held; then each it learns at (learnedKeys). The
 * one list of every lookup the model makes of another read, whose rows' fields the call then holds (heldBy, learnedAt);
 * a read's own ways (holdWays) look it up only where it learns.
 */
const rowKeys = (
	base: BaseSpec,
	writers: Writers,
	relation: RelationSpec
): ReadonlyArray<RowKey> => [
	...Arr.map(lockedKeys(base, writers, relation), (fields): RowKey => ({ fields, site: "held" })),
	...Arr.map(learnedKeys(base, writers, relation), (fields): RowKey => ({
		fields,
		site: "learned"
	}))
]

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
 * Each row a statement that decides a write through a written query entry (borrows.ts lastDecision) reads the entry's
 * rule over, through the target's row policy, as the variables of the rule's supplying occurrence the call holds there
 * before it reads (Holding):
 *
 * - the row it writes, every one the call's own values, every target's: its precheck reads the rule there before the
 *   write runs, refusing a fact outside the entry, and so decides whether it runs (write/entry/precheck.ts
 *   buildEntryCheck);
 * - the row its primary key finds, an open target's, which a put replaces and a delete removes;
 * - under each candidate or range key a law declares (lawKeys), every target's, the rows its insert's probe of that key
 *   reads (insert/unique.ts buildProbe): the row the primary key finds, which leaves the request to the arbiter, and
 *   the row the key finds, a visible occupant there. An insert under no such key arbitrates its primary key alone, by
 *   its ON CONFLICT, which reads the target and no rule.
 *
 * At each row a key finds, those at the key's fields are the call's values. Where the key covers the target's declared
 * unit's key (unitKeyOf), as an open relation's primary key covers its own unit's, every other one is the found row's,
 * by a lookup of the target under the unit's lock the call holds exclusively, whatever the probe's mode (borrows.ts
 * lookupSite `held`); elsewhere none other is, the found row's other fields another lock's or none's, and a probe no
 * positive read, by which a lookup learns an immutable row (lookupSite `learned`). An insert leaves a key across units
 * to PostgreSQL's unique check, as no write's borrow looks the relation it writes up at a key its probe binds
 * (borrows.ts memberBorrows looksUpWritten): a row its probe meets in another unit refuses the call and is no row it
 * writes. The key and unique probes its precheck calls read no rule (program/isolation/extract.ts CallReads
 * `nothing`): the insert's own arbitration decides what each found.
 */
const rowsRead = (
	base: BaseSpec,
	target: RelationSpec,
	supplier: Occurrence
): ReadonlyArray<Holding> => {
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
		at(Rec.keys(supplier.fields), false),
		...(target.mutability === "mutable" ? [at(target.key, held(target.key))] : []),
		...Arr.flatMap(lawKeys(base, target.name), (key) => [
			at(target.key, held(target.key)),
			at(key, held(key))
		])
	]
}

/** A write's rule, its supplying occurrence's place among its matches (host.ts writableSupplier). */
type Supply = { readonly rule: Rule; readonly supplier: number }

/**
 * The variables a write through a written rule holds before it reads (heldTerm) at a row it reads the rule over, whose
 * supplying occurrence binds `at` to values the call holds (rowsRead), each with the relations the call looks up to
 * hold it (Holding): those `at` gives it; each a context's match binds, a claim; each a comparison equates to a value it
 * holds; and each of another positive match of an ordinary relation that binds one of the relation's lookup keys
 * (rowKeys) to values it holds, the rows found there fixed (a group's set of rows among them), so each field is one
 * the call holds, by a lookup of that relation beside those the key's values take: the least set closed under all
 * four. A value is held as it is given before any lookup is made for it, and through the fewest lookups after
 * (borrows.ts keyAt, a source before a lookup). A variable bound by a held read is held, and any other is unheld.
 * Those held with matches set apart (`apart`) are the values the call holds without their rows, as a lookup's key is
 * searched apart from its own read (borrows.ts siteOfLookup `within`).
 */
const heldBy = (
	base: BaseSpec,
	supply: Supply,
	writers: Writers,
	at: Holding,
	apart: ReadonlyArray<Occurrence>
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
		const relation = i === supply.supplier || apart.includes(o) ? undefined : readRelation(base, o)
		return relation === undefined
			? []
			: [
					{
						o,
						relation: relation.name,
						keys: rowKeys(base, writers, relation)
					}
				]
	})
	const pairs = equalities(rule)
	const equate = (): boolean =>
		Arr.reduce(
			pairs,
			false,
			(grew, [from, to]) =>
				(heldTerm(from, held) && to.kind === "var" && hold(to.name, termLookups(from, held))) ||
				grew
		)
	const look = (): boolean =>
		Arr.reduce(found, false, (grew, { o, relation, keys }) => {
			const key = Option.getOrUndefined(Arr.findFirst(keys, (k) => bindsHeld(o, k.fields, held)))
			if (key === undefined) {
				return grew
			}
			const lookups: ReadonlySet<string> = new Set([relation, ...lookupsAt(o, key.fields, held)])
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
	/** The groups its reads are held at by a group's lock alone (HoldWay `group`), by relation. */
	readonly groups: ReadonlyArray<{
		readonly relation: string
		readonly fields: ReadonlyArray<string>
	}>
}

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
	supply: Supply,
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

/**
 * The variables a rule's equalities make a term equal to (equalities), its own among them: its class, each member of
 * which holds its one value (program/isolation/extract.ts bindingsOf, a column's equality class). None for a term no
 * variable names.
 */
const classOf = (rule: Rule, term: Term): ReadonlySet<string> => {
	const members = new Set(termVariables(term))
	const pairs = equalities(rule)
	let grew = true
	while (grew) {
		grew = false
		for (const [from, to] of pairs) {
			if (
				from.kind === "var" &&
				to.kind === "var" &&
				members.has(from.name) &&
				!members.has(to.name)
			) {
				members.add(to.name)
				grew = true
			}
		}
	}
	return members
}

/**
 * The fields an occurrence binds, each with its term (analysis/isolation/facts.ts ReadGroup `bound`): each to a
 * literal, a handle or a claim, or to a variable another field of the rule's matches and negations or an equality names
 * too, a join or a condition on it; a variable named there alone is a free field, which the read binds to nothing.
 */
const boundFields = (
	rule: Rule,
	o: Occurrence
): ReadonlyArray<{ readonly field: string; readonly term: Term }> => {
	const named = Arr.flatMap(
		[
			...Arr.flatMap([...rule.matches, ...rule.negations.flat()], (m) => Rec.values(m.fields)),
			...Arr.flatMap(equalities(rule), ([from]) => [from])
		],
		termVariables
	)
	return Arr.filter(
		Arr.map(Rec.toEntries(o.fields), ([field, term]) => ({ field, term })),
		({ term }) =>
			Arr.every(termVariables(term), (v) => Arr.filter(named, (n) => n === v).length > 1)
	)
}

/**
 * What a field a read binds is bound to at a row a write reads its rule over (program/isolation/extract.ts
 * bindingRank): a claim, a value the call gives at the row, one per row of the call's own (`input`), a literal or a
 * handle (`constant`), or a field of a row a read finds (`stored`).
 */
type Binding = "context" | "input" | "constant" | "stored"

/** A term's class (classOf) and what it binds at a row (Binding), with the rule and the row it is judged over. */
interface ClassAt {
	readonly rule: Rule
	readonly at: Holding
	readonly members: ReadonlySet<string>
	readonly equated: ReadonlyArray<Term>
}

/**
 * The bindings a class takes before `stored`, least first (program/isolation/extract.ts leastBinding), each with when
 * the class takes it: a claim, the term itself, one an equality gives or one a context's match binds; a value the
 * call gives at the row (`at`, one held through no lookup); a literal or a handle, the term itself or one an equality
 * gives.
 */
const bindingRanks: ReadonlyArray<readonly [Exclude<Binding, "stored">, (c: ClassAt) => boolean]> =
	[
		[
			"context",
			({ rule, members, equated }) =>
				Arr.some(equated, (t) => t.kind === "context") ||
				Arr.some(
					rule.matches,
					(m) =>
						m.source.kind === "context" &&
						Arr.some(Rec.values(m.fields), (t) => t.kind === "var" && members.has(t.name))
				)
		],
		["input", ({ at, members }) => Arr.some([...members], (v) => at.get(v)?.size === 0)],
		[
			"constant",
			({ equated }) => Arr.some(equated, (t) => t.kind === "literal" || t.kind === "handle")
		]
	]

/** A term's class at a row (classOf) and the least binding it takes there (bindingRanks), `stored` where it takes none. */
const bindingAt = (
	rule: Rule,
	at: Holding,
	term: Term
): { readonly members: ReadonlySet<string>; readonly by: Binding } => {
	const members = classOf(rule, term)
	const equated = [
		term,
		...Arr.flatMap(equalities(rule), ([from, to]) =>
			from.kind === "var" && members.has(from.name) ? [to] : []
		)
	]
	const rank = Arr.findFirst(bindingRanks, ([, takes]) => takes({ rule, at, members, equated }))
	return {
		members,
		by: rank.pipe(
			Option.map(([by]) => by),
			Option.getOrElse((): Binding => "stored")
		)
	}
}

/**
 * Whether a positive match of a write's rule, of `relation`, is looked up at a learned site at a row the write reads
 * the rule over (RowKey `learned`; analysis/isolation/borrows.ts siteOfLookup), the row it finds there an immutable
 * fact: the first key it binds to values the call holds without it (heldBy `apart`) is learned, a declared key of a
 * relation no role updates or deletes, not its unit's key, where the lookup is held under the unit's lock.
 */
const learnedAt = (
	base: BaseSpec,
	supply: Supply,
	writers: Writers,
	at: Holding,
	o: Occurrence,
	relation: RelationSpec
): boolean => {
	const held = heldBy(base, supply, writers, at, [o])
	return Option.exists(
		Arr.findFirst(rowKeys(base, writers, relation), (k) => bindsHeld(o, k.fields, held)),
		(k) => k.site === "learned"
	)
}

/**
 * Whether a write's read is a point at a row it reads its rule over (analysis/isolation/borrows.ts factSeal), an
 * immutable fact held at its key, which grizzle asks of a read before any containment is asked to seal it: of a
 * relation no role updates or deletes (Writers `changed`), the fields it binds to no stored row's field hold a whole
 * declared key (declaredKeys; seals.ts sealOf `point`), or it binds every field to one value for the call, the call's
 * own, a claim, a constant, or a stored row's field another positive match of its class, or the read itself, finds at
 * a learned site (learnedAt; borrows.ts onceAt), and those fields hold one. factSeal refuses as a point a read that
 * binds a field to a value the call gives, which no world tells apart here (docs/open-work.md SEAL-LADDER-TWICE).
 */
const pointAt = (
	base: BaseSpec,
	supply: Supply,
	writers: Writers,
	at: Holding,
	o: Occurrence,
	relation: RelationSpec
): boolean => {
	const { rule } = supply
	const bound = Arr.map(boundFields(rule, o), ({ field, term }) => ({
		field,
		...bindingAt(rule, at, term)
	}))
	const holdsKey = (fields: ReadonlyArray<string>): boolean =>
		Arr.some(declaredKeys(base, relation), (key) => covers(fields, key))
	const once = (members: ReadonlySet<string>): boolean =>
		Arr.some(rule.matches, (m, i) => {
			const read = readRelation(base, m)
			return (
				i !== supply.supplier &&
				read !== undefined &&
				Arr.some(Rec.values(m.fields), (t) => t.kind === "var" && members.has(t.name)) &&
				learnedAt(base, supply, writers, at, m, read)
			)
		})
	return (
		!writers.changed.has(relation.name) &&
		(holdsKey(Arr.flatMap(bound, (b) => (b.by === "stored" ? [] : [b.field]))) ||
			(holdsKey(Arr.map(bound, (b) => b.field)) &&
				Arr.every(bound, (b) => b.by !== "stored" || once(b.members))))
	)
}

/**
 * A way a write's read is held at a lock key (analysis/isolation/borrows.ts keyOf, groupOf): `key`, at its unit's key
 * or its rows' own, or `group`, by the lock of the row a group references, which a read held there alone gathers
 * (Writers `grouped`); each with the fields of it the read binds to values the call holds, and the relations the call
 * looks up to hold it there beside those the values take.
 */
interface HoldWay {
	readonly kind: "key" | "group"
	readonly fields: ReadonlyArray<string>
	readonly through: ReadonlySet<string>
}

/**
 * The ways a read of `relation` is held at a lock key, in the order grizzle's borrow tries them (borrows.ts keyFrom
 * `itself`): at its own key (ownKey), each field a value the call holds; at a key a lookup of the relation itself
 * learns its one row at (learnedKeys; determinedSite), whose lock key the call then holds through that lookup; at each
 * of its groups (groupKeys), held by the group's lock with no lookup.
 */
const holdWays = (
	base: BaseSpec,
	writers: Writers,
	relation: RelationSpec
): ReadonlyArray<HoldWay> => [
	{ kind: "key", fields: ownKey(base, relation), through: noLookups },
	...Arr.map(learnedKeys(base, writers, relation), (fields): HoldWay => ({
		kind: "key",
		fields,
		through: new Set([relation.name])
	})),
	...Arr.map(groupKeys(base, relation), (fields): HoldWay => ({
		kind: "group",
		fields,
		through: noLookups
	}))
]

/**
 * How a write's read is held at one row it reads its rule over (writeBorrows): sealed, at no key and through no
 * lookup; at a lock key, by the way it is held there (HoldWay) and through the relations the call looks up to hold it
 * there; or unheld, neither.
 */
type ReadHold =
	| { readonly kind: "sealed" }
	| { readonly kind: "key"; readonly way: HoldWay; readonly lookups: ReadonlySet<string> }
	| { readonly kind: "unheld" }

const sealedRead: ReadHold = { kind: "sealed" }

const unheldRead: ReadHold = { kind: "unheld" }

/**
 * How a write's read `o` of `relation`, a relation some role writes, is held at a row it reads its rule over
 * (ReadHold), the call holding `held` there, given `at` (rowsRead), as grizzle's borrow rules take it
 * (analysis/isolation/borrows.ts memberBorrows): sealed where a containment fixes the row it reads (containedAt) and it
 * is no point there (pointAt), which grizzle asks of a read first (factSeal), a point sealed by no containment; else at
 * the first of its ways (holdWays) whose fields it binds to values the call holds, through that way's lookups and
 * those its values take (lookupsAt); else unheld.
 */
const readHold = (
	base: BaseSpec,
	supply: Supply,
	writers: Writers,
	target: RelationSpec,
	o: Occurrence,
	relation: RelationSpec,
	ways: ReadonlyArray<HoldWay>,
	row: { readonly at: Holding; readonly held: Holding }
): ReadHold => {
	if (
		containedAt(base, supply, target, o, relation, row.held) &&
		!pointAt(base, supply, writers, row.at, o, relation)
	) {
		return sealedRead
	}
	const way = Option.getOrUndefined(Arr.findFirst(ways, (w) => bindsHeld(o, w.fields, row.held)))
	return way === undefined
		? unheldRead
		: {
				kind: "key",
				way,
				lookups: new Set([...way.through, ...lookupsAt(o, way.fields, row.held)])
			}
}

/** Whether a role holds a relation whole: through a whole entry of it, named by the relation (write/program/compile.ts). */
const holdsWhole = (role: WritingRole, relation: string): boolean => {
	const entry = Rec.has(role.entries, relation) ? role.entries[relation] : undefined
	return entry?.kind === "whole" && entry.relation === relation
}

/**
 * The borrows of roles' writes over a base (WriteBorrow): for each written query entry, each occurrence of its one
 * rule beside its supplying occurrence (host.ts writableSupplier), matched or negated, of a relation some role writes,
 * held where, at every row a statement deciding the write reads the rule over (rowsRead), it is sealed or held at a
 * lock key there (readHold): sealed where a containment fixes the row it reads and it is no point, borrowed at no key
 * and looking nothing up; else at the first of its ways (holdWays) it binds to values the call holds, each a value the
 * call is given where it is, else one it looks up (heldBy); and the relations it looks up so, at each row it holds the
 * read at by a key, that the role does not hold whole (holdsWhole). Its inserts arbitrate no key by a lookup of the
 * target (rowsRead). A read of a relation no role writes is no site: nothing changes its rows under the call, so it
 * takes no borrow and looks nothing up (analysis/isolation/borrows.ts proven, seals.ts sealOf `unwritten`). A whole
 * entry reads nothing but its target, which the role holds whole.
 *
 * Judged twice, as grizzle compiles an installation's members (program/isolation/borrows.ts regroupedChanges): first
 * at no group, then with each group a first judgement's read is held at alone (WriteBorrow `groups`), every write of
 * whose rows borrows its lock (Writers `grouped`), so a lookup finds a read's rows there too (lockedKeys). A read's
 * groups are its rule's alone, whatever the writers', so the second judgement is the fixpoint.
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
	const first = judgeWrites(base, writes, written, { changed, grouped: new Map() })
	const grouped = new Map<string, Array<ReadonlyArray<string>>>()
	for (const g of Arr.flatMap(first, (w) => w.groups)) {
		const at = grouped.getOrInsert(g.relation, [])
		if (!Arr.some(at, (fields) => sameFields(fields, g.fields))) {
			at.push(g.fields)
		}
	}
	return judgeWrites(base, writes, written, { changed, grouped })
}

/** The borrows of roles' writes (writeBorrows) as the installation's writers write their relations (Writers). */
const judgeWrites = (
	base: BaseSpec,
	writes: ReadonlyArray<{ readonly role: WritingRole; readonly written: ReadonlyArray<Written> }>,
	written: ReadonlySet<string>,
	writers: Writers
): ReadonlyArray<WriteBorrow> =>
	Arr.flatMap(writes, ({ role, written: ws }) =>
		Arr.flatMap(ws, (w): ReadonlyArray<WriteBorrow> => {
			const supply = w.kind === "query" ? writableSupplier(base, w.rules) : undefined
			const target = relationSpecOf(base, w.target)
			const supplier = supply?.rule.matches[supply.supplier]
			if (supply === undefined || target === undefined || supplier === undefined) {
				return []
			}
			const rows = Arr.map(rowsRead(base, target, supplier), (at) => ({
				at,
				held: heldBy(base, supply, writers, at, [])
			}))
			const reads = [
				...Arr.filter(supply.rule.matches, (_, i) => i !== supply.supplier),
				...supply.rule.negations.flat()
			]
			const judged = Arr.flatMap(reads, (o) => {
				const relation = readRelation(base, o)
				if (relation === undefined || !written.has(relation.name)) {
					return []
				}
				const ways = holdWays(base, writers, relation)
				const at = Arr.map(rows, (row) => ({
					held: row.held,
					hold: readHold(base, supply, writers, target, o, relation, ways, row)
				}))
				const unheld = Arr.filter(at, (row) => row.hold.kind === "unheld")
				const unit = unitKeyOf(base, relation) ?? []
				const site: BorrowSite = {
					role: role.name,
					entry: w.entry,
					relation: relation.name,
					held: unheld.length === 0,
					missing: Arr.filter(unit, (f) => Arr.some(unheld, (row) => !bindsHeld(o, [f], row.held)))
				}
				const keyed = Arr.flatMap(at, ({ hold }) => (hold.kind === "key" ? [hold] : []))
				return [
					{
						site,
						lookups: Arr.flatMap(keyed, (hold) => [...hold.lookups]),
						groups: Arr.flatMap(keyed, ({ way }) =>
							way.kind === "group" ? [{ relation: relation.name, fields: way.fields }] : []
						)
					}
				]
			})
			const lookups = new Set(Arr.flatMap(judged, (j) => j.lookups))
			return [
				{
					role: role.name,
					entry: w.entry,
					sites: Arr.map(judged, (j) => j.site),
					outside: Arr.filter([...lookups], (relation) => !holdsWhole(role, relation)),
					groups: Arr.flatMap(judged, (j) => j.groups)
				}
			]
		})
	)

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
 * The keys a written relation's key probes test, in keysOf order (packages/engine/src/physical/ddl/roles.ts writePlan):
 * every key of its target through a query entry that narrows it (narrows), whose precheck finds a row outside the entry
 * at a key; none through an entry holding every row of its target, outside which no row stands.
 */
export const probedKeys = (
	base: BaseSpec,
	w: Written
): ReadonlyArray<Arr.NonEmptyReadonlyArray<string>> =>
	narrows(base, w) ? keysOf(base, w.target) : []

/**
 * A role's key probe as the installation defines it (invalid/catalog.ts installedFunctionsOf): over the target of the role's
 * written relation, testing the key at the probe's index among its probed keys (probedKeys). Undefined where the
 * installation defines no such probe: the role writes no relation through that entry, or the entry probes no key at
 * that index.
 */
export const probeOf = (base: BaseSpec, role: RoleSpec, fn: KeyProbe): Probe | undefined => {
	const w = writtenNamed(base, role, fn.entry)
	const key = w === undefined ? undefined : probedKeys(base, w)[fn.key]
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

/** Every op a write states through a role relation, in the order a live op draws among them (writtenOps). */
export const entryOps: Arr.NonEmptyReadonlyArray<EntryOp["kind"]> = ["insert", "delete", "put"]

/**
 * The ops a role states through an entry, by the relation it writes there (writtenNamed) and whether that relation is
 * open, the schema's own fact (RelationSpec `mutability`, which the build declares by grizzle's `mutable`,
 * execute/build.ts buildBase, and grizzle's write front end reads, write/frontend/compile.ts refuseClosedChange): every
 * op through an open relation, mutable inside its unit; through a closed one its insertion alone, its facts inserted,
 * never changed or deleted, a put or a delete of which grizzle refuses when it compiles (core/refusals.ts
 * closedChangeRefusals); and through an entry it writes no relation through an insertion alone, which grizzle refuses
 * there as it refuses every op. The one decider of them: the model's compile refuses every other op (apply.ts
 * compileRefused), which no draw states and the compile property's box of closed changes states each of
 * (test/unit/world-model/compile.fixtures.ts closedChanges), a live op draws among them in this order (invalid/facts.ts
 * entryKinds) and the executor serves each (execute/session.ts servedWrites).
 */
export const writtenOps = (
	base: BaseSpec,
	w: Written | undefined
): Arr.NonEmptyReadonlyArray<EntryOp["kind"]> =>
	w !== undefined && relationSpecOf(base, w.target)?.mutability === "mutable"
		? entryOps
		: ["insert"]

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
