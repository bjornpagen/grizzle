/**
 * An insert proposes its key for certain (analysis/isolation/facts.ts proposesItsKey) only where its source is one row
 * of the call's values (program/isolation/extract.ts oneRowOf, WriteFact `certain`): a VALUES list of one row, or a
 * query of one core with no FROM, WHERE, HAVING, LIMIT or OFFSET, no target calling a function that may return a set.
 * Only such an insert's arbitration fixes the row at its key for a later point read (seals.ts placementsOf, ReadSeal
 * `arbitrated`): any other source yields the rows its sources, filters and sets let through, which may be none, and the
 * later read then meets whatever another call committed there (lane G-PUT, hole 5 HELD-ARBITER).
 *
 * The box: one member whose last statement inserts into app.w's c_id: $1; $1 and $2 + 1 into c_a; VALUES ($1); VALUES
 * ($1), ($2); $1 from app.r at c_id = $1; $2 from a carrier statement 0 filled; $1 where no row of app.r is at $1; a
 * query CTE's $1 where no row of app.r is at $1; an input's rows; $1 where $2 > 0; generate_series(1, $2)'s rows; its
 * values in a target; app.ids($2); $1 having $2 > 0; $1 limited to $2 rows; $1 past $2 rows; $1 except app.r's c_id at
 * $1: 17 cases, each extracted from its SQL (program/isolation/extract.ts memberFacts).
 *
 * Oracle: a model: the first three propose their key for certain, one row of the call's values; each other one by the
 * one clause it fails: more VALUES rows, a FROM's rows, a filter in WHERE or HAVING, a set-returning call or a schema
 * function's in a target, a LIMIT, an OFFSET, or a set operation.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { proposesItsKey } from "#compiler/analysis/isolation/facts.ts"
import { inputField } from "#compiler/core/certificate.ts"
import { ParamId } from "#compiler/core/ids.ts"
import { memberFacts, type SlotFill } from "#compiler/program/isolation/extract.ts"
import type { Expr, FromItem, Insert, Select, ValuesTarget, With } from "#compiler/sql/ast.ts"
import {
	arrays,
	baseCheck,
	binary,
	call,
	cast,
	col,
	columnDefinition,
	core,
	cte,
	cteRefAs,
	derived,
	eq,
	firstNonNull,
	gt,
	lit,
	notExists,
	objectName,
	operandSelect,
	param,
	positionalValue,
	proved,
	qualifiedCall,
	select,
	setOperation,
	table,
	target,
	targetAs,
	types,
	rowCount
} from "#compiler/sql/build.ts"
import { carrierReading, carrierSetting } from "#compiler/sql/carriers.ts"
import { carrierName } from "#compiler/sql/naming.ts"
import { NAMES } from "#test/unit/program/isolation/extract.fixtures.ts"

/** What the last statement inserts into app.w, and whether it proposes its key for certain. */
type Source =
	| "the call's value"
	| "the call's values, one an expression"
	| "one VALUES row of the call's value"
	| "two VALUES rows"
	| "a read's row"
	| "a carrier's row"
	| "past NOT EXISTS"
	| "a CTE's row past NOT EXISTS"
	| "an input's rows"
	| "past a filter of the call's values"
	| "a set-returning function's rows"
	| "a set-returning function's values"
	| "a schema function's value"
	| "past HAVING"
	| "past LIMIT"
	| "past OFFSET"
	| "past EXCEPT"

const SOURCES = [
	"the call's value",
	"the call's values, one an expression",
	"one VALUES row of the call's value",
	"two VALUES rows",
	"a read's row",
	"a carrier's row",
	"past NOT EXISTS",
	"a CTE's row past NOT EXISTS",
	"an input's rows",
	"past a filter of the call's values",
	"a set-returning function's rows",
	"a set-returning function's values",
	"a schema function's value",
	"past HAVING",
	"past LIMIT",
	"past OFFSET",
	"past EXCEPT"
] as const satisfies ReadonlyArray<Source>

const CARRIER = carrierName(0)

const CARRIED = [
	{ name: "c1", type: types.bigint, collation: undefined, generated: undefined }
] as const

/** Statement 0 where the insert comes through a carrier: the carrier filled with app.r's c_a at c_id = $1. */
const filling = select(
	proved(
		"oneRow",
		core(
			[
				target(
					call("set_config", [
						lit.text(carrierSetting(CARRIER, "c1"), types.text),
						cast(
							firstNonNull([
								call("array_agg", [cast(col("s", "c"), types.bigint)]),
								cast(lit.text("{}", types.text), types.codes)
							]),
							types.text
						),
						lit.bool(true)
					])
				)
			],
			[
				derived(
					operandSelect(
						core(
							[targetAs(col("r", "c_a"), "c")],
							[table("app", "r", "r")],
							eq(col("r", "c_id"), param(1, types.integer))
						)
					),
					"s",
					false
				)
			],
			undefined
		)
	)
)

/** `NOT EXISTS (SELECT 1 FROM app.r WHERE c_id = $1)`. */
const noR: Expr = notExists(
	operandSelect(
		core(
			[targetAs(lit.int(1, types.integer), "one")],
			[table("app", "r", "r")],
			eq(col("r", "c_id"), param(1, types.integer))
		)
	)
)

const insertOf = (columns: ReadonlyArray<string>, query: Select, w: With): Insert => ({
	kind: "insert",
	with: w,
	table: objectName("app", "w"),
	alias: { kind: "table" },
	onConflict: { kind: "none" },
	returning: [],
	columns,
	source: { kind: "query", query }
})

/** The insert of the VALUES list `rows` into app.w's c_id. */
const valuesOf = (rows: ValuesTarget["source"]["rows"]): Insert => ({
	kind: "insert",
	with: { kind: "none" },
	table: objectName("app", "w"),
	alias: { kind: "table" },
	onConflict: { kind: "none" },
	returning: [],
	columns: ["c_id"],
	source: { kind: "values", rows }
})

/** `$1` as app.w's c_id, one row of no FROM. */
const callsValue = core([targetAs(param(1, types.bigint), "c_id")], [], undefined)

/** `$2 > 0`, a filter of the call's values alone. */
const positive: Expr = gt(param(2, types.bigint), lit.int(0, types.integer))

/** `generate_series(1, $2)`, a set-returning builtin's call: $2 rows, none where $2 < 1. */
const series = call("generate_series", [lit.int(1, types.bigint), param(2, types.bigint)])

/** `generate_series(1, $2) AS g(x)`, its rows as a FROM item. */
const seriesRows: FromItem = {
	kind: "function",
	call: series,
	alias: "g",
	columns: { kind: "named", names: ["x"], ordinality: false },
	lateral: false,
	rows: "operand"
}

/** The insert of `source` into app.w. */
const insertingOf = (source: Source): Insert => {
	switch (source) {
		case "the call's value":
			return insertOf(["c_id"], select(proved("oneRow", callsValue)), { kind: "none" })
		case "one VALUES row of the call's value":
			return valuesOf([[param(1, types.bigint)]])
		case "two VALUES rows":
			return valuesOf([[param(1, types.bigint)], [param(2, types.bigint)]])
		case "past a filter of the call's values":
			return insertOf(["c_id"], select(proved("oneRow", core(callsValue.targets, [], positive))), {
				kind: "none"
			})
		case "a set-returning function's rows":
			return insertOf(
				["c_id"],
				select(proved("keyed", core([targetAs(col("g", "x"), "c_id")], [seriesRows], undefined))),
				{ kind: "none" }
			)
		case "a set-returning function's values":
			return insertOf(
				["c_id"],
				select(
					proved("keyed", core([targetAs(cast(series, types.bigint), "c_id")], [], undefined))
				),
				{ kind: "none" }
			)
		case "a schema function's value":
			return insertOf(
				["c_id"],
				select(
					proved(
						"oneRow",
						core(
							[
								targetAs(
									qualifiedCall(
										{ kind: "qualified", schema: "app", name: "ids", volatility: "STABLE" },
										[param(2, types.bigint)]
									),
									"c_id"
								)
							],
							[],
							undefined
						)
					)
				),
				{ kind: "none" }
			)
		case "past HAVING":
			return insertOf(["c_id"], select(proved("oneRow", { ...callsValue, having: positive })), {
				kind: "none"
			})
		case "past LIMIT":
			return insertOf(
				["c_id"],
				{ ...select(proved("oneRow", callsValue)), limit: rowCount(param(2, types.bigint)) },
				{ kind: "none" }
			)
		case "past OFFSET":
			return insertOf(
				["c_id"],
				{ ...select(proved("oneRow", callsValue)), offset: rowCount(param(2, types.bigint)) },
				{ kind: "none" }
			)
		case "past EXCEPT":
			return insertOf(
				["c_id"],
				select(
					setOperation("EXCEPT", [
						callsValue,
						core(
							[targetAs(col("r", "c_id"), "c_id")],
							[table("app", "r", "r")],
							eq(col("r", "c_id"), param(1, types.integer))
						)
					])
				),
				{ kind: "none" }
			)
		case "the call's values, one an expression":
			return insertOf(
				["c_id", "c_a"],
				select(
					proved(
						"oneRow",
						core(
							[
								targetAs(param(1, types.bigint), "c_id"),
								targetAs(binary("+", param(2, types.bigint), lit.int(1, types.integer)), "c_a")
							],
							[],
							undefined
						)
					)
				),
				{ kind: "none" }
			)
		case "a read's row":
			return insertOf(
				["c_id"],
				select(
					proved(
						"keyed",
						core(
							[targetAs(param(1, types.bigint), "c_id")],
							[table("app", "r", "r")],
							eq(col("r", "c_id"), param(1, types.integer))
						)
					)
				),
				{ kind: "none" }
			)
		case "a carrier's row":
			return insertOf(
				["c_id"],
				select(
					proved(
						"keyed",
						core(
							[targetAs(param(2, types.bigint), "c_id")],
							[carrierReading(CARRIER, CARRIED, "k")],
							undefined
						)
					)
				),
				{ kind: "none" }
			)
		case "past NOT EXISTS":
			return insertOf(
				["c_id"],
				select(proved("oneRow", core([targetAs(param(1, types.bigint), "c_id")], [], noR))),
				{ kind: "none" }
			)
		case "a CTE's row past NOT EXISTS":
			return insertOf(
				["c_id"],
				select(
					proved("keyed", core([targetAs(col("q", "x"), "c_id")], [cteRefAs("q", "q")], undefined))
				),
				{
					kind: "ctes",
					recursive: false,
					ctes: [
						cte(
							"q",
							select(proved("oneRow", core([targetAs(param(1, types.bigint), "x")], [], noR)))
						)
					]
				}
			)
		case "an input's rows":
			return insertOf(
				["c_id"],
				select(
					proved(
						"input",
						core(
							[targetAs(col("i", "x"), "c_id")],
							[
								arrays(
									{
										kind: "columns",
										columns: [
											{
												definition: columnDefinition("x", types.integer),
												array: positionalValue(2),
												check: baseCheck
											}
										],
										ordinal: undefined
									},
									"i"
								)
							],
							undefined
						)
					)
				),
				{ kind: "none" }
			)
	}
}

/** What fills placeholder `n`: $2 an input's field where the insert reads the input's rows, else a parameter. */
const slotsOf =
	(source: Source) =>
	(_statement: number, n: number): SlotFill =>
		n === 2 && source === "an input's rows"
			? inputField({ kind: "parameter", param: ParamId("rows") }, "x")
			: { kind: "param", name: `p${n}` }

/** Whether the model says `source`'s insert proposes its key for certain: one row of the call's values. */
const certain = (source: Source): boolean =>
	source === "the call's value" ||
	source === "the call's values, one an expression" ||
	source === "one VALUES row of the call's value"

/** An insert proposes its key for certain only where its source is one row of the call's values. */
export const anInsertProposesItsKeyForCertainOnlyWhereItsSourceIsOneRowOfTheCallsValues =
	property.exhaust(
		finite((s) => s.draw(element(SOURCES))),
		{
			box: "one member whose last statement inserts app.w's c_id from $1, $1 and $2 + 1, VALUES ($1), VALUES ($1), ($2), $1 joined with app.r at $1, $2 through a carrier statement 0 filled, $1 past NOT EXISTS app.r at $1, a query CTE's $1 past it, an input's rows, $1 where $2 > 0, generate_series(1, $2)'s rows, its values in a target, app.ids($2), $1 having $2 > 0, $1 limited to $2 rows, $1 past $2 rows, or $1 except app.r's c_id at $1",
			needs: {},
			situations: [
				"the call's value",
				"the call's values, one an expression",
				"one VALUES row of the call's value",
				"two VALUES rows",
				"a read's row",
				"a carrier's row",
				"past NOT EXISTS",
				"a CTE's row past NOT EXISTS",
				"an input's rows",
				"past a filter of the call's values",
				"a set-returning function's rows",
				"a set-returning function's values",
				"a schema function's value",
				"past HAVING",
				"past LIMIT",
				"past OFFSET",
				"past EXCEPT"
			] satisfies ReadonlyArray<Reached<Source>>,
			check: (_, k: PropertyCase<Source>) => (source: Source) =>
				Effect.sync(() => {
					k.note(source)
					const inserting = insertingOf(source)
					const facts = memberFacts(
						"member",
						source === "a carrier's row" ? [filling, inserting] : [inserting],
						NAMES,
						slotsOf(source)
					)
					const last = facts.statements[facts.statements.length - 1]
					assert.ok(last !== undefined, `${source}: the member's last statement`)
					assert.equal(
						proposesItsKey(last, 0),
						certain(source),
						`${source}: ${certain(source) ? "proposes its key for certain" : "may propose none"}`
					)
				}),
			oracle: {
				kind: "second-implementation",
				name: "a model: one row of the call's values proposes its key for certain; more VALUES rows, a FROM's rows, a filter in WHERE or HAVING, a set-returning call or a schema function's in a target, a LIMIT, an OFFSET, or a set operation may propose none"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/analysis/isolation/facts.ts",
					original: "s.writes[write]?.certain ?? false",
					replacement: 's.writes[write]?.op === "insert"',
					why: "Every insert proposes its key for certain whatever its source: an insert of a read's rows, held ones among them, proposes none where its group is empty, and a later point read at the key sealed arbitrated meets another call's row (hole 5)."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original: "\t\tthis.#certain(at[0], oneRowOf(s))\n",
					replacement: "",
					why: "No insert's certainty recorded: every arbitration of the call's values loses its seal, and a later point read at its key needs a borrow it never did."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original: "\t\treturn !isNonEmpty(more)\n",
					replacement: "\t\treturn true\n",
					why: "A VALUES list of more rows taken for one: the insert claims exactly one row at the key its sets bind, though it makes one a row and binds none of their fields."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original: '\tif (body.kind !== "core") {\n\t\treturn false\n',
					replacement: '\tif (body.kind !== "core") {\n\t\treturn true\n',
					why: "A set operation taken for one row: `SELECT $1 EXCEPT SELECT c_id FROM app.r WHERE c_id = $1` proposes its key for certain, and proposes none where app.r holds $1."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original: '\t\tq.limit.kind === "all" &&\n',
					replacement: "",
					why: "A LIMIT taken for none: `SELECT $1 LIMIT $2` proposes its key for certain, and proposes none where $2 is 0."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original: '\t\tq.offset.kind === "none" &&\n',
					replacement: "",
					why: "An OFFSET taken for none: `SELECT $1 OFFSET $2` proposes its key for certain, and proposes none where $2 is 1 or more."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original: "\t\t!isNonEmpty(body.from) &&\n",
					replacement: "",
					why: "A FROM's rows taken for one: an insert of a read's row, a carrier's, a CTE's, an input's or generate_series(1, $2)'s proposes its key for certain, and proposes none where they are none, the held row's group empty among them (hole 5)."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original: "\t\tbody.where === undefined &&\n",
					replacement: "",
					why: "A WHERE taken for none: `SELECT $1 WHERE $2 > 0` proposes its key for certain and proposes none where $2 is 0, and so does one past NOT EXISTS where the row it probes stands (NEGATION's claimStart, the publication case)."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original: "\t\tbody.among.length === 0 &&\n\t\tbody.having === undefined &&\n",
					replacement: "\t\tbody.among.length === 0 &&\n",
					why: "A HAVING taken for none: `SELECT $1 HAVING $2 > 0` proposes its key for certain, and its one group proposes none where $2 is 0."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original: "\treturnsSet(e) || ",
					replacement: "\t",
					why: "A set-returning builtin's values taken for one: `SELECT generate_series(1, $2)::bigint` proposes its key for certain, and proposes none where $2 < 1."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original: '(e.kind === "call" && e.fn.kind === "qualified") || ',
					replacement: "",
					why: "A schema function's value taken for one: `SELECT app.ids($2)` proposes its key for certain, though the call does not state its declaration, which may return a set, none for an empty one."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original: " || operandsOf(e).some(yieldsSet)",
					replacement: "",
					why: "A set-returning call under a cast taken for one value: `SELECT generate_series(1, $2)::bigint` proposes its key for certain, and proposes none where $2 < 1."
				}
			]
		}
	)
