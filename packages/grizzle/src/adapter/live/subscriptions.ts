import {
	Clock,
	type Context,
	Deferred,
	Duration,
	Effect,
	Option,
	Result,
	type Scope,
	Stream
} from "effect"
import type { Expiry } from "#adapter/db/claims.ts"
import type { ServerError } from "#adapter/errors/failures.ts"
import { sourceCallError, watchEnded } from "#adapter/live/call-error.ts"
import { addRoutes, removeRoutes, route, type RouteIndex } from "#adapter/live/router.ts"
import type { ChangeSink, ChangeSource, SourceLoss, SourceRefusal } from "#adapter/live/source.ts"
import { ownServices } from "#adapter/services.ts"
import type { AnswerFailure, FailureOf, KeyedList, ReadState } from "#compiler/live/index.ts"
import { defect, type RouteKey } from "#compiler/plan/runtime.ts"

/**
 * A layer's live reads: one registry per DbLayer, explicit state its scope owns and closes (pool/served.ts
 * ServedSessions), which holds the layer's one change source (live/source.ts) and the routing index of every
 * subscription registered on it (live/router.ts).
 *
 * The source is opened when the first read registers, in a scope of the layer's own, so it outlives every subscription
 * and closes with the layer; once it is lost, every subscription on it ends, and the next read to register opens
 * another. A source that does not open ends the read that waited for it, and the next opens another.
 *
 * A subscription is registered before its first read begins, so every change its first read's snapshot misses is
 * routed to it: its state is `clean`, `marked` once a change touched its rows since its last read began, or `ended`
 * with the error that ends it. A change only marks it, so a write rate costs it nothing; a read only clears it, just
 * before it begins, so any change after that marks it again. Its stream re-reads only when it is pulled and marked:
 * Effect's backpressure is its coalescing, and what it holds is the one value its client last received.
 */
type SubscriptionState =
	| { readonly kind: "clean" }
	| { readonly kind: "marked" }
	| { readonly kind: "ended"; readonly error: AnswerFailure<"live"> }

const cleanState: SubscriptionState = { kind: "clean" }
const markedState: SubscriptionState = { kind: "marked" }

/** One registered read: its state, and the wait of its stream for the state to leave `clean`, if it waits. */
interface Subscription {
	state: SubscriptionState
	waiting: Deferred.Deferred<void> | undefined
}

/** The subscription's stream, waiting for its state to leave `clean`, resumed. */
const wake = (subscription: Subscription): void => {
	const waiting = subscription.waiting
	if (waiting !== undefined) {
		subscription.waiting = undefined
		Deferred.doneUnsafe(waiting, Effect.void)
	}
}

/** A change touched the subscription's rows: a clean one is marked; a marked or ended one stays as it is. */
const markSubscription = (subscription: Subscription): void => {
	if (subscription.state.kind === "clean") {
		subscription.state = markedState
		wake(subscription)
	}
}

/** The subscription ended with `error`, unless it already ended: the error it stands ended with, its first. */
const endSubscription = (
	subscription: Subscription,
	error: AnswerFailure<"live">
): AnswerFailure<"live"> => {
	const state = subscription.state
	if (state.kind === "ended") {
		return state.error
	}
	subscription.state = { kind: "ended", error }
	wake(subscription)
	return error
}

/** The subscription's state once it is no longer clean: marked, or ended. */
const settled = (
	subscription: Subscription
): Effect.Effect<Exclude<SubscriptionState, { readonly kind: "clean" }>> =>
	Effect.suspend(() => {
		const state = subscription.state
		if (state.kind !== "clean") {
			return Effect.succeed(state)
		}
		const waiting = Deferred.makeUnsafe<void>()
		subscription.waiting = waiting
		return waiting.pipe(
			Deferred.await,
			Effect.flatMap(() => settled(subscription))
		)
	})

/**
 * One opening of the layer's change source and what it routes to: `opening` until its source succeeds, `open` while
 * keys reach its index, and `lost` with the error that ended it, after which it routes nothing again. Its subscriptions
 * are its members, each under its keys in its index; `opened` is done once it leaves `opening`, and `ended` once it is
 * lost, which closes the scope its source runs in.
 */
interface Generation {
	state:
		| { readonly kind: "opening" }
		| { readonly kind: "open" }
		| { readonly kind: "lost"; readonly error: FailureOf<"watch"> }
	readonly members: Set<Subscription>
	readonly index: RouteIndex<Subscription>
	readonly opened: Deferred.Deferred<void, FailureOf<"watch">>
	readonly ended: Deferred.Deferred<void>
}

/** A server's report as a read's error states it: its message, and its hint where it gives one. */
const reported = (error: ServerError): string =>
	error.hint === undefined ? error.message : `${error.message} (${error.hint})`

/**
 * The words a source's refusal or loss ends a read with: the server's own report keeps its hint, which names the
 * setting a refusal like 53400's asks to raise, its leader's as its own; any other cause's message.
 */
const sourceMessage = (reason: SourceRefusal | SourceLoss): string =>
	reason._tag === "ServerError"
		? reported(reason)
		: reason._tag === "LeaderFailed" && reason.reason._tag === "ServerError"
			? `the installation's live leader in this process failed: ${reported(reason.reason)}`
			: reason.message

/**
 * The error a source's refusal or loss ends a read with, by its cause (live/call-error.ts sourceCallError): a client
 * calls again after `unavailable`, never after `credentialRefused`, `failed` or `stale`.
 */
const sourceError = (reason: SourceRefusal | SourceLoss): FailureOf<"watch"> =>
	sourceCallError(reason, sourceMessage(reason))

/** The error a source's scope closing ends its reads with: the layer was released. */
const sourceClosed = (): FailureOf<"watch"> =>
	watchEnded("SourceClosed", "the DbLayer the live read was registered on has been released")

/** The error a read's token's expiry ends it with. */
const tokenExpired = (): FailureOf<"watch"> =>
	watchEnded("TokenExpired", "the token the Db was opened with expired")

/** The generation open: a subscription waiting for it registers. */
const openGeneration = (generation: Generation): void => {
	if (generation.state.kind === "opening") {
		generation.state = { kind: "open" }
		Deferred.doneUnsafe(generation.opened, Effect.void)
	}
}

/**
 * The generation lost with `error`, unless it already is: a subscription waiting for it is refused, every member ends,
 * and its source's scope closes.
 */
const loseGeneration = (generation: Generation, error: FailureOf<"watch">): void => {
	if (generation.state.kind === "lost") {
		return
	}
	generation.state = { kind: "lost", error }
	Deferred.doneUnsafe(generation.opened, Effect.fail(error))
	for (const member of generation.members) {
		endSubscription(member, error)
	}
	Deferred.doneUnsafe(generation.ended, Effect.void)
}

/**
 * How a live read's answer is made (db/handles.ts liveAnswer): its events of one run settled into its state from before
 * its reset (live/fold.ts fold), the least change from one value to another as those events (live/fold.ts diffList),
 * and its `ready`, its error and its `end`.
 */
export interface LiveAnswer<Row extends object, E> {
	readonly settle: (events: ReadonlyArray<E>) => ReadState<Row, AnswerFailure<"live">>
	readonly diff: (previous: KeyedList<Row>, next: KeyedList<Row>) => ReadonlyArray<E>
	readonly ready: E
	readonly error: (error: AnswerFailure<"live">) => E
	readonly end: E
}

/**
 * A read registered live: `read`, one run of it, its answer's events from its reset to its ready or its error, the
 * same statement on the same Db's frame each time it runs, so every run has the subscription's login, role and claims;
 * how its answer is made; the routing keys its changes reach it by (live/router.ts routeKeys); and its Db's expiry,
 * which ends it.
 */
export interface LiveRequest<Row extends object, E> {
	readonly read: Stream.Stream<E>
	readonly answer: LiveAnswer<Row, E>
	readonly keys: ReadonlyArray<RouteKey>
	readonly expiry: Expiry
}

/**
 * A registered read's answer: `initial`, its first run's events as they come, or the error its source's refusal ends it
 * with; then `changes`, after its `ready`: each run's change followed by `ready`, so a client's value is whole at a
 * run's snapshot exactly at each `ready`, then the error that ends it and `end`; or `end` alone after an initial error.
 * `changes` is taken once, by one consumer, whose waits are the subscription's one waiter: a second run of it dies, so
 * no second consumer can take the first's wait and leave it waiting for good; a run its consumer interrupts marks the
 * subscription again. `turn` is one turn now, never waiting for a change: none where the subscription is clean or its
 * run read the same value, else that run's events. `state` reads where its subscription stands now:
 * `clean`, `marked` or `ended`.
 */
export interface Live<E> {
	readonly initial: Stream.Stream<E>
	readonly changes: Stream.Stream<E>
	readonly turn: Effect.Effect<Option.Option<ReadonlyArray<E>>>
	readonly state: Effect.Effect<SubscriptionState["kind"]>
}

/** The layer's registry: what a live read registers on, for as long as the scope it registers in. */
export interface Subscriptions {
	readonly register: <Row extends object, E>(
		request: LiveRequest<Row, E>
	) => Effect.Effect<Live<E>, never, Scope.Scope>
}

/**
 * A read registered and ended at once with `error`: its initial answer the error, then its end, as every later turn's;
 * where it stands read by `state`.
 */
const endedLive = <Row extends object, E>(
	answer: LiveAnswer<Row, E>,
	error: AnswerFailure<"live">,
	state: Live<E>["state"]
): Live<E> => ({
	initial: Stream.make(answer.error(error)),
	changes: Stream.make(answer.end),
	turn: Effect.succeedSome([answer.end]),
	state
})

/**
 * The registry of no installation's live source: a live source's built over a login whose served file holds none
 * (pool/live.ts), and a layer's whose login's file holds none (pool/served.ts), which none of its own calls reaches,
 * since it has no watched read. A read registered on it, which only a layer of another login of the installation
 * provided with such a source can register, ends at once with `failed`, and nothing connects.
 */
export const unsourced: Subscriptions = {
	register: (request) =>
		Effect.sync(() => {
			const error = watchEnded(
				"Unsourced",
				"the live source was built over a login whose served file holds no live source: build it over one that serves a read"
			)
			return endedLive(request.answer, error, Effect.succeed<SubscriptionState["kind"]>("ended"))
		})
}

/** What one turn of a live read came to: a change, with the value it leaves, or the error that ends the read. */
type Turn<Row extends object, E> =
	| {
			readonly kind: "changed"
			readonly changes: ReadonlyArray<E>
			readonly value: KeyedList<Row>
	  }
	| { readonly kind: "ended"; readonly error: AnswerFailure<"live"> }

/**
 * What one run of a live read came to: a turn (Turn), or the same value read again, `unchanged`, with what it read. A
 * read retries nothing: its every failure ends it (wire/batch.ts asReadFailure).
 */
type Ran<Row extends object, E> =
	| Turn<Row, E>
	| { readonly kind: "unchanged"; readonly value: KeyedList<Row> }

/**
 * `effect` bounded by `expiry`: at the expiry's instant it is interrupted and `expired` answers in its place, and at
 * once when the instant has passed.
 */
const expiring = <A>(
	expiry: Expiry,
	effect: Effect.Effect<A>,
	expired: Effect.Effect<A>
): Effect.Effect<A> => {
	switch (expiry.kind) {
		case "never":
			return effect
		case "at":
			return Effect.flatMap(Clock.currentTimeMillis, (now) =>
				now >= expiry.epochMillis
					? expired
					: Effect.raceFirst(
							effect,
							Duration.millis(expiry.epochMillis - now).pipe(Effect.sleep, Effect.andThen(expired))
						)
			)
	}
}

/**
 * The registry of a layer whose change source is `source`, built in the layer's scope, under the layer's own services
 * (services.ts ownServices), which each generation's source runs under.
 */
export const makeSubscriptions = (
	source: ChangeSource
): Effect.Effect<Subscriptions, never, Scope.Scope> =>
	Effect.gen(function* () {
		const layer = yield* Effect.scope
		const services = yield* ownServices()
		const registry: { current: Generation | undefined } = { current: undefined }

		const sinkOf = (generation: Generation): ChangeSink => ({
			touched: (key) => {
				route(generation.index, key, markSubscription)
			},
			lost: (reason) => {
				loseGeneration(generation, sourceError(reason))
			}
		})

		/**
		 * The generation's source opened in a scope of its own, which closes once the generation is lost, its source's
		 * refusal or a loss while it opens losing it; the scope of the fiber that runs it is the layer's, whose end
		 * interrupts it and loses it. It runs under the layer's own services, in place of the context of the read whose
		 * registering started it, so the source every later read shares is traced under no read's trace and holds none of
		 * its services.
		 */
		const run = (generation: Generation): Effect.Effect<void> =>
			source.open(sinkOf(generation)).pipe(
				Effect.matchEffect({
					onFailure: (refusal) =>
						Effect.sync(() => {
							loseGeneration(generation, sourceError(refusal))
						}),
					onSuccess: () =>
						Effect.flatMap(
							Effect.sync(() => {
								openGeneration(generation)
							}),
							() => Deferred.await(generation.ended)
						)
				}),
				Effect.raceFirst(Deferred.await(generation.ended)),
				Effect.scoped,
				Effect.ensuring(
					Effect.sync(() => {
						loseGeneration(generation, sourceClosed())
						if (registry.current === generation) {
							registry.current = undefined
						}
					})
				)
			)

		/** The generation subscriptions register on: the current one, or a new one, its source opening. */
		const generationNow: Effect.Effect<Generation> = Effect.suspend(() => {
			const current = registry.current
			if (current !== undefined && current.state.kind !== "lost") {
				return Effect.succeed(current)
			}
			const generation: Generation = {
				state: { kind: "opening" },
				members: new Set(),
				index: new Map(),
				opened: Deferred.makeUnsafe(),
				ended: Deferred.makeUnsafe()
			}
			registry.current = generation
			return run(generation).pipe(
				Effect.updateContext((_: Context.Context<never>): Context.Context<never> => services),
				Effect.forkIn(layer),
				Effect.as(generation)
			)
		})

		const register = <Row extends object, E>(
			request: LiveRequest<Row, E>
		): Effect.Effect<Live<E>, never, Scope.Scope> =>
			Effect.gen(function* () {
				const { answer } = request
				const subscription: Subscription = { state: cleanState, waiting: undefined }
				const state = Effect.sync(() => subscription.state.kind)
				const generation = yield* generationNow
				const opened = yield* generation.opened.pipe(Deferred.await, Effect.result)
				const standing = generation.state
				if (Result.isFailure(opened) || standing.kind !== "open") {
					const error = Result.isFailure(opened)
						? opened.failure
						: standing.kind === "lost"
							? standing.error
							: sourceClosed()
					endSubscription(subscription, error)
					return endedLive(answer, error, state)
				}
				generation.members.add(subscription)
				addRoutes(generation.index, subscription, request.keys)
				yield* Effect.addFinalizer(() =>
					Effect.sync(() => {
						generation.members.delete(subscription)
						removeRoutes(generation.index, subscription, request.keys)
					})
				)
				const first = Deferred.makeUnsafe<ReadState<Row, AnswerFailure<"live">>>()
				const seen: Array<E> = []
				const initial = request.read.pipe(
					Stream.mapArray((events) => {
						for (const event of events) {
							seen.push(event)
						}
						return events
					}),
					Stream.onEnd(
						Effect.sync(() => {
							const folded = answer.settle(seen)
							switch (folded._tag) {
								case "ready":
									holding.value = folded.value
									break
								case "failed":
									endSubscription(subscription, folded.error)
									break
								case "opening":
								case "provisional":
									break
							}
							Deferred.doneUnsafe(first, Effect.succeed(folded))
						})
					)
				)

				/**
				 * The subscription ended with `error` (endSubscription), the one way a turn ends it: the turn of its end,
				 * the error it stands ended with, the first, so every later turn, `state` and a mark read it ended.
				 */
				const ending = (error: AnswerFailure<"live">): Effect.Effect<Turn<Row, E>> =>
					Effect.sync(() => ({ kind: "ended", error: endSubscription(subscription, error) }))

				/** The turn of the read's token's expiry: the subscription ended with tokenExpired. */
				const expired = Effect.suspend(() => ending(tokenExpired()))

				/** The value the subscription's client holds: the one its initial run or its last batch left. */
				const holding: { value: KeyedList<Row> | undefined } = { value: undefined }

				/**
				 * One run of the read from the held value, the subscription marked: it clears the mark, unless it ended
				 * meanwhile, runs the read, and answers the change from the held value to what it read, or `unchanged` with
				 * what it read where that is the same value; an error ends it. A run interrupted marks
				 * the subscription again, so a later pull runs it. The value is held only where its caller sends the change
				 * (hold), so a change a consumer never received is diffed again.
				 */
				const rerun = (value: KeyedList<Row>): Effect.Effect<Ran<Row, E>> =>
					Effect.suspend(() => {
						if (subscription.state.kind === "marked") {
							subscription.state = cleanState
						}
						return Effect.flatMap(
							request.read.pipe(Stream.runCollect),
							(events): Effect.Effect<Ran<Row, E>> => {
								const after = answer.settle(events)
								switch (after._tag) {
									case "ready": {
										const changes = answer.diff(value, after.value)
										return Effect.succeed(
											changes.length > 0
												? { kind: "changed", changes, value: after.value }
												: { kind: "unchanged", value: after.value }
										)
									}
									case "failed":
										return ending(after.error)
									case "opening":
									case "provisional":
										return Effect.sync(() =>
											defect("a live read's run ended before its ready or its error")
										)
								}
							}
						).pipe(
							Effect.onInterrupt(() =>
								Effect.sync(() => {
									markSubscription(subscription)
								})
							)
						)
					})

				/** `value` held: what a turn's run read, once its change is sent or found none. */
				const hold = (value: KeyedList<Row>): void => {
					holding.value = value
				}

				/** The value held, once the initial run reached it: what every turn runs from. */
				const held = (value: KeyedList<Row> | undefined): Effect.Effect<KeyedList<Row>> =>
					value === undefined
						? Effect.sync(() => defect("a live read's turn ran before its initial value"))
						: Effect.succeed(value)

				/**
				 * The subscription's next change from the value its client holds: it waits until it is marked, then runs
				 * the read, again at once while a run changes nothing, since its progress is bound
				 * to commits, never to a time; its own end ends it.
				 */
				const next: Effect.Effect<Turn<Row, E>> = Effect.flatMap(
					settled(subscription),
					(mark): Effect.Effect<Turn<Row, E>> =>
						mark.kind === "ended"
							? Effect.succeed({ kind: "ended", error: mark.error })
							: Effect.flatMap(
									Effect.suspend(() => held(holding.value)).pipe(Effect.flatMap(rerun)),
									(turn): Effect.Effect<Turn<Row, E>> => {
										switch (turn.kind) {
											case "unchanged":
												hold(turn.value)
												return next
											case "changed":
											case "ended":
												return Effect.succeed(turn)
										}
									}
								)
				)

				/** A turn's events: its change then `ready`, or its error then `end`. */
				const eventsOf = (turn: Turn<Row, E>): ReadonlyArray<E> =>
					turn.kind === "changed"
						? [...turn.changes, answer.ready]
						: [answer.error(turn.error), answer.end]

				const live: Stream.Stream<E> = Stream.paginate(true, () =>
					Effect.map(
						expiring(request.expiry, next, expired),
						(turn): readonly [ReadonlyArray<E>, Option.Option<boolean>] => {
							if (turn.kind === "changed") {
								hold(turn.value)
								return [eventsOf(turn), Option.some(true)]
							}
							return [eventsOf(turn), Option.none()]
						}
					)
				)

				/**
				 * Whether the registration's `changes` was taken: it is handed to one consumer, once, whose waits are the
				 * subscription's one waiter (settled), so no second consumer can take the first's place and leave it
				 * waiting for a mark that wakes only the second.
				 */
				const handout = { taken: false }
				const changes: Stream.Stream<E> = Stream.unwrap(
					Effect.sync(() => {
						if (handout.taken) {
							return Stream.fromEffect(
								Effect.sync(() =>
									defect(
										"a live read's changes are taken once: a second consumer would take the first's wait"
									)
								)
							)
						}
						handout.taken = true
						return first.pipe(
							Deferred.await,
							Effect.map((folded) => (folded._tag === "ready" ? live : Stream.make(answer.end))),
							Stream.unwrap
						)
					})
				)

				/**
				 * One turn now, never waiting: none where the subscription is clean; its error then `end` where it ended;
				 * else its read run (rerun) under its expiry, its change then `ready`
				 * where it changed the held value, its error then `end` where it ended, none where it read the same value.
				 */
				const once: Effect.Effect<Option.Option<ReadonlyArray<E>>> = Effect.suspend(() => {
					const mark = subscription.state
					switch (mark.kind) {
						case "clean":
							return Effect.succeedNone
						case "ended":
							return Effect.succeedSome(eventsOf({ kind: "ended", error: mark.error }))
						case "marked":
							return Effect.flatMap(
								held(holding.value).pipe(
									Effect.flatMap((value) => expiring(request.expiry, rerun(value), expired))
								),
								(ran): Effect.Effect<Option.Option<ReadonlyArray<E>>> => {
									switch (ran.kind) {
										case "unchanged":
											hold(ran.value)
											return Effect.succeedNone
										case "changed":
											hold(ran.value)
											return Effect.succeedSome(eventsOf(ran))
										case "ended":
											return Effect.succeedSome(eventsOf(ran))
									}
								}
							)
					}
				})

				const turn: Effect.Effect<Option.Option<ReadonlyArray<E>>> = first.pipe(
					Deferred.await,
					Effect.flatMap((folded) =>
						folded._tag === "ready" ? once : Effect.succeedSome([answer.end])
					)
				)
				return { initial, changes, turn, state }
			})

		return { register }
	})
