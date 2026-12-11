/**
 * The installation the borrow rules read (analysis/isolation/borrows.ts BorrowInstallation), from the IR and what its
 * roles may write: what certification and each login's change compile build once and both read, so no member's verdict
 * or lock plan reads another member's compile.
 */
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import {
	type BorrowInstallation,
	borrowInstallation,
	type UnitPlace,
	unheldWrites
} from "#compiler/analysis/isolation/borrows.ts"
import type { LawHolding, RelationFacts, TriggerLaw } from "#compiler/analysis/isolation/facts.ts"
import type { WitnessOccurrence } from "#compiler/analysis/theory/query.ts"
import type { HolderSide } from "#compiler/analysis/theory/unit.ts"
import { canonicalTextOf } from "#compiler/core/canonical.ts"
import {
	type EqualedField,
	type GroupedReference,
	type GroupRead,
	type InstalledWrite,
	type RelationWrite,
	type ServedDeletion,
	type WrittenBy,
	writePrivileges
} from "#compiler/core/certificate.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { type LawId, type LoginName, RoleName } from "#compiler/core/ids.ts"
import { compareStrings } from "#compiler/core/order.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"
import {
	type ChangeSetDesc,
	type DeleteSelection,
	type SelectedValue,
	deleteSelectionOf
} from "#compiler/ir/desc.ts"
import { type FamilyLink, insertedBy } from "#compiler/ir/family.ts"
import type { PhysicalNames } from "#compiler/ir/physical.ts"
import { type LawModel, triggerLawsOver } from "#compiler/laws/model/model.ts"
import type { NamedLogin } from "#compiler/physical/ddl/names.ts"
import { checkedRole, grantedPrivileges } from "#compiler/physical/ddl/roles.ts"
import type { ParamSource } from "#compiler/physical/install/plan.ts"
import type { ParsedRole } from "#compiler/program/input.ts"
import { rangeKeyed, relationFacts } from "#compiler/program/isolation/input.ts"
import type { SchemaArtifacts } from "#compiler/program/schema.ts"
import {
	type ChangeForm,
	type ChangeLoginInput,
	type KeptMembers,
	noneKept,
	variantsEntries
} from "#compiler/program/workload/change.ts"
import { programsOn } from "#compiler/program/workload/roles.ts"
import type { ParsedWorkload } from "#compiler/program/workload/value.ts"
import type { OwnedRole, OwnedUnit } from "#compiler/schema/own.ts"
import { writtenBy } from "#compiler/schema/reach.ts"
import type { Variants } from "#compiler/served/variants.ts"
import type { LockProof } from "#compiler/write/program/compile.ts"

/**
 * What every role of every login an installation serves may write, by relation, in code point order: the privileges
 * that write (INSERT, UPDATE, DELETE) any role holds on it, as its grant plan holds them over its checked world
 * (physical/ddl/roles.ts grantedPrivileges), and how its calls write it (core/certificate.ts WrittenBy): `direct` where
 * a role none of whose programs is a ChangeSet holds such a privilege, naming each such role in code point order, else
 * every write of it the ChangeSets of the logins' workloads state (ServedWrites). Every relation a served ChangeSet
 * writes is recorded, a privilege held on it or none (a family write its upkeep makes), so each ChangeSet a runtime
 * compile reads through the same ServedWrites (recordedChanges) finds every write of it held. What the borrow rules read of the
 * logins (installedBorrows), which the snapshot records (deploy/snapshot/types.ts SnapshotDerived `borrows`), so a
 * served compile from the snapshot alone, of one login, proves its members over every login's writes as generate did.
 * A role whose world does not check is the CompileError its check refuses with.
 */
export const installationWrites = <S extends ParamSource>(
	artifacts: SchemaArtifacts,
	logins: ReadonlyArray<ChangeLoginInput<S>>
): Result.Result<ReadonlyArray<InstalledWrite>, CompileError> => {
	const writes = new Map<string, Set<TablePrivilege>>()
	/** Each relation's writers by direct SQL: the roles none of whose programs is a ChangeSet, by name. */
	const direct = new Map<string, Set<string>>()
	const served = new ServedWrites(artifacts.laws.families, rangeKeyed(artifacts.laws))
	for (const login of logins) {
		for (const role of login.named.roles) {
			const checked = checkedRole(artifacts.checked, role)
			if (!checked.ok) {
				return checked
			}
			const parsed = login.roles.find((r) => r.desc.name === RoleName(role.owned.name))
			const running = parsed === undefined ? [] : programsOn(parsed, login.workload)
			const changes = running.flatMap((p) => (p.kind === "changeSet" ? [p.desc.changeSet] : []))
			for (const change of changes) {
				served.member(change, roleTargets(role.owned))
			}
			for (const [relation, held] of grantedPrivileges(artifacts.laws, checked.value.checked)) {
				const at = writes.getOrInsertComputed(relation, () => new Set<TablePrivilege>())
				for (const p of held) {
					if (p !== "SELECT") {
						at.add(p)
						if (changes.length === 0) {
							direct.getOrInsertComputed(relation, () => new Set<string>()).add(role.owned.name)
						}
					}
				}
			}
		}
	}
	const recorded = new Set([
		...[...writes].flatMap(([relation, held]) => (held.size > 0 ? [relation] : [])),
		...served.relations()
	])
	return Result.ok(
		[...recorded].toSorted(compareStrings).map((relation): InstalledWrite => {
			const held = writes.get(relation)
			const roles = [...(direct.get(relation) ?? [])].toSorted(compareStrings)
			return {
				relation,
				privileges: writePrivileges.filter((p) => held?.has(p) === true),
				by: isNonEmpty(roles) ? { kind: "direct", roles } : served.of(relation)
			}
		})
	)
}

/**
 * A delete's selected fields (ir/desc.ts DeleteSelection) as a whole deletion states them (EqualedField),
 * in field order: a literal by its canonical text (core/canonical.ts canonicalTextOf), which spells every literal a
 * selection holds, a bigint, a Numeric and a Money among them, one text per value.
 */
const equaledFields = (fields: ReadonlyMap<string, SelectedValue>): ReadonlyArray<EqualedField> =>
	[...fields]
		.map(([field, e]): EqualedField => ({
			field,
			value: e.kind === "param" ? `:${e.name}` : `literal ${canonicalTextOf(e.value)}`
		}))
		.toSorted((a, b) => compareStrings(a.field, b.field))

/** The fields a whole deletion by `selection` states (equaledFields): a selection's, none for any other query. */
const wholeFields = (selection: DeleteSelection): ReadonlyArray<EqualedField> =>
	selection.kind === "fields" ? equaledFields(selection.fields) : []

/**
 * The relation a name a ChangeSet writes stands for (ServedWrites member), and how a selection's deletion through it
 * deletes: `whole`, every row of the relation at its fields' values, through the relation itself; or `rows`, through a
 * query entry, the rows of its target the entry holds there, never every row at its fields' values.
 */
export interface MemberTarget {
	readonly relation: string
	readonly deletion: "whole" | "rows"
}

/**
 * What each name `role` writes stands for (MemberTarget): a whole entry its relation, a query entry its target
 * (schema/reach.ts writtenBy); a name the role does not write, none.
 */
const roleTargets =
	(role: OwnedRole) =>
	(name: string): MemberTarget | undefined => {
		const write = role.writes.get(name)
		return write === undefined
			? undefined
			: { relation: writtenBy(write), deletion: write.kind === "whole" ? "whole" : "rows" }
	}

/**
 * Every write the served ChangeSets state of each relation (core/certificate.ts WrittenBy `served`), gathered member by
 * member: each member's own writes, and the family writes each implies over the law model's families: an insert of an
 * owner inserts the rows of each sequence its nesting reaches (ir/family.ts insertedBy), never a counted family's,
 * whose count's upkeep writes the owner's own row; a put of an owner inserts, updates and deletes the rows of each
 * family it owns, at any depth; a delete of an owner deletes them; and any write of a member updates its owner's row at the member's group. A put of a relation
 * inserts and updates it, and deletes rows of it only where its primary key holds a range (`rangeKeyed`): a put leaves
 * a row at each value of the key it writes, the row it finds there kept or its fields outside the key set, so at a key
 * of scalars it makes no row absent at any value of the key, and at a key holding a range it displaces every row of its
 * scalars whose range overlaps its own, each at another value of the key. A whole deletion (ServedDeletion `whole`) is a
 * delete by a selection of fields (ir/desc.ts deleteSelectionOf); its `with`, every other such delete of its ChangeSet of a relation the ChangeSet writes no row
 * of by any other write, its own or one implied.
 */
export class ServedWrites {
	readonly #families: ReadonlyArray<FamilyLink>
	readonly #owned = new Map<string, Array<string>>()
	readonly #ownerOf = new Map<string, Array<string>>()
	readonly #rangeKeyed: ReadonlySet<string>
	readonly #inserts = new Set<string>()
	readonly #updates = new Set<string>()
	readonly #deletes = new Map<string, Array<ServedDeletion>>()

	constructor(families: ReadonlyArray<FamilyLink>, ranged: ReadonlySet<string>) {
		this.#families = families
		this.#rangeKeyed = ranged
		for (const f of families) {
			this.#owned.getOrInsertComputed(f.owner.name, () => []).push(f.member.name)
			this.#ownerOf.getOrInsertComputed(f.member.name, () => []).push(f.owner.name)
		}
	}

	/** Each family member relation `relation` owns, at any depth. */
	#membersOf(relation: string): ReadonlyArray<string> {
		const out: Array<string> = []
		const walk = (owner: string): void => {
			for (const m of this.#owned.get(owner) ?? []) {
				if (!out.includes(m)) {
					out.push(m)
					walk(m)
				}
			}
		}
		walk(relation)
		return out
	}

	/**
	 * One ChangeSet's writes, its implied family writes among them: each member's of the relation `targets` says the
	 * name it writes stands for (MemberTarget), a member of a name it names none for, which its compile refuses, none.
	 */
	member(change: ChangeSetDesc, targets: (name: string) => MemberTarget | undefined): void {
		const inserts = new Set<string>()
		const updates = new Set<string>()
		const rows = new Set<string>()
		const whole: Array<{
			readonly relation: string
			readonly fields: NonEmptyReadonlyArray<EqualedField>
		}> = []
		for (const m of change.strata.flatMap((st) => st.members)) {
			const target = targets(m.relation)
			if (target === undefined) {
				continue
			}
			const { relation } = target
			const members = this.#membersOf(relation)
			for (const owner of this.#ownerOf.get(relation) ?? []) {
				updates.add(owner)
			}
			switch (m.op) {
				case "insert":
					for (const r of insertedBy(this.#families, relation)) {
						inserts.add(r)
					}
					break
				case "put":
					inserts.add(relation)
					updates.add(relation)
					if (this.#rangeKeyed.has(relation)) {
						rows.add(relation)
					}
					for (const r of members) {
						inserts.add(r)
						updates.add(r)
						rows.add(r)
					}
					break
				case "delete": {
					const fields =
						m.member.kind === "query" && target.deletion === "whole"
							? wholeFields(deleteSelectionOf(m.member.query, m.relation))
							: []
					if (isNonEmpty(fields)) {
						whole.push({ relation, fields })
					} else {
						rows.add(relation)
					}
					for (const r of members) {
						rows.add(r)
					}
					break
				}
			}
		}
		const written = (relation: string): boolean =>
			inserts.has(relation) || updates.has(relation) || rows.has(relation)
		for (const r of inserts) {
			this.#inserts.add(r)
		}
		for (const r of updates) {
			this.#updates.add(r)
		}
		for (const r of rows) {
			this.#deletes.getOrInsertComputed(r, () => []).push({ kind: "rows" })
		}
		for (const d of whole) {
			this.#deletes
				.getOrInsertComputed(d.relation, () => [])
				.push({
					kind: "whole",
					fields: d.fields,
					with: whole.filter((o) => o !== d && !written(o.relation))
				})
		}
	}

	/** Each relation the served ChangeSets write, in code point order. */
	relations(): ReadonlyArray<string> {
		return [...new Set([...this.#inserts, ...this.#updates, ...this.#deletes.keys()])].toSorted(
			compareStrings
		)
	}

	/** How the served ChangeSets write `relation` (WrittenBy `served`), at no group a member reads yet (groupedWrites). */
	of(relation: string): ServedBy {
		return {
			kind: "served",
			inserts: this.#inserts.has(relation),
			updates: this.#updates.has(relation),
			deletes: this.#deletes.get(relation) ?? [],
			grouped: []
		}
	}
}

/** A relation's writes by served ChangeSets alone (WrittenBy `served`). */
type ServedBy = Extract<WrittenBy, { readonly kind: "served" }>

/** The writes `by` states of its relation (RelationWrite), inserts, updates, then each deletion in its order. */
const relationWritesOf = (by: ServedBy): ReadonlyArray<RelationWrite> => [
	...(by.inserts ? [{ kind: "insert" } as const] : []),
	...(by.updates ? [{ kind: "update" } as const] : []),
	...by.deletes.map((deletion): RelationWrite => ({ kind: "delete", deletion }))
]

/**
 * A ChangeSet compiled from an installation's snapshot alone (adapter/served/compile.ts SnapshotCompiler) whose writes
 * the installation's recorded writes do not hold: by relation, in code point order, each write of it (RelationWrite)
 * that would change what a proof reads of how calls write the relation (analysis/isolation/borrows.ts unheldWrites).
 * Every member generate proved read those writes as every write another call can make (BorrowInstallation `by`), and
 * so does this one, so a write beyond them would be proved against writers no proof saw. Its remedy is the
 * configuration's: list the ChangeSet in the login's workload and run grizzle generate.
 */
export interface UnrecordedWrite {
	readonly _tag: "UnrecordedWrite"
	readonly login: string
	readonly relations: NonEmptyReadonlyArray<{
		readonly relation: string
		readonly writes: NonEmptyReadonlyArray<RelationWrite>
	}>
}

/**
 * Each ChangeSet of `login`'s workload that runs on one of its roles, named under the installation as `named`, as one
 * whose every write the installation `installation` holds (analysis/isolation/borrows.ts unheldWrites), the
 * snapshot's, or the first, in role and program order, that writes beyond it (UnrecordedWrite), by its role and
 * program: so the installation with the ChangeSet served beside every member generate proved is, to every proof, the
 * installation they were proved over. Its writes are read as generate reads a served member's (ServedWrites), over
 * `laws`, its login's base's, which holds every family of the relations its login writes (no level states a family
 * over a lower relation).
 */
export const recordedChanges = (
	laws: LawModel,
	installation: BorrowInstallation,
	login: {
		readonly name: string
		readonly roles: ReadonlyArray<ParsedRole>
		readonly workload: ReadonlyArray<ParsedWorkload>
	},
	named: NamedLogin
): Result.Result<
	void,
	{ readonly role: string; readonly program: string; readonly error: UnrecordedWrite }
> => {
	const ranged = rangeKeyed(laws)
	for (const role of named.roles) {
		const parsed = login.roles.find((r) => r.desc.name === RoleName(role.owned.name))
		for (const program of parsed === undefined ? [] : programsOn(parsed, login.workload)) {
			if (program.kind !== "changeSet") {
				continue
			}
			const own = new ServedWrites(laws.families, ranged)
			own.member(program.desc.changeSet, roleTargets(role.owned))
			const relations = own.relations().flatMap((relation) => {
				const writes = unheldWrites(installation, relation, relationWritesOf(own.of(relation)))
				return isNonEmpty(writes) ? [{ relation, writes }] : []
			})
			if (isNonEmpty(relations)) {
				return Result.err({
					role: role.owned.name,
					program: program.name,
					error: { _tag: "UnrecordedWrite", login: login.name, relations }
				})
			}
		}
	}
	return Result.ok(undefined)
}

/**
 * `writes` with each served relation's groups the members read (core/certificate.ts WrittenBy `grouped`): those it
 * groups already and every group of `groups`, the members' reads' that nothing else holds (analysis/isolation/borrows.ts MemberBorrows `groups`), at
 * the relation whose rows it reads, each once, in their texts' order. A relation a role with no change member writes
 * keeps `direct`: its writes take no borrow, so no read of its groups is held.
 */
const groupedWrites = (
	writes: ReadonlyArray<InstalledWrite>,
	groups: ReadonlyArray<GroupRead>
): ReadonlyArray<InstalledWrite> => {
	const byChild = new Map<string, Array<GroupRead>>()
	for (const g of groups) {
		byChild.getOrInsertComputed(g.child, () => []).push(g)
	}
	return writes.map((w): InstalledWrite => {
		if (w.by.kind !== "served") {
			return w
		}
		const text = (g: GroupedReference): string =>
			`${g.fields.join(",")} -> ${g.relation}(${g.columns.join(",")})`
		const at = new Map([
			...w.by.grouped.map((g) => [text(g), g] as const),
			...(byChild.get(w.relation) ?? []).map(
				(g) => [text(g), { relation: g.relation, fields: g.fields, columns: g.columns }] as const
			)
		])
		return {
			...w,
			by: {
				...w.by,
				grouped: [...at].toSorted(([a], [b]) => compareStrings(a, b)).map(([, g]) => g)
			}
		}
	})
}

/**
 * Every login's change members compiled by `compile` over the installation of `writes` (installedBorrows), then, where
 * their reads read a group nothing else holds (MemberBorrows `groups`), over the installation of `writes` so regrouped
 * (groupedWrites), whose served writes of each such relation borrow the referenced row's unit at the group: each
 * member that reads such a group, writes a relation the regrouping groups, or reads an immutable fact of one
 * (MemberBorrows `facts`), which the group's lock may now hold where the gate judged it, compiled again, every other
 * kept as it first compiled, its proof one the regrouping leaves as it was (`kept`); and the writes the compile is
 * proved over. Every member's groups are its facts' alone, whatever the installation's, so one regrouping is the
 * fixpoint: a member compiles at most twice, and only one the groups name.
 */
export const regroupedChanges = <
	E extends { readonly compiled: { readonly locks: LockProof } },
	R extends { readonly members: ReadonlyMap<string, Variants<ChangeForm<E>>> },
	X
>(
	writes: ReadonlyArray<InstalledWrite>,
	installation: (writes: ReadonlyArray<InstalledWrite>) => BorrowInstallation,
	compile: (
		installation: BorrowInstallation,
		kept: KeptMembers<E>
	) => Result.Result<ReadonlyMap<LoginName, ReadonlyMap<RoleName, R>>, X>
): Result.Result<
	{
		readonly changes: ReadonlyMap<LoginName, ReadonlyMap<RoleName, R>>
		readonly writes: ReadonlyArray<InstalledWrite>
	},
	X
> =>
	Result.flatMap(compile(installation(writes), noneKept), (first) => {
		const entries = [...first.values()].flatMap((roles) =>
			[...roles.values()].flatMap((role) => [...role.members.values()].flatMap(variantsEntries))
		)
		const regrouped = groupedWrites(
			writes,
			entries.flatMap((e) => e.compiled.locks.groups)
		)
		const before = new Map(
			writes.map((w) => [w.relation, w.by.kind === "served" ? w.by.grouped.length : 0] as const)
		)
		const grouped = new Set(
			regrouped.flatMap((w) =>
				w.by.kind === "served" && w.by.grouped.length > (before.get(w.relation) ?? 0)
					? [w.relation]
					: []
			)
		)
		if (grouped.size === 0) {
			return Result.ok({ changes: first, writes })
		}
		const stale = (variants: Variants<ChangeForm<E>>): boolean =>
			variantsEntries(variants).some(
				(e) =>
					isNonEmpty(e.compiled.locks.groups) ||
					e.compiled.locks.written.some((r) => grouped.has(r)) ||
					e.compiled.locks.facts.some((r) => grouped.has(r))
			)
		return Result.map(
			compile(installation(regrouped), (login, role, program) => {
				const variants = first.get(login)?.get(role)?.members.get(program)
				return variants === undefined || stale(variants) ? undefined : variants
			}),
			(changes) => ({ changes, writes: regrouped })
		)
	})

/**
 * The installation's borrow facts, as the snapshot records them (deploy/snapshot/types.ts SnapshotDerived `borrows`,
 * physical/install/compile.ts InstalledBorrows `facts`): every relation's facts over the installation's law model, at
 * every level (`relations`, input.ts relationFacts, the laws its rule-over-query triggers discharge among them, whatever
 * level states them); each relation under a declared unit at its place there, a stored relation (D11) at the unit its
 * holders sit in, its theory's (Theory.stored `declared`), one list every reader reads membership from (`units`); the
 * stored relations, each with the sides of its holders' writes that can withdraw a row of it (StoredUpkeep
 * `withdrawing`) and its holders' fields that hold its own (StoredUpkeep `lineage`); the units sealed at founding; and
 * the relations a series is declared over. One value of the installation, made once from its whole law model
 * (borrowFacts), which every compile of every login proves its ChangeSets over (installedBorrows), generate's and a
 * served compile's from the snapshot alone alike, so a login over a level below proves its writes against every law
 * over the relations it writes, a level's above it among them, as generate certified it. Plain data, each map an
 * entry list and each set a list in code point order, so the snapshot records it as it is.
 */
export interface BorrowFacts {
	readonly relations: ReadonlyArray<RecordedRelation>
	readonly units: ReadonlyArray<PlacedRelation>
	readonly stored: ReadonlyArray<StoredFacts>
	readonly sealed: ReadonlyArray<string>
	readonly series: ReadonlyArray<string>
}

/** One relation's facts (RelationFacts), as BorrowFacts records them: its laws' witnesses as plain data. */
export interface RecordedRelation {
	readonly name: string
	readonly facts: Omit<RelationFacts, "triggerLaws"> & {
		readonly triggerLaws: ReadonlyArray<RecordedTriggerLaw>
	}
}

/** A rule over a query its deferred constraint triggers hold (TriggerLaw), its witnesses as plain data. */
export interface RecordedTriggerLaw {
	readonly law: LawId
	readonly witnesses: NonEmptyReadonlyArray<RecordedWitness>
	readonly held: LawHolding
	readonly readByReference: ReadonlyArray<string>
}

/** A shape of a law's violation (analysis/theory/query.ts Witness), each occurrence as plain data. */
export interface RecordedWitness {
	readonly rows: NonEmptyReadonlyArray<RecordedOccurrence>
	readonly present: ReadonlyArray<RecordedOccurrence>
	readonly absent: ReadonlyArray<RecordedOccurrence>
}

/**
 * One occurrence of a witness (analysis/theory/query.ts WitnessOccurrence): its relation, each field it binds with
 * its class, in field order, and every field it reads, in code point order.
 */
export interface RecordedOccurrence {
	readonly relation: string
	readonly fields: ReadonlyArray<{ readonly field: string; readonly class: number }>
	readonly reads: ReadonlyArray<string>
}

/** A relation under a declared unit, at its place there (UnitPlace). */
export interface PlacedRelation {
	readonly relation: string
	readonly place: UnitPlace
}

/**
 * A stored relation the judge's upkeep writes (D11): the sides of its holders' writes that can withdraw a row of it,
 * and, by each holder, the holder's field that holds each of its fields (Lineage), holders and fields in code point
 * order.
 */
export interface StoredFacts {
	readonly relation: string
	readonly withdrawing: ReadonlyArray<HolderSide>
	readonly lineage: ReadonlyArray<{
		readonly holder: string
		readonly fields: ReadonlyArray<{ readonly field: string; readonly holds: string }>
	}>
}

/** A witness's occurrence as BorrowFacts records it (RecordedOccurrence). */
const recordedOccurrence = (o: WitnessOccurrence): RecordedOccurrence => ({
	relation: o.relation,
	fields: [...o.fields]
		.toSorted(([a], [b]) => compareStrings(a, b))
		.map(([field, c]) => ({ field, class: c })),
	reads: [...o.reads].toSorted(compareStrings)
})

/** A recorded occurrence read back (WitnessOccurrence). */
const occurrenceOf = (o: RecordedOccurrence): WitnessOccurrence => ({
	relation: o.relation,
	fields: new Map(o.fields.map((f) => [f.field, f.class] as const)),
	reads: new Set(o.reads)
})

/**
 * The installation's borrow facts (BorrowFacts) over `artifacts`, the installation's over every relation of every
 * level: what the installation records (physical/install/compile.ts InstalledBorrows `facts`) and generate proves its
 * logins over, each made from the one law model.
 */
export const borrowFacts = (artifacts: {
	readonly laws: LawModel
	readonly names: PhysicalNames
}): BorrowFacts => {
	const owned = artifacts.laws.owned
	const upkeeps = artifacts.laws.theory.upkeeps
	return {
		relations: [...relationFacts(artifacts.laws, artifacts.names, triggerLawsOver)]
			.toSorted(([a], [b]) => compareStrings(a, b))
			.map(([name, facts]): RecordedRelation => ({
				name,
				facts: {
					...facts,
					triggerLaws: facts.triggerLaws.map((t) => ({
						law: t.law,
						witnesses: mapNonEmpty(t.witnesses, (w) => ({
							rows: mapNonEmpty(w.rows, recordedOccurrence),
							present: w.present.map(recordedOccurrence),
							absent: w.absent.map(recordedOccurrence)
						})),
						held: t.held,
						readByReference: t.readByReference
					}))
				}
			})),
		units: [
			...[...owned.unitOf].map(([relation, member]) => ({
				relation,
				place: placeIn(owned.units, member.unit, member.fields)
			})),
			...upkeeps.map((u) => ({
				relation: u.relation,
				place: placeIn(owned.units, u.stored.declared.unit, u.stored.declared.fields)
			}))
		],
		stored: upkeeps.map((u) => ({
			relation: u.relation,
			withdrawing: u.withdrawing,
			lineage: [...u.lineage]
				.toSorted(([a], [b]) => compareStrings(a, b))
				.map(([holder, fields]) => ({
					holder,
					fields: [...fields]
						.toSorted(([a], [b]) => compareStrings(a, b))
						.map(([field, holds]) => ({ field, holds }))
				}))
		})),
		sealed: [...owned.units.values()]
			.flatMap((u) => (u.sealed ? [u.name] : []))
			.toSorted(compareStrings),
		series: [
			...new Set(
				owned.statements.flatMap(({ statement: s }) => (s.kind === "series" ? [s.relation] : []))
			)
		].toSorted(compareStrings)
	}
}

/**
 * The borrow rules' installation (BorrowInstallation) of the installation's borrow facts `facts` (borrowFacts) and
 * `writes`, what its roles may write (installationWrites): what certification and each login's change compile build
 * once and both read, generate's over the facts it records and a served compile's over the facts the snapshot
 * records, so no member's verdict or lock plan reads another member's compile, and none reads the level its login is
 * over for what the installation holds.
 */
export const installedBorrows = (
	facts: BorrowFacts,
	writes: ReadonlyArray<InstalledWrite>
): BorrowInstallation =>
	borrowInstallation(
		new Map(
			facts.relations.map((r): readonly [string, RelationFacts] => [
				r.name,
				{
					...r.facts,
					triggerLaws: r.facts.triggerLaws.map((t): TriggerLaw => ({
						law: t.law,
						witnesses: mapNonEmpty(t.witnesses, (w) => ({
							rows: mapNonEmpty(w.rows, occurrenceOf),
							present: w.present.map(occurrenceOf),
							absent: w.absent.map(occurrenceOf)
						})),
						held: t.held,
						readByReference: t.readByReference
					}))
				}
			])
		),
		[new Map(writes.map((w) => [w.relation, new Set<TablePrivilege>(w.privileges)] as const))],
		new Map(facts.units.map((u) => [u.relation, u.place] as const)),
		new Map(facts.stored.map((r) => [r.relation, r.withdrawing] as const)),
		new Set(facts.sealed),
		new Set(facts.series),
		new Map(writes.map((w) => [w.relation, w.by] as const)),
		new Map(
			facts.stored.map(
				(r) =>
					[
						r.relation,
						new Map(
							r.lineage.map(
								(l) =>
									[l.holder, new Map(l.fields.map((f) => [f.field, f.holds] as const))] as const
							)
						)
					] as const
			)
		)
	)

/** A relation's place in the declared unit `unit` (UnitPlace): each field of the unit's heading with the relation's
 * field that holds it, `fields` in the heading's order. */
const placeIn = (
	units: ReadonlyMap<string, OwnedUnit>,
	unit: string,
	fields: NonEmptyReadonlyArray<string>
): UnitPlace => {
	const declared = units.get(unit)
	if (declared === undefined) {
		defect(`a relation under unit ${unit}, which its schema declares`)
	}
	return {
		unit,
		fields: mapNonEmpty(declared.heading, (h, i) => {
			const field = fields[i]
			if (field === undefined) {
				defect("a relation under a unit holds each field of the unit's declared heading")
			}
			return { key: h.field, field }
		})
	}
}
