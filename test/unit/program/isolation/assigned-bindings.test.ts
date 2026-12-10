/**
 * An update's write states what each field it assigns is bound to (program/isolation/extract.ts Walk #assigns,
 * analysis/isolation/facts.ts WriteFact `sets`): the written row holds the assigned value there, so a foreign key check
 * of the row PostgreSQL runs at the assigned field reads the referenced row at that binding, whatever the row the
 * update found held. Before, a write stated no assigned value, and the put of a range coverage's Visit, which assigns
 * its site from the input, faulted `check` at Rota's unit (test/schedules/laws/races-range-coverage.test.ts, census B13).
 *
 * The box: UPDATE app.w AS t SET c_a = <value> FROM app.r AS r WHERE t.c_id = $1 AND r.c_id = $2, the value $3, r.c_b,
 * t.c_b or $3 + 1: 4 cases.
 *
 * Oracle: a model: W's write assigns a, bound to the parameter p3, to R's b (its read's field), to W's own b (the
 * target's read's field), or to nothing (`unbound`), a value computed over the parameter.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import type { AssignedValue, ReadBinding } from "#compiler/analysis/isolation/facts.ts"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import type { Expr, Update } from "#compiler/sql/ast.ts"
import { and, binary, col, eq, lit, objectName, param, table, types } from "#compiler/sql/build.ts"
import { assignments, ungenerated } from "#compiler/sql/generation.ts"
import { NAMES } from "#test/unit/program/isolation/extract.fixtures.ts"

type Value = "a parameter" | "a joined row's field" | "the target's own field" | "a computed value"

const valueOf = (v: Value): Expr => {
	switch (v) {
		case "a parameter":
			return param(3, types.integer)
		case "a joined row's field":
			return col("r", "c_b")
		case "the target's own field":
			return col("t", "c_b")
		case "a computed value":
			return binary("+", param(3, types.integer), lit.int(1, types.integer))
	}
}

const updating = (v: Value): Update => ({
	kind: "update",
	with: { kind: "none" },
	table: objectName("app", "w"),
	alias: "t",
	set: assignments(ungenerated, "t", [{ column: "c_a", value: valueOf(v) }]),
	from: [table("app", "r", "r")],
	where: and([
		eq(col("t", "c_id"), param(1, types.integer)),
		eq(col("r", "c_id"), param(2, types.integer))
	]),
	returning: [],
	region: { kind: "rows", of: "the box's update" }
})

export const anUpdatesWriteBindsEachFieldItAssignsToWhatItsValueIsBoundTo = property.exhaust(
	finite((s) =>
		s.draw(
			element([
				"a parameter",
				"a joined row's field",
				"the target's own field",
				"a computed value"
			] as const)
		)
	),
	{
		box: "UPDATE app.w AS t SET c_a = $3 | r.c_b | t.c_b | $3 + 1 FROM app.r AS r WHERE t.c_id = $1 AND r.c_id = $2",
		needs: {},
		situations: [],
		check: () => (v: Value) =>
			Effect.sync(() => {
				const facts = memberFacts("member", [updating(v)], NAMES, (_s, n) => ({
					kind: "param",
					name: `p${n}`
				}))
				const [statement] = facts.statements
				const readOf = (relation: string): number =>
					Option.getOrThrowWith(
						Arr.findFirstIndex(statement.reads, (r) => r.relation === relation),
						() => new Error(`the statement reads ${relation}`)
					)
				const binding = (b: ReadBinding): AssignedValue => ({ kind: "bound", binding: b })
				const expected: AssignedValue =
					v === "a parameter"
						? binding({ kind: "param", name: "p3" })
						: v === "a joined row's field"
							? binding({ kind: "stored", at: [{ uses: [], read: readOf("R"), field: "b" }] })
							: v === "the target's own field"
								? binding({ kind: "stored", at: [{ uses: [], read: readOf("W"), field: "b" }] })
								: { kind: "unbound" }
				assert.deepEqual(
					Arr.map(statement.writes, (w) => ({ relation: w.relation, sets: w.sets })),
					[{ relation: "W", sets: [{ field: "a", by: expected }] }],
					`${v}: W's write assigns a`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "a model: the assigned a is bound to p3, to R's b, to W's own b, or to nothing for a computed value"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\t\t\t\t\t\t\tkeyedSet(a, target, scope, ctes, this.#statement) ??\n\t\t\t\t\t\t\t\t\tcarriedBinding(a.value, scope, this.#statement.slotOf)\n",
				replacement: "\t\t\t\t\t\t\t\tundefined\n",
				why: "An update's write binds no field it assigns, as before: the put of Visit assigning its site from the input faults `check` at Rota's unit (census B13); the property fails at every bound value."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\t\t\t...sourcesOf(from).map(({ source }) =>\n",
				replacement: "\t\t\t\t...sourcesOf([]).map(({ source }) =>\n",
				why: "An update's assigned value names none of its FROM sources or its target: a joined row's field and the target's own bind nothing; the property fails there."
			}
		]
	}
)
