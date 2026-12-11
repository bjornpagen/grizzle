/**
 * An update's facts at a UNION and at a keyed set (program/isolation/extract.ts bindingsOf classBinding, StoredBound;
 * keyedSet): a column joined to a UNION's column binds the union, whatever its arms are, a call binding or a stored
 * row's field (a class's stored binding, below every call binding), each row of the UNION holding one arm's value; and
 * `SET c = COALESCE((SELECT … WHERE … t.k = s.x …), t.c)` sets c only in the rows whose k the correlated read binds, so
 * the write sets it `keyed` at k (analysis/isolation/facts.ts AssignedValue `keyed`). Before, a UNION with a stored arm
 * bound nothing, so whole.test's family re-index of Place, joined at its key to a UNION of its groups' reads, was of no
 * one group (`key` at Exam), and every re-index set its kept columns at every row it found, its groups' owners each
 * borrowed at the other's rows (lane UNION-X13).
 *
 * The box: UPDATE app.w AS t SET c_a = <value> FROM (SELECT <left> AS v FROM app.r AS r WHERE r.c_a = $1 UNION SELECT
 * <right> AS v FROM app.s AS s WHERE s.c_a = $2) AS u WHERE t.c_id = u.v, each arm's target $3 or its table's c_id,
 * the value COALESCE((SELECT s2.c_b FROM app.s AS s2 WHERE s2.c_a = $4 AND t.c_b = s2.c_a), t.c_a) (keyed), the same
 * keeping t.c_b (another column), counting its rows (an aggregate), or with no t.c_b conjunct (uncorrelated): 16 cases.
 *
 * Oracle: a model: W's read binds id to the union of the arms' bindings, $3 once where both are $3; W's write sets a
 * keyed at b bound to $4 for the keyed value, and to nothing otherwise.
 */

import { assert } from "@bjornpagen/testing/assert"
import { boolean, element, finite, type Gen } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Order } from "effect"
import type {
	AssignedValue,
	ReadBinding,
	StatementFacts
} from "#compiler/analysis/isolation/facts.ts"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import type { Expr, Update } from "#compiler/sql/ast.ts"
import {
	and,
	col,
	core,
	countStar,
	derived,
	eq,
	objectName,
	operandSelect,
	param,
	setOp,
	subquery,
	table,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { assignments, ungenerated } from "#compiler/sql/generation.ts"
import { writtenSublink } from "#compiler/sql/written.ts"
import { NAMES } from "#test/unit/program/isolation/extract.fixtures.ts"

type Value = "keyed" | "another column" | "an aggregate" | "uncorrelated"

interface Case {
	readonly leftColumn: boolean
	readonly rightColumn: boolean
	readonly value: Value
}

const caseGen: Gen<Case> = (s) => ({
	leftColumn: s.draw(boolean),
	rightColumn: s.draw(boolean),
	value: s.draw(element(["keyed", "another column", "an aggregate", "uncorrelated"] as const))
})

const arm = (alias: "r" | "s", column: boolean, slot: number) =>
	core(
		[targetAs(column ? col(alias, "c_id") : param(3, types.integer), "v")],
		[table("app", alias, alias)],
		[eq(col(alias, "c_a"), param(slot, types.integer))]
	)

const valueOf = (v: Value): Expr => {
	const keyedAt = eq(col("t", "c_b"), col("s2", "c_a"))
	const at = eq(col("s2", "c_a"), param(4, types.integer))
	const found: Expr = subquery(writtenSublink, () =>
		operandSelect(
			core(
				[targetAs(v === "an aggregate" ? countStar() : col("s2", "c_b"), "x")],
				[table("app", "s", "s2")],
				[v === "uncorrelated" ? at : and([at, keyedAt])]
			)
		)
	)
	return { kind: "coalesce", args: [found, col("t", v === "another column" ? "c_b" : "c_a")] }
}

const updating = (c: Case): Update => ({
	kind: "update",
	with: { kind: "none" },
	table: objectName("app", "w"),
	alias: "t",
	set: assignments(ungenerated, "t", [{ column: "c_a", value: valueOf(c.value) }]),
	from: [
		derived(
			operandSelect(setOp("UNION", [arm("r", c.leftColumn, 1), arm("s", c.rightColumn, 2)])),
			"u",
			false
		)
	],
	where: [eq(col("t", "c_id"), col("u", "v"))],
	returning: [],
	region: { kind: "rows", of: "the box's update" }
})

/** A binding as the model compares it: a placeholder's by its name, a stored row's by its read's relation and field, a
 * union's arms' each, sorted. */
const shapeOf = (statement: StatementFacts, by: ReadBinding | undefined): string => {
	switch (by?.kind) {
		case "param":
			return `param ${by.name}`
		case "stored":
			return `stored ${statement.reads[by.at.read]?.relation}.${by.at.field}`
		case "class":
			return shapeOf(statement, by.members[0])
		case "union":
			return `union [${Arr.join(
				Arr.sort(
					Arr.map(by.arms, (arm) => shapeOf(statement, arm)),
					Order.String
				),
				", "
			)}]`
		case undefined:
			return "undefined"
		case "computed":
		case "constant":
		case "context":
		case "input":
		case "own":
		case "placed":
		case "proposed":
			return by.kind
	}
}

const expectedRead = (c: Case): string => {
	const arms = [
		c.leftColumn ? "stored R.id" : "param p3",
		c.rightColumn ? "stored S.id" : "param p3"
	]
	const texts = Arr.sort(Arr.dedupe(arms), Order.String)
	return texts.length === 1 ? `${texts[0]}` : `union [${Arr.join(texts, ", ")}]`
}

const assignedShape = (statement: StatementFacts, by: AssignedValue | undefined): string =>
	by?.kind === "keyed"
		? `keyed ${Arr.join(
				Arr.map(by.at, (b) => `${b.field} ${shapeOf(statement, b.by)}`),
				", "
			)}`
		: `${by?.kind}`

export const anUpdateJoinedToAUnionBindsItsUnionAndAKeyedSetSetsAtTheKeyItsReadBinds =
	property.exhaust(finite(caseGen), {
		box: "UPDATE app.w t SET c_a = COALESCE((SELECT s2.c_b | count(*) FROM app.s s2 WHERE s2.c_a = $4 [AND t.c_b = s2.c_a]), t.c_a | t.c_b) FROM (SELECT r.c_id | $3 ... UNION SELECT s.c_id | $3 ...) u WHERE t.c_id = u.v",
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const facts = memberFacts("member", [updating(c)], NAMES, (_s, n) => ({
					kind: "param",
					name: `p${n}`
				}))
				const statement = facts.statements[0]
				const how = `${c.leftColumn ? "r.c_id" : "$3"} UNION ${c.rightColumn ? "s.c_id" : "$3"}, ${c.value}`
				const target = Arr.filter(
					statement.reads,
					(r) => r.relation === "W" && r.mode === "positive"
				)
				assert.equal(target.length, 1, `${how}: one positive read of W`)
				const id = Arr.findFirst(target[0]?.bound ?? [], (b) => b.field === "id")
				assert.equal(
					shapeOf(statement, id._tag === "Some" ? id.value.by : undefined),
					expectedRead(c),
					`${how}: W's read binds id to the UNION's arms`
				)
				const [write] = statement.writes
				assert.equal(
					assignedShape(
						statement,
						Option.getOrUndefined(Arr.findFirst(write?.sets ?? [], (s) => s.field === "a"))?.by
					),
					c.value === "keyed" ? "keyed b param p4" : "unbound",
					`${how}: W's write sets a`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "a model: W's read binds id to the union of its arms' bindings; its write sets a keyed at b = $4 for the keyed COALESCE, unbound for any other"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: '\t\t\treturn by?.kind === "column" || by?.kind === "union" ? [by] : []\n',
				replacement: '\t\t\treturn by?.kind === "column" ? [by] : []\n',
				why: "A column whose class holds a UNION with a stored arm, and no binding the call holds, binds nothing, as before UNION-X13: W's read is of no one group wherever an arm is a stored row's id (whole.test's re-index of Place faulted `key` at Exam); the property fails."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\t!keeps({ column: a.column, value: uncast(kept) }, target)\n",
				replacement: "\t\tfalse\n",
				why: "The COALESCE's fallback is not held to the column's own value: a value that falls back to t.c_b, which changes a in every row the update finds, is keyed at b; the property fails."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\t!body.targets.some((t) => aggregating(t.expr))\n",
				replacement: "\t\ttrue\n",
				why: "An aggregate subquery is taken for a keyed read: count(*) over no rows is 0, so a is set in every row the update finds, yet it is keyed at b; the property fails."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: '\treturn isNonEmpty(at) ? { kind: "keyed", at } : undefined\n}\n',
				replacement: "\treturn undefined\n}\n",
				why: "No set is keyed, as before UNION-X13: the keyed COALESCE sets a unbound, at every row the update finds, so a re-index of two families' groups borrows each owner at the other's rows; the property fails."
			}
		]
	})
