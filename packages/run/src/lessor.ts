/**
 * A login's sessions, leased per call from one budget: the login's connection limit, which the server holds for every
 * instance of every deployment at once. No instance owns a share of it: a call opens a session when it needs one and,
 * when its transaction ends cleanly, hands it to a call of the same instance already waiting for one, or applies the
 * lessor's `IdlePolicy`:
 * - `none` (`Freezable` hosts — Vercel functions, Cloudflare Workers): ends the session at once so an instance that
 *   freezes between calls holds none while frozen.
 * - `bounded` (`LongLived` hosts — containers, VMs, daemons): retains at most `maxIdle` clean sessions in LIFO order
 *   for at most `idleMillis`, keeping prepared statements warm and avoiding per-call TCP/TLS/SCRAM opens while still
 *   evicting oldest entries (LRU), dead sockets (`watchIdle`), timed-out idle sessions and all idle sessions on scope
 *   shutdown (`closeAll`).
 *
 * The budget is the server's: an opening it refuses for the login's limit (53300, too_many_connections: the role's
 * CONNECTION LIMIT, or the server's max_connections) is the budget spent, not a fault, so the call waits for a session to
 * be handed back in its instance or opens again, within its deadline. A hand-back in the instance wakes it at once; a
 * session ended in another instance is no event it can observe, so between openings it pauses, and no constant paces
 * the pause: it is drawn uniformly between the refused opening's own duration and the time the call has waited so far,
 * both read at run time. So every round costs at least two openings' time, the pauses of calls refused together are
 * decorrelated (no herd opens in lockstep), a session freed elsewhere is taken within at most the time already waited,
 * and the expected openings grow with the logarithm of the wait (each round adds half the wait so far, in expectation).
 * The call's deadline, at most its login's declared SLA, ends the wait; nothing else caps it. Any other refusal ends
 * the acquire.
 *
 * The host's kind is a required variant: where a call's background work runs (a detached fiber on a long-lived
 * process, `waitUntil` on a host whose instances freeze) and whether clean sessions may be kept idle between calls
 * (`bounded` on `LongLived`, `none` on `Freezable`).
 */
import {
	Clock,
	Context,
	Data,
	Deferred,
	Duration,
	Effect,
	type Fiber,
	Random,
	Result,
	Scheduler
} from "effect"
import type * as Pg from "pg"
import { Unavailable } from "#run/errors.ts"
import { failureOf } from "#run/pg.ts"
import { SecretUnavailable } from "#run/reach.ts"
import type { LeaseOrigin } from "#run/session.ts"
import { SqlStateCode } from "#run/sqlstate.ts"

declare const maxIdleBrand: unique symbol

/**
 * A validated positive safe-integer bound (`>= 1`) on warm idle sessions retained per login on a `LongLivedBounded`
 * host. Minted only by {@link maxIdleOf}, so `0`, negatives, fractions, `NaN`, and infinities are unrepresentable.
 */
export type MaxIdle = number & { readonly [maxIdleBrand]: true }

const isMaxIdle = (count: number): count is MaxIdle => Number.isSafeInteger(count) && count >= 1

/** Validates `count` as a positive safe integer (`>= 1`) for a `LongLivedBounded` host, or refuses it. */
export const maxIdleOf = (count: number): Result.Result<MaxIdle, "notPositiveInteger"> =>
	isMaxIdle(count) ? Result.succeed(count) : Result.fail("notPositiveInteger")

/** Hook attaching a Vercel Fluid `pg.Pool` to the platform lifecycle (`attachDatabasePool` from `@vercel/functions`). */
export type VercelPoolAttacher = (pool: Pg.Pool) => void

/**
 * Where a deployment's instances run:
 * - `LongLived`: a process that runs until it is stopped (a container, a VM, a daemon), its background work a
 *   detached fiber and its clean sessions retained under a bounded idle policy derived from the login's budget;
 * - `LongLivedBounded`: a long-lived process (such as an isolated per-worker test stand or single-instance daemon)
 *   whose caller supplies a validated positive safe-integer {@link MaxIdle} bound on warm sessions retained per login
 *   (clamped to the login's `connections`, or `none` if `connections < 1`);
 * - `Freezable`: an instance on a direct connection (`:5432`) that may freeze between requests, holding zero idle
 *   sessions between calls and handing background work to `waitUntil`;
 * - `Vercel`: a Vercel Fluid Compute instance reaching PostgreSQL through a transaction pooler (PlanetScale `:6432`),
 *   leasing warm sessions from one module-scoped `pg.Pool` registered with `@vercel/functions`'s
 *   `attachDatabasePool` (`attachPool`) so idle sessions close cleanly before suspension and background work runs in
 *   `waitUntil`.
 */
export type Host =
	| { readonly tag: "LongLived" }
	| { readonly tag: "LongLivedBounded"; readonly maxIdle: MaxIdle }
	| { readonly tag: "Freezable"; readonly waitUntil: (promise: Promise<unknown>) => void }
	| {
			readonly tag: "Vercel"
			readonly waitUntil: (promise: Promise<unknown>) => void
			readonly attachPool: VercelPoolAttacher
	  }

/**
 * Whether a lessor retains clean sessions between calls: `none` ends every session no waiting call takes (required on
 * `Freezable` hosts so frozen instances hold zero sessions); `bounded` retains up to `maxIdle` clean sessions in LIFO
 * order, evicting oldest entries (LRU), dead sockets and entries idle past `idleMillis`.
 */
export type IdlePolicy =
	| { readonly kind: "none" }
	| { readonly kind: "bounded"; readonly maxIdle: number; readonly idleMillis: number }

/**
 * Runs `work` after the response on `host`: a detached fiber, or through the platform's `waitUntil`. Every defect or
 * error is caught and logged inside `work` so a background failure can never surface as an unhandled rejection on
 * `waitUntil` or crash a detached fiber.
 */
export const backgroundOf =
	(host: Host) =>
	(work: Effect.Effect<void>): Effect.Effect<void> => {
		const guarded = work.pipe(
			Effect.catchCause((cause) => Effect.logError("grizzle background work failed", cause))
		)
		switch (host.tag) {
			case "LongLived":
			case "LongLivedBounded":
				return guarded.pipe(Effect.forkDetach, Effect.asVoid)
			case "Freezable":
			case "Vercel":
				return Effect.sync(() =>
					host.waitUntil(
						Effect.runPromise(guarded).then(
							() => undefined,
							() => undefined
						)
					)
				)
		}
	}

/**
 * A connection that did not open: with no password to send (SecretUnavailable, `secretUnavailable`), its sign-in
 * refused by the server (invalid_password, invalid_authorization_specification, `signInRefused`), or not reached.
 */
export const connectFailed = (cause: unknown): Unavailable => {
	if (cause instanceof SecretUnavailable) {
		return new Unavailable({
			retry: "safe",
			phase: "secretUnavailable",
			detail: `the password of ${cause.role} could not be had: ${cause.detail}`
		})
	}
	const failure = failureOf(cause)
	const refused =
		failure.tag !== "Lost" &&
		(failure.code.tag === SqlStateCode.InvalidPassword ||
			failure.code.tag === SqlStateCode.InvalidAuthorizationSpecification)
	return new Unavailable({
		retry: "safe",
		phase: refused ? "signInRefused" : "connect",
		detail: failure.message
	})
}

/** An opening the server refused for the login's budget (53300), however it ended the startup. */
const budgetSpent = (cause: unknown): boolean => {
	const failure = failureOf(cause)
	return failure.tag !== "Lost" && failure.code.tag === SqlStateCode.TooManyConnections
}

/** One opening: a session, the budget spent (with how long the refused opening took), or refused. */
type Opening<C> =
	| { readonly tag: "Opened"; readonly client: C }
	| { readonly tag: "Spent"; readonly took: Duration.Duration }

/** What a wait for a handed-back session ended with: the session, or the pause elapsed. */
type Handed<C> = { readonly tag: "Handed"; readonly client: C } | { readonly tag: "Elapsed" }

/** Where a wait for a handed-back session stands: waiting, handed one not yet read, or done. */
type Held<C> =
	| { readonly tag: "Waiting" }
	| { readonly tag: "Taken"; readonly client: C }
	| { readonly tag: "Read" }

/** How a lessor opens, watches and ends its clients. */
export interface Opener<C> {
	/** Opens a session; rejects with the server's or the network's error. */
	readonly open: () => Promise<C>
	/** Ends an idle session gracefully; never rejects. */
	readonly end: (client: C) => void
	/** Force-destroys a session after an error, timeout or interruption; never rejects. */
	readonly destroy: (client: C) => void
	/**
	 * Watches a parked idle session for an unexpected socket error or closure, calling `onDead` once if the session dies
	 * while idle (or immediately if already dead). Returns a thunk that detaches the watchers when the session leaves
	 * the idle cache.
	 */
	readonly watchIdle: (client: C, onDead: () => void) => () => void
}

/** A session leased from a lessor, tagged with whether it came from warm reuse or a fresh open. */
export interface Acquired<C> {
	readonly client: C
	readonly origin: LeaseOrigin
}

/** A login's sessions over one opener. */
export interface Lessor<C> {
	/** A session: popped from idle (`Warm`), handed back by a call of this instance (`Warm`), or newly opened (`Fresh`). */
	readonly acquire: Effect.Effect<Acquired<C>, Unavailable>
	/**
	 * A newly opened (`Fresh`) session within the login's budget: skips idle retention and same-instance hand-back so a
	 * `Warm -> Fresh` recovery never receives another cached session.
	 */
	readonly acquireFresh: Effect.Effect<Acquired<C>, Unavailable>
	/** A session whose call ended cleanly: handed to a waiting call, parked under the idle policy, or ended. */
	readonly give: (client: C) => void
	/** A session after any error or interruption: force-destroyed, never parked idle. */
	readonly end: (client: C) => void
	/** Closes the lessor: ends every parked idle session, cancels its idle timer and detaches its watcher. */
	readonly closeAll: () => void
}

/** A waiting call: takes a handed session, or answers false once it has stopped waiting. */
interface Waiter<C> {
	readonly take: (client: C) => boolean
}

/** A parked idle session with its watcher and expiry timer; `claim` succeeds at most once. */
interface IdleEntry<C> {
	readonly client: C
	readonly claim: () => boolean
}

/** Popping from the idle stack: either an active parked session or none. */
type IdleTake<C> = { readonly tag: "None" } | { readonly tag: "Hit"; readonly client: C }

/** Exact unit conversion from monotonic nanoseconds to milliseconds. */
const nanosPerMilli = 1_000_000

/** Starts a timer fiber on `context`'s `Clock` and `Scheduler`, returning a thunk that interrupts it immediately. */
const startIdleTimer = (
	context: Context.Context<never>,
	idleMillis: number,
	onExpire: () => void
): (() => void) => {
	const fiber: Fiber.Fiber<void> = Effect.runForkWith(context)(
		Duration.millis(idleMillis).pipe(
			Effect.sleep,
			Effect.andThen(
				Effect.sync(() => {
					try {
						onExpire()
					} catch {
						return
					}
				})
			)
		)
	)
	return () => {
		fiber.interruptUnsafe()
	}
}

class Refused extends Data.TaggedError("Refused")<{ readonly unavailable: Unavailable }> {}

/** The lessor of `opener`'s sessions under `policy`. */
export const lessorOf = <C>(opener: Opener<C>, policy: IdlePolicy): Lessor<C> => {
	const waiters: Array<Waiter<C>> = []
	const idle: Array<IdleEntry<C>> = []
	let closed = false
	let timerContext: Context.Context<never> = Context.empty()
	const safeEnd = (client: C): void => {
		try {
			opener.end(client)
		} catch {
			return
		}
	}
	const safeDestroy = (client: C): void => {
		try {
			opener.destroy(client)
		} catch {
			return
		}
	}
	const takeIdle = (): IdleTake<C> => {
		for (let entry = idle.pop(); entry !== undefined; entry = idle.pop()) {
			if (entry.claim()) {
				return { tag: "Hit", client: entry.client }
			}
		}
		return { tag: "None" }
	}
	const give = (client: C): void => {
		for (let w = waiters.shift(); w !== undefined; w = waiters.shift()) {
			if (w.take(client)) {
				return
			}
		}
		if (closed || policy.kind === "none" || policy.maxIdle <= 0 || policy.idleMillis <= 0) {
			safeEnd(client)
			return
		}
		let active = true
		const isActive = (): boolean => active
		let unwatch: () => void = () => undefined
		let cancelTimer: () => void = () => undefined
		const remove = (): void => {
			const at = idle.indexOf(entry)
			if (at >= 0) {
				idle.splice(at, 1)
			}
		}
		const claim = (): boolean => {
			if (!active) {
				return false
			}
			active = false
			remove()
			cancelTimer()
			unwatch()
			return true
		}
		const entry: IdleEntry<C> = { client, claim }
		const detach = opener.watchIdle(client, () => {
			if (claim()) {
				safeDestroy(client)
			}
		})
		if (!isActive()) {
			detach()
			return
		}
		unwatch = detach
		while (idle.length >= policy.maxIdle) {
			const oldest = idle.shift()
			if (oldest?.claim() === true) {
				safeEnd(oldest.client)
			}
		}
		if (!isActive()) {
			unwatch()
			return
		}
		idle.push(entry)
		cancelTimer = startIdleTimer(timerContext, policy.idleMillis, () => {
			if (claim()) {
				safeEnd(client)
			}
		})
		if (!isActive()) {
			cancelTimer()
		}
	}
	const closeAll = (): void => {
		closed = true
		for (let entry = idle.pop(); entry !== undefined; entry = idle.pop()) {
			if (entry.claim()) {
				safeEnd(entry.client)
			}
		}
	}
	/**
	 * One opening. A client that opens after its caller stopped waiting (its deadline interrupted it) is given on, so no
	 * opened session is left held.
	 */
	const opening: Effect.Effect<Opening<C>, Refused> = Effect.clockWith((clock) =>
		Effect.callback<Opening<C>, Refused>((resume) => {
			const started = clock.monotonicTimeNanosUnsafe()
			let waiting = true
			const onRejected = (cause: unknown): void => {
				if (!waiting) {
					return
				}
				waiting = false
				resume(
					budgetSpent(cause)
						? Effect.succeed({
								tag: "Spent",
								took: Duration.nanos(clock.monotonicTimeNanosUnsafe() - started)
							})
						: Effect.fail(new Refused({ unavailable: connectFailed(cause) }))
				)
			}
			let opened: Promise<C>
			try {
				opened = opener.open()
			} catch (cause) {
				onRejected(cause)
				return Effect.void
			}
			opened.then((client) => {
				if (waiting) {
					waiting = false
					resume(Effect.succeed({ tag: "Opened", client }))
				} else {
					give(client)
				}
			}, onRejected)
			return Effect.sync(() => {
				waiting = false
			})
		})
	)
	/**
	 * Waits up to `pause` for a session handed back in this instance. A session handed to a wait that then stops
	 * unread (its pause elapsed, or its deadline interrupted it) is given on, so none is left held.
	 */
	const handed = (pause: Duration.Duration): Effect.Effect<Handed<C>> =>
		Effect.suspend(() => {
			const warm = takeIdle()
			if (warm.tag === "Hit") {
				return Effect.succeed<Handed<C>>({ tag: "Handed", client: warm.client })
			}
			const answer = Deferred.makeUnsafe<C>()
			let held: Held<C> = { tag: "Waiting" }
			const waiter: Waiter<C> = {
				take: (client) => {
					if (held.tag !== "Waiting") {
						return false
					}
					held = { tag: "Taken", client }
					return Deferred.doneUnsafe(answer, Effect.succeed(client))
				}
			}
			waiters.push(waiter)
			return Deferred.await(answer).pipe(
				Effect.map((client): Handed<C> => {
					held = { tag: "Read" }
					return { tag: "Handed", client }
				}),
				Effect.timeoutOrElse({
					duration: pause,
					orElse: () => Effect.succeed<Handed<C>>({ tag: "Elapsed" })
				}),
				Effect.ensuring(
					Effect.sync(() => {
						const at = waiters.indexOf(waiter)
						if (at >= 0) {
							waiters.splice(at, 1)
						}
						if (held.tag === "Taken") {
							give(held.client)
						}
						held = { tag: "Read" }
					})
				)
			)
		})
	const syncTimerContext: Effect.Effect<Clock.Clock> = Effect.gen(function* () {
		const clock = yield* Clock.Clock
		if (policy.kind === "bounded") {
			const scheduler = yield* Scheduler.Scheduler
			timerContext = Context.make(Clock.Clock, clock).pipe(
				Context.add(Scheduler.Scheduler, scheduler)
			)
		}
		return clock
	})
	const acquire: Effect.Effect<Acquired<C>, Unavailable> = Effect.gen(function* () {
		const clock = yield* syncTimerContext
		const warm = takeIdle()
		if (warm.tag === "Hit") {
			return { client: warm.client, origin: "Warm" as const }
		}
		const began = clock.monotonicTimeNanosUnsafe()
		for (;;) {
			const reused = takeIdle()
			if (reused.tag === "Hit") {
				return { client: reused.client, origin: "Warm" as const }
			}
			const opened = yield* opening
			if (opened.tag === "Opened") {
				return { client: opened.client, origin: "Fresh" as const }
			}
			const took = Duration.toMillis(opened.took)
			const waited = Number(clock.monotonicTimeNanosUnsafe() - began) / nanosPerMilli
			const draw = yield* Random.next
			const back = yield* handed(Duration.millis(took + draw * Math.max(0, waited - took)))
			if (back.tag === "Handed") {
				return { client: back.client, origin: "Warm" as const }
			}
		}
	}).pipe(Effect.catchTag("Refused", (refused) => Effect.fail(refused.unavailable)))
	const acquireFresh: Effect.Effect<Acquired<C>, Unavailable> = Effect.gen(function* () {
		const clock = yield* syncTimerContext
		const began = clock.monotonicTimeNanosUnsafe()
		for (;;) {
			const opened = yield* opening
			if (opened.tag === "Opened") {
				return { client: opened.client, origin: "Fresh" as const }
			}
			const parked = takeIdle()
			if (parked.tag === "Hit") {
				safeEnd(parked.client)
			}
			const took = Duration.toMillis(opened.took)
			const waited = Number(clock.monotonicTimeNanosUnsafe() - began) / nanosPerMilli
			const draw = yield* Random.next
			yield* Effect.sleep(Duration.millis(took + draw * Math.max(0, waited - took)))
		}
	}).pipe(Effect.catchTag("Refused", (refused) => Effect.fail(refused.unavailable)))
	return { acquire, acquireFresh, give, end: safeDestroy, closeAll }
}
