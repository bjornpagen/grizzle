/**
 * A refusal by a CHECK a level above installs on a base table (runtime/write/witness.ts aboveJudgement), a CHECK by its
 * installed constraint's kind: the base's own CHECKs are judged on the rows the statement states, and the refusal's
 * witness is the one row of the table the statement writes, where it writes the stated rows alone.
 *
 * The box: a base level of one relation with its own CHECK, a level above stating a row check over it, a login over the
 * base alone, an insert of one row breaking the law above, alone or beside one holding it.
 *
 * Oracle: the specification, above-check.fixtures.ts runAboveCheck.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type AboveCheckFeature,
	aboveCaseGen,
	runAboveCheck
} from "#test/pg/laws/above-check.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A refusal by a CHECK above names the law above, the base's own CHECKs held, and the one row written as its witness. */
export const aRefusalByACheckAboveJudgesTheBasesOwnChecksAndWitnessesTheOneRowWritten =
	property.exhaust(finite(aboveCaseGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"refused by a row check above",
			"one row written, witnessed",
			"a row beside it, unwitnessed"
		] satisfies ReadonlyArray<Reached<AboveCheckFeature>>,
		check:
			({ substrate }, c: Case<AboveCheckFeature>) =>
			(above) =>
				runAboveCheck(above, c).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "the law above, the base's own CHECKs held, the one row written"
		},
		box: "a base of one relation with its own CHECK, a row check above, one or two rows inserted",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/runtime/write/witness.ts",
				original:
					'\t\t\trows === "every" && sole !== undefined && !isNonEmpty(others) ? sole.witness : unreported\n',
				replacement: "\t\t\tunreported\n",
				why: "The one row of the table a statement writes is dropped as the witness of a refusal by a CHECK above, though PostgreSQL could have refused no other."
			}
		]
	})
