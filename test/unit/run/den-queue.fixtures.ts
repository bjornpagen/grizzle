/**
 * What den-queue.test.ts reads: an in-memory queue (sendBatch records each batch, answering each message sent or as the
 * case fails it; handleCallback answers a request by handing its body to the handler) and the cases of den's deployed
 * wake path over it: sends, deliveries, the cron route, and that a superseded deployment's queue message
 * is harmless.
 */

import { denQueue } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Redacted, String as Str } from "effect"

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
		const route = yield* denQueue
			.consumer({ F: serve("F"), G: serve("G") })
			.pipe(Effect.provideService(denQueue.VercelQueue, queue))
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
	})

/** A cron request: with the secret, or without. */
export const cronCalls = ["authorized", "unauthorized"] as const

/** The cron route serves every flow for its minute when the secret is right, and is refused 401 otherwise. */
export const cronServesEveryFlow = (c: (typeof cronCalls)[number]) =>
	Effect.gen(function* () {
		const served: Array<string> = []
		const serve = (flow: string) => (minuteMillis: number) =>
			Effect.sync(() => served.push(`${flow}:${minuteMillis}`))
		const route = yield* denQueue.cron(
			{ F: serve("F"), G: serve("G") },
			Redacted.make("s3cret"),
			Effect.succeed(120_000)
		)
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
			c === "authorized" ? ["F:120000", "G:120000"] : [],
			"every flow, at the minute"
		)
	})
