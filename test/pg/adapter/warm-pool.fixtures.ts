/** What warm-pool.test.ts reads: its schema, its template, its box and each case's requests. */

import { createServer, connect, type Server, type Socket } from "node:net"
import * as gRuntime from "@bjornpagen/grizzle/runtime"
import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { liveSleep } from "@bjornpagen/testing/live"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Clock, Duration, Effect, Formatter, Layer, Result } from "effect"
import { Db } from "#adapter/public/db.ts"
import type { AttachedPool } from "#adapter/types/driver.ts"
import type { DirectTlsTransport } from "#adapter/types/layer.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { mutable, relation, schema, unit } from "#compiler/public/schema.ts"
import { writeAnswerOf } from "#test/support/calls.ts"
import { pgCluster } from "#test/support/env.ts"
import type { Generated } from "#test/support/install-migrate.ts"
import { testExitWait } from "#test/support/limits.ts"
import { sourcedDbLayer } from "#test/support/live-layer.ts"
import { clusterConnection, poolHolding } from "#test/support/pg.ts"
import { until } from "#test/support/pg/adapter/support.ts"
import { fixtureTemplate, openedIn } from "#test/support/pg/reads/support.ts"
import { openSession } from "#test/support/substrate/session.ts"
import type { SubstrateCase } from "#test/support/substrate/substrate.ts"

const Note = relation("Note", { id: int4, n: int4 }, ["id"])

/** One mutable relation, put and read by its key. */
const Notes = schema("warm_pool", [Note], [mutable(Note), unit("Noted", { id: int4 }, "keyed")])

/**
 * The login's two programs, a write and a read, as an application's requests call them: a put of the notes it is given,
 * which stands its write up on each session's first call (adapter/apply/stand-up.ts), and a read of one note by its key.
 */
const programs = Object.freeze({
	put: ChangeSet.empty(Notes).put(Note, []),
	read: query(Notes).rule((r) => {
		const { n } = v(Note, "note")
		return r.match(Note, { id: param("id", int4), n }).find({ n })
	})
})

const warmInstall = Object.freeze({ label: "warm", programs })

/** Notes installed as `grizzle generate` drafts it, once per member: the template every case clones. */
export const warmTemplate = fixtureTemplate(import.meta, Notes, warmInstall)

/** The program every request of a case calls. */
type Program = keyof typeof programs

/** A burst of requests: a pause, then `width` requests at once, each opening its own Db. */
interface Burst {
	readonly pauseMs: number
	readonly width: number
}

/**
 * The bursts a case sends through a pool of two sessions, each after a pause: requests one at a time, two at once, two
 * after one, one after two. The pauses are the least delay a Node timer waits and a few times it, each longer than any
 * idle timeout of that delay a pool could set at the release before it.
 */
const scenarios = {
	"one at a time": [
		{ pauseMs: 0, width: 1 },
		{ pauseMs: gRuntime.timerMinMs, width: 1 },
		{ pauseMs: 20, width: 1 }
	],
	"two at once": [
		{ pauseMs: 0, width: 2 },
		{ pauseMs: gRuntime.timerMinMs, width: 2 },
		{ pauseMs: 20, width: 2 }
	],
	"two after one": [
		{ pauseMs: 0, width: 1 },
		{ pauseMs: gRuntime.timerMinMs, width: 2 },
		{ pauseMs: 20, width: 2 }
	],
	"one after two": [
		{ pauseMs: 0, width: 2 },
		{ pauseMs: gRuntime.timerMinMs, width: 1 },
		{ pauseMs: 20, width: 1 }
	]
} as const satisfies Readonly<Record<string, Arr.NonEmptyReadonlyArray<Burst>>>

/** The most sessions a case's pool holds: the widest burst of any scenario. */
const poolMax = 2

type Scenario = keyof typeof scenarios

export type WarmFeature =
	| `${Program} ${Scenario}`
	| "a burst after a pause opened no session"
	| "a burst past the open sessions opened only the ones it lacked"

/** A case: the program its requests call, and its scenario's bursts. */
interface Visits {
	readonly program: Program
	readonly scenario: Scenario
}

export const visitsGen: Gen<Visits> = (source) => ({
	program: source.draw(element<Program>(["put", "read"])),
	scenario: source.draw(
		element<Scenario>(["one at a time", "two at once", "two after one", "one after two"])
	)
})

/**
 * The settings that turn pg_stat_statements on in the case's database alone (@bjornpagen/testing/pg settings.ts
 * preloadSettings, where every member holds it preloaded and inert), each the owner's to set: a backend that connects
 * after them counts every statement's plans, in functions too.
 */
const tracked = [
	"compute_query_id = 'on'",
	"pg_stat_statements.track = 'all'",
	"pg_stat_statements.track_planning = 'on'"
] as const

/**
 * The connections a transport opened and the ones that closed, counted at the socket: every connection of a pool is
 * one `open`, and none of a case sends a CancelRequest, which would be another.
 */
interface Sockets {
	readonly opened: number
	readonly closed: number
}

/** `transport` counting each socket it opens, and each one's close, into `sockets`. */
const countedTransport = (
	transport: DirectTlsTransport,
	sockets: { opened: number; closed: number }
): DirectTlsTransport => ({
	...transport,
	open: () => {
		const socket = transport.open()
		sockets.opened += 1
		socket.once("close", () => {
			sockets.closed += 1
		})
		return socket
	}
})

/**
 * One case on a fresh clone, as an application on one instance serves it: the clone's backends counting every
 * statement's plans (pg_stat_statements, for the database alone), then the login's layer built once, a pool of two
 * sessions over a transport that counts its sockets, and each burst of the scenario sent after its pause, every request
 * of it a Db.open of its own on that layer and one call of the case's program, the burst's requests at once.
 *
 * After each pause and each burst: no session closed, so a pause between requests keeps every session the layer
 * opened; a burst opened sessions only past the ones open, at most its width and never past the pool's two; and its
 * statements planned exactly as often as its new sessions times a session's first call of the program, the first
 * burst's plans over its sessions: a call on a session that ran the program before plans nothing, its prepared
 * statements and their plans kept on the session across requests. At the end, no statement was planned more often
 * than the sessions the layer opened: each, its generic plan under the session's force_generic_plan, is planned once a
 * session and reused by every call after.
 */
export const runVisits = (taken: SubstrateCase<Generated>, visits: Visits, c: Case<WarmFeature>) =>
	Effect.gen(function* () {
		c.note(`${visits.program} ${visits.scenario}`)
		const o = yield* openedIn(Notes, {}, warmInstall, taken)
		const substrate = taken.substrate
		for (const setting of tracked) {
			yield* substrate.admin.query(
				`ALTER DATABASE ${quoteIdent(substrate.database)} SET ${setting}`,
				[]
			)
		}
		const statistics = yield* openSession(substrate.cluster, {
			database: pgCluster.owner,
			credentials: substrate.owner,
			label: "statement statistics"
		})
		const plans = Effect.map(
			statistics.values(
				"SELECT coalesce(sum(s.plans), 0)::int8 FROM public.pg_stat_statements AS s JOIN pg_catalog.pg_database AS d ON d.oid = s.dbid WHERE d.datname = $1::text",
				[substrate.database]
			),
			(rows) => Number(rows[0]?.[0])
		)
		const sockets = { opened: 0, closed: 0 }
		const connection = clusterConnection(
			o.installed.cluster,
			o.installed.database,
			o.installed.as(o.server).password
		)
		const context = yield* Layer.build(
			sourcedDbLayer(o.installed, {
				...connection,
				transport: countedTransport(connection.transport, sockets),
				pool: poolHolding(o.served.login, poolMax),
				login: o.served.login
			})
		)
		const request = (i: number, round: number) =>
			Effect.provideContext(
				Effect.gen(function* () {
					const db = yield* Db.open(o.served.login.roles.app, {})
					switch (visits.program) {
						case "put": {
							const outcome = yield* writeAnswerOf(
								db.workload.put.once({
									params: {},
									facts: { put: { Note: [{ id: i + 1, n: round }] } }
								})
							)
							assert.equal(outcome._tag, "accepted", `request ${i} of burst ${round}'s put`)
							return
						}
						case "read":
							yield* db.workload.read.once({ params: { id: i + 1 }, facts: {} })
							return
					}
				}),
				context
			)
		const counted = (): Sockets => ({ ...sockets })
		let before = counted()
		let firstCall = 0
		for (const [round, burst] of scenarios[visits.scenario].entries()) {
			const where = `burst ${round} of ${visits.program} ${visits.scenario}`
			yield* liveSleep(Duration.millis(burst.pauseMs))
			assert.equal(sockets.closed, 0, `no session closed in the pause before ${where}`)
			const planned = yield* plans
			yield* Effect.all(
				Array.from({ length: burst.width }, (_, i) => request(i, round)),
				{ concurrency: "unbounded" }
			)
			const after = counted()
			const opened = after.opened - before.opened
			const plannedNow = (yield* plans) - planned
			assert.equal(after.closed, 0, `no session closed in ${where}: ${Formatter.format(after)}`)
			assert.ok(
				opened <= Math.max(0, burst.width - before.opened),
				`${where} opened ${opened} sessions beside the ${before.opened} open, for ${burst.width} requests`
			)
			assert.ok(after.opened <= poolMax, `${where} holds at most the pool's ${poolMax} sessions`)
			if (round === 0) {
				assert.ok(opened > 0, `${where} opened the pool's first session`)
				firstCall = plannedNow / opened
				assert.ok(
					Number.isSafeInteger(firstCall) && firstCall > 0,
					`each of ${where}'s ${opened} new sessions planned its first call alike, ${plannedNow} statements in all`
				)
			} else {
				assert.equal(
					plannedNow,
					opened * firstCall,
					`${where} planned ${plannedNow} statements for ${opened} new sessions, each planning ${firstCall} at its first call`
				)
				c.note(
					opened === 0
						? "a burst after a pause opened no session"
						: "a burst past the open sessions opened only the ones it lacked"
				)
			}
			before = after
		}
		const replanned = yield* statistics.values(
			"SELECT s.plans::text || 'x ' || pg_catalog.left(s.query, 200) FROM public.pg_stat_statements AS s JOIN pg_catalog.pg_database AS d ON d.oid = s.dbid WHERE d.datname = $1::text AND s.plans > $2::int8",
			[substrate.database, sockets.opened]
		)
		assert.deepEqual(
			replanned,
			[],
			`no statement of ${visits.program} ${visits.scenario} planned more often than its ${sockets.opened} sessions`
		)
	})

/**
 * The reap window the case's database gives each session of the login, pg_settings' tcp_keepalives_idle 1 s,
 * tcp_keepalives_interval 1 s and tcp_keepalives_count 1 (wire/reap.ts reapWindowOf): 2,000 ms of silence, past which
 * a case's clock moves once (standingClock).
 */
const keepalives = [
	"tcp_keepalives_idle = 1",
	"tcp_keepalives_interval = 1",
	"tcp_keepalives_count = 1"
] as const

/** The window `keepalives` gives: their idle time and one probe's interval, in milliseconds. */
const reapWindowMs = (1 + 1 * 1) * 1000

/**
 * A clock whose readings stand where the case moves them (`advance`), its sleeps the live clock's: the pool reads a
 * session's silence off its two readings (wire/pool.ts silentBetween), so the case states the silence the pool judges and
 * no verdict waits on the machine's time. Where the case waited the reap window out on the live clock, the warm call's
 * "at once" held only while the machine kept the two calls inside the window.
 */
const standingClock = () => {
	const at = { elapsed: Duration.zero }
	const nanos = (): bigint => Duration.toNanosUnsafe(at.elapsed)
	const clock: Clock.Clock = {
		currentTimeMillisUnsafe: () => Duration.toMillis(at.elapsed),
		currentTimeMillis: Effect.sync(() => Duration.toMillis(at.elapsed)),
		currentTimeNanosUnsafe: nanos,
		currentTimeNanos: Effect.sync(nanos),
		monotonicTimeNanosUnsafe: nanos,
		monotonicTimeNanos: Effect.sync(nanos),
		sleep: (duration) => Clock.Clock.defaultValue().sleep(duration)
	}
	const advance = (by: Duration.Duration): void => {
		at.elapsed = Duration.sum(at.elapsed, by)
	}
	return { clock, advance }
}

/** One connection through the proxy, its client's side and its server's, and what the proxy does with it. */
interface Link {
	readonly client: Socket
	readonly upstream: Socket
	mode: "forward" | "frozen" | "dead" | "suspended"
}

/**
 * A TCP proxy between a pool and the cluster that plays a client frozen while its server ends its session. Each link
 * forwards both ways until it is frozen; frozen, it passes nothing the server sends, its end among them, to the client,
 * which hears nothing, as a frozen client's machine reads nothing; dead, it answers the client's next bytes by resetting
 * the client's connection, as the server's host answers a segment of a connection it no longer holds; suspended, it
 * passes nothing either way, a close of the client's end included, as a serverless platform's frozen instance sends and
 * reads nothing, so the server hears nothing of the client's timers and only its own can end the session, and once its
 * server has ended it, dead. `serverEnded` counts the links whose server ended its connection, its FIN read.
 */
class FreezingProxy {
	readonly links = new Set<Link>()
	opened = 0
	resets = 0
	serverEnded = 0
	readonly server: Server

	constructor(host: string, port: number) {
		this.server = createServer((client) => {
			const upstream = connect(port, host)
			const link: Link = { client, upstream, mode: "forward" }
			this.opened += 1
			this.links.add(link)
			client.on("data", (chunk) => {
				if (link.mode === "dead") {
					this.resets += 1
					client.resetAndDestroy()
					upstream.destroy()
					return
				}
				if (link.mode !== "suspended") {
					upstream.write(chunk)
				}
			})
			upstream.on("data", (chunk) => {
				if (link.mode === "forward") {
					client.write(chunk)
				}
			})
			upstream.on("end", () => {
				this.serverEnded += 1
				if (link.mode === "forward") {
					client.end()
				}
				if (link.mode === "suspended") {
					link.mode = "dead"
				}
			})
			client.on("close", () => {
				if (link.mode !== "suspended") {
					upstream.destroy()
				}
				if (upstream.destroyed) {
					this.links.delete(link)
				}
			})
			upstream.on("close", () => {
				if (client.destroyed) {
					this.links.delete(link)
				}
			})
			client.on("error", () => undefined)
			upstream.on("error", () => undefined)
		})
	}

	/** Every link passes nothing more from its server to its client. */
	freeze(): void {
		for (const link of this.links) {
			link.mode = "frozen"
		}
	}

	/** Every link passes nothing more either way, its client's close included. */
	suspend(): void {
		for (const link of this.links) {
			link.mode = "suspended"
		}
	}

	/** Every frozen link resets its client at the client's next bytes. */
	kill(): void {
		for (const link of this.links) {
			if (link.mode === "frozen") {
				link.mode = "dead"
			}
		}
	}
}

/** A proxy to `host` and `port` listening on the loopback for the scope: its port, and the proxy. */
const proxyFor = (host: string, port: number) =>
	Effect.acquireRelease(
		Effect.callback<{ readonly proxy: FreezingProxy; readonly port: number }>((resume) => {
			const proxy = new FreezingProxy(host, port)
			proxy.server.listen(0, "127.0.0.1", () => {
				const address = proxy.server.address()
				resume(
					typeof address === "object" && address !== null
						? Effect.succeed({ proxy, port: address.port })
						: Effect.die(new Error("the proxy listens on no port"))
				)
			})
		}),
		({ proxy }) =>
			Effect.callback<void>((resume) => {
				for (const link of proxy.links) {
					link.client.destroy()
					link.upstream.destroy()
				}
				proxy.server.close(() => resume(Effect.void))
			})
	)

/**
 * How the client learns its session's server ended it: `unheard`, as a frozen instance hears nothing, its link frozen;
 * or `heard`, as PlanetScale closes a connection after 24 hours, its FATAL and its close reaching the client while the
 * session sits idle in the pool.
 */
type Hearing = "unheard" | "heard"

export type ReapFeature = `${Program} after its session's server ended it ${Hearing}`

/** A reap case: the program the third call runs, and how its session's end reached the client. */
interface Reap {
	readonly program: Program
	readonly hearing: Hearing
}

export const reapGen: Gen<Reap> = (source) => ({
	program: source.draw(element<Program>(["put", "read"])),
	hearing: source.draw(element<Hearing>(["unheard", "heard"]))
})

/**
 * One case on a fresh clone, as an application on one instance serves it: the clone's backends counting every
 * statement's calls (pg_stat_statements) and giving each session a reap window of 2,000 ms (`keepalives`), and the
 * login's layer built once, a pool of one session over a proxy that plays a frozen client (FreezingProxy). Two calls of
 * the program, each a Db.open of its own, the first on a new session, which reads its window, the second at once,
 * warm, which plans nothing, so it sent no probe: the window's read is an unnamed statement, planned at each run. Then the proxy freezes the session's link, the case
 * moves the pool's clock past the window (standingClock, the clock the layer and every call read), the session's
 * backend is terminated, which the client never hears, and the link answers the
 * client's next bytes with a reset. The third call is answered as a call on a live session is: the pool probed the
 * silent session, which failed before anything of the call was sent, closed it and opened another, so no call answers
 * commitUnknown or transport; the proxy reset one connection and the pool opened two.
 *
 * Heard, the link is never frozen and the clock never moves: the backend's FATAL 57P01 and its close reach the client
 * as it sits idle, and once the client has closed its end too (the proxy's link gone), the third call is answered as on
 * a live session: pg's Pool dropped the closed client, and the pool opened one session in its place, before anything of
 * the call was sent; nothing was reset.
 */
export const runReap = (
	taken: SubstrateCase<Generated>,
	{ program, hearing }: Reap,
	c: Case<ReapFeature>
) =>
	Effect.gen(function* () {
		const o = yield* openedIn(Notes, {}, warmInstall, taken)
		const substrate = taken.substrate
		for (const setting of [...tracked, ...keepalives]) {
			yield* substrate.admin.query(
				`ALTER DATABASE ${quoteIdent(substrate.database)} SET ${setting}`,
				[]
			)
		}
		const statistics = yield* openSession(substrate.cluster, {
			database: pgCluster.owner,
			credentials: substrate.owner,
			label: "statement statistics"
		})
		const role = o.installed.as(o.server).role
		const plans = Effect.map(
			statistics.values(
				"SELECT coalesce(sum(s.plans), 0)::int8 FROM public.pg_stat_statements AS s JOIN pg_catalog.pg_database AS d ON d.oid = s.dbid WHERE d.datname = $1::text",
				[substrate.database]
			),
			(rows) => Number(rows[0]?.[0])
		)
		const backends = Effect.map(
			substrate.admin.queryValues(
				"SELECT a.pid::text FROM pg_catalog.pg_stat_activity AS a WHERE a.datname = $1::text AND a.usename = $2::text",
				[substrate.database, role]
			),
			(rows) => Arr.map(rows, (row) => String(row[0]))
		)
		const connection = clusterConnection(
			o.installed.cluster,
			o.installed.database,
			o.installed.as(o.server).password
		)
		const { proxy, port } = yield* proxyFor(connection.transport.host, connection.transport.port)
		const { clock, advance } = standingClock()
		const context = yield* sourcedDbLayer(o.installed, {
			...connection,
			transport: { ...connection.transport, host: "127.0.0.1", port },
			pool: poolHolding(o.served.login, 1),
			login: o.served.login
		}).pipe(Layer.build, Effect.provideService(Clock.Clock, clock))
		const call = (round: number) =>
			Effect.provideContext(
				Effect.gen(function* () {
					const db = yield* Db.open(o.served.login.roles.app, {})
					switch (program) {
						case "put":
							return yield* Effect.map(
								db.workload.put.once({
									params: {},
									facts: { put: { Note: [{ id: 1, n: round }] } }
								}),
								(outcome) => outcome._tag
							)
						case "read":
							return yield* Effect.map(
								db.workload.read.once({ params: { id: 1 }, facts: {} }),
								(rows) => String([...rows].length)
							)
					}
				}).pipe(Effect.provideService(Clock.Clock, clock)),
				context
			)
		yield* call(1)
		const planned = yield* plans
		yield* call(2)
		assert.equal(
			(yield* plans) - planned,
			0,
			"the warm call planned nothing, so it sent no probe, the window's read an unnamed statement planned at each run"
		)
		const [first, ...others] = yield* backends
		assert.ok(first !== undefined && others.length === 0, "one session of the login stands")
		if (hearing === "unheard") {
			proxy.freeze()
			advance(Duration.millis(reapWindowMs))
		}
		yield* substrate.admin.query(`GRANT ${quoteIdent(role)} TO CURRENT_USER WITH INHERIT TRUE`, [])
		const [ended] = yield* substrate.admin.queryValues(
			"SELECT pg_catalog.pg_terminate_backend($1::int4, $2::int8)",
			[Number(first), String(testExitWait)]
		)
		assert.equal(ended?.[0], true, `the session's backend exited, ${hearing} by its client`)
		if (hearing === "unheard") {
			proxy.kill()
		} else {
			yield* until(Effect.sync(() => proxy.links.size === 0))
		}
		const third = yield* Effect.result(call(3))
		assert.ok(
			Result.isSuccess(third),
			`the call after its session's server ended it is answered as on a live session, not ${Result.isFailure(third) ? Formatter.format(third.failure) : ""}`
		)
		assert.equal(
			proxy.resets,
			hearing === "unheard" ? 1 : 0,
			"the probe met the dead connection's reset where its end went unheard, and nothing was reset where it was heard"
		)
		assert.equal(proxy.opened, 2, "the pool opened one session in the dead one's place")
		const now = yield* backends
		assert.ok(now.length === 1 && now[0] !== first, "the call ran on a new backend")
		c.note(`${program} after its session's server ended it ${hearing}`)
	})

/**
 * A case of the share property: the layer's pool, kept as one of `instances` processes of the login or closing, and the
 * width of the one burst its requests come in, past the pool's share of the login's connections.
 */
type Share =
	| { readonly kind: "kept"; readonly instances: number; readonly width: number }
	| { readonly kind: "closing"; readonly width: number }

/** What a share case reaches: a kept pool's share, by the sessions it is, or a closing pool's. */
export type ShareFeature =
	| "a kept pool of one session"
	| "a kept pool of two sessions"
	| "a kept pool of three sessions"
	| "a kept pool of four sessions"
	| "a closing pool"

/**
 * The instances a kept pool states, over the template's login of 1,000 connections (served-login.ts fullVersion), each
 * a share ⌊1000 ÷ instances⌋ of one, two, three and four sessions: 300 divides 1,000 with a remainder, so its share is
 * the floor, three, where a share rounded up would be four.
 */
const shareInstances = [1000, 500, 300, 250] as const

export const shareGen: Gen<Share> = (source) =>
	source.draw(
		element<Share>([
			...Arr.map(shareInstances, (instances): Share => ({
				kind: "kept",
				instances,
				width: Math.floor(1000 / instances) + 2
			})),
			{ kind: "closing", width: 3 }
		])
	)

/**
 * A share case's closing pool's idleSessionTimeout: past the case's whole burst, so no session it opened closes before
 * the burst's last put.
 */
const shareIdleMs = 600_000

/**
 * One share case on a fresh clone: the login's CONNECTION LIMIT, as the server holds it, is the `connections` the login's
 * served file carries; the login's layer is built with the case's pool over a transport that counts its sockets; and a
 * burst of the case's width, past the pool's share, every request a Db.open of its own and a put, at once. Every request
 * answers, the burst past the share waiting for a session; and the pool opened exactly its share of sessions, never more:
 * a kept pool's ⌊connections ÷ instances⌋, a closing pool's one.
 */
export const runShare = (taken: SubstrateCase<Generated>, share: Share, c: Case<ShareFeature>) =>
	Effect.gen(function* () {
		const o = yield* openedIn(Notes, {}, warmInstall, taken)
		const substrate = taken.substrate
		const credentials = o.installed.as(o.server)
		const catalog = yield* openSession(substrate.cluster, {
			database: pgCluster.owner,
			credentials: substrate.owner,
			label: "the login's connection limit"
		})
		const installed = yield* catalog.values(
			"SELECT r.rolconnlimit::text FROM pg_catalog.pg_roles AS r WHERE r.rolname = $1::text",
			[credentials.role]
		)
		const connections = o.served.login.file.connections.count
		assert.deepEqual(
			installed,
			[[String(connections)]],
			"the login's CONNECTION LIMIT is the connections its served file carries"
		)
		const sockets = { opened: 0, closed: 0 }
		const connection = clusterConnection(
			o.installed.cluster,
			o.installed.database,
			credentials.password
		)
		const most = share.kind === "kept" ? Math.floor(connections / share.instances) : 1
		const context = yield* Layer.build(
			sourcedDbLayer(o.installed, {
				...connection,
				transport: countedTransport(connection.transport, sockets),
				pool:
					share.kind === "kept"
						? { kind: "kept", instances: share.instances }
						: { kind: "closing", attach: () => undefined, idleSessionTimeout: shareIdleMs },
				login: o.served.login
			})
		)
		const outcomes = yield* Effect.all(
			Array.from({ length: share.width }, (_, i) =>
				Effect.provideContext(
					Effect.gen(function* () {
						const db = yield* Db.open(o.served.login.roles.app, {})
						return yield* writeAnswerOf(
							db.workload.put.once({ params: {}, facts: { put: { Note: [{ id: i + 1, n: 0 }] } } })
						)
					}),
					context
				)
			),
			{ concurrency: "unbounded" }
		)
		assert.ok(
			Arr.every(outcomes, (outcome) => outcome._tag === "accepted"),
			`every one of the burst's ${share.width} puts is accepted: ${Formatter.format(outcomes)}`
		)
		assert.ok(
			sockets.opened === most,
			`a pool whose share of ${connections} connections is ${most} opened ${sockets.opened} sessions for ${share.width} puts at once`
		)
		c.note(
			share.kind === "closing"
				? "a closing pool"
				: most === 1
					? "a kept pool of one session"
					: most === 2
						? "a kept pool of two sessions"
						: most === 3
							? "a kept pool of three sessions"
							: "a kept pool of four sessions"
		)
	})

/**
 * How a closing pool's instance spends its session's idle time: `running`, its process up and its timers firing; or
 * `frozen`, as a serverless platform freezes an instance between requests, sending and reading nothing.
 */
type Instance = "running" | "frozen"

export type IdleCloseFeature =
	| "a running instance's idle session closed"
	| "a frozen instance's idle session ended by its server"

export const idleCloseGen: Gen<Instance> = element<Instance>(["running", "frozen"])

/**
 * The idleSessionTimeout of an idle-close case's closing pool: long enough that no call's own round trips leave its
 * session idle that long, short enough to wait out.
 */
const idleCloseMs = 1000

/**
 * One idle-close case on a fresh clone, as a serverless instance serves it: the login's layer built once with a closing
 * pool of `idleCloseMs` over a proxy (FreezingProxy), its attach keeping the pool pg hands it, and a put on a new
 * session. The pool told pg's Pool its idle timeout, the session's reap window, which its server reports as that
 * idle_session_timeout, the lesser of it and the keepalive's (Linux's 7,875 s): what Vercel's attachDatabasePool keeps
 * the process up for past each release. Then the session sits idle:
 *
 * - running, the proxy forwarding, until the login has no backend and the proxy's link is gone: whichever end's timer
 *   fired first closed it, both at the pool's idleSessionTimeout;
 * - frozen, the proxy passing nothing either way from the moment the put answered, so the server hears nothing of the
 *   client, its close included: until the login has no backend, which only the server's idle_session_timeout, the
 *   startup option the pool's sessions carry, ends (its keepalive would wait 7,875 s), and the proxy read the server's
 *   end of the link.
 *
 * At most one backend of the login stands for the instance at any look, and a put after either end is answered as on a
 * live session, on a new backend, the pool having opened a second connection.
 */
export const runIdleClose = (
	taken: SubstrateCase<Generated>,
	instance: Instance,
	c: Case<IdleCloseFeature>
) =>
	Effect.gen(function* () {
		const o = yield* openedIn(Notes, {}, warmInstall, taken)
		const substrate = taken.substrate
		const role = o.installed.as(o.server).role
		const backends = Effect.map(
			substrate.admin.queryValues(
				"SELECT a.pid::text FROM pg_catalog.pg_stat_activity AS a WHERE a.datname = $1::text AND a.usename = $2::text",
				[substrate.database, role]
			),
			(rows) => Arr.map(rows, (row) => String(row[0]))
		)
		const connection = clusterConnection(
			o.installed.cluster,
			o.installed.database,
			o.installed.as(o.server).password
		)
		const { proxy, port } = yield* proxyFor(connection.transport.host, connection.transport.port)
		const attached: Array<AttachedPool> = []
		const context = yield* Layer.build(
			sourcedDbLayer(o.installed, {
				...connection,
				transport: { ...connection.transport, host: "127.0.0.1", port },
				pool: {
					kind: "closing",
					attach: (pool) => {
						attached.push(pool)
					},
					idleSessionTimeout: idleCloseMs
				},
				login: o.served.login
			})
		)
		const put = (round: number) =>
			Effect.provideContext(
				Effect.gen(function* () {
					const db = yield* Db.open(o.served.login.roles.app, {})
					return yield* writeAnswerOf(
						db.workload.put.once({ params: {}, facts: { put: { Note: [{ id: 1, n: round }] } } })
					)
				}),
				context
			)
		const first = yield* put(1)
		if (instance === "frozen") {
			proxy.suspend()
		}
		assert.equal(first._tag, "accepted", "the first put is accepted")
		const [pool, ...more] = attached
		assert.ok(pool !== undefined && more.length === 0, "the layer's pool is attached once")
		assert.equal(
			pool.options.idleTimeoutMillis,
			idleCloseMs,
			"pg's Pool closes an idle session after the pool's idleSessionTimeout, the reap window its server reports"
		)
		const [standing, ...others] = yield* backends
		assert.ok(standing !== undefined && others.length === 0, "one backend of the login stands")
		yield* until(
			backends.pipe(
				Effect.map((now) => {
					assert.ok(
						now.length <= 1,
						`at most one backend of the login stands: ${Arr.join(now, ", ")}`
					)
					return (
						now.length === 0 &&
						(instance === "running" ? proxy.links.size === 0 : proxy.serverEnded === 1)
					)
				})
			)
		)
		const second = yield* put(2)
		assert.equal(second._tag, "accepted", `the put after the idle session ended is accepted`)
		const now = yield* backends
		assert.ok(
			now.length === 1 && now[0] !== standing,
			`the put ran on a new backend: ${Arr.join(now, ", ")}`
		)
		assert.equal(proxy.opened, 2, "the pool opened one connection in the ended one's place")
		c.note(
			instance === "running"
				? "a running instance's idle session closed"
				: "a frozen instance's idle session ended by its server"
		)
	})
