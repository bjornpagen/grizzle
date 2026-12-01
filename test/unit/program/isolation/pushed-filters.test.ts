/**
 * A condition over a derived table's column keys the reads of every core whose rows are the table's rows
 * (program/isolation/extract.ts pushedInto, filtersThrough): the condition holds of each row the table yields, and each
 * row is one core's, through a DISTINCT, an OFFSET of 0 and a UNION's arms, so a core's column the table's column
 * delivers is at the condition's value in every row of its that the reader keeps; not through a LIMIT, a GROUP BY or an
 * INTERSECT, which keep or drop a row by others. edullm decideStage: ItemSessionOpen's UNION, read at `child = :child`
 * outside it, its arms' reads binding no key of unit Learner (lane GREEN2, landed by GREEN7).
 *
 * The box: SELECT 1 FROM (<q>) AS d WHERE d.x = $1, q SELECT r.c_a AS x FROM app.r AS r, or that core UNION or
 * INTERSECT the same core over app.s, each core plain, DISTINCT or GROUP BY its column, q under no OFFSET or LIMIT,
 * OFFSET 0 or LIMIT 1: 27 cases.
 *
 * Oracle: a model: each read's a is bound to :p1 exactly where q has no INTERSECT, no GROUP BY and no LIMIT.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite, type Gen, int } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import type { ReadBinding } from "#compiler/analysis/isolation/facts.ts"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import type { OperandBody, OperandSelect } from "#compiler/sql/ast.ts"
import {
	col,
	core,
	derived,
	distinctCore,
	eq,
	grouped,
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

/**
 * One query of the box: its body a core over app.r, or that core UNION or INTERSECT the same core over app.s (`setOp`
 * 0, 1, 2); each core plain, DISTINCT or GROUP BY its column (`core` 0, 1, 2); the query under no OFFSET or LIMIT, OFFSET
 * 0 or LIMIT 1 (`rows` 0, 1, 2).
 */
interface Form {
	readonly setOp: number
	readonly core: number
	readonly rows: number
}

const formGen: Gen<Form> = (source) => ({
	setOp: int(0, 2)(source),
	core: int(0, 2)(source),
	rows: int(0, 2)(source)
})

const one = (n: bigint) =>
	({ kind: "literal", value: { kind: "int", value: n }, type: types.integer }) as const

/** SELECT <rel>.c_a AS x FROM app.<rel>, plain, DISTINCT or grouped by its column. */
const coreOver = (rel: "r" | "s", form: Form) => {
	const targets = [targetAs(col(rel, "c_a"), "x")] as const
	const from = [table("app", rel, rel)]
	return form.core === 1
		? distinctCore(targets, from, undefined)
		: form.core === 2
			? grouped(core(targets, from, undefined), [col(rel, "c_a")])
			: core(targets, from, undefined)
}

/** The derived table's query of one form. */
const queryOf = (form: Form): OperandSelect => {
	const body: OperandBody =
		form.setOp === 0
			? coreOver("r", form)
			: setOp(form.setOp === 1 ? "UNION" : "INTERSECT", [coreOver("r", form), coreOver("s", form)])
	const q = operandSelect(body)
	return form.rows === 1
		? { ...q, offset: one(0n) }
		: form.rows === 2
			? { ...q, limit: one(1n) }
			: q
}

const statementOf = (form: Form) =>
	select(
		proved(
			"keyed",
			core(
				[targetAs(one(1n), "y")],
				[derived(queryOf(form), "d", false)],
				eq(col("d", "x"), param(1, types.integer))
			)
		)
	)

/** Whether the model pushes the condition into q's cores: no INTERSECT, no GROUP BY, no LIMIT. */
const pushes = (form: Form): boolean => form.setOp !== 2 && form.core !== 2 && form.rows !== 2

/** A form's text. */
const formText = (form: Form): string =>
	`${["a core", "a UNION", "an INTERSECT"][form.setOp]} of ${["plain", "DISTINCT", "grouped"][form.core]} cores${["", " under OFFSET 0", " under LIMIT 1"][form.rows]}`

const P1: ReadBinding = { kind: "param", name: "p1" }

export const aConditionOverADerivedTablesColumnKeysEveryCoreWhoseRowsAreItsRows = property.exhaust(
	finite(formGen),
	{
		box: "SELECT 1 FROM (q) AS d WHERE d.x = $1, q a core over app.r or it UNION or INTERSECT one over app.s, each core plain, DISTINCT or grouped, q under no OFFSET or LIMIT, OFFSET 0 or LIMIT 1",
		needs: {},
		situations: [],
		check: () => (form: Form) =>
			Effect.sync(() => {
				const facts = memberFacts("member", [statementOf(form)], NAMES, (_s, n) => ({
					kind: "param",
					name: `p${n}`
				}))
				const reads = facts.statements[0].reads
				assert.ok(reads.length > 0, `${formText(form)}: q's cores read`)
				assert.deepEqual(
					Arr.map(
						reads,
						(r) =>
							Option.getOrUndefined(Arr.findFirst(r.group?.bound ?? [], (b) => b.field === "a"))?.by
					),
					Arr.map(reads, () => (pushes(form) ? P1 : undefined)),
					`${formText(form)}: each read's a bound to :p1 iff the condition filters through q`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "a model: the condition keys q's cores exactly where q has no INTERSECT, no GROUP BY and no LIMIT"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\tconst armPushed = union ? pushed : noPush\n",
				replacement: "\t\tconst armPushed = noPush\n",
				why: "A condition keys no UNION's arm, as before GREEN2: the union's reads of r and s bind nothing (edullm decideStage's ItemSessionOpen arms)."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: '\ttypeof body.distinct === "boolean" &&\n',
				replacement: "\tbody.distinct === false &&\n",
				why: "A condition keys no DISTINCT core, as before GREEN2: the DISTINCT core's read of r binds nothing."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					'\toffset === undefined ||\n\t(offset.kind === "literal" && offset.value.kind === "int" && offset.value.value === 0n)\n',
				replacement: "\toffset === undefined\n",
				why: "A condition keys no core under OFFSET 0, as before GREEN2, though it keeps every row: the read of r binds nothing."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\tq.limit === undefined && keepsEveryRow(q.offset) && bodyFiltered(q.body)\n",
				replacement: "\tkeepsEveryRow(q.offset) && bodyFiltered(q.body)\n",
				why: "A condition keys a core under LIMIT 1, whose one row the core's other rows decide: the read of r is bound to :p1 where every row of r is read."
			}
		]
	}
)
