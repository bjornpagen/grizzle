/**
 * A watched read: its value as a stream of events, re-read through the subscriber's own read path (its login, its
 * role and its verified claims, the same prepared statement `read` runs) at a snapshot of its own. The hub never
 * reads a row: it only tells a watch when a change touched the route values it serves (watch_poll), and the watch
 * re-reads (Neon's blind hub, research/N-TEMPORAL/watch/hub-privilege).
 *
 * Every re-read is one REPEATABLE READ READ ONLY transaction (`readAtSnapshot`), and the event's token is that
 * transaction's snapshot, so no commit falls between an event's rows and its token. Wake-ups are consumed one at a
 * time: a watch never re-reads twice at once, so its events and tokens never go backwards.
 *
 * A resume always answers `Resynced` with the value at its own snapshot, whether or not anything changed since the
 * token: a resume that answered "nothing changed" for one and "something changed" for another would tell a subscriber
 * that a row it may not read changed. A token minted by another plan of the read answers `Stale`, and the watch ends.
 */

import { Effect, Equal, Stream } from "effect"
import type { Deadline } from "#run/deadline.ts"
import type { ReadError } from "#run/errors.ts"
import type { Principal, Read } from "#run/program.ts"
import { readAtSnapshot } from "#run/run.ts"
import type { QueryDb } from "#run/session.ts"

/** Where a watch's value stood: the snapshot it was read at, and the plan of the read that read it. */
export interface WatchToken {
	readonly snapshot: string
	readonly plan: string
}

/** Where a watch starts: with no value, or resuming from a token it was given. */
export type WatchPosition =
	| { readonly tag: "Fresh" }
	| { readonly tag: "Resume"; readonly token: WatchToken }

/**
 * One event of a watch. `Snapshot`: a fresh watch's first value. `Changed`: a value that differs from the last one
 * delivered. `Resynced`: a resumed watch's value at its own snapshot. `Stale`: the read's plan changed under its token;
 * the watch ends.
 */
export type WatchEvent<O> =
	| { readonly tag: "Snapshot"; readonly value: O; readonly token: WatchToken }
	| { readonly tag: "Changed"; readonly value: O; readonly token: WatchToken }
	| { readonly tag: "Resynced"; readonly value: O; readonly token: WatchToken }
	| { readonly tag: "Stale" }

/** The plan a read's token names: its prepared statement's name, which its text and advice determine. */
const planOf = <I, O, L extends string, R extends string>(program: Read<I, O, L, R>): string =>
	program.prepared.statement.name

/**
 * The events of watching `program` at `input` as `who`, from `position`, re-reading once for each wake-up (the hub's
 * word that a change touched this watch's route values), one wake-up at a time.
 */
export const watch = <I, O, L extends string, R extends string, E, W, P extends L>(
	program: Read<I, O, L, R>,
	input: I,
	who: Principal<P, NoInfer<R>>,
	position: WatchPosition,
	wakeups: Stream.Stream<void, E, W>
): Stream.Stream<WatchEvent<O>, ReadError | E, QueryDb<P> | Deadline | W> => {
	const plan = planOf(program)
	const reread = Effect.map(readAtSnapshot(program, input, who), ({ out, snapshot }) => ({
		value: out,
		token: { snapshot, plan }
	}))
	if (position.tag === "Resume" && position.token.plan !== plan) {
		const stale: WatchEvent<O> = { tag: "Stale" }
		return Stream.make(stale)
	}
	return reread.pipe(
		Effect.map((first) => {
			const opening: WatchEvent<O> =
				position.tag === "Fresh"
					? { tag: "Snapshot", value: first.value, token: first.token }
					: { tag: "Resynced", value: first.value, token: first.token }
			const changes = wakeups.pipe(
				Stream.mapAccumEffect(
					() => first.value,
					(last, _wakeup) =>
						Effect.map(reread, (next): readonly [O, ReadonlyArray<WatchEvent<O>>] =>
							Equal.equals(last, next.value)
								? [last, []]
								: [next.value, [{ tag: "Changed", value: next.value, token: next.token }]]
						)
				)
			)
			return Stream.concat(Stream.make(opening), changes)
		}),
		Stream.unwrap
	)
}
