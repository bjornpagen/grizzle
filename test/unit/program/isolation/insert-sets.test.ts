/**
 * An INSERT's write states what it sets in each row it makes (program/isolation/extract.ts Walk #insert,
 * analysis/isolation/facts.ts WriteFact `sets`): every column it proposes, bound as its arbitration's values carry it
 * (insertValues), to nothing where the value binds nothing. The borrow rules read the row the insert makes through
 * them, so a law's other occurrence is borrowed at the key the made row's fields bind, which the arbitration of the
 * insert's conflict columns alone does not state (metis admitStudent: the insert of PersonEmail's put proposes `folded`
 * at :folded, which keys EmailHolder's EmailFold; lane MIRROR-LAW, census L12).
 *
 * The box: INSERT INTO app.w (c_id, c_a) VALUES ($1, <value>), the value $2 or $2 + 1, and INSERT INTO app.w (c_id,
 * c_a) SELECT $1, r.c_id FROM app.r AS r WHERE r.c_b = $3: 3 cases.
 *
 * Oracle: a model: W's insert sets id to p1, and a to p2, to nothing for the computed value, or to R's id (its read).
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import type { AssignedValue } from "#compiler/analysis/isolation/facts.ts"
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

type Value = "a parameter" | "a computed value" | "a read row's field"

const into = {
	kind: "insert",
	with: undefined,
	table: objectName("app", "w"),
	alias: undefined,
	onConflict: undefined,
	returning: []
} as const

const inserting = (v: Value): Insert =>
	v === "a read row's field"
		? {
				...into,
				columns: ["c_id", "c_a"],
				source: {
					kind: "query",
					query: select(
						proved(
							"keyed",
							core(
								[targetAs(param(1, types.integer), "c_id"), targetAs(col("r", "c_id"), "c_a")],
								[table("app", "r", "r")],
								eq(col("r", "c_b"), param(3, types.integer))
							)
						)
					)
				}
			}
		: {
				...into,
				columns: ["c_id", "c_a"],
				source: {
					kind: "values",
					rows: [
						[
							param(1, types.integer),
							v === "a parameter"
								? param(2, types.integer)
								: binary("+", param(2, types.integer), lit.int(1, types.integer))
						]
					]
				}
			}

export const anInsertsWriteSetsEachColumnItProposesAtWhatItsValueIsBoundTo = property.exhaust(
	finite((s) =>
		s.draw(element(["a parameter", "a computed value", "a read row's field"] as const))
	),
	{
		box: "INSERT INTO app.w (c_id, c_a) VALUES ($1, $2 | $2 + 1), and INSERT INTO app.w (c_id, c_a) SELECT $1, r.c_id FROM app.r WHERE r.c_b = $3",
		needs: {},
		situations: [],
		check: () => (v: Value) =>
			Effect.sync(() => {
				const facts = memberFacts("member", [inserting(v)], NAMES, (_s, n) => ({
					kind: "param",
					name: `p${n}`
				}))
				const [statement] = facts.statements
				const readOfR = (): number =>
					Option.getOrThrowWith(
						Arr.findFirstIndex(statement.reads, (read) => read.relation === "R"),
						() => new Error("the statement reads R")
					)
				const a: AssignedValue =
					v === "a parameter"
						? { kind: "bound", binding: { kind: "param", name: "p2" } }
						: v === "a read row's field"
							? {
									kind: "bound",
									binding: { kind: "stored", at: [{ uses: [], read: readOfR(), field: "id" }] }
								}
							: { kind: "unbound" }
				assert.deepEqual(
					Arr.map(statement.writes, (w) => ({ relation: w.relation, sets: w.sets })),
					[
						{
							relation: "W",
							sets: [
								{ field: "id", by: { kind: "bound", binding: { kind: "param", name: "p1" } } },
								{ field: "a", by: a }
							]
						}
					],
					`${v}: W's insert sets id and a`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "a model: the insert sets id to p1, and a to p2, to nothing, or to R's id"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\tthis.#sets(at[0], new Map(s.columns.map((column) => [column, values.get(column)] as const)))\n",
				replacement: "",
				why: "An INSERT sets nothing, as before: the row it makes reads as its arbitration's conflict columns alone, and every case fails."
			}
		]
	}
)
