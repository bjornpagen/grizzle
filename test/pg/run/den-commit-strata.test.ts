/**
 * Multi-stratum den task commits on stock PostgreSQL 19, through the public command line and the generated modules:
 *
 * 1. `aCommitThroughAProgramOfStrataWritesEveryStratumUnderTheLease` (test/fixtures/den-commit-strata): a 3-stratum
 *    `settle` program (stratum 1 inserts `Verdict`, stratum 2 puts `Head` by two branches reading stratum 1, stratum 3
 *    deletes `Pending` beside den's end). Proves atomic commit across all 3 strata under a live lease AND proves that
 *    four lost-lease cases (an already-ended attempt, a live claim called by a wrong holder, an expired lease before
 *    lapsing, and a lapsed attempt while another holder holds attempt 1) write 0 rows across ALL app strata AND 0 den
 *    end rows (`SettlingAttemptEnd`, `SettlingResult`), while the live holder's commit and the unguarded positive
 *    control write every stratum.
 *
 * 2. `aCommitThroughACanonShapeSevenStratumProgramMarksDownstreamRequestsUnderTheLease`
 *    (test/fixtures/den-commit-canon): a 7-stratum Canon `settleRevisionAiCheck`-shape commit program mixing inserts,
 *    a multi-branch put, a stratum-5 derived-relation read of stratum 4's put, tagged task output, and cross-flow
 *    `.requests` inserts into two downstream flows (`Notify`, `Embed`), where `settler` has no direct grant to
 *    `settleRev`. Proves all 7 strata commit atomically for each tagged arm, downstream flows admit and complete every
 *    enqueued request (`withPending` + `requesterPolicies`), and a lost-lease commit writes 0 rows across all 7 strata,
 *    0 downstream requests, 0 `Unadmitted` markers, and 0 den end rows.
 *
 * Both run the engine the Idris gate built in the checkout (compiler/build/exec/grizzle-compile), a build output no
 * checkout copy a mutant runs in holds, so neither states a kill.
 *
 * Oracle: the specification, den's contract for a commit through an app's program: every stratum's rows and any
 * downstream flow's pending request markers are written in the end's own call, exactly while the caller holds the
 * attempt's live lease.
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
 * @owner the den commit test (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "den-commit-strata",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const strataRoot = "Laws"
const canonRoot = "CanonShape"

/** Copies a fixture project into `dir` with the checkout's `node_modules`. */
const copyProject = Effect.fn("copyProject")(function* (
	checkoutRoot: string,
	fixtureName: string,
	files: ReadonlyArray<string>,
	dir: string
) {
	const fs = yield* FileSystem.FileSystem
	const fixture = `${checkoutRoot}/test/fixtures/${fixtureName}`
	for (const file of files) {
		yield* copied(`${fixture}/${file}`, `${dir}/${file}`)
	}
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

/**
 * Property 1 driver:
 * - Seeds `Pending` for docs 1..5.
 * - Asks & drains docs 1 and 2 (live lease atomic 3-stratum commit: insert + 2-branch put + delete).
 * - Lost lease #1 (already-ended attempt of doc 1) targeting doc 5 -> 0 rows changed across app + den tables.
 * - Asks doc 3, admits, claims with holderA (30s lease):
 *   - Lost lease #2 (wrong holder holderB on live lease) targeting doc 3 -> 0 rows changed across app + den tables.
 *   - Live holderA commits doc 3 -> all 3 strata + den end commit atomically.
 * - Asks doc 4, admits, claims attempt 0 with holderA (1ms lease), waits for `SettlingExpiredCheck` DB fact:
 *   - Lost lease #3 (expired lease before lapsing) targeting doc 4 -> 0 rows changed across app + den tables.
 *   - Lapses attempt 0 (`SettlingLapseAttempt`), claims attempt 1 with holderB (30s lease).
 *   - Lost lease #4 (lapsed attempt 0 while holderB holds attempt 1) targeting doc 4 -> 0 rows changed.
 *   - Live holderB commits attempt 1 for doc 4 -> all 3 strata + den end commit atomically.
 * - Positive control: unguarded `settle` called directly for doc 5 writes all 3 strata.
 */
const strataAppProgram = Arr.join(
	[
		`import { Effect, Layer } from "effect"`,
		`import pg from "pg"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./settle.schema.g.js"`,
		`const layer = Layer.merge(G.NodeDb.layer({ login: T.settlers, deploymentId: "den-commit-strata", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }), Layer.succeed(G.DenQueue, { ring: () => Effect.void }))`,
		`const run = (op) => Effect.runPromise(Effect.result(op.pipe(G.Deadline.within("60 seconds"), Effect.provide(layer))))`,
		`const asker = G.principal(T.settlers.roles.asker, {})`,
		`const settler = G.principal(T.settlers.roles.settler, {})`,
		`const seeded = await run(G.write(T.seedPending, { rows: [{ doc: 1n, note: 10 }, { doc: 2n, note: 20 }, { doc: 3n, note: 30 }, { doc: 4n, note: 40 }, { doc: 5n, note: 50 }] }, asker))`,
		`const asked = await run(G.write(T.ask, { rows: [{ key: "d1", doc: 1n }, { key: "d2", doc: 2n }] }, asker))`,
		`const settled = { leaseMillis: 30000, headroomMillis: 1000, refused: () => G.den.bare }`,
		`const failedOf = (doc) => doc === 2n ? [{ check: 3 }, { check: 7 }] : []`,
		`const handlers = { Check: { ...settled, run: (input) => Effect.succeed({ tag: "Done", output: { doc: input.doc, failed: failedOf(input.doc) } }) }, SettleFinish: { ...settled, run: () => Effect.succeed({ tag: "Done", output: {} }) } }`,
		`const drained = await run(G.den.drain(T.Settling, G.den.workers(T.Settling, handlers), settler, 10000))`,
		`const db = new pg.Client()`,
		`await db.connect()`,
		`const snapshot = async () => ({ heads: (await db.query('SELECT doc::text AS doc, phase FROM "${strataRoot}"."Head" ORDER BY 1')).rows, verdicts: (await db.query('SELECT doc::text AS doc, "check" FROM "${strataRoot}"."Verdict" ORDER BY 1, 2')).rows, pending: (await db.query('SELECT doc::text AS doc, note FROM "${strataRoot}"."Pending" ORDER BY 1')).rows, ends: Number((await db.query('SELECT count(*) AS n FROM "${strataRoot}"."SettlingAttemptEnd"')).rows[0].n), results: Number((await db.query('SELECT count(*) AS n FROM "${strataRoot}"."SettlingResult"')).rows[0].n), leases: Number((await db.query('SELECT count(*) AS n FROM "${strataRoot}"."SettlingLease"')).rows[0].n) })`,
		`const committed = await snapshot()`,
		`const ended = (await db.query('SELECT c.root, c.task, c.attempt, c.holder FROM "${strataRoot}"."SettlingClaim" c JOIN "${strataRoot}"."SettlingCheckInput" i ON i.root = c.root AND i.task = c.task WHERE i.doc = 1')).rows[0]`,
		`const staleEnded = await run(G.write(T.SettlingCommitCheck, { root: ended.root, task: ended.task, attempt: ended.attempt, holder: ended.holder, doc: 5n, failed: [{ check: 9 }] }, settler))`,
		`const afterEnded = await snapshot()`,
		`const holderA = new Uint8Array(32).fill(0xaa)`,
		`const holderB = new Uint8Array(32).fill(0xbb)`,
		`const ask3 = await run(G.write(T.ask, { rows: [{ key: "d3", doc: 3n }] }, asker))`,
		`const admit3 = await run(G.write(T.SettlingAdmitRoots, {}, settler))`,
		`const task3 = (await db.query('SELECT root, task FROM "${strataRoot}"."SettlingCheckInput" WHERE doc = 3')).rows[0]`,
		`const claim3 = await run(G.write(T.SettlingClaimAttempt, { root: task3.root, task: task3.task, holder: holderA, lease: 30000n }, settler))`,
		`const attempt3 = claim3._tag === "Success" ? claim3.success.claimed[0].attempt : new Uint8Array(32)`,
		`const beforeWrongHolder = await snapshot()`,
		`const wrongHolder = await run(G.write(T.SettlingCommitCheck, { root: task3.root, task: task3.task, attempt: attempt3, holder: holderB, doc: 3n, failed: [{ check: 9 }] }, settler))`,
		`const afterWrongHolder = await snapshot()`,
		`const rightHolder = await run(G.write(T.SettlingCommitCheck, { root: task3.root, task: task3.task, attempt: attempt3, holder: holderA, doc: 3n, failed: [{ check: 5 }] }, settler))`,
		`const afterRightHolder = await snapshot()`,
		`const ask4 = await run(G.write(T.ask, { rows: [{ key: "d4", doc: 4n }] }, asker))`,
		`const admit4 = await run(G.write(T.SettlingAdmitRoots, {}, settler))`,
		`const task4 = (await db.query('SELECT root, task FROM "${strataRoot}"."SettlingCheckInput" WHERE doc = 4')).rows[0]`,
		`const claim4a = await run(G.write(T.SettlingClaimAttempt, { root: task4.root, task: task4.task, holder: holderA, lease: 1n }, settler))`,
		`const attempt4a = claim4a._tag === "Success" ? claim4a.success.claimed[0].attempt : new Uint8Array(32)`,
		`for (;;) { const exp = await run(G.read(T.SettlingExpiredCheck, { limit: 10n }, settler)); if (exp._tag === "Success" && exp.success.length > 0) break }`,
		`const beforeExpiredCommit = await snapshot()`,
		`const expiredCommit = await run(G.write(T.SettlingCommitCheck, { root: task4.root, task: task4.task, attempt: attempt4a, holder: holderA, doc: 4n, failed: [{ check: 9 }] }, settler))`,
		`const afterExpiredCommit = await snapshot()`,
		`const lapsed = await run(G.write(T.SettlingLapseAttempt, { root: task4.root, task: task4.task, attempt: attempt4a }, settler))`,
		`const claim4b = await run(G.write(T.SettlingClaimAttempt, { root: task4.root, task: task4.task, holder: holderB, lease: 30000n }, settler))`,
		`const attempt4b = claim4b._tag === "Success" ? claim4b.success.claimed[0].attempt : new Uint8Array(32)`,
		`const beforeLapsedCommit = await snapshot()`,
		`const lapsedCommit = await run(G.write(T.SettlingCommitCheck, { root: task4.root, task: task4.task, attempt: attempt4a, holder: holderA, doc: 4n, failed: [{ check: 9 }] }, settler))`,
		`const afterLapsedCommit = await snapshot()`,
		`const reclaimedCommit = await run(G.write(T.SettlingCommitCheck, { root: task4.root, task: task4.task, attempt: attempt4b, holder: holderB, doc: 4n, failed: [{ check: 11 }] }, settler))`,
		`const afterReclaimedCommit = await snapshot()`,
		`const unguarded = await run(G.write(T.settle, { doc: 5n, failed: [{ check: 9 }] }, settler))`,
		`const written = await snapshot()`,
		`await db.end()`,
		`const tagOf = (r) => r._tag === "Success" ? "Success" : r.failure._tag`,
		`const worked = drained._tag === "Success" ? drained.success.worked.map((w) => w.tag === "Ended" ? "Ended " + (w.end.tag === "ended" ? w.end.how : w.end.tag) : w.tag) : [tagOf(drained)]`,
		`console.log(JSON.stringify({ seeded: tagOf(seeded), asked: tagOf(asked), worked, committed, staleEnded: tagOf(staleEnded), afterEnded, ask3: tagOf(ask3), admit3: tagOf(admit3), claim3: tagOf(claim3), beforeWrongHolder, wrongHolder: tagOf(wrongHolder), afterWrongHolder, rightHolder: tagOf(rightHolder), afterRightHolder, ask4: tagOf(ask4), admit4: tagOf(admit4), claim4a: tagOf(claim4a), beforeExpiredCommit, expiredCommit: tagOf(expiredCommit), afterExpiredCommit, lapsed: tagOf(lapsed), claim4b: tagOf(claim4b), beforeLapsedCommit, lapsedCommit: tagOf(lapsedCommit), afterLapsedCommit, reclaimedCommit: tagOf(reclaimedCommit), afterReclaimedCommit, unguarded: tagOf(unguarded), written }))`
	],
	"\n"
)

const strataCommitted = {
	heads: [
		{ doc: "1", phase: 1 },
		{ doc: "2", phase: 2 }
	],
	verdicts: [
		{ doc: "2", check: 3 },
		{ doc: "2", check: 7 }
	],
	pending: [
		{ doc: "3", note: 30 },
		{ doc: "4", note: 40 },
		{ doc: "5", note: 50 }
	],
	ends: 4,
	results: 4,
	leases: 0
} as const

const strataAfterDoc3 = {
	heads: [...strataCommitted.heads, { doc: "3", phase: 2 }],
	verdicts: [...strataCommitted.verdicts, { doc: "3", check: 5 }],
	pending: [
		{ doc: "4", note: 40 },
		{ doc: "5", note: 50 }
	],
	ends: 5,
	results: 5,
	leases: 0
} as const

const strataAfterDoc4 = {
	heads: [...strataAfterDoc3.heads, { doc: "4", phase: 2 }],
	verdicts: [...strataAfterDoc3.verdicts, { doc: "4", check: 11 }],
	pending: [{ doc: "5", note: 50 }],
	ends: 7,
	results: 6,
	leases: 0
} as const

const strataExpected: Printed = {
	seeded: "Success",
	asked: "Success",
	worked: ["Ended done", "Ended done", "Ended done", "Ended done"],
	committed: strataCommitted,
	staleEnded: "Success",
	afterEnded: strataCommitted,
	ask3: "Success",
	admit3: "Success",
	claim3: "Success",
	beforeWrongHolder: { ...strataCommitted, leases: 1 },
	wrongHolder: "Success",
	afterWrongHolder: { ...strataCommitted, leases: 1 },
	rightHolder: "Success",
	afterRightHolder: strataAfterDoc3,
	ask4: "Success",
	admit4: "Success",
	claim4a: "Success",
	beforeExpiredCommit: { ...strataAfterDoc3, leases: 1 },
	expiredCommit: "Success",
	afterExpiredCommit: { ...strataAfterDoc3, leases: 1 },
	lapsed: "Success",
	claim4b: "Success",
	beforeLapsedCommit: { ...strataAfterDoc3, ends: 6, leases: 1 },
	lapsedCommit: "Success",
	afterLapsedCommit: { ...strataAfterDoc3, ends: 6, leases: 1 },
	reclaimedCommit: "Success",
	afterReclaimedCommit: strataAfterDoc4,
	unguarded: "Success",
	written: {
		heads: [...strataAfterDoc4.heads, { doc: "5", phase: 2 }],
		verdicts: [...strataAfterDoc4.verdicts, { doc: "5", check: 9 }],
		pending: [],
		ends: 7,
		results: 6,
		leases: 0
	}
}

/**
 * Property 2 driver (Canon 7-stratum shape):
 * - `seeder` seeds 4 docs (doc 1 initial/kind 0, doc 2 proposal/kind 1, doc 3 retire/kind 2, doc 4 unretire/kind 3)
 *   and requests `Settle` for docs 1, 2, 3.
 * - `settler` (which has NO direct grant to `settleRev`) drains `Settling`: doc 1 ends `Cleared`, doc 2 `Flagged`,
 *   doc 3 `Failed`. Verifies all 7 strata (including stratum-4 multi-branch `SpecHead`, stratum-5 derived
 *   `ApprovalOwed`, and stratum-4/6/7 `NotifyUnadmitted` + `EmbedUnadmitted` pending markers!).
 * - `notifier` drains `Notify` and `embedder` drains `Embed` -> proves every downstream request written inside the
 *   commit-through program is admitted and executed!
 * - Lost-lease check: calls `SettlingCommitCheckCleared` with doc 1's ended attempt for doc 4 -> proves 0 rows
 *   written across all 7 strata, 0 downstream requests, 0 `Unadmitted` rows, and 0 den end rows.
 * - Positive control: `seeder` calls `settleRev` directly for doc 4 (cleared, non-initial antijoin branch ->
 *   `SpecHead(4, 10)`, `Notice(4, 3)`, `Approval(4)`) and downstream flows admit and deliver doc 4.
 */
const canonAppProgram = Arr.join(
	[
		`import { Effect, Layer } from "effect"`,
		`import pg from "pg"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./canon-settle.schema.g.js"`,
		`const layer = Layer.merge(G.NodeDb.layer({ login: T.workers, deploymentId: "den-commit-canon", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }), Layer.succeed(G.DenQueue, { ring: () => Effect.void }))`,
		`const run = (op) => Effect.runPromise(Effect.result(op.pipe(G.Deadline.within("60 seconds"), Effect.provide(layer))))`,
		`const seeder = G.principal(T.workers.roles.seeder, {})`,
		`const settler = G.principal(T.workers.roles.settler, {})`,
		`const notifier = G.principal(T.workers.roles.notifier, {})`,
		`const embedder = G.principal(T.workers.roles.embedder, {})`,
		`const seeded = await run(G.write(T.seedDocs, { heads: [{ doc: 1n, seq: 0, phase: 0 }, { doc: 2n, seq: 0, phase: 0 }, { doc: 3n, seq: 0, phase: 0 }, { doc: 4n, seq: 0, phase: 0 }], specs: [{ doc: 1n, state: 0 }, { doc: 2n, state: 0 }, { doc: 3n, state: 0 }, { doc: 4n, state: 0 }], kinds: [{ doc: 1n, kind: 0 }, { doc: 2n, kind: 1 }, { doc: 3n, kind: 2 }, { doc: 4n, kind: 3 }], initials: [{ doc: 1n }], requests: [{ key: "d1", doc: 1n }, { key: "d2", doc: 2n }, { key: "d3", doc: 3n }] }, seeder))`,
		`const settled = { leaseMillis: 30000, headroomMillis: 1000, refused: () => G.den.bare }`,
		`const outputFor = (doc) => doc === 1n ? { outcome: { tag: "Cleared" }, doc, cleared: [{ doc }], flagged: [], failed: [] } : doc === 2n ? { outcome: { tag: "Flagged" }, doc, cleared: [], flagged: [{ doc }], failed: [] } : { outcome: { tag: "Failed" }, doc, cleared: [], flagged: [], failed: [{ doc }] }`,
		`const settleHandlers = { Check: { ...settled, run: (input) => Effect.succeed({ tag: "Done", output: outputFor(input.doc) }) }, SettleFinish: { ...settled, run: () => Effect.succeed({ tag: "Done", output: {} }) } }`,
		`const drainedSettle = await run(G.den.drain(T.Settling, G.den.workers(T.Settling, settleHandlers), settler, 10000))`,
		`const db = new pg.Client()`,
		`await db.connect()`,
		`const snapshot = async () => ({ heads: (await db.query('SELECT doc::text AS doc, seq, phase FROM "${canonRoot}"."Head" ORDER BY 1')).rows, specs: (await db.query('SELECT doc::text AS doc, state FROM "${canonRoot}"."SpecHead" ORDER BY 1')).rows, notices: (await db.query('SELECT doc::text AS doc, kind FROM "${canonRoot}"."Notice" ORDER BY 1, 2')).rows, transitions: (await db.query('SELECT doc::text AS doc, seq, "toPhase" FROM "${canonRoot}"."Transition" ORDER BY 1, 2')).rows, approvals: (await db.query('SELECT doc::text AS doc FROM "${canonRoot}"."Approval" ORDER BY 1')).rows, delivered: (await db.query('SELECT doc::text AS doc, channel FROM "${canonRoot}"."Delivered" ORDER BY 1, 2')).rows, notifyReqs: Number((await db.query('SELECT count(*) AS n FROM "${canonRoot}"."NotifySyncNoticeRequest"')).rows[0].n), notifyUnadmitted: Number((await db.query('SELECT count(*) AS n FROM "${canonRoot}"."NotifyUnadmitted"')).rows[0].n), embedReqs: Number((await db.query('SELECT count(*) AS n FROM "${canonRoot}"."EmbedEmbedDocRequest"')).rows[0].n), embedUnadmitted: Number((await db.query('SELECT count(*) AS n FROM "${canonRoot}"."EmbedUnadmitted"')).rows[0].n), settleEnds: Number((await db.query('SELECT count(*) AS n FROM "${canonRoot}"."SettlingAttemptEnd"')).rows[0].n), settleResults: Number((await db.query('SELECT count(*) AS n FROM "${canonRoot}"."SettlingResult"')).rows[0].n) })`,
		`const afterSettle = await snapshot()`,
		`const notifyHandlers = { RunSyncNotice: { ...settled, run: (input) => Effect.succeed({ tag: "Done", output: { doc: input.doc } }) }, SyncNoticeFinish: { ...settled, run: () => Effect.succeed({ tag: "Done", output: {} }) } }`,
		`const embedHandlers = { RunEmbedDoc: { ...settled, run: (input) => Effect.succeed({ tag: "Done", output: { doc: input.doc } }) }, EmbedDocFinish: { ...settled, run: () => Effect.succeed({ tag: "Done", output: {} }) } }`,
		`const drainedNotify = await run(G.den.drain(T.Notify, G.den.workers(T.Notify, notifyHandlers), notifier, 10000))`,
		`const drainedEmbed = await run(G.den.drain(T.Embed, G.den.workers(T.Embed, embedHandlers), embedder, 10000))`,
		`const afterDownstream = await snapshot()`,
		`const ended = (await db.query('SELECT c.root, c.task, c.attempt, c.holder FROM "${canonRoot}"."SettlingClaim" c JOIN "${canonRoot}"."SettlingCheckInput" i ON i.root = c.root AND i.task = c.task WHERE i.doc = 1')).rows[0]`,
		`const staleCleared = await run(G.write(T.SettlingCommitCheckCleared, { root: ended.root, task: ended.task, attempt: ended.attempt, holder: ended.holder, doc: 4n, cleared: [{ doc: 4n }], flagged: [], failed: [] }, settler))`,
		`const afterStale = await snapshot()`,
		`const direct = await run(G.write(T.settleRev, { doc: 4n, cleared: [{ doc: 4n }], flagged: [], failed: [] }, seeder))`,
		`const drainedNotify2 = await run(G.den.drain(T.Notify, G.den.workers(T.Notify, notifyHandlers), notifier, 10000))`,
		`const drainedEmbed2 = await run(G.den.drain(T.Embed, G.den.workers(T.Embed, embedHandlers), embedder, 10000))`,
		`const afterDirect = await snapshot()`,
		`await db.end()`,
		`const tagOf = (r) => r._tag === "Success" ? "Success" : r.failure._tag`,
		`const workedCount = (r) => r._tag === "Success" ? r.success.worked.length : -1`,
		`console.log(JSON.stringify({ seeded: tagOf(seeded), settledWorked: workedCount(drainedSettle), afterSettle, notifyWorked: workedCount(drainedNotify), embedWorked: workedCount(drainedEmbed), afterDownstream, staleCleared: tagOf(staleCleared), afterStale, direct: tagOf(direct), notifyWorked2: workedCount(drainedNotify2), embedWorked2: workedCount(drainedEmbed2), afterDirect }))`
	],
	"\n"
)

const canonAfterSettle = {
	heads: [
		{ doc: "1", seq: 1, phase: 1 },
		{ doc: "2", seq: 1, phase: 2 },
		{ doc: "3", seq: 1, phase: 3 },
		{ doc: "4", seq: 0, phase: 0 }
	],
	specs: [
		{ doc: "1", state: 1 },
		{ doc: "2", state: 2 },
		{ doc: "3", state: 3 },
		{ doc: "4", state: 0 }
	],
	notices: [
		{ doc: "1", kind: 0 },
		{ doc: "2", kind: 20 },
		{ doc: "3", kind: 30 }
	],
	transitions: [
		{ doc: "1", seq: 1, toPhase: 1 },
		{ doc: "2", seq: 1, toPhase: 2 },
		{ doc: "3", seq: 1, toPhase: 3 }
	],
	approvals: [{ doc: "1" }],
	delivered: [],
	notifyReqs: 3,
	notifyUnadmitted: 3,
	embedReqs: 1,
	embedUnadmitted: 1,
	settleEnds: 6,
	settleResults: 6
} as const

const canonAfterDownstream = {
	...canonAfterSettle,
	delivered: [
		{ doc: "1", channel: 1 },
		{ doc: "1", channel: 2 },
		{ doc: "2", channel: 1 },
		{ doc: "3", channel: 1 }
	],
	notifyUnadmitted: 0,
	embedUnadmitted: 0
} as const

const canonExpected: Printed = {
	seeded: "Success",
	settledWorked: 6,
	afterSettle: canonAfterSettle,
	notifyWorked: 6,
	embedWorked: 2,
	afterDownstream: canonAfterDownstream,
	staleCleared: "Success",
	afterStale: canonAfterDownstream,
	direct: "Success",
	notifyWorked2: 2,
	embedWorked2: 2,
	afterDirect: {
		heads: [
			{ doc: "1", seq: 1, phase: 1 },
			{ doc: "2", seq: 1, phase: 2 },
			{ doc: "3", seq: 1, phase: 3 },
			{ doc: "4", seq: 1, phase: 1 }
		],
		specs: [
			{ doc: "1", state: 1 },
			{ doc: "2", state: 2 },
			{ doc: "3", state: 3 },
			{ doc: "4", state: 10 }
		],
		notices: [
			{ doc: "1", kind: 0 },
			{ doc: "2", kind: 20 },
			{ doc: "3", kind: 30 },
			{ doc: "4", kind: 3 }
		],
		transitions: [
			{ doc: "1", seq: 1, toPhase: 1 },
			{ doc: "2", seq: 1, toPhase: 2 },
			{ doc: "3", seq: 1, toPhase: 3 },
			{ doc: "4", seq: 1, toPhase: 1 }
		],
		approvals: [{ doc: "1" }, { doc: "4" }],
		delivered: [
			{ doc: "1", channel: 1 },
			{ doc: "1", channel: 2 },
			{ doc: "2", channel: 1 },
			{ doc: "3", channel: 1 },
			{ doc: "4", channel: 1 },
			{ doc: "4", channel: 2 }
		],
		notifyReqs: 4,
		notifyUnadmitted: 0,
		embedReqs: 2,
		embedUnadmitted: 0,
		settleEnds: 6,
		settleResults: 6
	}
}

const runFixture = (
	checkoutRoot: string,
	fixtureName: string,
	files: ReadonlyArray<string>,
	appProgram: string,
	expected: Printed,
	message: string,
	member: Parameters<typeof node>[3],
	database: string
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: `grizzle-${fixtureName}-` })
			yield* copyProject(checkoutRoot, fixtureName, files, dir)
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
			assert.deepEqual(printedJson(answered), jsonOf(expected), message)
		})
	)

/** A flow whose task commits through a 3-stratum insert+put+delete program, verified on PostgreSQL 19. */
export const aCommitThroughAProgramOfStrataWritesEveryStratumUnderTheLease = property.exhaust(
	finite((source) =>
		source.draw(
			element([
				"three strata (insert, two-branch put, delete): live commits, four lost-lease modes, and unguarded control"
			])
		)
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
						yield* dropRoles(clone.member, clone.name, strataRoot)
						yield* runFixture(
							checkoutRoot,
							"den-commit-strata",
							["grizzle.config.ts", "settle.schema.ts"],
							strataAppProgram,
							strataExpected,
							"every stratum (insert, two-branch put, delete) commits atomically under a live lease and writes 0 rows across all app and den tables under ended, wrong-holder, expired, and lapsed leases",
							clone.member,
							clone.name
						).pipe(Effect.ensuring(dropRoles(clone.member, clone.name, strataRoot)))
					})
				),
		oracle: {
			kind: "specification",
			name: "den's contract for a commit through an app's program: every stratum's rows written in the end's call, exactly under the attempt's live lease"
		},
		box: "a Check task committing through `settle` (insert, two-branch put, delete across 3 strata) on PostgreSQL 19",
		kept: [],
		kills: []
	}
)

/** A flow whose tagged-output task commits through a Canon-shape 7-stratum program writing downstream flow requests. */
export const aCommitThroughACanonShapeSevenStratumProgramMarksDownstreamRequestsUnderTheLease =
	property.exhaust(
		finite((source) =>
			source.draw(
				element([
					"seven strata (insert, multi-branch put, derived read, two downstream flows' requests): live drain, downstream drains, lost lease, and direct control"
				])
			)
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
							yield* dropRoles(clone.member, clone.name, canonRoot)
							yield* runFixture(
								checkoutRoot,
								"den-commit-canon",
								["grizzle.config.ts", "canon-settle.schema.ts"],
								canonAppProgram,
								canonExpected,
								"all 7 strata and both downstream flows' pending request markers commit atomically under a live lease (even with no direct grant to settleRev) and write 0 rows under a lost lease",
								clone.member,
								clone.name
							).pipe(Effect.ensuring(dropRoles(clone.member, clone.name, canonRoot)))
						})
					),
			oracle: {
				kind: "specification",
				name: "den's contract for a multi-stratum commit writing downstream flow requests: every stratum and downstream Unadmitted marker commits atomically under the live lease"
			},
			box: "a tagged-output Check task committing through a Canon-shape 7-stratum program with two downstream flows on PostgreSQL 19",
			kept: [],
			kills: []
		}
	)
