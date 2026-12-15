/**
 * den's runtime: the typed binding of a flow's task handlers to the programs den generates for it (compiler/den,
 * Den.Lower.Programs), the one ledger of its tasks. A flow's manifest (`Flow`) is what `grizzle generate` emits
 * for it into the generated module: per kind its due query, its done and failed ends (one program per output or failure
 * arm, chosen by the ending's tag), and its lease; and the flow's fixed programs. This module drives them:
 *
 * - `housekeep` lapses the claims whose lease passed (each kind's `expired`, then `lapse` each), admits pending requests
 *   and starts the finishes of settled groups, each once per call; its own cadence, never inside a worker's claiming loop.
 * - `work` claims a kind's due tasks one at a time, each the next due task (`next`), until none is due or the caller's
 *   deadline cannot hold one more lease; it claims each under a holder minted for that claim (a SHA-256 of
 *   32 random bytes: a holder is the claim's, never the worker's), runs its handler under a deadline its lease bounds,
 *   and ends the attempt as the handler's ending says: done or failed through the kind's ends, later or transient as a
 *   requeue, a defect or a deadline passed as spent. A claim another holder holds, a resulted task, or one not yet due
 *   is skipped; a commit whose outcome is unknown is never run again (the lapse returns the task if it did not land).
 *
 * Every handler is the app's: its external effects are at least once, keyed by the task's (root, task), never by its
 * attempt; den's own rows and the app's rows a commit writes through its program are exactly once.
 */

import { Array as Arr, Clock, DateTime, Duration, Effect, Option, Record as Rec } from "effect"
import { Hex } from "effect/encoding"
import { Deadline, remaining } from "#run/deadline.ts"
import type { CommitUnknown, ReadError, Refused, WriteError } from "#run/errors.ts"
import type { RefusalKeys } from "#run/errors.ts"
import type { Principal } from "#run/principal.ts"

/** A task, by its root and its own digest (hex): stable across its attempts. */
export interface TaskRef {
	readonly root: string
	readonly task: string
}

/** One attempt of a task, as its claim names it, and the holder that claimed it. */
export interface Attempt extends TaskRef {
	readonly attempt: string
	readonly holder: string
}

/** A due task of a kind, with its input. */
export interface DueTask<In> extends TaskRef {
	readonly input: In
}

/**
 * A kind's next due, unclaimed, unresulted task, or that it has none. A worker claims and runs one task at a time, so it
 * reads exactly the task it claims next: a longer read would be stale by the time the worker reached the rest (other
 * workers claim them), so no count bounds a pass.
 */
export type Next<In> =
	| { readonly tag: "Due"; readonly task: DueTask<In> }
	| { readonly tag: "Idle" }

/** The next claim whose lease passed and that no end ended, or that none is left. */
export type Lapsable =
	| { readonly tag: "Expired"; readonly attempt: AttemptRef }
	| { readonly tag: "Clear" }

/**
 * What a claim came to, one arm per outcome den's claim program answers (its read-back channels and its expected
 * conflict, each tag the Desc's name): this holder's claim until `untilMillis` (epoch milliseconds); another holder's
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
 * live claim; the task already resulted; the task not due before `dueMillis`; a concurrent claim of the same attempt; or
 * no seat of a resource the kind holds is free (resourceBusy: the claim took no slot and wrote nothing).
=======
 * live claim; the task already resulted; the task not due before `dueMillis`; or no seat of a resource the kind holds is
 * free (resourceBusy: another root's claim took the last seat first, and this claim was rolled back whole).
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * live claim; the task already resulted; the task not due before `dueMillis`; or no seat of a resource the kind holds is
 * free (resourceBusy: another root's claim took the last seat first, and this claim was rolled back whole).
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
 */
export type ClaimOutcome =
	| { readonly tag: "claimed"; readonly attempt: string; readonly untilMillis: number }
	| { readonly tag: "held" }
	| { readonly tag: "resulted" }
	| { readonly tag: "due"; readonly dueMillis: number }
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	| { readonly tag: "alreadyClaimed" }
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
	| { readonly tag: "resourceBusy" }

/**
 * What an end program came to, one arm per outcome den's end programs answer (each tag the Desc's name): this call
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
 * ended the attempt `how`; another call ended it first; or this holder's lease had passed, so the end wrote nothing.
=======
 * ended the attempt `how`, or this holder's lease had passed, so the end wrote nothing.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * ended the attempt `how`, or this holder's lease had passed, so the end wrote nothing.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
 */
export type EndOutcome =
	| {
			readonly tag: "ended"
			readonly how: "done" | "failed" | "spent" | "transient" | "later" | "lapsed"
	  }
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	| { readonly tag: "alreadyEnded" }
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
	| { readonly tag: "leaseLost" }

/** A task's handler's ending: its output, its failure, or a requeue after `delayMillis`. */
export type Ending<Out, Fail> =
	| { readonly tag: "Done"; readonly output: Out }
	| { readonly tag: "Failed"; readonly failure: Fail }
	| { readonly tag: "Later"; readonly delayMillis: number }
	| { readonly tag: "Transient"; readonly delayMillis: number }

/** A kind that fails with no value: its failure is this one value. */
export const bare = { tag: "Bare" } as const
export type Bare = typeof bare

/** What a handler sees of its task: its identity and attempt, and when its lease passes (epoch milliseconds). */
export interface TaskContext extends TaskRef {
	readonly attempt: string
	readonly untilMillis: number
}

/** A program call as the flow's writer `R`, in the environment `Env` its calls run in (a session and a deadline). */
type Call<R extends string, A, E, Env> = (who: Principal<string, R>) => Effect.Effect<A, E, Env>

/** One task kind's programs, as the generated module states them. */
export interface KindPrograms<R extends string, In, Out, Fail, Env> {
	/** The kind's next due task (`Next`). */
	readonly next: Call<R, Next<In>, ReadError, Env>
	/** The kind's next claim whose lease passed (`Lapsable`): a walk of its live claims by (kind, lease). */
	readonly expired: Call<R, Lapsable, ReadError, Env>
	/** The attempt ended done with `output` (the commit program of its arm). */
	readonly done: (
		attempt: Attempt,
		output: Out
	) => Call<R, EndOutcome, WriteError<RefusalKeys>, Env>
	/** The attempt ended failed with `failure` (FailAttempt, or the fail program of its arm). */
	readonly failed: (
		attempt: Attempt,
		failure: Fail
	) => Call<R, EndOutcome, WriteError<RefusalKeys>, Env>
}

/** Any kind of a flow, whatever its payloads (its ends take what its own kind declares). */
export type AnyKind<R extends string, Env> = KindPrograms<R, unknown, never, never, Env>

<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
/** What an admission pass came to: its requests admitted, or a seat a concurrent pass took first (retried next pass). */
export type AdmitOutcome = { readonly tag: "admitted" } | { readonly tag: "seatTaken" }
=======
/** What an admission pass came to: its requests admitted (admissions serialize, so no seat is ever met). */
export type AdmitOutcome = { readonly tag: "admitted" }
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
/** What an admission pass came to: its requests admitted (admissions serialize, so no seat is ever met). */
export type AdmitOutcome = { readonly tag: "admitted" }
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395

/** A flow's manifest: its kinds' programs, and its fixed programs. */
export interface Flow<
	R extends string,
	Kinds extends Readonly<Record<string, AnyKind<R, Env>>>,
	Env
> {
	readonly kinds: Kinds
	readonly claim: (
		task: TaskRef,
		holder: string,
		leaseMillis: number
	) => Call<R, ClaimOutcome, WriteError<RefusalKeys>, Env>
	readonly requeue: (
		attempt: Attempt,
		how: "transient" | "later",
		delayMillis: number
	) => Call<R, EndOutcome, WriteError<RefusalKeys>, Env>
	readonly spend: (attempt: Attempt) => Call<R, EndOutcome, WriteError<RefusalKeys>, Env>
	readonly lapse: (attempt: AttemptRef) => Call<R, EndOutcome, WriteError<RefusalKeys>, Env>
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	/** Admits pending requests: `seatTaken` when a concurrent admission took a seat first, retried next pass. */
=======
	/** Admits pending requests; admissions serialize on their lock group, so none meets another's seat. */
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	/** Admits pending requests; admissions serialize on their lock group, so none meets another's seat. */
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
	readonly admit: Call<R, AdmitOutcome, WriteError<RefusalKeys>, Env>
	readonly finishGroups: Call<R, void, WriteError<RefusalKeys>, Env>
	/** Each scheduled root kind of the flow (`tick`). */
	readonly schedules: ReadonlyArray<Schedule<R, Env>>
}

/** An attempt by its task and attempt digest, whoever holds it. */
export interface AttemptRef extends TaskRef {
	readonly attempt: string
}

type InOf<K> = K extends KindPrograms<infer _R, infer In, infer _O, infer _F, infer _E> ? In : never
type OutOf<K> =
	K extends KindPrograms<infer _R, infer _I, infer Out, infer _F, infer _E> ? Out : never
type FailOf<K> =
	K extends KindPrograms<infer _R, infer _I, infer _O, infer Fail, infer _E> ? Fail : never

/** A kind's handler: its task's input and context to its ending, under the app's services `R`. */
export interface Handler<In, Out, Fail, S> {
	/** How long one claim holds the task: more than the handler's longest run and its commit. */
	readonly leaseMillis: number
	/** What the commit keeps of the lease: the handler's deadline is the lease's end less this. */
	readonly headroomMillis: number
	readonly run: (input: In, task: TaskContext) => Effect.Effect<Ending<Out, Fail>, ReadError, S>
	/**
	 * What the attempt fails with when an app law refuses its done commit (a refusal the commit's program does not
	 * expect): the attempt alone is ended failed through the kind's fail end, and no other
	 * attempt is touched. A kind that fails with no value answers `bare`.
	 */
	readonly refused: (refusal: Refused) => Fail
}

/** One handler per kind of the flow, keyed by kind: none missing, none twice, each typed by its kind. */
export type Handlers<Kinds, S> = {
	readonly [Name in keyof Kinds]: Handler<
		InOf<Kinds[Name]>,
		OutOf<Kinds[Name]>,
		FailOf<Kinds[Name]>,
		S
	>
}

/** A deadline of `millis` for one program call. */
/**
 * A deadline for one program call: `millis` from now, or the caller's deadline if it comes first, so no call outlives
 * the bound its caller holds.
 */
const callWithin =
	(millis: number) =>
	<A, E, R>(self: Effect.Effect<A, E, R>): Effect.Effect<A, E, Exclude<R, Deadline> | Deadline> =>
		Effect.flatMap(remaining, (left) =>
			Deadline.within(Duration.min(left, Duration.millis(millis)))(self)
		)

/** A holder for one claim: 32 random bytes as hex, the claim's own. */
const mintHolder: Effect.Effect<string> = Effect.map(
	Effect.sync(() => crypto.getRandomValues(new Uint8Array(32))),
	Hex.encode
)

/** What one task of a `work` call came to. */
export type Worked =
	| { readonly tag: "Skipped"; readonly claim: Exclude<ClaimOutcome, { readonly tag: "claimed" }> }
	| { readonly tag: "Ended"; readonly end: EndOutcome }
	| { readonly tag: "Refused"; readonly refusal: Refused; readonly end: EndOutcome }
	| { readonly tag: "Unknown"; readonly unknown: CommitUnknown }

/**
 * Works `kind` until none of its tasks is due: each the next due task (`next`), claimed, run and ended, one after
 * another, while the caller's deadline holds one more lease (a task it cannot hold is left for the next wake). A call's failures that are the
 * database's (unavailable, stale) fail the pass; a commit whose outcome is unknown is reported, never retried.
 */
export const work = <R extends string, In, Out, Fail, Env, S>(
	flow: Flow<R, Readonly<Record<string, AnyKind<R, Env>>>, Env>,
	programs: KindPrograms<R, In, Out, Fail, Env>,
	handler: Handler<In, Out, Fail, S>,
	who: Principal<string, R>,
	callMillis: number
): Effect.Effect<
	ReadonlyArray<Worked>,
	WriteError<RefusalKeys>,
	Exclude<Env, Deadline> | Deadline | S
> => {
	const one = (task: DueTask<In>) =>
		Effect.gen(function* () {
			const holder = yield* mintHolder
			const claimed = yield* callWithin(callMillis)(
				flow.claim(task, holder, handler.leaseMillis)(who)
			)
			if (claimed.tag !== "claimed") {
				return { tag: "Skipped", claim: claimed } satisfies Worked
			}
			const attempt: Attempt = {
				root: task.root,
				task: task.task,
				attempt: claimed.attempt,
				holder
			}
			const now = yield* Clock.currentTimeMillis
			const budget = Math.max(0, claimed.untilMillis - handler.headroomMillis - now)
			const ran = yield* handler
				.run(task.input, {
					root: task.root,
					task: task.task,
					attempt: claimed.attempt,
					untilMillis: claimed.untilMillis
				})
				.pipe(Effect.timeout(Duration.millis(budget)), Effect.exit)
			const ended = (call: Call<R, EndOutcome, WriteError<RefusalKeys>, Env>) =>
				callWithin(callMillis)(call(who)).pipe(Effect.map((end): Worked => ({ tag: "Ended", end })))
			const outcome =
				ran._tag === "Failure"
					? ended(flow.spend(attempt))
					: ran.value.tag === "Done"
						? ended(programs.done(attempt, ran.value.output)).pipe(
								Effect.catchTag("Refused", (refusal) =>
									callWithin(callMillis)(
										programs.failed(attempt, handler.refused(refusal))(who)
									).pipe(Effect.map((end): Worked => ({ tag: "Refused", refusal, end })))
								)
							)
						: ran.value.tag === "Failed"
							? ended(programs.failed(attempt, ran.value.failure))
							: ended(
									flow.requeue(
										attempt,
										ran.value.tag === "Later" ? "later" : "transient",
										ran.value.delayMillis
									)
								)
			return yield* outcome.pipe(
				Effect.catchTag("CommitUnknown", (unknown) =>
					Effect.succeed<Worked>({ tag: "Unknown", unknown })
				)
			)
		})
	return Effect.gen(function* () {
		const worked: Array<Worked> = []
		for (;;) {
			const left = yield* remaining
			if (Duration.toMillis(left) < handler.leaseMillis) return worked
			const next = yield* callWithin(callMillis)(programs.next(who))
			if (next.tag === "Idle") return worked
			const done = yield* one(next.task)
			worked.push(done)
		}
	})
}

/** What one housekeeping pass came to: each expired claim's lapse, and the admission. */
export interface Housekept {
	readonly lapsed: ReadonlyArray<EndOutcome>
	readonly admitted: AdmitOutcome
}

/**
 * One housekeeping pass: lapse every expired claim, kind by kind and one at a time, admit pending requests, start
 * settled finishes.
 */
export const housekeep = <
	R extends string,
	Kinds extends Readonly<Record<string, AnyKind<R, Env>>>,
	Env
>(
	flow: Flow<R, Kinds, Env>,
	who: Principal<string, R>,
	callMillis: number
): Effect.Effect<Housekept, WriteError<RefusalKeys>, Exclude<Env, Deadline> | Deadline> =>
	Effect.gen(function* () {
		const lapsed: Array<EndOutcome> = []
		for (const kind of Rec.values(flow.kinds)) {
			for (;;) {
				const expired = yield* callWithin(callMillis)(kind.expired(who))
				if (expired.tag === "Clear") break
				const lapse = yield* callWithin(callMillis)(flow.lapse(expired.attempt)(who))
				lapsed.push(lapse)
			}
		}
		const admitted = yield* callWithin(callMillis)(flow.admit(who))
		yield* callWithin(callMillis)(flow.finishGroups(who))
		return { lapsed, admitted }
	})

/**
 * A cron schedule (UTC), as den states it: each field the set of values it matches, a bitmask whose bit `v` is value
 * `v` (minutes 0-59, hours 0-23, days of month 1-31, months 1-12, days of week 0-6, Sunday 0); "every value" is the
 * full mask. A moment matches when every field holds its value (so a schedule restricting both its days of month and of
 * week matches the days both hold).
 */
export interface Cron {
	readonly minute: bigint
	readonly hour: bigint
	readonly dayOfMonth: bigint
	readonly month: bigint
	readonly dayOfWeek: bigint
}

/** A scheduled root kind: its request, called for each member at every minute its cron matches. */
export interface Schedule<R extends string, Env> {
	readonly root: string
	readonly cron: Cron
	readonly members: readonly [string, ...Array<string>]
	/**
	 * Requests the root keyed by (`atMillis`, the latest minute its cron matched; `member`): a key already held is a
	 * replay.
	 */
	readonly request: (
		atMillis: number,
		member: string
	) => Call<R, void, WriteError<RefusalKeys>, Env>
}

const holds = (mask: bigint, value: number): boolean => ((mask >> BigInt(value)) & 1n) === 1n

/** Whether `cron` matches the UTC minute starting at `minuteMillis`. */
export const matches = (cron: Cron, minuteMillis: number): boolean => {
	const at = DateTime.toPartsUtc(DateTime.makeUnsafe(minuteMillis))
	return (
		holds(cron.minute, at.minute) &&
		holds(cron.hour, at.hour) &&
		holds(cron.dayOfMonth, at.day) &&
		holds(cron.month, at.month) &&
		holds(cron.dayOfWeek, at.weekDay)
	)
}

/**
 * The years after which the Gregorian calendar repeats exactly, weekdays included: every (month, day of month, day of
 * week) a cron can match recurs within one cycle, so a cron with no matching minute in the cycle before a moment
 * matches none.
 *
 * @limitKind derived
 * @owner den's scheduler (packages/run/src/den.ts, `latest`)
 * @unit years
 * @scope one `latest` search, back from its moment
 * @guards searching back forever for a cron no date satisfies (day 31 of February)
 * @origin the Gregorian cycle: 400 years are 146,097 days, a whole number of weeks (20,871)
 */
const gregorianCycleYears = 400

/** The days from 1970-01-01 to the civil date (proleptic Gregorian, UTC), by H. Hinnant's days_from_civil. */
const daysFromCivil = (year: number, month: number, day: number): number => {
	const y = month <= 2 ? year - 1 : year
	const era = Math.floor(y / 400)
	const yearOfEra = y - era * 400
	const dayOfYear = Math.floor((153 * (month > 2 ? month - 3 : month + 9) + 2) / 5) + day - 1
	const dayOfEra =
		yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear
	return era * 146_097 + dayOfEra - 719_468
}

const isLeap = (year: number): boolean => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0

const daysIn = (year: number, month: number): number =>
	month === 2
		? isLeap(year)
			? 29
			: 28
		: month === 4 || month === 6 || month === 9 || month === 11
			? 30
			: 31

/** The latest minute a cron matches at or before a moment, or that it matches none (no date satisfies it). */
export type Latest = { readonly tag: "At"; readonly atMillis: number } | { readonly tag: "Never" }

/**
 * The latest UTC minute at or before `minuteMillis` that `cron` matches: each field searched downward from the moment's
 * own value (and from the field's last value once a larger field has stepped back), so the first match found is the
 * latest. Its work is the matching values it passes, never the minutes between.
 */
export const latest = (cron: Cron, minuteMillis: number): Latest => {
	const now = DateTime.toPartsUtc(DateTime.makeUnsafe(minuteMillis))
	for (let year = now.year; year > now.year - gregorianCycleYears; year--) {
		const thisYear = year === now.year
		for (let month = thisYear ? now.month : 12; month >= 1; month--) {
			if (!holds(cron.month, month)) continue
			const thisMonth = thisYear && month === now.month
			for (let day = thisMonth ? now.day : daysIn(year, month); day >= 1; day--) {
				const days = daysFromCivil(year, month, day)
				if (!holds(cron.dayOfMonth, day) || !holds(cron.dayOfWeek, (((days + 4) % 7) + 7) % 7))
					continue
				const thisDay = thisMonth && day === now.day
				for (let hour = thisDay ? now.hour : 23; hour >= 0; hour--) {
					if (!holds(cron.hour, hour)) continue
					for (let minute = thisDay && hour === now.hour ? now.minute : 59; minute >= 0; minute--) {
						if (holds(cron.minute, minute)) {
							return { tag: "At", atMillis: ((days * 24 + hour) * 60 + minute) * 60_000 }
						}
					}
				}
			}
		}
	}
	return { tag: "Never" }
}

/**
 * One scheduler tick at the UTC minute starting at `minuteMillis`: each schedule requests its root once per member at
 * the latest minute at or before it that its cron matches, so a minute no tick ran (a missed wake, a deployment going
 * live after it) is requested by the next tick. A scheduled root is keyed by (instant, member), so a request of a key
 * already requested is den's identical replay and writes nothing: every later tick, two schedulers or a restart request
 * nothing twice.
 */
export const tick = <R extends string, Env>(
	schedules: ReadonlyArray<Schedule<R, Env>>,
	who: Principal<string, R>,
	minuteMillis: number,
	callMillis: number
): Effect.Effect<number, WriteError<RefusalKeys>, Exclude<Env, Deadline> | Deadline> => {
	const due: ReadonlyArray<readonly [Schedule<R, Env>, number, string]> = Arr.flatMap(
		schedules,
		(s: Schedule<R, Env>): ReadonlyArray<readonly [Schedule<R, Env>, number, string]> => {
			const at = latest(s.cron, minuteMillis)
			return at.tag === "Never"
				? []
				: Arr.map(s.members, (member): readonly [Schedule<R, Env>, number, string] => [
						s,
						at.atMillis,
						member
					])
		}
	)
	return Effect.map(
		Effect.forEach(due, ([s, atMillis, member]) =>
			callWithin(callMillis)(s.request(atMillis, member)(who))
		),
		(requested) => requested.length
	)
}

/** One kind's programs bound to its handler: a pass of its due tasks (`work`). */
export interface Worker<R extends string, Env, S> {
	readonly kind: string
	readonly pass: (
		who: Principal<string, R>,
		callMillis: number
	) => Effect.Effect<
		ReadonlyArray<Worked>,
		WriteError<RefusalKeys>,
		Exclude<Env, Deadline> | Deadline | S
	>
}

/**
 * A kind's handler as its programs take it. `Handlers<Kinds, S>` maps each kind to the handler of exactly that kind's
 * input, output and failure, so the handler a kind's key finds is that kind's: the one site this pairing, which
 * TypeScript cannot follow through a record's entries, is asserted.
 */
const handlerOf = <S>(handler: unknown): Handler<unknown, never, never, S> =>
	handler as Handler<unknown, never, never, S>

/** Each kind of `flow` bound to its handler: one handler a kind, none missing, none twice, each typed by its kind. */
export const workers = <
	R extends string,
	Kinds extends Readonly<Record<string, AnyKind<R, Env>>>,
	Env,
	S
>(
	flow: Flow<R, Kinds, Env>,
	handlers: Handlers<NoInfer<Kinds>, S>
): ReadonlyArray<Worker<R, Env, S>> =>
	Arr.map(Rec.toEntries(flow.kinds), ([kind, programs]): Worker<R, Env, S> => ({
		kind,
		pass: (who, callMillis) =>
			Option.match(Rec.get(handlers, kind), {
				onNone: () => Effect.die(`den: flow kind ${kind} has no handler`),
				onSome: (handler) => work(flow, programs, handlerOf<S>(handler), who, callMillis)
			})
	}))

/** What a drain came to: how many passes it ran, and every task each pass worked. */
export interface Drained {
	readonly passes: number
	readonly worked: ReadonlyArray<Worked>
}

/**
 * Runs `flow` until it has nothing due: each pass housekeeps (lapses, admits, starts settled finishes) and works every
 * kind until none is due, and a pass that claims no task and lapses no claim ends the drain, as does the caller's
 * deadline passing: its bound is that deadline, never a count. A task due later (a requeue's delay) is left
 * for a later drain: den's due is the database's clock, never this one. It runs a flow to its end in one process (a
 * script, a test).
 */
export const drain = <
	R extends string,
	Kinds extends Readonly<Record<string, AnyKind<R, Env>>>,
	Env,
	S
>(
	flow: Flow<R, Kinds, Env>,
	bound: ReadonlyArray<Worker<R, Env, S>>,
	who: Principal<string, R>,
	callMillis: number
): Effect.Effect<Drained, WriteError<RefusalKeys>, Exclude<Env, Deadline> | Deadline | S> =>
	Effect.gen(function* () {
		const worked: Array<Worked> = []
		let passes = 0
		let busy = true
		while (busy) {
			const left = yield* remaining
			if (!Duration.isGreaterThan(left, Duration.zero)) break
			const kept = yield* housekeep(flow, who, callMillis)
			const passed = yield* Effect.forEach(bound, (w) => w.pass(who, callMillis))
			const pass = Arr.flatten(passed)
			passes += 1
			worked.push(...pass)
			busy = kept.lapsed.length > 0 || Arr.some(pass, (w) => w.tag !== "Skipped")
		}
		return { passes, worked }
	})

/** A wake: a hint that the flow named `flow` may have work at the UTC minute `minuteMillis` (its schedules included). */
export interface Wake<F extends string> {
	readonly flow: F
	readonly minuteMillis: number
}

/** What one wake came to: the schedules' requests it made, and its drain. */
export interface Woken {
	readonly requested: number
	readonly drained: Drained
}

/**
 * One wake's work for `flow` at the UTC minute `minuteMillis`, what a host's queue consumer or cron hook calls for a
 * wake of this flow (the wake's flow chooses the flow, so a wake runs no other): the flow's schedules ticked for that
 * minute, then a drain (housekeeping and every kind's due work) until nothing is due. A wake is a hint: what runs is
 * what the database holds due, so a lost wake delays work until the next and a duplicate one finds nothing more to do
 * (a schedule's request of a key already requested is den's identical replay; a claim is the task's once).
 */
export const wake = <
	R extends string,
	Kinds extends Readonly<Record<string, AnyKind<R, Env>>>,
	Env,
	S
>(
	flow: Flow<R, Kinds, Env>,
	bound: ReadonlyArray<Worker<R, Env, S>>,
	who: Principal<string, R>,
	minuteMillis: number,
	callMillis: number
): Effect.Effect<Woken, WriteError<RefusalKeys>, Exclude<Env, Deadline> | Deadline | S> =>
	Effect.gen(function* () {
		const requested = yield* tick(flow.schedules, who, minuteMillis, callMillis)
		const drained = yield* drain(flow, bound, who, callMillis)
		return { requested, drained }
	})

/** The UTC minute starting at or before `millis`. */
export const minuteOf = (millis: number): number => millis - (millis % 60_000)

/** Each flow's wake, by its name: a wake of a flow is served by that flow's alone. */
export type Serves<F extends string, A, E, R> = {
	readonly [K in F]: (minuteMillis: number) => Effect.Effect<A, E, R>
}

/**
 * The in-process wake, for tests and scripts: every wake rung is delivered, in order, to
 * its own flow's serve, until none is left. A host instead rings its queue (den-queue.ts) and its consumer delivers
 * each wake the same way on whichever instance consumes it.
 */
export const inProcess = <F extends string, A, E, R>(serves: Serves<F, A, E, R>) => {
	const rung: Array<Wake<F>> = []
	return {
		ring: (w: Wake<F>): Effect.Effect<void> => Effect.sync(() => void rung.push(w)),
		deliverAll: Effect.gen(function* () {
			const served: Array<A> = []
			while (rung.length > 0) {
				const batch = rung.splice(0)
				const delivered = yield* Effect.forEach(batch, (w) => serves[w.flow](w.minuteMillis))
				served.push(...delivered)
			}
			return served
		})
	}
}
