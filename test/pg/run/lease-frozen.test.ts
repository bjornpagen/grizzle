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
import { type ChildProcess, spawn } from "node:child_process"
import { createInterface } from "node:readline"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem } from "effect"
import * as Pg from "pg"
import type { Answered } from "#test/pg/run/lease.instance.ts"

const templateBudgetMillis = 30_000

const installFile = new URL("../../../packages/run/test/fixtures/web.install.sql", import.meta.url)
	.pathname

const instanceFile = new URL("./lease.instance.ts", import.meta.url).pathname

const repoRoot = new URL("../../../", import.meta.url).pathname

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

const shapes: ReadonlyArray<Shape> = [
	{ instances: 6, limit: 2, frozen: 3 },
	{ instances: 8, limit: 3, frozen: 5 }
]

/** How long each call holds its session. */
const holdMillis = 200

/** A running instance: its process and its calls, answered in order. */
interface Instance {
	readonly process: ChildProcess
	readonly call: (deadlineMillis: number) => Promise<Answered>
}

/** Starts an instance over the case's login. */
const started = (env: Readonly<Record<string, string>>): Instance => {
	const child = spawn(process.execPath, [instanceFile], {
		cwd: repoRoot,
		env: { ...process.env, ...env },
		stdio: ["pipe", "pipe", "inherit"]
	})
	const waiting: Array<(answered: Answered) => void> = []
	if (child.stdout !== null) {
		createInterface({ input: child.stdout }).on("line", (line) => {
			const parsed: Answered = JSON.parse(line)
			waiting.shift()?.(parsed)
		})
	}
	return {
		process: child,
		call: (deadlineMillis) =>
			new Promise((resolve) => {
				waiting.push(resolve)
				child.stdin?.write(`${String(holdMillis)} ${String(deadlineMillis)}\n`)
			})
	}
}

/** The role's sessions the server holds now. */
const sessionsOf = (admin: Pg.Client, role: string): Promise<number> =>
	admin
		.query<{ n: string }>(
			"SELECT count(*)::text AS n FROM pg_catalog.pg_stat_activity WHERE usename = $1",
			[role]
		)
		.then((r) => Number(r.rows[0]?.n ?? "-1"))

/**
 * The role's sessions once every ended one has left the server: polled until none remains or `within` passes (a
 * backend leaves pg_stat_activity just after its client's Terminate), answering the last count.
 */
const settledSessions = async (admin: Pg.Client, role: string, within: number): Promise<number> => {
	const until = performance.now() + within
	for (;;) {
		const n = await sessionsOf(admin, role)
		if (n === 0 || performance.now() > until) {
			return n
		}
		await new Promise((resolve) => setTimeout(resolve, 10))
	}
}

/** Every call of `instances` at once: their answers. */
const together = (
	instances: ReadonlyArray<Instance>,
	deadline: number
): Promise<ReadonlyArray<Answered>> => Promise.all(Arr.map(instances, (i) => i.call(deadline)))

const allRan = (answers: ReadonlyArray<Answered>, deadline: number, what: string): void => {
	for (const a of answers) {
		assert.ok(a.tag === "Ran", `${what}: every call leases within its deadline: ${JSON.stringify(a)}`)
		if (a.tag === "Ran") {
			assert.ok(a.leaseMillis <= deadline, `${what}: a lease of ${String(a.leaseMillis)} ms`)
		}
	}
}

/** N processes over one login of limit L: every call leases within its deadline, and a frozen one holds nothing. */
export const everyCallLeasesWithinItsDeadlineAndAFrozenInstanceHoldsNoSession = property.exhaust(
	finite((source) => source.draw(element(shapes))),
	{
		needs: { db: Database.fresh(installed) },
		situations: [],
		check:
			({ db }) =>
			(shape) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const member = clone.member
						assert.equal(member.tls.kind, "tls", "the test cluster serves TLS")
						const ca = member.tls.kind === "tls" ? member.tls.ca : ""
						const role = `frozen_${clone.name}`.slice(0, 63)
						const admin = yield* Effect.acquireRelease(
							Effect.promise(async () => {
								const client = new Pg.Client({
									host: member.socket,
									port: member.port,
									user: bootstrapSuperuser(),
									database: clone.name
								})
								await client.connect()
								await client.query(
									`CREATE ROLE "${role}" LOGIN PASSWORD 'lease' CONNECTION LIMIT ${String(shape.limit)}`
								)
								return client
							}),
							(client) =>
								Effect.promise(async () => {
									await client.query(
										"SELECT pg_catalog.pg_terminate_backend(pid) FROM pg_catalog.pg_stat_activity WHERE usename = $1",
										[role]
									)
									await client.query(`DROP ROLE IF EXISTS "${role}"`)
									await client.end()
								})
						)
						const env = {
							LEASE_PORT: String(member.port),
							LEASE_DATABASE: clone.name,
							LEASE_ROLE: role,
							LEASE_PASSWORD: "lease",
							LEASE_CA: ca
						}
						const instances = yield* Effect.acquireRelease(
							Effect.sync(() => Arr.makeBy(shape.instances, () => started(env))),
							(all) =>
								Effect.sync(() => {
									for (const i of all) {
										i.process.kill("SIGCONT")
										i.process.kill("SIGKILL")
									}
								})
						)
						const rounds = Math.ceil(shape.instances / shape.limit)
						const deadline = 4 * rounds * holdMillis
						const settle = rounds * holdMillis
						allRan(
							yield* Effect.promise(() => together(instances, deadline)),
							deadline,
							"all at once"
						)
						assert.equal(
							yield* Effect.promise(() => settledSessions(admin, role, settle)),
							0,
							"no call in flight: the role holds no session"
						)
						const frozen = Arr.take(instances, shape.frozen)
						const live = Arr.drop(instances, shape.frozen)
						for (const i of frozen) {
							i.process.kill("SIGSTOP")
						}
						assert.equal(
							yield* Effect.promise(() => settledSessions(admin, role, settle)),
							0,
							"frozen instances hold no session"
						)
						allRan(
							yield* Effect.promise(() => together(live, deadline)),
							deadline,
							"live beside frozen"
						)
						allRan(
							yield* Effect.promise(() => together(live, deadline)),
							deadline,
							"live beside frozen, again"
						)
						for (const i of frozen) {
							i.process.kill("SIGCONT")
						}
						allRan(yield* Effect.promise(() => together(frozen, deadline)), deadline, "thawed")
						assert.equal(
							yield* Effect.promise(() => settledSessions(admin, role, settle)),
							0,
							"after every call: the role holds no session"
						)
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
				original: "\t\topener.end(client)\n\t}\n\t/**\n\t * One opening.",
				replacement: "\t}\n\t/**\n\t * One opening.",
				why: "A session whose call ended would stay open with no one to take it: a frozen instance would hold it."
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
