/**
 * The watch hub: one loop per installation and runtime that tells each watch when a committed transaction touched the
 * route values its read scans, and nothing else (Neon's blind hub, research/N-TEMPORAL/watch/hub-privilege). It runs its
 * installation's generated hub (`<root>$Hub`: its statements and its login, a member of the installation contract). Its login
 * holds EXECUTE on the installation's watch_poll, watch_gc and the fence's diagnosis, and reads no row, no change table and no route value
 * itself; a watch re-reads through its subscriber's own read path (watch.ts).
 *
 * A round is one REPEATABLE READ READ ONLY transaction in two round trips on one lease: BEGIN and
 * `pg_current_snapshot()`, which fixes S2 before anything else is read; then the registry is copied (the
 * subscriptions registered so far) and `watch_poll(S1, the copy's routes)` answers, in S2, the subscriptions whose
 * routes a transaction committed in S2 and not in S1 appended; COMMIT. A watch registers before its first read
 * (`watched`), so a watch the copy misses registered after S2 was fixed and its first read sees every transaction S2
 * sees: the next round, from S2, misses none of its changes. Rounds are sequential, and each wakes every matched
 * subscription once, after its COMMIT; a subscription's wake-ups coalesce into one pending (its queue holds one), as
 * one re-read reads every change before it.
 *
 * Every subscription of the copy is woken whole, as no poll can tell which of its routes changed, in two rounds: the
 * first (no S1 yet: changes between a subscription's first read and S2 are in no poll), and one whose S1 lies below the
 * installation's floor (the change rows after it may be collected).
 *
 * A round runs when its subscriptions' freshness asks (the least freshness of those registered: the hub's period), or
 * when `round` asks: a write's commit in this runtime, or a resume, whose round starts after the request. After a round whose
 * S2's xmin passed the last window collected, `watch_gc(xmin(S2))` raises the floor and deletes the change rows below
 * it, in a transaction of its own: no round of this hub needs a row below its own S1's xmin. A round's failure leaves
 * S1 where it was, so the next round reads what it missed; a statement that met a catalog it was not prepared against
 * asks the fence's diagnosis of the hub's member, and a hub whose installation no longer serves it ends Stale, and
 * every subscription's wake-ups fail with it.
 */

import {
	Array as Arr,
	Cause,
	Deferred,
	Duration,
	Effect,
	Exit,
	Option,
	Queue,
	Ref,
	Stream,
	String as Str
} from "effect"
import type { Scope } from "effect"
import { Deadline } from "#run/deadline.ts"
import { type EngineFault, type ReadError, type Stale, Unavailable } from "#run/errors.ts"
import type { Failure } from "#run/pg.ts"
import type { Hub, Param, Principal, Read } from "#run/program.ts"
import {
	answered,
	callClassOf,
	diagnosed,
	sessionGone,
	currentSnapshot,
	openCall,
	opens,
	exchanged,
	leased,
	NotAnswered,
	protocolViolation,
	type Ran,
	type Suspicion
} from "#run/run.ts"
import { HubDb, type HubSession, type QueryDb } from "#run/session.ts"
import { SqlStateCode, sqlStateText } from "#run/sqlstate.ts"
import { type WatchEvent, type WatchPosition, watch } from "#run/watch.ts"
import * as wire from "#run/wire.ts"

/** One scan a watch's read makes: the polled scan's position in `Hub.scans` and its route values' texts, one per bound column. */
export interface Route {
	readonly scan: number
	readonly values: ReadonlyArray<string>
}

/**
 * Why a hub's round did not answer: no connection or server by its deadline (Unavailable), an installation that no
 * longer serves the hub's member, as the fence's diagnosis confirms (Stale), or a statement that broke on a catalog
 * the diagnosis confirms is still the one it was made against (the engine's own fault, an EngineFault).
 */
export type HubError = Stale | EngineFault | Unavailable

/** A registered subscription: its routes, its freshness, and its pending wake-up (one at most). */
interface Subscriber {
	readonly routes: ReadonlyArray<Route>
	readonly freshness: Duration.Duration
	readonly wakeups: Queue.Queue<void, Stale>
}

/** The registry: serving its subscribers (each by its id) and the id the next one takes, or ended Stale. */
type Registry =
	| {
			readonly tag: "Serving"
			readonly subscribers: ReadonlyMap<bigint, Subscriber>
			readonly next: bigint
	  }
	| { readonly tag: "Ended"; readonly stale: Stale }

/** Where the rounds stand: no snapshot read yet, or the snapshot of the last round, the next round's S1. */
type Since = { readonly tag: "Unread" } | { readonly tag: "At"; readonly snapshot: string }

/** A round's answer: its S2, the window it collected to, and the subscribers it woke. */
interface Rounded {
	readonly since: Since
	readonly collected: bigint
	readonly woken: ReadonlyArray<Subscriber>
}

/** What a running hub offers. */
export interface HubHandle {
	/**
	 * Registers `routes` (a watch's scans and their route values) with `freshness`; the stream is its wake-ups, one
	 * per round that matched it (coalesced while one is pending), failing Stale when the hub ends. Registered from
	 * when the effect runs until its scope closes.
	 */
	readonly subscribe: (
		routes: ReadonlyArray<Route>,
		freshness: Duration.Duration
	) => Effect.Effect<Stream.Stream<void, Stale>, never, Scope.Scope>
	/** Runs a round that starts after this call, and waits for it. */
	readonly round: Effect.Effect<void, HubError>
}

const unavailable = (phase: Unavailable["phase"], detail: string): Unavailable =>
	new Unavailable({ retry: "safe", phase, detail })

/**
 * What a hub statement's failure asks: a retry (a lost connection, a deadline the server enforced, the server's own
 * error: Unavailable, the next round reads what this one missed), or the fence's diagnosis (a statement that met a
 * catalog it was not prepared against, a drift code, or an installation without the hub's schema, 3F000): the hub's
 * own diagnosis alone tells an installation that no longer serves the hub's member from the engine's own fault.
 */
export type HubFailure =
	| { readonly tag: "Retried"; readonly error: Unavailable }
	| { readonly tag: "Suspected"; readonly suspicion: Suspicion }

export const hubFailureOf = (failure: Failure): HubFailure => {
	if (failure.tag !== "Server") {
		return { tag: "Retried", error: unavailable("connection", sessionGone(failure)) }
	}
	const drifted: HubFailure = {
		tag: "Suspected",
		suspicion: { tag: "Drifted", sqlstate: sqlStateText(failure.code), message: failure.message }
	}
	if (failure.code.tag === SqlStateCode.InvalidSchemaName) {
		return drifted
	}
	const detail = `${sqlStateText(failure.code)}: ${failure.message}`
	switch (callClassOf(failure.code)) {
		case "Drift":
			return drifted
		case "Timeout":
			return { tag: "Retried", error: unavailable("deadline", detail) }
		case "Fence":
		case "Gate":
		case "LockShare":
		case "Integrity":
		case "Deadlock":
		case "Pattern":
		case "Server":
			return { tag: "Retried", error: unavailable("server", detail) }
	}
}

/**
 * A hub statement's failure as the hub's error: a retry's Unavailable, or the verdict of the fence's diagnosis of the
 * hub login's member on a fresh connection (run.ts diagnosed, diagnosisVerdict): Stale only when it confirms the installation
 * no longer serves the member (Migrating, Migrated, NotInstalled), and, where the installation still serves it
 * (Behind), an EngineFault naming the SQLSTATE: the catalog the hub's statements were made against is the serving one,
 * so a statement it refuses is grizzle's own fault, never Stale. The hub ends on Stale.
 */
const hubFailed = (
	session: HubSession,
	failure: Failure
): Effect.Effect<never, HubError, Deadline> => {
	const asked = hubFailureOf(failure)
	switch (asked.tag) {
		case "Retried":
			return Effect.fail(asked.error)
		case "Suspected":
			return diagnosed(
				session,
				{
					statement: session.hub.login.diagnose,
					member: Uint8Array.fromHex(session.hub.login.contractId)
				},
				asked.suspicion
			)
	}
}

/** A Ran that did not answer, as the hub's error. */
const notAnswered = (session: HubSession, ran: Ran): Effect.Effect<never, HubError, Deadline> => {
	switch (ran.tag) {
		case "Answered":
			return Effect.fail(
				unavailable("server", "a hub statement answered and was read as unanswered")
			)
		case "Failed":
			return hubFailed(session, ran.failure)
		case "Silent":
			return Effect.fail(unavailable("deadline", "a hub round did not answer by its deadline"))
	}
}

/** Fails NotAnswered unless the `i`th answer's command is `command` (BEGIN, COMMIT). */
const commanded = (
	ran: Ran & { readonly tag: "Answered" },
	i: number,
	command: string
): Effect.Effect<Ran & { readonly tag: "Answered" }, NotAnswered> => {
	const got = ran.answers[i]?.command
	return got === command
		? Effect.succeed(ran)
		: Effect.fail(
				new NotAnswered({
					ran: {
						tag: "Failed",
						failure: protocolViolation(`${command} answered ${got ?? "nothing"}`),
						at: i
					}
				})
			)
}

/** A snapshot's xmin (`pg_snapshot`'s text is xmin:xmax:xip,...). */
const xminOf = (snapshot: string): bigint => wire.int8(Arr.headNonEmpty(Str.split(snapshot, ":")))

/** watch_poll's parameters: S1, then per polled scan the ids of the copy's routes of it and one array per bound column. */
const pollParams = (
	hub: Hub,
	s1: string,
	copy: ReadonlyArray<readonly [bigint, Subscriber]>
): ReadonlyArray<Param> =>
	Arr.prepend(
		Arr.flatMap(hub.scans, (scan, i) => {
			const rows = Arr.flatMap(copy, ([id, subscriber]) =>
				Arr.flatMap(subscriber.routes, (route) =>
					route.scan === i ? [{ id, values: route.values }] : []
				)
			)
			return Arr.prepend(
				Array.from({ length: scan.bound }, (_, j) =>
					wire.arrayLiteral(Arr.map(rows, (row) => Arr.getUnsafe(row.values, j)))
				),
				wire.arrayLiteral(Arr.map(rows, (row) => String(row.id)))
			)
		}),
		s1
	)

/** One round on one lease, then the collection its S2 allows; the subscribers it matched. */
const roundOf = (
	session: HubSession,
	hub: Hub,
	registry: Ref.Ref<Registry>,
	since: Since,
	collected: bigint
): Effect.Effect<Rounded, HubError, Deadline> =>
	leased(session, (lease) =>
		Effect.gen(function* () {
			const c = lease.connection
			const timed = { transport: session.transport, login: hub.login }
			const opening = openCall(c, hub.callGate, "snapshot")
			const snapshotRead = c.utility(currentSnapshot)
			yield* exchanged(timed, c, [opening.begin, opening.gate, snapshotRead]).pipe(
				Effect.flatMap(answered),
				Effect.andThen(opens(opening))
			)
			const snapshotRows = (yield* Effect.promise(() => snapshotRead)).rows
			const [snapshotRow] = snapshotRows
			const [snapshotCell] = snapshotRow ?? []
			if (snapshotCell === undefined) {
				throw wire.unreadable("pg_current_snapshot() answers one row")
			}
			const s2 = wire.text(snapshotCell)
			const state = yield* Ref.get(registry)
			const copy = state.tag === "Serving" ? Arr.fromIterable(state.subscribers) : []
			const everyone = Arr.map(copy, ([, subscriber]) => subscriber)
			const woken = yield* since.tag === "Unread"
				? exchanged(timed, c, [c.utility("COMMIT")]).pipe(
						Effect.flatMap(answered),
						Effect.flatMap((ran) => commanded(ran, 0, "COMMIT")),
						Effect.as(everyone)
					)
				: exchanged(timed, c, [
						c.statement(hub.poll.name, hub.poll.text, pollParams(hub, since.snapshot, copy)),
						c.utility("COMMIT")
					]).pipe(
						Effect.flatMap(answered),
						Effect.flatMap((ran) => commanded(ran, 1, "COMMIT")),
						Effect.map((polled) => {
							const row = polled.answers[0]?.rows[0]
							if (row === undefined) {
								throw wire.unreadable("watch_poll answers one row")
							}
							const [, exceeded, matched] = row
							if (exceeded === undefined || matched === undefined) {
								throw wire.unreadable(`watch_poll answers 4 columns, not ${row.length}`)
							}
							if (wire.bool(exceeded)) {
								return everyone
							}
							const ids = new Set(Arr.map(wire.array(matched), wire.int8))
							return Arr.flatMap(copy, ([id, subscriber]) => (ids.has(id) ? [subscriber] : []))
						})
					)
			const window = xminOf(s2)
			if (window > collected) {
				const collecting = openCall(c, hub.callGate, "write")
				yield* exchanged(timed, c, [
					collecting.begin,
					collecting.gate,
					c.statement(hub.gc.name, hub.gc.text, [String(window)]),
					c.utility("COMMIT")
				]).pipe(
					Effect.flatMap(answered),
					Effect.tap(() => opens(collecting)),
					Effect.flatMap((ran) => commanded(ran, 3, "COMMIT"))
				)
			}
			return {
				since: { tag: "At", snapshot: s2 },
				collected: window > collected ? window : collected,
				woken
			} satisfies Rounded
		})
	).pipe(Effect.catchTag("NotAnswered", (e) => notAnswered(session, e.ran)))

/** The hub's period: the least freshness of its subscribers, or none while it has none. */
const periodOf = (state: Registry): Option.Option<Duration.Duration> =>
	state.tag === "Serving"
		? Arr.reduce(
				Arr.fromIterable(state.subscribers.values()),
				Option.none<Duration.Duration>(),
				(least, s) =>
					least.pipe(
						Option.map((d) => Duration.min(d, s.freshness)),
						Option.orElseSome(() => s.freshness)
					)
			)
		: Option.none()

/**
 * Runs the HubDb session's hub's loop in the scope; each round under a deadline of the hub login's SLA. The loop
 * ends with the scope, or Stale.
 */
export const serve: Effect.Effect<HubHandle, never, HubDb | Scope.Scope> = Effect.gen(function* () {
	const session = yield* HubDb
	const hub = session.hub
	const registry = yield* Ref.make<Registry>({
		tag: "Serving",
		subscribers: new Map(),
		next: 1n
	})
	const kick = yield* Queue.sliding<void>(1)
	const requests = yield* Ref.make<ReadonlyArray<Deferred.Deferred<void, HubError>>>([])
	const sla = Duration.millis(hub.login.slaMillis)
	const awaitRound = Ref.get(registry).pipe(
		Effect.flatMap((state) =>
			Option.match(periodOf(state), {
				onNone: () => Queue.take(kick),
				onSome: (period) => Queue.take(kick).pipe(Effect.timeoutOption(period), Effect.asVoid)
			})
		)
	)
	const end = (stale: Stale): Effect.Effect<void> =>
		Ref.getAndSet(registry, { tag: "Ended", stale }).pipe(
			Effect.flatMap((state): Effect.Effect<void> =>
				state.tag === "Serving"
					? Effect.forEach(state.subscribers.values(), (s) => Queue.fail(s.wakeups, stale), {
							discard: true
						})
					: Effect.void
			)
		)
	const loop = (since: Since, collected: bigint): Effect.Effect<void> =>
		Effect.gen(function* () {
			yield* awaitRound
			const waiting = yield* Ref.getAndSet(requests, [])
			const exit = yield* roundOf(session, hub, registry, since, collected).pipe(
				Deadline.within(sla),
				Effect.exit
			)
			yield* Effect.forEach(waiting, (d) => Deferred.done(d, Exit.asVoid(exit)), {
				discard: true
			})
			if (Exit.isSuccess(exit)) {
				yield* Effect.forEach(exit.value.woken, (s) => Queue.offer(s.wakeups, undefined), {
					discard: true
				})
				return yield* loop(exit.value.since, exit.value.collected)
			}
			const error = Exit.findErrorOption(exit)
			if (Option.isNone(error)) {
				return yield* Exit.isFailure(exit) ? exit.cause.pipe(Cause.squash, Effect.die) : Effect.void
			}
			if (error.value._tag === "Stale") {
				return yield* end(error.value)
			}
			return yield* loop(since, collected)
		})
	yield* Effect.forkScoped(loop({ tag: "Unread" }, 0n))
	const subscribe = (
		routes: ReadonlyArray<Route>,
		freshness: Duration.Duration
	): Effect.Effect<Stream.Stream<void, Stale>, never, Scope.Scope> =>
		Effect.gen(function* () {
			const misrouted = Arr.findFirst(routes, (r) => {
				const scan = hub.scans[r.scan]
				return scan === undefined || scan.bound !== r.values.length
			})
			if (Option.isSome(misrouted)) {
				return yield* Effect.die(
					wire.unreadable(
						`a watch's route names scan ${misrouted.value.scan}, which the hub does not poll as such`
					)
				)
			}
			const wakeups = yield* Queue.sliding<void, Stale>(1)
			const id = yield* Ref.modify(
				registry,
				(state): readonly [Option.Option<bigint>, Registry] => {
					if (state.tag === "Ended") {
						return [Option.none(), state]
					}
					const subscribers = new Map(state.subscribers)
					subscribers.set(state.next, { routes, freshness, wakeups })
					return [Option.some(state.next), { tag: "Serving", subscribers, next: state.next + 1n }]
				}
			)
			yield* Option.match(id, {
				onNone: () =>
					Ref.get(registry).pipe(
						Effect.flatMap((state) =>
							state.tag === "Ended" ? Queue.fail(wakeups, state.stale) : Effect.void
						)
					),
				onSome: (registered) =>
					Effect.andThen(
						Effect.addFinalizer(() =>
							Ref.update(registry, (state) => {
								if (state.tag === "Ended") {
									return state
								}
								const subscribers = new Map(state.subscribers)
								subscribers.delete(registered)
								return { ...state, subscribers }
							})
						),
						Queue.offer(kick, undefined)
					)
			})
			return Stream.fromQueue(wakeups)
		})
	const round: Effect.Effect<void, HubError> = Effect.gen(function* () {
		const done = yield* Deferred.make<void, HubError>()
		yield* Ref.update(requests, Arr.append(done))
		yield* Queue.offer(kick, undefined)
		return yield* Deferred.await(done)
	})
	return { subscribe, round } satisfies HubHandle
})

/**
 * A watch of `program` at `input` as `who` from `position`, woken by `handle` over `routes` (the read's scans at
 * `input`) at `freshness`: registered before its first read, so no change after its first read is missed.
 */
export const watched = <I, O, L extends string, R extends string, P extends L>(
	handle: HubHandle,
	program: Read<I, O, L, R>,
	input: I,
	who: Principal<P, NoInfer<R>>,
	position: WatchPosition,
	routes: ReadonlyArray<Route>,
	freshness: Duration.Duration
): Stream.Stream<WatchEvent<O>, ReadError | Stale, QueryDb<P> | Deadline> =>
	handle.subscribe(routes, freshness).pipe(
		Effect.map((wakeups) => watch(program, input, who, position, wakeups)),
		Stream.unwrap
	)
