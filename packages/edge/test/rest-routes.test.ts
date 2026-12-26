/**
 * REST HTTP verbs (`PUT`, `PATCH`, `DELETE`, `POST`, `GET`), typed URL query parameters (`required` and `defaulted`),
 * declared success status codes (`200`, `201`, `202`, `204`), empty write bodies (`emptyOrJson`), and `405 Allow`
 * across methods sharing one path template, tested on `handlerOf` over the edge's own HTTP router and body readers.
 *
 * Oracle: the HTTP endpoint specification (RFC 9110 §15.3 / §15.5.6 and packages/edge/src/{serve,host,body}.ts).
 */

import * as R from "@bjornpagen/grizzle-run"
import {
	isObject,
	type Json,
	jsonNumber,
	jsonObject,
	readJson,
	safeInteger,
	writeJson
} from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { boolean, element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Duration, Effect } from "effect"
import { endpointsOver } from "#edge-test/qti.endpoints.ts"
import type {
	EndpointProgram,
	Endpoints,
	HttpEndpoint,
	HttpMethod,
	SuccessStatus
} from "#edge/generated.ts"
import { handlerOf } from "#edge/host.ts"
import { principalPayload } from "#edge/oauth/attest.ts"
import type { Sessions } from "#edge/sessions.ts"

const anySchema = jsonObject([["type", "object"]])
const testLogin = endpointsOver({
	list: () => Effect.succeed([]),
	insert: (item) => Effect.succeed({ inserted: item })
}).login

const programOf = (name: string, tag: "Read" | "Write"): EndpointProgram =>
	tag === "Read"
		? { tag, name, roles: ["author"] }
		: { tag, name, roles: ["author"], expected: [], wakes: [] }

/** Echoes its decoded JSON input as its program answer, under any verified payload. */
const echoCall = (
	name: string,
	tag: "Read" | "Write"
): Pick<
	HttpEndpoint<never>,
	| "role"
	| "readsAttestation"
	| "program"
	| "inputSchema"
	| "outputSchema"
	| "maxBodyBytes"
	| "authorize"
> => ({
	role: "author",
	readsAttestation: false,
	program: programOf(name, tag),
	inputSchema: anySchema,
	outputSchema: anySchema,
	maxBodyBytes: 1024,
	authorize: () => ({
		tag: "Encoded",
		value: {
			viewerHash: "viewer_rest",
			admitted: Effect.succeed(new Map([[name, { tag: "Admitted" }]])),
			input: (json) => ({
				tag: "Encoded",
				value: { run: Effect.succeed(json) }
			})
		}
	})
})

const restModule: Endpoints<string, never, false> = {
	login: testLogin,
	readsAttestation: false,
	http: [
		{
			...echoCall("search", "Read"),
			method: "GET",
			path: "/api/search",
			segments: [
				{ kind: "literal", text: "api" },
				{ kind: "literal", text: "search" }
			],
			query: [
				{ name: "q", param: "queryText", json: "string", presence: { kind: "required" } },
				{
					name: "limit",
					param: "limit",
					json: "number",
					presence: { kind: "defaulted", value: "20" }
				},
				{
					name: "exact",
					param: "exact",
					json: "boolean",
					presence: { kind: "defaulted", value: "false" }
				}
			],
			status: 200,
			body: "none",
			cache: { kind: "noCache" },
			ifMatch: { kind: "none" }
		},
		{
			...echoCall("createItem", "Write"),
			method: "POST",
			path: "/api/items",
			segments: [
				{ kind: "literal", text: "api" },
				{ kind: "literal", text: "items" }
			],
			query: [],
			status: 201,
			body: "json",
			cache: { kind: "noStore" },
			ifMatch: { kind: "none" }
		},
		{
			...echoCall("queueJob", "Write"),
			method: "PATCH",
			path: "/api/items/{id}",
			segments: [
				{ kind: "literal", text: "api" },
				{ kind: "literal", text: "items" },
				{ kind: "member", name: "id", json: "string" }
			],
			query: [],
			status: 202,
			body: "json",
			cache: { kind: "noStore" },
			ifMatch: { kind: "none" }
		},
		{
			...echoCall("addOwner", "Write"),
			method: "PUT",
			path: "/api/owners/{email}",
			segments: [
				{ kind: "literal", text: "api" },
				{ kind: "literal", text: "owners" },
				{ kind: "member", name: "email", json: "string" }
			],
			query: [],
			status: 200,
			body: "emptyOrJson",
			cache: { kind: "noStore" },
			ifMatch: { kind: "none" }
		},
		{
			...echoCall("removeOwner", "Write"),
			method: "DELETE",
			path: "/api/owners/{email}",
			segments: [
				{ kind: "literal", text: "api" },
				{ kind: "literal", text: "owners" },
				{ kind: "member", name: "email", json: "string" }
			],
			query: [],
			status: 204,
			body: "emptyOrJson",
			cache: { kind: "noStore" },
			ifMatch: { kind: "none" }
		},
		{
			role: "author",
			readsAttestation: false,
			program: { tag: "Page", name: "pageItemTags", roles: ["author"] },
			inputSchema: anySchema,
			outputSchema: anySchema,
			maxBodyBytes: 1024,
			method: "POST",
			path: "/api/items/{id}/tags/page",
			segments: [
				{ kind: "literal", text: "api" },
				{ kind: "literal", text: "items" },
				{ kind: "member", name: "id", json: "string" },
				{ kind: "literal", text: "tags" },
				{ kind: "literal", text: "page" }
			],
			query: [
				{
					name: "prefix",
					param: "prefix",
					json: "string",
					presence: { kind: "defaulted", value: "" }
				}
			],
			status: 200,
			body: "json",
			cache: { kind: "noStore" },
			ifMatch: { kind: "none" },
			authorize: () => ({
				tag: "Encoded",
				value: {
					viewerHash: "viewer_rest",
					admitted: Effect.succeed(new Map([["pageItemTags", { tag: "Admitted" }]])),
					input: (json) => {
						const decoded = R.json.decode(1024, (c) =>
							c.page(json, (e, ic) => ({
								id: ic.text(ic.member(e, "id", ["input"]), 64, ["input", "id"]),
								prefix: ic.text(ic.member(e, "prefix", ["input"]), 64, ["input", "prefix"]),
								tag: ic.text(ic.member(e, "tag", ["input"]), 64, ["input", "tag"])
							}))
						)
						if (decoded.tag === "InputRefused") {
							return decoded
						}
						return {
							tag: "Encoded",
							value: {
								run: Effect.succeed(
									jsonObject([
										["id", decoded.value.input.id],
										["prefix", decoded.value.input.prefix],
										["tag", decoded.value.input.tag],
										["size", jsonNumber(String(decoded.value.size))],
										["fromTag", decoded.value.from.tag]
									])
								)
							}
						}
					}
				}
			})
		}
	],
	mcp: []
}

const restHandler = handlerOf(
	[restModule],
	{},
	{ authorizationServer: "https://clerk.invalid", endpoints: {} }
)

const verifiedPayload = principalPayload(jsonObject([["sub", "user_rest"]]), [])

const verifiedSessions: Sessions<never> = {
	endpoint: (_request, decode) => Effect.succeed(decode(verifiedPayload)),
	mcp: () => Effect.succeed(verifiedPayload)
}

const send = (
	request: Request
): Effect.Effect<{
	readonly status: number
	readonly allow: string | null
	readonly contentType: string | null
	readonly text: string
}> =>
	Effect.gen(function* () {
		const response = yield* Effect.promise(() =>
			restHandler(request, {
				sessions: verifiedSessions,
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
			allow: response.headers.get("allow"),
			contentType: response.headers.get("content-type"),
			text
		}
	})

const readJsonOrFail = (text: string): Json => {
	const read = readJson(text)
	return read.tag === "Read" ? read.value : assert.fail(`not JSON: ${text}`)
}

const allMethods = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const satisfies readonly [
	HttpMethod,
	...ReadonlyArray<HttpMethod>
]

export const methodsSharingAPathDisjointlyServeAndAnswer405WithSortedAllow = property.exhaust(
	finite((source) => ({
		method: source.draw(element(allMethods)),
		sendEmptyBody: source.draw(boolean)
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ method, sendEmptyBody }) =>
				Effect.gen(function* () {
					const init: RequestInit =
						method === "GET" || sendEmptyBody
							? { method }
							: { method, headers: { "content-type": "application/json" }, body: "{}" }
					const answer = yield* send(
						new Request("https://edge.invalid/api/owners/ada%40alpha.school", init)
					)
					if (method === "PUT") {
						assert.equal(answer.status, 200, "PUT /api/owners/:email answers 200")
						const parsed = readJsonOrFail(answer.text)
						assert.ok(
							isObject(parsed) && parsed.members.get("email") === "ada@alpha.school",
							`PUT decoded path email with emptyOrJson body: ${writeJson(parsed)}`
						)
					} else if (method === "DELETE") {
						assert.equal(answer.status, 204, "DELETE /api/owners/:email answers 204")
						assert.equal(answer.text, "", "204 No Content carries an empty body")
						assert.equal(answer.contentType, null, "204 No Content omits content-type")
					} else {
						assert.equal(answer.status, 405, `${method} on PUT/DELETE path answers 405`)
						assert.equal(answer.allow, "DELETE, PUT", "405 Allow lists declared methods sorted")
					}
				}),
		oracle: {
			kind: "specification",
			name: "PUT and DELETE share /api/owners/:email, accept empty bodies, answer 200/204, and other methods answer 405 Allow: DELETE, PUT"
		},
		box: "every HTTP method × empty vs JSON object body against /api/owners/:email",
		kept: [],
		kills: []
	}
)

const queryStates = ["valid", "missingRequired", "duplicate", "badNumber", "badBool"] as const

export const queryParametersDecodeRequiredAndDefaultedScalars = property.exhaust(
	finite((source) => ({
		state: source.draw(element(queryStates)),
		overrideDefaults: source.draw(boolean)
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ state, overrideDefaults }) =>
				Effect.gen(function* () {
					const params = new URLSearchParams()
					if (state !== "missingRequired") {
						params.append("q", "algebra")
					}
					if (state === "duplicate") {
						params.append("q", "geometry")
					}
					if (state === "badNumber") {
						params.set("limit", "notanumber")
					} else if (overrideDefaults) {
						params.set("limit", "50")
					}
					if (state === "badBool") {
						params.set("exact", "yes")
					} else if (overrideDefaults) {
						params.set("exact", "true")
					}
					const answer = yield* send(
						new Request(`https://edge.invalid/api/search?${params.toString()}`, { method: "GET" })
					)
					if (state === "valid") {
						assert.equal(answer.status, 200, "valid query answers 200")
						const parsed = readJsonOrFail(answer.text)
						assert.ok(isObject(parsed), "search echoes object")
						assert.equal(parsed.members.get("queryText"), "algebra", "aliased required param bound")
						const expectedLimit = overrideDefaults ? 50 : 20
						const limitVal = parsed.members.get("limit")
						assert.equal(
							limitVal === undefined ? undefined : safeInteger(limitVal),
							expectedLimit,
							`limit decoded as JSON number ${String(expectedLimit)}`
						)
						assert.equal(
							parsed.members.get("exact"),
							overrideDefaults,
							`exact decoded as boolean ${String(overrideDefaults)}`
						)
					} else {
						assert.equal(answer.status, 400, `${state} query is refused 400`)
						const parsed = readJsonOrFail(answer.text)
						assert.ok(
							isObject(parsed) &&
								parsed.members.get("_tag") === "RequestRefused" &&
								parsed.members.get("kind") === "input",
							`${state} answers RequestRefused input`
						)
					}
				}),
		oracle: {
			kind: "specification",
			name: "GET query parameters decode required, defaulted, numeric and boolean values and refuse missing, duplicate or malformed inputs with 400"
		},
		box: "query validity state × override-defaults boolean on GET /api/search",
		kept: [],
		kills: []
	}
)

const writeRoutes = ["post201", "patch202"] as const

export const writeRoutesAnswerDeclaredSuccessStatuses = property.exhaust(
	finite((source) => source.draw(element(writeRoutes))),
	{
		needs: {},
		situations: [],
		check: () => (which) =>
			Effect.gen(function* () {
				const expectedStatus: SuccessStatus = which === "post201" ? 201 : 202
				const request =
					which === "post201"
						? new Request("https://edge.invalid/api/items", {
								method: "POST",
								headers: { "content-type": "application/json" },
								body: JSON.stringify({ title: "first" })
							})
						: new Request("https://edge.invalid/api/items/item-7", {
								method: "PATCH",
								headers: { "content-type": "application/json" },
								body: JSON.stringify({ state: "queued" })
							})
				const answer = yield* send(request)
				assert.equal(answer.status, expectedStatus, `${which} answers ${String(expectedStatus)}`)
				const parsed = readJsonOrFail(answer.text)
				assert.ok(isObject(parsed), `${which} answers JSON object`)
				if (which === "patch202") {
					assert.equal(parsed.members.get("id"), "item-7", "PATCH binds path member")
					assert.equal(parsed.members.get("state"), "queued", "PATCH merges JSON body")
				}
			}),
		oracle: {
			kind: "specification",
			name: "POST answers 201 and PATCH answers 202 with path and JSON body merged"
		},
		box: "POST 201 and PATCH 202 routes",
		kept: [],
		kills: []
	}
)

const emptyBodyFaults = ["malformedJson", "duplicatePathParam"] as const

export const emptyOrJsonWriteBodyStillRefusesMalformedOrDuplicateJson = property.exhaust(
	finite((source) => source.draw(element(emptyBodyFaults))),
	{
		needs: {},
		situations: [],
		check: () => (fault) =>
			Effect.gen(function* () {
				const body = fault === "malformedJson" ? "{broken" : JSON.stringify({ email: "dup@x.y" })
				const answer = yield* send(
					new Request("https://edge.invalid/api/owners/ada%40alpha.school", {
						method: "PUT",
						headers: { "content-type": "application/json" },
						body
					})
				)
				assert.equal(answer.status, 400, `${fault} refused 400`)
				const parsed = readJsonOrFail(answer.text)
				assert.ok(
					isObject(parsed) &&
						parsed.members.get("_tag") === "RequestRefused" &&
						parsed.members.get("kind") === "input",
					`${fault} answers RequestRefused input`
				)
			}),
		oracle: {
			kind: "specification",
			name: "emptyOrJson accepts empty body as {}, still refuses non-JSON or duplicated path members with 400"
		},
		box: "malformed JSON and duplicate path param on PUT /api/owners/:email",
		kept: [],
		kills: []
	}
)

const pageCases = ["validDefaultQuery", "validExplicitQuery", "duplicatePathInInput"] as const

export const postPageRouteMergesPathAndQueryMembersIntoBodyInput = property.exhaust(
	finite((source) => source.draw(element(pageCases))),
	{
		needs: {},
		situations: [],
		check: () => (which) =>
			Effect.gen(function* () {
				const url =
					which === "validExplicitQuery"
						? "https://edge.invalid/api/items/item-7/tags/page?prefix=al"
						: "https://edge.invalid/api/items/item-7/tags/page"
				const bodyInput =
					which === "duplicatePathInInput" ? { id: "dup", tag: "alpha" } : { tag: "alpha" }
				const answer = yield* send(
					new Request(url, {
						method: "POST",
						headers: { "content-type": "application/json" },
						body: JSON.stringify({ input: bodyInput, size: 10, from: { tag: "First" } })
					})
				)
				if (which === "duplicatePathInInput") {
					assert.equal(answer.status, 400, "path member duplicated in body.input is refused 400")
					const parsed = readJsonOrFail(answer.text)
					assert.ok(
						isObject(parsed) &&
							parsed.members.get("_tag") === "RequestRefused" &&
							parsed.members.get("kind") === "input",
						`duplicate path member answers RequestRefused input: ${answer.text}`
					)
				} else {
					assert.equal(answer.status, 200, `${which} POST page answers 200: ${answer.text}`)
					const parsed = readJsonOrFail(answer.text)
					assert.ok(isObject(parsed), "page route echoes decoded page input")
					assert.equal(parsed.members.get("id"), "item-7", "path member merged into body.input")
					assert.equal(
						parsed.members.get("prefix"),
						which === "validExplicitQuery" ? "al" : "",
						"query member merged into body.input"
					)
					assert.equal(parsed.members.get("tag"), "alpha", "body.input member preserved")
				}
			}),
		oracle: {
			kind: "specification",
			name: "POST page routes merge path and query members into body.input for R.json.page and refuse duplication inside body.input"
		},
		box: "default query, explicit query, and duplicate path member in body.input on POST /api/items/{id}/tags/page",
		kept: [],
		kills: []
	}
)
