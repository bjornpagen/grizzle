/**
 * A judged query over rows provably none emits no statement (physical/ddl/rules.ts Compiled `none`): a definition that
 * joins a closed relation of no row derives nothing at every write, since no served write changes a closed relation's
 * rows, so neither a stored relation's upkeep nor a law's probe over it is emitted, a part left with no statement is no
 * call, and an upkeep or a probe left with no call is no block. edullm's QTI installation refused at its install stage on
 * qti-pie's rubric operands, whose founded upkeep joined RubricUseText over a roster of no rubric use: its one statement
 * lowered to the empty relation, read no delta, and its part's call was an internal invariant. metis's blueprint level
 * stopped generate the same way at a law over a view that joins a closed relation of no rule, its probe's block over
 * the view's base a call over no delta.
 *
 * Property: over the box, the installation compiles; it installs an upkeep of W exactly where W is stored and the
 * closed relation it joins holds a row, and, where W is a view under a law, a block of the law's exactly where that
 * relation holds a row.
 *
 * Oracle: the specification, a closed relation of no row joined is the empty relation, which no write changes.
 *
 * Inputs, exhaustive: the roster of one use or of none; W stored in a unit sealed at founding or not, so the upkeep is
 * the founded form or the delta form, or a view; no law, a containment of W a view's judge holds over its units or by
 * probes, or a check of W.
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
	| "a law's probe of rows provably none, no block"
	| "a law's probe of rows that may exist, a block"
	| "a view's law held over its units"
	| "a view's law held by probes"

/** A derived relation over a closed relation of no row installs no upkeep and no law's probe of it; over one of a row,
 * each. */
export const aDerivedRelationOverAClosedRelationOfNoRowInstallsNoUpkeepAndNoProbe =
	property.exhaust(shapeGen, {
		needs: {},
		situations: [
			"an upkeep of rows provably none, no block",
			"an upkeep of rows that may exist, a block",
			"upkept by its delta form",
			"upkept by its founded form",
			"a law's probe of rows provably none, no block",
			"a law's probe of rows that may exist, a block",
			"a view's law held over its units",
			"a view's law held by probes"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (shape) =>
			Effect.sync(() => {
				const installed = installationOf(shape)
				if (!installed.ok) {
					return assert.fail(`the installation is refused: ${installed.error.message}`)
				}
				const routines = routineNames(installed.value)
				if (shape.held === "view") {
					assert.equal(installed.value.checked.holding("W")?.kind, "live", "W read live")
					if (shape.law !== "none") {
						c.note(
							shape.law === "probed"
								? "a view's law held by probes"
								: "a view's law held over its units"
						)
						c.note(
							shape.used
								? "a law's probe of rows that may exist, a block"
								: "a law's probe of rows provably none, no block"
						)
						assert.equal(
							Arr.some(routines, Str.startsWith("__judge_w_")),
							shape.used,
							"a block of the law over W exactly where Use holds a row"
						)
					}
					return
				}
				c.note(shape.held === "founded" ? "upkept by its founded form" : "upkept by its delta form")
				assert.equal(installed.value.checked.holding("W")?.kind, "stored", "W stored")
				c.note(
					shape.used
						? "an upkeep of rows that may exist, a block"
						: "an upkeep of rows provably none, no block"
				)
				assert.equal(
					Arr.some(routines, Str.startsWith("__upkeep_w_")),
					shape.used,
					"an upkeep of W exactly where Use holds a row"
				)
			}),
		oracle: {
			kind: "specification",
			name: "a closed relation of no row joined is the empty relation, which no write changes"
		},
		box: "W, Item's rows at a lexical a closed relation of the roster's uses holds, the roster of one use or of none, W stored in a unit sealed at founding or not or a view, no law over W, a containment or a check",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					'\t\t\trows.kind === "none"\n\t\t\t\t? []\n\t\t\t\t: [inserting(headed(rows.statement, selections), headingOf(rows), units)]\n',
				replacement:
					"\t\t\t[inserting(headed(rows.statement, selections), headingOf(rows), units)]\n",
				why: "A founded upkeep's INSERT of rows provably none emitted, a statement it holds none of, where edullm's QTI installation met an internal invariant at qti-pie's rubric operands over a roster of no rubric use."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					'\t\t\t\t\tadditions:\n\t\t\t\t\t\tgained.kind === "none"\n\t\t\t\t\t\t\t? []\n\t\t\t\t\t\t\t: [inserting(gained.statement, headingOf(gained), "standing")]\n',
				replacement:
					'\t\t\t\t\tadditions: [inserting(gained.statement, headingOf(gained), "standing")]\n',
				why: "A delta form's gain of rows provably none emitted, a statement it holds none of."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					'\t\t\tif (delta === undefined || compiled.kind === "none" || guarded?.kind === "none") {\n',
				replacement: "\t\t\tif (delta === undefined) {\n",
				why: "A law's probe of rows provably none emitted as a judge block, a statement it holds none of, where metis's blueprint level stopped generate at a law over a view joining a closed relation of no rule."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: '\t\tif (lowered.kind === "none") {\n\t\t\treturn []\n\t\t}\n',
				replacement: "",
				why: "A law's violation over its units of rows provably none emitted as a judge block, a statement it holds none of."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: '\treturn needs.length === 0 ? { kind: "none" } : rows\n',
				replacement: "\treturn rows\n",
				why: "No judged query read as provably none: every upkeep and every probe over a closed relation of no row emits its statements, which read no delta, and their calls are an internal invariant."
			}
		]
	})
