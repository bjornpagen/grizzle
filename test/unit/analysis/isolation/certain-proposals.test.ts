/**
 * An insert proposes its key for certain (analysis/isolation/facts.ts proposesItsKey) only where it inserts the call's
 * values alone: joined with no read and no carrier, gated by no probe of its statement or of a query CTE it reads, each
 * field it sets bound to one value for the call or to none it states. Only such an insert's arbitration fixes the row
 * at its key for a later point read (seals.ts placementsOf, ReadSeal `arbitrated`): an insert of the rows a read finds,
 * held ones among them, of a carrier's, of an input's, or past a probe proposes none where those rows are none, and the
 * later read then meets whatever another call committed there (lane G-PUT, hole 5 HELD-ARBITER).
 *
 * The box: one member whose last statement inserts app.w's c_id: $1; $1 and $2 + 1 into c_a; $1 from app.r at c_id =
 * $1; $2 from a carrier statement 0 filled; $1 where no row of app.r is at $1; a query CTE's $1 where no row of app.r
 * is at $1; an input's rows: 7 cases, each extracted from its SQL (program/isolation/extract.ts memberFacts).
 *
 * Oracle: a model: the first two propose their key for certain, the call's values alone; each other one by the one
 * clause it fails, a read's rows, a carrier's, a probe of the statement's own body, one of a CTE's, a value per row.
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
import type { Expr, Insert, Select, With } from "#compiler/sql/ast.ts"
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
	lit,
	notExists,
	objectName,
	operandSelect,
	param,
	positionalValue,
	proved,
	select,
	table,
	target,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { carrierReading, carrierSetting } from "#compiler/sql/carriers.ts"
import { carrierName } from "#compiler/sql/naming.ts"
import { NAMES } from "#test/unit/program/isolation/extract.fixtures.ts"

/** What the last statement inserts into app.w, and whether it proposes its key for certain. */
type Source =
	| "the call's value"
	| "the call's values, one an expression"
	| "a read's row"
	| "a carrier's row"
	| "past NOT EXISTS"
	| "a CTE's row past NOT EXISTS"
	| "an input's rows"

const SOURCES = [
	"the call's value",
	"the call's values, one an expression",
	"a read's row",
	"a carrier's row",
	"past NOT EXISTS",
	"a CTE's row past NOT EXISTS",
	"an input's rows"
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

const insertOf = (columns: ReadonlyArray<string>, query: Select, w: With | undefined): Insert => ({
	kind: "insert",
	with: w,
	table: objectName("app", "w"),
	alias: undefined,
	onConflict: undefined,
	returning: [],
	columns,
	source: { kind: "query", query }
})

/** The insert of `source` into app.w. */
const insertingOf = (source: Source): Insert => {
	switch (source) {
		case "the call's value":
			return insertOf(
				["c_id"],
				select(proved("oneRow", core([targetAs(param(1, types.bigint), "c_id")], [], undefined))),
				undefined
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
				undefined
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
				undefined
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
				undefined
			)
		case "past NOT EXISTS":
			return insertOf(
				["c_id"],
				select(proved("oneRow", core([targetAs(param(1, types.bigint), "c_id")], [], noR))),
				undefined
			)
		case "a CTE's row past NOT EXISTS":
			return insertOf(
				["c_id"],
				select(
					proved("keyed", core([targetAs(col("q", "x"), "c_id")], [cteRefAs("q", "q")], undefined))
				),
				{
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
				undefined
			)
	}
}

/** What fills placeholder `n`: $2 an input's field where the insert reads the input's rows, else a parameter. */
const slotsOf =
	(source: Source) =>
	(_statement: number, n: number): SlotFill =>
		n === 2 && source === "an input's rows"
			? inputField(ParamId("rows"), { kind: "parameter" }, "x")
			: { kind: "param", name: `p${n}` }

/** Whether the model says `source`'s insert proposes its key for certain: the call's values alone. */
const certain = (source: Source): boolean =>
	source === "the call's value" || source === "the call's values, one an expression"

/** An insert proposes its key for certain only where it inserts the call's values alone. */
export const anInsertProposesItsKeyForCertainOnlyWhereItInsertsTheCallsValuesAlone =
	property.exhaust(
		finite((s) => s.draw(element(SOURCES))),
		{
			box: "one member whose last statement inserts app.w's c_id from $1, $1 and $2 + 1, $1 joined with app.r at $1, $2 through a carrier statement 0 filled, $1 past NOT EXISTS app.r at $1, a query CTE's $1 past it, or an input's rows",
			needs: {},
			situations: [
				"the call's value",
				"the call's values, one an expression",
				"a read's row",
				"a carrier's row",
				"past NOT EXISTS",
				"a CTE's row past NOT EXISTS",
				"an input's rows"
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
				name: "a model: the call's values alone propose their key for certain; a read's rows, a carrier's, a probe's gate in the body or a CTE, or a value per row may propose none"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/analysis/isolation/facts.ts",
					original: "\t\t!isNonEmpty(w.from) &&\n",
					replacement: "",
					why: "An insert joined with a read proposes its key for certain: a held row's group empty, it proposes none, and a later point read at the key sealed arbitrated meets another call's row (hole 5)."
				},
				{
					file: "packages/engine/src/analysis/isolation/facts.ts",
					original: "\t\t!isNonEmpty(w.carriers) &&\n",
					replacement: "",
					why: "An insert through a carrier proposes its key for certain: the carrier empty, it proposes none, and the later read meets another call's row."
				},
				{
					file: "packages/engine/src/analysis/isolation/facts.ts",
					original: "![...s.probes, ...s.ctes.flatMap((c) => c.probes)]",
					replacement: "![...s.ctes.flatMap((c) => c.probes)]",
					why: "A probe of the statement's own body gates nothing: an insert past NOT EXISTS proposes its key for certain, and where the row it probes stands it proposes none (NEGATION's claimStart, the publication case)."
				},
				{
					file: "packages/engine/src/analysis/isolation/facts.ts",
					original: "![...s.probes, ...s.ctes.flatMap((c) => c.probes)]",
					replacement: "![...s.probes]",
					why: "A probe a query CTE opens gates nothing: an insert of a CTE's row past NOT EXISTS proposes its key for certain, though the CTE yields none where the row it probes stands."
				},
				{
					file: "packages/engine/src/analysis/isolation/facts.ts",
					original: 'bindingRows(f.by.binding) === "one"',
					replacement: 'bindingRows(f.by.binding) !== "stored"',
					why: "A value per row taken as the call's one: an insert of an input's rows proposes its key for certain, and an empty input proposes none."
				},
				{
					file: "packages/engine/src/analysis/isolation/facts.ts",
					original: 'f.by.kind === "unbound" || ',
					replacement: "",
					why: "A field set to a value bound to nothing the statement states, an expression of the call's values, makes the insert uncertain: every insert of a computed column loses its arbitration's seal, and a later read at its key needs a borrow it never did."
				}
			]
		}
	)
