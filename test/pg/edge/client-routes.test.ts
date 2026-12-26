/**
 * End-to-end PG19 proof integrating the browser-safe HTTP client (`Grizzle.Emit.Client`, NEW-5) with every
 * `canon-http-routes` capability (NEW-1, NEW-2, NEW-4) against a live mounted Worker (`gEdge.mount`) and a wire-RTT
 * instrumented edge host:
 * 1. `GET` `g.snapshot` (`spaceOverview`): multi-body `One` (`docCount: bigint`) + `Many` (`docs`, `tags`) in 1 wire RTT;
 * 2. `GET` with required + defaulted query parameters (`searchDocs`): `queryDefaultUse` omits query params (server
 *    applies defaults), `queryValue(...)` serializes with `encodeURIComponent`, query params excluded from body;
 * 3. `GET` validator route (`spaceScreen`): `ifNoneMatchStamp` excluded from typed input; cold `200` returns weak `ETag`
 *    + `Cache-Control: private, no-cache`; warm `withIfNoneMatch(etag)` returns typed `304 NotModified` with `ETag` &
 *    `Cache-Control` (never decoding empty body) in 1 wire RTT; after stamp bump, stale `If-None-Match` returns `200`;
 * 4. `POST` returning `201 Created` (`createDoc`) with path param omitted from JSON body;
 * 5. `PUT` with `If-Match` + `g.expectedRefusal(..., 412)` (`bumpStamp`): `ifMatchAbsent` -> `428 PreconditionRequired`
 *    (0 DB calls), `ifMatchStamp("stale")` -> `412 ExpectedRefusal` (`staleStamp`), `ifMatchEtag(etag)` -> `200 Ok`;
 * 6. `PATCH` returning `202 Accepted` (`patchDoc`) with JSON body excluding path params;
 * 7. `DELETE` fully path-bound (`deleteDoc`, `bodyMode: "emptyOrJson"`) returning `204 No Content`: 0-byte request body,
 *    no `Content-Type` header, 0-byte 204 response decoded to `{ tag: "NoContent" }` without calling `JSON.parse`;
 * 8. `GET` immutable (`getRevision`): `Cache-Control: private, max-age=31536000, immutable`;
 * 9. Pure browser DOM strict `tsc --noEmit` (`lib: ["es2022", "dom"]`, `types: []`, `isolatedDeclarations`,
 *    `erasableSyntaxOnly`, `exactOptionalPropertyTypes`) with 0 `import` statements on the generated client file.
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
import { Array as Arr, Effect, FileSystem, Option, Stream, String as Str } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { asSuperuser, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of a blank database may take.
 *
 * @limitKind provisional
 * @owner the browser-safe HTTP client + routes PG19 test (test/pg/edge/client-routes.test.ts)
 * @unit milliseconds of CPU
 * @scope one template build of a blank database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const blankDb = Template.database({
	declaredIn: import.meta,
	name: "edge-http-client-routes",
	content: "a blank database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "ClientRoutes"

const forbiddenTokens: ReadonlyArray<string> = [
	"import ",
	"node:",
	"@bjornpagen/grizzle-run",
	"@bjornpagen/grizzle-edge",
	"@bjornpagen/grizzle/run",
	"@bjornpagen/grizzle/edge",
	'from "pg"',
	"from 'pg'",
	'from "effect"',
	"from 'effect'",
	"Buffer.",
	"process."
]

const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	yield* fs.copyFile(
		`${checkoutRoot}/test/pg/edge/client-routes.schema.ts`,
		`${dir}/client-routes.schema.ts`
	)
	yield* fs.writeFileString(
		`${dir}/grizzle.config.ts`,
		Arr.join(
			[
				`import type * as gConfig from "@bjornpagen/grizzle"`,
				`export default { modules: ["client-routes.schema.ts"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] } satisfies gConfig.Config`
			],
			"\n"
		)
	)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

/** Pure browser strict DOM `tsc --noEmit` check on the generated client file. */
const browserTypecheck = (checkoutRoot: string, dir: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
		const tsconfig = `${dir}/tsconfig.browser.json`
		yield* fs.writeFileString(
			tsconfig,
			JSON.stringify({
				compilerOptions: {
					target: "es2022",
					lib: ["es2022", "dom"],
					module: "esnext",
					moduleResolution: "bundler",
					types: [],
					declaration: true,
					emitDeclarationOnly: true,
					rootDir: `clients/${root}`,
					outDir: "browser-dts",
					strict: true,
					exactOptionalPropertyTypes: true,
					noUncheckedIndexedAccess: true,
					noImplicitOverride: true,
					noImplicitReturns: true,
					noPropertyAccessFromIndexSignature: true,
					noUnusedLocals: true,
					noUnusedParameters: true,
					noFallthroughCasesInSwitch: true,
					isolatedDeclarations: true,
					erasableSyntaxOnly: true,
					verbatimModuleSyntax: true,
					skipLibCheck: false
				},
				files: [`clients/${root}/app.client.g.ts`]
			})
		)
		const handle = yield* spawner.spawn(
			ChildProcess.make(`${checkoutRoot}/node_modules/.bin/tsc`, ["-p", tsconfig], {
				cwd: dir,
				stdin: "ignore"
			})
		)
		const [status, stdout, stderr] = yield* Effect.all(
			[
				handle.exitCode,
				handle.stdout.pipe(Stream.decodeText, Stream.mkString),
				handle.stderr.pipe(Stream.decodeText, Stream.mkString)
			],
			{ concurrency: "unbounded" }
		).pipe(Effect.orDie)
		assert.equal(Number(status), 0, `pure browser tsc --noEmit failed:\n${stdout}\n${stderr}`)
	})

const hostRunner = (checkoutRoot: string) =>
	Arr.join(
		[
			`import { Duration, Effect, Layer, Redacted } from "effect"`,
			`import { Jwk, Jws } from "effect/jose"`,
			`import * as M from "./client-routes.schema.g.js"`,
			`import * as Client from "./clients/${root}/app.client.g.ts"`,
			`import { clerkCrypto } from "${checkoutRoot}/packages/edge/src/clerk.ts"`,
			`import { handlerOf } from "${checkoutRoot}/packages/edge/src/host.ts"`,
			`import { kept } from "${checkoutRoot}/packages/edge/src/kept.ts"`,
			`import { mount } from "${checkoutRoot}/packages/edge/src/mount.ts"`,
			`import { principalPayload } from "${checkoutRoot}/packages/edge/src/oauth/attest.ts"`,
			`import { Deadline, NodeDb, QueryDb, noSqlTools } from "${checkoutRoot}/packages/run/src/index.ts"`,
			`import { jsonObject } from "${checkoutRoot}/packages/text/src/json.ts"`,
			`const issuer = "https://clerk.client-routes.example"`,
			`const origin = "https://app.client-routes.example"`,
			`const farFuture = 2 ** 40`,
			`const pair = await Effect.runPromise(Jwk.generateKeyPair({ algorithm: "RS256", kid: "k1", modulusLength: 2048 }).pipe(Effect.provide(clerkCrypto)))`,
			`const pub = await Effect.runPromise(Jwk.importPublic(pair.publicKey, "RS256").pipe(Effect.provide(clerkCrypto)))`,
			`const priv = await Effect.runPromise(Jwk.importPrivate(pair.privateKey, "RS256").pipe(Effect.provide(clerkCrypto)))`,
			`const pem = await Effect.runPromise(Jwk.exportSpki(pub, { format: "pem" }).pipe(Effect.provide(clerkCrypto)))`,
			`const jwt = Redacted.value(await Effect.runPromise(Jws.sign(new TextEncoder().encode(JSON.stringify({ azp: origin, exp: farFuture, iat: 0, iss: issuer, nbf: 0, sid: "sess_1", sts: "active", sub: "user_1", v: 2 })), priv, { typ: "JWT" }).pipe(Effect.provide(clerkCrypto))))`,
			`const reach = { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }`,
			`const mounted = mount({`,
			`  modules: [M.appEndpoints],`,
			`  clerk: { issuer, jwtKey: () => pem, authorizedParties: [origin], tokenLifetimeSeconds: farFuture, backend: { tag: "Api", apiUrl: "https://api.clerk.example", secretKey: () => "sk_test", organizations: [] } },`,
			`  mcp: { tag: "Unserved" },`,
			`  onCommit: { tag: "None" },`,
			`  denWake: { tag: "None" },`,
			`  kind: "node",`,
			`  host: { env: {}, reach, credential: { tag: "Peer" }, deploymentId: "client-routes-e2e", sqlTools: [] }`,
			`})`,
			`const recorded = []`,
			`let responseBodyTouched = false`,
			`let clientJsonParseCalled = false`,
			`const origJsonParse = JSON.parse`,
			`let spyClientResponse = false`,
			`const client = Client.createClient({`,
			`  baseUrl: origin,`,
			`  fetch: async (input, init) => {`,
			`    const req = new Request(input, init)`,
			`    const reqBody = await req.clone().text()`,
			`    recorded.push({`,
			`      method: req.method,`,
			`      url: req.url,`,
			`      contentType: req.headers.get("content-type"),`,
			`      ifNoneMatch: req.headers.get("if-none-match"),`,
			`      ifMatch: req.headers.get("if-match"),`,
			`      body: reqBody`,
			`    })`,
			`    const res = await mounted.fetch(req)`,
			`    if (spyClientResponse) {`,
			`      const origText = res.text.bind(res)`,
			`      const origJson = res.json.bind(res)`,
			`      res.text = () => { responseBodyTouched = true; return origText() }`,
			`      res.json = () => { responseBodyTouched = true; return origJson() }`,
			`      JSON.parse = (...args) => { clientJsonParseCalled = true; return origJsonParse(...args) }`,
			`    }`,
			`    return res`,
			`  },`,
			`  headers: () => ({ authorization: "Bearer " + jwt })`,
			`})`,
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
			`const baseLayer = NodeDb.layer({ login: M.appEndpoints.login, reach, credential: { tag: "Peer" }, host: { tag: "LongLived" }, deploymentId: "client-routes-rtt" })`,
			`const dbTag = QueryDb.of(M.appEndpoints.login.name)`,
			`const countedLayer = Layer.effect(dbTag, Effect.map(dbTag, (session) => ({`,
			`  ...session,`,
			`  transport: {`,
			`    ...session.transport,`,
			`    acquire: Effect.map(session.transport.acquire, wrapLease),`,
			`    acquireFresh: Effect.map(session.transport.acquireFresh, wrapLease)`,
			`  }`,
			`}))).pipe(Layer.provide(baseLayer))`,
			`const rttPools = kept(Layer.merge(countedLayer, noSqlTools))`,
			`const rttHandler = handlerOf([M.appEndpoints], {}, { authorizationServer: "https://clerk.invalid", endpoints: {} })`,
			`const rttPayload = principalPayload(jsonObject([["sub", "user_1"]]), [])`,
			`const rttServing = {`,
			`  sessions: {`,
			`    endpoint: (_req, decode) => Effect.succeed(decode(rttPayload)),`,
			`    mcp: () => Effect.succeed(rttPayload)`,
			`  },`,
			`  authorizedParties: [],`,
			`  provide: (self, slaMillis) => rttPools.provide(self.pipe(Deadline.within(Duration.millis(slaMillis)))),`,
			`  onCommit: { tag: "None" }`,
			`}`,
			`const rttClient = Client.createClient({`,
			`  baseUrl: origin,`,
			`  fetch: (input, init) => rttHandler(new Request(input, init), rttServing),`,
			`  headers: () => ({})`,
			`})`,
			`try {`,
			`  // Warm RTT connection pool`,
			`  await rttClient.getRevision({ revId: "rev-1" }, Client.noHeaders)`,
			`  // 4. POST returning 201 Created`,
			`  const created = await client.createDoc({ spaceId: "sp-1", docId: "doc-1", title: "Spec v1", status: "draft", archived: false }, Client.noHeaders)`,
			`  const createReq = recorded[recorded.length - 1]`,
			`  // 1. GET g.snapshot (spaceOverview) over mounted Worker + 1 wire RTT verification`,
			`  const overview = await client.spaceOverview({ spaceId: "sp-1" }, Client.noHeaders)`,
			`  wireRounds = 0; acquires = 0`,
			`  const overviewRttRes = await rttClient.spaceOverview({ spaceId: "sp-1" }, Client.noHeaders)`,
			`  const overviewWireRounds = wireRounds`,
			`  const overviewAcquires = acquires`,
			`  // 2. GET with required + defaulted query params (Default vs Value)`,
			`  const searchDefault = await client.searchDocs({ spaceId: "sp-1", status: Client.queryDefaultUse, archived: Client.queryDefaultUse }, Client.noHeaders)`,
			`  const searchDefaultReq = recorded[recorded.length - 1]`,
			`  // 6. PATCH returning 202 Accepted with JSON body`,
			`  const patched = await client.patchDoc({ spaceId: "sp-1", docId: "doc-1", title: "Spec v2", status: "published", archived: true }, Client.noHeaders)`,
			`  const patchReq = recorded[recorded.length - 1]`,
			`  // Query with explicit Value overrides`,
			`  const searchValue = await client.searchDocs({ spaceId: "sp-1", status: Client.queryValue("published"), archived: Client.queryValue(true) }, Client.noHeaders)`,
			`  const searchValueReq = recorded[recorded.length - 1]`,
			`  // 3. GET validator route: cold 200 -> warm 304 NotModified -> bump -> stale 200`,
			`  const screenCold = await client.spaceScreen({ spaceId: "sp-1" }, Client.noHeaders)`,
			`  const screenColdReq = recorded[recorded.length - 1]`,
			`  const coldEtag = screenCold.tag === "Ok" ? screenCold.etag : Client.noEtag`,
			`  responseBodyTouched = false; clientJsonParseCalled = false; spyClientResponse = true`,
			`  let screenWarm304`,
			`  try {`,
			`    screenWarm304 = await client.spaceScreen({ spaceId: "sp-1" }, Client.withIfNoneMatch(coldEtag))`,
			`  } finally {`,
			`    spyClientResponse = false; JSON.parse = origJsonParse`,
			`  }`,
			`  const warm304TouchedBody = responseBodyTouched || clientJsonParseCalled`,
			`  const screenWarmReq = recorded[recorded.length - 1]`,
			`  // 5. PUT with If-Match (and 412 ExpectedRefusal): missing -> 428, stale -> 412, matching -> 200`,
			`  wireRounds = 0; acquires = 0`,
			`  const bumpMissing428Rtt = await rttClient.bumpStamp({ spaceId: "sp-1", expectedStamp: Client.ifMatchAbsent, nextStamp: "st_2" }, Client.noHeaders)`,
			`  const bump428WireRounds = wireRounds`,
			`  const bumpMissing428 = await client.bumpStamp({ spaceId: "sp-1", expectedStamp: Client.ifMatchAbsent, nextStamp: "st_2" }, Client.noHeaders)`,
			`  const bump428Req = recorded[recorded.length - 1]`,
			`  const bumpStale412 = await client.bumpStamp({ spaceId: "sp-1", expectedStamp: Client.ifMatchStamp("wrong_stamp"), nextStamp: "st_2" }, Client.noHeaders)`,
			`  const bump412Req = recorded[recorded.length - 1]`,
			`  const bumpMatch200 = await client.bumpStamp({ spaceId: "sp-1", expectedStamp: Client.ifMatchEtag(coldEtag), nextStamp: "st_2" }, Client.noHeaders)`,
			`  const bump200Req = recorded[recorded.length - 1]`,
			`  // Item 39: lossless If-Match stamp round-trip across empty, quoted, W/-prefixed, whitespace, and non-Latin-1 stamps`,
			`  const bumpToEmpty = await client.bumpStamp({ spaceId: "sp-1", expectedStamp: Client.ifMatchStamp("st_2"), nextStamp: "" }, Client.noHeaders)`,
			`  const bumpFromEmpty = await client.bumpStamp({ spaceId: "sp-1", expectedStamp: Client.ifMatchStamp(""), nextStamp: "\\"v1\\"" }, Client.noHeaders)`,
			`  const bumpFromQuoted = await client.bumpStamp({ spaceId: "sp-1", expectedStamp: Client.ifMatchStamp("\\"v1\\""), nextStamp: "W/x" }, Client.noHeaders)`,
			`  const bumpFromWeak = await client.bumpStamp({ spaceId: "sp-1", expectedStamp: Client.ifMatchStamp("W/x"), nextStamp: " a " }, Client.noHeaders)`,
			`  const bumpFromSpaces = await client.bumpStamp({ spaceId: "sp-1", expectedStamp: Client.ifMatchStamp(" a "), nextStamp: "st_€" }, Client.noHeaders)`,
			`  const screenEuroCold = await client.spaceScreen({ spaceId: "sp-1" }, Client.noHeaders)`,
			`  const screenEuroWarm = await client.spaceScreen({ spaceId: "sp-1" }, Client.withIfNoneMatch(screenEuroCold.tag === "Ok" ? screenEuroCold.etag : Client.noEtag))`,
			`  const bumpFromEuro = await client.bumpStamp({ spaceId: "sp-1", expectedStamp: Client.ifMatchStamp("st_€"), nextStamp: "st_2" }, Client.noHeaders)`,
			`  // Validator after bump -> 200 with new ETag`,
			`  const screenAfterBump = await client.spaceScreen({ spaceId: "sp-1" }, Client.withIfNoneMatch(coldEtag))`,
			`  // 7. DELETE fully path-bound returning 204 No Content (0-byte request + 0-byte response, never JSON.parse or response.text/json)`,
			`  responseBodyTouched = false; clientJsonParseCalled = false; spyClientResponse = true`,
			`  let deleted`,
			`  try {`,
			`    deleted = await client.deleteDoc({ spaceId: "sp-1", docId: "doc-1" }, Client.noHeaders)`,
			`  } finally {`,
			`    spyClientResponse = false; JSON.parse = origJsonParse`,
			`  }`,
			`  const delete204TouchedBody = responseBodyTouched || clientJsonParseCalled`,
			`  const deleteReq = recorded[recorded.length - 1]`,
			`  const overviewAfterDelete = await client.spaceOverview({ spaceId: "sp-1" }, Client.noHeaders)`,
			`  // 8. GET immutable`,
			`  const immutableRes = await client.getRevision({ revId: "rev-1" }, Client.noHeaders)`,
			`  // Query percent-encoding check via pure buildPath`,
			`  const encodedQueryPath = Client.routeCodecs.searchDocs.buildPath({ spaceId: "sp/1 & 2", status: Client.queryValue("a=b&c 3"), archived: Client.queryDefaultUse })`,
			`  // Reviewer H 18/19/20: browser fetch receiver, dot segments, and lone surrogates refused without network I/O`,
			`  const sentCountBeforeRefusals = recorded.length`,
			`  const dotSingle = await client.getRevision({ revId: "." }, Client.noHeaders)`,
			`  const dotDouble = await client.getRevision({ revId: ".." }, Client.noHeaders)`,
			`  const surrogatePath = await client.getRevision({ revId: "bad\\ud800" }, Client.noHeaders)`,
			`  const surrogateQuery = await client.searchDocs({ spaceId: "sp-1", status: Client.queryValue("bad\\udfff"), archived: Client.queryDefaultUse }, Client.noHeaders)`,
			`  const surrogateBody = await client.createDoc({ spaceId: "sp-1", docId: "doc-s", title: "bad\\ud800", status: "draft", archived: false }, Client.noHeaders)`,
			`  const surrogateHeader = await client.bumpStamp({ spaceId: "sp-1", expectedStamp: Client.ifMatchStamp("bad\\ud800"), nextStamp: "st_3" }, Client.noHeaders)`,
			`  const nonLatinIfMatchEtag = await client.bumpStamp({ spaceId: "sp-1", expectedStamp: Client.ifMatchEtag({ tag: "Etag", value: "st_€" }), nextStamp: "st_3" }, Client.noHeaders)`,
			`  const crlfIfMatchEtag = await client.bumpStamp({ spaceId: "sp-1", expectedStamp: Client.ifMatchEtag({ tag: "Etag", value: "st\\n1" }), nextStamp: "st_3" }, Client.noHeaders)`,
			`  // Item 40: leading empty path segment with baseUrl: "" must refuse as InputRefused before fetch (never //rest)`,
			`  const sameOriginUrls = []`,
			`  const sameOriginClient = Client.createClient({`,
			`    baseUrl: "",`,
			`    headers: () => ({ authorization: "Bearer secret" }),`,
			`    fetch: async (input, init) => { sameOriginUrls.push(String(input)); return new Response("{}", { status: 200 }) }`,
			`  })`,
			`  const emptyLeadingSeg = await sameOriginClient.getRevisionBySlug({ revId: "" }, Client.noHeaders)`,
			`  const sameOriginFetchCount = sameOriginUrls.length`,
			`  const nonEmptyLeadingPath = Client.routeCodecs.getRevisionBySlug.buildPath({ revId: "rev-1" })`,
			`  const emptyInnerPath = Client.routeCodecs.spaceOverview.buildPath({ spaceId: "" })`,
			`  const sentCountAfterRefusals = recorded.length`,
			`  const slugLiveRes = await client.getRevisionBySlug({ revId: "rev-1" }, Client.noHeaders)`,
			`  const replacer = (_k, v) => typeof v === "bigint" ? v.toString() + "n" : v instanceof Uint8Array ? Array.from(v) : v`,
			`  console.log(JSON.stringify({`,
			`    routes: Client.routes,`,
			`    encodedQueryPath,`,
			`    sentCountBeforeRefusals, sentCountAfterRefusals,`,
			`    dotSingle, dotDouble, surrogatePath, surrogateQuery, surrogateBody, surrogateHeader,`,
			`    nonLatinIfMatchEtag, crlfIfMatchEtag,`,
			`    emptyLeadingSeg, sameOriginFetchCount, nonEmptyLeadingPath, emptyInnerPath, slugLiveRes,`,
			`    bumpToEmpty, bumpFromEmpty, bumpFromQuoted, bumpFromWeak, bumpFromSpaces, screenEuroCold, screenEuroWarm, bumpFromEuro,`,
			`    created, createReq,`,
			`    overview, overviewRttOk: overviewRttRes.tag === "Ok", overviewWireRounds, overviewAcquires,`,
			`    searchDefault, searchDefaultReq,`,
			`    patched, patchReq,`,
			`    searchValue, searchValueReq,`,
			`    screenCold, screenColdReq,`,
			`    screenWarm304, screenWarmReq, warm304TouchedBody,`,
			`    bumpMissing428Rtt, bump428WireRounds,`,
			`    bumpMissing428, bump428Req,`,
			`    bumpStale412, bump412Req,`,
			`    bumpMatch200, bump200Req,`,
			`    screenAfterBump,`,
			`    deleted, deleteReq, delete204TouchedBody,`,
			`    overviewAfterDelete,`,
			`    immutableRes`,
			`  }, replacer))`,
			`} finally {`,
			`  await rttPools.dispose()`,
			`  await mounted.dispose()`,
			`}`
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

const sequence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-edge-client-routes-" })
			yield* projectAt(checkoutRoot, dir)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)

			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)

			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)

			const checked = yield* run(["check", "grizzle.config.ts"])
			assert.equal(checked.status, 0, `check: ${Arr.join(checked.lines, "; ")}`)

			const clientPath = `${dir}/clients/${root}/app.client.g.ts`
			const clientSource = yield* fs.readFileString(clientPath)
			for (const tok of forbiddenTokens) {
				assert.equal(
					Str.includes(tok)(clientSource),
					false,
					`generated client must not contain forbidden token ${tok}`
				)
			}
			assert.equal(
				Str.includes("readonly ifNoneMatchStamp:")(clientSource),
				false,
				"validator ifNoneMatchParam must be excluded from typed route input"
			)
			assert.equal(
				Str.includes("export type Response$Domain = string;")(clientSource),
				true,
				"refinement named Response is renamed to Response$Domain without shadowing DOM Response"
			)

			yield* browserTypecheck(checkoutRoot, dir)

			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)

			yield* rows(
				member,
				database,
				`INSERT INTO "${root}"."SpaceStamp" ("spaceId", stamp) VALUES ('sp-1', 'st_1')`
			)
			yield* rows(
				member,
				database,
				`INSERT INTO "${root}"."StampTarget" ("spaceId", "targetStamp") VALUES ('sp-1', 'st_1')`
			)
			yield* rows(
				member,
				database,
				`INSERT INTO "${root}"."Tag" ("spaceId", "docId", label) VALUES ('sp-1', 'doc-1', 'core')`
			)
			yield* rows(
				member,
				database,
				`INSERT INTO "${root}"."Revision" ("revId", "docId", content) VALUES ('rev-1', 'doc-1', 'immutable payload')`
			)

			const ran = yield* node(dir, hostRunner(checkoutRoot), [], member, database, asSuperuser)
			assert.equal(ran.status, 0, `client-routes runner: ${Arr.join(ran.lines, "; ")}`)

			const out = jsonOf(
				Arr.last(ran.lines).pipe(Option.getOrElse(() => "")),
				"client-routes runner output"
			)

			const routesManifest = at(out, "routes")
			assert.ok(
				isArray(routesManifest) && routesManifest.items.length === 9,
				"manifest has 9 routes"
			)
			const routeNamed = (name: string): Json => {
				if (!isArray(routesManifest)) {
					return assert.fail("routes is no array")
				}
				const found = Arr.findFirst(routesManifest.items, (item) => at(item, "name") === name)
				return Option.getOrElse(found, () => assert.fail(`route ${name} missing from manifest`))
			}
			const overviewRoute = routeNamed("spaceOverview")
			assert.deepEqual(
				[
					at(overviewRoute, "method"),
					at(overviewRoute, "kind"),
					safeInteger(at(overviewRoute, "status")),
					at(overviewRoute, "bodyMode"),
					at(overviewRoute, "cache", "kind")
				],
				["GET", "Snapshot", 200, "none", "noCache"],
				"spaceOverview manifest entry"
			)
			const searchRoute = routeNamed("searchDocs")
			assert.deepEqual(
				[
					at(searchRoute, "method"),
					at(searchRoute, "kind"),
					safeInteger(at(searchRoute, "status")),
					at(searchRoute, "bodyMode"),
					at(searchRoute, "cache", "kind")
				],
				["GET", "Read", 200, "none", "noCache"],
				"searchDocs manifest entry"
			)
			const screenRoute = routeNamed("spaceScreen")
			assert.deepEqual(
				[
					at(screenRoute, "method"),
					at(screenRoute, "kind"),
					at(screenRoute, "cache", "kind"),
					at(screenRoute, "bodyMode")
				],
				["GET", "Snapshot", "validator", "none"],
				"spaceScreen validator manifest entry"
			)
			const createRoute = routeNamed("createDoc")
			assert.deepEqual(
				[
					at(createRoute, "method"),
					safeInteger(at(createRoute, "status")),
					at(createRoute, "bodyMode")
				],
				["POST", 201, "json"],
				"createDoc 201 manifest entry"
			)
			const bumpRoute = routeNamed("bumpStamp")
			assert.deepEqual(
				[
					at(bumpRoute, "method"),
					at(bumpRoute, "ifMatch", "kind"),
					at(bumpRoute, "ifMatch", "name")
				],
				["PUT", "param", "expectedStamp"],
				"bumpStamp If-Match manifest entry"
			)
			const patchRoute = routeNamed("patchDoc")
			assert.deepEqual(
				[
					at(patchRoute, "method"),
					safeInteger(at(patchRoute, "status")),
					at(patchRoute, "bodyMode")
				],
				["PATCH", 202, "json"],
				"patchDoc 202 manifest entry"
			)
			const deleteRoute = routeNamed("deleteDoc")
			assert.deepEqual(
				[
					at(deleteRoute, "method"),
					safeInteger(at(deleteRoute, "status")),
					at(deleteRoute, "bodyMode")
				],
				["DELETE", 204, "emptyOrJson"],
				"deleteDoc 204 emptyOrJson manifest entry"
			)
			const revRoute = routeNamed("getRevision")
			assert.deepEqual(
				[at(revRoute, "method"), at(revRoute, "cache", "kind")],
				["GET", "immutable"],
				"getRevision immutable manifest entry"
			)

			assert.deepEqual(
				[at(out, "encodedQueryPath", "tag"), at(out, "encodedQueryPath", "path")],
				["Path", "/api/docs?spaceId=sp%2F1%20%26%202&status=a%3Db%26c%203"],
				"buildPath encodes required & Value query params with encodeURIComponent and omits Default"
			)
			assert.equal(
				safeInteger(at(out, "sentCountAfterRefusals")),
				safeInteger(at(out, "sentCountBeforeRefusals")),
				"dot-segment and lone-surrogate inputs are refused client-side before any fetch call"
			)
			for (const [label, key, field] of [
				["single dot path segment", "dotSingle", "revId"],
				["double dot path segment", "dotDouble", "revId"],
				["lone surrogate path segment", "surrogatePath", "revId"],
				["lone surrogate query param", "surrogateQuery", "status"],
				["lone surrogate JSON body", "surrogateBody", "title"],
				["lone surrogate If-Match header", "surrogateHeader", "expectedStamp"],
				["non-ByteString If-Match Etag", "nonLatinIfMatchEtag", "expectedStamp"],
				["CRLF If-Match Etag", "crlfIfMatchEtag", "expectedStamp"],
				["empty leading path segment before literal", "emptyLeadingSeg", "revId"]
			] as const) {
				assert.deepEqual(
					[
						at(out, key, "tag"),
						safeInteger(at(out, key, "status")),
						at(out, key, "error", "tag"),
						at(out, key, "error", "path", 0)
					],
					["Refused", 400, "InputRefused", field],
					`${label}: ${writeJson(at(out, key))}`
				)
			}
			assert.equal(
				safeInteger(at(out, "sameOriginFetchCount")),
				0,
				"empty leading path segment with baseUrl: '' makes 0 fetch calls (never //rest)"
			)
			assert.deepEqual(
				[at(out, "nonEmptyLeadingPath", "tag"), at(out, "nonEmptyLeadingPath", "path")],
				["Path", "/rev-1/rest"],
				"non-empty leading path member encodes cleanly"
			)
			assert.deepEqual(
				[at(out, "emptyInnerPath", "tag"), at(out, "emptyInnerPath", "path")],
				["Path", "/api/spaces//overview"],
				"empty non-leading path member remains allowed"
			)
			assert.equal(
				at(out, "slugLiveRes", "tag"),
				"Ok",
				`non-empty leading-member route answers 200 live: ${writeJson(at(out, "slugLiveRes"))}`
			)

			assert.deepEqual(
				[
					at(out, "created", "tag"),
					safeInteger(at(out, "created", "status")),
					at(out, "created", "data", "created", 0, "title")
				],
				["Ok", 201, "Spec v1"],
				`POST 201 createDoc: ${writeJson(at(out, "created"))}`
			)
			assert.equal(
				at(out, "createReq", "contentType"),
				"application/json",
				"POST json body sends Content-Type: application/json"
			)
			assert.equal(
				Str.includes('"spaceId"')(textOf(at(out, "createReq", "body"))),
				false,
				"POST JSON body omits path-bound spaceId"
			)

			assert.deepEqual(
				[
					at(out, "overview", "tag"),
					safeInteger(at(out, "overview", "status")),
					at(out, "overview", "data", "summary", "docCount"),
					at(out, "overview", "data", "docs", 0, "docId"),
					at(out, "overview", "data", "tags", 0, "label"),
					at(out, "overview", "cacheControl", "tag"),
					at(out, "overview", "cacheControl", "value")
				],
				["Ok", 200, "1n", "doc-1", "core", "Present", "private, no-cache"],
				`GET snapshot spaceOverview: ${writeJson(at(out, "overview"))}`
			)
			assert.equal(at(out, "overviewRttOk"), true, "RTT snapshot call succeeded")
			assert.equal(
				safeInteger(at(out, "overviewWireRounds")),
				1,
				"GET g.snapshot executes in 1 PostgreSQL wire RTT"
			)
			assert.equal(
				safeInteger(at(out, "overviewAcquires")),
				1,
				"GET g.snapshot acquires 1 DB lease"
			)

			assert.equal(
				at(out, "searchDefaultReq", "url"),
				"https://app.client-routes.example/api/docs?spaceId=sp-1",
				"Default query params are omitted from request URL"
			)
			assert.equal(
				at(out, "searchDefaultReq", "body"),
				"",
				"GET query route sends empty 0-byte body"
			)
			assert.deepEqual(
				at(out, "searchDefaultReq", "contentType"),
				{ tag: "JsonNull" },
				"GET query route sends no Content-Type header"
			)
			assert.deepEqual(
				[
					at(out, "searchDefault", "tag"),
					at(out, "searchDefault", "data", 0, "docId"),
					at(out, "searchDefault", "data", 0, "status"),
					at(out, "searchDefault", "data", 0, "archived")
				],
				["Ok", "doc-1", "draft", false],
				`GET defaulted query params: ${writeJson(at(out, "searchDefault"))}`
			)

			assert.deepEqual(
				[at(out, "patched", "tag"), safeInteger(at(out, "patched", "status"))],
				["Ok", 202],
				`PATCH 202 patchDoc: ${writeJson(at(out, "patched"))}`
			)
			assert.equal(
				at(out, "patchReq", "contentType"),
				"application/json",
				"PATCH body sends Content-Type: application/json"
			)
			assert.equal(
				Str.includes('"docId"')(textOf(at(out, "patchReq", "body"))),
				false,
				"PATCH JSON body omits path-bound docId"
			)

			assert.equal(
				at(out, "searchValueReq", "url"),
				"https://app.client-routes.example/api/docs?archived=true&spaceId=sp-1&status=published",
				"Value query params are serialized into URL query string"
			)
			assert.deepEqual(
				[
					at(out, "searchValue", "tag"),
					at(out, "searchValue", "data", 0, "title"),
					at(out, "searchValue", "data", 0, "status"),
					at(out, "searchValue", "data", 0, "archived")
				],
				["Ok", "Spec v2", "published", true],
				`GET explicit Value query params: ${writeJson(at(out, "searchValue"))}`
			)

			assert.deepEqual(
				[
					at(out, "screenCold", "tag"),
					safeInteger(at(out, "screenCold", "status")),
					at(out, "screenCold", "etag", "tag"),
					at(out, "screenCold", "cacheControl", "tag"),
					at(out, "screenCold", "cacheControl", "value"),
					at(out, "screenCold", "data", "summary", "docCount")
				],
				["Ok", 200, "Etag", "Present", "private, no-cache", "1n"],
				`cold validator GET: ${writeJson(at(out, "screenCold"))}`
			)
			const coldEtagValue = at(out, "screenCold", "etag", "value")
			assert.ok(
				typeof coldEtagValue === "string" && Str.startsWith('W/"')(coldEtagValue),
				`cold validator ETag is weak: ${writeJson(coldEtagValue)}`
			)
			assert.equal(
				at(out, "warm304TouchedBody"),
				false,
				"304 NotModified response never reads response body or invokes JSON.parse"
			)
			assert.deepEqual(
				[
					at(out, "screenWarmReq", "ifNoneMatch"),
					at(out, "screenWarm304", "tag"),
					at(out, "screenWarm304", "etag", "tag"),
					at(out, "screenWarm304", "etag", "value"),
					at(out, "screenWarm304", "cacheControl", "tag"),
					at(out, "screenWarm304", "cacheControl", "value")
				],
				[coldEtagValue, "NotModified", "Etag", coldEtagValue, "Present", "private, no-cache"],
				`warm validator 304 NotModified: ${writeJson(at(out, "screenWarm304"))}`
			)

			assert.equal(
				safeInteger(at(out, "bump428WireRounds")),
				0,
				"428 missing If-Match makes 0 DB calls"
			)
			assert.deepEqual(
				[
					at(out, "bumpMissing428", "tag"),
					safeInteger(at(out, "bumpMissing428", "status")),
					at(out, "bumpMissing428", "error", "tag")
				],
				["Refused", 428, "PreconditionRequired"],
				`428 PreconditionRequired: ${writeJson(at(out, "bumpMissing428"))}`
			)
			assert.equal(
				Str.includes('"expectedStamp"')(textOf(at(out, "bump428Req", "body"))),
				false,
				"PUT If-Match omits expectedStamp from JSON body"
			)
			assert.deepEqual(
				[
					at(out, "bump412Req", "ifMatch"),
					at(out, "bumpStale412", "tag"),
					safeInteger(at(out, "bumpStale412", "status")),
					at(out, "bumpStale412", "error", "tag"),
					at(out, "bumpStale412", "error", "code")
				],
				['"wrong_stamp"', "Refused", 412, "ExpectedRefusal", "staleStamp"],
				`412 ExpectedRefusal: ${writeJson(at(out, "bumpStale412"))}`
			)
			assert.deepEqual(
				[
					at(out, "bump200Req", "ifMatch"),
					at(out, "bumpMatch200", "tag"),
					safeInteger(at(out, "bumpMatch200", "status")),
					at(out, "bumpMatch200", "data", "tag"),
					at(out, "bumpMatch200", "data", "row", "current", 0, "stamp"),
					at(out, "bumpMatch200", "cacheControl", "value")
				],
				[coldEtagValue, "Ok", 200, "committed", "st_2", "private, no-store"],
				`200 matching If-Match PUT: ${writeJson(at(out, "bumpMatch200"))}`
			)

			for (const [label, key] of [
				["bump st_2 -> empty", "bumpToEmpty"],
				['bump empty -> "v1"', "bumpFromEmpty"],
				['bump "v1" -> W/x', "bumpFromQuoted"],
				['bump W/x -> " a "', "bumpFromWeak"],
				['bump " a " -> st_€', "bumpFromSpaces"],
				["bump st_€ -> st_2", "bumpFromEuro"]
			] as const) {
				assert.deepEqual(
					[at(out, key, "tag"), safeInteger(at(out, key, "status")), at(out, key, "data", "tag")],
					["Ok", 200, "committed"],
					`${label}: ${writeJson(at(out, key))}`
				)
			}
			assert.equal(
				at(out, "screenEuroCold", "tag"),
				"Ok",
				`GET spaceScreen with st_€ stamp answers 200: ${writeJson(at(out, "screenEuroCold"))}`
			)
			assert.equal(
				at(out, "screenEuroWarm", "tag"),
				"NotModified",
				`warm GET spaceScreen with st_€ ETag answers 304: ${writeJson(at(out, "screenEuroWarm"))}`
			)

			assert.deepEqual(
				[
					at(out, "screenAfterBump", "tag"),
					safeInteger(at(out, "screenAfterBump", "status")),
					at(out, "screenAfterBump", "etag", "tag")
				],
				["Ok", 200, "Etag"],
				`validator GET after bump: ${writeJson(at(out, "screenAfterBump"))}`
			)
			assert.notEqual(
				at(out, "screenAfterBump", "etag", "value"),
				coldEtagValue,
				"ETag changes after stamp bump"
			)

			assert.equal(at(out, "deleteReq", "body"), "", "DELETE emptyOrJson sends 0-byte request body")
			assert.deepEqual(
				at(out, "deleteReq", "contentType"),
				{ tag: "JsonNull" },
				"DELETE emptyOrJson sends no Content-Type header"
			)
			assert.equal(
				at(out, "delete204TouchedBody"),
				false,
				"204 No Content response never reads response body or invokes JSON.parse"
			)
			assert.deepEqual(
				[
					at(out, "deleted", "tag"),
					safeInteger(at(out, "deleted", "status")),
					at(out, "deleted", "data", "tag"),
					at(out, "deleted", "cacheControl", "value")
				],
				["Ok", 204, "NoContent", "private, no-store"],
				`DELETE 204 No Content: ${writeJson(at(out, "deleted"))}`
			)
			assert.equal(
				at(out, "overviewAfterDelete", "data", "summary", "docCount"),
				"0n",
				"DELETE removed doc from PG19"
			)

			assert.deepEqual(
				[
					at(out, "immutableRes", "tag"),
					safeInteger(at(out, "immutableRes", "status")),
					at(out, "immutableRes", "data", 0, "content"),
					at(out, "immutableRes", "cacheControl", "tag"),
					at(out, "immutableRes", "cacheControl", "value")
				],
				["Ok", 200, "immutable payload", "Present", "private, max-age=31536000, immutable"],
				`GET immutable: ${writeJson(at(out, "immutableRes"))}`
			)
		})
	)

export const generatedClientCoversEveryHttpRouteKindEndToEndOnPg19 = property.exhaust(
	finite((source) =>
		source.draw(
			element([
				"ClientRoutes: snapshot + query defaults + validator 304 + POST 201 + If-Match 428/412/200 + PATCH 202 + DELETE 204 + immutable"
			])
		)
	),
	{
		needs: { db: Database.fresh(blankDb), checkout: Checkout.dir },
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
			name: "NEW-5 + NEW-1 + NEW-2 + NEW-4 browser-safe client over mounted gEdge Worker and live PG19"
		},
		box: "ClientRoutes installation with one route of every HTTP kind",
		kept: [],
		kills: []
	}
)
