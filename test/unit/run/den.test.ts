/**
 * den's runtime (packages/run den.work) drives a flow's programs as den's contract says: each due task claimed under a
 * holder of its own; a task not claimed (held, resulted, not due) never run; a claimed one run once and ended as its
 * handler's ending says (done, failed, a requeue later or transient; a defect or a run past its lease spent); a commit
 * of unknown outcome reported, never run again.
 *
 * Oracle: den's attempt contract (Den.Lower.Programs), over an in-memory flow that records each call.
 */

import { Deadline, den, principal, type Role } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { boolean, element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Cause, Clock, Duration, Effect, Exit, Fiber } from "effect"
import { TestClock } from "effect/testing"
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
				original:
					"if (Duration.toMillis(left) < handler.leaseMillis) {\n\t\t\t\treturn worked\n\t\t\t}",
				replacement: "if (Duration.toMillis(left) < 0) {\n\t\t\t\treturn worked\n\t\t\t}",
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

const safetyRole: Role<"den", "writer", { readonly sub: string }, false> = {
	login: "den",
	name: "writer",
	dbRole: "r_writer",
	admission: { tag: "AllOpen", open: [] },
	readsAttestation: false,
	claims: () => ({ tag: "Encoded", value: { sub: "den" } }),
	json: (claims) => `{"sub":"${claims.sub}"}`
}

const safetyWho = principal(safetyRole, { sub: "den" })

const safetyCases = [
	"clock skewed behind",
	"clock skewed ahead",
	"same task skipped repeatedly",
	"leaseLost during housekeep and drain"
] as const

type SafetyCase = (typeof safetyCases)[number]

/**
 * Runtime safety guards in `packages/run/src/den.ts`:
 * - Local-clock handler timeout budget ignores PG-vs-host wall-clock skew.
 * - `work` breaks out instead of spinning when the same `(root, task)` is skipped twice consecutively.
 * - `housekeep` stops lapsing a kind on `leaseLost` and `drain` only treats `ended` lapses as busy progress.
 */
export const denRuntimeGuardsClockSkewSpinLoopsAndLeaseLostHousekeep = property.exhaust(
	finite((source) => source.draw(element(safetyCases))),
	{
		needs: {},
		situations: [],
		check: () => (scenario: SafetyCase) =>
			Effect.gen(function* () {
				const leaseMillis = 200
				const headroomMillis = 50
				const taskRef: den.DueTask<{ readonly n: number }> = {
					root: sampleTask.root,
					task: sampleTask.task,
					input: { n: 1 }
				}
				if (scenario === "clock skewed behind" || scenario === "clock skewed ahead") {
					let served = false
					const ends: Array<string> = []
					const skew = scenario === "clock skewed behind" ? -1_000_000 : 1_000_000
					const runMillis = scenario === "clock skewed behind" ? 50 : 300
					const kind: den.KindPrograms<
						typeof safetyWho,
						{ readonly n: number },
						{ readonly n: number },
						den.Bare,
						never
					> = {
						expired: () => Effect.succeed({ tag: "Clear" } as const),
						next: () =>
							Effect.sync(() => {
								if (served) {
									return { tag: "Idle" } as const
								}
								served = true
								return { tag: "Due", task: taskRef } as const
							}),
						done: () => () =>
							Effect.sync(() => {
								ends.push("done")
								return { tag: "ended", how: "done" } as const
							}),
						failed: () => () =>
							Effect.sync(() => {
								ends.push("failed")
								return { tag: "ended", how: "failed" } as const
							})
					}
					const flow: den.Flow<typeof safetyWho, { readonly K: typeof kind }, never> = {
						kinds: { K: kind },
						claim: () => () =>
							Effect.succeed({
								tag: "claimed",
								attempt: sampleAttempt,
								untilMillis: leaseMillis + skew
							} as const),
						requeue: (_a, how) => () => Effect.succeed({ tag: "ended", how } as const),
						spend: () => () =>
							Effect.sync(() => {
								ends.push("spend")
								return { tag: "ended", how: "spent" } as const
							}),
						lapse: () => () => Effect.succeed({ tag: "leaseLost" } as const),
						admit: () => Effect.succeed({ tag: "admitted" } as const),
						finishGroups: () => Effect.void,
						schedules: []
					}
					const handler: den.Handler<
						{ readonly n: number },
						{ readonly n: number },
						den.Bare,
						never
					> = {
						leaseMillis,
						headroomMillis,
						refused: () => den.bare,
						run: (input) =>
							Duration.millis(runMillis).pipe(
								Effect.sleep,
								Effect.as({ tag: "Done", output: { n: input.n } } as const)
							)
					}
					const fiber = yield* Effect.forkChild(
						den.work(flow, kind, handler, safetyWho, 1000).pipe(Deadline.within("1 day"))
					)
					while (fiber.pollUnsafe() === undefined) {
						yield* TestClock.adjust(Duration.millis(25))
					}
					yield* Fiber.join(fiber)
					assert.deepEqual(
						ends,
						[scenario === "clock skewed behind" ? "done" : "spend"],
						`handler timeout uses local elapsed budget under ${scenario}`
					)
					return
				}
				if (scenario === "same task skipped repeatedly") {
					let nextCalls = 0
					const kind: den.KindPrograms<
						typeof safetyWho,
						{ readonly n: number },
						{ readonly n: number },
						den.Bare,
						never
					> = {
						expired: () => Effect.succeed({ tag: "Clear" } as const),
						next: () =>
							Effect.sync(() => {
								nextCalls += 1
								return nextCalls <= 5
									? ({ tag: "Due", task: taskRef } as const)
									: ({ tag: "Idle" } as const)
							}),
						done: () => () => Effect.succeed({ tag: "ended", how: "done" } as const),
						failed: () => () => Effect.succeed({ tag: "ended", how: "failed" } as const)
					}
					const flow: den.Flow<typeof safetyWho, { readonly K: typeof kind }, never> = {
						kinds: { K: kind },
						claim: () => () => Effect.succeed({ tag: "resourceBusy" } as const),
						requeue: (_a, how) => () => Effect.succeed({ tag: "ended", how } as const),
						spend: () => () => Effect.succeed({ tag: "ended", how: "spent" } as const),
						lapse: () => () => Effect.succeed({ tag: "leaseLost" } as const),
						admit: () => Effect.succeed({ tag: "admitted" } as const),
						finishGroups: () => Effect.void,
						schedules: []
					}
					const handler: den.Handler<
						{ readonly n: number },
						{ readonly n: number },
						den.Bare,
						never
					> = {
						leaseMillis,
						headroomMillis,
						refused: () => den.bare,
						run: (input) => Effect.succeed({ tag: "Done", output: { n: input.n } } as const)
					}
					const worked = yield* den
						.work(flow, kind, handler, safetyWho, 1000)
						.pipe(Deadline.within("1 day"))
					assert.equal(nextCalls, 2, "work stops after the same task is skipped twice in a row")
					assert.equal(worked.length, 2, "worked reports both skips and exits")
					return
				}
				let expiredCalls = 0
				let lapseCalls = 0
				const kind: den.KindPrograms<
					typeof safetyWho,
					{ readonly n: number },
					{ readonly n: number },
					den.Bare,
					never
				> = {
					expired: () =>
						Effect.sync(() => {
							expiredCalls += 1
							return expiredCalls <= 4
								? ({
										tag: "Expired",
										attempt: {
											root: sampleTask.root,
											task: sampleTask.task,
											attempt: sampleAttempt
										}
									} as const)
								: ({ tag: "Clear" } as const)
						}),
					next: () => Effect.succeed({ tag: "Idle" } as const),
					done: () => () => Effect.succeed({ tag: "ended", how: "done" } as const),
					failed: () => () => Effect.succeed({ tag: "ended", how: "failed" } as const)
				}
				const flow: den.Flow<typeof safetyWho, { readonly K: typeof kind }, never> = {
					kinds: { K: kind },
					claim: () => () => Effect.succeed({ tag: "resourceBusy" } as const),
					requeue: (_a, how) => () => Effect.succeed({ tag: "ended", how } as const),
					spend: () => () => Effect.succeed({ tag: "ended", how: "spent" } as const),
					lapse: () => () =>
						Effect.sync(() => {
							lapseCalls += 1
							return { tag: "leaseLost" } as const
						}),
					admit: () => Effect.succeed({ tag: "admitted" } as const),
					finishGroups: () => Effect.void,
					schedules: []
				}
				const bound = den.workers(flow, {
					K: {
						leaseMillis,
						headroomMillis,
						refused: () => den.bare,
						run: (input) => Effect.succeed({ tag: "Done", output: { n: input.n } } as const)
					}
				})
				const drained = yield* den
					.drain(flow, bound, safetyWho, 1000)
					.pipe(Deadline.within("1 day"))
				assert.equal(lapseCalls, 1, "housekeep breaks on leaseLost instead of spinning")
				assert.equal(drained.passes, 1, "drain does not treat leaseLost as busy progress")
			}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped),
		oracle: {
			kind: "specification",
			name: "local-clock timeout budget, consecutive-skip termination, and leaseLost housekeep/drain termination"
		},
		box: "PG clock skewed behind/ahead, repeated same-task Skipped, and repeated leaseLost in housekeep/drain",
		kept: [],
		kills: [
			{
				file: "packages/run/src/den.ts",
				original:
					"const afterClaim = yield* Clock.currentTimeMillis\n\t\t\tconst budget = Math.max(\n\t\t\t\t0,\n\t\t\t\thandler.leaseMillis - handler.headroomMillis - Math.max(0, afterClaim - startedAt)\n\t\t\t)",
				replacement:
					"const now = yield* Clock.currentTimeMillis\n\t\t\tconst budget = Math.max(0, claimed.untilMillis - handler.headroomMillis - now)",
				why: "Subtracting host wall clock from PG untilMillis breaks handler timeouts under cross-host NTP skew."
			},
			{
				file: "packages/run/src/den.ts",
				original:
					"if (Option.isSome(lastSkipped) && sameTask(lastSkipped.value, next.task)) {\n\t\t\t\t\treturn worked\n\t\t\t\t}",
				replacement: "if (false) {\n\t\t\t\t\treturn worked\n\t\t\t\t}",
				why: "Without breaking on consecutive same-task skips, work spins indefinitely on an unclaimable task."
			},
			{
				file: "packages/run/src/den.ts",
				original: 'if (lapse.tag !== "ended") {\n\t\t\t\t\tbreak\n\t\t\t\t}',
				replacement: "if (false) {\n\t\t\t\t\tbreak\n\t\t\t\t}",
				why: "Without breaking on leaseLost, housekeep spins on the same expired attempt."
			},
			{
				file: "packages/run/src/den.ts",
				original:
					'busy =\n\t\t\t\tArr.some(kept.lapsed, (l) => l.tag === "ended") ||\n\t\t\t\tArr.some(pass, (w) => w.tag !== "Skipped")',
				replacement: 'busy = kept.lapsed.length > 0 || Arr.some(pass, (w) => w.tag !== "Skipped")',
				why: "Treating leaseLost lapses as busy work causes drain to loop across passes without progress."
			}
		]
	}
)
