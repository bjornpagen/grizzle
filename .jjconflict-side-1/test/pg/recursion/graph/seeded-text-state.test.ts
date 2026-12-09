import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	caseOfSketch,
	type SeededFeature,
	sketchGen
} from "#test/pg/recursion/graph/seeded-text-state.fixtures.ts"
import { optimizedLoweringWith } from "#test/pg/recursion/graph/support.ts"
import { conservative, printOutcome, runLabelledOracle } from "#test/support/oracle/runner.ts"
import { OracleSeat } from "#test/support/oracle/seat.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A seeded recursive attachment whose state's text its seed defines by a literal or a parameter and its step by a stored column agrees with the conservative lowering. */
export const aSeededRecursiveAttachmentWhoseStatesTextItsSeedDefinesByALiteralOrAParameterAndItsStepByAStoredColumnAgreesWithTheConservativeLowering =
	property.explore(sketchGen, {
		needs: { tx: Substrate.rolledBack(baseSubstrate) },
		situations: [
			"seeded from a literal, with rows",
			"seeded from a parameter, with rows"
		] satisfies ReadonlyArray<Reached<SeededFeature>>,
		check:
			({ tx }, c: Case<SeededFeature>) =>
			(k) =>
				Effect.flatMap(tx, (held) =>
					Effect.provideService(
						Effect.gen(function* () {
							const labelled = caseOfSketch(k)
							const seeded: Array<boolean> = []
							const optimized = optimizedLoweringWith((features) => {
								seeded.push(Arr.contains(features, "seeded attachment"))
							}, "snapshot")
							const outcome = yield* runLabelledOracle(labelled, optimized, conservative)
							assert.equal(outcome.comparison.equal, true, printOutcome(outcome))
							assert.ok(
								Arr.every(seeded, (s) => s),
								"the attachment is seeded from its parents' keys"
							)
							c.note(
								k.edges.length > 0
									? `seeded from a ${k.seed}, with rows`
									: `seeded from a ${k.seed}, none`
							)
						}),
						OracleSeat,
						OracleSeat.rolledBack(held)
					)
				),
		oracle: {
			kind: "second-implementation",
			name: "the conservative lowering over the same facts, raw text sets with no repeated row"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/recursion/graph/seeded-text-state.test.ts#aSeededRecursiveAttachmentWhoseStatesTextItsSeedDefinesByALiteralOrAParameterAndItsStepByAStoredColumnAgreesWithTheConservativeLowering:3.1:0.0.0"
				),
				reason:
					"one vertex and no edge, the seed's text a literal: the seeded attachment cast its state without its column's collation, so its recursion's text column was of the default collation in the seed and pg_c_utf8 in the step, PostgreSQL's 42P21, where the pipelined statement's recursion agreed",
				since: "2026-12-08"
			}
		],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/recursion/terms.ts",
				original:
					"\trec.heading.map((c) => target(castTo(columnIn(map, c.name), cx.baseTypeRef(c.type))))",
				replacement:
					"\trec.heading.map((c) => target(cast(columnIn(map, c.name), cx.baseTypeRef(c.type))))",
				why: "A term's state is cast without its column's collation, so a seed's literal or parameter text stays of the default collation where the step's stored text is pg_c_utf8, PostgreSQL's 42P21."
			}
		]
	})
