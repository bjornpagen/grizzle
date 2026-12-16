/**
 * den's runtime (packages/run den.work) drives a flow's programs as den's contract says: each due task claimed under a
 * holder of its own; a task not claimed (held, resulted, not due) never run; a claimed one run once and ended as its
 * handler's ending says (done, failed, a requeue later or transient; a defect or a run past its lease spent); a commit
 * of unknown outcome reported, never run again.
 *
 * Oracle: den's attempt contract (Den.Lower.Programs), over an in-memory flow that records each call.
 */

import { den } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { boolean, element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Cause, Effect, Exit } from "effect"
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
		claim: source.draw(element(["claimed", "held", "resulted", "due", "resourceBusy"] as const)),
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

const claimShapes = [
	"claimed",
	"held",
	"resulted",
	"starved",
	"starvedAndDue",
	"expectedResourceBusy",
	"due",
	"unknown"
] as const

type ClaimShape = (typeof claimShapes)[number]

const sampleTask: den.TaskRef = {
	root: new Uint8Array(32).fill(1),
	task: new Uint8Array(32).fill(2)
}

const sampleAttempt = new Uint8Array(32).fill(3)

const buildClaimAnswer = (shape: ClaimShape, wrapped: boolean): den.ClaimAnswer => {
	if (shape === "expectedResourceBusy") {
		return { tag: "resourceBusy" }
	}
	const base: den.ClaimRow = {
		claimed: shape === "claimed" ? [{ attempt: sampleAttempt, until: 90_000_000n }] : [],
		held: shape === "held" ? [{}] : [],
		resulted: shape === "resulted" ? [{}] : [],
		due: shape === "due" || shape === "starvedAndDue" ? [{ due: 45_000_000n }] : []
	}
	const row: den.ClaimRow | den.BoundedClaimRow =
		shape === "starved" || shape === "starvedAndDue"
			? { ...base, starved: [{}] }
			: wrapped
				? { ...base, starved: [] }
				: base
	return wrapped ? { tag: "committed", row } : row
}

/**
 * Claim read-back classification (`den.answerOf`): distinguishes claimed, held, resulted, seat-starved (`starved`
 * channel -> `resourceBusy`, taking precedence over `due`), expected conflict (`{ tag: "resourceBusy" }`), genuinely
 * future-due (`due` -> `{ tag: "due", dueMillis }`), and unknown task (all channels empty -> defect).
 */
export const aClaimAnswerMapsEachChannelToItsClaimOutcome = property.exhaust(
	finite((source) => ({
		shape: source.draw(element(claimShapes)),
		wrapped: source.draw(boolean)
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ shape, wrapped }) =>
				Effect.gen(function* () {
					const answer = buildClaimAnswer(shape, wrapped)
					const exit = yield* Effect.exit(den.answerOf(sampleTask)(answer))
					if (shape === "unknown") {
						assert.ok(Exit.isFailure(exit), "empty channels die as UnknownTask")
						if (Exit.isFailure(exit)) {
							const died = Cause.squash(exit.cause)
							assert.ok(died instanceof den.UnknownTask, "defect is UnknownTask")
						}
						return
					}
					assert.ok(Exit.isSuccess(exit), `${shape} succeeds`)
					if (!Exit.isSuccess(exit)) {
						return
					}
					switch (shape) {
						case "claimed":
							assert.deepEqual(exit.value, {
								tag: "claimed",
								attempt: sampleAttempt,
								untilMillis: 90_000
							})
							return
						case "held":
							assert.deepEqual(exit.value, { tag: "held" })
							return
						case "resulted":
							assert.deepEqual(exit.value, { tag: "resulted" })
							return
						case "starved":
						case "starvedAndDue":
						case "expectedResourceBusy":
							assert.deepEqual(exit.value, { tag: "resourceBusy" })
							return
						case "due":
							assert.deepEqual(exit.value, { tag: "due", dueMillis: 45_000 })
							return
					}
				}),
		oracle: {
			kind: "specification",
			name: "Den.Lower.Programs claim read-backs: claimed > held > resulted > starved (resourceBusy) > due > UnknownTask, plus expected resourceBusy"
		},
		box: "every claim channel outcome (claimed, held, resulted, starved, starved+due, expected resourceBusy, future due, empty) across bounded wrapped and unbounded bare rows",
		kept: [],
		kills: [
			{
				file: "packages/run/src/den.ts",
				original: ': "starved" in row && row.starved.length > 0',
				replacement: ": false",
				why: "A starved resource-bounded claim would fall through to due or UnknownTask instead of resourceBusy."
			},
			{
				file: "packages/run/src/den.ts",
				original:
					'? claimOutcome(task, answer.row)\n\t\t\t\t: Effect.succeed<ClaimOutcome>({ tag: "resourceBusy" })',
				replacement:
					'? claimOutcome(task, answer.row)\n\t\t\t\t: Effect.succeed<ClaimOutcome>({ tag: "held" })',
				why: "An expected WorksHoldTurn conflict arm would misreport held instead of resourceBusy."
			},
			{
				file: "packages/run/src/den.ts",
				original:
					'onSome: (d) =>\n\t\t\t\t\t\t\t\t\tEffect.succeed<ClaimOutcome>({ tag: "due", dueMillis: millisOf(d.due) }),',
				replacement: 'onSome: () => Effect.succeed<ClaimOutcome>({ tag: "resourceBusy" }),',
				why: "A genuinely future-due task would misreport resourceBusy instead of due with its dueMillis."
			}
		]
	}
)
