/** What the properties of union-cells.test.ts read: its spaces, models and helpers. */

import { assert, nonEmpty } from "@bjornpagen/testing/assert"
import {
	array,
	boolean,
	constant,
	element,
	type Gen,
	int,
	map,
	oneOf,
	shuffled,
	weighted
} from "@bjornpagen/testing/gen"
import { type Equivalence, set } from "@bjornpagen/testing/oracle"
import { Array as Arr, Effect, Formatter, Hash, Option, Order, Record as Rec } from "effect"
import type { OnceCalls } from "#adapter/db/handles.ts"
import { isRecord } from "#compiler/core/record.ts"
import { decodeKey, encodeKey } from "#compiler/live/codec.ts"
import { formOf, keyOf } from "#compiler/live/key.ts"
import { type MemberWire, slotSchemas, witnessSchema } from "#compiler/live/shape.ts"
import { scalarSchema } from "#compiler/live/wire.ts"
import { closedId, bool, float8, int4, int8, numeric } from "#compiler/public/fields.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { queryOver, type QueryValue, varsOver } from "#compiler/query/build/query.ts"
import type { FinishedValue, RuleValue } from "#compiler/query/build/rule.ts"
import { readOnce } from "#test/support/calls.ts"
import { schemaAdmits } from "#test/support/openapi/validator.ts"
import { fixtureTemplate } from "#test/support/pg/reads/support.ts"

/**
 * Union cells on PostgreSQL 19: a union's rows decode to exactly the records its arms decode to, each read alone.
 *
 * Property: for a drawn union of plain arms over one relation, in one heading group or two (told apart by a tag
 * literal), every arm delivering each key of its heading as a head literal or as the relation's field, the records its
 * member's execute delivers for the union are the set union of the records it delivers for each arm run as a query of
 * its own: the union holds each record once, however many arms deliver it, and each arm alone holds each of its records
 * once, so a delivery that repeats a record fails. The oracle is that decoding: an arm alone is one heading group of
 * one arm, whose cells no other arm shares, so it reads each literal as itself and each field by its type; the union
 * must read every cell as the arm that wrote it would. Records compare by their keys, and each value by its host kind
 * and value (an int4 has no -0: the literal -0 is PostgreSQL's 0, and equal to it).
 *
 * A column's cells are drawn from one dictionary per kind (int4, int8,
 * bool, a refined text, a closed handle), shared by literals and facts, so a field's cell spells some arm's literal or
 * none: the extremes, 0 and -0, "t" and "true", "1.00" and "-0" as texts, a precomposed é and a letter with a
 * combining mark. Arms are drawn in any order, so two literal arms of a column meet before a field arm, after it and
 * between, and two heading groups meet.
 *
 * Two planted shapes, drawn one case in ten: a head literal 1 against a numeric field and against a float field in one
 * heading group. The checker gives a group's column one type in every arm, and a bare head literal takes the type the
 * group's field arm delivers its column at when it is a value of it (check/checker.ts #positionedTypes): 1 is a float,
 * so against the float field the union decodes to the records its arms decode to alone, the literal's cell read as a
 * float beside the field's -0 and 1.5; a JavaScript number is never a numeric, so against the numeric field the literal
 * keeps its integer type and the union is refused where its workload member is compiled (MalformedDescription), before
 * any SQL: a numeric "1.00" never meets a literal's cell. Every union and arm is a member of the login's workload,
 * served for its case.
 *
 * Property: the union's records are keyed on its member's wire. Each record's key under its wire's key fields
 * (live/key.ts keyOf, no value of a field its heading group lacks) encodes (live/codec.ts encodeKey) to JSON the wire's
 * key schema admits (live/shape.ts slotSchemas over live/wire.ts scalarSchema), which decodes (decodeKey) back to that
 * key, form for form (formOf). The oracle is the in-process key itself and the schema, judged by the validator the CLI
 * generator pins (test/support/openapi/validator.ts). A union of two heading groups delivers each group by a statement
 * of its own; its key is the fields of the completed order its root delivers in (program/served.ts templateKey), and a
 * key column one group lacks is spelled null on the wire for that group's rows.
 */
const handles = ["A", "B", "C"] as const

type Handle = (typeof handles)[number]

const Kind = closed.ordered("Kind", handles)

const Text = str.regex("^.{0,4}$", "su")

export const Cell = relation(
	"Cell",
	{
		id: int4,
		n: int4,
		b: int8,
		t: bool,
		s: Text,
		h: closedId(Kind),
		x: numeric(10, 2),
		f: float8
	},
	["id"]
)

export const Cells = schema("Cells", [Kind, Cell], [])

/** The kinds a head literal can be, each with the field of Cell that holds it. */
const kinds = ["int4", "int8", "bool", "text", "handle"] as const

type CellKind = (typeof kinds)[number]

const fieldOf = { int4: "n", int8: "b", bool: "t", text: "s", handle: "h" } as const satisfies {
	readonly [K in CellKind]: string
}

interface Values {
	readonly int4: number
	readonly int8: bigint
	readonly bool: boolean
	readonly text: string
	readonly handle: Handle
}

/**
 * Each kind's values, shared by literals and facts. Some texts spell a handle: a text literal is text whatever its rule
 * matches, so one beside a handle its arm binds to the same spelling never takes the closed relation's type.
 */
const dictionary: { readonly [K in CellKind]: readonly [Values[K], ...Array<Values[K]>] } = {
	int4: [0, -0, 1, -1, 2, 7, 2147483647, -2147483648],
	int8: [0n, 1n, -1n, 2n, 7n, 9007199254740993n, 9223372036854775807n, -9223372036854775808n],
	bool: [true, false],
	text: ["", "1", "1.00", "-0", "0", "t", "f", "true", "\u00e9", "q\u0301", "a", "A", "B"],
	handle: handles
}

/** The numeric and float fields only planted cases read: their spellings are the ones a literal must never meet. */
const numerics = ["1", "1.00", "-0", "0.0"] as const

const floats = [0, -0, 1, 1.5] as const

interface Fact extends Values {
	readonly x: string
	readonly f: number
}

/** One key of an arm's head: the relation's field, or a literal of the key's kind. */
type Item =
	| { readonly key: CellKind; readonly source: "field" }
	| {
			readonly [K in CellKind]: {
				readonly key: K
				readonly source: "literal"
				readonly value: Values[K]
			}
	  }[CellKind]

type Arm = readonly [Item, ...Array<Item>]

/** A heading group: its keys, and its arms, each delivering exactly those keys in that order. */
interface Group {
	readonly keys: readonly [CellKind, ...Array<CellKind>]
	readonly arms: readonly [Arm, ...Array<Arm>]
}

type Case =
	| {
			readonly kind: "union"
			readonly facts: readonly [Fact, ...Array<Fact>]
			readonly groups: Groups
	  }
	| {
			readonly kind: "planted"
			readonly facts: readonly [Fact, ...Array<Fact>]
			readonly against: "numeric" | "float8"
			readonly literalFirst: boolean
	  }

/** One group of at least two arms, or two groups told apart by a tag. */
type Groups = readonly [Group] | readonly [Group, Group]

const factGen: Gen<Fact> = (source) => ({
	int4: source.draw(element(dictionary.int4)),
	int8: source.draw(element(dictionary.int8)),
	bool: source.draw(element(dictionary.bool)),
	text: source.draw(element(dictionary.text)),
	handle: source.draw(element(dictionary.handle)),
	x: source.draw(element(numerics)),
	f: source.draw(element(floats))
})

const factsGen: Gen<readonly [Fact, ...Array<Fact>]> = (source) => [
	source.draw(factGen),
	...source.draw(array(factGen, { min: 0, max: 4 }))
]

/** An item of `key`: its field, or one of its literals, a literal as often as a field. */
const itemGen = (key: CellKind): Gen<Item> => {
	const field = constant<Item>({ key, source: "field" })
	switch (key) {
		case "int4":
			return oneOf([
				field,
				map(element(dictionary.int4), (value): Item => ({ key, source: "literal", value }))
			])
		case "int8":
			return oneOf([
				field,
				map(element(dictionary.int8), (value): Item => ({ key, source: "literal", value }))
			])
		case "bool":
			return oneOf([
				field,
				map(element(dictionary.bool), (value): Item => ({ key, source: "literal", value }))
			])
		case "text":
			return oneOf([
				field,
				map(element(dictionary.text), (value): Item => ({ key, source: "literal", value }))
			])
		case "handle":
			return oneOf([
				field,
				map(element(dictionary.handle), (value): Item => ({ key, source: "literal", value }))
			])
	}
}

const armGen =
	(keys: readonly [CellKind, ...Array<CellKind>]): Gen<Arm> =>
	(source) => {
		const [first, ...rest] = keys
		return [source.draw(itemGen(first)), ...Arr.map(rest, (key) => source.draw(itemGen(key)))]
	}

/** A heading's keys: one to three kinds, in any order. */
type Keys = readonly [CellKind, ...Array<CellKind>]

/** Every set of `size` kinds, in kinds' order. */
const setsOf = (
	size: number,
	from: ReadonlyArray<CellKind>
): ReadonlyArray<ReadonlyArray<CellKind>> => {
	const [head, ...rest] = from
	if (size === 0) {
		return [[]]
	}
	if (head === undefined) {
		return []
	}
	return [...Arr.map(setsOf(size - 1, rest), (set) => [head, ...set]), ...setsOf(size, rest)]
}

/**
 * A heading's keys whose set is none of `taken`: its size drawn, then one of the sets of that size no taken heading
 * holds, then its order, so every draw is a heading of its own by construction.
 */
const keysApart =
	(taken: ReadonlyArray<ReadonlyArray<CellKind>>): Gen<Keys> =>
	(source) => {
		const size = source.draw(int(1, 3))
		const sets = Arr.filter(setsOf(size, kinds), (set) => !Arr.some(taken, (t) => sameKeys(t, set)))
		const set = source.draw(element(nonEmpty(sets, `the sets of ${size} kinds`)))
		return nonEmpty(
			source.draw(shuffled(set, { min: set.length, max: set.length })),
			"a heading's keys"
		)
	}

const keysGen: Gen<Keys> = keysApart([])

/** A heading group of `minArms` to four arms. */
const groupGen =
	(minArms: number, keys: Gen<Keys>): Gen<Group> =>
	(source) => {
		const k = source.draw(keys)
		return {
			keys: k,
			arms: [source.draw(armGen(k)), ...source.draw(array(armGen(k), { min: minArms - 1, max: 3 }))]
		}
	}

const sameKeys = (a: ReadonlyArray<CellKind>, b: ReadonlyArray<CellKind>): boolean =>
	a.length === b.length && Arr.every(a, (key) => b.includes(key))

const groupsGen: Gen<Groups> = oneOf<Groups>([
	map(groupGen(2, keysGen), (g): Groups => [g]),
	(source) => {
		const first = source.draw(groupGen(1, keysGen))
		const second = source.draw(groupGen(1, keysApart([first.keys])))
		return [first, second]
	}
])

export const caseGen: Gen<Case> = weighted<Case>([
	[
		9,
		(source) => ({ kind: "union", facts: source.draw(factsGen), groups: source.draw(groupsGen) })
	],
	[
		1,
		(source) => ({
			kind: "planted",
			facts: source.draw(factsGen),
			against: source.draw(element<"numeric" | "float8">(["numeric", "float8"])),
			literalFirst: source.draw(boolean)
		})
	]
])

/**
 * An arm as an application writes it: the relation matched, every field item bound to its variable and a handle item
 * bound as a match constant, and the head delivering each item, a handle as its typed constant Kind.handle, any other
 * literal as its JavaScript value, the group's tag beside them in a two-group union.
 */
const armRule =
	(arm: Arm, tag: Option.Option<string>) =>
	(r: RuleValue): FinishedValue => {
		const vars = varsOver(Cell, "cell")
		const bindings: Record<string, unknown> = { id: vars["id"] }
		const head: Record<string, unknown> = {}
		for (const item of arm) {
			const field = fieldOf[item.key]
			if (item.source === "field") {
				bindings[field] = vars[field]
				head[field] = vars[field]
				continue
			}
			if (item.key === "handle") {
				bindings[field] = item.value
				head[field] = Kind.handle(item.value)
				continue
			}
			head[field] = item.value
		}
		if (Option.isSome(tag)) {
			head["tag"] = tag.value
		}
		return r.match(Cell, bindings).find(head)
	}

/** An arm with its group's tag: none in a one-group union, the group's own literal in a two-group union. */
type Tagged = readonly [Arm, Option.Option<string>]

const tagged = (group: Group, tag: Option.Option<string>): Arr.NonEmptyReadonlyArray<Tagged> =>
	Arr.map(group.arms, (arm): Tagged => [arm, tag])

/** The arms of a case, each with its group's tag. */
export const armsOf = (groups: Groups): Arr.NonEmptyReadonlyArray<Tagged> =>
	groups.length === 1
		? tagged(groups[0], Option.none())
		: Arr.appendAll(tagged(groups[0], Option.some("g1")), tagged(groups[1], Option.some("g2")))

export const unionOf = (arms: Arr.NonEmptyReadonlyArray<Tagged>): QueryValue => {
	const [[firstArm, firstTag], ...rest] = arms
	let q = queryOver(Cells).rule(armRule(firstArm, firstTag))
	for (const [arm, tag] of rest) {
		q = q.rule(armRule(arm, tag))
	}
	return q
}

/** The planted union's arms, in the case's order: a head literal 1 and the numeric or float field, in one heading group. */
export const plantedArms = (
	against: "numeric" | "float8",
	literalFirst: boolean
): readonly [(r: RuleValue) => FinishedValue, (r: RuleValue) => FinishedValue] => {
	const field = against === "numeric" ? "x" : "f"
	const literal = (r: RuleValue): FinishedValue => {
		const { id } = varsOver(Cell, "cell")
		return r.match(Cell, { id }).find({ [field]: 1 })
	}
	const read = (r: RuleValue): FinishedValue => {
		const vars = varsOver(Cell, "cell")
		return r.match(Cell, { id: vars["id"], [field]: vars[field] }).find({ [field]: vars[field] })
	}
	return literalFirst ? [literal, read] : [read, literal]
}

const show = (value: unknown): string =>
	typeof value === "bigint"
		? `${value}n`
		: typeof value === "string"
			? Formatter.format(value)
			: String(value)

/** A delivered value: its host kind and its value. */
const sameValue: Equivalence<unknown> = {
	diff: (a, b) =>
		typeof a === typeof b && a === b
			? Option.none()
			: Option.some(`${show(a)} (${typeof a}) is not ${show(b)} (${typeof b})`),
	hash: Hash.hash,
	describe: show
}

/** A delivered record as a report spells it: its entries, each value by show. */
const printRecord = (record: unknown): string =>
	isRecord(record)
		? `{${Arr.join(
				Arr.map(Rec.toEntries(record), ([k, v]) => `${k}: ${show(v)}`),
				", "
			)}}`
		: show(record)

/** A delivered record: the same keys, each the same value. */
export const sameRecord: Equivalence<unknown> = {
	diff: (a, b) => {
		if (!isRecord(a) || !isRecord(b)) {
			return Option.some("a delivered row is a record")
		}
		const keys = Arr.sort(Rec.keys(a), Order.String)
		const others = Arr.sort(Rec.keys(b), Order.String)
		if (Arr.join(keys, ",") !== Arr.join(others, ",")) {
			return Option.some(`keys ${Arr.join(keys, ",")} are not ${Arr.join(others, ",")}`)
		}
		for (const key of keys) {
			const difference = sameValue.diff(a[key], b[key])
			if (Option.isSome(difference)) {
				return Option.some(`${key}: ${difference.value}`)
			}
		}
		return Option.none()
	},
	hash: (record) =>
		isRecord(record)
			? Arr.reduce(Arr.sort(Rec.keys(record), Order.String), 0, (h, key) =>
					Hash.combine(h, Hash.combine(Hash.string(key), sameValue.hash(record[key])))
				)
			: 0,
	describe: printRecord
}

/** Records as the set they denote: each record once, by sameRecord, in the order it first appears. */
const distinctRecords = (records: ReadonlyArray<unknown>): ReadonlyArray<unknown> =>
	Arr.dedupeWith(records, (a, b) => Option.isNone(sameRecord.diff(a, b)))

/**
 * The records a union's arms deliver alone, as the set union they denote, each record once however many arms deliver
 * it. Each arm's own delivery is a set: one that repeats a record is named.
 */
export const armsAlone = (arms: ReadonlyArray<ReadonlyArray<unknown>>): ReadonlyArray<unknown> => {
	for (const delivered of arms) {
		assert.deepEqual(
			set(sameRecord).diff(delivered, distinctRecords(delivered)),
			Option.none(),
			`an arm alone delivered ${printRecords(delivered)}`
		)
	}
	return distinctRecords(Arr.flatten(arms))
}

export const printRecords = (records: ReadonlyArray<unknown>): string =>
	Arr.join(Arr.map(records, printRecord), " ")

export type Feature =
	| "two heading groups"
	| "a key column a heading group lacks"
	| `${CellKind} literals alone`
	| `${CellKind} field after two literals`
	| `${CellKind} field before a literal`
	| "a field cell spelling a literal"
	| "a field cell no literal spells"
	| "text literal 1.00"
	| "text literal -0"
	| "int4 literal -0"
	| "planted literal against numeric"
	| "planted literal against float8"

export const allFeatures: Arr.NonEmptyReadonlyArray<Feature> = [
	"two heading groups",
	"a key column a heading group lacks",
	...Arr.flatMap(kinds, (k): ReadonlyArray<Feature> => [
		`${k} literals alone`,
		`${k} field after two literals`,
		`${k} field before a literal`
	]),
	"a field cell spelling a literal",
	"a field cell no literal spells",
	"text literal 1.00",
	"text literal -0",
	"int4 literal -0",
	"planted literal against numeric",
	"planted literal against float8"
]

/** The value a fact holds for a kind. */
const factValue = (fact: Fact, key: CellKind): Values[CellKind] => fact[key]

/**
 * What a union case reaches: per group column, the order its literal and field arms meet in, and whether a field's
 * cells spell one of the column's literals.
 */
export const reached = (c: {
	readonly facts: ReadonlyArray<Fact>
	readonly groups: Groups
}): ReadonlyArray<Feature> => {
	const out: Array<Feature> = []
	if (c.groups.length === 2) {
		out.push("two heading groups")
	}
	for (const g of c.groups) {
		for (const [position, key] of g.keys.entries()) {
			const items = Arr.map(g.arms, (arm) => arm[position])
			const literals = Arr.flatMap(items, (item) =>
				item?.source === "literal" ? [item.value] : []
			)
			const fieldAt = Arr.findFirstIndex(items, (item) => item?.source === "field")
			if (Option.isNone(fieldAt)) {
				out.push(`${key} literals alone`)
			} else {
				const before = Arr.filter(
					items.slice(0, fieldAt.value),
					(item) => item?.source === "literal"
				)
				if (before.length >= 2) {
					out.push(`${key} field after two literals`)
				}
				if (literals.length > before.length) {
					out.push(`${key} field before a literal`)
				}
				const spelled = Arr.some(c.facts, (fact) =>
					Arr.some(literals, (l) => l === factValue(fact, key))
				)
				const unspelled = Arr.some(
					c.facts,
					(fact) => !Arr.some(literals, (l) => l === factValue(fact, key))
				)
				if (literals.length > 0 && spelled) {
					out.push("a field cell spelling a literal")
				}
				if (literals.length > 0 && unspelled) {
					out.push("a field cell no literal spells")
				}
			}
			for (const l of literals) {
				if (key === "text" && l === "1.00") {
					out.push("text literal 1.00")
				}
				if (key === "text" && l === "-0") {
					out.push("text literal -0")
				}
				if (key === "int4" && Object.is(l, -0)) {
					out.push("int4 literal -0")
				}
			}
		}
	}
	return out
}

/** The rows a served member delivers, run without parameters. */
export const readRecords = (calls: OnceCalls) => readOnce(calls)({ params: {}, facts: {} })

/**
 * Each delivered record's key on the member's wire (see the header): its key under the wire's key fields encodes to
 * JSON the wire's key schema admits and decodes back to that key, form for form. The suite's cases run one at a time and
 * judge one key at a time, so every judgement's schema takes the one URI 0 (validator.ts schemaAdmits).
 */
export const keyedOnTheWire = (wire: MemberWire, delivered: ReadonlyArray<unknown>) =>
	Effect.gen(function* () {
		assert.ok(wire.shape !== "write", "a read member's wire is a read's")
		const schema = slotSchemas(wire, witnessSchema([], scalarSchema), scalarSchema).key
		for (const row of delivered) {
			assert.ok(isRecord(row), "a delivered row is a record")
			const key = keyOf(wire.fields, row)
			const json = encodeKey(wire.key, key)
			const admitted = yield* schemaAdmits(schema, json, 0)
			assert.ok(
				admitted,
				`the key schema admits ${Formatter.format(json)}, the key of ${printRecords([row])}`
			)
			assert.deepEqual(
				formOf(decodeKey(wire.key, json)),
				formOf(key),
				`${Formatter.format(json)} decodes to the key of ${printRecords([row])}`
			)
		}
	})

export const columns = ["id", "n", "b", "t", "s", "h", "x", "f"] as const

/** How the module's fixture is installed: its label and the programs its login's workload holds. */
export const cellsInstall = Object.freeze({ label: "real", programs: {} })

/** Cells installed as `grizzle generate` drafts it, once per member: the template every case clones. */
export const cellsTemplate = fixtureTemplate(import.meta, Cells, cellsInstall)
