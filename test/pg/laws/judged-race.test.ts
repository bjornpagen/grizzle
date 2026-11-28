/**
 * A containment grizzle judges, its target a relation a write changes (laws/model/plan.ts targetChanges), holds under
 * concurrent writes: an adoption of a Child of a Parent, the source's gain, raced against a drop of that Parent, the
 * target's loss, in every interleaving of their statements and COMMITs, each call a direct transaction of a session of
 * its own begun at the level generate certifies its role at (race.ts writeBegin), never leaves a Child of no Parent.
 * Each role writes a relation the other's judged law reads, so generate certifies both SERIALIZABLE (analysis/isolation
 * certify.ts lawReasons): each probe's read of the other side is a read of the transaction's one snapshot, which
 * PostgreSQL's serializable snapshot isolation keeps under a predicate lock, so of two calls that each read what the
 * other writes, one is refused with 40001 where no serial order explains both.
 *
 * Oracle: specification, serializability (schedules/serial.ts runSerialRace): the calls a run placed, each run alone
 * on the same installation from the stored state in an order that respects real time, show each statement's answer
 * and leave every relation's rows as the run did; a call refused with 40001 overlapped the other.
 *
 * The kill certifies the judged law's writers READ COMMITTED by mistake, where each probe reads at its own statement's
 * snapshot under no lock: an adoption and a drop of its Parent at once both commit, a Child of no Parent.
 *
 * Features: an adoption beside a drop of its Parent, a call refused by a serialization failure, a call refused by the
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
		box: "each call's member, an adoption or a drop, and the second call's Parent, 1 or 2, from Parents 1 and 2 stored with no Child",
		needs: { adoption: Substrate.fresh(adoptionTemplate) },
		situations: [
			"an adoption beside a drop of its Parent",
			"a call refused by a serialization failure",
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
				file: "packages/engine/src/analysis/isolation/certify.ts",
				original:
					"\t(at.relations.get(relation)?.triggerLaws ?? []).flatMap((law) => {\n\t\tconst ws = law.witnesses.filter((w) => breaksAt(made, w, relation))",
				replacement:
					"\t([] as ReadonlyArray<TriggerLaw>).flatMap((law) => {\n\t\tconst ws = law.witnesses.filter((w) => breaksAt(made, w, relation))",
				why: "Certification reads no judged law's probes: the adder's probe of the Parent it adopts under, and the keeper's of the Children of the Parent it drops, are no reads of rows another call writes, so the adder is certified READ COMMITTED and its probe reads at its own statement's snapshot under no predicate lock: an adoption and a drop of its Parent at once both commit, a Child of no Parent, which no serial order of the two leaves."
			}
		]
	})
