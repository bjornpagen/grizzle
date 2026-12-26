/**
 * Declarative HTTP caching (`noStore`, `noCache`, `privateMaxAge`, `immutable`, `validator`), automatic
 * `Vary: authorization` on authenticated GET routes, `If-None-Match` -> `304` scoped by contract + viewer hash, and
 * `If-Match` -> `428 Precondition Required` on write routes.
 *
 * Oracle: RFC 9110 §8.8.3 / §13.1.1 / §13.1.2 / §15.4.5 / §15.5.29 and packages/edge/src/{serve,host}.ts.
 */

import * as R from "@bjornpagen/grizzle-run"
import { isObject, type Json, jsonObject, readJson, writeJson } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Duration, Effect, String as Str } from "effect"
import { endpointsOver } from "#edge-test/qti.endpoints.ts"
import type { Endpoints, HttpEndpoint, RouteCache } from "#edge/generated.ts"
import { handlerOf } from "#edge/host.ts"
import { principalPayload } from "#edge/oauth/attest.ts"
import type { Sessions } from "#edge/sessions.ts"

const anySchema = jsonObject([["type", "object"]])
const testLogin = endpointsOver({
	list: () => Effect.succeed([]),
	insert: (item) => Effect.succeed({ inserted: item })
}).login

const viewerOf = (payload: Json): string => {
	const token = isObject(payload) ? payload.members.get("token") : undefined
	const sub = token !== undefined && isObject(token) ? token.members.get("sub") : undefined
	return typeof sub === "string" ? `viewer_${sub}` : "viewer_anon"
}

const staticGet = (name: string, segment: string, cache: RouteCache): HttpEndpoint<never> => ({
	method: "GET",
	path: `/cache/${segment}`,
	segments: [
		{ kind: "literal", text: "cache" },
		{ kind: "literal", text: segment }
	],
	query: [],
	status: 200,
	body: "none",
	cache,
	ifMatch: { kind: "none" },
	role: "author",
	readsAttestation: false,
	program: { tag: "Read", name, roles: ["author"] },
	inputSchema: anySchema,
	outputSchema: anySchema,
	maxBodyBytes: 256,
	authorize: (payload) => ({
		tag: "Encoded",
		value: {
			viewerHash: viewerOf(payload),
			admitted: Effect.succeed(new Map([[name, { tag: "Admitted" }]])),
			input: () => ({
				tag: "Encoded",
				value: { run: Effect.succeed(jsonObject([["ok", true]])) }
			})
		}
	})
})

/** A validator program that reports a match only for a stamp the caller sent. */
const sentAndCurrent = (seen: string, stamp: string): boolean => seen !== "" && seen === stamp

/** A validator program that compares its parameter with the current stamp and nothing else. */
const equalToCurrent = (seen: string, stamp: string): boolean => seen === stamp

const makeValidatorHandler = (
	currentStamp: () => string,
	onRun: (seenStamp: string) => void,
	matches: (seen: string, stamp: string) => boolean
) => {
	const mod: Endpoints<string, never, false> = {
		login: testLogin,
		readsAttestation: false,
		http: [
			staticGet("rNoStore", "no-store", { kind: "noStore" }),
			staticGet("rNoCache", "no-cache", { kind: "noCache" }),
			staticGet("rMaxAge", "max-age", { kind: "privateMaxAge", seconds: 120 }),
			staticGet("rImmutable", "immutable", { kind: "immutable" }),
			{
				method: "GET",
				path: "/cache/screen",
				segments: [
					{ kind: "literal", text: "cache" },
					{ kind: "literal", text: "screen" }
				],
				query: [],
				status: 200,
				body: "none",
				cache: {
					kind: "validator",
					ifNoneMatchParam: "ifNoneMatchStamp",
					target: { kind: "body", body: "validator" },
					stampField: "stamp",
					matchedField: "matched"
				},
				ifMatch: { kind: "none" },
				role: "author",
				readsAttestation: false,
				program: { tag: "Snapshot", name: "screenSnap", roles: ["author"] },
				inputSchema: anySchema,
				outputSchema: anySchema,
				maxBodyBytes: 256,
				authorize: (payload) => ({
					tag: "Encoded",
					value: {
						viewerHash: viewerOf(payload),
						admitted: Effect.succeed(new Map([["screenSnap", { tag: "Admitted" }]])),
						input: (json) => {
							const raw = isObject(json) ? json.members.get("ifNoneMatchStamp") : undefined
							const seen = typeof raw === "string" ? raw : ""
							return {
								tag: "Encoded",
								value: {
									run: Effect.sync(() => {
										onRun(seen)
										const stamp = currentStamp()
										const matched = matches(seen, stamp)
										return jsonObject([
											[
												"validator",
												jsonObject([
													["stamp", stamp],
													["matched", matched]
												])
											],
											["items", matched ? jsonObject([]) : jsonObject([["loaded", true]])]
										])
									})
								}
							}
						}
					}
				})
			},
			{
				method: "PUT",
				path: "/cache/draft/{docId}",
				segments: [
					{ kind: "literal", text: "cache" },
					{ kind: "literal", text: "draft" },
					{ kind: "member", name: "docId", json: "string" }
				],
				query: [],
				status: 200,
				body: "emptyOrJson",
				cache: { kind: "noStore" },
				ifMatch: { kind: "param", name: "expectedStamp", json: "string" },
				role: "author",
				readsAttestation: false,
				program: {
					tag: "Write",
					name: "saveDraft",
					roles: ["author"],
					expected: [],
					wakes: []
				},
				inputSchema: anySchema,
				outputSchema: anySchema,
				maxBodyBytes: 256,
				authorize: (payload) => ({
					tag: "Encoded",
					value: {
						viewerHash: viewerOf(payload),
						admitted: Effect.succeed(new Map([["saveDraft", { tag: "Admitted" }]])),
						input: (json) => ({
							tag: "Encoded",
							value: {
								run: Effect.sync(() => {
									const raw = isObject(json) ? json.members.get("expectedStamp") : undefined
									onRun(typeof raw === "string" ? raw : "")
									return json
								})
							}
						})
					}
				})
			}
		],
		mcp: []
	}
	return handlerOf([mod], {}, { authorizationServer: "https://clerk.invalid", endpoints: {} })
}

const sendAs = (
	handler: ReturnType<typeof makeValidatorHandler>,
	sub: string,
	request: Request
): Effect.Effect<{
	readonly status: number
	readonly cacheControl: string | null
	readonly vary: string | null
	readonly etag: string | null
	readonly text: string
}> => {
	const payload = principalPayload(jsonObject([["sub", sub]]), [])
	const sessions: Sessions<never> = {
		endpoint: (_request, decode) => Effect.succeed(decode(payload)),
		mcp: () => Effect.succeed(payload)
	}
	return Effect.gen(function* () {
		const response = yield* Effect.promise(() =>
			handler(request, {
				sessions,
				authorizedParties: [],
				provide: (self, slaMillis) =>
					self.pipe(
						Effect.provideService(R.SqlToolDb, { sessions: new Map() }),
						R.Deadline.within(Duration.millis(slaMillis))
					),
				onCommit: { tag: "None" }
			})
		)
		const text = yield* Effect.promise(() => response.text())
		return {
			status: response.status,
			cacheControl: response.headers.get("cache-control"),
			vary: response.headers.get("vary"),
			etag: response.headers.get("etag"),
			text
		}
	})
}

const staticModes = ["no-store", "no-cache", "max-age", "immutable"] as const

export const staticCachePoliciesEmitCacheControlAndVaryAuthorizationOnGet = property.exhaust(
	finite((source) => source.draw(element(staticModes))),
	{
		needs: {},
		situations: [],
		check: () => (segment) =>
			Effect.gen(function* () {
				const handler = makeValidatorHandler(
					() => "s1",
					() => undefined,
					sentAndCurrent
				)
				const res = yield* sendAs(
					handler,
					"user_a",
					new Request(`https://edge.invalid/cache/${segment}`, { method: "GET" })
				)
				assert.equal(res.status, 200, `${segment} answers 200`)
				assert.equal(
					res.vary,
					"authorization",
					"authenticated GET always emits Vary: authorization"
				)
				const expected =
					segment === "no-store"
						? "private, no-store"
						: segment === "no-cache"
							? "private, no-cache"
							: segment === "max-age"
								? "private, max-age=120"
								: "private, max-age=31536000, immutable"
				assert.equal(res.cacheControl, expected, `${segment} Cache-Control matches policy`)
			}),
		oracle: {
			kind: "specification",
			name: "Every static RouteCache policy emits its exact Cache-Control and Vary: authorization on GET"
		},
		box: "every static RouteCache mode (noStore, noCache, privateMaxAge, immutable)",
		kept: [],
		kills: []
	}
)

const validatorScenarios = [
	"cold",
	"hit304",
	"stale200",
	"crossUser200",
	"foreignDeploy200"
] as const

export const validatorRoutesScopeEtagsByContractAndViewerPreventingCrossUser304 = property.exhaust(
	finite((source) => source.draw(element(validatorScenarios))),
	{
		needs: {},
		situations: [],
		check: () => (scenario) =>
			Effect.gen(function* () {
				let stamp = "st_1"
				const seen: Array<string> = []
				const handler = makeValidatorHandler(
					() => stamp,
					(s) => {
						seen.push(s)
					},
					sentAndCurrent
				)
				const first = yield* sendAs(
					handler,
					"user_a",
					new Request("https://edge.invalid/cache/screen", { method: "GET" })
				)
				assert.equal(first.status, 200, "cold GET answers 200")
				assert.equal(first.vary, "authorization", "validator GET emits Vary: authorization")
				assert.equal(
					first.cacheControl,
					"private, no-cache",
					"validator GET emits private, no-cache"
				)
				assert.ok(
					first.etag !== null && Str.startsWith('W/"')(first.etag),
					"validator emits weak ETag"
				)
				if (scenario === "cold") {
					assert.deepEqual(seen, [""], "cold GET passes empty stamp")
					return
				}
				seen.length = 0
				if (scenario === "hit304") {
					const hit = yield* sendAs(
						handler,
						"user_a",
						new Request("https://edge.invalid/cache/screen", {
							method: "GET",
							headers: { "if-none-match": first.etag }
						})
					)
					assert.equal(hit.status, 304, "matching ETag answers 304")
					assert.equal(hit.text, "", "304 carries empty body")
					assert.equal(hit.etag, first.etag, "304 echoes ETag")
					assert.equal(hit.vary, "authorization", "304 keeps Vary: authorization")
					assert.deepEqual(seen, ["st_1"], "matching ETag forwarded extracted stamp")
				} else if (scenario === "stale200") {
					stamp = "st_2"
					const stale = yield* sendAs(
						handler,
						"user_a",
						new Request("https://edge.invalid/cache/screen", {
							method: "GET",
							headers: { "if-none-match": first.etag }
						})
					)
					assert.equal(stale.status, 200, "stale ETag answers 200")
					assert.notEqual(stale.etag, first.etag, "stale ETag updates to new ETag")
					assert.deepEqual(seen, ["st_1"], "stale ETag forwarded old stamp")
				} else if (scenario === "crossUser200") {
					const other = yield* sendAs(
						handler,
						"user_b",
						new Request("https://edge.invalid/cache/screen", {
							method: "GET",
							headers: { "if-none-match": first.etag }
						})
					)
					assert.equal(other.status, 200, "User B sending User A's ETag never gets 304")
					assert.notEqual(other.etag, first.etag, "User B receives its own viewer-scoped ETag")
					assert.deepEqual(seen, [""], "prefix mismatch passes empty stamp to DB")
				} else {
					const foreign = yield* sendAs(
						handler,
						"user_a",
						new Request("https://edge.invalid/cache/screen", {
							method: "GET",
							headers: { "if-none-match": 'W/"other_contract:viewer_user_a:st_1"' }
						})
					)
					assert.equal(foreign.status, 200, "stale-deploy ETag never gets 304")
					assert.deepEqual(seen, [""], "contract mismatch passes empty stamp to DB")
				}
			}),
		oracle: {
			kind: "specification",
			name: "Validator ETag scoping prevents cross-user and cross-deploy 304 leaks while returning 304 on exact match"
		},
		box: "cold, hit304, stale200, crossUser200, and foreignDeploy200 validator scenarios",
		kept: [],
		kills: []
	}
)

const unsentForms = ["absent", "foreignDeploy", "malformed", "emptyTag"] as const

const unsentHeaders: {
	readonly [K in (typeof unsentForms)[number]]: ReadonlyArray<[string, string]>
} = {
	absent: [],
	foreignDeploy: [["if-none-match", 'W/"other_contract:viewer_user_a:"']],
	malformed: [["if-none-match", "not-an-entity-tag"]],
	emptyTag: [["if-none-match", 'W/""']]
}

export const validatorNeverAnswers304ToARequestCarryingNoStampOfThisDeployAndCaller =
	property.exhaust(
		finite((source) => source.draw(element(unsentForms))),
		{
			needs: {},
			situations: [],
			check: () => (form) =>
				Effect.gen(function* () {
					const seen: Array<string> = []
					const handler = makeValidatorHandler(
						() => "",
						(s) => {
							seen.push(s)
						},
						equalToCurrent
					)
					const res = yield* sendAs(
						handler,
						"user_a",
						new Request("https://edge.invalid/cache/screen", {
							method: "GET",
							headers: [...unsentHeaders[form]]
						})
					)
					assert.deepEqual(seen, [""], "the program reads the empty stamp")
					assert.equal(
						res.status,
						200,
						"a program reporting a match answers 200 with its body where the request sent no stamp to validate"
					)
					assert.notEqual(res.text, "", "the 200 carries the body")
				}),
			oracle: {
				kind: "specification",
				name: "RFC 9110 15.4.5: 304 answers a conditional request alone, so a request carrying no entity tag of this deploy and caller is answered its body whatever the program's matched member says"
			},
			box: "a current stamp that is the empty text, read by a program whose matched member is its parameter's equality with the stamp; the header absent, another deploy's, malformed, and an empty entity tag",
			kept: [],
			kills: []
		}
	)

const ifMatchForms = ["missing", "quoted", "weakScoped", "duplicateInBody"] as const

export const ifMatchRefusesMissingWith428ZeroDbCallsAndBindsStrippedStamp = property.exhaust(
	finite((source) => source.draw(element(ifMatchForms))),
	{
		needs: {},
		situations: [],
		check: () => (form) =>
			Effect.gen(function* () {
				const seen: Array<string> = []
				const handler = makeValidatorHandler(
					() => "st_9",
					(s) => {
						seen.push(s)
					},
					sentAndCurrent
				)
				const getRes = yield* sendAs(
					handler,
					"user_a",
					new Request("https://edge.invalid/cache/screen", { method: "GET" })
				)
				seen.length = 0
				const headers: Record<string, string> = {}
				if (form === "quoted") {
					headers["if-match"] = '"st_9"'
				} else if (form === "weakScoped" || form === "duplicateInBody") {
					headers["if-match"] = getRes.etag ?? 'W/"st_9"'
				}
				const init: RequestInit =
					form === "duplicateInBody"
						? {
								method: "PUT",
								headers: { ...headers, "content-type": "application/json" },
								body: JSON.stringify({ expectedStamp: "st_9" })
							}
						: { method: "PUT", headers }
				const res = yield* sendAs(
					handler,
					"user_a",
					new Request("https://edge.invalid/cache/draft/d1", init)
				)
				if (form === "missing") {
					assert.equal(res.status, 428, "missing If-Match answers 428 Precondition Required")
					assert.deepEqual(seen, [], "missing If-Match runs 0 DB calls")
					const parsed = readJson(res.text)
					assert.ok(
						parsed.tag === "Read" &&
							isObject(parsed.value) &&
							parsed.value.members.get("kind") === "preconditionRequired",
						`428 answers RequestRefused preconditionRequired: ${res.text}`
					)
				} else if (form === "duplicateInBody") {
					assert.equal(res.status, 400, "If-Match param duplicated in body refused 400")
					assert.deepEqual(seen, [], "body conflict runs 0 DB calls")
				} else {
					assert.equal(res.status, 200, `${form} If-Match succeeds with empty body`)
					assert.equal(res.cacheControl, "private, no-store", "write answers private, no-store")
					assert.equal(res.vary, null, "write omits Vary: authorization")
					assert.deepEqual(seen, ["st_9"], `${form} stripped ETag prefix/quotes to raw stamp`)
					const parsed = readJson(res.text)
					assert.ok(
						parsed.tag === "Read" &&
							isObject(parsed.value) &&
							parsed.value.members.get("docId") === "d1" &&
							parsed.value.members.get("expectedStamp") === "st_9",
						`PUT bound both path and If-Match header: ${writeJson(parsed.tag === "Read" ? parsed.value : false)}`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "If-Match refuses missing with 428 (0 DB calls), strips quotes/W/prefix, and refuses body duplication with 400"
		},
		box: "missing, quoted, weakScoped, and duplicateInBody If-Match forms on PUT",
		kept: [],
		kills: []
	}
)

const trickyStamps = ["日本", "a,b", 'a"b', "line1\nline2\t ", "100%", "st_1.v2~a-b"] as const

export const scopedWeakEtagsPercentEncodeAndDecodeArbitraryTextStamps = property.exhaust(
	finite((source) => source.draw(element(trickyStamps))),
	{
		needs: {},
		situations: [],
		check: () => (stamp) =>
			Effect.gen(function* () {
				const seen: Array<string> = []
				const handler = makeValidatorHandler(
					() => stamp,
					(s) => {
						seen.push(s)
					},
					sentAndCurrent
				)
				const cold = yield* sendAs(
					handler,
					"user_a",
					new Request("https://edge.invalid/cache/screen", { method: "GET" })
				)
				assert.equal(cold.status, 200, `cold GET for stamp ${JSON.stringify(stamp)} answers 200`)
				assert.ok(
					cold.etag !== null && Str.startsWith('W/"')(cold.etag) && Str.endsWith('"')(cold.etag),
					`ETag is a valid weak entity-tag: ${String(cold.etag)}`
				)
				const inner = Str.slice(3, -1)(cold.etag)
				assert.equal(
					Str.includes('"')(inner) || Str.includes(",")(inner),
					false,
					`scoped ETag body holds no raw quote or comma: ${cold.etag}`
				)
				if (stamp === "st_1.v2~a-b") {
					assert.ok(
						Str.endsWith(":st_1.v2~a-b")(inner),
						`unreserved stamp stays byte-identical: ${cold.etag}`
					)
				}
				seen.length = 0
				const warm = yield* sendAs(
					handler,
					"user_a",
					new Request("https://edge.invalid/cache/screen", {
						method: "GET",
						headers: { "if-none-match": `"foreign,tag", ${cold.etag}` }
					})
				)
				assert.equal(warm.status, 304, `warm GET for stamp ${JSON.stringify(stamp)} answers 304`)
				assert.equal(warm.etag, cold.etag, "304 echoes exact ETag")
				assert.deepEqual(seen, [stamp], "If-None-Match decodes back to exact original stamp")

				seen.length = 0
				const putRes = yield* sendAs(
					handler,
					"user_a",
					new Request("https://edge.invalid/cache/draft/d1", {
						method: "PUT",
						headers: { "if-match": cold.etag }
					})
				)
				assert.equal(
					putRes.status,
					200,
					`PUT If-Match for stamp ${JSON.stringify(stamp)} answers 200`
				)
				assert.deepEqual(seen, [stamp], "If-Match decodes scoped ETag back to exact original stamp")
			}),
		oracle: {
			kind: "specification",
			name: "Scoped weak ETags percent-encode UTF-8 bytes outside RFC 3986 unreserved characters and decode back losslessly in If-None-Match and If-Match"
		},
		box: "non-Latin-1, comma, double-quote, control/whitespace, percent, and unreserved Text stamps",
		kept: [],
		kills: []
	}
)

const malformedEscapes = ["%ZZ", "%2", "%E6%97", "%FF"] as const

export const malformedPercentEscapesInScopedTagsAreNeverTreatedAsThisDeploysStamp =
	property.exhaust(
		finite((source) => source.draw(element(malformedEscapes))),
		{
			needs: {},
			situations: [],
			check: () => (badEscape) =>
				Effect.gen(function* () {
					const seen: Array<string> = []
					const handler = makeValidatorHandler(
						() => "",
						(s) => {
							seen.push(s)
						},
						equalToCurrent
					)
					const cold = yield* sendAs(
						handler,
						"user_a",
						new Request("https://edge.invalid/cache/screen", { method: "GET" })
					)
					assert.ok(cold.etag !== null, "cold GET emits ETag")
					const prefix = Str.slice(3, -2)(cold.etag)
					const badTag = `W/"${prefix}:${badEscape}"`

					seen.length = 0
					const inm = yield* sendAs(
						handler,
						"user_a",
						new Request("https://edge.invalid/cache/screen", {
							method: "GET",
							headers: { "if-none-match": badTag }
						})
					)
					assert.equal(inm.status, 200, "malformed scoped If-None-Match never answers 304")
					assert.deepEqual(seen, [""], "malformed scoped If-None-Match passes empty stamp")

					seen.length = 0
					const im = yield* sendAs(
						handler,
						"user_a",
						new Request("https://edge.invalid/cache/draft/d1", {
							method: "PUT",
							headers: { "if-match": badTag }
						})
					)
					assert.equal(im.status, 200, "malformed scoped If-Match reaches program with raw text")
					assert.deepEqual(
						seen,
						[`${prefix}:${badEscape}`],
						"malformed scoped If-Match forwards unquoted text as sent"
					)
				}),
			oracle: {
				kind: "specification",
				name: "Malformed percent-escapes in scoped tags yield empty stamp for If-None-Match and raw text for If-Match"
			},
			box: "invalid hex, truncated escape, truncated UTF-8, and invalid UTF-8 byte escapes",
			kept: [],
			kills: []
		}
	)

const quotedIfMatchCases = [
	"empty",
	"quotes",
	"weakPrefix",
	"spaces",
	"euro",
	"unreserved",
	"unencodedRaw"
] as const

const quotedIfMatchWire: {
	readonly [K in (typeof quotedIfMatchCases)[number]]: {
		readonly header: string
		readonly expected: string
	}
} = {
	empty: { header: '""', expected: "" },
	quotes: { header: '"%22v1%22"', expected: '"v1"' },
	weakPrefix: { header: '"W%2Fx"', expected: "W/x" },
	spaces: { header: '"%20a%20"', expected: " a " },
	euro: { header: '"st_%E2%82%AC"', expected: "st_€" },
	unreserved: { header: '"st_9"', expected: "st_9" },
	unencodedRaw: { header: '"my:custom:raw"', expected: "my:custom:raw" }
}

export const ifMatchDecodesQuotedPercentEncodedStampsLosslessly = property.exhaust(
	finite((source) => source.draw(element(quotedIfMatchCases))),
	{
		needs: {},
		situations: [],
		check: () => (kind) =>
			Effect.gen(function* () {
				const { header, expected } = quotedIfMatchWire[kind]
				const seen: Array<string> = []
				const handler = makeValidatorHandler(
					() => expected,
					(s) => {
						seen.push(s)
					},
					sentAndCurrent
				)
				const res = yield* sendAs(
					handler,
					"user_a",
					new Request("https://edge.invalid/cache/draft/d1", {
						method: "PUT",
						headers: { "if-match": header }
					})
				)
				assert.equal(res.status, 200, `${kind} quoted If-Match answers 200 (never 428)`)
				assert.deepEqual(seen, [expected], `${kind} quoted If-Match decodes to exact stamp`)
			}),
		oracle: {
			kind: "specification",
			name: "Quoted If-Match entity-tags percent-decode UTF-8 stamps losslessly (including empty, quotes, W/, spaces, and >U+00FF) while preserving raw fallback for unencoded tags"
		},
		box: "empty, quoted, W/-prefixed, whitespace, non-Latin-1, unreserved, and unencoded raw If-Match tags",
		kept: [],
		kills: []
	}
)
