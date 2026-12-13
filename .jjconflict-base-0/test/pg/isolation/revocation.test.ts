/**
 * A write held to its role's claims by a precheck holds under a concurrent revocation of the grant its claims read: a
 * coach's note of a child, the child read from no member, so the write's precheck reads the coach's grant of the
 * child, raced against a staff call that revokes that grant, inserts the tag the note names, or does both in one call,
 * in every interleaving of their statements and COMMITs, each call a direct transaction of a session of its own begun
 * READ COMMITTED as its served write is (race.ts writeBegin), the coach's claims set as its Db's prologue sets them,
 * its statements its one flight's. The grant sits in the unit Coaching of its coach, the note in the unit Learner of
 * its child, and the tag in no unit, an insert-only relation the note's containment reads by a foreign key. The note's
 * precheck decides whether its insert runs, so the call borrows Coaching shared at its session's coach, where the
 * revocation borrows it exclusively: a revocation that commits after the precheck read the grant commits after the
 * note does, and a note whose foreign key check sees the revocation's tag ran after the revocation, refused outside
 * its world.
 *
 * Oracle: specification, serializability (schedules/serial.ts runSerialRace): the calls a run placed, each run alone
 * on the same installation from the stored state in an order that respects real time, show each statement's answer
 * and leave every relation's rows as the run did.
 *
 * Features: a note beside a revocation of its grant and an insert of its tag in one call, a call that waited for the
 * other's borrow, a note refused outside its world, a note refused by its tag's containment.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	raceFeatures,
	type RevocationFeature,
	revocationRaces,
	revocationTemplate,
	runRevocation
} from "#test/pg/isolation/revocation.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A coach's note held to its claims and a staff call revoking its grant, raced in every interleaving, run as a serial order of the two: no note is written under a grant revoked before it. */
export const aNoteHeldToItsClaimsAndARevocationOfItsGrantRacedInEveryInterleavingRunAsASerialOrderOfTheTwo =
	property.exhaust(finite(revocationRaces), {
		box: "the staff's member, a revocation of kim's grant of ada, an insert of the note's tag, or both in one call, and whether the tag is stored before the calls, from the grant stored",
		needs: { revocation: Substrate.fresh(revocationTemplate) },
		situations: [
			"a note beside a revocation of its grant and an insert of its tag in one call",
			"a call that waited for the other's borrow",
			"a note refused outside its world",
			"a note refused by its tag's containment"
		] satisfies ReadonlyArray<Reached<RevocationFeature>>,
		check:
			({ revocation }, c: Case<RevocationFeature>) =>
			(race) =>
				Effect.gen(function* () {
					for (const f of raceFeatures(race)) {
						c.note(f)
					}
					const seat = yield* revocation
					yield* Effect.provideService(
						runRevocation(seat.value, race, (f) => c.note(f)),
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
				original: "\tconst placed = read.placed.filter((p) => p.statement <= decided)\n",
				replacement:
					"\tconst placed = read.placed.filter((p) => { const s = member.statements[p.statement]; return s !== undefined && makesRows(s) })\n",
				why: "A precheck's reads unborrowed, as an observation's: the note's precheck reads the coach's grant and writes nothing, so the call borrows no Coaching, and a revocation committing between the precheck and the insert leaves a note no serial order writes."
			}
		]
	})
