/**
 * A login's sessions, leased per call from one budget: the login's connection limit, which the server holds for every
 * instance of every deployment at once. No instance owns a share of it and none keeps a session it is not using: a
 * call opens a session when it needs one and ends it when its transaction ends, handing it instead to a call of the same
 * instance already waiting for one. So the sessions a login holds are its calls in flight, and an instance that freezes
 * between calls (a Vercel function, a Worker isolate) holds none while frozen.
 *
 * The budget is the server's: an opening it refuses for the login's limit (53300, too_many_connections: the role's
 * CONNECTION LIMIT, or the server's max_connections) is the budget spent, not a fault, so the call waits for a session to
 * be handed back in its instance or opens again, within its deadline. A hand-back in the instance wakes it at once; a
 * session ended in another instance is no event it can observe (that would take a session of its own, held idle, which
 * a frozen instance must not hold), so between openings it pauses, and no constant paces the pause: it is drawn
 * uniformly between the refused opening's own duration and the time the call has waited so far, both read at run time.
 * So every round costs at least two openings' time, the pauses of calls refused together are decorrelated (no herd
 * opens in lockstep), a session freed elsewhere is taken within at most the time already waited, and the expected
 * openings grow with the logarithm of the wait (each round adds half the wait so far, in expectation). The call's
 * deadline, at most its login's declared SLA, ends the wait; nothing else caps it. Any other refusal ends the acquire.
 *
 * The host's kind is a required variant: where a call's background work runs (a detached fiber on a long-lived
 * process, `waitUntil` on a host whose instances freeze), never whether sessions are kept, since no host keeps one.
 */
import { Data, Deferred, Duration, Effect, Random } from "effect"
import { Unavailable } from "#run/errors.ts"
import { failureOf } from "#run/pg.ts"
import { SecretUnavailable } from "#run/reach.ts"
import { SqlStateCode } from "#run/sqlstate.ts"

/**
 * Where a deployment's instances run: `LongLived`, a process that runs until it is stopped (a container, a VM, a
 * daemon), its background work a detached fiber; `Freezable`, an instance the platform may freeze between requests (a
 * Vercel Fluid function, a Cloudflare Worker isolate), its background work handed to the platform's `waitUntil`.
 */
export type Host =
	| { readonly tag: "LongLived" }
	| { readonly tag: "Freezable"; readonly waitUntil: (promise: Promise<unknown>) => void }

/** Runs `work` after the response on `host`: a detached fiber, or through the platform's `waitUntil`. */
export const backgroundOf =
	(host: Host) =>
	(work: Effect.Effect<void>): Effect.Effect<void> => {
		switch (host.tag) {
			case "LongLived":
				return work.pipe(Effect.forkDetach, Effect.asVoid)
			case "Freezable":
				return Effect.sync(() => host.waitUntil(Effect.runPromise(work)))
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

/** How a lessor opens and ends its clients. */
export interface Opener<C> {
	/** Opens a session; rejects with the server's or the network's error. */
	readonly open: () => Promise<C>
	/** Ends an idle session gracefully; never rejects. */
	readonly end: (client: C) => void
	/** Force-destroys a session after an error, timeout or interruption; never rejects. */
	readonly destroy: (client: C) => void
}

/** A login's sessions over one opener. */
export interface Lessor<C> {
	/** A session: handed back by a call of this instance, or newly opened within the budget. */
	readonly acquire: Effect.Effect<C, Unavailable>
	/** A session whose call ended cleanly: handed to a waiting call of this instance, or ended. */
	readonly give: (client: C) => void
	/** A session after any error or interruption: ended. */
	readonly end: (client: C) => void
}

/** A waiting call: takes a handed session, or answers false once it has stopped waiting. */
interface Waiter<C> {
	readonly take: (client: C) => boolean
}

class Refused extends Data.TaggedError("Refused")<{ readonly unavailable: Unavailable }> {}

/** The lessor of `opener`'s sessions. */
export const lessorOf = <C>(opener: Opener<C>): Lessor<C> => {
	const waiters: Array<Waiter<C>> = []
	const give = (client: C): void => {
		for (let w = waiters.shift(); w !== undefined; w = waiters.shift()) {
			if (w.take(client)) {
				return
			}
		}
		opener.end(client)
	}
	/**
	 * One opening. A client that opens after its caller stopped waiting (its deadline interrupted it) is given on, so no
	 * opened session is left held.
	 */
	const opening: Effect.Effect<Opening<C>, Refused> = Effect.callback<Opening<C>, Refused>(
		(resume) => {
			const started = performance.now()
			let waiting = true
			opener.open().then(
				(client) => {
					if (waiting) {
						waiting = false
						resume(Effect.succeed({ tag: "Opened", client }))
					} else {
						give(client)
					}
				},
				(cause: unknown) => {
					if (!waiting) {
						return
					}
					waiting = false
					resume(
						budgetSpent(cause)
							? Effect.succeed({
									tag: "Spent",
									took: Duration.millis(performance.now() - started)
								})
							: Effect.fail(new Refused({ unavailable: connectFailed(cause) }))
					)
				}
			)
			return Effect.sync(() => {
				waiting = false
			})
		}
	)
	/**
	 * Waits up to `pause` for a session handed back in this instance. A session handed to a wait that then stops
	 * unread (its pause elapsed, or its deadline interrupted it) is given on, so none is left held.
	 */
	const handed = (pause: Duration.Duration): Effect.Effect<Handed<C>> =>
		Effect.suspend(() => {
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
	const acquire: Effect.Effect<C, Unavailable> = Effect.gen(function* () {
		const began = performance.now()
		for (;;) {
			const opened = yield* opening
			if (opened.tag === "Opened") {
				return opened.client
			}
			const took = Duration.toMillis(opened.took)
			const waited = performance.now() - began
			const draw = yield* Random.next
			const back = yield* handed(Duration.millis(took + draw * Math.max(0, waited - took)))
			if (back.tag === "Handed") {
				return back.client
			}
		}
	}).pipe(Effect.catchTag("Refused", (refused) => Effect.fail(refused.unavailable)))
	return { acquire, give, end: opener.destroy }
}
