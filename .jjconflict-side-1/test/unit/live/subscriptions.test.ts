/**
 * The live registry (packages/grizzle/src/adapter/live/subscriptions.ts) over a change source and a read of the
 * test's own: a model table of rows keyed by id, each in a group, which reads registered on the registry watch whole
 * or by one group, and a drawn history of commits, each a batch of row changes applied to the model and delivered to
 * the registry as the keys a leader sends for it: the keyed key of each changed row's group before and after, or the
 * table's key where it fails closed. A read's run reads the model as it stands when it runs.
 *
 * - Routing is exact: after each commit a subscription is marked exactly when some commit since its last run delivered
 *   a key that reaches it. Oracle: the keys' match over the subscription's own (unit/live/router's rule).
 * - Folding a subscription's events equals running its read: its initial events fold to the model's rows of its group,
 *   and each batch its changes send, pulled after any number of commits, folds onto the value it holds to the model's
 *   rows of its group then, ends with `ready`, removes only keys it held and upserts only rows that differ; no batch
 *   comes where the model's rows equal the value it holds. Oracle: the model, a second implementation.
 * - What a subscription holds is bounded by its value: after any number of commits, one turn answers one batch and
 *   leaves it clean; a turn of a subscription whose value the commits left as it was sends nothing and leaves it clean.
 *   Oracle: the count of the model's commits.
 *
 * - A read ends at its token's expiry: under a test clock, a stream pulled before its Db's `exp` sends each change
 *   first, then, once the clock reaches the instant, the error `tokenExpired` and `end`, a run in flight then
 *   interrupted; one pulled at or past it ends at once. Oracle: the expiry instant.
 *
 * - A read's end ends its subscription: a run that fails, or its token's expiry, met through its stream or a turn,
 *   a clean subscription's turn at its expiry among them, answers its error and `end`, leaves its state `ended`, and a
 *   change after it runs no read: its stream ends there, and every later turn answers nothing. Oracle: the
 *   subscription's states, clean, marked and ended.
 *
 * Features: a keyed subscription reached, a table-wide one reached, a commit reaching no subscription, a fail-closed
 * table key, a pull after several commits, a batch removing a row, and a marked subscription
 * whose value the commits left as it was; for expiry, a change sent before it and none; for a read's end, a failed
 * run, an expiry, and each through the stream and through a turn.
 */
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { array, boolean, element, finite, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Clock, Duration, Effect, Exit, Fiber, Scope, Stream } from "effect"
import { TestClock } from "effect/testing"
import type { ChangeSink, ChangeSource } from "#adapter/live/source.ts"
import { makeSubscriptions } from "#adapter/live/subscriptions.ts"
import { fold, formOf, type ListEvent } from "#compiler/live/index.ts"
import {
	answer,
	applied,
	changeGen,
	column,
	type Expiring,
	endCauses,
	type Ending,
	endWays,
	expiresAt,
	type Feature,
	keysOf,
	matches,
	reachGen,
	readOf,
	type Releasing,
	releases,
	type Row,
	rowGen,
	rowsOf,
	runFailure,
	type Step,
	table,
	tagOf,
	upsertsOf
} from "#test/unit/live/subscriptions.fixtures.ts"

/**
 * The live registry's routing is exact, folding a subscription's events equals running its read, and what it holds is
 * bounded by its value.
 *
 * Budget: its suite's count before the conversion (unit/live/subscriptions: 300 independent cases and 0 steered,
 * Vitest at grizzle 4ca3036a).
 */
export const theLiveRegistryRoutingIsExactFoldingASubscriptionsEventsEqualsRunningItsReadAndWhatItHoldsIsBoundedByItsValue =
	property.explore(
		(s) => {
			const reaches = s.draw(array(reachGen, { min: 1, max: 4 }))
			return {
				start: s.draw(array(rowGen, { min: 0, max: 5 })),
				reaches,
				steps: s.draw(
					array(
						(t): Step => ({
							commit: {
								changes: t.draw(array(changeGen, { min: 0, max: 3 })),
								wide: t.draw(int(0, 4)) === 0
							},
							pulls: Arr.map(reaches, () => ({ pull: t.draw(boolean) }))
						}),
						{ min: 1, max: 6 }
					)
				)
			}
		},
		{
			needs: {},
			situations: [
				"a keyed subscription reached",
				"a table-wide subscription reached",
				"a commit reaching no subscription",
				"a fail-closed table key",
				"a pull after several commits",
				"a batch removing a row",
				"a marked subscription whose value stayed"
			] satisfies ReadonlyArray<Reached<Feature>>,
			check:
				(_, c: Case<Feature>) =>
				({ start, reaches, steps }) =>
					Effect.scoped(
						Effect.gen(function* () {
							const model = new Map<number, Row>()
							for (const row of start) {
								model.set(row.id, row)
							}
							const opened: { sink: ChangeSink | undefined } = { sink: undefined }
							const source: ChangeSource = {
								open: (sink) =>
									Effect.sync(() => {
										opened.sink = sink
									})
							}
							const registry = yield* Effect.flatMap(
								makeSubscriptions(source),
								(live) => live.layer
							)
							const subscriptions = yield* Effect.forEach(reaches, (reach) =>
								Effect.gen(function* () {
									const read = Stream.suspend(() =>
										Stream.fromIterable<ListEvent<Row>>([
											{ _tag: "reset", key: ["id"] },
											...upsertsOf(readOf(model, reach)),
											{ _tag: "ready" }
										])
									)
									const live = yield* registry.register({
										read,
										answer,
										keys: keysOf(reach),
										expiry: { kind: "never" }
									})
									const initialEvents = yield* Stream.runCollect(live.initial)
									const initial = answer.settle(initialEvents)
									assert.ok(initial._tag === "ready", "the initial run is ready")
									assert.deepEqual(
										rowsOf(initial.value),
										readOf(model, reach),
										"the initial events fold to the model's rows"
									)
									return {
										reach,
										live,
										holding: { value: initial.value, marked: false, commits: 0 }
									}
								})
							)
							const sink = opened.sink
							assert.ok(sink !== undefined, "registering opened the source")
							for (const step of steps) {
								const keys = applied(model, step.commit)
								if (step.commit.wide && step.commit.changes.length > 0) {
									c.note("a fail-closed table key")
								}
								for (const key of keys) {
									sink.touched(key)
								}
								let reachedAny = false
								for (const [at, subscription] of subscriptions.entries()) {
									const own = keysOf(subscription.reach)
									const reached = Arr.some(keys, (key) => Arr.some(own, (o) => matches(o, key)))
									if (reached) {
										reachedAny = true
										c.note(
											subscription.reach.kind === "whole"
												? "a table-wide subscription reached"
												: "a keyed subscription reached"
										)
										subscription.holding.marked = true
										subscription.holding.commits += 1
									}
									const standing = yield* subscription.live.state
									assert.equal(
										standing,
										subscription.holding.marked ? "marked" : "clean",
										"a subscription is marked exactly when a key reached it since its last run"
									)
									const plan = step.pulls[at]
									const expected = readOf(model, subscription.reach)
									const holds = rowsOf(subscription.holding.value)
									const stays =
										holds.length === expected.length &&
										Arr.every(holds, (row, at) => {
											const other = expected[at]
											return (
												other !== undefined &&
												row.id === other.id &&
												row.g === other.g &&
												row.v === other.v
											)
										})
									if (plan === undefined || !plan.pull) {
										continue
									}
									if (stays) {
										const turned = yield* subscription.live.turn
										assert.ok(
											turned.kind === "none",
											"a turn whose run reads the same value sends nothing"
										)
										const after = yield* subscription.live.state
										assert.equal(after, "clean", "a turn leaves the subscription clean")
										if (subscription.holding.marked) {
											c.note("a marked subscription whose value stayed")
										}
										subscription.holding.marked = false
										subscription.holding.commits = 0
										continue
									}
									if (subscription.holding.commits > 1) {
										c.note("a pull after several commits")
									}
									const turned = yield* subscription.live.turn
									assert.ok(
										turned.kind !== "none" && Arr.isReadonlyArrayNonEmpty(turned.events),
										"a turn whose run reads another value sends its batch"
									)
									const batch = turned.events
									assert.equal(Arr.lastNonEmpty(batch)._tag, "ready", "a batch ends with ready")
									const before = subscription.holding.value
									for (const event of batch) {
										if (event._tag === "remove") {
											c.note("a batch removing a row")
											assert.ok(
												before.at(formOf(event.key)).kind === "held",
												"a batch removes only keys the value held"
											)
										}
									}
									const after = fold({ _tag: "ready", value: before }, batch)
									assert.ok(after._tag === "ready", "a batch folds to a value")
									assert.deepEqual(
										rowsOf(after.value),
										expected,
										"a batch folds to the model's rows"
									)
									const left = yield* subscription.live.state
									assert.equal(left, "clean", "one pull leaves the subscription clean")
									subscription.holding.value = after.value
									subscription.holding.marked = false
									subscription.holding.commits = 0
								}
								if (!reachedAny) {
									c.note("a commit reaching no subscription")
								}
							}
						})
					),
			oracle: { kind: "second-implementation", name: "the model table and its reads" },
			budget: { floor: 75, steered: 0 },
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/live/router.ts",
					original: "\t\t\tconst held = group.values.get(valuesId(said))\n",
					replacement: "\t\t\tconst held = group.values.values().next().value\n",
					why: "route visits one bucket of a key's table's columns whatever values the key says, so a subscription no delivered key reaches is marked; the routing property fails."
				}
			]
		}
	)

/**
 * A live read of the registry ends with tokenExpired at its token's expiry, each change before it sent first.
 *
 * Budget: its suite's count before the conversion (unit/live/expiry: 100 independent cases and 0 steered, Vitest at
 * grizzle 4ca3036a).
 */
export const theLiveRegistryALiveReadEndsWithTokenExpiredAtItsTokensExpiryEachChangeBeforeItSentFirst =
	property.explore(
		(s) => ({
			expiresIn: s.draw(int(1, 1000)),
			changed: s.draw(boolean),
			reach: s.draw(reachGen)
		}),
		{
			needs: {},
			situations: [
				"a change sent before the expiry",
				"no change before the expiry"
			] satisfies ReadonlyArray<Reached<Expiring>>,
			check:
				(_, c: Case<Expiring>) =>
				({ expiresIn, changed, reach }) =>
					Effect.scoped(
						Effect.gen(function* () {
							const clock = yield* TestClock.make()
							return yield* Effect.provideService(
								Effect.gen(function* () {
									const model = new Map<number, Row>([[0, { id: 0, g: 0, v: 0 }]])
									const opened: { sink: ChangeSink | undefined } = { sink: undefined }
									const source: ChangeSource = {
										open: (sink) =>
											Effect.sync(() => {
												opened.sink = sink
											})
									}
									const registry = yield* Effect.flatMap(
										makeSubscriptions(source),
										(live) => live.layer
									)
									yield* clock.setTime(0)
									const live = yield* registry.register({
										read: Stream.suspend(() =>
											Stream.fromIterable<ListEvent<Row>>([
												{ _tag: "reset", key: ["id"] },
												...upsertsOf(readOf(model, reach)),
												{ _tag: "ready" }
											])
										),
										answer,
										keys: keysOf(reach),
										expiry: { kind: "at", epochMillis: expiresIn }
									})
									yield* Stream.runCollect(live.initial)
									const pull = yield* Stream.toPull(live.changes)
									const sink = opened.sink
									assert.ok(sink !== undefined, "registering opened the source")
									if (changed) {
										c.note("a change sent before the expiry")
										const row: Row = { id: 1, g: reach.kind === "group" ? reach.g : 0, v: 1 }
										model.set(row.id, row)
										sink.touched({
											kind: "keyed",
											table,
											cells: [{ column, value: String(row.g) }]
										})
										const batch = yield* pull
										assert.equal(
											Arr.lastNonEmpty(batch)._tag,
											"ready",
											"the change comes before the expiry"
										)
									} else {
										c.note("no change before the expiry")
									}
									const waiting = yield* Effect.forkChild(pull)
									yield* clock.adjust(Duration.millis(expiresIn))
									const ending = yield* Fiber.join(waiting)
									assert.deepEqual(
										Arr.map(ending, (event) =>
											event._tag === "error" ? `error ${event.error._tag}` : event._tag
										),
										["error tokenExpired", "end"],
										"the stream ends with tokenExpired, then end, at the expiry"
									)
								}),
								Clock.Clock,
								clock
							)
						})
					),
			oracle: { kind: "specification", name: "the Db's expiry instant" },
			budget: { floor: 25, steered: 0 },
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/live/subscriptions.ts",
					original: "\t\t\t\tif (Result.isFailure(opened)) {\n",
					replacement: "\t\t\t\tif (!Result.isFailure(opened)) {\n",
					why: "A registration whose generation opened ends at once with the error of no failure, and one whose generation failed registers on it; the property fails."
				}
			]
		}
	)

/**
 * A live read whose run fails or whose token expires ends its subscription, through its stream or a turn, a clean
 * subscription's turn at its expiry among them: its state is `ended`, and a change that touches it after the end runs
 * no read, its stream ending there and its every later turn answering nothing.
 */
export const theLiveRegistryAReadWhoseRunFailsOrWhoseTokenExpiresEndsItsSubscriptionAndRunsNoReadAfterItsEnd =
	property.exhaust(
		finite((s) => ({ cause: s.draw(element(endCauses)), way: s.draw(element(endWays)) })),
		{
			box: "a failed run or an expiry, met through the read's stream or a turn",
			needs: {},
			situations: [
				"a failed run",
				"an expiry",
				"an end through the stream",
				"an end through a turn"
			] satisfies ReadonlyArray<Reached<Ending>>,
			check:
				(_, c: Case<Ending>) =>
				({ cause, way }) =>
					Effect.scoped(
						Effect.gen(function* () {
							const clock = yield* TestClock.make()
							return yield* Effect.provideService(
								Effect.gen(function* () {
									const opened: { sink: ChangeSink | undefined } = { sink: undefined }
									const source: ChangeSource = {
										open: (sink) =>
											Effect.sync(() => {
												opened.sink = sink
											})
									}
									const registry = yield* Effect.flatMap(
										makeSubscriptions(source),
										(live) => live.layer
									)
									yield* clock.setTime(0)
									const runs = { count: 0, failing: false }
									const reach = { kind: "whole" } as const
									const live = yield* registry.register({
										read: Stream.suspend(() => {
											runs.count += 1
											return Stream.fromIterable<ListEvent<Row>>(
												runs.failing
													? [
															{ _tag: "reset", key: ["id"] },
															{ _tag: "error", error: runFailure }
														]
													: [{ _tag: "reset", key: ["id"] }, { _tag: "ready" }]
											)
										}),
										answer,
										keys: keysOf(reach),
										expiry: { kind: "at", epochMillis: expiresAt }
									})
									yield* Stream.runCollect(live.initial)
									const sink = opened.sink
									assert.ok(sink !== undefined, "registering opened the source")
									const touch = (): void => {
										sink.touched({ kind: "table", table })
									}
									c.note(cause === "run" ? "a failed run" : "an expiry")
									c.note(way === "stream" ? "an end through the stream" : "an end through a turn")
									const expected = cause === "run" ? "failed" : "tokenExpired"
									if (cause === "run") {
										runs.failing = true
										touch()
									}
									const endedVia =
										way === "stream"
											? Effect.gen(function* () {
													const waiting = yield* live.changes.pipe(
														Stream.runCollect,
														Effect.forkChild
													)
													if (cause === "expiry") {
														yield* clock.adjust(Duration.millis(expiresAt))
													}
													const events = yield* Fiber.join(waiting)
													return Arr.fromIterable(events)
												})
											: Effect.gen(function* () {
													if (cause === "expiry") {
														yield* clock.adjust(Duration.millis(expiresAt))
													}
													const turned = yield* live.turn
													assert.ok(
														turned.kind === "end",
														"the turn of an ended read answers its end, a clean one's at its expiry among them"
													)
													return turned.events
												})
									const ended = yield* endedVia
									assert.deepEqual(
										Arr.map(ended, tagOf),
										[`error ${expected}`, "end"],
										"the read ends with its error, then end"
									)
									const standing = yield* live.state
									assert.equal(standing, "ended", "the read's end ends its subscription")
									const ran = runs.count
									touch()
									const touched = yield* live.state
									assert.equal(touched, "ended", "a change after the end leaves it ended")
									if (way === "turn") {
										const later = yield* live.turn
										assert.ok(later.kind === "none", "a turn after the end answers nothing")
									}
									assert.equal(runs.count, ran, "no read runs after the end")
								}),
								Clock.Clock,
								clock
							)
						})
					),
			oracle: { kind: "specification", name: "the subscription's states: clean, marked, ended" },
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/live/subscriptions.ts",
					original: "\t\t\t\t\t\t\t\treturn ended(after.error)\n",
					replacement:
						"\t\t\t\t\t\t\t\treturn Effect.succeedSome([answer.error(after.error), answer.end])\n",
					why: "A failed run answers its end without ending the subscription: its state stays clean, and a later mark runs the read again after its end; the ending property fails."
				},
				{
					file: "packages/grizzle/src/adapter/live/subscriptions.ts",
					original: "\t\t\tEffect.suspend(() => ended(tokenExpired()))\n",
					replacement: "\t\t\tEffect.succeedSome([answer.error(tokenExpired()), answer.end])\n",
					why: "An expiry answers its end without ending the subscription; the ending property fails."
				},
				{
					file: "packages/grizzle/src/adapter/live/subscriptions.ts",
					original: "\treturn (pace) =>\n\t\texpiring(\n",
					replacement:
						'\treturn (pace) =>\n\t\tpace === "now" && subscription.state.kind === "clean"\n\t\t\t? step(pace)\n\t\t\t: expiring(\n',
					why: "A turn of a clean subscription answers none without reading its token's expiry, as subscriptions.ts's once did: a clean subscription driven by turns never expires; the ending property fails."
				}
			]
		}
	)

/**
 * A DbLayer's release ends every live read registered through it, its clean ones among them, with `unavailable`,
 * `layerReleased`, and leaves another DbLayer's read of the same registry registered; the LiveSource layer's release
 * ends both; a read registered through a released DbLayer, or once the registry is released, ends at once with it,
 * never waiting.
 */
export const theLiveRegistryALayersReleaseEndsTheLiveReadsRegisteredThroughIt = property.exhaust(
	finite((s) => ({ released: s.draw(element(releases)), after: s.draw(boolean) })),
	{
		box: "a DbLayer's release or the LiveSource layer's, with a read registered after it or none",
		needs: {},
		situations: [
			"a DbLayer released",
			"the LiveSource layer released",
			"a read registered after the release"
		] satisfies ReadonlyArray<Reached<Releasing>>,
		check:
			(_, c: Case<Releasing>) =>
			({ released, after }) =>
				Effect.gen(function* () {
					const opened: { sink: ChangeSink | undefined } = { sink: undefined }
					const source: ChangeSource = {
						open: (sink) =>
							Effect.sync(() => {
								opened.sink = sink
							})
					}
					const reach = { kind: "whole" } as const
					const request = {
						read: Stream.fromIterable<ListEvent<Row>>([
							{ _tag: "reset", key: ["id"] },
							{ _tag: "ready" }
						]),
						answer,
						keys: keysOf(reach),
						expiry: { kind: "never" }
					} as const
					const registryScope = yield* Scope.make()
					const layerA = yield* Scope.make()
					const layerB = yield* Scope.make()
					const registry = yield* Scope.provide(registryScope)(makeSubscriptions(source))
					const throughA = yield* Scope.provide(layerA)(registry.layer)
					const throughB = yield* Scope.provide(layerB)(registry.layer)
					const readA = yield* throughA.register(request)
					const readB = yield* throughB.register(request)
					yield* Stream.runCollect(readA.initial)
					yield* Stream.runCollect(readB.initial)
					const endsA = yield* readA.changes.pipe(Stream.runCollect, Effect.forkChild)
					if (released === "a DbLayer") {
						c.note("a DbLayer released")
						yield* Scope.close(layerA, Exit.void)
					} else {
						c.note("the LiveSource layer released")
						yield* Scope.close(registryScope, Exit.void)
					}
					const endedA = yield* Fiber.join(endsA)
					const toldA = Arr.map(Arr.fromIterable(endedA), tagOf)
					assert.deepEqual(
						toldA,
						["error unavailable", "end"],
						"the released read ends, then nothing"
					)
					const standingA = yield* readA.state
					assert.equal(standingA, "ended", "the released read stands ended")
					const standingB = yield* readB.state
					assert.equal(
						standingB,
						released === "a DbLayer" ? "clean" : "ended",
						"another DbLayer's read stands until the registry itself is released"
					)
					if (after) {
						c.note("a read registered after the release")
						const late = yield* throughA.register(request)
						const lateEvents = yield* Stream.runCollect(late.initial)
						const told = Arr.map(Arr.fromIterable(lateEvents), tagOf)
						assert.deepEqual(
							told,
							["error unavailable"],
							"a read registered after the release ends at once"
						)
					}
					yield* Scope.close(layerB, Exit.void)
					yield* Scope.close(registryScope, Exit.void)
				}).pipe(Effect.scoped),
		oracle: {
			kind: "specification",
			name: "a released layer's reads end layerReleased, no read waits on it"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/live/subscriptions.ts",
				original:
					"\t\t\t\t\t\tfor (const subscription of held) {\n\t\t\t\t\t\t\tendSubscription(subscription, error)\n\t\t\t\t\t\t}\n",
				replacement: "",
				why: "A DbLayer's release ends none of its clean live reads, which stay registered on the LiveSource layer's registry, as before; the release property fails."
			},
			{
				file: "packages/grizzle/src/adapter/live/subscriptions.ts",
				original: '\t\t\t\tcase "closed":\n\t\t\t\t\treturn Effect.fail(sourceClosed())\n',
				replacement: '\t\t\t\tcase "closed":\n',
				why: "A read registered once the registry is released is read as one on an active generation, which a closed registry holds none of; the release property fails."
			}
		]
	}
)
