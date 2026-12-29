/**
 * Session leasing and warm idle reuse (packages/run/src/lessor.ts, layers.ts):
 * - `idlePolicyOf` maps `Freezable` always to `{ kind: "none" }` and `LongLived` to a bounded policy that stays
 *   strictly below a login's server-wide budget even at rolling-deploy peak;
 * - `lessorOf` obeys a pure reference model across LIFO reuse, LRU eviction at `maxIdle`, `idleMillis` expiry via
 *   Effect's `Clock`, immediate eviction on `watchIdle` socket death (both async and synchronous), forced `destroy` on
 *   `lessor.end` (never parked), and complete teardown on `closeAll`;
 * - Under `53300` contention on a shared server budget, waiters on the same instance take handed-back or newly parked
 *   sessions immediately, and `idleMillis` expiry on one `LongLived` instance frees server slots to unblock another.
 *
 * Oracle: pure state-machine model over the drawn operation sequences, driven deterministically by `TestClock`.
 */
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { array, element, finite, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	Array as Arr,
	Clock,
	Context,
	Deferred,
	Duration,
	Effect,
	Exit,
	Fiber,
	Number as Num,
	Result,
	Scheduler
} from "effect"
import { TestClock } from "effect/testing"
import { idlePolicyOf } from "#run/layers.ts"
import {
	type Acquired,
	backgroundOf,
	type Host,
	type IdlePolicy,
	lessorOf,
	maxIdleOf
} from "#run/lessor.ts"
import type { LeaseOrigin } from "#run/session.ts"
import { SqlStateCode } from "#run/sqlstate.ts"

/** A simulated PostgreSQL `53300` (`too_many_connections`) startup refusal. */
const tooManyConnectionsError = (): Error =>
	Object.assign(new Error("too many connections for role"), {
		severity: "FATAL",
		code: SqlStateCode.TooManyConnections
	})

/** Resolves after `millis` on `context`'s `Clock`, keeping unit tests deterministic under `TestClock`. */
const delayOn = (context: Context.Context<never>, millis: number): Promise<void> =>
	Effect.runPromiseWith(context)(Duration.millis(millis).pipe(Effect.sleep))

/** Captures `Clock` and `Scheduler` from the active Effect fiber for deterministic test openers. */
const clockContext: Effect.Effect<Context.Context<never>> = Effect.gen(function* () {
	const clock = yield* Clock.Clock
	const scheduler = yield* Scheduler.Scheduler
	return Context.make(Clock.Clock, clock).pipe(Context.add(Scheduler.Scheduler, scheduler))
})

const hostKinds = ["LongLived", "Freezable"] as const

/** `idlePolicyOf` holds `Freezable` at zero idle sessions and bounds `LongLived` idle slots by connection budget. */
export const idlePolicyMatchesHostKindAndBoundedFraction = property.exhaust(
	finite((source) => ({
		hostKind: source.draw(element(hostKinds)),
		connections: source.draw(element([0, 1, 2, 8, 15, 16, 31, 32, 40, 48, 64, 100, 128] as const))
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ hostKind, connections }) =>
				Effect.sync(() => {
					const host: Host =
						hostKind === "LongLived"
							? { tag: "LongLived" }
							: { tag: "Freezable", waitUntil: () => undefined }
					const policy = idlePolicyOf(host, connections)
					if (hostKind === "Freezable") {
						assert.deepEqual(
							policy,
							{ kind: "none" },
							"Freezable host never retains idle sessions regardless of connections"
						)
						return
					}
					if (connections <= 0) {
						assert.deepEqual(
							policy,
							{ kind: "none" },
							"LongLived host with zero connections retains no idle sessions"
						)
						return
					}
					const expectedMaxIdle = Num.clamp(Math.floor(connections / 16), {
						minimum: 1,
						maximum: 4
					})
					assert.deepEqual(
						policy,
						{ kind: "bounded", maxIdle: expectedMaxIdle, idleMillis: 15_000 },
						`LongLived host with ${String(connections)} connections uses bounded idle policy`
					)
					if (connections >= 16) {
						assert.ok(
							12 * expectedMaxIdle <= 0.75 * connections,
							`12 rolling-deploy tasks * ${String(expectedMaxIdle)} <= 75% of ${String(connections)}`
						)
					}
				}),
		oracle: {
			kind: "specification",
			name: "Freezable -> none; LongLived -> bounded(clamp(floor(connections / 16), 1, 4), 15_000 ms)"
		},
		box: "both host kinds across connection limits from 0 to 128",
		kept: [],
		kills: [
			{
				file: "packages/run/src/layers.ts",
				original: '\t\tcase "Freezable":\n\t\t\treturn { kind: "none" }',
				replacement:
					'\t\tcase "Freezable":\n\t\t\treturn { kind: "bounded", maxIdle: 1, idleMillis: longLivedIdleMillis }',
				why: "Freezable hosts would retain idle sessions and leak connections while frozen."
			},
			{
				file: "packages/run/src/layers.ts",
				original: "const longLivedMaxIdleCeiling = 4",
				replacement: "const longLivedMaxIdleCeiling = 10",
				why: "High-limit logins would park more than 4 idle sessions per task."
			},
			{
				file: "packages/run/src/layers.ts",
				original: "const longLivedIdleMillis = 15_000",
				replacement: "const longLivedIdleMillis = 60_000",
				why: "Idle sessions would stay parked far past the 15 s eviction window."
			}
		]
	}
)

/** `maxIdleOf` admits positive safe integers (`>= 1`) and refuses zero, negatives, fractions, NaN and infinities. */
export const maxIdleOfValidatesPositiveSafeIntegers = property.exhaust(
	finite((source) =>
		source.draw(
			element([
				Number.NEGATIVE_INFINITY,
				-1,
				0,
				0.5,
				1,
				1.5,
				2,
				2.9,
				4,
				8,
				16,
				Number.MAX_SAFE_INTEGER,
				Number.MAX_SAFE_INTEGER + 1,
				Number.NaN,
				Number.POSITIVE_INFINITY
			] as const)
		)
	),
	{
		needs: {},
		situations: [],
		check: () => (count) =>
			Effect.sync(() => {
				const parsed = maxIdleOf(count)
				if (Number.isSafeInteger(count) && count >= 1) {
					assert.ok(Result.isSuccess(parsed), `maxIdleOf(${String(count)}) succeeds`)
					if (Result.isSuccess(parsed)) {
						assert.equal<number>(
							parsed.success,
							count,
							`maxIdleOf(${String(count)}) preserves count`
						)
					}
					return
				}
				assert.ok(Result.isFailure(parsed), `maxIdleOf(${String(count)}) refuses invalid count`)
				if (Result.isFailure(parsed)) {
					assert.equal(
						parsed.failure,
						"notPositiveInteger",
						`maxIdleOf(${String(count)}) fails with notPositiveInteger`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "maxIdleOf(n) succeeds with n iff Number.isSafeInteger(n) && n >= 1, else fails with notPositiveInteger"
		},
		box: "15 candidate counts covering negatives, zero, fractions, safe integers, unsafe integer, NaN and infinities",
		kept: [],
		kills: [
			{
				file: "packages/run/src/lessor.ts",
				original:
					"const isMaxIdle = (count: number): count is MaxIdle => Number.isSafeInteger(count) && count >= 1",
				replacement:
					"const isMaxIdle = (count: number): count is MaxIdle => Number.isFinite(count) && count >= 1",
				why: "Fractional or unsafe-integer maxIdle values would be accepted instead of refused."
			},
			{
				file: "packages/run/src/lessor.ts",
				original:
					"const isMaxIdle = (count: number): count is MaxIdle => Number.isSafeInteger(count) && count >= 1",
				replacement:
					"const isMaxIdle = (count: number): count is MaxIdle => Number.isSafeInteger(count) && count >= 0",
				why: "maxIdle = 0 would be accepted on LongLivedBounded."
			}
		]
	}
)

/** `LongLivedBounded` retains up to `min(maxIdle, floor(connections))` clean sessions and never exceeds budget. */
export const longLivedBoundedIdlePolicyClampsToLoginBudget = property.exhaust(
	finite((source) => ({
		maxIdle: source.draw(element([1, 2, 4, 8, 16] as const)),
		connections: source.draw(
			element([
				Number.NEGATIVE_INFINITY,
				-1,
				0,
				0.5,
				1,
				2,
				2.5,
				4,
				16,
				Number.NaN,
				Number.POSITIVE_INFINITY
			] as const)
		)
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ maxIdle, connections }) =>
				Effect.sync(() => {
					const parsed = maxIdleOf(maxIdle)
					assert.ok(Result.isSuccess(parsed), `maxIdleOf(${String(maxIdle)}) succeeds`)
					if (!Result.isSuccess(parsed)) {
						return
					}
					const policy = idlePolicyOf(
						{ tag: "LongLivedBounded", maxIdle: parsed.success },
						connections
					)
					const budget = Number.isFinite(connections) ? Math.floor(connections) : 0
					if (budget < 1) {
						assert.deepEqual(
							policy,
							{ kind: "none" },
							`LongLivedBounded(maxIdle=${String(maxIdle)}, connections=${String(connections)}) retains no idle sessions`
						)
						return
					}
					assert.deepEqual(
						policy,
						{ kind: "bounded", maxIdle: Math.min(maxIdle, budget), idleMillis: 15_000 },
						`LongLivedBounded(maxIdle=${String(maxIdle)}, connections=${String(connections)}) clamps to budget`
					)
				}),
		oracle: {
			kind: "specification",
			name: "LongLivedBounded -> none when connections is non-finite or floor(connections) < 1, else bounded(min(maxIdle, floor(connections)), 15_000 ms)"
		},
		box: "5 valid maxIdle bounds × 11 connection budgets (negative, zero, fractional, finite, NaN, infinite)",
		kept: [],
		kills: [
			{
				file: "packages/run/src/layers.ts",
				original: "maxIdle: Math.min(host.maxIdle, budget),",
				replacement: "maxIdle: host.maxIdle,",
				why: "LongLivedBounded could retain more idle sessions than the login's connection budget."
			},
			{
				file: "packages/run/src/layers.ts",
				original: "const budget = Number.isFinite(connections) ? Math.floor(connections) : 0",
				replacement: "const budget = connections",
				why: "Non-finite or fractional connections could produce NaN, Infinity or fractional maxIdle."
			}
		]
	}
)

/** `backgroundOf` runs detached background work and absorbs defects identically on `LongLived` and `LongLivedBounded`. */
export const backgroundOfRunsDetachedOnLongLivedBounded = property.exhaust(
	finite((source) => ({
		hostKind: source.draw(element(["LongLived", "LongLivedBounded", "Freezable"] as const)),
		outcome: source.draw(element(["succeed", "die"] as const))
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ hostKind, outcome }) =>
				Effect.gen(function* () {
					const waited: Array<Promise<unknown>> = []
					const parsed = maxIdleOf(2)
					assert.ok(Result.isSuccess(parsed), "maxIdleOf(2) succeeds")
					if (!Result.isSuccess(parsed)) {
						return
					}
					const host: Host =
						hostKind === "LongLived"
							? { tag: "LongLived" }
							: hostKind === "LongLivedBounded"
								? { tag: "LongLivedBounded", maxIdle: parsed.success }
								: {
										tag: "Freezable",
										waitUntil: (promise) => {
											waited.push(promise)
										}
									}
					const done = yield* Deferred.make<void>()
					const work = Effect.gen(function* () {
						yield* Deferred.succeed(done, undefined)
						if (outcome === "die") {
							return yield* Effect.die(new Error("expected background defect"))
						}
					})
					yield* backgroundOf(host)(work)
					yield* Deferred.await(done)
					if (hostKind === "Freezable") {
						assert.equal(waited.length, 1, "Freezable hands one promise to waitUntil")
						const settled = yield* Effect.promise(() =>
							Arr.getUnsafe(waited, 0).then(
								() => "fulfilled" as const,
								() => "rejected" as const
							)
						)
						assert.equal(settled, "fulfilled", "Freezable waitUntil promise never rejects")
					} else {
						assert.equal(waited.length, 0, `${hostKind} forks detached work without waitUntil`)
					}
				}),
		oracle: {
			kind: "specification",
			name: "LongLived and LongLivedBounded execute work in a detached fiber and absorb defects; Freezable hands a non-rejecting promise to waitUntil"
		},
		box: "3 host variants × 2 work outcomes (succeed, die)",
		kept: [],
		kills: [
			{
				file: "packages/run/src/lessor.ts",
				original:
					'\t\t\tcase "LongLived":\n\t\t\tcase "LongLivedBounded":\n\t\t\t\treturn guarded.pipe(Effect.forkDetach, Effect.asVoid)',
				replacement:
					'\t\t\tcase "LongLived":\n\t\t\t\treturn guarded.pipe(Effect.forkDetach, Effect.asVoid)\n\t\t\tcase "LongLivedBounded":\n\t\t\t\treturn Effect.void',
				why: "LongLivedBounded background work (idle eviction / session close) would be silently dropped."
			}
		]
	}
)

type Action =
	| { readonly tag: "AcquireGive" }
	| { readonly tag: "AcquireEnd" }
	| { readonly tag: "AcquireFreshGive" }
	| { readonly tag: "BurstGive"; readonly count: number }
	| { readonly tag: "KillIdle"; readonly pick: "oldest" | "newest" }
	| { readonly tag: "GiveAlreadyDead" }
	| { readonly tag: "AdvanceHalf" }
	| { readonly tag: "AdvanceFull" }
	| { readonly tag: "CloseAll" }

const actionGen: Gen<Action> = (source) => {
	switch (source.draw(int(0, 8))) {
		case 0:
			return { tag: "AcquireGive" }
		case 1:
			return { tag: "AcquireEnd" }
		case 2:
			return { tag: "AcquireFreshGive" }
		case 3:
			return { tag: "BurstGive", count: source.draw(int(2, 5)) }
		case 4:
			return { tag: "KillIdle", pick: source.draw(element(["oldest", "newest"] as const)) }
		case 5:
			return { tag: "GiveAlreadyDead" }
		case 6:
			return { tag: "AdvanceHalf" }
		case 7:
			return { tag: "AdvanceFull" }
		default:
			return { tag: "CloseAll" }
	}
}

interface ModelIdle {
	readonly id: number
	readonly expiresAt: number
}

interface ModelState {
	nextId: number
	now: number
	closed: boolean
	readonly idle: Array<ModelIdle>
	readonly ended: Array<number>
	readonly destroyed: Array<number>
}

interface WatchedClient {
	readonly id: number
	readonly onDead: () => void
}

const modelAcquire = (model: ModelState): { readonly id: number; readonly origin: LeaseOrigin } => {
	const warm = model.idle.pop()
	if (warm !== undefined) {
		return { id: warm.id, origin: "Warm" }
	}
	model.nextId += 1
	return { id: model.nextId, origin: "Fresh" }
}

const modelAcquireFresh = (
	model: ModelState
): { readonly id: number; readonly origin: "Fresh" } => {
	model.nextId += 1
	return { id: model.nextId, origin: "Fresh" }
}

const modelGive = (model: ModelState, policy: IdlePolicy, id: number): void => {
	if (model.closed || policy.kind === "none" || policy.maxIdle <= 0 || policy.idleMillis <= 0) {
		model.ended.push(id)
		return
	}
	while (model.idle.length >= policy.maxIdle) {
		const oldest = model.idle.shift()
		if (oldest !== undefined) {
			model.ended.push(oldest.id)
		}
	}
	model.idle.push({ id, expiresAt: model.now + policy.idleMillis })
}

const modelAdvance = (model: ModelState, delta: number): void => {
	model.now += delta
	for (let i = 0; i < model.idle.length;) {
		const entry = model.idle[i]
		if (entry !== undefined && entry.expiresAt <= model.now) {
			model.idle.splice(i, 1)
			model.ended.push(entry.id)
		} else {
			i += 1
		}
	}
}

const modelCloseAll = (model: ModelState): void => {
	model.closed = true
	for (let entry = model.idle.pop(); entry !== undefined; entry = model.idle.pop()) {
		model.ended.push(entry.id)
	}
}

type LessorSituation =
	| "none policy ends immediately"
	| "LIFO warm reuse from multi-entry idle stack"
	| "acquireFresh bypasses warm idle stack"
	| "LRU eviction on maxIdle overflow"
	| "async dead-socket eviction"
	| "sync dead-socket refusal on full stack"
	| "idleMillis TTL expiry"
	| "closeAll drains active idle sessions"
	| "give after closeAll ends immediately"

const lessorSituations: ReadonlyArray<Reached<LessorSituation>> = [
	"none policy ends immediately",
	"LIFO warm reuse from multi-entry idle stack",
	"acquireFresh bypasses warm idle stack",
	"LRU eviction on maxIdle overflow",
	"async dead-socket eviction",
	"sync dead-socket refusal on full stack",
	"idleMillis TTL expiry",
	"closeAll drains active idle sessions",
	"give after closeAll ends immediately"
]

/**
 * Over arbitrary operation sequences on `none` and `bounded` policies, `lessorOf` matches the pure LIFO/LRU/TTL/socket
 * reference model on every opened, reused, gracefully ended, force-destroyed and watched session.
 */
export const lifoReuseLruEvictionDeadSocketsAndTeardownMatchTheModel = property.explore(
	(source) => {
		const policyKind = source.draw(element(["none", "bounded"] as const))
		const maxIdle = source.draw(int(1, 4))
		const idleMillis = source.draw(int(40, 200))
		const policy: IdlePolicy =
			policyKind === "none" ? { kind: "none" } : { kind: "bounded", maxIdle, idleMillis }
		const actions = source.draw(array(actionGen, { min: 1, max: 20 }))
		return { policy, idleMillis, actions }
	},
	{
		needs: {},
		situations: lessorSituations,
		check:
			(_, c: Case<LessorSituation>) =>
			({ policy, idleMillis, actions }) =>
				Effect.gen(function* () {
					let nextId = 0
					const ended: Array<number> = []
					const destroyed: Array<number> = []
					const watched: Array<WatchedClient> = []
					const alreadyDead = new Set<number>()
					const lessor = lessorOf<number>(
						{
							open: () => {
								nextId += 1
								return Promise.resolve(nextId)
							},
							end: (id) => {
								ended.push(id)
							},
							destroy: (id) => {
								destroyed.push(id)
							},
							watchIdle: (id, onDead) => {
								if (alreadyDead.has(id)) {
									onDead()
									return () => undefined
								}
								const entry: WatchedClient = { id, onDead }
								watched.push(entry)
								return () => {
									const at = watched.indexOf(entry)
									if (at >= 0) {
										watched.splice(at, 1)
									}
								}
							}
						},
						policy
					)
					const model: ModelState = {
						nextId: 0,
						now: 0,
						closed: false,
						idle: [],
						ended: [],
						destroyed: []
					}
					const assertAligned = (step: string): void => {
						assert.equal(nextId, model.nextId, `${step}: total opens match model`)
						assert.deepEqual(ended, model.ended, `${step}: graceful ends match model`)
						assert.deepEqual(destroyed, model.destroyed, `${step}: forced destroys match model`)
						assert.deepEqual(
							Arr.map(watched, (w) => w.id),
							Arr.map(model.idle, (e) => e.id),
							`${step}: active idle watchers match model idle stack`
						)
					}
					for (const [stepIndex, action] of actions.entries()) {
						const step = `step ${String(stepIndex)} (${action.tag})`
						switch (action.tag) {
							case "AcquireGive": {
								const hadMultipleIdle = model.idle.length >= 2
								const actual = yield* lessor.acquire
								const expected = modelAcquire(model)
								assert.equal(actual.client, expected.id, `${step}: LIFO acquire id`)
								assert.equal(actual.origin, expected.origin, `${step}: acquire origin`)
								if (hadMultipleIdle) {
									c.note("LIFO warm reuse from multi-entry idle stack")
								}
								const wasClosed = model.closed
								lessor.give(actual.client)
								modelGive(model, policy, expected.id)
								if (policy.kind === "none") {
									c.note("none policy ends immediately")
								}
								if (wasClosed && policy.kind === "bounded") {
									c.note("give after closeAll ends immediately")
								}
								break
							}
							case "AcquireEnd": {
								const actual = yield* lessor.acquire
								const expected = modelAcquire(model)
								assert.equal(actual.client, expected.id, `${step}: acquire before error`)
								assert.equal(actual.origin, expected.origin, `${step}: acquire origin before error`)
								lessor.end(actual.client)
								model.destroyed.push(expected.id)
								break
							}
							case "AcquireFreshGive": {
								const hadWarmIdle = model.idle.length > 0
								const actual = yield* lessor.acquireFresh
								const expected = modelAcquireFresh(model)
								assert.equal(actual.client, expected.id, `${step}: acquireFresh opens new client`)
								assert.equal(actual.origin, "Fresh", `${step}: acquireFresh always tags Fresh`)
								if (hadWarmIdle) {
									c.note("acquireFresh bypasses warm idle stack")
								}
								lessor.give(actual.client)
								modelGive(model, policy, expected.id)
								break
							}
							case "BurstGive": {
								const acquiredActual: Array<Acquired<number>> = []
								const acquiredExpected: Array<{
									readonly id: number
									readonly origin: LeaseOrigin
								}> = []
								for (let k = 0; k < action.count; k += 1) {
									acquiredActual.push(yield* lessor.acquire)
									acquiredExpected.push(modelAcquire(model))
								}
								assert.deepEqual(
									Arr.map(acquiredActual, (a) => ({ id: a.client, origin: a.origin })),
									acquiredExpected,
									`${step}: burst acquire ids and origins`
								)
								for (const [i, acquired] of acquiredActual.entries()) {
									const overflows =
										!model.closed &&
										policy.kind === "bounded" &&
										model.idle.length >= policy.maxIdle
									lessor.give(acquired.client)
									modelGive(model, policy, Arr.getUnsafe(acquiredExpected, i).id)
									if (overflows) {
										c.note("LRU eviction on maxIdle overflow")
									}
								}
								break
							}
							case "KillIdle": {
								if (model.idle.length > 0) {
									const idx = action.pick === "oldest" ? 0 : model.idle.length - 1
									const targetWatcher = Arr.getUnsafe(watched, idx)
									const targetModel = Arr.getUnsafe(model.idle, idx)
									assert.equal(targetWatcher.id, targetModel.id, `${step}: watched id matches`)
									targetWatcher.onDead()
									model.idle.splice(idx, 1)
									model.destroyed.push(targetModel.id)
									targetWatcher.onDead()
									c.note("async dead-socket eviction")
								}
								break
							}
							case "GiveAlreadyDead": {
								const healthyActual = yield* lessor.acquire
								const healthyExpected = modelAcquire(model)
								const deadActual = yield* lessor.acquire
								const deadExpected = modelAcquire(model)
								assert.equal(
									healthyActual.client,
									healthyExpected.id,
									`${step}: healthy acquire id`
								)
								assert.equal(
									healthyActual.origin,
									healthyExpected.origin,
									`${step}: healthy origin`
								)
								assert.equal(deadActual.client, deadExpected.id, `${step}: dead acquire id`)
								assert.equal(deadActual.origin, deadExpected.origin, `${step}: dead origin`)
								lessor.give(healthyActual.client)
								modelGive(model, policy, healthyExpected.id)
								const fullBefore =
									!model.closed && policy.kind === "bounded" && model.idle.length >= policy.maxIdle
								alreadyDead.add(deadActual.client)
								lessor.give(deadActual.client)
								if (model.closed || policy.kind === "none") {
									model.ended.push(deadExpected.id)
								} else {
									model.destroyed.push(deadExpected.id)
									if (fullBefore) {
										c.note("sync dead-socket refusal on full stack")
									}
								}
								break
							}
							case "AdvanceHalf": {
								const delta = Math.max(1, Math.floor(idleMillis / 2))
								const beforeEnded = model.ended.length
								yield* TestClock.adjust(Duration.millis(delta))
								modelAdvance(model, delta)
								if (model.ended.length > beforeEnded) {
									c.note("idleMillis TTL expiry")
								}
								break
							}
							case "AdvanceFull": {
								const beforeEnded = model.ended.length
								yield* TestClock.adjust(Duration.millis(idleMillis))
								modelAdvance(model, idleMillis)
								if (model.ended.length > beforeEnded) {
									c.note("idleMillis TTL expiry")
								}
								break
							}
							case "CloseAll": {
								const hadIdle = model.idle.length > 0
								lessor.closeAll()
								modelCloseAll(model)
								lessor.closeAll()
								if (hadIdle) {
									c.note("closeAll drains active idle sessions")
								}
								break
							}
						}
						assertAligned(step)
					}
					lessor.closeAll()
					modelCloseAll(model)
					assertAligned("final closeAll")
				}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped),
		oracle: {
			kind: "second-implementation",
			name: "pure LIFO/LRU/TTL/socket-watch reference model"
		},
		kept: [],
		kills: [
			{
				file: "packages/run/src/lessor.ts",
				original:
					"\tconst takeIdle = (): IdleTake<C> => {\n\t\tfor (let entry = idle.pop(); entry !== undefined; entry = idle.pop()) {",
				replacement:
					"\tconst takeIdle = (): IdleTake<C> => {\n\t\tfor (let entry = idle.shift(); entry !== undefined; entry = idle.shift()) {",
				why: "Popping FIFO instead of LIFO cools the hottest prepared-statement session instead of reusing MRU."
			},
			{
				file: "packages/run/src/lessor.ts",
				original: "const oldest = idle.shift()",
				replacement: "const oldest = idle.pop()",
				why: "Evicting MRU instead of LRU on overflow drops the warmest session."
			},
			{
				file: "packages/run/src/lessor.ts",
				original:
					"\t\tconst detach = opener.watchIdle(client, () => {\n\t\t\tif (claim()) {\n\t\t\t\tsafeDestroy(client)\n\t\t\t}\n\t\t})",
				replacement: "\t\tconst detach = opener.watchIdle(client, () => undefined)",
				why: "Dead sockets stay parked in idle and get handed out to the next caller."
			},
			{
				file: "packages/run/src/lessor.ts",
				original:
					"\t\tcancelTimer = startIdleTimer(timerContext, policy.idleMillis, () => {\n\t\t\tif (claim()) {\n\t\t\t\tsafeEnd(client)\n\t\t\t}\n\t\t})",
				replacement: "\t\tcancelTimer = () => undefined",
				why: "Idle expiry timers never fire, leaking idle sessions indefinitely."
			},
			{
				file: "packages/run/src/lessor.ts",
				original:
					'\t\tif (closed || policy.kind === "none" || policy.maxIdle <= 0 || policy.idleMillis <= 0) {',
				replacement:
					'\t\tif (policy.kind === "none" || policy.maxIdle <= 0 || policy.idleMillis <= 0) {',
				why: "Clients returned after closeAll would re-park into a closed lessor and leak timers/sockets."
			},
			{
				file: "packages/run/src/lessor.ts",
				original:
					"\tconst closeAll = (): void => {\n\t\tclosed = true\n\t\tfor (let entry = idle.pop(); entry !== undefined; entry = idle.pop()) {\n\t\t\tif (entry.claim()) {\n\t\t\t\tsafeEnd(entry.client)\n\t\t\t}\n\t\t}\n\t}",
				replacement: "\tconst closeAll = (): void => {\n\t\tclosed = true\n\t}",
				why: "Scope teardown would leave parked idle sessions and timers running."
			},
			{
				file: "packages/run/src/lessor.ts",
				original:
					'\t\tif (warm.tag === "Hit") {\n\t\t\treturn { client: warm.client, origin: "Warm" as const }\n\t\t}',
				replacement:
					'\t\tif (warm.tag === "Hit") {\n\t\t\treturn { client: warm.client, origin: "Fresh" as const }\n\t\t}',
				why: "Tagging an idle-reused session as Fresh disables warm opening liveness and Warm -> Fresh recovery."
			},
			{
				file: "packages/run/src/lessor.ts",
				original:
					"\tconst acquireFresh: Effect.Effect<Acquired<C>, Unavailable> = Effect.gen(function* () {\n\t\tconst clock = yield* syncTimerContext\n\t\tconst began = clock.monotonicTimeNanosUnsafe()",
				replacement:
					'\tconst acquireFresh: Effect.Effect<Acquired<C>, Unavailable> = Effect.gen(function* () {\n\t\tconst clock = yield* syncTimerContext\n\t\tconst warm = takeIdle()\n\t\tif (warm.tag === "Hit") {\n\t\t\treturn { client: warm.client, origin: "Fresh" as const }\n\t\t}\n\t\tconst began = clock.monotonicTimeNanosUnsafe()',
				why: "acquireFresh popping from the idle stack hands back another cached warm socket instead of opening a fresh session."
			}
		]
	}
)

/**
 * On a shared bounded server budget (`53300`), idle retention on one `LongLived` instance releases slots within
 * `idleMillis` to unblock a contending instance, and within one instance a waiting caller always receives a handed-back
 * session before it can park idle.
 */
export const boundedIdleExpiryUnblocksContendingInstanceAndWaitersPreemptIdle = property.exhaust(
	finite((source) => ({
		serverLimit: source.draw(int(1, 2)),
		idleMillis: source.draw(element([60, 120] as const))
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ serverLimit, idleMillis }) =>
				Effect.gen(function* () {
					const ctx = yield* clockContext
					const openMillis = 10
					let activeServerConnections = 0
					let nextId = 0
					let refused53300 = 0
					const makeOpener = () => ({
						open: (): Promise<number> =>
							delayOn(ctx, openMillis).then(() => {
								if (activeServerConnections >= serverLimit) {
									refused53300 += 1
									throw tooManyConnectionsError()
								}
								activeServerConnections += 1
								nextId += 1
								return nextId
							}),
						end: (_id: number): void => {
							activeServerConnections -= 1
						},
						destroy: (_id: number): void => {
							activeServerConnections -= 1
						},
						watchIdle: (_id: number, _onDead: () => void) => () => undefined
					})
					const policy: IdlePolicy = { kind: "bounded", maxIdle: serverLimit, idleMillis }
					const instanceA = lessorOf<number>(makeOpener(), policy)
					const instanceB = lessorOf<number>(makeOpener(), policy)

					const heldByA: Array<number> = []
					const acquireAFibers = yield* Effect.forEach(
						Array.from({ length: serverLimit }, (_, i) => i),
						() => Effect.forkChild(instanceA.acquire)
					)
					yield* TestClock.adjust(Duration.millis(openMillis))
					for (const f of acquireAFibers) {
						const opened = yield* Fiber.join(f)
						assert.equal(opened.origin, "Fresh", "initial opens on empty lessor are Fresh")
						heldByA.push(opened.client)
					}
					assert.equal(activeServerConnections, serverLimit, "instance A fills the server limit")

					const waiterOnA = yield* Effect.forkChild(instanceA.acquire)
					yield* TestClock.adjust(Duration.millis(openMillis))
					assert.ok(refused53300 >= 1, "waiter on A hits 53300 while limit is full")
					const handedId = Arr.getUnsafe(heldByA, 0)
					instanceA.give(handedId)
					const receivedByWaiter = yield* Fiber.join(waiterOnA)
					assert.equal(
						receivedByWaiter.client,
						handedId,
						"give() hands directly to a waiting caller on the same instance before parking idle"
					)
					assert.equal(
						receivedByWaiter.origin,
						"Warm",
						"a session handed directly from a finished caller is tagged Warm"
					)

					instanceA.give(receivedByWaiter.client)
					for (const id of Arr.drop(heldByA, 1)) {
						instanceA.give(id)
					}
					assert.equal(
						activeServerConnections,
						serverLimit,
						"instance A holds all slots idle until idleMillis elapses"
					)

					const fiberB = yield* Effect.forkChild(instanceB.acquire)
					yield* TestClock.adjust(Duration.millis(openMillis))
					const beforeExpiry = yield* Fiber.await(fiberB).pipe(Effect.timeoutOption(Duration.zero))
					assert.equal(
						beforeExpiry._tag,
						"None",
						"instance B is still waiting while instance A holds idle sessions"
					)

					for (let step = 0; step < 20; step += 1) {
						yield* TestClock.adjust(
							Duration.millis(Math.max(openMillis, Math.ceil(idleMillis / 2)))
						)
					}
					const exitB = yield* Fiber.await(fiberB)
					assert.ok(
						Exit.isSuccess(exitB),
						"instance B acquires cleanly after instance A's idle sessions expire"
					)
					assert.equal(exitB.value.origin, "Fresh", "instance B newly opened its session")
					instanceB.give(exitB.value.client)
					instanceA.closeAll()
					instanceB.closeAll()
					assert.equal(
						activeServerConnections,
						0,
						"all server connections close cleanly after closeAll"
					)

					const freshInstance = lessorOf<number>(makeOpener(), policy)
					const seededIds: Array<number> = []
					const seedFibers = yield* Effect.forEach(
						Array.from({ length: serverLimit }, (_, i) => i),
						() => Effect.forkChild(freshInstance.acquire)
					)
					yield* TestClock.adjust(Duration.millis(openMillis))
					for (const f of seedFibers) {
						seededIds.push((yield* Fiber.join(f)).client)
					}
					for (const id of seededIds) {
						freshInstance.give(id)
					}
					const freshUnderFullLimit = yield* Effect.forkChild(freshInstance.acquireFresh)
					for (let step = 0; step < 6; step += 1) {
						yield* TestClock.adjust(Duration.millis(openMillis))
					}
					const freshGot = yield* Fiber.join(freshUnderFullLimit)
					assert.equal(freshGot.origin, "Fresh", "acquireFresh under 53300 returns Fresh")
					assert.ok(
						!Arr.contains(seededIds, freshGot.client),
						"acquireFresh under 53300 evicts a parked idle slot and opens a brand-new client"
					)
					freshInstance.give(freshGot.client)
					freshInstance.closeAll()
					assert.equal(
						activeServerConnections,
						0,
						"freshInstance closes all server connections cleanly"
					)

					let concurrentOpenCount = 0
					const concurrentLessor = lessorOf<number>(
						{
							open: (): Promise<number> => {
								concurrentOpenCount += 1
								if (concurrentOpenCount === 1) {
									return Promise.resolve(1)
								}
								return delayOn(ctx, openMillis).then(() => {
									throw tooManyConnectionsError()
								})
							},
							end: () => undefined,
							destroy: () => undefined,
							watchIdle: () => () => undefined
						},
						{ kind: "bounded", maxIdle: 2, idleMillis }
					)
					const firstSession = yield* concurrentLessor.acquire
					assert.equal(firstSession.origin, "Fresh", "first open is Fresh")
					const caller2 = yield* Effect.forkChild(concurrentLessor.acquire)
					yield* TestClock.adjust(Duration.millis(Math.floor(openMillis / 2)))
					concurrentLessor.give(firstSession.client)
					yield* TestClock.adjust(Duration.millis(openMillis - Math.floor(openMillis / 2)))
					const drained = yield* Fiber.await(caller2).pipe(Effect.timeoutOption(Duration.zero))
					assert.ok(
						drained._tag === "Some" &&
							Exit.isSuccess(drained.value) &&
							drained.value.value.client === firstSession.client &&
							drained.value.value.origin === "Warm",
						"caller hitting 53300 immediately drains a session parked idle while its opening was in flight as Warm"
					)
					concurrentLessor.closeAll()
				}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped),
		oracle: {
			kind: "specification",
			name: "idle expiry releases server connection budget back to contending instances; waiters and post-53300 drain preempt sleeping"
		},
		box: "shared server limits 1..2 with idleMillis 60 and 120 across two LongLived instances under TestClock",
		kept: [],
		kills: [
			{
				file: "packages/run/src/lessor.ts",
				original:
					"\t\tfor (let w = waiters.shift(); w !== undefined; w = waiters.shift()) {\n\t\t\tif (w.take(client)) {\n\t\t\t\treturn\n\t\t\t}\n\t\t}",
				replacement: "\t\tvoid waiters",
				why: "Parking a session instead of waking a waiting caller leaves same-instance waiters stuck on 53300."
			},
			{
				file: "packages/run/src/lessor.ts",
				original:
					'\t\t\tconst warm = takeIdle()\n\t\t\tif (warm.tag === "Hit") {\n\t\t\t\treturn Effect.succeed<Handed<C>>({ tag: "Handed", client: warm.client })\n\t\t\t}',
				replacement: "\t\t\tvoid takeIdle",
				why: "A caller hitting 53300 after a sibling parked an idle session would sleep for the full backoff pause instead of taking the parked session immediately."
			}
		]
	}
)
