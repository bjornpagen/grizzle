/**
 * End-to-end compilation and live PostgreSQL 19 verification for `g.psqlLogin` principals holding `g.query`
 * declarations alongside `g.guarded(...)` views (never crashing with `GZ0920` `WasEmpty (EmptyOf MLogin)`):
 *
 * - A `g.psqlLogin`-only installation (`PsqlPure`, zero `g.loginRole`s) holding both a `g.guarded(...)` derived
 *   relation and a `g.query` generates cleanly with zero `GZ0920` and emits no JS/TS binding for the psql-only query.
 * - A mixed installation (`PsqlQueryMix`) with an application `g.loginRole` (`door` serving `staff`) and a
 *   `g.psqlLogin` (`review` serving `reviewer`) holding a psql-only `g.query` (`psqlOnlyItem`), a shared `g.query`
 *   (`sharedItem`, served by both `staff` and `reviewer`), an app-only `g.query` (`appOnlyItems`), and a
 *   `g.guarded(ReviewLearner)` view:
 *   - compiles, drafts, generates, and migrates cleanly under both `planAdvice: "off"` and `"on"`;
 *   - emits `sharedItem` with `logins: ["l__PsqlQueryMix__door"]` and `roles: ["staff"]` (never leaking `"reviewer"`
 *     into `sharedItem.roles`, `door`'s `contractId`, OpenAPI, MCP catalogue, or browser HTTP client);
 *   - omits `psqlOnlyItem` and its exclusive refinement `PsqlOnlyCode` from `.g.js`, `.g.d.ts`, OpenAPI, MCP, and
 *     HTTP client;
 *   - leaves `door.contractId` byte-identical to the same schema without `reviewer` sharing `sharedItem` or declaring
 *     `psqlOnlyItem`;
 *   - executes `sharedItem` and `appOnlyItems` live on PostgreSQL 19 through `packages/run`, refuses
 *     `SET ROLE "r__PsqlQueryMix__reviewer"` from `l__PsqlQueryMix__door` (`42501`), reads both `"Item"` and the
 *     `g.guarded(ReviewLearner)` view as `p__PsqlQueryMix__review` (directly and via the audited MCP SQL tool), and
 *     refuses raw base tables (`Learner`, `ReviewKey`) with `42501`.
 *
 * Oracle: generated module exports, `contractId` invariance, and PostgreSQL 19 runtime and privilege execution.
 */

import { isArray, isObject, type Json, readJson } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import * as Pg from "pg"
import { asSuperuser, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the psql-login queries end-to-end test (test/pg/sqltool)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "psql-login-queries",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const mixRoot = "PsqlQueryMix"
const pureRoot = "PsqlPure"

const planAdvices = ["off", "on"] as const
type PlanAdvice = (typeof planAdvices)[number]

const pureSchemaSource = `import * as g from "@bjornpagen/grizzle/schema"

export const PureOnlyTag = g.refinement("PureOnlyTag", g.str.bytes(32))
export const Item = g.relation(
	"Item",
	{ id: g.str.bytes(64), body: g.str.bytes(200), tag: PureOnlyTag },
	(i) => [i.id]
)
export const Learner = g.relation(
	"Learner",
	{ id: g.str.bytes(64), name: g.str.bytes(200) },
	(l) => [l.id]
)
export const ReviewKey = g.relation("ReviewKey", { key: g.bytea.bytes(32) }, (k) => [k.key])
export const ReviewLearner = g.derivedRelationKeyed(
	"ReviewLearner",
	(r) => {
		const { l, k } = r.vars({ l: Learner, k: ReviewKey })
		return r
			.atom(Learner, { id: l.id })
			.atom(ReviewKey, { key: k.key })
			.project({ pseudonym: g.framedSha256(k.key, l.id) })
	},
	(h) => [h.pseudonym]
)
export const ${pureRoot} = g.schema("${pureRoot}", [Item, Learner, ReviewKey, ReviewLearner], [])
export const pureFindItem = g
	.query("pureFindItem", ${pureRoot})
	.params({ id: g.str.bytes(64) })
	.rule((r, p) => {
		const { i } = r.vars({ i: Item })
		return r.atom(Item, { id: p.id, body: i.body, tag: i.tag }).project({ id: p.id, body: i.body, tag: i.tag })
	})
export const reviewer = g.principal(
	"reviewer",
	${pureRoot},
	[],
	[pureFindItem],
	[],
	[g.guarded(ReviewLearner)],
	[],
	[g.policy(Item, g.allTuples)],
	[],
	[]
)
export const pureReview = g.psqlLogin("pure_review", ${pureRoot}, [reviewer], 4, 15_000)
`

const mixedSchemaSource = (
	withReviewerQueries: boolean
): string => `import * as g from "@bjornpagen/grizzle/schema"

export const PsqlOnlyCode = g.refinement("PsqlOnlyCode", g.str.bytes(32))
export const Item = g.relation(
	"Item",
	{ id: g.str.bytes(64), body: g.str.bytes(200) },
	(i) => [i.id]
)
export const Learner = g.relation(
	"Learner",
	{ id: g.str.bytes(64), name: g.str.bytes(200), code: PsqlOnlyCode },
	(l) => [l.id]
)
export const ReviewKey = g.relation("ReviewKey", { key: g.bytea.bytes(32) }, (k) => [k.key])
export const ReviewRead = g.relation("ReviewRead", { statement: g.str.bytes(2_000) }, (r) => [r.statement])
export const ReviewLearner = g.derivedRelationKeyed(
	"ReviewLearner",
	(r) => {
		const { l, k } = r.vars({ l: Learner, k: ReviewKey })
		return r
			.atom(Learner, { id: l.id })
			.atom(ReviewKey, { key: k.key })
			.project({ pseudonym: g.framedSha256(k.key, l.id) })
	},
	(h) => [h.pseudonym]
)
export const ${mixRoot} = g.schema("${mixRoot}", [Item, Learner, ReviewKey, ReviewRead, ReviewLearner], [])

export const appOnlyItems = g
	.query("appOnlyItems", ${mixRoot})
	.scans(Item)
	.rule((r) => {
		const { i } = r.vars({ i: Item })
		return r.atom(Item, { id: i.id, body: i.body }).project({ id: i.id, body: i.body })
	})

export const sharedItem = g
	.query("sharedItem", ${mixRoot})
	.params({ id: g.str.bytes(64) })
	.rule((r, p) => {
		const { i } = r.vars({ i: Item })
		return r.atom(Item, { id: p.id, body: i.body }).project({ id: p.id, body: i.body })
	})

${
	withReviewerQueries
		? `export const psqlOnlyItem = g
	.query("psqlOnlyItem", ${mixRoot})
	.params({ id: g.str.bytes(64), code: PsqlOnlyCode })
	.rule((r, p) => {
		const { i } = r.vars({ i: Item })
		return r.atom(Item, { id: p.id, body: i.body }).project({ id: p.id, body: i.body, code: p.code })
	})
`
		: ""
}
export const auditRead = g.updateProgram(
	"auditRead",
	${mixRoot},
	g.call,
	g
		.transition(${mixRoot})
		.params({ statements: g.relationParam({ statement: g.str.bytes(2_000) }) })
		.changes((u, p) => [u.insert(ReviewRead, p.statements)]),
	[],
	[],
	() => []
)

export const staff = g.principal(
	"staff",
	${mixRoot},
	[],
	[appOnlyItems, sharedItem],
	[auditRead],
	[],
	[],
	[g.policy(Item, g.allTuples), g.policy(ReviewRead, g.allTuples)],
	[],
	[]
)

export const reviewer = g.principal(
	"reviewer",
	${mixRoot},
	[],
	[${withReviewerQueries ? "psqlOnlyItem, sharedItem" : ""}],
	[],
	[g.guarded(ReviewLearner)],
	[],
	[g.policy(Item, g.allTuples)],
	[],
	[]
)

export const door = g.loginRole("door", ${mixRoot}, [staff], 4, 5_000)
export const review = g.psqlLogin("review", ${mixRoot}, [reviewer], 8, 15_000)

export const doorApi = g.http("doorApi", ${mixRoot}, door, staff, [
	g.route(g.GET, appOnlyItems, () => ["items"]),
	g.route(g.GET, sharedItem, (p) => ["items", p.id])
])

export const doorMcp = g.mcp(
	"doorMcp",
	${mixRoot},
	"Review Door",
	"Mixed application and psql reader door.",
	g.appsRead,
	[g.tool(appOnlyItems, "List items", g.unconfirmed, g.noView)],
	[g.sqlTool(review, 4_000, auditRead)],
	[]
)
`

const configSource = (schemaFile: string, planAdvice: PlanAdvice): string =>
	`import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["${schemaFile}"],
	planAdvice: "${planAdvice}",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const jsonOf = (text: string, what: string): Json => {
	const read = readJson(text)
	return read.tag === "Read" ? read.value : assert.fail(`${what} is no JSON: ${text}`)
}

const at = (value: Json, key: string): Json =>
	isObject(value) ? (value.members.get(key) ?? false) : false

const itemsOf = (value: Json): ReadonlyArray<Json> => (isArray(value) ? value.items : [])

const textOf = (value: Json): string => (typeof value === "string" ? value : "")

const queryAsRole = (member: PgMember, database: string, user: string, sql: string) =>
	Effect.acquireUseRelease(
		Effect.promise(() => {
			const client = new Pg.Client({
				host: member.socket,
				port: member.port,
				database,
				user
			})
			return client.connect().then(() => client)
		}),
		(client) =>
			Effect.promise(() =>
				client.query({ text: sql, rowMode: "array" }).then(
					(result): { readonly tag: "Rows"; readonly lines: ReadonlyArray<string> } => ({
						tag: "Rows",
						lines: Arr.map(result.rows, (row: ReadonlyArray<unknown>) =>
							Arr.join(Arr.map(row, String), "|")
						)
					}),
					(error: unknown): { readonly tag: "Failed"; readonly code: string } => ({
						tag: "Failed",
						code:
							typeof error === "object" && error !== null && "code" in error
								? String(error.code)
								: String(error)
					})
				)
			),
		(client) => Effect.promise(() => client.end())
	)

const liveRuntimeProgram = (checkoutRoot: string): string =>
	Arr.join(
		[
			`import { Duration, Effect } from "effect"`,
			`import * as M from "./mixed.schema.g.js"`,
			`import { kept, serveOracle } from "${checkoutRoot}/packages/edge/src/oracle.ts"`,
			`import * as R from "${checkoutRoot}/packages/run/src/index.ts"`,
			`const reach = { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }`,
			`const makePool = () => R.NodeDb.layer({ login: M.door, reach, credential: { tag: "Peer" }, host: { tag: "LongLived" }, deploymentId: "psqlmix" })`,
			`const staff = R.principal(M.door.roles.staff, {})`,
			`const reads = await Effect.runPromise(Effect.gen(function* () {`,
			`  const shared = yield* R.read(M.sharedItem, { id: "i-1" }, staff).pipe(R.Deadline.within(Duration.seconds(10)))`,
			`  const all = yield* R.read(M.appOnlyItems, {}, staff).pipe(R.Deadline.within(Duration.seconds(10)))`,
			`  return { shared, all }`,
			`}).pipe(Effect.provide(makePool())))`,
			`const pools = kept(makePool())`,
			`const sqlSession = R.NodeDb.sqlTool({ login: { name: "p__${mixRoot}__review", slaMillis: 5000 }, reach, credential: { tag: "Peer" }, host: { tag: "LongLived" }, deploymentId: "psqlmix" })`,
			`const sqlRead = await Effect.runPromise(Effect.scoped(Effect.gen(function* () {`,
			`  const served = yield* serveOracle([M.doorEndpoints], pools, [sqlSession], {}, 0)`,
			`  const rpc = (method, params, nameHeader) => Effect.promise(() => fetch(served.mcp + "/doorMcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2026-07-28", "mcp-method": method, ...(nameHeader === "" ? {} : { "mcp-name": nameHeader }), "x-oracle-claims": "{}" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: { ...params, _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": {} } } }) }).then((r) => r.json()))`,
			`  return yield* rpc("tools/call", { name: "review", arguments: { statements: ['SELECT id, body FROM "Item" ORDER BY id', 'SELECT pseudonym FROM "ReviewLearner" ORDER BY pseudonym'] } }, "review")`,
			`})))`,
			`await pools.dispose()`,
			`console.log(JSON.stringify({`,
			`  exports: Object.keys(M).sort(),`,
			`  contractId: M.door.contractId,`,
			`  doorRoles: Object.keys(M.door.roles).sort(),`,
			`  sharedLogins: M.sharedItem.logins,`,
			`  sharedRoles: M.sharedItem.roles,`,
			`  appLogins: M.appOnlyItems.logins,`,
			`  appRoles: M.appOnlyItems.roles,`,
			`  shared: reads.shared,`,
			`  all: reads.all,`,
			`  sqlRead`,
			`}))`
		],
		"\n"
	)

const contractProbeProgram = Arr.join(
	[
		`import * as M from "./mixed.schema.g.js"`,
		`console.log(JSON.stringify({ contractId: M.door.contractId, exports: Object.keys(M).sort() }))`
	],
	"\n"
)

const seededStatements: ReadonlyArray<string> = [
	`INSERT INTO "${mixRoot}"."Item" (id, body) VALUES ('i-1', 'Alpha'), ('i-2', 'Beta')`,
	`INSERT INTO "${mixRoot}"."Learner" (id, name, code) VALUES ('learner-1', 'Ada', 'c-1'), ('learner-2', 'Grace', 'c-2')`,
	`INSERT INTO "${mixRoot}"."ReviewKey" (key) VALUES (decode(repeat('ab', 32), 'hex'))`
]

const verifyScenario = (
	planAdvice: PlanAdvice,
	checkoutRoot: string,
	member: PgMember,
	database: string
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem

			const pureDir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-psql-pure-" })
			yield* fs.writeFileString(`${pureDir}/pure.schema.ts`, pureSchemaSource)
			yield* fs.writeFileString(
				`${pureDir}/grizzle.config.ts`,
				configSource("pure.schema.ts", planAdvice)
			)
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${pureDir}/node_modules`)

			const pureGen = yield* grizzle(
				checkoutRoot,
				pureDir,
				["generate", "grizzle.config.ts"],
				member,
				database,
				asSuperuser
			)
			assert.equal(
				pureGen.status,
				0,
				`pure psqlLogin schema generates without GZ0920: ${Arr.join(pureGen.lines, "; ")}`
			)
			const pureJs = yield* fs.readFileString(`${pureDir}/pure.schema.g.js`)
			const pureDts = yield* fs.readFileString(`${pureDir}/pure.schema.g.d.ts`)
			assert.ok(
				!Str.includes("pureFindItem")(pureJs),
				`pure .g.js omits psql-only query:\n${pureJs}`
			)
			assert.ok(
				!Str.includes("pureFindItem")(pureDts) && !Str.includes("PureOnlyTag")(pureDts),
				`pure .g.d.ts omits psql-only query and exclusive refinement:\n${pureDts}`
			)

			const baseDir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-psql-base-" })
			yield* fs.writeFileString(`${baseDir}/mixed.schema.ts`, mixedSchemaSource(false))
			yield* fs.writeFileString(
				`${baseDir}/grizzle.config.ts`,
				configSource("mixed.schema.ts", planAdvice)
			)
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${baseDir}/node_modules`)
			const baseGen = yield* grizzle(
				checkoutRoot,
				baseDir,
				["generate", "grizzle.config.ts"],
				member,
				database,
				asSuperuser
			)
			assert.equal(baseGen.status, 0, `baseline generate: ${Arr.join(baseGen.lines, "; ")}`)
			const baseProbe = yield* node(
				baseDir,
				contractProbeProgram,
				[],
				member,
				database,
				asSuperuser
			)
			assert.equal(baseProbe.status, 0, `baseline probe: ${Arr.join(baseProbe.lines, "; ")}`)
			const baseContractId = textOf(
				at(jsonOf(baseProbe.lines[baseProbe.lines.length - 1] ?? "", "baseline"), "contractId")
			)
			assert.ok(Str.isNonEmpty(baseContractId), "baseline door contractId is non-empty")

			const mixDir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-psql-mix-" })
			yield* fs.writeFileString(`${mixDir}/mixed.schema.ts`, mixedSchemaSource(true))
			yield* fs.writeFileString(
				`${mixDir}/grizzle.config.ts`,
				configSource("mixed.schema.ts", planAdvice)
			)
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${mixDir}/node_modules`)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, mixDir, argv, member, database, asSuperuser)

			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new init: ${Arr.join(drafted.lines, "; ")}`)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(applied.status, 0, `migrate init: ${Arr.join(applied.lines, "; ")}`)

			const mixJs = yield* fs.readFileString(`${mixDir}/mixed.schema.g.js`)
			const mixDts = yield* fs.readFileString(`${mixDir}/mixed.schema.g.d.ts`)
			const openApi = yield* fs.readFileString(`${mixDir}/openapi/${mixRoot}/door.json`)
			const mcpDoc = yield* fs.readFileString(`${mixDir}/mcp/${mixRoot}/door.json`)
			const clientSrc = yield* fs.readFileString(`${mixDir}/clients/${mixRoot}/door.client.g.ts`)

			assert.ok(!Str.includes("psqlOnlyItem")(mixJs), `mixed .g.js omits psqlOnlyItem:\n${mixJs}`)
			assert.ok(
				!Str.includes("psqlOnlyItem")(mixDts) && !Str.includes("PsqlOnlyCode")(mixDts),
				`mixed .g.d.ts omits psqlOnlyItem and PsqlOnlyCode:\n${mixDts}`
			)
			assert.ok(!Str.includes("reviewer")(mixJs), `mixed .g.js never leaks reviewer:\n${mixJs}`)
			assert.ok(!Str.includes("reviewer")(mixDts), `mixed .g.d.ts never leaks reviewer:\n${mixDts}`)
			assert.ok(
				!Str.includes("psqlOnlyItem")(openApi) && !Str.includes("reviewer")(openApi),
				"OpenAPI omits psqlOnlyItem and reviewer"
			)
			assert.ok(
				!Str.includes("psqlOnlyItem")(mcpDoc) && !Str.includes("reviewer")(mcpDoc),
				"MCP catalogue omits psqlOnlyItem and reviewer"
			)
			assert.ok(
				!Str.includes("psqlOnlyItem")(clientSrc) && !Str.includes("reviewer")(clientSrc),
				"HTTP client omits psqlOnlyItem and reviewer"
			)

			for (const sql of seededStatements) {
				yield* rows(member, database, sql)
			}

			const ran = yield* node(
				mixDir,
				liveRuntimeProgram(checkoutRoot),
				[],
				member,
				database,
				asSuperuser
			)
			assert.equal(ran.status, 0, `live runtime check failed: ${Arr.join(ran.lines, "; ")}`)
			const payload = jsonOf(ran.lines[ran.lines.length - 1] ?? "", "live runtime output")

			assert.deepEqual(
				Arr.map(itemsOf(at(payload, "exports")), textOf),
				["appOnlyItems", "auditRead", "door", "doorEndpoints", "sharedItem"],
				"mixed .g.js exports app/shared programs and door only (never psqlOnlyItem)"
			)
			assert.equal(
				textOf(at(payload, "contractId")),
				baseContractId,
				"adding psql-only queries and shared psqlLogin access leaves door contractId byte-identical"
			)
			assert.deepEqual(
				Arr.map(itemsOf(at(payload, "doorRoles")), textOf),
				["staff"],
				"door login role exposes staff alone"
			)
			assert.deepEqual(
				Arr.map(itemsOf(at(payload, "sharedLogins")), textOf),
				[`l__${mixRoot}__door`],
				"sharedItem lists door login role cleanly"
			)
			assert.deepEqual(
				Arr.map(itemsOf(at(payload, "sharedRoles")), textOf),
				["staff"],
				"sharedItem restricts runtime roles to login-served roles"
			)
			assert.deepEqual(
				Arr.map(itemsOf(at(payload, "appLogins")), textOf),
				[`l__${mixRoot}__door`],
				"appOnlyItems lists door login role"
			)
			assert.deepEqual(
				Arr.map(itemsOf(at(payload, "appRoles")), textOf),
				["staff"],
				"appOnlyItems lists staff role"
			)

			const sharedRows = Arr.map(
				itemsOf(at(payload, "shared")),
				(r) => `${textOf(at(r, "id"))}|${textOf(at(r, "body"))}`
			)
			assert.deepEqual(sharedRows, ["i-1|Alpha"], "R.read(sharedItem) returns seeded Alpha row")

			const allRows = Arr.map(
				itemsOf(at(payload, "all")),
				(r) => `${textOf(at(r, "id"))}|${textOf(at(r, "body"))}`
			)
			assert.deepEqual(allRows, ["i-1|Alpha", "i-2|Beta"], "R.read(appOnlyItems) returns all items")

			const sqlStatements = itemsOf(
				at(at(at(at(payload, "sqlRead"), "result"), "structuredContent"), "statements")
			)
			assert.equal(sqlStatements.length, 2, "MCP SQL tool ran both statements")
			assert.equal(
				itemsOf(at(sqlStatements[0] ?? false, "rows")).length,
				2,
				"MCP SQL tool read both Item rows"
			)
			assert.equal(
				itemsOf(at(sqlStatements[1] ?? false, "rows")).length,
				2,
				"MCP SQL tool read both guarded ReviewLearner pseudonym rows"
			)

			const audits = yield* rows(
				member,
				database,
				`SELECT statement FROM "${mixRoot}"."ReviewRead" ORDER BY statement`
			)
			assert.equal(audits.length, 2, "MCP SQL tool recorded both audited statements")

			const setRoleLeak = yield* queryAsRole(
				member,
				database,
				`l__${mixRoot}__door`,
				`SET ROLE "r__${mixRoot}__reviewer"`
			)
			assert.deepEqual(
				setRoleLeak,
				{ tag: "Failed", code: "42501" },
				"unrelated loginRole cannot enter psqlLogin principal role"
			)

			const directItems = yield* queryAsRole(
				member,
				database,
				`p__${mixRoot}__review`,
				'SELECT id, body FROM "Item" ORDER BY id'
			)
			assert.deepEqual(
				directItems,
				{ tag: "Rows", lines: ["i-1|Alpha", "i-2|Beta"] },
				"psqlLogin reads base Item view"
			)

			const guardedView = yield* queryAsRole(
				member,
				database,
				`p__${mixRoot}__review`,
				"SELECT encode(pseudonym, 'hex') FROM \"ReviewLearner\" ORDER BY pseudonym"
			)
			assert.equal(guardedView.tag, "Rows", "psqlLogin reads guarded ReviewLearner view")
			if (guardedView.tag === "Rows") {
				assert.equal(
					guardedView.lines.length,
					2,
					"guarded ReviewLearner returns one pseudonym per learner"
				)
				assert.ok(
					Arr.every(
						guardedView.lines,
						(h) => h.length === 64 && !Str.includes("learner")(h) && !Str.includes("Ada")(h)
					),
					"guarded ReviewLearner returns 32-byte SHA-256 hex pseudonyms without raw identities"
				)
			}

			const rawLearner = yield* queryAsRole(
				member,
				database,
				`p__${mixRoot}__review`,
				`SELECT id FROM "${mixRoot}"."Learner"`
			)
			assert.deepEqual(
				rawLearner,
				{ tag: "Failed", code: "42501" },
				"psqlLogin is refused raw Learner table"
			)

			const rawKey = yield* queryAsRole(
				member,
				database,
				`p__${mixRoot}__review`,
				`SELECT key FROM "${mixRoot}"."ReviewKey"`
			)
			assert.deepEqual(
				rawKey,
				{ tag: "Failed", code: "42501" },
				"psqlLogin is refused raw ReviewKey table"
			)
		})
	)

/**
 * `g.psqlLogin`-only queries beside `g.guarded(...)` views and shared `g.loginRole`+`g.psqlLogin` queries compile,
 * emit contract-invariant bindings, and execute with strict role isolation on stock PostgreSQL 19.
 */
export const psqlLoginQueriesAndGuardedViewsCompileAndExecuteOnPg19 = property.exhaust(
	finite((source) => source.draw(element(planAdvices))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			(planAdvice: PlanAdvice) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						yield* verifyScenario(planAdvice, checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, mixRoot))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "generated module exports, loginRole contractId invariance, and PostgreSQL 19 runtime/psql execution"
		},
		box: "planAdvice off and on over pure psqlLogin-only and mixed loginRole+psqlLogin schemas with guarded views and queries",
		kept: [],
		kills: []
	}
)
