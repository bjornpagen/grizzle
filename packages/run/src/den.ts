/**
 * den's runtime: the typed binding of a flow's task handlers to the programs den generates for it
 * (Den.Lower.Programs), the one ledger of its tasks. A flow's manifest (`Flow`) is what `grizzle generate` emits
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

import {
	Array as Arr,
	Clock,
	Data,
	DateTime,
	Duration,
	Effect,
	Option,
	Record as Rec
} from "effect"
import { Deadline, remaining } from "#run/deadline.ts"
import type { WakeService } from "#run/den-wake.ts"
import {
	CommitUnknown,
	type ReadError,
	type RefusalKeys,
	type Refused,
	type WriteError
} from "#run/errors.ts"
import type { Principal } from "#run/principal.ts"
import type { Load, Read, Write } from "#run/program.ts"
import { type DocumentOutcome, type LoadOutcome, load, read, write } from "#run/run.ts"
import type { CopyDb, QueryDb } from "#run/session.ts"
import * as wire from "#run/wire.ts"

/** A task, by its root and its own digest (SHA-256, as the programs hold them): stable across its attempts. */
export interface TaskRef {
	readonly root: Uint8Array
	readonly task: Uint8Array
}

/** One attempt of a task, as its claim names it, and the holder that claimed it. */
export interface Attempt extends TaskRef {
	readonly attempt: Uint8Array
	readonly holder: Uint8Array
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
 * live claim; the task already resulted; the task not due before `dueMillis`; or no seat of a resource the kind holds is
 * free (resourceBusy: another root's claim took the last seat first, and this claim was rolled back whole).
 */
export type ClaimOutcome =
	| { readonly tag: "claimed"; readonly attempt: Uint8Array; readonly untilMillis: number }
	| { readonly tag: "held" }
	| { readonly tag: "resulted" }
	| { readonly tag: "due"; readonly dueMillis: number }
	| { readonly tag: "resourceBusy" }

/**
 * What an end program came to, one arm per outcome den's end programs answer (each tag the Desc's name): this call
 * ended the attempt `how`, or this holder's lease had passed, so the end wrote nothing.
 */
export type EndOutcome =
	| { readonly tag: "ended"; readonly how: EndHow }
	| { readonly tag: "leaseLost" }

/** How an attempt ended, each value den's own enumeration names. */
export type EndHow = "done" | "failed" | "fenced" | "lapsed" | "later" | "spent" | "transient"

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
	readonly attempt: Uint8Array
	readonly untilMillis: number
}

/** A program call as the flow's writer `W` (its principal, login and role), in the environment `Env` its calls run in (a session and a deadline). */
type Call<W extends Principal<string, string>, A, E, Env> = (who: W) => Effect.Effect<A, E, Env>

/** One task kind's programs, as the generated module states them. */
export interface KindPrograms<W extends Principal<string, string>, In, Out, Fail, Env> {
	/** The kind's next due task (`Next`). */
	readonly next: Call<W, Next<In>, ReadError, Env>
	/** The kind's next claim whose lease passed (`Lapsable`): a walk of its live claims by (kind, lease). */
	readonly expired: Call<W, Lapsable, ReadError, Env>
	/** The attempt ended done with `output` (the commit program of its arm). */
	readonly done: (
		attempt: Attempt,
		output: Out
	) => Call<W, EndOutcome, WriteError<RefusalKeys>, Env>
	/** The attempt ended failed with `failure` (FailAttempt, or the fail program of its arm). */
	readonly failed: (
		attempt: Attempt,
		failure: Fail
	) => Call<W, EndOutcome, WriteError<RefusalKeys>, Env>
}

/** Any kind of a flow, whatever its payloads (its ends take what its own kind declares). */
export type AnyKind<W extends Principal<string, string>, Env> = KindPrograms<
	W,
	unknown,
	never,
	never,
	Env
>

/** What an admission pass came to: its requests admitted (admissions serialize, so no seat is ever met). */
export type AdmitOutcome = { readonly tag: "admitted" }

/** A flow's manifest: its kinds' programs, and its fixed programs. */
export interface Flow<
	W extends Principal<string, string>,
	Kinds extends Readonly<Record<string, AnyKind<W, Env>>>,
	Env
> {
	readonly kinds: Kinds
	readonly claim: (
		task: TaskRef,
		holder: Uint8Array,
		leaseMillis: number
	) => Call<W, ClaimOutcome, WriteError<RefusalKeys>, Env>
	readonly requeue: (
		attempt: Attempt,
		how: "transient" | "later",
		delayMillis: number
	) => Call<W, EndOutcome, WriteError<RefusalKeys>, Env>
	readonly spend: (attempt: Attempt) => Call<W, EndOutcome, WriteError<RefusalKeys>, Env>
	readonly lapse: (attempt: AttemptRef) => Call<W, EndOutcome, WriteError<RefusalKeys>, Env>
	/** Admits pending requests; admissions serialize on their lock group, so none meets another's seat. */
	readonly admit: Call<W, AdmitOutcome, WriteError<RefusalKeys>, Env>
	readonly finishGroups: Call<W, void, WriteError<RefusalKeys>, Env>
	/** Each scheduled root kind of the flow (`tick`). */
	readonly schedules: ReadonlyArray<Schedule<W, Env>>
}

/** An attempt by its task and attempt digest, whoever holds it. */
export interface AttemptRef extends TaskRef {
	readonly attempt: Uint8Array
}

type InOf<K> = K extends KindPrograms<infer _W, infer In, infer _O, infer _F, infer _E> ? In : never
type OutOf<K> =
	K extends KindPrograms<infer _W, infer _I, infer Out, infer _F, infer _E> ? Out : never
type FailOf<K> =
	K extends KindPrograms<infer _W, infer _I, infer _O, infer Fail, infer _E> ? Fail : never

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

/**
 * A deadline for one program call: `millis` from now, or the caller's deadline if it comes first, so no call outlives
 * the bound its caller holds.
 */
const callWithin = (
	millis: number
): (<A, E, R>(
	self: Effect.Effect<A, E, R>
) => Effect.Effect<A, E, Exclude<R, Deadline> | Deadline>) =>
	Deadline.clamp(Duration.millis(millis))

/** A holder for one claim: 32 random bytes, the claim's own. */
const mintHolder: Effect.Effect<Uint8Array> = Effect.sync(() =>
	crypto.getRandomValues(new Uint8Array(32))
)

/** Byte-for-byte equality of two digests (root, task, attempt). */
const sameBytes = (a: Uint8Array, b: Uint8Array): boolean => {
	if (a.length !== b.length) {
		return false
	}
	for (let i = 0; i < a.length; i++) {
		if (a[i] !== b[i]) {
			return false
		}
	}
	return true
}

/** Whether two task references name the same (root, task). */
const sameTask = (a: TaskRef, b: TaskRef): boolean =>
	sameBytes(a.root, b.root) && sameBytes(a.task, b.task)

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
export const work = <W extends Principal<string, string>, In, Out, Fail, Env, S>(
	flow: Flow<W, Readonly<Record<string, AnyKind<W, Env>>>, Env>,
	programs: KindPrograms<W, In, Out, Fail, Env>,
	handler: Handler<In, Out, Fail, S>,
	who: W,
	callMillis: number
): Effect.Effect<
	ReadonlyArray<Worked>,
	WriteError<RefusalKeys>,
	Exclude<Env, Deadline> | Deadline | S
> => {
	const one = (task: DueTask<In>) =>
		Effect.gen(function* () {
			const holder = yield* mintHolder
			const startedAt = yield* Clock.currentTimeMillis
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
			const afterClaim = yield* Clock.currentTimeMillis
			const budget = Math.max(
				0,
				handler.leaseMillis - handler.headroomMillis - Math.max(0, afterClaim - startedAt)
			)
			const ran = yield* handler
				.run(task.input, {
					root: task.root,
					task: task.task,
					attempt: claimed.attempt,
					untilMillis: claimed.untilMillis
				})
				.pipe(Effect.timeout(Duration.millis(budget)), Effect.exit)
			const ended = (call: Call<W, EndOutcome, WriteError<RefusalKeys>, Env>) =>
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
		let lastSkipped: Option.Option<TaskRef> = Option.none()
		for (;;) {
			const left = yield* remaining
			if (Duration.toMillis(left) < handler.leaseMillis) {
				return worked
			}
			const next = yield* callWithin(callMillis)(programs.next(who))
			if (next.tag === "Idle") {
				return worked
			}
			const done = yield* one(next.task)
			worked.push(done)
			if (done.tag === "Skipped") {
				if (Option.isSome(lastSkipped) && sameTask(lastSkipped.value, next.task)) {
					return worked
				}
				lastSkipped = Option.some(next.task)
			} else {
				lastSkipped = Option.none()
			}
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
	W extends Principal<string, string>,
	Kinds extends Readonly<Record<string, AnyKind<W, Env>>>,
	Env
>(
	flow: Flow<W, Kinds, Env>,
	who: W,
	callMillis: number
): Effect.Effect<Housekept, WriteError<RefusalKeys>, Exclude<Env, Deadline> | Deadline> =>
	Effect.gen(function* () {
		const lapsed: Array<EndOutcome> = []
		for (const kind of Rec.values(flow.kinds)) {
			for (;;) {
				const left = yield* remaining
				if (!Duration.isGreaterThan(left, Duration.zero)) {
					break
				}
				const expired = yield* callWithin(callMillis)(kind.expired(who))
				if (expired.tag === "Clear") {
					break
				}
				const lapse = yield* callWithin(callMillis)(flow.lapse(expired.attempt)(who))
				lapsed.push(lapse)
				if (lapse.tag !== "ended") {
					break
				}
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
export interface Schedule<W extends Principal<string, string>, Env> {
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
	) => Call<W, void, WriteError<RefusalKeys>, Env>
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
			if (!holds(cron.month, month)) {
				continue
			}
			const thisMonth = thisYear && month === now.month
			for (let day = thisMonth ? now.day : daysIn(year, month); day >= 1; day--) {
				const days = daysFromCivil(year, month, day)
				if (!holds(cron.dayOfMonth, day) || !holds(cron.dayOfWeek, (((days + 4) % 7) + 7) % 7)) {
					continue
				}
				const thisDay = thisMonth && day === now.day
				for (let hour = thisDay ? now.hour : 23; hour >= 0; hour--) {
					if (!holds(cron.hour, hour)) {
						continue
					}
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
export const tick = <W extends Principal<string, string>, Env>(
	schedules: ReadonlyArray<Schedule<W, Env>>,
	who: W,
	minuteMillis: number,
	callMillis: number
): Effect.Effect<number, WriteError<RefusalKeys>, Exclude<Env, Deadline> | Deadline> => {
	const due: ReadonlyArray<readonly [Schedule<W, Env>, number, string]> = Arr.flatMap(
		schedules,
		(s: Schedule<W, Env>): ReadonlyArray<readonly [Schedule<W, Env>, number, string]> => {
			const at = latest(s.cron, minuteMillis)
			return at.tag === "Never"
				? []
				: Arr.map(s.members, (member): readonly [Schedule<W, Env>, number, string] => [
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
export interface Worker<W extends Principal<string, string>, Env, S> {
	readonly kind: string
	readonly pass: (
		who: W,
		callMillis: number
	) => Effect.Effect<
		ReadonlyArray<Worked>,
		WriteError<RefusalKeys>,
		Exclude<Env, Deadline> | Deadline | S
	>
}

/**
 * A kind's handler as its programs take it. `Handlers<Kinds, S>` maps each kind to the handler of exactly that kind's
 * input, output and failure, so the handler a kind's key finds is that kind's: TypeScript cannot follow this pairing
 * through a record's entries.
 */
const provedHandler: <S>(
	handler: Handler<never, unknown, unknown, S>
) => asserts handler is Handler<unknown, never, never, S> = () => undefined

const handlerOf = <S>(
	handler: Handler<never, unknown, unknown, S>
): Handler<unknown, never, never, S> => {
	provedHandler(handler)
	return handler
}

/** Each kind of `flow` bound to its handler: one handler a kind, none missing, none twice, each typed by its kind. */
export const workers = <
	W extends Principal<string, string>,
	Kinds extends Readonly<Record<string, AnyKind<W, Env>>>,
	Env,
	S
>(
	flow: Flow<W, Kinds, Env>,
	handlers: Handlers<NoInfer<Kinds>, S>
): ReadonlyArray<Worker<W, Env, S>> =>
	Arr.map(Rec.toEntries(flow.kinds), ([kind, programs]): Worker<W, Env, S> => ({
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
	W extends Principal<string, string>,
	Kinds extends Readonly<Record<string, AnyKind<W, Env>>>,
	Env,
	S
>(
	flow: Flow<W, Kinds, Env>,
	bound: ReadonlyArray<Worker<W, Env, S>>,
	who: W,
	callMillis: number
): Effect.Effect<Drained, WriteError<RefusalKeys>, Exclude<Env, Deadline> | Deadline | S> =>
	Effect.gen(function* () {
		const worked: Array<Worked> = []
		let passes = 0
		let busy = true
		while (busy) {
			const left = yield* remaining
			if (!Duration.isGreaterThan(left, Duration.zero)) {
				break
			}
			const kept = yield* housekeep(flow, who, callMillis)
			const passed = yield* Effect.forEach(bound, (w) => w.pass(who, callMillis))
			const pass = Arr.flatten(passed)
			passes += 1
			Arr.forEach(pass, (item) => {
				worked.push(item)
			})
			busy =
				Arr.some(kept.lapsed, (l) => l.tag === "ended") ||
				Arr.some(pass, (w) => w.tag !== "Skipped")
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
	W extends Principal<string, string>,
	Kinds extends Readonly<Record<string, AnyKind<W, Env>>>,
	Env,
	S
>(
	flow: Flow<W, Kinds, Env>,
	bound: ReadonlyArray<Worker<W, Env, S>>,
	who: W,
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
 * its own flow's serve, until none is left. A host's wakes instead go to its queue (`den-queue.ts` on Vercel Queues,
 * `den-cloudflare-queue.ts` on Cloudflare Queues) and its consumer delivers each the same way on whichever
 * instance consumes it. Who rings: the runtime, for each flow a committed write's program wakes (run.ts `write` and
 * `load`, den-wake.ts `ringOf`); the host's cron, each flow every minute, the census of what no write announces
 * (work due by time, a writer outside the runtime, a wake a queue lost). No application rings a flow after a write.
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
				Arr.forEach(delivered, (item) => {
					served.push(item)
				})
			}
			return served
		})
	}
}

/** What an end program takes from its attempt: its task, the attempt and its holder. */
export interface AttemptKeys {
	readonly root: Uint8Array
	readonly task: Uint8Array
	readonly attempt: Uint8Array
	readonly holder: Uint8Array
}

/** One end program's call, bound to its input: called as a principal of its login, it answers the end's outcome. */
export type Bound<L extends string, R extends string, EWake> = (
	who: Principal<L, R>
) => Effect.Effect<EndOutcome, WriteError<RefusalKeys>, FlowEnv<L> | EWake>

/**
 * A kind's end, as the generated module emits it: from the attempt's keys and the ending's output, the bound call of
 * the program the output's tags choose, its input written out member by member where the module states its types.
 */
export type DenEnd<Out, L extends string, R extends string, W extends ReadonlyArray<string>> = (
	keys: AttemptKeys,
	output: Out
) => Bound<L, R, WakeService<W>>

/** What a holder's end reads back: the attempt's end, whoever made it, and its own passed lease where it wrote nothing. */
export interface HolderEndRow {
	readonly ended: ReadonlyArray<{ readonly how: EndHow }>
	readonly leaseLost: ReadonlyArray<unknown>
}

/** What a lapse reads back: the attempt's end, whoever made it. */
export interface LapseRow {
	readonly ended: ReadonlyArray<{ readonly how: EndHow }>
}

/** What an unbounded flow's claim reads back, one channel an outcome (Den.Lower.Programs). */
export interface ClaimRow {
	readonly claimed: ReadonlyArray<{ readonly attempt: Uint8Array; readonly until: bigint }>
	readonly held: ReadonlyArray<unknown>
	readonly resulted: ReadonlyArray<unknown>
	readonly due: ReadonlyArray<{ readonly due: bigint }>
}

/** What a resource-bounded flow's claim reads back: adds the explicit `starved` channel (Den.Lower.Programs). */
export interface BoundedClaimRow extends ClaimRow {
	readonly starved: ReadonlyArray<unknown>
}

/** A claim's answer: its read-backs, or, where its kind holds a resource, committed or the expected `resourceBusy`. */
export type ClaimAnswer =
	| ClaimRow
	| BoundedClaimRow
	| { readonly tag: "committed"; readonly row: ClaimRow | BoundedClaimRow }
	| { readonly tag: "resourceBusy" }

/** A due task's row: its task and when it was due; its other members are its input. */
export interface DueRow {
	readonly root: Uint8Array
	readonly task: Uint8Array
	readonly due: bigint
}

/** A live claim whose lease passed. */
export interface ExpiredRow {
	readonly root: Uint8Array
	readonly task: Uint8Array
	readonly attempt: Uint8Array
}

/** The rows a walk of den's asks for: the next one. */
export interface First {
	readonly limit: bigint
}

/** A kind's manifest: its walks and its done end, its failure `Failed`. */
export interface KindManifest<
	D extends DueRow,
	Out,
	Failed,
	L extends string,
	R extends string,
	WD extends ReadonlyArray<string>
> {
	readonly due: Read<First, ReadonlyArray<D>, L, R>
	readonly expired: Read<First, ReadonlyArray<ExpiredRow>, L, R>
	readonly done: DenEnd<Out, L, R, WD>
	readonly failed: Failed
}

/** A failure with no value, through the flow's FailAttempt. */
export interface BareFail<
	Ks extends RefusalKeys,
	L extends string,
	R extends string,
	W extends ReadonlyArray<string>
> {
	readonly tag: "Bare"
	readonly program: Write<AttemptKeys, HolderEndRow, Ks, L, R, W>
}

/** A scheduled root as the manifest states it: its request takes the instants and members it requests. */
export interface ScheduleManifest<
	Ks extends RefusalKeys,
	L extends string,
	R extends string,
	W extends ReadonlyArray<string>
> {
	readonly root: string
	readonly cron: Cron
	readonly members: readonly [string, ...Array<string>]
	readonly request: Write<
		{ readonly requests: ReadonlyArray<{ readonly at: bigint; readonly member: string }> },
		unknown,
		Ks,
		L,
		R,
		W
	>
}

/** A flow's fixed programs and schedules, each typed by the program it names. */
export interface FlowManifest<
	CKs extends RefusalKeys,
	SKs extends RefusalKeys,
	QKs extends RefusalKeys,
	LKs extends RefusalKeys,
	AKs extends RefusalKeys,
	GKs extends RefusalKeys,
	TKs extends RefusalKeys,
	L extends string,
	R extends string,
	WC extends ReadonlyArray<string>,
	WS extends ReadonlyArray<string>,
	WQ extends ReadonlyArray<string>,
	WL extends ReadonlyArray<string>,
	WA extends ReadonlyArray<string>,
	WG extends ReadonlyArray<string>,
	WT extends ReadonlyArray<string>
> {
	readonly claim: Write<
		{
			readonly root: Uint8Array
			readonly task: Uint8Array
			readonly holder: Uint8Array
			readonly lease: bigint
		},
		ClaimAnswer,
		CKs,
		L,
		R,
		WC
	>
	readonly spend: Write<AttemptKeys, HolderEndRow, SKs, L, R, WS>
	readonly requeue: Write<
		AttemptKeys & { readonly how: EndHow; readonly delay: bigint },
		HolderEndRow,
		QKs,
		L,
		R,
		WQ
	>
	readonly lapse: Write<
		{ readonly root: Uint8Array; readonly task: Uint8Array; readonly attempt: Uint8Array },
		LapseRow,
		LKs,
		L,
		R,
		WL
	>
	readonly admit: Write<Readonly<Record<string, never>>, unknown, AKs, L, R, WA>
	readonly finishGroups: Write<Readonly<Record<string, never>>, unknown, GKs, L, R, WG>
	readonly schedules: ReadonlyArray<ScheduleManifest<TKs, L, R, WT>>
}

/** Where a generated flow's calls run: a session of its login (a load's COPY session among them), under a deadline. */
export type FlowEnv<L extends string> = QueryDb<L> | CopyDb<L> | Deadline

/** Epoch milliseconds of a timestamp's microseconds. */
const millisOf = (micros: bigint): number => Number(micros / 1000n)

/** An end's answer: the attempt's end, or the holder's lease passed before it. */
const holderEnded = (row: HolderEndRow): EndOutcome =>
	Option.match(Arr.head(row.ended), {
		onSome: (e): EndOutcome => ({ tag: "ended", how: e.how }),
		onNone: (): EndOutcome => ({ tag: "leaseLost" })
	})

/**
 * A claim's answer as den reads it: claimed, held, resulted, starved (`resourceBusy`) or due, one channel each; a claim
 * whose channels are all empty read a task that does not exist, which no caller of den's (it claims only what a walk
 * answered) can name.
 */
const claimOutcome = (
	task: TaskRef,
	row: ClaimRow | BoundedClaimRow
): Effect.Effect<ClaimOutcome> =>
	Option.match(Arr.head(row.claimed), {
		onSome: (c) =>
			Effect.succeed<ClaimOutcome>({
				tag: "claimed",
				attempt: c.attempt,
				untilMillis: millisOf(c.until)
			}),
		onNone: () =>
			row.held.length > 0
				? Effect.succeed<ClaimOutcome>({ tag: "held" })
				: row.resulted.length > 0
					? Effect.succeed<ClaimOutcome>({ tag: "resulted" })
					: "starved" in row && row.starved.length > 0
						? Effect.succeed<ClaimOutcome>({ tag: "resourceBusy" })
						: Option.match(Arr.head(row.due), {
								onSome: (d) =>
									Effect.succeed<ClaimOutcome>({ tag: "due", dueMillis: millisOf(d.due) }),
								onNone: () => Effect.die(new UnknownTask({ task }))
							})
	})

/** A claim of a task no row of den's holds: den's caller named a task no walk answered. */
export class UnknownTask extends Data.TaggedError("UnknownTask")<{ readonly task: TaskRef }> {}

/** A claim's answer of `task` as den reads it. */
export const answerOf =
	(task: TaskRef) =>
	(answer: ClaimAnswer): Effect.Effect<ClaimOutcome> =>
		"tag" in answer
			? answer.tag === "committed"
				? claimOutcome(task, answer.row)
				: Effect.succeed<ClaimOutcome>({ tag: "resourceBusy" })
			: claimOutcome(task, answer)

/** The next due task of a walk's one row, its input the row's members past its task and its due. */
const nextOf = <D extends DueRow>(rows: ReadonlyArray<D>): Next<Omit<D, keyof DueRow>> =>
	Option.match(Arr.head(rows), {
		onNone: (): Next<Omit<D, keyof DueRow>> => ({ tag: "Idle" }),
		onSome: ({ root, task, due: _due, ...input }): Next<Omit<D, keyof DueRow>> => ({
			tag: "Due",
			task: { root, task, input }
		})
	})

const keysOf = (a: Attempt): AttemptKeys => ({
	root: a.root,
	task: a.task,
	attempt: a.attempt,
	holder: a.holder
})

/** Whether `tag` names a committed arm of `program`: one of `program.commitTags` when declared, else `"committed"`. */
const isCommitTag = <
	I,
	O,
	Ks extends RefusalKeys,
	L extends string,
	R extends string,
	W extends ReadonlyArray<string>
>(
	program: Write<I, O, Ks, L, R, W>,
	tag: string
): boolean =>
	"commitTags" in program ? Arr.contains(program.commitTags, tag) : tag === "committed"

/** One end program's call with its input, bound where the generated module states their types. */
export const bind =
	<I, Ks extends RefusalKeys, L extends string, R extends string, W extends ReadonlyArray<string>>(
		program: Write<
			I,
			HolderEndRow | { readonly tag: string; readonly row: HolderEndRow },
			Ks,
			L,
			R,
			W
		>,
		input: I
	): Bound<L, R, WakeService<W>> =>
	(who) =>
		Effect.flatMap(write(program, input, who), (answer) =>
			"row" in answer
				? isCommitTag(program, answer.tag)
					? Effect.succeed(holderEnded(answer.row))
					: Effect.die(
							wire.unreadable(`write ${program.name} answered non-committed tag ${answer.tag}`)
						)
				: Effect.succeed(holderEnded(answer))
		)

/** Narrows a write outcome with expected arms to its committed arm. */
const isWriteCommitted = <
	I,
	Row extends HolderEndRow,
	A extends { readonly tag: string },
	Ks extends RefusalKeys,
	L extends string,
	R extends string,
	W extends ReadonlyArray<string>
>(
	program: Write<I, { readonly tag: string; readonly row: Row } | A, Ks, L, R, W>,
	answer: { readonly tag: string; readonly row: Row } | A
): answer is { readonly tag: string; readonly row: Row } =>
	isCommitTag(program, answer.tag) && "row" in answer

/**
 * One end program with expected conflicts or pre-state outcome arms (a commit through an app write that expects keys
 * or guards pre-state arms), bound with its input: a committed call (whose tag is in `program.commitTags` when
 * declared, else `"committed"`) reads its end back as `bind` does; a met expected or pre-state arm rolled the call
 * back whole and runs `onExpected` (den's own done end without the app's rows, or the kind's fail end).
 */
export const bindExpected =
	<
		I,
		Row extends HolderEndRow,
		A extends { readonly tag: string },
		Ks extends RefusalKeys,
		L extends string,
		R extends string,
		W extends ReadonlyArray<string>,
		EWake
	>(
		program: Write<I, { readonly tag: string; readonly row: Row } | A, Ks, L, R, W>,
		input: I,
		onExpected: (answer: A) => Bound<L, R, EWake>
	): Bound<L, R, WakeService<W> | EWake> =>
	(who) =>
		Effect.flatMap(write(program, input, who), (answer) =>
			isWriteCommitted(program, answer)
				? Effect.succeed(holderEnded(answer.row))
				: onExpected(answer)(who)
		)

/** The key an attempt's end is read by. */
export interface AttemptRefKeys {
	readonly root: Uint8Array
	readonly task: Uint8Array
	readonly attempt: Uint8Array
}

/** Narrows a load outcome whose expected arms never carry tag `committed` to its committed arm. */
const isCommitted = <Ks extends RefusalKeys, A>(
	outcome: LoadOutcome<Ks, Exclude<A, { readonly tag: "committed" }>>
): outcome is {
	readonly tag: "committed"
	readonly documents: ReadonlyArray<DocumentOutcome<Ks, Exclude<A, { readonly tag: "committed" }>>>
} => {
	const value: unknown = outcome
	return typeof value === "object" && value !== null && "tag" in value && value.tag === "committed"
}

/**
 * One end program that is a load (a commit through the app's load: its rows staged by COPY), bound with its input:
 * the load writes its one document, refuses it (the document's refusal, as the program's own call would fail), or runs
 * `onExpected` on an expected conflict (whole-load or per-document); when the document applied, the attempt's end is
 * read after commit by the flow's Ended query (a transport or deadline failure on that post-commit read is
 * CommitUnknown, never a retry-safe Unavailable).
 */
export const bindLoad =
	<
		P extends AttemptKeys,
		D,
		A,
		Ks extends RefusalKeys,
		L extends string,
		R extends string,
		W extends ReadonlyArray<string>,
		EWake
	>(
		program: Load<P, D, Exclude<A, { readonly tag: "committed" }>, Ks, L, R, W>,
		params: P,
		document: D,
		ended: Read<AttemptRefKeys, ReadonlyArray<{ readonly how: EndHow }>, L, R>,
		onExpected: (answer: Exclude<A, { readonly tag: "committed" }>) => Bound<L, R, EWake>
	): Bound<L, R, WakeService<W> | EWake> =>
	(who) =>
		Effect.gen(function* () {
			const outcome = yield* load(program, params, [document], who)
			if (!isCommitted(outcome)) {
				return yield* onExpected(outcome)(who)
			}
			const [first, ...rest] = outcome.documents
			if (first === undefined || rest.length > 0) {
				return yield* Effect.die(
					wire.unreadable(`a single-document load answered ${outcome.documents.length} documents`)
				)
			}
			switch (first.tag) {
				case "Refused":
					return yield* first.refusal
				case "Expected":
					return yield* onExpected(first.answer)(who)
				case "Applied":
					break
			}
			const ends = yield* read(
				ended,
				{ root: params.root, task: params.task, attempt: params.attempt },
				who
			).pipe(
				Effect.catchTags({
					Unavailable: (u) =>
						Effect.fail(
							new CommitUnknown({
								retry: "never",
								phase: u.phase === "deadline" ? "deadline" : "connection"
							})
						),
					Stale: () => Effect.fail(new CommitUnknown({ retry: "never", phase: "connection" }))
				})
			)
			return Option.match(Arr.head(ends), {
				onSome: (e): EndOutcome => ({ tag: "ended", how: e.how }),
				onNone: (): EndOutcome => ({ tag: "leaseLost" })
			})
		})

/** A kind's end as den's runtime calls it: the attempt's keys and the output to the call the output chooses. */
const endBy =
	<Out, L extends string, R extends string, W extends ReadonlyArray<string>>(
		end: DenEnd<Out, L, R, W>
	) =>
	(attempt: Attempt, output: Out): Bound<L, R, WakeService<W>> =>
		end(keysOf(attempt), output)

/** A kind's walks, read as `who`. */
const walksOf = <D extends DueRow, L extends string, R extends string>(
	due: Read<First, ReadonlyArray<D>, L, R>,
	expired: Read<First, ReadonlyArray<ExpiredRow>, L, R>
) => ({
	next: (who: Principal<L, R>) => Effect.map(read(due, { limit: 1n }, who), nextOf),
	expired: (who: Principal<L, R>) =>
		Effect.map(read(expired, { limit: 1n }, who), (rows) =>
			Option.match(Arr.head(rows), {
				onNone: (): Lapsable => ({ tag: "Clear" }),
				onSome: (x): Lapsable => ({
					tag: "Expired",
					attempt: { root: x.root, task: x.task, attempt: x.attempt }
				})
			})
		)
})

/** A kind that fails with no value, bound to den's runtime: its walks and its ends. */
export const kind = <
	D extends DueRow,
	Out,
	FKs extends RefusalKeys,
	L extends string,
	R extends string,
	WD extends ReadonlyArray<string>,
	WF extends ReadonlyArray<string>
>(
	k: KindManifest<D, Out, BareFail<FKs, L, R, WF>, L, R, WD>
): KindPrograms<
	Principal<L, R>,
	Omit<D, keyof DueRow>,
	Out,
	Bare,
	FlowEnv<L> | WakeService<WD> | WakeService<WF>
> => ({
	...walksOf(k.due, k.expired),
	done: endBy(k.done),
	failed: (attempt) => bind(k.failed.program, keysOf(attempt))
})

/** A kind that fails with a value, bound to den's runtime: its walks and its ends. */
export const kindTyped = <
	D extends DueRow,
	Out,
	F,
	L extends string,
	R extends string,
	WD extends ReadonlyArray<string>,
	WF extends ReadonlyArray<string>
>(
	k: KindManifest<D, Out, DenEnd<F, L, R, WF>, L, R, WD>
): KindPrograms<
	Principal<L, R>,
	Omit<D, keyof DueRow>,
	Out,
	F,
	FlowEnv<L> | WakeService<WD> | WakeService<WF>
> => ({
	...walksOf(k.due, k.expired),
	done: endBy(k.done),
	failed: endBy(k.failed)
})

type ManifestWakeEnv<
	WC extends ReadonlyArray<string>,
	WS extends ReadonlyArray<string>,
	WQ extends ReadonlyArray<string>,
	WL extends ReadonlyArray<string>,
	WA extends ReadonlyArray<string>,
	WG extends ReadonlyArray<string>,
	WT extends ReadonlyArray<string>
> =
	| WakeService<WC>
	| WakeService<WS>
	| WakeService<WQ>
	| WakeService<WL>
	| WakeService<WA>
	| WakeService<WG>
	| WakeService<WT>

/** A flow's manifest bound to den's runtime, its kinds each bound where the module states its types (`kind`). */
export const flow = <
	KE,
	Kinds extends Readonly<Record<string, AnyKind<Principal<L, R>, FlowEnv<L> | KE>>>,
	CKs extends RefusalKeys,
	SKs extends RefusalKeys,
	QKs extends RefusalKeys,
	LKs extends RefusalKeys,
	AKs extends RefusalKeys,
	GKs extends RefusalKeys,
	TKs extends RefusalKeys,
	L extends string,
	R extends string,
	WC extends ReadonlyArray<string>,
	WS extends ReadonlyArray<string>,
	WQ extends ReadonlyArray<string>,
	WL extends ReadonlyArray<string>,
	WA extends ReadonlyArray<string>,
	WG extends ReadonlyArray<string>,
	WT extends ReadonlyArray<string>
>(
	m: FlowManifest<CKs, SKs, QKs, LKs, AKs, GKs, TKs, L, R, WC, WS, WQ, WL, WA, WG, WT>,
	kinds: Kinds
): Flow<Principal<L, R>, Kinds, FlowEnv<L> | KE | ManifestWakeEnv<WC, WS, WQ, WL, WA, WG, WT>> => ({
	kinds,
	claim: (task, holder, leaseMillis) => (who) =>
		Effect.flatMap(
			write(m.claim, { root: task.root, task: task.task, holder, lease: BigInt(leaseMillis) }, who),
			answerOf(task)
		),
	requeue: (attempt, how, delayMillis) => (who) =>
		Effect.map(
			write(m.requeue, { ...keysOf(attempt), how, delay: BigInt(delayMillis) }, who),
			holderEnded
		),
	spend: (attempt) => (who) => Effect.map(write(m.spend, keysOf(attempt), who), holderEnded),
	lapse: (attempt) => (who) =>
		Effect.map(
			write(m.lapse, { root: attempt.root, task: attempt.task, attempt: attempt.attempt }, who),
			(row) =>
				Option.match(Arr.head(row.ended), {
					onSome: (e): EndOutcome => ({ tag: "ended", how: e.how }),
					onNone: (): EndOutcome => ({ tag: "leaseLost" })
				})
		),
	admit: (who) => Effect.as(write(m.admit, {}, who), { tag: "admitted" } as const),
	finishGroups: (who) => Effect.asVoid(write(m.finishGroups, {}, who)),
	schedules: Arr.map(
		m.schedules,
		(
			s
		): Schedule<
			Principal<L, R>,
			FlowEnv<L> | KE | ManifestWakeEnv<WC, WS, WQ, WL, WA, WG, WT>
		> => ({
			root: s.root,
			cron: s.cron,
			members: s.members,
			request: (atMillis, member) => (who) =>
				Effect.asVoid(
					write(s.request, { requests: [{ at: BigInt(atMillis) * 1000n, member }] }, who)
				)
		})
	)
})

type WriteWake<P> =
	P extends Write<infer _I, infer _O, infer _Ks, infer _L, infer _R, infer W>
		? WakeService<W>
		: never

type KindWake<K> =
	K extends KindManifest<infer _D, infer _Out, infer Failed, infer _L, infer _R, infer WD>
		? | WakeService<WD>
			| (Failed extends DenEnd<infer _F, infer _L2, infer _R2, infer WF>
					? WakeService<WF>
					: Failed extends { readonly tag: "Bare"; readonly program: infer P }
						? WriteWake<P>
						: never)
		: never

type ScheduleWake<S> =
	S extends ReadonlyArray<infer Entry>
		? Entry extends { readonly request: infer P }
			? WriteWake<P>
			: never
		: never

/** The type of a flow bound from its manifest `M`, as its generated module declares it. */
export type FlowOf<M> = M extends {
	readonly kinds: infer Kinds
	readonly claim: Write<infer _I, infer _O, infer _Ks, infer L, infer R, infer WC>
	readonly spend: infer S
	readonly requeue: infer Q
	readonly lapse: infer Lp
	readonly admit: infer A
	readonly finishGroups: infer G
	readonly schedules: infer Sch
}
	? Flow<
			Principal<L, R>,
			{ readonly [K in keyof Kinds]: KindOf<Kinds[K], L, R> },
			| FlowEnv<L>
			| WakeService<WC>
			| WriteWake<S>
			| WriteWake<Q>
			| WriteWake<Lp>
			| WriteWake<A>
			| WriteWake<G>
			| ScheduleWake<Sch>
			| KindWake<Kinds[keyof Kinds]>
		>
	: never

/**
 * A kind's programs from its manifest. A failure with no value is read by its record's shape, its program's input the
 * generated module's own (its keys branded), which `BareFail`'s input of plain bytes does not admit.
 */
export type KindOf<K, L extends string, R extends string> =
	K extends KindManifest<infer D, infer Out, infer Failed, L, R, infer WD>
		? Failed extends DenEnd<infer F, L, R, infer WF>
			? KindPrograms<
					Principal<L, R>,
					Omit<D, keyof DueRow>,
					Out,
					F,
					FlowEnv<L> | WakeService<WD> | WakeService<WF>
				>
			: Failed extends {
						readonly tag: "Bare"
						readonly program: Write<infer _I, infer _O, infer _Ks, L, R, infer WF>
				  }
				? KindPrograms<
						Principal<L, R>,
						Omit<D, keyof DueRow>,
						Out,
						Bare,
						FlowEnv<L> | WakeService<WD> | WakeService<WF>
					>
				: never
		: never
