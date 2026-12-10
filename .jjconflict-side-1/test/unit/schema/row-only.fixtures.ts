/**
 * The schemas row-only.test.ts owns: a row check over a parameter and a selected key whose selection reads a parameter,
 * each a Description, the door no type guards; the builder's door is the types' and the type-runtime agreement's
 * (test/support/agreement/schemas.ts parameterizedCheck, parameterizedSelect).
 */

import { defined } from "@bjornpagen/testing/assert"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import type { ExprDesc, SchemaDesc, SideDesc, StatementDesc } from "#compiler/ir/desc.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { check, key, on, relation, schema, select } from "#compiler/public/schema.ts"
import { schemaDescOf } from "#compiler/schema/schema.ts"

/** The statement of a Description whose predicate reads a parameter. */
export type RowDoor = "description check" | "description selection"

const rowDoorGen: Gen<RowDoor> = element(["description check", "description selection"] as const)

export const rowDoors = finite(rowDoorGen)

const Item = relation("Item", { id: int4, n: int4 }, ["id"])

/** A predicate comparing the row's n with the parameter p. */
const readsParameter: ExprDesc = {
	kind: "compare",
	op: "eq",
	left: { kind: "field", field: "n" },
	right: { kind: "param", name: "p", type: { kind: "pg", type: "int4" } }
}

/** `desc` with each statement `swap` rewrites so. */
const swapped = (desc: SchemaDesc, swap: (s: StatementDesc) => StatementDesc): SchemaDesc => ({
	...desc,
	statements: Arr.map(desc.statements, swap)
})

/** A side whose selection's every conjunct is `readsParameter`. */
const selectingParameter = (side: SideDesc): SideDesc => ({
	...side,
	selection: {
		...side.selection,
		conjuncts: Arr.map(side.selection.conjuncts, () => readsParameter)
	}
})

/** A Description whose predicate reads a parameter, ownership's to refuse. */
export const rowDoorOf = (door: RowDoor): SchemaDesc => {
	switch (door) {
		case "description check":
			return swapped(
				defined(
					schemaDescOf(schema("RowOnly", [Item], [check("Small", Item, (r) => Logic.eq(r.n, 1))])),
					"a built schema's Description"
				),
				(s) => (s.kind === "check" ? { ...s, predicate: readsParameter } : s)
			)
		case "description selection":
			return swapped(
				defined(
					schemaDescOf(
						schema(
							"RowOnly",
							[Item],
							[
								key(
									on(
										select(Item, (r) => Logic.eq(r.id, 1)),
										"n"
									)
								)
							]
						)
					),
					"a built schema's Description"
				),
				(s) => (s.kind === "key" ? { ...s, side: selectingParameter(s.side) } : s)
			)
	}
}
