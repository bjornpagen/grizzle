/**
 * A law over a sealed unit's base fact holds under its founding raced against a writer of a relation contained in that
 * unit at the founded key, in every interleaving of their statements and COMMITs (deb6e952, analysis/isolation/borrows.ts
 * foundingBars): qti-pie's ledger catRecord, which writes CatSectionRequest, contained in DeliveredTest under the sealed
 * Package, and borrows Package shared at its package, raced against the publisher's founding of that package. The shape
 * (founding.fixtures.ts foundingShape): sealed P(p) holds Test and Member, which the publisher's founding inserts, and
 * Shipped, stored there at the founding's COMMIT; the learner's sitting inserts Session, contained at p in Shipped, a
 * containment checked at COMMIT, and puts an Answer past the member's bound, which the law In_time over Timed (Session,
 * Answer and Member joined) refuses. The founding needs no borrow of In_time, by the founding proof: every served
 * writer of Session borrows P shared at its package (the upkept arm, borrows.ts takeUpkept), so the founding, which
 * borrows P exclusively there, and the sitting are serial.
 *
 * The race (founding.fixtures.ts runFounding): each call a direct transaction of a session of its own, begun READ
 * COMMITTED as its served write is, sending its served write's one flight, and every interleaving of their steps. The one
 * window the borrow closes is inside the sitting's COMMIT: its judge probes In_time, reading Member, then Session's
 * containment, reading Shipped, each at a snapshot of its own (physical/ddl/rules.ts, rules in trigger-name order,
 * Answered's before Session's). The box: `commit`, the two calls alone, each judged at its COMMIT; and `window`, the
 * founding judged at the end of its statements (SET CONSTRAINTS ALL IMMEDIATE), so its upkeep writes Shipped before its
 * COMMIT, beside the owner's session locking Shipped ACCESS EXCLUSIVE and rolling back, whose lock, queued behind the
 * founding's, holds the sitting's containment probe until the founding has committed. In the schedule the founding's
 * steps, the sitting's statements, the owner's lock, the sitting's COMMIT, the founding's COMMIT, the owner's rollback,
 * the founding's COMMIT stands between the sitting's two probes: without the borrow both commit.
 *
 * Oracle: specification, serializability (schedules/serial.ts runSerialRace), the calls a run placed, run alone in an
 * order that respects real time, showing each statement's answer and leaving every relation's rows as the run did;
 * and the law itself: no run commits both calls, whose rows together break In_time. Every serial order refuses the
 * sitting, by its containment before the founding or by In_time after it.
 *
 * Features: reached by `commit`, reached by `window`, a step that waited on another session's lock, the founding
 * committed, the sitting refused by its containment, the sitting refused by In_time.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type FoundingFeature,
	foundingRaces,
	foundingTemplate,
	raceFeatures,
	runFounding
} from "#test/pg/isolation/founding.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A sealed unit's founding and a writer of a relation contained in it at the founded key, raced in every interleaving, the window inside the writer's COMMIT among them, run as a serial order of the two: no run commits both, whose rows together break the law the founding is held to by its proof. */
export const aSealedUnitsFoundingAndAWriterOfARelationContainedInItRacedInEveryInterleavingRunAsASerialOrderOfTheTwoAndNeverCommitBothPastTheLaw =
	property.exhaust(finite(foundingRaces), {
		box: "the publisher's founding of P at the sitting's package beside the learner's sitting, each judged at its COMMIT, or the founding judged at its statements beside the owner's lock of Shipped, from no row stored",
		needs: { founding: Substrate.fresh(foundingTemplate) },
		situations: [
			"reached by commit",
			"reached by window",
			"a step that waited on another session's lock",
			"the founding committed",
			"the sitting refused by its containment",
			"the sitting refused by In_time"
		] satisfies ReadonlyArray<Reached<FoundingFeature>>,
		check:
			({ founding }, c: Case<FoundingFeature>) =>
			(race) =>
				Effect.gen(function* () {
					for (const f of raceFeatures(race)) {
						c.note(f)
					}
					const seat = yield* founding
					yield* Effect.provideService(
						runFounding(seat.value, race, (f) => c.note(f)),
						Substrate,
						seat.substrate
					)
				}),
		oracle: {
			kind: "specification",
			name: "serializability: the race's calls run alone in a real-time order answer and leave what the run did; and no run commits both calls, which together break In_time"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '\t\t\t\t\t\t\t\t\t\ttake(through.lock, "shared", site)\n',
				replacement: "\t\t\t\t\t\t\t\t\t\tvoid site\n",
				why: "The upkept arm's borrow not taken: the sitting borrows nothing of P, so a founding that commits between its judge's read of Member and its containment check's read of Shipped is unseen by the one and admits the other, and both commit, an answer past its member's bound."
			}
		]
	})
