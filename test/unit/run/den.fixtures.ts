/**
 * What den.test.ts reads: an in-memory flow of one task kind (its programs answer from a script and record every
 * call), and a handler whose ending each case states, so a pass of packages/run's den.work is observed end to end: which
 * programs it called, with which holders, and what it reported.
 */

import {
	CommitUnknown,
	den,
	principal,
	type Principal,
	type RefusalKeys,
	Refused,
	type WriteError
} from "@bjornpagen/grizzle-run"
import type { Role } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { regex } from "arkregex"
import { Array as Arr, Clock, DateTime, Duration, Effect, Fiber, Result } from "effect"
import { TestClock } from "effect/testing"

const writer: Role<"writer", { readonly sub: string }> = {
	name: "writer",
	dbRole: "r_writer",
	claims: () => ({ tag: "Encoded", value: { sub: "den" } }),
	json: (claims) => `{"sub":"${claims.sub}"}`
}

const who: Principal<"writer"> = principal(writer, { sub: "den" })

/** What a case's one due task's claim answers. */
export type ClaimAnswer = den.ClaimOutcome["tag"]

/** What a case's handler does: end one way, die, or run past its lease. */
export type Run = "done" | "failed" | "later" | "transient" | "dies" | "overruns"

/** What its end program answers: the attempt's end, or an unknown commit. */
export type EndAnswer = "ended" | "unknown" | "refused"

export interface DenCase {
	readonly claim: ClaimAnswer
	readonly run: Run
	readonly end: EndAnswer
}

/** One program call the flow saw. */
type Seen =
	| { readonly program: "due" | "admit" | "finishGroups" | "expired" }
	| { readonly program: "claim"; readonly holder: string }
	| { readonly program: "done" | "failed" | "spend"; readonly holder: string }
	| {
			readonly program: "requeue"
			readonly how: "transient" | "later"
			readonly delayMillis: number
	  }

/** A claim's lease: it ends at this many milliseconds of the test clock, which starts at 0. */
const leaseMillis = 200

/** A holder's spelling: 32 bytes of lower-case hex. */
const hex64 = regex("^[0-9a-f]{64}$")

/**
 * One pass over two due tasks under the case: the programs it called in order, the handler's runs, and what it
 * reported per task.
 */
export const passOf = (c: DenCase) =>
	Effect.gen(function* () {
		const seen: Array<Seen> = []
		const runs: Array<string> = []
		const ended = (holder: string, program: "done" | "failed" | "spend") =>
			Effect.suspend(() => {
				seen.push({ program, holder })
				return c.end === "unknown"
					? Effect.fail<WriteError<RefusalKeys>>(
							new CommitUnknown({ retry: "never", phase: "connection" })
						)
					: c.end === "refused" && program === "done"
						? Effect.fail<WriteError<RefusalKeys>>(
								new Refused<{ readonly constraint: string; readonly key: object }>({
									constraint: "law",
									violating: { tag: "ConcurrentChange" }
								})
							)
						: Effect.succeed<den.EndOutcome>({
								tag: "ended",
								how: program === "spend" ? "spent" : program
							})
			})
		const kind: den.KindPrograms<
			"writer",
			{ readonly n: number },
			{ readonly n: number },
			den.Bare,
			never
		> = {
			due: () => () =>
				Effect.sync(() => {
					seen.push({ program: "due" })
					return [
						{ root: "r", task: "t1", input: { n: 1 } },
						{ root: "r", task: "t2", input: { n: 2 } }
					]
				}),
			done: (attempt) => () => ended(attempt.holder, "done"),
			failed: (attempt) => () => ended(attempt.holder, "failed")
		}
		const flow: den.Flow<"writer", { readonly Step: typeof kind }, never> = {
			kinds: { Step: kind },
			claim: (_task, holder) => () =>
				Effect.sync(() => {
					seen.push({ program: "claim", holder })
					const answers: { readonly [T in ClaimAnswer]: Extract<den.ClaimOutcome, { readonly tag: T }> } = {
						claimed: { tag: "claimed", attempt: "a0", untilMillis: leaseMillis },
						held: { tag: "held" },
						resulted: { tag: "resulted" },
						due: { tag: "due", dueMillis: leaseMillis },
						alreadyClaimed: { tag: "alreadyClaimed" }
					}
					return answers[c.claim]
				}),
			requeue: (_attempt, how, delayMillis) => () =>
				Effect.sync(() => {
					seen.push({ program: "requeue", how, delayMillis })
					return { tag: "ended", how } as const
				}),
			spend: (attempt) => () => ended(attempt.holder, "spend"),
			expired: () => () => Effect.succeed([]),
			lapse: () => () => Effect.succeed({ tag: "leaseLost" } as const),
			admit: () => Effect.succeed({ tag: "admitted" } as const),
			finishGroups: () => Effect.void,
			schedules: []
		}
		const handler: den.Handler<{ readonly n: number }, { readonly n: number }, den.Bare, never> = {
			leaseMillis,
			headroomMillis: 50,
			refused: () => den.bare,
			run: (input, task) =>
				Effect.gen(function* () {
					runs.push(task.task)
					switch (c.run) {
						case "done":
							return { tag: "Done", output: { n: input.n } } as const
						case "failed":
							return { tag: "Failed", failure: den.bare } as const
						case "later":
							return { tag: "Later", delayMillis: 60_000 } as const
						case "transient":
							return { tag: "Transient", delayMillis: 5000 } as const
						case "dies":
							return yield* Effect.die("the handler's defect")
						case "overruns":
							return yield* Duration.millis(leaseMillis * 2).pipe(
								Effect.sleep,
								Effect.as({
									tag: "Done",
									output: { n: input.n }
								} as const)
							)
					}
				})
		}
		const fiber = yield* Effect.forkChild(den.work(flow, flow.kinds.Step, handler, who, 2, 1000))
		while (fiber.pollUnsafe() === undefined) {
			yield* TestClock.adjust(Duration.millis(leaseMillis))
		}
		const worked = yield* Fiber.join(fiber)
		return { seen, runs, worked }
	}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped)

/** The program a case's attempts end by. */
const endOf = (run: Run): Seen["program"] =>
	run === "done"
		? "done"
		: run === "failed"
			? "failed"
			: run === "later" || run === "transient"
				? "requeue"
				: "spend"

/** The case's observed pass against what den's runtime must do. */
export const passIsDensContract = (c: DenCase) =>
	Effect.gen(function* () {
		const { seen, runs, worked } = yield* passOf(c)
		const holders = Arr.filterMap(seen, (s) =>
			s.program === "claim" ? Result.succeed(s.holder) : Result.failVoid
		)
		assert.equal(holders.length, 2, "each due task is claimed once")
		assert.equal(new Set(holders).size, 2, "each claim has its own holder")
		assert.ok(
			Arr.every(holders, (h) => hex64.test(h)),
			"a holder is 32 bytes of hex"
		)
		if (c.claim !== "claimed") {
			assert.deepEqual(runs, [], "a task not claimed is never run")
			assert.ok(
				Arr.every(worked, (w) => w.tag === "Skipped"),
				"and is reported skipped"
			)
			return
		}
		assert.deepEqual(runs, ["t1", "t2"], "each claimed task runs once, never again")
		const expected = endOf(c.run)
		const lawRefused = c.end === "refused" && expected === "done"
		const ends = Arr.map(
			Arr.filter(seen, (s) => s.program !== "due" && s.program !== "claim"),
			(s) => s.program
		)
		assert.deepEqual(
			ends,
			lawRefused ? ["done", "failed", "done", "failed"] : [expected, expected],
			lawRefused
				? "a done commit an app law refuses ends its attempt failed, that attempt alone"
				: `each attempt ends by ${expected}`
		)
		const reported = lawRefused
			? "Refused"
			: c.end === "unknown" && expected !== "requeue"
				? "Unknown"
				: "Ended"
		assert.ok(
			Arr.every(worked, (w) => w.tag === reported),
			`and is reported ${reported}`
		)
	})

/** A mask of the values `vs`. */
const maskOf = (vs: ReadonlyArray<number>): bigint =>
	Arr.reduce(vs, 0n, (m, v) => m | (1n << BigInt(v)))

/** Every value of a field from `from` to `to`. */
const every = (from: number, to: number): bigint =>
	((1n << BigInt(to + 1)) - 1n) ^ ((1n << BigInt(from)) - 1n)

/** A schedule's moment, and whether it is one its cron (minute 0, 20, 40; 06:00-10:59 UTC; Thursdays) matches. */
export const moments = [
	{ iso: "2026-12-17T06:20:00Z", matches: true },
	{ iso: "2026-12-17T10:40:00Z", matches: true },
	{ iso: "2026-12-17T06:21:00Z", matches: false },
	{ iso: "2026-12-17T11:00:00Z", matches: false },
	{ iso: "2026-12-18T06:20:00Z", matches: false },
	{ iso: "2026-01-01T06:00:00Z", matches: true }
] as const

const thursdayMornings: den.Cron = {
	minute: maskOf([0, 20, 40]),
	hour: every(6, 10),
	dayOfMonth: every(1, 31),
	month: every(1, 12),
	dayOfWeek: maskOf([4])
}

/** A tick at a moment requests each member of a matching schedule once, and nothing at another moment. */
export const tickRequestsMatchingMembers = (moment: (typeof moments)[number]) =>
	Effect.gen(function* () {
		const minuteMillis = DateTime.toEpochMillis(DateTime.makeUnsafe(moment.iso))
		const requested: Array<string> = []
		const schedule: den.Schedule<"writer", never> = {
			root: "Window",
			cron: thursdayMornings,
			members: ["a", "b"],
			request: (at, member) => () =>
				Effect.sync(() => {
					requested.push(`${at} ${member}`)
				})
		}
		assert.equal(
			den.matches(thursdayMornings, minuteMillis),
			moment.matches,
			`${moment.iso} matches`
		)
		const count = yield* den.tick([schedule], who, minuteMillis, 1000)
		assert.deepEqual(
			requested,
			moment.matches ? [`${minuteMillis} a`, `${minuteMillis} b`] : [],
			"each member requested once, keyed by the minute"
		)
		assert.equal(count, requested.length, "and counted")
	})

/** The tasks a drained flow starts with: none, one, three. */
export const drainSizes = [[], ["t1"], ["t1", "t2", "t3"]] as const

/**
 * A wake rung twice for a flow of one kind whose `n` due tasks each end done on their first claim runs each once: the
 * first wake's drain ends after
 * the pass that found nothing (n > 0 takes two passes, none one), and the duplicate wake finds nothing.
 */
export const drainRunsEachTaskOnce = (tasks: (typeof drainSizes)[number]) =>
	Effect.gen(function* () {
		const n = tasks.length
		const pending = new Set<string>(tasks)
		const runs: Array<string> = []
		const kind: den.KindPrograms<
			"writer",
			{ readonly n: number },
			{ readonly n: number },
			den.Bare,
			never
		> = {
			due: () => () =>
				Effect.sync(() =>
					Arr.map(Arr.fromIterable(pending), (task) => ({ root: "r", task, input: { n: 1 } }))
				),
			done: (attempt) => () =>
				Effect.sync(() => {
					pending.delete(attempt.task)
					return { tag: "ended", how: "done" } as const
				}),
			failed: () => () => Effect.succeed({ tag: "ended", how: "failed" } as const)
		}
		const flow: den.Flow<"writer", { readonly Step: typeof kind }, never> = {
			kinds: { Step: kind },
			claim: () => () =>
				Effect.succeed({ tag: "claimed", attempt: "a0", untilMillis: leaseMillis } as const),
			requeue: (_a, how) => () => Effect.succeed({ tag: "ended", how } as const),
			spend: () => () => Effect.succeed({ tag: "ended", how: "spent" } as const),
			expired: () => () => Effect.succeed([]),
			lapse: () => () => Effect.succeed({ tag: "leaseLost" } as const),
			admit: () => Effect.succeed({ tag: "admitted" } as const),
			finishGroups: () => Effect.void,
			schedules: []
		}
		const bound = den.workers(flow, {
			Step: {
				leaseMillis,
				headroomMillis: 50,
				refused: () => den.bare,
				run: (input, task) =>
					Effect.sync(() => {
						runs.push(task.task)
						return { tag: "Done", output: { n: input.n } } as const
					})
			}
		})
		const bell = den.inProcess({
			Flow: (minuteMillis: number) => den.wake(flow, bound, who, minuteMillis, 10, 1000)
		})
		yield* bell.ring({ flow: "Flow", minuteMillis: 0 })
		yield* bell.ring({ flow: "Flow", minuteMillis: 0 })
		const woken = yield* bell.deliverAll
		assert.equal(runs.length, n, "each task runs once, though its wake was rung twice")
		assert.equal(new Set(runs).size, n, "and no task twice")
		assert.deepEqual(
			Arr.map(woken, (w) => w.drained.passes),
			[n > 0 ? 2 : 1, 1],
			"the first wake drains to the pass that finds nothing; the duplicate finds nothing at once"
		)
	}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped)
