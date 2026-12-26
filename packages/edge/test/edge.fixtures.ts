/** What edge.test.ts reads: Clerk test tokens, a model of the runtime, a mounted Worker, and the requests it is sent. */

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
import {
	Array as Arr,
	Context,
	DateTime,
	Duration,
	Effect,
	Layer,
	Option,
	Order,
	Redacted,
	Result,
	String as Str
} from "effect"
import type { Signature } from "effect/crypto"
import { FetchHttpClient, HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http"
import { Jwk, Jws } from "effect/jose"
import { documentOf, documentOfBytes } from "#edge-test/document.fixtures.ts"
import {
	author,
	reviewer,
	encodedEmpty,
	endpointsOver,
	insertedJson,
	insertItem,
	itemKeyJson,
	type Item,
	itemOf,
	listItems,
	listJson,
	type Runs
} from "#edge-test/qti.endpoints.ts"
import { authorize, callerOf, type Caller, type Query } from "#edge/authorize.ts"
import { type ClerkApi, type ClerkConfig, clerkCrypto } from "#edge/clerk.ts"
import type { RequestRefused } from "#edge/errors.ts"
import type { Endpoints } from "#edge/generated.ts"
import { type DirectRoute, handlerOf, providing, webResponse } from "#edge/host.ts"
import { kept } from "#edge/kept.ts"
import {
	type Admits,
	backendFault,
	callerPrincipal,
	type McpDoor,
	mount,
	type Mounted
} from "#edge/mount.ts"
import { listen } from "#edge/node.ts"
import type { McpResources, ResourceDeclaration } from "#edge/oauth/resource.ts"
import { serveOracle } from "#edge/oracle.ts"
import type { Hyperdrive } from "#edge/runtime.ts"
import { type ClerkSources, clerkSessions, sessionDecode } from "#edge/sessions.ts"

/** The application's origin, its one authorized party, and its Clerk instance's Frontend API URL. */
const appOrigin = "https://app.example"
const issuer = "https://clerk.app.example"

/**
 * A NumericDate far in the future (2^40 seconds, the year 36812), so a test token's window holds whatever the clock
 * reads, and no verdict rests on the wall clock: an expired token's window ends at 1, a not yet valid one's opens here.
 */
const farFuture = 2 ** 40

/**
 * Where the fixture's MCP endpoint is reached: its declared protected resource, `/mcp/qti` of the public origin, its
 * authorization server the Clerk instance, every grant holding `profile`.
 */
export const mcpOrigin = "https://edge.example"
export const qtiResource = `${mcpOrigin}/mcp/qti`
export const qtiDeclared: ResourceDeclaration = { uri: qtiResource, scopes: ["profile"] }
export const resources: McpResources = {
	authorizationServer: issuer,
	endpoints: { qti: qtiDeclared }
}

/** The Organization every caller's attestation reads, and the Clerk instance's Backend API. */
export const staffOrganization = "org_staff"
const clerkApi = { apiUrl: "https://api.clerk.example", secretKey: "sk_test_fixture" } as const

/** What Clerk's Backend API holds of one opaque OAuth access token, as its verify answers it. */
interface HeldGrant {
	readonly subject: string
	readonly aud: ReadonlyArray<string>
	readonly scopes: ReadonlyArray<string>
	readonly revoked: boolean
	readonly expired: boolean
	readonly expiration:
		| { readonly kind: "at"; readonly instant: DateTime.Utc }
		| { readonly kind: "never" }
	readonly act: boolean
}

const staffGrant: HeldGrant = {
	subject: "user_2abc",
	aud: [qtiResource],
	scopes: ["profile", "email", "offline_access"],
	revoked: false,
	expired: false,
	expiration: { kind: "at", instant: DateTime.fromEpochSeconds(farFuture) },
	act: false
}

/**
 * A held grant as `POST /v1/oauth_applications/access_tokens/verify` answers it (`clerk_idp_oauth_access_token`,
 * `clerk/openapi-specs` `bapi/2025-11-10.yml` `verifyOAuthAccessToken`): `expiration`, `created_at` and `updated_at`
 * in whole Unix seconds.
 */
const grantJson = (token: string, g: HeldGrant): Json =>
	jsonObject([
		["object", "clerk_idp_oauth_access_token"],
		["id", `${token}_id`],
		["client_id", "client_fixture"],
		["subject", g.subject],
		["scopes", jsonArray(g.scopes)],
		...(g.aud.length === 0 ? [] : [["aud", jsonArray(g.aud)] as const]),
		["revoked", g.revoked],
		["revocation_reason", jsonNull],
		["expired", g.expired],
		[
			"expiration",
			g.expiration.kind === "at"
				? jsonNumber(String(DateTime.toEpochSeconds(g.expiration.instant)))
				: jsonNull
		],
		...(g.act ? [["act", jsonObject([["sub", "client_other"]])] as const] : []),
		["created_at", jsonNumber("1716883200")],
		["updated_at", jsonNumber("1716883200")]
	])

/**
 * The grants the fixture's Clerk holds, by token: each answer of its verify, a status and a body. A token it holds
 * none by is answered 404, as Clerk answers one (another instance's token among them).
 */
export const grants = {
	staff: "oat_staff",
	org: "oat_org",
	elsewhere: "oat_elsewhere",
	unbound: "oat_unbound",
	expired: "oat_expired",
	lapsed: "oat_lapsed",
	inactive: "oat_inactive",
	revoked: "oat_revoked",
	unscoped: "oat_unscoped",
	delegated: "oat_delegated",
	endless: "oat_endless",
	outage: "oat_outage",
	unknown: "oat_another_instance",
	visitor: "oat_visitor",
	leak: "oat_leak",
	activeText: "oat_active_text",
	expirationText: "oat_expiration_text",
	spacedScope: "oat_spaced_scope"
} as const

const heldGrants: ReadonlyMap<string, readonly [number, Json]> = new Map<
	string,
	readonly [number, Json]
>([
	...Arr.map(
		[
			[grants.staff, staffGrant],
			[grants.org, { ...staffGrant, subject: "org_2abc" }],
			[grants.elsewhere, { ...staffGrant, aud: ["https://other.example/mcp/qti"] }],
			[grants.unbound, { ...staffGrant, aud: [] }],
			[grants.expired, { ...staffGrant, expired: true }],
			[
				grants.lapsed,
				{ ...staffGrant, expiration: { kind: "at", instant: DateTime.fromEpochSeconds(1) } }
			],
			[grants.revoked, { ...staffGrant, revoked: true }],
			[grants.unscoped, { ...staffGrant, scopes: ["email"] }],
			[grants.delegated, { ...staffGrant, act: true }],
			[grants.endless, { ...staffGrant, expiration: { kind: "never" } }],
			[grants.visitor, { ...staffGrant, subject: "user_2visitor" }],
			[grants.leak, { ...staffGrant, subject: "user_2leak" }],
			[grants.spacedScope, { ...staffGrant, scopes: ["profile", "x admin"] }]
		] satisfies ReadonlyArray<readonly [string, HeldGrant]>,
		([token, g]): readonly [string, readonly [number, Json]] => [token, [200, grantJson(token, g)]]
	),
	[grants.inactive, [200, jsonObject([["active", false]])]],
	[
		grants.activeText,
		[200, jsonObject([...asMembers(grantJson(grants.activeText, staffGrant)), ["active", "false"]])]
	],
	[
		grants.expirationText,
		[
			200,
			jsonObject([
				...Arr.filter(
					asMembers(grantJson(grants.expirationText, staffGrant)),
					([k]) => k !== "expiration"
				),
				["expiration", "2099-01-01T00:00:00Z"]
			])
		]
	],
	[grants.outage, [503, jsonObject([["errors", jsonArray([])]])]]
])

/** An object's members, in order. */
function asMembers(json: Json): ReadonlyArray<readonly [string, Json]> {
	return isObject(json) ? Arr.fromIterable(json.members) : []
}

/**
 * The staff Organization's members, by user, each with Clerk's role key. Asked for user_2leak, the model answers
 * user_2abc's membership: a Clerk reading its filter otherwise, whose answer the edge must not attest to the asker.
 */
const staffMembers: ReadonlyMap<string, string> = new Map([["user_2abc", "org:admin"]])

/** A JSON answer of `status`. */
const clerkAnswer = (request: HttpClientRequest.HttpClientRequest, status: number, body: Json) =>
	HttpClientResponse.fromWeb(
		request,
		new Response(writeJson(body), { status, headers: { "content-type": "application/json" } })
	)

/**
 * A model of the instance's Backend API, as Clerk answers the edge's two reads: a request not bearing the secret key is
 * refused 401; `POST /v1/oauth_applications/access_tokens/verify` answers the held grant of its body's
 * `access_token`, 404 for none; `GET /v1/organizations/org_staff/memberships?user_id=` answers the user's one
 * membership, or none.
 */
export const clerkBackend: HttpClient.HttpClient = HttpClient.make((request, url) =>
	Effect.gen(function* () {
		if (request.headers["authorization"] !== `Bearer ${clerkApi.secretKey}`) {
			return clerkAnswer(request, 401, jsonObject([["errors", jsonArray([])]]))
		}
		if (
			url.pathname === "/v1/oauth_applications/access_tokens/verify" &&
			request.method === "POST"
		) {
			const web = yield* request.pipe(HttpClientRequest.toWeb, Effect.orDie)
			const text = yield* Effect.promise(() => web.text())
			const read = readJson(text)
			const token =
				read.tag === "Read" && isObject(read.value)
					? read.value.members.get("access_token")
					: undefined
			const held = typeof token === "string" ? heldGrants.get(token) : undefined
			return held === undefined
				? clerkAnswer(request, 404, jsonObject([["errors", jsonArray([])]]))
				: clerkAnswer(request, held[0], held[1])
		}
		if (
			url.pathname === `/v1/organizations/${staffOrganization}/memberships` &&
			request.method === "GET"
		) {
			const asked = url.searchParams.get("user_id") ?? ""
			const user = asked === "user_2leak" ? "user_2abc" : asked
			const role = staffMembers.get(user)
			return clerkAnswer(
				request,
				200,
				jsonObject([
					[
						"data",
						jsonArray(
							role === undefined
								? []
								: [
										jsonObject([
											["object", "organization_membership"],
											["role", role],
											["organization", jsonObject([["id", staffOrganization]])],
											["public_user_data", jsonObject([["user_id", user]])]
										])
									]
						)
					],
					["total_count", jsonNumber(role === undefined ? "0" : "1")]
				])
			)
		}
		return clerkAnswer(request, 404, jsonObject([["errors", jsonArray([])]]))
	})
)

/** A Clerk instance's signing key: its private key, and its public key as the Dashboard's PEM. */
interface InstanceKey {
	readonly privateKey: Jwk.PrivateKey
	readonly pem: string
}

const instanceKey = (modulusLength: number): Effect.Effect<InstanceKey> =>
	Effect.gen(function* () {
		const pair = yield* Jwk.generateKeyPair({
			algorithm: "RS256",
			kid: `ins_${modulusLength}`,
			modulusLength
		})
		const publicKey = yield* Jwk.importPublic(pair.publicKey, "RS256")
		const privateKey = yield* Jwk.importPrivate(pair.privateKey, "RS256")
		const pem = yield* Jwk.exportSpki(publicKey, { format: "pem" })
		return { privateKey, pem }
	}).pipe(Effect.provide(clerkCrypto), Effect.orDie)

/**
 * The test instance's keys: a 3,072-bit key, as Clerk's newer instances sign with, the 2,048-bit key it rotated from,
 * and a key of no instance of the application's.
 */
interface Keys {
	readonly current: InstanceKey
	readonly previous: InstanceKey
	readonly stranger: InstanceKey
}

/** The keys, made once per test module. */
const keysOnce: Promise<Keys> = Effect.runPromise(
	Effect.all({
		current: instanceKey(3072),
		previous: instanceKey(2048),
		stranger: instanceKey(2048)
	})
)

const keys: Effect.Effect<Keys> = Effect.promise(() => keysOnce)

/** A Clerk session token's claims (Clerk's session token, version 2), as a case states them. */
interface SessionClaims {
	readonly iss: string
	readonly sub: string
	readonly azp: string
	readonly sts: string
	readonly iat: number
	readonly nbf: number
	readonly exp: number
	readonly act: boolean
}

const activeSession: SessionClaims = {
	iss: issuer,
	sub: "user_2abc",
	azp: appOrigin,
	sts: "active",
	iat: 0,
	nbf: 0,
	exp: farFuture,
	act: false
}

/** A session token's payload as Clerk states `session`. */
const sessionJson = (session: SessionClaims): JsonObject =>
	jsonObject([
		...(session.act ? ([["act", jsonObject([["sub", "user_admin"]])]] as const) : []),
		["azp", session.azp],
		["exp", jsonNumber(String(session.exp))],
		["iat", jsonNumber(String(session.iat))],
		["iss", session.iss],
		["nbf", jsonNumber(String(session.nbf))],
		["sid", "sess_2abc"],
		["sts", session.sts],
		["sub", session.sub],
		["v", jsonNumber("2")]
	])

const sessionPayload = (session: SessionClaims): string => writeJson(sessionJson(session))

/** A token over `payload`, its JSON text as written, signed by `key`. */
const signedText = (payload: string, key: InstanceKey): Effect.Effect<string> =>
	Jws.sign(new TextEncoder().encode(payload), key.privateKey, { typ: "JWT" }).pipe(
		Effect.map(Redacted.value),
		Effect.provide(clerkCrypto),
		Effect.orDie
	)

/** A session token for `session`, signed by `key`. */
const sessionToken = (session: SessionClaims, key: InstanceKey): Effect.Effect<string> =>
	signedText(sessionPayload(session), key)

/** The model's database: the items by id, and whether the database is reachable. */
interface Store {
	readonly items: Map<string, Item>
	readonly reachable: boolean
}

class ModelDb extends Context.Service<ModelDb, Store>()(
	"@bjornpagen/grizzle-edge/test/edge.fixtures/ModelDb"
) {}

const byId = Order.mapInput(Order.String, (item: Item) => item.id)

/** The model's runs: Item.list answers the items in key order, Item.insert inserts one or is refused for Item's key, every call Unavailable while the store is unreachable. */
const modelRuns: Runs<ModelDb> = {
	list: () =>
		Effect.gen(function* () {
			const db = yield* reachable
			return Arr.sort(db.items.values(), byId)
		}),
	insert: (item) =>
		Effect.gen(function* () {
			const db = yield* reachable
			if (db.items.has(item.id)) {
				return yield* R.refused("Item.key", [{ id: item.id }], itemKeyJson)
			}
			db.items.set(item.id, item)
			return { inserted: item }
		})
}

const reachable: Effect.Effect<Store, R.Unavailable, ModelDb> = Effect.gen(function* () {
	const db = yield* ModelDb
	if (!db.reachable) {
		return yield* new R.Unavailable({
			retry: "safe",
			phase: "connect",
			detail: "the model is unreachable"
		})
	}
	return db
})

/** The fixture module over the model. */
export const endpoints: Endpoints<string, ModelDb, false> = endpointsOver(modelRuns)

/** The Worker's environment: Clerk's key secret holding the instance's current and previous keys, and Hyperdrive. */
interface Env {
	readonly CLERK_JWT_KEY: string
	readonly HYPERDRIVE: Hyperdrive
}

/** The deploy-time settings the fixture's app names: its media origin. */
const mcpSettings = { MEDIA_ORIGIN: "https://media.example.com" } as const

/** A host serving `module` as a production mount does (Clerk's sessions), over the model's store, its MCP endpoints the protected resources `declared` states. */
const worker =
	(
		store: Store,
		module: Endpoints<string, ModelDb, false>,
		lifetime: number,
		declared: McpResources
	) =>
	(request: Request, env: Env): Promise<Response> =>
		handlerOf<ModelDb | Signature.Signature | HttpClient.HttpClient>(
			[module],
			mcpSettings,
			declared
		)(request, {
			sessions: clerkSessions({
				keys: {
					issuer,
					pem: env.CLERK_JWT_KEY,
					authorizedParties: [appOrigin],
					tokenLifetimeSeconds: lifetime
				},
				backend: { tag: "Api", ...clerkApi, organizations: [staffOrganization] }
			}),
			authorizedParties: [appOrigin],
			provide: (self, slaMillis) =>
				providing(
					Layer.mergeAll(
						clerkCrypto,
						Layer.succeed(HttpClient.HttpClient, clerkBackend),
						Layer.succeed(ModelDb, store),
						R.noSqlTools
					)
				)(self.pipe(R.Deadline.within(Duration.millis(slaMillis)))),
			onCommit: { tag: "None" }
		})

const envOf = (k: Keys): Env => ({
	CLERK_JWT_KEY: `${k.current.pem}\n${k.previous.pem}`,
	HYPERDRIVE: { connectionString: "postgresql://web@hyperdrive.local/qti" }
})

/** The situations a request's case reaches: where its answer comes from. */
export type Situation =
	| "refused at the MCP endpoint"
	| "a runtime error"
	| "a mounted answer"
	| "an MCP exchange"

/** What a case's answer must be: its status, and what its JSON body (null for none) must hold. */
interface Expected {
	readonly status: number
	readonly body: (json: Json) => boolean
	readonly holds: string
}

/** A request's case: its name, the situation it reaches, the store and lifetime it meets, its request and answer. */
interface RequestCase {
	readonly name: string
	readonly situation: Situation
	readonly reachable: boolean
	readonly lifetime: number
	readonly request: (k: Keys) => Effect.Effect<Request>
	readonly expected: Expected
}

const at = (path: string): string => `https://edge.example${path}`

const bearer = (token: string): readonly [string, string] => ["authorization", `Bearer ${token}`]

/** A POST of `body` to `path` with `headers`. */
const post = (
	path: string,
	body: string | Uint8Array<ArrayBuffer>,
	headers: ReadonlyArray<readonly [string, string]>
): Request =>
	new Request(at(path), {
		method: "POST",
		body,
		headers: [
			["content-type", "application/json"],
			...Arr.map(headers, ([name, value]): [string, string] => [name, value])
		]
	})

/** A POST of JSON to an endpoint by `session`, signed by the current key. */
const call = (path: string, json: Json, session: SessionClaims) => (k: Keys) =>
	Effect.map(sessionToken(session, k.current), (token) =>
		post(path, writeJson(json), [bearer(token)])
	)

/** The member at `path` of a JSON value, or none. */
const member = (json: Json, ...path: ReadonlyArray<string | number>): Json | undefined =>
	Arr.reduce(path, json, (value: Json | undefined, key): Json | undefined =>
		value === undefined
			? undefined
			: typeof key === "number"
				? isArray(value)
					? value.items[key]
					: undefined
				: isObject(value)
					? value.members.get(key)
					: undefined
	)

const numberIs = (value: Json | undefined, n: number): boolean =>
	value !== undefined && safeInteger(value) === n

const tagged =
	(tag: string, extra: (json: Json) => boolean) =>
	(json: Json): boolean =>
		member(json, "_tag") === tag && extra(json)

const refusal = (kind: string): ((json: Json) => boolean) =>
	tagged("RequestRefused", (json) => member(json, "kind") === kind)

const always = (): boolean => true

/** A modern MCP request to MCP endpoint qti, its headers mirroring its body (MCP 2026-07-28 streamable-http), then edited. */
const modernAs =
	(capabilities: Json, grant: string) =>
	(
		method: string,
		params: ReadonlyArray<readonly [string, Json]>,
		edit: (
			mirrored: ReadonlyArray<readonly [string, string]>
		) => ReadonlyArray<readonly [string, string]>
	) =>
	(_: Keys) =>
		Effect.sync(() => {
			const token = grant
			const named = Arr.findFirst(params, ([key]) =>
				method === "tools/call" ? key === "name" : method === "resources/read" && key === "uri"
			)
			const mirrored: ReadonlyArray<readonly [string, string]> = [
				["accept", "application/json, text/event-stream"],
				["mcp-protocol-version", "2026-07-28"],
				["mcp-method", method],
				...(named._tag === "Some" && typeof named.value[1] === "string"
					? [["mcp-name", named.value[1]] as const]
					: []),
				bearer(token)
			]
			const body = jsonObject([
				["jsonrpc", "2.0"],
				["id", jsonNumber("7")],
				["method", method],
				[
					"params",
					jsonObject([
						...params,
						[
							"_meta",
							jsonObject([
								["io.modelcontextprotocol/protocolVersion", "2026-07-28"],
								["io.modelcontextprotocol/clientCapabilities", capabilities]
							])
						]
					])
				]
			])
			return post("/mcp/qti", writeJson(body), edit(mirrored))
		})

const modern = modernAs(jsonObject([]), grants.staff)

/** A modern request of a client that declares form elicitation. */
const formClient = modernAs(
	jsonObject([["elicitation", jsonObject([["form", jsonObject([])]])]]),
	grants.staff
)

/** The confirmed tool's call of `args`, its answer `confirm` (none: the first round). */
const confirmedCall = (args: Json, confirm: ReadonlyArray<readonly [string, Json]>) =>
	formClient(
		"tools/call",
		[
			["name", "insert_item_confirmed"],
			["arguments", args],
			...(confirm.length === 0
				? []
				: [["inputResponses", jsonObject([["confirm", jsonObject(confirm)]])] as const])
		],
		asIs
	)

const accepted = (content: Json): ReadonlyArray<readonly [string, Json]> => [
	["action", "accept"],
	["content", content]
]

const asIs = (
	mirrored: ReadonlyArray<readonly [string, string]>
): ReadonlyArray<readonly [string, string]> => mirrored

/** A JSON-RPC message to MCP endpoint qti with exactly `headers` beside the bearer token, as an older client sends one. */
const raw =
	(
		message: ReadonlyArray<readonly [string, Json]>,
		headers: ReadonlyArray<readonly [string, string]>
	) =>
	(_: Keys) =>
		Effect.sync(() =>
			post("/mcp/qti", writeJson(jsonObject([["jsonrpc", "2.0"], ...message])), [
				bearer(grants.staff),
				...headers
			])
		)

const rpcCode =
	(code: number) =>
	(json: Json): boolean =>
		numberIs(member(json, "error", "code"), code)

const list = "/web/author/Item.list"
const insert = "/web/author/Item.insert"
const empty = jsonObject([])
const item = (id: string, title: string): Json =>
	jsonObject([
		["id", id],
		["title", title]
	])

const plain = { reachable: true, lifetime: farFuture } as const

/** Every request the suite sends, with its answer. */
export const requestCases: ReadonlyArray<RequestCase> = [
	{
		name: "a path no endpoint is at",
		situation: "refused at the MCP endpoint",
		...plain,
		request: call("/web/author/Item.drop", empty, activeSession),
		expected: { status: 404, body: refusal("route"), holds: "route" }
	},
	{
		name: "a GET of an endpoint",
		situation: "refused at the MCP endpoint",
		...plain,
		request: () => Effect.succeed(new Request(at(list))),
		expected: { status: 405, body: refusal("method"), holds: "method" }
	},
	{
		name: "no bearer token",
		situation: "refused at the MCP endpoint",
		...plain,
		request: () => Effect.succeed(post(list, "{}", [])),
		expected: { status: 401, body: refusal("noToken"), holds: "noToken" }
	},
	{
		name: "a token of another instance's key",
		situation: "refused at the MCP endpoint",
		...plain,
		request: (k) =>
			Effect.map(sessionToken(activeSession, k.stranger), (token) =>
				post(list, "{}", [bearer(token)])
			),
		expected: { status: 401, body: refusal("unauthenticated"), holds: "unauthenticated" }
	},
	{
		name: "a token of another issuer",
		situation: "refused at the MCP endpoint",
		...plain,
		request: call(list, empty, { ...activeSession, iss: "https://clerk.other.example" }),
		expected: { status: 401, body: refusal("unauthenticated"), holds: "unauthenticated" }
	},
	{
		name: "an expired token",
		situation: "refused at the MCP endpoint",
		...plain,
		request: call(list, empty, { ...activeSession, exp: 1 }),
		expected: { status: 401, body: refusal("tokenExpired"), holds: "tokenExpired" }
	},
	{
		name: "a token not yet valid",
		situation: "refused at the MCP endpoint",
		...plain,
		request: call(list, empty, {
			...activeSession,
			iat: 0,
			nbf: farFuture - 100,
			exp: farFuture - 40
		}),
		expected: { status: 401, body: refusal("tokenExpired"), holds: "tokenExpired" }
	},
	{
		name: "a token issued in the future, its window within the lifetime",
		situation: "refused at the MCP endpoint",
		...plain,
		request: call(list, empty, { ...activeSession, iat: farFuture - 10, nbf: 0, exp: farFuture }),
		expected: { status: 401, body: refusal("unauthenticated"), holds: "unauthenticated" }
	},
	{
		name: "a token whose window passes the instance's token lifetime",
		situation: "refused at the MCP endpoint",
		reachable: true,
		lifetime: 60,
		request: call(list, empty, activeSession),
		expected: { status: 401, body: refusal("unauthenticated"), holds: "unauthenticated" }
	},
	{
		name: "a token whose exp is no safe integer",
		situation: "refused at the MCP endpoint",
		...plain,
		request: (k) =>
			Effect.map(
				signedText(
					`{"azp":"${appOrigin}","exp":1e300,"iat":0,"iss":"${issuer}","nbf":0,"sts":"active","sub":"user_2abc"}`,
					k.current
				),
				(token) => post(list, "{}", [bearer(token)])
			),
		expected: { status: 401, body: refusal("unauthenticated"), holds: "unauthenticated" }
	},
	{
		name: "a token whose payload holds a key twice",
		situation: "refused at the MCP endpoint",
		...plain,
		request: (k) =>
			Effect.map(
				signedText(
					`{"azp":"${appOrigin}","exp":${farFuture},"iat":0,"iss":"${issuer}","nbf":0,"sts":"active","sub":"org_x","sub":"user_2abc"}`,
					k.current
				),
				(token) => post(list, "{}", [bearer(token)])
			),
		expected: { status: 401, body: refusal("unauthenticated"), holds: "unauthenticated" }
	},
	{
		name: "a token minted for another origin",
		situation: "refused at the MCP endpoint",
		...plain,
		request: call(list, empty, { ...activeSession, azp: "https://evil.example" }),
		expected: { status: 401, body: refusal("unauthenticated"), holds: "unauthenticated" }
	},
	{
		name: "a pending session",
		situation: "refused at the MCP endpoint",
		...plain,
		request: call(list, empty, { ...activeSession, sts: "pending" }),
		expected: { status: 401, body: refusal("unauthenticated"), holds: "unauthenticated" }
	},
	{
		name: "an impersonation session token (act)",
		situation: "refused at the MCP endpoint",
		...plain,
		request: call(list, empty, { ...activeSession, act: true }),
		expected: { status: 401, body: refusal("unauthenticated"), holds: "unauthenticated" }
	},
	{
		name: "a session whose claims are not the role's",
		situation: "refused at the MCP endpoint",
		...plain,
		request: call(list, empty, { ...activeSession, sub: "org_2abc" }),
		expected: { status: 403, body: refusal("forbidden"), holds: "forbidden" }
	},
	{
		name: "a body that is no JSON",
		situation: "refused at the MCP endpoint",
		...plain,
		request: (k) =>
			Effect.map(sessionToken(activeSession, k.current), (token) =>
				post(list, "{", [bearer(token)])
			),
		expected: { status: 400, body: refusal("input"), holds: "input" }
	},
	{
		name: "a body holding a key twice",
		situation: "refused at the MCP endpoint",
		...plain,
		request: (k) =>
			Effect.map(sessionToken(activeSession, k.current), (token) =>
				post(insert, '{"id":"i_b","title":"b","id":"i_c"}', [bearer(token)])
			),
		expected: { status: 400, body: refusal("input"), holds: "input" }
	},
	{
		name: "a body that is not UTF-8",
		situation: "refused at the MCP endpoint",
		...plain,
		request: (k) =>
			Effect.map(sessionToken(activeSession, k.current), (token) =>
				post(list, new Uint8Array([0x22, 0xff, 0x22]), [bearer(token)])
			),
		expected: { status: 400, body: refusal("input"), holds: "input" }
	},
	{
		name: "a body past the endpoint's bound",
		situation: "refused at the MCP endpoint",
		...plain,
		request: call(list, jsonObject([["padding", Str.repeat(100)("x")]]), activeSession),
		expected: { status: 413, body: refusal("inputTooLarge"), holds: "inputTooLarge" }
	},
	{
		name: "an input the endpoint's decoder refuses",
		situation: "a runtime error",
		...plain,
		request: call(insert, item("not an id", "t"), activeSession),
		expected: {
			status: 400,
			body: tagged("InputRefused", (json) => member(json, "path", 0) === "id"),
			holds: "InputRefused at id"
		}
	},
	{
		name: "a write its key refuses",
		situation: "a runtime error",
		...plain,
		request: call(insert, item("i_a", "again"), activeSession),
		expected: {
			status: 409,
			body: tagged(
				"Refused",
				(json) =>
					member(json, "constraint") === "Item.key" &&
					member(json, "violating", "keys", 0, "id") === "i_a"
			),
			holds: "Refused Item.key, violating i_a"
		}
	},
	{
		name: "a database that cannot be reached",
		situation: "a runtime error",
		reachable: false,
		lifetime: farFuture,
		request: call(list, empty, activeSession),
		expected: { status: 503, body: tagged("Unavailable", always), holds: "Unavailable" }
	},
	{
		name: "a read",
		situation: "a mounted answer",
		...plain,
		request: call(list, empty, activeSession),
		expected: {
			status: 200,
			body: (json) => member(json, "rows", 0, "id") === "i_a",
			holds: "rows [i_a]"
		}
	},
	{
		name: "a read by a token of the key Clerk rotated from",
		situation: "a mounted answer",
		...plain,
		request: (k) =>
			Effect.map(sessionToken(activeSession, k.previous), (token) =>
				post(list, "{}", [bearer(token)])
			),
		expected: {
			status: 200,
			body: (json) => member(json, "rows", 0, "id") === "i_a",
			holds: "rows [i_a]"
		}
	},
	{
		name: "a GET whose path binds its input's member",
		situation: "a mounted answer",
		...plain,
		request: (k) =>
			Effect.map(
				sessionToken(activeSession, k.current),
				(token) =>
					new Request(at("/web/author/items/i_a"), {
						headers: { authorization: `Bearer ${token}` }
					})
			),
		expected: {
			status: 200,
			body: (json) => member(json, "rows", 0, "id") === "i_a",
			holds: "rows [i_a]"
		}
	},
	{
		name: "a POST to a GET endpoint's path",
		situation: "refused at the MCP endpoint",
		...plain,
		request: call("/web/author/items/i_a", empty, activeSession),
		expected: { status: 405, body: refusal("method"), holds: "method" }
	},
	{
		name: "a write",
		situation: "a mounted answer",
		...plain,
		request: call(insert, item("i_b", "b"), activeSession),
		expected: {
			status: 200,
			body: (json) => member(json, "inserted", "id") === "i_b",
			holds: "inserted i_b"
		}
	},
	{
		name: "MCP tools/list from a session whose claims are not the endpoint principal's",
		situation: "refused at the MCP endpoint",
		...plain,
		request: modernAs(jsonObject([]), grants.org)("tools/list", [], asIs),
		expected: { status: 403, body: refusal("forbidden"), holds: "forbidden" }
	},
	{
		name: "MCP resources/list from a session whose claims are not the endpoint principal's",
		situation: "refused at the MCP endpoint",
		...plain,
		request: modernAs(jsonObject([]), grants.org)("resources/list", [], asIs),
		expected: { status: 403, body: refusal("forbidden"), holds: "forbidden" }
	},
	{
		name: "MCP server/discover from a session whose claims are not the endpoint principal's",
		situation: "refused at the MCP endpoint",
		...plain,
		request: modernAs(jsonObject([]), grants.org)("server/discover", [], asIs),
		expected: { status: 403, body: refusal("forbidden"), holds: "forbidden" }
	},
	{
		name: "an MCP body that is no JSON from a session whose claims are not the endpoint principal's (refused before the body is read)",
		situation: "refused at the MCP endpoint",
		...plain,
		request: () =>
			Effect.succeed(
				post("/mcp/qti", "{", [
					["accept", "application/json, text/event-stream"],
					["mcp-protocol-version", "2026-07-28"],
					bearer(grants.org)
				])
			),
		expected: { status: 403, body: refusal("forbidden"), holds: "forbidden" }
	},
	{
		name: "MCP tools/list, modern",
		situation: "an MCP exchange",
		...plain,
		request: modern("tools/list", [], asIs),
		expected: {
			status: 200,
			body: (json) =>
				member(json, "result", "resultType") === "complete" &&
				member(json, "result", "tools", 0, "_meta", "ui", "resourceUri") === "ui://web/items",
			holds: "list_items renders ui://web/items"
		}
	},
	{
		name: "MCP tools/call of a write, modern",
		situation: "an MCP exchange",
		...plain,
		request: modern(
			"tools/call",
			[
				["name", "insert_item"],
				["arguments", item("i_c", "c")]
			],
			asIs
		),
		expected: {
			status: 200,
			body: (json) =>
				member(json, "result", "isError") === false &&
				member(json, "result", "structuredContent", "inserted", "id") === "i_c",
			holds: "a result inserting i_c"
		}
	},
	{
		name: "MCP tools/call refused by the write's key",
		situation: "an MCP exchange",
		...plain,
		request: modern(
			"tools/call",
			[
				["name", "insert_item"],
				["arguments", item("i_a", "a")]
			],
			asIs
		),
		expected: {
			status: 200,
			body: (json) =>
				member(json, "result", "isError") === true &&
				member(json, "result", "structuredContent", "_tag") === "Refused",
			holds: "a tool error, Refused"
		}
	},
	{
		name: "MCP tools/call named in Base64 (the sentinel)",
		situation: "an MCP exchange",
		...plain,
		request: modern(
			"tools/call",
			[
				["name", "list_items"],
				["arguments", empty]
			],
			(mirrored) => [
				...Arr.filter(mirrored, ([name]) => name !== "mcp-name"),
				["mcp-name", `=?base64?${new TextEncoder().encode("list_items").toBase64()}?=`]
			]
		),
		expected: {
			status: 200,
			body: (json) => member(json, "result", "isError") === false,
			holds: "a result"
		}
	},
	{
		name: "a confirmed tool's first round: the form, the call's exact arguments in its message",
		situation: "an MCP exchange",
		...plain,
		request: confirmedCall(item("i_d", 'd "quoted"'), []),
		expected: {
			status: 200,
			body: (json) =>
				member(json, "result", "resultType") === "input_required" &&
				member(json, "result", "requestState") === undefined &&
				member(json, "result", "inputRequests", "confirm", "params", "message") ===
					`Insert this item?\n\ninsert_item_confirmed: ${writeJson(item("i_d", 'd "quoted"'))}`,
			holds: "input_required, no requestState, the exact arguments"
		}
	},
	{
		name: "a confirmed tool accepted",
		situation: "an MCP exchange",
		...plain,
		request: confirmedCall(item("i_e", "e"), accepted(jsonObject([["understood", true]]))),
		expected: {
			status: 200,
			body: (json) =>
				member(json, "result", "isError") === false &&
				member(json, "result", "structuredContent", "inserted", "id") === "i_e",
			holds: "inserted i_e"
		}
	},
	{
		name: "a confirmed tool declined",
		situation: "an MCP exchange",
		...plain,
		request: confirmedCall(item("i_e", "e"), [["action", "decline"]]),
		expected: {
			status: 200,
			body: (json) =>
				member(json, "result", "isError") === true &&
				member(json, "result", "structuredContent", "why") === "decline" &&
				member(json, "result", "structuredContent", "retry") === "never",
			holds: "Unconfirmed decline, retry never"
		}
	},
	{
		name: "a confirmed tool cancelled",
		situation: "an MCP exchange",
		...plain,
		request: confirmedCall(item("i_e", "e"), [["action", "cancel"]]),
		expected: {
			status: 200,
			body: (json) => member(json, "result", "structuredContent", "retry") === "safe",
			holds: "Unconfirmed cancel, retry safe"
		}
	},
	{
		name: "a confirmed tool accepted with content the form did not ask",
		situation: "an MCP exchange",
		...plain,
		request: confirmedCall(item("i_e", "e"), accepted(jsonObject([["understood", "yes"]]))),
		expected: {
			status: 200,
			body: (json) => member(json, "result", "structuredContent", "why") === "content",
			holds: "Unconfirmed content"
		}
	},
	{
		name: "a confirmed tool accepted with an unchecked boolean confirmation (false)",
		situation: "an MCP exchange",
		...plain,
		request: confirmedCall(item("i_e", "e"), accepted(jsonObject([["understood", false]]))),
		expected: {
			status: 200,
			body: (json) => member(json, "result", "structuredContent", "why") === "content",
			holds: "Unconfirmed content"
		}
	},
	{
		name: "a confirmed tool accepted with content that is no object",
		situation: "an MCP exchange",
		...plain,
		request: confirmedCall(item("i_e", "e"), accepted(jsonNull)),
		expected: { status: 400, body: rpcCode(-32602), holds: "Invalid params" }
	},
	{
		name: "a confirmed tool called by a client whose form capability is null",
		situation: "an MCP exchange",
		...plain,
		request: modernAs(
			jsonObject([["elicitation", jsonObject([["form", jsonNull]])]]),
			grants.staff
		)(
			"tools/call",
			[
				["name", "insert_item_confirmed"],
				["arguments", item("i_f", "f")]
			],
			asIs
		),
		expected: { status: 400, body: rpcCode(-32021), holds: "MissingRequiredClientCapability" }
	},
	{
		name: "a confirmed tool answered with no elicitation result",
		situation: "an MCP exchange",
		...plain,
		request: confirmedCall(item("i_e", "e"), [["action", "maybe"]]),
		expected: { status: 400, body: rpcCode(-32602), holds: "Invalid params" }
	},
	{
		name: "a confirmed tool's input refused before it is asked",
		situation: "an MCP exchange",
		...plain,
		request: confirmedCall(item("bad id", "e"), []),
		expected: {
			status: 200,
			body: (json) => member(json, "result", "structuredContent", "_tag") === "InputRefused",
			holds: "InputRefused, never asked"
		}
	},
	{
		name: "a confirmed tool called by a client without form elicitation",
		situation: "an MCP exchange",
		...plain,
		request: modern(
			"tools/call",
			[
				["name", "insert_item_confirmed"],
				["arguments", item("i_f", "f")]
			],
			asIs
		),
		expected: { status: 400, body: rpcCode(-32021), holds: "MissingRequiredClientCapability" }
	},
	{
		name: "a confirmed tool called over a 2025 revision",
		situation: "an MCP exchange",
		...plain,
		request: raw(
			[
				["id", jsonNumber("4")],
				["method", "tools/call"],
				[
					"params",
					jsonObject([
						["name", "insert_item_confirmed"],
						["arguments", item("i_f", "f")]
					])
				]
			],
			[["mcp-protocol-version", "2025-11-25"]]
		),
		expected: {
			status: 200,
			body: rpcCode(-32021),
			holds: "MissingRequiredClientCapability, nothing run"
		}
	},
	{
		name: "MCP resources/read of a view",
		situation: "an MCP exchange",
		...plain,
		request: modern("resources/read", [["uri", "ui://web/items"]], asIs),
		expected: {
			status: 200,
			body: (json) =>
				member(json, "result", "contents", 0, "mimeType") === "text/html;profile=mcp-app" &&
				member(json, "result", "contents", 0, "_meta", "ui", "csp", "resourceDomains", 0) ===
					"https://media.example.com" &&
				member(json, "result", "contents", 0, "_meta", "ui", "csp", "connectDomains") ===
					undefined &&
				member(json, "result", "contents", 0, "_meta", "ui", "prefersBorder") === true &&
				member(json, "result", "contents", 0, "_meta", "ui", "permissions", "clipboardWrite") !==
					undefined &&
				member(json, "result", "contents", 0, "_meta", "ui", "permissions", "camera") === undefined,
			holds: "the view, its setting bound, its empty lists left out, its border and permissions"
		}
	},
	{
		name: "MCP resources/read of a text",
		situation: "an MCP exchange",
		...plain,
		request: modern("resources/read", [["uri", "grizzle://web/guide"]], asIs),
		expected: {
			status: 200,
			body: (json) =>
				member(json, "result", "contents", 0, "mimeType") === "text/plain" &&
				member(json, "result", "contents", 0, "text") === "Write each item once.",
			holds: "the text, text/plain"
		}
	},
	{
		name: "MCP request whose Mcp-Method is not its method",
		situation: "an MCP exchange",
		...plain,
		request: modern("tools/list", [], (mirrored) => [
			...Arr.filter(mirrored, ([name]) => name !== "mcp-method"),
			["mcp-method", "resources/list"]
		]),
		expected: { status: 400, body: rpcCode(-32020), holds: "HeaderMismatch" }
	},
	{
		name: "MCP request of a revision the MCP endpoint does not speak",
		situation: "an MCP exchange",
		...plain,
		request: modern("tools/list", [], (mirrored) => [
			...Arr.filter(mirrored, ([name]) => name !== "mcp-protocol-version"),
			["mcp-protocol-version", "2099-01-01"]
		]),
		expected: { status: 400, body: rpcCode(-32022), holds: "UnsupportedProtocolVersion" }
	},
	{
		name: "MCP method the MCP endpoint does not serve, modern",
		situation: "an MCP exchange",
		...plain,
		request: modern("prompts/list", [], asIs),
		expected: { status: 404, body: rpcCode(-32601), holds: "Method not found" }
	},
	{
		name: "MCP initialize of a 2025 client, no protocol header",
		situation: "an MCP exchange",
		...plain,
		request: raw(
			[
				["id", jsonNumber("1")],
				["method", "initialize"],
				["params", jsonObject([["protocolVersion", "2025-11-25"]])]
			],
			[]
		),
		expected: {
			status: 200,
			body: (json) => member(json, "result", "protocolVersion") === "2025-11-25",
			holds: "2025-11-25 negotiated"
		}
	},
	{
		name: "MCP request of a 2025 revision",
		situation: "an MCP exchange",
		...plain,
		request: raw(
			[
				["id", jsonNumber("2")],
				["method", "tools/list"]
			],
			[["mcp-protocol-version", "2025-11-25"]]
		),
		expected: {
			status: 200,
			body: (json) =>
				member(json, "result", "tools", 0, "name") === "list_items" &&
				member(json, "result", "resultType") === undefined,
			holds: "the tools, no resultType"
		}
	},
	{
		name: "MCP request with no protocol header (a 2025 client's)",
		situation: "an MCP exchange",
		...plain,
		request: raw(
			[
				["id", jsonNumber("3")],
				["method", "tools/list"]
			],
			[]
		),
		expected: {
			status: 200,
			body: (json) => member(json, "result", "tools", 0, "name") === "list_items",
			holds: "the tools, answered as 2025-11-25"
		}
	},
	{
		name: "MCP notification, its headers mirrored",
		situation: "an MCP exchange",
		...plain,
		request: raw(
			[
				["method", "notifications/progress"],
				[
					"params",
					jsonObject([
						["_meta", jsonObject([["io.modelcontextprotocol/protocolVersion", "2026-07-28"]])]
					])
				]
			],
			[
				["mcp-protocol-version", "2026-07-28"],
				["mcp-method", "notifications/progress"]
			]
		),
		expected: { status: 202, body: (json) => json === jsonNull, holds: "no body" }
	},
	{
		name: "MCP request from an Origin no party is",
		situation: "refused at the MCP endpoint",
		...plain,
		request: modern("tools/list", [], (mirrored) => [
			...mirrored,
			["origin", "https://evil.example"]
		]),
		expected: { status: 403, body: refusal("origin"), holds: "origin" }
	},
	{
		name: "MCP request with no bearer token",
		situation: "refused at the MCP endpoint",
		...plain,
		request: () => Effect.succeed(post("/mcp/qti", "{}", [["mcp-protocol-version", "2026-07-28"]])),
		expected: { status: 401, body: refusal("noToken"), holds: "noToken" }
	},
	{
		name: "claims in an x-oracle-claims header, no bearer token (a production host reads no such header)",
		situation: "refused at the MCP endpoint",
		...plain,
		request: () => Effect.succeed(post(list, "{}", [["x-oracle-claims", '{"sub":"user_2abc"}']])),
		expected: { status: 401, body: refusal("noToken"), holds: "noToken" }
	},
	{
		name: "a GET of an MCP endpoint",
		situation: "refused at the MCP endpoint",
		...plain,
		request: () => Effect.succeed(new Request(at("/mcp/qti"))),
		expected: { status: 405, body: refusal("method"), holds: "method" }
	}
]

/** A case's answer, as the Worker gives it: its status, its JSON body (JSON's null for none) and its headers. */
export const answered = (
	c: RequestCase
): Effect.Effect<{ readonly status: number; readonly json: Json; readonly headers: Headers }> =>
	Effect.gen(function* () {
		const k = yield* keys
		const store: Store = {
			items: new Map([["i_a", { id: "i_a", title: "a" }]]),
			reachable: c.reachable
		}
		const request = yield* c.request(k)
		const response = yield* Effect.promise(() =>
			worker(store, endpoints, c.lifetime, resources)(request, envOf(k))
		)
		const text = yield* Effect.promise(() => response.text())
		const read = readJson(text)
		const json =
			text === ""
				? jsonNull
				: read.tag === "Read"
					? read.value
					: yield* Effect.die(`no JSON answer: ${text}`)
		return { status: response.status, json, headers: response.headers }
	})

/**
 * A request answered by the fixture's Worker over a fresh store holding item i_a, its request made with the test
 * instance's keys (a browser's session token among its makers): its status, its headers and its body's text.
 */
export const workerAnswer = (
	declared: McpResources,
	request: (session: {
		readonly token: Effect.Effect<string>
		readonly post: typeof post
	}) => Effect.Effect<Request>
): Effect.Effect<{ readonly status: number; readonly headers: Headers; readonly text: string }> =>
	Effect.gen(function* () {
		const k = yield* keys
		const store: Store = { items: new Map([["i_a", { id: "i_a", title: "a" }]]), reachable: true }
		const sent = yield* request({ token: sessionToken(activeSession, k.current), post })
		const response = yield* Effect.promise(() =>
			worker(store, endpoints, farFuture, declared)(sent, envOf(k))
		)
		const text = yield* Effect.promise(() => response.text())
		return { status: response.status, headers: response.headers, text }
	})

/** How a fixture's deployment reaches Clerk's Backend API: by a secret key (`Api`), or not at all (`None`). */
export type FixtureBackend =
	| { readonly tag: "Api"; readonly secretKey: string }
	| { readonly tag: "None" }

/** What a production mount's sessions read of the fixture's Clerk instance, its Backend API reached as `backend` states. */
const fixtureSources = (pem: string, backend: FixtureBackend): ClerkSources => ({
	keys: {
		issuer,
		pem,
		authorizedParties: [appOrigin],
		tokenLifetimeSeconds: farFuture
	},
	backend:
		backend.tag === "None"
			? backend
			: {
					tag: "Api",
					apiUrl: clerkApi.apiUrl,
					secretKey: backend.secretKey,
					organizations: [staffOrganization]
				}
})

/** The fixture's Clerk sessions as a production mount builds them, its Backend API model reached as `backend` states. */
export const fixtureSessions = (backend: FixtureBackend) =>
	Effect.map(keys, (k) => clerkSessions(fixtureSources(envOf(k).CLERK_JWT_KEY, backend)))

export { clerkApi, issuer }

/** A module the engine never emits, by what breaks it, each one mutation of the fixture module. */
interface BrokenModule {
	readonly name: string
	readonly modules: Arr.NonEmptyReadonlyArray<Endpoints<string, ModelDb, boolean>>
}

const listEndpoint = Option.getOrUndefined(Arr.findFirst(endpoints.http, (e) => e.path === list))
const insertEndpoint = Option.getOrUndefined(
	Arr.findFirst(endpoints.http, (e) => e.path === insert)
)
const [qtiMcp] = endpoints.mcp
const listTool = Option.getOrUndefined(
	Arr.findFirst(qtiMcp?.tools ?? [], (t) => t.name === "list_items")
)
const insertTool = Option.getOrUndefined(
	Arr.findFirst(qtiMcp?.tools ?? [], (t) => t.name === "insert_item")
)

/** The fixture module again, as login `staff`'s: a second login's module, its MCP endpoint of the same name. */
const staffModule: Endpoints<string, ModelDb, false> = {
	...endpoints,
	login: { ...endpoints.login, name: "staff" },
	http: []
}

export const brokenModules: ReadonlyArray<BrokenModule> =
	listEndpoint === undefined ||
	insertEndpoint === undefined ||
	qtiMcp === undefined ||
	listTool === undefined ||
	insertTool === undefined
		? []
		: [
				{
					name: "an endpoint whose role may not run its program",
					modules: [{ ...endpoints, http: [{ ...listEndpoint, role: "editor" }] }]
				},
				{
					name: "a module stating readsAttestation false when an HTTP endpoint reads attestation",
					modules: [{ ...endpoints, http: [{ ...listEndpoint, readsAttestation: true }] }]
				},
				{
					name: "a module stating readsAttestation true when no endpoint reads attestation",
					modules: [{ ...endpoints, readsAttestation: true }]
				},
				{
					name: "two endpoints at one path",
					modules: [
						{
							...endpoints,
							http: [
								listEndpoint,
								{ ...insertEndpoint, path: listEndpoint.path, segments: listEndpoint.segments }
							]
						}
					]
				},
				{
					name: "two endpoints of one method whose paths reach one path through a member",
					modules: [
						{
							...endpoints,
							http: [
								...endpoints.http,
								{
									...listEndpoint,
									path: "/web/author/{id}",
									segments: [
										{ kind: "literal", text: "web" },
										{ kind: "literal", text: "author" },
										{ kind: "member", name: "id", json: "string" }
									]
								}
							]
						}
					]
				},
				{
					name: "an MCP endpoint of no tool",
					modules: [{ ...endpoints, mcp: [{ ...qtiMcp, tools: [] }] }]
				},
				{
					name: "an MCP endpoint whose tools run as two roles",
					modules: [
						{
							...endpoints,
							mcp: [
								{
									...qtiMcp,
									tools: [
										{ ...listTool, name: "list" },
										{
											...insertTool,
											name: "insert",
											call: {
												...insertTool.call,
												role: "editor",
												program: {
													...insertTool.call.program,
													roles: [...insertTool.call.program.roles, "editor"]
												}
											}
										}
									]
								}
							]
						}
					]
				},
				{
					name: "a tool whose program its role may not run",
					modules: [
						{
							...endpoints,
							mcp: [
								{
									...qtiMcp,
									tools: [
										{
											...listTool,
											call: { ...listTool.call, program: { ...listTool.call.program, roles: [] } }
										}
									]
								}
							]
						}
					]
				},
				{
					name: "two tools of one name",
					modules: [
						{
							...endpoints,
							mcp: [{ ...qtiMcp, tools: [listTool, { ...insertTool, name: listTool.name }] }]
						}
					]
				},
				{
					name: "two modules of one login",
					modules: [endpoints, { ...endpoints, http: [], mcp: [] }]
				},
				{
					name: "two parts of one MCP endpoint, one login's one role",
					modules: [
						{
							...endpoints,
							mcp: [qtiMcp, { ...qtiMcp, tools: [{ ...listTool, name: "again" }], resources: [] }]
						}
					]
				},
				{
					name: "two logins' parts of one MCP endpoint stating two descriptions",
					modules: [
						endpoints,
						{
							...staffModule,
							mcp: [
								{
									...qtiMcp,
									description: "Another door.",
									tools: [{ ...listTool, name: "staff_list" }],
									resources: []
								}
							]
						}
					]
				},
				{
					name: "two logins' parts of one MCP endpoint holding one tool name",
					modules: [endpoints, { ...staffModule, mcp: [{ ...qtiMcp, tools: [listTool] }] }]
				},
				{
					name: "an app whose HTML is no document",
					modules: [
						{
							...endpoints,
							mcp: [
								{
									...qtiMcp,
									resources: Arr.map(qtiMcp.resources, (r) =>
										r.kind === "app" ? { ...r, html: documentOf("<ul></ul>") } : r
									)
								}
							]
						}
					]
				},
				{
					name: "an app whose document is not UTF-8",
					modules: [
						{
							...endpoints,
							mcp: [
								{
									...qtiMcp,
									resources: Arr.map(qtiMcp.resources, (r) =>
										r.kind === "app"
											? {
													...r,
													html: documentOfBytes(
														Uint8Array.from(
															Arr.append(new TextEncoder().encode("<!doctype html>"), 0xff)
														)
													)
												}
											: r
									)
								}
							]
						}
					]
				},
				{
					name: "an app whose document's base64 is in another spelling",
					modules: [
						{
							...endpoints,
							mcp: [
								{
									...qtiMcp,
									resources: Arr.map(qtiMcp.resources, (r) =>
										r.kind === "app"
											? {
													...r,
													html: {
														...r.html,
														base64: `${Str.slice(0, 4)(r.html.base64)}\n${Str.slice(4)(r.html.base64)}`
													}
												}
											: r
									)
								}
							]
						}
					]
				},
				{
					name: "an app whose CSP names no origin",
					modules: [
						{
							...endpoints,
							mcp: [
								{
									...qtiMcp,
									resources: Arr.map(qtiMcp.resources, (r) =>
										r.kind === "app"
											? {
													...r,
													csp: {
														...r.csp,
														connectDomains: [{ kind: "origin", origin: "https://10.0.0.1" }]
													}
												}
											: r
									)
								}
							]
						}
					]
				},
				{
					name: "a tool rendering an app its MCP endpoint lacks",
					modules: [{ ...endpoints, mcp: [{ ...qtiMcp, resources: [] }] }]
				},
				{
					name: "a tool rendering a text resource",
					modules: [
						{
							...endpoints,
							mcp: [
								{
									...qtiMcp,
									tools: Arr.map(qtiMcp.tools, (t) =>
										t.ui.kind === "app"
											? { ...t, ui: { kind: "app", resource: "guide", visibility: ["model"] } }
											: t
									)
								}
							]
						}
					]
				},
				{
					name: "an MCP endpoint whose apps may only read, with a tool that writes",
					modules: [{ ...endpoints, mcp: [{ ...qtiMcp, appAccess: "reads" }] }]
				},
				{
					name: "a confirmation asking one field twice",
					modules: [
						{
							...endpoints,
							mcp: [
								{
									...qtiMcp,
									tools: Arr.map(qtiMcp.tools, (t) =>
										t.confirm.kind === "elicit"
											? {
													...t,
													confirm: {
														...t.confirm,
														fields: [...t.confirm.fields, ...t.confirm.fields]
													}
												}
											: t
									)
								}
							]
						}
					]
				}
			]

/** Settings a mount of the fixture module cannot bind: one left unbound, one bound to no origin, one no app names. */
export const brokenSettings: ReadonlyArray<{
	readonly name: string
	readonly settings: { readonly [name: string]: string }
}> = [
	{ name: "MEDIA_ORIGIN unbound", settings: {} },
	{
		name: "MEDIA_ORIGIN bound to no origin",
		settings: { MEDIA_ORIGIN: "http://media.example.com/path" }
	},
	{ name: "a setting no app names", settings: { ...mcpSettings, UNUSED: "https://x.example.com" } }
]

/** Whether mounting the fixture module with `settings` throws. */
export const settingsRefused = (settings: { readonly [name: string]: string }): boolean => {
	try {
		handlerOf([endpoints], settings, resources)
		return false
	} catch {
		return true
	}
}

/** Whether mounting the fixture module with `declared` as its MCP endpoints' resources throws. */
export const resourcesRefused = (declared: McpResources): boolean => {
	try {
		handlerOf([endpoints], mcpSettings, declared)
		return false
	} catch {
		return true
	}
}

/** Whether mounting `module` throws, as a Worker's module evaluation would. */
export const mountRefuses = (
	modules: Arr.NonEmptyReadonlyArray<Endpoints<string, ModelDb, boolean>>
): boolean => {
	try {
		handlerOf(modules, mcpSettings, resources)
		return false
	} catch {
		return true
	}
}

/** A request to the oracle's test host and the status it must answer. */
interface OracleCase {
	readonly name: string
	readonly claims: { readonly kind: "header"; readonly value: string } | { readonly kind: "none" }
	readonly status: number
}

export const oracleCases: ReadonlyArray<OracleCase> = [
	{
		name: "claims in x-oracle-claims",
		claims: { kind: "header", value: '{"sub":"user_2abc"}' },
		status: 200
	},
	{
		name: "claims the role refuses",
		claims: { kind: "header", value: '{"sub":"org_2abc"}' },
		status: 403
	},
	{
		name: "claims holding a key twice",
		claims: { kind: "header", value: '{"sub":"org_x","sub":"user_2abc"}' },
		status: 401
	},
	{ name: "no claims header", claims: { kind: "none" }, status: 401 }
]

/** The status the oracle's test host answers a read of Item.list with, mounted over a model store on a free port. */
export const oracleAnswer = (c: OracleCase): Effect.Effect<number> =>
	Effect.scoped(
		Effect.gen(function* () {
			const services = kept(Layer.succeed(ModelDb, { items: new Map(), reachable: true }))
			yield* Effect.addFinalizer(() => Effect.promise(() => services.dispose()))
			const mounted = yield* serveOracle([endpoints], services, [], mcpSettings, 0)
			const headers: Record<string, string> =
				c.claims.kind === "header" ? { "x-oracle-claims": c.claims.value } : {}
			const response = yield* HttpClient.execute(
				HttpClientRequest.post(`${mounted.http}${list}`).pipe(
					HttpClientRequest.setHeaders(headers),
					HttpClientRequest.bodyText("{}", "application/json")
				)
			).pipe(Effect.provide(FetchHttpClient.layer), Effect.orDie)
			return response.status
		})
	)

/**
 * The fixture module over grizzle's runtime itself, each endpoint's authorize built as a generated module builds it,
 * by the edge's authorize helpers (authorize.read, authorize.write) over R.read and R.write.
 */
const runtimeEndpoints: Endpoints<"web", Query<"web">, false> = ((): Endpoints<
	"web",
	Query<"web">,
	false
> => {
	const over = endpointsOver<Query<"web">>({
		list: (who) => R.read(listItems, {}, who),
		insert: (written, who) => R.write(insertItem, written, who)
	})
	return {
		...over,
		http: Arr.map(over.http, (endpoint) =>
			endpoint.path === list
				? {
						...endpoint,
						authorize: authorize.read(listItems, author, () => encodedEmpty, listJson)
					}
				: { ...endpoint, authorize: authorize.write(insertItem, author, itemOf, insertedJson) }
		)
	}
})()

/** A database no host can reach: nothing listens on port 1. */
const unreachableString = "postgresql://web@127.0.0.1:1/qti"

const unreachable = {
	reach: { tag: "Socket", directory: "/nonexistent", port: 1, database: "qti" },
	credential: { tag: "Peer" }
} as const

/**
 * What a mount verifies a Clerk session with, and a caller it admits: the test instance's Clerk configuration, the
 * `env` its key is read off, an active session's token signed by the instance's current key, and that session's GET
 * of a path (`get`).
 */
export const mountCaller = Effect.gen(function* () {
	const k = yield* keys
	const token = yield* sessionToken(activeSession, k.current)
	return {
		clerk: {
			issuer,
			jwtKey: (e: Env) => e.CLERK_JWT_KEY,
			authorizedParties: [appOrigin],
			tokenLifetimeSeconds: farFuture,
			backend: {
				tag: "Api",
				apiUrl: clerkApi.apiUrl,
				secretKey: () => clerkApi.secretKey,
				organizations: []
			}
		} as const,
		env: envOf(k),
		token,
		get: (path: string): Request => {
			const [name, value] = bearer(token)
			return new Request(at(path), { headers: [[name, value]] })
		}
	}
})

/**
 * Whether a Worker's mount throws, of a module that lists an MCP endpoint or none (`lists`), stating its MCP endpoints
 * served or not (`served`). A `Served` statement carries exactly what the module's MCP endpoints need: its resource
 * and its settings where the module lists one, and neither where it lists none, so the statement's disagreement with
 * the module is each case's one reason to throw.
 */
export const doorRefused = (lists: boolean, served: boolean): Effect.Effect<boolean> =>
	Effect.map(mountCaller, ({ clerk }) => {
		const stated: McpDoor = lists
			? { tag: "Served", resources: { qti: qtiDeclared }, settings: mcpSettings }
			: { tag: "Served", resources: {}, settings: {} }
		try {
			mount({
				modules: [lists ? runtimeEndpoints : { ...runtimeEndpoints, mcp: [] }],
				clerk,
				mcp: served ? stated : { tag: "Unserved" },
				onCommit: { tag: "None" },
				denWake: { tag: "None" },
				kind: "workers",
				host: {
					pooler: { tag: "Pooled", connectionString: () => unreachableString },
					deployment: () => "test"
				}
			})
			return false
		} catch {
			return true
		}
	})

/** A request to a mounted host, and the status it must answer. */
interface HostCase {
	readonly name: string
	readonly host:
		| "workers"
		| "workers over a pooler that caches nothing"
		| "node"
		| "node over HTTP"
		| "vercel"
		| "workers' cache probe"
		| "the cache probe's path of a Worker over a pooler that caches nothing"
	readonly token: "valid" | "none" | "another"
	readonly status: number
}

/** The Worker's deploy token in the host cases. */
const deployToken = "deploy-token-of-the-test"

export const hostCases: ReadonlyArray<HostCase> = [
	...Arr.flatMap(
		[
			"workers",
			"workers over a pooler that caches nothing",
			"node",
			"node over HTTP",
			"vercel"
		] as const,
		(host) => [
			{ name: `${host}: no token`, host, token: "none" as const, status: 401 },
			{
				name: `${host}: a valid session, the database unreachable`,
				host,
				token: "valid" as const,
				status: 503
			}
		]
	),
	{
		name: "the cache probe's path of a Worker over a pooler that caches nothing, with the deploy token: no route",
		host: "the cache probe's path of a Worker over a pooler that caches nothing",
		token: "valid",
		status: 404
	},
	{
		name: "the cache probe without the deploy token",
		host: "workers' cache probe",
		token: "none",
		status: 401
	},
	{
		name: "the cache probe with another token",
		host: "workers' cache probe",
		token: "another",
		status: 401
	},
	{
		name: "the cache probe with the deploy token, the database unreachable",
		host: "workers' cache probe",
		token: "valid",
		status: 503
	}
]

/**
 * The status a host `mount` built answers a read of Item.list with, its runtime the real one over a database nothing
 * listens for, so a verified call ends Unavailable (503) and an unverified one 401.
 */
export const hostAnswer = (c: HostCase): Effect.Effect<{ readonly status: number }> =>
	Effect.scoped(
		Effect.gen(function* () {
			const { clerk, env, token } = yield* mountCaller
			const probed =
				c.host === "workers' cache probe" ||
				c.host === "the cache probe's path of a Worker over a pooler that caches nothing"
			const credential = probed ? (c.token === "valid" ? deployToken : "nope") : token
			const headers: Record<string, string> =
				c.token === "none" ? {} : { authorization: `Bearer ${credential}` }
			const request = (origin: string) =>
				new Request(`${origin}${list}`, {
					method: "POST",
					body: "{}",
					headers: { "content-type": "application/json", ...headers }
				})
			const fetched = (mounted: Mounted) =>
				Effect.acquireRelease(Effect.succeed(mounted), (s) => Effect.promise(() => s.dispose()))
			switch (c.host) {
				case "workers":
				case "workers over a pooler that caches nothing":
				case "workers' cache probe":
				case "the cache probe's path of a Worker over a pooler that caches nothing": {
					const mounted = mount({
						modules: [runtimeEndpoints],
						clerk,
						mcp: { tag: "Served", resources: { qti: qtiDeclared }, settings: mcpSettings },
						onCommit: { tag: "None" },
						denWake: { tag: "None" },
						kind: "workers",
						host: {
							pooler:
								c.host === "workers over a pooler that caches nothing" ||
								c.host === "the cache probe's path of a Worker over a pooler that caches nothing"
									? { tag: "Pooled", connectionString: () => unreachableString }
									: {
											tag: "Hyperdrive",
											binding: () => ({ connectionString: unreachableString }),
											deployToken: () => deployToken
										},
							deployment: () => "test"
						}
					})
					const sent = probed
						? new Request("https://edge.example/.well-known/grizzle/cache-probe", {
								method: "POST",
								headers
							})
						: request("https://edge.example")
					const response = yield* Effect.promise(() =>
						mounted.fetch(sent, env, { waitUntil: () => undefined })
					)
					return { status: response.status }
				}
				case "node":
				case "node over HTTP": {
					const node = mount({
						modules: [runtimeEndpoints],
						clerk,
						mcp: { tag: "Served", resources: { qti: qtiDeclared }, settings: mcpSettings },
						onCommit: { tag: "None" },
						denWake: { tag: "None" },
						kind: "node",
						host: { env, ...unreachable, deploymentId: "test", sqlTools: [] }
					})
					yield* fetched(node)
					if (c.host === "node") {
						const response = yield* Effect.promise(() => node.fetch(request("http://127.0.0.1")))
						return { status: response.status }
					}
					const origin = yield* listen(node.fetch, 0)
					const response = yield* HttpClient.execute(
						HttpClientRequest.post(`${origin}${list}`).pipe(
							HttpClientRequest.setHeaders(headers),
							HttpClientRequest.bodyText("{}", "application/json")
						)
					).pipe(Effect.provide(FetchHttpClient.layer), Effect.orDie)
					return { status: response.status }
				}
				case "vercel": {
					const vercel = mount({
						modules: [runtimeEndpoints],
						clerk,
						mcp: { tag: "Served", resources: { qti: qtiDeclared }, settings: mcpSettings },
						onCommit: { tag: "None" },
						denWake: { tag: "None" },
						kind: "vercel",
						host: {
							env,
							...unreachable,
							deploymentId: "test",
							sqlTools: [],
							waitUntil: () => undefined
						}
					})
					yield* fetched(vercel)
					const response = yield* Effect.promise(() => vercel.fetch(request("https://app.example")))
					return { status: response.status }
				}
			}
		})
	)

/** Titles a confirmation form must show verbatim: quotes, a backslash, a control character, astral and combining text. */
export const confirmTitles: ReadonlyArray<string> = [
	"plain",
	'a "quoted" title',
	"back\\slash",
	"tab\tand\nnewline",
	"émoji 🐻 and é",
	"<script>alert(1)</script>",
	""
]

/**
 * Two rounds of the confirmed tool for an item titled `title`: the first round's form message, and the store's item
 * after the second round accepts the same arguments.
 */
export const confirmRoundTrip = (
	title: string
): Effect.Effect<{
	readonly form: Json | undefined
	readonly expected: string
	readonly stored: Item | undefined
}> =>
	Effect.gen(function* () {
		const k = yield* keys
		const store: Store = { items: new Map(), reachable: true }
		const args = item("i_round", title)
		const ask = (request: Effect.Effect<Request>): Effect.Effect<Json> =>
			Effect.gen(function* () {
				const sent = yield* request
				const response = yield* Effect.promise(() =>
					worker(store, endpoints, farFuture, resources)(sent, envOf(k))
				)
				const text = yield* Effect.promise(() => response.text())
				const read = readJson(text)
				return read.tag === "Read" ? read.value : jsonNull
			})
		const first = yield* ask(confirmedCall(args, [])(k))
		yield* ask(confirmedCall(args, accepted(jsonObject([["understood", true]])))(k))
		return {
			form: member(first, "result", "inputRequests", "confirm", "params", "message"),
			expected: `Insert this item?\n\ninsert_item_confirmed: ${writeJson(args)}`,
			stored: store.items.get("i_round")
		}
	})

/** Texts and whether each is a CSP origin as grizzle reads one (apps.ts isCspOrigin). */
export const originCases: ReadonlyArray<{ readonly text: string; readonly origin: boolean }> = [
	{ text: "https://media.example.com", origin: true },
	{ text: "https://a-b.example.co", origin: true },
	{ text: "https://xn--bcher-kva.example", origin: true },
	{ text: "http://media.example.com", origin: false },
	{ text: "https://*.example.com", origin: false },
	{ text: "https://a;script-src.example.com", origin: false },
	{ text: "https://a,b.example.com", origin: false },
	{ text: "https://a'b.example.com", origin: false },
	{ text: "https://a_b.example.com", origin: false },
	{ text: "https://example.com.", origin: false },
	{ text: "https://localhost", origin: false },
	{ text: "https://127.0.0.1", origin: false },
	{ text: "https://0x7f.0.0.1", origin: false },
	{ text: "https://127.0.0.1..", origin: false },
	{ text: "https://-example.com", origin: false },
	{ text: "https://example-.com", origin: false },
	{ text: `https://${Str.repeat(64)("a")}.example.com`, origin: false },
	{ text: "https://example.com:8443", origin: false },
	{ text: "https://example.com/", origin: false },
	{ text: "https://user@example.com", origin: false },
	{ text: "https://[::1]", origin: false },
	{ text: "https://example..com", origin: false }
]

/**
 * The fixture's Clerk configuration as a deployment states it to `mount`, its Organizations none, so reading a caller
 * fetches no attestation.
 */
const fixtureClerk: ClerkConfig<Env> & ClerkApi<Env> = {
	issuer,
	jwtKey: (env) => env.CLERK_JWT_KEY,
	authorizedParties: [appOrigin],
	tokenLifetimeSeconds: farFuture,
	backend: {
		tag: "Api",
		apiUrl: clerkApi.apiUrl,
		secretKey: () => clerkApi.secretKey,
		organizations: []
	}
}

/** What a server action admits (session tokens alone) and what a route an MCP client reaches admits (grants for qti too). */
const sessionsAlone: Admits = { kind: "sessions" }
const qtiGrants: Admits = { kind: "sessionsAndGrants", resource: qtiDeclared }

/** A caller of the deployment that is no endpoint, its bearer as each case makes it and what it admits. */
export const callerCases: ReadonlyArray<{
	readonly name: string
	readonly role: "author" | "reviewer"
	readonly admits: Admits
	readonly token: (k: Keys) => Effect.Effect<string>
	readonly caller:
		| { readonly kind: "principal"; readonly claims: string; readonly sub: string }
		| { readonly kind: "refused"; readonly refusal: string }
}> = [
	{
		name: "an active session of a user_: the author, its claims the token's sub",
		role: "author",
		admits: sessionsAlone,
		token: (k) => sessionToken(activeSession, k.current),
		caller: { kind: "principal", claims: '{"sub":"user_2abc"}', sub: "user_2abc" }
	},
	{
		name: "a session the rotated-from key signed: the author",
		role: "author",
		admits: sessionsAlone,
		token: (k) => sessionToken(activeSession, k.previous),
		caller: { kind: "principal", claims: '{"sub":"user_2abc"}', sub: "user_2abc" }
	},
	{
		name: "a session where grants are admitted too: the author",
		role: "author",
		admits: qtiGrants,
		token: (k) => sessionToken(activeSession, k.current),
		caller: { kind: "principal", claims: '{"sub":"user_2abc"}', sub: "user_2abc" }
	},
	{
		name: "a token no key of the instance signed: unauthenticated",
		role: "author",
		admits: sessionsAlone,
		token: (k) => sessionToken(activeSession, k.stranger),
		caller: { kind: "refused", refusal: "unauthenticated" }
	},
	{
		name: "an ended session: unauthenticated",
		role: "author",
		admits: sessionsAlone,
		token: (k) => sessionToken({ ...activeSession, sts: "ended" }, k.current),
		caller: { kind: "refused", refusal: "unauthenticated" }
	},
	{
		name: "a session whose sub is no user_ id: forbidden, not the author's claims",
		role: "author",
		admits: sessionsAlone,
		token: (k) => sessionToken({ ...activeSession, sub: "org_2abc" }, k.current),
		caller: { kind: "refused", refusal: "forbidden" }
	},
	{
		name: "a grant for qti where grants for qti are admitted: the author, its claims the grant's sub",
		role: "author",
		admits: qtiGrants,
		token: () => Effect.succeed(grants.staff),
		caller: { kind: "principal", claims: '{"sub":"user_2abc"}', sub: "user_2abc" }
	},
	{
		name: "a grant where session tokens alone are admitted: unauthenticated",
		role: "author",
		admits: sessionsAlone,
		token: () => Effect.succeed(grants.staff),
		caller: { kind: "refused", refusal: "unauthenticated" }
	},
	{
		name: "a grant Clerk issued for another resource: unauthenticated",
		role: "author",
		admits: qtiGrants,
		token: () => Effect.succeed(grants.elsewhere),
		caller: { kind: "refused", refusal: "unauthenticated" }
	},
	{
		name: "a bearer of neither kind (a Clerk secret key): unauthenticated, verified by neither",
		role: "author",
		admits: qtiGrants,
		token: () => Effect.succeed(clerkApi.secretKey),
		caller: { kind: "refused", refusal: "unauthenticated" }
	},
	{
		name: "G13: a session token, whose payload holds no Grant client_id, where the role's claims read it: 403 forbidden",
		role: "reviewer",
		admits: qtiGrants,
		token: (k) => sessionToken(activeSession, k.current),
		caller: { kind: "refused", refusal: "forbidden" }
	},
	{
		name: "G13 control: a grant for qti, whose payload holds its client_id, as the same role: the reviewer",
		role: "reviewer",
		admits: qtiGrants,
		token: () => Effect.succeed(grants.staff),
		caller: {
			kind: "principal",
			claims: '{"client":"client_fixture","sub":"user_2abc"}',
			sub: "user_2abc"
		}
	}
]

/**
 * Who `token` names as the author (its principal's claims JSON, and its typed claims' `sub`, decoded once by the edge),
 * read by the edge's one caller reader under the fixture's configuration, its Clerk services provided here, the test's
 * entry point: Web Crypto, and the model of Clerk's Backend API, which holds the fixture's grants.
 */
export const callerAs = (
	role: "author" | "reviewer",
	admits: Admits,
	token: (k: Keys) => Effect.Effect<string>
): Effect.Effect<
	| { readonly kind: "principal"; readonly claims: string; readonly sub: string }
	| { readonly kind: "refused"; readonly refusal: string }
> =>
	Effect.gen(function* () {
		const k = yield* keys
		const text = yield* token(k)
		const services = Layer.merge(clerkCrypto, Layer.succeed(HttpClient.HttpClient, clerkBackend))
		const read = yield* Effect.result(
			role === "author"
				? Effect.map(callerPrincipal(fixtureClerk, envOf(k), author, admits, text), (c) => ({
						claims: c.principal.claims,
						sub: c.claims.sub
					}))
				: Effect.map(callerPrincipal(fixtureClerk, envOf(k), reviewer, admits, text), (c) => ({
						claims: c.principal.claims,
						sub: c.claims.sub
					}))
		).pipe(Effect.provide(services))
		return Result.isSuccess(read)
			? { kind: "principal" as const, claims: read.success.claims, sub: read.success.sub }
			: { kind: "refused" as const, refusal: read.failure.kind }
	})

/** One committed signoff record captured by the elicited-commit fixture. */
interface SignoffCommit {
	readonly id: string
	readonly note: string
	readonly approved: boolean
	readonly tier: string
}

/** One committed zero-field confirmation record captured by the elicited-commit fixture. */
interface BareCommit {
	readonly id: string
	readonly label: string
}

/** What the elicited-commit fixture's update programs committed during a request. */
interface ElicitLedgerStore {
	readonly signoffs: Array<SignoffCommit>
	readonly bare: Array<BareCommit>
}

class ElicitLedger extends Context.Service<ElicitLedger, ElicitLedgerStore>()(
	"@bjornpagen/grizzle-edge/test/edge.fixtures/ElicitLedger"
) {}

const signoffAdmitted: ReadonlyMap<string, R.Verdict> = new Map([
	["Signoff.commit", { tag: "Admitted" }],
	["Signoff.bare", { tag: "Admitted" }]
])

const anyObjectSchema = jsonObject([["type", "object"]])

/** A small MCP module with one multi-field elicited write (`signoff_item`) and one zero-field elicited write (`confirm_bare`). */
const elicitEndpoints: Endpoints<string, ElicitLedger, false> = {
	login: endpoints.login,
	readsAttestation: false,
	http: [],
	mcp: [
		{
			name: "qti",
			description: "Elicited signoff writes.",
			appAccess: "readsAndWrites",
			maxRequestBytes: 4096,
			tools: [
				{
					name: "signoff_item",
					title: "Commit a human-confirmed signoff.",
					call: {
						role: "author",
						readsAttestation: false,
						program: {
							tag: "Write",
							name: "Signoff.commit",
							roles: ["author"],
							expected: [],
							wakes: []
						},
						inputSchema: anyObjectSchema,
						outputSchema: anyObjectSchema,
						maxBodyBytes: 512,
						authorize: (payload) => {
							const claims = author.claims(payload)
							if (claims.tag === "InputRefused") {
								return claims
							}
							return {
								tag: "Encoded",
								value: {
									viewerHash: "viewer_signoff",
									admitted: Effect.succeed(signoffAdmitted),
									input: (json) => {
										if (!isObject(json)) {
											return { tag: "InputRefused", fault: { path: [], fault: "is no object" } }
										}
										const id = json.members.get("id")
										if (typeof id !== "string" || !Str.startsWith("i_")(id)) {
											return { tag: "InputRefused", fault: { path: ["id"], fault: "is no i_ id" } }
										}
										const note = json.members.get("note")
										if (typeof note !== "string") {
											return {
												tag: "InputRefused",
												fault: { path: ["note"], fault: "is no text" }
											}
										}
										const approved = json.members.get("approved")
										if (typeof approved !== "boolean") {
											return {
												tag: "InputRefused",
												fault: { path: ["approved"], fault: "is no boolean" }
											}
										}
										const tier = json.members.get("tier")
										if (tier !== "standard" && tier !== "urgent") {
											return {
												tag: "InputRefused",
												fault: { path: ["tier"], fault: "is no tier" }
											}
										}
										return {
											tag: "Encoded",
											value: {
												run: Effect.gen(function* () {
													const ledger = yield* ElicitLedger
													ledger.signoffs.push({ id, note, approved, tier })
													return jsonObject([
														["id", id],
														["note", note],
														["approved", approved],
														["tier", tier]
													])
												})
											}
										}
									}
								}
							}
						}
					},
					ui: { kind: "none" },
					confirm: {
						kind: "elicit",
						message: "Approve this signoff?",
						fields: [
							{
								kind: "text",
								name: "note",
								title: "Signoff note",
								description: "Reviewer signoff note."
							},
							{
								kind: "boolean",
								name: "approved",
								title: "Approved",
								description: "Confirm signoff approval."
							},
							{
								kind: "choice",
								name: "tier",
								title: "Release tier",
								description: "Target release tier.",
								options: [
									{ value: "standard", title: "Standard" },
									{ value: "urgent", title: "Urgent" }
								]
							}
						]
					}
				},
				{
					name: "confirm_bare",
					title: "Commit a confirmation with zero fields.",
					call: {
						role: "author",
						readsAttestation: false,
						program: {
							tag: "Write",
							name: "Signoff.bare",
							roles: ["author"],
							expected: [],
							wakes: []
						},
						inputSchema: anyObjectSchema,
						outputSchema: anyObjectSchema,
						maxBodyBytes: 512,
						authorize: (payload) => {
							const claims = author.claims(payload)
							if (claims.tag === "InputRefused") {
								return claims
							}
							return {
								tag: "Encoded",
								value: {
									viewerHash: "viewer_signoff_label",
									admitted: Effect.succeed(signoffAdmitted),
									input: (json) => {
										if (!isObject(json)) {
											return { tag: "InputRefused", fault: { path: [], fault: "is no object" } }
										}
										const id = json.members.get("id")
										if (typeof id !== "string" || !Str.startsWith("i_")(id)) {
											return { tag: "InputRefused", fault: { path: ["id"], fault: "is no i_ id" } }
										}
										const label = json.members.get("label")
										if (typeof label !== "string") {
											return {
												tag: "InputRefused",
												fault: { path: ["label"], fault: "is no text" }
											}
										}
										return {
											tag: "Encoded",
											value: {
												run: Effect.gen(function* () {
													const ledger = yield* ElicitLedger
													ledger.bare.push({ id, label })
													return jsonObject([
														["id", id],
														["label", label]
													])
												})
											}
										}
									}
								}
							}
						}
					},
					ui: { kind: "none" },
					confirm: {
						kind: "elicit",
						message: "Commit bare write?",
						fields: []
					}
				}
			],
			sqlTools: [],
			resources: [
				{
					kind: "text",
					name: "guide",
					text: "Signoff guide."
				}
			]
		}
	]
}

const elicitCall = (
	name: "signoff_item" | "confirm_bare",
	args: Json,
	confirm: ReadonlyArray<readonly [string, Json]>
) =>
	formClient(
		"tools/call",
		[
			["name", name],
			["arguments", args],
			...(confirm.length === 0
				? []
				: [["inputResponses", jsonObject([["confirm", jsonObject(confirm)]])] as const])
		],
		asIs
	)

/** Outcome observed from one elicited-commit case. */
interface ElicitCommitAnswer {
	readonly status: number
	readonly json: Json
	readonly signoffs: ReadonlyArray<SignoffCommit>
	readonly bare: ReadonlyArray<BareCommit>
}

/** One test case of human-entered field merging, validation and upgrade refusal for elicited tools. */
interface ElicitCommitCase {
	readonly name: string
	readonly request: (k: Keys) => Effect.Effect<Request>
	readonly status: number
	readonly holds: (answer: ElicitCommitAnswer) => boolean
	readonly expects: string
}

const hasUpgradeGuidance = (json: Json): boolean => {
	const text = member(json, "error", "message")
	return (
		typeof text === "string" &&
		Str.includes("upgrade")(Str.toLowerCase(text)) &&
		Str.includes("Claude Code")(text) &&
		Str.includes("Claude UI")(text) &&
		Str.includes("form elicitation")(text)
	)
}

const hasPrivateNoCache = (json: Json): boolean =>
	numberIs(member(json, "result", "ttlMs"), 0) && member(json, "result", "cacheScope") === "private"

export const elicitCommitCases: ReadonlyArray<ElicitCommitCase> = [
	{
		name: "accept overwrites spoofed text, boolean and choice fields with human-entered values",
		request: elicitCall(
			"signoff_item",
			jsonObject([
				["id", "i_1"],
				["note", "Claude spoofed"],
				["approved", false],
				["tier", "urgent"]
			]),
			accepted(
				jsonObject([
					["note", "Human-approved after review"],
					["approved", true],
					["tier", "standard"]
				])
			)
		),
		status: 200,
		holds: (a) => {
			const [first] = a.signoffs
			if (first === undefined) {
				return false
			}
			return (
				member(a.json, "result", "isError") === false &&
				member(a.json, "result", "structuredContent", "note") === "Human-approved after review" &&
				a.signoffs.length === 1 &&
				first.id === "i_1" &&
				first.note === "Human-approved after review" &&
				first.approved &&
				first.tier === "standard"
			)
		},
		expects: "committed signoff carries human-entered note, approved and tier (not spoofed values)"
	},
	{
		name: "round one succeeds when caller omits elicited fields",
		request: elicitCall("signoff_item", jsonObject([["id", "i_2"]]), []),
		status: 200,
		holds: (a) =>
			member(a.json, "result", "resultType") === "input_required" && a.signoffs.length === 0,
		expects: "input_required without running the write"
	},
	{
		name: "round one refuses invalid non-elicited field even when elicited fields are omitted",
		request: elicitCall("signoff_item", jsonObject([["id", "bad_id"]]), []),
		status: 200,
		holds: (a) =>
			member(a.json, "result", "isError") === true &&
			member(a.json, "result", "structuredContent", "_tag") === "InputRefused" &&
			a.signoffs.length === 0,
		expects: "InputRefused before prompting and nothing committed"
	},
	{
		name: "accept merges human-entered fields when caller omitted them in arguments",
		request: elicitCall(
			"signoff_item",
			jsonObject([["id", "i_2"]]),
			accepted(
				jsonObject([
					["note", "Human-entered note"],
					["approved", true],
					["tier", "urgent"]
				])
			)
		),
		status: 200,
		holds: (a) => {
			const [first] = a.signoffs
			if (first === undefined) {
				return false
			}
			return (
				member(a.json, "result", "isError") === false &&
				a.signoffs.length === 1 &&
				first.id === "i_2" &&
				first.note === "Human-entered note" &&
				first.approved &&
				first.tier === "urgent"
			)
		},
		expects: "committed signoff merges human-entered fields over omitted arguments"
	},
	{
		name: "accept with missing elicited field returns Unconfirmed content and never runs",
		request: elicitCall(
			"signoff_item",
			jsonObject([
				["id", "i_3"],
				["note", "Claude spoofed"],
				["approved", true],
				["tier", "standard"]
			]),
			accepted(
				jsonObject([
					["note", "Human-approved after review"],
					["approved", true]
				])
			)
		),
		status: 200,
		holds: (a) =>
			member(a.json, "result", "isError") === true &&
			member(a.json, "result", "structuredContent", "_tag") === "Unconfirmed" &&
			member(a.json, "result", "structuredContent", "why") === "content" &&
			a.signoffs.length === 0,
		expects: "Unconfirmed content and zero committed writes"
	},
	{
		name: "accept with invalid choice value returns Unconfirmed content and never runs",
		request: elicitCall(
			"signoff_item",
			jsonObject([["id", "i_3"]]),
			accepted(
				jsonObject([
					["note", "Human note"],
					["approved", true],
					["tier", "not-an-option"]
				])
			)
		),
		status: 200,
		holds: (a) =>
			member(a.json, "result", "isError") === true &&
			member(a.json, "result", "structuredContent", "_tag") === "Unconfirmed" &&
			member(a.json, "result", "structuredContent", "why") === "content" &&
			a.signoffs.length === 0,
		expects: "Unconfirmed content and zero committed writes"
	},
	{
		name: "accept with extra undeclared field returns Unconfirmed content and never runs",
		request: elicitCall(
			"signoff_item",
			jsonObject([["id", "i_safe"]]),
			accepted(
				jsonObject([
					["id", "i_injected"],
					["note", "Human note"],
					["approved", true],
					["tier", "standard"]
				])
			)
		),
		status: 200,
		holds: (a) =>
			member(a.json, "result", "isError") === true &&
			member(a.json, "result", "structuredContent", "_tag") === "Unconfirmed" &&
			member(a.json, "result", "structuredContent", "why") === "content" &&
			a.signoffs.length === 0,
		expects: "Unconfirmed content and zero committed writes"
	},
	{
		name: "zero-field elicit round one asks input_required",
		request: elicitCall(
			"confirm_bare",
			jsonObject([
				["id", "i_bare"],
				["label", "keep"]
			]),
			[]
		),
		status: 200,
		holds: (a) =>
			member(a.json, "result", "resultType") === "input_required" && a.bare.length === 0,
		expects: "input_required and zero committed writes"
	},
	{
		name: "zero-field elicit accept runs with caller arguments unchanged",
		request: elicitCall(
			"confirm_bare",
			jsonObject([
				["id", "i_bare"],
				["label", "keep"]
			]),
			accepted(jsonObject([]))
		),
		status: 200,
		holds: (a) => {
			const [first] = a.bare
			if (first === undefined) {
				return false
			}
			return (
				member(a.json, "result", "isError") === false &&
				a.bare.length === 1 &&
				first.id === "i_bare" &&
				first.label === "keep"
			)
		},
		expects: "committed bare write with original arguments"
	},
	{
		name: "zero-field elicit accept with omitted content runs with caller arguments unchanged",
		request: elicitCall(
			"confirm_bare",
			jsonObject([
				["id", "i_bare"],
				["label", "keep"]
			]),
			[["action", "accept"]]
		),
		status: 200,
		holds: (a) => {
			const [first] = a.bare
			if (first === undefined) {
				return false
			}
			return (
				member(a.json, "result", "isError") === false &&
				a.bare.length === 1 &&
				first.id === "i_bare" &&
				first.label === "keep"
			)
		},
		expects: "committed bare write when accept omits optional content"
	},
	{
		name: "multi-field elicit accept with omitted content returns Unconfirmed content and never runs",
		request: elicitCall("signoff_item", jsonObject([["id", "i_3"]]), [["action", "accept"]]),
		status: 200,
		holds: (a) =>
			member(a.json, "result", "isError") === true &&
			member(a.json, "result", "structuredContent", "_tag") === "Unconfirmed" &&
			member(a.json, "result", "structuredContent", "why") === "content" &&
			a.signoffs.length === 0,
		expects: "Unconfirmed content and zero committed writes"
	},
	{
		name: "2026-07-28 server/discover includes ttlMs 0 and cacheScope private",
		request: modern("server/discover", [], asIs),
		status: 200,
		holds: (a) => hasPrivateNoCache(a.json),
		expects: "ttlMs 0 and cacheScope private on server/discover"
	},
	{
		name: "2026-07-28 tools/list includes ttlMs 0 and cacheScope private",
		request: modern("tools/list", [], asIs),
		status: 200,
		holds: (a) => hasPrivateNoCache(a.json),
		expects: "ttlMs 0 and cacheScope private on tools/list"
	},
	{
		name: "2026-07-28 resources/list includes ttlMs 0 and cacheScope private",
		request: modern("resources/list", [], asIs),
		status: 200,
		holds: (a) => hasPrivateNoCache(a.json),
		expects: "ttlMs 0 and cacheScope private on resources/list"
	},
	{
		name: "2026-07-28 resources/read includes ttlMs 0 and cacheScope private",
		request: modern("resources/read", [["uri", "grizzle://web/guide"]], asIs),
		status: 200,
		holds: (a) => hasPrivateNoCache(a.json),
		expects: "ttlMs 0 and cacheScope private on resources/read"
	},
	{
		name: "2025 tools/list omits ttlMs and cacheScope",
		request: raw(
			[
				["id", jsonNumber("10")],
				["method", "tools/list"]
			],
			[["mcp-protocol-version", "2025-11-25"]]
		),
		status: 200,
		holds: (a) =>
			member(a.json, "result", "ttlMs") === undefined &&
			member(a.json, "result", "cacheScope") === undefined,
		expects: "no ttlMs or cacheScope on 2025 tools/list"
	},
	{
		name: "zero-field elicit accept with unexpected content returns Unconfirmed content",
		request: elicitCall(
			"confirm_bare",
			jsonObject([
				["id", "i_bare"],
				["label", "keep"]
			]),
			accepted(jsonObject([["label", "injected"]]))
		),
		status: 200,
		holds: (a) =>
			member(a.json, "result", "isError") === true &&
			member(a.json, "result", "structuredContent", "_tag") === "Unconfirmed" &&
			member(a.json, "result", "structuredContent", "why") === "content" &&
			a.bare.length === 0,
		expects: "Unconfirmed content and zero committed writes"
	},
	{
		name: "modern client without form elicitation gets -32021 with client upgrade guidance",
		request: modern(
			"tools/call",
			[
				["name", "signoff_item"],
				["arguments", jsonObject([["id", "i_4"]])]
			],
			asIs
		),
		status: 400,
		holds: (a) => rpcCode(-32021)(a.json) && hasUpgradeGuidance(a.json) && a.signoffs.length === 0,
		expects: "-32021 with Claude Code / Claude UI upgrade guidance and nothing committed"
	},
	{
		name: "2025 client calling elicited tool gets -32021 with client upgrade guidance",
		request: raw(
			[
				["id", jsonNumber("9")],
				["method", "tools/call"],
				[
					"params",
					jsonObject([
						["name", "signoff_item"],
						["arguments", jsonObject([["id", "i_4"]])]
					])
				]
			],
			[["mcp-protocol-version", "2025-11-25"]]
		),
		status: 200,
		holds: (a) => rpcCode(-32021)(a.json) && hasUpgradeGuidance(a.json) && a.signoffs.length === 0,
		expects: "-32021 with Claude Code / Claude UI upgrade guidance and nothing committed"
	}
]

/** Runs one elicited-commit case against a fresh ledger and returns the response and committed records. */
export const elicitCommitRun = (c: ElicitCommitCase): Effect.Effect<ElicitCommitAnswer> =>
	Effect.gen(function* () {
		const k = yield* keys
		const env = envOf(k)
		const ledger: ElicitLedgerStore = { signoffs: [], bare: [] }
		const sent = yield* c.request(k)
		const response = yield* Effect.promise(() =>
			handlerOf<ElicitLedger | Signature.Signature | HttpClient.HttpClient>(
				[elicitEndpoints],
				{},
				resources
			)(sent, {
				sessions: clerkSessions({
					keys: {
						issuer,
						pem: env.CLERK_JWT_KEY,
						authorizedParties: [appOrigin],
						tokenLifetimeSeconds: farFuture
					},
					backend: { tag: "Api", ...clerkApi, organizations: [staffOrganization] }
				}),
				authorizedParties: [appOrigin],
				provide: (self, slaMillis) =>
					providing(
						Layer.mergeAll(
							clerkCrypto,
							Layer.succeed(HttpClient.HttpClient, clerkBackend),
							Layer.succeed(ElicitLedger, ledger),
							R.noSqlTools
						)
					)(self.pipe(R.Deadline.within(Duration.millis(slaMillis)))),
				onCommit: { tag: "None" }
			})
		)
		const text = yield* Effect.promise(() => response.text())
		const read = readJson(text)
		const json =
			text === ""
				? jsonNull
				: read.tag === "Read"
					? read.value
					: yield* Effect.die(`no JSON answer: ${text}`)
		return {
			status: response.status,
			json,
			signoffs: ledger.signoffs,
			bare: ledger.bare
		}
	})

/**
 * The fixture's Clerk configuration with `staffOrganization` configured for attestation: the same config every
 * production surface shares (token-only roles and attested roles alike).
 */
const staffClerk: ClerkConfig<Env> & ClerkApi<Env> = {
	...fixtureClerk,
	backend: { ...fixtureClerk.backend, organizations: [staffOrganization] }
}

/**
 * The fixture's Clerk configuration as a deployment whose callers are session tokens alone states it: no Backend API,
 * so no secret key and no Organization.
 */
const sessionOnlyClerk: ClerkConfig<Env> = {
	issuer,
	jwtKey: (env) => env.CLERK_JWT_KEY,
	authorizedParties: [appOrigin],
	tokenLifetimeSeconds: farFuture,
	backend: { tag: "None" }
}

/** A deployment's Clerk configuration: one attesting `staffOrganization` (`staff`), or one reaching no Backend API. */
export type ClerkConfiguration = "staff" | "sessionOnly"

/** A Clerk configuration's Backend API part as a deployment states it, less its secret key: its reads, or none. */
export type StatedBackend =
	| {
			readonly tag: "Api"
			readonly apiUrl: string
			readonly organizations: ReadonlyArray<string>
	  }
	| { readonly tag: "None" }

/** The fixture's Clerk configuration, its Backend API part as `stated`. */
export const clerkStating = (stated: StatedBackend): ClerkConfig<Env> => ({
	...sessionOnlyClerk,
	backend: stated.tag === "None" ? stated : { ...stated, secretKey: () => clerkApi.secretKey }
})

/** A minimal attested endpoints module (readsAttestation: true, no MCP) for testing mount-time backend checks. */
export const attestedModuleFixture: Endpoints<"web", Query<"web">, true> = {
	...runtimeEndpoints,
	readsAttestation: true,
	http: Arr.map(runtimeEndpoints.http, (ep) => ({ ...ep, readsAttestation: true })),
	mcp: []
}

/** A minimal token-only endpoints module (readsAttestation: false, no MCP) for testing mount-time backend checks. */
export const tokenOnlyModuleFixture: Endpoints<"web", Query<"web">, false> = {
	...runtimeEndpoints,
	mcp: []
}

/**
 * Whether a Worker's mount throws, of a module that lists no MCP endpoint (attested when `readsAttestation` is true,
 * token-only otherwise), stating none served, on the fixture's Clerk configuration stating `stated`.
 */
export const unservedMountRefused = (stated: StatedBackend, readsAttestation: boolean): boolean => {
	try {
		if (readsAttestation) {
			const clerk = clerkStating(stated)
			if (clerk.backend.tag === "Api") {
				mount({
					modules: [attestedModuleFixture],
					clerk: { ...clerk, backend: clerk.backend },
					mcp: { tag: "Unserved" },
					onCommit: { tag: "None" },
					denWake: { tag: "None" },
					kind: "workers",
					host: {
						pooler: { tag: "Pooled", connectionString: () => unreachableString },
						deployment: () => "test"
					}
				})
				return false
			}
			Result.getOrThrowWith(
				backendFault(clerk, { tag: "Unserved" }, [attestedModuleFixture]),
				(fault) => new Error(`grizzle-edge: the Clerk configuration: ${fault}`)
			)
			return false
		}
		mount({
			modules: [tokenOnlyModuleFixture],
			clerk: clerkStating(stated),
			mcp: { tag: "Unserved" },
			onCommit: { tag: "None" },
			denWake: { tag: "None" },
			kind: "workers",
			host: {
				pooler: { tag: "Pooled", connectionString: () => unreachableString },
				deployment: () => "test"
			}
		})
		return false
	} catch {
		return true
	}
}

/** A signed active Clerk session token for `sub`, optionally holding extra JWT claims (such as forged `attested`). */
export const signedSessionToken = (
	sub: string,
	extra: ReadonlyArray<readonly [string, Json]>
): Effect.Effect<string> =>
	Effect.flatMap(keys, (k) =>
		signedText(
			writeJson(
				jsonObject([
					["azp", appOrigin],
					["exp", jsonNumber(String(farFuture))],
					["iat", jsonNumber("0")],
					["iss", issuer],
					["nbf", jsonNumber("0")],
					["sid", "sess_2abc"],
					["sts", "active"],
					["sub", sub],
					["v", jsonNumber("2")],
					...extra
				])
			),
			k.current
		)
	)

/**
 * Runs `callerPrincipal`, admitting session tokens alone, under `staffClerk` (`organizations: [staffOrganization]`)
 * against the supplied `client`, for any role (token-only or attested).
 */
export const callerPrincipalWithStaffClient = <
	L extends string,
	Name extends string,
	C,
	Attested extends boolean
>(
	role: R.Role<L, Name, C, Attested>,
	token: string,
	client: HttpClient.HttpClient
): Effect.Effect<Result.Result<Caller<L, Name, C>, RequestRefused>> =>
	Effect.gen(function* () {
		const k = yield* keys
		const services = Layer.merge(clerkCrypto, Layer.succeed(HttpClient.HttpClient, client))
		return yield* Effect.result(
			callerPrincipal(staffClerk, envOf(k), role, { kind: "sessions" }, token)
		).pipe(Effect.provide(services))
	})

/**
 * Runs `callerPrincipal`, admitting session tokens alone, under `sessionOnlyClerk` (`backend: None`) against the
 * supplied `client`, for a token-only role (`readsAttestation: false`).
 */
export const callerPrincipalWithSessionOnlyClient = <L extends string, Name extends string, C>(
	role: R.Role<L, Name, C, false>,
	token: string,
	client: HttpClient.HttpClient
): Effect.Effect<Result.Result<Caller<L, Name, C>, RequestRefused>> =>
	Effect.gen(function* () {
		const k = yield* keys
		const services = Layer.merge(clerkCrypto, Layer.succeed(HttpClient.HttpClient, client))
		return yield* Effect.result(
			callerPrincipal(sessionOnlyClerk, envOf(k), role, { kind: "sessions" }, token)
		).pipe(Effect.provide(services))
	})

/**
 * Mounts one HTTP endpoint (`POST /web/read`) authorized by `role` under `configuration` (`organizations:
 * [staffOrganization]`, or no Backend API) and sends a bearer-authenticated request using `client` as Clerk's Backend
 * API.
 */
export const httpEndpointWithClient = <
	L extends string,
	Name extends string,
	C,
	Attested extends boolean
>(
	configuration: ClerkConfiguration,
	role: R.Role<L, Name, C, Attested>,
	token: string,
	client: HttpClient.HttpClient
): Effect.Effect<{ readonly status: number; readonly text: string }> =>
	Effect.gen(function* () {
		const k = yield* keys
		const env = envOf(k)
		const singleEndpointModule: Endpoints<string, never, Attested> = {
			login: endpoints.login,
			readsAttestation: role.readsAttestation,
			http: [
				{
					method: "POST",
					path: "/web/read",
					role: role.name,
					readsAttestation: role.readsAttestation,
					program: { tag: "Read", name: "Item.read", roles: [role.name] },
					segments: [
						{ kind: "literal", text: "web" },
						{ kind: "literal", text: "read" }
					],
					query: [],
					status: 200,
					body: "json",
					cache: { kind: "noStore" },
					ifMatch: { kind: "none" },
					inputSchema: anyObjectSchema,
					outputSchema: anyObjectSchema,
					maxBodyBytes: 64,
					authorize: (payload) => {
						const decoded = callerOf(role, payload)
						return decoded.tag === "InputRefused"
							? decoded
							: {
									tag: "Encoded",
									value: {
										viewerHash: "viewer_read",
										admitted: Effect.succeed(new Map([["Item.read", { tag: "Admitted" }]])),
										input: () => ({
											tag: "Encoded",
											value: {
												run: Effect.succeed(
													jsonObject([["claims", decoded.value.principal.claims]])
												)
											}
										})
									}
								}
					}
				}
			],
			mcp: []
		}
		const handler = handlerOf<Signature.Signature | HttpClient.HttpClient>(
			[singleEndpointModule],
			{},
			{ authorizationServer: issuer, endpoints: {} }
		)
		const response = yield* Effect.promise(() =>
			handler(post("/web/read", "{}", [bearer(token)]), {
				sessions: clerkSessions(
					fixtureSources(
						env.CLERK_JWT_KEY,
						configuration === "staff"
							? { tag: "Api", secretKey: clerkApi.secretKey }
							: { tag: "None" }
					)
				),
				authorizedParties: [appOrigin],
				provide: (self, slaMillis) =>
					providing(
						Layer.mergeAll(clerkCrypto, Layer.succeed(HttpClient.HttpClient, client), R.noSqlTools)
					)(self.pipe(R.Deadline.within(Duration.millis(slaMillis)))),
				onCommit: { tag: "None" }
			})
		)
		const text = yield* Effect.promise(() => response.text())
		return { status: response.status, text }
	})

/**
 * Runs `sessionDecode` directly against `role` under `sessionOnlyClerk` (`backend: None`), returning whether it
 * returned a decoded/refused `Result` or died with a configuration defect (when `role` reads `attested` under `None`).
 */
export const sessionDecodeExitWithClient = <
	L extends string,
	Name extends string,
	C,
	Attested extends boolean
>(
	role: R.Role<L, Name, C, Attested>,
	token: string,
	client: HttpClient.HttpClient
): Effect.Effect<
	| { readonly kind: "ok"; readonly claims: string }
	| { readonly kind: "refused"; readonly refusal: RequestRefused["kind"] }
	| { readonly kind: "defect" }
> =>
	Effect.gen(function* () {
		const k = yield* keys
		const env = envOf(k)
		const services = Layer.merge(clerkCrypto, Layer.succeed(HttpClient.HttpClient, client))
		const exit = yield* Effect.exit(
			sessionDecode(fixtureSources(env.CLERK_JWT_KEY, { tag: "None" }), token, (payload) =>
				callerOf(role, payload)
			).pipe(Effect.provide(services))
		)
		if (exit._tag === "Failure") {
			if (Arr.some(exit.cause.reasons, (r) => r._tag === "Die")) {
				return { kind: "defect" as const }
			}
			const fail = Arr.findFirst(exit.cause.reasons, (r) => r._tag === "Fail")
			return fail._tag === "Some"
				? { kind: "refused" as const, refusal: fail.value.error.kind }
				: { kind: "defect" as const }
		}
		return exit.value.tag === "Encoded"
			? { kind: "ok" as const, claims: exit.value.value.principal.claims }
			: { kind: "refused" as const, refusal: "forbidden" as const }
	})

/**
 * A direct call of a mounted Worker (mount.ts Direct): a request, the session whose token is verified via
 * `direct.verify`, whether the session comes from the same mount or another mount (cross-mount refusal), the status
 * and matched route it must answer, and whether the Worker's `fetch` answers the same request alike.
 */
interface DirectCase {
	readonly name: string
	readonly request: Request
	readonly session: SessionClaims
	readonly crossMount: boolean
	readonly status: number
	readonly route: DirectRoute
	readonly asFetch: boolean
}

const listRoute: DirectRoute = {
	tag: "Matched",
	method: "POST",
	path: list,
	role: "author",
	program: "Item.list"
}

const unmatchedRoute: DirectRoute = { tag: "Unmatched" }

export const directCases: ReadonlyArray<DirectCase> = [
	{
		name: "a verified caller's read, the database unreachable",
		request: post(list, "{}", []),
		session: activeSession,
		crossMount: false,
		status: 503,
		route: listRoute,
		asFetch: true
	},
	{
		name: "a verified caller whose claims are not the role's",
		request: post(list, "{}", []),
		session: { ...activeSession, sub: "org_2abc" },
		crossMount: false,
		status: 403,
		route: listRoute,
		asFetch: true
	},
	{
		name: "a path no endpoint is at",
		request: post("/web/author/Item.drop", "{}", []),
		session: activeSession,
		crossMount: false,
		status: 404,
		route: unmatchedRoute,
		asFetch: true
	},
	{
		name: "a GET of an endpoint",
		request: new Request(at(list)),
		session: activeSession,
		crossMount: false,
		status: 405,
		route: unmatchedRoute,
		asFetch: true
	},
	{
		name: "a body that is no JSON",
		request: post(list, "{", []),
		session: activeSession,
		crossMount: false,
		status: 400,
		route: listRoute,
		asFetch: true
	},
	{
		name: "an MCP endpoint's path: its caller is a grant, never a session",
		request: post("/mcp/qti", "{}", [["accept", "application/json, text/event-stream"]]),
		session: activeSession,
		crossMount: false,
		status: 401,
		route: unmatchedRoute,
		asFetch: false
	},
	{
		name: "a VerifiedSession minted by another mount is refused unauthenticated",
		request: post(list, "{}", []),
		session: activeSession,
		crossMount: true,
		status: 401,
		route: listRoute,
		asFetch: false
	}
]

/** An answer's status and its body's text. */
interface Answered {
	readonly status: number
	readonly text: string
}

/**
 * What a mounted Worker answers `c` with, its runtime the real one over a database nothing listens for: `direct`, its
 * direct call's answer written as a response (with `route` beside it), its caller a `VerifiedSession` minted by
 * `direct.verify` (on the same mount, or on a second mount when `c.crossMount` is true); `callerOutcome`, the result of
 * `direct.caller(verified, author)`; `sessionMeta`, the verified session's subject and expiration; and `fetched`, its
 * `fetch`'s answer to the same request sent by that session's token.
 */
export const directAnswer = (
	c: DirectCase
): Effect.Effect<{
	readonly direct: Answered
	readonly route: DirectRoute
	readonly fetched: Answered
	readonly sessionMeta: { readonly subject: string; readonly expiresAtSeconds: number }
	readonly callerOutcome:
		| { readonly kind: "ok"; readonly sub: string }
		| { readonly kind: "refused"; readonly refusal: RequestRefused["kind"] }
}> =>
	Effect.gen(function* () {
		const { clerk, env } = yield* mountCaller
		const token = yield* sessionToken(c.session, (yield* keys).current)
		const mountWorker = () =>
			mount({
				modules: [runtimeEndpoints],
				clerk,
				mcp: { tag: "Served", resources: { qti: qtiDeclared }, settings: mcpSettings },
				onCommit: { tag: "None" },
				denWake: { tag: "None" },
				kind: "workers",
				host: {
					pooler: { tag: "Pooled", connectionString: () => unreachableString },
					deployment: () => "test"
				}
			})
		const mounted = mountWorker()
		const mintingMount = c.crossMount ? mountWorker() : mounted
		const context = { waitUntil: () => undefined }
		const written = (response: Response): Effect.Effect<Answered> =>
			Effect.map(
				Effect.promise(() => response.text()),
				(text) => ({ status: response.status, text })
			)
		const sent = c.request.clone()
		const [name, value] = bearer(token)
		sent.headers.set(name, value)
		const verified = yield* mintingMount.direct(env, context).verify(sent).pipe(Effect.orDie)
		const callerResult = yield* Effect.result(mounted.direct(env, context).caller(verified, author))
		const callerOutcome = Result.isSuccess(callerResult)
			? { kind: "ok" as const, sub: callerResult.success.claims.sub }
			: { kind: "refused" as const, refusal: callerResult.failure.kind }
		const answer = yield* mounted.direct(env, context).call(c.request.clone(), verified)
		return {
			direct: yield* written(webResponse(answer)),
			route: answer.route,
			fetched: yield* written(yield* Effect.promise(() => mounted.fetch(sent, env, context))),
			sessionMeta: { subject: verified.subject, expiresAtSeconds: verified.expiresAtSeconds },
			callerOutcome
		}
	})
