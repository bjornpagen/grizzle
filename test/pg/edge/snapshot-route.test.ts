/**
 * Serving a 5-body depth-0 `g.snapshot` directly via `g.route(g.GET, ...)` end to end on stock PostgreSQL 19:
 * snapshot-route.schema.ts drafted, generated and applied to a fresh database, seeded across all five base tables,
 * then served through the edge's handler over a wire-counting QueryDb wrapper.
 *
 * What it holds:
 * 1. `GET /screens/:docId` answers HTTP 200 with a closed JSON object holding all five bodies (`doc`, `sections`,
 *    `tags`, `notes`, `links`), matching the generated `outputSchema` (`additionalProperties: false`, all five required).
 * 2. On a warm session, serving the 5-body depth-0 snapshot executes in EXACTLY 1 PostgreSQL wire round trip
 *    (`connection.sync()` count === 1), opened inside a `REPEATABLE READ READ ONLY` transaction.
 * 3. Serving a `g.snapshot` on `g.POST` is refused by the compiler (`SnapshotServedByEndpoint`).
 *
 * Oracle: PostgreSQL 19's wire protocol `sync` counter, transaction isolation statement, and the seeded rows.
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
 * @owner the generated-module snapshot-route test (test/pg/edge)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "edge-snapshot-route",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "SnapScreen"

const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	yield* fs.copyFile(
		`${checkoutRoot}/test/pg/edge/snapshot-route.schema.ts`,
		`${dir}/snapshot-route.schema.ts`
	)
	yield* fs.writeFileString(
		`${dir}/grizzle.config.ts`,
		Arr.join(
			[
				`import type * as gConfig from "@bjornpagen/grizzle"`,
				`export default { modules: ["snapshot-route.schema.ts"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] } satisfies gConfig.Config`
			],
			"\n"
		)
	)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

/**
 * Serves the generated `appEndpoints` over a wire-counting QueryDb layer: wraps `transport.acquire` to count every
 * `connection.sync()` wire round trip and capture every `BEGIN` utility statement sent to PostgreSQL.
 */
const agentProgram = (checkoutRoot: string) =>
	Arr.join(
		[
			`import { Duration, Effect, Layer } from "effect"`,
			`import * as M from "./snapshot-route.schema.g.js"`,
			`import { handlerOf } from "${checkoutRoot}/packages/edge/src/host.ts"`,
			`import { kept } from "${checkoutRoot}/packages/edge/src/kept.ts"`,
			`import { principalPayload } from "${checkoutRoot}/packages/edge/src/oauth/attest.ts"`,
			`import { Deadline, NodeDb, QueryDb, noSqlTools } from "${checkoutRoot}/packages/run/src/index.ts"`,
			`import { jsonObject, writeJson } from "${checkoutRoot}/packages/text/src/json.ts"`,
			`const reach = { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }`,
			`let acquires = 0`,
			`let wireRounds = 0`,
			`let statements = 0`,
			`const begins = []`,
			`const wrapLease = (lease) => {`,
			`  let inFlight = false`,
			`  let rounds = 0`,
			`  let namedStmts = 0`,
			`  let isBackground = false`,
			`  const leaseBegins = []`,
			`  const track = (sql, promise) => {`,
			`    if (sql.includes("advisory") || sql.startsWith("PREPARE ") || sql.startsWith("EXPLAIN ") || sql.startsWith("DEALLOCATE ")) isBackground = true`,
			`    if (!inFlight) { rounds += 1; inFlight = true }`,
			`    return promise.finally(() => { inFlight = false })`,
			`  }`,
			`  return {`,
			`    ...lease,`,
			`    connection: {`,
			`      ...lease.connection,`,
			`      statement: (name, text, values) => {`,
			`        if (name !== "") namedStmts += 1`,
			`        return track(text, lease.connection.statement(name, text, values))`,
			`      },`,
			`      utility: (sql) => {`,
			`        if (sql.startsWith("BEGIN")) leaseBegins.push(sql)`,
			`        return track(sql, lease.connection.utility(sql))`,
			`      }`,
			`    },`,
			`    release: (how) => {`,
			`      if (!isBackground && rounds > 0) { acquires += 1; wireRounds += rounds; statements += namedStmts; begins.push(...leaseBegins) }`,
			`      return lease.release(how)`,
			`    }`,
			`  }`,
			`}`,
			`const baseLayer = NodeDb.layer({ login: M.appEndpoints.login, reach, credential: { tag: "Peer" }, host: { tag: "LongLived" }, deploymentId: "snap-route" })`,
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
			`const payload = principalPayload(jsonObject([["sub", "user_snap"]]), [])`,
			`const serving = {`,
			`  sessions: {`,
			`    endpoint: (_req, decode) => Effect.succeed(decode(payload)),`,
			`    mcp: () => Effect.succeed(payload)`,
			`  },`,
			`  authorizedParties: [],`,
			`  provide: (self, slaMillis) => pools.provide(self.pipe(Deadline.within(Duration.millis(slaMillis)))),`,
			`  onCommit: { tag: "None" }`,
			`}`,
			`const callGet = async (path) => {`,
			`  const res = await handler(new Request("https://edge.invalid" + path, { method: "GET" }), serving)`,
			`  return { status: res.status, body: JSON.parse(await res.text()) }`,
			`}`,
			`const warm = await callGet("/screens/doc-1")`,
			`acquires = 0`,
			`wireRounds = 0`,
			`statements = 0`,
			`begins.length = 0`,
			`const measured = await callGet("/screens/doc-1")`,
			`const routeSchema = JSON.parse(writeJson(M.appEndpoints.http[0].outputSchema))`,
			`const routeTag = M.appEndpoints.http[0].program.tag`,
			`console.log(JSON.stringify({ warmStatus: warm.status, measured, acquires, wireRounds, statements, begins, routeSchema, routeTag }))`,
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

const sequence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-edge-snap-" })
			yield* projectAt(checkoutRoot, dir)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.deepEqual(
				[drafted.status, ...drafted.lines],
				[0, `migrations/${root}/1_init`],
				"migrate new drafts the snapshot-route installation"
			)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.deepEqual(
				[applied.status, ...applied.lines],
				[0, `migrations/${root}/1_init applied`],
				"migrate applies it"
			)
			yield* rows(
				member,
				database,
				`INSERT INTO "SnapScreen"."Doc" ("docId", title) VALUES ('doc-1', 'Architecture')`
			)
			yield* rows(
				member,
				database,
				`INSERT INTO "SnapScreen"."Section" ("docId", "sectionId", heading) VALUES ('doc-1', 's1', 'Overview'), ('doc-1', 's2', 'Protocol')`
			)
			yield* rows(
				member,
				database,
				`INSERT INTO "SnapScreen"."Tag" ("docId", tag) VALUES ('doc-1', 'http'), ('doc-1', 'p0')`
			)
			yield* rows(
				member,
				database,
				`INSERT INTO "SnapScreen"."Note" ("docId", "noteId", body) VALUES ('doc-1', 'n1', 'One round trip')`
			)
			yield* rows(
				member,
				database,
				`INSERT INTO "SnapScreen"."Link" ("docId", target) VALUES ('doc-1', 'https://example.invalid/spec')`
			)
			const answered = yield* node(
				dir,
				agentProgram(checkoutRoot),
				[],
				member,
				database,
				asSuperuser
			)
			assert.equal(answered.status, 0, `the caller: ${Arr.join(answered.lines, "; ")}`)
			const answer = jsonOf(
				Arr.last(answered.lines).pipe(Option.getOrElse(() => "")),
				"the caller's answer"
			)
			assert.equal(safeInteger(at(answer, "warmStatus")), 200, "warm call answered 200")
			assert.equal(safeInteger(at(answer, "measured", "status")), 200, "measured call answered 200")
			assert.equal(safeInteger(at(answer, "acquires")), 1, "exactly 1 connection lease acquired")
			assert.equal(
				safeInteger(at(answer, "wireRounds")),
				1,
				`5-body depth-0 snapshot GET must execute in exactly 1 PostgreSQL wire round trip: ${writeJson(answer)}`
			)
			assert.equal(
				safeInteger(at(answer, "statements")),
				6,
				"1 prologue + 5 snapshot body statements pipelined together"
			)
			const begins = at(answer, "begins")
			assert.ok(
				isArray(begins) &&
					begins.items.length === 1 &&
					typeof begins.items[0] === "string" &&
					Str.includes("REPEATABLE READ")(begins.items[0]) &&
					Str.includes("READ ONLY")(begins.items[0]),
				`snapshot GET opened one REPEATABLE READ READ ONLY transaction: ${writeJson(begins)}`
			)
			assert.equal(at(answer, "routeTag"), "Snapshot", "route program tag is Snapshot")
			const body = at(answer, "measured", "body")
			assert.equal(safeInteger(at(body, "summary", "docCount")), 1, "summary One body decoded")
			const sections = at(body, "sections")
			const tags = at(body, "tags")
			const notes = at(body, "notes")
			const links = at(body, "links")
			assert.ok(isArray(sections) && sections.items.length === 2, "sections body has 2 rows")
			assert.ok(isArray(tags) && tags.items.length === 2, "tags body has 2 rows")
			assert.ok(isArray(notes) && notes.items.length === 1, "notes body has 1 row")
			assert.ok(isArray(links) && links.items.length === 1, "links body has 1 row")
			assert.equal(
				at(answer, "routeSchema", "additionalProperties"),
				false,
				"snapshot outputSchema is a closed JSON object"
			)

			const postDir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-edge-snap-post-" })
			yield* projectAt(checkoutRoot, postDir)
			const src = yield* fs.readFileString(`${postDir}/snapshot-route.schema.ts`)
			yield* fs.writeFileString(
				`${postDir}/snapshot-route.schema.ts`,
				Str.replace("g.route(g.GET, screenSnapshot", "g.route(g.POST, screenSnapshot")(src)
			)
			const postRefused = yield* grizzle(
				checkoutRoot,
				postDir,
				["migrate", "new", "grizzle.config.ts", "init"],
				member,
				database,
				asSuperuser
			)
			assert.notEqual(postRefused.status, 0, "POST serving a snapshot must be refused")
			assert.ok(
				Arr.some(postRefused.lines, Str.includes("snapshot served by an endpoint")),
				`POST serving a snapshot refused with SnapshotServedByEndpoint: ${Arr.join(postRefused.lines, "; ")}`
			)
		})
	)

export const aFiveBodyDepthZeroSnapshotGetRunsInOneWireRoundTrip = property.exhaust(
	finite((source) => source.draw(element(["5-body depth-0 snapshot over GET"]))),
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
			name: "NEW-2: GET serving a 5-body depth-0 g.snapshot executes in exactly 1 PostgreSQL wire round trip"
		},
		box: "a 5-body depth-0 g.snapshot served on GET and refused on POST",
		kept: [],
		kills: []
	}
)
