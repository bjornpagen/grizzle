/** What edge.test.ts reads: Clerk test tokens, a model of the runtime, a mounted Worker, and the requests it is sent. */

import * as R from "@bjornpagen/grizzle-run"
import {
	isArray,
	isObject,
	type Json,
	jsonArray,
	jsonNull,
	jsonNumber,
	jsonObject,
	readJson,
	safeInteger,
	writeJson
} from "@bjornpagen/grizzle-text/json"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { Array as Arr, Context, Effect, Layer, Order, Redacted, String as Str } from "effect"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import {
	Array as Arr,
	Context,
	Duration,
	Effect,
	Layer,
	Option,
	Order,
	Redacted,
	Result,
	String as Str
} from "effect"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import type { Signature } from "effect/crypto"
import { FetchHttpClient, HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http"
import { Jwk, Jws } from "effect/jose"
import {
	author,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	reviewer,
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	reviewer,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	reviewer,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	reviewer,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	encodedEmpty,
	endpointsOver,
	insertedJson,
	insertItem,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	itemKeyJson,
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	itemKeyJson,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	itemKeyJson,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	itemKeyJson,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	type Item,
	itemOf,
	listItems,
	listJson,
	type Runs
} from "#edge-test/qti.endpoints.ts"
import { authorize, type Query } from "#edge/authorize.ts"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { clerkCrypto } from "#edge/clerk.ts"
import type { Endpoints } from "#edge/generated.ts"
import { handlerOf, providing } from "#edge/host.ts"
import { kept } from "#edge/kept.ts"
import { mount, type Mounted } from "#edge/mount.ts"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { type ClerkConfig, clerkCrypto } from "#edge/clerk.ts"
import type { Endpoints } from "#edge/generated.ts"
import { handlerOf, providing } from "#edge/host.ts"
import { kept } from "#edge/kept.ts"
import { type Admits, callerPrincipal, mount, type Mounted } from "#edge/mount.ts"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import type { McpResources, ResourceDeclaration } from "#edge/oauth/resource.ts"
import { serveOracle } from "#edge/oracle.ts"
import type { Hyperdrive } from "#edge/runtime.ts"
import { clerkSessions } from "#edge/sessions.ts"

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
	readonly expiration: { readonly kind: "at"; readonly millis: number } | { readonly kind: "never" }
	readonly act: boolean
}

const staffGrant: HeldGrant = {
	subject: "user_2abc",
	aud: [qtiResource],
	scopes: ["profile", "email", "offline_access"],
	revoked: false,
	expired: false,
	expiration: { kind: "at", millis: farFuture * 1000 },
	act: false
}

/** A held grant as `POST /v1/oauth_applications/access_tokens/verify` answers it (Clerk's IdPOAuthAccessToken). */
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
		["expiration", g.expiration.kind === "at" ? jsonNumber(String(g.expiration.millis)) : jsonNull],
		...(g.act ? [["act", jsonObject([["sub", "client_other"]])] as const] : []),
		["created_at", jsonNumber("0")],
		["updated_at", jsonNumber("0")]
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
			[grants.lapsed, { ...staffGrant, expiration: { kind: "at", millis: 1000 } }],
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
}

const activeSession: SessionClaims = {
	iss: issuer,
	sub: "user_2abc",
	azp: appOrigin,
	sts: "active",
	iat: 0,
	nbf: 0,
	exp: farFuture
}

const sessionPayload = (session: SessionClaims): string =>
	writeJson(
		jsonObject([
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
	)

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				return yield* R.refused("Item.key", { tag: "Confirmed", keys: [item.id] })
=======
				return yield* R.refused("Item.key", [{ id: item.id }], itemKeyJson)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
				return yield* R.refused("Item.key", [{ id: item.id }], itemKeyJson)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				return yield* R.refused("Item.key", [{ id: item.id }], itemKeyJson)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				return yield* R.refused("Item.key", [{ id: item.id }], itemKeyJson)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export const endpoints: Endpoints<ModelDb> = endpointsOver(modelRuns)
=======
export const endpoints: Endpoints<string, ModelDb> = endpointsOver(modelRuns)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
export const endpoints: Endpoints<string, ModelDb> = endpointsOver(modelRuns)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
export const endpoints: Endpoints<string, ModelDb> = endpointsOver(modelRuns)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
export const endpoints: Endpoints<string, ModelDb> = endpointsOver(modelRuns)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** The Worker's environment: Clerk's key secret holding the instance's current and previous keys, and Hyperdrive. */
interface Env {
	readonly CLERK_JWT_KEY: string
	readonly HYPERDRIVE: Hyperdrive
}

/** The deploy-time settings the fixture's app names: its media origin. */
const mcpSettings = { MEDIA_ORIGIN: "https://media.example.com" } as const

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** A host serving `module` as a production mount does (Clerk's sessions), over the model's store. */
const worker =
	(store: Store, module: Endpoints<ModelDb>, lifetime: number) =>
	(request: Request, env: Env): Promise<Response> =>
		handlerOf<ModelDb | Signature.Signature | HttpClient.HttpClient>(
			module,
			mcpSettings,
			resources
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A host serving `module` as a production mount does (Clerk's sessions), over the model's store, its MCP endpoints the protected resources `declared` states. */
const worker =
	(store: Store, module: Endpoints<string, ModelDb>, lifetime: number, declared: McpResources) =>
	(request: Request, env: Env): Promise<Response> =>
		handlerOf<ModelDb | Signature.Signature | HttpClient.HttpClient>(
			[module],
			mcpSettings,
			declared
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		)(request, {
			sessions: clerkSessions({
				keys: {
					issuer,
					pem: env.CLERK_JWT_KEY,
					authorizedParties: [appOrigin],
					tokenLifetimeSeconds: lifetime
				},
				backend: clerkApi,
				organizations: [staffOrganization]
			}),
			authorizedParties: [appOrigin],
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			provide: providing(
				Layer.mergeAll(
					clerkCrypto,
					Layer.succeed(HttpClient.HttpClient, clerkBackend),
					Layer.succeed(ModelDb, store)
				)
			)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			provide: (self, slaMillis) =>
				providing(
					Layer.mergeAll(
						clerkCrypto,
						Layer.succeed(HttpClient.HttpClient, clerkBackend),
						Layer.succeed(ModelDb, store),
						R.noSqlTools
					)
				)(self.pipe(R.Deadline.within(Duration.millis(slaMillis))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					member(json, "violating", "keys", 0) === "i_a"
=======
					member(json, "violating", "keys", 0, "id") === "i_a"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
					member(json, "violating", "keys", 0, "id") === "i_a"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
					member(json, "violating", "keys", 0, "id") === "i_a"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					member(json, "violating", "keys", 0, "id") === "i_a"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			worker(store, endpoints, c.lifetime)(request, envOf(k))
=======
			worker(store, endpoints, c.lifetime, resources)(request, envOf(k))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			worker(store, endpoints, c.lifetime, resources)(request, envOf(k))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			worker(store, endpoints, c.lifetime, resources)(request, envOf(k))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			worker(store, endpoints, c.lifetime, resources)(request, envOf(k))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	declared: McpResources,
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	declared: McpResources,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	declared: McpResources,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	declared: McpResources,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			worker(store, endpoints, farFuture)(sent, envOf(k))
=======
			worker(store, endpoints, farFuture, declared)(sent, envOf(k))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			worker(store, endpoints, farFuture, declared)(sent, envOf(k))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			worker(store, endpoints, farFuture, declared)(sent, envOf(k))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			worker(store, endpoints, farFuture, declared)(sent, envOf(k))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		)
		const text = yield* Effect.promise(() => response.text())
		return { status: response.status, headers: response.headers, text }
	})

/** The fixture's Clerk sessions, over its Backend API model, as a production mount builds them. */
export const fixtureSessions = (secretKey: string) =>
	Effect.map(keys, (k) =>
		clerkSessions({
			keys: {
				issuer,
				pem: envOf(k).CLERK_JWT_KEY,
				authorizedParties: [appOrigin],
				tokenLifetimeSeconds: farFuture
			},
			backend: { apiUrl: clerkApi.apiUrl, secretKey },
			organizations: [staffOrganization]
		})
	)

export { clerkApi, issuer }

/** A module the engine never emits, by what breaks it, each one mutation of the fixture module. */
interface BrokenModule {
	readonly name: string
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	readonly module: Endpoints<ModelDb>
}

const [listEndpoint, insertEndpoint] = endpoints.http
const [qtiMcp] = endpoints.mcp

export const brokenModules: ReadonlyArray<BrokenModule> =
	listEndpoint === undefined || insertEndpoint === undefined || qtiMcp === undefined
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly modules: Arr.NonEmptyReadonlyArray<Endpoints<string, ModelDb>>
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
const staffModule: Endpoints<string, ModelDb> = {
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		? []
		: [
				{
					name: "an endpoint whose role may not run its program",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					module: { ...endpoints, http: [{ ...listEndpoint, role: "editor" }] }
				},
				{
					name: "an endpoint whose program its role may not run",
					module: {
						...endpoints,
						http: [{ ...listEndpoint, program: { ...listEndpoint.program, name: "Item.drop" } }]
					}
				},
				{
					name: "two endpoints at one path",
					module: {
						...endpoints,
						http: [listEndpoint, { ...insertEndpoint, path: listEndpoint.path }]
					}
				},
				{
					name: "an MCP endpoint of no tool",
					module: { ...endpoints, mcp: [{ ...qtiMcp, tools: [] }] }
				},
				{
					name: "an MCP endpoint whose tools run as two roles",
					module: {
						...endpoints,
						http: [
							...endpoints.http,
							{
								...insertEndpoint,
								path: "/web/editor/Item.insert",
								role: "editor",
								program: {
									...insertEndpoint.program,
									roles: [...insertEndpoint.program.roles, "editor"]
								}
							}
						],
						mcp: [
							{
								...qtiMcp,
								tools: [
									{
										name: "list",
										endpoint: listEndpoint.path,
										ui: { kind: "none" },
										confirm: { kind: "none" }
									},
									{
										name: "insert",
										endpoint: "/web/editor/Item.insert",
										ui: { kind: "viewless", visibility: ["model"] },
										confirm: { kind: "none" }
									}
								]
							}
						]
					}
				},
				{
					name: "a tool calling no endpoint",
					module: {
						...endpoints,
						mcp: [
							{
								...qtiMcp,
								tools: [
									{
										name: "t",
										endpoint: "/nowhere",
										ui: { kind: "none" },
										confirm: { kind: "none" }
									}
								]
							}
						]
					}
				},
				{
					name: "two tools of one name",
					module: {
						...endpoints,
						mcp: [
							{
								...qtiMcp,
								tools: [
									{ name: "t", endpoint: list, ui: { kind: "none" }, confirm: { kind: "none" } },
									{ name: "t", endpoint: insert, ui: { kind: "none" }, confirm: { kind: "none" } }
								]
							}
						]
					}
				},
				{
					name: "an app whose HTML is no document",
					module: {
						...endpoints,
						mcp: [
							{
								...qtiMcp,
								resources: Arr.map(qtiMcp.resources, (r) =>
									r.kind === "app" ? { ...r, html: "<ul></ul>" } : r
								)
							}
						]
					}
				},
				{
					name: "an app whose CSP names no origin",
					module: {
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
				},
				{
					name: "a tool rendering an app its MCP endpoint lacks",
					module: { ...endpoints, mcp: [{ ...qtiMcp, resources: [] }] }
				},
				{
					name: "a tool rendering a text resource",
					module: {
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
				},
				{
					name: "an MCP endpoint whose apps may only read, with a tool that writes",
					module: { ...endpoints, mcp: [{ ...qtiMcp, appAccess: "reads" }] }
				},
				{
					name: "a confirmation asking one field twice",
					module: {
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
				},
				{
					name: "an MCP endpoint at an endpoint's path",
					module: { ...endpoints, http: [...endpoints.http, { ...listEndpoint, path: "/mcp/qti" }] }
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					modules: [{ ...endpoints, http: [{ ...listEndpoint, role: "editor" }] }]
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
										r.kind === "app" ? { ...r, html: "<ul></ul>" } : r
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		handlerOf(endpoints, settings, resources)
=======
		handlerOf([endpoints], settings, resources)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		handlerOf([endpoints], settings, resources)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		handlerOf([endpoints], settings, resources)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		handlerOf([endpoints], settings, resources)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		return false
	} catch {
		return true
	}
}

/** Whether mounting the fixture module with `declared` as its MCP endpoints' resources throws. */
export const resourcesRefused = (declared: McpResources): boolean => {
	try {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		handlerOf(endpoints, mcpSettings, declared)
=======
		handlerOf([endpoints], mcpSettings, declared)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		handlerOf([endpoints], mcpSettings, declared)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		handlerOf([endpoints], mcpSettings, declared)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		handlerOf([endpoints], mcpSettings, declared)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		return false
	} catch {
		return true
	}
}

/** Whether mounting `module` throws, as a Worker's module evaluation would. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export const mountRefuses = (module: Endpoints<ModelDb>): boolean => {
	try {
		handlerOf(module, mcpSettings, resources)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export const mountRefuses = (
	modules: Arr.NonEmptyReadonlyArray<Endpoints<string, ModelDb>>
): boolean => {
	try {
		handlerOf(modules, mcpSettings, resources)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			const mounted = yield* serveOracle(endpoints, services, mcpSettings, 0)
=======
			const mounted = yield* serveOracle([endpoints], services, [], mcpSettings, 0)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			const mounted = yield* serveOracle([endpoints], services, [], mcpSettings, 0)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			const mounted = yield* serveOracle([endpoints], services, [], mcpSettings, 0)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			const mounted = yield* serveOracle([endpoints], services, [], mcpSettings, 0)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
const runtimeEndpoints: Endpoints<Query> = ((): Endpoints<Query> => {
	const over = endpointsOver<Query>({
=======
const runtimeEndpoints: Endpoints<"web", Query<"web">> = ((): Endpoints<"web", Query<"web">> => {
	const over = endpointsOver<Query<"web">>({
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
const runtimeEndpoints: Endpoints<"web", Query<"web">> = ((): Endpoints<"web", Query<"web">> => {
	const over = endpointsOver<Query<"web">>({
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
const runtimeEndpoints: Endpoints<"web", Query<"web">> = ((): Endpoints<"web", Query<"web">> => {
	const over = endpointsOver<Query<"web">>({
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
const runtimeEndpoints: Endpoints<"web", Query<"web">> = ((): Endpoints<"web", Query<"web">> => {
	const over = endpointsOver<Query<"web">>({
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
const unreachable = "postgresql://web@127.0.0.1:1/qti"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const unreachableString = "postgresql://web@127.0.0.1:1/qti"

const unreachable = {
	reach: { tag: "Socket", directory: "/nonexistent", port: 1, database: "qti" },
	credential: { tag: "Peer" }
} as const
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** A request to a mounted host, and the status it must answer. */
interface HostCase {
	readonly name: string
	readonly host: "workers" | "node" | "node over HTTP" | "vercel" | "workers' cache probe"
	readonly token: "valid" | "none" | "another"
	readonly status: number
}

/** The Worker's deploy token in the host cases. */
const deployToken = "deploy-token-of-the-test"

export const hostCases: ReadonlyArray<HostCase> = [
	...Arr.flatMap(["workers", "node", "node over HTTP", "vercel"] as const, (host) => [
		{ name: `${host}: no token`, host, token: "none" as const, status: 401 },
		{
			name: `${host}: a valid session, the database unreachable`,
			host,
			token: "valid" as const,
			status: 503
		}
	]),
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * listens for, so a verified call ends Unavailable (503) and an unverified one 401; and, for Vercel, how many pools the
 * mount handed to attachDatabasePool by then.
 */
export const hostAnswer = (
	c: HostCase
): Effect.Effect<{ readonly status: number; readonly attached: number }> =>
=======
 * listens for, so a verified call ends Unavailable (503) and an unverified one 401.
 */
export const hostAnswer = (c: HostCase): Effect.Effect<{ readonly status: number }> =>
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
 * listens for, so a verified call ends Unavailable (503) and an unverified one 401.
 */
export const hostAnswer = (c: HostCase): Effect.Effect<{ readonly status: number }> =>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * listens for, so a verified call ends Unavailable (503) and an unverified one 401.
 */
export const hostAnswer = (c: HostCase): Effect.Effect<{ readonly status: number }> =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * listens for, so a verified call ends Unavailable (503) and an unverified one 401.
 */
export const hostAnswer = (c: HostCase): Effect.Effect<{ readonly status: number }> =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	Effect.scoped(
		Effect.gen(function* () {
			const k = yield* keys
			const env = envOf(k)
			const clerk = {
				issuer,
				jwtKey: (e: Env) => e.CLERK_JWT_KEY,
				authorizedParties: [appOrigin],
				tokenLifetimeSeconds: farFuture,
				apiUrl: clerkApi.apiUrl,
				secretKey: () => clerkApi.secretKey,
				organizations: []
			} as const
			const token = yield* sessionToken(activeSession, k.current)
			const credential =
				c.host === "workers' cache probe" ? (c.token === "valid" ? deployToken : "nope") : token
			const headers: Record<string, string> =
				c.token === "none" ? {} : { authorization: `Bearer ${credential}` }
			const request = (origin: string) =>
				new Request(`${origin}${list}`, {
					method: "POST",
					body: "{}",
					headers: { "content-type": "application/json", ...headers }
				})
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			let attached = 0
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			const fetched = (mounted: Mounted) =>
				Effect.acquireRelease(Effect.succeed(mounted), (s) => Effect.promise(() => s.dispose()))
			switch (c.host) {
				case "workers":
				case "workers' cache probe": {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					const mounted = mount(runtimeEndpoints, {
=======
					const mounted = mount({
						modules: [runtimeEndpoints],
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
					const mounted = mount({
						modules: [runtimeEndpoints],
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
					const mounted = mount({
						modules: [runtimeEndpoints],
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					const mounted = mount({
						modules: [runtimeEndpoints],
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						clerk,
						mcpResources: { qti: qtiDeclared },
						mcpSettings,
						kind: "workers",
						host: {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
							hyperdrive: () => ({ connectionString: unreachable }),
=======
							hyperdrive: () => ({ connectionString: unreachableString }),
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
							hyperdrive: () => ({ connectionString: unreachableString }),
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
							hyperdrive: () => ({ connectionString: unreachableString }),
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
							hyperdrive: () => ({ connectionString: unreachableString }),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
							deployment: () => "test",
							deployToken: () => deployToken
						}
					})
					const sent =
						c.host === "workers"
							? request("https://edge.example")
							: new Request("https://edge.example/.well-known/grizzle/cache-probe", {
									method: "POST",
									headers
								})
					const response = yield* Effect.promise(() =>
						mounted.fetch(sent, env, { waitUntil: () => undefined })
					)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					return { status: response.status, attached }
				}
				case "node":
				case "node over HTTP": {
					const node = mount(runtimeEndpoints, {
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					return { status: response.status }
				}
				case "node":
				case "node over HTTP": {
					const node = mount({
						modules: [runtimeEndpoints],
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						clerk,
						mcpResources: { qti: qtiDeclared },
						mcpSettings,
						kind: "node",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
						host: { env, connection: { connectionString: unreachable }, deploymentId: "test" }
=======
						host: { env, ...unreachable, deploymentId: "test", sqlTools: [] }
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
						host: { env, ...unreachable, deploymentId: "test", sqlTools: [] }
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
						host: { env, ...unreachable, deploymentId: "test", sqlTools: [] }
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
						host: { env, ...unreachable, deploymentId: "test", sqlTools: [] }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					})
					yield* fetched(node)
					if (c.host === "node") {
						const response = yield* Effect.promise(() => node.fetch(request("http://127.0.0.1")))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
						return { status: response.status, attached }
=======
						return { status: response.status }
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
						return { status: response.status }
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
						return { status: response.status }
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
						return { status: response.status }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					}
					const origin = yield* node.listen(0)
					const response = yield* HttpClient.execute(
						HttpClientRequest.post(`${origin}${list}`).pipe(
							HttpClientRequest.setHeaders(headers),
							HttpClientRequest.bodyText("{}", "application/json")
						)
					).pipe(Effect.provide(FetchHttpClient.layer), Effect.orDie)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					return { status: response.status, attached }
				}
				case "vercel": {
					const vercel = mount(runtimeEndpoints, {
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					return { status: response.status }
				}
				case "vercel": {
					const vercel = mount({
						modules: [runtimeEndpoints],
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						clerk,
						mcpResources: { qti: qtiDeclared },
						mcpSettings,
						kind: "vercel",
						host: {
							env,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
							connection: { connectionString: unreachable },
							deploymentId: "test",
							attachDatabasePool: () => {
								attached += 1
							},
=======
							...unreachable,
							deploymentId: "test",
							sqlTools: [],
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
							...unreachable,
							deploymentId: "test",
							sqlTools: [],
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
							...unreachable,
							deploymentId: "test",
							sqlTools: [],
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
							...unreachable,
							deploymentId: "test",
							sqlTools: [],
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
							waitUntil: () => undefined
						}
					})
					yield* fetched(vercel)
					const response = yield* Effect.promise(() => vercel.fetch(request("https://app.example")))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					return { status: response.status, attached }
=======
					return { status: response.status }
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
					return { status: response.status }
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
					return { status: response.status }
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					return { status: response.status }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					worker(store, endpoints, farFuture)(sent, envOf(k))
=======
					worker(store, endpoints, farFuture, resources)(sent, envOf(k))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
					worker(store, endpoints, farFuture, resources)(sent, envOf(k))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
					worker(store, endpoints, farFuture, resources)(sent, envOf(k))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					worker(store, endpoints, farFuture, resources)(sent, envOf(k))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/**
 * The fixture's Clerk configuration as a deployment states it to `mount`, its Organizations none, so reading a caller
 * fetches no attestation.
 */
const fixtureClerk: ClerkConfig<Env> = {
	issuer,
	jwtKey: (env) => env.CLERK_JWT_KEY,
	authorizedParties: [appOrigin],
	tokenLifetimeSeconds: farFuture,
	apiUrl: clerkApi.apiUrl,
	secretKey: () => clerkApi.secretKey,
	organizations: []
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
