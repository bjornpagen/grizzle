import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty, mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { isCanonicalName } from "#compiler/analysis/derived/canonical.ts"
import type {
	FamilyGroup,
	GeneratedLawColumn,
	InsertsFact,
	IsolationInput,
	MemberFacts,
	PinnedField,
	Reference,
	RelationFacts,
	RoleFacts,
	TriggerLaw
} from "#compiler/analysis/isolation/facts.ts"
import { compareStrings } from "#compiler/core/order.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"
import type { ScalarExpr } from "#compiler/ir/expr.ts"
import type { Family } from "#compiler/ir/family.ts"
import { columnKey, type NativeColumn } from "#compiler/ir/law.ts"
import type { PhysicalNames } from "#compiler/ir/physical.ts"
import type { LawModel } from "#compiler/laws/model/model.ts"
import { equalityOperands } from "#compiler/logical/props.ts"
import { lowerLiteral } from "#compiler/lower/conservative/expr/index.ts"
import type { OwnedRelation } from "#compiler/schema/own.ts"
import { printExpr } from "#compiler/sql/print.ts"

/**
 * One role of one login as the isolation facts read it: the login's and the role's names, what its grant plan is read
 * from (`checked`, its checked schema), the names its members' statements are resolved through, and its change
 * members, each by its name with its compile as the extractor takes it. The builder reads none of them but the names:
 * each goes to the function that reads it.
 */
export interface RoleSource<Checked, Names, Compiled> {
	readonly login: string
	readonly role: string
	readonly checked: Checked
	readonly names: Names
	readonly members: SourceMembers<Compiled>
}

/**
 * A role's change members as the builder takes them: `served`, each by its name with its compile; or `none`, where it
 * has no change member, so its writes are unknown (RoleWrites).
 */
export type SourceMembers<Compiled> =
	| {
			readonly kind: "served"
			readonly members: ReadonlyArray<{ readonly name: string; readonly compiled: Compiled }>
	  }
	| { readonly kind: "none" }

/**
 * What an installation's isolation facts are built from: its law model, over every relation, and its names, every
 * role of every login over its base, and the function that gives each part of the facts, each its owner's:
 *
 * - `triggerLawsOver` (laws/model/model.ts): the laws a relation's rule-over-query triggers still discharge, each with
 *   its rule's witnesses;
 * - `grantedPrivileges` (physical/ddl/roles.ts): a role's table privileges by relation, as its grant plan holds them;
 * - `readableRelations` (physical/ddl/roles.ts): every relation a statement of a role can read, as its grants let it,
 *   which bounds the reads of a role with no change member;
 * - `memberFacts` (program/isolation/extract.ts): a change member's statements, one set per variant of it that sends
 *   any.
 *
 * Each is required, so a fact no builder gives is a type error, never a default.
 */
export interface IsolationSources<Checked, Names, Compiled> {
	readonly model: LawModel
	/** The installation's names, which each law column's guard's constants are lowered over (generatedColumns). */
	readonly names: PhysicalNames
	readonly roles: ReadonlyArray<RoleSource<Checked, Names, Compiled>>
	readonly triggerLawsOver: (model: LawModel, relation: string) => ReadonlyArray<TriggerLaw>
	readonly grantedPrivileges: (
		model: LawModel,
		checked: Checked
	) => ReadonlyMap<string, ReadonlySet<TablePrivilege>>
	readonly readableRelations: (model: LawModel, checked: Checked) => ReadonlyArray<string>
	readonly memberFacts: (
		name: string,
		compiled: Compiled,
		names: Names
	) => ReadonlyArray<MemberFacts>
}

/** Values by the declared name of the relation each belongs to, each relation's in the order given. */
const byRelation = <V>(
	entries: ReadonlyArray<readonly [string, V]>
): ReadonlyMap<string, ReadonlyArray<V>> => {
	const grouped = new Map<string, Array<V>>()
	for (const [relation, value] of entries) {
		grouped.getOrInsertComputed(relation, () => []).push(value)
	}
	return grouped
}

/**
 * The declared keys of each relation by its declared name, each by its columns' texts (ir/law.ts columnKey): its
 * primary key's native and each UNIQUE native, a law column by its identifier, so a key a law adds over law columns (a
 * selected side's, a family's slot) is the key PostgreSQL enforces, which a check by those columns
 * finds one row of at most and no read of fields alone binds whole. A range key (WITHOUT OVERLAPS) is no key a read by its
 * columns is a point read of.
 */
const nativeKeys = (model: LawModel): ReadonlyMap<string, ReadonlyArray<ReadonlyArray<string>>> =>
	byRelation(
		model.natives.flatMap(({ object }): ReadonlyArray<readonly [string, ReadonlyArray<string>]> => {
			if (object.kind === "PrimaryKey") {
				return [[object.relation.name, object.columns.map((field) => field.name)]]
			}
			return object.kind === "Unique" ? [[object.relation.name, object.columns.map(columnKey)]] : []
		})
	)

/** The primary key's fields of each relation by its declared name (RelationFacts `primary`). */
const primaryKeys = (model: LawModel): ReadonlyMap<string, ReadonlyArray<string>> =>
	new Map(
		model.natives.flatMap(({ object }) =>
			object.kind === "PrimaryKey"
				? [[object.relation.name, object.columns.map((field) => field.name)] as const]
				: []
		)
	)

/**
 * The relations whose primary key holds a range (laws/model/plan.ts PrimaryKeyPlan `WithoutOverlaps`), by declared
 * name: each insertion into one meets the stored rows its range overlaps, and a put of one displaces each of them, at
 * another value of the key (program/isolation/borrows.ts ServedWrites).
 */
export const rangeKeyed = (model: LawModel): ReadonlySet<string> =>
	new Set<string>(
		model.natives.flatMap(({ object }) =>
			object.kind === "WithoutOverlaps" && object.key.kind === "primary"
				? [object.relation.name]
				: []
		)
	)

/**
 * Each range key's scalar columns by its relation's declared name (RelationFacts `exclusions`): a WITHOUT OVERLAPS key's,
 * primary or candidate, every column but its range, by its text as nativeKeys names it.
 */
const nativeExclusions = (
	model: LawModel
): ReadonlyMap<string, ReadonlyArray<ReadonlyArray<string>>> =>
	byRelation(
		model.natives.flatMap(({ object }): ReadonlyArray<readonly [string, ReadonlyArray<string>]> =>
			object.kind === "WithoutOverlaps"
				? [[object.relation.name, object.key.scalars.map(columnKey)]]
				: []
		)
	)

/**
 * The relations of `model` each of which sits in its derived unit (core/certificate.ts BorrowLock `rows`), in code
 * point order: every relation with a primary key of scalars (primaryKeys) that no declared unit holds, neither
 * under one by its key (Owned `unitOf`) nor a stored relation the judge keeps at its holders' unit (analysis/theory/
 * theory.ts upkeeps), exactly those analysis/isolation/borrows.ts rowsPlace places.
 */
export const derivedUnitRelations = (model: LawModel): ReadonlyArray<string> => {
	const kept = new Set(model.theory.upkeeps.map((u) => u.relation))
	return [...primaryKeys(model)]
		.flatMap(([relation, fields]) =>
			fields.length > 0 && !model.owned.unitOf.has(relation) && !kept.has(relation)
				? [relation]
				: []
		)
		.toSorted(compareStrings)
}

/**
 * The law columns of each relation generated from one of its fields, by its declared name (RelationFacts
 * `generated`): every LawColumn native whose value is generated from a term that is a field of its relation, guarded or
 * not, with each field its guard pins (pinOf), and whether every conjunct of its guard pins one (`pinned`).
 */
export const generatedColumns = (
	model: LawModel,
	names: PhysicalNames
): ReadonlyMap<string, ReadonlyArray<GeneratedLawColumn>> =>
	byRelation(
		model.natives.flatMap(({ object: o }): ReadonlyArray<readonly [string, GeneratedLawColumn]> => {
			if (o.kind !== "LawColumn" || o.value.kind !== "generated") {
				return []
			}
			const fieldOf = (e: ScalarExpr): ReadonlyArray<string> =>
				e.kind === "column" && o.relation.fields.some((f) => f.name === e.column.name)
					? [e.column.name]
					: []
			const conjuncts = o.value.guard.map((g) => pinOf(names, fieldOf, g))
			const pinned = conjuncts.every(isNonEmpty)
			return fieldOf(o.value.term).map((field) => [
				o.relation.name,
				{ column: o.column, field, pins: conjuncts.flat(), pinned }
			])
		})
	)

/**
 * The field a guard's conjunct `g` pins (facts.ts PinnedField): of `f = c` or `c = f`, a field `f` of the row
 * (`fieldOf`) and a literal `c`, `f` at `c` lowered as a statement's literal is (lowerLiteral), the constant a read of
 * `f` at `c` binds (program/isolation/extract.ts valueBinding); none of any other conjunct.
 */
const pinOf = (
	names: PhysicalNames,
	fieldOf: (e: ScalarExpr) => ReadonlyArray<string>,
	g: ScalarExpr
): ReadonlyArray<PinnedField> => {
	const operands = equalityOperands(g)
	const sides = operands === undefined ? [] : [operands, [operands[1], operands[0]] as const]
	return sides.flatMap(([f, c]) => {
		const e = c.kind === "literal" ? lowerLiteral(names, c.value, c.type) : undefined
		return e?.kind === "literal"
			? fieldOf(f).map((field) => ({
					field,
					constant: { kind: "constant", spelled: printExpr(e), value: e.value, type: e.type }
				}))
			: []
	})
}

/**
 * The families each member relation is the member of, by its declared name (RelationFacts `families`): each family of
 * the law model, by its owner and its group's fields.
 */
const familyGroups = (model: LawModel): ReadonlyMap<string, ReadonlyArray<FamilyGroup>> =>
	byRelation(
		model.families.map((family): readonly [string, FamilyGroup] => [
			family.member.name,
			{
				owner: family.owner.name,
				group: mapNonEmpty(family.group, (g) => ({ field: g.member.name, owner: g.owner.name })),
				kept: keptColumns(family)
			}
		])
	)

/**
 * The member columns `family` alone writes (FamilyGroup `kept`), a field by its name and a law column by its
 * identifier: its successor, its index, an ordered family's or a tree's drawn field and a counted family's law column,
 * each fold plane's running values, and every column its owner and predecessor axes fill on the member from the row
 * they reference, each a value the host draws from its family's rows and no write states.
 */
const keptColumns = (family: Family): ReadonlyArray<string> => {
	const named = (c: NativeColumn): string => (c.kind === "law" ? c.column : c.field.name)
	return [
		...new Set([
			family.next,
			named(family.shape.index),
			...family.folds.flatMap((fold) =>
				fold.planes.flatMap((plane) => [named(plane.before), named(plane.after)])
			),
			...[...family.axes.owner, ...family.axes.predecessor].map((pair) => named(pair.from))
		])
	]
}

/**
 * The counted groups of each member relation by its declared name: for each family whose owner is immutable, so the
 * count the owner holds is fixed once it is written, the member's group fields, by name in key order.
 */
const countedGroups = (
	model: LawModel
): ReadonlyMap<string, ReadonlyArray<ReadonlyArray<string>>> =>
	byRelation(
		model.families.flatMap((family): ReadonlyArray<readonly [string, ReadonlyArray<string>]> =>
			family.owner.mutable ? [] : [[family.member.name, family.group.map((g) => g.member.name)]]
		)
	)

/**
 * The references of each relation by its declared name: every foreign key it holds, deferrable or not, a native one, a
 * lowered containment's and a PERIOD key's alike, by the relation it references, that relation's columns it references
 * by their texts in the order of its key, a law column by its identifier as the relation's keys name it. A PERIOD key's
 * range is left out, which its check reads by overlap.
 */
const nativeReferences = (model: LawModel): ReadonlyMap<string, ReadonlyArray<Reference>> =>
	byRelation(
		model.natives.flatMap(({ object }): ReadonlyArray<readonly [string, Reference]> => {
			if (object.kind !== "ForeignKey" && object.kind !== "PeriodForeignKey") {
				return []
			}
			const reference: Reference = {
				relation: object.target.name,
				pairs: object.columns.map((column, i) => ({
					from: columnKey(column),
					to: columnKey(
						defined(
							object.targetColumns[i],
							"a foreign key's target column for each of its columns"
						)
					)
				})),
				checked: object.deferrable ? "deferrable" : "immediate"
			}
			return [[object.relation.name, reference]]
		})
	)

/** What an insertion into a relation meets at its primary key: a raced relation's race at that key's fields, any other's
 * a repeatable insertion's. */
const insertsOf = (relation: OwnedRelation): InsertsFact =>
	relation.kind === "relation" && relation.inserts === "race"
		? { kind: "race", key: relation.desc.primaryKey }
		: { kind: "repeatable" }

/** What an insertion into a stored canonical relation's table meets, as into a derived relation's: its upkeep's rows. */
const derivedInserts: InsertsFact = Object.freeze({ kind: "repeatable" })

/**
 * The stored relations a write of each relation keeps, by the relation's name (RelationFacts `upkept`): each stored
 * relation whose upkeep reads its rows (analysis/theory/unit.ts StoredUpkeep `reads`), then each whose upkeep reads one
 * of those, until none is added, each once, in name order.
 */
const upkeptOf = (model: LawModel): ReadonlyMap<string, ReadonlyArray<string>> => {
	const readers = new Map<string, Set<string>>()
	for (const u of model.theory.upkeeps) {
		for (const r of u.reads) {
			readers.getOrInsertComputed(r.relation, () => new Set()).add(u.relation)
		}
	}
	return new Map(
		[...readers.keys()].map((relation) => {
			const kept = new Set<string>()
			const pending = [...(readers.get(relation) ?? [])]
			for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
				if (!kept.has(next)) {
					kept.add(next)
					for (const reader of readers.get(next) ?? []) {
						pending.push(reader)
					}
				}
			}
			return [relation, [...kept].toSorted(compareStrings)] as const
		})
	)
}

/**
 * Each derived relation's proven keys by its name, none within another: every key its definition proves (ViewRead
 * `keys`), and each key a dependency its columns hold makes of another, the dependency's determinants in place of the
 * fields it determines, until none is new, a key found within kept ones dropping them (`kept`) and one a kept key is
 * within never kept: a member of a key's class, a column equal to the field it is of (ViewKey `members`), and the
 * field the column; an alternative of a factor, its columns beside the fields given before it, and the factor's fields
 * (ViewKey `alternatives`); and a dependency a containment gives (ViewRead `determined`). Each key found is a key of
 * every fact the relation holds, as a declared key is, so a read binding it reads one row there, and a read binding a
 * dropped one binds a kept key within it: metis's SittingTest, keyed by its assignment's number, is keyed by its
 * stage, the number cast into the ledger's key.
 */
const derivedKeys = (model: LawModel): ReadonlyMap<string, ReadonlyArray<ReadonlyArray<string>>> =>
	new Map(
		model.checked.derived.map((d) => {
			const dependencies: ReadonlyArray<{
				readonly by: ReadonlyArray<string>
				readonly fields: ReadonlyArray<string>
			}> = [
				...d.read.keys.flatMap((k) => [
					...k.members.flatMap((m) => [
						{ by: [m.column], fields: [m.of] },
						{ by: [m.of], fields: [m.column] }
					]),
					...k.alternatives.flatMap((a) => [
						{ by: [...a.columns, ...a.given], fields: a.of },
						{ by: [...a.of, ...a.given], fields: a.columns }
					])
				]),
				...d.read.determined
			]
			/** Whether every field of `key` is a field of `of`. */
			const within = (key: ReadonlyArray<string>, of: ReadonlyArray<string>): boolean =>
				key.every((f) => of.includes(f))
			let kept: ReadonlyArray<ReadonlyArray<string>> = []
			const found: Array<ReadonlyArray<string>> = []
			const add = (key: ReadonlyArray<string>): void => {
				const sorted = [...new Set(key)].toSorted(compareStrings)
				if (!kept.some((k) => within(k, sorted))) {
					kept = [...kept.filter((k) => !within(sorted, k)), sorted]
					found.push(sorted)
				}
			}
			for (const k of d.read.keys) {
				add(k.fields)
			}
			for (const key of found) {
				for (const dep of dependencies) {
					if (key.some((f) => dep.fields.includes(f) && !dep.by.includes(f))) {
						add([...key.filter((f) => !dep.fields.includes(f)), ...dep.by])
					}
				}
			}
			return [d.name, kept] as const
		})
	)

/**
 * The facts of every relation the installation holds, by its name (analysis/isolation/facts.ts RelationFacts): each
 * relation the model's owned schema states, at every level, stored, closed and derived alike, by its declared name, and
 * each stored canonical relation of an import no declaration names (analysis/derived/canonical.ts), `__canonical_
 * <digest>`, whose table a write's upkeep keeps, a rule's witness reads by its name and a role reads through its whole
 * view (program/isolation/member-facts.ts extractNames), as a derived relation's: the laws its rule-over-query triggers
 * still discharge (`triggerLawsOver`), its declared keys and, of a derived relation, the keys its definition proves
 * (`derivedKeys`), its law columns generated from a field, each guard's constants lowered over the installation's
 * `names` (`generatedColumns`), its primary key (`primaryKeys`), its counted groups, the families it is the member of
 * (`familyGroups`), its references, what an insertion into it meets, and the stored relations a write of it keeps
 * (`upkeptOf`). The relation half of isolationInput, which the borrow rules' installation reads too
 * (program/isolation/borrows.ts borrowInstallationOf).
 */
export const relationFacts = (
	model: LawModel,
	names: PhysicalNames,
	triggerLawsOver: (model: LawModel, relation: string) => ReadonlyArray<TriggerLaw>
): ReadonlyMap<string, RelationFacts> => {
	const keys = nativeKeys(model)
	const proven = derivedKeys(model)
	const exclusions = nativeExclusions(model)
	const generated = generatedColumns(model, names)
	const families = familyGroups(model)
	const counted = countedGroups(model)
	const references = nativeReferences(model)
	const upkept = upkeptOf(model)
	const primary = primaryKeys(model)
	const factsOf = (name: string, inserts: InsertsFact): readonly [string, RelationFacts] => [
		name,
		{
			triggerLaws: triggerLawsOver(model, name),
			keys: [...(keys.get(name) ?? []), ...(proven.get(name) ?? [])],
			primary: primary.get(name) ?? [],
			exclusions: exclusions.get(name) ?? [],
			generated: generated.get(name) ?? [],
			countedGroups: counted.get(name) ?? [],
			families: families.get(name) ?? [],
			references: references.get(name) ?? [],
			containments: model.checked.containments.whole.get(name) ?? [],
			inserts,
			upkept: upkept.get(name) ?? []
		}
	]
	return new Map<string, RelationFacts>([
		...Object.entries(model.owned.relations).map(([name, relation]) =>
			factsOf(name, insertsOf(relation))
		),
		...model.checked.derived.flatMap((d) =>
			isCanonicalName(d.name) ? [factsOf(d.name, derivedInserts)] : []
		)
	])
}

/**
 * The isolation facts of an installation (analysis/isolation/facts.ts IsolationInput), total by construction: one
 * RelationFacts for every relation it holds (relationFacts), each its owned schema states, at every level, stored,
 * closed and derived alike, by its declared name, and each stored canonical relation no declaration names, by its
 * canonical name, and one RoleFacts for every role of `sources`, in their order, its privileges its grant plan's and its
 * members' facts the extractor's for each of its change members, in member order, every variant's: its writes served,
 * or unknown where it has no change member, so it writes by direct SQL alone, bounded by what its grants let it read
 * (RoleWrites).
 */
export const isolationInput = <Checked, Names, Compiled>(
	sources: IsolationSources<Checked, Names, Compiled>
): IsolationInput => {
	const { model } = sources
	const relations = relationFacts(model, sources.names, sources.triggerLawsOver)
	const roles = sources.roles.map((role): RoleFacts => ({
		login: role.login,
		role: role.role,
		privileges: sources.grantedPrivileges(model, role.checked),
		writes:
			role.members.kind === "none"
				? { kind: "unknown", readable: sources.readableRelations(model, role.checked) }
				: {
						kind: "served",
						members: role.members.members.flatMap((member) =>
							sources.memberFacts(member.name, member.compiled, role.names)
						)
					}
	}))
	return { relations, roles }
}
