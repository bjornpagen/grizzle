import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	appendNonEmpty,
	dedupeNonEmpty,
	isNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { Refusal } from "#compiler/core/canonical.ts"
import { unsupported } from "#compiler/core/errors.ts"
import { identifierOf } from "#compiler/core/identity.ts"
import type { ColumnIdent, ConstraintName, LawId } from "#compiler/core/ids.ts"
import type { SourceLoc } from "#compiler/core/loc.ts"
import type { ScalarExpr } from "#compiler/ir/expr.ts"
import {
	lawColumnGuard,
	isRangeField,
	type LawField,
	type LawRelation,
	type NativeColumn,
	type NativeOf,
	plainFields,
	type NativeRangeColumn,
	type RangeField,
	type RelationInfo,
	type RowGuard
} from "#compiler/ir/law.ts"
import type { KeyedRelation, NamedNative, NamedPrimaryKey } from "#compiler/laws/model/model.ts"
import { type LawColumnPlan, termGuards } from "#compiler/laws/model/plan.ts"
import type { RecordedLaw } from "#compiler/types/changeset/changeset.ts"

/** The installed constraint or unique index name of a unique object, and the law its violation reports, with its
 * description. */
interface Named {
	readonly name: ConstraintName
	readonly law: LawId
	readonly described: RecordedLaw
}

/**
 * A unique object's guard: a row guard of `relation`, by which two objects' guards compare (`sameGuard`), with its
 * predicate under the label the law model's DAG gives it there.
 */
export interface UniqueGuard extends RowGuard {
	readonly relation: string
}

/**
 * Whether two guards are one: guards of one relation whose predicates carry one label. Every guard is lowered by the
 * law model's extension builder, which gives each expression it builds a label of its own (ir/builder.ts
 * DagBuilder.expr), and merging the extension into the theory's DAG gives each label one fresh label past the theory's
 * (ir/dag.ts renamedPast), so one label names one predicate in a model: two guards are one exactly when their labels
 * are, the comparison of their predicates' canonical texts, which spell their labels, that it replaces.
 */
const sameGuard = (a: UniqueGuard, b: UniqueGuard): boolean =>
	a.relation === b.relation && a.predicate.id === b.predicate.id

/**
 * A column of a guarded object's UNIQUE paired with the field it holds: the field itself, or a law column holding the
 * field's own value wherever the object's guards hold and NULL elsewhere, so that two rows agree at the column exactly
 * where both meet the guards and agree at the field.
 */
export interface HeldColumn {
	readonly field: LawField
	readonly column: NativeColumn
}

/**
 * How a probe reaches a guarded object's rows: at the UNIQUE's own columns (`index`), each bound to the value of the
 * field it holds, which binds the guards too, since a row outside them holds NULL there and equals no value, so its
 * index serves the probe; or, where some column holds another term of its field, at the compared fields, the guards
 * over the probed row (`fields`), which no index of the UNIQUE serves.
 */
export type GuardedReach =
	| { readonly kind: "index"; readonly columns: NonEmptyReadonlyArray<HeldColumn> }
	| { readonly kind: "fields" }

/** A key over every fact: the handles of the fields two facts must share to conflict, in the object's order. */
interface KeyShape {
	readonly kind: "key"
	readonly equal: NonEmptyReadonlyArray<LawField>
}

/** A range object over every fact: the range two facts' values must overlap at, and its compared fields of key types as
 * btree_gist compares them, none for a range key over its range alone. */
interface RangeOverEvery {
	readonly kind: "range"
	readonly equal: ReadonlyArray<LawField>
	readonly range: RangeField
	readonly within: readonly []
}

/** A range object over a selection, whose guards both facts must meet: it compares a field beside its range, since a
 * write's probe and its pair check bind a range object's rows by its compared fields and read no selection over a range
 * alone, which the law model refuses as it forms it (`rangeObject`). */
interface RangeOverSelection {
	readonly kind: "range"
	readonly equal: NonEmptyReadonlyArray<LawField>
	readonly range: RangeField
	readonly within: NonEmptyReadonlyArray<UniqueGuard>
}

/** A unique object: a key over every fact; a UNIQUE over law columns (`guarded`), the fields two facts must share
 * under the guards both must meet, its columns' guards' conjuncts, with how a probe reaches its rows; or a range
 * object, over every fact or over a selection. */
export type UniqueObject = Named &
	(
		| KeyShape
		| {
				readonly kind: "guarded"
				readonly equal: NonEmptyReadonlyArray<LawField>
				readonly within: NonEmptyReadonlyArray<UniqueGuard>
				readonly reach: GuardedReach
		  }
		| RangeOverEvery
		| RangeOverSelection
	)

/** A declared key's object, over the key's own handles: a PRIMARY KEY or UNIQUE constraint, a key, or one WITHOUT
 * OVERLAPS when it holds a range field, a range over every fact; either holds every fact apart. */
export type PrimaryKeyObject = Named & (KeyShape | RangeOverEvery)

export interface UniqueObjects {
	readonly primary: PrimaryKeyObject
	/** Every other unique object of the relation, in law order. */
	readonly others: ReadonlyArray<UniqueObject>
	/** The relation's declared keys, the primary key first, then each other key in law order: the objects a PRIMARY
	 * KEY, UNIQUE or WITHOUT OVERLAPS constraint of a key law realizes, each with the law its violation reports. */
	readonly keys: NonEmptyReadonlyArray<PrimaryKeyObject>
}

/** The fields of an object a conflict at it names: the compared fields, then the range. */
export const witnessFields = (u: UniqueObject): ReadonlyArray<LawField> =>
	u.kind === "range" ? [...u.equal, u.range] : u.equal

/** The fields of a declared key a conflict at it names: its compared fields, then its range. */
export const keyWitness = (k: PrimaryKeyObject): NonEmptyReadonlyArray<LawField> =>
	k.kind === "range" ? appendNonEmpty(k.equal, k.range) : k.equal

/** Every field a unique object reads: those it compares and, for a guarded one, those its guards read, since a row's
 * value there moves it into or out of the object. None of these objects is ever deferrable (`TableNative`). */
export const readFields = (u: UniqueObject): ReadonlyArray<LawField> => {
	switch (u.kind) {
		case "key":
			return u.equal
		case "guarded":
			return [...u.equal, ...u.within.flatMap((g) => g.reads)]
		case "range":
			return [...u.equal, u.range, ...u.within.flatMap((g) => g.reads)]
	}
}

/** The unique object a named native is, with its relation's handle, as a declared candidate key or another of its
 * objects; none for a primary key, which its relation's laws hold (`RelationLaws`), or any other kind. */
type Placed =
	| { readonly relation: LawRelation; readonly role: "key"; readonly object: PrimaryKeyObject }
	| { readonly relation: LawRelation; readonly role: "other"; readonly object: UniqueObject }

/** A law column of the law model's natives with what it is as the law model planned it. */
interface PlannedLawColumn {
	readonly native: NativeOf<"LawColumn">
	readonly plan: LawColumnPlan
}

/** Each law column of the law model's natives by its relation's name and identifier (PlannedLawColumn). */
type LawColumns = ReadonlyMap<string, ReadonlyMap<ColumnIdent, PlannedLawColumn>>

/**
 * The compared fields and guards of columns over law columns (laws/model/plan.ts sideColumns): two rows agree at them
 * where both meet every column's guard, so that no column is null, and agree at each column's term. Each column is
 * read by what the law model planned it as (LawColumnPlan): a field is itself; a term column holds its term over the
 * field it reads, injective where defined, so two rows agree at it where they agree at that field, under its side's
 * selection and its term's own guard (plan.ts termGuards), each lowered once (laws/model/model.ts ColumnLowering),
 * with the fields it reads; a constant compares no field and is guarded by none. Undefined for columns holding a drawn
 * law column or a counted predecessor, which reads one: the host draws them apart, no field determines them, and only
 * a family's planner writes those rows. A probe reaches the object's rows at its own columns where each holds a field's
 * own value, a field or a field term (GuardedReach `index`), else at the compared fields.
 */
const compared = (
	relation: LawRelation,
	columns: NonEmptyReadonlyArray<NativeColumn>,
	lawColumns: LawColumns
):
	| {
			readonly equal: NonEmptyReadonlyArray<LawField>
			readonly within: ReadonlyArray<UniqueGuard>
			readonly reach: GuardedReach
	  }
	| undefined => {
	const guards = new Map<ScalarExpr, UniqueGuard>()
	const equal: Array<LawField> = []
	const held: Array<HeldColumn | "another term"> = []
	for (const c of columns) {
		if (c.kind === "field") {
			equal.push(c.field)
			held.push({ field: c.field, column: c })
			continue
		}
		const { native, plan } = defined(
			lawColumns.get(relation.name)?.get(c.column),
			`the native of the law column ${c.column} of ${relation.name}, which the law model planned`
		)
		switch (plan.kind) {
			case "drawn":
			case "indexPred":
				return undefined
			case "constant":
				held.push("another term")
				break
			case "term": {
				if (native.value.kind === "drawn") {
					defect(`the generated value of ${relation.name}'s term column ${c.column}`)
				}
				const resolved = termGuards(plan)
				for (const [i, g] of lawColumnGuard(native.value).entries()) {
					const conjunct = defined(
						resolved[i],
						`the resolved guard ${i} of ${relation.name}'s term column ${c.column}, as ColumnLowering lowers it`
					)
					guards.getOrInsertComputed(g, () => ({
						predicate: g,
						reads: relation.fields.filter((f) => conjunct.reads.includes(f)),
						relation: relation.name
					}))
				}
				equal.push(plan.term.column)
				held.push(
					plan.term.kind === "field" ? { field: plan.term.column, column: c } : "another term"
				)
				break
			}
		}
	}
	const [first, ...rest] = equal
	const index = held.flatMap((h) => (h === "another term" ? [] : [h]))
	const [heldFirst, ...heldRest] = index
	if (first === undefined) {
		defect(
			`a unique object's columns, at least one, of ${relation.name}, which the law model planned`
		)
	}
	return {
		equal: dedupeNonEmpty([first, ...rest]),
		within: [...guards.values()],
		reach:
			heldFirst !== undefined && index.length === held.length
				? { kind: "index", columns: [heldFirst, ...heldRest] }
				: { kind: "fields" }
	}
}

/** The unique object a UNIQUE over law columns is (`compared`): guarded by its columns' guards. Every law column a
 * UNIQUE holds is guarded (laws/model/plan.ts termColumn): a selected side's term under its selection, a pred term
 * under its own x > 0, a family's columns under its members or its holding; only a reference's constant source is
 * total, and no UNIQUE holds one. */
const projected = (
	relation: LawRelation,
	columns: NonEmptyReadonlyArray<NativeColumn>,
	lawColumns: LawColumns,
	named: Named
): Extract<UniqueObject, { readonly kind: "guarded" }> | undefined => {
	const c = compared(relation, columns, lawColumns)
	if (c === undefined) {
		return undefined
	}
	const [first, ...rest] = c.within
	if (first === undefined) {
		defect(
			`a UNIQUE over law columns of ${relation.name} (${named.name}), under their guards, which the law model planned`
		)
	}
	return { ...named, kind: "guarded", equal: c.equal, within: [first, ...rest], reach: c.reach }
}

/** A range object, over every fact or over a selection. */
type RangeObject = Named & (RangeOverEvery | RangeOverSelection)

/**
 * The range object a WITHOUT OVERLAPS of `relation` at `loc` is: its scalar columns' fields compared, its range
 * column's field overlapped, under its columns' guards, the range column's first, each once. Each is read apart
 * (`compared`), so the range column reads one range field, which no scalar column reads. Undefined for one over a drawn
 * law column. One over a selected side comparing its range alone is refused here (RangeOverSelection): its key binds no
 * scalar, and a write's probe and its pair check read no selection over a range.
 */
const rangeObject = (
	relation: LawRelation,
	loc: SourceLoc,
	scalars: ReadonlyArray<NativeColumn>,
	range: NativeRangeColumn,
	lawColumns: LawColumns,
	named: Named
): RangeObject | undefined => {
	const overlapped = compared(relation, [range], lawColumns)
	const [scalar, ...rest] = scalars
	const by:
		| { readonly equal: ReadonlyArray<LawField>; readonly within: ReadonlyArray<UniqueGuard> }
		| undefined =
		scalar === undefined
			? { equal: [], within: [] }
			: compared(relation, [scalar, ...rest], lawColumns)
	if (overlapped === undefined || by === undefined) {
		return undefined
	}
	const [rangeField, ...more] = overlapped.equal
	const { equal } = by
	if (!isRangeField(rangeField) || isNonEmpty(more) || equal.includes(rangeField)) {
		defect(
			`a range key's range column, one range field's values no scalar column of it reads, of ${relation.name}, which the law model planned`
		)
	}
	const [guard, ...guards] = [
		...overlapped.within,
		...by.within.filter((g) => !overlapped.within.some((h) => h.predicate === g.predicate))
	]
	if (guard === undefined) {
		return { ...named, kind: "range", equal, range: rangeField, within: [] }
	}
	const [field, ...fields] = equal
	if (field === undefined) {
		throw new Refusal(
			unsupported(
				loc,
				`a range-alone key over a selected side of ${relation.name} (${named.name}), whose selection a write's probe and pair check do not read`
			)
		)
	}
	return {
		...named,
		kind: "range",
		equal: [field, ...fields],
		range: rangeField,
		within: [guard, ...guards]
	}
}

/** Whether a range object holds every fact apart, under no guard. */
const overEveryFact = (u: RangeObject): u is Named & RangeOverEvery => u.within.length === 0

/**
 * What a named native is among its relation's unique objects (`uniqueOf`): a unique object (`placed`); a UNIQUE or a
 * WITHOUT OVERLAPS that forms none, over a drawn law column, whose conflicts no compared field names, so its relation's
 * unique objects are not all its unique natives (RelationLaws `named`); or none at all, a primary key, which its
 * relation's laws hold (`RelationLaws`), a stored relation's UNIQUE or any other kind.
 */
type UniqueClass =
	| { readonly kind: "placed"; readonly placed: Placed }
	| { readonly kind: "unnamed" }
	| { readonly kind: "none" }

const noUnique: UniqueClass = Object.freeze({ kind: "none" })

const unnamedUnique: UniqueClass = Object.freeze({ kind: "unnamed" })

/** A unique object as its relation places it (UniqueClass `placed`). */
const placedUnique = (placed: Placed): UniqueClass => ({ kind: "placed", placed })

/**
 * What a named native of a relation at `loc` is among its unique objects (UniqueClass): an ordinary relation's UNIQUE
 * and a range key's WITHOUT OVERLAPS, each placed, or unnamed where it forms no unique object; none for a primary key,
 * a stored relation's UNIQUE or any other kind. A declared candidate key's own object, as its naming decided
 * (model.ts ConstraintRole), is a key of its relation: its UNIQUE over the key's fields in key order, its WITHOUT
 * OVERLAPS over every fact, as a declared key over fields is; any other UNIQUE is generated, and a WITHOUT OVERLAPS
 * over a projected side holds apart only its side's rows.
 */
const uniqueOf = (n: NamedNative, loc: SourceLoc, lawColumns: LawColumns): UniqueClass => {
	if (n.namespace !== "constraint") {
		return noUnique
	}
	const o = n.object
	const named = { name: identifierOf(n.named), law: o.lawIds[0], described: n.described }
	switch (o.kind) {
		case "PrimaryKey":
			return noUnique
		case "Unique": {
			if (o.relation.kind === "stored") {
				return noUnique
			}
			const fields = plainFields(o.columns)
			if (fields === undefined) {
				const object = projected(o.relation, o.columns, lawColumns, named)
				return object === undefined
					? unnamedUnique
					: placedUnique({ relation: o.relation, role: "other", object })
			}
			switch (n.role.kind) {
				case "candidate":
					return placedUnique({
						relation: o.relation,
						role: "key",
						object: { ...named, kind: "key", equal: n.role.key.fields }
					})
				case "other":
					return placedUnique({
						relation: o.relation,
						role: "other",
						object: { ...named, kind: "key", equal: fields }
					})
			}
		}
		case "WithoutOverlaps": {
			if (o.key.kind === "primary") {
				return noUnique
			}
			const object = rangeObject(o.relation, loc, o.key.scalars, o.key.range, lawColumns, named)
			if (object === undefined) {
				return unnamedUnique
			}
			switch (n.role.kind) {
				case "candidate":
					return overEveryFact(object)
						? placedUnique({ relation: o.relation, role: "key", object })
						: defect(
								`a declared range key of ${o.relation.name} (${named.name}) over every fact, which its fields are`
							)
				case "other":
					return placedUnique({ relation: o.relation, role: "other", object })
			}
		}
		case "TableCheck":
		case "ClosedCheck":
		case "ForeignKey":
		case "PeriodForeignKey":
			return noUnique
	}
}

/**
 * An ordinary relation with the unique objects the law model installs on it: every native object PostgreSQL checks as
 * a row enters its index, holding apart two facts it cannot both hold.
 *
 * - key: a PRIMARY KEY or a UNIQUE constraint over its relation's fields, two facts equal at them;
 * - guarded: a UNIQUE NULLS DISTINCT over law columns, two facts equal at its fields and both meeting its guards (a
 *   key over a selected side or a pred term, or the UNIQUE a reference into one needs);
 * - range: a constraint WITHOUT OVERLAPS, two facts equal at its scalar fields whose ranges overlap, over every fact
 *   or, beside a scalar field, both meeting its guards (a range key, the primary key's among them, and the temporal
 *   unique of a PERIOD reference's selected target).
 *
 * Each relation has its primary key, a key or a range key, and its other unique objects in law order. Every reader of
 * unique objects (the put targets, the insert protocol's probes, the write's abort rules) takes them from here.
 */
export interface RelationLaws {
	readonly relation: RelationInfo
	/** Its primary key's native object, the one the law model seeds per ordinary relation. */
	readonly primaryKey: NamedPrimaryKey
	readonly uniques: UniqueObjects
	/**
	 * The unique objects an addition meets beyond its primary key (`beyondPrimary`), decided once as the law model is
	 * built: what a write's probes and a role's probe functions read.
	 */
	readonly beyond: ReadonlyArray<UniqueObject>
	/**
	 * Whether every native unique and exclusion object of the relation is a unique object here (`uniques`): none over a
	 * drawn law column, such as a family's slot, whose conflicts no compared field names.
	 */
	readonly named: boolean
}

/** The guards a unique object's two facts must both meet: none for a key over every fact. */
export const guardsOf = (u: UniqueObject | PrimaryKeyObject): ReadonlyArray<UniqueGuard> =>
	u.kind === "key" ? [] : u.within

/**
 * Whether the object `w` holds apart every two facts `u` holds apart: `u` compares every field `w` compares, holds
 * every fact `w` holds, its guards among `u`'s (`sameGuard`), and where `w` overlaps a range overlaps that range.
 * Two facts `u` holds apart are then equal where `w` compares, both meet `w`'s guards and overlap where `w` overlaps,
 * so `u` holds no two facts apart that `w` does not: a scalar object implies a range object comparing its fields, and
 * a range object one over its range comparing its fields. A range object implies no scalar one, which holds apart two
 * facts whose ranges do not overlap, and no scalar object compares a range field by equality: plan.ts plans every key
 * over a range field WITHOUT OVERLAPS, declared or over a projected side, and a containment pairing a range field is a
 * coverage, whose target is such a key (analysis/theory/laws.ts containmentShape). The one decision between two
 * objects: the objects beyond a primary key (`beyondPrimary`), which an insert probes, and those a query entry probes
 * and those an insert names an unseen occupant at (write/insert/unique.ts probeOrder, unseenAt).
 */
export const objectSubsumes = (w: UniqueObject | PrimaryKeyObject, u: UniqueObject): boolean =>
	w.equal.every((f) => u.equal.includes(f)) &&
	guardsOf(w).every((g) => guardsOf(u).some((h) => sameGuard(h, g))) &&
	(w.kind !== "range" || (u.kind === "range" && u.range === w.range))

/**
 * The unique objects of a relation an addition meets beyond its primary key: every other object, but one another
 * object subsumes (`objectSubsumes`), the primary key or one before it, which holds no two facts apart that the other
 * does not: a family's superkeys on its owner, which compare its primary key, the targets of its predecessor and last
 * axes on its members, which compare its family key, and a range key comparing a key's fields, whose every overlap
 * that key holds apart already. The law model decides it once per relation (RelationLaws.beyond).
 */
const beyondPrimary = (uniques: UniqueObjects): ReadonlyArray<UniqueObject> =>
	uniques.others.filter(
		(u, i) =>
			!objectSubsumes(uniques.primary, u) &&
			!uniques.others.some(
				(w, j) => j !== i && objectSubsumes(w, u) && (j < i || !objectSubsumes(u, w))
			)
	)

/** A primary key as a unique object: a PRIMARY KEY's fields, or a primary key WITHOUT OVERLAPS's scalar fields and
 * range, with the law its violation reports. */
const primaryObject = (pk: NamedPrimaryKey): PrimaryKeyObject => {
	const o = pk.object
	const named = { name: identifierOf(pk.named), law: o.lawIds[0], described: pk.described }
	if (o.kind === "PrimaryKey") {
		return { ...named, kind: "key", equal: o.columns }
	}
	return {
		...named,
		kind: "range",
		equal: o.key.scalars.map((c) => c.field),
		range: o.key.range.field,
		within: []
	}
}

/** Each ordinary relation of `keyed` by name with its primary key and its unique objects, from a law model's natives on
 * it: computed once, as the model is built (LawModel.relations). A relation's natives name its handle, the one the
 * theory read. The model holds every native of a keyed relation, and of any other only those a read relies on, so no
 * other relation's natives are read here. */
export const relationLaws = (
	keyed: ReadonlyArray<KeyedRelation>,
	natives: ReadonlyArray<NamedNative>
): ReadonlyMap<string, RelationLaws> => {
	const lawColumns = new Map<string, Map<ColumnIdent, PlannedLawColumn>>()
	for (const n of natives) {
		if (n.namespace !== "column") {
			continue
		}
		lawColumns
			.getOrInsertComputed(n.object.relation.name, () => new Map())
			.set(n.object.column, { native: n.object, plan: n.plan })
	}
	const keyedByName = new Map(keyed.map((k) => [k.relation.name, k.relation]))
	const classes = natives.flatMap((n) => {
		const relation = keyedByName.get(n.object.relation.name)
		return relation === undefined ? [] : [{ relation, own: uniqueOf(n, relation.loc, lawColumns) }]
	})
	const unnamed = new Set(
		classes.flatMap((c) => (c.own.kind === "unnamed" ? [c.relation.name] : []))
	)
	const placed = Map.groupBy(
		classes.flatMap((c) => (c.own.kind === "placed" ? [c.own.placed] : [])),
		(p) => p.relation
	)
	return new Map(
		keyed.map(({ relation, primaryKey }) => {
			const own = placed.get(relation) ?? []
			const primary = primaryObject(primaryKey)
			const keys: NonEmptyReadonlyArray<PrimaryKeyObject> = [
				primary,
				...own.flatMap((o) => (o.role === "key" ? [o.object] : []))
			]
			const uniques: UniqueObjects = Object.freeze({
				primary,
				others: Object.freeze(own.map((o) => o.object)),
				keys: Object.freeze(keys)
			})
			const beyond = Object.freeze(beyondPrimary(uniques))
			return [
				relation.name,
				Object.freeze({ relation, primaryKey, uniques, beyond, named: !unnamed.has(relation.name) })
			] as const
		})
	)
}
