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
	type UnitPlace
} from "#compiler/analysis/isolation/borrows.ts"
import {
	type EqualedField,
	type InstalledWrite,
	type ServedDeletion,
	type WrittenBy,
	writePrivileges
} from "#compiler/core/certificate.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { compareStrings } from "#compiler/core/order.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"
import type { ChangeSetDesc, EqualedDesc } from "#compiler/ir/desc.ts"
import { triggerLawsOver } from "#compiler/laws/model/model.ts"
import { checkedRole, grantedPrivileges } from "#compiler/physical/ddl/roles.ts"
import type { ParamSource } from "#compiler/physical/install/plan.ts"
import { rangeKeyed, relationFacts } from "#compiler/program/isolation/input.ts"
import type { SchemaArtifacts } from "#compiler/program/schema.ts"
import type { ChangeLogin } from "#compiler/program/workload/change.ts"
import { programsOn } from "#compiler/program/workload/roles.ts"
import type { OwnedUnit } from "#compiler/schema/own.ts"

/**
 * What every role of every login an installation serves may write, by relation, in code point order: the privileges
 * that write (INSERT, UPDATE, DELETE) any role holds on it, as its grant plan holds them over its checked world
 * (physical/ddl/roles.ts grantedPrivileges), and how its calls write it (core/certificate.ts WrittenBy): `direct` where
 * a role none of whose programs is a ChangeSet holds such a privilege, else every write of it the ChangeSets of the
 * logins' workloads state (servedWrites). What the borrow rules read of the logins (installedBorrows), which the
 * snapshot records (deploy/snapshot/types.ts SnapshotDerived `borrows`), so a served compile from the snapshot alone,
 * of one login, proves its members over every login's writes as generate did. A role whose world does not check is the
 * CompileError its check refuses with.
 */
export const installationWrites = <S extends ParamSource>(
	artifacts: SchemaArtifacts,
	logins: ReadonlyArray<ChangeLogin<S>>
): Result.Result<ReadonlyArray<InstalledWrite>, CompileError> => {
	const writes = new Map<string, Set<TablePrivilege>>()
	const direct = new Set<string>()
	const served = new ServedWrites(artifacts.laws.families, rangeKeyed(artifacts.laws))
	for (const login of logins) {
		for (const role of login.named.roles) {
			const checked = checkedRole(artifacts.derived.schema, role)
			if (!checked.ok) {
				return checked
			}
			const parsed = login.roles.find((r) => r.desc.name === role.owned.name)
			const running = parsed === undefined ? Result.ok([]) : programsOn(parsed, login.workload)
			if (!running.ok) {
				return running
			}
			const changes = running.value.flatMap((p) =>
				p.kind === "changeSet" ? [p.desc.changeSet] : []
			)
			for (const change of changes) {
				served.member(change)
			}
			for (const [relation, held] of grantedPrivileges(artifacts.laws, checked.value.checked)) {
				const at = writes.getOrInsertComputed(relation, () => new Set<TablePrivilege>())
				for (const p of held) {
					if (p !== "SELECT") {
						at.add(p)
						if (changes.length === 0) {
							direct.add(relation)
						}
					}
				}
			}
		}
	}
	return Result.ok(
		[...writes]
			.filter(([, held]) => held.size > 0)
			.toSorted(([a], [b]) => compareStrings(a, b))
			.map(([relation, held]) => ({
				relation,
				privileges: writePrivileges.filter((p) => held.has(p)),
				by: direct.has(relation) ? { kind: "direct" as const } : served.of(relation)
			}))
	)
}

/** A field-equality member's fields as a whole deletion states them (EqualedField), in field order. */
const equaledFields = (
	fields: Readonly<Record<string, EqualedDesc>>
): ReadonlyArray<EqualedField> =>
	Object.entries(fields)
		.map(([field, e]): EqualedField => ({
			field,
			value: e.kind === "param" ? `:${e.name}` : `literal ${JSON.stringify(e.value)}`
		}))
		.toSorted((a, b) => compareStrings(a.field, b.field))

/**
 * Every write the served ChangeSets state of each relation (core/certificate.ts WrittenBy `served`), gathered member by
 * member: each member's own writes, and the family writes each implies over the law model's families: an insert or a
 * put of an owner inserts (and a put updates and deletes) the rows of each family it owns, at any depth; a delete of an
 * owner deletes them; and any write of a member updates its owner's row at the member's group. A put of a relation
 * inserts and updates it, and deletes rows of it only where its primary key holds a range (`rangeKeyed`): a put leaves
 * a row at each value of the key it writes, the row it finds there kept or its fields outside the key set, so at a key
 * of scalars it makes no row absent at any value of the key, and at a key holding a range it displaces every row of its
 * scalars whose range overlaps its own, each at another value of the key. A whole deletion (ServedDeletion `whole`) is a
 * field-equality delete; its `with`, every other such delete of its ChangeSet of a relation the ChangeSet writes no row
 * of by any other write, its own or one implied.
 */
export class ServedWrites {
	readonly #owned = new Map<string, Array<string>>()
	readonly #ownerOf = new Map<string, Array<string>>()
	readonly #rangeKeyed: ReadonlySet<string>
	readonly #inserts = new Set<string>()
	readonly #updates = new Set<string>()
	readonly #deletes = new Map<string, Array<ServedDeletion>>()

	constructor(
		families: ReadonlyArray<{
			readonly member: { readonly name: string }
			readonly owner: { readonly name: string }
		}>,
		ranged: ReadonlySet<string>
	) {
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

	/** One ChangeSet's writes, its implied family writes among them. */
	member(change: ChangeSetDesc): void {
		const inserts = new Set<string>()
		const updates = new Set<string>()
		const rows = new Set<string>()
		const whole: Array<{
			readonly relation: string
			readonly fields: NonEmptyReadonlyArray<EqualedField>
		}> = []
		for (const m of change.strata.flatMap((st) => st.members)) {
			const members = this.#membersOf(m.relation)
			for (const owner of this.#ownerOf.get(m.relation) ?? []) {
				updates.add(owner)
			}
			switch (m.op) {
				case "insert":
					inserts.add(m.relation)
					for (const r of members) {
						inserts.add(r)
					}
					break
				case "put":
					inserts.add(m.relation)
					updates.add(m.relation)
					if (this.#rangeKeyed.has(m.relation)) {
						rows.add(m.relation)
					}
					for (const r of members) {
						inserts.add(r)
						updates.add(r)
						rows.add(r)
					}
					break
				case "delete": {
					const fields = m.member.kind === "equal" ? equaledFields(m.member.fields) : []
					if (isNonEmpty(fields)) {
						whole.push({ relation: m.relation, fields })
					} else {
						rows.add(m.relation)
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

	/** How the served ChangeSets write `relation` (WrittenBy `served`). */
	of(relation: string): WrittenBy {
		return {
			kind: "served",
			inserts: this.#inserts.has(relation),
			updates: this.#updates.has(relation),
			deletes: this.#deletes.get(relation) ?? []
		}
	}
}

/**
 * The borrow rules' installation over `artifacts`, the installation's over every relation, and `writes`, what its roles
 * may write (installationWrites): each relation's facts from its law model (input.ts relationFacts); the writes; each
 * relation under a declared unit at its place there, a stored relation (D11) at the unit its holders sit in, its
 * theory's (Theory.stored `declared`), one map every reader reads membership from; the stored relations; and the
 * relations a series is declared over. What
 * certification and each login's change compile build once and both read, so no member's verdict or lock plan reads
 * another member's compile.
 */
export const installedBorrows = (
	artifacts: SchemaArtifacts,
	writes: ReadonlyArray<InstalledWrite>
): BorrowInstallation => {
	const owned = artifacts.laws.owned
	const units = new Map<string, UnitPlace>()
	for (const [relation, member] of owned.unitOf) {
		units.set(relation, placeIn(owned.units, member.unit, member.fields))
	}
	/**
	 * The stored relations the judge writes at COMMIT, each with the declared unit it sits in: exactly those its upkeep
	 * statements write (analysis/theory/theory.ts upkeeps), each at its admitted unit.
	 */
	const kept = artifacts.laws.theory.upkeeps.map((u) => ({
		name: u.relation,
		declared: u.stored.declared
	}))
	for (const r of kept) {
		units.set(r.name, placeIn(owned.units, r.declared.unit, r.declared.fields))
	}
	return borrowInstallation(
		relationFacts(artifacts.laws, triggerLawsOver),
		[new Map(writes.map((w) => [w.relation, new Set<TablePrivilege>(w.privileges)] as const))],
		units,
		new Set(kept.map((r) => r.name)),
		new Set([...owned.units.values()].flatMap((u) => (u.sealed ? [u.name] : []))),
		new Set(owned.statements.flatMap((s) => (s.kind === "series" ? [s.relation] : []))),
		new Map(writes.map((w) => [w.relation, w.by] as const))
	)
}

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
