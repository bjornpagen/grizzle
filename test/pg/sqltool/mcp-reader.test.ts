/**
 * End-to-end PostgreSQL 19 verification of the three read-only MCP reader features across a two-installation bundle
 * (`CatMcp` publisher + `CurMcp` consumer):
 *
 * - Cross-installation `ReadThroughImport` + `ReaderBarrierView` (`WITH (security_barrier = true)` owned by
 *   `CurMcp__reader_owner`, no `security_invoker`): both local base tables and cross-installation imported tables push
 *   B-tree primary-key predicates through `ReaderBarrierView` (-> `ConsumerBarrierView` -> `SourceBarrierView` ->
 *   publisher table) into an Index Scan / Index Only Scan (never Function Scan or Seq Scan), while keeping
 *   `no_large_object()` (`GZ003`) enforced and ungranted columns/relations refused (`42703` / `42501`).
 * - DB-enforced `statement_timeout` on `g.psqlLogin`: PostgreSQL cancels slow statements with SQLSTATE `57014` without
 *   any client-side `SET statement_timeout`, and changing `statementTimeoutMillis` migrates in place via `ALTER ROLE`.
 * - SQL-only `g.mcp` doors (`tools: []`, non-empty `sqlTools`): compiles, generates, mounts in `packages/edge`, lists
 *   the SQL tool on `tools/list`, and executes audited read-only SQL queries on `tools/call`.
 *
 * Oracle: PostgreSQL 19 EXPLAIN, privilege, large-object guard, and statement_timeout enforcement against the compiled
 * bundle and seeded rows.
 */

import {
	isArray,
	isObject,
	type Json,
	jsonArray,
	jsonNumber,
	jsonObject,
	readJson,
	writeJson
} from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
import * as Pg from "pg"
import { asSuperuser, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the MCP reader end-to-end test (test/pg/sqltool)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "mcp-reader-e2e",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const pubRoot = "CatMcp"
const conRoot = "CurMcp"

const catalogSchema = `import * as g from "@bjornpagen/grizzle/schema"

export const StatusTag = g.enumeration("StatusTag", ["draft", "approved"])
export const StandardStatus = g.sum(
	"StandardStatus",
	StatusTag,
	{ draft: {}, approved: { note: g.str.bytes(64) } },
	{ draft: g.noCheck, approved: g.noCheck }
)
export const Standard = g.relation(
	"Standard",
	{ id: g.str.bytes(64), title: g.str.bytes(200), secret: g.str.bytes(200), status: StandardStatus },
	(s) => [s.id]
)
export const PrivateCatalog = g.relation(
	"PrivateCatalog",
	{ id: g.str.bytes(64), note: g.str.bytes(200) },
	(p) => [p.id]
)
export const standards = g.publish("standards", Standard, (s) => [s.id, s.title, s.status])
export const CatMcp = g.schema("CatMcp", [Standard, PrivateCatalog], [standards])
export const catalogStaff = g.principal("catalogStaff", CatMcp, [], [], [], [], [], [], [], [])
export const catalogApp = g.loginRole("catalogApp", CatMcp, [catalogStaff], 4, 10_000)
`

const curriculumSchema = (timeoutMillis: number) => `import * as g from "@bjornpagen/grizzle/schema"
import { standards } from "./catalog.schema.ts"

export const ImportedStandard = g.import(
	"ImportedStandard",
	{ publication: standards, definition: g.sameBundle },
	(p) => [p.id, p.title, p.status],
	(s) => [s.id]
)
export const LocalCourse = g.relation(
	"LocalCourse",
	{ id: g.str.bytes(64), title: g.str.bytes(200) },
	(c) => [c.id]
)
export const LocalSecret = g.relation(
	"LocalSecret",
	{ id: g.str.bytes(64), note: g.str.bytes(200) },
	(s) => [s.id]
)
export const QueryAudit = g.relation(
	"QueryAudit",
	{ statement: g.str.bytes(2_000) },
	(a) => [a.statement]
)

export const CurMcp = g.schema(
	"CurMcp",
	[ImportedStandard, LocalCourse, LocalSecret, QueryAudit],
	[]
)

export const auditQuery = g.updateProgram(
	"auditQuery",
	CurMcp,
	g.call,
	g
		.transition(CurMcp)
		.params({ statements: g.relationParam({ statement: g.str.bytes(2_000) }) })
		.changes((u, p) => [u.insert(QueryAudit, p.statements)]),
	[],
	[],
	() => []
)

export const staff = g.principal(
	"staff",
	CurMcp,
	[],
	[],
	[auditQuery],
	[],
	[],
	[g.policy(QueryAudit, g.allTuples)],
	[],
	[]
)
export const analyst = g.principal(
	"analyst",
	CurMcp,
	[],
	[],
	[],
	[],
	[],
	[g.policy(LocalCourse, g.allTuples), g.policy(QueryAudit, g.allTuples)],
	[],
	[]
)
export const doorLogin = g.loginRole("doorLogin", CurMcp, [staff], 4, 5_000)
export const reader = g.psqlLogin("reader", CurMcp, [analyst], 8, ${String(timeoutMillis)})

export const curriculumSql = g.mcp(
	"curriculumSql",
	CurMcp,
	"Curriculum SQL",
	"Read-only SQL door over local and imported curriculum relations.",
	g.appsRead,
	[],
	[g.sqlTool(reader, 10_000, auditQuery)],
	[]
)
`

const grantsSchema = `import * as g from "@bjornpagen/grizzle/schema"
import { standards } from "./catalog.schema.ts"
import { analyst } from "./curriculum.schema.ts"

export const standardsGrant = g.grant(standards, [analyst])
`

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["catalog.schema.ts", "curriculum.schema.ts", "grants.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	yield* fs.writeFileString(`${dir}/catalog.schema.ts`, catalogSchema)
	yield* fs.writeFileString(`${dir}/curriculum.schema.ts`, curriculumSchema(250))
	yield* fs.writeFileString(`${dir}/grants.schema.ts`, grantsSchema)
	yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

const seeded: ReadonlyArray<string> = [
	`INSERT INTO "${pubRoot}"."Standard" (id, title, secret, status) SELECT 'std-' || lpad(g::text, 4, '0'), 'Standard ' || lpad(g::text, 4, '0'), 'hidden-' || g::text, ('(1,"{""(ok)""}")')::"${pubRoot}"."StandardStatus" FROM generate_series(1, 2000) AS g`,
	`INSERT INTO "${pubRoot}"."PrivateCatalog" (id, note) VALUES ('priv-1', 'catalog-secret')`,
	`INSERT INTO "${conRoot}"."LocalCourse" (id, title) SELECT 'crs-' || lpad(g::text, 4, '0'), 'Course ' || lpad(g::text, 4, '0') FROM generate_series(1, 2000) AS g`,
	`INSERT INTO "${conRoot}"."LocalSecret" (id, note) VALUES ('sec-1', 'local-secret')`,
	`ANALYZE "${pubRoot}"."Standard"`,
	`ANALYZE "${conRoot}"."LocalCourse"`
]

const jsonOf = (text: string, what: string): Json => {
	const read = readJson(text)
	return read.tag === "Read" ? read.value : assert.fail(`${what} is no JSON: ${text}`)
}

const at = (value: Json, key: string): Json =>
	isObject(value) ? (value.members.get(key) ?? false) : false

const itemsOf = (value: Json): ReadonlyArray<Json> => (isArray(value) ? value.items : [])

const textOf = (value: Json): string => (typeof value === "string" ? value : "")

const answeredRows = (answer: Json): ReadonlyArray<Json> =>
	itemsOf(
		at(itemsOf(at(at(at(answer, "result"), "structuredContent"), "statements"))[0] ?? false, "rows")
	)

const errorOf = (answer: Json): string => {
	const content = at(at(answer, "result"), "structuredContent")
	return at(at(answer, "result"), "isError") === true
		? `${textOf(at(content, "_tag"))} ${textOf(at(content, "code"))}`
		: ""
}

const agentProgram = (checkoutRoot: string) =>
	Arr.join(
		[
			`import { Effect } from "effect"`,
			`import * as M from "./curriculum.schema.g.js"`,
			`import { kept, serveOracle } from "${checkoutRoot}/packages/edge/src/oracle.ts"`,
			`import { NodeDb } from "${checkoutRoot}/packages/run/src/index.ts"`,
			`const reach = { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }`,
			`const endpoints = M.doorLoginEndpoints`,
			`const pools = kept(NodeDb.layer({ login: endpoints.login, reach, credential: { tag: "Peer" }, host: { tag: "LongLived" }, deploymentId: "curmcp" }))`,
			`const session = (name) => NodeDb.sqlTool({ login: { name, slaMillis: 5000 }, reach, credential: { tag: "Peer" }, host: { tag: "LongLived" }, deploymentId: "curmcp" })`,
			`const program = Effect.gen(function* () {`,
			`  const served = yield* serveOracle([endpoints], pools, [session("p__CurMcp__reader")], {}, 0)`,
			`  const rpc = (method, params, nameHeader) => Effect.promise(() => fetch(served.mcp + "/curriculumSql", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2026-07-28", "mcp-method": method, ...(nameHeader === "" ? {} : { "mcp-name": nameHeader }), "x-oracle-claims": "{}" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: { ...params, _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": {} } } }) }).then((r) => r.json()))`,
			`  const listed = yield* rpc("tools/list", {}, "")`,
			`  const callSql = (statements) => rpc("tools/call", { name: "reader", arguments: { statements } }, "reader")`,
			`  const localRow = yield* callSql(['SELECT id, title FROM "LocalCourse" WHERE id = \\'crs-0042\\''])`,
			`  const importedRow = yield* callSql(['SELECT id, title, status::text FROM "ImportedStandard" WHERE id = \\'std-0042\\''])`,
			`  const importedSrfRow = yield* callSql(['SELECT id, title, status::text FROM "__grizzle__CurMcp__read"."analyst__ImportedStandard"() WHERE id = \\'std-0042\\''])`,
			`  const secretCol = yield* callSql(['SELECT secret FROM "ImportedStandard"'])`,
			`  const pubTable = yield* callSql(['SELECT secret FROM "CatMcp"."Standard"'])`,
			`  const localSecret = yield* callSql(['SELECT note FROM "CurMcp"."LocalSecret"'])`,
			`  const pubPrivate = yield* callSql(['SELECT note FROM "CatMcp"."PrivateCatalog"'])`,
			`  const timedOut = yield* callSql(['SELECT pg_catalog.pg_sleep(1)'])`,
			`  console.log(JSON.stringify({ listed, localRow, importedRow, importedSrfRow, secretCol, pubTable, localSecret, pubPrivate, timedOut }))`,
			`})`,
			`await Effect.runPromise(Effect.scoped(program))`,
			`await pools.dispose()`
		],
		"\n"
	)

/** Runs a statement directly as `user` over the member's Unix socket (peer auth), returning lines or `fails <code>`. */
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

const sequence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-mcp-reader-" })
			yield* projectAt(checkoutRoot, dir)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)

			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new init: ${Arr.join(drafted.lines, "; ")}`)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(applied.status, 0, `migrate init: ${Arr.join(applied.lines, "; ")}`)

			for (const sql of seeded) {
				yield* rows(member, database, sql)
			}

			const viewMeta = yield* rows(
				member,
				database,
				`SELECT c.relname || '|' || pg_get_userbyid(c.relowner) || '|' || coalesce(array_to_string(c.reloptions, ','), '') FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '__grizzle__${conRoot}__read' AND c.relkind = 'v' ORDER BY c.relname`
			)
			assert.deepEqual(
				viewMeta,
				[
					`ImportedStandard|${conRoot}__reader_owner|security_barrier=true`,
					`LocalCourse|${conRoot}__reader_owner|security_barrier=true`,
					`QueryAudit|${conRoot}__reader_owner|security_barrier=true`
				],
				"every bare view is a ReaderBarrierView owned by reader_owner with security_barrier=true and no security_invoker"
			)

			const explainLocal = yield* queryAsRole(
				member,
				database,
				`p__${conRoot}__reader`,
				`EXPLAIN (COSTS OFF) SELECT id, title FROM "LocalCourse" WHERE id = 'crs-0042'`
			)
			assert.equal(explainLocal.tag, "Rows", "local EXPLAIN runs as psqlLogin")
			const localPlan = Arr.join(explainLocal.tag === "Rows" ? explainLocal.lines : [], "\n")
			assert.ok(
				Str.includes("Index Scan")(localPlan) || Str.includes("Index Only Scan")(localPlan),
				`local bare view pushes predicate into B-tree index:\n${localPlan}`
			)
			assert.ok(
				!Str.includes("Function Scan")(localPlan) && !Str.includes("Seq Scan")(localPlan),
				`local bare view uses neither Function Scan nor Seq Scan:\n${localPlan}`
			)

			const explainImported = yield* queryAsRole(
				member,
				database,
				`p__${conRoot}__reader`,
				`EXPLAIN (COSTS OFF) SELECT id, title FROM "ImportedStandard" WHERE id = 'std-0042'`
			)
			assert.equal(explainImported.tag, "Rows", "cross-installation EXPLAIN runs as psqlLogin")
			const importedPlan = Arr.join(
				explainImported.tag === "Rows" ? explainImported.lines : [],
				"\n"
			)
			assert.ok(
				Str.includes("Index Scan")(importedPlan) || Str.includes("Index Only Scan")(importedPlan),
				`cross-installation bare view pushes predicate through ReaderBarrierView -> ConsumerBarrierView -> SourceBarrierView into publisher B-tree index:\n${importedPlan}`
			)
			assert.ok(
				!Str.includes("Function Scan")(importedPlan) && !Str.includes("Seq Scan")(importedPlan),
				`cross-installation bare view uses neither Function Scan nor Seq Scan:\n${importedPlan}`
			)

			const showTimeout = yield* queryAsRole(
				member,
				database,
				`p__${conRoot}__reader`,
				"SHOW statement_timeout"
			)
			assert.deepEqual(
				showTimeout,
				{ tag: "Rows", lines: ["250ms"] },
				"PostgreSQL enforces the declared statementTimeoutMillis on every psqlLogin session"
			)

			const sleepTimedOut = yield* queryAsRole(
				member,
				database,
				`p__${conRoot}__reader`,
				"SELECT pg_catalog.pg_sleep(1)"
			)
			assert.deepEqual(
				sleepTimedOut,
				{ tag: "Failed", code: "57014" },
				"a query past statementTimeoutMillis is cancelled by PostgreSQL with 57014 without client setup"
			)

			yield* rows(member, database, "SELECT lo_create(9191)")
			const localBreached = yield* queryAsRole(
				member,
				database,
				`p__${conRoot}__reader`,
				`SELECT id FROM "LocalCourse" WHERE id = 'crs-0042'`
			)
			const importedBreached = yield* queryAsRole(
				member,
				database,
				`p__${conRoot}__reader`,
				`SELECT id FROM "ImportedStandard" WHERE id = 'std-0042'`
			)
			yield* rows(member, database, "SELECT lo_unlink(9191)")
			assert.deepEqual(
				localBreached,
				{ tag: "Failed", code: "GZ003" },
				"no_large_object() guard trips GZ003 on local ReaderBarrierView when a large object exists"
			)
			assert.deepEqual(
				importedBreached,
				{ tag: "Failed", code: "GZ003" },
				"no_large_object() guard trips GZ003 on cross-installation ReaderBarrierView when a large object exists"
			)

			const answered = yield* node(
				dir,
				agentProgram(checkoutRoot),
				[],
				member,
				database,
				asSuperuser
			)
			assert.equal(answered.status, 0, `SQL-only MCP agent: ${Arr.join(answered.lines, "; ")}`)
			const answer = jsonOf(answered.lines.at(-1) ?? "", "the SQL-only MCP agent's answer")

			const listedTools = Arr.map(itemsOf(at(at(at(answer, "listed"), "result"), "tools")), (t) =>
				textOf(at(t, "name"))
			)
			assert.deepEqual(
				listedTools,
				["reader"],
				`SQL-only MCP door lists its SQL tool alone on tools/list: ${writeJson(at(answer, "listed"))}`
			)
			assert.equal(
				writeJson(answeredRows(at(answer, "localRow"))[0] ?? false),
				'["crs-0042","Course 0042"]',
				"SQL-only door reads local bare view"
			)
			assert.equal(
				writeJson(answeredRows(at(answer, "importedRow"))[0] ?? false),
				'["std-0042","Standard 0042","(1,\\"{(ok)}\\")"]',
				"SQL-only door reads cross-installation imported bare view including g.sum column"
			)
			assert.equal(
				writeJson(answeredRows(at(answer, "importedSrfRow"))[0] ?? false),
				'["std-0042","Standard 0042","(1,\\"{(ok)}\\")"]',
				"SQL-only door reads cross-installation SRF including g.sum column"
			)
			assert.equal(
				errorOf(at(answer, "secretCol")),
				"StatementRefused 42703",
				"unpublished column is absent from imported ReaderBarrierView"
			)
			assert.equal(
				errorOf(at(answer, "pubTable")),
				"StatementRefused 42501",
				"publisher base table is refused"
			)
			assert.equal(
				errorOf(at(answer, "localSecret")),
				"StatementRefused 42501",
				"ungranted local table is refused"
			)
			assert.equal(
				errorOf(at(answer, "pubPrivate")),
				"StatementRefused 42501",
				"unpublished publisher table is refused"
			)
			const timedOutResult = at(at(answer, "timedOut"), "result")
			const timedOutContent = at(timedOutResult, "structuredContent")
			assert.equal(at(timedOutResult, "isError"), true, "timed out SQL tool call is an error")
			assert.equal(
				textOf(at(timedOutContent, "_tag")),
				"Unavailable",
				"R.sqlTool classifies PG 57014 statement_timeout as Unavailable"
			)
			assert.equal(
				textOf(at(timedOutContent, "phase")),
				"deadline",
				"R.sqlTool surfaces PG 57014 statement_timeout with phase=deadline"
			)
			assert.ok(
				Str.includes("statement timeout")(textOf(at(timedOutContent, "detail"))),
				`SQL tool reports PostgreSQL statement timeout: ${writeJson(timedOutResult)}`
			)

			const auditCount = yield* rows(
				member,
				database,
				`SELECT count(*) FROM "${conRoot}"."QueryAudit"`
			)
			assert.equal(auditCount[0], "8", "every SQL tool call committed its audit statement")

			yield* fs.writeFileString(`${dir}/curriculum.schema.ts`, curriculumSchema(500))
			const drafted2 = yield* run(["migrate", "new", "grizzle.config.ts", "timeout"])
			assert.equal(drafted2.status, 0, `migrate new timeout: ${Arr.join(drafted2.lines, "; ")}`)
			const applied2 = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(applied2.status, 0, `migrate timeout: ${Arr.join(applied2.lines, "; ")}`)
			const updatedTimeout = yield* queryAsRole(
				member,
				database,
				`p__${conRoot}__reader`,
				"SHOW statement_timeout"
			)
			assert.deepEqual(
				updatedTimeout,
				{ tag: "Rows", lines: ["500ms"] },
				"changing statementTimeoutMillis alters the psqlLogin role in place"
			)
		})
	)

const v5Root = "V5Up"

/**
 * Explicit `statement_timeout` (ms) declared by the upgraded schema, distinct from the 30_000 ms pre-v6 snapshot
 * carry-forward so the upgrade test verifies PostgreSQL enforces the live schema's explicit timeout.
 */
const v5UpgradeStatementTimeoutMillis = 15_000

const v5SchemaText = `import * as g from "@bjornpagen/grizzle/schema"

export const ItemKey = g.refinement("ItemKey", g.str.bytes(64))
export const Item = g.relation("Item", { id: ItemKey, label: g.str.bytes(200) }, (i) => [i.id])
export const V5Up = g.schema("V5Up", [Item], [])
export const staff = g.principal("staff", V5Up, [], [], [], [], [], [g.policy(Item, g.allTuples)], [], [])
export const app = g.loginRole("app", V5Up, [staff], 2, 10_000)
export const reader = g.psqlLogin("reader", V5Up, [staff], 2, ${String(v5UpgradeStatementTimeoutMillis)})
`

const v5ConfigText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["v5.schema.ts"],
	planAdvice: "off",
	installer: "managedAdministrator",
	retirements: []
} satisfies gConfig.Config
`

const withoutKey = (obj: Json, drop: string): Json =>
	isObject(obj)
		? jsonObject(Arr.filter(Arr.fromIterable(obj.members.entries()), ([k]) => k !== drop))
		: obj

const withUpdatedMember = (obj: Json, key: string, f: (v: Json) => Json): Json =>
	isObject(obj)
		? jsonObject(
				Arr.map(Arr.fromIterable(obj.members.entries()), ([k, v]): readonly [string, Json] => [
					k,
					k === key ? f(v) : v
				])
			)
		: obj

const downgradeSnapshotToV5 = (snap: Json): Json => {
	const withoutTimeout = withUpdatedMember(snap, "description", (desc) =>
		withUpdatedMember(desc, "schemas", (schemas) =>
			jsonArray(
				Arr.map(itemsOf(schemas), (sch) =>
					withUpdatedMember(sch, "psqlLogins", (pls) =>
						jsonArray(Arr.map(itemsOf(pls), (pl) => withoutKey(pl, "statementTimeoutMillis")))
					)
				)
			)
		)
	)
	const readerRole = `p__${v5Root}__reader`
	const ownerRole = `${v5Root}__reader_owner`
	const readSchema = `__grizzle__${v5Root}__read`
	return withUpdatedMember(withoutTimeout, "objects", (objs) =>
		jsonArray(
			Arr.map(itemsOf(objs), (o) => {
				const kind = textOf(at(o, "kind"))
				const keyObj = at(o, "key")
				const parts = Arr.map(itemsOf(at(keyObj, "parts")), textOf)
				if (kind === "role" && parts[0] === readerRole) {
					const stmts = Arr.filter(
						Arr.map(itemsOf(at(o, "statements")), textOf),
						(s) => !Str.includes("SET statement_timeout =")(s)
					)
					const withParts = withUpdatedMember(o, "parts", () =>
						jsonObject([
							["connections", jsonNumber("2")],
							["kind", "login"]
						])
					)
					return withUpdatedMember(withParts, "statements", () => jsonArray(stmts))
				}
				if (kind === "view" && parts[0] === readSchema && parts[1] === "Item") {
					const v5Stmt = `CREATE VIEW "${readSchema}"."Item" WITH (security_invoker = true, security_barrier = true) AS SELECT g__0."id" AS "id", g__0."label" AS "label" FROM "${readSchema}"."staff__Item"() AS g__0`
					const v5Deps = jsonArray([
						jsonObject([
							["class", "schema"],
							["parts", jsonArray([readSchema])]
						]),
						jsonObject([
							["class", "function"],
							["parts", jsonArray([readSchema, "staff__Item"])]
						])
					])
					return withUpdatedMember(
						withUpdatedMember(
							withUpdatedMember(o, "deps", () => v5Deps),
							"drop",
							() => `DROP VIEW "${readSchema}"."Item"`
						),
						"statements",
						() => jsonArray([v5Stmt])
					)
				}
				if (kind === "function" && parts[0] === readSchema && parts[1] === "no_large_object") {
					const stmts = Arr.filter(
						Arr.map(itemsOf(at(o, "statements")), textOf),
						(s) => !Str.includes(`TO "${readerRole}"`)(s)
					)
					const deps = Arr.filter(
						itemsOf(at(o, "deps")),
						(d) => Arr.map(itemsOf(at(d, "parts")), textOf)[0] !== readerRole
					)
					return withUpdatedMember(
						withUpdatedMember(
							withUpdatedMember(o, "deps", () => jsonArray(deps)),
							"parts",
							(p) => withUpdatedMember(p, "callers", () => jsonArray([ownerRole]))
						),
						"statements",
						() => jsonArray(stmts)
					)
				}
				if (
					kind === "grant" &&
					parts[0] === readerRole &&
					parts[1] === "SELECT" &&
					parts[3] === readSchema &&
					parts[4] === "Item"
				) {
					const col = parts[5] ?? ""
					return withUpdatedMember(
						withUpdatedMember(
							o,
							"drop",
							() => `REVOKE SELECT ("${col}") ON TABLE "${readSchema}"."Item" FROM "${readerRole}"`
						),
						"statements",
						() =>
							jsonArray([
								`GRANT SELECT ("${col}") ON TABLE "${readSchema}"."Item" TO "${readerRole}"`
							])
					)
				}
				return o
			})
		)
	)
}

const downgradeSqlToV5 = (sql: string): string => {
	const readerRole = `p__${v5Root}__reader`
	const ownerRole = `${v5Root}__reader_owner`
	const readSchema = `__grizzle__${v5Root}__read`
	if (Str.includes(`ALTER ROLE "${readerRole}" SET statement_timeout =`)(sql)) {
		return Arr.join(
			Arr.filter(
				Str.split("\n")(sql),
				(line) => !Str.includes(`ALTER ROLE "${readerRole}" SET statement_timeout =`)(line)
			),
			"\n"
		)
	}
	if (Str.includes(`CREATE VIEW "${readSchema}"."Item"`)(sql)) {
		return `CREATE VIEW "${readSchema}"."Item" WITH (security_invoker = true, security_barrier = true) AS SELECT g__0."id" AS "id", g__0."label" AS "label" FROM "${readSchema}"."staff__Item"() AS g__0;\n`
	}
	if (Str.includes(`CREATE FUNCTION "${readSchema}".no_large_object()`)(sql)) {
		return Arr.join(
			Arr.filter(Str.split("\n")(sql), (line) => !Str.includes(`TO "${readerRole}"`)(line)),
			"\n"
		)
	}
	if (
		Str.includes(`ON TABLE "${readSchema}"."Item" TO "${readerRole}"`)(sql) &&
		Str.includes(`GRANT "${ownerRole}" TO CURRENT_USER`)(sql)
	) {
		const found = Arr.findFirst(Str.split("\n")(sql), (line) =>
			Str.includes(`GRANT SELECT (`)(line)
		)
		return Option.isSome(found) ? `${found.value}\n` : sql
	}
	return sql
}

const v5UpgradeSequence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-v5-upgrade-" })
			yield* fs.writeFileString(`${dir}/v5.schema.ts`, v5SchemaText)
			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, v5ConfigText)
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const init = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(init.status, 0, `migrate new init: ${Arr.join(init.lines, "; ")}`)

			const initDir = `${dir}/migrations/${v5Root}/1_init`
			const rawSnap = yield* fs.readFileString(`${initDir}/snapshot.json`)
			const v5Snap = downgradeSnapshotToV5(jsonOf(rawSnap, "1_init/snapshot.json"))
			yield* fs.writeFileString(`${initDir}/snapshot.json`, writeJson(v5Snap))
			const files = yield* fs.readDirectory(initDir)
			for (const file of Arr.filter(files, Str.endsWith(".sql"))) {
				const text = yield* fs.readFileString(`${initDir}/${file}`)
				yield* fs.writeFileString(`${initDir}/${file}`, downgradeSqlToV5(text))
			}

			const appliedV5 = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(appliedV5.status, 0, `apply v5 baseline: ${Arr.join(appliedV5.lines, "; ")}`)
			yield* rows(
				member,
				database,
				`INSERT INTO "${v5Root}"."Item" (id, label) SELECT 'k-' || lpad(g::text, 4, '0'), 'Item ' || g::text FROM generate_series(1, 2000) AS g`
			)
			yield* rows(member, database, `ANALYZE "${v5Root}"."Item"`)

			const upgraded = yield* run(["migrate", "new", "grizzle.config.ts", "upgrade_v6"])
			assert.equal(upgraded.status, 0, `migrate new upgrade_v6: ${Arr.join(upgraded.lines, "; ")}`)
			const appliedV6 = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(appliedV6.status, 0, `apply upgrade_v6: ${Arr.join(appliedV6.lines, "; ")}`)

			const count = yield* rows(member, database, `SELECT count(*) FROM "${v5Root}"."Item"`)
			assert.equal(count[0], "2000", "all existing rows preserved across v5 -> v6 upgrade")

			const timeout = yield* queryAsRole(
				member,
				database,
				`p__${v5Root}__reader`,
				"SHOW statement_timeout"
			)
			assert.deepEqual(
				timeout,
				{ tag: "Rows", lines: ["15s"] },
				"upgraded psqlLogin enforces its declared 15s statement_timeout"
			)

			const meta = yield* rows(
				member,
				database,
				`SELECT pg_get_userbyid(c.relowner) || ':' || coalesce(array_to_string(c.reloptions, ','), '') FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '__grizzle__${v5Root}__read' AND c.relname = 'Item'`
			)
			assert.equal(
				meta[0],
				`${v5Root}__reader_owner:security_barrier=true`,
				"bare view upgraded from InvokerView to reader_owner-owned security_barrier view"
			)

			const explain = yield* queryAsRole(
				member,
				database,
				`p__${v5Root}__reader`,
				`EXPLAIN (COSTS OFF) SELECT id, label FROM "Item" WHERE id = 'k-0042'`
			)
			assert.equal(
				explain.tag,
				"Rows",
				`EXPLAIN after upgrade: ${explain.tag === "Failed" ? explain.code : "rows"}`
			)
			if (explain.tag === "Rows") {
				const plan = Arr.join(explain.lines, "\n")
				assert.ok(
					Str.includes("Index Scan")(plan) || Str.includes("Index Only Scan")(plan),
					`upgraded bare view pushes predicate to B-tree index:\n${plan}`
				)
				assert.ok(
					!Str.includes("Function Scan")(plan) && !Str.includes("Seq Scan")(plan),
					`upgraded bare view avoids Function Scan / Seq Scan:\n${plan}`
				)
			}
		})
	)

/**
 * A committed pre-v6 (`version: 5`) snapshot whose `psqlLogins` lacked `statementTimeoutMillis`, whose `p__*` role was
 * stored as `LoginSessions`, whose bare reader view was an installer-owned `InvokerView` over a domain-typed SRF, and
 * whose `no_large_object()` granted EXECUTE only to `reader_owner` migrates cleanly in place on PostgreSQL 19 while
 * preserving existing rows, enforcing `statement_timeout`, and switching the bare view to B-tree Index Scan pushdown.
 */
export const legacyV5SnapshotUpgradesInPlaceToReaderBarrierViewAndStatementTimeout =
	property.exhaust(
		finite((source) => source.draw(element(["V5Up v5 -> v6 carry-forward"]))),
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
							yield* dropRoles(clone.member, clone.name, v5Root)
							yield* v5UpgradeSequence(checkoutRoot, clone.member, clone.name).pipe(
								Effect.ensuring(dropRoles(clone.member, clone.name, v5Root))
							)
						})
					),
			oracle: {
				kind: "specification",
				name: "PostgreSQL 19 catalog, row preservation, statement_timeout, and EXPLAIN after v5 -> v6 migration"
			},
			box: "v5 snapshot carry-forward with refined-domain PK column, LoginSessions p__* role, InvokerView, and single-caller guard",
			kept: [],
			kills: []
		}
	)

/**
 * Cross-installation `ReadThroughImport` via `ReaderBarrierView` with B-tree Index Scan pushdown, DB-enforced
 * `statement_timeout` with in-place migration, and a SQL-only `g.mcp` door on stock PostgreSQL 19.
 */
export const sqlOnlyMcpDoorCrossInstallBarrierViewsAndStatementTimeout = property.exhaust(
	finite((source) => source.draw(element(["CatMcp publisher + CurMcp SQL-only MCP reader"]))),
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
						yield* dropRoles(clone.member, clone.name, conRoot)
						yield* dropRoles(clone.member, clone.name, pubRoot)
						yield* sequence(checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(
								Effect.all([
									dropRoles(clone.member, clone.name, conRoot),
									dropRoles(clone.member, clone.name, pubRoot)
								])
							)
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "PostgreSQL 19 EXPLAIN, privilege, large-object guard, and statement_timeout enforcement"
		},
		box: "cross-installation ReadThroughImport + ReaderBarrierView B-tree pushdown, statement_timeout, and SQL-only g.mcp",
		kept: [],
		kills: []
	}
)
