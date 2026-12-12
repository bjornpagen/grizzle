/**
 * An MCP door judges every request by its path, its method and its bearer token before any byte of its body is read,
 * as mcpHandler documents (packages/grizzle mcp/handler.ts), and refuses a catalogue that is not its served file's.
 *
 * Property, exhaustively over each way a request reaches the door of door.fixtures.ts's login (its protected resource's
 * metadata, a query string, another path, another method, an Origin header, no bearer token, an unreadable one (400
 * invalid_request), another scheme (a bare challenge), a token
 * the verify refuses, a verifier that cannot judge, a payload breaking each registered claim (iss, aud, exp, nbf,
 * scope, an aud list holding no text, a scope of no text), the role's own claim (a plain 403: a valid token lacking it), a session id, which the door ignores, a revision it does not speak, which it refuses only past its admission (answers.test.ts), and a request it admits): the door
 * answers the status, and the bearer challenge, its rule gives; a request it admits reaches the admission read, which a
 * layer that connects nowhere fails as unavailable (503). And a catalogue of another format, or of another snapshot,
 * refuses the handler when it is built.
 * Oracle: specification, the door's rules as mcpHandler states them (RFC 6750 §3, RFC 9728 §2, §5.1).
 *
 * Features: each way.
 */

import { jsonText } from "@bjornpagen/grizzle-text/utf8"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Exit, Layer, String as Str } from "effect"
import { DbLayer } from "#adapter/public/layer.ts"
import { mcpHandler } from "#mcp/index.ts"
import { testSla } from "#test/support/deadline.ts"
import {
	compiledDoor,
	doorConfig,
	metadataPath,
	resource,
	type Spoiled,
	tokens
} from "#test/unit/mcp/door.fixtures.ts"

const ways = [
	"metadata",
	"query",
	"elsewhere",
	"another method",
	"origin",
	"no bearer",
	"unreadable bearer",
	"another scheme",
	"refused token",
	"verifier down",
	"iss",
	"aud",
	"exp",
	"nbf",
	"scope",
	"aud of no text",
	"scope of no text",
	"person",
	"session",
	"revision",
	"admitted",
	"foreign catalogue",
	"another snapshot"
] as const

type Way = (typeof ways)[number]

/** What the door answers a way: its status, and its challenge's error where it challenges. */
interface Expected {
	readonly status: number
	readonly challenge: "none" | "bare" | "invalid_request" | "invalid_token" | "insufficient_scope"
}

const expected: {
	readonly [W in Exclude<Way, "foreign catalogue" | "another snapshot">]: Expected
} = {
	metadata: { status: 200, challenge: "none" },
	query: { status: 404, challenge: "none" },
	elsewhere: { status: 404, challenge: "none" },
	"another method": { status: 405, challenge: "none" },
	origin: { status: 403, challenge: "none" },
	"no bearer": { status: 401, challenge: "bare" },
	"unreadable bearer": { status: 400, challenge: "invalid_request" },
	"another scheme": { status: 401, challenge: "bare" },
	"aud of no text": { status: 401, challenge: "invalid_token" },
	"scope of no text": { status: 401, challenge: "invalid_token" },
	"refused token": { status: 401, challenge: "invalid_token" },
	"verifier down": { status: 503, challenge: "none" },
	iss: { status: 401, challenge: "invalid_token" },
	aud: { status: 401, challenge: "invalid_token" },
	exp: { status: 401, challenge: "invalid_token" },
	nbf: { status: 401, challenge: "invalid_token" },
	scope: { status: 403, challenge: "insufficient_scope" },
	person: { status: 403, challenge: "none" },
	session: { status: 503, challenge: "none" },
	revision: { status: 503, challenge: "none" },
	admitted: { status: 503, challenge: "none" }
}

/** The claim each way's payload breaks, none for a way whose token's claims all hold. */
const spoiled: { readonly [W in Way]: Spoiled } = {
	metadata: "none",
	query: "none",
	elsewhere: "none",
	"another method": "none",
	origin: "none",
	"no bearer": "none",
	"unreadable bearer": "none",
	"another scheme": "none",
	"refused token": "none",
	"verifier down": "none",
	iss: "iss",
	aud: "aud",
	exp: "exp",
	nbf: "nbf",
	scope: "scope",
	"aud of no text": "audNoText",
	"scope of no text": "scopeNoText",
	person: "person",
	session: "none",
	revision: "none",
	admitted: "none",
	"foreign catalogue": "none",
	"another snapshot": "none"
}

const metadataUrl = `https://desk.example${metadataPath}`

/** The request of a way. */
const requestOf = (way: Way): Request => {
	const headers = new Headers({
		authorization: `Bearer ${tokens.good}`,
		"content-type": "application/json"
	})
	const body = jsonText({ jsonrpc: "2.0", id: 1, method: "tools/list" })
	switch (way) {
		case "metadata":
			return new Request(metadataUrl)
		case "query":
			return new Request(`${resource}?x=1`, { method: "POST", headers, body })
		case "elsewhere":
			return new Request("https://desk.example/m/other", { method: "POST", headers, body })
		case "another method":
			return new Request(resource, { method: "GET", headers })
		case "origin":
			headers.set("origin", "https://evil.example")
			break
		case "no bearer":
			headers.delete("authorization")
			break
		case "unreadable bearer":
			headers.set("authorization", "Bearer a b")
			break
		case "another scheme":
			headers.set("authorization", "Basic abc")
			break
		case "refused token":
			headers.set("authorization", `Bearer ${tokens.refused}`)
			break
		case "verifier down":
			headers.set("authorization", `Bearer ${tokens.down}`)
			break
		case "session":
			headers.set("mcp-session-id", "s1")
			break
		case "revision":
			headers.set("mcp-protocol-version", "2024-11-05")
			break
		case "iss":
		case "aud":
		case "exp":
		case "nbf":
		case "scope":
		case "aud of no text":
		case "scope of no text":
		case "person":
		case "admitted":
		case "foreign catalogue":
		case "another snapshot":
			break
	}
	return new Request(resource, { method: "POST", headers, body })
}

/** The catalogue a way builds the handler with: the generated one, or one of another format or another snapshot. */
const catalogueOf = (way: Way): unknown => {
	const catalogue = compiledDoor().catalogue
	if (typeof catalogue !== "object" || catalogue === null) {
		throw new Error("the generated catalogue is a record")
	}
	return way === "foreign catalogue"
		? { ...catalogue, format: "0:0" }
		: way === "another snapshot"
			? { ...catalogue, fingerprint: "another" }
			: catalogue
}

/** The door answers each request as its rules give, and refuses a catalogue that is not its served file's. */
export const anMcpDoorJudgesEachRequestBeforeItsBodyAndRefusesACatalogueNotItsServedFiles =
	property.exhaust(
		finite((source) => source.draw(element(ways))),
		{
			box: "each way a request reaches the door, and each catalogue that is not the served file's",
			needs: {},
			situations: [...ways] satisfies ReadonlyArray<Reached<Way>>,
			check: (_, c: Case<Way>) => (way) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(way)
						const services = yield* Layer.build(DbLayer.make(doorConfig(spoiled[way])))
						const built = yield* Effect.exit(
							mcpHandler({
								login: compiledDoor().login,
								catalogue: catalogueOf(way),
								sla: testSla
							}).pipe(Effect.provideContext(services))
						)
						if (way === "foreign catalogue" || way === "another snapshot") {
							const error = Exit.findErrorOption(built)
							assert.ok(error._tag === "Some", "the handler is refused")
							assert.equal(
								error.value.fault.kind,
								way === "foreign catalogue" ? "catalogue" : "paired",
								"refused for the catalogue it was given"
							)
							return
						}
						assert.ok(Exit.isSuccess(built), "the door builds over its own catalogue")
						const handler = built.value
						const response = yield* Effect.promise(() => handler(requestOf(way)))
						const want = expected[way]
						assert.equal(response.status, want.status, `${way}: the door's status`)
						const challenge = response.headers.get("www-authenticate")
						switch (want.challenge) {
							case "none":
								assert.equal(challenge, null, `${way}: no challenge`)
								break
							case "bare":
							case "invalid_request":
							case "invalid_token":
							case "insufficient_scope":
								assert.ok(
									challenge !== null &&
										Str.startsWith(`Bearer resource_metadata="${metadataUrl}", scope="profile"`)(
											challenge
										) &&
										(want.challenge === "bare"
											? !Str.includes("error=")(challenge)
											: Str.endsWith(`error="${want.challenge}"`)(challenge)),
									`${way}: the challenge names the metadata, the scopes and its error: ${challenge}`
								)
								break
						}
						if (way === "metadata") {
							const document: unknown = yield* Effect.promise(() => response.json())
							assert.deepEqual(document, {
								resource,
								authorization_servers: ["https://clerk.desk.example"],
								scopes_supported: ["profile"],
								bearer_methods_supported: ["header"]
							})
						}
					})
				),
			oracle: {
				kind: "specification",
				name: "the door's rules as mcpHandler states them (RFC 6750 §3, RFC 9728 §2 and §5.1)"
			},
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/mcp/handler.ts",
					original: "\t\t!Arr.contains(audiences, resource.uri) ||\n",
					replacement: "",
					why: "The door admits a token of another audience."
				},
				{
					file: "packages/grizzle/src/mcp/handler.ts",
					original: '\t\tif (request.headers.has("origin")) {',
					replacement: "\t\tif (false) {",
					why: "The door admits a request from a browser's page."
				},
				{
					file: "packages/grizzle/src/mcp/handler.ts",
					original: "\t\texpiry.value <= now ||\n",
					replacement: "",
					why: "The door admits an expired token."
				}
			]
		}
	)
