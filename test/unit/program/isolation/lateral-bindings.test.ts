/**
 * A read of a core is bound by the conditions of an inner-joined derived table beside it, a LATERAL one among them: a
 * column of it the table's own conditions equate with a column of the table's own source is that column in every row
 * the core yields, the row the table yields being a row of its sources its conditions hold (program/isolation/
 * extract.ts innerStated, derivedStated, foundStated); a LEFT-joined table's, or an aggregating one's, which yields a
 * row where none of its sources' rows holds its conditions, binds nothing (metis G2, delivery's ownOpenSitting: the
 * driver read of Open bound only inside the LATERAL ClerkAccount it is correlated with, lane GREEN5).
 *
 * The box: SELECT 1 FROM app.w AS w <join> LATERAL (SELECT <target> FROM app.r AS r WHERE w.c_a = r.c_a AND r.c_b =
 * $1) AS l, the join inner (a comma) or LEFT ON true, the target r.c_a or count(*): 4 cases.
 *
 * Oracle: a model: w's a is bound to r's a (read 1) exactly where the join is inner and the target no aggregate.
 */

import { assert } from "@bjornpagen/testing/assert"
import { boolean, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import type { FromItem } from "#compiler/sql/ast.ts"
import {
	col,
	core,
	countStar,
	eq,
	lit,
	operandSelect,
	param,
	proved,
	select,
	table,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { derivedAs } from "#test/support/sql.ts"
import { NAMES } from "#test/unit/program/isolation/extract.fixtures.ts"

/** The statement of one case: the lateral inner-joined or LEFT-joined, its target a column or count(*). */
const statementOf = (inner: boolean, aggregate: boolean) => {
	const lateral = derivedAs(
		operandSelect(
			core(
				[targetAs(aggregate ? countStar() : col("r", "c_a"), "x")],
				[table("app", "r", "r")],
				[eq(col("w", "c_a"), col("r", "c_a")), eq(col("r", "c_b"), param(1, types.integer))]
			)
		),
		"l",
		true
	)
	const w = table("app", "w", "w")
	const from: ReadonlyArray<FromItem> = inner
		? [w, lateral]
		: [{ kind: "joins", first: w, steps: [{ kind: "left", source: lateral, on: lit.bool(true) }] }]
	return select(
		proved(
			"keyed",
			core(
				[
					targetAs({ kind: "literal", value: { kind: "int", value: 1n }, type: types.integer }, "y")
				],
				from,
				[]
			)
		)
	)
}

export const anInnerJoinedLateralsConditionsBindTheReadsBesideIt = property.exhaust(
	finite((source): readonly [boolean, boolean] => [boolean(source), boolean(source)]),
	{
		box: "SELECT 1 FROM app.w, LATERAL (SELECT r.c_a | count(*) FROM app.r WHERE w.c_a = r.c_a AND r.c_b = $1), inner or LEFT",
		needs: {},
		situations: [],
		check:
			() =>
			([inner, aggregate]: readonly [boolean, boolean]) =>
				Effect.sync(() => {
					const facts = memberFacts("member", [statementOf(inner, aggregate)], NAMES, (_s, n) => ({
						kind: "param",
						name: `p${n}`
					}))
					const [w] = facts.statements[0].reads
					assert.deepEqual(
						Arr.flatMap(w?.bound ?? [], (b) =>
							b.by.kind === "stored" ? [{ field: b.field, at: b.by.at }] : []
						),
						inner && !aggregate ? [{ field: "a", at: { uses: [], read: 1, field: "a" } }] : [],
						`${inner ? "inner" : "LEFT"}, ${aggregate ? "count(*)" : "r.c_a"}: w's a bound to r's a iff inner and no aggregate`
					)
				}),
		oracle: {
			kind: "second-implementation",
			name: "a model: w's a bound to r's a exactly where the lateral is inner-joined and aggregates nothing"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\t\t...innerStated(sources, here.ctes, here.scope, this.#statement).flatMap((s) =>\n\t\t\t\tstatedConditions(s, here.scope, here.ctes)\n\t\t\t),\n",
				replacement: "",
				why: "No derived table's conditions key the reads beside it, as before GREEN5: w's a is bound to nothing in the inner case."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\t!body.targets.some((t) => aggregating(t.expr))\n",
				replacement: "\t\ttrue\n",
				why: "An aggregating lateral's conditions bind: w's a is bound to r's a through count(*), whose one row holds no condition."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					'\t\ts.join === "inner" ? [derivedStated(s.source, ctes, scope, statement)] : []\n',
				replacement: "\t\t[derivedStated(s.source, ctes, scope, statement)]\n",
				why: "A LEFT-joined lateral's conditions bind: w's a is bound to r's a though a row of w with no r survives."
			}
		]
	}
)
