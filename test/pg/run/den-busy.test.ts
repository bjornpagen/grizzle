/**
 * den's one-seat resource claim concurrency on stock PostgreSQL 19, through the public command line and the generated
 * flow (test/fixtures/den-busy): two roots' Work tasks, each needing the one seat of the resource `Desk`, claimed at
 * once under READ COMMITTED. WorksClaimAttempt takes whole-relation exclusive advisory locks before reading
 * WorksFreeFirstSlot/WorksFreeAgainSlot and inserting into WorksHold, so the two concurrent claims serialize cleanly:
 * the first takes the advisory locks and blocks on WorksHold (held in SHARE mode by the superuser), while the second
 * waits on the first's exclusive advisory lock. Once WorksHold is released:
 * 1. The winner commits with one Claim and one Hold row (consuming Desk's sole seat); the concurrent loser wakes under
 *    a fresh READ COMMITTED snapshot, sees WorksStarved on its `starved` read-back channel, writes nothing (`holds = 1`,
 *    `claims = 1`), and answers `{ tag: "resourceBusy" }` (never `{ tag: "due" }`).
 * 2. Once the winner finishes (`done`) and releases the seat (`WorksHoldRelease`), the loser claims cleanly (`claimed`).
 * 3. When the loser requeues into the future (`later`, releasing the seat), claiming that task answers genuinely
 *    future-due `{ tag: "due", dueMillis }` with `dueMillis` past the previous lease end.
 *
 * Wait note: `awaitFact` polls `pg_catalog.pg_locks` on a 10 ms cadence until both concurrent `claim` backends are
 * blocked (`WorksHold` `NOT granted` and `locktype = 'advisory'` `NOT granted`). PostgreSQL emits no notification,
 * lock, or pipe event when another backend enters a lock wait; the 10 ms cadence sets only polling latency, while the
 * verdict is the observed catalog counts raced against early exit under the calls' 20 s deadline.
 *
 * Oracle: the specification, den's one-seat resource contract under READ COMMITTED advisory locking.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem } from "effect"
import {
	asSuperuser,
	copied,
	dropRoles,
	grizzle,
	jsonOf,
	node,
	printedJson
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the den resource race (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "den-busy",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Busy"

/** The project (test/fixtures/den-busy) in `dir`: its configuration and schema, the checkout's packages. */
const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	const fixture = `${checkoutRoot}/test/fixtures/den-busy`
	yield* copied(`${fixture}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
	yield* copied(`${fixture}/busy.schema.ts`, `${dir}/busy.schema.ts`)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

/**
 * Two roots requested and admitted, their two Work tasks claimed at once through the generated `T.Works` flow while
 * the superuser holds WorksHold in SHARE mode, using a catalog fact-observing wait on `pg_catalog.pg_locks` scoped to
 * the current database (re-querying every 10 ms via Effect.sleep, raced against premature claim completion) until
 * claim 1 waits on WorksHold and claim 2 waits on claim 1's exclusive advisory lock. After release, verifies: winner
 * claimed and loser `resourceBusy` (`holds = 1, claims = 1`), winner finishing releases the seat so loser claims
 * cleanly (`holds = 2, claims = 2`), and a future requeue answers genuinely future `{ tag: "due" }`.
 */
const clientProgram = Arr.join(
	[
		`import { Duration, Effect, Layer, Option } from "effect"`,
		`import pg from "pg"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./busy.schema.g.js"`,
		`const awaitFact = (check) => Effect.gen(function* () { let seen = yield* check; while (Option.isNone(seen)) { yield* Effect.sleep(Duration.millis(10)); seen = yield* check } return seen.value })`,
		`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(Layer.merge(G.NodeDb.layer({ login: T.workers, deploymentId: "den-busy", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }), Layer.succeed(G.DenQueue, { ring: () => Effect.void })))))`,
		`const p = G.principal(T.workers.roles.worker, {})`,
		`const must = async (op, what) => { const r = await call(op); if (r._tag !== "Success") throw new Error(what + ": " + String(r.failure?._tag ?? r._tag)); return r.success }`,
		`await must(G.write(T.WorksRequestBegin, { requests: [{ key: "a", code: "a" }, { key: "b", code: "b" }] }, p), "request")`,
		`await must(G.write(T.WorksAdmitRoots, {}, p), "admit")`,
		`const admin = new pg.Client()`,
		`const probe = new pg.Client()`,
		`await admin.connect()`,
		`await probe.connect()`,
		`const tasks = (await admin.query('SELECT root, task FROM "Busy"."WorksTask" ORDER BY root')).rows.map((r) => ({ root: new Uint8Array(r.root), task: new Uint8Array(r.task) }))`,
		`if (tasks.length !== 2) throw new Error("tasks: " + String(tasks.length))`,
		`await admin.query("BEGIN")`,
		`await admin.query('LOCK TABLE "Busy"."WorksHold" IN SHARE MODE')`,
		`const holderOf = (n) => new Uint8Array(32).fill(n)`,
		`const claim = (t, n, lease) => call(T.Works.claim(t, holderOf(n), lease)(p))`,
		`const pending = Promise.all([claim(tasks[0], 1, 30000), claim(tasks[1], 2, 30000)])`,
		`const { holdWaiters, advisoryWaiters } = await Effect.runPromise(Effect.raceFirst(awaitFact(Effect.promise(() => probe.query(\`SELECT count(*) FILTER (WHERE relation = '"Busy"."WorksHold"'::regclass AND NOT granted)::int AS holds, count(*) FILTER (WHERE locktype = 'advisory' AND NOT granted)::int AS advisory FROM pg_catalog.pg_locks WHERE database = (SELECT oid FROM pg_catalog.pg_database WHERE datname = pg_catalog.current_database())\`)).pipe(Effect.map((r) => (r.rows[0].holds >= 1 && r.rows[0].advisory >= 1 ? Option.some({ holdWaiters: r.rows[0].holds, advisoryWaiters: r.rows[0].advisory }) : Option.none())))), Effect.promise(() => pending).pipe(Effect.flatMap(() => Effect.fail(new Error("claims ended before blocking on WorksHold and advisory lock"))))))`,
		`await admin.query("COMMIT")`,
		`const results = await pending`,
		`const outcomes = results.map((r) => r._tag !== "Success" ? { failed: String(r.failure?._tag ?? r._tag) } : r.success)`,
		`const tags = outcomes.map((o) => "failed" in o ? "failed:" + o.failed : o.tag).sort()`,
		`const holds = (await admin.query('SELECT count(*)::int AS n FROM "Busy"."WorksHold"')).rows[0].n`,
		`const claims = (await admin.query('SELECT count(*)::int AS n FROM "Busy"."WorksClaim"')).rows[0].n`,
		`const winIdx = outcomes.findIndex((o) => !("failed" in o) && o.tag === "claimed")`,
		`if (winIdx < 0) throw new Error("no winner: " + JSON.stringify(tags))`,
		`const loseIdx = winIdx === 0 ? 1 : 0`,
		`const winner = outcomes[winIdx]`,
		`const winnerDone = await must(T.Works.kinds.Work.done({ root: tasks[winIdx].root, task: tasks[winIdx].task, attempt: winner.attempt, holder: holderOf(winIdx + 1) }, {})(p), "winner done")`,
		`const loserRetry = await must(T.Works.claim(tasks[loseIdx], holderOf(3), 30000)(p), "loser retry")`,
		`if (loserRetry.tag !== "claimed") throw new Error("loser retry did not claim: " + loserRetry.tag)`,
		`const holdsAfterRelease = (await admin.query('SELECT count(*)::int AS n FROM "Busy"."WorksHold"')).rows[0].n`,
		`const claimsAfterRelease = (await admin.query('SELECT count(*)::int AS n FROM "Busy"."WorksClaim"')).rows[0].n`,
		`const loserRequeue = await must(T.Works.requeue({ root: tasks[loseIdx].root, task: tasks[loseIdx].task, attempt: loserRetry.attempt, holder: holderOf(3) }, "later", 120000)(p), "loser requeue")`,
		`const futureClaim = await must(T.Works.claim(tasks[loseIdx], holderOf(4), 30000)(p), "future claim")`,
		`const futureDuePastLease = futureClaim.tag === "due" && futureClaim.dueMillis > loserRetry.untilMillis ? 1 : 0`,
		`await admin.end()`,
		`await probe.end()`,
		`console.log(JSON.stringify({ holdWaiters, advisoryWaiters, tags, holds, claims, winnerDone: winnerDone.tag + ":" + (winnerDone.tag === "ended" ? winnerDone.how : ""), loserRetry: loserRetry.tag, holdsAfterRelease, claimsAfterRelease, loserRequeue: loserRequeue.tag + ":" + (loserRequeue.tag === "ended" ? loserRequeue.how : ""), futureClaim: futureClaim.tag, futureDuePastLease }))`
	],
	"\n"
)

/** What the race and seat-release lifecycle answer on PostgreSQL 19. */
const raced = {
	holdWaiters: 1,
	advisoryWaiters: 1,
	tags: ["claimed", "resourceBusy"],
	holds: 1,
	claims: 1,
	winnerDone: "ended:done",
	loserRetry: "claimed",
	holdsAfterRelease: 2,
	claimsAfterRelease: 2,
	loserRequeue: "ended:later",
	futureClaim: "due",
	futureDuePastLease: 1
} as const

const sequence = (checkoutRoot: string, member: Parameters<typeof node>[3], database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-den-busy-" })
			yield* projectAt(checkoutRoot, dir)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)
			const answered = yield* node(dir, clientProgram, [], member, database, asSuperuser)
			assert.equal(answered.status, 0, `the client: ${Arr.join(answered.lines, "; ")}`)
			assert.deepEqual(
				printedJson(answered),
				jsonOf(raced),
				"one claim takes the seat and the contender answers resourceBusy; after release the loser claims cleanly; future-due work answers due"
			)
		})
	)

/** Two roots' claims of one seat at once on PostgreSQL 19: one claimed, one resourceBusy; after release, loser claims; future-due stays due. */
export const twoClaimsOfOneSeatAnswerOneClaimAndOneResourceBusy = property.exhaust(
	finite((source) => source.draw(element(["two roots, one seat, claimed at once"]))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						yield* sequence(checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, root))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "den's one-seat resource contract under READ COMMITTED advisory locking: winner claimed, contender resourceBusy, release unblocks loser, future-due stays due"
		},
		box: "two roots' Work claims of a one-seat resource, raced under a SHARE lock on WorksHold, followed by seat release and future requeue, on PostgreSQL 19",
		kept: [],
		kills: []
	}
)
