/**
 * A containment grizzle judges, its target a relation a write changes (laws/model/plan.ts targetChanges), holds under
 * concurrent writes: an adoption of a Child of a Parent, the source's gain, raced against a drop of that Parent, the
 * target's loss, in every interleaving of their statements and COMMITs, each call a direct transaction of a session of
 * its own begun READ COMMITTED as its served write is (race.ts writeBegin), its statements its one flight's, judged at
 * its COMMIT or before it, as SET CONSTRAINTS ALL IMMEDIATE, a step of its own where two judges interleave as two
 * COMMITs' deferred triggers do, never leaves a Child of no Parent. Parent sits in the unit P, and each call borrows P at
 * its Parent exclusively before its first statement: the drop as a write of P's rows, the adoption as a write of a group
 * of Child rows a served read reads at the Parent they reference, its place. Two calls at one Parent never run at once:
 * the later waits for the earlier's COMMIT, and its judge reads what the earlier left, so an adoption after a drop of
 * its Parent, or a drop after an adoption of a Child of it, is refused by the containment (23503).
 *
 * Oracle: specification, serializability (schedules/serial.ts runSerialRace): the calls a run placed, each run alone
 * on the same installation from the stored state in an order that respects real time, show each statement's answer
 * and leave every relation's rows as the run did.
 *
 * The kill drops the adoption's borrow of its Parent's unit: an adoption and a drop of its Parent run at once, each judge
 * blind to the other's uncommitted row, and both commit, a Child of no Parent.
 *
 * Features: an adoption beside a drop of its Parent, a call that waited for the other's borrow, a call refused by the
 * containment.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	adoptionRaces,
	adoptionTemplate,
	type AdoptionFeature,
	raceFeatures,
	runAdoption
} from "#test/pg/laws/judged-race.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** An adoption of a Child and a drop of its Parent, raced in every interleaving, run as a serial order of the two: no Child outlives its Parent. */
export const anAdoptionOfAChildAndADropOfItsParentRacedInEveryInterleavingRunAsASerialOrderOfTheTwoSoNoChildOutlivesItsParent =
	property.exhaust(finite(adoptionRaces), {
		box: "each call's member, an adoption or a drop, the second call's Parent, 1 or 2, and where the judges run, at COMMIT or before it, from Parents 1 and 2 stored with no Child",
		needs: { adoption: Substrate.fresh(adoptionTemplate) },
		situations: [
			"an adoption beside a drop of its Parent",
			"a call that waited for the other's borrow",
			"a call refused by the containment"
		] satisfies ReadonlyArray<Reached<AdoptionFeature>>,
		check:
			({ adoption }, c: Case<AdoptionFeature>) =>
			(race) =>
				Effect.gen(function* () {
					for (const f of raceFeatures(race)) {
						c.note(f)
					}
					const seat = yield* adoption
					yield* Effect.provideService(
						runAdoption(seat.value, race, (f) => c.note(f)),
						Substrate,
						seat.substrate
					)
				}),
		oracle: {
			kind: "specification",
			name: "serializability: the race's calls run alone in a real-time order answer and leave what the run did"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '\t\t\t\t\t\ttake(grouped.lock, "exclusive", site)',
				replacement: "\t\t\t\t\t\tvoid site",
				why: "A write of a group's rows borrows nothing at the referenced row's place: the adoption inserts its Child under no lock of its Parent's unit, so it and a drop of that Parent run at once, each judge blind to the other's uncommitted row, and both commit, a Child of no Parent, which no serial order of the two leaves."
			}
		]
	})
