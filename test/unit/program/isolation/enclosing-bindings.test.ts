/**
 * A read whose condition names a column of a source an enclosing level holds in scope is bound to that source's read
 * (program/isolation/extract.ts enclosingPlace, analysis/isolation/facts.ts ReadBinding `placed`): a query CTE whose
 * WITH stands inside a LATERAL subquery may read the outer query's columns (PostgreSQL: a subquery's CTE is correlated
 * to its enclosing levels), and its instance's body holds no read of that source, so the column is the field of the
 * row the statement's body that holds the read finds; a LATERAL table beside a DISTINCT derived table reads its column
 * as that derived table's read's field. Before, the CTE's read bound nothing there, and metis's network restriction,
 * whose helper CTE reads RestrictionNetwork, NetworkRemoved and the canonical views at the org of the child's RoleHeld
 * row, faulted `key` at Org in every member that reads it (lane GREEN6).
 *
 * The box: `SELECT 1 FROM <driver>, LATERAL (<reader>) AS l`, the driver app.r AS r at r.c_id = $1, or a DISTINCT
 * derived table e over (SELECT r.c_a AS v FROM app.r AS r WHERE r.c_id = $1 OFFSET 0); the reader W at w.c_a = the
 * driver's a, read in the LATERAL's own core or in a query CTE its WITH defines: 4 cases.
 *
 * Oracle: a model: W's a is bound to R's a, read 0 of the statement's body, as a stored field where W is read in the
 * statement's body, and as the field of statement 0's read where W is read in the CTE's instance.
 */

import { assert } from "@bjornpagen/testing/assert"
import { boolean, finite, type Gen } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import type { ReadBinding, ReadFact } from "#compiler/analysis/isolation/facts.ts"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import type { OperandSelect, Select } from "#compiler/sql/ast.ts"
import {
	col,
	core,
	cteRefAs,
	derived,
	distinctCore,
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
import { NAMES } from "#test/unit/program/isolation/extract.fixtures.ts"

interface Case {
	/** Whether the driver is a DISTINCT derived table over R, else R itself. */
	readonly distinct: boolean
	/** Whether W is read in a query CTE the LATERAL's WITH defines, else in the LATERAL's own core. */
	readonly cte: boolean
}

const caseGen: Gen<Case> = (s) => ({ distinct: s.draw(boolean), cte: s.draw(boolean) })

const statementOf = (c: Case): Select => {
	const keyed = eq(col("r", "c_id"), param(1, types.integer))
	const driver = c.distinct
		? derived(
				operandSelect(
					distinctCore(
						[targetAs(col("d", "v"), "v")],
						[
							derived(
								{
									...operandSelect(
										core([targetAs(col("r", "c_a"), "v")], [table("app", "r", "r")], keyed)
									),
									offset: lit.int(0, types.bigint)
								},
								"d",
								false
							)
						],
						undefined
					)
				),
				"e",
				false
			)
		: table("app", "r", "r")
	const outer = c.distinct ? col("e", "v") : col("r", "c_a")
	const reading = core(
		[targetAs(col("w", "c_b"), "v")],
		[table("app", "w", "w")],
		eq(col("w", "c_a"), outer)
	)
	const reader: OperandSelect = c.cte
		? {
				...operandSelect(core([targetAs(col("kk", "v"), "v")], [cteRefAs("k", "kk")], undefined)),
				with: {
					recursive: false,
					ctes: [{ name: "k", materialized: undefined, query: operandSelect(reading) }]
				}
			}
		: { ...operandSelect(reading), limit: lit.int(1, types.bigint) }
	return select(
		proved(
			"keyed",
			core(
				[targetAs(lit.int(1, types.integer), "one")],
				[driver, derived(reader, "l", true)],
				c.distinct ? undefined : keyed
			)
		)
	)
}

/** W's read, wherever it stands: the statement's body or a CTE instance's. */
const wRead = (reads: ReadonlyArray<ReadFact>): Option.Option<ReadFact> =>
	Arr.findFirst(reads, (r) => r.relation === "W")

export const aReadAtAnEnclosingSourcesColumnIsBoundToThatSourcesRead = property.exhaust(
	finite(caseGen),
	{
		box: "SELECT 1 FROM (app.r | DISTINCT derived over app.r), LATERAL (W at w.c_a = the driver's a, in its core | in a CTE of its WITH)",
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const facts = memberFacts("member", [statementOf(c)], NAMES, (_s, n) => ({
					kind: "param",
					name: `p${n}`
				}))
				const statement = facts.statements[0]
				const w = Option.orElse(wRead(statement.reads), () =>
					Arr.findFirst(
						Arr.flatMap(statement.ctes, (i) => i.reads),
						(r) => r.relation === "W"
					)
				)
				const a = Option.flatMap(w, (r) =>
					Arr.findFirst(r.group?.bound ?? [], (b) => b.field === "a")
				)
				const stored = { uses: [], read: 0, field: "a" }
				const expected: ReadBinding = c.cte
					? { kind: "placed", statement: 0, at: [stored] }
					: { kind: "stored", at: [stored] }
				assert.deepEqual(
					Option.getOrUndefined(Option.map(a, (b) => b.by)),
					expected,
					`${c.distinct ? "a DISTINCT driver" : "R"}, W ${c.cte ? "in a CTE" : "in the LATERAL's core"}: W's a`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "a model: W's a is R's a, read 0 of the statement's body, stored in that body or placed from a CTE's"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\t\tconst outer = enclosingPlace(walk, by.of.at, by.via)\n",
				replacement: "\t\t\tconst outer = undefined as ReturnType<typeof enclosingPlace>\n",
				why: "A CTE's read at an enclosing source's column binds nothing, as before GREEN6: W's a in the CTE is unbound; the property fails."
			}
		]
	}
)
