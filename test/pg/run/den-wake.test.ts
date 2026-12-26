/**
 * A committed write wakes the flows it makes work for, on stock PostgreSQL 19, through the public command line and the
 * generated module:
 * 1. `aCommittedWriteWakesTheFlowItEnables` (test/fixtures/den-wake): `ask` inserts the request row of `Works`'s
 *    commanded root `Begin`, `jot` inserts an unrelated note. `jot` leaves the queue empty; `ask` without `DenQueue`
 *    (bypassing TypeScript from JS) dies fast before writing any row; `ask` under `DenQueue` commits and rings `Works`
 *    once at the commit's minute, and delivering that wake works the flow to `admitted done` with no census tick.
 * 2. `polarityAndCrossFlowWakesDriveFlowsOnPg19` (test/fixtures/den-wake-polarity): exercises positive (`Gate` in
 *    `GateClear = Gate ▷ Blocker`), negative (`Blocker` under antijoin, `Paused` via `WorksPause`/`WorksResume`,
 *    `FlowAOpen` via `den.idle(FlowA)`), opaque (`Vote` under `GroupBy` `VoteCount`), rewrite (`updGate`, `putBlocker`),
 *    and cross-flow (`FlowA` task `StepA` committing through `writeHandOff` + `FlowA` root finish deleting `FlowAOpen`
 *    waking `FlowB`, while housekeeping and self-drain wake nothing) end to end on stock PostgreSQL 19.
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
const polarRoot = "Polar"

/** The project (test/fixtures/den-wake) in `dir`: its configuration and schema, the checkout's packages. */
const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	const fixture = `${checkoutRoot}/test/fixtures/den-wake`
	yield* copied(`${fixture}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
	yield* copied(`${fixture}/wake.schema.ts`, `${dir}/wake.schema.ts`)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

/** The polarity + cross-flow project (test/fixtures/den-wake-polarity) in `dir`. */
const polarProjectAt = Effect.fn("polarProjectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	const fixture = `${checkoutRoot}/test/fixtures/den-wake-polarity`
	yield* copied(`${fixture}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
	yield* copied(`${fixture}/polarity.schema.ts`, `${dir}/polarity.schema.ts`)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

/**
 * The app: the flows each generated program wakes; then, as the asker on a freezable host (its background work awaited
 * after each call): calling waking `ask` without `DenQueue` (JS bypass) fails fast as a defect before writing anything;
 * calling quiet `jot` without `DenQueue` succeeds and rings nothing; calling `ask` under `DenQueue` commits and rings
 * `Works` once in the commit's minute, and delivering that wake works the root to `admitted done`. One JSON line.
 */
const appProgram = Arr.join(
	[
		`import { Effect, Exit } from "effect"`,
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
		`const callWithoutQueue = async (op) => { const exit = await Effect.runPromiseExit(op.pipe(G.Deadline.within("60 seconds"), Effect.provide(dbOf(T.askers)))); await Promise.all(background.splice(0)); return Exit.isSuccess(exit) ? "Success" : "Died" }`,
		`const delivered = async () => { const r = await Effect.runPromise(Effect.result(wakes.deliverAll)); return r._tag === "Success" ? r.success.map((w) => w.drained.worked.map((d) => d.tag === "Ended" ? "Ended " + (d.end.tag === "ended" ? d.end.how : d.end.tag) : d.tag)) : [[tagOf(r)]] }`,
		`const before = G.den.minuteOf(Date.now())`,
		`const askWithoutQueue = await callWithoutQueue(G.write(T.ask, { rows: [{ key: "missing-q", code: "missing-q" }] }, asker))`,
		`const jotWithoutQueue = await callWithoutQueue(G.write(T.jot, { rows: [{ code: "a" }] }, asker))`,
		`const afterJot = await delivered()`,
		`const asked = await call(G.write(T.ask, { rows: [{ key: "a", code: "a" }] }, asker))`,
		`const afterAsk = await delivered()`,
		`const after = G.den.minuteOf(Date.now())`,
		`const roots = await Effect.runPromise(Effect.result(G.read(T.WorksRootsBegin, {}, worker).pipe(G.Deadline.within("60 seconds"), Effect.provide(dbOf(T.workers)))))`,
		`const standing = roots._tag === "Success" ? roots.success.map((r) => r.admission + " " + r.finish) : [tagOf(roots)]`,
		`const wakesOf = { ask: T.ask.wakes, jot: T.jot.wakes, request: T.WorksRequestBegin.wakes, admit: T.WorksAdmitRoots.wakes, claim: T.WorksClaimAttempt.wakes }`,
		`console.log(JSON.stringify({ wakes: wakesOf, askWithoutQueue, jotWithoutQueue, afterJot, asked: tagOf(asked), afterAsk, rungInTheCommitMinute: minutes.map((m) => before <= m && m <= after && m % 60000 === 0 ? 1 : 0), standing }))`
	],
	"\n"
)

/**
 * What the app prints: the flows each program wakes; `ask` without `DenQueue` died before writing; `jot` without
 * `DenQueue` committed and delivered nothing; `ask` with `DenQueue` committed and delivered one wake whose drain ended
 * the task and finish done; that wake rung in the commit's minute; only the committed root stands (`admitted done`).
 */
const expected: Printed = {
	wakes: { ask: ["Works"], jot: [], request: ["Works"], admit: [], claim: [] },
	askWithoutQueue: "Died",
	jotWithoutQueue: "Success",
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
				"the write that enables the flow rings it when it commits, and that wake works the flow to its end; a write without DenQueue dies; a write the flow reads nowhere rings nothing"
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

/**
 * Polarity & cross-flow app on stock PG19:
 * 1. Positive / negative / opaque / rewrite wakes:
 *    - Seeds a `Blocker` (`addBlocker`, negative insert -> rings NOTHING).
 *    - Requests `Works` (`askWork` -> rings `Works`, root admitted, `Work` awaits `GateClear` + `VoteCount`).
 *    - Pauses `hold` (`WorksPause`, negative insert -> rings NOTHING).
 *    - Adds `Gate` (`addGate`, positive insert -> rings `Works`; still blocked + paused + no votes).
 *    - Updates `Gate` (`updGate`, rewrite -> rings `Works`).
 *    - Adds `Vote` (`addVote`, opaque insert -> rings `Works`), deletes + re-adds `Vote` (`delVote`, opaque delete ->
 *      rings `Works`; `addVote` -> rings `Works`).
 *    - Puts `Blocker` (`putBlocker`, rewrite on negative -> rings `Works`).
 *    - Deletes `Blocker` (`delBlocker`, negative delete -> rings `Works`; still paused).
 *    - Resumes `hold` (`WorksResume`, negative delete -> rings `Works` -> `Work` and `BeginFinish` end done!).
 *    - Deletes `Gate` (`delGate`, positive delete -> rings NOTHING!).
 * 2. Cross-flow wakes (no hand-written rings, no census ticks):
 *    - Requests `FlowB` (`FlowBRequestStartB`, waiting on `den.idle(FlowA)` and `HandOff`) and `FlowA`
 *      (`FlowARequestStartA` -> rings `FlowA`).
 *    - Delivering the `FlowA` wake drains `FlowA`: `StepA` commits through `writeHandOff` (`wakes: ["FlowB"]`) and
 *      `StartAFinish` deletes `FlowAOpen` (`wakes: ["FlowB"]`), automatically ringing `FlowB` (and never self-ringing
 *      `FlowA`), which drains `FlowB` to `admitted done`!
 */
const polarityAppProgram = Arr.join(
	[
		`import { Effect, Layer } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./polarity.schema.g.js"`,
		`const background = []`,
		`const dbOf = (login) => G.NodeDb.layer({ login, deploymentId: "den-polar", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "Freezable", waitUntil: (task) => void background.push(task) } })`,
		`const asker = G.principal(T.askers.roles.asker, { Session__sub: "u_polar" })`,
		`const worker = G.principal(T.workers.roles.worker, {})`,
		`const settled = { leaseMillis: 30000, headroomMillis: 1000, refused: () => G.den.bare, run: () => Effect.succeed({ tag: "Done", output: {} }) }`,
		`const stepAHandler = { leaseMillis: 30000, headroomMillis: 1000, refused: () => G.den.bare, run: (input) => Effect.succeed({ tag: "Done", output: { rows: [{ code: input.code }] } }) }`,
		`const recorded = []`,
		`const recordQueue = Layer.succeed(G.DenQueue, { ring: (items) => Effect.sync(() => { recorded.push(items.map((x) => x.wake.flow)) }) })`,
		`const runAsker = async (op) => { const r = await Effect.runPromise(Effect.result(op.pipe(G.Deadline.within("60 seconds"), Effect.provide(dbOf(T.askers)), Effect.provide(recordQueue)))); await Promise.all(background.splice(0)); return r._tag }`,
		`const runWorker = async (op) => { const r = await Effect.runPromise(Effect.result(op.pipe(G.Deadline.within("60 seconds"), Effect.provide(dbOf(T.workers)), Effect.provide(recordQueue)))); await Promise.all(background.splice(0)); return r._tag }`,
		`const drainWorks = async () => { const r = await Effect.runPromise(Effect.result(G.den.drain(T.Works, G.den.workers(T.Works, { Work: settled, BeginFinish: settled }), worker, 10000).pipe(G.Deadline.within("60 seconds"), Effect.provide(dbOf(T.workers))))); return r._tag }`,
		`const step = async (label, fn) => { recorded.length = 0; const tag = await fn(); return [label, tag, recorded.flat()] }`,
		`const trace = []`,
		`trace.push(await step("addBlocker", () => runAsker(G.write(T.addBlocker, { rows: [{ code: "c1", reason: "r1" }] }, asker))))`,
		`trace.push(await step("askWork", () => runAsker(G.write(T.askWork, { rows: [{ key: "k1", code: "c1" }] }, asker))))`,
		`await drainWorks()`,
		`trace.push(await step("WorksPause", () => runWorker(G.write(T.WorksPause, { target: "Hold" }, worker))))`,
		`trace.push(await step("addGate", () => runAsker(G.write(T.addGate, { rows: [{ code: "c1", note: "n1" }] }, asker))))`,
		`trace.push(await step("updGate", () => runAsker(G.write(T.updGate, { rows: [{ code: "c1", note: "n2" }] }, asker))))`,
		`trace.push(await step("addVote", () => runAsker(G.write(T.addVote, { rows: [{ code: "only", voter: "v1" }] }, asker))))`,
		`trace.push(await step("addVote2", () => runAsker(G.write(T.addVote, { rows: [{ code: "only", voter: "v2" }] }, asker))))`,
		`trace.push(await step("putBlocker", () => runAsker(G.write(T.putBlocker, { rows: [{ code: "c1", reason: "r2" }] }, asker))))`,
		`trace.push(await step("delBlocker", () => runAsker(G.write(T.delBlocker, { rows: [{ code: "c1" }] }, asker))))`,
		`trace.push(await step("WorksResume", () => runWorker(G.write(T.WorksResume, { target: "Hold" }, worker))))`,
		`await drainWorks()`,
		`const worksBeforeDelVote = await Effect.runPromise(G.read(T.WorksRootsBegin, {}, worker).pipe(G.Deadline.within("60 seconds"), Effect.provide(dbOf(T.workers)))).then((rs) => rs.map((r) => r.admission + " " + r.finish))`,
		`trace.push(await step("delVote", () => runAsker(G.write(T.delVote, { rows: [{ code: "only", voter: "v2" }] }, asker))))`,
		`await drainWorks()`,
		`trace.push(await step("delGate", () => runAsker(G.write(T.delGate, { rows: [{ code: "c1" }] }, asker))))`,
		`const worksStanding = await Effect.runPromise(G.read(T.WorksRootsBegin, {}, worker).pipe(G.Deadline.within("60 seconds"), Effect.provide(dbOf(T.workers)))).then((rs) => rs.map((r) => r.admission + " " + r.finish))`,
		`const crossLog = []`,
		`let crossQueueLayer`,
		`const crossServes = {`,
		`  FlowA: (m) => Effect.suspend(() => { crossLog.push("FlowA"); return G.den.wake(T.FlowA, G.den.workers(T.FlowA, { StepA: stepAHandler, StartAFinish: settled }), worker, m, 10000) }).pipe(G.Deadline.within("60 seconds"), Effect.provide(dbOf(T.workers)), Effect.provide(crossQueueLayer)),`,
		`  FlowB: (m) => Effect.suspend(() => { crossLog.push("FlowB"); return G.den.wake(T.FlowB, G.den.workers(T.FlowB, { StepB: settled, StartBFinish: settled }), worker, m, 10000) }).pipe(G.Deadline.within("60 seconds"), Effect.provide(dbOf(T.workers)))`,
		`}`,
		`const crossWakes = G.den.inProcess(crossServes)`,
		`crossQueueLayer = G.denWake.inProcessLayer(crossServes, crossWakes)`,
		`await Effect.runPromise(G.write(T.FlowARequestStartA, { requests: [{ key: "xa", code: "x1" }] }, asker).pipe(G.Deadline.within("60 seconds"), Effect.provide(dbOf(T.askers)), Effect.provide(crossQueueLayer)))`,
		`await Promise.all(background.splice(0))`,
		`await Effect.runPromise(G.write(T.FlowBRequestStartB, { requests: [{ key: "xb", code: "x1" }] }, asker).pipe(G.Deadline.within("60 seconds"), Effect.provide(dbOf(T.askers)), Effect.provide(crossQueueLayer)))`,
		`await Promise.all(background.splice(0))`,
		`for (let i = 0; i < 4; i++) { await Effect.runPromise(crossWakes.deliverAll); await Promise.all(background.splice(0)) }`,
		`const flowAStanding = await Effect.runPromise(G.read(T.FlowARootsStartA, {}, worker).pipe(G.Deadline.within("60 seconds"), Effect.provide(dbOf(T.workers)))).then((rs) => rs.map((r) => r.admission + " " + r.finish))`,
		`const flowBStanding = await Effect.runPromise(G.read(T.FlowBRootsStartB, {}, worker).pipe(G.Deadline.within("60 seconds"), Effect.provide(dbOf(T.workers)))).then((rs) => rs.map((r) => r.admission + " " + r.finish))`,
		`const wakesMeta = {`,
		`  addGate: T.addGate.wakes, delGate: T.delGate.wakes, updGate: T.updGate.wakes,`,
		`  addBlocker: T.addBlocker.wakes, delBlocker: T.delBlocker.wakes, putBlocker: T.putBlocker.wakes,`,
		`  addVote: T.addVote.wakes, delVote: T.delVote.wakes,`,
		`  pause: T.WorksPause.wakes, resume: T.WorksResume.wakes,`,
		`  stepA: T.FlowACommitStepA.wakes, finishA: T.FlowACommitStartAFinish.wakes,`,
		`  admitA: T.FlowAAdmitRoots.wakes, claimA: T.FlowAClaimAttempt.wakes,`,
		`  stepB: T.FlowBCommitStepB.wakes`,
		`}`,
		`console.log(JSON.stringify({ wakesMeta, trace, worksBeforeDelVote, worksStanding, flowAStanding, flowBStanding, flowARuns: crossLog.filter((x) => x === "FlowA").length, flowBRunsAtLeastTwo: crossLog.filter((x) => x === "FlowB").length >= 2 ? 1 : 0 }))`
	],
	"\n"
)

const expectedPolarity: Printed = {
	wakesMeta: {
		addGate: ["Works"],
		delGate: [],
		updGate: ["Works"],
		addBlocker: [],
		delBlocker: ["Works"],
		putBlocker: ["Works"],
		addVote: ["Works"],
		delVote: ["Works"],
		pause: [],
		resume: ["Works"],
		stepA: ["FlowB"],
		finishA: ["FlowB"],
		admitA: [],
		claimA: [],
		stepB: []
	},
	trace: [
		["addBlocker", "Success", []],
		["askWork", "Success", ["Works"]],
		["WorksPause", "Success", []],
		["addGate", "Success", ["Works"]],
		["updGate", "Success", ["Works"]],
		["addVote", "Success", ["Works"]],
		["addVote2", "Success", ["Works"]],
		["putBlocker", "Success", ["Works"]],
		["delBlocker", "Success", ["Works"]],
		["WorksResume", "Success", ["Works"]],
		["delVote", "Success", ["Works"]],
		["delGate", "Success", []]
	],
	worksBeforeDelVote: ["admitted unfinished"],
	worksStanding: ["admitted done"],
	flowAStanding: ["admitted done"],
	flowBStanding: ["admitted done"],
	flowARuns: 1,
	flowBRunsAtLeastTwo: 1
}

const polaritySequence = (
	checkoutRoot: string,
	member: Parameters<typeof node>[3],
	database: string
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-den-wake-polar-" })
			yield* polarProjectAt(checkoutRoot, dir)
			const cli = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const generated = yield* cli(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const drafted = yield* cli(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
			const applied = yield* cli(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)
			const answered = yield* node(dir, polarityAppProgram, [], member, database, asSuperuser)
			assert.equal(answered.status, 0, `the polarity app: ${Arr.join(answered.lines, "; ")}`)
			assert.deepEqual(
				printedJson(answered),
				jsonOf(expectedPolarity),
				"positive, negative, opaque, rewrite, and cross-flow wakes ring exactly the flows each write enables, with no self-ring loops"
			)
		})
	)

/** Positive, negative, opaque, rewrite, and cross-flow wakes run end to end on PostgreSQL 19. */
export const polarityAndCrossFlowWakesDriveFlowsOnPg19 = property.exhaust(
	finite((source) =>
		source.draw(element(["positive, negative, opaque, rewrite, and cross-flow wakes"]))
	),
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
						yield* dropRoles(clone.member, clone.name, polarRoot)
						yield* polaritySequence(checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, polarRoot))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "Den.Wakes polarity and cross-flow specification on PostgreSQL 19"
		},
		box: "Works awaiting GateClear (positive Gate, negative Blocker) and VoteCount (opaque Vote) with pause handle, plus FlowA handing off to FlowB (positive HandOff + negative idle precondition)",
		kept: [],
		kills: []
	}
)
