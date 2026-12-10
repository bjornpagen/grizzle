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
 * An installation's live reads in one process: one registry (LiveRegistry), built in LiveSource.layer's scope (pool/live.ts
 * makeLiveSource), explicit state that scope owns and closes, which holds the installation's one change source
 * (live/source.ts) and the routing index of every subscription registered on it (live/router.ts). Each DbLayer of the
 * installation takes its own registrations from it in its own scope (LiveRegistry `layer`, pool/served.ts
 * ServedSessions), so a DbLayer's release ends every live read registered through it, `unavailable`, `layerReleased`,
 * and the LiveSource layer's release ends every one; a read registered after either release ends at once, as it would.
 *
 * The source is opened when the first read registers, in a scope of the registry's own, so it outlives every
 * subscription and closes with the registry; once it is lost, every subscription on it ends, and the next read to
 * register opens another. A source that does not open ends the read that waited for it, and the next opens another.
 *
 * A subscription is registered before its first read begins, so every change its first read's snapshot misses is
 * routed to it: its state is `clean`, `waiting` once its consumer waits for it to leave `clean`, `marked` once a change
 * touched its rows since its last read began, `ended` with the error that ends it, `ending` where its consumer was
 * already told that error (its first run's), and `over` once its consumer was told its end, after which it is
 * deregistered and nothing follows. A change only marks it, so a write rate costs it nothing; a read only clears it,
 * just before it begins, so any change after that marks it again. Its consumer re-reads only when it is pulled and
 * marked: Effect's backpressure is its coalescing, and what it holds is the one value its client last received.
 */
type SubscriptionState =
	| { readonly kind: "clean" }
	| { readonly kind: "waiting"; readonly wake: Deferred.Deferred<void> }
	| { readonly kind: "marked" }
	| { readonly kind: "ended"; readonly error: AnswerFailure<"live"> }
	| { readonly kind: "ending"; readonly error: AnswerFailure<"live"> }
	| { readonly kind: "over"; readonly error: AnswerFailure<"live"> }

/** Where a subscription stands, as its observer reads it: `clean`, `marked`, or `ended` however much of it was told. */
export type Standing = "clean" | "marked" | "ended"

/** Each state's standing (Standing): a waiting subscription is clean, and an ended one ended however it was told. */
const standings: { readonly [K in SubscriptionState["kind"]]: Standing } = {
	clean: "clean",
	waiting: "clean",
	marked: "marked",
	ended: "ended",
	ending: "ended",
	over: "ended"
}

const cleanState: SubscriptionState = { kind: "clean" }
const markedState: SubscriptionState = { kind: "marked" }

/** One registered read: its state. */
interface Subscription {
	state: SubscriptionState
}

/** A change touched the subscription's rows: a clean one is marked, a waiting one marked and woken; else it stays. */
const markSubscription = (subscription: Subscription): void => {
	const state = subscription.state
	switch (state.kind) {
		case "waiting":
			subscription.state = markedState
			Deferred.doneUnsafe(state.wake, Effect.void)
			return
		case "clean":
			subscription.state = markedState
			return
		case "marked":
		case "ended":
		case "ending":
		case "over":
			return
	}
}

/** The subscription ended with `error`, unless it already ended: the error it stands ended with, its first. */
const endSubscription = (
	subscription: Subscription,
	error: AnswerFailure<"live">
): AnswerFailure<"live"> => {
	const state = subscription.state
	switch (state.kind) {
		case "ended":
		case "ending":
		case "over":
			return state.error
		case "waiting":
			subscription.state = { kind: "ended", error }
			Deferred.doneUnsafe(state.wake, Effect.void)
			return error
		case "clean":
		case "marked":
			subscription.state = { kind: "ended", error }
			return error
	}
}

/** The subscription's state once it is no longer clean: marked, or ended however much of it was told. */
const settled = (
	subscription: Subscription
): Effect.Effect<Exclude<SubscriptionState, { readonly kind: "clean" | "waiting" }>> =>
	Effect.suspend(() => {
		const state = subscription.state
		switch (state.kind) {
			case "clean":
			case "waiting": {
				const wake = Deferred.makeUnsafe<void>()
				subscription.state = { kind: "waiting", wake }
				return wake.pipe(
					Deferred.await,
					Effect.flatMap(() => settled(subscription))
				)
			}
			case "marked":
			case "ended":
			case "ending":
			case "over":
				return Effect.succeed(state)
		}
	})

/**
 * One opening of the installation's change source and what it routes to: opening until `opened` is done, open while
 * `opened` succeeded and `ended` is not done, keys reaching its index, and lost once `ended` is done, with the error that
 * lost it, after which it routes nothing again; `opened` fails with that error where it is lost while opening. Its
 * lifecycle is these two Deferreds alone, so no other field restates it. Its subscriptions are its members, each under
 * its keys in its index; `ended` closes the scope its source runs in.
 */
interface Generation {
	readonly members: Set<Subscription>
	readonly index: RouteIndex<Subscription>
	readonly opened: Deferred.Deferred<void, FailureOf<"watch">>
	readonly ended: Deferred.Deferred<FailureOf<"watch">>
}

/**
 * Where the registry stands: no generation yet or since the last was lost (`idle`), one generation it routes to
 * (`active`), or its scope closed, LiveSource.layer released (`closed`), after which no read registers.
 */
type RegistryState =
	| { readonly kind: "idle" }
	| { readonly kind: "active"; readonly generation: Generation }
	| { readonly kind: "closed" }

/** A server's report as a read's error states it: its message, and its hint where it gives one. */
const reported = (error: ServerError): string =>
	error.hint._tag === "Said" ? `${error.message} (${error.hint.text})` : error.message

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

/** The error the registry's scope closing ends its reads with: the LiveSource layer was released. */
const sourceClosed = (): FailureOf<"watch"> =>
	watchEnded(
		"SourceClosed",
		"the LiveSource layer the live read was registered on has been released"
	)

/** The error a DbLayer's release ends the live reads registered through it with. */
const layerReleased = (): FailureOf<"watch"> =>
	watchEnded("LayerReleased", "the DbLayer the live read's Db was opened under has been released")

/** The error a read's token's expiry ends it with. */
const tokenExpired = (): FailureOf<"watch"> =>
	watchEnded("TokenExpired", "the token the Db was opened with expired")

/** The generation open, unless it was lost while it opened: a subscription waiting for it registers. */
const openGeneration = (generation: Generation): void => {
	Deferred.doneUnsafe(generation.opened, Effect.void)
}

/**
 * The generation lost with `error`, unless it already is: a subscription waiting for it is refused, every member ends,
 * and its source's scope closes.
 */
const loseGeneration = (generation: Generation, error: FailureOf<"watch">): void => {
	if (Deferred.isDoneUnsafe(generation.ended)) {
		return
	}
	Deferred.doneUnsafe(generation.ended, Effect.succeed(error))
	Deferred.doneUnsafe(generation.opened, Effect.fail(error))
	for (const member of generation.members) {
		endSubscription(member, error)
	}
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
 * with; then its later turns, each run's change followed by `ready`, so a client's value is whole at a run's snapshot
 * exactly at each `ready`, then the error that ends it and `end`, or `end` alone after an initial error, after which
 * nothing follows and the subscription is deregistered. One consumer takes its turns, one way: `changes`, every turn as
 * it comes, waiting for each change, or `turn`, one turn now, never waiting, what it tells (Told): nothing where the
 * subscription is clean or its run read the same value, or once its end was told. Both take their turns from the one engine (engineOf), the
 * token's expiry ending either; a second consumer, of either way, dies, so none can take the first's wait and leave it
 * waiting for good. A run its consumer interrupts marks the subscription again. `state` reads where its subscription
 * stands now (Standing).
 */
export interface Live<E> {
	readonly initial: Stream.Stream<E>
	readonly changes: Stream.Stream<E>
	readonly turn: Effect.Effect<Told<E>>
	readonly state: Effect.Effect<Standing>
}

/** A DbLayer's registrations: what a live read registers on, for as long as the scope it registers in. */
export interface Subscriptions {
	readonly register: <Row extends object, E>(
		request: LiveRequest<Row, E>
	) => Effect.Effect<Live<E>, never, Scope.Scope>
}

/**
 * The installation's live source as a process holds it (pool/live.ts LiveSource.layer): each DbLayer of the
 * installation takes its registrations from it in its own scope (`layer`), whose close ends every live read
 * registered through them.
 */
export interface LiveRegistry {
	readonly layer: Effect.Effect<Subscriptions, never, Scope.Scope>
}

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
			return endedLive(request.answer, error)
		})
}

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

/** How a turn is taken: waiting for a change, as `changes` takes each (`waits`), or now, as `turn` does (`now`). */
type Pace = "waits" | "now"

/**
 * What one turn of a registered read tells its consumer: nothing now (`none`); a change, its events then `ready`
 * (`change`); or its end, its error then `end` or `end` alone, after which nothing follows (`end`).
 */
export type Told<E> =
	| { readonly kind: "none" }
	| { readonly kind: "change"; readonly events: ReadonlyArray<E> }
	| { readonly kind: "end"; readonly events: ReadonlyArray<E> }

const toldNone: Told<never> = { kind: "none" }

/** One turn of a registered read, at its pace (Pace). */
type TakeTurn<E> = (pace: Pace) => Effect.Effect<Told<E>>

/**
 * What an ended subscription has yet to tell its consumer, leaving it `over` and deregistered (`retire`) once it is
 * told: its error then `end` where nothing of its end was told, `end` alone where its error was (`ending`), and nothing
 * once it is over.
 */
const tell = <Row extends object, E>(
	subscription: Subscription,
	answer: LiveAnswer<Row, E>,
	retire: () => void,
	state: Extract<SubscriptionState, { readonly kind: "ended" | "ending" | "over" }>
): Told<E> => {
	switch (state.kind) {
		case "over":
			return toldNone
		case "ended":
		case "ending":
			subscription.state = { kind: "over", error: state.error }
			retire()
			return {
				kind: "end",
				events: state.kind === "ended" ? [answer.error(state.error), answer.end] : [answer.end]
			}
	}
}

/** The subscription's end told (tell), once it stands ended. */
const tellEnded = <Row extends object, E>(
	subscription: Subscription,
	answer: LiveAnswer<Row, E>,
	retire: () => void
): Told<E> => {
	const state = subscription.state
	switch (state.kind) {
		case "ended":
		case "ending":
		case "over":
			return tell(subscription, answer, retire, state)
		case "clean":
		case "waiting":
		case "marked":
			return defect("a subscription told its end stands ended")
	}
}

/**
 * The one engine of a registered read's turns, from `value`, the value its first run left: each turn waits until the
 * subscription is marked or ends (`waits`), or tells nothing at once where it is clean (`now`), then runs the read
 * from the value its client holds, again while a run reads the same value under `waits`, since its progress is bound
 * to commits, never to a time. A run clears the mark just before it begins, unless the subscription ended meanwhile,
 * and tells the change from the held value to what it read, holding what it read; a run interrupted marks the
 * subscription again, so a later turn runs it. Every turn is bounded by the token's expiry, which ends the subscription
 * with `tokenExpired`, clean or marked alike; an ended subscription tells its end (tell) once, then nothing.
 */
const engineOf = <Row extends object, E>(
	request: LiveRequest<Row, E>,
	subscription: Subscription,
	retire: () => void,
	value: KeyedList<Row>
): TakeTurn<E> => {
	const { answer } = request
	const holding = { value }
	const ended = (error: AnswerFailure<"live">): Effect.Effect<Told<E>> =>
		Effect.sync(() => {
			endSubscription(subscription, error)
			return tellEnded(subscription, answer, retire)
		})
	const run: Effect.Effect<ReadState<Row, AnswerFailure<"live">>> = Effect.suspend(() => {
		if (subscription.state.kind === "marked") {
			subscription.state = cleanState
		}
		return Effect.map(request.read.pipe(Stream.runCollect), answer.settle).pipe(
			Effect.onInterrupt(() =>
				Effect.sync(() => {
					markSubscription(subscription)
				})
			)
		)
	})
	const step = (pace: Pace): Effect.Effect<Told<E>> =>
		Effect.suspend(() => {
			const state = subscription.state
			switch (state.kind) {
				case "ended":
				case "ending":
				case "over":
					return Effect.succeed(tell(subscription, answer, retire, state))
				case "clean":
				case "waiting":
					return pace === "now"
						? Effect.succeed(toldNone)
						: Effect.flatMap(settled(subscription), () => step(pace))
				case "marked":
					return Effect.flatMap(run, (after): Effect.Effect<Told<E>> => {
						switch (after._tag) {
							case "ready": {
								const changes = answer.diff(holding.value, after.value)
								holding.value = after.value
								return changes.length > 0
									? Effect.succeed({ kind: "change", events: [...changes, answer.ready] })
									: pace === "now"
										? Effect.succeed(toldNone)
										: step(pace)
							}
							case "failed":
								return ended(after.error)
							case "opening":
							case "provisional":
								return Effect.sync(() =>
									defect("a live read's run ended before its ready or its error")
								)
						}
					})
			}
		})
	return (pace) =>
		expiring(
			request.expiry,
			step(pace),
			Effect.suspend(() => ended(tokenExpired()))
		)
}

/**
 * The engine of a subscription that ended before its first value, its consumer told its error (`ending`): its one turn
 * tells its end (tell), then nothing.
 */
const endedEngine =
	<Row extends object, E>(
		answer: LiveAnswer<Row, E>,
		subscription: Subscription,
		retire: () => void
	): TakeTurn<E> =>
	() =>
		Effect.sync(() => tellEnded(subscription, answer, retire))

/**
 * The answer of a registered read whose first run is `initial` and whose turns `engine` takes, once it is known: its
 * one consumer takes them as `changes` or as `turn`, never both and never twice (`driver`).
 */
const liveOf = <E>(
	initial: Stream.Stream<E>,
	engine: Deferred.Deferred<TakeTurn<E>>,
	subscription: Subscription
): Live<E> => {
	const driver: { taken: "none" | "changes" | "turn" } = { taken: "none" }
	const take = (way: "changes" | "turn"): Effect.Effect<TakeTurn<E>> =>
		Effect.suspend(() => {
			if (driver.taken !== "none" && !(way === "turn" && driver.taken === "turn")) {
				return Effect.sync(() =>
					defect(
						"a live read's turns are taken by one consumer, one way: a second would take the first's wait"
					)
				)
			}
			driver.taken = way
			return Deferred.await(engine)
		})
	const changes: Stream.Stream<E> = take("changes").pipe(
		Effect.map((turnOf) =>
			Stream.paginate(true, () =>
				turnOf("waits").pipe(
					Effect.map((told): readonly [ReadonlyArray<E>, Option.Option<boolean>] => {
						switch (told.kind) {
							case "change":
								return [told.events, Option.some(true)]
							case "end":
								return [told.events, Option.none()]
							case "none":
								return [[], Option.none()]
						}
					})
				)
			)
		),
		Stream.unwrap
	)
	return {
		initial,
		changes,
		turn: take("turn").pipe(Effect.flatMap((turnOf) => turnOf("now"))),
		state: Effect.sync(() => standings[subscription.state.kind])
	}
}

/** A read registered and ended at once with `error`: its initial answer the error, then its end, then nothing. */
const endedLive = <Row extends object, E>(
	answer: LiveAnswer<Row, E>,
	error: AnswerFailure<"live">
): Live<E> => {
	const subscription: Subscription = { state: { kind: "ending", error } }
	const engine = Deferred.makeUnsafe<TakeTurn<E>>()
	Deferred.doneUnsafe(engine, Effect.succeed(endedEngine(answer, subscription, () => {})))
	return liveOf(Stream.make(answer.error(error)), engine, subscription)
}

/** The registry of no installation's live source: every DbLayer's registrations are unsourced. */
export const unsourcedRegistry: LiveRegistry = { layer: Effect.succeed(unsourced) }

/**
 * The registry of an installation whose change source is `source`, built in LiveSource.layer's scope, under that
 * layer's own services (services.ts ownServices), which each generation's source runs under.
 */
export const makeSubscriptions = (
	source: ChangeSource
): Effect.Effect<LiveRegistry, never, Scope.Scope> =>
	Effect.gen(function* () {
		const scope = yield* Effect.scope
		const services = yield* ownServices()
		const registry: { state: RegistryState } = { state: { kind: "idle" } }
		yield* Effect.addFinalizer(() =>
			Effect.sync(() => {
				const standing = registry.state
				registry.state = { kind: "closed" }
				if (standing.kind === "active") {
					loseGeneration(standing.generation, sourceClosed())
				}
			})
		)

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
		 * refusal or a loss while it opens losing it; the scope of the fiber that runs it is the registry's, whose end
		 * interrupts it and loses it. It runs under the registry's own services, in place of the context of the read whose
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
							() => generation.ended.pipe(Deferred.await, Effect.asVoid)
						)
				}),
				Effect.raceFirst(generation.ended.pipe(Deferred.await, Effect.asVoid)),
				Effect.scoped,
				Effect.ensuring(
					Effect.sync(() => {
						loseGeneration(generation, sourceClosed())
						const standing = registry.state
						if (standing.kind === "active" && standing.generation === generation) {
							registry.state = { kind: "idle" }
						}
					})
				)
			)

		/**
		 * The generation subscriptions register on: the active one while it is not lost, or a new one, its source
		 * opening; once the registry is closed, its release's error (sourceClosed).
		 */
		const generationNow: Effect.Effect<Generation, FailureOf<"watch">> = Effect.suspend(() => {
			const standing = registry.state
			switch (standing.kind) {
				case "closed":
					return Effect.fail(sourceClosed())
				case "active":
					if (!Deferred.isDoneUnsafe(standing.generation.ended)) {
						return Effect.succeed(standing.generation)
					}
					break
				case "idle":
					break
			}
			const generation: Generation = {
				members: new Set(),
				index: new Map(),
				opened: Deferred.makeUnsafe(),
				ended: Deferred.makeUnsafe()
			}
			registry.state = { kind: "active", generation }
			return run(generation).pipe(
				Effect.updateContext((_: Context.Context<never>): Context.Context<never> => services),
				Effect.forkIn(scope),
				Effect.as(generation)
			)
		})

		/**
		 * A read registered through a DbLayer's registrations, which hold it among the layer's own (`held`) until it
		 * retires, so the layer's release (`released`) ends it: on the generation it waits for, ended at once where that
		 * generation was lost or the registry or the layer was released.
		 */
		const register = <Row extends object, E>(
			held: Set<Subscription>,
			released: Deferred.Deferred<void>,
			request: LiveRequest<Row, E>
		): Effect.Effect<Live<E>, never, Scope.Scope> =>
			Effect.gen(function* () {
				const { answer } = request
				const opened = yield* generationNow.pipe(
					Effect.tap((generation) => Deferred.await(generation.opened)),
					Effect.result
				)
				if (Result.isFailure(opened)) {
					return endedLive(answer, opened.failure)
				}
				const generation = opened.success
				if (Deferred.isDoneUnsafe(generation.ended)) {
					const lost = yield* Deferred.await(generation.ended)
					return endedLive(answer, lost)
				}
				if (Deferred.isDoneUnsafe(released)) {
					return endedLive(answer, layerReleased())
				}
				const subscription: Subscription = { state: cleanState }
				const retire = (): void => {
					held.delete(subscription)
					generation.members.delete(subscription)
					removeRoutes(generation.index, subscription, request.keys)
				}
				held.add(subscription)
				generation.members.add(subscription)
				addRoutes(generation.index, subscription, request.keys)
				yield* Effect.addFinalizer(() => Effect.sync(retire))
				const engine = Deferred.makeUnsafe<TakeTurn<E>>()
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
									Deferred.doneUnsafe(
										engine,
										Effect.succeed(engineOf(request, subscription, retire, folded.value))
									)
									return
								case "failed":
									subscription.state = { kind: "ending", error: folded.error }
									Deferred.doneUnsafe(
										engine,
										Effect.succeed(endedEngine(answer, subscription, retire))
									)
									return
								case "opening":
								case "provisional":
									return defect("a live read's first run ended before its ready or its error")
							}
						})
					)
				)
				return liveOf(initial, engine, subscription)
			})

		return {
			layer: Effect.gen(function* () {
				const held = new Set<Subscription>()
				const released = Deferred.makeUnsafe<void>()
				yield* Effect.addFinalizer(() =>
					Effect.sync(() => {
						Deferred.doneUnsafe(released, Effect.void)
						const error = layerReleased()
						for (const subscription of held) {
							endSubscription(subscription, error)
						}
					})
				)
				return { register: (request) => register(held, released, request) }
			})
		}
	})
