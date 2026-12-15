/**
 * What den.test.ts reads: an in-memory flow of one task kind (its programs answer from a script and record every
 * call), and a handler whose ending each case states, so a pass of packages/run's den.work is observed end to end: which
 * programs it called, with which holders, and what it reported.
 */

import {
	CommitUnknown,
	Deadline,
	den,
	principal,
	type Principal,
	type RefusalKeys,
	Refused,
	type WriteError
} from "@bjornpagen/grizzle-run"
import type { Role } from "@bjornpagen/grizzle-run"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
import { assert } from "@bjornpagen/testing/assert"
import { regex } from "arkregex"
import { Array as Arr, Clock, DateTime, Duration, Effect, Fiber, Option, Result } from "effect"
=======
import { utf8Text } from "@bjornpagen/grizzle-text/decode"
import { assert } from "@bjornpagen/testing/assert"
import { regex } from "arkregex"
import { Array as Arr, Clock, DateTime, Duration, Effect, Fiber, Option, Result } from "effect"
import { Hex } from "effect/encoding"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { TestClock } from "effect/testing"

const writer: Role<"den", "writer", { readonly sub: string }> = {
	login: "den",
	name: "writer",
	dbRole: "r_writer",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
	admission: { tag: "AllOpen", open: [] },
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	admission: { tag: "AllOpen", open: [] },
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	admission: { tag: "AllOpen", open: [] },
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	claims: () => ({ tag: "Encoded", value: { sub: "den" } }),
	json: (claims) => `{"sub":"${claims.sub}"}`
}

const who: Principal<"den", "writer"> = principal(writer, { sub: "den" })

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
=======
/** A task's id from its readable name, and back: the fixtures name their tasks, den's programs hold bytes. */
const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text)
const textOf = (bytes: Uint8Array): string =>
	utf8Text(bytes) ?? assert.fail("a fixture's id is its own UTF-8 text")

>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A holder's spelling: 32 bytes of lower-case hex. */
const hex64 = regex("^[0-9a-f]{64}$")

/**
 * One pass over two due tasks under the case, read one at a time: the programs it called in order, the handler's runs, and what it
 * reported per task.
 */
export const passOf = (c: DenCase) =>
	Effect.gen(function* () {
		const seen: Array<Seen> = []
		const dueTasks: ReadonlyArray<den.DueTask<{ readonly n: number }>> = [
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
			{ root: "r", task: "t1", input: { n: 1 } },
			{ root: "r", task: "t2", input: { n: 2 } }
=======
			{ root: bytesOf("r"), task: bytesOf("t1"), input: { n: 1 } },
			{ root: bytesOf("r"), task: bytesOf("t2"), input: { n: 2 } }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		]
		let taken = 0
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
			"writer",
=======
			typeof who,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			{ readonly n: number },
			{ readonly n: number },
			den.Bare,
			never
		> = {
			expired: () => Effect.succeed({ tag: "Clear" } as const),
			next: () =>
				Effect.sync(() => {
					seen.push({ program: "due" })
					const task = Arr.get(dueTasks, taken)
					taken += 1
					return Option.match(task, {
						onNone: (): den.Next<{ readonly n: number }> => ({ tag: "Idle" }),
						onSome: (t): den.Next<{ readonly n: number }> => ({ tag: "Due", task: t })
					})
				}),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
			done: (attempt) => () => ended(attempt.holder, "done"),
			failed: (attempt) => () => ended(attempt.holder, "failed")
		}
		const flow: den.Flow<"writer", { readonly Step: typeof kind }, never> = {
			kinds: { Step: kind },
			claim: (_task, holder) => () =>
				Effect.sync(() => {
					seen.push({ program: "claim", holder })
					const answers: {
						readonly [T in ClaimAnswer]: Extract<den.ClaimOutcome, { readonly tag: T }>
					} = {
						claimed: { tag: "claimed", attempt: "a0", untilMillis: leaseMillis },
						held: { tag: "held" },
						resulted: { tag: "resulted" },
						due: { tag: "due", dueMillis: leaseMillis },
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
						alreadyClaimed: { tag: "alreadyClaimed" },
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			done: (attempt) => () => ended(Hex.encode(attempt.holder), "done"),
			failed: (attempt) => () => ended(Hex.encode(attempt.holder), "failed")
		}
		const flow: den.Flow<typeof who, { readonly Step: typeof kind }, never> = {
			kinds: { Step: kind },
			claim: (_task, holder) => () =>
				Effect.sync(() => {
					seen.push({ program: "claim", holder: Hex.encode(holder) })
					const answers: {
						readonly [T in ClaimAnswer]: Extract<den.ClaimOutcome, { readonly tag: T }>
					} = {
						claimed: { tag: "claimed", attempt: bytesOf("a0"), untilMillis: leaseMillis },
						held: { tag: "held" },
						resulted: { tag: "resulted" },
						due: { tag: "due", dueMillis: leaseMillis },
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						resourceBusy: { tag: "resourceBusy" }
					}
					return answers[c.claim]
				}),
			requeue: (_attempt, how, delayMillis) => () =>
				Effect.sync(() => {
					seen.push({ program: "requeue", how, delayMillis })
					return { tag: "ended", how } as const
				}),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
			spend: (attempt) => () => ended(attempt.holder, "spend"),
=======
			spend: (attempt) => () => ended(Hex.encode(attempt.holder), "spend"),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
					runs.push(task.task)
=======
					runs.push(textOf(task.task))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
		const fiber = yield* Effect.forkChild(
			den.work(flow, flow.kinds.Step, handler, who, 1000).pipe(Deadline.within("1 day"))
		)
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

const thursdayMornings: den.Cron = {
	minute: maskOf([0, 20, 40]),
	hour: every(6, 10),
	dayOfMonth: every(1, 31),
	month: every(1, 12),
	dayOfWeek: maskOf([4])
}

/** MediaGrant's schedule: Thursdays at 00:00 UTC. */
const thursdayMidnight: den.Cron = {
	minute: maskOf([0]),
	hour: maskOf([0]),
	dayOfMonth: every(1, 31),
	month: every(1, 12),
	dayOfWeek: maskOf([4])
}

/** A cron no date satisfies: the 31st of February. */
const february31: den.Cron = {
	minute: maskOf([0]),
	hour: maskOf([0]),
	dayOfMonth: maskOf([31]),
	month: maskOf([2]),
	dayOfWeek: every(0, 6)
}

/**
 * A run of scheduler ticks (UTC minutes) over one schedule, and the instants it requests, each once: a matching minute,
 * a minute ticked twice, minutes a tick missed (caught up by the next), a deployment going live days after the last
 * match, a run crossing two matches, and a cron no date satisfies.
 */
export const tickRuns = [
	{
		name: "a matching minute",
		cron: thursdayMornings,
		ticks: ["2026-12-17T06:20:00Z"],
		requested: ["2026-12-17T06:20:00Z"]
	},
	{
		name: "two ticks of one minute, one request",
		cron: thursdayMornings,
		ticks: ["2026-12-17T06:20:00Z", "2026-12-17T06:20:00Z"],
		requested: ["2026-12-17T06:20:00Z"]
	},
	{
		name: "a missed minute caught up exactly once",
		cron: thursdayMornings,
		ticks: ["2026-12-17T06:21:00Z", "2026-12-17T06:22:00Z", "2026-12-17T06:39:00Z"],
		requested: ["2026-12-17T06:20:00Z"]
	},
	{
		name: "a run crossing two matches",
		cron: thursdayMornings,
		ticks: ["2026-12-17T06:39:00Z", "2026-12-17T06:41:00Z", "2026-12-17T11:00:00Z"],
		requested: ["2026-12-17T06:20:00Z", "2026-12-17T06:40:00Z", "2026-12-17T10:40:00Z"]
	},
	{
		name: "a go-live a day after the week's grant",
		cron: thursdayMidnight,
		ticks: ["2026-12-18T00:00:00Z", "2026-12-18T00:01:00Z"],
		requested: ["2026-12-17T00:00:00Z"]
	},
	{
		name: "a year's first minute, a Thursday midnight",
		cron: thursdayMidnight,
		ticks: ["2026-01-01T00:00:00Z"],
		requested: ["2026-01-01T00:00:00Z"]
	},
	{
		name: "a cron no date satisfies",
		cron: february31,
		ticks: ["2026-12-17T06:20:00Z"],
		requested: []
	}
] as const

const millisOf = (iso: string): number => DateTime.toEpochMillis(DateTime.makeUnsafe(iso))

/**
 * The latest minute at or before `minuteMillis` its cron matches, by the specification: minute by minute back from it,
 * the first that `matches` holds (searched at most a week back, which every cron of these runs that matches at all
 * holds a minute of).
 */
const latestByMinutes = (cron: den.Cron, minuteMillis: number): den.Latest => {
	for (let at = minuteMillis; at > minuteMillis - 7 * 24 * 60 * 60_000; at -= 60_000) {
		if (den.matches(cron, at)) {
			return { tag: "At", atMillis: at }
		}
	}
	return { tag: "Never" }
}

/**
 * A run of ticks over a schedule of two members, against a request relation keyed by (instant, member) that inserts
 * only a key it does not hold, as den's scheduled root does: each tick's request is the latest match the minute-by-minute
 * specification finds, and the relation ends holding each expected instant's members once, each written once.
 */
export const tickRunRequestsEachInstantOnce = (run: (typeof tickRuns)[number]) =>
	Effect.gen(function* () {
		const held = new Set<string>()
		const writes: Array<string> = []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
		const schedule: den.Schedule<"writer", never> = {
=======
		const schedule: den.Schedule<typeof who, never> = {
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			root: "Window",
			cron: run.cron,
			members: ["a", "b"],
			request: (at, member) => () =>
				Effect.sync(() => {
					const key = `${DateTime.formatIso(DateTime.makeUnsafe(at))} ${member}`
					if (!held.has(key)) {
						held.add(key)
						writes.push(key)
					}
				})
		}
		for (const tick of run.ticks) {
			assert.deepEqual(
				den.latest(run.cron, millisOf(tick)),
				latestByMinutes(run.cron, millisOf(tick)),
				`${run.name}: the latest match at or before ${tick} is the specification's`
			)
			yield* den.tick([schedule], who, millisOf(tick), 1000).pipe(Deadline.within("1 minute"))
		}
		assert.deepEqual(
			writes,
			Arr.flatMap(run.requested, (iso) => [
				`${DateTime.formatIso(DateTime.makeUnsafe(iso))} a`,
				`${DateTime.formatIso(DateTime.makeUnsafe(iso))} b`
			]),
			`${run.name}: each instant's members written once, in order`
		)
	})

/** The tasks a drained flow starts with: none, one, three. */
export const drainSizes = [[], ["t1"], ["t1", "t2", "t3"]] as const

/** A flow of one kind over `tasks`, each due until it ends done on its first claim, its handler recording each run. */
const pendingFlow = (tasks: ReadonlyArray<string>) => {
	const pending = new Set<string>(tasks)
	const runs: Array<string> = []
	const kind: den.KindPrograms<
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
		"writer",
=======
		typeof who,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		{ readonly n: number },
		{ readonly n: number },
		den.Bare,
		never
	> = {
		expired: () => Effect.succeed({ tag: "Clear" } as const),
		next: () =>
			Effect.sync(() =>
				Option.match(Arr.head(Arr.fromIterable(pending)), {
					onNone: (): den.Next<{ readonly n: number }> => ({ tag: "Idle" }),
					onSome: (task): den.Next<{ readonly n: number }> => ({
						tag: "Due",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
						task: { root: "r", task, input: { n: 1 } }
=======
						task: { root: bytesOf("r"), task: bytesOf(task), input: { n: 1 } }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					})
				})
			),
		done: (attempt) => () =>
			Effect.sync(() => {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
				pending.delete(attempt.task)
=======
				pending.delete(textOf(attempt.task))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				return { tag: "ended", how: "done" } as const
			}),
		failed: () => () => Effect.succeed({ tag: "ended", how: "failed" } as const)
	}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
	const flow: den.Flow<"writer", { readonly Step: typeof kind }, never> = {
		kinds: { Step: kind },
		claim: () => () =>
			Effect.succeed({ tag: "claimed", attempt: "a0", untilMillis: leaseMillis } as const),
=======
	const flow: den.Flow<typeof who, { readonly Step: typeof kind }, never> = {
		kinds: { Step: kind },
		claim: () => () =>
			Effect.succeed({ tag: "claimed", attempt: bytesOf("a0"), untilMillis: leaseMillis } as const),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		requeue: (_a, how) => () => Effect.succeed({ tag: "ended", how } as const),
		spend: () => () => Effect.succeed({ tag: "ended", how: "spent" } as const),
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
					runs.push(task.task)
=======
					runs.push(textOf(task.task))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					return { tag: "Done", output: { n: input.n } } as const
				})
		}
	})
	return { flow, bound, runs }
}

/**
 * A wake rung twice for a flow of one kind whose `n` due tasks each end done on their first claim runs each once: the
 * first wake's drain ends after the pass that found nothing (n > 0 takes two passes, none one), and the duplicate wake
 * finds nothing.
 */
export const drainRunsEachTaskOnce = (tasks: (typeof drainSizes)[number]) =>
	Effect.gen(function* () {
		const n = tasks.length
		const { flow, bound, runs } = pendingFlow(tasks)
		const bell = den.inProcess({
			Flow: (minuteMillis: number) =>
				den.wake(flow, bound, who, minuteMillis, 1000).pipe(Deadline.within("1 day"))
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

/**
 * A drain's bound is its caller's deadline, never a count: under a deadline shorter than one lease it claims nothing and
 * leaves every task due; under one that holds every lease it runs every task.
 */
export const drainDeadlines = [
	{ name: "shorter than one lease", deadlineMillis: leaseMillis - 1, runs: 0 },
	{ name: "holding every lease", deadlineMillis: leaseMillis * 10, runs: 3 }
] as const

/** A drain of three due tasks under a case's deadline runs exactly the tasks the deadline holds a lease for. */
export const drainEndsAtItsDeadline = (c: (typeof drainDeadlines)[number]) =>
	Effect.gen(function* () {
		const { flow, bound, runs } = pendingFlow(["t1", "t2", "t3"])
		yield* den
			.drain(flow, bound, who, 1000)
			.pipe(Deadline.within(Duration.millis(c.deadlineMillis)))
		assert.equal(runs.length, c.runs, `a deadline ${c.name} runs ${String(c.runs)} tasks`)
	}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped)
