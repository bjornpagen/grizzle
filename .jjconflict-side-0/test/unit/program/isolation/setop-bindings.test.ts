/**
 * An EXCEPT's column carries its left arm's binding, each row of an EXCEPT being one of its left arm's; an INTERSECT's
 * carries any arm's, each row of it being one of every arm's, a binding the call holds before a stored row's field
 * (program/isolation/extract.ts #targetBindings), through a derived table or a query CTE to the arbitration of an INSERT
 * from it. Before, no set operation but a UNION carried any, and metis's admitStudent#3, which deletes EmailHolder from
 * a CTE `(SELECT $1 AS c1, $2 AS c2, ...) EXCEPT <carrier>` keyed `folded = c1`, bound folded to the CTE's own column
 * (lane SETOP-BIND, census L9).
 *
 * The box: INSERT INTO app.w (c_id) SELECT u.v FROM <carrier> AS u, the carrier `SELECT <left> AS v FROM app.r AS r
 * WHERE r.c_a = $1 <op> SELECT <right> AS v FROM app.s AS s WHERE s.c_a = $2` as a derived table or a CTE, op EXCEPT or
 * INTERSECT, each arm's target $3 or its table's c_id: 16 cases, admitStudent#3's (a CTE, EXCEPT, the left arm a
 * placeholder) among them.
 *
 * Oracle: a model: W's arbitration binds id to the left arm's binding under EXCEPT, and under INTERSECT to $3 where
 * either arm is $3, else to R's id, the first arm's field.
 */

import { assert } from "@bjornpagen/testing/assert"
import { boolean, element, finite, type Gen } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import type {
	CteUse,
	ReadBinding,
	ReadFact,
	StatementFacts
} from "#compiler/analysis/isolation/facts.ts"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import type { Insert, OperandSelect } from "#compiler/sql/ast.ts"
import {
	col,
	core,
	cteRefAs,
	derived,
	eq,
	objectName,
	operandSelect,
	param,
	proved,
	select,
	setOp,
	table,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { NAMES } from "#test/unit/program/isolation/extract.fixtures.ts"

interface Case {
	readonly op: "EXCEPT" | "INTERSECT"
	/** Whether the set operation is a query CTE the INSERT's source reads, else a derived table of it. */
	readonly cte: boolean
	/** Whether the left arm's target is r.c_id, else $3. */
	readonly leftColumn: boolean
	/** Whether the right arm's target is s.c_id, else $3. */
	readonly rightColumn: boolean
}

const caseGen: Gen<Case> = (s) => ({
	op: s.draw(element(["EXCEPT", "INTERSECT"] as const)),
	cte: s.draw(boolean),
	leftColumn: s.draw(boolean),
	rightColumn: s.draw(boolean)
})

const arm = (alias: "r" | "s", column: boolean, slot: number) =>
	core(
		[targetAs(column ? col(alias, "c_id") : param(3, types.integer), "v")],
		[table("app", alias, alias)],
		[eq(col(alias, "c_a"), param(slot, types.integer))]
	)

const carrier = (c: Case): OperandSelect =>
	operandSelect(setOp(c.op, [arm("r", c.leftColumn, 1), arm("s", c.rightColumn, 2)]))

const inserting = (c: Case): Insert => {
	const query = select(
		proved(
			"keyed",
			core(
				[targetAs(col("u", "v"), "c_id")],
				[c.cte ? cteRefAs("k", "u") : derived(carrier(c), "u", false)],
				[]
			)
		)
	)
	return {
		kind: "insert",
		with: { kind: "none" },
		table: objectName("app", "w"),
		alias: { kind: "table" },
		onConflict: { kind: "none" },
		returning: [],
		columns: ["c_id"],
		source: {
			kind: "query",
			query: c.cte
				? {
						...query,
						with: {
							kind: "ctes",
							recursive: false,
							ctes: [{ name: "k", materialized: "MATERIALIZED", query: carrier(c) }]
						}
					}
				: query
		}
	}
}

/** The relation of the read a stored field names, through the query CTE uses it is reached by. */
const relationAt = (
	statement: StatementFacts,
	uses: ReadonlyArray<number>,
	read: number
): string | undefined => {
	const readsOf = (
		body: { readonly uses: ReadonlyArray<CteUse>; readonly reads: ReadonlyArray<ReadFact> },
		rest: ReadonlyArray<number>
	): ReadonlyArray<ReadFact> | undefined => {
		const [u, ...more] = rest
		if (u === undefined) {
			return body.reads
		}
		const use = body.uses[u]
		const next = use === undefined ? undefined : statement.ctes[use.cte]
		return next === undefined ? undefined : readsOf(next, more)
	}
	return readsOf(statement, uses)?.[read]?.relation
}

/** A binding as the model compares it: a placeholder's by its name, a stored row's by its read's relation and field, a
 * class by its anchor. */
const shapeOf = (statement: StatementFacts, by: ReadBinding | undefined): string =>
	by?.kind === "class"
		? shapeOf(statement, by.members[0])
		: by?.kind === "param"
			? `param ${by.name}`
			: by?.kind === "stored"
				? `stored ${relationAt(statement, by.at.uses, by.at.read)}.${by.at.field}`
				: by?.kind === "proposed"
					? `proposed ${by.column}`
					: `${by?.kind}`

/** The model's binding of W's arbitrated id. */
const expected = (c: Case): string =>
	c.op === "EXCEPT"
		? c.leftColumn
			? "stored R.id"
			: "param p3"
		: c.leftColumn && c.rightColumn
			? "stored R.id"
			: "param p3"

export const anExceptsColumnCarriesItsLeftArmsBindingAndAnIntersectsAnyArms = property.exhaust(
	finite(caseGen),
	{
		box: "INSERT INTO app.w (c_id) SELECT u.v FROM (derived | CTE) (SELECT r.c_id | $3 FROM app.r r ... (EXCEPT | INTERSECT) SELECT s.c_id | $3 FROM app.s s ...) AS u",
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const facts = memberFacts("member", [inserting(c)], NAMES, (_s, n) => ({
					kind: "param",
					name: `p${n}`
				}))
				const statement = facts.statements[0]
				const arbiter = Arr.findFirst(statement.reads, (r) => r.mode === "arbiter")
				const id =
					arbiter._tag === "Some"
						? Arr.findFirst(arbiter.value.bound, (b) => b.field === "id").pipe(
								Option.map((b) => b.by),
								Option.getOrUndefined
							)
						: undefined
				assert.equal(
					shapeOf(statement, id),
					expected(c),
					`${c.cte ? "a CTE" : "a derived table"}, ${c.leftColumn ? "r.c_id" : "$3"} ${c.op} ${c.rightColumn ? "s.c_id" : "$3"}: W's arbitration binds id`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "a model: the arbitration's id is the left arm's binding under EXCEPT; under INTERSECT $3 where an arm is $3, else R's id"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\t\t\t\treturn armBindings(body.arms[0])\n",
				replacement: "\t\t\t\t\treturn undefined\n",
				why: "An EXCEPT's columns carry nothing, as before SETOP-BIND: the arbitration binds the proposed c_id (metis admitStudent#3's EmailHolder delete, chain folded=own); the property fails."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\t\t\t\t\t\tvalues.find((v) => callOf(v) !== undefined) ?? values.find((v) => v !== undefined)\n",
				replacement: "\t\t\t\t\t\t\tvalues[0]\n",
				why: "An INTERSECT's column binds as its first arm alone: r.c_id INTERSECT $3 binds R's id, where the call holds $3; the property fails."
			}
		]
	}
)
