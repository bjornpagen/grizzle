/** What edge.test.ts reads: Clerk test tokens, a model of the runtime, a mounted Worker, and the requests it is sent. */

import * as R from "@bjornpagen/grizzle-run"
import {
	isArray,
	isObject,
	type Json,
	jsonNull,
	jsonNumber,
	jsonObject,
	readJson,
	safeInteger,
	writeJson
} from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Context, Effect, Layer, Order, Redacted, String as Str } from "effect"
import type { Signature } from "effect/crypto"
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http"
import { Jwk, Jws } from "effect/jose"
import { endpointsOver, type Item, type Runs } from "#edge-test/qti.endpoints.ts"
import { clerkCrypto } from "#edge/clerk.ts"
import type { Endpoints } from "#edge/generated.ts"
import { handlerOf, providing } from "#edge/host.ts"
import { kept } from "#edge/kept.ts"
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
				return yield* R.refused("Item.key", { tag: "Confirmed", keys: [item.id] })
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
			stage: "connect",
			detail: "the model is unreachable"
		})
	}
	return db
})

/** The fixture module over the model. */
export const endpoints: Endpoints<ModelDb> = endpointsOver(modelRuns)

/** The Worker's environment: Clerk's key secret holding the instance's current and previous keys, and Hyperdrive. */
interface Env {
	readonly CLERK_JWT_KEY: string
	readonly HYPERDRIVE: Hyperdrive
}

/** A host serving `module` as a production mount does (Clerk's sessions), over the model's store. */
const worker =
	(store: Store, module: Endpoints<ModelDb>, lifetime: number) =>
	(request: Request, env: Env): Promise<Response> =>
		handlerOf<ModelDb | Signature.Signature>(module)(request, {
			sessions: clerkSessions({
				issuer,
				pem: env.CLERK_JWT_KEY,
				authorizedParties: [appOrigin],
				tokenLifetimeSeconds: lifetime
			}),
			authorizedParties: [appOrigin],
			provide: providing(Layer.merge(clerkCrypto, Layer.succeed(ModelDb, store)))
		})

const envOf = (k: Keys): Env => ({
	CLERK_JWT_KEY: `${k.current.pem}\n${k.previous.pem}`,
	HYPERDRIVE: { connectionString: "postgresql://web@hyperdrive.local/qti" }
})

/** The situations a request's case reaches: where its answer comes from. */
export type Situation =
	| "refused at the door"
	| "a runtime error"
	| "a served answer"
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

const door = (kind: string): ((json: Json) => boolean) =>
	tagged("DoorRefused", (json) => member(json, "kind") === kind)

const always = (): boolean => true

/** A modern MCP request to door qti, its headers mirroring its body (MCP 2026-07-28 streamable-http), then edited. */
const modern =
	(
		method: string,
		params: ReadonlyArray<readonly [string, Json]>,
		edit: (
			mirrored: ReadonlyArray<readonly [string, string]>
		) => ReadonlyArray<readonly [string, string]>
	) =>
	(k: Keys) =>
		Effect.map(sessionToken(activeSession, k.current), (token) => {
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
								["io.modelcontextprotocol/clientCapabilities", jsonObject([])]
							])
						]
					])
				]
			])
			return post("/mcp/qti", writeJson(body), edit(mirrored))
		})

const asIs = (
	mirrored: ReadonlyArray<readonly [string, string]>
): ReadonlyArray<readonly [string, string]> => mirrored

/** A JSON-RPC message to door qti with exactly `headers` beside the bearer token, as an older client sends one. */
const raw =
	(
		message: ReadonlyArray<readonly [string, Json]>,
		headers: ReadonlyArray<readonly [string, string]>
	) =>
	(k: Keys) =>
		Effect.map(sessionToken(activeSession, k.current), (token) =>
			post("/mcp/qti", writeJson(jsonObject([["jsonrpc", "2.0"], ...message])), [
				bearer(token),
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
		situation: "refused at the door",
		...plain,
		request: call("/web/author/Item.drop", empty, activeSession),
		expected: { status: 404, body: door("route"), holds: "route" }
	},
	{
		name: "a GET of an endpoint",
		situation: "refused at the door",
		...plain,
		request: () => Effect.succeed(new Request(at(list))),
		expected: { status: 405, body: door("method"), holds: "method" }
	},
	{
		name: "no bearer token",
		situation: "refused at the door",
		...plain,
		request: () => Effect.succeed(post(list, "{}", [])),
		expected: { status: 401, body: door("unauthenticated"), holds: "unauthenticated" }
	},
	{
		name: "a token of another instance's key",
		situation: "refused at the door",
		...plain,
		request: (k) =>
			Effect.map(sessionToken(activeSession, k.stranger), (token) =>
				post(list, "{}", [bearer(token)])
			),
		expected: { status: 401, body: door("unauthenticated"), holds: "unauthenticated" }
	},
	{
		name: "a token of another issuer",
		situation: "refused at the door",
		...plain,
		request: call(list, empty, { ...activeSession, iss: "https://clerk.other.example" }),
		expected: { status: 401, body: door("unauthenticated"), holds: "unauthenticated" }
	},
	{
		name: "an expired token",
		situation: "refused at the door",
		...plain,
		request: call(list, empty, { ...activeSession, exp: 1 }),
		expected: { status: 401, body: door("tokenExpired"), holds: "tokenExpired" }
	},
	{
		name: "a token not yet valid",
		situation: "refused at the door",
		...plain,
		request: call(list, empty, {
			...activeSession,
			iat: 0,
			nbf: farFuture - 100,
			exp: farFuture - 40
		}),
		expected: { status: 401, body: door("tokenExpired"), holds: "tokenExpired" }
	},
	{
		name: "a token issued in the future, its window within the lifetime",
		situation: "refused at the door",
		...plain,
		request: call(list, empty, { ...activeSession, iat: farFuture - 10, nbf: 0, exp: farFuture }),
		expected: { status: 401, body: door("unauthenticated"), holds: "unauthenticated" }
	},
	{
		name: "a token whose window passes the instance's token lifetime",
		situation: "refused at the door",
		reachable: true,
		lifetime: 60,
		request: call(list, empty, activeSession),
		expected: { status: 401, body: door("unauthenticated"), holds: "unauthenticated" }
	},
	{
		name: "a token whose exp is no safe integer",
		situation: "refused at the door",
		...plain,
		request: (k) =>
			Effect.map(
				signedText(
					`{"azp":"${appOrigin}","exp":1e300,"iat":0,"iss":"${issuer}","nbf":0,"sts":"active","sub":"user_2abc"}`,
					k.current
				),
				(token) => post(list, "{}", [bearer(token)])
			),
		expected: { status: 401, body: door("unauthenticated"), holds: "unauthenticated" }
	},
	{
		name: "a token whose payload holds a key twice",
		situation: "refused at the door",
		...plain,
		request: (k) =>
			Effect.map(
				signedText(
					`{"azp":"${appOrigin}","exp":${farFuture},"iat":0,"iss":"${issuer}","nbf":0,"sts":"active","sub":"org_x","sub":"user_2abc"}`,
					k.current
				),
				(token) => post(list, "{}", [bearer(token)])
			),
		expected: { status: 401, body: door("unauthenticated"), holds: "unauthenticated" }
	},
	{
		name: "a token minted for another origin",
		situation: "refused at the door",
		...plain,
		request: call(list, empty, { ...activeSession, azp: "https://evil.example" }),
		expected: { status: 401, body: door("unauthenticated"), holds: "unauthenticated" }
	},
	{
		name: "a pending session",
		situation: "refused at the door",
		...plain,
		request: call(list, empty, { ...activeSession, sts: "pending" }),
		expected: { status: 401, body: door("unauthenticated"), holds: "unauthenticated" }
	},
	{
		name: "a session whose claims are not the role's",
		situation: "refused at the door",
		...plain,
		request: call(list, empty, { ...activeSession, sub: "org_2abc" }),
		expected: { status: 403, body: door("forbidden"), holds: "forbidden" }
	},
	{
		name: "a body that is no JSON",
		situation: "refused at the door",
		...plain,
		request: (k) =>
			Effect.map(sessionToken(activeSession, k.current), (token) =>
				post(list, "{", [bearer(token)])
			),
		expected: { status: 400, body: door("input"), holds: "input" }
	},
	{
		name: "a body holding a key twice",
		situation: "refused at the door",
		...plain,
		request: (k) =>
			Effect.map(sessionToken(activeSession, k.current), (token) =>
				post(insert, '{"id":"i_b","title":"b","id":"i_c"}', [bearer(token)])
			),
		expected: { status: 400, body: door("input"), holds: "input" }
	},
	{
		name: "a body that is not UTF-8",
		situation: "refused at the door",
		...plain,
		request: (k) =>
			Effect.map(sessionToken(activeSession, k.current), (token) =>
				post(list, new Uint8Array([0x22, 0xff, 0x22]), [bearer(token)])
			),
		expected: { status: 400, body: door("input"), holds: "input" }
	},
	{
		name: "a body past the endpoint's bound",
		situation: "refused at the door",
		...plain,
		request: call(list, jsonObject([["padding", Str.repeat(100)("x")]]), activeSession),
		expected: { status: 413, body: door("inputTooLarge"), holds: "inputTooLarge" }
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
					member(json, "constraint") === "Item.key" && member(json, "witness", "keys", 0) === "i_a"
			),
			holds: "Refused Item.key, witness i_a"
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
		situation: "a served answer",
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
		situation: "a served answer",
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
		name: "a write",
		situation: "a served answer",
		...plain,
		request: call(insert, item("i_b", "b"), activeSession),
		expected: {
			status: 200,
			body: (json) => member(json, "inserted", "id") === "i_b",
			holds: "inserted i_b"
		}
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
				member(json, "result", "tools", 0, "_meta", "ui", "resourceUri") === "ui://qti/items",
			holds: "list_items renders ui://qti/items"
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
		name: "MCP resources/read of a view",
		situation: "an MCP exchange",
		...plain,
		request: modern("resources/read", [["uri", "ui://qti/items"]], asIs),
		expected: {
			status: 200,
			body: (json) =>
				member(json, "result", "contents", 0, "mimeType") === "text/html;profile=mcp-app",
			holds: "the view, text/html;profile=mcp-app"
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
		name: "MCP request of a revision the door does not speak",
		situation: "an MCP exchange",
		...plain,
		request: modern("tools/list", [], (mirrored) => [
			...Arr.filter(mirrored, ([name]) => name !== "mcp-protocol-version"),
			["mcp-protocol-version", "2099-01-01"]
		]),
		expected: { status: 400, body: rpcCode(-32022), holds: "UnsupportedProtocolVersion" }
	},
	{
		name: "MCP method the door does not serve, modern",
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
		situation: "refused at the door",
		...plain,
		request: modern("tools/list", [], (mirrored) => [
			...mirrored,
			["origin", "https://evil.example"]
		]),
		expected: { status: 403, body: door("origin"), holds: "origin" }
	},
	{
		name: "MCP request with no bearer token",
		situation: "refused at the door",
		...plain,
		request: () => Effect.succeed(post("/mcp/qti", "{}", [["mcp-protocol-version", "2026-07-28"]])),
		expected: { status: 401, body: door("unauthenticated"), holds: "unauthenticated" }
	},
	{
		name: "claims in an x-oracle-claims header, no bearer token (a production host reads no such header)",
		situation: "refused at the door",
		...plain,
		request: () => Effect.succeed(post(list, "{}", [["x-oracle-claims", '{"sub":"user_2abc"}']])),
		expected: { status: 401, body: door("unauthenticated"), holds: "unauthenticated" }
	},
	{
		name: "a GET of an MCP door",
		situation: "refused at the door",
		...plain,
		request: () => Effect.succeed(new Request(at("/mcp/qti"))),
		expected: { status: 405, body: door("method"), holds: "method" }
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
			worker(store, endpoints, c.lifetime)(request, envOf(k))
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

/** A module the engine never emits, by what breaks it, each one mutation of the fixture module. */
interface BrokenModule {
	readonly name: string
	readonly module: Endpoints<ModelDb>
}

const [listEndpoint, insertEndpoint] = endpoints.http
const [qtiDoor] = endpoints.mcp

export const brokenModules: ReadonlyArray<BrokenModule> =
	listEndpoint === undefined || insertEndpoint === undefined || qtiDoor === undefined
		? []
		: [
				{
					name: "an endpoint whose role may not run its program",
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
					name: "a tool calling no endpoint",
					module: {
						...endpoints,
						mcp: [
							{ ...qtiDoor, tools: [{ name: "t", endpoint: "/nowhere", ui: { kind: "plain" } }] }
						]
					}
				},
				{
					name: "two tools of one name",
					module: {
						...endpoints,
						mcp: [
							{
								...qtiDoor,
								tools: [
									{ name: "t", endpoint: list, ui: { kind: "plain" } },
									{ name: "t", endpoint: insert, ui: { kind: "plain" } }
								]
							}
						]
					}
				},
				{
					name: "a view outside ui://",
					module: {
						...endpoints,
						mcp: [
							{
								...qtiDoor,
								tools: [],
								views: Arr.map(qtiDoor.views, (view) => ({ ...view, uri: "https://x/items" }))
							}
						]
					}
				},
				{
					name: "a tool rendering a view its door lacks",
					module: { ...endpoints, mcp: [{ ...qtiDoor, views: [] }] }
				},
				{
					name: "a door whose apps may only read, with a tool that writes",
					module: { ...endpoints, mcp: [{ ...qtiDoor, appAccess: "reads" }] }
				},
				{
					name: "a door at an endpoint's path",
					module: { ...endpoints, http: [...endpoints.http, { ...listEndpoint, path: "/mcp/qti" }] }
				}
			]

/** Whether mounting `module` throws, as a Worker's module evaluation would. */
export const mountRefuses = (module: Endpoints<ModelDb>): boolean => {
	try {
		handlerOf(module)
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

/** The status the oracle's test host answers a read of Item.list with, served over a model store on a free port. */
export const oracleAnswer = (c: OracleCase): Effect.Effect<number> =>
	Effect.scoped(
		Effect.gen(function* () {
			const services = kept(Layer.succeed(ModelDb, { items: new Map(), reachable: true }))
			yield* Effect.addFinalizer(() => Effect.promise(() => services.dispose()))
			const served = yield* serveOracle(endpoints, services, 0)
			const headers: Record<string, string> =
				c.claims.kind === "header" ? { "x-oracle-claims": c.claims.value } : {}
			const response = yield* HttpClient.execute(
				HttpClientRequest.post(`${served.http}${list}`).pipe(
					HttpClientRequest.setHeaders(headers),
					HttpClientRequest.bodyText("{}", "application/json")
				)
			).pipe(Effect.provide(FetchHttpClient.layer), Effect.orDie)
			return response.status
		})
	)
