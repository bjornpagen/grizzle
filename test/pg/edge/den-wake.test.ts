/**
 * Mounted edge endpoints ring `DenQueue` on committed writes (and never on rollbacks or quiet writes), end to end on
 * stock PostgreSQL 19 through `grizzle generate`, `grizzle migrate`, and `gEdge.mount` (test/fixtures/den-wake-polarity):
 * - Mounting the generated waking `askersEndpoints` with `denWake: { tag: "None" }` throws synchronously.
 * - Mounting `quietLoginEndpoints` with `denWake: { tag: "None" }` succeeds.
 * - Mounting `askersEndpoints` on a `Freezable` host (`kind: "vercel"` with `waitUntil`) with `denWake: { tag: "Queue", layer }`:
 *   - POST `/jot` (quiet write, 200) commits and rings nothing.
 *   - POST `/gate` (waking write, 200) commits, schedules the ring off-path via `waitUntil`, and rings `Works` once.
 *   - POST `/gate` again with the same key (duplicate key refusal 409, rolled back!) rings NOTHING.
 *   - POST `/ask` (waking write, 200) commits and rings `Works` via `waitUntil`; delivering that wake drains `Works`
 *     (after `Vote` is seeded) to `admitted done` with zero census ticks.
 *
 * Oracle: specification of `gEdge.mount`'s `DenWake` wiring on PostgreSQL 19.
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
 * @owner the edge den-wake PG19 test (test/pg/edge)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "edge-den-wake",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Polar"

const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	const fixture = `${checkoutRoot}/test/fixtures/den-wake-polarity`
	yield* copied(`${fixture}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
	yield* copied(`${fixture}/polarity.schema.ts`, `${dir}/polarity.schema.ts`)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

const mountAppProgram = Arr.join(
	[
		`import crypto from "node:crypto"`,
		`import { Effect, Layer } from "effect"`,
		`import * as E from "@bjornpagen/grizzle/edge"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./polarity.schema.g.js"`,
		`const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 })`,
		`const pem = publicKey.export({ type: "spki", format: "pem" }).toString()`,
		`const b64u = (v) => Buffer.from(v).toString("base64url")`,
		`const farFuture = 2 ** 40`,
		`const issuer = "https://clerk.edge-wake.example"`,
		`const origin = "https://app.edge-wake.example"`,
		`const token = (() => {`,
		`  const h = b64u(JSON.stringify({ alg: "RS256", typ: "JWT" }))`,
		`  const b = b64u(JSON.stringify({ azp: origin, exp: farFuture, iat: 0, iss: issuer, nbf: 0, sid: "sess_1", sts: "active", sub: "user_edge_wake", v: 2 }))`,
		`  const s = crypto.sign("RSA-SHA256", Buffer.from(h + "." + b), privateKey).toString("base64url")`,
		`  return h + "." + b + "." + s`,
		`})()`,
		`const reach = { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }`,
		`const clerk = { issuer, jwtKey: (env) => env.CLERK_JWT_KEY, authorizedParties: [origin], tokenLifetimeSeconds: farFuture, backend: { tag: "Api", apiUrl: "https://api.clerk.edge-wake.example", secretKey: () => "sk_test", organizations: [] } }`,
		`const env = { CLERK_JWT_KEY: pem }`,
		`const worker = G.principal(T.workers.roles.worker, {})`,
		`const asker = G.principal(T.askers.roles.asker, { Session__sub: "user_edge_wake" })`,
		`const settled = { leaseMillis: 30000, headroomMillis: 1000, refused: () => G.den.bare, run: () => Effect.succeed({ tag: "Done", output: {} }) }`,
		`const workerDb = G.NodeDb.layer({ login: T.workers, deploymentId: "edge-wake", reach, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const askerDb = G.NodeDb.layer({ login: T.askers, deploymentId: "edge-wake", reach, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`let noneThrew = false`,
		`try {`,
		`  E.mount({ modules: [T.askersEndpoints], clerk, mcp: { tag: "Unserved" }, onCommit: { tag: "None" }, denWake: { tag: "None" }, kind: "vercel", host: { env, reach, credential: { tag: "Peer" }, deploymentId: "edge-wake", sqlTools: [], waitUntil: () => {}, attachPool: () => {} } })`,
		`} catch (err) {`,
		`  noneThrew = err instanceof Error && err.message.includes("Works") && err.message.includes("denWake is None")`,
		`}`,
		`const quietMounted = E.mount({ modules: [T.quietLoginEndpoints], clerk, mcp: { tag: "Unserved" }, onCommit: { tag: "None" }, denWake: { tag: "None" }, kind: "vercel", host: { env, reach, credential: { tag: "Peer" }, deploymentId: "edge-wake", sqlTools: [], waitUntil: () => {}, attachPool: () => {} } })`,
		`await quietMounted.dispose()`,
		`const background = []`,
		`const rungFlows = []`,
		`const serves = { Works: (m) => G.den.wake(T.Works, G.den.workers(T.Works, { Work: settled, BeginFinish: settled }), worker, m, 10000).pipe(G.Deadline.within("60 seconds"), Effect.provide(workerDb)) }`,
		`const wakes = G.den.inProcess(serves)`,
		`const baseQueue = G.denWake.inProcessLayer(serves, wakes)`,
		`const spyQueue = Layer.effect(G.DenQueue, Effect.map(G.DenQueue, (q) => ({ ring: (items) => { rungFlows.push(items.map((x) => x.wake.flow)); return q.ring(items) } }))).pipe(Layer.provide(baseQueue))`,
		`await Effect.runPromise(G.write(T.addVote, { rows: [{ code: "only", voter: "v1" }] }, asker).pipe(G.Deadline.within("60 seconds"), Effect.provide(askerDb), Effect.provide(Layer.succeed(G.DenQueue, { ring: () => Effect.void }))))`,
		`const mounted = E.mount({`,
		`  modules: [T.askersEndpoints],`,
		`  clerk,`,
		`  mcp: { tag: "Unserved" },`,
		`  onCommit: { tag: "None" },`,
		`  denWake: { tag: "Queue", layer: () => spyQueue },`,
		`  kind: "vercel",`,
		`  host: { env, reach, credential: { tag: "Peer" }, deploymentId: "edge-wake", sqlTools: [], waitUntil: (p) => void background.push(p), attachPool: () => {} }`,
		`})`,
		`const post = async (path, body) => {`,
		`  rungFlows.length = 0`,
		`  const res = await mounted.fetch(new Request("https://edge-wake.example" + path, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + token }, body: JSON.stringify(body) }))`,
		`  const pending = background.splice(0)`,
		`  await Promise.all(pending)`,
		`  return { status: res.status, waitUntilCount: pending.length, rung: rungFlows.flat() }`,
		`}`,
		`const jotRes = await post("/jot", { rows: [{ code: "n1" }] })`,
		`const gateRes = await post("/gate", { rows: [{ code: "e1", note: "ok" }] })`,
		`const dupGateRes = await post("/gate", { rows: [{ code: "e1", note: "dup" }] })`,
		`const askRes = await post("/ask", { rows: [{ key: "ek1", code: "e1" }] })`,
		`await Effect.runPromise(wakes.deliverAll)`,
		`const standing = await Effect.runPromise(G.read(T.WorksRootsBegin, {}, worker).pipe(G.Deadline.within("60 seconds"), Effect.provide(workerDb))).then((rs) => rs.map((r) => r.admission + " " + r.finish))`,
		`await mounted.dispose()`,
		`console.log(JSON.stringify({ noneThrew: noneThrew ? 1 : 0, jotStatus: jotRes.status, jotRung: jotRes.rung, gateStatus: gateRes.status, gateRung: gateRes.rung, gateUsedWaitUntil: gateRes.waitUntilCount > 0 ? 1 : 0, dupGateStatus: dupGateRes.status, dupGateRung: dupGateRes.rung, askStatus: askRes.status, askRung: askRes.rung, standing }))`
	],
	"\n"
)

const expected: Printed = {
	noneThrew: 1,
	jotStatus: 200,
	jotRung: [],
	gateStatus: 200,
	gateRung: ["Works"],
	gateUsedWaitUntil: 1,
	dupGateStatus: 409,
	dupGateRung: [],
	askStatus: 200,
	askRung: ["Works"],
	standing: ["admitted done"]
}

const sequence = (checkoutRoot: string, member: Parameters<typeof node>[3], database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-edge-den-wake-" })
			yield* projectAt(checkoutRoot, dir)
			const cli = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const generated = yield* cli(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const drafted = yield* cli(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
			const applied = yield* cli(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)
			const answered = yield* node(dir, mountAppProgram, [], member, database, asSuperuser)
			assert.equal(answered.status, 0, `mounted edge app: ${Arr.join(answered.lines, "; ")}`)
			assert.deepEqual(
				printedJson(answered),
				jsonOf(expected),
				"a committed write through gEdge.mount rings DenQueue via waitUntil and drives the flow to completion; a rolled-back or quiet write rings nothing"
			)
		})
	)

/** A committed write through `gEdge.mount` rings `DenQueue` off-path via `waitUntil`; a rolled-back write rings nothing. */
export const aCommittedWriteThroughMountedEdgeRingsDenQueue = property.exhaust(
	finite((source) =>
		source.draw(element(["mounted edge waking write, duplicate-key rollback, and quiet write"]))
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
						yield* dropRoles(clone.member, clone.name, root)
						yield* sequence(checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, root))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "gEdge.mount DenQueue contract on stock PostgreSQL 19"
		},
		box: "generated waking and quiet HTTP endpoints mounted via gEdge.mount on a Freezable host over PostgreSQL 19",
		kept: [],
		kills: []
	}
)
