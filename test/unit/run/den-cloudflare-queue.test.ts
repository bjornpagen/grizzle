/**
 * den's deployed wake path on Cloudflare Queues (packages/run den-cloudflare-queue.ts and shared den-wake.ts):
 * canonical wake encoding and minute-keyed deduplication, producer batching within Cloudflare's message count and
 * 256 KB byte limits, consumer flow routing and explicit per-message acknowledgement, per-invocation Cloudflare Worker
 * scope disposal and `CloudflareDb.flowLayer` integration, minute Cron Trigger scheduling, Wrangler configuration
 * fragment, and unified `DenQueue` interchangeability across Vercel Queues, Cloudflare Queues, and in-process.
 *
 * Oracle: the specification, over in-memory Cloudflare Queue and Vercel Queue bindings.
 */

import { denCloudflareQueue, type WakeRequest } from "@bjornpagen/grizzle-run"
import { type Reached } from "@bjornpagen/testing/features"
import { array, boolean, element, finite, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	backendCases,
	cloudflareDbFlowLayerWorksWithDenWorkerConsumer,
	consumerAcknowledgesAndRoutes,
	consumerIsolationAndWorkerScope,
	consumerModes,
	deliveryCases,
	flowLayerCases,
	ringSends,
	scheduledCases,
	scheduledRingsEveryFlow,
	sendCases,
	unifiedDenQueueAcrossBackends,
	wakeCodecAndDedupe,
	workerFailureModes,
	wranglerCases,
	wranglerFragmentMatchesSpec
} from "#test/unit/run/den-cloudflare-queue.fixtures.ts"

const flowNames = ["F", "G", "H"] as const
const delayCandidates = [
	-10,
	0,
	0.25,
	1,
	5,
	12.5,
	30,
	denCloudflareQueue.maxDelaySeconds,
	denCloudflareQueue.maxDelaySeconds + 1
] as const

const wakeRequestGen: Gen<WakeRequest> = (source) => ({
	wake: {
		flow: source.draw(element(flowNames)),
		minuteMillis: source.draw(int(0, 5)) * 60_000
	},
	delaySeconds: source.draw(element(delayCandidates))
})

type WakeFeature =
	| "empty batch"
	| "duplicate key"
	| "negative delay"
	| "fractional delay"
	| "over-max delay"
	| "exact max delay"

/** Canonical wake wire codec round-trips identically across providers and dedupe keeps earliest delay. */
export const wakeCodecAndDeduplicationPreserveCanonicalOrderAndEarliestDelay = property.explore(
	array(wakeRequestGen, { min: 0, max: 12 }),
	{
		needs: {},
		situations: [
			"empty batch",
			"duplicate key",
			"negative delay",
			"fractional delay",
			"over-max delay",
			"exact max delay"
		] satisfies ReadonlyArray<Reached<WakeFeature>>,
		check: (_, c: Case<WakeFeature>) => (wakes) =>
			Effect.suspend(() => {
				if (wakes.length === 0) {
					c.note("empty batch")
				}
				const keys = Arr.map(wakes, (w) => `${w.wake.flow}:${w.wake.minuteMillis}`)
				if (Arr.dedupe(keys).length < keys.length) {
					c.note("duplicate key")
				}
				if (Arr.some(wakes, (w) => w.delaySeconds < 0)) {
					c.note("negative delay")
				}
				if (Arr.some(wakes, (w) => w.delaySeconds > 0 && !Number.isInteger(w.delaySeconds))) {
					c.note("fractional delay")
				}
				if (Arr.some(wakes, (w) => w.delaySeconds > denCloudflareQueue.maxDelaySeconds)) {
					c.note("over-max delay")
				}
				if (Arr.some(wakes, (w) => w.delaySeconds === denCloudflareQueue.maxDelaySeconds)) {
					c.note("exact max delay")
				}
				return wakeCodecAndDedupe(wakes)
			}),
		oracle: {
			kind: "specification",
			name: "canonical wake JSON codec and first-seen earliest-delay deduplication"
		},
		kept: [],
		kills: [
			{
				file: "packages/run/src/den-wake.ts",
				original: "if (existing === undefined || delaySeconds < existing.delaySeconds) {",
				replacement: "if (existing === undefined || delaySeconds > existing.delaySeconds) {",
				why: "Keeping the latest delay instead of the earliest delays a wake that was already rung sooner."
			},
			{
				file: "packages/run/src/den-wake.ts",
				original: "const delaySeconds = item.delaySeconds <= 0 ? 0 : Math.ceil(item.delaySeconds)",
				replacement:
					"const delaySeconds = item.delaySeconds <= 0 ? 0 : Math.floor(item.delaySeconds)",
				why: "Flooring a positive fractional delay can fire a wake before the task is due in PostgreSQL."
			}
		]
	}
)

/** Ringing deduplicates by (flow, minuteMillis), respects count and byte quotas, drops over-max delays, and never fails. */
export const ringingDeduplicatesChunksWithinCountAndByteQuotasAndNeverFails = property.exhaust(
	finite((source) => source.draw(element(sendCases))),
	{
		needs: {},
		situations: [],
		check: () => ringSends,
		oracle: {
			kind: "specification",
			name: "Cloudflare Queues sendBatch count (100), batch byte (256 KB), message byte (128 KB), and delay (86,400 s) limits"
		},
		box: "all sent, first batch rejected, byte-bounded chunks, empty wakes, oversized message, non-finite inputs",
		kept: [],
		kills: [
			{
				file: "packages/run/src/den-cloudflare-queue.ts",
				original: "const deduped = yield* dedupeWakes(wakes)",
				replacement: "const deduped = wakes",
				why: "Without client-side deduplication, Cloudflare Queues delivers duplicate wakes for the same (flow, minuteMillis)."
			},
			{
				file: "packages/run/src/den-cloudflare-queue.ts",
				original: "normalizedDelay > maxDelaySeconds",
				replacement: "false",
				why: "Sending a delay past 86,400 seconds causes Cloudflare Queues sendBatch to reject the batch."
			},
			{
				file: "packages/run/src/den-cloudflare-queue.ts",
				original:
					"(current.length >= batchMessages || currentBytes + message.bytes > maxBatchBytes)",
				replacement: "(current.length >= batchMessages)",
				why: "Ignoring the 256 KB batch byte ceiling exceeds Cloudflare Queues sendBatch size quota."
			},
			{
				file: "packages/run/src/den-cloudflare-queue.ts",
				original: "if (totalBytes > maxMessageBytes) {",
				replacement: "if (false) {",
				why: "Letting an oversized message pass messageOf causes every sendBatch carrying it to fail."
			}
		]
	}
)

/** Every Cloudflare delivery is explicitly acknowledged once and routed strictly to its own flow. */
export const everyCloudflareDeliveryIsAcknowledgedAndRoutedStrictlyToItsFlow = property.exhaust(
	finite((source) => ({
		mode: source.draw(element(consumerModes)),
		scenario: source.draw(element(deliveryCases))
	})),
	{
		needs: {},
		situations: [],
		check: () => consumerAcknowledgesAndRoutes,
		oracle: {
			kind: "specification",
			name: "a wake is a hint: explicitly acknowledged once via msg.ack(), routed solely to its own flow, failures isolated per message"
		},
		box: "runtime consumer and workerConsumer across each flow, unknown flow, malformed JSON, non-text body, duplicate key, Stale failure, defect, and multi-message failure isolation",
		kept: [],
		kills: [
			{
				file: "packages/run/src/den-cloudflare-queue.ts",
				original: "Effect.ensuring(Effect.sync(() => ackMessage(message)))",
				replacement: "Effect.tap(() => Effect.void)",
				why: "Skipping explicit msg.ack() leaves already-processed messages unacknowledged if a later failure or limit hits."
			},
			{
				file: "packages/run/src/den-wake.ts",
				original:
					'typeof payload === "string" ? decodeWake(payload) : Result.fail("a wake payload is text")',
				replacement:
					'typeof payload === "string" ? decodeWake(payload) : Result.succeed({ flow: "F", minuteMillis: 60_000 })',
				why: "Accepting a non-string body instead of refusing it dispatches arbitrary non-text queue messages as wakes."
			}
		]
	}
)

/** Consumer runs with only app services, and workerConsumer disposes its per-invocation scope and acks on layer failure. */
export const cloudflareConsumerUsesOnlyAppServicesAndWorkerConsumerDisposesPerInvocationScope =
	property.exhaust(
		finite((source) => ({
			parallel: source.draw(boolean),
			reverse: source.draw(boolean),
			workerFailure: source.draw(element(workerFailureModes))
		})),
		{
			needs: {},
			situations: [],
			check: () => consumerIsolationAndWorkerScope,
			oracle: {
				kind: "specification",
				name: "consumer service isolation and per-invocation Cloudflare Worker scope cleanup"
			},
			box: "serial and concurrent deliveries in either order, plus healthy, failing, and throwing per-invocation layers",
			kept: [],
			kills: [
				{
					file: "packages/run/src/den-cloudflare-queue.ts",
					original:
						"return (batch) =>\n\t\t\truntime.runPromise(\n\t\t\t\tserveMessages(serves, batch, (message) => {\n\t\t\t\t\tmessage.ack()\n\t\t\t\t})\n\t\t\t)",
					replacement:
						"const caller = yield* Effect.context<never>()\n\t\treturn (batch) =>\n\t\t\truntime.runPromise(\n\t\t\t\tEffect.provide(\n\t\t\t\t\tserveMessages(serves, batch, (message) => {\n\t\t\t\t\t\tmessage.ack()\n\t\t\t\t\t}),\n\t\t\t\t\tcaller\n\t\t\t\t)\n\t\t\t)",
					why: "Providing the builder's ambient services leaks them into every queue delivery."
				},
				{
					file: "packages/run/src/den-cloudflare-queue.ts",
					original:
						"for (const message of batch.messages) {\n\t\t\t\t\t\t\t\tackOnce(message)\n\t\t\t\t\t\t\t}",
					replacement: "void batch.messages.length",
					why: "Leaving messages unacknowledged when per-invocation layer construction fails triggers retry storms."
				}
			]
		}
	)

/** CloudflareDb.flowLayer composes write-only den flows with workerConsumer and refuses logins declaring loads. */
export const cloudflareDbFlowLayerSupportsWriteOnlyDenFlowsAndRefusesLoads = property.exhaust(
	finite((source) => source.draw(element(flowLayerCases))),
	{
		needs: {},
		situations: [],
		check: () => cloudflareDbFlowLayerWorksWithDenWorkerConsumer,
		oracle: {
			kind: "specification",
			name: "CloudflareDb.flowLayer satisfies den.FlowEnv for loadConnections === 0 and dies for loadConnections > 0"
		},
		box: "write-only login and load-bearing login",
		kept: [],
		kills: [
			{
				file: "packages/run/src/layers.ts",
				original: "if (isolate.login.loadConnections > 0) {",
				replacement: "if (false) {",
				why: "Allowing a login declaring load connections onto Hyperdrive hides the missing COPY capability until runtime."
			}
		]
	}
)

/** Cloudflare Cron Trigger handlers ring every declared flow at minute-floored scheduledTime without rejecting. */
export const scheduledHandlersRingEveryFlowAtMinuteBoundaryAndNeverReject = property.exhaust(
	finite((source) => source.draw(element(scheduledCases))),
	{
		needs: {},
		situations: [],
		check: () => scheduledRingsEveryFlow,
		oracle: {
			kind: "specification",
			name: "Cloudflare Cron Trigger rings every flow at den.minuteOf(controller.scheduledTime)"
		},
		box: "aligned minute, mid-minute floored, duplicate flow names, sendBatch fails, throwing queueOf",
		kept: [],
		kills: [
			{
				file: "packages/run/src/den-cloudflare-queue.ts",
				original: "const minuteMillis = den.minuteOf(controller.scheduledTime)",
				replacement: "const minuteMillis = controller.scheduledTime",
				why: "Skipping den.minuteOf sends unaligned timestamps instead of canonical UTC minute boundaries."
			}
		]
	}
)

/** Wrangler fragment and published Cloudflare Queues limits match verified Cloudflare documentation. */
export const wranglerFragmentMatchesPublishedCloudflareWorkerConfiguration = property.exhaust(
	finite((source) => source.draw(element(wranglerCases))),
	{
		needs: {},
		situations: [],
		check: () => wranglerFragmentMatchesSpec,
		oracle: {
			kind: "specification",
			name: "Wrangler queues/triggers/limits configuration and verified Cloudflare Queues limits"
		},
		box: "default queue binding and custom queue binding",
		kept: [],
		kills: [
			{
				file: "packages/run/src/den-cloudflare-queue.ts",
				original: "max_batch_size: 1,",
				replacement: "max_batch_size: 10,",
				why: "Batching 10 wakes into one invocation serializes flows and shrinks each flow's wall-time budget."
			},
			{
				file: "packages/run/src/den-cloudflare-queue.ts",
				original: 'crons: ["* * * * *"]',
				replacement: 'crons: ["*/5 * * * *"]',
				why: "A 5-minute cron breaks den's minute-level schedule ticking and lost-wake recovery."
			}
		]
	}
)

/** Unified `DenQueue` rings identically over Vercel Queues, Cloudflare Queues, and in-process layers. */
export const unifiedDenQueueWorksIdenticallyAcrossVercelCloudflareAndInProcess = property.exhaust(
	finite((source) => source.draw(element(backendCases))),
	{
		needs: {},
		situations: [],
		check: () => unifiedDenQueueAcrossBackends,
		oracle: {
			kind: "specification",
			name: "queue-agnostic DenQueue service across Vercel, Cloudflare, and in-process layers"
		},
		box: "Vercel layer, Vercel lifted layer, Cloudflare layer, Cloudflare lifted layer, and in-process layer",
		kept: [],
		kills: [
			{
				file: "packages/run/src/den-cloudflare-queue.ts",
				original:
					"Layer.succeed(DenQueue, {\n\t\t\tring: (wakes) => Effect.provideService(ring(wakes), CloudflareQueue, queue)\n\t\t})",
				replacement: "Layer.succeed(DenQueue, {\n\t\t\tring: () => Effect.void\n\t\t})",
				why: "Dropping the ring delegation in denCloudflareQueue.layer silently drops wakes rung through DenQueue."
			},
			{
				file: "packages/run/src/den-queue.ts",
				original:
					"Layer.succeed(DenQueue, {\n\t\t\tring: (wakes) => Effect.provideService(ring(wakes), VercelQueue, queue)\n\t\t})",
				replacement: "Layer.succeed(DenQueue, {\n\t\t\tring: () => Effect.void\n\t\t})",
				why: "Dropping the ring delegation in denQueue.layer silently drops wakes rung through DenQueue."
			}
		]
	}
)
