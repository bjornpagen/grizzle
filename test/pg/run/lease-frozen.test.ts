/**
 * Frozen instances on PostgreSQL 19: N instances of a deployment, each a Node process over the runtime's NodeDb on a
 * Freezable host (lease.instance.ts), share one login whose CONNECTION LIMIT is L < N, and F of them are frozen
 * (SIGSTOP, as a platform freezes an instance between requests). The bound first principles give: the sessions a login
 * needs are its calls in flight, so with no call in flight it holds none, frozen instances included, and a call waits
 * for a session only while L others are in flight. Per drawn (N, L, F):
 * - all N call at once, each holding its session for H: every call leases within its deadline (ceil(N/L) rounds of H,
 *   and a refused call's pause, which is at most the time it has already waited, so at most as long again);
 * - with no call in flight the role holds no session on the server, before and after F instances are frozen;
 * - with F frozen, the N - F live instances call at once, twice, every call within its deadline under the limit;
 * - thawed (SIGCONT), each frozen instance calls again and leases as any other.
 * The bug it holds (metis on PlanetScale, 13 and 14 Dec 2026): pools sized to one instance's share of a login kept their
 * sessions idle, and frozen Vercel instances kept theirs indefinitely (ClientRead), so other instances' calls timed out
 * at acquire while the server had room. lease.test.ts holds the same budget in one process, through real calls.
 *
 * @unit the runtime's session leasing across processes (packages/run/src/lessor.ts, layers.ts)
 * @scope one database of the test cluster and one login role made for the case, its CONNECTION LIMIT the case's L
 */
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { awaitFact } from "@bjornpagen/testing/fact"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, Queue, Random, Stream } from "effect"
import { ChildProcess } from "effect/process"
import * as Pg from "pg"
import { answeredText } from "#test/pg/run/lease.instance.ts"
import { type Answered, readAnswered } from "#test/pg/run/lines.ts"

const templateBudgetMillis = 30_000

const installFile = new URL("../../../packages/run/test/fixtures/web.install.sql", import.meta.url)
	.pathname

/** The instance's module, under the checkout (Checkout.dir, so a kill's mutant on disk is what an instance runs). */
const instanceFile = "test/pg/run/lease.instance.ts"

const installed = Template.database({
	declaredIn: import.meta,
	name: "web-lease-frozen",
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

/** A drawn deployment: its instances, the login's connection limit, and how many instances freeze. */
interface Shape {
	readonly instances: number
	readonly limit: number
	readonly frozen: number
}

const shapes: ReadonlyArray<Shape> & Readonly<{ 0: Shape }> = [
	{ instances: 6, limit: 2, frozen: 3 },
	{ instances: 8, limit: 3, frozen: 5 }
]

/** How long each call holds its session. */
const holdMillis = 200

/** One answer of an instance read back, or the case's failure naming the line. */
const answerOf = (text: string): Effect.Effect<Answered> =>
	Effect.sync(() => {
		const read = readAnswered(text)
		return read.tag === "Read" ? read.value : assert.fail(read.why)
	})

/** A running instance: its index among the deployment's, its signals, and its calls, answered in order. */
interface Instance {
	readonly index: number
	readonly signal: (signal: "SIGSTOP" | "SIGCONT") => Effect.Effect<void>
	readonly call: (deadlineMillis: number) => Effect.Effect<Answered>
}

/**
 * Starts instance `index` over the case's login, for the scope: its calls go a line each to its standard input, and
 * each answer it writes is decoded, recorded in `seen` and handed to the call waiting for it. A call of an instance
 * that has exited answers Failed with its exit code and what it wrote to its standard error, so no call waits on a dead
 * instance and the failure names which one died and why.
 */
const started = (
	checkout: string,
	env: Readonly<Record<string, string>>,
	role: string,
	index: number,
	seen: Array<Answered>
) =>
	Effect.gen(function* () {
		const handle = yield* ChildProcess.make(process.execPath, [`${checkout}/${instanceFile}`], {
			cwd: checkout,
			env: { ...env, LEASE_INSTANCE: String(index) },
			extendEnv: true,
			stderr: "pipe",
			killSignal: "SIGKILL"
		})
		const errors: Array<string> = []
		yield* handle.stderr.pipe(
			Stream.decodeText,
			Stream.runForEach((text) => Effect.sync(() => errors.push(text))),
			Effect.orDie,
			Effect.forkScoped
		)
		const exited = handle.exitCode.pipe(
			Effect.orDie,
			Effect.map((code): Answered => ({
				_tag: "Failed",
				instance: index,
				role,
				slot: { _tag: "NoSession" },
				detail: `the instance exited ${String(code)}: ${Arr.join(errors, "")}`
			}))
		)
		const lines = yield* Queue.unbounded<string>()
		const answers = yield* Queue.unbounded<Answered>()
		yield* Stream.fromQueue(lines).pipe(
			Stream.encodeText,
			Stream.run(handle.stdin),
			Effect.orDie,
			Effect.forkScoped
		)
		yield* handle.stdout.pipe(
			Stream.decodeText,
			Stream.splitLines,
			Stream.mapEffect(answerOf),
			Stream.runForEach((answered) =>
				Effect.sync(() => seen.push(answered)).pipe(Effect.andThen(Queue.offer(answers, answered)))
			),
			Effect.orDie,
			Effect.forkScoped
		)
		return {
			index,
			/** A signal, not a kill: ChildProcessHandle.kill waits for the process to exit, which a stopped one never does. */
			signal: (signal) => Effect.sync(() => process.kill(handle.pid, signal)),
			call: (deadlineMillis) =>
				Queue.offer(lines, `${String(holdMillis)} ${String(deadlineMillis)}\n`).pipe(
					Effect.andThen(Effect.raceFirst(Queue.take(answers), exited))
				)
		} satisfies Instance
	})

/** A session of the role the server holds: its backend and the state pg_stat_activity reports. */
interface Held {
	readonly pid: number
	readonly state: string
}

/**
 * The role's sessions the server holds now: uninterruptible from its send to its answer, since a pg Client cannot cancel
 * a query it sent, and a timeout that gave up on it early would let the next look start while it still runs.
 */
const sessionsOf = (admin: Pg.Client, role: string): Effect.Effect<ReadonlyArray<Held>> =>
	Effect.promise(() =>
		admin.query<{ pid: number; state: string }>(
			"SELECT pid, coalesce(state, '') AS state FROM pg_catalog.pg_stat_activity WHERE usename = $1 ORDER BY pid",
			[role]
		)
	).pipe(
		Effect.uninterruptible,
		Effect.map((r) => Arr.map(r.rows, (row) => ({ pid: row.pid, state: row.state })))
	)

/**
 * The fact that the server holds no session of the role: looked at back to back until it holds (a backend leaves
 * pg_stat_activity just after its client's Terminate), by no timer; a session held for good is the case's hang guard's
 * to report.
 */
const noSessions = (admin: Pg.Client, role: string): Effect.Effect<void> =>
	awaitFact(
		sessionsOf(admin, role).pipe(
			Effect.map((held) => (held.length === 0 ? Option.some(undefined) : Option.none()))
		)
	)

/** Every call of `instances` at once: their answers. */
const together = (
	instances: ReadonlyArray<Instance>,
	deadline: number
): Effect.Effect<ReadonlyArray<Answered>> =>
	Effect.forEach(instances, (i) => i.call(deadline), { concurrency: "unbounded" })

/** Holds that every call ran and leased within its deadline, naming the instance, role and slot of any that did not. */
const allRan = (answers: ReadonlyArray<Answered>, deadline: number, what: string): void => {
	for (const a of answers) {
		assert.ok(
			a._tag === "Ran",
			`${what}: every call leases within its deadline of ${String(deadline)} ms: ${answeredText(a)}`
		)
	}
}

/** N processes over one login of limit L: every call leases within its deadline, and a frozen one holds nothing. */
export const everyCallLeasesWithinItsDeadlineAndAFrozenInstanceHoldsNoSession = property.exhaust(
	finite((source) => source.draw(element(shapes))),
	{
		needs: { checkout: Checkout.dir, db: Database.fresh(installed) },
		situations: [],
		check:
			({ checkout, db }) =>
			(shape) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const member = clone.member
						assert.equal(member.tls.kind, "tls", "the test cluster serves TLS")
						const ca = member.tls.kind === "tls" ? member.tls.ca : ""
						const drawn = yield* Random.nextIntBetween(0, Number.MAX_SAFE_INTEGER)
						const role = `l_frozen_${String(drawn)}`
						const admin = yield* Effect.acquireRelease(
							Effect.gen(function* () {
								const client = new Pg.Client({
									host: member.socket,
									port: member.port,
									user: bootstrapSuperuser(),
									database: clone.name
								})
								yield* Effect.promise(() => client.connect())
								yield* Effect.promise(() =>
									client.query(
										`CREATE ROLE "${role}" LOGIN PASSWORD 'lease' CONNECTION LIMIT ${String(shape.limit)}`
									)
								)
								return client
							}),
							(client) =>
								Effect.promise(() =>
									client.query(
										"SELECT pg_catalog.pg_terminate_backend(pid) FROM pg_catalog.pg_stat_activity WHERE usename = $1",
										[role]
									)
								).pipe(
									Effect.andThen(
										Effect.promise(() => client.query(`DROP ROLE IF EXISTS "${role}"`))
									),
									Effect.andThen(Effect.promise(() => client.end()))
								)
						)
						const seen: Array<Answered> = []
						const env = {
							LEASE_PORT: String(member.port),
							LEASE_DATABASE: clone.name,
							LEASE_ROLE: role,
							LEASE_PASSWORD: "lease",
							LEASE_CA: ca
						}
						const dir = yield* checkout
						const instances = yield* Effect.forEach(
							Array.from({ length: shape.instances }, (_, i) => i),
							(index) => started(dir, env, role, index, seen)
						)
						const rounds = Math.ceil(shape.instances / shape.limit)
						const deadline = 4 * rounds * holdMillis
						const atOnce = yield* together(instances, deadline)
						allRan(atOnce, deadline, "all at once")
						yield* noSessions(admin, role)
						const frozen = Arr.take(instances, shape.frozen)
						const live = Arr.drop(instances, shape.frozen)
						yield* Effect.forEach(frozen, (i) => i.signal("SIGSTOP"), { discard: true })
						yield* noSessions(admin, role)
						const beside = yield* together(live, deadline)
						allRan(beside, deadline, "live beside frozen")
						const besideAgain = yield* together(live, deadline)
						allRan(besideAgain, deadline, "live beside frozen, again")
						yield* Effect.forEach(frozen, (i) => i.signal("SIGCONT"), { discard: true })
						const thawed = yield* together(frozen, deadline)
						allRan(thawed, deadline, "thawed")
						yield* noSessions(admin, role)
					})
				),
		show: (shape) =>
			`${String(shape.instances)} instances, limit ${String(shape.limit)}, ${String(shape.frozen)} frozen`,
		oracle: {
			kind: "specification",
			name: "PostgreSQL 19's per-role CONNECTION LIMIT (53300) and pg_stat_activity: a login's sessions are its calls in flight"
		},
		box: "lessor.ts and layers.ts's NodeDb on a Freezable host, N processes over one login on PostgreSQL 19, F frozen",
		kept: [],
		kills: [
			{
				file: "packages/run/src/lessor.ts",
				original:
					'\t\tif (closed || policy.kind === "none" || policy.maxIdle <= 0 || policy.idleMillis <= 0) {\n\t\t\topener.end(client)\n\t\t\treturn\n\t\t}',
				replacement:
					'\t\tif (closed || policy.kind === "none" || policy.maxIdle <= 0 || policy.idleMillis <= 0) {\n\t\t\treturn\n\t\t}',
				why: "A session whose call ended on a Freezable host would stay open with no one to take it: a frozen instance would hold it."
			},
			{
				file: "packages/run/src/lessor.ts",
				original: "Duration.millis(took + draw * Math.max(0, waited - took))",
				replacement: "Duration.millis(took + 10_000)",
				why: "A call refused for the budget would sleep far past the moment a session frees, so past its deadline."
			}
		]
	}
)
