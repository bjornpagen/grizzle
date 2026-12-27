/**
 * Generated browser-safe HTTP client unit tests (NEW-5):
 * 1. Every golden `.client.g.ts` under `compiler/test/lower/golden/` is 100% browser-safe (zero `import`, zero
 *    `node:*` / `pg` / `grizzle-run` / `grizzle-edge` / `effect`, zero optional `?` members) and compiles cleanly
 *    under a pure browser `tsconfig` (`lib: ["es2022", "dom"]`, `types: []`, `strict`, `isolatedDeclarations`).
 * 2. Real generated golden clients (`vector`, `owner-page`, `owned-setwise`) run cleanly over a plain Web `fetch`
 *    transport, preserving arbitrary-precision `bigint` (`> 2^53`), 32-byte `sha256` digests, `Float32Array` vectors,
 *    page requests/edges, conditional headers (`If-None-Match`, `If-Match`, `Idempotency-Key`), `ETag` / `304
 *    NotModified`, and every `ClientError` arm (`InputRefused`, `DomainRefused`, `RequestRefused`,
 *    `ConstraintRefused`, `OverShare`, `Unauthorized`, `Forbidden`, `MethodNotAllowed`, `PreconditionFailed`,
 *    `PreconditionRequired`, `UpgradeRequired`, `Stale`, `Unavailable`, `CommitUnknown`, `EngineFault`, `Unexpected`).
 */

import type * as R from "@bjornpagen/grizzle-run"
import { assert, defined } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import {
	aimed,
	boolean,
	bytes,
	codePoint,
	element,
	finite,
	type Gen,
	int,
	string as genString
} from "@bjornpagen/testing/gen"
import { type Case, type Need, NeedFailed, property } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Stream, String as Str } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as WriteClient from "#lower-golden/owned-setwise/owned_reader_app.client.g.ts"
import * as PageClient from "#lower-golden/owner-page/owned_reader_app.client.g.ts"
import * as VecClient from "#lower-golden/vector/app.client.g.ts"
import { directoryEntries, joinPath } from "#test/support/files.ts"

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

const optionalMemberPattern = regex("readonly\\s+[^:\\n;]+\\?:")

/** All golden HTTP client modules compile under pure browser DOM lib with zero forbidden imports or optional members. */
export const allGoldenClientsAreBrowserSafeAndPureBrowserTypecheck = property.exhaust(
	finite(() => "golden-clients"),
	{
		needs: { checkout: Checkout.dir },
		situations: [],
		check:
			({ checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const root = yield* checkout
						const fs = yield* FileSystem.FileSystem
						const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
						const goldenRoot = joinPath(root, "compiler/test/lower/golden")
						const entries = yield* directoryEntries(goldenRoot)
						const clientFiles = Arr.sort(
							Arr.filter(entries, Str.endsWith(".client.g.ts")),
							Str.Order
						)
						const openapiFiles = Arr.sort(
							Arr.filter(entries, Str.endsWith(".openapi.json")),
							Str.Order
						)
						assert.equal(
							clientFiles.length,
							openapiFiles.length,
							"every golden OpenAPI document has a matching browser-safe client"
						)
						assert.ok(clientFiles.length > 0, "at least one golden client exists")
						for (const rel of clientFiles) {
							const src = yield* fs.readFileString(joinPath(goldenRoot, rel))
							for (const tok of forbiddenTokens) {
								assert.equal(
									Str.includes(tok)(src),
									false,
									`${rel} must not contain forbidden token ${tok}`
								)
							}
							assert.equal(
								optionalMemberPattern.test(src),
								false,
								`${rel} must not contain optional '?' readonly members`
							)
						}
						const tmpDir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-browser-tsc-" })
						const tsconfig = joinPath(tmpDir, "tsconfig.browser.json")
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
									rootDir: goldenRoot,
									outDir: joinPath(tmpDir, "dts"),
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
								files: Arr.map(clientFiles, (rel) => joinPath(goldenRoot, rel))
							})
						)
						const handle = yield* spawner.spawn(
							ChildProcess.make(joinPath(root, "node_modules/.bin/tsc"), ["-p", tsconfig], {
								cwd: tmpDir,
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
						)
						assert.equal(Number(status), 0, `pure browser tsc failed:\n${stdout}\n${stderr}`)
					}).pipe(Effect.orDie)
				),
		oracle: {
			kind: "specification",
			name: "NEW-5 browser-safety invariant and pure browser strict TypeScript compilation"
		},
		box: "every golden HTTP client module in compiler/test/lower/golden",
		kept: [],
		kills: []
	}
)

const int64Of: Gen<bigint> = (source) =>
	(BigInt(source.draw(int(-2_147_483_648, 2_147_483_647))) << 32n) |
	BigInt(source.draw(int(0, 4_294_967_295)))

interface PageCaseInput {
	readonly kind: bigint
	readonly updatedAt: bigint
	readonly digest: Uint8Array
	readonly owner: string
	readonly withEtag: boolean
}

const pageCaseGen: Gen<PageCaseInput> = (source) => ({
	kind: source.draw(int64Of),
	updatedAt: source.draw(int64Of),
	digest: source.draw(bytes({ min: 32, max: 32 })),
	owner: source.draw(genString(codePoint(0x61, 0x7a), { min: 1, max: 16 })),
	withEtag: source.draw(boolean)
})

/** Real generated golden clients encode and decode arbitrary int64, sha256, vectors, pages, ETags and 304 over Web fetch. */
export const generatedClientRoundTripsBigIntSha256PageVectorAndConditionalHeaders =
	property.explore(pageCaseGen, {
		needs: {},
		situations: [],
		check:
			() =>
			({ kind, updatedAt, digest, owner, withEtag }) =>
				Effect.gen(function* () {
					assert.deepEqual(
						Arr.map(VecClient.routes, (r) => ({
							name: r.name,
							method: r.method,
							path: r.path,
							status: r.status,
							bodyMode: r.bodyMode,
							cache: r.cache,
							ifMatch: r.ifMatch
						})),
						[
							{
								name: "distanceSmall",
								method: "POST",
								path: "/distance-small",
								status: 200,
								bodyMode: "json",
								cache: { kind: "noStore" },
								ifMatch: { kind: "none" }
							},
							{
								name: "echoSmall",
								method: "POST",
								path: "/echo-small",
								status: 200,
								bodyMode: "json",
								cache: { kind: "noStore" },
								ifMatch: { kind: "none" }
							}
						],
						"vector routes manifest preserves order and metadata"
					)
					assert.equal(PageClient.routes[0].kind, "Page", "page manifest records Page kind")
					assert.equal(WriteClient.routes[0].kind, "Write", "write manifest records Write kind")

					const etagText = `W/"v1:${owner}"`
					const seen: Array<{
						readonly url: string
						readonly method: string
						readonly headers: Headers
						readonly body: string
					}> = []

					const pageFetch: typeof globalThis.fetch = (input, init) => {
						const req = new Request(input, init)
						return req.text().then((body) => {
							seen.push({ url: req.url, method: req.method, headers: req.headers, body })
							if (req.headers.get("if-none-match") === etagText) {
								return new Response(null, {
									status: 304,
									headers: { etag: etagText, "cache-control": "private, no-cache" }
								})
							}
							const headers = withEtag
								? {
										"content-type": "application/json",
										etag: etagText,
										"cache-control": "private, no-cache"
									}
								: { "content-type": "application/json" }
							return new Response(
								`{"rows":[{"identifier":${JSON.stringify(owner)},"updatedAt":${updatedAt.toString()}}],"before":{"tag":"End"},"after":{"tag":"More","cursor":"cur_1"}}`,
								{ status: 200, headers }
							)
						})
					}

					const pageClient = PageClient.createClient({
						baseUrl: "https://api.example.test/",
						fetch: pageFetch,
						headers: () => ({ authorization: "Bearer tok_1" })
					})

					const req: PageClient.owned_reader_app_reader_pageOwnerIdentifierAsc$Request = {
						input: { kind, owner, ownerDigest: digest },
						size: 25,
						from: { tag: "First" }
					}
					const okRes = yield* Effect.promise(() =>
						pageClient.owned_reader_app_reader_pageOwnerIdentifierAsc(req, PageClient.noHeaders)
					)
					assert.equal(okRes.tag, "Ok", "200 page decodes to Ok")
					if (okRes.tag === "Ok") {
						assert.equal(okRes.status, 200)
						assert.deepEqual(
							okRes.etag,
							withEtag ? { tag: "Etag", value: etagText } : { tag: "NoEtag" }
						)
						assert.deepEqual(
							okRes.cacheControl,
							withEtag ? { tag: "Present", value: "private, no-cache" } : { tag: "Absent" }
						)
						assert.equal(okRes.data.rows.length, 1)
						assert.equal(okRes.data.rows[0]?.identifier, owner)
						assert.equal(okRes.data.rows[0]?.updatedAt, updatedAt)
						assert.deepEqual(okRes.data.before, { tag: "End" })
						assert.deepEqual(okRes.data.after, { tag: "More", cursor: "cur_1" })
					}
					const sent = defined(seen[0], "fetch received the request")
					assert.equal(
						sent.url,
						"https://api.example.test/owned_reader_app/reader/pageOwnerIdentifierAsc"
					)
					assert.equal(sent.headers.get("authorization"), "Bearer tok_1")
					assert.equal(sent.headers.get("content-type"), "application/json")
					assert.equal(Str.includes(`"kind":${kind.toString()}`)(sent.body), true)

					const notModRes = yield* Effect.promise(() =>
						pageClient.owned_reader_app_reader_pageOwnerIdentifierAsc(
							req,
							PageClient.withIfNoneMatch({ tag: "Etag", value: etagText })
						)
					)
					assert.deepEqual(notModRes, {
						tag: "NotModified",
						etag: { tag: "Etag", value: etagText },
						cacheControl: { tag: "Present", value: "private, no-cache" }
					})

					const vecFetch: typeof globalThis.fetch = (_input, _init) =>
						Promise.resolve(
							new Response(`[{"distance":0.25,"embedding":[1,0,0],"id":"v1"}]`, {
								status: 200,
								headers: { "content-type": "application/json" }
							})
						)
					const vecClient = VecClient.createClient({
						baseUrl: "",
						fetch: vecFetch,
						headers: () => ({})
					})
					const vecRes = yield* Effect.promise(() =>
						vecClient.distanceSmall({ query: new Float32Array([1, 0, 0]) }, VecClient.noHeaders)
					)
					assert.equal(vecRes.tag, "Ok", "Float32Array vector round-trips cleanly")
					if (vecRes.tag === "Ok") {
						assert.deepEqual(vecRes.data, [{ distance: 0.25, embedding: [1, 0, 0], id: "v1" }])
					}
				}),
		oracle: {
			kind: "specification",
			name: "NEW-5 wire encoding/decoding for int64, sha256, Float32Array vectors, pages, ETags and 304"
		},
		kept: [],
		kills: []
	})

const errorKinds = [
	"InputRefused",
	"DomainRefused",
	"RequestRefusedInput",
	"UnauthorizedNoToken",
	"UnauthorizedExpired",
	"ForbiddenClaims",
	"ForbiddenNotPermitted",
	"MethodNotAllowed",
	"ConstraintConfirmed",
	"ConstraintConcurrent",
	"ConstraintNotReported",
	"OverShare",
	"PreconditionFailed",
	"PreconditionRequired",
	"UpgradeRequired",
	"StaleBehind",
	"StaleMigrated",
	"UnavailableJson",
	"UnavailablePlain",
	"CommitUnknown",
	"EngineFault",
	"Malformed200",
	"WrongSuccessStatus",
	"UnknownStatus"
] as const

type ErrorKind = (typeof errorKinds)[number]

const responseFor = (kind: ErrorKind): Response => {
	const jsonHeaders = { "content-type": "application/json" }
	switch (kind) {
		case "InputRefused":
			return new Response('{"_tag":"InputRefused","path":["rows","0","id"],"fault":"bad"}', {
				status: 400,
				headers: jsonHeaders
			})
		case "DomainRefused":
			return new Response(
				'{"_tag":"DomainRefused","schema":"Shop","domain":"ItemId","constraint":"c1"}',
				{ status: 400, headers: jsonHeaders }
			)
		case "RequestRefusedInput":
			return new Response('{"_tag":"RequestRefused","kind":"input","message":"not json"}', {
				status: 400,
				headers: jsonHeaders
			})
		case "UnauthorizedNoToken":
			return new Response('{"_tag":"RequestRefused","kind":"noToken","message":"missing bearer"}', {
				status: 401,
				headers: jsonHeaders
			})
		case "UnauthorizedExpired":
			return new Response('{"_tag":"RequestRefused","kind":"tokenExpired","message":"expired"}', {
				status: 401,
				headers: jsonHeaders
			})
		case "ForbiddenClaims":
			return new Response('{"_tag":"RequestRefused","kind":"forbidden","message":"bad claims"}', {
				status: 403,
				headers: jsonHeaders
			})
		case "ForbiddenNotPermitted":
			return new Response('{"_tag":"NotPermitted"}', { status: 403, headers: jsonHeaders })
		case "MethodNotAllowed":
			return new Response('{"_tag":"RequestRefused","kind":"method","message":"POST alone"}', {
				status: 405,
				headers: { ...jsonHeaders, allow: "GET, POST" }
			})
		case "ConstraintConfirmed":
			return new Response(
				'{"_tag":"Refused","constraint":"item_key","violating":{"tag":"Confirmed","keys":[{"id":"i1"}]}}',
				{ status: 409, headers: jsonHeaders }
			)
		case "ConstraintConcurrent":
			return new Response(
				'{"_tag":"Refused","constraint":"item_key","violating":{"tag":"ConcurrentChange"}}',
				{ status: 409, headers: jsonHeaders }
			)
		case "ConstraintNotReported":
			return new Response(
				'{"_tag":"Refused","constraint":"item_period","violating":{"tag":"NotReported"}}',
				{ status: 409, headers: jsonHeaders }
			)
		case "OverShare":
			return new Response('{"_tag":"OverShare","taking":500,"share":100}', {
				status: 413,
				headers: jsonHeaders
			})
		case "PreconditionFailed":
			return new Response(
				'{"_tag":"RequestRefused","kind":"precondition","message":"stale etag"}',
				{ status: 412, headers: jsonHeaders }
			)
		case "PreconditionRequired":
			return new Response(
				'{"_tag":"RequestRefused","kind":"precondition","message":"missing If-Match"}',
				{ status: 428, headers: jsonHeaders }
			)
		case "UpgradeRequired":
			return new Response('{"_tag":"RequestRefused","kind":"skew","message":"reload client"}', {
				status: 426,
				headers: jsonHeaders
			})
		case "StaleBehind":
			return new Response('{"_tag":"Stale","reason":"Behind"}', {
				status: 503,
				headers: jsonHeaders
			})
		case "StaleMigrated":
			return new Response('{"_tag":"Stale","reason":"Migrated"}', {
				status: 503,
				headers: jsonHeaders
			})
		case "UnavailableJson":
			return new Response(
				'{"_tag":"Unavailable","retry":"safe","phase":"connect","detail":"busy"}',
				{ status: 503, headers: jsonHeaders }
			)
		case "UnavailablePlain":
			return new Response("edge overloaded", { status: 503 })
		case "CommitUnknown":
			return new Response('{"_tag":"CommitUnknown","retry":"never","phase":"commit"}', {
				status: 500,
				headers: jsonHeaders
			})
		case "EngineFault":
			return new Response('{"_tag":"EngineFault","sqlstate":"XX000","message":"boom"}', {
				status: 500,
				headers: jsonHeaders
			})
		case "Malformed200":
			return new Response('{"wrong":"shape"}', { status: 200, headers: jsonHeaders })
		case "WrongSuccessStatus":
			return new Response(`[{"distance":0.25,"embedding":[1,0,0],"id":"v1"}]`, {
				status: 201,
				headers: jsonHeaders
			})
		case "UnknownStatus":
			return new Response("teapot", { status: 418 })
	}
}

const expectedTagFor = (kind: ErrorKind): VecClient.ClientError["tag"] => {
	switch (kind) {
		case "InputRefused":
			return "InputRefused"
		case "DomainRefused":
			return "DomainRefused"
		case "RequestRefusedInput":
			return "RequestRefused"
		case "UnauthorizedNoToken":
		case "UnauthorizedExpired":
			return "Unauthorized"
		case "ForbiddenClaims":
		case "ForbiddenNotPermitted":
			return "Forbidden"
		case "MethodNotAllowed":
			return "MethodNotAllowed"
		case "ConstraintConfirmed":
		case "ConstraintConcurrent":
		case "ConstraintNotReported":
			return "ConstraintRefused"
		case "OverShare":
			return "OverShare"
		case "PreconditionFailed":
			return "PreconditionFailed"
		case "PreconditionRequired":
			return "PreconditionRequired"
		case "UpgradeRequired":
			return "UpgradeRequired"
		case "StaleBehind":
		case "StaleMigrated":
			return "Stale"
		case "UnavailableJson":
		case "UnavailablePlain":
			return "Unavailable"
		case "CommitUnknown":
			return "CommitUnknown"
		case "EngineFault":
			return "EngineFault"
		case "Malformed200":
		case "WrongSuccessStatus":
		case "UnknownStatus":
			return "Unexpected"
	}
}

const staleReasonUnion = regex("export type StaleReason = ([^\\n]+)")
const quotedLiteral = regex('"([^"]+)"', "g")

const staleReasonFromRun = (reason: R.StaleReason): VecClient.StaleReason => reason
const staleReasonToRun = (reason: VecClient.StaleReason): R.StaleReason => reason

const knownStaleReasons = ["Behind", "Migrating", "Migrated", "NotInstalled"] as const

/**
 * The CPU reading packages/run/src/program.ts once per worker may spend.
 *
 * @limitKind provisional
 * @owner the generated browser client unit tests (test/unit/cli/client.test.ts)
 * @unit milliseconds of CPU
 * @scope one read of packages/run/src/program.ts per worker
 * @guards an open that hangs holds a worker without bound
 */
const staleReasonsNeedBudgetMillis = 1_000

/** Reads the server `StaleReason` union arms from `packages/run/src/program.ts` under `Checkout.dir` once per worker. */
const serverStaleReasonsNeed: Need<ReadonlyArray<string>> = {
	key: "test/unit/cli/client.test.ts#serverStaleReasons",
	budget: staleReasonsNeedBudgetMillis,
	runNeeds: [],
	open: Effect.map(
		Effect.gen(function* () {
			const takeCheckout = yield* Checkout.dir.open
			const checkoutRoot = yield* takeCheckout
			const fs = yield* FileSystem.FileSystem
			const programSrc = yield* fs
				.readFileString(joinPath(checkoutRoot, "packages/run/src/program.ts"))
				.pipe(
					Effect.mapError((error) =>
						NeedFailed.make({
							need: "serverStaleReasons",
							message: `could not read packages/run/src/program.ts: ${String(error)}`
						})
					)
				)
			const unionMatch = staleReasonUnion.exec(programSrc)
			const unionText = defined(unionMatch?.[1], "StaleReason declaration in packages/run")
			return Arr.map(Arr.fromIterable(Str.matchAll(quotedLiteral)(unionText)), (m) =>
				defined(m[1], "StaleReason arm")
			)
		}),
		(reasons) => Effect.succeed(reasons)
	)
}

type SurrogateKind = "highOnly" | "lowOnly" | "swappedPair"
type BadHeaderKind = "nonLatin1" | "cr" | "lf" | "crlf" | "nul"
type HeaderSlot = "if-none-match" | "idempotency-key" | "extra"

type TransportSituation =
	| "lone high surrogate"
	| "lone low surrogate"
	| "swapped surrogate pair"
	| "non-latin1 header"
	| "crlf header"
	| "nul header"
	| "stale Behind"
	| "stale Migrating"
	| "stale Migrated"
	| "stale NotInstalled"

interface TransportCase {
	readonly validId: string
	readonly prefix: string
	readonly suffix: string
	readonly surrogateKind: SurrogateKind
	readonly highUnit: number
	readonly lowUnit: number
	readonly headerKind: BadHeaderKind
	readonly headerSlot: HeaderSlot
	readonly headerPrefix: string
	readonly headerSuffix: string
	readonly extraHeaderName: string
	readonly nonLatinChar: number
	readonly staleReason: VecClient.StaleReason
	readonly unknownReasonSuffix: string
}

const safeAscii = codePoint(0x61, 0x7a)
const headerTokenChar = codePoint(0x61, 0x7a)

const transportCaseOf =
	(
		surrogateGen: Gen<SurrogateKind>,
		headerKindGen: Gen<BadHeaderKind>,
		staleReasonGen: Gen<VecClient.StaleReason>
	): Gen<TransportCase> =>
	(source) => ({
		validId: source.draw(genString(safeAscii, { min: 1, max: 16 })),
		prefix: source.draw(genString(safeAscii, { min: 0, max: 8 })),
		suffix: source.draw(genString(safeAscii, { min: 0, max: 8 })),
		surrogateKind: source.draw(surrogateGen),
		highUnit: source.draw(int(0xd800, 0xdbff)),
		lowUnit: source.draw(int(0xdc00, 0xdfff)),
		headerKind: source.draw(headerKindGen),
		headerSlot: source.draw(element(["if-none-match", "idempotency-key", "extra"] as const)),
		headerPrefix: source.draw(genString(safeAscii, { min: 0, max: 8 })),
		headerSuffix: source.draw(genString(safeAscii, { min: 0, max: 8 })),
		extraHeaderName: `x-${source.draw(genString(headerTokenChar, { min: 1, max: 8 }))}`,
		nonLatinChar: source.draw(int(0x0100, 0x20ac)),
		staleReason: source.draw(staleReasonGen),
		unknownReasonSuffix: source.draw(genString(safeAscii, { min: 1, max: 12 }))
	})

const allSurrogates = element(["highOnly", "lowOnly", "swappedPair"] as const)
const allBadHeaders = element(["nonLatin1", "cr", "lf", "crlf", "nul"] as const)
const allStaleReasons = element(knownStaleReasons)

const transportCaseSpace = aimed<TransportCase, TransportSituation>(
	transportCaseOf(allSurrogates, allBadHeaders, allStaleReasons),
	{
		"lone high surrogate": transportCaseOf(
			element(["highOnly"] as const),
			allBadHeaders,
			allStaleReasons
		),
		"lone low surrogate": transportCaseOf(
			element(["lowOnly"] as const),
			allBadHeaders,
			allStaleReasons
		),
		"swapped surrogate pair": transportCaseOf(
			element(["swappedPair"] as const),
			allBadHeaders,
			allStaleReasons
		),
		"non-latin1 header": transportCaseOf(
			allSurrogates,
			element(["nonLatin1"] as const),
			allStaleReasons
		),
		"crlf header": transportCaseOf(
			allSurrogates,
			element(["cr", "lf", "crlf"] as const),
			allStaleReasons
		),
		"nul header": transportCaseOf(allSurrogates, element(["nul"] as const), allStaleReasons),
		"stale Behind": transportCaseOf(allSurrogates, allBadHeaders, element(["Behind"] as const)),
		"stale Migrating": transportCaseOf(
			allSurrogates,
			allBadHeaders,
			element(["Migrating"] as const)
		),
		"stale Migrated": transportCaseOf(allSurrogates, allBadHeaders, element(["Migrated"] as const)),
		"stale NotInstalled": transportCaseOf(
			allSurrogates,
			allBadHeaders,
			element(["NotInstalled"] as const)
		)
	}
)

const loneSurrogateText = (sample: TransportCase): string => {
	const bad =
		sample.surrogateKind === "highOnly"
			? String.fromCharCode(sample.highUnit)
			: sample.surrogateKind === "lowOnly"
				? String.fromCharCode(sample.lowUnit)
				: String.fromCharCode(sample.lowUnit, sample.highUnit)
	return `${sample.prefix}${bad}${sample.suffix}`
}

const badHeaderValue = (sample: TransportCase): string => {
	const bad =
		sample.headerKind === "nonLatin1"
			? String.fromCodePoint(sample.nonLatinChar)
			: sample.headerKind === "cr"
				? "\r"
				: sample.headerKind === "lf"
					? "\n"
					: sample.headerKind === "crlf"
						? "\r\n"
						: "\0"
	return `${sample.headerPrefix}${bad}${sample.headerSuffix}`
}

const requestHeadersForBad = (
	sample: TransportCase,
	value: string
): { readonly headers: VecClient.RequestHeaders; readonly expectedName: string } => {
	if (sample.headerSlot === "if-none-match") {
		return {
			headers: VecClient.withIfNoneMatch({ tag: "Etag", value }),
			expectedName: "if-none-match"
		}
	}
	if (sample.headerSlot === "idempotency-key") {
		return {
			headers: {
				ifNoneMatch: VecClient.headerAbsent,
				ifMatch: VecClient.headerAbsent,
				idempotencyKey: VecClient.headerValue(value),
				extra: {}
			},
			expectedName: "idempotency-key"
		}
	}
	return {
		headers: {
			ifNoneMatch: VecClient.headerAbsent,
			ifMatch: VecClient.headerAbsent,
			idempotencyKey: VecClient.headerAbsent,
			extra: { [sample.extraHeaderName]: value }
		},
		expectedName: sample.extraHeaderName
	}
}

/**
 * Browser-safe transport invariants (Reviewer H 18, 20, 21):
 * - `transport.fetch` is called unbound (`this === undefined`), never as a method of `transport`;
 * - lone UTF-16 surrogates (high-only, low-only, swapped pair at arbitrary string positions) in JSON bodies are refused
 *   client-side as `InputRefused` without calling `fetch`;
 * - non-Latin1, CR, LF, CRLF, and NUL header values across standard and extra headers are refused client-side before `fetch`;
 * - `StaleReason` matches `packages/run/src/program.ts`'s exact server list (`Behind | Migrating | Migrated | NotInstalled`).
 */
export const generatedClientHoldsBrowserFetchReceiverSurrogateRefusalAndServerStaleReasons =
	property.explore(transportCaseSpace, {
		needs: { checkout: Checkout.dir, serverReasons: serverStaleReasonsNeed },
		check:
			({ serverReasons }, c: Case<TransportSituation>) =>
			(sample: TransportCase) =>
				Effect.gen(function* () {
					const reasons = yield* serverReasons
					assert.deepEqual(
						reasons,
						knownStaleReasons,
						"server StaleReason arms match generated client StaleReason arms"
					)

					let fetchCalls = 0
					const strictFetch: typeof globalThis.fetch = function (this: unknown, input, init) {
						if (this !== undefined) {
							throw new TypeError("Illegal invocation")
						}
						fetchCalls += 1
						const req = new Request(input, init)
						const parsed = new URL(req.url)
						assert.equal(parsed.pathname, "/echo-small")
						return Promise.resolve(
							new Response(
								`[{"embedding":[1,0,0],"id":${JSON.stringify(sample.validId)},"probe":[1,0,0]}]`,
								{
									status: 200,
									headers: { "content-type": "application/json" }
								}
							)
						)
					}

					const strictClient = VecClient.createClient({
						baseUrl: "https://edge.example.test",
						fetch: strictFetch,
						headers: () => ({ authorization: "Bearer jwt_1" })
					})

					const okRes = yield* Effect.promise(() =>
						strictClient.echoSmall({ id: sample.validId, probe: [1, 0, 0] }, VecClient.noHeaders)
					)
					assert.equal(okRes.tag, "Ok", "strict unbound fetch succeeds without Illegal invocation")
					assert.equal(fetchCalls, 1)

					const badText = loneSurrogateText(sample)
					const badBodyRes = yield* Effect.promise(() =>
						strictClient.echoSmall({ id: badText, probe: [1, 0, 0] }, VecClient.noHeaders)
					)
					assert.equal(fetchCalls, 1, "lone surrogate body refused before calling fetch")
					assert.deepEqual(badBodyRes, {
						tag: "Refused",
						status: 400,
						error: { tag: "InputRefused", path: ["id"], fault: "string holds lone surrogate" }
					})

					const encodedBad = VecClient.routeCodecs.echoSmall.encodeBody({
						id: badText,
						probe: [1, 0, 0]
					})
					assert.deepEqual(encodedBad, {
						tag: "Refused",
						path: ["id"],
						fault: "string holds lone surrogate"
					})

					const badHdr = badHeaderValue(sample)
					const { headers: badHeaders, expectedName } = requestHeadersForBad(sample, badHdr)
					const badHeaderRes = yield* Effect.promise(() =>
						strictClient.echoSmall({ id: sample.validId, probe: [1, 0, 0] }, badHeaders)
					)
					assert.equal(
						fetchCalls,
						1,
						`invalid header (${sample.headerKind}) in ${expectedName} refused before fetch`
					)
					assert.deepEqual(badHeaderRes, {
						tag: "Refused",
						status: 400,
						error: {
							tag: "InputRefused",
							path: ["headers", expectedName],
							fault: "header value contains invalid character"
						}
					})

					assert.equal(
						staleReasonToRun(staleReasonFromRun(sample.staleReason)),
						sample.staleReason,
						"bidirectional StaleReason assignability holds"
					)

					const staleClient = VecClient.createClient({
						baseUrl: "https://edge.example.test",
						fetch: () =>
							Promise.resolve(
								new Response(JSON.stringify({ _tag: "Stale", reason: sample.staleReason }), {
									status: 503,
									headers: { "content-type": "application/json" }
								})
							),
						headers: () => ({})
					})
					const staleRes = yield* Effect.promise(() =>
						staleClient.distanceSmall({ query: [1, 0, 0] }, VecClient.noHeaders)
					)
					const decodedReason: string =
						staleRes.tag === "Refused" && staleRes.error.tag === "Stale"
							? staleRes.error.reason
							: assert.fail(`server StaleReason ${sample.staleReason} did not decode to Stale`)
					assert.equal(decodedReason, sample.staleReason)

					const unknownReason = `Incompatible_${sample.unknownReasonSuffix}`
					const incompatClient = VecClient.createClient({
						baseUrl: "https://edge.example.test",
						fetch: () =>
							Promise.resolve(
								new Response(JSON.stringify({ _tag: "Stale", reason: unknownReason }), {
									status: 503,
									headers: { "content-type": "application/json" }
								})
							),
						headers: () => ({})
					})
					const incompatRes = yield* Effect.promise(() =>
						incompatClient.distanceSmall({ query: [1, 0, 0] }, VecClient.noHeaders)
					)
					assert.equal(incompatRes.tag, "Refused")
					if (incompatRes.tag === "Refused") {
						assert.notEqual(
							incompatRes.error.tag,
							"Stale",
							`unknown StaleReason ${unknownReason} is not decoded as Stale`
						)
					}

					if (sample.surrogateKind === "highOnly") {
						c.note("lone high surrogate")
					} else if (sample.surrogateKind === "lowOnly") {
						c.note("lone low surrogate")
					} else {
						c.note("swapped surrogate pair")
					}
					if (sample.headerKind === "nonLatin1") {
						c.note("non-latin1 header")
					} else if (sample.headerKind === "nul") {
						c.note("nul header")
					} else {
						c.note("crlf header")
					}
					c.note(`stale ${sample.staleReason}`)
				}).pipe(Effect.orDie),
		oracle: {
			kind: "specification",
			name: "Reviewer H items 18, 20, 21: unbound browser fetch, lone surrogate & header refusal, and packages/run StaleReason parity"
		},
		kept: [],
		kills: []
	})

/** Every HTTP refusal status, edge error tag, and malformed response decodes into its exact ClientError arm. */
export const generatedClientDecodesEveryErrorAndStatusArm = property.exhaust(
	finite((source) => source.draw(element(errorKinds))),
	{
		needs: {},
		situations: [],
		check: () => (kind) =>
			Effect.gen(function* () {
				const sentHeaders: Array<Headers> = []
				const client = VecClient.createClient({
					baseUrl: "https://edge.example.test",
					fetch: (input, init) => {
						sentHeaders.push(new Request(input, init).headers)
						return Promise.resolve(responseFor(kind))
					},
					headers: () => ({ authorization: "Bearer jwt_1" })
				})
				const res = yield* Effect.promise(() =>
					client.distanceSmall(
						{ query: [1, 0, 0] },
						{
							...VecClient.noHeaders,
							ifMatch: VecClient.headerValue('W/"v1"'),
							idempotencyKey: VecClient.headerValue("idem_1"),
							extra: { "x-trace": "t1" }
						}
					)
				)
				assert.equal(res.tag, "Refused", `${kind} decodes to Refused`)
				if (res.tag === "Refused") {
					assert.equal(res.error.tag, expectedTagFor(kind), `${kind} error tag`)
					if (kind === "MethodNotAllowed" && res.error.tag === "MethodNotAllowed") {
						assert.deepEqual(res.error.allow, ["GET", "POST"])
					}
					if (kind === "ConstraintConfirmed" && res.error.tag === "ConstraintRefused") {
						assert.equal(res.error.violating.tag, "Confirmed")
					}
				}
				const h = defined(sentHeaders[0], "headers recorded")
				assert.equal(h.get("if-match"), 'W/"v1"')
				assert.equal(h.get("idempotency-key"), "idem_1")
				assert.equal(h.get("x-trace"), "t1")
			}),
		oracle: {
			kind: "specification",
			name: "packages/edge/src/errors.ts errorJson shapes and NEW-5 ClientError union"
		},
		box: "every edge error tag, HTTP refusal status, and malformed response",
		kept: [],
		kills: []
	}
)
