import { isNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { orThrow } from "#compiler/core/canonical.ts"
import { unstatedMark } from "#compiler/core/phantom.ts"
import { hasProperties, isList, isPlainRecord } from "#compiler/core/record.ts"
import type { Refused } from "#compiler/core/refusals.ts"
import { type MonoidName, monoidNames } from "#compiler/core/writings.ts"
import {
	isDrawnType,
	builtNode,
	type ContainedDesc,
	candidateKeyFields,
	conjunctsOf,
	everyFact,
	type ExprDesc,
	type FieldDesc,
	type SelectionDesc,
	type SideDesc,
	type SlotsDesc,
	sideOver,
	type StatementDesc,
	type TermDesc,
	termText,
	type TransitionDesc,
	type UnitBorrows,
	type TransitionKind,
	type TransitionLawDesc,
	transitionFields,
	type TransitionSideDesc,
	type TransitionTargetDesc,
	type UnitFieldDesc
} from "#compiler/ir/desc.ts"
import type { RosterHandles } from "#compiler/ir/scalar.ts"
import { isNaturalDesc } from "#compiler/scalar/natural.ts"
import { declaredCapabilities } from "#compiler/scalar/registry.ts"
import {
	builderLoc,
	frozenCopy,
	frozenTuple,
	type HeadingTyping,
	isName,
	malformed,
	ownedDesc,
	ownedEntry,
	ownedKind,
	ownValue,
	queryHeadingOf,
	builderRefusal,
	requireName
} from "#compiler/schema/protocol.ts"

import { type CanonicalStatement, canonicalStatementOf } from "#compiler/schema/own.ts"
import { transitionHeading } from "#compiler/schema/record.ts"
import {
	type DeclaredMeaning,
	declaredMeaningOf,
	closedSlotsOf,
	familySlotsOf,
	fieldRoster,
	type NamedRelation,
	namedRelation,
	valueTypeOf
} from "#compiler/schema/relation.ts"
import { checkPredicate, derivedRowScalars, rowScalars } from "#compiler/schema/terms.ts"
import type {
	AnyKey,
	AnyTerm,
	Check,
	ClosedSlots,
	AnyTransition,
	Empty,
	Containment,
	Counted,
	Fin,
	Fold,
	Key,
	Mirrors,
	MirrorsBase,
	Monoid,
	Mutable,
	OrderedFamily,
	Pred,
	Race,
	Selection,
	Series,
	Side,
	Statement,
	Transition,
	Tree,
	Unit
} from "#compiler/types/schema/statements.ts"

/**
 * The admission cores: each checks a JavaScript caller's arguments and returns the Description the statement is owned
 * with, the one path a statement's Description is built by. A statement is built of parts already decoded where they
 * entered (a side by on, a predicate by its check, a name by requireName), which it holds as they are.
 */
const admitted = (desc: StatementDesc): StatementDesc => builtNode(desc)

/**
 * The statement builders.
 *
 * key, mutable and check name one relation or side; on, select and pred build law sides; contained relates two sides;
 * mirrors is sugar for the two containments between its sides; fin names a count's slots, which ordered, counted and
 * tree index a family by, and fold combines a family's members into its owner. Each returns a frozen value with its
 * StatementDesc (or SideDesc, or the ExpansionDesc of the containments mirrors is sugar for) under a non-enumerable
 * `desc`. Only `check` and `domain` take a name, which is their identity; every other statement's SQL identity
 * derives from what it names.
 *
 * Each builder is the one implementation of its value: its admission core first, then the literal of its arguments,
 * frozen copies, owned with the Description, so the value has its public type (types/schema/statements.ts) by
 * construction. Its type parameters are as wide as that value allows; the typed facade (schema/api.ts), the one
 * exporter of the public names, is a view that narrows them to the public signatures.
 *
 * The builders check what a JavaScript caller can get structurally wrong: a field that is not in the heading, pred of a
 * field that is not natural, a side pair of different widths. Semantic
 * judgments are ownership's (own.ts), because the same statement can arrive in a description TypeScript never
 * checked: which statements may read a derived relation, and its fields, which its definition infers. A check's and a
 * selection's callback over a derived relation reads its definition's heading as the builder typed it.
 */
export const statementDescOf = (value: unknown): StatementDesc | undefined =>
	ownedDesc(value, "statement")

/**
 * The canonical texts of the statements a statement value is owned as, the ones its build worked out (`ownedStatement`,
 * and a mirrors' at its build): a mirrors' two containments', any other statement's own; none for a value no statement
 * builder made.
 */
export const statementTextsOf = (value: unknown): ReadonlyArray<string> | undefined => {
	const expansion = ownedEntry(value, "expansion")
	if (expansion !== undefined) {
		return expansion.content.canonical.map((c) => c.text)
	}
	const statement = ownedEntry(value, "statement")
	return statement === undefined ? undefined : [statement.content.canonical.text]
}

/**
 * A statement value owned with its Description and its canonical form and text (own.ts CanonicalStatement), which its
 * schema's level content and ownership read it by, computed once, here, where the statement is built.
 */
const ownedStatement = <V extends Exclude<Statement, MirrorsBase>>(
	value: V,
	desc: StatementDesc
): V => ownedCanonical(value, desc, canonicalStatementOf(desc))

/** A statement value owned with its Description and the canonical form `canonical` its build read (`ownedStatement`). */
const ownedCanonical = <V extends Exclude<Statement, MirrorsBase>>(
	value: V,
	desc: StatementDesc,
	canonical: CanonicalStatement
): V =>
	ownValue({
		kind: "statement",
		value: value,
		desc: desc,
		content: { canonical, over: relationsOver(value) }
	})

/** Whether a value a statement holds is a relation, closed relation, roster or derived relation: a declaration. */
const isDeclaration = (value: Readonly<Record<string, unknown>>): boolean => {
	const kind = ownedKind(value) ?? value["kind"]
	return kind === "relation" || kind === "closed" || kind === "closedRelation" || kind === "derived"
}

/**
 * The meaning of each relation a statement value was built over (relation.ts declaredMeaningOf), each relation once, in
 * the order met: a side's source or its selection's relation, a mutable's or a check's relation, a family's slots'
 * owner, a fold's step and end. A statement's Description names each by its name alone (ir/desc.ts SideDesc), which a
 * schema reads as its own relation of that name, so the schema's build holds each meaning to the schema's declaration
 * of its name (schema.ts statementsDeclared), read here once, where the statement is built, as its builder read the
 * relation. The walk reads the members the builders froze into the value, and stops at a relation, whose members are
 * its own.
 */
const relationsOver = (value: unknown): ReadonlyArray<DeclaredMeaning> => {
	const over: Array<unknown> = []
	const pending: Array<unknown> = [value]
	for (let at = 0; at < pending.length; at += 1) {
		const member = pending[at]
		if (!hasProperties(member)) {
			continue
		}
		if (isDeclaration(member)) {
			if (!over.includes(member)) {
				over.push(member)
			}
			continue
		}
		for (const inner of isList(member) ? member : Object.values(member)) {
			pending.push(inner)
		}
	}
	return Object.freeze(over.map((relation) => declaredMeaningOf(relation, "statement relation")))
}

/** A field of a relation whose heading is known, refused when the heading has no field of that name. */
const fieldOf = (
	rel: Exclude<NamedRelation, { readonly kind: "derived" }>,
	field: string,
	label: string
): FieldDesc => {
	const desc = Object.hasOwn(rel.fields, field) ? rel.fields[field] : undefined
	if (desc === undefined) {
		throw malformed(
			label,
			`fields of ${rel.name}; ${JSON.stringify(field)} is not one of its fields`
		)
	}
	return desc
}

/** A side as a label spells it: its relation, its terms, and whether it selects. */
const sideLabel = (side: SideDesc): string =>
	`${side.relation}(${side.terms.map(termText).join(", ")})${side.selection.conjuncts.length === 0 ? "" : " selected"}`

export const sideDescOf = (value: unknown): SideDesc | undefined => ownedDesc(value, "side")

const sideOf = (value: unknown, label: string): SideDesc => {
	const desc = sideDescOf(value)
	if (desc !== undefined) {
		return desc
	}
	throw malformed(label, "a law side built by on(...)")
}

/** A key statement's side: a SideDesc built by on(...), or a transition's side, a key over its rows. */
const admitKey = (side: unknown): StatementDesc => {
	const transition = ownedEntry(side, "transitionSide")
	if (transition !== undefined) {
		const t = transition.desc
		return transitionLaw({ kind: "key", side: t }, `key ${transitionSideLabel(t)}`, [
			t.source.relation,
			"key",
			...t.terms.map(termText)
		])
	}
	const desc = sideOf(side, "key side")
	const label = `key ${sideLabel(desc)}`
	return admitted({
		kind: "key",
		side: desc,
		loc: builderLoc(label, [desc.relation, "key", ...desc.terms.map(termText)])
	})
}

/**
 * A JavaScript caller's arguments past a builder's own, which the types admit none of, refused at `builder`'s label,
 * `signature` the builder's call with its arguments named: the one check every statement builder makes first.
 */
const refuseExtra = (builder: string, signature: string, extra: ReadonlyArray<unknown>): void => {
	if (extra.length > 0) {
		throw malformed(builder, `${signature}: no argument past these`)
	}
}

/** key(side): UNIQUE NULLS DISTINCT over the side's terms. The value holds the side it was given. */
export const keyBuilder = <S>(side: S, extra: ReadonlyArray<unknown>): Key<S> => {
	refuseExtra("key", "key(side)", extra)
	return ownedStatement({ ...unstatedMark, kind: "key", side }, admitKey(side))
}

/**
 * A Key value that is a candidate key, over a side of a whole relation whose terms are all fields
 * (ir/desc.ts candidateKeyFields): the Key, the relation value its side reads, and the fields. Undefined for any other
 * value, a Key over a selection or a pred term among them, which constrains only the facts its side reads and so names
 * no key of the relation.
 */
export const candidateKeyOf = (
	value: unknown
):
	| {
			readonly key: AnyKey
			readonly relation: unknown
			readonly fields: NonEmptyReadonlyArray<string>
	  }
	| undefined => {
	const owned = ownedEntry(value, "statement")
	if (owned?.desc.kind !== "key" || owned.value.kind !== "key") {
		return undefined
	}
	const fields = candidateKeyFields(owned.desc.side)
	const source = ownedEntry(owned.value.side, "side")?.value.source
	return fields === undefined || source === undefined
		? undefined
		: { key: owned.value, relation: source, fields }
}

/** The opt-in to in-place change; without it a relation is immutable, which is pinned. */
const admitMutable = (relation: unknown): StatementDesc => {
	const rel = namedRelation(relation, "mutable relation")
	return admitted({
		kind: "mutable",
		relation: rel.name,
		loc: builderLoc(`mutable ${rel.name}`, [rel.name, "mutable"])
	})
}

/**
 * Opt in to in-place change. Without it a relation is immutable: facts are added and deleted, never changed. The
 * default is pinned.
 */
export const mutableBuilder = <R>(relation: R, extra: ReadonlyArray<unknown>): Mutable<R> => {
	refuseExtra("mutable", "mutable(R)", extra)
	return ownedStatement({ kind: "mutable", relation }, admitMutable(relation))
}

/**
 * entered(R), step(R) or exited(R): a transition of R, a source only a law reads, owned with its Description, its name
 * its spelling and its heading R's as its kind shows it (ir/desc.ts transitionFields). Whether R is open and keyed by scalars,
 * and whether step(R) has a field to change and names none twice, is ownership's to judge (schema/own.ts
 * closedTransition, rangeTransition, stepOfKey), where every statement beside it is read.
 */
export const transitionBuilder = <R, K extends TransitionKind>(
	kind: K,
	relation: R,
	extra: ReadonlyArray<unknown>
): Transition<R, K> => {
	refuseExtra(kind, `${kind}(R)`, extra)
	const rel = namedRelation(relation, `${kind} relation`)
	const heading = hasProperties(relation) ? relation["heading"] : undefined
	if (rel.kind !== "relation" || !hasProperties(heading)) {
		throw malformed(`${kind} ${rel.name}`, "an ordinary relation, whose rows a call changes")
	}
	const desc: TransitionDesc = Object.freeze({ kind, relation: rel.name })
	const primaryKey = rel.primaryKey
	return ownValue({
		kind: "transition",
		value: {
			kind: "transition",
			transition: kind,
			relation,
			name: `${kind}(${rel.name})`,
			heading: transitionHeading<R, K>(kind, primaryKey, heading)
		},
		desc
	})
}

/** A transition a law reads, owned with its Description: a value entered(R), step(R) or exited(R) made. */
const transitionOf = (
	value: unknown,
	label: string
): { readonly value: AnyTransition; readonly desc: TransitionDesc } => {
	const owned = ownedEntry(value, "transition")
	if (owned === undefined) {
		throw malformed(label, "a transition, entered(R), step(R) or exited(R)")
	}
	return owned
}

/** A law over a transition, its statement's Description, labelled `label` over the path `path`. */
const transitionLaw = (
	law: TransitionLawDesc,
	label: string,
	path: ReadonlyArray<string>
): StatementDesc => admitted({ kind: "transition", law, loc: builderLoc(label, path) })

/** The law that a transition holds no row, under its name, the law's identity. */
const admitEmpty = (name: unknown, source: unknown): StatementDesc => {
	const label = `empty ${typeof name === "string" ? name : "?"}`
	const emptyName = requireName(name, label, "an empty law's name, the law's identity")
	const transition = transitionOf(source, `${label} source`).desc
	return transitionLaw({ kind: "empty", name: emptyName, source: transition }, label, [
		transition.relation,
		"empty",
		emptyName
	])
}

/**
 * empty(name, source): the source holds no row. Over exited(R), no write of the schema removes a row of R at a key it
 * leaves holding none, which the write's compilation proves (write/frontend/compile.ts), so it emits no SQL; over
 * entered(R) or step(R) the rule judge holds it at COMMIT.
 */
export const emptyBuilder = <const Name extends string, S extends AnyTransition>(
	name: Name,
	source: S,
	extra: ReadonlyArray<unknown>
): Empty<Name, S> => {
	refuseExtra("empty", "empty(name, source)", extra)
	const desc = admitEmpty(name, source)
	return ownedStatement({ kind: "empty", name, source }, desc)
}

/** The race over a relation's primary key: its first insertion holds each key, which ownership judges (schema/own.ts). */
const admitRace = (relation: unknown): StatementDesc => {
	const rel = namedRelation(relation, "raced relation")
	return admitted({
		kind: "race",
		relation: rel.name,
		loc: builderLoc(`race ${rel.name}`, [rel.name, "race"])
	})
}

/**
 * Race a relation's primary key: the first insertion at a key holds it, and every later insertion there meets the row
 * that holds it, delivered in delta.met, never refused for differing from it.
 */
export const raceBuilder = <R>(relation: R, extra: ReadonlyArray<unknown>): Race<R> => {
	refuseExtra("race", "race(R)", extra)
	return ownedStatement({ kind: "race", relation }, admitRace(relation))
}

/**
 * The admission core of unit(...): a name; a heading of at least one field, each a value type a key holds, its
 * caller's: no field grizzle or PostgreSQL writes, since the unit's fields lead the primary keys of its members, whose
 * callers state them. Which relations sit under it, and the rules every unit keeps beside the others, are ownership's
 * (schema/own.ts ownUnits).
 */
const admitUnit = (
	name: unknown,
	heading: unknown,
	sealed: boolean,
	borrows: unknown,
	extra: ReadonlyArray<unknown>
): StatementDesc => {
	const builder = sealed ? "unit.sealed" : "unit"
	const label = `${builder} ${typeof name === "string" ? name : "?"}`
	const unitName = requireName(name, label, "a unit's name")
	if (extra.length > 0) {
		throw malformed(label, `${builder}(name, heading, borrows): three arguments`)
	}
	if (borrows !== "keyed" && borrows !== "bulk") {
		throw malformed(label, 'how its calls borrow it, "keyed" or "bulk"')
	}
	if (!isPlainRecord(heading)) {
		throw malformed(label, "a heading, a record of field descriptors")
	}
	const fields = Object.entries(heading).map(([field, value]): UnitFieldDesc => {
		const at = `${label} field ${field}`
		const type = valueTypeOf(value, at, () =>
			builderRefusal(
				at,
				"a unit's field is a value its caller writes, which no field grizzle writes is"
			)
		).desc
		if (!declaredCapabilities(type).includes("equality")) {
			throw builderRefusal(at, "a unit's field is of a type a key holds, one with equality")
		}
		return { field: requireName(field, at, "a field name"), type }
	})
	if (!isNonEmpty(fields)) {
		throw builderRefusal(label, "a unit's heading holds a field at least: a unit is a key")
	}
	Object.freeze(fields)
	return admitted({
		kind: "unit",
		name: unitName,
		heading: fields,
		sealed,
		borrows,
		loc: builderLoc(label, [unitName, "unit"])
	})
}

/**
 * unit(name, heading, borrows) and unit.sealed(name, heading, borrows): the value holds its name, a frozen copy of its
 * heading, whether it is sealed at founding and how its calls borrow it, as its builder states them.
 */
export const unitBuilder = <
	const Name extends string,
	const Heading extends object,
	const Sealed extends boolean
>(
	name: Name,
	heading: Heading,
	sealed: Sealed,
	borrows: UnitBorrows,
	extra: ReadonlyArray<unknown>
): Unit<Name, Heading, Sealed> => {
	const desc = admitUnit(name, heading, sealed, borrows, extra)
	return ownedStatement({ kind: "unit", name, heading: frozenCopy(heading), sealed, borrows }, desc)
}

/**
 * The admission core of series(...): a stored relation whose primary key is one field, the series' numbers, of a type
 * grizzle draws (ir/desc.ts isDrawnType): natural, or a domain over an integer, whose own CHECK refuses a number
 * past its bound. That the relation is immutable, and its level, are ownership's (schema/own.ts).
 */
const admitSeries = (relation: unknown): StatementDesc => {
	const rel = namedRelation(relation, "series relation")
	const label = `series ${rel.name}`
	if (rel.kind !== "relation") {
		throw builderRefusal(label, "a series is a stored relation, whose rows its writes append")
	}
	const [field, ...rest] = rel.primaryKey
	if (rest.length > 0 || !isDrawnType(fieldOf(rel, field, label))) {
		throw builderRefusal(
			label,
			"a series' relation is keyed by one field alone, the series' numbers, of a type grizzle draws: natural or a domain over an integer"
		)
	}
	return admitted({
		kind: "series",
		relation: rel.name,
		field,
		loc: builderLoc(label, [rel.name, "series"])
	})
}

/** series(R): R's one primary key field, of a drawn type, runs 0, 1, 2, … with no gap, its appends queued on one lock. */
export const seriesBuilder = <R>(relation: R, extra: ReadonlyArray<unknown>): Series<R> => {
	refuseExtra("series", "series(R)", extra)
	return ownedStatement({ kind: "series", relation }, admitSeries(relation))
}

/**
 * The row a check's or a selection's callback reads, each field a term over `{ kind: "field" }`: a stored relation's
 * fields, typed by their descriptors; a derived relation's definition's heading, as the builder typed it (terms.ts
 * derivedRowScalars); a transition's heading (ir/desc.ts transitionFields), each field typed as its relation's field is.
 */
type RowOf =
	| { readonly kind: "relation"; readonly relation: unknown; readonly rel: NamedRelation }
	| { readonly kind: "transition"; readonly heading: TransitionHeading }

/**
 * A transition's heading as its laws read it (ir/desc.ts transitionFields): each field's descriptor, its declaration's value and
 * the roster of each field its relation's field has one of, a field of none holding no entry.
 */
interface TransitionHeading {
	readonly name: string
	readonly fields: Readonly<Record<string, FieldDesc>>
	readonly descriptors: Readonly<Record<string, unknown>>
	readonly rosters: Readonly<Record<string, RosterHandles>>
}

/** The heading of the transition `t` (TransitionHeading), its relation an ordinary relation (transitionBuilder). */
const transitionHeadingOf = (
	t: { readonly value: AnyTransition; readonly desc: TransitionDesc },
	label: string
): TransitionHeading => {
	const rel = namedRelation(t.value.relation, label)
	if (rel.kind !== "relation") {
		throw malformed(label, "a transition of an ordinary relation")
	}
	const over = <T>(record: Readonly<Record<string, T>>): Readonly<Record<string, T>> =>
		transitionFields(t.desc.kind, rel.primaryKey, record)
	return {
		name: `${t.desc.kind}(${rel.name})`,
		fields: over(rel.fields),
		descriptors: over(rel.descriptors),
		rosters: over(
			Object.fromEntries(
				Object.keys(rel.fields).flatMap((f) => {
					const roster = fieldRoster(rel, f)
					return roster === undefined ? [] : [[f, roster] as const]
				})
			)
		)
	}
}

/** The predicate a row callback returns over a row (RowOf): a check's and a selection's one reading of one. */
const rowPredicate = (row: RowOf, predicate: unknown, label: string, what: string): ExprDesc => {
	if (typeof predicate !== "function") {
		throw malformed(label, `a predicate callback (row) => predicate, ${what}`)
	}
	const built: unknown = Reflect.apply(predicate, undefined, [rowScalarsOf(row, label)])
	return checkPredicate(built, label)
}

/** The scalars of a row (RowOf) a callback receives. */
const rowScalarsOf = (row: RowOf, label: string): Readonly<Record<string, unknown>> => {
	switch (row.kind) {
		case "relation": {
			const rel = row.rel
			return rel.kind === "derived"
				? derivedRowScalars(derivedHeading(row.relation, label))
				: rowScalars(rel.fields, rel.descriptors, (field) => fieldRoster(rel, field))
		}
		case "transition": {
			const h = row.heading
			return rowScalars(h.fields, h.descriptors, (field) => h.rosters[field])
		}
	}
}

/** The heading of a derived relation's definition as the builder typed it: a value derived(name, query) made. */
const derivedHeading = (relation: unknown, label: string): ReadonlyMap<string, HeadingTyping> => {
	const heading = hasProperties(relation) ? queryHeadingOf(relation["definition"]) : undefined
	if (heading === undefined) {
		throw malformed(label, "a derived relation built by derived(name, query) over a query value")
	}
	return heading
}

const admitCheck = (name: unknown, relation: unknown, predicate: unknown): StatementDesc => {
	const label = `check ${typeof name === "string" ? name : "?"}`
	const checkName = requireName(name, label, "a check name, the law's identity")
	const transition = ownedEntry(relation, "transition")
	if (transition !== undefined) {
		const heading = transitionHeadingOf(transition, `${label} transition`)
		const expr = rowPredicate(
			{ kind: "transition", heading },
			predicate,
			label,
			"the law every row of the transition keeps"
		)
		return transitionLaw(
			{ kind: "check", name: checkName, source: transition.desc, predicate: expr },
			label,
			[transition.desc.relation, "check", checkName]
		)
	}
	const rel = namedRelation(relation, `${label} relation`)
	const expr = rowPredicate(
		{ kind: "relation", relation, rel },
		predicate,
		label,
		"the law every fact keeps"
	)
	return admitted({
		kind: "check",
		name: checkName,
		relation: rel.name,
		predicate: expr,
		loc: builderLoc(label, [rel.name, "check", checkName])
	})
}

/**
 * A row check under its name, the law's identity, over a relation's facts or a transition's rows; the predicate
 * callback is admission's to call and read.
 */
export const checkBuilder = <const Name extends string, R>(
	name: Name,
	relation: R,
	predicate: unknown,
	extra: ReadonlyArray<unknown>
): Check<Name, R> => {
	refuseExtra("check", "check(name, R, predicate)", extra)
	const desc = admitCheck(name, relation, predicate)
	return ownedStatement({ kind: "check", name, relation }, desc)
}

/** What a selection value is owned with: the relation it selects from and the row predicate that selects. */
export interface SelectedDesc {
	readonly relation: string
	readonly predicate: ExprDesc
}

/** What a selection of a transition is owned with: the transition and the row predicate that selects its rows. */
export interface TransitionSelectedDesc {
	readonly source: TransitionDesc
	readonly predicate: ExprDesc
}

/**
 * select(R, (row) => predicate): the facts of R, or the rows of a transition, the predicate holds of, in the row-check
 * language a check is written in. Its callback runs once, here, over the row, and records the predicate.
 */
export const selectBuilder = <R>(
	relation: R,
	predicate: unknown,
	extra: ReadonlyArray<unknown>
): Selection<R> => {
	refuseExtra("select", "select(R, predicate)", extra)
	const transition = ownedEntry(relation, "transition")
	if (transition !== undefined) {
		const heading = transitionHeadingOf(transition, "select transition")
		const label = `select ${heading.name}`
		const expr = rowPredicate(
			{ kind: "transition", heading },
			predicate,
			label,
			"the rows the side reads"
		)
		return ownValue({
			kind: "transitionSelection",
			value: { relation },
			desc: { source: transition.desc, predicate: expr }
		})
	}
	const rel = namedRelation(relation, "select relation")
	const label = `select ${rel.name}`
	const expr = rowPredicate(
		{ kind: "relation", relation, rel },
		predicate,
		label,
		"the facts the side reads"
	)
	return ownValue({
		kind: "selection",
		value: { relation },
		desc: { relation: rel.name, predicate: expr }
	})
}

/** pred(field): a law side's term over a natural field, its value less one, defined only above zero. */
export const predBuilder = <const F extends string>(
	field: F,
	extra: ReadonlyArray<unknown>
): Pred<F> => {
	refuseExtra("pred", "pred(field)", extra)
	requireName(field, "pred", "a natural field of the side's relation")
	return Object.freeze({ kind: "pred", field })
}

/** A term a caller wrote: a field's name, or a pred(field) value, as data. */
const termOf = (value: unknown, label: string): TermDesc => {
	if (isName(value)) {
		return Object.freeze({ kind: "field", field: value })
	}
	if (hasProperties(value) && value["kind"] === "pred" && isName(value["field"])) {
		return Object.freeze({ kind: "pred", field: value["field"] })
	}
	throw malformed(label, "terms that are field names or pred(field) values")
}

/** A side's terms: nonempty, each a field or pred of one. The side's decoder holds each to once (ir/desc.ts). */
const requireTerms = (value: unknown, label: string): NonEmptyReadonlyArray<TermDesc> => {
	if (!isList(value)) {
		throw malformed(label, "a side naming at least one term")
	}
	const list: ReadonlyArray<unknown> = value
	const terms = list.map((t) => termOf(t, label))
	if (!isNonEmpty(terms)) {
		throw malformed(label, "a side naming at least one term")
	}
	return terms
}

/**
 * Every term's field is one of `fields`, the heading of `name`, and every pred term's field is natural: a stored
 * relation's or a transition's heading, which the builder knows; a derived relation's terms are ownership's to judge.
 */
const requireTermsIn = (
	name: string,
	fields: Readonly<Record<string, FieldDesc>>,
	terms: NonEmptyReadonlyArray<TermDesc>,
	label: string
): void => {
	for (const t of terms) {
		const desc = Object.hasOwn(fields, t.field) ? fields[t.field] : undefined
		if (desc === undefined) {
			throw malformed(
				label,
				`fields of ${name}; ${JSON.stringify(t.field)} is not one of its fields`
			)
		}
		if (t.kind === "pred" && !isNaturalDesc(desc)) {
			throw malformed(
				label,
				`pred of a natural field; ${name}.${t.field} is not natural, and pred reads only a count`
			)
		}
	}
}

/** The selection a selection value states: its predicate's conjuncts. */
const selectionStated = (predicate: ExprDesc): SelectionDesc =>
	Object.freeze({ conjuncts: Object.freeze(conjunctsOf(predicate)) })

/** A law side over a transition or a selection of one, projected onto terms, in order (TransitionSideDesc). */
const admitTransitionOn = (
	transition: { readonly value: AnyTransition; readonly desc: TransitionDesc },
	selection: SelectionDesc,
	terms: unknown
): TransitionSideDesc => {
	const heading = transitionHeadingOf(transition, "on transition")
	const label = `on ${heading.name}`
	const list = requireTerms(terms, label)
	requireTermsIn(heading.name, heading.fields, list, label)
	const side = orThrow(sideOver(transition.desc.relation, list, selection))
	return Object.freeze({ source: transition.desc, terms: side.terms, selection: side.selection })
}

/** A law side: a relation, closed relation or selection projected onto terms, in order. */
const admitOn = (source: unknown, terms: unknown): SideDesc => {
	const selected = ownedEntry(source, "selection")
	const rel = namedRelation(selected === undefined ? source : selected.value.relation, "on side")
	const label = `on ${rel.name}`
	const list = requireTerms(terms, label)
	if (rel.kind !== "derived") {
		requireTermsIn(rel.name, rel.fields, list, label)
	}
	return orThrow(
		sideOver(
			rel.name,
			list,
			selected === undefined ? everyFact : selectionStated(selected.desc.predicate)
		)
	)
}

/**
 * A side reads at least one term of its source, each once (ir/desc.ts SideDesc, TransitionSideDesc); the value holds a
 * frozen copy of them, `readonly [...T]`. A side over a transition, or a selection of one, is a transition side, which
 * only a law over a transition reads.
 */
export const onBuilder = <R, const T extends ReadonlyArray<AnyTerm>>(
	source: R,
	terms: T
): Side<R, readonly [...T]> => {
	const value = { source, terms: frozenTuple<T>(terms) }
	const transition = ownedEntry(source, "transition")
	if (transition !== undefined) {
		return ownValue({
			kind: "transitionSide",
			value,
			desc: admitTransitionOn(transition, everyFact, terms)
		})
	}
	const selected = ownedEntry(source, "transitionSelection")
	if (selected !== undefined) {
		return ownValue({
			kind: "transitionSide",
			value,
			desc: admitTransitionOn(
				transitionOf(selected.value.relation, "on selection"),
				selectionStated(selected.desc.predicate),
				terms
			)
		})
	}
	return ownValue({ kind: "side", value, desc: admitOn(source, terms) })
}

const sidePair = (left: unknown, right: unknown, label: string): readonly [SideDesc, SideDesc] => {
	const l = sideOf(left, `${label} left`)
	const r = sideOf(right, `${label} right`)
	if (l.terms.length !== r.terms.length) {
		throw builderRefusal(label, "the sides' field types differ")
	}
	return [l, r]
}

/** The containment of `left` in `right`, two sides of one width, declared at `loc`. */
const containedDesc = (
	left: SideDesc,
	right: SideDesc,
	label: string,
	path: ReadonlyArray<string>
): ContainedDesc => builtNode({ kind: "contained", left, right, loc: builderLoc(label, path) })

/** A transition side as a label spells it: its transition, its terms, and whether it selects. */
const transitionSideLabel = (side: TransitionSideDesc): string =>
	`${side.source.kind}(${side.source.relation})(${side.terms.map(termText).join(", ")})${side.selection.conjuncts.length === 0 ? "" : " selected"}`

/**
 * A containment: of a relation's side in another's (ContainedDesc), or of a transition's side in a relation's or
 * another transition's (TransitionLawDesc `contained`). A relation's side in a transition's is refused: a transition
 * is read only positively.
 */
const admitContained = (left: unknown, right: unknown): StatementDesc => {
	const from = ownedEntry(left, "transitionSide")
	const toTransition = ownedEntry(right, "transitionSide")
	if (from === undefined) {
		if (toTransition !== undefined) {
			throw builderRefusal(
				"contained",
				"a containment into a transition reads a transition on its source too: a transition is read only positively, and a state's tuples are no one call's change"
			)
		}
		const [l, r] = sidePair(left, right, "contained")
		return containedDesc(l, r, `contained ${sideLabel(l)} in ${sideLabel(r)}`, [
			l.relation,
			"contained"
		])
	}
	const l = from.desc
	const target: TransitionTargetDesc =
		toTransition === undefined
			? { kind: "relation", side: sideOf(right, "contained right") }
			: { kind: "transition", side: toTransition.desc }
	if (l.terms.length !== target.side.terms.length) {
		throw builderRefusal("contained", "the sides' field types differ")
	}
	const label = `contained ${transitionSideLabel(l)} in ${target.kind === "relation" ? sideLabel(target.side) : transitionSideLabel(target.side)}`
	return transitionLaw({ kind: "contained", left: l, right: target }, label, [
		l.source.relation,
		"contained"
	])
}

export const containedBuilder = <L, R>(
	left: L,
	right: R,
	extra: ReadonlyArray<unknown>
): Containment<L, R> => {
	refuseExtra("contained", "contained(left, right)", extra)
	return ownedStatement({ kind: "contained", left, right }, admitContained(left, right))
}

/** The statements mirrors states, which the schema holds in its place: its two containments. */
export interface ExpansionDesc {
	readonly statements: readonly [ContainedDesc, ContainedDesc]
}

export const expansionDescOf = (value: unknown): ExpansionDesc | undefined =>
	ownedDesc(value, "expansion")

const admitMirrors = (left: unknown, right: unknown): ExpansionDesc => {
	if (
		ownedEntry(left, "transitionSide") !== undefined ||
		ownedEntry(right, "transitionSide") !== undefined
	) {
		throw builderRefusal(
			"mirrors",
			"mirrors over a transition: a transition is read only positively, so state each containment from it apart"
		)
	}
	const [l, r] = sidePair(left, right, "mirrors")
	const label = `mirrors ${sideLabel(l)} and ${sideLabel(r)}`
	const path = [l.relation, "mirrors"]
	return Object.freeze({
		statements: Object.freeze([
			containedDesc(l, r, label, path),
			containedDesc(r, l, label, path)
		] as const)
	})
}

/** A mirrors value owned with its two containments and their canonical forms, computed once, here (ownedStatement). */
const ownExpansion = <V extends MirrorsBase>(value: V, expansion: ExpansionDesc): V =>
	ownValue({
		kind: "expansion",
		value: value,
		desc: expansion,
		content: {
			canonical: [
				canonicalStatementOf(expansion.statements[0]),
				canonicalStatementOf(expansion.statements[1])
			],
			over: relationsOver(value)
		}
	})

/** mirrors(left, right): sugar for contained(left, right) and contained(right, left), which the schema states. */
export const mirrorsBuilder = <L, R>(
	left: L,
	right: R,
	extra: ReadonlyArray<unknown>
): Mirrors<L, R> => {
	refuseExtra("mirrors", "mirrors(left, right)", extra)
	return ownExpansion({ kind: "mirrors", left, right }, admitMirrors(left, right))
}

/**
 * fin(O, n): a family's slots, those of O's count n, O an ordinary relation and n one of its fields (familySlotsOf).
 * Whether n is a drawn count of the right kind is the family's theory's to judge, which reads the whole schema.
 */
export const finBuilder = <O, const N extends string>(
	owner: O,
	count: N,
	extra: ReadonlyArray<unknown>
): Fin<O, N> => {
	refuseExtra("fin", "fin(O, count)", extra)
	familySlotsOf({ kind: "fin", owner, count }, "fin")
	return Object.freeze({ kind: "fin", owner, count })
}

/**
 * slots(C, n): a closed relation's slots, those of C's count n, C a closed relation and n one of its fields
 * (closedSlotsOf), which its ownership judges a natural.
 */
export const slotsBuilder = <C, const N extends string>(
	owner: C,
	count: N,
	extra: ReadonlyArray<unknown>
): ClosedSlots<C, N> => {
	refuseExtra("slots", "slots(C, count)", extra)
	closedSlotsOf({ kind: "slots", owner, count }, "slots")
	return Object.freeze({ kind: "slots", owner, count })
}

/** A family's slots, fin(O, n) over an ordinary relation (familySlotsOf). */
const slotsOf = (value: unknown, label: string): SlotsDesc => familySlotsOf(value, label).slots

/**
 * A family's or a tree's member side: a side of an ordinary relation, over every fact. A selection breaks `rule`: a
 * family's member side, or a tree's own shape, on(T, parent, at) over T itself.
 */
const memberSide = (value: unknown, label: string, rule: Refused): SideDesc => {
	const side = sideOf(value, `${label} member`)
	if (side.selection.conjuncts.length > 0) {
		throw builderRefusal(label, rule)
	}
	return side
}

const admitFamily = (
	order: "ordered" | "counted",
	family: unknown,
	slots: unknown
): StatementDesc => {
	const member = memberSide(
		family,
		order,
		"a family's member side is a relation, never a selection: its members are every fact of the relation"
	)
	const slotsDesc = slotsOf(slots, `${order} slots`)
	return admitted({
		kind: "family",
		order,
		member,
		slots: slotsDesc,
		loc: builderLoc(`${order} ${member.relation}`, [member.relation, order, slotsDesc.count])
	})
}

/** ordered(on(F, g…, i), fin(O, n)): the value holds its two inputs. */
export const orderedBuilder = <F, Fi>(
	family: F,
	slots: Fi,
	extra: ReadonlyArray<unknown>
): OrderedFamily<F, Fi> => {
	refuseExtra("ordered", "ordered(family, slots)", extra)
	return ownedStatement({ kind: "ordered", family, slots }, admitFamily("ordered", family, slots))
}

/** counted(on(F, g…), fin(O, n)): the value holds its two inputs. */
export const countedBuilder = <F, Fi>(
	family: F,
	slots: Fi,
	extra: ReadonlyArray<unknown>
): Counted<F, Fi> => {
	refuseExtra("counted", "counted(family, slots)", extra)
	return ownedStatement({ kind: "counted", family, slots }, admitFamily("counted", family, slots))
}

/**
 * tree(T, parent, at, children): the value holds the family and the slots it states, on(T, parent, at) and
 * fin(T, children), and its root fields, read off T's primary key: every field before its last, which is `start`, at
 * least one. Whether each is drawn of the right kind is the tree's theory's to judge (analysis/theory/families.ts
 * treeShape).
 */
export const treeBuilder = <T, P extends string, A extends string, Ch extends string>(
	relation: T,
	parent: P,
	at: A,
	children: Ch,
	extra: ReadonlyArray<unknown>
): Tree<Side<T, readonly [P, A]>, Fin<T, Ch>> => {
	refuseExtra("tree", "tree(T, parent, at, children)", extra)
	const rule: Refused =
		"a tree is a family of T over itself, tree(T, parent, at, children), keyed by its root fields then start, with drawn parent, at, children, start and end"
	const family = onBuilder(relation, [parent, at])
	const member = memberSide(family, "tree", rule)
	const slots = finBuilder(relation, children, [])
	const named = namedRelation(relation, "tree relation")
	if (named.kind === "derived") {
		throw builderRefusal(`tree ${member.relation}`, rule)
	}
	const key = named.primaryKey
	const root = key.slice(0, -1)
	if (key.at(-1) !== "start" || !isNonEmpty(root)) {
		throw builderRefusal(`tree ${member.relation}`, rule)
	}
	const desc = admitted({
		kind: "tree",
		member,
		slots: slotsOf(slots, "tree slots"),
		root,
		loc: builderLoc(`tree ${member.relation}`, [member.relation, "tree"])
	})
	return ownedStatement({ kind: "tree", family, slots }, desc)
}

/** The closed set of monoids, each a frozen value its fold names. */
export const monoids: { readonly [M in MonoidName]: Monoid<M> } = Object.freeze({
	count: Object.freeze({ kind: "monoid", name: "count", planes: 1 }),
	sum: Object.freeze({ kind: "monoid", name: "sum", planes: 1 }),
	or: Object.freeze({ kind: "monoid", name: "or", planes: 1 }),
	twos: Object.freeze({ kind: "monoid", name: "twos", planes: 2 }),
	max: Object.freeze({ kind: "monoid", name: "max", planes: 1 }),
	concat: Object.freeze({ kind: "monoid", name: "concat", planes: 1 })
})

/** The monoid a fold names: one of the closed set's values. */
const monoidOf = (value: unknown, label: string): MonoidName => {
	const name = hasProperties(value) && value["kind"] === "monoid" ? value["name"] : undefined
	const found = monoidNames.find((m) => m === name)
	if (found === undefined) {
		throw malformed(label, `a monoid of the closed set, Monoid.${monoidNames.join(", Monoid.")}`)
	}
	return found
}

/** The slots of the family a fold folds: a family's or a tree's statement value. */
const foldedSlots = (value: unknown, label: string): SlotsDesc => {
	const desc = statementDescOf(value)
	if (desc?.kind !== "family" && desc?.kind !== "tree") {
		throw malformed(label, "a family built by ordered, counted or tree")
	}
	return desc.slots
}

/** fold(family, Monoid.m, step, end): the value holds its four inputs. */
export const foldBuilder = <Fa, M, S, E>(
	family: Fa,
	monoid: M,
	step: S,
	end: E,
	extra: ReadonlyArray<unknown>
): Fold<Fa, M, S, E> => {
	refuseExtra("fold", "fold(family, monoid, step, end)", extra)
	const slots = foldedSlots(family, "fold family")
	const name = monoidOf(monoid, "fold monoid")
	const stepSide = sideOf(step, "fold step")
	const endSide = sideOf(end, "fold end")
	const desc = admitted({
		kind: "fold",
		family: slots,
		monoid: name,
		step: stepSide,
		end: endSide,
		loc: builderLoc(`fold ${stepSide.relation}`, [stepSide.relation, "fold", name])
	})
	return ownedStatement({ kind: "fold", family, monoid, step, end }, desc)
}
