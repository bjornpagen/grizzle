/**
 * den's deployed wake path on Vercel Queues, onto `den.wake`: a wake is a hint that a flow may
 * have work at a minute, sent to one topic and consumed by one function that runs `den.wake` for it; a cron route rings
 * every flow each minute (its schedules and any work a lost wake left). Correctness never rests on a wake: what runs is
 * what the database holds due, a duplicate wake drains nothing more, and a wake delivered to a deployment of a superseded
 * generation fails Stale before any statement (the installation's generation fence), so a wake needs no deployment
 * identity and no promotion (packages/run den-queue.test.ts holds that a superseded deployment's wake changes nothing).
 *
 * The queue is the app's `@vercel/queue` client, passed in (its QueueClient is structurally a `Queue`), so this package
 * does not depend on the SDK.
 */

import {
	isNumber,
	isObject,
	jsonNumber,
	jsonObject,
	readJson,
	writeJson
} from "@bjornpagen/grizzle-text/json"
import {
	Array as Arr,
	Context,
	Data,
	Effect,
	Exit,
	type ManagedRuntime,
	Option,
	Record as Rec,
	Redacted,
	Result,
	String as Str
} from "effect"
import type * as den from "#run/den.ts"

/** The one topic den's wakes travel on: one consumer group, one consumer function. */
export const TOPIC = "den-wakes"

/**
 * The longest a Vercel function invocation lives, Fluid compute on the Pro and Enterprise plans: a wake's whole drain
 * fits one invocation, and a delivery stays invisible to other consumers that long.
 *
 * @limitKind published
 * @owner Vercel Functions, Fluid compute, Pro and Enterprise plans
 * @unit seconds
 * @scope one function invocation, from its start until Vercel terminates it
 * @constraint hard quota
 * @source https://vercel.com/docs/functions/configuring-functions/duration
 * @quote The 800 second maximum is generally available for Pro and Enterprise teams.
 * @verified 2026-11-16
 */
export const functionLifetimeSeconds = 800

/**
 * The deliveries of one message Vercel retries at the trigger's configured delay; past them the queue drops it and the
 * cron's next tick rings the flow again.
 *
 * @limitKind published
 * @owner Vercel Queues, the queue/v2beta trigger's retries
 * @unit deliveries
 * @scope the deliveries of one message that Vercel retries at the trigger's configured delay
 * @constraint protocol constant
 * @source https://vercel.com/docs/queues/pricing
 * @quote Retry behavior (first 32 attempts) | - | - | Configured delay
 * @verified 2026-11-16
 */
export const maxDeliveries = 32

/**
 * The messages of one sendBatch request.
 *
 * @limitKind published
 * @owner @vercel/queue, sendBatch
 * @unit messages
 * @scope the messages of one sendBatch request
 * @constraint hard quota
 * @source https://vercel.com/docs/queues/sdk
 * @quote Use `sendBatch` to publish 1 to 100 messages in a single request.
 * @verified 2026-11-16
 */
export const batchMessages = 100

/**
 * How long a message is kept, whatever its state: a delayed wake must be delivered, and redelivered, within it.
 *
 * @limitKind published
 * @owner Vercel Queues, a message's retention
 * @unit seconds
 * @scope one message, from its send until the queue deletes it whatever its state
 * @constraint configurable default
 * @source https://vercel.com/docs/queues/pricing
 * @quote Message retention (TTL) | 60 seconds | 7 days | 24 hours
 * @verified 2026-11-16
 */
export const retentionSeconds = 86_400

/** The longest delay a wake may be sent with and still have every delivery inside its retention. */
export const maxDelaySeconds = retentionSeconds - maxDeliveries * functionLifetimeSeconds

/** A message as sendBatch takes it: delivered at once, or after a delay. */
export type BatchSendMessage =
	| { readonly payload: string; readonly idempotencyKey: string }
	| { readonly payload: string; readonly idempotencyKey: string; readonly delaySeconds: number }

/** One message's send, as sendBatch answers it. */
export type BatchSendResult =
	| { readonly status: "sent" }
	| { readonly status: "deferred" }
	| {
			readonly status: "failed"
			readonly statusCode: number
			readonly error: string
			readonly retryable: boolean
	  }

/** A delivery's metadata, as the queue hands it to the consumer. */
export interface MessageMetadata {
	readonly messageId: string
	readonly deliveryCount: number
}

/** What the consumer answers a delivery it could not handle: den acknowledges it (the cron rings the flow again). */
export interface RetryAnswer {
	readonly acknowledge: true
}

/** The queue as den uses it: `@vercel/queue`'s QueueClient (made with `text` as its transport) is one. */
export interface Queue {
	readonly sendBatch: (
		topic: string,
		messages: ReadonlyArray<BatchSendMessage>
	) => Promise<ReadonlyArray<BatchSendResult>>
	readonly handleCallback: (
		handler: (payload: string, metadata: MessageMetadata) => Promise<void>,
		options: {
			readonly visibilityTimeoutSeconds: number
			readonly retry: () => RetryAnswer
		}
	) => (request: Request) => Promise<Response>
}

/** The app's queue client. */
export class VercelQueue extends Context.Service<VercelQueue, Queue>()(
	"@bjornpagen/grizzle-run/den-queue/VercelQueue"
) {}

/** A wake's payload text, JSON in UTF-8: the transport `@vercel/queue`'s QueueClient is made with. */
export const text = {
	contentType: "application/json",
	serialize: (payload: string): Uint8Array => new TextEncoder().encode(payload),
	deserialize: (stream: ReadableStream<Uint8Array>): Promise<string> => new Response(stream).text()
} as const

/**
 * The message of a wake: its JSON, keyed by its flow and minute (the queue drops a second message of one key, so a wake
 * rung twice for a minute is sent once), delayed by `delaySeconds`; a delay past what retention allows is not sent (the
 * cron rings the flow before then).
 */
export const messageOf = (
	wake: den.Wake<string>,
	delaySeconds: number
): Effect.Effect<ReadonlyArray<BatchSendMessage>> => {
	if (!Number.isFinite(wake.minuteMillis)) {
		return Effect.die(`den wake minuteMillis is not finite: ${wake.minuteMillis}`)
	}
	const payload = writeJson(
		jsonObject([
			["flow", wake.flow],
			["minuteMillis", jsonNumber(String(wake.minuteMillis))]
		])
	)
	const idempotencyKey = `${wake.flow}:${wake.minuteMillis}`
	return Effect.succeed(
		delaySeconds > maxDelaySeconds
			? []
			: delaySeconds > 0
				? [{ payload, idempotencyKey, delaySeconds }]
				: [{ payload, idempotencyKey }]
	)
}

/** A send the queue did not take; logged, never failing the caller: the cron rings the flow at its next tick. */
class SendFailed extends Data.TaggedError("SendFailed")<{ readonly cause: unknown }> {}

/**
 * Rings `wakes` on the queue, each after its delay, in batches of at most `batchMessages`. A wake the queue does not
 * take is logged and dropped: the cron's next tick rings its flow.
 */
export const ring = (
	wakes: ReadonlyArray<{ readonly wake: den.Wake<string>; readonly delaySeconds: number }>
): Effect.Effect<void, never, VercelQueue> =>
	Effect.gen(function* () {
		const queue = yield* VercelQueue
		const made = yield* Effect.forEach(wakes, (w) => messageOf(w.wake, w.delaySeconds))
		const messages = Arr.flatten(made)
		yield* Effect.forEach(
			Arr.chunksOf(messages, batchMessages),
			(batch) =>
				Effect.tryPromise({
					try: () => queue.sendBatch(TOPIC, batch),
					catch: (cause) => new SendFailed({ cause })
				}).pipe(
					Effect.flatMap((results) =>
						Effect.forEach(
							Arr.zip(batch, results),
							([message, result]) =>
								result.status === "failed"
									? Effect.logWarning("den wake not sent; the cron rings its flow", {
											key: message.idempotencyKey,
											status: result.statusCode,
											error: result.error
										})
									: Effect.void,
							{ discard: true }
						)
					),
					Effect.catchTag("SendFailed", (failed) =>
						Effect.logWarning("den wakes not known to be sent; the cron rings their flows", {
							keys: Arr.map(batch, (m) => m.idempotencyKey),
							cause: String(failed.cause)
						})
					)
				),
			{ discard: true }
		)
	})

/** Reads a delivered wake's JSON text: an object with a string `flow` and a finite numeric `minuteMillis`. */
const readWake = (
	payload: string
): Result.Result<{ readonly flow: string; readonly minuteMillis: number }, string> => {
	const read = readJson(payload)
	if (read.tag === "Refused") {
		return Result.fail(read.fault.fault)
	}
	if (!isObject(read.value)) {
		return Result.fail("a wake is a JSON object")
	}
	const flow = read.value.members.get("flow")
	if (typeof flow !== "string") {
		return Result.fail("a wake's flow is a string")
	}
	const minute = read.value.members.get("minuteMillis")
	if (minute === undefined || !isNumber(minute)) {
		return Result.fail("a wake's minuteMillis is a number")
	}
	const minuteMillis = Number(minute.text)
	if (!Number.isFinite(minuteMillis)) {
		return Result.fail("a wake's minuteMillis is finite")
	}
	return Result.succeed({ flow, minuteMillis })
}

/**
 * The consumer route: each delivery decoded as a wake and served by its own flow's serve (`serves`, one a flow of the
 * app, so a wake is served by its flow alone); a wake of no flow of the app, a payload that is no wake, and a failed or
 * dying serve are logged. Every delivery is acknowledged, whatever came of it: a wake is a hint, and the cron's next
 * tick rings every flow again. The app owns the runtime and disposes it when both routes drain.
 * Each delivery starts a new fiber with only the app's services, even if a request built the route.
 */
export const consumer = <F extends string, A, E, R, ER>(
	serves: den.Serves<F, A, E, R>,
	runtime: ManagedRuntime.ManagedRuntime<R | VercelQueue, ER>
): Effect.Effect<(request: Request) => Promise<Response>, ER> =>
	Effect.gen(function* () {
		const app = yield* runtime.contextEffect
		const queue = Context.get(app, VercelQueue)
		const isFlow = (flow: string): flow is F => Arr.some(Rec.keys(serves), (k) => k === flow)
		const served = (wake: { readonly flow: string; readonly minuteMillis: number }) => {
			const flow = wake.flow
			return isFlow(flow)
				? serves[flow](wake.minuteMillis).pipe(
						Effect.matchEffect({
							onFailure: (error) =>
								Effect.logWarning("a den wake failed; acknowledged, the cron rings its flow", {
									wake,
									error: String(error)
								}),
							onSuccess: () => Effect.logDebug("den wake served", { wake })
						})
					)
				: Effect.logWarning("a den wake of no flow of this app, acknowledged", { wake })
		}
		const delivered = (payload: string, metadata: MessageMetadata): Effect.Effect<void, never, R> =>
			Effect.fromResult(readWake(payload)).pipe(
				Effect.matchEffect({
					onFailure: (issue) =>
						Effect.logWarning("a delivery that is no den wake, acknowledged", {
							issue
						}),
					onSuccess: served
				}),
				Effect.catchCause((cause) =>
					Effect.logError("den died serving a wake; acknowledged, the cron rings its flow", cause)
				),
				Effect.annotateLogs({
					messageId: metadata.messageId,
					deliveryCount: metadata.deliveryCount
				})
			)
		return queue.handleCallback(
			(payload, metadata) => runtime.runPromise(delivered(payload, metadata)),
			{ visibilityTimeoutSeconds: functionLifetimeSeconds, retry: () => ({ acknowledge: true }) }
		)
	})

/** Constant-time equality over UTF-16 code units, matching JS string equality exactly. */
const sameSecret = (given: string, expected: string): boolean => {
	let diff = given.length ^ expected.length
	const length = Math.max(given.length, expected.length)
	for (let i = 0; i < length; i += 1) {
		const a = Option.getOrElse(Str.charCodeAt(i)(given), () => 0)
		const b = Option.getOrElse(Str.charCodeAt(i)(expected), () => 0)
		diff |= a ^ b
	}
	return diff === 0
}

/** Whether an incoming cron request's Authorization header carries the configured cron secret. */
const cronAuthorized = (authorization: string | null, secret: Redacted.Redacted): boolean => {
	const prefix = "Bearer "
	if (authorization === null || !Str.startsWith(prefix)(authorization)) {
		return false
	}
	return sameSecret(Str.slice(prefix.length)(authorization), Redacted.value(secret))
}

/**
 * The cron route: authorized by the cron secret, it serves every flow for the minute it runs, so every
 * schedule ticks and any work a lost wake left runs within a minute. Any other caller is refused 401.
 * Each tick runs in a new fiber of the app's runtime, independent of the request that built the route.
 */
export const cron = <F extends string, A, E, R, ER>(
	serves: den.Serves<F, A, E, R>,
	secret: Redacted.Redacted,
	minuteOf: Effect.Effect<number>,
	runtime: ManagedRuntime.ManagedRuntime<R, ER>
): Effect.Effect<(request: Request) => Promise<Response>, ER> =>
	Effect.gen(function* () {
		yield* runtime.contextEffect
		const ticked = Effect.flatMap(minuteOf, (minuteMillis) =>
			Effect.forEach(Rec.toEntries(serves), ([flow, serve]) =>
				Effect.exit(serve(minuteMillis)).pipe(
					Effect.tap((exit) =>
						Exit.isFailure(exit)
							? Effect.logError("den cron tick failed for flow", exit.cause).pipe(
									Effect.annotateLogs({ flow, minuteMillis })
								)
							: Effect.void
					)
				)
			)
		).pipe(
			Effect.map((exits) =>
				Arr.some(exits, Exit.isFailure)
					? new Response(null, { status: 500 })
					: new Response(null, { status: 200 })
			),
			Effect.catchCause((cause) =>
				Effect.as(
					Effect.logError("den cron tick failed", cause),
					new Response(null, { status: 500 })
				)
			)
		)
		return (request) =>
			cronAuthorized(request.headers.get("authorization"), secret)
				? runtime.runPromise(ticked)
				: Promise.resolve(new Response(null, { status: 401 }))
	})

/** The consumer's and the cron's files and the cron's path in the app (vercel.json's keys). */
export interface Routes {
	readonly consumer: string
	readonly cron: { readonly file: string; readonly path: `/${string}` }
}

/** vercel.json's den fragment: the consumer's trigger on den's topic, both functions' lifetime, the minute cron. */
export const fragment = (routes: Routes) => ({
	functions: {
		[routes.consumer]: {
			maxDuration: functionLifetimeSeconds,
			experimentalTriggers: [{ type: "queue/v2beta", topic: TOPIC, maxDeliveries }]
		},
		[routes.cron.file]: { maxDuration: functionLifetimeSeconds }
	},
	crons: [{ path: routes.cron.path, schedule: "* * * * *" }]
})
