/**
 * What the equality forms' property reads (bind-equalities.test.ts): each form an emitter may write of an equality of
 * T's a and b with two driving values, built by hand, each where a read of T stands (a level's item after S, a level's
 * one item at literals, a DELETE's target using S), and the statement of each.
 */

import { type FiniteSpace, element, finite } from "@bjornpagen/testing/gen"
import { Array as Arr, Order } from "effect"
import type { Delete, Expr, Select } from "#compiler/sql/ast.ts"
import {
	and,
	binary,
	col,
	eq,
	isIn,
	keyedSet,
	lit,
	not,
	objectName,
	row,
	select,
	table,
	target,
	types
} from "#compiler/sql/build.ts"

/** The forms an emitter may write of a conjunct over T's a and b and two values, each built by conjunctOf. */
export const equalityForms = [
	"two column equalities",
	"a row equality",
	"a row equality, its rows swapped",
	"a NOT of a row inequality",
	"an IS TRUE of the equalities",
	"an IS TRUE of a row equality",
	"a row's membership in a list of rows",
	"an equality of a computed column",
	"equalities of the columns' identities of arithmetic",
	"a row equality of a column's float zero sum",
	"an equality of T's columns with each other"
] as const

export type EqualityForm = (typeof equalityForms)[number]

/**
 * What the binder makes of a conjunct over T: a read of T bound at a and b (`keyed`); an equality of a column of T with
 * a value no binding reads, an internal compiler error (`refused`); or T read whole, where the conjunct relates no
 * column of T to a value (`whole`).
 */
export type EqualityOutcome = "keyed" | "refused" | "whole"

/** Where the read of T stands, its values S's columns or literals. */
export const equalityPlaces = [
	"a level's item after S",
	"a level's one item at literals",
	"a DELETE's target using S"
] as const

export type EqualityPlace = (typeof equalityPlaces)[number]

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
const conjunctOf = (form: EqualityForm, x: Expr, y: Expr): Expr => {
	const a = col("t", "a")
	const b = col("t", "b")
	switch (form) {
		case "two column equalities":
			return and([eq(a, x), eq(b, y)])
		case "a row equality":
			return eq(row([a, b]), row([x, y]))
		case "a row equality, its rows swapped":
			return eq(row([x, y]), row([a, b]))
		case "a NOT of a row inequality":
			return not(binary("<>", row([a, b]), row([x, y])))
		case "an IS TRUE of the equalities":
			return { kind: "isTrue", expr: and([eq(a, x), eq(b, y)]) }
		case "an IS TRUE of a row equality":
			return { kind: "isTrue", expr: eq(row([a, b]), row([x, y])) }
		case "a row's membership in a list of rows":
			return isIn(row([a, b]), [row([x, y]), row([y, x])])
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
			return eq(row([binary("+", a, lit.float(0, types.double)), b]), row([x, y]))
		case "an equality of T's columns with each other":
			return eq(a, b)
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
					conjunctOf(c.form, k, w),
					"a read of T after S"
				)
			)
		case "a level's one item at literals":
			return select(
				keyedSet(
					[target(col("t", "b"))],
					[table("app", "t", "t")],
					conjunctOf(c.form, lit.int(1, types.integer), lit.int(2, types.integer)),
					"a read of T"
				)
			)
		case "a DELETE's target using S":
			return {
				kind: "delete",
				with: undefined,
				table: objectName("app", "t"),
				alias: "t",
				using: [s],
				where: conjunctOf(c.form, k, w),
				returning: []
			}
	}
}

/** The columns and literals `e` reads, through the forms conjunctOf writes; any other form is a leaf itself. */
const leavesOf = (e: Expr): ReadonlyArray<Expr> => {
	if (e.kind === "binary") {
		return [...leavesOf(e.left), ...leavesOf(e.right)]
	}
	if (e.kind === "row") {
		return Arr.flatMap(e.items, leavesOf)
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
	return [e]
}

/** Whether `e` reads a column of T. */
const readsT = (e: Expr): boolean =>
	Arr.some(leavesOf(e), (leaf) => leaf.kind === "column" && leaf.table === "t")

/** Whether `e` reads a value: a column of another table or a literal. */
const readsValue = (e: Expr): boolean =>
	Arr.some(
		leavesOf(e),
		(leaf) => (leaf.kind === "column" && leaf.table !== "t") || leaf.kind === "literal"
	)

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
			: undefined
	}
	if (e.kind === "and") {
		const parts = Arr.map(e.args, equalitiesOf)
		return Arr.every(parts, (part) => part !== undefined) ? Arr.flatten(parts) : undefined
	}
	if (e.kind !== "binary" || e.op !== "=") {
		return undefined
	}
	if (e.left.kind === "row" && e.right.kind === "row") {
		return e.left.items.length === e.right.items.length
			? Arr.zip(e.left.items, e.right.items)
			: undefined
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

/** The column of T an equality binds to a value, if it does: a bare column of T on one side, through its identities of
 * arithmetic (comparedSide), a value on the other. */
const boundColumn = ([left, right]: readonly [Expr, Expr]): string | undefined => {
	const l = comparedSide(left)
	const r = comparedSide(right)
	if (l.kind === "column" && l.table === "t" && !readsT(r)) {
		return l.column
	}
	if (r.kind === "column" && r.table === "t" && !readsT(l)) {
		return r.column
	}
	return undefined
}

/**
 * The binder's outcome at `conjunct`, by a reading of the conjunct apart from the binder's (sql/bind.ts): keyed where
 * it is a conjunction of equalities, each binding a bare column of T to a value, that bind a and b; whole where it
 * relates no column of T to a value; refused otherwise.
 */
const outcomeOf = (conjunct: Expr): EqualityOutcome => {
	const equalities = equalitiesOf(conjunct)
	const bound = equalities === undefined ? undefined : Arr.map(equalities, boundColumn)
	if (
		bound !== undefined &&
		Arr.every(bound, (column) => column !== undefined) &&
		Arr.join(Arr.dedupe(Arr.sort(bound, Order.String)), ",") === "a,b"
	) {
		return "keyed"
	}
	return readsT(conjunct) && readsValue(conjunct) ? "refused" : "whole"
}

/** The binder's outcome at a case's conjunct (outcomeOf), its values S's columns. */
export const caseOutcome = (c: EqualityCase): EqualityOutcome =>
	outcomeOf(conjunctOf(c.form, col("s", "k"), col("s", "w")))
