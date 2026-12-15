/**
 * The reference model and a PostgreSQL worker see the same task. Compare both its report and the committed
 * rows after every pass, including the gap between a retry and its next claim. The flow comes from the
 * den-lease seam. Its current installation commits output rows with the ending. It stores only the delay for a retry.
 *
 * @unit den.work over the installed flow against the independent Den model
 * @scope one fresh database and one root per history
 */
import { commands, emptyState, type Lease, rowsOf } from "@bjornpagen/grizzle-den-model/commands"
import { type TaskId, taskText } from "@bjornpagen/grizzle-den-model/identity"
import {
	admissionOf,
	type RootKind,
	type Row,
	type TaskKind,
	taskOf
} from "@bjornpagen/grizzle-den-model/program"
import { Deadline, den, NodeDb, principal, type QueryDb } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import { Deferred, Duration, Effect, FileSystem, HashMap, Layer, Option } from "effect"
import * as Pg from "pg"
import { author, web } from "#run-fixtures/web.schema.g.js"
import { bytesOf, flowOf, installUrl, seedOf, textOf } from "#test/pg/run/den-lease.job.ts"

const histories = ["success", "failure", "wait", "retry", "reclaim", "sameHolder"] as const
type History = (typeof histories)[number]
const root = "probe"
const standards = [
	{ relation: "output", key: "1", value: "standard 1" },
	{ relation: "output", key: "2", value: "standard 2" }
] as const
const callMillis = 10_000
const waitMillis = Duration.toMillis("1 day")
const retryMillis = Duration.toMillis("1 hour")
const runs = {
	lease: callMillis,
	holds: [],
	ladder: { _tag: "Never", first: retryMillis, last: waitMillis }
} as const

const reference = (history: History) => {
	const job: TaskKind<string, string, string> = {
		name: "job",
		runs,
		input: (s) => s,
		output: (s) => s,
		error: (s) => s,
		reads: () => [],
		edges: () => [],
		body: (input, claim) => {
			if (claim.attempt === 0 && (history === "wait" || history === "retry")) {
				return {
					_tag: "Retry",
					at: claim.at + (history === "wait" ? waitMillis : retryMillis),
					counts: history === "wait" ? "wait" : "attempt"
				}
			}
			if (
				history === "failure" ||
				((history === "reclaim" || history === "sameHolder") && claim.attempt > 0)
			) {
				return { _tag: "Failure", error: "failed" }
			}
			return { _tag: "Output", output: input, writes: standards }
		}
	}
	const kind: RootKind<string, string, never> = {
		name: "Worker",
		trigger: { _tag: "App" },
		from: { _tag: "Given", heading: "Event" },
		precondition: { _tag: "Unconditional" },
		window: { _tag: "Always" },
		exclusive: { _tag: "Shared" },
		taskGroup: {
			name: "Worker",
			input: (s) => s,
			start: (s) => [taskOf(job, s)],
			finish: {
				runs,
				output: (s) => s,
				error: () => "failed",
				body: (input) => ({ _tag: "Output", output: input, writes: [] })
			}
		}
	}
	const task: TaskId = {
		_tag: "StartTask",
		taskGroup: { _tag: "RootTaskGroup", root: { kind: kind.name, key: root } },
		ordinal: 0
	}
	let state = commands.admit(emptyState, admissionOf(kind, root, "event 1"), "app", 0).state
	const take = (now: number) => {
		const result = commands.claim(
			state,
			task,
			history === "sameHolder" ? "first" : String(now),
			0,
			now
		)
		state = result.state
		return result._tag === "Claimed" ? result.lease : assert.fail(result.answer)
	}
	const end = (lease: Lease, now: number) => {
		const result = commands.commit(
			state,
			{
				task,
				attempt: lease.attempt,
				turn: lease.turn,
				settled: lease.run(lease.claimed),
				reads: lease.taken,
				deployment: 0
			},
			now
		)
		state = result.state
		return result.answer
	}
	const observe = (lease: Lease, now: number) => {
		const result = end(lease, now)
		const row = state.tasks.pipe(HashMap.get(taskText(task)), Option.getOrThrow)
		if (typeof row.input !== "string") {
			return assert.fail("a job receives text")
		}
		const values = {
			input: row.input,
			claims: row.claims,
			output: rowsOf(state, { _tag: "Rows", relation: "output" })
		}
		assert.equal(result, row.phase._tag === "Held" ? "lost" : "accepted")
		switch (row.phase._tag) {
			case "Ended": {
				const how = row.phase.ending._tag === "Done" ? "done" : "failed"
				return { task: { ...values, how }, report: how } as const
			}
			case "Held":
				return { task: { ...values, how: null }, report: "leaseLost" } as const
			case "Due":
				if (row.retried._tag !== "Retried") {
					return assert.fail("reference task did not requeue")
				}
				return {
					task: { ...values, how: null },
					report: row.retried.counts === "wait" ? "later" : "transient",
					delay: row.phase.at - lease.claimed.at
				} as const
		}
	}
	const first = take(0)
	if (history === "reclaim" || history === "sameHolder") {
		const now = first.until + 1
		const current = take(now)
		return [observe(first, now), observe(current, now)]
	}
	const pass = observe(first, 0)
	return "delay" in pass ? [pass, observe(take(pass.delay), pass.delay)] : [pass]
}

const admin = (target: TemplateDatabase) => {
	const client = new Pg.Client({
		host: target.member.socket,
		port: target.member.port,
		user: bootstrapSuperuser(),
		database: target.name
	})
	return Effect.acquireRelease(Effect.promise(() => client.connect()).pipe(Effect.as(client)), () =>
		Effect.promise(() => client.end())
	)
}

const installed = Template.database({
	declaredIn: import.meta,
	name: "web-den-model",
	content: "packages/run/test/fixtures/web.install.sql test/pg/run/den-job.install.sql",
	from: Template.cluster,
	budget: 30_000,
	build: (target: TemplateDatabase) =>
		Effect.scoped(
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem
				const webSql = yield* fs.readFileString(
					new URL("../../../packages/run/test/fixtures/web.install.sql", import.meta.url).pathname
				)
				const flowSql = yield* fs.readFileString(installUrl.pathname)
				const client = yield* admin(target)
				yield* Effect.promise(() => client.query(webSql))
				yield* Effect.promise(() => client.query(flowSql))
				yield* Effect.promise(() => client.query(seedOf(root, 1, standards.length)))
			})
		).pipe(Effect.orDie)
})

const within = Deadline.within("10 seconds")
const clockMillis = "(extract(epoch FROM clock_timestamp()) * 1000)::int8"

const exercise = (target: TemplateDatabase, history: History) =>
	Effect.gen(function* () {
		const client = yield* admin(target)
		const flow = flowOf({ tag: "Root", root }, () => Effect.void)
		const who = principal(author, { sub: "member" })
		const task = { root: bytesOf(root), task: bytesOf("t0001") }
		/** Advance the fixture's one deadline only after observing it. No worker sleeps for a lease or retry. */
		const advance = (attempt: Uint8Array) =>
			Effect.gen(function* () {
				const moved = yield* Effect.promise(() =>
					client.query<{ holder: string }>(
						"UPDATE den_job.task SET claimed_until = 0 WHERE root = $1 AND task = $2 AND attempt = $3::int8 RETURNING holder",
						[root, "t0001", textOf(attempt)]
					)
				)
				return Uint8Array.fromHex(moved.rows[0]?.holder ?? assert.fail("claim no longer held"))
			})
		const read = Effect.gen(function* () {
			const result = yield* Effect.promise(() =>
				client.query<{
					input: string
					claims: number
					holder: string
					until: string
					now: string
					how: string | null
				}>(
					`SELECT t.input, t.attempt::int AS claims, t.holder, t.claimed_until AS until, ${clockMillis} AS now, e.how FROM den_job.task t LEFT JOIN den_job.ended e USING (root, task) WHERE t.root = $1 AND t.task = $2`,
					[root, "t0001"]
				)
			)
			assert.equal(result.rows.length, 1)
			return result.rows[0] ?? assert.fail("missing task")
		})
		const replacement = yield* Deferred.make<den.Attempt>()
		const handler: den.Handler<string, string, den.Bare, QueryDb<"l_qti_web">> = {
			leaseMillis: callMillis,
			headroomMillis: 100,
			refused: () => den.bare,
			run: (input, current) =>
				Effect.gen(function* () {
					assert.equal(input, "event 1")
					switch (history) {
						case "sameHolder":
						case "reclaim": {
							/** Reclaim inside the first handler, before den.work submits its now-stale success. */
							const original = yield* advance(current.attempt)
							const holder = history === "sameHolder" ? original : bytesOf("replacement")
							const won = yield* flow
								.claim(
									task,
									holder,
									callMillis
								)(who)
								.pipe(within, Effect.orDie)
							if (won.tag !== "claimed") {
								return assert.fail("expired task not reclaimed")
							}
							yield* Deferred.succeed(replacement, { ...task, holder, attempt: won.attempt })
							break
						}
						case "failure":
							return { tag: "Failed", failure: den.bare } as const
						case "wait":
						case "retry":
							if (textOf(current.attempt) === "1") {
								return history === "wait"
									? ({ tag: "Later", delayMillis: waitMillis } as const)
									: ({ tag: "Transient", delayMillis: retryMillis } as const)
							}
							break
						case "success":
							break
					}
					return { tag: "Done", output: input } as const
				})
		}
		const work = den
			.work(flow, flow.kinds.job, handler, who, callMillis)
			.pipe(Deadline.within(Duration.millis(2 * callMillis)))
		let finish = Effect.gen(function* () {
			const batch = yield* work
			assert.equal(batch.length, 1)
			const [result] = batch
			if (result?.tag !== "Ended") {
				return assert.fail("worker did not finish an attempt")
			}
			return result.end
		})
		let before = yield* read
		for (const expected of reference(history)) {
			const end = yield* finish
			const after = yield* read
			assert.equal(end.tag === "ended" ? end.how : end.tag, expected.report)
			const committed = yield* Effect.promise(() =>
				client.query<{ key: string; value: string }>(
					'SELECT n::text AS "key", body AS value FROM den_job.output WHERE root = $1 AND task = $2 ORDER BY n',
					[root, "t0001"]
				)
			)
			const output: ReadonlyArray<Row> = committed.rows
			assert.deepEqual(
				{ input: after.input, claims: after.claims, how: after.how, output },
				expected.task
			)
			if (expected.report === "leaseLost") {
				const winner = yield* Deferred.await(replacement).pipe(Effect.timeout("10 seconds"))
				assert.equal(after.holder, winner.holder.toHex())
				assert.equal(after.claims, Number(textOf(winner.attempt)))
				finish = flow.kinds.job.failed(winner, den.bare)(who).pipe(within)
			}
			if ("delay" in expected) {
				assert.ok(Number(after.until) >= Number(before.now) + expected.delay)
				assert.ok(Number(after.until) <= Number(after.now) + expected.delay)
				const early = yield* work
				assert.deepEqual(early, [])
				yield* advance(bytesOf(String(after.claims)))
			}
			before = after
		}
		yield* advance(bytesOf(String(before.claims)))
		const extra = yield* work
		assert.deepEqual(extra, [])
		const final = yield* read
		assert.equal(final.how, before.how)
		assert.equal(final.claims, before.claims)
	}).pipe(Effect.orDie)

const compare = (target: TemplateDatabase, history: History) =>
	Effect.scoped(
		Effect.gen(function* () {
			const services = yield* Layer.build(
				NodeDb.layer({
					login: web,
					reach: {
						tag: "Socket",
						directory: target.member.socket,
						port: target.member.port,
						database: target.name
					},
					credential: { tag: "Peer" },
					host: { tag: "LongLived" },
					deploymentId: "den_model"
				})
			)
			return yield* exercise(target, history).pipe(Effect.provideContext(services))
		})
	)

export const installedWorkerAgreesWithTheModelAfterEachAttempt = property.exhaust(
	finite((source) => source.draw(element(histories))),
	{
		needs: { db: Database.fresh(installed) },
		situations: [],
		check:
			({ db }) =>
			(history) =>
				Effect.flatMap(db, (target) => compare(target, history)),
		oracle: {
			kind: "second-implementation",
			name: "Den's reference model, claim and commit by task and turn"
		},
		box: "one installed den job, successful or failed, retried after a wait or an attempt, or reclaimed before a late success",
		kept: [],
		kills: [
			{
				file: "packages/run/src/den.ts",
				original: 'ran.value.tag === "Later" ? "later" : "transient"',
				replacement: 'ran.value.tag === "Later" ? "transient" : "later"',
				why: "A wait would report that it spent an attempt, and conversely."
			},
			{
				file: "test/pg/run/den-job.flow.ts",
				original: "t.attempt = $3::int8 AND t.holder = $4 ON CONFLICT",
				replacement: "t.attempt >= $3::int8 AND t.holder = $4 ON CONFLICT",
				why: "A former attempt would land a success where the new claim has the same holder."
			},
			{
				file: "packages/run/src/den.ts",
				original: 'Effect.map((end): Worked => ({ tag: "Ended", end }))',
				replacement:
					'Effect.map((end): Worked => ({ tag: "Ended", end: end.tag === "leaseLost" ? { tag: "ended", how: "done" } : end }))',
				why: "A worker would report a stale commit as a success."
			},
			{
				file: "test/pg/run/den-job.flow.ts",
				original: "String(delayMillis)",
				replacement: "String(0)",
				why: "Requeues would persist a deadline of now, even when the reported reason was correct."
			},
			{
				file: "test/pg/run/den-job.flow.ts",
				original: "WHERE e.how = 'done' RETURNING 1",
				replacement: "WHERE e.how = 'done' AND n = 1 RETURNING 1",
				why: "A successful job would silently drop the second output row."
			},
			{
				file: "test/pg/run/den-job.flow.ts",
				original:
					"AND NOT EXISTS (SELECT 1 FROM den_job.ended e WHERE e.root = t.root AND e.task = t.task) ORDER BY t.task",
				replacement: "ORDER BY t.task",
				why: "The task would become due again once its last claim expires."
			}
		]
	}
)
