import {
	type Attribute,
	type Binding,
	type BaseAttribute,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	type BuiltinSource,
	type Clock as WriteClock,
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	type BuiltinSource,
	type Clock as WriteClock,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	type BuiltinSource,
	type Clock as WriteClock,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	type BuiltinSource,
	type Clock as WriteClock,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	type CompileInput,
	type Constraint,
	type Count,
	descFormat,
	descVersion,
	type Endpoint,
	type Enumeration,
	type Expr,
	type LockGroup,
	type LoginRole,
	type NonEmpty,
	type Ordering,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	type Param,
	type PositionOrder,
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	type Param,
	type PositionOrder,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	type Param,
	type PositionOrder,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	type Param,
	type PositionOrder,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	type Projected,
	type Query,
	type Relation,
	type RelationExpr,
	type Rule,
	type Schema,
	type Source,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	type Side,
	type Type,
=======
	type SumType,
	type Side,
	type Type,
	type UpdateProgram,
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	type SumType,
	type Side,
	type Term,
	type Type,
	type UpdateProgram,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	type Value,
	type Writing
} from "@bjornpagen/grizzle-schema/desc"
import { compareCodePoints } from "@bjornpagen/grizzle-schema/wire"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { Array as Arr, Option, Order, Record, String as Str } from "effect"
import {
	canonicalText,
	isRecord,
	type Lifts,
	noLifts,
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { Array as Arr, Option, Order, Record, Result, String as Str } from "effect"
import {
	canonicalText,
	type Clock,
	isRecord,
	type LiftedQuery,
	type Lifts,
	noLifts,
	noRows,
	renamedParams,
	boundArguments,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
	exprOf,
	handlesOf,
	type Named,
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	exprOf,
	handlesOf,
	type Named,
	checkedValue,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	type Leaves,
	typeOf,
	valueOf
} from "#oracle/import/expr.ts"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { type Built, type Headings, importLogins, paramsOf } from "#oracle/import/logins.ts"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import {
	type Built,
	type Headings,
	importLogins,
	nameLogins,
	paramsOf
} from "#oracle/import/logins.ts"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
import {
	approximate,
	at,
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import {
	approximate,
	at,
	bigintText,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	entriesAt,
	type Gap,
	type Gather,
	gap,
	isUndefined,
	kindOf,
	listAt,
	numberText,
	textAt,
	textsAt,
	unshared,
	within
} from "#oracle/import/read.ts"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { isArray, isObject, type Json } from "#oracle/json.ts"
=======
import { canonical, isArray, isObject, type Json, jsonArray, jsonObject } from "#oracle/json.ts"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import { canonical, isArray, isObject, type Json, jsonArray, jsonNull, jsonObject } from "#oracle/json.ts"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { canonical, isArray, isObject, type Json, jsonArray, jsonNull, jsonObject } from "#oracle/json.ts"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { canonical, isArray, isObject, type Json, jsonArray, jsonNull, jsonObject } from "#oracle/json.ts"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** One v1 description carried into v2: the compile input, what it could not carry, and what it carried weaker. */
export interface Imported {
	readonly input: CompileInput
	readonly gaps: ReadonlyArray<Gap>
	readonly approximations: ReadonlyArray<Gap>
}

/** A declaration of one layer as the import builds it, with the relations it reads (to leave it out after them). */

/** Code point order, the order of a set's names in canonical text (packages/schema/src/desc.ts, wire rule 7: a set sorted by code point). */
const codePoints: Order.Order<string> = Order.make((a: string, b: string) => {
	const c = compareCodePoints(a, b)
	return c < 0 ? -1 : c > 0 ? 1 : 0
})

const byName = Order.mapInput(codePoints, (a: { readonly name: string }) => a.name)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** A side of a key or inclusion dependency. */
const sideOf = (g: Gather, leaves: Leaves, side: Json): Side => {
	const terms = Arr.map(listAt(side, "terms"), (t) =>
		kindOf(t) === "field"
			? { kind: "attribute" as const, attribute: textAt(t, "field") }
			: { kind: "overlap" as const, attribute: textAt(t, "field") }
	)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * A side of a key or inclusion dependency: each term an attribute; any other term (v1's `pred`, an attribute's
 * predecessor) is a named gap, never read as another construct.
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
const sideOf = (g: Gather, leaves: Leaves, side: Json): Side => {
	const terms = Arr.flatMap(listAt(side, "terms"), (t) => {
		if (kindOf(t) === "field") {
			return [{ kind: "attribute" as const, attribute: textAt(t, "field") }]
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const sideOf = (g: Gather, leaves: Leaves, side: Json, fields: FieldsOf): Side => {
	const conjuncts = listAt(at(side, "selection"), "conjuncts")
	const terms = Arr.flatMap(listAt(side, "terms"), (t): ReadonlyArray<Term> => {
		if (kindOf(t) === "field") {
			const of = predecessorOf(fields(textAt(side, "relation")), textAt(t, "field"))
			// An attribute v1 computes as another's predecessor (`int8 = n - 1`), read where the side holds that one
			// above zero, is Desc's predecessor term: the same value, a natural there, and the side's tuples the same.
			return of !== undefined && Arr.some(conjuncts, (c) => abovesZero(c, of))
				? [{ kind: "pred" as const, attribute: of }]
				: [{ kind: "attribute" as const, attribute: textAt(t, "field") }]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		}
		gap(g, `a ${kindOf(t)} term of ${textAt(side, "relation")}.${textAt(t, "field")} in a side`)
		return []
	})
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	return {
		relation: textAt(side, "relation"),
		terms: Arr.isReadonlyArrayNonEmpty(terms)
			? terms
			: (() => {
					gap(g, "a side of no term")
					return [{ kind: "attribute" as const, attribute: "" }]
				})(),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		where: Arr.map(listAt(at(side, "selection"), "conjuncts"), (c) => exprOf(g, leaves, c))
=======
		where: Arr.map(conjuncts, (c) => exprOf(g, leaves, c))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		where: Arr.map(conjuncts, (c) => exprOf(g, leaves, c))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		where: Arr.map(conjuncts, (c) => exprOf(g, leaves, c))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	}
}

/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * How a base attribute is written. A v1 drawn position (one v1 drew from the nested arrays its writer gave) is the
=======
 * How a base attribute is written. A v1 instant (a clock stamp, monotonic per key) is Next's stamp: the call's time on
 * its relation's clock, past the key's last (the relation's clock is its unit's where v1 clocked it under one). A v1
 * drawn position (one v1 drew from the nested arrays its writer gave) is the
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * A v1 family's count, which its caller wrote or v1 drew and v1's family law held equal to its members, as v2's sequence
 * states it:
 * accumulated from 0 by the sequence's appends, the same count; recorded as an approximation, since who writes it moved.
 */
const accumulatedCount = (g: Gather): Writing => {
	approximate(g, "a family's count, written by its caller or drawn, accumulated from 0 by its sequence")
	return { kind: "accumulated", start: { kind: "integer", integer: "0" } }
}

/** A relation's v1 fields and the predicates of its checks, by the relation's name: none where no layer declares it. */
type FieldsOf = (relation: string) => RelationFacts

interface RelationFacts {
	readonly fields: ReadonlyMap<string, Json>
	readonly checks: ReadonlyArray<Json>
}

/**
 * The attribute a v1 field is the predecessor of: the field computed as `cast(base(n) - 1, int8)`, or one a check of
 * its relation holds equal to it (`base(n) - base(field) = 1`), `n` a natural of its relation; undefined for any other.
 */
const predecessorOf = (facts: RelationFacts, field: string): string | undefined =>
	computedPredecessor(facts.fields, field) ?? checkedPredecessor(facts, field)

/** The natural a check of the relation states `field` one less than: a conjunct `base(n) - base(field) = 1`. */
const checkedPredecessor = (facts: RelationFacts, field: string): string | undefined => {
	const conjuncts = Arr.flatMap(facts.checks, (c) => (kindOf(c) === "and" ? listAt(c, "args") : [c]))
	const of = Arr.findFirst(conjuncts, (c) => {
		const sub = at(c, "left")
		const [minuend, subtrahend] = listAt(sub, "args")
		return (
			kindOf(c) === "compare" &&
			textAt(c, "op") === "eq" &&
			bigintText(at(at(c, "right"), "value")) === "1" &&
			kindOf(sub) === "compute" &&
			textAt(sub, "fn") === "sub" &&
			textAt(at(subtrahend ?? jsonNull, "arg"), "field") === field &&
			kindOf(at(minuend ?? jsonNull, "arg")) === "field"
		)
	}).pipe(
		Option.map((c) => textAt(at(Option.getOrElse(Arr.head(listAt(at(c, "left"), "args")), () => jsonNull), "arg"), "field"))
	)
	return Option.isSome(of) && textAt(at(facts.fields.get(of.value) ?? jsonNull, "type"), "name") === "natural"
		? of.value
		: undefined
}

/** The natural a field is computed as one less than: `cast(base(n) - 1, int8)`. */
const computedPredecessor = (fields: ReadonlyMap<string, Json>, field: string): string | undefined => {
	const writing = at(fields.get(field) ?? jsonNull, "writing")
	const expr = at(writing, "expr")
	const sub = at(expr, "arg")
	const [base, one] = listAt(sub, "args")
	const of = textAt(at(base ?? jsonNull, "arg"), "field")
	const natural = textAt(at(fields.get(of) ?? jsonNull, "type"), "name") === "natural"
	return kindOf(writing) === "generated" &&
		kindOf(expr) === "cast" &&
		kindOf(sub) === "compute" &&
		textAt(sub, "fn") === "sub" &&
		kindOf(base ?? jsonNull) === "base" &&
		kindOf(at(base ?? jsonNull, "arg")) === "field" &&
		bigintText(at(one ?? jsonNull, "value")) === "1" &&
		natural
		? of
		: undefined
}

/** Whether a v1 selection conjunct holds `field` above zero: `field > c` for c ≥ 0, or `field ≥ c` for c ≥ 1. */
const abovesZero = (conjunct: Json, field: string): boolean => {
	const left = at(conjunct, "left")
	const bound = bigintText(at(at(conjunct, "right"), "value"))
	const op = textAt(conjunct, "op")
	return (
		kindOf(conjunct) === "compare" &&
		kindOf(left) === "field" &&
		textAt(left, "field") === field &&
		bound !== "" &&
		((op === "gt" && BigInt(bound) >= 0n) || (op === "ge" && BigInt(bound) >= 1n))
	)
}

/**
 * How a base attribute is written. A v1 instant (a clock stamp, monotonic per key) is Next's stamp: the call's time on
 * its relation's clock, past the key's last (the relation's clock is its unit's where v1 clocked it under one). A v1
 * drawn position (one v1 drew from the nested arrays its writer gave) is the
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * caller's in v2: the writer states each position, and the family's v2 constraint (a sequence, or a hierarchy) refuses
 * any it holds wrong, so a stored state is the one v1 would hold; recorded as an approximation, since who computes the
 * positions moved.
 */
const writingOf = (g: Gather, leaves: Leaves, writing: Json): Writing => {
	switch (kindOf(writing)) {
		case "caller":
			return { kind: "caller" }
		case "instant":
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			return { kind: "transactionTime" }
		case "generated":
			return { kind: "computed", expr: exprOf(g, leaves, at(writing, "expr")) }
		case "place": {
			const order = at(writing, "order")
			return kindOf(order) === "unordered"
				? { kind: "position", order: { kind: "unordered" } }
				: { kind: "position", order: { kind: "by", attribute: textAt(order, "field") } }
		}
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			return { kind: "stamp" }
		case "generated":
			return { kind: "computed", expr: exprOf(g, leaves, at(writing, "expr")) }
		case "place":
			return { kind: "position" }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		case "drawn":
			approximate(g, "a drawn position written by its caller, held by its sequence or hierarchy")
			return { kind: "caller" }
		default:
			gap(g, `an attribute written ${kindOf(writing)}`)
			return { kind: "caller" }
	}
}

/** The type of a rule's head term, where the import can state it from its leaves; else a gap. */
const termType = (
	g: Gather,
	named: Named,
	varTypes: ReadonlyMap<string, Type>,
	term: Json
): Type => {
	const strip = (t: Type): Type =>
		t.kind === "refinement"
			? Option.match(Option.fromNullishOr(named.refinements.get(t.name)), {
					onNone: () => t,
					onSome: (r) => strip(r.base)
				})
			: t
	const first = (): Type => typedOf(g, named, varTypes, listAt(term, "args"))
	switch (kindOf(term)) {
		case "var":
			return Option.getOrElse(Option.fromNullishOr(varTypes.get(textAt(term, "var"))), () => {
				gap(g, `a head variable of no known type (${textAt(term, "var")})`)
				return { kind: "bool" }
			})
		case "literal": {
			const type = at(term, "type")
			if (isObject(type)) {
				return typeOf(g, named, type)
			}
			const value = at(term, "value")
			if (typeof value === "boolean") {
				return { kind: "bool" }
			}
			gap(g, "an untyped literal head term")
			return { kind: "bool" }
		}
		case "cast":
		case "retype":
			return typeOf(g, named, at(term, "to"))
		case "base":
			return strip(termType(g, named, varTypes, at(term, "arg")))
		case "guarded":
			return termType(g, named, varTypes, at(term, "arg"))
		case "when":
			return termType(g, named, varTypes, at(term, "proved"))
		case "cond":
			return typedOf(g, named, varTypes, [at(term, "onTrue"), at(term, "onFalse")])
		case "compare":
		case "and":
		case "or":
		case "not":
		case "between":
		case "in":
		case "absent":
		case "exists":
		case "closedHas":
			return { kind: "bool" }
		case "variant": {
			const op = at(term, "op")
			if (kindOf(op) === "make") {
				return typeOf(g, named, at(op, "variant"))
			}
			gap(g, `the head term variant ${kindOf(op)}`)
			return { kind: "bool" }
		}
		case "compute":
			switch (textAt(term, "fn")) {
				case "add":
				case "sub":
				case "mul":
				case "div":
				case "mod":
				case "neg":
				case "abs":
				case "least":
				case "greatest":
				case "round":
				case "trunc":
				case "ceil":
				case "floor":
					return strip(first())
				case "upper":
				case "lower": {
					const range = strip(first())
					return range.kind === "range" ? range.endpoint : range
				}
				case "charLength":
				case "octetLength":
				case "utf16Length":
				case "cardinality":
					return { kind: "int4" }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				case "sha256":
				case "framedSha256":
				case "sumDigest":
					return { kind: "sha256" }
				case "hmacSha256":
					return { kind: "bytea", bytes: { kind: "unbounded" }, content: { kind: "opaque" } }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				default:
					gap(g, `a head term of the function ${textAt(term, "fn")}`)
					return { kind: "bool" }
			}
		case "aggregate":
			switch (textAt(term, "fn")) {
				case "count":
					return { kind: "int8" }
				case "mean":
					approximate(g, "a mean typed numeric")
					return { kind: "numeric", precision: { kind: "any" } }
				case "sum":
					approximate(g, "a sum typed as its argument")
					return strip(termType(g, named, varTypes, at(term, "arg")))
				default:
					return termType(g, named, varTypes, at(term, "arg"))
			}
		default:
			gap(g, `a ${kindOf(term)} head term`)
			return { kind: "bool" }
	}
}

/**
 * The type of the first of `terms` whose type the import can state (an untyped literal beside a typed term takes the
 * typed one's, as PostgreSQL resolves it), each tried apart so the ones passed over note nothing; a gap where none can.
 */
const typedOf = (
	g: Gather,
	named: Named,
	varTypes: ReadonlyMap<string, Type>,
	terms: ReadonlyArray<Json>
): Type => {
	const typed = Arr.findFirst(terms, (term) => {
		const trial: Gather = { declaration: g.declaration, gaps: [], approximations: [] }
		termType(trial, named, varTypes, term)
		return trial.gaps.length === 0
	})
	if (Option.isSome(typed)) {
		return termType(g, named, varTypes, typed.value)
	}
	gap(g, "a head term none of whose arguments has a known type")
	return { kind: "bool" }
}

/** One relation's rules, translated, with their heading and the relations they read. */
interface Rules {
	readonly body: RelationExpr
	readonly heading: ReadonlyArray<Attribute>
	readonly reads: ReadonlyArray<string>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
}

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	/**
	 * The gates its rules state over the login's claims alone (v1's gate of context matches only): conjuncts every
	 * call must meet, which v2 states as an update program's `gates`, never as a selection.
	 */
	readonly gates: ReadonlyArray<Expr>
}

/** A rule's gates, where its import states them: none, or the conjuncts of each gate over claims alone. */
const noGates: ReadonlyArray<Expr> = []

/** A set of gates by their canonical texts, so two arms' gates compare as sets. */
const gatesText = (gates: ReadonlyArray<Expr>): string =>
	Arr.join(Arr.sort(Arr.map(gates, canonicalText), codePoints), "\n")

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** The atoms an expression's `attribute` leaves name. */
const atomsOf = (value: unknown): ReadonlyArray<number> => {
	if (Arr.isArray(value)) {
		return Arr.flatMap(value, atomsOf)
	}
	if (!isRecord(value)) {
		return []
	}
	const atom = Option.getOrUndefined(Record.get(value, "atom"))
	const kind = Option.getOrUndefined(Record.get(value, "kind"))
	const own = kind === "attribute" && typeof atom === "number" ? [atom] : []
	return Arr.appendAll(own, Arr.flatMap(Record.values(value), atomsOf))
}

/**
 * A v1 rule as a v2 rule: each variable is the attribute of the first atom binding it, so the atom that binds it first
 * drops that binding and every later binding equates its attribute to it; a binding that reads its own atom or a later
 * one is stated in the selection instead, an equality, so every binding reads only atoms before its own. `lift` turns an inline query source (no
 * parameters bound) into a relation of its own, named, whose heading it learns first.
 */

/** What an atom reads, and the key of its heading in the headings the import knows. */
interface AtomSource {
	readonly source: Source
	readonly heading: string
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * What a v1 match reads: an atom of the v2 rule; a source the import cannot carry, its gap already noted, which still
 * holds its atom's place so every later atom keeps its index; or the login's context, which v2 states as no atom: each
 * of its attributes is a claim expression (`{kind: "claim"}`, a q.claim), so a variable it binds first stands for that
 * claim and every other binding of it is an equality in the selection.
 */
type Reading =
	| { readonly kind: "atom"; readonly source: AtomSource }
	| { readonly kind: "builtin"; readonly source: Json; readonly heading: ReadonlyMap<string, Type> }
	| { readonly kind: "gapped" }
	| { readonly kind: "claims"; readonly context: Json }
	| { readonly kind: "gate"; readonly source: Json }

/**
 * Whether a match is a gate: an inline query bound to its parameters, matched with no binding, whose one rule has no
 * head, so it only tests that a row exists (v1's `r.match(gate.bind(...))`).
 */
const isGate = (m: Json): boolean => {
	const source = at(m, "source")
	const stage = at(at(source, "query"), "stage")
	const arms = listAt(stage, "arms")
	return (
		!Arr.isReadonlyArrayNonEmpty(entriesAt(m, "bindings")) &&
		kindOf(stage) === "rules" &&
		arms.length === 1 &&
		Arr.every(arms, (arm) => !Arr.isReadonlyArrayNonEmpty(entriesAt(arm, "head")))
	)
}

/**
 * A gate as a semijoin conjunct of the rule that matches it (v2 states an existence test as no atom and no query of
 * no attribute): its rule's one relation atom the semijoin's source, its reads of the login's context claim terms, a
 * parameter the gate binds the outer term it is bound to, a literal itself. A gate whose rule reads more or other than
 * one relation and the context, states a selection, or binds a variable the semijoin cannot carry, is an import gap,
 * never approximated.
 */
const gateOf = (g: Gather, leaves: Leaves, source: Json): Gate => {
	const arm = Arr.head(listAt(at(at(source, "query"), "stage"), "arms"))
	if (Option.isNone(arm)) {
		gap(g, "a gate of no rule")
		return { kind: "gapped" }
	}
	const matches = listAt(arm.value, "matches")
	const relations = Arr.filter(matches, (m) => kindOf(at(m, "source")) === "relation")
	const claimReads = Arr.filter(matches, (m) => kindOf(at(m, "source")) === "context")
	const [relation, ...others] = relations
	if (relations.length + claimReads.length !== matches.length) {
		gap(g, "a gate whose rule reads a source other than relations and the context")
		return { kind: "gapped" }
	}
	if (relation === undefined) {
		return claimGate(g, leaves, claimReads, listAt(arm.value, "where"))
	}
	if (
		Arr.isReadonlyArrayNonEmpty(others) ||
		Arr.isReadonlyArrayNonEmpty(listAt(arm.value, "where"))
	) {
		gap(g, "a gate whose rule reads more than one relation and the context, or states a selection")
		return { kind: "gapped" }
	}
	const claimed = new Map<string, Expr>()
	for (const c of claimReads) {
		const claims = textAt(at(at(c, "source"), "context"), "name")
		for (const [attribute, term] of entriesAt(c, "bindings")) {
			if (kindOf(term) !== "var") {
				gap(g, `a gate binding its context's ${attribute} to a ${kindOf(term)}`)
				return { kind: "gapped" }
			}
			if (claimed.has(textAt(term, "var"))) {
				gap(g, `a gate binding one variable to two claims (${textAt(term, "var")})`)
				return { kind: "gapped" }
			}
			claimed.set(textAt(term, "var"), { kind: "claim", claims, attribute })
		}
	}
	const bound = new Map(Arr.map(entriesAt(source, "bind"), ([name, term]) => [name, term] as const))
	const bindings: Array<Binding> = []
	for (const [attribute, term] of entriesAt(relation, "bindings")) {
		switch (kindOf(term)) {
			case "var": {
				const claim = claimed.get(textAt(term, "var"))
				if (claim === undefined) {
					gap(g, `a gate binding ${attribute} to a variable of its own`)
					return { kind: "gapped" }
				}
				bindings.push({ attribute, value: claim })
				break
			}
			case "param": {
				const outer = bound.get(textAt(term, "name"))
				if (outer === undefined) {
					gap(g, `a gate's parameter ${textAt(term, "name")} bound to nothing`)
					return { kind: "gapped" }
				}
				bindings.push({ attribute, value: exprOf(g, leaves, outer) })
				break
			}
			case "literal":
				bindings.push({ attribute, value: exprOf(g, leaves, term) })
				break
			default:
				gap(g, `a gate binding ${attribute} to a ${kindOf(term)}`)
				return { kind: "gapped" }
		}
	}
	return {
		kind: "semijoin",
		expr: {
			kind: "semijoin",
			source: { kind: "relation", name: textAt(at(relation, "source"), "name") },
			bindings
		}
	}
}

/**
 * A gate that reads the login's context alone (v1's `ctx:Session{} ctx:AdminRole{role: "admin"}`, or a variable of
 * it its rule's selection holds to a set of labels): each attribute bound to a literal is the claim equal to it, each
 * variable its claim in the rule's selection, a context matched with no binding nothing.
 */
const claimGate = (
	g: Gather,
	leaves: Leaves,
	claimReads: ReadonlyArray<Json>,
	where: ReadonlyArray<Json>
): Gate => {
	const vars = new Map(leaves.vars)
	const conjuncts: Array<Expr> = []
	for (const c of claimReads) {
		const claims = textAt(at(at(c, "source"), "context"), "name")
		for (const [attribute, term] of entriesAt(c, "bindings")) {
			const claim: Expr = { kind: "claim", claims, attribute }
			switch (kindOf(term)) {
				case "var":
					vars.set(textAt(term, "var"), claim)
					break
				case "literal":
					conjuncts.push({ kind: "compare", op: "eq", left: claim, right: exprOf(g, leaves, term) })
					break
				default:
					gap(g, `a gate binding its context's ${attribute} to a ${kindOf(term)}`)
					return { kind: "gapped" }
			}
		}
	}
	const inner: Leaves = { ...leaves, vars }
	return {
		kind: "claims",
		conjuncts: [...conjuncts, ...Arr.map(where, (w) => exprOf(g, inner, w))]
	}
}

/** What a gate is in v2: a semijoin of the rule, conjuncts over the login's claims alone, or a gap already noted. */
type Gate =
	| { readonly kind: "semijoin"; readonly expr: Expr }
	| { readonly kind: "claims"; readonly conjuncts: ReadonlyArray<Expr> }
	| { readonly kind: "gapped" }

/** A gapped match's atom: a relation of no name, which no import that noted the gap carries. */
const gappedAtom: AtomSource = { source: { kind: "relation", name: "" }, heading: "" }

/** Whether a match takes an atom of the v2 rule (a gapped one holds its place; a gate and the context take none). */
const takesAtom = (r: Reading): boolean =>
	r.kind === "atom" || r.kind === "builtin" || r.kind === "gapped"

const builtinText: Type = { kind: "text", patterns: [], bytes: { kind: "unbounded" } }
const builtinPlace: Type = { kind: "int8" }

/**
 * The heading of a v1 set-returning builtin Desc's SourceBuiltin carries (v1's TextSplit `rest`, `pieces`, `splitLast`,
 * `tokens`, and `series`), each attribute named as v1's heading names it; any other of v1's splits is a named gap.
 */
const builtinHeading = (g: Gather, source: Json): Option.Option<ReadonlyMap<string, Type>> => {
	if (kindOf(source) === "series") {
		return Option.some(new Map<string, Type>([["at", builtinPlace]]))
	}
	const split = kindOf(at(source, "split"))
	switch (split) {
		case "rest":
			return Option.some(new Map<string, Type>([["rest", builtinText]]))
		case "pieces":
			return Option.some(
				new Map<string, Type>([
					["at", builtinPlace],
					["piece", builtinText]
				])
			)
		case "splitLast":
			return Option.some(
				new Map<string, Type>([
					["after", builtinText],
					["before", builtinText]
				])
			)
		case "tokens":
			return Option.some(
				new Map<string, Type>([
					["at", builtinPlace],
					["token", builtinText]
				])
			)
		default:
			gap(g, `a ${split} split source`)
			return Option.none()
	}
}

/** One Unicode scalar value but U+0000: the one separator Desc's builtins hold. */
const isSeparator = (text: string): boolean => {
	const scalars = Array.from(text)
	return scalars.length === 1 && text !== "\u0000" && text.isWellFormed()
}

/** A v1 builtin source as Desc's, its arguments terms over the atoms before it; a separator Desc cannot hold is a gap. */
const builtinOf = (g: Gather, leaves: Leaves, source: Json): Option.Option<BuiltinSource> => {
	if (kindOf(source) === "series") {
		return Option.some({
			kind: "series",
			low: exprOf(g, leaves, at(source, "low")),
			high: exprOf(g, leaves, at(source, "high"))
		})
	}
	const term = (name: string) => exprOf(g, leaves, at(at(source, "args"), name))
	const split = at(source, "split")
	const separated = (kind: "split" | "splitLast"): Option.Option<BuiltinSource> => {
		const separator = textAt(split, "separator")
		if (!isSeparator(separator)) {
			gap(g, `a ${kindOf(split)} split at a separator of other than one character`)
			return Option.none()
		}
		return Option.some({ kind, text: term("text"), separator })
	}
	switch (kindOf(split)) {
		case "rest":
			return Option.some({ kind: "rest", text: term("text"), prefix: term("prefix") })
		case "pieces":
			return separated("split")
		case "splitLast":
			return separated("splitLast")
		case "tokens":
			return Option.some({ kind: "tokens", text: term("text") })
		default:
			return Option.none()
	}
}

/** Each match's atom in the v2 rule, the matches over the context taking none; their index past the atoms otherwise. */
const atomIndexes = (reading: ReadonlyArray<Reading>): ReadonlyArray<number> => {
	let next = 0
	return Arr.map(reading, (r) => (takesAtom(r) ? next++ : -1))
}

/**
 * A v1 selection over one relation's fields (`{kind: "field", field}`) as terms over the rule's one atom: each field a
 * variable, `vars` holding it as atom 0's attribute.
 */
const fieldsAsVars = (node: Json, vars: Map<string, Expr>): Json => {
	if (isArray(node)) {
		return jsonArray(Arr.map(node.items, (item) => fieldsAsVars(item, vars)))
	}
	if (!isObject(node)) {
		return node
	}
	if (kindOf(node) === "field" && node.members.size === 2) {
		const attribute = textAt(node, "field")
		const id = `field ${attribute}`
		vars.set(id, { kind: "attribute", atom: 0, attribute })
		return jsonObject([
			["kind", "var"],
			["var", id]
		])
	}
	return jsonObject(
		Arr.map(Arr.fromIterable(node.members), ([key, value]): readonly [string, Json] => [
			key,
			fieldsAsVars(value, vars)
		])
	)
}

/**
 * The refinements each scalar parameter of a program meets: an attribute of a refinement type it is compared with or
 * bound to, in any rule of the program (its atoms read the relations whose headings type them), or a parameter of that
 * type of a query it binds the parameter to (`callee`), by the parameter's name.
 */
const refinementsMet = (
	headings: Headings,
	callee: (query: string, param: string) => Type | undefined,
	value: unknown
): ReadonlyMap<string, ReadonlySet<string>> => {
	const met = new Map<string, Set<string>>()
	/** A parameter meets the type an attribute or a callee's parameter it is bound to has, where one is found. */
	const meet = (param: string, type: Type) => {
		if (type.kind !== "refinement") {
			return
		}
		const names = met.get(param) ?? new Set<string>()
		names.add(type.name)
		met.set(param, names)
	}
	const paramName = (v: unknown): string | undefined =>
		isRecord(v) && v["kind"] === "param" && typeof v["name"] === "string" ? v["name"] : undefined
	const walk = (v: unknown, atoms: ReadonlyArray<string>): void => {
		if (Arr.isArray(v)) {
			for (const x of v) {
				walk(x, atoms)
			}
			return
		}
		if (!isRecord(v)) {
			return
		}
		const ruleAtoms = v["atoms"]
		const here = Arr.isArray(ruleAtoms)
			? Arr.map(ruleAtoms, (a: unknown) => {
					const source = isRecord(a) ? a["source"] : undefined
					return isRecord(source) && typeof source["name"] === "string"
						? source["name"]
						: isRecord(source) && typeof source["relation"] === "string"
							? source["relation"]
							: ""
				})
			: atoms
		if (Arr.isArray(ruleAtoms)) {
			for (const [i, a] of ruleAtoms.entries()) {
				const bindings = isRecord(a) ? a["bindings"] : undefined
				for (const b of Arr.isArray(bindings) ? bindings : []) {
					const param = isRecord(b) ? paramName(b["value"]) : undefined
					if (param !== undefined && isRecord(b) && typeof b["attribute"] === "string") {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
						Option.map(Option.fromNullishOr(headings.get(here[i] ?? "")?.get(b["attribute"])), (t) =>
							meet(param, t)
=======
						Option.map(
							Option.fromNullishOr(headings.get(here[i] ?? "")?.get(b["attribute"])),
							(t) => meet(param, t)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
						Option.map(
							Option.fromNullishOr(headings.get(here[i] ?? "")?.get(b["attribute"])),
							(t) => meet(param, t)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
						Option.map(
							Option.fromNullishOr(headings.get(here[i] ?? "")?.get(b["attribute"])),
							(t) => meet(param, t)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						)
					}
				}
			}
		}
		const bind = v["bind"]
		if (v["kind"] === "query" && typeof v["name"] === "string" && Arr.isArray(bind)) {
			const query = v["name"]
			for (const b of bind) {
				const param = isRecord(b) ? paramName(b["value"]) : undefined
				if (param !== undefined && isRecord(b) && typeof b["name"] === "string") {
					Option.map(Option.fromNullishOr(callee(query, b["name"])), (t) => meet(param, t))
				}
			}
		}
		if (v["kind"] === "compare") {
			for (const [one, other] of [
				[v["left"], v["right"]],
				[v["right"], v["left"]]
			] as const) {
				const param = paramName(other)
				if (
					param !== undefined &&
					isRecord(one) &&
					one["kind"] === "attribute" &&
					typeof one["atom"] === "number" &&
					typeof one["attribute"] === "string"
				) {
					Option.map(
						Option.fromNullishOr(headings.get(here[one["atom"]] ?? "")?.get(one["attribute"])),
						(t) => meet(param, t)
					)
				}
			}
		}
		for (const x of Record.values(v)) {
			walk(x, here)
		}
	}
	walk(value, [])
	return met
}

/**
 * A program whose scalar parameter v1 typed by a refinement's base (`pg int8`) and compares with or binds to attributes
 * of that one refinement, the parameter typed as the refinement: v1 compared a refinement with its base, Next keeps a
 * refinement its own type. A parameter meeting two refinements is a gap naming both, never a cast.
 */
const refinedParams = <T extends { readonly name: string; readonly params: ReadonlyArray<Param> }>(
	top: Gather,
	headings: Headings,
	named: Named,
	callee: (query: string, param: string) => Type | undefined,
	built: Built<T>
): Built<T> => {
	const met = refinementsMet(headings, callee, built.value)
	const params = Arr.map(built.value.params, (p): Param => {
		const names = Arr.fromIterable(met.get(p.name) ?? new Set<string>())
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		if (p.type.kind !== "scalar" || p.type.type.kind === "refinement" || !Arr.isReadonlyArrayNonEmpty(names)) {
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		if (
			p.type.kind !== "scalar" ||
			p.type.type.kind === "refinement" ||
			!Arr.isReadonlyArrayNonEmpty(names)
		) {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			return p
		}
		const [only, ...others] = Arr.sort(names, codePoints)
		if (Arr.isReadonlyArrayNonEmpty(others)) {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			gap(within(top, built.declaration), `a parameter ${p.name} met by two refinements (${Arr.join([only, ...others], ", ")})`)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			gap(
				within(top, built.declaration),
				`a parameter ${p.name} met by two refinements (${Arr.join([only, ...others], ", ")})`
			)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			return p
		}
		const refinement = named.refinements.get(only)
		return refinement !== undefined && canonicalText(refinement.base) === canonicalText(p.type.type)
			? { ...p, type: { kind: "scalar", type: { kind: "refinement", name: only } } }
			: p
	})
	return { ...built, value: { ...built.value, params } }
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** The headings key of a relation parameter, apart from every relation's name. */
export const paramHeadingKey = (name: string): string => `$param ${name}`

const ruleOf = (
	g: Gather,
	named: Named,
	headings: Headings,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	clock: ReadonlySet<string>,
	lift: Lifts,
=======
	clock: Clock,
	outer: Lifts,
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	clock: Clock,
	outer: Lifts,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	clock: Clock,
	outer: Lifts,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	clock: Clock,
	outer: Lifts,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	rule: Json
): {
	readonly rule: Rule
	readonly heading: ReadonlyArray<Attribute>
	readonly typing: Gather
	readonly reads: ReadonlyArray<string>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
} => {
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly gates: ReadonlyArray<Expr>
} => {
	const gates: Array<Expr> = []
	/**
	 * The rule's lifts: an inline query it reads, an atom's or a term's source, hoists its gates into the rule's, since
	 * a read of a gated query refuses the call, never filters (B41).
	 */
	const lift: Lifts = {
		relation: outer.relation,
		query: (inner) =>
			Option.map(outer.query(inner), (lifted) => {
				for (const conjunct of lifted.gates) {
					gates.push(conjunct)
				}
				return { name: lifted.name, gates: noGates }
			})
	}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const vars = new Map<string, Expr>()
	const varTypes = new Map<string, Type>()
	const reads: Array<string> = []
	const typing: Gather = { declaration: g.declaration, gaps: [], approximations: [] }
	const matches = listAt(rule, "matches")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	const sources = Arr.map(matches, (m): Option.Option<AtomSource> => {
		const source = at(m, "source")
		switch (kindOf(source)) {
			case "relation":
				return Option.some({
					source: { kind: "relation", name: textAt(source, "name") },
					heading: textAt(source, "name")
				})
			case "param":
				return Option.some({
					source: { kind: "relationParam", name: textAt(source, "name") },
					heading: paramHeadingKey(textAt(source, "name"))
				})
			case "query":
				return Arr.isReadonlyArrayNonEmpty(entriesAt(source, "bind"))
					? Option.map(lift.query(at(source, "query")), (name) => ({
							source: { kind: "query", name, bind: [] },
							heading: ""
						}))
					: Option.map(lift.relation(at(source, "query")), (name) => ({
							source: { kind: "relation", name },
							heading: name
						}))
			default:
				gap(g, `a ${kindOf(source)} source`)
				return Option.none()
		}
	})
	for (const [atom, match] of Arr.map(matches, (m, i) => [i, m] as const)) {
		const heading = Option.match(sources[atom] ?? Option.none(), {
			onNone: () => undefined,
			onSome: (s) => headings.get(s.heading)
		})
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const reading = Arr.map(matches, (m): Reading => {
		const source = at(m, "source")
		switch (kindOf(source)) {
			case "relation":
				return {
					kind: "atom",
					source: {
						source: { kind: "relation", name: textAt(source, "name") },
						heading: textAt(source, "name")
					}
				}
			case "param":
				return {
					kind: "atom",
					source: {
						source: { kind: "relationParam", name: textAt(source, "name") },
						heading: paramHeadingKey(textAt(source, "name"))
					}
				}
			case "query":
				if (isGate(m)) {
					return { kind: "gate", source }
				}
				return Arr.isReadonlyArrayNonEmpty(entriesAt(source, "bind"))
					? Option.match(lift.query(at(source, "query")), {
							onNone: (): Reading => ({ kind: "gapped" }),
							onSome: (lifted): Reading => ({
								kind: "atom",
								source: {
									source: { kind: "query", name: lifted.name, bind: [], rows: [] },
									heading: ""
								}
							})
						})
					: Option.match(lift.relation(at(source, "query")), {
							onNone: (): Reading => ({ kind: "gapped" }),
							onSome: (name): Reading => ({
								kind: "atom",
								source: { source: { kind: "relation", name }, heading: name }
							})
						})
			case "context":
				return { kind: "claims", context: at(source, "context") }
			case "split":
			case "series":
				return Option.match(builtinHeading(g, source), {
					onNone: (): Reading => ({ kind: "gapped" }),
					onSome: (heading): Reading => ({ kind: "builtin", source, heading })
				})
			case "delta": {
				if (textAt(source, "side") !== "added") {
					gap(g, `a delta source of the side ${textAt(source, "side")}`)
					return { kind: "gapped" }
				}
				const relation = textAt(source, "relation")
				return { kind: "atom", source: { source: { kind: "added", relation }, heading: relation } }
			}
			default:
				gap(g, `a ${kindOf(source)} source`)
				return { kind: "gapped" }
		}
	})
	const atomIndex = atomIndexes(reading)
	const sources = Arr.flatMap(reading, (r): ReadonlyArray<Reading> => (takesAtom(r) ? [r] : []))
	const atomMatches = Arr.flatMap(matches, (m, i) => {
		const r = reading[i]
		return r !== undefined && takesAtom(r) ? [m] : []
	})
	for (const [i, match] of matches.entries()) {
		const r = reading[i]
		const atom = atomIndex[i]
		const claimTypes =
			r?.kind === "claims"
				? new Map(
						Arr.map(
							entriesAt(r.context, "fields"),
							([name, desc]) => [name, typeOf(g, named, desc)] as const
						)
					)
				: undefined
		const heading =
			r?.kind === "atom"
				? headings.get(r.source.heading)
				: r?.kind === "builtin"
					? r.heading
					: claimTypes
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		for (const [attribute, term] of entriesAt(match, "bindings")) {
			if (kindOf(term) !== "var") {
				continue
			}
			const id = textAt(term, "var")
			if (!vars.has(id)) {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				vars.set(id, { kind: "attribute", atom, attribute })
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				vars.set(
					id,
					r?.kind === "claims"
						? { kind: "claim", claims: textAt(r.context, "name"), attribute }
						: { kind: "attribute", atom: atom ?? 0, attribute }
				)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			}
			const type = heading?.get(attribute)
			if (type !== undefined && !varTypes.has(id)) {
				varTypes.set(id, type)
			}
		}
	}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	const leaves: Leaves = { named, vars, clock, lifts: lift }
	const equalities: Array<Expr> = []
	const atoms = Arr.map(matches, (m, i) => {
		const atomSource = Option.getOrElse(sources[i] ?? Option.none(), (): AtomSource => ({
			source: { kind: "relation", name: "" },
			heading: ""
		}))
		if (atomSource.source.kind === "relation" && atomSource.source.name !== "") {
			reads.push(atomSource.source.name)
		}
		return {
			source:
				atomSource.source.kind === "query"
					? {
							kind: "query" as const,
							name: atomSource.source.name,
							bind: Arr.flatMap(entriesAt(at(m, "source"), "bind"), ([name, term]) => {
								if (kindOf(term) === "relationParam" || kindOf(term) === "rows") {
									gap(g, `a query bound to a ${kindOf(term)} (${name})`)
									return []
								}
								return [{ name, value: exprOf(g, leaves, term) }]
							})
						}
					: atomSource.source,
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const leaves: Leaves = {
		named,
		vars,
		clock,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
		value: checkedValue,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		value: checkedValue,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		value: checkedValue,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		lifts: lift,
		heading: (param) => Arr.fromIterable(headings.get(paramHeadingKey(param))?.keys() ?? []),
		rows: (query, renames) => {
			const rows = stageOf(
				g,
				"untyped",
				named,
				headings,
				clock,
				lift,
				renamedParams(at(query, "stage"), renames)
			)
			if (Arr.isReadonlyArrayNonEmpty(rows.gates)) {
				return Result.fail("rows whose rules are gated")
			}
			return rows.body.kind === "rules"
				? Result.succeed(rows.body)
				: Result.fail(`rows of a ${rows.body.kind} stage`)
		}
	}
	const equalities: Array<Expr> = []
	for (const r of reading) {
		if (r.kind === "gate") {
			const gate = gateOf(g, leaves, r.source)
			switch (gate.kind) {
				case "semijoin":
					equalities.push(gate.expr)
					break
				case "claims":
					for (const conjunct of gate.conjuncts) {
						gates.push(conjunct)
					}
					break
				case "gapped":
					break
			}
		}
	}
	for (const [i, match] of matches.entries()) {
		const r = reading[i]
		if (r?.kind !== "claims") {
			continue
		}
		for (const [attribute, term] of entriesAt(match, "bindings")) {
			const claim: Expr = { kind: "claim", claims: textAt(r.context, "name"), attribute }
			const value = exprOf(g, leaves, term)
			if (
				value.kind === "claim" &&
				value.claims === claim.claims &&
				value.attribute === attribute
			) {
				continue
			}
			equalities.push({ kind: "compare", op: "eq", left: claim, right: value })
		}
	}
	const atoms = Arr.map(atomMatches, (m, i) => {
		const placed = sources[i]
		const atomSource =
			placed?.kind === "builtin"
				? Option.match(builtinOf(g, leaves, placed.source), {
						onNone: () => gappedAtom.source,
						onSome: (builtin): Source => builtin
					})
				: placed?.kind === "atom"
					? placed.source.source
					: gappedAtom.source
		if (atomSource.kind === "relation" && atomSource.name !== "") {
			reads.push(atomSource.name)
		}
		return {
			source:
				atomSource.kind === "query"
					? {
							kind: "query" as const,
							name: atomSource.name,
							...boundArguments(g, leaves, entriesAt(at(m, "source"), "bind"))
						}
					: atomSource,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			bindings: Arr.flatMap(
				entriesAt(m, "bindings"),
				([attribute, term]): ReadonlyArray<Binding> => {
					const value = exprOf(g, leaves, term)
					if (value.kind === "attribute" && value.atom === i && value.attribute === attribute) {
						return []
					}
					if (Arr.some(atomsOf(value), (atom) => atom >= i)) {
						equalities.push({
							kind: "compare",
							op: "eq",
							left: { kind: "attribute", atom: i, attribute },
							right: value
						})
						return []
					}
					return [{ attribute, value }]
				}
			)
		}
	})
	const head = entriesAt(rule, "head")
	const projection = Arr.map(head, ([name, term]): Projected => ({
		name,
		head:
			kindOf(term) === "aggregate"
				? textAt(term, "fn") === "count"
					? { kind: "count" }
					: {
							kind: "aggregate",
							fn: aggregateFn(g, textAt(term, "fn")),
							arg: exprOf(g, leaves, at(term, "arg"))
						}
				: { kind: "term", value: exprOf(g, leaves, term) }
	}))
	if (Arr.isReadonlyArrayNonEmpty(listAt(rule, "interiors"))) {
		gap(g, "a rule's interior stage")
	}
	if (Arr.isReadonlyArrayNonEmpty(listAt(rule, "attach"))) {
		gap(g, "a rule's attachment (a nested relation)")
	}
	return {
		rule: {
			atoms,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			selection: Arr.appendAll(
				Arr.map(listAt(rule, "where"), (w) => exprOf(g, leaves, w)),
				equalities
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			selection: Arr.dedupeWith(
				Arr.appendAll(
					Arr.map(listAt(rule, "where"), (w) => exprOf(g, leaves, w)),
					equalities
				),
				(x, y) => canonicalText(x) === canonicalText(y)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			),
			projection: Arr.isReadonlyArrayNonEmpty(projection)
				? projection
				: (() => {
						gap(g, "a rule of no head")
						return [{ name: "", head: { kind: "count" } }]
					})()
		},
		heading: Arr.map(head, ([name, term]) => ({
			name,
			type: termType(typing, named, varTypes, term)
		})),
		typing,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		reads
=======
		reads,
		gates
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		reads,
		gates
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		reads,
		gates
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		reads,
		gates
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	}
}

const aggregateFn = (g: Gather, fn: string): "sum" | "mean" | "min" | "max" => {
	if (fn === "sum" || fn === "mean" || fn === "min" || fn === "max") {
		return fn
	}
	gap(g, `the aggregate ${fn}`)
	return "sum"
}

/**
 * Whether a stage's heading is stated (a derived relation's, whose types the import must know) or not (a program's
 * body, whose result v2 types from its rules alone), so an untyped program head notes no gap.
 */
type HeadingNeed = "typed" | "untyped"

/**
 * A query stage of rules (v1's only stage a derived relation of metis uses; any other is a gap): its heading the first
 * rule's whose types the import can state, every rule projecting the same attributes.
 */
const stageOf = (
	g: Gather,
	need: HeadingNeed,
	named: Named,
	headings: Headings,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	clock: ReadonlySet<string>,
=======
	clock: Clock,
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	clock: Clock,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	clock: Clock,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	clock: Clock,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	lift: Lifts,
	stage: Json
): Rules => {
	switch (kindOf(stage)) {
		case "rules": {
			const arms = Arr.map(listAt(stage, "arms"), (arm) =>
				ruleOf(g, named, headings, clock, lift, arm)
			)
			const typed = Arr.findFirst(arms, (a) => a.typing.gaps.length === 0)
			const chosen = Option.orElse(typed, () => Arr.head(arms))
			for (const a of need === "typed" ? Option.toArray(chosen) : []) {
				for (const x of a.typing.gaps) {
					g.gaps.push(x)
				}
				for (const x of a.typing.approximations) {
					g.approximations.push(x)
				}
			}
			const heading = Option.match(chosen, { onNone: () => [], onSome: (a) => a.heading })
			const names = (a: { readonly heading: ReadonlyArray<Attribute> }) =>
				Arr.join(
					Arr.sort(
						Arr.map(a.heading, (h) => h.name),
						codePoints
					),
					","
				)
			if (
				!Arr.every(
					arms,
					(a) => names(a) === Option.match(chosen, { onNone: () => "", onSome: names })
				)
			) {
				gap(g, "a union whose rules project different attributes")
			}
			const rules = Arr.map(arms, (a) => a.rule)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			const gates = Option.match(Arr.head(arms), { onNone: () => noGates, onSome: (a) => a.gates })
			if (!Arr.every(arms, (a) => gatesText(a.gates) === gatesText(gates))) {
				gap(g, "a union whose rules are gated differently")
			}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			return {
				body: Arr.isReadonlyArrayNonEmpty(rules)
					? { kind: "rules", arms: rules }
					: (() => {
							gap(g, "rules of no arm")
							return { kind: "values", heading: [{ name: "", type: { kind: "bool" } }], tuples: [] }
						})(),
				heading,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				reads: Arr.flatMap(arms, (a) => a.reads)
=======
				reads: Arr.flatMap(arms, (a) => a.reads),
				gates
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
				reads: Arr.flatMap(arms, (a) => a.reads),
				gates
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				reads: Arr.flatMap(arms, (a) => a.reads),
				gates
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				reads: Arr.flatMap(arms, (a) => a.reads),
				gates
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			}
		}
		case "order": {
			const input = stageOf(g, need, named, headings, clock, lift, at(stage, "input"))
			const by = Arr.flatMap(listAt(stage, "order"), (o): ReadonlyArray<Ordering> => {
				const dir = textAt(o, "dir")
				if (dir !== "asc" && dir !== "desc") {
					gap(g, `an ordering of direction ${dir}`)
					return []
				}
				return [{ attribute: textAt(o, "column"), direction: dir }]
			})
			if (!Arr.isReadonlyArrayNonEmpty(by)) {
				return input
			}
			return { ...input, body: { kind: "order", input: input.body, by } }
		}
		case "take": {
			const input = stageOf(g, need, named, headings, clock, lift, at(stage, "input"))
			const take = at(stage, "take")
			const k = Number(numberText(at(take, "k")))
			const count: Count =
				kindOf(take) === "param"
					? { kind: "param", name: textAt(take, "name") }
					: kindOf(take) === "literal" && Number.isSafeInteger(k) && k >= 0
						? { kind: "literal", count: k }
						: (() => {
								gap(g, `a take of ${kindOf(take)} ${numberText(at(take, "k"))}`)
								return { kind: "literal", count: 0 }
							})()
			return { ...input, body: { kind: "take", input: input.body, count } }
		}
		case "attach": {
			const input = stageOf(g, need, named, headings, clock, lift, at(stage, "input"))
			const attach = at(stage, "attach")
			const child = stageOf(
				g,
				"untyped",
				named,
				headings,
				clock,
				lift,
				at(at(attach, "child"), "stage")
			)
			if (need === "typed") {
				gap(g, "a derived relation holding a nested relation")
			}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
			if (Arr.isReadonlyArrayNonEmpty(child.gates)) {
				gap(g, "a nested relation's gate")
			}
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			if (Arr.isReadonlyArrayNonEmpty(child.gates)) {
				gap(g, "a nested relation's gate")
			}
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			if (Arr.isReadonlyArrayNonEmpty(child.gates)) {
				gap(g, "a nested relation's gate")
			}
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			if (Arr.isReadonlyArrayNonEmpty(child.gates)) {
				gap(g, "a nested relation's gate")
			}
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			if (Arr.some(input.heading, (a) => a.name === textAt(attach, "name"))) {
				gap(g, `a nested relation named as an attribute it shadows (${textAt(attach, "name")})`)
			}
			approximate(
				g,
				"a nested relation carried as many (v1 states no cardinality on an attachment)"
			)
			return {
				body: {
					kind: "nest",
					input: input.body,
					name: textAt(attach, "name"),
					cardinality: "many",
					child: child.body
				},
				heading: input.heading,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				reads: [...input.reads, ...child.reads]
=======
				reads: [...input.reads, ...child.reads],
				gates: input.gates
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
				reads: [...input.reads, ...child.reads],
				gates: input.gates
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				reads: [...input.reads, ...child.reads],
				gates: input.gates
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				reads: [...input.reads, ...child.reads],
				gates: input.gates
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			}
		}
		default:
			gap(g, `a ${kindOf(stage)} stage`)
			return {
				body: { kind: "values", heading: [{ name: "", type: { kind: "bool" } }], tuples: [] },
				heading: [],
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				reads: []
=======
				reads: [],
				gates: noGates
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
				reads: [],
				gates: noGates
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				reads: [],
				gates: noGates
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				reads: [],
				gates: noGates
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			}
	}
}

/** A heading as a nonempty list, sorted by name (a set), or a gap. */
const headingOf = (g: Gather, heading: ReadonlyArray<Attribute>): NonEmpty<Attribute> => {
	const sorted = Arr.sort(heading, byName)
	if (Arr.isReadonlyArrayNonEmpty(sorted)) {
		return sorted
	}
	gap(g, "a relation of no attribute")
	return [{ name: "", type: { kind: "bool" } }]
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * The imports of a dumped v1 installation, one per root layer: v1 installed several roots as one installation, Next
 * installs each root as its own, so each root's import holds the layers it reaches (itself and its bases, transitively)
 * and the logins whose every workload runs over it.
 */
export const importRoots = (shared: Json): ReadonlyArray<Imported> => {
	const dump = unshared(shared)
	const layers = listAt(dump, "layers")
	const bases = new Map(Arr.map(layers, (l) => [textAt(l, "name"), textsAt(l, "bases")] as const))
	const reach = (root: string): ReadonlySet<string> => {
		const seen = new Set<string>()
		const visit = (name: string): void => {
			if (!seen.has(name)) {
				seen.add(name)
				Arr.forEach(bases.get(name) ?? [], visit)
			}
		}
		visit(root)
		return seen
	}
	return Arr.map(textsAt(dump, "roots"), (root) => {
		const reached = reach(root)
		const logins = Arr.filter(listAt(dump, "logins"), (login) => {
			const workloads = listAt(login, "workloads")
			return (
				Arr.isReadonlyArrayNonEmpty(workloads) &&
				Arr.every(workloads, (w) => textAt(at(w, "desc"), "schema") === root)
			)
		})
		return importDesc(
			jsonObject([
				["roots", jsonArray([root])],
				["layers", jsonArray(Arr.filter(layers, (l) => reached.has(textAt(l, "name"))))],
				["logins", jsonArray(logins)]
			])
		)
	})
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** The import of one dumped v1 installation (the dump the oracle's dumper writes: its roots and every layer, bases first). */
export const importDesc = (shared: Json): Imported => {
	const dump = unshared(shared)
	const gaps: Array<Gap> = []
	const approximations: Array<Gap> = []
	const named: Named = { refinements: new Map(), sums: new Map() }
	const headings: Headings = new Map()
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	const filled = new Map<string, ReadonlySet<string>>()
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
	const layers = listAt(dump, "layers")
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const filled = new Map<string, ReadonlySet<string>>()
	const layers = listAt(dump, "layers")
	/** Each relation's v1 fields, by its name, across the layers. */
	const relationFields = new Map(
		Arr.flatMap(layers, (layer) =>
			Arr.map(listAt(layer, "relations"), (r) => [textAt(r, "name"), new Map(entriesAt(r, "fields"))] as const)
		)
	)
	const relationChecks = Arr.flatMap(layers, (layer) =>
		Arr.filter(listAt(layer, "statements"), (st) => kindOf(st) === "check")
	)
	const fieldsOf: FieldsOf = (relation) => ({
		fields: relationFields.get(relation) ?? new Map(),
		checks: Arr.flatMap(relationChecks, (c) => (textAt(c, "relation") === relation ? [at(c, "predicate")] : []))
	})
	/** Each ordered v1 family's count slot, `<owner>.<count>`: its v2 sequence accumulates it from 0 (accumulatedCount). */
	const familyCounts = new Set(
		Arr.flatMap(layers, (layer) =>
			Arr.flatMap(listAt(layer, "statements"), (s) =>
				kindOf(s) === "family" && textAt(s, "order") === "ordered"
					? [`${textAt(at(s, "slots"), "owner")}.${textAt(at(s, "slots"), "count")}`]
					: []
			)
		)
	)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const root = Option.getOrElse(Arr.head(textsAt(dump, "roots")), () => "")
	const top: Gather = { declaration: "the description", gaps, approximations }
	if (textsAt(dump, "roots").length !== 1) {
		gap(top, "an installation of more than one root layer")
	}

	const enumerations = new Map<string, Array<Built<Enumeration>>>()
	for (const layer of layers) {
		const built: Array<Built<Enumeration>> = []
		for (const r of listAt(layer, "relations")) {
			if (kindOf(r) !== "closed") {
				continue
			}
			const g = within(top, `enumeration ${textAt(r, "name")}`)
			const values = handlesOf(r)
			if (!Arr.isReadonlyArrayNonEmpty(values)) {
				gap(g, "an enumeration of no value")
				continue
			}
			built.push({
				declaration: g.declaration,
				value: {
					name: textAt(r, "name"),
					values:
						textAt(r, "order") === "ordered"
							? { kind: "ordered", values }
							: { kind: "unordered", values: Arr.sort(values, codePoints) }
				},
				reads: []
			})
			headings.set(
				textAt(r, "name"),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				new Map([
=======
				new Map<string, Type>([
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
				new Map<string, Type>([
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				new Map<string, Type>([
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				new Map<string, Type>([
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					["id", { kind: "enum", name: textAt(r, "name"), only: { kind: "every" } } as const]
				])
			)
		}
		enumerations.set(textAt(layer, "name"), built)
	}

	const lockGroups = new Map<string, Array<Built<LockGroup>>>()
	const mutable = new Set<string>()
	const groupTexts = new Map<string, string>()
	for (const layer of layers) {
		const built: Array<Built<LockGroup>> = []
		for (const s of listAt(layer, "statements")) {
			if (kindOf(s) === "mutable") {
				mutable.add(textAt(s, "relation"))
			}
			if (kindOf(s) !== "unit") {
				continue
			}
			const g = within(top, `lock group ${textAt(s, "name")}`)
			const key = Arr.map(listAt(s, "heading"), (h) => ({
				name: textAt(h, "field"),
				type: typeOf(g, named, at(h, "type"))
			}))
			const locking = textAt(s, "borrows")
			if (!Arr.isReadonlyArrayNonEmpty(key) || (locking !== "keyed" && locking !== "bulk")) {
				gap(g, "a unit of no key or of another borrowing")
				continue
			}
			const text = canonicalText({
				heading: listAt(s, "heading"),
				sealed: at(s, "sealed"),
				locking
			})
			const before = groupTexts.get(textAt(s, "name"))
			if (before !== undefined) {
				if (before !== text) {
					gap(g, "a unit declared in two layers with two meanings")
				}
				continue
			}
			groupTexts.set(textAt(s, "name"), text)
			if (at(s, "sealed") === true) {
				approximate(g, "a sealed unit read as one written once (firstInsert writeOnce)")
			}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
			if (locking === "bulk") {
				approximate(g, "a bulk unit read as bulk by its whole key (its grain states none)")
			}
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			if (locking === "bulk") {
				approximate(g, "a bulk unit read as bulk by its whole key (its grain states none)")
			}
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			if (locking === "bulk") {
				approximate(g, "a bulk unit read as bulk by its whole key (its grain states none)")
			}
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			if (locking === "bulk") {
				approximate(g, "a bulk unit read as bulk by its whole key (its grain states none)")
			}
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			built.push({
				declaration: g.declaration,
				value: {
					name: textAt(s, "name"),
					key,
					firstInsert: at(s, "sealed") === true ? "writeOnce" : "any",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					locking
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					locking:
						locking === "bulk"
							? { kind: "bulk", by: Arr.map(key, (k) => k.name) }
							: { kind: "keyed" },
					retention: { kind: "kept" }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				},
				reads: []
			})
		}
		lockGroups.set(textAt(layer, "name"), built)
	}
	const allGroups = Arr.flatMap(Arr.fromIterable(lockGroups.values()), (b) => b)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	const relations = new Map<string, Array<Built<Relation>>>()
	for (const layer of layers) {
		const built: Array<Built<Relation>> = []
		for (const r of listAt(layer, "relations")) {
			const name = textAt(r, "name")
			const g = within(top, `relation ${name}`)
			const leaves: Leaves = { named, vars: new Map(), clock: new Set(), lifts: noLifts }
			if (kindOf(r) === "relation") {
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	/**
	 * Each v1 place (a position its relation stamps), by its layer, with the order v1 numbers a migration's stored
	 * tuples by: its owning dense sequence states it (a v1 series over it, else one the import adds).
	 */
	const places = new Map<
		string,
		Array<{ readonly relation: string; readonly attribute: string; readonly order: PositionOrder }>
	>()
	const relations = new Map<string, Array<Built<Relation>>>()
	for (const layer of layers) {
		const built: Array<Built<Relation>> = []
		const placed: Array<{
			readonly relation: string
			readonly attribute: string
			readonly order: PositionOrder
		}> = []
		places.set(textAt(layer, "name"), placed)
		for (const r of listAt(layer, "relations")) {
			const name = textAt(r, "name")
			const g = within(top, `relation ${name}`)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			const leaves: Leaves = { named, vars: new Map(), clock: new Map(), lifts: noLifts, heading: () => [], rows: noRows }
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			const leaves: Leaves = {
				named,
				vars: new Map(),
				clock: new Map(),
				lifts: noLifts,
				heading: () => [],
				rows: noRows,
				value: checkedValue
			}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			if (kindOf(r) === "relation") {
				for (const [field, f] of entriesAt(r, "fields")) {
					const writing = at(f, "writing")
					if (kindOf(writing) === "place") {
						const order = at(writing, "order")
						placed.push({
							relation: name,
							attribute: field,
							order:
								kindOf(order) === "unordered"
									? { kind: "unordered" }
									: { kind: "by", attribute: textAt(order, "field") }
						})
					}
				}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
				const attributes = Arr.map(entriesAt(r, "fields"), ([field, f]): BaseAttribute => ({
					name: field,
					type: typeOf(g, named, at(f, "type")),
					writing: writingOf(g, leaves, at(f, "writing"))
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				const attributes = Arr.map(entriesAt(r, "fields"), ([field, f]): BaseAttribute => ({
					name: field,
					type: typeOf(g, named, at(f, "type")),
					writing: familyCounts.has(`${name}.${field}`) &&
						(kindOf(at(f, "writing")) === "caller" || kindOf(at(f, "writing")) === "drawn")
						? accumulatedCount(g)
						: writingOf(g, leaves, at(f, "writing"))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				}))
				const key = textsAt(r, "primaryKey")
				const group = Arr.findFirst(
					Arr.sort(
						allGroups,
						Order.mapInput(Order.flip(Order.Number), (b: Built<LockGroup>) => b.value.key.length)
					),
					(b) =>
						b.value.key.length <= key.length && Arr.every(b.value.key, (k, i) => key[i] === k.name)
				)
				if (mutable.has(name) && Option.isNone(group)) {
					gap(g, "a mutable relation whose key leads with no unit's key")
				}
				const sorted = Arr.sort(attributes, byName)
				if (!Arr.isReadonlyArrayNonEmpty(sorted) || !Arr.isReadonlyArrayNonEmpty(key)) {
					gap(g, "a relation of no attribute or no key")
					continue
				}
				headings.set(name, new Map(Arr.map(sorted, (a) => [a.name, a.type] as const)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				filled.set(
					name,
					new Set(
						Arr.filterMap(sorted, (a) =>
							a.writing.kind === "caller" ? Result.failVoid : Result.succeed(a.name)
						)
					)
				)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				built.push({
					declaration: g.declaration,
					value: {
						name,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
						key,
						definition: {
							kind: "base",
							writeMode:
								mutable.has(name) && Option.isSome(group)
									? { kind: "mutable", lockGroup: group.value.value.name }
									: { kind: "insertOnly" },
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						definition: {
							kind: "base",
							key,
							writeMode:
								mutable.has(name) && Option.isSome(group)
									? { kind: "mutable", lockGroup: group.value.value.name }
									: {
											kind: "insertOnly",
											clock: Option.match(group, {
												onNone: (): WriteClock => ({ kind: "own" }),
												onSome: (unit): WriteClock =>
													Arr.some(attributes, (a) => a.writing.kind === "stamp")
														? { kind: "group", lockGroup: unit.value.name }
														: { kind: "own" }
											})
										},
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
							attributes: sorted
						}
					},
					reads: enumerationsIn(sorted)
				})
			} else if (kindOf(r) === "closedRelation") {
				const heading = headingOf(
					g,
					Arr.map(entriesAt(r, "fields"), ([field, f]) => ({
						name: field,
						type: typeOf(g, named, f)
					}))
				)
				const tuples = Arr.map(listAt(r, "rows"), (row) =>
					Arr.map(heading, (a): Value => valueOf(g, at(row, a.name)))
				)
				const key = textsAt(r, "key")
				if (Arr.isReadonlyArrayNonEmpty(listAt(r, "slots"))) {
					gap(g, "a constant relation's slots")
				}
				if (!Arr.isReadonlyArrayNonEmpty(key)) {
					gap(g, "a constant relation of no key")
					continue
				}
				headings.set(name, new Map(Arr.map(heading, (a) => [a.name, a.type] as const)))
				built.push({
					declaration: g.declaration,
					value: {
						name,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
						key,
						definition: { kind: "derived", heading, body: { kind: "values", heading, tuples } }
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						definition: {
							kind: "derived",
							key: { kind: "declared", attributes: key },
							heading,
							body: { kind: "values", heading, tuples },
							gates: []
						}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					},
					reads: enumerationsIn(heading)
				})
			}
		}
		relations.set(textAt(layer, "name"), built)
	}

	const derivedNodes = new Map<string, readonly [string, Json]>()
	for (const layer of layers) {
		for (const r of listAt(layer, "relations")) {
			if (kindOf(r) === "derived") {
				derivedNodes.set(textAt(r, "name"), [textAt(layer, "name"), at(r, "query")])
			}
		}
	}
	const keyStatements = new Map<string, ReadonlyArray<string>>()
	for (const layer of layers) {
		for (const s of listAt(layer, "statements")) {
			if (kindOf(s) === "key") {
				const side = at(s, "side")
				if (!keyStatements.has(textAt(side, "relation"))) {
					keyStatements.set(
						textAt(side, "relation"),
						Arr.map(listAt(side, "terms"), (t) => textAt(t, "field"))
					)
				}
			}
		}
	}
	const visiting = new Set<string>()
	let lifted = 0
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	const derive = (name: string, layerName: string, query: Json): void => {
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	/**
	 * A derived relation's import, its inline queries lifted under `declaration`: its own name, or the declaration a lift
	 * it was lifted to belongs to.
	 */
	const derive = (name: string, declaration: string, layerName: string, query: Json): void => {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		if (headings.has(name) || visiting.has(name)) {
			return
		}
		visiting.add(name)
		const g = within(top, `relation ${name}`)
		for (const relation of relationsRead(query)) {
			const node = derivedNodes.get(relation)
			if (node !== undefined) {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				derive(relation, node[0], node[1])
			}
		}
		const lift = liftsFor(name, layerName, g)
		const rules = stageOf(g, "typed", named, headings, new Set(), lift, at(query, "stage"))
		const heading = headingOf(g, rules.heading)
		headings.set(name, new Map(Arr.map(heading, (a) => [a.name, a.type] as const)))
		const stated = keyStatements.get(name)
		const key: ReadonlyArray<string> =
			stated ??
			(() => {
				approximate(g, "a derived relation keyed by its whole heading")
				return Arr.map(heading, (a) => a.name)
			})()
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				derive(relation, relation, node[0], node[1])
			}
		}
		const lift = liftsFor(declaration, layerName, g)
		const rules = stageOf(g, "typed", named, headings, new Map(), lift, at(query, "stage"))
		const heading = headingOf(g, rules.heading)
		headings.set(name, new Map(Arr.map(heading, (a) => [a.name, a.type] as const)))
		const stated = keyStatements.get(name)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		const built = relations.get(layerName) ?? []
		built.push({
			declaration: g.declaration,
			value: {
				name,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				key: Arr.isReadonlyArrayNonEmpty(key) ? key : [heading[0].name],
				definition: { kind: "derived", heading, body: rules.body }
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				definition: {
					kind: "derived",
					key:
						stated !== undefined && Arr.isReadonlyArrayNonEmpty(stated)
							? { kind: "declared", attributes: stated }
							: { kind: "inferred" },
					heading,
					body: rules.body,
					gates: Arr.dedupeWith(rules.gates, (x, y) => canonicalText(x) === canonicalText(y))
				}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			},
			reads: [...rules.reads, ...enumerationsIn(heading)]
		})
		relations.set(layerName, built)
		visiting.delete(name)
	}
	const liftedQueries: Array<Built<Query>> = []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	const fresh = (owner: string, mark: string): string => {
		let liftedName = ""
		do {
			lifted += 1
			liftedName = `${owner}${mark}${String(lifted)}`
		} while (headings.has(liftedName) || derivedNodes.has(liftedName) || visiting.has(liftedName))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	/**
	 * The installation's one namespace: its relations' names, then every name its logins declare (nameLogins, one pass
	 * before any program is imported), then each lift's as it is minted.
	 */
	const namespace = new Set<string>([...headings.keys(), ...derivedNodes.keys()])
	const loginNames = nameLogins(top, listAt(dump, "logins"), namespace)
	/**
	 * A lifted query's or relation's name: its declaration's name and the lift's ordinal among the installation's lifts,
	 * `<declaration>_<n>`, never the path of lifts between them (a lift inside a lift is named by the same declaration),
	 * so every SQL name derived from it stays as short as its declaration's; never a name the namespace holds.
	 */
	const fresh = (declaration: string): string => {
		let liftedName = ""
		do {
			lifted += 1
			liftedName = `${declaration}_${String(lifted)}`
		} while (namespace.has(liftedName))
		namespace.add(liftedName)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		return liftedName
	}
	/** Whether the import noted a gap of `declaration` since the gaps numbered `before`. */
	const gappedSince = (before: number, declaration: string): boolean =>
		Arr.some(Arr.drop(gaps, before), (x) => x.declaration === declaration)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	const liftsFor = (owner: string, layerName: string, g: Gather): Lifts => ({
		relation: (inner) => {
			const liftedName = fresh(owner, "Q")
			const before = gaps.length
			derive(liftedName, layerName, inner)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	/** The lifts of a declaration's inline queries, each named by the declaration (fresh). */
	/**
	 * Each v1 inline query bound to parameters lifted once: v1 builds one query afresh wherever its author calls the
	 * function that makes it (QTI's filter readers repeat a few hundred queries 3,779 times), so a lift is keyed by the
	 * query's canonical text and every later reader of an equal query reads the first lift. A lift that gapped is
	 * lifted again where it is next read, since what it read may be imported by then (a relation it reads still being
	 * derived).
	 */
	const liftedQueryTexts = new Map<string, Result.Result<LiftedQuery, string>>()
	const once = <A>(
		cache: Map<string, Result.Result<A, string>>,
		inner: Json,
		g: Gather,
		lift: () => Result.Result<A, string>
	): Option.Option<A> => {
		const key = canonical(inner)
		const outcome = cache.get(key) ?? lift()
		if (Result.isSuccess(outcome)) {
			cache.set(key, outcome)
		}
		return Result.match(outcome, {
			onFailure: (construct) => {
				gap(g, construct)
				return Option.none()
			},
			onSuccess: Option.some
		})
	}
	const liftsFor = (declaration: string, layerName: string, g: Gather): Lifts => ({
		relation: (inner) => {
			const liftedName = fresh(declaration)
			const before = gaps.length
			derive(liftedName, declaration, layerName, inner)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			if (gappedSince(before, `relation ${liftedName}`)) {
				gap(g, `an inline query the import cannot carry (lifted as ${liftedName})`)
				return Option.none()
			}
			return Option.some(liftedName)
		},
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		query: (inner) => {
			const liftedName = fresh(owner, "P")
			const qg = within(top, `query ${liftedName}`)
			const before = gaps.length
			const params = paramsOf(qg, named, new Set(), inner)
			const local: Headings = new Map(headings)
			for (const p of params) {
				local.set(
					paramHeadingKey(p.param.name),
					new Map(Arr.map(p.heading, (a) => [a.name, a.type] as const))
				)
			}
			const rules = stageOf(
				qg,
				"untyped",
				named,
				local,
				new Set(),
				liftsFor(liftedName, layerName, qg),
				at(inner, "stage")
			)
			if (gappedSince(before, qg.declaration)) {
				gap(
					g,
					`an inline query with its parameters bound the import cannot carry (lifted as ${liftedName})`
				)
				return Option.none()
			}
			liftedQueries.push({
				declaration: qg.declaration,
				value: {
					name: liftedName,
					cardinality: "many",
					params: Arr.map(params, (p) => p.param),
					body: rules.body
				},
				reads: rules.reads
			})
			return Option.some(liftedName)
		}
	})
	for (const [name, [layerName, query]] of derivedNodes) {
		derive(name, layerName, query)
=======
		query: (inner) => once(liftedQueryTexts, inner, g, () => liftQuery(declaration, layerName, inner))
=======
		query: (inner) =>
			once(liftedQueryTexts, inner, g, () => liftQuery(declaration, layerName, inner))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		query: (inner) =>
			once(liftedQueryTexts, inner, g, () => liftQuery(declaration, layerName, inner))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		query: (inner) =>
			once(liftedQueryTexts, inner, g, () => liftQuery(declaration, layerName, inner))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	})
	const liftQuery = (
		declaration: string,
		layerName: string,
		inner: Json
	): Result.Result<LiftedQuery, string> => {
		const liftedName = fresh(declaration)
		const qg = within(top, `query ${liftedName}`)
		const before = gaps.length
		const params = paramsOf(qg, named, new Map(), inner)
		const local: Headings = new Map(headings)
		for (const p of params) {
			local.set(
				paramHeadingKey(p.param.name),
				new Map(Arr.map(p.heading, (a) => [a.name, a.type] as const))
			)
		}
		const rules = stageOf(
			qg,
			"untyped",
			named,
			local,
			new Map(),
			liftsFor(declaration, layerName, qg),
			at(inner, "stage")
		)
		if (gappedSince(before, qg.declaration)) {
			return Result.fail(
				`an inline query with its parameters bound the import cannot carry (lifted as ${liftedName})`
			)
		}
		liftedQueries.push({
			declaration: qg.declaration,
			value: {
				name: liftedName,
				cardinality: "many",
				params: Arr.map(params, (p) => p.param),
				body: rules.body,
				gates: [],
				scans: [],
				premise: { kind: "none" }
			},
			reads: rules.reads
		})
		return Result.succeed({ name: liftedName, gates: rules.gates })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
}
	for (const [name, [layerName, query]] of derivedNodes) {
		derive(name, name, layerName, query)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	}
	for (const [name, [layerName, query]] of derivedNodes) {
		derive(name, name, layerName, query)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	}
	for (const [name, [layerName, query]] of derivedNodes) {
		derive(name, name, layerName, query)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	}
	for (const [name, [layerName, query]] of derivedNodes) {
		derive(name, name, layerName, query)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	}
	const logins = importLogins(
		{
			top,
			named,
			headings,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			filled,
			enumerated: new Set(
				Arr.flatMap(Arr.fromIterable(enumerations.values()), (built) =>
					Arr.map(built, (e) => e.value.name)
				)
			),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			paramKey: paramHeadingKey,
			body: (g, owner, local, clock, query) => {
				const lift = liftsFor(owner, root, g)
				const rules = stageOf(g, "untyped", named, local, clock, lift, at(query, "stage"))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				return { body: rules.body, reads: rules.reads }
			}
		},
		listAt(dump, "logins")
	)

	const constraints = new Map<string, Array<Built<Constraint>>>()
	for (const layer of layers) {
		const built: Array<Built<Constraint>> = []
		const layerName = textAt(layer, "name")
		for (const [i, s] of Arr.map(
			listAt(layer, "statements"),
			(statement, n) => [n, statement] as const
		)) {
			const leaves: Leaves = { named, vars: new Map(), clock: new Set(), lifts: noLifts }
			const named1 = (kind: string, relation: string) =>
				`${layerName}_${kind}_${relation}_${String(i)}`
			switch (kindOf(s)) {
				case "key": {
					const side = at(s, "side")
					const name = named1("key", textAt(side, "relation"))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				return { body: rules.body, reads: rules.reads, gates: rules.gates }
			}
		},
		listAt(dump, "logins"),
		loginNames
	)

	/**
	 * A v1 partial key (a key side under a selection) as Next states it: a derived relation, one rule reading the base
	 * relation under the selection and projecting the key's attributes and the base relation's own key, so no two base
	 * rows merge in its set head, with the partial key declared on it, fewer attributes than its heading, which the
	 * engine checks at commit by a keyed probe of each write's arrivals. No constraint beside it.
	 */
	const filteredKey = (side: Json, layerName: string): void => {
		const relation = textAt(side, "relation")
		const name = fresh(`${relation}_key`)
		const g = within(top, `relation ${name}`)
		const types = headings.get(relation)
		const attributes = Arr.flatMap(listAt(side, "terms"), (t) => {
			if (kindOf(t) !== "field") {
				gap(g, `a ${kindOf(t)} term of ${relation}.${textAt(t, "field")} in a partial key`)
				return []
			}
			return [textAt(t, "field")]
		})
		const baseKey = Arr.flatMap(Arr.flatten(Arr.fromIterable(relations.values())), (b) =>
			b.value.name === relation && b.value.definition.kind === "base" ? b.value.definition.key : []
		)
		if (!Arr.isReadonlyArrayNonEmpty(baseKey)) {
			gap(g, `a partial key over ${relation}, of no base key`)
		}
		const projectedAttributes = Arr.dedupe([...attributes, ...baseKey])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		const heading = Arr.map(
			projectedAttributes,
			(attribute): Attribute => ({
				name: attribute,
				type:
					types?.get(attribute) ??
					(() => {
						gap(g, `a partial key's attribute ${relation}.${attribute} of no known type`)
						return { kind: "bool" as const }
					})()
			})
		)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		const heading = Arr.map(projectedAttributes, (attribute): Attribute => ({
			name: attribute,
			type:
				types?.get(attribute) ??
				(() => {
					gap(g, `a partial key's attribute ${relation}.${attribute} of no known type`)
					return { kind: "bool" as const }
				})()
		}))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		const vars = new Map<string, Expr>()
		const where = Arr.map(listAt(at(side, "selection"), "conjuncts"), (c) =>
			exprOf(
				g,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
				{ named, vars, clock: new Map(), lifts: noLifts, heading: () => [], rows: noRows },
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				{
					named,
					vars,
					clock: new Map(),
					lifts: noLifts,
					heading: () => [],
					rows: noRows,
					value: checkedValue
				},
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				fieldsAsVars(c, vars)
			)
		)
		const [first, ...rest] = attributes
		const [head, ...tail] = projectedAttributes
		if (first === undefined || head === undefined) {
			gap(g, "a partial key of no term")
			return
		}
		const projected = (attribute: string): Projected => ({
			name: attribute,
			head: { kind: "term", value: { kind: "attribute", atom: 0, attribute } }
		})
		const built = relations.get(layerName) ?? []
		built.push({
			declaration: g.declaration,
			value: {
				name,
				definition: {
					kind: "derived",
					key: { kind: "declared", attributes: [first, ...rest] },
					heading: headingOf(g, heading),
					body: {
						kind: "rules",
						arms: [
							{
								atoms: [{ source: { kind: "relation", name: relation }, bindings: [] }],
								selection: where,
								projection: [projected(head), ...Arr.map(tail, projected)]
							}
						]
					},
					gates: []
				}
			},
			reads: [relation]
		})
		relations.set(layerName, built)
	}
	const constraints = new Map<string, Array<Built<Constraint>>>()
	/** Each layer's first statement's ordinal among the installation's statements, layer after layer. */
	const firsts = Arr.scan(layers, 0, (n, layer) => n + listAt(layer, "statements").length)
	for (const [layer, first] of Arr.zip(layers, firsts)) {
		const built: Array<Built<Constraint>> = []
		const layerName = textAt(layer, "name")
		const placed = places.get(layerName) ?? []
		/** The places a v1 series owns; the import adds a dense sequence owning each other one. */
		const owned = new Set<(typeof placed)[number]>()
		for (const [j, s] of Arr.map(
			listAt(layer, "statements"),
			(statement, n) => [n, statement] as const
		)) {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			const leaves: Leaves = { named, vars: new Map(), clock: new Map(), lifts: noLifts, heading: () => [], rows: noRows }
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			const leaves: Leaves = {
				named,
				vars: new Map(),
				clock: new Map(),
				lifts: noLifts,
				heading: () => [],
				rows: noRows,
				value: checkedValue
			}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			const i = first + j
			/**
			 * A statement's constraint name: its kind and its ordinal among the installation's statements, unique among the
			 * installation's constraints (one namespace across its layers) by construction, and never a parent's name (its
			 * layer is its schema, its relation its table, and each SQL name derived from it spells them already). A check is
			 * its v1 name, which v1 holds unique only within its relation, and its ordinal.
			 */
			const named1 = (kind: string) => `${kind}_${String(i)}`
			switch (kindOf(s)) {
				case "key": {
					const side = at(s, "side")
					const name = named1("key")
					if (Arr.isReadonlyArrayNonEmpty(listAt(at(side, "selection"), "conjuncts"))) {
						filteredKey(side, layerName)
						break
					}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					const g = within(top, `constraint ${name}`)
					built.push({
						declaration: g.declaration,
						value: {
							name,
							disclosure: "hidden",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
							rule: { kind: "key", side: sideOf(g, leaves, side) }
=======
							rule: { kind: "key", side: sideOf(g, leaves, side, fieldsOf) }
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
							rule: { kind: "key", side: sideOf(g, leaves, side, fieldsOf) }
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
							rule: { kind: "key", side: sideOf(g, leaves, side, fieldsOf) }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						},
						reads: [textAt(side, "relation")]
					})
					break
				}
				case "contained": {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					const name = named1("in", textAt(at(s, "left"), "relation"))
=======
					const name = named1("in")
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
					const name = named1("in")
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
					const name = named1("in")
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					const name = named1("in")
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					const g = within(top, `constraint ${name}`)
					built.push({
						declaration: g.declaration,
						value: {
							name,
							disclosure: "hidden",
							rule: {
								kind: "inclusion",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
								from: sideOf(g, leaves, at(s, "left")),
								to: sideOf(g, leaves, at(s, "right"))
=======
								from: sideOf(g, leaves, at(s, "left"), fieldsOf),
								to: sideOf(g, leaves, at(s, "right"), fieldsOf)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
								from: sideOf(g, leaves, at(s, "left"), fieldsOf),
								to: sideOf(g, leaves, at(s, "right"), fieldsOf)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
								from: sideOf(g, leaves, at(s, "left"), fieldsOf),
								to: sideOf(g, leaves, at(s, "right"), fieldsOf)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
							}
						},
						reads: [textAt(at(s, "left"), "relation"), textAt(at(s, "right"), "relation")]
					})
					break
				}
				case "check": {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					const name = `${textAt(s, "relation")}_${textAt(s, "name")}`
=======
					const name = `${textAt(s, "name")}_${String(i)}`
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
					const name = `${textAt(s, "name")}_${String(i)}`
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
					const name = `${textAt(s, "name")}_${String(i)}`
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					const name = `${textAt(s, "name")}_${String(i)}`
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					const g = within(top, `constraint ${name}`)
					built.push({
						declaration: g.declaration,
						value: {
							name,
							disclosure: "hidden",
							rule: {
								kind: "tuple",
								relation: textAt(s, "relation"),
								predicate: exprOf(g, leaves, at(s, "predicate"))
							}
						},
						reads: [textAt(s, "relation")]
					})
					break
				}
				case "series": {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					const name = named1("dense", textAt(s, "relation"))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					const name = named1("dense")
					const relation = textAt(s, "relation")
					const attribute = textAt(s, "field")
					const place = Arr.findFirst(
						placed,
						(p) => p.relation === relation && p.attribute === attribute
					)
					if (Option.isSome(place)) {
						owned.add(place.value)
					}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					built.push({
						declaration: `constraint ${name}`,
						value: {
							name,
							disclosure: "hidden",
							rule: {
								kind: "denseSequence",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
								relation: textAt(s, "relation"),
								attribute: textAt(s, "field")
							}
						},
						reads: [textAt(s, "relation")]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
								relation,
								attribute,
								writing: Option.isSome(place)
									? { kind: "position", order: place.value.order }
									: { kind: "caller" }
							}
						},
						reads: [relation]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					})
					break
				}
				case "family": {
					const member = at(s, "member")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					const name = named1("sequence", textAt(member, "relation"))
=======
					const name = named1("sequence")
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
					const name = named1("sequence")
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
					const name = named1("sequence")
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					const name = named1("sequence")
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					const g = within(top, `constraint ${name}`)
					if (textAt(s, "order") !== "ordered") {
						gap(g, `a family ordered ${textAt(s, "order")}`)
					}
					built.push({
						declaration: g.declaration,
						value: {
							name,
							disclosure: "hidden",
							rule: {
								kind: "sequence",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
								member: sideOf(g, leaves, member),
								slots: {
									owner: textAt(at(s, "slots"), "owner"),
									count: textAt(at(s, "slots"), "count")
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
								}
=======
								},
								writing: { kind: "caller" }
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
								member: sideOf(g, leaves, member, fieldsOf),
								slots: {
									owner: textAt(at(s, "slots"), "owner"),
									count: textAt(at(s, "slots"), "count")
								},
								writing: { kind: "caller" }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
							}
						},
						reads: [textAt(member, "relation"), textAt(at(s, "slots"), "owner")]
					})
					break
				}
				case "tree": {
					const member = at(s, "member")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					const name = named1("hierarchy", textAt(member, "relation"))
=======
					const name = named1("hierarchy")
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
					const name = named1("hierarchy")
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
					const name = named1("hierarchy")
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					const name = named1("hierarchy")
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					const g = within(top, `constraint ${name}`)
					const treeRoot = textsAt(s, "root")
					if (!Arr.isReadonlyArrayNonEmpty(treeRoot)) {
						gap(g, "a tree of no root")
						break
					}
					built.push({
						declaration: g.declaration,
						value: {
							name,
							disclosure: "hidden",
							rule: {
								kind: "hierarchy",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
								member: sideOf(g, leaves, member),
=======
								member: sideOf(g, leaves, member, fieldsOf),
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
								member: sideOf(g, leaves, member, fieldsOf),
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
								member: sideOf(g, leaves, member, fieldsOf),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
								slots: {
									owner: textAt(at(s, "slots"), "owner"),
									count: textAt(at(s, "slots"), "count")
								},
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
								root: treeRoot
=======
								root: treeRoot,
								writing: { kind: "caller" }
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
								root: treeRoot,
								writing: { kind: "caller" }
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
								root: treeRoot,
								writing: { kind: "caller" }
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
								root: treeRoot,
								writing: { kind: "caller" }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
							}
						},
						reads: [textAt(member, "relation"), textAt(at(s, "slots"), "owner")]
					})
					break
				}
				case "mutable":
				case "unit":
					break
				default:
					gap(within(top, `a ${kindOf(s)} statement of ${layerName}`), `a ${kindOf(s)} statement`)
			}
		}
		for (const f of listAt(layer, "functions")) {
			gap(within(top, `function ${textAt(f, "name")}`), "a declared function")
		}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		constraints.set(layerName, built)
	}

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		for (const place of placed) {
			if (!owned.has(place)) {
				const name = `place_${place.relation}_${place.attribute}`
				built.push({
					declaration: `constraint ${name}`,
					value: {
						name,
						disclosure: "hidden",
						rule: {
							kind: "denseSequence",
							relation: place.relation,
							attribute: place.attribute,
							writing: { kind: "position", order: place.order }
						}
					},
					reads: [place.relation]
				})
			}
		}
		constraints.set(layerName, built)
	}

	/**
	 * Programs' parameters typed by the refinements they meet, to a fixpoint: a reader that binds its parameter to a
	 * query's refined one meets that refinement too, so a typing propagates up every chain of bound queries.
	 */
	const refinedAll = (): {
		readonly queries: ReadonlyArray<Built<Query>>
		readonly updatePrograms: ReadonlyArray<Built<UpdateProgram>>
	} => {
		const quiet: Gather = { declaration: "", gaps: [], approximations: [] }
		let qs: ReadonlyArray<Built<Query>> = [...logins.queries, ...liftedQueries]
		let us: ReadonlyArray<Built<UpdateProgram>> = logins.updatePrograms
		for (let pass = 0; pass <= qs.length + us.length; pass++) {
			const types = new Map(
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
				Arr.map(qs, (q) => [q.value.name, new Map(Arr.map(q.value.params, (p) => [p.name, p.type] as const))] as const)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				Arr.map(
					qs,
					(q) =>
						[
							q.value.name,
							new Map(Arr.map(q.value.params, (p) => [p.name, p.type] as const))
						] as const
				)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			)
			const callee = (query: string, param: string): Type | undefined => {
				const t = types.get(query)?.get(param)
				return t?.kind === "scalar" ? t.type : undefined
			}
			const before = canonicalText(Arr.map(qs, (q) => q.value.params))
			qs = Arr.map(qs, (q) => refinedParams(quiet, headings, named, callee, q))
			us = Arr.map(us, (u) => refinedParams(quiet, headings, named, callee, u))
			if (canonicalText(Arr.map(qs, (q) => q.value.params)) === before) {
				break
			}
		}
		const types = new Map(
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			Arr.map(qs, (q) => [q.value.name, new Map(Arr.map(q.value.params, (p) => [p.name, p.type] as const))] as const)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			Arr.map(
				qs,
				(q) =>
					[
						q.value.name,
						new Map(Arr.map(q.value.params, (p) => [p.name, p.type] as const))
					] as const
			)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		)
		const callee = (query: string, param: string): Type | undefined => {
			const t = types.get(query)?.get(param)
			return t?.kind === "scalar" ? t.type : undefined
		}
		return {
			queries: Arr.map(qs, (q) => refinedParams(top, headings, named, callee, q)),
			updatePrograms: Arr.map(us, (u) => refinedParams(top, headings, named, callee, u))
		}
	}
	const { queries, updatePrograms } = refinedAll()
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const left = new Set(Arr.map(gaps, (x) => x.declaration))
	const relationLeft = (r: string) =>
		Str.startsWith("enumeration ")(r) ? left.has(r) : left.has(`relation ${r}`)
	let changed = true
	while (changed) {
		changed = false
		for (const built of [
			...Arr.flatMap(Arr.fromIterable(relations.values()), (b) => b),
			...Arr.flatMap(Arr.fromIterable(constraints.values()), (b) => b),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			...logins.queries,
			...liftedQueries,
			...logins.updatePrograms,
=======
			...queries,
			...updatePrograms,
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			...queries,
			...updatePrograms,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			...queries,
			...updatePrograms,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			...queries,
			...updatePrograms,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			...logins.policies
		]) {
			if (!left.has(built.declaration)) {
				const dropped = Arr.findFirst(built.reads, relationLeft)
				if (Option.isSome(dropped)) {
					left.add(built.declaration)
					gaps.push({
						declaration: built.declaration,
						construct: Str.startsWith("enumeration ")(dropped.value)
							? `holds a value of the left-out ${dropped.value}`
							: `reads the left-out relation ${dropped.value}`
					})
					changed = true
				}
			}
		}
	}
	const kept = <T>(built: ReadonlyArray<Built<T>>): ReadonlyArray<T> =>
		Arr.map(
			Arr.filter(built, (b) => !left.has(b.declaration)),
			(b) => b.value
		)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	const keptQueries = kept([...logins.queries, ...liftedQueries])
	const keptPrograms = kept(logins.updatePrograms)
=======
	const keptQueries = kept(queries)
	const keptPrograms = kept(updatePrograms)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	const keptQueries = kept(queries)
	const keptPrograms = kept(updatePrograms)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	const keptQueries = kept(queries)
	const keptPrograms = kept(updatePrograms)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	const keptQueries = kept(queries)
	const keptPrograms = kept(updatePrograms)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const programs = new Set([
		...Arr.map(keptQueries, (q) => q.name),
		...Arr.map(keptPrograms, (u) => u.name)
	])
	const readable = (name: string) =>
		programs.has(name) || (headings.has(name) && !relationLeft(name))
	const principals = Arr.map(kept(logins.principals), (p) => ({
		...p,
		reads: Arr.dedupe(Arr.filter(p.reads, readable)),
		updates: Arr.dedupe(Arr.filter(p.updates, (u) => programs.has(u)))
	}))
	const principalNames = new Set(Arr.map(principals, (p) => p.name))
	const policies = Arr.filter(kept(logins.policies), (p) => principalNames.has(p.principal))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	const loginRoles = Arr.flatMap(kept(logins.loginRoles), (l): ReadonlyArray<LoginRole> => {
		const held = Arr.filter(l.principals, (p) => principalNames.has(p))
		return Arr.isReadonlyArrayNonEmpty(held) ? [{ ...l, principals: held }] : []
	})
	const endpoints = Arr.flatMap(kept(logins.endpoints), (e): ReadonlyArray<Endpoint> => {
		if (!principalNames.has(e.principal)) {
			return []
		}
		if (e.kind !== "http") {
			return [e]
		}
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	/**
	 * Every login role v1 declares, with every principal of it the import keeps; a principal the import leaves out (its declaration
	 * gapped) is a gap of the role naming it, and a role none of whose principals is kept is a gap too, never dropped
	 * unnamed.
	 */
	const loginRoles = Arr.flatMap(kept(logins.loginRoles), (l): ReadonlyArray<LoginRole> => {
		const held = Arr.filter(l.principals, (p) => principalNames.has(p))
		for (const p of Arr.filter(l.principals, (q) => !principalNames.has(q))) {
			gap(within(top, `login role ${l.name}`), `a principal left out (${p})`)
		}
		return Arr.isReadonlyArrayNonEmpty(held) ? [{ ...l, principals: held }] : []
	})
	const endpoints = Arr.flatMap(kept(logins.endpoints), (e): ReadonlyArray<Endpoint> => {
		if (e.kind !== "http") {
			const tools = Arr.filter(e.tools, (t) => programs.has(t.program))
			return Arr.isReadonlyArrayNonEmpty(tools) ? [{ ...e, tools }] : []
		}
		if (!principalNames.has(e.principal)) {
			return []
		}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		const routes = Arr.filter(e.routes, (r) => programs.has(r.program))
		return Arr.isReadonlyArrayNonEmpty(routes) ? [{ ...e, routes }] : []
	})
	const order = layerOrder(layers, root)
	const first = Option.getOrElse(Arr.head(order), () => root)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	/**
	 * Each sum's tags, in the first layer beside it: the roster v1's variant names where its labels are exactly the
	 * arms' tags, else an ordered enumeration `<Sum>Tag` of the arms' tags in v1's arm order, which the import adds.
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	/**
	 * Each sum's tags, in the first layer beside it: the roster v1's variant names where its labels are exactly the
	 * arms' tags (one enumeration, nominal: moved to the first layer from whichever layer declared it, so the sum's tag
	 * and every column of the roster are one type), else an ordered enumeration `<Sum>Tag` of the arms' tags in v1's arm
	 * order, which the import adds.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	 */
	const firstEnumerations = enumerations.get(first) ?? []
	const sums = Arr.map(Arr.fromIterable(named.sums.values()), (sum): SumType => {
		const armTags = Arr.map(sum.arms, (arm) => arm.tag)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		const roster = Arr.findFirst(firstEnumerations, (e) => e.value.name === sum.tags)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		const declaring = Arr.findFirst(Arr.fromIterable(enumerations), ([, es]) =>
			Arr.some(es, (e) => e.value.name === sum.tags)
		)
		const roster = Option.flatMap(declaring, ([, es]) => Arr.findFirst(es, (e) => e.value.name === sum.tags))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		const sameLabels = Option.match(roster, {
			onNone: () => false,
			onSome: (e) =>
				Arr.join(Arr.sort(e.value.values.values, codePoints), "\n") ===
				Arr.join(Arr.sort(armTags, codePoints), "\n")
		})
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		if (sameLabels) {
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		if (sameLabels && Option.isSome(declaring) && Option.isSome(roster)) {
			const [layerName, es] = declaring.value
			if (layerName !== first) {
				enumerations.set(layerName, Arr.filter(es, (e) => e !== roster.value))
				firstEnumerations.push(roster.value)
			}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			return sum
		}
		const tags = `${sum.name}Tag`
		firstEnumerations.push({
			declaration: `enumeration ${tags}`,
			value: { name: tags, values: { kind: "ordered", values: armTags } },
			reads: []
		})
		return { ...sum, tags }
	})
	enumerations.set(first, firstEnumerations)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const schemas = Arr.map(order, (layerName): Schema => {
		const layer = Option.getOrElse(
			Arr.findFirst(layers, (l) => textAt(l, "name") === layerName),
			(): Json => ""
		)
		return {
			name: layerName,
			bases: textsAt(layer, "bases"),
			refinements: layerName === first ? Arr.fromIterable(named.refinements.values()) : [],
			enumerations: kept(enumerations.get(layerName) ?? []),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			sums: layerName === first ? Arr.fromIterable(named.sums.values()) : [],
=======
			sums: layerName === first ? sums : [],
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			sums: layerName === first ? sums : [],
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			sums: layerName === first ? sums : [],
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			sums: layerName === first ? sums : [],
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			relations: kept(relations.get(layerName) ?? []),
			constraints: kept(constraints.get(layerName) ?? []),
			lockGroups: kept(lockGroups.get(layerName) ?? []),
			functions: [],
			claims: layerName === root ? kept(logins.claims) : [],
			policies: layerName === root ? policies : [],
			queries: layerName === root ? keptQueries : [],
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			updatePrograms: layerName === root ? keptPrograms : [],
			principals: layerName === root ? principals : [],
			loginRoles: layerName === root ? loginRoles : [],
			endpoints: layerName === root ? endpoints : [],
			flows: []
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			snapshots: [],
			updatePrograms: layerName === root ? keptPrograms : [],
			principals: layerName === root ? principals : [],
			loginRoles: layerName === root ? loginRoles : [],
			psqlLogins: [],
			publications: [],
			endpoints: layerName === root ? endpoints : [],
			flows: [],
			watches: []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		}
	})
	return {
		input: {
			format: descFormat,
			version: descVersion,
			description: {
				root,
				schemas: Arr.isReadonlyArrayNonEmpty(schemas) ? schemas : [emptyLayer(root)]
			},
			spans: { files: [], spans: [] },
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			emit: { exports: [] }
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			emit: {
				exports: Arr.map(loginRoles, (l) => ({
					kind: "loginRole" as const,
					name: l.name,
					module: importedModule(root),
					export: l.name
				}))
			}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		},
		gaps,
		approximations
	}
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * The one module an imported installation's exports stand in, by its root: each login role's, so its generated module
 * (`<root>.schema.g.js`) exports the login's endpoints, which the oracle's candidate host serves.
 */
export const importedModule = (root: string): string => `${root}.schema.ts`

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const emptyLayer = (name: string): Schema => ({
	name,
	bases: [],
	refinements: [],
	enumerations: [],
	sums: [],
	relations: [],
	constraints: [],
	lockGroups: [],
	functions: [],
	claims: [],
	policies: [],
	queries: [],
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	updatePrograms: [],
	principals: [],
	loginRoles: [],
	endpoints: [],
	flows: []
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	snapshots: [],
	updatePrograms: [],
	principals: [],
	loginRoles: [],
	psqlLogins: [],
	publications: [],
	endpoints: [],
	flows: [],
	watches: []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
})

/**
 * The enumerations a heading's types name, each as its declaration (`enumeration <name>`): a relation holding a value
 * of a left-out enumeration is left out after it, so the one cause is reported at the enumeration, never as unknown
 * declarations at each of its uses.
 */
const enumerationsIn = (
	attributes: ReadonlyArray<{ readonly type: Type }>
): ReadonlyArray<string> => {
	const found: Array<string> = []
	const walk = (value: unknown): void => {
		if (Arr.isArray(value)) {
			for (const v of value) {
				walk(v)
			}
		} else if (isRecord(value)) {
			const kind = Option.getOrUndefined(Record.get(value, "kind"))
			const name = Option.getOrUndefined(Record.get(value, kind === "set" ? "enumeration" : "name"))
			if ((kind === "enum" || kind === "set") && typeof name === "string") {
				found.push(`enumeration ${name}`)
			}
			for (const v of Record.values(value)) {
				walk(v)
			}
		}
	}
	walk(Arr.map(attributes, (a) => a.type))
	return Arr.dedupe(found)
}

/** The relations a query's rules name (their relation sources, inline queries' included). */
const relationsRead = (query: Json): ReadonlyArray<string> => {
	const found: Array<string> = []
	const walk = (node: Json): void => {
		if (isArray(node)) {
			for (const item of node.items) {
				walk(item)
			}
		} else if (isObject(node)) {
			if (
				kindOf(node) === "relation" &&
				node.members.size === 2 &&
				!isUndefined(at(node, "name"))
			) {
				found.push(textAt(node, "name"))
			}
			for (const value of node.members.values()) {
				walk(value)
			}
		}
	}
	walk(query)
	return found
}

/**
 * The layers in the order SemanticDesc states (packages/schema/src/desc.ts): each after all its bases, the root last; among layers that may come next, the
 * least name first.
 */
const layerOrder = (layers: ReadonlyArray<Json>, root: string): ReadonlyArray<string> => {
	const bases = new Map(Arr.map(layers, (l) => [textAt(l, "name"), textsAt(l, "bases")] as const))
	const placed: Array<string> = []
	const done = new Set<string>()
	const rest = new Set(Arr.filter(Arr.fromIterable(bases.keys()), (n) => n !== root))
	while (rest.size > 0) {
		const ready = Arr.sort(
			Arr.filter(Arr.fromIterable(rest), (n) => Arr.every(bases.get(n) ?? [], (b) => done.has(b))),
			codePoints
		)
		const next = Arr.head(ready)
		if (Option.isNone(next)) {
			break
		}
		placed.push(next.value)
		done.add(next.value)
		rest.delete(next.value)
	}
	placed.push(root)
	return placed
}
