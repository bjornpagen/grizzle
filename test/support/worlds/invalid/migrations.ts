import { maxOf } from "@bjornpagen/grizzle-text/base/array"
import { enumerated, firstBranch, type Branch } from "@bjornpagen/testing/enumerate"
import { element, type Gen, map } from "@bjornpagen/testing/gen"
import { recorder } from "@bjornpagen/testing/source"
import { Array as Arr, Option, Predicate, Record } from "effect"
import { canonicalTextOf } from "#compiler/core/canonical.ts"
import { conversionOf } from "#compiler/core/identity.ts"
import type { LawId } from "#compiler/core/ids.ts"
import { violations } from "#test/support/laws/model.ts"
import { sameDomain } from "#test/support/worlds/generate/domain.ts"
import {
	installGen,
	plantedInstallGen,
	plantedKindsOf
} from "#test/support/worlds/generate/install.ts"
import { lawIdsOf } from "#test/support/worlds/invalid/catalog.ts"
import type { Strata } from "#test/support/worlds/invalid/kinds.ts"
import { classifyEntry, hostSchemaOf } from "#test/support/worlds/model/host.ts"
import { draftedFrom, factsIn, samePlain } from "#test/support/worlds/model/session/state.ts"
import { outsideLookups, unborrowedSites } from "#test/support/worlds/model/session/writes.ts"
import type {
	BaseSpec,
	FieldSpec,
	InstallSpec,
	InvalidKind,
	LawIds,
	LawSpec,
	MigrationHow,
	ModelState,
	RelationSpec,
	RoleSpec
} from "#test/support/worlds/model/types.ts"

/**
 * Whether the reality violates a law as the host law model reads it, the law alone over the state's base: a law over
 * relations the base lacks reads nothing and is never violated here. The law identity is a stand-in, one the
 * installation already holds, since only whether some fact violates the law is asked.
 */
const violatedBy = (state: ModelState, law: LawSpec): boolean => {
	const base = state.install.base
	const relations = relationsOf(law)
	if (!Arr.every(relations, (r) => Arr.some(base.relations, (x) => x.name === r))) {
		return false
	}
	const [standIn] = lawIdsOf(state)
	return (
		violations(
			hostSchemaOf({ ...base, laws: [law] }, { ...state.names, laws: [standInsOf(law, standIn)] }),
			state.reality
		).length > 0
	)
}

/** The identity of a law's own shape, the stand-in. */
const standInsOf = (law: LawSpec, standIn: LawId): LawIds => ({ kind: law.kind, law: standIn })

/** The relations a declared law reads. */
const relationsOf = (law: LawSpec): ReadonlyArray<string> => {
	switch (law.kind) {
		case "key":
		case "rangeKey":
		case "check":
			return [law.relation]
		case "contained":
		case "covered":
			return [law.source.relation, law.target.relation]
	}
}

/**
 * Whether a law would take an identity a law of the base already holds: grizzle names a containment's foreign key by
 * its source relation and fields, a key's constraint by its relation and fields, and a check by its relation and its
 * declared name's conversion, and refuses two laws of one identity when it compiles the installation
 * (IdentifierCollision); any other law is taken by an equal one.
 */
export const takenIdentity = (base: BaseSpec, law: LawSpec): boolean => {
	switch (law.kind) {
		case "contained":
		case "covered":
			return Arr.some(
				base.laws,
				(old) =>
					(old.kind === "contained" || old.kind === "covered") &&
					old.source.relation === law.source.relation &&
					samePlain(old.source.fields, law.source.fields)
			)
		case "key":
			return (
				Arr.some(base.relations, (r) => r.name === law.relation && samePlain(r.key, law.fields)) ||
				Arr.some(
					base.laws,
					(old) =>
						old.kind === "key" && old.relation === law.relation && samePlain(old.fields, law.fields)
				)
			)
		case "check":
			return Arr.some(
				base.laws,
				(old) =>
					old.kind === "check" &&
					old.relation === law.relation &&
					conversionOf(old.name) === conversionOf(law.name)
			)
		case "rangeKey":
			return Arr.some(base.laws, (old) => samePlain(old, law))
	}
}

/**
 * The declared name of a new row check over a relation: its stem and the count of the relation's checks, a name of a
 * few bytes whatever the relation and its fields are named, so it fits PostgreSQL's identifier limit as a declared name
 * must; one a check of the relation already takes leaves its law to takenIdentity.
 */
const newCheckName = (base: BaseSpec, relation: string, stem: "Below" | "AtMost"): string =>
	`${stem}${Arr.filter(base.laws, (law) => law.kind === "check" && law.relation === relation).length}`

/**
 * The key over one field of a relation, of the family docs/schema.md "Rules" states it in: a no-overlap key where the
 * field is a range, a key with a range field, which no two facts whose ranges share a point keep; a unique key
 * otherwise, which no two facts equal at the field keep.
 */
const keyOver = (relation: string, field: FieldSpec): LawSpec =>
	field.domain.kind === "range"
		? { kind: "rangeKey", relation, scalars: [], range: field.name, rangeAt: "last" }
		: { kind: "key", relation, fields: [field.name] }

/**
 * New laws over the base's relations, each of an identity no law of the base holds: a key over one field (keyOver); a
 * row check holding an integer field below each value a fact holds there, which that fact fails, and at most the
 * largest, which every fact meets, each named by newCheckName; and a containment of one relation's field in another's
 * single-field key. At most one fact of a relation per fact of another is the key over one field (fin.md §6), among
 * the keys.
 */
const newLaws = (state: ModelState): ReadonlyArray<LawSpec> => {
	const base = state.install.base
	const keys = Arr.flatMap(base.relations, (r) =>
		Arr.map(
			Arr.filter(r.fields, (f) => !r.key.includes(f.name) || r.key.length > 1),
			(f): LawSpec => keyOver(r.name, f)
		)
	)
	const checks = Arr.flatMap(base.relations, (r) =>
		Arr.flatMap(r.fields, (f): ReadonlyArray<LawSpec> => {
			if (f.domain.kind !== "integer") {
				return []
			}
			const held = Arr.flatMap(state.reality.get(r.name) ?? [], (fact) => {
				const v = fact[f.name]
				return typeof v === "number" ? [v] : []
			})
			const below = Arr.map(held, (v): LawSpec => ({
				kind: "check",
				name: newCheckName(base, r.name, "Below"),
				relation: r.name,
				predicate: { kind: "compare", field: f.name, op: "<", value: v }
			}))
			const [first, ...rest] = held
			return first === undefined
				? below
				: [
						...below,
						{
							kind: "check",
							name: newCheckName(base, r.name, "AtMost"),
							relation: r.name,
							predicate: {
								kind: "compare",
								field: f.name,
								op: "<=",
								value: maxOf(rest, first)
							}
						}
					]
		})
	)
	const containments = Arr.flatMap(base.relations, (s) =>
		Arr.flatMap(s.fields, (f) =>
			Arr.flatMap(
				Arr.filter(base.relations, (t) => t.name !== s.name),
				(t: RelationSpec) =>
					Arr.map(
						Arr.filter(
							t.fields,
							(g) => sameDomain(g.domain, f.domain) && t.key.length === 1 && t.key[0] === g.name
						),
						(g: FieldSpec): LawSpec => ({
							kind: "contained",
							source: { relation: s.name, fields: [f.name], where: {} },
							target: { relation: t.name, fields: [g.name], where: {} }
						})
					)
			)
		)
	)
	return Arr.filter([...keys, ...checks, ...containments], (law) => !takenIdentity(base, law))
}

/** The new laws (newLaws) the reality violates: each a law a migration may declare over data that breaks it. */
export const violatingLaws = (state: ModelState): ReadonlyArray<LawSpec> =>
	Arr.filter(newLaws(state), (law) => violatedBy(state, law))

/**
 * The new laws (newLaws) the reality keeps: each a law a migration may declare over data that holds it, which lands
 * with the installation's roles and logins kept, so a program goes on acting as them.
 */
const keptLaws = (state: ModelState): ReadonlyArray<LawSpec> =>
	Arr.filter(newLaws(state), (law) => !violatedBy(state, law))

/**
 * The invalid kinds of an installation's write lists: an entry the writable rule refuses, two entries over one
 * relation; or, of one grizzle builds, a write whose borrow it cannot make, which its compile refuses: one whose borrow
 * statement looks up a relation its role does not hold whole (session/writes.ts outsideLookups), or one whose reads it
 * cannot borrow (unborrowedSites).
 */
const installKinds = (install: InstallSpec): ReadonlyArray<InvalidKind> => {
	const built = [...new Set(Arr.flatMap(install.roles, (role) => writeListKinds(install, role)))]
	return built.length === 0 &&
		(outsideLookups(install).length > 0 || unborrowedSites(install).length > 0)
		? ["install:unborrowable-write"]
		: built
}

/** The invalid kinds of one role's write list, its entries judged in order. */
const writeListKinds = (install: InstallSpec, role: RoleSpec): ReadonlyArray<InvalidKind> => {
	const classes = Arr.map(role.write, (name) =>
		Option.map(
			Option.fromUndefinedOr(Record.has(role.entries, name) ? role.entries[name] : undefined),
			(entry) => classifyEntry(install.base, entry)
		)
	)
	const targets = Arr.flatMap(classes, (c) =>
		Option.isSome(c) && c.value.kind === "writable" ? [c.value.target] : []
	)
	return [
		...(Arr.some(classes, (c) => Option.isNone(c) || c.value.kind === "read-only")
			? (["install:unwritable-write"] as const)
			: []),
		...(new Set(targets).size < targets.length
			? (["install:two-writes-one-relation"] as const)
			: [])
	]
}

/**
 * The roster kinds of a migration from a state: a roster of the installation it lands that leaves out a handle some
 * stored fact holds, or that declares two handles it keeps in the other order.
 */
const rosterKinds = (state: ModelState, to: InstallSpec): ReadonlyArray<InvalidKind> => {
	const changed = Arr.flatMap(to.base.closed, (c) => {
		const was = Arr.findFirst(state.install.base.closed, (b) => b.name === c.name)
		return Option.isSome(was) ? [{ name: c.name, was: was.value.members, now: c.members }] : []
	})
	const removedHeld = Arr.some(changed, (c) =>
		Arr.some(c.was, (m) => !c.now.includes(m) && holds(state, c.name, m))
	)
	const reordered = Arr.some(changed, (c) => {
		const kept = Arr.filter(c.was, (m) => c.now.includes(m))
		const declared = Arr.filter(c.now, (m) => c.was.includes(m))
		return Arr.some(kept, (m, i) => declared[i] !== m)
	})
	return [
		...(removedHeld ? (["migration:roster-removal-held"] as const) : []),
		...(reordered ? (["migration:roster-reorder"] as const) : [])
	]
}

/**
 * The invalid kinds of a migration from a state: how it lands, the installation it lands, its rosters' changes, and a
 * new law the data breaks.
 */
export const migrationKinds = (
	state: ModelState,
	to: InstallSpec,
	how: MigrationHow
): ReadonlyArray<InvalidKind> => [
	...(how === "complete"
		? []
		: [
				how === "half-applied"
					? ("migration:half-applied" as const)
					: ("migration:hand-edited" as const)
			]),
	...installKinds(to),
	...rosterKinds(state, to),
	...(Arr.some(
		to.base.laws,
		(law) => !state.install.base.laws.includes(law) && violatedBy(state, law)
	)
		? ["migration:law-over-violating-data" as const]
		: [])
]

/** A handle no roster of any base the generators draw holds: a growth's new member. */
const grownHandle = (members: ReadonlyArray<string>): string => {
	let n = members.length
	while (members.includes(`grown${n}`)) {
		n += 1
	}
	return `grown${n}`
}

/** Whether some stored fact holds `handle` in a field of roster `roster`. */
const holds = (state: ModelState, roster: string, handle: string): boolean =>
	Arr.some(state.install.base.relations, (r) =>
		Arr.some(
			r.fields,
			(f) =>
				f.domain.kind === "handle" &&
				f.domain.closed === roster &&
				Arr.some(factsIn(state.reality, r.name), (fact) => fact[f.name] === handle)
		)
	)

/**
 * Whether the installation names `handle` of `roster` anywhere but its roster: a handle literal (`{kind: "handle",
 * closed, member}`) in a law, a rule or a role's entry, a match of the roster itself whose field is the handle's
 * literal (generate/install.ts's closed filter, `{source: {kind: "closed", name}, fields: {id: {kind: "literal",
 * value}}}`), or a law side's selection of it (`{relation, fields, where: {field: handle}}`, the field of the roster).
 * A removal leaves such a handle alone, a harness invariant: the installation it would leave names a handle its roster
 * no longer holds, which the builders refuse before any migration is drafted.
 */
/** Whether `relation`'s `field` holds a handle of `roster`. */
const ofRoster = (install: InstallSpec, relation: string, field: string, roster: string): boolean =>
	Arr.some(
		install.base.relations,
		(r) =>
			r.name === relation &&
			Arr.some(
				r.fields,
				(f) => f.name === field && f.domain.kind === "handle" && f.domain.closed === roster
			)
	)

const mentioned = (install: InstallSpec, roster: string, handle: string): boolean => {
	const walk = (value: unknown): boolean => {
		if (Arr.isArray(value)) {
			return Arr.some(value, walk)
		}
		if (!Predicate.isObject(value)) {
			return false
		}
		if (value["kind"] === "handle" && value["closed"] === roster && value["member"] === handle) {
			return true
		}
		const source = value["source"]
		const fields = value["fields"]
		if (
			Predicate.isObject(source) &&
			source["kind"] === "closed" &&
			source["name"] === roster &&
			Predicate.isObject(fields) &&
			Arr.some(
				Record.values(fields),
				(term) => Predicate.isObject(term) && term["kind"] === "literal" && term["value"] === handle
			)
		) {
			return true
		}
		const relation = value["relation"]
		const where = value["where"]
		if (
			typeof relation === "string" &&
			Predicate.isObject(where) &&
			Arr.some(
				Record.toEntries(where),
				([field, held]) => held === handle && ofRoster(install, relation, field, roster)
			)
		) {
			return true
		}
		return Arr.some(Record.values(value), walk)
	}
	return walk({ ...install, base: { ...install.base, closed: [] } })
}

/**
 * The base with roster `roster`'s handles declared as `members`: the roster's own, the one place the base states them,
 * which every field of its handles reads (model/rosters.ts rosterMembers).
 */
const withMembers = (
	base: BaseSpec,
	roster: string,
	members: Arr.NonEmptyReadonlyArray<string>
): BaseSpec => ({
	...base,
	closed: Arr.map(base.closed, (c) => (c.name === roster ? { ...c, members } : c))
})

/**
 * The roster migrations of an installation, each to the installation on its base with one roster's handles changed: a
 * growth appends a handle no roster holds; a removal, by the roster and handle it leaves out, a handle the base names
 * nowhere else (mentioned); a reorder swaps two adjacent handles, which D1 refuses.
 */
interface RosterTargets {
	readonly grown: ReadonlyArray<InstallSpec>
	readonly removals: ReadonlyArray<{
		readonly roster: string
		readonly handle: string
		readonly to: InstallSpec
	}>
	readonly reordered: ReadonlyArray<InstallSpec>
}

/**
 * Each installation's roster migrations (rosterTargetsOf), built once: every enumeration of a state's migrations offers
 * the same installation for each roster change of the state's, the same object, which a reader keeping what it learned
 * of an installation by its object (model/session/compiled.ts compiledOf) learns once (generate/enumerate.ts `boxes`),
 * where each enumeration built each again and it was compiled again (privileges' floor case 1: three roster migrations
 * drafted five times each).
 */
const rosterTargets = new WeakMap<InstallSpec, RosterTargets>()

/** The roster migrations of `install` (RosterTargets), each built once (`rosterTargets`). */
const rosterTargetsOf = (install: InstallSpec): RosterTargets =>
	rosterTargets.getOrInsertComputed(install, () => {
		const closed = install.base.closed
		const onRoster = (roster: string, members: Arr.NonEmptyReadonlyArray<string>): InstallSpec =>
			onBase(install, withMembers(install.base, roster, members))
		return {
			grown: Arr.map(closed, (c) =>
				onRoster(c.name, Arr.append(c.members, grownHandle(c.members)))
			),
			removals: Arr.flatMap(closed, (c) =>
				Arr.flatMap(
					Arr.filter(c.members, (m) => !mentioned(install, c.name, m)),
					(handle: string) => {
						const kept = Arr.filter(c.members, (x) => x !== handle)
						return Arr.isReadonlyArrayNonEmpty(kept)
							? [{ roster: c.name, handle, to: onRoster(c.name, kept) }]
							: []
					}
				)
			),
			reordered: Arr.flatMap(closed, (c) =>
				Arr.flatMap(c.members, (m, i) => {
					const next = c.members[i + 1]
					return next === undefined
						? []
						: [
								onRoster(
									c.name,
									Arr.map(c.members, (x, j) => (j === i ? next : j === i + 1 ? m : x))
								)
							]
				})
			)
		}
	})

/**
 * The roster migrations from a state (rosterTargetsOf), each removal by whether some stored fact holds the handle it
 * leaves out.
 */
const rosterChanges = (
	state: ModelState
): {
	readonly grown: ReadonlyArray<InstallSpec>
	readonly unheld: ReadonlyArray<InstallSpec>
	readonly held: ReadonlyArray<InstallSpec>
	readonly reordered: ReadonlyArray<InstallSpec>
} => {
	const targets = rosterTargetsOf(state.install)
	const held = (r: RosterTargets["removals"][number]): boolean => holds(state, r.roster, r.handle)
	return {
		grown: targets.grown,
		unheld: Arr.flatMap(targets.removals, (r) => (held(r) ? [] : [r.to])),
		held: Arr.flatMap(targets.removals, (r) => (held(r) ? [r.to] : [])),
		reordered: targets.reordered
	}
}

/**
 * Every roster migration from a state, each applied whole: each growth, each removal of a handle held by no stored
 * fact or by one, and each reorder (rosterChanges), what the aimed box offers (generate/enumerate.ts migrateActions).
 */
export const rosterMigrations = (state: ModelState): ReadonlyArray<Migration> => {
	const rosters = rosterChanges(state)
	return Arr.map(
		[...rosters.grown, ...rosters.unheld, ...rosters.held, ...rosters.reordered],
		(to): Migration => ({ to, how: "complete" })
	)
}

/** A base with one more law. */
const withLaw = (base: BaseSpec, law: LawSpec): BaseSpec => ({ ...base, laws: [...base.laws, law] })

/**
 * Each installation's migrations to its base with one more law, by the law's canonical text, built once: a state's new
 * laws are read off its data (newLaws), a value of their own at every enumeration, so the one object of a law's
 * migration is kept by the law's content, which a reader keeping what it learned of an installation by its object
 * (model/session/compiled.ts compiledOf) learns once (rosterTargets).
 */
const lawTargets = new WeakMap<InstallSpec, Map<string, InstallSpec>>()

/** `install` on its base with `law` added (withLaw), the one object of that migration (`lawTargets`). */
export const withLawOf = (install: InstallSpec, law: LawSpec): InstallSpec =>
	lawTargets
		.getOrInsertComputed(install, () => new Map())
		.getOrInsertComputed(canonicalTextOf(law), () => onBase(install, withLaw(install.base, law)))

/** An installation moved onto another base: its roles and logins over it. */
const onBase = (install: InstallSpec, base: BaseSpec): InstallSpec => ({ ...install, base })

/** A migration as the migrate action states it. */
export interface Migration {
	readonly to: InstallSpec
	readonly how: MigrationHow
}

/**
 * An installation of `lawful` other than `drafted`, by construction: a draw that is `drafted` is replaced by the first
 * installation of the generator's enumeration that is not, so no case is discarded and the case is a function of its
 * tape. A base whose installations are all `drafted` is a defect of the base, never a case.
 */
const otherInstallThan =
	(lawful: Gen<InstallSpec>, drafted: InstallSpec): Gen<InstallSpec> =>
	(source) => {
		const drawn = source.draw(lawful)
		if (!samePlain(drawn, drafted)) {
			return drawn
		}
		const recorded = recorder()
		let branch: Option.Option<Branch> = Option.some(firstBranch)
		while (Option.isSome(branch)) {
			const step = enumerated(recorded, lawful, branch.value)
			if (!samePlain(step.generated.value, drafted)) {
				return step.generated.value
			}
			branch = step.next
		}
		throw new Error("a base whose every installation is the drafted one has no half-applied run")
	}

/**
 * The migrations from a state, stratified: live, another installation of the same base applied whole, or the installation
 * as it is with a new native law its data keeps (keptLaws), which keeps every role and login; wild, a run to an
 * installation other than the one its new folder is drafted from (draftedFrom), whose session ends part-way through that
 * folder (that installation drafts a folder with nothing to stop in), one edited by hand, one whose write list names
 * an entry the writable rule refuses, or one whose write reads what grizzle cannot borrow, which its compile refuses
 * (borrow-refused), where the base offers one (plantedKindsOf), after every other wild migration, the rosters' too, so
 * a kept case's choice among those is the one it was;
 * stale, the installation as it is with a new native law over data that breaks it (when the state's data breaks one),
 * which stops the run with its folder unfinished, so every Db call and Db.open after it is refused as migrating, or a
 * write list with two entries over one relation.
 *
 * Rosters (S6): live, a roster grown by a handle no roster holds, or losing a handle no stored fact holds, whose
 * VALIDATE passes; stale, a roster losing a handle a stored fact holds, whose re-pointed domain's VALIDATE fails
 * (23514) and stops the run unfinished; wild, two adjacent handles swapped, a declaration D1 refuses before anything
 * is drafted (compile-refused).
 */
export const migrationStrata = (state: ModelState): Strata<Migration> => {
	const base = state.install.base
	const lawful = installGen(base)
	const landed =
		(how: MigrationHow) =>
		(to: InstallSpec): Migration => ({ to, how })
	const [law, ...moreLaws] = violatingLaws(state)
	const [kept, ...moreKept] = keptLaws(state)
	const rosters = rosterChanges(state)
	const among = (targets: ReadonlyArray<InstallSpec>) =>
		Arr.isReadonlyArrayNonEmpty(targets) ? [map(element(targets), landed("complete"))] : []
	return {
		live: [
			map(lawful, landed("complete")),
			...among(rosters.grown),
			...among(rosters.unheld),
			...(kept === undefined
				? []
				: [
						map(element([kept, ...moreKept]), (added): Migration => ({
							to: withLawOf(state.install, added),
							how: "complete"
						}))
					])
		],
		stale: [
			...(law === undefined
				? []
				: [
						{
							invalid: "migration:law-over-violating-data" as const,
							gen: map(element([law, ...moreLaws]), (broken): Migration => ({
								to: withLawOf(state.install, broken),
								how: "complete"
							}))
						}
					]),
			{
				invalid: "install:two-writes-one-relation",
				gen: map(plantedInstallGen(base, "install:two-writes-one-relation"), landed("complete"))
			},
			...Arr.map(among(rosters.held), (gen) => ({
				invalid: "migration:roster-removal-held" as const,
				gen
			}))
		],
		wild: [
			{
				invalid: "migration:half-applied",
				gen: map(otherInstallThan(lawful, draftedFrom(state)), landed("half-applied"))
			},
			{ invalid: "migration:hand-edited", gen: map(lawful, landed("hand-edited")) },
			{
				invalid: "install:unwritable-write",
				gen: map(plantedInstallGen(base, "install:unwritable-write"), landed("complete"))
			},
			...Arr.map(among(rosters.reordered), (gen) => ({
				invalid: "migration:roster-reorder" as const,
				gen
			})),
			...(plantedKindsOf(base).includes("install:unborrowable-write")
				? [
						{
							invalid: "install:unborrowable-write" as const,
							gen: map(plantedInstallGen(base, "install:unborrowable-write"), landed("complete"))
						}
					]
				: [])
		]
	}
}
