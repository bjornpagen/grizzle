/**
 * Browser-safe typed HTTP client end to end on stock PostgreSQL 19 (NEW-5): client.schema.ts drafted
 * (`grizzle migrate new`), generated (`grizzle generate`), checked (`grizzle check`, including drift detection on
 * `clients/Shop/app.client.g.ts`), typechecked under a pure browser tsconfig (`lib: ["es2022", "dom"]`, `types: []`,
 * `strict`, `isolatedDeclarations`, zero Node/run/edge/effect imports), applied (`grizzle migrate`), mounted with
 * `gEdge.mount` (real RS256 Clerk JWT verification + PG19 pools), and driven through the generated browser-safe client
 * backed by `mounted.fetch`.
 *
 * Verifies full round-trip encode -> edge -> PG19 -> edge -> decode for:
 * - `routes` manifest inventory in exact order;
 * - `200` GET reads (list + nested children + path param percent-encoding + bigint > 2^53 + timestamp + sha256 + sum + enum);
 * - `200` POST writes with read-back, expected conflict arm (`duplicateSeq`), and path-bound POST parameter;
 * - `400` `InputRefused` (non-NFC text);
 * - `401` `Unauthorized` (missing bearer token);
 * - `403` `Forbidden` (verified session token lacking `EditorClaim.role`).
 */

import { isObject, type Json, readJson, writeJson } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, Stream, String as Str } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { asSuperuser, dropRoles, grizzle, node } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of a blank database may take.
 *
 * @limitKind provisional
 * @owner the generated browser-safe HTTP client PG19 test (test/pg/edge/client.test.ts)
 * @unit milliseconds of CPU
 * @scope one template build of a blank database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const blankDb = Template.database({
	declaredIn: import.meta,
	name: "edge-http-client",
	content: "a blank database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Shop"

type PayloadArm = "note" | "score" | "blank"

const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	yield* fs.copyFile(`${checkoutRoot}/test/pg/edge/client.schema.ts`, `${dir}/client.schema.ts`)
	yield* fs.writeFileString(
		`${dir}/grizzle.config.ts`,
		Arr.join(
			[
				`import type * as gConfig from "@bjornpagen/grizzle"`,
				`export default { modules: ["client.schema.ts"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] } satisfies gConfig.Config`
			],
			"\n"
		)
	)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

/** Pure browser strict TypeScript check (lib: es2022 + dom, zero Node types, isolatedDeclarations). */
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
					rootDir: "clients/Shop",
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
				files: ["clients/Shop/app.client.g.ts"]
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
		assert.equal(Number(status), 0, `pure browser tsc failed: ${stdout}\n${stderr}`)
	})

const hostRunner = (checkoutRoot: string, arm: PayloadArm) =>
	Arr.join(
		[
			`import { Effect, Redacted } from "effect"`,
			`import { Jwk, Jws } from "effect/jose"`,
			`import * as M from "./client.schema.g.js"`,
			`import * as Client from "./clients/Shop/app.client.g.ts"`,
			`import { clerkCrypto } from "${checkoutRoot}/packages/edge/src/clerk.ts"`,
			`import { mount } from "${checkoutRoot}/packages/edge/src/mount.ts"`,
			`const issuer = "https://clerk.client.example"`,
			`const origin = "https://app.client.example"`,
			`const farFuture = 2 ** 40`,
			`const pair = await Effect.runPromise(Jwk.generateKeyPair({ algorithm: "RS256", kid: "k1", modulusLength: 2048 }).pipe(Effect.provide(clerkCrypto)))`,
			`const pub = await Effect.runPromise(Jwk.importPublic(pair.publicKey, "RS256").pipe(Effect.provide(clerkCrypto)))`,
			`const priv = await Effect.runPromise(Jwk.importPrivate(pair.privateKey, "RS256").pipe(Effect.provide(clerkCrypto)))`,
			`const pem = await Effect.runPromise(Jwk.exportSpki(pub, { format: "pem" }).pipe(Effect.provide(clerkCrypto)))`,
			`const sign = async (extra) => Redacted.value(await Effect.runPromise(Jws.sign(new TextEncoder().encode(JSON.stringify({ azp: origin, exp: farFuture, iat: 0, iss: issuer, nbf: 0, sid: "sess_1", sts: "active", sub: "user_1", v: 2, ...extra })), priv, { typ: "JWT" }).pipe(Effect.provide(clerkCrypto))))`,
			`const editorJwt = await sign({ role: "editor" })`,
			`const plainJwt = await sign({})`,
			`const reach = { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }`,
			`const mounted = mount({`,
			`  modules: [M.appEndpoints],`,
			`  clerk: { issuer, jwtKey: () => pem, authorizedParties: [origin], tokenLifetimeSeconds: farFuture, backend: { tag: "Api", apiUrl: "https://api.clerk.example", secretKey: () => "sk_test", organizations: [] } },`,
			`  mcp: { tag: "Unserved" },`,
			`  onCommit: { tag: "None" },`,
			`  denWake: { tag: "None" },`,
			`  kind: "node",`,
			`  host: { env: {}, reach, credential: { tag: "Peer" }, deploymentId: "client-e2e", sqlTools: [] }`,
			`})`,
			`let authHeaders = {}`,
			`const client = Client.createClient({`,
			`  baseUrl: origin,`,
			`  fetch: (input, init) => mounted.fetch(new Request(input, init)),`,
			`  headers: () => authHeaders`,
			`})`,
			`const digest = Uint8Array.from({ length: 32 }, (_, i) => (i * 7 + 3) & 0xff)`,
			`const arm = ${JSON.stringify(arm)}`,
			`const payload = arm === "note" ? { tag: "note", body: "hello browser client" } : arm === "score" ? { tag: "score", points: -9_007_199_254_740_997n } : { tag: "blank" }`,
			`const id = "item/with space " + arm`,
			`const seq = 9_007_199_254_740_995n`,
			`try {`,
			`  authHeaders = {}`,
			`  const unauth = await client.listItems({}, Client.noHeaders)`,
			`  authHeaders = { authorization: "Bearer " + plainJwt }`,
			`  const forbidden = await client.listItems({}, Client.noHeaders)`,
			`  authHeaders = { authorization: "Bearer " + editorJwt }`,
			`  const created = await client.createItem({ id, seq, status: "published", payload, digest, tag: "alpha" }, Client.noHeaders)`,
			`  const duplicate = await client.createItem({ id: "other-" + arm, seq, status: "draft", payload: { tag: "blank" }, digest, tag: "dup" }, Client.noHeaders)`,
			`  const tagged = await client.addTag({ id, label: "beta" }, Client.noHeaders)`,
			`  const fetched = await client.getItem({ id }, Client.noHeaders)`,
			`  const page1 = await client.pageTags({ input: { id }, size: 1, from: { tag: "First" } }, Client.noHeaders)`,
			`  const page2 = page1.tag === "Ok" && page1.data.after.tag === "More" ? await client.pageTags({ input: { id }, size: 1, from: { tag: "After", cursor: page1.data.after.cursor } }, Client.noHeaders) : page1`,
			`  const encodePageBody = Client.routeCodecs.pageTags.encodeBody({ input: { id }, size: 1, from: { tag: "First" } })`,
			`  const encodePageFromBody = Client.routeCodecs.pageTagsFrom.encodeBody({ input: { id, minSeq: Client.queryDefaultUse, tagGuard: Client.ifMatchStamp("alpha"), maxLabel: "zeta" }, size: 5, from: { tag: "First" } })`,
			`  const pageDefaultQuery = await client.pageTagsFrom({ input: { id, minSeq: Client.queryDefaultUse, tagGuard: Client.ifMatchStamp("alpha"), maxLabel: "zeta" }, size: 5, from: { tag: "First" } }, Client.noHeaders)`,
			`  const pageExplicitQuery = await client.pageTagsFrom({ input: { id, minSeq: Client.queryValue(seq), tagGuard: Client.ifMatchStamp("beta"), maxLabel: "zeta" }, size: 5, from: { tag: "First" } }, Client.noHeaders)`,
			`  const pageFilteredOutQuery = await client.pageTagsFrom({ input: { id, minSeq: Client.queryValue(seq + 1n), tagGuard: Client.ifMatchStamp("alpha"), maxLabel: "zeta" }, size: 5, from: { tag: "First" } }, Client.noHeaders)`,
			`  const pageIfMatch428 = await client.pageTagsFrom({ input: { id, minSeq: Client.queryDefaultUse, tagGuard: Client.ifMatchAbsent, maxLabel: "zeta" }, size: 5, from: { tag: "First" } }, Client.noHeaders)`,
			`  const listed = await client.listItems({}, Client.noHeaders)`,
			`  const badInput = await client.addTag({ id, label: "cafe\\u0301" }, Client.noHeaders)`,
			`  const expectedClient = Client.createClient({`,
			`    baseUrl: origin,`,
			`    fetch: () => Promise.resolve(new Response(JSON.stringify({ _tag: "ExpectedRefusal", code: "duplicateSeq", constraint: "uniqueSeq" }), { status: 409, headers: { "content-type": "application/json" } })),`,
			`    headers: () => ({})`,
			`  })`,
			`  const expectedRefusal = await expectedClient.createItem({ id, seq, status: "published", payload, digest, tag: "alpha" }, Client.noHeaders)`,
			`  const builtPath = Client.routeCodecs.getItem.buildPath({ id })`,
			`  const encodeTagBody = Client.routeCodecs.addTag.encodeBody({ id, label: "beta" })`,
			`  const replacer = (_k, v) => typeof v === "bigint" ? v.toString() + "n" : v instanceof Uint8Array ? Array.from(v) : v`,
			`  console.log(JSON.stringify({`,
			`    routes: Client.routes,`,
			`    builtPath,`,
			`    encodeTagBody,`,
			`    encodePageBody,`,
			`    page1,`,
			`    page2,`,
			`    encodePageFromBody,`,
			`    pageDefaultQuery,`,
			`    pageExplicitQuery,`,
			`    pageFilteredOutQuery,`,
			`    pageIfMatch428,`,
			`    unauth,`,
			`    forbidden,`,
			`    created,`,
			`    duplicate,`,
			`    tagged,`,
			`    fetched,`,
			`    listed,`,
			`    badInput,`,
			`    expectedRefusal`,
			`  }, replacer))`,
			`} finally {`,
			`  await mounted.dispose()`,
			`}`
		],
		"\n"
	)

const jsonOf = (text: string, what: string): Json => {
	const read = readJson(text)
	return read.tag === "Read" ? read.value : assert.fail(`${what} is no JSON: ${text}`)
}

const at = (value: Json, ...path: ReadonlyArray<string>): Json =>
	Arr.reduce(path, value, (v, key) => (isObject(v) ? (v.members.get(key) ?? false) : false))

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

const sequence = (checkoutRoot: string, member: PgMember, database: string, arm: PayloadArm) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-edge-client-" })
			yield* projectAt(checkoutRoot, dir)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)

			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)

			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)

			const checked = yield* run(["check", "grizzle.config.ts"])
			assert.equal(checked.status, 0, `check after generate: ${Arr.join(checked.lines, "; ")}`)

			const clientPath = `${dir}/clients/Shop/app.client.g.ts`
			const clientSource = yield* fs.readFileString(clientPath)
			for (const forbidden of forbiddenTokens) {
				assert.equal(
					Str.includes(forbidden)(clientSource),
					false,
					`emitted browser client must not reference ${forbidden}`
				)
			}

			yield* browserTypecheck(checkoutRoot, dir)

			yield* fs.writeFileString(clientPath, `${clientSource}\n// drift\n`)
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

			const ran = yield* node(dir, hostRunner(checkoutRoot, arm), [], member, database, asSuperuser)
			assert.equal(ran.status, 0, `client runner: ${Arr.join(ran.lines, "; ")}`)

			const answer = jsonOf(
				Arr.last(ran.lines).pipe(Option.getOrElse(() => "")),
				"client runner answer"
			)

			assert.equal(
				at(answer, "builtPath", "path"),
				`/items/${encodeURIComponent(`item/with space ${arm}`)}`,
				"buildPath percent-encodes path parameter"
			)
			assert.equal(
				at(answer, "encodeTagBody", "text"),
				'{"label":"beta"}',
				"POST with path param omits path-bound member from JSON body"
			)
			assert.equal(
				at(answer, "encodePageBody", "text"),
				'{"input":{},"size":1,"from":{"tag":"First"}}',
				"POST page with path param omits path-bound member from body.input"
			)
			assert.equal(
				at(answer, "page1", "tag"),
				"Ok",
				`200 POST page route with path param (page 1): ${writeJson(at(answer, "page1"))}`
			)
			assert.equal(
				at(answer, "page2", "tag"),
				"Ok",
				`200 POST page route with path param (page 2): ${writeJson(at(answer, "page2"))}`
			)
			assert.equal(
				Str.includes('"label":"alpha"')(writeJson(at(answer, "page1", "data", "rows"))) &&
					Str.includes('"label":"beta"')(writeJson(at(answer, "page2", "data", "rows"))),
				true,
				`POST page with path param returns both pages in order: p1=${writeJson(at(answer, "page1"))} p2=${writeJson(at(answer, "page2"))}`
			)
			assert.deepEqual(
				[at(answer, "encodePageFromBody", "tag"), at(answer, "encodePageFromBody", "text")],
				["Body", '{"input":{"maxLabel":"zeta"},"size":5,"from":{"tag":"First"}}'],
				`POST page encodeBody omits path, defaulted query, and If-Match members while keeping unbound body members: ${writeJson(at(answer, "encodePageFromBody"))}`
			)
			assert.equal(
				at(answer, "pageDefaultQuery", "tag"),
				"Ok",
				`POST page with defaulted query + If-Match answers 200: ${writeJson(at(answer, "pageDefaultQuery"))}`
			)
			assert.equal(
				Str.includes('"label":"alpha"')(
					writeJson(at(answer, "pageDefaultQuery", "data", "rows"))
				) &&
					Str.includes('"label":"beta"')(writeJson(at(answer, "pageDefaultQuery", "data", "rows"))),
				true,
				`POST page defaulted minSeq=0 returns both tags: ${writeJson(at(answer, "pageDefaultQuery"))}`
			)
			assert.equal(
				at(answer, "pageExplicitQuery", "tag"),
				"Ok",
				`POST page with explicit bigint query + If-Match answers 200: ${writeJson(at(answer, "pageExplicitQuery"))}`
			)
			assert.equal(
				!Str.includes('"label":"alpha"')(
					writeJson(at(answer, "pageExplicitQuery", "data", "rows"))
				) &&
					Str.includes('"label":"beta"')(
						writeJson(at(answer, "pageExplicitQuery", "data", "rows"))
					),
				true,
				`POST page explicit If-Match "beta" filters to beta only: ${writeJson(at(answer, "pageExplicitQuery"))}`
			)
			assert.deepEqual(
				[
					at(answer, "pageFilteredOutQuery", "tag"),
					writeJson(at(answer, "pageFilteredOutQuery", "data", "rows"))
				],
				["Ok", "[]"],
				`POST page explicit minSeq=seq+1 filters out all rows: ${writeJson(at(answer, "pageFilteredOutQuery"))}`
			)
			assert.deepEqual(
				[at(answer, "pageIfMatch428", "tag"), at(answer, "pageIfMatch428", "error", "tag")],
				["Refused", "PreconditionRequired"],
				`POST page with absent If-Match answers 428: ${writeJson(at(answer, "pageIfMatch428"))}`
			)

			assert.deepEqual(
				[
					at(answer, "unauth", "tag"),
					at(answer, "unauth", "error", "tag"),
					at(answer, "unauth", "error", "kind")
				],
				["Refused", "Unauthorized", "noToken"],
				`401 unauth: ${writeJson(at(answer, "unauth"))}`
			)

			assert.deepEqual(
				[
					at(answer, "forbidden", "tag"),
					at(answer, "forbidden", "error", "tag"),
					at(answer, "forbidden", "error", "kind")
				],
				["Refused", "Forbidden", "forbidden"],
				`403 forbidden: ${writeJson(at(answer, "forbidden"))}`
			)

			assert.deepEqual(
				[at(answer, "created", "tag"), at(answer, "created", "data", "tag")],
				["Ok", "committed"],
				`200 write committed: ${writeJson(at(answer, "created"))}`
			)

			assert.deepEqual(
				[at(answer, "duplicate", "tag"), at(answer, "duplicate", "data", "tag")],
				["Ok", "duplicateSeq"],
				`200 expected conflict arm: ${writeJson(at(answer, "duplicate"))}`
			)

			assert.equal(
				at(answer, "tagged", "tag"),
				"Ok",
				`200 POST with path param: ${writeJson(at(answer, "tagged"))}`
			)

			assert.equal(
				at(answer, "fetched", "tag"),
				"Ok",
				`200 GET nested read: ${writeJson(at(answer, "fetched"))}`
			)
			const fetchedJson = writeJson(at(answer, "fetched", "data"))
			assert.equal(
				Str.includes('"9007199254740995n"')(fetchedJson),
				true,
				`int8 > 2^53 round-trips intact: ${fetchedJson}`
			)
			assert.equal(
				Str.includes('"label":"alpha"')(fetchedJson) && Str.includes('"label":"beta"')(fetchedJson),
				true,
				`nested tags round-trip intact: ${fetchedJson}`
			)
			if (arm === "score") {
				assert.equal(
					Str.includes('"-9007199254740997n"')(fetchedJson),
					true,
					`sum arm bigint round-trips intact: ${fetchedJson}`
				)
			}

			assert.equal(
				at(answer, "listed", "tag"),
				"Ok",
				`200 GET list read: ${writeJson(at(answer, "listed"))}`
			)

			assert.deepEqual(
				[at(answer, "badInput", "tag"), at(answer, "badInput", "error", "tag")],
				["Refused", "InputRefused"],
				`400 InputRefused on non-NFC text: ${writeJson(at(answer, "badInput"))}`
			)

			assert.deepEqual(
				[
					at(answer, "expectedRefusal", "tag"),
					at(answer, "expectedRefusal", "error", "tag"),
					at(answer, "expectedRefusal", "error", "code"),
					at(answer, "expectedRefusal", "error", "constraint")
				],
				["Refused", "ExpectedRefusal", "duplicateSeq", "uniqueSeq"],
				`409 ExpectedRefusal decodes typed arm: ${writeJson(at(answer, "expectedRefusal"))}`
			)
		})
	)

/** Every sum arm round-trips end to end through generate, gEdge.mount, PG19, and the generated browser client. */
export const generatedBrowserClientRoundTripsOverMountedEdgeAndPg19 = property.exhaust(
	finite((source) => source.draw(element(["note", "score", "blank"] as const))),
	{
		needs: { db: Database.fresh(blankDb), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			(arm) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						yield* dropRoles(clone.member, clone.name, root)
						yield* sequence(checkoutRoot, clone.member, clone.name, arm).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, root))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "NEW-5 generated browser-safe client against real gEdge.mount and PG19"
		},
		box: "each arm of Payload (note, score, blank)",
		kept: [],
		kills: []
	}
)
