/**
 * Failing-first property PC (L1a S0): committed outcome arms on live PostgreSQL 19.
 * Over a write program with one pre-state refused arm, two committed outcome arms (`completed` and total fallback
 * `recorded`), one read-back (`approvals`), and a Den flow awaiting `Approval`:
 * - when both committed arms hold, the first arm (`completed`) wins with its scalar fields and read-back `row`;
 * - when only the second arm holds, `recorded` wins with its fields and read-back `row`;
 * - both committed tags fire `onCommit` (carrying the winning arm tag) and ring Den wakes;
 * - when the pre-state refused arm fires, zero rows change, zero wakes ring, and zero `onCommit` callbacks fire;
 * - the compiled program and endpoint carry `commitTags: ["completed", "recorded"]`.
 *
 * Oracle: independent transition specification over `(hasBlocker, hasQuorum)`.
 */

import {
	isArray,
	isObject,
	type Json,
	jsonArray,
	jsonNumber,
	readJson
} from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { boolean, element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option } from "effect"
import * as Pg from "pg"
import * as R from "#run/index.ts"
import { asSuperuser, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the outcome-committed-arms PG19 test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "outcome-committed-arms",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "CommittedArmsPg"

const schemaSource = `import * as g from "@bjornpagen/grizzle/schema"
import * as den from "@bjornpagen/grizzle/schema/flow"

const Id = g.refinement("Id", g.str.bytes(64))
const DocGroup = g.lockGroup("DocGroup", { docId: Id }, g.anyFirstInsert, g.keyed, g.kept)

const Blocker = g.mutable(DocGroup, "Blocker", { docId: Id }, (b) => [b.docId])
const ReadyToPublish = g.mutable(DocGroup, "ReadyToPublish", { docId: Id, version: g.int4 }, (r) => [r.docId])
const Approval = g.relationUnder(DocGroup, "Approval", { docId: Id, actor: Id }, (a) => [a.docId, a.actor])

export const ${root} = g.schema("${root}", [Blocker, ReadyToPublish, Approval], [DocGroup])

const settled = {
	error: den.never,
	uses: [],
	retry: den.untilSettled,
	waits: den.untilSettled
} as const

const MirrorTask = den.task("MirrorTask", {
	input: den.payload({ docId: den.flat(Id), actor: den.flat(Id) }),
	output: den.nothing,
	reads: () => [],
	awaits: (input) => [den.keyed(Approval, { docId: input.docId, actor: input.actor })],
	founded: () => [],
	due: () => den.dueWhenSpawned,
	commit: den.commitsNothing,
	...settled
})

const MirrorRoot = den.root("MirrorRoot", {
	entry: den.commanded(den.given),
	input: den.payload({ docId: den.flat(Id), actor: den.flat(Id) }),
	start: (input) => [MirrorTask.of({ docId: input.docId, actor: input.actor })],
	finish: { reads: [MirrorTask], output: den.nothing, commit: den.commitsNothing, ...settled },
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
		.params({ blockers: g.tuplesOf(Blocker), ready: g.tuplesOf(ReadyToPublish) })
		.changes((u, p) => [u.insert(Blocker, p.blockers), u.insert(ReadyToPublish, p.ready)]),
	[],
	[],
	() => []
)

export const approve = g.updateProgram(
	"approve",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ docId: Id, actor: Id })
		.changes((u, p) => [
			u.insert(Approval, (r) => r.project({ docId: p.docId, actor: p.actor })),
			u.readBack("approvals", (q) =>
				q.rule((r) => {
					const { a } = r.vars({ a: Approval })
					return r
						.atom(Approval, { docId: a.docId, actor: a.actor })
						.select(g.eq(a.docId, p.docId))
						.project({ docId: a.docId, actor: a.actor })
				})
			)
		]),
	[],
	[],
	(q) => [
		g.refuseWhen(
			"blocked",
			409,
			q.rule((r, p) => r.atom(Blocker, { docId: p.docId }).project({ docId: p.docId }))
		),
		g.outcomeArm(
			"completed",
			q.rule((r, p) => {
				const { rd } = r.vars({ rd: ReadyToPublish })
				return r
					.atom(ReadyToPublish, { docId: p.docId, version: rd.version })
					.project({ version: rd.version })
			})
		),
		g.outcomeArm(
			"recorded",
			q.rule((r) => r.project({ pending: g.bool.of(true) }))
		)
	]
)

const policies = [
	g.policy(Blocker, g.allTuples),
	g.policy(ReadyToPublish, g.allTuples),
	g.policy(Approval, g.allTuples)
] as const

export const worker = g.principal("worker", ${root}, [], [Blocker, ReadyToPublish, Approval], [], [], [], policies, [], [])

export const Mirror = den.flow("Mirror", ${root}, {
	writer: worker,
	tasks: [MirrorTask],
	groups: [],
	roots: [MirrorRoot],
	edges: [],
	resources: [],
	pauseHandles: []
})

export const member = g.principal(
	"member",
	${root},
	[],
	[Blocker, ReadyToPublish, Approval],
	[seedState, approve],
	[],
	[],
	policies,
	[],
	[]
)

export const app = g.loginRole("app", ${root}, [member, worker], 4, 5_000)

export const api = g.http("api", ${root}, app, member, [
	g.route(g.PUT, approve, (p) => ["docs", p.docId, "approve"])
])
`

interface CommittedCase {
	readonly hasBlocker: boolean
	readonly hasQuorum: boolean
}

const agentProgram = (checkoutRoot: string, c: CommittedCase) =>
	Arr.join(
		[
			`import { Duration, Effect, Layer } from "effect"`,
			`import * as M from "./committed.schema.g.js"`,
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
			`const pools = kept(Layer.merge(R.NodeDb.layer({ login: endpoints.login, reach, credential: { tag: "Peer" }, host: { tag: "Freezable", waitUntil: (task) => { bgTasks.push(task) } }, deploymentId: "committed" }), wakeLayer))`,
			`const who = R.principal(endpoints.login.roles.member, {})`,
			`const blockers = ${JSON.stringify(c.hasBlocker)} ? [{ docId: "docA" }, { docId: "docB" }, { docId: "docC" }] : []`,
			`const ready = ${JSON.stringify(c.hasQuorum)} ? [{ docId: "docA", version: 7 }, { docId: "docB", version: 7 }, { docId: "docC", version: 7 }] : []`,
			`await Effect.runPromise(pools.provide(R.write(M.seedState, { blockers, ready }, who).pipe(R.Deadline.within(Duration.millis(5000)))))`,
			`await Promise.all(bgTasks.splice(0))`,
			`wakeRings = 0`,
			`const direct = await Effect.runPromise(pools.provide(R.write(M.approve, { docId: "docA", actor: "bob" }, who).pipe(R.Deadline.within(Duration.millis(5000)))))`,
			`await Promise.all(bgTasks.splice(0))`,
			`const directWakes = wakeRings`,
			`const answers = answersOf([endpoints], {}, { authorizationServer: "https://clerk.committed.example", endpoints: {} })`,
			`const commitEventTags = []`,
			`const pending = []`,
			`const ctx = { waitUntil: (p) => { pending.push(p) } }`,
			`const hook = { tag: "Notify", run: (ev) => Effect.sync(() => { const j = JSON.parse(writeJson(ev.output)); commitEventTags.push(j.tag) }) }`,
			`const serving = { sessions: { endpoint: (_r, decode) => Effect.succeed(decode(principalPayload(jsonObject([]), []))), mcp: () => Effect.succeed(principalPayload(jsonObject([]), [])) }, authorizedParties: [], provide: (self, sla) => pools.provide(self.pipe(Effect.provideService(R.SqlToolDb, { sessions: new Map() }), R.Deadline.within(Duration.millis(sla)))), onCommit: commitSinkOf(hook, {}, ctx) }`,
			`wakeRings = 0`,
			`const req = new Request("https://edge.example/docs/docB/approve", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ actor: "bob" }) })`,
			`const httpAns = await Effect.runPromise(answers(req, serving))`,
			`await Promise.all(pending)`,
			`await Promise.all(bgTasks.splice(0))`,
			`const httpWakes = wakeRings`,
			`const client = createClient({ baseUrl: "https://edge.example", headers: () => ({}), fetch: async (url, init) => webResponse(await Effect.runPromise(answers(new Request(url, init), serving))) })`,
			`const clientRes = await client.approve({ docId: "docC", actor: "bob" }, noHeaders)`,
			`await Promise.all(pending)`,
			`await Promise.all(bgTasks.splice(0))`,
			`await pools.dispose()`,
			`console.log(JSON.stringify({ commitTags: "commitTags" in M.approve ? M.approve.commitTags : null, direct, directWakes, httpStatus: httpAns.status, httpBody: httpAns.body.kind === "json" ? JSON.parse(writeJson(httpAns.body.json)) : null, httpWakes, commitEventTags, clientRes }))`
		],
		"\n"
	)

const at = (value: Json, ...keys: ReadonlyArray<string>): Option.Option<Json> =>
	Arr.reduce(keys, Option.some(value), (acc, key) =>
		Option.flatMap(acc, (v) =>
			isObject(v) ? Option.fromNullishOr(v.members.get(key)) : Option.none()
		)
	)

const runCase = (checkoutRoot: string, member: PgMember, database: string, c: CommittedCase) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-committed-arms-" })
			yield* fs.writeFileString(`${dir}/committed.schema.ts`, schemaSource)
			yield* fs.writeFileString(
				`${dir}/grizzle.config.ts`,
				`import type * as gConfig from "@bjornpagen/grizzle"\nexport default { modules: ["committed.schema.ts"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] } satisfies gConfig.Config\n`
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
			assert.deepEqual(
				at(parsed.value, "commitTags"),
				Option.some(jsonArray(["completed", "recorded"])),
				"compiled program states commitTags"
			)
			const actualRows = yield* rows(member, database, `SELECT count(*) FROM "${root}"."Approval"`)
			if (c.hasBlocker) {
				assert.deepEqual(
					at(parsed.value, "direct", "tag"),
					Option.some("blocked"),
					"refused arm tag"
				)
				assert.deepEqual(
					at(parsed.value, "httpStatus"),
					Option.some(jsonNumber("409")),
					"409 status"
				)
				assert.deepEqual(
					at(parsed.value, "httpBody", "_tag"),
					Option.some("OutcomeRefusal"),
					"409 body _tag is OutcomeRefusal"
				)
				assert.deepEqual(
					at(parsed.value, "httpBody", "code"),
					Option.some("blocked"),
					"409 body code is blocked"
				)
				assert.deepEqual(
					at(parsed.value, "clientRes", "tag"),
					Option.some("Refused"),
					"generated client decodes blocked arm as Refused"
				)
				assert.deepEqual(
					at(parsed.value, "clientRes", "status"),
					Option.some(jsonNumber("409")),
					"generated client preserves 409 status"
				)
				assert.deepEqual(
					at(parsed.value, "clientRes", "error", "tag"),
					Option.some("OutcomeRefusal"),
					"generated client decodes OutcomeRefusal from live edge"
				)
				assert.deepEqual(
					at(parsed.value, "clientRes", "error", "code"),
					Option.some("blocked"),
					"generated client decodes exact blocked code"
				)
				assert.deepEqual(
					at(parsed.value, "directWakes"),
					Option.some(jsonNumber("0")),
					"0 direct wakes"
				)
				assert.deepEqual(
					at(parsed.value, "httpWakes"),
					Option.some(jsonNumber("0")),
					"0 http wakes"
				)
				assert.deepEqual(
					at(parsed.value, "commitEventTags"),
					Option.some(jsonArray([])),
					"0 onCommit events when blocked"
				)
				assert.deepEqual(actualRows, ["0"], "0 approvals written when blocked")
				return
			}
			const expectedTag = c.hasQuorum ? "completed" : "recorded"
			assert.deepEqual(
				at(parsed.value, "direct", "tag"),
				Option.some(expectedTag),
				"first-hit committed arm tag"
			)
			const directReadBackArr = at(parsed.value, "direct", "row", "approvals")
			assert.ok(
				Option.isSome(directReadBackArr) &&
					isArray(directReadBackArr.value) &&
					directReadBackArr.value.items.length === 1,
				"R.write committed arm carries read-back approvals row"
			)
			assert.deepEqual(at(parsed.value, "httpStatus"), Option.some(jsonNumber("200")), "200 status")
			assert.deepEqual(
				at(parsed.value, "httpBody", "tag"),
				Option.some(expectedTag),
				"HTTP committed arm tag"
			)
			assert.deepEqual(
				at(parsed.value, "clientRes", "tag"),
				Option.some("Ok"),
				"generated client decodes committed arm as Ok"
			)
			assert.deepEqual(
				at(parsed.value, "clientRes", "data", "tag"),
				Option.some(expectedTag),
				"generated client decodes winning committed arm tag from live edge"
			)
			const readBackArr = at(parsed.value, "httpBody", "row", "approvals")
			assert.ok(
				Option.isSome(readBackArr) &&
					isArray(readBackArr.value) &&
					readBackArr.value.items.length === 1,
				"HTTP committed arm carries read-back approvals row"
			)
			const clientReadBackArr = at(parsed.value, "clientRes", "data", "row", "approvals")
			assert.ok(
				Option.isSome(clientReadBackArr) &&
					isArray(clientReadBackArr.value) &&
					clientReadBackArr.value.items.length === 1,
				"generated client committed arm carries read-back approvals row"
			)
			if (c.hasQuorum) {
				assert.deepEqual(
					at(parsed.value, "direct", "version"),
					Option.some(jsonNumber("7")),
					"R.write completed arm carries version field"
				)
				assert.deepEqual(
					at(parsed.value, "httpBody", "version"),
					Option.some(jsonNumber("7")),
					"completed arm carries version field"
				)
				assert.deepEqual(
					at(parsed.value, "clientRes", "data", "version"),
					Option.some(jsonNumber("7")),
					"generated client completed arm carries version field"
				)
			} else {
				assert.deepEqual(
					at(parsed.value, "direct", "pending"),
					Option.some(true),
					"R.write recorded arm carries pending field"
				)
				assert.deepEqual(
					at(parsed.value, "httpBody", "pending"),
					Option.some(true),
					"recorded arm carries pending field"
				)
				assert.deepEqual(
					at(parsed.value, "clientRes", "data", "pending"),
					Option.some(true),
					"generated client recorded arm carries pending field"
				)
			}
			assert.deepEqual(
				at(parsed.value, "directWakes"),
				Option.some(jsonNumber("1")),
				"direct wake rung"
			)
			assert.deepEqual(
				at(parsed.value, "httpWakes"),
				Option.some(jsonNumber("1")),
				"http wake rung"
			)
			assert.deepEqual(
				at(parsed.value, "commitEventTags"),
				Option.some(jsonArray([expectedTag, expectedTag])),
				"onCommit fires with winning committed arm tag on both raw HTTP and generated client calls"
			)
			assert.deepEqual(actualRows, ["3"], "3 approvals committed (direct + http + client)")
		})
	)

/** Committed outcome arms return first-hit fields + read-backs and fire wakes and onCommit for every commit tag. */
export const committedArmsAnswerFirstHitAndFireCommitObserversOnPg19 = property.exhaust(
	finite((source): CommittedCase => ({
		hasBlocker: source.draw(boolean),
		hasQuorum: source.draw(boolean)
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
			name: "Independent transition oracle over (hasBlocker, hasQuorum) for first-hit committed arm tag/fields, read-backs, Den wakes, and onCommit"
		},
		box: "2 blocker states x 2 quorum states (4 cases)",
		kept: [],
		kills: [
			{
				file: "packages/run/src/kit.ts",
				original: "\tconst items = wire.array(at(row, i))\n\tconst [only, ...rest] = items",
				replacement:
					"\tconst items: ReadonlyArray<string> = [at(row, i)]\n\tconst [only, ...rest] = items",
				why: "Skipping wire.array in kit.armCell passes raw PostgreSQL array text ({7} / {t}) to scalar wire readers instead of unpacking the 1-element arm column."
			},
			{
				file: "packages/edge/src/commit.ts",
				original: '\t\treturn typeof tag === "string" && Arr.contains(program.commitTags, tag)',
				replacement:
					'\t\treturn typeof tag === "string" && program.commitTags.length > 0 && tag === "committed"',
				why: "Checking literal committed instead of program.commitTags in writeCommitted causes onCommit to drop armed commit events."
			},
			{
				file: "packages/edge/src/authorize.ts",
				original:
					"\tarm.sqlstate === R.SqlStateCode.OutcomeArmRefused\n\t\t? new OutcomeRefusal({ status, code: arm.arm })",
				replacement:
					'\tarm.sqlstate === R.SqlStateCode.OutcomeArmRefused\n\t\t? new ExpectedRefusal({ status, code: arm.arm, constraint: "" })',
				why: "Returning ExpectedRefusal instead of OutcomeRefusal breaks the 409 OutcomeRefusal body and generated client decoding."
			}
		]
	}
)

type GoldenArmedPath = "blocked" | "completed" | "recorded"

const goldenArmedRoot = "Armed"
const goldenArmedFn = '"__grizzle__Armed".w__gcnrhtg7tt35ef4o6sz6zccyu5eyehpvbb5xrqxycz7gun47yoiq'

/**
 * Every return path of the lowered armed-commit function returns zero SQL NULL cells (`T[]` 1-element arrays for the
 * winning arm, `{}` for every other arm) and raises `GZ006` on the pre-state refused arm.
 */
export const armedCommitNeverReturnsNullCellsOnPg19 = property.exhaust(
	finite((source) => source.draw(element(["blocked", "completed", "recorded"] as const))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			(path: GoldenArmedPath) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						const fs = yield* FileSystem.FileSystem
						const ddl = yield* fs.readFileString(
							`${checkoutRoot}/compiler/test/lower/golden/outcome-arms/armed-commit.ddl.sql`
						)
						yield* dropRoles(clone.member, clone.name, goldenArmedRoot)
						yield* Effect.scoped(
							Effect.gen(function* () {
								const client = yield* Effect.acquireRelease(
									Effect.promise(() => {
										const c = new Pg.Client({
											host: clone.member.socket,
											port: clone.member.port,
											user: bootstrapSuperuser(),
											database: clone.name,
											types: { getTypeParser: () => (text: string) => text }
										})
										return c.connect().then(() => c)
									}),
									(c) => Effect.promise(() => c.end())
								)
								yield* Effect.promise(() => client.query(ddl))
								if (path === "blocked") {
									yield* Effect.promise(() =>
										client.query(`INSERT INTO "Armed"."Blocker" ("docId") VALUES ('doc1')`)
									)
								} else if (path === "completed") {
									yield* Effect.promise(() =>
										client.query(
											`INSERT INTO "Armed"."Ready" ("docId", "note", "version") VALUES ('doc1', 'ready-v7', 7)`
										)
									)
								}
								yield* Effect.promise(() => client.query("BEGIN"))
								yield* Effect.promise(() => client.query(`SET LOCAL ROLE "r__Armed__member"`))
								yield* Effect.promise(() =>
									client.query(`SELECT pg_catalog.set_config('grizzle_r.claims', '{}', true)`)
								)
								const called = yield* Effect.tryPromise({
									try: () =>
										client.query<Array<unknown>>({
											text: `SELECT * FROM ${goldenArmedFn}($1::"Armed"."Id", $2::"Armed"."Id")`,
											values: ["bob", "doc1"],
											rowMode: "array"
										}),
									catch: (err) =>
										err instanceof Pg.DatabaseError
											? {
													tag: "DbError" as const,
													code: err.code ?? "",
													constraint: err.constraint ?? ""
												}
											: { tag: "Other" as const, message: String(err) }
								}).pipe(Effect.result)
								if (path === "blocked") {
									yield* Effect.promise(() => client.query("ROLLBACK"))
									if (called._tag !== "Failure") {
										assert.fail("expected pre-state blocked arm to raise GZ006")
									}
									const dbErr = called.failure
									if (dbErr.tag !== "DbError") {
										assert.fail(`expected DatabaseError on blocked path, got ${dbErr.message}`)
									}
									assert.equal(dbErr.code, "GZ006", "pre-state arm raises GZ006")
									assert.equal(dbErr.constraint, "blocked", "GZ006 CONSTRAINT equals arm name")
									return
								}
								if (called._tag !== "Success") {
									yield* Effect.promise(() => client.query("ROLLBACK"))
									assert.fail(`armed commit raised unexpectedly: ${JSON.stringify(called.failure)}`)
								}
								yield* Effect.promise(() => client.query("COMMIT"))
								assert.equal(called.success.rows.length, 1, "armed commit returns exactly one row")
								const rawRow: ReadonlyArray<unknown> = called.success.rows[0] ?? []
								assert.equal(rawRow.length, 7, "armed commit row has 7 OUT columns (o__0..o__6)")
								const cells: Array<string> = []
								for (let i = 0; i < rawRow.length; i += 1) {
									const cell = rawRow[i]
									if (typeof cell !== "string") {
										assert.fail(
											`armed commit returned SQL NULL in o__${String(i)} on path ${path} (packages/run/src/pg.ts cellsOf turns any NULL cell into Lost / CommitUnknown)`
										)
									}
									cells.push(cell)
								}
								if (path === "completed") {
									assert.equal(cells[1], "0", "o__1 winning arm index is 0 (completed)")
									assert.equal(R.kit.armCell(cells, 2), "ready-v7", "o__2 unpacks note via armCell")
									assert.equal(
										R.wire.int4(R.kit.armCell(cells, 3)),
										7,
										"o__3 unpacks version via armCell"
									)
									assert.equal(cells[4], "{}", "non-winning arm column o__4 is empty array {}")
								} else {
									assert.equal(cells[1], "1", "o__1 winning arm index is 1 (recorded)")
									assert.equal(cells[2], "{}", "non-winning arm column o__2 is empty array {}")
									assert.equal(cells[3], "{}", "non-winning arm column o__3 is empty array {}")
									assert.equal(
										R.wire.bool(R.kit.armCell(cells, 4)),
										true,
										"o__4 unpacks pending via armCell"
									)
								}
								assert.deepEqual(R.wire.array(cells[5] ?? ""), ["bob"], "o__5 read-back actor")
								assert.deepEqual(R.wire.array(cells[6] ?? ""), ["doc1"], "o__6 read-back docId")
							})
						).pipe(Effect.ensuring(dropRoles(clone.member, clone.name, goldenArmedRoot)))
					})
				),
		oracle: {
			kind: "specification",
			name: "Seam 2.4 correction: every OUT cell o__0..o__6 is non-NULL text (1-element T[] for winning arm, {} for every other arm), and pre-state blocked raises GZ006"
		},
		box: "3 return paths of the lowered armed-commit function (blocked, completed, recorded)",
		kept: [],
		kills: [
			{
				file: "compiler/test/lower/golden/outcome-arms/armed-commit.ddl.sql",
				original:
					"\\to__2 := coalesce(o__2, ''{}'');\\n\\to__3 := coalesce(o__3, ''{}'');\\n\\to__4 := coalesce(o__4, ''{}'');",
				replacement: "\\tIF o__1 = 0 THEN o__4 := NULL; ELSE o__2 := NULL; o__3 := NULL; END IF;",
				why: "Making a non-winning committed arm's OUT column SQL NULL breaks the no-NULL wire invariant on live PostgreSQL 19 (which packages/run/src/pg.ts cellsOf turns into Lost / CommitUnknown)."
			}
		]
	}
)
