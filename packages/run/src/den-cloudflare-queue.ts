/**
 * den's deployed wake path on Cloudflare Queues, onto `den.wake`: a wake is a hint that a flow may have work at a
 * minute, sent to one queue (`den-wakes`) and consumed by one Worker's `queue` handler that runs `den.wake` for it; a
 * minute Cron Trigger (`scheduled`) rings every declared flow onto the queue each minute (its schedules and any work a
 * lost wake left). Correctness never rests on a wake: what runs is what the database holds due, a duplicate wake drains
 * nothing more, and a wake delivered to a deployment of a superseded generation fails Stale before any statement (the
 * installation's generation fence), so a wake needs no deployment identity and no promotion.
 *
 * The queue binding, message batch, scheduled controller and execution context are structural interfaces matching
 * Cloudflare Workers' native runtime types, so this package carries zero Cloudflare SDK dependencies.
 */

import { Array as Arr, Context, Data, Effect, Layer, type ManagedRuntime } from "effect"
import {
	DenQueue,
	dedupeWakes,
	dispatchWake,
	encodeWake,
	type WakeRequest,
	wakeIdempotencyKey
} from "#run/den-wake.ts"
import * as den from "#run/den.ts"

/** The one queue den's wakes travel on: one producer binding, one push-based consumer Worker. */
export const QUEUE_NAME = "den-wakes"

/**
 * The longest wall-clock duration a Cloudflare Queues consumer Worker or Cron Trigger invocation lives: a wake's whole
 * drain fits one invocation.
 *
 * @limitKind published
 * @owner Cloudflare Queues, push-based consumer Worker wall-clock duration
 * @unit seconds
 * @scope one consumer Worker or Cron Trigger invocation, from its start until Cloudflare terminates it
 * @constraint hard quota
 * @source https://developers.cloudflare.com/queues/platform/limits/
 * @quote Consumer duration (wall clock time) | 15 minutes
 * @verified 2026-12-17
 */
export const consumerDurationSeconds = 900

/**
 * The maximum active CPU time per Worker invocation on the Workers Paid plan, configured via `limits.cpu_ms` in
 * Wrangler.
 *
 * @limitKind published
 * @owner Cloudflare Workers Paid plan, Queue consumer Worker CPU time
 * @unit milliseconds
 * @scope active CPU execution time of one Worker invocation, excluding I/O wait
 * @constraint hard quota
 * @source https://developers.cloudflare.com/workers/wrangler/configuration/#limits
 * @quote The CPU limit can be set to a maximum of 300,000 milliseconds (5 minutes).
 * @verified 2026-12-17
 */
export const workerCpuLimitMillis = 300_000

/**
 * The maximum number of messages accepted by one `Queue.sendBatch` call.
 *
 * @limitKind published
 * @owner Cloudflare Queues, Queue.sendBatch
 * @unit messages
 * @scope the messages of one sendBatch call
 * @constraint hard quota
 * @source https://developers.cloudflare.com/queues/platform/limits/
 * @quote Maximum messages per sendBatch call | 100 (or 256KB in total)
 * @verified 2026-12-17
 */
export const batchMessages = 100

/**
 * The maximum size of a single Cloudflare Queues message, where Cloudflare measures 1 KB as 1,000 bytes and counts
 * internal metadata against the message limit.
 *
 * @limitKind published
 * @owner Cloudflare Queues, message size
 * @unit bytes
 * @scope one message written to a queue, payload plus internal metadata
 * @constraint hard quota
 * @source https://developers.cloudflare.com/queues/platform/limits/
 * @quote Message size | 128 KB (1 KB is measured as 1000 bytes.)
 * @verified 2026-12-17
 */
export const maxMessageBytes = 128_000

/**
 * The maximum total byte size of one `Queue.sendBatch` call, where Cloudflare measures 1 KB as 1,000 bytes.
 *
 * @limitKind published
 * @owner Cloudflare Queues, Queue.sendBatch
 * @unit bytes
 * @scope the combined size of all messages in one sendBatch call
 * @constraint hard quota
 * @source https://developers.cloudflare.com/queues/platform/limits/
 * @quote Maximum messages per sendBatch call | 100 (or 256KB in total)
 * @verified 2026-12-17
 */
export const maxBatchBytes = 256_000

/**
 * Internal per-message metadata overhead Cloudflare Queues counts toward both per-message and per-batch byte limits.
 *
 * @limitKind published
 * @owner Cloudflare Queues, internal message envelope
 * @unit bytes
 * @scope internal metadata attached to one message in a queue
 * @constraint protocol constant
 * @source https://developers.cloudflare.com/queues/platform/limits/
 * @quote Messages can include up to ~100 bytes of internal metadata that counts towards total message limits.
 * @verified 2026-12-17
 */
export const messageMetadataBytes = 100

/**
 * The largest UTF-8 wake payload byte length that fits inside one Cloudflare Queues message after accounting for
 * Cloudflare's internal metadata allowance.
 *
 * @limitKind derived
 * @owner den's Cloudflare Queues producer (packages/run/src/den-cloudflare-queue.ts, `messageOf`)
 * @unit bytes
 * @scope UTF-8 byte length of one encoded wake message body
 * @derivation per-message hard quota less Cloudflare's documented internal metadata overhead
 * @from {@link maxMessageBytes}, {@link messageMetadataBytes}
 */
export const maxMessagePayloadBytes = maxMessageBytes - messageMetadataBytes

/**
 * The longest delivery delay Cloudflare Queues accepts when sending a message: a wake delayed further is dropped
 * because the minute Cron Trigger rings every flow before then.
 *
 * @limitKind published
 * @owner Cloudflare Queues, MessageSendRequest.delaySeconds
 * @unit seconds
 * @scope per-message delaySeconds on send or sendBatch
 * @constraint hard quota
 * @source https://developers.cloudflare.com/queues/configuration/javascript-apis/#messagesendrequest
 * @quote Must be an integer between 0 and 86400 (24 hours).
 * @verified 2026-12-17
 */
export const maxDelaySeconds = 86_400

/**
 * How long Cloudflare Queues retains a message by default on the Workers Paid plan before deleting it.
 *
 * @limitKind published
 * @owner Cloudflare Queues, message retention period
 * @unit seconds
 * @scope one message, from its send until the queue deletes it under the default configuration
 * @constraint configurable default
 * @source https://developers.cloudflare.com/queues/configuration/configure-queues/#queue-configuration
 * @quote Defaults to 345600 (4 days).
 * @verified 2026-12-17
 */
export const defaultRetentionSeconds = 345_600

/**
 * The longest message retention period configurable on a Cloudflare Queue on the Workers Paid plan.
 *
 * @limitKind published
 * @owner Cloudflare Queues, message retention period
 * @unit seconds
 * @scope one message, from its send until the queue deletes it at maximum configured retention
 * @constraint hard quota
 * @source https://developers.cloudflare.com/queues/configuration/configure-queues/#queue-configuration
 * @quote Must be between 60 and 1209600 (14 days)
 * @verified 2026-12-17
 */
export const maxRetentionSeconds = 1_209_600

/**
 * The maximum number of delivery retries configurable on a Cloudflare Queues consumer.
 *
 * @limitKind published
 * @owner Cloudflare Queues, consumer max_retries
 * @unit retries
 * @scope retries per message configured on one consumer
 * @constraint hard quota
 * @source https://developers.cloudflare.com/queues/platform/limits/
 * @quote Message retries | 100
 * @verified 2026-12-17
 */
export const maxRetries = 100

/**
 * The maximum number of messages Cloudflare Queues delivers in one push-based consumer batch (`max_batch_size`).
 *
 * @limitKind published
 * @owner Cloudflare Queues, consumer max_batch_size
 * @unit messages
 * @scope one batch delivered to a consumer Worker
 * @constraint hard quota
 * @source https://developers.cloudflare.com/queues/platform/limits/
 * @quote Maximum consumer batch size | 100 messages
 * @verified 2026-12-17
 */
export const maxConsumerBatchSize = 100

/**
 * The maximum wait time Cloudflare Queues accumulates a consumer batch before delivery (`max_batch_timeout`).
 *
 * @limitKind published
 * @owner Cloudflare Queues, consumer max_batch_timeout
 * @unit seconds
 * @scope batch accumulation window before invoking a consumer Worker
 * @constraint hard quota
 * @source https://developers.cloudflare.com/queues/platform/limits/
 * @quote Maximum Batch wait time | 60 seconds
 * @verified 2026-12-17
 */
export const maxBatchTimeoutSeconds = 60

/**
 * The maximum number of concurrent push-based consumer Worker invocations Cloudflare Queues autoscales to per queue.
 *
 * @limitKind published
 * @owner Cloudflare Queues, concurrent consumer invocations
 * @unit invocations
 * @scope concurrent push-based consumer Worker invocations for one queue
 * @constraint hard quota
 * @source https://developers.cloudflare.com/queues/platform/limits/
 * @quote Concurrent consumer invocations | 250
 * @verified 2026-12-17
 */
export const maxConcurrentConsumers = 250

/**
 * One wake message as Cloudflare Queues' `Queue.sendBatch` takes it: canonical JSON text with `contentType: "text"`
 * (previewable in the Cloudflare dashboard and delivered to consumers as a string), sent immediately or after an
 * integer `delaySeconds` in `[1, maxDelaySeconds]`.
 */
export type CloudflareBatchSendRequest =
	| { readonly body: string; readonly contentType: "text" }
	| { readonly body: string; readonly contentType: "text"; readonly delaySeconds: number }

/**
 * The producer queue binding as Cloudflare Workers provides it on `env`: any Cloudflare `Queue` binding satisfies this
 * structural interface (`sendBatch` returning `Promise<void>` or `Promise<QueueSendResult>`).
 */
export interface CloudflareQueueBinding {
	readonly sendBatch: (messages: ReadonlyArray<CloudflareBatchSendRequest>) => Promise<unknown>
}

/** One message delivered to a Cloudflare Queues consumer Worker (`Message<unknown>`). */
export interface CloudflareMessage {
	readonly id: string
	readonly body: unknown
	readonly attempts: number
	readonly timestamp: Date
	readonly ack: () => void
	readonly retry: () => void
}

/** A batch of messages delivered to a Cloudflare Queues consumer Worker's `queue` handler (`MessageBatch<unknown>`). */
export interface CloudflareMessageBatch {
	readonly queue: string
	readonly messages: ReadonlyArray<CloudflareMessage>
	readonly ackAll: () => void
	readonly retryAll: () => void
}

/** The controller passed to a Cloudflare Worker's `scheduled` handler (`ScheduledController`). */
export interface CloudflareScheduledController {
	readonly scheduledTime: number
	readonly cron: string
}

/** The execution context passed to a Cloudflare Worker's handlers (`ExecutionContext`). */
export interface CloudflareExecutionContext {
	readonly waitUntil: (promise: Promise<unknown>) => void
}

/** The deployment's Cloudflare Queue producer binding. */
export class CloudflareQueue extends Context.Service<CloudflareQueue, CloudflareQueueBinding>()(
	"@bjornpagen/grizzle-run/den-cloudflare-queue/CloudflareQueue"
) {}

const encoder = new TextEncoder()

/** The UTF-8 wire byte size of a text payload plus Cloudflare Queues' internal metadata allowance. */
const wireBytesOf = (payload: string): number =>
	encoder.encode(payload).byteLength + messageMetadataBytes

/**
 * Encodes `wake` for Cloudflare Queues `sendBatch`: canonical JSON text with `contentType: "text"` and an integer
 * `delaySeconds` when delayed. Dies if `minuteMillis` or `delaySeconds` is not finite, or if the encoded message
 * exceeds `maxMessageBytes` (including Cloudflare's internal metadata allowance). A delay past `maxDelaySeconds`
 * returns an empty array: the minute Cron Trigger rings every flow before then.
 */
export const messageOf = (
	wake: den.Wake<string>,
	delaySeconds: number
): Effect.Effect<ReadonlyArray<CloudflareBatchSendRequest>> => {
	if (!Number.isFinite(delaySeconds)) {
		return Effect.die(`den wake delaySeconds is not finite: ${delaySeconds}`)
	}
	const normalizedDelay = delaySeconds <= 0 ? 0 : Math.ceil(delaySeconds)
	return Effect.flatMap(encodeWake(wake), ({ payload }) => {
		const totalBytes = wireBytesOf(payload)
		if (totalBytes > maxMessageBytes) {
			return Effect.die(
				`den wake message exceeds Cloudflare Queues' ${maxMessageBytes} byte limit (${totalBytes} bytes)`
			)
		}
		return Effect.succeed(
			normalizedDelay > maxDelaySeconds
				? []
				: normalizedDelay > 0
					? [{ body: payload, contentType: "text", delaySeconds: normalizedDelay }]
					: [{ body: payload, contentType: "text" }]
		)
	})
}

/** One encoded wake message prepared for batching, with its measured wire byte size and identity key. */
interface PreparedMessage {
	readonly request: CloudflareBatchSendRequest
	readonly bytes: number
	readonly key: string
}

/**
 * Partitions prepared messages into non-empty `sendBatch` chunks respecting both Cloudflare Queues' per-batch message
 * count limit (`batchMessages`) and its total batch byte limit (`maxBatchBytes`).
 */
const chunkBatch = (
	messages: ReadonlyArray<PreparedMessage>
): ReadonlyArray<ReadonlyArray<PreparedMessage>> => {
	const chunks: Array<Array<PreparedMessage>> = []
	let current: Array<PreparedMessage> = []
	let currentBytes = 0
	for (const message of messages) {
		if (
			current.length > 0 &&
			(current.length >= batchMessages || currentBytes + message.bytes > maxBatchBytes)
		) {
			chunks.push(current)
			current = []
			currentBytes = 0
		}
		current.push(message)
		currentBytes += message.bytes
	}
	if (current.length > 0) {
		chunks.push(current)
	}
	return chunks
}

/** A `sendBatch` call Cloudflare Queues rejected; logged, never failing the caller: the minute cron rings the flow. */
class SendFailed extends Data.TaggedError("SendFailed")<{ readonly cause: unknown }> {}

/**
 * Deduplicates `wakes` by `(flow, minuteMillis)` (keeping the earliest non-negative delay per key, since Cloudflare
 * Queues carries no native idempotency key), drops delays past `maxDelaySeconds`, and publishes the remaining messages
 * via `sendBatch` in chunks respecting both `batchMessages` and `maxBatchBytes`. A rejected `sendBatch` is logged and
 * never fails the caller: a wake is a hint, and the minute Cron Trigger rings every flow again.
 */
export const ring = (
	wakes: ReadonlyArray<WakeRequest>
): Effect.Effect<void, never, CloudflareQueue> =>
	Effect.gen(function* () {
		const queue = yield* CloudflareQueue
		const deduped = yield* dedupeWakes(wakes)
		const prepared = yield* Effect.forEach(deduped, (item) =>
			Effect.map(messageOf(item.wake, item.delaySeconds), (messages) =>
				Arr.map(messages, (request): PreparedMessage => ({
					request,
					bytes: wireBytesOf(request.body),
					key: wakeIdempotencyKey(item.wake)
				}))
			)
		)
		const chunks = chunkBatch(Arr.flatten(prepared))
		yield* Effect.forEach(
			chunks,
			(batch) =>
				Effect.tryPromise({
					try: () => queue.sendBatch(Arr.map(batch, (item) => item.request)),
					catch: (cause) => new SendFailed({ cause })
				}).pipe(
					Effect.asVoid,
					Effect.catchTag("SendFailed", (failed) =>
						Effect.logWarning(
							"den wakes not known to be sent to Cloudflare Queue; the cron rings their flows",
							{
								keys: Arr.map(batch, (item) => item.key),
								cause: String(failed.cause)
							}
						)
					)
				),
			{ discard: true }
		)
	})

/** Provides the unified `DenQueue` service over the deployment's `CloudflareQueue`. */
export const denQueueLayer: Layer.Layer<DenQueue, never, CloudflareQueue> = CloudflareQueue.pipe(
	Effect.map((queue) => ({
		ring: (wakes: ReadonlyArray<WakeRequest>) =>
			Effect.provideService(ring(wakes), CloudflareQueue, queue)
	})),
	(built) => Layer.effect(DenQueue, built)
)

/** Provides both `CloudflareQueue` and the unified `DenQueue` service from a Worker's queue binding. */
export const layer = (queue: CloudflareQueueBinding): Layer.Layer<CloudflareQueue | DenQueue> =>
	Layer.merge(
		Layer.succeed(CloudflareQueue, queue),
		Layer.succeed(DenQueue, {
			ring: (wakes) => Effect.provideService(ring(wakes), CloudflareQueue, queue)
		})
	)

/**
 * Serves every message in `batch` through its own flow's serve in `serves`, acknowledging each message once via
 * `ackMessage` immediately after it finishes so Cloudflare Queues never redelivers already-processed messages even if a
 * later message hits a Worker limit.
 */
const serveMessages = <F extends string, A, E, R>(
	serves: den.Serves<F, A, E, R>,
	batch: CloudflareMessageBatch,
	ackMessage: (message: CloudflareMessage) => void
): Effect.Effect<void, never, R> =>
	Effect.forEach(
		batch.messages,
		(message) =>
			dispatchWake(serves, message.body, {
				messageId: message.id,
				deliveryCount: message.attempts
			}).pipe(
				Effect.annotateLogs({ queue: batch.queue }),
				Effect.ensuring(Effect.sync(() => ackMessage(message)))
			),
		{ discard: true }
	)

/**
 * A Cloudflare Queues consumer bound to a long-lived `ManagedRuntime`: each message in the batch is decoded and served
 * by its own flow's serve in `serves` alone, then explicitly acknowledged via `message.ack()`, whatever came of it.
 * Each batch runs in a fiber with only the runtime's services, independent of the caller that built the consumer.
 */
export const consumer = <F extends string, A, E, R, ER>(
	serves: den.Serves<F, A, E, R>,
	runtime: ManagedRuntime.ManagedRuntime<R, ER>
): Effect.Effect<(batch: CloudflareMessageBatch) => Promise<void>, ER> =>
	Effect.gen(function* () {
		yield* runtime.contextEffect
		return (batch) =>
			runtime.runPromise(
				serveMessages(serves, batch, (message) => {
					message.ack()
				})
			)
	})

/**
 * Builds a Cloudflare Worker's native `queue(batch, env, ctx)` handler. On each invocation, constructs the
 * per-invocation layer from `(env, ctx)` (for example `CloudflareDb.flowLayer` over Hyperdrive plus
 * `denCloudflareQueue.layer`), serves every message in `batch` through its own flow's serve in `serves`, explicitly
 * acknowledges every message exactly once via `message.ack()`, and closes the invocation's scope before resolving so no
 * connection or I/O object outlives the invocation. If `layerOf` or layer construction fails or dies, logs the cause
 * and acknowledges every unacknowledged message in the batch without rejecting.
 */
export const workerConsumer =
	<F extends string, A, E, R, Env, LE>(
		serves: den.Serves<F, A, E, R>,
		layerOf: (env: Env, ctx: CloudflareExecutionContext) => Layer.Layer<R, LE>
	): ((
		batch: CloudflareMessageBatch,
		env: Env,
		ctx: CloudflareExecutionContext
	) => Promise<void>) =>
	(batch, env, ctx) => {
		const acked = new Set<CloudflareMessage>()
		const ackOnce = (message: CloudflareMessage): void => {
			if (!acked.has(message)) {
				acked.add(message)
				message.ack()
			}
		}
		const run = Effect.sync(() => layerOf(env, ctx)).pipe(
			Effect.flatMap(Layer.build),
			Effect.flatMap((services) =>
				Effect.provideContext(serveMessages(serves, batch, ackOnce), services)
			),
			Effect.scoped,
			Effect.catchCause((cause) =>
				Effect.logError(
					"den failed serving a Cloudflare Queue batch; acknowledging messages, the cron rings their flows",
					cause
				).pipe(
					Effect.annotateLogs({ queue: batch.queue, messageCount: batch.messages.length }),
					Effect.andThen(
						Effect.sync(() => {
							for (const message of batch.messages) {
								ackOnce(message)
							}
						})
					)
				)
			)
		)
		return Effect.runPromise(run)
	}

/**
 * Rings every flow in `flows` for the UTC minute of `controller.scheduledTime` (floored via `den.minuteOf`) onto
 * `CloudflareQueue` with zero delay. Duplicate flow names are deduplicated automatically by `ring`, and a failed
 * `sendBatch` is logged without failing: the next minute's Cron Trigger rings every flow again.
 */
export const ringScheduled = (
	flows: ReadonlyArray<string>,
	controller: CloudflareScheduledController
): Effect.Effect<void, never, CloudflareQueue> => {
	const minuteMillis = den.minuteOf(controller.scheduledTime)
	return ring(
		Arr.map(flows, (flow): WakeRequest => ({
			wake: { flow, minuteMillis },
			delaySeconds: 0
		}))
	).pipe(
		Effect.annotateLogs({
			cron: controller.cron,
			scheduledTime: controller.scheduledTime,
			minuteMillis
		})
	)
}

/**
 * A Cloudflare Cron Trigger handler bound to a `ManagedRuntime` holding `CloudflareQueue`: each tick rings every flow
 * in `flows` at `den.minuteOf(controller.scheduledTime)` onto the queue.
 */
export const scheduled = <ER>(
	flows: ReadonlyArray<string>,
	runtime: ManagedRuntime.ManagedRuntime<CloudflareQueue, ER>
): Effect.Effect<(controller: CloudflareScheduledController) => Promise<void>, ER> =>
	Effect.gen(function* () {
		yield* runtime.contextEffect
		return (controller) => runtime.runPromise(ringScheduled(flows, controller))
	})

/**
 * Builds a Cloudflare Worker's native `scheduled(controller, env, ctx)` handler: on each Cron Trigger tick, reads the
 * queue binding from `env` via `queueOf(env)` and rings every flow in `flows` at
 * `den.minuteOf(controller.scheduledTime)` onto the queue.
 */
export const workerScheduled =
	<Env>(
		flows: ReadonlyArray<string>,
		queueOf: (env: Env) => CloudflareQueueBinding
	): ((
		controller: CloudflareScheduledController,
		env: Env,
		ctx: CloudflareExecutionContext
	) => Promise<void>) =>
	(controller, env, _ctx) =>
		Effect.runPromise(
			ringScheduled(flows, controller).pipe(
				Effect.provideServiceEffect(
					CloudflareQueue,
					Effect.sync(() => queueOf(env))
				),
				Effect.catchCause((cause) =>
					Effect.logError(
						"den failed ringing Cloudflare Queue on scheduled tick; the next minute retries",
						cause
					).pipe(
						Effect.annotateLogs({
							cron: controller.cron,
							scheduledTime: controller.scheduledTime
						})
					)
				)
			)
		)

/** What a Worker's Wrangler configuration names for den: its producer binding name and queue name. */
export interface WranglerBinding {
	readonly binding: string
	readonly queue: string
}

/**
 * wrangler.jsonc's den fragment: the queue producer binding, the immediate single-wake consumer with zero queue retries
 * (each flow gets its own 15-minute invocation, autoscaled in parallel, and den's minute cron recovers any lost wake),
 * the minute Cron Trigger, and the Workers Paid maximum CPU limit.
 */
export const wranglerFragment = (config: WranglerBinding) => ({
	queues: {
		producers: [{ binding: config.binding, queue: config.queue }],
		consumers: [
			{
				queue: config.queue,
				max_batch_size: 1,
				max_batch_timeout: 0,
				max_retries: 0
			}
		]
	},
	triggers: {
		crons: ["* * * * *"]
	},
	limits: {
		cpu_ms: workerCpuLimitMillis
	}
})
