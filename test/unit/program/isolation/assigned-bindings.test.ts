/**
 * An update's write states what each field it assigns is bound to (program/isolation/extract.ts Walk #assigns,
 * analysis/isolation/facts.ts WriteFact `sets`): the written row holds the assigned value there, so a foreign key check
 * of the row PostgreSQL runs at the assigned field reads the referenced row at that binding, whatever the row the
 * update found held. Before, a write stated no assigned value, and the put of a range coverage's Visit, which assigns
 * its site from the input, faulted `check` at Rota's unit (test/schedules/laws/races-range-coverage.test.ts, census B13).
 *
 * A searched CASE binds what its ELSE binds where every WHEN's arm binds it too, through an equality its WHEN states
 * (extract.ts caseBinding): the value an update assigns a varlena it keeps where it is the stored one's (ir/compare.ts
 * updatedValues), `CASE WHEN t.c = x THEN t.c ELSE x END`, binds what x binds. And an INSERT's ON CONFLICT DO UPDATE
 * reads EXCLUDED.c as the row the INSERT proposes (extract.ts assignedBinding): its update half sets c to what the
 * proposed c binds, bare or kept where equal, and nothing for a column the INSERT proposes nothing at. Before, EXCLUDED
 * bound nothing, and a role's put through a query entry, an upsert since 26dc2598, faulted `law` at its container's
 * unit (test/unit/program/isolation/values-bindings.test.ts).
 *
 * The box: UPDATE app.w AS t SET c_a = <value> FROM app.r AS r WHERE t.c_id = $1 AND r.c_id = $2, the value $3, r.c_b,
 * t.c_b, $3 + 1, CASE WHEN t.c_a = r.c_b THEN t.c_a ELSE r.c_b END, CASE WHEN t.c_b = r.c_b THEN t.c_a ELSE r.c_b
 * END, CASE WHEN t.c_a::numeric = r.c_b THEN t.c_a ELSE r.c_b END or CASE WHEN $3 + 1 = r.c_b THEN $3 + 1 ELSE r.c_b
 * END: 8 cases; and INSERT INTO app.w AS t (c_id, c_a) VALUES ($1, $2) ON CONFLICT (c_id) DO UPDATE SET c_a = <value>,
 * the value EXCLUDED.c_a, CASE WHEN t.c_a = EXCLUDED.c_a THEN t.c_a ELSE EXCLUDED.c_a END, EXCLUDED.c_b or $3: 4 cases.
 *
 * Oracle: a model: W's update assigns a, bound to the parameter p3, to R's b (its read's field), to W's own b (the
 * target's read's field), or to nothing (`unbound`), a value computed over the parameter or a CASE whose WHEN arm
 * holds t.c_a, which its WHEN equates with nothing, or equates only through a cast, or holds a computed value; and the upsert's update assigns a to p2, the proposed a, bare or
 * kept, to nothing for EXCLUDED.c_b, which the INSERT proposes nothing at, and to p3.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import type { AssignedValue, ReadBinding } from "#compiler/analysis/isolation/facts.ts"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import type { Expr, Insert, Update } from "#compiler/sql/ast.ts"
import { binary, cast, col, eq, lit, objectName, param, table, types } from "#compiler/sql/build.ts"
import { assignments, ungenerated } from "#compiler/sql/generation.ts"
import { NAMES } from "#test/unit/program/isolation/extract.fixtures.ts"

type Value =
	| "a parameter"
	| "a joined row's field"
	| "the target's own field"
	| "a computed value"
	| "a joined row's field kept where equal"
	| "a CASE of other arms"
	| "a CASE whose WHEN casts its result"
	| "a CASE of a computed result"

/** `CASE WHEN <when> THEN <result> ELSE <otherwise> END`. */
const caseOf = (when: Expr, result: Expr, otherwise: Expr): Expr => ({
	kind: "case",
	whens: [{ when, result }],
	else: otherwise
})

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
		case "a joined row's field kept where equal":
			return caseOf(eq(col("t", "c_a"), col("r", "c_b")), col("t", "c_a"), col("r", "c_b"))
		case "a CASE of other arms":
			return caseOf(eq(col("t", "c_b"), col("r", "c_b")), col("t", "c_a"), col("r", "c_b"))
		case "a CASE whose WHEN casts its result":
			return caseOf(
				eq(cast(col("t", "c_a"), types.numeric), col("r", "c_b")),
				col("t", "c_a"),
				col("r", "c_b")
			)
		case "a CASE of a computed result": {
			const computed = binary("+", param(3, types.integer), lit.int(1, types.integer))
			return caseOf(eq(computed, col("r", "c_b")), computed, col("r", "c_b"))
		}
	}
}

const updating = (v: Value): Update => ({
	kind: "update",
	with: { kind: "none" },
	table: objectName("app", "w"),
	alias: "t",
	set: assignments(ungenerated, "t", [{ column: "c_a", value: valueOf(v) }]),
	from: [table("app", "r", "r")],
	where: [
		eq(col("t", "c_id"), param(1, types.integer)),
		eq(col("r", "c_id"), param(2, types.integer))
	],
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
				"a computed value",
				"a joined row's field kept where equal",
				"a CASE of other arms",
				"a CASE whose WHEN casts its result",
				"a CASE of a computed result"
			] as const)
		)
	),
	{
		box: "UPDATE app.w AS t SET c_a = $3 | r.c_b | t.c_b | $3 + 1 | CASE WHEN t.c_a = r.c_b THEN t.c_a ELSE r.c_b END | CASE WHEN t.c_b = r.c_b THEN t.c_a ELSE r.c_b END FROM app.r AS r WHERE t.c_id = $1 AND r.c_id = $2",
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
						: v === "a joined row's field" || v === "a joined row's field kept where equal"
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
			name: "a model: the assigned a is bound to p3, to R's b, bare or kept where equal, to W's own b, or to nothing for a computed value or a CASE of other arms"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\t\t\t\t\t\t\tkeyedSet(a, target, scope, ctes, this.#statement) ??\n\t\t\t\t\t\t\t\t\tassignedBinding(a.value, scope, this.#statement.slotOf, row)\n",
				replacement: "\t\t\t\t\t\t\t\tundefined\n",
				why: "An update's write binds no field it assigns, as before: the put of Visit assigning its site from the input faults `check` at Rota's unit (census B13); the property fails at every bound value."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\t\t\t...sourcesOf(from).map(({ source }) =>\n",
				replacement: "\t\t\t\t...sourcesOf([]).map(({ source }) =>\n",
				why: "An update's assigned value names none of its FROM sources or its target: a joined row's field and the target's own bind nothing; the property fails there."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					'\treturn u.kind === "case"\n\t\t? caseBinding(u, (e) => assignedBinding(e, scope, slotOf, row))\n\t\t: carriedBinding(value, scope, slotOf)\n',
				replacement: "\treturn carriedBinding(value, scope, slotOf)\n",
				why: "A CASE binds nothing, as before: the joined field kept where equal is unbound, where its every arm is R's b."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\t[result, ...equated(when, result)].some((v) => {\n",
				replacement: "\t\t[result].some((v) => {\n",
				why: "A WHEN's arm binds its result's binding alone, not what its WHEN equates the result with: t.c_a's arm binds W's a, not R's b, so the joined field kept where equal is unbound."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\treturn otherwise !== undefined && e.whens.every((w) => armBinds(w.when, w.result, otherwise))\n",
				replacement: "\treturn otherwise !== undefined\n",
				why: "A CASE binds its ELSE's binding whatever its WHEN arms bind: the CASE of other arms, whose WHEN arm is t.c_a, binds R's b."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\t\t.flatMap(([l, r]) => (printExpr(l) === text ? [r] : printExpr(r) === text ? [l] : []))\n",
				replacement:
					"\t\t\t.flatMap(([l, r]) => (printExpr(uncast(l)) === text ? [r] : printExpr(uncast(r)) === text ? [l] : []))\n",
				why: "A WHEN's side matches the result through a cast: t.c_a::numeric = r.c_b equates t.c_a with R's b, and the CASE whose WHEN casts its result binds R's b."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					'\t\tif (result.kind !== "column" && result.kind !== "excluded") {\n\t\t\treturn []\n\t\t}\n',
				replacement: "",
				why: "A computed result is matched by its text: $3 + 1, computed again in the arm, equates with R's b, and the CASE of a computed result binds R's b."
			}
		]
	}
)

type Proposed =
	| "EXCLUDED's"
	| "EXCLUDED's kept where equal"
	| "EXCLUDED's of a column it proposes nothing at"
	| "a parameter"

const proposedOf = (v: Proposed): Expr => {
	switch (v) {
		case "EXCLUDED's":
			return { kind: "excluded", column: "c_a" }
		case "EXCLUDED's kept where equal":
			return caseOf(eq(col("t", "c_a"), { kind: "excluded", column: "c_a" }), col("t", "c_a"), {
				kind: "excluded",
				column: "c_a"
			})
		case "EXCLUDED's of a column it proposes nothing at":
			return { kind: "excluded", column: "c_b" }
		case "a parameter":
			return param(3, types.integer)
	}
}

const upserting = (v: Proposed): Insert => ({
	kind: "insert",
	with: { kind: "none" },
	table: objectName("app", "w"),
	alias: { kind: "as", name: "t" },
	columns: ["c_id", "c_a"],
	source: { kind: "values", rows: [[param(1, types.integer), param(2, types.integer)]] },
	onConflict: {
		kind: "columns",
		columns: ["c_id"],
		action: {
			kind: "doUpdate",
			set: assignments(ungenerated, "t", [{ column: "c_a", value: proposedOf(v) }]),
			where: [],
			region: { kind: "rows", of: "the box's upsert" }
		}
	},
	returning: []
})

export const anUpsertsUpdateBindsEachFieldItAssignsFromExcludedToWhatTheProposedRowBinds =
	property.exhaust(
		finite((s) =>
			s.draw(
				element([
					"EXCLUDED's",
					"EXCLUDED's kept where equal",
					"EXCLUDED's of a column it proposes nothing at",
					"a parameter"
				] as const)
			)
		),
		{
			box: "INSERT INTO app.w AS t (c_id, c_a) VALUES ($1, $2) ON CONFLICT (c_id) DO UPDATE SET c_a = EXCLUDED.c_a | CASE WHEN t.c_a = EXCLUDED.c_a THEN t.c_a ELSE EXCLUDED.c_a END | EXCLUDED.c_b | $3",
			needs: {},
			situations: [],
			check: () => (v: Proposed) =>
				Effect.sync(() => {
					const facts = memberFacts("member", [upserting(v)], NAMES, (_s, n) => ({
						kind: "param",
						name: `p${n}`
					}))
					const [statement] = facts.statements
					const a: AssignedValue =
						v === "EXCLUDED's of a column it proposes nothing at"
							? { kind: "unbound" }
							: {
									kind: "bound",
									binding: { kind: "param", name: v === "a parameter" ? "p3" : "p2" }
								}
					assert.deepEqual(
						Arr.map(
							Arr.filter(statement.writes, (w) => w.op === "update"),
							(w) => ({ relation: w.relation, sets: w.sets })
						),
						[{ relation: "W", sets: [{ field: "a", by: a }] }],
						`${v}: W's upsert's update assigns a`
					)
				}),
			oracle: {
				kind: "second-implementation",
				name: "a model: the upsert's update assigns a to the proposed a's p2, bare or kept where equal, to nothing for EXCLUDED.c_b, and to p3"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original:
						'\t\treturn row.kind === "arbitrated" ? row.proposed.get(u.column) : undefined\n',
					replacement: "\t\t\treturn undefined\n",
					why: "EXCLUDED binds nothing, as before: the upsert's update assigns a unbound, bare or kept where equal."
				}
			]
		}
	)
