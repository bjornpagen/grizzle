/** What pg-type.test.ts reads: a float domain's value, the operations it reads it through, and its evaluator schema. */

import { defined } from "@bjornpagen/testing/assert"
import { element, type FiniteSpace, finite } from "@bjornpagen/testing/gen"
import { Array as Arr, Record as Rec, String as Str } from "effect"
import { floatLiteral } from "#compiler/ir/carriers.ts"
import type { ScalarExpr } from "#compiler/ir/expr.ts"
import { baseOf, type ScalarType } from "#compiler/ir/scalar.ts"
import { canonicalSpec, commonTypeOf, definedIdOf } from "#compiler/scalar/compute/registry.ts"
import { evaluatorTemplate } from "#test/support/pg/compute/support.ts"
import {
	plainRender,
	type RenderOptions,
	renderSql,
	sink,
	testDomain,
	testPg
} from "#test/support/unit/compute/support.ts"

/** The evaluator's schema (compute/support.ts evaluatorTemplate) each case's transaction creates its float domain in. */
export const pgTypeEvaluator = evaluatorTemplate(import.meta, "pg type evaluator")

/** A float domain of no predicate, over real or double precision, as each case's transaction creates it. */
const scores = {
	float4: { field: testDomain("Score4", testPg.real, undefined), sql: "real" },
	float8: { field: testDomain("Score8", testPg.double, undefined), sql: "double precision" }
} as const

/**
 * A case: the float carrier the domain is over, and the operation over the domain's value: its canonical form
 * (scalar/compute/registry.ts canonicalSpec), a native operator of a fixed result, `x + 0::real`, or the least of two of
 * its values, of their common type.
 */
interface Shape {
	readonly carrier: "float4" | "float8"
	readonly op: "canonical" | "least"
}

export const shapeGen: FiniteSpace<Shape> = finite((source) => ({
	carrier: source.draw(element(["float4", "float8"] as const)),
	op: source.draw(element(["canonical", "least"] as const))
}))

/** The domain's DDL in schema `s`: CREATE DOMAIN of each carrier's domain over its base. */
export const domainsDdl = (s: string): ReadonlyArray<string> =>
	Arr.map(
		Rec.values(scores),
		({ field, sql }) =>
			`CREATE DOMAIN "${s}".${Str.toLowerCase(defined(field.scalar.domain, "a domain").name)} AS ${sql}`
	)

/** The rendering of an expression whose domains are those of schema `s` (domainsDdl). */
export const renderIn = (s: string): RenderOptions => ({
	...plainRender,
	domain: (name) => ({ schema: s, name: Str.toLowerCase(name) })
})

/**
 * The expression of `shape`, and the SQL of a value of the type grizzle derives PostgreSQL gives it (ScalarExpr pgType):
 * a domain cast of a literal of the type's base where the type is a domain, the literal otherwise.
 */
export const shapeExpr = (
	shape: Shape,
	render: RenderOptions
): { readonly expr: ScalarExpr; readonly valueSql: string } => {
	const { emit } = sink()
	const valueAt = (type: ScalarType): ScalarExpr => {
		const base = baseOf(type)
		const literal = emit({
			kind: "literal",
			value: floatLiteral(-0),
			args: [],
			type: base,
			nonNull: "literal"
		})
		return type.domain === undefined
			? literal
			: emit({
					kind: "domainCast",
					args: [literal],
					type,
					nonNull: "strict",
					proof: [
						{
							precondition: { kind: "domain" },
							premises: [{ kind: "checked", operand: 0, by: "literal" }]
						}
					]
				})
	}
	const domain = scores[shape.carrier].field.scalar
	const operand = valueAt(domain)
	const expr =
		shape.op === "canonical"
			? emit(defined(canonicalSpec(operand), "a float's canonical form"))
			: emit({
					kind: "op",
					form: "common",
					op: defined(
						definedIdOf(defined(commonTypeOf("least", shape.carrier), "least over a float")),
						"least, defined everywhere"
					),
					args: [operand, valueAt(domain)],
					type: domain,
					nonNull: "strict",
					volatility: "immutable"
				})
	return { expr, valueSql: renderSql(valueAt(expr.pgType), render) }
}
