/**
 * den's runtime: the typed binding of a flow's task handlers to the programs den generates for it (compiler/den,
 * Den.Lower.Programs), the one ledger of its tasks. A flow's manifest (`Flow`) is what `grizzle generate` emits
 * for it into the generated module: per kind its due query, its done and failed ends (one program per output or failure
 * arm, chosen by the ending's tag), and its lease; and the flow's fixed programs. This module drives them:
 *
 * - `housekeep` lapses the claims whose lease passed (`expired`, then `lapse` each), admits pending requests and starts
 *   the finishes of settled groups, each once per call; its own cadence, never inside a worker's claiming loop.
 * - `work` takes up to `limit` due tasks of one kind, claims each under a holder minted for that claim (a SHA-256 of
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
import { Deadline } from "#run/deadline.ts"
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
 * What a claim came to, one arm per outcome den's claim program answers (its read-back channels and its expected
 * conflict, each tag the Desc's name): this holder's claim until `untilMillis` (epoch milliseconds); another holder's
 * live claim; the task already resulted; the task not due before `dueMillis`; or a concurrent claim of the same attempt.
 */
export type ClaimOutcome =
	| { readonly tag: "claimed"; readonly attempt: string; readonly untilMillis: number }
	| { readonly tag: "held" }
	| { readonly tag: "resulted" }
	| { readonly tag: "due"; readonly dueMillis: number }
	| { readonly tag: "alreadyClaimed" }

/**
 * What an end program came to, one arm per outcome den's end programs answer (each tag the Desc's name): this call
 * ended the attempt `how`; another call ended it first; or this holder's lease had passed, so the end wrote nothing.
 */
export type EndOutcome =
	| {
			readonly tag: "ended"
			readonly how: "done" | "failed" | "spent" | "transient" | "later" | "lapsed"
	  }
	| { readonly tag: "alreadyEnded" }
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
type Call<R extends string, A, E, Env> = (who: Principal<R>) => Effect.Effect<A, E, Env>

/** One task kind's programs, as the generated module states them. */
export interface KindPrograms<R extends string, In, Out, Fail, Env> {
	/** The kind's due, unclaimed, unresulted tasks, at most `limit`. */
	readonly due: (limit: number) => Call<R, ReadonlyArray<DueTask<In>>, ReadError, Env>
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

/** What an admission pass came to: its requests admitted, or a seat a concurrent pass took first (retried next pass). */
export type AdmitOutcome = { readonly tag: "admitted" } | { readonly tag: "seatTaken" }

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
	readonly expired: (limit: number) => Call<R, ReadonlyArray<AttemptRef>, ReadError, Env>
	readonly lapse: (attempt: AttemptRef) => Call<R, EndOutcome, WriteError<RefusalKeys>, Env>
	/** Admits pending requests: `seatTaken` when a concurrent admission took a seat first, retried next pass. */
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
const callWithin = (millis: number) => Deadline.within(Duration.millis(millis))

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
 * One pass of `kind`: up to `limit` due tasks claimed, run and ended, one after another. A call's failures that are the
 * database's (unavailable, stale) fail the pass; a commit whose outcome is unknown is reported, never retried.
 */
export const work = <R extends string, In, Out, Fail, Env, S>(
	flow: Flow<R, Readonly<Record<string, AnyKind<R, Env>>>, Env>,
	programs: KindPrograms<R, In, Out, Fail, Env>,
	handler: Handler<In, Out, Fail, S>,
	who: Principal<R>,
	limit: number,
	callMillis: number
): Effect.Effect<ReadonlyArray<Worked>, WriteError<RefusalKeys>, Exclude<Env, Deadline> | S> =>
	Effect.gen(function* () {
		const due = yield* callWithin(callMillis)(programs.due(limit)(who))
		return yield* Effect.forEach(due, (task) =>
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
					callWithin(callMillis)(call(who)).pipe(
						Effect.map((end): Worked => ({ tag: "Ended", end }))
					)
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
		)
	})

/** What one housekeeping pass came to: each expired claim's lapse, and the admission. */
export interface Housekept {
	readonly lapsed: ReadonlyArray<EndOutcome>
	readonly admitted: AdmitOutcome
}

/** One housekeeping pass: lapse up to `limit` expired claims, admit pending requests, start settled finishes. */
export const housekeep = <
	R extends string,
	Kinds extends Readonly<Record<string, AnyKind<R, Env>>>,
	Env
>(
	flow: Flow<R, Kinds, Env>,
	who: Principal<R>,
	limit: number,
	callMillis: number
): Effect.Effect<Housekept, WriteError<RefusalKeys>, Exclude<Env, Deadline>> =>
	Effect.gen(function* () {
		const expired = yield* callWithin(callMillis)(flow.expired(limit)(who))
		const lapsed = yield* Effect.forEach(expired, (attempt) =>
			callWithin(callMillis)(flow.lapse(attempt)(who))
		)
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
	/** Requests the root keyed by (`atMillis`, the minute matched; `member`). */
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
 * One scheduler tick for the UTC minute starting at `minuteMillis`: each schedule whose cron matches it requests its
 * root once per member. A request of a key already requested is den's identical replay, so a tick run twice (two
 * schedulers, a restart) requests nothing twice.
 */
export const tick = <R extends string, Env>(
	schedules: ReadonlyArray<Schedule<R, Env>>,
	who: Principal<R>,
	minuteMillis: number,
	callMillis: number
): Effect.Effect<number, WriteError<RefusalKeys>, Exclude<Env, Deadline>> => {
	const due: ReadonlyArray<readonly [Schedule<R, Env>, string]> = Arr.flatMap(
		Arr.filter(schedules, (s: Schedule<R, Env>) => matches(s.cron, minuteMillis)),
		(s: Schedule<R, Env>) =>
			Arr.map(s.members, (member): readonly [Schedule<R, Env>, string] => [s, member])
	)
	return Effect.map(
		Effect.forEach(due, ([s, member]) =>
			callWithin(callMillis)(s.request(minuteMillis, member)(who))
		),
		(requested) => requested.length
	)
}

/** One kind's programs bound to its handler: a pass of up to `limit` of its due tasks (`work`). */
export interface Worker<R extends string, Env, S> {
	readonly kind: string
	readonly pass: (
		who: Principal<R>,
		limit: number,
		callMillis: number
	) => Effect.Effect<ReadonlyArray<Worked>, WriteError<RefusalKeys>, Exclude<Env, Deadline> | S>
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
		pass: (who, limit, callMillis) =>
			Option.match(Rec.get(handlers, kind), {
				onNone: () => Effect.die(`den: flow kind ${kind} has no handler`),
				onSome: (handler) => work(flow, programs, handlerOf<S>(handler), who, limit, callMillis)
			})
	}))

/** What a drain came to: how many passes it ran, and every task each pass worked. */
export interface Drained {
	readonly passes: number
	readonly worked: ReadonlyArray<Worked>
}

/**
 * Runs `flow` until it has nothing due: each pass housekeeps (lapses, admits, starts settled finishes) and works every
 * kind, and a pass that claims no task and lapses no claim ends the drain. A task due later (a requeue's delay) is left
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
	who: Principal<R>,
	limit: number,
	callMillis: number
): Effect.Effect<Drained, WriteError<RefusalKeys>, Exclude<Env, Deadline> | S> =>
	Effect.gen(function* () {
		const worked: Array<Worked> = []
		let passes = 0
		let busy = true
		while (busy) {
			const kept = yield* housekeep(flow, who, limit, callMillis)
			const passed = yield* Effect.forEach(bound, (w) => w.pass(who, limit, callMillis))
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
	who: Principal<R>,
	minuteMillis: number,
	limit: number,
	callMillis: number
): Effect.Effect<Woken, WriteError<RefusalKeys>, Exclude<Env, Deadline> | S> =>
	Effect.gen(function* () {
		const requested = yield* tick(flow.schedules, who, minuteMillis, callMillis)
		const drained = yield* drain(flow, bound, who, limit, callMillis)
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
