/**
 * Failing-first property PA (L1a S0): refused and unchanged pre-state outcome arms on live PostgreSQL 19.
 * Over arm lists covering all five 4xx refusal statuses (403, 404, 409, 412, 422), both kinds (refused and
 * unchanged), both polarities (present and absent), and all 2^3 state bitmasks:
 * - the first firing pre-state arm is the answer through both `R.write` and `packages/edge` (`answersOf`);
 * - zero rows are written, zero Den wakes are rung, and zero `onCommit` callbacks fire;
 * - when no pre-state arm fires, the write commits its row, rings Den wakes, and fires `onCommit`.
 *
 * Oracle: pure bitmask truth table evaluating each arm's polarity against the pre-state presence vector.
 */

import { isObject, type Json, jsonNumber, readJson } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { boolean, element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option } from "effect"
import { asSuperuser, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the outcome-prestate-arms PG19 test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "outcome-prestate-arms",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "PreStateArmsPg"

const statuses = [403, 404, 409, 412, 422] as const
type RefStatus = (typeof statuses)[number]

const schemaSource = `import * as g from "@bjornpagen/grizzle/schema"
import * as den from "@bjornpagen/grizzle/schema/flow"

const Id = g.refinement("Id", g.str.bytes(64))
const DocGroup = g.lockGroup("DocGroup", { docId: Id }, g.anyFirstInsert, g.keyed, g.kept)

const Owner = g.mutable(DocGroup, "Owner", { docId: Id, actor: Id }, (o) => [o.docId, o.actor])
const Blocker = g.mutable(DocGroup, "Blocker", { docId: Id }, (b) => [b.docId])
const Approval = g.relationUnder(DocGroup, "Approval", { docId: Id, actor: Id }, (a) => [a.docId, a.actor])

export const ${root} = g.schema("${root}", [Owner, Blocker, Approval], [DocGroup])

const settled = {
	error: den.never,
	uses: [],
	retry: den.untilSettled,
	waits: den.untilSettled
} as const

const NotifyTask = den.task("NotifyTask", {
	input: den.payload({ docId: den.flat(Id), actor: den.flat(Id) }),
	output: den.nothing,
	reads: () => [],
	awaits: (input) => [den.keyed(Approval, { docId: input.docId, actor: input.actor })],
	founded: () => [],
	due: () => den.dueWhenSpawned,
	commit: den.commitsNothing,
	...settled
})

const NotifyRoot = den.root("NotifyRoot", {
	entry: den.commanded(den.given),
	input: den.payload({ docId: den.flat(Id), actor: den.flat(Id) }),
	start: (input) => [NotifyTask.of({ docId: input.docId, actor: input.actor })],
	finish: { reads: [NotifyTask], output: den.nothing, commit: den.commitsNothing, ...settled },
	exclusive: () => den.shared,
	window: den.always,
	precondition: den.noPrecondition
})

export const seedState = g.updateProgram(
	"seedState",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ owners: g.tuplesOf(Owner), blockers: g.tuplesOf(Blocker), approvals: g.tuplesOf(Approval) })
		.changes((u, p) => [
			u.insert(Owner, p.owners),
			u.insert(Blocker, p.blockers),
			u.insert(Approval, p.approvals)
		]),
	[],
	[],
	() => []
)

const approveBody = g
	.transition(${root})
	.params({ docId: Id, actor: Id })
	.changes((u, p) => [
		u.insert(Approval, (r) => r.project({ docId: p.docId, actor: p.actor })),
		u.readBack("recorded", (q) =>
			q.rule((r) => {
				const { a } = r.vars({ a: Approval })
				return r
					.atom(Approval, { docId: a.docId, actor: a.actor })
					.select(g.eq(a.docId, p.docId))
					.select(g.eq(a.actor, p.actor))
					.project({ docId: a.docId, actor: a.actor })
			})
		)
	])

const makeProgram = (name: string, status: 403 | 404 | 409 | 412 | 422) =>
	g.updateProgram(name, ${root}, g.call, approveBody, [], [], (q) => [
		g.refuseUnless(
			"missingOwner",
			status,
			q.rule((r, p) => r.atom(Owner, { docId: p.docId, actor: p.actor }).project({ docId: p.docId }))
		),
		g.refuseWhen(
			"blocked",
			409,
			q.rule((r, p) => r.atom(Blocker, { docId: p.docId }).project({ docId: p.docId }))
		),
		g.unchangedWhen(
			"alreadyApproved",
			q.rule((r, p) => r.atom(Approval, { docId: p.docId, actor: p.actor }).project({ docId: p.docId }))
		)
	])

export const approve403 = makeProgram("approve403", 403)
export const approve404 = makeProgram("approve404", 404)
export const approve409 = makeProgram("approve409", 409)
export const approve412 = makeProgram("approve412", 412)
export const approve422 = makeProgram("approve422", 422)

export const approveUnchangedUnless = g.updateProgram(
	"approveUnchangedUnless",
	${root},
	g.call,
	approveBody,
	[],
	[],
	(q) => [
		g.unchangedUnless(
			"noOwnerUnchanged",
			q.rule((r, p) => r.atom(Owner, { docId: p.docId, actor: p.actor }).project({ docId: p.docId }))
		)
	]
)

const policies = [
	g.policy(Owner, g.allTuples),
	g.policy(Blocker, g.allTuples),
	g.policy(Approval, g.allTuples)
] as const

export const worker = g.principal("worker", ${root}, [], [Owner, Blocker, Approval], [], [], [], policies, [], [])

export const Notify = den.flow("Notify", ${root}, {
	writer: worker,
	tasks: [NotifyTask],
	groups: [],
	roots: [NotifyRoot],
	edges: [],
	resources: [],
	pauseHandles: []
})

export const member = g.principal(
	"member",
	${root},
	[],
	[Owner, Blocker, Approval],
	[seedState, approve403, approve404, approve409, approve412, approve422, approveUnchangedUnless],
	[],
	[],
	policies,
	[],
	[]
)

export const app = g.loginRole("app", ${root}, [member, worker], 4, 5_000)

export const api = g.http("api", ${root}, app, member, [
	g.route(g.PUT, approve403, (p) => ["docs", p.docId, "s403"]),
	g.route(g.PUT, approve404, (p) => ["docs", p.docId, "s404"]),
	g.route(g.PUT, approve409, (p) => ["docs", p.docId, "s409"]),
	g.route(g.PUT, approve412, (p) => ["docs", p.docId, "s412"]),
	g.route(g.PUT, approve422, (p) => ["docs", p.docId, "s422"]),
	g.route(g.PUT, approveUnchangedUnless, (p) => ["docs", p.docId, "unchanged-unless"])
])
`

interface PreStateCase {
	readonly status: RefStatus
	readonly hasOwner: boolean
	readonly hasBlocker: boolean
	readonly hasApproval: boolean
}

interface OraclePrediction {
	readonly committed: boolean
	readonly tag: string
	readonly httpStatus: number
	readonly refusalTag: "none" | "OutcomeRefusal"
	readonly rowsAdded: number
	readonly wakes: number
	readonly onCommit: number
}

const oracleFor = (c: PreStateCase): OraclePrediction => {
	if (!c.hasOwner) {
		return {
			committed: false,
			tag: "missingOwner",
			httpStatus: c.status,
			refusalTag: "OutcomeRefusal",
			rowsAdded: 0,
			wakes: 0,
			onCommit: 0
		}
	}
	if (c.hasBlocker) {
		return {
			committed: false,
			tag: "blocked",
			httpStatus: 409,
			refusalTag: "OutcomeRefusal",
			rowsAdded: 0,
			wakes: 0,
			onCommit: 0
		}
	}
	if (c.hasApproval) {
		return {
			committed: false,
			tag: "alreadyApproved",
			httpStatus: 200,
			refusalTag: "none",
			rowsAdded: 0,
			wakes: 0,
			onCommit: 0
		}
	}
	return {
		committed: true,
		tag: "committed",
		httpStatus: 200,
		refusalTag: "none",
		rowsAdded: 1,
		wakes: 1,
		onCommit: 1
	}
}

const agentProgram = (checkoutRoot: string, c: PreStateCase) =>
	Arr.join(
		[
			`import { Duration, Effect, Layer } from "effect"`,
			`import * as M from "./arms.schema.g.js"`,
			`import { createClient, noHeaders } from "./clients/${root}/app.client.g.ts"`,
			`import { commitSinkOf } from "${checkoutRoot}/packages/edge/src/commit.ts"`,
			`import { answersOf, webResponse } from "${checkoutRoot}/packages/edge/src/host.ts"`,
			`import { kept } from "${checkoutRoot}/packages/edge/src/kept.ts"`,
			`import { principalPayload } from "${checkoutRoot}/packages/edge/src/oauth/attest.ts"`,
			`import * as R from "${checkoutRoot}/packages/run/src/index.ts"`,
			`import { jsonObject, writeJson } from "${checkoutRoot}/packages/text/src/json.ts"`,
			`const reach = { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }`,
			`const endpoints = M.appEndpoints`,
			`let wakeRings = 0`,
			`const bgTasks = []`,
			`const wakeLayer = Layer.succeed(R.DenQueue, { ring: () => Effect.sync(() => { wakeRings += 1 }) })`,
			`const pools = kept(Layer.merge(R.NodeDb.layer({ login: endpoints.login, reach, credential: { tag: "Peer" }, host: { tag: "Freezable", waitUntil: (task) => { bgTasks.push(task) } }, deploymentId: "prestate" }), wakeLayer))`,
			`const who = R.principal(endpoints.login.roles.member, {})`,
			`const docA = "doc-direct"`,
			`const docB = "doc-http"`,
			`const docC = "doc-client"`,
			`const actor = "bob"`,
			`const owners = ${JSON.stringify(c.hasOwner)} ? [{ docId: docA, actor }, { docId: docB, actor }, { docId: docC, actor }] : []`,
			`const blockers = ${JSON.stringify(c.hasBlocker)} ? [{ docId: docA }, { docId: docB }, { docId: docC }] : []`,
			`const approvals = ${JSON.stringify(c.hasApproval)} ? [{ docId: docA, actor }, { docId: docB, actor }, { docId: docC, actor }] : []`,
			`await Effect.runPromise(pools.provide(R.write(M.seedState, { owners, blockers, approvals }, who).pipe(R.Deadline.within(Duration.millis(5000)))))`,
			`await Promise.all(bgTasks.splice(0))`,
			`const progByStatus = { 403: M.approve403, 404: M.approve404, 409: M.approve409, 412: M.approve412, 422: M.approve422 }`,
			`const prog = progByStatus[${String(c.status)}]`,
			`const measured = await Effect.runPromise(pools.provide(R.measureWrite(prog, { docId: docA, actor }, who).pipe(R.Deadline.within(Duration.millis(5000)))))`,
			`await Promise.all(bgTasks.splice(0))`,
			`wakeRings = 0`,
			`const direct = await Effect.runPromise(pools.provide(R.write(prog, { docId: docA, actor }, who).pipe(R.Deadline.within(Duration.millis(5000)))))`,
			`await Promise.all(bgTasks.splice(0))`,
			`const directWakes = wakeRings`,
			`const answers = answersOf([endpoints], {}, { authorizationServer: "https://clerk.prestate.example", endpoints: {} })`,
			`let commitEvents = 0`,
			`const pending = []`,
			`const ctx = { waitUntil: (p) => { pending.push(p) } }`,
			`const hook = { tag: "Notify", run: () => Effect.sync(() => { commitEvents += 1 }) }`,
			`const serving = { sessions: { endpoint: (_r, decode) => Effect.succeed(decode(principalPayload(jsonObject([]), []))), mcp: () => Effect.succeed(principalPayload(jsonObject([]), [])) }, authorizedParties: [], provide: (self, sla) => pools.provide(self.pipe(Effect.provideService(R.SqlToolDb, { sessions: new Map() }), R.Deadline.within(Duration.millis(sla)))), onCommit: commitSinkOf(hook, {}, ctx) }`,
			`wakeRings = 0`,
			`const req = new Request("https://edge.example/docs/" + docB + "/s${String(c.status)}", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ actor }) })`,
			`const httpAns = await Effect.runPromise(answers(req, serving))`,
			`await Promise.all(pending)`,
			`await Promise.all(bgTasks.splice(0))`,
			`const httpWakes = wakeRings`,
			`const client = createClient({ baseUrl: "https://edge.example", headers: () => ({}), fetch: async (url, init) => webResponse(await Effect.runPromise(answers(new Request(url, init), serving))) })`,
			`const clientMethod = client["approve${String(c.status)}"]`,
			`const clientRes = await clientMethod({ docId: docC, actor }, noHeaders)`,
			`await Promise.all(pending)`,
			`await Promise.all(bgTasks.splice(0))`,
			`await pools.dispose()`,
			`console.log(JSON.stringify({ measured: measured.output, direct, directWakes, httpStatus: httpAns.status, httpBody: httpAns.body.kind === "json" ? JSON.parse(writeJson(httpAns.body.json)) : null, httpWakes, commitEvents, clientRes }))`
		],
		"\n"
	)

const at = (value: Json, ...keys: ReadonlyArray<string>): Option.Option<Json> =>
	Arr.reduce(keys, Option.some(value), (acc, key) =>
		Option.flatMap(acc, (v) =>
			isObject(v) ? Option.fromNullishOr(v.members.get(key)) : Option.none()
		)
	)

const runCase = (checkoutRoot: string, member: PgMember, database: string, c: PreStateCase) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-prestate-arms-" })
			yield* fs.writeFileString(`${dir}/arms.schema.ts`, schemaSource)
			yield* fs.writeFileString(
				`${dir}/grizzle.config.ts`,
				`import type * as gConfig from "@bjornpagen/grizzle"\nexport default { modules: ["arms.schema.ts"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] } satisfies gConfig.Config\n`
			)
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)

			const answered = yield* node(
				dir,
				agentProgram(checkoutRoot, c),
				[],
				member,
				database,
				asSuperuser
			)
			assert.equal(answered.status, 0, `agent: ${Arr.join(answered.lines, "; ")}`)
			const raw = Arr.last(answered.lines).pipe(Option.getOrElse(() => ""))
			const parsed = readJson(raw)
			if (parsed.tag !== "Read") {
				assert.fail(`unreadable agent json: ${raw}`)
			}
			const pred = oracleFor(c)
			assert.deepEqual(
				at(parsed.value, "measured", "tag"),
				Option.some(pred.tag),
				"R.measureWrite tag matches truth-table oracle"
			)
			assert.deepEqual(
				at(parsed.value, "direct", "tag"),
				Option.some(pred.tag),
				"R.write tag matches truth-table oracle"
			)
			assert.deepEqual(
				at(parsed.value, "directWakes"),
				Option.some(jsonNumber(String(pred.wakes))),
				"R.write Den wakes match oracle"
			)
			assert.deepEqual(
				at(parsed.value, "httpStatus"),
				Option.some(jsonNumber(String(pred.httpStatus))),
				"HTTP status matches oracle"
			)
			assert.deepEqual(
				at(parsed.value, "httpWakes"),
				Option.some(jsonNumber(String(pred.wakes))),
				"HTTP Den wakes match oracle"
			)
			assert.deepEqual(
				at(parsed.value, "commitEvents"),
				Option.some(jsonNumber(String(pred.onCommit * 2))),
				"onCommit count matches oracle across raw HTTP and generated client calls"
			)
			if (pred.refusalTag === "OutcomeRefusal") {
				assert.deepEqual(
					at(parsed.value, "httpBody", "_tag"),
					Option.some("OutcomeRefusal"),
					"4xx refused arm answers _tag OutcomeRefusal"
				)
				assert.deepEqual(
					at(parsed.value, "httpBody", "code"),
					Option.some(pred.tag),
					"4xx refused arm answers exact arm code"
				)
				assert.deepEqual(
					at(parsed.value, "clientRes", "tag"),
					Option.some("Refused"),
					"generated client decodes 4xx arm as Refused"
				)
				assert.deepEqual(
					at(parsed.value, "clientRes", "status"),
					Option.some(jsonNumber(String(pred.httpStatus))),
					"generated client preserves exact 4xx status"
				)
				assert.deepEqual(
					at(parsed.value, "clientRes", "error", "tag"),
					Option.some("OutcomeRefusal"),
					"generated client decodes OutcomeRefusal envelope from live edge"
				)
				assert.deepEqual(
					at(parsed.value, "clientRes", "error", "code"),
					Option.some(pred.tag),
					"generated client decodes exact OutcomeRefusal code from live edge"
				)
			} else {
				assert.deepEqual(
					at(parsed.value, "httpBody", "tag"),
					Option.some(pred.tag),
					"200 arm answers exact tag"
				)
				assert.deepEqual(
					at(parsed.value, "clientRes", "tag"),
					Option.some("Ok"),
					"generated client decodes 200 arm as Ok"
				)
				assert.deepEqual(
					at(parsed.value, "clientRes", "data", "tag"),
					Option.some(pred.tag),
					"generated client decodes exact 200 tag from live edge"
				)
			}
			const expectedTotalRows = (c.hasApproval ? 3 : 0) + pred.rowsAdded * 3
			const actualRows = yield* rows(member, database, `SELECT count(*) FROM "${root}"."Approval"`)
			assert.deepEqual(actualRows, [String(expectedTotalRows)], "Approval row count matches oracle")
		})
	)

/** Pre-state `unchangedUnless` arm answers 200 with 0 writes/wakes/onCommit when absent, and commits when present. */
export const unchangedUnlessArmFollowsTruthTableOnPg19 = property.exhaust(
	finite((source) => source.draw(boolean)),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			(hasOwner) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						yield* dropRoles(clone.member, clone.name, root)
						yield* Effect.scoped(
							Effect.gen(function* () {
								const fs = yield* FileSystem.FileSystem
								const dir = yield* fs.makeTempDirectoryScoped({
									prefix: "grizzle-unchanged-unless-"
								})
								yield* fs.writeFileString(`${dir}/arms.schema.ts`, schemaSource)
								yield* fs.writeFileString(
									`${dir}/grizzle.config.ts`,
									`import type * as gConfig from "@bjornpagen/grizzle"\nexport default { modules: ["arms.schema.ts"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] } satisfies gConfig.Config\n`
								)
								yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
								const run = (argv: ReadonlyArray<string>) =>
									grizzle(checkoutRoot, dir, argv, clone.member, clone.name, asSuperuser)
								const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
								assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
								const generated = yield* run(["generate", "grizzle.config.ts"])
								assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
								const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
								assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)

								const script = Arr.join(
									[
										`import { Duration, Effect, Layer } from "effect"`,
										`import * as M from "./arms.schema.g.js"`,
										`import { createClient, noHeaders } from "./clients/${root}/app.client.g.ts"`,
										`import { commitSinkOf } from "${checkoutRoot}/packages/edge/src/commit.ts"`,
										`import { answersOf, webResponse } from "${checkoutRoot}/packages/edge/src/host.ts"`,
										`import { kept } from "${checkoutRoot}/packages/edge/src/kept.ts"`,
										`import { principalPayload } from "${checkoutRoot}/packages/edge/src/oauth/attest.ts"`,
										`import * as R from "${checkoutRoot}/packages/run/src/index.ts"`,
										`import { jsonObject, writeJson } from "${checkoutRoot}/packages/text/src/json.ts"`,
										`const reach = { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }`,
										`const endpoints = M.appEndpoints`,
										`let wakeRings = 0`,
										`const bgTasks = []`,
										`const wakeLayer = Layer.succeed(R.DenQueue, { ring: () => Effect.sync(() => { wakeRings += 1 }) })`,
										`const pools = kept(Layer.merge(R.NodeDb.layer({ login: endpoints.login, reach, credential: { tag: "Peer" }, host: { tag: "Freezable", waitUntil: (task) => { bgTasks.push(task) } }, deploymentId: "uu" }), wakeLayer))`,
										`const who = R.principal(endpoints.login.roles.member, {})`,
										`const owners = ${JSON.stringify(hasOwner)} ? [{ docId: "docU", actor: "bob" }, { docId: "docUC", actor: "bob" }] : []`,
										`await Effect.runPromise(pools.provide(R.write(M.seedState, { owners, blockers: [], approvals: [] }, who).pipe(R.Deadline.within(Duration.millis(5000)))))`,
										`await Promise.all(bgTasks.splice(0))`,
										`const answers = answersOf([endpoints], {}, { authorizationServer: "https://clerk.uu.example", endpoints: {} })`,
										`let commitEvents = 0`,
										`const pending = []`,
										`const ctx = { waitUntil: (p) => { pending.push(p) } }`,
										`const hook = { tag: "Notify", run: () => Effect.sync(() => { commitEvents += 1 }) }`,
										`const serving = { sessions: { endpoint: (_r, decode) => Effect.succeed(decode(principalPayload(jsonObject([]), []))), mcp: () => Effect.succeed(principalPayload(jsonObject([]), [])) }, authorizedParties: [], provide: (self, sla) => pools.provide(self.pipe(Effect.provideService(R.SqlToolDb, { sessions: new Map() }), R.Deadline.within(Duration.millis(sla)))), onCommit: commitSinkOf(hook, {}, ctx) }`,
										`wakeRings = 0`,
										`const req = new Request("https://edge.example/docs/docU/unchanged-unless", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ actor: "bob" }) })`,
										`const httpAns = await Effect.runPromise(answers(req, serving))`,
										`await Promise.all(pending)`,
										`await Promise.all(bgTasks.splice(0))`,
										`const httpWakes = wakeRings`,
										`const client = createClient({ baseUrl: "https://edge.example", headers: () => ({}), fetch: async (url, init) => webResponse(await Effect.runPromise(answers(new Request(url, init), serving))) })`,
										`const clientRes = await client.approveUnchangedUnless({ docId: "docUC", actor: "bob" }, noHeaders)`,
										`await Promise.all(pending)`,
										`await Promise.all(bgTasks.splice(0))`,
										`await pools.dispose()`,
										`console.log(JSON.stringify({ httpStatus: httpAns.status, httpBody: httpAns.body.kind === "json" ? JSON.parse(writeJson(httpAns.body.json)) : null, wakes: httpWakes, commitEvents, clientRes }))`
									],
									"\n"
								)
								const answered = yield* node(dir, script, [], clone.member, clone.name, asSuperuser)
								assert.equal(answered.status, 0, `agent: ${Arr.join(answered.lines, "; ")}`)
								const raw = Arr.last(answered.lines).pipe(Option.getOrElse(() => ""))
								const parsed = readJson(raw)
								if (parsed.tag !== "Read") {
									assert.fail(`unreadable agent json: ${raw}`)
								}
								assert.deepEqual(
									at(parsed.value, "httpStatus"),
									Option.some(jsonNumber("200")),
									"HTTP 200"
								)
								assert.deepEqual(
									at(parsed.value, "httpBody", "tag"),
									Option.some(hasOwner ? "committed" : "noOwnerUnchanged"),
									"tag matches unchangedUnless oracle"
								)
								assert.deepEqual(
									at(parsed.value, "clientRes", "tag"),
									Option.some("Ok"),
									"generated client decodes unchangedUnless as Ok"
								)
								assert.deepEqual(
									at(parsed.value, "clientRes", "data", "tag"),
									Option.some(hasOwner ? "committed" : "noOwnerUnchanged"),
									"generated client decodes exact tag from live edge"
								)
								assert.deepEqual(
									at(parsed.value, "wakes"),
									Option.some(jsonNumber(hasOwner ? "1" : "0")),
									"wakes match oracle"
								)
								assert.deepEqual(
									at(parsed.value, "commitEvents"),
									Option.some(jsonNumber(hasOwner ? "2" : "0")),
									"onCommit matches oracle across raw HTTP and generated client calls"
								)
								const actualRows = yield* rows(
									clone.member,
									clone.name,
									`SELECT count(*) FROM "${root}"."Approval"`
								)
								assert.deepEqual(actualRows, [hasOwner ? "2" : "0"], "Approval rows match oracle")
							})
						).pipe(Effect.ensuring(dropRoles(clone.member, clone.name, root)))
					})
				),
		oracle: {
			kind: "specification",
			name: "unchangedUnless fires HTTP 200 with 0 rows/wakes/onCommit when owner absent, commits when present"
		},
		box: "2 owner states (absent, present) for unchangedUnless",
		kept: [],
		kills: [
			{
				file: "packages/edge/src/commit.ts",
				original: '\treturn isObject(output) && output.members.get("tag") === "committed"',
				replacement: "\treturn isObject(output)",
				why: "Treating every 200 object output as committed fires onCommit on the rolled-back 200 unchangedUnless arm."
			}
		]
	}
)

/** Pre-state refused and unchanged arms follow the bitmask truth table across all 4xx statuses on PG 19. */
export const preStateArmsFollowBitmaskTruthTableOnPg19 = property.exhaust(
	finite((source): PreStateCase => ({
		status: source.draw(element(statuses)),
		hasOwner: source.draw(boolean),
		hasBlocker: source.draw(boolean),
		hasApproval: source.draw(boolean)
	})),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			(c) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						yield* dropRoles(clone.member, clone.name, root)
						yield* runCase(checkoutRoot, clone.member, clone.name, c).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, root))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "Independent bitmask truth table over (hasOwner, hasBlocker, hasApproval) for first-firing refused/unchanged arm, row count, Den wakes, and onCommit"
		},
		box: "5 refusal statuses x 2^3 pre-state presence bitmasks (40 cases)",
		kept: [],
		kills: [
			{
				file: "packages/run/src/run.ts",
				original:
					"\t\t\te.sqlstate === SqlStateCode.OutcomeArmRefused\n\t\t\t\t? failure.code.tag === SqlStateCode.OutcomeArmRefused && e.arm === target.constraint",
				replacement: "\t\t\te.sqlstate === SqlStateCode.OutcomeArmRefused\n\t\t\t\t? false",
				why: "Ignoring GZ006 in expectedOf leaves lowered pre-state arms unclaimed instead of answering { tag }."
			},
			{
				file: "packages/run/src/measure.ts",
				original:
					"\t\t\t\t\t\tconst met = expectedOf(program.expected, ran.failure)\n\t\t\t\t\t\tif (Option.isSome(met)) {\n\t\t\t\t\t\t\treturn { output: met.value, tables: [] }\n\t\t\t\t\t\t}",
				replacement: "\t\t\t\t\t\tvoid expectedOf(program.expected, ran.failure)",
				why: "Bypassing expectedOf in measureWrite fails on lowered GZ006 pre-state arms instead of agreeing with R.write."
			},
			{
				file: "packages/edge/src/authorize.ts",
				original:
					"\tarm.sqlstate === R.SqlStateCode.OutcomeArmRefused\n\t\t? new OutcomeRefusal({ status, code: arm.arm })",
				replacement:
					'\tarm.sqlstate === R.SqlStateCode.OutcomeArmRefused\n\t\t? new ExpectedRefusal({ status, code: arm.arm, constraint: "" })',
				why: "Returning ExpectedRefusal instead of OutcomeRefusal breaks the R1 refusal body and the generated client decoder."
			}
		]
	}
)
