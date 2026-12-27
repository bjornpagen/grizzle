/**
 * End-to-end PG19 + real loopback HTTP + real Headless Chrome proof integrating the browser-safe HTTP client
 * (`Grizzle.Emit.Client`, NEW-5) across BOTH `client-routes.schema.ts` (`ClientRoutes`) and `client.schema.ts`
 * (`Shop`) in a single compilation, single pure-browser `tsc --noEmit`, single migration, and a single same-origin
 * loopback `node:http` server (`gEdge.mount(..., kind: "node")` + `gEdge.listen`, zero CORS shim) driven inside real
 * Headless Chrome via `node:module.stripTypeScriptTypes` ESM served with `<script type="importmap">` +
 * `<script type="module">`:
 * 1. Real Chrome `window.fetch` unbound invocation over real HTTP/1.1 loopback to `mountedRoutes.fetch` and
 *    `mountedShop.fetch` on one origin (disjoint paths: `/api/...` & `/:revId/rest` vs `/items/...`);
 * 2. `ClientRoutes`:
 *    - `GET` `g.snapshot` (`spaceOverview`): multi-body `One` (`docCount: bigint`) + `Many` (`docs`, `tags`) in 1 wire RTT;
 *    - `GET` with required + defaulted query parameters (`searchDocs`): `queryDefaultUse` vs `queryValue(...)`;
 *    - `GET` validator route (`spaceScreen`): cold `200` weak `ETag` + `Cache-Control: private, no-cache`, warm
 *      `withIfNoneMatch(etag)` -> real HTTP/1.1 `304 NotModified` empty-body wire framing (never touching body or
 *      `JSON.parse`), stale `If-None-Match` after stamp bump -> `200`;
 *    - `POST` `201 Created` (`createDoc`), `PUT` `If-Match` `428`/`412`/`200` (`bumpStamp`, 0 DB calls on 428, plus
 *      lossless empty/quoted/`W/x`/whitespace/non-Latin1 `st_€` stamp round-trips), `PATCH` `202 Accepted` (`patchDoc`),
 *      `DELETE` `204 No Content` (`deleteDoc`, 0-byte request & 0-byte response, never touching body or `JSON.parse`),
 *      `GET` immutable (`getRevision`), leading-member route (`getRevisionBySlug`), and client-side refusals
 *      (dot segments, lone surrogates, invalid headers, leading empty segment with `baseUrl: ""`) with 0 wire calls;
 * 3. `Shop` (merged from `client.test.ts`):
 *    - `grizzle check` drift detection and restore on `clients/Shop/app.client.g.ts`;
 *    - `401 Unauthorized` (`noToken`), `403 Forbidden` (`forbidden` lacking `EditorClaim.role`);
 *    - Full round-trip for ALL THREE `Payload` sum arms (`note`, `score` with `-9007199254740997n`, `blank`),
 *      `bigint > 2^53`, 32-byte `sha256`, `timestamp`, `enum`, percent-encoded `/` & spaces in path params, nested
 *      `tags`, expected conflict arm (`duplicateSeq`), `pageTags` keyset pagination, `pageTagsFrom` (defaulted query +
 *      explicit bigint query + `If-Match` + `428`), `listItems`, `400 InputRefused` (non-NFC text), and `409 ExpectedRefusal`.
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
import { Array as Arr, Config, Effect, FileSystem, Option, Stream, String as Str } from "effect"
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

/**
 * Fail-only hang guard for Headless Chrome to launch, execute all ClientRoutes and Shop client flows over loopback
 * HTTP, and post `/__result`: expiry fails the test so a hung browser never blocks a worker, and a fast run never
 * passes on timing alone.
 *
 * @limitKind provisional
 * @owner the browser-safe HTTP client + routes PG19 test (test/pg/edge/client-routes.test.ts)
 * @unit milliseconds of wall-clock time
 * @scope one Headless Chrome browser execution of `browserRunnerModule` against the loopback test server
 * @guards a hung Chrome launch or stuck client page fetch never blocks a worker indefinitely
 * @measure separate browser-only wall-clock timing (from `spawn` to `/__result` receipt) under unloaded and full-gate load
 * @origin unchanged 30,000 ms hang guard from main
 * @recorded 2026-12-27
 */
const browserRunBudgetMillis = 30_000

const blankDb = Template.database({
	declaredIn: import.meta,
	name: "edge-http-client-routes-chrome",
	content: "a blank database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const routesRoot = "ClientRoutes"
const shopRoot = "Shop"

const standardChromePaths: ReadonlyArray<string> = [
	"/opt/google/chrome/chrome",
	"/usr/bin/google-chrome",
	"/usr/bin/chromium",
	"/usr/bin/chromium-browser"
]

/** Resolves the Chrome/Chromium binary from `CHROME_PATH` first, then standard system paths. */
const resolveChromePath = Effect.gen(function* () {
	const fs = yield* FileSystem.FileSystem
	const fromEnv = yield* Config.option(Config.String("CHROME_PATH")).pipe(
		Effect.orElseSucceed(() => Option.none<string>())
	)
	const candidates =
		Option.isSome(fromEnv) && Str.isNonEmpty(fromEnv.value)
			? [fromEnv.value, ...standardChromePaths]
			: standardChromePaths
	for (const candidate of candidates) {
		if (yield* fs.exists(candidate)) {
			return candidate
		}
	}
	return assert.fail(
		`no Chrome/Chromium binary found (checked CHROME_PATH and ${Arr.join(standardChromePaths, ", ")})`
	)
})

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
	yield* fs.copyFile(`${checkoutRoot}/test/pg/edge/client.schema.ts`, `${dir}/client.schema.ts`)
	yield* fs.writeFileString(
		`${dir}/grizzle.config.ts`,
		Arr.join(
			[
				`import type * as gConfig from "@bjornpagen/grizzle"`,
				`export default { modules: ["client-routes.schema.ts", "client.schema.ts"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] } satisfies gConfig.Config`
			],
			"\n"
		)
	)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

/** Single pure browser strict DOM `tsc --noEmit` check covering BOTH generated client files at once. */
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
					rootDir: "clients",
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
				files: [`clients/${routesRoot}/app.client.g.ts`, `clients/${shopRoot}/app.client.g.ts`]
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

const browserRunnerModule = (origin: string, editorJwt: string, plainJwt: string): string =>
	Arr.join(
		[
			`import * as RoutesClient from "@client/routes"`,
			`import * as ShopClient from "@client/shop"`,
			`const reportError = async (err) => {`,
			`  const msg = err && err.stack ? String(err.stack) : String(err)`,
			`  await window.fetch("/__error", { method: "POST", body: msg })`,
			`}`,
			`window.addEventListener("error", (e) => { void reportError(e.error ?? e.message) })`,
			`window.addEventListener("unhandledrejection", (e) => { void reportError(e.reason) })`,
			`const replacer = (_k, v) => typeof v === "bigint" ? v.toString() + "n" : v instanceof Uint8Array ? Array.from(v) : v`,
			`try {`,
			`  const origin = ${JSON.stringify(origin)}`,
			`  const editorJwt = ${JSON.stringify(editorJwt)}`,
			`  const plainJwt = ${JSON.stringify(plainJwt)}`,
			`  const routesClient = RoutesClient.createClient({`,
			`    baseUrl: origin,`,
			`    fetch: window.fetch,`,
			`    headers: () => ({ authorization: "Bearer " + editorJwt })`,
			`  })`,
			`  let spyTouchedBody = false`,
			`  let spyJsonParseCalled = false`,
			`  const origJsonParse = JSON.parse`,
			`  const routesSpyClient = RoutesClient.createClient({`,
			`    baseUrl: origin,`,
			`    fetch: async (input, init) => {`,
			`      const res = await window.fetch(input, init)`,
			`      const origText = res.text.bind(res)`,
			`      const origJson = res.json.bind(res)`,
			`      res.text = () => { spyTouchedBody = true; return origText() }`,
			`      res.json = () => { spyTouchedBody = true; return origJson() }`,
			`      JSON.parse = (...args) => { spyJsonParseCalled = true; return origJsonParse(...args) }`,
			`      return res`,
			`    },`,
			`    headers: () => ({ authorization: "Bearer " + editorJwt })`,
			`  })`,
			`  const getRoutesCount = async () => Number(await (await window.fetch("/__routes-count")).text())`,
			`  const created = await routesClient.createDoc({ spaceId: "sp-1", docId: "doc-1", title: "Spec v1", status: "draft", archived: false }, RoutesClient.noHeaders)`,
			`  const createReqIdx = (await getRoutesCount()) - 1`,
			`  const overview = await routesClient.spaceOverview({ spaceId: "sp-1" }, RoutesClient.noHeaders)`,
			`  const searchDefault = await routesClient.searchDocs({ spaceId: "sp-1", status: RoutesClient.queryDefaultUse, archived: RoutesClient.queryDefaultUse }, RoutesClient.noHeaders)`,
			`  const searchDefaultReqIdx = (await getRoutesCount()) - 1`,
			`  const patched = await routesClient.patchDoc({ spaceId: "sp-1", docId: "doc-1", title: "Spec v2", status: "published", archived: true }, RoutesClient.noHeaders)`,
			`  const patchReqIdx = (await getRoutesCount()) - 1`,
			`  const searchValue = await routesClient.searchDocs({ spaceId: "sp-1", status: RoutesClient.queryValue("published"), archived: RoutesClient.queryValue(true) }, RoutesClient.noHeaders)`,
			`  const searchValueReqIdx = (await getRoutesCount()) - 1`,
			`  const screenCold = await routesClient.spaceScreen({ spaceId: "sp-1" }, RoutesClient.noHeaders)`,
			`  const coldEtag = screenCold.tag === "Ok" ? screenCold.etag : RoutesClient.noEtag`,
			`  const screenWarmDirect = await routesClient.spaceScreen({ spaceId: "sp-1" }, RoutesClient.withIfNoneMatch(coldEtag))`,
			`  spyTouchedBody = false; spyJsonParseCalled = false`,
			`  let screenWarm304`,
			`  try {`,
			`    screenWarm304 = await routesSpyClient.spaceScreen({ spaceId: "sp-1" }, RoutesClient.withIfNoneMatch(coldEtag))`,
			`  } finally {`,
			`    JSON.parse = origJsonParse`,
			`  }`,
			`  const warm304TouchedBody = spyTouchedBody || spyJsonParseCalled`,
			`  const screenWarmReqIdx = (await getRoutesCount()) - 1`,
			`  const bumpMissing428 = await routesClient.bumpStamp({ spaceId: "sp-1", expectedStamp: RoutesClient.ifMatchAbsent, nextStamp: "st_2" }, RoutesClient.noHeaders)`,
			`  const bump428ReqIdx = (await getRoutesCount()) - 1`,
			`  const bumpStale412 = await routesClient.bumpStamp({ spaceId: "sp-1", expectedStamp: RoutesClient.ifMatchStamp("wrong_stamp"), nextStamp: "st_2" }, RoutesClient.noHeaders)`,
			`  const bump412ReqIdx = (await getRoutesCount()) - 1`,
			`  const bumpMatch200 = await routesClient.bumpStamp({ spaceId: "sp-1", expectedStamp: RoutesClient.ifMatchEtag(coldEtag), nextStamp: "st_2" }, RoutesClient.noHeaders)`,
			`  const bump200ReqIdx = (await getRoutesCount()) - 1`,
			`  const bumpToEmpty = await routesClient.bumpStamp({ spaceId: "sp-1", expectedStamp: RoutesClient.ifMatchStamp("st_2"), nextStamp: "" }, RoutesClient.noHeaders)`,
			`  const bumpFromEmpty = await routesClient.bumpStamp({ spaceId: "sp-1", expectedStamp: RoutesClient.ifMatchStamp(""), nextStamp: "\\"v1\\"" }, RoutesClient.noHeaders)`,
			`  const bumpFromQuoted = await routesClient.bumpStamp({ spaceId: "sp-1", expectedStamp: RoutesClient.ifMatchStamp("\\"v1\\""), nextStamp: "W/x" }, RoutesClient.noHeaders)`,
			`  const bumpFromWeak = await routesClient.bumpStamp({ spaceId: "sp-1", expectedStamp: RoutesClient.ifMatchStamp("W/x"), nextStamp: " a " }, RoutesClient.noHeaders)`,
			`  const bumpFromSpaces = await routesClient.bumpStamp({ spaceId: "sp-1", expectedStamp: RoutesClient.ifMatchStamp(" a "), nextStamp: "st_€" }, RoutesClient.noHeaders)`,
			`  const screenEuroCold = await routesClient.spaceScreen({ spaceId: "sp-1" }, RoutesClient.noHeaders)`,
			`  const screenEuroWarm = await routesClient.spaceScreen({ spaceId: "sp-1" }, RoutesClient.withIfNoneMatch(screenEuroCold.tag === "Ok" ? screenEuroCold.etag : RoutesClient.noEtag))`,
			`  const bumpFromEuro = await routesClient.bumpStamp({ spaceId: "sp-1", expectedStamp: RoutesClient.ifMatchStamp("st_€"), nextStamp: "st_2" }, RoutesClient.noHeaders)`,
			`  const screenAfterBump = await routesClient.spaceScreen({ spaceId: "sp-1" }, RoutesClient.withIfNoneMatch(coldEtag))`,
			`  spyTouchedBody = false; spyJsonParseCalled = false`,
			`  let deleted`,
			`  try {`,
			`    deleted = await routesSpyClient.deleteDoc({ spaceId: "sp-1", docId: "doc-1" }, RoutesClient.noHeaders)`,
			`  } finally {`,
			`    JSON.parse = origJsonParse`,
			`  }`,
			`  const delete204TouchedBody = spyTouchedBody || spyJsonParseCalled`,
			`  const deleteReqIdx = (await getRoutesCount()) - 1`,
			`  const overviewAfterDelete = await routesClient.spaceOverview({ spaceId: "sp-1" }, RoutesClient.noHeaders)`,
			`  const immutableRes = await routesClient.getRevision({ revId: "rev-1" }, RoutesClient.noHeaders)`,
			`  const encodedQueryPath = RoutesClient.routeCodecs.searchDocs.buildPath({ spaceId: "sp/1 & 2", status: RoutesClient.queryValue("a=b&c 3"), archived: RoutesClient.queryDefaultUse })`,
			`  const sentCountBeforeRefusals = await getRoutesCount()`,
			`  const dotSingle = await routesClient.getRevision({ revId: "." }, RoutesClient.noHeaders)`,
			`  const dotDouble = await routesClient.getRevision({ revId: ".." }, RoutesClient.noHeaders)`,
			`  const surrogatePath = await routesClient.getRevision({ revId: "bad\\ud800" }, RoutesClient.noHeaders)`,
			`  const surrogateQuery = await routesClient.searchDocs({ spaceId: "sp-1", status: RoutesClient.queryValue("bad\\udfff"), archived: RoutesClient.queryDefaultUse }, RoutesClient.noHeaders)`,
			`  const surrogateBody = await routesClient.createDoc({ spaceId: "sp-1", docId: "doc-s", title: "bad\\ud800", status: "draft", archived: false }, RoutesClient.noHeaders)`,
			`  const surrogateHeader = await routesClient.bumpStamp({ spaceId: "sp-1", expectedStamp: RoutesClient.ifMatchStamp("bad\\ud800"), nextStamp: "st_3" }, RoutesClient.noHeaders)`,
			`  const nonLatinIfMatchEtag = await routesClient.bumpStamp({ spaceId: "sp-1", expectedStamp: RoutesClient.ifMatchEtag({ tag: "Etag", value: "st_€" }), nextStamp: "st_3" }, RoutesClient.noHeaders)`,
			`  const crlfIfMatchEtag = await routesClient.bumpStamp({ spaceId: "sp-1", expectedStamp: RoutesClient.ifMatchEtag({ tag: "Etag", value: "st\\n1" }), nextStamp: "st_3" }, RoutesClient.noHeaders)`,
			`  const sameOriginUrls = []`,
			`  const sameOriginClient = RoutesClient.createClient({`,
			`    baseUrl: "",`,
			`    headers: () => ({ authorization: "Bearer secret" }),`,
			`    fetch: async (input) => { sameOriginUrls.push(String(input)); return new Response("{}", { status: 200 }) }`,
			`  })`,
			`  const emptyLeadingSeg = await sameOriginClient.getRevisionBySlug({ revId: "" }, RoutesClient.noHeaders)`,
			`  const sameOriginFetchCount = sameOriginUrls.length`,
			`  const nonEmptyLeadingPath = RoutesClient.routeCodecs.getRevisionBySlug.buildPath({ revId: "rev-1" })`,
			`  const emptyInnerPath = RoutesClient.routeCodecs.spaceOverview.buildPath({ spaceId: "" })`,
			`  const sentCountAfterRefusals = await getRoutesCount()`,
			`  const slugLiveRes = await routesClient.getRevisionBySlug({ revId: "rev-1" }, RoutesClient.noHeaders)`,
			`  let shopAuthHeaders = {}`,
			`  const shopClient = ShopClient.createClient({`,
			`    baseUrl: origin,`,
			`    fetch: window.fetch,`,
			`    headers: () => shopAuthHeaders`,
			`  })`,
			`  shopAuthHeaders = {}`,
			`  const shopUnauth = await shopClient.listItems({}, ShopClient.noHeaders)`,
			`  shopAuthHeaders = { authorization: "Bearer " + plainJwt }`,
			`  const shopForbidden = await shopClient.listItems({}, ShopClient.noHeaders)`,
			`  shopAuthHeaders = { authorization: "Bearer " + editorJwt }`,
			`  const digest = Uint8Array.from({ length: 32 }, (_, i) => (i * 7 + 3) & 0xff)`,
			`  const armSpecs = [`,
			`    { arm: "note", seq: 9_007_199_254_740_995n, payload: { tag: "note", body: "hello browser client" } },`,
			`    { arm: "score", seq: 9_007_199_254_740_997n, payload: { tag: "score", points: -9_007_199_254_740_997n } },`,
			`    { arm: "blank", seq: 9_007_199_254_740_999n, payload: { tag: "blank" } }`,
			`  ]`,
			`  const shopArms = {}`,
			`  for (const spec of armSpecs) {`,
			`    const id = "item/with space " + spec.arm`,
			`    const createdItem = await shopClient.createItem({ id, seq: spec.seq, status: "published", payload: spec.payload, digest, tag: "alpha" }, ShopClient.noHeaders)`,
			`    const duplicate = await shopClient.createItem({ id: "other-" + spec.arm, seq: spec.seq, status: "draft", payload: { tag: "blank" }, digest, tag: "dup" }, ShopClient.noHeaders)`,
			`    const tagged = await shopClient.addTag({ id, label: "beta" }, ShopClient.noHeaders)`,
			`    const fetched = await shopClient.getItem({ id }, ShopClient.noHeaders)`,
			`    const page1 = await shopClient.pageTags({ input: { id }, size: 1, from: { tag: "First" } }, ShopClient.noHeaders)`,
			`    const page2 = page1.tag === "Ok" && page1.data.after.tag === "More" ? await shopClient.pageTags({ input: { id }, size: 1, from: { tag: "After", cursor: page1.data.after.cursor } }, ShopClient.noHeaders) : page1`,
			`    const encodePageBody = ShopClient.routeCodecs.pageTags.encodeBody({ input: { id }, size: 1, from: { tag: "First" } })`,
			`    const encodePageFromBody = ShopClient.routeCodecs.pageTagsFrom.encodeBody({ input: { id, minSeq: ShopClient.queryDefaultUse, tagGuard: ShopClient.ifMatchStamp("alpha"), maxLabel: "zeta" }, size: 5, from: { tag: "First" } })`,
			`    const pageDefaultQuery = await shopClient.pageTagsFrom({ input: { id, minSeq: ShopClient.queryDefaultUse, tagGuard: ShopClient.ifMatchStamp("alpha"), maxLabel: "zeta" }, size: 5, from: { tag: "First" } }, ShopClient.noHeaders)`,
			`    const pageExplicitQuery = await shopClient.pageTagsFrom({ input: { id, minSeq: ShopClient.queryValue(spec.seq), tagGuard: ShopClient.ifMatchStamp("beta"), maxLabel: "zeta" }, size: 5, from: { tag: "First" } }, ShopClient.noHeaders)`,
			`    const pageFilteredOutQuery = await shopClient.pageTagsFrom({ input: { id, minSeq: ShopClient.queryValue(spec.seq + 1n), tagGuard: ShopClient.ifMatchStamp("alpha"), maxLabel: "zeta" }, size: 5, from: { tag: "First" } }, ShopClient.noHeaders)`,
			`    const pageIfMatch428 = await shopClient.pageTagsFrom({ input: { id, minSeq: ShopClient.queryDefaultUse, tagGuard: ShopClient.ifMatchAbsent, maxLabel: "zeta" }, size: 5, from: { tag: "First" } }, ShopClient.noHeaders)`,
			`    const badInput = await shopClient.addTag({ id, label: "cafe\\u0301" }, ShopClient.noHeaders)`,
			`    const builtPath = ShopClient.routeCodecs.getItem.buildPath({ id })`,
			`    const encodeTagBody = ShopClient.routeCodecs.addTag.encodeBody({ id, label: "beta" })`,
			`    shopArms[spec.arm] = { builtPath, encodeTagBody, encodePageBody, encodePageFromBody, createdItem, duplicate, tagged, fetched, page1, page2, pageDefaultQuery, pageExplicitQuery, pageFilteredOutQuery, pageIfMatch428, badInput }`,
			`  }`,
			`  const shopListed = await shopClient.listItems({}, ShopClient.noHeaders)`,
			`  const expectedClient = ShopClient.createClient({`,
			`    baseUrl: origin,`,
			`    fetch: () => Promise.resolve(new Response(JSON.stringify({ _tag: "ExpectedRefusal", code: "duplicateSeq", constraint: "uniqueSeq" }), { status: 409, headers: { "content-type": "application/json" } })),`,
			`    headers: () => ({})`,
			`  })`,
			`  const shopExpectedRefusal = await expectedClient.createItem({ id: "item/expected", seq: 1n, status: "published", payload: { tag: "blank" }, digest, tag: "alpha" }, ShopClient.noHeaders)`,
			`  const payload = JSON.stringify({`,
			`    userAgent: navigator.userAgent,`,
			`    routes: RoutesClient.routes,`,
			`    shopRoutes: ShopClient.routes,`,
			`    encodedQueryPath,`,
			`    sentCountBeforeRefusals, sentCountAfterRefusals,`,
			`    dotSingle, dotDouble, surrogatePath, surrogateQuery, surrogateBody, surrogateHeader,`,
			`    nonLatinIfMatchEtag, crlfIfMatchEtag,`,
			`    emptyLeadingSeg, sameOriginFetchCount, nonEmptyLeadingPath, emptyInnerPath, slugLiveRes,`,
			`    bumpToEmpty, bumpFromEmpty, bumpFromQuoted, bumpFromWeak, bumpFromSpaces, screenEuroCold, screenEuroWarm, bumpFromEuro,`,
			`    created, createReqIdx,`,
			`    overview,`,
			`    searchDefault, searchDefaultReqIdx,`,
			`    patched, patchReqIdx,`,
			`    searchValue, searchValueReqIdx,`,
			`    screenCold, screenWarmDirect, screenWarm304, screenWarmReqIdx, warm304TouchedBody,`,
			`    bumpMissing428, bump428ReqIdx,`,
			`    bumpStale412, bump412ReqIdx,`,
			`    bumpMatch200, bump200ReqIdx,`,
			`    screenAfterBump,`,
			`    deleted, deleteReqIdx, delete204TouchedBody,`,
			`    overviewAfterDelete,`,
			`    immutableRes,`,
			`    shopUnauth, shopForbidden, shopArms, shopListed, shopExpectedRefusal`,
			`  }, replacer)`,
			`  await window.fetch("/__result", { method: "POST", headers: { "content-type": "application/json" }, body: payload })`,
			`} catch (err) {`,
			`  await reportError(err)`,
			`}`
		],
		"\n"
	)

const hostRunner = (checkoutRoot: string, chromePath: string) =>
	Arr.join(
		[
			`import { spawn } from "node:child_process"`,
			`import { mkdirSync, readFileSync, rmSync } from "node:fs"`,
			`import { stripTypeScriptTypes } from "node:module"`,
			`import { join } from "node:path"`,
			`import { Duration, Effect, Layer, Option, Redacted } from "effect"`,
			`import { Jwk, Jws } from "effect/jose"`,
			`import * as MRoutes from "./client-routes.schema.g.js"`,
			`import * as MShop from "./client.schema.g.js"`,
			`import * as RoutesClient from "./clients/${routesRoot}/app.client.g.ts"`,
			`import { clerkCrypto } from "${checkoutRoot}/packages/edge/src/clerk.ts"`,
			`import { handlerOf } from "${checkoutRoot}/packages/edge/src/host.ts"`,
			`import { kept } from "${checkoutRoot}/packages/edge/src/kept.ts"`,
			`import { mount } from "${checkoutRoot}/packages/edge/src/mount.ts"`,
			`import { listen } from "${checkoutRoot}/packages/edge/src/node.ts"`,
			`import { principalPayload } from "${checkoutRoot}/packages/edge/src/oauth/attest.ts"`,
			`import { Deadline, NodeDb, QueryDb, noSqlTools } from "${checkoutRoot}/packages/run/src/index.ts"`,
			`import { jsonObject } from "${checkoutRoot}/packages/text/src/json.ts"`,
			`const chromeBinary = ${JSON.stringify(chromePath)}`,
			`const browserModuleTemplate = ${JSON.stringify(
				browserRunnerModule("__ORIGIN__", "__EDITOR_JWT__", "__PLAIN_JWT__")
			)}`,
			`const issuer = "https://clerk.client-routes.example"`,
			`const farFuture = 2 ** 40`,
			`const reach = { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }`,
			`const routesClientJs = stripTypeScriptTypes(readFileSync("./clients/${routesRoot}/app.client.g.ts", "utf8"))`,
			`const shopClientJs = stripTypeScriptTypes(readFileSync("./clients/${shopRoot}/app.client.g.ts", "utf8"))`,
			`const program = Effect.scoped(Effect.gen(function* () {`,
			`  const pair = yield* Jwk.generateKeyPair({ algorithm: "RS256", kid: "k1", modulusLength: 2048 }).pipe(Effect.provide(clerkCrypto))`,
			`  const pub = yield* Jwk.importPublic(pair.publicKey, "RS256").pipe(Effect.provide(clerkCrypto))`,
			`  const priv = yield* Jwk.importPrivate(pair.privateKey, "RS256").pipe(Effect.provide(clerkCrypto))`,
			`  const pem = yield* Jwk.exportSpki(pub, { format: "pem" }).pipe(Effect.provide(clerkCrypto))`,
			`  const routesRecorded = []`,
			`  let resolveBrowser`,
			`  let rejectBrowser`,
			`  const browserDone = new Promise((resolve, reject) => { resolveBrowser = resolve; rejectBrowser = reject })`,
			`  let runnerJs = ""`,
			`  let routesFetch = null`,
			`  let shopFetch = null`,
			`  const pageHtml = '<!doctype html><html><head><meta charset="utf-8"><script type="importmap">{"imports":{"@client/routes":"/clients/${routesRoot}/app.client.g.js","@client/shop":"/clients/${shopRoot}/app.client.g.js"}}</script></head><body><script type="module" src="/runner.js"></script></body></html>'`,
			`  const origin = yield* listen(async (req) => {`,
			`    const p = new URL(req.url).pathname`,
			`    if (p === "/") return new Response(pageHtml, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } })`,
			`    if (p === "/favicon.ico") return new Response(null, { status: 204 })`,
			`    if (p === "/clients/${routesRoot}/app.client.g.js") return new Response(routesClientJs, { status: 200, headers: { "content-type": "text/javascript; charset=utf-8" } })`,
			`    if (p === "/clients/${shopRoot}/app.client.g.js") return new Response(shopClientJs, { status: 200, headers: { "content-type": "text/javascript; charset=utf-8" } })`,
			`    if (p === "/runner.js") return new Response(runnerJs, { status: 200, headers: { "content-type": "text/javascript; charset=utf-8" } })`,
			`    if (p === "/__routes-count") return new Response(String(routesRecorded.length), { status: 200, headers: { "content-type": "text/plain" } })`,
			`    if (p === "/__result" && req.method === "POST") {`,
			`      const body = await req.text()`,
			`      resolveBrowser(body)`,
			`      return new Response(null, { status: 204 })`,
			`    }`,
			`    if (p === "/__error" && req.method === "POST") {`,
			`      const body = await req.text()`,
			`      rejectBrowser(new Error("browser error: " + body))`,
			`      return new Response(null, { status: 204 })`,
			`    }`,
			`    if ((p === "/items" || p.startsWith("/items/")) && shopFetch !== null) {`,
			`      return shopFetch(req)`,
			`    }`,
			`    if ((p.startsWith("/api/") || p.endsWith("/rest")) && routesFetch !== null) {`,
			`      const reqBody = req.method === "GET" || req.method === "HEAD" ? "" : await req.text()`,
			`      routesRecorded.push({`,
			`        method: req.method,`,
			`        url: req.url,`,
			`        contentType: req.headers.get("content-type"),`,
			`        ifNoneMatch: req.headers.get("if-none-match"),`,
			`        ifMatch: req.headers.get("if-match"),`,
			`        body: reqBody`,
			`      })`,
			`      const forwardReq = req.method === "GET" || req.method === "HEAD" ? req : new Request(req.url, { method: req.method, headers: req.headers, body: reqBody === "" ? null : reqBody })`,
			`      return routesFetch(forwardReq)`,
			`    }`,
			`    return new Response("not found", { status: 404 })`,
			`  }, 0)`,
			`  const sign = (extra) => Jws.sign(new TextEncoder().encode(JSON.stringify({ azp: origin, exp: farFuture, iat: 0, iss: issuer, nbf: 0, sid: "sess_1", sts: "active", sub: "user_1", v: 2, ...extra })), priv, { typ: "JWT" }).pipe(Effect.map(Redacted.value), Effect.provide(clerkCrypto))`,
			`  const editorJwt = yield* sign({ role: "editor" })`,
			`  const plainJwt = yield* sign({})`,
			`  const clerkCfg = { issuer, jwtKey: () => pem, authorizedParties: [origin], tokenLifetimeSeconds: farFuture, backend: { tag: "Api", apiUrl: "https://api.clerk.example", secretKey: () => "sk_test", organizations: [] } }`,
			`  const mountedRoutes = yield* Effect.acquireRelease(Effect.sync(() => mount({ modules: [MRoutes.appEndpoints], clerk: clerkCfg, mcp: { tag: "Unserved" }, onCommit: { tag: "None" }, denWake: { tag: "None" }, kind: "node", host: { env: {}, reach, credential: { tag: "Peer" }, deploymentId: "client-routes-e2e", sqlTools: [] } })), (m) => Effect.promise(() => m.dispose()))`,
			`  const mountedShop = yield* Effect.acquireRelease(Effect.sync(() => mount({ modules: [MShop.appEndpoints], clerk: clerkCfg, mcp: { tag: "Unserved" }, onCommit: { tag: "None" }, denWake: { tag: "None" }, kind: "node", host: { env: {}, reach, credential: { tag: "Peer" }, deploymentId: "client-shop-e2e", sqlTools: [] } })), (m) => Effect.promise(() => m.dispose()))`,
			`  routesFetch = mountedRoutes.fetch`,
			`  shopFetch = mountedShop.fetch`,
			`  runnerJs = browserModuleTemplate.replace("__ORIGIN__", origin).replace("__EDITOR_JWT__", editorJwt).replace("__PLAIN_JWT__", plainJwt)`,
			`  let wireRounds = 0`,
			`  let acquires = 0`,
			`  const wrapLease = (lease) => {`,
			`    let inFlight = false`,
			`    let rounds = 0`,
			`    let isBackground = false`,
			`    const track = (sql, promise) => {`,
			`      if (sql.includes("advisory") || sql.startsWith("PREPARE ") || sql.startsWith("EXPLAIN ") || sql.startsWith("DEALLOCATE ")) isBackground = true`,
			`      if (!inFlight) { rounds += 1; inFlight = true }`,
			`      return promise.finally(() => { inFlight = false })`,
			`    }`,
			`    return {`,
			`      ...lease,`,
			`      connection: {`,
			`        ...lease.connection,`,
			`        statement: (name, text, values) => track(text, lease.connection.statement(name, text, values)),`,
			`        utility: (sql) => track(sql, lease.connection.utility(sql))`,
			`      },`,
			`      release: (how) => {`,
			`        if (!isBackground && rounds > 0) { acquires += 1; wireRounds += rounds }`,
			`        return lease.release(how)`,
			`      }`,
			`    }`,
			`  }`,
			`  const baseLayer = NodeDb.layer({ login: MRoutes.appEndpoints.login, reach, credential: { tag: "Peer" }, host: { tag: "LongLived" }, deploymentId: "client-routes-rtt" })`,
			`  const dbTag = QueryDb.of(MRoutes.appEndpoints.login.name)`,
			`  const countedLayer = Layer.effect(dbTag, Effect.map(dbTag, (session) => ({`,
			`    ...session,`,
			`    transport: {`,
			`      ...session.transport,`,
			`      acquire: Effect.map(session.transport.acquire, wrapLease),`,
			`      acquireFresh: Effect.map(session.transport.acquireFresh, wrapLease)`,
			`    }`,
			`  }))).pipe(Layer.provide(baseLayer))`,
			`  const rttPools = yield* Effect.acquireRelease(Effect.sync(() => kept(Layer.merge(countedLayer, noSqlTools))), (p) => Effect.promise(() => p.dispose()))`,
			`  const rttHandler = handlerOf([MRoutes.appEndpoints], {}, { authorizationServer: "https://clerk.invalid", endpoints: {} })`,
			`  const rttPayload = principalPayload(jsonObject([["sub", "user_1"]]), [])`,
			`  const rttServing = {`,
			`    sessions: { endpoint: (_req, decode) => Effect.succeed(decode(rttPayload)), mcp: () => Effect.succeed(rttPayload) },`,
			`    authorizedParties: [],`,
			`    provide: (self, slaMillis) => rttPools.provide(self.pipe(Deadline.within(Duration.millis(slaMillis)))),`,
			`    onCommit: { tag: "None" }`,
			`  }`,
			`  const rttClient = RoutesClient.createClient({ baseUrl: origin, fetch: (input, init) => rttHandler(new Request(input, init), rttServing), headers: () => ({}) })`,
			`  yield* Effect.promise(() => rttClient.getRevision({ revId: "rev-1" }, RoutesClient.noHeaders))`,
			`  wireRounds = 0; acquires = 0`,
			`  const overviewRttRes = yield* Effect.promise(() => rttClient.spaceOverview({ spaceId: "sp-1" }, RoutesClient.noHeaders))`,
			`  const overviewWireRounds = wireRounds`,
			`  const overviewAcquires = acquires`,
			`  wireRounds = 0; acquires = 0`,
			`  const bumpMissing428Rtt = yield* Effect.promise(() => rttClient.bumpStamp({ spaceId: "sp-1", expectedStamp: RoutesClient.ifMatchAbsent, nextStamp: "st_2" }, RoutesClient.noHeaders))`,
			`  const bump428WireRounds = wireRounds`,
			`  let chromeStderr = ""`,
			`  yield* Effect.acquireRelease(`,
			`    Effect.sync(() => {`,
			`      const chromeBase = join(process.cwd(), "c")`,
			`      const chromeHome = join(chromeBase, "h")`,
			`      const chromeProfile = join(chromeBase, "p")`,
			`      mkdirSync(chromeHome, { recursive: true })`,
			`      mkdirSync(chromeProfile, { recursive: true })`,
			`      const chromeArgs = [`,
			`        "--headless=new", "--ozone-platform=headless", "--no-sandbox", "--disable-gpu",`,
			`        "--disable-dev-shm-usage", "--disable-crash-reporter", "--disable-breakpad",`,
			`        "--disable-extensions", "--disable-background-networking", "--disable-sync",`,
			`        "--metrics-recording-only", "--no-first-run", "--mute-audio",`,
			`        "--remote-debugging-pipe",`,
			`        "--user-data-dir=" + chromeProfile, origin + "/"`,
			`      ]`,
			`      const chromeEnv = {`,
			`        HOME: chromeHome,`,
			`        TMPDIR: chromeBase,`,
			`        TMP: chromeBase,`,
			`        TEMP: chromeBase,`,
			`        XDG_CONFIG_HOME: chromeHome,`,
			`        XDG_CACHE_HOME: chromeHome,`,
			`        XDG_DATA_HOME: chromeHome,`,
			`        XDG_RUNTIME_DIR: chromeBase,`,
			`        DBUS_SESSION_BUS_ADDRESS: "disabled:",`,
			`        DISPLAY: "",`,
			`        WAYLAND_DISPLAY: "",`,
			`        PATH: "/usr/bin:/bin"`,
			`      }`,
			`      const child = spawn(chromeBinary, chromeArgs, {`,
			`        detached: true,`,
			`        stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"],`,
			`        env: chromeEnv`,
			`      })`,
			`      const debugOut = child.stdio[3]`,
			`      const debugIn = child.stdio[4]`,
			`      if (debugIn && typeof debugIn.resume === "function") { debugIn.resume() }`,
			`      const closeDebugPipe = () => {`,
			`        if (debugOut && typeof debugOut.destroy === "function") { try { debugOut.destroy() } catch {} }`,
			`        if (debugIn && typeof debugIn.destroy === "function") { try { debugIn.destroy() } catch {} }`,
			`      }`,
			`      const killGroup = () => {`,
			`        closeDebugPipe()`,
			`        if (child.pid !== undefined) {`,
			`          try { process.kill(-child.pid, "SIGKILL") } catch {}`,
			`        }`,
			`      }`,
			`      const onSignal = (sig) => {`,
			`        killGroup()`,
			`        try { rmSync(chromeBase, { recursive: true, force: true }) } catch {}`,
			`        process.exit(sig === "SIGINT" ? 130 : 143)`,
			`      }`,
			`      process.once("SIGTERM", onSignal)`,
			`      process.once("SIGINT", onSignal)`,
			`      child.stderr.on("data", (chunk) => { chromeStderr += String(chunk) })`,
			`      child.once("exit", (code, sig) => { rejectBrowser(new Error("chrome exited early code=" + String(code) + " sig=" + String(sig) + " stderr=" + chromeStderr)) })`,
			`      return { child, chromeBase, killGroup, onSignal }`,
			`    }),`,
			`    ({ child, chromeBase, killGroup, onSignal }) => Effect.promise(async () => {`,
			`      process.off("SIGTERM", onSignal)`,
			`      process.off("SIGINT", onSignal)`,
			`      killGroup()`,
			`      if (child.exitCode === null && child.signalCode === null) {`,
			`        await new Promise((resolve) => {`,
			`          if (child.exitCode !== null || child.signalCode !== null) { resolve(); return }`,
			`          child.once("exit", resolve)`,
			`        })`,
			`      }`,
			`      rmSync(chromeBase, { recursive: true, force: true })`,
			`    })`,
			`  )`,
			`  const browserResultOption = yield* Effect.promise(() => browserDone).pipe(Effect.timeoutOption(Duration.millis(${String(browserRunBudgetMillis)})))`,
			`  if (Option.isNone(browserResultOption)) {`,
			`    return yield* Effect.fail(new Error("Headless Chrome timed out after ${String(browserRunBudgetMillis)}ms; stderr=" + chromeStderr))`,
			`  }`,
			`  const browser = JSON.parse(browserResultOption.value)`,
			`  console.log(JSON.stringify({`,
			`    ...browser,`,
			`    origin,`,
			`    createReq: routesRecorded[browser.createReqIdx],`,
			`    searchDefaultReq: routesRecorded[browser.searchDefaultReqIdx],`,
			`    patchReq: routesRecorded[browser.patchReqIdx],`,
			`    searchValueReq: routesRecorded[browser.searchValueReqIdx],`,
			`    screenWarmReq: routesRecorded[browser.screenWarmReqIdx],`,
			`    bump428Req: routesRecorded[browser.bump428ReqIdx],`,
			`    bump412Req: routesRecorded[browser.bump412ReqIdx],`,
			`    bump200Req: routesRecorded[browser.bump200ReqIdx],`,
			`    deleteReq: routesRecorded[browser.deleteReqIdx],`,
			`    overviewRttOk: overviewRttRes.tag === "Ok",`,
			`    overviewWireRounds, overviewAcquires,`,
			`    bumpMissing428Rtt, bump428WireRounds`,
			`  }))`,
			`}))`,
			`await Effect.runPromise(program)`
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
			const chromePath = yield* resolveChromePath
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "cr-" })
			yield* projectAt(checkoutRoot, dir)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)

			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)

			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)

			const checked = yield* run(["check", "grizzle.config.ts"])
			assert.equal(checked.status, 0, `check: ${Arr.join(checked.lines, "; ")}`)

			const routesClientPath = `${dir}/clients/${routesRoot}/app.client.g.ts`
			const shopClientPath = `${dir}/clients/${shopRoot}/app.client.g.ts`
			const routesClientSource = yield* fs.readFileString(routesClientPath)
			const shopClientSource = yield* fs.readFileString(shopClientPath)
			for (const tok of forbiddenTokens) {
				assert.equal(
					Str.includes(tok)(routesClientSource),
					false,
					`generated ClientRoutes client must not contain forbidden token ${tok}`
				)
				assert.equal(
					Str.includes(tok)(shopClientSource),
					false,
					`generated Shop client must not contain forbidden token ${tok}`
				)
			}
			assert.equal(
				Str.includes("readonly ifNoneMatchStamp:")(routesClientSource),
				false,
				"validator ifNoneMatchParam must be excluded from typed route input"
			)
			assert.equal(
				Str.includes("export type Response$Domain = string;")(routesClientSource),
				true,
				"refinement named Response is renamed to Response$Domain without shadowing DOM Response"
			)

			yield* browserTypecheck(checkoutRoot, dir)

			yield* fs.writeFileString(shopClientPath, `${shopClientSource}\n// drift\n`)
			const drifted = yield* run(["check", "grizzle.config.ts"])
			assert.notEqual(drifted.status, 0, "grizzle check detects client drift")
			const restored = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(
				restored.status,
				0,
				`generate restores client: ${Arr.join(restored.lines, "; ")}`
			)
			const rechecked = yield* run(["check", "grizzle.config.ts"])
			assert.equal(
				rechecked.status,
				0,
				`check passes after restore: ${Arr.join(rechecked.lines, "; ")}`
			)

			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)

			yield* rows(
				member,
				database,
				`INSERT INTO "${routesRoot}"."SpaceStamp" ("spaceId", stamp) VALUES ('sp-1', 'st_1')`
			)
			yield* rows(
				member,
				database,
				`INSERT INTO "${routesRoot}"."StampTarget" ("spaceId", "targetStamp") VALUES ('sp-1', 'st_1')`
			)
			yield* rows(
				member,
				database,
				`INSERT INTO "${routesRoot}"."Tag" ("spaceId", "docId", label) VALUES ('sp-1', 'doc-1', 'core')`
			)
			yield* rows(
				member,
				database,
				`INSERT INTO "${routesRoot}"."Revision" ("revId", "docId", content) VALUES ('rev-1', 'doc-1', 'immutable payload')`
			)

			const ran = yield* node(
				dir,
				hostRunner(checkoutRoot, chromePath),
				[],
				member,
				database,
				asSuperuser
			)
			assert.equal(ran.status, 0, `client-routes Chrome runner: ${Arr.join(ran.lines, "; ")}`)

			const out = jsonOf(
				Arr.findLast(ran.lines, Str.startsWith("{")).pipe(Option.getOrElse(() => "")),
				"client-routes Chrome runner output"
			)

			assert.equal(
				Str.includes("HeadlessChrome")(textOf(at(out, "userAgent"))),
				true,
				`ran inside real Headless Chrome: ${writeJson(at(out, "userAgent"))}`
			)
			const origin = textOf(at(out, "origin"))
			assert.ok(
				Str.startsWith("http://127.0.0.1:")(origin),
				`single same-origin server runs on real loopback: ${origin}`
			)

			const routesManifest = at(out, "routes")
			assert.ok(
				isArray(routesManifest) && routesManifest.items.length === 9,
				"ClientRoutes manifest has 9 routes"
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

			const shopManifest = at(out, "shopRoutes")
			assert.ok(
				isArray(shopManifest) && shopManifest.items.length === 6,
				"Shop manifest has 6 routes in order"
			)
			if (isArray(shopManifest)) {
				assert.deepEqual(
					Arr.map(shopManifest.items, (r) => at(r, "name")),
					["getItem", "listItems", "pageTags", "addTag", "createItem", "pageTagsFrom"],
					"Shop manifest preserves canonical route order"
				)
			}

			assert.deepEqual(
				[at(out, "encodedQueryPath", "tag"), at(out, "encodedQueryPath", "path")],
				["Path", "/api/docs?spaceId=sp%2F1%20%26%202&status=a%3Db%26c%203"],
				"buildPath encodes required & Value query params with encodeURIComponent and omits Default"
			)
			assert.equal(
				safeInteger(at(out, "sentCountAfterRefusals")),
				safeInteger(at(out, "sentCountBeforeRefusals")),
				"dot-segment and lone-surrogate inputs are refused client-side before any loopback HTTP request"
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
				`${origin}/api/docs?spaceId=sp-1`,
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
				`${origin}/api/docs?archived=true&spaceId=sp-1&status=published`,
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
				at(out, "screenWarmDirect", "tag"),
				"NotModified",
				`raw window.fetch warm validator answers 304 NotModified over HTTP/1.1: ${writeJson(at(out, "screenWarmDirect"))}`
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

			assert.deepEqual(
				[
					at(out, "shopUnauth", "tag"),
					at(out, "shopUnauth", "error", "tag"),
					at(out, "shopUnauth", "error", "kind")
				],
				["Refused", "Unauthorized", "noToken"],
				`401 unauth: ${writeJson(at(out, "shopUnauth"))}`
			)
			assert.deepEqual(
				[
					at(out, "shopForbidden", "tag"),
					at(out, "shopForbidden", "error", "tag"),
					at(out, "shopForbidden", "error", "kind")
				],
				["Refused", "Forbidden", "forbidden"],
				`403 forbidden: ${writeJson(at(out, "shopForbidden"))}`
			)

			for (const [arm, seqText] of [
				["note", "9007199254740995n"],
				["score", "9007199254740997n"],
				["blank", "9007199254740999n"]
			] as const) {
				const a = at(out, "shopArms", arm)
				assert.equal(
					at(a, "builtPath", "path"),
					`/items/${encodeURIComponent(`item/with space ${arm}`)}`,
					`buildPath percent-encodes path parameter for ${arm}`
				)
				assert.equal(
					at(a, "encodeTagBody", "text"),
					'{"label":"beta"}',
					`POST with path param omits path-bound member from JSON body for ${arm}`
				)
				assert.equal(
					at(a, "encodePageBody", "text"),
					'{"input":{},"size":1,"from":{"tag":"First"}}',
					`POST page with path param omits path-bound member from body.input for ${arm}`
				)
				assert.equal(
					at(a, "page1", "tag"),
					"Ok",
					`200 POST page route with path param (page 1, ${arm}): ${writeJson(at(a, "page1"))}`
				)
				assert.equal(
					at(a, "page2", "tag"),
					"Ok",
					`200 POST page route with path param (page 2, ${arm}): ${writeJson(at(a, "page2"))}`
				)
				assert.equal(
					Str.includes('"label":"alpha"')(writeJson(at(a, "page1", "data", "rows"))) &&
						Str.includes('"label":"beta"')(writeJson(at(a, "page2", "data", "rows"))),
					true,
					`POST page with path param returns both pages in order (${arm})`
				)
				assert.deepEqual(
					[at(a, "encodePageFromBody", "tag"), at(a, "encodePageFromBody", "text")],
					["Body", '{"input":{"maxLabel":"zeta"},"size":5,"from":{"tag":"First"}}'],
					`POST page encodeBody omits path, defaulted query, and If-Match members (${arm})`
				)
				assert.equal(
					at(a, "pageDefaultQuery", "tag"),
					"Ok",
					`POST page with defaulted query + If-Match answers 200 (${arm})`
				)
				assert.equal(
					Str.includes('"label":"alpha"')(writeJson(at(a, "pageDefaultQuery", "data", "rows"))) &&
						Str.includes('"label":"beta"')(writeJson(at(a, "pageDefaultQuery", "data", "rows"))),
					true,
					`POST page defaulted minSeq=0 returns both tags (${arm})`
				)
				assert.equal(
					at(a, "pageExplicitQuery", "tag"),
					"Ok",
					`POST page with explicit bigint query + If-Match answers 200 (${arm})`
				)
				assert.equal(
					!Str.includes('"label":"alpha"')(writeJson(at(a, "pageExplicitQuery", "data", "rows"))) &&
						Str.includes('"label":"beta"')(writeJson(at(a, "pageExplicitQuery", "data", "rows"))),
					true,
					`POST page explicit If-Match "beta" filters to beta only (${arm})`
				)
				assert.deepEqual(
					[
						at(a, "pageFilteredOutQuery", "tag"),
						writeJson(at(a, "pageFilteredOutQuery", "data", "rows"))
					],
					["Ok", "[]"],
					`POST page explicit minSeq=seq+1 filters out all rows (${arm})`
				)
				assert.deepEqual(
					[at(a, "pageIfMatch428", "tag"), at(a, "pageIfMatch428", "error", "tag")],
					["Refused", "PreconditionRequired"],
					`POST page with absent If-Match answers 428 (${arm})`
				)
				assert.deepEqual(
					[at(a, "createdItem", "tag"), at(a, "createdItem", "data", "tag")],
					["Ok", "committed"],
					`200 write committed (${arm})`
				)
				assert.deepEqual(
					[at(a, "duplicate", "tag"), at(a, "duplicate", "data", "tag")],
					["Ok", "duplicateSeq"],
					`200 expected conflict arm (${arm})`
				)
				assert.equal(at(a, "tagged", "tag"), "Ok", `200 POST with path param (${arm})`)
				assert.equal(at(a, "fetched", "tag"), "Ok", `200 GET nested read (${arm})`)
				const fetchedJson = writeJson(at(a, "fetched", "data"))
				assert.equal(
					Str.includes(`"${seqText}"`)(fetchedJson),
					true,
					`int8 > 2^53 round-trips intact (${arm}): ${fetchedJson}`
				)
				assert.equal(
					Str.includes('"label":"alpha"')(fetchedJson) &&
						Str.includes('"label":"beta"')(fetchedJson),
					true,
					`nested tags round-trip intact (${arm}): ${fetchedJson}`
				)
				const digestJson = at(a, "fetched", "data", 0, "digest")
				assert.ok(
					isArray(digestJson) &&
						digestJson.items.length === 32 &&
						safeInteger(digestJson.items[0] ?? false) === 3 &&
						safeInteger(digestJson.items[31] ?? false) === ((31 * 7 + 3) & 0xff),
					`32-byte sha256 digest round-trips intact (${arm})`
				)
				if (arm === "score") {
					assert.equal(
						Str.includes('"-9007199254740997n"')(fetchedJson),
						true,
						`sum arm bigint round-trips intact: ${fetchedJson}`
					)
				}
				assert.deepEqual(
					[at(a, "badInput", "tag"), at(a, "badInput", "error", "tag")],
					["Refused", "InputRefused"],
					`400 InputRefused on non-NFC text (${arm})`
				)
			}

			assert.equal(
				at(out, "shopListed", "tag"),
				"Ok",
				`200 GET list read: ${writeJson(at(out, "shopListed"))}`
			)
			const listedData = at(out, "shopListed", "data")
			assert.ok(
				isArray(listedData) && listedData.items.length === 3,
				"GET listItems returns all 3 Payload arm items"
			)
			assert.deepEqual(
				[
					at(out, "shopExpectedRefusal", "tag"),
					at(out, "shopExpectedRefusal", "error", "tag"),
					at(out, "shopExpectedRefusal", "error", "code"),
					at(out, "shopExpectedRefusal", "error", "constraint")
				],
				["Refused", "ExpectedRefusal", "duplicateSeq", "uniqueSeq"],
				`409 ExpectedRefusal decodes typed arm: ${writeJson(at(out, "shopExpectedRefusal"))}`
			)
		})
	)

export const generatedClientCoversEveryHttpRouteKindEndToEndOnPg19 = property.exhaust(
	finite((source) =>
		source.draw(
			element([
				"ClientRoutes + Shop: same-origin loopback HTTP + Headless Chrome, snapshot, query defaults, validator 304, POST 201, If-Match 428/412/200, PATCH 202, DELETE 204, immutable, bigint/sha256/sum arms"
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
						const cleanup = Effect.all([
							dropRoles(clone.member, clone.name, routesRoot),
							dropRoles(clone.member, clone.name, shopRoot)
						])
						yield* cleanup
						yield* sequence(checkoutRoot, clone.member, clone.name).pipe(Effect.ensuring(cleanup))
					})
				),
		oracle: {
			kind: "specification",
			name: "NEW-5 + NEW-1 + NEW-2 + NEW-4 browser-safe clients driven inside real Headless Chrome over same-origin loopback node:http + gEdge.mount and live PG19"
		},
		box: "ClientRoutes and Shop installations over same-origin loopback HTTP + Headless Chrome covering every HTTP route kind and payload arm",
		kept: [],
		kills: []
	}
)
