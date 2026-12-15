/**
 * metis's one staff door, hand-written as the engine emits it (generated.ts): three logins' modules, each one
 * principal's part of one MCP endpoint `staff` mounted at one protected resource (mount.ts, metis's G1):
 *
 * - `blueprint_app`, role `builder`: the read `blueprints` and the write `stateBlueprint`;
 * - `blueprint_publish`, role `publisher`: the write `publish`, which a person confirms (elicitation);
 * - `blueprint_preview`, role `previewer`: the read `previewForm`, which renders the app `test-view`, and the text
 *   resource `guide`.
 *
 * A role's claims are the token's `sub` (a `user_` id) and its `role`: the builder's and the previewer's an editor's
 * (`member` or `admin`), the publisher's an admin's or a publisher's. No tool's call has an HTTP address: the modules'
 * `http` is empty, as Emit.Http prints a login whose every program is a tool's.
 *
 * The model runtime answers each call with who ran it: the principal its call's `authorize` fixed, its login and role,
 * and the program, and records it in a ledger, so a test reads which principal (and so which login's session, R.QueryDb
 * keyed by the principal's login) each call ran as.
 */

import * as R from "@bjornpagen/grizzle-run"
import {
	isArray,
	isObject,
	type Json,
	type JsonObject,
	jsonNull,
	jsonObject,
	readJson,
	writeJson
} from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Context, Duration, Effect, String as Str } from "effect"
import { RequestRefused } from "#edge/errors.ts"
import type { Endpoints, McpEndpoint, ToolCall } from "#edge/generated.ts"
import { handlerOf } from "#edge/host.ts"
import { principalPayload } from "#edge/oauth/attest.ts"
import type { McpResources } from "#edge/oauth/resource.ts"
import type { Sessions } from "#edge/sessions.ts"

/** Each call the model ran: the principal it ran as (its login and role) and its program. */
export interface Served {
	readonly login: string
	readonly role: string
	readonly program: string
}

/** The model's ledger of calls, one per request. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
export class Ledger extends Context.Service<Ledger, { readonly served: Array<Served> }>()(
	"@bjornpagen/grizzle-edge/test/door.fixtures/Ledger"
) {}

/** A token role the fixture's claims read. */
export type TokenRole = "member" | "admin" | "publisher" | "reviewer"
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export class Ledger extends Context.Service<
	Ledger,
	{ readonly served: Array<Served>; readonly admissions: Array<string> }
>()("@bjornpagen/grizzle-edge/test/door.fixtures/Ledger") {}

/** A token role the fixture's claims read. */
export type TokenRole = "member" | "admin" | "publisher" | "reviewer" | "guest"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

interface StaffClaims {
	readonly sub: string
	readonly role: string
}

const encoded = <A>(value: A): R.Encoded<A> => ({ tag: "Encoded", value })

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
/** A role of `login` whose claims are the token's `sub` and its `role`, one of `admits`. */
const staffRole = <L extends string, N extends string>(
	login: L,
	name: N,
	admits: ReadonlyArray<TokenRole>
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * A role of `login` whose claims are the token's `sub` and its `role`, any staff role (metis's StaffMembership): every
 * staff caller is each role's principal, and the gates decide what it may call. Its admission is the model's
 * (`gatesOf`), so the edge never reads it.
 */
const staffRole = <L extends string, N extends string>(
	login: L,
	name: N
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
): R.Role<L, N, StaffClaims> => ({
	login,
	name,
	dbRole: `${login}_${name}`,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
	admission: { tag: "AllOpen", open: [] },
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	admission: { tag: "AllOpen", open: [] },
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	admission: { tag: "AllOpen", open: [] },
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	json: (claims) =>
		writeJson(
			jsonObject([
				["role", claims.role],
				["sub", claims.sub]
			])
		),
	claims: (payload) => {
		const token = payload.members.get("token")
		const sub = token !== undefined && isObject(token) ? token.members.get("sub") : undefined
		const role = token !== undefined && isObject(token) ? token.members.get("role") : undefined
		return typeof sub !== "string" || !Str.startsWith("user_")(sub)
			? { tag: "InputRefused", fault: { path: ["token", "sub"], fault: "is no user_ id" } }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			: typeof role !== "string" || !Arr.some(admits, (r) => r === role)
				? {
						tag: "InputRefused",
						fault: { path: ["token", "role"], fault: `is none of ${Arr.join(admits, ", ")}` }
					}
=======
			: typeof role !== "string" || !Arr.some(staffRoles, (r) => r === role)
				? { tag: "InputRefused", fault: { path: ["token", "role"], fault: "is no staff role" } }
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			: typeof role !== "string" || !Arr.some(staffRoles, (r) => r === role)
				? { tag: "InputRefused", fault: { path: ["token", "role"], fault: "is no staff role" } }
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			: typeof role !== "string" || !Arr.some(staffRoles, (r) => r === role)
				? { tag: "InputRefused", fault: { path: ["token", "role"], fault: "is no staff role" } }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				: encoded({ sub, role })
	}
})

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
const builder = staffRole("blueprint_app", "builder", ["member", "admin"])
const publisher = staffRole("blueprint_publish", "publisher", ["admin", "publisher"])
const previewer = staffRole("blueprint_preview", "previewer", ["member", "admin"])
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const builder = staffRole("blueprint_app", "builder")
const publisher = staffRole("blueprint_publish", "publisher")
const previewer = staffRole("blueprint_preview", "previewer")

/** The staff roles a token may state (a guest's is none). */
const staffRoles: ReadonlyArray<TokenRole> = ["member", "admin", "publisher", "reviewer"]

/** A program's gate, as the token roles it admits: holdsEditor, and the publisher's holdsPublisher. */
const holdsEditor: ReadonlyArray<TokenRole> = ["member", "admin"]
const holdsPublisher: ReadonlyArray<TokenRole> = ["admin", "publisher"]

/** Each role's programs and their gates: the model of each login's admission statement (R.admittedAll). */
const gatesOf: {
	readonly [role: string]: ReadonlyArray<readonly [string, ReadonlyArray<TokenRole>]>
} = {
	builder: [
		["blueprints", holdsEditor],
		["stateBlueprint", holdsEditor]
	],
	publisher: [["publish", holdsPublisher]],
	previewer: [["previewForm", holdsEditor]]
}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

const anyObject = jsonObject([["type", "object"]])

/** A tool's call of program `name` (a read or a write) as `role`, answering who ran it and recording it. */
const callOf = <L extends string, N extends string>(
	role: R.Role<L, N, StaffClaims>,
	tag: "Read" | "Write",
	name: string
): ToolCall<Ledger> => ({
	role: role.name,
	program: { tag, name, roles: [role.name] },
	inputSchema: anyObject,
	outputSchema: anyObject,
	maxBodyBytes: 1024,
	authorize: (payload) => {
		const claims = role.claims(payload)
		if (claims.tag === "InputRefused") {
			return claims
		}
		const who = R.principal(role, claims.value)
		return encoded({
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			admitted: Effect.gen(function* () {
				const ledger = yield* Ledger
				ledger.admissions.push(who.login)
				return new Map(
					Arr.map(gatesOf[role.name] ?? [], ([program, admits]): readonly [string, R.Verdict] => [
						program,
						Arr.contains(admits, claims.value.role) ? { tag: "Admitted" } : { tag: "Refused" }
					])
				)
			}),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			input: () =>
				encoded({
					run: Effect.gen(function* () {
						const ledger = yield* Ledger
						ledger.served.push({ login: who.login, role: who.role, program: name })
						return jsonObject([
							["login", who.login],
							["role", who.role],
							["program", name]
						])
					})
				})
		})
	}
})

/** A login of the fixture's door: its name and SLA (every other member a placeholder the edge never reads). */
const loginOf = <L extends string>(name: L): R.Login<L, unknown> => {
	const statement: R.Statement = {
		name: "s",
		text: "SELECT 1",
		advice: "",
		params: [],
		columns: []
	}
	return {
		name,
		bindingFormatVersion: 1,
		fingerprint: "fixture",
		contractId: "fixture",
		connections: 1,
		loadConnections: 0,
		slaMillis: 2000,
		fence: { sqlstate: "GZ001", constraint: "grizzle__fence", diagnose: statement },
		domains: [],
		callGate: { utility: "LOCK TABLE internals.call_gate IN ACCESS SHARE MODE" },
		prologue: statement,
		handshake: statement,
		cacheProbe: { read: statement, bump: statement },
		lease: statement,
		verifier: { lockKey: "1", record: statement, cases: [] },
		roles: {}
	}
}

const description = "Alpha staff: the tools you see are the ones your role may call."

/** The part of MCP endpoint `staff` one login's module holds. */
const staffPart = (
	tools: McpEndpoint<Ledger>["tools"],
	resources: McpEndpoint<Ledger>["resources"]
): McpEndpoint<Ledger> => ({
	name: "staff",
	description,
	appAccess: "reads",
	maxRequestBytes: 4096,
	tools,
	sqlTools: [],
	resources
})

export const blueprintApp: Endpoints<"blueprint_app", Ledger> = {
	login: loginOf("blueprint_app"),
	http: [],
	mcp: [
		staffPart(
			[
				{
					name: "blueprints",
					title: "The blueprints.",
					call: callOf(builder, "Read", "blueprints"),
					ui: { kind: "none" },
					confirm: { kind: "none" }
				},
				{
					name: "stateBlueprint",
					title: "State a blueprint.",
					call: callOf(builder, "Write", "stateBlueprint"),
					ui: { kind: "viewless", visibility: ["model"] },
					confirm: { kind: "none" }
				}
			],
			[]
		)
	]
}

export const blueprintPublish: Endpoints<"blueprint_publish", Ledger> = {
	login: loginOf("blueprint_publish"),
	http: [],
	mcp: [
		staffPart(
			[
				{
					name: "publish",
					title: "Publish a blueprint.",
					call: callOf(publisher, "Write", "publish"),
					ui: { kind: "viewless", visibility: ["model"] },
					confirm: {
						kind: "elicit",
						message: "Publish this blueprint?",
						fields: [
							{
								kind: "boolean",
								name: "understood",
								title: "I understand",
								description: "Students see it."
							}
						]
					}
				}
			],
			[]
		)
	]
}

export const blueprintPreview: Endpoints<"blueprint_preview", Ledger> = {
	login: loginOf("blueprint_preview"),
	http: [],
	mcp: [
		staffPart(
			[
				{
					name: "previewForm",
					title: "Preview a form.",
					call: callOf(previewer, "Read", "previewForm"),
					ui: { kind: "app", resource: "test-view", visibility: ["model", "app"] },
					confirm: { kind: "none" }
				}
			],
			[
				{
					kind: "app",
					name: "test-view",
					html: "<!doctype html><html><body></body></html>",
					csp: { connectDomains: [], resourceDomains: [], frameDomains: [], baseUriDomains: [] },
					permissions: {
						camera: false,
						microphone: false,
						geolocation: false,
						clipboardWrite: false
					},
					border: "host"
				},
				{ kind: "text", name: "guide", text: "Preview before you publish." }
			]
		)
	]
}

/** The door's modules, one per login. */
export const doorModules = [blueprintApp, blueprintPublish, blueprintPreview] as const

const doorUri = "https://door.example/m/mcp"

export const doorResources: McpResources = {
	authorizationServer: "https://clerk.door.example",
	endpoints: { staff: { uri: doorUri, scopes: ["profile"] } }
}

/** The caller's verified payload: the JSON object of the test's `x-door-token` header as a credential's claims. */
const doorSessions: Sessions<never> = {
	endpoint: (request) => tokenOf(request),
	mcp: (request) => tokenOf(request)
}

const tokenOf = (request: Request): Effect.Effect<JsonObject, RequestRefused> => {
	const read = readJson(request.headers.get("x-door-token") ?? "")
	return read.tag === "Read" && isObject(read.value)
		? Effect.succeed(principalPayload(read.value, []))
		: Effect.fail(new RequestRefused({ kind: "noToken", detail: "no x-door-token" }))
}

/** A caller of the door: a token role, or no token's claims of any principal. */
export type Caller = TokenRole

/** A JSON-RPC request to the door, MCP 2026-07-28, stateless; `name` the tool's or resource's, where the method names one. */
export interface DoorRequest {
	readonly method: "tools/list" | "tools/call" | "resources/list" | "resources/read"
	readonly name: string
	readonly params: ReadonlyArray<readonly [string, Json]>
}

const modernMeta = (form: boolean) =>
	jsonObject([
		["io.modelcontextprotocol/protocolVersion", "2026-07-28"],
		[
			"io.modelcontextprotocol/clientCapabilities",
			form ? jsonObject([["elicitation", jsonObject([["form", jsonObject([])]])]]) : jsonObject([])
		]
	])

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
/** An answer of the door: its status and its JSON, and the ledger of the calls it ran. */
=======
/** An answer of the door: its status and its JSON, the calls it ran, and the logins whose admission it read. */
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
/** An answer of the door: its status and its JSON, the calls it ran, and the logins whose admission it read. */
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
/** An answer of the door: its status and its JSON, the calls it ran, and the logins whose admission it read. */
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export interface DoorAnswer {
	readonly status: number
	readonly json: Json
	readonly served: ReadonlyArray<Served>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
	readonly admissions: ReadonlyArray<string>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	readonly admissions: ReadonlyArray<string>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	readonly admissions: ReadonlyArray<string>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
}

/** Serves one request to the door's mount over `modules`, as `caller`, with a fresh ledger. */
export const askDoor = (
	modules: Arr.NonEmptyReadonlyArray<Endpoints<string, Ledger>>,
	caller: Caller,
	request: DoorRequest
): Effect.Effect<DoorAnswer> =>
	Effect.gen(function* () {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		const ledger = { served: new Array<Served>() }
=======
		const ledger = { served: new Array<Served>(), admissions: new Array<string>() }
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		const ledger = { served: new Array<Served>(), admissions: new Array<string>() }
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		const ledger = { served: new Array<Served>(), admissions: new Array<string>() }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		const handler = handlerOf(modules, {}, doorResources)
		const sent = new Request(doorUri, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				accept: "application/json, text/event-stream",
				"mcp-protocol-version": "2026-07-28",
				"mcp-method": request.method,
				...(request.name === "" ? {} : { "mcp-name": request.name }),
				"x-door-token": writeJson(
					jsonObject([
						["sub", "user_2door"],
						["role", caller]
					])
				)
			},
			body: writeJson(
				jsonObject([
					["jsonrpc", "2.0"],
					["id", "1"],
					["method", request.method],
					["params", jsonObject([...request.params, ["_meta", modernMeta(true)]])]
				])
			)
		})
		const response = yield* Effect.promise(() =>
			handler(sent, {
				sessions: doorSessions,
				authorizedParties: [],
				provide: (self, slaMillis) =>
					self.pipe(
						R.Deadline.within(Duration.millis(slaMillis)),
						Effect.provideService(Ledger, ledger),
						Effect.provideService(R.SqlToolDb, { sessions: new Map() })
					)
			})
		)
		const text = yield* Effect.promise(() => response.text())
		const read = readJson(text)
		return {
			status: response.status,
			json: text === "" ? jsonNull : read.tag === "Read" ? read.value : jsonNull,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			served: ledger.served
=======
			served: ledger.served,
			admissions: ledger.admissions
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			served: ledger.served,
			admissions: ledger.admissions
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			served: ledger.served,
			admissions: ledger.admissions
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		}
	})

/** A JSON value's member at `path`, or JSON null where there is none. */
export const at = (json: Json, ...path: ReadonlyArray<string | number>): Json =>
	Arr.reduce(path, json, (value, key) =>
		typeof key === "number"
			? isArray(value)
				? (value.items[key] ?? jsonNull)
				: jsonNull
			: isObject(value)
				? (value.members.get(key) ?? jsonNull)
				: jsonNull
	)

/** The texts of member `key` of each item of a JSON array, in order. */
export const namesOf = (json: Json, key: string): ReadonlyArray<string> =>
	isArray(json)
		? Arr.flatMap(json.items, (item) => {
				const name = at(item, key)
				return typeof name === "string" ? [name] : []
			})
		: []

/** A tools/call request of `name` with `args`, and an elicitation's answer where the caller accepts. */
export const callTool = (name: string, answer: "unasked" | "accepted"): DoorRequest => ({
	method: "tools/call",
	name,
	params: [
		["name", name],
		["arguments", jsonObject([])],
		...(answer === "accepted"
			? [
					[
						"inputResponses",
						jsonObject([
							[
								"confirm",
								jsonObject([
									["action", "accept"],
									["content", jsonObject([["understood", true]])]
								])
							]
						])
					] as const
				]
			: [])
	]
})

export const listTools: DoorRequest = { method: "tools/list", name: "", params: [] }
export const listResources: DoorRequest = { method: "resources/list", name: "", params: [] }
export const readResource = (uri: string): DoorRequest => ({
	method: "resources/read",
	name: uri,
	params: [["uri", uri]]
})

/** Each tool's would-be HTTP path, `POST /<login>/<role>/<program>`, as Emit.Http printed a tool's route before G8. */
export const toolPaths: ReadonlyArray<string> = Arr.flatMap(doorModules, (module) =>
	Arr.flatMap(module.mcp, (mcp) =>
		Arr.map(
			mcp.tools,
			(tool) => `/${module.login.name}/${tool.call.role}/${tool.call.program.name}`
		)
	)
)

/** A direct POST to `path` on the door's mount, as a member: its status and its JSON. */
export const postDirect = (path: string): Effect.Effect<DoorAnswer> =>
	Effect.gen(function* () {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		const ledger = { served: new Array<Served>() }
=======
		const ledger = { served: new Array<Served>(), admissions: new Array<string>() }
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		const ledger = { served: new Array<Served>(), admissions: new Array<string>() }
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		const ledger = { served: new Array<Served>(), admissions: new Array<string>() }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		const handler = handlerOf(doorModules, {}, doorResources)
		const response = yield* Effect.promise(() =>
			handler(
				new Request(`https://door.example${path}`, {
					method: "POST",
					headers: {
						"content-type": "application/json",
						"x-door-token": writeJson(
							jsonObject([
								["sub", "user_2door"],
								["role", "admin"]
							])
						)
					},
					body: "{}"
				}),
				{
					sessions: doorSessions,
					authorizedParties: [],
					provide: (self, slaMillis) =>
						self.pipe(
							R.Deadline.within(Duration.millis(slaMillis)),
							Effect.provideService(Ledger, ledger),
							Effect.provideService(R.SqlToolDb, { sessions: new Map() })
						)
				}
			)
		)
		const text = yield* Effect.promise(() => response.text())
		const read = readJson(text)
		return {
			status: response.status,
			json: read.tag === "Read" ? read.value : jsonNull,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			served: ledger.served
=======
			served: ledger.served,
			admissions: ledger.admissions
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			served: ledger.served,
			admissions: ledger.admissions
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			served: ledger.served,
			admissions: ledger.admissions
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		}
	})
