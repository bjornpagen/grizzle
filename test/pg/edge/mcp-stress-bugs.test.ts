/**
 * End-to-end live PostgreSQL 19 regression test for all 5 upstream Edge/Run/MCP stress-test bugs, through the real
 * Idris compiler (`grizzle-compile`), `grizzle migrate new`, `grizzle generate`, `grizzle migrate`, and the edge's
 * MCP 2026-07-28 HTTP server (`serveOracle`) with unique root `McpStressFix`:
 *
 * 1. Non-empty human-readable `content[0].text` on every MCP refusal (`InputRefused`, `DomainRefused`, `Refused`).
 * 2. NUL byte (`\u0000`) rejected at the input boundary as `InputRefused` (`text with no NUL`) on both normal tools
 *    and the read-only SQL tool, never reaching PostgreSQL `22021` / `Unavailable` and inserting zero audit rows.
 * 3. Unknown properties rejected as `InputRefused` (`unknown property`) at the root, nested inside relation-input
 *    arrays (with exact element index path), and on the SQL tool, committing nothing.
 * 4. `g.expected(..., "versionAlreadySuperseded")` on an MCP write tool (both with no read-back and with a read-back)
 *    returns `{ tag: "committed", row: ... }` on commit and `{ tag: "versionAlreadySuperseded" }` on conflict,
 *    matching its generated `outputSchema` and never silently returning `{}`.
 * 5. Checked integer refinements (`Points >= 1`, `Wald` `1..999`) emit tightened `minimum`/`maximum` in generated MCP
 *    `inputSchema`, and `DomainRefused` surfaces schema, domain and constraint clearly in `content[0].text` and
 *    `structuredContent`.
 *
 * Oracle: PostgreSQL 19 catalog/constraint enforcement, committed rows, and the generated MCP schemas/answers.
 */

import {
	isArray,
	isObject,
	type Json,
	readJson,
	safeInteger,
	writeJson
} from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
import { asSuperuser, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the MCP stress-bug end-to-end test (test/pg/edge)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "mcp-stress-bugs",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "McpStressFix"

const schemaSource = `import * as g from "@bjornpagen/grizzle/schema"

export const Points = g.checkedRefinement("Points", g.int4, (t) => g.ge(t, 1n))
export const Wald = g.checkedRefinement("Wald", g.int4, (t) => g.between(t, 1n, 999n))

const Item = g.relation(
	"Item",
	{ id: g.str.bytes(64), title: g.str.bytes(200), points: Points, wald: Wald },
	(i) => [i.id]
)
const Version = g.relation("Version", { id: g.str.bytes(64), label: g.str.bytes(200) }, (v) => [v.id])
const Superseded = g.relation("Superseded", { version: g.str.bytes(64), note: g.str.bytes(200) }, (s) => [
	s.version
])
const Audit = g.relation("Audit", { statement: g.str.bytes(2_000) }, (a) => [a.statement])

const supersededOnce = g.key("supersededOnce", g.disclosed, g.on(Superseded, (s) => [s.version]))
const versionOnce = g.key("versionOnce", g.disclosed, g.on(Version, (v) => [v.id]))

export const McpStressFix = g.schema(
	"${root}",
	[Item, Version, Superseded, Audit, supersededOnce, versionOnce],
	[]
)

export const addItems = g.updateProgram(
	"addItems",
	McpStressFix,
	g.call,
	g
		.transition(McpStressFix)
		.params({
			items: g.relationParam({
				id: g.str.bytes(64),
				title: g.str.bytes(200),
				points: Points,
				wald: Wald
			})
		})
		.changes((u, p) => [u.insert(Item, p.items)]),
	[],
	[],
	() => []
)

export const supersedeVersion = g.updateProgram(
	"supersedeVersion",
	McpStressFix,
	g.call,
	g
		.transition(McpStressFix)
		.params({ version: g.str.bytes(64), note: g.str.bytes(200) })
		.changes((u, p) => [u.insert(Superseded, (r) => r.project({ version: p.version, note: p.note }))]),
	[g.expected(supersededOnce, "versionAlreadySuperseded")],
	[],
	() => []
)

export const registerVersion = g.updateProgram(
	"registerVersion",
	McpStressFix,
	g.call,
	g
		.transition(McpStressFix)
		.params({ id: g.str.bytes(64), label: g.str.bytes(200) })
		.changes((u, p) => [
			u.insert(Version, (r) => r.project({ id: p.id, label: p.label })),
			u.readBack("created", (q) =>
				q.rule((r) => {
					const { v } = r.vars({ v: Version })
					return r.atom(Version, { id: v.id, label: v.label }).select(g.eq(v.id, p.id)).project({
						id: v.id,
						label: v.label
					})
				})
			)
		]),
	[g.expected(versionOnce, "alreadyRegistered")],
	[],
	() => []
)

export const auditRead = g.updateProgram(
	"auditRead",
	McpStressFix,
	g.call,
	g
		.transition(McpStressFix)
		.params({ statements: g.relationParam({ statement: g.str.bytes(2_000) }) })
		.changes((u, p) => [u.insert(Audit, p.statements)]),
	[],
	[],
	() => []
)

export const staff = g.principal(
	"staff",
	McpStressFix,
	[],
	[],
	[addItems, supersedeVersion, registerVersion, auditRead],
	[],
	[],
	[
		g.policy(Item, g.allTuples),
		g.policy(Version, g.allTuples),
		g.policy(Superseded, g.allTuples),
		g.policy(Audit, g.allTuples)
	],
	[],
	[]
)

export const reader = g.principal(
	"reader",
	McpStressFix,
	[],
	[],
	[],
	[],
	[],
	[g.policy(Item, g.allTuples), g.policy(Audit, g.allTuples)],
	[],
	[]
)

export const app = g.loginRole("app", McpStressFix, [staff], 4, 5_000)
export const sqlReader = g.psqlLogin("sqlReader", McpStressFix, [reader], 8, 30_000)

export const stressDoor = g.mcp(
	"stressDoor",
	McpStressFix,
	"StressFix",
	"End-to-end verification door for the 5 MCP stress-test bugs.",
	g.appsReadAndWrite,
	[
		g.tool(addItems, "Insert scored items", g.unconfirmed, g.noView),
		g.tool(supersedeVersion, "Supersede a version once", g.unconfirmed, g.noView),
		g.tool(registerVersion, "Register a version with read-back", g.unconfirmed, g.noView)
	],
	[g.sqlTool(sqlReader, 4_000, auditRead)],
	[]
)
`

const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	yield* fs.writeFileString(`${dir}/stress.schema.ts`, schemaSource)
	yield* fs.writeFileString(
		`${dir}/grizzle.config.ts`,
		Arr.join(
			[
				`import type * as gConfig from "@bjornpagen/grizzle"`,
				`export default { modules: ["stress.schema.ts"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] } satisfies gConfig.Config`
			],
			"\n"
		)
	)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

const agentProgram = (checkoutRoot: string) =>
	Arr.join(
		[
			`import { Effect } from "effect"`,
			`import * as M from "./stress.schema.g.js"`,
			`import { kept, serveOracle } from "${checkoutRoot}/packages/edge/src/oracle.ts"`,
			`import { NodeDb } from "${checkoutRoot}/packages/run/src/index.ts"`,
			`const reach = { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }`,
			`const endpoints = M.appEndpoints`,
			`const pools = kept(NodeDb.layer({ login: endpoints.login, reach, credential: { tag: "Peer" }, host: { tag: "LongLived" }, deploymentId: "stress" }))`,
			`const sqlSession = NodeDb.sqlTool({ login: { name: "p__${root}__sqlReader", slaMillis: 5000 }, reach, credential: { tag: "Peer" }, host: { tag: "LongLived" }, deploymentId: "stress" })`,
			`const program = Effect.gen(function* () {`,
			`  const served = yield* serveOracle([endpoints], pools, [sqlSession], {}, 0)`,
			`  const rpc = (method, params, nameHeader) => Effect.promise(() => fetch(served.mcp + "/stressDoor", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2026-07-28", "mcp-method": method, ...(nameHeader === "" ? {} : { "mcp-name": nameHeader }), "x-oracle-claims": "{}" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: { ...params, _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": {} } } }) }).then((r) => r.json()))`,
			`  const call = (name, args) => rpc("tools/call", { name, arguments: args }, name)`,
			`  const listed = yield* rpc("tools/list", {}, "")`,
			`  const validInsert = yield* call("addItems", { items: [{ id: "i1", title: "Valid", points: 10, wald: 500 }] })`,
			`  const dupInsert = yield* call("addItems", { items: [{ id: "i1", title: "Dup", points: 10, wald: 500 }] })`,
			`  const badPoints = yield* call("addItems", { items: [{ id: "i2", title: "ZeroPts", points: 0, wald: 500 }] })`,
			`  const badWald = yield* call("addItems", { items: [{ id: "i3", title: "HighWald", points: 5, wald: 1000 }] })`,
			`  const missingField = yield* call("supersedeVersion", { version: "v1" })`,
			`  const nulTool = yield* call("addItems", { items: [{ id: "i4", title: "bad\\u0000nul", points: 5, wald: 10 }] })`,
			`  const nulSql = yield* call("sqlReader", { statements: ["SELECT 'a\\u0000b'"] })`,
			`  const unknownTop = yield* call("supersedeVersion", { version: "v9", note: "ok", extraProp: 123 })`,
			`  const unknownNested = yield* call("addItems", { items: [{ id: "i5", title: "ok", points: 1, wald: 1 }, { id: "i6", title: "ok", points: 1, wald: 1, bogusKey: true }] })`,
			`  const unknownSql = yield* call("sqlReader", { statements: ["SELECT 1"], limit: 10 })`,
			`  const supersedeFirst = yield* call("supersedeVersion", { version: "v1", note: "first" })`,
			`  const supersedeSecond = yield* call("supersedeVersion", { version: "v1", note: "second" })`,
			`  const registerFirst = yield* call("registerVersion", { id: "rv1", label: "first" })`,
			`  const registerSecond = yield* call("registerVersion", { id: "rv1", label: "second" })`,
			`  console.log(JSON.stringify({ listed, validInsert, dupInsert, badPoints, badWald, missingField, nulTool, nulSql, unknownTop, unknownNested, unknownSql, supersedeFirst, supersedeSecond, registerFirst, registerSecond }))`,
			`})`,
			`await Effect.runPromise(Effect.scoped(program))`,
			`await pools.dispose()`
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

const textOf = (value: Json): string => (typeof value === "string" ? value : "")

const itemsOf = (value: Json): ReadonlyArray<Json> => (isArray(value) ? value.items : [])

const sequence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-mcp-stress-bugs-" })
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

			const listedTools = itemsOf(at(answer, "listed", "result", "tools"))
			const addItemsTool = Arr.findFirst(listedTools, (t) => textOf(at(t, "name")) === "addItems")
			assert.ok(Option.isSome(addItemsTool), "addItems listed on tools/list")
			if (Option.isSome(addItemsTool)) {
				const itemProps = at(
					addItemsTool.value,
					"inputSchema",
					"properties",
					"items",
					"items",
					"properties"
				)
				assert.equal(
					safeInteger(at(itemProps, "points", "minimum")),
					1,
					`Bug #5: Points minimum is 1, not -2147483648: ${writeJson(at(itemProps, "points"))}`
				)
				assert.equal(
					safeInteger(at(itemProps, "points", "maximum")),
					2_147_483_647,
					"Bug #5: Points maximum is int4 max"
				)
				assert.equal(
					safeInteger(at(itemProps, "wald", "minimum")),
					1,
					`Bug #5: Wald minimum is 1: ${writeJson(at(itemProps, "wald"))}`
				)
				assert.equal(
					safeInteger(at(itemProps, "wald", "maximum")),
					999,
					`Bug #5: Wald maximum is 999: ${writeJson(at(itemProps, "wald"))}`
				)
			}

			const supersedeTool = Arr.findFirst(
				listedTools,
				(t) => textOf(at(t, "name")) === "supersedeVersion"
			)
			assert.ok(Option.isSome(supersedeTool), "supersedeVersion listed on tools/list")
			if (Option.isSome(supersedeTool)) {
				const outSchema = at(supersedeTool.value, "outputSchema")
				assert.equal(at(outSchema, "type"), "object", "Bug #4: outputSchema is an object")
				const armTags = Arr.map(itemsOf(at(outSchema, "oneOf")), (arm) =>
					textOf(at(arm, "properties", "tag", "const"))
				)
				assert.deepEqual(
					armTags,
					["committed", "versionAlreadySuperseded"],
					`Bug #4: outputSchema declares committed and expected arms: ${writeJson(outSchema)}`
				)
			}

			assert.equal(
				at(answer, "validInsert", "result", "isError"),
				false,
				`valid insert succeeds: ${writeJson(at(answer, "validInsert"))}`
			)

			const dupText = textOf(at(answer, "dupInsert", "result", "content", 0, "text"))
			assert.equal(at(answer, "dupInsert", "result", "isError"), true, "Bug #1: dupInsert isError")
			assert.equal(
				at(answer, "dupInsert", "result", "structuredContent", "_tag"),
				"Refused",
				"Bug #1: dupInsert _tag Refused"
			)
			assert.ok(
				dupText.length > 0 && Str.includes("Refused")(dupText),
				`Bug #1: Refused content[0].text is non-empty and names Refused: "${dupText}"`
			)

			const ptsText = textOf(at(answer, "badPoints", "result", "content", 0, "text"))
			assert.equal(
				at(answer, "badPoints", "result", "isError"),
				true,
				"Bug #1/#5: badPoints isError"
			)
			assert.equal(
				at(answer, "badPoints", "result", "structuredContent", "_tag"),
				"DomainRefused",
				"Bug #5: badPoints DomainRefused"
			)
			assert.equal(
				at(answer, "badPoints", "result", "structuredContent", "domain"),
				"Points",
				"Bug #5: badPoints domain Points"
			)
			assert.ok(
				textOf(at(answer, "badPoints", "result", "structuredContent", "constraint")).length > 0,
				"Bug #5: DomainRefused carries constraint"
			)
			assert.ok(
				ptsText.length > 0 && Str.includes(`${root}.Points`)(ptsText),
				`Bug #1/#5: DomainRefused content[0].text names schema.domain: "${ptsText}"`
			)

			const waldText = textOf(at(answer, "badWald", "result", "content", 0, "text"))
			assert.equal(
				at(answer, "badWald", "result", "structuredContent", "_tag"),
				"DomainRefused",
				"Bug #5: badWald DomainRefused"
			)
			assert.ok(
				waldText.length > 0 && Str.includes(`${root}.Wald`)(waldText),
				`Bug #1/#5: badWald content[0].text names schema.domain: "${waldText}"`
			)

			const missingText = textOf(at(answer, "missingField", "result", "content", 0, "text"))
			assert.equal(
				at(answer, "missingField", "result", "structuredContent", "_tag"),
				"InputRefused",
				"Bug #5: missingField InputRefused"
			)
			assert.ok(
				Str.includes("missing required property note")(missingText),
				`Bug #5: missing required property message: "${missingText}"`
			)

			const nulToolText = textOf(at(answer, "nulTool", "result", "content", 0, "text"))
			assert.equal(
				at(answer, "nulTool", "result", "structuredContent", "_tag"),
				"InputRefused",
				`Bug #2: nulTool is InputRefused (never Unavailable/22021): ${writeJson(at(answer, "nulTool"))}`
			)
			assert.equal(
				at(answer, "nulTool", "result", "structuredContent", "fault"),
				"text with no NUL",
				"Bug #2: nulTool fault"
			)
			assert.ok(
				Str.includes("NUL")(nulToolText),
				`Bug #2: nulTool message mentions NUL: "${nulToolText}"`
			)

			const nulSqlText = textOf(at(answer, "nulSql", "result", "content", 0, "text"))
			assert.equal(
				at(answer, "nulSql", "result", "structuredContent", "_tag"),
				"InputRefused",
				`Bug #2: nulSql is InputRefused (never Unavailable/22021): ${writeJson(at(answer, "nulSql"))}`
			)
			assert.equal(
				at(answer, "nulSql", "result", "structuredContent", "fault"),
				"text with no NUL",
				"Bug #2: nulSql fault"
			)
			assert.ok(
				Str.includes("NUL")(nulSqlText),
				`Bug #2: nulSql message mentions NUL: "${nulSqlText}"`
			)

			assert.equal(
				at(answer, "unknownTop", "result", "structuredContent", "_tag"),
				"InputRefused",
				`Bug #3: unknownTop rejected: ${writeJson(at(answer, "unknownTop"))}`
			)
			assert.equal(
				at(answer, "unknownTop", "result", "structuredContent", "fault"),
				"unknown property",
				"Bug #3: unknownTop fault"
			)
			assert.deepEqual(
				Arr.map(itemsOf(at(answer, "unknownTop", "result", "structuredContent", "path")), textOf),
				["extraProp"],
				"Bug #3: unknownTop path"
			)

			assert.equal(
				at(answer, "unknownNested", "result", "structuredContent", "_tag"),
				"InputRefused",
				`Bug #3: unknownNested rejected: ${writeJson(at(answer, "unknownNested"))}`
			)
			assert.deepEqual(
				Arr.map(
					itemsOf(at(answer, "unknownNested", "result", "structuredContent", "path")),
					textOf
				),
				["items", "1", "bogusKey"],
				"Bug #3: unknownNested exact indexed path"
			)

			assert.equal(
				at(answer, "unknownSql", "result", "structuredContent", "_tag"),
				"InputRefused",
				`Bug #3: unknownSql rejected: ${writeJson(at(answer, "unknownSql"))}`
			)
			assert.deepEqual(
				Arr.map(itemsOf(at(answer, "unknownSql", "result", "structuredContent", "path")), textOf),
				["limit"],
				"Bug #3: unknownSql path"
			)

			assert.equal(
				at(answer, "supersedeFirst", "result", "isError"),
				false,
				"Bug #4: supersedeFirst commits"
			)
			assert.equal(
				at(answer, "supersedeFirst", "result", "structuredContent", "tag"),
				"committed",
				`Bug #4: supersedeFirst returns tag committed, never {}: ${writeJson(at(answer, "supersedeFirst"))}`
			)
			assert.equal(
				at(answer, "supersedeSecond", "result", "isError"),
				false,
				"Bug #4: supersedeSecond returns expected conflict arm"
			)
			assert.equal(
				at(answer, "supersedeSecond", "result", "structuredContent", "tag"),
				"versionAlreadySuperseded",
				`Bug #4: supersedeSecond returns versionAlreadySuperseded, never {}: ${writeJson(at(answer, "supersedeSecond"))}`
			)

			assert.equal(
				at(answer, "registerFirst", "result", "structuredContent", "tag"),
				"committed",
				`Bug #4: registerFirst returns committed with read-back: ${writeJson(at(answer, "registerFirst"))}`
			)
			assert.equal(
				at(answer, "registerFirst", "result", "structuredContent", "row", "created", 0, "id"),
				"rv1",
				"Bug #4: registerFirst includes read-back row under row.created"
			)
			assert.equal(
				at(answer, "registerSecond", "result", "structuredContent", "tag"),
				"alreadyRegistered",
				`Bug #4: registerSecond returns alreadyRegistered: ${writeJson(at(answer, "registerSecond"))}`
			)

			const auditCount = yield* rows(member, database, `SELECT count(*) FROM "${root}"."Audit"`)
			assert.deepEqual(
				auditCount,
				["0"],
				"Bug #2/#3: refused NUL and unknown-key SQL tool calls audited zero rows"
			)
			const itemCount = yield* rows(member, database, `SELECT count(*) FROM "${root}"."Item"`)
			assert.deepEqual(
				itemCount,
				["1"],
				"only the one valid item committed; refused NUL/domain/unknown-key calls wrote nothing"
			)
		})
	)

/**
 * End-to-end PostgreSQL 19 verification of all 5 upstream Edge/Run/MCP stress-test bug fixes through a freshly
 * compiled and migrated schema served over MCP 2026-07-28.
 */
export const allFiveEdgeMcpStressBugsAreFixedEndToEndOnPg19 = property.exhaust(
	finite((source) => source.draw(element(["McpStressFix end-to-end on PG19"]))),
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
			name: "PG19 catalog/constraint enforcement, committed rows, and generated MCP schemas/answers"
		},
		box: "live PG19 MCP door exercising all 5 stress-test fixes",
		kept: [],
		kills: []
	}
)
