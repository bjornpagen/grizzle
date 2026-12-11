/**
 * What the equality forms' property reads (bind-equalities.test.ts): each form an emitter may write of an equality of
 * T's a and b with two driving values, built by hand, each where a read of T stands (a level's item after S, a level's
 * one item at literals, a DELETE's target using S), and the statement of each. Two forms equate a set's value, a cast of
 * a to the set domain (bind.fixtures.ts `sBits`) in a union with a constant set, which no index holds; two equate a's
 * text and b's, each a computed key whose value no bound sizes, in either order; two equate a's money, a cast of a to
 * the money domain T's m is declared by (bind.fixtures.ts `mMoney`) or to money itself, which no hash class serves and
 * a B-tree entry holds; one equates e cast to the base of the domain it is declared by with a sub-select, e as
 * PostgreSQL reads it (sql/bind.ts relabeled).
 */

import { assert } from "@bjornpagen/testing/assert"
import { type FiniteSpace, element, finite } from "@bjornpagen/testing/gen"
import { Array as Arr, Order } from "effect"
import type { TypeRef } from "#compiler/core/literal.ts"
import { type Delete, type Expr, nameKey, type Select } from "#compiler/sql/ast.ts"
import {
	and,
	binary,
	call,
	cast,
	col,
	compareRows,
	core,
	eq,
	isIn,
	keyedSet,
	lit,
	not,
	objectName,
	operandSelect,
	param,
	sameTypeRef,
	select,
	subquery,
	table,
	target,
	types
} from "#compiler/sql/build.ts"
import { printExpr } from "#compiler/sql/print.ts"
import { digestedTypes } from "#compiler/sql/type-schemas.ts"
import { columnTypes } from "#compiler/sql/uncast.ts"
import { writtenCorrelated } from "#compiler/sql/written.ts"
import { catalog, mMoney, sBits } from "#test/unit/sql/bind.fixtures.ts"

/** The forms an emitter may write of a conjunct over T's a and b and two values, each built by conjunctOf. */
export const equalityForms = [
	"two column equalities",
	"a row equality",
	"a row equality, its rows swapped",
	"a NOT of a row inequality",
	"an IS TRUE of the equalities",
	"an IS TRUE of a row equality",
	"an equality of a computed column",
	"equalities of the columns' identities of arithmetic",
	"a row equality of a column's float zero sum",
	"an equality of T's columns with each other",
	"a held comparison of a column with a parameter",
	"a computed column's membership in a list",
	"an equality of a computed set",
	"an equality of a computed set beside a column's",
	"equalities of two computed texts",
	"equalities of two computed texts, the greater first",
	"an equality of a computed money",
	"an equality of a computed builtin money",
	"an equality of e cast to its domain's base with a sub-select of a value"
] as const

type EqualityForm = (typeof equalityForms)[number]

/**
 * What the binder makes of a conjunct over T: a read of T bound at its keys, each a column or a computed key (a
 * function of T's columns alone, by its printed text in parentheses, as requests.ts keyTermText spells it), sorted
 * (`keyed`); an equality of a key of T with a value no binding reads, an internal compiler error (`refused`); T read
 * whole through the partial B-tree of its first key, a, whose predicate is the conjunct as printed, where the conjunct is
 * an equality of two of T's columns, a condition of its row alone whose class holds the two alone (`predicate`;
 * sql/bind.ts rowConjuncts, docs/limits.md "Keys and indexes"); or T read whole, where the conjunct equates no key of T
 * with a value (`whole`).
 */
type EqualityOutcome =
	| { readonly kind: "keyed"; readonly keys: Array<string> }
	| { readonly kind: "refused" }
	| { readonly kind: "predicate"; readonly keys: Array<string>; readonly predicate: string }
	| { readonly kind: "whole" }

/** Where the read of T stands, its values S's columns or literals. */
export const equalityPlaces = [
	"a level's item after S",
	"a level's one item at literals",
	"a DELETE's target using S"
] as const

type EqualityPlace = (typeof equalityPlaces)[number]

export interface EqualityCase {
	readonly form: EqualityForm
	readonly place: EqualityPlace
}

/** Every form at every place. */
export const equalityCases: FiniteSpace<EqualityCase> = finite((source) => ({
	form: element(equalityForms)(source),
	place: element(equalityPlaces)(source)
}))

/** The conjunct of `form` over T's a and b and the values `x` and `y`. */
const conjunctOf = (form: EqualityForm, x: Expr, y: Expr): Expr => conjunctOver("t", form, x, y)

/**
 * The conjunct of `form` over the a and b of T read as `alias` and the values `x` and `y`. A held comparison of a column
 * with a parameter is metis UserEmailStored's search (R40's held boolean), `(strpos(email, $1) > 0) = true`: its side
 * reads T beside a parameter, no key an index holds, so a filter. An equality of a computed set is the null suite's
 * positions aggregate's (test/pg/null/positions.test.ts), a set of a code's union with a constant set equal to a value's
 * set, `(a::app.s_bits | '01'::app.s_bits) = x::app.s_bits`: a computed key of a bit string, which no hash class serves
 * and no bound sizes, so a filter too. Equalities of two computed texts are the null suite's positions filter's
 * (test/pg/null/positions.test.ts), a text subscript's membership beside a numeric's equality: `a::text = x::text` and
 * `b::text = y::text`, two computed keys whose values no bound sizes, which no B-tree entry is proved to hold and a hash
 * index holds one alone, written with a's first or b's. An equality of a computed money is a's value cast to the money
 * domain T's m is declared by, `a::app.m_money = x::app.m_money`: no hash class serves money, but its 8 bytes are a
 * width a bound sizes (T's `namedFamilies`), which a B-tree entry holds, so a key, as m itself is; and an equality of a
 * computed builtin money is a's value cast to money itself, `a::money = x::money`, of the same 8 bytes, so a key alike.
 * An equality of e cast to its domain's base with a sub-select of a value, `e::integer = (SELECT x)`, is of e as
 * PostgreSQL reads it, a relabel its index matching strips, which no binding reads beside a sub-link: the missed index
 * of e.
 */
const conjunctOver = (alias: string, form: EqualityForm, x: Expr, y: Expr): Expr => {
	const a = col(alias, "a")
	const b = col(alias, "b")
	const setEquality = eq(binary("|", cast(a, sBits), lit.bits("01", sBits)), cast(x, sBits))
	const aText = eq(cast(a, types.text), cast(x, types.text))
	const bText = eq(cast(b, types.text), cast(y, types.text))
	switch (form) {
		case "two column equalities":
			return and([eq(a, x), eq(b, y)])
		case "a row equality":
			return compareRows("=", [
				[a, x],
				[b, y]
			])
		case "a row equality, its rows swapped":
			return compareRows("=", [
				[x, a],
				[y, b]
			])
		case "a NOT of a row inequality":
			return not(
				compareRows("<>", [
					[a, x],
					[b, y]
				])
			)
		case "an IS TRUE of the equalities":
			return { kind: "isTrue", expr: and([eq(a, x), eq(b, y)]) }
		case "an IS TRUE of a row equality":
			return {
				kind: "isTrue",
				expr: compareRows("=", [
					[a, x],
					[b, y]
				])
			}
		case "an equality of a computed column":
			return eq(binary("*", a, lit.int(2, types.integer)), x)
		case "equalities of the columns' identities of arithmetic":
			return and([
				eq(binary("+", a, lit.int(0, types.bigint)), x),
				eq(
					y,
					binary(
						"*",
						{ kind: "literal", value: { kind: "decimal", value: "1.00" }, type: types.numeric },
						binary("-", b, lit.int(0, types.integer))
					)
				)
			])
		case "a row equality of a column's float zero sum":
			return compareRows("=", [
				[binary("+", a, lit.float(0, types.double)), x],
				[b, y]
			])
		case "an equality of T's columns with each other":
			return eq(a, b)
		case "a computed column's membership in a list":
			return isIn(binary("*", a, lit.int(2, types.integer)), [x, y])
		case "a held comparison of a column with a parameter":
			return eq(
				binary(
					">",
					call("strpos", [cast(b, types.text), param(1, types.text)]),
					lit.int(0, types.integer)
				),
				lit.bool(true)
			)
		case "an equality of a computed set":
			return setEquality
		case "an equality of a computed set beside a column's":
			return and([setEquality, eq(b, y)])
		case "equalities of two computed texts":
			return and([aText, bText])
		case "equalities of two computed texts, the greater first":
			return and([bText, aText])
		case "an equality of a computed money":
			return eq(cast(a, mMoney), cast(x, mMoney))
		case "an equality of a computed builtin money":
			return eq(cast(a, types.money), cast(x, types.money))
		case "an equality of e cast to its domain's base with a sub-select of a value":
			return eq(
				cast(col(alias, "e"), types.integer),
				subquery(writtenCorrelated, () => operandSelect(core([target(x)], [], [])))
			)
	}
}

/** The statement of a case: T read where it stands at its form's conjunct. */
export const equalityStatement = (c: EqualityCase): Select | Delete => {
	const s = table("app", "s", "s")
	const k = col("s", "k")
	const w = col("s", "w")
	switch (c.place) {
		case "a level's item after S":
			return select(
				keyedSet(
					[target(col("t", "b"))],
					[s, table("app", "t", "t")],
					[conjunctOf(c.form, k, w)],
					"a read of T after S"
				)
			)
		case "a level's one item at literals":
			return select(
				keyedSet(
					[target(col("t", "b"))],
					[table("app", "t", "t")],
					[conjunctOf(c.form, lit.int(1, types.integer), lit.int(2, types.integer))],
					"a read of T"
				)
			)
		case "a DELETE's target using S":
			return {
				kind: "delete",
				with: { kind: "none" },
				table: objectName("app", "t"),
				alias: "t",
				using: [s],
				where: [conjunctOf(c.form, k, w)],
				returning: []
			}
	}
}

/** The columns and literals `e` reads, through the forms conjunctOf writes; any other form is a leaf itself. */
const leavesOf = (e: Expr): ReadonlyArray<Expr> => {
	if (e.kind === "binary") {
		return [...leavesOf(e.left), ...leavesOf(e.right)]
	}
	if (e.kind === "rowCompare") {
		return Arr.flatMap(e.pairs, ([left, right]) => [...leavesOf(left), ...leavesOf(right)])
	}
	if (e.kind === "not" || e.kind === "isTrue") {
		return leavesOf(e.expr)
	}
	if (e.kind === "and") {
		return Arr.flatMap(e.args, leavesOf)
	}
	if (e.kind === "inList") {
		return [...leavesOf(e.expr), ...Arr.flatMap(e.list, leavesOf)]
	}
	if (e.kind === "call") {
		return Arr.flatMap(e.args, leavesOf)
	}
	if (e.kind === "cast") {
		return leavesOf(e.expr)
	}
	return [e]
}

/** Whether `e` reads a column of T. */
const readsT = (e: Expr): boolean =>
	Arr.some(leavesOf(e), (leaf) => leaf.kind === "column" && leaf.table === "t")

/** Whether `e` reads a value: a column of another table, a literal or a parameter. */
const readsValue = (e: Expr): boolean =>
	Arr.some(
		leavesOf(e),
		(leaf) =>
			(leaf.kind === "column" && leaf.table !== "t") ||
			leaf.kind === "literal" ||
			leaf.kind === "param"
	)

/**
 * Whether `e` is a computed key of T: no bare column, a function of T's columns and constants alone (it reads a column
 * of T, and no other column or parameter).
 */
const computedOfT = (e: Expr): boolean =>
	e.kind !== "column" &&
	readsT(e) &&
	Arr.every(
		leavesOf(e),
		(leaf) => (leaf.kind === "column" && leaf.table === "t") || leaf.kind === "literal"
	)

/** A type as a key's identity names it: a named type of one of the catalog's installed schemas in none (digestedTypes),
 * so the key is the one expression in every installation, and any other type as it stands. */
const identityType = (t: TypeRef): TypeRef =>
	t.kind === "named" && catalog.installed.has(t.schema) ? { ...t, schema: digestedTypes } : t

/** A computed key's expression as printed: its columns unqualified and its types as its identity names them
 * (identityType), through the binary operators, casts and columns the forms' computed keys are built of, the key's
 * identity. */
const computedPrinted = (e: Expr): string => {
	const unqualified = (x: Expr): Expr =>
		x.kind === "column"
			? { ...x, table: undefined }
			: x.kind === "binary"
				? { ...x, left: unqualified(x.left), right: unqualified(x.right) }
				: x.kind === "cast"
					? { ...x, expr: unqualified(x.expr), type: identityType(x.type) }
					: x
	return printExpr(unqualified(e))
}

/** A computed key's text as a request states it: its expression as printed (computedPrinted), in parentheses. */
const computedText = (e: Expr): string => `(${computedPrinted(e)})`

/**
 * The equalities `e` is, side by side, where it is a conjunction of equalities: a row equality read item by item, a NOT
 * of an inequality as the equality, an IS TRUE as what it asserts; none where it is anything else.
 */
const equalitiesOf = (e: Expr): ReadonlyArray<readonly [Expr, Expr]> | undefined => {
	if (e.kind === "isTrue") {
		return equalitiesOf(e.expr)
	}
	if (e.kind === "not") {
		return e.expr.kind === "binary" && e.expr.op === "<>"
			? equalitiesOf(eq(e.expr.left, e.expr.right))
			: e.expr.kind === "rowCompare" && e.expr.op === "<>"
				? e.expr.pairs
				: undefined
	}
	if (e.kind === "and") {
		const parts = Arr.map(e.args, equalitiesOf)
		return Arr.every(parts, (part) => part !== undefined) ? Arr.flatten(parts) : undefined
	}
	if (e.kind === "rowCompare") {
		return e.op === "=" ? e.pairs : undefined
	}
	if (e.kind !== "binary" || e.op !== "=") {
		return undefined
	}
	return [[e.left, e.right]]
}

/** Whether `e` is a number literal whose text is `text`: an integer's, a float's or a numeric's at any scale. */
const isNumberLiteral = (e: Expr, value: number): boolean =>
	e.kind === "literal" &&
	(e.value.kind === "int" || e.value.kind === "float" || e.value.kind === "decimal") &&
	Number(e.value.value) === value

/** A side as an equality compares it: an identity of arithmetic with a number literal, `x + 0`, `x - 0`, `x * 1` and
 * their mirrors, compares as `x`. */
const comparedSide = (e: Expr): Expr => {
	if (e.kind !== "binary") {
		return e
	}
	const zero = e.op === "+" || e.op === "-" ? 0 : e.op === "*" ? 1 : undefined
	if (zero === undefined) {
		return e
	}
	if (isNumberLiteral(e.right, zero)) {
		return comparedSide(e.left)
	}
	return e.op !== "-" && isNumberLiteral(e.left, zero) ? comparedSide(e.right) : e
}

/**
 * Whether `e`'s value is a set's: a cast to the set domain (bind.fixtures.ts `sBits`) or a literal of it, or a bit
 * string's `|` or `&` of one. No hash class serves a bit string, and no field of T is declared by the set domain, so
 * no bound sizes its value either: no index holds a key of one. Money is no set's: no hash class serves it either, but
 * its 8 bytes, money's own or its domain's T's m is declared by (bind.fixtures.ts `mMoney`), a B-tree entry holds, so a
 * key.
 */
const setValued = (e: Expr): boolean =>
	((e.kind === "cast" || e.kind === "literal") && sameNamed(e.type, sBits)) ||
	(e.kind === "binary" &&
		(e.op === "|" || e.op === "&") &&
		(setValued(e.left) || setValued(e.right)))

/** Whether two types are one named type, by schema and name. */
const sameNamed = (left: TypeRef, right: TypeRef): boolean =>
	left.kind === "named" &&
	right.kind === "named" &&
	left.schema === right.schema &&
	left.name === right.name

/** The key of T a side is: a bare column of T, through its identities of arithmetic (comparedSide), or a computed
 * key of T (computedOfT) of no set's value (setValued); none for any other side. */
const keyOf = (side: Expr): string | undefined => {
	const s = comparedSide(side)
	return s.kind === "column" && s.table === "t"
		? s.column
		: computedOfT(s) && !setValued(s)
			? computedText(s)
			: undefined
}

/** The side of T an equality binds to a value, if it does: a key of T on one side (keyOf), a value on the other. */
const boundSide = ([left, right]: readonly [Expr, Expr]): Expr | undefined =>
	keyOf(left) !== undefined && !readsT(right)
		? left
		: keyOf(right) !== undefined && !readsT(left)
			? right
			: undefined

/**
 * The column of T a side is as PostgreSQL reads it, if it is one: a bare column of T, or one cast to the base of the
 * domain it is declared by (bind.fixtures.ts catalog), a relabel its index matching strips (indxpath.c
 * match_index_to_operand); none for any other side.
 */
const columnOfT = (e: Expr): string | undefined => {
	const column = e.kind === "cast" ? e.expr : e
	if (column.kind !== "column" || column.table !== "t") {
		return undefined
	}
	const t = catalog.table(nameKey(objectName("app", "t")))
	const base = t === undefined ? undefined : columnTypes(t, column.column)?.base
	return e.kind !== "cast" || (base !== undefined && sameTypeRef(e.type, base))
		? column.column
		: undefined
}

/** Whether a side's value is a text's, a cast to text: a value no bound sizes, which no B-tree entry is proved to hold. */
const textValued = (e: Expr): boolean => e.kind === "cast" && sameTypeRef(e.type, types.text)

/**
 * The keys a read of T binds at the sides of T its equalities bind (boundSide), sorted, each once: every column and
 * every computed key of a value a bound sizes, and of the computed keys of a text's value (textValued), which no
 * B-tree entry is proved to hold and a hash index holds one alone, the least by its expression as printed
 * (computedPrinted), whichever the equalities state first; each other a filter beside the read.
 */
const keptKeys = (sides: ReadonlyArray<Expr>): Array<string> => {
	const compared = Arr.map(sides, comparedSide)
	const [least] = Arr.sort(Arr.map(Arr.filter(compared, textValued), computedPrinted), Order.String)
	const kept = Arr.filter(compared, (side) => !textValued(side) || computedPrinted(side) === least)
	return Arr.dedupe(
		Arr.sort(
			Arr.flatMap(kept, (side) => {
				const key = keyOf(side)
				return key === undefined ? [] : [key]
			}),
			Order.String
		)
	)
}

/**
 * The equality of two columns of T a conjunct is, where its equalities (equalitiesOf) are that one alone: a condition of
 * T's row alone whose class holds its two columns alone, which PostgreSQL holds as stated (equivclass.c
 * generate_base_implied_equalities_no_const), so T read whole at it reads the partial B-tree of its first key, a (T
 * keyed by a, bind.fixtures.ts catalog), the equality that index's predicate, printed unqualified (computedPrinted);
 * none for any other conjunct.
 */
const ownEquality = (
	equalities: ReadonlyArray<readonly [Expr, Expr]> | undefined
): Expr | undefined => {
	const [first, ...rest] = equalities ?? []
	if (first === undefined || rest.length > 0) {
		return undefined
	}
	const [left, right] = first
	return left.kind === "column" &&
		right.kind === "column" &&
		left.table === "t" &&
		right.table === "t" &&
		left.column !== right.column
		? eq(left, right)
		: undefined
}

/**
 * The binder's outcome at `conjunct`, by a reading of the conjunct apart from the binder's (sql/bind.ts): keyed where
 * it is a key of T's membership in a list of constants, at that key (a membership in a list of an earlier item's
 * columns, which no seek reads, is refused), or a conjunction of equalities, each binding a key of T to a value
 * (boundSide), at the keys it keeps (keptKeys); T's own row's predicate where it is one equality of two columns of T
 * (ownEquality); whole where no equality's side is a key of T beside a value; refused otherwise. An equality of a
 * set's value (setValued) is a filter set aside first: it binds nothing and is no missed index, the read keyed at the
 * others' keys or whole. An equality with a sub-select binds nothing, no binding carrying a sub-link: refused where its
 * other side is a column of T as PostgreSQL reads it (columnOfT), whole otherwise.
 */
const outcomeOf = (conjunct: Expr): EqualityOutcome => {
	if (conjunct.kind === "binary" && conjunct.op === "=") {
		const side =
			conjunct.right.kind === "subquery"
				? conjunct.left
				: conjunct.left.kind === "subquery"
					? conjunct.right
					: undefined
		if (side !== undefined) {
			return columnOfT(side) === undefined ? { kind: "whole" } : { kind: "refused" }
		}
	}
	if (conjunct.kind === "inList" && !conjunct.not) {
		const key = keyOf(conjunct.expr)
		if (key !== undefined && !Arr.some(conjunct.list, (x: Expr) => readsT(x))) {
			return Arr.every(conjunct.list, (x: Expr) =>
				Arr.every(leavesOf(x), (leaf) => leaf.kind === "literal" || leaf.kind === "param")
			)
				? { kind: "keyed", keys: [key] }
				: { kind: "refused" }
		}
	}
	const equalities = equalitiesOf(conjunct)
	const binding =
		equalities === undefined
			? undefined
			: Arr.filter(equalities, ([l, r]) => !setValued(l) && !setValued(r))
	const bound =
		binding === undefined || !Arr.isReadonlyArrayNonEmpty(binding)
			? undefined
			: Arr.map(binding, boundSide)
	if (bound !== undefined && Arr.every(bound, (side) => side !== undefined)) {
		return { kind: "keyed", keys: keptKeys(bound) }
	}
	const own = ownEquality(equalities)
	if (own !== undefined) {
		return { kind: "predicate", keys: ["a"], predicate: computedPrinted(own) }
	}
	const keyed = Arr.some(
		binding ?? [],
		([l, r]) =>
			(keyOf(l) !== undefined && readsValue(r)) || (keyOf(r) !== undefined && readsValue(l))
	)
	return keyed || (equalities === undefined && readsT(conjunct) && readsValue(conjunct))
		? { kind: "refused" }
		: { kind: "whole" }
}

/**
 * The binder's outcome at a case's conjunct (outcomeOf), its values its place's: literals, or S's columns. A DELETE's
 * target asks no predicate: a condition of a row alone is the predicate of the index a read reads (docs/limits.md "Keys
 * and indexes"), and a write's target is read as its WHERE states it, at the keys its equalities bind or whole
 * (sql/bind.ts Binder `written`).
 */
export const caseOutcome = (c: EqualityCase): EqualityOutcome => {
	const outcome = outcomeOf(
		c.place === "a level's one item at literals"
			? conjunctOf(c.form, lit.int(1, types.integer), lit.int(2, types.integer))
			: conjunctOf(c.form, col("s", "k"), col("s", "w"))
	)
	return outcome.kind === "predicate" && c.place === "a DELETE's target using S"
		? { kind: "whole" }
		: outcome
}

/** The forms the binder cannot read at a level's item after S: each an internal compiler error there, a missed index. */
const missedForms: Arr.NonEmptyReadonlyArray<EqualityForm> = (() => {
	const missed = Arr.filter(
		equalityForms,
		(form) => caseOutcome({ form, place: "a level's item after S" }).kind === "refused"
	)
	return Arr.isReadonlyArrayNonEmpty(missed)
		? missed
		: assert.fail("some form of an equality is one the binder cannot read")
})()

/** Two reads of T in one level after S, as `t` and as `t2`, each at a form the binder cannot read. */
interface MissedPair {
	readonly first: EqualityForm
	readonly second: EqualityForm
}

/** Every missed form at the first read beside every missed form at the second. */
export const missedPairs: FiniteSpace<MissedPair> = finite((source) => ({
	first: element(missedForms)(source),
	second: element(missedForms)(source)
}))

/** The statement of a pair: S, then T as t at the first form and T as t2 at the second, each at S's k and w. */
export const missedPairStatement = (pair: MissedPair): Select =>
	select(
		keyedSet(
			[target(col("t", "b"))],
			[table("app", "s", "s"), table("app", "t", "t"), table("app", "t", "t2")],
			[
				conjunctOver("t", pair.first, col("s", "k"), col("s", "w")),
				conjunctOver("t2", pair.second, col("s", "k"), col("s", "w"))
			],
			"two reads of T after S"
		)
	)
