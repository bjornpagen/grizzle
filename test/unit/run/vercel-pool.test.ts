/**
 * Vercel Fluid pooled transport over a transaction pooler (`Host = Vercel`, `pg.Pool` + `attachDatabasePool`):
 * - `vercelPoolMaxOf` bounds per-instance clients to `clamp(floor(connections), 1, vercelPoolMaxClients)` so fleet-wide
 *   client totals stay below PlanetScale PgBouncer's `max_client_conn`;
 * - `poolTransportOf` calls `attachPool(pool)` once, configures `mode: { tag: "Pooled" }`, tags first checkout as
 *   `Fresh` and subsequent reuse of the same client as `Warm`, passes `undefined` to `client.release()` on clean end,
 *   passes an `Error` to `client.release(err)` + destroys the socket stream on broken/destroyed end, evicts stale `Warm`
 *   clients on `acquireFresh` until opening a genuinely `Fresh` client, and never leaks a checked-out client when a
 *   caller is interrupted while waiting for `pool.connect()`;
 * - A `READ ONLY` call recovers once (`Warm -> Fresh`) when a parked warm client drops before answering, whereas a
 *   `Write` NEVER retries and NEVER sends the write statement twice even when a warm client drops;
 * - `backgroundOf` on `Vercel` hands a non-rejecting Promise to `waitUntil` even when background work dies.
 *
 * Oracle: pure fake `Pg.Pool` + protocol assertions over `read` and `write`.
 */
import { EventEmitter } from "node:events"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Context, Deferred, Duration, Effect, Fiber, Layer, Result } from "effect"
import type * as Pg from "pg"
import { Deadline } from "#run/deadline.ts"
import { CommitUnknown } from "#run/errors.ts"
import {
	NodeDb,
	type PgPoolLike,
	poolTransportOf,
	vercelPoolIdleMillis,
	vercelPoolMaxClients,
	vercelPoolMaxOf
} from "#run/layers.ts"
import { backgroundOf, type Host } from "#run/lessor.ts"
import type { PgQuery, PgResult } from "#run/pg.ts"
import { principal } from "#run/principal.ts"
import { type Read, type Write } from "#run/program.ts"
import { read, write } from "#run/run.ts"
import { CopyDb, QueryDb, type Session } from "#run/session.ts"
import { login, ordinary } from "#test/unit/run/protocol.fixtures.ts"

const testRead: Read<{ readonly limit: number }, ReadonlyArray<string>, "web", "author"> = {
	tag: "Read",
	name: "titles",
	logins: ["web"],
	roles: ["author"],
	gate: { tag: "Ungated" },
	patterns: [],
	prepared: {
		statement: {
			name: "s_titles",
			text: "SELECT title FROM notes LIMIT $1",
			advice: "",
			params: ["int4"],
			columns: [{ name: "title", type: "text" }]
		},
		encode: (i) => ({ tag: "Encoded", value: [String(i.limit)] })
	},
	cardinality: "Many",
	children: [],
	decode: (level) => Arr.map(level.rows, (r) => r[0] ?? "")
}

const testWriteStatement = {
	name: "s_create",
	text: "SELECT create_note($1)",
	advice: "",
	params: ["text"],
	columns: [{ name: "ok", type: "text" }]
} as const

interface NoRefusalKeys {
	readonly _unused?: never
}

const testWrite: Write<
	{ readonly title: string },
	string,
	NoRefusalKeys,
	"web",
	"author",
	readonly []
> = {
	tag: "Write",
	name: "create",
	logins: ["web"],
	roles: ["author"],
	patterns: [],
	calls: {
		author: {
			statement: testWriteStatement,
			encode: (i) => ({ tag: "Encoded", value: [i.title] })
		}
	},
	outcome: (rows) => rows[0]?.[0] ?? "",
	expected: [],
	footprint: { fixed: 1, perRow: [] },
	refusals: [],
	wakes: []
}

interface FakePoolClient {
	readonly id: number
	readonly query: (q: PgQuery) => Promise<PgResult>
	readonly release: Pg.PoolClient["release"]
	readonly on: (event: "error", listener: (err: Error) => void) => unknown
	readonly emitError: (err: Error) => void
	readonly errorListenerCount: () => number
	readonly connection: { readonly stream: { readonly destroy: () => void } }
	readonly releasedWith: Array<Error | boolean | undefined>
	readonly streamDestroyed: () => boolean
	readonly queriesSent: Array<string>
}

interface FakePoolHarness {
	readonly pool: PgPoolLike<FakePoolClient>
	readonly clients: ReadonlyArray<FakePoolClient>
	readonly ended: () => boolean
	readonly attachedCount: () => number
	readonly attachPool: (pool: PgPoolLike<FakePoolClient>) => void
	readonly setNextQueryFault: (
		fault: ((q: PgQuery, clientId: number) => Error | null) | null
	) => void
	readonly setConnectGate: (gate: Deferred.Deferred<void> | null) => void
}

const makeFakePool = (): FakePoolHarness => {
	const created: Array<FakePoolClient> = []
	const idle: Array<FakePoolClient> = []
	let nextId = 1
	let isEnded = false
	let attached = 0
	let queryFault: ((q: PgQuery, clientId: number) => Error | null) | null = null
	let connectGate: Deferred.Deferred<void> | null = null

	const makeClient = (): FakePoolClient => {
		const id = nextId++
		const emitter = new EventEmitter()
		const releasedWith: Array<Error | boolean | undefined> = []
		const queriesSent: Array<string> = []
		let destroyed = false
		const client: FakePoolClient = {
			id,
			releasedWith,
			queriesSent,
			on: (event, listener) => emitter.on(event, listener),
			emitError: (err) => {
				emitter.emit("error", err)
			},
			errorListenerCount: () => emitter.listenerCount("error"),
			streamDestroyed: () => destroyed,
			connection: {
				stream: {
					destroy: () => {
						destroyed = true
					}
				}
			},
			query: (q) => {
				queriesSent.push(q.name || q.text)
				const fault = queryFault?.(q, id) ?? null
				if (fault !== null) {
					return Promise.reject(fault)
				}
				const out = ordinary({ name: q.name, text: q.text })
				if (out.tag === "Ok") {
					return Promise.resolve({ command: out.command, rows: out.rows })
				}
				return Promise.reject(new Error(out.tag === "Lost" ? "connection lost" : "server fault"))
			},
			release: (err) => {
				releasedWith.push(err)
				if (err === undefined || err === false) {
					if (!isEnded && !destroyed) {
						idle.push(client)
					}
				}
			}
		}
		created.push(client)
		return client
	}

	const pool: PgPoolLike<FakePoolClient> = {
		connect: () => {
			const take = () => idle.pop() ?? makeClient()
			return connectGate !== null
				? Effect.runPromise(Deferred.await(connectGate)).then(take)
				: Promise.resolve(take())
		},
		end: () => {
			isEnded = true
			idle.length = 0
			return Promise.resolve()
		},
		on: () => pool
	}

	return {
		pool,
		clients: created,
		ended: () => isEnded,
		attachedCount: () => attached,
		attachPool: () => {
			attached += 1
		},
		setNextQueryFault: (fault) => {
			queryFault = fault
		},
		setConnectGate: (gate) => {
			connectGate = gate
		}
	}
}

/** `vercelPoolMaxOf` caps per-instance pool size strictly within `vercelPoolMaxClients` and `connections`. */
export const vercelPoolMaxBoundsClientsByConstruction = property.exhaust(
	finite((source) => ({
		connections: source.draw(element([0, 1, 2, 4, 8, 16, 48, 100] as const))
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ connections }) =>
				Effect.sync(() => {
					const max = vercelPoolMaxOf(connections)
					assert.ok(max >= 1, `pool max is at least 1 (got ${max})`)
					assert.ok(
						max <= vercelPoolMaxClients,
						`pool max ${max} <= vercelPoolMaxClients ${vercelPoolMaxClients}`
					)
					if (connections >= 1) {
						assert.ok(max <= connections, `pool max ${max} <= login connections ${connections}`)
					}
					assert.equal(vercelPoolIdleMillis, 5_000, "Vercel pool idle timeout is 5_000 ms")
				}),
		oracle: {
			kind: "specification",
			name: "vercelPoolMaxOf bounds each Vercel Fluid instance pool size to clamp(connections, 1, 8)"
		},
		box: "login connection budgets 0..100",
		kept: [],
		kills: []
	}
)

/**
 * Vercel pooled transport: warm reuse, `release(err)` + stream destroy on broken client, `acquireFresh` evicts stale
 * warm clients, interrupt never leaks a checked-out client, reads recover once (`Warm -> Fresh`), and writes NEVER
 * execute twice even on a dead warm client.
 */
export const vercelPoolReusesWarmClientsDestroysBrokenAndNeverRetriesWrites = property.exhaust(
	finite((source) => ({
		scenario: source.draw(
			element([
				"warmReuseAndAttach",
				"acquireFreshEvictsStaleWarmClients",
				"readRecoversWarmToFresh",
				"writeNeverSentTwice",
				"interruptDestroysLateClient",
				"vercelBackgroundAbsorbsDefects",
				"checkedOutClientErrorDoesNotCrash"
			] as const)
		)
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ scenario }) =>
				Effect.scoped(
					Effect.gen(function* () {
						const waited: Array<Promise<unknown>> = []
						const harness = makeFakePool()
						const transport = yield* poolTransportOf(
							harness.pool,
							{
								waitUntil: (p) => {
									waited.push(p)
								},
								attachPool: harness.attachPool
							},
							"dep-vercel",
							4
						)
						const host: Host = {
							tag: "Vercel",
							waitUntil: (p) => {
								waited.push(p)
							},
							attachPool: () => undefined
						}
						assert.equal(harness.attachedCount(), 1, "attachPool called once at transport creation")
						assert.equal(transport.mode.tag, "Pooled", "Vercel transport mode is Pooled")

						const session: Session = {
							login,
							transport,
							state: {
								scope: "Shared",
								facts: { tag: "Known", value: { mode: "Off", recorded: "Off", lockShare: 64 } }
							}
						}
						const caller = principal(login.roles.author, { sub: "user_1" })

						switch (scenario) {
							case "warmReuseAndAttach": {
								const first = yield* transport.acquire
								assert.equal(first.origin, "Fresh", "first checkout is Fresh")
								assert.equal(first.connection.key.tag, "Pooled", "pooled client key is Pooled")
								yield* first.release("clean")

								const second = yield* transport.acquire
								assert.equal(second.origin, "Warm", "second checkout reuses warm client")
								assert.equal(harness.clients.length, 1, "only 1 physical client opened")
								const c0 = harness.clients[0]
								assert.ok(c0 !== undefined, "client 0 exists")
								assert.deepEqual(
									c0.releasedWith,
									[undefined],
									"clean release passes no error to client.release()"
								)
								yield* second.release("destroy")
								assert.equal(c0.releasedWith.length, 2, "destroy calls client.release(err)")
								assert.equal(
									Error.isError(c0.releasedWith[1]),
									true,
									"destroy passes an Error to client.release(err)"
								)
								assert.equal(
									c0.streamDestroyed(),
									true,
									"destroy force-destroys the underlying stream"
								)
								break
							}
							case "acquireFreshEvictsStaleWarmClients": {
								const [l1, l2] = yield* Effect.all([transport.acquire, transport.acquire], {
									concurrency: "unbounded"
								})
								yield* l1.release("clean")
								yield* l2.release("clean")
								assert.equal(harness.clients.length, 2, "2 warm clients idle in pool")

								const fresh = yield* transport.acquireFresh
								assert.equal(fresh.origin, "Fresh", "acquireFresh yields a genuinely Fresh client")
								assert.equal(
									harness.clients.length,
									3,
									"opened fresh client #3 after evicting #1 & #2"
								)
								assert.equal(
									Error.isError(harness.clients[0]?.releasedWith[1]),
									true,
									"evicted warm client #1 with release(err)"
								)
								assert.equal(
									Error.isError(harness.clients[1]?.releasedWith[1]),
									true,
									"evicted warm client #2 with release(err)"
								)
								yield* fresh.release("clean")
								break
							}
							case "readRecoversWarmToFresh": {
								const warmUp = yield* read(testRead, { limit: 10 }, caller).pipe(
									Deadline.within(Duration.seconds(5)),
									Effect.provideService(QueryDb.of(login.name), session)
								)
								assert.equal(warmUp.length, 2, "warm-up read succeeds")
								assert.equal(harness.clients.length, 1, "one client opened")

								harness.setNextQueryFault((_q, clientId) =>
									clientId === 1 ? new Error("ECONNRESET") : null
								)
								const recovered = yield* read(testRead, { limit: 10 }, caller).pipe(
									Deadline.within(Duration.seconds(5)),
									Effect.provideService(QueryDb.of(login.name), session)
								)
								assert.equal(recovered.length, 2, "read recovers via Warm -> Fresh")
								assert.equal(harness.clients.length, 2, "opened fresh client #2 after #1 dropped")
								const c0 = harness.clients[0]
								assert.ok(c0 !== undefined, "client 0 exists")
								assert.equal(
									Error.isError(c0.releasedWith[1]),
									true,
									"broken warm client #1 released with Error"
								)
								assert.equal(c0.streamDestroyed(), true, "broken warm client #1 stream destroyed")
								break
							}
							case "writeNeverSentTwice": {
								yield* read(testRead, { limit: 10 }, caller).pipe(
									Deadline.within(Duration.seconds(5)),
									Effect.provideService(QueryDb.of(login.name), session)
								)
								assert.equal(harness.clients.length, 1, "one warm client ready")

								harness.setNextQueryFault((q, clientId) =>
									clientId === 1 && q.name === testWriteStatement.name ? new Error("EPIPE") : null
								)
								const out = yield* write(testWrite, { title: "once" }, caller).pipe(
									Deadline.within(Duration.seconds(5)),
									Effect.provideService(QueryDb.of(login.name), session),
									Effect.result
								)
								assert.equal(Result.isFailure(out), true, "dropped write fails")
								if (Result.isFailure(out)) {
									assert.ok(
										out.failure instanceof CommitUnknown,
										`dropped write surfaces CommitUnknown, got ${String(out.failure)}`
									)
								}
								assert.equal(
									harness.clients.length,
									1,
									"write NEVER opens a second client to retry"
								)
								const totalCreateCalls = Arr.reduce(
									harness.clients,
									0,
									(n, c) =>
										n + Arr.filter(c.queriesSent, (name) => name === testWriteStatement.name).length
								)
								assert.equal(totalCreateCalls, 1, "write statement sent AT MOST ONCE")
								assert.equal(
									Error.isError(harness.clients[0]?.releasedWith[1]),
									true,
									"broken write client released with Error"
								)
								break
							}
							case "interruptDestroysLateClient": {
								const gate = yield* Deferred.make<void>()
								harness.setConnectGate(gate)
								const fiber = yield* Effect.forkChild(transport.acquire)
								yield* Effect.yieldNow
								yield* Fiber.interrupt(fiber)
								yield* Deferred.succeed(gate, undefined)
								yield* Effect.callback<void>((resume) => {
									setImmediate(() => {
										resume(Effect.void)
									})
								})
								assert.equal(harness.clients.length, 1, "late client connected")
								assert.equal(
									Error.isError(harness.clients[0]?.releasedWith[0]),
									true,
									"interrupted connect destroys late client via release(err) so zero slots leak"
								)
								break
							}
							case "vercelBackgroundAbsorbsDefects": {
								const bg = backgroundOf(host)
								yield* bg(Effect.die("vercel bg defect"))
								assert.equal(waited.length, 1, "Vercel host hands promise to waitUntil")
								const task = waited[0]
								assert.ok(task !== undefined, "waitUntil received a promise")
								const settled = yield* Effect.promise(() =>
									task.then(
										() => "fulfilled",
										() => "rejected"
									)
								)
								assert.equal(
									settled,
									"fulfilled",
									"Vercel waitUntil receives non-rejecting promise on defect"
								)
								break
							}
							case "checkedOutClientErrorDoesNotCrash": {
								const lease = yield* transport.acquire
								const client = harness.clients[0]
								assert.ok(client !== undefined, "checked-out client exists")
								assert.equal(
									client.errorListenerCount(),
									1,
									"poolTransportOf attaches one persistent error listener per PoolClient"
								)
								client.emitError(new Error("ECONNRESET while checked out"))
								yield* lease.release("clean")
								const warm = yield* transport.acquire
								assert.equal(
									client.errorListenerCount(),
									1,
									"re-acquiring a warm client does not stack duplicate error listeners"
								)
								client.emitError(new Error("EPIPE on warm checkout"))
								yield* warm.release("destroy")
								break
							}
						}

						const layerAttached: Array<Pg.Pool> = []
						const builtContext = yield* Layer.build(
							NodeDb.layer({
								login,
								reach: { tag: "Socket", directory: "/nonexistent", port: 5432, database: "test" },
								credential: { tag: "Peer" },
								host: {
									tag: "Vercel",
									waitUntil: () => undefined,
									attachPool: (p) => {
										layerAttached.push(p)
									}
								},
								deploymentId: "dep-copy"
							})
						)
						assert.equal(layerAttached.length, 1, "NodeDb.layer attaches its Pg.Pool once")
						assert.equal(
							layerAttached[0]?.options.idleTimeoutMillis,
							vercelPoolIdleMillis,
							"NodeDb.layer Pg.Pool sets idleTimeoutMillis for attachDatabasePool"
						)
						const copySession = Context.get(builtContext, CopyDb.of(login.name))
						const copyOutcome = yield* copySession.transport.acquire.pipe(Effect.result)
						assert.equal(Result.isFailure(copyOutcome), true, "Vercel CopyDb refuses locally")
					})
				),
		oracle: {
			kind: "specification",
			name: "Vercel Pg.Pool transport: attachPool once, warm reuse, release(err) on failure, read-only Warm->Fresh recovery, write never sent twice, zero leak on interrupt, CopyDb refused"
		},
		box: "all 7 Vercel pool scenarios",
		kept: [],
		kills: []
	}
)
