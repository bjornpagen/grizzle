/**
 * An MCP endpoint is an OAuth 2.1 protected resource as the MCP specification (2026-07-28 basic/authorization and its
 * authorization-server-discovery) and RFC 9728 state one, over the fixture's Worker (edge.fixtures.ts) and a model of
 * Clerk's Backend API (edge.fixtures.ts clerkBackend) holding one grant per case.
 *
 * - The oracle is the specifications' text, quoted per case and written by hand: each request's status, its exact
 *   `WWW-Authenticate` value (or none), and what its body holds, sharing no code with the edge.
 * - The box, exhausted: every case of requestCases; every case of resourceConfigs; every grant of payloadCases.
 */

import * as R from "@bjornpagen/grizzle-run"
import {
	isArray,
	isObject,
	type Json,
	type JsonObject,
	jsonArray,
	jsonNull,
	jsonNumber,
	jsonObject,
	readJson,
	safeInteger,
	writeJson
} from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite, type Gen, int, uniqueKeys, weighted } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Clock, DateTime, Effect, Layer, Result, String as Str } from "effect"
import { HttpClient, HttpClientResponse } from "effect/http"
import { TestClock } from "effect/testing"
import {
	attestedModuleFixture,
	type ClerkConfiguration,
	callerPrincipalWithSessionOnlyClient,
	callerPrincipalWithStaffClient,
	clerkAnswer,
	clerkApi,
	clerkBackend,
	clerkStating,
	type FixtureBackend,
	fixtureSessions,
	grants,
	httpEndpointWithClient,
	issuer,
	mcpOrigin,
	qtiDeclared,
	qtiResource,
	resources,
	resourcesRefused,
	sessionDecodeExitWithClient,
	signedSessionToken,
	type StatedBackend,
	tokenOnlyModuleFixture,
	unservedMountRefused,
	userAsked,
	workerAnswer,
	staffOrganization
} from "#edge-test/edge.fixtures.ts"
import { callerOf } from "#edge/authorize.ts"
import { type AttestedOrganization, clerkCrypto } from "#edge/clerk.ts"
import type { RefusalKind } from "#edge/errors.ts"
import { providing } from "#edge/host.ts"
import { backendFault } from "#edge/mount.ts"
import { attestedMemberships, principalPayload } from "#edge/oauth/attest.ts"
import { grantClaims, verifyGrant } from "#edge/oauth/grant.ts"
import {
	type McpResources,
	protectedResource,
	type ResourceDeclaration
} from "#edge/oauth/resource.ts"

/** MCP endpoint qti's metadata URL: RFC 9728 §3.1, the well-known string inserted between the host and the path. */
const metadataUrl = `${mcpOrigin}/.well-known/oauth-protected-resource/mcp/qti`

/** The challenge of each error at qti, written out by hand (RFC 6750 §3, RFC 9728 §5.1, MCP Scope Selection Strategy). */
const challenges = {
	none: `Bearer resource_metadata="${metadataUrl}", scope="profile"`,
	invalidToken: `Bearer resource_metadata="${metadataUrl}", scope="profile", error="invalid_token"`,
	insufficientScope: `Bearer resource_metadata="${metadataUrl}", scope="profile", error="insufficient_scope"`
} as const

type Challenge = { readonly kind: "exactly"; readonly value: string } | { readonly kind: "none" }

/** A request to the fixture's Worker and its answer. */
interface RequestCase {
	readonly name: string
	readonly request: Parameters<typeof workerAnswer>[1]
	readonly status: number
	readonly challenge: Challenge
	readonly body: (text: string) => boolean
}

const member = (json: Json, key: string): Json | undefined =>
	isObject(json) ? json.members.get(key) : undefined

/** A body that is one JSON text meeting `holds`. */
const json =
	(holds: (value: Json) => boolean) =>
	(text: string): boolean => {
		const read = readJson(text)
		return read.tag === "Read" && holds(read.value)
	}

const refusal = (kind: string): ((text: string) => boolean) =>
	json((value) => member(value, "_tag") === "RequestRefused" && member(value, "kind") === kind)

/** A tools/list of MCP endpoint qti (MCP 2026-07-28 streamable-http), bearing `bearer`. */
const toolsList =
	(bearer: string): RequestCase["request"] =>
	(s) =>
		Effect.succeed(
			s.post(
				"/mcp/qti",
				'{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}}',
				[
					["accept", "application/json, text/event-stream"],
					["mcp-protocol-version", "2026-07-28"],
					["mcp-method", "tools/list"],
					...(bearer === "" ? [] : [["authorization", `Bearer ${bearer}`] as const])
				]
			)
		)

const exactly = (value: string): Challenge => ({ kind: "exactly", value })
const none: Challenge = { kind: "none" }

/** The metadata document a GET at qti's metadata path answers (RFC 9728 §2, §3.2; MCP: at least one server). */
const isQtiMetadata = (doc: Json): boolean => {
	const servers = member(doc, "authorization_servers")
	const scopes = member(doc, "scopes_supported")
	const methods = member(doc, "bearer_methods_supported")
	return (
		isObject(doc) &&
		member(doc, "resource") === qtiResource &&
		servers !== undefined &&
		isArray(servers) &&
		servers.items.length === 1 &&
		servers.items[0] === issuer &&
		scopes !== undefined &&
		isArray(scopes) &&
		scopes.items.length === 1 &&
		scopes.items[0] === "profile" &&
		methods !== undefined &&
		isArray(methods) &&
		methods.items.length === 1 &&
		methods.items[0] === "header" &&
		doc.members.size === 4
	)
}

/** Every request the property sends, with the specification's answer. */
const requestCases: ReadonlyArray<RequestCase> = [
	{
		name: "RFC 9728 §3.1/§3.2: a GET of the metadata path answers the document, 200",
		request: () => Effect.succeed(new Request(metadataUrl)),
		status: 200,
		challenge: none,
		body: json(isQtiMetadata)
	},
	{
		name: "RFC 9728 §3.1: the metadata is queried with GET; a POST is 405",
		request: (s) =>
			Effect.succeed(s.post("/.well-known/oauth-protected-resource/mcp/qti", "{}", [])),
		status: 405,
		challenge: none,
		body: (text) => text === ""
	},
	{
		name: "the root well-known path names no resource of the module (each MCP endpoint's is path-inserted)",
		request: () => Effect.succeed(new Request(`${mcpOrigin}/.well-known/oauth-protected-resource`)),
		status: 404,
		challenge: none,
		body: refusal("route")
	},
	{
		name: "MCP: a 401 with no token names resource_metadata and the scope, and no error code (RFC 6750 §3.1)",
		request: toolsList(""),
		status: 401,
		challenge: exactly(challenges.none),
		body: refusal("noToken")
	},
	{
		name: "a grant Clerk issued for this resource, holding profile, lists the tools",
		request: toolsList(grants.staff),
		status: 200,
		challenge: none,
		body: json((value) => member(value, "result") !== undefined)
	},
	{
		name: "RFC 8707 / MCP audience: a grant issued for another resource is invalid_token",
		request: toolsList(grants.elsewhere),
		status: 401,
		challenge: exactly(challenges.invalidToken),
		body: refusal("unauthenticated")
	},
	{
		name: "RFC 8707 / MCP audience: a grant naming no resource is invalid_token",
		request: toolsList(grants.unbound),
		status: 401,
		challenge: exactly(challenges.invalidToken),
		body: refusal("unauthenticated")
	},
	{
		name: "MCP: an expired grant (Clerk's flag) is 401 invalid_token",
		request: toolsList(grants.expired),
		status: 401,
		challenge: exactly(challenges.invalidToken),
		body: refusal("tokenExpired")
	},
	{
		name: "MCP: a grant whose expiration has passed by the edge's clock, whatever Clerk's flag, is 401 invalid_token",
		request: toolsList(grants.lapsed),
		status: 401,
		challenge: exactly(challenges.invalidToken),
		body: refusal("tokenExpired")
	},
	{
		name: "a grant Clerk answers as no longer active is 401 invalid_token",
		request: toolsList(grants.inactive),
		status: 401,
		challenge: exactly(challenges.invalidToken),
		body: refusal("tokenExpired")
	},
	{
		name: "a grant bounded by no expiry is 401 invalid_token (RFC 9068 §2.2 exp)",
		request: toolsList(grants.endless),
		status: 401,
		challenge: exactly(challenges.invalidToken),
		body: refusal("unauthenticated")
	},
	{
		name: "a revoked grant is 401 invalid_token",
		request: toolsList(grants.revoked),
		status: 401,
		challenge: exactly(challenges.invalidToken),
		body: refusal("unauthenticated")
	},
	{
		name: "a delegated grant (RFC 8693 act) is 401 invalid_token",
		request: toolsList(grants.delegated),
		status: 401,
		challenge: exactly(challenges.invalidToken),
		body: refusal("unauthenticated")
	},
	{
		name: "wrong issuer: another instance's grant, which this instance's Clerk holds none by (404), is 401 invalid_token",
		request: toolsList(grants.unknown),
		status: 401,
		challenge: exactly(challenges.invalidToken),
		body: refusal("unauthenticated")
	},
	{
		name: "MCP 'MUST NOT accept or transit any other tokens': a browser's Clerk session token at the MCP endpoint is 401 invalid_token",
		request: (s) => Effect.flatMap(s.token, (token) => toolsList(token)(s)),
		status: 401,
		challenge: exactly(challenges.invalidToken),
		body: refusal("unauthenticated")
	},
	{
		name: "MCP Runtime Insufficient Scope: a grant lacking profile is 403 insufficient_scope, naming the scope and the metadata",
		request: toolsList(grants.unscoped),
		status: 403,
		challenge: exactly(challenges.insufficientScope),
		body: refusal("insufficientScope")
	},
	{
		name: "Clerk not answering a grant's verify is 503, never a refusal of the grant",
		request: toolsList(grants.outage),
		status: 503,
		challenge: none,
		body: refusal("verifierUnavailable")
	},
	{
		name: "a grant whose claims the role refuses (a subject that is no user_) is 403 forbidden, no challenge",
		request: toolsList(grants.org),
		status: 403,
		challenge: none,
		body: refusal("forbidden")
	},
	{
		name: "a Clerk answering another user's membership is 503, never their role attested to the caller",
		request: toolsList(grants.leak),
		status: 503,
		challenge: none,
		body: refusal("verifierUnavailable")
	},
	{
		name: "a 200 whose `active` is a text is no Clerk answer: 503, never the grant admitted",
		request: toolsList(grants.activeText),
		status: 503,
		challenge: none,
		body: refusal("verifierUnavailable")
	},
	{
		name: "a 200 whose `expiration` is neither null nor Unix seconds is no Clerk answer: 503",
		request: toolsList(grants.expirationText),
		status: 503,
		challenge: none,
		body: refusal("verifierUnavailable")
	},
	{
		name: "a scope holding a space is no Clerk answer (it would pass for two in `scope`): 503",
		request: toolsList(grants.spacedScope),
		status: 503,
		challenge: none,
		body: refusal("verifierUnavailable")
	},
	{
		name: "a bare oat_ prefix is no grant: 401 invalid_token, never sent to Clerk",
		request: toolsList("oat_"),
		status: 401,
		challenge: exactly(challenges.invalidToken),
		body: refusal("unauthenticated")
	},
	{
		name: "RFC 9110 §11.1: the Bearer scheme in any case and RFC 6750 §2.1's spaces read the grant",
		request: (s) =>
			Effect.map(toolsList("")(s), (request) => {
				request.headers.set("authorization", `bearer  ${grants.staff}`)
				return request
			}),
		status: 200,
		challenge: none,
		body: json((value) => member(value, "result") !== undefined)
	},
	{
		name: "RFC 6750 §3.1: an Authorization header holding no Bearer token is invalid_token, not a missing token",
		request: (s) =>
			Effect.map(toolsList("")(s), (request) => {
				request.headers.set("authorization", "Basic dXNlcjpwYXNz")
				return request
			}),
		status: 401,
		challenge: exactly(challenges.invalidToken),
		body: refusal("unauthenticated")
	},
	{
		name: "an HTTP endpoint admits no grant: an OAuth access token where a session token is read is 401",
		request: (s) =>
			Effect.succeed(
				s.post("/web/author/Item.list", "{}", [["authorization", `Bearer ${grants.staff}`]])
			),
		status: 401,
		challenge: exactly('Bearer error="invalid_token"'),
		body: refusal("unauthenticated")
	}
]

/** Each request to the fixture's Worker answers its status, its exact challenge and its body, as the specifications state. */
export const anMcpEndpointIsAnOAuthProtectedResource = property.exhaust(
	finite((source) => Arr.getUnsafe(requestCases, source.draw(int(0, requestCases.length - 1)))),
	{
		needs: {},
		situations: [],
		check: () => (value) =>
			Effect.gen(function* () {
				const answer = yield* workerAnswer(resources, value.request)
				assert.equal(answer.status, value.status, `${value.name}: the status`)
				const header = answer.headers.get("www-authenticate")
				assert.equal(
					header,
					value.challenge.kind === "exactly" ? value.challenge.value : null,
					`${value.name}: the challenge`
				)
				if (answer.status === 200 && Str.startsWith("RFC 9728")(value.name)) {
					assert.equal(answer.headers.get("content-type"), "application/json", value.name)
				}
				assert.ok(value.body(answer.text), `${value.name}: the body ${answer.text}`)
			}),
		show: (value) => value.name,
		oracle: {
			kind: "specification",
			name: "MCP 2026-07-28 basic/authorization and authorization-server-discovery; RFC 9728 §2, §3, §5.1; RFC 6750 §3.1; RFC 8707 §2"
		},
		box: "every request of requestCases",
		kept: [],
		kills: [
			{
				file: "packages/edge/src/oauth/grant.ts",
				original:
					"if (!Arr.isReadonlyArrayNonEmpty(audiences) || !Arr.contains(audiences, resource.uri)) {",
				replacement: "if (!Arr.isReadonlyArrayNonEmpty(audiences)) {",
				why: "A grant Clerk issued for another resource opens this one (RFC 8707 audience; MCP token passthrough): the elsewhere case answers 200."
			},
			{
				file: "packages/edge/src/oauth/grant.ts",
				original: "if (isExpired || DateTime.isLessThanOrEqualTo(expiresAt, now)) {",
				replacement: "if (isExpired) {",
				why: "A grant past its expiration opens the endpoint while Clerk's flag lags: the lapsed case answers 200."
			},
			{
				file: "packages/edge/src/oauth/grant.ts",
				original: "if (revoked) {",
				replacement: "if (revoked && isExpired) {",
				why: "A grant revoked in Clerk keeps working until it expires: the revoked case answers 200."
			},
			{
				file: "packages/edge/src/oauth/grant.ts",
				original: 'if (body.members.has("act")) {',
				replacement: 'if (body.members.has("actor")) {',
				why: "A token exchanged for another party to act as the person opens the endpoint: the delegated case answers 200."
			},
			{
				file: "packages/edge/src/oauth/grant.ts",
				original:
					"const missing = Arr.filter(resource.scopes, (scope) => !Arr.contains(scopes, scope))",
				replacement: "const missing: ReadonlyArray<string> = []",
				why: "A grant lacking a required scope opens the endpoint: the unscoped case answers 200, not 403 insufficient_scope."
			},
			{
				file: "packages/edge/src/oauth/grant.ts",
				original: "if (answer.status === 404) {",
				replacement: "if (answer.status === 404 || answer.status === 503) {",
				why: "Clerk's outage is answered as a refusal of the grant: the outage case answers 401, and the client signs in again for nothing."
			},
			{
				file: "packages/edge/src/oauth/attest.ts",
				original: "(named === undefined || named === user)",
				replacement: "true",
				why: "A Clerk answering another member's membership attests their role to the caller: the leak case answers 200 as admin."
			},
			{
				file: "packages/edge/src/oauth/grant.ts",
				original: "if (active !== undefined) {",
				replacement: "if (active === null) {",
				why: 'A 200 whose `active` is the text "false" admits the grant: the active-text case answers 200.'
			},
			{
				file: "packages/edge/src/oauth/grant.ts",
				original: "!Arr.every(scopes, isScopeToken) ||",
				replacement: "",
				why: "A scope holding a space passes into `scope` as two: the spaced-scope case answers 200."
			},
			{
				file: "packages/edge/src/mcp.ts",
				original: '\t\t\treturn [["www-authenticate", challenge(challenger.resource, error)]]',
				replacement: '\t\t\treturn [["www-authenticate", "Bearer"]]',
				why: "An MCP endpoint's 401 names no resource_metadata, so a client cannot discover its authorization server (MCP: MUST implement one discovery mechanism)."
			},
			{
				file: "packages/edge/src/host.ts",
				original: "if (described !== undefined) {",
				replacement: 'if (described !== undefined && path === "") {',
				why: "The protected resource metadata is not answered at its well-known path: the GET case answers 404."
			}
		]
	}
)

/**
 * Blueprint's MCP door as metis declares it and alphatest's staff sign-in reaches it, byte for byte: the door at /m/mcp
 * of alphatest.alpha.school, its grants issued by Clerk's instance at clerk.alphatest.alpha.school, each holding
 * `profile`. Written out by hand from v1's door, sharing no code with the edge.
 */
const blueprintOrigin = "https://alphatest.alpha.school"
const blueprint: McpResources = {
	authorizationServer: "https://clerk.alphatest.alpha.school",
	endpoints: { qti: { uri: `${blueprintOrigin}/m/mcp`, scopes: ["profile"] } }
}
const blueprintMetadataUrl = `${blueprintOrigin}/.well-known/oauth-protected-resource/m/mcp`

/** Each request to Blueprint's door and the exact bytes its status line, challenge and body must carry. */
const blueprintCases: ReadonlyArray<{
	readonly name: string
	readonly request: RequestCase["request"]
	readonly status: number
	readonly challenge: Challenge
	readonly body: string
}> = [
	{
		name: "the metadata at /.well-known/oauth-protected-resource/m/mcp: resource /m/mcp, Clerk's instance its server",
		request: () => Effect.succeed(new Request(blueprintMetadataUrl)),
		status: 200,
		challenge: none,
		body: '{"resource":"https://alphatest.alpha.school/m/mcp","authorization_servers":["https://clerk.alphatest.alpha.school"],"scopes_supported":["profile"],"bearer_methods_supported":["header"]}'
	},
	{
		name: "a call at /m/mcp with no token: 401 naming the metadata URL and scope profile, as v1's door",
		request: (s) =>
			Effect.map(toolsList("")(s), (request) => new Request(`${blueprintOrigin}/m/mcp`, request)),
		status: 401,
		challenge: exactly(
			'Bearer resource_metadata="https://alphatest.alpha.school/.well-known/oauth-protected-resource/m/mcp", scope="profile"'
		),
		body: '{"_tag":"RequestRefused","kind":"noToken","message":"no Authorization: Bearer token"}'
	}
]

/** Blueprint's door answers each request with exactly the bytes alphatest's sign-in reads. */
export const blueprintsDoorAnswersItsDeclaredPaths = property.exhaust(
	finite((source) => Arr.getUnsafe(blueprintCases, source.draw(int(0, blueprintCases.length - 1)))),
	{
		needs: {},
		situations: [],
		check: () => (value) =>
			Effect.gen(function* () {
				const answer = yield* workerAnswer(blueprint, value.request)
				assert.equal(answer.status, value.status, `${value.name}: the status`)
				assert.equal(
					answer.headers.get("www-authenticate"),
					value.challenge.kind === "exactly" ? value.challenge.value : null,
					`${value.name}: the challenge`
				)
				assert.equal(answer.headers.get("content-type"), "application/json", value.name)
				assert.equal(answer.text, value.body, `${value.name}: the body`)
			}),
		show: (value) => value.name,
		oracle: {
			kind: "specification",
			name: "Blueprint's MCP door paths (metis, 14 Dec), v1's door; RFC 9728 §2, §3.1, §5.1"
		},
		box: "every request of blueprintCases",
		kept: [],
		kills: [
			{
				file: "packages/edge/src/oauth/resource.ts",
				original: "metadataUrl: `${origin}${metadataPrefix}${path}`,",
				replacement: "metadataUrl: `${origin}${metadataPrefix}`,",
				why: "The 401 at /m/mcp names the origin's metadata, not /m/mcp's: alphatest's sign-in discovers no resource."
			}
		]
	}
)

/** A declared resource and its authorization server, and the metadata path it names, or its refusal. */
interface DeclarationCase {
	readonly name: string
	readonly declared: ResourceDeclaration
	readonly server: string
	readonly resource:
		| { readonly kind: "names"; readonly metadataUrl: string }
		| { readonly kind: "refused" }
}

const declaring = (
	name: string,
	uri: string,
	resource: DeclarationCase["resource"]
): DeclarationCase => ({ name, declared: { ...qtiDeclared, uri }, server: issuer, resource })

const refusedCase: DeclarationCase["resource"] = { kind: "refused" }

const declarationCases: ReadonlyArray<DeclarationCase> = [
	declaring("the fixture's", qtiResource, { kind: "names", metadataUrl }),
	declaring(
		"metis's, a path of its own (RFC 9728 §3.1 path insertion)",
		"https://alphatest.alpha.school/m/mcp",
		{
			kind: "names",
			metadataUrl: "https://alphatest.alpha.school/.well-known/oauth-protected-resource/m/mcp"
		}
	),
	declaring("an origin alone", "https://edge.example", {
		kind: "names",
		metadataUrl: "https://edge.example/.well-known/oauth-protected-resource"
	}),
	declaring("on a port", "https://edge.example:8443/mcp", {
		kind: "names",
		metadataUrl: "https://edge.example:8443/.well-known/oauth-protected-resource/mcp"
	}),
	declaring("http", "http://edge.example/mcp/qti", refusedCase),
	declaring("a trailing slash", "https://edge.example/mcp/qti/", refusedCase),
	declaring("an origin's trailing slash", "https://edge.example/", refusedCase),
	declaring("an uppercase host", "https://Edge.example/mcp/qti", refusedCase),
	declaring("the default port spelled", "https://edge.example:443/mcp/qti", refusedCase),
	declaring("userinfo", "https://u@edge.example/mcp/qti", refusedCase),
	declaring("a query", "https://edge.example/mcp/qti?x=1", refusedCase),
	declaring("a # part", "https://edge.example/mcp/qti#x", refusedCase),
	declaring("a dot segment", "https://edge.example/mcp/../qti", refusedCase),
	declaring("under /.well-known", "https://edge.example/.well-known/mcp", refusedCase),
	{ ...declaring("an http issuer", qtiResource, refusedCase), server: "http://clerk.app.example" },
	{
		name: "offline_access required (MCP: SHOULD NOT be in scopes_supported)",
		declared: { ...qtiDeclared, scopes: ["profile", "offline_access"] },
		server: issuer,
		resource: refusedCase
	},
	{
		name: "a scope twice",
		declared: { ...qtiDeclared, scopes: ["profile", "profile"] },
		server: issuer,
		resource: refusedCase
	},
	{
		name: "a scope holding a quote",
		declared: { ...qtiDeclared, scopes: ['pro"file'] },
		server: issuer,
		resource: refusedCase
	},
	{
		name: "an empty scope",
		declared: { ...qtiDeclared, scopes: [""] },
		server: issuer,
		resource: refusedCase
	}
]

/** A declaration names a protected resource exactly when its URI, issuer and scopes are canonical. */
export const aDeclaredResourceIsOneCanonicalResource = property.exhaust(
	finite((source) =>
		Arr.getUnsafe(declarationCases, source.draw(int(0, declarationCases.length - 1)))
	),
	{
		needs: {},
		situations: [],
		check: () => (value) =>
			Effect.sync(() => {
				const read = protectedResource(value.declared, value.server)
				if (value.resource.kind === "names") {
					assert.ok(Result.isSuccess(read), `${value.name}: names a resource`)
					assert.equal(
						Result.isSuccess(read) ? read.success.metadataUrl : "",
						value.resource.metadataUrl,
						value.name
					)
				} else {
					assert.ok(Result.isFailure(read), `${value.name}: refused`)
				}
			}),
		show: (value) => value.name,
		oracle: {
			kind: "specification",
			name: "MCP Canonical Server URI; RFC 9728 §3.1 path insertion and §3.3 identical resource; RFC 6749 §3.3 scope-token"
		},
		box: "every declaration of declarationCases",
		kept: [],
		kills: []
	}
)

/** A mount's resources, each breaking the rule that every MCP endpoint declares one resource at a path of its own. */
const brokenResources: ReadonlyArray<{ readonly name: string; readonly resources: McpResources }> =
	[
		{ name: "the MCP endpoint declares none", resources: { ...resources, endpoints: {} } },
		{
			name: "a declaration naming no MCP endpoint",
			resources: { ...resources, endpoints: { qti: qtiDeclared, other: qtiDeclared } }
		},
		{
			name: "a resource at an HTTP endpoint's path",
			resources: {
				...resources,
				endpoints: { qti: { ...qtiDeclared, uri: `${mcpOrigin}/web/author/Item.list` } }
			}
		},
		{
			name: "a resource that is no canonical URI",
			resources: { ...resources, endpoints: { qti: { ...qtiDeclared, uri: `${qtiResource}/` } } }
		}
	]

/** Mounting resources that break the rule throws, so the Worker never deploys; the fixture's resources mount. */
export const aMountDeclaresOneResourcePerMcpEndpoint = property.exhaust(
	finite((source) =>
		Arr.getUnsafe(brokenResources, source.draw(int(0, brokenResources.length - 1)))
	),
	{
		needs: {},
		situations: [],
		check: () => (value) =>
			Effect.sync(() => {
				assert.ok(resourcesRefused(value.resources), `${value.name}: mount throws`)
				assert.ok(!resourcesRefused(resources), "the fixture's resources mount")
			}),
		show: (value) => value.name,
		oracle: {
			kind: "specification",
			name: "host.ts routesOf: one declared resource per MCP endpoint"
		},
		box: "every break of brokenResources",
		kept: [],
		kills: [
			{
				file: "packages/edge/src/host.ts",
				original: "if (taken(resource.path) || taken(resource.metadataPath)) {",
				replacement: "if (taken(resource.metadataPath)) {",
				why: "An MCP endpoint's resource shadows an HTTP endpoint at its path: the colliding mount deploys."
			}
		]
	}
)

/**
 * A Clerk configuration's Backend API part, and whether a mount takes it: one serving MCP endpoints (`served`), and one
 * serving none (`unserved`).
 */
const backendConfigs: ReadonlyArray<{
	readonly name: string
	readonly backend: StatedBackend
	readonly mounts: { readonly served: boolean; readonly unserved: boolean }
}> = [
	{
		name: "Clerk's",
		backend: {
			tag: "Api",
			apiUrl: "https://api.clerk.com",
			organizations: [{ id: staffOrganization, role: "held" }]
		},
		mounts: { served: true, unserved: true }
	},
	{
		name: "no Organization",
		backend: { tag: "Api", apiUrl: "https://api.clerk.com", organizations: [] },
		mounts: { served: true, unserved: true }
	},
	{
		name: "a /v1 path, which doubles the version",
		backend: { tag: "Api", apiUrl: "https://api.clerk.com/v1", organizations: [] },
		mounts: { served: false, unserved: false }
	},
	{
		name: "a trailing slash",
		backend: { tag: "Api", apiUrl: "https://api.clerk.com/", organizations: [] },
		mounts: { served: false, unserved: false }
	},
	{
		name: "http, the secret key in the clear",
		backend: { tag: "Api", apiUrl: "http://api.clerk.com", organizations: [] },
		mounts: { served: false, unserved: false }
	},
	{
		name: "an Organization twice",
		backend: {
			tag: "Api",
			apiUrl: "https://api.clerk.com",
			organizations: [
				{ id: staffOrganization, role: "held" },
				{ id: staffOrganization, role: "member" }
			]
		},
		mounts: { served: false, unserved: false }
	},
	{
		name: "a path segment for an Organization",
		backend: {
			tag: "Api",
			apiUrl: "https://api.clerk.com",
			organizations: [{ id: "..", role: "held" }]
		},
		mounts: { served: false, unserved: false }
	},
	{
		name: "an empty Organization",
		backend: {
			tag: "Api",
			apiUrl: "https://api.clerk.com",
			organizations: [{ id: "", role: "held" }]
		},
		mounts: { served: false, unserved: false }
	},
	{
		name: "no Backend API: no grant is verified, so no MCP endpoint is served",
		backend: { tag: "None" },
		mounts: { served: false, unserved: true }
	}
]

/**
 * A mount takes a Clerk configuration's Backend API part exactly when its API URL is a canonical https origin and its
 * Organizations ids, each once; one stating no Backend API, exactly when the mount serves no MCP endpoint and mounts
 * no module reading attested memberships.
 */
export const aClerkConfigurationIsReadOnceAtMount = property.exhaust(
	finite((source) => Arr.getUnsafe(backendConfigs, source.draw(int(0, backendConfigs.length - 1)))),
	{
		needs: {},
		situations: [],
		check: () => (value) =>
			Effect.sync(() => {
				const clerk = clerkStating(value.backend)
				assert.equal(
					Result.isSuccess(
						backendFault(clerk, { tag: "Served", resources: {}, settings: {} }, [
							tokenOnlyModuleFixture
						])
					),
					value.mounts.served,
					`${value.name}: under a mount serving MCP endpoints`
				)
				assert.equal(
					Result.isSuccess(backendFault(clerk, { tag: "Unserved" }, [tokenOnlyModuleFixture])),
					value.mounts.unserved,
					`${value.name}: under a mount serving no MCP endpoint and token-only modules`
				)
				assert.equal(
					Result.isSuccess(backendFault(clerk, { tag: "Unserved" }, [attestedModuleFixture])),
					value.mounts.served,
					`${value.name}: under a mount serving no MCP endpoint and an attested module`
				)
				assert.equal(
					unservedMountRefused(value.backend, false),
					!value.mounts.unserved,
					`${value.name}: a Worker's mount serving no MCP endpoint, token-only`
				)
				assert.equal(
					unservedMountRefused(value.backend, true),
					!value.mounts.served,
					`${value.name}: a Worker's mount serving no MCP endpoint, attested`
				)
			}),
		show: (value) => value.name,
		oracle: {
			kind: "specification",
			name: "backend.ts backendConfig: Clerk's Backend API origin and Organization ids; clerk.ts ClerkBackendConfig: no Backend API, no MCP endpoint and no attested role"
		},
		box: "every configuration of backendConfigs, under a mount serving MCP endpoints, token-only Unserved, and attested Unserved",
		kept: [],
		kills: [
			{
				file: "packages/edge/src/mount.ts",
				original: 'if (mcp.tag === "Served") {',
				replacement: "if (false) {",
				why: "A mount serving MCP endpoints stands on a Clerk configuration that reaches no Backend API: it deploys, and every MCP call is refused."
			},
			{
				file: "packages/edge/src/mount.ts",
				original:
					"if (attestedRoles.length > 0 || Arr.some(modules, (module) => module.readsAttestation)) {",
				replacement: "if (false) {",
				why: "A mount serving an attested role stands on a Clerk configuration that reaches no Backend API: it deploys instead of refusing at mount."
			},
			{
				file: "packages/edge/src/mount.ts",
				original: "backendFault(options.clerk, options.mcp, options.modules),",
				replacement: "Result.void,",
				why: "A mount reads no Clerk configuration: one whose API URL is http deploys, and sends the secret key in the clear."
			}
		]
	}
)

/**
 * A grant's payload: the token claims Clerk verified and the memberships Clerk attests, as the role reads them, of a
 * deployment reaching the Backend API as `backend` states, and the Backend API calls reading it makes.
 */
interface PayloadCase {
	readonly name: string
	readonly grant: string
	readonly backend: FixtureBackend
	readonly calls: number
	readonly payload:
		| { readonly kind: "is"; readonly json: string }
		| { readonly kind: "refused"; readonly refusal: string }
}

const payloadCases: ReadonlyArray<PayloadCase> = [
	{
		name: "a staff member's grant: the grant's claims, and their membership attested with Clerk's role key",
		grant: grants.staff,
		backend: { tag: "Api", secretKey: clerkApi.secretKey },
		calls: 2,
		payload: {
			kind: "is",
			json: `{"token":{"iss":"${issuer}","sub":"user_2abc","aud":["${qtiResource}"],"scope":"profile email offline_access","exp":1099511627776,"client_id":"client_fixture"},"attested":{"memberships":[{"organization":"${staffOrganization}","role":"org:admin"}]}}`
		}
	},
	{
		name: "a visitor's grant: no membership, the empty set (no maybe)",
		grant: grants.visitor,
		backend: { tag: "Api", secretKey: clerkApi.secretKey },
		calls: 2,
		payload: {
			kind: "is",
			json: `{"token":{"iss":"${issuer}","sub":"user_2visitor","aud":["${qtiResource}"],"scope":"profile email offline_access","exp":1099511627776,"client_id":"client_fixture"},"attested":{"memberships":[]}}`
		}
	},
	{
		name: "a Backend API refusing the edge's secret key is the verifier unavailable, never the grant refused",
		grant: grants.staff,
		backend: { tag: "Api", secretKey: "sk_test_wrong" },
		calls: 1,
		payload: { kind: "refused", refusal: "verifierUnavailable" }
	},
	{
		name: "a deployment that reaches no Backend API verifies no grant: every one refused, and no call made",
		grant: grants.staff,
		backend: { tag: "None" },
		calls: 0,
		payload: { kind: "refused", refusal: "unauthenticated" }
	}
]

/** The attested producer: the payload a grant's caller is decoded from, exactly. */
export const aGrantsPayloadIsItsClaimsAndItsAttestation = property.exhaust(
	finite((source) => Arr.getUnsafe(payloadCases, source.draw(int(0, payloadCases.length - 1)))),
	{
		needs: {},
		situations: [],
		check: () => (value) =>
			Effect.gen(function* () {
				const sessions = yield* fixtureSessions(value.backend)
				const resource = yield* Effect.fromResult(protectedResource(qtiDeclared, issuer)).pipe(
					Effect.orDie
				)
				const request = new Request(qtiResource, {
					method: "POST",
					headers: { authorization: `Bearer ${value.grant}` }
				})
				const counter = { calls: 0 }
				const counted = HttpClient.make((sent) => {
					counter.calls += 1
					return clerkBackend.execute(sent)
				})
				const read = yield* sessions
					.mcp(request, resource)
					.pipe(
						providing(Layer.merge(clerkCrypto, Layer.succeed(HttpClient.HttpClient, counted))),
						Effect.result
					)
				assert.equal(counter.calls, value.calls, `${value.name}: Backend API calls`)
				if (value.payload.kind === "is") {
					assert.ok(Result.isSuccess(read), `${value.name}: verified`)
					assert.equal(
						Result.isSuccess(read) ? writeJson(read.success) : "",
						value.payload.json,
						value.name
					)
				} else {
					assert.equal(
						Result.isFailure(read) && read.failure._tag === "RequestRefused"
							? read.failure.kind
							: "",
						value.payload.refusal,
						value.name
					)
				}
			}),
		show: (value) => value.name,
		oracle: {
			kind: "specification",
			name: "attest.ts principalPayload; RFC 9068 §2.2 claim names"
		},
		box: "every grant of payloadCases",
		kept: [],
		kills: [
			{
				file: "packages/edge/src/sessions.ts",
				original: "return yield* noBackend",
				replacement: "return principalPayload(token, [])",
				why: "A deployment that reaches no Backend API takes a grant no one verified: any bearer of the grant's form is a caller."
			}
		]
	}
)

interface AttestedStaffClaims {
	readonly Session__sub: string
	readonly StaffMembership__organization: string
	readonly StaffMembership__role: "org:member" | "org:admin"
}

const staffRoleFixture: R.Role<"l__metis__staff", "builder", AttestedStaffClaims, true> = {
	login: "l__metis__staff",
	name: "builder",
	dbRole: "r__metis__builder",
	readsAttestation: true,
	claims: (p) =>
		R.json.decode(4096, (c) => ({
			Session__sub: c.text(c.at(p, ["token", "sub"]), 255, ["token", "sub"]),
			StaffMembership__organization: c.text(c.at(p, ["attested", "organization"]), 255, [
				"attested",
				"organization"
			]),
			StaffMembership__role: c.handle(
				c.at(p, ["attested", "role"]),
				{ "org:member": 0, "org:admin": 1 },
				["attested", "role"]
			)
		})),
	json: (k) =>
		R.json.canonical([
			["Session__sub", R.json.of.text(k.Session__sub)],
			["StaffMembership__organization", R.json.of.text(k.StaffMembership__organization)],
			[
				"StaffMembership__role",
				R.json.code(k.StaffMembership__role, { "org:member": 0, "org:admin": 1 })
			]
		]),
	admission: { tag: "AllOpen", open: [] }
}

interface AttestedCase {
	readonly name: string
	readonly token: ReadonlyArray<readonly [string, Json]>
	readonly memberships: ReadonlyArray<{ readonly organization: string; readonly role: string }>
	readonly expected:
		| {
				readonly kind: "encoded"
				readonly organization: string
				readonly role: "org:member" | "org:admin"
		  }
		| { readonly kind: "refused" }
}

const attestedCases: ReadonlyArray<AttestedCase> = [
	{
		name: "single org:admin membership decodes via attested.memberships",
		token: [["sub", "user_admin"]],
		memberships: [{ organization: staffOrganization, role: "org:admin" }],
		expected: { kind: "encoded", organization: staffOrganization, role: "org:admin" }
	},
	{
		name: "single org:member membership decodes via attested.memberships",
		token: [["sub", "user_editor"]],
		memberships: [{ organization: staffOrganization, role: "org:member" }],
		expected: { kind: "encoded", organization: staffOrganization, role: "org:member" }
	},
	{
		name: "multiple memberships select the matching membership atomically",
		token: [["sub", "user_multi"]],
		memberships: [
			{ organization: "org_other123", role: "org:viewer" },
			{ organization: staffOrganization, role: "org:admin" }
		],
		expected: { kind: "encoded", organization: staffOrganization, role: "org:admin" }
	},
	{
		name: "empty memberships refuse even when token forges organization and role",
		token: [
			["sub", "user_forged"],
			["organization", staffOrganization],
			["role", "org:admin"]
		],
		memberships: [],
		expected: { kind: "refused" }
	},
	{
		name: "unadmitted membership role refuses",
		token: [["sub", "user_viewer"]],
		memberships: [{ organization: staffOrganization, role: "org:viewer" }],
		expected: { kind: "refused" }
	}
]

/**
 * `callerOf` projects each attested membership in `principalPayload`'s `attested.memberships` onto `attested`
 * atomically so generated `g.attested` claim decoders (`c.at(p, ["attested", ...])`) accept valid staff memberships
 * and refuse empty or forged ones.
 */
export const callerOfDecodesAttestedMembershipsFromPrincipalPayload = property.exhaust(
	finite((source) => Arr.getUnsafe(attestedCases, source.draw(int(0, attestedCases.length - 1)))),
	{
		needs: {},
		situations: [],
		check: () => (value) =>
			Effect.sync(() => {
				const payload = principalPayload(jsonObject(value.token), value.memberships)
				const decoded = callerOf(staffRoleFixture, payload)
				if (value.expected.kind === "encoded") {
					assert.equal(decoded.tag, "Encoded", value.name)
					if (decoded.tag === "Encoded") {
						assert.equal(
							decoded.value.claims.StaffMembership__organization,
							value.expected.organization,
							`${value.name}: organization`
						)
						assert.equal(
							decoded.value.claims.StaffMembership__role,
							value.expected.role,
							`${value.name}: role`
						)
					}
				} else {
					assert.equal(decoded.tag, "InputRefused", value.name)
				}
			}),
		show: (value) => value.name,
		oracle: {
			kind: "specification",
			name: "authorize.ts callerOf over attest.ts principalPayload attested.memberships"
		},
		box: "every attested membership shape in attestedCases",
		kept: [],
		kills: [
			{
				file: "packages/edge/src/authorize.ts",
				original: "const [first, ...rest] = attestedViewsOf(payload)",
				replacement: "const [first, ...rest] = [payload] as const",
				why: "Without attestedViewsOf, generated g.attested decoders look up attested.role and refuse every attested Clerk membership."
			}
		]
	}
)

/** The Organizations a drawn deployment may state; `org_gone` is one Clerk does not hold, so no one is its member. */
const statable = [staffOrganization, "org_engineering", "org_learning", "org_gone"] as const

/** The Organizations a drawn user may be a member of, one of them (`org_elsewhere`) stated by no deployment. */
const joinable = [staffOrganization, "org_engineering", "org_learning", "org_elsewhere"] as const

const roleKeys = ["org:admin", "org:member", "org:viewer"] as const

/**
 * How an item of Clerk's answer names its user: as the one asked, by no `public_user_data` or a null one, neither of
 * which its description forbids, or as another user.
 */
const namings = ["asked", "absent", "null", "another"] as const

/** One membership Clerk holds of the drawn user, its role (none, where Clerk states no text), and how it names the user. */
interface HeldMembership {
	readonly organization: (typeof joinable)[number]
	readonly role: (typeof roleKeys)[number] | "none"
	readonly naming: (typeof namings)[number]
}

/** What Clerk answers a read of the drawn user's memberships: them all, some of them, one twice, or no list. */
const answerings = [
	"whole",
	"cutShort",
	"twice",
	"noSuchUser",
	"elsewhere404",
	"refusedKey"
] as const

interface AttestationCase {
	readonly stated: ReadonlyArray<AttestedOrganization>
	readonly held: ReadonlyArray<HeldMembership>
	readonly answering: (typeof answerings)[number]
}

const mostly = <A>(usual: A, rare: Arr.NonEmptyReadonlyArray<A> & Readonly<{ 0: A }>): Gen<A> =>
	weighted([
		[12, () => usual],
		[1, element(rare)]
	])

const attestationGen: Gen<AttestationCase> = (source) => {
	const least = source.draw(mostly(2, [0]))
	const stated = source.draw(uniqueKeys(element(statable), { min: least, max: statable.length }))
	const held = source.draw(uniqueKeys(element(joinable), { min: least, max: joinable.length }))
	return {
		stated: Arr.map(stated, (id) => ({
			id,
			role: source.draw(element<AttestedOrganization["role"]>(["held", "member"]))
		})),
		held: Arr.map(held, (organization) => ({
			organization,
			role: source.draw(mostly<HeldMembership["role"]>(source.draw(element(roleKeys)), ["none"])),
			naming: source.draw(
				mostly<HeldMembership["naming"]>(source.draw(element(["asked", "absent", "null"])), [
					"another"
				])
			)
		})),
		answering: source.draw(
			weighted<AttestationCase["answering"]>([
				[4, () => "whole"],
				[2, () => "twice"],
				[2, element(answerings)]
			])
		)
	}
}

const askedUser = "user_2asked"

const membershipItem = (held: HeldMembership): Json => {
	const naming: ReadonlyArray<readonly [string, Json]> =
		held.naming === "absent"
			? []
			: [
					[
						"public_user_data",
						held.naming === "null"
							? jsonNull
							: jsonObject([["user_id", held.naming === "asked" ? askedUser : "user_2other"]])
					]
				]
	return jsonObject([
		["object", "organization_membership"],
		["role", held.role === "none" ? jsonNull : held.role],
		["organization", jsonObject([["id", held.organization]])],
		...naming
	])
}

/** What the drawn Clerk answers a read of the asked user's memberships: its status and body. */
const membershipsAnswer = (value: AttestationCase): readonly [number, Json] => {
	const items = Arr.map(value.held, membershipItem)
	const listing = (data: ReadonlyArray<Json>, total: number): readonly [number, Json] => [
		200,
		jsonObject([
			["data", jsonArray(data)],
			["total_count", jsonNumber(String(total))]
		])
	]
	switch (value.answering) {
		case "whole":
			return listing(items, items.length)
		case "cutShort":
			return listing(items, items.length + 1)
		case "twice":
			return listing([...items, ...items], items.length * 2)
		case "noSuchUser":
			return [
				404,
				jsonObject([["errors", jsonArray([jsonObject([["code", "resource_not_found"]])])]])
			]
		case "elsewhere404":
			return [404, jsonObject([["message", "no route"]])]
		case "refusedKey":
			return [
				401,
				jsonObject([["errors", jsonArray([jsonObject([["code", "clerk_key_invalid"]])])]])
			]
	}
}

type Attestation =
	| {
			readonly kind: "attested"
			readonly memberships: ReadonlyArray<{ readonly organization: string; readonly role: string }>
	  }
	| { readonly kind: "unavailable" }

/**
 * The specification's attestation: none asked of Clerk where no Organization is stated; the verifier unavailable where
 * Clerk's answer is no whole list of this user's memberships, or a stated Organization's membership states no one role;
 * otherwise each stated Organization the user is a member of, in the order stated, with Clerk's role or `org:member`.
 */
const attestationOf = (value: AttestationCase): Attestation => {
	if (value.stated.length === 0 || value.answering === "noSuchUser") {
		return { kind: "attested", memberships: [] }
	}
	if (value.answering !== "whole" && value.answering !== "twice") {
		return { kind: "unavailable" }
	}
	const attests = Arr.filter(value.held, (held) =>
		Arr.some(value.stated, (organization) => organization.id === held.organization)
	)
	if (
		Arr.some(value.held, (held) => held.naming === "another") ||
		(value.answering === "twice" && attests.length > 0) ||
		Arr.some(attests, (held) => held.role === "none")
	) {
		return { kind: "unavailable" }
	}
	return {
		kind: "attested",
		memberships: Arr.flatMap(value.stated, (organization) =>
			Arr.map(
				Arr.filter(attests, (held) => held.organization === organization.id),
				(held) => ({
					organization: organization.id,
					role: organization.role === "member" ? "org:member" : held.role
				})
			)
		)
	}
}

/**
 * A caller's attested memberships over drawn deployments and drawn answers of Clerk: exactly one Backend API request
 * whenever an Organization is stated, however many are, for the memberships of the user asked; each stated Organization
 * attests its own membership alone, an Organization Clerk does not hold none, and one stated `member` never
 * `org:admin`; and the caller is the first stated membership its role admits.
 */
export const oneRequestAttestsEveryStatedOrganization = property.explore(attestationGen, {
	needs: {},
	situations: [],
	check: () => (value) =>
		Effect.gen(function* () {
			const asked: Array<string> = []
			const client = HttpClient.make((request, url) => {
				asked.push(`${request.method} ${userAsked(url)} ${url.searchParams.get("limit")}`)
				const [status, body] = membershipsAnswer(value)
				return Effect.succeed(clerkAnswer(request, status, body))
			})
			const read = yield* attestedMemberships(clerkApi, value.stated, askedUser).pipe(
				Effect.provideService(HttpClient.HttpClient, client),
				Effect.result
			)
			assert.deepEqual(
				asked,
				value.stated.length === 0 ? [] : [`GET ${askedUser} 500`],
				"the Backend API requests"
			)
			const expected = attestationOf(value)
			if (expected.kind === "unavailable") {
				assert.equal(Result.isFailure(read) ? read.failure.kind : "attested", "verifierUnavailable")
				return
			}
			assert.ok(Result.isSuccess(read), "the memberships attested")
			if (Result.isSuccess(read)) {
				assert.deepEqual(read.success, expected.memberships)
				const caller = callerOf(
					staffRoleFixture,
					principalPayload(jsonObject([["sub", askedUser]]), read.success)
				)
				const admitted = Arr.findFirst(
					expected.memberships,
					(membership) => membership.role !== "org:viewer"
				)
				const called: ReadonlyArray<{ readonly organization: string; readonly role: string }> =
					caller.tag === "Encoded"
						? [
								{
									organization: caller.value.claims.StaffMembership__organization,
									role: caller.value.claims.StaffMembership__role
								}
							]
						: []
				assert.deepEqual(called, Arr.fromOption(admitted), "the caller's one membership")
			}
		}),
	show: (value) =>
		`${value.answering} stated=${Arr.join(
			Arr.map(value.stated, (o) => `${o.id}:${o.role}`),
			","
		)} held=${Arr.join(
			Arr.map(value.held, (h) => `${h.organization}:${h.role}:${h.naming}`),
			","
		)}`,
	oracle: {
		kind: "specification",
		name: "Clerk Backend API bapi/2026-11-18.yml UsersGetOrganizationMemberships (limit, data, total_count, OrganizationMembership's required properties); clerk.ts AttestedOrganization"
	},
	kept: [],
	kills: [
		{
			file: "packages/edge/src/oauth/attest.ts",
			original: 'role: organization.role === "held" ? role : memberRole',
			replacement: "role",
			why: "An admin of an Organization that attests members alone is attested org:admin, and may do what the staff's admins do."
		},
		{
			file: "packages/edge/src/oauth/attest.ts",
			original: "(named === undefined || named === user)",
			replacement: "named === user",
			why: "An item that names no user, as Clerk's description allows, is refused: every caller of every deployment is answered 503."
		},
		{
			file: "packages/edge/src/oauth/attest.ts",
			original: "(named === undefined || named === user)",
			replacement: "true",
			why: "Another user's membership in Clerk's answer is attested to the caller."
		},
		{
			file: "packages/edge/src/oauth/attest.ts",
			original: "if (data.items.length < total) {",
			replacement: "if (total < 0) {",
			why: "A list cut short is read as whole: a member of a stated Organization is refused as a member of none."
		},
		{
			file: "packages/edge/src/oauth/attest.ts",
			original: "if (answer.status === 404 && notFound(answer.body)) {",
			replacement: "if (answer.status === 404) {",
			why: "An API URL that is not Clerk's answers every caller as a member of nothing, a refusal of the person where the deployment is wrong."
		},
		{
			file: "packages/edge/src/oauth/attest.ts",
			original: 'query: [["limit", String(membershipsListed)]],',
			replacement: "query: [],",
			why: "Clerk lists ten memberships by default, so a member of an eleventh Organization is refused."
		},
		{
			file: "packages/edge/src/oauth/attest.ts",
			original: "if (others.length > 0 ||",
			replacement: "if (others.length < 0 ||",
			why: "Of two memberships of one Organization the first one listed is taken, whichever role it holds."
		}
	]
})

/** Whether `text` is a `user_` Clerk subject id. */
const isUserSub = (text: string): boolean => Str.startsWith("user_")(text) && text.length > 5

type JsonCheck = Parameters<Parameters<typeof R.json.decode>[1]>[0]

/** Reads `token.sub` and refuses at `["token", "sub"]` unless it is a `user_` id. */
const readUserSub = (c: JsonCheck, p: JsonObject): string => {
	const sub = c.text(c.at(p, ["token", "sub"]), 255, ["token", "sub"])
	if (!isUserSub(sub)) {
		c.handle("", { user_: 0 }, ["token", "sub"])
	}
	return sub
}

/** Token-only student-style role reading `["token", "sub"]` alone. */
const studentRoleFixture: R.Role<
	"l__metis__student",
	"student",
	{ readonly Session__sub: string },
	false
> = {
	login: "l__metis__student",
	name: "student",
	dbRole: "r__metis__student",
	readsAttestation: false,
	claims: (p) => R.json.decode(4096, (c) => ({ Session__sub: readUserSub(c, p) })),
	json: (k) => R.json.canonical([["Session__sub", R.json.of.text(k.Session__sub)]]),
	admission: { tag: "AllOpen", open: [] }
}

/** Token-only claims-sum role (metis's SignInSession shape: Verified | Unverified, both reading `token` alone). */
const signInRoleFixture: R.Role<
	"l__metis__sign_in",
	"signIn",
	| { readonly tag: "Verified"; readonly Session__sub: string; readonly Session__email: string }
	| { readonly tag: "Unverified"; readonly Session__sub: string },
	false
> = {
	login: "l__metis__sign_in",
	name: "signIn",
	dbRole: "r__metis__sign_in",
	readsAttestation: false,
	claims: (p) =>
		R.json.decode(4096, (c) =>
			c.firstArm([
				[
					"Verified",
					(k) => ({
						Session__sub: readUserSub(k, p),
						Session__email: k.text(k.at(p, ["token", "email"]), 255, ["token", "email"])
					})
				],
				[
					"Unverified",
					(k) => ({
						Session__sub: readUserSub(k, p)
					})
				]
			])
		),
	json: (k) =>
		R.json.canonicalArm(k, {
			Verified: (a) => [
				["Session__arm", "Verified"],
				["Session__email", R.json.of.text(a.Session__email)],
				["Session__sub", R.json.of.text(a.Session__sub)]
			],
			Unverified: (a) => [
				["Session__arm", "Unverified"],
				["Session__sub", R.json.of.text(a.Session__sub)]
			]
		}),
	admission: { tag: "AllOpen", open: [] }
}

/** Attested staff role enforcing `user_` on `token.sub` beside `attested.organization` and `attested.role`. */
const strictStaffRoleFixture: R.Role<"l__metis__staff", "builder", AttestedStaffClaims, true> = {
	...staffRoleFixture,
	claims: (p) =>
		R.json.decode(4096, (c) => ({
			Session__sub: readUserSub(c, p),
			StaffMembership__organization: c.text(c.at(p, ["attested", "organization"]), 255, [
				"attested",
				"organization"
			]),
			StaffMembership__role: c.handle(
				c.at(p, ["attested", "role"]),
				{ "org:member": 0, "org:admin": 1 },
				["attested", "role"]
			)
		}))
}

/** Mixed claims-sum role: an earlier attested `Staff` arm followed by a token-only `Guest` arm. */
const staffOrGuestRoleFixture: R.Role<
	"l__metis__mixed",
	"mixed",
	| {
			readonly tag: "Staff"
			readonly Session__sub: string
			readonly StaffMembership__role: "org:member" | "org:admin"
	  }
	| { readonly tag: "Guest"; readonly Session__sub: string },
	true
> = {
	login: "l__metis__mixed",
	name: "mixed",
	dbRole: "r__metis__mixed",
	readsAttestation: true,
	claims: (p) =>
		R.json.decode(4096, (c) =>
			c.firstArm([
				[
					"Staff",
					(k) => ({
						Session__sub: readUserSub(k, p),
						StaffMembership__role: k.handle(
							k.at(p, ["attested", "role"]),
							{ "org:member": 0, "org:admin": 1 },
							["attested", "role"]
						)
					})
				],
				[
					"Guest",
					(k) => ({
						Session__sub: readUserSub(k, p)
					})
				]
			])
		),
	json: (k) =>
		R.json.canonicalArm(k, {
			Staff: (a) => [
				["Session__arm", "Staff"],
				["Session__sub", R.json.of.text(a.Session__sub)],
				[
					"StaffMembership__role",
					R.json.code(a.StaffMembership__role, { "org:member": 0, "org:admin": 1 })
				]
			],
			Guest: (a) => [
				["Session__arm", "Guest"],
				["Session__sub", R.json.of.text(a.Session__sub)]
			]
		}),
	admission: { tag: "AllOpen", open: [] }
}

const forgedAttestedClaims: ReadonlyArray<readonly [string, Json]> = [
	[
		"attested",
		jsonObject([
			["organization", staffOrganization],
			["role", "org:admin"]
		])
	]
]

const attestationSurfaces = ["callerPrincipal", "httpEndpoint"] as const
const attestationRoles = ["student", "signIn", "staff", "staffOrGuest"] as const
const attestationSubjects = ["user_2abc", "user_2visitor", "user_2leak", "org_2abc"] as const
const attestationExtras = ["none", "forgedAttested"] as const
const attestationBackends = ["healthy", "failing503"] as const
const attestationConfigurations = [
	"staff",
	"sessionOnly"
] as const satisfies ReadonlyArray<ClerkConfiguration>

interface SessionAttestationInput {
	readonly configuration: ClerkConfiguration
	readonly surface: (typeof attestationSurfaces)[number]
	readonly role: (typeof attestationRoles)[number]
	readonly sub: (typeof attestationSubjects)[number]
	readonly extra: (typeof attestationExtras)[number]
	readonly backend: (typeof attestationBackends)[number]
}

const attestationTokensOnce: Promise<ReadonlyMap<string, string>> = Effect.forEach(
	Arr.flatMap(attestationSubjects, (sub) =>
		Arr.map(attestationExtras, (extra) => [sub, extra] as const)
	),
	([sub, extra]) =>
		Effect.map(
			signedSessionToken(sub, extra === "forgedAttested" ? forgedAttestedClaims : []),
			(token): readonly [string, string] => [`${sub}:${extra}`, token]
		)
).pipe(
	Effect.map((entries): ReadonlyMap<string, string> => new Map(entries)),
	Effect.runPromise
)

const cachedSessionToken = (
	sub: SessionAttestationInput["sub"],
	extra: SessionAttestationInput["extra"]
): Effect.Effect<string> =>
	Effect.flatMap(
		Effect.promise(() => attestationTokensOnce),
		(tokens) => {
			const found = tokens.get(`${sub}:${extra}`)
			return found === undefined
				? Effect.die(`missing test token for ${sub}:${extra}`)
				: Effect.succeed(found)
		}
	)

const countingClient = (
	mode: SessionAttestationInput["backend"],
	counter: { calls: number }
): HttpClient.HttpClient =>
	HttpClient.make((request, url) => {
		counter.calls += 1
		if (mode === "failing503") {
			return Effect.succeed(
				HttpClientResponse.fromWeb(
					request,
					new Response('{"errors":[]}', {
						status: 503,
						headers: { "content-type": "application/json" }
					})
				)
			)
		}
		return clerkBackend.execute(request).pipe(Effect.annotateLogs({ url: url.pathname }))
	})

type AttestationExpectation = {
	readonly calls: number
	readonly outcome:
		| { readonly kind: "ok"; readonly claimsContains: string }
		| { readonly kind: "refused"; readonly refusal: RefusalKind; readonly status: number }
		| { readonly kind: "defect" }
}

/**
 * Specification oracle for session token verification over a Clerk configuration reaching no Backend API (`backend:
 * None`): no role makes a Clerk call, whatever Clerk's availability; roles reading `token` alone (and failing
 * `token.sub` short-circuits) decode identically with zero Clerk calls; any role that actually reads `attested`
 * (including mixed claims sums with an earlier attested arm) fails closed with a configuration defect rather than
 * silently returning 403 or downgrading to a fallback arm; forged `attested` claims inside the JWT have zero effect.
 */
const expectedSessionOnly = (input: SessionAttestationInput): AttestationExpectation => {
	if (!isUserSub(input.sub)) {
		return { calls: 0, outcome: { kind: "refused", refusal: "forbidden", status: 403 } }
	}
	switch (input.role) {
		case "student":
			return {
				calls: 0,
				outcome: { kind: "ok", claimsContains: `"Session__sub":"${input.sub}"` }
			}
		case "signIn":
			return {
				calls: 0,
				outcome: { kind: "ok", claimsContains: '"Session__arm":"Unverified"' }
			}
		case "staff":
		case "staffOrGuest":
			return { calls: 0, outcome: { kind: "defect" } }
	}
}

/**
 * Specification oracle for session token verification over a Clerk configuration with `organizations:
 * [staffOrganization]`: forged `attested` claims inside the JWT have zero effect; roles reading `token` alone (and
 * failing `token.sub` short-circuits) make 0 Clerk calls even during a 503 outage; roles reading `attested` (including
 * mixed claims sums with an earlier attested arm) make 1 Clerk call and fail closed 503 on outage or leaked
 * memberships. Over a configuration reaching no Backend API, expectedSessionOnly.
 */
const expectedAttestation = (input: SessionAttestationInput): AttestationExpectation => {
	if (input.configuration === "sessionOnly") {
		return expectedSessionOnly(input)
	}
	if (!isUserSub(input.sub)) {
		return { calls: 0, outcome: { kind: "refused", refusal: "forbidden", status: 403 } }
	}
	switch (input.role) {
		case "student":
			return {
				calls: 0,
				outcome: { kind: "ok", claimsContains: `"Session__sub":"${input.sub}"` }
			}
		case "signIn":
			return {
				calls: 0,
				outcome: { kind: "ok", claimsContains: '"Session__arm":"Unverified"' }
			}
		case "staff":
			if (input.backend === "failing503" || input.sub === "user_2leak") {
				return {
					calls: 1,
					outcome: { kind: "refused", refusal: "verifierUnavailable", status: 503 }
				}
			}
			return input.sub === "user_2abc"
				? { calls: 1, outcome: { kind: "ok", claimsContains: '"StaffMembership__role":1' } }
				: { calls: 1, outcome: { kind: "refused", refusal: "forbidden", status: 403 } }
		case "staffOrGuest":
			if (input.backend === "failing503" || input.sub === "user_2leak") {
				return {
					calls: 1,
					outcome: { kind: "refused", refusal: "verifierUnavailable", status: 503 }
				}
			}
			return input.sub === "user_2abc"
				? { calls: 1, outcome: { kind: "ok", claimsContains: '"Session__arm":"Staff"' } }
				: { calls: 1, outcome: { kind: "ok", claimsContains: '"Session__arm":"Guest"' } }
	}
}

const runCallerPrincipal = (
	configuration: ClerkConfiguration,
	role: SessionAttestationInput["role"],
	token: string,
	client: HttpClient.HttpClient
): Effect.Effect<
	| { readonly kind: "ok"; readonly claims: string }
	| { readonly kind: "refused"; readonly refusal: RefusalKind }
	| { readonly kind: "defect" }
> => {
	const mapStaff = <L extends string, Name extends string, C, Attested extends boolean>(
		r: R.Role<L, Name, C, Attested>
	) =>
		Effect.map(callerPrincipalWithStaffClient(r, token, client), (res) =>
			Result.isSuccess(res)
				? { kind: "ok" as const, claims: res.success.principal.claims }
				: { kind: "refused" as const, refusal: res.failure.kind }
		)
	const mapSessionOnly = <L extends string, Name extends string, C>(r: R.Role<L, Name, C, false>) =>
		Effect.map(callerPrincipalWithSessionOnlyClient(r, token, client), (res) =>
			Result.isSuccess(res)
				? { kind: "ok" as const, claims: res.success.principal.claims }
				: { kind: "refused" as const, refusal: res.failure.kind }
		)
	if (configuration === "sessionOnly") {
		switch (role) {
			case "student":
				return mapSessionOnly(studentRoleFixture)
			case "signIn":
				return mapSessionOnly(signInRoleFixture)
			case "staff":
				return sessionDecodeExitWithClient(strictStaffRoleFixture, token, client)
			case "staffOrGuest":
				return sessionDecodeExitWithClient(staffOrGuestRoleFixture, token, client)
		}
	}
	switch (role) {
		case "student":
			return mapStaff(studentRoleFixture)
		case "signIn":
			return mapStaff(signInRoleFixture)
		case "staff":
			return mapStaff(strictStaffRoleFixture)
		case "staffOrGuest":
			return mapStaff(staffOrGuestRoleFixture)
	}
}

const runHttpEndpoint = (
	configuration: ClerkConfiguration,
	role: SessionAttestationInput["role"],
	token: string,
	client: HttpClient.HttpClient
): Effect.Effect<
	| { readonly kind: "http"; readonly status: number; readonly text: string }
	| { readonly kind: "defect" }
> => {
	if (configuration === "sessionOnly" && (role === "staff" || role === "staffOrGuest")) {
		const exitEffect =
			role === "staff"
				? sessionDecodeExitWithClient(strictStaffRoleFixture, token, client)
				: sessionDecodeExitWithClient(staffOrGuestRoleFixture, token, client)
		return Effect.map(exitEffect, (res) =>
			res.kind === "defect"
				? { kind: "defect" as const }
				: res.kind === "refused"
					? {
							kind: "http" as const,
							status: 403,
							text: `{"_tag":"RequestRefused","kind":"${res.refusal}"}`
						}
					: { kind: "http" as const, status: 200, text: `{"claims":${writeJson(res.claims)}}` }
		)
	}
	const run = <L extends string, Name extends string, C, Attested extends boolean>(
		r: R.Role<L, Name, C, Attested>
	) =>
		Effect.map(httpEndpointWithClient(configuration, r, token, client), (ans) => ({
			kind: "http" as const,
			...ans
		}))
	switch (role) {
		case "student":
			return run(studentRoleFixture)
		case "signIn":
			return run(signInRoleFixture)
		case "staff":
			return run(strictStaffRoleFixture)
		case "staffOrGuest":
			return run(staffOrGuestRoleFixture)
	}
}

/**
 * Session token verification skips Clerk's Backend API (`attestedMemberships`) when a role reads `token` alone
 * (including token-only claims sums), while every role that reads `attested` (including mixed claims sums with an
 * attested arm before a token-only arm) calls Clerk, fails closed 503 when Clerk is unavailable or leaks another
 * user's membership, and refuses forged `attested` claims inside the JWT. A deployment whose Clerk configuration
 * reaches no Backend API (`backend: None`) calls Clerk for no role, admits token-only roles networklessly, and fails
 * closed with a configuration defect if an attested role reaches session decoding past mount-time checks.
 */
export const tokenOnlySessionsSkipClerkAttestationWhileAttestedRolesRequireIt = property.exhaust(
	finite((source): SessionAttestationInput => ({
		configuration: source.draw(element(attestationConfigurations)),
		surface: source.draw(element(attestationSurfaces)),
		role: source.draw(element(attestationRoles)),
		sub: source.draw(element(attestationSubjects)),
		extra: source.draw(element(attestationExtras)),
		backend: source.draw(element(attestationBackends))
	})),
	{
		needs: {},
		situations: [],
		check: () => (value) =>
			Effect.gen(function* () {
				const expected = expectedAttestation(value)
				const label = `${value.configuration}/${value.surface}/${value.role}/${value.sub}/${value.extra}/${value.backend}`
				const token = yield* cachedSessionToken(value.sub, value.extra)
				const counter = { calls: 0 }
				const client = countingClient(value.backend, counter)
				if (value.surface === "callerPrincipal") {
					const read = yield* runCallerPrincipal(value.configuration, value.role, token, client)
					assert.equal(counter.calls, expected.calls, `${label}: Clerk Backend API calls`)
					if (expected.outcome.kind === "defect") {
						assert.equal(read.kind, "defect", `${label}: expected configuration defect`)
					} else if (expected.outcome.kind === "ok") {
						assert.equal(read.kind, "ok", `${label}: expected success`)
						if (read.kind === "ok") {
							assert.ok(
								Str.includes(expected.outcome.claimsContains)(read.claims),
								`${label}: claims ${read.claims}`
							)
						}
					} else {
						assert.equal(read.kind, "refused", `${label}: expected refusal`)
						if (read.kind === "refused") {
							assert.equal(read.refusal, expected.outcome.refusal, `${label}: refusal kind`)
						}
					}
					return
				}
				const answer = yield* runHttpEndpoint(value.configuration, value.role, token, client)
				assert.equal(counter.calls, expected.calls, `${label}: Clerk Backend API calls`)
				if (expected.outcome.kind === "defect") {
					assert.equal(answer.kind, "defect", `${label}: expected configuration defect`)
					return
				}
				assert.equal(answer.kind, "http", `${label}: expected http answer`)
				if (answer.kind !== "http") {
					return
				}
				if (expected.outcome.kind === "ok") {
					assert.equal(answer.status, 200, `${label}: status`)
					const parsed = readJson(answer.text)
					const claims = parsed.tag === "Read" ? member(parsed.value, "claims") : undefined
					assert.ok(
						typeof claims === "string" && Str.includes(expected.outcome.claimsContains)(claims),
						`${label}: claims ${answer.text}`
					)
				} else {
					assert.equal(answer.status, expected.outcome.status, `${label}: status`)
					assert.ok(refusal(expected.outcome.refusal)(answer.text), `${label}: ${answer.text}`)
				}
			}),
		show: (value) =>
			`${value.configuration}/${value.surface}/${value.role}/${value.sub}/${value.extra}/${value.backend}`,
		oracle: {
			kind: "specification",
			name: "sessions.ts sessionDecode and authorize.ts tryTokenOnly: zero-network token-only verification vs Clerk-attested roles; clerk.ts ClerkBackendConfig: no Backend API, zero calls for token-only roles and configuration defect on attested roles"
		},
		box: "every combination of configuration (attesting an Organization, reaching no Backend API), surface, role (token-only, claims sum, attested, mixed), subject, forged JWT claims, and Clerk availability",
		kept: [],
		kills: [
			{
				file: "packages/edge/src/sessions.ts",
				original: 'if (tried.kind === "done") {',
				replacement: 'if (tried.kind === "done" && subject.length < 0) {',
				why: "A token-only role calls Clerk's Backend API (attestedMemberships) on every session verification, breaking zero-network verification and failing 503 when Clerk is unavailable."
			},
			{
				file: "packages/edge/src/sessions.ts",
				original:
					'if (sources.backend.tag === "None") {\n\t\t\treturn yield* Effect.die(\n\t\t\t\tnew Error(\n\t\t\t\t\t"grizzle-edge: the Clerk configuration states no Backend API (backend None), and this role reads attested memberships: state backend Api"\n\t\t\t\t)\n\t\t\t)\n\t\t}',
				replacement:
					'if (sources.backend.tag === "None") {\n\t\t\treturn decode(principalPayload(payload, []))\n\t\t}',
				why: "A deployment that reaches no Backend API silently decodes attested roles against an empty attestation instead of failing closed, turning attested roles into runtime 403s and silently downgrading mixed claims sums to a fallback arm."
			},
			{
				file: "packages/edge/src/authorize.ts",
				original: "if (state.readAttested) {",
				replacement: "if (false) {",
				why: "A role reading attested claims (or a claims sum with an attested arm before a token-only arm) skips Clerk attestation and refuses or falls back to the wrong arm."
			},
			{
				file: "packages/edge/src/authorize.ts",
				original: "if (tokenOnlyPayloads.has(payload)) {",
				replacement: "if (false) {",
				why: "attestedViewsOf reads payload.members.get('attested') during token-only decoding, falsely triggering Clerk Backend API attestation for every token-only role."
			}
		]
	}
)

interface ExpirationCase {
	readonly nowSeconds: number
	readonly nowSubMillis: number
	readonly deltaSeconds: number
}

const fiveYearsSeconds = 5 * 365 * 86_400

const expirationBands = ["boundary", "minutes", "days", "years"] as const

const expirationClient = (
	expirationSeconds: number,
	issuedSeconds: number
): HttpClient.HttpClient =>
	HttpClient.make((request) =>
		Effect.succeed(
			HttpClientResponse.fromWeb(
				request,
				new Response(
					writeJson(
						jsonObject([
							["object", "clerk_idp_oauth_access_token"],
							["id", "oat_0ef5a7a33d87ed87ee7954c845d80450"],
							["client_id", "client_2xhFjEI5X2qWRvtV13BzSj8H6Dk"],
							["subject", "user_2xhFjEI5X2qWRvtV13BzSj8H6Dk"],
							["scopes", jsonArray(["profile"])],
							["aud", jsonArray([qtiResource])],
							["revoked", false],
							["revocation_reason", jsonNull],
							["expired", false],
							["expiration", jsonNumber(String(expirationSeconds))],
							["created_at", jsonNumber(String(issuedSeconds))],
							["updated_at", jsonNumber(String(issuedSeconds))]
						])
					),
					{ status: 200, headers: { "content-type": "application/json" } }
				)
			)
		)
	)

const expirationGen: Gen<ExpirationCase> = (source) => {
	const nowSeconds = source.draw(int(1_577_836_800, 2_208_988_800))
	const band = source.draw(element(expirationBands))
	const nowSubMillis =
		band === "boundary" ? source.draw(element([0, 1, 500, 999] as const)) : source.draw(int(0, 999))
	const deltaSeconds =
		band === "boundary"
			? source.draw(element([-1, 0, 1] as const))
			: band === "minutes"
				? source.draw(int(-3600, 3600))
				: band === "days"
					? source.draw(int(-30 * 86_400, 30 * 86_400))
					: source.draw(int(-fiveYearsSeconds, fiveYearsSeconds))
	return { nowSeconds, nowSubMillis, deltaSeconds }
}

/**
 * Clerk's `POST /v1/oauth_applications/access_tokens/verify` encodes `expiration` in Unix seconds (OpenAPI
 * `bapi/2025-11-10.yml` `verifyOAuthAccessToken`): across `now ± 5 years` and sub-second clock offsets, `verifyGrant`
 * accepts iff `expiration * 1000 > nowMillis` and emits `exp` equal to `expiration` in Unix seconds, catching any
 * seconds/milliseconds unit slip in either direction.
 */
export const aGrantsExpirationIsHeldToUnixSecondsAcrossYears = property.explore(expirationGen, {
	needs: {},
	situations: [],
	check: () => (value) =>
		Effect.gen(function* () {
			const nowMillis = value.nowSeconds * 1000 + value.nowSubMillis
			const expirationSeconds = value.nowSeconds + value.deltaSeconds
			const resource = yield* Effect.fromResult(protectedResource(qtiDeclared, issuer)).pipe(
				Effect.orDie
			)
			const result = yield* Effect.gen(function* () {
				yield* TestClock.setTime(nowMillis)
				return yield* verifyGrant(clerkApi, resource, "oat_live_unit")
			}).pipe(
				Effect.provideServiceEffect(Clock.Clock, TestClock.make()),
				Effect.provideService(
					HttpClient.HttpClient,
					expirationClient(expirationSeconds, value.nowSeconds - 60)
				),
				Effect.result
			)
			const expiredByClock = expirationSeconds * 1000 <= nowMillis
			if (expiredByClock) {
				assert.ok(Result.isFailure(result), `expected expired at delta=${value.deltaSeconds}`)
				if (Result.isFailure(result)) {
					assert.equal(result.failure.kind, "tokenExpired")
				}
			} else {
				assert.ok(Result.isSuccess(result), `expected valid at delta=${value.deltaSeconds}`)
				if (Result.isSuccess(result)) {
					assert.equal(DateTime.toEpochSeconds(result.success.expiresAt), expirationSeconds)
					const claims = grantClaims(result.success, resource)
					const exp = claims.members.get("exp")
					assert.equal(exp === undefined ? undefined : safeInteger(exp), expirationSeconds)
				}
			}
		}),
	show: (value) =>
		`now=${value.nowSeconds}.${Str.padStart(3, "0")(String(value.nowSubMillis))} delta=${value.deltaSeconds}s`,
	oracle: {
		kind: "specification",
		name: "Clerk OpenAPI bapi/2025-11-10.yml verifyOAuthAccessToken (expiration in Unix seconds); RFC 9068 §2.2 / RFC 7519 §2 exp NumericDate"
	},
	kept: [],
	kills: [
		{
			file: "packages/edge/src/oauth/grant.ts",
			original: "const instant = DateTime.fromEpochSeconds(seconds)",
			replacement: "const instant = DateTime.makeUnsafe(seconds)",
			why: "Reading Clerk's Unix-seconds expiration as milliseconds turns every live future token into Jan 1970 and refuses it as tokenExpired."
		},
		{
			file: "packages/edge/src/oauth/grant.ts",
			original: "const instant = DateTime.fromEpochSeconds(seconds)",
			replacement: "const instant = DateTime.fromEpochSeconds(seconds * 1000)",
			why: "Scaling Unix-seconds expiration by 1000 pushes expired tokens millennia into the future and admits them."
		},
		{
			file: "packages/edge/src/oauth/grant.ts",
			original: "if (isExpired || DateTime.isLessThanOrEqualTo(expiresAt, now)) {",
			replacement: "if (isExpired || DateTime.isLessThan(expiresAt, now)) {",
			why: "A grant expiring at the exact current instant (delta=0, subMillis=0) is admitted instead of refused as expired."
		},
		{
			file: "packages/edge/src/oauth/grant.ts",
			original: '["exp", jsonNumber(String(DateTime.toEpochSeconds(grant.expiresAt)))],',
			replacement: '["exp", jsonNumber(String(DateTime.toEpochMillis(grant.expiresAt)))],',
			why: "Emitting RFC 9068 exp in milliseconds instead of NumericDate Unix seconds corrupts downstream claims."
		}
	]
})
