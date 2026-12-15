/**
 * A den job's sessions and claims on PostgreSQL 19, run by den's own `work` (packages/run/src/den.ts) in N Node processes
 * of a deployment (den-lease.instance.ts, NodeDb on a Freezable host), over the flow den-lease.job.ts names (today the
 * stand-in den-job.install.sql and den-job.flow.ts; a real flow's emitted install SQL and Flow module replace it there),
 * each process's handler shaped like a real job's: outside work between its task's claim and its end. Four laws:
 * - frozen instances: under the login's declared CONNECTION LIMIT (a tight one below the processes, and the reader
 *   login's 48, the metis triage's observed 13 Dec 22:27Z), every pass works within its deadline, all at once, beside
 *   frozen (SIGSTOP) instances and after the thaw; a job holds a session exactly for its calls (none of its backends
 *   stands while its handler does its outside work); with no pass in flight the role holds no session, frozen
 *   instances included; every task ends done exactly once;
 * - a lost worker (SIGKILL in its handler): its claim expires and another worker completes the task, exactly once;
 * - a stale holder (SIGSTOP past its lease, resumed while another holds the task): its end changes nothing, and the
 *   holder's end stands;
 * - a duplicate wake (two workers at once on one task): one run, one end.
 * Each law's guard broken (the kills) turns it red.
 *
 * @unit the runtime's session leasing and den's claims across processes (packages/run/src/lessor.ts, den.ts)
 * @scope one database of the test cluster and one login role made for the case, its CONNECTION LIMIT the case's
 */
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import {
	Database,
	type PgMember,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import {
	Array as Arr,
	Duration,
	Effect,
	Fiber,
	FileSystem,
	Number as Num,
	Order,
	Queue,
	Random,
	Schedule,
	Schema,
	Semaphore,
	Stream,
	String as Str
} from "effect"
import { ChildProcess } from "effect/process"
import * as Pg from "pg"
import { type DenLine, DenLineJson } from "#test/pg/run/den-lease.instance.ts"
import {
	endedCount,
	installUrl,
	outputCount,
	seedOf,
	seedRootsOf
} from "#test/pg/run/den-lease.job.ts"

const templateBudgetMillis = 30_000

const webInstall = new URL("../../../packages/run/test/fixtures/web.install.sql", import.meta.url)
	.pathname

const instanceFile = new URL("./den-lease.instance.ts", import.meta.url).pathname

const repoRoot = new URL("../../../", import.meta.url).pathname

const installed = Template.database({
	declaredIn: import.meta,
	name: "web-den-lease",
	content: "packages/run/test/fixtures/web.install.sql test/pg/run/den-job.install.sql",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const web = yield* Effect.orDie(fs.readFileString(webInstall))
			const job = yield* Effect.orDie(fs.readFileString(installUrl.pathname))
			const client = new Pg.Client({
				host: target.member.socket,
				port: target.member.port,
				user: bootstrapSuperuser(),
				database: target.name
			})
			yield* Effect.acquireUseRelease(
				Effect.promise(() => client.connect()),
				() =>
					Effect.promise(() => client.query(web)).pipe(
						Effect.andThen(Effect.promise(() => client.query(job)))
					),
				() => Effect.promise(() => client.end())
			)
		})
})

/** Each program call's bound. */
const callMillis = 10_000
/** What of a claim's lease its end keeps. */
const headroomMillis = 100

/** The application_name an instance's sessions carry. */
const appOf = (index: number): string => `den_${String(index)}`

const decodeLine = Schema.decodeUnknownEffect(DenLineJson)

/** A pass's end as the instance answered it: its tasks' endings, or its failure. */
type Passed = Exclude<DenLine, { readonly _tag: "InHandler" }>

/** A running instance: its index, its signals, and its passes, answered in order. */
interface Instance {
	readonly index: number
	readonly signal: (signal: "SIGSTOP" | "SIGCONT" | "SIGKILL") => Effect.Effect<void>
	/**
	 * Sends a pass: `scope`'s tasks (`root:<root>` or `every`), worked until none is due or `deadline` cannot hold one
	 * more lease, each program call within `call`, its handler's outside work `outside`, its claims' lease `lease`.
	 */
	readonly send: (
		scope: string,
		deadline: number,
		call: number,
		outside: number,
		lease: number
	) => Effect.Effect<void>
	/** The next pass's answer; a pass of an instance that exited answers Failed with its exit and its standard error. */
	readonly answer: Effect.Effect<Passed>
}

/** The case's server-side state and what its instances said, shared by its steps. */
interface Case {
	readonly admin: Pg.Client
	/** One query of the admin client at a time: a pg Client runs its queries one after another, never two at once. */
	readonly adminTurn: Semaphore.Semaphore
	readonly role: string
	readonly env: Readonly<Record<string, string>>
	/** Every InHandler line, in order. */
	readonly inHandler: Array<{ readonly instance: number; readonly task: string }>
	/** Each look at the server while an instance's handler did its outside work: the instance's backends then. */
	readonly outside: Array<{ readonly instance: number; readonly held: ReadonlyArray<Held> }>
}

/** A session the server holds: its backend, its state and its application_name. */
interface Held {
	readonly pid: number
	readonly state: string
	readonly app: string
}

const heldText = (held: ReadonlyArray<Held>): string =>
	Arr.join(
		Arr.map(held, (h) => `backend pid ${String(h.pid)} (${h.state}, ${h.app})`),
		"; "
	)

/**
 * One query of the admin client, the only way the case reads it: under the client's turn, and uninterruptible from its
 * send to its answer. A pg Client cannot cancel a query it sent, so an interrupted waiter (a timeout's) that gave back the
 * turn early would let the next query start while the first still runs (pg's "client is already executing a query").
 */
const adminQuery = <R extends Pg.QueryResultRow>(
	c: Case,
	text: string,
	values: ReadonlyArray<unknown>
): Effect.Effect<Pg.QueryResult<R>> =>
	Effect.promise(() => c.admin.query<R>(text, [...values])).pipe(Effect.uninterruptible, Semaphore.withPermit(c.adminTurn))

/** The role's sessions the server holds now, of the application_names `apps` (every one when empty). */
const sessionsOf = (c: Case, apps: ReadonlyArray<string>): Effect.Effect<ReadonlyArray<Held>> =>
	adminQuery<{ pid: number; state: string; app: string }>(
		c,
		"SELECT pid, coalesce(state, '') AS state, application_name AS app FROM pg_catalog.pg_stat_activity WHERE usename = $1 AND (cardinality($2::text[]) = 0 OR application_name = ANY ($2::text[])) ORDER BY pid",
		[c.role, [...apps]]
	).pipe(
		Effect.map((r) => Arr.map(r.rows, (row) => ({ pid: row.pid, state: row.state, app: row.app })))
	)

/**
 * The sessions once every ended one has left the server: polled until none remains or `within` passes (a backend leaves
 * pg_stat_activity just after its client's Terminate), answering the last look.
 */
const settled = (
	c: Case,
	apps: ReadonlyArray<string>,
	within: number
): Effect.Effect<ReadonlyArray<Held>> =>
	sessionsOf(c, apps).pipe(
		Effect.repeat({
			schedule: Schedule.spaced(Duration.millis(10)),
			until: (held) => held.length === 0
		}),
		Effect.timeoutOrElse({ duration: Duration.millis(within), orElse: () => sessionsOf(c, apps) })
	)

/**
 * Starts instance `index` for the scope. Each InHandler line is recorded, and the server looked at for the instance's
 * backends while its handler does its outside work (for half of it, `outside / 2`): a job holds no session there.
 */
const started = (c: Case, index: number, outsideMillis: number) =>
	Effect.gen(function* () {
		const handle = yield* ChildProcess.make(process.execPath, [instanceFile], {
			cwd: repoRoot,
			env: { ...c.env, LEASE_INSTANCE: String(index), PGAPPNAME: appOf(index) },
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
		const lines = yield* Queue.unbounded<string>()
		const answers = yield* Queue.unbounded<Passed>()
		yield* Stream.fromQueue(lines).pipe(
			Stream.encodeText,
			Stream.run(handle.stdin),
			Effect.orDie,
			Effect.forkScoped
		)
		yield* handle.stdout.pipe(
			Stream.decodeText,
			Stream.splitLines,
			Stream.mapEffect((line) => decodeLine(line)),
			Stream.runForEach((line) => {
				if (line._tag !== "InHandler") {
					return Queue.offer(answers, line)
				}
				c.inHandler.push({ instance: line.instance, task: line.task })
				return settled(c, [appOf(index)], outsideMillis / 2).pipe(
					Effect.map((held) => c.outside.push({ instance: index, held })),
					Effect.forkScoped,
					Effect.asVoid
				)
			}),
			Effect.orDie,
			Effect.forkScoped
		)
		const exited = handle.exitCode.pipe(
			Effect.orDie,
			Effect.map((code): Passed => ({
				_tag: "Failed",
				instance: index,
				role: c.role,
				detail: `the instance exited ${String(code)}: ${Arr.join(errors, "")}`
			}))
		)
		return {
			index,
			// A signal, not a kill: ChildProcessHandle.kill waits for an exit a stopped process never makes.
			signal: (signal) => Effect.sync(() => process.kill(handle.pid, signal)),
			send: (scope, deadline, call, outside, lease) =>
				Queue.offer(
					lines,
					`${scope} ${String(deadline)} ${String(call)} ${String(outside)} ${String(lease)} ${String(headroomMillis)}\n`
				).pipe(Effect.asVoid),
			answer: Effect.raceFirst(Queue.take(answers), exited)
		} satisfies Instance
	})

/** A case: a login role of `limit` connections made for it (dropped after), its seeding run as a superuser. */
const caseOf = (
	clone: { readonly name: string; readonly member: PgMember },
	limit: number,
	seed: string
) =>
	Effect.gen(function* () {
		const member = clone.member
		assert.equal(member.tls.kind, "tls", "the test cluster serves TLS")
		const ca = member.tls.kind === "tls" ? member.tls.ca : ""
		const drawn = yield* Random.nextIntBetween(0, Number.MAX_SAFE_INTEGER)
		const role = `l_den_${String(drawn)}`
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
						`CREATE ROLE "${role}" LOGIN NOINHERIT NOBYPASSRLS PASSWORD 'lease' CONNECTION LIMIT ${String(limit)}; GRANT l_qti_web TO "${role}" WITH INHERIT TRUE, SET TRUE; ALTER ROLE "${role}" SET plan_cache_mode = force_generic_plan; ${seed}`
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
					Effect.andThen(Effect.promise(() => client.query(`DROP ROLE IF EXISTS "${role}"`))),
					Effect.andThen(Effect.promise(() => client.end()))
				)
		)
		const adminTurn = yield* Semaphore.make(1)
		const made: Case = {
			admin,
			adminTurn,
			role,
			env: {
				LEASE_PORT: String(member.port),
				LEASE_DATABASE: clone.name,
				LEASE_ROLE: role,
				LEASE_PASSWORD: "lease",
				LEASE_CA: ca
			},
			inHandler: [],
			outside: []
		}
		return made
	})

/** The rows den_job.ended holds as done. */
const doneCount = (c: Case): Effect.Effect<number> =>
	adminQuery<{ n: number }>(c, endedCount, []).pipe(Effect.map((r) => r.rows[0]?.n ?? -1))

/** A pass's text as a failure names it. */
const passedText = (p: Passed): string =>
	p._tag === "Worked"
		? `instance ${String(p.instance)} of role ${p.role}: ${Arr.join(p.ended, ", ")}`
		: `instance ${String(p.instance)} of role ${p.role} failed: ${p.detail}`

/** Holds that every pass worked one task to done, naming the instance and role of any that did not. */
const allDone = (passes: ReadonlyArray<Passed>, what: string): void => {
	for (const p of passes) {
		assert.ok(
			p._tag === "Worked" && p.ended.length === 1 && p.ended[0] === "done",
			`${what}: every pass works its task to done: ${passedText(p)}`
		)
	}
}

/** Holds that no instance held a session while its handler did its outside work. */
const noneOutside = (c: Case, what: string): void => {
	for (const o of c.outside) {
		assert.equal(
			o.held.length,
			0,
			`${what}: instance ${String(o.instance)} of role ${c.role} holds no session during its outside work, but holds ${heldText(o.held)}`
		)
	}
}

/** Holds that the role holds no session. */
const noneHeld = (held: ReadonlyArray<Held>, c: Case, what: string): void => {
	assert.equal(
		held.length,
		0,
		`${what}: role ${c.role} holds no session, but holds ${heldText(held)}`
	)
}

/** A pass's deadline: one lease and the calls around it. */
const passDeadline = (lease: number): number => lease + callMillis

/** Instance `index`'s member for round `round`, one task: a pass works its scope until none is due. */
const roundRoot = (index: number, round: number): string => `r${String(index)}_${String(round)}`

/** Every instance's pass at once over its own member of round `round`: their answers. */
const passes = (
	instances: ReadonlyArray<Instance>,
	round: number,
	outside: number,
	lease: number
) =>
	Effect.forEach(
		instances,
		(i) =>
			i
				.send(`root:${roundRoot(i.index, round)}`, passDeadline(lease), callMillis, outside, lease)
				.pipe(Effect.andThen(i.answer)),
		{ concurrency: "unbounded" }
	)

/** A drawn deployment: its instances, the login's declared CONNECTION LIMIT, how many freeze, and why that limit. */
interface Shape {
	readonly instances: number
	readonly limit: number
	readonly frozen: number
	readonly why: string
}

const shapes: ReadonlyArray<Shape> & Readonly<{ 0: Shape }> = [
	{ instances: 6, limit: 2, frozen: 3, why: "a limit below the processes" },
	{
		instances: 64,
		limit: 48,
		frozen: 16,
		why: "the reader login's 48, as metis's triage observed it (13 Dec 22:27Z, 48 of 48 sessions idle)"
	}
]

/** A frozen pass's handler outside work, and its claims' lease (past a pass's calls and its outside work). */
const frozenOutside = 400
const frozenLease = callMillis + frozenOutside * 2

/** Frozen instances: every pass within its deadline, sessions only for calls, none held frozen, each task once. */
export const aDenJobLeasesOnlyForItsCallsAndAFrozenInstanceHoldsNoSession = property.exhaust(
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
						const seed = Arr.join(
							Arr.flatMap(Arr.range(0, shape.instances - 1), (i) =>
								Arr.map(Arr.range(0, 2), (round) => `${seedOf(roundRoot(i, round), 1, 1)};`)
							),
							" "
						)
						const c = yield* caseOf(clone, shape.limit, seed)
						const instances = yield* Effect.forEach(Arr.range(0, shape.instances - 1), (index) =>
							started(c, index, frozenOutside)
						)
						const settle = callMillis
						const atOnce = yield* passes(instances, 0, frozenOutside, frozenLease)
						allDone(atOnce, "all at once")
						const idle = yield* settled(c, [], settle)
						noneHeld(idle, c, "no pass in flight")
						const frozen = Arr.take(instances, shape.frozen)
						const live = Arr.drop(instances, shape.frozen)
						yield* Effect.forEach(frozen, (i) => i.signal("SIGSTOP"), { discard: true })
						const whileFrozen = yield* settled(c, [], settle)
						noneHeld(whileFrozen, c, "frozen instances")
						const beside = yield* passes(live, 1, frozenOutside, frozenLease)
						allDone(beside, "live beside frozen")
						const besideAgain = yield* passes(live, 2, frozenOutside, frozenLease)
						allDone(besideAgain, "live beside frozen, again")
						yield* Effect.forEach(frozen, (i) => i.signal("SIGCONT"), { discard: true })
						const thawed = yield* passes(frozen, 1, frozenOutside, frozenLease)
						allDone(thawed, "thawed")
						const after = yield* settled(c, [], settle)
						noneHeld(after, c, "after every pass")
						// Each InHandler's look runs while its handler works: by now every look has answered.
						yield* Effect.sleep(Duration.millis(frozenOutside))
						noneOutside(c, shape.why)
						assert.equal(
							c.outside.length,
							shape.instances * 2 + live.length,
							`${shape.why}: one look per pass's outside work`
						)
						const done = yield* doneCount(c)
						assert.equal(
							done,
							shape.instances * 2 + live.length,
							`${shape.why}: each task ends done exactly once`
						)
					})
				),
		show: (shape) =>
			`${String(shape.instances)} instances, limit ${String(shape.limit)} (${shape.why}), ${String(shape.frozen)} frozen`,
		oracle: {
			kind: "specification",
			name: "PostgreSQL 19's per-role CONNECTION LIMIT and pg_stat_activity by application_name: a job's sessions are its calls in flight"
		},
		box: "den.ts's work and lessor.ts over N processes on a Freezable host, F frozen, on PostgreSQL 19",
		kept: [],
		kills: [
			{
				file: "packages/run/src/lessor.ts",
				original: "\t\topener.end(client)\n\t}\n\t/**\n\t * One opening.",
				replacement: "\t}\n\t/**\n\t * One opening.",
				why: "A session whose call ended would stay open: a job would hold it through its outside work, and a frozen instance would hold it."
			}
		]
	}
)

/** One worker's case over member `w`'s one task, its login of limit 2 (two workers). */
const oneTask = "w"

/** A short lease, which the test waits past, and an outside work longer than it. */
const shortLease = 1_500
const longOutside = 3_000

/** The worker cases. */
type WorkerCase = "lostWorker" | "staleHolder" | "duplicateWake"

/** Each worker case: a lost worker retried, a stale holder refused, a duplicate wake run once. */
export const aClaimIsRetriedAfterALostWorkerRefusedToAStaleHolderAndRunOncePerWake =
	property.exhaust(
		finite((source) =>
			source.draw(element<WorkerCase>(["lostWorker", "staleHolder", "duplicateWake"]))
		),
		{
			needs: { db: Database.fresh(installed) },
			situations: [],
			check:
				({ db }) =>
				(which) =>
					Effect.scoped(
						Effect.gen(function* () {
							const clone = yield* db
							const c = yield* caseOf(clone, 2, `${seedOf(oneTask, 1, 1)};`)
							const [a, b] = yield* Effect.forEach([0, 1], (index) =>
								started(c, index, frozenOutside)
							)
							if (a === undefined || b === undefined) {
								return assert.fail("two workers")
							}
							/** Waits until worker `index`'s handler has started. */
							const inHandlerThenPastLease = (index: number) =>
								Effect.sync(() => Arr.some(c.inHandler, (h) => h.instance === index)).pipe(
									Effect.repeat({
										schedule: Schedule.spaced(Duration.millis(5)),
										until: (seen) => seen
									}),
									Effect.timeout(Duration.millis(callMillis)),
									Effect.orDie
								)
							switch (which) {
								case "lostWorker": {
									yield* a.send(
										`root:${oneTask}`,
										passDeadline(shortLease),
										callMillis,
										longOutside,
										shortLease
									)
									yield* inHandlerThenPastLease(0)
									yield* a.signal("SIGKILL")
									yield* Effect.sleep(Duration.millis(shortLease))
									yield* b.send(
										`root:${oneTask}`,
										passDeadline(frozenLease),
										callMillis,
										frozenOutside,
										frozenLease
									)
									const retried = yield* b.answer
									assert.ok(
										retried._tag === "Worked" && retried.ended[0] === "done",
										`a lost worker's claim expires and another completes the task: ${passedText(retried)}`
									)
									break
								}
								case "staleHolder": {
									yield* a.send(
										`root:${oneTask}`,
										passDeadline(shortLease),
										callMillis,
										longOutside,
										shortLease
									)
									yield* inHandlerThenPastLease(0)
									yield* a.signal("SIGSTOP")
									yield* Effect.sleep(Duration.millis(shortLease))
									yield* b.send(
										`root:${oneTask}`,
										passDeadline(frozenLease),
										callMillis,
										longOutside,
										frozenLease
									)
									yield* inHandlerThenPastLease(1)
									yield* a.signal("SIGCONT")
									const stale = yield* a.answer
									const holder = yield* b.answer
									assert.ok(
										stale._tag === "Worked" && stale.ended[0] === "lease lost",
										`a stale holder's end changes nothing: ${passedText(stale)}`
									)
									assert.ok(
										holder._tag === "Worked" && holder.ended[0] === "done",
										`the holder's end stands: ${passedText(holder)}`
									)
									break
								}
								case "duplicateWake": {
									const woken = yield* Effect.forEach(
										[a, b],
										(i) =>
											i
												.send(
													`root:${oneTask}`,
													passDeadline(frozenLease),
													callMillis,
													frozenOutside,
													frozenLease
												)
												.pipe(Effect.andThen(i.answer)),
										{ concurrency: "unbounded" }
									)
									const runs = Arr.filter(c.inHandler, (h) => h.task === "t0001").length
									assert.equal(
										runs,
										1,
										`two wakes of one task run it once: ${Arr.join(Arr.map(woken, passedText), "; ")}`
									)
									break
								}
							}
							const done = yield* doneCount(c)
							assert.equal(done, 1, `${which}: the task ends done exactly once`)
						})
					),
			show: (which) => which,
			oracle: {
				kind: "specification",
				name: "den's claim contract (packages/run/src/den.ts): a claim holds until its lease passes, only its holder ends it, and a task ends once"
			},
			box: "den.ts's work over the flow's claim and end programs, two processes on PostgreSQL 19",
			kept: [],
			kills: [
				{
					file: "test/pg/run/den-job.flow.ts",
					original:
						"WHERE t.root = $1 AND t.task = $2 AND t.claimed_until < ${nowMillis} AND NOT EXISTS",
					replacement: "WHERE t.root = $1 AND t.task = $2 AND t.attempt = 0 AND NOT EXISTS",
					why: "A claim would never expire: a lost worker's task would never be retried."
				},
				{
					file: "test/pg/run/den-job.flow.ts",
					original:
						"WHERE t.root = $1 AND t.task = $2 AND t.attempt = $3::int8 AND t.holder = $4 ON CONFLICT",
					replacement:
						"WHERE t.root = $1 AND t.task = $2 AND $3::int8 = $3::int8 AND $4 = $4 ON CONFLICT",
					why: "A stale holder's end would stand over the task's holder."
				},
				{
					file: "test/pg/run/den-job.flow.ts",
					original:
						"WHERE t.root = $1 AND t.task = $2 AND t.claimed_until < ${nowMillis} AND NOT EXISTS",
					replacement: "WHERE t.root = $1 AND t.task = $2 AND NOT EXISTS",
					why: "A second wake would claim a task another worker holds and run it twice."
				}
			]
		}
	)

/** The load: many small roots, and roots each committing a LoadStandards release, all at once. */
const smallRoots = 1_000
/**
 * The rows LoadStandards' one step commits for a release: Learning Commons v1.17.0's standards (276,818, as metis's
 * standards normalizer states them; its frameworks and outline rows besides).
 */
const releaseRows = 276_818
const releaseRoots = 4
/** The load's login: its declared CONNECTION LIMIT, below its workers. */
const loadLimit = 8
const loadWorkers = 24
/** The workers frozen (SIGSTOP) after their first request, as a platform freezes an instance between requests. */
const loadFrozen = 8
/** A load call's bound: past a release's commit. */
const loadCall = 120_000
/** A load task's outside work (a post), its claim's lease (past its commit), and a pass's deadline (past the load). */
const loadOutside = 20
const loadLease = 30_000
const loadDeadline = 600_000
/** The calibration's tasks, one worker alone: each claim's wait is a session's opening, uncontended. */
const calibrationTasks = 5

/** The `p`-th fraction of `xs` (nearest rank), or zero of none. */
const quantile = (xs: ReadonlyArray<number>, p: number): number => {
	const sorted = Arr.sort(xs, Order.Number)
	return (
		sorted[
			Num.clamp(Math.ceil(p * sorted.length) - 1, { minimum: 0, maximum: sorted.length - 1 })
		] ?? 0
	)
}

/** The largest of `xs`, or zero of none (every measure here is a duration, at least zero). */
const largest = (xs: ReadonlyArray<number>): number => Arr.reduce(xs, 0, (a, b) => (b > a ? b : a))

const encodeReport = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown))

/** One look at the role's sessions during the load: each backend's application_name, state and time in that state. */
interface Sample {
	readonly app: string
	readonly state: string
	readonly stateMillis: number
}

/**
 * Load, LoadStandards-scale: 1,000 small roots and 4 roots each committing a release's 276,818 rows, worked at once by
 * 24 workers of which 8 are frozen, under a declared limit of 8. Every task ends done exactly once (and its rows are
 * committed once), no session is held idle (none of a frozen worker's, none idle past the longest call's hold, none at
 * all once the load ends), and every claim's wait for its session stays within the bound first principles give:
 *
 * A claim is one keyed UPDATE (a B-tree probe and one heap update) on a session its call opens for itself (TCP, TLS 1.3,
 * SCRAM: t_open, measured alone by the calibration), so uncontended its wait is t_open. Under a limit of L with W live
 * workers, each with at most one call in flight, a call finds a slot freed within ceil((W - 1) / L) slot occupancies,
 * each at most t_open + H (H the longest hold of any call, a release's commit), and a call refused for the budget pauses
 * at most the time it has already waited before it opens again (lessor.ts), so it opens within twice that:
 *   claim wait <= t_open + 2 * ceil((W - 1) / L) * (t_open + H).
 * The measured quantiles and the bound are written to out/den-load.json. The model leaves out a refused opening's own
 * slot (PostgreSQL counts a starting backend before it refuses it) and an opening slowed by the load beyond t_open.
 */
export const manyRootsAtOnceEndOnceHoldNoIdleSessionAndClaimWithinTheirBound = property.exhaust(
	finite((source) => source.draw(element<"LoadStandards">(["LoadStandards"]))),
	{
		needs: { db: Database.fresh(installed) },
		situations: [],
		check:
			({ db }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const seed = Arr.join(
							[
								seedRootsOf("m", smallRoots, 1),
								seedRootsOf("big", releaseRoots, releaseRows),
								seedRootsOf("w", loadWorkers, 1),
								seedOf("cal", calibrationTasks, 1)
							],
							"; "
						)
						const c = yield* caseOf(clone, loadLimit, `${seed};`)
						const instances = yield* Effect.forEach(Arr.range(0, loadWorkers - 1), (index) =>
							started(c, index, loadOutside)
						)
						const [first] = instances
						if (first === undefined) {
							return assert.fail("a worker")
						}
						const calibration = yield* first
							.send("root:cal", loadDeadline, loadCall, loadOutside, loadLease)
							.pipe(Effect.andThen(first.answer))
						assert.ok(
							calibration._tag === "Worked" && calibration.ended.length === calibrationTasks,
							`the calibration works its tasks: ${passedText(calibration)}`
						)
						const tOpen =
							calibration._tag === "Worked"
								? largest(
										Arr.map(
											Arr.filter(calibration.calls, (k) => k.program === "claim"),
											(k) => k.waitMillis
										)
									)
								: 0
						const warmed = yield* Effect.forEach(
							instances,
							(i) =>
								i
									.send(
										`root:w${Str.padStart(4, "0")(String(i.index + 1))}`,
										loadDeadline,
										loadCall,
										loadOutside,
										loadLease
									)
									.pipe(Effect.andThen(i.answer)),
							{ concurrency: "unbounded" }
						)
						allDone(warmed, "each worker's first request")
						const frozen = Arr.take(instances, loadFrozen)
						const live = Arr.drop(instances, loadFrozen)
						yield* Effect.forEach(frozen, (i) => i.signal("SIGSTOP"), { discard: true })
						const samples: Array<Sample> = []
						let loading = true
						const sampler = yield* adminQuery<{ app: string; state: string; ms: number }>(
							c,
							"SELECT application_name AS app, coalesce(state, '') AS state, (extract(epoch FROM clock_timestamp() - state_change) * 1000)::float8 AS ms FROM pg_catalog.pg_stat_activity WHERE usename = $1",
							[c.role]
						).pipe(
							Effect.map((r) => {
								for (const row of r.rows) {
									samples.push({ app: row.app, state: row.state, stateMillis: row.ms })
								}
							}),
							Effect.repeat({
								schedule: Schedule.spaced(Duration.millis(20)),
								while: () => loading
							}),
							Effect.forkScoped
						)
						const worked: Array<Passed> = []
						yield* Effect.forEach(
							live,
							(i) =>
								i.send("every", loadDeadline, loadCall, loadOutside, loadLease).pipe(
									Effect.andThen(i.answer),
									Effect.tap((p) => Effect.sync(() => worked.push(p))),
									Effect.repeat({ until: (p) => p._tag === "Failed" || p.ended.length === 0 })
								),
							{ concurrency: "unbounded" }
						)
						loading = false
						yield* Fiber.join(sampler)
						for (const p of worked) {
							assert.ok(
								p._tag === "Worked" &&
									Arr.every(p.ended, (e) => e === "done" || e === "skipped held"),
								`every load pass ends its tasks done or skips one another worker holds: ${passedText(p)}`
							)
						}
						const after = yield* settled(c, [], loadCall)
						noneHeld(after, c, "after the load")
						const frozenApps = Arr.map(frozen, (i) => appOf(i.index))
						const ofFrozen = Arr.filter(samples, (s) => frozenApps.includes(s.app))
						assert.equal(
							ofFrozen.length,
							0,
							`a frozen worker holds no session during the load, but held: ${Arr.join(
								Arr.map(ofFrozen, (s) => `${s.app} (${s.state})`),
								"; "
							)}`
						)
						const calls = Arr.flatMap(worked, (p) => (p._tag === "Worked" ? p.calls : []))
						const holdMax = largest(Arr.map(calls, (k) => k.holdMillis))
						const idleMax = largest(
							Arr.map(
								Arr.filter(samples, (s) => s.state === "idle"),
								(s) => s.stateMillis
							)
						)
						assert.ok(
							idleMax <= holdMax,
							`no session is held idle: the longest idle session was ${String(idleMax)} ms, past the longest call's hold of ${String(holdMax)} ms`
						)
						const claims = Arr.filter(calls, (k) => k.program === "claim")
						const waits = Arr.map(claims, (k) => k.waitMillis)
						const latencies = Arr.map(claims, (k) => k.waitMillis + k.holdMillis)
						const bound = tOpen + 2 * Math.ceil((live.length - 1) / loadLimit) * (tOpen + holdMax)
						const report = {
							roots: { small: smallRoots, release: releaseRoots, releaseRows },
							workers: { live: live.length, frozen: frozen.length },
							limit: loadLimit,
							tOpenMillis: tOpen,
							holdMaxMillis: holdMax,
							claimWaitBoundMillis: bound,
							claims: claims.length,
							claimWaitMillis: {
								p50: quantile(waits, 0.5),
								p99: quantile(waits, 0.99),
								max: largest(waits)
							},
							claimLatencyMillis: {
								p50: quantile(latencies, 0.5),
								p99: quantile(latencies, 0.99),
								max: largest(latencies)
							},
							idleMaxMillis: idleMax,
							samples: samples.length
						}
						const fs = yield* FileSystem.FileSystem
						yield* Effect.orDie(fs.makeDirectory(`${repoRoot}out`, { recursive: true }))
						const reportText = yield* Effect.orDie(encodeReport(report))
						yield* Effect.orDie(
							fs.writeFileString(`${repoRoot}out/den-load.json`, `${reportText}\n`)
						)
						for (const k of claims) {
							assert.ok(
								k.waitMillis <= bound,
								`a claim waits within its bound t_open + 2 ceil((W - 1) / L) (t_open + H) = ${String(bound)} ms (t_open ${String(tOpen)}, W ${String(live.length)}, L ${String(loadLimit)}, H ${String(holdMax)}), but waited ${String(k.waitMillis)} ms`
							)
						}
						const done = yield* doneCount(c)
						assert.equal(
							done,
							smallRoots + releaseRoots + loadWorkers + calibrationTasks,
							"every task ends done exactly once"
						)
						const rows = yield* adminQuery<{ n: string }>(c, outputCount, [])
						assert.equal(
							rows.rows[0]?.n,
							String(smallRoots + releaseRoots * releaseRows + loadWorkers + calibrationTasks),
							"every done ending's rows are committed exactly once"
						)
					})
				),
		show: () =>
			`${String(smallRoots)} small roots and ${String(releaseRoots)} of ${String(releaseRows)} rows, ${String(loadWorkers)} workers (${String(loadFrozen)} frozen), limit ${String(loadLimit)}`,
		oracle: {
			kind: "specification",
			name: "den's claim contract and the lessor's bound: a call opens within t_open + 2 ceil((W - 1) / L) (t_open + H)"
		},
		box: "den.ts's work and lessor.ts under load, N processes on a Freezable host, F frozen, on PostgreSQL 19",
		kept: [],
		kills: [
			{
				file: "packages/run/src/lessor.ts",
				original: "Duration.millis(took + draw * Math.max(0, waited - took))",
				replacement: "Duration.millis(took + 60_000)",
				why: "A call refused for the budget would pause past any slot's freeing, so a claim would wait past its bound."
			},
			{
				file: "packages/run/src/lessor.ts",
				original: "\t\topener.end(client)\n\t}\n\t/**\n\t * One opening.",
				replacement: "\t}\n\t/**\n\t * One opening.",
				why: "A session whose call ended would stay open, idle, past every call's hold."
			},
			{
				file: "test/pg/run/den-job.flow.ts",
				original:
					"WHERE t.root = $1 AND t.task = $2 AND t.claimed_until < ${nowMillis} AND NOT EXISTS",
				replacement: "WHERE t.root = $1 AND t.task = $2 AND NOT EXISTS",
				why: "Two workers would claim one task at once, so a task would run twice and its second end be lost."
			}
		]
	}
)
