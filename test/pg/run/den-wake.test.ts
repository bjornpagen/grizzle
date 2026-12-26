/**
 * A committed write wakes the flows it makes work for, on stock PostgreSQL 19, through the public command line and the
 * generated module (test/fixtures/den-wake): the application's own `ask` inserts the request row of the flow `Works`'s
 * commanded root, and `jot` a note the flow reads nowhere. The compiler reads which write enables which flow off the
 * two (Den.Wakes) and the generated programs carry it (`wakes`): `ask` and the flow's own request program wake `Works`,
 * `jot` and the flow's own drain programs wake nothing. The application calls `G.write` under its deployment's
 * `DenQueue` and rings nothing itself: `jot` committed leaves the queue empty, `ask` committed leaves one wake of
 * `Works` at the commit's minute, and delivering that wake admits the root and works its task and its finish to the
 * end, with no census tick.
 *
 * It runs the engine the Idris gate built in the checkout (compiler/build/exec/grizzle-compile), a build output no
 * checkout copy a mutant runs in holds, so it states no kill.
 *
 * Oracle: the specification, den's wake contract (a write that makes work for a flow rings it when it commits).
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
	printedJson
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the commit ring (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "den-wake",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Asks"

/** The project (test/fixtures/den-wake) in `dir`: its configuration and schema, the checkout's packages. */
const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	const fixture = `${checkoutRoot}/test/fixtures/den-wake`
	yield* copied(`${fixture}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
	yield* copied(`${fixture}/wake.schema.ts`, `${dir}/wake.schema.ts`)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

/**
 * The app: the flows each generated program wakes; then, as the asker on a freezable host (its background work awaited
 * after each call) under the in-process `DenQueue`, `jot` and what the queue then delivers, `ask` and what the queue
 * then delivers (each wake served by the flow's own `G.den.wake` as the worker), and the root's standing. The app
 * rings nothing. One JSON line.
 */
const appProgram = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./wake.schema.g.js"`,
		`const background = []`,
		`const dbOf = (login) => G.NodeDb.layer({ login, deploymentId: "den-wake", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "Freezable", waitUntil: (task) => void background.push(task) } })`,
		`const asker = G.principal(T.askers.roles.asker, {})`,
		`const worker = G.principal(T.workers.roles.worker, {})`,
		`const settled = { leaseMillis: 30000, headroomMillis: 1000, refused: () => G.den.bare, run: () => Effect.succeed({ tag: "Done", output: {} }) }`,
		`const minutes = []`,
		`const serves = { Works: (minuteMillis) => Effect.suspend(() => { minutes.push(minuteMillis); return G.den.wake(T.Works, G.den.workers(T.Works, { Work: settled, BeginFinish: settled }), worker, minuteMillis, 10000) }).pipe(G.Deadline.within("60 seconds"), Effect.provide(dbOf(T.workers))) }`,
		`const wakes = G.den.inProcess(serves)`,
		`const queue = G.denWake.inProcessLayer(serves, wakes)`,
		`const tagOf = (r) => r._tag === "Success" ? "Success" : r.failure._tag`,
		`const call = async (op) => { const r = await Effect.runPromise(Effect.result(op.pipe(G.Deadline.within("60 seconds"), Effect.provide(dbOf(T.askers)), Effect.provide(queue)))); await Promise.all(background.splice(0)); return r }`,
		`const delivered = async () => { const r = await Effect.runPromise(Effect.result(wakes.deliverAll)); return r._tag === "Success" ? r.success.map((w) => w.drained.worked.map((d) => d.tag === "Ended" ? "Ended " + (d.end.tag === "ended" ? d.end.how : d.end.tag) : d.tag)) : [[tagOf(r)]] }`,
		`const before = G.den.minuteOf(Date.now())`,
		`const jotted = await call(G.write(T.jot, { rows: [{ code: "a" }] }, asker))`,
		`const afterJot = await delivered()`,
		`const asked = await call(G.write(T.ask, { rows: [{ key: "a", code: "a" }] }, asker))`,
		`const afterAsk = await delivered()`,
		`const after = G.den.minuteOf(Date.now())`,
		`const roots = await Effect.runPromise(Effect.result(G.read(T.WorksRootsBegin, {}, worker).pipe(G.Deadline.within("60 seconds"), Effect.provide(dbOf(T.workers)))))`,
		`const standing = roots._tag === "Success" ? roots.success.map((r) => r.admission + " " + r.finish) : [tagOf(roots)]`,
		`const wakesOf = { ask: T.ask.wakes, jot: T.jot.wakes, request: T.WorksRequestBegin.wakes, admit: T.WorksAdmitRoots.wakes, claim: T.WorksClaimAttempt.wakes }`,
		`console.log(JSON.stringify({ wakes: wakesOf, jotted: tagOf(jotted), afterJot, asked: tagOf(asked), afterAsk, rungInTheCommitMinute: minutes.map((m) => before <= m && m <= after && m % 60000 === 0 ? 1 : 0), standing }))`
	],
	"\n"
)

/**
 * What the app prints: the flows each program wakes; `jot` committed and nothing delivered; `ask` committed and one
 * wake delivered, whose drain ended the task and the root's finish done; that wake rung at the commit's minute; the
 * root admitted and done.
 */
const expected: Printed = {
	wakes: { ask: ["Works"], jot: [], request: ["Works"], admit: [], claim: [] },
	jotted: "Success",
	afterJot: [],
	asked: "Success",
	afterAsk: [["Ended done", "Ended done"]],
	rungInTheCommitMinute: [1],
	standing: ["admitted done"]
}

const sequence = (checkoutRoot: string, member: Parameters<typeof node>[3], database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-den-wake-" })
			yield* projectAt(checkoutRoot, dir)
			const cli = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const generated = yield* cli(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const drafted = yield* cli(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
			const applied = yield* cli(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)
			const answered = yield* node(dir, appProgram, [], member, database, asSuperuser)
			assert.equal(answered.status, 0, `the app: ${Arr.join(answered.lines, "; ")}`)
			assert.deepEqual(
				printedJson(answered),
				jsonOf(expected),
				"the write that enables the flow rings it when it commits, and that wake works the flow to its end; a write the flow reads nowhere rings nothing"
			)
		})
	)

/** An application's committed write of a flow's request row wakes the flow, with no ring of the application's own. */
export const aCommittedWriteWakesTheFlowItEnables = property.exhaust(
	finite((source) => source.draw(element(["a note, then a root's request, each one write"]))),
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
			name: "den's wake contract: a committed write that makes work for a flow rings that flow, and no other write does"
		},
		box: "one flow with a commanded root, the application's own write of its request row and a write of an unrelated relation, each run under an in-process DenQueue on PostgreSQL 19",
		kept: [],
		kills: []
	}
)
