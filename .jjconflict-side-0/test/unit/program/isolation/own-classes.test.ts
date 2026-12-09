/**
 * A read's column whose class holds the column of an own source that carries no binding and the column of a stored
 * row is bound to the stored row's column (program/isolation/extract.ts bindingsOf, classBinding's `naming`): the own
 * column says only that the value is its row's, which no rule can key, where the stored row's column names the row
 * that holds it. Only a class with no other binding is bound to the own column. metis startAsStudent: Valid, the driver
 * of a CTE, read at child = the child of a LATERAL union beside it, of no binding its arms carry, and at the child of
 * the assignment the session's clerk account names, was bound to the union's column and refused at unit Learner
 * (lane GREEN7).
 *
 * The box: SELECT 1 FROM app.w AS w, (SELECT count(*) AS x FROM app.s AS s) AS d[, app.r AS r] WHERE w.c_b = $1 AND
 * w.c_a = d.x [AND w.c_a = r.c_a], with or without r, its equality before or after d's: 4 cases.
 *
 * Oracle: a model: w's a is bound to r's a (read 2) wherever r is read, else to d's x, an own column of many rows.
 */

import { assert } from "@bjornpagen/testing/assert"
import { boolean, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import type { ReadBinding } from "#compiler/analysis/isolation/facts.ts"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import type { Expr, FromItem } from "#compiler/sql/ast.ts"
import {
	and,
	col,
	core,
	countStar,
	derived,
	eq,
	operandSelect,
	param,
	proved,
	select,
	table,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { NAMES } from "#test/unit/program/isolation/extract.fixtures.ts"

/** The statement of one case: r read or not, its equality with w's a first or last. */
const statementOf = (stored: boolean, storedFirst: boolean) => {
	const own = derived(
		operandSelect(core([targetAs(countStar(), "x")], [table("app", "s", "s")], undefined)),
		"d",
		false
	)
	const from: ReadonlyArray<FromItem> = stored
		? [table("app", "w", "w"), own, table("app", "r", "r")]
		: [table("app", "w", "w"), own]
	const toOwn = eq(col("w", "c_a"), col("d", "x"))
	const toStored = eq(col("w", "c_a"), col("r", "c_a"))
	const equalities: ReadonlyArray<Expr> = stored
		? storedFirst
			? [toStored, toOwn]
			: [toOwn, toStored]
		: [toOwn]
	return select(
		proved(
			"keyed",
			core(
				[
					targetAs({ kind: "literal", value: { kind: "int", value: 1n }, type: types.integer }, "y")
				],
				from,
				and([eq(col("w", "c_b"), param(1, types.integer)), ...equalities])
			)
		)
	)
}

/** What the model binds w's a to: r's a where r is read, else d's x. */
const expected = (stored: boolean): ReadBinding =>
	stored
		? { kind: "stored", at: [{ uses: [], read: 2, field: "a" }] }
		: { kind: "own", alias: "d", column: "x", rows: "many" }

export const aClassBindsAStoredRowsColumnBeforeAnOwnColumnOfNoBinding = property.exhaust(
	finite((source): readonly [boolean, boolean] => [boolean(source), boolean(source)]),
	{
		box: "SELECT 1 FROM app.w, (SELECT count(*) AS x FROM app.s) AS d[, app.r] WHERE w.c_b = $1 AND w.c_a = d.x [AND w.c_a = r.c_a], the equalities in either order",
		needs: {},
		situations: [],
		check:
			() =>
			([stored, storedFirst]: readonly [boolean, boolean]) =>
				Effect.sync(() => {
					const facts = memberFacts(
						"member",
						[statementOf(stored, storedFirst)],
						NAMES,
						(_s, n) => ({
							kind: "param",
							name: `p${n}`
						})
					)
					const [w] = facts.statements[0].reads
					assert.deepEqual(
						Option.getOrUndefined(Arr.findFirst(w?.group?.bound ?? [], (b) => b.field === "a"))?.by,
						expected(stored),
						`${stored ? (storedFirst ? "r first" : "r last") : "no r"}: w's a bound to ${stored ? "r's a" : "d's x"}`
					)
				}),
		oracle: {
			kind: "second-implementation",
			name: "a model: w's a bound to r's a wherever r is read, else to the own column d.x"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: '\t\treturn b?.kind === "own" ? undefined : b\n',
				replacement: "\t\treturn b\n",
				why: "An own column of no binding names a class's value, as before GREEN7: with r read, w's a is bound to d's x and keys no unit."
			}
		]
	}
)
