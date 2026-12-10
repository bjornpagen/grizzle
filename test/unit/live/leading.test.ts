/**
 * The process's leadership of an installation (packages/grizzle/src/adapter/live/listen.ts leading) over candidacies of
 * the test's own, each ending of itself as a case draws it: with a failure of its own (ReplicationSilent), or with a
 * defect. A registry (live/subscriptions.ts) over a change source whose open starts the candidacy where none runs,
 * as the fan-out's does, holds one read per round: the round registers it, which opens a source and starts a
 * candidacy, then ends that candidacy as drawn.
 *
 * Properties, each against the model of the drawn ends:
 * - Every end of itself, a defect's included, ends the read waiting on the source with a typed error and `end`, never
 *   a wait: `failed` for a defect (LeaderDied, which the same candidacy meets again), and the failure's own
 *   classification, `unavailable`, for a failure of the candidacy's. The bound is the round's own: once its candidacy
 *   has met its end and the fiber its open forked has ended (the round's scope closed), the read's subscription stands
 *   ended, so a read left waiting fails there, never by a wait.
 * - Every end gives the leadership back: the next round's registration starts a new candidacy, so the candidacies
 *   started are exactly the rounds.
 *
 * Features: a candidacy failing, one dying of a defect, and a candidacy started after one died.
 *
 * A released layer, over one to three reads registered on it and the candidacy their open started in the layer's
 * scope, as the fan-out's runs beside the registry's source (pool/live.ts makeLiveSource):
 * - Every read ends `unavailable`, `layerReleased`, then `end`, and the leadership is given back: the scope's close
 *   interrupts the candidacy, which loses nothing (live/source.ts ChangeSource), whichever of the two its finalizers
 *   run first. Oracle: live/events.ts unavailableCauses `layerReleased`.
 *
 * Features: a layer released.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { array, element, finite, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	Array as Arr,
	Deferred,
	Effect,
	Exit,
	Fiber,
	Formatter,
	Queue,
	Scope,
	Stream
} from "effect"
import { type LeaderReason } from "#adapter/live/leader.ts"
import { type Leadership, leading } from "#adapter/live/listen.ts"
import type { ChangeSink, ChangeSource } from "#adapter/live/source.ts"
import { makeSubscriptions } from "#adapter/live/subscriptions.ts"
import {
	answer,
	type HeldCandidacy,
	type End,
	ended,
	endNotes,
	expectedKind,
	type LeadingFeature,
	read
} from "#test/support/unit/live/leading.fixtures.ts"

/** The sink of a leadership no read has opened yet, which no candidacy reports to: the source sets its own at its open. */
const unopened: ChangeSink = {
	touched: () => assert.fail("a key touched before the source opened"),
	lost: () => assert.fail("a loss before the source opened")
}

/**
 * The live leadership ends every waiting read with a typed error at any end of its candidacy of itself, a defect's
 * too, and starts a new candidacy at the next open.
 */
export const theLiveLeadershipEndsEveryWaitingReadWithATypedErrorAtAnyEndOfItsCandidacyOfItselfADefectsTooAndStartsANewCandidacyAtTheNextOpen =
	property.exhaust(finite(array(element<End>(["failure", "defect"]), { min: 1, max: 4 })), {
		box: "one to four candidacies, each ended by a failure or a defect",
		needs: {},
		situations: [
			"a candidacy failing",
			"a candidacy dying of a defect",
			"a candidacy started after one died"
		] satisfies ReadonlyArray<Reached<LeadingFeature>>,
		check: (_, c: Case<LeadingFeature>) => (ends) =>
			Effect.scoped(
				Effect.gen(function* () {
					const scope = yield* Effect.scope
					const leadership: Leadership = { running: false, sink: unopened }
					const started = yield* Queue.unbounded<HeldCandidacy>()
					const count = { started: 0 }
					/** The scope the current round's open forks its candidacy in, the round's own. */
					const forking: { scope: Scope.Scope } = { scope }
					const candidacy: Effect.Effect<never, LeaderReason> = Effect.suspend(() => {
						const held: HeldCandidacy = {
							end: Deferred.makeUnsafe<End>(),
							exited: Deferred.makeUnsafe<void>()
						}
						count.started += 1
						return Effect.andThen(
							Queue.offer(started, held),
							held.end.pipe(
								Deferred.await,
								Effect.flatMap(ended),
								Effect.onExit(() => Deferred.done(held.exited, Exit.void))
							)
						)
					})
					const source: ChangeSource = {
						open: (sink) =>
							Effect.suspend(() => {
								leadership.sink = sink
								return leading(leadership, candidacy, forking.scope)
							})
					}
					const registry = yield* Effect.flatMap(makeSubscriptions(source), (live) => live.layer)
					for (const [round, end] of ends.entries()) {
						/**
						 * The round's scope: closed once its candidacy has met its end, which awaits the fiber the
						 * open forked, so the leadership's handling of that end has run, whatever it did.
						 */
						const roundScope = yield* Scope.fork(scope)
						forking.scope = roundScope
						const live = yield* registry.register({
							read,
							answer,
							keys: [],
							expiry: { kind: "never" }
						})
						const initialEvents = yield* Stream.runCollect(live.initial)
						const initial = answer.settle(initialEvents)
						assert.equal(initial._tag, "ready", "the read registers on the open source")
						const current = yield* Queue.take(started)
						assert.equal(
							count.started,
							round + 1,
							"each round's open starts one candidacy, the one before it having ended"
						)
						if (round > 0 && ends[round - 1] !== "failure") {
							c.note("a candidacy started after one died")
						}
						yield* Deferred.succeed(current.end, end)
						c.note(endNotes[end])
						yield* Deferred.await(current.exited)
						yield* Scope.close(roundScope, Exit.void)
						const state = yield* live.state
						assert.equal(
							state,
							"ended",
							`once a candidacy ending by ${end} and the fiber running it have ended, the read waiting on it has ended, never left waiting`
						)
						const changed = yield* Stream.runCollect(live.changes)
						const after = Arr.fromIterable(changed)
						const [error, last] = after
						assert.ok(
							after.length === 2 && error?._tag === "error" && last?._tag === "end",
							`the waiting read ends with its error and end: ${Formatter.format(after)}`
						)
						assert.equal(
							error.error._tag,
							expectedKind[end],
							`a candidacy ending by ${end} ends the read ${expectedKind[end]}`
						)
						assert.equal(leadership.running, false, "the leadership is given back")
					}
				})
			),
		oracle: { kind: "specification", name: "the drawn ends of the candidacies" },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/live/listen.ts",
				original:
					"\t\t\tEffect.onExit((exit) =>\n\t\t\t\tEffect.sync(() => {\n\t\t\t\t\tleadership.running = false\n\t\t\t\t\tconst loss = lossOf(exit)\n\t\t\t\t\tif (Option.isSome(loss)) {\n\t\t\t\t\t\tleadership.sink.lost(loss.value)\n\t\t\t\t\t}\n\t\t\t\t})\n\t\t\t),\n\t\t\tEffect.exit,",
				replacement:
					"\t\t\tEffect.catch((reason) =>\n\t\t\t\tEffect.sync(() => {\n\t\t\t\t\tleadership.running = false\n\t\t\t\t\tleadership.sink.lost(new LeaderFailed({ reason }))\n\t\t\t\t})\n\t\t\t),",
				why: "The leadership is given back on a failure alone, as listen.ts did, so a defect leaves the read waiting and no candidacy starts again."
			}
		]
	})

/**
 * Releasing the layer a live read registered on ends the read `unavailable`, `layerReleased`, with the process's
 * candidacy running in the layer's scope beside the registry's source, as the fan-out's runs (pool/live.ts
 * makeLiveSource): the scope's close interrupts the candidacy, which loses nothing (live/source.ts ChangeSource), so the
 * layer's own close is the reads' one loss, whichever of the two its finalizers end first.
 */
export const theLiveLeadershipAReleasedLayerEndsEveryReadRegisteredOnItLayerReleasedItsRunningCandidacyInterruptedLosingNothing =
	property.exhaust(finite(int(1, 3)), {
		box: "one to three reads registered on a layer whose candidacy runs, then the layer released",
		needs: {},
		situations: ["a layer released"] satisfies ReadonlyArray<Reached<LeadingFeature>>,
		check: (_, c: Case<LeadingFeature>) => (reads) =>
			Effect.scoped(
				Effect.gen(function* () {
					const scope = yield* Effect.scope
					const layer = yield* Scope.fork(scope)
					const leadership: Leadership = { running: false, sink: unopened }
					const started = Deferred.makeUnsafe<void>()
					const source: ChangeSource = {
						open: (sink) =>
							Effect.suspend(() => {
								leadership.sink = sink
								return leading(
									leadership,
									started.pipe(Deferred.succeed<void>(undefined), Effect.andThen(Effect.never)),
									layer
								)
							})
					}
					const registry = yield* Effect.provideService(
						makeSubscriptions(source).pipe(Effect.flatMap((live) => live.layer)),
						Scope.Scope,
						layer
					)
					const waiting = yield* Effect.forEach(Array.from({ length: reads }), () =>
						Effect.gen(function* () {
							const live = yield* registry.register({
								read,
								answer,
								keys: [],
								expiry: { kind: "never" }
							})
							yield* Stream.runCollect(live.initial)
							return yield* live.changes.pipe(Stream.runCollect, Effect.forkChild)
						})
					)
					yield* Deferred.await(started)
					yield* Scope.close(layer, Exit.void)
					c.note("a layer released")
					for (const fiber of waiting) {
						const events = yield* Fiber.join(fiber)
						const after = Arr.fromIterable(events)
						const [error, last] = after
						assert.ok(
							after.length === 2 && error?._tag === "error" && last?._tag === "end",
							`the read ends with its error and end: ${Formatter.format(after)}`
						)
						assert.ok(
							error.error._tag === "unavailable" && error.error.reason._tag === "layerReleased",
							`a released layer ends its reads unavailable, layerReleased: ${Formatter.format(error.error)}`
						)
					}
					assert.equal(
						leadership.running,
						false,
						"the interrupted candidacy gives the leadership back"
					)
				})
			),
		oracle: {
			kind: "specification",
			name: "live/source.ts ChangeSource and live/events.ts layerReleased"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/live/listen.ts",
				original: "\tExit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)\n",
				replacement: "\tfalse\n",
				why: "An interruption loses the source as LeaderDied, as listen.ts did, so the layer's close interrupts the candidacy first and ends every read failed, never layerReleased; the release property fails."
			}
		]
	})
