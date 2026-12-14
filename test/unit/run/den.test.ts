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
	drainRunsEachTaskOnce,
	drainSizes,
	moments,
	passIsDensContract,
	tickRequestsMatchingMembers
} from "#test/unit/run/den.fixtures.ts"

/** Every claim answer, every ending, every end answer: den.work keeps den's contract. */
export const aPassKeepsDensAttemptContract = property.exhaust(
	finite((source) => ({
		claim: source.draw(element(["claimed", "held", "resulted", "due", "alreadyClaimed"] as const)),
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

/** A scheduler tick requests each member of every schedule whose cron matches the minute, once, and no other. */
export const aTickRequestsEachMatchingScheduleOncePerMember = property.exhaust(
	finite((source) => source.draw(element(moments))),
	{
		needs: {},
		situations: [],
		check: () => tickRequestsMatchingMembers,
		oracle: { kind: "specification", name: "a cron's masks over the UTC minute" },
		box: "matching and non-matching minutes, hours and weekdays, and a year's first minute",
		kept: [],
		kills: []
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
