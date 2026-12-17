/**
 * What den-queue.test.ts reads: an in-memory queue (sendBatch records each batch, answering each message sent or as the
 * case fails it; handleCallback answers a request by handing its body to the handler) and the cases of den's deployed
 * wake path over it: sends, deliveries, the cron route, and that a superseded deployment's queue message
 * is harmless.
 */

import { denQueue } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import {
	Array as Arr,
	Context,
	Effect,
	Layer,
	ManagedRuntime,
	Option,
	Redacted,
	String as Str
} from "effect"

const appRuntime = <R>(layer: Layer.Layer<R>) =>
	Effect.acquireRelease(
		Effect.sync(() => ManagedRuntime.make(layer)),
		(runtime) => runtime.disposeEffect
	)

class Caller extends Context.Service<Caller, string>()(
	"grizzle-workspace/test/unit/run/den-queue.fixtures/Caller"
) {}
class Worker extends Context.Service<Worker, string>()(
	"grizzle-workspace/test/unit/run/den-queue.fixtures/Worker"
) {}

const worker = Layer.effect(
	Worker,
	Effect.gen(function* () {
		const caller = yield* Effect.serviceOption(Caller)
		return Option.getOrElse(caller, () => "app")
	})
)
const owner = Effect.gen(function* () {
	const app = yield* Worker
	const caller = yield* Effect.serviceOption(Caller)
	return Option.getOrElse(caller, () => app)
})

/** The in-memory queue and what it saw. */
const memoryQueue = (failing: ReadonlyArray<string>) => {
	const batches: Array<ReadonlyArray<denQueue.BatchSendMessage>> = []
	const queue: denQueue.Queue = {
		sendBatch: (_topic, messages) => {
			batches.push(messages)
			return Promise.resolve(
				Arr.map(messages, (m): denQueue.BatchSendResult =>
					Arr.contains(failing, m.idempotencyKey)
						? { status: "failed", statusCode: 503, error: "unavailable", retryable: true }
						: { status: "sent" }
				)
			)
		},
		handleCallback: (handler) => (request) =>
			Effect.runPromise(
				Effect.gen(function* () {
					const body = yield* Effect.promise(() => request.text())
					yield* Effect.promise(() => handler(body, { messageId: "m1", deliveryCount: 1 }))
					return new Response(null, { status: 200 })
				})
			)
	}
	return { queue, batches }
}

/** What a send case rings: one wake, a duplicate of it, one past retention, and 150 more. */
export const sendCases = ["all sent", "one batch failed"] as const

/**
 * Ringing sends every wake in batches of at most 100, one message a key (a wake rung twice for a minute is sent once,
 * the queue keeping the first of a key), drops a wake delayed past retention, and never fails its caller, even when the
 * queue refuses a message.
 */
export const ringSends = (c: (typeof sendCases)[number]) =>
	Effect.gen(function* () {
		const { queue, batches } = memoryQueue(c === "one batch failed" ? ["F:0"] : [])
		const wakes = [
			{ wake: { flow: "F", minuteMillis: 0 }, delaySeconds: 0 },
			{ wake: { flow: "F", minuteMillis: 0 }, delaySeconds: 0 },
			{ wake: { flow: "F", minuteMillis: 60_000 }, delaySeconds: denQueue.maxDelaySeconds + 1 },
			...Arr.makeBy(150, (i) => ({
				wake: { flow: "G", minuteMillis: i * 60_000 },
				delaySeconds: 30
			}))
		]
		yield* denQueue.ring(wakes).pipe(Effect.provideService(denQueue.VercelQueue, queue))
		const sent = Arr.flatten(batches)
		assert.ok(
			Arr.every(batches, (b) => b.length <= denQueue.batchMessages),
			"every batch within sendBatch's limit"
		)
		assert.equal(sent.length, 152, "every wake sent but the one past retention")
		assert.equal(
			Arr.filter(sent, (m) => m.idempotencyKey === "F:0").length,
			2,
			"a duplicate wake carries its first's key, so the queue keeps one"
		)
		assert.ok(
			Arr.every(
				Arr.filter(sent, (m) => Str.startsWith("G:")(m.idempotencyKey)),
				(m) => "delaySeconds" in m
			),
			"a delayed wake carries its delay"
		)
	})

/** A delivery: a wake of flow F, of flow G, of a flow the app has not, a payload that is no wake, F's failing serve. */
export const deliveries = ["F", "G", "other flow", "not a wake", "serve fails"] as const

/**
 * Every delivery is acknowledged (answered 200), whatever came of it, and a wake is served by its own flow's serve
 * alone: a wake of F runs F and never G, one of a flow the app has not runs nothing.
 */
export const consumerAcknowledges = (d: (typeof deliveries)[number]) =>
	Effect.gen(function* () {
		const { queue } = memoryQueue([])
		const served: Array<string> = []
		const serve = (flow: string) => (minuteMillis: number) =>
			Effect.suspend(() => {
				served.push(`${flow}:${minuteMillis}`)
				return d === "serve fails" ? Effect.fail("Stale" as const) : Effect.succeed(1)
			})
		const runtime = yield* appRuntime(Layer.succeed(denQueue.VercelQueue, queue))
		const route = yield* denQueue.consumer({ F: serve("F"), G: serve("G") }, runtime)
		const flow = d === "G" ? "G" : d === "other flow" ? "H" : "F"
		const body = d === "not a wake" ? "{not json" : `{"flow":"${flow}","minuteMillis":60000}`
		const response = yield* Effect.promise(() =>
			route(new Request("http://q/", { method: "POST", body }))
		)
		assert.equal(response.status, 200, "the delivery is acknowledged")
		assert.deepEqual(
			served,
			d === "F" || d === "serve fails" ? ["F:60000"] : d === "G" ? ["G:60000"] : [],
			"a wake is served by its own flow alone"
		)
	}).pipe(Effect.scoped)

/** The app owns both deliveries. A service supplied by the route builder or a sender stays local. */
export const deliveryOwners = ({
	parallel,
	reverse
}: {
	readonly parallel: boolean
	readonly reverse: boolean
}) =>
	Effect.gen(function* () {
		const { queue } = memoryQueue([])
		const runtime = yield* worker.pipe(
			Layer.merge(Layer.succeed(denQueue.VercelQueue, queue)),
			appRuntime
		)
		const served: Array<string> = []
		const serve = (minuteMillis: number) =>
			Effect.map(owner, (who) => served.push(`${who}:${minuteMillis}`))
		const route = yield* denQueue
			.consumer({ F: serve }, runtime)
			.pipe(Effect.provideService(Caller, "builder"))
		const minutes = [60_000, 120_000]
		yield* Effect.forEach(
			reverse ? Arr.reverse(minutes) : minutes,
			(minuteMillis) =>
				Effect.promise(() =>
					route(
						new Request("http://q/", {
							method: "POST",
							body: `{"flow":"F","minuteMillis":${minuteMillis}}`
						})
					)
				).pipe(Effect.provideService(Caller, String(minuteMillis))),
			{ concurrency: parallel ? "unbounded" : 1, discard: true }
		)
		assert.equal(served.length, minutes.length, "each delivery ran")
		for (const minute of minutes) {
			assert.ok(Arr.contains(served, `app:${minute}`), "each delivery sees the app and no caller")
		}
	}).pipe(Effect.scoped)

/** A cron request: with the secret, or without. */
export const cronCalls = ["authorized", "unauthorized"] as const

/** The cron route serves every flow for its minute when the secret is right, and is refused 401 otherwise. */
export const cronServesEveryFlow = (c: (typeof cronCalls)[number]) =>
	Effect.gen(function* () {
		const served: Array<string> = []
		const runtime = yield* appRuntime(worker)
		const serve = (flow: string) => (minuteMillis: number) =>
			Effect.map(owner, (who) => served.push(`${who}:${flow}:${minuteMillis}`))
		const route = yield* denQueue
			.cron(
				{ F: serve("F"), G: serve("G") },
				Redacted.make("s3cret"),
				Effect.succeed(120_000),
				runtime
			)
			.pipe(Effect.provideService(Caller, "builder"))
		const response = yield* Effect.promise(() =>
			route(
				new Request("http://h/cron", {
					headers: { authorization: c === "authorized" ? "Bearer s3cret" : "Bearer guess" }
				})
			)
		)
		assert.equal(response.status, c === "authorized" ? 200 : 401, "the cron answers")
		assert.deepEqual(
			served,
			c === "authorized" ? ["app:F:120000", "app:G:120000"] : [],
			"every flow, at the minute"
		)
	}).pipe(Effect.scoped)

/** A failing cron flow: first fails, first dies, or middle fails. */
export const cronFailureCases = ["first fails", "first dies", "middle fails"] as const

/** A failing or dying flow in a cron tick never starves later flows, and answers 500. */
export const cronIsolatesFlowFailures = (mode: (typeof cronFailureCases)[number]) =>
	Effect.gen(function* () {
		const ran: Array<string> = []
		const runtime = yield* appRuntime(worker)
		const step = (flow: string) => (minuteMillis: number) =>
			Effect.suspend(() => {
				ran.push(`${flow}:${minuteMillis}`)
				if (flow === "F" && mode === "first fails") {
					return Effect.fail("flowF-failed" as const)
				}
				if (flow === "F" && mode === "first dies") {
					return Effect.die("flowF-defect")
				}
				if (flow === "G" && mode === "middle fails") {
					return Effect.fail("flowG-failed" as const)
				}
				return Effect.void
			})
		const route = yield* denQueue.cron(
			{ F: step("F"), G: step("G"), H: step("H") },
			Redacted.make("s3cret"),
			Effect.succeed(180_000),
			runtime
		)
		const response = yield* Effect.promise(() =>
			route(new Request("http://h/cron", { headers: { authorization: "Bearer s3cret" } }))
		)
		assert.equal(response.status, 500, "any failed flow answers 500")
		assert.deepEqual(
			ran,
			["F:180000", "G:180000", "H:180000"],
			"later flows still run when an earlier flow fails or dies"
		)
	}).pipe(Effect.scoped)
