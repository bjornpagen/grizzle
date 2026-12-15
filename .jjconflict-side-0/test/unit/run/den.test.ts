/**
 * den's runtime (packages/run den.work) drives a flow's programs as den's contract says: each due task claimed under a
 * holder of its own; a task not claimed (held, resulted, not due) never run; a claimed one run once and ended as its
 * handler's ending says (done, failed, a requeue later or transient; a defect or a run past its lease spent); a commit
 * of unknown outcome reported, never run again.
 *
 * Oracle: den's attempt contract (compiler/den Den.Lower.Programs), over an in-memory flow that records each call.
 */

import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import {
	drainDeadlines,
	drainEndsAtItsDeadline,
	drainRunsEachTaskOnce,
	drainSizes,
	tickRuns,
	passIsDensContract,
	tickRunRequestsEachInstantOnce
} from "#test/unit/run/den.fixtures.ts"

/** Every claim answer, every ending, every end answer: den.work keeps den's contract. */
export const aPassKeepsDensAttemptContract = property.exhaust(
	finite((source) => ({
		claim: source.draw(
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			element(["claimed", "held", "resulted", "due", "alreadyClaimed", "resourceBusy"] as const)
=======
			element(["claimed", "held", "resulted", "due", "resourceBusy"] as const)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			element(["claimed", "held", "resulted", "due", "resourceBusy"] as const)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			element(["claimed", "held", "resulted", "due", "resourceBusy"] as const)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		),
		run: source.draw(
			element(["done", "failed", "later", "transient", "dies", "overruns"] as const)
		),
		end: source.draw(element(["ended", "unknown", "refused"] as const))
	})),
	{
		needs: {},
		situations: [],
		check: () => passIsDensContract,
		oracle: { kind: "specification", name: "den's attempt contract, over an in-memory flow" },
		box: "every claim answer, handler ending and end answer",
		kept: [],
		kills: []
	}
)

/**
 * A scheduler tick requests each member of every schedule at the latest minute at or before it that its cron matches,
 * so a missed minute is caught up by the next tick, and each instant is written once however many ticks request it.
 */
export const aTickRequestsEachScheduleLatestInstantOnce = property.exhaust(
	finite((source) => source.draw(element(tickRuns))),
	{
		needs: {},
		situations: [],
		check: () => tickRunRequestsEachInstantOnce,
		oracle: {
			kind: "specification",
			name: "a cron's masks over each UTC minute, searched back minute by minute"
		},
		box: "a matching minute, a minute ticked twice, missed minutes, a go-live after the week's match, two matches crossed, a year's first minute, a cron no date satisfies",
		kept: [],
		kills: [
			{
				file: "packages/run/src/den.ts",
				original: "at.atMillis,",
				replacement: "minuteMillis,",
				why: "A tick would request its own minute, so a missed minute would never be requested and each later tick would write again."
			},
			{
				file: "packages/run/src/den.ts",
				original: "thisDay && hour === now.hour ? now.minute : 59",
				replacement: "59",
				why: "The search would start past the moment, so a tick would request a minute not yet come."
			}
		]
	}
)

/** A wake drains each due task once, ending at the first pass that finds nothing; a duplicate wake does nothing more. */
export const aDrainRunsEachTaskOnceAndEnds = property.exhaust(
	finite((source) => source.draw(element(drainSizes))),
	{
		needs: {},
		situations: [],
		check: () => drainRunsEachTaskOnce,
		oracle: { kind: "specification", name: "den's drain: passes until nothing is due" },
		box: "no task, one, three",
		kept: [],
		kills: []
	}
)

/** A drain runs until no task is due or its caller's deadline cannot hold one more lease: no count bounds it. */
export const aDrainEndsAtItsCallersDeadline = property.exhaust(
	finite((source) => source.draw(element(drainDeadlines))),
	{
		needs: {},
		situations: [],
		check: () => drainEndsAtItsDeadline,
		oracle: {
			kind: "specification",
			name: "a claim is made only while the deadline holds its whole lease"
		},
		box: "a deadline shorter than one lease, and one holding every lease",
		kept: [],
		kills: [
			{
				file: "packages/run/src/den.ts",
				original: "if (Duration.toMillis(left) < handler.leaseMillis) return worked",
				replacement: "if (Duration.toMillis(left) < 0) return worked",
				why: "A worker would claim a task whose lease outlives its caller's deadline, so the task is held by a run cut off."
			}
		]
	}
)
