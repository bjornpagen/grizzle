/** What bound-classes.test.ts reads: its finite space of statements and the binding the specification gives each. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import type { Expr, FromSource, OperandSelect, Select } from "#compiler/sql/ast.ts"
import {
	and,
	binary,
	col,
	core,
	cteRefAs,
	derived,
	eq,
	lit,
	objectName,
	operandSelect,
	param,
	proved,
	select,
	setOp,
	targetAs,
	types
} from "#compiler/sql/build.ts"

/** The three equalities a case's WHERE states, each by its name. */
export type Equality = "t.c_a = o.x" | "o.x = $1" | "t.c_id = d.v"

/**
 * How the derived table d carries $2 in its column v: a core of it; a core over a query CTE of its own WITH; a core
 * of VALUES whose column its WHERE equates with $2, which fixes it; or a UNION of `SELECT $2` and an arm whose
 * LATERAL read of R equates the column it delivers with the column y of a derived table q to its left,
 * `(SELECT $2 AS y) AS q`.
 */
export type Carrier =
	| "a plain query"
	| "a query of its own WITH"
	| "a query fixing its column by its WHERE"
	| "a UNION whose arm reads LATERAL at a source left of it"

/**
 * A case: d's carrier; the order its WHERE states the equalities in; and whether it states `t.c_a = o.x` and
 * `t.c_id = d.v` as one row equality, `(t.c_a, t.c_id) = (o.x, d.v)`, where it states the second.
 */
export interface Case {
	readonly carrier: Carrier
	readonly order: Arr.NonEmptyReadonlyArray<Equality>
	readonly row: boolean
}

const orders: Arr.NonEmptyReadonlyArray<Arr.NonEmptyReadonlyArray<Equality>> = [
	["t.c_a = o.x", "o.x = $1", "t.c_id = d.v"],
	["t.c_a = o.x", "t.c_id = d.v", "o.x = $1"],
	["o.x = $1", "t.c_a = o.x", "t.c_id = d.v"],
	["o.x = $1", "t.c_id = d.v", "t.c_a = o.x"],
	["t.c_id = d.v", "t.c_a = o.x", "o.x = $1"],
	["t.c_id = d.v", "o.x = $1", "t.c_a = o.x"]
]

/** Every case: each carrier, each order of the three equalities, each row form. */
export const boundCaseGen: Gen<Case> = (s) => ({
	carrier: s.draw(
		element([
			"a plain query",
			"a query of its own WITH",
			"a query fixing its column by its WHERE",
			"a UNION whose arm reads LATERAL at a source left of it"
		] as const)
	),
	order: s.draw(element(orders)),
	row: s.draw(element([false, true] as const))
})

/** VALUES of two rows, the call's own, whose column x carries no binding. */
const valuesSource: FromSource = {
	kind: "values",
	rows: [[lit.int(1, types.integer)], [lit.int(2, types.integer)]],
	alias: "o",
	columns: ["x"]
}

/** The query d reads: `SELECT $2`; `WITH k AS (SELECT $2 AS v) SELECT kk.v FROM k AS kk`; `SELECT w.x FROM
 * (VALUES (1), (2)) AS w(x) WHERE w.x = $2`; or `SELECT $2 UNION SELECT e.v FROM (SELECT $2 AS y) AS q, LATERAL
 * (SELECT u.c_id FROM app.r AS u WHERE u.c_id = q.y OFFSET 0) AS e(v)`. */
const carrierQuery = (carrier: Carrier): OperandSelect => {
	const two = targetAs(param(2, types.integer), "v")
	if (carrier === "a plain query") {
		return operandSelect(core([two], [], undefined))
	}
	if (carrier === "a UNION whose arm reads LATERAL at a source left of it") {
		const read = {
			...operandSelect(
				core(
					[targetAs(col("u", "c_id"), "v")],
					[{ kind: "table", table: objectName("app", "r"), alias: "u" }],
					eq(col("u", "c_id"), col("q", "y"))
				)
			),
			offset: lit.int(0, types.bigint)
		}
		return operandSelect(
			setOp("UNION", [
				core([two], [], undefined),
				core(
					[targetAs(col("e", "v"), "v")],
					[
						derived(
							operandSelect(core([targetAs(param(2, types.integer), "y")], [], undefined)),
							"q",
							false
						),
						derived(read, "e", true)
					],
					undefined
				)
			])
		)
	}
	if (carrier === "a query fixing its column by its WHERE") {
		return operandSelect(
			core(
				[targetAs(col("w", "x"), "v")],
				[{ ...valuesSource, alias: "w" }],
				eq(col("w", "x"), param(2, types.integer))
			)
		)
	}
	return {
		...operandSelect(core([targetAs(col("kk", "v"), "v")], [cteRefAs("k", "kk")], undefined)),
		with: {
			recursive: false,
			ctes: [
				{ name: "k", materialized: undefined, query: operandSelect(core([two], [], undefined)) }
			]
		}
	}
}

/** One equality as the statement spells it. */
const equalityExpr = (e: Equality): Expr => {
	switch (e) {
		case "t.c_a = o.x":
			return eq(col("t", "c_a"), col("o", "x"))
		case "o.x = $1":
			return eq(col("o", "x"), param(1, types.integer))
		case "t.c_id = d.v":
			return eq(col("t", "c_id"), col("d", "v"))
	}
}

/**
 * The case's one statement: `SELECT t.c_b FROM app.w AS t, (VALUES (1), (2)) AS o(x), (<carrier>) AS d(v) WHERE ...`,
 * its WHERE the equalities in the case's order, the two over t as one row equality in the place of the second where
 * the case says so.
 */
export const statementOf = (c: Case): Select => {
	const over = Arr.filter(c.order, (e) => e !== "o.x = $1")
	const conjuncts = c.row
		? Arr.flatMap(c.order, (e): ReadonlyArray<Expr> => {
				if (e === "o.x = $1") {
					return [equalityExpr(e)]
				}
				return e === over[1]
					? [
							binary(
								"=",
								{ kind: "row", items: [col("t", "c_a"), col("t", "c_id")] },
								{ kind: "row", items: [col("o", "x"), col("d", "v")] }
							)
						]
					: []
			})
		: Arr.map(c.order, equalityExpr)
	const [first, ...rest] = conjuncts
	return select(
		proved(
			"keyed",
			core(
				[targetAs(col("t", "c_b"), "b")],
				[
					{ kind: "table", table: objectName("app", "w"), alias: "t" },
					valuesSource,
					derived(carrierQuery(c.carrier), "d", false)
				],
				first === undefined ? undefined : and([first, ...rest])
			)
		)
	)
}
