/**
 * A carrier's fill is a sink of its statement and a carrier's read a source of a later one (program/isolation/
 * extract.ts filledCarriers, readCarrier, analysis/isolation/facts.ts Joined): the fill aggregates the rows of the core
 * it stands in into the carrier's arrays, so the reads beneath that core feed the fill positively, counted by nothing
 * (FillFact `from`); and a later write whose rows come through the carrier read positively names it (WriteFact
 * `carriers`), none where it reads the carrier beneath a NOT EXISTS. Before, a fill's array_agg counted every read
 * beneath it, and a carrier's rows joined a write to nothing, so metis's admitStudent, whose EmailHolder and PersonEmail
 * puts read only the carrier its first statement filled from the admitting service account, faulted `gate unowned`
 * (lane GATE-PUT).
 *
 * The box: statement 0 fills a carrier with r.c_a of app.r at c_id = $1; statement 1 inserts into app.w the carrier's
 * rows, or $2 where the carrier holds no row equal to it: 2 cases.
 *
 * Oracle: a model: statement 0's fill is fed by its one read, read positively, and statement 1's insert comes through
 * the carrier where it reads its rows, through nothing where it reads them beneath NOT EXISTS.
 */

import { assert } from "@bjornpagen/testing/assert"
import { boolean, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import type { Insert } from "#compiler/sql/ast.ts"
import {
	call,
	cast,
	col,
	core,
	derived,
	eq,
	rowsArray,
	lit,
	notExists,
	objectName,
	operandSelect,
	param,
	proved,
	select,
	table,
	target,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { carrierReading, carrierSetting } from "#compiler/sql/carriers.ts"
import { carrierName } from "#compiler/sql/naming.ts"
import { writtenSublink } from "#compiler/sql/written.ts"
import { NAMES } from "#test/unit/program/isolation/extract.fixtures.ts"

const CARRIER = carrierName(0)

const COLUMNS = [
	{ name: "c1", type: types.bigint, collation: "default", generated: { kind: "plain" } }
] as const

/** Statement 0: the carrier filled with app.r's c_a at c_id = $1. */
const filling = select(
	proved(
		"oneRow",
		core(
			[
				target(
					call("set_config", [
						lit.text(carrierSetting(CARRIER, "c1"), types.text),
						cast(
							rowsArray(cast(col("s", "c"), types.bigint), types.codes, { kind: "unordered" }),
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
							[eq(col("r", "c_id"), param(1, types.integer))]
						)
					),
					"s",
					false
				)
			],
			[]
		)
	)
)

/** Statement 1: app.w's c_id inserted from the carrier's rows, or $2 where no row of the carrier equals it. */
const inserting = (through: boolean): Insert => ({
	kind: "insert",
	with: { kind: "none" },
	table: objectName("app", "w"),
	alias: { kind: "table" },
	onConflict: { kind: "none" },
	returning: [],
	columns: ["c_id"],
	source: {
		kind: "query",
		query: through
			? select(
					proved(
						"keyed",
						core([targetAs(col("k", "c1"), "c_id")], [carrierReading(CARRIER, COLUMNS, "k")], [])
					)
				)
			: select(
					proved(
						"oneRow",
						core(
							[targetAs(param(2, types.bigint), "c_id")],
							[],
							[
								notExists(writtenSublink, () =>
									operandSelect(
										core(
											[targetAs(lit.int(1, types.integer), "one")],
											[carrierReading(CARRIER, COLUMNS, "k")],
											[eq(col("k", "c1"), param(2, types.bigint))]
										)
									)
								)
							]
						)
					)
				)
	}
})

export const aCarriersFillIsFedByItsCoresReadsAndALaterWriteComesThroughTheCarrierItReads =
	property.exhaust(finite(boolean), {
		box: "statement 0 fills a carrier with r.c_a at r.c_id = $1; statement 1 inserts app.w from its rows | where none equals $2",
		needs: {},
		situations: [],
		check: () => (through: boolean) =>
			Effect.sync(() => {
				const facts = memberFacts("member", [filling, inserting(through)], NAMES, (_s, n) => ({
					kind: "param",
					name: `p${n}`
				}))
				const [fill, insert] = facts.statements
				assert.deepEqual(
					fill.fills,
					[{ carrier: CARRIER, joined: [[{ kind: "read", at: { cte: "statement", read: 0 } }]] }],
					"statement 0's fill"
				)
				assert.deepEqual(
					Arr.map(fill.reads, (r) => r.mode),
					["positive"],
					"the mode of statement 0's read"
				)
				assert.deepEqual(
					Arr.map(insert?.writes ?? [], (w) => w.joined),
					[through ? [[{ kind: "carrier", carrier: CARRIER }]] : []],
					`${through ? "from the carrier's rows" : "beneath NOT EXISTS"}: the carriers statement 1's insert comes through`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "a model: the fill fed by its one read, positive; the insert through the carrier where it reads its rows, through none beneath NOT EXISTS"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\t\t\tat: here.at,\n\t\t\t\tfeeds: this.#feeds()\n",
				replacement: "\t\t\t\tat: here.at,\n\t\t\t\tfeeds: []\n",
				why: "A carrier's read feeds no write: a write whose rows come only through a carrier comes through nothing, and metis's admitStudent's puts after the gate's fact are refused as unowned (lane GATE-PUT)."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\t\t\t...parts.values.filter((v) => carrierFill(v) === undefined && !(output && countsItsRows(v)))\n",
				replacement: "\t\t\t\t...parts.values.filter((v) => !(output && countsItsRows(v)))\n",
				why: "A fill's array_agg counts the rows beneath it: the admitting service account read by admitStudent's first statement is counted, an absence outside every unit, and the fill is joined with nothing."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\tif (!isNonEmpty(fills)) {\n\t\t\treturn this.#coreOf(parts, c, pushed)\n\t\t}\n",
				replacement:
					"\t\tif (fills.length >= 0) {\n\t\t\treturn this.#coreOf(parts, c, pushed)\n\t\t}\n",
				why: "A fill no sink: the reads beneath it feed nothing, so a carrier filled from the gate's fact holds rows joined with no fact, never the call's own."
			}
		]
	})
