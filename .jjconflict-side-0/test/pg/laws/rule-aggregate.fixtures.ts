/** What the properties of rule-aggregate.test.ts read: the shapes' box and schemas, the model, the spaces and each case's run. */

import { assert, assertVariant, defined, failureOf } from "@bjornpagen/testing/assert"
import { boolean, element, type Gen, int, subset } from "@bjornpagen/testing/gen"
import { assertThat, fieldsAre } from "@bjornpagen/testing/matcher"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Data, Effect, Formatter, Option, Order, Record as Rec, Result } from "effect"
import { readWork } from "#bench/harness/explain.ts"
import type { UnitRemedy } from "#compiler/core/causes.ts"
import type { BorrowFault, MemberName } from "#compiler/core/certificate.ts"
import { natural, bool, int4, numeric } from "#compiler/public/fields.ts"
import type { AnyDerived, AnySchema, Relation, Statement } from "#compiler/public/schema.ts"
import { logicValue } from "#compiler/query/build/logic.ts"
import { type QueryValue, queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { FinishedValue, RuleValue } from "#compiler/query/build/rule.ts"
import { Numeric } from "#compiler/scalar/values/decimal.ts"
import { derivedBuilder, relationBuilder } from "#compiler/schema/relation.ts"
import { schemaBuilder } from "#compiler/schema/schema.ts"
import {
	checkBuilder,
	containedBuilder,
	keyBuilder,
	onBuilder
} from "#compiler/schema/statements.ts"
import type { Law } from "#compiler/types/changeset/changeset.ts"
import type { FieldBase } from "#compiler/types/fields/field.ts"
import { changeSetOver } from "#compiler/write/changeset/value.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { writeAnswerOf, writeOnce } from "#test/support/calls.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { installMigrated, type Installed } from "#test/support/install-migrate.ts"
import { installFullWorld } from "#test/support/installed.ts"
import {
	committedJudged,
	judgedStatementsOf,
	judgeRun,
	judgeStatementsOf
} from "#test/support/judge.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { argumentsOf } from "#test/support/list.ts"
import { leadingUnits, opened } from "#test/support/open.ts"
import { refusedLaws } from "#test/support/refused.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import type { RawSession } from "#test/support/substrate/session.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { fullWorld } from "#test/support/worlds.ts"

/**
 * A group column of the aggregate: one of an attempt's own fields, or the topic its item's Topic row joins in. A
 * learner's attempts are keyed by the child first, the unit every relation the trigger's rule reads would have to lead
 * its key with for the rule to be judged whole.
 */
const groupColumns = ["child", "item", "n", "topic"] as const
type GroupColumn = (typeof groupColumns)[number]

/** A column of the aggregate's heading, and of the derived relation the laws read: a group column, or the fold. */
type HeadColumn = GroupColumn | "folded"

const folds = ["count", "sum", "min", "max"] as const
/** The aggregate the definition folds each group's attempts by: their count, or their scores' sum, least or greatest. */
type Fold = (typeof folds)[number]

/**
 * Where ItemMode's adaptive items are negated, ItemMode keyed by the item alone, never by the child, so a rule that reads
 * it is judged by its probes: nowhere, inside the aggregate's body (an adaptive item's attempts fold into no group), or
 * in the rule that reads the aggregate (an adaptive item's groups are read as no fact), the trigger's place.
 */
type Negation = "none" | "body" | "reader"

/**
 * How the derived relation Read the laws hold over reads the aggregate: `direct`, Read is the aggregating definition
 * itself; `matched`, Read matches the aggregate, a query it imports or a derived relation a level below; `under`, Read
 * matches it joined to Cap at its first group column, under the condition that the fold is below the cap; `absent`,
 * Read is Extra's groups the aggregate holds no fact of, a negation of the aggregate (edullm's untried sessions, a
 * session no attempt counts), its heading the group columns alone.
 */
type Reading = "direct" | "matched" | "under" | "absent"

/**
 * A second rule of Read beside the one that reads the aggregate: none, Extra's facts as they stand, or Extra's facts of
 * the items ItemMode does not hold adaptive, a negation of a relation keyed by the item in a rule that reads no
 * aggregate (the trigger's cross-arm variant, edullm's untried session rule).
 */
type Union = "none" | "plain" | "negated"

/**
 * A law over Read: a key over some of its heading's columns; a check that its fold is at most a bound; a containment
 * into Read of Expect's rows at the group columns and, where `fact`, at the fold too; a containment of Read's groups in
 * Allowed.
 */
type LawSpec =
	| { readonly kind: "key"; readonly terms: Arr.NonEmptyReadonlyArray<HeadColumn> }
	| { readonly kind: "check"; readonly bound: number }
	| { readonly kind: "into"; readonly fact: boolean }
	| { readonly kind: "out" }

/**
 * One drawn schema: the aggregate's group columns (canonical order), its fold, whether its body joins Topic, where
 * ItemMode is negated, how Read reads it, whether the aggregate is a query Read imports or a derived relation a level
 * below, whether Read keeps the fold in its heading, Read's second rule, whether its stored relations are mutable and
 * whether they sit in units, and the laws. A mutable shape's writes insert, put and delete, its relations open, each in
 * the unit its key leads with; an immutable one's insert alone, its relations closed, each in the unit its key leads
 * with (support/open.ts leadingUnits) or in none (`units`).
 */
interface Shape {
	readonly groups: Arr.NonEmptyReadonlyArray<GroupColumn>
	readonly fold: Fold
	readonly join: boolean
	readonly negation: Negation
	readonly reading: Reading
	readonly aggregate: "query" | "derived"
	readonly keepsFold: boolean
	readonly union: Union
	readonly mutable: boolean
	readonly units: boolean
	readonly laws: Arr.NonEmptyReadonlyArray<LawSpec>
}

/** Read's heading: the group columns, and the fold where Read keeps it. */
const headingOf = (shape: Shape): ReadonlyArray<HeadColumn> =>
	shape.keepsFold ? [...shape.groups, "folded"] : shape.groups

/**
 * The key Read's definition proves (analysis/derived/analyze.ts provesKey): its whole heading, its facts a set, where
 * Extra's rule stands beside the aggregate's, the two arms never told apart; else the aggregate's groups, as Read
 * reads them, or Extra's key, the groups, where Read is the groups the aggregate holds no fact of. The groups lose the
 * topic where the body joins Topic, keyed by the item, and the groups hold the item, which determines the topic.
 */
const provenKeyOf = (shape: Shape): ReadonlyArray<HeadColumn> => {
	if (shape.union !== "none") {
		return headingOf(shape)
	}
	return shape.join && shape.reading !== "absent" && Arr.contains(shape.groups, "item")
		? Arr.filter(shape.groups, (g) => g !== "topic")
		: shape.groups
}

/**
 * Whether `law` is a law of Read: every one but a key whose terms hold the key Read's definition proves (provenKeyOf),
 * which holds of every state, so nothing judges it (analysis/theory/laws.ts #key): over Read's whole heading, its
 * facts a set, or over its groups, each group's one fact.
 */
const isLaw = (shape: Shape, law: LawSpec): boolean =>
	law.kind !== "key" || !Arr.every(provenKeyOf(shape), (c) => Arr.contains(law.terms, c))

/** A stored value: an integer (a fold's value too, held as a number by the model) or a flag. */
type Value = number | boolean

/** A stored relation's field: an integer, a flag, or a value of the fold's type. */
type FieldKind = "int" | "bool" | "fold"

/** A stored relation of a shape, its key the first `keyed` of its fields. */
interface Stored {
	readonly name: StoredName
	readonly fields: Arr.NonEmptyReadonlyArray<{ readonly name: string; readonly kind: FieldKind }>
	readonly keyed: number
}

const storedNames = ["Attempt", "ItemMode", "Topic", "Cap", "Extra", "Expect", "Allowed"] as const
type StoredName = (typeof storedNames)[number]

const int4Field = (name: string) => ({ name, kind: "int" }) as const

/** The group columns of a shape as fields of a stored relation: integers. */
const groupFields = (shape: Shape) => Arr.map(shape.groups, int4Field)

/** The stored relations a shape reads, each with its fields and key. */
const storedOf = (shape: Shape): Arr.NonEmptyReadonlyArray<Stored> => {
	const attempt: Stored = {
		name: "Attempt",
		fields: [
			int4Field("child"),
			int4Field("item"),
			int4Field("n"),
			int4Field("at"),
			int4Field("score")
		],
		keyed: 4
	}
	const lawKinds = Arr.map(shape.laws, (l) => l.kind)
	const fold = { name: "folded", kind: "fold" } as const
	const into = Arr.findFirst(shape.laws, (l) => l.kind === "into")
	const more: ReadonlyArray<Stored> = [
		...(shape.negation !== "none" || shape.union === "negated"
			? [
					{
						name: "ItemMode",
						fields: [int4Field("item"), { name: "adaptive", kind: "bool" }],
						keyed: 1
					} satisfies Stored
				]
			: []),
		...(shape.join
			? [
					{
						name: "Topic",
						fields: [int4Field("item"), int4Field("topic")],
						keyed: 1
					} satisfies Stored
				]
			: []),
		...(shape.reading === "under"
			? [
					{
						name: "Cap",
						fields: [int4Field(shape.groups[0]), { name: "cap", kind: "fold" }],
						keyed: 1
					} satisfies Stored
				]
			: []),
		...(shape.union === "none" && shape.reading !== "absent"
			? []
			: [
					{
						name: "Extra",
						fields: Arr.appendAll(groupFields(shape), shape.keepsFold ? [fold] : []),
						keyed: shape.groups.length
					} satisfies Stored
				]),
		...Option.match(into, {
			onNone: () => [],
			onSome: (l) => [
				{
					name: "Expect",
					fields: Arr.appendAll(groupFields(shape), l.fact ? [fold] : []),
					keyed: shape.groups.length
				} satisfies Stored
			]
		}),
		...(Arr.contains(lawKinds, "out")
			? [
					{
						name: "Allowed",
						fields: groupFields(shape),
						keyed: shape.groups.length
					} satisfies Stored
				]
			: [])
	]
	return [attempt, ...more]
}

/**
 * A fold's values as its column holds them: a count a natural (a bigint never below zero, as r.count() types it), a sum
 * of integers an exact numeric, a least or greatest score an integer.
 */
const foldDescriptor = (fold: Fold): FieldBase => {
	switch (fold) {
		case "count":
			return natural
		case "sum":
			return numeric(12, 0)
		case "min":
		case "max":
			return int4
	}
}

/**
 * A fold's value as a stored column of its type holds it (foldDescriptor): a count's natural and a sum's numeric of
 * scale 0 as an exact integer, a bigint, and a least or greatest score as a number.
 */
const foldHost = (fold: Fold, value: number): bigint | number => {
	switch (fold) {
		case "count":
		case "sum":
			return BigInt(value)
		case "min":
		case "max":
			return value
	}
}

/**
 * A fold's value as a literal beside Read's fold, of the aggregate's own type: a count a bigint, a sum of integers an
 * exact numeric of no typmod, a Numeric, and a least or greatest score a number.
 */
const foldLiteral = (fold: Fold, value: number): bigint | Numeric | number =>
	fold === "sum" ? Numeric.of(BigInt(value)) : foldHost(fold, value)

/** A stored relation value of a name known at run time: the widest type relation(...) gives. */
type RelationValue = Relation<
	string,
	Record<string, FieldBase>,
	readonly [string, ...Array<string>]
>

const descriptorOf = (kind: FieldKind, fold: Fold): FieldBase => {
	switch (kind) {
		case "int":
			return int4
		case "bool":
			return bool
		case "fold":
			return foldDescriptor(fold)
	}
}

const relationOf = (shape: Shape, stored: Stored): RelationValue => {
	const [first, ...rest] = Arr.map(stored.fields.slice(0, stored.keyed), (f) => f.name)
	return relationBuilder(
		stored.name,
		Rec.fromEntries(
			Arr.map(stored.fields, (f) => [f.name, descriptorOf(f.kind, shape.fold)] as const)
		),
		[defined(first, "a key field"), ...rest],
		[]
	)
}

/** A variable minted by varsOver, by its field. */
const at = (vars: Readonly<Record<string, unknown>>, field: string): unknown =>
	defined(vars[field], `the variable ${field}`)

/** The schema of a shape, and its stored relations' values, under `name`: its base, the levels above, and the laws. */
interface Built {
	readonly schema: AnySchema
	readonly relations: ReadonlyMap<StoredName, RelationValue>
}

/**
 * A shape's schema under `name`: its stored relations at the root, every one open where drawn (support/open.ts
 * opened), else each in the unit its key leads with where it sits in units (support/open.ts leadingUnits); the
 * aggregate over
 * them, Attempt's facts (joined to Topic's at the item, the adaptive items' negated where drawn) grouped by the group
 * columns with the fold; Read reading it as drawn, beside Extra's rule; and the laws over Read on Read's level.
 */
const builtOf = (shape: Shape, name: string): Built => {
	const stored = storedOf(shape)
	const relations = new Map(Arr.map(stored, (s) => [s.name, relationOf(shape, s)] as const))
	const relation = (n: StoredName): RelationValue => defined(relations.get(n), `the relation ${n}`)
	const Attempt = relation("Attempt")
	const baseStatements: ReadonlyArray<Statement> = shape.mutable
		? opened([...relations.values()])
		: shape.units
			? leadingUnits([...relations.values()])
			: []
	const Base = schemaBuilder(name, [...relations.values()], baseStatements, [])
	/** The aggregate's one rule over `over`. */
	const folding = (r: RuleValue): FinishedValue => {
		const a = varsOver(Attempt, "attempt")
		let rule = r.match(Attempt, {
			child: at(a, "child"),
			item: at(a, "item"),
			n: at(a, "n"),
			at: at(a, "at"),
			score: at(a, "score")
		})
		const columns: Record<string, unknown> = {
			child: at(a, "child"),
			item: at(a, "item"),
			n: at(a, "n")
		}
		if (shape.join) {
			const t = varsOver(relation("Topic"), "topic")
			rule = rule.match(relation("Topic"), { item: at(a, "item"), topic: at(t, "topic") })
			columns["topic"] = at(t, "topic")
		}
		if (shape.negation === "body") {
			rule = rule.where(r.not(relation("ItemMode"), { item: at(a, "item"), adaptive: true }))
		}
		const folded = (() => {
			switch (shape.fold) {
				case "count":
					return r.count()
				case "sum":
					return r.sum(at(a, "score"))
				case "min":
					return r.min(at(a, "score"))
				case "max":
					return r.max(at(a, "score"))
			}
		})()
		return rule.find({
			...Rec.fromEntries(Arr.map(shape.groups, (g) => [g, at(columns, g)] as const)),
			folded
		})
	}
	const heading = headingOf(shape)
	/** Read's second rule over `over`: Extra's facts, the adaptive items' negated where drawn. */
	const extraRule = (r: RuleValue): FinishedValue => {
		const Extra = relation("Extra")
		const e = varsOver(Extra, "extra")
		const bound = Rec.fromEntries(Arr.map(heading, (c) => [c, at(e, c)] as const))
		const matched = r.match(Extra, bound)
		return (
			shape.union === "negated"
				? matched.where(r.not(relation("ItemMode"), { item: at(e, "item"), adaptive: true }))
				: matched
		).find(bound)
	}
	/** Read's rule over `over` that reads the aggregate `source`. */
	const readingRule =
		(source: QueryValue | AnyDerived) =>
		(r: RuleValue): FinishedValue => {
			const g = varsOver(source, "agg")
			const folded = at(g, "folded")
			let rule = r.match(source, {
				...Rec.fromEntries(Arr.map(shape.groups, (c) => [c, at(g, c)] as const)),
				folded
			})
			const conditions: Array<unknown> = []
			if (shape.reading === "under") {
				const Cap = relation("Cap")
				const c = varsOver(Cap, "cap")
				rule = rule.match(Cap, { [shape.groups[0]]: at(g, shape.groups[0]), cap: at(c, "cap") })
				conditions.push(logicValue.lt(folded, at(c, "cap")))
			}
			if (shape.negation === "reader") {
				conditions.push(r.not(relation("ItemMode"), { item: at(g, "item"), adaptive: true }))
			}
			return (conditions.length === 0 ? rule : rule.where(...argumentsOf(conditions))).find(
				Rec.fromEntries(Arr.map(heading, (c) => [c, at(g, c)] as const))
			)
		}
	/** Read's one rule over `over` that reads Extra's groups the aggregate `source` holds no fact of. */
	const absentRule =
		(source: QueryValue | AnyDerived) =>
		(r: RuleValue): FinishedValue => {
			const e = varsOver(relation("Extra"), "extra")
			const bound = Rec.fromEntries(Arr.map(shape.groups, (c) => [c, at(e, c)] as const))
			const absent = r.not(source, bound)
			return r
				.match(relation("Extra"), bound)
				.where(
					...argumentsOf(
						shape.negation === "reader"
							? [absent, r.not(relation("ItemMode"), { item: at(e, "item"), adaptive: true })]
							: [absent]
					)
				)
				.find(bound)
		}
	/** Read over `over`, reading the aggregate `source`, with Extra's rule beside it where drawn. */
	const readOver = (over: unknown, source: QueryValue | AnyDerived): QueryValue => {
		if (shape.reading === "absent") {
			return queryOver(over).rule(absentRule(source))
		}
		const one = queryOver(over).rule(readingRule(source))
		return shape.union === "none" ? one : one.rule(extraRule)
	}
	const lawsOver = (Read: AnyDerived): ReadonlyArray<Statement> =>
		Arr.map(shape.laws, (law): Statement => {
			switch (law.kind) {
				case "key":
					return keyBuilder(onBuilder(Read, law.terms), [])
				case "check":
					return checkBuilder(
						"Bounded",
						Read,
						(row: Readonly<Record<string, unknown>>) =>
							logicValue.le(row["folded"], foldLiteral(shape.fold, law.bound)),
						[]
					)
				case "into": {
					const terms: ReadonlyArray<HeadColumn> = law.fact
						? [...shape.groups, "folded"]
						: shape.groups
					return containedBuilder(onBuilder(relation("Expect"), terms), onBuilder(Read, terms), [])
				}
				case "out":
					return containedBuilder(
						onBuilder(Read, shape.groups),
						onBuilder(relation("Allowed"), shape.groups),
						[]
					)
			}
		})
	if (shape.reading === "direct") {
		const Read = derivedBuilder("Read", queryOver(Base).rule(folding), [])
		return {
			schema: schemaBuilder.extend([Base], `${name}_1`, [Read], lawsOver(Read), []),
			relations
		}
	}
	if (shape.aggregate === "query") {
		const Read = derivedBuilder("Read", readOver(Base, queryOver(Base).rule(folding)), [])
		return {
			schema: schemaBuilder.extend([Base], `${name}_1`, [Read], lawsOver(Read), []),
			relations
		}
	}
	const Agg = derivedBuilder("Agg", queryOver(Base).rule(folding), [])
	const Level = schemaBuilder.extend([Base], `${name}_1`, [Agg], [], [])
	const Read = derivedBuilder("Read", readOver(Level, Agg), [])
	return {
		schema: schemaBuilder.extend([Level], `${name}_2`, [Read], lawsOver(Read), []),
		relations
	}
}

/** A stored row, in its relation's field order. */
type Row = ReadonlyArray<Value>

/** The rows of every stored relation of a shape, each relation's by its key's text. */
type State = ReadonlyMap<StoredName, ReadonlyMap<string, Row>>

/** A row's key text: its first `keyed` values. */
const keyText = (stored: Stored, row: Row): string =>
	Arr.join(Arr.map(row.slice(0, stored.keyed), String), ",")

const storedNamed = (shape: Shape, name: StoredName): Stored =>
	defined(
		Arr.findFirst(storedOf(shape), (s) => s.name === name).pipe(Option.getOrUndefined),
		`the relation ${name}`
	)

const emptyState = (shape: Shape): State =>
	new Map(Arr.map(storedOf(shape), (s) => [s.name, new Map<string, Row>()] as const))

const listedRows = (state: State, name: StoredName): ReadonlyArray<Row> => [
	...(state.get(name)?.values() ?? [])
]

/** One write of a ChangeSet: a row inserted at a key no row holds, a row put at its key, or a stored row deleted. */
interface Op {
	readonly kind: "insert" | "put" | "delete"
	readonly relation: StoredName
	readonly row: Row
}

/** A transaction: one ChangeSet, its ops at distinct keys. */
type Write = ReadonlyArray<Op>

/** The state a write leaves: each op's row deleted, inserted or put at its key. */
const appliedTo = (shape: Shape, state: State, write: Write): State => {
	const next = new Map(Arr.map([...state], ([n, rows]) => [n, new Map(rows)] as const))
	for (const op of write) {
		const stored = storedNamed(shape, op.relation)
		const rows = defined(next.get(op.relation), `the rows of ${op.relation}`)
		if (op.kind === "delete") {
			rows.delete(keyText(stored, op.row))
		} else {
			rows.set(keyText(stored, op.row), op.row)
		}
	}
	return next
}

/** A fact of Read: its group columns' values, in the shape's order, and its fold's. */
interface Fact {
	readonly groups: ReadonlyArray<number>
	readonly folded: number
}

const num = (v: Value | undefined): number =>
	typeof v === "number" ? v : assert.fail(`a number, not ${String(v)}`)

/** Whether ItemMode holds `item` adaptive. */
const adaptive = (state: State, item: number): boolean =>
	state.get("ItemMode")?.get(String(item))?.[1] === true

/**
 * The aggregate's facts: each attempt, its topic Topic's row of its item where it joins (an attempt of an item with no
 * Topic row in no group), an adaptive item's attempts dropped where the body negates, grouped by the group columns, its
 * group folded: counted, its scores summed, the least or the greatest.
 */
const aggregateOf = (shape: Shape, state: State): ReadonlyArray<Fact> => {
	const groups = new Map<string, { readonly groups: ReadonlyArray<number>; folded: number }>()
	for (const row of listedRows(state, "Attempt")) {
		const [child, item, n, , score] = Arr.map(row, num)
		const topic = shape.join ? state.get("Topic")?.get(String(item))?.[1] : 0
		if (topic === undefined || (shape.negation === "body" && adaptive(state, num(item)))) {
			continue
		}
		const column = { child, item, n, topic: num(topic) }
		const values = Arr.map(shape.groups, (g) => num(column[g]))
		const text = Arr.join(Arr.map(values, String), ",")
		const s = num(score)
		const held = groups.get(text)
		if (held === undefined) {
			groups.set(text, { groups: values, folded: shape.fold === "count" ? 1 : s })
			continue
		}
		switch (shape.fold) {
			case "count":
				held.folded += 1
				break
			case "sum":
				held.folded += s
				break
			case "min":
				held.folded = Math.min(held.folded, s)
				break
			case "max":
				held.folded = Math.max(held.folded, s)
				break
		}
	}
	return [...groups.values()]
}

/** A fact's identity in Read, a set over its heading: its groups, and its fold where Read keeps it. */
const factText = (shape: Shape, f: Fact): string =>
	`${Arr.join(Arr.map(f.groups, String), ",")}${shape.keepsFold ? `|${f.folded}` : ""}`

/** A group column's value in a fact. */
const groupValue = (shape: Shape, f: Fact, g: GroupColumn): number =>
	num(f.groups[shape.groups.indexOf(g)])

/**
 * Read's facts, each once: the aggregate's facts, of the groups whose item ItemMode does not hold adaptive where Read
 * negates, each under Cap's cap of its first group column where Read reads it under one; and Extra's, of the items
 * ItemMode does not hold adaptive where its rule negates. Where Read negates the aggregate, Extra's groups it holds no
 * fact of, of the items ItemMode does not hold adaptive where Read negates them.
 */
const readOf = (shape: Shape, state: State): ReadonlyArray<Fact> => {
	if (shape.reading === "absent") {
		const held = new Set(
			Arr.map(aggregateOf(shape, state), (f) => Arr.join(Arr.map(f.groups, String), ","))
		)
		return Arr.flatMap(listedRows(state, "Extra"), (row): ReadonlyArray<Fact> => {
			const f: Fact = { groups: Arr.map(row, num), folded: 0 }
			return held.has(Arr.join(Arr.map(f.groups, String), ",")) ||
				(shape.negation === "reader" && adaptive(state, groupValue(shape, f, "item")))
				? []
				: [f]
		})
	}
	const read = Arr.filter(aggregateOf(shape, state), (f) => {
		if (shape.negation === "reader" && adaptive(state, groupValue(shape, f, "item"))) {
			return false
		}
		if (shape.reading !== "under") {
			return true
		}
		const cap = state.get("Cap")?.get(String(f.groups[0]))?.[1]
		return cap !== undefined && f.folded < num(cap)
	})
	const extra = Arr.flatMap(listedRows(state, "Extra"), (row): ReadonlyArray<Fact> => {
		const f: Fact = {
			groups: Arr.map(row.slice(0, shape.groups.length), num),
			folded: shape.keepsFold ? num(row[shape.groups.length]) : 0
		}
		return shape.union === "negated" && adaptive(state, groupValue(shape, f, "item")) ? [] : [f]
	})
	return Arr.dedupeWith([...read, ...extra], (a, b) => factText(shape, a) === factText(shape, b))
}

/** The values of a fact at a law's terms. */
const termsText = (shape: Shape, f: Fact, terms: ReadonlyArray<HeadColumn>): string =>
	Arr.join(
		Arr.map(terms, (t) => String(t === "folded" ? f.folded : groupValue(shape, f, t))),
		","
	)

/** Whether `law` holds over the state: each rule restated over Read's facts (readOf). */
const holds = (shape: Shape, state: State, law: LawSpec): boolean => {
	const read = readOf(shape, state)
	switch (law.kind) {
		case "key": {
			const seen = Arr.map(read, (f) => termsText(shape, f, law.terms))
			return new Set(seen).size === seen.length
		}
		case "check":
			return Arr.every(read, (f) => f.folded <= law.bound)
		case "into": {
			const terms: ReadonlyArray<HeadColumn> = law.fact ? [...shape.groups, "folded"] : shape.groups
			const held = new Set(Arr.map(read, (f) => termsText(shape, f, terms)))
			return Arr.every(listedRows(state, "Expect"), (row) =>
				held.has(Arr.join(Arr.map(row, String), ","))
			)
		}
		case "out": {
			const allowed = state.get("Allowed")
			return Arr.every(read, (f) => allowed?.has(Arr.join(Arr.map(f.groups, String), ",")) === true)
		}
	}
}

/** The laws of a shape the state breaks, by their index among its laws. */
const brokenOf = (shape: Shape, state: State): ReadonlyArray<number> =>
	Arr.flatMap(shape.laws, (law, i) => (holds(shape, state, law) ? [] : [i]))

/** The index among a shape's laws of a law a refusal names, if it is one of them. */
const lawIndexOf = (shape: Shape, law: Law): number | undefined =>
	Arr.findFirstIndex(shape.laws, (l) => {
		switch (l.kind) {
			case "key":
				return (
					law.kind === "key" &&
					law.side.relation === "Read" &&
					Arr.join(
						Arr.map(law.side.terms, (t) => t.field),
						","
					) === Arr.join(l.terms, ",")
				)
			case "check":
				return law.kind === "check" && law.relation === "Read" && law.name === "Bounded"
			case "into":
				return (
					law.kind === "contained" && law.from.relation === "Expect" && law.to.relation === "Read"
				)
			case "out":
				return (
					law.kind === "contained" && law.from.relation === "Read" && law.to.relation === "Allowed"
				)
		}
	}).pipe(Option.getOrUndefined)

/** A stored value as a fact's field takes it, a fold's in its host type. */
const hostValue = (kind: FieldKind, fold: Fold, v: Value): unknown =>
	kind === "fold" ? foldHost(fold, num(v)) : v

/** An op's row as a fact of its relation. */
const factOf = (shape: Shape, op: Op): Readonly<Record<string, unknown>> => {
	const stored = storedNamed(shape, op.relation)
	return Rec.fromEntries(
		Arr.map(
			stored.fields,
			(f, i) => [f.name, hostValue(f.kind, shape.fold, defined(op.row[i], f.name))] as const
		)
	)
}

/**
 * A write's facts, as its ChangeSet's call takes them (changeSetOf): each operation's rows of each relation, the puts
 * and deletes a mutable shape's alone.
 */
const factsOf = (shape: Shape, write: Write) => {
	const of = (kind: Op["kind"]) =>
		Rec.fromEntries(
			Arr.map(storedOf(shape), (s) => [
				s.name,
				Arr.map(
					Arr.filter(write, (op) => op.kind === kind && op.relation === s.name),
					(op) => factOf(shape, op)
				)
			])
		)
	return shape.mutable
		? { insert: of("insert"), put: of("put"), delete: of("delete") }
		: { insert: of("insert") }
}

/**
 * The ChangeSet that inserts rows of every stored relation of the shape, and puts and deletes them where the shape is
 * mutable, from its call's facts.
 */
const changeSetOf = (shape: Shape, built: Built) =>
	Arr.reduce([...built.relations.values()], changeSetOver.empty(built.schema), (changes, r) =>
		shape.mutable ? changes.insert(r, []).put(r, []).delete(r, []) : changes.insert(r, [])
	)

/** The values a group column, an attempt's instant and its score range over. */
const small = [1, 2] as const
const scores = [0, 1, 2, 3] as const

/**
 * Whether nothing a shape reads keeps its rule off the whole judge: every relation immutable and led by the child, and
 * the groups held by it.
 */
const maybeWhole = (shape: Omit<Shape, "mutable" | "units">): boolean =>
	!shape.join &&
	shape.negation === "none" &&
	shape.union !== "negated" &&
	shape.groups[0] === "child"

/**
 * What a case aimed at a situation draws its shape with (shapeGen): ItemMode negated somewhere, a topic among the
 * groups, Read under Cap, a second rule over Extra, a fold of the scores held by a law, a containment into the fold, or
 * Read the groups the aggregate holds no fact of, contained in Allowed, its body joining no Topic and negating no
 * ItemMode, so every relation it reads sits in the child's unit, which holds every law's occurrence at the written
 * row's child, and its served write installs, where one reading Topic or ItemMode, in the item's unit, installs only
 * where the borrows order a write of them against the children's, which the model does not restate (`apart`); `free`
 * for a plain draw.
 */
type ShapeAim = "free" | "negated" | "topic" | "under" | "extra" | "scored" | "intoFact" | "absent"

/**
 * A shape: the group columns, one to three of the attempt's (and the topic where the body joins), the fold, Read's
 * reading and second rule, the negation's place, and one or two laws of distinct kinds, `aim` forcing what an aimed
 * case needs. A shape whose rule could be unit-local is mutable, its relations open in the child's unit, so its writes
 * put and delete beside their inserts and its rule is judged whole over the children they touch (analysis/theory/
 * unit.ts wholeRule); every other shape's rule is judged by its probes, which is what the search is of. A mutable
 * shape's relations sit in units; an immutable one's, in a history, in units or in none, drawn after the rest, so a
 * mutable shape's draws are as they were, and a locality shape's in none, its case installing no served write whose
 * borrows a unit would certify (runLocality). A locality shape keys Read by group columns alone and bounds its fold
 * above any group it stores, so every group it stores keeps every law.
 */
const shapeGen =
	(options: { readonly locality: boolean; readonly aim: ShapeAim }): Gen<Shape> =>
	(s) => {
		const aim = options.aim
		const join = aim === "topic" || (aim !== "negated" && aim !== "absent" && s.draw(boolean))
		const pool: ReadonlyArray<GroupColumn> = join ? groupColumns : ["child", "item", "n"]
		const drawn = s.draw(subset(pool, { min: 1, max: 3 }))
		const wanted: ReadonlyArray<GroupColumn> =
			aim === "topic" ? ["topic"] : aim === "negated" ? ["item"] : []
		const [first, ...rest] = Arr.filter(
			groupColumns,
			(g) => Arr.contains(drawn, g) || Arr.contains(wanted, g)
		)
		const groups: Arr.NonEmptyReadonlyArray<GroupColumn> = [first ?? "child", ...rest]
		const hasItem = Arr.contains(groups, "item")
		const reading =
			aim === "under" || aim === "absent"
				? aim
				: aim === "extra"
					? s.draw(element(["matched", "under"] as const))
					: aim === "negated"
						? s.draw(element(["direct", "matched"] as const))
						: aim === "scored" || aim === "intoFact"
							? s.draw(element(["direct", "matched", "under"] as const))
							: s.draw(element(["direct", "matched", "under", "absent"] as const))
		const direct = reading === "direct"
		const drawnNegation =
			aim === "negated"
				? s.draw(element(["body", "reader"] as const))
				: aim === "absent"
					? "none"
					: s.draw(element(["none", "body", "reader"] as const))
		const negation: Negation =
			drawnNegation === "reader" && (direct || !hasItem) ? "body" : drawnNegation
		const drawnUnion =
			direct || reading === "absent"
				? "none"
				: aim === "extra"
					? s.draw(element(["plain", "negated"] as const))
					: s.draw(element(["none", "plain", "negated"] as const))
		const union: Union = drawnUnion === "negated" && !hasItem ? "plain" : drawnUnion
		const keepsFold =
			reading !== "absent" && (direct || aim === "scored" || aim === "intoFact" || s.draw(boolean))
		const heading: Arr.NonEmptyReadonlyArray<HeadColumn> = keepsFold
			? [...groups, "folded"]
			: groups
		const lawGen = (kind: LawSpec["kind"]): LawSpec => {
			switch (kind) {
				case "key": {
					const terms = s.draw(subset(heading, { min: 1, max: Math.max(1, heading.length - 1) }))
					const [t, ...ts] = options.locality ? Arr.filter(terms, (c) => c !== "folded") : terms
					return { kind: "key", terms: [t ?? groups[0], ...ts] }
				}
				case "check":
					return { kind: "check", bound: options.locality ? 9 : s.draw(int(1, 3)) }
				case "into":
					return {
						kind: "into",
						fact: keepsFold && (aim === "intoFact" || aim === "scored" || s.draw(boolean))
					}
				case "out":
					return { kind: "out" }
			}
		}
		const kinds: ReadonlyArray<LawSpec["kind"]> = keepsFold
			? ["key", "check", "into", "out"]
			: ["key", "into", "out"]
		const [k, ...ks] = s.draw(subset(kinds, { min: 1, max: 2 }))
		const forced: ReadonlyArray<LawSpec["kind"]> =
			aim === "intoFact"
				? ["into"]
				: aim === "scored"
					? [s.draw(element(["check", "into"] as const))]
					: aim === "absent"
						? ["out"]
						: []
		const [l, ...ls] = Arr.dedupe([...forced, k ?? "key", ...ks]).slice(0, 2)
		const partial = {
			groups,
			fold:
				aim === "scored" ? s.draw(element(["sum", "min", "max"] as const)) : s.draw(element(folds)),
			join,
			negation,
			reading,
			aggregate: direct ? "query" : s.draw(element(["query", "derived"] as const)),
			keepsFold,
			union,
			laws: [lawGen(l ?? "key"), ...Arr.map(ls, lawGen)]
		} satisfies Omit<Shape, "mutable" | "units">
		const mutable = maybeWhole(partial) || s.draw(boolean)
		return { ...partial, mutable, units: mutable || (!options.locality && s.draw(boolean)) }
	}

/** A row of `stored` with each value drawn: an integer from its column's range, a flag, a fold's value from 0 to 4. */
const rowGen =
	(stored: Stored): Gen<Row> =>
	(s) =>
		Arr.map(stored.fields, (f): Value => {
			switch (f.kind) {
				case "bool":
					return s.draw(boolean)
				case "fold":
					return s.draw(int(0, 4))
				case "int":
					return f.name === "score" ? s.draw(element(scores)) : s.draw(element(small))
			}
		})

/**
 * What a write's ops are drawn over: any relation the shape reads, Attempt more often; one relation alone; deletes of
 * stored rows alone; or puts of stored attempts' scores alone.
 */
type Focus =
	| { readonly kind: "any" }
	| { readonly kind: "relation"; readonly relation: StoredName }
	| { readonly kind: "deletes" }
	| { readonly kind: "scores" }

/**
 * One op of a write over `state`, as `focus` allows: a relation, and on it an insert at a key no row holds, a put at
 * any key, or a delete of a stored row (a put of a stored attempt's score, under `scores`), an immutable shape's an
 * insert alone; none where its key is one the write already writes, or one an immutable shape's relation holds.
 */
const opGen =
	(shape: Shape, state: State, used: ReadonlySet<string>, focus: Focus): Gen<Option.Option<Op>> =>
	(s) => {
		const stored = storedOf(shape)
		const relation = (() => {
			switch (focus.kind) {
				case "any":
					return s.draw(element([stored[0], ...Arr.replicate(stored[0], 3), ...stored]))
				case "relation":
					return storedNamed(shape, focus.relation)
				case "deletes": {
					const holding = Arr.filter(stored, (r) => listedRows(state, r.name).length > 0)
					return s.draw(element([holding[0] ?? stored[0], ...holding]))
				}
				case "scores":
					return stored[0]
			}
		})()
		const rows = listedRows(state, relation.name)
		const kind = !shape.mutable
			? "insert"
			: focus.kind === "deletes"
				? "delete"
				: focus.kind === "scores"
					? "put"
					: s.draw(element(["insert", "put", "delete"] as const))
		const row: Row = (() => {
			const [held, ...more] = rows
			if (held === undefined || (kind !== "delete" && focus.kind !== "scores")) {
				return s.draw(rowGen(relation))
			}
			const picked = s.draw(element([held, ...more]))
			return focus.kind === "scores"
				? [...picked.slice(0, 4), (num(picked[4]) + s.draw(int(1, 3))) % scores.length]
				: picked
		})()
		const text = `${relation.name}:${keyText(relation, row)}`
		if (used.has(text)) {
			return Option.none()
		}
		const present = state.get(relation.name)?.has(keyText(relation, row)) === true
		if (present && !shape.mutable) {
			return Option.none()
		}
		return Option.some({
			kind:
				kind === "delete"
					? present
						? "delete"
						: "insert"
					: kind === "insert" && present
						? "put"
						: kind,
			relation: relation.name,
			row
		})
	}

/**
 * The ops that keep a write's state lawful where the write's other ops left it: Allowed rows for every group Read
 * holds that Allowed does not, and, in a mutable shape, each Expect row put at the fold Read holds for its groups, or
 * deleted where Read holds none, where the shape states those laws; each at a key the write does not already write.
 */
const coherentOps = (shape: Shape, after: State, used: ReadonlySet<string>): Write => {
	const read = readOf(shape, after)
	const allowed = after.get("Allowed")
	const expect = after.get("Expect")
	const out: Array<Op> = []
	for (const law of shape.laws) {
		if (law.kind === "out" && allowed !== undefined) {
			for (const f of read) {
				const key = Arr.join(Arr.map(f.groups, String), ",")
				if (!allowed.has(key) && !used.has(`Allowed:${key}`)) {
					out.push({ kind: "insert", relation: "Allowed", row: f.groups })
				}
			}
		}
		if (law.kind === "into" && expect !== undefined && shape.mutable) {
			for (const [key, row] of expect) {
				if (used.has(`Expect:${key}`)) {
					continue
				}
				const f = Arr.findFirst(read, (x) => Arr.join(Arr.map(x.groups, String), ",") === key)
				out.push(
					Option.isSome(f)
						? {
								kind: "put",
								relation: "Expect",
								row: law.fact ? [...f.value.groups, f.value.folded] : f.value.groups
							}
						: { kind: "delete", relation: "Expect", row }
				)
			}
		}
	}
	return Arr.dedupeWith(
		out,
		(a, b) =>
			a.relation === b.relation &&
			Arr.join(Arr.map(a.row, String), ",") === Arr.join(Arr.map(b.row, String), ",")
	)
}

/**
 * One to three ops at distinct keys as `focus` allows, and, where `coherent` draws so, the ops that keep the state
 * lawful (coherentOps).
 */
const writeGen =
	(shape: Shape, state: State, focus: Focus, coherent: "drawn" | "never" | "always"): Gen<Write> =>
	(s) => {
		const count = s.draw(int(1, 3))
		const ops: Array<Op> = []
		const used = new Set<string>()
		for (let i = 0; i < count; i += 1) {
			const op = s.draw(opGen(shape, state, used, focus))
			if (Option.isSome(op)) {
				ops.push(op.value)
				used.add(
					`${op.value.relation}:${keyText(storedNamed(shape, op.value.relation), op.value.row)}`
				)
			}
		}
		const kept = coherent === "always" || (coherent === "drawn" && s.draw(boolean))
		return [...ops, ...(kept ? coherentOps(shape, appliedTo(shape, state, ops), used) : [])]
	}

/** A case: a shape and its history of writes, each drawn over the state the model says the writes before it left. */
interface AggregateCase {
	readonly shape: Shape
	readonly writes: ReadonlyArray<Write>
}

/** The state a history leaves: each write's where the model accepts it. */
const committedBy = (shape: Shape, state: State, write: Write): State => {
	const after = appliedTo(shape, state, write)
	return brokenOf(shape, after).length === 0 ? after : state
}

/**
 * The rows a history opens on, where drawn: each item's Topic row, at a topic drawn for it, and a Cap row for each value
 * of Read's first group column, at a cap drawn for it, so the aggregate's attempts join and Read reads their groups. An
 * opening's row at the same key is written in its place.
 */
const scaffoldGen =
	(shape: Shape): Gen<Write> =>
	(s) =>
		s.draw(boolean)
			? Arr.flatMap(storedOf(shape), (stored): Write => {
					switch (stored.name) {
						case "Topic":
							return Arr.map(small, (item): Op => ({
								kind: "insert",
								relation: "Topic",
								row: [item, s.draw(element(small))]
							}))
						case "Cap":
							return Arr.map(small, (value): Op => ({
								kind: "insert",
								relation: "Cap",
								row: [value, s.draw(int(1, 4))]
							}))
						case "Attempt":
						case "ItemMode":
						case "Extra":
						case "Expect":
						case "Allowed":
							return []
					}
				})
			: []

/**
 * A history over a shape, each write drawn over the state the writes before it committed: the scaffold (scaffoldGen)
 * and `opening` as one write where either holds a row, `settle` writes of any ops, kept lawful as `coherent` says,
 * and then `focused` writes of `focus`'s ops, never kept lawful.
 */
const historyGen =
	(
		shape: Shape,
		opening: Write,
		settle: { readonly min: number; readonly max: number },
		coherent: "drawn" | "always",
		focus: Focus,
		focused: number
	): Gen<ReadonlyArray<Write>> =>
	(s) => {
		const opened = new Set(
			Arr.map(opening, (op) => `${op.relation}:${keyText(storedNamed(shape, op.relation), op.row)}`)
		)
		const first = [
			...Arr.filter(
				s.draw(scaffoldGen(shape)),
				(op) => !opened.has(`${op.relation}:${keyText(storedNamed(shape, op.relation), op.row)}`)
			),
			...opening
		]
		const writes: Array<Write> = first.length === 0 ? [] : [first]
		let state = committedBy(shape, emptyState(shape), first)
		const count = s.draw(int(settle.min, settle.max))
		for (let i = 0; i < count; i += 1) {
			const write = s.draw(writeGen(shape, state, { kind: "any" }, coherent))
			writes.push(write)
			state = committedBy(shape, state, write)
		}
		for (let i = 0; i < focused; i += 1) {
			const write = s.draw(writeGen(shape, state, focus, "never"))
			writes.push(write)
			state = committedBy(shape, state, write)
		}
		return writes
	}

/** A drawn case: a free shape, and one to ten writes of any ops, each kept lawful or not as drawn. */
export const caseGen: Gen<AggregateCase> = (s) => {
	const shape = s.draw(shapeGen({ locality: false, aim: "free" }))
	return {
		shape,
		writes: s.draw(historyGen(shape, [], { min: 1, max: 10 }, "drawn", { kind: "any" }, 0))
	}
}

/**
 * A case aimed at a situation: a mutable shape drawn with what it needs, its groups within its units (`withinUnits`), so
 * it compiles and its writes put and delete, `opening` written first, two to six writes kept lawful, so its relations hold rows a law reads, and then one to three writes
 * of the ops that reach it alone.
 */
const aimedCase =
	(aim: ShapeAim, focus: Focus, opening: (shape: Shape) => Write): Gen<AggregateCase> =>
	(s) => {
		const shape = withinUnits({
			...s.draw(shapeGen({ locality: false, aim })),
			mutable: true,
			units: true
		})
		return {
			shape,
			writes: s.draw(
				historyGen(shape, opening(shape), { min: 2, max: 6 }, "always", focus, s.draw(int(1, 3)))
			)
		}
	}

/** No opening write. */
const none = (): Write => []

/**
 * The group of every column 1 stated by Extra and counted by one attempt (its item's Topic row where the body joins),
 * so Read, which reads Extra's groups the aggregate holds no fact of, holds it again once the attempt goes.
 */
const countedExtra = (shape: Shape): Write => [
	{ kind: "insert", relation: "Extra", row: Arr.map(shape.groups, () => 1) },
	{ kind: "insert", relation: "Attempt", row: [1, 1, 1, 1, 0] },
	...(shape.join ? [{ kind: "insert", relation: "Topic", row: [1, 1] } satisfies Op] : [])
]

/**
 * The situations a drawn case reaches seldom, each with the space of cases constructed to reach it. A write of ItemMode
 * alone opens on item 1 made adaptive, so the writes kept lawful after it store attempts of an item ItemMode blocks,
 * which a later write of ItemMode alone brings back; one of Attempt alone under a negated aggregate opens on a group
 * Extra states and an attempt counts (countedExtra).
 */
export const aims = {
	"a containment into the aggregate refused by a fold its write changed": aimedCase(
		"intoFact",
		{ kind: "relation", relation: "Attempt" },
		none
	),
	"a write of deletes alone refused": aimedCase("free", { kind: "deletes" }, none),
	"a put of a score alone refused": aimedCase("scored", { kind: "scores" }, none),
	"a write of ItemMode alone refused": aimedCase(
		"negated",
		{ kind: "relation", relation: "ItemMode" },
		() => [{ kind: "insert", relation: "ItemMode", row: [1, true] }]
	),
	"a write of Topic alone refused": aimedCase(
		"topic",
		{ kind: "relation", relation: "Topic" },
		none
	),
	"a write of Cap alone refused": aimedCase("under", { kind: "relation", relation: "Cap" }, none),
	"a write of Extra alone refused": aimedCase(
		"extra",
		{ kind: "relation", relation: "Extra" },
		none
	),
	"a write of Attempt alone refused through the aggregate's negation": aimedCase(
		"absent",
		{ kind: "relation", relation: "Attempt" },
		countedExtra
	)
} as const satisfies { readonly [S in Feature]?: Gen<AggregateCase> }

/**
 * edullm's minimal trigger (AGGRULE-BISECT, out/aggrule-bisect/minimal/grizzle.config.ts, 2026-11-21): Attempt(child,
 * item, n, at) keyed by all four, ItemMode(item, adaptive) keyed by the item alone, `counts` Attempt grouped by (child,
 * item, n) with its count, DirectOpen its groups whose item ItemMode does not hold adaptive, keyed by (child, item). Its
 * history: two sessions of one item tried, which DirectOpen holds both of, refused; the item made adaptive, then both
 * tried, accepted; and the item made direct again, which brings both sessions back through ItemMode alone, refused.
 * Mutable, as its put and delete of ItemMode need.
 */
const trigger: AggregateCase = {
	shape: {
		groups: ["child", "item", "n"],
		fold: "count",
		join: false,
		negation: "reader",
		reading: "matched",
		aggregate: "query",
		keepsFold: false,
		union: "none",
		mutable: true,
		units: true,
		laws: [{ kind: "key", terms: ["child", "item"] }]
	},
	writes: [
		[
			{ kind: "insert", relation: "Attempt", row: [1, 1, 1, 1, 0] },
			{ kind: "insert", relation: "Attempt", row: [1, 1, 2, 1, 0] }
		],
		[{ kind: "insert", relation: "ItemMode", row: [1, true] }],
		[
			{ kind: "insert", relation: "Attempt", row: [1, 1, 1, 1, 0] },
			{ kind: "insert", relation: "Attempt", row: [1, 1, 2, 1, 0] }
		],
		[{ kind: "put", relation: "ItemMode", row: [1, false] }],
		[{ kind: "delete", relation: "ItemMode", row: [1, true] }]
	]
}

/**
 * The trigger's cross-arm variant: ItemMode negated only in the rule of Read that reads no aggregate, Extra's sessions,
 * beside the rule that reads the counted sessions, keyed by (child, item). An untried session of an adaptive item and
 * a tried session of the item stand together; the item made direct again brings the untried one back through ItemMode
 * alone, refused.
 */
const crossArm: AggregateCase = {
	shape: { ...trigger.shape, negation: "none", union: "negated" },
	writes: [
		[
			{ kind: "insert", relation: "ItemMode", row: [1, true] },
			{ kind: "insert", relation: "Extra", row: [1, 1, 1] }
		],
		[{ kind: "insert", relation: "Attempt", row: [1, 1, 2, 1, 0] }],
		[{ kind: "delete", relation: "ItemMode", row: [1, true] }],
		[{ kind: "put", relation: "ItemMode", row: [1, false] }]
	]
}

/**
 * A count of Attempt's rows joined to Topic at the item, grouped by (child, item), read directly, mutable, each
 * relation in the unit its key leads with, under a containment of Expect's (child, item, count) into it: its rule
 * reads Topic at the item and the rest at the child, unit-local at neither, so its probes judge it (analysis/theory/
 * unit.ts wholeRule), every write of the children's borrowing Topic's unit at the item it reads, which a write of
 * Topic borrows exclusively there, and the installation certified. Two attempts of a topic's item counted and
 * expected; a delete of one, which withdraws an attempt from its group, refused; and a third attempt, which withdraws
 * the group's fact of two, refused.
 */
const probed: AggregateCase = {
	shape: {
		groups: ["child", "item"],
		fold: "count",
		join: true,
		negation: "none",
		reading: "direct",
		aggregate: "query",
		keepsFold: true,
		union: "none",
		mutable: true,
		units: true,
		laws: [{ kind: "into", fact: true }]
	},
	writes: [
		[{ kind: "insert", relation: "Topic", row: [1, 1] }],
		[
			{ kind: "insert", relation: "Attempt", row: [1, 1, 1, 1, 0] },
			{ kind: "insert", relation: "Attempt", row: [1, 1, 2, 1, 0] },
			{ kind: "insert", relation: "Expect", row: [1, 1, 2] }
		],
		[{ kind: "delete", relation: "Attempt", row: [1, 1, 2, 1, 0] }],
		[{ kind: "insert", relation: "Attempt", row: [1, 1, 3, 1, 0] }]
	]
}

/**
 * A count of Attempt's rows joined to Topic at the item, grouped by (child, item), matched under Cap at the child, closed,
 * in no declared unit, under a check that each group's count is at most 1: two attempts of one group, under a cap of
 * 2 or more, each keep the group's count at 1 alone and break the check together, so the installation refuses
 * BorrowRefused for the change member's write, one of its faults Attempt joined to another attempt of its group at
 * (child, item). The witness held the group's rows only as its present and absent readings beside Cap's row, so an
 * insert into the group met no other attempt of it, and that fault went unnamed (query.ts matched).
 */
const cappedSkew: AggregateCase = {
	shape: {
		groups: ["child", "item"],
		fold: "count",
		join: true,
		negation: "none",
		reading: "under",
		aggregate: "query",
		keepsFold: true,
		union: "none",
		mutable: false,
		units: false,
		laws: [{ kind: "check", bound: 1 }]
	},
	writes: [[{ kind: "insert", relation: "Attempt", row: [1, 1, 1, 1, 0] }]]
}

/**
 * A count of Attempt's rows grouped by (child, item, n), read directly, mutable, each relation in the unit its key
 * leads with, under a key at the item alone, a UNIQUE of Read's table (laws/model/plan.ts storedKey): an attempt of
 * item 2 moved in one write from child 2 to child 1 leaves child 2's group at zero and child 1's at one, item 2's one
 * group as before, so the write is accepted. The upkeep deletes the group it leaves at zero before it inserts the
 * group it gains (physical/ddl/rules.ts PartStatements); inserted first, the new group met the emptied one still
 * standing at the item, and the write was refused 23505 under the key's law.
 */
const movedItem: AggregateCase = {
	shape: {
		groups: ["child", "item", "n"],
		fold: "count",
		join: false,
		negation: "none",
		reading: "direct",
		aggregate: "query",
		keepsFold: true,
		union: "none",
		mutable: true,
		units: true,
		laws: [{ kind: "key", terms: ["item"] }]
	},
	writes: [
		[
			{ kind: "insert", relation: "Attempt", row: [2, 2, 1, 1, 0] },
			{ kind: "insert", relation: "Attempt", row: [1, 1, 1, 1, 0] }
		],
		[
			{ kind: "delete", relation: "Attempt", row: [2, 2, 1, 1, 0] },
			{ kind: "insert", relation: "Attempt", row: [1, 2, 1, 1, 0] }
		]
	]
}

/**
 * A count of Attempt's rows grouped by the child, read directly, mutable, each relation in the unit its key leads with,
 * under a key at the count alone, a UNIQUE of Read's table over its folded column (laws/model/plan.ts storedKey), which
 * no probe folds again, so it installs though its terms leave the child free (`installedWithinUnits`): child 1 holds
 * one attempt and child 2 two, then one write gives child 1 a second and takes child 2's second, each child's count
 * the other's, so the write is accepted. The upkeep removes each group whose count a write changes and inserts it at
 * its new count, its rows the part's removals took (physical/ddl/rules.ts PartStatements); moved in place by one
 * UPDATE, child 1's count rose to 2 while child 2's row still stood at 2, and the write was refused 23505 under the
 * key's law.
 */
const swappedCounts: AggregateCase = {
	shape: {
		groups: ["child"],
		fold: "count",
		join: false,
		negation: "none",
		reading: "direct",
		aggregate: "query",
		keepsFold: true,
		union: "none",
		mutable: true,
		units: true,
		laws: [{ kind: "key", terms: ["folded"] }]
	},
	writes: [
		[
			{ kind: "insert", relation: "Attempt", row: [1, 1, 1, 1, 0] },
			{ kind: "insert", relation: "Attempt", row: [2, 1, 1, 1, 0] },
			{ kind: "insert", relation: "Attempt", row: [2, 1, 2, 1, 0] }
		],
		[
			{ kind: "insert", relation: "Attempt", row: [1, 1, 2, 1, 0] },
			{ kind: "delete", relation: "Attempt", row: [2, 1, 2, 1, 0] }
		]
	]
}

/**
 * The kept cases, replayed by value (gen.ts recorded): the trigger, its cross-arm variant, a shape its probes judge,
 * whose writes withdraw a group's fact, a capped count whose two attempts of one group break its check together, a
 * count under a key at the item whose write moves an item's attempt from one child to another, and a count under a key
 * at the count whose write swaps two children's counts.
 */
export const keptCases: Arr.NonEmptyReadonlyArray<AggregateCase> = [
	trigger,
	crossArm,
	probed,
	cappedSkew,
	movedItem,
	swappedCounts
]

export type Feature =
	| typeof refusedAcrossUnits
	| typeof refusedUnheld
	| typeof refusedWriteSkew
	| "accepted"
	| "refused by a key"
	| "refused by a check"
	| "refused by a containment into the aggregate"
	| "refused by a containment out of the aggregate"
	| "a containment into the aggregate refused by a fold its write changed"
	| "a write of deletes alone refused"
	| "a put of a score alone refused"
	| "a write of ItemMode alone refused"
	| "a write of Topic alone refused"
	| "a write of Cap alone refused"
	| "a write of Extra alone refused"
	| "a write of Attempt alone refused through the aggregate's negation"

const refusedFeature = {
	key: "refused by a key",
	check: "refused by a check",
	into: "refused by a containment into the aggregate",
	out: "refused by a containment out of the aggregate"
} as const satisfies Record<LawSpec["kind"], Feature>

/** What else a refused write reached: the situations a write of one kind of op, or of one relation, alone reaches. */
const refusedSituations = (
	shape: Shape,
	before: State,
	after: State,
	write: Write,
	broken: ReadonlyArray<number>
): ReadonlyArray<Feature> => {
	const only = (relation: StoredName) => Arr.every(write, (op) => op.relation === relation)
	const into = Arr.some(broken, (i) => shape.laws[i]?.kind === "into")
	const beforeFolds = new Map(
		Arr.map(
			readOf(shape, before),
			(f) => [Arr.join(Arr.map(f.groups, String), ","), f.folded] as const
		)
	)
	const changed =
		into &&
		Arr.some(aggregateOf(shape, after), (f) => {
			const was = beforeFolds.get(Arr.join(Arr.map(f.groups, String), ","))
			return was !== undefined && was !== f.folded
		})
	const scored =
		only("Attempt") &&
		Arr.every(write, (op) => {
			const stored = before.get("Attempt")?.get(keyText(storedNamed(shape, "Attempt"), op.row))
			return op.kind === "put" && stored !== undefined && stored[4] !== op.row[4]
		})
	return [
		...(changed
			? ["a containment into the aggregate refused by a fold its write changed" as const]
			: []),
		...(Arr.every(write, (op) => op.kind === "delete")
			? ["a write of deletes alone refused" as const]
			: []),
		...(scored ? ["a put of a score alone refused" as const] : []),
		...(only("ItemMode") ? ["a write of ItemMode alone refused" as const] : []),
		...(only("Topic") ? ["a write of Topic alone refused" as const] : []),
		...(only("Cap") ? ["a write of Cap alone refused" as const] : []),
		...(only("Extra") ? ["a write of Extra alone refused" as const] : []),
		...(only("Attempt") && shape.reading === "absent"
			? ["a write of Attempt alone refused through the aggregate's negation" as const]
			: [])
	]
}

class Disagreed extends Data.TaggedError("Disagreed")<{ readonly message: string }> {}

/** The name every case declares its schema under. */
const declaredName = "RuleAggregate"

/** The unit fields a shape's aggregate body matches: Attempt's child, and Topic's item where the body joins Topic. */
const unitsOf = (shape: Shape): ReadonlyArray<GroupColumn> =>
	shape.join ? ["child", "item"] : ["child"]

/**
 * Why a shape's laws read its aggregate across its units, where its relations sit in units, each in the unit its key
 * leads with (support/open.ts opened, leadingUnits), open or closed: its groups leave a unit field free, Attempt's child
 * first, else Topic's item where the body joins Topic, the remedy to group within the unit; or its groups hold every
 * unit and a key's terms leave one free, the remedy to bind it in the law; none where every law binds every unit the
 * body matches, where the relations sit in no declared unit (`unheldOf`), or where no law reads the aggregate, its one
 * key holding the key Read's definition proves no law (`isLaw`). A law over such an aggregate is refused when its schema compiles
 * (analysis/theory/query.ts refuseAggregatesAcrossUnits): a probe at its binding would fold again every row of every
 * group there across the units.
 */
interface AcrossUnits {
	readonly free: GroupColumn
	readonly remedy: UnitRemedy["kind"]
}

const acrossUnitsOf = (shape: Shape): Option.Option<AcrossUnits> => {
	if (!shape.units || !Arr.some(shape.laws, (law) => isLaw(shape, law))) {
		return Option.none()
	}
	const units = unitsOf(shape)
	const crossing = Arr.findFirst(units, (u) => !Arr.contains(shape.groups, u))
	if (Option.isSome(crossing)) {
		return Option.some({ free: crossing.value, remedy: "groupWithinUnit" })
	}
	return Arr.findFirst(
		Arr.flatMap(shape.laws, (law) => (law.kind === "key" ? [law.terms] : [])),
		(terms) => Arr.some(units, (u) => !Arr.contains(terms, u))
	).pipe(
		Option.flatMap((terms) => Arr.findFirst(units, (u) => !Arr.contains(terms, u))),
		Option.map((free): AcrossUnits => ({ free, remedy: "bindUnit" }))
	)
}

/**
 * `shape` read within its units: its groups with the child, and the item where its body joins Topic, added, and each
 * key's terms with them, in the heading's order.
 */
const withinUnits = (shape: Shape): Shape => {
	const held = unitsOf(shape)
	const [first, ...rest] = Arr.filter(
		groupColumns,
		(g) => Arr.contains(shape.groups, g) || Arr.contains(held, g)
	)
	return {
		...shape,
		groups: [first ?? "child", ...rest],
		laws: Arr.map(shape.laws, (law): LawSpec => {
			if (law.kind !== "key") {
				return law
			}
			const [t, ...ts] = Arr.filter(
				[...groupColumns, "folded"] as const,
				(c) => Arr.contains(law.terms, c) || Arr.contains<HeadColumn>(held, c)
			)
			return { kind: "key", terms: [t ?? "child", ...ts] }
		})
	}
}

/** What a case notes where its shape's laws read its aggregate across its units (`acrossUnitsOf`). */
export const refusedAcrossUnits =
	"refused when its schema compiles: its laws read its groups across its units" as const

/**
 * `shape`'s schema installed by `install`, its laws judged within its units; or none, its refusal asserted, UnsupportedLawFamily naming the remedy (`acrossUnitsOf`). A shape
 * whose groups range its units is refused. One whose key's terms leave a unit free is refused where its probe would fold
 * the aggregate again at the key, and installs where no probe folds it: Read stored, its key its table's own UNIQUE, or
 * the aggregate Read matches stored, which a probe reads by its table's index at the key. Which is stored is the
 * storage's decision (analysis/derived/storage.ts), which the model does not restate: such a shape installed, no
 * statement of the judge's rules reads Attempt, the aggregate's body, so none folds it again; and an installed shape is
 * held by the property's own oracle, a history's verdicts or the touched group's work beside more groups.
 */
const installedWithinUnits = (
	shape: Shape,
	install: (declared: Built) => ReturnType<typeof installMigrated>
) =>
	Effect.gen(function* () {
		const declared = builtOf(shape, declaredName)
		const installing = install(declared)
		const across = acrossUnitsOf(shape)
		if (Option.isNone(across)) {
			const installed = yield* installing
			return Option.some(installed)
		}
		const outcome = yield* Effect.result(installing)
		if (Result.isSuccess(outcome)) {
			assert.equal(
				across.value.remedy,
				"bindUnit",
				`${Formatter.format(shape)}: its groups leave ${across.value.free} free, so it is refused naming the remedy ${across.value.remedy}`
			)
			const installed = outcome.success
			const attempts = namesOf(installed).table(
				defined(builtOf(shape, installed.schema).relations.get("Attempt"), "Attempt")
			)
			assert.ok(
				!Arr.some(
					judgedStatementsOf(installed.installation),
					(s) => s.stored.has(attempts) || Option.exists(s.guard, (g) => g.stored.has(attempts))
				),
				`${Formatter.format(shape)}: its laws leave ${across.value.free} free and it installs, so no probe folds the aggregate again: no rule's statement nor its guard reads Attempt, its body's`
			)
			return Option.some(installed)
		}
		const refusal = outcome.failure
		const why = `${Formatter.format(shape)}: refused when its schema compiles, its laws leaving ${across.value.free} free, naming the remedy ${across.value.remedy}`
		assertVariant(refusal, "_tag", "CompileError", why)
		const { reason } = refusal
		assertVariant(reason, "_tag", "UnsupportedLawFamily", why)
		assertVariant(reason.capability, "kind", "aggregateAcrossUnits", why)
		assertThat(
			reason.capability,
			fieldsAre<typeof reason.capability>({
				unit: fieldsAre<(typeof reason.capability)["unit"]>({ fields: [across.value.free] }),
				remedy: fieldsAre({ kind: across.value.remedy })
			}),
			why
		)
		return Option.none()
	})

/**
 * Why a shape's served write is refused when its installation is certified (core/errors.ts BorrowRefused): its
 * relations sit in no declared unit and some law reads them (`isLaw`), so an occurrence of a law's witness another
 * call can make true unseen is held by no borrow (analysis/isolation/borrows.ts lawFaults). Where the shape's laws
 * read its aggregate within the units it would declare (acrossUnitsOf, its relations in units), the refusal's remedy
 * names those units, at the shape's unit fields (`unitsOf`): a law's fault whose occurrence the law's witness joins to
 * the written row at each of them, which units at those fields would hold, another attempt of a written attempt's
 * group where Read reads the aggregate's facts, Expect's or Allowed's row of a group, or Extra's, where Read is the
 * groups it holds no fact of. The refusal's other faults are the borrows' own (lawFaults' witnesses), which the model
 * does not restate.
 */
interface Unheld {
	readonly remedy: Option.Option<Arr.NonEmptyReadonlyArray<GroupColumn>>
}

const unheldOf = (shape: Shape): Option.Option<Unheld> =>
	shape.units || !Arr.some(shape.laws, (law) => isLaw(shape, law))
		? Option.none()
		: Option.some({
				remedy: Option.isNone(acrossUnitsOf({ ...shape, units: true }))
					? Option.some(shape.join ? ["child", "item"] : ["child"])
					: Option.none()
			})

/** What a case notes where its shape's served write is refused when its installation is certified (`unheldOf`). */
export const refusedUnheld =
	"refused when its served write is certified: its laws read relations in no declared unit" as const

/** What a case notes where a declared shape's served write is refused when its installation is certified (`apart`). */
export const refusedWriteSkew = "a declared shape refused for a cross-unit write skew" as const

/**
 * The fields of the units an occurrence of `relation` sits in, in a shape that declares units, each unit over its
 * relations' key's first (leadingUnits): a stored relation's one; a derived relation's (the aggregate, Read, Extra's
 * rule, by its name or the name the engine gives an inline one), every stored relation's of the shape, any of which
 * may make its facts.
 */
const occurrenceUnits = (shape: Shape, relation: string): Arr.NonEmptyReadonlyArray<string> => {
	const stored = storedOf(shape)
	return Option.match(
		Arr.findFirst(stored, (r) => r.name === relation),
		{
			onSome: (r) => [r.fields[0].name],
			onNone: () => Arr.dedupe(Arr.map(stored, (r) => r.fields[0].name))
		}
	)
}

/**
 * The one rule a refusal at certification is accepted by (core/errors.ts BorrowRefused), a declared shape's and an
 * undeclared one's alike: each fault is a law's whose occurrence is apart from the written row, in no unit the shape
 * declares, or in a unit (`occurrenceUnits`) whose field the law's witness joins to none of the written row's fields.
 * So another call writes a row the occurrence is made of under a unit the write never borrows, a write skew no borrow
 * orders, and the borrows are right to refuse it: a law over Read matching the aggregate under Cap at the child, its
 * body joining Topic at the item, written at Cap or at Topic, reads the other at no field of the written row; and a
 * key at the item over Read, beside Extra's rule negating ItemMode, written at ItemMode, reads the aggregate's facts at
 * the item, which attempts of every child make. Which occurrences the borrows hold (analysis/isolation/borrows.ts
 * lawFaults) the model does not restate, only that each one refused is apart: sound, not complete, as a history's
 * refusal names only laws the model finds broken, and a derived occurrence's units are all the shape's, whichever of
 * its relations make its facts.
 */
const apart = (shape: Shape, fault: BorrowFault): boolean =>
	fault.kind === "law" &&
	(!shape.units ||
		Arr.some(
			occurrenceUnits(shape, fault.occurrence),
			(u) => !Arr.some(fault.joined, (j) => j.occurrence === u)
		))

/**
 * `shape`'s schema installed with its served write by `install`, as installedWithinUnits installs it; or a refusal,
 * asserted: UnsupportedLawFamily where its laws read its aggregate across its units (`acrossUnitsOf`); BorrowRefused
 * where its relations sit in no declared unit (`unheldOf`), the remedy among its faults where the units it would
 * declare hold its laws; or BorrowRefused of a declared shape. Either refusal is the change member's, every fault
 * apart from the written row (`apart`).
 */
const certifiedWithinUnits = (
	shape: Shape,
	install: (declared: Built) => ReturnType<typeof installMigrated>
) =>
	Effect.gen(function* () {
		const outcome = yield* Effect.result(install(builtOf(shape, declaredName)))
		const unheld = unheldOf(shape)
		if (
			Option.isNone(unheld) &&
			!(
				Result.isFailure(outcome) &&
				outcome.failure._tag === "CompileError" &&
				outcome.failure.reason._tag === "BorrowRefused"
			)
		) {
			const installed = yield* installedWithinUnits(shape, () => Effect.fromResult(outcome))
			return Option.match(installed, {
				onNone: () => Result.fail(refusedAcrossUnits),
				onSome: (done) => Result.succeed(done)
			})
		}
		const why = `${Formatter.format(shape)}: ${Option.isSome(unheld) ? "its relations in no declared unit, " : ""}its served write refused when its installation is certified`
		const refusal = yield* outcome.pipe(Effect.fromResult, failureOf)
		assertVariant(refusal, "_tag", "CompileError", why)
		const { reason } = refusal
		assertVariant(reason, "_tag", "BorrowRefused", why)
		const faults = Arr.flatMap(reason.refused, (m) => {
			assert.deepEqual<MemberName>(m.member.member, { kind: "workload", name: "write" }, why)
			return m.faults
		})
		for (const fault of faults) {
			assert.ok(
				apart(shape, fault),
				`${why}, each fault apart from the written row: ${Formatter.format(fault)}`
			)
		}
		if (Option.isNone(unheld)) {
			return Result.fail(refusedWriteSkew)
		}
		if (Option.isSome(unheld.value.remedy)) {
			const fields = unheld.value.remedy.value
			assert.ok(
				Arr.some(
					faults,
					(f) =>
						f.kind === "law" &&
						Arr.every(fields, (u) => Arr.some(f.joined, (j) => j.field === u && j.occurrence === u))
				),
				`${why}, its remedy units at (${Arr.join(fields, ", ")}), a law's occurrence joined to the written row at each: ${Formatter.format(faults)}`
			)
		}
		return Result.fail(refusedUnheld)
	})

/** The rows each stored relation of the shape holds, as their columns' texts, by key text: what a direct reader reads back. */
const storedRows = (shape: Shape, installed: Installed, session: RawSession, built: Built) =>
	Effect.forEach(storedOf(shape), (stored) =>
		Effect.gen(function* () {
			const names = namesOf(installed)
			const value = defined(built.relations.get(stored.name), stored.name)
			const columns = Arr.map(stored.fields, (f) => `${names.column(value, f.name)}::text`)
			const rows = yield* session.values(
				`SELECT ${Arr.join(columns, ", ")} FROM ${names.table(value)}`,
				[]
			)
			return [
				stored.name,
				Arr.sort(
					Arr.map(rows, (r) => Arr.join(Arr.map(r, String), ",")),
					Order.String
				)
			] as const
		})
	)

/** The model's rows of each stored relation, as storedRows reads them. */
const modelRows = (shape: Shape, state: State) =>
	Arr.map(
		storedOf(shape),
		(stored) =>
			[
				stored.name,
				Arr.sort(
					Arr.map(listedRows(state, stored.name), (r) => Arr.join(Arr.map(r, String), ",")),
					Order.String
				)
			] as const
	)

/**
 * One case: a shape whose laws read its groups across its units refused when its schema compiles, and one whose laws
 * read relations in no declared unit refused when its served write is certified (`certifiedWithinUnits`); any other
 * installed through its first migration, then each write applied through grizzle's served write as the full world's
 * login. A write is accepted exactly when the state it leaves keeps every law in the model, the
 * stored state then the model's; and refused `invariant-rejected` naming only laws the model finds broken, its witness
 * unreported, the stored state as before. After the history, every stored relation holds the model's rows.
 */
export const runHistory = (c: AggregateCase, note: Case<Feature>["note"]) =>
	Effect.gen(function* () {
		const shape = c.shape
		const installed = yield* certifiedWithinUnits(shape, (declared) =>
			installFullWorld(declared.schema, { write: changeSetOf(shape, declared) }, [], {
				ambient: ordinarySession,
				label: "rule_aggregate"
			})
		)
		if (Result.isFailure(installed)) {
			note(installed.failure)
			return
		}
		const done = installed.success
		const built = builtOf(shape, done.schema)
		const world = fullWorld(built.schema, { write: changeSetOf(shape, built) }, [])
		const state = yield* withServedDb(done, world.server.roles.app, {}, ({ serve }) =>
			Effect.gen(function* () {
				const calls = yield* serve({ write: changeSetOf(shape, built) })
				const apply = writeOnce(member(calls, "write"))
				let state = emptyState(shape)
				for (const [i, write] of c.writes.entries()) {
					const after = appliedTo(shape, state, write)
					const broken = brokenOf(shape, after)
					const outcome = yield* writeAnswerOf(apply({ params: {}, facts: factsOf(shape, write) }))
					const where = `write ${i} ${Formatter.format(write)} of ${Formatter.format(c)}`
					if (outcome._tag === "accepted" || outcome._tag === "unchanged") {
						if (broken.length > 0) {
							return yield* new Disagreed({
								message: `accepted a state breaking ${Formatter.format(Arr.map(broken, (b) => shape.laws[b]))}: ${where}`
							})
						}
						note("accepted")
						state = after
						continue
					}
					const named =
						outcome._tag === "refused"
							? Arr.map(refusedLaws(outcome.refused), (law) => lawIndexOf(shape, law))
							: []
					const broke = (n: number | undefined): n is number =>
						n !== undefined && broken.includes(n)
					if (
						outcome._tag !== "refused" ||
						outcome.witness.kind !== "unreported" ||
						!(outcome.refused.kind === "some"
							? Arr.some(named, broke)
							: Arr.isReadonlyArrayNonEmpty(named) && Arr.every(named, broke))
					) {
						return yield* new Disagreed({
							message: `answered ${Formatter.format(outcome)} where the state breaks ${Formatter.format(Arr.map(broken, (b) => shape.laws[b])) || "nothing"}: ${where}`
						})
					}
					for (const n of Arr.filter(named, broke)) {
						note(refusedFeature[defined(shape.laws[n], "a named law").kind])
					}
					for (const feature of refusedSituations(shape, state, after, write, broken)) {
						note(feature)
					}
				}
				return state
			})
		)
		const substrate = yield* Substrate
		const session = yield* substrate.session({ ...ownerSession(), label: "rule aggregate" })
		const stored = yield* storedRows(shape, done, session, built)
		assert.deepEqual(
			stored,
			modelRows(shape, state),
			`every stored relation holds the model's rows after ${Formatter.format(c)}`
		)
	})

/**
 * A locality case: a shape, the untouched groups stored when first measured, and the groups stored beside them before
 * the second measurement.
 */
interface LocalityCase {
	readonly shape: Shape
	readonly before: number
	readonly more: number
}

export const localityGen: Gen<LocalityCase> = (s) => ({
	shape: s.draw(shapeGen({ locality: true, aim: "free" })),
	before: s.draw(int(200, 400)),
	more: s.draw(int(600, 900))
})

/**
 * The kept locality cases (gen.ts recorded): a count grouped by n and the topic Topic joins in, read directly under a
 * check, beside 200 groups and then 800, where PostgreSQL ordered the fold's join of Attempt and Topic one way at the
 * first count and the other at the second (14 rows, then 15: LOCALITY's and AGGRULE's runs at 95abc7176 with the
 * probes picked through their readers), while its body was read as written; and a count grouped by item over the
 * attempts whose item is not adaptive, read by both arms of a plain union, closed, under a key at the item over Read's
 * item and fold, beside 200 groups and then 800: DECIDE4's compute-once case (rule-aggregate.test.ts), whose key at
 * the item alone, Read's whole heading, is no law since 4b248d7e8b. Both are closed, in no unit, as every closed
 * locality shape is (shapeGen).
 */
export const keptLocality: Arr.NonEmptyReadonlyArray<LocalityCase> = [
	{
		shape: {
			groups: ["n", "topic"],
			fold: "count",
			join: true,
			negation: "none",
			reading: "direct",
			aggregate: "query",
			keepsFold: true,
			union: "none",
			laws: [{ kind: "check", bound: 9 }],
			mutable: false,
			units: false
		},
		before: 200,
		more: 600
	},
	{
		shape: {
			groups: ["item"],
			fold: "count",
			join: false,
			negation: "body",
			reading: "matched",
			aggregate: "query",
			keepsFold: true,
			union: "plain",
			laws: [{ kind: "key", terms: ["item"] }],
			mutable: false,
			units: false
		},
		before: 200,
		more: 600
	}
]

/** A cap no group reaches. */
const unreached = 1000

/**
 * The statements that store untouched groups `from` to `to`, each an attempt of its own whose every column is
 * 100 + its number, so it is a group of its own under any grouping, with its item's Topic row, its item's ItemMode row
 * (not adaptive), its Cap row and its Allowed row where the shape reads them.
 */
const untouchedSql = (
	shape: Shape,
	installed: Installed,
	built: Built,
	from: number,
	to: number
): ReadonlyArray<string> => {
	const names = namesOf(installed)
	const series = `FROM generate_series(${from}, ${to}) AS g(i)`
	const insert = (name: StoredName, values: (field: string) => string) => {
		const value = built.relations.get(name)
		const stored = Arr.findFirst(storedOf(shape), (s) => s.name === name)
		if (value === undefined || Option.isNone(stored)) {
			return []
		}
		const fields = stored.value.fields
		return [
			`INSERT INTO ${names.table(value)} (${Arr.join(
				Arr.map(fields, (f) => names.column(value, f.name)),
				", "
			)}) SELECT ${Arr.join(
				Arr.map(fields, (f) => values(f.name)),
				", "
			)} ${series}`
		]
	}
	return [
		...insert("Attempt", (f) => (f === "at" ? "1" : f === "score" ? "0" : "100 + i")),
		...insert("Topic", () => "100 + i"),
		...insert("ItemMode", (f) => (f === "adaptive" ? "false" : "100 + i")),
		...insert("Cap", (f) => (f === "cap" ? `${unreached}` : "100 + i")),
		...insert("Allowed", () => "100 + i")
	]
}

/**
 * The touched group's rows: its first attempt, its item's Topic, ItemMode and Cap rows, its Allowed row where read,
 * and, where the shape contains Expect into Read, Expect's rows at Read's facts over them (at the fold where the
 * containment states it), lawful, so the containment's probe of the touched group negates Read at a row of Expect's
 * and PostgreSQL reads Read there, where with no Expect row it reads nothing past the empty join.
 */
const touchedBase = (shape: Shape): Write => {
	const rows = Arr.flatMap(storedOf(shape), (s): Write => {
		switch (s.name) {
			case "Attempt":
				return [{ kind: "insert", relation: "Attempt", row: [1, 1, 1, 1, 0] }]
			case "Topic":
				return [{ kind: "insert", relation: "Topic", row: [1, 1] }]
			case "ItemMode":
				return [{ kind: "insert", relation: "ItemMode", row: [1, false] }]
			case "Cap":
				return [{ kind: "insert", relation: "Cap", row: [1, unreached] }]
			case "Allowed":
				return [{ kind: "insert", relation: "Allowed", row: Arr.map(shape.groups, () => 1) }]
			case "Extra":
			case "Expect":
				return []
		}
	})
	const expected = Option.match(
		Arr.findFirst(shape.laws, (l) => l.kind === "into"),
		{
			onNone: (): Write => [],
			onSome: (law) =>
				Arr.map(readOf(shape, appliedTo(shape, emptyState(shape), rows)), (f): Op => ({
					kind: "insert",
					relation: "Expect",
					row: law.fact ? [...f.groups, f.folded] : f.groups
				}))
		}
	)
	return [...rows, ...expected]
}

/** An op's INSERT, by direct SQL as the owner. */
const insertSql = (shape: Shape, installed: Installed, built: Built, op: Op): string => {
	const names = namesOf(installed)
	const value = defined(built.relations.get(op.relation), op.relation)
	const stored = storedNamed(shape, op.relation)
	return `INSERT INTO ${names.table(value)} (${Arr.join(
		Arr.map(stored.fields, (f) => names.column(value, f.name)),
		", "
	)}) VALUES (${Arr.join(Arr.map(op.row, String), ", ")})`
}

/** The touch: a second attempt of the touched group, which changes its fold, the group's fact lost and another gained. */
const touch: Op = { kind: "insert", relation: "Attempt", row: [1, 1, 1, 2, 0] }

/**
 * The work of each statement the judge runs over the touch, explained on `session` while the deltas hold the touch's
 * rows, before the judge reads them, in a transaction rolled back (test/support/judge.ts judgeRun), each under its
 * routine's own advice: each statement of the judge, a stored relation's upkeep's or a rule's, over a delta holding a row,
 * Attempt's side of news, which the touch writes, or one an upkeep's write filled, a stored aggregate's, in the judge's
 * order, each upkeep's DELETE and INSERT run as phase A runs them, before the rules over what they wrote; each with its
 * work (explain.ts readWork).
 */
const touchedWork = (shape: Shape, installed: Installed, built: Built, session: RawSession) =>
	Effect.gen(function* () {
		yield* session.begin
		const work = yield* Effect.onError(
			Effect.gen(function* () {
				yield* session.query(insertSql(shape, installed, built, touch), [])
				const plans = yield* judgeRun(
					(sql, params) => session.values(sql, params),
					installed.installation,
					judgeStatementsOf(installed.installation)
				)
				return Arr.map(plans, (p) => ({
					rows: readWork(p.plan)
				}))
			}),
			() => Effect.ignore(session.rollback)
		)
		yield* session.rollback
		return work
	})

/**
 * The untouched groups every locality case stores beside the ones it draws, so a read of a table whole, or of every
 * group's rows, reads theirs beside the touched group's, where a read at the touched keys reads its own alone.
 *
 * @limitKind derived
 * @owner the locality property (rule-aggregate.test.ts)
 * @unit groups
 * @scope the background each locality case measures beside
 * @evidence at 2,048 rows each table is a dozen pages (~/.cache/grizzle/DECLSTATS-work/unitscale/unitscale3.log,
 *   2026-11-23), the touched group's rows a fraction of one, so a read past them is plain in its counts
 */
const backgroundGroups = 2048

/**
 * What a locality case notes where none of its laws is a law (`isLaw`) and Read is live: installed, its judge holding no
 * statement.
 */
const unjudged =
	"installed and judged by nothing: its one key holds the key Read's definition proves, so it is no law"

/**
 * What a locality case reaches: its touched group's work measured, its schema refused (`refusedAcrossUnits`), or
 * nothing to judge (`unjudged`).
 */
export type LocalityFeature = "measured" | typeof refusedAcrossUnits | typeof unjudged

/**
 * One locality case: a shape whose laws read its groups across its units refused when its schema compiles
 * (`installedWithinUnits`); any other
 * installed, the touched group's first attempt stored beside `before` untouched groups and
 * a background of more (`backgroundGroups`), and the touch's work measured; `more` untouched groups stored beside them,
 * and the touch's work measured again, each judged statement under its routine's own advice. Each one's work is the same
 * both times: a stored relation's upkeep at the touched group's unit, and a probe of the groups a
 * write touched, read those groups alone, however many groups stand beside them, each in a learner's unit of its own.
 * A shape none of whose laws is a law (`isLaw`) tests no rule: its judge holds a stored Read's upkeep alone, measured as
 * any, or, Read live, no statement.
 */
export const runLocality = (d: LocalityCase, note: Case<LocalityFeature>["note"]) =>
	Effect.gen(function* () {
		const shape = d.shape
		const installed = yield* installedWithinUnits(shape, (declared) =>
			installMigrated(declared.schema, {
				ambient: ordinarySession,
				compile: fixtureInstallation,
				extensions: [],
				label: "rule_aggregate_locality"
			})
		)
		if (Option.isNone(installed)) {
			note(refusedAcrossUnits)
			return
		}
		const done = installed.value
		if (!Arr.some(shape.laws, (law) => isLaw(shape, law))) {
			assert.deepEqual(
				judgedStatementsOf(done.installation),
				[],
				`${Formatter.format(d)}: its one key holds the key Read's definition proves, no law, so the judge tests no rule`
			)
			if (Arr.isReadonlyArrayEmpty(judgeStatementsOf(done.installation))) {
				note(unjudged)
				return
			}
		}
		const built = builtOf(shape, done.schema)
		const substrate = yield* Substrate
		const session = yield* substrate.session({
			...ownerSession(),
			label: "rule aggregate locality"
		})
		const past = d.before + d.more
		yield* committedJudged(session, [
			...Arr.map(touchedBase(shape), (op) => insertSql(shape, done, built, op)),
			...untouchedSql(shape, done, built, 0, d.before - 1),
			...untouchedSql(shape, done, built, past, past + backgroundGroups - 1)
		])
		const few = yield* touchedWork(shape, done, built, session)
		yield* committedJudged(
			session,
			untouchedSql(shape, done, built, d.before, d.before + d.more - 1)
		)
		const many = yield* touchedWork(shape, done, built, session)
		assert.ok(
			Arr.some(few, (w) => w.rows > 0),
			`${Formatter.format(d)}: some judged statement reads the touched group`
		)
		assert.deepEqual(
			many,
			few,
			`${Formatter.format(d)}: each judged statement does the same work beside ${d.before + backgroundGroups} untouched groups and beside ${d.before + d.more + backgroundGroups}`
		)
		note("measured")
	})
