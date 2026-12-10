/**
 * The type grizzle derives PostgreSQL gives an expression's SQL (ir/expr.ts ScalarExpr pgType, pgTypeOf) is the one
 * PostgreSQL gives it, over a float domain's value: a native operator of a fixed result type, a float's canonical form
 * `x + 0::real` (scalar/compute/registry.ts canonicalSpec) among them, is typed by its result, the domain's base,
 * whatever its IR type keeps for the host, and LEAST of two of the domain's values, of their common type, keeps the
 * domain. A reader of pgType decides by it which columns of a union's arms stand bare (lower/conservative/union/arms.ts
 * deliveredType) and a slot's declared type (lower/shapes/share/keyed.ts), so a pgType that claims a domain the SQL
 * drops leaves the domain's column at its base unannounced.
 *
 * Property: over each float carrier and each operation, pg_typeof of the expression's SQL is pg_typeof of a value of
 * its pgType.
 *
 * Oracle: PostgreSQL itself, pg_typeof of each.
 *
 * Inputs, exhaustive: real and double precision, each through its canonical form and through LEAST.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	domainsDdl,
	pgTypeEvaluator,
	renderIn,
	shapeExpr,
	shapeGen
} from "#test/pg/compute/pg-type.fixtures.ts"
import { parseAnswer } from "#test/support/pg/compute/support.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { renderSql } from "#test/support/unit/compute/support.ts"

type Feature = "a canonical form of a float domain's value" | "the least of a float domain's values"

/**
 * An expression's pgType is the type PostgreSQL gives its SQL: a fixed result's base, a common type's domain.
 */
export const anExpressionsPgTypeIsTheTypePostgreSQLGivesItsSqlAFixedResultsBaseAndACommonTypesDomain =
	property.exhaust(shapeGen, {
		needs: { evaluator: Substrate.rolledBack(pgTypeEvaluator) },
		situations: [
			"a canonical form of a float domain's value",
			"the least of a float domain's values"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check:
			({ evaluator }, c: Case<Feature>) =>
			(shape) =>
				Effect.gen(function* () {
					const { session: db, value: s } = yield* evaluator
					for (const ddl of domainsDdl(s)) {
						yield* db.query(ddl, [])
					}
					c.note(
						shape.op === "canonical"
							? "a canonical form of a float domain's value"
							: "the least of a float domain's values"
					)
					const render = renderIn(s)
					const { expr, valueSql } = shapeExpr(shape, render)
					const sql = renderSql(expr, render)
					const rows = yield* db.values(`SELECT "${s}".try_eval($1, $1), "${s}".try_eval($2, $2)`, [
						sql,
						valueSql
					])
					const [row] = rows
					const pg = parseAnswer(String(row?.[0]))
					const claimed = parseAnswer(String(row?.[1]))
					assert.ok(
						pg.kind === "value" && claimed.kind === "value",
						`${sql} and ${valueSql} evaluate`
					)
					assert.equal(
						claimed.type,
						pg.type,
						`the type grizzle derives PostgreSQL gives ${sql} (pgType), against pg_typeof`
					)
				}),
		oracle: { kind: "postgresql", name: "pg_typeof of each expression's SQL" },
		box: "a float domain's value over real or double precision, through its canonical form or LEAST",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/expr.ts",
				original:
					'\t\t\treturn spec.form === "common" ? commonPgType(spec.args, spec.type) : baseOf(spec.type)\n',
				replacement: "\t\t\treturn commonPgType(spec.args, spec.type)\n",
				why: "Every operation is typed as a common type: the canonical form of a domain's value, whose operand is of the domain, claims the domain, where PostgreSQL types float4pl and float8pl by their fixed result, the base."
			},
			{
				file: "packages/engine/src/ir/expr.ts",
				original:
					'\t\t\treturn spec.form === "common" ? commonPgType(spec.args, spec.type) : baseOf(spec.type)\n',
				replacement: "\t\t\treturn baseOf(spec.type)\n",
				why: "Every operation is typed by its base: LEAST of two of a domain's values claims the base, where PostgreSQL's common type of LEAST keeps the domain every operand has."
			}
		]
	})
