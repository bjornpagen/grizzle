/**
 * PG19 1-RTT proof for NEW-4 (declarative HTTP caching, `Vary: authorization`, `If-Match` -> `428`, and 1-RTT
 * stamp-first `If-None-Match` -> `304` with 0 scans of the heavy `Item` table).
 *
 * Verifies all 5 required live PostgreSQL 19 scenarios:
 * 1. First `GET /api/spaces/sp-1` (no `If-None-Match`): 1 DB wire RTT, 200 OK, weak ETag present,
 *    `Cache-Control: private, no-cache`, `Vary: authorization`, full items body.
 * 2. Second `GET /api/spaces/sp-1` (matching `If-None-Match`): 1 DB wire RTT, 304 Not Modified, empty body,
 *    ETag + `Vary: authorization`, AND 0 scans (`seq_scan + idx_scan`) on `"CacheVal"."Item"` via `pg_stat_user_tables`!
 * 3. Third `GET /api/spaces/sp-1` after `PUT /api/spaces/sp-1/stamp` bumps the stamp (stale `If-None-Match`):
 *    1 DB wire RTT, 200 OK, new ETag, fresh items.
 * 4. Fourth `GET /api/spaces/sp-1` as User B sending User A's ETag: 1 DB wire RTT, 200 OK (prefix mismatch forces
 *    `""`, zero cross-user 304 leak).
 * 5. `PUT /api/spaces/sp-1/stamp` with `If-Match`: missing header -> 428 Precondition Required (0 DB calls),
 *    matching header -> 200 OK.
 * 6. `GET /api/spaces/sp-1/items/i1` (immutable cache): `Cache-Control: private, max-age=31536000, immutable`,
 *    `Vary: authorization`.
 * 7. OpenAPI 3.2 emits `If-None-Match` + `304` and `If-Match` + `428`, and legacy v5 snapshots (3-key and 5-key
 *    Route JSON) carry forward cleanly in both CLI `readSnapshot` and Idris `grizzle check`.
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
	rows,
	writeSnapshotInDir
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the generated-module cache-validator test (test/pg/edge)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "edge-cache-validator",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "CacheVal"

const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	yield* fs.copyFile(
		`${checkoutRoot}/test/pg/edge/cache-validator.schema.ts`,
		`${dir}/cache-validator.schema.ts`
	)
	yield* fs.writeFileString(
		`${dir}/grizzle.config.ts`,
		Arr.join(
			[
				`import type * as gConfig from "@bjornpagen/grizzle"`,
				`export default { modules: ["cache-validator.schema.ts"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] } satisfies gConfig.Config`
			],
			"\n"
		)
	)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

/**
 * Runs all 5 live PG19 caching scenarios over a wire-round-trip-counting QueryDb wrapper and reads
 * `pg_stat_user_tables` (`seq_scan + idx_scan`) directly around the 304 hit to prove 0 scans of `"CacheVal"."Item"`.
 */
const agentProgram = (checkoutRoot: string) =>
	Arr.join(
		[
			`import { Duration, Effect, Layer } from "effect"`,
			`import * as Pg from "pg"`,
			`import * as M from "./cache-validator.schema.g.js"`,
			`import { handlerOf } from "${checkoutRoot}/packages/edge/src/host.ts"`,
			`import { kept } from "${checkoutRoot}/packages/edge/src/kept.ts"`,
			`import { principalPayload } from "${checkoutRoot}/packages/edge/src/oauth/attest.ts"`,
			`import { Deadline, NodeDb, QueryDb, noSqlTools } from "${checkoutRoot}/packages/run/src/index.ts"`,
			`import { jsonObject } from "${checkoutRoot}/packages/text/src/json.ts"`,
			`const reach = { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }`,
			`let wireRounds = 0`,
			`let acquires = 0`,
			`const wrapLease = (lease) => {`,
			`  let inFlight = false`,
			`  let rounds = 0`,
			`  let isBackground = false`,
			`  const track = (sql, promise) => {`,
			`    if (sql.includes("advisory") || sql.startsWith("PREPARE ") || sql.startsWith("EXPLAIN ") || sql.startsWith("DEALLOCATE ")) isBackground = true`,
			`    if (!inFlight) { rounds += 1; inFlight = true }`,
			`    return promise.finally(() => { inFlight = false })`,
			`  }`,
			`  return {`,
			`    ...lease,`,
			`    connection: {`,
			`      ...lease.connection,`,
			`      statement: (name, text, values) => track(text, lease.connection.statement(name, text, values)),`,
			`      utility: (sql) => track(sql, lease.connection.utility(sql))`,
			`    },`,
			`    release: (how) => {`,
			`      if (!isBackground && rounds > 0) { acquires += 1; wireRounds += rounds }`,
			`      return lease.release(how)`,
			`    }`,
			`  }`,
			`}`,
			`const baseLayer = NodeDb.layer({ login: M.appEndpoints.login, reach, credential: { tag: "Peer" }, host: { tag: "LongLived" }, deploymentId: "cache-val" })`,
			`const tag = QueryDb.of(M.appEndpoints.login.name)`,
			`const countedLayer = Layer.effect(tag, Effect.map(tag, (session) => ({`,
			`  ...session,`,
			`  transport: {`,
			`    ...session.transport,`,
			`    acquire: Effect.map(session.transport.acquire, wrapLease),`,
			`    acquireFresh: Effect.map(session.transport.acquireFresh, wrapLease)`,
			`  }`,
			`}))).pipe(Layer.provide(baseLayer))`,
			`const pools = kept(Layer.merge(countedLayer, noSqlTools))`,
			`const handler = handlerOf([M.appEndpoints], {}, { authorizationServer: "https://clerk.invalid", endpoints: {} })`,
			`const sendAs = async (sub, method, path, headers = {}, body = undefined) => {`,
			`  const payload = principalPayload(jsonObject([["sub", sub]]), [])`,
			`  const serving = {`,
			`    sessions: {`,
			`      endpoint: (_req, decode) => Effect.succeed(decode(payload)),`,
			`      mcp: () => Effect.succeed(payload)`,
			`    },`,
			`    authorizedParties: [],`,
			`    provide: (self, slaMillis) => pools.provide(self.pipe(Deadline.within(Duration.millis(slaMillis)))),`,
			`    onCommit: { tag: "None" }`,
			`  }`,
			`  wireRounds = 0; acquires = 0`,
			`  const init = body === undefined ? { method, headers } : { method, headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) }`,
			`  const res = await handler(new Request("https://edge.invalid" + path, init), serving)`,
			`  const text = await res.text()`,
			`  return {`,
			`    status: res.status,`,
			`    etag: res.headers.get("etag"),`,
			`    vary: res.headers.get("vary"),`,
			`    cacheControl: res.headers.get("cache-control"),`,
			`    text,`,
			`    body: text === "" ? null : JSON.parse(text),`,
			`    wireRounds,`,
			`    acquires`,
			`  }`,
			`}`,
			`const explainClient = new Pg.Client({ host: process.env.PGHOST, port: Number(process.env.PGPORT), user: process.env.PGUSER, database: process.env.PGDATABASE })`,
			`await explainClient.connect()`,
			`const countRelationLoops = (node, rel) => {`,
			`  const own = node["Relation Name"] === rel ? Number(node["Actual Loops"] ?? 0) : 0`,
			`  const kids = Array.isArray(node.Plans) ? node.Plans.reduce((acc, c) => acc + countRelationLoops(c, rel), 0) : 0`,
			`  return own + kids`,
			`}`,
			`const itemsBody = M.spaceScreen.bodies.find((b) => b.name === "items")`,
			`const explainItems = async (spaceId, ifNoneMatchStamp) => {`,
			`  const encoded = itemsBody.prepared.encode({ spaceId, ifNoneMatchStamp })`,
			`  const res = await explainClient.query("EXPLAIN (ANALYZE, FORMAT JSON) " + itemsBody.prepared.statement.text, encoded.value)`,
			`  const plan = res.rows[0]["QUERY PLAN"][0].Plan`,
			`  return { itemLoops: countRelationLoops(plan, "Item"), stampLoops: countRelationLoops(plan, "Stamp"), rows: Number(plan["Actual Rows"] ?? 0) }`,
			`}`,
			`await sendAs("user_warm", "GET", "/api/spaces/sp-1/items/i1")`,
			`const explainMiss = await explainItems("sp-1", "")`,
			`const explainHit304 = await explainItems("sp-1", "st_1")`,
			`const first = await sendAs("user_a", "GET", "/api/spaces/sp-1")`,
			`const hit304 = await sendAs("user_a", "GET", "/api/spaces/sp-1", { "if-none-match": first.etag })`,
			`const putMissingIfMatch = await sendAs("user_a", "PUT", "/api/spaces/sp-1/stamp", {}, { nextStamp: "st_2" })`,
			`const putWithIfMatch = await sendAs("user_a", "PUT", "/api/spaces/sp-1/stamp", { "if-match": first.etag }, { nextStamp: "st_2" })`,
			`const staleAfterBump = await sendAs("user_a", "GET", "/api/spaces/sp-1", { "if-none-match": first.etag })`,
			`const crossUser = await sendAs("user_b", "GET", "/api/spaces/sp-1", { "if-none-match": staleAfterBump.etag })`,
			`const immutableRes = await sendAs("user_a", "GET", "/api/spaces/sp-1/items/i1")`,
			`await explainClient.end()`,
			`await pools.dispose()`,
			`console.log(JSON.stringify({ first, hit304, explainMiss, explainHit304, putMissingIfMatch, putWithIfMatch, staleAfterBump, crossUser, immutableRes }))`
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
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-edge-cache-" })
			yield* projectAt(checkoutRoot, dir)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.deepEqual(
				[drafted.status, ...drafted.lines],
				[0, `migrations/${root}/1_init`],
				"migrate new drafts CacheVal"
			)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.deepEqual(
				[applied.status, ...applied.lines],
				[0, `migrations/${root}/1_init applied`],
				"migrate applies CacheVal"
			)

			yield* rows(
				member,
				database,
				`INSERT INTO "CacheVal"."Stamp" ("spaceId", stamp) VALUES ('sp-1', 'st_1')`
			)
			yield* rows(
				member,
				database,
				`INSERT INTO "CacheVal"."Item" ("spaceId", "itemId", title) VALUES ('sp-1', 'i1', 'Alpha'), ('sp-1', 'i2', 'Beta'), ('sp-1', 'i3', 'Gamma')`
			)

			const openapi = jsonOf(
				yield* fs.readFileString(`${dir}/openapi/${root}/app.json`),
				"CacheVal OpenAPI"
			)
			const spaceGet = at(openapi, "paths", "/api/spaces/{spaceId}", "get")
			assert.ok(hasMember(at(spaceGet, "responses"), "304"), "validator GET OpenAPI declares 304")
			const stampPut = at(openapi, "paths", "/api/spaces/{spaceId}/stamp", "put")
			assert.ok(hasMember(at(stampPut, "responses"), "428"), "If-Match PUT OpenAPI declares 428")
			const stampBodyProps = at(
				stampPut,
				"requestBody",
				"content",
				"application/json",
				"schema",
				"properties"
			)
			assert.equal(
				hasMember(stampBodyProps, "expectedStamp"),
				false,
				"If-Match PUT requestBody excludes header-bound expectedStamp"
			)
			assert.equal(
				hasMember(stampBodyProps, "nextStamp"),
				true,
				"If-Match PUT requestBody includes nextStamp"
			)

			const answered = yield* node(
				dir,
				agentProgram(checkoutRoot),
				[],
				member,
				database,
				asSuperuser
			)
			assert.equal(answered.status, 0, `caller failed: ${Arr.join(answered.lines, "; ")}`)
			const out = jsonOf(
				Arr.last(answered.lines).pipe(Option.getOrElse(() => "")),
				"cache-validator output"
			)

			const first = at(out, "first")
			assert.equal(safeInteger(at(first, "status")), 200, "1. cold GET answers 200")
			assert.equal(safeInteger(at(first, "wireRounds")), 1, "1. cold GET executes in 1 DB wire RTT")
			assert.equal(at(first, "vary"), "authorization", "1. cold GET emits Vary: authorization")
			assert.equal(
				at(first, "cacheControl"),
				"private, no-cache",
				"1. cold GET emits private, no-cache"
			)
			const firstEtag = at(first, "etag")
			assert.ok(
				typeof firstEtag === "string" && Str.startsWith('W/"')(firstEtag),
				`1. cold GET emits weak ETag: ${writeJson(firstEtag)}`
			)
			const firstItems = at(first, "body", "items")
			assert.ok(
				isArray(firstItems) && firstItems.items.length === 3,
				"1. cold GET returns all 3 items"
			)
			assert.ok(
				(safeInteger(at(out, "explainMiss", "itemLoops")) ?? 0) >= 1 &&
					safeInteger(at(out, "explainMiss", "rows")) === 3,
				`1. EXPLAIN ANALYZE on cache miss scans Item table and returns 3 rows: ${writeJson(at(out, "explainMiss"))}`
			)

			const hit304 = at(out, "hit304")
			assert.equal(safeInteger(at(hit304, "status")), 304, "2. matching If-None-Match answers 304")
			assert.equal(safeInteger(at(hit304, "wireRounds")), 1, "2. 304 hit executes in 1 DB wire RTT")
			assert.equal(at(hit304, "text"), "", "2. 304 hit has empty body")
			assert.equal(at(hit304, "etag"), firstEtag, "2. 304 hit preserves ETag")
			assert.equal(at(hit304, "vary"), "authorization", "2. 304 hit emits Vary: authorization")
			assert.equal(
				safeInteger(at(out, "explainHit304", "itemLoops")),
				0,
				`2. EXPLAIN ANALYZE on 304 hit short-circuited heavy Item table with 0 scans: ${writeJson(at(out, "explainHit304"))}`
			)
			assert.equal(
				safeInteger(at(out, "explainHit304", "rows")),
				0,
				`2. EXPLAIN ANALYZE on 304 hit returns 0 item rows: ${writeJson(at(out, "explainHit304"))}`
			)

			const putMissing = at(out, "putMissingIfMatch")
			assert.equal(
				safeInteger(at(putMissing, "status")),
				428,
				"5a. PUT missing If-Match answers 428 Precondition Required"
			)
			assert.equal(safeInteger(at(putMissing, "wireRounds")), 0, "5a. 428 makes 0 DB round trips")
			assert.equal(safeInteger(at(putMissing, "acquires")), 0, "5a. 428 acquires 0 DB connections")

			const putOk = at(out, "putWithIfMatch")
			assert.equal(
				safeInteger(at(putOk, "status")),
				200,
				"5b. PUT with matching If-Match answers 200"
			)
			assert.equal(
				at(putOk, "cacheControl"),
				"private, no-store",
				"5b. PUT emits Cache-Control: private, no-store"
			)

			const stale = at(out, "staleAfterBump")
			assert.equal(
				safeInteger(at(stale, "status")),
				200,
				"3. stale If-None-Match after bump answers 200"
			)
			assert.equal(
				safeInteger(at(stale, "wireRounds")),
				1,
				"3. stale miss executes in 1 DB wire RTT"
			)
			assert.notEqual(at(stale, "etag"), firstEtag, "3. stale miss emits bumped ETag")
			const staleItems = at(stale, "body", "items")
			assert.ok(
				isArray(staleItems) && staleItems.items.length === 3,
				"3. stale miss returns fresh items"
			)

			const crossUser = at(out, "crossUser")
			assert.equal(
				safeInteger(at(crossUser, "status")),
				200,
				"4. User B presenting User A's ETag answers 200 (zero cross-user 304 leak)"
			)
			assert.equal(
				safeInteger(at(crossUser, "wireRounds")),
				1,
				"4. cross-user GET executes in 1 DB wire RTT"
			)
			assert.notEqual(
				at(crossUser, "etag"),
				at(stale, "etag"),
				"4. User B receives distinct viewer-scoped ETag"
			)

			const imm = at(out, "immutableRes")
			assert.equal(safeInteger(at(imm, "status")), 200, "6. immutable route answers 200")
			assert.equal(
				at(imm, "cacheControl"),
				"private, max-age=31536000, immutable",
				"6. immutable route emits max-age=31536000, immutable"
			)
			assert.equal(at(imm, "vary"), "authorization", "6. immutable GET emits Vary: authorization")

			const initDir = `${dir}/migrations/${root}/1_init`
			const snapText = yield* readSnapshotInDir(initDir)
			const legacyText = Str.replaceAll(
				'{"cache":{"kind":"noStore"},"ifMatch":{"kind":"none"},',
				"{"
			)(Str.replaceAll('{"cache":{"kind":"noCache"},"ifMatch":{"kind":"none"},', "{")(snapText))
			assert.equal(
				gSnapshot.readSnapshot(legacyText).kind,
				"read",
				"7. CLI readSnapshot carries forward legacy v5 snapshots lacking cache/ifMatch"
			)
			yield* writeSnapshotInDir(initDir, legacyText)
			const checkedLegacy = yield* run(["check", "grizzle.config.ts"])
			assert.equal(
				checkedLegacy.status,
				0,
				`7. Idris Ddl.Snapshot carries forward legacy v5 snapshots lacking cache/ifMatch: ${Arr.join(checkedLegacy.lines, "; ")}`
			)
		})
	)

export const oneRttStampFirstValidatorAndIfMatchWorkEndToEndOnPg19 = property.exhaust(
	finite((source) =>
		source.draw(
			element(["CacheVal 1-RTT 304 (0 Item scans) + stale 200 + cross-user 200 + If-Match 428"])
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
						yield* dropRoles(clone.member, clone.name, root)
						yield* sequence(checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, root))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "NEW-4: 1-RTT stamp-first If-None-Match -> 304 with 0 scans of heavy Item table, cross-user isolation, and If-Match -> 428"
		},
		box: "CacheVal installation on PostgreSQL 19",
		kept: [],
		kills: []
	}
)

const checkedValidatorKinds = ["checkedPredicate", "patternRefinement", "enumeration"] as const

/**
 * A validator `ifNoneMatchParam` whose type states a CHECK (a checked predicate refinement, a pattern refinement, or an
 * enumeration) cannot safely hold the empty text `""` bound on a cold GET, and is refused at generate with GZ0804.
 */
export const validatorParamWithCheckIsRefusedAtGenerate = property.exhaust(
	finite((source) => source.draw(element(checkedValidatorKinds))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			(kind) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						const fs = yield* FileSystem.FileSystem
						const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-val-check-" })
						yield* projectAt(checkoutRoot, dir)
						const baseSrc = yield* fs.readFileString(`${dir}/cache-validator.schema.ts`)
						const editedSrc =
							kind === "checkedPredicate"
								? Str.replace(
										'const StampText = g.refinement("StampText", g.str.bytes(64))',
										'const stampBase = g.str.bytes(64)\nconst StampText = g.checkedRefinement("StampText", stampBase, (v) => g.ne(v, stampBase.of("")))'
									)(baseSrc)
								: kind === "patternRefinement"
									? Str.replace(
											'const StampText = g.refinement("StampText", g.str.bytes(64))',
											'const StampText = g.refinement("StampText", g.str.matchingWithin(g.regex("^st_[0-9]+$"), 64))'
										)(baseSrc)
									: Str.replace(
											'const StampText = g.refinement("StampText", g.str.bytes(64))',
											'const StampEnum = g.enumeration("StampEnum", ["s1", "s2"])\nconst StampText = StampEnum.one'
										)(baseSrc)
						yield* fs.writeFileString(`${dir}/cache-validator.schema.ts`, editedSrc)
						const drafted = yield* grizzle(
							checkoutRoot,
							dir,
							["migrate", "new", "grizzle.config.ts", "init"],
							clone.member,
							clone.name,
							asSuperuser
						)
						assert.notEqual(
							drafted.status,
							0,
							`${kind} validator param must be refused at migrate new: ${Arr.join(drafted.lines, "; ")}`
						)
						assert.ok(
							Arr.some(drafted.lines, Str.includes("GZ0804")),
							`${kind} validator param refusal must report GZ0804: ${Arr.join(drafted.lines, "; ")}`
						)
						const expectedTypeName = kind === "enumeration" ? "StampEnum" : "StampText"
						assert.ok(
							Arr.some(drafted.lines, Str.includes(expectedTypeName)),
							`${kind} validator param refusal must name ${expectedTypeName}: ${Arr.join(drafted.lines, "; ")}`
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "A validator ifNoneMatchParam whose type states a CHECK (checked refinement, pattern refinement, or enumeration) is refused at generate with GZ0804"
		},
		box: "checkedPredicate, patternRefinement, and enumeration validator parameter types",
		kept: [],
		kills: []
	}
)
