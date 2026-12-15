/**
 * den's one expected conflict on stock PostgreSQL 19, through the public command line and the module it generates
 * (test/fixtures/den-busy): two roots' Work tasks, each holding the one seat of the resource `Desk`, claimed at once.
 * Both claims read the slot free, then meet on WorksHoldTurn: the first commits and claims, the second's insert waits
 * on the first's index entry and raises 23505 under that constraint, rolled back whole. packages/run answers it as the
 * claim's arm `resourceBusy`, never a refusal, and the loser wrote nothing: one Hold row, one Claim row, the winner's.
 * The race is made deterministic by the superuser holding WorksHold in SHARE mode (reads pass, inserts wait) until both
 * claims wait on it.
 *
 * Until the compiler lowers a flow with a resource (today every one is refused GZ0501 at its FirstFreeSlot query, the
 * speech golden's refusal), `grizzle generate` refuses this project: the case asserts exactly that refusal and stops,
 * and runs the race the day the refusal lifts, with no change here.
 *
 * Its kill, run by hand once the race runs (a mutant checkout holds no engine build, so the runner states none, as
 * snapshot.test.ts): packages/run/src/run.ts expectedOf answering Option.none() for every failure turns the loser's
 * resourceBusy into a Refused or Defect, and the case red.
 *
 * Oracle: the specification, den's resource contract: one seat, one claim; the other claim answers resourceBusy and
 * writes nothing.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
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
 * Two roots requested and admitted, their two Work tasks claimed at once by two holders while the superuser holds
 * WorksHold in SHARE mode, released once both claims wait on it. One JSON line: each claim's answer (its tag, and a
 * committed claim's claimed attempts' count) or its failure's tag, then the Hold and Claim rows' counts.
 */
const clientProgram = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import pg from "pg"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./busy.schema.g.js"`,
		`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.workers, deploymentId: "den-busy", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }))))`,
		`const p = G.principal(T.workers.roles.worker, {})`,
		`const must = async (op, what) => { const r = await call(op); if (r._tag !== "Success") throw new Error(what + ": " + String(r.failure?._tag ?? r._tag)); return r.success }`,
		`await must(G.write(T.WorksRequestBegin, { requests: [{ key: "a", code: "a" }, { key: "b", code: "b" }] }, p), "request")`,
		`await must(G.write(T.WorksAdmitRoots, {}, p), "admit")`,
		`const admin = new pg.Client()`,
		`const probe = new pg.Client()`,
		`await admin.connect()`,
		`await probe.connect()`,
		`const tasks = (await admin.query('SELECT root, task FROM "Busy"."WorksTask" ORDER BY root')).rows`,
		`if (tasks.length !== 2) throw new Error("tasks: " + String(tasks.length))`,
		`await admin.query("BEGIN")`,
		`await admin.query('LOCK TABLE "Busy"."WorksHold" IN SHARE MODE')`,
		`const claim = (t, n) => call(G.write(T.WorksClaimAttempt, { holder: new Uint8Array(32).fill(n), lease: 60000n, root: new Uint8Array(t.root), task: new Uint8Array(t.task) }, p))`,
		`const pending = [claim(tasks[0], 1), claim(tasks[1], 2)]`,
		`for (;;) { const r = await probe.query(\`SELECT count(*)::int AS n FROM pg_catalog.pg_locks WHERE relation = '"Busy"."WorksHold"'::regclass AND NOT granted\`); if (r.rows[0].n >= 2) break; await new Promise((f) => setTimeout(f, 10)) }`,
		`await admin.query("COMMIT")`,
		`const answers = (await Promise.all(pending)).map((r) => r._tag !== "Success" ? { failed: String(r.failure?._tag ?? r._tag) } : r.success.tag === "committed" ? { tag: "committed", claimed: r.success.row.claimed.length } : { tag: r.success.tag })`,
		`answers.sort((x, y) => JSON.stringify(x) < JSON.stringify(y) ? -1 : 1)`,
		`const holds = (await admin.query('SELECT count(*)::int AS n FROM "Busy"."WorksHold"')).rows[0].n`,
		`const claims = (await admin.query('SELECT count(*)::int AS n FROM "Busy"."WorksClaim"')).rows[0].n`,
		`await admin.end()`,
		`await probe.end()`,
		`console.log(JSON.stringify({ answers, holds, claims }))`
	],
	"\n"
)

/** What the race answers: the winner's claim, the loser's resourceBusy, one Hold and one Claim row. */
const raced = {
	answers: [{ tag: "committed", claimed: 1 }, { tag: "resourceBusy" }],
	holds: 1,
	claims: 1
}

const sequence = (checkoutRoot: string, member: Parameters<typeof node>[3], database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-den-busy-" })
			yield* projectAt(checkoutRoot, dir)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			const said = Arr.join(generated.lines, "; ")
			if (generated.status !== 0) {
				// the compiler's one known gap: a flow with a resource is refused at its FirstFreeSlot query
				assert.ok(
					Str.includes("GZ0501")(said) && Str.includes("WorksFirstFreeSlot")(said),
					`generate refused other than GZ0501 at WorksFirstFreeSlot: ${said}`
				)
				return
			}
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)
			const answered = yield* node(dir, clientProgram, [], member, database, asSuperuser)
			assert.equal(answered.status, 0, `the client: ${Arr.join(answered.lines, "; ")}`)
			assert.deepEqual(
				printedJson(answered),
				jsonOf(raced),
				"one claim takes the seat; the other answers resourceBusy and writes nothing"
			)
		})
	)

/** Two roots' claims of one seat at once on PostgreSQL 19: one claimed, one resourceBusy, rolled back whole. */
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
						yield* dropRoles(clone.member, clone.name, root)
						yield* sequence(checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, root))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "den's resource contract: one seat, one claim; the other answers resourceBusy and writes nothing"
		},
		box: "two roots' Work claims of a one-seat resource, raced under a SHARE lock on WorksHold, on PostgreSQL 19",
		kept: [],
		kills: []
	}
)
