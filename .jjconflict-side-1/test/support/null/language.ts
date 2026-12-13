import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
import { assert } from "@bjornpagen/testing/assert"
import {
	boolean,
	element,
	type Gen,
	int,
	oneOf,
	subarray,
	type Weighted,
	weighted
} from "@bjornpagen/testing/gen"
import {
	Array as Arr,
	Number as Num,
	Option,
	Predicate,
	Record as Rec,
	String as Str
} from "effect"
import { upTo } from "#test/support/up-to.ts"

/**
 * A world of closed relations over two rosters, Kind (k0 … k(K−1)) and Flag (f0 … f(F−1)), each read of which has a
 * value: C.at is total (scalar/compute/typing.ts heldKey), so every relation a term reads by C.at holds a row at every
 * key of its rosters, which proves every key a term can be held:
 *
 * - Pick: at each kind, a payload of a flag, an integer, a numeric(3, 1) in tenths, a text, a boolean, a double
 *   precision and a real;
 * - Wt: at each flag, an integer weight;
 * - Succ: at each flag, a flag;
 * - Next: each flag's completions, empty for a flag it completes nowhere, so Next.has is false at a pair it lacks;
 * - Allowed: the flags each kind admits, the target of a selection's containment.
 *
 * No field holds NULL and every operation is total over its operands' values, so no term of the language is NULL: its
 * logic is two-valued.
 */
export interface World {
	readonly kinds: number
	readonly flags: number
	readonly pick: ReadonlyArray<Payload>
	readonly weight: ReadonlyArray<number>
	readonly succ: ReadonlyArray<number>
	readonly next: ReadonlyArray<ReadonlyArray<number>>
	readonly allowed: ReadonlyArray<ReadonlyArray<number>>
}

/** Pick's payload at a kind: a flag's code, an integer, a numeric in tenths, a text, a boolean and two floats. */
interface Payload {
	readonly flag: number
	readonly n: number
	readonly d: number
	readonly t: string
	readonly b: boolean
	readonly x: number
	readonly y: number
}

/**
 * A row of every open relation: its kind's and flag's codes, a set of flags, two integers, a numeric in tenths, a
 * text, a boolean, a double precision, a real and a range of integers [start, end).
 */
export interface Item {
	readonly kind: number
	readonly flag: number
	readonly flags: ReadonlyArray<number>
	readonly n: number
	readonly m: number
	readonly d: number
	readonly t: string
	readonly b: boolean
	readonly x: number
	readonly y: number
	readonly s: readonly [start: number, end: number]
}

/**
 * The sorts of the language's terms, each a type grizzle types a term at: an integer (int4), an exact integer
 * (integer arithmetic's result), a bigint, a numeric, a text, a closed id of Flag, a set of Flag, a boolean, a double
 * precision (f8) and a real (f4).
 */
export type Sort = "int" | "exact" | "big" | "num" | "text" | "code" | "set" | "bool" | "f8" | "f4"

/** The float sorts. */
type FloatSort = "f8" | "f4"

/** A row field and its sort. */
const fieldSorts = {
	n: "int",
	m: "int",
	d: "num",
	t: "text",
	flag: "code",
	flags: "set",
	b: "bool",
	x: "f8",
	y: "f4"
} as const satisfies Readonly<Record<string, Sort>>
type Field = keyof typeof fieldSorts

/** Pick's payload fields and their sorts. */
const pickSorts = {
	n: "int",
	d: "num",
	t: "text",
	flag: "code",
	b: "bool",
	x: "f8",
	y: "f4"
} as const satisfies Readonly<Record<keyof Payload, Sort>>
export type PickField = keyof typeof pickSorts

/** Where a Pick read takes its kind: the row's own, or a handle written in the term. */
export type KindKey = { readonly k: "own" } | { readonly k: "handle"; readonly code: number }

/** A literal of a sort: an integer, tenths of a numeric, a text, a flag's code, a set's codes, a boolean, a float. */
export type Literal =
	| { readonly sort: "int" | "big" | FloatSort; readonly value: number }
	| { readonly sort: "num"; readonly tenths: number }
	| { readonly sort: "text"; readonly value: string }
	| { readonly sort: "code"; readonly code: number }
	| { readonly sort: "set"; readonly codes: ReadonlyArray<number> }
	| { readonly sort: "bool"; readonly value: boolean }

/** A literal of a list: an integer of any integer sort, tenths, a text, a flag's code or a float. */
export type ListLiteral =
	| { readonly sort: "int" | "exact" | "big" | FloatSort; readonly value: number }
	| { readonly sort: "num"; readonly tenths: number }
	| { readonly sort: "text"; readonly value: string }
	| { readonly sort: "code"; readonly code: number }

export type CompareOp = "eq" | "ne" | "lt" | "le" | "gt" | "ge"

/**
 * A term. Its sort follows from its shape and its operands' sorts (sortOf). Each has a value at every row: `at`,
 * `weight` and `succ` read relations that hold every key, and `row` is a set, empty where nothing completes its flag.
 */
export type NullTerm =
	| { readonly t: "field"; readonly field: Field }
	| { readonly t: "lit"; readonly literal: Literal }
	| { readonly t: "at"; readonly field: PickField; readonly key: KindKey }
	| { readonly t: "weight"; readonly flag: NullTerm }
	| { readonly t: "succ"; readonly flag: NullTerm }
	| { readonly t: "singleton"; readonly a: NullTerm }
	| { readonly t: "row"; readonly flag: NullTerm }
	| {
			readonly t: "arith"
			readonly op: "add" | "sub" | "mul"
			readonly a: NullTerm
			readonly b: NullTerm
	  }
	| {
			readonly t: "farith"
			readonly op: "add" | "sub" | "mul" | "div"
			readonly a: NullTerm
			readonly b: NullTerm
	  }
	| { readonly t: "tofloat"; readonly e: NullTerm }
	| { readonly t: "unary"; readonly op: "neg" | "abs" | "sign"; readonly a: NullTerm }
	| {
			readonly t: "extremum"
			readonly op: "greatest" | "least"
			readonly a: NullTerm
			readonly b: NullTerm
	  }
	| { readonly t: "cond"; readonly p: Pred; readonly a: NullTerm; readonly b: NullTerm }
	| {
			readonly t: "divide"
			readonly op: "div" | "mod"
			readonly a: NullTerm
			readonly d: NullTerm
			readonly o: NullTerm
	  }
	| { readonly t: "narrow"; readonly e: NullTerm; readonly o: NullTerm }
	| { readonly t: "widen"; readonly e: NullTerm }
	| { readonly t: "concat"; readonly a: NullTerm; readonly b: NullTerm }
	| { readonly t: "charLength"; readonly a: NullTerm }
	| {
			readonly t: "affix"
			readonly op: "startsWith" | "endsWith"
			readonly a: NullTerm
			readonly b: NullTerm
	  }
	| {
			readonly t: "setop"
			readonly op: "union" | "intersection" | "difference"
			readonly a: NullTerm
			readonly b: NullTerm
	  }
	| { readonly t: "card"; readonly a: NullTerm }
	| {
			readonly t: "settest"
			readonly op: "subset" | "disjoint"
			readonly a: NullTerm
			readonly b: NullTerm
	  }
	| { readonly t: "endpoint"; readonly op: "lower" | "upper" | "width" }

/**
 * The key a presence reads, `C.has`: Pick's at a kind and Wt's at a flag term, which hold every key; Next's at two flag
 * terms, false at a pair Next lacks.
 */
export type HasKey =
	| { readonly rel: "pick"; readonly key: KindKey }
	| { readonly rel: "wt"; readonly flag: NullTerm }
	| { readonly rel: "next"; readonly from: NullTerm; readonly to: NullTerm }

/** A predicate: a comparison, BETWEEN, IN over a list of literals, a presence, and AND, OR and NOT. */
export type Pred =
	| { readonly p: "cmp"; readonly op: CompareOp; readonly a: NullTerm; readonly b: NullTerm }
	| { readonly p: "has"; readonly key: HasKey }
	| { readonly p: "between"; readonly a: NullTerm; readonly lo: NullTerm; readonly hi: NullTerm }
	| { readonly p: "in"; readonly a: NullTerm; readonly values: NonEmptyReadonlyArray<ListLiteral> }
	| { readonly p: "and" | "or"; readonly args: readonly [Pred, Pred] }
	| { readonly p: "not"; readonly arg: Pred }

/** The bound a narrowing's `within` guard states, either side of zero. */
export const narrowBound = 1000

/** The sort two operands of one comparison or conditional meet at, or undefined where they never meet. */
const meet = (a: Sort, b: Sort): Sort | undefined =>
	a === b
		? a
		: (a === "exact" && (b === "int" || b === "big")) ||
			  (b === "exact" && (a === "int" || a === "big"))
			? "exact"
			: undefined

/** A term's sort. */
export const sortOf = (term: NullTerm): Sort => {
	switch (term.t) {
		case "field":
			return fieldSorts[term.field]
		case "lit":
			return term.literal.sort
		case "at":
			return pickSorts[term.field]
		case "weight":
		case "narrow":
		case "charLength":
			return "int"
		case "succ":
			return "code"
		case "row":
		case "setop":
		case "singleton":
			return "set"
		case "arith":
			return sortOf(term.a) === "num" ? "num" : "exact"
		case "unary": {
			const operand = sortOf(term.a)
			return operand === "num" || operand === "f8" || operand === "f4"
				? operand
				: term.op === "sign"
					? operand
					: "exact"
		}
		case "farith":
			return sortOf(term.a)
		case "tofloat":
			return "f8"
		case "extremum":
		case "cond":
			return meet(sortOf(term.a), sortOf(term.b)) ?? sortOf(term.a)
		case "divide":
			return term.op === "div" ? "exact" : "int"
		case "widen":
		case "card":
			return "big"
		case "concat":
			return "text"
		case "affix":
		case "settest":
			return "bool"
		case "endpoint":
			return term.op === "width" ? "exact" : "int"
	}
}

/** Whether a term reads a closed relation anywhere in it, its conditions' terms included. */
export const readsClosed = (term: NullTerm): boolean => {
	switch (term.t) {
		case "at":
		case "weight":
		case "row":
		case "succ":
			return true
		case "field":
		case "lit":
		case "endpoint":
			return false
		case "unary":
		case "charLength":
		case "card":
		case "singleton":
			return readsClosed(term.a)
		case "widen":
		case "tofloat":
			return readsClosed(term.e)
		case "narrow":
			return readsClosed(term.e) || readsClosed(term.o)
		case "arith":
		case "farith":
		case "extremum":
		case "concat":
		case "affix":
		case "setop":
		case "settest":
			return readsClosed(term.a) || readsClosed(term.b)
		case "cond":
			return predReadsClosed(term.p) || readsClosed(term.a) || readsClosed(term.b)
		case "divide":
			return readsClosed(term.a) || readsClosed(term.d) || readsClosed(term.o)
	}
}

/** Whether a predicate reads a closed relation anywhere in it. */
const predReadsClosed = (pred: Pred): boolean => {
	switch (pred.p) {
		case "cmp":
			return readsClosed(pred.a) || readsClosed(pred.b)
		case "between":
			return readsClosed(pred.a) || readsClosed(pred.lo) || readsClosed(pred.hi)
		case "in":
			return readsClosed(pred.a)
		case "has":
			return true
		case "and":
		case "or":
			return predReadsClosed(pred.args[0]) || predReadsClosed(pred.args[1])
		case "not":
			return predReadsClosed(pred.arg)
	}
}

/**
 * Where a term or predicate stands, which decides its vocabulary: a check's (a row check, a selection, a generated
 * field, a fold's step), whose operations are those the host evaluates, or a query's, which also admits least; or a
 * rule's over a derived relation, which both a check and a query admit, as its predicate is a check's and its
 * violation a query's filter: neither one's own operations; or a selection's over Pick's row, a check's over a closed
 * relation's row, which holds every field of the row's but the set and the range, as closed.relation refuses both.
 */
type Vocabulary = "check" | "query" | "rule" | "closed"

/** A vocabulary whose row is an open relation's: every one but a closed relation's, the aims' among them. */
type OpenVocabulary = Exclude<Vocabulary, "closed">

/** Whether a vocabulary admits a check's own operations, a character length and a concatenation: a check's, over either row. */
const checkOwn = (v: Vocabulary): boolean => v === "check" || v === "closed"

/** Whether a vocabulary's row holds the set field `flags` and the range `s`: an open relation's, never a closed one's. */
const openRow = (v: Vocabulary): boolean => v !== "closed"

/** The text at index i over {a, b} in bijective base 2: "", "a", "b", "aa", "ab", "ba", "bb", … */
const textAt = (i: number): string =>
	i === 0 ? "" : `${textAt(Math.floor((i - 1) / 2))}${i % 2 === 1 ? "a" : "b"}`

const smallInt = int(-2, 3)

/**
 * The floats the language draws, those float4 and float8 hold exactly: zero, two finite values of either sign, and
 * the special values whose order and arithmetic PostgreSQL defines apart (NaN above every number and equal to
 * itself, the infinities).
 */
const floatValues: NonEmptyReadonlyArray<number> = [
	0,
	0.5,
	-1.5,
	2,
	Number.POSITIVE_INFINITY,
	Number.NEGATIVE_INFINITY,
	Number.NaN
]
const floatGen: Gen<number> = element(floatValues)
const tenthsGen: Gen<number> = (s) => s.draw(int(-3, 3)) * 5
/** The last text the language draws (textAt): "bb", of two letters. */
const lastText = 6

/**
 * The language's texts within `bytes` UTF-8 bytes, each letter one, so the first 2^(bytes + 1) − 1 (textAt); every
 * one where no bytes bound them.
 */
const textWithinGen =
	(bytes: number | undefined): Gen<string> =>
	(s) =>
		textAt(
			s.draw(int(0, bytes === undefined ? lastText : Math.min(lastText, 2 ** (bytes + 1) - 2)))
		)

const textGen: Gen<string> = textWithinGen(undefined)

/** Codes 0 … n − 1. */
const codesBelow = (n: number): ReadonlyArray<number> => upTo(n, (code) => code)

const payloadGen =
	(flags: number): Gen<Payload> =>
	(s) => ({
		flag: s.draw(int(0, flags - 1)),
		n: s.draw(smallInt),
		d: s.draw(tenthsGen),
		t: s.draw(textGen),
		b: s.draw(boolean),
		x: s.draw(floatGen),
		y: s.draw(floatGen)
	})

/**
 * A world of one to three kinds and one to four flags: Pick, Wt and Succ a drawn row at every key, Next and Allowed a
 * drawn part of their keys.
 */
export const worldGen: Gen<World> = (s) => {
	const kinds = s.draw(int(1, 3))
	const flags = s.draw(int(1, 4))
	const codes = codesBelow(flags)
	return {
		kinds,
		flags,
		pick: Arr.map(codesBelow(kinds), () => s.draw(payloadGen(flags))),
		weight: Arr.map(codes, () => s.draw(smallInt)),
		succ: Arr.map(codes, () => s.draw(int(0, flags - 1))),
		next: Arr.map(codes, () => s.draw(subarray(codes))),
		allowed: Arr.map(codesBelow(kinds), () => s.draw(subarray(codes)))
	}
}

/** A row of the world's kinds and flags. */
export const itemGen =
	(w: World): Gen<Item> =>
	(s) => {
		const start = s.draw(int(-2, 2))
		return {
			kind: s.draw(int(0, w.kinds - 1)),
			flag: s.draw(int(0, w.flags - 1)),
			flags: s.draw(subarray(codesBelow(w.flags))),
			n: s.draw(smallInt),
			m: s.draw(smallInt),
			d: s.draw(tenthsGen),
			t: s.draw(textGen),
			b: s.draw(boolean),
			x: s.draw(floatGen),
			y: s.draw(floatGen),
			s: [start, start + s.draw(int(1, 3))]
		}
	}

/** A literal term of a sort, an exact integer's written as an integer, which meets it. */
const literalGen = (w: World, sort: Sort): Gen<Literal> => {
	switch (sort) {
		case "int":
		case "exact":
			return (s) => ({ sort: "int", value: s.draw(smallInt) })
		case "big":
			return (s) => ({ sort: "big", value: s.draw(smallInt) })
		case "num":
			return (s) => ({ sort, tenths: s.draw(tenthsGen) })
		case "text":
			return (s) => ({ sort, value: s.draw(textGen) })
		case "code":
			return (s) => ({ sort, code: s.draw(int(0, w.flags - 1)) })
		case "set":
			return (s) => ({ sort, codes: s.draw(subarray(codesBelow(w.flags))) })
		case "bool":
			return (s) => ({ sort, value: s.draw(boolean) })
		case "f8":
		case "f4":
			return (s) => ({ sort, value: s.draw(floatGen) })
	}
}

/** The sorts a list of literals holds, an IN's: every sort but a set and a boolean. */
export type ListSort = ListLiteral["sort"]

/**
 * The most UTF-8 bytes a text term's type holds, as grizzle types it, none where it holds every text the language
 * draws: a concatenation's, its parts' together where each is bounded, a literal part by its own bytes and any other
 * by its type's (docs/reads-and-writes.md Text.concat); a conditional's or an extremum's, its arms' type where they
 * are of one, and any text where they are not (scalar/compute/types.ts commonType); a field's, a closed read's and a
 * typed literal's, Wild, any text, or a queried relation's field Held, past every text the language draws (build.ts);
 * and none of a term of no text.
 */
const textTypeBytes = (term: NullTerm): number | undefined => {
	switch (term.t) {
		case "concat": {
			const part = (x: NullTerm): number | undefined =>
				x.t === "lit" && x.literal.sort === "text" ? utf8Length(x.literal.value) : textTypeBytes(x)
			const a = part(term.a)
			const b = part(term.b)
			return a === undefined || b === undefined ? undefined : a + b
		}
		case "cond":
		case "extremum": {
			const a = textTypeBytes(term.a)
			return a === textTypeBytes(term.b) ? a : undefined
		}
		case "field":
		case "at":
		case "lit":
		case "weight":
		case "succ":
		case "singleton":
		case "row":
		case "arith":
		case "farith":
		case "tofloat":
		case "unary":
		case "divide":
		case "narrow":
		case "widen":
		case "charLength":
		case "affix":
		case "setop":
		case "card":
		case "settest":
		case "endpoint":
			return undefined
	}
}

/**
 * A value of an IN's list over `a`: a JavaScript value, which takes the type of the term it meets, so a value of
 * `a`'s type (docs/reads-and-writes.md "Differences from SQL", A JavaScript value takes the type of what it meets), a text within the bytes
 * `a`'s type holds (textTypeBytes), as one of more bytes than a concatenation's parts take together is refused at
 * compile, DomainLiteral, in an IN list as in an equation (Text.concat).
 */
const listLiteralGen = (w: World, sort: ListSort, a: NullTerm): Gen<ListLiteral> => {
	switch (sort) {
		case "int":
		case "exact":
		case "big":
			return (s) => ({ sort, value: s.draw(smallInt) })
		case "num":
			return (s) => ({ sort, tenths: s.draw(tenthsGen) })
		case "text":
			return (s) => ({ sort, value: s.draw(textWithinGen(textTypeBytes(a))) })
		case "code":
			return (s) => ({ sort, code: s.draw(int(0, w.flags - 1)) })
		case "f8":
		case "f4":
			return (s) => ({ sort, value: s.draw(floatGen) })
	}
}

const kindKeyGen =
	(w: World): Gen<KindKey> =>
	(s) =>
		s.draw(boolean) ? { k: "own" } : { k: "handle", code: s.draw(int(0, w.kinds - 1)) }

/** The Pick field of a sort, where Pick holds one. */
const pickFieldOf = (sort: Sort): PickField | undefined => {
	switch (sort) {
		case "int":
			return "n"
		case "num":
			return "d"
		case "text":
			return "t"
		case "code":
			return "flag"
		case "bool":
			return "b"
		case "f8":
			return "x"
		case "f4":
			return "y"
		case "exact":
		case "big":
		case "set":
			return undefined
	}
}

/** The row field of a sort, where the row holds one. */
const fieldOf = (sort: Sort): Field | undefined => {
	switch (sort) {
		case "int":
			return "n"
		case "num":
			return "d"
		case "text":
			return "t"
		case "code":
			return "flag"
		case "set":
			return "flags"
		case "bool":
			return "b"
		case "f8":
			return "x"
		case "f4":
			return "y"
		case "exact":
		case "big":
			return undefined
	}
}

/**
 * The leaves of a sort past its literal: a field the vocabulary's row holds, a closed read, or a term no operand of the
 * sort's own reaches.
 */
const leavesOf = (w: World, sort: Sort, v: Vocabulary): ReadonlyArray<Weighted<NullTerm>> => {
	const field = sort === "set" && !openRow(v) ? undefined : fieldOf(sort)
	const picked = pickFieldOf(sort)
	const flagLeaf: Gen<NullTerm> = (s) => s.draw(termGen(w, "code", 0, v))
	const weightLeaf: Gen<NullTerm> = (s) => ({ t: "weight", flag: s.draw(flagLeaf) })
	const rowLeaf: Gen<NullTerm> = (s) => ({ t: "row", flag: s.draw(flagLeaf) })
	const widthLeaf: Gen<NullTerm> = () => ({ t: "endpoint", op: "width" })
	const cardLeaf: Gen<NullTerm> = (s) => ({ t: "card", a: s.draw(termGen(w, "set", 0, v)) })
	const baseFlag: Gen<NullTerm> = oneOf<NullTerm>([
		() => ({ t: "field", field: "flag" }),
		(s) => ({ t: "lit", literal: s.draw(literalGen(w, "code")) }),
		(s) => ({ t: "at", field: "flag", key: s.draw(kindKeyGen(w)) })
	])
	const succLeaf: Gen<NullTerm> = (s) => ({ t: "succ", flag: s.draw(baseFlag) })
	const singletonLeaf: Gen<NullTerm> = (s) => ({ t: "singleton", a: s.draw(flagLeaf) })
	const options: ReadonlyArray<Weighted<NullTerm> | undefined> = [
		field === undefined ? undefined : [2, () => ({ t: "field", field })],
		picked === undefined
			? undefined
			: [3, (s) => ({ t: "at", field: picked, key: s.draw(kindKeyGen(w)) })],
		sort === "int" ? [2, weightLeaf] : undefined,
		sort === "set" ? [3, rowLeaf] : undefined,
		sort === "set" ? [2, singletonLeaf] : undefined,
		sort === "code" ? [2, succLeaf] : undefined,
		sort === "exact" && openRow(v) ? [1, widthLeaf] : undefined,
		sort === "big" ? [2, cardLeaf] : undefined
	]
	return Arr.filter(options, (option): option is Weighted<NullTerm> => option !== undefined)
}

/** A leaf of a sort: a literal, a field, or a closed read. */
const leafGen = (w: World, sort: Sort, v: Vocabulary): Gen<NullTerm> =>
	weighted([
		[1, (s): NullTerm => ({ t: "lit", literal: s.draw(literalGen(w, sort)) })],
		...leavesOf(w, sort, v)
	])

/** An integer-like operand of arithmetic: an integer or an exact integer. */
const intLike = (w: World, depth: number, v: Vocabulary): Gen<NullTerm> =>
	weighted([
		[3, termGen(w, "int", depth, v)],
		[1, termGen(w, "exact", depth, v)]
	])

/** The operations that yield a term of a sort from operands one level shallower. */
const stepsOf = (
	w: World,
	sort: Sort,
	depth: number,
	v: Vocabulary
): NonEmptyReadonlyArray<Gen<NullTerm>> => {
	const d = depth - 1
	const sub = (of: Sort): Gen<NullTerm> => termGen(w, of, d, v)
	const cond: Gen<NullTerm> = (s) => ({
		t: "cond",
		p: s.draw(predGen(w, d, v)),
		a: s.draw(sub(sort)),
		b: s.draw(sub(sort))
	})
	const charLength: Gen<NullTerm> = (s) => ({ t: "charLength", a: s.draw(sub("text")) })
	const endpoint: Gen<NullTerm> = (s) => ({
		t: "endpoint",
		op: s.draw(element(["lower", "upper"] as const))
	})
	const floatArith: Gen<NullTerm> = (s) => ({
		t: "farith",
		op: s.draw(element(["add", "sub", "mul", "div"] as const)),
		a: s.draw(sub(sort)),
		b: s.draw(sub(sort))
	})
	const concat: Gen<NullTerm> = (s) => ({
		t: "concat",
		a: s.draw(sub("text")),
		b: s.draw(sub("text"))
	})
	const extremum: Gen<NullTerm> = (s) => ({
		t: "extremum",
		op: v === "query" && s.draw(boolean) ? "least" : "greatest",
		a: s.draw(sub(sort)),
		b: s.draw(sub(sort))
	})
	switch (sort) {
		case "int":
			return [
				cond,
				extremum,
				(s) => ({ t: "unary", op: "sign", a: s.draw(sub("int")) }),
				...(checkOwn(v) ? [charLength] : []),
				...(openRow(v) ? [endpoint] : []),
				(s) => ({
					t: "divide",
					op: "mod",
					a: s.draw(sub("int")),
					d: s.draw(sub("int")),
					o: s.draw(sub("int"))
				}),
				(s) => ({ t: "narrow", e: s.draw(exactGen(w, d, v)), o: s.draw(sub("int")) }),
				(s) => ({ t: "weight", flag: s.draw(sub("code")) })
			]
		case "exact":
			return [
				(s) => ({
					t: "arith",
					op: s.draw(element(["add", "sub", "mul"] as const)),
					a: s.draw(intLike(w, d, v)),
					b: s.draw(intLike(w, d, v))
				}),
				(s) => ({
					t: "unary",
					op: s.draw(element(["neg", "abs"] as const)),
					a: s.draw(intLike(w, d, v))
				}),
				(s) => ({
					t: "divide",
					op: "div",
					a: s.draw(sub("int")),
					d: s.draw(sub("int")),
					o: s.draw(exactGen(w, d, v))
				})
			]
		case "big":
			return [
				(s) => ({ t: "widen", e: s.draw(sub("int")) }),
				(s) => ({ t: "widen", e: s.draw(additiveGen(w, d, v)) }),
				(s) => ({ t: "card", a: s.draw(sub("set")) }),
				cond
			]
		case "num":
			return [
				cond,
				extremum,
				(s) => ({
					t: "arith",
					op: s.draw(element(["add", "sub"] as const)),
					a: s.draw(sub("num")),
					b: s.draw(sub("num"))
				}),
				(s) => ({
					t: "unary",
					op: s.draw(element(["neg", "abs", "sign"] as const)),
					a: s.draw(sub("num"))
				})
			]
		case "text":
			return [cond, extremum, ...(checkOwn(v) ? [concat] : [])]
		case "code":
			return [cond, extremum]
		case "set":
			return [
				cond,
				(s) => ({ t: "row", flag: s.draw(sub("code")) }),
				(s) => ({ t: "singleton", a: s.draw(sub("code")) }),
				(s) => ({
					t: "setop",
					op: s.draw(element(["union", "intersection", "difference"] as const)),
					a: s.draw(sub("set")),
					b: s.draw(sub("set"))
				})
			]
		case "bool":
			return [
				cond,
				extremum,
				(s) => ({
					t: "affix",
					op: s.draw(element(["startsWith", "endsWith"] as const)),
					a: s.draw(sub("text")),
					b: s.draw(sub("text"))
				}),
				(s) => ({
					t: "settest",
					op: s.draw(element(["subset", "disjoint"] as const)),
					a: s.draw(sub("set")),
					b: s.draw(sub("set"))
				})
			]
		case "f8":
			return [
				cond,
				extremum,
				(s) => ({
					t: "unary",
					op: s.draw(element(["neg", "abs", "sign"] as const)),
					a: s.draw(sub("f8"))
				}),
				(s) => ({ t: "tofloat", e: s.draw(sub(s.draw(element(["int", "f4"] as const)))) }),
				...(v === "query" ? [floatArith] : [])
			]
		case "f4":
			return [
				cond,
				extremum,
				(s) => ({ t: "unary", op: s.draw(element(["neg", "abs"] as const)), a: s.draw(sub("f4")) }),
				...(v === "query" ? [floatArith] : [])
			]
	}
}

/** A term of a sort, at most `depth` operations deep, in a vocabulary. */
export const termGen = (w: World, sort: Sort, depth: number, v: Vocabulary): Gen<NullTerm> =>
	depth <= 0
		? leafGen(w, sort, v)
		: weighted([
				[2, leafGen(w, sort, v)],
				[3, oneOf(stepsOf(w, sort, depth, v))]
			])

/**
 * A term of the exact sort itself, never an integer that meets it: what a narrowing's guard bounds. Its leaf is the
 * range's width where the row holds the range, and otherwise an integer leaf negated or made absolute.
 */
const exactGen = (w: World, depth: number, v: Vocabulary): Gen<NullTerm> =>
	depth > 0
		? oneOf(stepsOf(w, "exact", depth, v))
		: openRow(v)
			? () => ({ t: "endpoint", op: "width" })
			: (s) => ({
					t: "unary",
					op: s.draw(element(["neg", "abs"] as const)),
					a: s.draw(leafGen(w, "int", v))
				})

/**
 * An exact integer of sums, differences, negations and absolute values of integers, closed reads among them: one of
 * at most a few more digits than an integer, so a cast of it into a bigint is total.
 */
const additiveGen = (w: World, depth: number, v: Vocabulary): Gen<NullTerm> => {
	const operand: Gen<NullTerm> =
		depth <= 0 ? termGen(w, "int", 0, v) : additiveOrInt(w, depth - 1, v)
	return oneOf<NullTerm>([
		(s) => ({
			t: "arith",
			op: s.draw(element(["add", "sub"] as const)),
			a: s.draw(operand),
			b: s.draw(operand)
		}),
		(s) => ({ t: "unary", op: s.draw(element(["neg", "abs"] as const)), a: s.draw(operand) })
	])
}

const additiveOrInt = (w: World, depth: number, v: Vocabulary): Gen<NullTerm> =>
	weighted([
		[2, termGen(w, "int", depth, v)],
		[1, additiveGen(w, depth, v)]
	])

/** A term of exactly a sort: an exact integer's is never an integer that meets it. */
const strictGen = (w: World, sort: Sort, depth: number, v: Vocabulary): Gen<NullTerm> =>
	sort === "exact" ? exactGen(w, depth, v) : termGen(w, sort, depth, v)

/** Whether two values are one tree: arrays and records one item by item, every other value by Object.is. */
const oneTree = (a: unknown, b: unknown): boolean => {
	if (Arr.isArray(a) && Arr.isArray(b)) {
		return a.length === b.length && Arr.every(a, (item, i) => oneTree(item, b[i]))
	}
	if (Predicate.isObject(a) && Predicate.isObject(b)) {
		const keys = Rec.keys(a)
		return (
			keys.length === Rec.keys(b).length &&
			Arr.every(keys, (key) => Rec.has(b, key) && oneTree(a[key], b[key]))
		)
	}
	return Object.is(a, b)
}

/**
 * A leaf of a sort past its literal in a query's vocabulary, whose row holds one of every sort: a field, a closed read,
 * the range's width or a set's cardinality (leavesOf).
 */
const queryLeafGen = (w: World, sort: Sort): Gen<NullTerm> => {
	const [first, ...rest] = leavesOf(w, sort, "query")
	return first === undefined
		? assert.fail(`a query's vocabulary holds a leaf of ${sort} past its literal`)
		: weighted([first, ...rest])
}

/**
 * A term of `sort` compared with `a`, drawn by `drawn`: the one drawn, but in a query's vocabulary one other than `a`,
 * since a rule refuses a comparison or a BETWEEN of a term with itself, true or false of every row
 * (query/build/self-comparison.ts). Two terms are one term exactly where they are one tree (oneTree), as a term builds
 * the operation it names over its operands in order (build.ts buildTerm), a field its row's variable and a literal its
 * value at its sort. Where the drawn is `a`, it is a literal of the sort, or where `a` is a literal, a leaf past it.
 */
const apartGen =
	(w: World, sort: Sort, v: Vocabulary, a: NullTerm, drawn: Gen<NullTerm>): Gen<NullTerm> =>
	(s) => {
		const b = s.draw(drawn)
		return v !== "query" || !oneTree(a, b)
			? b
			: a.t === "lit"
				? s.draw(queryLeafGen(w, sort))
				: { t: "lit", literal: s.draw(literalGen(w, sort)) }
	}

/** The sorts a comparison draws, and the sort each meets on its other side. */
const comparedSorts: NonEmptyReadonlyArray<Sort> = [
	"int",
	"exact",
	"big",
	"num",
	"text",
	"code",
	"set",
	"bool",
	"f8",
	"f4"
]

/** A sort that meets `sort`: itself, or for an integer or a bigint, sometimes an exact integer. */
const partnerGen =
	(sort: Sort): Gen<Sort> =>
	(s) =>
		(sort === "int" || sort === "big") && s.draw(boolean)
			? "exact"
			: sort === "exact" && s.draw(boolean)
				? s.draw(element(["int", "big"] as const))
				: sort

/** The sorts a BETWEEN orders: every sort but a set and an exact integer. */
const orderedSorts = ["int", "big", "num", "text", "code", "bool", "f8", "f4"] as const

/** The sorts an IN tests. */
const listSorts: NonEmptyReadonlyArray<ListSort> = [
	"int",
	"exact",
	"big",
	"num",
	"text",
	"code",
	"f8",
	"f4"
]

/**
 * A query's one place for a concatenation: a side of an equality or inequality, which PostgreSQL decides without
 * building it.
 */
const concatCompareGen =
	(w: World, depth: number): Gen<Pred> =>
	(s) => ({
		p: "cmp",
		op: s.draw(element(["eq", "ne"] as const)),
		a: {
			t: "concat",
			a: s.draw(termGen(w, "text", depth, "query")),
			b: s.draw(termGen(w, "text", depth, "query"))
		},
		b: s.draw(termGen(w, "text", depth, "query"))
	})

/** The comparisons only a query's vocabulary holds: a concatenation beside an equality. */
const queryArms = (w: World, depth: number, v: Vocabulary): ReadonlyArray<Weighted<Pred>> =>
	v === "query" ? [[1, concatCompareGen(w, depth)]] : []

/** A presence's key, its flag terms at most `depth` deep. */
const hasKeyGen = (w: World, depth: number, v: Vocabulary): Gen<HasKey> => {
	const flag = termGen(w, "code", depth, v)
	return oneOf<HasKey>([
		(s) => ({ rel: "pick", key: s.draw(kindKeyGen(w)) }),
		(s) => ({ rel: "wt", flag: s.draw(flag) }),
		(s) => ({ rel: "next", from: s.draw(flag), to: s.draw(flag) })
	])
}

/**
 * A comparison, BETWEEN, IN or a presence whose terms are at most `depth` deep, in a query's vocabulary each
 * comparison's and BETWEEN's terms apart from its first (apartGen).
 */
const comparisonGen = (w: World, depth: number, v: Vocabulary): Gen<Pred> =>
	weighted([
		[1, (s): Pred => ({ p: "has", key: s.draw(hasKeyGen(w, depth, v)) })],
		[
			4,
			(s): Pred => {
				const sort = s.draw(element(comparedSorts))
				const other = s.draw(partnerGen(sort))
				const op = s.draw(
					element(
						sort === "set"
							? (["eq", "ne"] as const)
							: (["eq", "ne", "lt", "le", "gt", "ge"] as const)
					)
				)
				const a = s.draw(strictGen(w, sort, depth, v))
				return {
					p: "cmp",
					op,
					a,
					b: s.draw(apartGen(w, other, v, a, strictGen(w, other, depth, v)))
				}
			}
		],
		[
			1,
			(s): Pred => {
				const sort = s.draw(element(orderedSorts))
				const term = termGen(w, sort, depth, v)
				const a = s.draw(term)
				return {
					p: "between",
					a,
					lo: s.draw(apartGen(w, sort, v, a, term)),
					hi: s.draw(apartGen(w, sort, v, a, term))
				}
			}
		],
		[
			1,
			(s): Pred => {
				const sort = s.draw(element(listSorts))
				return s.draw(inGen(w, sort, s.draw(strictGen(w, sort, depth, v))))
			}
		],
		...queryArms(w, depth, v)
	])

const arrayOf =
	<A>(item: Gen<A>, max: number): Gen<ReadonlyArray<A>> =>
	(s) =>
		upTo(s.draw(int(0, max)), () => s.draw(item))

/** `a` IN a list of one to three values of its type (listLiteralGen). */
const inGen =
	(w: World, sort: ListSort, a: NullTerm): Gen<Pred> =>
	(s) => {
		const value = listLiteralGen(w, sort, a)
		return { p: "in", a, values: [s.draw(value), ...s.draw(arrayOf(value, 2))] }
	}

/** A predicate at most `depth` connectives deep over terms at most `depth` deep. */
export const predGen = (w: World, depth: number, v: Vocabulary): Gen<Pred> =>
	depth <= 0
		? comparisonGen(w, 0, v)
		: weighted([
				[3, comparisonGen(w, depth - 1, v)],
				[
					2,
					(s): Pred => ({
						p: s.draw(element(["and", "or"] as const)),
						args: [s.draw(predGen(w, depth - 1, v)), s.draw(predGen(w, depth - 1, v))]
					})
				],
				[1, (s): Pred => ({ p: "not", arg: s.draw(predGen(w, depth - 1, v)) })]
			])

/**
 * The sorts a generated field stores: each with a field type its term is typed at exactly. `num` is a numeric(3, 1),
 * so its terms are those typed at it: its field, its closed read, its literal, and their conditionals and extrema.
 */
export type StoredSort = "int" | "big" | "num" | "text" | "code" | "set" | "bool" | "f8" | "f4"

const storedSorts: NonEmptyReadonlyArray<StoredSort> = [
	"int",
	"big",
	"num",
	"text",
	"code",
	"set",
	"bool",
	"f8",
	"f4"
]

/** A numeric(3, 1) term: a leaf, or a conditional or an extremum of such. */
const storedNumGen = (w: World, depth: number): Gen<NullTerm> =>
	depth <= 0
		? leafGen(w, "num", "check")
		: weighted([
				[2, leafGen(w, "num", "check")],
				[
					1,
					(s): NullTerm => ({
						t: "cond",
						p: s.draw(predGen(w, depth - 1, "check")),
						a: s.draw(storedNumGen(w, depth - 1)),
						b: s.draw(storedNumGen(w, depth - 1))
					})
				],
				[
					1,
					(s): NullTerm => ({
						t: "extremum",
						op: "greatest",
						a: s.draw(storedNumGen(w, depth - 1)),
						b: s.draw(storedNumGen(w, depth - 1))
					})
				]
			])

/** A term a generated field of a stored sort holds, at most `depth` deep. */
const storedGen = (w: World, sort: StoredSort, depth: number): Gen<NullTerm> =>
	sort === "num" ? storedNumGen(w, depth) : termGen(w, sort, depth, "check")

/** The operator families, each judged by its own SQL semantics. */
export const families = [
	"compare",
	"between",
	"in",
	"connective",
	"not",
	"arith",
	"extremum",
	"cast",
	"text",
	"set",
	"range",
	"cond",
	"guard",
	"presence"
] as const
export type Family = (typeof families)[number]

/**
 * What a node decides that its operands alone do not spell: the empty set of a flag completed nowhere, a presence false
 * at a key no row holds, a guard's otherwise and a conditional's else.
 */
export type Decision =
	| "a set read at a flag completed nowhere is empty"
	| "a presence of a key no row holds is false"
	| "a guard takes its otherwise"
	| "a conditional takes its else"

/** What an evaluation notes of the nodes it evaluates: each node's family, and what it decided. */
export interface Trace {
	readonly reached: (family: Family) => void
	readonly decided: (decision: Decision) => void
}

/** A trace that notes nothing. */
export const silent: Trace = { reached: () => {}, decided: () => {} }

/**
 * A value of the model: an integer of any integer sort, and a numeric's tenths, as a bigint; a flag's code, a set's
 * mask of codes (bit `code` for each member) and a float as a number; a text; a boolean. A float's zero
 * keeps its sign, -0 a value of its own, as PostgreSQL computes it (float8um of 0 is -0) and grizzle stores, computes
 * and delivers it (scalar/values/float.ts), equal to 0 under every comparison (order).
 */
export type Val = bigint | number | string | boolean

const maskOf = (codes: ReadonlyArray<number>): number =>
	Arr.reduce(codes, 0, (mask, code) => mask | (1 << code))

/** A row field's value. */
const fieldValue = (item: Item, field: Field): Val => {
	switch (field) {
		case "n":
		case "m":
		case "d":
			return BigInt(item[field])
		case "t":
		case "b":
		case "flag":
		case "x":
		case "y":
			return item[field]
		case "flags":
			return maskOf(item.flags)
	}
}

/** A literal's value. */
const literalValue = (literal: Literal | ListLiteral): Val => {
	switch (literal.sort) {
		case "int":
		case "exact":
		case "big":
			return BigInt(literal.value)
		case "num":
			return BigInt(literal.tenths)
		case "text":
		case "bool":
		case "f8":
		case "f4":
			return literal.value
		case "code":
			return literal.code
		case "set":
			return maskOf(literal.codes)
	}
}

/** A Pick payload field's value. */
const payloadValue = (payload: Payload, field: PickField): Val =>
	field === "n" || field === "d" ? BigInt(payload[field]) : payload[field]

/**
 * The order of two values of one sort, PostgreSQL's: a text by its code points (every text of the language is ASCII),
 * and a float with NaN above every number and equal to itself.
 */
const order = (a: Val, b: Val): -1 | 0 | 1 =>
	typeof a === "number" && typeof b === "number" && (Number.isNaN(a) || Number.isNaN(b))
		? Number.isNaN(a) && Number.isNaN(b)
			? 0
			: Number.isNaN(a)
				? 1
				: -1
		: a < b
			? -1
			: a > b
				? 1
				: 0

/** A float operation's result at a float sort: rounded once to binary32 for a real, its zero's sign kept. */
export const floatOf = (sort: Sort, x: number): number => (sort === "f4" ? Math.fround(x) : x)

/**
 * IEEE 754's +, -, * and /, as grizzle's SQL computes them: a quotient by zero is an infinity of the dividend's sign,
 * and NaN over a zero or NaN dividend.
 */
const floatArithmetic = (op: "add" | "sub" | "mul" | "div", a: number, b: number): number => {
	switch (op) {
		case "add":
			return a + b
		case "sub":
			return a - b
		case "mul":
			return a * b
		case "div":
			return Num.divide(a, b).pipe(
				Option.getOrElse(() =>
					Number.isNaN(a) || a === 0
						? Number.NaN
						: a > 0
							? Number.POSITIVE_INFINITY
							: Number.NEGATIVE_INFINITY
				)
			)
	}
}

/** A float's negation, absolute value and sign, as float.c computes them: sign(NaN) is 0. */
const floatUnary = (op: "neg" | "abs" | "sign", a: number): number =>
	op === "neg" ? -a : op === "abs" ? Math.abs(a) : a > 0 ? 1 : a < 0 ? -1 : 0

const holdsOf = (op: CompareOp, o: -1 | 0 | 1): boolean => {
	switch (op) {
		case "eq":
			return o === 0
		case "ne":
			return o !== 0
		case "lt":
			return o < 0
		case "le":
			return o <= 0
		case "gt":
			return o > 0
		case "ge":
			return o >= 0
	}
}

/** A value of an integer or numeric sort, which the sorts of a well-sorted term guarantee. */
const asBig = (v: Val): bigint =>
	typeof v === "bigint" ? v : assert.fail(`an integer or a numeric's tenths, not ${String(v)}`)
/** A flag's code or a set's mask. */
const asNumber = (v: Val): number =>
	typeof v === "number" ? v : assert.fail(`a code or a mask, not ${String(v)}`)
/** A text. */
const asText = (v: Val): string =>
	typeof v === "string" ? v : assert.fail(`a text, not ${String(v)}`)

/** Truncated division and remainder, as PostgreSQL's div and mod over integers. */
const divide = (op: "div" | "mod", a: bigint, d: bigint): bigint => (op === "div" ? a / d : a % d)

/** The model's value of a term over a row, each node noting its family and what it decided. */
export const evalTerm = (w: World, item: Item, term: NullTerm, trace: Trace): Val => {
	const ev = (t: NullTerm): Val => evalTerm(w, item, t, trace)
	switch (term.t) {
		case "field":
			return fieldValue(item, term.field)
		case "lit":
			return literalValue(term.literal)
		case "at":
			return payloadValue(
				held(w.pick[term.key.k === "own" ? item.kind : term.key.code], "Pick"),
				term.field
			)
		case "weight":
			return BigInt(held(w.weight[asNumber(ev(term.flag))], "Wt"))
		case "succ":
			return held(w.succ[asNumber(ev(term.flag))], "Succ")
		case "singleton":
			trace.reached("set")
			return 1 << asNumber(ev(term.a))
		case "row": {
			const completions = w.next[asNumber(ev(term.flag))] ?? []
			if (completions.length === 0) {
				trace.decided("a set read at a flag completed nowhere is empty")
			}
			return maskOf(completions)
		}
		case "arith": {
			trace.reached("arith")
			const x = asBig(ev(term.a))
			const y = asBig(ev(term.b))
			return term.op === "add" ? x + y : term.op === "sub" ? x - y : x * y
		}
		case "farith":
			trace.reached("arith")
			return floatOf(
				sortOf(term),
				floatArithmetic(term.op, asNumber(ev(term.a)), asNumber(ev(term.b)))
			)
		case "tofloat": {
			trace.reached("cast")
			const e = ev(term.e)
			return typeof e === "bigint" ? Number(e) : asNumber(e)
		}
		case "unary": {
			trace.reached("arith")
			const a = ev(term.a)
			if (typeof a === "number") {
				return floatOf(sortOf(term), floatUnary(term.op, a))
			}
			const x = asBig(a)
			const unit = sortOf(term.a) === "num" ? 10n : 1n
			return term.op === "neg"
				? -x
				: term.op === "abs"
					? x < 0n
						? -x
						: x
					: x < 0n
						? -unit
						: x > 0n
							? unit
							: 0n
		}
		case "extremum": {
			trace.reached("extremum")
			const a = ev(term.a)
			const b = ev(term.b)
			const o = order(a, b)
			return term.op === "greatest" ? (o >= 0 ? a : b) : o <= 0 ? a : b
		}
		case "cond": {
			trace.reached("cond")
			const p = evalPred(w, item, term.p, trace)
			if (!p) {
				trace.decided("a conditional takes its else")
			}
			return ev(p ? term.a : term.b)
		}
		case "divide": {
			trace.reached("guard")
			const d = asBig(ev(term.d))
			if (d === 0n) {
				trace.decided("a guard takes its otherwise")
				return ev(term.o)
			}
			return divide(term.op, asBig(ev(term.a)), d)
		}
		case "narrow": {
			trace.reached("guard")
			const x = asBig(ev(term.e))
			if (x >= BigInt(-narrowBound) && x <= BigInt(narrowBound)) {
				return x
			}
			trace.decided("a guard takes its otherwise")
			return ev(term.o)
		}
		case "widen":
			trace.reached("cast")
			return ev(term.e)
		case "concat":
			trace.reached("text")
			return `${asText(ev(term.a))}${asText(ev(term.b))}`
		case "charLength":
			trace.reached("text")
			return BigInt(asText(ev(term.a)).length)
		case "affix": {
			trace.reached("text")
			const a = asText(ev(term.a))
			const b = asText(ev(term.b))
			return term.op === "startsWith" ? Str.startsWith(b)(a) : Str.endsWith(b)(a)
		}
		case "setop": {
			trace.reached("set")
			const x = asNumber(ev(term.a))
			const y = asNumber(ev(term.b))
			return term.op === "union" ? x | y : term.op === "intersection" ? x & y : x & ~y
		}
		case "card": {
			trace.reached("set")
			const a = asNumber(ev(term.a))
			return BigInt(Arr.filter(codesBelow(w.flags), (code) => ((a >> code) & 1) === 1).length)
		}
		case "settest": {
			trace.reached("set")
			const x = asNumber(ev(term.a))
			const y = asNumber(ev(term.b))
			return term.op === "subset" ? (x & ~y) === 0 : (x & y) === 0
		}
		case "endpoint": {
			trace.reached("range")
			const [start, end] = item.s
			return BigInt(term.op === "lower" ? start : term.op === "upper" ? end : end - start)
		}
	}
}

/**
 * A closed relation's row at a key a read takes, which the world holds at every key of its rosters (World), so its
 * absence is a world built against the language, never a value.
 */
const held = <A>(row: A | undefined, relation: string): A =>
	row ?? assert.fail(`${relation} holds a row at every key a read of it takes`)

/** A presence's truth at a row: whether its relation holds the key, false where none does. */
const heldOf = (w: World, item: Item, key: HasKey, trace: Trace): boolean => {
	const code = (t: NullTerm): number => asNumber(evalTerm(w, item, t, trace))
	trace.reached("presence")
	const holds = ((): boolean => {
		switch (key.rel) {
			case "pick":
				return w.pick[key.key.k === "own" ? item.kind : key.key.code] !== undefined
			case "wt":
				return w.weight[code(key.flag)] !== undefined
			case "next":
				return w.next[code(key.from)]?.includes(code(key.to)) === true
		}
	})()
	if (!holds) {
		trace.decided("a presence of a key no row holds is false")
	}
	return holds
}

/** The model's truth of a predicate over a row, each node noting its family and what it decided. */
export const evalPred = (w: World, item: Item, pred: Pred, trace: Trace): boolean => {
	const ev = (t: NullTerm): Val => evalTerm(w, item, t, trace)
	switch (pred.p) {
		case "has":
			return heldOf(w, item, pred.key, trace)
		case "cmp":
			trace.reached("compare")
			return holdsOf(pred.op, order(ev(pred.a), ev(pred.b)))
		case "between": {
			trace.reached("between")
			const a = ev(pred.a)
			const above = order(a, ev(pred.lo)) >= 0
			const below = order(a, ev(pred.hi)) <= 0
			return above && below
		}
		case "in": {
			trace.reached("in")
			const a = ev(pred.a)
			return Arr.some(pred.values, (v) => order(a, literalValue(v)) === 0)
		}
		case "and":
		case "or": {
			trace.reached("connective")
			const x = evalPred(w, item, pred.args[0], trace)
			const y = evalPred(w, item, pred.args[1], trace)
			return pred.p === "and" ? x && y : x || y
		}
		case "not":
			trace.reached("not")
			return !evalPred(w, item, pred.arg, trace)
	}
}

/** A numeric's tenths as PostgreSQL prints a numeric(3, 1). */
export const tenthsText = (tenths: number): string =>
	`${tenths < 0 ? "-" : ""}${Math.floor(Math.abs(tenths) / 10)}.${Math.abs(tenths) % 10}`

/** A set's mask as a bit string of `flags` bits, bit `code` at position `code`. */
const maskBits = (mask: number, flags: number): string =>
	Arr.join(
		Arr.map(codesBelow(flags), (code) => (((mask >> code) & 1) === 1 ? "1" : "0")),
		""
	)

/** A set's codes as a bit string of `flags` bits. */
const codesBits = (codes: ReadonlyArray<number>, flags: number): string =>
	maskBits(maskOf(codes), flags)

/** A text in plain SQL: the language's texts hold no quote. */
export const textSql = (text: string): string => `'${text}'::text`

/** A literal in plain SQL. */
const literalSql = (w: World, literal: Literal | ListLiteral): string => {
	switch (literal.sort) {
		case "int":
			return `(${literal.value})::integer`
		case "exact":
		case "big":
			return `(${literal.value})::bigint`
		case "num":
			return `(${tenthsText(literal.tenths)})::numeric`
		case "text":
			return textSql(literal.value)
		case "code":
			return `(${literal.code})::integer`
		case "set":
			return `B'${codesBits(literal.codes, w.flags)}'`
		case "bool":
			return literal.value ? "true" : "false"
		case "f8":
		case "f4":
			return floatSql(literal.value, literal.sort)
	}
}

/** A float as PostgreSQL reads it at a float sort, its special values by name. */
const floatSql = (x: number, sort: FloatSort): string => {
	const type = floatType(sort)
	return Number.isNaN(x)
		? `'NaN'::${type}`
		: x === Number.POSITIVE_INFINITY
			? `'Infinity'::${type}`
			: x === Number.NEGATIVE_INFINITY
				? `'-Infinity'::${type}`
				: `(${x})::${type}`
}

const floatType = (sort: FloatSort): string => (sort === "f8" ? "float8" : "real")

/** A term's float sort, which its typing guarantees where the term is a float operation's operand. */
const floatSortOf = (term: NullTerm): FloatSort => {
	const sort = sortOf(term)
	return sort === "f8" || sort === "f4" ? sort : assert.fail(`a float term, not one of ${sort}`)
}

/**
 * A term in plain SQL over the world's relations as values (worldSql) and the row `r`, written from the language's
 * meaning alone: a closed read is a scalar subquery; integers compute as numeric; a set is a bit
 * string, bit `code` at position `code`; a guard is a CASE.
 */
const termSql = (w: World, term: NullTerm): string => {
	const sql = (t: NullTerm): string => termSql(w, t)
	switch (term.t) {
		case "field":
			return `r.${term.field}`
		case "lit":
			return literalSql(w, term.literal)
		case "at":
			return `(SELECT p.${term.field} FROM pick p WHERE p.kind = ${term.key.k === "own" ? "r.kind" : `${term.key.code}`})`
		case "weight":
			return `(SELECT x.w FROM wt x WHERE x.flag = ${sql(term.flag)})`
		case "row":
			return `(SELECT x.bits FROM nxt x WHERE x.flag = ${sql(term.flag)})`
		case "succ":
			return `(SELECT x.target FROM succ x WHERE x.flag = ${sql(term.flag)})`
		case "singleton":
			return `set_bit(B'${maskBits(0, w.flags)}', ${sql(term.a)}, 1)`
		case "arith":
			return `((${sql(term.a)})::numeric ${term.op === "add" ? "+" : term.op === "sub" ? "-" : "*"} (${sql(term.b)})::numeric)`
		case "unary": {
			const operand = sortOf(term.a)
			const cast = operand === "f8" || operand === "f4" ? "" : "::numeric"
			return term.op === "neg"
				? `(-(${sql(term.a)})${cast})`
				: `${term.op}((${sql(term.a)})${cast})`
		}
		case "farith": {
			const a = sql(term.a)
			const b = sql(term.b)
			const type = floatType(floatSortOf(term))
			return term.op === "div"
				? `(CASE WHEN (${b}) = 0 THEN CASE WHEN (${a}) = 'NaN'::${type} OR (${a}) = 0 THEN 'NaN'::${type} WHEN (${a}) > 0 THEN 'Infinity'::${type} ELSE '-Infinity'::${type} END ELSE (${a}) / (${b}) END)`
				: `((${a}) ${term.op === "add" ? "+" : term.op === "sub" ? "-" : "*"} (${b}))`
		}
		case "tofloat":
			return `(${sql(term.e)})::float8`
		case "extremum":
			return `${term.op === "greatest" ? "GREATEST" : "LEAST"}(${sql(term.a)}, ${sql(term.b)})`
		case "cond":
			return `(CASE WHEN ${predSql(w, term.p)} THEN ${sql(term.a)} ELSE ${sql(term.b)} END)`
		case "divide":
			return `(CASE WHEN (${sql(term.d)}) <> 0 THEN ${term.op}((${sql(term.a)})::numeric, (${sql(term.d)})::numeric) ELSE (${sql(term.o)})::numeric END)`
		case "narrow":
			return `(CASE WHEN (${sql(term.e)}) BETWEEN -${narrowBound} AND ${narrowBound} THEN (${sql(term.e)})::numeric ELSE (${sql(term.o)})::numeric END)`
		case "widen":
			return `(${sql(term.e)})::bigint`
		case "concat":
			return `((${sql(term.a)}) || (${sql(term.b)}))`
		case "charLength":
			return `char_length(${sql(term.a)})`
		case "affix":
			return term.op === "startsWith"
				? `starts_with(${sql(term.a)}, ${sql(term.b)})`
				: `(right(${sql(term.a)}, char_length(${sql(term.b)})) = (${sql(term.b)}))`
		case "setop":
			return term.op === "union"
				? `((${sql(term.a)}) | (${sql(term.b)}))`
				: term.op === "intersection"
					? `((${sql(term.a)}) & (${sql(term.b)}))`
					: `((${sql(term.a)}) & ~(${sql(term.b)}))`
		case "card":
			return `bit_count(${sql(term.a)})`
		case "settest":
			return term.op === "subset"
				? `(((${sql(term.a)}) & ~(${sql(term.b)})) = B'${maskBits(0, w.flags)}')`
				: `(((${sql(term.a)}) & (${sql(term.b)})) = B'${maskBits(0, w.flags)}')`
		case "endpoint":
			return term.op === "lower"
				? "lower(r.s)"
				: term.op === "upper"
					? "upper(r.s)"
					: "(upper(r.s) - lower(r.s))"
	}
}

const compareSql: Readonly<Record<CompareOp, string>> = {
	eq: "=",
	ne: "<>",
	lt: "<",
	le: "<=",
	gt: ">",
	ge: ">="
}

/**
 * A presence in plain SQL from its meaning alone: whether its relation's rows hold the key, Next's as the bit of the
 * key's last flag among its first flag's completions.
 */
const hasSql = (w: World, key: HasKey): string => {
	switch (key.rel) {
		case "pick":
			return `(EXISTS (SELECT FROM pick p WHERE p.kind = ${key.key.k === "own" ? "r.kind" : `${key.key.code}`}))`
		case "wt":
			return `(EXISTS (SELECT FROM wt x WHERE x.flag = (${termSql(w, key.flag)})))`
		case "next":
			return `(EXISTS (SELECT FROM nxt x WHERE x.flag = (${termSql(w, key.from)}) AND get_bit(x.bits, (${termSql(w, key.to)})) = 1))`
	}
}

/** A predicate in plain SQL. */
const predSql = (w: World, pred: Pred): string => {
	switch (pred.p) {
		case "has":
			return hasSql(w, pred.key)
		case "cmp":
			return `((${termSql(w, pred.a)}) ${compareSql[pred.op]} (${termSql(w, pred.b)}))`
		case "between":
			return `((${termSql(w, pred.a)}) BETWEEN (${termSql(w, pred.lo)}) AND (${termSql(w, pred.hi)}))`
		case "in":
			return `((${termSql(w, pred.a)}) IN (${Arr.join(
				Arr.map(pred.values, (v) => literalSql(w, v)),
				", "
			)}))`
		case "and":
		case "or":
			return `((${predSql(w, pred.args[0])}) ${pred.p === "and" ? "AND" : "OR"} (${predSql(w, pred.args[1])}))`
		case "not":
			return `(NOT (${predSql(w, pred.arg)}))`
	}
}

/** A term's value as text PostgreSQL prints for the model to read (parseAnswer): a numeric as its tenths. */
export const answerSql = (w: World, term: NullTerm): string => {
	const sql = termSql(w, term)
	switch (sortOf(term)) {
		case "int":
		case "exact":
		case "big":
			return `(${sql})::bigint::text`
		case "num":
			return `((${sql}) * 10)::bigint::text`
		case "text":
			return `(${sql})`
		case "code":
		case "set":
		case "bool":
		case "f8":
		case "f4":
			return `(${sql})::text`
	}
}

/** A predicate's truth as text PostgreSQL prints. */
export const truthSql = (w: World, pred: Pred): string => `(${predSql(w, pred)})::text`

/** The value of a term PostgreSQL printed (answerSql), which no term of the language leaves NULL. */
export const parseAnswer = (sort: Sort, text: unknown): Val => {
	if (typeof text !== "string") {
		return assert.fail(`PostgreSQL prints a value of ${sort}, not ${String(text)}`)
	}
	switch (sort) {
		case "int":
		case "exact":
		case "big":
		case "num":
			return BigInt(text)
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

/** A predicate's truth PostgreSQL printed (truthSql). */
export const parseTruth = (text: unknown): boolean =>
	text === "true"
		? true
		: text === "false"
			? false
			: assert.fail(`PostgreSQL prints a truth, not ${String(text)}`)

const valuesCte = (
	name: string,
	columns: string,
	rows: ReadonlyArray<string>,
	empty: string
): string =>
	rows.length === 0
		? `${name}(${columns}) AS (SELECT ${empty} WHERE false)`
		: `${name}(${columns}) AS (VALUES ${Arr.join(rows, ", ")})`

/** A row's columns, in the order worldSql's `items` lists them: its id and the fields of an Item (build.ts itemFields). */
export const itemColumns = [
	"id",
	"kind",
	"flag",
	"flags",
	"n",
	"m",
	"d",
	"t",
	"b",
	"x",
	"y",
	"s"
] as const
type ItemColumn = (typeof itemColumns)[number]

/** A row's values in plain SQL, each by its column. */
export const itemValues = (
	w: World,
	id: number,
	item: Item
): Readonly<Record<ItemColumn, string>> => ({
	id: `${id}`,
	kind: `${item.kind}`,
	flag: `${item.flag}`,
	flags: `B'${codesBits(item.flags, w.flags)}'`,
	n: `${item.n}`,
	m: `${item.m}`,
	d: `(${tenthsText(item.d)})::numeric`,
	t: textSql(item.t),
	b: item.b ? "true" : "false",
	x: floatSql(item.x, "f8"),
	y: floatSql(item.y, "f4"),
	s: `int4range(${item.s[0]}, ${item.s[1]})`
})

const itemSql = (w: World, id: number, item: Item): string => {
	const values = itemValues(w, id, item)
	return `(${Arr.join(
		Arr.map(itemColumns, (column) => values[column]),
		", "
	)})`
}

/** The world's closed relations as values (pick, wt, succ, nxt) and `rows` as items, each row under its id. */
const worldWith = (w: World, rows: ReadonlyArray<readonly [id: number, item: Item]>): string => {
	const pick = valuesCte(
		"pick",
		"kind, flag, n, d, t, b, x, y",
		Arr.map(
			w.pick,
			(payload, kind) =>
				`(${kind}, ${payload.flag}, ${payload.n}, (${tenthsText(payload.d)})::numeric, ${textSql(payload.t)}, ${payload.b ? "true" : "false"}, ${floatSql(payload.x, "f8")}, ${floatSql(payload.y, "f4")})`
		),
		"0, 0, 0, 0::numeric, ''::text, false, 0::float8, 0::real"
	)
	const wt = valuesCte(
		"wt",
		"flag, w",
		Arr.map(w.weight, (weight, flag) => `(${flag}, ${weight})`),
		"0, 0"
	)
	const succ = valuesCte(
		"succ",
		"flag, target",
		Arr.map(w.succ, (target, flag) => `(${flag}, ${target})`),
		"0, 0"
	)
	const nxt = valuesCte(
		"nxt",
		"flag, bits",
		Arr.map(w.next, (completions, flag) => `(${flag}, B'${codesBits(completions, w.flags)}')`),
		`0, B'${maskBits(0, w.flags)}'`
	)
	const items = valuesCte(
		"items",
		Arr.join(itemColumns, ", "),
		Arr.map(rows, ([id, item]) => itemSql(w, id, item)),
		`0, 0, 0, B'${maskBits(0, w.flags)}', 0, 0, 0::numeric, ''::text, false, 0::float8, 0::real, int4range(0, 1)`
	)
	return `WITH ${pick}, ${wt}, ${succ}, ${nxt}, ${items}`
}

/**
 * One SELECT that evaluates `columns` at every row of `rows`, each row `r` under its id: the world's closed relations
 * as values (pick, wt, nxt), each column a text PostgreSQL prints (answerSql, truthSql).
 */
export const worldSql = (
	w: World,
	rows: ReadonlyArray<readonly [id: number, item: Item]>,
	columns: NonEmptyReadonlyArray<string>
): string =>
	`${worldWith(w, rows)} SELECT r.id::text, ${Arr.join(columns, ", ")} FROM items r ORDER BY r.id`

/** One SELECT of the ids of the rows of `rows` that `WHERE` a predicate keeps: those it is true at, in order. */
export const selectedSql = (
	w: World,
	rows: ReadonlyArray<readonly [id: number, item: Item]>,
	pred: Pred
): string =>
	`${worldWith(w, rows)} SELECT r.id::text FROM items r WHERE ${predSql(w, pred)} ORDER BY r.id`

/**
 * One SELECT of a predicate's truth at every row of Pick, each under its kind's code, in order: a selection of Pick as
 * PostgreSQL's WHERE reads it, over Pick's own row, which holds every column the closed vocabulary reads.
 */
export const pickTruthSql = (w: World, pred: Pred): string =>
	`${worldWith(w, [])} SELECT r.kind::text, ${truthSql(w, pred)} FROM pick r ORDER BY r.kind`

/**
 * A world with two kinds and two flags at least, Pick's flag f0 at its first kind and f1 at its last: a row written at
 * every kind is kept by a selection of the flag its kind picks (firstKindPred) at the first and left out at the last,
 * under one integer.
 */
export const twoKindWorld = (w: World): World => {
	const kinds = Math.max(2, w.kinds)
	const flags = Math.max(2, w.flags)
	const payload = (kind: number): Payload => {
		const drawn = w.pick[kind] ?? w.pick[0] ?? { flag: 0, n: 0, d: 0, t: "", b: false, x: 0, y: 0 }
		return {
			...drawn,
			flag: kind === 0 ? 0 : kind === kinds - 1 ? 1 : drawn.flag
		}
	}
	return {
		kinds,
		flags,
		pick: upTo(kinds, payload),
		weight: upTo(flags, (flag) => w.weight[flag] ?? 0),
		succ: upTo(flags, (flag) => w.succ[flag] ?? 0),
		next: upTo(flags, (flag) => w.next[flag] ?? []),
		allowed: upTo(kinds, (kind) => w.allowed[kind] ?? [])
	}
}

/** A selection true at a row whose kind picks f0 and false at one whose kind picks another flag. */
export const firstKindPred: Pred = {
	p: "cmp",
	op: "eq",
	a: { t: "at", field: "flag", key: { k: "own" } },
	b: { t: "lit", literal: { sort: "code", code: 0 } }
}

/** A comparison operator over a sort: a set's equality alone. */
const compareOpGen = (sort: Sort): Gen<CompareOp> =>
	element(
		sort === "set" ? (["eq", "ne"] as const) : (["eq", "ne", "lt", "le", "gt", "ge"] as const)
	)

/** A comparison of a term with a drawn term of its own sort, apart from it in a query (apartGen). */
const comparedWith =
	(w: World, term: NullTerm, v: OpenVocabulary): Gen<Pred> =>
	(s) => {
		const sort = sortOf(term)
		return {
			p: "cmp",
			op: s.draw(compareOpGen(sort)),
			a: term,
			b: s.draw(apartGen(w, sort, v, term, strictGen(w, sort, 1, v)))
		}
	}

/** An operand of an aimed node: a term of exactly a sort, at most one operation deep. */
const operandGen = (w: World, sort: Sort, v: OpenVocabulary): Gen<NullTerm> =>
	strictGen(w, sort, 1, v)

/** A comparison of two drawn terms of a drawn sort. */
const drawnCompare =
	(w: World, v: OpenVocabulary): Gen<Pred> =>
	(s) =>
		s.draw(comparedWith(w, s.draw(operandGen(w, s.draw(element(comparedSorts)), v)), v))

/**
 * A predicate built around a node of `family` over drawn operands, in a query a comparison's and a BETWEEN's terms
 * apart from its first (apartGen).
 */
export const aimedPredGen = (w: World, family: Family, v: OpenVocabulary): Gen<Pred> => {
	switch (family) {
		case "compare":
			return drawnCompare(w, v)
		case "between":
			return (s) => {
				const sort = s.draw(element(orderedSorts))
				const term = termGen(w, sort, 1, v)
				const a = s.draw(term)
				return {
					p: "between",
					a,
					lo: s.draw(apartGen(w, sort, v, a, term)),
					hi: s.draw(apartGen(w, sort, v, a, term))
				}
			}
		case "in":
			return (s) => {
				const sort = s.draw(element(listSorts))
				return s.draw(inGen(w, sort, s.draw(operandGen(w, sort, v))))
			}
		case "presence":
			return (s) => ({ p: "has", key: s.draw(hasKeyGen(w, 1, v)) })
		case "connective":
			return (s) => ({
				p: s.draw(element(["and", "or"] as const)),
				args: [s.draw(drawnCompare(w, v)), s.draw(predGen(w, 1, v))]
			})
		case "not":
			return (s) => ({ p: "not", arg: s.draw(drawnCompare(w, v)) })
		case "arith":
		case "extremum":
		case "cast":
		case "text":
		case "set":
		case "range":
		case "cond":
		case "guard":
			return (s) => s.draw(comparedWith(w, s.draw(aimedTermGen(w, family, v)), v))
	}
}

/** A term built around a node of `family` over drawn operands. */
const aimedTermGen = (w: World, family: Family, v: OpenVocabulary): Gen<NullTerm> => {
	const int1 = termGen(w, "int", 1, v)
	const operand = (sort: Sort): Gen<NullTerm> => operandGen(w, sort, v)
	switch (family) {
		case "arith": {
			const exact: Gen<NullTerm> = (s) => ({
				t: "arith",
				op: s.draw(element(["add", "sub", "mul"] as const)),
				a: s.draw(int1),
				b: s.draw(int1)
			})
			const float: Gen<NullTerm> = (s) => {
				const sort = s.draw(element(["f8", "f4"] as const))
				const zero: NullTerm = { t: "lit", literal: { sort, value: 0 } }
				return {
					t: "farith",
					op: s.draw(element(["add", "sub", "mul", "div"] as const)),
					a: s.draw(operand(sort)),
					b: s.draw(boolean) ? zero : s.draw(operand(sort))
				}
			}
			return v === "query" ? oneOf<NullTerm>([exact, float]) : exact
		}
		case "extremum":
			return (s) => {
				const sort = s.draw(element(["int", "num", "text", "code", "bool", "f8", "f4"] as const))
				return {
					t: "extremum",
					op: v === "query" && s.draw(boolean) ? "least" : "greatest",
					a: s.draw(operand(sort)),
					b: s.draw(operand(sort))
				}
			}
		case "cast":
			return oneOf<NullTerm>([
				(s) => ({ t: "widen", e: s.draw(int1) }),
				(s) => ({ t: "tofloat", e: s.draw(operand(s.draw(element(["int", "f4"] as const)))) })
			])
		case "text": {
			const affix: Gen<NullTerm> = (s) => ({
				t: "affix",
				op: s.draw(element(["startsWith", "endsWith"] as const)),
				a: s.draw(operand("text")),
				b: s.draw(operand("text"))
			})
			return v === "query"
				? affix
				: oneOf<NullTerm>([
						(s) => ({ t: "concat", a: s.draw(operand("text")), b: s.draw(operand("text")) }),
						(s) => ({ t: "charLength", a: s.draw(operand("text")) }),
						affix
					])
		}
		case "set":
			return oneOf<NullTerm>([
				(s) => ({
					t: "setop",
					op: s.draw(element(["union", "intersection", "difference"] as const)),
					a: s.draw(operand("set")),
					b: s.draw(operand("set"))
				}),
				(s) => ({ t: "card", a: s.draw(operand("set")) }),
				(s) => ({ t: "singleton", a: s.draw(operand("code")) }),
				(s) => ({
					t: "settest",
					op: s.draw(element(["subset", "disjoint"] as const)),
					a: s.draw(operand("set")),
					b: s.draw(operand("set"))
				})
			])
		case "range":
			return (s) => ({
				t: "extremum",
				op: "greatest",
				a: { t: "endpoint", op: s.draw(element(["lower", "upper"] as const)) },
				b: s.draw(int1)
			})
		case "cond":
			return (s) => ({ t: "cond", p: s.draw(drawnCompare(w, v)), a: s.draw(int1), b: s.draw(int1) })
		case "guard":
			return oneOf<NullTerm>([
				(s) => {
					const op = s.draw(element(["div", "mod"] as const))
					return {
						t: "divide",
						op,
						a: s.draw(int1),
						d: s.draw(int1),
						o: s.draw(op === "div" ? exactGen(w, 1, v) : int1)
					}
				},
				(s) => ({ t: "narrow", e: s.draw(exactGen(w, 1, v)), o: s.draw(int1) })
			])
		case "compare":
		case "between":
		case "in":
		case "connective":
		case "not":
		case "presence":
			return (s) => ({
				t: "cond",
				p: s.draw(aimedPredGen(w, family, v)),
				a: s.draw(int1),
				b: s.draw(int1)
			})
	}
}

/** A generated field's sort and term. */
export interface Stored {
	readonly sort: StoredSort
	readonly term: NullTerm
}

/** The stored sort of a term an aim built, where a generated field stores it: never an exact integer. */
const storedOf = (term: NullTerm, otherwise: NullTerm): Stored => {
	const sort = sortOf(term)
	return sort === "exact"
		? { sort: "int", term: { t: "narrow", e: term, o: otherwise } }
		: { sort, term }
}

/** A generated field built around a node of `family` over drawn operands. */
export const aimedStoredGen =
	(w: World, family: Family): Gen<Stored> =>
	(s) => {
		const term = s.draw(aimedTermGen(w, family, "check"))
		return term.t === "extremum" && sortOf(term) === "num"
			? { sort: "num", term: { ...term, b: s.draw(storedNumGen(w, 1)) } }
			: storedOf(term, s.draw(termGen(w, "int", 1, "check")))
	}

/** A generated field of a drawn stored sort. */
export const storedFieldGen =
	(w: World): Gen<Stored> =>
	(s) => {
		const sort = s.draw(element(storedSorts))
		return { sort, term: s.draw(storedGen(w, sort, 2)) }
	}
