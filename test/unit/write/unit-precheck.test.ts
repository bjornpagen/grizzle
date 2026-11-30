/**
 * A claims-checked unit delete fed by a query reads the one evaluation of its source its precheck reads
 * (write/schedule/plan.ts familyStepsOf): the precheck fills a carrier with the query's rows, and the delete reads the
 * carrier in the query's place, whatever form of the write's DAG the statements lower, since every step planned of a
 * stratum names the nodes of that one DAG (write/frontend/compile.ts stratumIn). A delete that read its query again
 * would delete rows its precheck never held to the claims, whatever a concurrent write committed between the two.
 *
 * - **Property:** a coach's delete of sessions as units, from a class's enrolments, compiles to a precheck that fills a
 *   carrier, and its unit delete reads that carrier.
 * - **Oracle:** the specification, the one evaluation a precheck and its delete share.
 * - **Box, exhausted:** the source, a class alone, or a class's coach equal to a parameter, which the write's DAG
 *   restates with the parameter read where the coach's column was.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { descOf } from "#test/support/unit/write/changeset/fixtures.ts"
import {
	closing,
	coach,
	type ClosingSource,
	sourceGen
} from "#test/unit/write/unit-precheck.fixtures.ts"

/** What the coach's writes compile against: its world. */
const world = Object.freeze(
	(() => {
		const artifacts = succeeded(testArtifacts(coach, testCompile))
		const role = artifacts.world
		if (role.kind !== "role") {
			return assert.fail("the coach's artifacts hold its world")
		}
		return { checked: role.checked, options: writeOver(artifacts) }
	})()
)

/** A claims-checked unit delete fed by a query reads the carrier its precheck fills, in every form of the write's DAG. */
export const aClaimsCheckedUnitDeleteFedByAQueryReadsTheOneEvaluationItsPrecheckFills =
	property.exhaust(finite(sourceGen), {
		needs: {},
		situations: ["a class", "a class's coach"],
		check: (_, c: Case<ClosingSource>) => (source: ClosingSource) =>
			Effect.sync(() => {
				const program = succeeded(
					compileWrite(world.checked, descOf(closing(source)), world.options)
				)
				const fills = Arr.filter(program.plan.steps, (step) => step.kind === "fillMember")
				assert.equal(fills.length, 1, `${source}: the precheck fills one carrier`)
				const units = Arr.flatMap(program.placements, (placement) =>
					placement.node.kind === "unit" ? placement.node.units : []
				)
				assert.equal(units.length, 1, `${source}: one unit delete`)
				assert.deepEqual(
					Arr.map(units, (u) => u.source.kind),
					["carrier"],
					`${source}: the unit delete reads its precheck's carrier`
				)
				c.note(source)
			}),
		oracle: { kind: "specification", name: "a precheck and its unit delete read one evaluation" },
		box: "a coach's delete of sessions as units from a class's enrolments, alone or with its coach equal to a parameter",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/put/choose.ts",
				original:
					"\t\tstrata: Object.freeze(chosen.strata.map((stratum) => stratumIn(stratum, at))),\n",
				replacement:
					"\t\tstrata: Object.freeze(chosen.strata.map((stratum) => ({ ...stratumIn(stratum, at), checks: stratum.checks, family: stratum.family }))),\n",
				why: "The chosen targets restate a stratum's actions and refused additions alone, so the plan's prechecks fill carriers from nodes of the DAG the write was drafted over, which no unit delete of the restated DAG names, and the delete reads its query again."
			},
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original: "\t\tchecks: Object.freeze(stratum.checks.map((c) => memberCheckIn(c, at))),\n",
				replacement: "\t\tchecks: stratum.checks,\n",
				why: "A stratum's prechecks keep the nodes of the DAG the write was drafted over, so a precheck of a restated write fills its carrier from a node no unit delete of the restated DAG names, and the delete reads its query again."
			},
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original: "\t\tfamily: Object.freeze(stratum.family.map((f) => familyAtIn(f, at)))\n",
				replacement: "\t\tfamily: stratum.family\n",
				why: "A stratum's unit deletes keep the nodes of the DAG the write was drafted over, which no carrier a restated precheck fills is recorded at, so the delete reads its query again."
			}
		]
	})
