import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { Array as Arr, String as Str } from "effect"
import type { ColumnRef } from "#compiler/ir/expr.ts"
import {
	accumulated,
	Bit,
	bit,
	closedId,
	Numeric,
	drawn,
	natural,
	range,
	bool,
	float4,
	float8,
	int4,
	int8,
	numeric
} from "#compiler/public/fields.ts"
import { closed, relation, type RelationName } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { computeCore as C } from "#compiler/scalar/compute/builders.ts"
import type { SqlValue } from "#compiler/scalar/compute/evaluate.ts"
import type { FieldBase } from "#compiler/types/fields/field.ts"
import {
	type HasKey,
	type Item,
	type ListLiteral,
	type Literal,
	type Pred,
	type Sort,
	type StoredSort,
	type NullTerm,
	narrowBound,
	tenthsText,
	floatOf,
	type Val,
	type World
} from "#test/support/null/language.ts"
import { upTo } from "#test/support/up-to.ts"

/** Any text: the pattern every text of the language lies in. */
const Wild = str.regex("^.*$", "su")

/**
 * A generated text's declared type: the texts below U+0300, which every text the language draws is (language.ts
 * textAt, letters), a language the text analysis proves in NFC (ir/scalar.ts checksNfc), so its domain holds a
 * generation to NFC and a generated concatenation of two of the language's texts is admitted (check/nfc.ts).
 */
const Letters = str.regex("^[\\u0001-\\u02ff]*$")

export const kindOf = (code: number): string => `k${code}`
const flagOf = (code: number): string => `f${code}`

/** Handles h(0) … h(n − 1). */
const handlesOf = (n: number, h: (code: number) => string): NonEmptyReadonlyArray<string> => [
	h(0),
	...upTo(n - 1, (code) => h(code + 1))
]

/** A numeric(3, 1) of `tenths` tenths. */
export const decimalOf = (tenths: number): Numeric => Numeric.of(tenthsText(tenths))

/**
 * The world's rosters and closed relations, each holding the rows the world draws: Pick, Wt and Succ a row at every key
 * (language.ts World), so each C.at the language makes is proved held; Succ a flag's flag.
 */
export const closedOf = (w: World) => {
	const Kind = closed.ordered("Kind", handlesOf(w.kinds, kindOf))
	const Flag = closed.ordered("Flag", handlesOf(w.flags, flagOf))
	const Pick = closed.relation(
		"Pick",
		{
			kind: closedId(Kind),
			flag: closedId(Flag),
			n: int4,
			d: numeric(3, 1),
			t: Wild,
			b: bool,
			x: float8,
			y: float4
		},
		["kind"],
		Arr.map(w.pick, (payload, kind) => ({
			kind: kindOf(kind),
			flag: flagOf(payload.flag),
			n: payload.n,
			d: decimalOf(payload.d),
			t: payload.t,
			b: payload.b,
			x: payload.x,
			y: payload.y
		}))
	)
	const Wt = closed.relation(
		"Wt",
		{ flag: closedId(Flag), w: int4 },
		["flag"],
		Arr.map(w.weight, (weight, flag) => ({ flag: flagOf(flag), w: weight }))
	)
	const Succ = closed.relation(
		"Succ",
		{ flag: closedId(Flag), to: closedId(Flag) },
		["flag"],
		Arr.map(w.succ, (to, flag) => ({ flag: flagOf(flag), to: flagOf(to) }))
	)
	const Next = closed.relation(
		"Next",
		{ from: closedId(Flag), to: closedId(Flag) },
		["from", "to"],
		Arr.flatMap(w.next, (tos, from) =>
			Arr.map(tos, (to) => ({ from: flagOf(from), to: flagOf(to) }))
		)
	)
	const Allowed = closed.relation(
		"Allowed",
		{ kind: closedId(Kind), flag: closedId(Flag) },
		["kind", "flag"],
		Arr.flatMap(w.allowed, (flags, kind) =>
			Arr.map(flags, (flag) => ({ kind: kindOf(kind), flag: flagOf(flag) }))
		)
	)
	return { Kind, Flag, Pick, Wt, Succ, Next, Allowed }
}
export type Closed = ReturnType<typeof closedOf>

/**
 * A closed relation's reads as a JavaScript caller makes them, over terms known only at run time: C.at of a payload
 * field at key terms, C.row of a key prefix, and C.has of a key. Each relation's typed reads are these, read by method.
 */
interface ClosedReads {
	at(field: string, ...key: ReadonlyArray<unknown>): unknown
	row(...prefix: ReadonlyArray<unknown>): unknown
	has(...key: ReadonlyArray<unknown>): unknown
}

/** The fields of every open relation's row (language.ts Item), under the world's rosters. */
export const itemFields = (c: Closed) => ({
	id: int4,
	kind: closedId(c.Kind),
	flag: closedId(c.Flag),
	flags: bit(c.Flag),
	n: int4,
	m: int4,
	d: numeric(3, 1),
	t: Wild,
	b: bool,
	x: float8,
	y: float4,
	s: range(int4)
})

/** An open relation of the row fields. */
export const itemRelation = <const N extends string>(c: Closed, name: RelationName<N>) =>
	relation(name, itemFields(c), ["id"])

/**
 * Any text within 64 bytes, past every text the language draws a row's field at (language.ts textGen, two letters at
 * most), which a B-tree entry holds.
 */
const Held = str.and(str.bytes(64), Wild)

/**
 * An open relation of the row fields that a query reads, its text within a byte bound (Held), as an application bounds
 * a text it reads by: a read that binds a text of no byte bound by equality or membership, where its relation declares
 * no digest of it, or by a range, is UnrepresentableKey, no B-tree entry holding the text (docs/limits.md "Keys and
 * indexes"), so over this relation every filter of the language reads its text through an index.
 */
export const queriedRelation = <const N extends string>(c: Closed, name: RelationName<N>) =>
	relation(name, { ...itemFields(c), t: Held }, ["id"])

/**
 * The family a fold's step reads: owners counting their members, each member a row with its owner and slot. An owner
 * is keyed by `owner`, the field its members name it by, so a schema states it in a unit of its own at that field,
 * apart from its members' unit at their id, as a READ COMMITTED application keys a family whose members move: a put
 * moving a member learns its old owner's key under the owner's unit, never under the members' own.
 */
export const foldRelations = (c: Closed) => ({
	Owner: relation("Owner", { owner: int4, members: drawn(natural), total: accumulated(int4, 0) }, [
		"owner"
	]),
	Member: relation(
		"Member",
		{
			...itemFields(c),
			owner: int4,
			at: drawn(natural),
			before: accumulated(int4, 0),
			after: accumulated(int4, 0)
		},
		["id"]
	)
})

/** A row as a fact of the row fields, at `id`. */
export const itemFact = (c: Closed, item: Item, id: number) => ({
	id,
	kind: kindOf(item.kind),
	flag: flagOf(item.flag),
	flags: Bit.of(c.Flag, Arr.map(item.flags, flagOf)),
	n: item.n,
	m: item.m,
	d: decimalOf(item.d),
	t: item.t,
	b: item.b,
	x: item.x,
	y: item.y,
	s: { start: item.s[0], end: item.s[1] }
})

/** The field type a generated field of a stored sort declares. */
export const storedField = (c: Closed, sort: StoredSort): FieldBase => {
	switch (sort) {
		case "int":
			return int4
		case "big":
			return int8
		case "num":
			return numeric(3, 1)
		case "text":
			return Letters
		case "code":
			return closedId(c.Flag)
		case "set":
			return bit(c.Flag)
		case "bool":
			return bool
		case "f8":
			return float8
		case "f4":
			return float4
	}
}

/** A literal as a typed term. */
const literalTerm = (c: Closed, literal: Literal): unknown => {
	switch (literal.sort) {
		case "int":
			return C.literal(int4, literal.value)
		case "big":
			return C.literal(int8, BigInt(literal.value))
		case "num":
			return C.literal(numeric(3, 1), decimalOf(literal.tenths))
		case "text":
			return C.literal(Wild, literal.value)
		case "code":
			return c.Flag.handle(flagOf(literal.code))
		case "set":
			return C.literal(bit(c.Flag), Bit.of(c.Flag, Arr.map(literal.codes, flagOf)))
		case "bool":
			return C.literal(bool, literal.value)
		case "f8":
			return C.literal(float8, literal.value)
		case "f4":
			return C.literal(float4, literal.value)
	}
}

/** A list literal as the JavaScript value an IN list holds. */
const listValue = (literal: ListLiteral): unknown => {
	switch (literal.sort) {
		case "int":
		case "f8":
		case "f4":
			return literal.value
		case "exact":
		case "big":
			return BigInt(literal.value)
		case "num":
			return decimalOf(literal.tenths)
		case "text":
			return literal.value
		case "code":
			return flagOf(literal.code)
	}
}

/** A row as a builder reads its fields: a row check's, a generated field's or a query's variables. */
export type Row = Readonly<Record<string, unknown>>

/** A term built through grizzle's untyped scalar (a JavaScript caller's), over a row. */
export const buildTerm = (c: Closed, row: Row, term: NullTerm): unknown => {
	const b = (t: NullTerm): unknown => buildTerm(c, row, t)
	const pick: ClosedReads = c.Pick
	const weight: ClosedReads = c.Wt
	const succ: ClosedReads = c.Succ
	const next: ClosedReads = c.Next
	switch (term.t) {
		case "field":
			return row[term.field]
		case "lit":
			return literalTerm(c, term.literal)
		case "at":
			return pick.at(term.field, term.key.k === "own" ? row["kind"] : kindOf(term.key.code))
		case "weight":
			return weight.at("w", b(term.flag))
		case "row":
			return next.row(b(term.flag))
		case "succ":
			return succ.at("to", b(term.flag))
		case "singleton":
			return C.singleton(b(term.a))
		case "arith":
		case "farith":
			return C[term.op](b(term.a), b(term.b))
		case "tofloat":
			return C.cast(b(term.e), float8)
		case "unary":
			return C[term.op](b(term.a))
		case "extremum":
			return C[term.op](b(term.a), b(term.b))
		case "cond":
			return C.cond(buildPred(c, row, term.p), b(term.a), b(term.b))
		case "divide": {
			const a = b(term.a)
			return C.when(
				C.nonzero(b(term.d)),
				(x: unknown) => (term.op === "div" ? C.div(a, x) : C.mod(a, x)),
				b(term.o)
			)
		}
		case "narrow":
			return C.when(
				C.within(b(term.e), BigInt(-narrowBound), BigInt(narrowBound)),
				(x: unknown) => C.cast(x, int4),
				b(term.o)
			)
		case "widen":
			return C.cast(b(term.e), int8)
		case "concat":
			return C.concat(b(term.a), b(term.b))
		case "charLength":
			return C.charLength(b(term.a))
		case "affix":
			return C[term.op](b(term.a), b(term.b))
		case "setop":
			return C[term.op](b(term.a), b(term.b))
		case "card":
			return C.cardinality(b(term.a))
		case "settest":
			return C[term.op](b(term.a), b(term.b))
		case "endpoint":
			return C[term.op](row["s"])
	}
}

/** A presence, C.has of its relation at its key terms, built as a JavaScript caller builds it, over a row. */
const buildPresence = (c: Closed, row: Row, key: HasKey): unknown => {
	const pick: ClosedReads = c.Pick
	const weight: ClosedReads = c.Wt
	const next: ClosedReads = c.Next
	switch (key.rel) {
		case "pick":
			return pick.has(key.key.k === "own" ? row["kind"] : kindOf(key.key.code))
		case "wt":
			return weight.has(buildTerm(c, row, key.flag))
		case "next":
			return next.has(buildTerm(c, row, key.from), buildTerm(c, row, key.to))
	}
}

/** A predicate built through grizzle's untyped scalar, over a row. */
export const buildPred = (c: Closed, row: Row, pred: Pred): unknown => {
	switch (pred.p) {
		case "cmp":
			return C[pred.op](buildTerm(c, row, pred.a), buildTerm(c, row, pred.b))
		case "between":
			return C.between(
				buildTerm(c, row, pred.a),
				buildTerm(c, row, pred.lo),
				buildTerm(c, row, pred.hi)
			)
		case "in":
			return C.in(buildTerm(c, row, pred.a), Arr.map(pred.values, listValue))
		case "has":
			return buildPresence(c, row, pred.key)
		case "and":
		case "or":
			return C[pred.p]([buildPred(c, row, pred.args[0]), buildPred(c, row, pred.args[1])])
		case "not":
			return C.not(buildPred(c, row, pred.arg))
	}
}

/** A row's columns as the host evaluator reads them: each field's codec host value, none the row does not hold. */
export const hostColumns = (item: Item, id: number): ((ref: ColumnRef) => SqlValue | undefined) => {
	const columns = new Map<string, SqlValue>([
		["id", id],
		["kind", kindOf(item.kind)],
		["flag", flagOf(item.flag)],
		["flags", new Set(Arr.map(item.flags, flagOf))],
		["n", item.n],
		["m", item.m],
		["d", decimalOf(item.d)],
		["t", item.t],
		["b", item.b],
		["x", item.x],
		["y", item.y],
		["s", { start: item.s[0], end: item.s[1] }]
	])
	return (ref) => columns.get(ref.name)
}

/** A numeric's tenths from its one text, as Numeric and PostgreSQL write it: [-]digits[.digits], one fraction digit at most. */
const tenthsOf = (text: string): bigint => {
	const negative = Str.startsWith("-")(text)
	const [whole, fraction = ""] = Str.split(".")(negative ? Str.slice(1)(text) : text)
	const tenths = BigInt(whole) * 10n + BigInt(fraction === "" ? "0" : Str.slice(0, 1)(fraction))
	return negative ? -tenths : tenths
}

/** A code from its handle, f<code>. */
const codeOfHandle = (handle: string): number => Number(Str.slice(1)(handle))

/** A set's mask from its handles. */
const maskOfHandles = (handles: Iterable<string>): number =>
	Arr.reduce(Arr.fromIterable(handles), 0, (mask, handle) => mask | (1 << codeOfHandle(handle)))

/**
 * A host value as the model's, by the sort it was evaluated at; any other value, NULL among them, which no term of the
 * language is, the disagreement itself (undefinedValue).
 */
export const fromHost = (sort: Sort, value: unknown): Val => {
	switch (sort) {
		case "int":
			return typeof value === "number" ? BigInt(value) : undefinedValue(sort, value)
		case "exact":
		case "big":
			return typeof value === "bigint" ? value : undefinedValue(sort, value)
		case "num":
			return value instanceof Numeric ? tenthsOf(value.toString()) : undefinedValue(sort, value)
		case "text":
			return typeof value === "string" ? value : undefinedValue(sort, value)
		case "code":
			return typeof value === "string" ? codeOfHandle(value) : undefinedValue(sort, value)
		case "set":
			return value instanceof Set ? maskOfHandles(value) : undefinedValue(sort, value)
		case "bool":
			return typeof value === "boolean" ? value : undefinedValue(sort, value)
		case "f8":
		case "f4":
			return typeof value === "number" ? floatOf(sort, value) : undefinedValue(sort, value)
	}
}

/** A value of another kind than its sort's, which is itself the disagreement a comparison reports. */
const undefinedValue = (sort: Sort, value: unknown): string =>
	`a value no ${sort} is: ${String(value)}`

/**
 * A value PostgreSQL stored, as its column's text: a code as its number, a set as its bits, padded past the roster; a
 * NULL, which no generated field of the language stores, the disagreement itself (undefinedValue).
 */
export const fromStored = (sort: StoredSort, text: unknown): Val => {
	if (typeof text !== "string") {
		return undefinedValue(sort, text)
	}
	switch (sort) {
		case "int":
		case "big":
			return BigInt(text)
		case "num":
			return tenthsOf(text)
		case "text":
			return text
		case "code":
			return Number(text)
		case "set":
			return Arr.reduce(Arr.fromIterable(text), 0, (mask, bit, code) =>
				bit === "1" ? mask | (1 << code) : mask
			)
		case "bool":
			return text === "true"
		case "f8":
		case "f4":
			return floatOf(sort, Number(text))
	}
}

/** A value a query delivered, as the model's, by its sort: a float's zero with its sign. */
export const fromDelivered = (sort: Sort, value: unknown): Val => {
	switch (sort) {
		case "int":
			return typeof value === "number" ? BigInt(value) : undefinedValue(sort, value)
		case "exact":
		case "big":
			return typeof value === "bigint" ? value : undefinedValue(sort, value)
		case "num":
			return value instanceof Numeric ? tenthsOf(value.toString()) : undefinedValue(sort, value)
		case "text":
			return typeof value === "string" ? value : undefinedValue(sort, value)
		case "code":
			return typeof value === "string" ? codeOfHandle(value) : undefinedValue(sort, value)
		case "set":
			return value instanceof Set ? maskOfHandles(value) : undefinedValue(sort, value)
		case "bool":
			return typeof value === "boolean" ? value : undefinedValue(sort, value)
		case "f8":
		case "f4":
			return typeof value === "number" ? value : undefinedValue(sort, value)
	}
}
