/**
 * An INSERT's proposed column carries the stored row's field its source query carries (program/isolation/extract.ts
 * insertValues, Arbitration `values`): the arbitration of the written table binds that field to the row the source's
 * read finds, so a key the borrow rules prove of that read is the proposed row's; a column the source carries nothing
 * in is the proposed value (`proposed`). Before, only a value the call holds was carried, and metis's claimSession's
 * PlayerSession insert, its child the child of the Assignment the session's ClerkAccount keys, faulted `key` at
 * Learner (metis G2, lane GREEN5).
 *
 * The box: INSERT INTO app.w (c_id) SELECT <target> FROM app.r AS r WHERE r.c_a = $1, the target r.c_id or r.c_id + 1:
 * 2 cases.
 *
 * Oracle: a model: W's arbitration binds id to R's id (read 0) where the target is the column, and to the proposed c_id
 * where it computes over it.
 */

import { assert } from "@bjornpagen/testing/assert"
import { boolean, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import type { Insert } from "#compiler/sql/ast.ts"
import {
	binary,
	col,
	core,
	eq,
	lit,
	objectName,
	param,
	proved,
	select,
	table,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { NAMES } from "#test/unit/program/isolation/extract.fixtures.ts"

const inserting = (column: boolean): Insert => ({
	kind: "insert",
	with: { kind: "none" },
	table: objectName("app", "w"),
	alias: { kind: "table" },
	onConflict: { kind: "none" },
	returning: [],
	columns: ["c_id"],
	source: {
		kind: "query",
		query: select(
			proved(
				"keyed",
				core(
					[
						targetAs(
							column ? col("r", "c_id") : binary("+", col("r", "c_id"), lit.int(1, types.integer)),
							"c_id"
						)
					],
					[table("app", "r", "r")],
					[eq(col("r", "c_a"), param(1, types.integer))]
				)
			)
		)
	}
})

export const anInsertsProposedColumnCarriesTheStoredFieldItsSourceCarries = property.exhaust(
	finite(boolean),
	{
		box: "INSERT INTO app.w (c_id) SELECT r.c_id | r.c_id + 1 FROM app.r WHERE r.c_a = $1",
		needs: {},
		situations: [],
		check: () => (column: boolean) =>
			Effect.sync(() => {
				const facts = memberFacts("member", [inserting(column)], NAMES, (_s, n) => ({
					kind: "param",
					name: `p${n}`
				}))
				const arbiter = Arr.findFirst(facts.statements[0].reads, (r) => r.mode === "arbiter")
				assert.deepEqual(
					arbiter._tag === "Some" ? arbiter.value.group?.bound : undefined,
					[
						{
							field: "id",
							by: column
								? { kind: "stored", at: [{ uses: [], read: 0, field: "id" }] }
								: { kind: "proposed", column: "c_id" }
						}
					],
					`${column ? "r.c_id" : "r.c_id + 1"}: W's arbitration binds id`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "a model: the arbitration's id is R's id where the source carries the column, else the proposed c_id"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\t? statement.columnBindings(s.source.query, s.columns, ctes, new Map())\n",
				replacement:
					'\t\t? new Map([...statement.columnBindings(s.source.query, s.columns, ctes, new Map())].filter(([, by]) => by.kind !== "column"))\n',
				why: "An INSERT's proposed column carries no stored row's field, as before GREEN5: the arbitration of r.c_id binds the proposed c_id; the property fails."
			}
		]
	}
)
