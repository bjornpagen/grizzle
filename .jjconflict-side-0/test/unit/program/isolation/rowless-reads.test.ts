/**
 * A query that yields no row whatever the tables hold reads none, and binds through what its readers do (program/
 * isolation/extract.ts rowlessFrom, emptyQuery): a core whose WHERE is the constant false, or one inner-joined with a
 * query CTE that yields no row, finds no row of its sources, so no read of them stands (PostgreSQL 19 gates it behind a
 * one-time filter that scans none); a UNION's arm of no row adds no binding to the UNION's column; and a COALESCE whose
 * other arguments are scalar subqueries of no row is its one argument left. A counted family's member deleted from an
 * array compiles a removal over the stratum's puts, which a delete alone leaves as `WHERE false` (write/family/
 * removals.ts), and its reads at their groups, bound to the call's input through those, were refused as `key` reads
 * of the family's unit before (census DERIVED-WRITES, lane COUNTED-DELETE).
 *
 * The box: a query CTE `e` that yields no row (`SELECT r.c_a AS x FROM app.r AS r WHERE false`, or app.s inner-joined
 * with such a CTE), one row however its input holds none (`SELECT count(*) AS x FROM app.r AS r WHERE false`), or the
 * rows its table holds (`... WHERE r.c_b = $2`); read by a statement that joins it beside app.w at `w.c_id = $1`, that
 * reads w at `w.c_a = u.v` from the UNION `SELECT $1 AS v UNION ALL SELECT x FROM e`, or at `w.c_a = d.v` from
 * `SELECT COALESCE((SELECT x FROM e), $1) AS v`: 12 cases.
 *
 * Oracle: a model: where `e` yields no row, the statement that joins it reads nothing and w's a is bound to $1 through
 * the UNION and the COALESCE; else it reads w, and r where `e`'s core finds rows (a count over no row reads none), and
 * w's a is bound to no parameter.
 */

import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import type { Cte, Expr } from "#compiler/sql/ast.ts"
import {
	col,
	core,
	countStar,
	cte,
	cteRefAs,
	derived,
	eq,
	lit,
	operandSelect,
	operandUnionAll,
	param,
	proved,
	select,
	table,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { NAMES } from "#test/unit/program/isolation/extract.fixtures.ts"

/** What `e` yields: no row by a false WHERE, no row by an inner join with such a CTE, one row of a count over no row,
 * or its table's rows. */
const yields = ["false", "joined", "counted", "rows"] as const
type Yields = (typeof yields)[number]

/** How the statement reads `e`: joined beside w, as a UNION's arm w is bound through, or in a COALESCE w is bound to. */
const reads = ["joined", "union", "coalesce"] as const
type Reads = (typeof reads)[number]

interface Case {
	readonly yields: Yields
	readonly reads: Reads
}

const caseGen: Gen<Case> = (s) => ({
	yields: s.draw(element(yields)),
	reads: s.draw(element(reads))
})

/** Whether `e` yields no row whatever the tables hold. */
const yieldsNone = (y: Yields): boolean => y === "false" || y === "joined"

const one = (n: number): Expr => param(n, types.integer)

/** `SELECT r.c_a AS x FROM app.r AS r WHERE false`. */
const none = operandSelect(
	core([targetAs(col("r", "c_a"), "x")], [table("app", "r", "r")], lit.bool(false))
)

/** The CTEs of a case: `e`, and the CTE `f` of no row it is joined with where it yields none by the join. */
const ctesOf = (y: Yields): NonEmptyReadonlyArray<Cte> => {
	switch (y) {
		case "false":
			return [cte("e", none)]
		case "joined":
			return [
				cte("f", none),
				cte(
					"e",
					operandSelect(
						core(
							[targetAs(col("s", "c_a"), "x")],
							[table("app", "s", "s"), cteRefAs("f", "f")],
							eq(col("s", "c_id"), col("f", "x"))
						)
					)
				)
			]
		case "counted":
			return [
				cte(
					"e",
					operandSelect(
						core([targetAs(countStar(), "x")], [table("app", "r", "r")], lit.bool(false))
					)
				)
			]
		case "rows":
			return [
				cte(
					"e",
					operandSelect(
						core(
							[targetAs(col("r", "c_a"), "x")],
							[table("app", "r", "r")],
							eq(col("r", "c_b"), one(2))
						)
					)
				)
			]
	}
}

/** The statement of a case. */
const statementOf = (c: Case) => {
	const w = table("app", "w", "w")
	const body = (() => {
		switch (c.reads) {
			case "joined":
				return core(
					[targetAs(lit.int(1, types.integer), "y")],
					[cteRefAs("e", "e1"), w],
					eq(col("w", "c_id"), one(1))
				)
			case "union":
				return core(
					[targetAs(lit.int(1, types.integer), "y")],
					[
						w,
						derived(
							operandSelect(
								operandUnionAll([
									core([targetAs(one(1), "v")], [], undefined),
									core([targetAs(col("e2", "x"), "v")], [cteRefAs("e", "e2")], undefined)
								])
							),
							"u",
							false
						)
					],
					eq(col("w", "c_a"), col("u", "v"))
				)
			case "coalesce":
				return core(
					[targetAs(lit.int(1, types.integer), "y")],
					[
						w,
						derived(
							operandSelect(
								core(
									[
										targetAs(
											{
												kind: "coalesce",
												args: [
													{
														kind: "subquery",
														query: operandSelect(
															core(
																[targetAs(col("e3", "x"), "x")],
																[cteRefAs("e", "e3")],
																undefined
															)
														)
													},
													one(1)
												]
											},
											"v"
										)
									],
									[],
									undefined
								)
							),
							"d",
							false
						)
					],
					eq(col("w", "c_a"), col("d", "v"))
				)
		}
	})()
	return {
		...select(proved("keyed", body)),
		with: { recursive: false, ctes: ctesOf(c.yields) }
	}
}

export const aQueryThatYieldsNoRowReadsNoneAndBindsThroughItsReaders = property.exhaust(
	finite(caseGen),
	{
		box: "a CTE e yielding no row (WHERE false, or joined with such a CTE), one counted row, or its table's rows; read joined beside app.w, as a UNION's arm, or in a COALESCE w's a is bound through",
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const facts = memberFacts("member", [statementOf(c)], NAMES, (_s, n) => ({
					kind: "param",
					name: `p${n}`
				}))
				const statement = facts.statements[0]
				const read = Arr.flatMap([statement, ...statement.ctes], (b) =>
					Arr.map(b.reads, (r) => r.relation)
				)
				const none = yieldsNone(c.yields)
				if (c.reads === "joined") {
					assertThat(
						read,
						multisetOf(none ? [] : c.yields === "counted" ? ["W"] : ["R", "W"]),
						`${c.yields}: a statement joining e reads nothing where e yields no row, else w, and r where e's core finds rows`
					)
					return
				}
				const w = Arr.findFirst(statement.reads, (r) => r.relation === "W")
				const a = w.pipe(
					Option.flatMap((r) => Arr.findFirst(r.group?.bound ?? [], (b) => b.field === "a")),
					Option.getOrUndefined
				)?.by
				assert.deepEqual(
					a?.kind === "param" ? a.name : undefined,
					none ? "p1" : undefined,
					`${c.yields}, ${c.reads}: w's a is bound to $1 exactly where e yields no row`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "a model: e yields no row exactly by a false WHERE or a join with a CTE of none; then its joiner reads nothing and w's a is $1"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\t\tpushed.map((p) => p.expr),\n\t\t\tc.ctes,\n\t\t\tthis.#statement.emptyCarriers,\n\t\t\tnew Set()\n\t\t)\n",
				replacement:
					"\t\t\tpushed.map((p) => p.expr),\n\t\t\tc.ctes,\n\t\t\tthis.#statement.emptyCarriers,\n\t\t\tnew Set()\n\t\t) && false\n",
				why: "A core of no row reads its sources as before: the statement joining e reads R and W though e yields no row, and a counted member's delete is refused at its group reads."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\t\tconstantFalse\n",
				replacement: "\t\t\t() => false\n",
				why: "A WHERE false keys its core as any condition: e's read of R stands, and its joiner reads every table."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					'\t\t) || sources.some((s) => s.join === "inner" && emptySource(s.source, ctes, carriers, seen))\n',
				replacement: "\t\t)\n",
				why: "A core inner-joined with a CTE of no row yields rows: e over f reads S, and its joiner reads every table."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\t\t\t\t![...body.targets.map((t) => t.expr), ...conjunctsOf(body.having)].some(aggregating))\n",
				replacement: "\t\t\t\t\ttrue)\n",
				why: "A count over no row is judged to yield none, though it yields its one row: the statement joining it reads nothing."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\t\t\t\t\t\t? !emptyBody(arm, ctes, this.emptyCarriers, new Set())\n\t\t\t\t\t\t\t: !emptyQuery(arm, ctes, this.emptyCarriers, new Set())\n",
				replacement: "\t\t\t\t\t\t\t? true\n\t\t\t\t\t\t\t: true\n",
				why: "A UNION's arm of no row binds its column as any arm: w's a is bound to a union of $1 and e's x, not to $1."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\t\t\t\tconst expr = nullFolded(t.expr, ctes, this.emptyCarriers)\n",
				replacement: "\t\t\t\t\tconst expr = t.expr\n",
				why: "A COALESCE over a subquery of no row carries nothing: w's a is bound to no parameter."
			}
		]
	}
)
