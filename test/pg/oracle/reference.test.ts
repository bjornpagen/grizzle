/**
 * The reference side of the oracle discriminates the structure of a program: the reference derives the delivered
 * statements from the IR, so a lowering that drops an attachment's part, delivers one under another name, or reports a
 * narrowed column type is a structural difference, never a reference built to match it. A fault the conservative
 * program of a generated case offers a target for is planted in it, or none, and the comparison must report exactly
 * the differences the plant makes, read off the program's statement labels (compare.ts labeledStatements) before and
 * after it, and none where it plants nothing. The cases are the generator's own with an attaching root, so most
 * programs offer an attachment to drop or rename; each case draws the fault it plants, and plants it where the program
 * offers it a target. A case whose turn aims at a situation is an attachment of a parent of one column, which offers
 * every fault a target, planting the fault the situation names (reference.fixtures.ts structureSpace).
 *
 * That the reference tells a wrong lowering's rows apart (the I1 mutant, a DISTINCT dropped from a projection that
 * keeps no key) is the mutant roster's kill search against it (mutants/invalid.test.ts); that the reference agrees with
 * PostgreSQL's capture of every hard spelling is the conservative gate's (conservative.test.ts), whose generated facts
 * store NaN, -0, display scales and supplementary-plane text.
 *
 * Every planted lowering is the left side, the reference the right; the order of the two is no part of the specification.
 *
 * Features: each fault planted where the program offers it, and an attachment of a parent of one column.
 */
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { assert, defined, unorderedEqual } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import {
	type Offered,
	oneColumnParent,
	planted,
	plantOf,
	type StructureFeature,
	structureSituations,
	structureSpace
} from "#test/pg/oracle/reference.fixtures.ts"
import {
	conservative,
	defaultRunOptions,
	type Lowering,
	reference,
	runOracle
} from "#test/support/oracle/runner.ts"
import { OracleSeat } from "#test/support/oracle/seat.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** The comparison reports exactly the structure a lowering drops, renames or narrows, planted in a generated case's program. */
export const structure = property.explore(structureSpace, {
	needs: { tx: Substrate.rolledBack(baseSubstrate) },
	situations: structureSituations satisfies ReadonlyArray<Reached<StructureFeature>>,
	/**
	 * Its budget:
	 *
	 * @limitKind derived
	 * @owner test/pg/oracle/reference.test.ts structure
	 * @unit cases: the rotating stream's runs, and the steered phase's most
	 * @scope one search of this property in one run, on any run seed: its floor, its steered phase and its rotating
	 *   stream
	 * @derivation runs 5, the rotating stream's exploration as it stood, which no claim reads; steered, one case per
	 *   situation: each steered case reaches the situation its turn aims at by construction (reference.fixtures.ts
	 *   structureSpace, an aim for every situation, over an attachment of a parent of one column, which offers each
	 *   fault a target), and the runner's turns aim a window's cases at distinct pending situations (the toolchain's
	 *   features.ts Turns), so none is pending after as many steered cases as there are situations, where it was 300 and
	 *   the kill's witness a steered case its draw fixed. The kill's witness is a situation's case: an attachment of a
	 *   parent of one column, whose parent's statement a delivered heading of one column read as the unit's no longer
	 *   delivers as itself
	 */
	budget: { floor: 2, steered: structureSituations.length },
	check:
		({ tx }, c: Case<StructureFeature>) =>
		(sketch) =>
			Effect.flatMap(tx, (held) =>
				Effect.provideService(
					Effect.gen(function* () {
						const seat = yield* OracleSeat
						const name = yield* seat.schema("oracle")
						const chosen: Array<Offered> = []
						const lowering: Lowering = {
							name: planted,
							lower: (input) =>
								Result.map(conservative.lower(input), (program) => {
									const plant = plantOf(program, sketch.fault, sketch.pick)
									chosen.push(plant)
									return plant[1].program
								})
						}
						const outcome = yield* runOracle(sketch.case, lowering, reference, {
							...defaultRunOptions,
							schema: { kind: "named", name }
						})
						const [feature, plant] = defined(chosen[0], "the planted lowering's plant")
						c.note(feature)
						if (oneColumnParent(sketch.case)) {
							c.note("an attachment of a parent of one column")
						}
						assert.equal(outcome.comparison.equal, plant.expected.length === 0)
						unorderedEqual(outcome.comparison.structural, plant.expected)
					}),
					OracleSeat,
					OracleSeat.rolledBack(held)
				)
			),
	oracle: {
		kind: "specification",
		name: "the structural differences a plant makes, read off the program's statement labels before and after it"
	},
	show: Formatter.format,
	kept: [
		{
			token: ReplayToken(
				"test/pg/oracle/reference.test.ts#structure:-:1.7.0.1.1.0.0.0.0.0.0.0.3.b.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"an attachment of R0 to itself, correlated on its float key, over the one fact -0, no fault planted (the census's run at 0ac7bde7, seed 0x936ec7b2, case 88): PostgreSQL delivers the attachment's parent key as the stored -0 and the reference as the merged +0, which the shell stitches as one key, so the comparison reads a parent key cell by its key text (compare.ts comparedCell)",
			since: "2026-12-01"
		}
	],
	kills: [
		{
			file: "test/support/oracle/compare.ts",
			original: "\tif (i >= s.parentKeyWidth) {",
			replacement: "\tif (i >= 0) {",
			why: "A parent key cell compared by its value, a float's -0 and 0 two: the kept case's attachment key, -0 in PostgreSQL's run and +0 in the reference's, reads as a difference where the shell stitches both as one key (lane VALUE-ID)."
		},
		{
			file: "packages/engine/src/runtime/lower/tree.ts",
			original: "\theading.length === 0 ? unitHeading : heading",
			replacement: "\theading.length === 1 ? unitHeading : heading",
			why: "Operator mutant (bound) at packages/engine/src/runtime/lower/tree.ts:37 in deliveredHeading: `0` becomes `1`; the property fails (lane CATCH, grizzle 0baff5d6)."
		}
	]
})
