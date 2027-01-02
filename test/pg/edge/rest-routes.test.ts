/**
 * End-to-end PG19 proof for NEW-1 (REST HTTP verbs, typed query parameters, success status codes, empty write bodies,
 * `405 Allow`, OpenAPI 3.2 emission, compile-time refusals, and legacy v5 snapshot carry-forward).
 *
 * Oracle: PostgreSQL 19 persisted rows, the edge's HTTP status/headers/body, OpenAPI 3.2 document structure,
 * compiler refusals, and `packages/cli/src/snapshot.ts` `readSnapshot`.
 */

import {
	isArray,
	isObject,
	type Json,
	readJson,
	safeInteger,
	writeJson
} from "@bjornpagen/grizzle-text/json"
import * as gSnapshot from "@bjornpagen/grizzle/snapshot"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
import {
	asSuperuser,
	dropRoles,
	grizzle,
	node,
	readSnapshotInDir,
	writeSnapshotInDir
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the generated-module rest-routes test (test/pg/edge)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "edge-rest-routes",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "RestApi"

const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	yield* fs.copyFile(
		`${checkoutRoot}/test/pg/edge/rest-routes.schema.ts`,
		`${dir}/rest-routes.schema.ts`
	)
	yield* fs.writeFileString(
		`${dir}/grizzle.config.ts`,
		Arr.join(
			[
				`import type * as gConfig from "@bjornpagen/grizzle"`,
				`export default { modules: ["rest-routes.schema.ts"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] } satisfies gConfig.Config`
			],
			"\n"
		)
	)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

const agentProgram = (checkoutRoot: string) =>
	Arr.join(
		[
			`import { Duration, Effect, Layer } from "effect"`,
			`import * as M from "./rest-routes.schema.g.js"`,
			`import { handlerOf } from "${checkoutRoot}/packages/edge/src/host.ts"`,
			`import { kept } from "${checkoutRoot}/packages/edge/src/kept.ts"`,
			`import { principalPayload } from "${checkoutRoot}/packages/edge/src/oauth/attest.ts"`,
			`import { Deadline, NodeDb, noSqlTools } from "${checkoutRoot}/packages/run/src/index.ts"`,
			`import { jsonObject } from "${checkoutRoot}/packages/text/src/json.ts"`,
			`const reach = { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }`,
			`const pools = kept(Layer.merge(NodeDb.layer({ login: M.appEndpoints.login, reach, credential: { tag: "Peer" }, host: { tag: "LongLived" }, deploymentId: "rest-routes" }), noSqlTools))`,
			`const handler = handlerOf([M.appEndpoints], {}, { authorizationServer: "https://clerk.invalid", endpoints: {} })`,
			`const payload = principalPayload(jsonObject([["sub", "user_editor"]]), [])`,
			`const serving = {`,
			`  sessions: {`,
			`    endpoint: (_req, decode) => Effect.succeed(decode(payload)),`,
			`    mcp: () => Effect.succeed(payload)`,
			`  },`,
			`  authorizedParties: [],`,
			`  provide: (self, slaMillis) => pools.provide(self.pipe(Deadline.within(Duration.millis(slaMillis)))),`,
			`  onCommit: { tag: "None" }`,
			`}`,
			`const send = async (method, path, body) => {`,
			`  const init = body === undefined ? { method } : { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }`,
			`  const res = await handler(new Request("https://edge.invalid" + path, init), serving)`,
			`  const text = await res.text()`,
			`  return { status: res.status, allow: res.headers.get("allow"), text, body: text === "" ? null : JSON.parse(text) }`,
			`}`,
			`const created = await send("POST", "/api/docs", { docId: "d1", title: "Spec", status: "draft" })`,
			`const searchDraft = await send("GET", "/api/search?q=d1")`,
			`const searchMissing = await send("GET", "/api/search")`,
			`const patched = await send("PATCH", "/api/docs/d1", { status: "live" })`,
			`const searchLive = await send("GET", "/api/search?q=d1&status=live")`,
			`const putEmpty = await send("PUT", "/api/docs/d1/owners/ada%40alpha.school")`,
			`const ownersAfterPut = await send("GET", "/api/docs/d1/owners")`,
			`const wrongMethod = await send("POST", "/api/docs/d1/owners/ada%40alpha.school", {})`,
			`const delEmpty = await send("DELETE", "/api/docs/d1/owners/ada%40alpha.school")`,
			`const ownersAfterDel = await send("GET", "/api/docs/d1/owners")`,
			`console.log(JSON.stringify({ created, searchDraft, searchMissing, patched, searchLive, putEmpty, ownersAfterPut, wrongMethod, delEmpty, ownersAfterDel }))`,
			`await pools.dispose()`
		],
		"\n"
	)

const jsonOf = (text: string, what: string): Json => {
	const read = readJson(text)
	return read.tag === "Read" ? read.value : assert.fail(`${what} is no JSON: ${text}`)
}

const at = (value: Json, ...path: ReadonlyArray<string>): Json =>
	Arr.reduce(path, value, (v, key) => (isObject(v) ? (v.members.get(key) ?? false) : false))

const hasMember = (value: Json, key: string): boolean => isObject(value) && value.members.has(key)

const sequence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-edge-rest-" })
			yield* projectAt(checkoutRoot, dir)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.deepEqual(
				[drafted.status, ...drafted.lines],
				[0, `migrations/${root}/1_init`],
				"migrate new drafts RestApi"
			)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.deepEqual(
				[applied.status, ...applied.lines],
				[0, `migrations/${root}/1_init applied`],
				"migrate applies RestApi"
			)

			const openapiText = yield* fs.readFileString(`${dir}/openapi/${root}/app.json`)
			const openapi = jsonOf(openapiText, "openapi document")
			const searchOp = at(openapi, "paths", "/api/search", "get")
			assert.ok(isObject(searchOp), "OpenAPI emits GET /api/search")
			assert.equal(hasMember(searchOp, "requestBody"), false, "GET /api/search omits requestBody")
			assert.equal(
				hasMember(at(searchOp, "responses"), "413"),
				false,
				"GET /api/search omits 413 response"
			)
			const searchParams = at(searchOp, "parameters")
			assert.ok(
				isArray(searchParams) && searchParams.items.length === 2,
				"GET /api/search emits 2 query parameters"
			)

			const postOp = at(openapi, "paths", "/api/docs", "post")
			assert.ok(hasMember(at(postOp, "responses"), "201"), "POST /api/docs declares 201 response")
			assert.ok(hasMember(postOp, "requestBody"), "POST /api/docs includes requestBody")

			const patchOp = at(openapi, "paths", "/api/docs/{docId}", "patch")
			assert.ok(
				hasMember(at(patchOp, "responses"), "202"),
				"PATCH /api/docs/{docId} declares 202 response"
			)
			const patchBodyProps = at(
				patchOp,
				"requestBody",
				"content",
				"application/json",
				"schema",
				"properties"
			)
			assert.equal(
				hasMember(patchBodyProps, "docId"),
				false,
				"PATCH requestBody omits path-bound docId"
			)
			assert.equal(
				hasMember(patchBodyProps, "status"),
				true,
				"PATCH requestBody keeps body-bound status"
			)

			const ownerPath = at(openapi, "paths", "/api/docs/{docId}/owners/{email}")
			const putOp = at(ownerPath, "put")
			const delOp = at(ownerPath, "delete")
			assert.ok(
				isObject(putOp) && isObject(delOp),
				"PUT and DELETE coexist under one OpenAPI path item"
			)
			assert.equal(hasMember(putOp, "requestBody"), false, "fully-bound PUT omits requestBody")
			assert.equal(hasMember(delOp, "requestBody"), false, "fully-bound DELETE omits requestBody")
			const del204 = at(delOp, "responses", "204")
			assert.ok(isObject(del204), "DELETE declares 204 response")
			assert.equal(hasMember(del204, "content"), false, "204 response omits content schema")

			const answered = yield* node(
				dir,
				agentProgram(checkoutRoot),
				[],
				member,
				database,
				asSuperuser
			)
			assert.equal(answered.status, 0, `caller failed: ${Arr.join(answered.lines, "; ")}`)
			const result = jsonOf(
				Arr.last(answered.lines).pipe(Option.getOrElse(() => "")),
				"caller output"
			)
			assert.equal(safeInteger(at(result, "created", "status")), 201, "POST /api/docs answered 201")
			const createdRows = at(result, "created", "body", "created")
			assert.ok(
				isArray(createdRows) &&
					createdRows.items.length === 1 &&
					at(createdRows.items[0] ?? false, "title") === "Spec",
				`POST 201 returned read-back: ${writeJson(createdRows)}`
			)
			const draftRows = at(result, "searchDraft", "body")
			assert.ok(
				isArray(draftRows) && draftRows.items.length === 1,
				"GET /api/search?q=d1 applied default status='draft'"
			)
			assert.equal(
				safeInteger(at(result, "searchMissing", "status")),
				400,
				"GET /api/search without required q refused 400"
			)
			assert.equal(
				safeInteger(at(result, "patched", "status")),
				202,
				"PATCH /api/docs/d1 answered 202"
			)
			const liveRows = at(result, "searchLive", "body")
			assert.ok(
				isArray(liveRows) &&
					liveRows.items.length === 1 &&
					at(liveRows.items[0] ?? false, "status") === "live",
				"GET /api/search?q=d1&status=live returned patched doc"
			)
			assert.equal(
				safeInteger(at(result, "putEmpty", "status")),
				200,
				"PUT with empty 0-byte body and no Content-Type answered 200"
			)
			const ownersPut = at(result, "ownersAfterPut", "body")
			assert.ok(
				isArray(ownersPut) &&
					ownersPut.items.length === 1 &&
					at(ownersPut.items[0] ?? false, "email") === "ada@alpha.school",
				"PUT persisted owner"
			)
			assert.equal(
				safeInteger(at(result, "wrongMethod", "status")),
				405,
				"POST on PUT/DELETE path answered 405"
			)
			assert.equal(
				at(result, "wrongMethod", "allow"),
				"DELETE, PUT",
				"405 Allow header lists sorted methods"
			)
			assert.equal(
				safeInteger(at(result, "delEmpty", "status")),
				204,
				"DELETE with empty 0-byte body answered 204"
			)
			assert.equal(at(result, "delEmpty", "text"), "", "204 response body is empty")
			const ownersDel = at(result, "ownersAfterDel", "body")
			assert.ok(isArray(ownersDel) && ownersDel.items.length === 0, "DELETE removed owner")

			const manifestBefore = yield* fs.readFileString(`${dir}/grizzle.generated.json`)
			const manifestFiles = at(jsonOf(manifestBefore, "grizzle.generated.json"), "files")
			assert.ok(isArray(manifestFiles), "grizzle.generated.json lists generated files")
			const nonBuildBefore = new Map<string, string>()
			const buildReportPath = `reports/${root}/build.json`
			for (const entry of manifestFiles.items) {
				if (typeof entry === "string" && entry !== buildReportPath) {
					nonBuildBefore.set(entry, yield* fs.readFileString(`${dir}/${entry}`))
				}
			}
			assert.ok(
				nonBuildBefore.size > 0,
				"generated manifest records emitted modules, admin, clients, and OpenAPI docs beside build.json"
			)

			const initDir = `${dir}/migrations/${root}/1_init`
			const snapText = yield* readSnapshotInDir(initDir)
			const legacyText = Str.replaceAll(
				',"query":[],"status":"200"',
				""
			)(
				Str.replaceAll(
					'{"cache":{"kind":"noStore"},"ifMatch":{"kind":"none"},',
					"{"
				)(Str.replaceAll('{"cache":{"kind":"noCache"},"ifMatch":{"kind":"none"},', "{")(snapText))
			)
			const legacyRead = gSnapshot.readSnapshot(legacyText)
			assert.equal(
				legacyRead.kind,
				"read",
				`packages/cli readSnapshot carries forward legacy v5 RouteDesc without query/status: ${JSON.stringify(legacyRead)}`
			)
			yield* writeSnapshotInDir(initDir, legacyText)
			const checkedBeforeRegen = yield* run(["check", "grizzle.config.ts"])
			assert.deepEqual(
				{ status: checkedBeforeRegen.status, lines: checkedBeforeRegen.lines },
				{
					status: 1,
					lines: [
						`${buildReportPath} GZ0911 differs from what generate writes; run grizzle generate`
					]
				},
				`Idris Ddl.Snapshot carries forward legacy v5 RouteDesc leaving every generated output other than ${buildReportPath} byte-identical: ${Arr.join(checkedBeforeRegen.lines, "; ")}`
			)
			const generatedLegacy = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(
				generatedLegacy.status,
				0,
				`Idris generate carries forward legacy v5 RouteDesc without query/status: ${Arr.join(generatedLegacy.lines, "; ")}`
			)
			const manifestAfter = yield* fs.readFileString(`${dir}/grizzle.generated.json`)
			assert.equal(
				manifestAfter,
				manifestBefore,
				"manifest is byte-identical after regenerating over legacy v5 snapshot"
			)
			for (const [relPath, beforeText] of nonBuildBefore) {
				const afterText = yield* fs.readFileString(`${dir}/${relPath}`)
				assert.equal(
					afterText,
					beforeText,
					`${relPath} is byte-identical after regenerating over legacy v5 snapshot`
				)
			}
			const checkedLegacy = yield* run(["check", "grizzle.config.ts"])
			assert.equal(
				checkedLegacy.status,
				0,
				`Idris Ddl.Snapshot carries forward legacy v5 RouteDesc without query/status: ${Arr.join(checkedLegacy.lines, "; ")}`
			)
			const readyLegacy = yield* run(["ready", "grizzle.config.ts"])
			assert.equal(
				readyLegacy.status,
				0,
				`grizzle ready passes over legacy v5 head snapshot on PostgreSQL 19: ${Arr.join(readyLegacy.lines, "; ")}`
			)

			const bad204Dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-edge-bad204-" })
			yield* projectAt(checkoutRoot, bad204Dir)
			const baseSrc = yield* fs.readFileString(`${bad204Dir}/rest-routes.schema.ts`)
			yield* fs.writeFileString(
				`${bad204Dir}/rest-routes.schema.ts`,
				Str.replace(
					'g.route(g.POST, createDoc, () => ["api", "docs"]).status(201)',
					'g.route(g.POST, createDoc, () => ["api", "docs"]).status(204)'
				)(baseSrc)
			)
			const bad204 = yield* grizzle(
				checkoutRoot,
				bad204Dir,
				["migrate", "new", "grizzle.config.ts", "init"],
				member,
				database,
				asSuperuser
			)
			assert.notEqual(bad204.status, 0, "204 on a write with readBack must be refused")

			const badPutReadDir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-edge-putread-" })
			yield* projectAt(checkoutRoot, badPutReadDir)
			yield* fs.writeFileString(
				`${badPutReadDir}/rest-routes.schema.ts`,
				Str.replace(
					'g.route(g.GET, ownersOf, (p) => ["api", "docs", p.docId, "owners"])',
					'g.route(g.PUT, ownersOf, (p) => ["api", "docs", p.docId, "owners"])'
				)(baseSrc)
			)
			const badPutRead = yield* grizzle(
				checkoutRoot,
				badPutReadDir,
				["migrate", "new", "grizzle.config.ts", "init"],
				member,
				database,
				asSuperuser
			)
			assert.notEqual(badPutRead.status, 0, "PUT serving a read query must be refused")
		})
	)

export const restVerbsQueryParamsStatusesEmptyBodyAndOpenApiWorkEndToEnd = property.exhaust(
	finite((source) =>
		source.draw(element(["RestApi full REST + OpenAPI 3.2 + legacy v5 snapshot"]))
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
			name: "NEW-1: PUT/PATCH/DELETE, required/defaulted query params, 200/201/202/204, empty write body, 405 Allow, OpenAPI 3.2, and legacy v5 carry-forward"
		},
		box: "RestApi installation on PostgreSQL 19",
		kept: [],
		kills: []
	}
)
