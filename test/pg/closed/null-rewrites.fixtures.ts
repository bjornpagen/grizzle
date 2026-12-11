/** What the properties of null-rewrites.test.ts read: its spaces, models and helpers. */

import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert, defined } from "@bjornpagen/testing/assert"
import {
	array,
	boolean,
	element,
	type Gen,
	int,
	oneOf,
	weighted,
	type Steered
} from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, Result, String as Str } from "effect"
import { Db } from "#adapter/public/db.ts"
import type { WriteOutcome } from "#compiler/live/index.ts"
import { ChangeSet, type Law } from "#compiler/public/changeset.ts"
import { Logic, Num, Text, Type } from "#compiler/public/compute.ts"
import { closedId, generated, float8, int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	check,
	closed,
	contained,
	key,
	on,
	relation,
	type RelationName,
	schema,
	select
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import type { PredicateLike, Term } from "#compiler/types/core/phantom.ts"
import { writeAnswerOf, listedRows, type WriteAnswer } from "#test/support/calls.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { installed } from "#test/support/pg/reads/support.ts"
import { refusedLaws } from "#test/support/refused.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { upTo } from "#test/support/up-to.ts"
import { withLayer } from "#test/support/with-layer.ts"

const kindOf = (code: number): string => `k${code}`

/** A text over the letters a and b, of up to three: "", "a", "b", "aa", …, by index. */
const textAt = (i: number): string =>
	i === 0 ? "" : `${textAt(Math.floor((i - 1) / 2))}${i % 2 === 1 ? "a" : "b"}`

const textGen: Gen<string> = (s) => textAt(s.draw(int(0, 14)))

type Operand =
	| { readonly kind: "row" }
	| { readonly kind: "pick" }
	| { readonly kind: "pickAt"; readonly handle: number }
	| { readonly kind: "literal"; readonly text: string }

/**
 * A match's pattern, never the row's own text: a literal, or Pick's pattern at the row's kind or a written handle, a
 * value the schema states when it compiles.
 */
type PatternOperand = Exclude<Operand, { readonly kind: "row" }>

type Pred =
	| {
			readonly kind: "concat"
			readonly ne: boolean
			readonly mirrored: boolean
			readonly head: Operand
			readonly tail: string
			readonly whole: Operand
	  }
	| { readonly kind: "startsWith" | "endsWith"; readonly a: Operand; readonly b: Operand }
	| { readonly kind: "matches"; readonly subject: Operand; readonly pattern: PatternOperand }
	| { readonly kind: "between"; readonly a: Operand; readonly low: Operand; readonly high: Operand }
	| { readonly kind: "in"; readonly a: Operand; readonly values: NonEmptyReadonlyArray<string> }
	| { readonly kind: "negative" }
	| { readonly kind: "and" | "or"; readonly args: readonly [Pred, Pred] }
	| { readonly kind: "not"; readonly arg: Pred }

interface Item {
	readonly kind: number
	readonly t: string
	readonly x: number
	readonly n: number
	readonly m: number
}

interface Picked {
	readonly t: string
	readonly f: number
}

/**
 * A case: the roster's size; Pick's text and double at every kind, so each read of it, at the row's kind or at a written
 * handle, is at a key Pick is proved to hold (C.at is total); Allowed's kinds; each position's predicate; and the rows.
 */
interface RewriteCase {
	readonly kinds: number
	readonly pick: NonEmptyReadonlyArray<Picked>
	readonly allowed: ReadonlyArray<boolean>
	readonly checked: Pred
	readonly generated: Pred
	readonly contained: Pred
	readonly keyed: Pred
	readonly queried: Pred
	readonly items: NonEmptyReadonlyArray<Item>
}

/** Doubles from -2 to 2 by halves: zeros, signs and fractions for a division. */
const doubleGen: Gen<number> = (s) => s.draw(int(-4, 4)) / 2

/** Each form of operand, drawn over a roster of `kinds` handles. */
const operandForms = (kinds: number) =>
	({
		row: (): Operand => ({ kind: "row" }),
		pick: (): Operand => ({ kind: "pick" }),
		pickAt: (s): Operand => ({ kind: "pickAt", handle: s.draw(int(0, kinds - 1)) }),
		literal: (s): Operand => ({ kind: "literal", text: s.draw(textGen) })
	}) as const satisfies Readonly<Record<Operand["kind"], Gen<Operand>>>

const operandGen = (kinds: number): Gen<Operand> => {
	const form = operandForms(kinds)
	return oneOf<Operand>([form.row, form.pick, form.pickAt, form.literal])
}

/** Whether two operands are one term, which every row gives one value: one form, at one handle or of one text. */
const sameOperand = (a: Operand, b: Operand): boolean => {
	switch (a.kind) {
		case "row":
		case "pick":
			return b.kind === a.kind
		case "pickAt":
			return b.kind === "pickAt" && b.handle === a.handle
		case "literal":
			return b.kind === "literal" && b.text === a.text
	}
}

/**
 * A bound of a query's BETWEEN of `a`: an operand other than `a`, since a rule refuses a term between bounds one of
 * which is itself, true or false of every row (query/build/self-comparison.ts). It is the operand drawn, or where that
 * is `a`, one of another form.
 */
const queryBoundGen =
	(kinds: number, a: Operand): Gen<Operand> =>
	(s) => {
		const drawn = s.draw(operandGen(kinds))
		if (!sameOperand(drawn, a)) {
			return drawn
		}
		const form = operandForms(kinds)
		switch (a.kind) {
			case "row":
				return s.draw(oneOf<Operand>([form.pick, form.pickAt, form.literal]))
			case "pick":
				return s.draw(oneOf<Operand>([form.row, form.pickAt, form.literal]))
			case "pickAt":
				return s.draw(oneOf<Operand>([form.row, form.pick, form.literal]))
			case "literal":
				return s.draw(oneOf<Operand>([form.row, form.pick, form.pickAt]))
		}
	}

/**
 * A pattern operand, never the row's own text: a literal, or Pick's pattern at the row's kind or a written handle, since
 * a pattern must take a value the schema states when it compiles.
 */
const patternGen = (kinds: number): Gen<PatternOperand> =>
	oneOf<PatternOperand>([
		() => ({ kind: "pick" }),
		(s) => ({ kind: "pickAt", handle: s.draw(int(0, kinds - 1)) }),
		(s) => ({ kind: "literal", text: s.draw(textGen) })
	])

/** A predicate of up to `depth` connectives; a BETWEEN in a query (`inQuery`) bounds its operand by two others (queryBoundGen). */
const predGen = (kinds: number, depth: number, inQuery: boolean): Gen<Pred> => {
	const operand = operandGen(kinds)
	const leaves: NonEmptyReadonlyArray<Gen<Pred>> = [
		(s) => ({
			kind: "concat",
			ne: s.draw(boolean),
			mirrored: s.draw(boolean),
			head: s.draw(operand),
			tail: s.draw(textGen),
			whole: s.draw(operand)
		}),
		(s) => ({
			kind: s.draw(element(["startsWith", "endsWith"] as const)),
			a: s.draw(operand),
			b: s.draw(operand)
		}),
		(s) => ({
			kind: "matches",
			subject: s.draw(operand),
			pattern: s.draw(patternGen(kinds))
		}),
		(s) => {
			const a = s.draw(operand)
			const bound = inQuery ? queryBoundGen(kinds, a) : operand
			return { kind: "between", a, low: s.draw(bound), high: s.draw(bound) }
		},
		(s) => ({
			kind: "in",
			a: s.draw(operand),
			values: [s.draw(textGen), ...s.draw(array(textGen, { min: 0, max: 2 }))]
		}),
		...(inQuery ? [(): Pred => ({ kind: "negative" })] : [])
	]
	const leaf = oneOf<Pred>(leaves)
	return depth === 0
		? leaf
		: weighted<Pred>([
				[2, leaf],
				[
					1,
					(s) => ({
						kind: s.draw(element(["and", "or"] as const)),
						args: [
							s.draw(predGen(kinds, depth - 1, inQuery)),
							s.draw(predGen(kinds, depth - 1, inQuery))
						]
					})
				],
				[2, (s) => ({ kind: "not", arg: s.draw(predGen(kinds, depth - 1, inQuery)) })]
			])
}

const caseGen: Gen<RewriteCase> = (s) => {
	const kinds = s.draw(int(1, 3))
	const item: Gen<Item> = (t) => ({
		kind: t.draw(int(0, kinds - 1)),
		t: t.draw(textGen),
		x: t.draw(doubleGen),
		n: t.draw(int(0, 2)),
		m: t.draw(int(0, 2))
	})
	const picked: Gen<Picked> = (t) => ({ t: t.draw(textGen), f: t.draw(doubleGen) })
	const pred = predGen(kinds, 2, false)
	return {
		kinds,
		pick: [s.draw(picked), ...upTo(kinds - 1, () => s.draw(picked))],
		allowed: upTo(kinds, () => s.draw(boolean)),
		checked: s.draw(pred),
		generated: s.draw(pred),
		contained: s.draw(pred),
		keyed: s.draw(pred),
		queried: s.draw(predGen(kinds, 2, true)),
		items: [s.draw(item), ...s.draw(array(item, { min: 0, max: 3 }))]
	}
}

/** Pick's row at a kind: every kind's, as the roster's every handle is held. */
const pickAt = (c: RewriteCase, kind: number): Picked =>
	defined(c.pick[kind], "Pick's row at every kind")

/** An operand's text over a row. */
const textOf = (c: RewriteCase, item: Item, o: Operand): string => {
	switch (o.kind) {
		case "row":
			return item.t
		case "pick":
			return pickAt(c, item.kind).t
		case "pickAt":
			return pickAt(c, o.handle).t
		case "literal":
			return o.text
	}
}

/** A predicate's plain meaning over a row: texts ordered by code point, a pattern of letters matching where the text holds it, IEEE 754's division. */
const truth = (c: RewriteCase, item: Item, p: Pred): boolean => {
	switch (p.kind) {
		case "concat": {
			const equal = textOf(c, item, p.head) + p.tail === textOf(c, item, p.whole)
			return p.ne ? !equal : equal
		}
		case "startsWith":
			return Str.startsWith(textOf(c, item, p.b))(textOf(c, item, p.a))
		case "endsWith":
			return Str.endsWith(textOf(c, item, p.b))(textOf(c, item, p.a))
		case "matches":
			return Str.includes(textOf(c, item, p.pattern))(textOf(c, item, p.subject))
		case "between": {
			const a = textOf(c, item, p.a)
			return textOf(c, item, p.low) <= a && a <= textOf(c, item, p.high)
		}
		case "in":
			return p.values.includes(textOf(c, item, p.a))
		case "negative":
			return pickAt(c, item.kind).f / item.x < 0
		case "and":
			return truth(c, item, p.args[0]) && truth(c, item, p.args[1])
		case "or":
			return truth(c, item, p.args[0]) || truth(c, item, p.args[1])
		case "not":
			return !truth(c, item, p.arg)
	}
}

/** A text of up to three characters: a pattern that bounds its bytes, as a match in a query requires. */
const Short = str.regex("^.{0,3}$", "su")

/**
 * Pick's text again as a pattern, the one text payload a match reads as its pattern (str.pattern, since 8b0332f84), each
 * value admitted where the schema reads Pick and lowered to its ARE: Pick.p holds what Pick.t does.
 */
const PickPattern = str.pattern

type TextTerm = Term<string, unknown, unknown, "text", unknown>

type DoubleTerm = Term<number, unknown, unknown, "float8", unknown>

/** The terms a predicate reads of its row, each built where the row's own type is known. */
interface Reads {
	readonly t: TextTerm
	readonly x: DoubleTerm
	readonly pickT: TextTerm
	readonly pickF: DoubleTerm
	readonly pickAt: (handle: number) => TextTerm
	/** Pick's pattern at the row's kind, and at a written handle: what a match reads as its pattern. */
	readonly pickP: TextTerm
	readonly pickAtP: (handle: number) => TextTerm
}

/** A match's pattern over a row's reads: a literal's Pattern, or Pick's pattern payload. */
const patternOf = (o: PatternOperand, r: Reads) => {
	switch (o.kind) {
		case "pick":
			return r.pickP
		case "pickAt":
			return r.pickAtP(o.handle)
		case "literal":
			return Text.pattern(o.text)
	}
}

/** A predicate over a row's reads, in the scalar catalogue's vocabulary alone, so a check, a selection and a filter share it. */
const predicateOf = (p: Pred, r: Reads): PredicateLike => {
	const operand = (o: Operand): TextTerm => {
		switch (o.kind) {
			case "row":
				return r.t
			case "pick":
				return r.pickT
			case "pickAt":
				return r.pickAt(o.handle)
			case "literal":
				return Type.literal(Short, o.text)
		}
	}
	switch (p.kind) {
		case "concat": {
			const cat = Text.concat(operand(p.head), p.tail)
			const whole = operand(p.whole)
			return p.mirrored
				? p.ne
					? Logic.ne(whole, cat)
					: Logic.eq(whole, cat)
				: p.ne
					? Logic.ne(cat, whole)
					: Logic.eq(cat, whole)
		}
		case "startsWith":
			return Text.startsWith(operand(p.a), operand(p.b))
		case "endsWith":
			return Text.endsWith(operand(p.a), operand(p.b))
		case "matches":
			return Text.matches(operand(p.subject), patternOf(p.pattern, r))
		case "between":
			return Logic.between(operand(p.a), operand(p.low), operand(p.high))
		case "in":
			return Logic.in(operand(p.a), p.values)
		case "negative":
			return Logic.lt(Num.div(r.pickF, r.x), 0)
		case "and":
			return Logic.and([predicateOf(p.args[0], r), predicateOf(p.args[1], r)])
		case "or":
			return Logic.or([predicateOf(p.args[0], r), predicateOf(p.args[1], r)])
		case "not":
			return Logic.not(predicateOf(p.arg, r))
	}
}

/**
 * The case's schema: Kind, Pick and Allowed, and a relation per position; and its full world's workload, an insert into
 * each written relation of the facts each call gives, and the query whose filter is the case's φ.
 */
const schemaOf = (c: RewriteCase) => {
	const Kind = closed.ordered("Kind", [kindOf(0), ...upTo(c.kinds - 1, (i) => kindOf(i + 1))])
	const Pick = closed.relation(
		"Pick",
		{ kind: closedId(Kind), t: Short, p: PickPattern, f: float8 },
		["kind"],
		Arr.map(c.pick, (p, kind) => ({ kind: kindOf(kind), t: p.t, p: p.t, f: p.f }))
	)
	const Allowed = closed.relation(
		"Allowed",
		{ kind: closedId(Kind) },
		["kind"],
		Arr.flatMap(c.allowed, (held, kind) => (held ? [{ kind: kindOf(kind) }] : []))
	)
	const fields = {
		id: int4,
		kind: closedId(Kind),
		t: Short,
		x: float8,
		n: int4,
		m: int4
	}
	const itemOf = <const N extends string>(name: RelationName<N>) => relation(name, fields, ["id"])
	/** A row's reads, built where the row's own type is known: its text and double, and Pick's at its kind. */
	const readsOf = (
		t: TextTerm,
		x: DoubleTerm,
		pickT: TextTerm,
		pickF: DoubleTerm,
		pickP: TextTerm
	): Reads => ({
		t,
		x,
		pickT,
		pickF,
		pickAt: (handle) => Pick.at("t", kindOf(handle)),
		pickP,
		pickAtP: (handle) => Pick.at("p", kindOf(handle))
	})
	const Checked = itemOf("Checked")
	const Contained = itemOf("Contained")
	const Keyed = itemOf("Keyed")
	const Queried = itemOf("Queried")
	const GenCond = relation.generated("GenCond", fields, ["id"], (r) => ({
		g: generated(
			int4,
			Logic.cond(
				predicateOf(
					c.generated,
					readsOf(r.t, r.x, Pick.at("t", r.kind), Pick.at("f", r.kind), Pick.at("p", r.kind))
				),
				r.n,
				r.m
			)
		)
	}))
	const statements = [
		check("Holds", Checked, (r) =>
			predicateOf(
				c.checked,
				readsOf(r.t, r.x, Pick.at("t", r.kind), Pick.at("f", r.kind), Pick.at("p", r.kind))
			)
		),
		contained(
			on(
				select(Contained, (r) =>
					predicateOf(
						c.contained,
						readsOf(r.t, r.x, Pick.at("t", r.kind), Pick.at("f", r.kind), Pick.at("p", r.kind))
					)
				),
				"kind"
			),
			on(Allowed, "kind")
		),
		key(
			on(
				select(Keyed, (r) =>
					predicateOf(
						c.keyed,
						readsOf(r.t, r.x, Pick.at("t", r.kind), Pick.at("f", r.kind), Pick.at("p", r.kind))
					)
				),
				"n"
			)
		)
	] as const
	const Rewrites = schema(
		"Rewrites",
		[Kind, Pick, Allowed, Checked, Contained, Keyed, Queried, GenCond],
		statements
	)
	const filtered = query(Rewrites).rule((q) => {
		const r = v(Queried, "r")
		return q
			.match(Queried, { id: r.id, kind: r.kind, t: r.t, x: r.x, n: r.n, m: r.m })
			.where(
				predicateOf(
					c.queried,
					readsOf(r.t, r.x, Pick.at("t", r.kind), Pick.at("f", r.kind), Pick.at("p", r.kind))
				)
			)
			.find({ id: r.id })
	})
	return {
		GenCond,
		Rewrites,
		programs: {
			insertChecked: ChangeSet.empty(Rewrites).insert(Checked, []),
			insertGenCond: ChangeSet.empty(Rewrites).insert(GenCond, []),
			insertContained: ChangeSet.empty(Rewrites).insert(Contained, []),
			insertKeyed: ChangeSet.empty(Rewrites).insert(Keyed, []),
			insertQueried: ChangeSet.empty(Rewrites).insert(Queried, []),
			filtered
		}
	}
}

const betweenPair =
	"a generation expression holds a BETWEEN whose operand and one bound are values that read no row, and whose other bound reads the row" as const

const matchPair =
	"a generation expression holds a match of a text that reads the row against a literal pattern" as const

const matchPickPair =
	"a generation expression holds a match of a text that reads the row against Pick's pattern at a written handle" as const

const positions = [
	"a check",
	"a generated field",
	"a containment's selection",
	"a key's selection",
	"a query's filter"
] as const

type Position = (typeof positions)[number]

export type Feature =
	| `${Position} finds a rewritten comparison ${"true" | "false"}`
	| "a concatenation's equation true"
	| "a concatenation's equation the suffix alone decides false"
	| "a concatenation's equation its suffix admits, decided false by its length or prefix"
	| "a division by a zero divisor"
	| typeof betweenPair
	| typeof matchPair
	| typeof matchPickPair

export const situations: NonEmptyReadonlyArray<Feature> = [
	"a concatenation's equation true",
	"a concatenation's equation the suffix alone decides false",
	"a concatenation's equation its suffix admits, decided false by its length or prefix",
	"a division by a zero divisor",
	betweenPair,
	matchPair,
	matchPickPair,
	...Arr.flatMap(positions, (at): ReadonlyArray<Feature> => [
		`${at} finds a rewritten comparison true`,
		`${at} finds a rewritten comparison false`
	])
]

/**
 * Every comparison of a predicate the lowering or PostgreSQL decides by another form: a concatenation's equation, an
 * ends_with, a match against Pick's pattern, a BETWEEN, an IN and a division.
 */
const rewritesOf = (p: Pred): ReadonlyArray<Pred> => {
	switch (p.kind) {
		case "concat":
		case "endsWith":
		case "between":
		case "in":
		case "negative":
			return [p]
		case "matches":
			return p.pattern.kind === "literal" ? [] : [p]
		case "startsWith":
			return []
		case "and":
		case "or":
			return [...rewritesOf(p.args[0]), ...rewritesOf(p.args[1])]
		case "not":
			return rewritesOf(p.arg)
	}
}

/** Whether an operand reads no row: Pick.at at a handle written in the term, or a literal, each a value. */
const readsNoRow = (o: Operand): boolean => o.kind === "pickAt" || o.kind === "literal"

/**
 * The forms of a predicate that set two values that read no row side by side in PostgreSQL's reading of a node that
 * reads the row: BETWEEN's comparisons, and a match's CASE over its pattern. Only a generation expression refuses them
 * (42P22): a generated field, and a key's law column over its selection.
 */
const constantPairs = (p: Pred): ReadonlyArray<Feature> => {
	switch (p.kind) {
		case "between":
			return readsNoRow(p.a) &&
				((readsNoRow(p.low) && !readsNoRow(p.high)) || (readsNoRow(p.high) && !readsNoRow(p.low)))
				? [betweenPair]
				: []
		case "matches":
			return readsNoRow(p.subject)
				? []
				: p.pattern.kind === "literal"
					? [matchPair]
					: p.pattern.kind === "pickAt"
						? [matchPickPair]
						: []
		case "concat":
		case "startsWith":
		case "endsWith":
		case "in":
		case "negative":
			return []
		case "and":
		case "or":
			return [...constantPairs(p.args[0]), ...constantPairs(p.args[1])]
		case "not":
			return constantPairs(p.arg)
	}
}

const namesLaw = (law: Law, relation: string): boolean => {
	switch (law.kind) {
		case "check":
			return law.relation === relation
		case "contained":
			return law.from.relation === relation
		case "key":
			return law.side.relation === relation
		case "primaryKey":
		case "coverage":
		case "family":
		case "tree":
		case "above":
		case "fold":
		case "domain":
		case "pattern":
		case "variant":
		case "sealed":
		case "transition":
			return false
	}
}

const verdict = (
	applied: Result.Result<WriteAnswer<WriteOutcome<unknown, string>>, unknown>,
	relation: string,
	lawful: boolean,
	where: string
): void => {
	if (!Result.isSuccess(applied)) {
		return assert.fail(
			`${where}: the write is an outcome, not ${Formatter.format(applied.failure)}`
		)
	}
	const outcome = applied.success
	if (lawful) {
		return assert.equal(outcome._tag, "accepted", `${where} is lawful`)
	}
	if (outcome._tag !== "refused") {
		return assert.fail(`${where} is unlawful, so refused, not ${outcome._tag}`)
	}
	assert.ok(
		Arr.every(refusedLaws(outcome.refused), (law) => namesLaw(law, relation)),
		`${where} is refused by ${relation}'s law, not ${Formatter.format(refusedLaws(outcome.refused))}`
	)
}

const zeroDivision = "a division by a zero divisor" satisfies Feature

/**
 * A case as the generator draws it, aimed by draws of its own while a witness is pending (Steered), each aim at half
 * its cases: its generated field at a BETWEEN of two literals and the row's text beside matches of the row's text
 * against a literal and against Pick's pattern at a written handle while no witness has put them in a generation
 * expression (aimedPairs); its query at a division by a zero divisor while none has met one (aimedDivision). A rotating
 * case, and a kept case, is drawn unaimed.
 */
export const aimedCaseGen: Steered<RewriteCase, Feature>["under"] = (steering) => (source) => {
	const pending = (feature: Feature): boolean =>
		Option.exists(steering, (features) => features.has(feature))
	const c = source.draw(caseGen)
	const paired =
		(pending(betweenPair) || pending(matchPair) || pending(matchPickPair)) && source.draw(boolean)
			? source.draw(aimedPairs(c))
			: c
	return pending(zeroDivision) && source.draw(boolean) ? aimedDivision(paired) : paired
}

/** `c`'s query filter the sign of Pick's f over the row's double, and its first item at x = 0: a zero divisor. */
const aimedDivision = (c: RewriteCase): RewriteCase => {
	const [first, ...rest] = c.items
	return { ...c, queried: { kind: "negative" }, items: [{ ...first, x: 0 }, ...rest] }
}

/**
 * `c`'s generated field a BETWEEN of two literals and the row's text beside a match of the row's text against a literal
 * and one against Pick's pattern at a written handle.
 */
const aimedPairs =
	(c: RewriteCase): Gen<RewriteCase> =>
	(source) => {
		const value: Operand = { kind: "literal", text: source.draw(textGen) }
		const bound: Operand = { kind: "literal", text: source.draw(textGen) }
		const row: Operand = { kind: "row" }
		const between: Pred = source.draw(boolean)
			? { kind: "between", a: value, low: bound, high: row }
			: { kind: "between", a: value, low: row, high: bound }
		const literal: Pred = {
			kind: "matches",
			subject: row,
			pattern: { kind: "literal", text: source.draw(textGen) }
		}
		const picked: Pred = {
			kind: "matches",
			subject: row,
			pattern: { kind: "pickAt", handle: source.draw(int(0, c.kinds - 1)) }
		}
		return {
			...c,
			generated: { kind: "and", args: [between, { kind: "or", args: [literal, picked] }] }
		}
	}

export const rewriteCase = (c: RewriteCase, notes: Case<Feature>) =>
	Effect.gen(function* () {
		const built = schemaOf(c)
		const o = yield* installed(built.Rewrites, {}, { label: "rewrites", programs: built.programs })
		const names = namesOf(o.installed)
		const where = (relation: string, id: number) =>
			`${relation} row ${id} of ${Formatter.format(c)}`
		const fact = (item: Item, id: number) => ({
			id,
			kind: kindOf(item.kind),
			t: item.t,
			x: item.x,
			n: item.n,
			m: item.m
		})
		/** Notes what a position met over a row: each rewritten comparison's value there, and its concatenations' forms. */
		const met = (at: Position, p: Pred, item: Item) => {
			for (const rewrite of rewritesOf(p)) {
				notes.note(
					`${at} finds a rewritten comparison ${truth(c, item, rewrite) ? "true" : "false"}`
				)
				if (rewrite.kind === "concat") {
					const whole = textOf(c, item, rewrite.whole)
					notes.note(
						textOf(c, item, rewrite.head) + rewrite.tail === whole
							? "a concatenation's equation true"
							: Str.endsWith(rewrite.tail)(whole)
								? "a concatenation's equation its suffix admits, decided false by its length or prefix"
								: "a concatenation's equation the suffix alone decides false"
					)
				}
				if (rewrite.kind === "negative" && item.x === 0) {
					notes.note(zeroDivision)
				}
			}
			if (at === "a generated field" || at === "a key's selection") {
				for (const pair of constantPairs(p)) {
					notes.note(pair)
				}
			}
		}
		const result = yield* Effect.gen(function* () {
			const db = yield* Db.open(o.served.login.roles.app, {})
			const conds: Array<string> = []
			const selected: Array<number> = []
			for (const [id, item] of c.items.entries()) {
				const checked = yield* db.workload.insertChecked
					.once({
						params: {},
						facts: { insert: { Checked: [fact(item, id)] } }
					})
					.pipe(writeAnswerOf, Effect.result)
				verdict(checked, "Checked", truth(c, item, c.checked), where("Checked", id))
				met("a check", c.checked, item)
				const gen = yield* db.workload.insertGenCond
					.once({
						params: {},
						facts: { insert: { GenCond: [fact(item, id)] } }
					})
					.pipe(writeAnswerOf, Effect.result)
				verdict(gen, "GenCond", true, where("GenCond", id))
				conds.push(`${id} ${truth(c, item, c.generated) ? item.n : item.m}`)
				met("a generated field", c.generated, item)
				const inside = c.allowed[item.kind] === true
				const containedRow = yield* db.workload.insertContained
					.once({
						params: {},
						facts: { insert: { Contained: [fact(item, id)] } }
					})
					.pipe(writeAnswerOf, Effect.result)
				verdict(
					containedRow,
					"Contained",
					!truth(c, item, c.contained) || inside,
					where("Contained", id)
				)
				met("a containment's selection", c.contained, item)
				const k = truth(c, item, c.keyed)
				const taken = k && selected.includes(item.n)
				const keyed = yield* db.workload.insertKeyed
					.once({
						params: {},
						facts: { insert: { Keyed: [fact(item, id)] } }
					})
					.pipe(writeAnswerOf, Effect.result)
				verdict(keyed, "Keyed", !taken, where("Keyed", id))
				if (k && !taken) {
					selected.push(item.n)
				}
				met("a key's selection", c.keyed, item)
				const queried = yield* db.workload.insertQueried
					.once({
						params: {},
						facts: { insert: { Queried: [fact(item, id)] } }
					})
					.pipe(writeAnswerOf, Effect.result)
				verdict(queried, "Queried", true, where("Queried", id))
				met("a query's filter", c.queried, item)
			}
			const rows = yield* listedRows(db.workload.filtered.once())
			return { conds, ids: Arr.map(rows, (row) => row.id) }
		}).pipe(Effect.scoped, withLayer(o.served.layer))
		assertThat(
			result.ids,
			multisetOf(
				Arr.filterMap(c.items, (item, id) =>
					truth(c, item, c.queried) ? Result.succeed(id) : Result.failVoid
				)
			),
			`the filter returns exactly the rows its condition is true of: ${Formatter.format(c)}`
		)
		const s = yield* Substrate
		const owner = yield* s.session(ownerSession())
		const stored = yield* owner.values(
			`SELECT ${names.column(built.GenCond, "id")}::text, ${names.column(built.GenCond, "g")}::text FROM ${names.table(built.GenCond)} ORDER BY ${names.column(built.GenCond, "id")}`,
			[]
		)
		const lines: ReadonlyArray<string> = Arr.map(stored, (row) =>
			Arr.join(Arr.map(row, String), " ")
		)
		assert.deepEqual(
			lines,
			result.conds,
			`GenCond stores n where φ is true: ${Formatter.format(c)}`
		)
	}).pipe(Effect.scoped)
