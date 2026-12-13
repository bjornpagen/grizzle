/**
 * Print held-row (sql/same-row.ts heldOnce): an existence test of a bound read whose every row reads one row of a
 * table at a unique key its level's row holds reads that row once, beside the test, and the fold reads each of the
 * test's reads of it as that one; a test whose query keeps a row where it reads none, a bare aggregate's one row, is
 * held by no row, since the row may be absent where the query still has its row.
 *
 * Box: S read whole, keyed by k, tested by an existence test of T (keyed by a) at `a = s.k`: a UNION ALL of two arms
 * each reading T at that key (`held`), or a count of T's rows there (`counted`), whose one row stands where T holds
 * none.
 *
 * Oracle: specification: the statement as bound reads T once, the held row's read or the count's own, and the count
 * counts T's rows itself; a held test the fold did not reach reads T twice, and a count held reads T beside a count of
 * no rows, one wherever T holds the row.
 *
 * Features: each shape.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, String as Str } from "effect"
import type { Expr, Select } from "#compiler/sql/ast.ts"
import { bindSelect } from "#compiler/sql/bind.ts"
import {
	binary,
	col,
	core,
	countStar,
	eq,
	exists,
	keyedSet,
	lit,
	operandSelect,
	operandUnionAll,
	select,
	table,
	target,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { AdviceScope } from "#compiler/sql/naming.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { writtenSublink } from "#compiler/sql/written.ts"
import { catalog } from "#test/unit/sql/bind.fixtures.ts"

const shapes = ["held", "counted"] as const
type Shape = (typeof shapes)[number]

/** T at S's k, beside `test` of its row. */
const armOf = (test: Expr) =>
	core(
		[targetAs(col("t", "a"), "a")],
		[table("app", "t", "t")],
		[eq(col("t", "a"), col("s", "k")), test]
	)

/** The test of each shape (the module header). */
const testOf = (shape: Shape): Expr =>
	exists(writtenSublink, () =>
		shape === "held"
			? operandSelect(
					operandUnionAll([
						armOf(binary(">", col("t", "b"), lit.int(1, types.integer))),
						armOf(binary("<", col("t", "b"), lit.int(0, types.integer)))
					])
				)
			: operandSelect(
					core([target(countStar())], [table("app", "t", "t")], [eq(col("t", "a"), col("s", "k"))])
				)
	)

/** S read whole, tested by its shape's test. */
const statementOf = (shape: Shape): Select =>
	select(
		keyedSet([target(col("s", "k"))], [table("app", "s", "s")], [testOf(shape)], "a read of S")
	)

/** The reads of T a printed statement makes. */
const readsOfT = (sql: string): number => Str.split(sql, '"app"."t" AS').length - 1

/** A test held onto its row reads it once; a count, whose row stands where T holds none, is held by none. */
export const aTestReadsItsOneRowOnceAndACountIsHeldByNone = property.exhaust(
	finite((source) => source.draw(element(shapes))),
	{
		needs: {},
		situations: shapes satisfies ReadonlyArray<Reached<Shape>>,
		check: (_, c: Case<Shape>) => (shape) =>
			Effect.sync(() => {
				c.note(shape)
				const sql = printStatement(
					bindSelect(statementOf(shape), new AdviceScope(), catalog).statement
				)
				assert.equal(readsOfT(sql), 1, `${shape}: T read once\n${sql}`)
				assert.equal(
					Str.includes(`"pg_catalog"."count"(*) FROM "app"."t"`)(sql),
					shape === "counted",
					`${shape}: the count reads T itself, where it holds its row or none\n${sql}`
				)
			}),
		oracle: { kind: "specification", name: "the held test's one read, a count held by none" },
		box: "each shape of S's test of T at its key",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/same-row.ts",
				original: "\tif (!rowPerRow(core)) {\n",
				replacement: "\tif (core.among.length < 0) {\n",
				why: "A count held onto T's row at its key: the count's one row, which stands where T holds none, is then read only where T holds one, so a NOT EXISTS of it keeps rows it must drop."
			},
			{
				file: "packages/engine/src/sql/same-row.ts",
				original: "\tconst bound = heldOnce(given, keyed, mint)\n",
				replacement: "\tconst bound = given\n",
				why: "No test held onto its row: each arm of the UNION reads T again at its key."
			}
		]
	}
)
