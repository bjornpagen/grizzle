/**
 * A refusal by a CHECK a level above installs on a base table (runtime/write/witness.ts aboveJudgement): its kind is the
 * installed constraint's, a CHECK whatever law it states, so a containment into a closed relation above, which the
 * level above may state over a base relation (schema/own.ts #keyOf holds a closed relation's key), is judged as a row
 * check above is; the base's own CHECKs are judged on the rows the statement states, and the refusal's witness is the
 * one row of the table the statement writes, where it writes the stated rows alone. A row holding every law is written.
 *
 * The box: a base level of one relation with its own CHECK, a level above stating a row check or a containment into a
 * closed relation over it, a login over the base alone, an insert of one row breaking the law above, alone or beside one
 * holding it, or the holding one alone.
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
import { bounded } from "#test/support/deadline.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A refusal by a CHECK above names the law above, the base's own CHECKs held, and the one row written as its witness. */
export const aRefusalByACheckAboveJudgesTheBasesOwnChecksAndWitnessesTheOneRowWritten =
	property.exhaust(finite(aboveCaseGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"refused by a row check above",
			"refused by a containment above into a closed relation",
			"one row written, witnessed",
			"a row beside it, unwitnessed",
			"a holding row accepted"
		] satisfies ReadonlyArray<Reached<AboveCheckFeature>>,
		check:
			({ substrate }, c: Case<AboveCheckFeature>) =>
			(above) =>
				runAboveCheck(above, c).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					),
					bounded
				),
		oracle: {
			kind: "specification",
			name: "the law above, the base's own CHECKs held, the one row written"
		},
		box: "a base of one relation with its own CHECK, a row check or a closed containment above, one or two rows inserted, or one holding row",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/witness/keylaw.ts",
				original:
					'\t\treturn tableConstraintOf(above.constraints, table, constraint)?.kind === "check"\n',
				replacement: '\t\treturn found.laws[0].described.law.kind === "check"\n',
				why: "A CHECK above is read from its law's kind, not its constraint's: a containment into a closed relation above, a CHECK on the base's table, is refused `above` with nothing said of the base's own CHECKs."
			},
			{
				file: "packages/engine/src/schema/own.ts",
				original: '\t\t\tcase "closedRelation":\n\t\t\t\treturn held(desc.key)\n',
				replacement: '\t\t\tcase "closedRelation":\n\t\t\t\treturn false\n',
				why: "A closed relation's key is no key a containment from a lower relation lands on, so the level above's containment into Room is refused at compile (LevelRefused terms)."
			},
			{
				file: "packages/engine/src/runtime/write/witness.ts",
				original:
					'\t\t\trows === "every" && sole !== undefined && !isNonEmpty(others) ? sole.witness : unreported\n',
				replacement: "\t\t\tunreported\n",
				why: "The one row of the table a statement writes is dropped as the witness of a refusal by a CHECK above, though PostgreSQL could have refused no other."
			}
		]
	})
