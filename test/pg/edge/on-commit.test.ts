/**
 * End-to-end live PostgreSQL 19 verification of the post-commit `onCommit` hook over a freshly compiled, generated
 * and migrated schema served via both HTTP (`handlerOf`) and direct dispatch (`answersOf`):
 * - Committed `POST` write (with `u.readBack` fresh state) fires `onCommit.run` via `ctx.waitUntil` with exact
 *   `login`, `role`, `program`, `method`, `path`, `input`, `output` (including `u.readBack`), and `principal`.
 * - Rolled-back `POST` writes (expected `200`, expected `409`/`412` refusal, unexpected `Refused`, `401`, `403`, `400`)
 *   and `GET` reads fire **0** `onCommit` callbacks.
 * - A failing `onCommit` callback is isolated inside `ctx.waitUntil` without breaking the committed HTTP 200 response.
 *
 * Oracle: PostgreSQL 19 committed state, generated `<login>Endpoints`, and `CommitHook` / `commitSinkOf` semantics.
 */

import { isArray, isObject, type Json, jsonNumber, readJson } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option } from "effect"
import { asSuperuser, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the onCommit PG19 end-to-end test (test/pg/edge)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "on-commit-pg",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "OnCommitPg"

const schemaSource = `import * as g from "@bjornpagen/grizzle/schema"

const Session = g.claims("Session", { sub: g.str.bytes(64) }, g.fromToken)

const Doc = g.relation("Doc", { id: g.str.bytes(64), rev: g.int4 }, (d) => [d.id])
const Draft = g.relation(
	"Draft",
	{ id: g.str.bytes(64), doc: g.str.bytes(64), code: g.str.bytes(64), expectedRev: g.int4 },
	(d) => [d.id]
)

const codeOnce = g.key("codeOnce", g.disclosed, g.on(Draft, (d) => [d.code]))
const draftHasDoc = g.inclusion(
	"draftHasDoc",
	g.disclosed,
	g.on(Draft, (d) => [d.doc]),
	g.on(Doc, (d) => [d.id])
)
const staleRev = g.denialConstraint("staleRev", g.disclosed, (r) => {
	const { d, doc } = r.vars({ d: Draft, doc: Doc })
	return r
		.atom(Draft, { id: d.id, doc: d.doc, expectedRev: d.expectedRev })
		.atom(Doc, { id: d.doc, rev: doc.rev })
		.select(g.ne(d.expectedRev, doc.rev))
		.project({ id: d.id })
})

export const ${root} = g.schema("${root}", [Doc, Draft], [Session, codeOnce, draftHasDoc, staleRev])

export const getDoc = g
	.query("getDoc", ${root})
	.params({ id: g.str.bytes(64) })
	.rule((r, p) => {
		const { d } = r.vars({ d: Doc })
		return r.atom(Doc, { id: d.id, rev: d.rev }).select(g.eq(d.id, p.id)).project({ id: d.id, rev: d.rev })
	})

export const createDoc = g.updateProgram(
	"createDoc",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ id: g.str.bytes(64), rev: g.int4 })
		.changes((u, p) => [
			u.insert(Doc, (r) => r.project({ id: p.id, rev: p.rev })),
			u.readBack("created", (q) =>
				q.rule((r) => {
					const { d } = r.vars({ d: Doc })
					return r
						.atom(Doc, { id: d.id, rev: d.rev })
						.select(g.eq(d.id, p.id))
						.project({ id: d.id, rev: d.rev })
				})
			)
		]),
	[],
	[],
	() => []
)

export const saveDraft = g.updateProgram(
	"saveDraft",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ id: g.str.bytes(64), doc: g.str.bytes(64), code: g.str.bytes(64), expectedRev: g.int4 })
		.changes((u, p) => [
			u.insert(Draft, (r) =>
				r.project({ id: p.id, doc: p.doc, code: p.code, expectedRev: p.expectedRev })
			),
			u.readBack("saved", (q) =>
				q.rule((r) => {
					const { d } = r.vars({ d: Draft })
					return r
						.atom(Draft, { id: d.id, doc: d.doc, code: d.code })
						.select(g.eq(d.id, p.id))
						.project({ id: d.id, doc: d.doc, code: d.code })
				})
			)
		]),
	[
		g.expectedRefusal(codeOnce, "duplicateCode", 409),
		g.expectedRefusal(staleRev, "staleRevision", 412)
	],
	[],
	() => []
)

export const writer = g.principal(
	"writer",
	${root},
	[Session],
	[getDoc],
	[createDoc, saveDraft],
	[],
	[],
	[g.policy(Doc, g.allTuples), g.policy(Draft, g.allTuples)],
	[],
	[]
)

export const app = g.loginRole("app", ${root}, [writer], 4, 5_000)

export const api = g.http("api", ${root}, app, writer, [
	g.route(g.GET, getDoc, (p) => ["docs", p.id]),
	g.route(g.POST, createDoc, () => ["docs"]),
	g.route(g.POST, saveDraft, (p) => ["docs", p.doc, "drafts"])
])
`

const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	yield* fs.writeFileString(`${dir}/hook.schema.ts`, schemaSource)
	yield* fs.writeFileString(
		`${dir}/grizzle.config.ts`,
		Arr.join(
			[
				`import type * as gConfig from "@bjornpagen/grizzle"`,
				`export default { modules: ["hook.schema.ts"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] } satisfies gConfig.Config`
			],
			"\n"
		)
	)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

const agentProgram = (checkoutRoot: string) =>
	Arr.join(
		[
			`import { Duration, Effect, Logger } from "effect"`,
			`import * as M from "./hook.schema.g.js"`,
			`import { commitSinkOf } from "${checkoutRoot}/packages/edge/src/commit.ts"`,
			`import { RequestRefused } from "${checkoutRoot}/packages/edge/src/errors.ts"`,
			`import { answersOf, respondingWith } from "${checkoutRoot}/packages/edge/src/host.ts"`,
			`import { kept } from "${checkoutRoot}/packages/edge/src/kept.ts"`,
			`import { principalPayload } from "${checkoutRoot}/packages/edge/src/oauth/attest.ts"`,
			`import * as R from "${checkoutRoot}/packages/run/src/index.ts"`,
			`import { jsonObject, writeJson } from "${checkoutRoot}/packages/text/src/json.ts"`,
			`const reach = { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }`,
			`const endpoints = M.appEndpoints`,
			`const pools = kept(R.NodeDb.layer({ login: endpoints.login, reach, credential: { tag: "Peer" }, host: { tag: "LongLived" }, deploymentId: "on-commit-pg" }))`,
			`const emptyResources = { authorizationServer: "https://clerk.on-commit-pg.example", endpoints: {} }`,
			`const answers = answersOf([endpoints], {}, emptyResources)`,
			`const handler = respondingWith(answers)`,
			`const events = []`,
			`const pending = []`,
			`const ctx = { waitUntil: (p) => { pending.push(p) } }`,
			`const env = { tag: "pg-env" }`,
			`const makeServing = (mode, hook) => ({`,
			`  sessions: {`,
			`    endpoint: (_req, decode) =>`,
			`      mode === "unauth"`,
			`        ? Effect.fail(new RequestRefused({ kind: "noToken", detail: "no token" }))`,
			`        : Effect.succeed(decode(principalPayload(jsonObject(mode === "forbid" ? [["other", "x"]] : [["sub", "user_42"]]), []))),`,
			`    mcp: () => Effect.succeed(principalPayload(jsonObject([["sub", "user_42"]]), []))`,
			`  },`,
			`  authorizedParties: [],`,
			`  provide: (self, slaMillis) => pools.provide(self.pipe(Effect.provideService(R.SqlToolDb, { sessions: new Map() }), R.Deadline.within(Duration.millis(slaMillis)))),`,
			`  onCommit: commitSinkOf(hook, env, ctx)`,
			`})`,
			`const recordingHook = { tag: "Notify", run: (event) => Effect.sync(() => { events.push({ login: event.login, role: event.role, program: event.program, method: event.method, path: event.path, input: JSON.parse(writeJson(event.input)), output: JSON.parse(writeJson(event.output)), principal: JSON.parse(writeJson(event.principal)) }) }) }`,
			`const failingHook = { tag: "Notify", run: () => Effect.die(new Error("hook exploded")).pipe(Effect.provide(Logger.layer([]))) }`,
			`const runFetch = async (method, path, body, mode = "ok", hook = recordingHook) => {`,
			`  const req = new Request("https://edge-pg.example" + path, { method, headers: body === null ? {} : { "content-type": "application/json" }, body: body === null ? null : JSON.stringify(body) })`,
			`  const res = await handler(req, makeServing(mode, hook))`,
			`  return { status: res.status, body: await res.json() }`,
			`}`,
			`const runDirect = async (method, path, body, mode = "ok", hook = recordingHook) => {`,
			`  const req = new Request("https://edge-pg.example" + path, { method, headers: body === null ? {} : { "content-type": "application/json" }, body: body === null ? null : JSON.stringify(body) })`,
			`  const ans = await Effect.runPromise(answers(req, makeServing(mode, hook)))`,
			`  return { status: ans.status, body: ans.body.kind === "json" ? JSON.parse(writeJson(ans.body.json)) : null }`,
			`}`,
			`const docCreated = await runFetch("POST", "/docs", { id: "doc1", rev: 7 })`,
			`const getRead = await runFetch("GET", "/docs/doc1", null)`,
			`const draftCommittedDirect = await runDirect("POST", "/docs/doc1/drafts", { id: "dr1", code: "c1", expectedRev: 7 })`,
			`const dupCode409 = await runFetch("POST", "/docs/doc1/drafts", { id: "dr2", code: "c1", expectedRev: 7 })`,
			`const stale412 = await runDirect("POST", "/docs/doc1/drafts", { id: "dr3", code: "c3", expectedRev: 6 })`,
			`const unexpectedFk409 = await runFetch("POST", "/docs/missing/drafts", { id: "dr4", code: "c4", expectedRev: 7 })`,
			`const unauth401 = await runFetch("POST", "/docs", { id: "doc2", rev: 1 }, "unauth")`,
			`const forbid403 = await runFetch("POST", "/docs", { id: "doc2", rev: 1 }, "forbid")`,
			`const badInput400 = await runFetch("POST", "/docs", { id: "doc2" })`,
			`const docWithFailingHook = await runFetch("POST", "/docs", { id: "doc3", rev: 9 }, "ok", failingHook)`,
			`await Promise.all(pending)`,
			`await pools.dispose()`,
			`console.log(JSON.stringify({ docCreated, getRead, draftCommittedDirect, dupCode409, stale412, unexpectedFk409, unauth401, forbid403, badInput400, docWithFailingHook, events, waitUntilCount: pending.length }))`
		],
		"\n"
	)

const jsonOf = (text: string, what: string): Json => {
	const read = readJson(text)
	return read.tag === "Read" ? read.value : assert.fail(`${what} is no JSON: ${text}`)
}

const at = (value: Json, ...path: ReadonlyArray<string | number>): Json =>
	Arr.reduce(path, value, (v, key) =>
		typeof key === "number"
			? isArray(v)
				? (v.items[key] ?? false)
				: false
			: isObject(v)
				? (v.members.get(key) ?? false)
				: false
	)

const sequence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-on-commit-pg-" })
			yield* projectAt(checkoutRoot, dir)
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
				agentProgram(checkoutRoot),
				[],
				member,
				database,
				asSuperuser
			)
			assert.equal(answered.status, 0, `agent: ${Arr.join(answered.lines, "; ")}`)
			const answer = jsonOf(
				Arr.last(answered.lines).pipe(Option.getOrElse(() => "")),
				"agent answer"
			)

			assert.deepEqual(at(answer, "docCreated", "status"), jsonNumber("200"), "docCreated 200")
			assert.deepEqual(at(answer, "getRead", "status"), jsonNumber("200"), "getRead 200")
			assert.deepEqual(
				at(answer, "draftCommittedDirect", "status"),
				jsonNumber("200"),
				"draftCommittedDirect 200"
			)
			assert.deepEqual(at(answer, "dupCode409", "status"), jsonNumber("409"), "dupCode 409")
			assert.deepEqual(at(answer, "stale412", "status"), jsonNumber("412"), "stale 412")
			assert.deepEqual(
				at(answer, "unexpectedFk409", "status"),
				jsonNumber("409"),
				"unexpected FK 409"
			)
			assert.deepEqual(at(answer, "unauth401", "status"), jsonNumber("401"), "unauth 401")
			assert.deepEqual(at(answer, "forbid403", "status"), jsonNumber("403"), "forbid 403")
			assert.deepEqual(at(answer, "badInput400", "status"), jsonNumber("400"), "badInput 400")
			assert.deepEqual(
				at(answer, "docWithFailingHook", "status"),
				jsonNumber("200"),
				"failing hook still returns 200"
			)

			assert.deepEqual(
				at(answer, "waitUntilCount"),
				jsonNumber("3"),
				"exactly 3 committed writes scheduled waitUntil (0 for GET, 409/412 expected, unexpected Refused, 401/403/400)"
			)

			const events = at(answer, "events")
			assert.ok(
				isArray(events) && events.items.length === 2,
				"2 recorded events from recordingHook"
			)

			assert.equal(at(answer, "events", 0, "login"), `l__${root}__app`, "event 0 login")
			assert.equal(at(answer, "events", 0, "role"), "writer", "event 0 role")
			assert.equal(at(answer, "events", 0, "program"), "createDoc", "event 0 program")
			assert.equal(at(answer, "events", 0, "method"), "POST", "event 0 method")
			assert.equal(at(answer, "events", 0, "path"), "/docs", "event 0 path")
			assert.equal(at(answer, "events", 0, "input", "id"), "doc1", "event 0 input.id")
			assert.equal(
				at(answer, "events", 0, "output", "created", 0, "id"),
				"doc1",
				"event 0 output includes u.readBack"
			)
			assert.equal(
				at(answer, "events", 0, "principal", "token", "sub"),
				"user_42",
				"event 0 principal"
			)

			assert.equal(at(answer, "events", 1, "program"), "saveDraft", "event 1 program (direct)")
			assert.equal(at(answer, "events", 1, "path"), "/docs/{doc}/drafts", "event 1 route path")
			assert.equal(at(answer, "events", 1, "input", "doc"), "doc1", "event 1 path param in input")
			assert.equal(at(answer, "events", 1, "input", "id"), "dr1", "event 1 body param in input")
			assert.equal(at(answer, "events", 1, "output", "tag"), "committed", "event 1 output tag")
			assert.equal(
				at(answer, "events", 1, "output", "row", "saved", 0, "code"),
				"c1",
				"event 1 output includes u.readBack fresh state"
			)

			const docCount = yield* rows(member, database, `SELECT count(*) FROM "${root}"."Doc"`)
			assert.deepEqual(docCount, ["2"], "doc1 and doc3 (with failing hook) both committed")
			const draftCount = yield* rows(member, database, `SELECT count(*) FROM "${root}"."Draft"`)
			assert.deepEqual(draftCount, ["1"], "only dr1 committed; every refusal rolled back")
		})
	)

export const onCommitHookFiresOnlyOnCommittedPg19WritesAcrossFetchAndDirect = property.exhaust(
	finite((source) => source.draw(element(["OnCommitPg end-to-end on PG19"]))),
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
			name: "PG19 live HTTP and direct dispatch fire onCommit via ctx.waitUntil exclusively for committed writes with exact metadata and isolated hook failures"
		},
		box: "live PG19 HTTP + direct endpoints exercising onCommit on committed writes, rolled-back refusals, GET reads, and failing hooks",
		kept: [],
		kills: []
	}
)
