/**
 * What den-cloudflare-queue.test.ts reads: an in-memory Cloudflare Queue binding, fake Cloudflare message batches and
 * scheduled controllers, and the cases of den's Cloudflare Queues path (producer dedupe/batching/limits, consumer
 * routing/ack/isolation, per-invocation Worker scope disposal and error handling, Cron Trigger scheduled ticks,
 * Wrangler configuration fragment, and unified `DenQueue` interchangeability across Vercel, Cloudflare, and in-process).
 */

import {
	CloudflareDb,
	Deadline,
	den,
	denCloudflareQueue,
	denQueue,
	denWake,
	type Login,
	principal,
	type Role
} from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import {
	Array as Arr,
	Cause,
	Context,
	DateTime,
	Duration,
	Effect,
	Exit,
	Layer,
	ManagedRuntime,
	Option,
	Result,
	String as Str
} from "effect"

const appRuntime = <R>(layer: Layer.Layer<R>) =>
	Effect.acquireRelease(
		Effect.sync(() => ManagedRuntime.make(layer)),
		(runtime) => runtime.disposeEffect
	)

class Caller extends Context.Service<Caller, string>()(
	"grizzle-workspace/test/unit/run/den-cloudflare-queue.fixtures/Caller"
) {}

class Worker extends Context.Service<Worker, string>()(
	"grizzle-workspace/test/unit/run/den-cloudflare-queue.fixtures/Worker"
) {}

const workerLayer = Layer.effect(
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

const epochDate = DateTime.toDateUtc(DateTime.makeUnsafe(0))

const encoder = new TextEncoder()

/** An in-memory Cloudflare Queue binding recording every `sendBatch` call, rejecting selected 0-based batch indexes. */
const memoryCloudflareQueue = (rejectIndexes: ReadonlyArray<number>) => {
	const batches: Array<ReadonlyArray<denCloudflareQueue.CloudflareBatchSendRequest>> = []
	const binding: denCloudflareQueue.CloudflareQueueBinding = {
		sendBatch: (messages) => {
			const index = batches.length
			batches.push(messages)
			return Arr.contains(rejectIndexes, index)
				? Promise.reject(new Error("cloudflare queue unavailable"))
				: Promise.resolve({
						metadata: {
							metrics: {
								backlogCount: messages.length,
								backlogBytes: 0,
								oldestMessageTimestamp: 0
							}
						}
					})
		}
	}
	return { binding, batches }
}

/** An in-memory Vercel Queue client for verifying unified `DenQueue` interchangeability. */
const memoryVercelQueue = () => {
	const batches: Array<ReadonlyArray<denQueue.BatchSendMessage>> = []
	const queue: denQueue.Queue = {
		sendBatch: (_topic, messages) => {
			batches.push(messages)
			return Promise.resolve(
				Arr.map(messages, (): denQueue.BatchSendResult => ({ status: "sent" }))
			)
		},
		handleCallback: (handler) => (request) =>
			Effect.runPromise(
				Effect.gen(function* () {
					const body = yield* Effect.promise(() => request.text())
					yield* Effect.promise(() => handler(body, { messageId: "v1", deliveryCount: 1 }))
					return new Response(null, { status: 200 })
				})
			)
	}
	return { queue, batches }
}

/** A recorded fake Cloudflare message with per-message ack and retry counters. */
interface RecordedMessage {
	readonly message: denCloudflareQueue.CloudflareMessage
	readonly ackCount: () => number
	readonly retryCount: () => number
}

const fakeMessage = (id: string, body: unknown, attempts: number): RecordedMessage => {
	let acks = 0
	let retries = 0
	const message: denCloudflareQueue.CloudflareMessage = {
		id,
		body,
		attempts,
		timestamp: epochDate,
		ack: () => {
			acks += 1
		},
		retry: () => {
			retries += 1
		}
	}
	return {
		message,
		ackCount: () => acks,
		retryCount: () => retries
	}
}

const fakeBatch = (queue: string, items: ReadonlyArray<RecordedMessage>) => {
	let ackAllCount = 0
	let retryAllCount = 0
	const batch: denCloudflareQueue.CloudflareMessageBatch = {
		queue,
		messages: Arr.map(items, (item) => item.message),
		ackAll: () => {
			ackAllCount += 1
		},
		retryAll: () => {
			retryAllCount += 1
		}
	}
	return {
		batch,
		ackAllCount: () => ackAllCount,
		retryAllCount: () => retryAllCount
	}
}

const fakeCtx = () => {
	const waited: Array<Promise<unknown>> = []
	const ctx: denCloudflareQueue.CloudflareExecutionContext = {
		waitUntil: (promise) => {
			waited.push(promise)
		}
	}
	return { ctx, waited }
}

/** Generated wake sequence property check: canonical wire round-trip, cross-provider JSON parity, and dedupe semantics. */
export const wakeCodecAndDedupe = (wakes: ReadonlyArray<denWake.WakeRequest>) =>
	Effect.gen(function* () {
		const deduped = yield* denWake.dedupeWakes(wakes)
		const expected: Array<denWake.WakeRequest> = []
		const indexByKey = new Map<string, number>()
		for (const item of wakes) {
			const minuteMillis = item.wake.minuteMillis === 0 ? 0 : item.wake.minuteMillis
			const delaySeconds = item.delaySeconds <= 0 ? 0 : Math.ceil(item.delaySeconds)
			const key = `${item.wake.flow}:${minuteMillis}`
			const idx = indexByKey.get(key)
			if (idx === undefined) {
				indexByKey.set(key, expected.length)
				expected.push({
					wake: { flow: item.wake.flow, minuteMillis },
					delaySeconds
				})
			} else {
				const prev = expected[idx]
				if (prev !== undefined && delaySeconds < prev.delaySeconds) {
					expected[idx] = {
						wake: { flow: item.wake.flow, minuteMillis },
						delaySeconds
					}
				}
			}
		}
		assert.deepEqual(
			deduped,
			expected,
			"dedupe preserves first-seen key order and keeps earliest non-negative integer delay"
		)
		for (const item of deduped) {
			const encoded = yield* denWake.encodeWake(item.wake)
			const decoded = denWake.decodeWake(encoded.payload)
			assert.ok(Result.isSuccess(decoded), "encoded wake decodes cleanly")
			if (Result.isSuccess(decoded)) {
				assert.deepEqual(decoded.success, item.wake, "encodeWake/decodeWake round-trips exactly")
			}
			assert.equal(
				encoded.idempotencyKey,
				`${item.wake.flow}:${item.wake.minuteMillis}`,
				"idempotencyKey matches flow:minuteMillis"
			)
			const cfMessages = yield* denCloudflareQueue.messageOf(item.wake, item.delaySeconds)
			const vercelMessages = yield* denQueue.messageOf(item.wake, item.delaySeconds)
			if (item.delaySeconds <= denQueue.maxDelaySeconds) {
				assert.equal(cfMessages.length, 1, "within Vercel delay is also within Cloudflare delay")
				assert.equal(vercelMessages.length, 1, "within Vercel delay produces one Vercel message")
				assert.equal(
					cfMessages[0]?.body,
					vercelMessages[0]?.payload,
					"Cloudflare and Vercel carry byte-identical wake JSON"
				)
			}
			if (item.delaySeconds > denCloudflareQueue.maxDelaySeconds) {
				assert.equal(cfMessages.length, 0, "delays past Cloudflare maxDelaySeconds are dropped")
			} else {
				assert.equal(
					cfMessages.length,
					1,
					"delays within Cloudflare maxDelaySeconds produce one message"
				)
				const msg = cfMessages[0]
				if (msg !== undefined) {
					assert.equal(msg.contentType, "text", "Cloudflare wake uses text contentType")
					if (item.delaySeconds > 0) {
						assert.ok("delaySeconds" in msg, "positive delay carries delaySeconds")
						if ("delaySeconds" in msg) {
							assert.equal(msg.delaySeconds, item.delaySeconds, "integer delaySeconds matches")
						}
					} else {
						assert.ok(!("delaySeconds" in msg), "zero delay omits delaySeconds")
					}
				}
			}
		}
	})

/** Producer send scenarios covering count/byte chunking, dedupe, delay bounds, failures, and invalid inputs. */
export const sendCases = [
	"all sent",
	"first batch rejected",
	"byte-bounded chunks",
	"empty wakes",
	"oversized message dies",
	"non-finite inputs die"
] as const

export const ringSends = (mode: (typeof sendCases)[number]) =>
	Effect.gen(function* () {
		if (mode === "empty wakes") {
			const { binding, batches } = memoryCloudflareQueue([])
			yield* denCloudflareQueue
				.ring([])
				.pipe(Effect.provideService(denCloudflareQueue.CloudflareQueue, binding))
			assert.equal(batches.length, 0, "empty wakes never calls sendBatch")
			return
		}
		if (mode === "oversized message dies") {
			const giantFlow = Str.repeat(denCloudflareQueue.maxMessagePayloadBytes)("X")
			const exit = yield* Effect.exit(
				denCloudflareQueue.messageOf({ flow: giantFlow, minuteMillis: 0 }, 0)
			)
			assert.ok(
				Exit.isFailure(exit),
				"oversized wake dies instead of violating Cloudflare 128 KB quota"
			)
			if (Exit.isFailure(exit)) {
				assert.ok(Cause.hasDies(exit.cause), "oversized wake fails as a defect")
			}
			return
		}
		if (mode === "non-finite inputs die") {
			const badMinute = yield* Effect.exit(
				denCloudflareQueue.messageOf({ flow: "F", minuteMillis: Number.NaN }, 0)
			)
			const badDelay = yield* Effect.exit(
				denCloudflareQueue.messageOf({ flow: "F", minuteMillis: 0 }, Number.POSITIVE_INFINITY)
			)
			assert.ok(
				Exit.isFailure(badMinute) && Cause.hasDies(badMinute.cause),
				"NaN minuteMillis dies"
			)
			assert.ok(
				Exit.isFailure(badDelay) && Cause.hasDies(badDelay.cause),
				"non-finite delaySeconds dies"
			)
			return
		}
		if (mode === "byte-bounded chunks") {
			const { binding, batches } = memoryCloudflareQueue([])
			const largeFlowA = Str.repeat(100_000)("A")
			const largeFlowB = Str.repeat(100_000)("B")
			const largeFlowC = Str.repeat(100_000)("C")
			yield* denCloudflareQueue
				.ring([
					{ wake: { flow: largeFlowA, minuteMillis: 0 }, delaySeconds: 0 },
					{ wake: { flow: largeFlowB, minuteMillis: 0 }, delaySeconds: 0 },
					{ wake: { flow: largeFlowC, minuteMillis: 0 }, delaySeconds: 0 }
				])
				.pipe(Effect.provideService(denCloudflareQueue.CloudflareQueue, binding))
			assert.equal(
				batches.length,
				2,
				"three 100 KB messages split into two batches under 256 KB limit"
			)
			assert.equal(batches[0]?.length, 2, "first batch fits two 100 KB messages")
			assert.equal(batches[1]?.length, 1, "second batch carries remaining 100 KB message")
			for (const batch of batches) {
				const totalBytes = Arr.reduce(
					batch,
					0,
					(sum, m) =>
						sum + encoder.encode(m.body).byteLength + denCloudflareQueue.messageMetadataBytes
				)
				assert.ok(
					totalBytes <= denCloudflareQueue.maxBatchBytes,
					"every batch stays within Cloudflare maxBatchBytes"
				)
			}
			return
		}
		const { binding, batches } = memoryCloudflareQueue(mode === "first batch rejected" ? [0] : [])
		const wakes: ReadonlyArray<denWake.WakeRequest> = [
			{ wake: { flow: "F", minuteMillis: 0 }, delaySeconds: 30 },
			{ wake: { flow: "F", minuteMillis: 0 }, delaySeconds: 5 },
			{ wake: { flow: "F", minuteMillis: 0 }, delaySeconds: 20 },
			{ wake: { flow: "F", minuteMillis: 60_000 }, delaySeconds: 45 },
			{ wake: { flow: "F", minuteMillis: 60_000 }, delaySeconds: -10 },
			{
				wake: { flow: "F", minuteMillis: 120_000 },
				delaySeconds: denCloudflareQueue.maxDelaySeconds + 1
			},
			{
				wake: { flow: "F", minuteMillis: 180_000 },
				delaySeconds: denCloudflareQueue.maxDelaySeconds
			},
			{
				wake: { flow: "F", minuteMillis: 240_000 },
				delaySeconds: denCloudflareQueue.maxDelaySeconds + 10
			},
			{ wake: { flow: "F", minuteMillis: 240_000 }, delaySeconds: 15 },
			...Arr.makeBy(150, (i) => ({
				wake: { flow: "G", minuteMillis: i * 60_000 },
				delaySeconds: 12.2
			}))
		]
		yield* denCloudflareQueue
			.ring(wakes)
			.pipe(Effect.provideService(denCloudflareQueue.CloudflareQueue, binding))
		const sent = Arr.flatten(batches)
		assert.equal(batches.length, 2, "154 unique wakes span two batches (100 + 54)")
		assert.ok(
			Arr.every(batches, (b) => b.length > 0 && b.length <= denCloudflareQueue.batchMessages),
			"every batch is non-empty and within Cloudflare batchMessages"
		)
		assert.equal(
			sent.length,
			154,
			"dedupes duplicates and drops only the wake past maxDelaySeconds"
		)
		assert.deepEqual(
			sent[0],
			{ body: '{"flow":"F","minuteMillis":0}', contentType: "text", delaySeconds: 5 },
			"duplicate F:0 keeps earliest positive delay (5s)"
		)
		assert.deepEqual(
			sent[1],
			{ body: '{"flow":"F","minuteMillis":60000}', contentType: "text" },
			"duplicate F:60000 with negative delay collapses to immediate delivery"
		)
		assert.deepEqual(
			sent[2],
			{
				body: '{"flow":"F","minuteMillis":180000}',
				contentType: "text",
				delaySeconds: denCloudflareQueue.maxDelaySeconds
			},
			"wake at exact maxDelaySeconds is kept"
		)
		assert.deepEqual(
			sent[3],
			{ body: '{"flow":"F","minuteMillis":240000}', contentType: "text", delaySeconds: 15 },
			"earlier duplicate rescues key whose first request exceeded maxDelaySeconds"
		)
		assert.ok(
			Arr.every(Arr.drop(sent, 4), (m) => "delaySeconds" in m && m.delaySeconds === 13),
			"fractional 12.2s delay rounds up to integer 13s"
		)
	})

/** Consumer delivery scenarios across both `consumer` and `workerConsumer`. */
export const deliveryCases = [
	"F",
	"G",
	"other flow",
	"not json",
	"not text body",
	"duplicate json key",
	"serve fails Stale",
	"serve dies",
	"multi-message failure isolation"
] as const

export const consumerModes = ["runtime consumer", "workerConsumer"] as const

export const consumerAcknowledgesAndRoutes = ({
	mode,
	scenario
}: {
	readonly mode: (typeof consumerModes)[number]
	readonly scenario: (typeof deliveryCases)[number]
}) =>
	Effect.gen(function* () {
		const served: Array<string> = []
		const serve = (flow: string) => (minuteMillis: number) =>
			Effect.suspend(() => {
				served.push(`${flow}:${minuteMillis}`)
				if (flow === "F" && scenario === "serve fails Stale") {
					return Effect.fail("Stale" as const)
				}
				if (flow === "F" && scenario === "serve dies") {
					return Effect.die("unexpected-defect")
				}
				if (scenario === "multi-message failure isolation") {
					if (flow === "F") {
						return Effect.fail("Stale" as const)
					}
					if (flow === "G") {
						return Effect.die("boom")
					}
				}
				return Effect.succeed(1)
			})
		const serves = { F: serve("F"), G: serve("G"), H: serve("H") }
		const recorded: ReadonlyArray<RecordedMessage> =
			scenario === "multi-message failure isolation"
				? [
						fakeMessage("m1", '{"flow":"F","minuteMillis":60000}', 1),
						fakeMessage("m2", '{"flow":"G","minuteMillis":120000}', 1),
						fakeMessage("m3", '{"flow":"H","minuteMillis":180000}', 2)
					]
				: [
						fakeMessage(
							"m1",
							scenario === "G"
								? '{"flow":"G","minuteMillis":60000}'
								: scenario === "other flow"
									? '{"flow":"Unknown","minuteMillis":60000}'
									: scenario === "not json"
										? "{not json"
										: scenario === "not text body"
											? { flow: "F", minuteMillis: 60_000 }
											: scenario === "duplicate json key"
												? '{"flow":"F","flow":"G","minuteMillis":60000}'
												: '{"flow":"F","minuteMillis":60000}',
							1
						)
					]
		const { batch, retryAllCount } = fakeBatch(denCloudflareQueue.QUEUE_NAME, recorded)
		if (mode === "runtime consumer") {
			const runtime = yield* appRuntime(Layer.empty)
			const handle = yield* denCloudflareQueue.consumer(serves, runtime)
			yield* Effect.promise(() => handle(batch))
		} else {
			const handle = denCloudflareQueue.workerConsumer(serves, () => Layer.empty)
			const { ctx } = fakeCtx()
			yield* Effect.promise(() => handle(batch, {}, ctx))
		}
		assert.equal(retryAllCount(), 0, "consumer never calls retryAll")
		for (const item of recorded) {
			assert.equal(item.ackCount(), 1, `message ${item.message.id} is acknowledged exactly once`)
			assert.equal(item.retryCount(), 0, `message ${item.message.id} is never retried`)
		}
		const expectedServed =
			scenario === "F" || scenario === "serve fails Stale" || scenario === "serve dies"
				? ["F:60000"]
				: scenario === "G"
					? ["G:60000"]
					: scenario === "multi-message failure isolation"
						? ["F:60000", "G:120000", "H:180000"]
						: []
		assert.deepEqual(
			served,
			expectedServed,
			"each wake runs only its own flow without starving others"
		)
	}).pipe(Effect.scoped)

/** Service isolation for `consumer` and per-invocation scope disposal / error handling for `workerConsumer`. */
export const workerFailureModes = ["none", "layer fails", "layer throws"] as const

export const consumerIsolationAndWorkerScope = ({
	parallel,
	reverse,
	workerFailure
}: {
	readonly parallel: boolean
	readonly reverse: boolean
	readonly workerFailure: (typeof workerFailureModes)[number]
}) =>
	Effect.gen(function* () {
		const runtime = yield* appRuntime(workerLayer)
		const served: Array<string> = []
		const serve = (minuteMillis: number) =>
			Effect.map(owner, (who) => served.push(`${who}:${minuteMillis}`))
		const handle = yield* denCloudflareQueue
			.consumer({ F: serve }, runtime)
			.pipe(Effect.provideService(Caller, "builder"))
		const minutes = [60_000, 120_000]
		yield* Effect.forEach(
			reverse ? Arr.reverse(minutes) : minutes,
			(minuteMillis) => {
				const msg = fakeMessage(
					`m-${minuteMillis}`,
					`{"flow":"F","minuteMillis":${minuteMillis}}`,
					1
				)
				const { batch } = fakeBatch(denCloudflareQueue.QUEUE_NAME, [msg])
				return Effect.promise(() => handle(batch)).pipe(
					Effect.tap(() => Effect.sync(() => assert.equal(msg.ackCount(), 1, "message acked"))),
					Effect.provideService(Caller, String(minuteMillis))
				)
			},
			{ concurrency: parallel ? "unbounded" : 1, discard: true }
		)
		assert.equal(served.length, minutes.length, "each delivery ran")
		for (const minute of minutes) {
			assert.ok(
				Arr.contains(served, `app:${minute}`),
				"each delivery sees app services and no caller"
			)
		}

		const events: Array<string> = []
		const workerServe = (minuteMillis: number) =>
			Effect.map(Worker, (tag) => {
				events.push(`serve:${tag}:${minuteMillis}`)
			})
		const workerHandle = denCloudflareQueue.workerConsumer(
			{ F: workerServe },
			(env: { readonly tag: string }, _ctx) => {
				if (workerFailure === "layer throws") {
					throw new Error("missing binding")
				}
				if (workerFailure === "layer fails") {
					return Layer.effect(Worker, Effect.fail("layer-unavailable" as const))
				}
				return Layer.effect(
					Worker,
					Effect.acquireRelease(
						Effect.sync(() => {
							events.push(`acquire:${env.tag}`)
							return env.tag
						}),
						(tag) =>
							Effect.sync(() => {
								events.push(`release:${tag}`)
							})
					)
				)
			}
		)
		const m1 = fakeMessage("w1", '{"flow":"F","minuteMillis":60000}', 1)
		const m2 = fakeMessage("w2", '{"flow":"F","minuteMillis":120000}', 1)
		const { batch } = fakeBatch(denCloudflareQueue.QUEUE_NAME, [m1, m2])
		const { ctx } = fakeCtx()
		yield* Effect.promise(() => workerHandle(batch, { tag: "inv-1" }, ctx))
		assert.equal(m1.ackCount(), 1, "workerConsumer acks message 1 exactly once")
		assert.equal(m2.ackCount(), 1, "workerConsumer acks message 2 exactly once")
		if (workerFailure === "none") {
			assert.deepEqual(
				events,
				["acquire:inv-1", "serve:inv-1:60000", "serve:inv-1:120000", "release:inv-1"],
				"per-invocation scope acquires before serving and releases before queue() resolves"
			)
		} else {
			assert.deepEqual(
				events,
				[],
				"failing layer construction invokes no serve and still acks batch"
			)
		}
	}).pipe(Effect.scoped)

/** Minimal Login stub verifying `CloudflareDb.flowLayer` composes cleanly with `den.FlowEnv<L>` and rejects `loadConnections > 0`. */
const stubStatement = {
	name: "s_stub",
	text: "SELECT 1",
	advice: "",
	params: [],
	columns: []
} as const

const makeStubLogin = (
	loadConnections: number
): Login<"speech", Readonly<Record<string, never>>> => ({
	name: "speech",
	bindingFormatVersion: 1,
	fingerprint: "fp",
	contractId: "c1",
	connections: 4,
	loadConnections,
	slaMillis: 1_000,
	fence: { sqlstate: "GZ001", constraint: "grizzle__fence", diagnose: stubStatement },
	domains: [],
	prologue: stubStatement,
	callGate: { utility: "SELECT 1" },
	cacheProbe: { read: stubStatement, bump: stubStatement },
	handshake: stubStatement,
	lease: stubStatement,
	verifier: { lockKey: "1", record: stubStatement, cases: [] },
	roles: {}
})

const speechRole: Role<"speech", "writer", { readonly sub: string }, false> = {
	login: "speech",
	name: "writer",
	dbRole: "r_speech_writer",
	admission: { tag: "AllOpen", open: [] },
	readsAttestation: false,
	claims: () => ({ tag: "Encoded", value: { sub: "den" } }),
	json: (claims) => `{"sub":"${claims.sub}"}`
}

export const flowLayerCases = ["write-only login", "load-bearing login dies"] as const

export const cloudflareDbFlowLayerWorksWithDenWorkerConsumer = (
	mode: (typeof flowLayerCases)[number]
) =>
	Effect.gen(function* () {
		const login = makeStubLogin(mode === "write-only login" ? 0 : 2)
		const isolate = CloudflareDb.isolate(login, "dep-1")
		const { ctx } = fakeCtx()
		const request = {
			connectionString: "postgres://localhost/test",
			pooler: "Hyperdrive" as const,
			waitUntil: (p: Promise<unknown>) => ctx.waitUntil(p)
		}
		if (mode === "load-bearing login dies") {
			const exit = yield* CloudflareDb.flowLayer(isolate, request).pipe(
				Layer.build,
				Effect.scoped,
				Effect.exit
			)
			assert.ok(
				Exit.isFailure(exit) && Cause.hasDies(exit.cause),
				"CloudflareDb.flowLayer dies when login declares loadConnections > 0"
			)
			return
		}
		const ran: Array<number> = []
		const writer = principal(speechRole, { sub: "den" })
		const flow: den.Flow<
			typeof writer,
			{
				readonly K: den.KindPrograms<
					typeof writer,
					{ readonly n: number },
					{ readonly n: number },
					den.Bare,
					den.FlowEnv<"speech">
				>
			},
			den.FlowEnv<"speech">
		> = {
			kinds: {
				K: {
					next: () => Effect.succeed({ tag: "Idle" } as const),
					expired: () => Effect.succeed({ tag: "Clear" } as const),
					done: () => () => Effect.succeed({ tag: "ended", how: "done" } as const),
					failed: () => () => Effect.succeed({ tag: "ended", how: "failed" } as const)
				}
			},
			claim: () => () => Effect.succeed({ tag: "held" } as const),
			requeue: (_a, how) => () => Effect.succeed({ tag: "ended", how } as const),
			spend: () => () => Effect.succeed({ tag: "ended", how: "spent" } as const),
			lapse: () => () => Effect.succeed({ tag: "leaseLost" } as const),
			admit: () => Effect.succeed({ tag: "admitted" } as const),
			finishGroups: () => Effect.void,
			schedules: []
		}
		const bound = den.workers(flow, {
			K: {
				leaseMillis: 1_000,
				headroomMillis: 100,
				refused: () => den.bare,
				run: (input) => Effect.succeed({ tag: "Done", output: { n: input.n } } as const)
			}
		})
		const serves = {
			Speech: (minuteMillis: number) =>
				den.wake(flow, bound, writer, minuteMillis, 500).pipe(
					Effect.tap(() => Effect.sync(() => void ran.push(minuteMillis))),
					Deadline.within(Duration.seconds(denCloudflareQueue.consumerDurationSeconds))
				)
		}
		const handle = denCloudflareQueue.workerConsumer(
			serves,
			(env: { readonly HYPERDRIVE: { readonly connectionString: string } }, invocationCtx) =>
				CloudflareDb.flowLayer(isolate, {
					connectionString: env.HYPERDRIVE.connectionString,
					pooler: "Hyperdrive",
					waitUntil: (p) => invocationCtx.waitUntil(p)
				})
		)
		const msg = fakeMessage("s1", '{"flow":"Speech","minuteMillis":180000}', 1)
		const { batch } = fakeBatch(denCloudflareQueue.QUEUE_NAME, [msg])
		yield* Effect.promise(() =>
			handle(batch, { HYPERDRIVE: { connectionString: "postgres://localhost/test" } }, ctx)
		)
		assert.deepEqual(
			ran,
			[180_000],
			"den.wake runs on CloudflareDb.flowLayer inside workerConsumer"
		)
		assert.equal(msg.ackCount(), 1, "message acknowledged after den.wake completes")
	})

/** Cron Trigger (`scheduled` & `workerScheduled`) scenarios. */
export const scheduledCases = [
	"aligned minute",
	"mid-minute floored",
	"duplicate flow names",
	"sendBatch fails",
	"workerScheduled queueOf throws"
] as const

export const scheduledRingsEveryFlow = (mode: (typeof scheduledCases)[number]) =>
	Effect.gen(function* () {
		const { binding, batches } = memoryCloudflareQueue(mode === "sendBatch fails" ? [0] : [])
		const flows =
			mode === "duplicate flow names" ? ["Speech", "MediaCopy", "Speech"] : ["Speech", "MediaCopy"]
		const scheduledTime = mode === "mid-minute floored" ? 120_000 + 37_456 : 120_000
		const controller: denCloudflareQueue.CloudflareScheduledController = {
			scheduledTime,
			cron: "* * * * *"
		}
		if (mode === "workerScheduled queueOf throws") {
			const { ctx } = fakeCtx()
			const handler = denCloudflareQueue.workerScheduled(
				flows,
				(_env: Readonly<Record<string, never>>): denCloudflareQueue.CloudflareQueueBinding => {
					throw new Error("queue binding missing")
				}
			)
			yield* Effect.promise(() => handler(controller, {}, ctx))
			assert.equal(batches.length, 0, "throwing queueOf is absorbed and never rejects")
			return
		}
		const runtime = yield* appRuntime(Layer.succeed(denCloudflareQueue.CloudflareQueue, binding))
		const runHandler = yield* denCloudflareQueue.scheduled(flows, runtime)
		yield* Effect.promise(() => runHandler(controller))
		const workerBatches = memoryCloudflareQueue(mode === "sendBatch fails" ? [0] : [])
		const workerHandler = denCloudflareQueue.workerScheduled(
			flows,
			(env: { readonly DEN_WAKES: denCloudflareQueue.CloudflareQueueBinding }) => env.DEN_WAKES
		)
		const { ctx } = fakeCtx()
		yield* Effect.promise(() =>
			workerHandler(controller, { DEN_WAKES: workerBatches.binding }, ctx)
		)
		const expected: Array<denCloudflareQueue.CloudflareBatchSendRequest> = [
			{ body: '{"flow":"Speech","minuteMillis":120000}', contentType: "text" },
			{ body: '{"flow":"MediaCopy","minuteMillis":120000}', contentType: "text" }
		]
		assert.deepEqual(
			Arr.flatten(batches),
			expected,
			"scheduled rings each flow at floored minute with zero delay"
		)
		assert.deepEqual(
			Arr.flatten(workerBatches.batches),
			expected,
			"workerScheduled rings each flow identically"
		)
	}).pipe(Effect.scoped)

/** Wrangler config fragment cases. */
export const wranglerCases = [
	{ binding: "DEN_WAKES", queue: denCloudflareQueue.QUEUE_NAME },
	{ binding: "APP_WAKES", queue: "custom-den-wakes" }
] as const

export const wranglerFragmentMatchesSpec = (config: denCloudflareQueue.WranglerBinding) =>
	Effect.sync(() => {
		const fragment = denCloudflareQueue.wranglerFragment(config)
		assert.deepEqual(fragment, {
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
				cpu_ms: denCloudflareQueue.workerCpuLimitMillis
			}
		})
		assert.equal(
			denCloudflareQueue.consumerDurationSeconds,
			900,
			"15 min consumer wall-clock limit"
		)
		assert.equal(denCloudflareQueue.workerCpuLimitMillis, 300_000, "5 min paid CPU limit")
		assert.equal(denCloudflareQueue.batchMessages, 100, "100 messages per sendBatch")
		assert.equal(denCloudflareQueue.maxMessageBytes, 128_000, "128 KB decimal message limit")
		assert.equal(denCloudflareQueue.maxBatchBytes, 256_000, "256 KB decimal sendBatch limit")
		assert.equal(
			denCloudflareQueue.maxMessagePayloadBytes,
			denCloudflareQueue.maxMessageBytes - denCloudflareQueue.messageMetadataBytes,
			"payload budget subtracts metadata allowance"
		)
		assert.equal(denCloudflareQueue.maxDelaySeconds, 86_400, "24 hour delaySeconds limit")
		assert.equal(denCloudflareQueue.defaultRetentionSeconds, 345_600, "4 day default retention")
		assert.equal(denCloudflareQueue.maxRetentionSeconds, 1_209_600, "14 day max retention")
		assert.equal(denCloudflareQueue.maxRetries, 100, "100 max retries")
		assert.equal(denCloudflareQueue.maxConsumerBatchSize, 100, "100 max consumer batch size")
		assert.equal(denCloudflareQueue.maxBatchTimeoutSeconds, 60, "60 s max batch timeout")
		assert.equal(denCloudflareQueue.maxConcurrentConsumers, 250, "250 max concurrent consumers")
	})

/** Unified `DenQueue` backend modes proving queue-agnostic business logic switches cleanly at the layer boundary. */
export const backendCases = [
	"vercel layer",
	"vercel lifted",
	"cloudflare layer",
	"cloudflare lifted",
	"in-process"
] as const

const ringBusinessWakes = denWake.ring([
	{ wake: { flow: "F", minuteMillis: 60_000 }, delaySeconds: 0 },
	{ wake: { flow: "G", minuteMillis: 120_000 }, delaySeconds: 15 }
])

export const unifiedDenQueueAcrossBackends = (backend: (typeof backendCases)[number]) =>
	Effect.gen(function* () {
		if (backend === "vercel layer" || backend === "vercel lifted") {
			const { queue, batches } = memoryVercelQueue()
			const layer =
				backend === "vercel layer"
					? denQueue.layer(queue)
					: denQueue.denQueueLayer.pipe(Layer.provide(Layer.succeed(denQueue.VercelQueue, queue)))
			const runtime = yield* appRuntime(layer)
			yield* Effect.promise(() => runtime.runPromise(ringBusinessWakes))
			const sent = Arr.flatten(batches)
			assert.deepEqual(
				sent,
				[
					{ payload: '{"flow":"F","minuteMillis":60000}', idempotencyKey: "F:60000" },
					{
						payload: '{"flow":"G","minuteMillis":120000}',
						idempotencyKey: "G:120000",
						delaySeconds: 15
					}
				],
				`DenQueue over ${backend} rings both wakes onto VercelQueue`
			)
			return
		}
		if (backend === "cloudflare layer" || backend === "cloudflare lifted") {
			const { binding, batches } = memoryCloudflareQueue([])
			const layer =
				backend === "cloudflare layer"
					? denCloudflareQueue.layer(binding)
					: denCloudflareQueue.denQueueLayer.pipe(
							Layer.provide(Layer.succeed(denCloudflareQueue.CloudflareQueue, binding))
						)
			const runtime = yield* appRuntime(layer)
			yield* Effect.promise(() => runtime.runPromise(ringBusinessWakes))
			const sent = Arr.flatten(batches)
			assert.deepEqual(
				sent,
				[
					{ body: '{"flow":"F","minuteMillis":60000}', contentType: "text" },
					{ body: '{"flow":"G","minuteMillis":120000}', contentType: "text", delaySeconds: 15 }
				],
				`DenQueue over ${backend} rings both wakes onto CloudflareQueue`
			)
			return
		}
		const served: Array<string> = []
		const serves = {
			F: (m: number) => Effect.sync(() => void served.push(`F:${m}`)),
			G: (m: number) => Effect.sync(() => void served.push(`G:${m}`))
		}
		const handle = den.inProcess(serves)
		const runtime = yield* appRuntime(denWake.inProcessLayer(serves, handle))
		yield* Effect.promise(() => runtime.runPromise(ringBusinessWakes))
		yield* handle.deliverAll
		assert.deepEqual(
			served,
			["F:60000", "G:120000"],
			"DenQueue over in-process delivers both wakes"
		)
	}).pipe(Effect.scoped)
