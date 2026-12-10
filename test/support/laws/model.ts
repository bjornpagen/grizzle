import { type Equivalence, exact, ordered, set } from "@bjornpagen/testing/oracle"
import { Array as Arr, Option, Order, Record as Rec } from "effect"
import type { LawId } from "#compiler/core/ids.ts"
import {
	type OrderMember,
	type OrderSchema,
	type StratumOrder,
	stratumOrder,
	unorderable
} from "#test/support/stratum-order.ts"

/**
 * A range, half-open [start, end) with start < end. Every range is built start first, so two equal ranges have one text.
 */
export interface HostRange {
	readonly start: number
	readonly end: number
}

export type HostValue = number | boolean | string | HostRange
export type HostFact = Readonly<Record<string, HostValue>>

export const hostRange = (start: number, end: number): HostRange => ({ start, end })

/** Whether a value is a range. */
export const isRange = (x: HostValue): x is HostRange => typeof x === "object" && "start" in x

/** A value as PostgreSQL's output function spells it: a range as int4range's canonical text. */
export const valueText = (x: HostValue): string =>
	typeof x !== "object" ? String(x) : `[${x.start},${x.end})`

const overlaps = (a: HostRange, b: HostRange): boolean => a.start < b.end && b.start < a.end

/** Whether two values are one value: ranges by their endpoints, every other value as itself. */
export const sameValue = (a: HostValue | undefined, b: HostValue | undefined): boolean =>
	a === undefined || b === undefined ? a === b : valueText(a) === valueText(b)

/**
 * A value as PostgreSQL spells it, whether a host value or one grizzle decoded into a witness, whose range endpoints may
 * be bigints. An object that is no range is no value, a defect of whoever handed it over.
 */
const anyText = (x: unknown): string => {
	if (typeof x !== "object" || x === null) {
		return String(x)
	}
	if ("start" in x && "end" in x) {
		return `[${String(x.start)},${String(x.end)})`
	}
	throw new Error("a value that is no range, which PostgreSQL spells no way")
}

/** Whether two records of key values hold the same fields at the same values, as PostgreSQL spells them. */
export const sameValues = (
	a: Readonly<Record<string, unknown>>,
	b: Readonly<Record<string, unknown>>
): boolean => {
	const fields = Rec.keys(a)
	return (
		fields.length === Rec.keys(b).length &&
		Arr.every(fields, (f) => Rec.has(b, f) && anyText(a[f]) === anyText(b[f]))
	)
}

export interface HostRelation {
	readonly name: string
	/** The installed table. */
	readonly table: string
	/** The fields in heading order, each with its column. */
	readonly fields: ReadonlyArray<{ readonly name: string; readonly column: string }>
	readonly key: ReadonlyArray<string>
	/**
	 * Whether the relation is declared `mutable`: its writers hold UPDATE on it, and grizzle's put replaces a fact in
	 * place; an immutable relation's UPDATE is refused by privilege, and a put is its DELETE-then-insert pair.
	 */
	readonly mutable: boolean
	/** The declared unit its rows sit in (schema/own.ts ownUnits), or none. */
	readonly unit: HostUnit
}

/**
 * The declared unit a relation's rows sit in (packages/engine/src/schema/own.ts ownUnits): `declared`, the unit `name`
 * whose heading its primary key's first `width` fields hold; `none`, where no unit's heading leads its key.
 */
type HostUnit =
	| { readonly kind: "none" }
	| { readonly kind: "declared"; readonly name: string; readonly width: number }

/** A relation in no declared unit. */
export const noUnit: HostUnit = { kind: "none" }

/**
 * `relations` placed in the units test/support/open.ts `opened` declares over those of them that are mutable: each in
 * the unit over its primary key's first field where a mutable relation's key leads with that field, else in none. A unit
 * is named here by its field alone, where `opened` names it by its field and type: two relations whose keys lead with
 * one name at two types sit in two units there and may sit in one here, which no discharge reads apart, since a
 * containment pairs fields of one type (containmentHold reads a unit only of two relations paired at their keys' first
 * fields).
 */
export const openedUnits = (
	relations: ReadonlyArray<Omit<HostRelation, "unit">>
): ReadonlyArray<HostRelation> => {
	const open = new Set(
		Arr.flatMap(relations, (r) => (r.mutable && r.key[0] !== undefined ? [r.key[0]] : []))
	)
	return Arr.map(relations, (r) => {
		const lead = r.key[0]
		return {
			...r,
			unit:
				lead !== undefined && open.has(lead)
					? { kind: "declared", name: `${lead}_unit`, width: 1 }
					: noUnit
		}
	})
}

/**
 * Which facts of its relation a law side reads: every one, or those its row predicate holds of, the predicate the
 * grizzle side's select states over a fact's own fields. `pinned` is a fact's values at the fields the predicate reads
 * that it holds of, which a fact drawn for the side takes there. A predicate `compares`, reading alike in a query and in
 * a generated column (packages/engine/src/laws/model/plan.ts readsAlike: fields and literals under comparisons, ranges,
 * literal lists, and, or and not); `computes` (a computation, a cast or a branch), which reads alike in neither; or
 * holds x > 0 of a `pred` term pred(x) of its side folded into it, a term the probes cannot read
 * (containmentDischarge).
 */
export type HostSelection =
	| { readonly kind: "every" }
	| {
			readonly kind: "compares" | "computes" | "pred"
			readonly holds: (fact: HostFact) => boolean
			readonly pinned: HostFact
	  }

/** The selection of every fact. */
export const everyFact: HostSelection = { kind: "every" }

/**
 * The selection of the facts whose every listed field holds one of its values, the first value of each the one a drawn
 * fact takes: select(R, (r) => Logic.and([Logic.in(r.f, values), ...])).
 */
export const fieldsIn = (
	values: Readonly<Record<string, Arr.NonEmptyReadonlyArray<HostValue>>>
): HostSelection => ({
	kind: "compares",
	holds: (fact) =>
		Arr.every(Rec.toEntries(values), ([field, admitted]) =>
			Arr.some(admitted, (x) => sameValue(fact[field], x))
		),
	pinned: Rec.map(values, (admitted) => admitted[0])
})

/** The selection of the facts whose fields hold these values: select(R, (r) => Logic.and([Logic.eq(r.f, v), ...])). */
export const fieldsEqual = (values: Readonly<Record<string, HostValue>>): HostSelection =>
	fieldsIn(Rec.map(values, (v): Arr.NonEmptyReadonlyArray<HostValue> => [v]))

/** Whether a selection holds of a fact. */
export const selected = (fact: HostFact, selection: HostSelection): boolean =>
	selection.kind === "every" || selection.holds(fact)

/** The values a fact drawn for a selection takes to be selected: none for every fact. */
export const pinned = (selection: HostSelection): HostFact =>
	selection.kind === "every" ? {} : selection.pinned

/** A side of a law: a relation, its paired fields in pair order, and the facts it reads. */
export interface HostSide {
	readonly relation: string
	readonly fields: ReadonlyArray<string>
	readonly selection: HostSelection
}

export type HostLaw =
	| {
			/**
			 * A key over a side: no two facts its selection reads agree on its fields. A primary or candidate key reads
			 * every fact; a projected key, key(on(select(R, φ), ...)), only those φ holds of, and a put displaces no
			 * occupant by it.
			 */
			readonly kind: "key"
			readonly law: LawId
			readonly relation: string
			readonly fields: ReadonlyArray<string>
			readonly selection: HostSelection
	  }
	| {
			/**
			 * A range key over a side: no two facts its selection reads agree on its scalars with overlapping ranges. A
			 * primary or candidate range key reads every fact; a projected one, key(on(select(R, φ), ..., range)), only those
			 * φ holds of, as the key over a coverage's selected target its PERIOD foreign key references.
			 */
			readonly kind: "rangeKey"
			readonly law: LawId
			readonly relation: string
			readonly scalars: ReadonlyArray<string>
			readonly range: string
			readonly selection: HostSelection
	  }
	| {
			readonly kind: "check"
			readonly law: LawId
			readonly relation: string
			readonly holds: (fact: HostFact) => boolean
	  }
	| {
			/**
			 * A native foreign key, from the source's columns or its selected side's law columns: its violation names no
			 * fact. Both directions of a tagged header's arm are containments (fin.md §7): an arm's key in its parent
			 * selected by its handles, and the parent selected by a handle in that handle's arm.
			 */
			readonly kind: "contained"
			readonly law: LawId
			readonly source: HostSide
			readonly target: HostSide
	  }
	| {
			/**
			 * A PERIOD foreign key, over a selected side's range law columns where it has one (fin.md §7): its violation
			 * names no fact.
			 */
			readonly kind: "covered"
			readonly law: LawId
			/** The paired scalar fields of each side; `range` names each side's range field. */
			readonly source: HostSide
			readonly target: HostSide
			readonly range: { readonly source: string; readonly target: string }
	  }

/**
 * What one fact of a law's referring side needs of its referred side: a containment's or a coverage's source a target
 * fact at its values (a coverage's at its scalars and its range).
 */
export const needs = (
	law: HostLaw
): ReadonlyArray<{ readonly from: HostSide; readonly to: HostSide }> => {
	switch (law.kind) {
		case "key":
		case "rangeKey":
		case "check":
			return []
		case "contained":
			return [{ from: law.source, to: law.target }]
		case "covered":
			return [
				{
					from: { ...law.source, fields: [...law.source.fields, law.range.source] },
					to: { ...law.target, fields: [...law.target.fields, law.range.target] }
				}
			]
	}
}

export interface HostSchema {
	readonly relations: ReadonlyArray<HostRelation>
	readonly laws: ReadonlyArray<HostLaw>
}

/**
 * Whether `to` reaches `from` along the foreign keys that order a write's statements
 * (packages/engine/src/laws/model/model.ts fkEdges): each containment grizzle discharges by its foreign key
 * (`containmentDischarge`) and each coverage's PERIOD foreign key, from its source to its target. A containment the
 * judge or its row triggers hold installs no foreign key, so it orders nothing.
 */
const reaches = (schema: HostSchema, to: string, from: string): boolean => {
	const seen = new Set<string>()
	const walk = (at: string): boolean => {
		if (at === from) {
			return true
		}
		if (seen.has(at)) {
			return false
		}
		seen.add(at)
		return Arr.some(schema.laws, (l) => {
			switch (l.kind) {
				case "key":
				case "rangeKey":
				case "check":
					return false
				case "contained":
					return (
						l.source.relation === at &&
						containmentDischarge(
							dischargeSide(schema, l.source),
							dischargeSide(schema, l.target)
						) === "native" &&
						walk(l.target.relation)
					)
				case "covered":
					return l.source.relation === at && walk(l.target.relation)
			}
		})
	}
	return walk(to)
}

/**
 * Whether a containment into `target` is judged at COMMIT by its rule's probes, never a native object: its target is
 * mutable, a relation a write deletes from and changes in place (packages/engine/src/laws/model/plan.ts targetChanges;
 * an immutable relation's rows change in place at no field, its immutability guard holding against every UPDATE,
 * packages/engine/src/physical/ddl/immutable.ts), whose foreign key
 * PostgreSQL would check by its planned RI query, so it installs no foreign key and no UNIQUE or generated column the
 * key would reference; a family's owner axis into its owner among them (#holdingAxis). The first rung of
 * `containmentDischarge`.
 */
export const judgedInto = (target: { readonly mutable: boolean }): boolean => target.mutable

/** A relation as a containment's discharge reads it: its declared keys, its primary key's first, and its heading. */
export interface DischargeRelation {
	readonly mutable: boolean
	readonly unit: HostUnit
	/** Its primary key's fields, in key order. */
	readonly key: ReadonlyArray<string>
	/** Its declared scalar keys over every fact, its primary key's first, each a key a target's fields may hold. */
	readonly keys: ReadonlyArray<ReadonlyArray<string>>
	readonly heading: ReadonlyArray<string>
}

/** A side of a containment as its discharge reads it: its relation, its paired fields in pair order, its selection. */
interface DischargeSide {
	readonly relation: DischargeRelation
	readonly fields: ReadonlyArray<string>
	readonly selection: HostSelection["kind"]
}

/** How grizzle discharges a containment (packages/engine/src/laws/model/plan.ts ContainmentDischarge): its foreign key
 * (`native`), its own row triggers' probes at COMMIT (`rows`), or the rule judge at COMMIT (`judge`). */
type Discharge = "native" | "rows" | "judge"

/** Whether a side's selection reads alike in a query and in a generated column (plan.ts sideReadsAlike): it compares,
 * or there is none. */
const readsAlike = (side: DischargeSide): boolean =>
	side.selection === "every" || side.selection === "compares"

/**
 * The widest unit a containment's violation is local at (packages/engine/src/analysis/theory/unit.ts unitAt, from
 * widestOf down): the most leading fields of both primary keys the containment pairs place by place, the source's i-th
 * key field with the target's i-th, so both sides join within one unit at that key; 0 where it pairs none.
 */
const localWidth = (source: DischargeSide, target: DischargeSide): number => {
	const paired = (at: number): boolean => {
		const s = source.relation.key[at]
		const t = target.relation.key[at]
		return Arr.some(Arr.zip(source.fields, target.fields), ([a, b]) => a === s && b === t)
	}
	let k = 0
	while (k < Math.min(source.relation.key.length, target.relation.key.length) && paired(k)) {
		k++
	}
	return k
}

/**
 * Whether the rule judge may read a containment's violation whole at its unit (unit.ts wholeRule): it is local at some
 * width, and every relation it reads is immutable, or all of them sit in one declared unit whose key is no wider than
 * that width (unit.ts declaredOf).
 */
const judgeHolds = (source: DischargeSide, target: DischargeSide): boolean => {
	const width = localWidth(source, target)
	if (width === 0) {
		return false
	}
	const s = source.relation.unit
	const t = target.relation.unit
	return (
		(!source.relation.mutable && !target.relation.mutable) ||
		(s.kind === "declared" && t.kind === "declared" && s.name === t.name && s.width <= width)
	)
}

/**
 * How grizzle discharges the containment of `source` into `target`, the rungs of
 * packages/engine/src/laws/model/plan.ts containmentDischarge in its order, as docs/schema.md states them ("A
 * unit-local containment with a selected side is the judge's"), a second implementation of that spec:
 *
 * 1. into a target a write changes (`judgedInto`), its foreign key where a side holds a pred term (Unjudged `pred`),
 *    else its row triggers' (`rows`), whatever its selections compute, held at COMMIT;
 * 2. neither side selected, into a target a declared key holds apart at its fields or a superkey's: its foreign key;
 * 3. a side whose selection computes or holds a pred term: its foreign key;
 * 4. any other, local at a unit over immutable relations or relations of one declared unit (`judgeHolds`): the rule
 *    judge's; else its foreign key.
 */
const containmentDischarge = (source: DischargeSide, target: DischargeSide): Discharge => {
	if (judgedInto(target.relation)) {
		return source.selection === "pred" || target.selection === "pred" ? "native" : "rows"
	}
	const alike = readsAlike(source) && readsAlike(target)
	const plain = source.selection === "every" && target.selection === "every"
	if (
		(plain &&
			Arr.some(target.relation.keys, (k) => Arr.every(k, (f) => target.fields.includes(f)))) ||
		!alike
	) {
		return "native"
	}
	return judgeHolds(source, target) ? "judge" : "native"
}

/**
 * When a law is checked: at the statement that breaks it (`immediate`); at COMMIT by its foreign key DEFERRABLE
 * INITIALLY DEFERRED (`deferred`), whose refusal may name a source row it leaves unmatched; or at COMMIT by the rule
 * judge or its row triggers (`judged`), its witness unreported.
 */
export type Hold = "immediate" | "deferred" | "judged"

/**
 * When the containment of `source` into `target` is checked: judged where grizzle's discharge judges it
 * (`containmentDischarge`); else its foreign key, immediate by the deferral rule where its target is unselected and
 * referenced whole, every field of the target among the fields it pairs, and on no cycle of containments (`cycle`), so
 * no lawful ChangeSet replaces the referenced row in passing; deferred otherwise.
 */
export const containmentHold = (
	source: DischargeSide,
	target: DischargeSide,
	cycle: boolean
): Hold => {
	switch (containmentDischarge(source, target)) {
		case "rows":
		case "judge":
			return "judged"
		case "native":
			return target.selection === "every" &&
				Arr.every(target.relation.heading, (f) => target.fields.includes(f)) &&
				!cycle
				? "immediate"
				: "deferred"
	}
}

/** A relation of `schema` as a containment's discharge reads it: its keys, the primary and every key law over all of
 * its facts with no range. */
const dischargeRelation = (schema: HostSchema, name: string): DischargeRelation => {
	const r = relationOf(schema, name)
	return {
		mutable: r.mutable,
		unit: r.unit,
		key: r.key,
		keys: [
			r.key,
			...Arr.flatMap(schema.laws, (l) =>
				l.kind === "key" && l.relation === name && l.selection.kind === "every" ? [l.fields] : []
			)
		],
		heading: Arr.map(r.fields, (f) => f.name)
	}
}

/** A host side of `schema` as a containment's discharge reads it. */
const dischargeSide = (schema: HostSchema, side: HostSide): DischargeSide => ({
	relation: dischargeRelation(schema, side.relation),
	fields: side.fields,
	selection: side.selection.kind
})

/**
 * When a law of `schema` is checked (`Hold`): a key, a range key and a row check at the statement that breaks it; a
 * containment as its discharge decides (`containmentHold`), on a cycle where its target reaches its source; a
 * coverage's PERIOD foreign key, which references its target's range as a period, never as a plain column, deferred.
 */
export const holdOf = (schema: HostSchema, law: HostLaw): Hold => {
	switch (law.kind) {
		case "key":
		case "rangeKey":
		case "check":
			return "immediate"
		case "covered":
			return "deferred"
		case "contained":
			return containmentHold(
				dischargeSide(schema, law.source),
				dischargeSide(schema, law.target),
				reaches(schema, law.target.relation, law.source.relation)
			)
	}
}

/** The relations a law reads: what its native constraint checks. */
export const lawRelations = (law: HostLaw): ReadonlyArray<string> => {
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
 * Relation name to its facts, each relation's a set by identity (docs/reads-and-writes.md "A relation's rows are a set"): no two of its
 * facts hold one value at every field. A state the laws admit is one, every relation keyed by a law (keyedSchema), and
 * a transition keeps it one.
 */
export type HostState = ReadonlyMap<string, ReadonlyArray<HostFact>>

export type OpKind = "insert" | "delete" | "put"
export interface HostOp {
	readonly relation: string
	readonly kind: OpKind
	readonly facts: ReadonlyArray<HostFact>
}

/** A violating fact, by its key. */
interface Violator {
	readonly relation: string
	readonly values: Readonly<Record<string, HostValue>>
}

export interface Violation {
	readonly law: LawId
	readonly immediate: boolean
	/** The facts a witness may name; empty for a foreign key's violation, whose witness carries no key. */
	readonly violators: ReadonlyArray<Violator>
	/**
	 * A deferred containment's or coverage's source facts its target leaves unmatched, by the source's primary key: the
	 * rows its refusal at COMMIT may be witnessed by, which the diagnosis flight reads where the role writes the source
	 * and the target whole and the write changes the source (docs/errors-and-concurrency.md "Errors and outcomes", Witness), or none of them;
	 * empty for every other law.
	 */
	readonly unmatched: ReadonlyArray<Violator>
}

/**
 * What a ChangeSet of one stratum must do: commit, changing the state or not; be refused by the laws its final state
 * violates; or be refused when it compiles, before any SQL and whatever the state, since its writes `order` requires
 * run in a cycle (UnorderableStratum).
 */
export type Expected =
	| { readonly kind: "accepted" | "unchanged"; readonly state: HostState }
	| { readonly kind: "invariant-rejected"; readonly violations: ReadonlyArray<Violation> }
	| { readonly kind: "unorderable"; readonly order: StratumOrder }

export const relationOf = (schema: HostSchema, name: string): HostRelation => {
	const r = Arr.findFirst(schema.relations, (x) => x.name === name)
	if (Option.isNone(r)) {
		throw new Error(`no relation ${name}`)
	}
	return r.value
}

/** A fact's value at a field; a missing field is a defect of the host model. */
const fieldValue = (fact: HostFact, field: string): HostValue => {
	const x = fact[field]
	if (x === undefined) {
		throw new Error(`a fact without its field ${field}`)
	}
	return x
}

/**
 * A fact's values at `fields` as one key: each value's output text, NUL-separated; no domain value's text holds NUL.
 * Two facts share the key exactly when they hold one value at every field.
 */
export const projection = (fact: HostFact, fields: ReadonlyArray<string>): string =>
	Arr.join(
		Arr.map(fields, (f) => valueText(fieldValue(fact, f))),
		"\u0000"
	)

/** A fact's identity: its values in heading order. */
const identity = (relation: HostRelation, fact: HostFact): string =>
	projection(
		fact,
		Arr.map(relation.fields, (f) => f.name)
	)

/** A fact's values at `fields`, by field. */
const valuesAt = (
	fact: HostFact,
	fields: ReadonlyArray<string>
): Readonly<Record<string, HostValue>> =>
	Rec.fromEntries(Arr.map(fields, (f) => [f, fieldValue(fact, f)]))

export const emptyState = (schema: HostSchema): HostState =>
	new Map(Arr.map(schema.relations, (r) => [r.name, []]))

const factsIn = (state: HostState, relation: string): ReadonlyArray<HostFact> =>
	state.get(relation) ?? []

/** A range field of a fact. */
const rangeOf = (fact: HostFact, field: string): HostRange => {
	const x = fact[field]
	if (x === undefined || !isRange(x)) {
		throw new Error(
			x === undefined ? `${field} is absent` : `${field} is not a range: ${valueText(x)}`
		)
	}
	return x
}

/** Ranges in the order of their starts. */
const byStart: Order.Order<HostRange> = Order.mapInput(Order.Number, (t: HostRange) => t.start)

/** Whether the union of `ranges` covers `s`. */
const coveredBy = (s: HostRange, ranges: ReadonlyArray<HostRange>): boolean => {
	let reached = s.start
	for (const t of Arr.sort(ranges, byStart)) {
		if (t.start > reached) {
			break
		}
		if (t.end > reached) {
			reached = t.end
		}
		if (reached >= s.end) {
			return true
		}
	}
	return reached >= s.end
}

/**
 * Whether two facts of a relation collide under a key-like law: equal at a key's fields, or equal
 * at a range key's scalars with overlapping ranges.
 */
export const collide = (law: HostLaw, a: HostFact, b: HostFact): boolean => {
	if (law.kind === "key") {
		return projection(a, law.fields) === projection(b, law.fields)
	}
	if (law.kind === "rangeKey") {
		return (
			projection(a, law.scalars) === projection(b, law.scalars) &&
			overlaps(rangeOf(a, law.range), rangeOf(b, law.range))
		)
	}
	return false
}

/** A fact of a relation beside its identity, read once. */
interface Identified {
	readonly fact: HostFact
	readonly id: string
}

/**
 * Whether two facts of `relation` collide at its primary key: equal at its fields, or, where the schema states it as a
 * range key, equal at its scalars with overlapping ranges (`collide`), which its WITHOUT OVERLAPS refuses together.
 */
const primaryCollision = (
	schema: HostSchema,
	relation: HostRelation
): ((a: HostFact, b: HostFact) => boolean) =>
	Option.match(
		Arr.findFirst(
			schema.laws,
			(law) =>
				law.kind === "rangeKey" &&
				law.relation === relation.name &&
				law.selection.kind === "every" &&
				Arr.join(Arr.sort([...law.scalars, law.range], Order.String), "\u0000") ===
					Arr.join(Arr.sort(relation.key, Order.String), "\u0000")
		),
		{
			onNone: () => (a: HostFact, b: HostFact) =>
				projection(a, relation.key) === projection(b, relation.key),
			onSome: (law) => (a: HostFact, b: HostFact) => collide(law, a, b)
		}
	)

/**
 * One relation's facts after a stratum's members of it, `mine`, over its facts before, `current`, each fact identified
 * once: a ChangeSet's facts are a set by identity, so identical facts stated twice, in one member or across members, are
 * one fact, and two facts that share a key with different identities both stay, for the relation's key law to refuse.
 * A put deletes every current occupant its facts collide with at the primary key (`primaryCollision`): at a range key
 * each of its scalars whose range overlaps a fact's. The additions join the state its removals leave.
 */
const relationAfter = (
	schema: HostSchema,
	relation: HostRelation,
	current: ReadonlyArray<HostFact>,
	mine: ReadonlyArray<HostOp>
): ReadonlyArray<HostFact> => {
	const identified = (fact: HostFact): Identified => ({ fact, id: identity(relation, fact) })
	const before = Arr.map(current, identified)
	const writes = Arr.filter(mine, (o) => o.kind !== "delete")
	const puts = Arr.flatMap(mine, (o) => (o.kind === "put" ? o.facts : []))
	const deletes = Arr.filter(mine, (o) => o.kind === "delete")
	const added = Arr.flatMap(writes, (o) => o.facts)
	const collides = primaryCollision(schema, relation)
	const deleted = new Set([
		...Arr.flatMap(deletes, (o) => Arr.map(o.facts, (f) => identity(relation, f))),
		...Arr.map(
			Arr.filter(before, (b) => Arr.some(puts, (f) => collides(b.fact, f))),
			(b) => b.id
		)
	])
	const out = new Map(
		Arr.map(
			Arr.filter(before, (b) => !deleted.has(b.id)),
			(b) => [b.id, b.fact] as const
		)
	)
	for (const fact of added) {
		out.set(identity(relation, fact), fact)
	}
	return [...out.values()]
}

/**
 * The add-wins transition of one stratum of enumerated members: each relation a member names, rewritten
 * (relationAfter), and every other one as it stands, already the set a state's relation is (HostState).
 */
export const transition = (
	schema: HostSchema,
	state: HostState,
	ops: ReadonlyArray<HostOp>
): HostState => {
	const named = new Set(Arr.map(ops, (o) => o.relation))
	return new Map(
		Arr.map(schema.relations, (relation) => [
			relation.name,
			named.has(relation.name)
				? relationAfter(
						schema,
						relation,
						factsIn(state, relation.name),
						Arr.filter(ops, (o) => o.relation === relation.name)
					)
				: factsIn(state, relation.name)
		])
	)
}

/**
 * What a law's witness names a violating fact by: nothing, for a native violation PostgreSQL reports only in prose, or
 * the facts of one relation by one of its keys.
 */
type Witnessed =
	| { readonly kind: "unnamed" }
	| { readonly kind: "keyed"; readonly relation: string; readonly key: ReadonlyArray<string> }

/**
 * A key's or a range key's witness names the refused fact by the law's own key fields, as a write statement's refusal
 * raises them (packages/engine/src/write/refusal.ts): a candidate key's by its fields, never by the primary key. A row
 * check's names the fact that breaks it by its relation's primary key, as the host judges the facts a ChangeSet states
 * (packages/engine/src/runtime/write/witness.ts); a containment's and a coverage's name none.
 */
export const witnessOf = (law: HostLaw, schema: HostSchema): Witnessed => {
	switch (law.kind) {
		case "key":
			return { kind: "keyed", relation: law.relation, key: law.fields }
		case "rangeKey":
			return { kind: "keyed", relation: law.relation, key: [...law.scalars, law.range] }
		case "check":
			return { kind: "keyed", relation: law.relation, key: relationOf(schema, law.relation).key }
		case "contained":
		case "covered":
			return { kind: "unnamed" }
	}
}

/** The violating facts `bad` of `law`, each named as the law's witness names it; none for a native violation. */
const violatorsOf = (
	law: HostLaw,
	bad: ReadonlyArray<HostFact>,
	schema: HostSchema
): ReadonlyArray<Violator> => {
	const witness = witnessOf(law, schema)
	return witness.kind === "unnamed"
		? []
		: Arr.map(bad, (f) => ({ relation: witness.relation, values: valuesAt(f, witness.key) }))
}

/**
 * The violating facts `bad` of a deferred foreign key, a containment's or a coverage's, by their source's primary key
 * (Violation `unmatched`), which its witness query names; none of any other law, a judged containment's among them.
 */
const unmatchedOf = (
	law: HostLaw,
	bad: ReadonlyArray<HostFact>,
	schema: HostSchema
): ReadonlyArray<Violator> => {
	if ((law.kind !== "contained" && law.kind !== "covered") || holdOf(schema, law) !== "deferred") {
		return []
	}
	const source = law.source.relation
	const key = relationOf(schema, source).key
	return Arr.map(bad, (f) => ({ relation: source, values: valuesAt(f, key) }))
}

/**
 * The facts of `facts` another of them shares its values at `fields` with, in their order: a key law's violators, as
 * colliding pairs name them (collide), each fact's key read once.
 */
const sharingAKey = (
	facts: ReadonlyArray<HostFact>,
	fields: ReadonlyArray<string>
): ReadonlyArray<HostFact> => {
	const keyed = Arr.map(facts, (fact) => ({ fact, key: projection(fact, fields) }))
	const counts = new Map<string, number>()
	for (const { key } of keyed) {
		counts.set(key, (counts.get(key) ?? 0) + 1)
	}
	return Arr.flatMap(keyed, ({ fact, key }) => ((counts.get(key) ?? 0) > 1 ? [fact] : []))
}

/** The violation of one law in `state`, or none when it holds. */
const violationOf = (
	schema: HostSchema,
	state: HostState,
	law: HostLaw
): Option.Option<Violation> => {
	/** The violation of `bad`, its facts named as the law's witness names them. */
	const of = (bad: ReadonlyArray<HostFact>): Option.Option<Violation> =>
		bad.length === 0
			? Option.none()
			: Option.some({
					law: law.law,
					immediate: holdOf(schema, law) === "immediate",
					violators: violatorsOf(law, bad, schema),
					unmatched: unmatchedOf(law, bad, schema)
				})
	switch (law.kind) {
		case "key": {
			const facts = Arr.filter(factsIn(state, law.relation), (f) => selected(f, law.selection))
			return of(facts.length < 2 ? [] : sharingAKey(facts, law.fields))
		}
		case "rangeKey": {
			const facts = Arr.filter(factsIn(state, law.relation), (f) => selected(f, law.selection))
			const bad = Arr.filter(facts, (f, i) =>
				Arr.some(facts, (g, j) => i !== j && collide(law, f, g))
			)
			return of(bad)
		}
		case "check": {
			const bad = Arr.filter(factsIn(state, law.relation), (f) => !law.holds(f))
			return of(bad)
		}
		case "contained": {
			const targets = new Set(
				Arr.map(
					Arr.filter(factsIn(state, law.target.relation), (f) => selected(f, law.target.selection)),
					(f) => projection(f, law.target.fields)
				)
			)
			const bad = Arr.filter(
				factsIn(state, law.source.relation),
				(f) => selected(f, law.source.selection) && !targets.has(projection(f, law.source.fields))
			)
			return of(bad)
		}
		case "covered": {
			const targets = Arr.filter(factsIn(state, law.target.relation), (f) =>
				selected(f, law.target.selection)
			)
			const bad = Arr.filter(factsIn(state, law.source.relation), (f) => {
				if (!selected(f, law.source.selection)) {
					return false
				}
				const at = projection(f, law.source.fields)
				const ranges = Arr.map(
					Arr.filter(targets, (t) => projection(t, law.target.fields) === at),
					(t) => rangeOf(t, law.range.target)
				)
				return !coveredBy(rangeOf(f, law.range.source), ranges)
			})
			return of(bad)
		}
	}
}

/** Whether two field lists name the same fields, each once, in any order. */
const sameFieldSet = (a: ReadonlyArray<string>, b: ReadonlyArray<string>): boolean =>
	new Set(a).size === a.length &&
	new Set(b).size === b.length &&
	new Set([...a, ...b]).size === a.length

/**
 * The law a schema states for a relation's primary key: a key over exactly its key's fields that reads every fact, or a
 * range key whose scalars and range are its key's fields; none when the schema states neither.
 */
const primaryKeyLawOf = (schema: HostSchema, relation: HostRelation): HostLaw | undefined =>
	Option.getOrUndefined(
		Arr.findFirst(
			schema.laws,
			(law) =>
				(law.kind === "key" &&
					law.relation === relation.name &&
					law.selection.kind === "every" &&
					sameFieldSet(law.fields, relation.key)) ||
				(law.kind === "rangeKey" &&
					law.relation === relation.name &&
					law.selection.kind === "every" &&
					sameFieldSet([...law.scalars, law.range], relation.key))
		)
	)

/**
 * The relations of a schema with a key whose primary key no law states. A relation's key is one of its laws: two facts
 * at one key, an exact repeat of one fact included, violate it, so a state that holds a fact twice is a violation the
 * host names, never a state its laws pass.
 */
const unkeyedRelations = (schema: HostSchema): ReadonlyArray<string> =>
	Arr.flatMap(schema.relations, (r) =>
		r.key.length > 0 && primaryKeyLawOf(schema, r) === undefined ? [r.name] : []
	)

/** A host schema whose every keyed relation states its primary key's law; any other is a defect of the harness. */
const keyedSchema = (schema: HostSchema): HostSchema => {
	const unkeyed = unkeyedRelations(schema)
	if (Arr.isReadonlyArrayNonEmpty(unkeyed)) {
		throw new Error(
			`the host states no law for the primary key of ${Arr.join(unkeyed, ", ")}: without it a state holding a fact twice breaks no law`
		)
	}
	return schema
}

/**
 * Violations one per law, in the order each law first breaks: two of one law are one violation, its violators both's,
 * whether two statements of one law identity broke it (a restated containment) or a stratum's deletions and its final
 * state did (expect), so a refusal by a law may name any fact either names.
 */
const byLaw = (found: ReadonlyArray<Violation>): ReadonlyArray<Violation> => {
	const merged = new Map<LawId, Violation>()
	for (const v of found) {
		const prior = merged.get(v.law)
		merged.set(
			v.law,
			prior === undefined
				? v
				: {
						...prior,
						violators: Arr.appendAll(prior.violators, v.violators),
						unmatched: Arr.appendAll(prior.unmatched, v.unmatched)
					}
		)
	}
	return [...merged.values()]
}

/**
 * The brute-force side of the law-bearing generated suites: over law-bearing generated schemas, an outcome is accepted
 * iff the brute-force evaluation of every violation query on the final state is empty.
 *
 * A family's schema is described to the host independently of the compiler: its relations with their primary keys,
 * and every law it declares as a violation query over a state. The laws are those the law model lowers, each read
 * from its statement's meaning, never from the compiler's law model:
 *
 * - `key`: a primary, candidate or projected key, immediate; two facts its selection reads at one value of its fields
 *   are a violation;
 * - `rangeKey`: a primary, candidate or projected range key, immediate; two facts its selection reads equal on its scalar
 *   fields whose ranges overlap are a violation (ranges are half-open, so adjacent ranges do not overlap);
 * - `check`: a row check, immediate; a fact the predicate refuses is a violation, reported natively without a key;
 * - `contained`: every source fact, among those its selector admits, has a target fact, among those the target's
 *   selector admits, equal on the paired fields (contained, and either half of mirrors: a tagged header's arm in its
 *   parent selected by its handles, and the parent selected by each armed handle in that handle's arm);
 * - `covered`: every source fact its selector admits has its range covered by the union of the ranges of the target
 *   facts its selector admits that equal it on the paired scalar fields, fragments included (a range coverage law, a
 *   PERIOD foreign key).
 *
 * Every law is native (fin.md §7, "The residual families after Fin"): grizzle installs no law function and no
 * constraint trigger, so no refusal carries a DETAIL naming a fact but a key's.
 *
 * A ChangeSet of enumerated members is one add-wins transition S' = (S \ D) ∪ A, with put the deletion of the current
 * occupants at its facts' keys plus their insertion. Its outcome follows from S': a violation of an immediate law (a
 * key, a range key, a row check, a containment into a target it references whole, holdOf) is refused with one of
 * the immediate laws violated, raised at its statement before any deferred law; otherwise a
 * violation of any other law is refused with one of the violated laws; otherwise it is accepted, or unchanged when S'
 * is S. A key's or a range key's refusal names the violating facts by the law's own fields (witnessOf); a deferred
 * containment's or coverage's, refused at COMMIT, may name a source fact it leaves unmatched by its primary key
 * (Violation `unmatched`); every other native violation, whose key PostgreSQL reports only in prose, carries none.
 *
 * Every law's violation query over `state`.
 */
export const violations = (schema: HostSchema, state: HostState): ReadonlyArray<Violation> =>
	byLaw(Arr.flatMap(schema.laws, (law) => Option.toArray(violationOf(schema, state, law))))

/** A state's rows, relation by relation in schema order, each fact its fields' output texts in heading order. */
export type StateRows = ReadonlyArray<ReadonlyArray<ReadonlyArray<string>>>

export const stateRows = (schema: HostSchema, state: HostState): StateRows =>
	Arr.map(schema.relations, (r) =>
		Arr.map(factsIn(state, r.name), (f) =>
			Arr.map(r.fields, (x) => valueText(fieldValue(f, x.name)))
		)
	)

/**
 * The difference between two states' rows, none when every relation holds the same rows, in any order, each once: a
 * relation holds each fact once, so a repeated row on either side is a difference.
 */
export const rowsDifference: Equivalence<StateRows> = ordered(set(ordered(exact)))

/** A row's order: its value texts, field by field. */
const rowOrder: Order.Order<ReadonlyArray<string>> = Arr.makeOrder(Order.String)

/** The order of two states' sorted rows (sortedStateRows): relation by relation, row by row. */
export const sortedRowsOrder: Order.Order<StateRows> = Arr.makeOrder(Arr.makeOrder(rowOrder))

/**
 * A state's rows up to the order of its facts, each relation's rows (stateRows) sorted: two states are one exactly when
 * sortedRowsOrder ranks their sorted rows equal.
 */
export const sortedStateRows = (schema: HostSchema, state: HostState): StateRows =>
	Arr.map(stateRows(schema, state), (rows) => Arr.sort(rows, rowOrder))

/** Whether two states are one: every relation holds the same rows, in any order. */
export const sameState = (schema: HostSchema, a: HostState, b: HostState): boolean =>
	Option.isNone(rowsDifference.diff(stateRows(schema, a), stateRows(schema, b)))

/**
 * A schema as a stratum's order reads it (stratum-order.ts): where each relation's facts meet, at its key where a field
 * lies outside it, else, a pure set's, at another key or a range key of it, else nowhere; and the containments whose
 * foreign key is immediate (holdOf).
 */
const orderSchemaOf = (schema: HostSchema): OrderSchema => ({
	relations: Arr.map(schema.relations, (r) => {
		const primary = (fields: ReadonlyArray<string>): boolean =>
			fields.length === r.key.length && Arr.every(fields, (f) => r.key.includes(f))
		return {
			name: r.name,
			meeting: !Arr.every(r.fields, (f) => r.key.includes(f.name))
				? "key"
				: Arr.some(
							schema.laws,
							(l) =>
								(l.kind === "key" &&
									l.relation === r.name &&
									!(l.selection.kind === "every" && primary(l.fields))) ||
								(l.kind === "rangeKey" && l.relation === r.name)
					  )
					? "unique"
					: "nowhere"
		}
	}),
	references: Arr.flatMap(schema.laws, (l) =>
		l.kind === "contained" &&
		l.source.relation !== l.target.relation &&
		holdOf(schema, l) === "immediate"
			? [{ from: l.source.relation, to: l.target.relation }]
			: []
	)
})

/** The order a stratum of `ops` takes (stratum-order.ts), each op an enumerated member. */
const orderOf = (schema: HostSchema, ops: ReadonlyArray<HostOp>): StratumOrder =>
	stratumOrder(
		orderSchemaOf(schema),
		Arr.map(ops, (o): OrderMember => ({ relation: o.relation, op: o.kind }))
	)

/**
 * The laws a stratum is refused by, each with the facts its witness may name; none when it commits: the immediate laws
 * its final state breaks, raised at their statements before any deferred law, and otherwise every law it breaks.
 */
export const immediateViolations = (all: ReadonlyArray<Violation>): ReadonlyArray<Violation> => {
	const immediate = Arr.filter(all, (v) => v.immediate)
	return Arr.isReadonlyArrayNonEmpty(immediate) ? immediate : all
}

/**
 * What a ChangeSet of one stratum meets of the laws, before whether a commit changes the state is asked: it commits to
 * `state`, is refused by the laws its final state violates, or is refused when it compiles (Expected).
 */
type Judged =
	| { readonly kind: "commits"; readonly state: HostState }
	| Extract<Expected, { readonly kind: "invariant-rejected" | "unorderable" }>

/** What a ChangeSet of `ops` meets of the laws from the lawful `state` (expect), its commit's change unread. */
const judgedOps = (schema: HostSchema, state: HostState, ops: ReadonlyArray<HostOp>): Judged => {
	const order = orderOf(schema, ops)
	if (unorderable(order)) {
		return { kind: "unorderable", order }
	}
	const next = transition(keyedSchema(schema), state, ops)
	const refused = immediateViolations(violations(schema, next))
	return Arr.isReadonlyArrayNonEmpty(refused)
		? { kind: "invariant-rejected", violations: refused }
		: { kind: "commits", state: next }
}

/**
 * What a ChangeSet of `ops` must do from the lawful `state`. A stratum whose writes' order (`orderOf`) runs in a
 * cycle is refused when it compiles, before any SQL or host normalization. Every relation's primary key is one of the
 * schema's laws (keyedSchema), so a state holding one fact twice is always that key's violation, never an outcome the
 * laws pass. Two facts a stratum deletes at one key are no refusal: a deletion names its fact exactly, so at most one
 * of them is stored and deleting the other changes nothing (docs/reads-and-writes.md "A relation's rows are a set"), as the transition
 * removes facts by identity.
 */
export const expect = (
	schema: HostSchema,
	state: HostState,
	ops: ReadonlyArray<HostOp>
): Expected => {
	const judged = judgedOps(schema, state, ops)
	return judged.kind === "commits"
		? {
				kind: sameState(schema, state, judged.state) ? "unchanged" : "accepted",
				state: judged.state
			}
		: judged
}

/**
 * Whether the laws refuse a ChangeSet of `ops` from the lawful `state`, as expect's invariant-rejected: a reading of the
 * laws alone, which never compares a commit's state with `state`.
 */
export const lawsRefuse = (
	schema: HostSchema,
	state: HostState,
	ops: ReadonlyArray<HostOp>
): boolean => judgedOps(schema, state, ops).kind === "invariant-rejected"
