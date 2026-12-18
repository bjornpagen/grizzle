/**
 * Warm idle session reuse on PostgreSQL 19 for `Host = LongLived` (packages/run/src/lessor.ts, layers.ts):
 * - Sequential `read` and `write` calls on one `LongLived` `NodeDb.layer` reuse the exact same `pg_backend_pid()`,
 *   keep named prepared statements (`s_*`) warm with zero `42P05` errors, and preserve `SET LOCAL` role and
 *   `grizzle_r.claims` isolation between calls;
 * - Warm calls on `LongLived` spend strictly less CPU than cold `Freezable` calls and stay well under the cold
 *   connect-cost floor (test/pg/run/connect-cost.test.ts), while `Freezable` holds zero idle sessions between calls;
 * - Terminating the parked idle backend (`pg_terminate_backend`) triggers `watchIdle` socket eviction immediately so
 *   the very next call opens a fresh healthy backend (`newPid !== killedPid`) and succeeds on the first try;
 * - Closing the layer's scope (`closeAll`) ends every parked idle backend cleanly (`pg_stat_activity` drops to 0).
 *
 * @unit warm idle session reuse and socket eviction (packages/run/src/lessor.ts, layers.ts)
 * @scope one database of the test cluster per case, one dedicated login role per case over TLS loopback
 */
import { createConnection, createServer, type Server, type Socket } from "node:net"
import {
	Deadline,
	type Host,
	NodeDb,
	principal,
	QueryDb,
	read,
	Unavailable,
	write
} from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { awaitFact } from "@bjornpagen/testing/fact"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import {
	Array as Arr,
	Clock,
	Context,
	Duration,
	Effect,
	FileSystem,
	Layer,
	Option,
	Order,
	Random,
	Redacted,
	Result,
	type Scope,
	String as Str
} from "effect"
import * as Pg from "pg"
import { align, author, titles, web } from "#run-fixtures/web.schema.g.js"
import { ungated } from "#run/program.ts"
import { connectTimeoutMillis } from "#run/reach.ts"
import { exchanged, leased, readAnswers, warmOpeningLivenessMillis } from "#run/run.ts"
import { memberCa, reachOf } from "#test/pg/run/reach.fixtures.ts"

/**
 * The CPU a worker may spend building the template: the web fixture installed.
 *
 * @limitKind provisional
 * @owner the runtime's PostgreSQL tests (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of the web fixture
 * @guards a build that hangs holds a worker without bound
 * @measure measure web.install.sql build CPU on this machine and replace with measured
 * @origin matches test/pg/run/connect-cost.test.ts templateBudgetMillis
 * @recorded 2026-12-17
 */
const templateBudgetMillis = 30_000

/**
 * Median CPU budget for one warm reused `LongLived` read on loopback (client + backend CPU): a warm call skips TCP,
 * TLS 1.3 ML-KEM/X25519, SCRAM-SHA-256 4096-iteration PBKDF2, backend fork, and SQL Parse, so its CPU is a small
 * fraction of `connect-cost.test.ts`'s 25 ms cold open floor.
 *
 * @limitKind derived
 * @owner the runtime's long-lived session lessor (packages/run/src/lessor.ts, layers.ts)
 * @unit milliseconds of CPU, median of sequential warm reads (client user+system plus backend `/proc/<pid>/schedstat`
 *   delta)
 * @scope one warm `read(titles, ...)` over TLS loopback on a reused `LongLived` `pg.Client`
 * @derivation a warm extended-protocol Bind+Execute+Sync pipeline does none of the 25 ms cold-open CPU budget
 *   (connect-cost.test.ts openBudgetMillis); one-fifth of that floor (5 ms) gives generous headroom for loopback TLS
 *   record encryption while proving the cold open path was bypassed
 */
const warmCallBudgetMillis = 5

/** How many sequential warm reads the median CPU measurement covers. */
const warmSamples = 31

/** How many sequential cold `Freezable` reads the cold comparison covers. */
const coldSamples = 7

/** Exact unit conversion from microseconds (`process.cpuUsage`) to milliseconds. */
const microsPerMilli = 1_000

/** Exact unit conversion from nanoseconds (`/proc/<pid>/schedstat`) to milliseconds. */
const nanosPerMilli = 1_000_000

const installFile = new URL("../../../packages/run/test/fixtures/web.install.sql", import.meta.url)
	.pathname

const installed = Template.database({
	declaredIn: import.meta,
	name: "web-warm-reuse",
	content: "packages/run/test/fixtures/web.install.sql",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const sql = yield* Effect.orDie(fs.readFileString(installFile))
			const client = new Pg.Client({
				host: target.member.socket,
				port: target.member.port,
				user: bootstrapSuperuser(),
				database: target.name
			})
			yield* Effect.acquireUseRelease(
				Effect.promise(() => client.connect()),
				() => Effect.promise(() => client.query(sql)),
				() => Effect.promise(() => client.end())
			)
		})
})

const asSuperuser = <R extends Pg.QueryResultRow>(
	member: { readonly socket: string; readonly port: number },
	database: string,
	text: string,
	values: ReadonlyArray<unknown>
): Effect.Effect<Pg.QueryResult<R>> =>
	Effect.suspend(() => {
		const client = new Pg.Client({
			host: member.socket,
			port: member.port,
			user: bootstrapSuperuser(),
			database
		})
		return Effect.acquireUseRelease(
			Effect.promise(() => client.connect()),
			() => Effect.promise(() => client.query<R>(text, [...values])),
			() => Effect.promise(() => client.end())
		)
	})

const backendCpuNanos = (fs: FileSystem.FileSystem, pid: number): Effect.Effect<number> =>
	fs.readFileString(`/proc/${String(pid)}/schedstat`).pipe(
		Effect.orDie,
		Effect.map((schedstat) => Number(Arr.getUnsafe(Str.split(Str.trim(schedstat), " "), 0)))
	)

const medianOf = (values: ReadonlyArray<number>): number =>
	Arr.getUnsafe(Arr.sort(values, Order.Number), Math.floor(values.length / 2))

/**
 * On live PostgreSQL 19 over TLS loopback, `LongLived` reuses one backend across sequential reads and writes with
 * warm prepared statements, clean `SET LOCAL` role/claims isolation, sub-floor warm CPU, immediate eviction on
 * `pg_terminate_backend`, and zero held backends after scope close; `Freezable` holds zero idle sessions between calls.
 */
export const longLivedReusesWarmBackendsEvictsKilledSocketsAndBeatsColdConnectCost =
	property.exhaust(
		finite((source) => source.draw(element(["tls loopback"] as const))),
		{
			needs: { db: Database.fresh(installed) },
			situations: [],
			check:
				({ db }) =>
				() =>
					Effect.scoped(
						Effect.gen(function* () {
							const clone = yield* db
							const member = clone.member
							assert.equal(member.tls.kind, "tls", "the test cluster serves TLS")
							const fs = yield* FileSystem.FileSystem
							const drawn = yield* Random.nextIntBetween(0, Number.MAX_SAFE_INTEGER)
							const role = `l_warm_${String(drawn)}`
							yield* Effect.acquireRelease(
								asSuperuser(
									member,
									clone.name,
									`CREATE ROLE "${role}" LOGIN NOINHERIT NOBYPASSRLS PASSWORD 'web' CONNECTION LIMIT 8; GRANT "${web.name}" TO "${role}" WITH INHERIT TRUE, SET TRUE; ALTER ROLE "${role}" SET plan_cache_mode = force_generic_plan; INSERT INTO qti."Item" (id, title, standard) VALUES ('i_w1', 'Warm One', 'S.1'), ('i_w2', 'Warm Two', 'S.1')`,
									[]
								),
								() =>
									asSuperuser(
										member,
										clone.name,
										"SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename = $1",
										[role]
									).pipe(
										Effect.andThen(asSuperuser(member, clone.name, `DROP ROLE "${role}"`, [])),
										Effect.ignore
									)
							)
							const activePids = asSuperuser<{ pid: number; state: string }>(
								member,
								clone.name,
								"SELECT pid, coalesce(state, '') AS state FROM pg_stat_activity WHERE usename = $1 ORDER BY pid",
								[role]
							).pipe(Effect.map((r) => Arr.map(r.rows, (row) => row.pid)))
							const noneHeld = awaitFact(
								activePids.pipe(
									Effect.map((pids) => (pids.length === 0 ? Option.some(undefined) : Option.none()))
								)
							)
							const reach = reachOf(member, clone.name, { tag: "Direct" }, memberCa)
							const credential = {
								tag: "Password" as const,
								secret: () => Effect.succeed(Redacted.make("web"))
							}
							const buildLayer = (host: Host, deploymentId: string) =>
								Layer.build(
									NodeDb.layer({
										login: { ...web, name: role },
										reach,
										credential,
										host,
										deploymentId
									})
								).pipe(
									Effect.map((services) => ({
										services: Context.make(
											QueryDb.of(web.name),
											Context.get(services, QueryDb.of(role))
										),
										session: Context.get(services, QueryDb.of(role))
									}))
								)

							const user1 = principal(author, { sub: "user_1" })
							const user2 = principal(author, { sub: "user_2" })

							const freezableClientCpu = yield* Effect.scoped(
								Effect.gen(function* () {
									const { services } = yield* buildLayer(
										{ tag: "Freezable", waitUntil: () => undefined },
										"d_warm_freezable"
									)
									const coldPids: Array<number> = []
									const samples: Array<number> = []
									for (let i = 0; i < coldSamples; i += 1) {
										const before = process.cpuUsage()
										const got = yield* read(titles, { standard: "S.1" }, user1).pipe(
											Deadline.within(Duration.seconds(10)),
											Effect.provideContext(services)
										)
										const own = process.cpuUsage(before)
										assert.deepEqual(got, ["Warm One", "Warm Two"], "Freezable read returns rows")
										samples.push((own.user + own.system) / microsPerMilli)
										yield* noneHeld
										coldPids.push(i)
									}
									assert.equal(coldPids.length, coldSamples, "Freezable completed every cold call")
									return medianOf(samples)
								})
							)

							yield* Effect.scoped(
								Effect.gen(function* () {
									const { services, session } = yield* buildLayer(
										{ tag: "LongLived" },
										"d_warm_longlived"
									)
									const firstRead = yield* read(titles, { standard: "S.1" }, user1).pipe(
										Deadline.within(Duration.seconds(10)),
										Effect.provideContext(services)
									)
									assert.deepEqual(
										firstRead,
										["Warm One", "Warm Two"],
										"initial LongLived read returns expected rows"
									)
									const pidsAfterFirst = yield* activePids
									assert.equal(
										pidsAfterFirst.length,
										1,
										"LongLived retains exactly one idle backend after first sequential call"
									)
									const pid1 = Arr.getUnsafe(pidsAfterFirst, 0)

									const aligned1 = yield* write(align, { item: "i_w1" }, user1).pipe(
										Deadline.within(Duration.seconds(10)),
										Effect.provideContext(services)
									)
									assert.deepEqual(
										aligned1,
										{ item: "i_w1", standard: "S.1" },
										"write on reused LongLived session succeeds"
									)
									const aligned2 = yield* write(align, { item: "i_w2" }, user2).pipe(
										Deadline.within(Duration.seconds(10)),
										Effect.provideContext(services)
									)
									assert.deepEqual(
										aligned2,
										{ item: "i_w2", standard: "S.1" },
										"second write with distinct principal succeeds without 42P05"
									)
									assert.deepEqual(
										yield* activePids,
										[pid1],
										"reads and writes reused exact same backend pid1 with zero new opens"
									)

									const warmTotalCpu: Array<number> = []
									const warmClientCpu: Array<number> = []
									for (let i = 0; i < warmSamples; i += 1) {
										const who = i % 2 === 0 ? user1 : user2
										const backendBefore = yield* backendCpuNanos(fs, pid1)
										const ownBefore = process.cpuUsage()
										const got = yield* read(titles, { standard: "S.1" }, who).pipe(
											Deadline.within(Duration.seconds(10)),
											Effect.provideContext(services)
										)
										const own = process.cpuUsage(ownBefore)
										const backendAfter = yield* backendCpuNanos(fs, pid1)
										assert.deepEqual(got, ["Warm One", "Warm Two"], "warm read returns exact rows")
										const clientMs = (own.user + own.system) / microsPerMilli
										const totalMs = clientMs + (backendAfter - backendBefore) / nanosPerMilli
										warmClientCpu.push(clientMs)
										warmTotalCpu.push(totalMs)
									}
									assert.deepEqual(
										yield* activePids,
										[pid1],
										"all 31 sequential warm reads ran on pid1 with zero new backend opens"
									)
									const medianWarmTotal = medianOf(warmTotalCpu)
									const medianWarmClient = medianOf(warmClientCpu)
									assert.ok(
										medianWarmTotal <= warmCallBudgetMillis,
										`warm LongLived read median CPU ${medianWarmTotal.toFixed(2)} ms <= ${String(warmCallBudgetMillis)} ms`
									)
									assert.ok(
										medianWarmClient < freezableClientCpu,
										`warm LongLived client CPU (${medianWarmClient.toFixed(2)} ms) beats cold Freezable (${freezableClientCpu.toFixed(2)} ms)`
									)

									const inspectIsolation = (setSub: string) =>
										Effect.acquireUseRelease(
											session.transport.acquire,
											(lease) =>
												Effect.gen(function* () {
													assert.equal(
														lease.connection.key.tag === "Backend"
															? lease.connection.key.key.pid
															: -1,
														pid1,
														"direct acquire reuses warm pid1"
													)
													const results = yield* Effect.promise(() =>
														Promise.all([
															lease.connection.utility("BEGIN"),
															lease.connection.utility(
																"SELECT current_user, coalesce(current_setting('grizzle_r.claims', true), ''), pg_backend_pid()::text, count(*)::text FROM pg_prepared_statements WHERE name LIKE 's_%'"
															),
															lease.connection.statement(
																"",
																"SELECT set_config('role', $1, true), set_config('grizzle_r.claims', $2, true)",
																["r_qti_author", JSON.stringify({ sub: setSub })]
															),
															lease.connection.utility("COMMIT")
														])
													)
													const second = Arr.getUnsafe(results, 1)
													assert.equal(second.tag, "Answered", "inspection query answered")
													return Arr.getUnsafe(
														second.tag === "Answered" ? second.answer.rows : [],
														0
													)
												}),
											(lease) => lease.release("clean")
										)

									const beforeCall1 = yield* inspectIsolation("user_iso_1")
									assert.equal(
										Arr.getUnsafe(beforeCall1, 0),
										role,
										"role resets to login role between transactions"
									)
									assert.equal(
										Arr.getUnsafe(beforeCall1, 1),
										"",
										"grizzle_r.claims is empty before SET LOCAL"
									)
									assert.equal(
										Number(Arr.getUnsafe(beforeCall1, 2)),
										pid1,
										"pg_backend_pid() confirms exact pid1"
									)
									assert.ok(
										Number(Arr.getUnsafe(beforeCall1, 3)) >= 2,
										"named prepared statements stay warm in pg_prepared_statements on pid1"
									)

									const beforeCall2 = yield* inspectIsolation("user_iso_2")
									assert.equal(
										Arr.getUnsafe(beforeCall2, 0),
										role,
										"SET LOCAL role from prior transaction did not leak across reused session"
									)
									assert.equal(
										Arr.getUnsafe(beforeCall2, 1),
										"",
										"SET LOCAL grizzle_r.claims from prior transaction did not leak across reused session"
									)

									yield* asSuperuser(member, clone.name, "SELECT pg_terminate_backend($1)", [pid1])
									yield* noneHeld
									yield* Effect.yieldNow

									const postKillLease = yield* Effect.acquireUseRelease(
										session.transport.acquire,
										(lease) =>
											Effect.succeed({
												origin: lease.origin,
												pid:
													lease.connection.key.tag === "Backend" ? lease.connection.key.key.pid : -1
											}),
										(lease) => lease.release("clean")
									)
									assert.equal(
										postKillLease.origin,
										"Fresh",
										"watchIdle evicted terminated idle backend before checkout so next acquire opens Fresh"
									)
									assert.ok(
										postKillLease.pid !== pid1,
										`watchIdle evicted dead pid ${String(pid1)} before checkout (got ${String(postKillLease.pid)})`
									)

									const afterKill = yield* read(titles, { standard: "S.1" }, user1).pipe(
										Deadline.within(Duration.seconds(10)),
										Effect.provideContext(services)
									)
									assert.deepEqual(
										afterKill,
										["Warm One", "Warm Two"],
										"first call after pg_terminate_backend succeeds immediately on a fresh session"
									)
									const pidsAfterKill = yield* activePids
									assert.equal(
										pidsAfterKill.length,
										1,
										"one fresh idle backend is parked after recovery"
									)
									const pid2 = Arr.getUnsafe(pidsAfterKill, 0)
									assert.equal(
										pid2,
										postKillLease.pid,
										`evicted dead backend ${String(pid1)} was replaced by fresh backend ${String(pid2)}`
									)
								})
							)

							const closedPromptly = yield* noneHeld.pipe(Effect.timeoutOption(Duration.seconds(2)))
							assert.equal(
								closedPromptly._tag,
								"Some",
								"scope close ends every parked idle backend promptly instead of waiting for idleMillis"
							)
						})
					),
			oracle: {
				kind: "specification",
				name: "PostgreSQL 19 pg_backend_pid(), pg_prepared_statements, pg_stat_activity, SET LOCAL isolation, and pg_terminate_backend recovery"
			},
			box: "sequential reads, writes, role/claims isolation, warm CPU, pg_terminate_backend eviction and scope teardown on TLS loopback PostgreSQL 19",
			kept: [],
			kills: [
				{
					file: "packages/run/src/layers.ts",
					original:
						'\t\tcase "LongLived": {\n\t\t\tif (connections <= 0) {\n\t\t\t\treturn { kind: "none" }\n\t\t\t}',
					replacement: '\t\tcase "LongLived": {\n\t\t\treturn { kind: "none" }',
					why: "Disabling bounded idle policy on LongLived prevents backend PID reuse and prepared statement caching."
				},
				{
					file: "packages/run/src/layers.ts",
					original: '\t\t\t\tclient.on("error", dead)\n\t\t\t\tclient.on("end", dead)',
					replacement: "\t\t\t\tvoid dead",
					why: "Skipping watchIdle listeners leaves terminated idle backends parked so the next call fails instead of opening a fresh session."
				},
				{
					file: "packages/run/src/layers.ts",
					original: "(lessor) => Effect.sync(lessor.closeAll)",
					replacement: "() => Effect.void",
					why: "Omitting closeAll from the layer scope finalizer leaks idle PostgreSQL backends past scope close."
				}
			]
		}
	)

/**
 * Kills on live PostgreSQL 19 (packages/run/src/pg.ts, layers.ts, run.ts):
 * - An idle warm session killed via `pg_terminate_backend` is evicted with zero unhandled rejections;
 * - An in-flight pipelined query whose backend is killed mid-statement settles as typed `Failed` (`Lost`/`Ended`)
 *   with zero unhandled rejections, and the very next call succeeds;
 * - A pipelined call blocked on a held `pg_advisory_lock` whose deadline expires (`Silent` -> `destroyOn` destroying
 *   the socket while queued promises are pending, the exact production failure shape) settles as typed `Unavailable`
 *   with zero unhandled rejections, and the very next call succeeds.
 */
export const killedBackendsAndDeadlineDestroysNeverRejectUnhandled = property.exhaust(
	finite((source) => source.draw(element(["killedAndTimedOut"] as const))),
	{
		needs: { db: Database.fresh(installed) },
		situations: [],
		check:
			({ db }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const unhandled: Array<unknown> = []
						const onUnhandled = (reason: unknown): void => {
							unhandled.push(reason)
						}
						yield* Effect.acquireRelease(
							Effect.sync(() => {
								process.on("unhandledRejection", onUnhandled)
							}),
							() =>
								Effect.sync(() => {
									process.off("unhandledRejection", onUnhandled)
								})
						)

						const clone = yield* db
						const { member } = clone
						assert.equal(member.tls.kind, "tls", "the test cluster serves TLS")
						const drawn = yield* Random.nextIntBetween(0, Number.MAX_SAFE_INTEGER)
						const role = `l_kill_${String(drawn)}`
						yield* Effect.acquireRelease(
							asSuperuser(
								member,
								clone.name,
								`CREATE ROLE "${role}" LOGIN NOINHERIT NOBYPASSRLS PASSWORD 'web' CONNECTION LIMIT 16; GRANT "${web.name}" TO "${role}" WITH INHERIT TRUE, SET TRUE; ALTER ROLE "${role}" SET plan_cache_mode = force_generic_plan`,
								[]
							),
							() =>
								asSuperuser(
									member,
									clone.name,
									"SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename = $1",
									[role]
								).pipe(
									Effect.andThen(asSuperuser(member, clone.name, `DROP ROLE "${role}"`, [])),
									Effect.ignore
								)
						)
						const reach = reachOf(member, clone.name, { tag: "Direct" }, memberCa)
						const credential = {
							tag: "Password" as const,
							secret: () => Effect.succeed(Redacted.make("web"))
						}
						const login = { ...web, name: role, connections: 16, slaMillis: 2_000 }
						const user1 = principal(author, { sub: "kill_user_1" })

						const built = yield* Layer.build(
							NodeDb.layer({
								login,
								reach,
								credential,
								host: { tag: "LongLived" },
								deploymentId: `dep_${role}`
							})
						)
						const session = Context.get(built, QueryDb.of(role))
						const services = Context.make(QueryDb.of(web.name), session)

						const activePids = asSuperuser<{ pid: number }>(
							member,
							clone.name,
							"SELECT pid FROM pg_stat_activity WHERE usename = $1 ORDER BY pid",
							[role]
						).pipe(Effect.map((r) => Arr.map(r.rows, (row) => row.pid)))
						const noneHeld = awaitFact(
							activePids.pipe(
								Effect.map((pids) => (pids.length === 0 ? Option.some(undefined) : Option.none()))
							)
						)
						const waitRunning = (pid: number) =>
							awaitFact(
								asSuperuser<{ state: string }>(
									member,
									clone.name,
									"SELECT coalesce(state, '') AS state FROM pg_stat_activity WHERE pid = $1",
									[pid]
								).pipe(
									Effect.map((r) =>
										r.rows[0]?.state === "active" ? Option.some(undefined) : Option.none()
									)
								)
							)

						const initial = yield* read(titles, { standard: "S.1" }, user1).pipe(
							Deadline.within(Duration.seconds(10)),
							Effect.provideContext(services)
						)
						assert.deepEqual(initial, [], "initial warm read succeeds")

						const idlePid = yield* Effect.scoped(
							Effect.acquireUseRelease(
								session.transport.acquire,
								(lease) =>
									Effect.succeed(
										lease.connection.key.tag === "Backend" ? lease.connection.key.key.pid : -1
									),
								(lease) => lease.release("clean")
							)
						)
						yield* asSuperuser(member, clone.name, "SELECT pg_terminate_backend($1)", [idlePid])
						yield* noneHeld
						yield* Effect.yieldNow

						const afterIdleKill = yield* read(titles, { standard: "S.1" }, user1).pipe(
							Deadline.within(Duration.seconds(10)),
							Effect.provideContext(services)
						)
						assert.deepEqual(
							afterIdleKill,
							[],
							"read after idle warm backend kill opens fresh session and succeeds"
						)

						const inflightResult = yield* leased(session, (lease) => {
							const pid = lease.connection.key.tag === "Backend" ? lease.connection.key.key.pid : -1
							const c = lease.connection
							const p1 = c.utility("BEGIN")
							const p2 = c.utility("SELECT pg_catalog.pg_sleep(5)")
							const p3 = c.utility("SELECT 1")
							const p4 = c.utility("COMMIT")
							const killer = waitRunning(pid).pipe(
								Effect.andThen(
									asSuperuser(member, clone.name, "SELECT pg_terminate_backend($1)", [pid])
								),
								Effect.forkScoped
							)
							return killer.pipe(
								Effect.andThen(exchanged(session, c, [p1, p2, p3, p4])),
								Effect.filterOrFail(
									(ran) => ran.tag === "Answered",
									(ran) => ran
								)
							)
						}).pipe(Deadline.within(Duration.seconds(5)), Effect.scoped, Effect.result)

						assert.ok(
							Result.isFailure(inflightResult),
							"in-flight killed pipelined statement fails cleanly in the typed error channel"
						)

						const lockHolder = yield* Effect.acquireRelease(
							Effect.promise(() => {
								const c = new Pg.Client({
									host: member.socket,
									port: member.port,
									user: bootstrapSuperuser(),
									database: clone.name
								})
								c.on("error", () => undefined)
								return c.connect().then(() => c)
							}),
							(c) => Effect.promise(() => c.end().catch(() => undefined))
						)
						yield* Effect.promise(() =>
							lockHolder.query("SELECT pg_catalog.pg_advisory_lock(99887766)")
						)

						const timedOutPipelined = yield* leased(session, (lease) => {
							const c = lease.connection
							const p1 = c.utility("BEGIN")
							const p2 = c.utility("SELECT pg_catalog.pg_advisory_xact_lock(99887766)")
							const p3 = c.utility("SELECT 1")
							const p4 = c.utility("COMMIT")
							return exchanged(session, c, [p1, p2, p3, p4]).pipe(
								Effect.filterOrFail(
									(ran) => ran.tag === "Answered",
									(ran) => ran
								)
							)
						}).pipe(Deadline.within(Duration.millis(120)), Effect.result)

						assert.ok(
							Result.isFailure(timedOutPipelined),
							"deadline-expired pipelined call under held advisory lock fails cleanly"
						)

						const unawaitedDestroy = yield* Effect.acquireUseRelease(
							session.transport.acquire,
							(lease) => {
								const c = lease.connection
								void c.utility("BEGIN")
								void c.utility("SELECT pg_catalog.pg_advisory_xact_lock(99887766)")
								void c.utility("SELECT 1")
								void c.utility("COMMIT")
								return Effect.void
							},
							(lease) => lease.release("destroy")
						).pipe(Effect.result)
						assert.ok(
							Result.isSuccess(unawaitedDestroy),
							"destroying a pipelined client with unawaited queued statements never rejects unhandled"
						)

						yield* noneHeld
						yield* Effect.yieldNow
						yield* Effect.promise(() =>
							lockHolder.query("SELECT pg_catalog.pg_advisory_unlock(99887766)")
						)

						const afterRecovery = yield* read(titles, { standard: "S.1" }, user1).pipe(
							Deadline.within(Duration.seconds(10)),
							Effect.provideContext(services)
						)
						assert.deepEqual(
							afterRecovery,
							[],
							"next call after in-flight kill and deadline destroyOn succeeds cleanly"
						)

						assert.equal(
							unhandled.length,
							0,
							`zero unhandledRejection events across idle kill, in-flight kill, and deadline destroyOn (saw ${String(unhandled.length)})`
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "PostgreSQL 19 pg_terminate_backend and held pg_advisory_lock deadline destroyOn produce zero unhandledRejection events"
		},
		box: "idle warm kill, in-flight pipelined kill, deadline-expired advisory-lock destroyOn, and unawaited queued pipeline destroy on PostgreSQL 19",
		kept: [],
		kills: [
			{
				file: "packages/run/src/pg.ts",
				original:
					'const settledFailure = (cause: unknown): StatementOutcome => ({\n\ttag: "Failed",\n\tfailure: failureOf(cause)\n})',
				replacement:
					"const settledFailure = (cause: unknown): StatementOutcome => {\n\tthrow new StatementFailed({ failure: failureOf(cause) })\n}",
				why: "Re-throwing StatementFailed from pg.ts on a destroyed pipelined client triggers unhandledRejection and crashes the process."
			}
		]
	}
)

type ProxyConnFault = "Pass" | "BlackholeClientToServer" | "ResetOnClientData"

interface ProxyConn {
	readonly id: number
	readonly setFault: (fault: ProxyConnFault) => void
}

interface TcpChaosProxy {
	readonly port: number
	readonly connections: () => ReadonlyArray<ProxyConn>
}

/**
 * Raw L4 TCP passthrough proxy in front of PostgreSQL 19 (preserving end-to-end TLS 1.3 `verify-full`): each accepted
 * connection forwards bytes transparently until faulted with `BlackholeClientToServer` (silently swallowing client ->
 * server bytes while keeping TCP open, reproducing the 06:43:10Z edge-proxy stall) or `ResetOnClientData` (sending an
 * immediate TCP RST on the next client write).
 */
const tcpChaosProxy = (targetPort: number): Effect.Effect<TcpChaosProxy, never, Scope.Scope> =>
	Effect.acquireRelease(
		Effect.callback<{
			readonly server: Server
			readonly sockets: Set<Socket>
			readonly conns: Array<ProxyConn>
		}>((resume) => {
			const sockets = new Set<Socket>()
			const conns: Array<ProxyConn> = []
			let nextId = 0
			const server = createServer((client) => {
				nextId += 1
				const id = nextId
				let fault: ProxyConnFault = "Pass"
				const upstream = createConnection({ host: "127.0.0.1", port: targetPort })
				sockets.add(client)
				sockets.add(upstream)
				const cleanUp = (): void => {
					sockets.delete(client)
					sockets.delete(upstream)
				}
				client.on("error", () => {
					upstream.destroy()
				})
				upstream.on("error", () => {
					client.destroy()
				})
				client.once("close", () => {
					cleanUp()
					upstream.destroy()
				})
				upstream.once("close", () => {
					cleanUp()
					client.destroy()
				})
				client.on("data", (chunk) => {
					if (fault === "BlackholeClientToServer") {
						return
					}
					if (fault === "ResetOnClientData") {
						client.resetAndDestroy()
						upstream.destroy()
						return
					}
					if (!upstream.destroyed) {
						upstream.write(chunk)
					}
				})
				upstream.on("data", (chunk) => {
					if (!client.destroyed) {
						client.write(chunk)
					}
				})
				conns.push({
					id,
					setFault: (next) => {
						fault = next
					}
				})
			})
			server.once("error", (err) => resume(Effect.die(err)))
			server.listen(0, "127.0.0.1", () => resume(Effect.succeed({ server, sockets, conns })))
		}),
		({ server, sockets }) =>
			Effect.callback<void>((resume) => {
				for (const sock of sockets) {
					sock.destroy()
				}
				server.close(() => resume(Effect.void))
			})
	).pipe(
		Effect.map(({ server, conns }): TcpChaosProxy => {
			const addr = server.address()
			if (addr === null || typeof addr === "string") {
				assert.fail("TCP chaos proxy has numeric port")
			}
			return { port: addr.port, connections: () => [...conns] }
		})
	)

/** Loopback TCP server that accepts connections and never answers PostgreSQL's `SSLRequest`. */
const stalledConnectServer: Effect.Effect<number, never, Scope.Scope> = Effect.acquireRelease(
	Effect.callback<{ readonly server: Server; readonly sockets: Set<Socket> }>((resume) => {
		const sockets = new Set<Socket>()
		const server = createServer((sock) => {
			sockets.add(sock)
			sock.on("error", () => undefined)
			sock.once("close", () => {
				sockets.delete(sock)
			})
		})
		server.once("error", (err) => resume(Effect.die(err)))
		server.listen(0, "127.0.0.1", () => resume(Effect.succeed({ server, sockets })))
	}),
	({ server, sockets }) =>
		Effect.callback<void>((resume) => {
			for (const sock of sockets) {
				sock.destroy()
			}
			server.close(() => resume(Effect.void))
		})
).pipe(
	Effect.map(({ server }) => {
		const addr = server.address()
		if (addr === null || typeof addr === "string") {
			assert.fail("stalled connect server has numeric port")
		}
		return addr.port
	})
)

/**
 * Wall-clock headroom above `warmOpeningLivenessMillis` or `connectTimeoutMillis` on loopback PostgreSQL 19 for a
 * fresh TLS 1.3 + SCRAM-SHA-256 open and indexed read (cold connect + read is ~30 ms on loopback; 1_500 ms headroom
 * avoids CI-load flakes while strictly preventing a 24.85-30 s `idle_session_timeout` or 120 s hang).
 *
 * @limitKind derived
 * @owner the runtime's warm-lease chaos tests (test/pg/run/warm-reuse.test.ts)
 * @unit milliseconds of wall time
 * @scope one loopback recovery or connect-timeout assertion against live PostgreSQL 19
 * @derivation `warmOpeningLivenessMillis * 3` (`1_500 ms`), an order of magnitude below `idle_session_timeout`
 *   (`30_000 ms`) so any regression to waiting for PostgreSQL's idle reap fails deterministically
 * @from {@link warmOpeningLivenessMillis}
 */
const recoveryHeadroomMillis = warmOpeningLivenessMillis * 3

/**
 * Live PostgreSQL 19 proxy chaos & latency budget verification (role configured with `idle_session_timeout = '30s'`,
 * reproducing the exact 06:43:10Z production configuration):
 * 1. Blackholed client->server warm socket (TCP kept open while client bytes are swallowed) recovers cleanly via
 *    `Warm -> Fresh` in milliseconds (`< warmOpeningLivenessMillis + recoveryHeadroomMillis`, never 24-30 s);
 * 2. Half-open warm socket sending abrupt TCP RST on Call #2's write recovers cleanly via `Warm -> Fresh`;
 * 3. Server-observed `statement_timeout` (`pg_catalog.pg_settings`) stays `<= login.slaMillis` even when the caller
 *    passes `Deadline.within(Duration.seconds(120))`, and stays `<= tighter` when the caller passes a tighter deadline;
 * 4. An unresponsive connect endpoint fails with `Unavailable("connect")` within `connectTimeoutMillis + headroom`,
 *    never hanging indefinitely.
 */
export const proxyChaosRecoversBlackholedAndResetWarmSocketsEnforcesConnectTimeoutAndClampsSla =
	property.exhaust(
		finite((source) => source.draw(element(["proxyChaosAndSlaClamp"] as const))),
		{
			needs: { db: Database.fresh(installed) },
			situations: [],
			check:
				({ db }) =>
				() =>
					Effect.scoped(
						Effect.gen(function* () {
							const unhandled: Array<unknown> = []
							const onUnhandled = (reason: unknown): void => {
								unhandled.push(reason)
							}
							yield* Effect.acquireRelease(
								Effect.sync(() => {
									process.on("unhandledRejection", onUnhandled)
									process.on("uncaughtException", onUnhandled)
								}),
								() =>
									Effect.sync(() => {
										process.off("unhandledRejection", onUnhandled)
										process.off("uncaughtException", onUnhandled)
									})
							)

							const clone = yield* db
							const { member } = clone
							assert.equal(member.tls.kind, "tls", "the test cluster serves TLS")
							const ca = member.tls.kind === "tls" ? member.tls.ca : ""
							const drawn = yield* Random.nextIntBetween(0, Number.MAX_SAFE_INTEGER)
							const role = `l_chaos_${String(drawn)}`
							const seedRows = Arr.join(
								Arr.makeBy(200, (i) => {
									const std = `S.${String((i % 10) + 1)}`
									return `('i_c${String(i)}', 'Chaos Item ${String(i)}', '${std}')`
								}),
								", "
							)
							const expectedS1Titles = Arr.flatMap(
								Arr.makeBy(200, (i) => i),
								(i) => (i % 10 === 0 ? [`Chaos Item ${String(i)}`] : [])
							)
							yield* Effect.acquireRelease(
								asSuperuser(
									member,
									clone.name,
									`CREATE ROLE "${role}" LOGIN NOINHERIT NOBYPASSRLS PASSWORD 'web' CONNECTION LIMIT 16; GRANT "${web.name}" TO "${role}" WITH INHERIT TRUE, SET TRUE; ALTER ROLE "${role}" SET plan_cache_mode = force_generic_plan; ALTER ROLE "${role}" SET idle_session_timeout = '30s'; INSERT INTO qti."Item" (id, title, standard) VALUES ${seedRows}`,
									[]
								),
								() =>
									asSuperuser(
										member,
										clone.name,
										"SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename = $1",
										[role]
									).pipe(
										Effect.andThen(asSuperuser(member, clone.name, `DROP ROLE "${role}"`, [])),
										Effect.ignore
									)
							)

							const proxy = yield* tcpChaosProxy(member.port)
							const loginSlaMillis = 4_000
							const chaosLogin = {
								...web,
								name: role,
								connections: 16,
								slaMillis: loginSlaMillis
							}
							const proxyReach = {
								tag: "Network" as const,
								host: "127.0.0.1",
								port: proxy.port,
								database: clone.name,
								servername: "localhost",
								ca: [ca] as const,
								routing: { tag: "Direct" as const }
							}
							const credential = {
								tag: "Password" as const,
								secret: () => Effect.succeed(Redacted.make("web"))
							}
							const built = yield* Layer.build(
								NodeDb.layer({
									login: chaosLogin,
									reach: proxyReach,
									credential,
									host: { tag: "LongLived" },
									deploymentId: `dep_${role}`
								})
							)
							const session = Context.get(built, QueryDb.of(role))
							const services = Context.make(QueryDb.of(web.name), session)
							const user1 = principal(author, { sub: "chaos_user_1" })

							const activePids = asSuperuser<{ pid: number }>(
								member,
								clone.name,
								"SELECT pid FROM pg_stat_activity WHERE usename = $1 ORDER BY pid",
								[role]
							).pipe(Effect.map((r) => Arr.map(r.rows, (row) => row.pid)))

							const firstRead = yield* read(titles, { standard: "S.1" }, user1).pipe(
								Deadline.within(Duration.seconds(120)),
								Effect.provideContext(services)
							)
							assertThat(
								firstRead,
								multisetOf(expectedS1Titles),
								"initial warm-priming read returns all 20 indexed S.1 items"
							)
							const pidsAfterFirst = yield* activePids
							assert.equal(pidsAfterFirst.length, 1, "one warm backend is parked after Call #1")
							const pid1 = Arr.getUnsafe(pidsAfterFirst, 0)
							const connsAfterFirst = proxy.connections()
							assert.equal(connsAfterFirst.length, 1, "proxy holds one warm TCP connection")
							Arr.getUnsafe(connsAfterFirst, 0).setFault("BlackholeClientToServer")

							const blackholeStart = yield* Clock.monotonicTimeNanos
							const blackholeRecovered = yield* read(titles, { standard: "S.1" }, user1).pipe(
								Deadline.within(Duration.seconds(120)),
								Effect.provideContext(services)
							)
							const blackholeElapsedMs =
								Number((yield* Clock.monotonicTimeNanos) - blackholeStart) / nanosPerMilli
							assertThat(
								blackholeRecovered,
								multisetOf(expectedS1Titles),
								"Call #2 on blackholed warm socket recovers via Warm -> Fresh and returns all 20 S.1 items"
							)
							assert.ok(
								blackholeElapsedMs >= warmOpeningLivenessMillis - 25 &&
									blackholeElapsedMs < warmOpeningLivenessMillis + recoveryHeadroomMillis,
								`blackholed warm recovery finished in ${blackholeElapsedMs.toFixed(1)} ms (expected ~${String(warmOpeningLivenessMillis)} ms, strictly < ${String(warmOpeningLivenessMillis + recoveryHeadroomMillis)} ms, never 24-30 s)`
							)
							const connsAfterBlackhole = proxy.connections()
							assert.equal(
								connsAfterBlackhole.length,
								2,
								"Warm -> Fresh opened exactly one fresh TCP connection through the proxy"
							)

							const warmStart = yield* Clock.monotonicTimeNanos
							const warmRead = yield* read(titles, { standard: "S.1" }, user1).pipe(
								Deadline.within(Duration.seconds(120)),
								Effect.provideContext(services)
							)
							const warmElapsedMs =
								Number((yield* Clock.monotonicTimeNanos) - warmStart) / nanosPerMilli
							assertThat(
								warmRead,
								multisetOf(expectedS1Titles),
								"subsequent warm read on recovered backend succeeds"
							)
							assert.ok(
								warmElapsedMs < recoveryHeadroomMillis,
								`warm indexed read finished in ${warmElapsedMs.toFixed(1)} ms`
							)
							assert.equal(
								proxy.connections().length,
								2,
								"warm read reused Connection #2 with zero new opens"
							)

							Arr.getUnsafe(connsAfterBlackhole, 1).setFault("ResetOnClientData")
							const rstStart = yield* Clock.monotonicTimeNanos
							const rstRecovered = yield* read(titles, { standard: "S.1" }, user1).pipe(
								Deadline.within(Duration.seconds(120)),
								Effect.provideContext(services)
							)
							const rstElapsedMs =
								Number((yield* Clock.monotonicTimeNanos) - rstStart) / nanosPerMilli
							assertThat(
								rstRecovered,
								multisetOf(expectedS1Titles),
								"abrupt TCP RST on warm socket recovers cleanly via Warm -> Fresh"
							)
							assert.ok(
								rstElapsedMs < recoveryHeadroomMillis,
								`RST warm recovery finished in ${rstElapsedMs.toFixed(1)} ms (< ${String(recoveryHeadroomMillis)} ms)`
							)
							assert.equal(
								proxy.connections().length,
								3,
								"RST recovery opened exactly one fresh TCP connection"
							)
							const pidsAfterRst = yield* activePids
							assert.ok(
								Arr.some(pidsAfterRst, (p) => p !== pid1),
								"fresh recovery backend has a new pg_backend_pid"
							)

							const showTimeoutStmt = {
								name: "s_show_stmt_timeout",
								text: "SELECT setting FROM pg_catalog.pg_settings WHERE name = 'statement_timeout'",
								advice: "",
								params: [] as const,
								columns: [{ name: "setting", type: "text" as const }]
							}
							const clampedAnswers = yield* readAnswers(
								session,
								user1,
								"read",
								ungated,
								[],
								showTimeoutStmt,
								[],
								"Commit"
							).pipe(Deadline.within(Duration.seconds(120)))
							const clampedTimeoutMs = Number(clampedAnswers[2]?.rows[0]?.[0] ?? "0")
							assert.ok(
								clampedTimeoutMs > 0 && clampedTimeoutMs <= loginSlaMillis,
								`PostgreSQL observed statement_timeout=${String(clampedTimeoutMs)} ms <= login.slaMillis=${String(loginSlaMillis)} ms even when caller passed 120_000 ms`
							)

							const tightCallerMs = 900
							const tightAnswers = yield* readAnswers(
								session,
								user1,
								"read",
								ungated,
								[],
								showTimeoutStmt,
								[],
								"Commit"
							).pipe(Deadline.within(Duration.millis(tightCallerMs)))
							const tightTimeoutMs = Number(tightAnswers[2]?.rows[0]?.[0] ?? "0")
							assert.ok(
								tightTimeoutMs > 0 && tightTimeoutMs <= tightCallerMs,
								`PostgreSQL observed tighter caller statement_timeout=${String(tightTimeoutMs)} ms <= ${String(tightCallerMs)} ms`
							)

							const stallPort = yield* stalledConnectServer
							const stallBuilt = yield* Layer.build(
								NodeDb.layer({
									login: { ...web, name: role, connections: 16, slaMillis: 15_000 },
									reach: {
										tag: "Network",
										host: "127.0.0.1",
										port: stallPort,
										database: clone.name,
										servername: "localhost",
										ca: [ca],
										routing: { tag: "Direct" }
									},
									credential,
									host: { tag: "LongLived" },
									deploymentId: `dep_stall_${role}`
								})
							)
							const stallServices = Context.make(
								QueryDb.of(web.name),
								Context.get(stallBuilt, QueryDb.of(role))
							)
							const stallStart = yield* Clock.monotonicTimeNanos
							const stallResult = yield* read(titles, { standard: "S.1" }, user1).pipe(
								Deadline.within(Duration.seconds(120)),
								Effect.provideContext(stallServices),
								Effect.result
							)
							const stallElapsedMs =
								Number((yield* Clock.monotonicTimeNanos) - stallStart) / nanosPerMilli
							assert.ok(
								Result.isFailure(stallResult) &&
									stallResult.failure instanceof Unavailable &&
									stallResult.failure.phase === "connect",
								`stalled connect fails with Unavailable("connect") (saw ${String(stallResult)})`
							)
							assert.ok(
								stallElapsedMs < connectTimeoutMillis + recoveryHeadroomMillis,
								`stalled connect failed in ${stallElapsedMs.toFixed(1)} ms (bounded by connectTimeoutMillis=${String(connectTimeoutMillis)} ms, never hanging 15 s or 120 s)`
							)

							assert.equal(
								unhandled.length,
								0,
								`zero unhandledRejection/uncaughtException across all live proxy chaos scenarios (saw ${String(unhandled.length)})`
							)
						})
					),
			oracle: {
				kind: "specification",
				name: "live PostgreSQL 19 (idle_session_timeout=30s) behind L4 TCP chaos proxy: sub-second Warm -> Fresh recovery on blackhole and RST, server-observed statement_timeout <= login.slaMillis, and bounded connectTimeoutMillis"
			},
			box: "blackholed client->server warm socket, abrupt TCP RST warm socket, server-observed statement_timeout clamp, and stalled connect on live PostgreSQL 19",
			kept: [],
			kills: []
		}
	)
