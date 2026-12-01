/**
 * A carrier's rows bring a later statement of the member the stored row's field its fill carries (program/isolation/
 * extract.ts settingBinding, Statement `carried`, analysis/isolation/facts.ts ReadBinding `earlier`): a read of the
 * later statement equal to the carrier's column is bound to the field of the row the earlier statement's read finds,
 * so a key the borrow rules prove of that read holds there; a column the fill computes over the field carries nothing.
 * Before, a carrier carried only a value the call holds, and metis's student acts, whose sitting's child is the person
 * of the ClerkAccount the session holds, carried into every later stratum through a bound relation parameter's carrier,
 * faulted `key` at Learner in each (metis G2, lane GREEN5).
 *
 * The box: statement 0 fills a carrier with r.c_a, or r.c_a + 1, of app.r at c_id = $1; statement 1 reads app.w at
 * w.c_a = the carrier's column: 2 cases.
 *
 * Oracle: a model: W's a is bound to statement 0's read 0's a where the fill carries the column, and to the carrier's
 * own rows where it computes over it.
 */

import { assert } from "@bjornpagen/testing/assert"
import { boolean, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import {
	binary,
	call,
	cast,
	col,
	core,
	derived,
	eq,
	firstNonNull,
	lit,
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
import { NAMES } from "#test/unit/program/isolation/extract.fixtures.ts"

const CARRIER = carrierName(0)

const BIGINT_ARRAY = types.codes

/** Statement 0: the carrier filled with app.r's c_a, or c_a + 1, at c_id = $1. */
const filling = (column: boolean) =>
	select(
		proved(
			"oneRow",
			core(
				[
					target(
						call("set_config", [
							lit.text(carrierSetting(CARRIER, "c"), types.text),
							cast(
								firstNonNull([
									call("array_agg", [cast(col("s", "c"), types.bigint)]),
									cast(lit.text("{}", types.text), BIGINT_ARRAY)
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
								[
									targetAs(
										column
											? col("r", "c_a")
											: binary("+", col("r", "c_a"), lit.int(1, types.integer)),
										"c"
									)
								],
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

/** Statement 1: app.w read at c_a = the carrier's column. */
const reading = select(
	proved(
		"keyed",
		core(
			[targetAs(lit.int(1, types.integer), "one")],
			[
				carrierReading(
					CARRIER,
					[{ name: "c", type: types.bigint, collation: undefined, generated: undefined }],
					"k"
				),
				table("app", "w", "w")
			],
			eq(col("w", "c_a"), col("k", "c"))
		)
	)
)

export const aCarriersRowsBringALaterStatementTheStoredFieldItsFillCarries = property.exhaust(
	finite(boolean),
	{
		box: "statement 0 fills a carrier with r.c_a | r.c_a + 1 at r.c_id = $1; statement 1 reads app.w at c_a = its column",
		needs: {},
		situations: [],
		check: () => (column: boolean) =>
			Effect.sync(() => {
				const facts = memberFacts("member", [filling(column), reading], NAMES, (_s, n) => ({
					kind: "param",
					name: `p${n}`
				}))
				const [w] = facts.statements[1]?.reads ?? []
				assert.deepEqual(
					w?.group?.bound,
					column
						? [
								{
									field: "a",
									by: { kind: "earlier", statement: 0, at: [{ uses: [], read: 0, field: "a" }] }
								}
							]
						: [{ field: "a", by: { kind: "own", alias: "k", column: "c", rows: "many" } }],
					`${column ? "r.c_a" : "r.c_a + 1"}: W's a in statement 1`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "a model: W's a is statement 0's read 0's a where the carrier carries the column, else the carrier's rows"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: '\t\tcase "column":\n\t\tcase "earlier":\n\t\t\treturn by\n',
				replacement:
					'\t\tcase "earlier":\n\t\t\treturn by\n\t\tcase "column":\n\t\t\treturn undefined\n',
				why: "A carrier carries no stored row's field, as before GREEN5: statement 1's W binds a to the carrier's own rows alone; the property fails."
			}
		]
	}
)
