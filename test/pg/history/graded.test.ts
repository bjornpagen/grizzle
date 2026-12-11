/**
 * qti-pie design T's graded history in small costs a call the same at a fresh learner and at one grown by saves of the
 * item, but through log n: the history invariant (test/support/history-invariant.ts) over graded.fixtures.ts's world, one case a
 * judged call, a save, the attempt that closes the item (qti-pie's answer) and the part's end (submit).
 *
 * Red at main while ClosedSnapshot and PartSnapshot are stored as joins of every snapshot they close: the attempt
 * inserts one ClosedSnapshot row a snapshot of the item, and the end one PartSnapshot row a snapshot of the part, the
 * learner's whole history (qti-pie at grizzle b3efd10a: answer 114 -> 721 WAL records a call, submit 1,496 -> 2,711, at
 * 300 saves). Owner: lane F-UPKEEP-2 (docs/open-work.md HISTORY-CLOSED-SNAPSHOT for the attempt, HISTORY-PART-SNAPSHOT
 * for the end). A save's counts are flat: qti-pie's grown save is first-touch full-page images, which the law leaves
 * out, and read work.
 *
 * Oracle: PostgreSQL's statistics flushed by the call's own backend, and pg_walinspect's block references of its WAL.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import { type GradedCall, gradedCalls, gradedWorld } from "#test/pg/history/graded.fixtures.ts"
import { historyCase } from "#test/support/history-invariant.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A save, an attempt and a part's end each cost the same at a fresh learner and at a grown one, but through log n. */
export const aGradedCallCostsTheSameAtAFreshLearnerAndAtAGrownOne = property.exhaust(
	finite((source): GradedCall => source.draw(element(gradedCalls))),
	{
		box: "a save of the item, the attempt that closes it, and the part's end",
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: gradedCalls satisfies ReadonlyArray<Reached<GradedCall>>,
		check:
			({ substrate }, c: Case<GradedCall>) =>
			(call) =>
				Effect.gen(function* () {
					c.note(call)
					const problems = yield* historyCase(gradedWorld(call))
					assert.deepEqual(problems, [], `${call}'s cost at a grown learner, against a fresh one`)
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "the call's backend's statistics, flushed, and pg_walinspect's block references of its WAL"
		},
		show: Formatter.format,
		kept: [
			{
				token: ReplayToken(
					"test/pg/history/graded.test.ts#aGradedCallCostsTheSameAtAFreshLearnerAndAtAGrownOne:-:1"
				),
				reason:
					"the attempt that closes item 1 at a learner grown by its saves: ClosedSnapshot, stored as a relation read by reference, gains a row for every snapshot of the item, about 2,040 inserts into its table at 2,047 grown saves where a fresh learner's attempt makes 2, and its upkeep reads every snapshot of the item (docs/open-work.md HISTORY-CLOSED-SNAPSHOT, lane F-UPKEEP-2): red until the attempt costs its history through log n alone",
				since: "2026-12-11"
			},
			{
				token: ReplayToken(
					"test/pg/history/graded.test.ts#aGradedCallCostsTheSameAtAFreshLearnerAndAtAGrownOne:-:2"
				),
				reason:
					"the end of part 1 at a learner grown by saves of its item: PartSnapshot, stored as a relation read by reference, gains a row for every snapshot of the part (docs/open-work.md HISTORY-PART-SNAPSHOT, lane F-UPKEEP-2): red until the end costs its history through log n alone",
				since: "2026-12-11"
			}
		],
		kills: []
	}
)
