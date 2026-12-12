/**
 * A UNION's column every arm of which binds it to a stored row's field carries each arm's field (program/isolation/
 * extract.ts unionOf, BoundTo `union`), through every derived table and query CTE that carries the column up
 * (carriedThrough), to the arbitration of an INSERT from it (analysis/isolation/facts.ts ReadBinding `union`), so a key
 * the borrow rules prove of every arm's read is the proposed row's; an arm that computes over its field binds nothing,
 * and the column is the proposed value. Before, a union named only bindings the call holds by itself, and metis's save
 * and answer, whose ResponseSnapshot rows come from a MATERIALIZED CTE over a UNION of two arms each reading the
 * sitting's TestSession, faulted `key` at Learner (lane GREEN6).
 *
 * The box: INSERT INTO app.w (c_id) SELECT u.v FROM <carrier> AS u, the carrier the UNION `SELECT r.c_id FROM app.r AS r
 * WHERE r.c_a = $1 UNION SELECT <arm> FROM app.r AS s WHERE s.c_a = $2` as a derived table or a CTE, the arm s.c_id or
 * s.c_id + 1: 4 cases.
 *
 * Oracle: a model: W's arbitration binds id to a union of two stored fields, each R's id at a read of its own, where
 * the arm is the column, and to the proposed c_id where it computes over it.
 */

import { assert } from "@bjornpagen/testing/assert"
import { boolean, finite, type Gen } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { type ReadBinding, storedFields } from "#compiler/analysis/isolation/facts.ts"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import type { Insert, OperandSelect } from "#compiler/sql/ast.ts"
import {
	binary,
	col,
	core,
	cteRefAs,
	derived,
	eq,
	lit,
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
	/** Whether the UNION is a query CTE the INSERT's source reads, else a derived table of it. */
	readonly cte: boolean
	/** Whether the second arm's target is s.c_id itself, else s.c_id + 1. */
	readonly column: boolean
}

const caseGen: Gen<Case> = (s) => ({ cte: s.draw(boolean), column: s.draw(boolean) })

const unionOfArms = (column: boolean): OperandSelect =>
	operandSelect(
		setOp("UNION", [
			core(
				[targetAs(col("r", "c_id"), "v")],
				[table("app", "r", "r")],
				[eq(col("r", "c_a"), param(1, types.integer))]
			),
			core(
				[
					targetAs(
						column ? col("s", "c_id") : binary("+", col("s", "c_id"), lit.int(1, types.integer)),
						"v"
					)
				],
				[table("app", "r", "s")],
				[eq(col("s", "c_a"), param(2, types.integer))]
			)
		])
	)

const inserting = (c: Case): Insert => {
	const query = select(
		proved(
			"keyed",
			core(
				[targetAs(col("u", "v"), "c_id")],
				[c.cte ? cteRefAs("k", "u") : derived(unionOfArms(c.column), "u", false)],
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
							ctes: [{ name: "k", materialized: "MATERIALIZED", query: unionOfArms(c.column) }]
						}
					}
				: query
		}
	}
}

/** A stored arm's first field as a place: its uses, its read and its field. */
const placeOf = (m: ReadBinding): string => {
	const [first] = storedFields(m)
	return first === undefined
		? m.kind
		: `${Arr.join(Arr.map(first.uses, String), " ")}/${first.read}.${first.field}`
}

/** A binding as the model compares it: a union by its arms' kinds and fields, and how many places they stand at. */
const shapeOf = (by: ReadBinding | undefined): string =>
	by?.kind === "union"
		? `union ${Arr.join(
				Arr.map(by.arms, (m) =>
					m.kind === "stored" || m.kind === "class"
						? `stored ${Arr.join(
								Arr.map(storedFields(m), (f) => f.field),
								"="
							)}`
						: m.kind
				),
				", "
			)} at ${new Set(Arr.map(by.arms, placeOf)).size} places`
		: by?.kind === "proposed"
			? `proposed ${by.column}`
			: `${by?.kind}`

export const aUnionsColumnCarriesEachArmsStoredField = property.exhaust(finite(caseGen), {
	box: "INSERT INTO app.w (c_id) SELECT u.v FROM (derived | CTE) (SELECT r.c_id ... UNION SELECT s.c_id | s.c_id + 1 ...) AS u",
	needs: {},
	situations: [],
	check: () => (c: Case) =>
		Effect.sync(() => {
			const facts = memberFacts("member", [inserting(c)], NAMES, (_s, n) => ({
				kind: "param",
				name: `p${n}`
			}))
			const arbiter = Arr.findFirst(facts.statements[0].reads, (r) => r.mode === "arbiter")
			const id =
				arbiter._tag === "Some"
					? Arr.findFirst(arbiter.value.bound, (b) => b.field === "id").pipe(
							Option.map((b) => b.by),
							Option.getOrUndefined
						)
					: undefined
			assert.equal(
				shapeOf(id),
				c.column ? "union stored id, stored id at 2 places" : "proposed c_id",
				`${c.cte ? "a CTE" : "a derived table"}, ${c.column ? "s.c_id" : "s.c_id + 1"}: W's arbitration binds id`
			)
		}),
	oracle: {
		kind: "second-implementation",
		name: "a model: the arbitration's id is a union of R's id at each arm's read where both arms carry the column, else the proposed c_id"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/program/isolation/extract.ts",
			original:
				'\t\t\tcase "column":\n\t\t\tcase "placed":\n\t\t\tcase "union":\n\t\t\tcase "class":\n\t\t\t\teach.push(arm)\n\t\t\t\tbreak\n',
			replacement:
				'\t\t\tcase "column":\n\t\t\tcase "placed":\n\t\t\t\treturn undefined\n\t\t\tcase "union":\n\t\t\tcase "class":\n\t\t\t\teach.push(arm)\n\t\t\t\tbreak\n',
			why: "A union names only bindings the call holds, as before GREEN6: the arbitration of a UNION of two stored columns binds the proposed c_id; the property fails."
		},
		{
			file: "packages/engine/src/program/isolation/extract.ts",
			original:
				'\t\tcase "union":\n\t\t\treturn {\n\t\t\t\tkind: "union",\n\t\t\t\tnode: by.node,\n\t\t\t\tvia: [source, ...by.via],\n\t\t\t\tarms: mapArms(by.arms, (arm) => carriedThrough(arm, source))\n\t\t\t}\n',
			replacement: '\t\tcase "union":\n\t\t\treturn by\n',
			why: "A query CTE carries a UNION's column up without its own source: the CTE case's arms name no read of the body, so the arbitration binds the proposed c_id; the property fails."
		},
		{
			file: "packages/engine/src/program/isolation/extract.ts",
			original: "\t\t\t\t\t\t: unionOf(body, [value, ...rest.map((arm) => arm?.[i])])\n",
			replacement: "\t\t\t\t\t\t: unionOf(body, rest.map((arm) => arm?.[i]))\n",
			why: "A UNION's column carries its later arms' bindings alone: the arbitration's id is s's field at one place, where the model has a union of R's id at both arms' reads, so a borrow proved of r's read is not the proposed row's; the property fails."
		},
		{
			file: "packages/engine/src/program/isolation/extract.ts",
			original:
				'const uncast = (e: Expr): Value => (e.kind === "cast" || e.kind === "collate" ? uncast(e.expr) : e)\n',
			replacement:
				'const uncast = (e: Expr): Value => (e.kind === "cast" || e.kind === "collate" ? uncast(e.expr) : e.kind === "binary" ? uncast(e.left) : e)\n',
			why: "An expression over a column carries the column's binding: the arm s.c_id + 1 binds as s's field, so the arbitration's id is a union of both arms' fields where the model has the proposed c_id, a value computed from a key taken as the key; the property fails."
		}
	]
})
