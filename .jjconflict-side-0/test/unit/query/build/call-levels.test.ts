/**
 * A call of rows is over the highest of the levels its rows arguments are written over, comparing levels by their
 * content: rows arguments built each by a query(S) call of its own over one S are written over one level, however many
 * times the schema was read (schema/level.ts highestLevel, query/build/state.ts callSourceValue).
 *
 * Each case draws Fn.rows or Fn.row and its rows arguments, one to 27, each over Base, Upper or Aside
 * (Upper and Aside extend Base; neither is a level of the other) and each a query or a bound query, built by its own
 * query(S) call. Where one drawn level holds every other the call is admitted, and a rule matches it exactly where that
 * level is one of the rule's levels, each such rule compiling, and a rule over any other level is refused ForeignLevel,
 * so the call is over that one level. Where both Upper and Aside are drawn the call is refused, MalformedDescription, and
 * so is Fn.row of a function whose one row holds no rows, no field of it a source, at the same arguments, which builds
 * wherever a level holds every other.
 *
 * Oracles: the levels of the three schemas, stated by hand (call-levels.fixtures.ts levelsOf), a specification.
 *
 * Features: each call kind at one rows argument, at several over one level, at several over levels one of which holds
 * every other, and at several over levels none of which does.
 */

import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { succeeded, throwsRefused } from "#test/support/assert.ts"
import { compileTemplate, testCompile } from "#test/support/compile.ts"
import {
	type CallFeature,
	callSituations,
	callSpace,
	holds,
	levelNames,
	levelsFor,
	modelTop,
	shapeOf
} from "#test/unit/query/build/call-levels.fixtures.ts"

/**
 * A call of rows whose rows arguments are each built by a query(S) call of its own is over the highest of their levels,
 * matched in exactly the rules over a level that holds it, and refused where no level holds every other.
 *
 * @limitKind derived
 * @owner test/unit/query/build/call-levels.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 50, a quarter of 200, its suite's count, whose every case builds its three schemas and a query(S)
 *   for each of up to 27 rows arguments; steered, one case per situation: each steered case reaches the situation its
 *   turn aims at by construction (call-levels.fixtures.ts callSpace, a call of the kind whose arguments' levels make
 *   the shape), and the runner's turns aim a window's cases at distinct pending situations (the toolchain's features.ts
 *   Turns), so no situation is pending after as many steered cases as there are situations
 */
export const aCallOfRowsIsOverTheHighestOfItsRowsArgumentsLevelsComparedByContentHoweverManyQueryCallsBuiltThem =
	property.explore(callSpace, {
		needs: {},
		budget: { floor: 50, steered: callSituations.length },
		situations: callSituations,
		check: (_, c: Case<CallFeature>) => (call) =>
			Effect.sync(() => {
				c.note(`${call.kind}:${shapeOf(call.args)}`)
				const { source, fieldless, matching, levels } = levelsFor(call.args.length)
				const top = modelTop(call.args)
				if (top === undefined) {
					throwsRefused(
						() => source(call),
						"MalformedDescription",
						"rows arguments over Upper and Aside, neither a level of the other"
					)
					throwsRefused(
						() => fieldless(call),
						"MalformedDescription",
						"Fn.row of a row holding no rows, its rows arguments over Upper and Aside"
					)
					return
				}
				fieldless(call)
				const rows = source(call)
				for (const over of levelNames) {
					if (holds(over, top)) {
						succeeded(
							compileTemplate(matching(over, rows), levels[over], testCompile),
							`a rule over ${over} matches a call over ${top} and compiles`
						)
					} else {
						throwsRefused(
							() => matching(over, rows),
							"ForeignLevel",
							`a rule over ${over} matches no call over ${top}`
						)
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "the levels of Base, Upper and Aside, stated by hand (levelsOf)"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/query/build/call.ts",
				original: "\tcallScopeOf(rows, label)\n\treturn { rows, described }\n",
				replacement: "\treturn { rows, described }\n",
				why: "Fn.row is refused rows arguments over levels with no highest only where it builds a field that holds rows, so Fn.row of a row holding none over Upper and Aside builds where the types refuse it."
			},
			{
				file: "packages/engine/src/query/build/state.ts",
				original: "\tconst over = highestLevel(levels)",
				replacement: "\tconst over = new Set(levels).size === 1 ? levels[0] : undefined",
				why: "Rows arguments' levels are told apart by the object each query(S) call read, so two queries built over one schema count two levels and the call is refused MalformedDescription, the bug edullm's 27 rows arguments met."
			},
			{
				file: "packages/engine/src/schema/level.ts",
				original: "\tlevels.find((top) => levels.every((level) => isLevelOver(level, top)))",
				replacement:
					"\tlevels.find((top) => levels.every((level) => level === top || level !== top))",
				why: "A call over Upper and Aside is admitted over the first level it names, none held to it, so the incomparable case builds where it is refused."
			}
		]
	})
