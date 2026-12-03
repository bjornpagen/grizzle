/**
 * A stored relation's upkeep emits no statement over rows provably none (physical/ddl/rules.ts upkeepBlock, Compiled
 * `empty`): a definition that joins a closed relation of no row derives nothing at every write, since no served write
 * changes a closed relation's rows, so its INSERT is never emitted, a part left with no statement is no call, and an
 * upkeep left with no call is no block. edullm's QTI installation refused at its install stage on qti-pie's rubric
 * operands, whose founded upkeep joined RubricUseText over a roster of no rubric use: its one statement lowered to the
 * empty relation, read no delta, and its part's call was an internal invariant.
 *
 * Property: over the box, the installation compiles and stores W, and installs an upkeep of W exactly where the closed
 * relation it joins holds a row.
 *
 * Oracle: the specification, a closed relation of no row joined is the empty relation, which no write changes.
 *
 * Inputs, exhaustive: the roster of one use or of none; the storing unit sealed at founding or not, so the upkeep is the
 * founded form or the delta form.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { installationOf, routineNames, shapeGen } from "#test/unit/derived/empty-upkeep.fixtures.ts"

type Feature =
	| "an upkeep of rows provably none, no block"
	| "an upkeep of rows that may exist, a block"
	| "upkept by its delta form"
	| "upkept by its founded form"

/** A stored relation over a closed relation of no row installs no upkeep; over one of a row, its upkeep. */
export const aStoredRelationOverAClosedRelationOfNoRowInstallsNoUpkeep = property.exhaust(
	shapeGen,
	{
		needs: {},
		situations: [
			"an upkeep of rows provably none, no block",
			"an upkeep of rows that may exist, a block",
			"upkept by its delta form",
			"upkept by its founded form"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (shape) =>
			Effect.sync(() => {
				c.note(shape.sealed ? "upkept by its founded form" : "upkept by its delta form")
				const installed = installationOf(shape)
				if (!installed.ok) {
					return assert.fail(`the installation is refused: ${installed.error.message}`)
				}
				assert.equal(installed.value.checked.holdings.get("W")?.kind, "stored", "W stored")
				c.note(
					shape.used
						? "an upkeep of rows that may exist, a block"
						: "an upkeep of rows provably none, no block"
				)
				assert.equal(
					Arr.some(routineNames(installed.value), Str.startsWith("__upkeep_w_")),
					shape.used,
					"an upkeep of W exactly where Use holds a row"
				)
			}),
		oracle: {
			kind: "specification",
			name: "a closed relation of no row joined is the empty relation, which no write changes"
		},
		box: "W, Item's rows at a lexical a closed relation of the roster's uses holds, the roster of one use or of none, the storing unit sealed at founding or not",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					"\t\t\trows.empty ? [] : [inserting(headed(rows.statement, selections), headingOf(rows))]\n",
				replacement: "\t\t\t[inserting(headed(rows.statement, selections), headingOf(rows))]\n",
				why: "A founded upkeep's INSERT of rows provably none emitted: it reads no delta, and its part's call is the internal invariant edullm's QTI installation met at qti-pie's rubric operands over a roster of no rubric use."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					"\t\t\t\t\tstatements: gained.empty ? [] : [inserting(gained.statement, headingOf(gained))]\n",
				replacement: "\t\t\t\t\tstatements: [inserting(gained.statement, headingOf(gained))]\n",
				why: "A delta form's gain of rows provably none emitted: it reads no delta, and its part's call is an internal invariant."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: "\t\tempty: needsOf(program.query.dag.roots[0]).length === 0\n",
				replacement: "\t\tempty: false\n",
				why: "No judged query read as provably empty: every upkeep over a closed relation of no row emits its statements, which read no delta."
			}
		]
	}
)
