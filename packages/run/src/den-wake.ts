/**
 * den's queue-agnostic wake core: the canonical JSON wire format, `(flow, minuteMillis)` identity key and
 * deduplication, consumer dispatch onto `den.Serves`, and the unified `DenQueue` service that lets callers ring wakes
 * independently of whether the deployment delivers them through Vercel Queues (`den-queue.ts`), Cloudflare Queues
 * (`den-cloudflare-queue.ts`), or in-process (`den.inProcess`).
 *
 * Who rings: the runtime, when a write or load whose program `wakes` a flow commits (`ringOf`, run.ts), so a flow runs
 * when its work arrives; and the host's cron, each minute, for every flow (the census: schedules, work due by time, and
 * any wake a queue lost). An application rings nothing by hand.
 */

import {
	isNumber,
	isObject,
	jsonNumber,
	jsonObject,
	readJson,
	writeJson
} from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Context, Effect, Layer, Option, Record as Rec, Result } from "effect"
import type * as den from "#run/den.ts"

/** A wake to send onto a queue, delivered after `delaySeconds` (zero or negative delivers at once). */
export interface WakeRequest {
	readonly wake: den.Wake<string>
	readonly delaySeconds: number
}

/** A wake encoded into its canonical wire JSON text and its `(flow, minuteMillis)` identity key. */
export interface EncodedWake {
	readonly payload: string
	readonly idempotencyKey: string
}

/** A delivered wake's transport metadata, attached to consumer logs. */
export interface DeliveryMetadata {
	readonly messageId: string
	readonly deliveryCount: number
}

/** A queue transport onto which den wakes are rung; a wake is a hint, so ringing never fails its caller. */
export interface WakeQueue {
	readonly ring: (wakes: ReadonlyArray<WakeRequest>) => Effect.Effect<void>
}

/**
 * The deployment's queue transport for ringing den wakes, independent of the queue provider. Provided by
 * `denQueue.layer` on Vercel Queues, `denCloudflareQueue.layer` on Cloudflare Queues, or `denWake.inProcessLayer` in
 * tests and scripts.
 */
export class DenQueue extends Context.Service<DenQueue, WakeQueue>()(
	"@bjornpagen/grizzle-run/den-wake/DenQueue"
) {}

/** Rings `wakes` on the deployment's `DenQueue` service. */
export const ring = (wakes: ReadonlyArray<WakeRequest>): Effect.Effect<void, never, DenQueue> =>
	Effect.flatMap(DenQueue, (queue) => queue.ring(wakes))

/**
 * Whether a write or load requires `DenQueue` in its Effect context: none when its compiler-derived `wakes` tuple is
 * statically empty (`readonly []`), `DenQueue` otherwise (any non-empty tuple or widened `ReadonlyArray<string>`).
 */
export type WakeService<W extends ReadonlyArray<string>> = [W] extends [readonly []]
	? never
	: DenQueue

/**
 * A non-empty `wakes` tuple cannot inhabit `readonly []`, so `WakeService<W>` is `DenQueue` whenever `flows` holds at
 * least one flow; TypeScript does not narrow a type parameter `W` from a runtime length check on `flows`.
 */
const provedWakeService: <W extends ReadonlyArray<string>, A>(
	effect: Effect.Effect<A, never, DenQueue>
) => asserts effect is Effect.Effect<A, never, WakeService<W>> = () => undefined

/**
 * The ring of a committed write's flows (its program's `wakes`, compiler-derived), for the runtime to run after the
 * commit: each flow rung once, at the UTC minute of the ring by the caller's clock, on the `DenQueue` required in the
 * caller's context; both are taken here, so the ring runs wherever the host runs background work. None where the
 * program wakes no flow (`readonly []`: requires no `DenQueue`). Where `flows` is non-empty, `DenQueue` is required by
 * type (`WakeService<W>`) and obtained directly from the Effect context, never silently skipped.
 */
export const ringOf = <W extends ReadonlyArray<string>>(
	flows: W
): Effect.Effect<Option.Option<Effect.Effect<void>>, never, WakeService<W>> => {
	if (!Arr.isReadonlyArrayNonEmpty(flows)) {
		return Effect.succeedNone
	}
	const rung: Effect.Effect<Option.Option<Effect.Effect<void>>, never, DenQueue> = Effect.clockWith(
		(clock) =>
			DenQueue.pipe(
				Effect.map((queue) =>
					Option.some(
						clock.currentTimeMillis.pipe(
							Effect.flatMap((now) =>
								queue.ring(
									Arr.map(flows, (flow) => ({
										wake: { flow, minuteMillis: now - (now % 60_000) },
										delaySeconds: 0
									}))
								)
							)
						)
					)
				)
			)
	)
	provedWakeService<W, Option.Option<Effect.Effect<void>>>(rung)
	return rung
}

/** Normalizes negative zero to positive zero so canonical keys and JSON text stay deterministic. */
const canonicalMillis = (minuteMillis: number): number => (minuteMillis === 0 ? 0 : minuteMillis)

/** The canonical `(flow, minuteMillis)` key identifying one flow's wake for a UTC minute. */
export const wakeIdempotencyKey = (wake: den.Wake<string>): string =>
	`${wake.flow}:${canonicalMillis(wake.minuteMillis)}`

/**
 * Encodes `wake` into its canonical wire JSON (`{"flow":...,"minuteMillis":...}`) and idempotency key; dies if
 * `minuteMillis` is not finite.
 */
export const encodeWake = (wake: den.Wake<string>): Effect.Effect<EncodedWake> => {
	if (!Number.isFinite(wake.minuteMillis)) {
		return Effect.die(`den wake minuteMillis is not finite: ${wake.minuteMillis}`)
	}
	const minuteMillis = canonicalMillis(wake.minuteMillis)
	const payload = writeJson(
		jsonObject([
			["flow", wake.flow],
			["minuteMillis", jsonNumber(String(minuteMillis))]
		])
	)
	return Effect.succeed({
		payload,
		idempotencyKey: wakeIdempotencyKey({ flow: wake.flow, minuteMillis })
	})
}

/** Reads a delivered wake's JSON text: an object with a string `flow` and a finite numeric `minuteMillis`. */
export const decodeWake = (payload: string): Result.Result<den.Wake<string>, string> => {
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
	return Result.succeed({ flow, minuteMillis: canonicalMillis(minuteMillis) })
}

/**
 * Deduplicates `wakes` by `(flow, minuteMillis)` in first-seen key order, keeping the earliest non-negative integer
 * delay (ceiling of positive fractional seconds, zero for non-positive delays) for each key. Dies if any wake's
 * `minuteMillis` or `delaySeconds` is not finite.
 */
export const dedupeWakes = (
	wakes: ReadonlyArray<WakeRequest>
): Effect.Effect<ReadonlyArray<WakeRequest>> => {
	const byKey = new Map<string, WakeRequest>()
	for (const item of wakes) {
		if (!Number.isFinite(item.wake.minuteMillis)) {
			return Effect.die(`den wake minuteMillis is not finite: ${item.wake.minuteMillis}`)
		}
		if (!Number.isFinite(item.delaySeconds)) {
			return Effect.die(`den wake delaySeconds is not finite: ${item.delaySeconds}`)
		}
		const minuteMillis = canonicalMillis(item.wake.minuteMillis)
		const delaySeconds = item.delaySeconds <= 0 ? 0 : Math.ceil(item.delaySeconds)
		const wake: den.Wake<string> = { flow: item.wake.flow, minuteMillis }
		const key = wakeIdempotencyKey(wake)
		const existing = byKey.get(key)
		if (existing === undefined || delaySeconds < existing.delaySeconds) {
			byKey.set(key, { wake, delaySeconds })
		}
	}
	return Effect.succeed(Arr.fromIterable(byKey.values()))
}

/**
 * Decodes a delivered payload and serves it through its own flow's serve in `serves` alone: a wake of no flow in
 * `serves`, a payload that is no wake (non-string, invalid JSON, or wrong shape), and a failing or dying serve are
 * logged and absorbed so the caller can always acknowledge the delivery.
 */
export const dispatchWake = <F extends string, A, E, R>(
	serves: den.Serves<F, A, E, R>,
	payload: unknown,
	metadata: DeliveryMetadata
): Effect.Effect<void, never, R> => {
	const isFlow = (flow: string): flow is F => Arr.some(Rec.keys(serves), (k) => k === flow)
	const decoded =
		typeof payload === "string" ? decodeWake(payload) : Result.fail("a wake payload is text")
	const served = (wake: den.Wake<string>): Effect.Effect<void, never, R> => {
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
	return Effect.fromResult(decoded).pipe(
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
}

/**
 * A `DenQueue` layer backed by an in-process wake handle (`den.inProcess`): wakes rung for flows in `serves` are
 * deduplicated by `(flow, minuteMillis)` and enqueued onto `handle` (wakes of unknown flows are logged and dropped), so
 * callers depending on `DenQueue` run identically in tests and scripts without a cloud queue.
 */
export const inProcessLayer = <F extends string, A, E, R>(
	serves: den.Serves<F, A, E, R>,
	handle: { readonly ring: (wake: den.Wake<F>) => Effect.Effect<void> }
): Layer.Layer<DenQueue> => {
	const isFlow = (flow: string): flow is F => Arr.some(Rec.keys(serves), (k) => k === flow)
	return Layer.succeed(DenQueue, {
		ring: (wakes) =>
			Effect.flatMap(dedupeWakes(wakes), (deduped) =>
				Effect.forEach(
					deduped,
					({ wake }) => {
						const flow = wake.flow
						return isFlow(flow)
							? handle.ring({ flow, minuteMillis: wake.minuteMillis })
							: Effect.logWarning("a den wake of no flow of this app, dropped in-process", { wake })
					},
					{ discard: true }
				)
			)
	})
}
