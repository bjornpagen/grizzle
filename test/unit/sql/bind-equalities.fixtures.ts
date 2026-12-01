/**
 * What the equality forms' property reads (bind-equalities.test.ts): each form an emitter may write of an equality of
 * T's a and b with two driving values, built by hand, each where a read of T stands (a level's item after S, a level's
 * one item at literals, a DELETE's target using S), and the statement of each.
 */

import { type FiniteSpace, element, finite } from "@bjornpagen/testing/gen"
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

/**
 * A form of a conjunct over T's a and b and two values: one the conjunct normalization reads column by column, so the
 * read of T binds a and b (`keyed`); one it cannot, an equality no binding reads, an internal compiler error where a
 * value drives it (`refused`); or one that relates no column of T to a value (`whole`), T read whole.
 */
export const equalityForms = [
	{ name: "two column equalities", outcome: "keyed" },
	{ name: "a row equality", outcome: "keyed" },
	{ name: "a row equality, its rows swapped", outcome: "keyed" },
	{ name: "a NOT of a row inequality", outcome: "keyed" },
	{ name: "an IS TRUE of the equalities", outcome: "keyed" },
	{ name: "an IS TRUE of a row equality", outcome: "keyed" },
	{ name: "a row's membership in a list of rows", outcome: "refused" },
	{ name: "an equality of a computed column", outcome: "refused" },
	{ name: "an equality of T's columns with each other", outcome: "whole" }
] as const

export type EqualityForm = (typeof equalityForms)[number]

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
	switch (form.name) {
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
			return eq(binary("+", a, lit.int(0, types.integer)), x)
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
