/**
 * A snapshot on stock PostgreSQL 19, through the public command line and the module it generates (test/fixtures/snapshot):
 * `activity`, a learner's days, name and XP by week, three bodies over one parameter, drafted, generated and applied to
 * a fresh database; the days and learners written as the superuser, then the generated snapshot called through
 * packages/run under the coaches login as coach, its answer a record of the three bodies' rows, each in its body's
 * result order and at its body's types (int4 days, int8 XP as bigints, a text name, a count and a sum per week).
 *
 * It runs the engine the Idris gate built in the checkout (compiler/build/exec/grizzle-compile), a build output no
 * checkout copy a mutant runs in holds, so it states no kill.
 *
 * Wait note: `awaitFact` polls `pg_blocking_pids` / `pg_locks` on a 10 ms cadence for two lock-blocked backends
 * (`otherRead` and `pending` waiting on `admin`'s `ACCESS EXCLUSIVE` lock on `"Snapshots"."Learner"`). PostgreSQL emits
 * no notification, lock, or pipe event when another backend enters a lock wait; the 10 ms cadence sets only polling
 * latency, while the verdict is the observed catalog row raced against the call's early exit under its 20 s deadline.
 *
 * Oracle: a second implementation, the written rows read in JavaScript: each body's rows computed from them.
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
	type Printed,
	printedJson,
	rows
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the snapshot test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "snapshot",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Snapshots"

/** One written day: its learner, its day number and its XP. */
interface Day {
	readonly learner: number
	readonly day: number
	readonly xp: number
}

const days: ReadonlyArray<Day> = [
	{ learner: 1, day: 3, xp: 10 },
	{ learner: 1, day: 9, xp: 5 },
	{ learner: 1, day: 1, xp: 7 },
	{ learner: 1, day: 8, xp: 1 },
	{ learner: 2, day: 2, xp: 100 }
]

const names: ReadonlyArray<readonly [number, string]> = [
	[1, "ada"],
	[2, "grace"]
]

/**
 * The model's answer for `learner` over `written`, as the client prints it (bigints as text): each body's rows. A grouped
 * read leaves the database ordered by its group key (the week): the days are in order, so their weeks are.
 */
const model = (written: ReadonlyArray<Day>, learner: number) => {
	const own = Arr.filter(written, (d) => d.learner === learner)
	const byDay = Arr.sort(own, (a: Day, b: Day) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0))
	const weeks = Arr.dedupe(Arr.map(byDay, (d) => Math.trunc(d.day / 7)))
	return {
		days: Arr.map(byDay, (d) => ({ day: d.day, xp: String(d.xp) })),
		names: Arr.map(
			Arr.filter(names, ([l]) => l === learner),
			([, name]) => ({ name })
		),
		weeks: Arr.map(weeks, (w) => {
			const inWeek = Arr.filter(own, (d) => Math.trunc(d.day / 7) === w)
			return {
				week: w,
				xp: String(Arr.reduce(inWeek, 0, (acc, d) => acc + d.xp)),
				days: String(inWeek.length)
			}
		})
	}
}

/** The day the client commits while a snapshot of learner 1 is open: seen by the call after it, never by that one. */
const committed: Day = { learner: 1, day: 15, xp: 2 }

/**
 * The answers the client prints: learners 1, 2 and 3, learner 1 while the client commits a day between the call's
 * snapshot and its later bodies, and learner 1 after.
 */
const expected: ReadonlyArray<Printed> = [
	model(days, 1),
	model(days, 2),
	model(days, 3),
	model(days, 1),
	model([...days, committed], 1)
]

/** The project (test/fixtures/snapshot) in `dir`: its configuration and schema, the checkout's packages. */
const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	const fixture = `${checkoutRoot}/test/fixtures/snapshot`
	yield* copied(`${fixture}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
	yield* copied(`${fixture}/snapshot.schema.ts`, `${dir}/snapshot.schema.ts`)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

/**
 * The snapshot of each learner (1, 2 and 3, who has nothing) through the module generated in `dir`, run by a child of
 * this process's own Node as an application runs it; then learner 1's while the client, holding Learner's table
 * exclusively, runs catalog fact-observing waits on `pg_catalog.pg_blocking_pids` / `pg_catalog.pg_locks` (re-querying
 * every 10 ms via Effect.sleep, raced against premature completion) until the call blocks on Learner (its names body,
 * after the call's snapshot is taken) and commits a day of learner 1 releasing the lock, so a body run after the commit
 * reads it only if it reads a snapshot of its own; then learner 1's again. The background plan verifier can PREPARE the
 * very same statement under the same login before the snapshot starts. A second connection deliberately does that
 * first. Release the writer only on the generated names query itself, with the right database, holder, login and active
 * snapshot.
 */
const clientProgram = Arr.join(
	[
		`import { Duration, Effect, Option } from "effect"`,
		`import pg from "pg"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./snapshot.schema.g.js"`,
		`const awaitFact = (check) => Effect.gen(function* () { let seen = yield* check; while (Option.isNone(seen)) { yield* Effect.sleep(Duration.millis(10)); seen = yield* check } return seen.value })`,
		`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.coaches, deploymentId: "snapshot", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }))))`,
		`const p = G.principal(T.coaches.roles.coach, {})`,
		`const out = []`,
		`for (const learner of [1n, 2n, 3n]) { const r = await call(G.snapshot(T.activity, { learner }, p)); out.push(r._tag === "Success" ? r.success : r._tag) }`,
		`const admin = new pg.Client()`,
		`const probe = new pg.Client()`,
		`await admin.connect()`,
		`await probe.connect()`,
		`await admin.query("BEGIN")`,
		`await admin.query('LOCK TABLE "Snapshots"."Learner" IN ACCESS EXCLUSIVE MODE')`,
		`const blocker = (await admin.query("SELECT pg_catalog.pg_backend_pid() AS pid")).rows[0].pid`,
		`const names = T.activity.bodies.find((b) => b.name === "names").prepared.statement.text`,
		`const unrelated = new pg.Client({ user: T.coaches.name })`,
		`await unrelated.connect()`,
		`await unrelated.query("BEGIN READ ONLY")`,
		`await unrelated.query("SELECT pg_catalog.set_config('role', $1, true)", [T.coaches.roles.coach.dbRole])`,
		`const otherPid = (await unrelated.query("SELECT pg_catalog.pg_backend_pid() AS pid")).rows[0].pid`,
		`const otherRead = unrelated.query('PREPARE other_names AS ' + names)`,
		`await Effect.runPromise(Effect.raceFirst(awaitFact(Effect.promise(() => probe.query("SELECT $1 = ANY(pg_catalog.pg_blocking_pids($2)) AS waiting", [blocker, otherPid])).pipe(Effect.map((r) => (r.rows[0].waiting ? Option.some(true) : Option.none())))), Effect.promise(() => otherRead).pipe(Effect.flatMap(() => Effect.fail(new Error("other_names ended before blocking on Learner"))))))`,
		`const pending = call(G.snapshot(T.activity, { learner: 1n }, p))`,
		`await Effect.runPromise(Effect.raceFirst(awaitFact(Effect.promise(() => probe.query(\`SELECT FROM pg_catalog.pg_locks l
			JOIN pg_catalog.pg_stat_activity a ON a.pid = l.pid AND a.datid = l.database
			WHERE a.datname = pg_catalog.current_database() AND a.usename = $2 AND a.query = $3
			  AND a.backend_xmin IS NOT NULL AND l.locktype = 'relation'
			  AND l.relation = '"Snapshots"."Learner"'::regclass
			  AND l.mode = 'AccessShareLock' AND NOT l.granted
			  AND $1 = ANY(pg_catalog.pg_blocking_pids(l.pid))\`, [blocker, T.coaches.name, names])).pipe(Effect.map((r) => (r.rowCount === 1 ? Option.some(true) : Option.none())))), Effect.promise(() => pending).pipe(Effect.flatMap(() => Effect.fail(new Error("snapshot ended before its authenticated reader blocked on Learner"))))))`,
		`await admin.query('INSERT INTO "Snapshots"."Day" (learner, day, xp) VALUES (1, 15, 2)')`,
		`await admin.query("COMMIT")`,
		`await otherRead`,
		`await unrelated.query("COMMIT")`,
		`await unrelated.end()`,
		`const during = await pending`,
		`out.push(during._tag === "Success" ? during.success : during._tag)`,
		`const after = await call(G.snapshot(T.activity, { learner: 1n }, p))`,
		`out.push(after._tag === "Success" ? after.success : after._tag)`,
		`await admin.end()`,
		`await probe.end()`,
		`console.log(JSON.stringify(out, (_, v) => (typeof v === "bigint" ? String(v) : v)))`
	],
	"\n"
)

const sequence = (checkoutRoot: string, member: Parameters<typeof node>[3], database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-snapshot-" })
			yield* projectAt(checkoutRoot, dir)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)
			yield* rows(
				member,
				database,
				`INSERT INTO "${root}"."Day" (learner, day, xp) VALUES ${Arr.join(
					Arr.map(days, (d) => `(${d.learner}, ${d.day}, ${d.xp})`),
					", "
				)}`
			)
			yield* rows(
				member,
				database,
				`INSERT INTO "${root}"."Learner" (learner, name) VALUES ${Arr.join(
					Arr.map(names, ([l, n]) => `(${l}, '${n}')`),
					", "
				)}`
			)
			const answered = yield* node(dir, clientProgram, [], member, database, asSuperuser)
			assert.equal(answered.status, 0, `the client: ${Arr.join(answered.lines, "; ")}`)
			assert.deepEqual(
				printedJson(answered),
				jsonOf(expected),
				"each learner's snapshot answers each body's rows, in its order and at its types"
			)
		})
	)

/** activity drafted, generated, applied and read through packages/run on stock PostgreSQL 19. */
export const aSnapshotAnswersEachBodyThroughTheGeneratedModule = property.exhaust(
	finite((source) => source.draw(element(["three learners' activity, one with nothing"]))),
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
			kind: "second-implementation",
			name: "each body's rows computed in JavaScript from the written rows"
		},
		box: "activity's three bodies (days, names, weeks) over one learner parameter: generated, applied, called on PostgreSQL 19",
		kept: [],
		kills: []
	}
)
