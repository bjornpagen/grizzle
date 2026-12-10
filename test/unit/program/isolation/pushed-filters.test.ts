/**
 * A condition over a derived table's column keys the reads of every core whose rows are the table's rows
 * (program/isolation/extract.ts pushedInto, filtersThrough): the condition holds of each row the table yields, and each
 * row is one core's, through a DISTINCT, a fence (sql/ast.ts Fence, a barrier's OFFSET 0) and a UNION's arms, so a core's column the table's column
 * delivers is at the condition's value in every row of its that the reader keeps; not through a LIMIT, a GROUP BY or an
 * INTERSECT, which keep or drop a row by others. A core's column delivers the table's through its casts and
 * collations, which keep its value. edullm decideStage: ItemSessionOpen's UNION, read at `child = :child` outside it,
 * its arms' reads binding no key of unit Learner (lane GREEN2, landed by GREEN7); metis's read-aloud stamp: ReadAloud's
 * UNION, each arm's child cast to text and number to bigint, read at the sitting the stamp is for, its arms' reads of
 * Test, TestReadAloud and ReadAloudNeed binding no key of units Test and Person (lane READALOUD).
 *
 * The box: SELECT 1 FROM (<q>) AS d WHERE d.x = $1, q SELECT <t> AS x FROM app.r AS r, or that core UNION or
 * INTERSECT the same core over app.s, each core plain, DISTINCT or GROUP BY its column, q under no fence or LIMIT,
 * a barrier fence or LIMIT 1, t the column r.c_a, it cast to bigint, or it cast to text collated pg_c_utf8: 81 cases.
 *
 * Oracle: a model: each read's a is bound to :p1 exactly where q has no INTERSECT, no GROUP BY and no LIMIT, whatever
 * its target.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite, type Gen, int } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import type { ReadBinding } from "#compiler/analysis/isolation/facts.ts"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import type { Expr, OperandBody, OperandSelect } from "#compiler/sql/ast.ts"
import {
	cast,
	col,
	core,
	cUtf8Collation,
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
 * 0, 1, 2); each core plain, DISTINCT or GROUP BY its column (`core` 0, 1, 2); the query under no fence or LIMIT, a
 * barrier fence or LIMIT 1 (`rows` 0, 1, 2); each core's target its column, the column cast to bigint, or the column cast to text
 * collated pg_c_utf8 (`target` 0, 1, 2).
 */
interface Form {
	readonly setOp: number
	readonly core: number
	readonly rows: number
	readonly target: number
}

const formGen: Gen<Form> = (source) => ({
	setOp: int(0, 2)(source),
	core: int(0, 2)(source),
	rows: int(0, 2)(source),
	target: int(0, 2)(source)
})

const one = (n: bigint) =>
	({ kind: "literal", value: { kind: "int", value: n }, type: types.integer }) as const

/** The target of a core over <rel>: its column, the column cast to bigint, or the column cast to text collated pg_c_utf8. */
const targetOver = (rel: "r" | "s", form: Form): Expr => {
	const column = col(rel, "c_a")
	return form.target === 0
		? column
		: form.target === 1
			? cast(column, types.bigint)
			: { kind: "collate", expr: cast(column, types.text), collation: cUtf8Collation }
}

/** SELECT <t> AS x FROM app.<rel>, plain, DISTINCT or grouped by its column. */
const coreOver = (rel: "r" | "s", form: Form) => {
	const targets = [targetAs(targetOver(rel, form), "x")] as const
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
		? { ...q, fence: "barrier" }
		: form.rows === 2
			? { ...q, limit: { kind: "count", count: one(1n) } }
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
	`${["a core", "a UNION", "an INTERSECT"][form.setOp]} of ${["plain", "DISTINCT", "grouped"][form.core]} cores${["", " under a barrier fence", " under LIMIT 1"][form.rows]} of ${["the column", "the column cast", "the column cast and collated"][form.target]}`

const P1: ReadBinding = { kind: "param", name: "p1" }

export const aConditionOverADerivedTablesColumnKeysEveryCoreWhoseRowsAreItsRows = property.exhaust(
	finite(formGen),
	{
		box: "SELECT 1 FROM (q) AS d WHERE d.x = $1, q a core over app.r or it UNION or INTERSECT one over app.s, each core plain, DISTINCT or grouped, q under no fence or LIMIT, a barrier fence or LIMIT 1, each core's target its column, the column cast to bigint or the column cast to text collated",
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
			name: "a model: the condition keys q's cores exactly where q has no INTERSECT, no GROUP BY and no LIMIT, whatever their target"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\t\tconst value = target === undefined ? undefined : uncast(target.expr)\n",
				replacement: "\t\t\tconst value = target?.expr\n",
				why: "A condition keys no core whose target casts its column, as before READALOUD: metis's ReadAloud arms cast child to text, and their reads of Test, TestReadAloud and ReadAloudNeed bind nothing."
			},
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
				original: '\tq.limit.kind === "all" && q.offset.kind === "none" && bodyFiltered(q.body)\n',
				replacement:
					'\tq.limit.kind === "all" && q.offset.kind === "none" && q.fence === "none" && bodyFiltered(q.body)\n',
				why: "A condition keys no core under a fence, as before GREEN2, though a fence keeps every row: the read of r binds nothing."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: '\tq.limit.kind === "all" && q.offset.kind === "none" && bodyFiltered(q.body)\n',
				replacement: '\tq.offset.kind === "none" && bodyFiltered(q.body)\n',
				why: "A condition keys a core under LIMIT 1, whose one row the core's other rows decide: the read of r is bound to :p1 where every row of r is read."
			}
		]
	}
)
