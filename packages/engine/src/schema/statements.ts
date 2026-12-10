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
	type SideDesc,
	type SlotsDesc,
	sideOver,
	type StatementDesc,
	type TermDesc,
	termText,
	type UnitFieldDesc
} from "#compiler/ir/desc.ts"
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
 * owner, a fold's family's member and owner. A statement's Description names each by its name alone (ir/desc.ts SideDesc), which a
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

/** A key statement's side, a SideDesc built by on(...). */
const admitKey = (side: unknown): StatementDesc => {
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
 * The admission core of unit(...): a name, and a heading of at least one field, each a value type a key holds, its
 * caller's: no field grizzle or PostgreSQL writes, since the unit's fields lead the primary keys of its members, whose
 * callers state them. Which relations sit under it, and the rules every unit keeps beside the others, are ownership's
 * (schema/own.ts ownUnits).
 */
const admitUnit = (
	name: unknown,
	heading: unknown,
	sealed: boolean,
	extra: ReadonlyArray<unknown>
): StatementDesc => {
	const builder = sealed ? "unit.sealed" : "unit"
	const label = `${builder} ${typeof name === "string" ? name : "?"}`
	const unitName = requireName(name, label, "a unit's name")
	if (extra.length > 0) {
		throw malformed(label, `${builder}(name, heading): two arguments`)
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
		loc: builderLoc(label, [unitName, "unit"])
	})
}

/**
 * unit(name, heading) and unit.sealed(name, heading): the value holds its name, a frozen copy of its heading, and
 * whether it is sealed at founding, as its builder states it.
 */
export const unitBuilder = <
	const Name extends string,
	const Heading extends object,
	const Sealed extends boolean
>(
	name: Name,
	heading: Heading,
	sealed: Sealed,
	extra: ReadonlyArray<unknown>
): Unit<Name, Heading, Sealed> => {
	const desc = admitUnit(name, heading, sealed, extra)
	return ownedStatement({ kind: "unit", name, heading: frozenCopy(heading), sealed }, desc)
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
 * The predicate a row callback returns over the row of `relation`, `rel` its name and kind: a check's and a selection's
 * one reading of a row predicate. A stored relation's row is its fields, typed by their descriptors; a derived
 * relation's is its definition's heading, as the builder typed it (terms.ts derivedRowScalars).
 */
const rowPredicate = (
	relation: unknown,
	rel: NamedRelation,
	predicate: unknown,
	label: string,
	what: string
): ExprDesc => {
	if (typeof predicate !== "function") {
		throw malformed(label, `a predicate callback (row) => predicate, ${what}`)
	}
	const row =
		rel.kind === "derived"
			? derivedRowScalars(derivedHeading(relation, label))
			: rowScalars(rel.fields, rel.descriptors, (field) => fieldRoster(rel, field))
	const built: unknown = Reflect.apply(predicate, undefined, [row])
	return checkPredicate(built, label)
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
	const rel = namedRelation(relation, `${label} relation`)
	const expr = rowPredicate(relation, rel, predicate, label, "the law every fact keeps")
	return admitted({
		kind: "check",
		name: checkName,
		relation: rel.name,
		predicate: expr,
		loc: builderLoc(label, [rel.name, "check", checkName])
	})
}

/** A row check under its name, the law's identity; the predicate callback is admission's to call and read. */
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

/** The selection value of `relation`'s facts `predicate` holds of, owned with its Description. */
const selectionOf = <R>(relation: R, desc: SelectedDesc): Selection<R> =>
	ownValue({ kind: "selection", value: { relation }, desc: desc })

/**
 * select(R, (row) => predicate): the facts of R the predicate holds of, in the row-check language a check is written
 * in. Its callback runs once, here, over R's row, and records the predicate.
 */
export const selectBuilder = <R>(
	relation: R,
	predicate: unknown,
	extra: ReadonlyArray<unknown>
): Selection<R> => {
	refuseExtra("select", "select(R, predicate)", extra)
	const rel = namedRelation(relation, "select relation")
	const label = `select ${rel.name}`
	const expr = rowPredicate(relation, rel, predicate, label, "the facts the side reads")
	return selectionOf(relation, { relation: rel.name, predicate: expr })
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

/** Every term's field is in the heading, where it is known, and every pred term's field is natural. */
const requireTermsOf = (
	rel: NamedRelation,
	terms: NonEmptyReadonlyArray<TermDesc>,
	label: string
): void => {
	if (rel.kind === "derived") {
		return
	}
	for (const t of terms) {
		const desc = fieldOf(rel, t.field, label)
		if (t.kind === "pred" && !isNaturalDesc(desc)) {
			throw malformed(
				label,
				`pred of a natural field; ${rel.name}.${t.field} is not natural, and pred reads only a count`
			)
		}
	}
}

/** A law side: a relation, closed relation or selection projected onto terms, in order. */
const admitOn = (source: unknown, terms: unknown): SideDesc => {
	const selected = ownedEntry(source, "selection")
	const rel = namedRelation(selected === undefined ? source : selected.value.relation, "on side")
	const label = `on ${rel.name}`
	const list = requireTerms(terms, label)
	requireTermsOf(rel, list, label)
	const selection =
		selected === undefined
			? everyFact
			: Object.freeze({ conjuncts: Object.freeze(conjunctsOf(selected.desc.predicate)) })
	return orThrow(sideOver(rel.name, list, selection))
}

/**
 * A side reads at least one term of its source, each once (ir/desc.ts SideDesc); the value holds a frozen copy of
 * them, `readonly [...T]`.
 */
export const onBuilder = <R, const T extends ReadonlyArray<AnyTerm>>(
	source: R,
	terms: T
): Side<R, readonly [...T]> => {
	const value = { source, terms: frozenTuple<T>(terms) }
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

const admitContained = (left: unknown, right: unknown): ContainedDesc => {
	const [l, r] = sidePair(left, right, "contained")
	return containedDesc(l, r, `contained ${sideLabel(l)} in ${sideLabel(r)}`, [
		l.relation,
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
	count: Object.freeze({ kind: "monoid", name: "count", planes: 1, step: "one" }),
	sum: Object.freeze({ kind: "monoid", name: "sum", planes: 1, step: "value" }),
	or: Object.freeze({ kind: "monoid", name: "or", planes: 1, step: "value" }),
	twos: Object.freeze({ kind: "monoid", name: "twos", planes: 2, step: "value" }),
	max: Object.freeze({ kind: "monoid", name: "max", planes: 1, step: "value" }),
	concat: Object.freeze({ kind: "monoid", name: "concat", planes: 1, step: "value" })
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

/**
 * A family as a fold reads it, all a fold's sides take from it: its slots; its member relation and its group's terms,
 * which lead the step side; its owner relation and its key, which lead the end side; and whether its order is hidden,
 * a counted family's, which names no running value.
 */
interface FoldedFamily {
	readonly slots: SlotsDesc
	readonly member: unknown
	readonly group: ReadonlyArray<AnyTerm>
	readonly owner: unknown
	readonly key: NonEmptyReadonlyArray<string>
	readonly hidden: boolean
}

/** A term of a family's member side as on(...) takes it: a field's name, or pred(field). */
const termValue = (t: TermDesc): AnyTerm =>
	t.kind === "field" ? t.field : Object.freeze({ kind: "pred", field: t.field })

/**
 * The family a fold folds, a family's or a tree's statement value (FoldedFamily): its group the member side's terms
 * before an ordered family's index, every term of a counted family's, and a tree's root fields then its parent; its
 * owner's key the owner's primary key, which a tree's root fields then `start` are.
 */
const foldedFamily = (value: unknown, label: string): FoldedFamily => {
	const desc = statementDescOf(value)
	if (
		(desc?.kind !== "family" && desc?.kind !== "tree") ||
		!hasProperties(value) ||
		!hasProperties(value["family"]) ||
		!hasProperties(value["slots"])
	) {
		throw malformed(label, "a family built by ordered, counted or tree")
	}
	const terms = desc.member.terms.map(termValue)
	const owned = familySlotsOf(value["slots"], label)
	return {
		slots: desc.slots,
		member: value["family"]["source"],
		group:
			desc.kind === "tree"
				? [...desc.root, ...terms.slice(0, 1)]
				: desc.order === "ordered"
					? terms.slice(0, -1)
					: terms,
		owner: value["slots"]["owner"],
		key: owned.owner.primaryKey,
		hidden: desc.kind === "family" && desc.order === "counted"
	}
}

/** One name per plane of a fold, `planes` of them, from a JavaScript caller's list. */
const perPlane = <T>(
	value: unknown,
	planes: number,
	label: string,
	expected: string,
	item: (v: unknown) => T | undefined
): ReadonlyArray<T> => {
	const read: Array<T> = []
	for (let i = 0; isList(value) && value.length === planes && i < planes; i += 1) {
		const parsed = Object.hasOwn(value, i) ? item(value[i]) : undefined
		if (parsed !== undefined) {
			read.push(parsed)
		}
	}
	if (read.length !== planes) {
		throw malformed(label, expected)
	}
	return read
}

/** Whether `record`'s own enumerable keys are exactly `keys`, each once. */
const exactKeys = (
	record: Readonly<Record<string, unknown>>,
	keys: ReadonlyArray<string>
): boolean => {
	const own = Object.keys(record)
	return own.length === keys.length && keys.every((k) => own.includes(k))
}

/**
 * The sides a fold's members and parts state over its family f, for the monoid `monoid` (FoldParts): the step side,
 * over the member or its selection by `members`, its terms the family's group, then `value` where the monoid reads one, then each
 * plane's running pair where the family is a sequence that names them; and the end side, over the owner, its terms the
 * owner's key, then `ends`. A record of any other keys is malformed.
 */
const foldSides = (
	members: unknown,
	parts: unknown,
	f: FoldedFamily,
	monoid: MonoidName,
	label: string
): { readonly step: SideDesc; readonly end: SideDesc } => {
	const spec = monoids[monoid]
	const planes = spec.planes
	const keys = [
		...(spec.step === "value" ? ["value"] : []),
		...(f.hidden ? [] : ["running"]),
		"ends"
	]
	const shape = `a ${monoid} fold's parts over ${f.hidden ? "a counted family" : "a sequence"}, { ${keys.join(", ")} }`
	if (!isPlainRecord(parts) || !exactKeys(parts, keys)) {
		throw malformed(label, shape)
	}
	const source =
		members === "every"
			? f.member
			: typeof members === "function"
				? selectBuilder(f.member, members, [])
				: undefined
	if (source === undefined) {
		throw malformed("fold members", `"every", or a row predicate over the family's member`)
	}
	const value =
		spec.step === "value"
			? [requireName(parts["value"], `${label} value`, "a field of the member")]
			: []
	const pairs = parts["running"]
	const running =
		f.hidden || pairs === "hidden"
			? []
			: perPlane(
					pairs,
					planes,
					`${label} running`,
					`"hidden", or one { before, after } pair of the member's fields per plane`,
					(p) => {
						if (!isPlainRecord(p) || !exactKeys(p, ["before", "after"])) {
							return undefined
						}
						const before = p["before"]
						const after = p["after"]
						return isName(before) && isName(after) ? [before, after] : undefined
					}
				).flat()
	const ends = perPlane(
		parts["ends"],
		planes,
		`${label} ends`,
		"one field of the owner per plane",
		(e) => (isName(e) ? e : undefined)
	)
	return {
		step: sideOf(onBuilder(source, [...f.group, ...value, ...running]), `${label} step`),
		end: sideOf(onBuilder(f.owner, [...f.key, ...ends]), `${label} end`)
	}
}

/**
 * fold(family, Monoid.m, members, parts): the value holds its four inputs; its Description its step and end sides, which
 * the builder derives from the family, the members and the parts (foldSides).
 */
export const foldBuilder = <Fa, M, Mm, P extends object>(
	family: Fa,
	monoid: M,
	members: Mm,
	parts: P,
	extra: ReadonlyArray<unknown>
): Fold<Fa, M, Mm, P> => {
	refuseExtra("fold", "fold(family, monoid, members, parts)", extra)
	const folded = foldedFamily(family, "fold family")
	const name = monoidOf(monoid, "fold monoid")
	const { step, end } = foldSides(members, parts, folded, name, "fold parts")
	const desc = admitted({
		kind: "fold",
		family: folded.slots,
		monoid: name,
		step,
		end,
		loc: builderLoc(`fold ${step.relation}`, [step.relation, "fold", name])
	})
	return ownedStatement({ kind: "fold", family, monoid, members, parts: frozenCopy(parts) }, desc)
}
