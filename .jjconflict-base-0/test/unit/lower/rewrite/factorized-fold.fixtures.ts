/**
 * What the property of factorized-fold.test.ts reads: its schema, its space, the reads it compiles over it and the
 * aggregate calls their statements hold.
 */

import { Array as Arr } from "effect"
import { Num, Type } from "#compiler/public/compute.ts"
import { float8, int4, numeric } from "#compiler/public/fields.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { queryOver, v } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import type { Expr, Select } from "#compiler/sql/ast.ts"
import { identityHooks, transformStatement } from "#compiler/sql/transform.ts"

const Rest = relation("Rest", { a: int4, b: int4, x: float8, m: numeric(10, 2) }, ["a"])
const Factor = relation("Factor", { c: int4, e: int4 }, ["c"])

/** Rest beside Factor, the reads of a fold beside a factor. */
export const Folded = schema("Folded", [Rest, Factor], [])

export const factorReads = [
	"read by nothing",
	"read by a key",
	"read by an aggregate beside"
] as const

/** What of the fold reads the Factor occurrence. */
export type FactorRead = (typeof factorReads)[number]

export const folds = ["grouped at a column", "grouped at an expression", "aggregate-only"] as const

/** What the fold groups by. */
export type Fold = (typeof folds)[number]

export const aggregates = [
	"a count",
	"a sum of an integer",
	"a sum of a float",
	"a mean of an integer",
	"a mean of a numeric",
	"a mean of a float",
	"a min of a float",
	"a max of an integer"
] as const

/** The aggregate the fold applies to Rest's columns. */
export type Aggregate = (typeof aggregates)[number]

export interface Shape {
	readonly factor: FactorRead
	readonly fold: Fold
	readonly aggregate: Aggregate
}

/**
 * The shape's read: Rest at its every column beside Factor at both of its, sharing nothing; the fold groups by Rest's
 * b, by b + 1 or by nothing, and applies the aggregate to Rest's columns; a key reads Factor's e, or a sum of e stands
 * beside the aggregate, or nothing reads Factor.
 */
export const readOf = (shape: Shape) =>
	queryOver(Folded).rule((r: RuleValue) => {
		const rest = v(Rest, "rest")
		const factor = v(Factor, "factor")
		const matched = r
			.match(Rest, { a: rest.a, b: rest.b, x: rest.x, m: rest.m })
			.match(Factor, { c: factor.c, e: factor.e })
		const value = (() => {
			switch (shape.aggregate) {
				case "a count":
					return r.count()
				case "a sum of an integer":
					return r.sum(rest.a)
				case "a sum of a float":
					return r.sum(rest.x)
				case "a mean of an integer":
					return r.mean(rest.a)
				case "a mean of a numeric":
					return r.mean(rest.m)
				case "a mean of a float":
					return r.mean(rest.x)
				case "a min of a float":
					return r.min(rest.x)
				case "a max of an integer":
					return r.max(rest.a)
			}
		})()
		return matched.find({
			...(shape.fold === "grouped at a column" ? { k: rest.b } : {}),
			...(shape.fold === "grouped at an expression"
				? { k: Num.add(rest.b, Type.literal(int4, 1)) }
				: {}),
			...(shape.factor === "read by a key" ? { fe: factor.e } : {}),
			v: value,
			...(shape.factor === "read by an aggregate beside" ? { fs: r.sum(factor.e) } : {})
		})
	})

/**
 * The sources the fold reads nothing of, each folded into a count (R02.factorizedFold): Factor where nothing reads it,
 * and Rest where the fold is a count of no keys but Factor's.
 */
export const foldedSources = (shape: Shape): ReadonlyArray<"Rest" | "Factor"> => [
	...(shape.fold === "aggregate-only" && shape.aggregate === "a count" ? ["Rest" as const] : []),
	...(shape.factor === "read by nothing" ? ["Factor" as const] : [])
]

/** An aggregate call of SQL's builtin functions a statement writes: its name, whether it is count(*), its arguments. */
interface AggregateCall {
	readonly name: string
	readonly star: boolean
	readonly args: ReadonlyArray<Expr>
}

/** The calls of count, sum, avg, min and max `statements` write. */
export const aggregateCalls = (statements: ReadonlyArray<Select>): ReadonlyArray<AggregateCall> => {
	const out: Array<AggregateCall> = []
	for (const s of statements) {
		transformStatement(s, {
			...identityHooks,
			expr: (e) => {
				if (
					e.kind === "call" &&
					e.fn.kind === "builtin" &&
					Arr.contains(["count", "sum", "avg", "min", "max"], e.fn.name)
				) {
					out.push({ name: e.fn.name, star: e.star, args: e.args })
				}
				return e
			}
		})
	}
	return out
}

/** Whether a literal is a float's zero, +0 or the special -0. */
const floatZero = (e: Expr): boolean =>
	e.kind === "literal" &&
	((e.value.kind === "float" && e.value.value === 0) ||
		(e.value.kind === "floatSpecial" && e.value.value === "-0"))

/**
 * Whether a sum weighs each row by the contributions it stands for (lower/conservative/group aggregateExpr): its
 * argument a term times the weight, or the weight itself, a count's, a count cast to numeric, or a product of counts;
 * or it is a float's sum of its zeros, `sum(CASE WHEN x = 0 THEN ... ELSE ±0 END)`, which reads their signs alone.
 */
export const weighed = (sum: AggregateCall): boolean => {
	const [arg] = sum.args
	return (
		arg !== undefined &&
		((arg.kind === "binary" && arg.op === "*") ||
			(arg.kind === "cast" && arg.type.kind === "builtin" && arg.type.name === "numeric") ||
			((arg.kind === "case" || arg.kind === "simpleCase") && floatZero(arg.else)))
	)
}
